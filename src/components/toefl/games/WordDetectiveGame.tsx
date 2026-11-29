import React, { useRef, useState } from 'react';
import { CheckCircle2, Eye, Search, ShieldAlert, XCircle } from 'lucide-react';
import { gameAudio, speakEnglishWord } from '../../../utils/gameAudio';
import { GameShell, type GameShellPhase, type GameSummaryStats } from '../GameShell';
import { completeToeflSession, startToeflSession, submitToeflAnswer } from '../toeflApi';
import type { ToeflGameProps } from './WordQuestGame';

interface DetectiveCase {
  wordId: string;
  targetWord: string;
  partOfSpeech: string;
  ipa: string;
  tajikTranslation: string;
  clues: Array<{ tier: number; label: string; text: string }>;
  suspects: Array<{ wordId: string; word: string; partOfSpeech: string; ipa: string }>;
}

export const WordDetectiveGame: React.FC<ToeflGameProps> = ({
  player,
  soundMuted,
  onToggleSound,
  onExit,
  onProgressUpdated,
}) => {
  const [phase, setPhase] = useState<GameShellPhase>('title');
  const [mode, setMode] = useState<'standard' | 'expert'>('standard');
  const [sessionId, setSessionId] = useState('');
  const [cases, setCases] = useState<DetectiveCase[]>([]);
  const [index, setIndex] = useState(0);
  const [revealedClues, setRevealedClues] = useState(1);
  const [pickedWordId, setPickedWordId] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [summary, setSummary] = useState<GameSummaryStats | null>(null);
  const caseStartRef = useRef(Date.now());

  const current = cases[index] ?? null;

  const startCases = async () => {
    const started = await startToeflSession({
      gameId: 'word-detective',
      mode,
    });
    setSessionId(started.session.sessionId);
    setCases((started.cases ?? []) as DetectiveCase[]);
    setIndex(0);
    setRevealedClues(1);
    setPickedWordId(null);
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setCorrectCount(0);
    setSummary(null);
    caseStartRef.current = Date.now();
    setPhase('playing');
  };

  const finishCases = async (finalScore: number, finalCorrect: number, finalCombo: number) => {
    const total = Math.max(1, cases.length);
    const accuracy = Math.round((finalCorrect / total) * 100);
    const res = await completeToeflSession({
      sessionId,
      gameId: 'word-detective',
      mode,
      score: finalScore,
      correctCount: finalCorrect,
      totalQuestions: total,
      maxCombo: finalCombo,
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
      subtitle: `${finalCorrect}/${total} mysteries solved in ${mode.toUpperCase()} dossier mode`,
    });
    setPhase(accuracy >= 60 ? 'victory' : 'gameover');
  };

  const handleSolve = async (suspectWordId: string) => {
    if (!current || pickedWordId !== null) return;
    setPickedWordId(suspectWordId);
    const isCorrect = suspectWordId === current.wordId;
    const elapsedMs = Date.now() - caseStartRef.current;

    const nextCombo = isCorrect ? combo + 1 : 0;
    const nextMaxCombo = Math.max(maxCombo, nextCombo);
    const nextCorrect = isCorrect ? correctCount + 1 : correctCount;
    const efficiencyBonus = revealedClues === 1 ? 120 : revealedClues === 2 ? 60 : 15;
    const gained = isCorrect ? 120 + efficiencyBonus + nextCombo * 20 : 0;
    const nextScore = score + gained;

    setCombo(nextCombo);
    setMaxCombo(nextMaxCombo);
    setCorrectCount(nextCorrect);
    setScore(nextScore);

    if (isCorrect) {
      gameAudio.playCorrect(nextCombo);
      speakEnglishWord(current.targetWord);
    } else {
      gameAudio.playWrong();
    }

    try {
      const r = await submitToeflAnswer({
        sessionId,
        wordId: current.wordId,
        dimension: 'context',
        correct: isCorrect,
        responseMs: elapsedMs,
      });
      onProgressUpdated(r.player, r.analytics);
    } catch {
      // ignore transient error
    }

    setTimeout(() => {
      if (index + 1 >= cases.length) {
        void finishCases(nextScore, nextCorrect, nextMaxCombo);
      } else {
        setIndex((i) => i + 1);
        setRevealedClues(1);
        setPickedWordId(null);
        caseStartRef.current = Date.now();
      }
    }, 1050);
  };

  return (
    <GameShell
      gameId="word-detective"
      title="Word Detective · Mystery Dossier"
      tagline="Deduce the hidden target word from progressive contextual, morphological, and semantic clues. Solve early with fewer clues for maximum bonus."
      phase={phase}
      themeId={player.activeTheme}
      soundMuted={soundMuted}
      onToggleSound={onToggleSound}
      onExit={onExit}
      onStart={() => void startCases()}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      onRestart={() => void startCases()}
      score={score}
      combo={combo}
      progressLabel={
        phase === 'playing' ? `Case ${index + 1}/${cases.length} · Clues Open: ${revealedClues}/3` : undefined
      }
      summary={summary}
      titleOptions={
        <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-semibold text-violet-300 inline-flex items-center gap-1.5">
              <Search className="w-4 h-4" />
              Investigation Difficulty
            </span>
            <span className="font-mono">Best: {player.highScores['word-detective']?.bestScore ?? 0}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('standard')}
              className={`min-h-11 rounded-xl border text-xs font-bold cursor-pointer ${
                mode === 'standard'
                  ? 'bg-violet-400 text-slate-950 border-violet-200'
                  : 'bg-white/5 text-slate-200 border-white/10'
              }`}
            >
              Standard (4 Suspects)
            </button>
            <button
              type="button"
              onClick={() => setMode('expert')}
              className={`min-h-11 rounded-xl border text-xs font-bold cursor-pointer ${
                mode === 'expert'
                  ? 'bg-violet-400 text-slate-950 border-violet-200'
                  : 'bg-white/5 text-slate-200 border-white/10'
              }`}
            >
              Expert (6 Suspects)
            </button>
          </div>
        </div>
      }
    >
      {current && (
        <div className="w-full max-w-3xl space-y-5">
          {/* Clue Case Board */}
          <div className="rounded-3xl bg-slate-900/90 border border-white/15 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-300">
                <ShieldAlert className="w-4 h-4" />
                Case File #{index + 1} · {current.partOfSpeech}
              </span>
              {revealedClues < current.clues.length && pickedWordId === null && (
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playFlip();
                    setRevealedClues((c) => Math.min(current.clues.length, c + 1));
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 min-h-10 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-xs font-bold text-amber-200 cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  Reveal Next Clue ({revealedClues}/3)
                </button>
              )}
            </div>

            <div className="space-y-3">
              {current.clues.slice(0, revealedClues).map((c) => (
                <div
                  key={c.tier}
                  className="rounded-2xl bg-slate-950/75 border border-white/10 p-4 space-y-1"
                >
                  <span className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                    Clue {c.tier}: {c.label}
                  </span>
                  <p className="text-sm sm:text-base text-slate-100 leading-relaxed">{c.text}</p>
                </div>
              ))}
            </div>

            {/* Suspect Grid */}
            <div className="pt-2">
              <p className="text-xs font-mono uppercase tracking-wider text-slate-400 mb-3">
                Select Matching Suspect Word ({revealedClues === 1 ? '+120 Early Bonus' : revealedClues === 2 ? '+60 Bonus' : '+15 Bonus'})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {current.suspects.map((sus) => {
                  const answered = pickedWordId !== null;
                  const isTarget = sus.wordId === current.wordId;
                  const isPicked = sus.wordId === pickedWordId;
                  let cls =
                    'bg-white/5 hover:bg-violet-500/15 border-white/15 hover:border-violet-400/60 text-white';
                  if (answered) {
                    if (isTarget) cls = 'bg-emerald-500/20 border-emerald-400 text-emerald-100';
                    else if (isPicked) cls = 'bg-rose-500/20 border-rose-400 text-rose-100';
                    else cls = 'bg-white/5 border-white/5 text-slate-500';
                  }

                  return (
                    <button
                      key={sus.wordId}
                      type="button"
                      disabled={answered}
                      onClick={() => void handleSolve(sus.wordId)}
                      className={`min-h-14 px-4 py-3 rounded-2xl border flex items-center justify-between gap-2 text-left transition-all ${cls} ${
                        answered ? 'cursor-default' : 'cursor-pointer'
                      }`}
                    >
                      <div>
                        <span className="text-base font-bold block">{sus.word}</span>
                        <span className="text-xs font-mono text-slate-400">
                          {sus.ipa} · {sus.partOfSpeech}
                        </span>
                      </div>
                      {answered && isTarget && <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />}
                      {answered && isPicked && !isTarget && <XCircle className="w-5 h-5 text-rose-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </GameShell>
  );
};
