import type { DraftEntry } from '../types/ielts';

export interface LiveDraftInput {
  draftKey: string;
  title?: string;
  task1Text?: string;
  task2Text?: string;
}

export interface ScannedDraftSource {
  draftKey: string;
  title: string;
  text: string;
  wordCount: number;
  updatedAt: string;
}

export interface DraftComplexWordCandidate {
  word: string;
  count: number;
  score: number;
  draftKey: string;
  draftTitle: string;
  contextSentence: string;
}

export interface DraftVocabularyScanResult {
  sources: ScannedDraftSource[];
  totalWords: number;
  candidates: DraftComplexWordCandidate[];
  signature: string;
}

const BASIC_WORDS = new Set([
  'about', 'above', 'across', 'actually', 'after', 'again', 'against', 'almost',
  'already', 'also', 'although', 'always', 'among', 'another', 'answer', 'anyone',
  'anything', 'around', 'because', 'become', 'becomes', 'becoming', 'before',
  'beginning', 'behind', 'believe', 'believed', 'below', 'besides', 'between',
  'beyond', 'biggest', 'bringing', 'building', 'business', 'cannot', 'change',
  'changed', 'changes', 'changing', 'children', 'cities', 'clearly', 'college',
  'coming', 'common', 'company', 'companies', 'compare', 'compared', 'complete',
  'completely', 'computer', 'consider', 'considered', 'continue', 'continued',
  'control', 'could', 'countries', 'country', 'course', 'create', 'created',
  'creating', 'current', 'currently', 'decide', 'decided', 'decision', 'depend',
  'depends', 'despite', 'detail', 'details', 'develop', 'developed', 'developing',
  'different', 'difficult', 'directly', 'discuss', 'discussed', 'during', 'earlier',
  'easily', 'economic', 'economy', 'education', 'effect', 'effects', 'either',
  'enough', 'especially', 'everyone', 'everything', 'everywhere', 'example',
  'examples', 'expect', 'expected', 'explain', 'explained', 'family', 'families',
  'famous', 'finally', 'finding', 'follow', 'following', 'forever', 'forward',
  'friend', 'friends', 'further', 'future', 'general', 'generally', 'getting',
  'giving', 'global', 'government', 'governments', 'greater', 'greatly', 'growing',
  'happen', 'happened', 'happens', 'health', 'healthy', 'helpful', 'herself',
  'higher', 'himself', 'history', 'however', 'human', 'humans', 'hundred',
  'important', 'improve', 'improved', 'improving', 'include', 'included', 'includes',
  'including', 'increase', 'increased', 'increases', 'increasing', 'individual',
  'individuals', 'industry', 'information', 'inside', 'instead', 'interest',
  'interesting', 'internet', 'involve', 'involved', 'issues', 'itself', 'language',
  'larger', 'largely', 'latest', 'learning', 'less', 'letter', 'levels', 'likely',
  'limited', 'living', 'local', 'longer', 'looking', 'mainly', 'making', 'manage',
  'managed', 'market', 'matter', 'meaning', 'measure', 'media', 'member', 'members',
  'mention', 'mentioned', 'method', 'methods', 'million', 'millions', 'modern',
  'moment', 'months', 'moreover', 'morning', 'mostly', 'mother', 'moving', 'myself',
  'nation', 'national', 'natural', 'nature', 'nearly', 'necessary', 'needed',
  'neither', 'network', 'normal', 'normally', 'nothing', 'notice', 'number',
  'numbers', 'obvious', 'obviously', 'office', 'often', 'online', 'opinion',
  'opinions', 'order', 'others', 'outside', 'overall', 'parent', 'parents',
  'particular', 'particularly', 'people', 'percent', 'percentage', 'period',
  'person', 'personal', 'places', 'playing', 'please', 'point', 'points',
  'policy', 'popular', 'population', 'possible', 'possibly', 'power', 'powerful',
  'practice', 'prepare', 'present', 'pretty', 'prevent', 'previous', 'primarily',
  'primary', 'private', 'probably', 'problem', 'problems', 'process', 'produce',
  'produced', 'product', 'products', 'program', 'programs', 'project', 'projects',
  'provide', 'provided', 'provides', 'providing', 'public', 'purpose', 'quality',
  'question', 'questions', 'quickly', 'quite', 'rather', 'really', 'reason',
  'reasons', 'receive', 'received', 'recent', 'recently', 'reduce', 'reduced',
  'reducing', 'regard', 'regarding', 'region', 'regular', 'related', 'remain',
  'remained', 'remains', 'remember', 'report', 'reported', 'require', 'required',
  'research', 'respect', 'result', 'results', 'return', 'rising', 'saying',
  'school', 'schools', 'science', 'second', 'section', 'seeing', 'seems',
  'selling', 'serious', 'seriously', 'service', 'services', 'several', 'should',
  'showing', 'similar', 'simple', 'simply', 'single', 'situation', 'slightly',
  'smaller', 'social', 'society', 'solution', 'solutions', 'somebody', 'someone',
  'something', 'sometimes', 'somewhat', 'source', 'sources', 'special', 'specific',
  'spend', 'spending', 'started', 'starting', 'state', 'statement', 'states',
  'staying', 'still', 'strong', 'strongly', 'student', 'students', 'studied',
  'studies', 'studying', 'subject', 'subjects', 'success', 'successful', 'such',
  'suddenly', 'suffer', 'suggest', 'suggested', 'summary', 'support', 'supports',
  'suppose', 'system', 'systems', 'taking', 'talking', 'teacher', 'teachers',
  'teaching', 'technology', 'telling', 'therefore', 'things', 'thinking', 'though',
  'thought', 'thousand', 'thousands', 'through', 'throughout', 'today', 'together',
  'toward', 'towards', 'traffic', 'training', 'travel', 'trying', 'turning',
  'understand', 'understanding', 'unless', 'unlike', 'until', 'useful', 'usually',
  'value', 'values', 'various', 'version', 'video', 'videos', 'viewing', 'village',
  'wanted', 'wanting', 'watching', 'water', 'weather', 'weekend', 'weeks',
  'whether', 'which', 'while', 'whole', 'whose', 'window', 'within', 'without',
  'women', 'worker', 'workers', 'working', 'world', 'worse', 'worst', 'worth',
  'would', 'writing', 'written', 'wrong', 'years', 'young', 'younger', 'yourself',
]);

