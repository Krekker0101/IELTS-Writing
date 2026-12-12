import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Play,
  ShieldAlert,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { SpeakingSessionRecord, UserProfile } from '../types/ielts';
import { authorizedFetch } from '../utils/apiFetch';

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

export const SpeakingReportView: React.FC<SpeakingReportViewProps> = ({
  session,
  userProfile,
  onBack,
}) => {
  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({});
  const [drillPlayingId, setDrillPlayingId] = useState<string | null>(null);
  const [resolvedAudioUrls, setResolvedAudioUrls] = useState<Record<string, string>>({});
  const [audioLoadingIds, setAudioLoadingIds] = useState<Record<string, boolean>>({});
  const [audioErrorIds, setAudioErrorIds] = useState<Record<string, boolean>>({});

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

  const handlePlayModelPronunciation = async (annId: string, phrase: string) => {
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
        await audio.play();
      }
    } catch {
      // ignore playback error
    } finally {
      setDrillPlayingId(null);
    }
  };

  const { evaluation } = session;

  return (
    <div className="max-w-[1100px] mx-auto px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Назад к статистике
        </button>
        <span className="text-xs text-slate-500">
          {new Date(session.createdAt).toLocaleString('ru-RU')} · {formatSec(session.durationSec)}
        </span>
      </div>

      {/* Band Score Header Card */}
      <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="text-[#FF4B3A]">
              {session.isFullMock ? 'Full Speaking Mock' : `Speaking Part ${session.part ?? 1} Practice`}
            </span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-600">{session.mode}</span>
            {evaluation.isPartialPractice && (
              <>
                <span className="text-slate-400">·</span>
                <span className="text-amber-700">Оценка по одной части (не заменяет полный экзамен)</span>
              </>
            )}
            {session.sessionIntegrity === 'interrupted' && (
              <>
                <span className="text-slate-400">·</span>
                <span className="inline-flex items-center gap-1 text-amber-700">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Focus Events: {session.focusEvents.length}
                </span>
              </>
            )}
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{session.title}</h1>
          <p className="text-sm text-slate-600 leading-relaxed">{evaluation.summary}</p>
          {evaluation.coachObservation && (
            <p className="text-xs text-purple-900 bg-purple-50 border border-purple-200 rounded-xl p-3">
              <span className="font-bold">AI Coach: </span>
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
          <p className="text-xs text-slate-500 font-medium">Примерный балл платформы</p>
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
            Оценка ИИ, приблизительная · Не официальный сертификат IELTS
          </p>
          {(evaluation.model_used || evaluation.modelVersion) && (
            <p className="text-[10px] font-mono text-slate-400 mt-0.5">
              {evaluation.model_used ?? evaluation.modelVersion}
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
            (sum, t) =>
              sum +
              (t.fluencySignals.totalWordsCount ??
                (t.transcript.trim() ? t.transcript.trim().split(/\s+/).length : 0)),
            0
          );
        const totalDuration =
          session.durationSec ||
          computedTurns.reduce((sum, t) => sum + Math.max(0, t.durationSec || 0), 0);
        const avgWpm =
          evaluation.objectiveMetrics?.avgWpm ??
          (totalDuration > 0 ? Math.round((totalWords / totalDuration) * 60) : 0);
        const totalPauses =
          evaluation.objectiveMetrics?.totalLongPauses ??
          computedTurns.reduce((sum, t) => sum + (t.fluencySignals.longPausesCount || 0), 0);
        const totalPauseSec =
          evaluation.objectiveMetrics?.totalPauseDurationSec ??
          Number(
            computedTurns
              .reduce((sum, t) => sum + (t.fluencySignals.pauseDurationEstimateSec || 0), 0)
              .toFixed(1)
          );
        const totalFillers =
          evaluation.objectiveMetrics?.totalFillerWords ??
          computedTurns.reduce((sum, t) => sum + (t.fluencySignals.fillerWordsCount || 0), 0);
        const ttr = evaluation.objectiveMetrics?.lexicalDiversityTtr;
        const uniqueWords = evaluation.objectiveMetrics?.uniqueWordsCount;
        const topFillers = evaluation.objectiveMetrics?.topFillerWords ?? [];

        return (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Объективные метрики речи (расчёт по транскрипту и времени)
              </h2>
              <span className="text-[11px] font-mono text-slate-500">
                {totalWords} слов · {totalDuration} сек
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-slate-50 border border-slate-100 rounded-xl p-3">
                <p className="text-[11px] text-slate-500">Средний темп (WPM)</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {avgWpm} <span className="text-xs font-normal text-slate-500">сл/мин</span>
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-100 rounded-xl p-3">
                <p className="text-[11px] text-slate-500">Лексическое разнообразие (TTR)</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {typeof ttr === 'number' ? `${Math.round(ttr * 100)}%` : '—'}
                  {typeof uniqueWords === 'number' && (
                    <span className="text-xs font-normal text-slate-500 ml-1.5">
                      ({uniqueWords} уник.)
                    </span>
                  )}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-100 rounded-xl p-3">
                <p className="text-[11px] text-slate-500">Длинные паузы</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {totalPauses}
                  {totalPauseSec > 0 && (
                    <span className="text-xs font-normal text-slate-500 ml-1.5">
                      (~{totalPauseSec} сек)
                    </span>
                  )}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-100 rounded-xl p-3">
                <p className="text-[11px] text-slate-500">Слова-филлеры</p>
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
                <p className="text-[11px] font-semibold text-blue-900">Цитаты из речи:</p>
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
                <span className="font-semibold text-amber-900">Что мешает +0.5 выше: </span>
                {c.whyNotHigherBand}
              </p>
            )}
            {c.strengths.length > 0 && (
              <div className="text-xs">
                <span className="font-semibold text-emerald-700">Сильные стороны: </span>
                <span className="text-slate-700">{c.strengths.join('; ')}</span>
              </div>
            )}
            {c.weaknesses.length > 0 && (
              <div className="text-xs">
                <span className="font-semibold text-amber-800">Недостатки: </span>
                <span className="text-slate-600">{c.weaknesses.join('; ')}</span>
              </div>
            )}
            {c.nextBandSteps.length > 0 && (
              <div className="text-xs">
                <span className="font-semibold text-slate-800">Следующий шаг: </span>
                <span className="text-slate-600">{c.nextBandSteps.join('; ')}</span>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Priorities & Next Exercise */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <h3 className="text-sm font-bold text-slate-900">Главные приоритеты</h3>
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
            Рекомендуемое упражнение
          </h3>
          <p className="text-xs text-slate-700 leading-relaxed">
            {evaluation.nextRecommendedExercise}
          </p>
        </div>
      </div>

      {/* Turn-by-turn Audio, Fluency Signals & Timestamped Annotations */}
      <div className="space-y-5">
        <h2 className="text-xl font-bold text-slate-900">Разбор по ответам и таймкодам</h2>
        {session.turns.map((turn, idx) => {
          const playableAudioSrc = turn.audioDataUrl || resolvedAudioUrls[turn.id];
          const hasStoredAudio = Boolean(turn.audioDataUrl || turn.audioPath);

          return (
          <div
            key={turn.id}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-blue-700">
                  Part {turn.part} · Ответ {idx + 1} · {turn.durationSec} сек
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
                <p className="text-[11px] text-slate-500">WPM (темп)</p>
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
                <p className="text-[11px] text-slate-500">Длин. паузы</p>
              </div>
              <div>
                <p className="font-mono font-bold text-slate-900">{turn.fluencySignals.fillerWordsCount}</p>
                <p className="text-[11px] text-slate-500">Филлеры</p>
              </div>
              <div>
                <p className="font-mono font-bold text-slate-900">{turn.fluencySignals.selfCorrectionsCount}</p>
                <p className="text-[11px] text-slate-500">Самоиспр.</p>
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
                <p className="text-[11px] text-slate-500">Повторы / TTR</p>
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
                  Слушать 0.75x
                </button>
              </div>
            ) : hasStoredAudio && audioLoadingIds[turn.id] ? (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Загрузка аудиозаписи из хранилища…</span>
              </div>
            ) : hasStoredAudio && audioErrorIds[turn.id] ? (
              <p className="text-xs text-slate-400">
                Срок хранения аудиозаписи истёк или файл удалён (транскрипт и разбор сохранены).
              </p>
            ) : (
              <p className="text-xs text-slate-400">
                Аудиозапись не сохранена или срок её хранения истёк (транскрипт и разбор сохранены).
              </p>
            )}

            {/* Transcript */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 text-sm text-slate-800 leading-relaxed">
              <p className="text-xs font-semibold text-slate-500 mb-1">Транскрипт речи:</p>
              <p>{turn.transcript}</p>
              {turn.uncertainWords.length > 0 && (
                <p className="mt-2 text-xs text-amber-800">
                  Неуверенное распознавание слов: {turn.uncertainWords.join(', ')}
                </p>
              )}
            </div>

            {/* Timestamped Annotations */}
            {turn.annotations.length > 0 && (
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-slate-700">
                  Точечные замечания ({turn.annotations.length}):
                </p>
                {turn.annotations.map((ann) => (
                  <div
                    key={ann.id}
                    className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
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
                          Эталон 0.75x
                        </button>
                      )}
                    </div>
                    <p className="text-slate-800">
                      <span className="line-through text-red-700 mr-1.5">{ann.wordOrPhrase}</span>
                      → <span className="font-semibold text-emerald-800">{ann.minimalCorrection}</span>
                    </p>
                    <p className="text-slate-700">{ann.explanation}</p>
                    <p className="text-slate-500">Совет: {ann.tip}</p>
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
