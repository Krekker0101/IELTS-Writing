import 'dotenv/config';
import http from 'http';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import type {
  AchievementId,
  AnalysisProgressEvent,
  AppDatabase,
  AssessmentEngineMode,
  CoachPersona,
  CoachVoiceName,
  ComplaintRecord,
  DiagnosticIntakePayload,
  DraftEntry,
  EssayVersionGenerationMode,
  EvaluationSettings,
  FocusEventRecord,
  IeltsFormat,
  MockTest,
  PracticeMode,
  SpeakingMockTest,
  SpeakingMode,
  SpeakingPartNumber,
  SpeakingSessionRecord,
  SpeakingTopic,
  SpeakingTurnRecord,
  Submission,
  TaskEvaluation,
  TaskNumber,
  TaskSubmissionPart,
  TimeDistributionBreakdown,
  UnlockedAchievement,
  UserProfile,
  UserStudyPlanState,
  WritingTask,
} from './src/types/ielts.ts';
import {
  requireAdmin,
  requireAuth,
  requireRole,
  requireStaff,
  requireVip,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { createPool } from './src/db/index.ts';
import {
  adminApiLimiter,
  apiNotFoundHandler,
  authApiLimiter,
  CorsForbiddenError,
  createHelmetMiddleware,
  createStrictCorsMiddleware,
  generalApiLimiter,
  promoApiLimiter,
} from './server/security.ts';
import {
  adminGiftBodySchema,
  adminStaffBodySchema,
  billingCheckoutBodySchema,
  billingCountryBodySchema,
  billingSubscribeBodySchema,
  classifyTopicBodySchema,
  complaintCreateBodySchema,
  complaintUpdateBodySchema,
  contextualGrammarBodySchema,
  createMockTestBodySchema,
  createPromoBodySchema,
  createSpeakingMockTestBodySchema,
  createSpeakingTopicBodySchema,
  createTaskBodySchema,
  dailyTipGenerateBodySchema,
  deleteAccountBodySchema,
  diagnosticAnalyzePlanBodySchema,
  emptyBodySchema,
  engineSelectBodySchema,
  evaluateSubmissionBodySchema,
  exerciseAnswerBodySchema,
  flashcardsFromDraftsBodySchema,
  flashcardsGenerateBodySchema,
  generateVersionBodySchema,
  masteryQuizAnswerBodySchema,
  putDraftBodySchema,
  putProfileBodySchema,
  putSettingsBodySchema,
  redeemPromoBodySchema,
  reviseSubmissionBodySchema,
  runSecondaryEngineBodySchema,
  speakingCoachTurnStreamBodySchema,
  speakingConversationBodySchema,
  speakingEvaluateBodySchema,
  speakingTurnBodySchema,
  suggestSpeakingQuestionsBodySchema,
  toeflAdminImportBodySchema,
  toeflPreferencesBodySchema,
  toeflSentenceEvaluateBodySchema,
  toeflSessionAnswerBodySchema,
  toeflSessionCompleteBodySchema,
  toeflSessionStartBodySchema,
  ttsBodySchema,
  updateTaskBodySchema,
  validateBody,
} from './server/schemas.ts';
import {
  adminAuth,
  canUseIdentityToolkitAdminApi,
  isIdentityToolkitBlockedError,
  markIdentityToolkitBlocked,
} from './src/lib/firebase-admin.ts';
import {
  assignStaffRoleByEmail,
  createPendingCheckout,
  createPromoCode,
  deletePromoCode,
  getEntitlements,
  getUserAccessState,
  giftUserSubscription,
  listAdminPromoCodes,
  listAdminUsersAnalytics,
  processPaymentWebhookEvent,
  redeemPromoCode,
  revokeUserSubscription,
  setUserOnboardingCompleted,
  updatePromoCodeStatus,
  updateUserCountryPreference,
} from './src/db/users.ts';
import {
  calculateServerPlanQuote,
  getPublicPlansCatalog,
  PAYMENT_METHODS,
} from './server/config/plans.ts';
import { AUDIO_STORAGE_CONFIG } from './server/config/storage.ts';
import { readSpeakingAudioObject } from './server/storage/audioStorage.ts';
import { getPaymentProvider } from './server/payments/PaymentProvider.ts';
import {
  normalizeCountryCode,
  PLAN_CATALOG,
  type BillingPeriod,
  type PaidSubscriptionTier,
  type UserRole,
} from './src/utils/pricing.ts';
import {
  autoRecalculateStudyPlanInDb,
  buildGlobalLeaderboardFromDb,
  readGlobalToeflVocabDb,
  readUserDb,
  readUserToeflDb,
  saveUserDiagnosticAndStudyPlan,
  updateUserStudyPlan,
  withUserLock,
  writeGlobalToeflVocabDb,
  writeUserDb,
  writeUserToeflDb,
} from './server/dbStore.ts';
import {
  clearUserProgressNormalized,
  createNormalizedComplaint,
  deleteAllSpeakingAudioForUser,
  deleteNormalizedDraft,
  exportFullUserDataJson,
  getAudioPathForUserTurn,
  loadGlobalIeltsCatalog,
  loadNormalizedSpeakingSessions,
  purgeAllUserDatabaseData,
  purgeExpiredSpeakingAudioObjects,
  saveGlobalCatalogKey,
  syncNormalizedSpeakingSession,
  syncNormalizedSubmission,
  syncWritingMistakesForSubmission,
  updateMistakeMasteryInDb,
  updateNormalizedComplaintStatus,
  upsertNormalizedDraft,
} from './server/normalizedStore.ts';
import { generateDiagnosticAndPlan } from './server/diagnosticAi.ts';
import {
  awardStudyXp,
  calculateOverallWritingBand,
  countWords,
} from './server/store.ts';
import {
  checkGeminiApiHealth,
  checkRevisionStreamWithAI,
  classifyCustomTopicWithAI,
  enrichSubmissionContextualGrammarWithAI,
  evaluateEssayStreamWithAI,
  extractDraftVocabularyWithAI,
  generateDailyTipWithAI,
  generateEssayVersionWithAI,
  generateMasteryQuizWithAI,
  generatePersonalizedExercisesWithAI,
  generateVocabularyFlashcardsWithAI,
  type GeminiProgressUpdate,
} from './server/gemini.ts';
import {
  enforceDailyAiRequestQuota,
  enforceEssayQuotaAndLength,
  enforceLiveCoachQuota,
  listAiUsageRecords,
  resolveExternalModelProfile,
  type QuotaViolationResult,
} from './server/config/ai.ts';
import {
  evaluateEssayWithInternalExaminer,
  generateLocalEssayVersion,
  generateLocalPersonalizedExercises,
} from './server/internalExaminer/index.ts';
import { extractVocabularyFlashcardsFromJournal } from './server/flashcardExtractor.ts';
import { generateLocalMasteryQuiz } from './server/masteryQuizGenerator.ts';
import { buildExaminerComparison } from './server/examinerComparison.ts';
import { scanDraftsForComplexVocabulary } from './src/utils/draftVocabularyScanner.ts';
import { runInternalCalibration } from './server/calibrationDataset.ts';
import {
  evaluateSpeakingSessionWithAI,
  generateCoachOpeningWithAI,
  generateExaminerSpeech,
  processSpeakingTurnWithAI,
  runCoachConversationTurnWithAI,
  streamExaminerSpeechPcm,
  suggestSpeakingQuestionsWithAI,
} from './server/speakingGemini.ts';
import {
  attachLiveCoachWebSocket,
  isUserLiveSessionActive,
} from './server/liveCoachBridge.ts';
import {
  DEFAULT_USER_PROFILE,
  SEED_MOCK_TESTS,
  SEED_SPEAKING_MOCK_TESTS,
  SEED_SPEAKING_TOPICS,
  SEED_TASKS,
} from './server/seedData.ts';
import { VALID_ACHIEVEMENT_IDS } from './src/utils/achievements.ts';
import type {
  ToeflAnswerPayload,
  ToeflCompleteSessionPayload,
  ToeflGameId,
  ToeflThemeId,
} from './src/types/toefl.ts';
import { readToeflRegions } from './server/toeflStore.ts';
import {
  exportVocabToCsv,
  exportVocabToXlsxBase64,
  validateAndParseImport,
} from './server/toeflImport.ts';
import {
  ACHIEVEMENTS_CATALOG,
  ALL_DIMENSIONS,
  THEMES_CATALOG,
  applySm2Update,
  buildAnalyticsSummary,
  checkAndUnlockAchievements,
  completeGameSession,
  evaluateSentenceArchitect,
  incrementMissions,
  recordSessionAnswer,
  startGameSession,
} from './server/toeflEngine.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(createHelmetMiddleware());
app.use(createStrictCorsMiddleware());

// Payment provider webhook MUST receive raw unparsed bytes for HMAC verification
// and MUST bypass the Firebase user auth gate.
app.post(
  '/api/billing/webhook',
  express.raw({ type: 'application/json', limit: '256kb' }),
  async (req, res) => {
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}));

    const provider = getPaymentProvider();
    const verification = provider.verifyWebhook(rawBody, req.headers);
    if (!verification.valid) {
      res.status(401).json({
        error: verification.reason || 'Недействительная подпись платёжного webhook.',
      });
      return;
    }

    try {
      const event = provider.parseEvent(rawBody);
      const outcome = await processPaymentWebhookEvent(event);
      res.status(200).json(outcome);
    } catch (err) {
      console.error('[billing/webhook] processing failed:', err);
      res.status(400).json({ error: 'Некорректное содержимое webhook-события.' });
    }
  }
);

const LARGE_PAYLOAD_PATHS = new Set([
  '/api/tasks',
  '/api/ai/classify-topic',
  '/api/speaking/turn',
  '/api/speaking/turn-stream',
  '/api/speaking/evaluate',
  '/api/speaking/conversation',
  '/api/speaking/coach/turn-stream',
  '/api/toefl/admin/import',
]);
const json1mb = express.json({ limit: '1mb' });
const json16mb = express.json({ limit: '16mb' });

app.use((req, res, next) => {
  if (
    LARGE_PAYLOAD_PATHS.has(req.path) ||
    (req.method === 'PUT' && req.path.startsWith('/api/tasks/'))
  ) {
    json16mb(req, res, next);
    return;
  }
  json1mb(req, res, next);
});

// General IP rate limiter before auth DB work
app.use('/api', generalApiLimiter);

// Global API Auth Gate: only health check & public overview are accessible prior to sign-in
app.use('/api', (req, res, next) => {
  if (req.path === '/ai/health' || req.path === '/public/overview') {
    next();
    return;
  }
  void requireAuth(req as AuthRequest, res, next);
});

// Route-group rate limiters & strict role guards
app.use('/api/auth', authApiLimiter);
app.use('/api/billing/redeem-promo', promoApiLimiter);
app.use('/api/promo', promoApiLimiter);
app.use('/api/admin', adminApiLimiter, requireRole('admin'));

// Simple per-user/IP rate limiting for AI endpoints
const aiRateWindowMs = 60_000;
const aiMaxRequestsPerMin = 30;
const aiRequestLog = new Map<string, number[]>();

function checkAiRateLimit(key: string): boolean {
  const now = Date.now();
  if (aiRequestLog.size > 5000) {
    for (const [k, list] of aiRequestLog.entries()) {
      const fresh = list.filter((t) => now - t < aiRateWindowMs);
      if (fresh.length === 0) aiRequestLog.delete(k);
      else aiRequestLog.set(k, fresh);
    }
  }
  const timestamps = (aiRequestLog.get(key) ?? []).filter((t) => now - t < aiRateWindowMs);
  if (timestamps.length >= aiMaxRequestsPerMin) {
    aiRequestLog.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  aiRequestLog.set(key, timestamps);
  return true;
}

function getRateLimitKey(req: AuthRequest): string {
  return req.user?.uid || req.ip || 'local';
}

function validateImagePayload(imageUrl?: string): string | null {
  if (!imageUrl) return null;
  if (imageUrl.startsWith('/src/assets/')) return null;
  if (imageUrl.startsWith('data:')) {
    const match = imageUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i);
    if (!match) {
      return 'Поддерживаются только изображения PNG, JPEG или WebP.';
    }
    const approxBytes = (match[2].length * 3) / 4;
    if (approxBytes > 5 * 1024 * 1024) {
      return 'Размер изображения не должен превышать 5 МБ.';
    }
    return null;
  }
  return 'Некорректный формат изображения.';
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('GEMINI_API_KEY')) {
    return {
      status: 500,
      message: 'Серверный ключ Gemini API не настроен. Проверьте Secrets в панели управления.',
    };
  }
  if (msg.includes('GenerateRequestsPerDay') || msg.includes('free_tier_requests')) {
    return {
      status: 429,
      message:
        'Исчерпан дневной лимит запросов бесплатного тарифа Gemini API (20 запросов/день). Повторите позже или переключитесь на Internal IELTS Examiner.',
    };
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Превышен лимит запросов к ИИ. Подождите 30–60 секунд или выберите Internal IELTS Examiner.',
    };
  }
  if (msg.includes('503') || msg.includes('UNAVAILABLE')) {
    return {
      status: 503,
      message:
        'Сервис ИИ временно перегружен из-за высокой нагрузки. Ваш текст сохранён — повторите отправку или используйте Internal IELTS Examiner.',
    };
  }
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Ошибка доступа к Gemini API. Проверьте корректность API-ключа.',
    };
  }
  return {
    status: 500,
    message: 'Ошибка при обработке запроса. Повторите попытку позже.',
  };
}

function sendQuotaError(
  res: express.Response,
  q: Extract<QuotaViolationResult, { ok: false }>
): void {
  if (q.retryAfterSec > 0) {
    res.setHeader('Retry-After', String(Math.ceil(q.retryAfterSec)));
  }
  res.status(q.status).json({
    code: q.code,
    quotaType: q.quotaType,
    resetAt: q.resetAt,
    retryAfterSec: q.retryAfterSec,
    limit: q.limit,
    used: q.used,
    error: q.error,
  });
}

async function runSinglePartAssessment(params: {
  task: WritingTask;
  essayText: string;
  settings: EvaluationSettings;
  engineMode: AssessmentEngineMode;
  userId?: number;
  onProgress?: (u: GeminiProgressUpdate) => void;
  previousEval?: TaskEvaluation;
  originalEssay?: string;
}): Promise<{
  evaluation: TaskEvaluation;
  secondaryEvaluation?: TaskEvaluation;
  comparisonReport?: ReturnType<typeof buildExaminerComparison>;
}> {
  const { task, essayText, settings, engineMode, userId, onProgress, previousEval, originalEssay } = params;

  if (engineMode === 'internal') {
    onProgress?.({
      percent: 32,
      stageKey: 'checklist',
      stage: 'Internal IELTS Examiner: структурный и смысловой разбор',
      detail: 'Анализируем синтаксис, коллокации, точность данных и требования задания…',
      charsReceived: essayText.length,
      annotationsDetected: 0,
    });
    const internalEval = evaluateEssayWithInternalExaminer(
      task,
      essayText,
      settings,
      previousEval,
      originalEssay
    );
    onProgress?.({
      percent: 90,
      stageKey: 'criteria',
      stage: 'Расчёт баллов и пошаговый разбор предложений',
      detail: `Готово замечаний: ${internalEval.annotations.length}`,
      charsReceived: essayText.length,
      annotationsDetected: internalEval.annotations.length,
    });
    return { evaluation: internalEval };
  }

  if (engineMode === 'external') {
    const extEval =
      previousEval && originalEssay
        ? await checkRevisionStreamWithAI(task, originalEssay, previousEval, essayText, settings, onProgress, userId)
        : await evaluateEssayStreamWithAI(task, essayText, settings, onProgress, userId);
    return { evaluation: extEval };
  }

  const internalEval = evaluateEssayWithInternalExaminer(
    task,
    essayText,
    settings,
    previousEval,
    originalEssay
  );

  onProgress?.({
    percent: 22,
    stageKey: 'checklist',
    stage: 'Internal Examiner завершил разбор · ждём External AI',
    detail: `Internal Band: ${internalEval.taskBand.toFixed(1)} (${internalEval.annotations.length} заметок). Сравниваем с External AI…`,
    charsReceived: essayText.length,
    annotationsDetected: internalEval.annotations.length,
  });

  try {
    const extEval =
      previousEval && originalEssay
        ? await checkRevisionStreamWithAI(task, originalEssay, previousEval, essayText, settings, onProgress, userId)
        : await evaluateEssayStreamWithAI(task, essayText, settings, onProgress, userId);

    const comparisonReport = buildExaminerComparison(
      internalEval,
      extEval,
      settings.feedbackLanguage
    );
    return {
      evaluation: internalEval,
      secondaryEvaluation: extEval,
      comparisonReport,
    };
  } catch (err) {
    const formatted = formatGeminiError(err);
    return {
      evaluation: {
        ...internalEval,
        chartUncertaintyNote: `External AI недоступен для сравнения (${formatted.message}). Показана независимая оценка Internal IELTS Examiner; вы можете повторить запуск второго движка кнопкой в отчёте.`,
      },
    };
  }
}

// Public Platform Overview (safe static catalog counts only — no user data)
app.get('/api/public/overview', (_req, res) => {
  res.json({
    writingTasksCount: SEED_TASKS.length,
    writingMocksCount: SEED_MOCK_TESTS.length,
    speakingTopicsCount: SEED_SPEAKING_TOPICS.length,
    speakingMocksCount: SEED_SPEAKING_MOCK_TESTS.length,
    toeflWordsCount: 1800,
    modules: [
      'Diagnostic & Personal Study Plan',
      'Academic & General Writing Studio',
      'Dual-Engine IELTS Examiner',
      'Speaking Lab & Live AI Coach',
      'Error Journal & Flashcards',
      'TOEFL 1,800 Vocabulary World',
    ],
  });
});

// Public AI Health
app.get('/api/ai/health', async (req, res) => {
  const forceProbe = req.query.force === '1' || req.query.force === 'true';
  const health = await checkGeminiApiHealth(forceProbe);
  res.json(health);
});

// Verified session inspection & sync
app.get('/api/auth/me', async (req: AuthRequest, res) => {
  const dbUser = req.dbUser!;
  const access = req.accessState ?? (await getUserAccessState(dbUser));
  res.json({
    userId: dbUser.id,
    email: dbUser.email,
    emailVerified: dbUser.emailVerified,
    role: access.role,
    access,
  });
});

app.post('/api/auth/sync', validateBody(emptyBodySchema), async (req: AuthRequest, res) => {
  const dbUser = req.dbUser!;
  const access = req.accessState ?? (await getUserAccessState(dbUser));
  res.json({
    ok: true,
    userId: dbUser.id,
    email: dbUser.email,
    emailVerified: dbUser.emailVerified,
    access,
  });
});

// Bootstrap authenticated user's isolated state + role/subscription access summary
app.get('/api/bootstrap', async (req: AuthRequest, res) => {
  try {
    const db = await readUserDb(req.dbUser!);
    const access = req.accessState ?? (await getUserAccessState(req.dbUser!));
    res.json({ ...db, access });
  } catch (err) {
    console.error('[bootstrap] failed:', err);
    res.status(500).json({ error: 'Ошибка загрузки профиля.' });
  }
});

// ================= BILLING, COUNTRY/CURRENCY & VIP SUBSCRIPTIONS =================

app.get('/api/billing/plans', (_req: AuthRequest, res) => {
  res.json({
    plans: getPublicPlansCatalog(),
    paymentMethods: PAYMENT_METHODS,
  });
});

