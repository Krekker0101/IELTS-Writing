import { createRequire } from 'module';
import nlp from 'compromise';

const require = createRequire(import.meta.url);
const englishWordsList = require('an-array-of-english-words') as string[];

export type PosTag =
  | 'DET'
  | 'PREP'
  | 'CONJ'
  | 'SUBORD'
  | 'REL'
  | 'PRON'
  | 'AUX'
  | 'MODAL'
  | 'ADV'
  | 'ADJ'
  | 'VERB'
  | 'NOUN'
  | 'NUM'
  | 'PUNCT'
  | 'PART';

export interface AnalyzedToken {
  text: string;
  lower: string;
  lemma: string;
  pos: PosTag;
  nlpTags: string[];
  startIndex: number;
  endIndex: number;
  isNumber: boolean;
  isCapitalized: boolean;
  isValidEnglishWord: boolean;
}

export interface AnalyzedSentence {
  index: number;
  paragraphIndex: number;
  text: string;
  startIndex: number;
  endIndex: number;
  tokens: AnalyzedToken[];
  words: AnalyzedToken[];
  wordCount: number;
  complexity: 'simple' | 'compound' | 'complex' | 'compound-complex';
  hasRelativeClause: boolean;
  hasSubordinateClause: boolean;
  hasConditional: boolean;
  hasPassiveVoice: boolean;
  hasFiniteVerb: boolean;
  clauses: string[];
  clauseCount: number;
}

export interface AnalyzedParagraph {
  index: number;
  text: string;
  startIndex: number;
  endIndex: number;
  sentences: AnalyzedSentence[];
  wordCount: number;
}

export interface NlpDocumentAnalysis {
  rawText: string;
  paragraphs: AnalyzedParagraph[];
  sentences: AnalyzedSentence[];
  words: AnalyzedToken[];
  wordCount: number;
  paragraphCount: number;
  sentenceCount: number;
  avgSentenceLength: number;
  complexSentenceRatio: number;
  passiveCount: number;
  conditionalCount: number;
  relativeClauseCount: number;
  pastTimeMarkers: number;
  futureTimeMarkers: number;
  unknownWordCount: number;
  unknownWordRatio: number;
}

// Lazy-initialized 275k English dictionary + length buckets for fast spell suggestions
let ENGLISH_DICT: Set<string> | null = null;
let WORDS_BY_LEN: Map<number, string[]> | null = null;

const EXTRA_VALID_WORDS = [
  'ielts', 'toefl', 'covid', 'online', 'offline', 'email', 'emails', 'wifi', 'app', 'apps',
  'website', 'websites', 'internet', 'smartphone', 'smartphones', 'laptop', 'laptops',
  'bioenergy', 'hydropower', 'photovoltaic', 'pv', 'desalination', 'mapledurham',
  'citywide', 'wellbeing', 'workplace', 'workplaces', 'commuter', 'commuters', 'commuting',
  'freelancer', 'freelancers', 'telework', 'teleworking', 'hybrid', 'upskilling', 'reskilling',
  'co2', 'gdp', 'uk', 'usa', 'eu', 'un', 'nyc', 'manhattan', 'amsterdam', 'toronto', 'london',
  'henderson', 'brooks', 'alex', 'daniel', 'sarah', 'michael', 'emma', 'david', 'john', 'maria',
  'james', 'robert', 'emily', 'anna', 'olivia', 'thomas', 'peter', 'paul', 'mark', 'lucas',
  'elena', 'sophia', 'liam', 'noah', 'smith', 'johnson', 'brown', 'wilson', 'taylor', 'clark',
  'ok', 'okay', 'etc', 'eg', 'ie', 'vs', 'mr', 'mrs', 'ms', 'dr',
  'grey', 'gray', 'learnt', 'burnt', 'spelt', 'dreamt', 'focusing', 'focussing', 'focused', 'focussed',
  'benefited', 'benefitted', 'benefiting', 'benefitting', 'traveling', 'travelling', 'traveled', 'travelled',
  'canceling', 'cancelling', 'canceled', 'cancelled', 'program', 'programme', 'programs', 'programmes',
  'organize', 'organise', 'organizes', 'organises', 'organized', 'organised', 'organization', 'organisation',
  'realize', 'realise', 'realizes', 'realises', 'realized', 'realised', 'recognize', 'recognise',
  'analyze', 'analyse', 'analyzes', 'analyses', 'analyzed', 'analysed', 'summarize', 'summarise',
  'emphasize', 'emphasise', 'prioritize', 'prioritise', 'subsidize', 'subsidise', 'urbanization', 'urbanisation',
  'globalization', 'globalisation', 'industrialization', 'industrialisation', 'modernization', 'modernisation',
  'center', 'centre', 'centers', 'centres', 'color', 'colour', 'colors', 'colours',
  'favor', 'favour', 'behavior', 'behaviour', 'labor', 'labour', 'neighbor', 'neighbour',
  'neighborhood', 'neighbourhood', 'defense', 'defence', 'offense', 'offence', 'practice', 'practise',
  'license', 'licence', 'modeling', 'modelling', 'labeled', 'labelled', 'counseling', 'counselling',
  'ageing', 'aging', 'judgment', 'judgement', 'fulfill', 'fulfil', 'skillful', 'skilful',
  'installment', 'instalment', 'enroll', 'enrol', 'enrolled', 'enrolment', 'enrollment',
  'multi', 'non', 'pre', 'post', 'anti', 'sub', 'co', 're', 'self',
  "don't", "can't", "won't", "isn't", "aren't", "wasn't", "weren't", "haven't", "hasn't", "hadn't",
  "doesn't", "didn't", "shouldn't", "wouldn't", "couldn't", "mustn't", "it's", "that's", "there's",
  "they're", "we're", "you're", "i'm", "i've", "i'll", "i'd", "we've", "they've", "you've",
  "let's", "who's", "what's", "cannot", "nowadays", "furthermore", "moreover", "nevertheless",
];

