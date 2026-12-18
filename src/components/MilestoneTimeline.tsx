import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  FileEdit,
  Flame,
  Lock,
  ShieldCheck,
  Target,
  Trophy,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getIntlLocale } from '../i18n';
import type {
  ErrorJournalEntry,
  SpeakingSessionRecord,
  Submission,
  UserProfile,
  VocabularyFlashcard,
} from '../types/ielts';

interface MilestoneTimelineProps {
  submissions: Submission[];
  speakingSessions?: SpeakingSessionRecord[];
  errorJournal: ErrorJournalEntry[];
  flashcards: VocabularyFlashcard[];
  userProfile?: UserProfile;
  longestStreak: number;
}

type MilestoneFilter = 'all' | 'completed' | 'locked';

interface MilestoneItem {
  id: string;
  badgeTitle: string;
  subtitle: string;
  category: 'Writing' | 'Vocabulary' | 'Consistency' | 'Band Goal';
  description: string;
  currentValue: number;
  targetValue: number;
  progressPercent: number;
  progressText: string;
  completed: boolean;
  unlockedAtLabel: string | null;
  icon: React.ComponentType<{ className?: string }>;
}

function getBestSubmissionBand(sub: Submission): number {
  const vals: number[] = [];
  if (typeof sub.overallWritingBand === 'number') vals.push(sub.overallWritingBand);
  const r1 = sub.task1?.revisions[sub.task1.revisions.length - 1];
  const r2 = sub.task2?.revisions[sub.task2.revisions.length - 1];
  if (r1) vals.push(r1.evaluation.taskBand);
  if (r2) vals.push(r2.evaluation.taskBand);
  return vals.length > 0 ? Math.max(...vals) : 0;
}

function getMaxLexicalBand(
  submissions: Submission[],
  speakingSessions: SpeakingSessionRecord[]
): number {
  let maxLex = 0;
  for (const sub of submissions) {
    for (const part of [sub.task1, sub.task2]) {
      if (!part || part.revisions.length === 0) continue;
      const latest = part.revisions[part.revisions.length - 1];
      const lex = latest.evaluation.criteria.find((c) =>
        c.name.toLowerCase().includes('lexical')
      );
      if (lex) maxLex = Math.max(maxLex, lex.band);
    }
  }
  for (const ses of speakingSessions) {
    const lex = ses.evaluation.criteria.find((c) =>
      c.name.toLowerCase().includes('lexical')
    );
    if (lex) maxLex = Math.max(maxLex, lex.band);
  }
  return maxLex;
}

