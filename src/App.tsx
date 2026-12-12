import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, AlertCircle } from 'lucide-react';
import type {
  AppDatabase,
  AssessmentEngineMode,
  DraftEntry,
  EvaluationSettings,
  MockTest,
  PracticeMode,
  SpeakingMockTest,
  SpeakingMode,
  SpeakingSessionRecord,
  SpeakingTopic,
  Submission,
  UserProfile,
  WritingTask,
} from './types/ielts';
import { SidebarNav, TopContextBar, type AppRoute } from './components/SidebarNav';
import { HomeView } from './components/HomeView';
import { WritingDashboardView } from './components/WritingDashboardView';
import { MockTestListView, TaskPracticeListView } from './components/LibraryViews';
import { WritingWorkspace, type ActiveSessionConfig } from './components/WritingWorkspace';
import { ReportView } from './components/ReportView';
import { MyTopicsView } from './components/MyTopicsView';
import { ProgressView } from './components/ProgressView';
import { AdminView } from './components/AdminView';
import { SpeakingHubView } from './components/SpeakingHubView';
import {
  SpeakingWorkspace,
  type ActiveSpeakingConfig,
} from './components/SpeakingWorkspace';
import { SpeakingReportView } from './components/SpeakingReportView';
import { AICoachView } from './components/AICoachView';
import { StudyPlanView } from './components/StudyPlanView';
import { LearningRoadmapView } from './components/LearningRoadmapView';
import { SettingsView } from './components/SettingsView';
import { SubscriptionPricingView } from './components/SubscriptionPricingView';
import { ToeflGameHub } from './components/toefl/ToeflGameHub';
import { PreExamCheckModal } from './components/PreExamCheckModal';
import { AIStatusProvider } from './contexts/AIStatusContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { authorizedFetch } from './utils/apiFetch';
import { PublicLandingView } from './components/PublicLandingView';
import { AuthModal } from './components/AuthModal';
import { DiagnosticOnboardingWizard } from './components/DiagnosticOnboardingWizard';
import {
  LevelUpNotification,
  type LevelUpEvent,
} from './components/LevelUpNotification';
import { getLevelProgress, writeLastSeenLevel } from './utils/levelSystem';
import { useVoiceNavigation } from './hooks/useVoiceNavigation';
import { VoiceCommandOverlay } from './components/VoiceCommandControl';
import {
  OnboardingGuide,
  hasCompletedOnboarding,
} from './components/OnboardingGuide';
import { AchievementUnlockToast } from './components/AchievementsSection';
import {
  evaluateAchievements,
  type EvaluatedAchievement,
} from './utils/achievements';
import {
  LiquidGlassBackdrop,
  useLiquidGlassPointer,
} from './components/LiquidGlassBackdrop';

type PendingExamLaunch =
  | {
      kind: 'writing';
      title: string;
      session: ActiveSessionConfig;
    }
  | {
      kind: 'speaking';
      title: string;
      speakingConfig: Omit<ActiveSpeakingConfig, 'enteredFullscreen'>;
    };

