import type { IeltsFormat, TaskNumber } from '../../src/types/ielts.ts';
import type { InternalFinding } from './grammarEngine.ts';
import type { NlpDocumentAnalysis } from './nlpEngine.ts';

export interface VocabularyCohesionProfile {
  typeTokenRatio: number;
  guiraudIndex: number;
  academicWordRatio: number;
  promptParaphraseRatio: number;
  linkerDensityPerSentence: number;
  mechanicalLinkerCount: number;
  cohesiveReferenceCount: number;
  lexicalSophisticationScore: number; // 0..1
  cohesionBalanceScore: number; // 0..1
  elementaryWordRatio: number; // share of overly basic A1/A2 words
  repeatedLemmas: Array<{ lemma: string; count: number; alternatives: string[] }>;
  findings: InternalFinding[];
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has',
  'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'can', 'may', 'might',
  'must', 'it', 'its', 'they', 'their', 'them', 'this', 'that', 'these', 'those', 'which',
  'who', 'whom', 'where', 'when', 'while', 'whereas', 'although', 'though', 'because',
  'since', 'if', 'unless', 'than', 'then', 'so', 'such', 'more', 'most', 'less', 'least',
  'very', 'also', 'however', 'therefore', 'moreover', 'furthermore', 'overall', 'into',
  'over', 'under', 'about', 'between', 'among', 'during', 'through', 'per', 'there',
  'not', 'no', 'all', 'both', 'each', 'every', 'some', 'any', 'many', 'much', 'few',
  'other', 'another', 'one', 'two', 'three', 'we', 'our', 'you', 'your', 'i', 'my',
]);

// Curated high-utility Academic Word List + IELTS Task 1/Task 2 academic lexicon
const ACADEMIC_LEXICON = new Set([
  'significant', 'significantly', 'substantial', 'substantially', 'considerable', 'considerably',
  'dramatic', 'dramatically', 'gradual', 'gradually', 'moderate', 'moderately', 'marginal',
  'marginally', 'fluctuate', 'fluctuation', 'stabilize', 'stagnate', 'surge', 'plummet',
  'overtake', 'surpass', 'exceed', 'comprise', 'constitute', 'account', 'proportion',
  'percentage', 'disparity', 'contrast', 'consequently', 'furthermore', 'nevertheless',
  'nonetheless', 'conversely', 'respectively', 'predominantly', 'primarily', 'approximately',
  'roughly', 'allocate', 'allocation', 'infrastructure', 'legislation', 'regulation',
  'sustainable', 'sustainability', 'implement', 'implementation', 'incentive', 'productivity',
  'innovation', 'urbanization', 'demographic', 'socioeconomic', 'inequality', 'accessible',
  'accessibility', 'detrimental', 'beneficial', 'mitigate', 'exacerbate', 'alleviate',
  'foster', 'hinder', 'impede', 'facilitate', 'prioritize', 'subsidize', 'subsidy',
  'expenditure', 'revenue', 'consumption', 'emission', 'phenomenon', 'implication',
  'consequence', 'fundamental', 'crucial', 'imperative', 'feasible', 'viable', 'plausible',
  'controversial', 'consensus', 'perspective', 'standpoint', 'advocate', 'proponent',
  'critic', 'oppose', 'underscore', 'demonstrate', 'illustrate', 'indicate', 'correlate',
  'correlation', 'distinction', 'prevalent', 'ubiquitous', 'contemporary', 'conventional',
  'autonomous', 'efficiency', 'sufficient', 'adequate', 'inadequate', 'scarce', 'abundant',
  'deteriorate', 'flourish', 'escalate', 'diminish', 'curtail', 'prohibit', 'enforce',
  'compliance', 'accountability', 'transparency', 'wellbeing', 'longevity', 'sedentary',
  'cognitive', 'curriculum', 'vocational', 'qualification', 'employability', 'retention',
  'migration', 'congestion', 'commuter', 'commute', 'commuting', 'residential', 'commercial', 'industrial',
  'industry', 'industries', 'flexibility', 'flexible', 'eliminate', 'eliminates', 'eliminated', 'collaboration',
  'collaborate', 'isolation', 'spontaneous', 'spontaneously', 'frequent', 'frequently', 'professional',
  'burnout', 'drawback', 'drawbacks', 'maximize', 'maximizing', 'minimize', 'minimizing', 'guideline',
  'guidelines', 'applicant', 'applicants', 'notable', 'notably', 'responsibility', 'responsibilities',
  'increasingly', 'strategy', 'strategic', 'strategies', 'initiative', 'initiatives', 'mechanism',
  'enhance', 'enhances', 'deter', 'burden', 'strain', 'workload', 'interpersonal', 'distraction',
  'addiction', 'excessive', 'excessively', 'psychological', 'adolescent', 'adolescents', 'intervention',
  'transition', 'pivotal', 'inevitable', 'inevitably', 'profound', 'profoundly', 'adverse', 'adversely',
  'contribute', 'contributes', 'generate', 'generates', 'maintain', 'establish', 'evaluate', 'potential',
  'potentially', 'disproportionate', 'subsequently', 'conversely', 'nevertheless', 'moreover', 'furthermore',
  'allocate', 'allocated', 'empirical', 'coherent', 'cohesive', 'constraint', 'constraints', 'incentivize',
  'productivity', 'efficiently', 'effective', 'effectively', 'autonomous', 'autonomy', 'affordable',
]);