app.get('/api/billing/quote', (req: AuthRequest, res) => {
  const planIdRaw =
    typeof req.query.planId === 'string'
      ? req.query.planId
      : typeof req.query.tier === 'string'
      ? req.query.tier
      : 'standard';
  const periodRaw = typeof req.query.period === 'string' ? req.query.period : undefined;
  const days = typeof req.query.days === 'string' ? Number(req.query.days) : undefined;
  const paymentMethodId =
    typeof req.query.paymentMethodId === 'string' ? req.query.paymentMethodId : undefined;
  const displayCountry =
    typeof req.query.country === 'string'
      ? req.query.country
      : req.accessState?.countryCode;

  const quote = calculateServerPlanQuote({
    planId: planIdRaw,
    period: periodRaw,
    days,
    paymentMethodId,
    displayCountryCode: displayCountry,
  });

  res.json({
    planId: quote.planId,
    tier: quote.planId,
    period: quote.period,
    durationDays: quote.durationDays,
    amountUsd: quote.amountUsd,
    paymentMethodId: quote.paymentMethod.id,
    paymentCurrencyCode: quote.paymentCurrencyCode,
    paymentAmountLocal: quote.paymentAmountLocal,
    countryCode: quote.displayCountryCode,
    currencyCode: quote.displayCurrencyCode,
    localAmount: quote.displayAmountLocal,
    allCurrencies: quote.allCurrencies,
  });
});

app.post('/api/billing/country', validateBody(billingCountryBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { countryCode } = req.body as { countryCode: string };
  const updated = await updateUserCountryPreference(user.id, normalizeCountryCode(countryCode));
  if (!updated) {
    res.status(404).json({ error: 'Пользователь не найден.' });
    return;
  }
  const access = await getUserAccessState(updated);
  res.json({ ok: true, access });
});

app.post('/api/billing/checkout', validateBody(billingCheckoutBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const currentAccess = req.accessState ?? (await getUserAccessState(user));
  const body = req.body as {
    planId?: PaidSubscriptionTier;
    tier?: PaidSubscriptionTier;
    period?: BillingPeriod;
    days?: number;
    paymentMethodId?: string;
  };

  if (currentAccess.isFreeAdminAccess) {
    res.json({
      ok: true,
      alreadyFreeAdmin: true,
      access: currentAccess,
      message: 'У вас уже есть полный бесплатный доступ ко всем VIP-функциям.',
    });
    return;
  }

  const rawPlan = body.planId ?? body.tier;
  const planId: PaidSubscriptionTier =
    rawPlan === 'sprint' || rawPlan === 'pro' ? rawPlan : 'standard';
  const def = PLAN_CATALOG[planId];
  const period: BillingPeriod =
    body.period && def.allowedPeriods.includes(body.period) ? body.period : def.defaultPeriod;

  try {
    const { checkout, quote } = await createPendingCheckout({
      user,
      planId,
      period,
      days: body.days,
      paymentMethodId: body.paymentMethodId,
    });

    res.status(202).json({
      ok: true,
      status: checkout.status,
      configured: checkout.configured,
      externalPaymentId: checkout.externalPaymentId,
      checkoutUrl: checkout.checkoutUrl,
      message: checkout.message,
      quote: {
        planId: quote.planId,
        period: quote.period,
        durationDays: quote.durationDays,
        amountUsd: quote.amountUsd,
        paymentMethodId: quote.paymentMethod.id,
        paymentCurrencyCode: quote.paymentCurrencyCode,
        paymentAmountLocal: quote.paymentAmountLocal,
        allCurrencies: quote.allCurrencies,
      },
    });
  } catch (err) {
    console.error('[billing/checkout] failed:', err);
    res.status(500).json({
      error: 'Не удалось создать платёжную сессию.',
    });
  }
});

// Legacy direct activation endpoint disabled: VIP is granted only via verified payment webhook, promo code, gift, or staff role.
app.post('/api/billing/subscribe', validateBody(billingSubscribeBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const currentAccess = req.accessState ?? (await getUserAccessState(user));
  if (currentAccess.isFreeAdminAccess) {
    res.json({
      ok: true,
      alreadyFreeAdmin: true,
      access: currentAccess,
      message: 'У вас уже есть полный бесплатный доступ ко всем VIP-функциям.',
    });
    return;
  }
  res.status(402).json({
    ok: false,
    code: 'PAYMENT_REQUIRED',
    error:
      'Прямая активация подписки без подтверждённой оплаты отключена. Оформите платёж через /api/billing/checkout или активируйте промокод.',
  });
});

// ================= ADMIN USERS, COUNTRY/TARIFF ANALYTICS, GIFTING & STAFF =================

app.get('/api/admin/users', requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const analytics = await listAdminUsersAnalytics();
    res.json(analytics);
  } catch (err) {
    console.error('[admin/users] failed:', err);
    res.status(500).json({
      error: 'Не удалось загрузить статистику пользователей.',
    });
  }
});

app.post('/api/admin/users/:userId/gift', requireAdmin, validateBody(adminGiftBodySchema), async (req: AuthRequest, res) => {
  const adminUser = req.dbUser!;
  const targetUserId = Number(req.params.userId);
  if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
    res.status(400).json({ error: 'Некорректный ID пользователя.' });
    return;
  }
  const body = req.body as {
    tier?: PaidSubscriptionTier;
    period?: BillingPeriod;
    days?: number;
    durationDays?: number;
    note?: string;
    giftNote?: string;
  };
  const tier: PaidSubscriptionTier =
    body.tier === 'sprint' || body.tier === 'pro' ? body.tier : 'standard';
  const def = PLAN_CATALOG[tier];
  const period: BillingPeriod =
    body.period && def.allowedPeriods.includes(body.period) ? body.period : def.defaultPeriod;
  const resolvedDurationDays = body.durationDays ?? body.days;
  const resolvedGiftNote = body.giftNote ?? body.note;

  try {
    const updated = await giftUserSubscription({
      targetUserId,
      adminEmail: adminUser.email,
      tier,
      period,
      durationDays: resolvedDurationDays,
      note: resolvedGiftNote,
    });
    if (!updated) {
      res.status(404).json({ error: 'Пользователь не найден.' });
      return;
    }
    const analytics = await listAdminUsersAnalytics();
    res.json({ ok: true, analytics });
  } catch (err) {
    console.error('[admin/gift] failed:', err);
    res.status(500).json({
      error: 'Не удалось подарить подписку.',
    });
  }
});

app.delete('/api/admin/users/:userId/subscription', requireAdmin, async (req: AuthRequest, res) => {
  const targetUserId = Number(req.params.userId);
  if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
    res.status(400).json({ error: 'Некорректный ID пользователя.' });
    return;
  }
  const updated = await revokeUserSubscription(targetUserId);
  if (!updated) {
    res.status(404).json({ error: 'Пользователь не найден.' });
    return;
  }
  const analytics = await listAdminUsersAnalytics();
  res.json({ ok: true, analytics });
});

app.post('/api/admin/staff', requireAdmin, validateBody(adminStaffBodySchema), async (req: AuthRequest, res) => {
  const adminUser = req.dbUser!;
  const body = req.body as {
    email: string;
    role?: UserRole;
    note?: string;
  };
  const role: UserRole =
    body.role === 'admin' || body.role === 'manager' ? body.role : 'user';

  if (
    body.email &&
    body.email.trim().toLowerCase() === adminUser.email.trim().toLowerCase() &&
    role !== 'admin'
  ) {
    res.status(400).json({ error: 'Нельзя снять права администратора с самого себя.' });
    return;
  }

  const outcome = await assignStaffRoleByEmail({
    email: body.email ?? '',
    role,
    assignedByEmail: adminUser.email,
    note: body.note,
  });
  if (!outcome.ok) {
    res.status(400).json({ error: outcome.error || 'Не удалось обновить роль сотрудника.' });
    return;
  }
  const analytics = await listAdminUsersAnalytics();
  res.json({ ok: true, analytics });
});

// ================= VIP PROMO CODES (USER REDEMPTION & ADMIN MANAGEMENT) =================

app.post('/api/billing/redeem-promo', validateBody(redeemPromoBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const body = req.body as { code: string };

  try {
    const outcome = await redeemPromoCode({
      userId: user.id,
      rawCode: body.code,
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json(outcome);
  } catch (err) {
    console.error('[billing/redeem-promo] failed:', err);
    res.status(500).json({
      error: 'Не удалось применить промокод.',
    });
  }
});

app.get('/api/admin/promo-codes', requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const data = await listAdminPromoCodes();
    res.json(data);
  } catch (err) {
    console.error('[admin/promo-codes] list failed:', err);
    res.status(500).json({
      error: 'Не удалось загрузить список промокодов.',
    });
  }
});

app.post('/api/admin/promo-codes', requireAdmin, validateBody(createPromoBodySchema), async (req: AuthRequest, res) => {
  const adminUser = req.dbUser!;
  const body = req.body as {
    code?: string | null;
    tier?: PaidSubscriptionTier;
    period?: BillingPeriod;
    durationDays?: number;
    maxUses?: number | null;
    expiresAt?: string | null;
    note?: string | null;
  };

  try {
    const created = await createPromoCode({
      code: body.code,
      tier: body.tier,
      period: body.period,
      durationDays: body.durationDays,
      maxUses: body.maxUses === undefined ? null : body.maxUses,
      expiresAt: body.expiresAt ?? null,
      note: body.note ?? null,
      createdByEmail: adminUser.email,
    });
    if (!created.ok) {
      res.status(created.status).json({ error: created.error });
      return;
    }
    const list = await listAdminPromoCodes();
    res.status(201).json({ ok: true, promo: created.promo, data: list });
  } catch (err) {
    console.error('[admin/promo-codes] create failed:', err);
    res.status(500).json({
      error: 'Не удалось создать промокод.',
    });
  }
});

app.patch('/api/admin/promo-codes/:id', requireAdmin, async (req: AuthRequest, res) => {
  const promoId = Number(req.params.id);
  if (!Number.isInteger(promoId) || promoId <= 0) {
    res.status(400).json({ error: 'Некорректный ID промокода.' });
    return;
  }
  const body = (req.body ?? {}) as { isActive?: boolean };
  if (typeof body.isActive !== 'boolean') {
    res.status(400).json({ error: 'Передайте булево значение isActive.' });
    return;
  }
  try {
    const updated = await updatePromoCodeStatus(promoId, body.isActive);
    if (!updated) {
      res.status(404).json({ error: 'Промокод не найден.' });
      return;
    }
    const list = await listAdminPromoCodes();
    res.json({ ok: true, promo: updated, data: list });
  } catch (err) {
    console.error('[admin/promo-codes] patch failed:', err);
    res.status(500).json({
      error: 'Не удалось обновить статус промокода.',
    });
  }
});

app.delete('/api/admin/promo-codes/:id', requireAdmin, async (req: AuthRequest, res) => {
  const promoId = Number(req.params.id);
  if (!Number.isInteger(promoId) || promoId <= 0) {
    res.status(400).json({ error: 'Некорректный ID промокода.' });
    return;
  }
  try {
    const deleted = await deletePromoCode(promoId);
    if (!deleted) {
      res.status(404).json({ error: 'Промокод не найден.' });
      return;
    }
    const list = await listAdminPromoCodes();
    res.json({ ok: true, data: list });
  } catch (err) {
    console.error('[admin/promo-codes] delete failed:', err);
    res.status(500).json({
      error: 'Не удалось удалить промокод.',
    });
  }
});

// Deep Diagnostic Assessment + AI Personalized Roadmap & Schedule Generation
app.post('/api/diagnostic/analyze-plan', validateBody(diagnosticAnalyzePlanBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const body = req.body as Partial<DiagnosticIntakePayload>;

  const clampBand = (val: unknown, fallback: number): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.round(Math.max(4.0, Math.min(9.0, n)) * 2) / 2;
  };

  const rawDate = typeof body.examDate === 'string' ? body.examDate.trim() : '';
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

  const rawSkills = body.skillBands ?? {
    listening: body.currentOverallBand ?? 6.0,
    reading: body.currentOverallBand ?? 6.0,
    writing: body.currentOverallBand ?? 6.0,
    speaking: body.currentOverallBand ?? 6.0,
  };
  const skillBands = {
    listening: clampBand(rawSkills.listening, 6.0),
    reading: clampBand(rawSkills.reading, 6.0),
    writing: clampBand(rawSkills.writing, 6.0),
    speaking: clampBand(rawSkills.speaking, 6.0),
  };

  const targetBand = clampBand(body.targetBand, 7.5);
  const rawMin = body.targetSkillMinimums ?? {
    listening: targetBand,
    reading: targetBand,
    writing: targetBand,
    speaking: targetBand,
  };
  const targetSkillMinimums = {
    listening: clampBand(rawMin.listening, targetBand),
    reading: clampBand(rawMin.reading, targetBand),
    writing: clampBand(rawMin.writing, targetBand),
    speaking: clampBand(rawMin.speaking, targetBand),
  };

  const validDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const restDays = Array.isArray(body.restDays)
    ? body.restDays.filter((d): d is string => typeof d === 'string' && validDays.includes(d)).slice(0, 5)
    : ['Sunday'];

  const intake: DiagnosticIntakePayload = {
    learnerName:
      (typeof body.learnerName === 'string' ? body.learnerName.trim() : '') ||
      user.displayName ||
      'Кандидат IELTS',
    format: body.format === 'general' ? 'general' : 'academic',
    purpose:
      body.purpose === 'immigration' || body.purpose === 'career' || body.purpose === 'personal'
        ? body.purpose
        : 'university',
    examDate: validDate,
    dailyGoalMinutes: Math.max(20, Math.min(240, Math.round(Number(body.dailyGoalMinutes) || 60))),
    preferredTimeOfDay:
      body.preferredTimeOfDay === 'morning' ||
      body.preferredTimeOfDay === 'afternoon' ||
      body.preferredTimeOfDay === 'flexible'
        ? body.preferredTimeOfDay
        : 'evening',
    taperDaysBeforeExam: body.taperDaysBeforeExam === 3 ? 3 : 2,
    restDays,
    currentOverallBand: clampBand(
      body.currentOverallBand ??
        (skillBands.listening + skillBands.reading + skillBands.writing + skillBands.speaking) / 4,
      6.0
    ),
    skillBands,
    targetBand,
    targetSkillMinimums,
    levelSource:
      body.levelSource === 'official_ielts' ||
      body.levelSource === 'mock_test' ||
      body.levelSource === 'mini_diagnostic'
        ? body.levelSource
        : 'self_estimate',
    weaknesses: Array.isArray(body.weaknesses)
      ? body.weaknesses.filter((w): w is string => typeof w === 'string').slice(0, 15)
      : [],
    miniDiagnostic: body.miniDiagnostic
      ? {
          grammarChoiceIndex:
            typeof body.miniDiagnostic.grammarChoiceIndex === 'number'
              ? body.miniDiagnostic.grammarChoiceIndex
              : undefined,
          vocabChoiceIndex:
            typeof body.miniDiagnostic.vocabChoiceIndex === 'number'
              ? body.miniDiagnostic.vocabChoiceIndex
              : undefined,
          strategyChoiceIndex:
            typeof body.miniDiagnostic.strategyChoiceIndex === 'number'
              ? body.miniDiagnostic.strategyChoiceIndex
              : undefined,
          writingSampleText:
            typeof body.miniDiagnostic.writingSampleText === 'string'
              ? body.miniDiagnostic.writingSampleText.slice(0, 1800)
              : undefined,
          speakingConfidenceLevel:
            body.miniDiagnostic.speakingConfidenceLevel === 'low' ||
            body.miniDiagnostic.speakingConfidenceLevel === 'high'
              ? body.miniDiagnostic.speakingConfidenceLevel
              : 'moderate',
          readingSpeedComfort:
            body.miniDiagnostic.readingSpeedComfort === 'struggle_time' ||
            body.miniDiagnostic.readingSpeedComfort === 'comfortable'
              ? body.miniDiagnostic.readingSpeedComfort
              : 'moderate',
        }
      : undefined,
  };

  try {
    const quota = await enforceDailyAiRequestQuota(user.id);
    if (!quota.ok) {
      sendQuotaError(res, quota);
      return;
    }
    const appDb = await readUserDb(user);
    const analysis = await generateDiagnosticAndPlan({ intake, appDb, userId: user.id });

    const existingPlan = appDb.studyPlan;
    const nextStudyPlan: UserStudyPlanState = {
      learnerName: intake.learnerName,
      format: intake.format,
      currentBand: analysis.calibratedCurrentBand,
      targetBand: intake.targetBand,
      skillBands: analysis.calibratedSkillBands,
      targetSkillMinimums: intake.targetSkillMinimums,
      examDate: intake.examDate,
      dailyGoalMinutes: intake.dailyGoalMinutes,
      preferredTimeOfDay: intake.preferredTimeOfDay,
      taperDaysBeforeExam: intake.taperDaysBeforeExam,
      restDays: intake.restDays,
      completedTasks: existingPlan?.completedTasks ?? {},
      dayNotes: existingPlan?.dayNotes ?? {},
      aiAnalysis: analysis,
      updatedAt: new Date().toISOString(),
    };

    const updatedDb = await withUserLock(user.id, () =>
      saveUserDiagnosticAndStudyPlan({
        user,
        intake,
        analysis,
        studyPlan: nextStudyPlan,
      })
    );

    res.json({
      ok: true,
      analysis,
      studyPlan: updatedDb.studyPlan,
      db: updatedDb,
    });
  } catch (err) {
    console.error('[diagnostic/analyze-plan] failed:', err);
    res.status(500).json({
      error: 'Не удалось построить диагностику и расписание.',
    });
  }
});

// Update user study plan progress / notes / quick calibration
app.patch('/api/study-plan', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const patch = (req.body ?? {}) as Partial<UserStudyPlanState> & {
    earnedXpDelta?: number;
    streakDaysHint?: number;
  };
  try {
    const updatedPlan = await withUserLock(user.id, async () => {
      const next = await updateUserStudyPlan({ user, patch });
      const appDb = await readUserDb(user);
      appDb.userProfile = {
        ...appDb.userProfile,
        name: next.learnerName || appDb.userProfile.name,
        format: next.format,
        currentBand: next.currentBand,
        skillBands: next.skillBands,
        targetBand: next.targetBand,
        targetSkillMinimums: next.targetSkillMinimums,
        examDate: next.examDate,
        dailyGoalMinutes: next.dailyGoalMinutes,
        taperDaysBeforeExam: next.taperDaysBeforeExam,
        restDays: next.restDays,
      };
      if (typeof patch.earnedXpDelta === 'number' && patch.earnedXpDelta > 0) {
        appDb.userProfile = awardStudyXp(appDb.userProfile, Math.round(patch.earnedXpDelta));
      }
      if (typeof patch.streakDaysHint === 'number' && patch.streakDaysHint > 0) {
        const today = new Date().toISOString().slice(0, 10);
        const existingDates = Array.isArray(appDb.userProfile.activityDates)
          ? appDb.userProfile.activityDates
          : [];
        appDb.userProfile.streakDays = Math.max(
          appDb.userProfile.streakDays,
          Math.round(patch.streakDaysHint)
        );
        appDb.userProfile.lastActiveDate = today;
        appDb.userProfile.activityDates = Array.from(new Set([...existingDates, today]))
          .sort()
          .slice(-120);
      }
      await writeUserDb(user, appDb);
      return { plan: next, userProfile: appDb.userProfile };
    });
    res.json(updatedPlan);
  } catch (err) {
    console.error('[study-plan] patch failed:', err);
    res.status(500).json({ error: 'Ошибка обновления плана.' });
  }
});

