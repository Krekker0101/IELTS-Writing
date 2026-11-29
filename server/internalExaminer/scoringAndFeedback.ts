import type {
  CriterionAssessment,
  DetailedFeedbackBreakdown,
  ErrorJournalEntry,
  EssayVersionChange,
  EssayVersionGenerationMode,
  EvaluationSettings,
  GeneratedEssayVersion,
  PersonalizedExercise,
  RevisionDiffSummary,
  SentenceAnalysisItem,
  SentenceIssueSummary,
  TaskEvaluation,
  TextAnnotation,
  WritingTask,
} from '../../src/types/ielts.ts';
import {
  analyzeContextualGrammarAndLexis,
  enrichEvaluationWithContextualIeltsRules,
} from '../contextualGrammarService.ts';
import { analyzeFlowAndCohesion } from '../flowCohesionService.ts';
import {
  analyzeGenericFillerContent,
  getRubricDescriptorPhrases,
  toFillerAnalysisSummary,
} from '../ieltsRubricService.ts';
import { roundToHalfBand, updateEvaluationWithServerAnchors } from '../store.ts';
import { detectGrammarAndSpelling, type InternalFinding } from './grammarEngine.ts';
import { analyzeDocumentNlp } from './nlpEngine.ts';
import { analyzeSemanticsAndTask } from './semanticLogicTaskEngine.ts';
import { analyzeVocabularyAndCohesion } from './vocabularyCohesionEngine.ts';

export const INTERNAL_MODEL_VERSION = 'internal-hybrid-v3.0';

function mergeAndDeduplicateFindings(all: InternalFinding[]): InternalFinding[] {
  const sorted = [...all].sort((a, b) => {
    if (a.startIndex !== b.startIndex) return a.startIndex - b.startIndex;
    const sevScore = (s: InternalFinding['severity']) => (s === 'error' ? 0 : 1);
    const sevDiff = sevScore(a.severity) - sevScore(b.severity);
    if (sevDiff !== 0) return sevDiff;
    const confScore = (c: InternalFinding['confidence']) => (c === 'high' ? 0 : c === 'medium' ? 1 : 2);
    return confScore(a.confidence) - confScore(b.confidence);
  });

  const accepted: InternalFinding[] = [];
  for (const item of sorted) {
    const overlaps = accepted.some(
      (ex) => !(item.endIndex <= ex.startIndex || item.startIndex >= ex.endIndex)
    );
    if (!overlaps) {
      accepted.push(item);
    }
  }
  return accepted;
}

function toTextAnnotations(findings: InternalFinding[]): TextAnnotation[] {
  return findings.map((f) => ({
    id: f.id,
    startIndex: f.startIndex,
    endIndex: f.endIndex,
    originalPhrase: f.originalPhrase,
    correction: f.correction,
    category: f.category,
    subRule: f.subRule,
    severity: f.severity,
    confidence: f.confidence,
    findingSource: f.findingSource,
    explanation: f.explanation,
    whyIncorrect: f.whyIncorrect,
    ieltsImpact: f.ieltsImpact,
    improvementTip: f.improvementTip,
    alternatives: f.alternatives,
    learningTopic: f.learningTopic,
    practice: f.practice,
  }));
}

function buildSentenceAnalysis(
  doc: ReturnType<typeof analyzeDocumentNlp>,
  findings: InternalFinding[],
  isRu: boolean
): SentenceAnalysisItem[] {
  return doc.sentences.map((sen) => {
    const senFindings = findings.filter(
      (f) =>
        f.sentenceIndex === sen.index ||
        (f.startIndex >= sen.startIndex && f.startIndex <= sen.endIndex)
    );

    const issues: SentenceIssueSummary[] = senFindings.map((f) => ({
      category: f.category,
      subRule: f.subRule,
      originalPhrase: f.originalPhrase,
      correction: f.correction,
      explanation: f.explanation,
      whyWeak: f.whyIncorrect,
      naturalAlternative: f.alternatives[0] ?? f.correction,
      learningTopic: f.learningTopic,
      confidence: f.confidence,
      findingSource: f.findingSource,
    }));

    const confirmedIssues = senFindings.filter((f) => f.severity === 'error');
    const hasStructErr = confirmedIssues.some((f) =>
      ['Sentence Structure', 'Punctuation'].includes(f.category)
    );
    const hasDataErr = confirmedIssues.some((f) => f.category === 'Data Inaccuracy');

    let note = '';
    if (issues.length === 0) {
      if (sen.complexity === 'complex' || sen.complexity === 'compound-complex') {
        note = isRu
          ? 'Грамматически точное предложение со сложным синтаксисом — работает на Band 7.0+.'
          : 'Accurate sentence demonstrating effective complex syntax (supports Band 7.0+).';
      } else if (sen.wordCount < 7 && doc.sentenceCount >= 5) {
        note = isRu
          ? 'Грамматически верно, но слишком короткое/простое — объедините с соседней мыслью.'
          : 'Accurate but very short/simple; consider combining clauses for better syntactic variety.';
      } else {
        note = isRu
          ? 'Ошибок не выявлено; структура предложения корректна.'
          : 'No issues detected; clear and accurate clause.';
      }
    } else if (confirmedIssues.length > 0) {
      const examples = confirmedIssues
        .slice(0, 2)
        .map((i) => `"${i.originalPhrase}" → "${i.correction}"`)
        .join('; ');
      if (hasDataErr) {
        note = isRu
          ? `Фактическая неточность по данным графика/логики (${examples}).`
          : `Data or factual accuracy error (${examples}).`;
      } else if (hasStructErr) {
        note = isRu
          ? `Нарушена граница или структура предложения (${examples}).`
          : `Sentence structure/boundary breakdown (${examples}).`;
      } else {
        note = isRu
          ? `Выявлено нарушений: ${confirmedIssues.length} (${examples}).`
          : `${confirmedIssues.length} accuracy error(s): ${examples}.`;
      }
    } else {
      note = isRu
        ? `Грамматически допустимо; стилевые/лексические рекомендации (${issues.length}): "${issues[0].originalPhrase}" → "${issues[0].correction}".`
        : `Grammatically acceptable; lexical/style upgrade (${issues.length}): "${issues[0].originalPhrase}" → "${issues[0].correction}".`;
    }

    return {
      index: sen.index + 1,
      sentence: sen.text,
      paragraphIndex: sen.paragraphIndex + 1,
      hasIssue: issues.length > 0,
      grammarComplexity: sen.complexity,
      issues,
      note,
    };
  });
}

