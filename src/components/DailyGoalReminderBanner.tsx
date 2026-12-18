import React, { useEffect, useMemo, useState } from 'react';
import { Bell, BellRing, CalendarCheck, CheckCircle2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getIntlLocale } from '../i18n';
import type { FourSkillScheduledDay, SkillKey } from '../utils/localStudyPlan';

interface DailyGoalReminderBannerProps {
  todayPlan: FourSkillScheduledDay;
  onOpenStudyPlan: () => void;
  onCompleteAllToday?: () => void;
  onStartQuickPractice?: () => void;
}

const DISMISS_KEY = 'ielts_lab_8pm_reminder_dismissed_v1';
const NOTIFIED_KEY = 'ielts_lab_8pm_notified_date_v1';
const REMINDER_HOUR = 20;

const SKILL_KEYS: SkillKey[] = ['listening', 'reading', 'writing', 'speaking'];

function readStorageFlag(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorageFlag(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

export const DailyGoalReminderBanner: React.FC<DailyGoalReminderBannerProps> = ({
  todayPlan,
  onOpenStudyPlan,
  onCompleteAllToday,
  onStartQuickPractice,
}) => {
  const { t, i18n } = useTranslation();
  const [now, setNow] = useState<Date>(() => new Date());
  const [dismissedDate, setDismissedDate] = useState<string | null>(() =>
    readStorageFlag(DISMISS_KEY)
  );
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  });

  useEffect(() => {
    const syncClock = () => setNow(new Date());
    const intervalId = window.setInterval(syncClock, 30_000);
    window.addEventListener('focus', syncClock);
    document.addEventListener('visibilitychange', syncClock);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncClock);
      document.removeEventListener('visibilitychange', syncClock);
    };
  }, []);

  const { targetMinutes, completedMinutes, remainingMinutes, incompleteLabels } = useMemo(() => {
    const target = Math.max(1, todayPlan.totalMinutes);
    let done = 0;
    const pending: string[] = [];
    for (const key of SKILL_KEYS) {
      const item = todayPlan.skills[key];
      if (item.completed) {
        done += item.minutes;
      } else {
        pending.push(item.skillLabel);
      }
    }
    return {
      targetMinutes: target,
      completedMinutes: done,
      remainingMinutes: Math.max(0, target - done),
      incompleteLabels: pending,
    };
  }, [todayPlan]);

  const isAfter8Pm = now.getHours() >= REMINDER_HOUR;
  const isGoalIncomplete = remainingMinutes > 0;
  const isDismissedToday = dismissedDate === todayPlan.isoDate;
  const shouldShowBanner = isAfter8Pm && isGoalIncomplete && !isDismissedToday;

  useEffect(() => {
    if (!isAfter8Pm || !isGoalIncomplete) return;
    if (notificationPermission !== 'granted') return;
    if (readStorageFlag(NOTIFIED_KEY) === todayPlan.isoDate) return;

    try {
      new Notification(t('dailyGoal.notifTitle'), {
        body: t('dailyGoal.notifBody', {
          remaining: remainingMinutes,
          target: targetMinutes,
        }),
        tag: `ielts-daily-goal-${todayPlan.isoDate}`,
      });
      writeStorageFlag(NOTIFIED_KEY, todayPlan.isoDate);
    } catch {
      // ignore environments that disallow direct Notification constructor
    }
  }, [isAfter8Pm, isGoalIncomplete, notificationPermission, remainingMinutes, targetMinutes, todayPlan.isoDate, t]);

  if (!shouldShowBanner) {
    return null;
  }

  const timeFormatted = now.toLocaleTimeString(getIntlLocale(i18n.language), {
    hour: '2-digit',
    minute: '2-digit',
  });

  const handleDismiss = () => {
    writeStorageFlag(DISMISS_KEY, todayPlan.isoDate);
    setDismissedDate(todayPlan.isoDate);
  };

  const handleEnableBrowserNotification = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotificationPermission(perm);
      if (perm === 'granted' && readStorageFlag(NOTIFIED_KEY) !== todayPlan.isoDate) {
        new Notification(t('dailyGoal.notifTitle'), {
          body: t('dailyGoal.notifBodyShort', { remaining: remainingMinutes }),
          tag: `ielts-daily-goal-${todayPlan.isoDate}`,
        });
        writeStorageFlag(NOTIFIED_KEY, todayPlan.isoDate);
      }
    } catch {
      // ignore unsupported permission prompt
    }
  };

  return (
    <section
      role="status"
      aria-live="polite"
      aria-label={t('dailyGoal.eveningAria')}
      className="bg-amber-50 border border-amber-200 rounded-2xl px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 liquid-glass-interactive"
    >
      <div className="flex items-start gap-3.5 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 mt-0.5">
          <BellRing className="w-5 h-5" />
        </div>

        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-amber-800 font-mono tabular-nums">
            <span className="font-sans font-semibold text-amber-900">
              {t('dailyGoal.eveningTag')}
            </span>
            <span aria-hidden="true">·</span>
            <span>{t('dailyGoal.after8pm', { time: timeFormatted })}</span>
            <span aria-hidden="true">·</span>
            <span>{todayPlan.dateLabel}</span>
          </div>

          <h2 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
            {t('dailyGoal.eveningHeadlinePre')}{' '}
            <span className="font-mono tabular-nums text-[var(--color-action-text)]">
              {t('common.minutesShort', { count: remainingMinutes })}
            </span>{' '}
            {t('dailyGoal.eveningHeadlineOf')}{' '}
            <span className="font-mono tabular-nums">
              {t('common.minutesShort', { count: targetMinutes })}
            </span>
          </h2>

          <p className="text-xs text-slate-700 leading-relaxed">
            {t('dailyGoal.eveningDonePre')}{' '}
            <span className="font-mono tabular-nums font-semibold">{completedMinutes}</span>{' '}
            {t('dailyGoal.eveningDoneUnit')}{' '}
            {incompleteLabels.length > 0 && (
              <>
                {t('dailyGoal.eveningRemainingSkills')}{' '}
                <span className="font-medium text-slate-900">{incompleteLabels.join(', ')}</span>.
              </>
            )}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
        {onStartQuickPractice && (
          <button
            type="button"
            onClick={onStartQuickPractice}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t('dailyGoal.startPracticeBtn')}
          </button>
        )}

        <button
          type="button"
          onClick={onOpenStudyPlan}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-amber-200 hover:border-amber-300 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <CalendarCheck className="w-3.5 h-3.5 text-amber-600" />
          {t('dailyGoal.openPlanBtn')}
        </button>

        {onCompleteAllToday && (
          <button
            type="button"
            onClick={onCompleteAllToday}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-amber-200 hover:border-amber-300 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            {t('dailyGoal.markDoneBtn')}
          </button>
        )}

        {notificationPermission === 'default' && (
          <button
            type="button"
            onClick={handleEnableBrowserNotification}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-900 bg-amber-100/80 hover:bg-amber-100 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
            {t('dailyGoal.enableBrowserNotifBtn')}
          </button>
        )}

        <button
          type="button"
          onClick={handleDismiss}
          className="p-2 text-amber-800 hover:text-slate-900 hover:bg-amber-100 rounded-xl transition-colors shrink-0 cursor-pointer"
          aria-label={t('dailyGoal.dismissAria')}
          title={t('dailyGoal.dismissTitle')}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </section>
  );
};
