import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getIntlLocale } from '../i18n';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Calendar,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  Flame,
  GraduationCap,
  Layers,
  Loader2,
  Scale,
  Settings,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ErrorJournalEntry,
  MasteryQuizPayload,
  MasteryQuizQuestion,
  PersonalizedExercise,
  SpeakingSessionRecord,
  Submission,
  UserProfile,
  VocabularyFlashcard,
} from '../types/ielts';
import { useAIStatus } from '../contexts/AIStatusContext';
import { authorizedFetch } from '../utils/apiFetch';
import { VocabularyFlashcards } from './VocabularyFlashcards';
import { MasteryQuizPanel } from './MasteryQuizPanel';
import { MilestoneTimeline } from './MilestoneTimeline';
import {
  addDays,
  allocateDailyMinutes,
  loadOrCreateLocalDevicePlan,
  saveLocalDevicePlan,
  toIsoDateLocal,
  type SkillKey,
} from '../utils/localStudyPlan';
import {
  resolveErrorExampleSentenceSnippet,
  splitSnippetForHighlight,
} from '../utils/sentenceSnippet';

interface ProgressViewProps {
  submissions: Submission[];
  speakingSessions?: SpeakingSessionRecord[];
  errorJournal: ErrorJournalEntry[];
  exercises: PersonalizedExercise[];
  flashcards: VocabularyFlashcard[];
  userProfile?: UserProfile;
  onOpenSubmission: (sub: Submission) => void;
  onToggleSubmissionBookmark?: (
    submissionId: string,
    bookmarked: boolean
  ) => Promise<void> | void;
  onOpenSpeakingSession?: (session: SpeakingSessionRecord) => void;
  onExercisesUpdated: (exercises: PersonalizedExercise[]) => void;
  onJournalUpdated: (journal: ErrorJournalEntry[]) => void;
  onFlashcardsUpdated: (flashcards: VocabularyFlashcard[]) => void;
  onUpdateProfile?: (patch: Partial<UserProfile>) => Promise<void>;
  onOpenGoalSettings?: () => void;
  onUserDataCleared: () => void;
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  submissions,
  speakingSessions = [],
  errorJournal,
  exercises,
  flashcards,
  userProfile,
  onOpenSubmission,
  onToggleSubmissionBookmark,
  onOpenSpeakingSession,
  onExercisesUpdated,
  onJournalUpdated,
  onFlashcardsUpdated,
  onUpdateProfile,
  onOpenGoalSettings,
  onUserDataCleared,
}) => {
  const { t, i18n } = useTranslation();
  const intlLocale = getIntlLocale(i18n.resolvedLanguage || i18n.language || userProfile?.uiLanguage);

  const getEvalModelLabel = (ev?: {
    engineUsed?: string;
    model_used?: string;
    modelVersion?: string;
  }): string => {
    const direct = ev?.model_used?.trim() || ev?.modelVersion?.trim();
    if (direct) return direct;
    return ev?.engineUsed === 'internal' ? 'internal-rule-engine' : 'legacy-untagged';
  };

  const { beginProcessing, endProcessing } = useAIStatus();
  const [selectedRuleKey, setSelectedRuleKey] = useState<string | null>(
    errorJournal[0]?.key ?? null
  );
  const [isGeneratingEx, setIsGeneratingEx] = useState(false);
  const [exerciseEngine, setExerciseEngine] = useState<'internal' | 'external'>('internal');
  const [exError, setExError] = useState<string | null>(null);
  const [flashcardEngine, setFlashcardEngine] = useState<'internal' | 'external'>('internal');
  const [isAutoGeneratingFlashcards, setIsAutoGeneratingFlashcards] = useState(false);
  const [flashcardBanner, setFlashcardBanner] = useState<{
    id: number;
    ok: boolean;
    text: string;
  } | null>(null);
  const flashcardsSectionRef = useRef<HTMLElement | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [compareSubAId, setCompareSubAId] = useState<string>(submissions[1]?.id ?? '');
  const [compareSubBId, setCompareSubBId] = useState<string>(submissions[0]?.id ?? '');
  const [hoveredHeatmapIso, setHoveredHeatmapIso] = useState<string | null>(null);
  const [selectedMonthDayIso, setSelectedMonthDayIso] = useState<string | null>(null);
  const [heatmapRange, setHeatmapRange] = useState<'year' | '12w'>('year');
  const [misusedWordFilter, setMisusedWordFilter] = useState<'all' | 'lexical' | 'grammar'>('all');
  const [wordStrengthFilter, setWordStrengthFilter] = useState<
    'all' | 'needs_practice' | 'developing' | 'strong'
  >('all');
  const [bandTrendWindow, setBandTrendWindow] = useState<'10' | '20' | 'all'>('10');
  const [masteryQuizEngine, setMasteryQuizEngine] = useState<'internal' | 'external'>('internal');
  const [activeMasteryQuiz, setActiveMasteryQuiz] = useState<MasteryQuizPayload | null>(null);
  const [isGeneratingMasteryQuiz, setIsGeneratingMasteryQuiz] = useState(false);
  const [masteryQuizError, setMasteryQuizError] = useState<string | null>(null);
  const [showMasteryQuizPanel, setShowMasteryQuizPanel] = useState(false);
  const masteryQuizSectionRef = useRef<HTMLDivElement | null>(null);
  const [goalEditorOpen, setGoalEditorOpen] = useState(false);
  const [goalDraftMinutes, setGoalDraftMinutes] = useState<number>(
    userProfile?.dailyGoalMinutes && userProfile.dailyGoalMinutes >= 5
      ? userProfile.dailyGoalMinutes
      : 60
  );
  const [isSavingGoal, setIsSavingGoal] = useState(false);
  const [goalSavedNotice, setGoalSavedNotice] = useState(false);

  const hasSourceErrors = useMemo(() => {
    if (errorJournal.length > 0) return true;
    const hasWritingAnn = submissions.some((sub) =>
      [sub.task1, sub.task2].some((part) =>
        part?.revisions.some((rev) => rev.evaluation.annotations.length > 0)
      )
    );
    if (hasWritingAnn) return true;
    return speakingSessions.some((sess) =>
      sess.turns.some((turn) => (turn.annotations?.length ?? 0) > 0)
    );
  }, [errorJournal, submissions, speakingSessions]);

  // Recharts trend controls (default: 4 criteria over last 30 days)
  const [timeRange, setTimeRange] = useState<'30d' | 'all'>('30d');
  const [chartModule, setChartModule] = useState<'writing' | 'speaking'>(() =>
    submissions.length === 0 && speakingSessions.length > 0 ? 'speaking' : 'writing'
  );
  const [chartScope, setChartScope] = useState<'criteria' | 'all'>('criteria');
  const [revisionBasis, setRevisionBasis] = useState<'latest' | 'initial'>('latest');
  const [selectedWritingModelFilter, setSelectedWritingModelFilter] = useState<string>('all');
  const [selectedCriteriaModelFilter, setSelectedCriteriaModelFilter] = useState<string>('all');
  const [visibleSeries, setVisibleSeries] = useState<Record<string, boolean>>({
    overallBand: true,
    taskAchievement: true,
    coherence: true,
    fluency: true,
    lexical: true,
    grammar: true,
    pronunciation: true,
  });

  interface CriteriaTrendPoint {
    indexLabel: string;
    dateLabel: string;
    fullDate: string;
    title: string;
    modelUsed: string;
    promptVersion?: string;
    overallBand: number;
    taskAchievement?: number;
    coherence?: number;
    fluency?: number;
    lexical?: number;
    grammar?: number;
    pronunciation?: number;
  }

  // Chronological Band + 4 IELTS criteria points (last 30 days or all time)
  const { bandPoints, totalInModule, criteriaAvailableModels, hasMixedCriteriaModels } = useMemo<{
    bandPoints: CriteriaTrendPoint[];
    totalInModule: number;
    criteriaAvailableModels: Array<{ model: string; count: number }>;
    hasMixedCriteriaModels: boolean;
  }>(() => {
    const cutoffMs = Date.now() - 30 * 86_400_000;

    if (chartModule === 'speaking') {
      const sorted = [...speakingSessions].sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );
      const filtered =
        timeRange === '30d'
          ? sorted.filter((s) => new Date(s.createdAt).getTime() >= cutoffMs)
          : sorted;

      const findCrit = (
        criteria: SpeakingSessionRecord['evaluation']['criteria'],
        matcher: (name: string) => boolean
      ): number | undefined => {
        const found = criteria.find((c) => matcher(c.name));
        return found ? Number(found.band.toFixed(1)) : undefined;
      };

      const allPts: CriteriaTrendPoint[] = filtered.map((s, idx) => ({
        indexLabel: `#${idx + 1}`,
        dateLabel: new Date(s.createdAt).toLocaleDateString(intlLocale, {
          day: '2-digit',
          month: '2-digit',
        }),
        fullDate: new Date(s.createdAt).toLocaleString(intlLocale, {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }),
        title: s.title || `Speaking #${idx + 1}`,
        modelUsed: getEvalModelLabel(s.evaluation),
        promptVersion: s.evaluation.prompt_version,
        overallBand: Number(s.evaluation.speakingBand.toFixed(1)),
        fluency: findCrit(s.evaluation.criteria, (n) => n.toLowerCase().includes('fluency')),
        lexical: findCrit(s.evaluation.criteria, (n) => n.toLowerCase().includes('lexical')),
        grammar: findCrit(s.evaluation.criteria, (n) => n.toLowerCase().includes('grammatical')),
        pronunciation: findCrit(s.evaluation.criteria, (n) =>
          n.toLowerCase().includes('pronunciation')
        ),
      }));

      const modelCounts = new Map<string, number>();
      for (const p of allPts) {
        modelCounts.set(p.modelUsed, (modelCounts.get(p.modelUsed) ?? 0) + 1);
      }
      const availableModels = Array.from(modelCounts.entries()).map(([model, count]) => ({
        model,
        count,
      }));
      const activeFilter =
        selectedCriteriaModelFilter !== 'all' &&
        availableModels.some((m) => m.model === selectedCriteriaModelFilter)
          ? selectedCriteriaModelFilter
          : 'all';
      const pts =
        activeFilter === 'all'
          ? allPts
          : allPts
              .filter((p) => p.modelUsed === activeFilter)
              .map((p, idx) => ({ ...p, indexLabel: `#${idx + 1}` }));

      return {
        bandPoints: pts,
        totalInModule: sorted.length,
        criteriaAvailableModels: availableModels,
        hasMixedCriteriaModels: availableModels.length > 1 && activeFilter === 'all',
      };
    }

    const sorted = [...submissions].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    const filtered =
      timeRange === '30d'
        ? sorted.filter((s) => new Date(s.createdAt).getTime() >= cutoffMs)
        : sorted;

    const allPts: CriteriaTrendPoint[] = filtered.map((s, idx) => {
      const pickRev = (part: Submission['task1']) => {
        if (!part || part.revisions.length === 0) return undefined;
        return revisionBasis === 'initial'
          ? part.revisions[0]
          : part.revisions[part.revisions.length - 1];
      };

      const r1 = pickRev(s.task1);
      const r2 = pickRev(s.task2);
      const activeRevs = [r1, r2].filter((r): r is NonNullable<typeof r> => Boolean(r));

      let overallBand = 0;
      if (r1 && r2) {
        overallBand =
          Math.round(((r1.evaluation.taskBand + r2.evaluation.taskBand * 2) / 3) * 2) / 2;
      } else if (r2) {
        overallBand = r2.evaluation.taskBand;
      } else if (r1) {
        overallBand = r1.evaluation.taskBand;
      }

      const avgCriterion = (matcher: (name: string) => boolean): number | undefined => {
        const vals: number[] = [];
        for (const rev of activeRevs) {
          const weight = activeRevs.length === 2 && rev === r2 ? 2 : 1;
          const found = rev.evaluation.criteria.find((c) => matcher(c.name));
          if (found) {
            for (let w = 0; w < weight; w++) vals.push(found.band);
          }
        }
        if (vals.length === 0) return undefined;
        return Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2));
      };

      const models = Array.from(
        new Set(activeRevs.map((rev) => getEvalModelLabel(rev.evaluation)))
      );
      const modelUsed = models.length > 0 ? models.join(' + ') : 'legacy-untagged';
      const promptVersion = r2?.evaluation.prompt_version ?? r1?.evaluation.prompt_version;

      return {
        indexLabel: `#${idx + 1}`,
        dateLabel: new Date(s.createdAt).toLocaleDateString(intlLocale, {
          day: '2-digit',
          month: '2-digit',
        }),
        fullDate: new Date(s.createdAt).toLocaleString(intlLocale, {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }),
        title: s.mockTestTitle ?? s.task2?.taskTitle ?? s.task1?.taskTitle ?? t('progress.defaultWorkTitle', { num: idx + 1 }),
        modelUsed,
        promptVersion,
        overallBand,
        taskAchievement: avgCriterion((n) => {
          const l = n.toLowerCase();
          return l.includes('achievement') || l.includes('response');
        }),
        coherence: avgCriterion((n) => n.toLowerCase().includes('coherence')),
        lexical: avgCriterion((n) => n.toLowerCase().includes('lexical')),
        grammar: avgCriterion((n) => n.toLowerCase().includes('grammatical')),
      };
    });

    const modelCounts = new Map<string, number>();
    for (const p of allPts) {
      modelCounts.set(p.modelUsed, (modelCounts.get(p.modelUsed) ?? 0) + 1);
    }
    const availableModels = Array.from(modelCounts.entries()).map(([model, count]) => ({
      model,
      count,
    }));
    const activeFilter =
      selectedCriteriaModelFilter !== 'all' &&
      availableModels.some((m) => m.model === selectedCriteriaModelFilter)
        ? selectedCriteriaModelFilter
        : 'all';
    const pts =
      activeFilter === 'all'
        ? allPts
        : allPts
            .filter((p) => p.modelUsed === activeFilter)
            .map((p, idx) => ({ ...p, indexLabel: `#${idx + 1}` }));

    return {
      bandPoints: pts,
      totalInModule: sorted.length,
      criteriaAvailableModels: availableModels,
      hasMixedCriteriaModels: availableModels.length > 1 && activeFilter === 'all',
    };
  }, [
    submissions,
    speakingSessions,
    chartModule,
    timeRange,
    revisionBasis,
    selectedCriteriaModelFilter,
    intlLocale,
    t,
  ]);

  const bandTrendlineStats = useMemo(() => {
    const targetBand =
      userProfile?.targetBand && userProfile.targetBand >= 4 && userProfile.targetBand <= 9
        ? Number(userProfile.targetBand.toFixed(1))
        : 7.5;

    const chronologicalAll = [...submissions]
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      .map((s) => {
        const r1 = s.task1?.revisions[s.task1.revisions.length - 1];
        const r2 = s.task2?.revisions[s.task2.revisions.length - 1];
        let estimatedBand = s.overallWritingBand;
        if (typeof estimatedBand !== 'number') {
          if (r1 && r2) {
            estimatedBand =
              Math.round(((r1.evaluation.taskBand + r2.evaluation.taskBand * 2) / 3) * 2) / 2;
          } else if (r2) {
            estimatedBand = r2.evaluation.taskBand;
          } else if (r1) {
            estimatedBand = r1.evaluation.taskBand;
          }
        }
        if (typeof estimatedBand !== 'number' || estimatedBand <= 0) return null;

        const revs = [r1, r2].filter((r): r is NonNullable<typeof r> => Boolean(r));
        const models = Array.from(new Set(revs.map((rev) => getEvalModelLabel(rev.evaluation))));
        const modelUsed = models.length > 0 ? models.join(' + ') : 'legacy-untagged';
        const promptVersion = r2?.evaluation.prompt_version ?? r1?.evaluation.prompt_version;
        const primaryEval = r2?.evaluation ?? r1?.evaluation;
        const bandLow = primaryEval?.bandLow;
        const bandHigh = primaryEval?.bandHigh;

        return {
          s,
          r1,
          r2,
          estimatedBand,
          modelUsed,
          promptVersion,
          bandLow,
          bandHigh,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    const modelCounts = new Map<string, number>();
    for (const item of chronologicalAll) {
      modelCounts.set(item.modelUsed, (modelCounts.get(item.modelUsed) ?? 0) + 1);
    }
    const availableModels = Array.from(modelCounts.entries()).map(([model, count]) => ({
      model,
      count,
    }));

    const activeModelFilter =
      selectedWritingModelFilter !== 'all' &&
      availableModels.some((m) => m.model === selectedWritingModelFilter)
        ? selectedWritingModelFilter
        : 'all';

    const modelFiltered =
      activeModelFilter === 'all'
        ? chronologicalAll
        : chronologicalAll.filter((item) => item.modelUsed === activeModelFilter);

    const hasMixedModels = availableModels.length > 1 && activeModelFilter === 'all';

    const windowed =
      bandTrendWindow === '10'
        ? modelFiltered.slice(-10)
        : bandTrendWindow === '20'
        ? modelFiltered.slice(-20)
        : modelFiltered;

    const rawPoints = windowed.map((item, idx) => {
      const { s, r1, r2, estimatedBand, modelUsed, promptVersion, bandLow, bandHigh } = item;
      const words = (r1?.wordCount ?? 0) + (r2?.wordCount ?? 0);
      const taskScopeLabel =
        s.task1 && s.task2 ? 'Mock Test' : s.task2 ? 'Task 2' : 'Task 1';

      return {
        id: s.id,
        idx,
        indexLabel: `#${idx + 1}`,
        dateLabel: new Date(s.createdAt).toLocaleDateString(intlLocale, {
          day: '2-digit',
          month: '2-digit',
        }),
        fullDate: new Date(s.createdAt).toLocaleString(intlLocale, {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }),
        title:
          s.mockTestTitle ??
          s.task2?.taskTitle ??
          s.task1?.taskTitle ??
          t('progress.defaultEssayTitle', { num: idx + 1 }),
        formatLabel: s.format === 'academic' ? 'Academic' : 'General Training',
        taskScopeLabel,
        modelUsed,
        promptVersion,
        bandLow,
        bandHigh,
        words,
        estimatedBand: Number(estimatedBand.toFixed(1)),
        targetBand,
        deltaToTarget: Number((estimatedBand - targetBand).toFixed(1)),
      };
    });

    // Least-squares linear regression for Trendline (disabled when scores mix incompatible AI models)
    const n = rawPoints.length;
    let slope = 0;
    let intercept = rawPoints[0]?.estimatedBand ?? 0;
    if (!hasMixedModels && n >= 2) {
      const meanX = (n - 1) / 2;
      const meanY = rawPoints.reduce((sum, p) => sum + p.estimatedBand, 0) / n;
      let num = 0;
      let den = 0;
      for (let i = 0; i < n; i++) {
        const dx = i - meanX;
        num += dx * (rawPoints[i].estimatedBand - meanY);
        den += dx * dx;
      }
      slope = den > 0 ? num / den : 0;
      intercept = meanY - slope * meanX;
    }

    const points = rawPoints.map((pt, i) => ({
      ...pt,
      trendBand: hasMixedModels
        ? null
        : Number(Math.max(0, Math.min(9, intercept + slope * i)).toFixed(2)),
    }));

    const latestBand = n > 0 ? points[n - 1].estimatedBand : null;
    const firstBand = n > 0 ? points[0].estimatedBand : null;
    const netDelta =
      !hasMixedModels && latestBand !== null && firstBand !== null && n >= 2
        ? Number((latestBand - firstBand).toFixed(1))
        : null;
    const gapToTarget =
      latestBand !== null ? Number((targetBand - latestBand).toFixed(1)) : null;
    const bestBand =
      n > 0 ? Math.max(...points.map((p) => p.estimatedBand)) : null;
    const avgBand =
      !hasMixedModels && n > 0
        ? Number(
            (points.reduce((sum, p) => sum + p.estimatedBand, 0) / n).toFixed(1)
          )
        : null;

    return {
      points,
      totalSubmissions: modelFiltered.length,
      availableModels,
      activeModelFilter,
      hasMixedModels,
      targetBand,
      latestBand,
      netDelta,
      gapToTarget,
      bestBand,
      avgBand,
      slopePerEssay: hasMixedModels ? null : Number(slope.toFixed(2)),
    };
  }, [submissions, userProfile?.targetBand, bandTrendWindow, selectedWritingModelFilter, intlLocale, t]);

  const seriesMeta = useMemo(() => {
    if (chartModule === 'speaking') {
      return [
        { key: 'overallBand', label: t('progress.chartSeriesOverallSpeaking'), color: '#0f172a', strokeWidth: 3 },
        { key: 'fluency', label: t('progress.criterionFluency'), color: '#1d4ed8', strokeWidth: 2 },
        { key: 'lexical', label: t('progress.criterionLexical'), color: '#d97706', strokeWidth: 2 },
        { key: 'grammar', label: t('progress.criterionGrammar'), color: '#dc2626', strokeWidth: 2 },
        { key: 'pronunciation', label: t('progress.criterionPronunciation'), color: '#0f766e', strokeWidth: 2 },
      ] as const;
    }
    return [
      { key: 'overallBand', label: t('progress.chartSeriesOverallWriting'), color: '#0f172a', strokeWidth: 3 },
      { key: 'taskAchievement', label: t('progress.criterionTaskAch'), color: '#1d4ed8', strokeWidth: 2 },
      { key: 'coherence', label: t('progress.criterionCoherence'), color: '#0f766e', strokeWidth: 2 },
      { key: 'lexical', label: t('progress.criterionLexical'), color: '#d97706', strokeWidth: 2 },
      { key: 'grammar', label: t('progress.criterionGrammar'), color: '#dc2626', strokeWidth: 2 },
    ] as const;
  }, [chartModule, t]);

  const criterionDeltas = useMemo(() => {
    const criteriaList = seriesMeta.filter((s) => s.key !== 'overallBand');
    return criteriaList.map((item) => {
      const vals = bandPoints
        .map((pt) => pt[item.key as keyof CriteriaTrendPoint])
        .filter((v): v is number => typeof v === 'number');
      const first = vals[0];
      const latest = vals[vals.length - 1];
      const delta =
        vals.length >= 2 && typeof first === 'number' && typeof latest === 'number'
          ? Number((latest - first).toFixed(1))
          : null;
      return {
        key: item.key,
        label: item.label,
        color: item.color,
        latest: typeof latest === 'number' ? latest : null,
        delta,
      };
    });
  }, [seriesMeta, bandPoints]);

  const toggleSeries = (key: string) => {
    setVisibleSeries((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Average by 4 official criteria
  const criteriaAverages = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const s of submissions) {
      for (const part of [s.task1, s.task2]) {
        if (!part) continue;
        const latest = part.revisions[part.revisions.length - 1];
        for (const c of latest.evaluation.criteria) {
          const normalizedName =
            c.name === 'Task Achievement' || c.name === 'Task Response'
              ? 'Task Achievement / Response'
              : c.name;
          const arr = map.get(normalizedName) ?? [];
          arr.push(c.band);
          map.set(normalizedName, arr);
        }
      }
    }
    return Array.from(map.entries()).map(([name, vals]) => ({
      name,
      avg: (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1),
    }));
  }, [submissions]);

  // Breakdown by task type
  const taskTypeAverages = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const s of submissions) {
      for (const part of [s.task1, s.task2]) {
        if (!part) continue;
        const latest = part.revisions[part.revisions.length - 1];
        const arr = map.get(part.taskType) ?? [];
        arr.push(latest.evaluation.taskBand);
        map.set(part.taskType, arr);
      }
    }
    return Array.from(map.entries()).map(([type, vals]) => ({
      type,
      count: vals.length,
      avg: (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1),
    }));
  }, [submissions]);

  const formatAndTaskSummary = useMemo(() => {
    const t1: number[] = [];
    const t2: number[] = [];
    const acad: number[] = [];
    const gen: number[] = [];
    for (const s of submissions) {
      const r1 = s.task1?.revisions[s.task1.revisions.length - 1];
      const r2 = s.task2?.revisions[s.task2.revisions.length - 1];
      if (r1) t1.push(r1.evaluation.taskBand);
      if (r2) t2.push(r2.evaluation.taskBand);
      const overall =
        s.overallWritingBand ?? r2?.evaluation.taskBand ?? r1?.evaluation.taskBand;
      if (typeof overall === 'number') {
        if (s.format === 'general') gen.push(overall);
        else acad.push(overall);
      }
    }
    const avg = (arr: number[]) =>
      arr.length > 0 ? (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1) : '—';
    return {
      task1Avg: avg(t1),
      task1Count: t1.length,
      task2Avg: avg(t2),
      task2Count: t2.length,
      academicAvg: avg(acad),
      academicCount: acad.length,
      generalAvg: avg(gen),
      generalCount: gen.length,
    };
  }, [submissions]);

  const weeklyActivity = useMemo(() => {
    const localPlan = loadOrCreateLocalDevicePlan(
      userProfile
        ? {
            format: userProfile.format,
            currentBand: userProfile.currentBand,
            targetBand: userProfile.targetBand,
            examDate: userProfile.examDate,
            dailyGoalMinutes: userProfile.dailyGoalMinutes,
            taperDaysBeforeExam: userProfile.taperDaysBeforeExam,
            restDays: userProfile.restDays,
            learnerName: userProfile.name,
          }
        : undefined
    );

    const dailyGoalMinutes =
      userProfile?.dailyGoalMinutes && userProfile.dailyGoalMinutes >= 5
        ? userProfile.dailyGoalMinutes
        : localPlan.dailyGoalMinutes || 60;

    const allocated = allocateDailyMinutes(
      dailyGoalMinutes,
      localPlan.skillBands,
      localPlan.targetBand
    );
    const restDaySplit: Record<SkillKey, number> = {
      listening: 10,
      reading: 5,
      writing: 5,
      speaking: 5,
    };

    const writingSecByDate: Record<string, number> = {};
    const writingCountByDate: Record<string, number> = {};
    for (const sub of submissions) {
      const iso = toIsoDateLocal(new Date(sub.createdAt));
      const sec = (sub.task1?.timeSpentSec ?? 0) + (sub.task2?.timeSpentSec ?? 0);
      writingCountByDate[iso] = (writingCountByDate[iso] || 0) + 1;
      if (sec > 0) {
        writingSecByDate[iso] = (writingSecByDate[iso] || 0) + sec;
      } else {
        const estimatedSec = sub.task1 && sub.task2 ? 1800 : 900;
        writingSecByDate[iso] = (writingSecByDate[iso] || 0) + estimatedSec;
      }
    }

    const speakingSecByDate: Record<string, number> = {};
    const speakingCountByDate: Record<string, number> = {};
    for (const sess of speakingSessions) {
      const iso = toIsoDateLocal(new Date(sess.createdAt));
      speakingCountByDate[iso] = (speakingCountByDate[iso] || 0) + 1;
      const sec = sess.durationSec > 0 ? sess.durationSec : 300;
      speakingSecByDate[iso] = (speakingSecByDate[iso] || 0) + sec;
    }

    const planMinutesByDate: Record<string, number> = {};
    const planTasksByDate: Record<string, number> = {};
    for (const [key, done] of Object.entries(localPlan.completedTasks)) {
      if (!done) continue;
      const [iso, skillRaw] = key.split('::');
      const skill = skillRaw as SkillKey;
      if (!iso || !skill || !(skill in allocated)) continue;
      const dateObj = new Date(`${iso}T12:00:00`);
      const weekdayEn = Number.isNaN(dateObj.getTime())
        ? ''
        : dateObj.toLocaleDateString('en-US', { weekday: 'long' });
      const isRest = localPlan.restDays.includes(weekdayEn);
      const mins = isRest ? restDaySplit[skill] : allocated[skill];
      planMinutesByDate[iso] = (planMinutesByDate[iso] || 0) + mins;
      planTasksByDate[iso] = (planTasksByDate[iso] || 0) + 1;
    }

    const now = new Date();
    const todayIso = toIsoDateLocal(now);

    // Compute consecutive streak progression across a full 372-day lookback window
    const streakByDate: Record<string, number> = {};
    let runningStreak = 0;
    for (let offset = -372; offset <= 0; offset++) {
      const d = addDays(now, offset);
      const iso = toIsoDateLocal(d);
      const hasStudyActivity =
        (writingSecByDate[iso] ?? 0) > 0 ||
        (speakingSecByDate[iso] ?? 0) > 0 ||
        (planMinutesByDate[iso] ?? 0) > 0;
      const isServerActiveDate = Boolean(
        userProfile?.lastActiveDate === iso && (userProfile?.streakDays ?? 0) > 0
      );

      if (hasStudyActivity || isServerActiveDate) {
        runningStreak += 1;
        if (
          isServerActiveDate &&
          userProfile?.streakDays &&
          userProfile.streakDays > runningStreak
        ) {
          runningStreak = userProfile.streakDays;
        }
      } else {
        runningStreak = 0;
      }
      streakByDate[iso] = runningStreak;
    }

    const days = Array.from({ length: 7 }, (_, idx) => {
      const offset = idx - 6;
      const d = addDays(now, offset);
      const iso = toIsoDateLocal(d);
      const writingMinutes =
        (writingSecByDate[iso] ?? 0) > 0
          ? Math.max(1, Math.round(writingSecByDate[iso] / 60))
          : 0;
      const speakingMinutes =
        (speakingSecByDate[iso] ?? 0) > 0
          ? Math.max(1, Math.round(speakingSecByDate[iso] / 60))
          : 0;
      const planMinutes = planMinutesByDate[iso] ?? 0;
      const totalMinutes = writingMinutes + speakingMinutes + planMinutes;
      const weekdayShort = d
        .toLocaleDateString(intlLocale, { weekday: 'short' })
        .replace('.', '');
      const dateShort = d.toLocaleDateString(intlLocale, {
        day: '2-digit',
        month: '2-digit',
      });
      const fullDate = d.toLocaleDateString(intlLocale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      });
      const isToday = iso === todayIso;
      const streakDays = streakByDate[iso] ?? 0;
      const goalReached = totalMinutes >= dailyGoalMinutes;

      return {
        iso,
        dayLabel: isToday ? t('progress.today') : `${weekdayShort}`,
        axisLabel: isToday ? t('progress.todayShort', { date: dateShort }) : `${weekdayShort} · ${dateShort}`,
        fullDate,
        isToday,
        writingMinutes,
        speakingMinutes,
        planMinutes,
        totalMinutes,
        streakDays,
        goalReached,
        goalPercent: Math.min(100, Math.round((totalMinutes / dailyGoalMinutes) * 100)),
        sessionsCount:
          (writingCountByDate[iso] ?? 0) +
          (speakingCountByDate[iso] ?? 0) +
          (planTasksByDate[iso] ?? 0),
      };
    });

    const totalWeekMinutes = days.reduce((sum, day) => sum + day.totalMinutes, 0);
    const avgMinutes = Math.round(totalWeekMinutes / 7);
    const activeDaysCount = days.filter((day) => day.totalMinutes > 0).length;
    const goalMetDays = days.filter((day) => day.goalReached).length;
    const maxMinutes = Math.max(
      dailyGoalMinutes,
      ...days.map((day) => day.totalMinutes)
    );
    const maxStreakInWeek = Math.max(1, ...days.map((day) => day.streakDays));
    const currentStreak = Math.max(
      days[days.length - 1]?.streakDays || days[days.length - 2]?.streakDays || 0,
      userProfile?.streakDays ?? 0
    );

    const longestStreak = Math.max(
      userProfile?.streakDays ?? 0,
      ...Object.values(streakByDate)
    );

    type HeatmapCell = {
      iso: string;
      dayNumber: number;
      shortDate: string;
      fullDate: string;
      totalMinutes: number;
      writingMinutes: number;
      speakingMinutes: number;
      planMinutes: number;
      sessionsCount: number;
      streakDays: number;
      goalPercent: number;
      goalReached: boolean;
      intensity: 0 | 1 | 2 | 3 | 4;
      isToday: boolean;
      isFuture: boolean;
      isBeforeWindow: boolean;
    };

    type HeatmapWeek = {
      weekKey: string;
      monthLabel: string;
      rangeLabel: string;
      days: HeatmapCell[];
    };

    const buildHeatmapWeeks = (spanDays: number): HeatmapWeek[] => {
      const startDate = addDays(now, -(spanDays - 1));
      const startMonIdx = (startDate.getDay() + 6) % 7; // Mon=0 .. Sun=6
      const firstGridOffset = -(spanDays - 1) - startMonIdx;
      const totalGridDays = -firstGridOffset + 1 + (6 - ((now.getDay() + 6) % 7));
      const weekCount = Math.ceil(totalGridDays / 7);

      const weeks: HeatmapWeek[] = [];
      let lastLabeledMonth = '';

      for (let w = 0; w < weekCount; w++) {
        const weekDays: HeatmapCell[] = [];
        let weekMonthLabel = '';
        for (let dIdx = 0; dIdx < 7; dIdx++) {
          const offset = firstGridOffset + w * 7 + dIdx;
          const d = addDays(now, offset);
          const iso = toIsoDateLocal(d);
          const isFuture = offset > 0;
          const isBeforeWindow = offset < -(spanDays - 1);
          const outOfWindow = isFuture || isBeforeWindow;

          const writingMinutes =
            !outOfWindow && (writingSecByDate[iso] ?? 0) > 0
              ? Math.max(1, Math.round(writingSecByDate[iso] / 60))
              : 0;
          const speakingMinutes =
            !outOfWindow && (speakingSecByDate[iso] ?? 0) > 0
              ? Math.max(1, Math.round(speakingSecByDate[iso] / 60))
              : 0;
          const planMinutes = !outOfWindow ? (planMinutesByDate[iso] ?? 0) : 0;
          const totalMinutes = writingMinutes + speakingMinutes + planMinutes;
          const goalReached = !outOfWindow && totalMinutes >= dailyGoalMinutes;
          const goalPercent = outOfWindow
            ? 0
            : Math.min(200, Math.round((totalMinutes / dailyGoalMinutes) * 100));
          const sessionsCount = outOfWindow
            ? 0
            : (writingCountByDate[iso] ?? 0) +
              (speakingCountByDate[iso] ?? 0) +
              (planTasksByDate[iso] ?? 0);

          let intensity: 0 | 1 | 2 | 3 | 4 = 0;
          if (!outOfWindow && totalMinutes > 0) {
            if (totalMinutes >= Math.round(dailyGoalMinutes * 1.5)) intensity = 4;
            else if (goalReached) intensity = 3;
            else if (totalMinutes >= Math.round(dailyGoalMinutes * 0.5)) intensity = 2;
            else intensity = 1;
          }

          if (!isBeforeWindow && !isFuture) {
            const monthShort = d
              .toLocaleDateString(intlLocale, { month: 'short' })
              .replace('.', '');
            if ((d.getDate() <= 7 && dIdx === 0 && monthShort !== lastLabeledMonth) ||
                (d.getDate() === 1 && monthShort !== lastLabeledMonth) ||
                (w === 0 && !lastLabeledMonth)) {
              weekMonthLabel = monthShort;
              lastLabeledMonth = monthShort;
            }
          }

          weekDays.push({
            iso,
            dayNumber: d.getDate(),
            shortDate: d
              .toLocaleDateString(intlLocale, { day: 'numeric', month: 'short' })
              .replace('.', ''),
            fullDate: d.toLocaleDateString(intlLocale, {
              weekday: 'short',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            }),
            totalMinutes,
            writingMinutes,
            speakingMinutes,
            planMinutes,
            sessionsCount,
            streakDays: outOfWindow ? 0 : (streakByDate[iso] ?? 0),
            goalPercent,
            goalReached,
            intensity,
            isToday: iso === todayIso,
            isFuture,
            isBeforeWindow,
          });
        }
        const firstValid = weekDays.find((c) => !c.isBeforeWindow && !c.isFuture) ?? weekDays[0];
        const lastValid =
          [...weekDays].reverse().find((c) => !c.isBeforeWindow && !c.isFuture) ??
          weekDays[weekDays.length - 1];
        weeks.push({
          weekKey: weekDays[0].iso,
          monthLabel: weekMonthLabel,
          rangeLabel:
            firstValid.iso === lastValid.iso
              ? firstValid.shortDate
              : `${firstValid.dayNumber}–${lastValid.shortDate}`,
          days: weekDays,
        });
      }
      return weeks;
    };

    const annualWeeks = buildHeatmapWeeks(365);
    const recent12Weeks = buildHeatmapWeeks(84);
    const recentMonthWeeks = buildHeatmapWeeks(30);

    const annualValidCells = annualWeeks
      .flatMap((wk) => wk.days)
      .filter((c) => !c.isFuture && !c.isBeforeWindow);
    const annualGoalDays = annualValidCells.filter((c) => c.goalReached).length;
    const annualActiveDays = annualValidCells.filter((c) => c.totalMinutes > 0).length;
    const annualTotalMinutes = annualValidCells.reduce((s, c) => s + c.totalMinutes, 0);

    const recent12ValidCells = recent12Weeks
      .flatMap((wk) => wk.days)
      .filter((c) => !c.isFuture && !c.isBeforeWindow);
    const recent12GoalDays = recent12ValidCells.filter((c) => c.goalReached).length;
    const recent12ActiveDays = recent12ValidCells.filter((c) => c.totalMinutes > 0).length;
    const recent12TotalMinutes = recent12ValidCells.reduce((s, c) => s + c.totalMinutes, 0);

    const recentMonthValidCells = recentMonthWeeks
      .flatMap((wk) => wk.days)
      .filter((c) => !c.isFuture && !c.isBeforeWindow);
    const recentMonthGoalDays = recentMonthValidCells.filter((c) => c.goalReached).length;
    const recentMonthActiveDays = recentMonthValidCells.filter((c) => c.totalMinutes > 0).length;
    const recentMonthTotalMinutes = recentMonthValidCells.reduce(
      (s, c) => s + c.totalMinutes,
      0
    );
    const recentMonthAvgMinutes = Math.round(
      recentMonthTotalMinutes / Math.max(1, recentMonthValidCells.length)
    );

    return {
      days,
      dailyGoalMinutes,
      totalWeekMinutes,
      avgMinutes,
      activeDaysCount,
      goalMetDays,
      maxMinutes,
      maxStreakInWeek,
      currentStreak,
      longestStreak,
      annualWeeks,
      recent12Weeks,
      recentMonthWeeks,
      annualGoalDays,
      annualActiveDays,
      annualTotalMinutes,
      recent12GoalDays,
      recent12ActiveDays,
      recent12TotalMinutes,
      recentMonthGoalDays,
      recentMonthActiveDays,
      recentMonthTotalMinutes,
      recentMonthAvgMinutes,
    };
  }, [submissions, speakingSessions, userProfile, intlLocale, t]);

  const misusedWordsStats = useMemo(() => {
    const cutoffMs = Date.now() - 30 * 86_400_000;

    const cleanEdgePunct = (raw: string) =>
      raw
        .trim()
        .replace(/^["'“”‘’(\[\s]+|["'“”‘’)\]\s.,!?;:]+$/g, '')
        .replace(/\s+/g, ' ');

    const extractMisusedTerm = (originalPhrase: string, correction: string): string => {
      const cleaned = cleanEdgePunct(originalPhrase);
      if (!cleaned) return '';
      const origWords = cleaned.split(' ').filter(Boolean);
      if (origWords.length <= 3) return cleaned;

      const corrWords = cleanEdgePunct(correction)
        .toLowerCase()
        .split(' ')
        .map((w) => w.replace(/[^a-z0-9'-]/gi, ''))
        .filter(Boolean);
      const corrSet = new Set(corrWords);

      const differingIndices: number[] = [];
      origWords.forEach((w, idx) => {
        const norm = w.toLowerCase().replace(/[^a-z0-9'-]/gi, '');
        if (norm && !corrSet.has(norm)) {
          differingIndices.push(idx);
        }
      });

      if (differingIndices.length > 0) {
        const start = differingIndices[0];
        const slice: string[] = [];
        for (let i = start; i < origWords.length && slice.length < 3; i++) {
          slice.push(origWords[i].replace(/^[.,!?;:]+|[.,!?;:]+$/g, ''));
          if (differingIndices.includes(i + 1) === false && slice.length >= 1) {
            break;
          }
        }
        const extracted = slice.filter(Boolean).join(' ');
        if (extracted) return extracted;
      }

      return origWords.slice(0, 3).join(' ');
    };

    const classifyGroup = (
      category: ErrorJournalEntry['category'],
      subRule: string
    ): 'lexical' | 'grammar' | 'other' => {
      if (
        category === 'Vocabulary' ||
        category === 'Collocations' ||
        category === 'Spelling' ||
        category === 'Register and Style' ||
        /vocab|lexical|collocat|spell|register|word/i.test(subRule)
      ) {
        return 'lexical';
      }
      if (
        category === 'Grammar' ||
        category === 'Sentence Structure' ||
        category === 'Punctuation'
      ) {
        return 'grammar';
      }
      return 'other';
    };

    type WordBucket = {
      key: string;
      word: string;
      fullPhrase: string;
      count: number;
      group: 'lexical' | 'grammar' | 'other';
      categoryCounts: Record<string, number>;
      correctionCounts: Record<string, number>;
      ruleCounts: Record<string, { subRule: string; ruleKey: string; count: number }>;
      resolvedCount: number;
      lastSeenMs: number;
    };

    const allBuckets = new Map<string, WordBucket>();

    for (const entry of errorJournal) {
      for (const ex of entry.examples) {
        const ts = new Date(ex.createdAt).getTime();
        if (Number.isNaN(ts) || ts < cutoffMs) continue;

        const extracted = extractMisusedTerm(ex.originalPhrase, ex.correction);
        if (!extracted) continue;

        const normKey = extracted.toLowerCase();
        const group = classifyGroup(entry.category, entry.subRule);
        const existing = allBuckets.get(normKey);

        if (existing) {
          existing.count += 1;
          existing.categoryCounts[entry.category] =
            (existing.categoryCounts[entry.category] ?? 0) + 1;
          const corrClean = cleanEdgePunct(ex.correction);
          if (corrClean) {
            existing.correctionCounts[corrClean] =
              (existing.correctionCounts[corrClean] ?? 0) + 1;
          }
          const ruleEntry = existing.ruleCounts[entry.key] ?? {
            subRule: entry.subRule,
            ruleKey: entry.key,
            count: 0,
          };
          ruleEntry.count += 1;
          existing.ruleCounts[entry.key] = ruleEntry;
          if (ex.resolved) existing.resolvedCount += 1;
          if (ts > existing.lastSeenMs) {
            existing.lastSeenMs = ts;
            existing.fullPhrase = cleanEdgePunct(ex.originalPhrase) || existing.fullPhrase;
          }
        } else {
          const corrClean = cleanEdgePunct(ex.correction);
          const shortLabel =
            extracted.length > 26 ? `${extracted.slice(0, 25).trimEnd()}…` : extracted;
          allBuckets.set(normKey, {
            key: normKey,
            word: shortLabel,
            fullPhrase: cleanEdgePunct(ex.originalPhrase) || extracted,
            count: 1,
            group,
            categoryCounts: { [entry.category]: 1 },
            correctionCounts: corrClean ? { [corrClean]: 1 } : {},
            ruleCounts: {
              [entry.key]: {
                subRule: entry.subRule,
                ruleKey: entry.key,
                count: 1,
              },
            },
            resolvedCount: ex.resolved ? 1 : 0,
            lastSeenMs: ts,
          });
        }
      }
    }

    const toItems = (buckets: WordBucket[]) =>
      buckets
        .map((b) => {
          const primaryCategory =
            Object.entries(b.categoryCounts).sort((a, c) => c[1] - a[1])[0]?.[0] ?? 'Vocabulary';
          const topCorrection =
            Object.entries(b.correctionCounts).sort((a, c) => c[1] - a[1])[0]?.[0] ?? '—';
          const topRule = Object.values(b.ruleCounts).sort((a, c) => c.count - a.count)[0];
          const barColor =
            b.group === 'lexical'
              ? '#FF4B3A'
              : b.group === 'grammar'
              ? '#1d4ed8'
              : '#0f766e';

          return {
            key: b.key,
            word: b.word,
            fullPhrase: b.fullPhrase,
            count: b.count,
            group: b.group,
            primaryCategory,
            topCorrection,
            topSubRule: topRule?.subRule ?? primaryCategory,
            topRuleKey: topRule?.ruleKey ?? '',
            resolvedCount: b.resolvedCount,
            lastSeenDate: new Date(b.lastSeenMs).toLocaleDateString(intlLocale, {
              day: '2-digit',
              month: 'short',
            }),
            lastSeenMs: b.lastSeenMs,
            barColor,
          };
        })
        .sort((a, b) => b.count - a.count || b.lastSeenMs - a.lastSeenMs);

    const allItems = toItems(Array.from(allBuckets.values()));
    const filteredItems = allItems.filter((item) => {
      if (misusedWordFilter === 'all') return true;
      return item.group === misusedWordFilter;
    });

    return {
      allCount: allItems.length,
      totalAllOccurrences: allItems.reduce((sum, item) => sum + item.count, 0),
      lexicalCount: allItems.filter((item) => item.group === 'lexical').length,
      grammarCount: allItems.filter((item) => item.group === 'grammar').length,
      chartItems: filteredItems.slice(0, 10),
      totalFilteredOccurrences: filteredItems.reduce((sum, item) => sum + item.count, 0),
      uniqueFilteredWords: filteredItems.length,
    };
  }, [errorJournal, misusedWordFilter, intlLocale]);

  const wordStrengthStats = useMemo(() => {
    const cleanEdgePunct = (raw: string) =>
      raw
        .trim()
        .replace(/^["'“”‘’(\[\s]+|["'“”‘’)\]\s.,!?;:]+$/g, '')
        .replace(/\s+/g, ' ');

    const extractCanonicalTerm = (originalPhrase: string, correction: string): string => {
      const cleaned = cleanEdgePunct(originalPhrase);
      if (!cleaned) return '';
      const origWords = cleaned.split(' ').filter(Boolean);
      if (origWords.length <= 3) return cleaned;

      const corrWords = cleanEdgePunct(correction)
        .toLowerCase()
        .split(' ')
        .map((w) => w.replace(/[^a-z0-9'-]/gi, ''))
        .filter(Boolean);
      const corrSet = new Set(corrWords);

      const differingIndices: number[] = [];
      origWords.forEach((w, idx) => {
        const norm = w.toLowerCase().replace(/[^a-z0-9'-]/gi, '');
        if (norm && !corrSet.has(norm)) differingIndices.push(idx);
      });

      if (differingIndices.length > 0) {
        const start = differingIndices[0];
        const slice: string[] = [];
        for (let i = start; i < origWords.length && slice.length < 3; i++) {
          slice.push(origWords[i].replace(/^[.,!?;:]+|[.,!?;:]+$/g, ''));
          if (!differingIndices.includes(i + 1) && slice.length >= 1) break;
        }
        const joined = slice.filter(Boolean).join(' ');
        if (joined) return joined;
      }

      return origWords.slice(0, 3).join(' ');
    };

    type StrengthBucket = {
      key: string;
      word: string;
      correctionCounts: Record<string, number>;
      categoryCounts: Record<string, number>;
      ruleCounts: Record<string, { ruleKey: string; subRule: string; count: number; occurrences: number }>;
      exampleCount: number;
      resolvedCount: number;
      maxMasteryStreak: number;
      anyMastered: boolean;
      maxRuleOccurrences: number;
      lastSeenMs: number;
    };

    const buckets = new Map<string, StrengthBucket>();

    for (const entry of errorJournal) {
      for (const ex of entry.examples) {
        const term = extractCanonicalTerm(ex.originalPhrase, ex.correction);
        if (!term) continue;
        const normKey = term.toLowerCase();
        const corrClean = cleanEdgePunct(ex.correction);
        const ts = new Date(ex.createdAt).getTime() || 0;

        const existing = buckets.get(normKey);
        if (existing) {
          existing.exampleCount += 1;
          if (corrClean) {
            existing.correctionCounts[corrClean] = (existing.correctionCounts[corrClean] ?? 0) + 1;
          }
          existing.categoryCounts[entry.category] =
            (existing.categoryCounts[entry.category] ?? 0) + 1;
          const rEntry = existing.ruleCounts[entry.key] ?? {
            ruleKey: entry.key,
            subRule: entry.subRule,
            count: 0,
            occurrences: entry.occurrences,
          };
          rEntry.count += 1;
          existing.ruleCounts[entry.key] = rEntry;
          if (ex.resolved) existing.resolvedCount += 1;
          existing.maxMasteryStreak = Math.max(existing.maxMasteryStreak, entry.masteryStreak);
          existing.anyMastered = existing.anyMastered || entry.mastered;
          existing.maxRuleOccurrences = Math.max(existing.maxRuleOccurrences, entry.occurrences);
          if (ts > existing.lastSeenMs) existing.lastSeenMs = ts;
        } else {
          buckets.set(normKey, {
            key: normKey,
            word: term,
            correctionCounts: corrClean ? { [corrClean]: 1 } : {},
            categoryCounts: { [entry.category]: 1 },
            ruleCounts: {
              [entry.key]: {
                ruleKey: entry.key,
                subRule: entry.subRule,
                count: 1,
                occurrences: entry.occurrences,
              },
            },
            exampleCount: 1,
            resolvedCount: ex.resolved ? 1 : 0,
            maxMasteryStreak: entry.masteryStreak,
            anyMastered: entry.mastered,
            maxRuleOccurrences: entry.occurrences,
            lastSeenMs: ts,
          });
        }
      }
    }

    const items = Array.from(buckets.values()).map((b) => {
      const topCorrection =
        Object.entries(b.correctionCounts).sort((a, c) => c[1] - a[1])[0]?.[0] ?? '—';
      const primaryCategory =
        Object.entries(b.categoryCounts).sort((a, c) => c[1] - a[1])[0]?.[0] ?? 'Vocabulary';
      const topRule = Object.values(b.ruleCounts).sort((a, c) => c.count - a.count)[0];

      // Recurrence frequency reflects both repeated examples of this word and parent rule recurrence
      const recurrenceCount =
        Object.keys(b.ruleCounts).length === 1 && b.exampleCount === 1
          ? Math.max(b.exampleCount, b.maxRuleOccurrences)
          : b.exampleCount;

      const recurrencePenalty = Math.max(0, recurrenceCount - 1) * 18;
      const ruleContextPenalty = Math.min(
        16,
        Math.max(0, b.maxRuleOccurrences - recurrenceCount) * 4
      );
      const practiceBonus =
        b.resolvedCount * 7 + b.maxMasteryStreak * 9 + (b.anyMastered ? 18 : 0);

      const strengthScore = Math.max(
        12,
        Math.min(98, 78 - recurrencePenalty - ruleContextPenalty + practiceBonus)
      );

      let tier: 'needs_practice' | 'developing' | 'strong';
      if ((recurrenceCount >= 3 && !b.anyMastered) || strengthScore < 48) {
        tier = 'needs_practice';
      } else if (recurrenceCount === 2 || strengthScore < 75) {
        tier = 'developing';
      } else {
        tier = 'strong';
      }

      const filledBars: 1 | 2 | 3 | 4 | 5 =
        strengthScore >= 85
          ? 5
          : strengthScore >= 70
          ? 4
          : strengthScore >= 50
          ? 3
          : strengthScore >= 30
          ? 2
          : 1;

      return {
        key: b.key,
        word: b.word,
        correction: topCorrection,
        category: primaryCategory,
        ruleKey: topRule?.ruleKey ?? '',
        subRule: topRule?.subRule ?? primaryCategory,
        recurrenceCount,
        resolvedCount: b.resolvedCount,
        masteryStreak: b.maxMasteryStreak,
        mastered: b.anyMastered,
        strengthScore,
        filledBars,
        tier,
        lastSeenMs: b.lastSeenMs,
      };
    });

    items.sort(
      (a, b) =>
        a.strengthScore - b.strengthScore ||
        b.recurrenceCount - a.recurrenceCount ||
        b.lastSeenMs - a.lastSeenMs
    );

    const needsPracticeCount = items.filter((i) => i.tier === 'needs_practice').length;
    const developingCount = items.filter((i) => i.tier === 'developing').length;
    const strongCount = items.filter((i) => i.tier === 'strong').length;
    const averageStrength =
      items.length > 0
        ? Math.round(items.reduce((sum, i) => sum + i.strengthScore, 0) / items.length)
        : 0;

    const filteredItems = items.filter((i) =>
      wordStrengthFilter === 'all' ? true : i.tier === wordStrengthFilter
    );

    return {
      allItems: items,
      filteredItems,
      totalWords: items.length,
      needsPracticeCount,
      developingCount,
      strongCount,
      averageStrength,
    };
  }, [errorJournal, wordStrengthFilter]);

  const getSubmissionSnapshot = (sub: Submission | undefined) => {
    if (!sub) return null;
    const r1 = sub.task1?.revisions[sub.task1.revisions.length - 1];
    const r2 = sub.task2?.revisions[sub.task2.revisions.length - 1];
    const primaryRev = r2 ?? r1;
    const band =
      sub.overallWritingBand ?? r2?.evaluation.taskBand ?? r1?.evaluation.taskBand ?? 0;
    const words = (r1?.wordCount ?? 0) + (r2?.wordCount ?? 0);
    const errors =
      (r1?.evaluation.annotations.filter((a) => a.severity === 'error').length ?? 0) +
      (r2?.evaluation.annotations.filter((a) => a.severity === 'error').length ?? 0);
    return {
      sub,
      title: sub.mockTestTitle ?? sub.task2?.taskTitle ?? sub.task1?.taskTitle ?? t('progress.defaultWorkLabel'),
      band,
      words,
      errors,
      criteria: primaryRev?.evaluation.criteria ?? [],
    };
  };

  const selectedEntry =
    errorJournal.find((e) => e.key === selectedRuleKey) ?? errorJournal[0] ?? null;

  const renderHighlightedSnippet = (snippet: string, phrase: string) => {
    const parts = splitSnippetForHighlight(snippet, phrase);
    if (!parts) return snippet;
    return (
      <>
        {parts.before}
        <mark className="bg-red-100/90 text-red-900 underline decoration-red-500 underline-offset-2 px-1 py-0.5 rounded-xs font-medium">
          {parts.match}
        </mark>
        {parts.after}
      </>
    );
  };

  const handleGenerateExercises = async () => {
    setExError(null);
    setIsGeneratingEx(true);
    beginProcessing(t('progress.procExercises'));
    try {
      const res = await authorizedFetch('/api/exercises/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engine: exerciseEngine }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('progress.exGenFail'));
      onExercisesUpdated(data.exercises as PersonalizedExercise[]);
    } catch (err) {
      setExError(err instanceof Error ? err.message : t('progress.exGenErr'));
    } finally {
      setIsGeneratingEx(false);
      endProcessing();
    }
  };

  const handleAutoGenerateFromJournal = async (focusSubRule?: string) => {
    setIsAutoGeneratingFlashcards(true);
    setFlashcardBanner(null);
    beginProcessing(
      focusSubRule
        ? t('progress.procFlashcardsRule', { rule: focusSubRule })
        : t('progress.procFlashcardsAll')
    );
    try {
      const res = await authorizedFetch('/api/flashcards/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engine: flashcardEngine,
          ...(focusSubRule ? { focusSubRule } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('progress.fcGenFail'));
      }
      onFlashcardsUpdated(data.flashcards as VocabularyFlashcard[]);
      const addedCount = Number(data.addedCount ?? 0);
      setFlashcardBanner({
        id: Date.now(),
        ok: true,
        text:
          addedCount > 0
            ? focusSubRule
              ? t('progress.fcAddedRule', { count: addedCount, rule: focusSubRule })
              : t('progress.fcAdded', { count: addedCount })
            : focusSubRule
            ? t('progress.fcAllExistRule', { rule: focusSubRule })
            : t('progress.fcAllExist'),
      });
      flashcardsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      setFlashcardBanner({
        id: Date.now(),
        ok: false,
        text: err instanceof Error ? err.message : t('progress.fcGenErr'),
      });
      flashcardsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } finally {
      setIsAutoGeneratingFlashcards(false);
      endProcessing();
    }
  };

  const handleGenerateMasteryQuiz = async (overrideEngine?: 'internal' | 'external') => {
    const engineToUse = overrideEngine ?? masteryQuizEngine;
    setShowMasteryQuizPanel(true);
    setMasteryQuizError(null);
    setIsGeneratingMasteryQuiz(true);
    beginProcessing(t('progress.procMasteryQuiz'));
    try {
      const res = await authorizedFetch('/api/mastery-quiz/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engine: engineToUse }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('progress.mqGenFail'));
      }
      setActiveMasteryQuiz(data.quiz as MasteryQuizPayload);
      setTimeout(() => {
        masteryQuizSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 40);
    } catch (err) {
      setMasteryQuizError(
        err instanceof Error ? err.message : t('progress.mqGenErr')
      );
    } finally {
      setIsGeneratingMasteryQuiz(false);
      endProcessing();
    }
  };

  const handleAnswerMasteryQuiz = async (
    question: MasteryQuizQuestion,
    isCorrect: boolean
  ) => {
    try {
      const res = await authorizedFetch('/api/mastery-quiz/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ruleKey: question.ruleKey,
          subRule: question.subRule,
          category: question.category,
          isCorrect,
        }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.errorJournal)) {
        onJournalUpdated(data.errorJournal as ErrorJournalEntry[]);
      }
    } catch {
      // ignore transient error
    }
  };

  const handleAnswerExercise = async (exerciseId: string, optionIdx: number) => {
    setSelectedAnswers((prev) => ({ ...prev, [exerciseId]: optionIdx }));
    try {
      const res = await authorizedFetch(`/api/exercises/${exerciseId}/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selectedIndex: optionIdx }),
      });
      const data = await res.json();
      if (res.ok) {
        const updatedEx = data.exercise as PersonalizedExercise;
        onExercisesUpdated(
          exercises.map((e) => (e.id === updatedEx.id ? updatedEx : e))
        );
        onJournalUpdated(data.errorJournal as ErrorJournalEntry[]);
      }
    } catch {
      // ignore network blip
    }
  };

  const handleSaveDailyGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const clamped = Math.max(5, Math.min(120, Math.round(Number(goalDraftMinutes) || 30)));
    setIsSavingGoal(true);
    try {
      const localPlan = loadOrCreateLocalDevicePlan(
        userProfile
          ? {
              format: userProfile.format,
              currentBand: userProfile.currentBand,
              targetBand: userProfile.targetBand,
              examDate: userProfile.examDate,
              dailyGoalMinutes: clamped,
              taperDaysBeforeExam: userProfile.taperDaysBeforeExam,
              restDays: userProfile.restDays,
              learnerName: userProfile.name,
            }
          : undefined
      );
      saveLocalDevicePlan({ ...localPlan, dailyGoalMinutes: clamped });
      if (onUpdateProfile) {
        await onUpdateProfile({ dailyGoalMinutes: clamped });
      }
      setGoalDraftMinutes(clamped);
      setGoalEditorOpen(false);
      setGoalSavedNotice(true);
      window.setTimeout(() => setGoalSavedNotice(false), 2500);
    } finally {
      setIsSavingGoal(false);
    }
  };

  const handleWipeUserData = async () => {
    const res = await authorizedFetch('/api/user-data', { method: 'DELETE' });
    if (res.ok) {
      setConfirmWipe(false);
      onUserDataCleared();
    }
  };

  const [isExportingJson, setIsExportingJson] = useState(false);

  const handleExportUserData = async () => {
    setIsExportingJson(true);
    try {
      const res = await authorizedFetch('/api/user-data/export');
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ielts-writing-lab-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setIsExportingJson(false);
    }
  };

  return (
    <div className="max-w-[1240px] mx-auto px-3.5 sm:px-6 py-6 sm:py-10 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t('progress.kicker')}
          </p>
          <h1 className="text-3xl font-semibold text-slate-900 mt-1">
            {t('progress.pageTitle')}
          </h1>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={isExportingJson}
            onClick={() => void handleExportUserData()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            {isExportingJson ? t('progress.exportingBtn') : t('progress.exportBtn')}
          </button>
          {!confirmWipe ? (
            <button
              type="button"
              onClick={() => setConfirmWipe(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-lg hover:bg-red-50 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t('progress.clearHistoryBtn')}
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5">
              <span className="text-xs text-red-800">{t('progress.confirmWipePrompt')}</span>
              <button
                type="button"
                onClick={handleWipeUserData}
                className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
              >
                {t('progress.yes')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmWipe(false)}
                className="text-xs text-slate-600 hover:underline cursor-pointer"
              >
                {t('progress.no')}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Task 1 vs Task 2 & Academic vs General Training Summary */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 liquid-glass-interactive">
          <p className="text-xs text-slate-500">{t('progress.task1AvgLabel')}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {formatAndTaskSummary.task1Avg}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            {t('progress.worksCount', { count: formatAndTaskSummary.task1Count })}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 liquid-glass-interactive">
          <p className="text-xs text-slate-500">{t('progress.task2AvgLabel')}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {formatAndTaskSummary.task2Avg}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            {t('progress.worksCount', { count: formatAndTaskSummary.task2Count })}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 liquid-glass-interactive">
          <p className="text-xs text-slate-500">{t('progress.academicAvgLabel')}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {formatAndTaskSummary.academicAvg}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            {t('progress.worksCount', { count: formatAndTaskSummary.academicCount })}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 liquid-glass-interactive">
          <p className="text-xs text-slate-500">{t('progress.generalAvgLabel')}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {formatAndTaskSummary.generalAvg}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            {t('progress.worksCount', { count: formatAndTaskSummary.generalCount })}
          </p>
        </div>
      </section>

      {/* Daily Goal Progress Circular Bar */}
      {(() => {
        const todayStats = weeklyActivity.days[weeklyActivity.days.length - 1];
        const todayTotal = todayStats?.totalMinutes ?? 0;
        const dailyGoal = Math.max(5, weeklyActivity.dailyGoalMinutes);
        const remainingMinutes = Math.max(0, dailyGoal - todayTotal);
        const displayPercent = Math.round((todayTotal / dailyGoal) * 100);
        const ringPercent = Math.min(100, Math.max(0, displayPercent));
        const goalReached = todayTotal >= dailyGoal;
        const ringRadius = 52;
        const ringCircumference = 2 * Math.PI * ringRadius;
        const ringDashOffset = ringCircumference * (1 - ringPercent / 100);

        return (
          <section
            aria-label={t('progress.dailyGoalTitle')}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 liquid-glass-interactive"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="flex flex-col sm:flex-row sm:items-center gap-6 min-w-0">
                <div
                  className="relative w-[128px] h-[128px] shrink-0 flex items-center justify-center rounded-full liquid-ring-housing"
                  role="progressbar"
                  aria-valuenow={ringPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={t('progress.dailyGoalAria', { percent: displayPercent, done: todayTotal, goal: dailyGoal })}
                >
                  <svg
                    className="w-[128px] h-[128px] -rotate-90"
                    viewBox="0 0 128 128"
                    aria-hidden="true"
                    style={{
                      filter: goalReached
                        ? 'drop-shadow(0 4px 10px rgba(5, 150, 105, 0.28))'
                        : 'drop-shadow(0 4px 10px rgba(29, 78, 216, 0.24))',
                    }}
                  >
                    <defs>
                      <linearGradient id="dailyGoalRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor={goalReached ? '#34d399' : '#38bdf8'} />
                        <stop offset="100%" stopColor={goalReached ? '#059669' : '#1d4ed8'} />
                      </linearGradient>
                    </defs>
                    <circle
                      cx="64"
                      cy="64"
                      r={ringRadius}
                      fill="none"
                      stroke="rgba(148, 163, 184, 0.22)"
                      strokeWidth="10"
                    />
                    <circle
                      cx="64"
                      cy="64"
                      r={ringRadius}
                      fill="none"
                      stroke="url(#dailyGoalRingGrad)"
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringDashOffset}
                      className="transition-[stroke-dashoffset,stroke] duration-300 ease-out motion-reduce:transition-none"
                    />
                  </svg>

                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 leading-none">
                      {displayPercent}%
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
                      {todayTotal} / {dailyGoal}{t('progress.minutesShortUnit')}
                    </span>
                  </div>
                </div>

                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-base font-semibold text-slate-900">
                      {t('progress.dailyGoalTitle')}
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        goalReached
                          ? 'text-emerald-700'
                          : todayTotal > 0
                          ? 'text-blue-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {goalReached ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          {t('progress.goalStatusDone')}
                        </>
                      ) : todayTotal > 0 ? (
                        <>
                          <Target className="w-3.5 h-3.5 shrink-0" />
                          {t('progress.goalStatusActive')}
                        </>
                      ) : (
                        <>
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          {t('progress.goalStatusNotStarted')}
                        </>
                      )}
                    </span>
                  </div>

                  <p className="text-sm text-slate-700">
                    {goalReached
                      ? t('progress.goalDoneSummary', { done: todayTotal, goal: dailyGoal })
                      : t('progress.goalRemainingSummary', { done: todayTotal, goal: dailyGoal, remaining: remainingMinutes })}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                    <span>{t('progress.writingMin', { mins: todayStats?.writingMinutes ?? 0 })}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t('progress.speakingMin', { mins: todayStats?.speakingMinutes ?? 0 })}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t('progress.planMin', { mins: todayStats?.planMinutes ?? 0 })}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t('progress.streakDays', { days: weeklyActivity.currentStreak })}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0 self-start md:self-center">
                {goalSavedNotice && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    {t('progress.goalUpdated')}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setGoalDraftMinutes(dailyGoal);
                    setGoalEditorOpen((prev) => !prev);
                  }}
                  aria-expanded={goalEditorOpen}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Settings className="w-3.5 h-3.5 shrink-0" />
                  {t('progress.goalSettingBtn')}
                </button>
              </div>
            </div>

            {goalEditorOpen && (
              <form
                onSubmit={handleSaveDailyGoal}
                className="pt-4 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-slate-600 mr-1">
                    {t('progress.goalInputLabel')}
                  </span>
                  <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {[15, 30, 45, 60, 90, 120].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setGoalDraftMinutes(preset)}
                        className={`px-2.5 py-1 text-xs font-mono tabular-nums font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          goalDraftMinutes === preset
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {preset}{t('progress.minutesShortUnit')}
                      </button>
                    ))}
                  </div>

                  <input
                    type="number"
                    min={5}
                    max={120}
                    step={5}
                    aria-label={t('progress.goalInputAria')}
                    value={goalDraftMinutes}
                    onChange={(e) => setGoalDraftMinutes(Number(e.target.value))}
                    className="w-20 px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onOpenGoalSettings && (
                    <button
                      type="button"
                      onClick={onOpenGoalSettings}
                      className="px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {t('progress.allSettingsLink')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setGoalEditorOpen(false)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingGoal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isSavingGoal && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {t('common.save')}
                  </button>
                </div>
              </form>
            )}
          </section>
        );
      })()}

      {/* Weekly Activity & Streak Progression Bar Chart */}
      <section
        aria-label={t('progress.weeklyAria')}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 liquid-glass-interactive"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                {t('progress.weeklyTitle')}
              </h2>
              {weeklyActivity.currentStreak > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-50 border border-orange-200 text-xs font-mono tabular-nums font-semibold text-[var(--color-action-text)]">
                  <Flame className="w-3.5 h-3.5 text-[#FF4B3A]" />
                  {t('progress.weeklyStreakBadge', { days: weeklyActivity.currentStreak })}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('progress.weeklySubtitle')}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
            <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80">
              <p className="text-[11px] text-slate-500 flex items-center gap-1">
                <Clock className="w-3 h-3 text-blue-700" />
                {t('progress.last7Days')}
              </p>
              <p className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {weeklyActivity.totalWeekMinutes >= 60
                  ? `${Math.floor(weeklyActivity.totalWeekMinutes / 60)}${t('progress.hourShortUnit')} ${weeklyActivity.totalWeekMinutes % 60}${t('progress.minutesShortUnit')}`
                  : `${weeklyActivity.totalWeekMinutes} ${t('progress.minShortUnit')}`}
              </p>
            </div>
            <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80">
              <p className="text-[11px] text-slate-500">{t('progress.averagePerDay')}</p>
              <p className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {weeklyActivity.avgMinutes} {t('progress.minShortUnit')}/{t('progress.streakDayAxisUnit')}
              </p>
            </div>
            <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80">
              <p className="text-[11px] text-slate-500 flex items-center gap-1">
                <Target className="w-3 h-3 text-emerald-700" />
                {t('progress.goalTarget', { mins: weeklyActivity.dailyGoalMinutes })}
              </p>
              <p className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {t('progress.daysFraction', { done: weeklyActivity.goalMetDays })}
              </p>
            </div>
            <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80">
              <p className="text-[11px] text-slate-500 flex items-center gap-1">
                <Flame className="w-3 h-3 text-[#FF4B3A]" />
                {t('progress.activeDays')}
              </p>
              <p className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {weeklyActivity.activeDaysCount}/7
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#1d4ed8]" />
              Writing
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#0f766e]" />
              Speaking
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#6366f1]" />
              {t('progress.legendPlanDay')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#FF4B3A]" />
              {t('progress.legendStreakLine')}
            </span>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-amber-700">
            {t('progress.dashedGoalHint', { mins: weeklyActivity.dailyGoalMinutes })}
          </span>
        </div>

        <div className="h-[250px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={weeklyActivity.days}
              margin={{ top: 12, right: 12, left: -12, bottom: 4 }}
              barCategoryGap="24%"
            >
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="axisLabel"
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                yAxisId="minutes"
                domain={[0, Math.ceil(weeklyActivity.maxMinutes / 15) * 15]}
                tickFormatter={(v: number) => `${v}${t('progress.minutesShortUnit')}`}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                yAxisId="streak"
                orientation="right"
                allowDecimals={false}
                domain={[0, Math.max(7, weeklyActivity.maxStreakInWeek + 1)]}
                tickFormatter={(v: number) => `${v}${t('progress.streakDayAxisUnit')}`}
                tick={{ fontSize: 11, fill: '#D42817' }}
                axisLine={false}
                tickLine={false}
              />
              <ReferenceLine
                yAxisId="minutes"
                y={weeklyActivity.dailyGoalMinutes}
                stroke="#d97706"
                strokeDasharray="4 4"
                label={{
                  value: t('progress.refGoalLabel', { mins: weeklyActivity.dailyGoalMinutes }),
                  position: 'insideTopRight',
                  fill: '#b45309',
                  fontSize: 10,
                }}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0]?.payload as (typeof weeklyActivity.days)[number] | undefined;
                  if (!pt) return null;
                  return (
                    <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-md text-xs space-y-2 min-w-[210px]">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-semibold text-slate-900 capitalize">
                          {pt.fullDate}
                        </span>
                        {pt.isToday && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                            {t('progress.today')}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1 pt-1 border-t border-slate-100">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-600">{t('progress.totalStudyTooltip')}</span>
                          <span className="font-mono tabular-nums font-bold text-slate-900">
                            {pt.totalMinutes} {t('progress.minShortUnit')} ({pt.goalPercent}%)
                          </span>
                        </div>
                        {pt.writingMinutes > 0 && (
                          <div className="flex items-center justify-between gap-4">
                            <span className="flex items-center gap-1.5 text-slate-600">
                              <span className="w-2 h-2 rounded-xs bg-[#1d4ed8]" />
                              Writing
                            </span>
                            <span className="font-mono tabular-nums text-slate-800">
                              {pt.writingMinutes} {t('progress.minShortUnit')}
                            </span>
                          </div>
                        )}
                        {pt.speakingMinutes > 0 && (
                          <div className="flex items-center justify-between gap-4">
                            <span className="flex items-center gap-1.5 text-slate-600">
                              <span className="w-2 h-2 rounded-xs bg-[#0f766e]" />
                              Speaking
                            </span>
                            <span className="font-mono tabular-nums text-slate-800">
                              {pt.speakingMinutes} {t('progress.minShortUnit')}
                            </span>
                          </div>
                        )}
                        {pt.planMinutes > 0 && (
                          <div className="flex items-center justify-between gap-4">
                            <span className="flex items-center gap-1.5 text-slate-600">
                              <span className="w-2 h-2 rounded-xs bg-[#6366f1]" />
                              {t('progress.legendPlanDay')}
                            </span>
                            <span className="font-mono tabular-nums text-slate-800">
                              {pt.planMinutes} {t('progress.minShortUnit')}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-1 text-[var(--color-action-text)] font-semibold">
                          <Flame className="w-3.5 h-3.5 text-[#FF4B3A]" />
                          {t('progress.streakLabel', { days: pt.streakDays })}
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            pt.goalReached ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {pt.goalReached ? t('progress.goalDoneLabel') : t('progress.goalInProgressLabel')}
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              <Bar
                yAxisId="minutes"
                dataKey="writingMinutes"
                stackId="study"
                name={t('progress.chartSeriesWriting')}
                fill="#1d4ed8"
                radius={[0, 0, 0, 0]}
                maxBarSize={40}
              />
              <Bar
                yAxisId="minutes"
                dataKey="speakingMinutes"
                stackId="study"
                name={t('progress.chartSeriesSpeaking')}
                fill="#0f766e"
                radius={[0, 0, 0, 0]}
                maxBarSize={40}
              />
              <Bar
                yAxisId="minutes"
                dataKey="planMinutes"
                stackId="study"
                name={t('progress.chartSeriesPlan')}
                fill="#6366f1"
                radius={[4, 4, 0, 0]}
                maxBarSize={40}
              />
              <Line
                yAxisId="streak"
                type="monotone"
                dataKey="streakDays"
                name={t('progress.chartSeriesStreak')}
                stroke="#FF4B3A"
                strokeWidth={2.5}
                dot={{ r: 4, fill: '#ffffff', stroke: '#FF4B3A', strokeWidth: 2 }}
                activeDot={{ r: 6, fill: '#FF4B3A' }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* 7-Day Streak Checkpoints & Motivation Strip */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="grid grid-cols-7 gap-1.5 flex-1 max-w-xl">
            {weeklyActivity.days.map((day) => (
              <div
                key={day.iso}
                className={`px-2 py-1.5 rounded-lg border text-center ${
                  day.goalReached
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : day.totalMinutes > 0
                    ? 'bg-blue-50/70 border-blue-200 text-blue-800'
                    : day.isToday
                    ? 'bg-slate-50 border-slate-300 text-slate-700'
                    : 'bg-slate-50/50 border-slate-100 text-slate-400'
                }`}
              >
                <p className="text-[10px] font-semibold uppercase truncate">{day.dayLabel}</p>
                <p className="text-[11px] font-mono tabular-nums font-bold mt-0.5">
                  {day.totalMinutes > 0 ? `${day.totalMinutes}${t('progress.minutesShortUnit')}` : '—'}
                </p>
              </div>
            ))}
          </div>

          <p className="text-xs text-slate-600 sm:text-right max-w-xs">
            {weeklyActivity.totalWeekMinutes === 0 ? (
              t('progress.motivateStart')
            ) : weeklyActivity.days[weeklyActivity.days.length - 1]?.goalReached ? (
              <span className="text-emerald-700 font-medium">
                {t('progress.motivateComplete', { days: weeklyActivity.currentStreak })}
              </span>
            ) : (
              <>
                {t('progress.motivateRemainingPre')}{' '}
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {Math.max(
                    0,
                    weeklyActivity.dailyGoalMinutes -
                      (weeklyActivity.days[weeklyActivity.days.length - 1]?.totalMinutes ?? 0)
                  )}{' '}
                  {t('progress.minShortUnit')}
                </span>{' '}
                {t('progress.motivateRemainingPost')}
              </>
            )}
          </p>
        </div>

      </section>

      {/* Weekly Activity Heatmap (Last 30 Days Simple Grid) */}
      {(() => {
        const monthWeeks = weeklyActivity.recentMonthWeeks;
        const monthCells = monthWeeks.flatMap((w) => w.days);
        const inspectedCell =
          (selectedMonthDayIso
            ? monthCells.find(
                (c) =>
                  c.iso === selectedMonthDayIso && !c.isFuture && !c.isBeforeWindow
              )
            : null) ??
          monthCells.find((c) => c.isToday) ??
          null;

        const weekdayCols = t('progress.weekdaysShort', { returnObjects: true }) as string[];
        const halfGoal = Math.round(weeklyActivity.dailyGoalMinutes * 0.5);
        const stretchGoal = Math.round(weeklyActivity.dailyGoalMinutes * 1.5);

        const getMonthTileStyle = (cell: (typeof monthCells)[number]): string => {
          if (cell.isFuture || cell.isBeforeWindow) {
            return 'bg-slate-50/40 border border-dashed border-slate-200/70 text-slate-300 cursor-default';
          }
          if (cell.intensity === 4) {
            return 'bg-emerald-700 border border-emerald-800 text-white';
          }
          if (cell.intensity === 3) {
            return 'bg-emerald-500 border border-emerald-600 text-white';
          }
          if (cell.intensity === 2) {
            return 'bg-emerald-200 border border-emerald-300 text-emerald-950';
          }
          if (cell.intensity === 1) {
            return 'bg-emerald-50 border border-emerald-200 text-emerald-900';
          }
          return 'bg-slate-50 border border-slate-200/90 text-slate-500 hover:border-slate-300';
        };

        return (
          <section
            aria-label={t('progress.monthHeatmapAria')}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 liquid-glass-interactive"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-emerald-700 shrink-0" />
                  <h2 className="text-base font-semibold text-slate-900">
                    {t('progress.monthHeatmapTitle')}
                  </h2>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {t('progress.monthHeatmapSubtitle')}{' '}
                  <span className="font-mono tabular-nums font-medium text-slate-700">
                    {weeklyActivity.dailyGoalMinutes} {t('progress.minShortUnit')}
                  </span>
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs shrink-0">
                <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80">
                  <p className="text-[10px] text-slate-500">{t('progress.last30Days')}</p>
                  <p className="font-bold font-mono tabular-nums text-slate-900">
                    {weeklyActivity.recentMonthTotalMinutes >= 60
                      ? `${Math.floor(weeklyActivity.recentMonthTotalMinutes / 60)}${t('progress.hourShortUnit')} ${
                          weeklyActivity.recentMonthTotalMinutes % 60
                        }${t('progress.minutesShortUnit')}`
                      : `${weeklyActivity.recentMonthTotalMinutes} ${t('progress.minShortUnit')}`}
                  </p>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80">
                  <p className="text-[10px] text-slate-500">{t('progress.activeDays30')}</p>
                  <p className="font-bold font-mono tabular-nums text-slate-900">
                    {weeklyActivity.recentMonthActiveDays}/30
                  </p>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-emerald-50/70 border border-emerald-200/80">
                  <p className="text-[10px] text-emerald-800">{t('progress.goalMet')}</p>
                  <p className="font-bold font-mono tabular-nums text-emerald-900">
                    {weeklyActivity.recentMonthGoalDays} {t('progress.dayShortUnit')}
                  </p>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80">
                  <p className="text-[10px] text-slate-500">{t('progress.avgPerDay')}</p>
                  <p className="font-bold font-mono tabular-nums text-slate-900">
                    {weeklyActivity.recentMonthAvgMinutes} {t('progress.minShortUnit')}
                  </p>
                </div>
              </div>
            </div>

            {/* 7-column Mon..Sun x Week Rows Grid */}
            <div className="overflow-x-auto pb-1">
              <div className="min-w-[640px] space-y-2">
                {/* Column Headers */}
                <div className="grid grid-cols-[96px_repeat(7,minmax(0,1fr))_88px] gap-2 items-center text-[11px] font-semibold text-slate-500 px-0.5">
                  <span>{t('progress.weekCol')}</span>
                  {weekdayCols.map((dayName) => (
                    <span key={dayName} className="text-center">
                      {dayName}
                    </span>
                  ))}
                  <span className="text-right">{t('progress.totalCol')}</span>
                </div>

                {/* Week Rows */}
                {monthWeeks.map((wk, weekIdx) => {
                  const validWeekDays = wk.days.filter(
                    (c) => !c.isBeforeWindow && !c.isFuture
                  );
                  const weekTotalMin = validWeekDays.reduce(
                    (sum, c) => sum + c.totalMinutes,
                    0
                  );
                  const weekActiveCount = validWeekDays.filter(
                    (c) => c.totalMinutes > 0
                  ).length;

                  return (
                    <div
                      key={wk.weekKey}
                      className="grid grid-cols-[96px_repeat(7,minmax(0,1fr))_88px] gap-2 items-center"
                    >
                      <div className="text-[11px] text-slate-500 leading-tight pr-1">
                        <p className="font-semibold text-slate-700">
                          {t('progress.weekNum', { num: weekIdx + 1 })}
                        </p>
                        <p className="text-[10px] font-mono tabular-nums truncate">
                          {wk.rangeLabel}
                        </p>
                      </div>

                      {wk.days.map((cell) => {
                        const outOfWindow = cell.isFuture || cell.isBeforeWindow;
                        const isSelected =
                          selectedMonthDayIso === cell.iso && !outOfWindow;
                        return (
                          <button
                            key={cell.iso}
                            type="button"
                            disabled={outOfWindow}
                            onMouseEnter={() => {
                              if (!outOfWindow) setSelectedMonthDayIso(cell.iso);
                            }}
                            onFocus={() => {
                              if (!outOfWindow) setSelectedMonthDayIso(cell.iso);
                            }}
                            onClick={() => {
                              if (!outOfWindow) setSelectedMonthDayIso(cell.iso);
                            }}
                            title={
                              outOfWindow
                                ? undefined
                                : t('progress.monthTileTitle', { date: cell.fullDate, mins: cell.totalMinutes, pct: cell.goalPercent })
                            }
                            aria-label={
                              outOfWindow
                                ? undefined
                                : t('progress.monthTileAria', { date: cell.fullDate, mins: cell.totalMinutes })
                            }
                            className={`h-14 rounded-lg px-2 py-1.5 flex flex-col items-start justify-between transition-colors ${getMonthTileStyle(
                              cell
                            )} ${
                              cell.isToday
                                ? 'ring-2 ring-slate-900 ring-offset-1'
                                : isSelected
                                ? 'ring-2 ring-blue-600 ring-offset-1'
                                : !outOfWindow
                                ? 'cursor-pointer'
                                : ''
                            }`}
                          >
                            <span className="text-[10px] font-mono tabular-nums opacity-80 leading-none">
                              {cell.dayNumber === 1 || cell.isToday
                                ? cell.shortDate
                                : cell.dayNumber}
                            </span>
                            <span className="text-xs font-mono tabular-nums font-semibold leading-none self-end">
                              {outOfWindow
                                ? '—'
                                : cell.totalMinutes > 0
                                ? `${cell.totalMinutes}${t('progress.minutesShortUnit')}`
                                : `0${t('progress.minutesShortUnit')}`}
                            </span>
                          </button>
                        );
                      })}

                      <div className="text-right font-mono tabular-nums leading-tight pl-1">
                        <p className="text-xs font-semibold text-slate-900">
                          {weekTotalMin} {t('progress.minShortUnit')}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {weekActiveCount}/{validWeekDays.length} {t('progress.dayShortUnit')}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer: Selected Day Detail + Scale Legend */}
            <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              {inspectedCell ? (
                <div className="text-xs text-slate-700 flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900 capitalize">
                    {inspectedCell.fullDate}
                    {inspectedCell.isToday ? t('progress.todayParen') : ''}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {t('progress.goalPct', { mins: inspectedCell.totalMinutes, pct: inspectedCell.goalPercent })}
                  </span>
                  {inspectedCell.writingMinutes > 0 && (
                    <>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono tabular-nums">
                        Writing {inspectedCell.writingMinutes}{t('progress.minutesShortUnit')}
                      </span>
                    </>
                  )}
                  {inspectedCell.speakingMinutes > 0 && (
                    <>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono tabular-nums">
                        Speaking {inspectedCell.speakingMinutes}{t('progress.minutesShortUnit')}
                      </span>
                    </>
                  )}
                  {inspectedCell.planMinutes > 0 && (
                    <>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono tabular-nums">
                        {t('progress.planShort', { mins: inspectedCell.planMinutes })}
                      </span>
                    </>
                  )}
                  {inspectedCell.goalReached && (
                    <>
                      <span className="text-slate-400">·</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {t('progress.goalDoneLabel')}
                      </span>
                    </>
                  )}
                </div>
              ) : (
                <div />
              )}

              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 shrink-0 font-mono tabular-nums">
                <span>0{t('progress.minutesShortUnit')}</span>
                <span className="w-3.5 h-3.5 rounded-[3px] bg-slate-50 border border-slate-200" />
                <span
                  className="w-3.5 h-3.5 rounded-[3px] bg-emerald-50 border border-emerald-200"
                  title={`1–${Math.max(1, halfGoal - 1)} ${t('progress.minShortUnit')}`}
                />
                <span
                  className="w-3.5 h-3.5 rounded-[3px] bg-emerald-200 border border-emerald-300"
                  title={`${halfGoal}–${weeklyActivity.dailyGoalMinutes - 1} ${t('progress.minShortUnit')}`}
                />
                <span
                  className="w-3.5 h-3.5 rounded-[3px] bg-emerald-500 border border-emerald-600"
                  title={`${weeklyActivity.dailyGoalMinutes}–${stretchGoal - 1} ${t('progress.minShortUnit')}`}
                />
                <span
                  className="w-3.5 h-3.5 rounded-[3px] bg-emerald-700 border border-emerald-800"
                  title={`${stretchGoal}+ ${t('progress.minShortUnit')}`}
                />
                <span>{stretchGoal}+{t('progress.minutesShortUnit')}</span>
              </div>
            </div>
          </section>
        );
      })()}

      {/* Annual Activity Heatmap (Last 365 Days) */}
      {(() => {
        const weeks =
          heatmapRange === 'year'
            ? weeklyActivity.annualWeeks
            : weeklyActivity.recent12Weeks;
        const totalPeriodMinutes =
          heatmapRange === 'year'
            ? weeklyActivity.annualTotalMinutes
            : weeklyActivity.recent12TotalMinutes;
        const periodActiveDays =
          heatmapRange === 'year'
            ? weeklyActivity.annualActiveDays
            : weeklyActivity.recent12ActiveDays;
        const periodGoalDays =
          heatmapRange === 'year'
            ? weeklyActivity.annualGoalDays
            : weeklyActivity.recent12GoalDays;
        const periodDaysTotal = heatmapRange === 'year' ? 365 : 84;

        const allCells = weeks.flatMap((w) => w.days);
        const activeCell =
          (hoveredHeatmapIso
            ? allCells.find(
                (c) =>
                  c.iso === hoveredHeatmapIso && !c.isFuture && !c.isBeforeWindow
              )
            : null) ??
          allCells.find((c) => c.isToday) ??
          null;

        const getCellClass = (cell: (typeof allCells)[number]): string => {
          if (cell.isFuture || cell.isBeforeWindow) {
            return 'bg-transparent border border-transparent cursor-default pointer-events-none';
          }
          if (cell.intensity === 4) {
            return 'bg-emerald-700 border border-emerald-800/70';
          }
          if (cell.intensity === 3) {
            return 'bg-emerald-500 border border-emerald-600/60';
          }
          if (cell.intensity === 2) {
            return 'bg-emerald-300 border border-emerald-400/60';
          }
          if (cell.intensity === 1) {
            return 'bg-emerald-100 border border-emerald-200';
          }
          return 'bg-slate-100 border border-slate-200/80';
        };

        const weekdayRows = t('progress.weekdaysSparse', { returnObjects: true }) as string[];
        const halfGoal = Math.round(weeklyActivity.dailyGoalMinutes * 0.5);
        const stretchGoal = Math.round(weeklyActivity.dailyGoalMinutes * 1.5);
        const cellSizeClass = heatmapRange === 'year' ? 'w-3.5 h-3.5 rounded-[3px]' : 'w-4 h-4 rounded-[4px]';
        const colWidthClass = heatmapRange === 'year' ? 'w-3.5' : 'w-4';
        const gapClass = heatmapRange === 'year' ? 'gap-[3px]' : 'gap-1.5';

        return (
          <section
            aria-label={t('progress.annualAria')}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 liquid-glass-interactive"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-emerald-700 shrink-0" />
                  <h2 className="text-base font-semibold text-slate-900">
                    {t('progress.annualTitle')}
                  </h2>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t('progress.annualSubtitleFull', {
                    goal: weeklyActivity.dailyGoalMinutes,
                    period: heatmapRange === 'year' ? t('progress.annualSubYear') : t('progress.annualSub12w'),
                  })}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80">
                    <p className="text-[10px] text-slate-500">{t('progress.practiceVolume')}</p>
                    <p className="font-bold font-mono tabular-nums text-slate-900">
                      {totalPeriodMinutes >= 60
                        ? `${Math.floor(totalPeriodMinutes / 60)}${t('progress.hourShortUnit')} ${totalPeriodMinutes % 60}${t('progress.minutesShortUnit')}`
                        : `${totalPeriodMinutes} ${t('progress.minShortUnit')}`}
                    </p>
                  </div>
                  <div className="px-3 py-1.5 rounded-lg bg-emerald-50/70 border border-emerald-200/80">
                    <p className="text-[10px] text-emerald-800">{t('progress.goalDays')}</p>
                    <p className="font-bold font-mono tabular-nums text-emerald-900">
                      {periodGoalDays}/{periodDaysTotal}
                    </p>
                  </div>
                  <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80">
                    <p className="text-[10px] text-slate-500">{t('progress.activeSlashStreak')}</p>
                    <p className="font-bold font-mono tabular-nums text-slate-900">
                      {periodActiveDays}{t('progress.streakDayAxisUnit')} · <span className="text-[var(--color-action-text)]">{weeklyActivity.longestStreak}{t('progress.streakDayAxisUnit')}</span>
                    </p>
                  </div>
                </div>

                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setHeatmapRange('year')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                      heatmapRange === 'year'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t('progress.rangeYear')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setHeatmapRange('12w')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                      heatmapRange === '12w'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t('progress.range12w')}
                  </button>
                </div>
              </div>
            </div>

            {/* Heatmap Grid */}
            <div className="overflow-x-auto pb-1">
              <div className={`inline-flex flex-col ${gapClass} min-w-max`}>
                {/* Month Labels Row */}
                <div className={`flex items-center ${gapClass} pl-7`}>
                  {weeks.map((wk) => (
                    <div
                      key={wk.weekKey}
                      className={`${colWidthClass} h-4 text-[10px] font-medium text-slate-400 leading-4 overflow-visible whitespace-nowrap`}
                    >
                      {wk.monthLabel}
                    </div>
                  ))}
                </div>

                {/* 7 Weekday Rows × 53/12 Week Columns */}
                <div className={`flex items-start ${gapClass}`}>
                  <div className={`flex flex-col ${gapClass} pr-1.5`}>
                    {weekdayRows.map((label, idx) => (
                      <span
                        key={idx}
                        className={`${
                          heatmapRange === 'year' ? 'h-3.5 leading-3.5' : 'h-4 leading-4'
                        } w-5 text-[10px] text-slate-400 text-right select-none`}
                      >
                        {label}
                      </span>
                    ))}
                  </div>

                  {weeks.map((wk) => (
                    <div key={wk.weekKey} className={`flex flex-col ${gapClass}`}>
                      {wk.days.map((cell) => {
                        const outOfWindow = cell.isFuture || cell.isBeforeWindow;
                        const selected = hoveredHeatmapIso === cell.iso && !outOfWindow;
                        return (
                          <button
                            key={cell.iso}
                            type="button"
                            disabled={outOfWindow}
                            onMouseEnter={() => {
                              if (!outOfWindow) setHoveredHeatmapIso(cell.iso);
                            }}
                            onFocus={() => {
                              if (!outOfWindow) setHoveredHeatmapIso(cell.iso);
                            }}
                            onClick={() => {
                              if (!outOfWindow) setHoveredHeatmapIso(cell.iso);
                            }}
                            title={
                              outOfWindow
                                ? undefined
                                : t('progress.heatmapTileTitle', {
                                    date: cell.fullDate,
                                    mins: cell.totalMinutes,
                                    pct: cell.goalPercent,
                                    done: cell.goalReached ? t('progress.heatmapTileDoneSuffix') : '',
                                    streak: cell.streakDays > 0 ? t('progress.heatmapTileStreakSuffix', { days: cell.streakDays }) : '',
                                  })
                            }
                            aria-label={
                              outOfWindow
                                ? undefined
                                : t('progress.heatmapTileAria', {
                                    date: cell.fullDate,
                                    mins: cell.totalMinutes,
                                    status: cell.goalReached ? t('progress.heatmapStatusDone') : t('progress.heatmapStatusNotDone'),
                                  })
                            }
                            className={`${cellSizeClass} transition-transform ${getCellClass(
                              cell
                            )} ${
                              cell.isToday
                                ? 'ring-2 ring-slate-900 ring-offset-1'
                                : selected
                                ? 'ring-2 ring-blue-600 ring-offset-1 scale-115 z-10'
                                : !outOfWindow
                                ? 'hover:scale-115 cursor-pointer'
                                : ''
                            }`}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer: Legend + Selected Day Breakdown */}
            <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              {activeCell ? (
                <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs flex flex-wrap items-center gap-3">
                  <div>
                    <p className="font-semibold text-slate-900 capitalize">
                      {activeCell.fullDate}
                      {activeCell.isToday ? ` · ${t('progress.today')}` : ''}
                    </p>
                    <p className="text-[11px] text-slate-600 font-mono tabular-nums mt-0.5">
                      {activeCell.totalMinutes > 0 ? (
                        <>
                          {activeCell.totalMinutes} / {weeklyActivity.dailyGoalMinutes} {t('progress.minShortUnit')} (
                          {activeCell.goalPercent}%)
                          {activeCell.writingMinutes > 0
                            ? ` · Writing ${activeCell.writingMinutes}${t('progress.minutesShortUnit')}`
                            : ''}
                          {activeCell.speakingMinutes > 0
                            ? ` · Speaking ${activeCell.speakingMinutes}${t('progress.minutesShortUnit')}`
                            : ''}
                          {activeCell.planMinutes > 0
                            ? ` · ${t('progress.planShort', { mins: activeCell.planMinutes })}`
                            : ''}
                          {activeCell.streakDays > 0
                            ? ` · ${t('progress.streakDays', { days: activeCell.streakDays })}`
                            : ''}
                        </>
                      ) : (
                        t('progress.noPractice', { mins: weeklyActivity.dailyGoalMinutes })
                      )}
                    </p>
                  </div>
                  {activeCell.goalReached ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-semibold whitespace-nowrap">
                      <CheckCircle2 className="w-3 h-3" />
                      {t('progress.goalDoneLabel')}
                    </span>
                  ) : activeCell.totalMinutes > 0 ? (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold whitespace-nowrap">
                      {t('progress.inProgressPct', { pct: activeCell.goalPercent })}
                    </span>
                  ) : null}
                </div>
              ) : (
                <div />
              )}

              {/* Intensity Legend */}
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 shrink-0">
                <span>{t('progress.less')}</span>
                <span
                  className="w-3.5 h-3.5 rounded-[3px] bg-slate-100 border border-slate-200"
                  title={t('progress.legend0')}
                />
                <span
                  className="w-3.5 h-3.5 rounded-[3px] bg-emerald-100 border border-emerald-200"
                  title={t('progress.legendLt50', { max: Math.max(1, halfGoal - 1) })}
                />
                <span
                  className="w-3.5 h-3.5 rounded-[3px] bg-emerald-300 border border-emerald-400/60"
                  title={t('progress.legend50_99', { min: halfGoal, max: weeklyActivity.dailyGoalMinutes - 1 })}
                />
                <span
                  className="w-3.5 h-3.5 rounded-[3px] bg-emerald-500 border border-emerald-600/60"
                  title={t('progress.legendMet', { min: weeklyActivity.dailyGoalMinutes, max: stretchGoal - 1 })}
                />
                <span
                  className="w-3.5 h-3.5 rounded-[3px] bg-emerald-700 border border-emerald-800/70"
                  title={t('progress.legend150', { min: stretchGoal })}
                />
                <span className="text-emerald-800 font-medium">
                  {t('progress.more', { mins: stretchGoal })}
                </span>
              </div>
            </div>
          </section>
        );
      })()}

      {/* Band Trendline (Estimated IELTS Band vs Target Band) */}
      <section
        aria-label={t('progress.trendAria')}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 liquid-glass-interactive"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-700 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900">
                {t('progress.trendTitle', { target: bandTrendlineStats.targetBand.toFixed(1) })}
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('progress.trendSubtitle')}
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0 self-start">
            {(
              [
                { id: '10', label: t('progress.windowLast10') },
                { id: '20', label: t('progress.windowLast20') },
                { id: 'all', label: t('progress.windowAll', { count: bandTrendlineStats.totalSubmissions }) },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={bandTrendWindow === opt.id}
                onClick={() => setBandTrendWindow(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  bandTrendWindow === opt.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {bandTrendlineStats.availableModels.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1 text-slate-500 mr-1">
                <Cpu className="w-3.5 h-3.5" />
                {t('progress.evalModelLabel')}
              </span>
              {bandTrendlineStats.availableModels.length > 1 && (
                <button
                  type="button"
                  onClick={() => setSelectedWritingModelFilter('all')}
                  className={`px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer transition-colors ${
                    bandTrendlineStats.activeModelFilter === 'all'
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-white'
                  }`}
                >
                  {t('progress.allModels', { count: bandTrendlineStats.availableModels.reduce((s, m) => s + m.count, 0) })}
                </button>
              )}
              {bandTrendlineStats.availableModels.map((m) => (
                <button
                  key={m.model}
                  type="button"
                  onClick={() => setSelectedWritingModelFilter(m.model)}
                  className={`px-2.5 py-1 rounded-md border text-xs font-mono cursor-pointer transition-colors ${
                    bandTrendlineStats.activeModelFilter === m.model ||
                    bandTrendlineStats.availableModels.length === 1
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {m.model} ({m.count})
                </button>
              ))}
            </div>
          </div>
        )}

        {bandTrendlineStats.hasMixedModels && (
          <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                {t('progress.mixedModelsWarnTitle', { models: bandTrendlineStats.availableModels.map((m) => m.model).join(', ') })}
              </p>
              <p className="text-amber-800 mt-0.5">
                {t('progress.mixedModelsWarnDesc')}
              </p>
            </div>
          </div>
        )}

        {bandTrendlineStats.points.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
              <p className="text-[11px] text-slate-500">{t('progress.latestBand')}</p>
              <p className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {bandTrendlineStats.latestBand?.toFixed(1) ?? '—'}
                {bandTrendlineStats.netDelta !== null && (
                  <span
                    className={`ml-1.5 text-xs font-semibold ${
                      bandTrendlineStats.netDelta > 0
                        ? 'text-emerald-700'
                        : bandTrendlineStats.netDelta < 0
                        ? 'text-red-700'
                        : 'text-slate-500'
                    }`}
                  >
                    {bandTrendlineStats.netDelta > 0
                      ? `+${bandTrendlineStats.netDelta.toFixed(1)}`
                      : bandTrendlineStats.netDelta.toFixed(1)}
                  </span>
                )}
              </p>
            </div>

            <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200/80">
              <p className="text-[11px] text-emerald-800 flex items-center gap-1">
                <Target className="w-3 h-3 shrink-0" />
                {t('progress.targetBand')}
              </p>
              <p className="text-base font-bold font-mono tabular-nums text-emerald-900 mt-0.5">
                {bandTrendlineStats.targetBand.toFixed(1)}
              </p>
            </div>

            <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
              <p className="text-[11px] text-slate-500">{t('progress.gapToTarget')}</p>
              <p className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {bandTrendlineStats.gapToTarget === null ? (
                  '—'
                ) : bandTrendlineStats.gapToTarget <= 0 ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 text-xs font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    {t('progress.goalAchieved')}
                  </span>
                ) : (
                  `+${bandTrendlineStats.gapToTarget.toFixed(1)} Band`
                )}
              </p>
            </div>

            <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
              <p className="text-[11px] text-slate-500">{t('progress.avgAndBest')}</p>
              <p className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {bandTrendlineStats.avgBand?.toFixed(1) ?? '—'} /{' '}
                {bandTrendlineStats.bestBand?.toFixed(1) ?? '—'}
              </p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#1d4ed8]" />
              {t('progress.legendEssayBand')}
            </span>
            {!bandTrendlineStats.hasMixedModels && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 border-t-2 border-dashed border-[#FF4B3A]" />
                {t('progress.legendTrendline')}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-[#059669]" />
              {t('progress.legendTargetBand', { target: bandTrendlineStats.targetBand.toFixed(1) })}
            </span>
          </div>

          {!bandTrendlineStats.hasMixedModels &&
            bandTrendlineStats.points.length >= 2 &&
            bandTrendlineStats.slopePerEssay !== null && (
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {t('progress.trendSlopeLabel')}{' '}
                <span
                  className={
                    bandTrendlineStats.slopePerEssay > 0
                      ? 'text-emerald-700 font-semibold'
                      : bandTrendlineStats.slopePerEssay < 0
                      ? 'text-red-700 font-semibold'
                      : 'text-slate-700 font-semibold'
                  }
                >
                  {bandTrendlineStats.slopePerEssay > 0
                    ? `+${bandTrendlineStats.slopePerEssay.toFixed(2)}`
                    : bandTrendlineStats.slopePerEssay.toFixed(2)}{' '}
                  {t('progress.bandPerEssay')}
                </span>
              </span>
            )}
        </div>

        {bandTrendlineStats.points.length === 0 ? (
          <div className="py-12 px-4 text-center border border-dashed border-slate-200 rounded-lg space-y-2">
            <p className="text-sm font-medium text-slate-800">
              {t('progress.trendEmptyTitle')}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {t('progress.trendEmptyDesc', { target: bandTrendlineStats.targetBand.toFixed(1) })}
            </p>
          </div>
        ) : (
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={bandTrendlineStats.points}
                margin={{ top: 14, right: 18, left: -12, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="bandTrendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1d4ed8" stopOpacity={0.16} />
                    <stop offset="95%" stopColor="#1d4ed8" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[4, 9]}
                  ticks={[4, 5, 6, 7, 8, 9]}
                  tickFormatter={(v: number) => v.toFixed(1)}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <ReferenceLine
                  y={bandTrendlineStats.targetBand}
                  stroke="#059669"
                  strokeWidth={1.75}
                  strokeDasharray="5 4"
                  label={{
                    value: t('progress.targetRefLabel', { target: bandTrendlineStats.targetBand.toFixed(1) }),
                    position: 'insideTopRight',
                    fill: '#047857',
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const pt = payload[0]?.payload as
                      | (typeof bandTrendlineStats.points)[number]
                      | undefined;
                    if (!pt) return null;
                    return (
                      <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-md text-xs space-y-1.5 max-w-[270px]">
                        <p className="font-semibold text-slate-900 truncate">{pt.title}</p>
                        <p className="text-[11px] text-slate-500">
                          {pt.indexLabel} · {pt.fullDate} · {pt.taskScopeLabel}
                        </p>
                        <p className="text-[10px] font-mono text-slate-500">
                          {t('progress.modelPrefix', { model: pt.modelUsed })}
                          {pt.promptVersion ? ` (${pt.promptVersion})` : ''}
                        </p>
                        <div className="pt-1.5 border-t border-slate-100 space-y-1">
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-600">{t('progress.essayScoreLabel')}</span>
                            <span className="font-mono tabular-nums font-bold text-blue-700">
                              Band {pt.estimatedBand.toFixed(1)}
                              {typeof pt.bandLow === 'number' && typeof pt.bandHigh === 'number'
                                ? ` (${pt.bandLow.toFixed(1)}–${pt.bandHigh.toFixed(1)})`
                                : ''}
                            </span>
                          </div>
                          {pt.trendBand !== null && (
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-600">{t('progress.trendlineLabel')}</span>
                              <span className="font-mono tabular-nums font-semibold text-[var(--color-action-text)]">
                                {pt.trendBand.toFixed(1)}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-600">
                              {t('progress.toTargetLabel', { target: pt.targetBand.toFixed(1) })}
                            </span>
                            <span
                              className={`font-mono tabular-nums font-semibold ${
                                pt.deltaToTarget >= 0 ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {pt.deltaToTarget >= 0
                                ? `+${pt.deltaToTarget.toFixed(1)} ${t('progress.achievedParen')}`
                                : `${pt.deltaToTarget.toFixed(1)}`}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="estimatedBand"
                  name={t('progress.chartAreaName')}
                  stroke="#1d4ed8"
                  strokeWidth={bandTrendlineStats.hasMixedModels ? 1.5 : 2.5}
                  strokeDasharray={bandTrendlineStats.hasMixedModels ? '3 3' : undefined}
                  fill="url(#bandTrendFill)"
                  fillOpacity={bandTrendlineStats.hasMixedModels ? 0.35 : 1}
                  dot={{ r: 4.5, fill: '#ffffff', stroke: '#1d4ed8', strokeWidth: 2 }}
                  activeDot={{ r: 6.5, fill: '#1d4ed8' }}
                />
                {!bandTrendlineStats.hasMixedModels && bandTrendlineStats.points.length >= 2 && (
                  <Line
                    type="linear"
                    dataKey="trendBand"
                    name={t('progress.chartTrendName')}
                    stroke="#FF4B3A"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    dot={false}
                    activeDot={false}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Analytics Row: Recharts Band & Criteria Trends + Breakdown */}
      <section
        data-onboarding="progress-view"
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start rounded-2xl"
      >
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-4 liquid-glass-interactive">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {t('progress.criteriaChartTitle')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {timeRange === '30d'
                    ? t('progress.criteriaSub30d')
                    : t('progress.criteriaSubAll')}
                </p>
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0 self-start">
                <button
                  type="button"
                  onClick={() => setTimeRange('30d')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    timeRange === '30d'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('progress.range30d')}
                </button>
                <button
                  type="button"
                  onClick={() => setTimeRange('all')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    timeRange === 'all'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('progress.rangeAllTime')}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setChartModule('writing');
                    setSelectedCriteriaModelFilter('all');
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    chartModule === 'writing'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Writing ({submissions.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChartModule('speaking');
                    setSelectedCriteriaModelFilter('all');
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    chartModule === 'speaking'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Speaking ({speakingSessions.length})
                </button>
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setChartScope('criteria')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    chartScope === 'criteria'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('progress.scope4Criteria')}
                </button>
                <button
                  type="button"
                  onClick={() => setChartScope('all')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    chartScope === 'all'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('progress.scopeAllAndCriteria')}
                </button>
              </div>

              {chartModule === 'writing' && (
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setRevisionBasis('latest')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                      revisionBasis === 'latest'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t('progress.basisLatest')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevisionBasis('initial')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                      revisionBasis === 'initial'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t('progress.basisInitial')}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Interactive Criterion Filter Controls */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {seriesMeta
              .filter((s) => (chartScope === 'criteria' ? s.key !== 'overallBand' : true))
              .map((s) => {
                const active = visibleSeries[s.key];
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => toggleSeries(s.key)}
                    className={`inline-flex items-center gap-2 px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white border-slate-300 text-slate-900 font-medium'
                        : 'bg-slate-50 border-slate-200 text-slate-400'
                    }`}
                  >
                    <span
                      className="w-2.5 h-1 rounded-sm shrink-0"
                      style={{ backgroundColor: active ? s.color : '#cbd5e1' }}
                    />
                    {s.label}
                  </button>
                );
              })}
          </div>

          {criteriaAvailableModels.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1 text-slate-500 mr-1">
                <Cpu className="w-3.5 h-3.5" />
                {t('progress.modelShortLabel')}
              </span>
              {criteriaAvailableModels.length > 1 && (
                <button
                  type="button"
                  onClick={() => setSelectedCriteriaModelFilter('all')}
                  className={`px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer transition-colors ${
                    selectedCriteriaModelFilter === 'all'
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-white'
                  }`}
                >
                  {t('progress.allModels', {
                    count: criteriaAvailableModels.reduce((s, m) => s + m.count, 0),
                  })}
                </button>
              )}
              {criteriaAvailableModels.map((m) => (
                <button
                  key={m.model}
                  type="button"
                  onClick={() => setSelectedCriteriaModelFilter(m.model)}
                  className={`px-2.5 py-1 rounded-md border text-xs font-mono cursor-pointer transition-colors ${
                    selectedCriteriaModelFilter === m.model || criteriaAvailableModels.length === 1
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {m.model} ({m.count})
                </button>
              ))}
            </div>
          )}

          {hasMixedCriteriaModels && (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {t('progress.mixedCriteriaTitle', {
                    models: criteriaAvailableModels.map((m) => m.model).join(', '),
                  })}
                </p>
                <p className="text-amber-800 mt-0.5">
                  {t('progress.mixedCriteriaDesc')}
                </p>
              </div>
            </div>
          )}

          {bandPoints.length === 0 ? (
            <div className="py-12 px-4 text-center border border-dashed border-slate-200 rounded-lg space-y-2">
              <p className="text-sm font-medium text-slate-700">
                {timeRange === '30d' && totalInModule > 0
                  ? t('progress.empty30d')
                  : t('progress.emptyAll')}
              </p>
              <p className="text-xs text-slate-500">
                {t('progress.criteriaChartHint')}
              </p>
              {timeRange === '30d' && totalInModule > 0 && (
                <button
                  type="button"
                  onClick={() => setTimeRange('all')}
                  className="mt-1 inline-flex items-center px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 cursor-pointer"
                >
                  {t('progress.showAllTimeBtn', { count: totalInModule })}
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="h-[290px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={bandPoints}
                    margin={{ top: 12, right: 16, left: -12, bottom: 4 }}
                  >
                    <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="dateLabel"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={{ stroke: '#cbd5e1' }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[3.5, 9]}
                      ticks={[4, 5, 6, 7, 8, 9]}
                      tickFormatter={(v: number) => v.toFixed(1)}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReferenceLine
                      y={7}
                      stroke="#cbd5e1"
                      strokeDasharray="4 4"
                      label={{
                        value: 'Band 7.0',
                        position: 'insideTopRight',
                        fill: '#64748b',
                        fontSize: 10,
                      }}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const pt = payload[0]?.payload as (typeof bandPoints)[number] | undefined;
                        if (!pt) return null;
                        return (
                          <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-md text-xs space-y-1.5 max-w-[270px]">
                            <p className="font-semibold text-slate-900 truncate">{pt.title}</p>
                            <p className="text-[11px] text-slate-500">
                              {pt.indexLabel} · {pt.fullDate}
                            </p>
                            <p className="text-[10px] font-mono text-slate-500">
                              {t('progress.modelPrefix', { model: pt.modelUsed })}
                              {pt.promptVersion ? ` (${pt.promptVersion})` : ''}
                            </p>
                            <div className="pt-1 border-t border-slate-100 space-y-1">
                              {payload.map((entry) => (
                                <div
                                  key={String(entry.dataKey)}
                                  className="flex items-center justify-between gap-4"
                                >
                                  <span className="flex items-center gap-1.5 text-slate-700">
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: entry.color }}
                                    />
                                    {entry.name}
                                  </span>
                                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                                    {typeof entry.value === 'number'
                                      ? entry.value.toFixed(1)
                                      : '—'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      }}
                    />
                    {seriesMeta
                      .filter((s) =>
                        chartScope === 'criteria'
                          ? s.key !== 'overallBand' && visibleSeries[s.key]
                          : visibleSeries[s.key]
                      )
                      .map((s) => (
                        <Line
                          key={s.key}
                          type="monotone"
                          dataKey={s.key}
                          name={s.label}
                          stroke={s.color}
                          strokeWidth={hasMixedCriteriaModels ? 1.5 : s.strokeWidth}
                          strokeDasharray={hasMixedCriteriaModels ? '3 3' : undefined}
                          dot={{ r: 4, fill: '#ffffff', strokeWidth: 2 }}
                          activeDot={{ r: 6 }}
                          connectNulls={!hasMixedCriteriaModels}
                        />
                      ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {/* 4-Criteria Delta Strip */}
              <div className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3">
                {criterionDeltas.map((c) => (
                  <div key={c.key} className="space-y-0.5">
                    <p className="text-[11px] text-slate-500 truncate flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: c.color }}
                      />
                      <span className="truncate">{c.label}</span>
                    </p>
                    <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                      {c.latest !== null ? c.latest.toFixed(1) : '—'}
                      {!hasMixedCriteriaModels && c.delta !== null && (
                        <span
                          className={`ml-1.5 text-xs font-semibold ${
                            c.delta > 0
                              ? 'text-emerald-700'
                              : c.delta < 0
                              ? 'text-red-600'
                              : 'text-slate-500'
                          }`}
                        >
                          {c.delta > 0 ? `+${c.delta.toFixed(1)}` : c.delta.toFixed(1)}
                        </span>
                      )}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 liquid-glass-interactive">
            <h2 className="text-base font-semibold text-slate-900 mb-4">
              {t('progress.avgByCriterionTitle')}
            </h2>
            {criteriaAverages.length === 0 ? (
              <p className="text-xs text-slate-500">{t('progress.noDataShort')}</p>
            ) : (
              <div className="space-y-3">
                {criteriaAverages.map((c) => (
                  <div
                    key={c.name}
                    className="flex items-center justify-between text-xs pb-2 border-b border-slate-100 last:border-0"
                  >
                    <span className="text-slate-700 pr-2">{c.name}</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {c.avg}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 liquid-glass-interactive">
            <h2 className="text-base font-semibold text-slate-900 mb-4">
              {t('progress.byTaskTypeTitle')}
            </h2>
            {taskTypeAverages.length === 0 ? (
              <p className="text-xs text-slate-500">{t('progress.noDataShort')}</p>
            ) : (
              <div className="space-y-3">
                {taskTypeAverages.map((tt) => (
                  <div
                    key={tt.type}
                    className="flex items-center justify-between text-xs pb-2 border-b border-slate-100 last:border-0"
                  >
                    <span className="text-slate-700 truncate pr-2">
                      {tt.type} ({tt.count})
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {tt.avg}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Milestone Timeline */}
      <MilestoneTimeline
        submissions={submissions}
        speakingSessions={speakingSessions}
        errorJournal={errorJournal}
        flashcards={flashcards}
        userProfile={userProfile}
        longestStreak={weeklyActivity.longestStreak}
      />

      {/* Error Journal (Section 16) */}
      <section id="error-journal-section" className="space-y-4 scroll-mt-20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              {t('progress.journalSectionTitle')}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {t('progress.journalSectionSubtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleGenerateMasteryQuiz()}
              disabled={isGeneratingMasteryQuiz || errorJournal.length === 0}
              title={
                errorJournal.length === 0
                  ? t('progress.masteryQuizDisabledTip')
                  : t('progress.masteryQuizTip')
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-xl hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              {isGeneratingMasteryQuiz ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <GraduationCap className="w-3.5 h-3.5" />
              )}
              {t('progress.masteryQuizBtn')}
            </button>

            <button
              type="button"
              onClick={() => handleAutoGenerateFromJournal()}
              disabled={isAutoGeneratingFlashcards || !hasSourceErrors}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[var(--color-action)] rounded-xl hover:bg-[var(--color-action-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              {isAutoGeneratingFlashcards ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Layers className="w-3.5 h-3.5" />
              )}
              {t('progress.autoFlashcardsBtn')}
            </button>
          </div>
        </div>

        {showMasteryQuizPanel && (
          <MasteryQuizPanel
            quiz={activeMasteryQuiz}
            isLoading={isGeneratingMasteryQuiz}
            error={masteryQuizError}
            engine={masteryQuizEngine}
            onEngineChange={setMasteryQuizEngine}
            onRegenerate={(eng) => handleGenerateMasteryQuiz(eng)}
            onAnswerQuestion={handleAnswerMasteryQuiz}
            onClose={() => setShowMasteryQuizPanel(false)}
            sectionRef={masteryQuizSectionRef}
          />
        )}

        {/* Most Frequently Misused Words (Past 30 Days) Recharts Bar Chart */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 liquid-glass-interactive">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {t('progress.misusedTitle')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {t('progress.misusedSubtitle')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  aria-pressed={misusedWordFilter === 'all'}
                  onClick={() => setMisusedWordFilter('all')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    misusedWordFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('progress.allModels', { count: misusedWordsStats.allCount })}
                </button>
                <button
                  type="button"
                  aria-pressed={misusedWordFilter === 'lexical'}
                  onClick={() => setMisusedWordFilter('lexical')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    misusedWordFilter === 'lexical'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('progress.filterLexical', { count: misusedWordsStats.lexicalCount })}
                </button>
                <button
                  type="button"
                  aria-pressed={misusedWordFilter === 'grammar'}
                  onClick={() => setMisusedWordFilter('grammar')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    misusedWordFilter === 'grammar'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('progress.filterGrammar', { count: misusedWordsStats.grammarCount })}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#FF4B3A]" />
                {t('progress.legendLexical')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#1d4ed8]" />
                {t('progress.legendGrammar')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0f766e]" />
                {t('progress.legendCohesion')}
              </span>
            </div>

            {misusedWordsStats.uniqueFilteredWords > 0 && (
              <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-600">
                <span>{t('progress.uniqueWords', { count: misusedWordsStats.uniqueFilteredWords })}</span>
                <span aria-hidden="true">·</span>
                <span>{t('progress.hits30d', { count: misusedWordsStats.totalFilteredOccurrences })}</span>
              </div>
            )}
          </div>

          {misusedWordsStats.chartItems.length === 0 ? (
            <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-lg space-y-2">
              <p className="text-sm font-medium text-slate-800">
                {misusedWordsStats.allCount > 0
                  ? t('progress.misusedEmptyFiltered')
                  : errorJournal.length > 0
                  ? t('progress.misusedEmpty30d')
                  : t('progress.misusedEmptyNone')}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {t('progress.misusedEmptyDesc')}
              </p>
              {misusedWordFilter !== 'all' && misusedWordsStats.allCount > 0 && (
                <button
                  type="button"
                  onClick={() => setMisusedWordFilter('all')}
                  className="inline-flex items-center px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  {t('progress.showAllCategoriesBtn', { count: misusedWordsStats.allCount })}
                </button>
              )}
            </div>
          ) : (
            <div
              className="w-full"
              style={{
                height: `${Math.max(220, misusedWordsStats.chartItems.length * 36 + 36)}px`,
              }}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={misusedWordsStats.chartItems}
                  layout="vertical"
                  margin={{ top: 6, right: 24, left: 8, bottom: 4 }}
                  barCategoryGap="22%"
                >
                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="word"
                    width={150}
                    tick={{ fontSize: 12, fill: '#0f172a', fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#f8fafc' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const pt = payload[0]?.payload as
                        | (typeof misusedWordsStats.chartItems)[number]
                        | undefined;
                      if (!pt) return null;
                      return (
                        <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-md text-xs space-y-1.5 max-w-[290px]">
                          <div className="flex items-center justify-between gap-3">
                            <span className="font-semibold text-red-700 line-through">
                              {pt.fullPhrase}
                            </span>
                            <span className="font-mono tabular-nums font-bold text-slate-900 shrink-0">
                              ×{pt.count}
                            </span>
                          </div>
                          <p className="text-emerald-800 font-semibold">
                            → {pt.topCorrection}
                          </p>
                          <div className="pt-1 border-t border-slate-100 text-[11px] text-slate-500 space-y-0.5">
                            <p>
                              {pt.primaryCategory} · {pt.topSubRule}
                            </p>
                            <p className="font-mono tabular-nums">
                              {t('progress.tooltipLastSeen', { date: pt.lastSeenDate })}
                              {pt.resolvedCount > 0 ? ` · ${t('progress.tooltipResolved', { count: pt.resolvedCount })}` : ''}
                            </p>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="count"
                    name={t('progress.barChartName')}
                    radius={[0, 6, 6, 0]}
                    maxBarSize={24}
                    className="cursor-pointer"
                    onClick={(data) => {
                      const ruleKey = (data as { topRuleKey?: string })?.topRuleKey;
                      if (ruleKey) setSelectedRuleKey(ruleKey);
                    }}
                  >
                    {misusedWordsStats.chartItems.map((entry) => (
                      <Cell key={entry.key} fill={entry.barColor} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Word Strength Indicator */}
        <div
          aria-label={t('progress.wordStrengthAria')}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 liquid-glass-interactive"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
                <h3 className="text-base font-semibold text-slate-900">
                  {t('progress.wordStrengthTitle')}
                </h3>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {t('progress.wordStrengthSubtitle')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'all', label: t('progress.allModels', { count: wordStrengthStats.totalWords }) },
                    {
                      id: 'needs_practice',
                      label: t('progress.tierNeedsPractice', { count: wordStrengthStats.needsPracticeCount }),
                    },
                    { id: 'developing', label: t('progress.tierDeveloping', { count: wordStrengthStats.developingCount }) },
                    { id: 'strong', label: t('progress.tierStrong', { count: wordStrengthStats.strongCount }) },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={wordStrengthFilter === tab.id}
                    onClick={() => setWordStrengthFilter(tab.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                      wordStrengthFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {wordStrengthStats.needsPracticeCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleGenerateMasteryQuiz()}
                  disabled={isGeneratingMasteryQuiz}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  {t('progress.trainWeakWordsBtn')}
                </button>
              )}
            </div>
          </div>

          {wordStrengthStats.totalWords > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <p className="text-[11px] text-slate-500">{t('progress.avgWordStrength')}</p>
                <p className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {wordStrengthStats.averageStrength}%
                </p>
              </div>
              <div className="px-3.5 py-2.5 rounded-lg bg-red-50/70 border border-red-200/80">
                <p className="text-[11px] text-red-800 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  {t('progress.tierLabelNeedsPractice')}
                </p>
                <p className="text-base font-bold font-mono tabular-nums text-red-900 mt-0.5">
                  {wordStrengthStats.needsPracticeCount}
                </p>
              </div>
              <div className="px-3.5 py-2.5 rounded-lg bg-amber-50/70 border border-amber-200/80">
                <p className="text-[11px] text-amber-800 flex items-center gap-1">
                  <Clock className="w-3 h-3 shrink-0" />
                  {t('progress.tierLabelDeveloping')}
                </p>
                <p className="text-base font-bold font-mono tabular-nums text-amber-900 mt-0.5">
                  {wordStrengthStats.developingCount}
                </p>
              </div>
              <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200/80">
                <p className="text-[11px] text-emerald-800 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  {t('progress.tierLabelStrong')}
                </p>
                <p className="text-base font-bold font-mono tabular-nums text-emerald-900 mt-0.5">
                  {wordStrengthStats.strongCount}
                </p>
              </div>
            </div>
          )}

          {wordStrengthStats.totalWords === 0 ? (
            <div className="py-8 px-4 text-center border border-dashed border-slate-200 rounded-lg space-y-1.5">
              <p className="text-sm font-medium text-slate-800">
                {t('progress.wordStrengthEmptyTitle')}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {t('progress.wordStrengthEmptyDesc')}
              </p>
            </div>
          ) : wordStrengthStats.filteredItems.length === 0 ? (
            <div className="py-8 px-4 text-center border border-dashed border-slate-200 rounded-lg space-y-2">
              <p className="text-sm font-medium text-slate-800">
                {t('progress.wordStrengthFilterEmpty')}
              </p>
              <button
                type="button"
                onClick={() => setWordStrengthFilter('all')}
                className="inline-flex items-center px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {t('progress.showAllWordsBtn', { count: wordStrengthStats.totalWords })}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {wordStrengthStats.filteredItems.slice(0, 12).map((item) => {
                const isSelectedRule = selectedEntry?.key === item.ruleKey;
                const barFillClass =
                  item.tier === 'needs_practice'
                    ? 'bg-[#FF4B3A]'
                    : item.tier === 'developing'
                    ? 'bg-amber-500'
                    : 'bg-emerald-600';
                const statusTextClass =
                  item.tier === 'needs_practice'
                    ? 'text-red-700'
                    : item.tier === 'developing'
                    ? 'text-amber-800'
                    : 'text-emerald-800';
                const statusLabel =
                  item.tier === 'needs_practice'
                    ? t('progress.tierLabelNeedsPractice')
                    : item.tier === 'developing'
                    ? t('progress.tierLabelDeveloping')
                    : t('progress.tierLabelStrong');

                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      if (item.ruleKey) setSelectedRuleKey(item.ruleKey);
                    }}
                    className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between gap-3 liquid-glass-interactive liquid-glass-clickable ${
                      isSelectedRule
                        ? 'border-blue-300 bg-blue-50/40'
                        : item.tier === 'needs_practice'
                        ? 'border-red-200/80 bg-red-50/20 hover:bg-red-50/40'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-medium text-slate-900 break-words">
                          <span className="text-red-700 line-through">{item.word}</span>
                          <span className="mx-1.5 text-slate-400">→</span>
                          <span className="font-semibold text-slate-900">{item.correction}</span>
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {item.category} · {item.subRule}
                        </p>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 ${statusTextClass}`}
                      >
                        {item.tier === 'needs_practice' ? (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        ) : item.tier === 'developing' ? (
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        )}
                        {statusLabel}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
                      <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-600">
                        <span>{t('progress.repeatsTimes', { count: item.recurrenceCount })}</span>
                        <span aria-hidden="true">·</span>
                        <span>{t('progress.streakScore', { streak: item.masteryStreak })}</span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div
                          className="flex items-center gap-1"
                          aria-label={t('progress.wordStrengthMeterAria', { score: item.strengthScore })}
                        >
                          {[1, 2, 3, 4, 5].map((seg) => (
                            <span
                              key={seg}
                              className={`w-3.5 h-2 rounded-xs ${
                                seg <= item.filledBars ? barFillClass : 'bg-slate-200'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-xs font-mono tabular-nums font-semibold text-slate-800 w-9 text-right">
                          {item.strengthScore}%
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {errorJournal.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500 liquid-glass-interactive">
            {t('progress.journalEmptyBox')}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden liquid-glass-interactive">
              {errorJournal.map((entry) => {
                const isSelected = selectedEntry?.key === entry.key;
                const latestExample = entry.examples[0];
                const latestSnippet = latestExample
                  ? resolveErrorExampleSentenceSnippet(latestExample, submissions)
                  : null;
                return (
                  <button
                    key={entry.key}
                    type="button"
                    onClick={() => setSelectedRuleKey(entry.key)}
                    className={`w-full text-left px-5 py-3.5 border-b border-slate-100 last:border-0 transition-colors cursor-pointer ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-semibold text-slate-900">
                        {entry.subRule}
                      </span>
                      <span className="text-xs font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap shrink-0">
                        {t('progress.repeatsCountLabel', { count: entry.occurrences })}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span>
                        {entry.category} · {t('progress.per1000Words', { rate: entry.normalizedPer1000Words })}
                      </span>
                      <span
                        className={
                          entry.mastered ? 'text-emerald-700 font-semibold' : 'text-slate-600'
                        }
                      >
                        {entry.mastered
                          ? t('progress.streakLocked')
                          : t('progress.streakProgressLabel', { streak: entry.masteryStreak })}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-500">
                      <span className="text-emerald-700">
                        {t('progress.correctedCount', { count: entry.wasCorrectedCount ?? 0 })}
                      </span>
                      <span>·</span>
                      <span className="text-amber-700">
                        {t('progress.recurredCount', { count: entry.recurredCount ?? Math.max(0, entry.occurrences - 1) })}
                      </span>
                    </div>
                    {latestExample && (
                      <div className="mt-2 pt-2 border-t border-slate-100">
                        {latestSnippet ? (
                          <p className="text-xs text-slate-700 leading-relaxed line-clamp-2">
                            <span className="text-slate-400 mr-1">«</span>
                            {renderHighlightedSnippet(latestSnippet, latestExample.originalPhrase)}
                            <span className="text-slate-400 ml-1">»</span>
                          </p>
                        ) : (
                          <p className="text-xs text-slate-600 truncate">
                            <span className="text-red-700 line-through">
                              {latestExample.originalPhrase}
                            </span>
                            <span className="mx-1.5 text-slate-400" aria-hidden="true">
                              →
                            </span>
                            <span className="text-emerald-800 font-medium">
                              {latestExample.correction}
                            </span>
                          </p>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4 liquid-glass-interactive">
              {selectedEntry && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <p className="text-xs text-slate-500">{selectedEntry.category}</p>
                      <h3 className="text-lg font-semibold text-slate-900">
                        {selectedEntry.subRule}
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="text-right text-xs font-mono tabular-nums text-slate-600">
                        <p>{t('progress.errorsPer1000', { rate: selectedEntry.normalizedPer1000Words })}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {t('progress.correctedCount', { count: selectedEntry.wasCorrectedCount ?? 0 })} ·{' '}
                          {t('progress.recurredCount', {
                            count: selectedEntry.recurredCount ?? Math.max(0, selectedEntry.occurrences - 1),
                          })}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAutoGenerateFromJournal(selectedEntry.subRule)}
                        disabled={isAutoGeneratingFlashcards}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                      >
                        {isAutoGeneratingFlashcards ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Layers className="w-3.5 h-3.5" />
                        )}
                        {t('progress.cardFromRuleBtn')}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {selectedEntry.examples.map((ex, i) => {
                      const sentenceSnippet = resolveErrorExampleSentenceSnippet(ex, submissions);
                      return (
                        <div
                          key={i}
                          className="p-4 rounded-lg border border-slate-200 bg-slate-50/60 text-xs space-y-2"
                        >
                          <p className="text-slate-500">
                            {ex.taskTitle} · {new Date(ex.createdAt).toLocaleDateString(intlLocale)}
                            {ex.resolved ? ` · ${t('progress.resolvedByUser')}` : ''}
                          </p>
                          {sentenceSnippet && (
                            <p className="text-[13px] text-slate-800 leading-relaxed">
                              <span className="text-[11px] font-medium text-slate-500 mr-1.5">
                                {t('progress.essayContextLabel')}
                              </span>
                              <span>«{renderHighlightedSnippet(sentenceSnippet, ex.originalPhrase)}»</span>
                            </p>
                          )}
                          <div
                            className={`flex flex-wrap items-baseline gap-x-2 gap-y-0.5 ${
                              sentenceSnippet ? 'pt-1.5 border-t border-slate-200/70' : ''
                            }`}
                          >
                            <span className="text-red-700 line-through">{ex.originalPhrase}</span>
                            <span className="text-slate-400" aria-hidden="true">
                              →
                            </span>
                            <span className="text-emerald-800 font-semibold">{ex.correction}</span>
                          </div>
                          <p className="text-slate-600 leading-relaxed">{ex.explanation}</p>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Personalized Exercises (Section 17) */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              {t('progress.exercisesTitle')}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {t('progress.exercisesSubtitle')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setExerciseEngine('internal')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  exerciseEngine === 'internal'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                <Cpu className="w-3.5 h-3.5" />
                {t('progress.engineInternalOffline')}
              </button>
              <button
                type="button"
                onClick={() => setExerciseEngine('external')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  exerciseEngine === 'external'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {t('progress.engineExternalAi')}
              </button>
            </div>
            <button
              type="button"
              onClick={handleGenerateExercises}
              disabled={isGeneratingEx || errorJournal.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              {isGeneratingEx ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {t('progress.generateExercisesBtn')}
            </button>
          </div>
        </div>

        {exError && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
            {exError}
          </p>
        )}

        {exercises.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500 liquid-glass-interactive">
            {t('progress.exercisesEmpty')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {exercises.map((ex) => {
              const chosen = selectedAnswers[ex.id];
              const isAnswered = ex.completed || chosen !== undefined;
              return (
                <div
                  key={ex.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 liquid-glass-interactive"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      {ex.category} · {ex.targetSubRule}
                    </span>
                    {ex.completed && (
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          ex.answeredCorrectly ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {ex.answeredCorrectly ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" /> {t('progress.correctBadge')}
                          </>
                        ) : (
                          t('progress.needsPracticeBadge')
                        )}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-medium text-slate-900">{ex.prompt}</p>
                  <p className="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3 font-medium">
                    {ex.sentenceWithBlankOrError}
                  </p>
                  <div className="space-y-1.5">
                    {ex.options.map((opt, idx) => {
                      const isCorrectOpt = idx === ex.correctIndex;
                      const isUserPick = chosen === idx;
                      let cls = 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800';
                      if (isAnswered) {
                        if (isCorrectOpt) {
                          cls = 'border-emerald-300 bg-emerald-50 text-emerald-900 font-medium';
                        } else if (isUserPick) {
                          cls = 'border-red-300 bg-red-50 text-red-900';
                        }
                      }
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={isAnswered}
                          onClick={() => handleAnswerExercise(ex.id, idx)}
                          className={`w-full text-left px-3 py-2 text-xs rounded-lg border transition-colors cursor-pointer ${cls}`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {isAnswered && (
                    <p className="text-xs text-slate-600 pt-1">{ex.explanation}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Vocabulary Flashcards */}
      <VocabularyFlashcards
        flashcards={flashcards}
        errorJournal={errorJournal}
        hasSourceErrors={hasSourceErrors}
        onFlashcardsUpdated={onFlashcardsUpdated}
        sectionRef={flashcardsSectionRef}
        engine={flashcardEngine}
        onEngineChange={setFlashcardEngine}
        externalBanner={flashcardBanner}
      />

      {/* Compare Two Submissions Side-by-Side */}
      {submissions.length >= 2 && (() => {
        const snapA = getSubmissionSnapshot(
          submissions.find((s) => s.id === compareSubAId) ?? submissions[1]
        );
        const snapB = getSubmissionSnapshot(
          submissions.find((s) => s.id === compareSubBId) ?? submissions[0]
        );
        if (!snapA || !snapB) return null;
        const bandDiff = Number((snapB.band - snapA.band).toFixed(1));
        return (
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 liquid-glass-interactive">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                  <Scale className="w-4 h-4 text-blue-700" />
                  {t('progress.compareKicker')}
                </div>
                <h2 className="text-lg font-semibold text-slate-900 mt-1">
                  {t('progress.compareTitle')}
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={snapA.sub.id}
                  onChange={(e) => setCompareSubAId(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  {submissions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {t('progress.workLabelA', {
                        title: s.mockTestTitle ?? s.task2?.taskTitle ?? s.task1?.taskTitle,
                        date: new Date(s.createdAt).toLocaleDateString(intlLocale),
                      })}
                    </option>
                  ))}
                </select>
                <select
                  value={snapB.sub.id}
                  onChange={(e) => setCompareSubBId(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  {submissions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {t('progress.workLabelB', {
                        title: s.mockTestTitle ?? s.task2?.taskTitle ?? s.task1?.taskTitle,
                        date: new Date(s.createdAt).toLocaleDateString(intlLocale),
                      })}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-slate-500">{t('progress.overallBandFlow')}</p>
                <p className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                  {snapA.band.toFixed(1)} → {snapB.band.toFixed(1)}{' '}
                  <span
                    className={
                      bandDiff > 0
                        ? 'text-emerald-700'
                        : bandDiff < 0
                        ? 'text-red-700'
                        : 'text-slate-500'
                    }
                  >
                    ({bandDiff >= 0 ? `+${bandDiff.toFixed(1)}` : bandDiff.toFixed(1)})
                  </span>
                </p>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-slate-500">{t('progress.wordCountFlow')}</p>
                <p className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                  {snapA.words} → {snapB.words}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-slate-500">{t('progress.confirmedErrorsFlow')}</p>
                <p className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                  {snapA.errors} → {snapB.errors}
                </p>
              </div>
            </div>

            {snapA.criteria.length > 0 && snapB.criteria.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                {snapB.criteria.map((cb, idx) => {
                  const ca = snapA.criteria[idx];
                  const delta = ca ? Number((cb.band - ca.band).toFixed(1)) : 0;
                  return (
                    <div
                      key={cb.name}
                      className="p-3.5 rounded-lg border border-slate-200 bg-white space-y-1"
                    >
                      <p className="font-medium text-slate-700 truncate">{cb.name}</p>
                      <p className="font-mono tabular-nums font-semibold text-slate-900">
                        {ca ? ca.band.toFixed(1) : '—'} → {cb.band.toFixed(1)}{' '}
                        <span
                          className={
                            delta > 0
                              ? 'text-emerald-700'
                              : delta < 0
                              ? 'text-red-700'
                              : 'text-slate-400'
                          }
                        >
                          ({delta >= 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)})
                        </span>
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })()}

      {/* History Table (Section 18) */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-slate-900">
          {t('progress.writingHistoryTitle', { count: submissions.length })}
        </h2>
        {submissions.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500 liquid-glass-interactive">
            {t('progress.writingHistoryEmpty')}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto liquid-glass-interactive">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th className="text-left py-3 px-4 font-semibold">{t('progress.colDate')}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t('progress.colWork')}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t('progress.colFormat')}</th>
                  <th className="text-right py-3 px-4 font-semibold">{t('progress.colWords')}</th>
                  <th className="text-right py-3 px-4 font-semibold">{t('progress.colRevisions')}</th>
                  <th className="text-right py-3 px-4 font-semibold">{t('progress.colBand')}</th>
                  <th className="text-right py-3 px-4 font-semibold">{t('progress.colReport')}</th>
                </tr>
              </thead>
              <tbody>
                {submissions.map((sub) => {
                  const t1Latest = sub.task1?.revisions[sub.task1.revisions.length - 1];
                  const t2Latest = sub.task2?.revisions[sub.task2.revisions.length - 1];
                  const totalWords =
                    (t1Latest?.wordCount ?? 0) + (t2Latest?.wordCount ?? 0);
                  const maxRevs = Math.max(
                    sub.task1?.revisions.length ?? 0,
                    sub.task2?.revisions.length ?? 0
                  );
                  const band =
                    sub.overallWritingBand ??
                    t2Latest?.evaluation.taskBand ??
                    t1Latest?.evaluation.taskBand;

                  return (
                    <tr
                      key={sub.id}
                      className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70"
                    >
                      <td className="py-3 px-4 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                        {new Date(sub.createdAt).toLocaleDateString(intlLocale)}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {sub.mockTestTitle ??
                          sub.task2?.taskTitle ??
                          sub.task1?.taskTitle}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {sub.format === 'academic' ? 'Academic' : 'General'} ·{' '}
                        {sub.overallWritingBand !== undefined ? 'Mock Test' : t('progress.singleType')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                        {totalWords}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                        v{maxRevs}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {band?.toFixed(1) ?? '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          {onToggleSubmissionBookmark && (
                            <button
                              type="button"
                              onClick={() =>
                                onToggleSubmissionBookmark(sub.id, !sub.bookmarked)
                              }
                              title={
                                sub.bookmarked
                                  ? t('progress.removeBookmark')
                                  : t('progress.saveBookmark')
                              }
                              aria-label={
                                sub.bookmarked
                                  ? t('progress.removeBookmark')
                                  : t('progress.saveBookmark')
                              }
                              className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                                sub.bookmarked
                                  ? 'bg-blue-50 border-blue-200 text-blue-700'
                                  : 'bg-white border-slate-200 text-slate-400 hover:text-slate-700'
                              }`}
                            >
                              {sub.bookmarked ? (
                                <BookmarkCheck className="w-3.5 h-3.5" />
                              ) : (
                                <Bookmark className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenSubmission(sub)}
                            className="text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap"
                          >
                            {t('progress.openArrow')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Speaking History Section */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-slate-900">
          {t('progress.speakingHistoryTitle', { count: speakingSessions.length })}
        </h2>
        {speakingSessions.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500 liquid-glass-interactive">
            {t('progress.speakingHistoryEmpty')}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto liquid-glass-interactive">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th className="text-left py-3 px-4 font-semibold">{t('progress.colDate')}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t('progress.colSession')}</th>
                  <th className="text-left py-3 px-4 font-semibold">{t('progress.colMode')}</th>
                  <th className="text-right py-3 px-4 font-semibold">{t('progress.colAnswers')}</th>
                  <th className="text-right py-3 px-4 font-semibold">{t('progress.colBandAi')}</th>
                  <th className="text-right py-3 px-4 font-semibold">{t('progress.colReport')}</th>
                </tr>
              </thead>
              <tbody>
                {speakingSessions.map((ses) => (
                  <tr
                    key={ses.id}
                    className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70"
                  >
                    <td className="py-3 px-4 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                      {new Date(ses.createdAt).toLocaleDateString(intlLocale)}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{ses.title}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {ses.isFullMock ? 'Full Mock' : `Part ${ses.part ?? 1}`} · {ses.mode}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                      {ses.turns.length}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {ses.evaluation.speakingBand.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {onOpenSpeakingSession && (
                        <button
                          type="button"
                          onClick={() => onOpenSpeakingSession(ses)}
                          className="text-xs font-semibold text-[var(--color-action-text)] hover:underline cursor-pointer whitespace-nowrap"
                        >
                          {t('progress.openArrow')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