function AppShell() {
  const {
    user,
    authLoading,
    signingIn,
    authError,
    authNotice,
    clearAuthError,
    clearAuthNotice,
    signInWithGoogle,
    signInWithApple,
    signInWithGithub,
    resendVerificationEmail,
    signOutUser,
    deleteCurrentAuthUser,
  } = useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [db, setDb] = useState<AppDatabase | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [gateNotice, setGateNotice] = useState(false);
  const [diagnosticRecalibrateOpen, setDiagnosticRecalibrateOpen] = useState(false);

  const openAuthModal = () => {
    clearAuthError();
    clearAuthNotice();
    setAuthModalOpen(true);
  };

  const [route, setRoute] = useState<AppRoute>('home');
  const [activeSession, setActiveSession] = useState<ActiveSessionConfig | null>(null);
  const [activeSubmission, setActiveSubmission] = useState<Submission | null>(null);

  const [activeSpeaking, setActiveSpeaking] = useState<ActiveSpeakingConfig | null>(null);
  const [activeSpeakingSession, setActiveSpeakingSession] =
    useState<SpeakingSessionRecord | null>(null);
  const [pendingExam, setPendingExam] = useState<PendingExamLaunch | null>(null);
  const [toeflPlayingFullscreen, setToeflPlayingFullscreen] = useState(false);
  const [levelUpEvent, setLevelUpEvent] = useState<LevelUpEvent | null>(null);
  const [unlockedToast, setUnlockedToast] = useState<EvaluatedAchievement | null>(null);
  const [localActivityAt, setLocalActivityAt] = useState<string | undefined>(undefined);
  const [voiceHelpOpen, setVoiceHelpOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const onboardingCheckedRef = useRef(false);
  const prevLevelRef = useRef<number | null>(null);
  const prevXpRef = useRef<number | null>(null);
  const syncedAchievementsSigRef = useRef<string>('');

  useLiquidGlassPointer(
    Boolean(db?.userProfile.reducedMotion) || Boolean(db?.userProfile.highContrast)
  );

  const navigateWithScroll = (next: AppRoute) => {
    if (!user && next !== 'home') {
      setGateNotice(true);
      setRoute('home');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (next === 'admin' && !db?.access?.isAdmin) {
      setRoute('home');
      window.scrollTo({
        top: 0,
        behavior: db?.userProfile.reducedMotion ? 'auto' : 'smooth',
      });
      return;
    }
    setRoute(next);
    window.scrollTo({
      top: 0,
      behavior: db?.userProfile.reducedMotion ? 'auto' : 'smooth',
    });
  };

  const voiceNav = useVoiceNavigation({
    disabled:
      !user ||
      !db ||
      !db.userProfile.onboardingCompleted ||
      diagnosticRecalibrateOpen ||
      route === 'workspace' ||
      route === 'speaking-workspace' ||
      route === 'coach' ||
      (route === 'toefl-games' && toeflPlayingFullscreen),
    onNavigate: navigateWithScroll,
  });

  const loadBootstrap = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      await user?.reload().catch(() => undefined);
      const res = await authorizedFetch('/api/bootstrap');
      if (!res.ok) {
        const errPayload = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errPayload?.error || 'Не удалось загрузить данные платформы.');
      }
      const data = (await res.json()) as AppDatabase;
      setDb(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Ошибка подключения к серверу.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setDb(null);
      setLoading(false);
      setLoadError(null);
      setRoute('home');
      setActiveSession(null);
      setActiveSubmission(null);
      setActiveSpeaking(null);
      setActiveSpeakingSession(null);
      setPendingExam(null);
      setDiagnosticRecalibrateOpen(false);
      onboardingCheckedRef.current = false;
      prevLevelRef.current = null;
      prevXpRef.current = null;
      return;
    }
    setAuthModalOpen(false);
    setGateNotice(false);
    void loadBootstrap();
  }, [authLoading, user?.uid]);

  // Auto-open interactive onboarding tour once diagnostic intake is completed
  useEffect(() => {
    if (!user || !db || !db.userProfile.onboardingCompleted || onboardingCheckedRef.current) return;
    onboardingCheckedRef.current = true;
    if (
      !hasCompletedOnboarding() &&
      route !== 'workspace' &&
      route !== 'speaking-workspace'
    ) {
      setOnboardingOpen(true);
    }
  }, [user, db, route]);

  // Detect XP level-up transitions during the session and fire LevelUpNotification
  useEffect(() => {
    if (!db?.userProfile) return;
    const info = getLevelProgress(db.userProfile.xp);

    if (prevLevelRef.current === null) {
      prevLevelRef.current = info.level;
      prevXpRef.current = info.totalXp;
      writeLastSeenLevel(info.level);
      return;
    }

    if (info.level > prevLevelRef.current) {
      setLevelUpEvent({
        level: info.level,
        title: info.title,
        subtitle: info.subtitle,
        totalXp: info.totalXp,
        xpRemaining: info.xpRemaining,
        gainedXp: Math.max(0, info.totalXp - (prevXpRef.current ?? info.totalXp)),
      });
      writeLastSeenLevel(info.level);
    }

    prevLevelRef.current = info.level;
    prevXpRef.current = info.totalXp;
  }, [db?.userProfile.xp]);

  useEffect(() => {
    if (!levelUpEvent) return;
    const timer = window.setTimeout(() => {
      setLevelUpEvent(null);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [levelUpEvent]);

  const refreshBootstrapSilently = async () => {
    if (!user) return;
    try {
      const res = await authorizedFetch('/api/bootstrap');
      if (res.ok) {
        const data = (await res.json()) as AppDatabase;
        setDb(data);
      }
    } catch {
      // ignore
    }
  };

  const handleUpdateProfile = async (patch: Partial<UserProfile>) => {
    if (!db) return;
    setDb((prev) =>
      prev ? { ...prev, userProfile: { ...prev.userProfile, ...patch } } : prev
    );
    try {
      const res = await authorizedFetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const updated = (await res.json()) as UserProfile;
        setDb((prev) => (prev ? { ...prev, userProfile: updated } : prev));
      }
    } catch {
      // ignore
    }
  };

  const handleUpdateSettings = async (patch: Partial<EvaluationSettings>) => {
    if (!db) return;
    const merged: EvaluationSettings = { ...db.settings, ...patch };
    setDb((prev) => (prev ? { ...prev, settings: merged } : prev));
    try {
      const res = await authorizedFetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(merged),
      });
      if (res.ok) {
        const updated = (await res.json()) as EvaluationSettings;
        setDb((prev) => (prev ? { ...prev, settings: updated } : prev));
      }
    } catch {
      // ignore
    }
  };

  const achievementsEval = useMemo(() => {
    if (!db) {
      return {
        achievements: [] as EvaluatedAchievement[],
        newlyUnlocked: [],
        mergedUnlocked: [],
      };
    }
    return evaluateAchievements({
      userProfile: db.userProfile,
      submissions: db.submissions,
      speakingSessions: db.speakingSessions,
      errorJournal: db.errorJournal,
      flashcards: db.flashcards,
      localActivityAt,
    });
  }, [db, localActivityAt]);

  useEffect(() => {
    if (!db || achievementsEval.newlyUnlocked.length === 0) return;
    const sig = achievementsEval.mergedUnlocked
      .map((a) => a.id)
      .sort()
      .join(',');
    if (syncedAchievementsSigRef.current === sig) return;
    syncedAchievementsSigRef.current = sig;

    const firstNewId = achievementsEval.newlyUnlocked[0].id;
    const firstEvaluated = achievementsEval.achievements.find((a) => a.id === firstNewId);
    if (firstEvaluated) {
      setUnlockedToast(firstEvaluated);
    }
    void handleUpdateProfile({ unlockedAchievements: achievementsEval.mergedUnlocked });
  }, [db, achievementsEval]);

  useEffect(() => {
    if (!unlockedToast) return;
    const timer = window.setTimeout(() => setUnlockedToast(null), 7000);
    return () => window.clearTimeout(timer);
  }, [unlockedToast]);

  const handleStartMock = (
    mock: MockTest,
    engineMode?: AssessmentEngineMode,
    timerMinutesOverride?: number | null
  ) => {
    if (!db) return;
    const t1 = db.tasks.find((t) => t.id === mock.task1Id);
    const t2 = db.tasks.find((t) => t.id === mock.task2Id);
    if (!t1 || !t2) return;

    const effectiveTimerMinutes =
      timerMinutesOverride !== undefined
        ? timerMinutesOverride
        : (db.settings.timerMode ?? 'timed') === 'untimed'
        ? null
        : mock.totalMinutes;

    const fallbackEngine =
      !db.access?.hasVipAccess && db.settings.preferredEngine === 'compare'
        ? 'internal'
        : db.settings.preferredEngine ?? 'internal';

    const session: ActiveSessionConfig = {
      sessionType: 'mock',
      mode: 'mock',
      format: mock.format,
      engineMode: engineMode ?? fallbackEngine,
      mockTest: mock,
      task1: t1,
      task2: t2,
      timerMinutes: effectiveTimerMinutes,
      draftKey: `mock_${mock.id}`,
    };

    setPendingExam({
      kind: 'writing',
      title: mock.title,
      session,
    });
  };

  const handleStartTask = (
    task: WritingTask,
    mode: PracticeMode = 'practice',
    timerMinutes: number | null = null,
    engineMode?: AssessmentEngineMode
  ) => {
    const fallbackEngine =
      !db?.access?.hasVipAccess && db?.settings.preferredEngine === 'compare'
        ? 'internal'
        : db?.settings.preferredEngine ?? 'internal';

    const session: ActiveSessionConfig = {
      sessionType: 'single',
      mode,
      format: task.format,
      engineMode: engineMode ?? fallbackEngine,
      task1: task.taskNumber === 1 ? task : undefined,
      task2: task.taskNumber === 2 ? task : undefined,
      timerMinutes,
      draftKey: `task_${task.id}`,
    };

    if (mode === 'exam') {
      setPendingExam({
        kind: 'writing',
        title: task.title,
        session,
      });
      return;
    }

    setActiveSession(session);
    setRoute('workspace');
  };

  const handleStartSpeakingMock = (mock: SpeakingMockTest, mode: SpeakingMode) => {
    if (!db) return;
    const p1 = db.speakingTopics.find((t) => t.id === mock.part1TopicId);
    const p2 = db.speakingTopics.find((t) => t.id === mock.part2TopicId);
    const p3 = db.speakingTopics.find((t) => t.id === mock.part3TopicId);
    if (!p1 || !p2 || !p3) return;

    const baseCfg: Omit<ActiveSpeakingConfig, 'enteredFullscreen'> = {
      title: mock.title,
      mockTest: mock,
      topics: [p1, p2, p3],
      isFullMock: true,
      mode,
    };

    if (mode === 'exam') {
      setPendingExam({
        kind: 'speaking',
        title: mock.title,
        speakingConfig: baseCfg,
      });
      return;
    }

    setActiveSpeaking({ ...baseCfg, enteredFullscreen: false });
    setRoute('speaking-workspace');
  };

  const handleStartSpeakingTopic = (topic: SpeakingTopic, mode: SpeakingMode) => {
    if (!db) return;
    const linkedPart3 =
      topic.part === 2 && topic.linkedPart3TopicId
        ? db.speakingTopics.find((t) => t.id === topic.linkedPart3TopicId)
        : undefined;

    const topics = linkedPart3 ? [topic, linkedPart3] : [topic];
    const baseCfg: Omit<ActiveSpeakingConfig, 'enteredFullscreen'> = {
      title: topic.title,
      topics,
      isFullMock: false,
      part: topic.part,
      mode,
    };

    if (mode === 'exam') {
      setPendingExam({
        kind: 'speaking',
        title: topic.title,
        speakingConfig: baseCfg,
      });
      return;
    }

    setActiveSpeaking({ ...baseCfg, enteredFullscreen: false });
    setRoute('speaking-workspace');
  };

  const handlePracticeSimilar = (task: WritingTask) => {
    if (!db) return;
    const candidates = db.tasks.filter(
      (t) =>
        t.id !== task.id &&
        t.taskNumber === task.taskNumber &&
        t.format === task.format
    );
    const sameType = candidates.filter((t) => t.taskType === task.taskType);
    const next = sameType[0] ?? candidates[0] ?? task;
    handleStartTask(next, 'practice', null);
  };

  const handleOpenSubmission = (sub: Submission) => {
    setActiveSubmission(sub);
    setRoute('report');
  };

  const handleOpenSpeakingSession = (ses: SpeakingSessionRecord) => {
    setActiveSpeakingSession(ses);
    setRoute('speaking-report');
  };

  const handleSubmissionCompleted = async (submission: Submission) => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setActiveSubmission(submission);
    setActiveSession(null);
    setRoute('report');
    await refreshBootstrapSilently();
  };

  const handleSubmissionUpdated = async (updated: Submission) => {
    setActiveSubmission(updated);
    await refreshBootstrapSilently();
  };

  const handleToggleSubmissionBookmark = async (
    submissionId: string,
    bookmarked: boolean
  ) => {
    setDb((prev) =>
      prev
        ? {
            ...prev,
            submissions: prev.submissions.map((s) =>
              s.id === submissionId
                ? {
                    ...s,
                    bookmarked,
                    bookmarkedAt: bookmarked ? new Date().toISOString() : undefined,
                  }
                : s
            ),
          }
        : prev
    );
    setActiveSubmission((prev) =>
      prev && prev.id === submissionId
        ? {
            ...prev,
            bookmarked,
            bookmarkedAt: bookmarked ? new Date().toISOString() : undefined,
          }
        : prev
    );
    try {
      const res = await authorizedFetch(`/api/submissions/${submissionId}/bookmark`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookmarked }),
      });
      if (res.ok) {
        const data = (await res.json()) as { submission?: Submission };
        if (data.submission) {
          const updatedSub = data.submission;
          setDb((prev) =>
            prev
              ? {
                  ...prev,
                  submissions: prev.submissions.map((s) =>
                    s.id === updatedSub.id ? updatedSub : s
                  ),
                }
              : prev
          );
          setActiveSubmission((prev) =>
            prev && prev.id === updatedSub.id ? updatedSub : prev
          );
        }
      } else {
        await refreshBootstrapSilently();
      }
    } catch {
      await refreshBootstrapSilently();
    }
  };

  const handleToggleDraftBookmark = async (draftKey: string, bookmarked: boolean) => {
    const existing = db?.drafts[draftKey];
    let titleHint = existing?.bookmarkTitle;
    if (!titleHint && db) {
      if (draftKey.startsWith('mock_')) {
        const m = db.mockTests.find((item) => item.id === draftKey.slice('mock_'.length));
        titleHint = m?.title;
      } else if (draftKey.startsWith('task_')) {
        const t = db.tasks.find((item) => item.id === draftKey.slice('task_'.length));
        titleHint = t?.title;
      }
    }

    setDb((prev) =>
      prev && prev.drafts[draftKey]
        ? {
            ...prev,
            drafts: {
              ...prev.drafts,
              [draftKey]: {
                ...prev.drafts[draftKey],
                bookmarked,
                bookmarkedAt: bookmarked ? new Date().toISOString() : undefined,
                bookmarkTitle: titleHint ?? prev.drafts[draftKey].bookmarkTitle,
              },
            },
          }
        : prev
    );

    try {
      const res = await authorizedFetch(`/api/drafts/${encodeURIComponent(draftKey)}/bookmark`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookmarked, bookmarkTitle: titleHint }),
      });
      if (res.ok) {
        const data = (await res.json()) as { drafts?: Record<string, DraftEntry> };
        if (data.drafts) {
          setDb((prev) => (prev ? { ...prev, drafts: data.drafts! } : prev));
        }
      } else {
        await refreshBootstrapSilently();
      }
    } catch {
      await refreshBootstrapSilently();
    }
  };

  const handleDeleteDraft = async (draftKey: string) => {
    localStorage.removeItem(`draft_${draftKey}_t1`);
    localStorage.removeItem(`draft_${draftKey}_t2`);
    setDb((prev) => {
      if (!prev) return prev;
      const nextDrafts = { ...prev.drafts };
      delete nextDrafts[draftKey];
      return { ...prev, drafts: nextDrafts };
    });
    try {
      await authorizedFetch(`/api/drafts/${encodeURIComponent(draftKey)}`, { method: 'DELETE' });
    } catch {
      await refreshBootstrapSilently();
    }
  };

  const handleResumeDraft = (draftKey: string) => {
    if (!db) return;
    const preferredEngine = db.settings.preferredEngine ?? 'internal';
    const isUntimed = (db.settings.timerMode ?? 'timed') === 'untimed';

    if (draftKey.startsWith('mock_')) {
      const mockId = draftKey.slice('mock_'.length);
      const mock = db.mockTests.find((m) => m.id === mockId);
      const t1 = mock ? db.tasks.find((t) => t.id === mock.task1Id) : undefined;
      const t2 = mock ? db.tasks.find((t) => t.id === mock.task2Id) : undefined;
      if (!mock || !t1 || !t2) return;
      setActiveSession({
        sessionType: 'mock',
        mode: 'mock',
        format: mock.format,
        engineMode: preferredEngine,
        mockTest: mock,
        task1: t1,
        task2: t2,
        timerMinutes: isUntimed ? null : mock.totalMinutes,
        draftKey,
      });
      navigateWithScroll('workspace');
      return;
    }

    if (draftKey.startsWith('task_')) {
      const taskId = draftKey.slice('task_'.length);
      const task = db.tasks.find((t) => t.id === taskId);
      if (!task) return;
      setActiveSession({
        sessionType: 'single',
        mode: 'practice',
        format: task.format,
        engineMode: preferredEngine,
        task1: task.taskNumber === 1 ? task : undefined,
        task2: task.taskNumber === 2 ? task : undefined,
        timerMinutes: isUntimed ? null : task.recommendedMinutes,
        draftKey,
      });
      navigateWithScroll('workspace');
    }
  };

  const handleSpeakingCompleted = async (
    session: SpeakingSessionRecord,
    updatedProfile: UserProfile
  ) => {
    setActiveSpeakingSession(session);
    setActiveSpeaking(null);
    setDb((prev) => (prev ? { ...prev, userProfile: updatedProfile } : prev));
    setRoute('speaking-report');
    await refreshBootstrapSilently();
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F8F9FB] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-[#FF4B3A]" />
          <span>Проверка сессии IELTS Writing &amp; Speaking Lab…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="relative min-h-screen text-slate-900 flex flex-col lg:flex-row app-liquid-canvas">
        <LiquidGlassBackdrop />

        <SidebarNav
          currentRoute="home"
          isAuthenticated={false}
          signingIn={signingIn}
          onSignIn={openAuthModal}
          onNavigate={navigateWithScroll}
        />

        <div className="relative z-10 flex-1 flex flex-col min-w-0">
          <TopContextBar
            currentRoute="home"
            isAuthenticated={false}
            xp={0}
            signingIn={signingIn}
            onSignIn={openAuthModal}
            onNavigate={navigateWithScroll}
          />

          <main className="flex-1">
            <PublicLandingView
              signingIn={signingIn}
              authError={authError}
              onSignIn={openAuthModal}
              onSignInGoogle={() => void signInWithGoogle()}
              onSignInApple={() => void signInWithApple()}
              onSignInGithub={() => void signInWithGithub()}
              highlightGateNotice={gateNotice}
            />
          </main>

          <footer className="liquid-glass-chrome border-t border-white/75 mt-12">
            <div className="max-w-[1160px] mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
              <span>IELTS Writing &amp; Speaking Lab · Диагностика и тренировка</span>
              <span>Доступ ко всем тренажёрам открывается сразу после регистрации</span>
            </div>
          </footer>
        </div>

        <AuthModal isOpen={authModalOpen} onClose={() => setAuthModalOpen(false)} />
      </div>
    );
  }

  if (loading && !db) {
    return (
      <div className="min-h-screen bg-[#F8F9FB] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-[#FF4B3A]" />
          <span>Загрузка вашего персонального кабинета…</span>
        </div>
      </div>
    );
  }

  if (loadError || !db) {
    return (
      <div className="min-h-screen bg-[#F8F9FB] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full space-y-4 text-center">
          <AlertCircle className="w-7 h-7 text-red-600 mx-auto" />
          <p className="text-sm text-slate-800">{loadError || 'Ошибка загрузки профиля'}</p>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void loadBootstrap()}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-xl hover:bg-blue-800 cursor-pointer"
            >
              Повторить
            </button>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer"
            >
              Выйти
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!db.userProfile.onboardingCompleted) {
    return (
      <div className="relative min-h-screen text-slate-900 app-liquid-canvas">
        <LiquidGlassBackdrop
          reducedMotion={db.userProfile.reducedMotion}
          highContrast={db.userProfile.highContrast}
        />
        <div className="relative z-10 min-h-screen flex flex-col">
          <header className="h-14 px-6 border-b border-white/75 liquid-glass-chrome flex items-center justify-between">
            <span className="text-sm font-bold text-slate-900">
              IELTS Writing &amp; Speaking Lab · Шаг 1: Персональная диагностика
            </span>
            <div className="flex items-center gap-3">
              {user.email && (
                <span className="text-xs text-slate-600 hidden sm:inline">{user.email}</span>
              )}
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white/70 border border-white/90 rounded-lg hover:bg-white cursor-pointer"
              >
                Выйти
              </button>
            </div>
          </header>
          <main className="flex-1 py-6 px-4">
            <DiagnosticOnboardingWizard
              userProfile={db.userProfile}
              existingIntake={db.diagnosticIntake}
              onCompleted={({ db: nextDb }) => {
                setDb(nextDb);
                setRoute('study-plan');
              }}
            />
          </main>
        </div>
      </div>
    );
  }

  const isStudioFullscreenRoute =
    route === 'workspace' ||
    route === 'speaking-workspace' ||
    (route === 'toefl-games' && toeflPlayingFullscreen);

  const a11yClasses = [
    db.userProfile.fontSize === 'large' ? 'a11y-large-text' : '',
    db.userProfile.highContrast ? 'a11y-high-contrast' : '',
    db.userProfile.reducedMotion ? 'a11y-reduced-motion' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={`relative min-h-screen text-slate-900 flex flex-col lg:flex-row app-liquid-canvas ${a11yClasses}`}>
      <LiquidGlassBackdrop
        reducedMotion={db.userProfile.reducedMotion}
        highContrast={db.userProfile.highContrast}
      />

      {!isStudioFullscreenRoute && (
        <SidebarNav
          currentRoute={route}
          userProfile={db.userProfile}
          userAccess={db.access}
          isAuthenticated={true}
          userEmail={user.email}
          userPhotoUrl={user.photoURL}
          onSignOut={() => void signOutUser()}
          onNavigate={navigateWithScroll}
          onReplayOnboarding={() => setOnboardingOpen(true)}
          voiceControl={
            route === 'coach'
              ? undefined
              : {
                  isSupported: voiceNav.isSupported,
                  isListening: voiceNav.isListening,
                  onToggle: voiceNav.toggleListening,
                  onOpenHelp: () => setVoiceHelpOpen((v) => !v),
                }
          }
        />
      )}

      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        {!isStudioFullscreenRoute && (
          <TopContextBar
            currentRoute={route}
            isAuthenticated={true}
            xp={db.userProfile.xp}
            userProfile={db.userProfile}
            userAccess={db.access}
            onNavigate={navigateWithScroll}
            voiceControl={
              route === 'coach'
                ? undefined
                : {
                    isSupported: voiceNav.isSupported,
                    isListening: voiceNav.isListening,
                    onToggle: voiceNav.toggleListening,
                    onOpenHelp: () => setVoiceHelpOpen((v) => !v),
                  }
            }
          />
        )}

        {!isStudioFullscreenRoute &&
          user.email &&
          !user.emailVerified &&
          !user.email.endsWith('@privaterelay.appleid.com') &&
          !user.email.endsWith('@privaterelay.icloud.com') && (
            <div className="mx-4 mt-3 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  {authNotice ||
                    `Email ${user.email} ещё не подтверждён. Подтвердите почту по ссылке из письма (для доступа к ролям персонала и защиты аккаунта).`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void resendVerificationEmail()}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-amber-300 rounded-lg hover:bg-amber-100 cursor-pointer disabled:opacity-50"
                >
                  Отправить письмо ещё раз
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void loadBootstrap()}
                  className="px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:underline cursor-pointer"
                >
                  Я подтвердил
                </button>
              </div>
            </div>
          )}

        <main className="flex-1">
          {route === 'home' && (
            <HomeView
              submissions={db.submissions}
              speakingSessions={db.speakingSessions}
              errorJournal={db.errorJournal}
              tasks={db.tasks}
              mockTests={db.mockTests}
              drafts={db.drafts}
              userProfile={db.userProfile}
              studyPlan={db.studyPlan}
              leaderboard={db.leaderboard}
              dailyTip={db.dailyTip ?? null}
              feedbackLanguage={db.settings.feedbackLanguage}
              achievements={achievementsEval.achievements}
              onDailyTipUpdated={(tip) =>
                setDb((prev) => (prev ? { ...prev, dailyTip: tip } : prev))
              }
              onRecordLocalActivity={(ts) => setLocalActivityAt(ts)}
              onNavigate={navigateWithScroll}
              onOpenSubmission={handleOpenSubmission}
              onOpenSpeakingSession={handleOpenSpeakingSession}
              onStartTask={(task) =>
                handleStartTask(
                  task,
                  'practice',
                  (db.settings.timerMode ?? 'timed') === 'untimed'
                    ? null
                    : task.recommendedMinutes
                )
              }
              onStartMock={(mock) => handleStartMock(mock)}
              onResumeDraft={handleResumeDraft}
              onViewWeakPoints={() => {
                setRoute('progress');
                window.setTimeout(() => {
                  const el = document.getElementById('error-journal-section');
                  if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  } else {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }, 80);
              }}
              onUpdateProfile={handleUpdateProfile}
              onStudyPlanUpdated={(plan, userProfile) =>
                setDb((prev) => (prev ? { ...prev, studyPlan: plan, userProfile } : prev))
              }
              onOpenDiagnosticWizard={() => setDiagnosticRecalibrateOpen(true)}
            />
          )}

          {route === 'study-plan' && (
            <StudyPlanView
              userProfile={db.userProfile}
              studyPlan={db.studyPlan}
              submissions={db.submissions}
              speakingSessions={db.speakingSessions}
              errorJournal={db.errorJournal}
              onNavigate={setRoute}
              onUpdateProfile={handleUpdateProfile}
              onStudyPlanUpdated={(plan, userProfile) =>
                setDb((prev) => (prev ? { ...prev, studyPlan: plan, userProfile } : prev))
              }
              onOpenDiagnosticWizard={() => setDiagnosticRecalibrateOpen(true)}
            />
          )}

          {route === 'roadmap' && (
            <LearningRoadmapView
              userProfile={db.userProfile}
              studyPlan={db.studyPlan}
              submissions={db.submissions}
              speakingSessions={db.speakingSessions}
              errorJournal={db.errorJournal}
              tasks={db.tasks}
              mockTests={db.mockTests}
              speakingTopics={db.speakingTopics}
              onNavigate={navigateWithScroll}
              onStartTask={(task) =>
                handleStartTask(
                  task,
                  'practice',
                  (db.settings.timerMode ?? 'timed') === 'untimed'
                    ? null
                    : task.recommendedMinutes
                )
              }
              onStartMock={(mock) => handleStartMock(mock)}
            />
          )}

          {route === 'writing-dashboard' && (
            <WritingDashboardView
              tasks={db.tasks}
              mockTests={db.mockTests}
              submissions={db.submissions}
              drafts={db.drafts}
              flashcards={db.flashcards}
              errorJournal={db.errorJournal}
              settings={db.settings}
              hasVipAccess={Boolean(db.access?.hasVipAccess)}
              onOpenPricing={() => navigateWithScroll('vip')}
              onNavigate={navigateWithScroll}
              onStartTask={handleStartTask}
              onStartMock={handleStartMock}
              onOpenSubmission={handleOpenSubmission}
              onToggleSubmissionBookmark={handleToggleSubmissionBookmark}
              onToggleDraftBookmark={handleToggleDraftBookmark}
              onResumeDraft={handleResumeDraft}
              onDeleteDraft={handleDeleteDraft}
              onFlashcardsUpdated={(flashcards) =>
                setDb((prev) => (prev ? { ...prev, flashcards } : prev))
              }
              onUpdateSettings={handleUpdateSettings}
            />
          )}

          {route === 'mock' && (
            <MockTestListView
              mockTests={db.mockTests}
              tasks={db.tasks}
              defaultEngineMode={db.settings.preferredEngine ?? 'internal'}
              defaultTimerMode={db.settings.timerMode ?? 'timed'}
              hasVipAccess={Boolean(db.access?.hasVipAccess)}
              onOpenPricing={() => navigateWithScroll('vip')}
              onStartMock={handleStartMock}
            />
          )}

          {route === 'practice1' && (
            <TaskPracticeListView
              taskNumber={1}
              tasks={db.tasks}
              defaultEngineMode={db.settings.preferredEngine ?? 'internal'}
              defaultTimerMode={db.settings.timerMode ?? 'timed'}
              hasVipAccess={Boolean(db.access?.hasVipAccess)}
              onOpenPricing={() => navigateWithScroll('vip')}
              onStartTask={handleStartTask}
            />
          )}

          {route === 'practice2' && (
            <TaskPracticeListView
              taskNumber={2}
              tasks={db.tasks}
              defaultEngineMode={db.settings.preferredEngine ?? 'internal'}
              defaultTimerMode={db.settings.timerMode ?? 'timed'}
              hasVipAccess={Boolean(db.access?.hasVipAccess)}
              onOpenPricing={() => navigateWithScroll('vip')}
              onStartTask={handleStartTask}
            />
          )}

          {route === 'topics' && (
            <MyTopicsView
              tasks={db.tasks}
              onTopicCreated={(newTask) =>
                setDb((prev) => (prev ? { ...prev, tasks: [newTask, ...prev.tasks] } : prev))
              }
              onTopicDeleted={(id) =>
                setDb((prev) =>
                  prev ? { ...prev, tasks: prev.tasks.filter((t) => t.id !== id) } : prev
                )
              }
              onStartTask={(task) => handleStartTask(task, 'practice', task.recommendedMinutes)}
            />
          )}

          {route === 'speaking' && (
            <SpeakingHubView
              speakingTopics={db.speakingTopics}
              speakingMockTests={db.speakingMockTests}
              onStartMock={handleStartSpeakingMock}
              onStartTopic={handleStartSpeakingTopic}
              onTopicCreated={(newTopic) =>
                setDb((prev) =>
                  prev
                    ? { ...prev, speakingTopics: [newTopic, ...prev.speakingTopics] }
                    : prev
                )
              }
              onTopicDeleted={(id) =>
                setDb((prev) =>
                  prev
                    ? {
                        ...prev,
                        speakingTopics: prev.speakingTopics.filter((t) => t.id !== id),
                        speakingMockTests: prev.speakingMockTests.filter(
                          (m) =>
                            m.part1TopicId !== id &&
                            m.part2TopicId !== id &&
                            m.part3TopicId !== id
                        ),
                      }
                    : prev
                )
              }
            />
          )}

          {route === 'coach' && (
            <AICoachView
              userProfile={db.userProfile}
              onUpdateProfile={handleUpdateProfile}
              hasVipAccess={Boolean(db.access?.hasVipAccess)}
              onOpenPricing={() => navigateWithScroll('vip')}
            />
          )}

          {route === 'vip' && (
            <SubscriptionPricingView
              access={db.access}
              onAccessUpdated={(nextAccess) =>
                setDb((prev) => (prev ? { ...prev, access: nextAccess } : prev))
              }
            />
          )}

          {route === 'progress' && (
            <ProgressView
              submissions={db.submissions}
              speakingSessions={db.speakingSessions}
              errorJournal={db.errorJournal}
              exercises={db.exercises}
              flashcards={db.flashcards}
              userProfile={db.userProfile}
              onOpenSubmission={handleOpenSubmission}
              onToggleSubmissionBookmark={handleToggleSubmissionBookmark}
              onOpenSpeakingSession={handleOpenSpeakingSession}
              onExercisesUpdated={(exercises) =>
                setDb((prev) => (prev ? { ...prev, exercises } : prev))
              }
              onJournalUpdated={(errorJournal) => {
                setDb((prev) => (prev ? { ...prev, errorJournal } : prev));
                void refreshBootstrapSilently();
              }}
              onFlashcardsUpdated={(flashcards) =>
                setDb((prev) => (prev ? { ...prev, flashcards } : prev))
              }
              onUpdateProfile={handleUpdateProfile}
              onOpenGoalSettings={() => navigateWithScroll('settings')}
              onUserDataCleared={refreshBootstrapSilently}
            />
          )}

          {route === 'toefl-games' && (
            <div className={toeflPlayingFullscreen ? '' : 'max-w-[1320px] mx-auto px-4 sm:px-6 py-8'}>
              <ToeflGameHub onPlayingStateChange={setToeflPlayingFullscreen} />
            </div>
          )}

          {route === 'settings' && (
            <SettingsView
              userProfile={db.userProfile}
              achievements={achievementsEval.achievements}
              onUpdateProfile={handleUpdateProfile}
              onOpenDiagnosticWizard={() => setDiagnosticRecalibrateOpen(true)}
              onAudioDeleted={async () => {
                const res = await authorizedFetch('/api/speaking/audio', { method: 'DELETE' });
                if (res.ok) await refreshBootstrapSilently();
              }}
              onAllUserDataCleared={async () => {
                const res = await authorizedFetch('/api/user-data', { method: 'DELETE' });
                if (res.ok) await refreshBootstrapSilently();
              }}
              onDeleteAccount={async (confirmText) => {
                try {
                  const res = await authorizedFetch('/api/account', {
                    method: 'DELETE',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ confirmText }),
                  });
                  const data = (await res.json().catch(() => null)) as
                    | {
                        ok?: boolean;
                        error?: string;
                        requiresClientAuthDelete?: boolean;
                      }
                    | null;
                  if (!res.ok || !data?.ok) {
                    return {
                      ok: false,
                      error: data?.error || 'Не удалось удалить данные аккаунта на сервере.',
                    };
                  }

                  localStorage.clear();
                  if (data.requiresClientAuthDelete) {
                    try {
                      await deleteCurrentAuthUser();
                    } catch (authErr) {
                      const code =
                        authErr && typeof authErr === 'object' && 'code' in authErr
                          ? String((authErr as { code: unknown }).code)
                          : '';
                      if (code === 'auth/requires-recent-login') {
                        await signOutUser();
                        return { ok: true };
                      }
                      await signOutUser();
                      return { ok: true };
                    }
                  } else {
                    await signOutUser();
                  }
                  setDb(null);
                  return { ok: true };
                } catch (err) {
                  return {
                    ok: false,
                    error:
                      err instanceof Error
                        ? err.message
                        : 'Сетевая ошибка при удалении аккаунта.',
                  };
                }
              }}
            />
          )}

          {route === 'admin' && db.access?.isAdmin && (
            <AdminView
              tasks={db.tasks}
              mockTests={db.mockTests}
              speakingTopics={db.speakingTopics}
              speakingMockTests={db.speakingMockTests}
              submissions={db.submissions}
              complaints={db.complaints}
              settings={db.settings}
              onTaskCreated={(t) =>
                setDb((prev) => (prev ? { ...prev, tasks: [t, ...prev.tasks] } : prev))
              }
              onTaskDeleted={(id) =>
                setDb((prev) =>
                  prev
                    ? {
                        ...prev,
                        tasks: prev.tasks.filter((t) => t.id !== id),
                        mockTests: prev.mockTests.filter(
                          (m) => m.task1Id !== id && m.task2Id !== id
                        ),
                      }
                    : prev
                )
              }
              onMockCreated={(m) =>
                setDb((prev) => (prev ? { ...prev, mockTests: [m, ...prev.mockTests] } : prev))
              }
              onMockDeleted={(id) =>
                setDb((prev) =>
                  prev ? { ...prev, mockTests: prev.mockTests.filter((m) => m.id !== id) } : prev
                )
              }
              onSpeakingTopicDeleted={(id) =>
                setDb((prev) =>
                  prev
                    ? {
                        ...prev,
                        speakingTopics: prev.speakingTopics.filter((t) => t.id !== id),
                      }
                    : prev
                )
              }
              onSpeakingMockCreated={(m) =>
                setDb((prev) =>
                  prev
                    ? { ...prev, speakingMockTests: [m, ...prev.speakingMockTests] }
                    : prev
                )
              }
              onSpeakingMockDeleted={(id) =>
                setDb((prev) =>
                  prev
                    ? {
                        ...prev,
                        speakingMockTests: prev.speakingMockTests.filter((m) => m.id !== id),
                      }
                    : prev
                )
              }
              onComplaintUpdated={(cmp) =>
                setDb((prev) =>
                  prev
                    ? {
                        ...prev,
                        complaints: prev.complaints.map((c) => (c.id === cmp.id ? cmp : c)),
                      }
                    : prev
                )
              }
              onSettingsUpdated={(settings) =>
                setDb((prev) => (prev ? { ...prev, settings } : prev))
              }
            />
          )}

          {route === 'admin' && !db.access?.isAdmin && (
            <div className="max-w-lg mx-auto px-6 py-16 text-center space-y-4">
              <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
              <h2 className="text-lg font-semibold text-slate-900">
                Доступ только для администратора
              </h2>
              <p className="text-sm text-slate-600">
                Панель управления платформой недоступна для вашей учётной записи.
              </p>
              <button
                type="button"
                onClick={() => navigateWithScroll('home')}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 cursor-pointer"
              >
                На главную
              </button>
            </div>
          )}

          {route === 'workspace' && activeSession && (
            <WritingWorkspace
              session={activeSession}
              initialDraft={db.drafts[activeSession.draftKey]}
              allDrafts={db.drafts}
              flashcards={db.flashcards}
              hasVipAccess={Boolean(db.access?.hasVipAccess)}
              onOpenPricing={() => {
                setActiveSession(null);
                navigateWithScroll('vip');
              }}
              onFlashcardsUpdated={(flashcards) =>
                setDb((prev) => (prev ? { ...prev, flashcards } : prev))
              }
              onExit={() => {
                setActiveSession(null);
                setRoute('writing-dashboard');
                void refreshBootstrapSilently();
              }}
              onCompleted={handleSubmissionCompleted}
              onDraftUpdated={(draft) =>
                setDb((prev) =>
                  prev
                    ? { ...prev, drafts: { ...prev.drafts, [draft.key]: draft } }
                    : prev
                )
              }
            />
          )}

          {route === 'speaking-workspace' && activeSpeaking && (
            <SpeakingWorkspace
              config={activeSpeaking}
              userProfile={db.userProfile}
              speakingSessions={db.speakingSessions}
              onUpdateProfile={handleUpdateProfile}
              onExit={() => {
                setActiveSpeaking(null);
                setRoute('speaking');
              }}
              onCompleted={handleSpeakingCompleted}
            />
          )}

          {route === 'report' && activeSubmission && (
            <ReportView
              submission={activeSubmission}
              tasks={db.tasks}
              preferredEngine={db.settings.preferredEngine ?? 'internal'}
              hasVipAccess={Boolean(db.access?.hasVipAccess)}
              onOpenPricing={() => navigateWithScroll('vip')}
              onBack={() => setRoute('progress')}
              onSubmissionUpdated={handleSubmissionUpdated}
              onRepeatTask={(task) => handleStartTask(task, 'practice', null)}
              onPracticeSimilar={handlePracticeSimilar}
            />
          )}

          {route === 'speaking-report' && activeSpeakingSession && (
            <SpeakingReportView
              session={activeSpeakingSession}
              userProfile={db.userProfile}
              onBack={() => setRoute('progress')}
            />
          )}
        </main>

        {!isStudioFullscreenRoute && (
          <footer className="liquid-glass-chrome border-t border-white/75 mt-12">
            <div className="max-w-[1160px] mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
              <span>IELTS Writing &amp; Speaking Lab · Диагностика и тренировка</span>
              <span>Примерный балл платформы (AI estimate) · Не заменяет официальный сертификат IELTS</span>
            </div>
          </footer>
        )}
      </div>

      {pendingExam && (
        <PreExamCheckModal
          title={pendingExam.title}
          requireMicrophone={pendingExam.kind === 'speaking'}
          timerMinutes={
            pendingExam.kind === 'writing' ? pendingExam.session.timerMinutes : undefined
          }
          onCancel={() => setPendingExam(null)}
          onStart={(enteredFullscreen) => {
            if (pendingExam.kind === 'writing') {
              setActiveSession({
                ...pendingExam.session,
                enteredFullscreen,
              });
              setRoute('workspace');
            } else {
              setActiveSpeaking({
                ...pendingExam.speakingConfig,
                enteredFullscreen,
              });
              setRoute('speaking-workspace');
            }
            setPendingExam(null);
          }}
        />
      )}

      <LevelUpNotification
        event={levelUpEvent}
        onDismiss={() => setLevelUpEvent(null)}
        onViewProgress={() => {
          setLevelUpEvent(null);
          setRoute('progress');
        }}
      />

      {!levelUpEvent && (
        <AchievementUnlockToast
          achievement={unlockedToast}
          onDismiss={() => setUnlockedToast(null)}
          onViewAll={() => {
            setUnlockedToast(null);
            navigateWithScroll('settings');
          }}
        />
      )}

      {!isStudioFullscreenRoute && !pendingExam && (
        <OnboardingGuide
          open={onboardingOpen}
          currentRoute={route}
          onNavigate={navigateWithScroll}
          onClose={() => setOnboardingOpen(false)}
          reducedMotion={db.userProfile.reducedMotion}
        />
      )}

      {diagnosticRecalibrateOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-xs p-4 sm:p-6">
          <div className="max-w-[1160px] mx-auto my-2">
            <DiagnosticOnboardingWizard
              isRecalibration
              userProfile={db.userProfile}
              existingIntake={db.diagnosticIntake}
              onCancel={() => setDiagnosticRecalibrateOpen(false)}
              onCompleted={({ db: nextDb }) => {
                setDb(nextDb);
                setDiagnosticRecalibrateOpen(false);
                setRoute('study-plan');
              }}
            />
          </div>
        </div>
      )}

      {!isStudioFullscreenRoute && route !== 'coach' && (
        <VoiceCommandOverlay
          isSupported={voiceNav.isSupported}
          status={voiceNav.status}
          transcript={voiceNav.transcript}
          lastMatch={voiceNav.lastMatch}
          errorMessage={voiceNav.errorMessage}
          helpOpen={voiceHelpOpen}
          onCloseHelp={() => setVoiceHelpOpen(false)}
          onStopListening={voiceNav.stopListening}
          onStartListening={voiceNav.startListening}
          onNavigate={navigateWithScroll}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AIStatusProvider>
        <AppShell />
      </AIStatusProvider>
    </AuthProvider>
  );
}