// High-frequency IELTS / English words prioritized when proposing spelling corrections
const PRIORITY_IELTS_WORDS = new Set([
  'environment', 'environmental', 'government', 'governments', 'pollution', 'population', 'education',
  'technology', 'development', 'communication', 'transportation', 'transport', 'infrastructure',
  'important', 'importance', 'significant', 'significantly', 'dramatic', 'dramatically',
  'different', 'difference', 'similar', 'opportunity', 'opportunities', 'experience', 'experiences',
  'knowledge', 'research', 'necessary', 'separate', 'separately', 'definitely', 'probably', 'actually',
  'especially', 'particularly', 'generally', 'usually', 'immediately', 'completely', 'absolutely',
  'basically', 'traditional', 'modern', 'society', 'countries', 'country', 'cities', 'city',
  'companies', 'company', 'business', 'businesses', 'problem', 'problems', 'solution', 'solutions',
  'advantage', 'advantages', 'disadvantage', 'disadvantages', 'benefit', 'benefits', 'drawback',
  'drawbacks', 'challenge', 'challenges', 'consequence', 'consequences', 'argument', 'opinion',
  'people', 'children', 'students', 'student', 'workers', 'worker', 'employees', 'employee',
  'employers', 'employer', 'university', 'college', 'districts', 'district', 'percentage',
  'increase', 'increased', 'decrease', 'decreased', 'occurred', 'occurring', 'receive', 'received',
  'achieve', 'achieved', 'independent', 'responsible', 'responsibility', 'comfortable', 'convenient',
  'effective', 'effectively', 'efficient', 'efficiently', 'successful', 'successfully', 'management',
  'because', 'which', 'their', 'there', 'friend', 'friends', 'family', 'families', 'health', 'healthy',
  'dangerous', 'serious', 'seriously', 'difficult', 'difficulty', 'example', 'examples', 'although',
  'however', 'therefore', 'moreover', 'furthermore', 'nevertheless', 'consequently', 'nowadays',
  'believe', 'believes', 'think', 'thinks', 'suggest', 'suggests', 'recommend', 'recommends',
  'improve', 'improves', 'improved', 'improvement', 'provide', 'provides', 'provided', 'support',
  'supports', 'supported', 'financial', 'economic', 'economy', 'sustainable', 'sustainability',
  'innovation', 'collaboration', 'collaborate', 'remotely', 'remote', 'distraction', 'distractions',
  'productivity', 'flexible', 'flexibility', 'schedule', 'attention', 'behaviour', 'behavior',
  'pronunciation', 'grammar', 'writing', 'written', 'beginning', 'studying', 'tomorrow', 'calendar',
  'maintenance', 'existence', 'occasion', 'referred', 'preferred', 'transferred', 'stopped', 'planned',
  'running', 'getting', 'swimming', 'shopping', 'sitting', 'putting', 'travel', 'travelling',
  'internet', 'computer', 'smartphone', 'devices', 'online', 'offline', 'global', 'local', 'public',
  'private', 'urban', 'rural', 'social', 'cultural', 'personal', 'personally', 'professional',
  'welfare', 'privilege', 'accommodate', 'accommodation', 'expense', 'expenses', 'unemployment',
  'employment', 'salary', 'salaries', 'income', 'housing', 'residents', 'citizens', 'communities',
]);

