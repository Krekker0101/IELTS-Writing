import type {
  AnnotationCategory,
  AnnotationPractice,
  IeltsFormat,
  TaskNumber,
} from '../../src/types/ielts.ts';
import {
  suggestSpellingCorrection,
  type AnalyzedToken,
  type NlpDocumentAnalysis,
} from './nlpEngine.ts';

export interface InternalFinding {
  id: string;
  startIndex: number;
  endIndex: number;
  originalPhrase: string;
  correction: string;
  category: AnnotationCategory;
  subRule: string;
  severity: 'error' | 'suggestion';
  confidence: 'high' | 'medium' | 'low';
  findingSource: 'rule' | 'model' | 'hybrid';
  explanation: string;
  whyIncorrect: string;
  ieltsImpact: string;
  improvementTip: string;
  alternatives: string[];
  learningTopic: string;
  sentenceIndex: number;
  practice?: AnnotationPractice;
}

const SPELLING_MAP: Record<string, string> = {
  enviroment: 'environment',
  enviromental: 'environmental',
  enviroments: 'environments',
  goverment: 'government',
  goverments: 'governments',
  occured: 'occurred',
  occuring: 'occurring',
  recieve: 'receive',
  recieved: 'received',
  seperate: 'separate',
  seperated: 'separated',
  definately: 'definitely',
  definitly: 'definitely',
  untill: 'until',
  accomodate: 'accommodate',
  accomodation: 'accommodation',
  priviledge: 'privilege',
  nowdays: 'nowadays',
  technolgy: 'technology',
  tecnology: 'technology',
  developement: 'development',
  wich: 'which',
  becuase: 'because',
  beacuse: 'because',
  thier: 'their',
  freind: 'friend',
  freinds: 'friends',
  neccessary: 'necessary',
  necesary: 'necessary',
  acheive: 'achieve',
  acheived: 'achieved',
  independant: 'independent',
  districrs: 'districts',
  districs: 'districts',
  percentge: 'percentage',
  significatly: 'significantly',
  dramaticly: 'dramatically',
  increse: 'increase',
  incresed: 'increased',
  decrese: 'decrease',
  decresed: 'decreased',
  populaton: 'population',
  educaton: 'education',
  traditonal: 'traditional',
  reasearch: 'research',
  reserch: 'research',
  consequense: 'consequence',
  consequenses: 'consequences',
  opnion: 'opinion',
  arguemnt: 'argument',
  arguement: 'argument',
  expence: 'expense',
  expences: 'expenses',
  diferent: 'different',
  diffrence: 'difference',
  similiar: 'similar',
  probabaly: 'probably',
  personaly: 'personally',
  benifit: 'benefit',
  benifits: 'benefits',
  comunication: 'communication',
  transportaton: 'transportation',
  poluttion: 'pollution',
  polution: 'pollution',
  knowlege: 'knowledge',
  sociaty: 'society',
  countires: 'countries',
  contries: 'countries',
  mangement: 'management',
  experiance: 'experience',
  succesful: 'successful',
  sucessful: 'successful',
  responsiblity: 'responsibility',
  alot: 'a lot',
  imporant: 'important',
  importent: 'important',
  importnt: 'important',
  importnce: 'importance',
  beutiful: 'beautiful',
  conveniant: 'convenient',
  comfertable: 'comfortable',
  comfortble: 'comfortable',
  efective: 'effective',
  efficent: 'efficient',
  improvment: 'improvement',
  bussiness: 'business',
  busines: 'business',
  tommorow: 'tomorrow',
  tomorow: 'tomorrow',
  calender: 'calendar',
  grammer: 'grammar',
  writen: 'written',
  writting: 'writing',
  begining: 'beginning',
  studing: 'studying',
  wellfare: 'welfare',
  maintainance: 'maintenance',
  pronounciation: 'pronunciation',
  recomend: 'recommend',
  existance: 'existence',
  occassion: 'occasion',
  embarass: 'embarrass',
  refered: 'referred',
  prefered: 'preferred',
  transfered: 'transferred',
  stoped: 'stopped',
  runing: 'running',
  geting: 'getting',
  swiming: 'swimming',
  shoping: 'shopping',
  puting: 'putting',
  siting: 'sitting',
  beter: 'better',
  wrose: 'worse',
  pepole: 'people',
  peopel: 'people',
  childern: 'children',
  studnets: 'students',
  studnet: 'student',
  univeristy: 'university',
  univercity: 'university',
  universty: 'university',
  colledge: 'college',
  compnay: 'company',
  compnies: 'companies',
  probelm: 'problem',
  problme: 'problem',
  soluton: 'solution',
  soloution: 'solution',
  exmaple: 'example',
  exampel: 'example',
  realy: 'really',
  actualy: 'actually',
  finaly: 'finally',
  generaly: 'generally',
  usualy: 'usually',
  especally: 'especially',
  especialy: 'especially',
  particulary: 'particularly',
  completly: 'completely',
  absolutly: 'absolutely',
  basicly: 'basically',
  basicaly: 'basically',
  intenet: 'internet',
  internat: 'internet',
  compter: 'computer',
  moblie: 'mobile',
  smartfone: 'smartphone',
  sustainble: 'sustainable',
  ecnomy: 'economy',
  economc: 'economic',
  finacial: 'financial',
  fianancial: 'financial',
  healty: 'healthy',
  dangerus: 'dangerous',
  serius: 'serious',
  diffcult: 'difficult',
  dificult: 'difficult',
  advatage: 'advantage',
  advantge: 'advantage',
  disadvatage: 'disadvantage',
  disatvantage: 'disadvantage',
  colaboration: 'collaboration',
  inovation: 'innovation',
  remtely: 'remotely',
  distracton: 'distraction',
  fastly: 'fast',
  peoples: 'people',
  childrens: 'children',
  womens: 'women',
  mens: 'men',
  everyones: "everyone's",
  datas: 'data',
};

const UNCOUNTABLE_PLURALS: Record<string, string> = {
  informations: 'information',
  advices: 'advice',
  equipments: 'equipment',
  researches: 'research',
  knowledges: 'knowledge',
  evidences: 'evidence',
  traffics: 'traffic',
  furnitures: 'furniture',
  pollutions: 'pollution',
  transports: 'transport',
  stuffs: 'stuff',
  homeworks: 'homework',
  houseworks: 'housework',
  progresses: 'progress',
  luggages: 'luggage',
  baggages: 'baggage',
  accommodations: 'accommodation',
  softwares: 'software',
  hardwares: 'hardware',
  feedbacks: 'feedback',
  moneys: 'money',
  weathers: 'weather',
  rubbishes: 'rubbish',
  garbages: 'garbage',
  chaoses: 'chaos',
};

const STRICT_UNCOUNTABLES = new Set([
  'information', 'advice', 'equipment', 'research', 'knowledge', 'evidence',
  'traffic', 'furniture', 'pollution', 'transport', 'transportation', 'stuff',
  'homework', 'housework', 'progress', 'luggage', 'baggage', 'accommodation',
  'software', 'hardware', 'feedback', 'money', 'weather', 'rubbish', 'garbage',
  'chaos', 'luck', 'fun', 'electricity', 'unemployment', 'employment', 'health',
  'education', 'poverty', 'violence', 'water', 'air', 'food', 'energy', 'time',
]);

const SINGULAR_ENDING_IN_S = new Set([
  'news', 'economics', 'mathematics', 'physics', 'politics', 'ethics', 'electronics',
  'athletics', 'genetics', 'diabetes', 'measles', 'series', 'species', 'means',
  'analysis', 'basis', 'crisis', 'emphasis', 'thesis', 'hypothesis', 'process',
  'progress', 'success', 'access', 'business', 'stress', 'loss', 'class', 'glass',
  'mass', 'pass', 'focus', 'status', 'virus', 'bonus', 'campus', 'surplus',
  'census', 'bias', 'chaos', 'gas', 'this', 'thus', 'yes', 'us', 'as', 'is', 'was',
  'has', 'does', 'always', 'sometimes', 'perhaps', 'less', 'across', 'whereas',
  'unless', 'besides', 'regardless', 'nowadays',
]);

const SINGULAR_HEAD_OF_PHRASES = new Set([
  'number', 'percentage', 'proportion', 'share', 'rate', 'amount', 'quantity',
  'group', 'pair', 'set', 'series', 'list', 'range', 'lack', 'quality', 'level',
  'cost', 'price', 'use', 'usage', 'impact', 'effect', 'problem', 'issue', 'cause',
  'result', 'one', 'each', 'type', 'kind', 'sort', 'form', 'way', 'method', 'system',
  'risk', 'probability', 'growth', 'rise', 'decline', 'drop', 'fall', 'increase',
  'decrease', 'share', 'majority', 'minority', 'total', 'average', 'sum', 'half',
  'third', 'quarter', 'fraction', 'rest',
]);

const IRREGULAR_PLURALS = new Set(['people', 'children', 'men', 'women', 'feet', 'teeth', 'mice']);

// Unambiguous base verbs that CANNOT grammatically act as predicate adjective/noun after am/is/are/was/were
const BASE_VERBS_INVALID_AFTER_BE = new Set([
  'agree', 'disagree', 'believe', 'think', 'know', 'prefer', 'depend', 'consist',
  'belong', 'happen', 'occur', 'appear', 'seem', 'become', 'exist', 'suffer',
  'rise', 'fall', 'grow', 'increase', 'decrease', 'decline', 'drop', 'improve',
  'reduce', 'create', 'make', 'take', 'give', 'get', 'go', 'come', 'live', 'rely',
  'include', 'illustrate', 'represent', 'expand', 'shrink', 'fluctuate', 'require',
  'allow', 'enable', 'provide', 'affect', 'spend', 'save', 'waste', 'learn',
  'teach', 'speak', 'write', 'read', 'drive', 'walk', 'run', 'pay', 'earn',
  'build', 'destroy', 'protect', 'pollute', 'attract', 'retain', 'foster', 'mitigate',
  'exacerbate', 'alleviate', 'demonstrate', 'indicate', 'contain', 'involve', 'enjoy',
  'avoid', 'suggest', 'recommend', 'explain', 'discuss', 'mention', 'emphasize',
  'emphasise', 'understand', 'solve', 'address', 'decide', 'manage', 'fail', 'tend',
]);

// Unambiguous action verbs (not commonly countable singular nouns) for preposition+base verb & SVA checks
const PURE_BASE_VERBS = new Set([
  'improve', 'develop', 'create', 'reduce', 'protect', 'prevent', 'achieve', 'avoid',
  'maintain', 'ensure', 'encourage', 'promote', 'build', 'learn', 'teach', 'make',
  'take', 'give', 'get', 'go', 'come', 'become', 'explain', 'discuss', 'understand',
  'write', 'read', 'speak', 'spend', 'save', 'waste', 'attract', 'retain', 'foster',
  'mitigate', 'exacerbate', 'alleviate', 'provide', 'enable', 'allow', 'require',
  'depend', 'rely', 'belong', 'happen', 'occur', 'appear', 'seem', 'exist', 'suffer',
  'agree', 'disagree', 'believe', 'think', 'know', 'prefer', 'decide', 'manage',
  'illustrate', 'demonstrate', 'indicate', 'represent', 'fluctuate', 'expand',
  'shrink', 'destroy', 'pollute', 'solve', 'enjoy', 'consider', 'involve', 'contain',
  'try', 'listen', 'connect', 'damage', 'harm', 'answer', 'forget', 'remember',
]);

const PRESENT_BASE_VERBS_SVA = new Set([
  ...PURE_BASE_VERBS,
  'show', 'cause', 'lead', 'need', 'want', 'help', 'work', 'live', 'feel', 'look',
  'stay', 'offer', 'bring', 'produce', 'support', 'suggest', 'mean', 'include',
  'affect', 'use', 'play', 'rise', 'fall', 'grow', 'increase', 'decrease', 'decline',
  'drop', 'remain', 'cost', 'continue', 'require', 'give', 'take', 'make', 'have',
  'talk', 'check', 'share', 'meet', 'balance', 'control', 'study',
]);

const INTERVENING_SVA_ADVERBS = new Set([
  'also', 'often', 'usually', 'always', 'never', 'sometimes', 'frequently',
  'rarely', 'seldom', 'clearly', 'still', 'already', 'just', 'only', 'really',
  'actually', 'seriously', 'strongly', 'greatly', 'directly', 'negatively', 'positively',
]);

// Irregular past-tense forms that are NOT valid past participles after have/has/had
const PAST_TENSE_NOT_PARTICIPLE: Record<string, string> = {
  went: 'gone',
  saw: 'seen',
  did: 'done',
  took: 'taken',
  gave: 'given',
  wrote: 'written',
  spoke: 'spoken',
  broke: 'broken',
  chose: 'chosen',
  drove: 'driven',
  fell: 'fallen',
  rose: 'risen',
  grew: 'grown',
  flew: 'flown',
  forgot: 'forgotten',
  began: 'begun',
  drank: 'drunk',
  ate: 'eaten',
  stole: 'stolen',
  knew: 'known',
  showed: 'shown',
  wore: 'worn',
  swam: 'swum',
  threw: 'thrown',
  show: 'shown',
  go: 'gone',
  take: 'taken',
  give: 'given',
  see: 'seen',
  write: 'written',
  speak: 'spoken',
  begin: 'begun',
  break: 'broken',
  choose: 'chosen',
  grow: 'grown',
  fall: 'fallen',
  rise: 'risen',
};

const POSSESSIVE_NOUNS_AFTER_THEY = new Set([
  'family', 'families', 'friends', 'parents', 'children', 'kids', 'home', 'homes',
  'house', 'houses', 'job', 'jobs', 'work', 'task', 'tasks', 'duty', 'duties',
  'life', 'lives', 'country', 'countries', 'city', 'cities', 'future', 'health',
  'money', 'time', 'salary', 'salaries', 'income', 'skill', 'skills', 'ability',
  'abilities', 'education', 'studies', 'career', 'careers', 'daily', 'personal',
  'local', 'goals', 'habits', 'opinions', 'ideas', 'problems', 'needs',
]);

const SINGULAR_COUNTABLE_LIST_FOR_QUANTIFIERS = new Set([
  'company', 'worker', 'employee', 'employer', 'student', 'teacher', 'person',
  'problem', 'issue', 'reason', 'factor', 'advantage', 'disadvantage', 'benefit',
  'drawback', 'challenge', 'solution', 'example', 'city', 'country', 'district',
  'region', 'area', 'school', 'university', 'hospital', 'house', 'building',
  'car', 'bus', 'train', 'vehicle', 'hour', 'day', 'week', 'month', 'year',
  'skill', 'job', 'task', 'mistake', 'error', 'idea', 'opinion', 'option',
  'policy', 'measure', 'program', 'programme', 'service', 'system', 'way',
  'method', 'tool', 'device', 'family', 'resident', 'citizen', 'commuter',
  'customer', 'user', 'opportunity', 'effect', 'impact', 'change', 'trend',
]);

interface RegexRule {
  regex: RegExp;
  category: AnnotationCategory;
  subRule: string;
  severity: 'error' | 'suggestion';
  confidence: 'high' | 'medium' | 'low';
  findingSource: 'rule' | 'model' | 'hybrid';
  fix: (match: RegExpExecArray) => string;
  explainRu: (orig: string, corr: string, m: RegExpExecArray) => string;
  explainEn: (orig: string, corr: string, m: RegExpExecArray) => string;
  whyRu: string;
  whyEn: string;
  impactRu: string;
  impactEn: string;
  tipRu: string;
  tipEn: string;
  topic: string;
  alternatives?: (corr: string) => string[];
  practice?: AnnotationPractice;
  skipWhen?: (text: string, match: RegExpExecArray, format: IeltsFormat, taskNumber: TaskNumber) => boolean;
}

