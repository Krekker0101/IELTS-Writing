import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Grid, Sparkles, Volume2 } from 'lucide-react';
import type { WordDimension } from '../../../types/toefl';
import { gameAudio, speakEnglishWord } from '../../../utils/gameAudio';
import { GameShell, type GameShellPhase, type GameSummaryStats } from '../GameShell';
import { completeToeflSession, startToeflSession, submitToeflAnswer } from '../toeflApi';
import type { ToeflGameProps } from './WordQuestGame';

interface MemoryPairSpec {
  pairId: string;
  wordId: string;
  word: string;
  ipa: string;
  partOfSpeech: string;
  matchLabel: string;
  matchType: string;
  dimension: WordDimension;
}

interface CardTile {
  uid: string;
  pairId: string;
  wordId: string;
  word: string;
  dimension: WordDimension;
  side: 'word' | 'clue';
  badge: string;
  primaryText: string;
  secondaryText?: string;
}

export const MemoryMatchGame: React.FC<ToeflGameProps> = ({
  player,
  wordSet,
  soundMuted,
  onToggleSound,
  onExit,
  onProgressUpdated,
}) => {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<GameShellPhase>('title');
  const [pairSize, setPairSize] = useState<'6' | '8' | '12'>('6');
  const [sessionId, setSessionId] = useState('');
  const [cards, setCards] = useState<CardTile[]>([]);
  const [flippedIds, setFlippedIds] = useState<string[]>([]);
  const [matchedPairs, setMatchedPairs] = useState<Set<string>>(new Set());
  const [moves, setMoves] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [summary, setSummary] = useState<GameSummaryStats | null>(null);
  const lockBoardRef = useRef(false);
  const pairStartRef = useRef(Date.now());

  const startBoard = async () => {
    const started = await startToeflSession({
      gameId: 'memory-match',
      mode: pairSize,
      wordSet,
    });
    const pairs = (started.pairs ?? []) as MemoryPairSpec[];
    const tiles: CardTile[] = [];
    for (const p of pairs) {
      tiles.push({
        uid: `${p.pairId}-w`,
        pairId: p.pairId,
        wordId: p.wordId,
        word: p.word,
        dimension: p.dimension,
        side: 'word',
        badge: p.partOfSpeech,
        primaryText: p.word,
        secondaryText: p.ipa,
      });
      tiles.push({
        uid: `${p.pairId}-c`,
        pairId: p.pairId,
        wordId: p.wordId,
        word: p.word,
        dimension: p.dimension,
        side: 'clue',
        badge: p.matchType,
        primaryText: p.matchLabel,
      });
    }
    for (let i = tiles.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }

    setSessionId(started.session.sessionId);
    setCards(tiles);
    setFlippedIds([]);
    setMatchedPairs(new Set());
    setMoves(0);
    setMistakes(0);
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setElapsedSec(0);
    setSummary(null);
    lockBoardRef.current = false;
    pairStartRef.current = Date.now();
    setPhase('playing');
  };

  useEffect(() => {
    if (phase !== 'playing') return;
    const timerId = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timerId);
  }, [phase]);

  const finishMemory = async (finalScore: number, finalMistakes: number, finalCombo: number, totalPairs: number) => {
    const totalAttempts = totalPairs + finalMistakes;
    const accuracy = totalAttempts > 0 ? Math.round((totalPairs / totalAttempts) * 100) : 100;
    const res = await completeToeflSession({
      sessionId,
      gameId: 'memory-match',
      mode: pairSize,
      score: finalScore,
      correctCount: totalPairs,
      totalQuestions: totalAttempts,
      maxCombo: finalCombo,
    });
    onProgressUpdated(res.player, res.analytics);
    gameAudio.playVictory();
    setSummary({
      score: finalScore,
      accuracy,
      correctCount: totalPairs,
      totalQuestions: totalAttempts,
      maxCombo: finalCombo,
      xpEarned: res.bonusXp,
      coinsEarned: res.bonusCoins,
      subtitle: t('toefl.memoryMatch.pairsSubtitle', {
        pairs: totalPairs,
        moves: moves + 1,
        sec: elapsedSec,
      }),
    });
    setPhase('victory');
  };

  const handleCardTap = (tile: CardTile) => {
    if (
      phase !== 'playing' ||
      lockBoardRef.current ||
      flippedIds.includes(tile.uid) ||
      matchedPairs.has(tile.pairId)
    ) {
      return;
    }

    gameAudio.playFlip();
    if (tile.side === 'word') {
      speakEnglishWord(tile.word);
    }

    const nextFlipped = [...flippedIds, tile.uid];
    setFlippedIds(nextFlipped);

    if (nextFlipped.length < 2) return;

    lockBoardRef.current = true;
    setMoves((m) => m + 1);
    const first = cards.find((c) => c.uid === nextFlipped[0]);
    const second = tile;
    if (!first) {
      lockBoardRef.current = false;
      return;
    }

    const isMatch = first.pairId === second.pairId && first.uid !== second.uid;
    const elapsedMs = Date.now() - pairStartRef.current;
    pairStartRef.current = Date.now();

    if (isMatch) {
      const nextCombo = combo + 1;
      const nextMaxCombo = Math.max(maxCombo, nextCombo);
      const nextScore = score + 140 + nextCombo * 25;
      const nextMatched = new Set(matchedPairs);
      nextMatched.add(tile.pairId);

      setCombo(nextCombo);
      setMaxCombo(nextMaxCombo);
      setScore(nextScore);
      setMatchedPairs(nextMatched);
      gameAudio.playCorrect(nextCombo);

      void submitToeflAnswer({
        sessionId,
        wordId: tile.wordId,
        dimension: tile.dimension,
        correct: true,
        responseMs: elapsedMs,
      }).then((r) => onProgressUpdated(r.player, r.analytics));

      setTimeout(() => {
        setFlippedIds([]);
        lockBoardRef.current = false;
        const totalPairs = cards.length / 2;
        if (nextMatched.size >= totalPairs) {
          void finishMemory(nextScore, mistakes, nextMaxCombo, totalPairs);
        }
      }, 420);
    } else {
      const nextMistakes = mistakes + 1;
      setMistakes(nextMistakes);
      setCombo(0);
      gameAudio.playWrong();

      void submitToeflAnswer({
        sessionId,
        wordId: first.wordId,
        dimension: first.dimension,
        correct: false,
        responseMs: elapsedMs,
      }).then((r) => onProgressUpdated(r.player, r.analytics));

      setTimeout(() => {
        setFlippedIds([]);
        lockBoardRef.current = false;
      }, 900);
    }
  };

  const gridCols =
    pairSize === '12'
      ? 'grid-cols-3 sm:grid-cols-6'
      : pairSize === '8'
      ? 'grid-cols-2 sm:grid-cols-4'
      : 'grid-cols-3 sm:grid-cols-4';

  return (
    <GameShell
      gameId="memory-match"
      title={t('toefl.memoryMatch.title')}
      tagline={t('toefl.memoryMatch.tagline')}
      phase={phase}
      themeId={player.activeTheme}
      soundMuted={soundMuted}
      onToggleSound={onToggleSound}
      onExit={onExit}
      onStart={() => void startBoard()}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      onRestart={() => void startBoard()}
      score={score}
      combo={combo}
      timerLabel={t('toefl.memoryMatch.timerSeconds', { sec: elapsedSec })}
      progressLabel={
        phase === 'playing'
          ? t('toefl.memoryMatch.progressLabel', {
              matched: matchedPairs.size,
              total: cards.length / 2,
              moves,
              mistakes,
            })
          : undefined
      }
      summary={summary}
      titleOptions={
        <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-semibold text-emerald-300 inline-flex items-center gap-1.5">
              <Grid className="w-4 h-4" />
              {t('toefl.memoryMatch.selectSize')}
            </span>
            <span className="font-mono">
              {t('toefl.memoryMatch.bestScore', {
                score: player.highScores['memory-match']?.bestScore ?? 0,
              })}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(['6', '8', '12'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setPairSize(sz)}
                className={`min-h-12 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                  pairSize === sz
                    ? 'bg-emerald-400 text-slate-950 border-emerald-200'
                    : 'bg-white/5 hover:bg-white/15 text-slate-200 border-white/10'
                }`}
              >
                {t('toefl.memoryMatch.pairsOption', {
                  pairs: sz,
                  cards: Number(sz) * 2,
                })}
              </button>
            ))}
          </div>
        </div>
      }
    >
      <div className={`w-full grid ${gridCols} gap-2.5 sm:gap-3.5`}>
        {cards.map((tile) => {
          const isMatched = matchedPairs.has(tile.pairId);
          const isFlipped = isMatched || flippedIds.includes(tile.uid);

          return (
            <button
              key={tile.uid}
              type="button"
              onClick={() => handleCardTap(tile)}
              disabled={isMatched}
              className="flip-card-scene h-28 sm:h-36 w-full text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-2xl"
              aria-label={isFlipped ? tile.primaryText : t('toefl.memoryMatch.hiddenCardAria')}
            >
              <div className={`flip-card-inner h-full ${isFlipped ? 'is-flipped' : ''}`}>
                {/* Card Back */}
                <div className="flip-card-face absolute inset-0 rounded-2xl bg-gradient-to-br from-slate-800 to-slate-900 border border-white/15 hover:border-cyan-400/50 flex flex-col items-center justify-center p-3 shadow-lg">
                  <Sparkles className="w-5 h-5 text-cyan-400/70 mb-1" />
                  <span className="text-[11px] font-mono uppercase tracking-widest text-slate-400">
                    {t('toefl.memoryMatch.cardBackBrand')}
                  </span>
                </div>

                {/* Card Front */}
                <div
                  className={`flip-card-face flip-card-face-back absolute inset-0 rounded-2xl border p-3 flex flex-col justify-between shadow-lg ${
                    isMatched
                      ? 'bg-emerald-950/80 border-emerald-400/70 text-emerald-100'
                      : tile.side === 'word'
                      ? 'bg-slate-900 border-cyan-400/60 text-white'
                      : 'bg-slate-900 border-amber-400/50 text-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-cyan-200">
                      {tile.badge}
                    </span>
                    {tile.side === 'word' && (
                      <Volume2 className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                    )}
                  </div>
                  <p
                    className={`font-semibold leading-snug line-clamp-4 ${
                      tile.side === 'word'
                        ? 'text-sm sm:text-base font-bold text-center'
                        : 'text-[11px] sm:text-xs text-slate-200'
                    }`}
                  >
                    {tile.primaryText}
                  </p>
                  {tile.secondaryText ? (
                    <span className="text-[10px] font-mono text-slate-400 text-center truncate">
                      {tile.secondaryText}
                    </span>
                  ) : (
                    <span />
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </GameShell>
  );
};