function ensureDictionary(): { dict: Set<string>; byLen: Map<number, string[]> } {
  if (!ENGLISH_DICT || !WORDS_BY_LEN) {
    const dict = new Set<string>(englishWordsList);
    for (const w of EXTRA_VALID_WORDS) {
      dict.add(w);
    }
    const byLen = new Map<number, string[]>();
    for (const w of dict) {
      if (w.length < 3 || w.length > 22) continue;
      let bucket = byLen.get(w.length);
      if (!bucket) {
        bucket = [];
        byLen.set(w.length, bucket);
      }
      bucket.push(w);
    }
    ENGLISH_DICT = dict;
    WORDS_BY_LEN = byLen;
  }
  return { dict: ENGLISH_DICT, byLen: WORDS_BY_LEN };
}

export function isKnownEnglishWord(rawWord: string): boolean {
  const { dict } = ensureDictionary();
  const clean = rawWord.toLowerCase().replace(/’/g, "'").replace(/^'+|'+$/g, '');
  if (!clean) return true;
  if (dict.has(clean)) return true;

  // Possessive forms like city's, workers'
  if (clean.endsWith("'s") && dict.has(clean.slice(0, -2))) return true;
  if (clean.endsWith("'") && dict.has(clean.slice(0, -1))) return true;

  // Hyphenated compound words: check all parts
  if (clean.includes('-')) {
    const parts = clean.split('-').filter(Boolean);
    if (parts.length >= 2 && parts.every((p) => dict.has(p) || /^\d+$/.test(p))) {
      return true;
    }
  }

  // Regular inflections or prefixes that might not all be in word list
  if (clean.endsWith('s') && clean.length > 3 && dict.has(clean.slice(0, -1))) return true;
  if (clean.endsWith('es') && clean.length > 4 && dict.has(clean.slice(0, -2))) return true;
  if (clean.endsWith('ed') && clean.length > 4 && (dict.has(clean.slice(0, -2)) || dict.has(clean.slice(0, -1)))) return true;
  if (clean.endsWith('ing') && clean.length > 5 && (dict.has(clean.slice(0, -3)) || dict.has(`${clean.slice(0, -3)}e`))) return true;
  if (clean.endsWith('ly') && clean.length > 5 && dict.has(clean.slice(0, -2))) return true;

  // Numbers + units like 19th, 20th, 1st, 2nd, 3rd
  if (/^\d+(?:st|nd|rd|th|m|bn|k|x)$/i.test(clean)) return true;

  return false;
}

function damerauLevenshtein(a: string, b: string, maxDist = 2): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;

  const dp: number[][] = Array.from({ length: la + 1 }, () => new Array<number>(lb + 1).fill(0));
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;

  for (let i = 1; i <= la; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + cost);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[la][lb];
}

const SPELL_SUGGESTION_CACHE = new Map<string, string | null>();

