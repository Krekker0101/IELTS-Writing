import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  TaskNumber,
  TextAnnotation,
  TimeDistributionBreakdown,
} from '../types/ielts';

interface TimeDistributionPanelProps {
  taskNumber: TaskNumber;
  timeSpentSec: number;
  timeDistribution?: TimeDistributionBreakdown;
  recommendedMinutes?: number;
  wordCount: number;
  revisionCount: number;
  annotations: TextAnnotation[];
  isRu?: boolean;
}

type PhaseKey = 'planning' | 'writing' | 'reviewing';
type ChartViewMode = 'minutes' | 'share';

interface PhaseSummaryRow {
  key: PhaseKey;
  label: string;
  shortLabel: string;
  userSec: number;
  userMin: number;
  recommendedSec: number;
  recommendedMin: number;
  userSharePct: number;
  recommendedSharePct: number;
  status: 'optimal' | 'under' | 'over' | 'unrecorded';
  statusLabel: string;
  note: string;
  barColor: string;
}

function formatDuration(sec: number, t: TFunction): string {
  const safe = Math.max(0, Math.round(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  if (mins === 0) return t('timeDist.durSec', { sec: rem });
  return rem > 0
    ? t('timeDist.durMinSec', { mins, rem })
    : t('timeDist.durMinOnly', { mins });
}

function derivePhaseSeconds(params: {
  taskNumber: TaskNumber;
  timeSpentSec: number;
  timeDistribution?: TimeDistributionBreakdown;
  recommendedTotalSec: number;
  revisionCount: number;
}): {
  planningSec: number;
  writingSec: number;
  reviewingSec: number;
  totalSec: number;
  source: 'tracked' | 'estimated' | 'unrecorded';
} {
  const { taskNumber, timeSpentSec, timeDistribution, recommendedTotalSec, revisionCount } =
    params;

  if (timeDistribution && timeDistribution.totalSec > 0) {
    const sum =
      timeDistribution.planningSec +
      timeDistribution.writingSec +
      timeDistribution.reviewingSec;
    return {
      planningSec: timeDistribution.planningSec,
      writingSec: timeDistribution.writingSec,
      reviewingSec: timeDistribution.reviewingSec,
      totalSec: sum,
      source: timeDistribution.source,
    };
  }

  const totalSec = Math.max(0, Math.round(timeSpentSec));
  if (totalSec <= 0) {
    return {
      planningSec: 0,
      writingSec: 0,
      reviewingSec: 0,
      totalSec: 0,
      source: 'unrecorded',
    };
  }

  // Deterministic proportional estimate for legacy submissions that only saved total timeSpentSec
  let planRatio = taskNumber === 1 ? 0.15 : 0.125;
  let reviewRatio = taskNumber === 1 ? 0.15 : 0.125;

  if (totalSec < recommendedTotalSec * 0.55) {
    planRatio = 0.09;
    reviewRatio = 0.07;
  } else if (revisionCount > 1) {
    reviewRatio = Math.min(0.2, reviewRatio + 0.04);
  }

  const planningSec = Math.round(totalSec * planRatio);
  const reviewingSec = Math.round(totalSec * reviewRatio);
  const writingSec = Math.max(0, totalSec - planningSec - reviewingSec);

  return {
    planningSec,
    writingSec,
    reviewingSec,
    totalSec,
    source: 'estimated',
  };
}

export const TimeDistributionPanel: React.FC<TimeDistributionPanelProps> = ({
  taskNumber,
  timeSpentSec,
  timeDistribution,
  recommendedMinutes,
  wordCount,
  revisionCount,
  annotations,
}) => {
  const { t } = useTranslation();
  const [viewMode, setViewMode] = useState<ChartViewMode>('minutes');
  const [selectedPhase, setSelectedPhase] = useState<PhaseKey | null>(null);

  const recTotalMin =
    recommendedMinutes && recommendedMinutes > 0
      ? recommendedMinutes
      : taskNumber === 1
      ? 20
      : 40;
  const recTotalSec = recTotalMin * 60;

  // Standard IELTS Writing split:
  // Task 1 (20 min): 3 min planning (15%), 14 min writing (70%), 3 min reviewing (15%)
  // Task 2 (40 min): 5 min planning (12.5%), 30 min writing (75%), 5 min reviewing (12.5%)
  const recPlanRatio = taskNumber === 1 ? 0.15 : 0.125;
  const recReviewRatio = taskNumber === 1 ? 0.15 : 0.125;
  const recWriteRatio = 1 - recPlanRatio - recReviewRatio;

  const recPlanningSec = Math.round(recTotalSec * recPlanRatio);
  const recWritingSec = Math.round(recTotalSec * recWriteRatio);
  const recReviewingSec = Math.max(60, recTotalSec - recPlanningSec - recWritingSec);

  const surfaceErrorsCount = useMemo(
    () =>
      annotations.filter((a) =>
        ['Grammar', 'Spelling', 'Punctuation'].includes(a.category)
      ).length,
    [annotations]
  );

  const resolved = useMemo(
    () =>
      derivePhaseSeconds({
        taskNumber,
        timeSpentSec,
        timeDistribution,
        recommendedTotalSec: recTotalSec,
        revisionCount,
      }),
    [taskNumber, timeSpentSec, timeDistribution, recTotalSec, revisionCount]
  );

  const wpm = useMemo(() => {
    if (resolved.writingSec <= 15 || wordCount <= 0) return null;
    return Number((wordCount / (resolved.writingSec / 60)).toFixed(1));
  }, [resolved.writingSec, wordCount]);

  const rows = useMemo<PhaseSummaryRow[]>(() => {
    const hasTime = resolved.source !== 'unrecorded' && resolved.totalSec > 0;

    const evalPhaseStatus = (
      key: PhaseKey,
      userSec: number,
      recSec: number
    ): { status: PhaseSummaryRow['status']; label: string } => {
      if (!hasTime) {
        return {
          status: 'unrecorded',
          label: t('timeDist.notRecorded'),
        };
      }
      const ratio = userSec / Math.max(1, recSec);
      if (key === 'planning') {
        if (ratio < 0.45) return { status: 'under', label: t('timeDist.statusRushedPlan') };
        if (ratio > 1.5) return { status: 'over', label: t('timeDist.statusExtendedPlan') };
        return { status: 'optimal', label: t('timeDist.statusOnPace') };
      }
      if (key === 'writing') {
        if (ratio < 0.55) return { status: 'under', label: t('timeDist.statusFastDraft') };
        if (ratio > 1.2) return { status: 'over', label: t('timeDist.statusOverPace') };
        return { status: 'optimal', label: t('timeDist.statusOnPace') };
      }
      if (ratio < 0.4) return { status: 'under', label: t('timeDist.statusShortReview') };
      if (ratio > 1.6) return { status: 'over', label: t('timeDist.statusExtendedReview') };
      return { status: 'optimal', label: t('timeDist.statusOnPace') };
    };

    const planStatus = evalPhaseStatus('planning', resolved.planningSec, recPlanningSec);
    const writeStatus = evalPhaseStatus('writing', resolved.writingSec, recWritingSec);
    const reviewStatus = evalPhaseStatus('reviewing', resolved.reviewingSec, recReviewingSec);

    const planMins = Math.round(recPlanningSec / 60);
    const planNote = !hasTime
      ? t('timeDist.planNoteNone', { mins: planMins })
      : planStatus.status === 'under'
      ? t('timeDist.planNoteUnder', { num: taskNumber, mins: planMins })
      : planStatus.status === 'over'
      ? t('timeDist.planNoteOver')
      : t('timeDist.planNoteOptimal');

    const writeMins = Math.round(recWritingSec / 60);
    const writePct = Math.round(recWriteRatio * 100);
    const writeNote = !hasTime
      ? t('timeDist.writeNoteNone', { mins: writeMins, pct: writePct })
      : writeStatus.status === 'over'
      ? t('timeDist.writeNoteOver')
      : writeStatus.status === 'under'
      ? wpm
        ? t('timeDist.writeNoteUnderWpm', { wpm })
        : t('timeDist.writeNoteUnderNoWpm')
      : wpm
      ? t('timeDist.writeNoteOptimalWpm', { wpm })
      : t('timeDist.writeNoteOptimalNoWpm');

    const reviewMins = Math.round(recReviewingSec / 60);
    const reviewDurStr = formatDuration(resolved.reviewingSec, t);
    const reviewNote = !hasTime
      ? t('timeDist.reviewNoteNone', { mins: reviewMins })
      : reviewStatus.status === 'under'
      ? surfaceErrorsCount > 0
        ? t('timeDist.reviewNoteUnderWithErr', { dur: reviewDurStr, count: surfaceErrorsCount })
        : t('timeDist.reviewNoteUnderClean', { dur: reviewDurStr, mins: reviewMins })
      : reviewStatus.status === 'over'
      ? t('timeDist.reviewNoteOver')
      : t('timeDist.reviewNoteOptimal');

    const denom = Math.max(1, resolved.totalSec);

    return [
      {
        key: 'planning',
        label: t('timeDist.phasePlanningLabel'),
        shortLabel: t('timeDist.phasePlanningShort'),
        userSec: resolved.planningSec,
        userMin: Number((resolved.planningSec / 60).toFixed(1)),
        recommendedSec: recPlanningSec,
        recommendedMin: Number((recPlanningSec / 60).toFixed(1)),
        userSharePct: hasTime ? Math.round((resolved.planningSec / denom) * 100) : 0,
        recommendedSharePct: Math.round(recPlanRatio * 100),
        status: planStatus.status,
        statusLabel: planStatus.label,
        note: planNote,
        barColor: '#0EA5E9',
      },
      {
        key: 'writing',
        label: t('timeDist.phaseWritingLabel'),
        shortLabel: t('timeDist.phaseWritingShort'),
        userSec: resolved.writingSec,
        userMin: Number((resolved.writingSec / 60).toFixed(1)),
        recommendedSec: recWritingSec,
        recommendedMin: Number((recWritingSec / 60).toFixed(1)),
        userSharePct: hasTime ? Math.round((resolved.writingSec / denom) * 100) : 0,
        recommendedSharePct: Math.round(recWriteRatio * 100),
        status: writeStatus.status,
        statusLabel: writeStatus.label,
        note: writeNote,
        barColor: '#2563EB',
      },
      {
        key: 'reviewing',
        label: t('timeDist.phaseReviewingLabel'),
        shortLabel: t('timeDist.phaseReviewingShort'),
        userSec: resolved.reviewingSec,
        userMin: Number((resolved.reviewingSec / 60).toFixed(1)),
        recommendedSec: recReviewingSec,
        recommendedMin: Number((recReviewingSec / 60).toFixed(1)),
        userSharePct: hasTime
          ? Math.max(
              0,
              100 -
                Math.round((resolved.planningSec / denom) * 100) -
                Math.round((resolved.writingSec / denom) * 100)
            )
          : 0,
        recommendedSharePct: Math.round(recReviewRatio * 100),
        status: reviewStatus.status,
        statusLabel: reviewStatus.label,
        note: reviewNote,
        barColor: '#059669',
      },
    ];
  }, [
    resolved,
    recPlanningSec,
    recWritingSec,
    recReviewingSec,
    recPlanRatio,
    recWriteRatio,
    recReviewRatio,
    taskNumber,
    wpm,
    surfaceErrorsCount,
    t,
  ]);

  const chartData = useMemo(
    () =>
      rows.map((r) => ({
        key: r.key,
        name: r.shortLabel,
        userMin: r.userMin,
        recommendedMin: r.recommendedMin,
        userSec: r.userSec,
        recommendedSec: r.recommendedSec,
      })),
    [rows]
  );

  const sourceSummaryText =
    resolved.source === 'tracked'
      ? t('timeDist.sourceTracked')
      : resolved.source === 'estimated'
      ? t('timeDist.sourceEstimated')
      : t('timeDist.sourceUnrecorded');

  const paceDeltaMin = Number(((resolved.totalSec - recTotalSec) / 60).toFixed(1));

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {t('timeDist.title')}
          </h2>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            Task {taskNumber} ·{' '}
            {resolved.totalSec > 0
              ? `${t('timeDist.yourTimeLabel')}: ${formatDuration(resolved.totalSec, t)}`
              : t('timeDist.yourTimeNotRecorded')}{' '}
            · {t('timeDist.ieltsTargetLabel')}: {recTotalMin} {t('timeDist.minUnit')}
            {resolved.totalSec > 0 && (
              <>
                {' '}
                · {paceDeltaMin > 0 ? `+${paceDeltaMin}` : paceDeltaMin} {t('timeDist.vsTargetUnit')}
              </>
            )}
            {wpm !== null && ` · ${wpm} ${t('timeDist.wpmUnit')}`} · {sourceSummaryText}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start lg:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('minutes')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap transition-colors ${
              viewMode === 'minutes'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('timeDist.viewMinutes')}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('share')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap transition-colors ${
              viewMode === 'share'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('timeDist.viewShare')}
          </button>
        </div>
      </div>

      {/* Main Visual Chart */}
      {viewMode === 'minutes' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-5">
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-blue-600 inline-block" />
                <span>{t('timeDist.legendYourTime')}</span>
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-slate-300 border border-slate-400 inline-block" />
                <span>{t('timeDist.legendIeltsPace')}</span>
              </span>
            </div>
            <span className="text-[11px] text-slate-500">
              {t('timeDist.clickBarHint')}
            </span>
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 10, right: 16, left: -12, bottom: 4 }}
                barGap={8}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: '#334155', fontWeight: 500 }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  unit={t('timeDist.yAxisMinUnit')}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(241, 245, 249, 0.7)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0]?.payload as (typeof chartData)[number] | undefined;
                    if (!row) return null;
                    const diffSec = row.userSec - row.recommendedSec;
                    const diffMin = (diffSec / 60).toFixed(1);
                    return (
                      <div className="bg-slate-900 text-white rounded-lg px-3.5 py-2.5 text-xs space-y-1 shadow-lg border border-slate-800">
                        <p className="font-semibold text-white">{row.name}</p>
                        <p className="font-mono tabular-nums text-blue-300">
                          {t('timeDist.yourTimeLabel')}: {formatDuration(row.userSec, t)}
                        </p>
                        <p className="font-mono tabular-nums text-slate-300">
                          {t('timeDist.ieltsTargetLabel')}: {formatDuration(row.recommendedSec, t)}
                        </p>
                        {resolved.source !== 'unrecorded' && (
                          <p className="font-mono tabular-nums text-slate-400 pt-0.5 border-t border-slate-700">
                            {t('timeDist.tooltipDelta')}:{' '}
                            {diffSec > 0 ? `+${diffMin}` : diffMin} {t('timeDist.minUnit')}
                          </p>
                        )}
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="userMin"
                  name={t('timeDist.tooltipYourTimeShort')}
                  fill="#2563EB"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={46}
                  onClick={(entry) => {
                    const key = (entry as unknown as { key?: PhaseKey })?.key;
                    if (key) setSelectedPhase((prev) => (prev === key ? null : key));
                  }}
                  className="cursor-pointer"
                />
                <Bar
                  dataKey="recommendedMin"
                  name={t('timeDist.tooltipIeltsRec')}
                  fill="#CBD5E1"
                  stroke="#94A3B8"
                  strokeWidth={1}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={46}
                  onClick={(entry) => {
                    const key = (entry as unknown as { key?: PhaseKey })?.key;
                    if (key) setSelectedPhase((prev) => (prev === key ? null : key));
                  }}
                  className="cursor-pointer"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : (
        <div className="space-y-5 py-2">
          {/* Proportional Split Bar: User vs Recommended IELTS */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">
                {t('timeDist.yourSplitTitle')}
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {resolved.totalSec > 0
                  ? formatDuration(resolved.totalSec, t)
                  : t('timeDist.noTimerData')}
              </span>
            </div>
            <div className="h-9 w-full rounded-lg bg-slate-100 border border-slate-200 overflow-hidden flex">
              {resolved.totalSec > 0 ? (
                rows.map((row) => (
                  <button
                    key={row.key}
                    type="button"
                    onClick={() =>
                      setSelectedPhase((prev) => (prev === row.key ? null : row.key))
                    }
                    style={{
                      width: `${Math.max(row.userSharePct, row.userSharePct > 0 ? 4 : 0)}%`,
                      backgroundColor: row.barColor,
                    }}
                    className="h-full text-[11px] font-mono tabular-nums font-semibold text-white flex items-center justify-center overflow-hidden whitespace-nowrap px-1.5 transition-opacity hover:opacity-90 cursor-pointer border-r border-white/25 last:border-r-0"
                    title={`${row.label}: ${row.userSharePct}% (${formatDuration(row.userSec, t)})`}
                  >
                    {row.userSharePct >= 10 ? `${row.userSharePct}%` : ''}
                  </button>
                ))
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                  {t('timeDist.submittedNoTimer')}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">
                {t('timeDist.recommendedSplitTitle', { num: taskNumber })}
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {recTotalMin} {t('timeDist.minUnit')}
              </span>
            </div>
            <div className="h-9 w-full rounded-lg bg-slate-100 border border-slate-200 overflow-hidden flex">
              {rows.map((row) => (
                <button
                  key={row.key}
                  type="button"
                  onClick={() =>
                    setSelectedPhase((prev) => (prev === row.key ? null : row.key))
                  }
                  style={{
                    width: `${row.recommendedSharePct}%`,
                    backgroundColor: row.barColor,
                    opacity: 0.58,
                  }}
                  className="h-full text-[11px] font-mono tabular-nums font-semibold text-white flex items-center justify-center overflow-hidden whitespace-nowrap px-1.5 transition-opacity hover:opacity-80 cursor-pointer border-r border-white/30 last:border-r-0"
                  title={`${row.label}: ${row.recommendedSharePct}% (${formatDuration(row.recommendedSec, t)})`}
                >
                  {row.shortLabel} · {row.recommendedSharePct}%
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600 pt-1">
            {rows.map((row) => (
              <span key={row.key} className="inline-flex items-center gap-2">
                <span
                  className="w-3 h-3 rounded-xs inline-block"
                  style={{ backgroundColor: row.barColor }}
                />
                <span>{row.shortLabel}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 3-Column Stage Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
        {rows.map((row) => {
          const isSelected = selectedPhase === row.key;
          return (
            <button
              key={row.key}
              type="button"
              onClick={() =>
                setSelectedPhase((prev) => (prev === row.key ? null : row.key))
              }
              className={`text-left p-4 rounded-xl border transition-colors cursor-pointer space-y-2.5 ${
                isSelected
                  ? 'border-blue-600 bg-blue-50/40'
                  : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">{row.label}</span>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap ${
                    row.status === 'optimal'
                      ? 'text-emerald-700'
                      : row.status === 'under' || row.status === 'over'
                      ? 'text-amber-700'
                      : 'text-slate-500'
                  }`}
                >
                  {row.status === 'optimal' ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : row.status === 'unrecorded' ? (
                    <Clock className="w-3.5 h-3.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  {row.statusLabel}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                <span className="text-lg font-semibold text-slate-900">
                  {row.userSec > 0 ? formatDuration(row.userSec, t) : '—'}
                </span>
                <span className="text-xs text-slate-500">
                  {t('timeDist.targetLabel')}: {formatDuration(row.recommendedSec, t)}
                  {row.userSec > 0 ? ` (${row.userSharePct}%)` : ''}
                </span>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{row.note}</p>
            </button>
          );
        })}
      </div>
    </section>
  );
};
