import type {
  AchievementId,
  ErrorJournalEntry,
  SpeakingSessionRecord,
  Submission,
  UnlockedAchievement,
  UserProfile,
  VocabularyFlashcard,
} from '../types/ielts.ts';

export interface AchievementDefinition {
  id: AchievementId;
  title: string;
  description: string;
  category: 'Режим дня' | 'Выносливость' | 'Мастерство';
  targetValue: number;
  unitLabel: string;
  rewardXpLabel: string;
}

export interface EvaluatedAchievement extends AchievementDefinition {
  unlocked: boolean;
  unlockedAt: string | null;
  currentValue: number;
  progressPercent: number;
}

export const ACHIEVEMENT_DEFINITIONS: AchievementDefinition[] = [
  {
    id: 'first_step',
    title: 'Первый шаг',
    description: 'Завершите первую проверку Writing или Speaking с анализом ИИ.',
    category: 'Выносливость',
    targetValue: 1,
    unitLabel: 'тест',
    rewardXpLabel: 'Старт пути',
  },
  {
    id: 'early_bird',
    title: 'Ранняя пташка',
    description: 'Завершите тренировку или дневную задачу до 09:00 утра.',
    category: 'Режим дня',
    targetValue: 1,
    unitLabel: 'утр. сессия',
    rewardXpLabel: 'Утренний фокус',
  },
  {
    id: 'marathon_5',
    title: 'Марафонец',
    description: 'Пройдите 5 проверок Writing или Speaking подряд без нарушений фокусировки.',
    category: 'Выносливость',
    targetValue: 5,
    unitLabel: 'тестов подряд',
    rewardXpLabel: 'Серия 5×',
  },
  {
    id: 'streak_7',
    title: 'Неделя дисциплины',
    description: 'Поддерживайте учебный ритм (Streak) 7 дней подряд.',
    category: 'Выносливость',
    targetValue: 7,
    unitLabel: 'дней подряд',
    rewardXpLabel: '7-дневный Streak',
  },
  {
    id: 'band_7_plus',
    title: 'Порог Band 7.0+',
    description: 'Получите итоговый балл 7.0 или выше в Writing либо Speaking.',
    category: 'Мастерство',
    targetValue: 1,
    unitLabel: 'работа 7.0+',
    rewardXpLabel: 'Уровень C1',
  },
  {
    id: 'polyglot_dual',
    title: 'Мастер обоих модулей',
    description: 'Завершите минимум по 1 проверке в Writing и в Speaking Lab.',
    category: 'Мастерство',
    targetValue: 2,
    unitLabel: 'модуля',
    rewardXpLabel: 'Баланс навыков',
  },
  {
    id: 'error_slayer',
    title: 'Охотник за ошибками',
    description: 'Освойте 3 правила в Журнале ошибок или выучите 6 словарных карточек.',
    category: 'Мастерство',
    targetValue: 3,
    unitLabel: 'освоено',
    rewardXpLabel: 'Чистая речь',
  },
  {
    id: 'night_owl',
    title: 'Полуночник',
    description: 'Проведите тренировку поздно вечером (после 21:00 по локальному времени).',
    category: 'Режим дня',
    targetValue: 1,
    unitLabel: 'веч. сессия',
    rewardXpLabel: 'Ночной режим',
  },
];

export const VALID_ACHIEVEMENT_IDS = new Set<AchievementId>(
  ACHIEVEMENT_DEFINITIONS.map((d) => d.id)
);

export interface AchievementContext {
  userProfile: UserProfile;
  submissions: Submission[];
  speakingSessions: SpeakingSessionRecord[];
  errorJournal: ErrorJournalEntry[];
  flashcards?: VocabularyFlashcard[];
  /** Optional local activity timestamp (e.g. toggling a daily plan task) */
  localActivityAt?: string;
}

function getBestSubmissionBand(sub: Submission): number {
  const candidates: number[] = [];
  if (typeof sub.overallWritingBand === 'number') {
    candidates.push(sub.overallWritingBand);
  }
  if (sub.task1?.revisions.length) {
    candidates.push(sub.task1.revisions[sub.task1.revisions.length - 1].evaluation.taskBand);
  }
  if (sub.task2?.revisions.length) {
    candidates.push(sub.task2.revisions[sub.task2.revisions.length - 1].evaluation.taskBand);
  }
  return candidates.length > 0 ? Math.max(...candidates) : 0;
}

