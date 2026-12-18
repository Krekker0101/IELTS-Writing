import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

export function validateBody<T extends z.ZodTypeAny>(schema: T) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const fieldPath = firstIssue?.path?.length ? `${firstIssue.path.join('.')}: ` : '';
      res.status(400).json({
        error: `Некорректные данные запроса (${fieldPath}${firstIssue?.message || 'ошибка валидации'}).`,
      });
      return;
    }
    req.body = parsed.data;
    next();
  };
}

const ieltsFormatSchema = z.enum(['academic', 'general']);
const taskNumberSchema = z.union([z.literal(1), z.literal(2)]);
const practiceModeSchema = z.enum(['exam', 'practice', 'learning']);
const assessmentEngineModeSchema = z.enum(['internal', 'external', 'compare']);
const binaryEngineSchema = z.enum(['internal', 'external']);
const speakingPartSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const speakingModeSchema = z.enum(['practice', 'exam', 'coaching', 'learning']);
const coachPersonaSchema = z.enum(['classic', 'strict', 'supportive']);
const coachVoiceSchema = z.enum(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
const paidTierSchema = z.enum(['sprint', 'standard', 'pro']);
const billingPeriodSchema = z.enum(['days', 'week', 'month', 'year']);

const timeDistributionSchema = z
  .object({
    planningSec: z.number().min(0).max(86_400).optional(),
    writingSec: z.number().min(0).max(86_400).optional(),
    reviewingSec: z.number().min(0).max(86_400).optional(),
    totalSec: z.number().min(0).max(86_400).optional(),
    source: z.enum(['tracked', 'estimated']).optional(),
  })
  .optional();

const focusEventSchema = z.object({
  type: z.enum(['fullscreen_exit', 'tab_hidden', 'window_blur']),
  at: z.string().max(64),
});

const skillBandsSchema = z.object({
  listening: z.number().min(0).max(9),
  reading: z.number().min(0).max(9),
  writing: z.number().min(0).max(9),
  speaking: z.number().min(0).max(9),
});

export const emptyBodySchema = z.object({}).optional().default({});

export const billingCountryBodySchema = z.object({
  countryCode: z.string().trim().min(2).max(8),
});

export const billingCheckoutBodySchema = z.object({
  planId: paidTierSchema.optional(),
  tier: paidTierSchema.optional(),
  period: billingPeriodSchema.optional(),
  days: z.number().int().min(1).max(30).optional(),
  paymentMethodId: z.string().trim().min(2).max(40).optional(),
});

export const billingSubscribeBodySchema = billingCheckoutBodySchema;

export const adminGiftBodySchema = z.object({
  tier: paidTierSchema.optional(),
  period: billingPeriodSchema.optional(),
  days: z.number().int().min(1).max(366).optional(),
  durationDays: z.number().int().min(1).max(366).optional(),
  note: z.string().max(300).optional(),
  giftNote: z.string().max(300).optional(),
});

export const adminStaffBodySchema = z.object({
  email: z.string().trim().email('Укажите корректный email сотрудника.').max(200),
  role: z.enum(['admin', 'manager', 'user']).optional(),
  note: z.string().max(300).optional(),
});

export const redeemPromoBodySchema = z.object({
  code: z.string().trim().min(1, 'Введите промокод для активации VIP.').max(64),
});

export const createPromoBodySchema = z.object({
  code: z.string().trim().max(64).optional().nullable(),
  tier: paidTierSchema.optional(),
  period: billingPeriodSchema.optional(),
  durationDays: z.number().int().min(1).max(366).optional(),
  maxUses: z.number().int().min(1).max(100_000).optional().nullable(),
  expiresAt: z.string().max(64).optional().nullable(),
  note: z.string().max(300).optional().nullable(),
});

export const diagnosticAnalyzePlanBodySchema = z.object({
  learnerName: z.string().max(120).optional(),
  format: ieltsFormatSchema.optional(),
  purpose: z.enum(['university', 'immigration', 'career', 'personal']).optional(),
  examDate: z.string().max(32).optional(),
  dailyGoalMinutes: z.number().min(5).max(360).optional(),
  preferredTimeOfDay: z.enum(['morning', 'afternoon', 'evening', 'flexible']).optional(),
  taperDaysBeforeExam: z.union([z.literal(2), z.literal(3)]).optional(),
  restDays: z.array(z.string().max(32)).max(7).optional(),
  currentOverallBand: z.number().min(0).max(9).optional(),
  skillBands: skillBandsSchema.partial().optional(),
  targetBand: z.number().min(0).max(9).optional(),
  targetSkillMinimums: skillBandsSchema.partial().optional(),
  levelSource: z
    .enum(['official_ielts', 'mock_test', 'mini_diagnostic', 'self_estimate'])
    .optional(),
  weaknesses: z.array(z.string().max(200)).max(25).optional(),
  miniDiagnostic: z
    .object({
      grammarChoiceIndex: z.number().int().min(0).max(10).optional(),
      vocabChoiceIndex: z.number().int().min(0).max(10).optional(),
      strategyChoiceIndex: z.number().int().min(0).max(10).optional(),
      writingSampleText: z.string().max(4000).optional(),
      speakingConfidenceLevel: z.enum(['low', 'moderate', 'high']).optional(),
      readingSpeedComfort: z.enum(['struggle_time', 'moderate', 'comfortable']).optional(),
    })
    .optional(),
});

export const createTaskBodySchema = z.object({
  title: z.string().max(240).optional(),
  format: ieltsFormatSchema.optional(),
  taskNumber: taskNumberSchema.optional(),
  taskType: z.string().max(120).optional(),
  promptText: z.string().trim().min(1, 'Текст задания обязателен.').max(12_000),
  bulletPoints: z.array(z.string().max(500)).max(12).optional(),
  imageUrl: z.string().max(8_000_000).optional(),
  chartSpec: z.record(z.string(), z.unknown()).optional(),
  tags: z.array(z.string().max(60)).max(20).optional(),
  difficulty: z.enum(['Band 6.0', 'Band 7.0', 'Band 8.0+']).optional(),
  recommendedMinutes: z.number().int().min(1).max(180).optional(),
  isCustom: z.boolean().optional(),
  aiDetectedType: z.string().max(120).optional(),
  learningHints: z
    .object({
      outline: z.array(z.string().max(500)).max(12),
      keyVocabulary: z.array(z.string().max(200)).max(30),
      pitfalls: z.array(z.string().max(500)).max(12),
    })
    .optional(),
});

export const updateTaskBodySchema = createTaskBodySchema.partial();

export const createMockTestBodySchema = z.object({
  title: z.string().trim().min(1).max(200),
  format: ieltsFormatSchema.optional(),
  description: z.string().max(2000).optional(),
  difficulty: z.enum(['Band 6.0', 'Band 7.0', 'Band 8.0+']).optional(),
  task1Id: z.string().trim().min(1).max(128),
  task2Id: z.string().trim().min(1).max(128),
});

export const putDraftBodySchema = z.object({
  task1Text: z.string().max(40_000).optional(),
  task2Text: z.string().max(40_000).optional(),
  remainingSeconds: z.number().min(0).max(86_400).optional(),
  startedAtIso: z.string().max(64).optional(),
  bookmarked: z.boolean().optional(),
  bookmarkTitle: z.string().max(240).optional(),
});

export const classifyTopicBodySchema = z.object({
  promptText: z.string().trim().min(1, 'Введите текст условия задания для классификации.').max(8000),
  formatHint: ieltsFormatSchema.optional(),
  taskNumberHint: taskNumberSchema.optional(),
  imageUrl: z.string().max(8_000_000).optional(),
});

const submissionTaskPartInputSchema = z.object({
  taskId: z.string().trim().min(1).max(128),
  essayText: z.string().max(40_000),
  timeSpentSec: z.number().min(0).max(86_400).optional().default(0),
  timeDistribution: timeDistributionSchema,
});

export const evaluateSubmissionBodySchema = z.object({
  mode: z.union([z.literal('mock'), practiceModeSchema]).optional().default('practice'),
  format: ieltsFormatSchema.optional().default('academic'),
  engineMode: assessmentEngineModeSchema.optional(),
  mockTestId: z.string().max(128).optional(),
  draftKey: z.string().max(200).optional(),
  task1: submissionTaskPartInputSchema.optional(),
  task2: submissionTaskPartInputSchema.optional(),
  focusEvents: z.array(focusEventSchema).max(200).optional(),
});

export const reviseSubmissionBodySchema = z.object({
  taskNumber: taskNumberSchema,
  revisedText: z.string().trim().min(1, 'Исправленный текст не может быть пустым.').max(40_000),
  engineMode: assessmentEngineModeSchema.optional(),
});

export const runSecondaryEngineBodySchema = z.object({
  taskNumber: taskNumberSchema,
  targetEngine: binaryEngineSchema.optional(),
});

export const generateVersionBodySchema = z.object({
  taskNumber: taskNumberSchema,
  mode: z.enum(['minimal_fix', 'band7_plus', 'band8_demo', 'model_answer']),
  engine: binaryEngineSchema.optional(),
});

export const contextualGrammarBodySchema = z.object({
  taskNumber: taskNumberSchema.optional(),
  revisionVersion: z.number().int().min(1).max(1000).optional(),
});

export const engineSelectBodySchema = z.object({
  engine: binaryEngineSchema.optional(),
});

export const masteryQuizAnswerBodySchema = z.object({
  ruleKey: z.string().max(200).optional(),
  subRule: z.string().max(200).optional(),
  category: z.string().max(120).optional(),
  isCorrect: z.boolean().optional(),
});

export const flashcardsGenerateBodySchema = z.object({
  engine: binaryEngineSchema.optional(),
  focusSubRule: z.string().max(200).optional(),
});

export const flashcardsFromDraftsBodySchema = z.object({
  liveDraft: z
    .object({
      draftKey: z.string().max(200),
      title: z.string().max(240).optional(),
      task1Text: z.string().max(40_000).optional(),
      task2Text: z.string().max(40_000).optional(),
    })
    .optional(),
  maxCards: z.number().int().min(1).max(20).optional(),
});

export const dailyTipGenerateBodySchema = z.object({
  forceRefresh: z.boolean().optional(),
  dateIso: z.string().max(32).optional(),
});

export const exerciseAnswerBodySchema = z.object({
  selectedIndex: z.number().int().min(0).max(20),
});

export const complaintCreateBodySchema = z.object({
  submissionId: z.string().max(128).optional(),
  taskNumber: taskNumberSchema.optional(),
  annotationId: z.string().max(128).optional(),
  originalPhrase: z.string().max(2000).optional(),
  correction: z.string().max(2000).optional(),
  category: z.string().max(120).optional(),
  reason: z.string().trim().min(1, 'Укажите причину жалобы.').max(2000),
});

export const complaintUpdateBodySchema = z.object({
  status: z.enum(['open', 'resolved', 'dismissed']),
});

export const deleteAccountBodySchema = z.object({
  confirmText: z.literal('DELETE'),
});

export const putSettingsBodySchema = z.object({
  feedbackLanguage: z.enum(['ru', 'en']).optional(),
  strictness: z.enum(['standard', 'strict']).optional(),
  customExaminerNote: z.string().max(2000).optional(),
  preferredEngine: assessmentEngineModeSchema.optional(),
  externalModel: z.enum(['primary', 'fast']).optional(),
  timerMode: z.enum(['timed', 'untimed']).optional(),
});

export const createSpeakingTopicBodySchema = z.object({
  title: z.string().trim().min(1, 'Укажите название Speaking-темы.').max(240),
  description: z.string().max(2000).optional(),
  part: speakingPartSchema.optional(),
  difficulty: z.enum(['Band 6.0', 'Band 7.0', 'Band 8.0+']).optional(),
  tags: z.array(z.string().max(60)).max(20).optional(),
  isCustom: z.boolean().optional(),
  sourceLabel: z.string().max(120).optional(),
  questions: z
    .array(
      z.object({
        id: z.string().max(128).optional(),
        text: z.string().max(1000),
        source: z.enum(['user', 'ai', 'platform', 'bank']).optional(),
      })
    )
    .max(30)
    .optional(),
  cueCard: z
    .object({
      prompt: z.string().max(1000),
      bullets: z.array(z.string().max(300)).max(8),
      prepSeconds: z.number().int().min(10).max(300).optional(),
      speakSeconds: z.number().int().min(30).max(600).optional(),
    })
    .optional(),
  linkedPart3TopicId: z.string().max(128).optional(),
  notes: z.string().max(4000).optional(),
});

export const createSpeakingMockTestBodySchema = z.object({
  title: z.string().trim().min(1).max(240),
  description: z.string().max(2000).optional(),
  difficulty: z.enum(['Band 6.0', 'Band 7.0', 'Band 8.0+']).optional(),
  part1TopicId: z.string().trim().min(1).max(128),
  part2TopicId: z.string().trim().min(1).max(128),
  part3TopicId: z.string().trim().min(1).max(128),
});

export const suggestSpeakingQuestionsBodySchema = z.object({
  title: z.string().trim().min(1, 'Укажите название темы для генерации вопросов.').max(240),
  part: speakingPartSchema.optional(),
  description: z.string().max(2000).optional(),
  existingQuestions: z.array(z.string().max(500)).max(30).optional(),
});

export const ttsBodySchema = z.object({
  text: z.string().trim().min(1, 'Текст для озвучки обязателен.').max(3000),
  voiceName: coachVoiceSchema.optional(),
  mode: speakingModeSchema.optional(),
  persona: coachPersonaSchema.optional(),
});

export const speakingTurnBodySchema = z.object({
  topicTitle: z.string().max(240).optional(),
  part: speakingPartSchema.optional(),
  questionText: z.string().max(2000).optional(),
  mode: speakingModeSchema.optional(),
  persona: coachPersonaSchema.optional(),
  voiceName: coachVoiceSchema.optional(),
  durationSec: z.number().min(0).max(3600).optional(),
  history: z
    .array(
      z.object({
        question: z.string().max(2000),
        transcript: z.string().max(12_000),
      })
    )
    .max(50)
    .optional(),
  audioBase64: z.string().max(18_000_000).optional(),
  mimeType: z.string().max(120).optional(),
  typedFallbackText: z.string().max(12_000).optional(),
  nextQuestionText: z.string().max(2000).optional(),
  skipNextTts: z.boolean().optional(),
});

export const speakingEvaluateBodySchema = z.object({
  topicId: z.string().max(128).optional(),
  mockTestId: z.string().max(128).optional(),
  title: z.string().max(240).optional(),
  part: speakingPartSchema.optional(),
  isFullMock: z.boolean().optional(),
  mode: speakingModeSchema.optional(),
  persona: coachPersonaSchema.optional(),
  durationSec: z.number().min(0).max(7200).optional(),
  turns: z
    .array(z.record(z.string(), z.unknown()))
    .min(1, 'Нет записанных ответов для оценки.')
    .max(60),
  focusEvents: z.array(focusEventSchema).max(200).optional(),
});

export const speakingConversationBodySchema = z.object({
  topicTitle: z.string().max(240).optional(),
  persona: coachPersonaSchema.optional(),
  mistakeStreak: z.number().int().min(0).max(1000).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['coach', 'user']),
        text: z.string().max(10_000),
      })
    )
    .max(100)
    .optional(),
  audioBase64: z.string().max(18_000_000).optional(),
  mimeType: z.string().max(120).optional(),
  typedText: z.string().max(10_000).optional(),
});

