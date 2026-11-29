import type {
  AnnotationCategory,
  ErrorJournalEntry,
  MasteryQuizQuestion,
  MasteryQuizQuestionType,
  Submission,
} from '../src/types/ielts.ts';

export interface ExtractedQuizWordTarget {
  normKey: string;
  targetWord: string;
  expectedCorrection: string;
  explanation: string;
  ruleKey: string;
  subRule: string;
  category: AnnotationCategory;
  occurrences: number;
  mastered: boolean;
  taskTitle: string;
  sentenceWithBlank: string;
  sentenceWithMistake: string;
  isLexical: boolean;
}

const LEXICAL_CATEGORIES = new Set<string>([
  'Vocabulary',
  'Collocations',
  'Spelling',
  'Register and Style',
]);

const LEXICAL_SUBRULE_RE =
  /vocab|lexical|collocat|register|style|spell|word|precision|synonym|academic|countab|prepos|informal|repetit/i;

const ACADEMIC_DISTRACTOR_POOL = [
  'ubiquitous',
  'detrimental',
  'mitigate',
  'exacerbate',
  'substantial',
  'pronounced',
  'pivotal',
  'paramount',
  'indispensable',
  'comprehensive',
  'viable',
  'feasible',
  'prevalent',
  'escalating',
  'disparity',
  'allocation',
  'infrastructure',
  'consequently',
  'nevertheless',
  'fluctuate',
];

const CLEAN_VALID_PHRASES = [
  'a considerable proportion of',
  'play a pivotal role',
  'exert a detrimental impact',
  'in the contemporary era',
  'mitigate the severity of',
  'allocate substantial resources',
  'undergo a pronounced shift',
  'address underlying causes',
  'achieve sustainable growth',
  'foster long-term resilience',
];

