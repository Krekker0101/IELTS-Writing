import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Flame,
  Layers,
  Lock,
  Moon,
  ShieldCheck,
  Sparkles,
  Sunrise,
  Trophy,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getIntlLocale } from '../i18n';
import type { AchievementId } from '../types/ielts';
import type { EvaluatedAchievement } from '../utils/achievements';

interface AchievementsSectionProps {
  achievements: EvaluatedAchievement[];
  compact?: boolean;
  onOpenProfile?: () => void;
}

const ACHIEVEMENT_ICONS: Record<AchievementId, React.ComponentType<{ className?: string }>> = {
  first_step: Sparkles,
  early_bird: Sunrise,
  marathon_5: Flame,
  streak_7: Trophy,
  band_7_plus: Award,
  polyglot_dual: Layers,
  error_slayer: ShieldCheck,
  night_owl: Moon,
};

export const AchievementsSection: React.FC<AchievementsSectionProps> = ({
  achievements,
  compact = false,
  onOpenProfile,
}) => {
  const { t, i18n } = useTranslation();
  const [filter, setFilter] = useState<'all' | 'unlocked' | 'locked'>('all');

  const unlockedCount = useMemo(
    () => achievements.filter((a) => a.unlocked).length,
    [achievements]
  );

  const filtered = useMemo(() => {
    if (compact) {
      return [...achievements]
        .sort((a, b) => {
          if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
          return b.progressPercent - a.progressPercent;
        })
        .slice(0, 4);
    }
    if (filter === 'unlocked') return achievements.filter((a) => a.unlocked);
    if (filter === 'locked') return achievements.filter((a) => !a.unlocked);
    return achievements;
  }, [achievements, compact, filter]);

  const progressPct = achievements.length
    ? Math.round((unlockedCount / achievements.length) * 100)
    : 0;

  return (
    <section
      aria-label={t('achievements.sectionAria')}
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 liquid-glass-interactive"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
              <span className="font-sans font-semibold text-slate-800">
                {t('achievements.profileTitle')}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {unlockedCount} / {achievements.length} ({progressPct}%)
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              {compact ? t('achievements.subtitleCompact') : t('achievements.subtitleFull')}
            </h2>
          </div>
        </div>

        {compact && onOpenProfile ? (
          <button
            type="button"
            onClick={onOpenProfile}
            className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer text-left sm:text-right"
          >
            {t('achievements.viewAllBtn', { count: achievements.length })}
          </button>
        ) : (
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0 self-start sm:self-auto">
            {(
              [
                { id: 'all', label: t('achievements.filterAll', { count: achievements.length }) },
                { id: 'unlocked', label: t('achievements.filterUnlocked', { count: unlockedCount }) },
                {
                  id: 'locked',
                  label: t('achievements.filterInProgress', {
                    count: achievements.length - unlockedCount,
                  }),
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div
        className="h-2 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-200/70"
        role="progressbar"
        aria-valuenow={progressPct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t('achievements.progressBarAria')}
      >
        <div
          className="h-full bg-amber-500 rounded-full transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {filtered.length === 0 ? (
        <p className="text-xs text-slate-500 py-4 text-center">
          {t('achievements.emptyFilter')}
        </p>
      ) : (
        <div className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2'} gap-3`}>
          {filtered.map((item) => {
            const Icon = ACHIEVEMENT_ICONS[item.id] ?? Trophy;
            return (
              <div
                key={item.id}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors liquid-glass-interactive ${
                  item.unlocked
                    ? 'bg-amber-50/50 border-amber-200'
                    : 'bg-slate-50/60 border-slate-200/90'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      item.unlocked
                        ? 'bg-amber-500 text-white'
                        : 'bg-slate-200/80 text-slate-500'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 truncate">
                        {item.category} · {item.rewardXpLabel}
                      </span>
                      {item.unlocked ? (
                        <CheckCircle2
                          className="w-4 h-4 text-emerald-600 shrink-0"
                          aria-label={t('achievements.unlockedBadge')}
                        />
                      ) : (
                        <Lock
                          className="w-3.5 h-3.5 text-slate-400 shrink-0"
                          aria-label={t('achievements.lockedAria')}
                        />
                      )}
                    </div>

                    <h3 className="text-sm font-bold text-slate-900 mt-0.5 leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                    <span>
                      {item.unlocked
                        ? t('achievements.unlockedBadge')
                        : `${item.currentValue} / ${item.targetValue} ${item.unitLabel}`}
                    </span>
                    <span>
                      {item.unlocked && item.unlockedAt
                        ? new Date(item.unlockedAt).toLocaleDateString(getIntlLocale(i18n.language))
                        : `${item.progressPercent}%`}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-white rounded-full overflow-hidden border border-slate-200/70">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        item.unlocked ? 'bg-emerald-600' : 'bg-amber-500'
                      }`}
                      style={{ width: `${item.progressPercent}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

interface AchievementUnlockToastProps {
  achievement: EvaluatedAchievement | null;
  onDismiss: () => void;
  onViewAll: () => void;
}

export const AchievementUnlockToast: React.FC<AchievementUnlockToastProps> = ({
  achievement,
  onDismiss,
  onViewAll,
}) => {
  const { t } = useTranslation();
  if (!achievement) return null;
  const Icon = ACHIEVEMENT_ICONS[achievement.id] ?? Trophy;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100vw-2.5rem)] bg-white border border-amber-200 rounded-2xl shadow-lg p-4 flex items-start gap-3 liquid-glass-modal liquid-glass-interactive"
    >
      <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold text-amber-800">
          {t('achievements.toastTitle')}
        </p>
        <p className="text-sm font-bold text-slate-900 mt-0.5">{achievement.title}</p>
        <p className="text-xs text-slate-600 mt-0.5 leading-snug">
          {achievement.description}
        </p>
        <div className="mt-2.5 flex items-center gap-3">
          <button
            type="button"
            onClick={onViewAll}
            className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
          >
            {t('achievements.openInProfile')}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            {t('common.close')}
          </button>
        </div>
      </div>
    </div>
  );
};