const RULES: RegexRule[] = [
  // Double modal: can able to / will able to
  {
    regex: /\b(can|could|will|would|may|might|must|should)\s+(?:not\s+)?able\s+to\b/gi,
    category: 'Grammar',
    subRule: 'Double Modal Construction (can able to)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => {
      const mod = m[1].toLowerCase();
      if (mod === 'can') return m[0].toLowerCase().includes('not') ? 'cannot' : 'can';
      if (mod === 'could') return m[0].toLowerCase().includes('not') ? 'could not' : 'could';
      return m[0].replace(/\bable\s+to\b/i, 'be able to');
    },
    explainRu: (o, c) => `Двойная модальная конструкция «${o}» ошибочна; используйте «${c}» (или «will be able to»).`,
    explainEn: (o, c) => `Cannot combine a modal verb directly with "able to" ("${o}"). Use "${c}".`,
    whyRu: 'Модальный глагол (can/will/must) нельзя сочетать с "able to" без глагола "be".',
    whyEn: 'Modal verbs cannot pair directly with "able to" without "be".',
    impactRu: 'Грубая ошибка глагольной группы, ограничивающая Grammar до Band 5.0–5.5.',
    impactEn: 'Verb-phrase breakdown capping Grammatical Range and Accuracy at Band 5.0–5.5.',
    tipRu: 'Пишите просто "people can save time" или "will be able to save time".',
    tipEn: 'Use "can + verb" or "will/should be able to + verb".',
    topic: 'Modal Verbs & Verb Phrases',
  },
  // Modal + to + infinitive (should to support, must to do)
  {
    regex: /\b(can|could|will|would|shall|should|may|might|must)\s+(?:also\s+|always\s+|not\s+)?to\s+([a-z]{2,})\b/gi,
    category: 'Grammar',
    subRule: 'Modal Verb + Bare Infinitive (no "to")',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => m[0].replace(/\s+to\s+/i, ' '),
    explainRu: (o, c) => `После модального глагола частица «to» не ставится: «${c}» вместо «${o}».`,
    explainEn: (o, c) => `Modal verbs take a bare infinitive without "to": use "${c}".`,
    whyRu: 'Лишняя частица "to" после модального глагола.',
    whyEn: 'Unnecessary "to" after a modal auxiliary.',
    impactRu: 'Базовая ошибка глагольного управления в Grammatical Range and Accuracy.',
    impactEn: 'Basic verb-pattern error restricting Grammatical Range and Accuracy.',
    tipRu: 'После can, could, should, must, will, would, may, might ставьте глагол без "to".',
    tipEn: 'Never place "to" between a modal verb and the main verb.',
    topic: 'Modal Verbs & Infinitives',
  },
  // Double conjunctions: Although ..., but ... / Because ..., so ...
  {
    regex: /\b(although|though|even\s+though)\b[^.!?;]{4,110},\s*(but)\b/gi,
    category: 'Grammar',
    subRule: 'Double Conjunction (Although ... but)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => m[0].replace(/,\s*but\b/i, ','),
    explainRu: () => 'В английском предложении нельзя одновременно использовать «Although/Though» и «but» — оставьте только один союз.',
    explainEn: () => 'Do not pair "Although/Even though" with "but" in the same sentence; remove "but".',
    whyRu: 'Двойной уступительный союз (калька с русского «хотя..., но...»).',
    whyEn: 'Redundant coordinator "but" inside an "although" complex sentence.',
    impactRu: 'Типичная ошибка построения сложных предложений, удерживающая Grammar на Band 5.5–6.0.',
    impactEn: 'Shows incomplete control of complex subordination.',
    tipRu: 'Выберите одну модель: "Although X is true, Y happens" либо "X is true, but Y happens".',
    tipEn: 'Use either "Although X, Y" or "X, but Y" — never both.',
    topic: 'Complex Sentence Subordination',
  },
  {
    regex: /\b(because)\b[^.!?;]{4,100},\s*(so)\b/gi,
    category: 'Grammar',
    subRule: 'Double Conjunction (Because ... so)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => m[0].replace(/,\s*so\b/i, ','),
    explainRu: () => 'Союзы «Because» и «so» не используются в одном предложении вместе — удалите «so».',
    explainEn: () => 'Do not combine "Because" and "so" in one sentence; delete "so".',
    whyRu: 'Двойной причинно-следственный союз ("потому что..., поэтому...").',
    whyEn: 'Redundant pairing of subordinator "because" and coordinator "so".',
    impactRu: 'Снижает Grammatical Range and Accuracy при построении сложных придаточных.',
    impactEn: 'Reduces accuracy in complex cause-and-effect sentences.',
    tipRu: 'Используйте либо "Because X, Y", либо "X, so Y".',
    tipEn: 'Choose either "Because X, Y" or "X, so Y".',
    topic: 'Complex Sentence Subordination',
  },
  // One of the + singular noun
  {
    regex: /\bone\s+of\s+the\s+(?:most\s+)?(?:[a-z]+\s+)?(reason|problem|issue|factor|advantage|disadvantage|benefit|drawback|challenge|solution|example|way|method|cause|effect|country|city|company|industry|factor|aspect|feature)\b(?!\s+(?:why|for|of|that|is|was)\b\s+[a-z]+s)/gi,
    category: 'Grammar',
    subRule: 'One of the + Plural Noun',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => `${m[0].slice(0, m[0].length - m[1].length)}${pluralizeSimple(m[1])}`,
    explainRu: (o, c) => `После «one of the ...» существительное всегда стоит во множественном числе: «${c}» вместо «${o}».`,
    explainEn: (o, c) => `"One of the" must be followed by a plural noun: "${c}" instead of "${o}".`,
    whyRu: 'После конструкции выбора "one of the" использовано единственное число.',
    whyEn: 'Singular noun used after "one of the".',
    impactRu: 'Частая ошибка числа существительных, снижающая оценку Grammar.',
    impactEn: 'Frequent noun-number slip in Grammatical Range and Accuracy.',
    tipRu: 'Запомните шаблон: "one of the main reasons / biggest problems / key advantages".',
    tipEn: 'Always pluralize the noun after "one of the + superlative/adjective".',
    topic: 'Noun Number & Determiners',
  },
  // Gerund-only verbs followed by "to + verb"
  {
    regex: /\b(suggest|suggests|suggested|recommend|recommends|recommended|avoid|avoids|avoided|enjoy|enjoys|enjoyed|admit|admits|admitted|deny|denies|denied|dislike|dislikes|disliked|postpone|postpones|postponed|risk|risks|risked|keep|keeps|kept|finish|finished)\s+to\s+([a-z]{2,})\b/gi,
    category: 'Grammar',
    subRule: 'Verb + Gerund (-ing) Pattern',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => `${m[1]} ${toGerund(m[2])}`,
    explainRu: (_o, c, m) => `Глагол «${m[1]}» требует герундий (-ing), а не инфинитив с «to»: «${c}».`,
    explainEn: (_o, c, m) => `"${m[1]}" takes a gerund (-ing) rather than "to + infinitive": "${c}".`,
    whyRu: 'Нарушена модель глагольного управления (gerund vs infinitive).',
    whyEn: 'Incorrect infinitive complement after a gerund-taking verb.',
    impactRu: 'Ошибка глагольного управления (Band 5.5–6.0).',
    impactEn: 'Verb-pattern error affecting Grammatical Range and Accuracy.',
    tipRu: 'После avoid, enjoy, suggest, recommend, risk, keep используйте форму на -ing (или suggest that + подлежащее).',
    tipEn: 'Pair avoid/enjoy/suggest/recommend with -ing.',
    topic: 'Gerunds & Infinitives',
    skipWhen: (_t, m) => ['keep', 'keeps', 'kept'].includes(m[1].toLowerCase()) && ['up', 'in', 'on', 'it', 'the', 'this', 'that'].includes(m[2].toLowerCase()),
  },
  // Preposition + bare verb (for improve, for rent, instead of waste, without study)
  {
    regex: /\b(for|without|instead\s+of|besides|before|after)\s+([a-z]{3,})\s+(the|a|an|this|that|their|his|her|our|your|its|worker|workers|employee|employees|student|students|people|money|time|office|school|education|health|environment|society|city|cities|traffic|pollution|happiness|productivity|efficiency|quality|more|many|much|new|large|big|local|public|modern)\b/gi,
    category: 'Grammar',
    subRule: 'Preposition + Gerund (-ing) Required',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => `${m[1]} ${toGerund(m[2])} ${m[3]}`,
    explainRu: (_o, c, m) => `После предлога «${m[1]}» глагол ставится в форму герундия (-ing) (или используйте «to + глагол» для цели): «${c}».`,
    explainEn: (_o, c, m) => `After preposition "${m[1]}", a verb must take the -ing gerund form (or "to ${m[2]}" for purpose): "${c}".`,
    whyRu: 'После предлога употреблена начальная форма глагола вместо герундия (-ing).',
    whyEn: 'Base verb used directly after a preposition instead of a gerund.',
    impactRu: 'Типичная ошибка структуры цели/предлога, снижающая Grammar до Band 5.0–5.5.',
    impactEn: 'Frequent learner error lowering Grammatical Range and Accuracy.',
    tipRu: 'Для выражения цели пишите "to improve / in order to improve", а после "for / without / instead of" — глагол с "-ing".',
    tipEn: 'Use "to + verb" for purpose, or "for/without/instead of + verb-ing".',
    topic: 'Gerunds After Prepositions',
    skipWhen: (_t, m) => !PURE_BASE_VERBS.has(m[2].toLowerCase()) && !['rent', 'buy', 'sell', 'use', 'fix', 'help', 'save'].includes(m[2].toLowerCase()),
  },
  // spend/waste time to verb / bare verb -> verb-ing
  {
    regex: /\b(spend|spends|spent|waste|wastes|wasted)\s+(?:a\s+lot\s+of\s+|too\s+much\s+|so\s+much\s+|much\s+|more\s+|less\s+|enough\s+)?(time|money|hours|years|days)\s+(?:to\s+)?(look|watch|play|scroll|check|read|study|work|talk|chat|browse|use|wait|search|surf)\b/gi,
    category: 'Grammar',
    subRule: 'Spend/Waste Time + -ing',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => m[0].replace(new RegExp(`\\b(?:to\\s+)?${m[3]}$`, 'i'), toGerund(m[3])),
    explainRu: (o, c) => `Конструкция «spend/waste time» сочетается с герундием (-ing), а не с инфинитивом или начальной формой: «${c}».`,
    explainEn: (o, c) => `Use "spend/waste time + -ing" instead of "${o}": "${c}".`,
    whyRu: 'Неверная форма глагола после spend/waste time.',
    whyEn: '"Spend/waste + time/money" requires an -ing form.',
    impactRu: 'Ошибка глагольного шаблона.',
    impactEn: 'Verb complementation slip.',
    tipRu: 'Пишите "spend too much time looking at a screen / wasting time scrolling".',
    tipEn: 'Always follow "spend/waste time/money" with verb-ing.',
    topic: 'Verb Complementation Patterns',
  },
  // tired to + verb -> tired of + verb-ing
  {
    regex: /\b(tired|afraid|capable|proud|fond|guilty)\s+to\s+([a-z]{2,})\b/gi,
    category: 'Grammar',
    subRule: 'Adjective + Preposition + Gerund',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => {
      const prep = m[1].toLowerCase() === 'guilty' || m[1].toLowerCase() === 'capable' || m[1].toLowerCase() === 'proud' || m[1].toLowerCase() === 'fond' || m[1].toLowerCase() === 'tired' || m[1].toLowerCase() === 'afraid' ? 'of' : 'of';
      return `${m[1]} ${prep} ${toGerund(m[2])}`;
    },
    explainRu: (_o, c, m) => `Прилагательное «${m[1]}» управляет предлогом «of» и герундием (-ing): «${c}».`,
    explainEn: (_o, c, m) => `"${m[1]}" collocates with "of + -ing", not "to + verb": "${c}".`,
    whyRu: 'Неверное предложное управление прилагательного.',
    whyEn: 'Incorrect adjective-preposition-gerund pattern.',
    impactRu: 'Снижает точность грамматики и коллокаций.',
    impactEn: 'Reduces grammatical and collocational accuracy.',
    tipRu: 'Запоминайте: tired of looking, capable of solving.',
    tipEn: 'Use "tired of / capable of + -ing".',
    topic: 'Adjective-Preposition Patterns',
    skipWhen: (_t, m) => m[1].toLowerCase() === 'afraid' && ['say', 'tell', 'admit'].includes(m[2].toLowerCase()),
  },
  // Pronoun "they" misused as possessive determiner "their"
  {
    regex: /\bthey\s+(family|families|friends|parents|children|kids|home|homes|house|houses|job|jobs|work|tasks|duties|lives|life|country|countries|city|cities|future|health|money|time|salary|salaries|income|skills|abilities|education|studies|career|careers|daily|personal|local|goals|habits|opinions|ideas|problems|needs)\b/gi,
    category: 'Grammar',
    subRule: 'Pronoun vs Possessive Determiner (they vs their)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => `their ${m[1]}`,
    explainRu: (o, c) => `Перед существительным нужно притяжательное местоимение «their», а не «they»: «${c}».`,
    explainEn: (o, c) => `Use the possessive determiner "their" before a noun instead of subject pronoun "they": "${c}".`,
    whyRu: 'Личное местоимение "they" употреблено вместо притяжательного "their".',
    whyEn: 'Subject pronoun "they" used in place of possessive "their".',
    impactRu: 'Грубая базовая ошибка местоимений (Band 4.5–5.5).',
    impactEn: 'Elementary pronoun error limiting Grammatical Accuracy to Band 5.0.',
    tipRu: 'Всегда проверяйте: "кто?" = they (they work), "чей?" = their (their family, their tasks).',
    tipEn: 'Use "their" whenever modifying a noun.',
    topic: 'Pronouns & Possessives',
  },
  // Missing determiner in fixed/common singular countable contexts
  {
    regex: /\b(in|around|across)\s+(modern\s+world|whole\s+world|real\s+world|digital\s+world|same\s+time)\b/gi,
    category: 'Grammar',
    subRule: 'Missing Definite Article (the)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => `${m[1]} the ${m[2]}`,
    explainRu: (_o, c, m) => `Перед выражением «${m[2]}» обязателен определённый артикль «the»: «${c}».`,
    explainEn: (o, c) => `Include the definite article "the": "${c}" instead of "${o}".`,
    whyRu: 'Пропущен определённый артикль "the" в устойчивой именной группе.',
    whyEn: 'Missing required definite article "the".',
    impactRu: 'Ошибки с артиклями прямо снижают Grammatical Range and Accuracy.',
    impactEn: 'Article omission reduces Grammatical Accuracy.',
    tipRu: 'Пишите "in the modern world", "around the world", "at the same time".',
    tipEn: 'Always include "the" in phrases like "in the modern world".',
    topic: 'Articles (a / an / the)',
  },
  {
    regex: /\b(is|was|becomes?|represents?|remains?)\s+(big|huge|major|serious|significant|important|good|bad|great|new|main|key|common|growing|pressing|global|popular)\s+(problem|issue|challenge|advantage|disadvantage|benefit|drawback|factor|reason|cause|effect|solution|example|way|trend|feature|change|part|role|threat|risk|opportunity|concern|mistake|thing)\b/gi,
    category: 'Grammar',
    subRule: 'Missing Indefinite Article (a/an) Before Singular Countable',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => `${m[1]} ${indefiniteFor(m[2])} ${m[2]} ${m[3]}`,
    explainRu: (o, c) => `Исчисляемое существительное в единственном числе требует артикля: «${c}» вместо «${o}».`,
    explainEn: (_o, c, m) => `Singular countable noun "${m[3]}" requires an article: "${c}".`,
    whyRu: 'Пропущен неопределённый артикль перед исчисляемым существительным в ед. числе.',
    whyEn: 'Missing indefinite article before a singular countable noun phrase.',
    impactRu: 'Систематический пропуск артиклей не позволяет подняться выше Band 5.5–6.0.',
    impactEn: 'Recurring article omissions keep Grammar in Band 5.5–6.0.',
    tipRu: 'Перед связкой [прилагательное + исчисляемое сущ. в ед. ч.] проверяйте артикль a/an ("is a major issue").',
    tipEn: 'Check every singular countable noun phrase for a/an/the.',
    topic: 'Articles (a / an / the)',
  },
  {
    regex: /\b(have|has|had|play|plays|played|make|makes|made|take|takes|taken|cause|causes|caused|create|creates|created|bring|brings|brought|produce|produces|produced)\s+(big|huge|major|significant|profound|important|positive|negative|great|crucial|vital|key|technical|serious)\s+(impact|influence|effect|role|part|benefit|advantage|disadvantage|issue|problem|decision|effort|mistake|step|difference|contribution|change)\b/gi,
    category: 'Grammar',
    subRule: 'Missing Indefinite Article (a/an) in Verb-Object Phrase',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => `${m[1]} ${indefiniteFor(m[2])} ${m[2]} ${m[3]}`,
    explainRu: (_o, c) => `В устойчивом сочетании с исчисляемым существительным необходим артикль: «${c}».`,
    explainEn: (_o, c, m) => `Include "a/an" before the singular countable noun "${m[3]}": "${c}".`,
    whyRu: 'Отсутствует артикль a/an перед исчисляемым существительным.',
    whyEn: 'Missing article in verb + adjective + singular countable noun.',
    impactRu: 'Сигнализирует о нестабильном контроле артиклей.',
    impactEn: 'Indicates inconsistent article control.',
    tipRu: 'Учите коллокации с артиклем: "have a significant impact", "cause a negative effect", "play an important role".',
    tipEn: 'Memorize collocations with their articles ("cause a negative effect").',
    topic: 'Articles (a / an / the)',
  },
  // "other" used as plural subject pronoun ("while other believes")
  {
    regex: /\b(while|whereas|and|but)\s+other\s+(believes?|thinks?|argues?|claims?|says?|feels?|prefers?|uses?|works?|wants?|needs?)\b/gi,
    category: 'Grammar',
    subRule: 'Pronoun Number & SVA (other vs others)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => `${m[1]} others ${stripThirdPersonS(m[2])}`,
    explainRu: (o, c) => `В значении «другие люди» без существительного используется местоимение «others» с глаголом множественного числа: «${c}» вместо «${o}».`,
    explainEn: (o, c) => `Use plural pronoun "others" with a plural verb instead of "${o}": "${c}".`,
    whyRu: 'Слова «other» в ед. числе без существительного недостаточно; нужно «others» + глагол без -s.',
    whyEn: 'Pronoun "other" should be pluralized to "others" with plural verb agreement.',
    impactRu: 'Базовая ошибка согласования местоимений и глаголов.',
    impactEn: 'Pronoun number and SVA error.',
    tipRu: 'Пишите "while others believe", а "other" используйте только перед существительным ("other people believe").',
    tipEn: 'Write "others believe" (pronoun) or "other people believe" (determiner + noun).',
    topic: 'Pronouns & Subject-Verb Agreement',
  },
  // Articles a / an mismatch
  {
    regex: /\ba\s+(hour|honest|honour|honor|heir|urban|increase|apple|issue|example|important|overall|individual|older|economy|economic|effect|advantage|argument|alternative|article|area|adult|office|employer|employee|organization|organisation|opportunity)\b/gi,
    category: 'Grammar',
    subRule: 'Indefinite Article (a vs an)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => `an ${m[1]}`,
    explainRu: (o, c) => `Перед словом с гласного звука используется артикль «an» («${c}»).`,
    explainEn: (o, c) => `Use "an" before words beginning with a vowel sound: "${c}" instead of "${o}".`,
    whyRu: 'Неверно выбран неопределённый артикль перед гласным звуком.',
    whyEn: 'Wrong indefinite article before a vowel sound.',
    impactRu: 'Заметная базовая ошибка в работе с артиклями.',
    impactEn: 'Noticeable basic article error under Grammatical Range and Accuracy.',
    tipRu: 'Ориентируйтесь на первый звук слова (an hour, an urban area, но a university).',
    tipEn: 'Choose "a" or "an" by initial sound, not spelling.',
    topic: 'Articles (a / an / the)',
  },
  {
    regex: /\ban\s+(university|european|unique|uniform|unit|user|useful|usual|one-way|year|city|country|problem|big|new|major)\b/gi,
    category: 'Grammar',
    subRule: 'Indefinite Article (an vs a)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => `a ${m[1]}`,
    explainRu: (o, c) => `Слово начинается с согласного звука (/j/ или согласного), поэтому нужен артикль «a» («${c}»).`,
    explainEn: (o, c) => `Use "a" before a consonant sound (including /j/ in "university/European"): "${c}".`,
    whyRu: 'Артикль "an" ошибочно поставлен перед согласным звуком.',
    whyEn: 'Indefinite article "an" placed before a consonant sound.',
    impactRu: 'Снижает точность использования артиклей.',
    impactEn: 'Affects article accuracy.',
    tipRu: 'Перед "university", "European", "unique" звучит [ju:], поэтому ставится "a".',
    tipEn: 'Words starting with a /ju:/ sound take "a", not "an".',
    topic: 'Articles (a / an / the)',
  },
  // Quantifiers: many/several/few + uncountable
  {
    regex: /\b(many|several|few|a\s+few|numerous)\s+(time|money|information|advice|research|knowledge|evidence|traffic|pollution|furniture|equipment|homework|progress|accommodation|software|electricity|energy|water|news|help|health|education|unemployment)\b/gi,
    category: 'Grammar',
    subRule: 'Quantifier with Uncountable Noun (many vs much)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => {
      const q = m[1].toLowerCase();
      const repl = q === 'many' ? 'much' : q === 'few' ? 'little' : q === 'a few' ? 'a little' : 'considerable';
      return `${repl} ${m[2]}`;
    },
    explainRu: (_o, c, m) => `С неисчисляемым существительным «${m[2]}» нельзя употреблять «${m[1]}»; используйте «${c}» (или «a lot of / considerable»).`,
    explainEn: (_o, c, m) => `"${m[2]}" is uncountable and cannot follow "${m[1]}": use "${c}" or "a great deal of ${m[2]}".`,
    whyRu: 'Квантификатор исчисляемых существительных поставлен перед неисчисляемым.',
    whyEn: 'Countable quantifier paired with an uncountable noun.',
    impactRu: 'Базовая ошибка исчисляемости, ограничивающая Grammar & Lexis.',
    impactEn: 'Countability error limiting Grammar and Lexical Resource.',
    tipRu: 'Используйте "much / a great deal of / little" с time, money, traffic, pollution, information.',
    tipEn: 'Use "much / little / a great deal of" with uncountable nouns.',
    topic: 'Quantifiers & Countability',
  },
  // a/an + uncountable
  {
    regex: /\b(a|an)\s+(information|advice|research|knowledge|evidence|traffic|pollution|furniture|equipment|homework|progress|accommodation|software|news|luck|chaos|rubbish|garbage)\b(?!\s+(?:of|campaign|project|centre|center|system|department|team|program|programme|study|initiative|policy|level|rate|crisis|problem|issue|source|tool|gap|report)\b)/gi,
    category: 'Grammar',
    subRule: 'Indefinite Article Before Uncountable Noun',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => m[2],
    explainRu: (o, c) => `Существительное «${c}» неисчисляемое и не употребляется с артиклем «a/an».`,
    explainEn: (o, c) => `"${c}" is uncountable and cannot take "a/an" directly.`,
    whyRu: 'Неопределённый артикль перед неисчисляемым существительным.',
    whyEn: 'Indefinite article "a/an" used with an uncountable noun.',
    impactRu: 'Частая ошибка исчисляемости в IELTS Writing.',
    impactEn: 'Common countability mistake in IELTS Writing.',
    tipRu: 'Для ед. ч. используйте "a piece of advice/information" или "a study" вместо "a research".',
    tipEn: 'Drop "a/an" or use "a piece of" before uncountable nouns.',
    topic: 'Uncountable Nouns',
  },
  // Quantifiers: less vs fewer
  {
    regex: /\bless\s+(people|students|cars|vehicles|houses|jobs|opportunities|workers|employees|books|hours|cities|countries|companies|problems|errors|mistakes)\b/gi,
    category: 'Grammar',
    subRule: 'Quantifiers (fewer vs less)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => `fewer ${m[1]}`,
    explainRu: (o, c) => `С исчисляемыми существительными во множественном числе используется «fewer»: «${c}».`,
    explainEn: (o, c) => `With plural countable nouns in IELTS writing, use "fewer" instead of "less": "${c}".`,
    whyRu: '"Less" используется с неисчисляемыми существительными, а не с множественным числом.',
    whyEn: '"Less" modifies uncountable nouns; countable plurals require "fewer".',
    impactRu: 'Часто проверяемая экзаменаторами грамматическая ошибка.',
    impactEn: 'Frequently noted accuracy issue by IELTS examiners.',
    tipRu: 'Запоминайте пару: fewer + plural countable (fewer cars), less + uncountable (less traffic).',
    tipEn: 'Pair "fewer" with countable plurals and "less" with uncountables.',
    topic: 'Quantifiers & Countability',
  },
  // Double comparative / superlative (including "more high/easy/cheap/fast")
  {
    regex: /\b(more|most)\s+(better|worse|bigger|smaller|higher|lower|easier|harder|faster|slower|cheaper|larger|greater|more|less|high|low|big|small|good|bad|fast|slow|easy|hard|cheap|large|great|strong|weak|hot|cold|long|short|old|young|early|late|near|far|rich|poor|clear|safe|wide|deep|heavy|light)\b/gi,
    category: 'Grammar',
    subRule: 'Comparative / Superlative Morphology',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => {
      const mod = m[1].toLowerCase();
      const adj = m[2].toLowerCase();
      const irreg: Record<string, [string, string]> = {
        good: ['better', 'best'],
        bad: ['worse', 'worst'],
        far: ['further', 'furthest'],
        big: ['bigger', 'biggest'],
        hot: ['hotter', 'hottest'],
        easy: ['easier', 'easiest'],
        early: ['earlier', 'earliest'],
        heavy: ['heavier', 'heaviest'],
        large: ['larger', 'largest'],
        safe: ['safer', 'safest'],
        wide: ['wider', 'widest'],
        late: ['later', 'latest'],
      };
      if (['better', 'worse', 'bigger', 'smaller', 'higher', 'lower', 'easier', 'harder', 'faster', 'slower', 'cheaper', 'larger', 'greater', 'more', 'less'].includes(adj)) {
        return m[2];
      }
      if (irreg[adj]) return mod === 'more' ? irreg[adj][0] : irreg[adj][1];
      return mod === 'more' ? `${adj}er` : `${adj}est`;
    },
    explainRu: (o, c) => `Некорректная форма степени сравнения «${o}»; правильный вариант — «${c}».`,
    explainEn: (o, c) => `Incorrect comparative/superlative form "${o}"; use "${c}".`,
    whyRu: 'С короткими/неправильными прилагательными суффикс -er/-est используется вместо "more/most" (и не удваивается).',
    whyEn: 'Single-syllable or irregular adjectives form comparatives with -er/irregular forms, not "more + adj" or double forms.',
    impactRu: 'Грубая ошибка морфологии прилагательных и наречий.',
    impactEn: 'Noticeable morphological error in Grammatical Range and Accuracy.',
    tipRu: 'Пишите "higher, easier, cheaper, better", а для усиления добавляйте "much / significantly".',
    tipEn: 'Use "higher / better / easier", intensified with "far / significantly" if needed.',
    topic: 'Comparatives & Superlatives',
    skipWhen: (_t, m) => m[1].toLowerCase() === 'more' && ['good', 'bad', 'high', 'low', 'far', 'clear'].includes(m[2].toLowerCase()) && /\bthan\b/i.test(_t.slice(m.index, m.index + 30)) === false && m[2].toLowerCase() === 'good', // allow checking "more good" too
  },
  // Adjective used instead of adverb after verb (focus good, rise dramatic, increase significant)
  {
    regex: /\b(focus|focuses|focused|work|works|worked|perform|performs|performed|rise|rises|rose|increase|increases|increased|decrease|decreases|decreased|decline|declines|declined|fall|falls|fell|grow|grows|grew|improve|improves|improved|develop|develops|developed|communicate|communicates|communicated|operate|operates|operated|behave|behaves|behaved|study|studies|studied|write|writes|wrote|speak|speaks|spoke)\s+(good|dramatic|significant|substantial|gradual|steady|sharp|rapid|slight|effective|efficient|proper|direct|easy)\b/gi,
    category: 'Grammar',
    subRule: 'Adjective vs Adverb Word Form',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => `${m[1]} ${adjToAdv(m[2])}`,
    explainRu: (o, c) => `Глагол должен определяться наречием, а не прилагательным: «${c}» вместо «${o}».`,
    explainEn: (_o, c, m) => `Modify the verb "${m[1]}" with an adverb rather than an adjective: "${c}".`,
    whyRu: 'Прилагательное ошибочно употреблено в функции наречия образа действия.',
    whyEn: 'Adjective used instead of an adverb after a verb.',
    impactRu: 'Путаница частей речи снижает Grammatical Range & Accuracy и Lexical Resource.',
    impactEn: 'Word-form error affecting both Grammar and Lexical Resource.',
    tipRu: 'После глаголов действия используйте наречия на -ly (или well вместо good): "focus well", "rise dramatically".',
    tipEn: 'Use adverbs ("well", "dramatically", "effectively") to modify action verbs.',
    topic: 'Word Forms (Adjective vs Adverb)',
  },
  // Relative pronoun mismatch
  {
    regex: /\b(people|person|someone|anyone|everyone|students|workers|employees|employers|children|adults|citizens|residents|teachers|doctors|parents|customers|users|tourists|commuters)\s+which\b/gi,
    category: 'Grammar',
    subRule: 'Relative Pronoun for People (who vs which)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => `${m[1]} who`,
    explainRu: (_o, c, m) => `С одушевлёнными лицами («${m[1]}») используется относительное местоимение «who/that», а не «which»: «${c}».`,
    explainEn: (o, c) => `Refer to people with "who" or "that", not "which": "${c}".`,
    whyRu: 'Относительное местоимение "which" использовано для людей.',
    whyEn: '"Which" cannot refer to human antecedents.',
    impactRu: 'Ошибка построения определительных придаточных (relative clauses).',
    impactEn: 'Relative-clause pronoun error in Grammatical Range and Accuracy.',
    tipRu: 'Люди = who/that; предметы и явления = which/that.',
    tipEn: 'Use "who/that" for people and "which/that" for things.',
    topic: 'Relative Clauses',
  },
  {
    regex: /\b(thing|things|problem|problems|issue|issues|system|systems|policy|policies|trend|trends|figure|figures|graph|chart|table|technology|machine|device|book|film|factor|factors|benefit|benefits)\s+who\b/gi,
    category: 'Grammar',
    subRule: 'Relative Pronoun for Things (which vs who)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => `${m[1]} which`,
    explainRu: (o, c) => `С неодушевлёнными существительными используется «which/that», а не «who»: «${c}».`,
    explainEn: (o, c) => `Refer to non-human nouns with "which" or "that", not "who": "${c}".`,
    whyRu: '"Who" употреблено по отношению к неодушевлённому предмету или понятию.',
    whyEn: '"Who" used for a non-human noun.',
    impactRu: 'Снижает точность сложных определительных предложений.',
    impactEn: 'Relative clause accuracy error.',
    tipRu: 'Для понятий, графиков, технологий и проблем используйте "which" или "that".',
    tipEn: 'Use "which/that" for inanimate nouns.',
    topic: 'Relative Clauses',
  },
  // Preposition errors
  {
    regex: /\b(go|goes|went|going|gone)\s+(office|school|university|college|hospital|market|gym|cinema|airport|station)\b/gi,
    category: 'Grammar',
    subRule: 'Missing Preposition "to" After Movement Verb',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => {
      const place = m[2].toLowerCase();
      const needsThe = ['office', 'gym', 'cinema', 'airport', 'station', 'market'].includes(place);
      return `${m[1]} to ${needsThe ? 'the ' : ''}${m[2]}`;
    },
    explainRu: (o, c) => `После глагола движения «go» требуется предлог направления «to»: «${c}».`,
    explainEn: (o, c) => `Include the preposition "to" after "go" with destinations: "${c}".`,
    whyRu: 'Пропущен предлог направления "to" (и артикль там, где он нужен).',
    whyEn: 'Missing directional preposition "to" (and article where required).',
    impactRu: 'Базовая предложная ошибка, снижающая Grammar.',
    impactEn: 'Basic preposition omission affecting Grammatical Accuracy.',
    tipRu: 'Пишите "go to the office", "go to school/university", но "go home".',
    tipEn: 'Use "go to the office / go to school" (only "home/abroad" omit "to").',
    topic: 'Prepositions & Verb Patterns',
  },
  {
    regex: /\bin\s+home\b/gi,
    category: 'Grammar',
    subRule: 'Fixed Preposition Phrase (at home)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: () => 'at home',
    explainRu: () => 'Устойчивое выражение в английском — «at home», а не «in home».',
    explainEn: () => 'The idiomatic preposition phrase is "at home", not "in home".',
    whyRu: 'Неверный предлог в устойчивой фразе места.',
    whyEn: 'Incorrect preposition in "at home".',
    impactRu: 'Снижает точность предлогов и коллокаций.',
    impactEn: 'Prepositional accuracy slip.',
    tipRu: 'Запоминайте пару: "work from home / stay at home".',
    tipEn: 'Use "at home" or "from home".',
    topic: 'Prepositions & Collocations',
  },
  {
    regex: /\bon\s+my\s+opinion\b|\baccording\s+to\s+me\b/gi,
    category: 'Grammar',
    subRule: 'Opinion Preposition Phrase (in my opinion)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: () => 'in my opinion',
    explainRu: (o) => `Выражение «${o}» неверно; правильная форма — «in my opinion» или «in my view».`,
    explainEn: (o) => `"${o}" is unidiomatic; use "in my opinion" or "from my perspective".`,
    whyRu: 'Неправильный предлог / шаблон для выражения собственного мнения.',
    whyEn: 'Unidiomatic opinion marker ("on my opinion" / "according to me").',
    impactRu: 'Частая ошибка в IELTS Task 2.',
    impactEn: 'Common Task 2 phrasing error.',
    tipRu: 'Никогда не пишите "according to me" или "on my opinion" — используйте "in my opinion / I believe".',
    tipEn: 'Use "in my opinion" or "I believe" ("according to" is for third-party sources).',
    topic: 'Prepositions & Academic Discourse',
  },
  {
    regex: /\bin\s+the\s+other\s+hand\b/gi,
    category: 'Grammar',
    subRule: 'Discourse Preposition (on the other hand)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: () => 'on the other hand',
    explainRu: () => 'Вводная связка всегда употребляется с предлогом «on»: «on the other hand».',
    explainEn: () => 'The fixed contrast linker is "on the other hand", not "in".',
    whyRu: 'Неверный предлог в дискурсивном маркере.',
    whyEn: 'Wrong preposition in contrast linker.',
    impactRu: 'Влияет на Coherence & Cohesion и точность лексики.',
    impactEn: 'Affects cohesive accuracy.',
    tipRu: 'Запоминайте связку целиком: "On the one hand... On the other hand...".',
    tipEn: 'Always write "on the other hand".',
    topic: 'Prepositions & Discourse Markers',
  },
  {
    regex: /\b(in|on)\s+the\s+conclusion\b|\bon\s+conclusion\b/gi,
    category: 'Grammar',
    subRule: 'Conclusion Marker (in conclusion)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: () => 'in conclusion',
    explainRu: (o) => `Правильная форма итоговой связки — «in conclusion» (без артикля «the» и с предлогом «in»), а не «${o}».`,
    explainEn: (o) => `Use "in conclusion" (no "the"), not "${o}".`,
    whyRu: 'Лишний артикль или неверный предлог в итоговом маркере.',
    whyEn: 'Incorrect article/preposition in "in conclusion".',
    impactRu: 'Снижает точность дискурсивных маркеров.',
    impactEn: 'Cohesive marker inaccuracy.',
    tipRu: 'Пишите просто "In conclusion," или "To conclude,".',
    tipEn: 'Use "In conclusion," without "the".',
    topic: 'Prepositions & Discourse Markers',
  },
  {
    regex: /\b(discuss|explain|mention|emphasize|emphasise|describe)\s+about\b/gi,
    category: 'Grammar',
    subRule: 'Redundant Preposition After Transitive Verb',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => m[1],
    explainRu: (_o, c, m) => `Глагол «${m[1]}» является переходным и употребляется без предлога «about» («${c}»).`,
    explainEn: (_o, c, m) => `Transitive verb "${m[1]}" takes a direct object without "about": use "${c}".`,
    whyRu: 'Лишний предлог после переходного глагола.',
    whyEn: 'Unnecessary preposition after a direct-transitive verb.',
    impactRu: 'Распространённая предложная ошибка, снижающая оценку Grammar до 6.0–6.5.',
    impactEn: 'Common preposition slip lowering Grammatical Range and Accuracy.',
    tipRu: 'Пишите "discuss the issue", а не "discuss about the issue".',
    tipEn: 'Use "discuss/explain + noun" directly without "about".',
    topic: 'Prepositions & Verb Patterns',
    practice: {
      question: 'Choose the sentence with accurate verb-preposition usage:',
      options: [
        'This essay will discuss the causes of urban congestion.',
        'This essay will discuss about the causes of urban congestion.',
        'This essay will explain about why congestion occurs.',
        'This essay will mention about public transport solutions.',
      ],
      correctIndex: 0,
      explanation: 'Verbs like "discuss", "explain", and "mention" take direct objects without "about".',
    },
  },
  {
    regex: /\bdespite\s+of\b/gi,
    category: 'Grammar',
    subRule: 'Concessive Preposition (despite vs in spite of)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: () => 'despite',
    explainRu: () => 'После «despite» предлог «of» не ставится (либо используйте «in spite of»).',
    explainEn: () => 'Never use "of" after "despite" (write either "despite" or "in spite of").',
    whyRu: 'Смешение конструкций "despite" и "in spite of".',
    whyEn: 'Contamination between "despite" and "in spite of".',
    impactRu: 'Классическая ошибка в уступительных конструкциях.',
    impactEn: 'Classic error in concessive structures.',
    tipRu: 'Запомните: despite = in spite of (ровно 1 слово или 3 слова).',
    tipEn: 'Remember: "despite" (1 word) or "in spite of" (3 words).',
    topic: 'Prepositions & Linking',
    alternatives: () => ['despite', 'in spite of'],
  },
  {
    regex: /\b(depend|depends|depending|depended)\s+of\b/gi,
    category: 'Grammar',
    subRule: 'Dependent Preposition (depend on)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => `${m[1]} on`,
    explainRu: (o, c) => `Глагол «depend» сочетается с предлогом «on/upon», а не «of» («${c}»).`,
    explainEn: (o, c) => `The verb "depend" collocates with "on", not "of": "${c}".`,
    whyRu: 'Неверный зависимый предлог после глагола.',
    whyEn: 'Incorrect dependent preposition.',
    impactRu: 'Ошибки зависимых предлогов снижают балл за Grammar и Collocations.',
    impactEn: 'Affects both Grammatical Accuracy and Lexical Collocation.',
    tipRu: 'Всегда связывайте глагол с его предлогом: depend on, rely on, focus on.',
    tipEn: 'Memorize verb-preposition pairs as chunks: depend on, rely on.',
    topic: 'Dependent Prepositions',
  },
  {
    regex: /\b(pay\s+attention\s+on|interested\s+on|responsible\s+of|different\s+than|comprise\s+of|comprises\s+of|comprised\s+of|affect\s+on|affects\s+on|affected\s+on|lacks\s+of|marry\s+with|listen\s+music)\b/gi,
    category: 'Grammar',
    subRule: 'Dependent Preposition Accuracy',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => {
      const lower = m[0].toLowerCase();
      if (lower.startsWith('pay attention')) return 'pay attention to';
      if (lower.startsWith('interested')) return 'interested in';
      if (lower.startsWith('responsible')) return 'responsible for';
      if (lower.startsWith('different')) return 'different from';
      if (lower.startsWith('comprise')) return lower.replace(/\s+of$/, '');
      if (lower.startsWith('affect')) return lower.replace(/\s+on$/, '');
      if (lower.startsWith('lacks')) return 'lacks';
      if (lower.startsWith('marry')) return 'marry';
      if (lower.startsWith('listen')) return 'listen to music';
      return m[0];
    },
    explainRu: (o, c) => `Неверное предложное управление в «${o}»; норма — «${c}».`,
    explainEn: (o, c) => `Incorrect dependent preposition in "${o}"; use "${c}".`,
    whyRu: 'Нарушена предложная сочетаемость глагола или прилагательного.',
    whyEn: 'Wrong dependent preposition.',
    impactRu: 'Снижает Grammatical Range and Accuracy и Lexical Collocations.',
    impactEn: 'Reduces Grammar and Collocation accuracy.',
    tipRu: 'Запоминайте устойчивые связки: pay attention to, responsible for, interested in, different from, affect (без on).',
    tipEn: 'Learn fixed verb/adjective + preposition pairs.',
    topic: 'Dependent Prepositions',
  },
  {
    regex: /\b(reach|reaches|reached)\s+to\s+(?=\d|a\s|the\s)/gi,
    category: 'Grammar',
    subRule: 'Task 1 Numerical Verb Pattern (reach + figure)',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => m[1],
    explainRu: (o, c) => `В описании графиков глагол «reach» употребляется без предлога «to» («${c} 45%», не «${o} 45%»).`,
    explainEn: (o, c) => `In Task 1 data reporting, "reach" is transitive and does not take "to": use "${c}".`,
    whyRu: 'Предлог "to" лишний перед значением после глагола reach.',
    whyEn: '"Reach" takes a direct object without "to".',
    impactRu: 'Типичная ошибка при описании пиков и значений в Academic Task 1.',
    impactEn: 'Common Task 1 data-description slip.',
    tipRu: 'Пишите "reached a peak of 44%" или "reached 44%" (но "rose to 44%").',
    tipEn: 'Use "reached 44%" vs "rose to 44%".',
    topic: 'Task 1 Numerical Prepositions',
  },
  // Repeated adjacent word ("the the", "is is")
  {
    regex: /\b([a-z]{2,})\s+\1\b/gi,
    category: 'Grammar',
    subRule: 'Duplicate Adjacent Word',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => m[1],
    explainRu: (o, c) => `Случайный повтор одного и того же слова подряд («${o}» → «${c}»).`,
    explainEn: (o, c) => `Repeated adjacent word ("${o}") should be simplified to "${c}".`,
    whyRu: 'Механический повтор слова при наборе текста.',
    whyEn: 'Accidental duplicate token.',
    impactRu: 'Снижает общую аккуратность текста при проверке.',
    impactEn: 'Indicates lack of final proofreading.',
    tipRu: 'Всегда просматривайте эссе перед отправкой для устранения опечаток и повторов.',
    tipEn: 'Proofread to catch accidental word repetitions.',
    topic: 'Proofreading & Mechanics',
    skipWhen: (_t, m) => ['had', 'that'].includes(m[1].toLowerCase()),
  },
  // Comma splice with conjunctive adverbs
  {
    regex: /,\s*(however|therefore|moreover|furthermore|consequently|nevertheless)\b\s*,?/gi,
    category: 'Punctuation',
    subRule: 'Comma Splice with Conjunctive Adverb',
    severity: 'error',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => `; ${m[1].toLowerCase()},`,
    explainRu: (_o, c, m) => `Связка «${m[1]}» между двумя самостоятельными частями требует точки или точки с запятой, а не запятой («${c}»).`,
    explainEn: (_o, c, m) => `Joining two independent clauses with ", ${m[1]}" creates a comma splice. Use "; ${m[1]}," or start a new sentence.`,
    whyRu: 'Склейка двух независимых предложений через запятую (comma splice).',
    whyEn: 'Two independent clauses joined only by a comma and a conjunctive adverb.',
    impactRu: 'Границы предложений напрямую оцениваются в Grammatical Range and Accuracy на уровне Band 6–7.',
    impactEn: 'Sentence boundary errors prevent reaching Band 7.0+ in Grammatical Range and Accuracy.',
    tipRu: 'Перед however / therefore / moreover между двумя полными основами ставьте «;» или начинайте новое предложение.',
    tipEn: 'Place a semicolon or period before "however / therefore" when linking full clauses.',
    topic: 'Punctuation & Sentence Boundaries',
    // Skip valid parenthetical insertion like "This trend, however, remained..." (short subject < 32 chars before comma AND closing comma present!)
    skipWhen: (txt, m) => {
      const before = txt.slice(Math.max(0, m.index - 45), m.index);
      const lastBreak = Math.max(before.lastIndexOf('.'), before.lastIndexOf('!'), before.lastIndexOf('?'), before.lastIndexOf('\n'));
      const prefixInSentence = lastBreak >= 0 ? before.slice(lastBreak + 1).trim() : before.trim();
      const hasClosingComma = m[0].trimEnd().endsWith(',');
      // Parenthetical ", however," after a short NP (e.g. "This trend, however, ...") has <= 4 words and no finite verb
      const wordCount = prefixInSentence ? prefixInSentence.split(/\s+/).length : 0;
      const hasVerbInPrefix = /\b(is|are|was|were|has|have|had|can|could|will|would|should|may|might|must|do|does|did|[a-z]+ed)\b/i.test(prefixInSentence);
      return hasClosingComma && wordCount > 0 && wordCount <= 4 && !hasVerbInPrefix;
    },
  },
  // Informal contractions
  {
    regex: /\b(don't|can't|won't|isn't|aren't|wasn't|weren't|haven't|hasn't|didn't|shouldn't|wouldn't|couldn't|it's|they're|we're|you're)\b/gi,
    category: 'Register and Style',
    subRule: 'Informal Contraction in Academic/Formal Task',
    severity: 'suggestion',
    confidence: 'high',
    findingSource: 'rule',
    fix: (m) => expandContraction(m[1]),
    explainRu: (o, c) => `Сокращение «${o}» носит разговорный оттенок; в академическом тексте или официальном письме предпочтительна полная форма «${c}».`,
    explainEn: (o, c) => `Contraction "${o}" lowers academic/formal register; expand to "${c}".`,
    whyRu: 'Разговорная стяжённая форма в официальном/академическом стиле.',
    whyEn: 'Colloquial contraction used in formal/academic context.',
    impactRu: 'Несоответствие регистра снижает Lexical Resource и Task Achievement.',
    impactEn: 'Inconsistent register affects Lexical Resource and Task Achievement.',
    tipRu: 'В Academic Writing (Task 1 & 2) и формальных письмах всегда раскрывайте отрицания (do not, cannot, it is).',
    tipEn: 'Always use uncontracted forms in Academic Writing and Formal Letters.',
    topic: 'Academic & Formal Register',
    skipWhen: (_txt, _m, format, taskNumber) => format === 'general' && taskNumber === 1,
  },
  {
    regex: /\b(a lot of|lots of|kids|nowadays|stuff|things|big problem|very good|very bad|gonna|wanna)\b/gi,
    category: 'Vocabulary',
    subRule: 'Informal / Vague Lexical Choice',
    severity: 'suggestion',
    confidence: 'medium',
    findingSource: 'model',
    fix: (m) => upgradeInformalLexis(m[1]),
    explainRu: (o, c) => `Выражение «${o}» слишком разговорное или размытое для IELTS Band 7.0+. Попробуйте более точный академический эквивалент: «${c}».`,
    explainEn: (o, c) => `"${o}" is vague or conversational. Use a more precise IELTS-appropriate alternative such as "${c}".`,
    whyRu: 'Слишком общая разговорная лексика без академической точности.',
    whyEn: 'Overly informal or imprecise phrasing.',
    impactRu: 'Ограничивает Lexical Resource на уровне Band 5.5–6.0.',
    impactEn: 'Keeps Lexical Resource in the Band 5.5–6.0 range.',
    tipRu: 'Заменяйте kids → children/young people, a lot of → a substantial number/amount of, big problem → pressing issue.',
    tipEn: 'Replace vague everyday phrases with precise domain-specific lexis.',
    topic: 'Academic Vocabulary Precision',
    skipWhen: (_txt, _m, format, taskNumber) => format === 'general' && taskNumber === 1,
  },
];

