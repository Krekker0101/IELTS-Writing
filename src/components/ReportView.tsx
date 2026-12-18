import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Cpu,
  Crown,
  Edit3,
  Flag,
  Layers,
  Loader2,
  RefreshCw,
  Scale,
  Send,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AnalysisProgressEvent,
  AssessmentEngineMode,
  Submission,
  TaskNumber,
  TaskSubmissionPart,
  TextAnnotation,
  WritingTask,
} from '../types/ielts';
import { AnalysisProgressPanel } from './AnalysisProgressPanel';
import { CohesionMapPanel } from './CohesionMapPanel';
import { CriterionDescriptorTooltip } from './CriterionDescriptorTooltip';
import { ErrorDistributionMap } from './ErrorDistributionMap';
import { ExaminerComparisonPanel } from './ExaminerComparisonPanel';
import { ImprovedEssayPanel } from './ImprovedEssayPanel';
import { TimeDistributionPanel } from './TimeDistributionPanel';
import { useAIStatus } from '../contexts/AIStatusContext';
import { buildCriterionTooltipModel } from '../utils/ieltsBandDescriptors';
import { postSseStream } from '../utils/sseClient';
import { authorizedFetch } from '../utils/apiFetch';
import { useTranslation } from 'react-i18next';
import { getIntlLocale } from '../i18n';

interface ReportViewProps {
  submission: Submission;
  tasks: WritingTask[];
  preferredEngine?: AssessmentEngineMode;
  onBack: () => void;
  onSubmissionUpdated: (updated: Submission) => void;
  onRepeatTask: (task: WritingTask) => void;
  onPracticeSimilar: (task: WritingTask) => void;
  hasVipAccess?: boolean;
  onOpenPricing?: () => void;
}

type FilterBucket = 'all' | 'grammar' | 'vocabulary' | 'logic_data' | 'structure' | 'suggestions';
type ReportTab = 'annotated' | 'deep_analysis' | 'comparison' | 'versions';

function getBucket(ann: TextAnnotation): FilterBucket {
  if (ann.severity === 'suggestion') return 'suggestions';
  if (['Grammar', 'Spelling', 'Punctuation'].includes(ann.category)) return 'grammar';
  if (['Vocabulary', 'Collocations', 'Register and Style'].includes(ann.category)) {
    return 'vocabulary';
  }
  if (['Data Inaccuracy', 'Logic and Argumentation'].includes(ann.category)) {
    return 'logic_data';
  }
  return 'structure';
}

function getHighlightStyle(ann: TextAnnotation, isSelected: boolean, isRejected: boolean): string {
  const ring = isSelected ? 'ring-2 ring-slate-900 ring-offset-1' : '';
  if (isRejected) {
    return `bg-slate-100 text-slate-600 line-through decoration-slate-500 ${ring}`;
  }
  if (ann.severity === 'suggestion') {
    return `bg-teal-50 text-teal-950 underline decoration-2 decoration-dashed decoration-teal-700 underline-offset-4 ${ring}`;
  }
  if (['Grammar', 'Spelling', 'Punctuation'].includes(ann.category)) {
    return `bg-rose-50 text-rose-950 underline decoration-2 decoration-wavy decoration-rose-700 underline-offset-4 ${ring}`;
  }
  if (['Vocabulary', 'Collocations', 'Register and Style'].includes(ann.category)) {
    return `bg-amber-50 text-amber-950 underline decoration-2 decoration-dotted decoration-amber-700 underline-offset-4 ${ring}`;
  }
  if (['Data Inaccuracy', 'Logic and Argumentation'].includes(ann.category)) {
    return `bg-orange-50 text-orange-950 underline decoration-2 decoration-double decoration-orange-700 underline-offset-4 ${ring}`;
  }
  return `bg-blue-50 text-blue-950 underline decoration-2 decoration-solid decoration-blue-700 underline-offset-4 ${ring}`;
}

function getHighlightIcon(ann: TextAnnotation, isRejected: boolean): React.ReactNode {
  if (isRejected) {
    return <XCircle className="w-3 h-3 inline-block mr-0.5 align-text-bottom text-slate-600 shrink-0" aria-hidden="true" />;
  }
  if (ann.severity === 'suggestion') {
    return <Sparkles className="w-3 h-3 inline-block mr-0.5 align-text-bottom text-teal-800 shrink-0" aria-hidden="true" />;
  }
  if (['Grammar', 'Spelling', 'Punctuation'].includes(ann.category)) {
    return <AlertCircle className="w-3 h-3 inline-block mr-0.5 align-text-bottom text-rose-800 shrink-0" aria-hidden="true" />;
  }
  if (['Vocabulary', 'Collocations', 'Register and Style'].includes(ann.category)) {
    return <BookOpen className="w-3 h-3 inline-block mr-0.5 align-text-bottom text-amber-800 shrink-0" aria-hidden="true" />;
  }
  if (['Data Inaccuracy', 'Logic and Argumentation'].includes(ann.category)) {
    return <AlertTriangle className="w-3 h-3 inline-block mr-0.5 align-text-bottom text-orange-800 shrink-0" aria-hidden="true" />;
  }
  return <Layers className="w-3 h-3 inline-block mr-0.5 align-text-bottom text-blue-800 shrink-0" aria-hidden="true" />;
}

