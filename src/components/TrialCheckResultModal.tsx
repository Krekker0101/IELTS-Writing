import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Crown,
  Loader2,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { TrialCheckResult } from '../types/ielts';

interface TrialCheckResultModalProps {
  open: boolean;
  loading: boolean;
  error: string | null;
  result: TrialCheckResult | null;
  alreadyUsedNotice?: boolean;
  onboardingCompleted: boolean;
  onUnlockVip: () => void;
  onContinueOnboarding: () => void;
  onClose: () => void;
}

export const TrialCheckResultModal: React.FC<TrialCheckResultModalProps> = ({
  open,
  loading,
  error,
  result,
  alreadyUsedNotice = false,
  onboardingCompleted,
  onUnlockVip,
  onContinueOnboarding,
  onClose,
}) => {
  const { t } = useTranslation();
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs p-4 sm:p-6 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('trialModal.modalAria')}
    >
      <div className="bg-white border border-slate-200 rounded-3xl max-w-3xl w-full p-6 sm:p-8 space-y-6 shadow-xl my-auto">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--color-action-text)] inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#FF4B3A]" />
              {t('trialModal.kicker')}
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
              {loading
                ? t('trialModal.analyzingTitle')
                : result
                ? result.mode === 'writing'
                  ? t('trialModal.resultTitleWriting')
                  : t('trialModal.resultTitleSpeaking')
                : t('trialModal.defaultTitle')}
            </h2>
          </div>
          {!loading && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('trialModal.closeAria')}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {loading && (
          <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="w-8 h-8 animate-spin text-[#FF4B3A]" />
            <p className="text-sm font-medium text-slate-800">
              {t('trialModal.analyzingSub')}
            </p>
            <p className="text-xs text-slate-500">
              {t('trialModal.analyzingWait')}
            </p>
          </div>
        )}

        {!loading && error && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-xs text-amber-950">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">{error}</p>
              {alreadyUsedNotice && (
                <p className="text-amber-800">{t('trialModal.alreadyUsedSub')}</p>
              )}
            </div>
          </div>
        )}

        {!loading && result && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
              <div className="md:col-span-4 rounded-2xl bg-slate-900 text-white p-5 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                    {t('trialModal.overallLabel')}
                  </p>
                  <p className="text-4xl font-bold font-mono tabular-nums mt-1">
                    {result.overallBand.toFixed(1)}
                  </p>
                  <p className="text-xs text-slate-300 font-mono tabular-nums mt-1">
                    {t('trialModal.rangeWords', {
                      low: result.bandLow.toFixed(1),
                      high: result.bandHigh.toFixed(1),
                      words: result.wordCount,
                    })}
                  </p>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{result.summaryTeaser}</p>
              </div>

              <div className="md:col-span-8 rounded-2xl border border-slate-200 bg-slate-50 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    {t('trialModal.top2Header')}
                  </h3>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {t('trialModal.totalIssuesFound', { count: result.totalErrorsFound })}
                  </span>
                </div>

                {result.topTwoErrors.length > 0 ? (
                  <div className="space-y-2.5">
                    {result.topTwoErrors.slice(0, 2).map((errItem, idx) => (
                      <div
                        key={`${errItem.originalPhrase}-${idx}`}
                        className="rounded-xl bg-white border border-slate-200 p-3.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[var(--color-action-text)]">
                            {t('trialModal.errorNumber', {
                              num: idx + 1,
                              category: errItem.category,
                            })}
                          </span>
                        </div>
                        <p className="text-xs text-slate-900">
                          <span className="line-through text-red-700">{errItem.originalPhrase}</span>
                          {' → '}
                          <span className="font-semibold text-emerald-700">{errItem.correction}</span>
                        </p>
                        <p className="text-xs text-slate-600 leading-relaxed">{errItem.explanation}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl bg-white border border-slate-200 p-4 text-xs text-slate-700 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{t('trialModal.noGrossErrors')}</span>
                  </div>
                )}
              </div>
            </div>

            {result.isVipUnlocked && result.criteriaBreakdown ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-emerald-950 inline-flex items-center gap-1.5">
                    <Crown className="w-4 h-4 text-emerald-700" />
                    {t('trialModal.vipActiveTitle')}
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {result.criteriaBreakdown.map((c) => (
                    <div key={c.name} className="rounded-xl bg-white border border-emerald-200 p-3.5 space-y-1">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                        <span>{c.name}</span>
                        <span className="font-mono tabular-nums text-emerald-700">
                          {c.band.toFixed(1)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{c.explanation}</p>
                    </div>
                  ))}
                </div>
                {result.actionPlanSteps && result.actionPlanSteps.length > 0 && (
                  <div className="rounded-xl bg-white border border-emerald-200 p-4 space-y-2">
                    <p className="text-xs font-bold text-slate-900">
                      {t('trialModal.vipActionStepsTitle')}
                    </p>
                    <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                      {result.actionPlanSteps.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <div className="relative rounded-2xl border border-slate-200 bg-slate-50 p-5 overflow-hidden">
                <div
                  className="space-y-4 blur-[5px] select-none pointer-events-none opacity-80"
                  aria-hidden="true"
                >
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {(result.lockedPreview.criteriaNames.length > 0
                      ? result.lockedPreview.criteriaNames
                      : [
                          'Task Response',
                          'Coherence & Cohesion',
                          'Lexical Resource',
                          'Grammatical Range',
                        ]
                    ).map((crit, idx) => (
                      <div key={crit} className="rounded-xl bg-white border border-slate-200 p-3">
                        <p className="text-[11px] font-semibold text-slate-500">{crit}</p>
                        <p className="text-lg font-bold font-mono text-slate-900 mt-1">
                          {(Math.max(5.5, result.overallBand - (idx % 2 === 0 ? 0.5 : 0))).toFixed(1)}
                        </p>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-1.5 text-xs text-slate-700">
                    <p className="font-bold">{t('trialModal.lockedPreviewHeading')}</p>
                    <p>{t('trialModal.lockedPreviewStep1')}</p>
                    <p>{t('trialModal.lockedPreviewStep2')}</p>
                  </div>
                </div>

                <div className="relative sm:absolute sm:inset-0 flex items-center justify-center mt-4 sm:mt-0 sm:bg-white/45 sm:backdrop-blur-[1px] sm:p-4">
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 max-w-md w-full shadow-lg text-center space-y-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
                      <Lock className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-bold text-slate-900">
                      {t('trialModal.lockedHeading')}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {t('trialModal.lockedDescFull', {
                        steps: result.lockedPreview.hiddenPlanStepsCount,
                      })}
                    </p>
                    <button
                      type="button"
                      onClick={onUnlockVip}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-xl transition-colors cursor-pointer"
                    >
                      <Crown className="w-4 h-4 text-amber-200" />
                      {t('trialModal.unlockVipCta')}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {!loading && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <span className="text-xs text-slate-500">
              {t('trialModal.footerNote')}
            </span>
            <div className="flex items-center gap-2.5">
              {!onboardingCompleted && (
                <button
                  type="button"
                  onClick={onContinueOnboarding}
                  className="px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer whitespace-nowrap"
                >
                  {t('trialModal.goDiagnosticBtn')}
                </button>
              )}
              {onboardingCompleted && (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer whitespace-nowrap"
                >
                  {t('common.close')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