function buildDetailedFeedback(
  findings: InternalFinding[],
  semantic: ReturnType<typeof analyzeSemanticsAndTask>,
  vocab: ReturnType<typeof analyzeVocabularyAndCohesion>,
  doc: ReturnType<typeof analyzeDocumentNlp>,
  task: WritingTask,
  errorFreeRatio: number,
  isRu: boolean
): DetailedFeedbackBreakdown {
  const criticalMistakes = findings
    .filter((f) => f.severity === 'error')
    .slice(0, 12)
    .map((f) => `[${f.category} · ${f.subRule}] "${f.originalPhrase}" → "${f.correction}": ${f.explanation}`);

  const minorMistakes = findings
    .filter((f) => f.severity === 'suggestion')
    .slice(0, 10)
    .map((f) => `[${f.category}] "${f.originalPhrase}" → "${f.correction}": ${f.explanation}`);

  const structuralProblems: string[] = [];
  const minWords = task.taskNumber === 1 ? 150 : 250;
  if (doc.wordCount < minWords) {
    structuralProblems.push(
      isRu
        ? `Недобор объёма: ${doc.wordCount} слов при обязательном минимуме ${minWords} (штраф к Task Achievement/Response и недостаточно образца текста).`
        : `Under-length essay: ${doc.wordCount} words vs ${minWords} minimum required.`
    );
  }
  if (doc.paragraphCount < 3) {
    structuralProblems.push(
      isRu
        ? `Слабое деление на абзацы (${doc.paragraphCount}). Для IELTS нужна чёткая структура из 4 логических абзацев.`
        : `Insufficient paragraphing (${doc.paragraphCount}). Aim for 4 clear paragraphs.`
    );
  }
  const boundaryErrors = findings.filter(
    (f) => f.severity === 'error' && ['Sentence Structure', 'Punctuation'].includes(f.category)
  );
  if (boundaryErrors.length > 0) {
    structuralProblems.push(
      isRu
        ? `Нарушения границ предложений (${boundaryErrors.length}: фрагменты без глагола или склейка предложений через запятую).`
        : `Sentence boundary breakdowns (${boundaryErrors.length}: fragments or comma splices).`
    );
  }
  if (vocab.mechanicalLinkerCount >= 4 && vocab.cohesionBalanceScore < 0.65) {
    structuralProblems.push(
      isRu
        ? `Механическое использование вводных слов (${vocab.mechanicalLinkerCount}× в начале предложений) при малом числе естественных отсылок.`
        : `Over-reliance on sentence-initial mechanical linkers (${vocab.mechanicalLinkerCount} instances).`
    );
  }
  if (doc.avgSentenceLength < 11.5 && doc.sentenceCount >= 5) {
    structuralProblems.push(
      isRu
        ? `Отрывистые короткие предложения (в среднем ${doc.avgSentenceLength} слов) мешают плавному логическому течению текста.`
        : `Choppy sentence rhythm (avg ${doc.avgSentenceLength} words/sentence) weakens textual flow.`
    );
  }
  if (semantic.duplicateSentenceRatio > 0.15) {
    structuralProblems.push(
      isRu
        ? `Обнаружены повторяющиеся предложения (${Math.round(semantic.duplicateSentenceRatio * 100)}%) — текст не развивается вперёд.`
        : `Repeated sentences detected (${Math.round(semantic.duplicateSentenceRatio * 100)}%), stalling logical progression.`
    );
  }

  const vocabularyProblems: string[] = [];
  const spellErrors = findings.filter((f) => f.category === 'Spelling');
  const collocationErrors = findings.filter((f) => f.category === 'Collocations' && f.severity === 'error');
  if (spellErrors.length > 0) {
    const sample = spellErrors.slice(0, 4).map((s) => `"${s.originalPhrase}" → "${s.correction}"`).join(', ');
    vocabularyProblems.push(
      isRu
        ? `Орфографические ошибки (${spellErrors.length}): ${sample}.`
        : `Spelling errors (${spellErrors.length}): ${sample}.`
    );
  }
  if (collocationErrors.length > 0) {
    const sample = collocationErrors.slice(0, 3).map((c) => `"${c.originalPhrase}" → "${c.correction}"`).join(', ');
    vocabularyProblems.push(
      isRu
        ? `Ошибки сочетаемости слов (${collocationErrors.length}): ${sample}.`
        : `Unnatural collocations (${collocationErrors.length}): ${sample}.`
    );
  }
  if (vocab.elementaryWordRatio >= 0.28) {
    vocabularyProblems.push(
      isRu
        ? `Высокая доля примитивной лексики уровня A1–A2 (${Math.round(vocab.elementaryWordRatio * 100)}% знаменательных слов: good, bad, big, things, people, kids).`
        : `Over-reliance on basic A1–A2 vocabulary (${Math.round(vocab.elementaryWordRatio * 100)}% of content words).`
    );
  }
  if (vocab.repeatedLemmas.length > 0) {
    vocabularyProblems.push(
      isRu
        ? `Частый повтор одних и тех же слов: ${vocab.repeatedLemmas.map((r) => `${r.lemma} (${r.count}×)`).join(', ')}.`
        : `Repetitive vocabulary: ${vocab.repeatedLemmas.map((r) => `${r.lemma} (${r.count}×)`).join(', ')}.`
    );
  }
  if (vocab.academicWordRatio < 0.05 && !(task.format === 'general' && task.taskNumber === 1)) {
    vocabularyProblems.push(
      isRu
        ? `Низкая доля точной академической лексики (${Math.round(vocab.academicWordRatio * 100)}%) для Band 7.0+.`
        : `Low academic vocabulary density (${Math.round(vocab.academicWordRatio * 100)}%) for Band 7.0+.`
    );
  }
  if (vocab.promptParaphraseRatio < 0.35) {
    vocabularyProblems.push(
      isRu
        ? 'Введение копирует формулировки условия вместо гибкого перефразирования синонимами.'
        : 'Introduction relies heavily on prompt wording; paraphrase more flexibly.'
    );
  }

  const grammaticalProblems: string[] = [];
  const gramErrs = findings.filter(
    (f) => f.severity === 'error' && ['Grammar', 'Punctuation', 'Sentence Structure'].includes(f.category)
  );
  if (gramErrs.length > 0) {
    const countsByRule = new Map<string, number>();
    for (const g of gramErrs) {
      countsByRule.set(g.subRule, (countsByRule.get(g.subRule) ?? 0) + 1);
    }
    const topRules = Array.from(countsByRule.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([rule, cnt]) => `${rule} (${cnt}×)`);
    grammaticalProblems.push(
      isRu
        ? `Всего грамматических/пунктуационных ошибок: ${gramErrs.length}; безошибочных предложений: ${Math.round(errorFreeRatio * 100)}%. Главные сбои: ${topRules.join(', ')}.`
        : `${gramErrs.length} grammar/punctuation errors (${Math.round(errorFreeRatio * 100)}% error-free sentences). Top issues: ${topRules.join(', ')}.`
    );
  }
  if (doc.complexSentenceRatio < 0.3) {
    grammaticalProblems.push(
      isRu
        ? `Низкая доля сложных предложений (${Math.round(doc.complexSentenceRatio * 100)}%). Используйте придаточные (although, whereas, which) и условные конструкции.`
        : `Low proportion of complex sentences (${Math.round(doc.complexSentenceRatio * 100)}%).`
    );
  }

  const argumentationProblems: string[] = [];
  if (semantic.isGibberishOrBroken) {
    argumentationProblems.push(
      isRu
        ? 'Текст содержит большой процент нераспознанных слов или лишён законченных глагольных основ — связный ответ на задание не сформирован.'
        : 'Response contains excessive unrecognized tokens or lacks finite clauses, preventing coherent task fulfillment.'
    );
  }
  if (semantic.promptCopyRatio >= 0.3) {
    argumentationProblems.push(
      isRu
        ? `Около ${Math.round(semantic.promptCopyRatio * 100)}% предложений дословно переписаны из формулировки задания (скопированный текст не засчитывается).`
        : `${Math.round(semantic.promptCopyRatio * 100)}% of sentences are copied directly from the prompt and are discounted.`
    );
  }
  for (const m of semantic.taskRecognition.missingComponents) {
    argumentationProblems.push(isRu ? `Не закрыт пункт: ${m}` : `Missing component: ${m}`);
  }
  if (semantic.taskRecognition.dataAccuracyReport?.dataErrors.length) {
    argumentationProblems.push(...semantic.taskRecognition.dataAccuracyReport.dataErrors.slice(0, 3));
  }
  if (task.taskNumber === 2 && semantic.claimSupportRatio < 0.6) {
    argumentationProblems.push(
      isRu
        ? 'Тезисы в основных абзацах не раскрыты конкретными причинами и реальными примерами.'
        : 'Body claims lack explicit causal explanation and concrete examples.'
    );
  }

  return {
    criticalMistakes,
    minorMistakes,
    structuralProblems,
    vocabularyProblems,
    grammaticalProblems,
    argumentationProblems,
  };
}

function getGrammarErrorWeight(f: InternalFinding): number {
  if (f.category === 'Sentence Structure') return 1.0;
  if (f.category === 'Punctuation') {
    if (f.subRule.toLowerCase().includes('capital')) return 0.45;
    return 0.85; // comma splice / boundary error
  }
  if (f.category === 'Grammar') {
    if (f.subRule.toLowerCase().includes('agreement') || f.subRule.toLowerCase().includes('be +') || f.subRule.toLowerCase().includes('modal') || f.subRule.toLowerCase().includes('participle') || f.subRule.toLowerCase().includes('gerund')) {
      return 1.05;
    }
    return 0.95;
  }
  return 0;
}

