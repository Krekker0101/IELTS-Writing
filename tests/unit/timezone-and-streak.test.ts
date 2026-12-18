import { describe, expect, it } from 'vitest';
import {
  getIsoWeekFromDateParts,
  getLocalDatePartsInTimezone,
  getUserLocalDateIso,
  normalizeTimezone,
  shiftIsoDate,
} from '../../src/utils/timezone.ts';
import { calculateLearningStreak } from '../../src/utils/learningStreak.ts';
import { awardStudyXp } from '../../server/store.ts';
import { updateDailyStreak } from '../../server/toeflEngine.ts';
import { createInitialPlayerProgress } from '../../server/toeflStore.ts';
import type { UserProfile } from '../../src/types/ielts.ts';

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    name: 'Test Student',
    format: 'academic',
    targetBand: 7.5,
    examDate: '2026-12-30',
    coachPersona: 'classic',
    coachVoice: 'Kore',
    coachSpeed: 1,
    storeAudioRecordings: true,
    audioRetentionDays: 90,
    dailyGoalMinutes: 45,
    restDays: [],
    xp: 0,
    streakDays: 0,
    lastActiveDate: '',
    activityDates: [],
    completedDailyTaskIds: [],
    fontSize: 'normal',
    highContrast: false,
    reducedMotion: false,
    showHeroBanner: true,
    timezone: 'Asia/Dushanbe',
    ...overrides,
  };
}

describe('Timezone & Streak Calculations', () => {
  it('evaluates local calendar day accurately across UTC midnight in Asia/Dushanbe (UTC+5)', () => {
    // 2026-12-16 20:30:00 UTC is already 2026-12-17 01:30:00 in Asia/Dushanbe (+05:00)
    const utcMoment = new Date('2026-12-16T20:30:00Z');
    const tjParts = getLocalDatePartsInTimezone('Asia/Dushanbe', utcMoment);
    const nyParts = getLocalDatePartsInTimezone('America/New_York', utcMoment);

    expect(tjParts.dateIso).toBe('2026-12-17');
    expect(tjParts.hour).toBe(1);
    expect(nyParts.dateIso).toBe('2026-12-16');
    expect(nyParts.hour).toBe(15);
  });

  it('normalizes invalid timezones to default Asia/Dushanbe and shifts ISO dates safely', () => {
    expect(normalizeTimezone('Invalid/Mars_Time')).toBe('Asia/Dushanbe');
    expect(normalizeTimezone('Europe/Moscow')).toBe('Europe/Moscow');
    expect(shiftIsoDate('2026-03-01', -1)).toBe('2026-02-28');
    expect(getIsoWeekFromDateParts(2026, 12, 17)).toMatch(/^2026-W\d{2}$/);
  });

  it('computes consecutive learning streak in user timezone rather than server UTC', () => {
    const referenceUtc = new Date('2026-12-16T21:15:00Z'); // 2026-12-17 02:15 in Dushanbe
    const status = calculateLearningStreak(
      makeProfile({
        timezone: 'Asia/Dushanbe',
        streakDays: 3,
        lastActiveDate: '2026-12-16', // yesterday in Dushanbe
        activityDates: ['2026-12-14', '2026-12-15', '2026-12-16'],
      }),
      referenceUtc
    );

    expect(status.todayIso).toBe('2026-12-17');
    expect(status.practicedToday).toBe(false);
    expect(status.isActive).toBe(true);
    expect(status.consecutiveDays).toBe(3);

    // Same moment in UTC/London is still 2026-12-16, so practicedToday is true
    const londonStatus = calculateLearningStreak(
      makeProfile({
        timezone: 'Europe/London',
        streakDays: 3,
        lastActiveDate: '2026-12-16',
        activityDates: ['2026-12-14', '2026-12-15', '2026-12-16'],
      }),
      referenceUtc
    );
    expect(londonStatus.todayIso).toBe('2026-12-16');
    expect(londonStatus.practicedToday).toBe(true);
  });

  it('increments study XP streak and TOEFL vocabulary streak using configured timezone', () => {
    const tjToday = getUserLocalDateIso('Asia/Dushanbe');
    const tjYesterday = shiftIsoDate(tjToday, -1);

    const updated = awardStudyXp(
      makeProfile({
        timezone: 'Asia/Dushanbe',
        xp: 120,
        streakDays: 4,
        lastActiveDate: tjYesterday,
        activityDates: [tjYesterday],
      }),
      35
    );

    expect(updated.xp).toBe(155);
    expect(updated.streakDays).toBe(5);
    expect(updated.lastActiveDate).toBe(tjToday);

    const toeflPlayer = createInitialPlayerProgress('Asia/Tashkent');
    const tashkentMoment = new Date('2026-12-16T20:05:00Z'); // 2026-12-17 01:05 Tashkent
    toeflPlayer.lastActivityDate = '2026-12-16';
    toeflPlayer.streakDays = 2;
    updateDailyStreak(toeflPlayer, tashkentMoment, 'Asia/Tashkent');
    expect(toeflPlayer.lastActivityDate).toBe('2026-12-17');
    expect(toeflPlayer.streakDays).toBe(3);
  });
});