export function suggestSpellingCorrection(rawLower: string): string | null {
  const clean = rawLower.toLowerCase().replace(/[^a-z]/g, '');
  if (clean.length < 4 || clean.length > 20) return null;
  if (SPELL_SUGGESTION_CACHE.has(clean)) {
    return SPELL_SUGGESTION_CACHE.get(clean) ?? null;
  }

  const { byLen } = ensureDictionary();
  const maxDist = clean.length >= 6 ? 2 : 1;

  let bestWord: string | null = null;
  let bestScore = Infinity;

  // Pass 1: check priority IELTS vocabulary first for fast, accurate domain match
  for (const cand of PRIORITY_IELTS_WORDS) {
    if (Math.abs(cand.length - clean.length) > maxDist) continue;
    const d = damerauLevenshtein(clean, cand, maxDist);
    if (d <= maxDist) {
      const sameFirst = cand[0] === clean[0] ? 0 : 0.4;
      const sameLast = cand[cand.length - 1] === clean[clean.length - 1] ? 0 : 0.2;
      const score = d + sameFirst + sameLast - 0.35; // bonus for priority IELTS word
      if (score < bestScore) {
        bestScore = score;
        bestWord = cand;
      }
    }
  }

  // Pass 2: if no close priority word at distance 1, scan dictionary of matching lengths
  if (!bestWord || bestScore > 1.0) {
    for (let len = clean.length - 1; len <= clean.length + 1; len++) {
      const bucket = byLen.get(len);
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const cand = bucket[i];
        // Fast filter: first or second letter must match for speed and plausibility
        if (cand[0] !== clean[0] && cand[1] !== clean[1]) continue;
        const d = damerauLevenshtein(clean, cand, 1);
        if (d <= 1) {
          const sameFirst = cand[0] === clean[0] ? 0 : 0.4;
          const sameLast = cand[cand.length - 1] === clean[clean.length - 1] ? 0 : 0.2;
          const score = d + sameFirst + sameLast;
          if (score < bestScore) {
            bestScore = score;
            bestWord = cand;
          }
        }
      }
    }
  }

  SPELL_SUGGESTION_CACHE.set(clean, bestWord);
  return bestWord;
}

const DETERMINERS = new Set([
  'a', 'an', 'the', 'this', 'that', 'these', 'those', 'my', 'your', 'his', 'her',
  'its', 'our', 'their', 'some', 'any', 'each', 'every', 'much', 'many', 'several',
  'few', 'little', 'no', 'both', 'all', 'another', 'such', 'either', 'neither',
]);

const PREPOSITIONS = new Set([
  'in', 'on', 'at', 'to', 'for', 'with', 'of', 'from', 'by', 'about', 'against',
  'between', 'among', 'through', 'during', 'before', 'after', 'above', 'below',
  'under', 'over', 'into', 'onto', 'upon', 'within', 'without', 'despite', 'towards',
  'toward', 'across', 'behind', 'beyond', 'around', 'since', 'until', 'throughout',
  'regarding', 'concerning', 'per', 'via',
]);

const COORDINATING_CONJ = new Set(['and', 'but', 'or', 'nor', 'so', 'yet']);

const SUBORDINATORS = new Set([
  'although', 'though', 'even', 'whereas', 'while', 'because', 'since', 'as',
  'unless', 'until', 'once', 'whenever', 'wherever', 'provided', 'supposing',
  'whether', 'if',
]);

const RELATIVE_MARKERS = new Set(['which', 'who', 'whom', 'whose', 'where', 'that']);

const PRONOUNS = new Set([
  'i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'him', 'us', 'them',
  'myself', 'yourself', 'himself', 'herself', 'itself', 'ourselves', 'themselves',
  'everyone', 'everybody', 'someone', 'somebody', 'anyone', 'anybody', 'nobody',
  'nothing', 'everything', 'there',
]);

const AUXILIARIES = new Set([
  'be', 'am', 'is', 'are', 'was', 'were', 'been', 'being',
  'have', 'has', 'had', 'having',
  'do', 'does', 'did',
]);

const MODALS = new Set([
  'can', 'could', 'will', 'would', 'shall', 'should', 'may', 'might', 'must', 'ought',
]);

const IRREGULAR_LEMMAS: Record<string, string> = {
  am: 'be', is: 'be', are: 'be', was: 'be', were: 'be', been: 'be', being: 'be',
  has: 'have', had: 'have', having: 'have',
  does: 'do', did: 'do', done: 'do',
  went: 'go', goes: 'go', gone: 'go',
  saw: 'see', seen: 'see',
  rose: 'rise', risen: 'rise',
  fell: 'fall', fallen: 'fall',
  grew: 'grow', grown: 'grow',
  took: 'take', taken: 'take',
  made: 'make', gave: 'give', given: 'give',
  led: 'lead', spent: 'spend', sent: 'send', built: 'build',
  bought: 'buy', brought: 'bring', caught: 'catch', taught: 'teach',
  thought: 'think', felt: 'feel', kept: 'keep', held: 'hold',
  became: 'become', came: 'come', began: 'begin', begun: 'begin',
  wrote: 'write', written: 'write', spoke: 'speak', spoken: 'speak',
  overtook: 'overtake', overtaken: 'overtake',
  understood: 'understand', knew: 'know', known: 'know',
  chose: 'choose', chosen: 'choose', drove: 'drive', driven: 'drive',
  broke: 'break', broken: 'break', ate: 'eat', eaten: 'eat',
  drank: 'drink', drunk: 'drink', flew: 'fly', flown: 'fly',
  forgot: 'forget', forgotten: 'forget', stole: 'steal', stolen: 'steal',
  swam: 'swim', swum: 'swim', wore: 'wear', worn: 'wear',
  won: 'win', lost: 'lose', left: 'leave', meant: 'mean', met: 'meet',
  paid: 'pay', said: 'say', told: 'tell', sold: 'sell', found: 'find',
  sat: 'sit', stood: 'stand', slept: 'sleep',
  children: 'child', people: 'person', men: 'man', women: 'woman',
  countries: 'country', cities: 'city', companies: 'company',
  studies: 'study', policies: 'policy', families: 'family',
  better: 'good', best: 'good', worse: 'bad', worst: 'bad',
};

