import { desc, eq, gt } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import {
  globalCatalog,
  studyPlans,
  toeflUserProgress,
  userDiagnostics,
  users,
  userWorkspaces,
} from '../src/db/schema.ts';
import type { DbUserRecord } from '../src/db/users.ts';
import type {
  AdaptiveTrainingPlanSummary,
  AiDiagnosticAnalysis,
  AppDatabase,
  ComplaintRecord,
  DiagnosticIntakePayload,
  DraftEntry,
  ErrorJournalEntry,
  LeaderboardEntry,
  SpeakingMockTest,
  SpeakingSessionRecord,
  SpeakingTopic,
  Submission,
  UserProfile,
  UserStudyPlanState,
  WritingTask,
} from '../src/types/ielts.ts';
import type { ToeflPlayerProgress, ToeflThemeId, ToeflWordRecord } from '../src/types/toefl.ts';
import { generateAdaptiveStudyPlan } from '../src/utils/studyPlanGenerator.ts';
import { SEED_LEADERBOARD, INITIAL_DB } from './seedData.ts';
import { resolveExternalModelProfile } from './config/ai.ts';
import { syncDbAchievements } from './store.ts';
import {
  listComplaintsForAccess,
  loadGlobalIeltsCatalog,
  loadNormalizedErrorJournal,
  loadNormalizedEssaysAndDrafts,
  loadNormalizedSpeakingSessions,
} from './normalizedStore.ts';
import { TOEFL_WORDS, enrichVocabWithWordSets } from './toeflData/index.ts';
import {
  DEFAULT_USER_TIMEZONE,
  getUserLocalDateIso,
  normalizeTimezone,
} from '../src/utils/timezone.ts';
import {
  createDailyMissions,
  createWeeklyMissions,
  getIsoWeekStr,
  getTodayDateStr,
  type ToeflProgressDb,
} from './toeflStore.ts';

const userLocks = new Map<number, Promise<unknown>>();

export async function withUserLock<T>(userId: number, task: () => Promise<T>): Promise<T> {
  const previous = userLocks.get(userId) ?? Promise.resolve();
  const next = previous.then(task, task);
  const tracked = next.finally(() => {
    if (userLocks.get(userId) === tracked) {
      userLocks.delete(userId);
    }
  });
  userLocks.set(userId, tracked);
  return next;
}

function mergeCatalogWithCustom<T extends { id: string; isCustom?: boolean }>(
  official: T[],
  rawCustom?: T[]
): T[] {
  const seen = new Set(official.map((item) => item.id));
  const customOnly = (rawCustom ?? []).filter((item) => item.isCustom && !seen.has(item.id));
  return [...customOnly, ...official];
}