function pluralizeSimple(word: string): string {
  const w = word.toLowerCase();
  if (w === 'country') return 'countries';
  if (w === 'city') return 'cities';
  if (w === 'company') return 'companies';
  if (w === 'industry') return 'industries';
  if (w === 'policy') return 'policies';
  if (w === 'person') return 'people';
  if (w.endsWith('s') || w.endsWith('x') || w.endsWith('ch') || w.endsWith('sh')) return `${word}es`;
  return `${word}s`;
}

function toGerund(verb: string): string {
  const v = verb.toLowerCase();
  if (v.endsWith('ie')) return `${v.slice(0, -2)}ying`;
  if (v.endsWith('e') && !v.endsWith('ee')) return `${v.slice(0, -1)}ing`;
  if (/^[a-z]*[bcdfghjklmnpqrstvwxyz][aeiou][bcdfghjklmnpqrstvz]$/.test(v) && v.length <= 5 && !v.endsWith('w') && !v.endsWith('x') && !v.endsWith('y')) {
    return `${v}${v[v.length - 1]}ing`;
  }
  return `${v}ing`;
}

function indefiniteFor(nextWord: string): string {
  return /^[aeiou]/i.test(nextWord) && !/^uni|^eu|^use/i.test(nextWord) ? 'an' : 'a';
}

