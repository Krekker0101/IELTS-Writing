import type { UserProfile } from '../types/ielts.ts';

export interface LearningStreakStatus {
  consecutiveDays: number;
  isActive: boolean;
  practicedToday: boolean;
  lastActiveDate: string | null;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatUtcIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function extractIsoDate(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const prefix = trimmed.slice(0, 10);
  return ISO_DATE_RE.test(prefix) ? prefix : null;
}

/**
 * Calculates consecutive days of learning activity strictly from `userProfile` data
 * (`activityDates`, `lastActiveDate`, `completedDailyTaskIds`, and `streakDays` fallback).
 */
export function calculateLearningStreak(
  userProfile?: UserProfile | null,
  referenceDate: Date = new Date()
): LearningStreakStatus {
  if (!userProfile) {
    return {
      consecutiveDays: 0,
      isActive: false,
      practicedToday: false,
      lastActiveDate: null,
    };
  }

  const todayLocal = formatLocalIsoDate(referenceDate);
  const todayUtc = formatUtcIsoDate(referenceDate);
  const yesterdayLocal = shiftIsoDate(todayLocal, -1);
  const yesterdayUtc = shiftIsoDate(todayUtc, -1);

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

  const practicedToday = dateSet.has(todayLocal) || dateSet.has(todayUtc);
  const practicedYesterday = dateSet.has(yesterdayLocal) || dateSet.has(yesterdayUtc);

  let consecutiveFromDates = 0;
  if (practicedToday || practicedYesterday) {
    const anchor = practicedToday
      ? dateSet.has(todayLocal)
        ? todayLocal
        : todayUtc
      : dateSet.has(yesterdayLocal)
      ? yesterdayLocal
      : yesterdayUtc;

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
  };
}
