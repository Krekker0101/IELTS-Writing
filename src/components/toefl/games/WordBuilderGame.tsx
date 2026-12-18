import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, HelpCircle, Keyboard, RotateCcw, Volume2, XCircle } from 'lucide-react';
import { gameAudio, speakEnglishWord } from '../../../utils/gameAudio';
import { GameShell, type GameShellPhase, type GameSummaryStats } from '../GameShell';
import { completeToeflSession, startToeflSession, submitToeflAnswer } from '../toeflApi';
import type { ToeflGameProps } from './WordQuestGame';

interface BuilderItem {
  wordId: string;
  word: string;
  ipa: string;
  partOfSpeech: string;
  definition: string;
  tajikTranslation: string;
  russianTranslation: string;
  collocations: string[];
  mode:
    | 'unscramble'
    | 'missing_letters'
    | 'fix_misspelling'
    | 'build_from_def'
    | 'pick_spelling'
    | 'ipa_reconstruct';
  scrambledLetters: string[];
  maskedPattern: string;
  misspelledPrompt: string;
  spellingOptions: string[];
  hints: string[];
}

export const WordBuilderGame: React.FC<ToeflGameProps> = ({
  player,
  wordSet,
  soundMuted,
  onToggleSound,
  onExit,
  onProgressUpdated,
}) => {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<GameShellPhase>('title');
  const [timedMode, setTimedMode] = useState(false);
  const [sessionId, setSessionId] = useState('');
  const [items, setItems] = useState<BuilderItem[]>([]);
  const [index, setIndex] = useState(0);
  const [typedInput, setTypedInput] = useState('');
  const [pickedTileIndices, setPickedTileIndices] = useState<number[]>([]);
  const [hintsShown, setHintsShown] = useState(0);
  const [feedback, setFeedback] = useState<{ correct: boolean; message: string } | null>(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [timeLeft, setTimeLeft] = useState(30);
  const [summary, setSummary] = useState<GameSummaryStats | null>(null);
  const itemStartRef = useRef(Date.now());

  const current = items[index] ?? null;

  const startBuilder = async () => {
    const started = await startToeflSession({
      gameId: 'word-builder',
      mode: timedMode ? 'timed' : 'untimed',
      wordSet,
    });
    const loaded = (started.items ?? []) as BuilderItem[];
    setSessionId(started.session.sessionId);
    setItems(loaded);
    setIndex(0);
    setTypedInput('');
    setPickedTileIndices([]);
    setHintsShown(0);
    setFeedback(null);
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setCorrectCount(0);
    setTimeLeft(30);
    setSummary(null);
    itemStartRef.current = Date.now();
    setPhase('playing');
  };

  useEffect(() => {
    if (phase === 'playing' && current?.mode === 'ipa_reconstruct') {
      speakEnglishWord(current.word);
    }
  }, [phase, index, current]);

  useEffect(() => {
    if (phase !== 'playing' || !timedMode || feedback !== null) return;
    const timerId = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          void submitAttempt('');
          return 30;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timerId);
  });

  const finishBuilder = async (finalScore: number, finalCorrect: number, finalCombo: number) => {
    const total = Math.max(1, items.length);
    const accuracy = Math.round((finalCorrect / total) * 100);
    const perfectRun = finalCorrect === total;
    const res = await completeToeflSession({
      sessionId,
      gameId: 'word-builder',
      mode: timedMode ? 'timed' : 'untimed',
      score: finalScore,
      correctCount: finalCorrect,
      totalQuestions: total,
      maxCombo: finalCombo,
      perfectRun,
    });
    onProgressUpdated(res.player, res.analytics);
    if (accuracy >= 60) gameAudio.playVictory();
    else gameAudio.playGameOver();

    setSummary({
      score: finalScore,
      accuracy,
      correctCount: finalCorrect,
      totalQuestions: total,
      maxCombo: finalCombo,
      xpEarned: res.bonusXp,
      coinsEarned: res.bonusCoins,
      subtitle: perfectRun
        ? t('toefl.wordBuilder.perfectSubtitle')
        : t('toefl.wordBuilder.summarySubtitle', { correct: finalCorrect, total }),
    });
    setPhase(accuracy >= 60 ? 'victory' : 'gameover');
  };

  const submitAttempt = async (overrideAnswer?: string) => {
    if (!current || feedback !== null) return;
    const candidate = (overrideAnswer ?? typedInput).trim().toLowerCase();
    const expected = current.word.trim().toLowerCase();
    const isCorrect = candidate === expected;
    const elapsedMs = Date.now() - itemStartRef.current;

    const nextCombo = isCorrect ? combo + 1 : 0;
    const nextMaxCombo = Math.max(maxCombo, nextCombo);
    const nextCorrect = isCorrect ? correctCount + 1 : correctCount;
    const hintPenalty = hintsShown * 20;
    const gained = isCorrect ? Math.max(60, 150 + nextCombo * 25 - hintPenalty) : 0;
    const nextScore = score + gained;

    setCombo(nextCombo);
    setMaxCombo(nextMaxCombo);
    setCorrectCount(nextCorrect);
    setScore(nextScore);

    if (isCorrect) gameAudio.playCorrect(nextCombo);
    else gameAudio.playWrong();

    setFeedback({
      correct: isCorrect,
      message: isCorrect
        ? t('toefl.wordBuilder.feedbackCorrect', {
            word: current.word,
            ipa: current.ipa,
            tajik: current.tajikTranslation,
          })
        : t('toefl.wordBuilder.feedbackWrong', {
            word: current.word,
            ipa: current.ipa,
            definition: current.definition,
          }),
    });

    try {
      const res = await submitToeflAnswer({
        sessionId,
        wordId: current.wordId,
        dimension: 'spelling',
        correct: isCorrect,
        responseMs: elapsedMs,
      });
      onProgressUpdated(res.player, res.analytics);
    } catch {
      // ignore transient telemetry failure
    }

    setTimeout(() => {
      if (index + 1 >= items.length) {
        void finishBuilder(nextScore, nextCorrect, nextMaxCombo);
      } else {
        setIndex((i) => i + 1);
        setTypedInput('');
        setPickedTileIndices([]);
        setHintsShown(0);
        setFeedback(null);
        setTimeLeft(30);
        itemStartRef.current = Date.now();
      }
    }, 1150);
  };

  const handleTilePick = (tileIdx: number, ch: string) => {
    if (feedback !== null || pickedTileIndices.includes(tileIdx)) return;
    const nextPicked = [...pickedTileIndices, tileIdx];
    setPickedTileIndices(nextPicked);
    setTypedInput((prev) => prev + ch);
    gameAudio.playFlip();
  };

  const resetTiles = () => {
    setPickedTileIndices([]);
    setTypedInput('');
  };

  return (
    <GameShell
      gameId="word-builder"
      title={t('toefl.wordBuilder.title')}
      tagline={t('toefl.wordBuilder.tagline')}
      phase={phase}
      themeId={player.activeTheme}
      soundMuted={soundMuted}
      onToggleSound={onToggleSound}
      onExit={onExit}
      onStart={() => void startBuilder()}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      onRestart={() => void startBuilder()}
      score={score}
      combo={combo}
      timerLabel={timedMode && phase === 'playing' ? `${timeLeft}s` : undefined}
      progressLabel={
        phase === 'playing' && current
          ? t('toefl.wordBuilder.progressLabel', {
              current: index + 1,
              total: items.length,
              mode: t(`toefl.wordBuilder.modes.${current.mode}`),
            })
          : undefined
      }
      summary={summary}
      titleOptions={
        <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-white">{t('toefl.wordBuilder.timerTitle')}</p>
            <p className="text-xs text-slate-400">{t('toefl.wordBuilder.timerDesc')}</p>
          </div>
          <button
            type="button"
            onClick={() => setTimedMode((prev) => !prev)}
            className={`min-h-11 px-4 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
              timedMode
                ? 'bg-amber-400 text-slate-950 border-amber-200'
                : 'bg-white/5 text-slate-300 border-white/15'
            }`}
          >
            {timedMode ? t('toefl.wordBuilder.timerOn') : t('toefl.wordBuilder.untimed')}
          </button>
        </div>
      }
    >
      {current && (
        <div className="w-full max-w-2xl rounded-3xl bg-slate-900/90 border border-white/15 p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-mono uppercase tracking-wider text-cyan-300">
              {t(`toefl.wordBuilder.modes.${current.mode}`)} · {current.partOfSpeech}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => speakEnglishWord(current.word)}
                className="inline-flex items-center gap-1.5 px-3 min-h-10 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <Volume2 className="w-4 h-4 text-cyan-300" />
                {t('toefl.wordBuilder.pronounceBtn')}
              </button>
              <button
                type="button"
                disabled={hintsShown >= current.hints.length || feedback !== null}
                onClick={() => setHintsShown((h) => Math.min(current.hints.length, h + 1))}
                className="inline-flex items-center gap-1.5 px-3 min-h-10 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-semibold text-amber-200 cursor-pointer disabled:opacity-40"
              >
                <HelpCircle className="w-4 h-4" />
                {t('toefl.wordBuilder.hintBtn', {
                  shown: hintsShown,
                  total: current.hints.length,
                })}
              </button>
            </div>
          </div>

          {/* Prompt Area */}
          <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-5 space-y-2">
            <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
              <strong className="text-white">{t('toefl.wordBuilder.definitionLabel')}</strong>{' '}
              {current.definition}
            </p>
            <p className="text-xs text-cyan-200">
              {t('toefl.wordBuilder.translationsLine', {
                tajik: current.tajikTranslation,
                russian: current.russianTranslation,
              })}
            </p>

            {current.mode === 'missing_letters' && (
              <p className="pt-2 text-2xl font-mono font-bold tracking-[0.25em] text-amber-300 text-center">
                {current.maskedPattern}
              </p>
            )}
            {current.mode === 'fix_misspelling' && (
              <p className="pt-2 text-lg font-mono text-rose-300">
                {t('toefl.wordBuilder.misspelledDraft')}{' '}
                <span className="line-through font-bold">{current.misspelledPrompt}</span>
              </p>
            )}
            {current.mode === 'ipa_reconstruct' && (
              <p className="pt-2 text-2xl font-mono font-bold text-cyan-300 text-center">
                {current.ipa}
              </p>
            )}
          </div>

          {/* Progressive Hints */}
          {hintsShown > 0 && (
            <div className="space-y-1.5">
              {current.hints.slice(0, hintsShown).map((hint, idx) => (
                <div
                  key={idx}
                  className="text-xs text-amber-200 bg-amber-500/10 border border-amber-400/20 rounded-xl px-3.5 py-2"
                >
                  {t('toefl.wordBuilder.hintLabel', { num: idx + 1, hint })}
                </div>
              ))}
            </div>
          )}

          {/* Interactive Input Mode */}
          {current.mode === 'pick_spelling' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {current.spellingOptions.map((opt, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={feedback !== null}
                  onClick={() => void submitAttempt(opt)}
                  className="min-h-14 rounded-2xl border border-white/15 bg-white/5 hover:bg-cyan-500/15 hover:border-cyan-400/50 text-base font-mono font-bold text-white cursor-pointer transition-all"
                >
                  {opt}
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              {current.mode === 'unscramble' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2 justify-center">
                    {current.scrambledLetters.map((ch, tileIdx) => {
                      const used = pickedTileIndices.includes(tileIdx);
                      return (
                        <button
                          key={tileIdx}
                          type="button"
                          disabled={used || feedback !== null}
                          onClick={() => handleTilePick(tileIdx, ch)}
                          className={`w-11 h-12 rounded-xl font-mono text-lg font-extrabold uppercase border transition-all ${
                            used
                              ? 'bg-slate-800 border-white/5 text-slate-600 cursor-default'
                              : 'bg-cyan-500/15 hover:bg-cyan-500/30 border-cyan-400/40 text-white cursor-pointer'
                          }`}
                        >
                          {ch}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={resetTiles}
                      className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {t('toefl.wordBuilder.clearTiles')}
                    </button>
                  </div>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitAttempt();
                }}
                className="flex flex-col sm:flex-row gap-3"
              >
                <div className="relative flex-1">
                  <Keyboard className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={typedInput}
                    disabled={feedback !== null}
                    onChange={(e) => setTypedInput(e.target.value)}
                    placeholder={t('toefl.wordBuilder.inputPlaceholder')}
                    autoFocus
                    className="w-full min-h-12 pl-10 pr-4 rounded-xl bg-slate-950 border border-white/20 focus:border-cyan-400 focus:outline-none text-base font-mono text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!typedInput.trim() || feedback !== null}
                  className="min-h-12 px-6 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-sm font-bold text-white cursor-pointer disabled:opacity-40"
                >
                  {t('toefl.wordBuilder.verifyBtn')}
                </button>
              </form>
            </div>
          )}

          {feedback && (
            <div
              className={`rounded-2xl border p-4 flex items-start gap-3 text-sm ${
                feedback.correct
                  ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-100'
                  : 'bg-rose-500/15 border-rose-400/50 text-rose-100'
              }`}
            >
              {feedback.correct ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}
        </div>
      )}
    </GameShell>
  );
};