function hydrateWorkspace(params: {
  user: DbUserRecord;
  rawWorkspace?: Record<string, unknown> | null;
  diagnosticRow?: typeof userDiagnostics.$inferSelect | null;
  studyPlanRow?: typeof studyPlans.$inferSelect | null;
  catalog: {
    tasks: WritingTask[];
    mockTests: AppDatabase['mockTests'];
    speakingTopics: SpeakingTopic[];
    speakingMockTests: SpeakingMockTest[];
  };
  submissions: Submission[];
  drafts: Record<string, DraftEntry>;
  speakingSessions: SpeakingSessionRecord[];
  errorJournal: ErrorJournalEntry[];
  complaints: ComplaintRecord[];
}): AppDatabase {
  const {
    user,
    rawWorkspace,
    diagnosticRow,
    studyPlanRow,
    catalog,
    submissions,
    drafts,
    speakingSessions,
    errorJournal,
    complaints,
  } = params;
  const parsed = (rawWorkspace ?? {}) as Partial<AppDatabase>;
  const defaults = structuredClone(INITIAL_DB);

  const resolvedUiLanguage: 'ru' | 'en' | 'tg' =
    user.uiLanguage === 'en' || user.uiLanguage === 'tg' || user.uiLanguage === 'ru'
      ? user.uiLanguage
      : parsed.userProfile?.uiLanguage === 'en' || parsed.userProfile?.uiLanguage === 'tg'
      ? parsed.userProfile.uiLanguage
      : 'ru';
  const resolvedFeedbackLanguage: 'ru' | 'en' = resolvedUiLanguage === 'en' ? 'en' : 'ru';
  const resolvedTimezone = normalizeTimezone(
    user.timezone || parsed.userProfile?.timezone || DEFAULT_USER_TIMEZONE
  );

  const userProfile: UserProfile = {
    ...defaults.userProfile,
    ...(parsed.userProfile ?? {}),
    name: parsed.userProfile?.name || user.displayName || defaults.userProfile.name,
    email: user.email,
    photoUrl: user.photoUrl ?? undefined,
    onboardingCompleted: Boolean(user.onboardingCompleted),
    xp: Math.max(user.xp || 0, parsed.userProfile?.xp || 0),
    streakDays: Math.max(user.streakDays || 0, parsed.userProfile?.streakDays || 0),
    lastActiveDate:
      user.lastActiveDate ||
      parsed.userProfile?.lastActiveDate ||
      defaults.userProfile.lastActiveDate,
    targetBand: parsed.userProfile?.targetBand ?? user.targetBand ?? defaults.userProfile.targetBand,
    format:
      parsed.userProfile?.format ??
      (user.studyFormat === 'general' ? 'general' : 'academic'),
    leaderboardUsername:
      parsed.userProfile?.leaderboardUsername ?? user.leaderboardUsername ?? undefined,
    showUsernameOnLeaderboard:
      parsed.userProfile?.showUsernameOnLeaderboard ?? user.showUsernameOnLeaderboard ?? false,
    uiLanguage: resolvedUiLanguage,
    timezone: resolvedTimezone,
  };

  let diagnosticIntake: DiagnosticIntakePayload | null = null;
  if (diagnosticRow) {
    diagnosticIntake = {
      learnerName: userProfile.name,
      format: diagnosticRow.format === 'general' ? 'general' : 'academic',
      purpose: (diagnosticRow.purpose as DiagnosticIntakePayload['purpose']) || 'university',
      examDate: diagnosticRow.examDate,
      dailyGoalMinutes: diagnosticRow.dailyGoalMinutes,
      preferredTimeOfDay:
        (diagnosticRow.preferredTimeOfDay as DiagnosticIntakePayload['preferredTimeOfDay']) ||
        'evening',
      taperDaysBeforeExam: diagnosticRow.taperDaysBeforeExam === 3 ? 3 : 2,
      restDays: Array.isArray(diagnosticRow.restDays) ? diagnosticRow.restDays : ['Sunday'],
      currentOverallBand: diagnosticRow.currentOverallBand,
      skillBands: diagnosticRow.skillBands,
      targetBand: diagnosticRow.targetBand,
      targetSkillMinimums: diagnosticRow.targetSkillMinimums,
      levelSource:
        (diagnosticRow.levelSource as DiagnosticIntakePayload['levelSource']) || 'self_estimate',
      weaknesses: Array.isArray(diagnosticRow.weaknesses) ? diagnosticRow.weaknesses : [],
      miniDiagnostic:
        (diagnosticRow.miniDiagnosticAnswers as DiagnosticIntakePayload['miniDiagnostic']) ??
        undefined,
    };
  }

  let studyPlan: UserStudyPlanState | null = null;
  if (studyPlanRow) {
    const cfg = (studyPlanRow.planConfig ?? {}) as Partial<UserStudyPlanState>;
    const examFallback = diagnosticRow?.examDate || userProfile.examDate;
    studyPlan = {
      learnerName: cfg.learnerName || userProfile.name,
      format: cfg.format === 'general' ? 'general' : userProfile.format,
      currentBand:
        typeof cfg.currentBand === 'number' ? cfg.currentBand : userProfile.currentBand ?? 6.0,
      targetBand: typeof cfg.targetBand === 'number' ? cfg.targetBand : userProfile.targetBand,
      skillBands: cfg.skillBands ??
        diagnosticRow?.skillBands ?? {
          listening: userProfile.currentBand ?? 6.0,
          reading: userProfile.currentBand ?? 6.0,
          writing: userProfile.currentBand ?? 6.0,
          speaking: userProfile.currentBand ?? 6.0,
        },
      targetSkillMinimums: cfg.targetSkillMinimums ??
        diagnosticRow?.targetSkillMinimums ?? {
          listening: userProfile.targetBand,
          reading: userProfile.targetBand,
          writing: userProfile.targetBand,
          speaking: userProfile.targetBand,
        },
      examDate: cfg.examDate || examFallback,
      dailyGoalMinutes: cfg.dailyGoalMinutes ?? userProfile.dailyGoalMinutes,
      preferredTimeOfDay: cfg.preferredTimeOfDay ?? 'evening',
      taperDaysBeforeExam: cfg.taperDaysBeforeExam === 3 ? 3 : 2,
      restDays: Array.isArray(cfg.restDays) ? cfg.restDays : userProfile.restDays,
      completedTasks: studyPlanRow.completedTasks ?? {},
      dayNotes: studyPlanRow.dayNotes ?? {},
      aiAnalysis: cfg.aiAnalysis ?? (diagnosticRow?.aiAnalysis as AiDiagnosticAnalysis | null) ?? null,
      adaptiveFocus: cfg.adaptiveFocus ?? null,
      updatedAt: studyPlanRow.updatedAt.toISOString(),
    };
  }

  const hydrated: AppDatabase = {
    tasks: mergeCatalogWithCustom(catalog.tasks, Array.isArray(parsed.tasks) ? parsed.tasks : []),
    mockTests: catalog.mockTests,
    submissions,
    errorJournal,
    exercises: Array.isArray(parsed.exercises) ? parsed.exercises : [],
    flashcards: Array.isArray(parsed.flashcards) ? parsed.flashcards : [],
    complaints,
    drafts,
    settings: {
      ...defaults.settings,
      ...(parsed.settings ?? {}),
      feedbackLanguage: parsed.settings?.feedbackLanguage ?? resolvedFeedbackLanguage,
      externalModel: resolveExternalModelProfile(parsed.settings?.externalModel),
    },
    speakingTopics: mergeCatalogWithCustom(
      catalog.speakingTopics,
      Array.isArray(parsed.speakingTopics) ? parsed.speakingTopics : []
    ),
    speakingMockTests: catalog.speakingMockTests,
    speakingSessions,
    userProfile,
    leaderboard: [],
    dailyTip: parsed.dailyTip ?? null,
    aiUsageLog: [],
    lastCalibration: parsed.lastCalibration ?? null,
    diagnosticIntake,
    studyPlan,
  };

  return syncDbAchievements(hydrated);
}

