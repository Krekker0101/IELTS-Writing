import express from 'express';
import { requireStaff, type AuthRequest } from '../../src/middleware/auth.ts';
import {
  adminAuth,
  canUseIdentityToolkitAdminApi,
  isIdentityToolkitBlockedError,
  markIdentityToolkitBlocked,
} from '../../src/lib/firebase-admin.ts';
import { getEntitlements, setUserOnboardingCompleted } from '../../src/db/users.ts';
import type {
  AchievementId,
  ComplaintRecord,
  EvaluationSettings,
  UnlockedAchievement,
  UserProfile,
} from '../../src/types/ielts.ts';
import { VALID_ACHIEVEMENT_IDS } from '../../src/utils/achievements.ts';
import { normalizeTimezone } from '../../src/utils/timezone.ts';
import { resolveExternalModelProfile } from '../config/ai.ts';
import {
  buildGlobalLeaderboardFromDb,
  readUserDb,
  withUserLock,
  writeUserDb,
} from '../dbStore.ts';
import {
  clearUserProgressNormalized,
  createNormalizedComplaint,
  exportFullUserDataJson,
  purgeAllUserDatabaseData,
  updateNormalizedComplaintStatus,
} from '../normalizedStore.ts';
import { DEFAULT_USER_PROFILE } from '../seedData.ts';
import {
  generateTelegramLinkToken,
  getNotificationPreferences,
  handleTelegramWebhook,
  sendTestTelegramReminder,
  updateNotificationPreferences,
} from '../notifications/telegramBot.ts';
import { sendWeeklyEmailDigest, unsubscribeEmailByToken } from '../notifications/emailDigest.ts';
import {
  complaintCreateBodySchema,
  complaintUpdateBodySchema,
  deleteAccountBodySchema,
  emptyBodySchema,
  notificationPreferencesBodySchema,
  putProfileBodySchema,
  putSettingsBodySchema,
  telegramTestBodySchema,
  validateBody,
  weeklyEmailTestBodySchema,
} from '../schemas.ts';

export function createNotificationsAndAccountRouter(): express.Router {
  const router = express.Router();

  // Complaints (global PostgreSQL table so staff can moderate any user's complaint)
  router.post('/complaints', validateBody(complaintCreateBodySchema), async (req: AuthRequest, res) => {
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

  router.patch('/complaints/:id', requireStaff, validateBody(complaintUpdateBodySchema), async (req: AuthRequest, res) => {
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
  router.put('/settings', validateBody(putSettingsBodySchema), async (req: AuthRequest, res) => {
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

  // Profile, Coach, Accessibility & Study Plan Settings
  router.put('/profile', validateBody(putProfileBodySchema), async (req: AuthRequest, res) => {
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
        reducedTransparency:
          typeof body.reducedTransparency === 'boolean'
            ? body.reducedTransparency
            : db.userProfile.reducedTransparency ?? false,
        showHeroBanner:
          typeof body.showHeroBanner === 'boolean' ? body.showHeroBanner : db.userProfile.showHeroBanner,
        leaderboardUsername: nextLeaderboardUsername,
        showUsernameOnLeaderboard: nextShowUsernameOnLeaderboard,
        uiLanguage:
          body.uiLanguage === 'en' || body.uiLanguage === 'ru' || body.uiLanguage === 'tg'
            ? body.uiLanguage
            : db.userProfile.uiLanguage ?? 'ru',
        timezone:
          typeof body.timezone === 'string' && body.timezone.trim()
            ? normalizeTimezone(body.timezone)
            : normalizeTimezone(db.userProfile.timezone),
        unlockedAchievements: Array.from(mergedAchievementMap.values()),
      };

      if (body.uiLanguage === 'en' || body.uiLanguage === 'ru' || body.uiLanguage === 'tg') {
        db.settings = {
          ...db.settings,
          feedbackLanguage: body.uiLanguage === 'en' ? 'en' : 'ru',
        };
      }

      if (typeof body.onboardingCompleted === 'boolean') {
        await setUserOnboardingCompleted(user.id, body.onboardingCompleted);
      }
      await writeUserDb(user, db);
      return db.userProfile;
    });

    res.json(updatedProfile);
  });

  // Global Streak Leaderboard
  router.get('/leaderboard', async (req: AuthRequest, res) => {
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
  router.get('/user-data/export', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const exportPayload = await exportFullUserDataJson(user.id);
    res.setHeader('Content-Disposition', 'attachment; filename="ielts-lab-export.json"');
    res.json(exportPayload);
  });

  router.delete('/user-data', async (req: AuthRequest, res) => {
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

  router.delete('/account', validateBody(deleteAccountBodySchema), async (req: AuthRequest, res) => {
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

  // ================= TELEGRAM BOT & WEEKLY EMAIL NOTIFICATION ROUTES =================

  router.post('/telegram/webhook', async (req, res) => {
    const result = await handleTelegramWebhook({
      payload: (req.body ?? {}) as Record<string, unknown>,
      secretHeader: req.headers['x-telegram-bot-api-secret-token'],
    });
    res.status(result.status).json(result);
  });

  router.get('/notifications/email/unsubscribe', async (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const result = await unsubscribeEmailByToken(token);
    const title =
      result.uiLanguage === 'en' ? 'Email notifications disabled' : 'Уведомления на email отключены';
    const bodyText = result.ok
      ? result.uiLanguage === 'en'
        ? 'You have been unsubscribed from IELTS Lab weekly progress emails. You can re-enable them anytime in Settings.'
        : 'Вы отписались от еженедельных отчётов IELTS Lab на email. Вы всегда можете включить их обратно в разделе «Настройки».'
      : 'Unsubscribe link is invalid or already expired.';
    res
      .status(result.ok ? 200 : 400)
      .type('text/html; charset=utf-8')
      .send(
        `<!doctype html><html lang="${result.uiLanguage}"><head><meta charset="utf-8"/><title>${title}</title></head><body style="font-family:system-ui,sans-serif;padding:40px;max-width:520px;margin:0 auto;color:#0f172a;"><h2>${title}</h2><p>${bodyText}</p></body></html>`
      );
  });

  router.get('/notifications/preferences', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const prefs = await getNotificationPreferences(user.id);
    res.json(prefs);
  });

  router.put(
    '/notifications/preferences',
    validateBody(notificationPreferencesBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const body = req.body as {
        timezone?: string;
        telegramReminderHour?: number;
        telegramEnabled?: boolean;
        weeklyEmailOptIn?: boolean;
      };
      const prefs = await updateNotificationPreferences(user.id, body);
      res.json(prefs);
    }
  );

  router.post('/notifications/telegram/link', validateBody(emptyBodySchema), async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const linkInfo = await generateTelegramLinkToken(user.id);
    res.json(linkInfo);
  });

  router.post(
    '/notifications/telegram/unsubscribe',
    validateBody(emptyBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const prefs = await updateNotificationPreferences(user.id, { telegramEnabled: false });
      res.json(prefs);
    }
  );

  router.post(
    '/notifications/telegram/test',
    validateBody(telegramTestBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const body = req.body as { kind?: 'daily' | 'streak' | 'weekly' | 'test' };
      const result = await sendTestTelegramReminder(user.id, body.kind ?? 'test');
      const prefs = await getNotificationPreferences(user.id);
      res.json({ result, preferences: prefs });
    }
  );

  router.post(
    '/notifications/weekly-email/test',
    validateBody(weeklyEmailTestBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const result = await sendWeeklyEmailDigest(user.id, { isTest: true });
      const prefs = await getNotificationPreferences(user.id);
      res.json({ result, preferences: prefs });
    }
  );

  return router;
}