export const MilestoneTimeline: React.FC<MilestoneTimelineProps> = ({
  submissions,
  speakingSessions = [],
  errorJournal,
  flashcards,
  userProfile,
  longestStreak,
}) => {
  const { t, i18n } = useTranslation();
  const intlLocale = getIntlLocale(i18n.language);
  const [filter, setFilter] = useState<MilestoneFilter>('all');

  const { milestones, completedCount, nextMilestone } = useMemo(() => {
    const sortedSubs = [...submissions].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    const essaysCount = sortedSubs.length;

    const revisedSubs = sortedSubs.filter(
      (s) =>
        (s.task1?.revisions.length ?? 0) >= 2 || (s.task2?.revisions.length ?? 0) >= 2
    );
    const revisedCount = revisedSubs.length;

    const masteredRulesCount = errorJournal.filter((e) => e.mastered).length;
    const masteredFlashcardsCount = flashcards.filter((c) => c.mastered).length;
    const maxLexicalBand = getMaxLexicalBand(sortedSubs, speakingSessions);

    const bestStreak = Math.max(longestStreak, userProfile?.streakDays ?? 0);
    const targetBand =
      userProfile?.targetBand && userProfile.targetBand >= 4 && userProfile.targetBand <= 9
        ? Number(userProfile.targetBand.toFixed(1))
        : 7.5;

    let bestBand = 0;
    let targetAchievedDate: string | null = null;
    for (const sub of sortedSubs) {
      const b = getBestSubmissionBand(sub);
      if (b > bestBand) bestBand = b;
      if (!targetAchievedDate && b >= targetBand) {
        targetAchievedDate = sub.createdAt;
      }
    }

    const formatDate = (iso: string | undefined | null) => {
      if (!iso) return null;
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return null;
      return d.toLocaleDateString(intlLocale, { day: 'numeric', month: 'short', year: 'numeric' });
    };

    const pct = (cur: number, target: number) =>
      Math.min(100, Math.max(0, Math.round((cur / Math.max(1, target)) * 100)));

    const vocabCompleted = masteredFlashcardsCount >= 12 || maxLexicalBand >= 7.5;
    const vocabProgressPct = vocabCompleted
      ? 100
      : Math.max(
          pct(masteredFlashcardsCount, 12),
          maxLexicalBand > 0 ? Math.min(95, Math.round((maxLexicalBand / 7.5) * 100)) : 0
        );

    const achievedStr = t('milestones.achievedLabel');
    const list: MilestoneItem[] = [
      {
        id: 'first_essay',
        badgeTitle: t('milestones.items.first_essay.badgeTitle'),
        subtitle: t('milestones.items.first_essay.subtitle'),
        category: 'Writing',
        description: t('milestones.items.first_essay.description'),
        currentValue: Math.min(1, essaysCount),
        targetValue: 1,
        progressPercent: pct(Math.min(1, essaysCount), 1),
        progressText: t('milestones.items.first_essay.progressText', {
          done: Math.min(1, essaysCount),
        }),
        completed: essaysCount >= 1,
        unlockedAtLabel: essaysCount >= 1 ? formatDate(sortedSubs[0]?.createdAt) : null,
        icon: Award,
      },
      {
        id: 'error_sleuth',
        badgeTitle: t('milestones.items.error_sleuth.badgeTitle'),
        subtitle: t('milestones.items.error_sleuth.subtitle'),
        category: 'Vocabulary',
        description: t('milestones.items.error_sleuth.description'),
        currentValue: Math.min(3, masteredRulesCount),
        targetValue: 3,
        progressPercent: pct(Math.min(3, masteredRulesCount), 3),
        progressText: t('milestones.items.error_sleuth.progressText', {
          done: Math.min(3, masteredRulesCount),
        }),
        completed: masteredRulesCount >= 3,
        unlockedAtLabel: masteredRulesCount >= 3 ? achievedStr : null,
        icon: ShieldCheck,
      },
      {
        id: 'revision_craft',
        badgeTitle: t('milestones.items.revision_craft.badgeTitle'),
        subtitle: t('milestones.items.revision_craft.subtitle'),
        category: 'Writing',
        description: t('milestones.items.revision_craft.description'),
        currentValue: Math.min(3, revisedCount),
        targetValue: 3,
        progressPercent: pct(Math.min(3, revisedCount), 3),
        progressText: t('milestones.items.revision_craft.progressText', {
          done: Math.min(3, revisedCount),
        }),
        completed: revisedCount >= 3,
        unlockedAtLabel: revisedCount >= 3 ? formatDate(revisedSubs[2]?.createdAt) : null,
        icon: FileEdit,
      },
      {
        id: 'first_10_essays',
        badgeTitle: t('milestones.items.first_10_essays.badgeTitle'),
        subtitle: t('milestones.items.first_10_essays.subtitle'),
        category: 'Writing',
        description: t('milestones.items.first_10_essays.description'),
        currentValue: Math.min(10, essaysCount),
        targetValue: 10,
        progressPercent: pct(Math.min(10, essaysCount), 10),
        progressText: t('milestones.items.first_10_essays.progressText', {
          done: Math.min(10, essaysCount),
        }),
        completed: essaysCount >= 10,
        unlockedAtLabel: essaysCount >= 10 ? formatDate(sortedSubs[9]?.createdAt) : null,
        icon: Trophy,
      },
      {
        id: 'streak_7_days',
        badgeTitle: t('milestones.items.streak_7_days.badgeTitle'),
        subtitle: t('milestones.items.streak_7_days.subtitle'),
        category: 'Consistency',
        description: t('milestones.items.streak_7_days.description'),
        currentValue: Math.min(7, bestStreak),
        targetValue: 7,
        progressPercent: pct(Math.min(7, bestStreak), 7),
        progressText: t('milestones.items.streak_7_days.progressText', {
          done: Math.min(7, bestStreak),
        }),
        completed: bestStreak >= 7,
        unlockedAtLabel: bestStreak >= 7 ? achievedStr : null,
        icon: Flame,
      },
      {
        id: 'master_of_vocabulary',
        badgeTitle: t('milestones.items.master_of_vocabulary.badgeTitle'),
        subtitle: t('milestones.items.master_of_vocabulary.subtitle'),
        category: 'Vocabulary',
        description: t('milestones.items.master_of_vocabulary.description'),
        currentValue: vocabCompleted ? 12 : masteredFlashcardsCount,
        targetValue: 12,
        progressPercent: vocabProgressPct,
        progressText:
          maxLexicalBand >= 7.5
            ? t('milestones.items.master_of_vocabulary.progressLexical', {
                band: maxLexicalBand.toFixed(1),
              })
            : t('milestones.items.master_of_vocabulary.progressCards', {
                done: Math.min(12, masteredFlashcardsCount),
              }),
        completed: vocabCompleted,
        unlockedAtLabel: vocabCompleted ? achievedStr : null,
        icon: BookOpen,
      },
      {
        id: 'target_band_unlocked',
        badgeTitle: t('milestones.items.target_band_unlocked.badgeTitle', {
          band: targetBand.toFixed(1),
        }),
        subtitle: t('milestones.items.target_band_unlocked.subtitle'),
        category: 'Band Goal',
        description: t('milestones.items.target_band_unlocked.description', {
          band: targetBand.toFixed(1),
        }),
        currentValue: bestBand,
        targetValue: targetBand,
        progressPercent:
          bestBand >= targetBand
            ? 100
            : bestBand > 0
            ? Math.min(95, Math.round((bestBand / targetBand) * 100))
            : 0,
        progressText:
          bestBand > 0
            ? t('milestones.items.target_band_unlocked.progressPeak', {
                best: bestBand.toFixed(1),
                target: targetBand.toFixed(1),
              })
            : t('milestones.items.target_band_unlocked.progressZero', {
                target: targetBand.toFixed(1),
              }),
        completed: bestBand >= targetBand,
        unlockedAtLabel: bestBand >= targetBand ? formatDate(targetAchievedDate) : null,
        icon: Target,
      },
      {
        id: 'ielts_scholar_25',
        badgeTitle: t('milestones.items.ielts_scholar_25.badgeTitle'),
        subtitle: t('milestones.items.ielts_scholar_25.subtitle'),
        category: 'Writing',
        description: t('milestones.items.ielts_scholar_25.description'),
        currentValue: Math.min(25, essaysCount),
        targetValue: 25,
        progressPercent: pct(Math.min(25, essaysCount), 25),
        progressText: t('milestones.items.ielts_scholar_25.progressText', {
          done: Math.min(25, essaysCount),
        }),
        completed: essaysCount >= 25,
        unlockedAtLabel: essaysCount >= 25 ? formatDate(sortedSubs[24]?.createdAt) : null,
        icon: Trophy,
      },
    ];

    const completed = list.filter((m) => m.completed).length;
    const locked = list.filter((m) => !m.completed);
    const upcoming =
      [...locked].sort((a, b) => b.progressPercent - a.progressPercent)[0] ?? null;

    return {
      milestones: list,
      completedCount: completed,
      nextMilestone: upcoming,
    };
  }, [submissions, speakingSessions, errorJournal, flashcards, userProfile, longestStreak, intlLocale, t]);

  const filteredMilestones = useMemo(() => {
    if (filter === 'completed') return milestones.filter((m) => m.completed);
    if (filter === 'locked') return milestones.filter((m) => !m.completed);
    return milestones;
  }, [milestones, filter]);

  const lockedCount = milestones.length - completedCount;

  return (
    <section
      aria-label={t('milestones.sectionAria')}
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 liquid-glass-interactive"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-600 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900">
              {t('milestones.title')}
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {t('milestones.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="text-xs font-mono tabular-nums text-slate-600">
            {t('milestones.unlockedLabel')}{' '}
            <span className="font-bold text-slate-900">
              {completedCount}/{milestones.length}
            </span>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: t('milestones.filterAll', { count: milestones.length }) },
                { id: 'completed', label: t('milestones.filterCompleted', { count: completedCount }) },
                { id: 'locked', label: t('milestones.filterLocked', { count: lockedCount }) },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={filter === tab.id}
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Next Upcoming Milestone Spotlight */}
      {nextMilestone && (
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-4 liquid-glass-interactive">
          <div className="space-y-1 min-w-0">
            <p className="text-xs text-slate-500 flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              <span>{t('milestones.nextSpotlightLabel')}</span>
              <span aria-hidden="true">·</span>
              <span>{t(`milestones.categories.${nextMilestone.category}`)}</span>
            </p>
            <p className="text-sm font-semibold text-slate-900">
              {nextMilestone.badgeTitle} — {nextMilestone.subtitle}
            </p>
            <p className="text-xs text-slate-600">{nextMilestone.description}</p>
          </div>

          <div className="sm:w-52 shrink-0 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="text-slate-600">{nextMilestone.progressText}</span>
              <span className="font-bold text-blue-700">{nextMilestone.progressPercent}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200/80 overflow-hidden">
              <div
                className="h-full rounded-full bg-blue-700 liquid-progress-fill transition-all"
                style={{ width: `${nextMilestone.progressPercent}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Connected Milestone Timeline */}
      {filteredMilestones.length === 0 ? (
        <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-lg space-y-2">
          <p className="text-sm font-medium text-slate-800">
            {filter === 'completed'
              ? t('milestones.emptyCompleted')
              : t('milestones.emptyAllDone')}
          </p>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className="inline-flex items-center px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer whitespace-nowrap"
          >
            {t('milestones.showAllBtn')}
          </button>
        </div>
      ) : (
        <div className="relative space-y-0">
          {filteredMilestones.map((item, idx) => {
            const Icon = item.icon;
            const isLast = idx === filteredMilestones.length - 1;
            const isNext = nextMilestone?.id === item.id;

            return (
              <div key={item.id} className="relative flex items-stretch gap-4 pb-4 last:pb-0">
                {/* Spine Column */}
                <div className="flex flex-col items-center shrink-0 w-9">
                  <div
                    className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 z-10 ${
                      item.completed
                        ? 'bg-emerald-600 border-emerald-700 text-white'
                        : isNext
                        ? 'bg-blue-50 border-blue-400 text-blue-700'
                        : 'bg-slate-100 border-slate-200 text-slate-400'
                    }`}
                  >
                    {item.completed ? (
                      <Icon className="w-4 h-4" />
                    ) : isNext ? (
                      <Icon className="w-4 h-4" />
                    ) : (
                      <Lock className="w-4 h-4" />
                    )}
                  </div>
                  {!isLast && (
                    <div
                      className={`w-0.5 flex-1 my-1 ${
                        item.completed ? 'bg-emerald-300' : 'bg-slate-200'
                      }`}
                    />
                  )}
                </div>

                {/* Milestone Row Card */}
                <div
                  className={`flex-1 min-w-0 rounded-xl border p-4 space-y-2.5 liquid-glass-interactive transition-colors ${
                    item.completed
                      ? 'bg-emerald-50/35 border-emerald-200/90'
                      : isNext
                      ? 'bg-blue-50/25 border-blue-200'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>{t(`milestones.categories.${item.category}`)}</span>
                        <span aria-hidden="true">·</span>
                        {item.completed ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            {t('milestones.statusCompleted')}
                            {item.unlockedAtLabel ? ` (${item.unlockedAtLabel})` : ''}
                          </span>
                        ) : isNext ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-blue-700">
                            <Target className="w-3.5 h-3.5 shrink-0" />
                            {t('milestones.statusNext')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-slate-500">
                            <Lock className="w-3 h-3 shrink-0" />
                            {t('milestones.statusLocked')}
                          </span>
                        )}
                      </div>
                      <h3
                        className={`text-sm font-semibold mt-0.5 ${
                          item.completed ? 'text-slate-900' : 'text-slate-800'
                        }`}
                      >
                        {item.badgeTitle}{' '}
                        <span className="font-normal text-slate-500">· {item.subtitle}</span>
                      </h3>
                    </div>

                    <div className="flex items-center gap-2.5 font-mono tabular-nums text-xs shrink-0">
                      <span className="text-slate-600">{item.progressText}</span>
                      <span
                        className={`font-bold ${
                          item.completed
                            ? 'text-emerald-700'
                            : isNext
                            ? 'text-blue-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {item.progressPercent}%
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>

                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full liquid-progress-fill transition-all ${
                        item.completed
                          ? 'bg-emerald-600'
                          : isNext
                          ? 'bg-blue-700'
                          : 'bg-slate-400'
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