const COLLOCATION_RULES: Array<{
  regex: RegExp;
  correction: string;
  alternatives: string[];
  explainRu: string;
  explainEn: string;
  topic: string;
}> = [
  {
    regex: /\b(do|did|doing|done)\s+(?:a\s+|many\s+|several\s+)?(mistake|mistakes)\b/gi,
    correction: 'make $2',
    alternatives: ['make a mistake', 'make errors', 'commit an error'],
    explainRu: 'Устойчивое сочетание в английском языке — «make a mistake», а не «do a mistake».',
    explainEn: 'The natural English collocation is "make a mistake / make mistakes", not "do".',
    topic: 'Verb-Noun Collocations',
  },
  {
    regex: /\b(make|made|making|do|did)\s+(?:a\s+|some\s+)?(research|researches)\b/gi,
    correction: 'conduct research',
    alternatives: ['conduct research', 'carry out research', 'undertake a study'],
    explainRu: 'Со словом «research» в академическом письме используются глаголы «conduct / carry out».',
    explainEn: 'Use "conduct research" or "carry out research" instead of "make/do a research".',
    topic: 'Academic Collocations',
  },
  {
    regex: /\b(big|large|huge)\s+(influence|impact|effect)\b/gi,
    correction: 'significant $2',
    alternatives: ['significant impact', 'profound influence', 'considerable effect'],
    explainRu: 'Вместо «big influence/impact» в IELTS предпочтительна точная коллокация «significant / profound impact».',
    explainEn: 'Replace informal "big/huge" with natural academic collocations like "significant/profound $2".',
    topic: 'Academic Collocations',
  },
  {
    regex: /\b(strong|big|high)\s+(traffic)\b/gi,
    correction: 'heavy traffic',
    alternatives: ['heavy traffic', 'severe traffic congestion'],
    explainRu: 'С существительным «traffic» сочетается прилагательное «heavy» (heavy traffic).',
    explainEn: '"Traffic" collocates with "heavy" ("heavy traffic"), not "strong/big/high".',
    topic: 'Adjective-Noun Collocations',
  },
  {
    regex: /\b(give|gave|giving)\s+(?:an\s+)?(advice|advices)\b/gi,
    correction: 'offer advice',
    alternatives: ['offer advice', 'provide guidance', 'give a piece of advice'],
    explainRu: 'Устойчивое академическое сочетание — «offer/provide advice» (без артикля an и -s).',
    explainEn: 'Use "offer/provide advice" (uncountable, never "an advice").',
    topic: 'Verb-Noun Collocations',
  },
  {
    regex: /\b(say|said|tell|told)\s+(?:my|their|his|her|an)\s+(opinion)\b/gi,
    correction: 'express an opinion',
    alternatives: ['express an opinion', 'state a view', 'share a perspective'],
    explainRu: 'Слово «opinion» естественно сочетается с глаголом «express» или «hold», а не «say/tell».',
    explainEn: 'Opinions are "expressed" or "stated", not "said" or "told".',
    topic: 'Verb-Noun Collocations',
  },
  {
    regex: /\b(make|made|making)\s+(?:an\s+)?(effort|efforts)\b/gi,
    correction: 'make an effort',
    alternatives: ['make a concerted effort', 'exert effort'],
    explainRu: 'Сохраняйте точную форму «make a concerted effort» при необходимости академического усиления.',
    explainEn: 'Consider "make a concerted effort" for higher lexical precision.',
    topic: 'Academic Collocations',
  },
  {
    regex: /\b(do|did|doing)\s+(harm|damage)\b/gi,
    correction: 'cause $2',
    alternatives: ['cause harm', 'inflict damage', 'have a detrimental effect'],
    explainRu: 'Для академического стиля естественнее «cause harm / inflict damage».',
    explainEn: 'In academic prose, "cause harm/damage" is more idiomatic than "do".',
    topic: 'Academic Collocations',
  },
  {
    regex: /\b(get|got|getting)\s+(benefit|benefits)\b/gi,
    correction: 'derive $2',
    alternatives: ['derive benefits', 'reap benefits', 'gain advantages'],
    explainRu: 'Глагол «get» слишком разговорный; используйте «derive/reap benefits» или «gain advantages».',
    explainEn: 'Upgrade "get benefits" to "derive benefits" or "reap advantages".',
    topic: 'Lexical Precision',
  },
  {
    regex: /\b(solve|fix)\s+(?:the\s+)?(pollution|poverty|crime|unemployment)\b/gi,
    correction: 'tackle $2',
    alternatives: ['tackle $2', 'mitigate $2', 'address $2'],
    explainRu: 'Социальные проблемы не «чинятся» (fix) и редко полностью «решаются» одним шагом — используйте «tackle / mitigate / address».',
    explainEn: 'Complex social issues are "tackled", "mitigated", or "addressed", rather than "fixed".',
    topic: 'Problem-Solution Collocations',
  },
  {
    regex: /\b(high|big)\s+(knowledge)\b/gi,
    correction: 'extensive knowledge',
    alternatives: ['extensive knowledge', 'in-depth knowledge', 'broad expertise'],
    explainRu: 'Знания характеризуются как «extensive / in-depth knowledge», а не «high/big knowledge».',
    explainEn: '"Knowledge" collocates with "extensive" or "in-depth", not "high/big".',
    topic: 'Adjective-Noun Collocations',
  },
  {
    regex: /\bfigure\s+of\s+population\b/gi,
    correction: 'population figure',
    alternatives: ['population figure', 'total number of residents', 'population size'],
    explainRu: 'Более естественная именная группа в Task 1 — «the population figure» или «the number of residents».',
    explainEn: 'More natural phrasing in Task 1 is "the population figure" or "total population".',
    topic: 'Task 1 Collocations',
  },
  {
    regex: /\b(high|big|large|strong)\s+(pollution|unemployment|crime)\b/gi,
    correction: 'severe $2',
    alternatives: ['severe $2', 'widespread $2', 'acute $2'],
    explainRu: 'С существительными pollution / unemployment / crime в академическом стиле сочетаются «severe / widespread / acute», а не «big/strong».',
    explainEn: 'Use natural collocations like "severe/widespread $2" rather than "big/strong $2".',
    topic: 'Adjective-Noun Collocations',
  },
  {
    regex: /\b(do|did|doing|done)\s+(?:a\s+|good\s+|great\s+)?(progress|improvement)\b/gi,
    correction: 'make $2',
    alternatives: ['make progress', 'achieve significant improvement'],
    explainRu: 'Со словами progress и improvement в английском используется глагол «make», а не «do».',
    explainEn: 'The natural collocation is "make progress / improvement", not "do".',
    topic: 'Verb-Noun Collocations',
  },
  {
    regex: /\b(get|got|getting|take)\s+(knowledge)\b/gi,
    correction: 'acquire knowledge',
    alternatives: ['acquire knowledge', 'gain knowledge', 'develop expertise'],
    explainRu: 'В академическом письме знания «приобретают» с помощью «acquire / gain knowledge», а не «get knowledge».',
    explainEn: 'Use "acquire knowledge" or "gain knowledge" instead of "get knowledge".',
    topic: 'Academic Collocations',
  },
];

