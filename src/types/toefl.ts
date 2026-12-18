export type WordPartOfSpeech =
  | 'noun'
  | 'verb'
  | 'adjective'
  | 'adverb'
  | 'preposition'
  | 'conjunction';

export type WordDifficulty = 1 | 2 | 3 | 4 | 5;

export type AcademicWordSetId =
  | 'awl'
  | 'education'
  | 'environment'
  | 'technology'
  | 'health'
  | 'mistakes';

export interface AcademicWordSetMeta {
  id: AcademicWordSetId;
  title: string;
  titleRu: string;
  description: string;
  wordCount: number;
}

export interface ToeflWordRecord {
  id: string;
  word: string;
  pronunciation: string;
  ipa: string;
  partOfSpeech: WordPartOfSpeech;
  tajikTranslation: string;
  russianTranslation: string;
  definition: string;
  exampleSentence: string;
  synonyms: string[];
  antonyms: string[];
  collocations: string[];
  wordForms: string[];
  difficulty: WordDifficulty;
  relatedWords: string[];
  topic: string;
  regionIndex: number; // 1..18 (100 words per region)
  wordSets?: AcademicWordSetId[];
  fromUserMistake?: boolean;
  mistakeHint?: string;
  originalMistakePhrase?: string;
  mistakeSubRule?: string;
  mistakeRecordId?: number;
}

export type WordMasteryState =
  | 'new'
  | 'learning'
  | 'recognized'
  | 'recalled'
  | 'contextual'
  | 'mastered'
  | 'needs_revision';

export type WordDimension =
  | 'recognition'
  | 'translation'
  | 'definition'
  | 'spelling'
  | 'synonym'
  | 'collocation'
  | 'context'
  | 'production';

export interface WordDimensionStats {
  attempts: number;
  correct: number;
  score: number; // 0..100
}

export interface WordProgressRecord {
  wordId: string;
  state: WordMasteryState;
  dimensions: Record<WordDimension, WordDimensionStats>;
  attempts: number;
  correctCount: number;
  consecutiveCorrect: number;
  easeFactor: number;
  intervalHours: number;
  nextReviewAt: string;
  lastPracticedAt: string;
  avgResponseMs: number;
  lastDimensionTested?: WordDimension;
  weakDimensions: WordDimension[];
}

export type ToeflGameId =
  | 'word-quest'
  | 'word-rush'
  | 'memory-match'
  | 'word-builder'
  | 'boss-battle'
  | 'word-detective'
  | 'sentence-architect'
  | 'word-defender';

export type ToeflThemeId =
  | 'midnight-academy'
  | 'emerald-sanctuary'
  | 'solar-atelier'
  | 'royal-obsidian';

export interface ToeflMission {
  id: string;
  period: 'daily' | 'weekly';
  title: string;
  description: string;
  targetType:
    | 'answers'
    | 'correct_answers'
    | 'games_completed'
    | 'boss_defeated'
    | 'spelling_correct'
    | 'sentences_built'
    | 'words_encountered';
  targetValue: number;
  progress: number;
  xpReward: number;
  coinReward: number;
  completed: boolean;
  claimedAt?: string;
}

export interface ToeflAchievementRecord {
  id: string;
  title: string;
  description: string;
  category: 'vocabulary' | 'streak' | 'mastery' | 'challenge';
  targetValue: number;
  unlockedAt?: string;
}

export interface ToeflRegionProgress {
  regionIndex: number;
  unlocked: boolean;
  levelsCompleted: number; // 0..5 (level 5 = regional boss)
  bossDefeated: boolean;
  bestAccuracy: number;
  starsEarned: number; // 0..15
}

export interface ToeflGameHighScore {
  bestScore: number;
  bestAccuracy: number;
  gamesPlayed: number;
  lastPlayedAt: string;
  modeBest?: Record<string, number>;
}

export interface ToeflAnalyticsSnapshot {
  date: string; // YYYY-MM-DD
  encountered: number;
  mastered: number;
  accuracy: number;
  xp: number;
}

