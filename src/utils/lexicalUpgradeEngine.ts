export interface LexicalSuggestionOption {
  phraseEn: string;
  registerNote: string;
  bandBoost: string;
}

export interface LexicalUpgradeRule {
  id: string;
  target: string;
  category: 'adj' | 'verb' | 'noun' | 'phrase' | 'task1';
  suggestions: LexicalSuggestionOption[];
}

export interface ActiveLexicalMatch {
  ruleId: string;
  matchedText: string;
  start: number;
  end: number;
  category: LexicalUpgradeRule['category'];
  suggestions: LexicalSuggestionOption[];
}

export interface RepeatedWordStat {
  word: string;
  count: number;
  firstStart: number;
  firstEnd: number;
  hasUpgrade: boolean;
}

export interface LexicalVarietyReport {
  totalWords: number;
  uniqueWords: number;
  uniqueRatioPercent: number;
  lexicalVarietyScore: number;
  bandEstimate: '—' | 'Band 5.5' | 'Band 6.0–6.5' | 'Band 7.0–7.5' | 'Band 8.0+';
  bandTier: 'empty' | 'basic' | 'developing' | 'strong' | 'band8';
  academicLexisCount: number;
  repeatedWords: RepeatedWordStat[];
  upgradeOpportunities: ActiveLexicalMatch[];
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'while', 'where',
  'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'as', 'into', 'about', 'over',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
  'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must',
  'this', 'that', 'these', 'those', 'it', 'its', 'they', 'them', 'their', 'theirs',
  'he', 'him', 'his', 'she', 'her', 'hers', 'we', 'us', 'our', 'ours', 'you', 'your', 'yours', 'i', 'my', 'me',
  'who', 'whom', 'whose', 'which', 'what', 'there', 'here', 'not', 'no', 'nor', 'so', 'than', 'too',
  'also', 'just', 'only', 'even', 'such', 'more', 'most', 'some', 'any', 'each', 'every', 'all', 'both',
]);

const ACADEMIC_SIGNAL_WORDS = new Set([
  'substantially', 'considerably', 'exponentially', 'predominantly', 'consequently', 'furthermore',
  'nevertheless', 'nonetheless', 'conversely', 'albeit', 'whereas', 'mitigate', 'alleviate', 'exacerbate',
  'ameliorate', 'substantiate', 'corroborate', 'contend', 'advocate', 'implement', 'allocate',
  'facilitate', 'foster', 'undermine', 'jeopardize', 'detrimental', 'beneficial', 'indispensable',
  'paramount', 'pivotal', 'ubiquitous', 'prevalent', 'inevitable', 'sustainable', 'feasible',
  'lucrative', 'prohibitive', 'disparity', 'phenomenon', 'ramification', 'implication', 'proliferation',
  'trajectory', 'fluctuate', 'plateau', 'plummet', 'surge', 'overtake', 'outweigh', 'comprehensive',
  'contemporary', 'empirical', 'coherent', 'pragmatic', 'versatile', 'robust', 'stringent',
  'incentivize', 'prioritize', 'culminate', 'accelerate', 'diminish', 'stabilize',
]);

