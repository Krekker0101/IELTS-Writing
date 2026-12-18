import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarCheck,
  Clock,
  Compass,
  FileEdit,
  Flame,
  Layers,
  MessageSquare,
  Mic,
  RefreshCw,
  Target,
  X,
} from 'lucide-react';
import type {
  CoachPersona,
  DailyTip,
  DraftEntry,
  ErrorJournalEntry,
  LeaderboardEntry,
  MockTest,
  SpeakingSessionRecord,
  Submission,
  UserProfile,
  UserStudyPlanState,
  WritingTask,
} from '../types/ielts';
import { getIntlLocale } from '../i18n';
import { authorizedFetch } from '../utils/apiFetch';
import type { AppRoute } from './SidebarNav';
import { AchievementsSection } from './AchievementsSection';
import { CoachMascot, CoachPersonaFan } from './CoachMascot';
import { DailyGoalReminderBanner } from './DailyGoalReminderBanner';
import { DailyGoalTracker } from './DailyGoalTracker';
import { DailyTipCard } from './DailyTipCard';
import { GlobalLeaderboard } from './GlobalLeaderboard';
import type { EvaluatedAchievement } from '../utils/achievements';
import { getLevelProgress } from '../utils/levelSystem';
import {
  buildFourSkillSchedule,
  buildStudyPlanStateFromProfile,
  computeLocalStreakAndXp,
  daysBetweenToday,
  type SkillKey,
} from '../utils/localStudyPlan';
import { generateAdaptiveStudyPlan } from '../utils/studyPlanGenerator';

