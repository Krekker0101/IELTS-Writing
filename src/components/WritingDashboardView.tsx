import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Clock,
  Compass,
  Cpu,
  FileEdit,
  FileText,
  Filter,
  Layers,
  Mail,
  PenTool,
  RotateCcw,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  AssessmentEngineMode,
  DraftEntry,
  ErrorJournalEntry,
  EvaluationSettings,
  MockTest,
  PracticeMode,
  Submission,
  TimerMode,
  VocabularyFlashcard,
  WritingTask,
} from '../types/ielts';
import type { AppRoute } from './SidebarNav';
import { VocabularyBuilder } from './VocabularyBuilder';
import { useTranslation } from 'react-i18next';
import { getIntlLocale } from '../i18n';

interface WritingDashboardViewProps {
  tasks: WritingTask[];
  mockTests: MockTest[];
  submissions: Submission[];
  drafts: Record<string, DraftEntry>;
  flashcards: VocabularyFlashcard[];
  errorJournal: ErrorJournalEntry[];
  settings: EvaluationSettings;
  onNavigate: (route: AppRoute) => void;
  onStartTask: (
    task: WritingTask,
    mode: PracticeMode,
    timerMinutes: number | null,
    engineMode?: AssessmentEngineMode
  ) => void;
  onStartMock: (
    mock: MockTest,
    engineMode?: AssessmentEngineMode,
    timerMinutes?: number | null
  ) => void;
  onOpenSubmission: (sub: Submission) => void;
  onToggleSubmissionBookmark: (
    submissionId: string,
    bookmarked: boolean
  ) => Promise<void> | void;
  onToggleDraftBookmark: (
    draftKey: string,
    bookmarked: boolean
  ) => Promise<void> | void;
  onResumeDraft: (draftKey: string) => void;
  onDeleteDraft: (draftKey: string) => Promise<void> | void;
  onFlashcardsUpdated: (flashcards: VocabularyFlashcard[]) => void;
  onUpdateSettings: (patch: Partial<EvaluationSettings>) => Promise<void> | void;
  hasVipAccess?: boolean;
  onOpenPricing?: () => void;
}

type SavedEssaysTab = 'all' | 'bookmarked' | 'high_score' | 'drafts';
type TaskScopeFilter = 'all' | 't1_academic' | 't1_general' | 't2' | 'mock';

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function getSubmissionBestBand(sub: Submission): number | undefined {
  const t1Rev = sub.task1?.revisions[sub.task1.revisions.length - 1];
  const t2Rev = sub.task2?.revisions[sub.task2.revisions.length - 1];
  return (
    sub.overallWritingBand ??
    t2Rev?.evaluation.taskBand ??
    t1Rev?.evaluation.taskBand
  );
}

function getSubmissionSnippet(sub: Submission): string {
  const t2Rev = sub.task2?.revisions[sub.task2.revisions.length - 1];
  const t1Rev = sub.task1?.revisions[sub.task1.revisions.length - 1];
  const text = (t2Rev?.essayText || t1Rev?.essayText || '').trim();
  if (!text) return '';
  return text.length > 165 ? `${text.slice(0, 165).trimEnd()}…` : text;
}

const ENGINE_CONFIG: Array<{
  id: AssessmentEngineMode;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'internal', icon: Cpu },
  { id: 'external', icon: Sparkles },
  { id: 'compare', icon: Scale },
];

