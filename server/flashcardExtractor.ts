import type {
  ErrorJournalEntry,
  SpeakingSessionRecord,
  Submission,
  TextAnnotation,
  VocabularyFlashcard,
} from '../src/types/ielts.ts';

interface LexicalGlossaryEntry {
  match: RegExp;
  term: string;
  meaningRu: string;
  meaningEn: string;
  example: string;
  tipRu: string;
  tipEn: string;
  category: string;
}

const IELTS_LEXICAL_GLOSSARY: LexicalGlossaryEntry[] = [
  {
    match: /\binformations?\b/i,
    term: 'relevant information / data',
    meaningRu: 'достоверная информация / данные (неисчисляемое сущ.)',
    meaningEn: 'Uncountable noun — never takes plural "-s" in Academic Writing.',
    example: 'The chart provides detailed information regarding urban demographic shifts over two decades.',
    tipRu: 'Существительное information в английском неисчисляемо: не пишите "informations". Для счёта используйте "a piece of information" или "data".',
    tipEn: 'Avoid pluralizing "information". Pair it with "detailed/relevant information" or "key data" for Band 7.5+ accuracy.',
    category: 'Vocabulary & Countability',
  },
  {
    match: /\badvices?\b/i,
    term: 'practical guidance / advice',
    meaningRu: 'практический совет / рекомендации (неисчисляемое сущ.)',
    meaningEn: 'Uncountable noun meaning guidance or recommendations.',
    example: 'Career counsellors offer practical guidance to graduates entering competitive industries.',
    tipRu: 'Слово advice не имеет формы множественного числа "advices". Заменяйте на "valuable advice" или "recommendations".',
    tipEn: 'Never write "advices". Use "valuable advice", "pieces of advice", or "practical guidance".',
    category: 'Vocabulary & Countability',
  },
  {
    match: /\bdespite\s+of\b/i,
    term: 'despite / notwithstanding',
    meaningRu: 'несмотря на (без предлога of)',
    meaningEn: 'Preposition meaning "in spite of" (never followed by "of").',
    example: 'Despite substantial public investment, congestion across metropolitan railways persisted.',
    tipRu: 'После "despite" предлог "of" не ставится: либо "despite + noun/gerund", либо "in spite of".',
    tipEn: 'Use "despite + noun/gerund" directly without "of", or switch to "in spite of" / "notwithstanding".',
    category: 'Collocations & Prepositions',
  },
  {
    match: /\breached\s+to\b|\breach\s+to\b/i,
    term: 'reach a peak / climb to',
    meaningRu: 'достичь пика / подняться до (переходный глагол без to)',
    meaningEn: 'Transitive verb taking a direct object without "to".',
    example: 'By 2000, the city’s total population reached a peak of just over eight million residents.',
    tipRu: 'Глагол "reach" переходный: пишите "reached 8 million" (без "to"), либо используйте "rose to / climbed to".',
    tipEn: '"Reach" takes a direct object ("reached 50%"), whereas "climb" or "rise" pairs with "to".',
    category: 'Collocations & Task 1',
  },
  {
    match: /\bdiscuss\s+about\b/i,
    term: 'examine / address an issue',
    meaningRu: 'подробно рассматривать / обсуждать проблему (без about)',
    meaningEn: 'Transitive academic verbs meaning to examine or analyze a topic.',
    example: 'This essay examines whether remote employment enhances long-term workforce productivity.',
    tipRu: 'После глагола "discuss" предлог "about" не нужен. Для Band 8 используйте "examine", "evaluate" или "address".',
    tipEn: 'Avoid "discuss about". Use "discuss + noun", "examine", or "address an issue" directly.',
    category: 'Collocations & Prepositions',
  },
  {
    match: /\ba\s+lot\s+of\b|\blots\s+of\b/i,
    term: 'a considerable proportion of',
    meaningRu: 'значительная доля / существенное количество (акад. регистр)',
    meaningEn: 'Formal quantifier replacing informal "a lot of" in essays.',
    example: 'A considerable proportion of commuters prefer flexible schedules over fixed office hours.',
    tipRu: 'Избегайте разговорного "a lot of" в Academic Writing: заменяйте на "a substantial number of" или "a considerable proportion of".',
    tipEn: 'Replace conversational "a lot of" with precise academic quantifiers like "a considerable proportion of" or "numerous".',
    category: 'Register and Style',
  },
  {
    match: /\bvery\s+big\b|\bbig\s+(problem|increase|change|impact|difference)\b/i,
    term: 'pronounced / substantial',
    meaningRu: 'выраженный / существенный (вместо разговорного big)',
    meaningEn: 'Precise academic adjectives indicating major scale or significance.',
    example: 'Urban sprawl has had a pronounced impact on local housing affordability.',
    tipRu: 'Слово "big" слишком элементарно для Band 7+. Используйте коллокации "pronounced impact", "substantial rise", "pressing issue".',
    tipEn: 'Upgrade basic "big" to context-specific collocates: "substantial increase", "pressing issue", or "pronounced disparity".',
    category: 'Lexical Precision',
  },
  {
    match: /\bvery\s+important\b|\bbig\s+role\b/i,
    term: 'pivotal / indispensable',
    meaningRu: 'ключевой / незаменимый (вместо very important)',
    meaningEn: 'High-band adjectives denoting crucial importance.',
    example: 'Vocational training plays a pivotal role in mitigating youth unemployment.',
    tipRu: 'Заменяйте связку "very important" более точными академическими прилагательными: "pivotal", "paramount", "indispensable".',
    tipEn: 'Avoid weak intensifier "very important"; use "play a pivotal role" or "of paramount importance".',
    category: 'Lexical Precision',
  },
  {
    match: /\bbad\s+(effect|impact|result|thing)\b/i,
    term: 'detrimental impact',
    meaningRu: 'разрушительное / негативное влияние',
    meaningEn: 'Formal collocation meaning harmful or damaging effect.',
    example: 'Prolonged exposure to air pollution exerts a detrimental impact on respiratory health.',
    tipRu: 'Используйте устойчивый академический коллокейшн "exert a detrimental impact on" вместо разговорного "have a bad effect".',
    tipEn: 'Upgrade "bad effect" to "detrimental impact" or "adverse consequences".',
    category: 'Collocations',
  },
  {
    match: /\bgood\s+(solution|idea|way|effect)\b/i,
    term: 'viable remedy / constructive',
    meaningRu: 'жизнеспособное решение / конструктивный эффект',
    meaningEn: 'Formal collocation describing an effective, practical solution.',
    example: 'Subsidising public transit represents a viable remedy for metropolitan traffic congestion.',
    tipRu: 'Слова "good/nice" снижают оценку Lexical Resource. Используйте "viable solution", "beneficial outcome" или "constructive measure".',
    tipEn: 'Replace generic "good solution" with "viable remedy", "feasible measure", or "beneficial outcome".',
    category: 'Lexical Precision',
  },
  {
    match: /\bmore\s+and\s+more\b/i,
    term: 'an escalating number of / increasingly',
    meaningRu: 'всё большее число / в нарастающей степени',
    meaningEn: 'Academic alternative to the repetitive phrase "more and more".',
    example: 'Municipalities are increasingly adopting zero-emission bus fleets to curb carbon output.',
    tipRu: 'Клише "more and more" звучит упрощённо; используйте наречие "increasingly" или оборот "a growing proportion of".',
    tipEn: 'Substitute repetitive "more and more" with "increasingly" before the verb or "a growing proportion of".',
    category: 'Register and Style',
  },
  {
    match: /\bnowadays\b|\bin\s+modern\s+world\b/i,
    term: 'in the contemporary era / currently',
    meaningRu: 'в современную эпоху / в настоящее время',
    meaningEn: 'Measured academic time expressions replacing overused "nowadays".',
    example: 'In the contemporary era, digital literacy underpins nearly every white-collar profession.',
    tipRu: 'Откажитесь от шаблонного "nowadays" в первом предложении: используйте "currently", "in recent decades" или "in contemporary society".',
    tipEn: 'Avoid cliché "nowadays" or "in the modern world"; use "currently" or "in recent decades".',
    category: 'Register and Style',
  },
  {
    match: /\bsolve\s+the\s+problem\b|\bfix\s+the\s+problem\b/i,
    term: 'mitigate / alleviate the issue',
    meaningRu: 'смягчить / ослабить остроту проблемы',
    meaningEn: 'Precise academic verbs for reducing the severity of complex social issues.',
    example: 'Targeted housing subsidies can alleviate financial strain on low-income households.',
    tipRu: 'Сложные проблемы редко "решаются полностью" — экзаменаторы IELTS ценят точные глаголы "mitigate", "alleviate" или "curb".',
    tipEn: 'Real-world issues are rarely completely "solved"; "mitigate", "alleviate", and "curb" show Band 8 precision.',
    category: 'Collocations',
  },
  {
    match: /\bget\s+(better|worse|more|higher)\b/i,
    term: 'deteriorate / intensify / improve',
    meaningRu: 'ухудшаться / усиливаться (вместо глагола get)',
    meaningEn: 'Single-word formal verbs replacing informal "get + adjective".',
    example: 'Without regulatory intervention, coastal water quality is likely to deteriorate further.',
    tipRu: 'Глагол "get" характерен для устной речи. В эссе заменяйте "get worse" → "deteriorate", "get better" → "improve markedly".',
    tipEn: 'Eliminate informal "get + adjective" phrases by choosing concise verbs like "deteriorate", "escalate", or "improve".',
    category: 'Register and Style',
  },
  {
    match: /\bmake\s+(people|students|society|companies)\b/i,
    term: 'compel / incentivize / prompt',
    meaningRu: 'побуждать / стимулировать (вместо разговорного make)',
    meaningEn: 'Precise causative verbs distinguishing force ("compel") from encouragement ("incentivize").',
    example: 'Congestion charges incentivize commuters to transition from private vehicles to rail networks.',
    tipRu: 'Избегайте слишком общего "make people do something": выбирайте "incentivize", "enable" или "compel".',
    tipEn: 'Replace vague "make people..." with nuanced verbs such as "incentivize", "prompt", or "compel".',
    category: 'Lexical Precision',
  },
];