// Recalculate adaptive daily training focus from submissions, speaking sessions, and error journal trends
app.post('/api/study-plan/recalculate', validateBody(emptyBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  try {
    const result = await withUserLock(user.id, async () => {
      const appDb = await readUserDb(user);
      return autoRecalculateStudyPlanInDb({
        user,
        appDb,
        triggerSource: 'manual_recalculate',
      });
    });
    res.json({
      ok: true,
      plan: result.plan,
      userProfile: result.userProfile,
      adaptiveFocus: result.adaptiveFocus,
    });
  } catch (err) {
    console.error('[study-plan/recalculate] failed:', err);
    res.status(500).json({
      error: 'Не удалось пересчитать учебный план.',
    });
  }
});

// Tasks CRUD (My Topics & Admin Library)
app.post('/api/tasks', validateBody(createTaskBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const body = req.body as Partial<WritingTask>;
  if (body.isCustom === false && !req.accessState?.isAdmin) {
    res.status(403).json({ error: 'Добавлять официальные задания библиотеки может только администратор.' });
    return;
  }
  if (!body.promptText || !body.promptText.trim()) {
    res.status(400).json({ error: 'Текст задания обязателен.' });
    return;
  }
  const imgErr = validateImagePayload(body.imageUrl);
  if (imgErr) {
    res.status(400).json({ error: imgErr });
    return;
  }

  const newTask: WritingTask = {
    id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: (body.title || 'Custom Writing Topic').trim(),
    format: body.format === 'general' ? 'general' : 'academic',
    taskNumber: body.taskNumber === 1 ? 1 : 2,
    taskType: (body.taskType || 'Agree or Disagree') as WritingTask['taskType'],
    promptText: body.promptText.trim(),
    bulletPoints: Array.isArray(body.bulletPoints)
      ? body.bulletPoints.map((b) => b.trim()).filter(Boolean)
      : undefined,
    imageUrl: body.imageUrl || undefined,
    chartSpec: body.chartSpec || undefined,
    tags: Array.isArray(body.tags) ? body.tags.map((t) => t.trim()).filter(Boolean) : ['Custom'],
    difficulty: body.difficulty || 'Band 7.0',
    recommendedMinutes:
      typeof body.recommendedMinutes === 'number' && body.recommendedMinutes > 0
        ? body.recommendedMinutes
        : body.taskNumber === 1
        ? 20
        : 40,
    isCustom: body.isCustom !== false,
    aiDetectedType: body.aiDetectedType,
    createdAt: new Date().toISOString(),
    learningHints: body.learningHints,
  };

  if (newTask.isCustom) {
    await withUserLock(user.id, async () => {
      const db = await readUserDb(user);
      db.tasks.unshift(newTask);
      await writeUserDb(user, db);
    });
  } else {
    const catalog = await loadGlobalIeltsCatalog();
    await saveGlobalCatalogKey('ielts_tasks', [newTask, ...catalog.tasks]);
  }
  res.status(201).json(newTask);
});

app.put('/api/tasks/:id', validateBody(updateTaskBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { id } = req.params;
  const body = req.body as Partial<WritingTask>;
  const imgErr = validateImagePayload(body.imageUrl);
  if (imgErr) {
    res.status(400).json({ error: imgErr });
    return;
  }

  const catalog = await loadGlobalIeltsCatalog();
  const globalIdx = catalog.tasks.findIndex((t) => t.id === id);
  if (globalIdx !== -1) {
    if (!req.accessState?.isAdmin) {
      res.status(403).json({ error: 'Редактировать задания библиотеки может только администратор.' });
      return;
    }
    const updatedTask: WritingTask = {
      ...catalog.tasks[globalIdx],
      ...body,
      id: catalog.tasks[globalIdx].id,
      isCustom: body.isCustom ?? catalog.tasks[globalIdx].isCustom,
    };
    const nextTasks = [...catalog.tasks];
    nextTasks[globalIdx] = updatedTask;
    await saveGlobalCatalogKey('ielts_tasks', nextTasks);
    res.json(updatedTask);
    return;
  }

  const outcome = await withUserLock(user.id, async () => {
    const db = await readUserDb(user);
    const idx = db.tasks.findIndex((t) => t.id === id && t.isCustom);
    if (idx === -1) return { status: 404 as const };
    db.tasks[idx] = {
      ...db.tasks[idx],
      ...body,
      id: db.tasks[idx].id,
      isCustom: db.tasks[idx].isCustom,
    };
    await writeUserDb(user, db);
    return { status: 200 as const, task: db.tasks[idx] };
  });
  if (outcome.status === 404) {
    res.status(404).json({ error: 'Задание не найдено.' });
    return;
  }
  res.json(outcome.task);
});

app.delete('/api/tasks/:id', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { id } = req.params;
  const catalog = await loadGlobalIeltsCatalog();
  const isOfficial = catalog.tasks.some((t) => t.id === id);
  if (isOfficial) {
    if (!req.accessState?.isAdmin) {
      res.status(403).json({ error: 'Удалять задания официальной библиотеки может только администратор.' });
      return;
    }
    await Promise.all([
      saveGlobalCatalogKey(
        'ielts_tasks',
        catalog.tasks.filter((t) => t.id !== id)
      ),
      saveGlobalCatalogKey(
        'ielts_mock_tests',
        catalog.mockTests.filter((m) => m.task1Id !== id && m.task2Id !== id)
      ),
    ]);
    res.json({ ok: true });
    return;
  }

  const status = await withUserLock(user.id, async () => {
    const db = await readUserDb(user);
    const target = db.tasks.find((t) => t.id === id && t.isCustom);
    if (!target) return 404 as const;
    db.tasks = db.tasks.filter((t) => t.id !== id);
    await writeUserDb(user, db);
    return 200 as const;
  });
  if (status === 404) {
    res.status(404).json({ error: 'Задание не найдено.' });
    return;
  }
  res.json({ ok: true });
});

// Mock Tests CRUD (Admin only)
app.post('/api/mock-tests', requireAdmin, validateBody(createMockTestBodySchema), async (req: AuthRequest, res) => {
  const body = req.body as Partial<MockTest>;
  if (!body.title || !body.task1Id || !body.task2Id) {
    res.status(400).json({ error: 'Укажите название и оба задания (Task 1 и Task 2).' });
    return;
  }
  const catalog = await loadGlobalIeltsCatalog();
  const db = await readUserDb(req.dbUser!);
  const allTasks = [...catalog.tasks, ...db.tasks];
  const t1 = allTasks.find((t) => t.id === body.task1Id && t.taskNumber === 1);
  const t2 = allTasks.find((t) => t.id === body.task2Id && t.taskNumber === 2);
  if (!t1 || !t2) {
    res.status(400).json({ error: 'Выбранные задания не найдены.' });
    return;
  }
  const mock: MockTest = {
    id: `mock-${Date.now()}`,
    title: body.title.trim(),
    format: body.format === 'general' ? 'general' : 'academic',
    description: (body.description || 'Полный тренировочный тест IELTS Writing (60 минут).').trim(),
    difficulty: body.difficulty || 'Band 7.0',
    task1Id: t1.id,
    task2Id: t2.id,
    totalMinutes: 60,
    createdAt: new Date().toISOString(),
  };
  await saveGlobalCatalogKey('ielts_mock_tests', [mock, ...catalog.mockTests]);
  res.status(201).json(mock);
});

app.delete('/api/mock-tests/:id', requireAdmin, async (req: AuthRequest, res) => {
  const { id } = req.params;
  const catalog = await loadGlobalIeltsCatalog();
  await saveGlobalCatalogKey(
    'ielts_mock_tests',
    catalog.mockTests.filter((m) => m.id !== id)
  );
  res.json({ ok: true });
});

// Draft Auto-save (normalized essays table)
app.put('/api/drafts/:key', validateBody(putDraftBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { key } = req.params;
  const body = req.body as Partial<DraftEntry>;
  const saved = await withUserLock(user.id, async () => {
    const db = await readUserDb(user);
    const existing = db.drafts[key];
    const nextBookmarked =
      typeof body.bookmarked === 'boolean' ? body.bookmarked : existing?.bookmarked;
    const nextBookmarkedAt =
      typeof body.bookmarked === 'boolean'
        ? body.bookmarked
          ? existing?.bookmarkedAt ?? new Date().toISOString()
          : undefined
        : existing?.bookmarkedAt;

    const draft: DraftEntry = {
      key,
      task1Text: body.task1Text ?? existing?.task1Text ?? '',
      task2Text: body.task2Text ?? existing?.task2Text ?? '',
      remainingSeconds:
        typeof body.remainingSeconds === 'number'
          ? body.remainingSeconds
          : existing?.remainingSeconds ?? 0,
      startedAtIso: existing?.startedAtIso ?? body.startedAtIso ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      bookmarked: nextBookmarked,
      bookmarkedAt: nextBookmarkedAt,
      bookmarkTitle:
        typeof body.bookmarkTitle === 'string'
          ? body.bookmarkTitle.trim() || undefined
          : existing?.bookmarkTitle,
    };
    await upsertNormalizedDraft(user.id, draft);
    return draft;
  });
  res.json(saved);
});

app.patch('/api/drafts/:key/bookmark', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { key } = req.params;
  const body = req.body as {
    bookmarked?: boolean;
    bookmarkTitle?: string;
    task1Text?: string;
    task2Text?: string;
    remainingSeconds?: number;
  };
  const result = await withUserLock(user.id, async () => {
    const db = await readUserDb(user);
    const existing = db.drafts[key];
    if (!existing && typeof body.task1Text !== 'string' && typeof body.task2Text !== 'string') {
      return null;
    }
    const nextBookmarked =
      typeof body.bookmarked === 'boolean' ? body.bookmarked : !existing?.bookmarked;
    const now = new Date().toISOString();
    const draft: DraftEntry = {
      key,
      task1Text: typeof body.task1Text === 'string' ? body.task1Text : existing?.task1Text ?? '',
      task2Text: typeof body.task2Text === 'string' ? body.task2Text : existing?.task2Text ?? '',
      remainingSeconds:
        typeof body.remainingSeconds === 'number'
          ? body.remainingSeconds
          : existing?.remainingSeconds ?? 0,
      startedAtIso: existing?.startedAtIso ?? now,
      updatedAt: existing?.updatedAt ?? now,
      bookmarked: nextBookmarked,
      bookmarkedAt: nextBookmarked ? existing?.bookmarkedAt ?? now : undefined,
      bookmarkTitle:
        typeof body.bookmarkTitle === 'string'
          ? body.bookmarkTitle.trim() || undefined
          : existing?.bookmarkTitle,
    };
    db.drafts[key] = draft;
    await upsertNormalizedDraft(user.id, draft);
    return { draft, drafts: db.drafts };
  });
  if (!result) {
    res.status(404).json({ error: 'Черновик не найден.' });
    return;
  }
  res.json(result);
});

app.delete('/api/drafts/:key', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { key } = req.params;
  await withUserLock(user.id, async () => {
    await deleteNormalizedDraft(user.id, key);
  });
  res.json({ ok: true });
});

