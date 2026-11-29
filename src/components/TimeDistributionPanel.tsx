import React, { useMemo, useState } from 'react';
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
  isRu: boolean;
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

function formatDuration(sec: number, isRu: boolean): string {
  const safe = Math.max(0, Math.round(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  if (isRu) {
    if (mins === 0) return `${rem} сек`;
    return rem > 0 ? `${mins} мин ${rem} с` : `${mins} мин`;
  }
  if (mins === 0) return `${rem}s`;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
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
  isRu,
}) => {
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
          label: isRu ? 'Нет замера' : 'Not recorded',
        };
      }
      const ratio = userSec / Math.max(1, recSec);
      if (key === 'planning') {
        if (ratio < 0.45) return { status: 'under', label: isRu ? 'Быстрый старт' : 'Rushed plan' };
        if (ratio > 1.5) return { status: 'over', label: isRu ? 'Долгий план' : 'Extended plan' };
        return { status: 'optimal', label: isRu ? 'В норме' : 'On pace' };
      }
      if (key === 'writing') {
        if (ratio < 0.55) return { status: 'under', label: isRu ? 'Ускоренный темп' : 'Fast draft' };
        if (ratio > 1.2) return { status: 'over', label: isRu ? 'Превышен темп' : 'Over pace' };
        return { status: 'optimal', label: isRu ? 'В норме' : 'On pace' };
      }
      if (ratio < 0.4) return { status: 'under', label: isRu ? 'Мало проверки' : 'Short review' };
      if (ratio > 1.6) return { status: 'over', label: isRu ? 'Долгая правка' : 'Extended review' };
      return { status: 'optimal', label: isRu ? 'В норме' : 'On pace' };
    };

    const planStatus = evalPhaseStatus('planning', resolved.planningSec, recPlanningSec);
    const writeStatus = evalPhaseStatus('writing', resolved.writingSec, recWritingSec);
    const reviewStatus = evalPhaseStatus('reviewing', resolved.reviewingSec, recReviewingSec);

    const planNote = !hasTime
      ? isRu
        ? `Выделяйте ${Math.round(recPlanningSec / 60)} мин до начала текста на анализ вопроса, тезисы и структуру абзацев.`
        : `Reserve ${Math.round(recPlanningSec / 60)} min before drafting to unpack the prompt and outline paragraphs.`
      : planStatus.status === 'under'
      ? isRu
        ? `Старт без паузы на план повышает риск тематических скачков. Цель для Task ${taskNumber} — ~${Math.round(
            recPlanningSec / 60
          )} мин на план.`
        : `Starting too quickly risks structural drift. Aim for ~${Math.round(
            recPlanningSec / 60
          )} min of outlining on Task ${taskNumber}.`
      : planStatus.status === 'over'
      ? isRu
        ? 'Планирование заняло заметно больше нормы — старайтесь фиксировать 3–4 ключевых тезиса и сразу переходить к черновику.'
        : 'Planning ran longer than recommended — sketch 3–4 bullet ideas concisely so drafting time stays protected.'
      : isRu
      ? 'Хороший баланс подготовки: достаточное время на понимание задания без потери темпа.'
      : 'Well-paced outlining: enough time to organize ideas while protecting drafting minutes.';

    const writeNote = !hasTime
      ? isRu
        ? `Основной этап письма должен занимать ~${Math.round(
            recWritingSec / 60
          )} мин (${Math.round(recWriteRatio * 100)}% бюджета).`
        : `Core drafting should take ~${Math.round(recWritingSec / 60)} min (${Math.round(
            recWriteRatio * 100
          )}% of task time).`
      : writeStatus.status === 'over'
      ? isRu
        ? 'Написание текста заняло больше рекомендуемого времени, сократив запас на финальную вычитку.'
        : 'Drafting exceeded the target window, leaving less buffer for final proofreading.'
      : writeStatus.status === 'under'
      ? isRu
        ? `Быстрый набор${wpm ? ` (${wpm} сл/мин)` : ''} оставляет запас времени, но проверяйте глубину аргументации и связность.`
        : `Brisk drafting${wpm ? ` (${wpm} WPM)` : ''} saves time — make sure ideas are fully developed before wrapping up.`
      : isRu
      ? `Стабильный темп письма${wpm ? ` (${wpm} сл/мин)` : ''}, укладывающийся в экзаменационный тайминг.`
      : `Steady drafting pace${wpm ? ` (${wpm} WPM)` : ''} aligned with official exam timing.`;

    const reviewNote = !hasTime
      ? isRu
        ? `Оставляйте ${Math.round(recReviewingSec / 60)} мин в конце для проверки артиклей, времён и орфографии.`
        : `Leave ${Math.round(recReviewingSec / 60)} min at the end to proofread grammar, articles, and spelling.`
      : reviewStatus.status === 'under'
      ? isRu
        ? surfaceErrorsCount > 0
          ? `На вычитку ушло ${formatDuration(
              resolved.reviewingSec,
              true
            )} при ${surfaceErrorsCount} грамматических/орфографических ошибках — 3–5 мин проверки помогают их отловить.`
          : `На проверку ушло всего ${formatDuration(
              resolved.reviewingSec,
              true
            )}. Старайтесь оставлять ${Math.round(recReviewingSec / 60)} мин на финальную вычитку.`
        : surfaceErrorsCount > 0
        ? `Only ${formatDuration(
            resolved.reviewingSec,
            false
          )} spent reviewing alongside ${surfaceErrorsCount} grammar/spelling flags — reserving 3–5 min catches these slips.`
        : `Only ${formatDuration(
            resolved.reviewingSec,
            false
          )} spent reviewing; target ${Math.round(recReviewingSec / 60)} min for proofreading.`
      : reviewStatus.status === 'over'
      ? isRu
        ? 'Много времени уделено правкам после черновика — это помогает точности, но следите за общим лимитом экзамена.'
        : 'Significant post-draft editing time — helpful for accuracy, just guard the overall exam clock.'
      : isRu
      ? 'Достаточное время на вычитку грамматики, коллокаций и согласования перед отправкой.'
      : 'Healthy proofreading window to catch agreement, article, and spelling slips before submission.';

    const denom = Math.max(1, resolved.totalSec);

    return [
      {
        key: 'planning',
        label: isRu ? 'Планирование (Planning)' : 'Planning',
        shortLabel: isRu ? 'Планирование' : 'Planning',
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
        label: isRu ? 'Написание (Writing)' : 'Writing',
        shortLabel: isRu ? 'Написание' : 'Writing',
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
        label: isRu ? 'Проверка (Reviewing)' : 'Reviewing',
        shortLabel: isRu ? 'Проверка' : 'Reviewing',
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
    isRu,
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
      ? isRu
        ? 'Замер этапов в редакторе'
        : 'Live workspace phase tracking'
      : resolved.source === 'estimated'
      ? isRu
        ? 'Оценка по общему времени сессии'
        : 'Estimated from session total'
      : isRu
      ? 'Таймер не был активен — показан ориентир IELTS'
      : 'Timer inactive — IELTS benchmark shown';

  const paceDeltaMin = Number(((resolved.totalSec - recTotalSec) / 60).toFixed(1));

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {isRu
              ? 'Распределение времени по этапам (Time Distribution)'
              : 'Time Distribution & Recommended IELTS Pace'}
          </h2>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            Task {taskNumber} ·{' '}
            {resolved.totalSec > 0
              ? `${isRu ? 'Ваше время' : 'Your time'}: ${formatDuration(
                  resolved.totalSec,
                  isRu
                )}`
              : isRu
              ? 'Ваше время: не зафиксировано'
              : 'Your time: not recorded'}{' '}
            · {isRu ? 'Норма IELTS' : 'IELTS target'}: {recTotalMin}{' '}
            {isRu ? 'мин' : 'min'}
            {resolved.totalSec > 0 && (
              <>
                {' '}
                · {paceDeltaMin > 0 ? `+${paceDeltaMin}` : paceDeltaMin}{' '}
                {isRu ? 'мин от нормы' : 'min vs target'}
              </>
            )}
            {wpm !== null && ` · ${wpm} ${isRu ? 'сл/мин' : 'WPM'}`} · {sourceSummaryText}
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
            {isRu ? 'Минуты (vs IELTS)' : 'Minutes vs IELTS'}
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
            {isRu ? 'Баланс этапов (%)' : 'Phase Split (%)'}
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
                <span>{isRu ? 'Ваше время (мин)' : 'Your time (min)'}</span>
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-slate-300 border border-slate-400 inline-block" />
                <span>
                  {isRu ? 'Рекомендованный темп IELTS (мин)' : 'Recommended IELTS pace (min)'}
                </span>
              </span>
            </div>
            <span className="text-[11px] text-slate-500">
              {isRu
                ? 'Нажмите на столбец или карточку этапа для деталей'
                : 'Click any bar or stage card to inspect'}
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
                  unit={isRu ? ' м' : 'm'}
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
                          {isRu ? 'Ваше время' : 'Your time'}:{' '}
                          {formatDuration(row.userSec, isRu)}
                        </p>
                        <p className="font-mono tabular-nums text-slate-300">
                          {isRu ? 'Норма IELTS' : 'IELTS pace'}:{' '}
                          {formatDuration(row.recommendedSec, isRu)}
                        </p>
                        {resolved.source !== 'unrecorded' && (
                          <p className="font-mono tabular-nums text-slate-400 pt-0.5 border-t border-slate-700">
                            {isRu ? 'Разница' : 'Delta'}:{' '}
                            {diffSec > 0 ? `+${diffMin}` : diffMin}{' '}
                            {isRu ? 'мин' : 'min'}
                          </p>
                        )}
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="userMin"
                  name={isRu ? 'Ваше время' : 'Your time'}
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
                  name={isRu ? 'Рекомендация IELTS' : 'Recommended IELTS pace'}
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
                {isRu ? 'Ваш баланс времени (%)' : 'Your Time Split (%)'}
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {resolved.totalSec > 0
                  ? formatDuration(resolved.totalSec, isRu)
                  : isRu
                  ? 'Нет данных таймера'
                  : 'No timer recorded'}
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
                    title={`${row.label}: ${row.userSharePct}% (${formatDuration(
                      row.userSec,
                      isRu
                    )})`}
                  >
                    {row.userSharePct >= 10 ? `${row.userSharePct}%` : ''}
                  </button>
                ))
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                  {isRu
                    ? 'Сессия отправлена без активного таймера'
                    : 'Submitted without an active session timer'}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">
                {isRu
                  ? `Рекомендуемый баланс IELTS Task ${taskNumber} (%)`
                  : `Recommended IELTS Task ${taskNumber} Split (%)`}
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {recTotalMin} {isRu ? 'мин' : 'min'}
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
                  title={`${row.label}: ${row.recommendedSharePct}% (${formatDuration(
                    row.recommendedSec,
                    isRu
                  )})`}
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
                  {row.userSec > 0 ? formatDuration(row.userSec, isRu) : '—'}
                </span>
                <span className="text-xs text-slate-500">
                  {isRu ? 'норма' : 'target'}: {formatDuration(row.recommendedSec, isRu)}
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