export const speakingCoachTurnStreamBodySchema = speakingConversationBodySchema.extend({
  action: z.enum(['start', 'reply', 'topic_change']).optional(),
  voiceName: coachVoiceSchema.optional(),
});

// Strict allowlist for PUT /api/profile: xp, streakDays, lastActiveDate, activityDates,
// role, and email remain strictly server-controlled.
export const putProfileBodySchema = z.object({
  name: z.string().trim().max(120).optional(),
  photoUrl: z.string().max(2000).optional().nullable(),
  onboardingCompleted: z.boolean().optional(),
  format: ieltsFormatSchema.optional(),
  currentBand: z.number().min(0).max(9).optional(),
  skillBands: skillBandsSchema.optional(),
  targetSkillMinimums: skillBandsSchema.optional(),
  targetBand: z.number().min(0).max(9).optional(),
  examDate: z.string().max(32).optional(),
  taperDaysBeforeExam: z.union([z.literal(2), z.literal(3)]).optional(),
  priorityCriteria: z.array(z.string().max(120)).max(12).optional(),
  coachPersona: coachPersonaSchema.optional(),
  coachVoice: coachVoiceSchema.optional(),
  coachSpeed: z.number().min(0.5).max(2.0).optional(),
  storeAudioRecordings: z.boolean().optional(),
  audioRetentionDays: z.number().int().min(1).max(365).optional(),
  dailyGoalMinutes: z.number().int().min(5).max(360).optional(),
  restDays: z.array(z.string().max(32)).max(7).optional(),
  completedDailyTaskIds: z.array(z.string().max(128)).max(100).optional(),
  fontSize: z.enum(['normal', 'large']).optional(),
  highContrast: z.boolean().optional(),
  reducedMotion: z.boolean().optional(),
  reducedTransparency: z.boolean().optional(),
  showHeroBanner: z.boolean().optional(),
  leaderboardUsername: z.string().max(48).optional(),
  showUsernameOnLeaderboard: z.boolean().optional(),
  uiLanguage: z.enum(['ru', 'en', 'tg']).optional(),
  timezone: z.string().trim().min(2).max(80).optional(),
  unlockedAchievements: z
    .array(
      z.object({
        id: z.string().max(64),
        unlockedAt: z.string().max(64),
      })
    )
    .max(50)
    .optional(),
});