export async function readUserDb(user: DbUserRecord): Promise<AppDatabase> {
  try {
    const isStaff = user.role === 'admin' || user.role === 'manager';
    const [
      wsRows,
      diagRows,
      planRows,
      catalog,
      essaysData,
      speakingData,
      complaintsList,
    ] = await Promise.all([
      db.select().from(userWorkspaces).where(eq(userWorkspaces.userId, user.id)).limit(1),
      db.select().from(userDiagnostics).where(eq(userDiagnostics.userId, user.id)).limit(1),
      db.select().from(studyPlans).where(eq(studyPlans.userId, user.id)).limit(1),
      loadGlobalIeltsCatalog(),
      loadNormalizedEssaysAndDrafts(user.id),
      loadNormalizedSpeakingSessions(user.id),
      listComplaintsForAccess({ userId: user.id, isStaff }),
    ]);

    const errorJournal = await loadNormalizedErrorJournal(user.id, essaysData.submissions);

    if (!wsRows[0]) {
      const initial = hydrateWorkspace({
        user,
        rawWorkspace: null,
        diagnosticRow: diagRows[0] ?? null,
        studyPlanRow: planRows[0] ?? null,
        catalog,
        submissions: essaysData.submissions,
        drafts: essaysData.drafts,
        speakingSessions: speakingData,
        errorJournal,
        complaints: complaintsList,
      });
      await writeUserDb(user, initial);
      return initial;
    }

    return hydrateWorkspace({
      user,
      rawWorkspace: wsRows[0].workspaceJson,
      diagnosticRow: diagRows[0] ?? null,
      studyPlanRow: planRows[0] ?? null,
      catalog,
      submissions: essaysData.submissions,
      drafts: essaysData.drafts,
      speakingSessions: speakingData,
      errorJournal,
      complaints: complaintsList,
    });
  } catch (error) {
    console.error('Database query failed in readUserDb:', error);
    throw new Error('Не удалось загрузить рабочее пространство пользователя.', { cause: error });
  }
}

