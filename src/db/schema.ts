import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    emailVerified: boolean('email_verified').notNull().default(false),
    authProvider: text('auth_provider'),
    displayName: text('display_name'),
    photoUrl: text('photo_url'),
    onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
    role: text('role').notNull().default('user'),
    countryCode: text('country_code').notNull().default('TJ'),
    currencyCode: text('currency_code').notNull().default('TJS'),
    xp: integer('xp').notNull().default(0),
    streakDays: integer('streak_days').notNull().default(0),
    lastActiveDate: text('last_active_date'),
    targetBand: real('target_band').notNull().default(7.5),
    studyFormat: text('study_format').notNull().default('academic'),
    leaderboardUsername: text('leaderboard_username'),
    showUsernameOnLeaderboard: boolean('show_username_on_leaderboard').notNull().default(false),
    subscriptionTier: text('subscription_tier').notNull().default('free'),
    subscriptionStatus: text('subscription_status').notNull().default('inactive'),
    subscriptionPeriod: text('subscription_period'),
    subscriptionDurationDays: integer('subscription_duration_days'),
    subscriptionStartedAt: timestamp('subscription_started_at'),
    subscriptionExpiresAt: timestamp('subscription_expires_at'),
    giftedByEmail: text('gifted_by_email'),
    giftNote: text('gift_note'),
    trialCheckUsed: boolean('trial_check_used').notNull().default(false),
    trialCheckUsedAt: timestamp('trial_check_used_at'),
    trialCheckResultJson: jsonb('trial_check_result_json').$type<Record<string, unknown> | null>(),
    uiLanguage: text('ui_language').notNull().default('ru'),
    timezone: text('timezone').notNull().default('Asia/Dushanbe'),
    telegramChatId: text('telegram_chat_id'),
    telegramUsername: text('telegram_username'),
    telegramEnabled: boolean('telegram_enabled').notNull().default(false),
    telegramReminderHour: integer('telegram_reminder_hour').notNull().default(19),
    telegramLinkCode: text('telegram_link_code'),
    telegramLinkExpiresAt: timestamp('telegram_link_expires_at'),
    telegramLastDailySentDate: text('telegram_last_daily_sent_date'),
    telegramLastStreakWarnDate: text('telegram_last_streak_warn_date'),
    telegramLastWeeklySentWeek: text('telegram_last_weekly_sent_week'),
    weeklyEmailOptIn: boolean('weekly_email_opt_in').notNull().default(false),
    weeklyEmailLastSentWeek: text('weekly_email_last_sent_week'),
    emailUnsubscribeToken: text('email_unsubscribe_token'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('users_email_idx').on(table.email),
    index('users_role_idx').on(table.role),
    index('users_leaderboard_idx').on(table.streakDays, table.xp),
    index('users_telegram_chat_idx').on(table.telegramChatId),
  ]
);

export const staffAssignments = pgTable('staff_assignments', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  role: text('role').notNull().default('manager'),
  assignedByEmail: text('assigned_by_email').notNull(),
  note: text('note'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    plan: text('plan').notNull(), // 'sprint' | 'standard' | 'pro' | 'staff'
    period: text('period').notNull().default('month'), // 'days' | 'week' | 'month' | 'year' | 'unlimited'
    durationDays: integer('duration_days').notNull().default(30),
    status: text('status').notNull().default('active'), // 'active' | 'expired' | 'revoked'
    startsAt: timestamp('starts_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at'),
    source: text('source').notNull().default('payment'), // 'payment' | 'gift' | 'promo' | 'staff'
    externalPaymentId: text('external_payment_id').unique(),
    countryCode: text('country_code'),
    currencyCode: text('currency_code'),
    amountLocal: real('amount_local').notNull().default(0),
    amountUsd: real('amount_usd').notNull().default(0),
    grantedByEmail: text('granted_by_email'),
    note: text('note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('subscriptions_user_status_expires_idx').on(
      table.userId,
      table.status,
      table.expiresAt
    ),
  ]
);