function cleanEdgePunct(raw: string): string {
  return raw
    .trim()
    .replace(/^["'“”‘’(\[\s]+|["'“”‘’)\]\s.,!?;:]+$/g, '')
    .replace(/\s+/g, ' ');
}

function extractConciseWordOrPhrase(originalPhrase: string, correction: string): string {
  const cleaned = cleanEdgePunct(originalPhrase);
  if (!cleaned) return '';
  const origWords = cleaned.split(' ').filter(Boolean);
  if (origWords.length <= 4) return cleaned;

  const corrWords = cleanEdgePunct(correction)
    .toLowerCase()
    .split(' ')
    .map((w) => w.replace(/[^a-z0-9'-]/gi, ''))
    .filter(Boolean);
  const corrSet = new Set(corrWords);

  const differingIndices: number[] = [];
  origWords.forEach((w, idx) => {
    const norm = w.toLowerCase().replace(/[^a-z0-9'-]/gi, '');
    if (norm && !corrSet.has(norm)) {
      differingIndices.push(idx);
    }
  });

  if (differingIndices.length > 0) {
    const start = differingIndices[0];
    const slice: string[] = [];
    for (let i = start; i < origWords.length && slice.length < 3; i++) {
      slice.push(origWords[i].replace(/^[.,!?;:]+|[.,!?;:]+$/g, ''));
      if (!differingIndices.includes(i + 1) && slice.length >= 1) {
        break;
      }
    }
    const joined = slice.filter(Boolean).join(' ');
    if (joined) return joined;
  }

  return origWords.slice(0, 3).join(' ');
}

function findSentenceInSubmission(
  submissions: Submission[],
  submissionId: string,
  phrase: string
): string | null {
  if (!submissionId || !phrase) return null;
  const sub = submissions.find((s) => s.id === submissionId);
  if (!sub) return null;

  const targetLower = phrase.toLowerCase();
  for (const part of [sub.task2, sub.task1]) {
    if (!part || part.revisions.length === 0) continue;
    for (let r = part.revisions.length - 1; r >= 0; r--) {
      const text = part.revisions[r].essayText;
      if (!text) continue;
      const sentences = text
        .split(/(?<=[.!?])\s+|\n+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 12);
      const match = sentences.find((s) => s.toLowerCase().includes(targetLower));
      if (match) {
        return match.length > 220 ? `${match.slice(0, 217).trimEnd()}…` : match;
      }
    }
  }
  return null;
}

function replaceFirstCaseInsensitive(text: string, search: string, replacement: string): string {
  const idx = text.toLowerCase().indexOf(search.toLowerCase());
  if (idx === -1) return text;
  return `${text.slice(0, idx)}${replacement}${text.slice(idx + search.length)}`;
}

function shuffleWithCorrectIndex(
  correctOption: string,
  distractors: string[]
): { options: string[]; correctIndex: number } {
  const uniqueDistractors: string[] = [];
  const seen = new Set<string>([correctOption.toLowerCase()]);

  for (const d of distractors) {
    const cleaned = cleanEdgePunct(d);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueDistractors.push(cleaned);
    if (uniqueDistractors.length === 3) break;
  }

  for (const fallback of ACADEMIC_DISTRACTOR_POOL) {
    if (uniqueDistractors.length >= 3) break;
    const key = fallback.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      uniqueDistractors.push(fallback);
    }
  }

  const combined = [correctOption, ...uniqueDistractors.slice(0, 3)];
  for (let i = combined.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [combined[i], combined[j]] = [combined[j], combined[i]];
  }

  return {
    options: combined,
    correctIndex: combined.findIndex((o) => o.toLowerCase() === correctOption.toLowerCase()),
  };
}

function buildNearMissDistractors(target: ExtractedQuizWordTarget): string[] {
  const wrong = target.targetWord;
  const corr = target.expectedCorrection;
  const traps: string[] = [];

  if (wrong && wrong.toLowerCase() !== corr.toLowerCase()) {
    traps.push(wrong);
  }

  const lowerCorr = corr.toLowerCase();
  if (/despite/i.test(lowerCorr)) {
    traps.push('despite of', 'although of');
  } else if (/information/i.test(lowerCorr)) {
    traps.push('informations', 'an information');
  } else if (/advice/i.test(lowerCorr)) {
    traps.push('advices', 'an advice');
  } else if (/research/i.test(lowerCorr)) {
    traps.push('make a research', 'do a researches');
  } else if (/reach/i.test(lowerCorr)) {
    traps.push('reached to', 'reaching into');
  } else if (/discuss/i.test(lowerCorr)) {
    traps.push('discuss about', 'discussing regarding');
  } else if (/nowadays|contemporary|currently/i.test(lowerCorr)) {
    traps.push('nowadays in modern time', 'at nowadays');
  } else if (/significant|substantial|pronounced|pivotal|detrimental/i.test(lowerCorr)) {
    traps.push('very big', 'a lot of big', 'so much high');
  } else if (/mitigate|alleviate/i.test(lowerCorr)) {
    traps.push('finish all the problem', 'make smaller problem');
  } else if (corr.split(' ').length === 1) {
    // Subtle morphological or register distractors for single words
    if (!corr.endsWith('s')) traps.push(`${corr}s`);
    traps.push(`more ${corr}`, `very ${wrong.split(' ')[0] || 'good'}`);
  } else {
    const words = corr.split(' ');
    if (words.length >= 2) {
      traps.push(`${words[0]} about ${words.slice(1).join(' ')}`);
    }
  }

  return traps;
}

export function extractQuizWordTargets(
  errorJournal: ErrorJournalEntry[],
  submissions: Submission[]
): ExtractedQuizWordTarget[] {
  const sortedEntries = [...errorJournal].sort((a, b) => {
    const aLex =
      LEXICAL_CATEGORIES.has(a.category) || LEXICAL_SUBRULE_RE.test(a.subRule) ? 1 : 0;
    const bLex =
      LEXICAL_CATEGORIES.has(b.category) || LEXICAL_SUBRULE_RE.test(b.subRule) ? 1 : 0;
    if (bLex !== aLex) return bLex - aLex;
    if (a.mastered !== b.mastered) return a.mastered ? 1 : -1;
    return (b.occurrences || 0) - (a.occurrences || 0);
  });

  const seenTargets = new Set<string>();
  const targets: ExtractedQuizWordTarget[] = [];

  for (const entry of sortedEntries) {
    const isLexical =
      LEXICAL_CATEGORIES.has(entry.category) || LEXICAL_SUBRULE_RE.test(entry.subRule);

    for (const ex of entry.examples) {
      const targetWord = extractConciseWordOrPhrase(ex.originalPhrase, ex.correction);
      const expectedCorrection = cleanEdgePunct(ex.correction);
      if (!targetWord || !expectedCorrection) continue;
      if (targetWord.toLowerCase() === expectedCorrection.toLowerCase()) continue;

      const normKey = `${targetWord.toLowerCase()}->${expectedCorrection.toLowerCase()}`;
      if (seenTargets.has(normKey)) continue;
      seenTargets.add(normKey);

      const essaySentence = findSentenceInSubmission(
        submissions,
        ex.submissionId,
        ex.originalPhrase
      );

      const sentenceWithMistake =
        essaySentence ??
        `In IELTS essay context (${ex.taskTitle || 'Writing'}): "... ${targetWord} ..."`;
      const sentenceWithBlank = essaySentence
        ? replaceFirstCaseInsensitive(essaySentence, ex.originalPhrase, '___')
        : `Complete the sentence accurately for IELTS: In this essay context, replace "${targetWord}" with ___ .`;

      targets.push({
        normKey,
        targetWord,
        expectedCorrection,
        explanation: ex.explanation || `Use "${expectedCorrection}" instead of "${targetWord}" (${entry.subRule}).`,
        ruleKey: entry.key,
        subRule: entry.subRule,
        category: entry.category,
        occurrences: entry.occurrences,
        mastered: entry.mastered,
        taskTitle: ex.taskTitle || 'IELTS Writing',
        sentenceWithBlank,
        sentenceWithMistake,
        isLexical,
      });
    }
  }

  return targets;
}

export function generateLocalMasteryQuiz(params: {
  errorJournal: ErrorJournalEntry[];
  submissions: Submission[];
  feedbackLanguage: 'ru' | 'en';
  count?: number;
}): MasteryQuizQuestion[] {
  const isRu = params.feedbackLanguage !== 'en';
  const questionCount = params.count ?? 5;
  const targets = extractQuizWordTargets(params.errorJournal, params.submissions);

  if (targets.length === 0) return [];

  const allCorrectionsPool = targets.map((t) => t.expectedCorrection);
  const allTargetWordsPool = targets.map((t) => t.targetWord);

  const questionTypes: MasteryQuizQuestionType[] = [
    'context_replacement',
    'academic_upgrade',
    'error_identification',
    'precision_match',
    'context_replacement',
  ];

  const questions: MasteryQuizQuestion[] = [];

  for (let idx = 0; idx < questionCount; idx++) {
    const target = targets[idx % targets.length];
    // Vary question type if reusing a word because journal has < 5 distinct words
    const cycleShift = Math.floor(idx / targets.length);
    const qType = questionTypes[(idx + cycleShift) % questionTypes.length];

    const otherCorrections = allCorrectionsPool.filter(
      (c) => c.toLowerCase() !== target.expectedCorrection.toLowerCase()
    );
    const otherMistakes = allTargetWordsPool.filter(
      (w) => w.toLowerCase() !== target.targetWord.toLowerCase()
    );
    const nearMisses = buildNearMissDistractors(target);

    if (qType === 'error_identification') {
      const validPool = [
        target.expectedCorrection,
        ...otherCorrections,
        ...CLEAN_VALID_PHRASES,
      ].filter((p) => p.toLowerCase() !== target.targetWord.toLowerCase());

      const { options, correctIndex } = shuffleWithCorrectIndex(target.targetWord, validPool);

      questions.push({
        id: `mq-${Date.now()}-${idx}`,
        targetWord: target.targetWord,
        expectedCorrection: target.expectedCorrection,
        ruleKey: target.ruleKey,
        subRule: target.subRule,
        category: target.category,
        questionType: 'error_identification',
        prompt: isRu
          ? `Какой вариант из вашего журнала ошибок является неточным или снижает балл по правилу «${target.subRule}»?`
          : `Which expression from your Error Journal weakens accuracy under "${target.subRule}"?`,
        contextSentence: target.sentenceWithMistake,
        options,
        correctIndex,
        explanation: isRu
          ? `Неточный вариант: «${target.targetWord}». В IELTS следует использовать «${target.expectedCorrection}». ${target.explanation}`
          : `"${target.targetWord}" should be revised to "${target.expectedCorrection}". ${target.explanation}`,
        occurrences: target.occurrences,
        taskTitle: target.taskTitle,
      });
    } else if (qType === 'academic_upgrade') {
      const { options, correctIndex } = shuffleWithCorrectIndex(target.expectedCorrection, [
        ...nearMisses,
        ...otherMistakes,
        ...otherCorrections,
      ]);

      questions.push({
        id: `mq-${Date.now()}-${idx}`,
        targetWord: target.targetWord,
        expectedCorrection: target.expectedCorrection,
        ruleKey: target.ruleKey,
        subRule: target.subRule,
        category: target.category,
        questionType: 'academic_upgrade',
        prompt: isRu
          ? `В работе «${target.taskTitle}» встретилось выражение «${target.targetWord}». Какая замена лучше всего соответствует уровню IELTS Band 7.5+?`
          : `In "${target.taskTitle}", you used "${target.targetWord}". Which replacement best achieves IELTS Band 7.5+ accuracy and register?`,
        contextSentence: target.sentenceWithMistake,
        options,
        correctIndex,
        explanation: isRu
          ? `Точная замена для «${target.targetWord}» — «${target.expectedCorrection}». ${target.explanation}`
          : `Replace "${target.targetWord}" with "${target.expectedCorrection}". ${target.explanation}`,
        occurrences: target.occurrences,
        taskTitle: target.taskTitle,
      });
    } else if (qType === 'precision_match') {
      const { options, correctIndex } = shuffleWithCorrectIndex(target.expectedCorrection, [
        target.targetWord,
        ...nearMisses,
        ...otherCorrections,
      ]);

      questions.push({
        id: `mq-${Date.now()}-${idx}`,
        targetWord: target.targetWord,
        expectedCorrection: target.expectedCorrection,
        ruleKey: target.ruleKey,
        subRule: target.subRule,
        category: target.category,
        questionType: 'precision_match',
        prompt: isRu
          ? `Выберите корректный академический вариант вместо «${target.targetWord}» (${target.category}):`
          : `Select the accurate IELTS correction for "${target.targetWord}" (${target.category}):`,
        contextSentence: target.explanation,
        options,
        correctIndex,
        explanation: isRu
          ? `Правильный выбор: «${target.expectedCorrection}» вместо «${target.targetWord}».`
          : `Accurate choice: "${target.expectedCorrection}" instead of "${target.targetWord}".`,
        occurrences: target.occurrences,
        taskTitle: target.taskTitle,
      });
    } else {
      const { options, correctIndex } = shuffleWithCorrectIndex(target.expectedCorrection, [
        ...nearMisses,
        ...otherMistakes,
        ...otherCorrections,
      ]);

      questions.push({
        id: `mq-${Date.now()}-${idx}`,
        targetWord: target.targetWord,
        expectedCorrection: target.expectedCorrection,
        ruleKey: target.ruleKey,
        subRule: target.subRule,
        category: target.category,
        questionType: 'context_replacement',
        prompt: isRu
          ? `Заполните пропуск, заменив ошибочное выражение «${target.targetWord}» на корректное:`
          : `Fill in the blank to replace the misused phrase "${target.targetWord}":`,
        contextSentence: target.sentenceWithBlank,
        options,
        correctIndex,
        explanation: isRu
          ? `Правильный вариант: «${target.expectedCorrection}» (вместо «${target.targetWord}»). ${target.explanation}`
          : `Correct replacement: "${target.expectedCorrection}" (replacing "${target.targetWord}"). ${target.explanation}`,
        occurrences: target.occurrences,
        taskTitle: target.taskTitle,
      });
    }
  }

  return questions;
}
