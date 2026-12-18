import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Compass,
  Crown,
  Lock,
  Sparkles,
  Star,
  Volume2,
  XCircle,
} from 'lucide-react';
import type {
  AcademicWordSetId,
  ToeflAnalyticsSummary,
  ToeflChallengeQuestion,
  ToeflPlayerProgress,
} from '../../../types/toefl';
import { gameAudio, speakEnglishWord } from '../../../utils/gameAudio';
import { GameShell, type GameShellPhase, type GameSummaryStats } from '../GameShell';
import {
  completeToeflSession,
  startToeflSession,
  submitToeflAnswer,
} from '../toeflApi';

export interface ToeflGameProps {
  player: ToeflPlayerProgress;
  regions: Array<{ regionIndex: number; topic: string; description: string; wordCount: number }>;
  wordSet?: AcademicWordSetId;
  soundMuted: boolean;
  onToggleSound: () => void;
  onExit: () => void;
  onProgressUpdated: (player: ToeflPlayerProgress, analytics: ToeflAnalyticsSummary) => void;
}

export const WordQuestGame: React.FC<ToeflGameProps> = ({
  player,
  regions,
  wordSet,
  soundMuted,
  onToggleSound,
  onExit,
  onProgressUpdated,
}) => {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<GameShellPhase>('title');
  const [selectedRegion, setSelectedRegion] = useState<number>(() => {
    const unlocked = Object.values(player.regionProgress)
      .filter((r) => r.unlocked)
      .map((r) => r.regionIndex);
    return unlocked.length > 0 ? Math.max(...unlocked) : 1;
  });
  const [selectedLevel, setSelectedLevel] = useState<number>(1);
  const [sessionId, setSessionId] = useState<string>('');
  const [questions, setQuestions] = useState<ToeflChallengeQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [chosenOption, setChosenOption] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [lives, setLives] = useState(4);
  const [summary, setSummary] = useState<GameSummaryStats | null>(null);
  const [loading, setLoading] = useState(false);
  const questionStartRef = useRef<number>(Date.now());

  const currentQuestion = questions[index] ?? null;
  const activeRegionMeta = useMemo(
    () => regions.find((r) => r.regionIndex === selectedRegion) ?? regions[0],
    [regions, selectedRegion]
  );

  const activeRegionProg = player.regionProgress[selectedRegion] ?? {
    regionIndex: selectedRegion,
    unlocked: selectedRegion === 1,
    levelsCompleted: 0,
    bossDefeated: false,
    bestAccuracy: 0,
    starsEarned: 0,
  };

  const launchLevel = async (regionIdx = selectedRegion, levelIdx = selectedLevel) => {
    setLoading(true);
    try {
      const started = await startToeflSession({
        gameId: 'word-quest',
        wordSet,
        regionIndex: regionIdx,
        levelIndex: levelIdx,
      });
      setSessionId(started.session.sessionId);
      setQuestions(started.questions ?? []);
      setIndex(0);
      setChosenOption(null);
      setScore(0);
      setCombo(0);
      setMaxCombo(0);
      setCorrectCount(0);
      setLives(levelIdx === 5 ? 3 : 4);
      setSummary(null);
      questionStartRef.current = Date.now();
      setPhase('playing');
    } finally {
      setLoading(false);
    }
  };

  const finishQuest = async (finalScore: number, finalCorrect: number, finalCombo: number, defeatedLives: boolean) => {
    const total = Math.max(1, questions.length);
    const accuracy = Math.round((finalCorrect / total) * 100);
    const passed = !defeatedLives && accuracy >= 65;
    const isBoss = selectedLevel === 5;
    const res = await completeToeflSession({
      sessionId,
      gameId: 'word-quest',
      score: finalScore,
      correctCount: finalCorrect,
      totalQuestions: total,
      maxCombo: finalCombo,
      regionIndex: selectedRegion,
      levelIndex: selectedLevel,
      bossDefeated: isBoss && passed,
    });
    onProgressUpdated(res.player, res.analytics);
    if (passed) gameAudio.playVictory();
    else gameAudio.playGameOver();

    setSummary({
      score: finalScore,
      accuracy,
      correctCount: finalCorrect,
      totalQuestions: total,
      maxCombo: finalCombo,
      xpEarned: res.bonusXp,
      coinsEarned: res.bonusCoins,
      subtitle: passed
        ? isBoss
          ? t('toefl.wordQuest.passSubtitleBoss', { region: selectedRegion })
          : t('toefl.wordQuest.passSubtitleLevel', {
              level: selectedLevel,
              topic: activeRegionMeta?.topic ?? '',
            })
        : t('toefl.wordQuest.failSubtitle'),
    });
    setPhase(passed ? 'victory' : 'gameover');
  };

  const handleSelectOption = async (optIdx: number) => {
    if (!currentQuestion || chosenOption !== null) return;
    setChosenOption(optIdx);
    const isCorrect = optIdx === currentQuestion.correctIndex;
    const elapsed = Date.now() - questionStartRef.current;

    const nextCombo = isCorrect ? combo + 1 : 0;
    const nextMaxCombo = Math.max(maxCombo, nextCombo);
    const nextCorrect = isCorrect ? correctCount + 1 : correctCount;
    const gained = isCorrect ? 100 + nextCombo * 20 : 0;
    const nextScore = score + gained;
    const nextLives = isCorrect ? lives : lives - 1;

    setCombo(nextCombo);
    setMaxCombo(nextMaxCombo);
    setCorrectCount(nextCorrect);
    setScore(nextScore);
    setLives(nextLives);

    if (isCorrect) gameAudio.playCorrect(nextCombo);
    else gameAudio.playWrong();

    try {
      const ansRes = await submitToeflAnswer({
        sessionId,
        wordId: currentQuestion.wordId,
        dimension: currentQuestion.dimension,
        correct: isCorrect,
        responseMs: elapsed,
      });
      onProgressUpdated(ansRes.player, ansRes.analytics);
    } catch {
      // Keep UI fluid
    }

    setTimeout(() => {
      if (nextLives <= 0) {
        void finishQuest(nextScore, nextCorrect, nextMaxCombo, true);
      } else if (index + 1 >= questions.length) {
        void finishQuest(nextScore, nextCorrect, nextMaxCombo, false);
      } else {
        setIndex((i) => i + 1);
        setChosenOption(null);
        questionStartRef.current = Date.now();
      }
    }, 950);
  };

  return (
    <GameShell
      gameId="word-quest"
      title={t('toefl.wordQuest.title')}
      tagline={t('toefl.wordQuest.tagline')}
      phase={phase}
      themeId={player.activeTheme}
      soundMuted={soundMuted}
      onToggleSound={onToggleSound}
      onExit={onExit}
      onStart={() => launchLevel(selectedRegion, selectedLevel)}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      onRestart={() => launchLevel(selectedRegion, selectedLevel)}
      score={score}
      combo={combo}
      lives={lives}
      maxLives={selectedLevel === 5 ? 3 : 4}
      progressLabel={
        phase === 'playing' && activeRegionMeta
          ? t('toefl.wordQuest.progressLabel', {
              region: selectedRegion,
              topic: activeRegionMeta.topic,
              level: selectedLevel,
              current: index + 1,
              total: questions.length,
            })
          : undefined
      }
      summary={summary}
      titleOptions={
        <div className="space-y-4">
          {/* Interactive 18-Region World Map Grid */}
          <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-400 mb-2.5">
              <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-300">
                <Compass className="w-4 h-4" />
                {t('toefl.wordQuest.selectProvince')}
              </span>
              <span className="font-mono tabular-nums">
                {t('toefl.wordQuest.unlockedRatio', {
                  unlocked: Object.values(player.regionProgress).filter((r) => r.unlocked).length,
                })}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-2">
              {regions.map((reg) => {
                const rp = player.regionProgress[reg.regionIndex];
                const unlocked = rp?.unlocked ?? reg.regionIndex === 1;
                const active = selectedRegion === reg.regionIndex;
                return (
                  <button
                    key={reg.regionIndex}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => {
                      setSelectedRegion(reg.regionIndex);
                      const maxLvl = Math.min(5, (rp?.levelsCompleted ?? 0) + 1);
                      setSelectedLevel(maxLvl);
                    }}
                    className={`min-h-11 rounded-xl border text-xs font-bold font-mono tabular-nums flex flex-col items-center justify-center transition-all ${
                      active
                        ? 'bg-cyan-500 text-slate-950 border-cyan-300 shadow-lg shadow-cyan-500/25 cursor-pointer'
                        : unlocked
                        ? 'bg-white/5 hover:bg-white/15 text-white border-white/15 cursor-pointer'
                        : 'bg-slate-900/60 text-slate-600 border-white/5 cursor-not-allowed'
                    }`}
                    title={t('toefl.wordQuest.regionButtonTitle', {
                      index: reg.regionIndex,
                      topic: reg.topic,
                    })}
                  >
                    <span>R{reg.regionIndex}</span>
                    {rp?.bossDefeated ? (
                      <Crown className="w-3 h-3 text-amber-300 mt-0.5" />
                    ) : !unlocked ? (
                      <Lock className="w-3 h-3 mt-0.5" />
                    ) : (
                      <span className="text-[10px] opacity-80">{rp?.levelsCompleted ?? 0}/5</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Region & Level Picker */}
          {activeRegionMeta && (
            <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-white">
                    {t('toefl.wordQuest.regionHeading', {
                      index: activeRegionMeta.regionIndex,
                      topic: activeRegionMeta.topic,
                    })}
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">{activeRegionMeta.description}</p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-mono text-amber-300 shrink-0">
                  <Star className="w-3.5 h-3.5 fill-amber-300" />
                  {activeRegionProg.starsEarned}/15
                </span>
              </div>

              <div className="grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((lvl) => {
                  const lvlUnlocked = lvl <= activeRegionProg.levelsCompleted + 1;
                  const isBoss = lvl === 5;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      disabled={!lvlUnlocked}
                      onClick={() => setSelectedLevel(lvl)}
                      className={`min-h-11 rounded-xl border text-xs font-bold flex flex-col items-center justify-center transition-all ${
                        selectedLevel === lvl
                          ? 'bg-amber-400 text-slate-950 border-amber-200 cursor-pointer'
                          : lvlUnlocked
                          ? 'bg-white/5 hover:bg-white/15 text-slate-100 border-white/15 cursor-pointer'
                          : 'bg-slate-950/60 text-slate-600 border-white/5 cursor-not-allowed'
                      }`}
                    >
                      <span>
                        {isBoss ? t('toefl.wordQuest.bossShort') : t('toefl.wordQuest.levelShort', { level: lvl })}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {loading && (
            <p className="text-xs text-cyan-300 text-center">{t('toefl.wordQuest.generatingStage')}</p>
          )}
        </div>
      }
    >
      {currentQuestion && (
        <div className="w-full max-w-2xl space-y-5">
          {/* Stage Progress Meter */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-mono tabular-nums text-slate-400">
              <span>
                {selectedLevel === 5
                  ? t('toefl.wordQuest.bossEncounter')
                  : t('toefl.wordQuest.stageChallenge', { level: selectedLevel })}
              </span>
              <span>
                {index + 1} / {questions.length}
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-blue-500 transition-all duration-300"
                style={{ width: `${((index + 1) / questions.length) * 100}%` }}
              />
            </div>
          </div>

          {/* Prompt Card */}
          <div className="rounded-3xl bg-slate-900/90 border border-white/15 p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-mono uppercase tracking-wider text-cyan-300">
                {t('toefl.wordQuest.dimensionChallenge', {
                  dimension: t(`toefl.analytics.dimensions.${currentQuestion.dimension}`, {
                    defaultValue: currentQuestion.dimension,
                  }),
                })}
              </span>
              <button
                type="button"
                onClick={() => speakEnglishWord(currentQuestion.word)}
                className="inline-flex items-center gap-1.5 px-3 min-h-10 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <Volume2 className="w-4 h-4 text-cyan-300" />
                {t('toefl.wordQuest.listenBtn', { ipa: currentQuestion.ipa })}
              </button>
            </div>

            <h2 className="text-xl sm:text-2xl font-bold text-white leading-snug">
              {currentQuestion.promptText}
            </h2>

            <div className="grid grid-cols-1 gap-3 pt-1">
              {currentQuestion.options.map((opt, idx) => {
                const answered = chosenOption !== null;
                const isCorrect = idx === currentQuestion.correctIndex;
                const isPicked = idx === chosenOption;

                let btnClass =
                  'bg-white/5 hover:bg-white/12 border-white/15 text-slate-100 hover:border-cyan-400/50';
                if (answered) {
                  if (isCorrect) {
                    btnClass = 'bg-emerald-500/20 border-emerald-400 text-emerald-100';
                  } else if (isPicked) {
                    btnClass = 'bg-rose-500/20 border-rose-400 text-rose-100';
                  } else {
                    btnClass = 'bg-white/5 border-white/5 text-slate-500';
                  }
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={answered}
                    onClick={() => void handleSelectOption(idx)}
                    className={`min-h-14 w-full px-4 py-3 rounded-2xl border text-left text-sm sm:text-base font-medium flex items-center justify-between gap-3 transition-all ${btnClass} ${
                      answered ? 'cursor-default' : 'cursor-pointer'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-lg bg-white/10 text-xs font-mono font-bold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span>{opt}</span>
                    </span>
                    {answered && isCorrect && <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />}
                    {answered && isPicked && !isCorrect && <XCircle className="w-5 h-5 text-rose-400 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {chosenOption !== null && (
              <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-4 text-xs sm:text-sm text-slate-300 flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
                <span>{currentQuestion.explanation}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </GameShell>
  );
};