export function evaluateEssayWithInternalExaminer(
  task: WritingTask,
  essayText: string,
  settings: EvaluationSettings,
  previousEval?: TaskEvaluation,
  originalEssay?: string
): TaskEvaluation {
  const startedAt = Date.now();
  const isRu = settings.feedbackLanguage !== 'en';
  const doc = analyzeDocumentNlp(essayText);

  const grammarFindings = detectGrammarAndSpelling(doc, {
    format: task.format,
    taskNumber: task.taskNumber,
    feedbackLanguage: settings.feedbackLanguage,
    promptText: task.promptText,
    taskTitle: task.title,
  });

  const vocabProfile = analyzeVocabularyAndCohesion(doc, {
    promptText: task.promptText,
    format: task.format,
    taskNumber: task.taskNumber,
    feedbackLanguage: settings.feedbackLanguage,
  });

  const semanticProfile = analyzeSemanticsAndTask(task, doc, settings.feedbackLanguage);
  const fillerReport = analyzeGenericFillerContent({
    essayText,
    task,
    doc,
    feedbackLanguage: settings.feedbackLanguage,
  });

  const contextualFindings = analyzeContextualGrammarAndLexis({
    doc,
    task,
    existingFindings: [...grammarFindings, ...vocabProfile.findings, ...fillerReport.findings],
    feedbackLanguage: settings.feedbackLanguage,
  });

  const flowReport = analyzeFlowAndCohesion({
    doc,
    task,
    vocabProfile,
    semanticProfile,
    feedbackLanguage: settings.feedbackLanguage,
  });

  const mergedFindings = mergeAndDeduplicateFindings([
    ...grammarFindings,
    ...contextualFindings,
    ...vocabProfile.findings,
    ...semanticProfile.findings,
    ...fillerReport.findings,
    ...flowReport.findings,
  ]);

  const annotations = toTextAnnotations(mergedFindings);
  const sentenceAnalysis = buildSentenceAnalysis(doc, mergedFindings, isRu);

  // Calibrated Cambridge IELTS Scoring Model (No artificial 4.3-4.8 floors)
  const minTarget = task.taskNumber === 1 ? 150 : 250;
  const fillerDeductedWords =
    fillerReport.severity === 'none'
      ? doc.wordCount
      : Math.min(doc.wordCount, fillerReport.substantiveWordCount);
  const effectiveWords = Math.round(
    fillerDeductedWords *
      Math.max(0.2, 1 - semanticProfile.promptCopyRatio * 0.85 - semanticProfile.duplicateSentenceRatio * 0.65)
  );
  const wordCountRatio = Math.min(1.12, effectiveWords / minTarget);

  const confirmedErrors = mergedFindings.filter((f) => f.severity === 'error');
  const gramConfirmed = confirmedErrors.filter((f) =>
    ['Grammar', 'Punctuation', 'Sentence Structure'].includes(f.category)
  );
  const grammarErrors = gramConfirmed.length;
  const weightedGramErrors = gramConfirmed.reduce((sum, f) => sum + getGrammarErrorWeight(f), 0);

  const lexConfirmed = confirmedErrors.filter((f) =>
    ['Vocabulary', 'Collocations', 'Spelling', 'Register and Style'].includes(f.category)
  );
  const lexSuggestions = mergedFindings.filter(
    (f) => f.severity === 'suggestion' && ['Vocabulary', 'Collocations', 'Register and Style'].includes(f.category)
  );
  const lexicalErrors = lexConfirmed.length;
  const weightedLexErrors = lexicalErrors + lexSuggestions.length * 0.25;

  const dataErrorsCount = confirmedErrors.filter((f) => f.category === 'Data Inaccuracy').length;
  const boundaryErrorsCount = gramConfirmed.filter((f) =>
    ['Sentence Structure', 'Punctuation'].includes(f.category)
  ).length;
  const unmetChecks = semanticProfile.contentChecklist.filter((c) => !c.met).length;

  const totalSentences = Math.max(1, doc.sentenceCount);
  const errorFreeGrammarSentences = sentenceAnalysis.filter(
    (s) =>
      !s.issues.some((i) =>
        ['Grammar', 'Punctuation', 'Sentence Structure'].includes(i.category)
      )
  ).length;
  const errorFreeRatio = doc.sentenceCount > 0 ? errorFreeGrammarSentences / doc.sentenceCount : 0;

  // Complex sentences ONLY earn full range bonus when they are error-free!
  let cleanComplexCount = 0;
  let brokenComplexCount = 0;
  for (let i = 0; i < doc.sentences.length; i++) {
    const sen = doc.sentences[i];
    if (sen.complexity === 'complex' || sen.complexity === 'compound-complex') {
      const sa = sentenceAnalysis[i];
      const hasGramIssue = sa?.issues.some((iss) =>
        ['Grammar', 'Punctuation', 'Sentence Structure'].includes(iss.category)
      );
      if (hasGramIssue) brokenComplexCount += 1;
      else cleanComplexCount += 1;
    }
  }
  const cleanComplexRatio = cleanComplexCount / totalSentences;
  const brokenComplexRatio = brokenComplexCount / totalSentences;

  const detailedFeedback = buildDetailedFeedback(
    mergedFindings,
    semanticProfile,
    vocabProfile,
    doc,
    task,
    errorFreeRatio,
    isRu
  );

  // Per-100-word error densities (invariant to essay length beyond short-text noise)
  const gramDensity100 = (weightedGramErrors / Math.max(45, doc.wordCount)) * 100;
  const lexDensity100 = (weightedLexErrors / Math.max(45, doc.wordCount)) * 100;

  // ---------------------------------------------------------
  // 1) Task Achievement / Task Response
  // ---------------------------------------------------------
  const weakBodyCount = semanticProfile.paragraphAnalysis.filter(
    (p) => p.role === 'Body' && p.logicalEffectiveness === 'weak'
  ).length;

  let taRaw =
    3.85 +
    semanticProfile.semanticPromptRelevance * 2.25 +
    semanticProfile.claimSupportRatio * 1.35 +
    semanticProfile.stanceClarityScore * 0.95 +
    Math.min(0.5, Math.max(-0.5, (wordCountRatio - 0.8) * 1.75));

  taRaw -= unmetChecks * 0.58;
  taRaw -= dataErrorsCount * 0.55;
  taRaw -= weakBodyCount * 0.25;

  if (task.format === 'academic' && task.taskNumber === 1) {
    if (semanticProfile.taskRecognition.overviewQuality === 'missing') {
      taRaw = Math.min(taRaw, 5.0);
    } else if (semanticProfile.taskRecognition.overviewQuality === 'present_weak') {
      taRaw = Math.min(taRaw, 6.5);
    }
  }
  if (semanticProfile.taskRecognition.missingComponents.length >= 2) {
    taRaw = Math.min(taRaw, 5.0);
  }
  if (semanticProfile.semanticPromptRelevance < 0.18) {
    taRaw = Math.min(taRaw, 4.5);
  }
  if (effectiveWords < minTarget) {
    if (effectiveWords < minTarget * 0.45) taRaw = Math.min(taRaw, 3.5);
    else if (effectiveWords < minTarget * 0.7) taRaw = Math.min(taRaw, 4.5);
    else if (effectiveWords < minTarget * 0.9) taRaw = Math.min(taRaw, 5.5);
    else taRaw = Math.min(taRaw, 6.0);
  }
  if (fillerReport.severity === 'high') taRaw = Math.min(taRaw, 5.5);
  else if (fillerReport.severity === 'moderate') taRaw = Math.min(taRaw, 6.0);
  if (semanticProfile.isGibberishOrBroken) {
    taRaw = Math.min(taRaw, 3.0);
  }
  const taBand = roundToHalfBand(Math.max(2.0, Math.min(8.5, taRaw)));

  // ---------------------------------------------------------
  // 2) Coherence and Cohesion
  // ---------------------------------------------------------
  const idealParaBonus =
    doc.paragraphCount >= 4 ? 0.85 : doc.paragraphCount === 3 ? 0.45 : doc.paragraphCount === 2 ? -0.25 : -0.9;

  let ccRaw =
    3.35 +
    vocabProfile.cohesionBalanceScore * 3.15 +
    idealParaBonus +
    Math.min(0.45, semanticProfile.semanticPromptRelevance * 0.55) -
    Math.min(1.2, boundaryErrorsCount * 0.25) -
    weakBodyCount * 0.22 -
    semanticProfile.duplicateSentenceRatio * 2.5 -
    flowReport.abruptShiftCount * 0.55 -
    flowReport.repetitiveStallCount * 0.3 -
    (flowReport.intraFragmentationRatio > 0.4
      ? Math.min(0.65, (flowReport.intraFragmentationRatio - 0.35) * 1.1)
      : 0);

  if (doc.wordCount >= 100 && doc.paragraphCount <= 1) ccRaw = Math.min(ccRaw, 4.5);
  else if (doc.wordCount >= 170 && doc.paragraphCount <= 2) ccRaw = Math.min(ccRaw, 5.5);
  if (vocabProfile.mechanicalLinkerCount >= 4 && vocabProfile.cohesiveReferenceCount < 3) {
    ccRaw = Math.min(ccRaw, 6.0);
  }
  if (flowReport.critique.fragmentationSeverity === 'severe') ccRaw = Math.min(ccRaw, 5.5);
  else if (flowReport.critique.fragmentationSeverity === 'moderate') ccRaw = Math.min(ccRaw, 6.0);
  else if (flowReport.critique.fragmentationSeverity === 'mild') ccRaw = Math.min(ccRaw, 7.0);
  if (boundaryErrorsCount >= 3) ccRaw = Math.min(ccRaw, 5.5);
  if (gramDensity100 >= 8.0) ccRaw = Math.min(ccRaw, 5.5);
  if (effectiveWords < minTarget * 0.55) ccRaw = Math.min(ccRaw, 4.5);
  if (fillerReport.severity === 'high') ccRaw = Math.min(ccRaw, 6.0);
  if (semanticProfile.isGibberishOrBroken) ccRaw = Math.min(ccRaw, 3.0);
  const ccBand = roundToHalfBand(Math.max(2.0, Math.min(8.5, ccRaw)));

  // ---------------------------------------------------------
  // 3) Lexical Resource
  // ---------------------------------------------------------
  const lexPenalty = 1.35 * (1 - Math.exp(-lexDensity100 / 3.8));
  const elemPenalty =
    vocabProfile.elementaryWordRatio > 0.28 ? Math.min(0.6, (vocabProfile.elementaryWordRatio - 0.28) * 1.6) : 0;
  const unknownPen = Math.min(2.4, doc.unknownWordRatio * 7.5);

  let lrRaw =
    4.65 +
    vocabProfile.lexicalSophisticationScore * 3.7 -
    lexPenalty -
    Math.min(0.45, vocabProfile.repeatedLemmas.length * 0.1) -
    elemPenalty -
    unknownPen;

  // Authentic IELTS Lexical Resource ceilings
  if (doc.unknownWordRatio >= 0.08 || lexDensity100 >= 5.0) {
    lrRaw = Math.min(lrRaw, 4.5);
  } else if (lexDensity100 >= 2.8 || lexicalErrors >= 6) {
    lrRaw = Math.min(lrRaw, 5.5);
  } else if (lexDensity100 >= 1.5 || lexicalErrors >= 3) {
    lrRaw = Math.min(lrRaw, 6.0);
  } else if (lexicalErrors >= 1) {
    lrRaw = Math.min(lrRaw, 7.0);
  }

  if (
    vocabProfile.elementaryWordRatio >= 0.34 &&
    vocabProfile.academicWordRatio < 0.04
  ) {
    lrRaw = Math.min(lrRaw, 5.0);
  } else if (
    vocabProfile.academicWordRatio < 0.015 &&
    !(task.format === 'general' && task.taskNumber === 1)
  ) {
    lrRaw = Math.min(lrRaw, vocabProfile.elementaryWordRatio >= 0.25 ? 5.0 : 5.5);
  } else if (
    vocabProfile.academicWordRatio < 0.03 &&
    vocabProfile.guiraudIndex < 5.3 &&
    !(task.format === 'general' && task.taskNumber === 1)
  ) {
    lrRaw = Math.min(lrRaw, 6.0);
  }

  if (effectiveWords < minTarget * 0.55) lrRaw = Math.min(lrRaw, 4.0);
  else if (effectiveWords < minTarget * 0.78) lrRaw = Math.min(lrRaw, 5.5);
  else if (effectiveWords < minTarget * 0.94) lrRaw = Math.min(lrRaw, 6.5);
  // Error-free, connected English shouldn't sink into Band 3.x merely for simple A1/A2 vocabulary
  if (!semanticProfile.isGibberishOrBroken && lexicalErrors === 0 && doc.unknownWordRatio < 0.03 && effectiveWords >= minTarget * 0.85) {
    lrRaw = Math.max(lrRaw, 4.5);
  }
  if (fillerReport.severity === 'high') lrRaw = Math.min(lrRaw, 5.5);
  else if (fillerReport.severity === 'moderate') lrRaw = Math.min(lrRaw, 6.0);
  if (semanticProfile.isGibberishOrBroken) lrRaw = Math.min(lrRaw, 2.5);
  const lrBand = roundToHalfBand(Math.max(2.0, Math.min(8.5, lrRaw)));

  // ---------------------------------------------------------
  // 4) Grammatical Range and Accuracy
  // ---------------------------------------------------------
  const cleanSyntaxBonus =
    cleanComplexRatio * 1.45 +
    brokenComplexRatio * 0.16 +
    (doc.passiveCount > 0 && errorFreeRatio >= 0.6 ? 0.22 : doc.passiveCount > 0 ? 0.08 : 0) +
    (doc.conditionalCount > 0 && errorFreeRatio >= 0.6 ? 0.22 : doc.conditionalCount > 0 ? 0.08 : 0) +
    (doc.relativeClauseCount > 0 && errorFreeRatio >= 0.6 ? 0.22 : doc.relativeClauseCount > 0 ? 0.08 : 0);

  const gramPenalty = 1.0 * (1 - Math.exp(-gramDensity100 / 4.5));
  let graRaw =
    4.55 +
    errorFreeRatio * 2.75 +
    cleanSyntaxBonus -
    gramPenalty;

  // Strict Cambridge IELTS GRA ceilings based on error-free rate & error density
  if (semanticProfile.isGibberishOrBroken) {
    graRaw = Math.min(graRaw, 2.5);
  } else if (errorFreeRatio < 0.22 || gramDensity100 >= 7.5 || weightedGramErrors >= 14) {
    graRaw = Math.min(graRaw, 4.5);
  } else if (errorFreeRatio < 0.42 || gramDensity100 >= 4.8 || weightedGramErrors >= 9) {
    graRaw = Math.min(graRaw, 5.0);
  } else if (errorFreeRatio < 0.58 || gramDensity100 >= 3.0 || weightedGramErrors >= 6) {
    graRaw = Math.min(graRaw, 5.5);
  } else if (errorFreeRatio < 0.72 || gramDensity100 >= 1.8 || weightedGramErrors >= 4) {
    graRaw = Math.min(graRaw, 6.0);
  } else if (errorFreeRatio < 0.85 || gramDensity100 >= 0.9 || weightedGramErrors >= 2) {
    graRaw = Math.min(graRaw, 6.5);
  } else if (weightedGramErrors >= 1) {
    graRaw = Math.min(graRaw, 7.5);
  }

  // Syntactic variety ceilings: Band 7.0+ requires varied complex structures (passives, relatives, conditionals)
  const structureTypesUsed =
    (doc.passiveCount > 0 ? 1 : 0) +
    (doc.relativeClauseCount > 0 ? 1 : 0) +
    (doc.conditionalCount > 0 ? 1 : 0);
  if (cleanComplexRatio < 0.18 && doc.sentenceCount >= 5) {
    graRaw = Math.min(graRaw, errorFreeRatio >= 0.8 ? 6.0 : 5.5);
  } else if (structureTypesUsed === 0 && vocabProfile.elementaryWordRatio >= 0.3 && doc.sentenceCount >= 5) {
    graRaw = Math.min(graRaw, 6.0);
  } else if (structureTypesUsed === 0 && doc.sentenceCount >= 6) {
    graRaw = Math.min(graRaw, 6.5);
  }

  if (effectiveWords < minTarget * 0.55) graRaw = Math.min(graRaw, 4.0);
  else if (effectiveWords < minTarget * 0.78) graRaw = Math.min(graRaw, 5.5);
  else if (effectiveWords < minTarget * 0.94) graRaw = Math.min(graRaw, 6.5);

  const graBand = roundToHalfBand(Math.max(2.0, Math.min(8.5, graRaw)));

  // ---------------------------------------------------------
  // Concrete, Essay-Specific Criteria Explanations & Diagnostics
  // ---------------------------------------------------------
  const gramSamples = gramConfirmed
    .slice(0, 3)
    .map((f) => `"${f.originalPhrase}" → "${f.correction}"`)
    .join(', ');
  const lexSamples = lexConfirmed
    .slice(0, 3)
    .map((f) => `"${f.originalPhrase}" → "${f.correction}"`)
    .join(', ');

  const firstCriterionName = task.taskNumber === 1 ? 'Task Achievement' : 'Task Response';
  const taKey = task.taskNumber === 1 ? 'TA' : 'TR';
  const fillerNoteRu =
    fillerReport.severity === 'moderate' || fillerReport.severity === 'high'
      ? ` Выявлена шаблонная «вода» (${fillerReport.detectedFillers.length} фрагм., ~${fillerReport.fillerWordCount} сл.), что ограничивает содержательное раскрытие.`
      : '';
  const fillerNoteEn =
    fillerReport.severity === 'moderate' || fillerReport.severity === 'high'
      ? ` Generic filler/boilerplate padding (${fillerReport.detectedFillers.length} phrase(s), ~${fillerReport.fillerWordCount} words) reduces substantive development.`
      : '';

  const criteria: CriterionAssessment[] = [
    {
      name: firstCriterionName,
      band: taBand,
      matchedDescriptorPhrases: getRubricDescriptorPhrases(taKey, taBand),
      whyNotHigherBand: isRu
        ? taBand >= 8.5
          ? 'Работа практически полностью соответствует верхнему дескриптору Band 8.5–9.0.'
          : `Для следующего Band не хватает ${semanticProfile.taskRecognition.missingComponents[0] ? `закрытия пункта «${semanticProfile.taskRecognition.missingComponents[0]}»` : 'более глубокой аргументации с конкретными примерами и полной точности данных'}.${fillerNoteRu}`
        : taBand >= 8.5
        ? 'Meets top-band task criteria consistently.'
        : `Higher band blocked by ${semanticProfile.taskRecognition.missingComponents[0] ? `incomplete coverage ("${semanticProfile.taskRecognition.missingComponents[0]}")` : 'limited idea extension and specificity'}.${fillerNoteEn}`,
      explanation: isRu
        ? `По официальному дескриптору ${firstCriterionName} (Band ${taBand.toFixed(1)}) выполнено ${semanticProfile.contentChecklist.filter((c) => c.met).length} из ${semanticProfile.contentChecklist.length} требований для «${semanticProfile.taskRecognition.detectedTaskType}». Общий объём: ${doc.wordCount}/${minTarget} слов; содержательный объём без повторов, копирования и шаблонов: ${effectiveWords}.${dataErrorsCount > 0 ? ` Зафиксированы искажения данных: ${dataErrorsCount}.` : ''}${fillerNoteRu}`
        : `Under ${firstCriterionName} descriptors (Band ${taBand.toFixed(1)}), the response satisfies ${semanticProfile.contentChecklist.filter((c) => c.met).length} of ${semanticProfile.contentChecklist.length} requirements for "${semanticProfile.taskRecognition.detectedTaskType}". Total words: ${doc.wordCount}/${minTarget} (substantive words after removing repetition/filler: ${effectiveWords}).${dataErrorsCount > 0 ? ` Data inaccuracies detected: ${dataErrorsCount}.` : ''}${fillerNoteEn}`,
      strengths: [
        doc.wordCount >= minTarget && semanticProfile.promptCopyRatio < 0.25
          ? isRu
            ? `Достигнут минимальный объём (${doc.wordCount} слов) с самостоятельным изложением.`
            : `Meets minimum length requirement (${doc.wordCount} words) with original wording.`
          : semanticProfile.semanticPromptRelevance >= 0.25
          ? isRu
            ? `Ответ остаётся в рамках темы задания (${semanticProfile.taskRecognition.detectedTaskType}).`
            : `Addresses the core prompt topic (${semanticProfile.taskRecognition.detectedTaskType}).`
          : isRu
          ? 'Предпринята попытка ответить на поставленный вопрос.'
          : 'Attempts to respond to the prompt.',
        ...semanticProfile.taskRecognition.addressedComponents.slice(0, 2).map((c) =>
          isRu ? `Выполнено: ${c}` : `Addressed: ${c}`
        ),
      ].slice(0, 3),
      weaknesses: [
        ...semanticProfile.taskRecognition.missingComponents.map((m) =>
          isRu ? `Не выполнено: ${m}` : `Missing: ${m}`
        ),
        ...detailedFeedback.argumentationProblems,
      ].slice(0, 4),
      nextBandSteps: [
        taBand <= 5.5
          ? isRu
            ? `Сначала закройте базовые требования: минимум ${minTarget} содержательных слов без клише, полное раскрытие каждой части вопроса и отсутствие скопированных из задания фраз.`
            : `Secure the baseline first: reach ${minTarget}+ substantive words without template filler and address every explicit part of the prompt.`
          : task.taskNumber === 1 && task.format === 'academic'
          ? isRu
            ? 'Убедитесь, что Overview обобщает главные тренды без перегрузки цифрами, а каждое число и направление тренда проверено по графику.'
            : 'Ensure a standalone Overview summarizes key trends without figures and verify every cited statistic.'
          : task.taskNumber === 1 && task.format === 'general'
          ? isRu
            ? 'Посвятите отдельный развёрнутый абзац каждому bullet point и строго выдерживайте регистр письма.'
            : 'Dedicate a full body paragraph to each bullet point while keeping register consistent.'
          : isRu
          ? 'Развивайте каждый аргумент по схеме: чёткий тезис → причина → конкретный пример из жизни/статистики → следствие.'
          : 'Develop every body paragraph using Claim → Causal Explanation → Concrete Example → Result.',
      ],
    },
    {
      name: 'Coherence and Cohesion',
      band: ccBand,
      matchedDescriptorPhrases: getRubricDescriptorPhrases('CC', ccBand),
      whyNotHigherBand: isRu
        ? ccBand >= 8.5
          ? 'Связность и абзацное деление близки к уровню носителя языка.'
          : flowReport.critique.thematicFragmentationDetected
          ? `Выявлена тематическая фрагментация (${flowReport.abruptShiftCount} резк. сдвиг(а), индекс потока ${flowReport.critique.overallFlowScore}/100): абзацы слабо опираются друг на друга.`
          : boundaryErrorsCount > 0
          ? `Сбои границ предложений (${boundaryErrorsCount}) и структура из ${doc.paragraphCount} абз. не позволяют поставить более высокий Band.`
          : `Для выхода выше Band ${ccBand.toFixed(1)} требуется более органичное чередование смысловых отсылок вместо шаблонных связок (${vocabProfile.mechanicalLinkerCount}× в начале предложений).`
        : ccBand >= 8.5
        ? 'Cohesion and paragraph progression are sustained smoothly.'
        : flowReport.critique.thematicFragmentationDetected
        ? `Thematic fragmentation (${flowReport.abruptShiftCount} abrupt paragraph shift(s), flow ${flowReport.critique.overallFlowScore}/100) prevents Band 7.0+ progression.`
        : boundaryErrorsCount > 0
        ? `${boundaryErrorsCount} sentence-boundary issue(s) and ${doc.paragraphCount}-paragraph structure cap Coherence and Cohesion at Band ${ccBand.toFixed(1)}.`
        : `Sustaining higher bands requires smoother internal referencing instead of front-loaded mechanical linkers (${vocabProfile.mechanicalLinkerCount} instances).`,
      explanation: isRu
        ? `По критерию Coherence and Cohesion (Band ${ccBand.toFixed(1)}) текст разделён на ${doc.paragraphCount} абз. при средней длине предложения ${doc.avgSentenceLength} слов; индекс потока мыслей (Flow): ${flowReport.critique.overallFlowScore}/100. Зафиксировано ${vocabProfile.cohesiveReferenceCount} естественных отсылок (this/such/they) и ${vocabProfile.mechanicalLinkerCount} вводных связок в начале предложений.${flowReport.critique.thematicFragmentationDetected ? ` Выявлена тематическая фрагментация (штраф −${flowReport.critique.fragmentationPenaltyApplied.toFixed(1)}): не все абзацы последовательно развивают предыдущий блок.` : ''}${boundaryErrorsCount > 0 ? ` Сбои границ предложений (${boundaryErrorsCount}) нарушают плавность чтения.` : ''}`
        : `Under Coherence and Cohesion descriptors (Band ${ccBand.toFixed(1)}), the essay uses ${doc.paragraphCount} paragraph(s) (avg sentence ${doc.avgSentenceLength} words), scoring ${flowReport.critique.overallFlowScore}/100 for flow, with ${vocabProfile.cohesiveReferenceCount} cohesive referencing links and ${vocabProfile.mechanicalLinkerCount} front-loaded discourse markers.${flowReport.critique.thematicFragmentationDetected ? ` Thematic fragmentation penalty (−${flowReport.critique.fragmentationPenaltyApplied.toFixed(1)}) applied because paragraphs fail to build consistently upon prior blocks.` : ''}${boundaryErrorsCount > 0 ? ` Sentence-boundary errors (${boundaryErrorsCount}) disrupt progression.` : ''}`,
      strengths: [
        ...flowReport.critique.strengths,
        doc.paragraphCount >= 4
          ? isRu
            ? `Логичное ${doc.paragraphCount}-абзацное деление текста.`
            : `Logical ${doc.paragraphCount}-paragraph structure.`
          : doc.paragraphCount === 3
          ? isRu
            ? 'Присутствует базовое деление на 3 абзаца.'
            : 'Basic 3-paragraph division.'
          : isRu
            ? 'Попытка выстроить последовательность мыслей.'
            : 'Attempted sequence of ideas.',
      ].slice(0, 3),
      weaknesses: Array.from(
        new Set([...flowReport.critique.weaknesses, ...detailedFeedback.structuralProblems])
      ).slice(0, 4),
      nextBandSteps: [
        ...flowReport.critique.actionableFixes.slice(0, 1),
        ccBand <= 5.5
          ? isRu
            ? 'Разделите текст на 4 чётких абзаца (Introduction, Body 1, Body 2, Conclusion) и уберите склейку предложений через запятую.'
            : 'Organize into 4 clear paragraphs and eliminate comma splices and sentence fragments.'
          : isRu
            ? 'Чередуйте вводные маркеры с естественными смысловыми переходами («This shift...», «Such measures...») и начинайте каждый основной абзац с ясного topic sentence.'
            : 'Balance discourse markers with cohesive referencing ("This trend...", "Such policies...") and clear topic sentences.',
      ].slice(0, 2),
    },
    {
      name: 'Lexical Resource',
      band: lrBand,
      matchedDescriptorPhrases: getRubricDescriptorPhrases('LR', lrBand),
      whyNotHigherBand: isRu
        ? lrBand >= 8.5
          ? 'Лексический диапазон и точность соответствуют высокому академическому стандарту.'
          : lexicalErrors > 0
          ? `Подтверждённые лексические/орфографические ошибки (${lexicalErrors}) и доля базовой лексики (${Math.round(vocabProfile.elementaryWordRatio * 100)}%) не позволяют поднять оценку выше Band ${lrBand.toFixed(1)}.`
          : `Низкая плотность академической лексики (${Math.round(vocabProfile.academicWordRatio * 100)}%) или заученные клише ограничивают гибкость и точность.`
        : lrBand >= 8.5
        ? 'Lexical range and collocational precision meet top-band standards.'
        : lexicalErrors > 0
        ? `${lexicalErrors} confirmed spelling/collocation error(s) and ${Math.round(vocabProfile.elementaryWordRatio * 100)}% basic A1–A2 vocabulary prevent reaching a higher band.`
        : `Academic lexis density (${Math.round(vocabProfile.academicWordRatio * 100)}%) or formulaic clichés restrict lexical precision above Band ${lrBand.toFixed(1)}.`,
      explanation: isRu
        ? `По критерию Lexical Resource (Band ${lrBand.toFixed(1)}) индекс разнообразия Guiraud составляет ${vocabProfile.guiraudIndex}, доля академической лексики — ${Math.round(vocabProfile.academicWordRatio * 100)}%, базовой A1–A2 лексики — ${Math.round(vocabProfile.elementaryWordRatio * 100)}%. Орфографических, стилевых и сочетаемостных нарушений: ${lexicalErrors}${lexSamples ? ` (например: ${lexSamples})` : ''}.`
        : `Under Lexical Resource descriptors (Band ${lrBand.toFixed(1)}), lexical diversity (Guiraud) is ${vocabProfile.guiraudIndex}, academic lexis share is ${Math.round(vocabProfile.academicWordRatio * 100)}%, and elementary A1–A2 word share is ${Math.round(vocabProfile.elementaryWordRatio * 100)}%. Confirmed lexical/spelling/register errors: ${lexicalErrors}${lexSamples ? ` (e.g., ${lexSamples})` : ''}.`,
      strengths: [
        lrBand >= 6.5
          ? isRu
            ? 'Достаточно разнообразный словарный запас с точным использованием тематической лексики.'
            : 'Good lexical variety with accurate topic terminology.'
          : lrBand >= 5.5
          ? isRu
            ? 'Адекватный базовый словарь для передачи основной мысли, несмотря на неточности.'
            : 'Adequate core vocabulary to convey basic meaning despite recurring slips.'
          : isRu
            ? 'Использованы элементарные слова по теме вопроса.'
            : 'Uses basic everyday vocabulary related to the topic.',
        vocabProfile.promptParaphraseRatio >= 0.45 && lrBand >= 6.0
          ? isRu
            ? 'Удачное перефразирование формулировки задания во вступлении.'
            : 'Effective paraphrasing of prompt wording in the introduction.'
          : isRu
            ? 'Основной смысл высказываний в целом понятен читателю.'
            : 'Intended lexical meaning remains mostly intelligible.',
      ],
      weaknesses: [
        ...detailedFeedback.vocabularyProblems,
        ...lexConfirmed
          .slice(0, 2)
          .map((f) => `"${f.originalPhrase}" → "${f.correction}" (${f.subRule})`),
      ].slice(0, 4),
      nextBandSteps: [
        lrBand <= 5.5
          ? isRu
            ? 'Устраните орфографические ошибки и замените примитивные слова (big, good, bad, things, kids) и шаблонные штампы на точные академические коллокации.'
            : 'Eliminate spelling errors and replace basic A1–A2 words (big, good, bad, things) and clichés with precise academic collocations.'
          : isRu
            ? 'Расширяйте точные глагольно-именные коллокации (conduct research, mitigate congestion) и избегайте лексических повторов.'
            : 'Expand natural academic collocations (conduct research, mitigate congestion) and reduce word repetition.',
      ],
    },
    {
      name: 'Grammatical Range and Accuracy',
      band: graBand,
      matchedDescriptorPhrases: getRubricDescriptorPhrases('GRA', graBand),
      whyNotHigherBand: isRu
        ? graBand >= 8.5
          ? 'Синтаксический диапазон и грамматическая чистота соответствуют верхним дескрипторам.'
          : `Доля безошибочных предложений (${Math.round(errorFreeRatio * 100)}%, ${grammarErrors} ошибок) и чистых сложных конструкций (${Math.round(cleanComplexRatio * 100)}%) удерживают оценку на Band ${graBand.toFixed(1)}.`
        : graBand >= 8.5
        ? 'Syntactic variety and error-free accuracy align with top IELTS descriptors.'
        : `Error-free sentence rate (${Math.round(errorFreeRatio * 100)}%, ${grammarErrors} error(s)) and clean complex clause share (${Math.round(cleanComplexRatio * 100)}%) hold the score at Band ${graBand.toFixed(1)}.`,
      explanation: isRu
        ? `По критерию Grammatical Range and Accuracy (Band ${graBand.toFixed(1)}) полностью безошибочных предложений: ${errorFreeGrammarSentences} из ${doc.sentenceCount} (${Math.round(errorFreeRatio * 100)}%). Плотность грамматических нарушений: ${gramDensity100.toFixed(1)} на 100 слов (всего: ${grammarErrors}${gramSamples ? `, например: ${gramSamples}` : ''}), при доле чистых сложных структур ${Math.round(cleanComplexRatio * 100)}%.`
        : `Under Grammatical Range and Accuracy descriptors (Band ${graBand.toFixed(1)}), ${errorFreeGrammarSentences} of ${doc.sentenceCount} sentences are error-free (${Math.round(errorFreeRatio * 100)}%), with an error density of ${gramDensity100.toFixed(1)} per 100 words (${grammarErrors} issue(s)${gramSamples ? `, e.g., ${gramSamples}` : ''}) and ${Math.round(cleanComplexRatio * 100)}% clean complex sentences.`,
      strengths: [
        graBand >= 7.0
          ? isRu
            ? `Уверенный контроль сложных синтаксических структур (чистых сложных предложений: ${Math.round(cleanComplexRatio * 100)}%).`
            : `Strong control of complex grammar (${Math.round(cleanComplexRatio * 100)}% clean complex clauses).`
          : graBand >= 5.5 && cleanComplexRatio >= 0.25
          ? isRu
            ? `Присутствуют попытки сложных конструкций (${Math.round(doc.complexSentenceRatio * 100)}%), хотя ошибки в базовом согласовании и формах ограничивают балл.`
            : `Attempts complex sentences (${Math.round(doc.complexSentenceRatio * 100)}%), though recurring grammar slips limit accuracy.`
          : isRu
            ? 'Попытка построения базовых повествовательных конструкций.'
            : 'Attempts basic clause patterns.',
        doc.passiveCount > 0 || doc.relativeClauseCount > 0
          ? isRu
            ? 'В тексте встречаются элементы пассивного залога и/или определительных придаточных.'
            : 'Attempts passive voice and/or relative clauses.'
          : isRu
            ? 'В коротких простых фразах прослеживается прямой порядок слов.'
            : 'Maintains basic SVO word order in short simple sentences.',
      ],
      weaknesses: [
        ...detailedFeedback.grammaticalProblems,
        ...gramConfirmed
          .slice(0, 3)
          .map((f) => `"${f.originalPhrase}" → "${f.correction}" (${f.subRule})`),
      ].slice(0, 4),
      nextBandSteps: [
        graBand <= 5.5
          ? isRu
            ? 'Сначала отработайте базовую точность: согласование подлежащего и глагола (people think / he works), формы после модальных и to be (is becoming, should support), артикли (a/an/the) и разделение предложений.'
            : 'Prioritize basic accuracy first: subject-verb agreement, verb forms after modals/be, articles, and sentence boundaries.'
          : isRu
            ? 'Увеличьте долю полностью безошибочных сложных предложений (минимум 70–80%), вычитывая артикли, предлоги и согласование времён.'
            : 'Increase your error-free complex sentence rate above 70% by proofreading articles, prepositions, and tense consistency.',
      ],
    },
  ];

  let revisionDiff: RevisionDiffSummary | undefined;
  if (previousEval && originalEssay) {
    const prevRules = previousEval.annotations.filter((a) => a.severity === 'error');
    const fixedErrors: string[] = [];
    const remainingErrors: string[] = [];
    for (const prevAnn of prevRules) {
      const stillPresent = essayText.toLowerCase().includes(prevAnn.originalPhrase.toLowerCase());
      if (stillPresent) {
        remainingErrors.push(`"${prevAnn.originalPhrase}" (${prevAnn.subRule})`);
      } else {
        fixedErrors.push(`"${prevAnn.originalPhrase}" → "${prevAnn.correction}"`);
      }
    }
    const newErrors = confirmedErrors
      .filter(
        (curr) =>
          !prevRules.some(
            (p) =>
              p.originalPhrase.toLowerCase() === curr.originalPhrase.toLowerCase() ||
              p.subRule === curr.subRule
          )
      )
      .slice(0, 6)
      .map((c) => `"${c.originalPhrase}" → "${c.correction}" (${c.subRule})`);

    revisionDiff = {
      fixedErrors: fixedErrors.slice(0, 8),
      remainingErrors: remainingErrors.slice(0, 8),
      newErrors,
      bandDelta: 0,
      summary: isRu
        ? `Исправлено замечаний: ${fixedErrors.length}, осталось: ${remainingErrors.length}, новых: ${newErrors.length}.`
        : `Fixed: ${fixedErrors.length}, remaining: ${remainingErrors.length}, newly detected: ${newErrors.length}.`,
    };
  }

  const rawAvg = criteria.reduce((sum, c) => sum + c.band, 0) / 4;
  const preliminaryTaskBand = roundToHalfBand(rawAvg);

  const highConfidenceCount = mergedFindings.filter((f) => f.confidence === 'high').length;
  const lowConfidenceCount = mergedFindings.filter((f) => f.confidence === 'low').length;
  const ruleFindingsCount = mergedFindings.filter((f) => f.findingSource === 'rule').length;
  const modelFindingsCount = mergedFindings.filter((f) => f.findingSource === 'model' || f.findingSource === 'hybrid').length;

  const topPriorities: string[] = [];
  if (semanticProfile.isGibberishOrBroken) {
    topPriorities.push(
      isRu
        ? 'Напишите связный осмысленный ответ на английском языке с полными грамматическими основами (подлежащее + сказуемое).'
        : 'Write a coherent English response using complete grammatical clauses (subject + finite verb).'
    );
  }
  if (doc.wordCount < minTarget) {
    topPriorities.push(
      isRu
        ? `Увеличьте объём ответа минимум до ${minTarget} слов (сейчас ${doc.wordCount}).`
        : `Expand your response to at least ${minTarget} words (currently ${doc.wordCount}).`
    );
  }
  if (confirmedErrors.length > 0) {
    const sampleErr = `"${confirmedErrors[0].originalPhrase}" → "${confirmedErrors[0].correction}"`;
    topPriorities.push(
      isRu
        ? `Устраните системные ошибки (${confirmedErrors.length}, безошибочных предложений: ${Math.round(errorFreeRatio * 100)}%), начав с ${confirmedErrors[0].subRule} (${sampleErr}).`
        : `Eliminate systematic errors (${confirmedErrors.length}; ${Math.round(errorFreeRatio * 100)}% error-free sentences), starting with ${confirmedErrors[0].subRule} (${sampleErr}).`
    );
  }
  if (semanticProfile.taskRecognition.missingComponents.length > 0) {
    topPriorities.push(
      isRu
        ? `Закройте обязательное требование задания: ${semanticProfile.taskRecognition.missingComponents[0]}.`
        : `Address missing task requirement: ${semanticProfile.taskRecognition.missingComponents[0]}.`
    );
  }
  if (topPriorities.length === 0) {
    topPriorities.push(
      isRu
        ? 'Усиливайте лексическую точность и разнообразие сложных синтаксических оборотов для уверенного Band 8.0+.'
        : 'Refine lexical precision and complex syntactic variety to reach Band 8.0+.'
    );
  }

  const processingMs = Math.max(4, Date.now() - startedAt);
  const topDiagSamples = confirmedErrors
    .slice(0, 2)
    .map((f) => `«${f.originalPhrase}» → «${f.correction}»`)
    .join(', ');

  const summaryRu = semanticProfile.isGibberishOrBroken
    ? `Строгая проверка Internal IELTS Examiner (${INTERNAL_MODEL_VERSION}): ориентировочный балл ${preliminaryTaskBand.toFixed(1)}. Текст содержит критические языковые сбои или нераспознанные слова (${Math.round(doc.unknownWordRatio * 100)}%), что не позволяет оценить ответ выше начального уровня.`
    : `Проверка Internal IELTS Examiner (${INTERNAL_MODEL_VERSION}): ориентировочный балл ${preliminaryTaskBand.toFixed(1)} («${semanticProfile.taskRecognition.detectedTaskType}»). Безошибочных предложений: ${Math.round(errorFreeRatio * 100)}% (${errorFreeGrammarSentences}/${doc.sentenceCount}); подтверждено ошибок: ${confirmedErrors.length}${topDiagSamples ? ` (включая ${topDiagSamples})` : ''}; стилевых рекомендаций: ${mergedFindings.length - confirmedErrors.length}.`;

  const summaryEn = semanticProfile.isGibberishOrBroken
    ? `Internal IELTS Examiner (${INTERNAL_MODEL_VERSION}): Band ${preliminaryTaskBand.toFixed(1)}. Severe linguistic breakdowns or unrecognizable tokens (${Math.round(doc.unknownWordRatio * 100)}%) prevent intelligible task completion.`
    : `Internal IELTS Examiner (${INTERNAL_MODEL_VERSION}): Band ${preliminaryTaskBand.toFixed(1)} for "${semanticProfile.taskRecognition.detectedTaskType}". Error-free sentences: ${Math.round(errorFreeRatio * 100)}% (${errorFreeGrammarSentences}/${doc.sentenceCount}); confirmed errors: ${confirmedErrors.length}${topDiagSamples ? ` (e.g. ${topDiagSamples})` : ''}; style suggestions: ${mergedFindings.length - confirmedErrors.length}.`;

  const draftEvaluation: TaskEvaluation = {
    taskBand: preliminaryTaskBand,
    criteria,
    summary: isRu ? summaryRu : summaryEn,
    topPriorities: topPriorities.slice(0, 3),
    contentChecklist: semanticProfile.contentChecklist,
    annotations,
    revisionDiff,
    engineUsed: 'internal',
    modelVersion: INTERNAL_MODEL_VERSION,
    engineMeta: {
      engine: 'internal',
      modelVersion: INTERNAL_MODEL_VERSION,
      processingMs,
      ruleFindingsCount,
      modelFindingsCount,
      highConfidenceCount,
      lowConfidenceCount,
      linguisticMetrics: {
        wordCount: doc.wordCount,
        paragraphCount: doc.paragraphCount,
        sentenceCount: doc.sentenceCount,
        avgSentenceLength: doc.avgSentenceLength,
        typeTokenRatio: vocabProfile.typeTokenRatio,
        academicWordRatio: vocabProfile.academicWordRatio,
        complexSentenceRatio: doc.complexSentenceRatio,
        passiveCount: doc.passiveCount,
        conditionalCount: doc.conditionalCount,
        relativeClauseCount: doc.relativeClauseCount,
        linkerDensityPerSentence: vocabProfile.linkerDensityPerSentence,
        mechanicalLinkerCount: vocabProfile.mechanicalLinkerCount,
        semanticPromptRelevance: semanticProfile.semanticPromptRelevance,
        claimSupportRatio: semanticProfile.claimSupportRatio,
      },
    },
    taskRecognition: semanticProfile.taskRecognition,
    sentenceAnalysis,
    paragraphAnalysis: semanticProfile.paragraphAnalysis,
    detailedFeedback,
    fillerAnalysis: toFillerAnalysisSummary(fillerReport, isRu),
    flowAndCohesion: flowReport.critique,
  };

  const anchored = updateEvaluationWithServerAnchors(essayText, draftEvaluation, {
    taskNumber: task.taskNumber,
    strictness: settings.strictness,
  });

  // Sync top-level summary band with final anchored band if anchor adjusted it
  if (anchored.taskBand !== preliminaryTaskBand) {
    anchored.summary = anchored.summary.replace(
      preliminaryTaskBand.toFixed(1),
      anchored.taskBand.toFixed(1)
    );
  }

  if (anchored.revisionDiff && previousEval) {
    anchored.revisionDiff.bandDelta = Number((anchored.taskBand - previousEval.taskBand).toFixed(1));
  }

  return enrichEvaluationWithContextualIeltsRules({
    essayText,
    evaluation: anchored,
    task,
    doc,
    feedbackLanguage: settings.feedbackLanguage,
    aiContextEnhanced: false,
  });
}

