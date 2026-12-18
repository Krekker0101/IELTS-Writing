import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Shield, Skull, Swords, Volume2 } from 'lucide-react';
import type { ToeflChallengeQuestion } from '../../../types/toefl';
import { gameAudio, speakEnglishWord } from '../../../utils/gameAudio';
import { GameShell, type GameShellPhase, type GameSummaryStats } from '../GameShell';
import { completeToeflSession, startToeflSession, submitToeflAnswer } from '../toeflApi';
import type { ToeflGameProps } from './WordQuestGame';

export const BossBattleGame: React.FC<ToeflGameProps> = ({
  player,
  wordSet,
  soundMuted,
  onToggleSound,
  onExit,
  onProgressUpdated,
}) => {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<GameShellPhase>('title');
  const [sessionId, setSessionId] = useState('');
  const [phases, setPhases] = useState<ToeflChallengeQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [bossHp, setBossHp] = useState(100);
  const [shieldHp, setShieldHp] = useState(100);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [chosenOpt, setChosenOpt] = useState<number | null>(null);
  const [hitState, setHitState] = useState<'boss' | 'player' | null>(null);
  const [weakLog, setWeakLog] = useState<Array<{ word: string; dim: string; note: string }>>([]);
  const [summary, setSummary] = useState<GameSummaryStats | null>(null);
  const qStartRef = useRef(Date.now());

  const current = phases[index] ?? null;

  const startBoss = async () => {
    const started = await startToeflSession({ gameId: 'boss-battle', wordSet });
    setSessionId(started.session.sessionId);
    setPhases(started.phases ?? []);
    setIndex(0);
    setBossHp(100);
    setShieldHp(100);
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setCorrectCount(0);
    setChosenOpt(null);
    setHitState(null);
    setWeakLog([]);
    setSummary(null);
    qStartRef.current = Date.now();
    setPhase('playing');
  };

  const finishBattle = async (
    finalScore: number,
    finalCorrect: number,
    finalCombo: number,
    bossDefeated: boolean
  ) => {
    const total = Math.max(1, phases.length);
    const accuracy = Math.round((finalCorrect / total) * 100);
    const res = await completeToeflSession({
      sessionId,
      gameId: 'boss-battle',
      score: finalScore,
      correctCount: finalCorrect,
      totalQuestions: total,
      maxCombo: finalCombo,
      bossDefeated,
    });
    onProgressUpdated(res.player, res.analytics);
    if (bossDefeated) gameAudio.playVictory();
    else gameAudio.playGameOver();

    setSummary({
      score: finalScore,
      accuracy,
      correctCount: finalCorrect,
      totalQuestions: total,
      maxCombo: finalCombo,
      xpEarned: res.bonusXp,
      coinsEarned: res.bonusCoins,
      subtitle: bossDefeated
        ? t('toefl.bossBattle.victorySubtitle')
        : t('toefl.bossBattle.defeatSubtitle'),
    });
    setPhase(bossDefeated ? 'victory' : 'gameover');
  };

  const handleStrike = async (optIdx: number) => {
    if (!current || chosenOpt !== null) return;
    setChosenOpt(optIdx);
    const isCorrect = optIdx === current.correctIndex;
    const elapsedMs = Date.now() - qStartRef.current;

    const nextCombo = isCorrect ? combo + 1 : 0;
    const nextMaxCombo = Math.max(maxCombo, nextCombo);
    const nextCorrect = isCorrect ? correctCount + 1 : correctCount;
    const nextScore = score + (isCorrect ? 180 + nextCombo * 30 : 0);

    const bossDamage = Math.ceil(100 / Math.max(1, phases.length));
    const playerDamage = 25;
    const nextBossHp = isCorrect ? Math.max(0, bossHp - bossDamage) : bossHp;
    const nextShieldHp = isCorrect ? shieldHp : Math.max(0, shieldHp - playerDamage);

    setCombo(nextCombo);
    setMaxCombo(nextMaxCombo);
    setCorrectCount(nextCorrect);
    setScore(nextScore);
    setBossHp(nextBossHp);
    setShieldHp(nextShieldHp);
    setHitState(isCorrect ? 'boss' : 'player');

    if (isCorrect) {
      gameAudio.playBossHit();
    } else {
      gameAudio.playWrong();
      setWeakLog((prev) => [
        ...prev,
        { word: current.word, dim: current.dimension, note: current.explanation },
      ]);
    }

    try {
      const r = await submitToeflAnswer({
        sessionId,
        wordId: current.wordId,
        dimension: current.dimension,
        correct: isCorrect,
        responseMs: elapsedMs,
      });
      onProgressUpdated(r.player, r.analytics);
    } catch {
      // ignore transient error
    }

    setTimeout(() => {
      setHitState(null);
      const isLast = index + 1 >= phases.length;
      if (nextShieldHp <= 0) {
        void finishBattle(nextScore, nextCorrect, nextMaxCombo, false);
      } else if (nextBossHp <= 0 || isLast) {
        void finishBattle(nextScore, nextCorrect, nextMaxCombo, nextBossHp <= 0 || nextCorrect >= 5);
      } else {
        setIndex((i) => i + 1);
        setChosenOpt(null);
        qStartRef.current = Date.now();
      }
    }, 950);
  };

  return (
    <GameShell
      gameId="boss-battle"
      title={t('toefl.bossBattle.title')}
      tagline={t('toefl.bossBattle.tagline')}
      phase={phase}
      themeId={player.activeTheme}
      soundMuted={soundMuted}
      onToggleSound={onToggleSound}
      onExit={onExit}
      onStart={() => void startBoss()}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      onRestart={() => void startBoss()}
      score={score}
      combo={combo}
      progressLabel={
        phase === 'playing'
          ? t('toefl.bossBattle.progressLabel', { current: index + 1, total: phases.length })
          : undefined
      }
      summary={summary}
      postGameExtra={
        weakLog.length > 0 ? (
          <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 max-h-40 overflow-y-auto space-y-2 text-left">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
              {t('toefl.bossBattle.weaknessesTitle')}
            </p>
            {weakLog.map((w, i) => (
              <div key={i} className="text-xs text-slate-300 border-b border-white/5 pb-1.5 last:border-0">
                <strong className="text-white">{w.word}</strong> [{w.dim}]: {w.note}
              </div>
            ))}
          </div>
        ) : undefined
      }
    >
      {current && (
        <div className="w-full max-w-2xl space-y-5">
          {/* Combat Bars */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div
              className={`rounded-2xl bg-slate-900/90 border p-4 transition-transform ${
                hitState === 'boss' ? 'border-amber-400 scale-[0.98]' : 'border-rose-500/35'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold text-rose-300 mb-2">
                <span className="inline-flex items-center gap-1.5">
                  <Skull className="w-4 h-4" />
                  {t('toefl.bossBattle.bossName')}
                </span>
                <span className="font-mono tabular-nums">
                  {t('toefl.bossBattle.hpValue', { hp: bossHp })}
                </span>
              </div>
              <div className="h-3 rounded-full bg-slate-950 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-rose-500 to-amber-500 transition-all duration-300"
                  style={{ width: `${bossHp}%` }}
                />
              </div>
            </div>

            <div
              className={`rounded-2xl bg-slate-900/90 border p-4 transition-transform ${
                hitState === 'player' ? 'border-rose-500 scale-[0.98]' : 'border-cyan-500/35'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold text-cyan-300 mb-2">
                <span className="inline-flex items-center gap-1.5">
                  <Shield className="w-4 h-4" />
                  {t('toefl.bossBattle.shieldName')}
                </span>
                <span className="font-mono tabular-nums">
                  {t('toefl.bossBattle.hpValue', { hp: shieldHp })}
                </span>
              </div>
              <div className="h-3 rounded-full bg-slate-950 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
                  style={{ width: `${shieldHp}%` }}
                />
              </div>
            </div>
          </div>

          {/* Boss Encounter Card */}
          <div className="rounded-3xl bg-slate-900/90 border border-white/15 p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-rose-300">
                <Swords className="w-4 h-4" />
                {t('toefl.bossBattle.phaseLabel', { current: index + 1, total: phases.length })}
              </span>
              <button
                type="button"
                onClick={() => speakEnglishWord(current.word)}
                className="inline-flex items-center gap-1.5 px-3 min-h-10 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <Volume2 className="w-4 h-4 text-cyan-300" />
                {t('toefl.bossBattle.listenBtn')}
              </button>
            </div>

            <h2 className="text-lg sm:text-xl font-bold text-white leading-snug">
              {current.promptText}
            </h2>

            <div className="grid grid-cols-1 gap-3">
              {current.options.map((opt, idx) => {
                const answered = chosenOpt !== null;
                const isCorrect = idx === current.correctIndex;
                const isPicked = idx === chosenOpt;
                let cls =
                  'bg-white/5 hover:bg-white/12 border-white/15 text-slate-100 hover:border-amber-400/60';
                if (answered) {
                  if (isCorrect) cls = 'bg-emerald-500/20 border-emerald-400 text-emerald-100';
                  else if (isPicked) cls = 'bg-rose-500/20 border-rose-400 text-rose-100';
                  else cls = 'bg-white/5 border-white/5 text-slate-500';
                }
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={answered}
                    onClick={() => void handleStrike(idx)}
                    className={`min-h-14 w-full px-4 py-3 rounded-2xl border text-left text-sm sm:text-base font-medium transition-all ${cls} ${
                      answered ? 'cursor-default' : 'cursor-pointer'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </GameShell>
  );
};