export async function writeUserDb(user: DbUserRecord, appDb: AppDatabase): Promise<void> {
  syncDbAchievements(appDb);
  // Keep user_workspaces compact (profile, settings, custom items, exercises, flashcards, dailyTip);
  // normalized essays, scores, speaking sessions, mistakes, complaints, and official catalogs live in dedicated tables.
  const lightweightWorkspace: Record<string, unknown> = {
    userProfile: appDb.userProfile,
    settings: appDb.settings,
    tasks: (appDb.tasks ?? []).filter((t) => t.isCustom),
    speakingTopics: (appDb.speakingTopics ?? []).filter((t) => t.isCustom),
    exercises: appDb.exercises ?? [],
    flashcards: appDb.flashcards ?? [],
    dailyTip: appDb.dailyTip ?? null,
    lastCalibration: appDb.lastCalibration ?? null,
  };

  try {
    await Promise.all([
      db
        .insert(userWorkspaces)
        .values({
          userId: user.id,
          workspaceJson: lightweightWorkspace,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: userWorkspaces.userId,
          set: {
            workspaceJson: lightweightWorkspace,
            updatedAt: new Date(),
          },
        }),
      db
        .update(users)
        .set({
          xp: Math.max(0, Math.round(appDb.userProfile.xp || 0)),
          streakDays: Math.max(0, Math.round(appDb.userProfile.streakDays || 0)),
          lastActiveDate: appDb.userProfile.lastActiveDate || null,
          targetBand: appDb.userProfile.targetBand || 7.5,
          studyFormat: appDb.userProfile.format === 'general' ? 'general' : 'academic',
          leaderboardUsername: appDb.userProfile.leaderboardUsername?.trim() || null,
          showUsernameOnLeaderboard: Boolean(appDb.userProfile.showUsernameOnLeaderboard),
          uiLanguage:
            appDb.userProfile.uiLanguage === 'en' || appDb.userProfile.uiLanguage === 'tg'
              ? appDb.userProfile.uiLanguage
              : 'ru',
          timezone: normalizeTimezone(appDb.userProfile.timezone),
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id)),
    ]);
  } catch (error) {
    console.error('Database write failed in writeUserDb:', error);
    throw new Error('Не удалось сохранить данные пользователя.', { cause: error });
  }
}

