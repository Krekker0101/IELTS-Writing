import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Play,
  ShieldAlert,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import type {
  SpeakingEvaluation,
  SpeakingSessionRecord,
  SpeakingTurnAnnotation,
  UserProfile,
} from '../types/ielts';
import { authorizedFetch } from '../utils/apiFetch';
import { getIntlLocale } from '../i18n';

interface SpeakingReportViewProps {
  session: SpeakingSessionRecord;
  userProfile: UserProfile;
  onBack: () => void;
}

function formatSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface HighlightSegment {
  text: string;
  annotation?: SpeakingTurnAnnotation;
}

function splitTranscriptWithAnnotations(
  transcript: string,
  annotations: SpeakingTurnAnnotation[]
): HighlightSegment[] {
  if (!transcript || annotations.length === 0) {
    return [{ text: transcript }];
  }

  const lower = transcript.toLowerCase();
  const spans: Array<{ start: number; end: number; ann: SpeakingTurnAnnotation }> = [];

  for (const ann of annotations) {
    const phrase = (ann.wordOrPhrase || '').trim();
    if (!phrase || phrase.length < 2) continue;
    let searchFrom = 0;
    let matchedStart = -1;
    while (searchFrom < lower.length) {
      const idx = lower.indexOf(phrase.toLowerCase(), searchFrom);
      if (idx === -1) break;
      const idxEnd = idx + phrase.length;
      const overlaps = spans.some((s) => idx < s.end && idxEnd > s.start);
      if (!overlaps) {
        matchedStart = idx;
        break;
      }
      searchFrom = idx + 1;
    }
    if (matchedStart >= 0) {
      spans.push({ start: matchedStart, end: matchedStart + phrase.length, ann });
    }
  }

  if (spans.length === 0) {
    return [{ text: transcript }];
  }

  spans.sort((a, b) => a.start - b.start);
  const segments: HighlightSegment[] = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.start > cursor) {
      segments.push({ text: transcript.slice(cursor, span.start) });
    }
    segments.push({
      text: transcript.slice(span.start, span.end),
      annotation: span.ann,
    });
    cursor = span.end;
  }
  if (cursor < transcript.length) {
    segments.push({ text: transcript.slice(cursor) });
  }
  return segments;
}