const COMMON_ADVERBS = new Set([
  'however', 'therefore', 'moreover', 'furthermore', 'nevertheless', 'consequently',
  'nonetheless', 'meanwhile', 'additionally', 'overall', 'generally', 'significantly',
  'dramatically', 'sharply', 'steadily', 'gradually', 'slightly', 'rapidly',
  'moderately', 'noticeably', 'respectively', 'especially', 'particularly',
  'very', 'quite', 'rather', 'extremely', 'highly', 'often', 'always', 'never',
  'usually', 'sometimes', 'already', 'also', 'too', 'instead', 'actually',
  'clearly', 'apparently', 'notably', 'roughly', 'approximately', 'nearly', 'almost',
  'well', 'fast', 'hard',
]);

export function lemmatizeWord(rawLower: string): string {
  const clean = rawLower.replace(/^'+|'+$/g, '');
  if (!clean) return '';
  if (IRREGULAR_LEMMAS[clean]) return IRREGULAR_LEMMAS[clean];
  if (clean.length > 4 && clean.endsWith('ies')) return `${clean.slice(0, -3)}y`;
  if (clean.length > 4 && clean.endsWith('ing')) {
    const stem = clean.slice(0, -3);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      return stem.slice(0, -1);
    }
    return stem;
  }
  if (clean.length > 3 && clean.endsWith('ed')) {
    const stem = clean.slice(0, -2);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      return stem.slice(0, -1);
    }
    return stem;
  }
  if (clean.length > 3 && clean.endsWith('s') && !clean.endsWith('ss') && !clean.endsWith('us') && !clean.endsWith('is')) {
    return clean.slice(0, -1);
  }
  return clean;
}

function posFromNlpTags(tags: string[], word: string, lower: string, prevPos?: PosTag): PosTag {
  if (/^[\d.,%$£€+-]+$/.test(word) && /\d/.test(word)) return 'NUM';
  if (DETERMINERS.has(lower)) return 'DET';
  if (MODALS.has(lower)) return 'MODAL';
  if (AUXILIARIES.has(lower)) return 'AUX';
  if (COORDINATING_CONJ.has(lower)) return 'CONJ';
  if (SUBORDINATORS.has(lower)) return 'SUBORD';
  if (RELATIVE_MARKERS.has(lower)) return 'REL';
  if (PREPOSITIONS.has(lower)) return 'PREP';
  if (PRONOUNS.has(lower)) return 'PRON';
  if (lower === 'not' || lower === "n't" || lower === 'to') {
    return lower === 'to' && (prevPos === 'VERB' || prevPos === 'ADJ' || prevPos === 'MODAL') ? 'PART' : 'ADV';
  }
  if (COMMON_ADVERBS.has(lower)) return 'ADV';

  if (tags.includes('Verb') || tags.includes('Auxiliary') || tags.includes('Modal') || tags.includes('Copula')) {
    return 'VERB';
  }
  if (tags.includes('Adjective') || tags.includes('Comparable')) return 'ADJ';
  if (tags.includes('Adverb')) return 'ADV';
  if (tags.includes('Noun')) return 'NOUN';
  if (tags.includes('Preposition')) return 'PREP';
  if (tags.includes('Determiner')) return 'DET';
  if (tags.includes('Pronoun')) return 'PRON';
  if (tags.includes('Conjunction')) return 'CONJ';
  if (prevPos === 'MODAL' || prevPos === 'AUX') return 'VERB';
  return 'NOUN';
}

