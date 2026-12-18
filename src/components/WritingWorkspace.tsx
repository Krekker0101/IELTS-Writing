import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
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
  Repeat,
  RotateCcw,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  Undo2,
  Wand2,
  X,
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
import { PreWritingOutlineCoach } from './PreWritingOutlineCoach';
import { VocabularyBuilder } from './VocabularyBuilder';
import { useAIStatus } from '../contexts/AIStatusContext';
import { postSseStream } from '../utils/sseClient';
import { useScreenLock } from '../hooks/useScreenLock';
import { authorizedFetch } from '../utils/apiFetch';
import { useTranslation } from 'react-i18next';
import {
  analyzeLexicalVariety,
  applyLexicalReplacement,
  findActiveWordUpgradeAtCursor,
  formatSuggestionForMatch,
  type ActiveLexicalMatch,
} from '../utils/lexicalUpgradeEngine';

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
  const { t } = useTranslation();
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
  const [showOutlineCoach, setShowOutlineCoach] = useState<boolean>(false);
  const [isFocusMode, setIsFocusMode] = useState<boolean>(false);
  const [showFocusPromptPeek, setShowFocusPromptPeek] = useState<boolean>(false);
  const [showMobilePrompt, setShowMobilePrompt] = useState<boolean>(true);
  const [viewportHeightPx, setViewportHeightPx] = useState<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [showLexicalCoach, setShowLexicalCoach] = useState<boolean>(true);
  const [activeLexicalMatch, setActiveLexicalMatch] = useState<ActiveLexicalMatch | null>(null);
  const [dismissedMatchKey, setDismissedMatchKey] = useState<string | null>(null);
  const [lastReplacedNotice, setLastReplacedNotice] = useState<string | null>(null);
  const replaceNoticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const syncViewport = () => {
      if (window.innerWidth < 1024) {
        setViewportHeightPx(Math.round(vv.height));
      } else {
        setViewportHeightPx(null);
      }
    };
    syncViewport();
    vv.addEventListener('resize', syncViewport);
    window.addEventListener('resize', syncViewport);
    return () => {
      vv.removeEventListener('resize', syncViewport);
      window.removeEventListener('resize', syncViewport);
    };
  }, []);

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

  const handleInsertOutlineSnippet = useCallback(
    (snippet: string, asParagraph = true) => {
      const clean = snippet.trim();
      if (!clean) return;
      const base = currentText.trimEnd();
      if (!base) {
        updateCurrentTaskText(clean, true);
        return;
      }
      const sep = asParagraph ? '\n\n' : base.endsWith('\n') ? '' : ' ';
      updateCurrentTaskText(`${base}${sep}${clean}`, true);
    },
    [currentText, updateCurrentTaskText]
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

  const lexicalReport = useMemo(
    () => (!isExamOrMock && !isFocusMode ? analyzeLexicalVariety(currentText) : null),
    [currentText, isExamOrMock, isFocusMode]
  );

  const inspectCaretForLexicalUpgrade = useCallback(
    (textValue: string, selStart: number, selEnd: number) => {
      if (isExamOrMock || isFocusMode || !showLexicalCoach) {
        setActiveLexicalMatch(null);
        return;
      }
      const match = findActiveWordUpgradeAtCursor(textValue, selStart, selEnd);
      setActiveLexicalMatch(match);
      if (!match) {
        setDismissedMatchKey(null);
      }
    },
    [isExamOrMock, isFocusMode, showLexicalCoach]
  );

  useEffect(() => {
    setActiveLexicalMatch(null);
    setDismissedMatchKey(null);
    setLastReplacedNotice(null);
  }, [activeTaskTab]);

  useEffect(() => {
    return () => {
      if (replaceNoticeTimerRef.current) {
        window.clearTimeout(replaceNoticeTimerRef.current);
      }
    };
  }, []);

  const handleJumpToLexicalSpan = useCallback(
    (start: number, end: number) => {
      setShowLexicalCoach(true);
      setDismissedMatchKey(null);
      const match = findActiveWordUpgradeAtCursor(currentText, start, end);
      setActiveLexicalMatch(match);
      requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(start, end);
      });
    },
    [currentText]
  );

  const handleDismissLexicalPopup = useCallback(() => {
    if (!activeLexicalMatch) return;
    setDismissedMatchKey(`${activeLexicalMatch.ruleId}:${activeLexicalMatch.start}`);
  }, [activeLexicalMatch]);

  const handleApplySynonymUpgrade = useCallback(
    (chosenPhraseEn: string) => {
      if (!activeLexicalMatch) return;
      const { nextText, nextCaretPos, appliedPhrase } = applyLexicalReplacement(
        currentText,
        activeLexicalMatch,
        chosenPhraseEn
      );
      updateCurrentTaskText(nextText, true);
      setActiveLexicalMatch(null);
      setDismissedMatchKey(null);
      setLastReplacedNotice(t('lexicalCoach.popupReplacedNotice', { phrase: appliedPhrase }));
      if (replaceNoticeTimerRef.current) {
        window.clearTimeout(replaceNoticeTimerRef.current);
      }
      replaceNoticeTimerRef.current = window.setTimeout(() => {
        setLastReplacedNotice(null);
      }, 2400);

      requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(nextCaretPos, nextCaretPos);
      });
    },
    [activeLexicalMatch, currentText, updateCurrentTaskText, t]
  );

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
        setErrorMsg(t('workspace.draftNotReadyMock'));
        return;
      }
    } else if (!currentText.trim()) {
      setErrorMsg(t('workspace.draftNotReadySingle'));
      return;
    }

    setIsSubmitting(true);
    beginProcessing(t('workspace.startSubmittingTitle'), 2);
    setAnalysisProgress({
      percent: 4,
      stageKey: 'connect',
      stage:
        engineMode === 'internal'
          ? t('workspace.stageInternal')
          : engineMode === 'compare'
          ? t('workspace.stageCompare')
          : t('workspace.stageExternal'),
      detail: t('workspace.detailInit'),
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
          : t('workspace.submitErrFallback')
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
    t,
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
      style={viewportHeightPx ? { minHeight: `${viewportHeightPx}px` } : undefined}
      className={`flex flex-col transition-colors ${
        isFocusMode || isExamOrMock
          ? 'min-h-screen bg-[#FAFBFD]'
          : 'min-h-[calc(100vh-4rem)] bg-slate-50'
      }`}
    >
      {/* Sticky Workspace Toolbar — keeps timer & word count visible even with mobile keyboard open */}
      <div
        className={`sticky top-0 z-30 border-b px-3 sm:px-6 transition-colors ${
          isFocusMode || isExamOrMock
            ? 'bg-[#FAFBFD]/95 backdrop-blur-xs border-slate-200/80 py-2.5'
            : 'bg-white/95 backdrop-blur-xs border-slate-200 py-2.5 sm:py-3'
        }`}
      >
        <div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-2 sm:gap-4 min-w-0">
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
                  {showFocusPromptPeek ? t('workspace.hidePromptBtn') : t('workspace.showPromptBtn')}
                </button>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {t('workspace.wordsOverMinShort', { words: currentWords, min: minWordGoal })}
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
                    : t('workspace.untimedElapsed', { time: formatTime(elapsedSec) })}
                </span>

                <button
                  type="button"
                  onClick={toggleFocusMode}
                  aria-pressed={true}
                  title={t('workspace.exitFocusTitle')}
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
                        {t('workspace.analyzingPct', { pct: analysisProgress?.percent ?? 0 })}
                      </span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      {t('workspace.submitForCheckBtn')}
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    releaseScreenLock(true);
                    onExit();
                  }}
                  aria-label={t('workspace.exitWorkspaceAria')}
                  className="min-h-[36px] inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span className="hidden sm:inline">{t('workspace.exitBtn')}</span>
                </button>
                <div className="h-4 w-px bg-slate-200 shrink-0 hidden sm:block" />
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate max-w-[165px] sm:max-w-xs md:max-w-sm">
                    {session.mockTest ? session.mockTest.title : currentTask.title}
                  </p>
                  {!isExamOrMock && (
                    <p className="text-[11px] sm:text-xs text-slate-500 hidden sm:block truncate">
                      {session.format === 'academic' ? 'IELTS Academic' : 'General Training'} ·{' '}
                      {session.mode === 'learning'
                        ? t('workspace.learningModeLabel')
                        : t('workspace.practiceModeLabel')}
                    </p>
                  )}
                </div>
              </div>

              {/* Task Switcher in Mock Test */}
              {hasTask1 && hasTask2 && (
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTaskTab(1)}
                    className={`px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      activeTaskTab === 1
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    T1 · {task1Words}/150+
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTaskTab(2)}
                    className={`px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      activeTaskTab === 2
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    T2 · {task2Words}/250+
                  </button>
                </div>
              )}

              {/* Switch Engine (hidden in Distraction-Free Exam/Mock Mode) */}
              {!isExamOrMock && (
                <div className="hidden md:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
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
                            setErrorMsg(t('workspace.compareVipNotice'));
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
                        <Icon className={`w-3 h-3 ${active ? 'text-blue-700' : 'text-slate-500'}`} />
                        {opt.label}
                        {locked && <Crown className="w-3 h-3 text-amber-700" />}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Always-visible Word Count, Timer, Controls & Submit */}
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5 shrink-0 ml-auto">
                {/* Mobile collapsible prompt toggle */}
                <button
                  type="button"
                  onClick={() => setShowMobilePrompt((v) => !v)}
                  aria-expanded={showMobilePrompt}
                  className="lg:hidden min-h-[34px] inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{showMobilePrompt ? t('workspace.hidePromptBtn') : t('workspace.showPromptBtn')}</span>
                </button>

                {/* Always-visible compact word count pill (crucial when mobile keyboard covers bottom bar) */}
                <span
                  aria-label={t('workspace.wordCountAria', { words: currentWords, min: minWordGoal })}
                  className={`inline-flex items-center px-2 sm:px-2.5 py-1 rounded-lg border text-xs font-mono tabular-nums font-semibold whitespace-nowrap ${
                    currentWords >= minWordGoal
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : isUnderWordGoal
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  {t('workspace.wordsSlashShort', { words: currentWords, min: minWordGoal })}
                </span>

                {!isExamOrMock && (
                  <span className="text-xs text-slate-500 hidden 2xl:inline">
                    {saveState === 'saving' ? t('workspace.savingShort') : t('workspace.savedShort')}
                  </span>
                )}

                {!isExamOrMock && <AIStatusIndicator compact />}

                {session.timerMinutes !== null ? (
                  <div className="inline-flex items-center gap-1">
                    <div
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-mono tabular-nums font-semibold ${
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
                          aria-label={
                            timerPaused
                              ? t('workspace.resumeTimerAria')
                              : t('workspace.pauseTimerAria')
                          }
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                          title={
                            timerPaused ? t('workspace.resumeTimerAria') : t('workspace.timerPause')
                          }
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
                          aria-label={t('workspace.resetTimerAria')}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                          title={t('workspace.resetTimerAria')}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1">
                    <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono tabular-nums text-slate-700">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{formatTime(elapsedSec)}</span>
                    </div>
                    {!isExamOrMock && (
                      <button
                        type="button"
                        onClick={() => setTimerPaused((p) => !p)}
                        aria-label={
                          timerPaused
                            ? t('workspace.resumeStopwatchAria')
                            : t('workspace.pauseStopwatchAria')
                        }
                        className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                        title={
                          timerPaused
                            ? t('workspace.resumeStopwatchAria')
                            : t('workspace.timerPause')
                        }
                      >
                        {timerPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                )}

                {!isExamOrMock && (
                  <>
                    <button
                      type="button"
                      onClick={toggleFocusMode}
                      aria-pressed={false}
                      title={t('workspace.focusModeTitle')}
                      className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Focus className="w-3.5 h-3.5" />
                      Focus Mode
                    </button>

                    {!strictFocusEnabled ? (
                      <button
                        type="button"
                        onClick={engageStrictFocus}
                        className="hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                        {t('workspace.screenLockBtn')}
                      </button>
                    ) : (
                      <span
                        title={`Fullscreen: ${lockStatus.fullscreenActive ? 'ON' : 'OFF'} · Wake Lock: ${lockStatus.wakeLockActive ? 'ON' : 'OFF'} · Keyboard Lock: ${lockStatus.keyboardLocked ? 'ON' : 'Fallback'}`}
                        className="hidden xl:inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {t('workspace.screenLockBtn')}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={handleToggleDraftBookmark}
                      disabled={isTogglingBookmark}
                      aria-label={
                        isDraftBookmarked
                          ? t('workspace.unbookmarkDraftAria')
                          : t('workspace.bookmarkDraftAria')
                      }
                      title={
                        isDraftBookmarked
                          ? t('workspace.unbookmarkDraftTitle')
                          : t('workspace.bookmarkDraftTitle')
                      }
                      className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
                      {isDraftBookmarked ? t('workspace.inBookmarks') : t('workspace.bookmarkBtn')}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowOutlineCoach((v) => !v)}
                      aria-expanded={showOutlineCoach}
                      className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        showOutlineCoach
                          ? 'bg-blue-700 border-blue-700 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Compass className="w-3.5 h-3.5" />
                      <span>{t('workspace.outlineCoachBtn')}</span>
                    </button>

                    {onFlashcardsUpdated && (
                      <button
                        type="button"
                        onClick={() => setShowVocabBuilder((v) => !v)}
                        aria-expanded={showVocabBuilder}
                        className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          showVocabBuilder
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>{t('workspace.vocabularyBtn')}</span>
                      </button>
                    )}
                  </>
                )}

                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={isSubmitting}
                  className="min-h-[34px] inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span className="font-mono tabular-nums">
                        {analysisProgress?.percent ?? 0}%
                      </span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>{t('workspace.submitShortBtn')}</span>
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

      {!isExamOrMock && !isFocusMode && strictFocusEnabled && focusViolations > 0 && !isFocusLocked && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2">
          <div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
            <span className="inline-flex items-center gap-2 font-medium">
              <Lock className="w-3.5 h-3.5 text-amber-700" />
              {t('workspace.screenLockActiveViolations', { count: focusViolations })}
            </span>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="max-w-[1360px] w-full mx-auto px-3 sm:px-6 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            <span className="inline-flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </span>
            {!hasVipAccess && onOpenPricing && errorMsg.includes('VIP') && (
              <button
                type="button"
                onClick={onOpenPricing}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-lg cursor-pointer whitespace-nowrap"
              >
                {t('workspace.openVipPricingBtn')}
              </button>
            )}
          </div>
        </div>
      )}

      {!isExamOrMock && !isFocusMode && showOutlineCoach && (
        <div className="max-w-[1360px] w-full mx-auto px-3 sm:px-6 pt-4">
          <PreWritingOutlineCoach
            task={currentTask}
            format={session.format}
            currentText={currentText}
            paragraphsCount={currentParagraphs.length}
            onInsertText={handleInsertOutlineSnippet}
            onClose={() => setShowOutlineCoach(false)}
          />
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
        className={`flex-1 w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 ${
          isFocusMode
            ? showFocusPromptPeek
              ? 'max-w-[1200px] grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-stretch'
              : 'max-w-3xl flex flex-col'
            : 'max-w-[1360px] grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-stretch'
        }`}
      >
        {/* Left: Task Prompt & Visual (hidden in Focus Mode unless explicitly peeked; collapsible on mobile) */}
        {(!isFocusMode || showFocusPromptPeek) && (
        <div
          className={`lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 sm:p-6 flex flex-col justify-between overflow-y-auto max-h-[45vh] lg:max-h-[calc(100vh-11rem)] ${
            showMobilePrompt ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-blue-700">
                Task {currentTask.taskNumber} · {currentTask.taskType}
              </span>
              <span className="text-xs text-slate-500">
                {t('workspace.recMinutes', { mins: currentTask.taskNumber === 1 ? 20 : 40 })}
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
                  {t('workspace.mustCoverBullets')}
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
                    {t('workspace.learningHintsToggle')}
                  </span>
                  {showHints ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {showHints && (
                  <div className="p-4 space-y-4 text-xs text-slate-700 bg-white">
                    <div>
                      <p className="font-semibold text-slate-900 mb-1.5">
                        {t('workspace.recommendedOutline')}
                      </p>
                      <ul className="space-y-1 list-disc pl-4">
                        {currentTask.learningHints.outline.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900 mb-1.5">
                        {t('workspace.usefulExpressions')}
                      </p>
                      <p className="text-slate-700 font-mono">
                        {currentTask.learningHints.keyVocabulary.join(' · ')}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900 mb-1.5">
                        {t('workspace.commonPitfalls')}
                      </p>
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
              {t('workspace.minWordsNote', { min: minWordGoal })}
              {session.sessionType === 'mock' && ` ${t('workspace.doubleWeightNote')}`}
            </span>
            {session.timerMinutes !== null && !isExamOrMock && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoSubmitOnExpiry}
                  onChange={(e) => setAutoSubmitOnExpiry(e.target.checked)}
                  className="accent-blue-700"
                />
                <span>{t('workspace.autoSubmitLabel')}</span>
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
                ? 'lg:col-span-7 border-slate-200 min-h-[55vh] lg:min-h-[calc(100vh-8.5rem)]'
                : 'flex-1 border-slate-200/90 min-h-[60vh] lg:min-h-[calc(100vh-7.5rem)]'
              : 'lg:col-span-7 border-slate-200 min-h-[320px] sm:min-h-[460px] lg:min-h-[540px]'
          }`}
        >
          {!isFocusMode && (
          <div className="px-3.5 sm:px-5 py-2.5 sm:py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 sm:gap-3 bg-slate-50/70">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="text-xs font-semibold text-slate-700">
                {t('workspace.sheetTaskHeader', { num: activeTaskTab })}
              </span>
              <span className="text-xs text-slate-400">·</span>
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo || isSubmitting}
                aria-label={t('workspace.undoAria')}
                className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/70 disabled:opacity-35 cursor-pointer"
                title={t('workspace.undoTitle')}
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={!canRedo || isSubmitting}
                aria-label={t('workspace.redoAria')}
                className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/70 disabled:opacity-35 cursor-pointer"
                title={t('workspace.redoTitle')}
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>

              {!isExamOrMock && (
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
                  {t('workspace.paragraphsBtn', { count: currentParagraphs.length })}
                </button>
              )}

              {!confirmClear ? (
                <button
                  type="button"
                  disabled={!currentText || isSubmitting}
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-600 hover:text-red-700 disabled:opacity-35 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t('workspace.clearBtn')}</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-2 text-xs bg-red-50 border border-red-200 rounded-md px-2 py-1">
                  <span className="text-red-800">{t('workspace.clearConfirmPrompt')}</span>
                  <button
                    type="button"
                    onClick={() => {
                      updateCurrentTaskText('', true);
                      setConfirmClear(false);
                    }}
                    className="font-semibold text-red-700 hover:underline cursor-pointer"
                  >
                    {t('workspace.yesBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="text-slate-600 hover:underline cursor-pointer"
                  >
                    {t('workspace.noBtn')}
                  </button>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3 text-xs font-mono tabular-nums">
              {!isExamOrMock && (
                <>
                  <span className="text-slate-500 hidden sm:inline">
                    {t('workspace.paraCountShort', { count: currentParagraphs.length })}
                  </span>
                  <span className="text-slate-500 hidden sm:inline">
                    {t('workspace.charsCountShort', { count: currentChars })}
                  </span>
                </>
              )}
              <span
                className={
                  currentWords >= minWordGoal
                    ? 'text-emerald-700 font-semibold'
                    : isUnderWordGoal
                    ? 'text-amber-700 font-semibold'
                    : 'text-slate-700 font-medium'
                }
              >
                {t('workspace.wordsOfMinLong', { words: currentWords, min: minWordGoal })}
              </span>
            </div>
          </div>
          )}

          {!isExamOrMock && !isFocusMode && lexicalReport && (
            <div className="px-3.5 sm:px-5 py-2 border-b border-slate-100 bg-slate-50/45 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
                <div
                  aria-label={t('lexicalCoach.scoreAria', {
                    score: lexicalReport.lexicalVarietyScore,
                    band: lexicalReport.bandEstimate,
                  })}
                  className="inline-flex items-center gap-2 min-w-0"
                >
                  <TrendingUp
                    className={`w-3.5 h-3.5 shrink-0 ${
                      lexicalReport.bandTier === 'band8'
                        ? 'text-emerald-700'
                        : lexicalReport.bandTier === 'strong'
                        ? 'text-blue-700'
                        : lexicalReport.bandTier === 'developing'
                        ? 'text-amber-700'
                        : 'text-slate-500'
                    }`}
                  />
                  <span className="font-semibold text-slate-800 whitespace-nowrap">
                    {t('lexicalCoach.scoreLabel')}:
                  </span>
                  <span className="font-mono tabular-nums font-bold text-slate-900">
                    {lexicalReport.totalWords > 0 ? `${lexicalReport.lexicalVarietyScore}/100` : '—'}
                  </span>
                  <div
                    aria-hidden="true"
                    className="hidden sm:block w-14 h-1.5 rounded-full bg-slate-200 overflow-hidden shrink-0"
                  >
                    <div
                      className={`h-full transition-all duration-300 ${
                        lexicalReport.bandTier === 'band8'
                          ? 'bg-emerald-600'
                          : lexicalReport.bandTier === 'strong'
                          ? 'bg-blue-600'
                          : lexicalReport.bandTier === 'developing'
                          ? 'bg-amber-600'
                          : 'bg-slate-400'
                      }`}
                      style={{ width: `${lexicalReport.lexicalVarietyScore}%` }}
                    />
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${
                      lexicalReport.bandTier === 'band8'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : lexicalReport.bandTier === 'strong'
                        ? 'bg-blue-50 border-blue-200 text-blue-800'
                        : lexicalReport.bandTier === 'developing'
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    <span>{lexicalReport.bandEstimate}</span>
                    <span className="hidden md:inline font-normal opacity-85">
                      · {t(`lexicalCoach.tierLabels.${lexicalReport.bandTier}`)}
                    </span>
                  </span>
                </div>

                {lexicalReport.totalWords > 0 ? (
                  <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-600 font-mono tabular-nums">
                    <span>
                      {t('lexicalCoach.uniqueRatio', { pct: lexicalReport.uniqueRatioPercent })}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span>
                      {t('lexicalCoach.academicCount', { count: lexicalReport.academicLexisCount })}
                    </span>
                  </div>
                ) : (
                  <span className="hidden md:inline text-[11px] text-slate-500">
                    {t('lexicalCoach.emptyDraftHint')}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {lexicalReport.repeatedWords.slice(0, 2).map((rw) => (
                  <button
                    key={rw.word}
                    type="button"
                    onClick={() => handleJumpToLexicalSpan(rw.firstStart, rw.firstEnd)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-[11px] font-medium cursor-pointer transition-colors"
                  >
                    <Repeat className="w-3 h-3 text-amber-700" />
                    <span>
                      {t('lexicalCoach.repeatAlert')} {rw.word} ×{rw.count}
                    </span>
                  </button>
                ))}

                {lexicalReport.repeatedWords.length === 0 &&
                  lexicalReport.upgradeOpportunities.slice(0, 2).map((op) => (
                    <button
                      key={`${op.ruleId}-${op.start}`}
                      type="button"
                      onClick={() => handleJumpToLexicalSpan(op.start, op.end)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-[11px] font-medium cursor-pointer transition-colors"
                    >
                      <Wand2 className="w-3 h-3 text-blue-700" />
                      <span>“{op.matchedText}”</span>
                    </button>
                  ))}

                {lexicalReport.upgradeOpportunities.length > 2 && (
                  <span className="hidden lg:inline text-[11px] font-mono tabular-nums text-slate-500 px-1">
                    {t('lexicalCoach.upgradesAvailable', {
                      count: lexicalReport.upgradeOpportunities.length,
                    })}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowLexicalCoach((prev) => {
                      const next = !prev;
                      if (!next) setActiveLexicalMatch(null);
                      return next;
                    });
                  }}
                  aria-pressed={showLexicalCoach}
                  title={t('lexicalCoach.toggleTitle')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                    showLexicalCoach
                      ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                      : 'bg-slate-100 border-slate-200 text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <Sparkles className="w-3 h-3 text-blue-700" />
                  <span>
                    {showLexicalCoach ? t('lexicalCoach.toggleOn') : t('lexicalCoach.toggleOff')}
                  </span>
                </button>
              </div>
            </div>
          )}

          {!isExamOrMock && !isFocusMode && isUnderWordGoal && (
            <div className="px-4 sm:px-5 py-2 bg-amber-50/70 border-b border-amber-200 text-xs text-amber-900">
              {t('workspace.underMinWarning', { words: currentWords, min: minWordGoal })}
            </div>
          )}

          {!isExamOrMock && !isFocusMode && showParagraphOutline && (
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2 max-h-48 overflow-y-auto">
              <p className="text-xs font-semibold text-slate-700">
                {t('workspace.paraOutlineTitle')}
              </p>
              {currentParagraphs.length === 0 ? (
                <p className="text-xs text-slate-500">{t('workspace.paraOutlineEmpty')}</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {currentParagraphs.map((para, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-800">
                          {t('workspace.paraNumber', { num: idx + 1 })}
                        </p>
                        <p className="text-slate-600 truncate mt-0.5">{para}</p>
                      </div>
                      <span className="font-mono tabular-nums text-slate-700 font-semibold shrink-0">
                        {t('common.wordsShort', { count: countWords(para) })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {isSubmitting && <AnalysisProgressPanel progress={analysisProgress} />}

          <div className="relative flex-1 flex flex-col min-h-0">
            <textarea
              ref={textareaRef}
              value={currentText}
              onChange={(e) => {
                const val = e.target.value;
                updateCurrentTaskText(val, true);
                inspectCaretForLexicalUpgrade(
                  val,
                  e.target.selectionStart ?? val.length,
                  e.target.selectionEnd ?? val.length
                );
              }}
              onClick={(e) => {
                inspectCaretForLexicalUpgrade(
                  e.currentTarget.value,
                  e.currentTarget.selectionStart ?? 0,
                  e.currentTarget.selectionEnd ?? 0
                );
              }}
              onKeyUp={(e) => {
                if (e.key === 'Escape') return;
                inspectCaretForLexicalUpgrade(
                  e.currentTarget.value,
                  e.currentTarget.selectionStart ?? 0,
                  e.currentTarget.selectionEnd ?? 0
                );
              }}
              onSelect={(e) => {
                inspectCaretForLexicalUpgrade(
                  e.currentTarget.value,
                  e.currentTarget.selectionStart ?? 0,
                  e.currentTarget.selectionEnd ?? 0
                );
              }}
              onFocus={(e) => {
                if (typeof window !== 'undefined' && window.innerWidth < 768) {
                  setShowMobilePrompt(false);
                }
                inspectCaretForLexicalUpgrade(
                  e.currentTarget.value,
                  e.currentTarget.selectionStart ?? 0,
                  e.currentTarget.selectionEnd ?? 0
                );
              }}
              onKeyDown={(e) => {
                if (
                  e.key === 'Escape' &&
                  !isExamOrMock &&
                  !isFocusMode &&
                  showLexicalCoach &&
                  activeLexicalMatch &&
                  dismissedMatchKey !== `${activeLexicalMatch.ruleId}:${activeLexicalMatch.start}`
                ) {
                  e.preventDefault();
                  e.stopPropagation();
                  handleDismissLexicalPopup();
                  return;
                }
                if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
                  e.preventDefault();
                  if (e.shiftKey) handleRedo();
                  else handleUndo();
                }
              }}
              aria-label={t('workspace.answerFieldAria', { num: activeTaskTab })}
              placeholder={
                activeTaskTab === 1
                  ? 'Start writing your Task 1 response here in English...'
                  : 'Start writing your Task 2 essay here in English...'
              }
              spellCheck={false}
              disabled={isSubmitting}
              className={`flex-1 w-full text-slate-900 placeholder:text-slate-400 resize-none focus:outline-none bg-white ${
                isFocusMode
                  ? 'p-5 sm:p-12 text-[16px] leading-[1.85]'
                  : 'p-4 sm:p-6 pb-20 text-[15px] leading-[1.75]'
              }`}
            />

            {!isExamOrMock &&
              !isFocusMode &&
              showLexicalCoach &&
              !isSubmitting &&
              activeLexicalMatch &&
              dismissedMatchKey !== `${activeLexicalMatch.ruleId}:${activeLexicalMatch.start}` && (
                <div
                  role="dialog"
                  aria-label={t('lexicalCoach.popupReplaceFor', {
                    word: activeLexicalMatch.matchedText,
                  })}
                  className="absolute bottom-3 right-3 left-3 sm:left-auto sm:w-[400px] z-20 rounded-xl bg-white/95 backdrop-blur-md border border-slate-200 shadow-lg ring-1 ring-slate-900/5 p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                        <Wand2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{t('lexicalCoach.popupKicker')}</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600 normal-case font-medium truncate">
                          {t(`lexicalCoach.categoryLabels.${activeLexicalMatch.category}`)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                        <span>
                          {t('lexicalCoach.popupReplaceFor', {
                            word: activeLexicalMatch.matchedText,
                          })}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 line-through font-mono text-[11px]">
                          {activeLexicalMatch.matchedText}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={handleDismissLexicalPopup}
                      aria-label={t('lexicalCoach.popupCloseAria')}
                      className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="mt-2.5 grid grid-cols-1 gap-1.5">
                    {activeLexicalMatch.suggestions.map((opt) => {
                      const formattedPhrase = formatSuggestionForMatch(
                        activeLexicalMatch.matchedText,
                        opt.phraseEn
                      );
                      return (
                        <button
                          key={opt.phraseEn}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleApplySynonymUpgrade(opt.phraseEn)}
                          className="w-full text-left px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50/60 hover:bg-blue-50/80 hover:border-blue-300 transition-colors flex items-center justify-between gap-2.5 cursor-pointer group"
                        >
                          <div className="min-w-0">
                            <span className="block text-xs font-semibold text-slate-900 group-hover:text-blue-900">
                              {formattedPhrase}
                            </span>
                            <span className="block text-[11px] text-slate-600 truncate">
                              {opt.registerNote}
                            </span>
                          </div>
                          <span className="shrink-0 px-1.5 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-800 font-mono tabular-nums text-[10px] font-semibold">
                            {opt.bandBoost}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

            {!isExamOrMock &&
              !isFocusMode &&
              lastReplacedNotice &&
              (!activeLexicalMatch ||
                dismissedMatchKey ===
                  `${activeLexicalMatch.ruleId}:${activeLexicalMatch.start}`) && (
                <div
                  role="status"
                  aria-live="polite"
                  className="pointer-events-none absolute bottom-3 right-3 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold shadow-sm"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{lastReplacedNotice}</span>
                </div>
              )}
          </div>
        </div>
      </div>
    </div>
  );
};
