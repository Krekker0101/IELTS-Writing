export type IeltsFormat = 'academic' | 'general';
export type TaskNumber = 1 | 2;
export type PracticeMode = 'exam' | 'practice' | 'learning';

export type AcademicTask1Type =
  | 'Bar Chart'
  | 'Line Graph'
  | 'Pie Chart'
  | 'Table'
  | 'Mixed Charts'
  | 'Maps'
  | 'Process Diagrams'
  | 'Object and Technical Diagrams';

export type AcademicTask2Type =
  | 'Agree or Disagree'
  | 'Discuss Both Views'
  | 'Advantages and Disadvantages'
  | 'Problem and Solution'
  | 'Cause and Effect'
  | 'Two-Part Questions'
  | 'Mixed Questions';

export type GeneralTask1Type =
  | 'Formal Letters'
  | 'Semi-formal Letters'
  | 'Informal Letters'
  | 'Requests'
  | 'Complaints'
  | 'Explanations'
  | 'Advice and Suggestions';

export type GeneralTask2Type =
  | 'Opinion Essays'
  | 'Discussion Essays'
  | 'Advantages and Disadvantages'
  | 'Problem and Solution'
  | 'Cause and Effect'
  | 'Two-Part Questions';

export type TaskTypeLabel =
  | AcademicTask1Type
  | AcademicTask2Type
  | GeneralTask1Type
  | GeneralTask2Type;

export type AssessmentEngineMode = 'internal' | 'external' | 'compare';
export type AssessmentEngineId = 'internal' | 'external_ai';
export type TimerMode = 'timed' | 'untimed';

export type AnnotationCategory =
  | 'Grammar'
  | 'Vocabulary'
  | 'Collocations'
  | 'Spelling'
  | 'Punctuation'
  | 'Sentence Structure'
  | 'Coherence'
  | 'Task Achievement / Task Response'
  | 'Register and Style'
  | 'Logic and Argumentation'
  | 'Data Inaccuracy';

export interface ChartSeries {
  name: string;
  color: string;
  values: number[];
  type?: 'bar' | 'line';
}

export interface PieSlice {
  label: string;
  value: number;
  color: string;
}

export interface ChartSpec {
  kind: 'bar' | 'line' | 'pie' | 'table' | 'mixed';
  title: string;
  subtitle?: string;
  unit?: string;
  categories: string[];
  series: ChartSeries[];
  tableHeaders?: string[];
  tableRows?: (string | number)[][];
  pieSlices?: PieSlice[];
  secondaryPie?: {
    title: string;
    slices: PieSlice[];
  };
}

export interface LearningHints {
  outline: string[];
  keyVocabulary: string[];
  pitfalls: string[];
}

export interface WritingTask {
  id: string;
  title: string;
  format: IeltsFormat;
  taskNumber: TaskNumber;
  taskType: TaskTypeLabel;
  promptText: string;
  bulletPoints?: string[];
  chartSpec?: ChartSpec;
  imageUrl?: string;
  tags: string[];
  difficulty: 'Band 6.0' | 'Band 7.0' | 'Band 8.0+';
  recommendedMinutes: number;
  isCustom: boolean;
  aiDetectedType?: string;
  createdAt: string;
  learningHints?: LearningHints;
}

export interface MockTest {
  id: string;
  title: string;
  format: IeltsFormat;
  description: string;
  difficulty: 'Band 6.0' | 'Band 7.0' | 'Band 8.0+';
  task1Id: string;
  task2Id: string;
  totalMinutes: number;
  createdAt: string;
}