export async function saveUserDiagnosticAndStudyPlan(params: {
  user: DbUserRecord;
  intake: DiagnosticIntakePayload;
  analysis: AiDiagnosticAnalysis;
  studyPlan: UserStudyPlanState;
}): Promise<AppDatabase> {
  const { user, intake, analysis, studyPlan } = params;
  try {
    const currentDb = await readUserDb(user);
    currentDb.userProfile = {
      ...currentDb.userProfile,
      name: intake.learnerName.trim() || currentDb.userProfile.name,
      format: intake.format,
      currentBand: analysis.calibratedCurrentBand,
      skillBands: analysis.calibratedSkillBands,
      targetBand: intake.targetBand,
      targetSkillMinimums: intake.targetSkillMinimums,
      examDate: intake.examDate,
      dailyGoalMinutes: intake.dailyGoalMinutes,
      taperDaysBeforeExam: intake.taperDaysBeforeExam,
      restDays: intake.restDays,
      onboardingCompleted: true,
    };

    await db
      .insert(userDiagnostics)
      .values({
        userId: user.id,
        format: intake.format,
        purpose: intake.purpose,
        examDate: intake.examDate,
        dailyGoalMinutes: intake.dailyGoalMinutes,
        preferredTimeOfDay: intake.preferredTimeOfDay,
        taperDaysBeforeExam: intake.taperDaysBeforeExam,
        restDays: intake.restDays,
        currentOverallBand: analysis.calibratedCurrentBand,
        skillBands: analysis.calibratedSkillBands,
        targetBand: intake.targetBand,
        targetSkillMinimums: intake.targetSkillMinimums,
        levelSource: intake.levelSource,
        weaknesses: intake.weaknesses,
        miniDiagnosticAnswers: (intake.miniDiagnostic ?? {}) as Record<string, unknown>,
        aiAnalysis: analysis as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userDiagnostics.userId,
        set: {
          format: intake.format,
          purpose: intake.purpose,
          examDate: intake.examDate,
          dailyGoalMinutes: intake.dailyGoalMinutes,
          preferredTimeOfDay: intake.preferredTimeOfDay,
          taperDaysBeforeExam: intake.taperDaysBeforeExam,
          restDays: intake.restDays,
          currentOverallBand: analysis.calibratedCurrentBand,
          skillBands: analysis.calibratedSkillBands,
          targetBand: intake.targetBand,
          targetSkillMinimums: intake.targetSkillMinimums,
          levelSource: intake.levelSource,
          weaknesses: intake.weaknesses,
          miniDiagnosticAnswers: (intake.miniDiagnostic ?? {}) as Record<string, unknown>,
          aiAnalysis: analysis as unknown as Record<string, unknown>,
          updatedAt: new Date(),
        },
      });

    const { completedTasks, dayNotes, ...planConfig } = studyPlan;
    await db
      .insert(studyPlans)
      .values({
        userId: user.id,
        planConfig: planConfig as unknown as Record<string, unknown>,
        completedTasks: completedTasks ?? {},
        dayNotes: dayNotes ?? {},
        aiGeneratedAt: new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: studyPlans.userId,
        set: {
          planConfig: planConfig as unknown as Record<string, unknown>,
          completedTasks: completedTasks ?? {},
          dayNotes: dayNotes ?? {},
          aiGeneratedAt: new Date(),
          updatedAt: new Date(),
        },
      });

    await db
      .update(users)
      .set({
        displayName: intake.learnerName.trim() || user.displayName,
        onboardingCompleted: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    await writeUserDb({ ...user, onboardingCompleted: true }, currentDb);

    currentDb.diagnosticIntake = intake;
    currentDb.studyPlan = studyPlan;
    return currentDb;
  } catch (error) {
    console.error('Database write failed in saveUserDiagnosticAndStudyPlan:', error);
    throw new Error('Не удалось сохранить диагностику и персональный план.', { cause: error });
  }
}

export async function updateUserStudyPlan(params: {
  user: DbUserRecord;
  patch: Partial<UserStudyPlanState>;
}): Promise<UserStudyPlanState> {
  const { user, patch } = params;
  try {
    const existingRows = await db
      .select()
      .from(studyPlans)
      .where(eq(studyPlans.userId, user.id))
      .limit(1);
    const appDb = await readUserDb(user);
    const prev = appDb.studyPlan ?? {
      learnerName: appDb.userProfile.name,
      format: appDb.userProfile.format,
      currentBand: appDb.userProfile.currentBand ?? 6.0,
      targetBand: appDb.userProfile.targetBand,
      skillBands: appDb.userProfile.skillBands ?? {
        listening: appDb.userProfile.currentBand ?? 6.0,
        reading: appDb.userProfile.currentBand ?? 6.0,
        writing: appDb.userProfile.currentBand ?? 6.0,
        speaking: appDb.userProfile.currentBand ?? 6.0,
      },
      targetSkillMinimums: appDb.userProfile.targetSkillMinimums ?? {
        listening: appDb.userProfile.targetBand,
        reading: appDb.userProfile.targetBand,
        writing: appDb.userProfile.targetBand,
        speaking: appDb.userProfile.targetBand,
      },
      examDate: appDb.userProfile.examDate || new Date(Date.now() + 21 * 86400_000).toISOString().slice(0, 10),
      dailyGoalMinutes: appDb.userProfile.dailyGoalMinutes || 60,
      preferredTimeOfDay: 'evening' as const,
      taperDaysBeforeExam: appDb.userProfile.taperDaysBeforeExam === 3 ? 3 : 2,
      restDays: appDb.userProfile.restDays ?? ['Sunday'],
      completedTasks: {},
      dayNotes: {},
      aiAnalysis: null,
      updatedAt: new Date().toISOString(),
    };

    const nextPlan: UserStudyPlanState = {
      ...prev,
      ...patch,
      completedTasks: patch.completedTasks ?? existingRows[0]?.completedTasks ?? prev.completedTasks,
      dayNotes: patch.dayNotes ?? existingRows[0]?.dayNotes ?? prev.dayNotes,
      updatedAt: new Date().toISOString(),
    };

    const { completedTasks, dayNotes, ...planConfig } = nextPlan;
    await db
      .insert(studyPlans)
      .values({
        userId: user.id,
        planConfig: planConfig as unknown as Record<string, unknown>,
        completedTasks,
        dayNotes,
        aiGeneratedAt: existingRows[0]?.aiGeneratedAt ?? new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: studyPlans.userId,
        set: {
          planConfig: planConfig as unknown as Record<string, unknown>,
          completedTasks,
          dayNotes,
          updatedAt: new Date(),
        },
      });

    return nextPlan;
  } catch (error) {
    console.error('Database write failed in updateUserStudyPlan:', error);
    throw new Error('Не удалось обновить учебный план.', { cause: error });
  }
}

export async function autoRecalculateStudyPlanInDb(params: {
  user: DbUserRecord;
  appDb: AppDatabase;
  triggerSource: AdaptiveTrainingPlanSummary['triggerSource'];
}): Promise<{
  plan: UserStudyPlanState;
  userProfile: UserProfile;
  adaptiveFocus: AdaptiveTrainingPlanSummary;
}> {
  const { user, appDb, triggerSource } = params;
  try {
    const [existingRows, normalizedEssays, normalizedSpeaking] = await Promise.all([
      db.select().from(studyPlans).where(eq(studyPlans.userId, user.id)).limit(1),
      loadNormalizedEssaysAndDrafts(user.id),
      loadNormalizedSpeakingSessions(user.id),
    ]);

    const effectiveSubmissions =
      normalizedEssays.submissions.length > 0 ? normalizedEssays.submissions : appDb.submissions;
    const effectiveSpeaking =
      normalizedSpeaking.length > 0 ? normalizedSpeaking : appDb.speakingSessions;
    const normalizedErrors = await loadNormalizedErrorJournal(user.id, effectiveSubmissions);
    const effectiveErrorJournal =
      normalizedErrors.length > 0 ? normalizedErrors : appDb.errorJournal;

    appDb.submissions = effectiveSubmissions;
    appDb.speakingSessions = effectiveSpeaking;
    appDb.errorJournal = effectiveErrorJournal;

    const cfg = (existingRows[0]?.planConfig ?? {}) as Partial<UserStudyPlanState>;
    const currentBandFallback = appDb.userProfile.currentBand ?? 6.0;
    const basePlan: UserStudyPlanState = appDb.studyPlan ?? {
      learnerName: cfg.learnerName || appDb.userProfile.name,
      format: cfg.format === 'general' ? 'general' : appDb.userProfile.format,
      currentBand: typeof cfg.currentBand === 'number' ? cfg.currentBand : currentBandFallback,
      targetBand: typeof cfg.targetBand === 'number' ? cfg.targetBand : appDb.userProfile.targetBand,
      skillBands: cfg.skillBands ??
        appDb.userProfile.skillBands ?? {
          listening: currentBandFallback,
          reading: currentBandFallback,
          writing: currentBandFallback,
          speaking: currentBandFallback,
        },
      targetSkillMinimums: cfg.targetSkillMinimums ??
        appDb.userProfile.targetSkillMinimums ?? {
          listening: appDb.userProfile.targetBand,
          reading: appDb.userProfile.targetBand,
          writing: appDb.userProfile.targetBand,
          speaking: appDb.userProfile.targetBand,
        },
      examDate:
        cfg.examDate ||
        appDb.userProfile.examDate ||
        new Date(Date.now() + 21 * 86_400_000).toISOString().slice(0, 10),
      dailyGoalMinutes: cfg.dailyGoalMinutes ?? appDb.userProfile.dailyGoalMinutes ?? 60,
      preferredTimeOfDay: cfg.preferredTimeOfDay ?? appDb.diagnosticIntake?.preferredTimeOfDay ?? 'evening',
      taperDaysBeforeExam: cfg.taperDaysBeforeExam === 3 ? 3 : appDb.userProfile.taperDaysBeforeExam === 3 ? 3 : 2,
      restDays: Array.isArray(cfg.restDays) ? cfg.restDays : appDb.userProfile.restDays ?? ['Sunday'],
      completedTasks: existingRows[0]?.completedTasks ?? {},
      dayNotes: existingRows[0]?.dayNotes ?? {},
      aiAnalysis: cfg.aiAnalysis ?? null,
      adaptiveFocus: cfg.adaptiveFocus ?? null,
      updatedAt: existingRows[0]?.updatedAt.toISOString() ?? new Date().toISOString(),
    };

    const { nextPlan, summary, profilePatch } = generateAdaptiveStudyPlan({
      currentPlan: basePlan,
      userProfile: appDb.userProfile,
      submissions: effectiveSubmissions,
      speakingSessions: effectiveSpeaking,
      errorJournal: effectiveErrorJournal,
      triggerSource,
    });

    appDb.userProfile = {
      ...appDb.userProfile,
      ...profilePatch,
    };
    appDb.studyPlan = nextPlan;

    const { completedTasks, dayNotes, ...planConfig } = nextPlan;
    await db
      .insert(studyPlans)
      .values({
        userId: user.id,
        planConfig: planConfig as unknown as Record<string, unknown>,
        completedTasks: completedTasks ?? {},
        dayNotes: dayNotes ?? {},
        aiGeneratedAt: existingRows[0]?.aiGeneratedAt ?? new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: studyPlans.userId,
        set: {
          planConfig: planConfig as unknown as Record<string, unknown>,
          completedTasks: completedTasks ?? {},
          dayNotes: dayNotes ?? {},
          updatedAt: new Date(),
        },
      });

    await writeUserDb(user, appDb);

    return {
      plan: nextPlan,
      userProfile: appDb.userProfile,
      adaptiveFocus: summary,
    };
  } catch (error) {
    console.error('Database write failed in autoRecalculateStudyPlanInDb:', error);
    throw new Error('Не удалось пересчитать адаптивный учебный план.', { cause: error });
  }
}

export async function buildGlobalLeaderboardFromDb(
  currentUser: DbUserRecord,
  currentAppDb: AppDatabase,
  streakHint?: number,
  xpHint?: number
): Promise<{
  entries: Array<LeaderboardEntry & { rank: number }>;
  currentUserRank: number;
  totalParticipants: number;
}> {
  const showUsername = Boolean(currentAppDb.userProfile.showUsernameOnLeaderboard);
  const cleanUsername = (currentAppDb.userProfile.leaderboardUsername ?? '').trim();

  const currentUserEntry: LeaderboardEntry = {
    id: `user-${currentUser.id}`,
    username: showUsername ? cleanUsername || currentAppDb.userProfile.name?.trim() || undefined : undefined,
    showUsername,
    streakDays: Math.max(currentAppDb.userProfile.streakDays || 0, streakHint ?? 0),
    xp: Math.max(currentAppDb.userProfile.xp || 0, xpHint ?? 0),
    targetBand: currentAppDb.userProfile.targetBand || 7.5,
    format: currentAppDb.userProfile.format || 'academic',
    lastActiveDate:
      currentAppDb.userProfile.lastActiveDate ||
      getUserLocalDateIso(currentAppDb.userProfile.timezone || currentUser.timezone),
    isCurrentUser: true,
  };

  let realPeers: LeaderboardEntry[] = [];
  try {
    const rows = await db
      .select({
        id: users.id,
        displayName: users.displayName,
        xp: users.xp,
        streakDays: users.streakDays,
        lastActiveDate: users.lastActiveDate,
        timezone: users.timezone,
        targetBand: users.targetBand,
        studyFormat: users.studyFormat,
        leaderboardUsername: users.leaderboardUsername,
        showUsernameOnLeaderboard: users.showUsernameOnLeaderboard,
      })
      .from(users)
      .where(gt(users.xp, 0))
      .orderBy(desc(users.streakDays), desc(users.xp))
      .limit(50);

    realPeers = rows
      .filter((r) => r.id !== currentUser.id)
      .map((r) => {
        const show = Boolean(r.showUsernameOnLeaderboard);
        return {
          id: `user-${r.id}`,
          username: show ? r.leaderboardUsername || r.displayName || undefined : undefined,
          showUsername: show,
          streakDays: r.streakDays || 0,
          xp: r.xp || 0,
          targetBand: r.targetBand || 7.5,
          format: r.studyFormat === 'general' ? 'general' : 'academic',
          lastActiveDate: r.lastActiveDate || getUserLocalDateIso(r.timezone),
        } as LeaderboardEntry;
      });
  } catch (err) {
    console.error('Failed to query leaderboard peers:', err);
  }

  const combined = [
    ...SEED_LEADERBOARD.filter((e) => !e.isCurrentUser && e.id !== 'current-user'),
    ...realPeers,
    currentUserEntry,
  ].sort((a, b) => {
    if (b.streakDays !== a.streakDays) return b.streakDays - a.streakDays;
    if (b.xp !== a.xp) return b.xp - a.xp;
    return b.targetBand - a.targetBand;
  });

  const ranked = combined.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
  const currentRow = ranked.find((e) => e.isCurrentUser);
  return {
    entries: ranked,
    currentUserRank: currentRow?.rank ?? ranked.length,
    totalParticipants: ranked.length,
  };
}

function createInitialToeflPlayer(timezone?: string | null): ToeflPlayerProgress {
  const today = getTodayDateStr(new Date(), timezone);
  const week = getIsoWeekStr(new Date(), timezone);
  const regionProgress: ToeflPlayerProgress['regionProgress'] = {};
  for (let i = 1; i <= 18; i++) {
    regionProgress[i] = {
      regionIndex: i,
      unlocked: i === 1,
      levelsCompleted: 0,
      bossDefeated: false,
      bestAccuracy: 0,
      starsEarned: 0,
    };
  }
  return {
    xp: 0,
    level: 1,
    coins: 100,
    streakDays: 0,
    lastActivityDate: null,
    soundMuted: false,
    activeTheme: 'midnight-academy',
    unlockedThemes: ['midnight-academy'],
    wordProgress: {},
    regionProgress,
    highScores: {},
    unlockedAchievements: {},
    dailyMissionsDate: today,
    dailyMissions: createDailyMissions(today),
    weeklyMissionsWeek: week,
    weeklyMissions: createWeeklyMissions(week),
    easyMasteredXpDate: today,
    easyMasteredXpEarnedToday: 0,
    history: [],
    perfectBossBattles: 0,
    perfectSpellingRuns: 0,
    sentencesBuiltCount: 0,
    gamesCompletedCount: 0,
  };
}

export async function readGlobalToeflVocabDb(): Promise<ToeflWordRecord[]> {
  try {
    const rows = await db
      .select()
      .from(globalCatalog)
      .where(eq(globalCatalog.catalogKey, 'toefl_vocab'))
      .limit(1);
    if (rows[0] && Array.isArray(rows[0].payloadJson) && rows[0].payloadJson.length > 0) {
      return enrichVocabWithWordSets(rows[0].payloadJson as ToeflWordRecord[]);
    }
    const enrichedSeed = enrichVocabWithWordSets(TOEFL_WORDS);
    await writeGlobalToeflVocabDb(enrichedSeed);
    return structuredClone(enrichedSeed);
  } catch (error) {
    console.error('Database query failed in readGlobalToeflVocabDb:', error);
    return structuredClone(enrichVocabWithWordSets(TOEFL_WORDS));
  }
}

export async function writeGlobalToeflVocabDb(words: ToeflWordRecord[]): Promise<void> {
  try {
    await db
      .insert(globalCatalog)
      .values({
        catalogKey: 'toefl_vocab',
        payloadJson: words,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: globalCatalog.catalogKey,
        set: {
          payloadJson: words,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Database write failed in writeGlobalToeflVocabDb:', error);
    throw new Error('Не удалось сохранить словарь TOEFL.', { cause: error });
  }
}

export async function readUserToeflDb(
  userId: number,
  timezone?: string | null
): Promise<ToeflProgressDb> {
  try {
    const rows = await db
      .select()
      .from(toeflUserProgress)
      .where(eq(toeflUserProgress.userId, userId))
      .limit(1);

    const defaults = createInitialToeflPlayer(timezone);
    const parsed = (rows[0]?.progressJson ?? {}) as Partial<ToeflProgressDb>;
    const player: ToeflPlayerProgress = {
      ...defaults,
      ...(parsed.player ?? {}),
      regionProgress: {
        ...defaults.regionProgress,
        ...(parsed.player?.regionProgress ?? {}),
      },
      unlockedThemes:
        Array.isArray(parsed.player?.unlockedThemes) && parsed.player.unlockedThemes.length > 0
          ? (parsed.player.unlockedThemes as ToeflThemeId[])
          : defaults.unlockedThemes,
    };

    const today = getTodayDateStr(new Date(), timezone);
    if (player.dailyMissionsDate !== today) {
      player.dailyMissionsDate = today;
      player.dailyMissions = createDailyMissions(today);
    }
    const week = getIsoWeekStr(new Date(), timezone);
    if (player.weeklyMissionsWeek !== week) {
      player.weeklyMissionsWeek = week;
      player.weeklyMissions = createWeeklyMissions(week);
    }
    if (player.easyMasteredXpDate !== today) {
      player.easyMasteredXpDate = today;
      player.easyMasteredXpEarnedToday = 0;
    }

    const result: ToeflProgressDb = {
      player,
      sessions: parsed.sessions ?? {},
    };
    if (!rows[0]) {
      await writeUserToeflDb(userId, result);
    }
    return result;
  } catch (error) {
    console.error('Database query failed in readUserToeflDb:', error);
    throw new Error('Не удалось загрузить прогресс TOEFL.', { cause: error });
  }
}

export async function writeUserToeflDb(userId: number, progressDb: ToeflProgressDb): Promise<void> {
  const sessionEntries = Object.entries(progressDb.sessions);
  if (sessionEntries.length > 40) {
    sessionEntries.sort((a, b) => b[1].startedAt.localeCompare(a[1].startedAt));
    progressDb.sessions = Object.fromEntries(sessionEntries.slice(0, 40));
  }
  try {
    await db
      .insert(toeflUserProgress)
      .values({
        userId,
        progressJson: progressDb as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: toeflUserProgress.userId,
        set: {
          progressJson: progressDb as unknown as Record<string, unknown>,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Database write failed in writeUserToeflDb:', error);
    throw new Error('Не удалось сохранить прогресс TOEFL.', { cause: error });
  }
}