export function evaluateAchievements(ctx: AchievementContext): {
  achievements: EvaluatedAchievement[];
  newlyUnlocked: UnlockedAchievement[];
  mergedUnlocked: UnlockedAchievement[];
} {
  const storedMap = new Map<AchievementId, string>();
  for (const item of ctx.userProfile.unlockedAchievements ?? []) {
    if (item && VALID_ACHIEVEMENT_IDS.has(item.id) && !storedMap.has(item.id)) {
      storedMap.set(item.id, item.unlockedAt);
    }
  }

  const allSessions: Array<{ createdAt: string; interrupted: boolean }> = [
    ...ctx.submissions.map((s) => ({
      createdAt: s.createdAt,
      interrupted: s.sessionIntegrity === 'interrupted',
    })),
    ...ctx.speakingSessions.map((s) => ({
      createdAt: s.createdAt,
      interrupted: s.sessionIntegrity === 'interrupted',
    })),
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  // Consecutive non-interrupted sessions streak (best run)
  let currentRun = 0;
  let bestConsecutiveRun = 0;
  for (const ses of allSessions) {
    if (ses.interrupted) {
      currentRun = 0;
    } else {
      currentRun += 1;
      if (currentRun > bestConsecutiveRun) bestConsecutiveRun = currentRun;
    }
  }

  // Morning (< 09:00) and Evening (>= 21:00 or < 04:00) timestamps
  const timestamps = allSessions.map((s) => s.createdAt);
  if (ctx.localActivityAt) {
    timestamps.push(ctx.localActivityAt);
  }

  let hasEarlyMorning = storedMap.has('early_bird');
  let earlyUnlockAt = storedMap.get('early_bird') ?? null;
  let hasLateNight = storedMap.has('night_owl');
  let nightUnlockAt = storedMap.get('night_owl') ?? null;

  for (const ts of timestamps) {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) continue;
    const h = d.getHours();
    if (h >= 4 && h < 9) {
      hasEarlyMorning = true;
      if (!earlyUnlockAt) earlyUnlockAt = ts;
    }
    if (h >= 21 || h < 4) {
      hasLateNight = true;
      if (!nightUnlockAt) nightUnlockAt = ts;
    }
  }

  const totalSessions = allSessions.length;
  const streakDays = ctx.userProfile.streakDays || 0;

  let maxBand = 0;
  for (const sub of ctx.submissions) {
    maxBand = Math.max(maxBand, getBestSubmissionBand(sub));
  }
  for (const ses of ctx.speakingSessions) {
    maxBand = Math.max(maxBand, ses.evaluation.speakingBand || 0);
  }

  const modulesCount =
    (ctx.submissions.length > 0 ? 1 : 0) + (ctx.speakingSessions.length > 0 ? 1 : 0);

  const masteredRules = ctx.errorJournal.filter((e) => e.mastered).length;
  const masteredFlashcards = (ctx.flashcards ?? []).filter((c) => c.mastered).length;
  const errorMasteryProgress = Math.max(masteredRules, Math.floor(masteredFlashcards / 2));

  const nowIso = new Date().toISOString();

  const rawValues: Record<
    AchievementId,
    { current: number; met: boolean; candidateUnlockedAt?: string | null }
  > = {
    first_step: {
      current: Math.min(1, totalSessions),
      met: totalSessions >= 1,
      candidateUnlockedAt: allSessions[0]?.createdAt ?? nowIso,
    },
    early_bird: {
      current: hasEarlyMorning ? 1 : 0,
      met: hasEarlyMorning,
      candidateUnlockedAt: earlyUnlockAt ?? nowIso,
    },
    marathon_5: {
      current: Math.min(5, bestConsecutiveRun),
      met: bestConsecutiveRun >= 5,
      candidateUnlockedAt: allSessions[4]?.createdAt ?? nowIso,
    },
    streak_7: {
      current: Math.min(7, streakDays),
      met: streakDays >= 7,
      candidateUnlockedAt: nowIso,
    },
    band_7_plus: {
      current: maxBand >= 7.0 ? 1 : 0,
      met: maxBand >= 7.0,
      candidateUnlockedAt: nowIso,
    },
    polyglot_dual: {
      current: modulesCount,
      met: modulesCount >= 2,
      candidateUnlockedAt: nowIso,
    },
    error_slayer: {
      current: Math.min(3, errorMasteryProgress),
      met: masteredRules >= 3 || masteredFlashcards >= 6,
      candidateUnlockedAt: nowIso,
    },
    night_owl: {
      current: hasLateNight ? 1 : 0,
      met: hasLateNight,
      candidateUnlockedAt: nightUnlockAt ?? nowIso,
    },
  };

  const newlyUnlocked: UnlockedAchievement[] = [];
  const mergedMap = new Map<AchievementId, string>(storedMap);

  const achievements: EvaluatedAchievement[] = ACHIEVEMENT_DEFINITIONS.map((def) => {
    const stat = rawValues[def.id];
    const existingUnlock = storedMap.get(def.id) ?? null;
    const unlocked = Boolean(existingUnlock) || stat.met;

    let unlockedAt = existingUnlock;
    if (unlocked && !existingUnlock) {
      unlockedAt = stat.candidateUnlockedAt || nowIso;
      mergedMap.set(def.id, unlockedAt);
      newlyUnlocked.push({ id: def.id, unlockedAt });
    }

    const effectiveCurrent = unlocked ? def.targetValue : Math.min(def.targetValue, stat.current);
    const progressPercent = Math.min(
      100,
      Math.max(0, Math.round((effectiveCurrent / Math.max(1, def.targetValue)) * 100))
    );

    return {
      ...def,
      unlocked,
      unlockedAt,
      currentValue: effectiveCurrent,
      progressPercent,
    };
  });

  const mergedUnlocked: UnlockedAchievement[] = Array.from(mergedMap.entries()).map(
    ([id, unlockedAt]) => ({ id, unlockedAt })
  );

  return {
    achievements,
    newlyUnlocked,
    mergedUnlocked,
  };
}
