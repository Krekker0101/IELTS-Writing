import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Compass,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  IeltsFormat,
  UiLanguageCode,
  WritingOutlineCoachPayload,
  WritingTask,
} from '../types/ielts';
import { authorizedFetch } from '../utils/apiFetch';
import { normalizeUiLanguage } from '../i18n';

interface PreWritingOutlineCoachProps {
  task: WritingTask;
  format: IeltsFormat;
  currentText: string;
  paragraphsCount: number;
  onInsertText: (snippet: string, asParagraph?: boolean) => void;
  onClose: () => void;
}

export const PreWritingOutlineCoach: React.FC<PreWritingOutlineCoachProps> = ({
  task,
  format,
  currentText,
  paragraphsCount,
  onInsertText,
  onClose,
}) => {
  const { t, i18n } = useTranslation();
  const uiLanguage: UiLanguageCode = normalizeUiLanguage(i18n.language);

  const cacheRef = useRef<Map<string, WritingOutlineCoachPayload>>(new Map());
  const cacheKey = `${task.id}:${task.taskNumber}:${uiLanguage}`;

  const [coach, setCoach] = useState<WritingOutlineCoachPayload | null>(() => {
    return cacheRef.current.get(cacheKey) ?? null;
  });
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'outline' | 'drills'>('outline');
  const [flashedId, setFlashedId] = useState<string | null>(null);

  // Store drill choices keyed by task cacheKey + drill.id
  const [answersByKey, setAnswersByKey] = useState<Record<string, Record<string, number>>>({});
  const currentAnswers = answersByKey[cacheKey] ?? {};

  const fetchCoach = useCallback(
    async (forceRefresh = false) => {
      if (!forceRefresh) {
        const cached = cacheRef.current.get(cacheKey);
        if (cached) {
          setCoach(cached);
          setErrorMsg(null);
          return;
        }
      }

      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await authorizedFetch('/api/writing/outline-coach', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            taskId: task.id,
            taskNumber: task.taskNumber,
            format,
            taskType: task.taskType,
            promptText: task.promptText,
            uiLanguage,
            currentDraftText: currentText.slice(0, 1200),
            useAi: true,
          }),
        });
        const data = (await res.json().catch(() => null)) as {
          coach?: WritingOutlineCoachPayload;
          error?: string;
        } | null;
        if (!res.ok || !data?.coach) {
          throw new Error(data?.error || 'Request failed');
        }
        cacheRef.current.set(cacheKey, data.coach);
        setCoach(data.coach);
      } catch {
        setErrorMsg(t('outlineCoach.errorText'));
      } finally {
        setLoading(false);
      }
    },
    [cacheKey, task.id, task.taskNumber, task.taskType, task.promptText, format, uiLanguage, currentText, t]
  );

  useEffect(() => {
    const cached = cacheRef.current.get(cacheKey);
    if (cached) {
      setCoach(cached);
      setErrorMsg(null);
    } else {
      void fetchCoach(false);
    }
    // Intentionally omit currentText from deps so typing does not auto-refetch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  const handleInsert = (id: string, snippet: string, asParagraph = true) => {
    onInsertText(snippet, asParagraph);
    setFlashedId(id);
    setTimeout(() => {
      setFlashedId((cur) => (cur === id ? null : cur));
    }, 1400);
  };

  const drillStats = useMemo(() => {
    const drills = coach?.drills ?? [];
    let done = 0;
    let score = 0;
    for (const d of drills) {
      const picked = currentAnswers[d.id];
      if (typeof picked === 'number') {
        done += 1;
        if (picked === d.correctIndex) score += 1;
      }
    }
    return { done, total: drills.length || 3, score };
  }, [coach?.drills, currentAnswers]);

  const plannedParagraphs = coach?.paragraphPlan.length ?? (task.taskNumber === 1 ? 4 : 4);

  return (
    <section
      aria-label={t('outlineCoach.title')}
      className="bg-white/95 border border-slate-200 rounded-xl shadow-xs overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 sm:px-5 py-3 border-b border-slate-200/80 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#FF4B3A] shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 truncate">
              {t('outlineCoach.title')}
            </h3>
          </div>
          <p className="text-xs text-slate-600 mt-0.5 truncate">
            Task {task.taskNumber} · {task.taskType} ·{' '}
            {coach?.sourceEngine === 'external_ai'
              ? t('outlineCoach.engineAi')
              : t('outlineCoach.engineLocal')}{' '}
            ·{' '}
            {t('outlineCoach.paragraphsProgress', {
              written: paragraphsCount,
              planned: plannedParagraphs,
            })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="tablist"
            aria-label={t('outlineCoach.title')}
            className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 border border-slate-200"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'outline'}
              onClick={() => setActiveTab('outline')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'outline'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('outlineCoach.tabOutline')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'drills'}
              onClick={() => setActiveTab('drills')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'drills'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('outlineCoach.tabDrills', { done: drillStats.done })}
            </button>
          </div>

          <button
            type="button"
            onClick={() => void fetchCoach(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-blue-700" />
            )}
            <span>{loading ? t('outlineCoach.refreshingBtn') : t('outlineCoach.refreshAiBtn')}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('outlineCoach.closeBtn')}
            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('outlineCoach.closeBtn')}</span>
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-4 sm:p-5 space-y-4">
        {errorMsg && (
          <div className="flex items-center gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {loading && !coach ? (
          <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs text-slate-600">
            <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
            <span>{t('outlineCoach.loadingText')}</span>
          </div>
        ) : coach ? (
          activeTab === 'outline' ? (
            <div className="space-y-4">
              {/* Strategy + Thesis Frame */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
                <div className="lg:col-span-5 p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                    {t('outlineCoach.strategyLabel')}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
                    {coach.strategySummary}
                  </p>
                </div>

                <div className="lg:col-span-7 p-3.5 rounded-xl bg-blue-50/50 border border-blue-200/80 flex flex-col justify-between gap-2.5">
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-blue-900">
                      {t('outlineCoach.thesisLabel')}
                    </p>
                    <p className="text-xs sm:text-sm font-medium text-slate-900 leading-relaxed">
                      “{coach.thesisStarterEn}”
                    </p>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleInsert('thesis', coach.thesisStarterEn, true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {flashedId === 'thesis' ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>{t('outlineCoach.insertedFlash')}</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          <span>{t('outlineCoach.insertBtn')}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Paragraph Roadmap */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-800">
                  {t('outlineCoach.paragraphChecklistTitle')}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                  {coach.paragraphPlan.map((slot, idx) => {
                    const drafted = paragraphsCount > idx;
                    return (
                      <div
                        key={slot.id}
                        className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 ${
                          drafted
                            ? 'bg-emerald-50/40 border-emerald-200'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                              <CheckCircle2
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  drafted ? 'text-emerald-700' : 'text-slate-300'
                                }`}
                              />
                              {slot.role}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-slate-600 shrink-0">
                              {slot.targetWords} ·{' '}
                              <span
                                className={
                                  drafted ? 'text-emerald-700 font-semibold' : 'text-slate-500'
                                }
                              >
                                {drafted
                                  ? t('outlineCoach.slotReady')
                                  : t('outlineCoach.slotPending')}
                              </span>
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 leading-snug">{slot.coachingNote}</p>
                          <p className="text-[11px] font-medium text-slate-900 bg-slate-50 border border-slate-200/80 rounded-lg p-2 leading-snug">
                            {slot.starterFrameEn}
                          </p>
                        </div>

                        <div className="space-y-2 pt-1 border-t border-slate-100">
                          <p className="text-[11px] text-slate-600 leading-snug">
                            <span className="font-semibold text-slate-700">
                              {t('outlineCoach.connectorsLabel')}{' '}
                            </span>
                            {slot.keyConnectors.join(' · ')}
                          </p>
                          <button
                            type="button"
                            onClick={() => handleInsert(slot.id, slot.starterFrameEn, true)}
                            className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
                          >
                            {flashedId === slot.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                                <span className="text-emerald-800">
                                  {t('outlineCoach.insertedFlash')}
                                </span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-3.5 h-3.5 text-blue-700" />
                                <span>{t('outlineCoach.insertBtn')}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Band 8 Lexis Upgrades */}
              {coach.band8Lexis.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    <span>{t('outlineCoach.lexisTitle')}</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {coach.band8Lexis.map((item, i) => {
                      const lexId = `lex-${i}`;
                      return (
                        <button
                          key={lexId}
                          type="button"
                          onClick={() => handleInsert(lexId, item.phraseEn, false)}
                          className="text-left p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-blue-50/70 hover:border-blue-300 transition-colors cursor-pointer space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900">
                              {item.phraseEn}
                            </span>
                            {flashedId === lexId ? (
                              <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            ) : (
                              <Plus className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 leading-snug">
                            {item.usageNote}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-700">{t('outlineCoach.drillsIntro')}</p>
                {drillStats.done === drillStats.total && (
                  <span className="text-xs font-semibold text-emerald-800">
                    {t('outlineCoach.summaryAllDone', {
                      done: drillStats.done,
                      score: drillStats.score,
                    })}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                {coach.drills.map((drill) => {
                  const picked = currentAnswers[drill.id];
                  const answered = typeof picked === 'number';
                  const isCorrect = answered && picked === drill.correctIndex;

                  return (
                    <div
                      key={drill.id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-white flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2.5">
                        <p className="text-[11px] font-bold text-slate-700">
                          {drill.focusCriterion} · {drill.calqueWarning}
                        </p>

                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                          <span className="font-semibold text-slate-500 block text-[11px] mb-0.5">
                            {t('outlineCoach.weakSentenceLabel')}
                          </span>
                          <span className="underline decoration-amber-500/70 decoration-wavy underline-offset-2">
                            {drill.weakSentenceEn}
                          </span>
                        </div>

                        <div className="space-y-1.5">
                          {drill.options.map((opt, idx) => {
                            const selected = picked === idx;
                            const correctOpt = idx === drill.correctIndex;

                            let optionCls =
                              'border-slate-200 bg-white text-slate-800 hover:bg-slate-50';
                            if (answered) {
                              if (correctOpt) {
                                optionCls =
                                  'border-emerald-400 bg-emerald-50 text-emerald-950 font-medium';
                              } else if (selected && !correctOpt) {
                                optionCls = 'border-red-300 bg-red-50 text-red-900';
                              } else {
                                optionCls = 'border-slate-200 bg-slate-50/50 text-slate-500';
                              }
                            }

                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() =>
                                  setAnswersByKey((prev) => ({
                                    ...prev,
                                    [cacheKey]: {
                                      ...(prev[cacheKey] ?? {}),
                                      [drill.id]: idx,
                                    },
                                  }))
                                }
                                className={`w-full text-left px-3 py-2 rounded-lg border text-xs leading-snug transition-colors cursor-pointer flex items-start gap-2 ${optionCls}`}
                              >
                                {answered && correctOpt ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                                ) : answered && selected && !correctOpt ? (
                                  <XCircle className="w-3.5 h-3.5 text-red-700 shrink-0 mt-0.5" />
                                ) : (
                                  <span className="font-mono text-[11px] font-bold text-slate-400 shrink-0 mt-0.5">
                                    {String.fromCharCode(65 + idx)}.
                                  </span>
                                )}
                                <span>{opt}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {answered && (
                        <div className="pt-2.5 border-t border-slate-100 space-y-2">
                          <div
                            className={`flex items-center gap-1.5 text-xs font-bold ${
                              isCorrect ? 'text-emerald-800' : 'text-red-800'
                            }`}
                          >
                            {isCorrect ? (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>
                              {isCorrect
                                ? t('outlineCoach.correctBadge')
                                : t('outlineCoach.wrongBadge')}
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 leading-relaxed">
                            {drill.explanation}
                          </p>
                          <button
                            type="button"
                            onClick={() => handleInsert(drill.id, drill.insertPhraseEn, false)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer whitespace-nowrap"
                          >
                            {flashedId === drill.id ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>{t('outlineCoach.insertedFlash')}</span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-3.5 h-3.5" />
                                <span>
                                  {t('outlineCoach.insertPhraseBtn')}: “{drill.insertPhraseEn}”
                                </span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )
        ) : null}
      </div>
    </section>
  );
};