const toeflGameIdSchema = z.enum([
  'word-quest',
  'word-rush',
  'memory-match',
  'word-builder',
  'boss-battle',
  'word-detective',
  'sentence-architect',
  'word-defender',
]);

export const trialCheckBodySchema = z.object({
  mode: z.enum(['writing', 'speaking']),
  promptText: z.string().trim().min(5, 'Введите вопрос или тему задания.').max(3000),
  text: z.string().trim().min(20, 'Ответ слишком короткий для AI-проверки.').max(12_000),
});

export const analyticsFunnelBodySchema = z.object({
  eventName: z.enum(['landing_view', 'paywall_view']),
  sessionId: z.string().trim().max(128).optional(),
  source: z.string().trim().max(80).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const toeflSessionStartBodySchema = z.object({
  gameId: toeflGameIdSchema,
  mode: z.string().max(64).optional(),
  wordSet: z
    .enum(['awl', 'education', 'environment', 'technology', 'health', 'mistakes'])
    .optional(),
  regionIndex: z.number().int().min(0).max(50).optional(),
  levelIndex: z.number().int().min(0).max(50).optional(),
});

export const toeflSessionAnswerBodySchema = z.object({
  sessionId: z.string().trim().min(1).max(128),
  wordId: z.string().trim().min(1).max(128),
  dimension: z.enum([
    'recognition',
    'translation',
    'definition',
    'spelling',
    'synonym',
    'collocation',
    'context',
    'production',
  ]),
  correct: z.boolean(),
  responseMs: z.number().min(0).max(300_000).optional().default(4000),
});

export const toeflSessionCompleteBodySchema = z.object({
  sessionId: z.string().trim().min(1).max(128),
  gameId: toeflGameIdSchema,
  mode: z.string().max(64).optional(),
  score: z.number().min(0).max(1_000_000),
  correctCount: z.number().int().min(0).max(1000),
  totalQuestions: z.number().int().min(0).max(1000),
  maxCombo: z.number().int().min(0).max(1000),
  regionIndex: z.number().int().min(0).max(50).optional(),
  levelIndex: z.number().int().min(0).max(50).optional(),
  bossDefeated: z.boolean().optional(),
  perfectRun: z.boolean().optional(),
});

export const toeflSentenceEvaluateBodySchema = z.object({
  wordId: z.string().trim().min(1).max(128),
  sentence: z.string().trim().min(1).max(2000),
  preferExternalAi: z.boolean().optional(),
});

export const toeflPreferencesBodySchema = z.object({
  soundMuted: z.boolean().optional(),
  activeTheme: z
    .enum(['midnight-academy', 'emerald-sanctuary', 'solar-atelier', 'royal-obsidian'])
    .optional(),
  purchaseTheme: z
    .enum(['midnight-academy', 'emerald-sanctuary', 'solar-atelier', 'royal-obsidian'])
    .optional(),
});

export const toeflAdminImportBodySchema = z.object({
  format: z.enum(['json', 'csv', 'xlsx']),
  content: z.string().min(1).max(15_000_000),
  replaceCatalog: z.boolean().optional(),
});

export const notificationPreferencesBodySchema = z.object({
  timezone: z.string().trim().min(2).max(80).optional(),
  telegramReminderHour: z.number().int().min(0).max(23).optional(),
  telegramEnabled: z.boolean().optional(),
  weeklyEmailOptIn: z.boolean().optional(),
});

export const telegramTestBodySchema = z.object({
  kind: z.enum(['daily', 'streak', 'weekly', 'test']).optional().default('test'),
});

export const weeklyEmailTestBodySchema = z.object({
  dryRun: z.boolean().optional(),
});

export const speakingImproveBodySchema = z.object({
  forceRefresh: z.boolean().optional(),
});

export const writingOutlineCoachBodySchema = z.object({
  taskId: z.string().max(128).optional(),
  taskNumber: taskNumberSchema,
  format: ieltsFormatSchema.optional().default('academic'),
  taskType: z.string().trim().min(1).max(120),
  promptText: z.string().trim().min(10).max(8000),
  uiLanguage: z.enum(['ru', 'en', 'tg']).optional().default('ru'),
  currentDraftText: z.string().max(25_000).optional(),
  useAi: z.boolean().optional().default(true),
});