// AI: Classify custom topic & check Task 1 image legibility
app.post('/api/ai/classify-topic', validateBody(classifyTopicBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  if (!checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
    return;
  }

  const { promptText, formatHint, taskNumberHint, imageUrl } = req.body as {
    promptText?: string;
    formatHint?: IeltsFormat;
    taskNumberHint?: TaskNumber;
    imageUrl?: string;
  };

  if (!promptText || !promptText.trim()) {
    res.status(400).json({ error: 'Введите текст условия задания для классификации.' });
    return;
  }
  const imgErr = validateImagePayload(imageUrl);
  if (imgErr) {
    res.status(400).json({ error: imgErr });
    return;
  }

  const quota = await enforceDailyAiRequestQuota(user.id);
  if (!quota.ok) {
    sendQuotaError(res, quota);
    return;
  }

  try {
    const result = await classifyCustomTopicWithAI({
      promptText: promptText.trim(),
      formatHint,
      taskNumberHint,
      imageUrl,
      userId: user.id,
    });
    res.json(result);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

function sanitizeTimeDistribution(raw: unknown): TimeDistributionBreakdown | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Record<string, unknown>;
  const planningSec = Math.max(0, Math.round(Number(candidate.planningSec) || 0));
  const writingSec = Math.max(0, Math.round(Number(candidate.writingSec) || 0));
  const reviewingSec = Math.max(0, Math.round(Number(candidate.reviewingSec) || 0));
  const sum = planningSec + writingSec + reviewingSec;
  if (sum <= 0) return undefined;
  return {
    planningSec,
    writingSec,
    reviewingSec,
    totalSec: sum,
    source: candidate.source === 'estimated' ? 'estimated' : 'tracked',
  };
}

// Evaluate single task or full Mock Test
app.post('/api/submissions/evaluate', validateBody(evaluateSubmissionBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const body = req.body as {
    mode: 'mock' | PracticeMode;
    format: IeltsFormat;
    engineMode?: AssessmentEngineMode;
    mockTestId?: string;
    draftKey?: string;
    task1?: {
      taskId: string;
      essayText: string;
      timeSpentSec: number;
      timeDistribution?: TimeDistributionBreakdown;
    };
    task2?: {
      taskId: string;
      essayText: string;
      timeSpentSec: number;
      timeDistribution?: TimeDistributionBreakdown;
    };
  };

  if (!body.task1 && !body.task2) {
    res.status(400).json({ error: 'Необходимо написать ответ хотя бы на одно задание.' });
    return;
  }

  const db = await readUserDb(user);
  const engineMode: AssessmentEngineMode = body.engineMode || db.settings.preferredEngine || 'internal';
  if (engineMode === 'compare') {
    const entitlements = await getEntitlements(user.id);
    if (!entitlements.isVip) {
      res.status(403).json({
        code: 'VIP_REQUIRED',
        error: 'Двойная проверка Compare Both Engines доступна только по VIP-подписке.',
      });
      return;
    }
  }
  if (engineMode !== 'internal' && !checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({
      error: 'Слишком много запросов к External AI. Попробуйте через минуту или переключитесь на Internal Examiner.',
    });
    return;
  }

  try {
    let part1: TaskSubmissionPart | undefined;
    let part2: TaskSubmissionPart | undefined;

    const taskObj1 =
      body.task1 && body.task1.essayText.trim()
        ? db.tasks.find((t) => t.id === body.task1!.taskId)
        : undefined;
    const taskObj2 =
      body.task2 && body.task2.essayText.trim()
        ? db.tasks.find((t) => t.id === body.task2!.taskId)
        : undefined;

    if (body.task1 && body.task1.essayText.trim() && !taskObj1) {
      res.status(404).json({ error: 'Задание Task 1 не найдено.' });
      return;
    }
    if (body.task2 && body.task2.essayText.trim() && !taskObj2) {
      res.status(404).json({ error: 'Задание Task 2 не найдено.' });
      return;
    }

    const quotaTasks: Array<{ taskNumber: TaskNumber; wordCount: number }> = [];
    if (taskObj1 && body.task1) {
      quotaTasks.push({ taskNumber: 1, wordCount: countWords(body.task1.essayText) });
    }
    if (taskObj2 && body.task2) {
      quotaTasks.push({ taskNumber: 2, wordCount: countWords(body.task2.essayText) });
    }
    const quota = await enforceEssayQuotaAndLength({
      userId: user.id,
      tasks: quotaTasks,
      usesExternalAi: engineMode !== 'internal',
    });
    if (!quota.ok) {
      sendQuotaError(res, quota);
      return;
    }

    const [res1, res2] = await Promise.all([
      taskObj1 && body.task1
        ? runSinglePartAssessment({
            task: taskObj1,
            essayText: body.task1.essayText,
            settings: db.settings,
            engineMode,
            userId: user.id,
          })
        : Promise.resolve(undefined),
      taskObj2 && body.task2
        ? runSinglePartAssessment({
            task: taskObj2,
            essayText: body.task2.essayText,
            settings: db.settings,
            engineMode,
            userId: user.id,
          })
        : Promise.resolve(undefined),
    ]);

    if (taskObj1 && body.task1 && res1) {
      const td1 = sanitizeTimeDistribution(body.task1.timeDistribution);
      part1 = {
        taskId: taskObj1.id,
        taskTitle: taskObj1.title,
        taskType: taskObj1.taskType,
        taskNumber: 1,
        promptSnapshot: taskObj1.promptText,
        timeSpentSec: body.task1.timeSpentSec || td1?.totalSec || 0,
        ...(td1 ? { timeDistribution: td1 } : {}),
        revisions: [
          {
            version: 1,
            essayText: body.task1.essayText,
            wordCount: countWords(body.task1.essayText),
            createdAt: new Date().toISOString(),
            evaluation: res1.evaluation,
            secondaryEvaluation: res1.secondaryEvaluation,
            comparisonReport: res1.comparisonReport,
          },
        ],
      };
    }

    if (taskObj2 && body.task2 && res2) {
      const td2 = sanitizeTimeDistribution(body.task2.timeDistribution);
      part2 = {
        taskId: taskObj2.id,
        taskTitle: taskObj2.title,
        taskType: taskObj2.taskType,
        taskNumber: 2,
        promptSnapshot: taskObj2.promptText,
        timeSpentSec: body.task2.timeSpentSec || td2?.totalSec || 0,
        ...(td2 ? { timeDistribution: td2 } : {}),
        revisions: [
          {
            version: 1,
            essayText: body.task2.essayText,
            wordCount: countWords(body.task2.essayText),
            createdAt: new Date().toISOString(),
            evaluation: res2.evaluation,
            secondaryEvaluation: res2.secondaryEvaluation,
            comparisonReport: res2.comparisonReport,
          },
        ],
      };
    }

    if (!part1 && !part2) {
      res.status(400).json({ error: 'Текст ответа пустой. Напишите хотя бы несколько предложений.' });
      return;
    }

    const savedResult = await withUserLock(user.id, async () => {
      const latestDb = await readUserDb(user);
      const mockObj = body.mockTestId
        ? latestDb.mockTests.find((m) => m.id === body.mockTestId)
        : undefined;

      const overallWritingBand =
        part1 && part2
          ? calculateOverallWritingBand(
              part1.revisions[0].evaluation.taskBand,
              part2.revisions[0].evaluation.taskBand
            )
          : undefined;

      const now = new Date().toISOString();
      const submission: Submission = {
        id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        mode: body.mode || 'practice',
        format: body.format || 'academic',
        engineMode,
        mockTestId: mockObj?.id,
        mockTestTitle: mockObj?.title,
        createdAt: now,
        updatedAt: now,
        task1: part1,
        task2: part2,
        overallWritingBand,
      };

      latestDb.submissions.unshift(submission);
      latestDb.userProfile = awardStudyXp(latestDb.userProfile, overallWritingBand ? 45 : 25);
      await syncNormalizedSubmission(user.id, submission);
      await syncWritingMistakesForSubmission(user.id, submission, latestDb.errorJournal);
      if (body.draftKey) {
        delete latestDb.drafts[body.draftKey];
        await deleteNormalizedDraft(user.id, body.draftKey);
      }
      const recalc = await autoRecalculateStudyPlanInDb({
        user,
        appDb: latestDb,
        triggerSource: 'auto_submission',
      });
      return {
        submission,
        errorJournal: latestDb.errorJournal,
        studyPlan: recalc.plan,
        userProfile: recalc.userProfile,
      };
    });

    res.status(201).json(savedResult);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

function computeEtaSeconds(percent: number, elapsedMs: number): number | null {
  const elapsedSec = elapsedMs / 1000;
  if (percent < 15 || elapsedSec < 1.5 || percent >= 100) return null;
  const raw = Math.round((elapsedSec * (100 - percent)) / percent);
  return Math.max(1, Math.min(90, raw));
}

function initSseResponse(res: express.Response) {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
}

function writeSseEvent(res: express.Response, event: string, data: unknown) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

// SSE streaming evaluation
app.post('/api/submissions/evaluate-stream', validateBody(evaluateSubmissionBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const body = req.body as {
    mode: 'mock' | PracticeMode;
    format: IeltsFormat;
    engineMode?: AssessmentEngineMode;
    mockTestId?: string;
    draftKey?: string;
    task1?: {
      taskId: string;
      essayText: string;
      timeSpentSec: number;
      timeDistribution?: TimeDistributionBreakdown;
    };
    task2?: {
      taskId: string;
      essayText: string;
      timeSpentSec: number;
      timeDistribution?: TimeDistributionBreakdown;
    };
  };

  const hasTask1 = Boolean(body.task1 && body.task1.essayText.trim());
  const hasTask2 = Boolean(body.task2 && body.task2.essayText.trim());

  if (!hasTask1 && !hasTask2) {
    res.status(400).json({ error: 'Текст ответа пустой. Напишите хотя бы несколько предложений.' });
    return;
  }

  const db = await readUserDb(user);
  const engineMode: AssessmentEngineMode = body.engineMode || db.settings.preferredEngine || 'internal';
  if (engineMode === 'compare') {
    const entitlements = await getEntitlements(user.id);
    if (!entitlements.isVip) {
      res.status(403).json({
        code: 'VIP_REQUIRED',
        error: 'Двойная проверка Compare Both Engines доступна только по VIP-подписке.',
      });
      return;
    }
  }
  if (engineMode !== 'internal' && !checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({
      error: 'Слишком много запросов к External AI. Попробуйте через минуту или используйте Internal IELTS Examiner.',
    });
    return;
  }
  const taskObj1 = hasTask1 ? db.tasks.find((t) => t.id === body.task1!.taskId) : undefined;
  const taskObj2 = hasTask2 ? db.tasks.find((t) => t.id === body.task2!.taskId) : undefined;

  if (hasTask1 && !taskObj1) {
    res.status(404).json({ error: 'Задание Task 1 не найдено.' });
    return;
  }
  if (hasTask2 && !taskObj2) {
    res.status(404).json({ error: 'Задание Task 2 не найдено.' });
    return;
  }

  const streamQuotaTasks: Array<{ taskNumber: TaskNumber; wordCount: number }> = [];
  if (hasTask1 && taskObj1 && body.task1) {
    streamQuotaTasks.push({ taskNumber: 1, wordCount: countWords(body.task1.essayText) });
  }
  if (hasTask2 && taskObj2 && body.task2) {
    streamQuotaTasks.push({ taskNumber: 2, wordCount: countWords(body.task2.essayText) });
  }
  const streamQuota = await enforceEssayQuotaAndLength({
    userId: user.id,
    tasks: streamQuotaTasks,
    usesExternalAi: engineMode !== 'internal',
  });
  if (!streamQuota.ok) {
    sendQuotaError(res, streamQuota);
    return;
  }

  initSseResponse(res);

  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
    }
  });

  const startedAt = Date.now();
  const isDualMock = hasTask1 && hasTask2;
  let lastProgress: AnalysisProgressEvent = {
    percent: 4,
    stageKey: 'connect',
    stage: 'Подготовка проверки',
    detail: isDualMock
      ? 'Запускаем параллельную экспертизу Task 1 и Task 2…'
      : 'Отправляем задание и ваш ответ в модель Gemini…',
    taskNumber: hasTask1 ? 1 : 2,
    taskStepLabel: isDualMock ? 'Параллельная проверка Task 1 + Task 2' : undefined,
    charsReceived: 0,
    annotationsDetected: 0,
    elapsedSec: 0,
    estimatedRemainingSec: null,
  };

  const emitProgress = (evt: AnalysisProgressEvent) => {
    lastProgress = evt;
    if (!clientClosed) {
      writeSseEvent(res, 'progress', evt);
    }
  };

  emitProgress(lastProgress);

  const heartbeat = setInterval(() => {
    if (clientClosed || res.writableEnded) return;
    const elapsedMs = Date.now() - startedAt;
    const elapsedSec = Math.floor(elapsedMs / 1000);
    const nextPercent =
      lastProgress.stageKey === 'connect' && lastProgress.percent < 20
        ? lastProgress.percent + 1
        : lastProgress.percent;
    emitProgress({
      ...lastProgress,
      percent: nextPercent,
      elapsedSec,
      estimatedRemainingSec: computeEtaSeconds(nextPercent, elapsedMs),
    });
  }, 850);

  let task1Update: GeminiProgressUpdate = {
    percent: 6,
    stageKey: 'connect',
    stage: 'Подключение к модели Gemini',
    detail: 'Передаём Task 1…',
    charsReceived: 0,
    annotationsDetected: 0,
  };
  let task2Update: GeminiProgressUpdate = {
    percent: 6,
    stageKey: 'connect',
    stage: 'Подключение к модели Gemini',
    detail: 'Передаём Task 2…',
    charsReceived: 0,
    annotationsDetected: 0,
  };

  const mapProgress = (
    taskNum: TaskNumber,
    stepLabel: string | undefined,
    update: GeminiProgressUpdate
  ) => {
    if (taskNum === 1) task1Update = update;
    else task2Update = update;

    const elapsedMs = Date.now() - startedAt;
    const combinedRaw = isDualMock
      ? task1Update.percent * 0.45 + task2Update.percent * 0.55
      : update.percent;
    const scaledPercent = Math.round(4 + (91 * combinedRaw) / 100);
    const clamped = Math.max(lastProgress.percent, Math.min(95, scaledPercent));

    emitProgress({
      ...update,
      percent: clamped,
      taskNumber: taskNum,
      taskStepLabel: isDualMock ? 'Параллельная проверка Task 1 + Task 2' : stepLabel,
      charsReceived: isDualMock
        ? task1Update.charsReceived + task2Update.charsReceived
        : update.charsReceived,
      annotationsDetected: isDualMock
        ? task1Update.annotationsDetected + task2Update.annotationsDetected
        : update.annotationsDetected,
      elapsedSec: Math.floor(elapsedMs / 1000),
      estimatedRemainingSec: computeEtaSeconds(clamped, elapsedMs),
    });
  };

  try {
    const [res1, res2] = await Promise.all([
      hasTask1 && taskObj1 && body.task1
        ? runSinglePartAssessment({
            task: taskObj1,
            essayText: body.task1.essayText,
            settings: db.settings,
            engineMode,
            userId: user.id,
            onProgress: (u) => mapProgress(1, 'Task 1', u),
          })
        : Promise.resolve(undefined),
      hasTask2 && taskObj2 && body.task2
        ? runSinglePartAssessment({
            task: taskObj2,
            essayText: body.task2.essayText,
            settings: db.settings,
            engineMode,
            userId: user.id,
            onProgress: (u) => mapProgress(2, 'Task 2', u),
          })
        : Promise.resolve(undefined),
    ]);

    let part1: TaskSubmissionPart | undefined;
    let part2: TaskSubmissionPart | undefined;

    if (hasTask1 && taskObj1 && body.task1 && res1) {
      const td1 = sanitizeTimeDistribution(body.task1.timeDistribution);
      part1 = {
        taskId: taskObj1.id,
        taskTitle: taskObj1.title,
        taskType: taskObj1.taskType,
        taskNumber: 1,
        promptSnapshot: taskObj1.promptText,
        timeSpentSec: body.task1.timeSpentSec || td1?.totalSec || 0,
        ...(td1 ? { timeDistribution: td1 } : {}),
        revisions: [
          {
            version: 1,
            essayText: body.task1.essayText,
            wordCount: countWords(body.task1.essayText),
            createdAt: new Date().toISOString(),
            evaluation: res1.evaluation,
            secondaryEvaluation: res1.secondaryEvaluation,
            comparisonReport: res1.comparisonReport,
          },
        ],
      };
    }

    if (hasTask2 && taskObj2 && body.task2 && res2) {
      const td2 = sanitizeTimeDistribution(body.task2.timeDistribution);
      part2 = {
        taskId: taskObj2.id,
        taskTitle: taskObj2.title,
        taskType: taskObj2.taskType,
        taskNumber: 2,
        promptSnapshot: taskObj2.promptText,
        timeSpentSec: body.task2.timeSpentSec || td2?.totalSec || 0,
        ...(td2 ? { timeDistribution: td2 } : {}),
        revisions: [
          {
            version: 1,
            essayText: body.task2.essayText,
            wordCount: countWords(body.task2.essayText),
            createdAt: new Date().toISOString(),
            evaluation: res2.evaluation,
            secondaryEvaluation: res2.secondaryEvaluation,
            comparisonReport: res2.comparisonReport,
          },
        ],
      };
    }

    const elapsedMs = Date.now() - startedAt;
    emitProgress({
      ...lastProgress,
      percent: 97,
      stageKey: 'saving',
      stage: 'Сохранение результатов и обновление профиля ошибок',
      detail: 'Рассчитываем итоговый Band Score и обновляем журнал ошибок…',
      elapsedSec: Math.floor(elapsedMs / 1000),
      estimatedRemainingSec: 1,
    });

    const saved = await withUserLock(user.id, async () => {
      const latestDb = await readUserDb(user);
      const mockObj = body.mockTestId
        ? latestDb.mockTests.find((m) => m.id === body.mockTestId)
        : undefined;

      const overallWritingBand =
        part1 && part2
          ? calculateOverallWritingBand(
              part1.revisions[0].evaluation.taskBand,
              part2.revisions[0].evaluation.taskBand
            )
          : undefined;

      const focusEvents = Array.isArray((req.body as { focusEvents?: unknown }).focusEvents)
        ? (req.body as {
            focusEvents: Array<{ type: 'fullscreen_exit' | 'tab_hidden' | 'window_blur'; at: string }>;
          }).focusEvents
        : [];

      const now = new Date().toISOString();
      const submission: Submission = {
        id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        mode: body.mode || 'practice',
        format: body.format || 'academic',
        engineMode,
        mockTestId: mockObj?.id,
        mockTestTitle: mockObj?.title,
        createdAt: now,
        updatedAt: now,
        task1: part1,
        task2: part2,
        overallWritingBand,
        focusEvents: focusEvents.length > 0 ? focusEvents : undefined,
        sessionIntegrity: focusEvents.length > 0 ? 'interrupted' : 'standard',
      };

      latestDb.submissions.unshift(submission);
      latestDb.userProfile = awardStudyXp(latestDb.userProfile, overallWritingBand ? 45 : 25);
      await syncNormalizedSubmission(user.id, submission);
      await syncWritingMistakesForSubmission(user.id, submission, latestDb.errorJournal);
      if (body.draftKey) {
        delete latestDb.drafts[body.draftKey];
        await deleteNormalizedDraft(user.id, body.draftKey);
      }
      const recalc = await autoRecalculateStudyPlanInDb({
        user,
        appDb: latestDb,
        triggerSource: 'auto_submission',
      });
      return {
        submission,
        errorJournal: latestDb.errorJournal,
        studyPlan: recalc.plan,
        userProfile: recalc.userProfile,
      };
    });

    emitProgress({
      ...lastProgress,
      percent: 100,
      stageKey: 'done',
      stage: 'Проверка завершена',
      detail: 'Диагностический отчёт готов.',
      elapsedSec: Math.floor((Date.now() - startedAt) / 1000),
      estimatedRemainingSec: 0,
    });

    if (!clientClosed) {
      writeSseEvent(res, 'done', saved);
    }
    res.end();
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error('[evaluate-stream] failed:', err instanceof Error ? err.message : String(err));
    if (!clientClosed) {
      writeSseEvent(res, 'error', { error: formatted.message, status: formatted.status });
    }
    res.end();
  } finally {
    clearInterval(heartbeat);
  }
});

// Check student's self-revision with SSE live progress stream
app.post('/api/submissions/:id/revise-stream', validateBody(reviseSubmissionBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { id } = req.params;
  const { taskNumber, revisedText, engineMode: bodyEngine } = req.body as {
    taskNumber: TaskNumber;
    revisedText: string;
    engineMode?: AssessmentEngineMode;
  };

  if (!revisedText || !revisedText.trim()) {
    res.status(400).json({ error: 'Исправленный текст не может быть пустым.' });
    return;
  }

  const db = await readUserDb(user);
  const submission = db.submissions.find((s) => s.id === id);
  if (!submission) {
    res.status(404).json({ error: 'Работа не найдена.' });
    return;
  }

  const engineMode: AssessmentEngineMode =
    bodyEngine || submission.engineMode || db.settings.preferredEngine || 'internal';
  if (engineMode === 'compare') {
    const entitlements = await getEntitlements(user.id);
    if (!entitlements.isVip) {
      res.status(403).json({
        code: 'VIP_REQUIRED',
        error: 'Двойная проверка Compare Both Engines доступна только по VIP-подписке.',
      });
      return;
    }
  }
  if (engineMode !== 'internal' && !checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
    return;
  }

  const part = taskNumber === 1 ? submission.task1 : submission.task2;
  if (!part) {
    res.status(404).json({ error: 'Эта часть задания отсутствует в данной работе.' });
    return;
  }

  const taskObj = db.tasks.find((t) => t.id === part.taskId);
  if (!taskObj) {
    res.status(404).json({ error: 'Исходное задание не найдено в библиотеке.' });
    return;
  }

  const revQuota = await enforceEssayQuotaAndLength({
    userId: user.id,
    tasks: [{ taskNumber, wordCount: countWords(revisedText) }],
    usesExternalAi: engineMode !== 'internal',
  });
  if (!revQuota.ok) {
    sendQuotaError(res, revQuota);
    return;
  }

  const latestRevision = part.revisions[part.revisions.length - 1];
  initSseResponse(res);

  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) clientClosed = true;
  });

  const startedAt = Date.now();
  let lastProgress: AnalysisProgressEvent = {
    percent: 5,
    stageKey: 'connect',
    stage: 'Подготовка сравнения версий',
    detail: 'Сравниваем исходную и обновлённую редакции…',
    taskNumber,
    taskStepLabel: `Редакция v${part.revisions.length + 1}`,
    charsReceived: 0,
    annotationsDetected: 0,
    elapsedSec: 0,
    estimatedRemainingSec: null,
  };

  const emitProgress = (evt: AnalysisProgressEvent) => {
    lastProgress = evt;
    if (!clientClosed) writeSseEvent(res, 'progress', evt);
  };

  emitProgress(lastProgress);

  const heartbeat = setInterval(() => {
    if (clientClosed || res.writableEnded) return;
    const elapsedMs = Date.now() - startedAt;
    const nextPercent =
      lastProgress.stageKey === 'connect' && lastProgress.percent < 11
        ? lastProgress.percent + 1
        : lastProgress.percent;
    emitProgress({
      ...lastProgress,
      percent: nextPercent,
      elapsedSec: Math.floor(elapsedMs / 1000),
      estimatedRemainingSec: computeEtaSeconds(nextPercent, elapsedMs),
    });
  }, 900);

  try {
    const assessed = await runSinglePartAssessment({
      task: taskObj,
      essayText: revisedText,
      settings: db.settings,
      engineMode,
      userId: user.id,
      previousEval: latestRevision.evaluation,
      originalEssay: latestRevision.essayText,
      onProgress: (update) => {
        const elapsedMs = Date.now() - startedAt;
        const clamped = Math.max(lastProgress.percent, Math.min(95, update.percent));
        emitProgress({
          ...update,
          percent: clamped,
          taskNumber,
          taskStepLabel: `Редакция v${part.revisions.length + 1}`,
          elapsedSec: Math.floor(elapsedMs / 1000),
          estimatedRemainingSec: computeEtaSeconds(clamped, elapsedMs),
        });
      },
    });

    emitProgress({
      ...lastProgress,
      percent: 97,
      stageKey: 'saving',
      stage: 'Сохранение новой редакции',
      detail: 'Пересчитываем общий балл и обновляем журнал ошибок…',
      elapsedSec: Math.floor((Date.now() - startedAt) / 1000),
      estimatedRemainingSec: 1,
    });

    const saved = await withUserLock(user.id, async () => {
      const latestDb = await readUserDb(user);
      const freshSub = latestDb.submissions.find((s) => s.id === id);
      if (!freshSub) throw new Error('Работа не найдена при сохранении.');
      const freshPart = taskNumber === 1 ? freshSub.task1 : freshSub.task2;
      if (!freshPart) throw new Error('Часть задания не найдена при сохранении.');

      freshPart.revisions.push({
        version: freshPart.revisions.length + 1,
        essayText: revisedText,
        wordCount: countWords(revisedText),
        createdAt: new Date().toISOString(),
        evaluation: assessed.evaluation,
        secondaryEvaluation: assessed.secondaryEvaluation,
        comparisonReport: assessed.comparisonReport,
      });

      if (freshSub.task1 && freshSub.task2) {
        const t1Latest = freshSub.task1.revisions[freshSub.task1.revisions.length - 1];
        const t2Latest = freshSub.task2.revisions[freshSub.task2.revisions.length - 1];
        freshSub.overallWritingBand = calculateOverallWritingBand(
          t1Latest.evaluation.taskBand,
          t2Latest.evaluation.taskBand
        );
      }

      freshSub.updatedAt = new Date().toISOString();
      await syncNormalizedSubmission(user.id, freshSub);
      await syncWritingMistakesForSubmission(user.id, freshSub, latestDb.errorJournal);
      const recalc = await autoRecalculateStudyPlanInDb({
        user,
        appDb: latestDb,
        triggerSource: 'auto_submission',
      });
      return {
        submission: freshSub,
        errorJournal: latestDb.errorJournal,
        studyPlan: recalc.plan,
        userProfile: recalc.userProfile,
      };
    });

    emitProgress({
      ...lastProgress,
      percent: 100,
      stageKey: 'done',
      stage: 'Повторная проверка завершена',
      detail: 'Отчёт по новой редакции готов.',
      elapsedSec: Math.floor((Date.now() - startedAt) / 1000),
      estimatedRemainingSec: 0,
    });

    if (!clientClosed) writeSseEvent(res, 'done', saved);
    res.end();
  } catch (err) {
    const formatted = formatGeminiError(err);
    if (!clientClosed) {
      writeSseEvent(res, 'error', { error: formatted.message, status: formatted.status });
    }
    res.end();
  } finally {
    clearInterval(heartbeat);
  }
});