export function generateLocalEssayVersion(
  task: WritingTask,
  essayText: string,
  mode: EssayVersionGenerationMode,
  feedbackLanguage: 'ru' | 'en'
): GeneratedEssayVersion {
  const isRu = feedbackLanguage !== 'en';
  const evalResult = evaluateEssayWithInternalExaminer(task, essayText, {
    feedbackLanguage,
    strictness: 'standard',
    customExaminerNote: '',
  });

  const disclaimer = isRu
    ? 'Важно: это учебный образец доработки от локального движка. Автоматическая редакция не гарантирует официальный Band Score на экзамене — сравнивайте структуру, логику и точность формулировок со своим оригиналом.'
    : 'Disclaimer: This is an educational sample generated locally. A rewritten version does not guarantee an official IELTS Band Score — use it to study structure, accuracy, and natural phrasing while preserving your original draft.';

  const keyChanges: EssayVersionChange[] = [];

  // Apply safe deterministic rule & collocation fixes from evaluation
  let corrected = essayText;
  const sortedAnns = [...evalResult.annotations]
    .filter((a) => !a.correction.startsWith('[') && a.correction !== a.originalPhrase)
    .sort((a, b) => b.startIndex - a.startIndex);

  for (const ann of sortedAnns) {
    if (mode === 'corrected' && ann.severity !== 'error' && ann.category !== 'Spelling') continue;
    const slice = corrected.slice(ann.startIndex, ann.endIndex);
    if (slice.toLowerCase() === ann.originalPhrase.toLowerCase()) {
      corrected = corrected.slice(0, ann.startIndex) + ann.correction + corrected.slice(ann.endIndex);
      keyChanges.push({
        before: ann.originalPhrase,
        after: ann.correction,
        reason: ann.explanation,
        category: ann.category,
      });
    }
  }

  if (mode === 'corrected') {
    return {
      id: `ver-int-${Date.now()}`,
      mode,
      engineUsed: 'internal',
      text: corrected,
      keyChanges: keyChanges.reverse().slice(0, 14),
      disclaimer,
      createdAt: new Date().toISOString(),
    };
  }

  if (mode === 'improved' || mode === 'band7_plus') {
    let improved = corrected
      .replace(/\bIn conclusion,?\s*/gi, 'In conclusion, ')
      .replace(/\bvery important\b/gi, 'of paramount importance')
      .replace(/\ba lot of\b/gi, 'a substantial number of')
      .replace(/\bnowadays\b/gi, 'in contemporary society')
      .replace(/\bkids\b/gi, 'children')
      .replace(/\bbig problem\b/gi, 'pressing challenge');

    if (task.format === 'academic' && task.taskNumber === 1 && evalResult.taskRecognition?.overviewQuality === 'missing') {
      const paras = improved.split(/\n+/).filter(Boolean);
      const overviewLine =
        'Overall, clear disparities and notable shifts can be observed across the main categories over the given period.';
      if (paras.length >= 2) {
        improved = [paras[0], overviewLine, ...paras.slice(1)].join('\n\n');
        keyChanges.push({
          before: '[Missing Overview]',
          after: overviewLine,
          reason: isRu
            ? 'Добавлен обязательный абзац Overview без перегрузки цифрами.'
            : 'Inserted a dedicated Overview paragraph summarizing overall trends.',
          category: 'Task Achievement / Task Response',
        });
      }
    }

    if (mode === 'band7_plus') {
      improved = improved
        .replace(/\bshows\b/i, 'illustrates')
        .replace(/\bgives information about\b/gi, 'presents data regarding')
        .replace(/\bBut\b/g, 'However,')
        .replace(/\bAlso,\b/g, 'Furthermore,');
    }

    return {
      id: `ver-int-${Date.now()}`,
      mode,
      engineUsed: 'internal',
      text: improved,
      keyChanges: keyChanges.reverse().slice(0, 14),
      disclaimer,
      createdAt: new Date().toISOString(),
    };
  }

  // 'band8_demo' or 'model_answer': produce a clean structured IELTS template tailored to the exact prompt
  let demoText = '';
  if (task.format === 'academic' && task.taskNumber === 1) {
    const c = task.chartSpec;
    const firstSeries = c?.series?.[0]?.name ?? 'the primary category';
    const cats = c?.categories?.length ? `${c.categories[0]} to ${c.categories[c.categories.length - 1]}` : 'the recorded period';
    demoText = [
      `The provided visual illustrates key patterns concerning ${task.title.toLowerCase()} across ${cats}.`,
      `Overall, the most prominent trend is a marked divergence between ${firstSeries} and the remaining categories, with notable shifts occurring between the initial and final benchmarks.`,
      `Looking closely at the primary figures, ${firstSeries} accounted for a substantial share at the outset before undergoing a pronounced change over the observed timeframe. By contrast, secondary categories exhibited more moderate fluctuations while remaining comparatively consistent.`,
      `In terms of direct comparisons, the gap between the highest and lowest figures widened noticeably by the end of the period, underscoring the structural shift highlighted in the overview.`,
    ].join('\n\n');
  } else if (task.format === 'general' && task.taskNumber === 1) {
    const bullets = task.bulletPoints ?? [
      'explain the purpose of writing',
      'provide essential details',
      'propose the next steps',
    ];
    const isFormal = evalResult.taskRecognition?.letterTone === 'formal';
    const greeting = isFormal ? 'Dear Sir or Madam,' : 'Dear Alex,';
    const signOff = isFormal ? 'Yours faithfully,\n[Your Name]' : 'Best wishes,\n[Your Name]';
    demoText = [
      greeting,
      `I am writing regarding ${task.title.toLowerCase()}, as I wanted to address each point clearly and promptly.`,
      `First, to ${bullets[0] || 'clarify the situation'}, the core details are outlined below so that there is no ambiguity about the timeline or expectations.`,
      `In addition, regarding ${bullets[1] || 'the key arrangements'}, I would like to highlight the practical considerations involved and ensure everything proceeds smoothly.`,
      `Finally, ${bullets[2] || 'concerning the next steps'}, please let me know your thoughts at your earliest convenience so we can finalize the matter accordingly.`,
      signOff,
    ].join('\n\n');
  } else {
    demoText = [
      `Public debate surrounding ${task.title.toLowerCase()} has intensified in recent years as societies weigh economic priorities against long-term social outcomes. While differing viewpoints exist, a balanced examination reveals why targeted policy and individual responsibility must operate together.`,
      `On the one hand, proponents highlight tangible practical benefits. When institutions invest systematically in transparent standards and infrastructure, communities experience measurable improvements in efficiency, equity, and daily quality of life. For example, regions that pair public funding with clear accountability consistently report stronger long-term participation and higher satisfaction rates.`,
      `On the other hand, relying on a single approach without considering side effects can create unintended pressures. Rapid implementation without adequate safeguards often places disproportionate costs on lower-income households or smaller organizations, undermining public trust and slowing adoption.`,
      `In conclusion, although competing perspectives merit careful consideration, the strongest outcomes arise from combining clear structural support with adaptable, evidence-based implementation.`,
    ].join('\n\n');
  }

  keyChanges.push({
    before: '[Original draft structure]',
    after: '[High-band structured demonstration]',
    reason: isRu
      ? 'Сформирован структурный образец с ясным введением, развитыми абзацами и академическими связками.'
      : 'Constructed a clear high-band demonstration highlighting cohesive paragraphing and formal register.',
    category: 'Structure & Style',
  });

  return {
    id: `ver-int-${Date.now()}`,
    mode,
    engineUsed: 'internal',
    text: demoText,
    keyChanges,
    disclaimer,
    createdAt: new Date().toISOString(),
  };
}