export interface AnnotationPractice {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface TextAnnotation {
  id: string;
  startIndex: number;
  endIndex: number;
  originalPhrase: string;
  correction: string;
  category: AnnotationCategory;
  subRule: string;
  severity: 'error' | 'suggestion';
  confidence: 'high' | 'medium' | 'low';
  findingSource?: 'rule' | 'model' | 'hybrid';
  explanation: string;
  whyIncorrect?: string;
  grammarContext?: string;
  ieltsRuleReference?: string;
  correctedInSentence?: string;
  ieltsImpact: string;
  improvementTip: string;
  alternatives?: string[];
  learningTopic?: string;
  practice?: AnnotationPractice;
}

export interface CriterionAssessment {
  name: string;
  band: number;
  explanation: string;
  evidenceQuotes?: string[];
  matchedDescriptorPhrases?: string[];
  whyNotHigherBand?: string;
  strengths: string[];
  weaknesses: string[];
  nextBandSteps: string[];
}

export interface ContentCheckItem {
  label: string;
  met: boolean;
  note: string;
}

export interface RevisionDiffSummary {
  fixedErrors: string[];
  remainingErrors: string[];
  newErrors: string[];
  bandDelta: number;
  summary: string;
}

export interface SentenceIssueSummary {
  category: AnnotationCategory;
  subRule: string;
  originalPhrase: string;
  correction: string;
  explanation: string;
  whyWeak: string;
  grammarContext?: string;
  ieltsRuleReference?: string;
  correctedInSentence?: string;
  naturalAlternative: string;
  learningTopic: string;
  confidence: 'high' | 'medium' | 'low';
  findingSource: 'rule' | 'model' | 'hybrid';
}

export interface SentenceAnalysisItem {
  index: number;
  sentence: string;
  paragraphIndex: number;
  hasIssue: boolean;
  grammarComplexity: 'simple' | 'compound' | 'complex' | 'compound-complex';
  issues: SentenceIssueSummary[];
  note: string;
}

export interface ParagraphAnalysisItem {
  index: number;
  role: 'Introduction' | 'Overview' | 'Body' | 'Conclusion' | 'Opening' | 'Closing';
  wordCount: number;
  mainIdea: string;
  logicalEffectiveness: 'strong' | 'moderate' | 'weak';
  relevanceScore: number;
  strengths: string[];
  weaknesses: string[];
  suggestions: string[];
}

export interface TaskRecognitionSummary {
  detectedTaskType: string;
  confidence: 'high' | 'medium' | 'low';
  mainTopic: string;
  mainQuestion: string;
  requiredComponents: string[];
  addressedComponents: string[];
  missingComponents: string[];
  letterTone?: 'formal' | 'semi-formal' | 'informal';
  letterPurpose?: string;
  overviewQuality?: 'effective' | 'present_weak' | 'missing';
  dataAccuracyReport?: {
    checked: boolean;
    accuracyRate: number;
    verifiedNumbers: string[];
    dataErrors: string[];
  };
}

export interface DetailedFeedbackBreakdown {
  criticalMistakes: string[];
  minorMistakes: string[];
  structuralProblems: string[];
  vocabularyProblems: string[];
  grammaticalProblems: string[];
  argumentationProblems: string[];
}

export interface EngineSubScores {
  engine: AssessmentEngineId;
  modelVersion: string;
  processingMs: number;
  ruleFindingsCount: number;
  modelFindingsCount: number;
  highConfidenceCount: number;
  lowConfidenceCount: number;
  linguisticMetrics?: {
    wordCount: number;
    paragraphCount: number;
    sentenceCount: number;
    avgSentenceLength: number;
    typeTokenRatio: number;
    academicWordRatio: number;
    complexSentenceRatio: number;
    passiveCount: number;
    conditionalCount: number;
    relativeClauseCount: number;
    linkerDensityPerSentence: number;
    mechanicalLinkerCount: number;
    semanticPromptRelevance: number;
    claimSupportRatio: number;
  };
}

export type EssayVersionGenerationMode =
  | 'corrected'
  | 'improved'
  | 'band7_plus'
  | 'band8_demo'
  | 'model_answer';

export interface EssayVersionChange {
  before: string;
  after: string;
  reason: string;
  category: string;
}

export interface GeneratedEssayVersion {
  id: string;
  mode: EssayVersionGenerationMode;
  engineUsed: AssessmentEngineId;
  model_used?: string;
  prompt_version?: string;
  text: string;
  keyChanges: EssayVersionChange[];
  disclaimer: string;
  createdAt: string;
}

export interface ExaminerComparisonCriterionRow {
  criterion: string;
  internalBand: number;
  externalBand: number;
  diff: number;
  explanation: string;
}

export interface ExaminerDisagreement {
  topic: string;
  internalView: string;
  externalView: string;
  reason: string;
  needsHumanReview: boolean;
}

export interface ExaminerComparisonReport {
  criteriaRows: ExaminerComparisonCriterionRow[];
  overallInternal: number;
  overallExternal: number;
  agreements: string[];
  disagreements: ExaminerDisagreement[];
  sharedErrors: string[];
  internalOnlyErrors: string[];
  externalOnlyErrors: string[];
  confidenceSummary: string;
  humanReviewRecommendations: string[];
}

export interface FillerAnalysisSummary {
  detectedFillers: string[];
  severity: 'none' | 'low' | 'moderate' | 'high';
  fillerWordCount: number;
  substantiveWordCount: number;
  penaltySummary: string;
}

export interface ContextualGrammarSummary {
  totalGrammarAndLexicalErrors: number;
  enrichedWithIeltsContext: number;
  dominantRulePatterns: string[];
  aiContextEnhanced: boolean;
  overallContextNote: string;
}

export type ParagraphTransitionLinkType =
  | 'builds_on_previous'
  | 'contrastive_pivot'
  | 'conclusive_synthesis'
  | 'abrupt_shift'
  | 'repetitive_stall';

export interface ParagraphTransitionAudit {
  fromParagraph: number;
  toParagraph: number;
  fromRole: string;
  toRole: string;
  linkType: ParagraphTransitionLinkType;
  continuityScore: number; // 0..1
  discourseMarkersUsed: string[];
  bridgingConcepts: string[];
  critique: string;
}

export interface DiscourseMarkerInventory {
  additive: string[];
  contrastive: string[];
  causal: string[];
  exemplifying: string[];
  sequencing: string[];
  conclusive: string[];
  referencingPronounsCount: number;
  mechanicalOpenerCount: number;
  repeatedMarkers: Array<{ marker: string; count: number }>;
}

export interface FlowAndCohesionCritique {
  overallFlowScore: number; // 0..100
  cohesionBandCeilingImpact: string;
  thematicFragmentationDetected: boolean;
  fragmentationSeverity: 'none' | 'mild' | 'moderate' | 'severe';
  fragmentationPenaltyApplied: number;
  discourseMarkers: DiscourseMarkerInventory;
  paragraphTransitions: ParagraphTransitionAudit[];
  strengths: string[];
  weaknesses: string[];
  actionableFixes: string[];
  summary: string;
}

export interface TaskEvaluation {
  taskBand: number;
  bandLow?: number;
  bandHigh?: number;
  criteria: CriterionAssessment[];
  summary: string;
  topPriorities: string[];
  chartDataUncertain?: boolean;
  chartUncertaintyNote?: string;
  contentChecklist: ContentCheckItem[];
  annotations: TextAnnotation[];
  revisionDiff?: RevisionDiffSummary;
  engineUsed?: AssessmentEngineId;
  modelVersion?: string;
  model_used?: string;
  prompt_version?: string;
  engineMeta?: EngineSubScores;
  taskRecognition?: TaskRecognitionSummary;
  sentenceAnalysis?: SentenceAnalysisItem[];
  paragraphAnalysis?: ParagraphAnalysisItem[];
  detailedFeedback?: DetailedFeedbackBreakdown;
  fillerAnalysis?: FillerAnalysisSummary;
  contextualGrammarSummary?: ContextualGrammarSummary;
  flowAndCohesion?: FlowAndCohesionCritique;
  generatedVersions?: GeneratedEssayVersion[];
}

export interface RevisionRecord {
  version: number;
  essayText: string;
  wordCount: number;
  createdAt: string;
  evaluation: TaskEvaluation;
  secondaryEvaluation?: TaskEvaluation;
  comparisonReport?: ExaminerComparisonReport;
  resolvedAnnotations?: Record<
    string,
    { status: 'accepted' | 'rejected' | 'edited'; customText?: string; updatedAt: string }
  >;
}

export interface TimeDistributionBreakdown {
  planningSec: number;
  writingSec: number;
  reviewingSec: number;
  totalSec: number;
  source: 'tracked' | 'estimated';
}

export interface TaskSubmissionPart {
  taskId: string;
  taskTitle: string;
  taskType: string;
  taskNumber: TaskNumber;
  promptSnapshot: string;
  revisions: RevisionRecord[];
  timeSpentSec: number;
  timeDistribution?: TimeDistributionBreakdown;
}

export interface Submission {
  id: string;
  mode: 'mock' | PracticeMode;
  format: IeltsFormat;
  engineMode?: AssessmentEngineMode;
  mockTestId?: string;
  mockTestTitle?: string;
  createdAt: string;
  updatedAt: string;
  task1?: TaskSubmissionPart;
  task2?: TaskSubmissionPart;
  overallWritingBand?: number;
  bookmarked?: boolean;
  bookmarkedAt?: string;
  bookmarkNote?: string;
  focusEvents?: FocusEventRecord[];
  sessionIntegrity?: 'standard' | 'interrupted';
}

export interface ErrorExampleRecord {
  submissionId: string;
  taskTitle: string;
  taskType?: string;
  engineUsed?: AssessmentEngineId;
  originalPhrase: string;
  sentenceSnippet?: string;
  correction: string;
  explanation: string;
  resolved?: boolean;
  createdAt: string;
}

export interface ErrorJournalEntry {
  key: string;
  subRule: string;
  category: AnnotationCategory;
  occurrences: number;
  totalWordsEvaluated: number;
  normalizedPer1000Words: number;
  masteryStreak: number;
  mastered: boolean;
  wasCorrectedCount?: number;
  recurredCount?: number;
  lastSeenAt: string;
  examples: ErrorExampleRecord[];
}

export interface PersonalizedExercise {
  id: string;
  targetSubRule: string;
  category: AnnotationCategory;
  exerciseType:
    | 'sentence_correction'
    | 'article_choice'
    | 'preposition_fit'
    | 'collocation'
    | 'topic_sentence'
    | 'argument_development';
  sourceEngine?: AssessmentEngineId;
  difficulty?: 'foundation' | 'intermediate' | 'advanced';
  prompt: string;
  sentenceWithBlankOrError: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  completed?: boolean;
  answeredCorrectly?: boolean;
  model_used?: string;
  prompt_version?: string;
}

export interface VocabularyFlashcard {
  id: string;
  term: string;
  translationOrMeaning: string;
  exampleSentence: string;
  originalMistake: string;
  correctionTip: string;
  sourceModule: 'writing' | 'speaking';
  sourceCategory: string;
  mastered: boolean;
  reviewCount: number;
  createdAt: string;
  model_used?: string;
  prompt_version?: string;
}

export interface DailyTip {
  id: string;
  dateIso: string;
  language: 'ru' | 'en';
  title: string;
  tip: string;
  focusRule: string;
  wrongExample: string;
  rightExample: string;
  practiceAction: string;
  basedOnCount: number;
  errorCountSnapshot: number;
  generatedAt: string;
  model_used?: string;
  prompt_version?: string;
}

export interface ComplaintRecord {
  id: string;
  submissionId: string;
  taskNumber: TaskNumber;
  annotationId: string;
  originalPhrase: string;
  correction: string;
  category: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}

export type ExternalModelProfile = 'primary' | 'fast';

export interface EvaluationSettings {
  feedbackLanguage: 'ru' | 'en';
  strictness: 'standard' | 'strict';
  customExaminerNote: string;
  preferredEngine?: AssessmentEngineMode;
  externalModel?: ExternalModelProfile;
  timerMode?: TimerMode;
}

export interface AiUsageRecord {
  id: string;
  endpoint: string;
  model: string;
  promptVersion?: string;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  audioSeconds?: number;
  latencyMs: number;
  estimatedCostUsd: number;
  status: 'success' | 'error';
  createdAt: string;
}

export interface CalibrationSampleMetric {
  id: string;
  format: IeltsFormat;
  taskNumber: TaskNumber;
  taskType: string;
  expectedBand: number;
  predictedBand: number;
  absoluteError: number;
  expectedCriterionBands: number[];
  predictedCriterionBands: number[];
  expectedErrorCount: number;
  detectedErrorCount: number;
  precision: number;
  recall: number;
}

export interface CalibrationReport {
  modelVersion: string;
  evaluatedAt: string;
  sampleCount: number;
  meanAbsoluteError: number;
  quadraticWeightedKappa: number;
  withinHalfBandRate: number;
  exactAgreementRate: number;
  errorPrecision: number;
  errorRecall: number;
  falsePositiveRate: number;
  repeatRunConsistency: number;
  byCategory: Array<{
    group: string;
    sampleCount: number;
    mae: number;
    withinHalfBandRate: number;
  }>;
  samples: CalibrationSampleMetric[];
}

export interface DraftEntry {
  key: string;
  task1Text: string;
  task2Text: string;
  remainingSeconds: number;
  startedAtIso?: string;
  updatedAt: string;
  bookmarked?: boolean;
  bookmarkedAt?: string;
  bookmarkTitle?: string;
}

export type SpeakingPartNumber = 1 | 2 | 3;
export type SpeakingMode = 'exam' | 'practice' | 'coaching';
export type CoachPersona = 'classic' | 'strict' | 'supportive';
export type CoachVoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
export type CoachVisualState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'encouraging'
  | 'celebrating'
  | 'teasing'
  | 'angry_fire'
  | 'calming_down'
  | 'neutral_examiner'
  | 'reconnecting';

export interface SpeakingQuestionItem {
  id: string;
  text: string;
  source: 'user' | 'ai' | 'platform';
  model_used?: string;
  prompt_version?: string;
}

export interface SpeakingCueCard {
  prompt: string;
  bullets: string[];
}

export interface SpeakingTopic {
  id: string;
  title: string;
  description: string;
  part: SpeakingPartNumber;
  difficulty: 'Band 6.0' | 'Band 7.0' | 'Band 8.0+';
  tags: string[];
  isCustom: boolean;
  sourceLabel: 'Авторское задание платформы' | 'Официальный пример' | 'Моя тема';
  questions: SpeakingQuestionItem[];
  cueCard?: SpeakingCueCard;
  linkedPart3TopicId?: string;
  notes?: string;
  createdAt: string;
}

export interface SpeakingMockTest {
  id: string;
  title: string;
  description: string;
  difficulty: 'Band 6.0' | 'Band 7.0' | 'Band 8.0+';
  part1TopicId: string;
  part2TopicId: string;
  part3TopicId: string;
  totalMinutes: number;
  createdAt: string;
}

export interface SpeakingTurnAnnotation {
  id: string;
  startSec: number;
  endSec: number;
  wordOrPhrase: string;
  minimalCorrection: string;
  category: 'Fluency' | 'Lexical Resource' | 'Grammar' | 'Pronunciation';
  subRule: string;
  severity: 'error' | 'suggestion' | 'uncertain_transcription';
  confidence: 'high' | 'medium' | 'low';
  explanation: string;
  ieltsImpact: string;
  tip: string;
  pronunciationTarget?: string;
  repeatDrillPhrase?: string;
}

export interface FluencySignals {
  estimatedWpm: number;
  wordsPerMinute?: number;
  longPausesCount: number;
  pauseDurationEstimateSec?: number;
  avgPauseDurationSec?: number;
  fillerWordsCount: number;
  fillerWordsDetected?: string[];
  selfCorrectionsCount: number;
  repetitionsCount: number;
  totalWordsCount?: number;
  uniqueWordsCount?: number;
  lexicalDiversityTtr?: number;
  confidenceScore?: number;
  confidenceNote?: string;
}

export interface SpeakingObjectiveMetricsSummary {
  avgWpm: number;
  totalWordsCount: number;
  uniqueWordsCount: number;
  lexicalDiversityTtr: number;
  totalFillerWords: number;
  topFillerWords: string[];
  totalLongPauses: number;
  totalPauseDurationSec: number;
  avgPauseDurationSec: number;
}

export interface SpeakingTurnRecord {
  id: string;
  part: SpeakingPartNumber;
  questionText: string;
  audioDataUrl?: string;
  audioPath?: string;
  durationSec: number;
  transcript: string;
  uncertainWords: string[];
  fluencySignals: FluencySignals;
  annotations: SpeakingTurnAnnotation[];
  examinerNote?: string;
}

export interface SpeakingImprovedTurnItem {
  turnId?: string;
  part?: SpeakingPartNumber | number;
  questionText: string;
  improvedTranscript: string;
  keyUpgrades?: string[];
}

export interface SpeakingEvaluation {
  speakingBand: number;
  bandLow?: number;
  bandHigh?: number;
  isPartialPractice: boolean;
  criteria: CriterionAssessment[];
  summary: string;
  strengths: string[];
  topPriorities: string[];
  nextRecommendedExercise: string;
  coachObservation?: string;
  uncertaintyNote?: string;
  objectiveMetrics?: SpeakingObjectiveMetricsSummary;
  improvedAnswer?: string;
  improvedAnswerNotes?: string;
  improvedTurns?: SpeakingImprovedTurnItem[];
  model_used?: string;
  prompt_version?: string;
}

export interface FocusEventRecord {
  type: 'fullscreen_exit' | 'tab_hidden' | 'window_blur';
  at: string;
  durationSec?: number;
}

export interface SpeakingSessionRecord {
  id: string;
  topicId?: string;
  mockTestId?: string;
  title: string;
  part?: SpeakingPartNumber;
  isFullMock: boolean;
  mode: SpeakingMode;
  createdAt: string;
  durationSec: number;
  turns: SpeakingTurnRecord[];
  evaluation: SpeakingEvaluation;
  focusEvents: FocusEventRecord[];
  sessionIntegrity: 'standard' | 'interrupted';
}

export interface StudyPlanDailyTask {
  id: string;
  title: string;
  module: 'writing' | 'speaking' | 'coach' | 'drill';
  minutes: number;
  completed: boolean;
  targetRoute: string;
}

export type AchievementId =
  | 'first_step'
  | 'early_bird'
  | 'marathon_5'
  | 'streak_7'
  | 'band_7_plus'
  | 'polyglot_dual'
  | 'error_slayer'
  | 'night_owl';

export interface UnlockedAchievement {
  id: AchievementId;
  unlockedAt: string;
}

export type DiagnosticSkillKey = 'listening' | 'reading' | 'writing' | 'speaking';

export interface SkillBandsMap {
  listening: number;
  reading: number;
  writing: number;
  speaking: number;
}

export type DiagnosticPurpose = 'university' | 'immigration' | 'career' | 'personal';
export type PreferredTimeOfDay = 'morning' | 'afternoon' | 'evening' | 'flexible';
export type DiagnosticLevelSource =
  | 'official_ielts'
  | 'mock_test'
  | 'mini_diagnostic'
  | 'self_estimate';

export interface MiniDiagnosticSubmission {
  grammarChoiceIndex?: number;
  vocabChoiceIndex?: number;
  strategyChoiceIndex?: number;
  writingSampleText?: string;
  speakingConfidenceLevel?: 'low' | 'moderate' | 'high';
  readingSpeedComfort?: 'struggle_time' | 'moderate' | 'comfortable';
}

export interface DiagnosticIntakePayload {
  learnerName: string;
  format: IeltsFormat;
  purpose: DiagnosticPurpose;
  examDate: string;
  dailyGoalMinutes: number;
  preferredTimeOfDay: PreferredTimeOfDay;
  taperDaysBeforeExam: 2 | 3;
  restDays: string[];
  currentOverallBand: number;
  skillBands: SkillBandsMap;
  targetBand: number;
  targetSkillMinimums: SkillBandsMap;
  levelSource: DiagnosticLevelSource;
  weaknesses: string[];
  miniDiagnostic?: MiniDiagnosticSubmission;
}

export interface PersonalizedRoadmapPhase {
  phaseNumber: number;
  title: string;
  dateRangeLabel: string;
  durationDays: number;
  primaryFocusSkills: DiagnosticSkillKey[];
  targetOutcome: string;
  weeklyRoutineSummary: string;
  keyDrills: Array<{
    skill: DiagnosticSkillKey;
    title: string;
    platformRoute?: string;
    frequencyPerWeek: number;
  }>;
}

export interface AiDiagnosticPriority {
  skill: DiagnosticSkillKey;
  title: string;
  reason: string;
  roiImpact: 'high' | 'medium';
  recommendedAction: string;
  targetRoute?: string;
}

export interface AiDiagnosticAnalysis {
  analyzedAt: string;
  engine: 'external_ai' | 'analytical_engine';
  model_used?: string;
  prompt_version?: string;
  calibratedCurrentBand: number;
  calibratedSkillBands: SkillBandsMap;
  miniTestScorePercent?: number;
  miniTestWritingEstimate?: number;
  miniTestNote?: string;
  totalDaysRemaining: number;
  totalStudyHoursAvailable: number;
  requiredHoursEstimate: number;
  weeklyBandGainNeeded: number;
  feasibilityVerdict: 'optimal' | 'intensive' | 'stretch';
  feasibilityHeadline: string;
  feasibilityExplanation: string;
  recommendedDailyMinutes: number;
  dailyMinuteSplit: SkillBandsMap;
  topPriorities: AiDiagnosticPriority[];
  bottlenecksSummary: string;
  personalizedPhases: PersonalizedRoadmapPhase[];
  coachAdvice: string;
}

export interface AdaptiveSkillFocusItem {
  skill: DiagnosticSkillKey;
  measuredBand: number | null;
  effectiveBand: number;
  targetBand: number;
  gapToTarget: number;
  weightPercent: number;
  allocatedMinutes: number;
  focusReason: string;
}

export interface AdaptiveErrorTrendSummary {
  subRule: string;
  category: AnnotationCategory;
  occurrences: number;
  normalizedPer1000Words: number;
  trend: 'worsening' | 'persistent' | 'improving';
  recommendedRoute: string;
  drillTitle: string;
}

export interface AdaptiveTrainingPlanSummary {
  generatedAt: string;
  triggerSource:
    | 'auto_submission'
    | 'auto_speaking'
    | 'auto_error_journal'
    | 'manual_recalculate';
  submissionsAnalyzed: number;
  speakingSessionsAnalyzed: number;
  activeErrorsCount: number;
  writingTrendDelta: number | null;
  speakingTrendDelta: number | null;
  calibratedOverallBand: number;
  targetOverallBand: number;
  primaryFocusSkill: DiagnosticSkillKey;
  secondaryFocusSkill: DiagnosticSkillKey;
  headline: string;
  rationale: string;
  weakestWritingCriteria: Array<{ name: string; averageBand: number }>;
  weakestSpeakingCriteria: Array<{ name: string; averageBand: number }>;
  topErrorTrends: AdaptiveErrorTrendSummary[];
  dailySkillFocus: AdaptiveSkillFocusItem[];
  priorityTodayDrills: Array<{
    skill: DiagnosticSkillKey;
    title: string;
    details: string;
    minutes: number;
    targetRoute: string;
    badge: string;
  }>;
}

export interface UserStudyPlanState {
  learnerName: string;
  format: IeltsFormat;
  currentBand: number;
  targetBand: number;
  skillBands: SkillBandsMap;
  targetSkillMinimums: SkillBandsMap;
  examDate: string;
  dailyGoalMinutes: number;
  preferredTimeOfDay: PreferredTimeOfDay;
  taperDaysBeforeExam: 2 | 3;
  restDays: string[];
  completedTasks: Record<string, boolean>;
  dayNotes: Record<string, string>;
  aiAnalysis?: AiDiagnosticAnalysis | null;
  adaptiveFocus?: AdaptiveTrainingPlanSummary | null;
  updatedAt: string;
}

export type UiLanguageCode = 'ru' | 'en' | 'tg';
export type FutureUiLanguageCode = 'ru' | 'en' | 'tg' | 'uz' | 'kk';

export interface NotificationSettingsState {
  timezone: string;
  uiLanguage: UiLanguageCode;
  telegramBotUsername?: string | null;
  telegramBotConfigured: boolean;
  telegramLinked: boolean;
  telegramEnabled: boolean;
  telegramUsername?: string | null;
  telegramReminderHour: number;
  weeklyEmailOptIn: boolean;
  emailConfigured: boolean;
  recentLogs?: Array<{
    id: number;
    channel: 'telegram' | 'email';
    notificationType: string;
    status: string;
    summary: string;
    createdAt: string;
  }>;
}

export interface UserProfile {
  name: string;
  email?: string;
  photoUrl?: string;
  onboardingCompleted?: boolean;
  uiLanguage?: UiLanguageCode;
  timezone?: string;
  format: IeltsFormat;
  currentBand?: number;
  skillBands?: SkillBandsMap;
  targetSkillMinimums?: SkillBandsMap;
  targetBand: number;
  examDate: string;
  taperDaysBeforeExam?: 2 | 3;
  priorityCriteria?: string[];
  coachPersona: CoachPersona;
  coachVoice: CoachVoiceName;
  coachSpeed: number;
  storeAudioRecordings: boolean;
  audioRetentionDays: number;
  dailyGoalMinutes: number;
  restDays: string[];
  streakDays: number;
  xp: number;
  lastActiveDate: string;
  activityDates?: string[];
  completedDailyTaskIds: string[];
  fontSize: 'normal' | 'large';
  highContrast: boolean;
  reducedMotion: boolean;
  reducedTransparency?: boolean;
  showHeroBanner: boolean;
  leaderboardUsername?: string;
  showUsernameOnLeaderboard?: boolean;
  unlockedAchievements?: UnlockedAchievement[];
}

export interface LeaderboardEntry {
  id: string;
  username?: string;
  showUsername: boolean;
  streakDays: number;
  xp: number;
  targetBand: number;
  format: IeltsFormat;
  lastActiveDate: string;
  isCurrentUser?: boolean;
}

export type SubscriptionPlanId = 'free' | 'sprint' | 'standard' | 'pro' | 'staff';
export type SubscriptionSource = 'payment' | 'gift' | 'promo' | 'staff';

export interface PlanLimits {
  compareEngines: boolean;
  externalEssayVersions: boolean;
  contextualGrammar: boolean;
  liveVoiceCoach: boolean;
  flashcardsFromDrafts: boolean;
  priorityExternalModel: boolean;
  dailyExternalAiRequests: number;
  dailyEssayChecks: number;
  dailyLiveCoachMinutes: number;
  maxEssayWordsTask1: number;
  maxEssayWordsTask2: number;
}

export interface UserEntitlements {
  isVip: boolean;
  plan: SubscriptionPlanId;
  expiresAt: string | null;
  source: SubscriptionSource | null;
  limits: PlanLimits;
}

export interface UserSubscriptionSummary {
  tier: 'free' | 'sprint' | 'standard' | 'pro';
  status: 'inactive' | 'active' | 'gifted' | 'expired';
  period?: 'days' | 'week' | 'month' | 'year' | null;
  durationDays?: number | null;
  startedAt?: string | null;
  expiresAt?: string | null;
  daysLeft: number | null;
  source?: SubscriptionSource | null;
  giftedByEmail?: string | null;
  giftNote?: string | null;
}

export interface UserAccessState {
  userId: number;
  email: string;
  role: 'user' | 'manager' | 'admin';
  isPrimaryAdmin: boolean;
  isAdmin: boolean;
  isManager: boolean;
  hasVipAccess: boolean;
  isFreeAdminAccess: boolean;
  countryCode: string;
  currencyCode: string;
  subscription: UserSubscriptionSummary;
  entitlements?: UserEntitlements;
  trialCheckUsed?: boolean;
}

export interface AdminUserRow {
  id: number;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  role: 'user' | 'manager' | 'admin';
  isPrimaryAdmin: boolean;
  countryCode: string;
  currencyCode: string;
  onboardingCompleted: boolean;
  subscription: UserSubscriptionSummary;
  hasVipAccess: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StaffAssignmentRow {
  id: number;
  email: string;
  role: 'admin' | 'manager';
  assignedByEmail: string;
  note: string | null;
  isActiveUser: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUsersAnalyticsResponse {
  totalUsers: number;
  vipUsersCount: number;
  giftedUsersCount: number;
  adminUsersCount: number;
  managerUsersCount: number;
  byCountry: Array<{
    countryCode: string;
    countryNameRu: string;
    currencyCode: string;
    count: number;
    vipCount: number;
  }>;
  byTariff: Array<{
    tierKey: string;
    labelRu: string;
    count: number;
  }>;
  users: AdminUserRow[];
  staffAssignments: StaffAssignmentRow[];
}

export interface PromoCodeRow {
  id: number;
  code: string;
  tier: 'sprint' | 'standard' | 'pro';
  period: 'days' | 'week' | 'month' | 'year';
  durationDays: number;
  maxUses: number | null;
  usedCount: number;
  isActive: boolean;
  note: string | null;
  createdByEmail: string;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminPromoCodesResponse {
  totalCodes: number;
  activeCodesCount: number;
  totalRedemptionsCount: number;
  promoCodes: PromoCodeRow[];
}

export interface PromoRedemptionResult {
  ok: boolean;
  access: UserAccessState;
  promo: {
    code: string;
    tier: 'sprint' | 'standard' | 'pro';
    period: 'days' | 'week' | 'month' | 'year';
    durationDays: number;
  };
  message: string;
}

export interface AppDatabase {
  tasks: WritingTask[];
  mockTests: MockTest[];
  submissions: Submission[];
  errorJournal: ErrorJournalEntry[];
  exercises: PersonalizedExercise[];
  flashcards: VocabularyFlashcard[];
  complaints: ComplaintRecord[];
  drafts: Record<string, DraftEntry>;
  settings: EvaluationSettings;
  speakingTopics: SpeakingTopic[];
  speakingMockTests: SpeakingMockTest[];
  speakingSessions: SpeakingSessionRecord[];
  userProfile: UserProfile;
  leaderboard: LeaderboardEntry[];
  dailyTip?: DailyTip | null;
  aiUsageLog?: AiUsageRecord[];
  lastCalibration?: CalibrationReport | null;
  diagnosticIntake?: DiagnosticIntakePayload | null;
  studyPlan?: UserStudyPlanState | null;
  access?: UserAccessState;
}

export interface AnalysisProgressEvent {
  percent: number;
  stageKey:
    | 'connect'
    | 'criteria'
    | 'checklist'
    | 'annotations'
    | 'revision_diff'
    | 'anchoring'
    | 'saving'
    | 'done';
  stage: string;
  detail: string;
  taskNumber?: TaskNumber;
  taskStepLabel?: string;
  charsReceived: number;
  annotationsDetected: number;
  elapsedSec: number;
  estimatedRemainingSec: number | null;
}

export type AIApiConnectionState =
  | 'checking'
  | 'online'
  | 'processing'
  | 'degraded'
  | 'offline'
  | 'unconfigured';

export interface AIHealthStatus {
  status: Exclude<AIApiConnectionState, 'checking'>;
  configured: boolean;
  model: string;
  activeRequests: number;
  latencyMs: number | null;
  checkedAt: string;
  lastSuccessAt: string | null;
  message: string;
}

export type MasteryQuizQuestionType =
  | 'context_replacement'
  | 'academic_upgrade'
  | 'error_identification'
  | 'precision_match';

export interface MasteryQuizQuestion {
  id: string;
  targetWord: string;
  expectedCorrection: string;
  ruleKey: string;
  subRule: string;
  category: AnnotationCategory;
  questionType: MasteryQuizQuestionType;
  prompt: string;
  contextSentence: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  occurrences: number;
  taskTitle?: string;
  model_used?: string;
  prompt_version?: string;
}

export interface MasteryQuizPayload {
  id: string;
  questions: MasteryQuizQuestion[];
  engine: 'internal' | 'external';
  sourceWords: string[];
  model_used?: string;
  prompt_version?: string;
  createdAt: string;
}

export type FunnelEventName =
  | 'landing_view'
  | 'signup'
  | 'trial_check_done'
  | 'paywall_view'
  | 'checkout_start'
  | 'payment_success';

export interface PublicPlanCatalogItem {
  id: 'free' | 'sprint' | 'standard' | 'pro';
  isPaid: boolean;
  hidden: boolean;
  displayOrder: number;
  nameRu: string;
  taglineRu: string;
  badgeRu: string;
  audienceRu: string;
  examDateDriven: boolean;
  recommendedDays: number | null;
  examDateUsed: string | null;
  daysUntilExamRaw: number | null;
  defaultPeriod: 'days' | 'week' | 'month' | 'year' | null;
  allowedPeriods: Array<'days' | 'week' | 'month' | 'year'>;
  usdPerDay: number | null;
  pricesUsd: Partial<Record<'week' | 'month' | 'year', number>>;
  previewUsd: number;
  previewLocal: number;
  previewCurrencyCode: string;
  previewFormatted: string;
  featuresRu: string[];
  limits: PlanLimits;
}

export interface TrialCheckErrorPreview {
  originalPhrase: string;
  correction: string;
  category: string;
  explanation: string;
}

export interface TrialCheckCriterionPreview {
  name: string;
  band: number;
  explanation: string;
  evidenceQuotes?: string[];
  whyNotHigherBand?: string;
}

export interface TrialCheckResult {
  mode: 'writing' | 'speaking';
  promptText: string;
  text: string;
  wordCount: number;
  overallBand: number;
  bandLow: number;
  bandHigh: number;
  summaryTeaser: string;
  topTwoErrors: TrialCheckErrorPreview[];
  totalErrorsFound: number;
  totalCriteriaCount: number;
  isVipUnlocked: boolean;
  modelUsed?: string;
  promptVersion?: string;
  createdAt: string;
  criteriaBreakdown?: TrialCheckCriterionPreview[];
  actionPlanSteps?: string[];
  sentenceRewrites?: TrialCheckErrorPreview[];
  lockedPreview: {
    criteriaNames: string[];
    hiddenPlanStepsCount: number;
    hiddenCorrectionsCount: number;
  };
}

export interface AdminFunnelStageRow {
  eventName: FunnelEventName;
  labelRu: string;
  count: number;
  uniqueActors: number;
  conversionFromPrevPercent: number;
  conversionFromLandingPercent: number;
  dropOffPercent: number;
}

export interface AdminFunnelAnalyticsResponse {
  days: number;
  sinceIso: string;
  totals: {
    landingViews: number;
    signups: number;
    trialChecksDone: number;
    paywallViews: number;
    checkoutStarts: number;
    paymentSuccesses: number;
    overallConversionPercent: number;
    trialToPaymentPercent: number;
  };
  stages: AdminFunnelStageRow[];
  dailySeries: Array<{
    date: string;
    landing_view: number;
    signup: number;
    trial_check_done: number;
    paywall_view: number;
    checkout_start: number;
    payment_success: number;
  }>;
  recentEvents: Array<{
    id: number;
    eventName: FunnelEventName;
    userId: number | null;
    userEmail: string | null;
    source: string | null;
    createdAt: string;
  }>;
}

export interface OutlineCoachParagraphSlot {
  id: string;
  role: string;
  targetWords: string;
  coachingNote: string;
  thesisOrGoal: string;
  starterFrameEn: string;
  keyConnectors: string[];
}

export interface Band8UpgradeDrillItem {
  id: string;
  focusCriterion: 'TA/TR' | 'CC' | 'LR' | 'GRA';
  calqueWarning: string;
  weakSentenceEn: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  insertPhraseEn: string;
}

export interface WritingOutlineCoachPayload {
  strategySummary: string;
  thesisStarterEn: string;
  paragraphPlan: OutlineCoachParagraphSlot[];
  band8Lexis: Array<{ phraseEn: string; usageNote: string }>;
  drills: Band8UpgradeDrillItem[];
  sourceEngine: 'external_ai' | 'local_coach';
  model_used: string;
  prompt_version: string;
}
