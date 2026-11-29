import type {
  AnnotationCategory,
  ContextualGrammarSummary,
  TaskEvaluation,
  TextAnnotation,
  WritingTask,
} from '../src/types/ielts.ts';
import type { InternalFinding } from './internalExaminer/grammarEngine.ts';
import type { AnalyzedSentence, NlpDocumentAnalysis } from './internalExaminer/nlpEngine.ts';

const GRAMMAR_OR_LEXICAL_CATEGORIES = new Set<AnnotationCategory>([
  'Grammar',
  'Sentence Structure',
  'Punctuation',
  'Vocabulary',
  'Collocations',
  'Spelling',
  'Register and Style',
]);

function preserveCase(template: string, replacement: string): string {
  if (!template || !replacement) return replacement;
  if (template[0] === template[0].toUpperCase() && template[0] !== template[0].toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function buildSentenceWithReplacement(
  sentenceText: string,
  relStart: number,
  relEnd: number,
  replacement: string
): string {
  if (
    relStart < 0 ||
    relEnd <= relStart ||
    relEnd > sentenceText.length ||
    !replacement ||
    replacement.startsWith('[')
  ) {
    return sentenceText;
  }
  return `${sentenceText.slice(0, relStart)}${replacement}${sentenceText.slice(relEnd)}`;
}

function findSentenceForAnnotation(
  doc: NlpDocumentAnalysis,
  ann: Pick<TextAnnotation, 'startIndex' | 'endIndex' | 'originalPhrase'>
): AnalyzedSentence | undefined {
  if (ann.startIndex >= 0) {
    const byOffset = doc.sentences.find(
      (s) => ann.startIndex >= s.startIndex && ann.startIndex <= s.endIndex
    );
    if (byOffset) return byOffset;
  }
  const needle = ann.originalPhrase.toLowerCase();
  if (needle.length >= 2) {
    return doc.sentences.find((s) => s.text.toLowerCase().includes(needle));
  }
  return undefined;
}

function describeSentenceGrammarFrame(
  sen: AnalyzedSentence | undefined,
  isRu: boolean
): string {
  if (!sen) {
    return isRu
      ? 'Контекст предложения требует точного соблюдения грамматической и сочетаемостной нормы IELTS.'
      : 'Sentence context requires strict adherence to IELTS grammatical and collocational accuracy.';
  }

  const parts: string[] = [];
  if (isRu) {
    const complexityLabel =
      sen.complexity === 'complex'
        ? 'сложноподчинённом предложении'
        : sen.complexity === 'compound-complex'
        ? 'смешанной сложной конструкции'
        : sen.complexity === 'compound'
        ? 'сложносочинённом предложении'
        : 'простом предложении';
    parts.push(`Фрагмент употреблён в ${complexityLabel} (абзац ${sen.paragraphIndex + 1}, ${sen.wordCount} сл.)`);
    if (/\b(in|between|from|during|since)\s+(?:18\d{2}|19\d{2}|20[0-2]\d)\b/i.test(sen.text)) {
      parts.push('рядом с историческим временным маркером');
    } else if (/\b(nowadays|currently|today|in recent years|since)\b/i.test(sen.text)) {
      parts.push('в контексте актуального/продолженного времени');
    }
    if (sen.hasPassiveVoice) parts.push('с пассивной формой сказуемого');
    if (sen.hasRelativeClause) parts.push('с определительным придаточным (relative clause)');
    if (sen.hasConditional) parts.push('в условной конструкции');
    return `${parts.join(' ')}.`;
  }

  const complexityLabel =
    sen.complexity === 'complex'
      ? 'complex subordinate clause'
      : sen.complexity === 'compound-complex'
      ? 'compound-complex structure'
      : sen.complexity === 'compound'
      ? 'compound clause'
      : 'simple clause';
  parts.push(`Occurs inside a ${complexityLabel} (Paragraph ${sen.paragraphIndex + 1}, ${sen.wordCount} words)`);
  if (/\b(in|between|from|during|since)\s+(?:18\d{2}|19\d{2}|20[0-2]\d)\b/i.test(sen.text)) {
    parts.push('anchored to an explicit historical timeframe');
  } else if (/\b(nowadays|currently|today|in recent years|since)\b/i.test(sen.text)) {
    parts.push('under a present/present-perfect time anchor');
  }
  if (sen.hasPassiveVoice) parts.push('with passive voice syntax');
  if (sen.hasRelativeClause) parts.push('with an embedded relative clause');
  if (sen.hasConditional) parts.push('within a conditional frame');
  return `${parts.join(' ')}.`;
}

export function mapAnnotationToIeltsRuleReference(
  ann: Pick<TextAnnotation, 'category' | 'subRule' | 'severity'>,
  isRu: boolean
): string {
  const cat = ann.category;
  const sub = ann.subRule.toLowerCase();

  if (cat === 'Grammar' || cat === 'Sentence Structure' || cat === 'Punctuation') {
    if (sub.includes('agreement') || sub.includes('sva')) {
      return isRu
        ? 'GRA (Band 5→7): Согласование подлежащего и сказуемого (SVA) — регулярные сбои снижают долю безошибочных предложений и ограничивают GRA уровнем Band 5.5–6.0.'
        : 'GRA (Band 5→7): Subject-Verb Agreement — recurring SVA errors reduce error-free sentence rate and cap GRA around Band 5.5–6.0.';
    }
    if (sub.includes('tense') || sub.includes('past') || sub.includes('present perfect')) {
      return isRu
        ? 'GRA (Band 6→7): Согласование времён с контекстным маркером — нарушение временной рамки не позволяет поставить Band 7.0+ за контроль грамматики.'
        : 'GRA (Band 6→7): Contextual Tense Consistency — mixing tenses against time markers blocks Band 7.0+ control of grammar.';
    }
    if (sub.includes('comma splice') || sub.includes('fragment') || sub.includes('double conjunction') || sub.includes('clause')) {
      return isRu
        ? 'GRA & CC (Band 5→7): Границы предложений и структура придаточных — склейки (comma splices), обрывы или двойные союзы снижают оценку и за GRA, и за связность.'
        : 'GRA & CC (Band 5→7): Clause Boundaries & Subordination — comma splices, fragments, or double conjunctions lower both GRA and Coherence.';
    }
    if (sub.includes('article') || sub.includes('quantifier') || sub.includes('countable') || sub.includes('preposition')) {
      return isRu
        ? 'GRA (Band 6→8): Точность артиклей, предлогов и квантификаторов — для Band 7.0+ ошибки в служебных словах должны быть единичными.'
        : 'GRA (Band 6→8): Article, Preposition & Quantifier Precision — Band 7.0+ requires consistently accurate determiners and prepositions.';
    }
    return isRu
      ? 'GRA (Band 6→7): Грамматическая точность и сложность — по дескриптору Band 7 большинство сложных конструкций должно строиться без системных ошибок.'
      : 'GRA (Band 6→7): Grammatical Range & Accuracy — Band 7 requires frequent error-free sentences across complex structures.';
  }

  if (cat === 'Collocations' || cat === 'Vocabulary' || cat === 'Spelling' || cat === 'Register and Style') {
    if (cat === 'Spelling') {
      return isRu
        ? 'LR (Band 5→7): Орфография и словообразование — заметные ошибки написания ограничивают Lexical Resource уровнем Band 5.5–6.0.'
        : 'LR (Band 5→7): Spelling & Word Formation — noticeable spelling errors restrict Lexical Resource to Band 5.5–6.0.';
    }
    if (cat === 'Collocations') {
      return isRu
        ? 'LR (Band 6→8): Точность академических коллокаций — естественная сочетаемость («conduct research», «make an effort») обязательна для Band 7.0+.'
        : 'LR (Band 6→8): Collocational Precision — natural academic collocations are explicitly required for Lexical Resource Band 7.0+.';
    }
    if (cat === 'Register and Style') {
      return isRu
        ? 'LR & TR (Band 6→7): Академический стиль и уместность — разговорные штампы и шаблоны снижают оценку гибкости словаря (style and collocation).'
        : 'LR & TR (Band 6→7): Academic Register & Style — informal phrasing or boilerplate filler undermines awareness of style and collocation.';
    }
    return isRu
      ? 'LR (Band 6→8): Лексическая точность в контексте — для Band 7.0+ слова должны точно передавать оттенок значения без калькирования.'
      : 'LR (Band 6→8): Contextual Word Choice — Band 7.0+ requires flexible vocabulary with accurate semantic nuance.';
  }

  return isRu
    ? 'TA/TR & CC (Band 6→7): Точность содержания и логическая связность в рамках официальной шкалы IELTS.'
    : 'TA/TR & CC (Band 6→7): Task coverage and logical progression under official IELTS descriptors.';
}

/**
 * Context-aware grammar & lexical detector catching clause-level patterns that rely on
 * sentence context (long-distance SVA across prepositional/relative modifiers, double conjunctions,
 * quantifier countability, tense-adverbial clashes, and academic collocation register).
 */
export function analyzeContextualGrammarAndLexis(params: {
  doc: NlpDocumentAnalysis;
  task: WritingTask;
  existingFindings?: InternalFinding[];
  feedbackLanguage: 'ru' | 'en';
}): InternalFinding[] {
  const { doc, task, existingFindings = [], feedbackLanguage } = params;
  const isRu = feedbackLanguage !== 'en';
  const findings: InternalFinding[] = [];
  const occupied: Array<{ start: number; end: number }> = existingFindings.map((f) => ({
    start: f.startIndex,
    end: f.endIndex,
  }));

  const pushIfFree = (finding: InternalFinding) => {
    const overlaps = occupied.some(
      (r) => !(finding.endIndex <= r.start || finding.startIndex >= r.end)
    );
    if (overlaps) return;
    occupied.push({ start: finding.startIndex, end: finding.endIndex });
    findings.push(finding);
  };

  for (const sen of doc.sentences) {
    // 1. Long-distance Subject-Verb Agreement across prepositional / relative phrases
    // e.g., "The percentage of urban residents who commute daily have risen" -> "has"
    const longSvaSingularRegex =
      /\b(the\s+(?:number|percentage|proportion|share|rate|level|amount|quality|cost|price|use|impact|growth|rise|decline|lack|availability|majority)\s+of\s+(?:[a-z]+(?:\s+[a-z]+){0,4}))\s+(are|were|have|do|show|indicate|suggest|demonstrate|cause|lead|create|make|require|increase|decrease|grow|rise|fall)\b/gi;
    let m: RegExpExecArray | null;
    while ((m = longSvaSingularRegex.exec(sen.text)) !== null) {
      const subjectPhrase = m[1];
      const badVerb = m[2];
      // Guard: if "the majority of + plural noun" is used, plural verb can be acceptable in modern usage — skip "majority"
      if (/\bmajority\b/i.test(subjectPhrase)) continue;
      // Guard: skip if subject phrase includes relative pronoun + plural subject right before verb like "students who work are"
      if (/\b(?:who|that|which)\b/i.test(subjectPhrase) && !/\b(?:is|was|has|does)\b/i.test(subjectPhrase)) {
        // Still catch when the whole head noun governs the matrix verb cleanly only if short
        if (subjectPhrase.split(/\s+/).length > 7) continue;
      }

      const verbMap: Record<string, string> = {
        are: 'is',
        were: 'was',
        have: 'has',
        do: 'does',
        show: 'shows',
        indicate: 'indicates',
        suggest: 'suggests',
        demonstrate: 'demonstrates',
        cause: 'causes',
        lead: 'leads',
        create: 'creates',
        make: 'makes',
        require: 'requires',
        increase: 'increases',
        decrease: 'decreases',
        grow: 'grows',
        rise: 'rises',
        fall: 'falls',
      };
      const fixedVerb = preserveCase(badVerb, verbMap[badVerb.toLowerCase()] ?? badVerb);
      const verbOffsetInMatch = m[0].length - badVerb.length;
      const absStart = sen.startIndex + m.index + verbOffsetInMatch;
      const absEnd = absStart + badVerb.length;

      pushIfFree({
        id: `ctx-sva-${absStart}`,
        startIndex: absStart,
        endIndex: absEnd,
        originalPhrase: badVerb,
        correction: fixedVerb,
        category: 'Grammar',
        subRule: 'Long-Distance Subject-Verb Agreement',
        severity: 'error',
        confidence: 'high',
        findingSource: 'hybrid',
        explanation: isRu
          ? `Главное подлежащее «${subjectPhrase}» стоит в единственном числе (ядро фразы — существительное до предлога "of"), поэтому в данном контексте требуется глагол в единственном числе «${fixedVerb}» вместо «${badVerb}».`
          : `The head noun of the subject phrase ("${subjectPhrase}") is singular before the "of"-modifier, so the governing verb must be singular ("${fixedVerb}" rather than "${badVerb}").`,
        whyIncorrect: isRu
          ? 'Ложное согласование по ближайшему существительному множественного числа после "of" вместо главного слова подлежащего.'
          : 'Verb agrees with a nearby plural noun inside the prepositional phrase rather than the singular head noun.',
        ieltsImpact: isRu
          ? 'В IELTS Grammatical Range and Accuracy ошибки согласования в сложных именных группах (noun phrases) не дают подняться выше Band 6.0.'
          : 'Subject-verb agreement errors across complex noun phrases block Band 7.0+ under Grammatical Range and Accuracy.',
        improvementTip: isRu
          ? 'Мысленно убирайте всё после «of ...» до глагола: "The percentage ... is/has", "The number ... shows".'
          : 'Isolate the head noun before "of..." when selecting the finite verb ("The percentage ... is", "The number ... shows").',
        alternatives: [fixedVerb],
        learningTopic: 'Complex Noun Phrase Agreement',
        sentenceIndex: sen.index,
      });
    }

    // 2. "A (large/growing) number of [plural]" + singular verb -> plural verb
    const aNumberOfRegex =
      /\b(a\s+(?:large|small|growing|significant|considerable|increasing|vast)?\s*number\s+of\s+[a-z]+(?:\s+[a-z]+){0,2})\s+(is|was|has|does)\b/gi;
    while ((m = aNumberOfRegex.exec(sen.text)) !== null) {
      const subj = m[1];
      const badVerb = m[2];
      const pluralMap: Record<string, string> = { is: 'are', was: 'were', has: 'have', does: 'do' };
      const fixedVerb = preserveCase(badVerb, pluralMap[badVerb.toLowerCase()] ?? badVerb);
      const absStart = sen.startIndex + m.index + (m[0].length - badVerb.length);
      const absEnd = absStart + badVerb.length;
      pushIfFree({
        id: `ctx-anumber-${absStart}`,
        startIndex: absStart,
        endIndex: absEnd,
        originalPhrase: badVerb,
        correction: fixedVerb,
        category: 'Grammar',
        subRule: 'Subject-Verb Agreement ("a number of")',
        severity: 'error',
        confidence: 'high',
        findingSource: 'hybrid',
        explanation: isRu
          ? `Конструкция «a number of + существительное во мн. ч.» («${subj}») означает «много / ряд», поэтому в контексте требуется глагол множественного числа «${fixedVerb}» (в отличие от «the number of», где нужен ед. ч.).`
          : `Unlike "the number of", the quantifier phrase "${subj}" means "several/many" and requires a plural verb ("${fixedVerb}").`,
        whyIncorrect: isRu
          ? 'Смешение правил для "the number of" (ед. ч.) и "a number of" (мн. ч.).'
          : 'Confuses singular-governing "the number of" with plural-governing "a number of".',
        ieltsImpact: isRu
          ? 'Ошибки базового согласования с квантификаторами снижают оценку GRA до Band 5.5–6.0.'
          : 'Quantifier-verb agreement slips limit Grammatical Range and Accuracy.',
        improvementTip: isRu
          ? 'Запомните пару IELTS: "The number of students IS rising", но "A large number of students ARE studying".'
          : 'Remember the IELTS contrast: "The number of X is..." vs. "A number of X are...".',
        alternatives: [fixedVerb],
        learningTopic: 'Quantifier & Verb Agreement',
        sentenceIndex: sen.index,
      });
    }

    // 3. Double Conjunctions across clauses ("Although ..., but ..." / "Because ..., so ...")
    const doubleConjMatch =
      /^(Although|Even though|Though)\b([^.!?]{8,140}?),\s+(but|yet|however)\b/i.exec(sen.text) ||
      /^(Because|Since|As)\b([^.!?]{8,140}?),\s+(so|therefore)\b/i.exec(sen.text);
    if (doubleConjMatch && doubleConjMatch.index !== undefined) {
      const subord = doubleConjMatch[1];
      const redundant = doubleConjMatch[3];
      const fullSubMatch = doubleConjMatch[0];
      const commaIdxInSen = fullSubMatch.lastIndexOf(',');
      const absStart = sen.startIndex + commaIdxInSen;
      const absEnd = sen.startIndex + fullSubMatch.length;
      const orig = sen.text.slice(commaIdxInSen, fullSubMatch.length);
      pushIfFree({
        id: `ctx-dblconj-${absStart}`,
        startIndex: absStart,
        endIndex: absEnd,
        originalPhrase: orig,
        correction: ',',
        category: 'Sentence Structure',
        subRule: 'Double Conjunction in Complex Sentence',
        severity: 'error',
        confidence: 'high',
        findingSource: 'hybrid',
        explanation: isRu
          ? `В английском сложноподчинённом предложении уже использован союз «${subord}», поэтому второй сочинительный союз «${redundant}» после запятой избыточен и нарушает структуру придаточного.`
          : `Because the sentence already begins with the subordinator "${subord}", adding "${redundant}" after the comma creates an ungrammatical double conjunction.`,
        whyIncorrect: isRu
          ? 'Одновременное употребление подчинительного и сочинительного союзов (частая калька с русского «Хотя..., но...» / «Потому что..., поэтому...»).'
          : 'Uses both a subordinating conjunction and a coordinating conjunction on the same clause pair.',
        ieltsImpact: isRu
          ? 'Искажение сложных предложений снижает оценку по Grammatical Range and Accuracy (Band 5→6), так как сложная структура выполнена с ошибкой.'
          : 'Faulty complex clause linking holds GRA around Band 5.5–6.0 despite attempting subordination.',
        improvementTip: isRu
          ? 'В английском используйте только один союз: либо «Although X, Y», либо «X, but Y».'
          : 'Keep only one linker per clause pair: either "Although X, Y" or "X, but Y".',
        alternatives: [','],
        learningTopic: 'Subordination vs Coordination',
        sentenceIndex: sen.index,
      });
    }

    // 4. Contextual Countability & Quantifier Mismatches ("amount of people", "less cars", "much reasons")
    const quantifierRegex =
      /\b(amount\s+of\s+(?:people|students|citizens|residents|workers|employees|cars|vehicles|cities|countries|problems|reasons|jobs|hours|opportunities)|(?:less|much)\s+(?:people|students|citizens|residents|workers|employees|cars|vehicles|cities|countries|problems|reasons|jobs|hours|opportunities|advantages|disadvantages|benefits|issues|factors))\b/gi;
    while ((m = quantifierRegex.exec(sen.text)) !== null) {
      const orig = m[0];
      const lower = orig.toLowerCase();
      let corr = orig;
      if (lower.startsWith('amount of ')) {
        corr = preserveCase(orig, orig.replace(/^amount\s+of/i, 'number of'));
      } else if (lower.startsWith('less ')) {
        corr = preserveCase(orig, orig.replace(/^less\b/i, 'fewer'));
      } else if (lower.startsWith('much ')) {
        corr = preserveCase(orig, orig.replace(/^much\b/i, 'many'));
      }
      const absStart = sen.startIndex + m.index;
      pushIfFree({
        id: `ctx-quant-${absStart}`,
        startIndex: absStart,
        endIndex: absStart + orig.length,
        originalPhrase: orig,
        correction: corr,
        category: 'Grammar',
        subRule: 'Countable vs Uncountable Quantifier in Context',
        severity: 'error',
        confidence: 'high',
        findingSource: 'hybrid',
        explanation: isRu
          ? `В данном контексте далее идёт исчисляемое существительное во множественном числе, поэтому вместо «${orig}» по правилам академического английского нужно «${corr}».`
          : `The following noun is plural and countable in this context, requiring "${corr}" instead of "${orig}".`,
        whyIncorrect: isRu
          ? 'Использован квантификатор для неисчисляемых существительных (amount/less/much) перед исчисляемым существительным во множественном числе.'
          : 'Uncountable quantifier paired with a countable plural noun.',
        ieltsImpact: isRu
          ? 'Особенно заметно в IELTS Task 1 при описании статистики: снижает точность как по Grammar, так и по Lexical Resource.'
          : 'Quantifier-noun countability mismatches noticeably penalize Task 1 data precision and GRA.',
        improvementTip: isRu
          ? 'Используйте number of / fewer / many с исчисляемыми (people, cars, cities), а amount of / less / much — с неисчисляемыми (pollution, money, time).'
          : 'Use "number of / fewer / many" for countable plurals and "amount of / less / much" for uncountable nouns.',
        alternatives: [corr],
        learningTopic: 'Countable & Uncountable Nouns',
        sentenceIndex: sen.index,
      });
    }

    // 5. Contextual Academic Lexical & Collocation Mismatches
    const contextCollocRules: Array<{
      regex: RegExp;
      replace: (match: string) => string;
      subRule: string;
      category: AnnotationCategory;
      reasonRu: string;
      reasonEn: string;
      whyRu: string;
      whyEn: string;
    }> = [
      {
        regex: /\b(?:make|do)\s+(?:a\s+)?research(?:es)?\b/gi,
        replace: (orig) => preserveCase(orig, 'conduct research'),
        subRule: 'Academic Verb-Noun Collocation (research)',
        category: 'Collocations',
        reasonRu: 'В академическом стиле IELTS существительное «research» (неисчисляемое) сочетается с глаголом «conduct» или «carry out», а не «make/do».',
        reasonEn: 'In academic English, uncountable "research" collocates with "conduct" or "carry out" rather than "make/do".',
        whyRu: 'Нарушена устойчивая лексическая сочетаемость и исчисляемость слова "research".',
        whyEn: 'Unnatural verb-noun collocation and countable misuse of "research".',
      },
      {
        regex: /\bgive\s+(?:a|an)\s+(?:big\s+|huge\s+|strong\s+)?(?:effect|impact|influence)\b/gi,
        replace: (orig) => preserveCase(orig, orig.replace(/^give\b/i, 'have')),
        subRule: 'Academic Collocation (have an impact / effect)',
        category: 'Collocations',
        reasonRu: 'С существительными «impact / effect / influence» в академическом английском используется глагол «have» или «exert» («have a significant impact on»), а не «give».',
        reasonEn: 'Nouns like "impact/effect/influence" naturally collocate with "have" or "exert", not "give".',
        whyRu: 'Дословный перевод сочетания («давать эффект») вместо естественной английской коллокации.',
        whyEn: 'Non-idiomatic verb choice with "impact/effect".',
      },
      {
        regex: /\bin\s+my\s+point\s+of\s+view\b/gi,
        replace: (orig) => preserveCase(orig, 'from my point of view'),
        subRule: 'Prepositional Idiom ("from my point of view")',
        category: 'Collocations',
        reasonRu: 'Устойчивый оборот мнения требует предлога «from» («from my point of view» или академичнее «from my perspective»), а не «in».',
        reasonEn: 'The fixed expression takes the preposition "from" ("from my point of view" / "in my view"), never "in my point of view".',
        whyRu: 'Смешение двух конструкций: "in my view" и "from my point of view".',
        whyEn: 'Blends "in my view" with "from my point of view".',
      },
      {
        regex: /\b(?:very\s+good|very\s+bad|big\s+problem|big\s+number|many\s+things)\b/gi,
        replace: (orig) => {
          const l = orig.toLowerCase();
          if (l.includes('very good')) return preserveCase(orig, 'highly beneficial');
          if (l.includes('very bad')) return preserveCase(orig, 'severely detrimental');
          if (l.includes('big problem')) return preserveCase(orig, 'pressing challenge');
          if (l.includes('big number')) return preserveCase(orig, 'substantial proportion');
          return preserveCase(orig, 'numerous factors');
        },
        subRule: 'Low-Band General Vocabulary in Academic Context',
        category: 'Vocabulary',
        reasonRu: 'Примитивная лексика уровня A1–A2 в академическом эссе IELTS снижает оценку точности словаря — замените на точный академический эквивалент по контексту.',
        reasonEn: 'Elementary A1–A2 wording lowers lexical sophistication in academic writing; use a context-precise academic equivalent.',
        whyRu: 'Чрезмерно общая бытовая лексика вместо точного академического словаря.',
        whyEn: 'Overly basic, non-specific vocabulary for IELTS Academic context.',
      },
      {
        regex: /\bdo\s+an\s+effort\b/gi,
        replace: (orig) => preserveCase(orig, 'make an effort'),
        subRule: 'Verb-Noun Collocation ("make an effort")',
        category: 'Collocations',
        reasonRu: 'В английском языке слово «effort» образует устойчивое сочетание с глаголом «make» («make an effort»), а не «do».',
        reasonEn: '"Effort" strictly collocates with "make" ("make an effort"), not "do".',
        whyRu: 'Неверный подбор вспомогательного глагола в устойчивом выражении.',
        whyEn: 'Incorrect verb collocation with "effort".',
      },
    ];

    for (const rule of contextCollocRules) {
      const re = new RegExp(rule.regex.source, rule.regex.flags);
      while ((m = re.exec(sen.text)) !== null) {
        // Avoid flagging informal/semi-formal General Training letters for "very good/bad"
        if (
          task.format === 'general' &&
          task.taskNumber === 1 &&
          rule.category === 'Vocabulary'
        ) {
          continue;
        }
        const orig = m[0];
        const corr = rule.replace(orig);
        const absStart = sen.startIndex + m.index;
        pushIfFree({
          id: `ctx-colloc-${absStart}`,
          startIndex: absStart,
          endIndex: absStart + orig.length,
          originalPhrase: orig,
          correction: corr,
          category: rule.category,
          subRule: rule.subRule,
          severity: rule.category === 'Vocabulary' ? 'suggestion' : 'error',
          confidence: 'high',
          findingSource: 'hybrid',
          explanation: isRu ? rule.reasonRu : rule.reasonEn,
          whyIncorrect: isRu ? rule.whyRu : rule.whyEn,
          ieltsImpact: isRu
            ? 'По критерию Lexical Resource для Band 7.0+ требуется точный контроль коллокаций и академического стиля.'
            : 'Under Lexical Resource, Band 7.0+ requires consistent awareness of style and natural collocation.',
          improvementTip: isRu
            ? `Запоминайте устойчивые связки целиком («${corr}»), а не переводя слова по отдельности.`
            : `Learn academic collocations as chunks ("${corr}") rather than translating word by word.`,
          alternatives: [corr],
          learningTopic: 'Academic Collocations & Register',
          sentenceIndex: sen.index,
        });
      }
    }

    // 6. Contextual Present Perfect vs Completed Past clash ("since 2010, ... increased" -> "has/have increased")
    const sincePastMatch = /\b(since\s+(?:19\d{2}|20[0-2]\d))\b([^.!?]{0,60}?)\b(increased|decreased|grew|fell|dropped|rose|became|changed|improved|declined)\b/i.exec(
      sen.text
    );
    if (sincePastMatch && sincePastMatch.index !== undefined) {
      const timeAnchor = sincePastMatch[1];
      const betweenText = sincePastMatch[2];
      const pastVerb = sincePastMatch[3];
      const participleMap: Record<string, string> = {
        increased: 'increased',
        decreased: 'decreased',
        grew: 'grown',
        fell: 'fallen',
        dropped: 'dropped',
        rose: 'risen',
        became: 'become',
        changed: 'changed',
        improved: 'improved',
        declined: 'declined',
      };
      const participle = participleMap[pastVerb.toLowerCase()];
      const prefixBeforeVerb = sen.text.slice(
        0,
        sincePastMatch.index + sincePastMatch[0].length - pastVerb.length
      );
      if (participle && !/\b(has|have|had)\s+$/i.test(prefixBeforeVerb)) {
        const cleanedSubject = betweenText.replace(/^[,\s]+/, '').trim();
        const singularHeadOf =
          /\bthe\s+(?:number|percentage|proportion|share|rate|level|amount|cost|price|use|impact|growth|rise|decline|lack|availability)\s+of\b/i.test(
            cleanedSubject
          );
        const lastSubjectWord = cleanedSubject.split(/\s+/).pop()?.toLowerCase().replace(/[^a-z]/g, '') ?? '';
        const singularEndingInS = new Set([
          'this', 'its', 'is', 'was', 'has', 'does', 'news', 'business', 'progress',
          'success', 'access', 'process', 'stress', 'loss', 'analysis', 'crisis',
          'basis', 'status', 'focus', 'series', 'species', 'gas', 'glass', 'class',
        ]);
        const isPluralSubject =
          !singularHeadOf &&
          (lastSubjectWord === 'they' ||
            lastSubjectWord === 'we' ||
            lastSubjectWord === 'you' ||
            lastSubjectWord === 'i' ||
            lastSubjectWord === 'people' ||
            lastSubjectWord === 'children' ||
            lastSubjectWord === 'men' ||
            lastSubjectWord === 'women' ||
            (lastSubjectWord.length > 3 &&
              lastSubjectWord.endsWith('s') &&
              !lastSubjectWord.endsWith('ss') &&
              !singularEndingInS.has(lastSubjectWord)));
        const fixedPp = `${isPluralSubject ? 'have' : 'has'} ${participle}`;
        const verbIdx = sincePastMatch.index + sincePastMatch[0].length - pastVerb.length;
        const absStart = sen.startIndex + verbIdx;
        pushIfFree({
          id: `ctx-since-${absStart}`,
          startIndex: absStart,
          endIndex: absStart + pastVerb.length,
          originalPhrase: pastVerb,
          correction: fixedPp,
          category: 'Grammar',
          subRule: 'Tense Context (Present Perfect with "since")',
          severity: 'error',
          confidence: 'medium',
          findingSource: 'hybrid',
          explanation: isRu
            ? `Маркер «${timeAnchor}» связывает действие с настоящим моментом, поэтому в этом контексте используется Present Perfect («${fixedPp}»), а не Past Simple («${pastVerb}»).`
            : `The time anchor "${timeAnchor}" connects an ongoing trend up to the present, calling for Present Perfect ("${fixedPp}") rather than Past Simple ("${pastVerb}").`,
          whyIncorrect: isRu
            ? 'Употребление Past Simple вместо Present Perfect после предлога длительности "since + год".'
            : 'Past Simple used in a clause governed by "since + past year".',
          ieltsImpact: isRu
            ? 'Точный выбор видо-временной формы по контексту времени напрямую влияет на Grammatical Range and Accuracy (Band 6→7+).'
            : 'Accurate tense selection relative to time anchors distinguishes Band 7+ grammar control.',
          improvementTip: isRu
            ? 'С маркерами "since + дата" и "over the past decade" используйте has/have + V3.'
            : 'Pair "since + year" and "over the past decade" with Present Perfect (has/have + past participle).',
          alternatives: [fixedPp],
          learningTopic: 'Present Perfect vs Past Simple',
          sentenceIndex: sen.index,
        });
      }
    }
  }

  return findings;
}

/**
 * Enriches every annotation in an evaluation (especially Grammar and Lexical errors) with
 * sentence-context explanation, IELTS Public Band Descriptor rule mapping, and full in-context
 * corrected sentence preview, and syncs sentenceAnalysis + contextualGrammarSummary.
 */
export function enrichEvaluationWithContextualIeltsRules(params: {
  essayText: string;
  evaluation: TaskEvaluation;
  task: WritingTask;
  doc: NlpDocumentAnalysis;
  feedbackLanguage: 'ru' | 'en';
  aiContextEnhanced: boolean;
}): TaskEvaluation {
  const { evaluation, doc, feedbackLanguage, aiContextEnhanced } = params;
  const isRu = feedbackLanguage !== 'en';

  let grammarAndLexicalCount = 0;
  let enrichedCount = 0;
  const patternCounts = new Map<string, number>();

  const enrichedAnnotations: TextAnnotation[] = (evaluation.annotations ?? []).map((ann) => {
    const isGrammarOrLexical = GRAMMAR_OR_LEXICAL_CATEGORIES.has(ann.category);
    if (isGrammarOrLexical) {
      grammarAndLexicalCount += 1;
      patternCounts.set(ann.subRule, (patternCounts.get(ann.subRule) ?? 0) + 1);
    }

    const sen = findSentenceForAnnotation(doc, ann);
    const grammarContext =
      ann.grammarContext?.trim() ||
      (isGrammarOrLexical ? describeSentenceGrammarFrame(sen, isRu) : undefined);

    const ieltsRuleReference =
      ann.ieltsRuleReference?.trim() || mapAnnotationToIeltsRuleReference(ann, isRu);

    let correctedInSentence = ann.correctedInSentence?.trim();
    if (!correctedInSentence && sen && ann.correction && !ann.correction.startsWith('[')) {
      const relStart = ann.startIndex - sen.startIndex;
      const relEnd = ann.endIndex - sen.startIndex;
      const candidate = buildSentenceWithReplacement(sen.text, relStart, relEnd, ann.correction);
      if (candidate !== sen.text) {
        correctedInSentence = candidate;
      }
    }

    const whyIncorrect =
      ann.whyIncorrect?.trim() ||
      (isRu
        ? `Формулировка «${ann.originalPhrase}» нарушает норму (${ann.subRule}) в данном контексте предложения; требуется «${ann.correction}».`
        : `"${ann.originalPhrase}" violates "${ann.subRule}" in this sentence context and should be revised to "${ann.correction}".`);

    const ieltsImpact =
      ann.ieltsImpact?.trim() || ieltsRuleReference;

    if (isGrammarOrLexical && grammarContext && ieltsRuleReference) {
      enrichedCount += 1;
    }

    return {
      ...ann,
      whyIncorrect,
      grammarContext,
      ieltsRuleReference,
      correctedInSentence,
      ieltsImpact,
    };
  });

  const annByStart = new Map<string, TextAnnotation>();
  for (const a of enrichedAnnotations) {
    annByStart.set(`${a.startIndex}:${a.originalPhrase}`, a);
  }

  const syncedSentenceAnalysis = (evaluation.sentenceAnalysis ?? []).map((senItem) => ({
    ...senItem,
    issues: (senItem.issues ?? []).map((iss) => {
      const matched =
        enrichedAnnotations.find(
          (a) =>
            a.originalPhrase === iss.originalPhrase &&
            a.subRule === iss.subRule
        ) ??
        enrichedAnnotations.find((a) => a.originalPhrase === iss.originalPhrase);
      if (!matched) return iss;
      return {
        ...iss,
        whyWeak: matched.whyIncorrect || iss.whyWeak,
        grammarContext: matched.grammarContext || iss.grammarContext,
        ieltsRuleReference: matched.ieltsRuleReference || iss.ieltsRuleReference,
        correctedInSentence: matched.correctedInSentence || iss.correctedInSentence,
      };
    }),
  }));

  const dominantRulePatterns = Array.from(patternCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([rule, cnt]) => (cnt > 1 ? `${rule} (×${cnt})` : rule));

  const overallContextNote =
    grammarAndLexicalCount === 0
      ? isRu
        ? 'Грамматических и лексических нарушений в контексте предложений не выявлено — контроль языка соответствует высокому уровню IELTS.'
        : 'No contextual grammar or lexical errors detected across sentences.'
      : isRu
      ? `Контекстный анализ привязал ${enrichedCount} из ${grammarAndLexicalCount} грамматических и лексических замечаний к конкретным правилам шкалы IELTS${
          dominantRulePatterns.length > 0 ? ` (ключевые паттерны: ${dominantRulePatterns.join(', ')})` : ''
        }.`
      : `Contextual grammar analysis linked ${enrichedCount}/${grammarAndLexicalCount} grammar and lexical issues to specific IELTS rubric rules${
          dominantRulePatterns.length > 0 ? ` (key patterns: ${dominantRulePatterns.join(', ')})` : ''
        }.`;

  const contextualGrammarSummary: ContextualGrammarSummary = {
    totalGrammarAndLexicalErrors: grammarAndLexicalCount,
    enrichedWithIeltsContext: enrichedCount,
    dominantRulePatterns,
    aiContextEnhanced,
    overallContextNote,
  };

  return {
    ...evaluation,
    annotations: enrichedAnnotations,
    sentenceAnalysis: syncedSentenceAnalysis.length > 0 ? syncedSentenceAnalysis : evaluation.sentenceAnalysis,
    contextualGrammarSummary,
  };
}
