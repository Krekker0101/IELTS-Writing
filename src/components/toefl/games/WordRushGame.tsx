import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Volume2, Zap } from 'lucide-react';
import type { ToeflChallengeQuestion } from '../../../types/toefl';
import { gameAudio, speakEnglishWord } from '../../../utils/gameAudio';
import { GameShell, type GameShellPhase, type GameSummaryStats } from '../GameShell';
import { completeToeflSession, startToeflSession, submitToeflAnswer } from '../toeflApi';
import type { ToeflGameProps } from './WordQuestGame';

type RushSpeed = 'relaxed' | 'normal' | 'fast' | 'expert';

const SPEED_SECONDS: Record<RushSpeed, number> = {
  relaxed: 12,
  normal: 8,
  fast: 5.5,
  expert: 3.8,
};

export const WordRushGame: React.FC<ToeflGameProps> = ({
  player,
  wordSet,
  soundMuted,
  onToggleSound,
  onExit,
  onProgressUpdated,
}) => {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<GameShellPhase>('title');
  const [speed, setSpeed] = useState<RushSpeed>('normal');
  const [sessionId, setSessionId] = useState('');
  const [questions, setQuestions] = useState<ToeflChallengeQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [timeLeft, setTimeLeft] = useState(8);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [lives, setLives] = useState(3);
  const [missedLog, setMissedLog] = useState<Array<{ word: string; tajik: string; def: string }>>([]);
  const [summary, setSummary] = useState<GameSummaryStats | null>(null);
  const lockedRef = useRef(false);
  const questionStartRef = useRef(Date.now());

  const currentQuestion = questions[index] ?? null;
  const maxTime = SPEED_SECONDS[speed];

  const startRush = async () => {
    const started = await startToeflSession({
      gameId: 'word-rush',
      mode: speed,
      wordSet,
    });
    setSessionId(started.session.sessionId);
    setQuestions(started.questions ?? []);
    setIndex(0);
    setTimeLeft(SPEED_SECONDS[speed]);
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setCorrectCount(0);
    setLives(3);
    setMissedLog([]);
    setSummary(null);
    lockedRef.current = false;
    questionStartRef.current = Date.now();
    setPhase('playing');
  };

  const endRush = async (
    finalScore: number,
    finalCorrect: number,
    finalCombo: number,
    answeredTotal: number,
    ranOutOfLives: boolean
  ) => {
    const total = Math.max(1, answeredTotal);
    const accuracy = Math.round((finalCorrect / total) * 100);
    const res = await completeToeflSession({
      sessionId,
      gameId: 'word-rush',
      mode: speed,
      score: finalScore,
      correctCount: finalCorrect,
      totalQuestions: total,
      maxCombo: finalCombo,
    });
    onProgressUpdated(res.player, res.analytics);
    if (!ranOutOfLives && accuracy >= 60) gameAudio.playVictory();
    else gameAudio.playGameOver();

    setSummary({
      score: finalScore,
      accuracy,
      correctCount: finalCorrect,
      totalQuestions: total,
      maxCombo: finalCombo,
      xpEarned: res.bonusXp,
      coinsEarned: res.bonusCoins,
      subtitle: t('toefl.wordRush.waveSubtitle', {
        speed: t(`toefl.wordRush.speeds.${speed}`),
        correct: finalCorrect,
        total,
      }),
    });
    setPhase(!ranOutOfLives && accuracy >= 60 ? 'victory' : 'gameover');
  };

  const handleAnswer = async (pickedIndex: number | null) => {
    if (!currentQuestion || lockedRef.current || phase !== 'playing') return;
    lockedRef.current = true;

    const isCorrect = pickedIndex !== null && pickedIndex === currentQuestion.correctIndex;
    const elapsed = Date.now() - questionStartRef.current;

    const nextCombo = isCorrect ? combo + 1 : 0;
    const nextMaxCombo = Math.max(maxCombo, nextCombo);
    const nextCorrect = isCorrect ? correctCount + 1 : correctCount;
    const multiplier = Math.min(4, 1 + Math.floor(nextCombo / 3));
    const speedBonus = isCorrect ? Math.round(timeLeft * 12) : 0;
    const nextScore = score + (isCorrect ? 100 * multiplier + speedBonus : 0);
    const nextLives = isCorrect ? lives : lives - 1;

    if (!isCorrect) {
      setMissedLog((prev) => [
        ...prev,
        {
          word: currentQuestion.word,
          tajik: currentQuestion.tajikTranslation,
          def: currentQuestion.explanation,
        },
      ]);
      gameAudio.playWrong();
    } else {
      gameAudio.playCorrect(nextCombo);
    }

    setCombo(nextCombo);
    setMaxCombo(nextMaxCombo);
    setCorrectCount(nextCorrect);
    setScore(nextScore);
    setLives(nextLives);

    try {
      const ans = await submitToeflAnswer({
        sessionId,
        wordId: currentQuestion.wordId,
        dimension: currentQuestion.dimension,
        correct: isCorrect,
        responseMs: elapsed,
      });
      onProgressUpdated(ans.player, ans.analytics);
    } catch {
      // ignore transient telemetry issue
    }

    const nextIdx = index + 1;
    if (nextLives <= 0 || nextIdx >= questions.length) {
      await endRush(nextScore, nextCorrect, nextMaxCombo, nextIdx, nextLives <= 0);
    } else {
      setIndex(nextIdx);
      setTimeLeft(maxTime);
      questionStartRef.current = Date.now();
      lockedRef.current = false;
    }
  };

  useEffect(() => {
    if (phase !== 'playing' || !currentQuestion) return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 0.1) {
          void handleAnswer(null);
          return maxTime;
        }
        return Number((prev - 0.1).toFixed(1));
      });
    }, 100);
    return () => window.clearInterval(timer);
  });

  useEffect(() => {
    if (phase !== 'playing') return;
    const onKey = (e: KeyboardEvent) => {
      if (['1', '2', '3', '4'].includes(e.key)) {
        void handleAnswer(Number(e.key) - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <GameShell
      gameId="word-rush"
      title={t('toefl.wordRush.title')}
      tagline={t('toefl.wordRush.tagline')}
      phase={phase}
      themeId={player.activeTheme}
      soundMuted={soundMuted}
      onToggleSound={onToggleSound}
      onExit={onExit}
      onStart={() => void startRush()}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      onRestart={() => void startRush()}
      score={score}
      combo={combo}
      lives={lives}
      maxLives={3}
      timerLabel={`${timeLeft.toFixed(1)}s`}
      progressLabel={
        phase === 'playing'
          ? t('toefl.wordRush.progressLabel', {
              current: index + 1,
              total: questions.length,
              speed: t(`toefl.wordRush.speeds.${speed}`),
            })
          : undefined
      }
      summary={summary}
      postGameExtra={
        missedLog.length > 0 ? (
          <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 max-h-40 overflow-y-auto space-y-2 text-left">
            <p className="text-xs font-bold uppercase tracking-wider text-rose-300">
              {t('toefl.wordRush.missedTitle')}
            </p>
            {missedLog.map((m, i) => (
              <div key={i} className="text-xs text-slate-300 border-b border-white/5 pb-1.5 last:border-0">
                <strong className="text-white">{m.word}</strong> ({m.tajik}) — {m.def}
              </div>
            ))}
          </div>
        ) : undefined
      }
      titleOptions={
        <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-semibold text-amber-300 inline-flex items-center gap-1.5">
              <Zap className="w-4 h-4" />
              {t('toefl.wordRush.selectSpeed')}
            </span>
            <span className="font-mono">
              {t('toefl.wordRush.bestScore', { score: player.highScores['word-rush']?.bestScore ?? 0 })}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(['relaxed', 'normal', 'fast', 'expert'] as RushSpeed[]).map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setSpeed(sp)}
                className={`min-h-11 rounded-xl border text-xs font-bold uppercase tracking-wide transition-all cursor-pointer ${
                  speed === sp
                    ? 'bg-amber-400 text-slate-950 border-amber-200'
                    : 'bg-white/5 hover:bg-white/15 text-slate-200 border-white/10'
                }`}
              >
                {t(`toefl.wordRush.speeds.${sp}`)} ({SPEED_SECONDS[sp]}s)
              </button>
            ))}
          </div>
        </div>
      }
    >
      {currentQuestion && (
        <div className="w-full max-w-2xl space-y-4">
          {/* Smooth Countdown Bar */}
          <div className="h-3 rounded-full bg-white/10 overflow-hidden">
            <div
              className={`h-full transition-all duration-100 ${
                timeLeft / maxTime > 0.45
                  ? 'bg-emerald-400'
                  : timeLeft / maxTime > 0.2
                  ? 'bg-amber-400'
                  : 'bg-rose-500'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, (timeLeft / maxTime) * 100))}%` }}
            />
          </div>

          <div className="rounded-3xl bg-slate-900/90 border border-white/15 p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono uppercase tracking-wider text-amber-300">
                {t('toefl.wordRush.multiplierHint', {
                  mult: Math.min(4, 1 + Math.floor(combo / 3)),
                })}
              </span>
              <button
                type="button"
                onClick={() => speakEnglishWord(currentQuestion.word)}
                className="inline-flex items-center gap-1.5 px-3 min-h-10 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <Volume2 className="w-4 h-4 text-cyan-300" />
                {t('toefl.wordRush.audioBtn')}
              </button>
            </div>

            <h2 className="text-xl sm:text-2xl font-bold text-white leading-snug">
              {currentQuestion.promptText}
            </h2>

            <div className="grid grid-cols-1 gap-3">
              {currentQuestion.options.map((opt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => void handleAnswer(idx)}
                  className="min-h-14 w-full px-4 py-3 rounded-2xl border border-white/15 bg-white/5 hover:bg-cyan-500/15 hover:border-cyan-400/60 text-left text-sm sm:text-base font-medium text-white flex items-center gap-3 transition-all cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-lg bg-white/10 text-xs font-mono font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span>{opt}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </GameShell>
  );
};
