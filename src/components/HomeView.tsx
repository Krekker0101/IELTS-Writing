import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarCheck,
  Clock,
  FileEdit,
  Flame,
  Layers,
  Mic,
  RefreshCw,
  Sparkles,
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
      return tasks.find((t) => t.id === 'acad-t1-line-energy') ?? tasks[0];
    }
    if (latestSubmission.task1 && !latestSubmission.task2) {
      return tasks.find((t) => t.taskNumber === 2 && t.format === latestSubmission.format) ?? tasks[0];
    }
    return tasks.find((t) => t.id === 'acad-t1-maps-mapledurham') ?? tasks[0];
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
        const task = tasks.find((t) => t.id === draft.key.slice('task_'.length));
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

  const writingActions = [
    {
      id: 'mock' as AppRoute,
      title: 'Full Writing Mock Test',
      meta: '60 мин · Task 1 + Task 2 · ×2 вес Task 2',
      description: 'Единый таймер экзамена Academic или General Training с итоговым Band Score.',
      icon: Clock,
      accent: 'bg-blue-700 text-white',
      cta: 'Выбрать Mock',
    },
    {
      id: 'practice1' as AppRoute,
      title: 'Writing Task 1',
      meta: '20 мин или свободно · 150+ слов',
      description: 'Графики, таблицы, карты, процессы и официальные/деловые/дружеские письма.',
      icon: Layers,
      accent: 'bg-slate-900 text-white',
      cta: 'Тренировать Task 1',
    },
    {
      id: 'practice2' as AppRoute,
      title: 'Writing Task 2',
      meta: '40 мин или свободно · 250+ слов',
      description: 'Эссе всех экзаменационных типов с разбором ошибок прямо в тексте.',
      icon: BookOpen,
      accent: 'bg-slate-900 text-white',
      cta: 'Тренировать Task 2',
    },
    {
      id: 'topics' as AppRoute,
      title: 'Мои темы Writing',
      meta: 'Свои условия · Графики · ИИ-разметка',
      description: 'Добавляйте собственные задания и загружайте схемы для Task 1.',
      icon: FileEdit,
      accent: 'bg-slate-900 text-white',
      cta: 'Открыть темы',
    },
  ];

  const speakingActions = [
    {
      id: 'speaking' as AppRoute,
      title: 'Speaking Mock & Parts 1–3',
      meta: 'Part 1 · Cue Card 1+2 мин · Part 3',
      description: 'Голосовой экзаменатор Gemini TTS, запись ответа и диагностика Pronunciation & Fluency.',
      icon: Mic,
      accent: 'bg-[#FF4B3A] text-white',
      cta: 'Открыть Speaking Lab',
    },
    {
      id: 'coach' as AppRoute,
      title: 'AI Coach · Живой диалог',
      meta: 'Свободная разговорная практика · Без стресса',
      description: 'Говорите на любую тему в выбранном стиле коуча с мягкими точечными подсказками.',
      icon: Sparkles,
      accent: 'bg-purple-600 text-white',
      cta: 'Начать разговор',
    },
    {
      id: 'study-plan' as AppRoute,
      title: 'Учебный план (4 навыка)',
      meta: `${userProfile.dailyGoalMinutes} мин в день · L · R · W · S`,
      description: 'Таблица и календарь с дейли-рутиной по Listening, Reading, Writing и Speaking — сохраняется на устройстве.',
      icon: CalendarCheck,
      accent: 'bg-amber-500 text-white',
      cta: 'Открыть расписание',
    },
  ];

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
  }, [planState]);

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
  }, [planState, userProfile, submissions, speakingSessions, errorJournal]);

  return (
    <div className="max-w-[1160px] mx-auto px-6 py-8 space-y-8">
      {/* Top Dashboard XP & Level Progress Bar */}
      <section
        aria-label="Уровень и шкала опыта"
        className="bg-white border border-slate-200 rounded-2xl px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 liquid-glass-interactive"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FF4B3A] text-white flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-bold text-slate-900 text-sm">
                Уровень {levelInfo.level} · {levelInfo.title}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{levelInfo.subtitle}</span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              Всего {levelInfo.totalXp} XP · До уровня {levelInfo.level + 1} осталось {levelInfo.xpRemaining} XP
            </p>
          </div>
        </div>

        <div className="flex-1 md:max-w-sm space-y-1.5">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="font-semibold text-slate-700">
              {levelInfo.xpIntoLevel} / {levelInfo.xpRequiredForLevel} XP
            </span>
            <span className="font-bold text-[#FF4B3A]">{levelInfo.progressPercent}%</span>
          </div>
          <div
            className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-200/70"
            role="progressbar"
            aria-valuenow={levelInfo.progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Шкала опыта пользователя"
          >
            <div
              className="h-full bg-[#FF4B3A] rounded-full transition-all duration-300"
              style={{ width: `${levelInfo.progressPercent}%` }}
            />
          </div>
        </div>
      </section>

      {/* Quick Actions Row below Main Dashboard Header */}
      <section aria-label="Quick Actions" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Quick Actions
          </span>
          <span className="text-[11px] text-slate-500">
            Быстрый переход к экзамену, черновику и зонам роста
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
                  Start Mock Test
                </p>
                <p className="text-xs text-slate-500 truncate">
                  {featuredMock
                    ? `${featuredMock.format === 'academic' ? 'Academic' : 'General'} · ${featuredMock.totalMinutes} мин`
                    : 'Полный экзамен · 60 мин'}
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
                      ? 'text-slate-900 group-hover:text-[#FF4B3A]'
                      : 'text-slate-600'
                  }`}
                >
                  Continue Last Draft
                </p>
                <p className="text-xs text-slate-500 truncate">
                  {latestDraftInfo
                    ? `${latestDraftInfo.title} · ${latestDraftInfo.totalWords} сл.`
                    : 'Активных черновиков пока нет'}
                </p>
              </div>
            </div>
            <ArrowRight
              className={`w-4 h-4 shrink-0 transition-all ${
                latestDraftInfo
                  ? 'text-slate-400 group-hover:text-[#FF4B3A] group-hover:translate-x-0.5'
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
                <p className="text-sm font-bold text-slate-900 group-hover:text-[#FF4B3A] transition-colors truncate">
                  View Weak Points
                </p>
                <p className="text-xs text-slate-500 truncate">
                  {topWeakness
                    ? `${activeErrors.length} зон роста · ${topWeakness.subRule}`
                    : 'Журнал ошибок и аналитика'}
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#FF4B3A] group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>
        </div>
      </section>

      {/* Personalized AI Diagnostic & Roadmap Strip */}
      <section
        aria-label="Личный AI-диагноз и маршрут"
        className="bg-slate-900 text-white rounded-3xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
      >
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-400 font-semibold font-mono tabular-nums">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span className="font-sans">
              Ваш персональный маршрут IELTS ({planState.format === 'academic' ? 'Academic' : 'General'})
            </span>
            <span className="text-slate-400">· {daysToExam} дн. до экзамена</span>
            <span className="text-slate-400">
              · {activeAdaptiveFocus.submissionsAnalyzed} эссе · {activeAdaptiveFocus.speakingSessionsAnalyzed} Speaking · {activeAdaptiveFocus.activeErrorsCount} ошибок
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold leading-snug">
            {activeAdaptiveFocus.headline}
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed max-w-3xl">
            {activeAdaptiveFocus.rationale}
            {activeAdaptiveFocus.topErrorTrends[0]
              ? ` Приоритетный тренд: «${activeAdaptiveFocus.topErrorTrends[0].subRule}».`
              : aiAnalysis
              ? ` Главный фокус старта: ${aiAnalysis.topPriorities[0]?.title ?? 'баланс L/R/W/S'}.`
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
            {recalculatingFocus ? 'Пересчёт…' : 'Пересчитать фокус'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('study-plan')}
            className="px-4 py-2 text-xs font-semibold text-slate-900 bg-white hover:bg-slate-100 rounded-xl whitespace-nowrap cursor-pointer"
          >
            Открыть план и расписание
          </button>
          {onOpenDiagnosticWizard && (
            <button
              type="button"
              onClick={onOpenDiagnosticWizard}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#FF4B3A] hover:bg-[#e84232] rounded-xl whitespace-nowrap cursor-pointer"
            >
              Переоценить уровень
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

      {/* Dismissible Hero Banner with Pastel Mesh + Centered AI Coach Mascot (matches screenshot) */}
      {userProfile.showHeroBanner ? (
        <section className="space-y-6">
          <div className="relative hero-pastel-mesh liquid-glass-interactive border border-white/80 rounded-3xl px-6 py-10 sm:py-12 text-center overflow-hidden">
            <button
              type="button"
              onClick={() => onUpdateProfile({ showHeroBanner: false })}
              className="absolute top-4 right-4 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white/75 hover:bg-white/95 backdrop-blur-md border border-white/85 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              Больше не показывать
            </button>

            <h1 className="text-3xl sm:text-5xl font-bold text-slate-900 tracking-tight text-balance">
              Знакомься с AI Coach
            </h1>

            <div className="my-7 flex justify-center">
              <CoachMascot
                state="idle"
                persona={userProfile.coachPersona}
                size="lg"
                reducedMotion={userProfile.reducedMotion}
              />
            </div>

            <p className="text-xl sm:text-2xl font-bold text-slate-900">
              Готов, когда ты готов
            </p>
            <p className="mt-1.5 text-sm text-slate-600">
              Выбери характер наставника и начинай готовиться к IELTS Writing и Speaking
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('coach')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#FF4B3A] rounded-xl hover:bg-[#e84232] shadow-sm transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Поговорить с AI Coach
              </button>
              <button
                type="button"
                onClick={() => onNavigate('speaking')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:border-slate-300 transition-colors cursor-pointer"
              >
                <Mic className="w-4 h-4 text-[#FF4B3A]" />
                Speaking Mock Test
              </button>
              <button
                type="button"
                onClick={() => onNavigate('mock')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:border-slate-300 transition-colors cursor-pointer"
              >
                <Clock className="w-4 h-4 text-blue-700" />
                Writing Mock Test
              </button>
            </div>
          </div>

          {/* Interactive Persona Selector */}
          <div className="space-y-3">
            <div className="text-center">
              <h2 className="text-2xl font-bold text-slate-900">
                Характер AI Coach
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Твой живой ИИ-собеседник для разговорной практики и фидбэка. На реальном экзамене (Exam Mode) он всегда остаётся нейтральным экзаменатором.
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
                IELTS Writing &amp; Speaking Lab
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Цель: Band {userProfile.targetBand.toFixed(1)} · Streak {userProfile.streakDays} дн. · {userProfile.xp} XP
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onUpdateProfile({ showHeroBanner: true })}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
            >
              Показать экран AI Coach
            </button>
            <button
              type="button"
              onClick={() => onNavigate('coach')}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#FF4B3A] rounded-lg hover:bg-[#e84232] cursor-pointer"
            >
              Открыть AI Coach
            </button>
          </div>
        </section>
      )}

      {/* Speaking & AI Coach Section */}
      <section aria-label="IELTS Speaking и AI Coach" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Speaking Lab и Учебный план</h2>
            <p className="text-xs text-slate-500">
              Реальная оценка аудиопроизношения и темпа речи, а не только текста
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
                      <h3 className="text-base font-bold text-slate-900 group-hover:text-[#FF4B3A] transition-colors">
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
                  <span className="text-xs font-semibold text-slate-800 group-hover:text-[#FF4B3A]">
                    {action.cta}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-[#FF4B3A] transition-transform group-hover:translate-x-0.5" />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Writing Actions Grid */}
      <section aria-label="IELTS Writing" className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">IELTS Writing</h2>
          <p className="text-xs text-slate-500">
            Минимальные точечные исправления без переписывания вашей работы за вас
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
            <p className="text-xs font-medium text-slate-500">Последний результат</p>
            {latestSpeaking && (!latestSubmission || latestSpeaking.createdAt >= latestSubmission.updatedAt) ? (
              <>
                <div className="mt-2 flex items-baseline gap-2.5">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    Band {latestSpeaking.evaluation.speakingBand.toFixed(1)}
                  </span>
                  <span className="text-xs text-[#FF4B3A] font-medium">
                    Speaking · {latestSpeaking.isFullMock ? 'Full Mock' : `Part ${latestSpeaking.part ?? 1}`}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-slate-700 line-clamp-2">{latestSpeaking.title}</p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Примерный балл платформы · {new Date(latestSpeaking.createdAt).toLocaleDateString('ru-RU')}
                </p>
              </>
            ) : latestSubmission ? (
              <>
                <div className="mt-2 flex items-baseline gap-2.5">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    Band {latestWritingBand?.toFixed(1) ?? '—'}
                  </span>
                  <span className="text-xs text-blue-700 font-medium">
                    Writing · {latestSubmission.overallWritingBand !== undefined ? 'Full Mock' : 'Practice'}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-slate-700 line-clamp-2">
                  {latestSubmission.mockTestTitle ??
                    latestSubmission.task2?.taskTitle ??
                    latestSubmission.task1?.taskTitle}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Примерный балл платформы · {new Date(latestSubmission.updatedAt).toLocaleDateString('ru-RU')}
                </p>
              </>
            ) : (
              <div className="mt-2">
                <p className="text-sm text-slate-700 font-medium">Сессий пока нет</p>
                <p className="text-xs text-slate-500 mt-1">
                  Напишите первое эссе или пройдите короткое Speaking-интервью для диагностики.
                </p>
              </div>
            )}
          </div>
          {latestSpeaking && (!latestSubmission || latestSpeaking.createdAt >= latestSubmission.updatedAt) ? (
            <button
              type="button"
              onClick={() => onOpenSpeakingSession(latestSpeaking)}
              className="mt-4 text-left text-xs font-semibold text-[#FF4B3A] hover:underline cursor-pointer"
            >
              Открыть отчёт Speaking →
            </button>
          ) : latestSubmission ? (
            <button
              type="button"
              onClick={() => onOpenSubmission(latestSubmission)}
              className="mt-4 text-left text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              Открыть отчёт Writing →
            </button>
          ) : null}
        </div>

        {/* Progress & Streak */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between liquid-glass-interactive">
          <div>
            <p className="text-xs font-medium text-slate-500">Прогресс и регулярность</p>
            <div className="mt-2 grid grid-cols-3 gap-3">
              <div>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  {submissions.length + speakingSessions.length}
                </p>
                <p className="text-[11px] text-slate-500">Сессий</p>
              </div>
              <div>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 inline-flex items-center gap-1">
                  <Flame className="w-4 h-4 text-[#FF4B3A]" />
                  {userProfile.streakDays}
                </p>
                <p className="text-[11px] text-slate-500">Streak дн.</p>
              </div>
              <div>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  {activeErrors.length}
                </p>
                <p className="text-[11px] text-slate-500">Зон роста</p>
              </div>
            </div>
            {topWeakness ? (
              <p className="mt-3 text-xs text-slate-600">
                Фокус сейчас: <span className="font-semibold text-slate-900">{topWeakness.subRule}</span> ({topWeakness.normalizedPer1000Words} / 1000 сл.)
              </p>
            ) : (
              <p className="mt-3 text-xs text-slate-500">
                Учебный журнал автоматически выделяет повторяющиеся шаблоны ошибок.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('progress')}
            className="mt-4 text-left text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
          >
            Журнал ошибок и аналитика →
          </button>
        </div>

        {/* Recommended Practice */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between liquid-glass-interactive">
          <div>
            <p className="text-xs font-medium text-slate-500">Рекомендованная задача</p>
            {recommendedTask ? (
              <>
                <p className="mt-2 text-sm font-bold text-slate-900">{recommendedTask.title}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {recommendedTask.format === 'academic' ? 'Academic' : 'General Training'} · Task{' '}
                  {recommendedTask.taskNumber} · {recommendedTask.taskType}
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
              Перейти к заданию →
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
