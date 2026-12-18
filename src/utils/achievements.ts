import type {
  AchievementId,
  ErrorJournalEntry,
  SpeakingSessionRecord,
  Submission,
  UnlockedAchievement,
  UserProfile,
  VocabularyFlashcard,
} from '../types/ielts.ts';
import { translate } from '../i18n/index.ts';

export type AchievementCategoryKey = 'daily' | 'endurance' | 'mastery';

export interface AchievementDefinition {
  id: AchievementId;
  title: string;
  description: string;
  categoryKey: AchievementCategoryKey;
  category: string;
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

interface AchievementSpec {
  id: AchievementId;
  categoryKey: AchievementCategoryKey;
  targetValue: number;
}

const ACHIEVEMENT_SPECS: AchievementSpec[] = [
  { id: 'first_step', categoryKey: 'endurance', targetValue: 1 },
  { id: 'early_bird', categoryKey: 'daily', targetValue: 1 },
  { id: 'marathon_5', categoryKey: 'endurance', targetValue: 5 },
  { id: 'streak_7', categoryKey: 'endurance', targetValue: 7 },
  { id: 'band_7_plus', categoryKey: 'mastery', targetValue: 1 },
  { id: 'polyglot_dual', categoryKey: 'mastery', targetValue: 2 },
  { id: 'error_slayer', categoryKey: 'mastery', targetValue: 3 },
  { id: 'night_owl', categoryKey: 'daily', targetValue: 1 },
];

export function getAchievementDefinitions(): AchievementDefinition[] {
  return ACHIEVEMENT_SPECS.map((spec) => ({
    id: spec.id,
    title: translate(`achievements.items.${spec.id}.title`),
    description: translate(`achievements.items.${spec.id}.description`),
    categoryKey: spec.categoryKey,
    category: translate(`achievements.categories.${spec.categoryKey}`),
    targetValue: spec.targetValue,
    unitLabel: translate(`achievements.items.${spec.id}.unit`),
    rewardXpLabel: translate(`achievements.items.${spec.id}.reward`),
  }));
}

export const ACHIEVEMENT_DEFINITIONS: AchievementDefinition[] = getAchievementDefinitions();

export const VALID_ACHIEVEMENT_IDS = new Set<AchievementId>(
  ACHIEVEMENT_SPECS.map((d) => d.id)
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

  const achievements: EvaluatedAchievement[] = getAchievementDefinitions().map((def) => {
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