function adjToAdv(adj: string): string {
  const l = adj.toLowerCase();
  if (l === 'good') return 'well';
  if (l === 'dramatic') return 'dramatically';
  if (l === 'easy') return 'easily';
  if (l.endsWith('ic')) return `${l}ally`;
  if (l.endsWith('y')) return `${l.slice(0, -1)}ily`;
  return `${l}ly`;
}

function toThirdPersonSingular(verb: string): string {
  const v = verb.toLowerCase();
  if (v === 'have') return 'has';
  if (v === 'do') return 'does';
  if (v === 'be') return 'is';
  if (v === 'go') return 'goes';
  if (v.endsWith('y') && !/[aeiou]y$/.test(v)) return `${v.slice(0, -1)}ies`;
  if (/(?:s|sh|ch|x|z|o)$/.test(v)) return `${v}es`;
  return `${v}s`;
}

function stripThirdPersonS(verb: string): string {
  const v = verb.toLowerCase();
  if (v === 'has') return 'have';
  if (v === 'does') return 'do';
  if (v === 'is') return 'are';
  if (v === 'was') return 'were';
  if (v === 'goes') return 'go';
  if (v.endsWith('ies') && v.length > 4) return `${v.slice(0, -3)}y`;
  if (/(?:sses|shes|ches|xes|zes)$/.test(v)) return v.slice(0, -2);
  if (v.endsWith('s') && !v.endsWith('ss')) return v.slice(0, -1);
  return v;
}