const LEXICAL_CATEGORY_SET = new Set([
  'Vocabulary',
  'Collocations',
  'Register and Style',
  'Spelling',
]);

const LEXICAL_SUBRULE_PATTERN =
  /vocab|collocat|lexical|register|informal|style|spell|word\s*choice|word\s*formation|prepos|repetit|precision|phrasal|synonym|academic|countab|uncount|hedg|idiom|linker|discourse|connector/i;

function isComplexWord(word: string): boolean {
  const clean = word.toLowerCase().replace(/[^a-z-]/g, '');
  if (clean.length >= 7) return true;
  return /(tion|sion|ment|ance|ence|ity|ism|ize|ise|ate|ous|ive|able|ible|ly)$/.test(clean) && clean.length >= 6;
}

function isLexicalOrComplexSignal(params: {
  category: string;
  subRule: string;
  originalPhrase: string;
  correction: string;
}): boolean {
  if (LEXICAL_CATEGORY_SET.has(params.category)) return true;
  if (LEXICAL_SUBRULE_PATTERN.test(params.subRule)) return true;

  const corrWords = params.correction
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);
  const origWords = params.originalPhrase
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);

  // Short phrase correction where correction introduces a complex word or lexical replacement
  if (corrWords.length <= 6 && origWords.length <= 6) {
    if (corrWords.some(isComplexWord)) return true;
    const origLower = params.originalPhrase.toLowerCase().trim();
    const corrLower = params.correction.toLowerCase().trim();
    if (origLower !== corrLower && origWords.length >= 1 && corrWords.length >= 1) {
      return true;
    }
  }
  return false;
}