const BASIC_A1_A2_WORDS = new Set([
  'good', 'bad', 'big', 'small', 'nice', 'happy', 'sad', 'like', 'love', 'hate',
  'thing', 'things', 'stuff', 'lot', 'lots', 'very', 'really', 'get', 'got',
  'make', 'made', 'do', 'did', 'go', 'went', 'buy', 'need', 'want', 'use',
  'people', 'person', 'man', 'woman', 'kid', 'kids', 'home', 'house', 'car',
  'bus', 'work', 'job', 'money', 'time', 'day', 'problem', 'way', 'easy', 'hard',
  'easier', 'faster', 'friend', 'friends', 'talk', 'play', 'game', 'games',
  'watch', 'video', 'videos', 'tired', 'forget', 'phone', 'phones', 'dinner',
  'outside', 'side', 'sides', 'food', 'water', 'stay', 'live', 'lives', 'feel',
]);

const CLICHE_PATTERNS: Array<{
  regex: RegExp;
  correction: string;
  alternatives: string[];
  explainRu: string;
  explainEn: string;
}> = [
  {
    regex: /\b(every\s+coin\s+has\s+two\s+sides|two\s+sides\s+of\s+the\s+same\s+coin)\b/gi,
    correction: 'this development carries both advantages and drawbacks',
    alternatives: [
      'this trend entails both benefits and drawbacks',
      'this policy presents both opportunities and challenges',
    ],
    explainRu: 'Идиома «every coin has two sides» — заученное клише, которое не повышает балл за Lexical Resource.',
    explainEn: '"Every coin has two sides" is a memorized cliché; state the concrete trade-off directly.',
  },
  {
    regex: /\b(in\s+this\s+contemporary\s+era|in\s+today'?s\s+modern\s+world|since\s+the\s+dawn\s+of\s+time)\b/gi,
    correction: 'in recent decades',
    alternatives: ['in recent decades', 'in modern society', 'today'],
    explainRu: 'Шаблонное вступление («in this contemporary era / modern world») выглядит искусственно; начните точнее по теме.',
    explainEn: 'Avoid inflated template openings like "in this contemporary era"; open directly with the topic.',
  },
  {
    regex: /\b(hotly\s+debated\s+topic|burning\s+issue|double-edged\s+sword)\b/gi,
    correction: 'widely debated issue',
    alternatives: ['widely debated issue', 'complex issue with mixed consequences'],
    explainRu: 'Избегайте шаблонных заученных фраз из списков для эссе («hotly debated / double-edged sword»).',
    explainEn: 'Memorized IELTS clichés ("double-edged sword", "hotly debated") can signal formulaic writing.',
  },
  {
    regex: /\b(last\s+but\s+not\s+least)\b/gi,
    correction: 'finally',
    alternatives: ['finally', 'an additional factor is'],
    explainRu: 'Разговорное клише «last but not least» лучше заменить на нейтральное «finally» или содержательный переход.',
    explainEn: '"Last but not least" is conversational; use a concise academic transition.',
  },
  {
    regex: /\b(as\s+far\s+as\s+i\s+am\s+concerned,\s+i\s+(?:strongly\s+)?opine)\b/gi,
    correction: 'I firmly believe',
    alternatives: ['I firmly believe', 'in my view', 'from my perspective'],
    explainRu: 'Фраза «I strongly opine» звучит вычурно и неестественно; используйте «I firmly believe» или «I contend».',
    explainEn: '"Strongly opine" sounds unnatural; use "firmly believe" or "contend".',
  },
];

const MECHANICAL_START_LINKERS = [
  'firstly',
  'secondly',
  'thirdly',
  'lastly',
  'moreover',
  'furthermore',
  'in addition',
  'additionally',
  'besides',
  'however',
  'therefore',
  'consequently',
  'nevertheless',
  'on the other hand',
  'in conclusion',
  'to conclude',
  'to sum up',
];

const SYNONYM_HINTS: Record<string, string[]> = {
  people: ['individuals', 'citizens', 'residents', 'the public'],
  important: ['crucial', 'essential', 'vital', 'pivotal'],
  problem: ['issue', 'challenge', 'difficulty', 'concern'],
  increase: ['rise', 'grow', 'climb', 'expand'],
  decrease: ['decline', 'drop', 'fall', 'shrink'],
  good: ['beneficial', 'effective', 'advantageous', 'positive'],
  bad: ['detrimental', 'harmful', 'adverse', 'counterproductive'],
  government: ['authorities', 'policymakers', 'the state', 'regulators'],
  children: ['youngsters', 'minors', 'young people', 'pupils'],
  technology: ['digital tools', 'innovation', 'automation', 'modern systems'],
  money: ['funding', 'capital', 'financial resources', 'expenditure'],
  company: ['enterprise', 'firm', 'corporation', 'employer'],
  city: ['urban area', 'metropolis', 'municipality'],
  country: ['nation', 'state', 'economy'],
  show: ['illustrate', 'demonstrate', 'reveal', 'indicate'],
  population: ['number of residents', 'inhabitants', 'demographic share'],
};

export function analyzeVocabularyAndCohesion(
  doc: NlpDocumentAnalysis,
  options: {
    promptText: string;
    format: IeltsFormat;
    taskNumber: TaskNumber;
    feedbackLanguage: 'ru' | 'en';
  }
): VocabularyCohesionProfile {
  const isRu = options.feedbackLanguage !== 'en';
  const findings: InternalFinding[] = [];

  const nonNumWords = doc.words.filter((w) => !w.isNumber);
  const contentWords = nonNumWords.filter(
    (w) => !STOP_WORDS.has(w.lower) && w.lower.length > 2
  );
  // Exclude misspelled/unknown tokens so typos & gibberish NEVER boost Lexical Resource!
  const validContentWords = contentWords.filter((w) => w.isValidEnglishWord);

  const uniqueLemmas = new Set(validContentWords.map((w) => w.lemma));
  const typeTokenRatio =
    validContentWords.length > 0 ? Number((uniqueLemmas.size / validContentWords.length).toFixed(2)) : 0;
  const guiraudIndex =
    validContentWords.length > 0 ? Number((uniqueLemmas.size / Math.sqrt(validContentWords.length)).toFixed(2)) : 0;

  const academicHits = validContentWords.filter(
    (w) => ACADEMIC_LEXICON.has(w.lower) || ACADEMIC_LEXICON.has(w.lemma)
  );
  const academicWordRatio =
    validContentWords.length > 0 ? Number((academicHits.length / validContentWords.length).toFixed(2)) : 0;

  const basicHits = validContentWords.filter((w) => BASIC_A1_A2_WORDS.has(w.lower));
  const elementaryWordRatio =
    validContentWords.length > 0 ? Number((basicHits.length / validContentWords.length).toFixed(2)) : 0;

  // Prompt-word lifting vs paraphrasing
  const promptTokens = ((options.promptText ?? '').toLowerCase().match(/[a-z]{4,}/g) ?? []).filter(
    (w) => !STOP_WORDS.has(w)
  );
  const promptSet = new Set(promptTokens);
  const introText = doc.paragraphs[0]?.text.toLowerCase() ?? '';
  const introTokens = (introText.match(/[a-z]{4,}/g) ?? []).filter((w) => !STOP_WORDS.has(w));
  const liftedCount = introTokens.filter((w) => promptSet.has(w)).length;
  const promptParaphraseRatio =
    introTokens.length > 0 ? Number((1 - liftedCount / introTokens.length).toFixed(2)) : 0.5;

  const findSentenceIndex = (pos: number): number => {
    const s = doc.sentences.find((sen) => pos >= sen.startIndex && pos <= sen.endIndex);
    return s ? s.index : 0;
  };

  // 1. Collocation checks
  for (const col of COLLOCATION_RULES) {
    const re = new RegExp(col.regex.source, col.regex.flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(doc.rawText)) !== null) {
      const orig = m[0];
      let corr = col.correction.replace('$2', m[2] ?? '').trim();
      if (orig[0] === orig[0].toUpperCase() && orig[0] !== orig[0].toLowerCase()) {
        corr = corr[0].toUpperCase() + corr.slice(1);
      }
      if (corr.toLowerCase() === orig.toLowerCase()) continue;

      const alts = col.alternatives.map((a) => a.replace('$2', m?.[2] ?? '').trim());
      findings.push({
        id: `int-col-${m.index}`,
        startIndex: m.index,
        endIndex: m.index + orig.length,
        originalPhrase: orig,
        correction: corr,
        category: 'Collocations',
        subRule: 'Lexical Collocation Accuracy',
        severity: orig.toLowerCase().startsWith('make an effort') ? 'suggestion' : 'error',
        confidence: 'high',
        findingSource: 'rule',
        explanation: isRu ? col.explainRu : col.explainEn,
        whyIncorrect: isRu
          ? 'Нетипичная для носителей комбинация слов (коллокация).'
          : 'Unnatural word pairing in standard English.',
        ieltsImpact: isRu
          ? 'Точность коллокаций отделяет Band 6.0 от Band 7.0+ по Lexical Resource.'
          : 'Collocational precision separates Band 6.0 from Band 7.0+ in Lexical Resource.',
        improvementTip: isRu
          ? `Учите устойчивые связки целиком: ${alts.join(' / ')}.`
          : `Use natural academic collocations such as: ${alts.join(' / ')}.`,
        alternatives: alts,
        learningTopic: col.topic,
        sentenceIndex: findSentenceIndex(m.index),
      });
    }
  }

  // 2. Cliché & formulaic expression detection (mostly Task 2 & Academic)
  if (!(options.format === 'general' && options.taskNumber === 1)) {
    for (const cl of CLICHE_PATTERNS) {
      const re = new RegExp(cl.regex.source, cl.regex.flags);
      let m: RegExpExecArray | null;
      while ((m = re.exec(doc.rawText)) !== null) {
        const orig = m[0];
        findings.push({
          id: `int-cliche-${m.index}`,
          startIndex: m.index,
          endIndex: m.index + orig.length,
          originalPhrase: orig,
          correction: cl.correction,
          category: 'Vocabulary',
          subRule: 'Formulaic Cliché Avoidance',
          severity: 'suggestion',
          confidence: 'medium',
          findingSource: 'model',
          explanation: isRu ? cl.explainRu : cl.explainEn,
          whyIncorrect: isRu
            ? 'Заученная шаблонная фраза снижает естественность стиля.'
            : 'Formulaic template phrasing reduces lexical naturalness.',
          ieltsImpact: isRu
            ? 'Могут ограничивать Lexical Resource и Task Response на уровне Band 6.0.'
            : 'Formulaic openings can limit Lexical Resource around Band 6.0.',
          improvementTip: isRu
            ? 'Перефразируйте мысль точными содержательными терминами по теме.'
            : 'State the topic insight directly using topic-specific vocabulary.',
          alternatives: cl.alternatives,
          learningTopic: 'Natural Academic Style',
          sentenceIndex: findSentenceIndex(m.index),
        });
      }
    }
  }

  // 3. Lexical repetition detector
  const lemmaCounts = new Map<string, { count: number; firstTokenPos: number; firstText: string }>();
  for (const tok of contentWords) {
    if (tok.lemma.length < 4) continue;
    const prev = lemmaCounts.get(tok.lemma);
    if (prev) {
      prev.count += 1;
    } else {
      lemmaCounts.set(tok.lemma, {
        count: 1,
        firstTokenPos: tok.startIndex,
        firstText: tok.text,
      });
    }
  }

  const repeatedLemmas: Array<{ lemma: string; count: number; alternatives: string[] }> = [];
  for (const [lemma, info] of lemmaCounts.entries()) {
    const ratio = contentWords.length > 0 ? info.count / contentWords.length : 0;
    if (info.count >= 5 || (info.count >= 4 && ratio > 0.045)) {
      const alts = SYNONYM_HINTS[lemma] ?? [`use a pronoun reference or synonym for "${lemma}"`];
      repeatedLemmas.push({ lemma, count: info.count, alternatives: alts });
    }
  }
  repeatedLemmas.sort((a, b) => b.count - a.count);

  if (repeatedLemmas.length > 0) {
    const top = repeatedLemmas[0];
    // Anchor on the 3rd occurrence of top repeated lemma so original essay gets a crisp highlight
    let occ = 0;
    const thirdTok = contentWords.find((w) => {
      if (w.lemma === top.lemma) {
        occ += 1;
        return occ === 3;
      }
      return false;
    });
    if (thirdTok) {
      const replacement = top.alternatives[0] ?? thirdTok.text;
      findings.push({
        id: `int-rep-${thirdTok.startIndex}`,
        startIndex: thirdTok.startIndex,
        endIndex: thirdTok.endIndex,
        originalPhrase: thirdTok.text,
        correction: replacement,
        category: 'Vocabulary',
        subRule: 'Lexical Repetition',
        severity: 'suggestion',
        confidence: 'medium',
        findingSource: 'model',
        explanation: isRu
          ? `Слово «${top.lemma}» повторяется ${top.count} раз(а). Замените часть повторов синонимами или местоименной ссылкой: ${top.alternatives.slice(0, 3).join(', ')}.`
          : `The word "${top.lemma}" is repeated ${top.count} times. Vary phrasing with ${top.alternatives.slice(0, 3).join(', ')}.`,
        whyIncorrect: isRu ? 'Избыточный лексический повтор в пределах короткого эссе.' : 'Frequent repetition of the same content word.',
        ieltsImpact: isRu
          ? 'Недостаточное лексическое разнообразие ограничивает Lexical Resource до Band 6.0.'
          : 'Repetitive word choice limits Lexical Resource to Band 6.0.',
        improvementTip: isRu
          ? 'Чередуйте синонимы и местоимения (they, such measures, the former).'
          : 'Alternate between topic synonyms and cohesive referencing.',
        alternatives: top.alternatives,
        learningTopic: 'Lexical Variety & Paraphrasing',
        sentenceIndex: findSentenceIndex(thirdTok.startIndex),
      });
    }
  }

  // 4. Cohesion analysis: mechanical front-loaded linkers vs natural referencing
  let mechanicalLinkerCount = 0;
  let totalLinkerCount = 0;
  let cohesiveReferenceCount = 0;

  for (const sen of doc.sentences) {
    const lowerTrim = sen.text.toLowerCase();
    const startsWithMechanical = MECHANICAL_START_LINKERS.some(
      (lk) => lowerTrim.startsWith(`${lk},`) || lowerTrim.startsWith(`${lk} `)
    );
    if (startsWithMechanical) {
      mechanicalLinkerCount += 1;
      totalLinkerCount += 1;
    }
    const midLinkers =
      sen.text.match(/\b(however|therefore|moreover|furthermore|consequently|nevertheless|meanwhile|whereas|although|despite|in contrast|by contrast|as a result|for instance|for example)\b/gi) ??
      [];
    totalLinkerCount += midLinkers.length;

    const refMatches =
      sen.text.match(/\b(this|these|those|such|their|its|they|it|former|latter)\b/gi) ?? [];
    cohesiveReferenceCount += refMatches.length;
  }

  const sentenceCount = Math.max(1, doc.sentenceCount);
  const linkerDensityPerSentence = Number((totalLinkerCount / sentenceCount).toFixed(2));
  const mechanicalRatio = mechanicalLinkerCount / sentenceCount;

  if (mechanicalLinkerCount >= 4 && mechanicalRatio > 0.45) {
    // Flag the 3rd mechanical sentence-initial linker for overuse
    let seenMech = 0;
    for (const sen of doc.sentences) {
      const lowerTrim = sen.text.toLowerCase();
      const matched = MECHANICAL_START_LINKERS.find(
        (lk) => lowerTrim.startsWith(`${lk},`) || lowerTrim.startsWith(`${lk} `)
      );
      if (matched) {
        seenMech += 1;
        if (seenMech === 3) {
          const orig = sen.text.slice(0, matched.length);
          findings.push({
            id: `int-coh-mech-${sen.startIndex}`,
            startIndex: sen.startIndex,
            endIndex: sen.startIndex + orig.length,
            originalPhrase: orig,
            correction: '[integrate transition mid-clause]',
            category: 'Coherence',
            subRule: 'Mechanical Linker Overuse',
            severity: 'suggestion',
            confidence: 'medium',
            findingSource: 'model',
            explanation: isRu
              ? `В тексте ${mechanicalLinkerCount} предложений начинаются с формальных вводных связок. На Band 7.0+ связность строится через смысловые переходы и местоимения (this, such, which), а не только через вводные слова.`
              : `${mechanicalLinkerCount} sentences open with front-loaded mechanical linkers. Band 7+ writing balances transitions with referencing (this/such/which) and embedded clauses.`,
            whyIncorrect: isRu ? 'Механическое злоупотребление вводными связками в начале предложений.' : 'Over-reliance on sentence-initial mechanical discourse markers.',
            ieltsImpact: isRu
              ? 'Ограничивает Coherence and Cohesion на уровне Band 6.0–6.5.'
              : 'Mechanical linking restricts Coherence and Cohesion to Band 6.0–6.5.',
            improvementTip: isRu
              ? 'Перенесите часть связок внутрь предложения или используйте местоимённые отсылки ("This trend...", "Such policies...").'
              : 'Use referencing phrases ("This trend", "Such measures") instead of starting every sentence with a formal linker.',
            alternatives: ['This trend', 'As a consequence', 'Embed into previous clause'],
            learningTopic: 'Cohesive Referencing vs Mechanical Linkers',
            sentenceIndex: sen.index,
          });
          break;
        }
      }
    }
  }

  // Composite lexical sophistication (0..1) — no reward for misspelled tokens or repetitive A1/A2 prose
  const isGeneralLetter = options.format === 'general' && options.taskNumber === 1;
  const isShortTask1 = options.taskNumber === 1;
  const guiraudNorm = isShortTask1
    ? Math.min(1, Math.max(0, (guiraudIndex - 3.2) / 3.3))
    : Math.min(1, Math.max(0, (guiraudIndex - 3.8) / 4.2));
  const awlNorm = isGeneralLetter
    ? Math.min(1, Math.max(0.45, guiraudNorm * 0.85 + 0.15))
    : Math.min(1, academicWordRatio / 0.095);
  const paraNorm = Math.min(1, Math.max(0, promptParaphraseRatio));
  const repPenalty = Math.min(0.24, repeatedLemmas.length * 0.06);
  const basicPenalty = elementaryWordRatio > 0.28 ? Math.min(0.22, (elementaryWordRatio - 0.26) * 0.75) : 0;
  const unknownPenalty = doc.unknownWordRatio > 0.04 ? Math.min(0.45, doc.unknownWordRatio * 2.2) : 0;

  const lexicalSophisticationScore = Number(
    Math.max(
      0.12,
      Math.min(1, guiraudNorm * 0.46 + awlNorm * 0.36 + paraNorm * 0.18 - repPenalty - basicPenalty - unknownPenalty)
    ).toFixed(2)
  );

  // Composite cohesion balance (0..1): remove inflated 0.55 floor, factor in sentence flow & referencing
  const idealRefPerSent = Math.min(1, cohesiveReferenceCount / Math.max(3, sentenceCount * 0.95));
  const balancedLinkerBonus =
    totalLinkerCount >= 2 && mechanicalRatio <= 0.42
      ? Math.min(0.26, (totalLinkerCount / Math.max(4, sentenceCount)) * 0.34)
      : 0.08;
  const mechPenalty = mechanicalRatio > 0.42 ? Math.min(0.30, (mechanicalRatio - 0.35) * 0.85) : 0;
  const zeroLinkerPenalty = totalLinkerCount === 0 && sentenceCount >= 5 ? 0.20 : 0;
  const choppyPenalty = doc.avgSentenceLength < 11.5 && sentenceCount >= 5 ? Math.min(0.20, (11.5 - doc.avgSentenceLength) * 0.04) : 0;
  const cohesionBalanceScore = Number(
    Math.max(
      0.15,
      Math.min(1, 0.34 + idealRefPerSent * 0.42 + balancedLinkerBonus - mechPenalty - zeroLinkerPenalty - choppyPenalty)
    ).toFixed(2)
  );

  return {
    typeTokenRatio,
    guiraudIndex,
    academicWordRatio,
    promptParaphraseRatio,
    linkerDensityPerSentence,
    mechanicalLinkerCount,
    cohesiveReferenceCount,
    lexicalSophisticationScore,
    cohesionBalanceScore,
    elementaryWordRatio,
    repeatedLemmas: repeatedLemmas.slice(0, 6),
    findings,
  };
}
