import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  Crown,
  Eye,
  FileText,
  Focus,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import type {
  AnalysisProgressEvent,
  AssessmentEngineMode,
  DraftEntry,
  IeltsFormat,
  MockTest,
  PracticeMode,
  Submission,
  VocabularyFlashcard,
  WritingTask,
} from '../types/ielts';
import { TaskVisual } from './TaskVisual';
import { AnalysisProgressPanel } from './AnalysisProgressPanel';
import { AIStatusIndicator } from './AIStatusIndicator';
import { FocusLockOverlay } from './FocusLockOverlay';
import { VocabularyBuilder } from './VocabularyBuilder';
import { useAIStatus } from '../contexts/AIStatusContext';
import { postSseStream } from '../utils/sseClient';
import { useScreenLock } from '../hooks/useScreenLock';
import { authorizedFetch } from '../utils/apiFetch';

export interface ActiveSessionConfig {
  sessionType: 'mock' | 'single';
  mode: 'mock' | PracticeMode;
  format: IeltsFormat;
  engineMode?: AssessmentEngineMode;
  mockTest?: MockTest;
  task1?: WritingTask;
  task2?: WritingTask;
  timerMinutes: number | null;
  draftKey: string;
  enteredFullscreen?: boolean;
}

interface WritingWorkspaceProps {
  session: ActiveSessionConfig;
  initialDraft?: DraftEntry;
  allDrafts?: Record<string, DraftEntry>;
  flashcards?: VocabularyFlashcard[];
  onFlashcardsUpdated?: (flashcards: VocabularyFlashcard[]) => void;
  onExit: () => void;
  onCompleted: (submission: Submission) => void;
  onDraftUpdated?: (draft: DraftEntry) => void;
  hasVipAccess?: boolean;
  onOpenPricing?: () => void;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function splitParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n|\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function formatTime(totalSeconds: number): string {
  const mins = Math.floor(Math.max(0, totalSeconds) / 60);
  const secs = Math.max(0, totalSeconds) % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const WritingWorkspace: React.FC<WritingWorkspaceProps> = ({
  session,
  initialDraft,
  allDrafts = {},
  flashcards = [],
  onFlashcardsUpdated,
  onExit,
  onCompleted,
  onDraftUpdated,
  hasVipAccess = true,
  onOpenPricing,
}) => {
  const hasTask1 = Boolean(session.task1);
  const hasTask2 = Boolean(session.task2);
  const isExamOrMock = session.mode === 'mock' || session.mode === 'exam';

  const [activeTaskTab, setActiveTaskTab] = useState<1 | 2>(hasTask1 ? 1 : 2);
  const [engineMode, setEngineMode] = useState<AssessmentEngineMode>(
    !hasVipAccess && session.engineMode === 'compare'
      ? 'internal'
      : session.engineMode ?? 'internal'
  );

  const [task1Text, setTask1Text] = useState<string>(() => {
    const local = localStorage.getItem(`draft_${session.draftKey}_t1`);
    return local ?? initialDraft?.task1Text ?? '';
  });
  const [task2Text, setTask2Text] = useState<string>(() => {
    const local = localStorage.getItem(`draft_${session.draftKey}_t2`);
    return local ?? initialDraft?.task2Text ?? '';
  });

  // Per-task Undo / Redo history stacks
  const [historyByTask, setHistoryByTask] = useState<{
    1: { entries: string[]; index: number };
    2: { entries: string[]; index: number };
  }>(() => ({
    1: {
      entries: [localStorage.getItem(`draft_${session.draftKey}_t1`) ?? initialDraft?.task1Text ?? ''],
      index: 0,
    },
    2: {
      entries: [localStorage.getItem(`draft_${session.draftKey}_t2`) ?? initialDraft?.task2Text ?? ''],
      index: 0,
    },
  }));

  const [confirmClear, setConfirmClear] = useState(false);
  const [showParagraphOutline, setShowParagraphOutline] = useState(false);

  const initialSec = useMemo(() => {
    if (session.timerMinutes === null) return 0;
    const total = session.timerMinutes * 60;
    if (initialDraft?.startedAtIso) {
      const elapsedSinceStart = Math.floor(
        (Date.now() - new Date(initialDraft.startedAtIso).getTime()) / 1000
      );
      if (Number.isFinite(elapsedSinceStart) && elapsedSinceStart > 0) {
        return Math.max(0, total - elapsedSinceStart);
      }
    }
    return initialDraft?.remainingSeconds && initialDraft.remainingSeconds > 0
      ? initialDraft.remainingSeconds
      : total;
  }, [session.timerMinutes, initialDraft]);

  const [secondsLeft, setSecondsLeft] = useState<number>(initialSec);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [timerPaused, setTimerPaused] = useState<boolean>(false);
  const [autoSubmitOnExpiry, setAutoSubmitOnExpiry] = useState<boolean>(isExamOrMock);
  const autoSubmittedRef = useRef(false);

  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');
  const [showHints, setShowHints] = useState<boolean>(session.mode === 'learning');
  const [showVocabBuilder, setShowVocabBuilder] = useState<boolean>(false);
  const [isFocusMode, setIsFocusMode] = useState<boolean>(false);
  const [showFocusPromptPeek, setShowFocusPromptPeek] = useState<boolean>(false);

  const {
    isStrictEnabled: strictFocusEnabled,
    isLocked: isFocusLocked,
    lockReason: focusLockReason,
    focusEvents,
    lockStatus,
    engageScreenLock: engageStrictFocus,
    releaseScreenLock,
  } = useScreenLock({
    initialEnabled: Boolean(isExamOrMock || session.enteredFullscreen),
    lockPromptCopy: true,
  });

  const focusViolations = focusEvents.length;
  const { beginProcessing, updateProcessing, endProcessing } = useAIStatus();
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [analysisProgress, setAnalysisProgress] = useState<AnalysisProgressEvent | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDraftBookmarked, setIsDraftBookmarked] = useState<boolean>(() =>
    Boolean(initialDraft?.bookmarked)
  );
  const [isTogglingBookmark, setIsTogglingBookmark] = useState<boolean>(false);

  useEffect(() => {
    setIsDraftBookmarked(Boolean(initialDraft?.bookmarked));
  }, [session.draftKey, initialDraft?.bookmarked]);

  const task1Words = useMemo(() => countWords(task1Text), [task1Text]);
  const task2Words = useMemo(() => countWords(task2Text), [task2Text]);

  const currentTask = activeTaskTab === 1 ? session.task1 : session.task2;
  const currentText = activeTaskTab === 1 ? task1Text : task2Text;
  const currentWords = activeTaskTab === 1 ? task1Words : task2Words;
  const minWordGoal = activeTaskTab === 1 ? 150 : 250;
  const currentChars = currentText.length;
  const currentParagraphs = useMemo(() => splitParagraphs(currentText), [currentText]);

  const activeHistory = historyByTask[activeTaskTab];
  const canUndo = activeHistory.index > 0;
  const canRedo = activeHistory.index < activeHistory.entries.length - 1;

  const latestRef = useRef({
    task1Text,
    task2Text,
    secondsLeft,
    activeTaskTab,
    showParagraphOutline,
    showHints,
    elapsedSec,
  });
  latestRef.current = {
    task1Text,
    task2Text,
    secondsLeft,
    activeTaskTab,
    showParagraphOutline,
    showHints,
    elapsedSec,
  };

  interface TaskPhaseTimingState {
    planningSec: number;
    writingSec: number;
    reviewingSec: number;
    peakWords: number;
    lastEditAtMs: number;
    lastGrowthAtMs: number;
  }

  const phaseTimingRef = useRef<{ 1: TaskPhaseTimingState; 2: TaskPhaseTimingState } | null>(null);
  if (!phaseTimingRef.current) {
    const emptyState = (initialWords: number): TaskPhaseTimingState => ({
      planningSec: 0,
      writingSec: 0,
      reviewingSec: 0,
      peakWords: initialWords,
      lastEditAtMs: 0,
      lastGrowthAtMs: 0,
    });
    let restored: Partial<Record<'1' | '2', Partial<TaskPhaseTimingState>>> | null = null;
    try {
      const raw = localStorage.getItem(`draft_${session.draftKey}_timing`);
      if (raw) restored = JSON.parse(raw);
    } catch {
      restored = null;
    }
    const t1InitWords = countWords(task1Text);
    const t2InitWords = countWords(task2Text);
    phaseTimingRef.current = {
      1: {
        ...emptyState(t1InitWords),
        planningSec: Math.max(0, Math.round(restored?.['1']?.planningSec ?? 0)),
        writingSec: Math.max(0, Math.round(restored?.['1']?.writingSec ?? 0)),
        reviewingSec: Math.max(0, Math.round(restored?.['1']?.reviewingSec ?? 0)),
        peakWords: Math.max(t1InitWords, Math.round(restored?.['1']?.peakWords ?? 0)),
      },
      2: {
        ...emptyState(t2InitWords),
        planningSec: Math.max(0, Math.round(restored?.['2']?.planningSec ?? 0)),
        writingSec: Math.max(0, Math.round(restored?.['2']?.writingSec ?? 0)),
        reviewingSec: Math.max(0, Math.round(restored?.['2']?.reviewingSec ?? 0)),
        peakWords: Math.max(t2InitWords, Math.round(restored?.['2']?.peakWords ?? 0)),
      },
    };
  }

  const updateCurrentTaskText = useCallback(
    (nextText: string, recordHistory = true) => {
      if (activeTaskTab === 1) setTask1Text(nextText);
      else setTask2Text(nextText);

      if (phaseTimingRef.current) {
        const st = phaseTimingRef.current[activeTaskTab];
        const now = Date.now();
        const words = countWords(nextText);
        st.lastEditAtMs = now;
        if (nextText.trim() === '') {
          st.peakWords = 0;
        } else if (words > st.peakWords) {
          st.peakWords = words;
          st.lastGrowthAtMs = now;
        }
      }

      if (!recordHistory) return;
      setHistoryByTask((prev) => {
        const cur = prev[activeTaskTab];
        if (cur.entries[cur.index] === nextText) return prev;
        const sliced = cur.entries.slice(0, cur.index + 1);
        const updated = [...sliced, nextText].slice(-40);
        return {
          ...prev,
          [activeTaskTab]: {
            entries: updated,
            index: updated.length - 1,
          },
        };
      });
    },
    [activeTaskTab]
  );

  const handleUndo = useCallback(() => {
    setHistoryByTask((prev) => {
      const cur = prev[activeTaskTab];
      if (cur.index <= 0) return prev;
      const nextIdx = cur.index - 1;
      const val = cur.entries[nextIdx];
      if (activeTaskTab === 1) setTask1Text(val);
      else setTask2Text(val);
      if (phaseTimingRef.current) {
        phaseTimingRef.current[activeTaskTab].lastEditAtMs = Date.now();
      }
      return { ...prev, [activeTaskTab]: { ...cur, index: nextIdx } };
    });
  }, [activeTaskTab]);

  const handleRedo = useCallback(() => {
    setHistoryByTask((prev) => {
      const cur = prev[activeTaskTab];
      if (cur.index >= cur.entries.length - 1) return prev;
      const nextIdx = cur.index + 1;
      const val = cur.entries[nextIdx];
      if (activeTaskTab === 1) setTask1Text(val);
      else setTask2Text(val);
      if (phaseTimingRef.current) {
        phaseTimingRef.current[activeTaskTab].lastEditAtMs = Date.now();
      }
      return { ...prev, [activeTaskTab]: { ...cur, index: nextIdx } };
    });
  }, [activeTaskTab]);

  // Timer tick + automatic Planning / Writing / Reviewing phase tracking
  useEffect(() => {
    if (timerPaused && !(session.timerMinutes !== null && isExamOrMock)) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
      if (session.timerMinutes !== null) {
        setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
      }
      if (phaseTimingRef.current) {
        const {
          activeTaskTab: tab,
          task1Text: t1,
          task2Text: t2,
          showParagraphOutline: outlineOpen,
          showHints: hintsOpen,
          elapsedSec: curElapsed,
        } = latestRef.current;
        const st = phaseTimingRef.current[tab];
        const words = countWords(tab === 1 ? t1 : t2);
        const now = Date.now();
        const idleSinceEditMs = st.lastEditAtMs > 0 ? now - st.lastEditAtMs : Infinity;
        const idleSinceGrowthMs = st.lastGrowthAtMs > 0 ? now - st.lastGrowthAtMs : Infinity;

        if (words < 4 || (hintsOpen && words < 12)) {
          st.planningSec += 1;
        } else if (
          words >= 35 &&
          (idleSinceGrowthMs > 12000 ||
            (idleSinceEditMs > 6000 && words >= Math.max(0, st.peakWords - 2)) ||
            outlineOpen)
        ) {
          st.reviewingSec += 1;
        } else {
          st.writingSec += 1;
        }

        if ((curElapsed + 1) % 5 === 0) {
          try {
            localStorage.setItem(
              `draft_${session.draftKey}_timing`,
              JSON.stringify(phaseTimingRef.current)
            );
          } catch {
            // ignore storage quota
          }
        }
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [session.timerMinutes, session.draftKey, timerPaused, isExamOrMock]);

  // Instant localStorage save + debounced server auto-save
  useEffect(() => {
    localStorage.setItem(`draft_${session.draftKey}_t1`, task1Text);
    localStorage.setItem(`draft_${session.draftKey}_t2`, task2Text);
    setSaveState('saving');

    const timer = window.setTimeout(async () => {
      try {
        await authorizedFetch(`/api/drafts/${encodeURIComponent(session.draftKey)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            task1Text,
            task2Text,
            remainingSeconds: latestRef.current.secondsLeft,
          }),
        });
      } catch {
        // localStorage already preserves the draft even offline
      } finally {
        setSaveState('saved');
      }
    }, 800);

    return () => window.clearTimeout(timer);
  }, [task1Text, task2Text, session.draftKey]);

  const handleToggleDraftBookmark = useCallback(async () => {
    if (isTogglingBookmark) return;
    const nextVal = !isDraftBookmarked;
    setIsTogglingBookmark(true);
    setIsDraftBookmarked(nextVal);
    try {
      const res = await authorizedFetch(
        `/api/drafts/${encodeURIComponent(session.draftKey)}/bookmark`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bookmarked: nextVal,
            bookmarkTitle: session.mockTest ? session.mockTest.title : currentTask?.title,
            task1Text,
            task2Text,
            remainingSeconds: latestRef.current.secondsLeft,
          }),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as { draft?: DraftEntry };
        if (data.draft) {
          setIsDraftBookmarked(Boolean(data.draft.bookmarked));
          onDraftUpdated?.(data.draft);
        }
      } else {
        setIsDraftBookmarked(!nextVal);
      }
    } catch {
      setIsDraftBookmarked(!nextVal);
    } finally {
      setIsTogglingBookmark(false);
    }
  }, [
    isTogglingBookmark,
    isDraftBookmarked,
    session.draftKey,
    session.mockTest,
    currentTask?.title,
    task1Text,
    task2Text,
    onDraftUpdated,
  ]);

  const handleSubmit = useCallback(async () => {
    setErrorMsg(null);
    if (session.sessionType === 'mock') {
      if (!task1Text.trim() && !task2Text.trim()) {
        setErrorMsg('Напишите ответ хотя бы на одно задание перед отправкой на проверку.');
        return;
      }
    } else if (!currentText.trim()) {
      setErrorMsg('Введите ваш ответ перед отправкой на проверку.');
      return;
    }

    setIsSubmitting(true);
    beginProcessing('Проверка эссе IELTS', 2);
    setAnalysisProgress({
      percent: 4,
      stageKey: 'connect',
      stage:
        engineMode === 'internal'
          ? 'Запуск Internal IELTS Examiner'
          : engineMode === 'compare'
          ? 'Двойная проверка: Internal + External AI'
          : 'Подключение к External AI',
      detail: 'Инициализируем разбор работы…',
      charsReceived: 0,
      annotationsDetected: 0,
      elapsedSec: 0,
      estimatedRemainingSec: null,
    });

    try {
      const payload: Record<string, unknown> = {
        mode: session.mode,
        format: session.format,
        engineMode,
        mockTestId: session.mockTest?.id,
        draftKey: session.draftKey,
        focusEvents,
      };

      const buildTimingPayload = (taskNum: 1 | 2, fallbackRatio: number) => {
        const tracked = phaseTimingRef.current?.[taskNum];
        const trackedTotal = tracked
          ? tracked.planningSec + tracked.writingSec + tracked.reviewingSec
          : 0;
        if (tracked && trackedTotal > 0) {
          return {
            timeSpentSec: trackedTotal,
            timeDistribution: {
              planningSec: tracked.planningSec,
              writingSec: tracked.writingSec,
              reviewingSec: tracked.reviewingSec,
              totalSec: trackedTotal,
              source: 'tracked' as const,
            },
          };
        }
        const fallbackSec =
          session.sessionType === 'mock'
            ? Math.round(elapsedSec * fallbackRatio)
            : elapsedSec;
        return { timeSpentSec: fallbackSec };
      };

      if (session.task1 && task1Text.trim()) {
        const timing1 = buildTimingPayload(1, 0.35);
        payload.task1 = {
          taskId: session.task1.id,
          essayText: task1Text,
          ...timing1,
        };
      }
      if (session.task2 && task2Text.trim()) {
        const timing2 = buildTimingPayload(2, 0.65);
        payload.task2 = {
          taskId: session.task2.id,
          essayText: task2Text,
          ...timing2,
        };
      }

      const data = await postSseStream<{ submission: Submission }>(
        '/api/submissions/evaluate-stream',
        payload,
        (evt) => {
          setAnalysisProgress(evt);
          updateProcessing(evt.percent, evt.stage);
        }
      );

      localStorage.removeItem(`draft_${session.draftKey}_t1`);
      localStorage.removeItem(`draft_${session.draftKey}_t2`);
      localStorage.removeItem(`draft_${session.draftKey}_timing`);
      releaseScreenLock(true);
      onCompleted(data.submission);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Ошибка при отправке работы. Ваш текст сохранён.'
      );
    } finally {
      setIsSubmitting(false);
      setAnalysisProgress(null);
      endProcessing();
    }
  }, [
    session,
    task1Text,
    task2Text,
    currentText,
    engineMode,
    focusEvents,
    elapsedSec,
    beginProcessing,
    updateProcessing,
    endProcessing,
    releaseScreenLock,
    onCompleted,
  ]);

  // Auto-submit when timer expires if enabled
  useEffect(() => {
    if (
      session.timerMinutes !== null &&
      secondsLeft === 0 &&
      autoSubmitOnExpiry &&
      !isSubmitting &&
      !autoSubmittedRef.current &&
      (task1Text.trim().length > 0 || task2Text.trim().length > 0)
    ) {
      autoSubmittedRef.current = true;
      void handleSubmit();
    }
  }, [
    session.timerMinutes,
    secondsLeft,
    autoSubmitOnExpiry,
    isSubmitting,
    task1Text,
    task2Text,
    handleSubmit,
  ]);

  const toggleFocusMode = useCallback(() => {
    setIsFocusMode((prev) => {
      const next = !prev;
      if (!next) setShowFocusPromptPeek(false);
      setConfirmClear(false);
      return next;
    });
  }, []);

  // Keyboard shortcuts for Focus Mode (Ctrl/Cmd+Shift+F to toggle, Esc to exit)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFocusMode();
        return;
      }
      if (e.key === 'Escape' && isFocusMode && !isFocusLocked) {
        if (showFocusPromptPeek) {
          setShowFocusPromptPeek(false);
        } else {
          setIsFocusMode(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFocusMode, isFocusLocked, showFocusPromptPeek, toggleFocusMode]);

  if (!currentTask) return null;

  const isUnderWordGoal = currentWords > 0 && currentWords < minWordGoal;

  return (
    <div
      className={`flex flex-col transition-colors ${
        isFocusMode
          ? 'min-h-screen bg-[#FAFBFD]'
          : 'min-h-[calc(100vh-4rem)] bg-slate-50'
      }`}
    >
      {/* Workspace Toolbar */}
      <div
        className={`border-b px-6 transition-colors ${
          isFocusMode
            ? 'bg-[#FAFBFD] border-slate-200/70 py-2.5'
            : 'bg-white border-slate-200 py-3'
        }`}
      >
        <div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-4">
          {isFocusMode ? (
            <>
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-xs font-medium text-slate-500 truncate max-w-xs sm:max-w-md">
                  {session.mockTest ? session.mockTest.title : currentTask.title}
                </span>

                {hasTask1 && hasTask2 && (
                  <div className="inline-flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveTaskTab(1)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        activeTaskTab === 1
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Task 1
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTaskTab(2)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        activeTaskTab === 2
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Task 2
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setShowFocusPromptPeek((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showFocusPromptPeek
                      ? 'bg-blue-50 text-blue-800 border border-blue-200'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  {showFocusPromptPeek ? 'Скрыть задание' : 'Задание'}
                </button>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {currentWords} / {minWordGoal}+ сл.
                </span>

                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-mono tabular-nums font-medium ${
                    session.timerMinutes !== null && secondsLeft <= 300
                      ? 'text-red-700 font-semibold'
                      : 'text-slate-600'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  {session.timerMinutes !== null
                    ? formatTime(secondsLeft)
                    : `Untimed · ${formatTime(elapsedSec)}`}
                </span>

                <button
                  type="button"
                  onClick={toggleFocusMode}
                  aria-pressed={true}
                  title="Выйти из Focus Mode (Esc)"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  Focus Mode
                </button>

                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span className="font-mono tabular-nums">
                        Анализ {analysisProgress?.percent ?? 0}%
                      </span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      Отправить на проверку
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-4 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    releaseScreenLock(true);
                    onExit();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Выйти
                </button>
                <div className="h-4 w-px bg-slate-200 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {session.mockTest ? session.mockTest.title : currentTask.title}
                  </p>
                  <p className="text-xs text-slate-500">
                    {session.format === 'academic' ? 'IELTS Academic' : 'General Training'} ·{' '}
                    {session.mode === 'mock'
                      ? 'Full Writing Mock Test'
                      : session.mode === 'exam'
                      ? 'Exam Mode'
                      : session.mode === 'learning'
                      ? 'Learning Mode'
                      : 'Practice Mode'}
                  </p>
                </div>
              </div>

              {/* Task Switcher in Mock Test */}
              {hasTask1 && hasTask2 && (
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTaskTab(1)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      activeTaskTab === 1
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Task 1 · {task1Words}/150+
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTaskTab(2)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      activeTaskTab === 2
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Task 2 · {task2Words}/250+
                  </button>
                </div>
              )}

              {/* Switch Engine without losing essay */}
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
                {(
                  [
                    { id: 'internal', label: 'Internal', icon: Cpu },
                    { id: 'external', label: 'External AI', icon: Sparkles },
                    { id: 'compare', label: 'Compare Both', icon: Scale },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = engineMode === opt.id;
                  const locked = opt.id === 'compare' && !hasVipAccess;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => {
                        if (locked) {
                          setErrorMsg(
                            'Двойная проверка Compare Both доступна только по VIP-подписке. Ваш черновик автоматически сохранён.'
                          );
                          return;
                        }
                        setEngineMode(opt.id);
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Icon className={`w-3 h-3 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
                      {opt.label}
                      {locked && <Crown className="w-3 h-3 text-[#FF4B3A]" />}
                    </button>
                  );
                })}
              </div>

              {/* Timer, Controls, Focus Mode, Screen Lock & Submit */}
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <span className="text-xs text-slate-500 hidden 2xl:inline">
                  {saveState === 'saving' ? 'Сохранение…' : 'Сохранено'}
                </span>

                <AIStatusIndicator compact />

                {session.timerMinutes !== null ? (
                  <div className="inline-flex items-center gap-1.5">
                    <div
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-mono tabular-nums font-semibold ${
                        secondsLeft <= 300
                          ? 'border-red-300 bg-red-50 text-red-700'
                          : 'border-slate-200 bg-slate-50 text-slate-800'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" />
                      {formatTime(secondsLeft)}
                    </div>
                    {!isExamOrMock && (
                      <>
                        <button
                          type="button"
                          onClick={() => setTimerPaused((p) => !p)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                          title={timerPaused ? 'Продолжить таймер' : 'Пауза'}
                        >
                          {timerPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTimerPaused(false);
                            autoSubmittedRef.current = false;
                            setSecondsLeft((session.timerMinutes ?? 20) * 60);
                          }}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                          title="Сбросить таймер"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono tabular-nums text-slate-700">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Untimed · {formatTime(elapsedSec)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTimerPaused((p) => !p)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                      title={timerPaused ? 'Продолжить секундомер' : 'Пауза'}
                    >
                      {timerPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={toggleFocusMode}
                  aria-pressed={false}
                  title="Focus Mode — скрыть все отвлекающие элементы (Ctrl+Shift+F)"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Focus className="w-3.5 h-3.5" />
                  Focus Mode
                </button>

                {!strictFocusEnabled ? (
                  <button
                    type="button"
                    onClick={engageStrictFocus}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    Screen Lock
                  </button>
                ) : (
                  <span
                    title={`Fullscreen: ${lockStatus.fullscreenActive ? 'ON' : 'OFF'} · Wake Lock: ${lockStatus.wakeLockActive ? 'ON' : 'OFF'} · Keyboard Lock: ${lockStatus.keyboardLocked ? 'ON' : 'Fallback'}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Screen Lock
                  </span>
                )}

                <button
                  type="button"
                  onClick={handleToggleDraftBookmark}
                  disabled={isTogglingBookmark}
                  title={
                    isDraftBookmarked
                      ? 'Убрать черновик из Saved Essays'
                      : 'Добавить черновик в Saved Essays'
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isDraftBookmarked
                      ? 'bg-blue-50 border-blue-200 text-blue-800'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {isDraftBookmarked ? (
                    <BookmarkCheck className="w-3.5 h-3.5 text-blue-700" />
                  ) : (
                    <Bookmark className="w-3.5 h-3.5" />
                  )}
                  {isDraftBookmarked ? 'В закладках' : 'В закладки'}
                </button>

                {!isExamOrMock && onFlashcardsUpdated && (
                  <button
                    type="button"
                    onClick={() => setShowVocabBuilder((v) => !v)}
                    aria-expanded={showVocabBuilder}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      showVocabBuilder
                        ? 'bg-blue-700 border-blue-700 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Vocabulary</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span className="font-mono tabular-nums">
                        Анализ {analysisProgress?.percent ?? 0}%
                      </span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      Отправить на проверку
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <FocusLockOverlay
        visible={strictFocusEnabled && isFocusLocked}
        reason={focusLockReason}
        violationCount={focusViolations}
        sessionTitle={session.mockTest ? session.mockTest.title : currentTask.title}
        onUnlockAndReenterFullscreen={engageStrictFocus}
        onEmergencyExit={() => {
          releaseScreenLock(true);
          onExit();
        }}
      />

      {!isFocusMode && strictFocusEnabled && focusViolations > 0 && !isFocusLocked && (
        <div className="bg-amber-50 border-b border-amber-200 px-6 py-2">
          <div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
            <span className="inline-flex items-center gap-2 font-medium">
              <Lock className="w-3.5 h-3.5 text-amber-700" />
              Screen Lock активен · Зафиксировано выходов из окна: {focusViolations}
            </span>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="max-w-[1360px] w-full mx-auto px-6 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            <span className="inline-flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </span>
            {!hasVipAccess && onOpenPricing && errorMsg.includes('VIP') && (
              <button
                type="button"
                onClick={onOpenPricing}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#FF4B3A] hover:bg-[#e84232] rounded-lg cursor-pointer whitespace-nowrap"
              >
                Открыть VIP-тарифы
              </button>
            )}
          </div>
        </div>
      )}

      {!isExamOrMock && !isFocusMode && showVocabBuilder && onFlashcardsUpdated && (
        <div className="max-w-[1360px] w-full mx-auto px-6 pt-4">
          <VocabularyBuilder
            drafts={allDrafts}
            flashcards={flashcards}
            onFlashcardsUpdated={onFlashcardsUpdated}
            compact
            hasVipAccess={hasVipAccess}
            onOpenPricing={onOpenPricing}
            liveDraft={{
              draftKey: session.draftKey,
              title: session.mockTest ? session.mockTest.title : currentTask.title,
              task1Text,
              task2Text,
            }}
          />
        </div>
      )}

      {/* Split Workspace (Normal) OR Centered Distraction-Free Canvas (Focus Mode) */}
      <div
        className={`flex-1 w-full mx-auto px-6 py-6 ${
          isFocusMode
            ? showFocusPromptPeek
              ? 'max-w-[1200px] grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch'
              : 'max-w-3xl flex flex-col'
            : 'max-w-[1360px] grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch'
        }`}
      >
        {/* Left: Task Prompt & Visual (hidden in Focus Mode unless explicitly peeked) */}
        {(!isFocusMode || showFocusPromptPeek) && (
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between overflow-y-auto max-h-[calc(100vh-11rem)]">
          <div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-blue-700">
                Task {currentTask.taskNumber} · {currentTask.taskType}
              </span>
              <span className="text-xs text-slate-500">
                {currentTask.taskNumber === 1 ? 'Рекомендация: 20 мин' : 'Рекомендация: 40 мин'}
              </span>
            </div>

            <h2 className="text-xl font-semibold text-slate-900 mt-2">
              {currentTask.title}
            </h2>

            <div className="mt-4 text-sm text-slate-800 leading-relaxed whitespace-pre-line">
              {currentTask.promptText}
            </div>

            {currentTask.bulletPoints && currentTask.bulletPoints.length > 0 && (
              <div className="mt-4 p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-xs font-semibold text-slate-700 mb-2">
                  В письме обязательно раскройте:
                </p>
                <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-800">
                  {currentTask.bulletPoints.map((bp, i) => (
                    <li key={i}>{bp}</li>
                  ))}
                </ul>
              </div>
            )}

            <TaskVisual task={currentTask} />

            {/* Learning Mode Study Guide */}
            {session.mode === 'learning' && currentTask.learningHints && (
              <div className="mt-6 border border-slate-200 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowHints((v) => !v)}
                  className="w-full px-4 py-3 bg-slate-50 flex items-center justify-between text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-blue-700" />
                    Учебные подсказки (Learning Mode)
                  </span>
                  {showHints ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {showHints && (
                  <div className="p-4 space-y-4 text-xs text-slate-700 bg-white">
                    <div>
                      <p className="font-semibold text-slate-900 mb-1.5">Рекомендуемый план:</p>
                      <ul className="space-y-1 list-disc pl-4">
                        {currentTask.learningHints.outline.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900 mb-1.5">Полезные выражения:</p>
                      <p className="text-slate-700 font-mono">
                        {currentTask.learningHints.keyVocabulary.join(' · ')}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900 mb-1.5">Частые ловушки:</p>
                      <ul className="space-y-1 list-disc pl-4">
                        {currentTask.learningHints.pitfalls.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Минимум {minWordGoal} слов.
              {session.sessionType === 'mock' && ' Task 2 имеет двойной вес.'}
            </span>
            {session.timerMinutes !== null && !isExamOrMock && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoSubmitOnExpiry}
                  onChange={(e) => setAutoSubmitOnExpiry(e.target.checked)}
                  className="accent-blue-700"
                />
                <span>Автоотправка по таймеру</span>
              </label>
            )}
          </div>
        </div>
        )}

        {/* Right: Distraction-Free Essay Sheet + Editor Controls */}
        <div
          className={`bg-white border rounded-xl flex flex-col overflow-hidden ${
            isFocusMode
              ? showFocusPromptPeek
                ? 'lg:col-span-7 border-slate-200 min-h-[calc(100vh-8.5rem)]'
                : 'flex-1 border-slate-200/90 min-h-[calc(100vh-7.5rem)]'
              : 'lg:col-span-7 border-slate-200 min-h-[540px]'
          }`}
        >
          {!isFocusMode && (
          <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Бланк ответа · Task {activeTaskTab}
              </span>
              <span className="text-xs text-slate-400">·</span>
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo || isSubmitting}
                className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/70 disabled:opacity-35 cursor-pointer"
                title="Отменить (Ctrl+Z)"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={!canRedo || isSubmitting}
                className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/70 disabled:opacity-35 cursor-pointer"
                title="Повторить (Ctrl+Shift+Z)"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setShowParagraphOutline((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  showParagraphOutline
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-200/60'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Абзацы ({currentParagraphs.length})
              </button>

              {!confirmClear ? (
                <button
                  type="button"
                  disabled={!currentText || isSubmitting}
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-600 hover:text-red-700 disabled:opacity-35 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Очистить
                </button>
              ) : (
                <span className="inline-flex items-center gap-2 text-xs bg-red-50 border border-red-200 rounded-md px-2 py-1">
                  <span className="text-red-800">Очистить текст?</span>
                  <button
                    type="button"
                    onClick={() => {
                      updateCurrentTaskText('', true);
                      setConfirmClear(false);
                    }}
                    className="font-semibold text-red-700 hover:underline cursor-pointer"
                  >
                    Да
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="text-slate-600 hover:underline cursor-pointer"
                  >
                    Нет
                  </button>
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
              <span className="text-slate-500">{currentParagraphs.length} абз.</span>
              <span className="text-slate-500">{currentChars} симв.</span>
              <span
                className={
                  currentWords >= minWordGoal
                    ? 'text-emerald-700 font-semibold'
                    : isUnderWordGoal
                    ? 'text-amber-700 font-semibold'
                    : 'text-slate-700 font-medium'
                }
              >
                {currentWords} / {minWordGoal}+ слов
              </span>
            </div>
          </div>
          )}

          {!isFocusMode && isUnderWordGoal && (
            <div className="px-5 py-2 bg-amber-50/70 border-b border-amber-200 text-xs text-amber-900">
              Объём ниже минимального порога IELTS ({currentWords} из {minWordGoal} слов). Слишком
              короткий ответ ограничивает балл по Task Achievement / Task Response.
            </div>
          )}

          {!isFocusMode && showParagraphOutline && (
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2 max-h-48 overflow-y-auto">
              <p className="text-xs font-semibold text-slate-700">
                Структура абзацев и объём каждого блока
              </p>
              {currentParagraphs.length === 0 ? (
                <p className="text-xs text-slate-500">Разделяйте абзацы пустой строкой или Enter.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {currentParagraphs.map((para, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-800">Абзац {idx + 1}</p>
                        <p className="text-slate-600 truncate mt-0.5">{para}</p>
                      </div>
                      <span className="font-mono tabular-nums text-slate-700 font-semibold shrink-0">
                        {countWords(para)} сл.
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {isSubmitting && <AnalysisProgressPanel progress={analysisProgress} />}

          <textarea
            value={currentText}
            onChange={(e) => updateCurrentTaskText(e.target.value, true)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                if (e.shiftKey) handleRedo();
                else handleUndo();
              }
            }}
            placeholder={
              activeTaskTab === 1
                ? 'Start writing your Task 1 response here in English...'
                : 'Start writing your Task 2 essay here in English...'
            }
            spellCheck={false}
            disabled={isSubmitting}
            className={`flex-1 w-full text-slate-900 placeholder:text-slate-400 resize-none focus:outline-none bg-white ${
              isFocusMode
                ? 'p-8 sm:p-12 text-[16px] leading-[1.85]'
                : 'p-6 text-[15px] leading-[1.75]'
            }`}
          />
        </div>
      </div>
    </div>
  );
};