export function generateLocalPersonalizedExercises(
  errorJournal: ErrorJournalEntry[],
  feedbackLanguage: 'ru' | 'en'
): PersonalizedExercise[] {
  const isRu = feedbackLanguage !== 'en';
  const active = errorJournal.filter((e) => !e.mastered).slice(0, 6);
  const exercises: PersonalizedExercise[] = [];

  active.forEach((entry, idx) => {
    const subLower = entry.subRule.toLowerCase();
    const recent = entry.examples[0];

    if (subLower.includes('article')) {
      exercises.push({
        id: `ex-int-${Date.now()}-${idx}`,
        targetSubRule: entry.subRule,
        category: entry.category,
        exerciseType: 'article_choice',
        sourceEngine: 'internal',
        difficulty: 'foundation',
        prompt: isRu
          ? 'Выберите вариант с правильным употреблением артикля a / an:'
          : 'Choose the sentence with accurate a / an usage:',
        sentenceWithBlankOrError: 'Local councils proposed ___ urban transit expansion within ___ hour of the vote.',
        options: ['an / an', 'a / an', 'an / a', 'a / a'],
        correctIndex: 0,
        explanation: isRu
          ? 'Оба слова («urban» и «hour» с немой h) начинаются с гласного звука, поэтому требуется артикль «an».'
          : 'Both "urban" and "hour" (silent h) begin with a vowel sound and require "an".',
      });
    } else if (subLower.includes('preposition') || subLower.includes('despite') || subLower.includes('reach')) {
      exercises.push({
        id: `ex-int-${Date.now()}-${idx}`,
        targetSubRule: entry.subRule,
        category: entry.category,
        exerciseType: 'preposition_fit',
        sourceEngine: 'internal',
        difficulty: 'intermediate',
        prompt: isRu
          ? 'Выберите грамматически точное предложение без лишних или неверных предлогов:'
          : 'Select the sentence with accurate IELTS preposition usage:',
        sentenceWithBlankOrError: recent
          ? `${recent.originalPhrase} → ?`
          : 'The figure reached ___ 62% despite ___ rising costs.',
        options: [
          'The figure reached 62% despite rising costs.',
          'The figure reached to 62% despite of rising costs.',
          'The figure reached 62% despite of rising costs.',
          'The figure reached to 62% despite rising costs.',
        ],
        correctIndex: 0,
        explanation: isRu
          ? 'Глагол «reach» и предлог «despite» не требуют «to» или «of».'
          : '"Reach" is transitive (no "to") and "despite" never takes "of".',
      });
    } else if (subLower.includes('collocation') || entry.category === 'Collocations') {
      exercises.push({
        id: `ex-int-${Date.now()}-${idx}`,
        targetSubRule: entry.subRule,
        category: entry.category,
        exerciseType: 'collocation',
        sourceEngine: 'internal',
        difficulty: 'intermediate',
        prompt: isRu
          ? 'Выберите естественную академическую коллокацию уровня Band 7.5+:'
          : 'Choose the natural academic collocation:',
        sentenceWithBlankOrError: 'Universities must ___ extensive research before implementing new policies.',
        options: ['conduct', 'make a', 'do a', 'take a'],
        correctIndex: 0,
        explanation: isRu
          ? 'Со словом «research» в академическом английском сочетаются глаголы «conduct» и «carry out».'
          : 'Research collocates naturally with "conduct" or "carry out".',
      });
    } else if (subLower.includes('agreement') || subLower.includes('tense')) {
      exercises.push({
        id: `ex-int-${Date.now()}-${idx}`,
        targetSubRule: entry.subRule,
        category: entry.category,
        exerciseType: 'sentence_correction',
        sourceEngine: 'internal',
        difficulty: 'foundation',
        prompt: isRu
          ? 'Выберите вариант с корректным согласованием подлежащего и сказуемого:'
          : 'Select the sentence with accurate subject-verb agreement:',
        sentenceWithBlankOrError: recent
          ? `Исправьте шаблон: "${recent.originalPhrase}"`
          : 'In 1900, Manhattan’s population ___ significantly while other districts ___ rapidly.',
        options: [
          'grew / expanded',
          'grow / expands',
          'grows / expanded',
          'were growing / was expanding',
        ],
        correctIndex: 0,
        explanation: isRu
          ? 'Для завершённого периода в прошлом (1900) оба сказуемых должны стоять в Past Simple.'
          : 'Historical events in 1900 require consistent Past Simple verbs.',
      });
    } else {
      const targetFix = recent?.correction || 'significantly higher';
      const targetWrong = recent?.originalPhrase || 'more better';
      exercises.push({
        id: `ex-int-${Date.now()}-${idx}`,
        targetSubRule: entry.subRule,
        category: entry.category,
        exerciseType: 'sentence_correction',
        sourceEngine: 'internal',
        difficulty: 'intermediate',
        prompt: isRu
          ? `Исправьте ошибку из вашего журнала (${entry.subRule}):`
          : `Fix the recurring pattern from your journal (${entry.subRule}):`,
        sentenceWithBlankOrError: `Original fragment: "${targetWrong}"`,
        options: [
          targetFix,
          targetWrong,
          `${targetWrong} very`,
          `more ${targetWrong}`,
        ],
        correctIndex: 0,
        explanation:
          recent?.explanation ||
          (isRu
            ? `Точная форма «${targetFix}» устраняет ошибку типа ${entry.subRule}.`
            : `Using "${targetFix}" resolves the ${entry.subRule} issue.`),
      });
    }
  });

  return exercises.slice(0, 6);
}