export const SpeakingReportView: React.FC<SpeakingReportViewProps> = ({
  session,
  userProfile,
  onBack,
}) => {
  const { t, i18n } = useTranslation();
  const intlLocale = getIntlLocale(i18n.resolvedLanguage || i18n.language || userProfile.uiLanguage);
  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({});
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const [drillPlayingId, setDrillPlayingId] = useState<string | null>(null);
  const [improvedTtsSpeed, setImprovedTtsSpeed] = useState<number | null>(null);
  const [improvedTtsLoading, setImprovedTtsLoading] = useState(false);
  const [improvedEvalOverride, setImprovedEvalOverride] = useState<SpeakingEvaluation | null>(null);
  const [improvingLoading, setImprovingLoading] = useState(false);
  const [improveError, setImproveError] = useState('');
  const [activeAnnotationId, setActiveAnnotationId] = useState<string | null>(null);
  const [resolvedAudioUrls, setResolvedAudioUrls] = useState<Record<string, string>>({});
  const [audioLoadingIds, setAudioLoadingIds] = useState<Record<string, boolean>>({});
  const [audioErrorIds, setAudioErrorIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setImprovedEvalOverride(null);
    setImproveError('');
    setActiveAnnotationId(null);
  }, [session.id]);

  useEffect(() => {
    return () => {
      if (ttsAudioRef.current) {
        ttsAudioRef.current.pause();
        ttsAudioRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const createdBlobUrls: string[] = [];

    const turnsWithPath = session.turns.filter(
      (t) => !t.audioDataUrl && Boolean(t.audioPath)
    );

    if (turnsWithPath.length === 0) {
      setResolvedAudioUrls({});
      setAudioLoadingIds({});
      setAudioErrorIds({});
      return;
    }

    const loadingMap: Record<string, boolean> = {};
    for (const t of turnsWithPath) {
      loadingMap[t.id] = true;
    }
    setAudioLoadingIds(loadingMap);
    setAudioErrorIds({});

    void Promise.all(
      turnsWithPath.map(async (turn) => {
        try {
          const res = await authorizedFetch(
            `/api/speaking/audio/${encodeURIComponent(session.id)}/${encodeURIComponent(turn.id)}`
          );
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const blob = await res.blob();
          const objectUrl = URL.createObjectURL(blob);
          createdBlobUrls.push(objectUrl);
          if (!cancelled) {
            setResolvedAudioUrls((prev) => ({ ...prev, [turn.id]: objectUrl }));
          }
        } catch {
          if (!cancelled) {
            setAudioErrorIds((prev) => ({ ...prev, [turn.id]: true }));
          }
        } finally {
          if (!cancelled) {
            setAudioLoadingIds((prev) => ({ ...prev, [turn.id]: false }));
          }
        }
      })
    );

    return () => {
      cancelled = true;
      for (const u of createdBlobUrls) {
        URL.revokeObjectURL(u);
      }
    };
  }, [session.id, session.turns]);

  const handleJumpToTime = (turnId: string, sec: number, speed = 1.0) => {
    const el = audioRefs.current[turnId];
    if (!el) return;
    el.playbackRate = speed;
    el.currentTime = Math.max(0, sec);
    el.play().catch(() => {});
  };

  const stopTtsAudio = () => {
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current = null;
    }
    setImprovedTtsSpeed(null);
    setDrillPlayingId(null);
  };

  const handlePlayModelPronunciation = async (annId: string, phrase: string) => {
    stopTtsAudio();
    setDrillPlayingId(annId);
    try {
      const res = await authorizedFetch('/api/speaking/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: phrase,
          voiceName: userProfile.coachVoice,
          mode: 'practice',
          persona: 'classic',
        }),
      });
      const data = await res.json();
      if (res.ok && data.audioBase64) {
        const audio = new Audio(`data:${data.mimeType};base64,${data.audioBase64}`);
        audio.playbackRate = 0.75;
        ttsAudioRef.current = audio;
        audio.onended = () => setDrillPlayingId(null);
        await audio.play();
      } else {
        setDrillPlayingId(null);
      }
    } catch {
      setDrillPlayingId(null);
    }
  };

  const handlePlayImprovedAnswer = async (text: string, speed: number) => {
    if (improvedTtsSpeed === speed) {
      stopTtsAudio();
      return;
    }
    stopTtsAudio();
    setImprovedTtsLoading(true);
    try {
      const res = await authorizedFetch('/api/speaking/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text.slice(0, 2900),
          voiceName: userProfile.coachVoice,
          mode: 'practice',
          persona: 'classic',
        }),
      });
      const data = await res.json();
      if (res.ok && data.audioBase64) {
        const audio = new Audio(`data:${data.mimeType};base64,${data.audioBase64}`);
        audio.playbackRate = speed;
        ttsAudioRef.current = audio;
        setImprovedTtsSpeed(speed);
        audio.onended = () => {
          setImprovedTtsSpeed(null);
          ttsAudioRef.current = null;
        };
        await audio.play();
      }
    } catch {
      setImprovedTtsSpeed(null);
    } finally {
      setImprovedTtsLoading(false);
    }
  };

  const handleGenerateImprovedAnswer = async () => {
    setImprovingLoading(true);
    setImproveError('');
    try {
      const res = await authorizedFetch(
        `/api/speaking/sessions/${encodeURIComponent(session.id)}/improve`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        }
      );
      const data = (await res.json()) as { evaluation?: SpeakingEvaluation; error?: string };
      if (!res.ok || !data.evaluation) {
        throw new Error(data.error || t('speakingReport.improvedGenerateError'));
      }
      setImprovedEvalOverride(data.evaluation);
    } catch (err) {
      setImproveError(err instanceof Error ? err.message : t('speakingReport.improvedGenerateError'));
    } finally {
      setImprovingLoading(false);
    }
  };

  const evaluation = improvedEvalOverride ?? session.evaluation;

  return (
    <div className="max-w-[1100px] mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {t('speakingReport.backToStats')}
        </button>
        <span className="text-xs text-slate-500">
          {new Date(session.createdAt).toLocaleString(intlLocale)} · {formatSec(session.durationSec)}
        </span>
      </div>

      {/* Band Score Header Card */}
      <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="text-[var(--color-action-text)]">
              {session.isFullMock ? 'Full Speaking Mock' : `Speaking Part ${session.part ?? 1} Practice`}
            </span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-600">{session.mode}</span>
            {evaluation.isPartialPractice && (
              <>
                <span className="text-slate-400">·</span>
                <span className="text-amber-700">{t('speakingReport.partialPracticeNote')}</span>
              </>
            )}
            {session.sessionIntegrity === 'interrupted' && (
              <>
                <span className="text-slate-400">·</span>
                <span className="inline-flex items-center gap-1 text-amber-700">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  {t('speakingReport.focusEventsCount', { count: session.focusEvents.length })}
                </span>
              </>
            )}
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{session.title}</h1>
          <p className="text-sm text-slate-600 leading-relaxed">{evaluation.summary}</p>
          {evaluation.coachObservation && (
            <p className="text-xs text-purple-900 bg-purple-50 border border-purple-200 rounded-xl p-3">
              <span className="font-bold">{t('speakingReport.aiCoachPrefix')}</span>
              {evaluation.coachObservation}
            </p>
          )}
          {evaluation.uncertaintyNote && (
            <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3">
              <AlertTriangle className="w-3.5 h-3.5 inline mr-1.5" />
              {evaluation.uncertaintyNote}
            </p>
          )}
        </div>

        <div className="shrink-0 text-center md:text-right bg-slate-50 border border-slate-200 rounded-2xl px-6 py-4">
          <p className="text-xs text-slate-500 font-medium">{t('speakingReport.platformApproxBand')}</p>
          <div className="flex items-baseline justify-center md:justify-end gap-2 mt-1">
            <p className="text-4xl font-bold font-mono tabular-nums text-slate-900">
              {evaluation.speakingBand.toFixed(1)}
            </p>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              ({(evaluation.bandLow ?? Math.max(0, evaluation.speakingBand - 0.5)).toFixed(1)}–
              {(evaluation.bandHigh ?? Math.min(9, evaluation.speakingBand + 0.5)).toFixed(1)})
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {t('speakingReport.approxDisclaimer')}
          </p>
          {evaluation.model_used && (
            <p className="text-[10px] font-mono text-slate-400 mt-0.5">
              {evaluation.model_used}
            </p>
          )}
        </div>
      </div>

      {/* Objective Speech Metrics Telemetry */}
      {(() => {
        const computedTurns = session.turns;
        const totalWords =
          evaluation.objectiveMetrics?.totalWordsCount ??
          computedTurns.reduce(
            (sum, turn) =>
              sum +
              (turn.fluencySignals.totalWordsCount ??
                (turn.transcript.trim() ? turn.transcript.trim().split(/\s+/).length : 0)),
            0
          );
        const totalDuration =
          session.durationSec ||
          computedTurns.reduce((sum, turn) => sum + Math.max(0, turn.durationSec || 0), 0);
        const avgWpm =
          evaluation.objectiveMetrics?.avgWpm ??
          (totalDuration > 0 ? Math.round((totalWords / totalDuration) * 60) : 0);
        const totalPauses =
          evaluation.objectiveMetrics?.totalLongPauses ??
          computedTurns.reduce((sum, turn) => sum + (turn.fluencySignals.longPausesCount || 0), 0);
        const totalPauseSec =
          evaluation.objectiveMetrics?.totalPauseDurationSec ??
          Number(
            computedTurns
              .reduce((sum, turn) => sum + (turn.fluencySignals.pauseDurationEstimateSec || 0), 0)
              .toFixed(1)
          );
        const totalFillers =
          evaluation.objectiveMetrics?.totalFillerWords ??
          computedTurns.reduce((sum, turn) => sum + (turn.fluencySignals.fillerWordsCount || 0), 0);
        const ttr = evaluation.objectiveMetrics?.lexicalDiversityTtr;
        const uniqueWords = evaluation.objectiveMetrics?.uniqueWordsCount;
        const topFillers = evaluation.objectiveMetrics?.topFillerWords ?? [];

        return (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                {t('speakingReport.metricsTitle')}
              </h2>
              <span className="text-[11px] font-mono text-slate-500">
                {t('speakingReport.totalWordsSec', { words: totalWords, sec: totalDuration })}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-slate-50 border border-slate-100 rounded-xl p-3">
                <p className="text-[11px] text-slate-500">{t('speakingReport.wpmLabel')}</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {avgWpm} <span className="text-xs font-normal text-slate-500">{t('speakingReport.wpmUnit')}</span>
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-100 rounded-xl p-3">
                <p className="text-[11px] text-slate-500">{t('speakingReport.vocabDiversityLabel')}</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {typeof ttr === 'number' ? `${Math.round(ttr * 100)}%` : '—'}
                  {typeof uniqueWords === 'number' && (
                    <span className="text-xs font-normal text-slate-500 ml-1.5">
                      {t('speakingReport.uniqueCount', { count: uniqueWords })}
                    </span>
                  )}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-100 rounded-xl p-3">
                <p className="text-[11px] text-slate-500">{t('speakingReport.pauseCountLabel')}</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {totalPauses}
                  {totalPauseSec > 0 && (
                    <span className="text-xs font-normal text-slate-500 ml-1.5">
                      {t('speakingReport.approxSecParen', { sec: totalPauseSec })}
                    </span>
                  )}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-100 rounded-xl p-3">
                <p className="text-[11px] text-slate-500">{t('speakingReport.fillerCountLabel')}</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {totalFillers}
                  {topFillers.length > 0 && (
                    <span className="text-[11px] font-normal text-slate-500 ml-1.5">
                      ({topFillers.slice(0, 3).join(', ')})
                    </span>
                  )}
                </p>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 4 Official Criteria */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {evaluation.criteria.map((c) => (
          <div key={c.name} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">{c.name}</h2>
              <span className="text-base font-bold font-mono tabular-nums text-blue-700">
                {c.band.toFixed(1)}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{c.explanation}</p>
            {Array.isArray(c.evidenceQuotes) && c.evidenceQuotes.length > 0 && (
              <div className="bg-blue-50/60 border border-blue-200/80 rounded-lg px-3 py-2 space-y-1">
                <p className="text-[11px] font-semibold text-blue-900">{t('speakingReport.evidenceQuotesSpeech')}</p>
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
                <span className="font-semibold text-amber-900">{t('speakingReport.whyNotHigher')}</span>
                {c.whyNotHigherBand}
              </p>
            )}
            {c.strengths.length > 0 && (
              <div className="text-xs">
                <span className="font-semibold text-emerald-700">{t('speakingReport.strengthsLabel')}</span>
                <span className="text-slate-700">{c.strengths.join('; ')}</span>
              </div>
            )}
            {c.weaknesses.length > 0 && (
              <div className="text-xs">
                <span className="font-semibold text-amber-800">{t('speakingReport.weaknessesLabel')}</span>
                <span className="text-slate-600">{c.weaknesses.join('; ')}</span>
              </div>
            )}
            {c.nextBandSteps.length > 0 && (
              <div className="text-xs">
                <span className="font-semibold text-slate-800">{t('speakingReport.nextStepLabel')}</span>
                <span className="text-slate-600">{c.nextBandSteps.join('; ')}</span>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Improved Version (Band 8.0+) + TTS Playback */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--color-action-text)]" />
              {t('speakingReport.improvedTitle')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('speakingReport.improvedSubtitle')}
            </p>
          </div>
          {evaluation.improvedAnswer ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handlePlayImprovedAnswer(evaluation.improvedAnswer!, 1.0)}
                disabled={improvedTtsLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] cursor-pointer disabled:opacity-60"
              >
                {improvedTtsLoading && improvedTtsSpeed !== 0.75 ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : improvedTtsSpeed === 1.0 ? (
                  <Square className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                {improvedTtsSpeed === 1.0 ? t('speakingReport.improvedStopTts') : t('speakingReport.improvedPlayTts')}
              </button>
              <button
                type="button"
                onClick={() => handlePlayImprovedAnswer(evaluation.improvedAnswer!, 0.75)}
                disabled={improvedTtsLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 cursor-pointer disabled:opacity-60"
              >
                <Volume2 className="w-3.5 h-3.5 text-blue-700" />
                {improvedTtsSpeed === 0.75 ? t('speakingReport.improvedStopSlowTts') : t('speakingReport.improvedSlowTts')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleGenerateImprovedAnswer}
              disabled={improvingLoading}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] cursor-pointer disabled:opacity-60"
            >
              {improvingLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {improvingLoading ? t('speakingReport.improvedGenerating') : t('speakingReport.improvedGenerateBtn')}
            </button>
          )}
        </div>

        {improveError && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
            {improveError}
          </p>
        )}

        {evaluation.improvedAnswer ? (
          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200/80 text-sm text-slate-900 leading-relaxed">
              {evaluation.improvedAnswer}
            </div>
            {evaluation.improvedAnswerNotes && (
              <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 leading-relaxed">
                <span className="font-semibold text-slate-900">{t('speakingReport.whatImprovedLabel')}</span>
                {evaluation.improvedAnswerNotes}
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            {t('speakingReport.improvedPromptHint')}
          </p>
        )}
      </div>

      {/* Priorities & Next Exercise */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <h3 className="text-sm font-bold text-slate-900">{t('speakingReport.topPrioritiesTitle')}</h3>
          <ul className="space-y-1.5 text-xs text-slate-700">
            {evaluation.topPriorities.map((p, i) => (
              <li key={i} className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#FF4B3A] shrink-0 mt-0.5" />
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#FF4B3A]" />
            {t('speakingReport.recommendedExTitle')}
          </h3>
          <p className="text-xs text-slate-700 leading-relaxed">
            {evaluation.nextRecommendedExercise}
          </p>
        </div>
      </div>

      {/* Turn-by-turn Audio, Fluency Signals & Highlighted Transcript + Timestamped Annotations */}
      <div className="space-y-5">
        <h2 className="text-xl font-bold text-slate-900">{t('speakingReport.turnsSectionTitle')}</h2>
        {session.turns.map((turn, idx) => {
          const playableAudioSrc = turn.audioDataUrl || resolvedAudioUrls[turn.id];
          const hasStoredAudio = Boolean(turn.audioDataUrl || turn.audioPath);
          const segments = splitTranscriptWithAnnotations(turn.transcript, turn.annotations);

          return (
            <div
              key={turn.id}
              className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-blue-700">
                    {t('speakingReport.turnHeaderMeta', { part: turn.part, num: idx + 1, sec: turn.durationSec })}
                  </p>
                  <h3 className="text-base font-bold text-slate-900 mt-0.5">
                    {turn.questionText}
                  </h3>
                </div>
              </div>

              {/* Fluency Signals */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center bg-slate-50 border border-slate-100 rounded-xl p-3 text-xs">
                <div>
                  <p className="font-mono font-bold text-slate-900">{turn.fluencySignals.estimatedWpm}</p>
                  <p className="text-[11px] text-slate-500">{t('speakingReport.wpmLabelShort')}</p>
                </div>
                <div>
                  <p className="font-mono font-bold text-slate-900">
                    {turn.fluencySignals.longPausesCount}
                    {typeof turn.fluencySignals.pauseDurationEstimateSec === 'number' &&
                      turn.fluencySignals.pauseDurationEstimateSec > 0 && (
                        <span className="text-[10px] font-normal text-slate-500 ml-1">
                          (~{turn.fluencySignals.pauseDurationEstimateSec}s)
                        </span>
                      )}
                  </p>
                  <p className="text-[11px] text-slate-500">{t('speakingReport.longPausesShort')}</p>
                </div>
                <div>
                  <p className="font-mono font-bold text-slate-900">{turn.fluencySignals.fillerWordsCount}</p>
                  <p className="text-[11px] text-slate-500">{t('speakingReport.fillersShort')}</p>
                </div>
                <div>
                  <p className="font-mono font-bold text-slate-900">{turn.fluencySignals.selfCorrectionsCount}</p>
                  <p className="text-[11px] text-slate-500">{t('speakingReport.selfCorrShort')}</p>
                </div>
                <div>
                  <p className="font-mono font-bold text-slate-900">
                    {turn.fluencySignals.repetitionsCount}
                    {typeof turn.fluencySignals.lexicalDiversityTtr === 'number' && (
                      <span className="text-[10px] font-normal text-slate-500 ml-1">
                        · TTR {Math.round(turn.fluencySignals.lexicalDiversityTtr * 100)}%
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-slate-500">{t('speakingReport.repeatsTtrShort')}</p>
                </div>
              </div>

              {/* Audio Player with 0.75x drill toggle */}
              {playableAudioSrc ? (
                <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <audio
                    ref={(el) => {
                      audioRefs.current[turn.id] = el;
                    }}
                    controls
                    src={playableAudioSrc}
                    className="h-9 flex-1 min-w-[220px]"
                  />
                  <button
                    type="button"
                    onClick={() => handleJumpToTime(turn.id, 0, 0.75)}
                    className="px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg hover:border-slate-300 cursor-pointer"
                  >
                    {t('speakingReport.listen075x')}
                  </button>
                </div>
              ) : hasStoredAudio && audioLoadingIds[turn.id] ? (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('speakingReport.loadingStoredAudio')}</span>
                </div>
              ) : hasStoredAudio && audioErrorIds[turn.id] ? (
                <p className="text-xs text-slate-400">
                  {t('speakingReport.audioExpiredStored')}
                </p>
              ) : (
                <p className="text-xs text-slate-400">
                  {t('speakingReport.audioNotStored')}
                </p>
              )}

              {/* Transcript with accessible inline mistake highlighting (underline + icon + tint) */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 text-sm text-slate-800 leading-relaxed space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-500">
                    {t('speakingReport.transcriptClickHint')}
                  </p>
                  {turn.annotations.length > 0 && (
                    <span className="inline-flex items-center gap-3 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-rose-700" />
                        {t('speakingReport.legendError')}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-blue-700" />
                        {t('speakingReport.legendUpgrade')}
                      </span>
                    </span>
                  )}
                </div>
                <p className="leading-7">
                  {segments.map((seg, sIdx) => {
                    if (!seg.annotation) {
                      return <React.Fragment key={sIdx}>{seg.text}</React.Fragment>;
                    }
                    const ann = seg.annotation;
                    const isError = ann.severity === 'error';
                    const isUncertain = ann.severity === 'uncertain_transcription';
                    const isActive = activeAnnotationId === ann.id;
                    return (
                      <button
                        key={ann.id}
                        type="button"
                        onClick={() =>
                          setActiveAnnotationId(isActive ? null : ann.id)
                        }
                        title={`${ann.wordOrPhrase} -> ${ann.minimalCorrection}`}
                        className={`inline-flex items-baseline gap-1 px-1 py-0.5 mx-0.5 rounded cursor-pointer border-b-2 transition ${
                          isUncertain
                            ? 'border-amber-600 border-dotted bg-amber-100/70 text-amber-950'
                            : isError
                            ? 'border-rose-600 border-wavy bg-rose-100/70 text-rose-950'
                            : 'border-blue-600 border-dashed bg-blue-100/60 text-blue-950'
                        } ${isActive ? 'ring-2 ring-slate-900/20' : ''}`}
                      >
                        {isUncertain ? (
                          <HelpCircle className="w-3 h-3 shrink-0 self-center text-amber-700" aria-hidden="true" />
                        ) : isError ? (
                          <AlertTriangle className="w-3 h-3 shrink-0 self-center text-rose-700" aria-hidden="true" />
                        ) : (
                          <Sparkles className="w-3 h-3 shrink-0 self-center text-blue-700" aria-hidden="true" />
                        )}
                        <span>{seg.text}</span>
                      </button>
                    );
                  })}
                </p>
                {turn.uncertainWords.length > 0 && (
                  <p className="mt-2 text-xs text-amber-800">
                    {t('speakingReport.uncertainWordsLabel', { words: turn.uncertainWords.join(', ') })}
                  </p>
                )}
              </div>

              {/* Timestamped Annotations */}
              {turn.annotations.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-slate-700">
                    {t('speakingReport.spotNotesCount', { count: turn.annotations.length })}
                  </p>
                  {turn.annotations.map((ann) => (
                    <div
                      key={ann.id}
                      className={`p-3.5 rounded-xl border text-xs space-y-1.5 transition ${
                        activeAnnotationId === ann.id ? 'ring-2 ring-slate-900/20' : ''
                      } ${
                        ann.severity === 'uncertain_transcription'
                          ? 'bg-amber-50/70 border-amber-200'
                          : ann.severity === 'error'
                          ? 'bg-red-50/50 border-red-200'
                          : 'bg-blue-50/50 border-blue-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {playableAudioSrc && (
                            <button
                              type="button"
                              onClick={() => handleJumpToTime(turn.id, ann.startSec, 1.0)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 font-mono font-semibold bg-white border border-slate-200 rounded-md hover:border-slate-400 cursor-pointer"
                            >
                              <Play className="w-3 h-3" />
                              {formatSec(ann.startSec)}
                            </button>
                          )}
                          <span className="font-bold text-slate-900">
                            {ann.category} · {ann.subRule}
                          </span>
                        </div>
                        {(ann.repeatDrillPhrase || ann.minimalCorrection) && (
                          <button
                            type="button"
                            onClick={() =>
                              handlePlayModelPronunciation(
                                ann.id,
                                ann.repeatDrillPhrase || ann.minimalCorrection
                              )
                            }
                            disabled={drillPlayingId === ann.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 font-semibold text-blue-700 bg-white border border-blue-200 rounded-lg hover:bg-blue-50 cursor-pointer"
                          >
                            {drillPlayingId === ann.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Volume2 className="w-3 h-3" />
                            )}
                            {t('speakingReport.modelPron075x')}
                          </button>
                        )}
                      </div>
                      <p className="text-slate-800">
                        <span className="line-through text-red-700 mr-1.5">{ann.wordOrPhrase}</span>
                        → <span className="font-semibold text-emerald-800">{ann.minimalCorrection}</span>
                      </p>
                      <p className="text-slate-700">{ann.explanation}</p>
                      <p className="text-slate-500">{t('speakingReport.tipPrefix', { tip: ann.tip })}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
