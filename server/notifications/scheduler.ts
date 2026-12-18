import { or, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { users } from '../../src/db/schema.ts';
import { getLocalDatePartsInTimezone } from '../../src/utils/timezone.ts';
import {
  sendDailyStudyReminder,
  sendStreakBurnWarning,
  sendWeeklyTelegramReport,
} from './telegramBot.ts';
import { sendWeeklyEmailDigest } from './emailDigest.ts';

export async function runScheduledNotificationsTick(now: Date = new Date()): Promise<{
  checkedUsers: number;
  dispatched: number;
}> {
  const candidates = await db
    .select()
    .from(users)
    .where(or(eq(users.telegramEnabled, true), eq(users.weeklyEmailOptIn, true)));

  let dispatched = 0;

  for (const u of candidates) {
    const local = getLocalDatePartsInTimezone(u.timezone, now);
    const reminderHour =
      typeof u.telegramReminderHour === 'number' ? u.telegramReminderHour : 19;

    if (u.telegramEnabled && u.telegramChatId) {
      if (local.hour === reminderHour && u.telegramLastDailySentDate !== local.dateIso) {
        await sendDailyStudyReminder(u.id).catch(() => {});
        dispatched += 1;
      }

      if (
        local.hour >= 20 &&
        u.streakDays > 0 &&
        u.lastActiveDate !== local.dateIso &&
        u.telegramLastStreakWarnDate !== local.dateIso
      ) {
        await sendStreakBurnWarning(u.id).catch(() => {});
        dispatched += 1;
      }

      if (
        local.weekdayIndex === 0 &&
        local.hour >= reminderHour &&
        u.telegramLastWeeklySentWeek !== local.isoWeek
      ) {
        await sendWeeklyTelegramReport(u.id).catch(() => {});
        dispatched += 1;
      }
    }

    if (
      u.weeklyEmailOptIn &&
      local.weekdayIndex === 0 &&
      local.hour >= reminderHour &&
      u.weeklyEmailLastSentWeek !== local.isoWeek
    ) {
      await sendWeeklyEmailDigest(u.id).catch(() => {});
      dispatched += 1;
    }
  }

  return {
    checkedUsers: candidates.length,
    dispatched,
  };
}

export function startNotificationScheduler(): () => void {
  const intervalMs = 15 * 60 * 1000;
  const timer = setInterval(() => {
    void runScheduledNotificationsTick().catch((err) => {
      console.warn(
        '[notifications/scheduler] tick failed:',
        err instanceof Error ? err.message : String(err)
      );
    });
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