function expandContraction(c: string): string {
  const map: Record<string, string> = {
    "don't": 'do not',
    "can't": 'cannot',
    "won't": 'will not',
    "isn't": 'is not',
    "aren't": 'are not',
    "wasn't": 'was not',
    "weren't": 'were not',
    "haven't": 'have not',
    "hasn't": 'has not',
    "didn't": 'did not',
    "shouldn't": 'should not',
    "wouldn't": 'would not',
    "couldn't": 'could not',
    "it's": 'it is',
    "they're": 'they are',
    "we're": 'we are',
    "you're": 'you are',
  };
  return map[c.toLowerCase()] ?? c;
}

function upgradeInformalLexis(phrase: string): string {
  const map: Record<string, string> = {
    'a lot of': 'a considerable number of',
    'lots of': 'numerous',
    kids: 'children',
    nowadays: 'in recent decades',
    stuff: 'items',
    things: 'factors',
    'big problem': 'pressing issue',
    'very good': 'highly effective',
    'very bad': 'detrimental',
    gonna: 'going to',
    wanna: 'want to',
  };
  return map[phrase.toLowerCase()] ?? phrase;
}

function isPluralNounToken(tok: AnalyzedToken): boolean {
  if (tok.isNumber) return false;
  if (IRREGULAR_PLURALS.has(tok.lower)) return true;
  if (SINGULAR_ENDING_IN_S.has(tok.lower)) return false;
  if (STRICT_UNCOUNTABLES.has(tok.lower)) return false;
  if (tok.nlpTags.includes('Plural') && !tok.nlpTags.includes('Verb')) return true;
  return (
    tok.lower.length >= 4 &&
    tok.lower.endsWith('s') &&
    !tok.lower.endsWith('ss') &&
    !tok.lower.endsWith('us') &&
    !tok.lower.endsWith('is') &&
    !tok.lower.endsWith('ous') &&
    (tok.pos === 'NOUN' || tok.nlpTags.includes('Noun'))
  );
}

function isLikelySingularCountableNoun(tok: AnalyzedToken): boolean {
  if (tok.isNumber) return false;
  if (IRREGULAR_PLURALS.has(tok.lower)) return false;
  if (STRICT_UNCOUNTABLES.has(tok.lower)) return false;
  if (tok.lower.endsWith('s') && !SINGULAR_ENDING_IN_S.has(tok.lower)) return false;
  return SINGULAR_COUNTABLE_LIST_FOR_QUANTIFIERS.has(tok.lower) ||
    (tok.nlpTags.includes('Noun') && tok.nlpTags.includes('Singular') && !tok.nlpTags.includes('Uncountable'));
}

function isSingularSubjectVerbInPresent(verbLower: string): boolean {
  if (['is', 'was', 'has', 'does', "doesn't"].includes(verbLower)) return true;
  if (SINGULAR_ENDING_IN_S.has(verbLower)) return false;
  return verbLower.length >= 4 && verbLower.endsWith('s') && !verbLower.endsWith('ss');
}

