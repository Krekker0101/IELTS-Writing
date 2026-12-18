import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Cpu,
  Feather,
  Loader2,
  Sparkles,
  Volume2,
  XCircle,
} from 'lucide-react';
import type { SentenceEvaluationResult, ToeflWordRecord } from '../../../types/toefl';
import { gameAudio, speakEnglishWord } from '../../../utils/gameAudio';
import { GameShell, type GameShellPhase, type GameSummaryStats } from '../GameShell';
import {
  completeToeflSession,
  evaluateToeflSentence,
  startToeflSession,
} from '../toeflApi';
import type { ToeflGameProps } from './WordQuestGame';

export const SentenceArchitectGame: React.FC<ToeflGameProps> = ({
  player,
  wordSet,
  soundMuted,
  onToggleSound,
  onExit,
  onProgressUpdated,
}) => {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<GameShellPhase>('title');
  const [preferAi, setPreferAi] = useState(false);
  const [sessionId, setSessionId] = useState('');
  const [prompts, setPrompts] = useState<ToeflWordRecord[]>([]);
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState('');
  const [evaluating, setEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<SentenceEvaluationResult | null>(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [validCount, setValidCount] = useState(0);
  const [summary, setSummary] = useState<GameSummaryStats | null>(null);

  const current = prompts[index] ?? null;

  const startArchitect = async () => {
    const started = await startToeflSession({
      gameId: 'sentence-architect',
      mode: preferAi ? 'ai' : 'internal',
      wordSet,
    });
    setSessionId(started.session.sessionId);
    setPrompts((started.prompts ?? []) as ToeflWordRecord[]);
    setIndex(0);
    setDraft('');
    setEvaluation(null);
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setValidCount(0);
    setSummary(null);
    setPhase('playing');
  };

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!current || !draft.trim() || evaluating) return;
    setEvaluating(true);
    try {
      const res = await evaluateToeflSentence({
        wordId: current.id,
        sentence: draft,
        preferExternalAi: preferAi,
      });
      setEvaluation(res.evaluation);
      onProgressUpdated(res.player, res.analytics);

      const isGood = res.evaluation.isValid;
      const nextCombo = isGood ? combo + 1 : 0;
      const nextMaxCombo = Math.max(maxCombo, nextCombo);
      const nextValid = isGood ? validCount + 1 : validCount;
      const gained = Math.round(res.evaluation.score * 2 + nextCombo * 25);

      setCombo(nextCombo);
      setMaxCombo(nextMaxCombo);
      setValidCount(nextValid);
      setScore((s) => s + gained);

      if (isGood) gameAudio.playCorrect(nextCombo);
      else gameAudio.playWrong();
    } finally {
      setEvaluating(false);
    }
  };

  const handleNext = async () => {
    if (index + 1 >= prompts.length) {
      const total = Math.max(1, prompts.length);
      const accuracy = Math.round((validCount / total) * 100);
      const res = await completeToeflSession({
        sessionId,
        gameId: 'sentence-architect',
        mode: preferAi ? 'ai' : 'internal',
        score,
        correctCount: validCount,
        totalQuestions: total,
        maxCombo,
      });
      onProgressUpdated(res.player, res.analytics);
      gameAudio.playVictory();
      setSummary({
        score,
        accuracy,
        correctCount: validCount,
        totalQuestions: total,
        maxCombo,
        xpEarned: res.bonusXp,
        coinsEarned: res.bonusCoins,
        subtitle: t('toefl.sentenceArchitect.summarySubtitle', {
          correct: validCount,
          total,
        }),
      });
      setPhase('victory');
    } else {
      setIndex((i) => i + 1);
      setDraft('');
      setEvaluation(null);
    }
  };

  return (
    <GameShell
      gameId="sentence-architect"
      title={t('toefl.sentenceArchitect.title')}
      tagline={t('toefl.sentenceArchitect.tagline')}
      phase={phase}
      themeId={player.activeTheme}
      soundMuted={soundMuted}
      onToggleSound={onToggleSound}
      onExit={onExit}
      onStart={() => void startArchitect()}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      onRestart={() => void startArchitect()}
      score={score}
      combo={combo}
      progressLabel={
        phase === 'playing'
          ? t('toefl.sentenceArchitect.progressLabel', { current: index + 1, total: prompts.length })
          : undefined
      }
      summary={summary}
      titleOptions={
        <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-white inline-flex items-center gap-1.5">
              <Cpu className="w-4 h-4 text-emerald-300" />
              {t('toefl.sentenceArchitect.engineTitle')}
            </p>
            <p className="text-xs text-slate-400">
              {t('toefl.sentenceArchitect.engineDesc')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPreferAi((v) => !v)}
            className={`min-h-11 px-4 rounded-xl border text-xs font-bold shrink-0 cursor-pointer ${
              preferAi
                ? 'bg-emerald-400 text-slate-950 border-emerald-200'
                : 'bg-white/5 text-slate-200 border-white/15'
            }`}
          >
            {preferAi
              ? t('toefl.sentenceArchitect.aiPlusInternal')
              : t('toefl.sentenceArchitect.internalOnly')}
          </button>
        </div>
      }
    >
      {current && (
        <div className="w-full max-w-3xl space-y-5">
          {/* Target Word Card */}
          <div className="rounded-3xl bg-slate-900/90 border border-white/15 p-6 shadow-2xl space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-3">
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
                    {current.word}
                  </h2>
                  <span className="text-xs font-mono text-cyan-300">{current.ipa}</span>
                  <span className="text-xs font-mono uppercase px-2 py-0.5 rounded bg-white/10 text-slate-300">
                    {current.partOfSpeech}
                  </span>
                </div>
                <p className="text-sm text-slate-300 mt-1.5">{current.definition}</p>
                <p className="text-xs text-cyan-200 mt-1">
                  {t('toefl.sentenceArchitect.translationsLine', {
                    tajik: current.tajikTranslation,
                    russian: current.russianTranslation,
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => speakEnglishWord(current.word)}
                className="inline-flex items-center gap-1.5 px-3 min-h-10 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <Volume2 className="w-4 h-4 text-cyan-300" />
                {t('toefl.sentenceArchitect.listenBtn')}
              </button>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              {current.wordForms.length > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-slate-300">
                  {t('toefl.sentenceArchitect.validFormsLabel')}{' '}
                  <strong className="text-white">{current.wordForms.join(', ')}</strong>
                </span>
              )}
              {current.collocations.length > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-slate-300">
                  {t('toefl.sentenceArchitect.collocationsLabel')}{' '}
                  <strong className="text-emerald-300">{current.collocations.join(' · ')}</strong>
                </span>
              )}
            </div>

            {/* Composer Form */}
            <form onSubmit={(e) => void handleEvaluate(e)} className="space-y-3 pt-1">
              <textarea
                rows={3}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={t('toefl.sentenceArchitect.draftPlaceholder', { word: current.word })}
                className="w-full rounded-2xl bg-slate-950 border border-white/20 focus:border-emerald-400 focus:outline-none p-4 text-sm sm:text-base text-white placeholder:text-slate-500"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-400 font-mono">
                  {t('toefl.sentenceArchitect.creativeHint')}
                </span>
                <button
                  type="submit"
                  disabled={!draft.trim() || evaluating}
                  className="min-h-12 px-6 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-600 hover:from-emerald-400 hover:to-cyan-500 text-sm font-bold text-slate-950 inline-flex items-center gap-2 cursor-pointer disabled:opacity-40"
                >
                  {evaluating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {t('toefl.sentenceArchitect.evaluatingBtn')}
                    </>
                  ) : (
                    <>
                      <Feather className="w-4 h-4" />
                      {t('toefl.sentenceArchitect.analyzeBtn')}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Diagnostic Result Panel */}
          {evaluation && (
            <div className="rounded-3xl bg-slate-900/95 border border-white/15 p-6 shadow-2xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {evaluation.isValid ? (
                    <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                  ) : (
                    <XCircle className="w-6 h-6 text-amber-400" />
                  )}
                  <div>
                    <h3 className="text-base font-bold text-white">
                      {t('toefl.sentenceArchitect.scoreHeader', {
                        score: evaluation.score,
                        engine:
                          evaluation.engineUsed === 'external_ai'
                            ? t('toefl.sentenceArchitect.aiExaminer')
                            : t('toefl.sentenceArchitect.internalEngine'),
                      })}
                    </h3>
                    <p className="text-xs text-slate-300">{evaluation.explanation}</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleNext()}
                  className="min-h-11 px-5 rounded-xl bg-white text-slate-950 hover:bg-slate-200 text-xs font-extrabold cursor-pointer"
                >
                  {index + 1 >= prompts.length
                    ? t('toefl.sentenceArchitect.finishSession')
                    : t('toefl.sentenceArchitect.nextWord')}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                {[
                  [t('toefl.sentenceArchitect.metrics.meaning'), evaluation.meaningScore],
                  [t('toefl.sentenceArchitect.metrics.grammar'), evaluation.grammarScore],
                  [t('toefl.sentenceArchitect.metrics.collocation'), evaluation.collocationScore],
                  [t('toefl.sentenceArchitect.metrics.naturalness'), evaluation.naturalnessScore],
                ].map(([label, val]) => (
                  <div key={String(label)} className="rounded-xl bg-white/5 border border-white/10 p-2.5">
                    <span className="text-[11px] text-slate-400 block">{label}</span>
                    <span className="text-base font-bold font-mono tabular-nums text-cyan-300">
                      {val}%
                    </span>
                  </div>
                ))}
              </div>

              {evaluation.errors.length > 0 && (
                <div className="space-y-1.5">
                  {evaluation.errors.map((err, i) => (
                    <div
                      key={i}
                      className="rounded-xl bg-rose-500/10 border border-rose-400/30 px-3.5 py-2 text-xs text-rose-100"
                    >
                      <strong className="line-through text-rose-300">{err.phrase}</strong> →{' '}
                      <strong className="text-emerald-300">{err.correction}</strong>: {err.explanation}
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3.5 space-y-1">
                  <span className="font-mono uppercase text-emerald-300">
                    {t('toefl.sentenceArchitect.polishedVersion')}
                  </span>
                  <p className="text-slate-100 leading-relaxed">{evaluation.correctedVersion}</p>
                </div>
                <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3.5 space-y-1">
                  <span className="font-mono uppercase text-cyan-300">
                    {t('toefl.sentenceArchitect.naturalAlternative')}
                  </span>
                  <p className="text-slate-100 leading-relaxed">{evaluation.alternativeNaturalSentence}</p>
                </div>
              </div>

              <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 p-3.5 text-xs text-amber-100 flex items-start gap-2">
                <Sparkles className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <span>{evaluation.learningRecommendation}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </GameShell>
  );
};
