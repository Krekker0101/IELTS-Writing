import type { UserProfile } from '../types/ielts.ts';
import { getLocalDatePartsInTimezone, shiftIsoDate } from './timezone.ts';

export interface LearningStreakStatus {
  consecutiveDays: number;
  isActive: boolean;
  practicedToday: boolean;
  lastActiveDate: string | null;
  todayIso: string;
  timezone: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function extractIsoDate(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const prefix = trimmed.slice(0, 10);
  return ISO_DATE_RE.test(prefix) ? prefix : null;
}

/**
 * Calculates consecutive days of learning activity strictly from `userProfile` data
 * evaluated in the user's configured IANA timezone (`userProfile.timezone`).
 */
export function calculateLearningStreak(
  userProfile?: UserProfile | null,
  referenceDate: Date = new Date()
): LearningStreakStatus {
  const localParts = getLocalDatePartsInTimezone(userProfile?.timezone, referenceDate);
  const todayInTz = localParts.dateIso;

  if (!userProfile) {
    return {
      consecutiveDays: 0,
      isActive: false,
      practicedToday: false,
      lastActiveDate: null,
      todayIso: todayInTz,
      timezone: localParts.timezone,
    };
  }

  const yesterdayInTz = shiftIsoDate(todayInTz, -1);
  const dateSet = new Set<string>();

  if (Array.isArray(userProfile.activityDates)) {
    for (const raw of userProfile.activityDates) {
      const iso = extractIsoDate(raw);
      if (iso) dateSet.add(iso);
    }
  }

  if (Array.isArray(userProfile.completedDailyTaskIds)) {
    for (const taskId of userProfile.completedDailyTaskIds) {
      const iso = extractIsoDate(taskId);
      if (iso) dateSet.add(iso);
    }
  }

  const lastActiveIso = extractIsoDate(userProfile.lastActiveDate);
  if (lastActiveIso) {
    dateSet.add(lastActiveIso);
  }

  const practicedToday = dateSet.has(todayInTz);
  const practicedYesterday = dateSet.has(yesterdayInTz);

  let consecutiveFromDates = 0;
  if (practicedToday || practicedYesterday) {
    const anchor = practicedToday ? todayInTz : yesterdayInTz;
    let cursor = anchor;
    while (dateSet.has(cursor) && consecutiveFromDates < 3650) {
      consecutiveFromDates++;
      cursor = shiftIsoDate(cursor, -1);
    }
  }

  const isActive = practicedToday || practicedYesterday;
  const storedStreak =
    typeof userProfile.streakDays === 'number' && Number.isFinite(userProfile.streakDays)
      ? Math.max(0, Math.round(userProfile.streakDays))
      : 0;

  const consecutiveDays = isActive
    ? Math.max(consecutiveFromDates, storedStreak, 1)
    : 0;

  const latestRecorded =
    Array.from(dateSet).sort().pop() ?? lastActiveIso ?? null;

  return {
    consecutiveDays,
    isActive,
    practicedToday,
    lastActiveDate: latestRecorded,
    todayIso: todayInTz,
    timezone: localParts.timezone,
  };
}