export function detectGrammarAndSpelling(
  doc: NlpDocumentAnalysis,
  options: {
    format: IeltsFormat;
    taskNumber: TaskNumber;
    feedbackLanguage: 'ru' | 'en';
    promptText?: string;
    taskTitle?: string;
  }
): InternalFinding[] {
  const findings: InternalFinding[] = [];
  const { rawText } = doc;
  const isRu = options.feedbackLanguage !== 'en';

  // Collect proper nouns & terms from prompt so valid domain names aren't marked as spelling typos
  const promptTerms = new Set<string>();
  const promptSource = `${options.taskTitle ?? ''} ${options.promptText ?? ''}`;
  for (const m of promptSource.matchAll(/[A-Za-z]{2,}/g)) {
    promptTerms.add(m[0].toLowerCase());
  }

  const findSentenceIndex = (pos: number): number => {
    const s = doc.sentences.find((sen) => pos >= sen.startIndex && pos <= sen.endIndex);
    return s ? s.index : 0;
  };

  // 1. Dictionary + Lexicon Spelling & Uncountable Plural Checks (token-level)
  for (let wi = 0; wi < doc.words.length; wi++) {
    const tok = doc.words[wi];
    if (tok.isNumber) continue;

    if (SPELLING_MAP[tok.lower]) {
      const corr = preserveCase(tok.text, SPELLING_MAP[tok.lower]);
      findings.push({
        id: `int-sp-${tok.startIndex}`,
        startIndex: tok.startIndex,
        endIndex: tok.endIndex,
        originalPhrase: tok.text,
        correction: corr,
        category: 'Spelling',
        subRule: 'Spelling Accuracy',
        severity: 'error',
        confidence: 'high',
        findingSource: 'rule',
        explanation: isRu
          ? `Орфографическая ошибка в слове «${tok.text}» → правильное написание «${corr}».`
          : `Spelling error in "${tok.text}" → correct form is "${corr}".`,
        whyIncorrect: isRu ? 'Нарушено стандартное английское написание слова.' : 'Non-standard or misspelled English orthography.',
        ieltsImpact: isRu
          ? 'Орфографические ошибки прямо ограничивают критерий Lexical Resource.'
          : 'Spelling slips directly restrict Lexical Resource.',
        improvementTip: isRu
          ? 'Вычитывайте высокочастотные академические слова перед сдачей.'
          : 'Proofread high-frequency academic words carefully before submitting.',
        alternatives: [corr],
        learningTopic: 'Academic Spelling',
        sentenceIndex: findSentenceIndex(tok.startIndex),
      });
      continue;
    }

    if (UNCOUNTABLE_PLURALS[tok.lower]) {
      const corr = preserveCase(tok.text, UNCOUNTABLE_PLURALS[tok.lower]);
      findings.push({
        id: `int-unc-${tok.startIndex}`,
        startIndex: tok.startIndex,
        endIndex: tok.endIndex,
        originalPhrase: tok.text,
        correction: corr,
        category: 'Grammar',
        subRule: 'Uncountable Noun Pluralization',
        severity: 'error',
        confidence: 'high',
        findingSource: 'rule',
        explanation: isRu
          ? `Существительное «${corr}» в английском языке неисчисляемое и не имеет формы множественного числа с -s.`
          : `"${corr}" is an uncountable noun and cannot take a plural -s ending.`,
        whyIncorrect: isRu ? 'Неисчисляемое существительное поставлено во множественное число.' : 'Plural -s added to an uncountable noun.',
        ieltsImpact: isRu
          ? 'Показывает путаницу в базовой морфологии существительных (Grammar / Lexis).'
          : 'Indicates weak control over noun countability.',
        improvementTip: isRu
          ? 'Для исчисления используйте фразы "a piece of advice/information" или "studies" вместо "researches".'
          : 'Use "pieces of information/advice" or "studies" instead of pluralizing uncountables.',
        alternatives: [corr],
        learningTopic: 'Uncountable Nouns',
        sentenceIndex: findSentenceIndex(tok.startIndex),
      });
      continue;
    }

    // Universal dictionary spellcheck for unknown words (skip proper nouns, acronyms, and prompt words)
    if (
      !tok.isValidEnglishWord &&
      /^[a-z]{4,}$/i.test(tok.text) &&
      !promptTerms.has(tok.lower) &&
      tok.text !== tok.text.toUpperCase()
    ) {
      const sen = doc.sentences.find((s) => tok.startIndex >= s.startIndex && tok.startIndex <= s.endIndex);
      const isSentenceInitial = sen ? sen.words[0]?.startIndex === tok.startIndex : false;
      // Skip capitalized mid-sentence proper nouns (e.g. Mapledurham, Henderson)
      if (!isSentenceInitial && tok.isCapitalized) continue;

      const suggestion = suggestSpellingCorrection(tok.lower);
      const corr = suggestion ? preserveCase(tok.text, suggestion) : '[verify spelling]';
      findings.push({
        id: `int-dictsp-${tok.startIndex}`,
        startIndex: tok.startIndex,
        endIndex: tok.endIndex,
        originalPhrase: tok.text,
        correction: corr,
        category: 'Spelling',
        subRule: suggestion ? 'Spelling Accuracy' : 'Unrecognized / Non-English Word',
        severity: 'error',
        confidence: suggestion ? 'high' : 'medium',
        findingSource: 'rule',
        explanation: suggestion
          ? isRu
            ? `Слово «${tok.text}» написано с ошибкой → вероятно, имелось в виду «${corr}».`
            : `"${tok.text}" appears misspelled → did you mean "${corr}"?`
          : isRu
          ? `Слово «${tok.text}» отсутствует в стандартном английском словаре.`
          : `"${tok.text}" is not recognized as a valid English word.`,
        whyIncorrect: isRu ? 'Орфографическая ошибка или несуществующая словоформа.' : 'Misspelled or non-standard English word.',
        ieltsImpact: isRu ? 'Ошибки орфографии снижают Lexical Resource.' : 'Spelling errors reduce Lexical Resource.',
        improvementTip: isRu ? 'Проверяйте написание ключевых академических и производных слов.' : 'Verify spelling of derived and academic words.',
        alternatives: suggestion ? [corr] : [],
        learningTopic: 'Academic Spelling',
        sentenceIndex: findSentenceIndex(tok.startIndex),
      });
    }
  }

  // 2. Regex Syntactic, Preposition & Discourse Rules
  for (const rule of RULES) {
    const re = new RegExp(rule.regex.source, rule.regex.flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(rawText)) !== null) {
      if (rule.skipWhen && rule.skipWhen(rawText, m, options.format, options.taskNumber)) {
        continue;
      }
      const orig = m[0];
      const corr = preserveCase(orig, rule.fix(m));
      if (corr.toLowerCase() === orig.toLowerCase()) continue;

      const startIndex = m.index;
      const endIndex = m.index + orig.length;
      findings.push({
        id: `int-gr-${startIndex}-${rule.subRule.slice(0, 6)}`,
        startIndex,
        endIndex,
        originalPhrase: orig,
        correction: corr,
        category: rule.category,
        subRule: rule.subRule,
        severity: rule.severity,
        confidence: rule.confidence,
        findingSource: rule.findingSource,
        explanation: isRu ? rule.explainRu(orig, corr, m) : rule.explainEn(orig, corr, m),
        whyIncorrect: isRu ? rule.whyRu : rule.whyEn,
        ieltsImpact: isRu ? rule.impactRu : rule.impactEn,
        improvementTip: isRu ? rule.tipRu : rule.tipEn,
        alternatives: rule.alternatives ? rule.alternatives(corr) : [corr],
        learningTopic: rule.topic,
        sentenceIndex: findSentenceIndex(startIndex),
        practice: rule.practice,
      });
    }
  }

  // 3. Clause & POS-Aware Syntactic Grammar Analysis (Sentence by Sentence)
  const isHistoricalTask1 = options.taskNumber === 1 && doc.pastTimeMarkers > 0 && doc.futureTimeMarkers === 0;

  for (const sen of doc.sentences) {
    const words = sen.words;

    // 3a. Lowercase start of sentence
    const firstAlpha = words[0];
    if (firstAlpha && /^[a-z]/.test(firstAlpha.text) && !firstAlpha.isNumber) {
      const cap = firstAlpha.text[0].toUpperCase() + firstAlpha.text.slice(1);
      findings.push({
        id: `int-cap-${sen.index}`,
        startIndex: firstAlpha.startIndex,
        endIndex: firstAlpha.endIndex,
        originalPhrase: firstAlpha.text,
        correction: cap,
        category: 'Punctuation',
        subRule: 'Sentence Capitalization',
        severity: 'error',
        confidence: 'high',
        findingSource: 'rule',
        explanation: isRu
          ? `Новое предложение должно начинаться с заглавной буквы: «${cap}».`
          : `Capitalize the first word of the sentence: "${cap}".`,
        whyIncorrect: isRu ? 'Строчная буква в начале предложения.' : 'Lowercase letter at sentence boundary.',
        ieltsImpact: isRu ? 'Нарушение базовых правил пунктуации.' : 'Basic punctuation slip.',
        improvementTip: isRu ? 'Проверяйте заглавные буквы после точек при финальной вычитке.' : 'Check capitalization after sentence-ending periods.',
        alternatives: [cap],
        learningTopic: 'Punctuation & Mechanics',
        sentenceIndex: sen.index,
      });
    }

    // 3b. Token-window POS checks inside each sentence
    for (let i = 0; i < words.length; i++) {
      const curr = words[i];
      const next = words[i + 1];
      const next2 = words[i + 2];
      const prev = i > 0 ? words[i - 1] : undefined;
      const prev2 = i > 1 ? words[i - 2] : undefined;

      // (i) BE + optional adverb + base verb ("is become", "am strongly agree", "people is disagree")
      if (['am', 'is', 'are', 'was', 'were'].includes(curr.lower) && next) {
        let targetVerb: AnalyzedToken | undefined;
        let spanEnd = next.endIndex;
        if (next.pos === 'ADV' && next2 && BASE_VERBS_INVALID_AFTER_BE.has(next2.lower)) {
          targetVerb = next2;
          spanEnd = next2.endIndex;
        } else if (BASE_VERBS_INVALID_AFTER_BE.has(next.lower)) {
          targetVerb = next;
          spanEnd = next.endIndex;
        }
        if (targetVerb && !targetVerb.nlpTags.includes('PastTense') && !targetVerb.nlpTags.includes('Participle')) {
          const orig = rawText.slice(curr.startIndex, spanEnd);
          const vLow = targetVerb.lower;
          const advPart = targetVerb === next2 ? `${next.text} ` : '';
          let corr = '';
          if (['agree', 'disagree', 'believe', 'think', 'know', 'prefer', 'depend', 'consist', 'belong', 'exist', 'suffer', 'rely', 'seem', 'appear'].includes(vLow)) {
            corr = `${advPart}${vLow}`;
          } else if (vLow === 'become') {
            corr = `${advPart}becoming`;
          } else if (curr.lower === 'was' || curr.lower === 'were') {
            corr = `${advPart}${vLow}ed`;
          } else {
            corr = `${curr.text} ${advPart}${toGerund(vLow)}`;
          }
          findings.push({
            id: `int-beverb-${curr.startIndex}`,
            startIndex: curr.startIndex,
            endIndex: spanEnd,
            originalPhrase: orig,
            correction: corr,
            category: 'Grammar',
            subRule: 'Auxiliary "be" + Base Verb Error',
            severity: 'error',
            confidence: 'high',
            findingSource: 'rule',
            explanation: isRu
              ? `Глагол «be» («${curr.text}») нельзя сочетать с начальной формой смыслового глагола «${targetVerb.text}»: исправьте на «${corr}».`
              : `Do not combine "${curr.text}" with a base verb ("${targetVerb.text}"). Use "${corr}".`,
            whyIncorrect: isRu ? 'Лишний вспомогательный глагол be перед смысловым глаголом (или пропущено -ing / -ed).' : 'Copula/auxiliary "be" paired directly with a bare verb.',
            ieltsImpact: isRu ? 'Серьёзная ошибка структуры сказуемого (Grammar до Band 5.0–5.5).' : 'Serious predicate error capping Grammar at Band 5.0–5.5.',
            improvementTip: isRu ? 'В Present Simple пишите "I strongly agree / some people disagree", а не "I am agree / people is disagree".' : 'Write "I agree" or "it is becoming", never "I am agree" or "is become".',
            alternatives: [corr],
            learningTopic: 'Verb Forms & Auxiliaries',
            sentenceIndex: sen.index,
          });
          continue;
        }
      }

      // (ii) Modal / do / does / did + inflected verb ("will works", "did not went", "does not needs")
      if (
        ['can', 'could', 'will', 'would', 'shall', 'should', 'may', 'might', 'must', 'do', 'does', 'did', "don't", "doesn't", "didn't"].includes(curr.lower) &&
        next
      ) {
        let vTok: AnalyzedToken | undefined;
        let spanEnd = next.endIndex;
        if (['not', "n't", 'never', 'also', 'always', 'often', 'clearly'].includes(next.lower) && next2) {
          vTok = next2;
          spanEnd = next2.endIndex;
        } else {
          vTok = next;
          spanEnd = next.endIndex;
        }
        if (vTok && vTok.pos === 'VERB' && !vTok.nlpTags.includes('Modal')) {
          const isBadPast = Boolean(PAST_TENSE_NOT_PARTICIPLE[vTok.lower]) && ['went', 'saw', 'did', 'took', 'gave', 'wrote', 'spoke', 'broke', 'chose', 'drove', 'fell', 'rose', 'grew', 'flew', 'forgot', 'began', 'drank', 'ate', 'stole', 'knew', 'showed'].includes(vTok.lower);
          const isBadThirdS =
            !SINGULAR_ENDING_IN_S.has(vTok.lower) &&
            vTok.lower.length >= 4 &&
            vTok.lower.endsWith('s') &&
            !vTok.lower.endsWith('ss') &&
            (vTok.nlpTags.includes('Verb') || PRESENT_BASE_VERBS_SVA.has(stripThirdPersonS(vTok.lower)));
          if (isBadPast || isBadThirdS) {
            const base = isBadPast ? vTok.lemma : stripThirdPersonS(vTok.lower);
            const orig = rawText.slice(curr.startIndex, spanEnd);
            const mid = vTok === next2 ? `${next.text} ` : '';
            const corr = `${curr.text} ${mid}${base}`;
            findings.push({
              id: `int-modinf-${curr.startIndex}`,
              startIndex: curr.startIndex,
              endIndex: spanEnd,
              originalPhrase: orig,
              correction: corr,
              category: 'Grammar',
              subRule: 'Auxiliary / Modal + Inflected Verb',
              severity: 'error',
              confidence: 'high',
              findingSource: 'rule',
              explanation: isRu
                ? `После «${curr.text}» глагол всегда стоит в начальной форме без окончаний -s/-ed: «${corr}».`
                : `After "${curr.text}", use the bare infinitive "${base}" without tense or -s endings: "${corr}".`,
              whyIncorrect: isRu ? 'Глагол после модального или вспомогательного (do/does/did) сохранил личное окончание или форму прошедшего времени.' : 'Inflected verb used after modal or do-support.',
              ieltsImpact: isRu ? 'Снижает Grammatical Range and Accuracy до Band 5.0–5.5.' : 'Verb-form error limiting Grammar to Band 5.0–5.5.',
              improvementTip: isRu ? 'После will/can/should/does/did используйте чистую форму глагола (will work, did not go).' : 'Use the base verb after modals and do/does/did.',
              alternatives: [corr],
              learningTopic: 'Verb Forms & Auxiliaries',
              sentenceIndex: sen.index,
            });
            continue;
          }
        }
      }

      // (iii) have / has / had + wrong participle ("has went", "have saw", "has show")
      if (['have', 'has', 'had'].includes(curr.lower) && next) {
        let vTok: AnalyzedToken | undefined;
        let spanEnd = next.endIndex;
        if (['not', 'never', 'already', 'recently', 'also', 'always'].includes(next.lower) && next2) {
          vTok = next2;
          spanEnd = next2.endIndex;
        } else {
          vTok = next;
          spanEnd = next.endIndex;
        }
        if (vTok && PAST_TENSE_NOT_PARTICIPLE[vTok.lower]) {
          // Skip noun uses of base forms like "have access", "has impact", "have show" -> "show" can be noun ("a show"), so check "a/the" isn't skipped; only flag irregular pasts ("went, saw, did, took, gave, wrote, spoke, broke, chose, drove, fell, rose, grew, flew, forgot, began, drank, ate, stole, knew, showed") unconditionally, and base verbs only when followed by object/adv
          const isUnambiguousPast = !['show', 'go', 'take', 'give', 'see', 'write', 'speak', 'begin', 'break', 'choose', 'grow', 'fall', 'rise'].includes(vTok.lower);
          if (isUnambiguousPast || vTok.pos === 'VERB') {
            const orig = rawText.slice(curr.startIndex, spanEnd);
            const mid = vTok === next2 ? `${next.text} ` : '';
            const corr = `${curr.text} ${mid}${PAST_TENSE_NOT_PARTICIPLE[vTok.lower]}`;
            findings.push({
              id: `int-perf-${curr.startIndex}`,
              startIndex: curr.startIndex,
              endIndex: spanEnd,
              originalPhrase: orig,
              correction: corr,
              category: 'Grammar',
              subRule: 'Past Participle Error (have + V3)',
              severity: 'error',
              confidence: 'high',
              findingSource: 'rule',
              explanation: isRu
                ? `В конструкциях Perfect после «${curr.text}» требуется 3-я форма глагола (Past Participle): «${corr}».`
                : `Use the past participle after "${curr.text}": "${corr}".`,
              whyIncorrect: isRu ? 'Использована 1-я или 2-я форма глагола вместо причастия прошедшего времени (V3).' : 'Base or past-simple verb used instead of past participle.',
              ieltsImpact: isRu ? 'Снижает точность сложных времён (Grammatical Accuracy).' : 'Reduces accuracy in perfect tenses.',
              improvementTip: isRu ? 'Проверяйте таблицу неправильных глаголов (go–went–gone, show–showed–shown, rise–rose–risen).' : 'Review irregular past participles (gone, seen, taken, risen).',
              alternatives: [corr],
              learningTopic: 'Perfect Tenses & Participles',
              sentenceIndex: sen.index,
            });
          }
        }
      }

      // (iv) Missing auxiliary before -ing after subordinator + subject ("when they working", "while people living")
      if (
        ['when', 'while', 'because', 'although', 'though', 'if', 'since', 'that'].includes(curr.lower) &&
        next &&
        ['i', 'you', 'he', 'she', 'it', 'we', 'they', 'people', 'students', 'workers'].includes(next.lower) &&
        next2 &&
        next2.lower.endsWith('ing') &&
        next2.nlpTags.includes('Gerund')
      ) {
        const aux = ['he', 'she', 'it'].includes(next.lower) ? 'is' : next.lower === 'i' ? 'am' : 'are';
        const orig = rawText.slice(curr.startIndex, next2.endIndex);
        const corr = `${curr.text} ${next.text} ${aux} ${next2.text}`;
        findings.push({
          id: `int-auxing-${curr.startIndex}`,
          startIndex: curr.startIndex,
          endIndex: next2.endIndex,
          originalPhrase: orig,
          correction: corr,
          category: 'Grammar',
          subRule: 'Missing Auxiliary "be" in Continuous Clause',
          severity: 'error',
          confidence: 'high',
          findingSource: 'rule',
          explanation: isRu
            ? `В придаточном предложении перед глаголом на -ing пропущен вспомогательный глагол: «${corr}».`
            : `Missing auxiliary verb "${aux}" before "-ing" verb: "${corr}".`,
          whyIncorrect: isRu ? 'Пропущен вспомогательный глагол в продолженном времени (Continuous).' : 'Omitted auxiliary "be" in progressive verb phrase.',
          ieltsImpact: isRu ? 'Нарушает структуру придаточного предложения (Band 5.0–5.5).' : 'Incomplete clause verb phrase.',
          improvementTip: isRu ? 'Пишите "when they are working" (или в простом времени "when they work").' : 'Write "when they are working" or "when they work".',
          alternatives: [corr, `${curr.text} ${next.text} ${lemmatizeSimpleIng(next2.lower)}`],
          learningTopic: 'Continuous Tenses & Clauses',
          sentenceIndex: sen.index,
        });
      }

      // (v) Quantifier + optional Adjective + Singular Countable Noun ("many company", "many young person", "several serious problem")
      if (['many', 'several', 'both', 'various', 'numerous', 'few', 'multiple'].includes(curr.lower) && next) {
        let nounTok: AnalyzedToken | undefined;
        let afterNoun: AnalyzedToken | undefined;
        if (isLikelySingularCountableNoun(next) && (!next2 || (!next2.nlpTags.includes('Noun') && !next2.nlpTags.includes('Plural') && next2.pos !== 'NOUN'))) {
          nounTok = next;
          afterNoun = next2;
        } else if (
          (next.pos === 'ADJ' || next.nlpTags.includes('Adjective') || ['young', 'old', 'new', 'serious', 'major', 'minor', 'important', 'different', 'various', 'modern', 'digital', 'local', 'social', 'personal', 'mental', 'physical', 'academic', 'financial', 'economic'].includes(next.lower)) &&
          next2 &&
          isLikelySingularCountableNoun(next2)
        ) {
          const next3 = words[i + 3];
          if (!next3 || (!next3.nlpTags.includes('Noun') && !next3.nlpTags.includes('Plural') && next3.pos !== 'NOUN')) {
            nounTok = next2;
            afterNoun = next3;
          }
        }
        if (nounTok && (!afterNoun || afterNoun.pos !== 'NOUN')) {
          const orig = rawText.slice(curr.startIndex, nounTok.endIndex);
          const mid = nounTok === next2 ? `${next.text} ` : '';
          const corr = `${curr.text} ${mid}${pluralizeSimple(nounTok.text)}`;
          findings.push({
            id: `int-qsing-${curr.startIndex}`,
            startIndex: curr.startIndex,
            endIndex: nounTok.endIndex,
            originalPhrase: orig,
            correction: corr,
            category: 'Grammar',
            subRule: 'Plural Quantifier + Singular Noun',
            severity: 'error',
            confidence: 'high',
            findingSource: 'rule',
            explanation: isRu
              ? `После квантификатора множественного числа «${curr.text}» существительное должно стоять во множественном числе: «${corr}».`
              : `After plural quantifier "${curr.text}", pluralize the noun: "${corr}".`,
            whyIncorrect: isRu ? 'После many/several/both существительное оставлено в единственном числе.' : 'Singular countable noun used after plural quantifier.',
            ieltsImpact: isRu ? 'Снижает точность морфологии существительных (Grammar).' : 'Basic pluralization error.',
            improvementTip: isRu ? 'Проверяйте окончание -s после many, several, both, various.' : 'Always pluralize nouns after many, several, both, various.',
            alternatives: [corr],
            learningTopic: 'Quantifiers & Noun Number',
            sentenceIndex: sen.index,
          });
        }
      }

      // Helper for optional frequency/focus adverb between subject and verb ("they also causes", "children often checks")
      const advMiddle = next && INTERVENING_SVA_ADVERBS.has(next.lower) && next2 ? next : undefined;
      const svaVerb = advMiddle ? next2! : next;
      const svaMidText = advMiddle ? `${advMiddle.text} ` : '';

      // (vi) Broad Pronoun Subject-Verb Agreement (handles intervening adverbs like "they also causes")
      if (['he', 'she', 'it'].includes(curr.lower) && svaVerb) {
        const canBeBareInfinitiveTrigger =
          prev && ['to', 'can', 'could', 'will', 'would', 'should', 'may', 'might', 'must', 'do', 'does', 'did', "don't", "doesn't", "didn't", 'let', 'make', 'makes', 'made', 'help', 'helps', 'helped', 'if'].includes(prev.lower);
        const isSubjunctiveTrigger =
          prev && prev.lower === 'that' && prev2 && ['suggest', 'suggests', 'suggested', 'recommend', 'recommends', 'recommended', 'essential', 'important', 'vital', 'necessary'].includes(prev2.lower);

        if (!canBeBareInfinitiveTrigger && !isSubjunctiveTrigger) {
          if (['are', 'were', 'have', 'do', "don't"].includes(svaVerb.lower)) {
            const map: Record<string, string> = { are: 'is', were: 'was', have: 'has', do: 'does', "don't": "doesn't" };
            const corr = `${curr.text} ${svaMidText}${map[svaVerb.lower]}`;
            const orig = rawText.slice(curr.startIndex, svaVerb.endIndex);
            findings.push({
              id: `int-psva1-${curr.startIndex}`,
              startIndex: curr.startIndex,
              endIndex: svaVerb.endIndex,
              originalPhrase: orig,
              correction: corr,
              category: 'Grammar',
              subRule: 'Subject-Verb Agreement (3rd Person Singular)',
              severity: 'error',
              confidence: 'high',
              findingSource: 'rule',
              explanation: isRu
                ? `С местоимением «${curr.text}» требуется форма единственного числа: «${corr}».`
                : `Singular pronoun "${curr.text}" requires "${map[svaVerb.lower]}": "${corr}".`,
              whyIncorrect: isRu ? 'Использована форма множественного числа при подлежащем в 3-м лице ед. числа.' : 'Plural verb used with 3rd-person singular pronoun.',
              ieltsImpact: isRu ? 'Базовая ошибка согласования (ограничивает Grammar до Band 5.0–5.5).' : 'Basic SVA error capping Grammar around Band 5.0–5.5.',
              improvementTip: isRu ? 'С местоимениями he/she/it всегда используйте is/was/has/does или глагол с -s.' : 'Pair he/she/it with is/was/has/does or -s verbs.',
              alternatives: [corr],
              learningTopic: 'Subject-Verb Agreement',
              sentenceIndex: sen.index,
            });
          } else if (
            PURE_BASE_VERBS.has(svaVerb.lower) ||
            (['help', 'show', 'cause', 'lead', 'need', 'want', 'use', 'feel', 'work', 'cost', 'offer', 'bring'].includes(svaVerb.lower) && svaVerb.pos === 'VERB')
          ) {
            if (!['cost', 'cut', 'put', 'let', 'set', 'hit', 'read'].includes(svaVerb.lower)) {
              const corr = `${curr.text} ${svaMidText}${toThirdPersonSingular(svaVerb.lower)}`;
              const orig = rawText.slice(curr.startIndex, svaVerb.endIndex);
              findings.push({
                id: `int-psva2-${curr.startIndex}`,
                startIndex: curr.startIndex,
                endIndex: svaVerb.endIndex,
                originalPhrase: orig,
                correction: corr,
                category: 'Grammar',
                subRule: 'Subject-Verb Agreement (Missing -s)',
                severity: 'error',
                confidence: 'high',
                findingSource: 'rule',
                explanation: isRu
                  ? `В Present Simple после «${curr.text}» глагол должен иметь окончание -s: «${corr}».`
                  : `Add third-person singular "-s" after "${curr.text}": "${corr}".`,
                whyIncorrect: isRu ? 'Пропущено окончание -s в 3-м лице единственного числа.' : 'Missing 3rd-person singular verb ending.',
                ieltsImpact: isRu ? 'Повторяющиеся ошибки согласования ограничивают Grammar уровнем Band 5.0–5.5.' : 'Agreement slips cap Grammar around Band 5.0–5.5.',
                improvementTip: isRu ? 'Проверяйте окончание -s у глаголов после he, she, it и неисчисляемых/единственных существительных.' : 'Verify -s verb endings after singular subjects.',
                alternatives: [corr],
                learningTopic: 'Subject-Verb Agreement',
                sentenceIndex: sen.index,
              });
            }
          }
        }
      }

      if (['they', 'we', 'you'].includes(curr.lower) && svaVerb) {
        if (['is', 'was', 'has', 'does', "doesn't"].includes(svaVerb.lower)) {
          const map: Record<string, string> = { is: 'are', was: 'were', has: 'have', does: 'do', "doesn't": "don't" };
          const corr = `${curr.text} ${svaMidText}${map[svaVerb.lower]}`;
          const orig = rawText.slice(curr.startIndex, svaVerb.endIndex);
          findings.push({
            id: `int-psva3-${curr.startIndex}`,
            startIndex: curr.startIndex,
            endIndex: svaVerb.endIndex,
            originalPhrase: orig,
            correction: corr,
            category: 'Grammar',
            subRule: 'Subject-Verb Agreement (Plural Pronoun)',
            severity: 'error',
            confidence: 'high',
            findingSource: 'rule',
            explanation: isRu
              ? `После «${curr.text}» используется глагол во множественном числе: «${corr}».`
              : `Plural pronoun "${curr.text}" takes "${map[svaVerb.lower]}": "${corr}".`,
            whyIncorrect: isRu ? 'Глагол единственного числа при местоимении множественного числа.' : 'Singular auxiliary paired with plural pronoun.',
            ieltsImpact: isRu ? 'Базовая ошибка согласования подлежащего и сказуемого.' : 'Basic SVA error.',
            improvementTip: isRu ? 'С they/we/you всегда используйте are/were/have/do.' : 'Pair they/we/you with are/were/have/do.',
            alternatives: [corr],
            learningTopic: 'Subject-Verb Agreement',
            sentenceIndex: sen.index,
          });
        } else if (
          (svaVerb.pos === 'VERB' || PRESENT_BASE_VERBS_SVA.has(stripThirdPersonS(svaVerb.lower))) &&
          isSingularSubjectVerbInPresent(svaVerb.lower) &&
          PRESENT_BASE_VERBS_SVA.has(stripThirdPersonS(svaVerb.lower))
        ) {
          const corr = `${curr.text} ${svaMidText}${stripThirdPersonS(svaVerb.lower)}`;
          const orig = rawText.slice(curr.startIndex, svaVerb.endIndex);
          findings.push({
            id: `int-psva4-${curr.startIndex}`,
            startIndex: curr.startIndex,
            endIndex: svaVerb.endIndex,
            originalPhrase: orig,
            correction: corr,
            category: 'Grammar',
            subRule: 'Subject-Verb Agreement (Plural Subject + -s Verb)',
            severity: 'error',
            confidence: 'high',
            findingSource: 'rule',
            explanation: isRu
              ? `После местоимения «${curr.text}» к глаголу не добавляется окончание -s: «${corr}».`
              : `Remove "-s" from verb after plural pronoun "${curr.text}": "${corr}".`,
            whyIncorrect: isRu ? 'Лишнее окончание -s при подлежащем во множественном числе.' : '3rd-person singular "-s" wrongly attached after plural pronoun.',
            ieltsImpact: isRu ? 'Снижает Grammatical Range and Accuracy.' : 'Reduces Grammatical Accuracy.',
            improvementTip: isRu ? 'Окончание -s нужно только для he/she/it и существительных в ед. числе.' : 'Only he/she/it and singular nouns take -s in Present Simple.',
            alternatives: [corr],
            learningTopic: 'Subject-Verb Agreement',
            sentenceIndex: sen.index,
          });
        }
      }

      // (vi-b) Demonstrative subject pronoun "this/that" + bare/plural verb ("this lead to", "that cause")
      if (
        ['this', 'that'].includes(curr.lower) &&
        (!prev || ['and', 'but', 'yet', 'so', 'because', 'when', 'while', 'which', 'where', 'that', 'therefore', 'however', 'thus', 'first', 'second', 'furthermore', 'moreover'].includes(prev.lower) || i === 0 || rawText.slice(Math.max(0, curr.startIndex - 3), curr.startIndex).includes(',')) &&
        svaVerb
      ) {
        const afterSva = words[words.indexOf(svaVerb) + 1];
        const nounFollowedByVerb = afterSva && ['is', 'are', 'was', 'were', 'has', 'have', 'had', 'can', 'could', 'will', 'would', 'should', 'may', 'might', 'must'].includes(afterSva.lower);
        if (!nounFollowedByVerb && ['are', 'were', 'have', 'do', "don't"].includes(svaVerb.lower)) {
          const map: Record<string, string> = { are: 'is', were: 'was', have: 'has', do: 'does', "don't": "doesn't" };
          const corr = `${curr.text} ${svaMidText}${map[svaVerb.lower]}`;
          const orig = rawText.slice(curr.startIndex, svaVerb.endIndex);
          findings.push({
            id: `int-demsva1-${curr.startIndex}`,
            startIndex: curr.startIndex,
            endIndex: svaVerb.endIndex,
            originalPhrase: orig,
            correction: corr,
            category: 'Grammar',
            subRule: 'Subject-Verb Agreement (Singular Pronoun)',
            severity: 'error',
            confidence: 'high',
            findingSource: 'rule',
            explanation: isRu
              ? `Указательное местоимение «${curr.text}» в роли подлежащего требует глагола единственного числа: «${corr}».`
              : `Singular pronoun "${curr.text}" requires "${map[svaVerb.lower]}": "${corr}".`,
            whyIncorrect: isRu ? 'Глагол множественного числа после местоимения в ед. числе.' : 'Plural verb used with singular demonstrative pronoun.',
            ieltsImpact: isRu ? 'Ошибка согласования подлежащего и сказуемого.' : 'Subject-verb agreement error.',
            improvementTip: isRu ? 'После "this / that" используйте is/was/has/does или глагол с -s.' : 'Use singular verbs after "this" or "that".',
            alternatives: [corr],
            learningTopic: 'Subject-Verb Agreement',
            sentenceIndex: sen.index,
          });
        } else if (
          !nounFollowedByVerb &&
          ['lead', 'cause', 'create', 'reduce', 'increase', 'decrease', 'improve', 'allow', 'enable', 'provide', 'show', 'mean', 'affect', 'harm', 'damage', 'help', 'make', 'require', 'demonstrate', 'suggest'].includes(svaVerb.lower) &&
          (svaVerb.pos === 'VERB' || (afterSva && ['to', 'in', 'a', 'an', 'the', 'more', 'less', 'lower', 'higher'].includes(afterSva.lower)))
        ) {
          const corr = `${curr.text} ${svaMidText}${toThirdPersonSingular(svaVerb.lower)}`;
          const orig = rawText.slice(curr.startIndex, svaVerb.endIndex);
          findings.push({
            id: `int-demsva2-${curr.startIndex}`,
            startIndex: curr.startIndex,
            endIndex: svaVerb.endIndex,
            originalPhrase: orig,
            correction: corr,
            category: 'Grammar',
            subRule: 'Subject-Verb Agreement (Missing -s)',
            severity: 'error',
            confidence: 'high',
            findingSource: 'rule',
            explanation: isRu
              ? `В Present Simple после «${curr.text}» глагол требует окончания -s: «${corr}».`
              : `Add third-person singular "-s" after "${curr.text}": "${corr}".`,
            whyIncorrect: isRu ? 'Пропущено окончание -s в 3-м лице единственного числа.' : 'Missing -s ending after singular demonstrative subject.',
            ieltsImpact: isRu ? 'Снижает Grammatical Range and Accuracy.' : 'Reduces Grammatical Accuracy.',
            improvementTip: isRu ? 'Проверяйте окончание -s после "this / that" ("this leads to", "this causes").' : 'Write "this leads to" / "this causes".',
            alternatives: [corr],
            learningTopic: 'Subject-Verb Agreement',
            sentenceIndex: sen.index,
          });
        }
      }

      // (vii) Plural Noun Subject + Singular Verb ("many people thinks", "children often checks", "employees who works")
      if (isPluralNounToken(curr) && svaVerb) {
        const precededBySingularOf =
          (prev?.lower === 'of' && prev2 && SINGULAR_HEAD_OF_PHRASES.has(prev2.lower)) ||
          (prev?.lower === 'the' && prev2?.lower === 'of' && i >= 3 && SINGULAR_HEAD_OF_PHRASES.has(words[i - 3].lower)) ||
          (prev?.lower === 'there' || (prev2?.lower === 'there'));

        const nextIsCopulaOrAux = ['is', 'was', 'has', 'does', "doesn't"].includes(svaVerb.lower);
        const nextIsSingularVerb =
          !nextIsCopulaOrAux &&
          (svaVerb.pos === 'VERB' || PRESENT_BASE_VERBS_SVA.has(stripThirdPersonS(svaVerb.lower))) &&
          !SINGULAR_ENDING_IN_S.has(svaVerb.lower) &&
          svaVerb.lower.endsWith('s') &&
          PRESENT_BASE_VERBS_SVA.has(stripThirdPersonS(svaVerb.lower));

        const prevIsPrepositionNotAfter = prev && ['for', 'with', 'without', 'among', 'between', 'from', 'by', 'against', 'about', 'of', 'into', 'like'].includes(prev.lower);

        if (!precededBySingularOf && !prevIsPrepositionNotAfter && (nextIsCopulaOrAux || nextIsSingularVerb)) {
          const orig = rawText.slice(curr.startIndex, svaVerb.endIndex);
          const corrVerb = stripThirdPersonS(svaVerb.lower);
          const corr = `${curr.text} ${svaMidText}${corrVerb}`;
          findings.push({
            id: `int-plsva-${curr.startIndex}`,
            startIndex: curr.startIndex,
            endIndex: svaVerb.endIndex,
            originalPhrase: orig,
            correction: corr,
            category: 'Grammar',
            subRule: 'Subject-Verb Agreement (Plural Subject + Singular Verb)',
            severity: 'error',
            confidence: 'high',
            findingSource: 'rule',
            explanation: isRu
              ? `Подлежащее «${curr.text}» стоит во множественном числе и требует глагола без -s (или are/were/have): «${corr}».`
              : `Plural subject "${curr.text}" requires a plural verb form: "${corr}".`,
            whyIncorrect: isRu ? 'Глагол единственного числа использован с подлежащим во множественном числе.' : 'Singular verb form paired with plural subject.',
            ieltsImpact: isRu ? 'Систематические ошибки согласования удерживают Grammar на Band 5.0–6.0.' : 'Subject-verb disagreement restricts Grammar to Band 5.0–6.0.',
            improvementTip: isRu ? 'Проверяйте число главного слова подлежащего перед выбором формы глагола.' : 'Match verb agreement to the plural head noun.',
            alternatives: [corr],
            learningTopic: 'Subject-Verb Agreement',
            sentenceIndex: sen.index,
          });
        } else if (
          !precededBySingularOf &&
          ['who', 'which', 'that'].includes(next.lower) &&
          !rawText.slice(curr.endIndex, next.startIndex).includes(',') &&
          next2 &&
          !SINGULAR_ENDING_IN_S.has(next2.lower) &&
          (next2.lower.endsWith('s') || ['is', 'was', 'has', 'does'].includes(next2.lower)) &&
          PRESENT_BASE_VERBS_SVA.has(stripThirdPersonS(next2.lower))
        ) {
          // Plural noun + relative pronoun + -s verb ("employees who works")
          const orig = rawText.slice(curr.startIndex, next2.endIndex);
          const corr = `${curr.text} ${next.text} ${stripThirdPersonS(next2.lower)}`;
          findings.push({
            id: `int-relsva-${curr.startIndex}`,
            startIndex: curr.startIndex,
            endIndex: next2.endIndex,
            originalPhrase: orig,
            correction: corr,
            category: 'Grammar',
            subRule: 'Relative Clause Subject-Verb Agreement',
            severity: 'error',
            confidence: 'high',
            findingSource: 'rule',
            explanation: isRu
              ? `В определительном придаточном глагол согласуется со множественным словом «${curr.text}», поэтому -s не нужно: «${corr}».`
              : `Verb in relative clause agrees with plural antecedent "${curr.text}": "${corr}".`,
            whyIncorrect: isRu ? 'Глагол в придаточном предложении после who/which не согласован со множественным числом.' : 'Relative clause verb disagrees with plural antecedent.',
            ieltsImpact: isRu ? 'Снижает точность сложных предложений (Grammatical Range and Accuracy).' : 'Reduces accuracy in complex relative clauses.',
            improvementTip: isRu ? 'После "people who / companies which" ставьте глагол множественного числа.' : 'Use plural verbs in relative clauses modifying plural nouns.',
            alternatives: [corr],
            learningTopic: 'Relative Clauses & Agreement',
            sentenceIndex: sen.index,
          });
        }
      }

      // (viii) Clear Singular Noun Subject + Plural/Base Verb ("remote work also cause", "technology provide", "excessive use damage")
      const singularSubjectAllowedWithoutDet =
        (i === 0 || rawText.slice(Math.max(0, curr.startIndex - 3), curr.startIndex).includes(',') || ['because', 'although', 'though', 'while', 'whereas', 'yet', 'and', 'but', 'so', 'since', 'when', 'if', 'that'].includes(prev?.lower ?? '') || (prev && ['excessive', 'modern', 'remote', 'online', 'public', 'urban', 'digital', 'daily', 'rapid', 'economic', 'social', 'human'].includes(prev.lower))) &&
        ['technology', 'society', 'education', 'pollution', 'unemployment', 'internet', 'use', 'usage', 'work', 'situation', 'population', 'environment', 'communication', 'crime', 'traffic', 'poverty', 'health', 'media'].includes(curr.lower);

      if (
        ((prev && ['the', 'a', 'an', 'this', 'that', 'each', 'every', 'remote', 'online', 'modern', 'public', 'urban', 'excessive', 'digital'].includes(prev.lower)) || singularSubjectAllowedWithoutDet) &&
        (curr.pos === 'NOUN' || ['technology', 'situation', 'use', 'work', 'society', 'pollution', 'education'].includes(curr.lower)) &&
        !isPluralNounToken(curr) &&
        !['lot', 'number', 'couple', 'majority', 'minority', 'variety', 'group', 'pair', 'series', 'rest', 'half', 'percent', 'percentage'].includes(curr.lower) &&
        prev2?.lower !== 'and' &&
        svaVerb
      ) {
        const isCompoundWithAndBefore = i >= 2 && words.slice(Math.max(0, i - 3), i).some((w) => w.lower === 'and');
        const isSubjunctive = i >= 2 && words.slice(Math.max(0, i - 4), i).some((w) => ['suggest', 'suggests', 'recommend', 'recommends', 'essential', 'important', 'vital', 'necessary'].includes(w.lower));

        if (!isCompoundWithAndBefore && !isSubjunctive) {
          if (['are', 'were', 'have', 'do', "don't"].includes(svaVerb.lower)) {
            const map: Record<string, string> = { are: 'is', were: 'was', have: 'has', do: 'does', "don't": "doesn't" };
            const corr = `${curr.text} ${svaMidText}${map[svaVerb.lower]}`;
            const orig = rawText.slice(curr.startIndex, svaVerb.endIndex);
            findings.push({
              id: `int-sgsva1-${curr.startIndex}`,
              startIndex: curr.startIndex,
              endIndex: svaVerb.endIndex,
              originalPhrase: orig,
              correction: corr,
              category: 'Grammar',
              subRule: 'Subject-Verb Agreement (Singular Subject + Plural Verb)',
              severity: 'error',
              confidence: 'high',
              findingSource: 'rule',
              explanation: isRu
                ? `Подлежащее в единственном числе «${curr.text}» требует глагола единственного числа: «${corr}».`
                : `Singular subject "${curr.text}" requires "${map[svaVerb.lower]}": "${corr}".`,
              whyIncorrect: isRu ? 'Глагол множественного числа использован при подлежащем в единственном числе.' : 'Plural verb used after singular subject.',
              ieltsImpact: isRu ? 'Нарушение согласования ограничивает Grammatical Accuracy.' : 'Agreement error under Grammatical Range and Accuracy.',
              improvementTip: isRu ? 'Проверяйте согласование существительных в единственном числе и неисчисляемых (work has, population is).' : 'Use singular verbs (is/was/has/does) after singular or uncountable subjects.',
              alternatives: [corr],
              learningTopic: 'Subject-Verb Agreement',
              sentenceIndex: sen.index,
            });
          } else if (
            PURE_BASE_VERBS.has(svaVerb.lower) ||
            (['cause', 'lead', 'show', 'help', 'make', 'create', 'reduce', 'increase', 'damage', 'harm', 'provide', 'need', 'affect', 'bring', 'produce', 'require', 'suffer'].includes(svaVerb.lower) &&
              (svaVerb.pos === 'VERB' || advMiddle !== undefined || words[words.indexOf(svaVerb) + 1]?.lower === 'several' || words[words.indexOf(svaVerb) + 1]?.lower === 'the' || words[words.indexOf(svaVerb) + 1]?.lower === 'a' || words[words.indexOf(svaVerb) + 1]?.lower === 'to'))
          ) {
            if (
              !['cost', 'cut', 'put', 'let', 'set', 'hit', 'read'].includes(svaVerb.lower) &&
              !['can', 'could', 'will', 'would', 'should', 'may', 'might', 'must', 'to', 'do', 'does', 'did'].includes(prev2?.lower ?? '')
            ) {
              const corr = `${curr.text} ${svaMidText}${toThirdPersonSingular(svaVerb.lower)}`;
              const orig = rawText.slice(curr.startIndex, svaVerb.endIndex);
              findings.push({
                id: `int-sgsva2-${curr.startIndex}`,
                startIndex: curr.startIndex,
                endIndex: svaVerb.endIndex,
                originalPhrase: orig,
                correction: corr,
                category: 'Grammar',
                subRule: 'Subject-Verb Agreement (Missing -s)',
                severity: 'error',
                confidence: advMiddle || PURE_BASE_VERBS.has(svaVerb.lower) ? 'high' : 'medium',
                findingSource: 'rule',
                explanation: isRu
                  ? `Существительное «${curr.text}» в единственном числе требует глагола с -s (или формы прошедшего времени): «${corr}».`
                  : `Singular subject "${curr.text}" requires "-s" in Present Simple (or past tense): "${corr}".`,
                whyIncorrect: isRu ? 'Отсутствует маркер 3-го лица ед. числа или форма прошедшего времени.' : 'Missing 3rd-person singular inflection.',
                ieltsImpact: isRu ? 'Снижает точность базовых предложений.' : 'Reduces grammatical accuracy.',
                improvementTip: isRu ? 'Не забывайте окончание -s у глаголов после подлежащего в ед. числе.' : 'Check 3rd-person singular -s endings.',
                alternatives: [corr],
                learningTopic: 'Subject-Verb Agreement',
                sentenceIndex: sen.index,
              });
            }
          }
        }
      }

      // (ix) Indefinite Pronouns + Plural/Base Verb ("everyone have", "someone are")
      if (['everyone', 'everybody', 'someone', 'somebody', 'anyone', 'anybody', 'nobody', 'everything', 'nothing'].includes(curr.lower) && svaVerb) {
        if (['are', 'were', 'have', 'do', "don't"].includes(svaVerb.lower) || (PURE_BASE_VERBS.has(svaVerb.lower) && svaVerb.pos === 'VERB')) {
          const map: Record<string, string> = { are: 'is', were: 'was', have: 'has', do: 'does', "don't": "doesn't" };
          const fixedVerb = map[svaVerb.lower] ?? toThirdPersonSingular(svaVerb.lower);
          const corr = `${curr.text} ${svaMidText}${fixedVerb}`;
          const orig = rawText.slice(curr.startIndex, svaVerb.endIndex);
          findings.push({
            id: `int-indef-${curr.startIndex}`,
            startIndex: curr.startIndex,
            endIndex: svaVerb.endIndex,
            originalPhrase: orig,
            correction: corr,
            category: 'Grammar',
            subRule: 'Indefinite Pronoun Agreement',
            severity: 'error',
            confidence: 'high',
            findingSource: 'rule',
            explanation: isRu
              ? `Неопределённое местоимение «${curr.text}» всегда согласуется как единственное число: «${corr}».`
              : `Indefinite pronoun "${curr.text}" takes a singular verb: "${corr}".`,
            whyIncorrect: isRu ? 'После everyone/someone/everything поставлен глагол множественного числа.' : 'Plural verb used with singular indefinite pronoun.',
            ieltsImpact: isRu ? 'Ошибка согласования в Grammatical Range and Accuracy.' : 'Agreement error affecting Grammatical Accuracy.',
            improvementTip: isRu ? 'Everyone / someone / nobody / everything всегда требуют глагола в ед. числе (is/has/needs).' : 'Treat everyone/someone/everything as singular.',
            alternatives: [corr],
            learningTopic: 'Subject-Verb Agreement',
            sentenceIndex: sen.index,
          });
        }
      }
    }

    // 3c. Historical Task 1 using present tense after past year marker
    if (isHistoricalTask1 && /\b(?:in|by|from|between)\s+(?:18\d{2}|19\d{2}|20(?:0\d|1\d|2[0-3]))\b/i.test(sen.text)) {
      const presentMatch = /\b(rises|increases|grows|falls|declines|drops|accounts|shows|is|are|has|have)\b/i.exec(sen.text);
      if (presentMatch && presentMatch.index !== undefined) {
        const lowerVerb = presentMatch[1].toLowerCase();
        const isIntroShow = lowerVerb === 'shows' && sen.index === 0;
        if (!isIntroShow) {
          const pastMap: Record<string, string> = {
            rises: 'rose',
            increases: 'increased',
            grows: 'grew',
            falls: 'fell',
            declines: 'declined',
            drops: 'dropped',
            accounts: 'accounted',
            shows: 'showed',
            is: 'was',
            are: 'were',
            has: 'had',
            have: 'had',
          };
          const pastForm = preserveCase(presentMatch[1], pastMap[lowerVerb] ?? presentMatch[1]);
          const absStart = sen.startIndex + presentMatch.index;
          findings.push({
            id: `int-tense-${sen.index}`,
            startIndex: absStart,
            endIndex: absStart + presentMatch[1].length,
            originalPhrase: presentMatch[1],
            correction: pastForm,
            category: 'Grammar',
            subRule: 'Past Tense Consistency (Historical Data)',
            severity: 'error',
            confidence: 'medium',
            findingSource: 'model',
            explanation: isRu
              ? `В предложении указан завершённый период в прошлом — требуется Past Simple («${pastForm}» вместо «${presentMatch[1]}»).`
              : `This sentence references a completed past timeframe; use Past Simple ("${pastForm}" instead of "${presentMatch[1]}").`,
            whyIncorrect: isRu ? 'Использовано настоящее время при описании данных за прошлые годы.' : 'Present tense used for historical data.',
            ieltsImpact: isRu ? 'Смешение времён в Task 1 не даёт подняться выше Band 6.0 по Grammar.' : 'Tense inconsistency caps Task 1 Grammar around Band 6.0.',
            improvementTip: isRu ? 'Если все годы на графике в прошлом, держите весь основной отчёт в Past Simple (кроме первого предложения-вступления).' : 'Use Past Simple consistently for all past reference years.',
            alternatives: [pastForm],
            learningTopic: 'Tense Consistency in Task 1',
            sentenceIndex: sen.index,
          });
        }
      }
    }

    // 3d. Subordinate clause fragment ("Because traffic is bad.")
    if (
      /^(Because|Although|Though|Whereas|Unless|Since)\b/.test(sen.text) &&
      !sen.text.includes(',') &&
      sen.wordCount <= 12
    ) {
      findings.push({
        id: `int-frag-${sen.index}`,
        startIndex: sen.startIndex,
        endIndex: Math.min(sen.endIndex, sen.startIndex + Math.min(sen.text.length, 48)),
        originalPhrase: sen.text.slice(0, Math.min(sen.text.length, 48)),
        correction: `${sen.text.replace(/[.!?]$/, '')}, [add main clause].`,
        category: 'Sentence Structure',
        subRule: 'Subordinate Clause Fragment',
        severity: 'error',
        confidence: 'medium',
        findingSource: 'model',
        explanation: isRu
          ? 'Предложение начинается с подчинительного союза, но не содержит завершённой главной части (fragment).'
          : 'Sentence starts with a subordinating conjunction without a complete independent main clause (fragment).',
        whyIncorrect: isRu ? 'Неполное придаточное предложение оформлено как самостоятельное.' : 'Dependent clause punctuated as a full sentence.',
        ieltsImpact: isRu ? 'Снижает контроль сложных синтаксических структур (Grammar).' : 'Sentence fragments hurt Grammatical Range and Accuracy.',
        improvementTip: isRu ? 'Присоедините придаточное причины/уступки к главному предложению через запятую.' : 'Attach the subordinate clause to a complete main clause.',
        alternatives: ['Combine with the preceding sentence using a comma.'],
        learningTopic: 'Complex Sentence Structure',
        sentenceIndex: sen.index,
      });
    }

    // 3e. Verbless fragment (sentence >= 6 words with no finite verb, excluding letter salutations/sign-offs)
    const isLetterSalutationOrSignoff =
      options.format === 'general' &&
      options.taskNumber === 1 &&
      (sen.index === 0 || sen.index >= doc.sentences.length - 2 || /^(dear|yours|best|kind|warm)\b/i.test(sen.text));

    if (!isLetterSalutationOrSignoff && sen.wordCount >= 6 && !sen.hasFiniteVerb) {
      findings.push({
        id: `int-noverb-${sen.index}`,
        startIndex: sen.startIndex,
        endIndex: Math.min(sen.endIndex, sen.startIndex + Math.min(sen.text.length, 52)),
        originalPhrase: sen.text.slice(0, Math.min(sen.text.length, 52)),
        correction: '[add finite verb to complete clause]',
        category: 'Sentence Structure',
        subRule: 'Missing Main Verb (Fragment)',
        severity: 'error',
        confidence: 'medium',
        findingSource: 'model',
        explanation: isRu
          ? 'В предложении отсутствует основное сказуемое (финитный глагол) — конструкция грамматически не завершена.'
          : 'This sentence lacks a finite main verb, making it an incomplete fragment.',
        whyIncorrect: isRu ? 'Номинативная фраза оформлена как самостоятельное предложение без глагола.' : 'Sentence lacks a main finite verb.',
        ieltsImpact: isRu ? 'Неполные предложения ограничивают Grammar на уровне Band 5.0–5.5.' : 'Fragments restrict Grammatical Range and Accuracy.',
        improvementTip: isRu ? 'Убедитесь, что в каждом предложении есть подлежащее и сказуемое в личной форме.' : 'Ensure every sentence contains an explicit subject and finite verb.',
        alternatives: ['Connect this noun phrase to the previous sentence or add a main verb.'],
        learningTopic: 'Sentence Completeness',
        sentenceIndex: sen.index,
      });
    }

    // 3f. General Comma Splice (two independent clauses joined only by a comma without coordinator/subordinator/relative)
    const commaMatch = /,\s+(I|you|he|she|it|we|they|there)\s+(is|are|was|were|has|have|had|can|could|will|would|should|may|might|must|do|does|did|make|makes|made|help|helps|helped|give|gives|gave|show|shows|showed|create|creates|created|cause|causes|caused|need|needs|needed|become|becomes|became|remain|remains|remained)\b/i.exec(
      sen.text
    );
    if (commaMatch && commaMatch.index !== undefined) {
      const beforeComma = sen.text.slice(0, commaMatch.index).trim();
      const startsWithSubordOrPrepOrLinker =
        /^(Although|Though|Even though|Because|Since|While|Whereas|When|Whenever|If|Unless|Until|Once|After|Before|Despite|In spite of|Without|With|For|In|On|At|By|To|From|Overall|However|Therefore|Moreover|Furthermore|Nevertheless|Consequently|First|Firstly|Second|Secondly|Finally|In conclusion|As a result|To illustrate)\b/i.test(
          beforeComma
        );
      const beforeHasFiniteVerb =
        /\b(is|are|was|were|has|have|had|can|could|will|would|should|may|might|must|do|does|did|make|makes|made|help|helps|helped|work|works|worked|rose|fell|grew|increased|decreased|declined|showed|created|caused|needed|provided|saved|allowed)\b/i.test(
          beforeComma
        );
      // Exclude ", where/which/and/but" or tag questions or ", I believe/think" after short fronting
      if (!startsWithSubordOrPrepOrLinker && beforeHasFiniteVerb && beforeComma.split(/\s+/).length >= 4) {
        const absStart = sen.startIndex + commaMatch.index;
        const orig = commaMatch[0];
        const corr = `; ${orig.slice(1).trim()}`;
        findings.push({
          id: `int-csplice-${absStart}`,
          startIndex: absStart,
          endIndex: absStart + orig.length,
          originalPhrase: orig,
          correction: corr,
          category: 'Punctuation',
          subRule: 'Comma Splice Between Independent Clauses',
          severity: 'error',
          confidence: 'medium',
          findingSource: 'model',
          explanation: isRu
            ? `Два самостоятельных предложения соединены только запятой («${orig}»). Поставьте точку с запятой, точку или добавьте союз (and / while / which).`
            : `Two independent clauses are joined only by a comma ("${orig}"). Use a semicolon, period, or conjunction.`,
          whyIncorrect: isRu ? 'Склейка двух независимых грамматических основ через запятую.' : 'Comma splice separating two complete clauses.',
          ieltsImpact: isRu ? 'Ошибки пунктуации границ предложений не позволяют получить Band 7.0+ за Grammar.' : 'Comma splices keep Grammatical Range and Accuracy below Band 7.0.',
          improvementTip: isRu ? 'Разделяйте независимые основы точкой или союзами (and, whereas, which).' : 'Separate independent clauses with a period, semicolon, or conjunction.',
          alternatives: [corr, `, which ${commaMatch[2]}`, `. ${commaMatch[1]} ${commaMatch[2]}`],
          learningTopic: 'Punctuation & Sentence Boundaries',
          sentenceIndex: sen.index,
        });
      }
    }
  }

  return findings;
}

function lemmatizeSimpleIng(ingWord: string): string {
  const stem = ingWord.slice(0, -3);
  if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
    return stem.slice(0, -1);
  }
  return stem;
}

function preserveCase(template: string, replacement: string): string {
  if (!template || !replacement) return replacement;
  if (template[0] === template[0].toUpperCase() && template[0] !== template[0].toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}