export const BAND8_LEXICAL_UPGRADES: LexicalUpgradeRule[] = [
  // Multi-word common Band 5-6 phrases & Central Asia ESL calques first (matched before single words)
  {
    id: 'from_one_hand',
    target: 'from one hand',
    category: 'phrase',
    suggestions: [
      { phraseEn: 'on the one hand', registerNote: 'Standard IELTS paired contrast', bandBoost: '+1.0 CC/LR' },
      { phraseEn: 'from one perspective', registerNote: 'Formal analytical framing', bandBoost: '+1.0 LR' },
      { phraseEn: 'admittedly', registerNote: 'Concise concession opener', bandBoost: '+1.0 CC' },
    ],
  },
  {
    id: 'a_lot_of',
    target: 'a lot of',
    category: 'phrase',
    suggestions: [
      { phraseEn: 'a substantial number of', registerNote: 'Countable academic nouns', bandBoost: '+1.0 LR' },
      { phraseEn: 'a considerable amount of', registerNote: 'Uncountable nouns / Task 1', bandBoost: '+1.0 LR' },
      { phraseEn: 'numerous', registerNote: 'Crisp formal quantifier', bandBoost: '+0.5 LR' },
      { phraseEn: 'widespread', registerNote: 'Phenomena, trends & habits', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'more_and_more',
    target: 'more and more',
    category: 'phrase',
    suggestions: [
      { phraseEn: 'increasingly', registerNote: 'Concise C1 adverb', bandBoost: '+1.0 LR' },
      { phraseEn: 'a growing proportion of', registerNote: 'Ideal before people/citizens', bandBoost: '+1.0 LR' },
      { phraseEn: 'progressively more', registerNote: 'Gradual trend emphasis', bandBoost: '+0.5 LR' },
    ],
  },
  {
    id: 'go_up',
    target: 'go up',
    category: 'task1',
    suggestions: [
      { phraseEn: 'climb steadily', registerNote: 'Task 1 · moderate upward trend', bandBoost: '+1.0 LR' },
      { phraseEn: 'surge sharply', registerNote: 'Task 1 · rapid increase', bandBoost: '+1.0 LR' },
      { phraseEn: 'rise noticeably', registerNote: 'Neutral academic reporting', bandBoost: '+0.5 LR' },
    ],
  },
  {
    id: 'go_down',
    target: 'go down',
    category: 'task1',
    suggestions: [
      { phraseEn: 'decline steadily', registerNote: 'Task 1 · sustained drop', bandBoost: '+1.0 LR' },
      { phraseEn: 'plummet', registerNote: 'Task 1 · steep fall', bandBoost: '+1.0 LR' },
      { phraseEn: 'contract modestly', registerNote: 'Economic / statistical decrease', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'stay_the_same',
    target: 'stay the same',
    category: 'task1',
    suggestions: [
      { phraseEn: 'remain relatively stable', registerNote: 'Task 1 · flat trend', bandBoost: '+1.0 LR' },
      { phraseEn: 'plateau', registerNote: 'Task 1 · level off after growth', bandBoost: '+1.0 LR' },
      { phraseEn: 'hold steady', registerNote: 'Concise chart commentary', bandBoost: '+0.5 LR' },
    ],
  },
  {
    id: 'because_of',
    target: 'because of',
    category: 'phrase',
    suggestions: [
      { phraseEn: 'owing to', registerNote: 'Formal cause marker', bandBoost: '+0.5 LR' },
      { phraseEn: 'as a consequence of', registerNote: 'Clear causal link', bandBoost: '+1.0 CC' },
      { phraseEn: 'attributable to', registerNote: 'Analytical root cause', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'in_conclusion',
    target: 'in conclusion',
    category: 'phrase',
    suggestions: [
      { phraseEn: 'to conclude', registerNote: 'Clean, natural closing', bandBoost: '+0.5 CC' },
      { phraseEn: 'in light of these arguments', registerNote: 'Synthesizes preceding body', bandBoost: '+1.0 CC' },
      { phraseEn: 'ultimately', registerNote: 'Decisive stance summary', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'for_example',
    target: 'for example',
    category: 'phrase',
    suggestions: [
      { phraseEn: 'for instance', registerNote: 'Natural formal variation', bandBoost: '+0.5 CC' },
      { phraseEn: 'a compelling illustration is', registerNote: 'Stronger Task 2 lead-in', bandBoost: '+1.0 LR' },
      { phraseEn: 'to illustrate this point', registerNote: 'Cohesive topic support', bandBoost: '+1.0 CC' },
    ],
  },
  // High-frequency Band 5-6 adjectives & adverbs
  {
    id: 'very',
    target: 'very',
    category: 'adj',
    suggestions: [
      { phraseEn: 'considerably', registerNote: 'Measured academic degree', bandBoost: '+1.0 LR' },
      { phraseEn: 'remarkably', registerNote: 'Notable contrast or quality', bandBoost: '+1.0 LR' },
      { phraseEn: 'exceedingly', registerNote: 'Formal emphasis before adj.', bandBoost: '+1.0 LR' },
      { phraseEn: 'profoundly', registerNote: 'Impact, influence & change', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'good',
    target: 'good',
    category: 'adj',
    suggestions: [
      { phraseEn: 'beneficial', registerNote: 'Outcomes, policies & habits', bandBoost: '+1.0 LR' },
      { phraseEn: 'advantageous', registerNote: 'Strategic or practical gain', bandBoost: '+1.0 LR' },
      { phraseEn: 'commendable', registerNote: 'Efforts, initiatives & reforms', bandBoost: '+1.0 LR' },
      { phraseEn: 'viable', registerNote: 'Practical solutions & plans', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'bad',
    target: 'bad',
    category: 'adj',
    suggestions: [
      { phraseEn: 'detrimental', registerNote: 'Harmful to health / society', bandBoost: '+1.0 LR' },
      { phraseEn: 'adverse', registerNote: 'Effects, trends & consequences', bandBoost: '+1.0 LR' },
      { phraseEn: 'counterproductive', registerNote: 'Policies backfiring in practice', bandBoost: '+1.0 LR' },
      { phraseEn: 'unsustainable', registerNote: 'Environmental / economic strain', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'important',
    target: 'important',
    category: 'adj',
    suggestions: [
      { phraseEn: 'vital', registerNote: 'Essential role or component', bandBoost: '+0.5 LR' },
      { phraseEn: 'indispensable', registerNote: 'Cannot be replaced easily', bandBoost: '+1.0 LR' },
      { phraseEn: 'paramount', registerNote: 'Top priority / urgency', bandBoost: '+1.0 LR' },
      { phraseEn: 'pivotal', registerNote: 'Decisive turning factor', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'big',
    target: 'big',
    category: 'adj',
    suggestions: [
      { phraseEn: 'substantial', registerNote: 'Scale, investment & shifts', bandBoost: '+1.0 LR' },
      { phraseEn: 'pronounced', registerNote: 'Task 1 · clear gap / difference', bandBoost: '+1.0 LR' },
      { phraseEn: 'far-reaching', registerNote: 'Long-term consequences', bandBoost: '+1.0 LR' },
      { phraseEn: 'formidable', registerNote: 'Challenges & obstacles', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'small',
    target: 'small',
    category: 'adj',
    suggestions: [
      { phraseEn: 'marginal', registerNote: 'Task 1 · minimal change/share', bandBoost: '+1.0 LR' },
      { phraseEn: 'negligible', registerNote: 'Statistically insignificant', bandBoost: '+1.0 LR' },
      { phraseEn: 'modest', registerNote: 'Moderate / restrained growth', bandBoost: '+0.5 LR' },
    ],
  },
  {
    id: 'many',
    target: 'many',
    category: 'adj',
    suggestions: [
      { phraseEn: 'numerous', registerNote: 'Academic plural quantifier', bandBoost: '+0.5 LR' },
      { phraseEn: 'a multitude of', registerNote: 'Diverse factors / examples', bandBoost: '+1.0 LR' },
      { phraseEn: 'widespread', registerNote: 'Broadly adopted trends', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'fast',
    target: 'fast',
    category: 'adj',
    suggestions: [
      { phraseEn: 'rapidly', registerNote: 'Pace of change (adverb)', bandBoost: '+0.5 LR' },
      { phraseEn: 'at an unprecedented pace', registerNote: 'Technological / urban shift', bandBoost: '+1.0 LR' },
      { phraseEn: 'exponentially', registerNote: 'Accelerating growth curves', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'cheap',
    target: 'cheap',
    category: 'adj',
    suggestions: [
      { phraseEn: 'cost-effective', registerNote: 'Policies, education & tech', bandBoost: '+1.0 LR' },
      { phraseEn: 'affordable', registerNote: 'Housing, healthcare & access', bandBoost: '+0.5 LR' },
      { phraseEn: 'economically viable', registerNote: 'Long-term public feasibility', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'expensive',
    target: 'expensive',
    category: 'adj',
    suggestions: [
      { phraseEn: 'costly', registerNote: 'Concise formal substitute', bandBoost: '+0.5 LR' },
      { phraseEn: 'prohibitively expensive', registerNote: 'Blocks broad access', bandBoost: '+1.0 LR' },
      { phraseEn: 'financially burdensome', registerNote: 'Strain on families / budgets', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'hard',
    target: 'hard',
    category: 'adj',
    suggestions: [
      { phraseEn: 'challenging', registerNote: 'Neutral academic difficulty', bandBoost: '+0.5 LR' },
      { phraseEn: 'arduous', registerNote: 'Sustained demanding effort', bandBoost: '+1.0 LR' },
      { phraseEn: 'intricate', registerNote: 'Complex policy / social issue', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'easy',
    target: 'easy',
    category: 'adj',
    suggestions: [
      { phraseEn: 'straightforward', registerNote: 'Clear & manageable process', bandBoost: '+1.0 LR' },
      { phraseEn: 'accessible', registerNote: 'Services, data & learning', bandBoost: '+0.5 LR' },
      { phraseEn: 'effortless', registerNote: 'Seamless user experience', bandBoost: '+0.5 LR' },
    ],
  },
  {
    id: 'different',
    target: 'different',
    category: 'adj',
    suggestions: [
      { phraseEn: 'diverse', registerNote: 'Populations, views & backgrounds', bandBoost: '+0.5 LR' },
      { phraseEn: 'distinct', registerNote: 'Clearly separate categories', bandBoost: '+1.0 LR' },
      { phraseEn: 'disparate', registerNote: 'Markedly contrasting groups', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'nowadays',
    target: 'nowadays',
    category: 'phrase',
    suggestions: [
      { phraseEn: 'in contemporary society', registerNote: 'Refined Task 2 opener', bandBoost: '+1.0 LR' },
      { phraseEn: 'in recent decades', registerNote: 'Grounded historical context', bandBoost: '+1.0 LR' },
      { phraseEn: 'at present', registerNote: 'Crisp formal alternative', bandBoost: '+0.5 LR' },
    ],
  },
  // Overused Band 5-6 Verbs
  {
    id: 'think',
    target: 'think',
    category: 'verb',
    suggestions: [
      { phraseEn: 'contend', registerNote: 'Presenting an argued view', bandBoost: '+1.0 LR' },
      { phraseEn: 'maintain', registerNote: 'Firm reasoned position', bandBoost: '+1.0 LR' },
      { phraseEn: 'assert', registerNote: 'Confident thesis statement', bandBoost: '+0.5 LR' },
      { phraseEn: 'reckon', registerNote: 'Avoid in Task 2; use only in Speaking', bandBoost: 'Spk only' },
    ],
  },
  {
    id: 'believe',
    target: 'believe',
    category: 'verb',
    suggestions: [
      { phraseEn: 'advocate', registerNote: 'Supporting a policy / action', bandBoost: '+1.0 LR' },
      { phraseEn: 'remain convinced', registerNote: 'Clear personal stance', bandBoost: '+1.0 LR' },
      { phraseEn: 'posit', registerNote: 'Formal academic argument', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'show',
    target: 'show',
    category: 'verb',
    suggestions: [
      { phraseEn: 'illustrate', registerNote: 'Task 1 charts & Task 2 proof', bandBoost: '+0.5 LR' },
      { phraseEn: 'demonstrate', registerNote: 'Evidence & empirical patterns', bandBoost: '+0.5 LR' },
      { phraseEn: 'underscore', registerNote: 'Emphasizing significance', bandBoost: '+1.0 LR' },
      { phraseEn: 'reveal', registerNote: 'Uncovering hidden trends', bandBoost: '+0.5 LR' },
    ],
  },
  {
    id: 'make',
    target: 'make',
    category: 'verb',
    suggestions: [
      { phraseEn: 'render', registerNote: 'e.g. render transport affordable', bandBoost: '+1.0 LR' },
      { phraseEn: 'generate', registerNote: 'Revenue, jobs & debate', bandBoost: '+0.5 LR' },
      { phraseEn: 'foster', registerNote: 'Trust, innovation & cohesion', bandBoost: '+1.0 LR' },
      { phraseEn: 'compel', registerNote: 'Forcing urgent reform', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'get',
    target: 'get',
    category: 'verb',
    suggestions: [
      { phraseEn: 'acquire', registerNote: 'Skills, qualifications & data', bandBoost: '+1.0 LR' },
      { phraseEn: 'obtain', registerNote: 'Degrees, permits & resources', bandBoost: '+0.5 LR' },
      { phraseEn: 'attain', registerNote: 'Goals, fluency & Band scores', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'give',
    target: 'give',
    category: 'verb',
    suggestions: [
      { phraseEn: 'provide', registerNote: 'Neutral academic baseline', bandBoost: '+0.5 LR' },
      { phraseEn: 'allocate', registerNote: 'Public funds, grants & time', bandBoost: '+1.0 LR' },
      { phraseEn: 'deliver', registerNote: 'Feedback, services & results', bandBoost: '+0.5 LR' },
      { phraseEn: 'confer', registerNote: 'Benefits or advantages upon', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'help',
    target: 'help',
    category: 'verb',
    suggestions: [
      { phraseEn: 'facilitate', registerNote: 'Learning, trade & access', bandBoost: '+1.0 LR' },
      { phraseEn: 'assist', registerNote: 'Clear formal substitute', bandBoost: '+0.5 LR' },
      { phraseEn: 'enable', registerNote: 'Empowering citizens / learners', bandBoost: '+0.5 LR' },
      { phraseEn: 'bolster', registerNote: 'Strengthening local economy', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'use',
    target: 'use',
    category: 'verb',
    suggestions: [
      { phraseEn: 'utilize', registerNote: 'Tools, energy & digital tech', bandBoost: '+0.5 LR' },
      { phraseEn: 'leverage', registerNote: 'Strategic use of AI / data', bandBoost: '+1.0 LR' },
      { phraseEn: 'adopt', registerNote: 'Policies, methods & habits', bandBoost: '+0.5 LR' },
    ],
  },
  {
    id: 'need',
    target: 'need',
    category: 'verb',
    suggestions: [
      { phraseEn: 'require', registerNote: 'Standard academic verb', bandBoost: '+0.5 LR' },
      { phraseEn: 'necessitate', registerNote: 'Urgent systemic measures', bandBoost: '+1.0 LR' },
      { phraseEn: 'warrant', registerNote: 'Deserves attention / investment', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'solve',
    target: 'solve',
    category: 'verb',
    suggestions: [
      { phraseEn: 'address', registerNote: 'Tackling root causes', bandBoost: '+0.5 LR' },
      { phraseEn: 'mitigate', registerNote: 'Reducing severity of harm', bandBoost: '+1.0 LR' },
      { phraseEn: 'remedy', registerNote: 'Correcting structural flaws', bandBoost: '+1.0 LR' },
      { phraseEn: 'alleviate', registerNote: 'Easing pressure / congestion', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'cause',
    target: 'cause',
    category: 'verb',
    suggestions: [
      { phraseEn: 'trigger', registerNote: 'Immediate chain reactions', bandBoost: '+1.0 LR' },
      { phraseEn: 'exacerbate', registerNote: 'Worsening existing issues', bandBoost: '+1.0 LR' },
      { phraseEn: 'give rise to', registerNote: 'Measured causal phrasing', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'improve',
    target: 'improve',
    category: 'verb',
    suggestions: [
      { phraseEn: 'enhance', registerNote: 'Quality, productivity & skills', bandBoost: '+0.5 LR' },
      { phraseEn: 'ameliorate', registerNote: 'Living or working conditions', bandBoost: '+1.0 LR' },
      { phraseEn: 'elevate', registerNote: 'Standards & living quality', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'increase',
    target: 'increase',
    category: 'task1',
    suggestions: [
      { phraseEn: 'surge', registerNote: 'Task 1 · sharp upward jump', bandBoost: '+1.0 LR' },
      { phraseEn: 'escalate', registerNote: 'Costs, tensions & emissions', bandBoost: '+1.0 LR' },
      { phraseEn: 'expand noticeably', registerNote: 'Task 1 · broader growth', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'decrease',
    target: 'decrease',
    category: 'task1',
    suggestions: [
      { phraseEn: 'decline', registerNote: 'Formal academic reduction', bandBoost: '+0.5 LR' },
      { phraseEn: 'diminish', registerNote: 'Gradual weakening / drop', bandBoost: '+1.0 LR' },
      { phraseEn: 'plummet', registerNote: 'Task 1 · steep collapse', bandBoost: '+1.0 LR' },
    ],
  },
  // Overused Band 5-6 Nouns
  {
    id: 'people',
    target: 'people',
    category: 'noun',
    suggestions: [
      { phraseEn: 'individuals', registerNote: 'Personal choice & lifestyle', bandBoost: '+0.5 LR' },
      { phraseEn: 'citizens', registerNote: 'Public policy & civic essays', bandBoost: '+0.5 LR' },
      { phraseEn: 'residents', registerNote: 'Urban & local community topics', bandBoost: '+1.0 LR' },
      { phraseEn: 'the general public', registerNote: 'Broad societal consensus', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'peoples',
    target: 'peoples',
    category: 'noun',
    suggestions: [
      { phraseEn: 'citizens', registerNote: 'Fixes common L1 plural error', bandBoost: '+1.0 GRA/LR' },
      { phraseEn: 'individuals', registerNote: 'Natural uncountable replacement', bandBoost: '+1.0 GRA/LR' },
      { phraseEn: 'many people', registerNote: 'Grammatically accurate plural', bandBoost: '+0.5 GRA' },
    ],
  },
  {
    id: 'thing',
    target: 'thing',
    category: 'noun',
    suggestions: [
      { phraseEn: 'factor', registerNote: 'Contributing cause / element', bandBoost: '+1.0 LR' },
      { phraseEn: 'aspect', registerNote: 'Specific feature of debate', bandBoost: '+0.5 LR' },
      { phraseEn: 'phenomenon', registerNote: 'Notable modern trend', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'things',
    target: 'things',
    category: 'noun',
    suggestions: [
      { phraseEn: 'factors', registerNote: 'Causes & influences', bandBoost: '+1.0 LR' },
      { phraseEn: 'considerations', registerNote: 'Policy / decision trade-offs', bandBoost: '+1.0 LR' },
      { phraseEn: 'priorities', registerNote: 'Core societal goals', bandBoost: '+0.5 LR' },
    ],
  },
  {
    id: 'problem',
    target: 'problem',
    category: 'noun',
    suggestions: [
      { phraseEn: 'challenge', registerNote: 'Balanced academic framing', bandBoost: '+0.5 LR' },
      { phraseEn: 'dilemma', registerNote: 'Two competing trade-offs', bandBoost: '+1.0 LR' },
      { phraseEn: 'predicament', registerNote: 'Severe systemic bind', bandBoost: '+1.0 LR' },
      { phraseEn: 'bottleneck', registerNote: 'Structural growth barrier', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'reason',
    target: 'reason',
    category: 'noun',
    suggestions: [
      { phraseEn: 'underlying cause', registerNote: 'Deeper structural driver', bandBoost: '+1.0 LR' },
      { phraseEn: 'rationale', registerNote: 'Logic behind a policy', bandBoost: '+1.0 LR' },
      { phraseEn: 'catalyst', registerNote: 'Trigger accelerating change', bandBoost: '+1.0 LR' },
    ],
  },
  {
    id: 'result',
    target: 'result',
    category: 'noun',
    suggestions: [
      { phraseEn: 'outcome', registerNote: 'Measured end consequence', bandBoost: '+0.5 LR' },
      { phraseEn: 'ramification', registerNote: 'Complex indirect impact', bandBoost: '+1.0 LR' },
      { phraseEn: 'consequence', registerNote: 'Clear causal effect', bandBoost: '+0.5 LR' },
    ],
  },
  {
    id: 'way',
    target: 'way',
    category: 'noun',
    suggestions: [
      { phraseEn: 'approach', registerNote: 'Methodical policy strategy', bandBoost: '+0.5 LR' },
      { phraseEn: 'mechanism', registerNote: 'Institutional process', bandBoost: '+1.0 LR' },
      { phraseEn: 'avenue', registerNote: 'Pathway to solution', bandBoost: '+1.0 LR' },
    ],
  },
];

const RULE_BY_TARGET = new Map<string, LexicalUpgradeRule>();
for (const rule of BAND8_LEXICAL_UPGRADES) {
  RULE_BY_TARGET.set(rule.target, rule);
}

const MULTI_WORD_RULES = BAND8_LEXICAL_UPGRADES.filter((r) => r.target.includes(' '));

function preserveLeadingCase(original: string, replacement: string): string {
  if (!original || !replacement) return replacement;
  const first = original[0];
  if (first && first === first.toUpperCase() && first !== first.toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

export function formatSuggestionForMatch(originalText: string, phraseEn: string): string {
  return preserveLeadingCase(originalText, phraseEn);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function scanDraftUpgradeMatches(text: string, limit = 14): ActiveLexicalMatch[] {
  if (!text.trim()) return [];
  const matches: ActiveLexicalMatch[] = [];
  const occupiedRanges: Array<{ start: number; end: number }> = [];

  const overlaps = (start: number, end: number) =>
    occupiedRanges.some((r) => start < r.end && end > r.start);

  // 1. Scan multi-word phrases first so e.g. "from one hand" beats single tokens
  for (const rule of MULTI_WORD_RULES) {
    const regex = new RegExp(`\\b${escapeRegExp(rule.target)}\\b`, 'gi');
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      if (!overlaps(start, end)) {
        occupiedRanges.push({ start, end });
        matches.push({
          ruleId: rule.id,
          matchedText: m[0],
          start,
          end,
          category: rule.category,
          suggestions: rule.suggestions,
        });
      }
      if (matches.length >= limit * 2) break;
    }
  }

  // 2. Scan single-word rules
  const wordRegex = /\b[A-Za-z]+(?:'[A-Za-z]+)?\b/g;
  let wm: RegExpExecArray | null;
  while ((wm = wordRegex.exec(text)) !== null) {
    const lower = wm[0].toLowerCase();
    const rule = RULE_BY_TARGET.get(lower);
    if (!rule) continue;
    const start = wm.index;
    const end = start + wm[0].length;
    if (overlaps(start, end)) continue;
    occupiedRanges.push({ start, end });
    matches.push({
      ruleId: rule.id,
      matchedText: wm[0],
      start,
      end,
      category: rule.category,
      suggestions: rule.suggestions,
    });
  }

  return matches
    .sort((a, b) => a.start - b.start)
    .slice(0, limit);
}

export function findActiveWordUpgradeAtCursor(
  text: string,
  selectionStart: number,
  selectionEnd: number
): ActiveLexicalMatch | null {
  if (!text.trim()) return null;
  const safeStart = Math.max(0, Math.min(selectionStart, text.length));
  const safeEnd = Math.max(safeStart, Math.min(selectionEnd, text.length));

  // If user highlighted a span directly, try matching trimmed selection
  if (safeEnd > safeStart && safeEnd - safeStart <= 40) {
    const selectedRaw = text.slice(safeStart, safeEnd);
    const trimmed = selectedRaw.trim().toLowerCase();
    const directRule = RULE_BY_TARGET.get(trimmed);
    if (directRule) {
      const leadingSpaces = selectedRaw.length - selectedRaw.trimStart().length;
      const trailingSpaces = selectedRaw.length - selectedRaw.trimEnd().length;
      return {
        ruleId: directRule.id,
        matchedText: text.slice(safeStart + leadingSpaces, safeEnd - trailingSpaces),
        start: safeStart + leadingSpaces,
        end: safeEnd - trailingSpaces,
        category: directRule.category,
        suggestions: directRule.suggestions,
      };
    }
  }

  // Check if caret sits inside or touching a multi-word phrase match
  for (const rule of MULTI_WORD_RULES) {
    const regex = new RegExp(`\\b${escapeRegExp(rule.target)}\\b`, 'gi');
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      if (safeStart >= start && safeStart <= end) {
        return {
          ruleId: rule.id,
          matchedText: m[0],
          start,
          end,
          category: rule.category,
          suggestions: rule.suggestions,
        };
      }
    }
  }

  // Otherwise locate the English word containing or immediately touching the caret
  const isWordChar = (ch: string | undefined) => Boolean(ch && /[A-Za-z']/.test(ch));
  let probe = safeStart;
  if (!isWordChar(text[probe]) && probe > 0 && isWordChar(text[probe - 1])) {
    probe -= 1;
  }
  if (!isWordChar(text[probe])) {
    return null;
  }

  let wordStart = probe;
  while (wordStart > 0 && isWordChar(text[wordStart - 1])) wordStart--;
  let wordEnd = probe + 1;
  while (wordEnd < text.length && isWordChar(text[wordEnd])) wordEnd++;

  const token = text.slice(wordStart, wordEnd);
  const lower = token.toLowerCase();
  const rule = RULE_BY_TARGET.get(lower);
  if (!rule) return null;

  return {
    ruleId: rule.id,
    matchedText: token,
    start: wordStart,
    end: wordEnd,
    category: rule.category,
    suggestions: rule.suggestions,
  };
}

export function applyLexicalReplacement(
  text: string,
  match: ActiveLexicalMatch,
  chosenPhraseEn: string
): { nextText: string; nextCaretPos: number; appliedPhrase: string } {
  const formatted = preserveLeadingCase(match.matchedText, chosenPhraseEn);
  const before = text.slice(0, match.start);
  const after = text.slice(match.end);
  const nextText = `${before}${formatted}${after}`;
  return {
    nextText,
    nextCaretPos: match.start + formatted.length,
    appliedPhrase: formatted,
  };
}

export function analyzeLexicalVariety(text: string): LexicalVarietyReport {
  const wordRegex = /\b[A-Za-z]+(?:'[A-Za-z]+)?\b/g;
  const tokens: Array<{ lower: string; start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = wordRegex.exec(text)) !== null) {
    tokens.push({
      lower: m[0].toLowerCase(),
      start: m.index,
      end: m.index + m[0].length,
    });
  }

  const totalWords = tokens.length;
  if (totalWords === 0) {
    return {
      totalWords: 0,
      uniqueWords: 0,
      uniqueRatioPercent: 0,
      lexicalVarietyScore: 0,
      bandEstimate: '—',
      bandTier: 'empty',
      academicLexisCount: 0,
      repeatedWords: [],
      upgradeOpportunities: [],
    };
  }

  const uniqueAll = new Set(tokens.map((t) => t.lower));
  const uniqueWords = uniqueAll.size;
  const uniqueRatioPercent = Math.round((uniqueWords / totalWords) * 100);

  // Moving-Average Type-Token Ratio (window = 40 tokens) keeps score fair across 40w..300w essays
  const windowSize = Math.min(40, totalWords);
  let mattrSum = 0;
  let windowCount = 0;
  if (totalWords <= windowSize) {
    mattrSum = uniqueWords / totalWords;
    windowCount = 1;
  } else {
    for (let i = 0; i <= totalWords - windowSize; i++) {
      const sliceSet = new Set<string>();
      for (let j = i; j < i + windowSize; j++) {
        sliceSet.add(tokens[j].lower);
      }
      mattrSum += sliceSet.size / windowSize;
      windowCount += 1;
    }
  }
  const mattr = mattrSum / Math.max(1, windowCount);

  // Academic & sophisticated vocabulary count (unique academic tokens)
  const academicUsed = new Set<string>();
  const contentCounts = new Map<string, { count: number; firstStart: number; firstEnd: number }>();

  for (const tok of tokens) {
    if (ACADEMIC_SIGNAL_WORDS.has(tok.lower)) {
      academicUsed.add(tok.lower);
    }
    if (tok.lower.length >= 3 && !STOP_WORDS.has(tok.lower)) {
      const prev = contentCounts.get(tok.lower);
      if (prev) {
        prev.count += 1;
      } else {
        contentCounts.set(tok.lower, {
          count: 1,
          firstStart: tok.start,
          firstEnd: tok.end,
        });
      }
    }
  }

  const academicLexisCount = academicUsed.size;

  const repeatedWords: RepeatedWordStat[] = [];
  const minRepeatThreshold = totalWords >= 80 ? 3 : 2;
  for (const [word, info] of contentCounts.entries()) {
    if (info.count >= minRepeatThreshold) {
      repeatedWords.push({
        word,
        count: info.count,
        firstStart: info.firstStart,
        firstEnd: info.firstEnd,
        hasUpgrade: RULE_BY_TARGET.has(word),
      });
    }
  }
  repeatedWords.sort((a, b) => {
    if (a.hasUpgrade !== b.hasUpgrade) return a.hasUpgrade ? -1 : 1;
    return b.count - a.count;
  });

  const upgradeOpportunities = scanDraftUpgradeMatches(text, 12);

  // Weighted Lexical Variety Score (0..100):
  // - MATTR (up to 64 pts: mattr 0.45 -> ~28, mattr 0.85 -> ~64)
  // - Academic lexis richness (up to 24 pts)
  // - Long-word sophistication (>7 chars unique ratio, up to 12 pts)
  // - Mild penalty for unvaried repetition or heavy basic-word clutter
  const longUniqueCount = Array.from(uniqueAll).filter((w) => w.length >= 8).length;
  const academicScore = Math.min(24, academicLexisCount * 3.5);
  const sophisticationScore = Math.min(12, longUniqueCount * 1.4);
  const mattrScore = Math.max(0, Math.min(64, ((mattr - 0.32) / 0.54) * 64));
  const repeatPenalty = Math.min(14, repeatedWords.reduce((acc, r) => acc + (r.count - 1) * 1.6, 0));
  const basicPenalty = Math.min(12, upgradeOpportunities.length * 1.3);

  const rawScore =
    totalWords < 12
      ? Math.round(mattr * 65 + academicLexisCount * 6)
      : Math.round(mattrScore + academicScore + sophisticationScore - repeatPenalty - basicPenalty);

  const lexicalVarietyScore = Math.max(12, Math.min(99, rawScore));

  let bandEstimate: LexicalVarietyReport['bandEstimate'] = 'Band 6.0–6.5';
  let bandTier: LexicalVarietyReport['bandTier'] = 'developing';
  if (lexicalVarietyScore >= 78 && (academicLexisCount >= 3 || totalWords < 35)) {
    bandEstimate = 'Band 8.0+';
    bandTier = 'band8';
  } else if (lexicalVarietyScore >= 62) {
    bandEstimate = 'Band 7.0–7.5';
    bandTier = 'strong';
  } else if (lexicalVarietyScore >= 42) {
    bandEstimate = 'Band 6.0–6.5';
    bandTier = 'developing';
  } else {
    bandEstimate = 'Band 5.5';
    bandTier = 'basic';
  }

  return {
    totalWords,
    uniqueWords,
    uniqueRatioPercent,
    lexicalVarietyScore,
    bandEstimate,
    bandTier,
    academicLexisCount,
    repeatedWords: repeatedWords.slice(0, 4),
    upgradeOpportunities,
  };
}
