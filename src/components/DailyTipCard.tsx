import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Lightbulb,
  RefreshCw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { DailyTip, ErrorJournalEntry } from '../types/ielts';
import type { AppRoute } from './SidebarNav';
import { toIsoDateLocal } from '../utils/localStudyPlan';
import { authorizedFetch } from '../utils/apiFetch';

interface DailyTipCardProps {
  dailyTip: DailyTip | null;
  errorJournal: ErrorJournalEntry[];
  feedbackLanguage?: 'ru' | 'en';
  onDailyTipUpdated: (tip: DailyTip) => void;
  onNavigate: (route: AppRoute) => void;
}

export const DailyTipCard: React.FC<DailyTipCardProps> = ({
  dailyTip,
  errorJournal,
  feedbackLanguage = 'ru',
  onDailyTipUpdated,
  onNavigate,
}) => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const autoAttemptedKeyRef = useRef<string | null>(null);

  const todayIso = toIsoDateLocal(new Date());
  const errorCountSnapshot = useMemo(
    () => errorJournal.reduce((sum, entry) => sum + (entry.occurrences || 0), 0),
    [errorJournal]
  );

  const isTipFresh = Boolean(
    dailyTip &&
      dailyTip.dateIso === todayIso &&
      dailyTip.language === feedbackLanguage &&
      dailyTip.errorCountSnapshot === errorCountSnapshot
  );

  const fetchDailyTip = async (forceRefresh: boolean) => {
    if (errorJournal.length === 0) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await authorizedFetch('/api/daily-tip/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forceRefresh, dateIso: todayIso }),
      });
      const payload = (await res.json()) as { dailyTip?: DailyTip; error?: string };
      if (!res.ok || !payload.dailyTip) {
        throw new Error(payload.error || t('dailyTip.fetchErr'));
      }
      onDailyTipUpdated(payload.dailyTip);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('dailyTip.apiErr'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (errorJournal.length === 0) return;
    if (isTipFresh) return;

    const attemptKey = `${todayIso}::${feedbackLanguage}::${errorCountSnapshot}`;
    if (autoAttemptedKeyRef.current === attemptKey) return;
    autoAttemptedKeyRef.current = attemptKey;

    void fetchDailyTip(false);
  }, [errorJournal.length, isTipFresh, todayIso, feedbackLanguage, errorCountSnapshot]);

  if (errorJournal.length === 0) {
    return (
      <section
        aria-label={t('dailyTip.ariaLabel')}
        className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 liquid-glass-interactive"
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <Lightbulb className="w-5 h-5 text-amber-500" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-500">{t('dailyTip.emptyKicker')}</p>
            <h2 className="text-base font-bold text-slate-900 mt-0.5">
              {t('dailyTip.emptyTitle')}
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              {t('dailyTip.emptyDesc')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('practice2')}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {t('dailyTip.emptyCta')}
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </section>
    );
  }

  return (
    <section
      aria-label={t('dailyTip.ariaLabel')}
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 liquid-glass-interactive"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FF4B3A] text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-700">{t('dailyTip.aiTipLabel')}</span>
              <span aria-hidden="true">·</span>
              <span>{t('dailyTip.basedOnJournal')}</span>
              {dailyTip?.focusRule && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-blue-700 font-medium">{dailyTip.focusRule}</span>
                </>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 mt-0.5 leading-snug">
              {loading && !dailyTip
                ? t('dailyTip.generating')
                : dailyTip?.title ?? t('dailyTip.defaultTitle')}
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void fetchDailyTip(true)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? t('dailyTip.updating') : t('dailyTip.refreshBtn')}
        </button>
      </div>

      {errorMsg && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => void fetchDailyTip(true)}
            disabled={loading}
            className="font-semibold text-red-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer text-left sm:text-right"
          >
            {t('common.retry')}
          </button>
        </div>
      )}

      {loading && !dailyTip && (
        <div className="space-y-2.5 animate-pulse" aria-hidden="true">
          <div className="h-3.5 bg-slate-100 rounded w-5/6" />
          <div className="h-3.5 bg-slate-100 rounded w-2/3" />
          <div className="h-14 bg-slate-50 rounded-xl w-full border border-slate-100" />
        </div>
      )}

      {dailyTip && (
        <>
          <p className="text-sm text-slate-700 leading-relaxed">{dailyTip.tip}</p>

          {(dailyTip.wrongExample || dailyTip.rightExample) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {dailyTip.wrongExample && (
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-red-700">
                    <XCircle className="w-3.5 h-3.5" />
                    {t('dailyTip.commonMistake')}
                  </span>
                  <p className="text-sm text-slate-800 font-medium">
                    «{dailyTip.wrongExample}»
                  </p>
                </div>
              )}

              {dailyTip.rightExample && (
                <div className="rounded-xl bg-emerald-50/60 border border-emerald-200/80 px-4 py-3 space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t('dailyTip.accurateOption')}
                  </span>
                  <p className="text-sm text-slate-900 font-semibold">
                    «{dailyTip.rightExample}»
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-600">
              <span className="font-semibold text-slate-900">{t('dailyTip.todayStepLabel')}</span>
              {dailyTip.practiceAction}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('progress')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('dailyTip.errorDrillsBtn')}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </>
      )}
    </section>
  );
};