const ACADEMIC_SUFFIX_RE =
  /(?:tion|sion|ment|ance|ence|ity|ism|ize|ise|ate|ous|ive|able|ible|ology|graphy|cracy|ship|ary|ory|ic|ical|ally)$/;

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function fnv1aHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function findSentenceForWord(text: string, wordLower: string): string {
  const sentences = text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const wordRegex = new RegExp(`\\b${wordLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
  const match = sentences.find((s) => wordRegex.test(s));
  if (!match) return '';
  return match.length > 180 ? `${match.slice(0, 177).trimEnd()}…` : match;
}

function formatDraftTitle(draftKey: string, explicitTitle?: string): string {
  if (explicitTitle && explicitTitle.trim()) return explicitTitle.trim();
  if (draftKey.startsWith('mock_')) return 'Mock Test Draft';
  if (draftKey.startsWith('single_')) return 'Writing Task Draft';
  return `Draft (${draftKey.slice(0, 14)})`;
}

export function scoreComplexWordCandidate(word: string): number {
  if (!/^[a-zA-Z]+(?:-[a-zA-Z]+)*$/.test(word)) return 0;
  const lower = word.toLowerCase();
  if (lower.length < 6) return 0;
  if (BASIC_WORDS.has(lower)) return 0;
  if (word === word.toUpperCase() && word.length <= 6) return 0;

  let score = 0;
  if (lower.length >= 10) score += 3;
  else if (lower.length >= 8) score += 2;
  else if (lower.length >= 7) score += 1;

  if (ACADEMIC_SUFFIX_RE.test(lower)) score += 2;
  if (lower.includes('-') && lower.length >= 9) score += 2;

  return score;
}

export function scanDraftsForComplexVocabulary(params: {
  drafts: Record<string, DraftEntry>;
  liveDraft?: LiveDraftInput;
  existingTerms?: string[];
}): DraftVocabularyScanResult {
  const existingSet = new Set(
    (params.existingTerms ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean)
  );

  const merged = new Map<string, ScannedDraftSource>();

  for (const [key, entry] of Object.entries(params.drafts ?? {})) {
    const combinedText = [entry.task1Text, entry.task2Text]
      .filter((t): t is string => Boolean(t && t.trim()))
      .join('\n\n')
      .trim();
    if (!combinedText) continue;
    merged.set(key, {
      draftKey: key,
      title: formatDraftTitle(key, entry.bookmarkTitle),
      text: combinedText,
      wordCount: countWords(combinedText),
      updatedAt: entry.updatedAt || new Date().toISOString(),
    });
  }

  if (params.liveDraft) {
    const liveCombined = [params.liveDraft.task1Text, params.liveDraft.task2Text]
      .filter((t): t is string => Boolean(t && t.trim()))
      .join('\n\n')
      .trim();
    if (liveCombined) {
      merged.set(params.liveDraft.draftKey, {
        draftKey: params.liveDraft.draftKey,
        title: formatDraftTitle(params.liveDraft.draftKey, params.liveDraft.title),
        text: liveCombined,
        wordCount: countWords(liveCombined),
        updatedAt: new Date().toISOString(),
      });
    }
  }

  const sources = Array.from(merged.values()).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  const totalWords = sources.reduce((sum, src) => sum + src.wordCount, 0);

  const wordMap = new Map<
    string,
    {
      word: string;
      count: number;
      score: number;
      draftKey: string;
      draftTitle: string;
      contextSentence: string;
    }
  >();

  for (const src of sources) {
    const tokens = src.text.match(/\b[a-zA-Z]{6,}(?:-[a-zA-Z]{2,})?\b/g) ?? [];
    for (const rawToken of tokens) {
      const lower = rawToken.toLowerCase();
      if (existingSet.has(lower)) continue;
      const baseScore = scoreComplexWordCandidate(rawToken);
      if (baseScore < 2) continue;

      const existing = wordMap.get(lower);
      if (existing) {
        existing.count += 1;
      } else {
        wordMap.set(lower, {
          word: lower,
          count: 1,
          score: baseScore,
          draftKey: src.draftKey,
          draftTitle: src.title,
          contextSentence: findSentenceForWord(src.text, lower),
        });
      }
    }
  }

  const candidates = Array.from(wordMap.values())
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.word.length !== a.word.length) return b.word.length - a.word.length;
      return a.count - b.count;
    })
    .slice(0, 24);

  const sigPayload = sources.map((s) => `${s.draftKey}:${s.wordCount}:${s.text}`).join('|');
  const signature = `${sources.length}:${totalWords}:${fnv1aHash(sigPayload)}`;

  return {
    sources,
    totalWords,
    candidates,
    signature,
  };
}