interface HomeViewProps {
  submissions: Submission[];
  speakingSessions: SpeakingSessionRecord[];
  errorJournal: ErrorJournalEntry[];
  tasks: WritingTask[];
  mockTests?: MockTest[];
  drafts?: Record<string, DraftEntry>;
  userProfile: UserProfile;
  studyPlan?: UserStudyPlanState | null;
  leaderboard?: LeaderboardEntry[];
  dailyTip?: DailyTip | null;
  feedbackLanguage?: 'ru' | 'en';
  achievements?: EvaluatedAchievement[];
  onDailyTipUpdated?: (tip: DailyTip) => void;
  onRecordLocalActivity?: (isoTimestamp: string) => void;
  onNavigate: (route: AppRoute) => void;
  onOpenSubmission: (submission: Submission) => void;
  onOpenSpeakingSession: (session: SpeakingSessionRecord) => void;
  onStartTask: (task: WritingTask) => void;
  onStartMock?: (mock: MockTest) => void;
  onResumeDraft?: (draftKey: string) => void;
  onViewWeakPoints?: () => void;
  onUpdateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  onStudyPlanUpdated?: (plan: UserStudyPlanState, userProfile: UserProfile) => void;
  onOpenDiagnosticWizard?: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  submissions,
  speakingSessions,
  errorJournal,
  tasks,
  mockTests = [],
  drafts = {},
  userProfile,
  studyPlan = null,
  leaderboard,
  dailyTip = null,
  feedbackLanguage = 'ru',
  achievements = [],
  onDailyTipUpdated,
  onRecordLocalActivity,
  onNavigate,
  onOpenSubmission,
  onOpenSpeakingSession,
  onStartTask,
  onStartMock,
  onResumeDraft,
  onViewWeakPoints,
  onUpdateProfile,
  onStudyPlanUpdated,
  onOpenDiagnosticWizard,
}) => {
  const { t, i18n } = useTranslation();
  const intlLocale = getIntlLocale(i18n.language);

  const latestSubmission = submissions[0];
  const latestWritingBand = latestSubmission
    ? latestSubmission.overallWritingBand ??
      latestSubmission.task2?.revisions[latestSubmission.task2.revisions.length - 1]?.evaluation.taskBand ??
      latestSubmission.task1?.revisions[latestSubmission.task1.revisions.length - 1]?.evaluation.taskBand
    : null;

  const latestSpeaking = speakingSessions[0];
  const activeErrors = errorJournal.filter((e) => !e.mastered);
  const topWeakness = activeErrors[0];

  const recommendedTask = (() => {
    if (!latestSubmission) {
      return tasks.find((tk) => tk.id === 'acad-t1-line-energy') ?? tasks[0];
    }
    if (latestSubmission.task1 && !latestSubmission.task2) {
      return tasks.find((tk) => tk.taskNumber === 2 && tk.format === latestSubmission.format) ?? tasks[0];
    }
    return tasks.find((tk) => tk.id === 'acad-t1-maps-mapledurham') ?? tasks[0];
  })();

  const featuredMock = useMemo(
    () => mockTests.find((m) => m.format === userProfile.format) ?? mockTests[0] ?? null,
    [mockTests, userProfile.format]
  );

  const latestDraftInfo = useMemo(() => {
    const entries = Object.values(drafts)
      .filter((d) => d.task1Text.trim().length > 0 || d.task2Text.trim().length > 0)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    for (const draft of entries) {
      let title = draft.bookmarkTitle || '';
      let canResume = false;
      if (draft.key.startsWith('mock_')) {
        const mock = mockTests.find((m) => m.id === draft.key.slice('mock_'.length));
        if (mock) {
          title = title || mock.title;
          canResume = true;
        }
      } else if (draft.key.startsWith('task_')) {
        const task = tasks.find((tk) => tk.id === draft.key.slice('task_'.length));
        if (task) {
          title = title || task.title;
          canResume = true;
        }
      }

      if (canResume) {
        const countWords = (txt: string) => (txt.trim() ? txt.trim().split(/\s+/).length : 0);
        const totalWords = countWords(draft.task1Text) + countWords(draft.task2Text);
        return {
          key: draft.key,
          title,
          totalWords,
          updatedAt: draft.updatedAt,
        };
      }
    }
    return null;
  }, [drafts, mockTests, tasks]);

  const writingActions = useMemo(
    () => [
      {
        id: 'mock' as AppRoute,
        title: t('home.writingActions.mockTitle'),
        meta: t('home.writingActions.mockMeta'),
        description: t('home.writingActions.mockDesc'),
        icon: Clock,
        accent: 'bg-blue-700 text-white',
        cta: t('home.writingActions.mockCta'),
      },
      {
        id: 'practice1' as AppRoute,
        title: t('home.writingActions.t1Title'),
        meta: t('home.writingActions.t1Meta'),
        description: t('home.writingActions.t1Desc'),
        icon: Layers,
        accent: 'bg-slate-900 text-white',
        cta: t('home.writingActions.t1Cta'),
      },
      {
        id: 'practice2' as AppRoute,
        title: t('home.writingActions.t2Title'),
        meta: t('home.writingActions.t2Meta'),
        description: t('home.writingActions.t2Desc'),
        icon: BookOpen,
        accent: 'bg-slate-900 text-white',
        cta: t('home.writingActions.t2Cta'),
      },
      {
        id: 'topics' as AppRoute,
        title: t('home.writingActions.topicsTitle'),
        meta: t('home.writingActions.topicsMeta'),
        description: t('home.writingActions.topicsDesc'),
        icon: FileEdit,
        accent: 'bg-slate-900 text-white',
        cta: t('home.writingActions.topicsCta'),
      },
    ],
    [t]
  );

  const speakingActions = useMemo(
    () => [
      {
        id: 'speaking' as AppRoute,
        title: t('home.speakingActions.speakingTitle'),
        meta: t('home.speakingActions.speakingMeta'),
        description: t('home.speakingActions.speakingDesc'),
        icon: Mic,
        accent: 'bg-[var(--color-action)] text-white',
        cta: t('home.speakingActions.speakingCta'),
      },
      {
        id: 'coach' as AppRoute,
        title: t('home.speakingActions.coachTitle'),
        meta: t('home.speakingActions.coachMeta'),
        description: t('home.speakingActions.coachDesc'),
        icon: MessageSquare,
        accent: 'bg-slate-900 text-white',
        cta: t('home.speakingActions.coachCta'),
      },
      {
        id: 'study-plan' as AppRoute,
        title: t('home.speakingActions.planTitle'),
        meta: t('home.speakingActions.planMeta', { mins: userProfile.dailyGoalMinutes }),
        description: t('home.speakingActions.planDesc'),
        icon: CalendarCheck,
        accent: 'bg-slate-100 text-slate-800 border border-slate-200',
        cta: t('home.speakingActions.planCta'),
      },
    ],
    [t, userProfile.dailyGoalMinutes]
  );

  const handleSelectPersona = (persona: CoachPersona) => {
    onUpdateProfile({ coachPersona: persona });
  };

  const [planState, setPlanState] = useState<UserStudyPlanState>(() =>
    buildStudyPlanStateFromProfile(userProfile, studyPlan)
  );
  const planRef = useRef<UserStudyPlanState>(planState);
  planRef.current = planState;

  React.useEffect(() => {
    setPlanState(buildStudyPlanStateFromProfile(userProfile, studyPlan));
  }, [studyPlan, userProfile]);

  const todayPlan = useMemo(() => {
    const days = buildFourSkillSchedule(planState, 1);
    return days[0] ?? null;
  }, [planState, i18n.language]);

  const applyPlanUpdate = (updater: (prev: UserStudyPlanState) => UserStudyPlanState) => {
    const prevSnapshot = planRef.current;
    const prevStats = computeLocalStreakAndXp(prevSnapshot);
    const next = { ...updater(prevSnapshot), updatedAt: new Date().toISOString() };
    planRef.current = next;
    setPlanState(next);

    const nextStats = computeLocalStreakAndXp(next);
    const deltaXp = Math.max(0, nextStats.xp - prevStats.xp);

    void authorizedFetch('/api/study-plan', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        completedTasks: next.completedTasks,
        ...(deltaXp > 0 ? { earnedXpDelta: deltaXp } : {}),
        ...(nextStats.streakDays > 0 ? { streakDaysHint: nextStats.streakDays } : {}),
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { plan?: UserStudyPlanState; userProfile?: UserProfile } | null) => {
        if (data?.plan && data?.userProfile) {
          onStudyPlanUpdated?.(data.plan, data.userProfile);
        }
      })
      .catch(() => {});
  };

  const handleToggleTodaySkill = (taskKey: string) => {
    const willComplete = !planRef.current.completedTasks[taskKey];
    applyPlanUpdate((prev) => ({
      ...prev,
      completedTasks: {
        ...prev.completedTasks,
        [taskKey]: !prev.completedTasks[taskKey],
      },
    }));
    if (willComplete) {
      onRecordLocalActivity?.(new Date().toISOString());
    }
  };

  const handleCompleteAllToday = () => {
    if (!todayPlan) return;
    const keys: SkillKey[] = ['listening', 'reading', 'writing', 'speaking'];
    applyPlanUpdate((prev) => {
      const nextTasks = { ...prev.completedTasks };
      for (const k of keys) {
        nextTasks[todayPlan.skills[k].taskKey] = true;
      }
      return { ...prev, completedTasks: nextTasks };
    });
    onRecordLocalActivity?.(new Date().toISOString());
  };

  const [recalculatingFocus, setRecalculatingFocus] = useState(false);

  const handleRecalculateFocus = async () => {
    if (recalculatingFocus) return;
    setRecalculatingFocus(true);
    try {
      const res = await authorizedFetch('/api/study-plan/recalculate', { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as {
          plan?: UserStudyPlanState;
          userProfile?: UserProfile;
        };
        if (data.plan) {
          planRef.current = data.plan;
          setPlanState(data.plan);
        }
        if (data.plan && data.userProfile) {
          onStudyPlanUpdated?.(data.plan, data.userProfile);
        }
      }
    } catch {
      // ignore transient network failure; keep local preview
    } finally {
      setRecalculatingFocus(false);
    }
  };

  const levelInfo = getLevelProgress(userProfile.xp);
  const aiAnalysis = planState.aiAnalysis;
  const daysToExam = daysBetweenToday(planState.examDate);

  const examCountdown = useMemo(() => {
    const rawDate =
      userProfile.examDate && /^\d{4}-\d{2}-\d{2}$/.test(userProfile.examDate)
        ? userProfile.examDate
        : planState.examDate && /^\d{4}-\d{2}-\d{2}$/.test(planState.examDate)
        ? planState.examDate
        : null;
    if (!rawDate) return null;
    const [y, m, d] = rawDate.split('-').map(Number);
    if (!y || !m || !d) return null;
    const now = new Date();
    const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const targetUtc = Date.UTC(y, m - 1, d);
    const daysLeft = Math.max(0, Math.ceil((targetUtc - todayUtc) / 86_400_000));
    const formattedDate = new Date(targetUtc).toLocaleDateString(intlLocale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    return { rawDate, daysLeft, formattedDate };
  }, [userProfile.examDate, planState.examDate, intlLocale]);

  const activeAdaptiveFocus = useMemo(() => {
    if (planState.adaptiveFocus) return planState.adaptiveFocus;
    return generateAdaptiveStudyPlan({
      currentPlan: planState,
      userProfile,
      submissions,
      speakingSessions,
      errorJournal,
      triggerSource: 'manual_recalculate',
    }).summary;
  }, [planState, userProfile, submissions, speakingSessions, errorJournal, i18n.language]);

  return (
    <div className="max-w-[1160px] mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-6 sm:space-y-8">
      {/* Exam Countdown Banner */}
      {examCountdown && (
        <section
          aria-label={t('home.examCountdownAria')}
          className="bg-white border border-slate-200 rounded-2xl px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 liquid-glass-interactive"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-slate-900 text-white flex flex-col items-center justify-center shrink-0">
              <span className="text-base font-extrabold font-mono tabular-nums leading-none">
                {examCountdown.daysLeft}
              </span>
              <span className="text-[9px] uppercase tracking-wider text-slate-300 mt-0.5">
                {t('home.daysUnitShort')}
              </span>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-bold text-slate-900 text-sm">
                  {examCountdown.daysLeft === 0
                    ? t('home.examTodayTitle')
                    : t('home.examDaysLeftTitle', { days: examCountdown.daysLeft })}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums font-medium text-slate-700">
                  {examCountdown.formattedDate}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                {t('home.targetAndPace', {
                  band: userProfile.targetBand.toFixed(1),
                  mins: userProfile.dailyGoalMinutes,
                })}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('study-plan')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl whitespace-nowrap cursor-pointer"
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              {t('home.studyPlanBtn')}
            </button>
            <button
              type="button"
              onClick={() => (onOpenDiagnosticWizard ? onOpenDiagnosticWizard() : onNavigate('settings'))}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl whitespace-nowrap cursor-pointer"
            >
              {t('home.changeDateBtn')}
            </button>
          </div>
        </section>
      )}

      {/* Top Dashboard XP & Level Progress Bar */}
      <section
        aria-label={t('home.xpSectionAria')}
        className="bg-white border border-slate-200 rounded-2xl px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 liquid-glass-interactive"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FF4B3A] text-white flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-bold text-slate-900 text-sm">
                {t('home.levelHeader', { level: levelInfo.level, title: levelInfo.title })}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{levelInfo.subtitle}</span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              {t('home.xpSummaryLine', {
                total: levelInfo.totalXp,
                next: levelInfo.level + 1,
                remaining: levelInfo.xpRemaining,
              })}
            </p>
          </div>
        </div>

        <div className="flex-1 md:max-w-sm space-y-1.5">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="font-semibold text-slate-700">
              {levelInfo.xpIntoLevel} / {levelInfo.xpRequiredForLevel} XP
            </span>
            <span className="font-bold text-[var(--color-action-text)]">{levelInfo.progressPercent}%</span>
          </div>
          <div
            className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-200/70"
            role="progressbar"
            aria-valuenow={levelInfo.progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t('home.xpBarAria')}
          >
            <div
              className="h-full bg-[#FF4B3A] rounded-full transition-all duration-300"
              style={{ width: `${levelInfo.progressPercent}%` }}
            />
          </div>
        </div>
      </section>

      {/* Quick Actions Row below Main Dashboard Header */}
      <section aria-label={t('home.quickActionsLabel')} className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {t('home.quickActionsLabel')}
          </span>
          <span className="text-[11px] text-slate-500">
            {t('home.quickActionsSubtitle')}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Start Mock Test */}
          <button
            type="button"
            onClick={() => {
              if (featuredMock && onStartMock) {
                onStartMock(featuredMock);
              } else {
                onNavigate('mock');
              }
            }}
            className="group w-full text-left bg-white border border-slate-200 rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer liquid-glass-interactive liquid-glass-clickable"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-blue-700 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Clock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 group-hover:text-blue-700 transition-colors truncate">
                  {t('home.startMockTitle')}
                </p>
                <p className="text-xs text-slate-500 truncate">
                  {featuredMock
                    ? t('home.formatMinutesMeta', {
                        format: featuredMock.format === 'academic' ? 'Academic' : 'General',
                        mins: featuredMock.totalMinutes,
                      })
                    : t('home.startMockFallback')}
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-700 group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>

          {/* Continue Last Draft */}
          <button
            type="button"
            disabled={!latestDraftInfo || !onResumeDraft}
            aria-disabled={!latestDraftInfo || !onResumeDraft}
            onClick={() => {
              if (latestDraftInfo && onResumeDraft) {
                onResumeDraft(latestDraftInfo.key);
              }
            }}
            className={`group w-full text-left bg-white border border-slate-200 rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3 liquid-glass-interactive ${
              latestDraftInfo && onResumeDraft
                ? 'liquid-glass-clickable cursor-pointer'
                : 'opacity-70 cursor-not-allowed'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  latestDraftInfo
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-400 border border-slate-200'
                }`}
              >
                <FileEdit className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p
                  className={`text-sm font-bold truncate transition-colors ${
                    latestDraftInfo
                      ? 'text-slate-900 group-hover:text-[var(--color-action-text)]'
                      : 'text-slate-600'
                  }`}
                >
                  {t('home.continueDraftTitle')}
                </p>
                <p className="text-xs text-slate-500 truncate">
                  {latestDraftInfo
                    ? t('home.draftWordsMeta', {
                        title: latestDraftInfo.title,
                        words: latestDraftInfo.totalWords,
                      })
                    : t('home.noActiveDrafts')}
                </p>
              </div>
            </div>
            <ArrowRight
              className={`w-4 h-4 shrink-0 transition-all ${
                latestDraftInfo
                  ? 'text-slate-400 group-hover:text-[var(--color-action-text)] group-hover:translate-x-0.5'
                  : 'text-slate-300'
              }`}
            />
          </button>

          {/* View Weak Points */}
          <button
            type="button"
            onClick={() => {
              if (onViewWeakPoints) {
                onViewWeakPoints();
              } else {
                onNavigate('progress');
              }
            }}
            className="group w-full text-left bg-white border border-slate-200 rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer liquid-glass-interactive liquid-glass-clickable"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#FF4B3A] text-white flex items-center justify-center shrink-0 shadow-xs">
                <Target className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 group-hover:text-[var(--color-action-text)] transition-colors truncate">
                  {t('home.viewWeakPointsTitle')}
                </p>
                <p className="text-xs text-slate-500 truncate">
                  {topWeakness
                    ? t('home.weakPointsCount', {
                        count: activeErrors.length,
                        rule: topWeakness.subRule,
                      })
                    : t('home.weakPointsFallback')}
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[var(--color-action-text)] group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>
        </div>
      </section>

      {/* Personalized AI Diagnostic & Roadmap Strip */}
      <section
        aria-label={t('home.diagnosticBannerAria')}
        className="bg-slate-950 text-white rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 border border-slate-800"
      >
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-400 font-semibold font-mono tabular-nums">
            <Compass className="w-3.5 h-3.5 shrink-0" />
            <span className="font-sans">
              {t('home.routeBannerLabel', {
                format: planState.format === 'academic' ? 'Academic' : 'General',
              })}
            </span>
            <span className="text-slate-400">{t('home.routeMetaDays', { days: daysToExam })}</span>
            <span className="text-slate-400">
              {t('home.routeMetaStats', {
                essays: activeAdaptiveFocus.submissionsAnalyzed,
                speaking: activeAdaptiveFocus.speakingSessionsAnalyzed,
                errors: activeAdaptiveFocus.activeErrorsCount,
              })}
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold leading-snug">
            {activeAdaptiveFocus.headline}
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed max-w-3xl">
            {activeAdaptiveFocus.rationale}
            {activeAdaptiveFocus.topErrorTrends[0]
              ? ` ${t('home.priorityTrend', { rule: activeAdaptiveFocus.topErrorTrends[0].subRule })}`
              : aiAnalysis
              ? ` ${t('home.startFocus', {
                  title: aiAnalysis.topPriorities[0]?.title ?? t('home.balanceLRWS'),
                })}`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleRecalculateFocus}
            disabled={recalculatingFocus}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-white/10 hover:bg-white/20 disabled:opacity-60 border border-white/15 rounded-xl whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${recalculatingFocus ? 'animate-spin' : ''}`} />
            {recalculatingFocus ? t('home.recalculating') : t('home.recalcFocusBtn')}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('study-plan')}
            className="px-4 py-2 text-xs font-semibold text-slate-900 bg-white hover:bg-slate-100 rounded-xl whitespace-nowrap cursor-pointer"
          >
            {t('home.openPlanScheduleBtn')}
          </button>
          {onOpenDiagnosticWizard && (
            <button
              type="button"
              onClick={onOpenDiagnosticWizard}
              className="px-4 py-2 text-xs font-semibold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-xl whitespace-nowrap cursor-pointer"
            >
              {t('home.reassessLevelBtn')}
            </button>
          )}
        </div>
      </section>

      {/* 8 PM Evening Reminder Alert if Daily Goal Incomplete */}
      {todayPlan && (
        <DailyGoalReminderBanner
          todayPlan={todayPlan}
          onOpenStudyPlan={() => onNavigate('study-plan')}
          onCompleteAllToday={handleCompleteAllToday}
          onStartQuickPractice={() =>
            onNavigate(
              !todayPlan.skills.writing.completed
                ? 'practice2'
                : !todayPlan.skills.speaking.completed
                ? 'speaking'
                : 'study-plan'
            )
          }
        />
      )}

      {/* Daily Goal Tracker: Remaining Minutes & Celebration */}
      {todayPlan && (
        <DailyGoalTracker
          todayPlan={todayPlan}
          onToggleSkill={handleToggleTodaySkill}
          onCompleteAllToday={handleCompleteAllToday}
          onOpenStudyPlan={() => onNavigate('study-plan')}
          reducedMotion={userProfile.reducedMotion}
        />
      )}

      {/* AI Tip of the Day from ErrorJournal */}
      <DailyTipCard
        dailyTip={dailyTip}
        errorJournal={errorJournal}
        feedbackLanguage={feedbackLanguage}
        onDailyTipUpdated={(tip) => onDailyTipUpdated?.(tip)}
        onNavigate={onNavigate}
      />

      {/* Dismissible Coach Banner with Architectural Split */}
      {userProfile.showHeroBanner ? (
        <section className="space-y-6">
          <div className="relative editorial-hero-stage rounded-2xl px-6 py-8 sm:px-9 sm:py-10 overflow-hidden">
            <button
              type="button"
              onClick={() => onUpdateProfile({ showHeroBanner: false })}
              className="absolute top-4 right-4 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              {t('home.hideBannerBtn')}
            </button>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-8 space-y-4">
                <h1 className="text-2xl sm:text-4xl font-extrabold text-slate-950 tracking-tight text-balance pr-16 sm:pr-0">
                  {t('home.heroMeetTitle')}
                </h1>

                <div className="space-y-1">
                  <p className="text-base sm:text-lg font-bold text-slate-900">
                    {t('home.heroReadyTitle')}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-600 max-w-xl">
                    {t('home.heroReadySub')}
                  </p>
                </div>

                <div className="pt-1 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigate('coach')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[var(--color-action)] rounded-xl hover:bg-[var(--color-action-hover)] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4" />
                    {t('home.talkToCoachBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('speaking')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:border-slate-300 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Mic className="w-4 h-4 text-[var(--color-action-text)]" />
                    {t('home.speakingMockBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('mock')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:border-slate-300 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Clock className="w-4 h-4 text-blue-700" />
                    {t('home.writingMockBtn')}
                  </button>
                </div>
              </div>

              <div className="lg:col-span-4 flex justify-center lg:justify-end">
                <CoachMascot
                  state="idle"
                  persona={userProfile.coachPersona}
                  size="lg"
                  reducedMotion={userProfile.reducedMotion}
                />
              </div>
            </div>
          </div>

          {/* Interactive Persona Selector */}
          <div className="space-y-3">
            <div className="text-center">
              <h2 className="text-2xl font-bold text-slate-900">
                {t('home.personaTitle')}
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                {t('home.personaSubtitle')}
              </p>
            </div>
            <CoachPersonaFan
              selected={userProfile.coachPersona}
              onSelect={handleSelectPersona}
              reducedMotion={userProfile.reducedMotion}
            />
          </div>
        </section>
      ) : (
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200 rounded-2xl p-5 liquid-glass-interactive">
          <div className="flex items-center gap-4">
            <CoachMascot
              state="idle"
              persona={userProfile.coachPersona}
              size="sm"
              reducedMotion={userProfile.reducedMotion}
            />
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                {t('home.compactBrandTitle')}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {t('home.compactSubtitle', {
                  band: userProfile.targetBand.toFixed(1),
                  days: userProfile.streakDays,
                  xp: userProfile.xp,
                })}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onUpdateProfile({ showHeroBanner: true })}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
            >
              {t('home.showCoachBannerBtn')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('coach')}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[var(--color-action)] rounded-lg hover:bg-[var(--color-action-hover)] cursor-pointer"
            >
              {t('home.openCoachBtn')}
            </button>
          </div>
        </section>
      )}

      {/* Speaking & AI Coach Section */}
      <section aria-label={t('home.speakingSectionAria')} className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{t('home.speakingSectionTitle')}</h2>
            <p className="text-xs text-slate-500">
              {t('home.speakingSectionSub')}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {speakingActions.map((action) => {
            const Icon = action.icon;
            return (
              <div
                key={action.id}
                onClick={() => onNavigate(action.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onNavigate(action.id);
                  }
                }}
                className="group bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between liquid-glass-interactive liquid-glass-clickable cursor-pointer"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500 mb-1">{action.meta}</p>
                      <h3 className="text-base font-bold text-slate-900 group-hover:text-[var(--color-action-text)] transition-colors">
                        {action.title}
                      </h3>
                    </div>
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${action.accent}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>
                  <p className="mt-2.5 text-xs text-slate-600 leading-relaxed">
                    {action.description}
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 group-hover:text-[var(--color-action-text)]">
                    {action.cta}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-[var(--color-action-text)] transition-transform group-hover:translate-x-0.5" />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Writing Actions Grid */}
      <section aria-label={t('home.writingSectionAria')} className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{t('home.writingSectionTitle')}</h2>
          <p className="text-xs text-slate-500">
            {t('home.writingSectionSub')}
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {writingActions.map((action) => {
            const Icon = action.icon;
            return (
              <div
                key={action.id}
                onClick={() => onNavigate(action.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onNavigate(action.id);
                  }
                }}
                className="group bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between liquid-glass-interactive liquid-glass-clickable cursor-pointer"
              >
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs text-slate-500 mb-1">{action.meta}</p>
                      <h3 className="text-lg font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                        {action.title}
                      </h3>
                    </div>
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${action.accent}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>
                  <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
                    {action.description}
                  </p>
                </div>

                <div className="mt-5 pt-3.5 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-semibold text-blue-700 group-hover:text-blue-800">
                    {action.cta}
                  </span>
                  <ArrowRight className="w-4 h-4 text-blue-700 transition-transform group-hover:translate-x-0.5" />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Summary Strip Below Primary Actions */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-1">
        {/* Latest Result (Writing or Speaking) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between liquid-glass-interactive">
          <div>
            <p className="text-xs font-medium text-slate-500">{t('home.latestResultTitle')}</p>
            {latestSpeaking && (!latestSubmission || latestSpeaking.createdAt >= latestSubmission.updatedAt) ? (
              <>
                <div className="mt-2 flex items-baseline gap-2.5">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    Band {latestSpeaking.evaluation.speakingBand.toFixed(1)}
                  </span>
                  <span className="text-xs text-[var(--color-action-text)] font-medium">
                    {latestSpeaking.isFullMock
                      ? t('home.speakingFullMockTag')
                      : t('home.speakingPartTag', { part: latestSpeaking.part ?? 1 })}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-slate-700 line-clamp-2">{latestSpeaking.title}</p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {t('home.platformEstimateDate', {
                    date: new Date(latestSpeaking.createdAt).toLocaleDateString(intlLocale),
                  })}
                </p>
              </>
            ) : latestSubmission ? (
              <>
                <div className="mt-2 flex items-baseline gap-2.5">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    Band {latestWritingBand?.toFixed(1) ?? '—'}
                  </span>
                  <span className="text-xs text-blue-700 font-medium">
                    {latestSubmission.overallWritingBand !== undefined
                      ? t('home.writingMockTag')
                      : t('home.writingPracticeTag')}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-slate-700 line-clamp-2">
                  {latestSubmission.mockTestTitle ??
                    latestSubmission.task2?.taskTitle ??
                    latestSubmission.task1?.taskTitle}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {t('home.platformEstimateDate', {
                    date: new Date(latestSubmission.updatedAt).toLocaleDateString(intlLocale),
                  })}
                </p>
              </>
            ) : (
              <div className="mt-2">
                <p className="text-sm text-slate-700 font-medium">{t('home.noSessionsTitle')}</p>
                <p className="text-xs text-slate-500 mt-1">
                  {t('home.noSessionsDesc')}
                </p>
              </div>
            )}
          </div>
          {latestSpeaking && (!latestSubmission || latestSpeaking.createdAt >= latestSubmission.updatedAt) ? (
            <button
              type="button"
              onClick={() => onOpenSpeakingSession(latestSpeaking)}
              className="mt-4 text-left text-xs font-semibold text-[var(--color-action-text)] hover:underline cursor-pointer"
            >
              {t('home.openSpeakingReport')}
            </button>
          ) : latestSubmission ? (
            <button
              type="button"
              onClick={() => onOpenSubmission(latestSubmission)}
              className="mt-4 text-left text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              {t('home.openWritingReport')}
            </button>
          ) : null}
        </div>

        {/* Progress & Streak */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between liquid-glass-interactive">
          <div>
            <p className="text-xs font-medium text-slate-500">{t('home.progressAndConsistency')}</p>
            <div className="mt-2 grid grid-cols-3 gap-3">
              <div>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  {submissions.length + speakingSessions.length}
                </p>
                <p className="text-[11px] text-slate-500">{t('home.sessionsLabel')}</p>
              </div>
              <div>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 inline-flex items-center gap-1">
                  <Flame className="w-4 h-4 text-[#FF4B3A]" />
                  {userProfile.streakDays}
                </p>
                <p className="text-[11px] text-slate-500">{t('home.streakDaysShort')}</p>
              </div>
              <div>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  {activeErrors.length}
                </p>
                <p className="text-[11px] text-slate-500">{t('home.growthZonesLabel')}</p>
              </div>
            </div>
            {topWeakness ? (
              <p className="mt-3 text-xs text-slate-600">
                {t('home.focusNow')} <span className="font-semibold text-slate-900">{topWeakness.subRule}</span>{' '}
                {t('home.per1000Words', { rate: topWeakness.normalizedPer1000Words })}
              </p>
            ) : (
              <p className="mt-3 text-xs text-slate-500">
                {t('home.journalAutoHint')}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('progress')}
            className="mt-4 text-left text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
          >
            {t('home.openJournalLink')}
          </button>
        </div>

        {/* Recommended Practice */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between liquid-glass-interactive">
          <div>
            <p className="text-xs font-medium text-slate-500">{t('home.recommendedTaskTitle')}</p>
            {recommendedTask ? (
              <>
                <p className="mt-2 text-sm font-bold text-slate-900">{recommendedTask.title}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {t('home.taskFormatMeta', {
                    format: recommendedTask.format === 'academic' ? 'Academic' : 'General Training',
                    num: recommendedTask.taskNumber,
                    type: recommendedTask.taskType,
                  })}
                </p>
                <p className="mt-2 text-xs text-slate-600 line-clamp-2">{recommendedTask.promptText}</p>
              </>
            ) : null}
          </div>
          {recommendedTask && (
            <button
              type="button"
              onClick={() => onStartTask(recommendedTask)}
              className="mt-4 text-left text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              {t('home.goToTaskLink')}
            </button>
          )}
        </div>
      </section>

      {/* Achievements Profile Preview */}
      {achievements.length > 0 && (
        <AchievementsSection
          compact
          achievements={achievements}
          onOpenProfile={() => onNavigate('settings')}
        />
      )}

      {/* Global Streak Leaderboard */}
      <GlobalLeaderboard
        userProfile={userProfile}
        initialEntries={leaderboard}
        onUpdateProfile={onUpdateProfile}
      />
    </div>
  );
};