// Non-stream revision check
app.post('/api/submissions/:id/revise', validateBody(reviseSubmissionBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { id } = req.params;
  const { taskNumber, revisedText, engineMode: bodyEngine } = req.body as {
    taskNumber: TaskNumber;
    revisedText: string;
    engineMode?: AssessmentEngineMode;
  };

  if (!revisedText || !revisedText.trim()) {
    res.status(400).json({ error: 'Исправленный текст не может быть пустым.' });
    return;
  }

  const db = await readUserDb(user);
  const submission = db.submissions.find((s) => s.id === id);
  if (!submission) {
    res.status(404).json({ error: 'Работа не найдена.' });
    return;
  }

  const engineMode: AssessmentEngineMode =
    bodyEngine || submission.engineMode || db.settings.preferredEngine || 'internal';
  if (engineMode === 'compare') {
    const entitlements = await getEntitlements(user.id);
    if (!entitlements.isVip) {
      res.status(403).json({
        code: 'VIP_REQUIRED',
        error: 'Двойная проверка Compare Both Engines доступна только по VIP-подписке.',
      });
      return;
    }
  }
  if (engineMode !== 'internal' && !checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
    return;
  }

  const part = taskNumber === 1 ? submission.task1 : submission.task2;
  if (!part) {
    res.status(404).json({ error: 'Эта часть задания отсутствует в данной работе.' });
    return;
  }

  const taskObj = db.tasks.find((t) => t.id === part.taskId);
  if (!taskObj) {
    res.status(404).json({ error: 'Исходное задание не найдено в библиотеке.' });
    return;
  }

  const revQuota = await enforceEssayQuotaAndLength({
    userId: user.id,
    tasks: [{ taskNumber, wordCount: countWords(revisedText) }],
    usesExternalAi: engineMode !== 'internal',
  });
  if (!revQuota.ok) {
    sendQuotaError(res, revQuota);
    return;
  }

  const latestRevision = part.revisions[part.revisions.length - 1];

  try {
    const assessed = await runSinglePartAssessment({
      task: taskObj,
      essayText: revisedText,
      settings: db.settings,
      engineMode,
      userId: user.id,
      previousEval: latestRevision.evaluation,
      originalEssay: latestRevision.essayText,
    });

    const saved = await withUserLock(user.id, async () => {
      const latestDb = await readUserDb(user);
      const freshSub = latestDb.submissions.find((s) => s.id === id);
      if (!freshSub) throw new Error('Работа не найдена.');
      const freshPart = taskNumber === 1 ? freshSub.task1! : freshSub.task2!;

      freshPart.revisions.push({
        version: freshPart.revisions.length + 1,
        essayText: revisedText,
        wordCount: countWords(revisedText),
        createdAt: new Date().toISOString(),
        evaluation: assessed.evaluation,
        secondaryEvaluation: assessed.secondaryEvaluation,
        comparisonReport: assessed.comparisonReport,
      });

      if (freshSub.task1 && freshSub.task2) {
        const t1Latest = freshSub.task1.revisions[freshSub.task1.revisions.length - 1];
        const t2Latest = freshSub.task2.revisions[freshSub.task2.revisions.length - 1];
        freshSub.overallWritingBand = calculateOverallWritingBand(
          t1Latest.evaluation.taskBand,
          t2Latest.evaluation.taskBand
        );
      }

      freshSub.updatedAt = new Date().toISOString();
      await syncNormalizedSubmission(user.id, freshSub);
      await syncWritingMistakesForSubmission(user.id, freshSub, latestDb.errorJournal);
      const recalc = await autoRecalculateStudyPlanInDb({
        user,
        appDb: latestDb,
        triggerSource: 'auto_submission',
      });
      return {
        submission: freshSub,
        errorJournal: latestDb.errorJournal,
        studyPlan: recalc.plan,
        userProfile: recalc.userProfile,
      };
    });

    res.json(saved);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Run secondary engine (VIP feature)
app.post('/api/submissions/:id/run-secondary-engine', requireVip, validateBody(runSecondaryEngineBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { id } = req.params;
  const { taskNumber, targetEngine } = req.body as {
    taskNumber: TaskNumber;
    targetEngine?: 'internal' | 'external';
  };

  const db = await readUserDb(user);
  const submission = db.submissions.find((s) => s.id === id);
  if (!submission) {
    res.status(404).json({ error: 'Работа не найдена.' });
    return;
  }

  const part = taskNumber === 1 ? submission.task1 : submission.task2;
  if (!part) {
    res.status(404).json({ error: 'Часть задания не найдена.' });
    return;
  }

  const taskObj = db.tasks.find((t) => t.id === part.taskId);
  if (!taskObj) {
    res.status(404).json({ error: 'Задание не найдено.' });
    return;
  }

  const latestRev = part.revisions[part.revisions.length - 1];
  const currentEngine = latestRev.evaluation.engineUsed ?? 'external_ai';
  const engineToRun: 'internal' | 'external' =
    targetEngine || (currentEngine === 'internal' ? 'external' : 'internal');

  if (engineToRun === 'external') {
    if (!checkAiRateLimit(getRateLimitKey(req))) {
      res.status(429).json({ error: 'Слишком много запросов к External AI. Попробуйте через минуту.' });
      return;
    }
    const secQuota = await enforceEssayQuotaAndLength({
      userId: user.id,
      tasks: [{ taskNumber, wordCount: countWords(latestRev.essayText) }],
      usesExternalAi: true,
    });
    if (!secQuota.ok) {
      sendQuotaError(res, secQuota);
      return;
    }
  }

  try {
    const secondaryEval =
      engineToRun === 'internal'
        ? evaluateEssayWithInternalExaminer(taskObj, latestRev.essayText, db.settings)
        : await evaluateEssayStreamWithAI(taskObj, latestRev.essayText, db.settings, undefined, user.id);

    const internalEval = currentEngine === 'internal' ? latestRev.evaluation : secondaryEval;
    const externalEval = currentEngine === 'external_ai' ? latestRev.evaluation : secondaryEval;
    const comparisonReport = buildExaminerComparison(
      internalEval,
      externalEval,
      db.settings.feedbackLanguage
    );

    const freshSub = await withUserLock(user.id, async () => {
      const latestDb = await readUserDb(user);
      const sub = latestDb.submissions.find((s) => s.id === id);
      if (!sub) return null;
      const freshPart = taskNumber === 1 ? sub.task1! : sub.task2!;
      const rev = freshPart.revisions[freshPart.revisions.length - 1];
      rev.secondaryEvaluation = secondaryEval;
      rev.comparisonReport = comparisonReport;
      sub.updatedAt = new Date().toISOString();
      await syncNormalizedSubmission(user.id, sub);
      return sub;
    });

    if (!freshSub) {
      res.status(404).json({ error: 'Работа не найдена при сохранении.' });
      return;
    }
    res.json({ submission: freshSub });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Generate improved essay versions
app.post('/api/submissions/:id/generate-version', validateBody(generateVersionBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { id } = req.params;
  const { taskNumber, mode, engine } = req.body as {
    taskNumber: TaskNumber;
    mode: EssayVersionGenerationMode;
    engine?: 'internal' | 'external';
  };

  const db = await readUserDb(user);
  const submission = db.submissions.find((s) => s.id === id);
  if (!submission) {
    res.status(404).json({ error: 'Работа не найдена.' });
    return;
  }
  const part = taskNumber === 1 ? submission.task1 : submission.task2;
  if (!part) {
    res.status(404).json({ error: 'Часть задания не найдена.' });
    return;
  }
  const taskObj = db.tasks.find((t) => t.id === part.taskId);
  if (!taskObj) {
    res.status(404).json({ error: 'Исходное задание не найдено.' });
    return;
  }

  const latestRev = part.revisions[part.revisions.length - 1];
  const useEngine = engine || (latestRev.evaluation.engineUsed === 'external_ai' ? 'external' : 'internal');

  const isVipVersionMode =
    mode === 'band7_plus' || mode === 'band8_demo' || mode === 'model_answer' || useEngine === 'external';
  if (isVipVersionMode) {
    const entitlements = await getEntitlements(user.id);
    if (!entitlements.isVip) {
      res.status(403).json({
        code: 'VIP_REQUIRED',
        error: 'Генерация версий Band 7.0+, Band 8.0+ Demo, Model Answer и External AI переписывание доступны с VIP-подпиской.',
      });
      return;
    }
  }

  if (useEngine === 'external') {
    if (!checkAiRateLimit(getRateLimitKey(req))) {
      res.status(429).json({ error: 'Слишком много запросов к External AI.' });
      return;
    }
    const verQuota = await enforceDailyAiRequestQuota(user.id);
    if (!verQuota.ok) {
      sendQuotaError(res, verQuota);
      return;
    }
  }

  try {
    const version =
      useEngine === 'internal'
        ? generateLocalEssayVersion(taskObj, latestRev.essayText, mode, db.settings.feedbackLanguage)
        : await generateEssayVersionWithAI({
            task: taskObj,
            essayText: latestRev.essayText,
            mode,
            settings: db.settings,
            userId: user.id,
          });

    const freshSub = await withUserLock(user.id, async () => {
      const latestDb = await readUserDb(user);
      const sub = latestDb.submissions.find((s) => s.id === id);
      if (!sub) return null;
      const freshPart = taskNumber === 1 ? sub.task1! : sub.task2!;
      const rev = freshPart.revisions[freshPart.revisions.length - 1];
      const existing = rev.evaluation.generatedVersions ?? [];
      rev.evaluation.generatedVersions = [
        version,
        ...existing.filter((v) => v.mode !== mode || v.engineUsed !== version.engineUsed),
      ].slice(0, 10);
      sub.updatedAt = new Date().toISOString();
      await syncNormalizedSubmission(user.id, sub);
      return sub;
    });

    res.json(freshSub ? { version, submission: freshSub } : { version });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Enrich submission contextual grammar (VIP feature)
app.post('/api/submissions/:id/contextual-grammar', requireVip, validateBody(contextualGrammarBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { id } = req.params;
  const { taskNumber, revisionVersion } = (req.body ?? {}) as {
    taskNumber?: TaskNumber;
    revisionVersion?: number;
  };

  if (!checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к External AI. Попробуйте через минуту.' });
    return;
  }

  const grammarQuota = await enforceDailyAiRequestQuota(user.id);
  if (!grammarQuota.ok) {
    sendQuotaError(res, grammarQuota);
    return;
  }

  const db = await readUserDb(user);
  const submission = db.submissions.find((s) => s.id === id);
  if (!submission) {
    res.status(404).json({ error: 'Работа не найдена.' });
    return;
  }

  const resolvedTaskNum: TaskNumber =
    taskNumber === 1 && submission.task1
      ? 1
      : taskNumber === 2 && submission.task2
      ? 2
      : submission.task1
      ? 1
      : 2;

  const part = resolvedTaskNum === 1 ? submission.task1 : submission.task2;
  if (!part || part.revisions.length === 0) {
    res.status(404).json({ error: 'Часть задания не найдена.' });
    return;
  }

  const taskObj = db.tasks.find((t) => t.id === part.taskId);
  if (!taskObj) {
    res.status(404).json({ error: 'Исходное задание не найдено.' });
    return;
  }

  const targetRevIdx =
    typeof revisionVersion === 'number'
      ? part.revisions.findIndex((r) => r.version === revisionVersion)
      : part.revisions.length - 1;
  const revIndex = targetRevIdx >= 0 ? targetRevIdx : part.revisions.length - 1;
  const targetRev = part.revisions[revIndex];

  try {
    const enrichedEvaluation = await enrichSubmissionContextualGrammarWithAI({
      task: taskObj,
      essayText: targetRev.essayText,
      evaluation: targetRev.evaluation,
      settings: db.settings,
      userId: user.id,
    });

    const saved = await withUserLock(user.id, async () => {
      const latestDb = await readUserDb(user);
      const freshSub = latestDb.submissions.find((s) => s.id === id);
      if (!freshSub) return null;
      const freshPart = resolvedTaskNum === 1 ? freshSub.task1 : freshSub.task2;
      if (!freshPart || !freshPart.revisions[revIndex]) return null;
      const existingResolved = freshPart.revisions[revIndex].resolvedAnnotations;
      freshPart.revisions[revIndex] = {
        ...freshPart.revisions[revIndex],
        evaluation: enrichedEvaluation,
        resolvedAnnotations: existingResolved,
      };
      freshSub.updatedAt = new Date().toISOString();
      await syncNormalizedSubmission(user.id, freshSub);
      await syncWritingMistakesForSubmission(user.id, freshSub, latestDb.errorJournal);
      const refreshedDb = await readUserDb(user);
      return { submission: freshSub, errorJournal: refreshedDb.errorJournal };
    });

    if (!saved) {
      res.status(404).json({ error: 'Работа не найдена при сохранении.' });
      return;
    }
    res.json(saved);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Interactive annotation resolution
app.patch('/api/submissions/:id/annotations/:annId', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { id, annId } = req.params;
  const { taskNumber, status, customText } = req.body as {
    taskNumber: TaskNumber;
    status: 'accepted' | 'rejected' | 'edited';
    customText?: string;
  };

  const saved = await withUserLock(user.id, async () => {
    const db = await readUserDb(user);
    const submission = db.submissions.find((s) => s.id === id);
    if (!submission) return null;
    const part = taskNumber === 1 ? submission.task1 : submission.task2;
    if (!part) return null;
    const latestRev = part.revisions[part.revisions.length - 1];
    latestRev.resolvedAnnotations = {
      ...(latestRev.resolvedAnnotations ?? {}),
      [annId]: {
        status,
        customText: customText?.trim() || undefined,
        updatedAt: new Date().toISOString(),
      },
    };
    submission.updatedAt = new Date().toISOString();
    await syncNormalizedSubmission(user.id, submission);
    await syncWritingMistakesForSubmission(user.id, submission, db.errorJournal);
    const refreshedDb = await readUserDb(user);
    return { submission, errorJournal: refreshedDb.errorJournal };
  });
  if (!saved) {
    res.status(404).json({ error: 'Работа не найдена.' });
    return;
  }
  res.json(saved);
});

// Bookmark submission
app.patch('/api/submissions/:id/bookmark', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { id } = req.params;
  const body = (req.body ?? {}) as { bookmarked?: boolean; bookmarkNote?: string };

  const submission = await withUserLock(user.id, async () => {
    const db = await readUserDb(user);
    const sub = db.submissions.find((s) => s.id === id);
    if (!sub) return null;
    const nextBookmarked = typeof body.bookmarked === 'boolean' ? body.bookmarked : !sub.bookmarked;
    sub.bookmarked = nextBookmarked;
    sub.bookmarkedAt = nextBookmarked ? sub.bookmarkedAt ?? new Date().toISOString() : undefined;
    if (typeof body.bookmarkNote === 'string') {
      sub.bookmarkNote = body.bookmarkNote.trim().slice(0, 180) || undefined;
    } else if (!nextBookmarked) {
      sub.bookmarkNote = undefined;
    }
    await syncNormalizedSubmission(user.id, sub);
    return sub;
  });
  if (!submission) {
    res.status(404).json({ error: 'Работа не найдена.' });
    return;
  }
  res.json({ submission });
});

// Personalized Exercises
app.post('/api/exercises/generate', validateBody(engineSelectBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { engine } = (req.body ?? {}) as { engine?: 'internal' | 'external' };
  const db = await readUserDb(user);
  const activeErrors = db.errorJournal.filter((e) => !e.mastered);
  if (activeErrors.length === 0) {
    res.status(400).json({
      error: 'Сначала отправьте хотя бы одну работу на проверку, чтобы сформировать персональные упражнения по вашим ошибкам.',
    });
    return;
  }

  const useEngine = engine || (db.settings.preferredEngine === 'external' ? 'external' : 'internal');

  if (useEngine === 'internal') {
    const newExercises = generateLocalPersonalizedExercises(
      db.errorJournal,
      db.settings.feedbackLanguage
    );
    const exercises = await withUserLock(user.id, async () => {
      const latest = await readUserDb(user);
      latest.exercises = [...newExercises, ...latest.exercises].slice(0, 30);
      await writeUserDb(user, latest);
      return latest.exercises;
    });
    res.json({ exercises, engine: 'internal' });
    return;
  }

  if (!checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту или выберите Internal Engine.' });
    return;
  }
  const exQuota = await enforceDailyAiRequestQuota(user.id);
  if (!exQuota.ok) {
    sendQuotaError(res, exQuota);
    return;
  }

  try {
    const newExercises = await generatePersonalizedExercisesWithAI(
      db.errorJournal,
      db.settings.feedbackLanguage,
      user.id
    );
    const exercises = await withUserLock(user.id, async () => {
      const latest = await readUserDb(user);
      latest.exercises = [
        ...newExercises.map((e) => ({ ...e, sourceEngine: 'external_ai' as const })),
        ...latest.exercises,
      ].slice(0, 30);
      await writeUserDb(user, latest);
      return latest.exercises;
    });
    res.json({ exercises, engine: 'external_ai' });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Mastery Quiz
app.post('/api/mastery-quiz/generate', validateBody(engineSelectBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const body = (req.body ?? {}) as { engine?: 'internal' | 'external' };
  const db = await readUserDb(user);

  if (db.errorJournal.length === 0) {
    res.status(400).json({
      error: 'Сначала завершите хотя бы одну проверку эссе, чтобы сформировать Mastery Quiz по словам из вашего журнала ошибок.',
    });
    return;
  }

  const useEngine: 'internal' | 'external' = body.engine === 'external' ? 'external' : 'internal';

  if (useEngine === 'internal') {
    const questions = generateLocalMasteryQuiz({
      errorJournal: db.errorJournal,
      submissions: db.submissions,
      feedbackLanguage: db.settings.feedbackLanguage,
      count: 5,
    });
    if (questions.length === 0) {
      res.status(400).json({
        error: 'В журнале ошибок пока недостаточно конкретных примеров слов и фраз для генерации квиза.',
      });
      return;
    }
    res.json({
      quiz: {
        id: `quiz-${Date.now()}`,
        questions,
        engine: 'internal',
        sourceWords: Array.from(new Set(questions.map((q) => q.targetWord))),
        createdAt: new Date().toISOString(),
      },
    });
    return;
  }

  if (!checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту или используйте Internal Engine.' });
    return;
  }
  const quizQuota = await enforceDailyAiRequestQuota(user.id);
  if (!quizQuota.ok) {
    sendQuotaError(res, quizQuota);
    return;
  }

  try {
    const aiQuiz = await generateMasteryQuizWithAI({
      errorJournal: db.errorJournal,
      submissions: db.submissions,
      feedbackLanguage: db.settings.feedbackLanguage,
      userId: user.id,
    });
    const questions = [...aiQuiz.questions];

    if (questions.length < 5) {
      const localPad = generateLocalMasteryQuiz({
        errorJournal: db.errorJournal,
        submissions: db.submissions,
        feedbackLanguage: db.settings.feedbackLanguage,
        count: 5,
      });
      for (const q of localPad) {
        if (questions.length >= 5) break;
        if (!questions.some((existing) => existing.prompt === q.prompt)) {
          questions.push(q);
        }
      }
    }

    if (questions.length === 0) {
      res.status(400).json({ error: 'В журнале ошибок пока нет слов для формирования Mastery Quiz.' });
      return;
    }

    res.json({
      quiz: {
        id: `quiz-ai-${Date.now()}`,
        questions: questions.slice(0, 5),
        engine: 'external',
        sourceWords: Array.from(new Set(questions.slice(0, 5).map((q) => q.targetWord))),
        model_used: aiQuiz.model_used,
        prompt_version: aiQuiz.prompt_version,
        createdAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/mastery-quiz/answer', validateBody(masteryQuizAnswerBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { ruleKey, subRule, category, isCorrect } = (req.body ?? {}) as {
    ruleKey?: string;
    subRule?: string;
    category?: string;
    isCorrect?: boolean;
  };
  const errorJournal = await withUserLock(user.id, async () => {
    const db = await readUserDb(user);
    if (typeof isCorrect === 'boolean') {
      await updateMistakeMasteryInDb({
        userId: user.id,
        ruleKey,
        subRule,
        category,
        isCorrect,
      });
      await autoRecalculateStudyPlanInDb({
        user,
        appDb: db,
        triggerSource: 'auto_error_journal',
      });
    }
    return db.errorJournal;
  });
  res.json({ errorJournal });
});

// Calibration (Admin only)
app.get('/api/calibration/run', requireAdmin, async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const report = runInternalCalibration();
  await withUserLock(user.id, async () => {
    const db = await readUserDb(user);
    db.lastCalibration = report;
    await writeUserDb(user, db);
  });
  res.json({ report });
});

// AI Usage Monitoring (Admin only)
app.get('/api/ai/usage', requireAdmin, async (_req: AuthRequest, res) => {
  const usage = await listAiUsageRecords({ limit: 50 });
  res.json(usage);
});

// Vocabulary Flashcards from Error Journal
app.post('/api/flashcards/generate', validateBody(flashcardsGenerateBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const body = (req.body ?? {}) as {
    engine?: 'internal' | 'external';
    focusSubRule?: string;
  };
  const db = await readUserDb(user);
  const hasWritingAnnotations = db.submissions.some((s) =>
    [s.task1, s.task2].some((p) => (p?.revisions[p.revisions.length - 1]?.evaluation.annotations.length ?? 0) > 0)
  );
  const hasSpeakingAnnotations = db.speakingSessions.some((ses) =>
    ses.turns.some((t) => t.annotations.length > 0)
  );

  if (!hasWritingAnnotations && !hasSpeakingAnnotations && db.errorJournal.length === 0) {
    res.status(400).json({
      error: 'Сначала завершите хотя бы одну проверку Writing или Speaking, чтобы сформировать карточки слов по вашим реальным ошибкам.',
    });
    return;
  }

  const useEngine: 'internal' | 'external' =
    body.engine === 'external'
      ? 'external'
      : body.engine === 'internal'
      ? 'internal'
      : db.settings.preferredEngine === 'external'
      ? 'external'
      : 'internal';

  const existingTerms = db.flashcards.map((c) => c.term);

  if (useEngine === 'internal') {
    const created = extractVocabularyFlashcardsFromJournal({
      errorJournal: db.errorJournal,
      submissions: db.submissions,
      speakingSessions: db.speakingSessions,
      existingTerms,
      feedbackLanguage: db.settings.feedbackLanguage,
      focusSubRule: body.focusSubRule,
      limit: 8,
    });

    if (created.length === 0 && db.flashcards.length === 0) {
      res.status(400).json({ error: 'В журнале ошибок пока не найдено новой лексики или коллокаций для карточек.' });
      return;
    }

    const result = await withUserLock(user.id, async () => {
      const latest = await readUserDb(user);
      const seen = new Set(latest.flashcards.map((c) => c.term.toLowerCase()));
      const fresh = created.filter((c) => c.term && !seen.has(c.term.toLowerCase()));
      latest.flashcards = [...fresh, ...latest.flashcards].slice(0, 40);
      await writeUserDb(user, latest);
      return { flashcards: latest.flashcards, addedCount: fresh.length, engine: 'internal' };
    });
    res.json(result);
    return;
  }

  if (!checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту или выберите Internal Extractor.' });
    return;
  }
  const flashQuota = await enforceDailyAiRequestQuota(user.id);
  if (!flashQuota.ok) {
    sendQuotaError(res, flashQuota);
    return;
  }

  try {
    const created = await generateVocabularyFlashcardsWithAI({
      submissions: db.submissions,
      speakingSessions: db.speakingSessions,
      errorJournal: db.errorJournal,
      existingTerms,
      feedbackLanguage: db.settings.feedbackLanguage,
      focusSubRule: body.focusSubRule,
      userId: user.id,
    });
    if (created.length === 0 && db.flashcards.length === 0) {
      res.status(400).json({ error: 'В последних работах не найдено ошибок для формирования словарных карточек.' });
      return;
    }
    const result = await withUserLock(user.id, async () => {
      const latest = await readUserDb(user);
      const seen = new Set(latest.flashcards.map((c) => c.term.toLowerCase()));
      const fresh = created.filter((c) => c.term && !seen.has(c.term.toLowerCase()));
      latest.flashcards = [...fresh, ...latest.flashcards].slice(0, 40);
      await writeUserDb(user, latest);
      return { flashcards: latest.flashcards, addedCount: fresh.length, engine: 'external' };
    });
    res.json(result);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Vocabulary Builder: extract from Writing drafts (VIP feature)
app.post('/api/flashcards/from-drafts', requireVip, validateBody(flashcardsFromDraftsBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const body = (req.body ?? {}) as {
    liveDraft?: {
      draftKey: string;
      title?: string;
      task1Text?: string;
      task2Text?: string;
    };
    maxCards?: number;
  };

  const db = await readUserDb(user);
  const existingTerms = db.flashcards.map((c) => c.term);
  const scan = scanDraftsForComplexVocabulary({
    drafts: db.drafts,
    liveDraft: body.liveDraft,
    existingTerms,
  });

  if (scan.sources.length === 0 || scan.totalWords < 8) {
    res.status(400).json({
      error: 'В черновиках Writing Workspace пока слишком мало текста (нужно минимум 8 слов), чтобы извлечь сложную лексику.',
    });
    return;
  }

  if (!checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ. Подождите минуту перед следующим обновлением словаря.' });
    return;
  }
  const draftVocabQuota = await enforceDailyAiRequestQuota(user.id);
  if (!draftVocabQuota.ok) {
    sendQuotaError(res, draftVocabQuota);
    return;
  }

  try {
    const created = await extractDraftVocabularyWithAI({
      drafts: scan.sources,
      candidateWords: scan.candidates,
      existingTerms,
      feedbackLanguage: db.settings.feedbackLanguage,
      maxCards: typeof body.maxCards === 'number' ? body.maxCards : 6,
      userId: user.id,
    });

    const saved = await withUserLock(user.id, async () => {
      const latest = await readUserDb(user);
      const seen = new Set(latest.flashcards.map((c) => c.term.toLowerCase()));
      const fresh = created.filter((c) => c.term && !seen.has(c.term.toLowerCase()));
      latest.flashcards = [...fresh, ...latest.flashcards].slice(0, 60);
      await writeUserDb(user, latest);
      return { flashcards: latest.flashcards, addedCards: fresh, addedCount: fresh.length };
    });

    res.json({
      ...saved,
      scannedDrafts: scan.sources.length,
      totalWords: scan.totalWords,
      candidateCount: scan.candidates.length,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// AI: Daily Tip of the Day
app.post('/api/daily-tip/generate', validateBody(dailyTipGenerateBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  if (!checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
    return;
  }

  const body = (req.body ?? {}) as { forceRefresh?: boolean; dateIso?: string };
  const dateIso =
    typeof body.dateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dateIso)
      ? body.dateIso
      : new Date().toISOString().slice(0, 10);

  const db = await readUserDb(user);
  if (db.errorJournal.length === 0) {
    res.status(400).json({
      error: 'Пока нет записей в журнале ошибок. Завершите хотя бы одну проверку Writing или Speaking, чтобы ИИ сформировал персональный совет дня.',
    });
    return;
  }

  const errorCountSnapshot = db.errorJournal.reduce((sum, entry) => sum + (entry.occurrences || 0), 0);

  if (
    !body.forceRefresh &&
    db.dailyTip &&
    db.dailyTip.dateIso === dateIso &&
    db.dailyTip.language === db.settings.feedbackLanguage &&
    db.dailyTip.errorCountSnapshot === errorCountSnapshot
  ) {
    res.json({ dailyTip: db.dailyTip, cached: true });
    return;
  }

  const tipQuota = await enforceDailyAiRequestQuota(user.id);
  if (!tipQuota.ok) {
    sendQuotaError(res, tipQuota);
    return;
  }

  try {
    const tip = await generateDailyTipWithAI({
      errorJournal: db.errorJournal,
      feedbackLanguage: db.settings.feedbackLanguage,
      dateIso,
      userId: user.id,
    });
    await withUserLock(user.id, async () => {
      const latest = await readUserDb(user);
      latest.dailyTip = tip;
      await writeUserDb(user, latest);
    });
    res.json({ dailyTip: tip, cached: false });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.patch('/api/flashcards/:id', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { id } = req.params;
  const { mastered } = req.body as { mastered?: boolean };
  const result = await withUserLock(user.id, async () => {
    const db = await readUserDb(user);
    const idx = db.flashcards.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    const current = db.flashcards[idx];
    const updated = {
      ...current,
      mastered: typeof mastered === 'boolean' ? mastered : !current.mastered,
      reviewCount: (current.reviewCount || 0) + 1,
    };
    db.flashcards[idx] = updated;
    await writeUserDb(user, db);
    return { flashcard: updated, flashcards: db.flashcards };
  });
  if (!result) {
    res.status(404).json({ error: 'Карточка не найдена.' });
    return;
  }
  res.json(result);
});

app.delete('/api/flashcards/:id', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { id } = req.params;
  const flashcards = await withUserLock(user.id, async () => {
    const db = await readUserDb(user);
    const next = db.flashcards.filter((c) => c.id !== id);
    if (next.length === db.flashcards.length) return null;
    db.flashcards = next;
    await writeUserDb(user, db);
    return db.flashcards;
  });
  if (!flashcards) {
    res.status(404).json({ error: 'Карточка не найдена.' });
    return;
  }
  res.json({ flashcards });
});

app.post('/api/exercises/:id/answer', validateBody(exerciseAnswerBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { id } = req.params;
  const { selectedIndex } = req.body as { selectedIndex: number };
  const result = await withUserLock(user.id, async () => {
    const db = await readUserDb(user);
    const exIdx = db.exercises.findIndex((e) => e.id === id);
    if (exIdx === -1) return null;

    const exercise = db.exercises[exIdx];
    const isCorrect = selectedIndex === exercise.correctIndex;
    exercise.completed = true;
    exercise.answeredCorrectly = isCorrect;
    db.exercises[exIdx] = exercise;
    await writeUserDb(user, db);

    await updateMistakeMasteryInDb({
      userId: user.id,
      subRule: exercise.targetSubRule,
      category: exercise.category,
      isCorrect,
    });
    await autoRecalculateStudyPlanInDb({
      user,
      appDb: db,
      triggerSource: 'auto_error_journal',
    });
    return { exercise, isCorrect, errorJournal: db.errorJournal };
  });
  if (!result) {
    res.status(404).json({ error: 'Упражнение не найдено.' });
    return;
  }
  res.json(result);
});

// Complaints (global PostgreSQL table so staff can moderate any user's complaint)
app.post('/api/complaints', validateBody(complaintCreateBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const body = req.body as Omit<ComplaintRecord, 'id' | 'status' | 'createdAt'>;
  if (!body.reason || !body.reason.trim()) {
    res.status(400).json({ error: 'Укажите причину жалобы.' });
    return;
  }
  const record: ComplaintRecord = {
    id: `cmp-${Date.now()}`,
    submissionId: body.submissionId ?? '',
    taskNumber: body.taskNumber ?? 2,
    annotationId: body.annotationId ?? '',
    originalPhrase: body.originalPhrase ?? '',
    correction: body.correction ?? '',
    category: body.category ?? 'Grammar',
    reason: body.reason.trim(),
    status: 'open',
    createdAt: new Date().toISOString(),
  };
  await createNormalizedComplaint(user.id, record);
  res.status(201).json(record);
});

app.patch('/api/complaints/:id', requireStaff, validateBody(complaintUpdateBodySchema), async (req: AuthRequest, res) => {
  const staff = req.dbUser!;
  const { id } = req.params;
  const { status } = req.body as { status: ComplaintRecord['status'] };
  const updated = await updateNormalizedComplaintStatus({
    complaintId: id,
    status,
    staffEmail: staff.email,
  });
  if (!updated) {
    res.status(404).json({ error: 'Жалоба не найдена.' });
    return;
  }
  res.json(updated);
});

// Evaluation Settings
app.put('/api/settings', validateBody(putSettingsBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const body = req.body as Partial<EvaluationSettings>;
  const entitlements = await getEntitlements(user.id);
  if (body.preferredEngine === 'compare' && !entitlements.isVip) {
    res.status(403).json({
      code: 'VIP_REQUIRED',
      error: 'Режим Compare Both Engines доступен только при активной VIP-подписке.',
    });
    return;
  }
  const settings = await withUserLock(user.id, async () => {
    const db = await readUserDb(user);
    const currentEngine =
      !entitlements.isVip && db.settings.preferredEngine === 'compare'
        ? 'internal'
        : db.settings.preferredEngine ?? 'internal';
    db.settings = {
      feedbackLanguage: body.feedbackLanguage === 'en' ? 'en' : 'ru',
      strictness: body.strictness === 'strict' ? 'strict' : 'standard',
      customExaminerNote: (body.customExaminerNote ?? '').trim(),
      preferredEngine:
        body.preferredEngine === 'external' ||
        body.preferredEngine === 'compare' ||
        body.preferredEngine === 'internal'
          ? body.preferredEngine
          : currentEngine,
      externalModel: body.externalModel
        ? resolveExternalModelProfile(body.externalModel)
        : resolveExternalModelProfile(db.settings.externalModel),
      timerMode:
        body.timerMode === 'untimed' || body.timerMode === 'timed'
          ? body.timerMode
          : db.settings.timerMode ?? 'timed',
    };
    await writeUserDb(user, db);
    return db.settings;
  });
  res.json(settings);
});

// ========== SPEAKING & AI COACH ENDPOINTS ==========

app.post('/api/speaking/topics', validateBody(createSpeakingTopicBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const body = req.body as Partial<SpeakingTopic>;
  if (body.isCustom === false && !req.accessState?.isAdmin) {
    res.status(403).json({ error: 'Добавлять официальные Speaking-темы может только администратор.' });
    return;
  }
  if (!body.title || !body.title.trim()) {
    res.status(400).json({ error: 'Укажите название Speaking-темы.' });
    return;
  }
  const part: SpeakingPartNumber = body.part === 2 ? 2 : body.part === 3 ? 3 : 1;
  const newTopic: SpeakingTopic = {
    id: `spk-topic-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: body.title.trim(),
    description: (body.description || '').trim(),
    part,
    difficulty: body.difficulty || 'Band 7.0',
    tags: Array.isArray(body.tags) ? body.tags.map((t) => t.trim()).filter(Boolean) : [`Part ${part}`],
    isCustom: body.isCustom !== false,
    sourceLabel: body.isCustom === false ? body.sourceLabel || 'Авторское задание платформы' : 'Моя тема',
    questions: Array.isArray(body.questions)
      ? body.questions
          .map((q, idx) => ({
            id: q.id || `spk-q-${Date.now()}-${idx}`,
            text: String(q.text || '').trim(),
            source: q.source || 'user',
          }))
          .filter((q) => q.text.length > 0)
      : [],
    cueCard: body.cueCard,
    linkedPart3TopicId: body.linkedPart3TopicId || undefined,
    notes: body.notes || undefined,
    createdAt: new Date().toISOString(),
  };
  if (newTopic.isCustom) {
    await withUserLock(user.id, async () => {
      const db = await readUserDb(user);
      db.speakingTopics.unshift(newTopic);
      await writeUserDb(user, db);
    });
  } else {
    const catalog = await loadGlobalIeltsCatalog();
    await saveGlobalCatalogKey('ielts_speaking_topics', [newTopic, ...catalog.speakingTopics]);
  }
  res.status(201).json(newTopic);
});

app.delete('/api/speaking/topics/:id', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { id } = req.params;
  const catalog = await loadGlobalIeltsCatalog();
  const isOfficial = catalog.speakingTopics.some((t) => t.id === id);
  if (isOfficial) {
    if (!req.accessState?.isAdmin) {
      res.status(403).json({ error: 'Удалять официальные Speaking-темы может только администратор.' });
      return;
    }
    await Promise.all([
      saveGlobalCatalogKey(
        'ielts_speaking_topics',
        catalog.speakingTopics.filter((t) => t.id !== id)
      ),
      saveGlobalCatalogKey(
        'ielts_speaking_mock_tests',
        catalog.speakingMockTests.filter(
          (m) => m.part1TopicId !== id && m.part2TopicId !== id && m.part3TopicId !== id
        )
      ),
    ]);
    res.json({ ok: true });
    return;
  }

  const status = await withUserLock(user.id, async () => {
    const db = await readUserDb(user);
    const target = db.speakingTopics.find((t) => t.id === id && t.isCustom);
    if (!target) return 404 as const;
    db.speakingTopics = db.speakingTopics.filter((t) => t.id !== id);
    await writeUserDb(user, db);
    return 200 as const;
  });
  if (status === 404) {
    res.status(404).json({ error: 'Тема не найдена.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/speaking/mock-tests', requireAdmin, validateBody(createSpeakingMockTestBodySchema), async (req: AuthRequest, res) => {
  const body = req.body as Partial<SpeakingMockTest>;
  if (!body.title || !body.part1TopicId || !body.part2TopicId || !body.part3TopicId) {
    res.status(400).json({ error: 'Выберите название и темы для всех 3 частей Speaking.' });
    return;
  }
  const mock: SpeakingMockTest = {
    id: `spk-mock-${Date.now()}`,
    title: body.title.trim(),
    description: (body.description || 'Полный устный мок-тест IELTS Speaking (Parts 1–3).').trim(),
    difficulty: body.difficulty || 'Band 7.0',
    part1TopicId: body.part1TopicId,
    part2TopicId: body.part2TopicId,
    part3TopicId: body.part3TopicId,
    totalMinutes: 14,
    createdAt: new Date().toISOString(),
  };
  const catalog = await loadGlobalIeltsCatalog();
  await saveGlobalCatalogKey('ielts_speaking_mock_tests', [mock, ...catalog.speakingMockTests]);
  res.status(201).json(mock);
});

app.delete('/api/speaking/mock-tests/:id', requireAdmin, async (req: AuthRequest, res) => {
  const { id } = req.params;
  const catalog = await loadGlobalIeltsCatalog();
  await saveGlobalCatalogKey(
    'ielts_speaking_mock_tests',
    catalog.speakingMockTests.filter((m) => m.id !== id)
  );
  res.json({ ok: true });
});

app.post('/api/speaking/suggest-questions', validateBody(suggestSpeakingQuestionsBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  if (!checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
    return;
  }
  const { title, part, description, existingQuestions } = req.body as {
    title?: string;
    part?: SpeakingPartNumber;
    description?: string;
    existingQuestions?: string[];
  };
  if (!title || !title.trim()) {
    res.status(400).json({ error: 'Укажите название темы для генерации вопросов.' });
    return;
  }
  const qQuota = await enforceDailyAiRequestQuota(user.id);
  if (!qQuota.ok) {
    sendQuotaError(res, qQuota);
    return;
  }
  try {
    const result = await suggestSpeakingQuestionsWithAI({
      title: title.trim(),
      part: part === 2 ? 2 : part === 3 ? 3 : 1,
      description,
      existingQuestions: Array.isArray(existingQuestions) ? existingQuestions : [],
      userId: user.id,
    });
    res.json(result);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/speaking/tts', validateBody(ttsBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  if (!checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
    return;
  }
  const { text, voiceName, mode, persona } = req.body as {
    text?: string;
    voiceName?: CoachVoiceName;
    mode?: SpeakingMode;
    persona?: CoachPersona;
  };
  if (!text || !text.trim()) {
    res.status(400).json({ error: 'Текст для озвучки обязателен.' });
    return;
  }
  const ttsQuota = await enforceDailyAiRequestQuota(user.id);
  if (!ttsQuota.ok) {
    sendQuotaError(res, ttsQuota);
    return;
  }
  try {
    const result = await generateExaminerSpeech({
      text: text.trim().slice(0, 1200),
      voiceName,
      mode,
      persona,
      userId: user.id,
    });
    res.json(result);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/speaking/tts-stream', validateBody(ttsBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  if (!checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
    return;
  }
  const { text, voiceName, mode, persona } = req.body as {
    text?: string;
    voiceName?: CoachVoiceName;
    mode?: SpeakingMode;
    persona?: CoachPersona;
  };
  if (!text || !text.trim()) {
    res.status(400).json({ error: 'Текст для озвучки обязателен.' });
    return;
  }
  const ttsQuota = await enforceDailyAiRequestQuota(user.id);
  if (!ttsQuota.ok) {
    sendQuotaError(res, ttsQuota);
    return;
  }

  initSseResponse(res);
  const abortCtrl = new AbortController();
  let clientClosed = false;
  req.on('close', () => {
    clientClosed = true;
    abortCtrl.abort();
  });

  const sendEvent = (event: string, data: unknown) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const cleanText = text.trim().slice(0, 1200);
  let streamedChunks = 0;

  try {
    const stats = await streamExaminerSpeechPcm({
      text: cleanText,
      voiceName,
      mode,
      persona,
      signal: abortCtrl.signal,
      userId: user.id,
      onPcmChunk: (base64Pcm) => {
        streamedChunks += 1;
        sendEvent('audio_chunk', { data: base64Pcm, format: 'pcm24k' });
      },
    });
    if (stats.chunksSent === 0 && !clientClosed) {
      const wav = await generateExaminerSpeech({
        text: cleanText,
        voiceName,
        mode,
        persona,
        userId: user.id,
      });
      sendEvent('audio_chunk', { data: wav.audioBase64, mimeType: wav.mimeType, format: 'wav' });
      streamedChunks += 1;
    }
    sendEvent('done', { ok: true, chunks: streamedChunks });
    if (!res.writableEnded) res.end();
  } catch (err) {
    if (streamedChunks === 0 && !clientClosed) {
      try {
        const wav = await generateExaminerSpeech({
          text: cleanText,
          voiceName,
          mode,
          persona,
          userId: user.id,
        });
        sendEvent('audio_chunk', { data: wav.audioBase64, mimeType: wav.mimeType, format: 'wav' });
        sendEvent('done', { ok: true, chunks: 1 });
        if (!res.writableEnded) res.end();
        return;
      } catch (fallbackErr) {
        const formatted = formatGeminiError(fallbackErr);
        sendEvent('error', { error: formatted.message });
        if (!res.writableEnded) res.end();
        return;
      }
    }
    const formatted = formatGeminiError(err);
    sendEvent('error', { error: formatted.message });
    if (!res.writableEnded) res.end();
  }
});

app.post('/api/speaking/turn', validateBody(speakingTurnBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  if (!checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
    return;
  }
  const body = req.body as {
    topicTitle: string;
    part: SpeakingPartNumber;
    questionText: string;
    mode: SpeakingMode;
    persona: CoachPersona;
    durationSec: number;
    history: Array<{ question: string; transcript: string }>;
    audioBase64?: string;
    mimeType?: string;
    typedFallbackText?: string;
  };

  if (!body.audioBase64 && (!body.typedFallbackText || !body.typedFallbackText.trim())) {
    res.status(400).json({ error: 'Запишите голосовой ответ или введите текстовый ответ (в режиме доступности).' });
    return;
  }

  const turnQuota = await enforceDailyAiRequestQuota(user.id);
  if (!turnQuota.ok) {
    sendQuotaError(res, turnQuota);
    return;
  }

  const db = await readUserDb(user);
  try {
    const result = await processSpeakingTurnWithAI({
      topicTitle: body.topicTitle || 'IELTS Speaking',
      part: body.part === 2 ? 2 : body.part === 3 ? 3 : 1,
      questionText: body.questionText || '',
      mode: body.mode || 'practice',
      persona: body.persona || db.userProfile.coachPersona,
      durationSec: Number(body.durationSec) || 10,
      history: Array.isArray(body.history) ? body.history : [],
      audioBase64: body.audioBase64,
      mimeType: body.mimeType,
      typedFallbackText: body.typedFallbackText,
      feedbackLanguage: db.settings.feedbackLanguage,
      userId: user.id,
    });
    res.json(result);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/speaking/turn-stream', validateBody(speakingTurnBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  if (!checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
    return;
  }
  const body = req.body as {
    topicTitle: string;
    part: SpeakingPartNumber;
    questionText: string;
    mode: SpeakingMode;
    persona: CoachPersona;
    voiceName?: CoachVoiceName;
    durationSec: number;
    history: Array<{ question: string; transcript: string }>;
    audioBase64?: string;
    mimeType?: string;
    typedFallbackText?: string;
    nextQuestionText?: string;
    skipNextTts?: boolean;
  };

  if (!body.audioBase64 && (!body.typedFallbackText || !body.typedFallbackText.trim())) {
    res.status(400).json({ error: 'Запишите голосовой ответ или введите текстовый ответ (в режиме доступности).' });
    return;
  }

  const turnQuota = await enforceDailyAiRequestQuota(user.id);
  if (!turnQuota.ok) {
    sendQuotaError(res, turnQuota);
    return;
  }

  initSseResponse(res);
  const abortCtrl = new AbortController();
  let clientClosed = false;
  req.on('close', () => {
    clientClosed = true;
    abortCtrl.abort();
  });

  const sendEvent = (event: string, data: unknown) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const db = await readUserDb(user);
  const mode: SpeakingMode = body.mode || 'practice';
  const persona: CoachPersona = body.persona || db.userProfile.coachPersona;
  const voiceName: CoachVoiceName = body.voiceName || db.userProfile.coachVoice || 'Kore';

  try {
    const result = await processSpeakingTurnWithAI({
      topicTitle: body.topicTitle || 'IELTS Speaking',
      part: body.part === 2 ? 2 : body.part === 3 ? 3 : 1,
      questionText: body.questionText || '',
      mode,
      persona,
      durationSec: Number(body.durationSec) || 10,
      history: Array.isArray(body.history) ? body.history : [],
      audioBase64: body.audioBase64,
      mimeType: body.mimeType,
      typedFallbackText: body.typedFallbackText,
      feedbackLanguage: db.settings.feedbackLanguage,
      preferFast: true,
      userId: user.id,
    });

    if (clientClosed) return;
    sendEvent('turn_result', result);

    const ttsTargetText =
      result.clarityOk === false
        ? (result.repeatPrompt || 'I did not catch that clearly, could you please repeat?')
        : !body.skipNextTts && body.nextQuestionText
        ? body.nextQuestionText.trim()
        : '';

    if (ttsTargetText) {
      let streamedChunks = 0;
      sendEvent('tts_start', {
        text: ttsTargetText,
        isRepeatPrompt: result.clarityOk === false,
      });
      try {
        const stats = await streamExaminerSpeechPcm({
          text: ttsTargetText.slice(0, 1200),
          voiceName,
          mode,
          persona,
          signal: abortCtrl.signal,
          userId: user.id,
          onPcmChunk: (base64Pcm) => {
            streamedChunks += 1;
            sendEvent('audio_chunk', { data: base64Pcm, format: 'pcm24k' });
          },
        });
        if (stats.chunksSent === 0 && !clientClosed) {
          const wav = await generateExaminerSpeech({
            text: ttsTargetText.slice(0, 1200),
            voiceName,
            mode,
            persona,
            userId: user.id,
          });
          sendEvent('audio_chunk', { data: wav.audioBase64, mimeType: wav.mimeType, format: 'wav' });
        }
      } catch {
        if (streamedChunks === 0 && !clientClosed) {
          try {
            const wav = await generateExaminerSpeech({
              text: ttsTargetText.slice(0, 1200),
              voiceName,
              mode,
              persona,
              userId: user.id,
            });
            sendEvent('audio_chunk', { data: wav.audioBase64, mimeType: wav.mimeType, format: 'wav' });
          } catch {
            sendEvent('audio_unavailable', {});
          }
        }
      }
    }

    sendEvent('done', { ok: true });
    if (!res.writableEnded) res.end();
  } catch (err) {
    const formatted = formatGeminiError(err);
    sendEvent('error', { error: formatted.message });
    if (!res.writableEnded) res.end();
  }
});

app.post('/api/speaking/evaluate', validateBody(speakingEvaluateBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  if (!checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
    return;
  }
  const body = req.body as {
    topicId?: string;
    mockTestId?: string;
    title: string;
    part?: SpeakingPartNumber;
    isFullMock: boolean;
    mode: SpeakingMode;
    persona?: CoachPersona;
    durationSec: number;
    turns: SpeakingTurnRecord[];
    focusEvents?: FocusEventRecord[];
  };

  if (!Array.isArray(body.turns) || body.turns.length === 0) {
    res.status(400).json({ error: 'Нет записанных ответов для оценки.' });
    return;
  }

  const evalQuota = await enforceDailyAiRequestQuota(user.id);
  if (!evalQuota.ok) {
    sendQuotaError(res, evalQuota);
    return;
  }

  const db = await readUserDb(user);
  try {
    const evaluation = await evaluateSpeakingSessionWithAI({
      title: body.title || 'IELTS Speaking Session',
      mode: body.mode || 'practice',
      persona: body.persona || db.userProfile.coachPersona,
      isFullMock: Boolean(body.isFullMock),
      part: body.part,
      turns: body.turns,
      settings: db.settings,
      userId: user.id,
    });

    const saved = await withUserLock(user.id, async () => {
      const latestDb = await readUserDb(user);
      const focusEvents = Array.isArray(body.focusEvents) ? body.focusEvents : [];
      const rawSessionRecord: SpeakingSessionRecord = {
        id: `spk-ses-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        topicId: body.topicId,
        mockTestId: body.mockTestId,
        title: body.title || 'IELTS Speaking Session',
        part: body.part,
        isFullMock: Boolean(body.isFullMock),
        mode: body.mode || 'practice',
        createdAt: new Date().toISOString(),
        durationSec: Math.max(1, Math.round(body.durationSec || 0)),
        turns: body.turns,
        evaluation,
        focusEvents,
        sessionIntegrity: focusEvents.length > 0 ? 'interrupted' : 'standard',
      };
      const persistedSession = await syncNormalizedSpeakingSession(user.id, rawSessionRecord, {
        storeAudio: latestDb.userProfile.storeAudioRecordings,
        retentionDays:
          latestDb.userProfile.audioRetentionDays || AUDIO_STORAGE_CONFIG.retentionDays,
      });
      latestDb.speakingSessions.unshift(persistedSession);
      latestDb.userProfile = awardStudyXp(latestDb.userProfile, body.isFullMock ? 45 : 25);
      const recalc = await autoRecalculateStudyPlanInDb({
        user,
        appDb: latestDb,
        triggerSource: 'auto_speaking',
      });
      return {
        session: persistedSession,
        userProfile: recalc.userProfile,
        studyPlan: recalc.plan,
      };
    });

    res.status(201).json(saved);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/speaking/conversation', requireVip, validateBody(speakingConversationBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  if (!checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
    return;
  }
  const body = req.body as {
    topicTitle: string;
    persona: CoachPersona;
    mistakeStreak?: number;
    history: Array<{ role: 'coach' | 'user'; text: string }>;
    audioBase64?: string;
    mimeType?: string;
    typedText?: string;
  };
  if (!body.audioBase64 && (!body.typedText || !body.typedText.trim())) {
    res.status(400).json({ error: 'Скажите фразу или отправьте текст.' });
    return;
  }
  const convQuota = await enforceDailyAiRequestQuota(user.id);
  if (!convQuota.ok) {
    sendQuotaError(res, convQuota);
    return;
  }
  try {
    const result = await runCoachConversationTurnWithAI({
      topicTitle: body.topicTitle || 'Everyday English & IELTS Topics',
      persona: body.persona || 'classic',
      mistakeStreak: typeof body.mistakeStreak === 'number' ? body.mistakeStreak : 0,
      history: Array.isArray(body.history) ? body.history : [],
      audioBase64: body.audioBase64,
      mimeType: body.mimeType,
      typedText: body.typedText,
      userId: user.id,
    });
    const userProfile = await withUserLock(user.id, async () => {
      const db = await readUserDb(user);
      db.userProfile = awardStudyXp(db.userProfile, 5);
      await writeUserDb(user, db);
      return db.userProfile;
    });
    res.json({ ...result, userProfile });
  } catch (err) {
    const formatted = formatGeminiError(err);
  res.status(formatted.status).json({ error: formatted.message });
  }
});

// Preflight check before opening Live Coach WebSocket so the UI receives structured quota / VIP / active session errors
app.get('/api/speaking/live-coach/preflight', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const quota = await enforceLiveCoachQuota(user.id);
  if (!quota.ok) {
    sendQuotaError(res, quota);
    return;
  }
  if (isUserLiveSessionActive(user.id)) {
    res.status(409).json({
      code: 'SESSION_ALREADY_ACTIVE',
      error: 'У вас уже запущена активная сессия Live Coach. Завершите её перед открытием новой.',
    });
    return;
  }
  res.json({
    ok: true,
    remainingSeconds: quota.remainingSeconds,
    limitMinutes: quota.entitlements.limits.dailyLiveCoachMinutes,
    resetAt: quota.stats.resetAt,
  });
});

app.post('/api/speaking/coach/turn-stream', requireVip, validateBody(speakingCoachTurnStreamBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  if (!checkAiRateLimit(getRateLimitKey(req))) {
    res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
    return;
  }

  const body = req.body as {
    action?: 'start' | 'reply' | 'topic_change';
    topicTitle?: string;
    persona?: CoachPersona;
    voiceName?: CoachVoiceName;
    mistakeStreak?: number;
    history?: Array<{ role: 'coach' | 'user'; text: string }>;
    audioBase64?: string;
    mimeType?: string;
    typedText?: string;
  };

  const action = body.action === 'start' || body.action === 'topic_change' ? body.action : 'reply';
  if (action === 'reply' && !body.audioBase64 && (!body.typedText || !body.typedText.trim())) {
    res.status(400).json({ error: 'Запишите голосовой ответ или введите сообщение.' });
    return;
  }

  const coachQuota = await enforceDailyAiRequestQuota(user.id);
  if (!coachQuota.ok) {
    sendQuotaError(res, coachQuota);
    return;
  }

  initSseResponse(res);
  const abortCtrl = new AbortController();
  let clientClosed = false;
  req.on('close', () => {
    clientClosed = true;
    abortCtrl.abort();
  });

  const sendEvent = (event: string, data: unknown) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const topicTitle = body.topicTitle?.trim() || 'Everyday Routines & Work-Life Balance';
  const persona: CoachPersona =
    body.persona === 'strict' || body.persona === 'supportive' ? body.persona : 'classic';
  const voiceName: CoachVoiceName =
    body.voiceName === 'Puck' ||
    body.voiceName === 'Charon' ||
    body.voiceName === 'Fenrir' ||
    body.voiceName === 'Zephyr'
      ? body.voiceName
      : 'Kore';

  try {
    sendEvent('status', { phase: 'thinking' });

    let userTranscript = '';
    let coachReply = '';
    let hasMistake = false;
    let emotionHint: 'encouraging' | 'teasing' | 'angry_fire' | 'calming_down' = 'encouraging';
    let gentleFix: { original: string; better: string; reasonRu: string } | undefined;
    let modelUsed: string | undefined;
    let promptVersion: string | undefined;
    let nextStreak = Math.max(0, Number(body.mistakeStreak) || 0);
    let updatedProfile: UserProfile | undefined;

    if (action === 'start' || action === 'topic_change') {
      const opening = await generateCoachOpeningWithAI({
        topicTitle,
        persona,
        isTopicChange: action === 'topic_change',
        userId: user.id,
      });
      coachReply = opening.coachReply;
      modelUsed = opening.model_used;
      promptVersion = opening.prompt_version;
      nextStreak = 0;
    } else {
      const turnRes = await runCoachConversationTurnWithAI({
        topicTitle,
        persona,
        mistakeStreak: nextStreak,
        history: Array.isArray(body.history) ? body.history : [],
        audioBase64: body.audioBase64,
        mimeType: body.mimeType,
        typedText: body.typedText,
        userId: user.id,
      });
      userTranscript = turnRes.userTranscript;
      coachReply = turnRes.coachReply;
      hasMistake = turnRes.hasMistake;
      emotionHint = turnRes.emotionHint;
      gentleFix = turnRes.gentleFix;
      modelUsed = turnRes.model_used;
      promptVersion = turnRes.prompt_version;

      if (userTranscript.trim().length > 0) {
        nextStreak = hasMistake ? nextStreak + 1 : 0;
        updatedProfile = await withUserLock(user.id, async () => {
          const db = await readUserDb(user);
          db.userProfile = awardStudyXp(db.userProfile, 5);
          await writeUserDb(user, db);
          return db.userProfile;
        }).catch(() => undefined);
      }
    }

    if (clientClosed) return;

    sendEvent('reply', {
      userTranscript,
      coachReply,
      hasMistake,
      emotionHint,
      mistakeStreak: nextStreak,
      gentleFix,
      userProfile: updatedProfile,
      model_used: modelUsed,
      prompt_version: promptVersion,
    });

    let streamedChunks = 0;
    try {
      const streamStats = await streamExaminerSpeechPcm({
        text: coachReply.slice(0, 1000),
        voiceName,
        mode: 'coaching',
        persona,
        signal: abortCtrl.signal,
        userId: user.id,
        onPcmChunk: (base64Pcm) => {
          streamedChunks += 1;
          sendEvent('audio_chunk', { data: base64Pcm, format: 'pcm24k' });
        },
      });
      if (streamStats.chunksSent === 0 && !clientClosed) {
        const wav = await generateExaminerSpeech({
          text: coachReply.slice(0, 1000),
          voiceName,
          mode: 'coaching',
          persona,
          userId: user.id,
        });
        sendEvent('audio_chunk', { data: wav.audioBase64, mimeType: wav.mimeType, format: 'wav' });
        streamedChunks += 1;
      }
    } catch {
      if (streamedChunks === 0 && !clientClosed) {
        try {
          const wav = await generateExaminerSpeech({
            text: coachReply.slice(0, 1000),
            voiceName,
            mode: 'coaching',
            persona,
            userId: user.id,
          });
          sendEvent('audio_chunk', { data: wav.audioBase64, mimeType: wav.mimeType, format: 'wav' });
        } catch {
          sendEvent('audio_unavailable', {});
        }
      }
    }

    sendEvent('done', { ok: true });
    if (!res.writableEnded) res.end();
  } catch (err) {
    const formatted = formatGeminiError(err);
    sendEvent('error', { error: formatted.message });
    if (!res.writableEnded) res.end();
  }
});

// Authenticated Speaking audio playback from Cloud Storage / object store
app.get('/api/speaking/audio/:sessionId/:turnId', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const { sessionId, turnId } = req.params;
  const storagePath = await getAudioPathForUserTurn({
    userId: user.id,
    sessionExternalId: sessionId,
    turnId,
  });
  if (!storagePath) {
    res.status(404).json({ error: 'Аудиозапись не найдена или истёк срок хранения.' });
    return;
  }
  const obj = await readSpeakingAudioObject(storagePath);
  if (!obj) {
    res.status(404).json({ error: 'Файл аудиозаписи отсутствует в хранилище.' });
    return;
  }
  res.setHeader('Content-Type', obj.contentType);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('Content-Length', String(obj.buffer.length));
  res.send(obj.buffer);
});

// Privacy: Delete stored Speaking audio recordings from Cloud Storage and normalized DB
app.delete('/api/speaking/audio', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const speakingSessions = await withUserLock(user.id, async () => {
    await deleteAllSpeakingAudioForUser(user.id);
    return loadNormalizedSpeakingSessions(user.id);
  });
  res.json({ ok: true, speakingSessions });
});

// Profile, Coach, Accessibility & Study Plan Settings
app.put('/api/profile', validateBody(putProfileBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const body = req.body as Partial<UserProfile> & { photoUrl?: string | null };

  const updatedProfile = await withUserLock(user.id, async () => {
    const db = await readUserDb(user);
    const nextCurrentBand =
      typeof body.currentBand === 'number' && Number.isFinite(body.currentBand)
        ? Math.round(Math.max(4.0, Math.min(9.0, body.currentBand)) * 2) / 2
        : db.userProfile.currentBand;
    const nextTargetBand =
      typeof body.targetBand === 'number' && Number.isFinite(body.targetBand)
        ? Math.round(Math.max(4.5, Math.min(9.0, body.targetBand)) * 2) / 2
        : db.userProfile.targetBand;
    const nextTaper =
      body.taperDaysBeforeExam === 2 || body.taperDaysBeforeExam === 3
        ? body.taperDaysBeforeExam
        : db.userProfile.taperDaysBeforeExam ?? 2;
    const nextPriorityCriteria = Array.isArray(body.priorityCriteria)
      ? body.priorityCriteria.filter((c): c is string => typeof c === 'string' && c.trim().length > 0).slice(0, 8)
      : db.userProfile.priorityCriteria;

    const nextLeaderboardUsername =
      typeof body.leaderboardUsername === 'string'
        ? body.leaderboardUsername.trim().replace(/\s+/g, ' ').slice(0, 24)
        : db.userProfile.leaderboardUsername;
    const nextShowUsernameOnLeaderboard =
      typeof body.showUsernameOnLeaderboard === 'boolean'
        ? body.showUsernameOnLeaderboard
        : db.userProfile.showUsernameOnLeaderboard;

    const mergedAchievementMap = new Map<AchievementId, UnlockedAchievement>();
    for (const existing of db.userProfile.unlockedAchievements ?? []) {
      if (existing && VALID_ACHIEVEMENT_IDS.has(existing.id)) {
        mergedAchievementMap.set(existing.id, existing);
      }
    }
    if (Array.isArray(body.unlockedAchievements)) {
      for (const incoming of body.unlockedAchievements) {
        if (
          incoming &&
          VALID_ACHIEVEMENT_IDS.has(incoming.id) &&
          typeof incoming.unlockedAt === 'string' &&
          !mergedAchievementMap.has(incoming.id)
        ) {
          mergedAchievementMap.set(incoming.id, {
            id: incoming.id,
            unlockedAt: incoming.unlockedAt,
          });
        }
      }
    }

    // Strict allowlist assignment: xp, streakDays, lastActiveDate, activityDates, and email stay server-controlled.
    db.userProfile = {
      ...db.userProfile,
      name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : db.userProfile.name,
      email: user.email,
      photoUrl:
        body.photoUrl === null
          ? undefined
          : typeof body.photoUrl === 'string'
          ? body.photoUrl.trim() || undefined
          : db.userProfile.photoUrl,
      onboardingCompleted:
        typeof body.onboardingCompleted === 'boolean'
          ? body.onboardingCompleted
          : db.userProfile.onboardingCompleted,
      format:
        body.format === 'general' || body.format === 'academic'
          ? body.format
          : db.userProfile.format,
      currentBand: nextCurrentBand,
      skillBands: body.skillBands ?? db.userProfile.skillBands,
      targetSkillMinimums: body.targetSkillMinimums ?? db.userProfile.targetSkillMinimums,
      targetBand: nextTargetBand,
      examDate: typeof body.examDate === 'string' ? body.examDate : db.userProfile.examDate,
      taperDaysBeforeExam: nextTaper,
      priorityCriteria: nextPriorityCriteria,
      coachPersona:
        body.coachPersona === 'classic' || body.coachPersona === 'strict' || body.coachPersona === 'supportive'
          ? body.coachPersona
          : db.userProfile.coachPersona,
      coachVoice:
        body.coachVoice === 'Kore' ||
        body.coachVoice === 'Puck' ||
        body.coachVoice === 'Charon' ||
        body.coachVoice === 'Fenrir' ||
        body.coachVoice === 'Zephyr'
          ? body.coachVoice
          : db.userProfile.coachVoice,
      coachSpeed:
        typeof body.coachSpeed === 'number'
          ? Math.max(0.75, Math.min(1.25, body.coachSpeed))
          : db.userProfile.coachSpeed,
      storeAudioRecordings:
        typeof body.storeAudioRecordings === 'boolean'
          ? body.storeAudioRecordings
          : db.userProfile.storeAudioRecordings,
      audioRetentionDays:
        typeof body.audioRetentionDays === 'number'
          ? body.audioRetentionDays
          : db.userProfile.audioRetentionDays,
      dailyGoalMinutes:
        typeof body.dailyGoalMinutes === 'number'
          ? Math.max(5, Math.min(240, body.dailyGoalMinutes))
          : db.userProfile.dailyGoalMinutes,
      restDays: Array.isArray(body.restDays) ? body.restDays : db.userProfile.restDays,
      completedDailyTaskIds: Array.isArray(body.completedDailyTaskIds)
        ? body.completedDailyTaskIds
        : db.userProfile.completedDailyTaskIds,
      fontSize:
        body.fontSize === 'large' || body.fontSize === 'normal'
          ? body.fontSize
          : db.userProfile.fontSize,
      highContrast:
        typeof body.highContrast === 'boolean' ? body.highContrast : db.userProfile.highContrast,
      reducedMotion:
        typeof body.reducedMotion === 'boolean' ? body.reducedMotion : db.userProfile.reducedMotion,
      showHeroBanner:
        typeof body.showHeroBanner === 'boolean' ? body.showHeroBanner : db.userProfile.showHeroBanner,
      leaderboardUsername: nextLeaderboardUsername,
      showUsernameOnLeaderboard: nextShowUsernameOnLeaderboard,
      unlockedAchievements: Array.from(mergedAchievementMap.values()),
    };

    if (typeof body.onboardingCompleted === 'boolean') {
      await setUserOnboardingCompleted(user.id, body.onboardingCompleted);
    }
    await writeUserDb(user, db);
    return db.userProfile;
  });

  res.json(updatedProfile);
});

// Global Streak Leaderboard
app.get('/api/leaderboard', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const db = await readUserDb(user);
  const streakHint =
    typeof req.query.streak === 'string' && Number.isFinite(Number(req.query.streak))
      ? Math.max(0, Math.floor(Number(req.query.streak)))
      : undefined;
  const xpHint =
    typeof req.query.xp === 'string' && Number.isFinite(Number(req.query.xp))
      ? Math.max(0, Math.floor(Number(req.query.xp)))
      : undefined;
  const ranked = await buildGlobalLeaderboardFromDb(user, db, streakHint, xpHint);
  res.json(ranked);
});

// Export and Delete user data (normalized SQL + account deletion)
app.get('/api/user-data/export', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const exportPayload = await exportFullUserDataJson(user.id);
  res.setHeader('Content-Disposition', 'attachment; filename="ielts-lab-export.json"');
  res.json(exportPayload);
});

app.delete('/api/user-data', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const db = await withUserLock(user.id, async () => {
    const current = await readUserDb(user);
    await clearUserProgressNormalized(user.id);
    current.tasks = current.tasks.filter((t) => !t.isCustom);
    current.speakingTopics = current.speakingTopics.filter((t) => !t.isCustom);
    current.submissions = [];
    current.speakingSessions = [];
    current.errorJournal = [];
    current.exercises = [];
    current.flashcards = [];
    current.complaints = [];
    current.dailyTip = null;
    current.drafts = {};
    current.userProfile = {
      ...structuredClone(DEFAULT_USER_PROFILE),
      name: user.displayName || DEFAULT_USER_PROFILE.name,
      email: user.email,
      onboardingCompleted: false,
      fontSize: current.userProfile.fontSize,
      highContrast: current.userProfile.highContrast,
      reducedMotion: current.userProfile.reducedMotion,
    };
    await setUserOnboardingCompleted(user.id, false);
    await writeUserDb(user, current);
    return readUserDb({ ...user, onboardingCompleted: false, xp: 0, streakDays: 0, lastActiveDate: null });
  });
  res.json(db);
});

app.delete('/api/account', validateBody(deleteAccountBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  try {
    const dbOutcome = await withUserLock(user.id, () => purgeAllUserDatabaseData(user.id));

    let firebaseAuthDeleted = false;
    let requiresClientAuthDelete = false;
    if (canUseIdentityToolkitAdminApi()) {
      try {
        await adminAuth.deleteUser(user.uid);
        firebaseAuthDeleted = true;
      } catch (authErr) {
        if (isIdentityToolkitBlockedError(authErr)) {
          markIdentityToolkitBlocked();
          requiresClientAuthDelete = true;
        } else {
          const code =
            authErr && typeof authErr === 'object' && 'code' in authErr
              ? String((authErr as { code?: unknown }).code)
              : '';
          if (code === 'auth/user-not-found') {
            firebaseAuthDeleted = true;
          } else {
            requiresClientAuthDelete = true;
          }
        }
      }
    } else {
      requiresClientAuthDelete = true;
    }

    res.json({
      ok: true,
      deletedAudioObjects: dbOutcome.deletedAudioObjects,
      remainingRowsTotal: dbOutcome.remainingRowsTotal,
      firebaseAuthDeleted,
      requiresClientAuthDelete,
    });
  } catch (err) {
    console.error('[account/delete] failed:', err);
    res.status(500).json({ error: 'Не удалось удалить аккаунт и данные пользователя.' });
  }
});

// ================= TOEFL VOCABULARY GAME WORLD ROUTES (PER-USER POSTGRES) =================

app.get('/api/toefl/bootstrap', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const vocab = await readGlobalToeflVocabDb();
  const regions = readToeflRegions(vocab);
  const progressDb = await readUserToeflDb(user.id);
  const analytics = buildAnalyticsSummary(vocab, progressDb.player);
  const activeSession =
    Object.values(progressDb.sessions)
      .filter((s) => !s.completed)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] ?? null;

  res.json({
    totalWords: vocab.length,
    regions,
    player: progressDb.player,
    analytics,
    achievementsCatalog: ACHIEVEMENTS_CATALOG,
    themesCatalog: THEMES_CATALOG,
    activeSession,
  });
});

app.get('/api/toefl/words', async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const vocab = await readGlobalToeflVocabDb();
  const progressDb = await readUserToeflDb(user.id);
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const region =
    typeof req.query.region === 'string' && req.query.region !== 'all'
      ? Number(req.query.region)
      : null;
  const stateFilter = typeof req.query.state === 'string' ? req.query.state.trim() : 'all';
  const difficultyFilter =
    typeof req.query.difficulty === 'string' && req.query.difficulty !== 'all'
      ? Number(req.query.difficulty)
      : null;
  const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 60));
  const offset = Math.max(0, Number(req.query.offset) || 0);

  const filtered = vocab.filter((w) => {
    if (region && w.regionIndex !== region) return false;
    if (difficultyFilter && w.difficulty !== difficultyFilter) return false;
    const progState = progressDb.player.wordProgress[w.id]?.state ?? 'new';
    if (stateFilter !== 'all' && progState !== stateFilter) return false;
    if (q) {
      const hay = `${w.word} ${w.tajikTranslation} ${w.russianTranslation} ${w.definition} ${w.topic}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const slice = filtered.slice(offset, offset + limit).map((w) => ({
    ...w,
    progress: progressDb.player.wordProgress[w.id] ?? null,
  }));

  res.json({ total: filtered.length, offset, limit, items: slice });
});

app.post('/api/toefl/sessions/start', validateBody(toeflSessionStartBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const body = req.body as {
    gameId?: ToeflGameId;
    mode?: string;
    regionIndex?: number;
    levelIndex?: number;
  };
  if (!body?.gameId) {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }

  const vocab = await readGlobalToeflVocabDb();
  const started = await withUserLock(user.id, async () => {
    const progressDb = await readUserToeflDb(user.id);
    const out = startGameSession({
      db: progressDb,
      vocab,
      gameId: body.gameId!,
      mode: body.mode,
      regionIndex: body.regionIndex,
      levelIndex: body.levelIndex,
    });
    await writeUserToeflDb(user.id, progressDb);
    return out;
  });
  res.json(started);
});

app.post('/api/toefl/sessions/answer', validateBody(toeflSessionAnswerBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const payload = req.body as ToeflAnswerPayload;
  if (
    !payload?.wordId ||
    !payload?.dimension ||
    !ALL_DIMENSIONS.includes(payload.dimension) ||
    typeof payload.correct !== 'boolean'
  ) {
    res.status(400).json({ error: 'wordId, valid dimension, and correct are required' });
    return;
  }
  try {
    const vocab = await readGlobalToeflVocabDb();
    const out = await withUserLock(user.id, async () => {
      const progressDb = await readUserToeflDb(user.id);
      const result = recordSessionAnswer({ db: progressDb, vocab, payload });
      await writeUserToeflDb(user.id, progressDb);
      return {
        ...result,
        analytics: buildAnalyticsSummary(vocab, progressDb.player),
      };
    });
    res.json(out);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Word not found' });
  }
});

app.post('/api/toefl/sessions/complete', validateBody(toeflSessionCompleteBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const payload = req.body as ToeflCompleteSessionPayload;
  if (!payload?.sessionId || !payload?.gameId) {
    res.status(400).json({ error: 'sessionId and gameId are required' });
    return;
  }
  const vocab = await readGlobalToeflVocabDb();
  const out = await withUserLock(user.id, async () => {
    const progressDb = await readUserToeflDb(user.id);
    const result = completeGameSession({ db: progressDb, vocab, payload });
    await writeUserToeflDb(user.id, progressDb);
    return {
      ...result,
      analytics: buildAnalyticsSummary(vocab, progressDb.player),
    };
  });
  res.json(out);
});

app.post('/api/toefl/sentence-evaluate', validateBody(toeflSentenceEvaluateBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const body = req.body as {
    wordId?: string;
    sentence?: string;
    preferExternalAi?: boolean;
  };
  if (!body?.wordId || typeof body.sentence !== 'string') {
    res.status(400).json({ error: 'wordId and sentence are required' });
    return;
  }
  const vocab = await readGlobalToeflVocabDb();
  const word = vocab.find((w) => w.id === body.wordId);
  if (!word) {
    res.status(404).json({ error: 'Target word not found' });
    return;
  }

  const allowAi = Boolean(body.preferExternalAi) && checkAiRateLimit(getRateLimitKey(req));
  if (allowAi) {
    const toeflQuota = await enforceDailyAiRequestQuota(user.id);
    if (!toeflQuota.ok) {
      sendQuotaError(res, toeflQuota);
      return;
    }
  }
  const evaluation = await evaluateSentenceArchitect({
    word,
    sentence: body.sentence,
    preferExternalAi: allowAi,
    userId: user.id,
  });

  const out = await withUserLock(user.id, async () => {
    const progressDb = await readUserToeflDb(user.id);
    const sm2 = applySm2Update({
      player: progressDb.player,
      word,
      dimension: 'production',
      correct: evaluation.isValid,
      responseMs: 6000,
    });
    if (evaluation.isValid) {
      progressDb.player.sentencesBuiltCount += 1;
      incrementMissions(progressDb.player, 'sentences_built', 1);
    }
    const newlyUnlocked = checkAndUnlockAchievements(progressDb.player, vocab.length);
    await writeUserToeflDb(user.id, progressDb);
    return {
      evaluation,
      xpAwarded: sm2.xpAwarded,
      coinsAwarded: sm2.coinsAwarded,
      newlyUnlockedAchievements: newlyUnlocked,
      player: progressDb.player,
      analytics: buildAnalyticsSummary(vocab, progressDb.player),
    };
  });

  res.json(out);
});

app.post('/api/toefl/preferences', validateBody(toeflPreferencesBodySchema), async (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const body = req.body as {
    soundMuted?: boolean;
    activeTheme?: ToeflThemeId;
    purchaseTheme?: ToeflThemeId;
  };
  try {
    const player = await withUserLock(user.id, async () => {
      const progressDb = await readUserToeflDb(user.id);
      if (typeof body.soundMuted === 'boolean') {
        progressDb.player.soundMuted = body.soundMuted;
      }
      if (body.purchaseTheme) {
        const theme = THEMES_CATALOG.find((t) => t.id === body.purchaseTheme);
        if (!theme) throw new Error('Unknown theme');
        if (!progressDb.player.unlockedThemes.includes(theme.id)) {
          if (progressDb.player.coins < theme.costCoins) {
            throw new Error('Insufficient coins to unlock theme');
          }
          progressDb.player.coins -= theme.costCoins;
          progressDb.player.unlockedThemes.push(theme.id);
        }
        progressDb.player.activeTheme = theme.id;
      }
      if (body.activeTheme && progressDb.player.unlockedThemes.includes(body.activeTheme)) {
        progressDb.player.activeTheme = body.activeTheme;
      }
      await writeUserToeflDb(user.id, progressDb);
      return progressDb.player;
    });
    res.json({ player });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid preference update' });
  }
});

app.post('/api/toefl/admin/import', requireAdmin, validateBody(toeflAdminImportBodySchema), async (req: AuthRequest, res) => {
  const body = req.body as {
    format?: 'json' | 'csv' | 'xlsx';
    content?: string;
    replaceCatalog?: boolean;
  };
  if (!body?.format || typeof body.content !== 'string') {
    res.status(400).json({
      ok: false,
      importedCount: 0,
      errors: [{ row: 0, field: 'request', message: 'format and content are required.' }],
    });
    return;
  }

  const { report, records } = await validateAndParseImport({
    format: body.format,
    content: body.content,
  });
  if (!report.ok || !records) {
    res.status(422).json(report);
    return;
  }

  if (body.replaceCatalog !== false) {
    await writeGlobalToeflVocabDb(records);
  }
  res.json(report);
});

app.get('/api/toefl/admin/export', requireAdmin, async (req: AuthRequest, res) => {
  const format = typeof req.query.format === 'string' ? req.query.format : 'json';
  const vocab = await readGlobalToeflVocabDb();

  if (format === 'csv') {
    const csv = exportVocabToCsv(vocab);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="toefl-1800-vocabulary.csv"');
    res.send(csv);
    return;
  }

  if (format === 'xlsx') {
    const base64 = await exportVocabToXlsxBase64(vocab);
    const buf = Buffer.from(base64, 'base64');
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="toefl-1800-vocabulary.xlsx"');
    res.send(buf);
    return;
  }

  res.setHeader('Content-Disposition', 'attachment; filename="toefl-1800-vocabulary.json"');
  res.json(vocab);
});

async function startServer() {
  // Structured JSON 404 for unknown /api/* paths before Vite/SPA HTML fallback
  app.use('/api', apiNotFoundHandler);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Global Express error handler without leaking internal stack traces
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof CorsForbiddenError) {
      res.status(403).json({ error: 'Доступ с данного источника запрещён политикой CORS.' });
      return;
    }
    const typedErr = err as { type?: string; status?: number };
    if (typedErr?.type === 'entity.too.large' || typedErr?.status === 413) {
      res.status(413).json({ error: 'Слишком большой размер запроса.' });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Некорректный JSON в теле запроса.' });
      return;
    }
    console.error('[express] Unhandled server error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Внутренняя ошибка сервера. Попробуйте позже.' });
    }
  });

  const httpServer = http.createServer(app);
  httpServer.requestTimeout = 180_000;
  httpServer.keepAliveTimeout = 65_000;
  const wss = attachLiveCoachWebSocket(httpServer);

  // Periodic TTL cleanup for expired Speaking audio objects in Cloud Storage / object store
  void purgeExpiredSpeakingAudioObjects()
    .then((count) => {
      if (count > 0) console.log(`[audio-ttl] Purged ${count} expired Speaking audio objects on startup.`);
    })
    .catch((err) => console.warn('[audio-ttl] Startup purge skipped:', err instanceof Error ? err.message : String(err)));

  const audioTtlTimer = setInterval(() => {
    void purgeExpiredSpeakingAudioObjects().catch(() => {});
  }, 6 * 3600 * 1000);
  audioTtlTimer.unref();

  const shutdown = (signal: string) => {
    console.log(`[server] Received ${signal}, shutting down gracefully...`);
    clearInterval(audioTtlTimer);
    wss.close(() => {
      httpServer.close(() => {
        void createPool()
          .end()
          .catch(() => {})
          .finally(() => {
            process.exit(0);
          });
      });
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`IELTS Writing Lab server listening on http://localhost:${PORT}`);
  });
}

startServer();