export const ReportView: React.FC<ReportViewProps> = ({
  submission,
  tasks,
  preferredEngine = 'internal',
  onBack,
  onSubmissionUpdated,
  onRepeatTask,
  onPracticeSimilar,
  hasVipAccess = true,
  onOpenPricing,
}) => {
  const { t, i18n } = useTranslation();
  const intlLocale = getIntlLocale(i18n.language);
  const isRuUi = !i18n.language.startsWith('en');
  const hasT1 = Boolean(submission.task1);
  const hasT2 = Boolean(submission.task2);

  const [activePartNum, setActivePartNum] = useState<TaskNumber>(hasT1 ? 1 : 2);
  const activePart: TaskSubmissionPart | undefined =
    activePartNum === 1 ? submission.task1 : submission.task2;

  const [selectedRevIdxByTask, setSelectedRevIdxByTask] = useState<{ 1: number; 2: number }>({
    1: submission.task1 ? submission.task1.revisions.length - 1 : 0,
    2: submission.task2 ? submission.task2.revisions.length - 1 : 0,
  });

  const revIdx = Math.min(
    selectedRevIdxByTask[activePartNum],
    Math.max(0, (activePart?.revisions.length ?? 1) - 1)
  );
  const activeRevision = activePart?.revisions[revIdx];

  const [reportTab, setReportTab] = useState<ReportTab>('annotated');
  const [filterBucket, setFilterBucket] = useState<FilterBucket>('all');
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);
  const [practiceChoices, setPracticeChoices] = useState<Record<string, number>>({});
  const annotatedSectionRef = useRef<HTMLElement | null>(null);

  // Interactive annotation editing state
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [manualCorrectionText, setManualCorrectionText] = useState('');
  const [resolvingAnnId, setResolvingAnnId] = useState<string | null>(null);

  // Improve My Writing / Revision Editor state
  const [isRevising, setIsRevising] = useState(false);
  const [revisedDraft, setRevisedDraft] = useState('');
  const initialRevEngine = submission.engineMode ?? preferredEngine ?? 'internal';
  const [revisionEngineMode, setRevisionEngineMode] = useState<AssessmentEngineMode>(
    !hasVipAccess && initialRevEngine === 'compare' ? 'internal' : initialRevEngine
  );
  const { beginProcessing, updateProcessing, endProcessing } = useAIStatus();
  const [isSubmittingRevision, setIsSubmittingRevision] = useState(false);
  const [revisionProgress, setRevisionProgress] = useState<AnalysisProgressEvent | null>(null);
  const [revisionError, setRevisionError] = useState<string | null>(null);

  // Complaint modal state
  const [complaintTarget, setComplaintTarget] = useState<TextAnnotation | null>(null);
  const [complaintReason, setComplaintReason] = useState('');
  const [complaintSentIds, setComplaintSentIds] = useState<Record<string, boolean>>({});
  const [isTogglingBookmark, setIsTogglingBookmark] = useState(false);

  // Contextual grammar AI enrichment state
  const [isEnrichingContext, setIsEnrichingContext] = useState(false);
  const [contextEnrichError, setContextEnrichError] = useState<string | null>(null);

  const handleToggleBookmark = async () => {
    setIsTogglingBookmark(true);
    try {
      const res = await authorizedFetch(`/api/submissions/${submission.id}/bookmark`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookmarked: !submission.bookmarked }),
      });
      if (res.ok) {
        const data = await res.json();
        onSubmissionUpdated(data.submission as Submission);
      }
    } finally {
      setIsTogglingBookmark(false);
    }
  };

  const visibleAnnotations = useMemo(() => {
    const list = activeRevision?.evaluation.annotations ?? [];
    if (filterBucket === 'all') return list;
    return list.filter((a) => getBucket(a) === filterBucket);
  }, [activeRevision, filterBucket]);

  const selectedAnnotation = useMemo(() => {
    if (!activeRevision) return null;
    return (
      visibleAnnotations.find((a) => a.id === selectedAnnId) ??
      visibleAnnotations[0] ??
      null
    );
  }, [visibleAnnotations, selectedAnnId, activeRevision]);

  const activeTaskObj = useMemo(
    () => (activePart ? tasks.find((t) => t.id === activePart.taskId) : undefined),
    [activePart, tasks]
  );

  const resolvedMap = activeRevision?.resolvedAnnotations ?? {};
  const acceptedCount = useMemo(
    () =>
      Object.values(resolvedMap).filter(
        (r) => r.status === 'accepted' || r.status === 'edited'
      ).length,
    [resolvedMap]
  );

  const openRevisionEditor = (applyAcceptedEdits = false) => {
    if (!activeRevision) return;
    let nextText = activeRevision.essayText;

    if (applyAcceptedEdits) {
      const edits = activeRevision.evaluation.annotations
        .map((ann) => {
          const res = resolvedMap[ann.id];
          if (!res || res.status === 'rejected') return null;
          const replacement =
            res.status === 'edited' && res.customText ? res.customText : ann.correction;
          if (!replacement) return null;
          return { start: ann.startIndex, end: ann.endIndex, replacement };
        })
        .filter((e): e is { start: number; end: number; replacement: string } => Boolean(e))
        .sort((a, b) => b.start - a.start);

      let prevStart = Infinity;
      for (const e of edits) {
        if (e.end <= prevStart && e.start >= 0 && e.end <= nextText.length) {
          nextText = nextText.slice(0, e.start) + e.replacement + nextText.slice(e.end);
          prevStart = e.start;
        }
      }
    }

    setRevisedDraft(nextText);
    setRevisionError(null);
    setReportTab('annotated');
    setIsRevising(true);
  };

  const handleResolveAnnotation = async (
    annId: string,
    status: 'accepted' | 'rejected' | 'edited',
    customText?: string
  ) => {
    if (!activePart) return;
    setResolvingAnnId(annId);
    try {
      const res = await authorizedFetch(`/api/submissions/${submission.id}/annotations/${annId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskNumber: activePart.taskNumber,
          status,
          customText,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        onSubmissionUpdated(data.submission as Submission);
        setEditingAnnId(null);
        setManualCorrectionText('');
      }
    } finally {
      setResolvingAnnId(null);
    }
  };

  const handleSubmitRevision = async () => {
    if (!activePart || !revisedDraft.trim()) return;
    setIsSubmittingRevision(true);
    beginProcessing(t('report.prepareRevisionTitle'), 2);
    setRevisionProgress({
      percent: 2,
      stageKey: 'connect',
      stage: t('report.prepareRevisionStage'),
      detail: t('report.prepareRevisionDetail'),
      charsReceived: 0,
      annotationsDetected: 0,
      elapsedSec: 0,
      estimatedRemainingSec: null,
    });
    setRevisionError(null);
    try {
      const data = await postSseStream<{ submission: Submission }>(
        `/api/submissions/${submission.id}/revise-stream`,
        {
          taskNumber: activePart.taskNumber,
          revisedText: revisedDraft,
          engineMode: revisionEngineMode,
        },
        (evt) => {
          setRevisionProgress(evt);
          updateProcessing(evt.percent, evt.stage);
        }
      );
      const updated = data.submission;
      onSubmissionUpdated(updated);
      const nextPart = activePart.taskNumber === 1 ? updated.task1 : updated.task2;
      setSelectedRevIdxByTask((prev) => ({
        ...prev,
        [activePart.taskNumber]: (nextPart?.revisions.length ?? 1) - 1,
      }));
      setIsRevising(false);
      setSelectedAnnId(null);
    } catch (err) {
      setRevisionError(
        err instanceof Error ? err.message : t('report.revisionErrorFallback')
      );
    } finally {
      setIsSubmittingRevision(false);
      setRevisionProgress(null);
      endProcessing();
    }
  };

  const handleSendComplaint = async () => {
    if (!complaintTarget || !complaintReason.trim() || !activePart) return;
    try {
      const res = await authorizedFetch('/api/complaints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissionId: submission.id,
          taskNumber: activePart.taskNumber,
          annotationId: complaintTarget.id,
          originalPhrase: complaintTarget.originalPhrase,
          correction: complaintTarget.correction,
          category: complaintTarget.category,
          reason: complaintReason,
        }),
      });
      if (res.ok) {
        setComplaintSentIds((prev) => ({ ...prev, [complaintTarget.id]: true }));
        setComplaintTarget(null);
        setComplaintReason('');
      }
    } catch {
      // ignore
    }
  };

  const handleEnrichContextualGrammar = async () => {
    if (!hasVipAccess) {
      onOpenPricing?.();
      return;
    }
    if (!activePart || !activeRevision || isEnrichingContext) return;
    setIsEnrichingContext(true);
    setContextEnrichError(null);
    beginProcessing(t('report.contextEnrichTitle'), 1);
    try {
      const res = await authorizedFetch(`/api/submissions/${submission.id}/contextual-grammar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskNumber: activePart.taskNumber,
          revisionVersion: activeRevision.version,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 403 && data?.code === 'VIP_REQUIRED') {
          onOpenPricing?.();
          return;
        }
        throw new Error(data.error || t('report.contextEnrichErrorFallback'));
      }
      onSubmissionUpdated(data.submission as Submission);
    } catch (err) {
      setContextEnrichError(
        err instanceof Error ? err.message : t('report.contextEnrichApiErr')
      );
    } finally {
      setIsEnrichingContext(false);
      endProcessing();
    }
  };

  if (!activePart || !activeRevision) {
    return null;
  }

  const evalData = activeRevision.evaluation;
  const engineUsedLabel =
    evalData.engineUsed === 'internal'
      ? 'Internal IELTS Examiner'
      : 'External AI Examiner';

  // Render inline text segments with exact annotation anchors
  const renderAnnotatedText = () => {
    const text = activeRevision.essayText;
    const sorted = [...visibleAnnotations].sort((a, b) => a.startIndex - b.startIndex);
    const segments: React.ReactNode[] = [];
    let cursor = 0;

    for (const ann of sorted) {
      if (ann.startIndex < cursor || ann.endIndex > text.length) continue;
      if (ann.startIndex > cursor) {
        segments.push(
          <span key={`plain-${cursor}`}>{text.slice(cursor, ann.startIndex)}</span>
        );
      }
      const isSelected = selectedAnnotation?.id === ann.id;
      const isRejected = resolvedMap[ann.id]?.status === 'rejected';
      segments.push(
        <button
          key={ann.id}
          type="button"
          onClick={() => setSelectedAnnId(ann.id)}
          className={`inline text-left px-0.5 rounded-sm transition-colors cursor-pointer ${getHighlightStyle(
            ann,
            isSelected,
            isRejected
          )}`}
          title={`${ann.category}: ${ann.correction}`}
        >
          {getHighlightIcon(ann, isRejected)}
          {text.slice(ann.startIndex, ann.endIndex)}
        </button>
      );
      cursor = ann.endIndex;
    }

    if (cursor < text.length) {
      segments.push(<span key={`tail-${cursor}`}>{text.slice(cursor)}</span>);
    }

    return segments;
  };

  const selectedResolution = selectedAnnotation
    ? resolvedMap[selectedAnnotation.id]
    : undefined;

  return (
    <div className="max-w-[1320px] mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-6 sm:space-y-8">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {t('report.backBtn')}
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isTogglingBookmark}
            onClick={handleToggleBookmark}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer whitespace-nowrap transition-colors ${
              submission.bookmarked
                ? 'bg-blue-50 border-blue-200 text-blue-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {submission.bookmarked ? (
              <BookmarkCheck className="w-3.5 h-3.5 text-blue-700" />
            ) : (
              <Bookmark className="w-3.5 h-3.5" />
            )}
            {submission.bookmarked ? t('report.inBookmarks') : t('report.saveEssayBtn')}
          </button>

          {!activeRevision.comparisonReport && (
            <button
              type="button"
              onClick={() => {
                setIsRevising(false);
                setReportTab('comparison');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Scale className="w-3.5 h-3.5 text-blue-700" />
              {t('report.compareSecondEngineBtn')}
            </button>
          )}

          {activeTaskObj && (
            <>
              <button
                type="button"
                onClick={() => onRepeatTask(activeTaskObj)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {t('report.repeatTaskBtn')}
              </button>
              <button
                type="button"
                onClick={() => onPracticeSimilar(activeTaskObj)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                {t('report.chooseSimilarBtn')}
              </button>
            </>
          )}
          {!isRevising && (
            <button
              type="button"
              onClick={() => openRevisionEditor(false)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer whitespace-nowrap"
            >
              <Edit3 className="w-3.5 h-3.5" />
              {t('report.improveWritingBtn')}
            </button>
          )}
        </div>
      </div>

      {/* Band Score Overview Banner */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <p className="text-xs text-slate-500">
              {submission.format === 'academic' ? 'IELTS Academic' : 'General Training'} ·{' '}
              {engineUsedLabel}
              {evalData.modelVersion ? ` (${evalData.modelVersion})` : ''} ·{' '}
              {new Date(submission.createdAt).toLocaleString(intlLocale, {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </p>
            <h1 className="text-2xl font-semibold text-slate-900 mt-1">
              {submission.mockTestTitle ?? activePart.taskTitle}
            </h1>
            <p className="text-sm text-slate-600 mt-2 max-w-2xl leading-relaxed">
              {evalData.summary}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 shrink-0">
            {submission.overallWritingBand !== undefined ? (
              <div className="px-5 py-3.5 rounded-xl bg-slate-900 text-white">
                <p className="text-[11px] text-slate-300">{t('report.overallEstimateLabel')}</p>
                <p className="text-3xl font-semibold font-mono tabular-nums mt-0.5">
                  {submission.overallWritingBand.toFixed(1)}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {t('report.overallFormula')}
                </p>
              </div>
            ) : (
              <div className="px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 max-w-[230px]">
                <p className="text-xs font-medium text-slate-700">{t('report.singleTaskTitle')}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {t('report.singleTaskHint')}
                </p>
              </div>
            )}

            <div className="px-5 py-3.5 rounded-xl border border-slate-200 bg-slate-50">
              <p className="text-[11px] text-slate-500">
                {t('report.taskVersionBand', {
                  num: activePart.taskNumber,
                  version: activeRevision.version,
                })}
              </p>
              <div className="flex items-baseline gap-2.5 mt-0.5">
                <p className="text-3xl font-semibold font-mono tabular-nums text-slate-900">
                  {evalData.taskBand.toFixed(1)}
                </p>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  ({(evalData.bandLow ?? Math.max(0, evalData.taskBand - 0.5)).toFixed(1)}–
                  {(evalData.bandHigh ?? Math.min(9, evalData.taskBand + 0.5)).toFixed(1)})
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                {t('report.wordsCountLong', { count: activeRevision.wordCount })}
                {(evalData.model_used || evalData.modelVersion) ? ` · ${evalData.model_used ?? evalData.modelVersion}` : ''}
              </p>
              <p className="text-[10px] text-slate-400 mt-1">
                {t('report.aiEstimateDisclaimer')}
              </p>
            </div>
          </div>
        </div>

        {/* Mock Test Task 1 / Task 2 Switcher & Revision Version Tabs */}
        <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {hasT1 && hasT2 && (
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setActivePartNum(1);
                    setIsRevising(false);
                    setSelectedAnnId(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    activePartNum === 1 ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {t('report.task1TabBand', {
                    band: submission.task1!.revisions[
                      submission.task1!.revisions.length - 1
                    ].evaluation.taskBand.toFixed(1),
                  })}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePartNum(2);
                    setIsRevising(false);
                    setSelectedAnnId(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    activePartNum === 2 ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {t('report.task2TabBand', {
                    band: submission.task2!.revisions[
                      submission.task2!.revisions.length - 1
                    ].evaluation.taskBand.toFixed(1),
                  })}
                </button>
              </div>
            )}

            {activePart.revisions.length > 1 && (
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {activePart.revisions.map((rev, idx) => (
                  <button
                    key={rev.version}
                    type="button"
                    onClick={() => {
                      setSelectedRevIdxByTask((prev) => ({
                        ...prev,
                        [activePartNum]: idx,
                      }));
                      setSelectedAnnId(null);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                      revIdx === idx ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {rev.version === 1
                      ? t('report.version1Orig')
                      : t('report.revisionNumLabel', { num: rev.version })}{' '}
                    · {rev.evaluation.taskBand.toFixed(1)}
                  </button>
                ))}
              </div>
            )}
          </div>

          <p className="text-[11px] text-slate-500">
            {t('report.footerDisclaimer')}
          </p>
        </div>

        {/* Report Section Tabs */}
        {!isRevising && (
          <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'annotated', label: t('report.tabAnnotated') },
                  { id: 'deep_analysis', label: t('report.tabDeepAnalysis') },
                  {
                    id: 'comparison',
                    label: activeRevision.comparisonReport
                      ? t('report.tabComparisonDone')
                      : t('report.tabComparisonRun'),
                  },
                  { id: 'versions', label: t('report.tabVersions') },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setReportTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap transition-colors ${
                    reportTab === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {evalData.engineMeta && (
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {t('report.processingMeta', {
                  ms: evalData.engineMeta.processingMs,
                  count: evalData.engineMeta.highConfidenceCount,
                })}
              </span>
            )}
          </div>
        )}
      </section>

      {/* Chart Readability or Fallback Warning */}
      {evalData.chartDataUncertain && evalData.chartUncertaintyNote && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">{t('report.analyzerNoteTitle')}</p>
            <p className="text-xs text-amber-800 mt-1">{evalData.chartUncertaintyNote}</p>
          </div>
        </div>
      )}

      {/* Generic Filler / Template Penalty Notice */}
      {evalData.fillerAnalysis &&
        (evalData.fillerAnalysis.severity === 'moderate' ||
          evalData.fillerAnalysis.severity === 'high') && (
          <div className="flex items-start gap-3 p-4 rounded-xl bg-orange-50 border border-orange-200 text-sm text-orange-950">
            <AlertTriangle className="w-5 h-5 text-orange-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">
                {t('report.fillerPenaltyBanner', {
                  substantive: evalData.fillerAnalysis.substantiveWordCount,
                  total: activeRevision.wordCount,
                })}
              </p>
              <p className="text-xs text-orange-900 leading-relaxed">
                {evalData.fillerAnalysis.penaltySummary}
              </p>
              {evalData.fillerAnalysis.detectedFillers.length > 0 && (
                <p className="text-[11px] text-orange-800">
                  {t('report.flaggedPhrasesLabel')}
                  {evalData.fillerAnalysis.detectedFillers
                    .slice(0, 5)
                    .map((p) => `«${p}»`)
                    .join(', ')}
                </p>
              )}
            </div>
          </div>
        )}

      {/* Revision Diff Summary */}
      {evalData.revisionDiff && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                {t('report.revisionDiffTitle')}
              </h2>
              <p className="text-sm text-slate-600 mt-1">{evalData.revisionDiff.summary}</p>
            </div>
            <div className="px-4 py-2 rounded-lg bg-slate-50 border border-slate-200 font-mono tabular-nums text-sm font-semibold text-slate-900">
              {t('report.bandDeltaLabel', {
                delta:
                  evalData.revisionDiff.bandDelta >= 0
                    ? `+${evalData.revisionDiff.bandDelta.toFixed(1)}`
                    : evalData.revisionDiff.bandDelta.toFixed(1),
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-lg bg-emerald-50/60 border border-emerald-200">
              <p className="font-semibold text-emerald-900 mb-2">
                {t('report.fixedErrorsTitle', { count: evalData.revisionDiff.fixedErrors.length })}
              </p>
              {evalData.revisionDiff.fixedErrors.length > 0 ? (
                <ul className="space-y-1 text-emerald-800 list-disc pl-4">
                  {evalData.revisionDiff.fixedErrors.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-emerald-800/80">{t('report.noFixedErrors')}</p>
              )}
            </div>

            <div className="p-4 rounded-lg bg-amber-50/60 border border-amber-200">
              <p className="font-semibold text-amber-900 mb-2">
                {t('report.remainingErrorsTitle', {
                  count: evalData.revisionDiff.remainingErrors.length,
                })}
              </p>
              {evalData.revisionDiff.remainingErrors.length > 0 ? (
                <ul className="space-y-1 text-amber-900 list-disc pl-4">
                  {evalData.revisionDiff.remainingErrors.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-amber-800">{t('report.allPrevFixed')}</p>
              )}
            </div>

            <div className="p-4 rounded-lg bg-red-50/60 border border-red-200">
              <p className="font-semibold text-red-900 mb-2">
                {t('report.newErrorsTitle', { count: evalData.revisionDiff.newErrors.length })}
              </p>
              {evalData.revisionDiff.newErrors.length > 0 ? (
                <ul className="space-y-1 text-red-800 list-disc pl-4">
                  {evalData.revisionDiff.newErrors.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-red-800/80">{t('report.noNewErrors')}</p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Main Content */}
      {isRevising ? (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {t('report.reviseSectionTitle')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t('report.reviseSectionDesc')}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-600">
                {t('report.wordsCountLong', {
                  count: revisedDraft.trim() ? revisedDraft.trim().split(/\s+/).length : 0,
                })}
              </span>
            </div>

            {revisionError && (
              <div className="mx-6 mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{revisionError}</span>
              </div>
            )}

            {isSubmittingRevision && (
              <AnalysisProgressPanel progress={revisionProgress} isRevision />
            )}

            <textarea
              value={revisedDraft}
              onChange={(e) => setRevisedDraft(e.target.value)}
              rows={16}
              spellCheck={false}
              disabled={isSubmittingRevision}
              className="w-full p-6 text-[15px] leading-[1.75] text-slate-900 focus:outline-none resize-y"
            />

            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                {(
                  [
                    { id: 'internal', label: 'Internal', icon: Cpu },
                    { id: 'external', label: 'External AI', icon: Sparkles },
                    { id: 'compare', label: 'Compare Both', icon: Scale },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = revisionEngineMode === opt.id;
                  const locked = opt.id === 'compare' && !hasVipAccess;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isSubmittingRevision}
                      onClick={() => {
                        if (locked) {
                          onOpenPricing?.();
                          return;
                        }
                        setRevisionEngineMode(opt.id);
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                        active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      {opt.label}
                      {locked && <Crown className="w-3 h-3 text-amber-700" />}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsRevising(false)}
                  disabled={isSubmittingRevision}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  {t('report.cancelBtn')}
                </button>
                <button
                  type="button"
                  onClick={handleSubmitRevision}
                  disabled={isSubmittingRevision}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {isSubmittingRevision ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span className="font-mono tabular-nums">
                        {t('report.checkingPct', { pct: revisionProgress?.percent ?? 0 })}
                      </span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      {t('report.checkRevisionBtn')}
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3 max-h-[620px] overflow-y-auto">
            <h3 className="text-sm font-semibold text-slate-900">
              {t('report.currentIssuesTitle', { count: evalData.annotations.length })}
            </h3>
            {evalData.annotations.map((ann) => (
              <div
                key={ann.id}
                className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">
                    {ann.category} · {ann.subRule}
                  </span>
                  <span className="text-slate-500">
                    {ann.severity === 'error'
                      ? t('report.severityError')
                      : t('report.severitySuggestion')}
                  </span>
                </div>
                <p className="text-red-700 line-through">{ann.originalPhrase}</p>
                <p className="text-emerald-800 font-medium">→ {ann.correction}</p>
                <p className="text-slate-600">{ann.explanation}</p>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <>
          {reportTab === 'annotated' && (
            <>
              {(evalData.contextualGrammarSummary || evalData.annotations.length > 0) && (
                <section className="bg-slate-50 border border-slate-200 rounded-xl px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {t('report.contextCheckTitle')}
                      </span>
                      {evalData.contextualGrammarSummary?.aiContextEnhanced ? (
                        <span className="text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                          {t('report.aiContextActive')}
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                          {t('report.ruleContextBasic')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {evalData.contextualGrammarSummary?.overallContextNote ||
                        t('report.defaultContextNote')}
                    </p>
                    {evalData.contextualGrammarSummary?.dominantRulePatterns &&
                      evalData.contextualGrammarSummary.dominantRulePatterns.length > 0 && (
                        <p className="text-[11px] text-slate-500">
                          {t('report.keyRulePatterns')}
                          {evalData.contextualGrammarSummary.dominantRulePatterns.join(' · ')}
                        </p>
                      )}
                    {contextEnrichError && (
                      <p className="text-xs text-red-700 font-medium">{contextEnrichError}</p>
                    )}
                  </div>

                  {!evalData.contextualGrammarSummary?.aiContextEnhanced && (
                    <button
                      type="button"
                      disabled={isEnrichingContext}
                      onClick={handleEnrichContextualGrammar}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {isEnrichingContext ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          {t('report.analyzingContext')}
                        </>
                      ) : !hasVipAccess ? (
                        <>
                          <Crown className="w-3.5 h-3.5 text-amber-300" />
                          {t('report.vipContextBtn')}
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          {t('report.deepenContextBtn')}
                        </>
                      )}
                    </button>
                  )}
                </section>
              )}

              <section
                ref={annotatedSectionRef}
                className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
              >
                {/* Left: Interactive Highlighted Text */}
                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-100">
                    <div>
                      <h2 className="text-lg font-semibold text-slate-900">
                        {t('report.inlineHighlightTitle')}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {t('report.interactiveTextHint')}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
                      {(
                        [
                          { id: 'all', label: t('report.bucketAll', { count: evalData.annotations.length }) },
                          { id: 'grammar', label: t('report.bucketGrammar') },
                          { id: 'vocabulary', label: t('report.bucketVocabulary') },
                          { id: 'logic_data', label: t('report.bucketLogicData') },
                          { id: 'structure', label: t('report.bucketTask') },
                          { id: 'suggestions', label: t('report.bucketSuggestions') },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setFilterBucket(tab.id);
                            setSelectedAnnId(null);
                          }}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                            filterBucket === tab.id
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="text-[15px] leading-[1.9] text-slate-900 whitespace-pre-wrap">
                    {renderAnnotatedText()}
                  </div>

                  <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-700">
                    <div className="flex flex-wrap gap-4">
                      <span className="inline-flex items-center gap-1.5 underline decoration-2 decoration-wavy decoration-rose-700 underline-offset-4 text-rose-950 font-medium">
                        <AlertCircle className="w-3.5 h-3.5 text-rose-800 shrink-0" aria-hidden="true" />
                        {t('report.legendGrammar')}
                      </span>
                      <span className="inline-flex items-center gap-1.5 underline decoration-2 decoration-dotted decoration-amber-700 underline-offset-4 text-amber-950 font-medium">
                        <BookOpen className="w-3.5 h-3.5 text-amber-800 shrink-0" aria-hidden="true" />
                        {t('report.legendVocabulary')}
                      </span>
                      <span className="inline-flex items-center gap-1.5 underline decoration-2 decoration-double decoration-orange-700 underline-offset-4 text-orange-950 font-medium">
                        <AlertTriangle className="w-3.5 h-3.5 text-orange-800 shrink-0" aria-hidden="true" />
                        {t('report.legendLogicData')}
                      </span>
                      <span className="inline-flex items-center gap-1.5 underline decoration-2 decoration-solid decoration-blue-700 underline-offset-4 text-blue-950 font-medium">
                        <Layers className="w-3.5 h-3.5 text-blue-800 shrink-0" aria-hidden="true" />
                        {t('report.legendStructure')}
                      </span>
                      <span className="inline-flex items-center gap-1.5 underline decoration-2 decoration-dashed decoration-teal-700 underline-offset-4 text-teal-950 font-medium">
                        <Sparkles className="w-3.5 h-3.5 text-teal-800 shrink-0" aria-hidden="true" />
                        {t('report.legendSuggestion')}
                      </span>
                    </div>

                    {acceptedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => openRevisionEditor(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {t('report.openAcceptedInEditor', { count: acceptedCount })}
                      </button>
                    )}
                  </div>
                </div>

                {/* Right: Enhanced Diagnostic Card */}
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 sticky top-20">
                  {selectedAnnotation ? (
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                        <div>
                          <p className="text-xs text-slate-500">
                            {selectedAnnotation.severity === 'error'
                              ? t('report.confirmedError')
                              : t('report.recommendationLabel')}{' '}
                            · {t('report.confidenceLabel', { value: selectedAnnotation.confidence })}
                            {selectedAnnotation.findingSource
                              ? ` · ${t('report.sourceLabel', { source: selectedAnnotation.findingSource })}`
                              : ''}
                          </p>
                          <h3 className="text-base font-semibold text-slate-900 mt-1">
                            {selectedAnnotation.category} — {selectedAnnotation.subRule}
                          </h3>
                        </div>

                        {!complaintSentIds[selectedAnnotation.id] ? (
                          <button
                            type="button"
                            onClick={() => setComplaintTarget(selectedAnnotation)}
                            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-700 cursor-pointer shrink-0"
                            title={t('report.reportInaccuracyTitle')}
                          >
                            <Flag className="w-3.5 h-3.5" />
                            {t('report.inaccuracyQuestion')}
                          </button>
                        ) : (
                          <span className="text-xs text-emerald-700 font-medium">
                            {t('report.sentLabel')}
                          </span>
                        )}
                      </div>

                      {/* Original & Correction */}
                      <div className="grid grid-cols-1 gap-3">
                        <div className="p-3 rounded-lg bg-red-50/70 border border-red-200">
                          <p className="text-[11px] font-semibold text-red-800">
                            {t('report.originalFragmentLabel')}
                          </p>
                          <p className="text-sm text-red-950 mt-1 font-medium">
                            {selectedAnnotation.originalPhrase}
                          </p>
                        </div>
                        <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200">
                          <p className="text-[11px] font-semibold text-emerald-800">
                            {t('report.minimalCorrectionLabel')}
                          </p>
                          <p className="text-sm text-emerald-950 mt-1 font-semibold">
                            {selectedResolution?.status === 'edited' && selectedResolution.customText
                              ? selectedResolution.customText
                              : selectedAnnotation.correction}
                          </p>
                        </div>
                      </div>

                      {/* Accept / Reject / Edit manually */}
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-700">
                            {t('report.actionWithFix')}
                          </span>
                          {selectedResolution && (
                            <span className="text-slate-600 font-medium">
                              {t('report.statusLabel')}{' '}
                              {selectedResolution.status === 'accepted'
                                ? t('report.statusAccepted')
                                : selectedResolution.status === 'rejected'
                                ? t('report.statusRejected')
                                : t('report.statusEdited')}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={resolvingAnnId === selectedAnnotation.id}
                            onClick={() =>
                              handleResolveAnnotation(selectedAnnotation.id, 'accepted')
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border cursor-pointer whitespace-nowrap ${
                              selectedResolution?.status === 'accepted'
                                ? 'bg-emerald-700 text-white border-emerald-700'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            {t('report.acceptBtn')}
                          </button>

                          <button
                            type="button"
                            disabled={resolvingAnnId === selectedAnnotation.id}
                            onClick={() =>
                              handleResolveAnnotation(selectedAnnotation.id, 'rejected')
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border cursor-pointer whitespace-nowrap ${
                              selectedResolution?.status === 'rejected'
                                ? 'bg-slate-800 text-white border-slate-800'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            <X className="w-3.5 h-3.5" />
                            {t('report.rejectBtn')}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setEditingAnnId(selectedAnnotation.id);
                              setManualCorrectionText(
                                selectedResolution?.customText ?? selectedAnnotation.correction
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border bg-white text-slate-700 border-slate-200 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            {t('report.customBtn')}
                          </button>
                        </div>

                        {editingAnnId === selectedAnnotation.id && (
                          <div className="flex gap-2 pt-1">
                            <input
                              type="text"
                              value={manualCorrectionText}
                              onChange={(e) => setManualCorrectionText(e.target.value)}
                              className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                              placeholder={t('report.customPlaceholder')}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleResolveAnnotation(
                                  selectedAnnotation.id,
                                  'edited',
                                  manualCorrectionText
                                )
                              }
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer whitespace-nowrap"
                            >
                              {t('report.saveBtn')}
                            </button>
                          </div>
                        )}
                      </div>

                      {selectedAnnotation.whyIncorrect && (
                        <div>
                          <p className="text-xs font-semibold text-slate-900">
                            {t('report.whyIncorrectTitle')}
                          </p>
                          <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                            {selectedAnnotation.whyIncorrect}
                          </p>
                        </div>
                      )}

                      {selectedAnnotation.grammarContext && (
                        <div className="p-3 rounded-lg bg-blue-50/60 border border-blue-200/80">
                          <p className="text-[11px] font-semibold text-blue-900">
                            {t('report.sentenceContextTitle')}
                          </p>
                          <p className="text-xs text-blue-950 mt-1 leading-relaxed">
                            {selectedAnnotation.grammarContext}
                          </p>
                        </div>
                      )}

                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          {t('report.ruleExplanationTitle')}
                        </p>
                        <p className="text-sm text-slate-700 mt-1 leading-relaxed">
                          {selectedAnnotation.explanation}
                        </p>
                      </div>

                      {selectedAnnotation.correctedInSentence && (
                        <div className="p-3 rounded-lg bg-emerald-50/50 border border-emerald-200/80">
                          <p className="text-[11px] font-semibold text-emerald-900">
                            {t('report.correctedInSentenceTitle')}
                          </p>
                          <p className="text-xs text-emerald-950 mt-1 leading-relaxed">
                            {selectedAnnotation.correctedInSentence}
                          </p>
                        </div>
                      )}

                      {selectedAnnotation.alternatives && selectedAnnotation.alternatives.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold text-slate-900">
                            {t('report.alternativesTitle')}
                          </p>
                          <ul className="mt-1 space-y-1 text-xs text-slate-700 list-disc pl-4">
                            {selectedAnnotation.alternatives.map((alt, i) => (
                              <li key={i}>{alt}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-slate-900">
                          {t('report.ieltsRuleImpactTitle')}
                        </p>
                        {selectedAnnotation.ieltsRuleReference && (
                          <p className="text-xs font-medium text-slate-800 bg-slate-100 rounded-md px-2.5 py-1.5 leading-relaxed">
                            {selectedAnnotation.ieltsRuleReference}
                          </p>
                        )}
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {selectedAnnotation.ieltsImpact}
                        </p>
                      </div>

                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          {t('report.retentionTipTitle')}
                        </p>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                          {selectedAnnotation.improvementTip}
                        </p>
                        {selectedAnnotation.learningTopic && (
                          <p className="text-[11px] text-blue-700 mt-1 font-medium">
                            {t('report.reviewTopicLabel', {
                              topic: selectedAnnotation.learningTopic,
                            })}
                          </p>
                        )}
                      </div>

                      {selectedAnnotation.practice && (
                        <div className="pt-3 border-t border-slate-100">
                          <p className="text-xs font-semibold text-slate-900 mb-1.5">
                            {t('report.quickRuleCheckTitle')}
                          </p>
                          <p className="text-xs text-slate-700 mb-2.5">
                            {selectedAnnotation.practice.question}
                          </p>
                          <div className="space-y-1.5">
                            {selectedAnnotation.practice.options.map((opt, idx) => {
                              const chosen = practiceChoices[selectedAnnotation.id];
                              const isAnswered = chosen !== undefined;
                              const isCorrectOpt = idx === selectedAnnotation.practice!.correctIndex;
                              const isChosen = chosen === idx;
                              let style =
                                'border-slate-200 bg-white hover:bg-slate-50 text-slate-800';
                              if (isAnswered) {
                                if (isCorrectOpt) {
                                  style =
                                    'border-emerald-300 bg-emerald-50 text-emerald-900 font-medium';
                                } else if (isChosen) {
                                  style = 'border-red-300 bg-red-50 text-red-900';
                                }
                              }
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() =>
                                    setPracticeChoices((prev) => ({
                                      ...prev,
                                      [selectedAnnotation.id]: idx,
                                    }))
                                  }
                                  className={`w-full text-left px-3 py-2 text-xs rounded-lg border transition-colors cursor-pointer ${style}`}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                          {practiceChoices[selectedAnnotation.id] !== undefined && (
                            <p className="text-xs text-slate-600 mt-2">
                              {selectedAnnotation.practice.explanation}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="py-10 text-center text-sm text-slate-500">
                      {t('report.noIssuesInBucket')}
                    </div>
                  )}
                </div>
              </section>

              {/* Error Distribution Map (Thermal Heatmap over Essay Text) */}
              <ErrorDistributionMap
                essayText={activeRevision.essayText}
                annotations={evalData.annotations}
                paragraphAnalysis={evalData.paragraphAnalysis}
                resolvedMap={resolvedMap}
                selectedAnnId={selectedAnnotation?.id ?? null}
                onSelectAnnotation={(annId) => {
                  setFilterBucket('all');
                  setSelectedAnnId(annId);
                  annotatedSectionRef.current?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start',
                  });
                }}
              />

              {/* 4 Official Criteria Cards */}
              <section className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-xl font-semibold text-slate-900">
                    {t('report.criteriaTitle')}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {t('report.descriptorTooltipHint')}
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {evalData.criteria.map((c, idx) => {
                    const tooltipModel = buildCriterionTooltipModel({
                      criterion: c,
                      evaluation: evalData,
                      taskNumber: activePart.taskNumber,
                      format: submission.format,
                      wordCount: activeRevision.wordCount,
                      isRu: isRuUi,
                    });
                    return (
                      <div
                        key={c.name}
                        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                          <h3 className="text-base font-semibold text-slate-900">{c.name}</h3>
                          <div className="flex items-center gap-2">
                            <span className="text-xl font-semibold font-mono tabular-nums text-blue-700">
                              {c.band.toFixed(1)}
                            </span>
                            <CriterionDescriptorTooltip
                              criterionName={c.name}
                              model={tooltipModel}
                              align={idx % 2 === 0 ? 'left' : 'right'}
                            />
                          </div>
                        </div>
                        <p className="text-sm text-slate-700 leading-relaxed">{c.explanation}</p>
                        {Array.isArray(c.evidenceQuotes) && c.evidenceQuotes.length > 0 && (
                          <div className="bg-blue-50/60 border border-blue-200/80 rounded-lg px-3 py-2.5 space-y-1">
                            <p className="text-[11px] font-semibold text-blue-900">
                              {t('report.quotesLabel')}
                            </p>
                            <ul className="space-y-1 text-xs text-slate-700">
                              {c.evidenceQuotes.slice(0, 3).map((q, qi) => (
                                <li key={qi} className="italic border-l-2 border-blue-300 pl-2">
                                  «{q}»
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {c.whyNotHigherBand && (
                          <p className="text-xs text-slate-700 bg-amber-50/60 border border-amber-200/80 rounded-lg px-3 py-2 leading-relaxed">
                            <span className="font-semibold text-amber-900">
                              {t('report.whyNotHigherLabel')}
                            </span>
                            {c.whyNotHigherBand}
                          </p>
                        )}

                        <div className="space-y-3 text-xs">
                          <div>
                            <p className="font-semibold text-emerald-800 mb-1">
                              {t('report.strengthsLabel')}
                            </p>
                            <ul className="list-disc pl-4 space-y-1 text-slate-600">
                              {c.strengths.map((s, i) => (
                                <li key={i}>{s}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <p className="font-semibold text-amber-800 mb-1">
                              {t('report.weaknessesLabel')}
                            </p>
                            <ul className="list-disc pl-4 space-y-1 text-slate-600">
                              {c.weaknesses.map((w, i) => (
                                <li key={i}>{w}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <p className="font-semibold text-blue-800 mb-1">
                              {t('report.nextBandStepsLabel')}
                            </p>
                            <ul className="list-disc pl-4 space-y-1 text-slate-600">
                              {c.nextBandSteps.map((step, i) => (
                                <li key={i}>{step}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Flow & Cohesion Visual Map */}
              <CohesionMapPanel
                flow={evalData.flowAndCohesion}
                essayText={activeRevision.essayText}
                paragraphAnalysis={evalData.paragraphAnalysis}
                coherenceBand={
                  evalData.criteria.find((c) => c.name.toLowerCase().includes('coherence'))?.band
                }
                annotations={evalData.annotations}
                onJumpToAnnotation={(annId) => {
                  setFilterBucket('all');
                  setSelectedAnnId(annId);
                  annotatedSectionRef.current?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start',
                  });
                }}
              />

              {/* Time Distribution vs Recommended IELTS Pace */}
              <TimeDistributionPanel
                taskNumber={activePart.taskNumber}
                timeSpentSec={activePart.timeSpentSec}
                timeDistribution={activePart.timeDistribution}
                recommendedMinutes={activeTaskObj?.recommendedMinutes}
                wordCount={activeRevision.wordCount}
                revisionCount={activePart.revisions.length}
                annotations={evalData.annotations}
              />

              {/* Content Checklist & Top Priorities */}
              <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl p-6">
                  <h2 className="text-lg font-semibold text-slate-900 mb-4">
                    {t('report.contentChecklistTitle')}
                  </h2>
                  <div className="space-y-3">
                    {evalData.contentChecklist.map((item, i) => (
                      <div key={i} className="flex items-start gap-3 text-sm">
                        {item.met ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        )}
                        <div>
                          <p className="font-medium text-slate-900">{item.label}</p>
                          <p className="text-xs text-slate-600 mt-0.5">{item.note}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-6">
                  <h2 className="text-lg font-semibold text-slate-900 mb-4">
                    {t('report.topPrioritiesTitle')}
                  </h2>
                  <ol className="space-y-2.5 list-decimal pl-5 text-sm text-slate-700">
                    {evalData.topPriorities.map((p, i) => (
                      <li key={i} className="leading-relaxed">
                        {p}
                      </li>
                    ))}
                  </ol>
                </div>
              </section>
            </>
          )}

          {reportTab === 'deep_analysis' && (
            <div className="space-y-6">
              {/* Task Recognition & Data Accuracy */}
              {evalData.taskRecognition && (
                <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                    <div>
                      <p className="text-xs text-slate-500">
                        {t('report.taskRecognitionLabel', {
                          confidence: evalData.taskRecognition.confidence,
                        })}
                      </p>
                      <h2 className="text-lg font-semibold text-slate-900 mt-0.5">
                        {evalData.taskRecognition.detectedTaskType} —{' '}
                        {evalData.taskRecognition.mainTopic}
                      </h2>
                    </div>
                    {evalData.taskRecognition.overviewQuality && (
                      <span className="text-xs font-semibold text-slate-700">
                        {t('report.overviewLabel')}{' '}
                        {evalData.taskRecognition.overviewQuality === 'effective'
                          ? t('report.overviewEffective')
                          : evalData.taskRecognition.overviewQuality === 'present_weak'
                          ? t('report.overviewWeak')
                          : t('report.overviewMissing')}
                      </span>
                    )}
                    {evalData.taskRecognition.letterTone && (
                      <span className="text-xs font-semibold text-slate-700">
                        {t('report.letterToneLabel', {
                          tone: evalData.taskRecognition.letterTone,
                        })}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                      <p className="font-semibold text-slate-900">
                        {t('report.addressedComponentsTitle', {
                          count: evalData.taskRecognition.addressedComponents.length,
                        })}
                      </p>
                      <ul className="list-disc pl-4 space-y-1 text-slate-700">
                        {evalData.taskRecognition.addressedComponents.map((c, i) => (
                          <li key={i}>{c}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                      <p className="font-semibold text-slate-900">
                        {t('report.missingComponentsTitle', {
                          count: evalData.taskRecognition.missingComponents.length,
                        })}
                      </p>
                      {evalData.taskRecognition.missingComponents.length === 0 ? (
                        <p className="text-emerald-700 font-medium">
                          {t('report.allComponentsPresent')}
                        </p>
                      ) : (
                        <ul className="list-disc pl-4 space-y-1 text-red-700">
                          {evalData.taskRecognition.missingComponents.map((c, i) => (
                            <li key={i}>{c}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  {evalData.taskRecognition.dataAccuracyReport?.checked && (
                    <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {t('report.dataAccuracyTitle')}
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-slate-800">
                          {t('report.accuracyRateLabel', {
                            pct: Math.round(
                              evalData.taskRecognition.dataAccuracyReport.accuracyRate * 100
                            ),
                          })}
                        </span>
                      </div>
                      {evalData.taskRecognition.dataAccuracyReport.verifiedNumbers.length > 0 && (
                        <p className="text-emerald-800">
                          {t('report.verifiedNumbersLabel')}{' '}
                          {evalData.taskRecognition.dataAccuracyReport.verifiedNumbers.join(', ')}
                        </p>
                      )}
                      {evalData.taskRecognition.dataAccuracyReport.dataErrors.length > 0 && (
                        <ul className="list-disc pl-4 text-red-700 space-y-1">
                          {evalData.taskRecognition.dataAccuracyReport.dataErrors.map((err, i) => (
                            <li key={i}>{err}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* Paragraph-by-Paragraph Analysis */}
              {evalData.paragraphAnalysis && evalData.paragraphAnalysis.length > 0 && (
                <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-blue-700" />
                    <h2 className="text-lg font-semibold text-slate-900">
                      {t('report.paragraphAnalysisTitle', {
                        count: evalData.paragraphAnalysis.length,
                      })}
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {evalData.paragraphAnalysis.map((para) => (
                      <div
                        key={para.index}
                        className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {t('report.paraNum', { num: para.index + 1 })} · {para.role}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600">
                            {t('report.effShort', {
                              words: para.wordCount,
                              eff: para.logicalEffectiveness,
                            })}
                          </span>
                        </div>
                        <p className="text-slate-700 leading-relaxed">{para.mainIdea}</p>
                        {para.strengths.length > 0 && (
                          <p className="text-emerald-800">+ {para.strengths.join('; ')}</p>
                        )}
                        {para.weaknesses.length > 0 && (
                          <p className="text-amber-800">− {para.weaknesses.join('; ')}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Sentence-by-Sentence Analysis */}
              {evalData.sentenceAnalysis && evalData.sentenceAnalysis.length > 0 && (
                <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <h2 className="text-lg font-semibold text-slate-900">
                    {t('report.sentenceAnalysisTitle', {
                      count: evalData.sentenceAnalysis.length,
                    })}
                  </h2>
                  <div className="space-y-3">
                    {evalData.sentenceAnalysis.map((item) => (
                      <div
                        key={item.index}
                        className={`p-4 rounded-xl border text-xs space-y-2 ${
                          item.hasIssue
                            ? 'border-amber-200 bg-amber-50/30'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500">
                          <span className="font-semibold text-slate-800">
                            {t('report.sentenceHeading', {
                              sent: item.index + 1,
                              para: item.paragraphIndex + 1,
                              complexity: item.grammarComplexity,
                            })}
                          </span>
                          <span
                            className={`font-semibold ${
                              item.hasIssue ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {item.hasIssue
                              ? t('report.issuesCountLabel', { count: item.issues.length })
                              : t('report.noSentenceErrors')}
                          </span>
                        </div>
                        <p className="text-sm text-slate-900 leading-relaxed">{item.sentence}</p>
                        {item.note && <p className="text-slate-600">{item.note}</p>}
                        {item.issues.map((iss, idx) => (
                          <div
                            key={idx}
                            className="p-3 rounded-lg bg-white border border-slate-200 space-y-1.5"
                          >
                            <p className="font-semibold text-slate-800">
                              {iss.category} · {iss.subRule}
                            </p>
                            <p className="text-red-700 line-through">{iss.originalPhrase}</p>
                            <p className="text-emerald-800 font-medium">→ {iss.correction}</p>
                            <p className="text-slate-600">{iss.explanation}</p>
                            {iss.grammarContext && (
                              <p className="text-[11px] text-blue-900 bg-blue-50/70 border border-blue-100 rounded px-2 py-1">
                                <span className="font-semibold">
                                  {t('report.contextLabel')}
                                </span>
                                {iss.grammarContext}
                              </p>
                            )}
                            {iss.ieltsRuleReference && (
                              <p className="text-[11px] text-slate-700 bg-slate-50 border border-slate-200/80 rounded px-2 py-1">
                                <span className="font-semibold">IELTS: </span>
                                {iss.ieltsRuleReference}
                              </p>
                            )}
                            {iss.correctedInSentence && (
                              <p className="text-[11px] text-emerald-900 bg-emerald-50/60 border border-emerald-100 rounded px-2 py-1">
                                <span className="font-semibold">
                                  {t('report.inSentenceLabel')}
                                </span>
                                {iss.correctedInSentence}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Detailed Feedback Breakdown */}
              {evalData.detailedFeedback && (
                <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <h2 className="text-lg font-semibold text-slate-900">
                    {t('report.detailedFeedbackTitle')}
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                    {(
                      [
                        { title: t('report.bucketCritical'), items: evalData.detailedFeedback.criticalMistakes },
                        { title: t('report.bucketMinor'), items: evalData.detailedFeedback.minorMistakes },
                        { title: t('report.bucketStructural'), items: evalData.detailedFeedback.structuralProblems },
                        { title: t('report.bucketVocab'), items: evalData.detailedFeedback.vocabularyProblems },
                        { title: t('report.bucketGrammarDetail'), items: evalData.detailedFeedback.grammaticalProblems },
                        { title: t('report.bucketArgumentation'), items: evalData.detailedFeedback.argumentationProblems },
                      ] as const
                    ).map((bucket) => (
                      <div
                        key={bucket.title}
                        className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1.5"
                      >
                        <p className="font-semibold text-slate-900">{bucket.title}</p>
                        {bucket.items.length === 0 ? (
                          <p className="text-slate-500">{t('report.noBucketIssues')}</p>
                        ) : (
                          <ul className="list-disc pl-4 space-y-1 text-slate-700">
                            {bucket.items.map((it, i) => (
                              <li key={i}>{it}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {reportTab === 'comparison' && (
            <ExaminerComparisonPanel
              submissionId={submission.id}
              taskNumber={activePart.taskNumber}
              primaryEval={evalData}
              secondaryEval={activeRevision.secondaryEvaluation}
              comparisonReport={activeRevision.comparisonReport}
              onSubmissionUpdated={onSubmissionUpdated}
              hasVipAccess={hasVipAccess}
              onOpenPricing={onOpenPricing}
            />
          )}

          {reportTab === 'versions' && (
            <ImprovedEssayPanel
              submissionId={submission.id}
              taskNumber={activePart.taskNumber}
              originalEssay={activeRevision.essayText}
              existingVersions={evalData.generatedVersions}
              defaultEngine={evalData.engineUsed === 'external_ai' ? 'external' : 'internal'}
              onSubmissionUpdated={onSubmissionUpdated}
              hasVipAccess={hasVipAccess}
              onOpenPricing={onOpenPricing}
            />
          )}
        </>
      )}

      {/* Complaint Modal */}
      {complaintTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setComplaintTarget(null)}
        >
          <div
            className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 border border-slate-200 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-slate-900">
              {t('report.complaintModalTitle')}
            </h3>
            <p className="text-xs text-slate-600">
              {t('report.fragmentLabel')}{' '}
              <span className="font-semibold text-slate-900">
                «{complaintTarget.originalPhrase}»
              </span>
            </p>
            <textarea
              value={complaintReason}
              onChange={(e) => setComplaintReason(e.target.value)}
              rows={3}
              placeholder={t('report.complaintTextPlaceholder')}
              className="w-full p-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setComplaintTarget(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                {t('report.cancelBtn')}
              </button>
              <button
                type="button"
                onClick={handleSendComplaint}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
              >
                {t('report.submitComplaintAdmin')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