const ABBREVIATIONS = new Set([
  'e.g.', 'i.e.', 'mr.', 'mrs.', 'ms.', 'dr.', 'prof.', 'etc.', 'vs.', 'fig.', 'no.', 'st.', 'inc.', 'ltd.',
]);

function splitParagraphIntoSentences(
  paragraphText: string,
  paragraphStart: number,
  paragraphIndex: number,
  startingSentenceIndex: number
): AnalyzedSentence[] {
  const sentences: AnalyzedSentence[] = [];
  let segStart = 0;

  for (let i = 0; i < paragraphText.length; i++) {
    const ch = paragraphText[i];
    if (ch !== '.' && ch !== '!' && ch !== '?') continue;

    if (ch === '.' && i > 0 && i + 1 < paragraphText.length && /\d/.test(paragraphText[i - 1]) && /\d/.test(paragraphText[i + 1])) {
      continue;
    }

    const windowBefore = paragraphText.slice(Math.max(0, i - 6), i + 1).toLowerCase();
    const matchedAbbr = Array.from(ABBREVIATIONS).some((abbr) => windowBefore.endsWith(abbr));
    if (matchedAbbr) continue;

    const after = paragraphText.slice(i + 1);
    const nextNonSpaceIdx = after.search(/\S/);
    const isEndOfPara = nextNonSpaceIdx === -1;
    const nextChar = nextNonSpaceIdx >= 0 ? after[nextNonSpaceIdx] : '';

    if (isEndOfPara || /^[A-Z0-9"'“(]/.test(nextChar) || ch === '!' || ch === '?') {
      const slice = paragraphText.slice(segStart, i + 1);
      const leadingWs = slice.length - slice.trimStart().length;
      const trimmed = slice.trim();
      if (trimmed.length > 0) {
        const absStart = paragraphStart + segStart + leadingWs;
        const absEnd = absStart + trimmed.length;
        sentences.push(
          buildAnalyzedSentence(
            trimmed,
            absStart,
            absEnd,
            paragraphIndex,
            startingSentenceIndex + sentences.length
          )
        );
      }
      segStart = i + 1;
    }
  }

  const tail = paragraphText.slice(segStart);
  const leadingWs = tail.length - tail.trimStart().length;
  const trimmedTail = tail.trim();
  if (trimmedTail.length > 0) {
    const absStart = paragraphStart + segStart + leadingWs;
    const absEnd = absStart + trimmedTail.length;
    sentences.push(
      buildAnalyzedSentence(
        trimmedTail,
        absStart,
        absEnd,
        paragraphIndex,
        startingSentenceIndex + sentences.length
      )
    );
  }

  return sentences;
}

function buildAnalyzedSentence(
  text: string,
  startIndex: number,
  endIndex: number,
  paragraphIndex: number,
  index: number
): AnalyzedSentence {
  const tokens: AnalyzedToken[] = [];
  const tokenRegex = /([A-Za-z]+(?:['’-][A-Za-z]+)*|\d+(?:[.,]\d+)?%?|[.,!?;:()])/g;

  // Run compromise POS & clause tagging on the sentence
  const nlpDoc = nlp(text);
  const nlpJson = nlpDoc.json() as Array<{
    terms?: Array<{ text?: string; normal?: string; tags?: string[] }>;
  }>;
  const nlpTerms = nlpJson.flatMap((s) => s.terms ?? []);
  const clauses = nlpDoc.clauses().out('array') as string[];

  let nlpCursor = 0;
  const matchNlpTags = (rawLower: string): string[] => {
    const clean = rawLower.replace(/[^a-z0-9'-]/g, '');
    for (let look = nlpCursor; look < Math.min(nlpTerms.length, nlpCursor + 4); look++) {
      const t = nlpTerms[look];
      const tNorm = (t.normal || t.text || '').toLowerCase().replace(/[^a-z0-9'-]/g, '');
      if (tNorm === clean || (tNorm && clean.startsWith(tNorm))) {
        nlpCursor = look + 1;
        return t.tags ?? [];
      }
    }
    return [];
  };

  let match: RegExpExecArray | null;
  let prevPos: PosTag | undefined;

  while ((match = tokenRegex.exec(text)) !== null) {
    const raw = match[0];
    const absStart = startIndex + match.index;
    const absEnd = absStart + raw.length;

    if (/^[.,!?;:()]+$/.test(raw)) {
      tokens.push({
        text: raw,
        lower: raw,
        lemma: raw,
        pos: 'PUNCT',
        nlpTags: ['Punctuation'],
        startIndex: absStart,
        endIndex: absEnd,
        isNumber: false,
        isCapitalized: false,
        isValidEnglishWord: true,
      });
      continue;
    }

    const lower = raw.toLowerCase().replace(/’/g, "'");
    const isNumber = /\d/.test(raw);
    const nlpTags = isNumber ? ['Value', 'NumericValue'] : matchNlpTags(lower);
    const pos = posFromNlpTags(nlpTags, raw, lower, prevPos);
    prevPos = pos;

    const validWord = isNumber ? true : isKnownEnglishWord(lower);

    tokens.push({
      text: raw,
      lower,
      lemma: isNumber ? lower : lemmatizeWord(lower),
      pos,
      nlpTags,
      startIndex: absStart,
      endIndex: absEnd,
      isNumber,
      isCapitalized: /^[A-Z]/.test(raw),
      isValidEnglishWord: validWord,
    });
  }

  const words = tokens.filter((t) => t.pos !== 'PUNCT');
  const lowers = words.map((w) => w.lower);

  const hasSubordinateClause =
    words.some((w) => SUBORDINATORS.has(w.lower)) ||
    /\b(?:even though|so that|in order that|as long as|even if|given that|now that|provided that)\b/i.test(text);

  const hasRelativeClause =
    /\b(?:which|who|whom|whose)\b/i.test(text) ||
    /\b(?:people|person|thing|trend|country|system|policy|factor|problem|way|reason|area|company|student|number|percentage|figure|method|approach|service|city|place|time)\s+that\s+(?:is|are|was|were|has|have|had|can|could|will|would|may|might|shows?|causes?|leads?|makes?|helps?|creates?|needs?|provides?|allows?)\b/i.test(
      text
    );

  const hasConditional =
    /\b(?:if|unless|provided that)\b/i.test(text) &&
    /\b(?:would|could|might|will|can|had|were)\b/i.test(text);

  const hasPassiveVoice =
    /\b(?:am|is|are|was|were|be|been|being)\s+(?:not\s+|also\s+|widely\s+|often\s+|increasingly\s+|commonly\s+|recently\s+|completely\s+|gradually\s+|frequently\s+|heavily\s+|largely\s+)?([a-z]+ed|built|made|given|shown|seen|taken|driven|written|held|spent|sold|found|known|done|used|replaced|converted|constructed|generated|produced|created|reduced|affected|considered|expected|required|designed|allowed|caused|forced|divided|located|situated|paid|sent|kept|chosen|broken|spoken|grown|drawn|brought|bought|taught|understood)\b/i.test(
      text
    );

  const COMMON_FINITE_VERBS = new Set([
    'cause', 'causes', 'caused', 'help', 'helps', 'helped', 'show', 'shows', 'showed',
    'make', 'makes', 'made', 'give', 'gives', 'gave', 'take', 'takes', 'took',
    'need', 'needs', 'needed', 'want', 'wants', 'wanted', 'work', 'works', 'worked',
    'create', 'creates', 'created', 'reduce', 'reduces', 'reduced', 'increase', 'increases', 'increased',
    'decrease', 'decreases', 'decreased', 'improve', 'improves', 'improved', 'lead', 'leads', 'led',
    'affect', 'affects', 'affected', 'become', 'becomes', 'became', 'remain', 'remains', 'remained',
    'provide', 'provides', 'provided', 'allow', 'allows', 'allowed', 'support', 'supports', 'supported',
    'suggest', 'suggests', 'suggested', 'believe', 'believes', 'think', 'thinks', 'thought',
    'agree', 'agrees', 'disagree', 'disagrees', 'rise', 'rises', 'rose', 'fall', 'falls', 'fell',
    'grow', 'grows', 'grew', 'decline', 'declines', 'declined', 'drop', 'drops', 'dropped',
  ]);

  const hasFiniteVerb = words.some(
    (w, wi) =>
      w.pos === 'AUX' ||
      w.pos === 'MODAL' ||
      (w.pos === 'VERB' && !w.nlpTags.includes('Gerund')) ||
      w.nlpTags.includes('Copula') ||
      w.nlpTags.includes('PastTense') ||
      w.nlpTags.includes('PresentTense') ||
      (wi > 0 && COMMON_FINITE_VERBS.has(w.lower) && words[wi - 1].lower !== 'to')
  );

  const coordCount = lowers.filter((l) => COORDINATING_CONJ.has(l)).length;
  const hasCompound =
    coordCount > 0 && words.length >= 12 && (text.includes(',') || text.includes(';'));
  const hasComplex = hasSubordinateClause || hasRelativeClause || hasConditional;

  let complexity: AnalyzedSentence['complexity'] = 'simple';
  if (hasComplex && hasCompound) complexity = 'compound-complex';
  else if (hasComplex) complexity = 'complex';
  else if (hasCompound) complexity = 'compound';

  const clauseCount = Math.max(
    clauses.length,
    1 +
      (hasSubordinateClause ? 1 : 0) +
      (hasRelativeClause ? 1 : 0) +
      (hasCompound ? 1 : 0)
  );

  return {
    index,
    paragraphIndex,
    text,
    startIndex,
    endIndex,
    tokens,
    words,
    wordCount: words.length,
    complexity,
    hasRelativeClause,
    hasSubordinateClause,
    hasConditional,
    hasPassiveVoice,
    hasFiniteVerb,
    clauses,
    clauseCount,
  };
}

export function analyzeDocumentNlp(rawText: string): NlpDocumentAnalysis {
  const paragraphs: AnalyzedParagraph[] = [];
  const allSentences: AnalyzedSentence[] = [];
  const allWords: AnalyzedToken[] = [];

  const lineRegex = /[^\n]+/g;
  let match: RegExpExecArray | null;
  while ((match = lineRegex.exec(rawText)) !== null) {
    const rawLine = match[0];
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const leadingWs = rawLine.length - rawLine.trimStart().length;
    const pStart = match.index + leadingWs;
    const pEnd = pStart + trimmed.length;
    const pIndex = paragraphs.length;

    const sentences = splitParagraphIntoSentences(
      trimmed,
      pStart,
      pIndex,
      allSentences.length
    );

    let pWords = 0;
    for (const s of sentences) {
      allSentences.push(s);
      allWords.push(...s.words);
      pWords += s.wordCount;
    }

    paragraphs.push({
      index: pIndex,
      text: trimmed,
      startIndex: pStart,
      endIndex: pEnd,
      sentences,
      wordCount: pWords,
    });
  }

  const wordCount = allWords.length;
  const sentenceCount = allSentences.length;
  const avgSentenceLength =
    sentenceCount > 0 ? Number((wordCount / sentenceCount).toFixed(1)) : 0;

  const complexCount = allSentences.filter(
    (s) => s.complexity === 'complex' || s.complexity === 'compound-complex'
  ).length;
  const complexSentenceRatio =
    sentenceCount > 0 ? Number((complexCount / sentenceCount).toFixed(2)) : 0;

  const passiveCount = allSentences.filter((s) => s.hasPassiveVoice).length;
  const conditionalCount = allSentences.filter((s) => s.hasConditional).length;
  const relativeClauseCount = allSentences.filter((s) => s.hasRelativeClause).length;

  const pastYearMatches =
    rawText.match(/\b(?:in|between|from|by|until|during|since)\s+(?:18\d{2}|19\d{2}|20[0-2][0-5])\b/gi) ??
    [];
  const futureMarkers =
    rawText.match(/\b(?:by|in)\s+20(?:3\d|4\d|5\d)|\b(?:predicted|projected|expected|forecast)\s+to\b/gi) ??
    [];

  const alphaWords = allWords.filter((w) => !w.isNumber && /^[a-z]/i.test(w.lower));
  const unknownWords = alphaWords.filter((w) => !w.isValidEnglishWord);
  const unknownWordCount = unknownWords.length;
  const unknownWordRatio =
    alphaWords.length > 0 ? Number((unknownWordCount / alphaWords.length).toFixed(3)) : 0;

  return {
    rawText,
    paragraphs,
    sentences: allSentences,
    words: allWords,
    wordCount,
    paragraphCount: paragraphs.length,
    sentenceCount,
    avgSentenceLength,
    complexSentenceRatio,
    passiveCount,
    conditionalCount,
    relativeClauseCount,
    pastTimeMarkers: pastYearMatches.length,
    futureTimeMarkers: futureMarkers.length,
    unknownWordCount,
    unknownWordRatio,
  };
}