export const WritingDashboardView: React.FC<WritingDashboardViewProps> = ({
  tasks,
  mockTests,
  submissions,
  drafts,
  flashcards,
  errorJournal,
  settings,
  onNavigate,
  onStartTask,
  onStartMock,
  onOpenSubmission,
  onToggleSubmissionBookmark,
  onToggleDraftBookmark,
  onResumeDraft,
  onDeleteDraft,
  onFlashcardsUpdated,
  onUpdateSettings,
  hasVipAccess = true,
  onOpenPricing,
}) => {
  const { t, i18n } = useTranslation();
  const intlLocale = getIntlLocale(i18n.language);

  const engineOptions = useMemo(
    () =>
      ENGINE_CONFIG.map((cfg) => ({
        ...cfg,
        label: t(`writingDashboard.engines.${cfg.id}.label`),
        subtitle: t(`writingDashboard.engines.${cfg.id}.subtitle`),
        badge: t(`writingDashboard.engines.${cfg.id}.badge`),
      })),
    [t]
  );

  const [selectedEngine, setSelectedEngine] = useState<AssessmentEngineMode>(
    !hasVipAccess && settings.preferredEngine === 'compare'
      ? 'internal'
      : settings.preferredEngine ?? 'internal'
  );
  const [savingEngine, setSavingEngine] = useState(false);
  const [timerMode, setTimerMode] = useState<TimerMode>(settings.timerMode ?? 'timed');
  const [savingTimer, setSavingTimer] = useState(false);

  useEffect(() => {
    const nextPref = settings.preferredEngine ?? 'internal';
    setSelectedEngine(!hasVipAccess && nextPref === 'compare' ? 'internal' : nextPref);
  }, [settings.preferredEngine, hasVipAccess]);

  useEffect(() => {
    setTimerMode(settings.timerMode ?? 'timed');
  }, [settings.timerMode]);

  const [savedTab, setSavedTab] = useState<SavedEssaysTab>('all');
  const [taskScope, setTaskScope] = useState<TaskScopeFilter>('all');
  const [selectedTaskType, setSelectedTaskType] = useState<string>('all');
  const [savedQuery, setSavedQuery] = useState('');
  const [confirmDeleteDraftKey, setConfirmDeleteDraftKey] = useState<string | null>(null);
  const [savedOnlySubmissions, setSavedOnlySubmissions] = useState(false);

  const handleEngineSelect = async (mode: AssessmentEngineMode) => {
    if (mode === 'compare' && !hasVipAccess) {
      onOpenPricing?.();
      return;
    }
    setSelectedEngine(mode);
    setSavingEngine(true);
    try {
      await onUpdateSettings({ preferredEngine: mode });
    } finally {
      setSavingEngine(false);
    }
  };

  const handleTimerModeSelect = async (mode: TimerMode) => {
    if (mode === timerMode) return;
    setTimerMode(mode);
    setSavingTimer(true);
    try {
      await onUpdateSettings({ timerMode: mode });
    } finally {
      setSavingTimer(false);
    }
  };

  const isTimedMode = timerMode === 'timed';

  const stats = useMemo(() => {
    const t1AcadBands: number[] = [];
    const t1GtBands: number[] = [];
    const t2Bands: number[] = [];

    for (const s of submissions) {
      if (s.task1 && s.task1.revisions.length > 0) {
        const band = s.task1.revisions[s.task1.revisions.length - 1].evaluation.taskBand;
        if (s.format === 'general') t1GtBands.push(band);
        else t1AcadBands.push(band);
      }
      if (s.task2 && s.task2.revisions.length > 0) {
        const band = s.task2.revisions[s.task2.revisions.length - 1].evaluation.taskBand;
        t2Bands.push(band);
      }
    }

    const avg = (arr: number[]) =>
      arr.length > 0 ? (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1) : '—';

    return {
      totalAssessments: submissions.length,
      t1AcadAvg: avg(t1AcadBands),
      t1GtAvg: avg(t1GtBands),
      t2Avg: avg(t2Bands),
    };
  }, [submissions]);

  const featuredAcademicT1 = useMemo(
    () => tasks.find((t) => t.taskNumber === 1 && t.format === 'academic'),
    [tasks]
  );
  const featuredGeneralT1 = useMemo(
    () => tasks.find((t) => t.taskNumber === 1 && t.format === 'general'),
    [tasks]
  );
  const featuredTask2 = useMemo(
    () => tasks.find((t) => t.taskNumber === 2),
    [tasks]
  );
  const featuredMock = mockTests[0];

  const topErrors = useMemo(
    () => errorJournal.filter((e) => !e.mastered).slice(0, 4),
    [errorJournal]
  );

  const recommendations = useMemo(() => {
    const items: string[] = [];
    if (topErrors.length > 0) {
      const top = topErrors[0];
      items.push(
        t('writingDashboard.recTopError', {
          subRule: top.subRule,
          category: top.category,
          occurrences: top.occurrences,
          rate: top.normalizedPer1000Words,
        })
      );
    } else {
      items.push(t('writingDashboard.recFirstWork'));
    }

    if (stats.t1AcadAvg !== '—' && stats.t2Avg !== '—') {
      const diff = Number(stats.t2Avg) - Number(stats.t1AcadAvg);
      if (diff >= 0.5) {
        items.push(t('writingDashboard.recT1Behind'));
      } else if (diff <= -0.5) {
        items.push(t('writingDashboard.recT2Behind'));
      }
    }

    items.push(t('writingDashboard.recMinWords'));
    return items;
  }, [topErrors, stats, t]);

  // Saved Essays & Filter Explorer data derivations
  const activeDraftItems = useMemo(() => {
    return Object.values(drafts)
      .filter((d) => d.task1Text.trim().length > 0 || d.task2Text.trim().length > 0 || d.bookmarked)
      .map((draft) => {
        let title = draft.bookmarkTitle || draft.key;
        let formatLabel = 'IELTS Writing';
        let kindLabel = t('writingDashboard.draftLabel');
        let canResume = false;
        let format: 'academic' | 'general' | null = null;
        let hasTask1 = draft.task1Text.trim().length > 0;
        let hasTask2 = draft.task2Text.trim().length > 0;
        let isMock = false;
        const taskTypes: string[] = [];

        if (draft.key.startsWith('mock_')) {
          const mockId = draft.key.slice('mock_'.length);
          const mock = mockTests.find((m) => m.id === mockId);
          if (mock) {
            title = draft.bookmarkTitle || mock.title;
            format = mock.format;
            formatLabel = mock.format === 'academic' ? 'Academic' : 'General Training';
            kindLabel = t('writingDashboard.draftMockLabel');
            canResume = true;
            isMock = true;
            hasTask1 = true;
            hasTask2 = true;
            const t1 = tasks.find((tk) => tk.id === mock.task1Id);
            const t2 = tasks.find((tk) => tk.id === mock.task2Id);
            if (t1) taskTypes.push(t1.taskType);
            if (t2) taskTypes.push(t2.taskType);
          }
        } else if (draft.key.startsWith('task_')) {
          const taskId = draft.key.slice('task_'.length);
          const task = tasks.find((tk) => tk.id === taskId);
          if (task) {
            title = draft.bookmarkTitle || task.title;
            format = task.format;
            formatLabel = task.format === 'academic' ? 'Academic' : 'General Training';
            kindLabel = t('writingDashboard.draftTaskLabel', {
              num: task.taskNumber,
              type: task.taskType,
            });
            canResume = true;
            hasTask1 = task.taskNumber === 1;
            hasTask2 = task.taskNumber === 2;
            taskTypes.push(task.taskType);
          }
        }

        const t1Words = countWords(draft.task1Text);
        const t2Words = countWords(draft.task2Text);
        const totalWords = t1Words + t2Words;
        const preview = (draft.task2Text.trim() || draft.task1Text.trim()).slice(0, 165);

        return {
          kind: 'draft' as const,
          id: draft.key,
          draft,
          title,
          format,
          formatLabel,
          kindLabel,
          hasTask1,
          hasTask2,
          isMock,
          taskTypes: Array.from(new Set(taskTypes)),
          totalWords,
          preview: preview.length === 165 ? `${preview.trimEnd()}…` : preview,
          updatedAt: draft.updatedAt,
          sortTime: new Date(draft.bookmarkedAt ?? draft.updatedAt).getTime(),
          bookmarked: Boolean(draft.bookmarked),
          canResume,
        };
      })
      .sort((a, b) => {
        if (a.bookmarked !== b.bookmarked) return a.bookmarked ? -1 : 1;
        return b.sortTime - a.sortTime;
      });
  }, [drafts, mockTests, tasks, t]);

  const submissionItems = useMemo(() => {
    return submissions.map((sub) => {
      const band = getSubmissionBestBand(sub);
      const t1Rev = sub.task1?.revisions[sub.task1.revisions.length - 1];
      const t2Rev = sub.task2?.revisions[sub.task2.revisions.length - 1];
      const words = (t1Rev?.wordCount ?? 0) + (t2Rev?.wordCount ?? 0);
      const title =
        sub.mockTestTitle ?? sub.task2?.taskTitle ?? sub.task1?.taskTitle ?? 'Writing Task';
      const snippet = getSubmissionSnippet(sub);
      const taskTypes = Array.from(
        new Set(
          [sub.task1?.taskType, sub.task2?.taskType].filter((t): t is NonNullable<typeof t> =>
            Boolean(t)
          )
        )
      );

      return {
        kind: 'submission' as const,
        id: sub.id,
        sub,
        title,
        band,
        words,
        snippet,
        format: sub.format,
        hasTask1: Boolean(sub.task1),
        hasTask2: Boolean(sub.task2),
        isMock: Boolean(sub.mockTestId || (sub.task1 && sub.task2)),
        taskTypes,
        sortTime: new Date(sub.bookmarkedAt ?? sub.createdAt).getTime(),
        bookmarked: Boolean(sub.bookmarked),
        isHighScore: typeof band === 'number' && band >= 7.0,
      };
    });
  }, [submissions]);

  const bookmarkedSubmissions = useMemo(
    () => submissions.filter((sub) => Boolean(sub.bookmarked)),
    [submissions]
  );

  const displayedSubmissions = useMemo(
    () => (savedOnlySubmissions ? bookmarkedSubmissions : submissions.slice(0, 5)),
    [savedOnlySubmissions, bookmarkedSubmissions, submissions]
  );

  const allExplorerEntries = useMemo(() => {
    return [...submissionItems, ...activeDraftItems].sort((a, b) => {
      if (a.bookmarked !== b.bookmarked) return a.bookmarked ? -1 : 1;
      return b.sortTime - a.sortTime;
    });
  }, [submissionItems, activeDraftItems]);

  const matchesTaskScope = (
    item: (typeof allExplorerEntries)[number],
    scope: TaskScopeFilter
  ): boolean => {
    if (scope === 'all') return true;
    if (scope === 't1_academic') return item.format === 'academic' && item.hasTask1;
    if (scope === 't1_general') return item.format === 'general' && item.hasTask1;
    if (scope === 't2') return item.hasTask2;
    return item.isMock;
  };

  const availableTaskTypes = useMemo(() => {
    const counts = new Map<string, number>();

    for (const item of allExplorerEntries) {
      if (!matchesTaskScope(item, taskScope)) continue;
      for (const tt of item.taskTypes) {
        counts.set(tt, (counts.get(tt) ?? 0) + 1);
      }
    }

    for (const task of tasks) {
      const taskMatchesScope =
        taskScope === 'all' ||
        (taskScope === 't1_academic' && task.format === 'academic' && task.taskNumber === 1) ||
        (taskScope === 't1_general' && task.format === 'general' && task.taskNumber === 1) ||
        (taskScope === 't2' && task.taskNumber === 2) ||
        taskScope === 'mock';
      if (taskMatchesScope && !counts.has(task.taskType)) {
        counts.set(task.taskType, 0);
      }
    }

    return Array.from(counts.entries())
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => {
        if ((a.count > 0) !== (b.count > 0)) return a.count > 0 ? -1 : 1;
        if (b.count !== a.count) return b.count - a.count;
        return a.type.localeCompare(b.type);
      });
  }, [allExplorerEntries, tasks, taskScope]);

  const entriesAfterTaskAndSearch = useMemo(() => {
    const q = savedQuery.trim().toLowerCase();
    return allExplorerEntries.filter((item) => {
      if (!matchesTaskScope(item, taskScope)) return false;
      if (selectedTaskType !== 'all' && !item.taskTypes.includes(selectedTaskType)) {
        return false;
      }
      if (!q) return true;
      if (item.kind === 'submission') {
        const meta = `${item.title} ${item.sub.format} ${item.taskTypes.join(' ')} ${
          item.snippet
        }`.toLowerCase();
        return meta.includes(q);
      }
      const meta = `${item.title} ${item.formatLabel} ${item.kindLabel} ${item.taskTypes.join(
        ' '
      )} ${item.preview}`.toLowerCase();
      return meta.includes(q);
    });
  }, [allExplorerEntries, taskScope, selectedTaskType, savedQuery]);

  const savedTabCounts = useMemo(() => {
    let bookmarked = 0;
    let highScore = 0;
    let draftCount = 0;

    for (const item of entriesAfterTaskAndSearch) {
      if (item.bookmarked) bookmarked++;
      if (item.kind === 'submission' && item.isHighScore) highScore++;
      if (item.kind === 'draft') draftCount++;
    }

    return {
      all: entriesAfterTaskAndSearch.length,
      bookmarked,
      high_score: highScore,
      drafts: draftCount,
    };
  }, [entriesAfterTaskAndSearch]);

  const filteredSavedEntries = useMemo(() => {
    return entriesAfterTaskAndSearch.filter((item) => {
      if (savedTab === 'bookmarked') return item.bookmarked;
      if (savedTab === 'high_score') return item.kind === 'submission' && item.isHighScore;
      if (savedTab === 'drafts') return item.kind === 'draft';
      return true;
    });
  }, [entriesAfterTaskAndSearch, savedTab]);

  const hasActiveFilters =
    savedTab !== 'all' ||
    taskScope !== 'all' ||
    selectedTaskType !== 'all' ||
    savedQuery.trim().length > 0;

  const resetAllFilters = () => {
    setSavedTab('all');
    setTaskScope('all');
    setSelectedTaskType('all');
    setSavedQuery('');
  };

  return (
    <div className="max-w-[1240px] mx-auto px-3.5 sm:px-6 py-6 sm:py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t('writingDashboard.headerKicker')}
          </p>
          <h1 className="text-3xl font-semibold text-slate-900 mt-1 text-balance">
            {t('writingDashboard.headerTitle')}
          </h1>
          <p className="text-sm text-slate-600 mt-2 max-w-2xl">
            {t('writingDashboard.headerSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('progress')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            {t('writingDashboard.analyticsErrorsBtn')}
          </button>
          {featuredMock && (
            <button
              type="button"
              onClick={() =>
                onStartMock(
                  featuredMock,
                  selectedEngine,
                  isTimedMode ? featuredMock.totalMinutes : null
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <PenTool className="w-3.5 h-3.5" />
              {isTimedMode
                ? t('writingDashboard.fullExamTimedBtn', { minutes: featuredMock.totalMinutes })
                : t('writingDashboard.fullExamUntimedBtn')}
            </button>
          )}
        </div>
      </div>

      {/* Assessment Engine & Timer Settings */}
      <section
        aria-label={t('writingDashboard.engineSectionAria')}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 liquid-glass-interactive"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {t('writingDashboard.engineSectionTitle')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('writingDashboard.engineSectionSubtitle')}
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
            {savingEngine
              ? t('writingDashboard.savingChoice')
              : t('writingDashboard.activeEnginePrefix', {
                  label: engineOptions.find((e) => e.id === selectedEngine)?.label ?? 'Internal',
                })}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {engineOptions.map((opt) => {
            const Icon = opt.icon;
            const active = selectedEngine === opt.id;
            const locked = opt.id === 'compare' && !hasVipAccess;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleEngineSelect(opt.id)}
                className={`text-left p-4 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between gap-3 liquid-glass-interactive liquid-glass-clickable ${
                  active
                    ? 'border-blue-700 bg-blue-50/60'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-blue-700' : 'text-slate-500'
                        }`}
                      />
                      {opt.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">{opt.subtitle}</p>
                </div>
                <div className="flex items-center justify-between text-[11px] pt-2 border-t border-slate-100">
                  <span className="text-slate-500">
                    {locked ? `${t('common.vip')} · ${opt.badge}` : opt.badge}
                  </span>
                  <span
                    className={`font-semibold ${
                      locked ? 'text-amber-800' : active ? 'text-blue-700' : 'text-slate-500'
                    }`}
                  >
                    {locked
                      ? t('writingDashboard.lockedVipCta')
                      : active
                      ? t('writingDashboard.selectedLabel')
                      : t('writingDashboard.selectLabel')}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Timer Mode Toggle */}
        <div className="pt-5 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {t('writingDashboard.timerModeTitle')}
              </h3>
              <span className="text-xs text-slate-400" aria-hidden="true">·</span>
              <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                {savingTimer
                  ? t('common.saving')
                  : isTimedMode
                  ? t('writingDashboard.timedBadge')
                  : t('writingDashboard.untimedBadge')}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
              {isTimedMode ? t('writingDashboard.timedDesc') : t('writingDashboard.untimedDesc')}
            </p>
          </div>

          <div
            role="group"
            aria-label={t('library.timerModeLabel')}
            className="inline-flex items-center gap-1.5 p-1 bg-slate-100 border border-slate-200/80 rounded-xl self-start lg:self-auto shrink-0"
          >
            <button
              type="button"
              aria-pressed={isTimedMode}
              onClick={() => handleTimerModeSelect('timed')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer liquid-glass-interactive liquid-glass-clickable ${
                isTimedMode
                  ? 'bg-white text-slate-900 shadow-sm border border-blue-700/20'
                  : 'text-slate-600 hover:text-slate-900 border border-transparent'
              }`}
            >
              <Clock className={`w-3.5 h-3.5 ${isTimedMode ? 'text-blue-700' : 'text-slate-400'}`} />
              <span>{t('writingDashboard.timedLabel')}</span>
            </button>
            <button
              type="button"
              aria-pressed={!isTimedMode}
              onClick={() => handleTimerModeSelect('untimed')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer liquid-glass-interactive liquid-glass-clickable ${
                !isTimedMode
                  ? 'bg-white text-slate-900 shadow-sm border border-blue-700/20'
                  : 'text-slate-600 hover:text-slate-900 border border-transparent'
              }`}
            >
              <Compass className={`w-3.5 h-3.5 ${!isTimedMode ? 'text-blue-700' : 'text-slate-400'}`} />
              <span>{t('writingDashboard.untimedLabel')}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Personal Performance Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 liquid-glass-interactive">
          <p className="text-xs text-slate-500">{t('writingDashboard.statEvaluated')}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {stats.totalAssessments}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">{t('writingDashboard.statAutoEstimate')}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 liquid-glass-interactive">
          <p className="text-xs text-slate-500">{t('writingDashboard.statT1Acad')}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {stats.t1AcadAvg}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">{t('writingDashboard.statT1AcadSub')}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 liquid-glass-interactive">
          <p className="text-xs text-slate-500">{t('writingDashboard.statT1Gt')}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {stats.t1GtAvg}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">{t('writingDashboard.statT1GtSub')}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 liquid-glass-interactive">
          <p className="text-xs text-slate-500">{t('writingDashboard.statT2')}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {stats.t2Avg}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">{t('writingDashboard.statT2Sub')}</p>
        </div>
      </section>

      {/* 4 Core Task & Mode Launch Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 liquid-glass-interactive">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-blue-700">
              <Layers className="w-4 h-4" />
              Task 1 · Academic
            </div>
            <h3 className="text-base font-semibold text-slate-900 mt-2">
              {t('writingDashboard.cardT1AcadTitle')}
            </h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              {t('writingDashboard.cardT1AcadDesc', {
                timer: isTimedMode
                  ? t('common.minutesShort', { count: 20 })
                  : t('writingDashboard.untimedLabel'),
              })}
            </p>
          </div>
          <div className="flex flex-col gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onNavigate('practice1')}
              className="w-full inline-flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer whitespace-nowrap"
            >
              {t('writingDashboard.cardT1AcadCatalog')}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {featuredAcademicT1 && (
              <button
                type="button"
                onClick={() =>
                  onStartTask(
                    featuredAcademicT1,
                    'practice',
                    isTimedMode ? 20 : null,
                    selectedEngine
                  )
                }
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer whitespace-nowrap"
              >
                {isTimedMode
                  ? t('writingDashboard.cardT1AcadStartTimed')
                  : t('writingDashboard.cardT1AcadStartUntimed')}
              </button>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 liquid-glass-interactive">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-teal-700">
              <Mail className="w-4 h-4" />
              Task 1 · General Training
            </div>
            <h3 className="text-base font-semibold text-slate-900 mt-2">
              {t('writingDashboard.cardT1GtTitle')}
            </h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              {t('writingDashboard.cardT1GtDesc', {
                timer: isTimedMode
                  ? t('common.minutesShort', { count: 20 })
                  : t('writingDashboard.untimedLabel'),
              })}
            </p>
          </div>
          <div className="flex flex-col gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onNavigate('practice1')}
              className="w-full inline-flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer whitespace-nowrap"
            >
              {t('writingDashboard.cardT1GtCatalog')}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {featuredGeneralT1 && (
              <button
                type="button"
                onClick={() =>
                  onStartTask(
                    featuredGeneralT1,
                    'practice',
                    isTimedMode ? 20 : null,
                    selectedEngine
                  )
                }
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                {isTimedMode
                  ? t('writingDashboard.cardT1GtStartTimed')
                  : t('writingDashboard.cardT1GtStartUntimed')}
              </button>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 liquid-glass-interactive">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-amber-700">
              <BookOpen className="w-4 h-4" />
              Task 2 · Essays
            </div>
            <h3 className="text-base font-semibold text-slate-900 mt-2">
              {t('writingDashboard.cardT2Title')}
            </h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              {t('writingDashboard.cardT2Desc', {
                timer: isTimedMode
                  ? t('common.minutesShort', { count: 40 })
                  : t('writingDashboard.untimedLabel'),
              })}
            </p>
          </div>
          <div className="flex flex-col gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onNavigate('practice2')}
              className="w-full inline-flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer whitespace-nowrap"
            >
              {t('writingDashboard.cardT2Catalog')}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {featuredTask2 && (
              <button
                type="button"
                onClick={() =>
                  onStartTask(
                    featuredTask2,
                    'practice',
                    isTimedMode ? 40 : null,
                    selectedEngine
                  )
                }
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer whitespace-nowrap"
              >
                {isTimedMode
                  ? t('writingDashboard.cardT2StartTimed')
                  : t('writingDashboard.cardT2StartUntimed')}
              </button>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 liquid-glass-interactive">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <ShieldCheck className="w-4 h-4 text-[#FF4B3A]" />
              {isTimedMode
                ? t('writingDashboard.cardMockKickerTimed')
                : t('writingDashboard.cardMockKickerUntimed')}
            </div>
            <h3 className="text-base font-semibold text-slate-900 mt-2">
              {isTimedMode
                ? t('writingDashboard.cardMockTitleTimed')
                : t('writingDashboard.cardMockTitleUntimed')}
            </h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              {isTimedMode
                ? t('writingDashboard.cardMockDescTimed')
                : t('writingDashboard.cardMockDescUntimed')}
            </p>
          </div>
          <div className="flex flex-col gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onNavigate('mock')}
              className="w-full inline-flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer whitespace-nowrap"
            >
              {t('writingDashboard.cardMockCatalog', { count: mockTests.length })}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {featuredMock && (
              <button
                type="button"
                onClick={() =>
                  onStartMock(
                    featuredMock,
                    selectedEngine,
                    isTimedMode ? featuredMock.totalMinutes : null
                  )
                }
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[var(--color-action)] rounded-lg hover:bg-[var(--color-action-hover)] cursor-pointer whitespace-nowrap"
              >
                <Clock className="w-3.5 h-3.5" />
                {isTimedMode
                  ? t('writingDashboard.cardMockStartTimed')
                  : t('writingDashboard.cardMockStartUntimed')}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Saved Essays & Interactive Filter Interface */}
      <section
        id="saved-essays-section"
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 liquid-glass-interactive"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Bookmark className="w-4 h-4 text-blue-700" />
              {t('writingDashboard.savedKicker')}
            </div>
            <h2 className="text-xl font-semibold text-slate-900 mt-1">
              {t('writingDashboard.savedTitle')}
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              {t('writingDashboard.savedSubtitle')}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={savedQuery}
                onChange={(e) => setSavedQuery(e.target.value)}
                placeholder={t('writingDashboard.searchPlaceholder')}
                aria-label={t('writingDashboard.searchSavedAria')}
                className="w-full sm:w-56 pl-8 pr-7 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-700"
              />
              {savedQuery && (
                <button
                  type="button"
                  onClick={() => setSavedQuery('')}
                  aria-label={t('writingDashboard.clearSearchAria')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
              {(
                [
                  { id: 'all', label: t('writingDashboard.tabAllCount', { count: savedTabCounts.all }) },
                  { id: 'bookmarked', label: t('writingDashboard.tabBookmarkedCount', { count: savedTabCounts.bookmarked }) },
                  { id: 'high_score', label: t('writingDashboard.tabHighScoreCount', { count: savedTabCounts.high_score }) },
                  { id: 'drafts', label: t('writingDashboard.tabDraftsCount', { count: savedTabCounts.drafts }) },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSavedTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    savedTab === tab.id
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

        {/* Task Format & Specific Task Type Filter Toolbar */}
        <div className="pt-3 pb-1 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 mr-1">
              <Filter className="w-3.5 h-3.5" />
              {t('writingDashboard.taskLabel')}
            </span>
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: t('writingDashboard.scopeAll') },
                  { id: 't1_academic', label: t('writingDashboard.scopeT1Acad') },
                  { id: 't1_general', label: t('writingDashboard.scopeT1Gt') },
                  { id: 't2', label: t('writingDashboard.scopeT2') },
                  { id: 'mock', label: t('writingDashboard.scopeMock') },
                ] as const
              ).map((scopeOpt) => (
                <button
                  key={scopeOpt.id}
                  type="button"
                  onClick={() => {
                    setTaskScope(scopeOpt.id);
                    setSelectedTaskType('all');
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    taskScope === scopeOpt.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {scopeOpt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600">
              <span className="whitespace-nowrap">{t('writingDashboard.taskTypeFilterLabel')}</span>
              <select
                value={selectedTaskType}
                onChange={(e) => setSelectedTaskType(e.target.value)}
                aria-label={t('writingDashboard.taskTypeFilterAria')}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700 cursor-pointer"
              >
                <option value="all">{t('writingDashboard.allTaskTypes')}</option>
                {availableTaskTypes.map((opt) => (
                  <option key={opt.type} value={opt.type}>
                    {opt.count > 0 ? `${opt.type} (${opt.count})` : opt.type}
                  </option>
                ))}
              </select>
            </label>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                {t('writingDashboard.resetFiltersBtn')}
              </button>
            )}
          </div>
        </div>

        {filteredSavedEntries.length === 0 ? (
          <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-xl space-y-2.5">
            <Bookmark className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-800">
              {taskScope !== 'all' ||
              selectedTaskType !== 'all' ||
              savedQuery.trim().length > 0
                ? t('writingDashboard.emptyFiltered')
                : savedTab === 'bookmarked'
                ? t('writingDashboard.emptyBookmarked')
                : savedTab === 'high_score'
                ? t('writingDashboard.emptyHighScore')
                : savedTab === 'drafts'
                ? t('writingDashboard.emptyDrafts')
                : t('writingDashboard.emptyDefault')}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {hasActiveFilters
                ? t('writingDashboard.emptyFilteredHint')
                : t('writingDashboard.emptyDefaultHint')}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t('writingDashboard.resetAllFiltersBtn')}
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredSavedEntries.map((item) => {
              if (item.kind === 'submission') {
                const sub = item.sub;
                const taskLabel = sub.mockTestTitle
                  ? t('writingDashboard.fullMockLabel')
                  : sub.task2
                  ? `Task 2 · ${sub.task2.taskType}`
                  : `Task 1 · ${sub.task1?.taskType ?? ''}`;

                return (
                  <div
                    key={`sub-${sub.id}`}
                    className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>{sub.format === 'academic' ? 'Academic' : 'General Training'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{taskLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {t('common.wordsShort', { count: item.words })}
                        </span>
                        {item.isHighScore && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <Award className="w-3.5 h-3.5" />
                              {t('writingDashboard.highScoreBadge')}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>
                          {new Date(sub.bookmarkedAt ?? sub.createdAt).toLocaleDateString(intlLocale)}
                        </span>
                      </div>

                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {item.title}
                      </p>
                      {item.snippet && (
                        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed max-w-3xl">
                          {item.snippet}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right pr-2">
                        <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
                          {item.band !== undefined ? item.band.toFixed(1) : '—'}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {t('writingDashboard.bandEstLabel')}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onToggleSubmissionBookmark(sub.id, !item.bookmarked)}
                        title={
                          item.bookmarked
                            ? t('writingDashboard.unbookmarkTitle')
                            : t('writingDashboard.bookmarkTitle')
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          item.bookmarked
                            ? 'bg-blue-50 border-blue-200 text-blue-800'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {item.bookmarked ? (
                          <BookmarkCheck className="w-3.5 h-3.5 text-blue-700" />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5" />
                        )}
                        {item.bookmarked
                          ? t('writingDashboard.inBookmarks')
                          : t('writingDashboard.addBookmark')}
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenSubmission(sub)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {t('writingDashboard.openReport')}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              }

              // Draft entry row
              return (
                <div
                  key={`draft-${item.id}`}
                  className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <FileEdit className="w-3.5 h-3.5" />
                        {t('writingDashboard.draftLabel')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.formatLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.kindLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {t('common.wordsShort', { count: item.totalWords })}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {t('writingDashboard.updatedLabel', {
                          date: new Date(item.updatedAt).toLocaleDateString(intlLocale),
                        })}
                      </span>
                    </div>

                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {item.title}
                    </p>
                    {item.preview ? (
                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed max-w-3xl">
                        {item.preview}
                      </p>
                    ) : (
                      <p className="text-xs text-slate-400 italic">
                        {t('writingDashboard.emptyDraftPreview')}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleDraftBookmark(item.id, !item.bookmarked)}
                      title={
                        item.bookmarked
                          ? t('writingDashboard.unbookmarkTitle')
                          : t('writingDashboard.bookmarkDraftTitle')
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        item.bookmarked
                          ? 'bg-blue-50 border-blue-200 text-blue-800'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {item.bookmarked ? (
                        <BookmarkCheck className="w-3.5 h-3.5 text-blue-700" />
                      ) : (
                        <Bookmark className="w-3.5 h-3.5" />
                      )}
                      {item.bookmarked
                        ? t('writingDashboard.inBookmarks')
                        : t('writingDashboard.addBookmark')}
                    </button>

                    {item.canResume && (
                      <button
                        type="button"
                        onClick={() => onResumeDraft(item.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {t('writingDashboard.resumeDraftBtn')}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {confirmDeleteDraftKey === item.id ? (
                      <span className="inline-flex items-center gap-2 text-xs bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5 whitespace-nowrap shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteDraft(item.id);
                            setConfirmDeleteDraftKey(null);
                          }}
                          className="font-semibold text-red-700 hover:underline cursor-pointer"
                        >
                          {t('common.delete')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDraftKey(null)}
                          className="text-slate-600 hover:underline cursor-pointer"
                        >
                          {t('common.cancel')}
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteDraftKey(item.id)}
                        aria-label={t('writingDashboard.deleteDraftAria')}
                        title={t('writingDashboard.deleteDraftAria')}
                        className="p-2 text-slate-400 hover:text-red-700 rounded-lg border border-transparent hover:border-red-200 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Vocabulary Builder from Writing Workspace Drafts */}
      <VocabularyBuilder
        drafts={drafts}
        flashcards={flashcards}
        onFlashcardsUpdated={onFlashcardsUpdated}
        onStartWriting={() => onNavigate('practice2')}
        hasVipAccess={hasVipAccess}
        onOpenPricing={onOpenPricing}
      />

      {/* Recent Assessments + Top Errors + Recommendations */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Recent Assessment History / Submissions */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4 liquid-glass-interactive">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-base font-semibold text-slate-900">
                {t('writingDashboard.recentTitle')}
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                ({savedOnlySubmissions ? bookmarkedSubmissions.length : submissions.length})
              </span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                aria-pressed={savedOnlySubmissions}
                onClick={() => setSavedOnlySubmissions((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  savedOnlySubmissions
                    ? 'bg-blue-50 border-blue-200 text-blue-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {savedOnlySubmissions ? (
                  <BookmarkCheck className="w-3.5 h-3.5 text-blue-700" />
                ) : (
                  <Bookmark className="w-3.5 h-3.5 text-slate-500" />
                )}
                <span>{t('writingDashboard.savedOnlyBtn')}</span>
                <span className="font-mono tabular-nums text-[11px] opacity-80">
                  ({bookmarkedSubmissions.length})
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('progress')}
                className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer whitespace-nowrap shrink-0"
              >
                {t('writingDashboard.allHistoryLink')}
              </button>
            </div>
          </div>

          {submissions.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
              {t('writingDashboard.emptyRecent')}
            </div>
          ) : displayedSubmissions.length === 0 ? (
            <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-lg space-y-2.5">
              <Bookmark className="w-5 h-5 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-800">
                {t('writingDashboard.emptySavedOnlyTitle')}
              </p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {t('writingDashboard.emptySavedOnlyDesc')}
              </p>
              <button
                type="button"
                onClick={() => setSavedOnlySubmissions(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {t('writingDashboard.showAllChecksBtn')}
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {displayedSubmissions.map((sub) => {
                const t1Rev = sub.task1?.revisions[sub.task1.revisions.length - 1];
                const t2Rev = sub.task2?.revisions[sub.task2.revisions.length - 1];
                const band =
                  sub.overallWritingBand ??
                  t2Rev?.evaluation.taskBand ??
                  t1Rev?.evaluation.taskBand;
                const activeEval = t2Rev?.evaluation ?? t1Rev?.evaluation;
                const engineLabel =
                  sub.engineMode === 'compare' || t2Rev?.comparisonReport || t1Rev?.comparisonReport
                    ? 'Compare Both'
                    : activeEval?.engineUsed === 'external_ai'
                    ? 'External AI'
                    : 'Internal Examiner';

                return (
                  <div
                    key={sub.id}
                    className="py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 px-2 -mx-2 rounded-lg transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenSubmission(sub)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {sub.mockTestTitle ?? sub.task2?.taskTitle ?? sub.task1?.taskTitle}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {sub.format === 'academic' ? 'Academic' : 'General Training'} · {engineLabel} ·{' '}
                        {new Date(sub.createdAt).toLocaleDateString(intlLocale)}
                      </p>
                    </button>

                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleSubmissionBookmark(sub.id, !sub.bookmarked)}
                        aria-label={
                          sub.bookmarked
                            ? t('writingDashboard.unbookmarkTitle')
                            : t('writingDashboard.bookmarkTitle')
                        }
                        title={
                          sub.bookmarked
                            ? t('writingDashboard.inBookmarks')
                            : t('writingDashboard.bookmarkTitle')
                        }
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                          sub.bookmarked
                            ? 'text-blue-700 bg-blue-50'
                            : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {sub.bookmarked ? (
                          <BookmarkCheck className="w-4 h-4" />
                        ) : (
                          <Bookmark className="w-4 h-4" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenSubmission(sub)}
                        className="text-right cursor-pointer"
                      >
                        <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
                          {band !== undefined ? band.toFixed(1) : '—'}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {t('writingDashboard.bandEstLabel')}
                        </p>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Top Errors & Learning Recommendations */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3 liquid-glass-interactive">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                {t('writingDashboard.topErrorsTitle')}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('progress')}
                className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
              >
                {t('writingDashboard.journalLink')}
              </button>
            </div>
            {topErrors.length === 0 ? (
              <p className="text-xs text-slate-500">
                {t('writingDashboard.noActiveErrors')}
              </p>
            ) : (
              <div className="space-y-2.5">
                {topErrors.map((err) => (
                  <div
                    key={err.key}
                    className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 last:border-0 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{err.subRule}</p>
                      <p className="text-slate-500">
                        {t('writingDashboard.correctedCount', {
                          category: err.category,
                          count: err.wasCorrectedCount ?? 0,
                        })}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-slate-800 shrink-0">
                      ×{err.occurrences}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3 liquid-glass-interactive">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-700" />
              <h2 className="text-base font-semibold text-slate-900">
                {t('writingDashboard.recommendationsTitle')}
              </h2>
            </div>
            <ul className="space-y-2 text-xs text-slate-700 list-disc pl-4 leading-relaxed">
              {recommendations.map((rec, i) => (
                <li key={i}>{rec}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
};
