import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, AlertTriangle, CheckCircle2, Loader2, Scale } from 'lucide-react';
import type {
  ExaminerComparisonReport,
  Submission,
  TaskEvaluation,
  TaskNumber,
} from '../types/ielts';
import { authorizedFetch } from '../utils/apiFetch';
import { VipUpgradePrompt } from './SubscriptionPricingView';

interface ExaminerComparisonPanelProps {
  submissionId: string;
  taskNumber: TaskNumber;
  primaryEval: TaskEvaluation;
  secondaryEval?: TaskEvaluation;
  comparisonReport?: ExaminerComparisonReport;
  onSubmissionUpdated: (updated: Submission) => void;
  hasVipAccess?: boolean;
  onOpenPricing?: () => void;
}

export const ExaminerComparisonPanel: React.FC<ExaminerComparisonPanelProps> = ({
  submissionId,
  taskNumber,
  primaryEval,
  secondaryEval,
  comparisonReport,
  onSubmissionUpdated,
  hasVipAccess = true,
  onOpenPricing,
}) => {
  const { t } = useTranslation();
  const [isRunning, setIsRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentEngine = primaryEval.engineUsed ?? 'external_ai';
  const missingEngine: 'internal' | 'external' =
    currentEngine === 'internal' ? 'external' : 'internal';

  const handleRunMissingEngine = async () => {
    if (!hasVipAccess) {
      onOpenPricing?.();
      return;
    }
    setErrorMsg(null);
    setIsRunning(true);
    try {
      const res = await authorizedFetch(`/api/submissions/${submissionId}/run-secondary-engine`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskNumber,
          targetEngine: missingEngine,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 403 && data?.code === 'VIP_REQUIRED') {
          onOpenPricing?.();
          return;
        }
        throw new Error(data.error || t('examinerCompare.runError'));
      }
      onSubmissionUpdated(data.submission as Submission);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : t('examinerCompare.runErrorFallback')
      );
    } finally {
      setIsRunning(false);
    }
  };

  if (!comparisonReport || !secondaryEval) {
    if (!hasVipAccess) {
      return (
        <VipUpgradePrompt
          featureTitle={t('examinerCompare.vipTitle')}
          featureDescription={t('examinerCompare.vipDesc')}
          highlights={
            t('examinerCompare.vipHighlights', { returnObjects: true }) as string[]
          }
          onOpenPricing={() => onOpenPricing?.()}
        />
      );
    }

    return (
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Scale className="w-4 h-4 text-blue-700" />
              {t('examinerCompare.kicker')}
            </div>
            <h2 className="text-lg font-semibold text-slate-900 mt-1">
              {t('examinerCompare.title')}
            </h2>
            <p className="text-xs text-slate-600 mt-1 max-w-2xl">
              {t('examinerCompare.introPre')}
              <span className="font-semibold text-slate-800">
                {currentEngine === 'internal' ? 'Internal IELTS Examiner' : 'External AI Examiner'}
              </span>
              {t('examinerCompare.introMid')}
              <span className="font-semibold text-slate-800">
                {missingEngine === 'external' ? 'External AI Examiner' : 'Internal IELTS Examiner'}
              </span>
              {t('examinerCompare.introPost')}
            </p>
          </div>

          <button
            type="button"
            onClick={handleRunMissingEngine}
            disabled={isRunning}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            {isRunning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {t('examinerCompare.running')}
              </>
            ) : (
              <>
                <Scale className="w-3.5 h-3.5" />
                {missingEngine === 'external'
                  ? t('examinerCompare.compareWithExternal')
                  : t('examinerCompare.compareWithInternal')}
              </>
            )}
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t('examinerCompare.reportKicker')}
          </p>
          <h2 className="text-xl font-semibold text-slate-900 mt-1">
            {t('examinerCompare.reportTitle')}
          </h2>
          <p className="text-xs text-slate-600 mt-1">{comparisonReport.confidenceSummary}</p>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="px-4 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-right">
            <p className="text-[11px] text-slate-500">Internal Examiner</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-slate-900">
              {comparisonReport.overallInternal.toFixed(1)}
            </p>
          </div>
          <div className="px-4 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-right">
            <p className="text-[11px] text-slate-500">External AI</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-blue-700">
              {comparisonReport.overallExternal.toFixed(1)}
            </p>
          </div>
        </div>
      </div>

      {/* Criteria Comparison Table */}
      <div className="overflow-x-auto border border-slate-200 rounded-lg">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <th className="text-left py-2.5 px-4 font-semibold">{t('examinerCompare.colCriterion')}</th>
              <th className="text-right py-2.5 px-4 font-semibold">{t('examinerCompare.colInternal')}</th>
              <th className="text-right py-2.5 px-4 font-semibold">{t('examinerCompare.colExternal')}</th>
              <th className="text-right py-2.5 px-4 font-semibold">{t('examinerCompare.colDiff')}</th>
              <th className="text-left py-2.5 px-4 font-semibold">{t('examinerCompare.colExplanation')}</th>
            </tr>
          </thead>
          <tbody>
            {comparisonReport.criteriaRows.map((row) => (
              <tr key={row.criterion} className="border-b border-slate-100 last:border-0">
                <td className="py-2.5 px-4 font-medium text-slate-900">{row.criterion}</td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800">
                  {row.internalBand.toFixed(1)}
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-blue-700 font-semibold">
                  {row.externalBand.toFixed(1)}
                </td>
                <td
                  className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                    Math.abs(row.diff) >= 1.0
                      ? 'text-red-700'
                      : Math.abs(row.diff) >= 0.5
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {row.diff > 0 ? `+${row.diff.toFixed(1)}` : row.diff.toFixed(1)}
                </td>
                <td className="py-2.5 px-4 text-slate-600">{row.explanation}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Agreements & Disagreements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-4 rounded-lg bg-emerald-50/50 border border-emerald-200 space-y-2">
          <p className="text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            {t('examinerCompare.agreementsTitle', { count: comparisonReport.agreements.length })}
          </p>
          {comparisonReport.agreements.length === 0 ? (
            <p className="text-xs text-emerald-800/80">{t('examinerCompare.agreementsEmpty')}</p>
          ) : (
            <ul className="space-y-1.5 text-xs text-emerald-900 list-disc pl-4">
              {comparisonReport.agreements.map((ag, i) => (
                <li key={i}>{ag}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="p-4 rounded-lg bg-amber-50/50 border border-amber-200 space-y-2.5">
          <p className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-700" />
            {t('examinerCompare.disagreementsTitle', { count: comparisonReport.disagreements.length })}
          </p>
          {comparisonReport.disagreements.length === 0 ? (
            <p className="text-xs text-amber-800">{t('examinerCompare.disagreementsEmpty')}</p>
          ) : (
            <div className="space-y-2.5">
              {comparisonReport.disagreements.map((d, i) => (
                <div key={i} className="p-3 rounded-lg bg-white border border-amber-200 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{d.topic}</span>
                    {d.needsHumanReview && (
                      <span className="text-[11px] font-semibold text-red-700">
                        {t('examinerCompare.humanReviewBadge')}
                      </span>
                    )}
                  </div>
                  <p className="text-slate-700">
                    Internal: <span className="font-medium">{d.internalView}</span> · External AI:{' '}
                    <span className="font-medium">{d.externalView}</span>
                  </p>
                  <p className="text-slate-600">{d.reason}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Shared vs Unique Error Findings */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2">
          <p className="font-semibold text-slate-900">
            {t('examinerCompare.sharedErrorsTitle', { count: comparisonReport.sharedErrors.length })}
          </p>
          {comparisonReport.sharedErrors.length === 0 ? (
            <p className="text-slate-500">{t('examinerCompare.sharedErrorsEmpty')}</p>
          ) : (
            <ul className="space-y-1 text-slate-700 list-disc pl-4">
              {comparisonReport.sharedErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2">
          <p className="font-semibold text-slate-900">
            {t('examinerCompare.internalOnlyTitle', {
              count: comparisonReport.internalOnlyErrors.length,
            })}
          </p>
          {comparisonReport.internalOnlyErrors.length === 0 ? (
            <p className="text-slate-500">{t('examinerCompare.uniqueEmpty')}</p>
          ) : (
            <ul className="space-y-1 text-slate-700 list-disc pl-4">
              {comparisonReport.internalOnlyErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2">
          <p className="font-semibold text-slate-900">
            {t('examinerCompare.externalOnlyTitle', {
              count: comparisonReport.externalOnlyErrors.length,
            })}
          </p>
          {comparisonReport.externalOnlyErrors.length === 0 ? (
            <p className="text-slate-500">{t('examinerCompare.uniqueEmpty')}</p>
          ) : (
            <ul className="space-y-1 text-slate-700 list-disc pl-4">
              {comparisonReport.externalOnlyErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {comparisonReport.humanReviewRecommendations.length > 0 && (
        <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
          <p className="font-semibold text-slate-900">{t('examinerCompare.recommendationsTitle')}</p>
          <ul className="list-disc pl-4 space-y-1">
            {comparisonReport.humanReviewRecommendations.map((rec, i) => (
              <li key={i}>{rec}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
