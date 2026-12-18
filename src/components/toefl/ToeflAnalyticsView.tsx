import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Brain, Clock, Target } from 'lucide-react';
import type { ToeflAnalyticsSummary } from '../../types/toefl';

interface ToeflAnalyticsViewProps {
  analytics: ToeflAnalyticsSummary;
}

export const ToeflAnalyticsView: React.FC<ToeflAnalyticsViewProps> = ({ analytics }) => {
  const { t } = useTranslation();

  const accuracyData = [
    { name: t('toefl.analytics.dimensions.recognition'), value: analytics.recognitionAccuracy },
    { name: t('toefl.analytics.dimensions.recall'), value: analytics.recallAccuracy },
    { name: t('toefl.analytics.dimensions.spelling'), value: analytics.spellingAccuracy },
    { name: t('toefl.analytics.dimensions.contextual'), value: analytics.contextualAccuracy },
  ];

  const stateCards = [
    { label: t('toefl.states.new'), count: analytics.newCount, tone: 'text-slate-300 border-white/10' },
    { label: t('toefl.states.learning'), count: analytics.learningCount, tone: 'text-amber-300 border-amber-400/25' },
    { label: t('toefl.states.recognized'), count: analytics.recognizedCount, tone: 'text-sky-300 border-sky-400/25' },
    { label: t('toefl.states.recalled'), count: analytics.recalledCount, tone: 'text-indigo-300 border-indigo-400/25' },
    { label: t('toefl.states.contextual'), count: analytics.contextualCount, tone: 'text-teal-300 border-teal-400/25' },
    { label: t('toefl.states.mastered'), count: analytics.masteredCount, tone: 'text-emerald-300 border-emerald-400/35' },
    { label: t('toefl.states.needs_revision'), count: analytics.needsRevisionCount, tone: 'text-rose-300 border-rose-400/35' },
  ];

  const weakestLabel = analytics.weakestDimension
    ? t(`toefl.analytics.dimensions.${analytics.weakestDimension}`, {
        defaultValue: analytics.weakestDimension,
      })
    : t('toefl.analytics.balanced');

  return (
    <div className="space-y-6">
      {/* KPI Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-slate-900/90 border border-white/10 p-4 space-y-1">
          <span className="text-xs text-slate-400 inline-flex items-center gap-1.5">
            <Target className="w-4 h-4 text-emerald-400" />
            {t('toefl.analytics.overallMastery')}
          </span>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-white">
            {analytics.overallMasteryPercent}%
          </p>
          <p className="text-xs text-slate-400 font-mono">
            {t('toefl.analytics.wordsMasteredRatio', {
              mastered: analytics.masteredCount,
              total: analytics.totalWords,
            })}
          </p>
        </div>

        <div className="rounded-2xl bg-slate-900/90 border border-white/10 p-4 space-y-1">
          <span className="text-xs text-slate-400 inline-flex items-center gap-1.5">
            <Brain className="w-4 h-4 text-cyan-400" />
            {t('toefl.analytics.retentionRate')}
          </span>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-cyan-300">
            {analytics.retentionRate}%
          </p>
          <p className="text-xs text-slate-400 font-mono">
            {t('toefl.analytics.wordsEncountered', { count: analytics.encounteredCount })}
          </p>
        </div>

        <div className="rounded-2xl bg-slate-900/90 border border-white/10 p-4 space-y-1">
          <span className="text-xs text-slate-400 inline-flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-amber-400" />
            {t('toefl.analytics.avgRecallSpeed')}
          </span>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-amber-300">
            {analytics.avgResponseMs > 0 ? `${(analytics.avgResponseMs / 1000).toFixed(1)}s` : '—'}
          </p>
          <p className="text-xs text-slate-400">{t('toefl.analytics.acrossDimensions')}</p>
        </div>

        <div className="rounded-2xl bg-slate-900/90 border border-white/10 p-4 space-y-1">
          <span className="text-xs text-slate-400 inline-flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-rose-400" />
            {t('toefl.analytics.focusPriority')}
          </span>
          <p className="text-xl font-extrabold text-rose-300 capitalize">
            {weakestLabel}
          </p>
          <p className="text-xs text-slate-400">
            {t('toefl.analytics.queuedForReview', { count: analytics.needsRevisionCount })}
          </p>
        </div>
      </div>

      {/* 7-Stage Mastery Pipeline */}
      <div className="rounded-3xl bg-slate-900/90 border border-white/10 p-5 space-y-3">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
          {t('toefl.analytics.pipelineTitle')}
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {stateCards.map((st) => (
            <div key={st.label} className={`rounded-2xl bg-slate-950/70 border p-3 ${st.tone}`}>
              <span className="text-[11px] font-medium block text-slate-400">{st.label}</span>
              <span className="text-xl font-extrabold font-mono tabular-nums mt-0.5 block">
                {st.count}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-3xl bg-slate-900/90 border border-white/10 p-5 space-y-3">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
            {t('toefl.analytics.accuracyByDimTitle')}
          </h3>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={accuracyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Bar dataKey="value" fill="#22d3ee" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-3xl bg-slate-900/90 border border-white/10 p-5 space-y-3">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
            {t('toefl.analytics.trendChartTitle')}
          </h3>
          {analytics.history.length > 0 ? (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.history}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid rgba(255,255,255,0.15)',
                      borderRadius: '12px',
                      color: '#f8fafc',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="accuracy"
                    stroke="#34d399"
                    strokeWidth={2.5}
                    name={t('toefl.analytics.accuracySeries')}
                  />
                  <Line
                    type="monotone"
                    dataKey="encountered"
                    stroke="#38bdf8"
                    strokeWidth={2.5}
                    name={t('toefl.analytics.encounteredSeries')}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-60 flex items-center justify-center text-sm text-slate-400">
              {t('toefl.analytics.emptyTrend')}
            </div>
          )}
        </div>
      </div>

      {/* 18-Region Mastery Heatmap */}
      <div className="rounded-3xl bg-slate-900/90 border border-white/10 p-5 space-y-3">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
          {t('toefl.analytics.regionBreakdownTitle')}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {analytics.regionBreakdown.map((reg) => {
            const pct = reg.total > 0 ? Math.round((reg.mastered / reg.total) * 100) : 0;
            return (
              <div
                key={reg.regionIndex}
                className="rounded-2xl bg-slate-950/75 border border-white/10 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-white truncate">
                    {t('toefl.analytics.regionMeta', { index: reg.regionIndex, topic: reg.topic })}
                  </span>
                  <span className="font-mono tabular-nums text-cyan-300 shrink-0">
                    {reg.mastered}/{reg.total}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] font-mono text-slate-400">
                  <span>{t('toefl.analytics.encounteredLabel', { count: reg.encountered })}</span>
                  {reg.needsRevision > 0 && (
                    <span className="text-rose-300">
                      {t('toefl.analytics.revisionLabel', { count: reg.needsRevision })}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