function cleanTargetTerm(correction: string, alternatives?: string[]): string {
  const primary = correction.trim().replace(/^["«']+|["»'.!,;:]+$/g, '').trim();
  if (primary.length >= 2 && primary.length <= 44 && primary.split(/\s+/).length <= 5) {
    return primary;
  }
  const alt = (alternatives ?? [])
    .map((a) => a.trim().replace(/^["«']+|["»'.!,;:]+$/g, '').trim())
    .find((a) => a.length >= 2 && a.length <= 44 && a.split(/\s+/).length <= 5);
  if (alt) return alt;

  // Extract concise noun/verb phrase from longer correction
  const words = primary.split(/\s+/).filter(Boolean);
  return words.slice(0, 4).join(' ');
}

function buildContextSentence(params: {
  term: string;
  correctedInSentence?: string;
  originalPhrase: string;
  correction: string;
}): string {
  if (
    params.correctedInSentence &&
    params.correctedInSentence.trim().length >= 16 &&
    params.correctedInSentence.trim().length <= 180
  ) {
    return params.correctedInSentence.trim();
  }
  if (params.correction.trim().split(/\s+/).length >= 5) {
    const cleaned = params.correction.trim().replace(/[.!?]+$/, '');
    return `${cleaned.charAt(0).toUpperCase()}${cleaned.slice(1)}.`;
  }
  return `In formal IELTS writing, using "${params.term}" improves lexical precision and natural collocation.`;
}

function findAnnotationContext(
  submissions: Submission[],
  originalPhrase: string,
  correction: string
): TextAnnotation | undefined {
  const targetOrig = originalPhrase.trim().toLowerCase();
  const targetCorr = correction.trim().toLowerCase();
  for (const sub of submissions) {
    for (const part of [sub.task1, sub.task2]) {
      if (!part) continue;
      for (let i = part.revisions.length - 1; i >= 0; i--) {
        const rev = part.revisions[i];
        const found = rev.evaluation.annotations.find(
          (a) =>
            a.originalPhrase.trim().toLowerCase() === targetOrig ||
            a.correction.trim().toLowerCase() === targetCorr
        );
        if (found) return found;
      }
    }
  }
  return undefined;
}

export function extractVocabularyFlashcardsFromJournal(params: {
  errorJournal: ErrorJournalEntry[];
  submissions: Submission[];
  speakingSessions: SpeakingSessionRecord[];
  existingTerms: string[];
  feedbackLanguage: 'ru' | 'en';
  focusSubRule?: string;
  limit?: number;
}): VocabularyFlashcard[] {
  const isRu = params.feedbackLanguage !== 'en';
  const limit = params.limit ?? 8;
  const seenTerms = new Set(params.existingTerms.map((t) => t.trim().toLowerCase()));
  const seenMistakes = new Set<string>();
  const cards: VocabularyFlashcard[] = [];
  const nowIso = new Date().toISOString();

  const sortedJournal = [...params.errorJournal].sort((a, b) => {
    const aFocus = params.focusSubRule && a.subRule.toLowerCase() === params.focusSubRule.toLowerCase() ? 1 : 0;
    const bFocus = params.focusSubRule && b.subRule.toLowerCase() === params.focusSubRule.toLowerCase() ? 1 : 0;
    if (bFocus !== aFocus) return bFocus - aFocus;

    const aLex = LEXICAL_CATEGORY_SET.has(a.category) || LEXICAL_SUBRULE_PATTERN.test(a.subRule) ? 1 : 0;
    const bLex = LEXICAL_CATEGORY_SET.has(b.category) || LEXICAL_SUBRULE_PATTERN.test(b.subRule) ? 1 : 0;
    if (bLex !== aLex) return bLex - aLex;

    if (a.mastered !== b.mastered) return a.mastered ? 1 : -1;
    return (b.occurrences || 0) - (a.occurrences || 0);
  });

  const tryPushCandidate = (candidate: {
    sourceModule: 'writing' | 'speaking';
    category: string;
    subRule: string;
    originalPhrase: string;
    correction: string;
    explanation: string;
    alternatives?: string[];
    correctedInSentence?: string;
  }) => {
    if (cards.length >= limit) return;
    const orig = candidate.originalPhrase.trim();
    const corr = candidate.correction.trim();
    if (!orig && !corr) return;

    const mistakeKey = `${orig.toLowerCase()}->${corr.toLowerCase()}`;
    if (seenMistakes.has(mistakeKey)) return;

    // Check curated IELTS lexical upgrade glossary first
    const combinedProbe = `${orig} ${corr} ${candidate.subRule}`;
    const glossaryHit = IELTS_LEXICAL_GLOSSARY.find((g) => g.match.test(combinedProbe));

    if (
      !glossaryHit &&
      !isLexicalOrComplexSignal({
        category: candidate.category,
        subRule: candidate.subRule,
        originalPhrase: orig,
        correction: corr,
      })
    ) {
      return;
    }

    const term = glossaryHit
      ? glossaryHit.term
      : cleanTargetTerm(corr, candidate.alternatives);
    if (!term || term.length < 2) return;

    const termLower = term.toLowerCase();
    if (seenTerms.has(termLower)) return;

    seenTerms.add(termLower);
    seenMistakes.add(mistakeKey);

    const translationOrMeaning = glossaryHit
      ? isRu
        ? glossaryHit.meaningRu
        : glossaryHit.meaningEn
      : isRu
      ? `Точная замена (${candidate.subRule || candidate.category})`
      : `Accurate upgrade (${candidate.subRule || candidate.category})`;

    const exampleSentence = glossaryHit
      ? glossaryHit.example
      : buildContextSentence({
          term,
          correctedInSentence: candidate.correctedInSentence,
          originalPhrase: orig,
          correction: corr,
        });

    const correctionTip = glossaryHit
      ? `${isRu ? glossaryHit.tipRu : glossaryHit.tipEn}${
          candidate.explanation ? ` (${candidate.explanation})` : ''
        }`
      : candidate.explanation ||
        (isRu
          ? `Избегайте неточного варианта «${orig}»; используйте «${term}» для повышения Lexical Resource.`
          : `Replace weak/misused "${orig}" with "${term}" to strengthen Lexical Resource.`);

    cards.push({
      id: `fc-auto-${Date.now()}-${cards.length}`,
      term,
      translationOrMeaning,
      exampleSentence,
      originalMistake: orig,
      correctionTip,
      sourceModule: candidate.sourceModule,
      sourceCategory: glossaryHit?.category || candidate.subRule || candidate.category,
      mastered: false,
      reviewCount: 0,
      createdAt: nowIso,
    });
  };

  // Pass 1: Extract directly from ErrorJournal entries (prioritizing complex/misused vocabulary)
  for (const entry of sortedJournal) {
    for (const ex of entry.examples) {
      const matchedAnn = findAnnotationContext(
        params.submissions,
        ex.originalPhrase,
        ex.correction
      );
      tryPushCandidate({
        sourceModule: 'writing',
        category: entry.category,
        subRule: entry.subRule,
        originalPhrase: ex.originalPhrase,
        correction: ex.correction,
        explanation: ex.explanation,
        alternatives: matchedAnn?.alternatives,
        correctedInSentence: matchedAnn?.correctedInSentence,
      });
    }
  }

  // Pass 2: Supplement from recent Writing submission annotations (if journal had fewer unique terms)
  if (cards.length < limit) {
    for (const sub of params.submissions.slice(0, 10)) {
      for (const part of [sub.task1, sub.task2]) {
        const latest = part?.revisions[part.revisions.length - 1];
        if (!latest) continue;
        for (const ann of latest.evaluation.annotations) {
          tryPushCandidate({
            sourceModule: 'writing',
            category: ann.category,
            subRule: ann.subRule || ann.category,
            originalPhrase: ann.originalPhrase,
            correction: ann.correction,
            explanation: ann.explanation,
            alternatives: ann.alternatives,
            correctedInSentence: ann.correctedInSentence,
          });
        }
      }
    }
  }

  // Pass 3: Supplement from Speaking session annotations
  if (cards.length < limit) {
    for (const ses of params.speakingSessions.slice(0, 8)) {
      for (const turn of ses.turns) {
        for (const ann of turn.annotations) {
          tryPushCandidate({
            sourceModule: 'speaking',
            category: ann.category || 'Lexical Resource',
            subRule: ann.subRule || ann.category || 'Lexical Resource',
            originalPhrase: ann.wordOrPhrase,
            correction: ann.minimalCorrection,
            explanation: ann.tip ? `${ann.explanation} (${ann.tip})` : ann.explanation,
            alternatives: ann.repeatDrillPhrase ? [ann.repeatDrillPhrase] : undefined,
            correctedInSentence: ann.repeatDrillPhrase,
          });
        }
      }
    }
  }

  return cards;
}