export const paymentCheckouts = pgTable(
  'payment_checkouts',
  {
    id: serial('id').primaryKey(),
    externalPaymentId: text('external_payment_id').notNull().unique(),
    provider: text('provider').notNull().default('stub'),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    plan: text('plan').notNull(),
    period: text('period').notNull(),
    durationDays: integer('duration_days').notNull(),
    paymentMethodId: text('payment_method_id').notNull(),
    countryCode: text('country_code').notNull(),
    currencyCode: text('currency_code').notNull(),
    amountLocal: real('amount_local').notNull(),
    amountUsd: real('amount_usd').notNull(),
    status: text('status').notNull().default('pending'), // 'pending' | 'paid' | 'failed' | 'refunded' | 'expired'
    checkoutUrl: text('checkout_url'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('payment_checkouts_user_created_idx').on(table.userId, table.createdAt),
  ]
);

export const subscriptionsLog = pgTable('subscriptions_log', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tier: text('tier').notNull(),
  period: text('period').notNull(),
  durationDays: integer('duration_days').notNull(),
  countryCode: text('country_code').notNull(),
  currencyCode: text('currency_code').notNull(),
  amountLocal: real('amount_local').notNull().default(0),
  amountUsd: real('amount_usd').notNull().default(0),
  source: text('source').notNull().default('payment'),
  grantedByEmail: text('granted_by_email'),
  note: text('note'),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userDiagnostics = pgTable('user_diagnostics', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  format: text('format').notNull().default('academic'),
  purpose: text('purpose').notNull().default('university'),
  examDate: text('exam_date').notNull(),
  dailyGoalMinutes: integer('daily_goal_minutes').notNull().default(60),
  preferredTimeOfDay: text('preferred_time_of_day').notNull().default('evening'),
  taperDaysBeforeExam: integer('taper_days_before_exam').notNull().default(2),
  restDays: jsonb('rest_days').$type<string[]>().notNull().default(['Sunday']),
  currentOverallBand: real('current_overall_band').notNull().default(6.0),
  skillBands: jsonb('skill_bands')
    .$type<{ listening: number; reading: number; writing: number; speaking: number }>()
    .notNull(),
  targetBand: real('target_band').notNull().default(7.5),
  targetSkillMinimums: jsonb('target_skill_minimums')
    .$type<{ listening: number; reading: number; writing: number; speaking: number }>()
    .notNull(),
  levelSource: text('level_source').notNull().default('self_estimate'),
  weaknesses: jsonb('weaknesses').$type<string[]>().notNull().default([]),
  miniDiagnosticAnswers: jsonb('mini_diagnostic_answers')
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  aiAnalysis: jsonb('ai_analysis').$type<Record<string, unknown> | null>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const studyPlans = pgTable('study_plans', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  planConfig: jsonb('plan_config').$type<Record<string, unknown>>().notNull(),
  completedTasks: jsonb('completed_tasks').$type<Record<string, boolean>>().notNull().default({}),
  dayNotes: jsonb('day_notes').$type<Record<string, string>>().notNull().default({}),
  aiGeneratedAt: timestamp('ai_generated_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userWorkspaces = pgTable('user_workspaces', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  workspaceJson: jsonb('workspace_json').$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const toeflUserProgress = pgTable('toefl_user_progress', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  progressJson: jsonb('progress_json').$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const globalCatalog = pgTable('global_catalog', {
  id: serial('id').primaryKey(),
  catalogKey: text('catalog_key').notNull().unique(),
  payloadJson: jsonb('payload_json').$type<unknown>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const promoCodes = pgTable('promo_codes', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  tier: text('tier').notNull().default('pro'),
  period: text('period').notNull().default('month'),
  durationDays: integer('duration_days').notNull().default(30),
  maxUses: integer('max_uses'),
  usedCount: integer('used_count').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  note: text('note'),
  createdByEmail: text('created_by_email').notNull(),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const promoRedemptions = pgTable(
  'promo_redemptions',
  {
    id: serial('id').primaryKey(),
    promoCodeId: integer('promo_code_id')
      .references(() => promoCodes.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    userEmail: text('user_email').notNull(),
    redeemedAt: timestamp('redeemed_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('promo_redemptions_code_user_idx').on(table.promoCodeId, table.userId),
  ]
);

export const aiUsage = pgTable(
  'ai_usage',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    feature: text('feature').notNull(),
    model: text('model').notNull(),
    promptVersion: text('prompt_version'),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    audioSeconds: real('audio_seconds').notNull().default(0),
    costEstimate: real('cost_estimate').notNull().default(0),
    latencyMs: integer('latency_ms').notNull().default(0),
    status: text('status').notNull().default('success'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('ai_usage_user_created_idx').on(table.userId, table.createdAt),
    index('ai_usage_user_feature_created_idx').on(table.userId, table.feature, table.createdAt),
  ]
);

export const essays = pgTable(
  'essays',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    submissionId: text('submission_id'),
    draftKey: text('draft_key'),
    taskId: text('task_id'),
    taskTitle: text('task_title'),
    taskNumber: integer('task_number').notNull().default(2),
    version: integer('version').notNull().default(1),
    taskType: text('task_type').notNull().default('Essay'),
    promptText: text('prompt_text').notNull().default(''),
    text: text('text').notNull().default(''),
    wordCount: integer('word_count').notNull().default(0),
    status: text('status').notNull().default('draft'), // 'draft' | 'submitted'
    format: text('format').notNull().default('academic'),
    mode: text('mode').notNull().default('practice'),
    engineMode: text('engine_mode'),
    isMock: boolean('is_mock').notNull().default(false),
    mockTestId: text('mock_test_id'),
    mockTestTitle: text('mock_test_title'),
    timeSpentSec: integer('time_spent_sec').notNull().default(0),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('essays_user_created_idx').on(table.userId, table.createdAt),
    index('essays_user_status_updated_idx').on(table.userId, table.status, table.updatedAt),
    index('essays_user_submission_idx').on(table.userId, table.submissionId),
    uniqueIndex('essays_user_draft_key_idx').on(table.userId, table.draftKey),
    uniqueIndex('essays_sub_task_ver_idx').on(
      table.userId,
      table.submissionId,
      table.taskNumber,
      table.version
    ),
  ]
);

export const essayScores = pgTable(
  'essay_scores',
  {
    id: serial('id').primaryKey(),
    essayId: integer('essay_id')
      .references(() => essays.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('primary'), // 'primary' | 'secondary'
    engine: text('engine').notNull().default('external_ai'),
    overall: real('overall').notNull().default(5.0),
    trTa: real('tr_ta').notNull().default(5.0),
    cc: real('cc').notNull().default(5.0),
    lr: real('lr').notNull().default(5.0),
    gra: real('gra').notNull().default(5.0),
    bandLow: real('band_low').notNull().default(4.5),
    bandHigh: real('band_high').notNull().default(5.5),
    modelUsed: text('model_used'),
    promptVersion: text('prompt_version'),
    feedbackJson: jsonb('feedback_json').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('essay_scores_user_created_idx').on(table.userId, table.createdAt),
    index('essay_scores_essay_idx').on(table.essayId),
    uniqueIndex('essay_scores_essay_role_idx').on(table.essayId, table.role),
  ]
);

export const speakingSessions = pgTable(
  'speaking_sessions',
  {
    id: serial('id').primaryKey(),
    externalId: text('external_id').notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    topicId: text('topic_id'),
    mockTestId: text('mock_test_id'),
    title: text('title').notNull().default('IELTS Speaking Session'),
    part: integer('part'),
    isFullMock: boolean('is_full_mock').notNull().default(false),
    mode: text('mode').notNull().default('practice'),
    question: text('question').notNull().default(''),
    transcript: text('transcript').notNull().default(''),
    audioPath: text('audio_path'),
    audioExpiresAt: timestamp('audio_expires_at'),
    durationSec: integer('duration_sec').notNull().default(0),
    metricsJson: jsonb('metrics_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('speaking_sessions_user_created_idx').on(table.userId, table.createdAt),
    index('speaking_sessions_audio_expires_idx').on(table.audioExpiresAt),
    uniqueIndex('speaking_sessions_user_ext_idx').on(table.userId, table.externalId),
  ]
);

export const speakingScores = pgTable(
  'speaking_scores',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .references(() => speakingSessions.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    overall: real('overall').notNull().default(5.0),
    fc: real('fc').notNull().default(5.0),
    lr: real('lr').notNull().default(5.0),
    gra: real('gra').notNull().default(5.0),
    p: real('p').notNull().default(5.0),
    modelUsed: text('model_used'),
    promptVersion: text('prompt_version'),
    feedbackJson: jsonb('feedback_json').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('speaking_scores_user_created_idx').on(table.userId, table.createdAt),
    uniqueIndex('speaking_scores_session_idx').on(table.sessionId),
  ]
);

export const mistakes = pgTable(
  'mistakes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    sourceType: text('source_type').notNull().default('writing'), // 'writing' | 'speaking'
    sourceId: text('source_id').notNull(),
    ruleKey: text('rule_key').notNull(),
    subRule: text('sub_rule').notNull(),
    category: text('category').notNull(),
    original: text('original').notNull().default(''),
    corrected: text('corrected').notNull().default(''),
    explanation: text('explanation').notNull().default(''),
    sentenceSnippet: text('sentence_snippet'),
    taskTitle: text('task_title'),
    taskType: text('task_type'),
    engineUsed: text('engine_used'),
    resolved: boolean('resolved').notNull().default(false),
    masteryStreak: integer('mastery_streak').notNull().default(0),
    mastered: boolean('mastered').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('mistakes_user_created_idx').on(table.userId, table.createdAt),
    index('mistakes_user_rule_idx').on(table.userId, table.ruleKey),
    index('mistakes_user_source_idx').on(table.userId, table.sourceType, table.sourceId),
  ]
);

export const complaints = pgTable(
  'complaints',
  {
    id: serial('id').primaryKey(),
    externalId: text('external_id').notNull().unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    submissionId: text('submission_id'),
    taskNumber: integer('task_number').notNull().default(2),
    annotationId: text('annotation_id'),
    originalPhrase: text('original_phrase').notNull().default(''),
    correction: text('correction').notNull().default(''),
    category: text('category').notNull().default('Grammar'),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('open'), // 'open' | 'resolved' | 'dismissed'
    resolvedByEmail: text('resolved_by_email'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('complaints_user_created_idx').on(table.userId, table.createdAt),
    index('complaints_status_created_idx').on(table.status, table.createdAt),
  ]
);

export const funnelEvents = pgTable(
  'funnel_events',
  {
    id: serial('id').primaryKey(),
    eventName: text('event_name').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    sessionId: text('session_id'),
    source: text('source'),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('funnel_events_name_created_idx').on(table.eventName, table.createdAt),
    index('funnel_events_user_created_idx').on(table.userId, table.createdAt),
  ]
);

export const notificationLogs = pgTable(
  'notification_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    channel: text('channel').notNull(), // 'telegram' | 'email'
    notificationType: text('notification_type').notNull(), // 'daily_reminder' | 'streak_warning' | 'weekly_report' | 'test'
    status: text('status').notNull().default('sent'), // 'sent' | 'preview' | 'skipped' | 'error'
    recipient: text('recipient'),
    summary: text('summary').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('notification_logs_user_created_idx').on(table.userId, table.createdAt),
  ]
);

export const usersRelations = relations(users, ({ one, many }) => ({
  diagnostic: one(userDiagnostics, {
    fields: [users.id],
    references: [userDiagnostics.userId],
  }),
  studyPlan: one(studyPlans, {
    fields: [users.id],
    references: [studyPlans.userId],
  }),
  workspace: one(userWorkspaces, {
    fields: [users.id],
    references: [userWorkspaces.userId],
  }),
  toeflProgress: one(toeflUserProgress, {
    fields: [users.id],
    references: [toeflUserProgress.userId],
  }),
  subscriptions: many(subscriptions),
  paymentCheckouts: many(paymentCheckouts),
  subscriptionLogs: many(subscriptionsLog),
  promoRedemptions: many(promoRedemptions),
  aiUsages: many(aiUsage),
  essays: many(essays),
  essayScores: many(essayScores),
  speakingSessions: many(speakingSessions),
  speakingScores: many(speakingScores),
  mistakes: many(mistakes),
  complaints: many(complaints),
  funnelEvents: many(funnelEvents),
  notificationLogs: many(notificationLogs),
}));

export const notificationLogsRelations = relations(notificationLogs, ({ one }) => ({
  user: one(users, {
    fields: [notificationLogs.userId],
    references: [users.id],
  }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  user: one(users, {
    fields: [subscriptions.userId],
    references: [users.id],
  }),
}));

export const paymentCheckoutsRelations = relations(paymentCheckouts, ({ one }) => ({
  user: one(users, {
    fields: [paymentCheckouts.userId],
    references: [users.id],
  }),
}));

export const subscriptionsLogRelations = relations(subscriptionsLog, ({ one }) => ({
  user: one(users, {
    fields: [subscriptionsLog.userId],
    references: [users.id],
  }),
}));

export const promoCodesRelations = relations(promoCodes, ({ many }) => ({
  redemptions: many(promoRedemptions),
}));

export const promoRedemptionsRelations = relations(promoRedemptions, ({ one }) => ({
  promoCode: one(promoCodes, {
    fields: [promoRedemptions.promoCodeId],
    references: [promoCodes.id],
  }),
  user: one(users, {
    fields: [promoRedemptions.userId],
    references: [users.id],
  }),
}));

export const aiUsageRelations = relations(aiUsage, ({ one }) => ({
  user: one(users, {
    fields: [aiUsage.userId],
    references: [users.id],
  }),
}));

export const essaysRelations = relations(essays, ({ one, many }) => ({
  user: one(users, {
    fields: [essays.userId],
    references: [users.id],
  }),
  scores: many(essayScores),
}));

export const essayScoresRelations = relations(essayScores, ({ one }) => ({
  essay: one(essays, {
    fields: [essayScores.essayId],
    references: [essays.id],
  }),
  user: one(users, {
    fields: [essayScores.userId],
    references: [users.id],
  }),
}));

export const speakingSessionsRelations = relations(speakingSessions, ({ one, many }) => ({
  user: one(users, {
    fields: [speakingSessions.userId],
    references: [users.id],
  }),
  scores: many(speakingScores),
}));

export const speakingScoresRelations = relations(speakingScores, ({ one }) => ({
  session: one(speakingSessions, {
    fields: [speakingScores.sessionId],
    references: [speakingSessions.id],
  }),
  user: one(users, {
    fields: [speakingScores.userId],
    references: [users.id],
  }),
}));

export const mistakesRelations = relations(mistakes, ({ one }) => ({
  user: one(users, {
    fields: [mistakes.userId],
    references: [users.id],
  }),
}));

export const complaintsRelations = relations(complaints, ({ one }) => ({
  user: one(users, {
    fields: [complaints.userId],
    references: [users.id],
  }),
}));

export const funnelEventsRelations = relations(funnelEvents, ({ one }) => ({
  user: one(users, {
    fields: [funnelEvents.userId],
    references: [users.id],
  }),
}));