export interface ToeflPlayerProgress {
  xp: number;
  level: number;
  coins: number;
  streakDays: number;
  lastActivityDate: string | null;
  soundMuted: boolean;
  activeTheme: ToeflThemeId;
  unlockedThemes: ToeflThemeId[];
  wordProgress: Record<string, WordProgressRecord>;
  regionProgress: Record<number, ToeflRegionProgress>;
  highScores: Partial<Record<ToeflGameId, ToeflGameHighScore>>;
  unlockedAchievements: Record<string, string>; // id -> iso timestamp
  dailyMissionsDate: string;
  dailyMissions: ToeflMission[];
  weeklyMissionsWeek: string;
  weeklyMissions: ToeflMission[];
  easyMasteredXpDate: string;
  easyMasteredXpEarnedToday: number;
  history: ToeflAnalyticsSnapshot[];
  perfectBossBattles: number;
  perfectSpellingRuns: number;
  sentencesBuiltCount: number;
  gamesCompletedCount: number;
}

export interface ToeflChallengeQuestion {
  id: string;
  wordId: string;
  word: string;
  dimension: WordDimension;
  promptType:
    | 'recognition'
    | 'translation'
    | 'definition'
    | 'synonym'
    | 'antonym'
    | 'collocation'
    | 'context_blank'
    | 'spelling_choice';
  promptText: string;
  hintText?: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  tajikTranslation: string;
  russianTranslation: string;
  ipa: string;
}

export interface ToeflActiveSession {
  sessionId: string;
  gameId: ToeflGameId;
  mode?: string;
  wordSet?: AcademicWordSetId;
  regionIndex?: number;
  levelIndex?: number;
  startedAt: string;
  wordIds: string[];
  completed: boolean;
  rewardClaimed: boolean;
}

export interface ToeflAnswerPayload {
  sessionId: string;
  wordId: string;
  dimension: WordDimension;
  correct: boolean;
  responseMs: number;
}

export interface ToeflCompleteSessionPayload {
  sessionId: string;
  gameId: ToeflGameId;
  mode?: string;
  score: number;
  correctCount: number;
  totalQuestions: number;
  maxCombo: number;
  regionIndex?: number;
  levelIndex?: number;
  bossDefeated?: boolean;
  perfectRun?: boolean;
}

export interface SentenceEvaluationError {
  phrase: string;
  correction: string;
  explanation: string;
}

export interface SentenceEvaluationResult {
  wordId: string;
  targetWord: string;
  originalSentence: string;
  isValid: boolean;
  score: number; // 0..100
  usesTargetWord: boolean;
  meaningScore: number;
  grammarScore: number;
  collocationScore: number;
  naturalnessScore: number;
  engineUsed: 'internal' | 'external_ai';
  errors: SentenceEvaluationError[];
  explanation: string;
  correctedVersion: string;
  alternativeNaturalSentence: string;
  learningRecommendation: string;
  model_used?: string;
  prompt_version?: string;
}

export interface ToeflAnalyticsSummary {
  totalWords: number;
  encounteredCount: number;
  newCount: number;
  learningCount: number;
  recognizedCount: number;
  recalledCount: number;
  contextualCount: number;
  masteredCount: number;
  needsRevisionCount: number;
  overallMasteryPercent: number;
  recognitionAccuracy: number;
  recallAccuracy: number;
  spellingAccuracy: number;
  contextualAccuracy: number;
  avgResponseMs: number;
  retentionRate: number;
  weakestDimension: WordDimension | null;
  regionBreakdown: Array<{
    regionIndex: number;
    topic: string;
    total: number;
    encountered: number;
    mastered: number;
    needsRevision: number;
  }>;
  history: ToeflAnalyticsSnapshot[];
}

export interface ToeflImportValidationError {
  row: number;
  field: string;
  message: string;
}

export interface ToeflImportReport {
  ok: boolean;
  importedCount: number;
  errors: ToeflImportValidationError[];
}

export interface ToeflBootstrapResponse {
  totalWords: number;
  regions: Array<{
    regionIndex: number;
    topic: string;
    description: string;
    wordCount: number;
  }>;
  wordSetsCatalog?: AcademicWordSetMeta[];
  userMistakeWordsCount?: number;
  player: ToeflPlayerProgress;
  analytics: ToeflAnalyticsSummary;
  achievementsCatalog: ToeflAchievementRecord[];
  activeSession?: ToeflActiveSession | null;
}
