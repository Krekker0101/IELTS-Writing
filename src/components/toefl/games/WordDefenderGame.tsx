import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Shield, Snowflake, Sparkles, Zap } from 'lucide-react';
import { gameAudio } from '../../../utils/gameAudio';
import { GameShell, type GameShellPhase, type GameSummaryStats } from '../GameShell';
import { completeToeflSession, startToeflSession, submitToeflAnswer } from '../toeflApi';
import type { ToeflGameProps } from './WordQuestGame';

interface DefenderWaveSpec {
  waveIndex: number;
  wordId: string;
  targetWord: string;
  ipa: string;
  clueText: string;
  isGolden: boolean;
  decoys: string[];
  explanation: string;
}

interface FallingCapsule {
  id: string;
  label: string;
  isTarget: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  isGolden: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}

export const WordDefenderGame: React.FC<ToeflGameProps> = ({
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
  const [waves, setWaves] = useState<DefenderWaveSpec[]>([]);
  const [waveIdx, setWaveIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [lives, setLives] = useState(4);
  const [freezeCharges, setFreezeCharges] = useState(1);
  const [shieldActive, setShieldActive] = useState(false);
  const [empCharges, setEmpCharges] = useState(1);
  const [freezeTimer, setFreezeTimer] = useState(0);
  const [typedIntercept, setTypedIntercept] = useState('');
  const [bannerNote, setBannerNote] = useState<string>('');
  const [summary, setSummary] = useState<GameSummaryStats | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const capsulesRef = useRef<FallingCapsule[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const shakeRef = useRef(0);
  const hitstopRef = useRef(0);
  const stateRef = useRef({
    score: 0,
    combo: 0,
    maxCombo: 0,
    correctCount: 0,
    lives: 4,
    waveIdx: 0,
    shieldActive: false,
    freezeUntil: 0,
    ended: false,
  });
  const wavesRef = useRef<DefenderWaveSpec[]>([]);
  const sessionIdRef = useRef('');
  const waveStartRef = useRef(Date.now());
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const currentWave = waves[waveIdx] ?? null;

  const spawnParticles = (x: number, y: number, color: string, count = 18) => {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 70 + Math.random() * 190;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        color,
      });
    }
  };

  const spawnWaveCapsules = useCallback((wave: DefenderWaveSpec) => {
    const labels = [wave.targetWord, ...wave.decoys.slice(0, 3)];
    for (let i = labels.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [labels[i], labels[j]] = [labels[j], labels[i]];
    }
    const baseSpeed = 48 + Math.min(52, wave.waveIndex * 2.5);
    const laneWidth = 760 / labels.length;

    capsulesRef.current = labels.map((label, idx) => ({
      id: `${wave.waveIndex}-${idx}-${label}`,
      label,
      isTarget: label === wave.targetWord,
      x: 40 + idx * laneWidth + laneWidth / 2,
      y: -30 - idx * 24,
      vx: (Math.random() - 0.5) * 18,
      vy: baseSpeed + Math.random() * 18,
      width: Math.max(118, label.length * 11 + 36),
      height: 44,
      isGolden: wave.isGolden && label === wave.targetWord,
    }));
    waveStartRef.current = Date.now();
  }, []);

  const endDefender = useCallback(
    async (victory: boolean) => {
      if (stateRef.current.ended) return;
      stateRef.current.ended = true;
      const st = stateRef.current;
      const total = Math.max(1, st.waveIdx + (victory ? 0 : 1));
      const accuracy = Math.round((st.correctCount / total) * 100);
      const res = await completeToeflSession({
        sessionId: sessionIdRef.current,
        gameId: 'word-defender',
        score: st.score,
        correctCount: st.correctCount,
        totalQuestions: total,
        maxCombo: st.maxCombo,
      });
      onProgressUpdated(res.player, res.analytics);
      if (victory) gameAudio.playVictory();
      else gameAudio.playGameOver();

      setSummary({
        score: st.score,
        accuracy,
        correctCount: st.correctCount,
        totalQuestions: total,
        maxCombo: st.maxCombo,
        xpEarned: res.bonusXp,
        coinsEarned: res.bonusCoins,
        subtitle: victory
          ? t('toefl.wordDefender.victorySubtitle', { total: wavesRef.current.length })
          : t('toefl.wordDefender.defeatSubtitle', { wave: st.waveIdx + 1 }),
      });
      setPhase(victory ? 'victory' : 'gameover');
    },
    [onProgressUpdated, t]
  );

  const advanceWaveOrEnd = useCallback(
    (nextWaveIdx: number) => {
      if (nextWaveIdx >= wavesRef.current.length) {
        void endDefender(true);
      } else {
        stateRef.current.waveIdx = nextWaveIdx;
        setWaveIdx(nextWaveIdx);
        spawnWaveCapsules(wavesRef.current[nextWaveIdx]);
      }
    },
    [endDefender, spawnWaveCapsules]
  );

  const handleCapsuleHit = useCallback(
    (capsule: FallingCapsule) => {
      if (stateRef.current.ended) return;
      const wave = wavesRef.current[stateRef.current.waveIdx];
      if (!wave) return;
      const elapsedMs = Date.now() - waveStartRef.current;

      if (capsule.isTarget) {
        const nextCombo = stateRef.current.combo + 1;
        const nextMax = Math.max(stateRef.current.maxCombo, nextCombo);
        const mult = Math.min(4, 1 + Math.floor(nextCombo / 3));
        const bonus = capsule.isGolden ? 260 : 120;
        const gained = bonus * mult;

        stateRef.current.combo = nextCombo;
        stateRef.current.maxCombo = nextMax;
        stateRef.current.correctCount += 1;
        stateRef.current.score += gained;

        setCombo(nextCombo);
        setMaxCombo(nextMax);
        setCorrectCount(stateRef.current.correctCount);
        setScore(stateRef.current.score);
        setBannerNote(
          t('toefl.wordDefender.interceptedBanner', {
            word: wave.targetWord,
            points: gained,
          })
        );
        setTypedIntercept('');

        if (capsule.isGolden) {
          setFreezeCharges((f) => Math.min(3, f + 1));
          setShieldActive(true);
          stateRef.current.shieldActive = true;
          gameAudio.playPowerup();
        } else {
          gameAudio.playCorrect(nextCombo);
        }

        spawnParticles(capsule.x, capsule.y, capsule.isGolden ? '#FBBF24' : '#34D399', 22);
        hitstopRef.current = 0.04;

        void submitToeflAnswer({
          sessionId: sessionIdRef.current,
          wordId: wave.wordId,
          dimension: 'recognition',
          correct: true,
          responseMs: elapsedMs,
        }).then((r) => onProgressUpdated(r.player, r.analytics));

        advanceWaveOrEnd(stateRef.current.waveIdx + 1);
      } else {
        // Decoy hit
        capsulesRef.current = capsulesRef.current.filter((c) => c.id !== capsule.id);
        spawnParticles(capsule.x, capsule.y, '#F87171', 14);
        if (!prefersReducedMotion) shakeRef.current = 0.25;
        gameAudio.playWrong();

        if (stateRef.current.shieldActive) {
          stateRef.current.shieldActive = false;
          setShieldActive(false);
          setBannerNote(t('toefl.wordDefender.shieldAbsorbedBanner'));
        } else {
          stateRef.current.combo = 0;
          stateRef.current.lives -= 1;
          setCombo(0);
          setLives(stateRef.current.lives);
          setBannerNote(
            t('toefl.wordDefender.decoyBanner', {
              label: capsule.label,
              clue: wave.clueText,
            })
          );
          if (stateRef.current.lives <= 0) {
            void submitToeflAnswer({
              sessionId: sessionIdRef.current,
              wordId: wave.wordId,
              dimension: 'recognition',
              correct: false,
              responseMs: elapsedMs,
            }).then((r) => onProgressUpdated(r.player, r.analytics));
            void endDefender(false);
          }
        }
      }
    },
    [advanceWaveOrEnd, endDefender, onProgressUpdated, prefersReducedMotion, t]
  );

  const startDefender = async () => {
    const started = await startToeflSession({ gameId: 'word-defender', wordSet });
    const loadedWaves = (started.waves ?? []) as DefenderWaveSpec[];
    sessionIdRef.current = started.session.sessionId;
    wavesRef.current = loadedWaves;
    setSessionId(started.session.sessionId);
    setWaves(loadedWaves);

    stateRef.current = {
      score: 0,
      combo: 0,
      maxCombo: 0,
      correctCount: 0,
      lives: 4,
      waveIdx: 0,
      shieldActive: false,
      freezeUntil: 0,
      ended: false,
    };

    setWaveIdx(0);
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setCorrectCount(0);
    setLives(4);
    setFreezeCharges(1);
    setShieldActive(false);
    setEmpCharges(1);
    setFreezeTimer(0);
    setTypedIntercept('');
    setBannerNote(t('toefl.wordDefender.initialBanner'));
    setSummary(null);
    particlesRef.current = [];
    if (loadedWaves.length > 0) spawnWaveCapsules(loadedWaves[0]);
    setPhase('playing');
  };

  // Isolated 60fps Canvas Loop with clamped dt <= 0.05s
  useEffect(() => {
    if (phase !== 'playing') return;
    let rafId = 0;
    let lastTs = performance.now();

    const loop = (now: number) => {
      const rawDt = (now - lastTs) / 1000;
      lastTs = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      if (hitstopRef.current > 0) {
        hitstopRef.current = Math.max(0, hitstopRef.current - dt);
      } else {
        const frozen = Date.now() < stateRef.current.freezeUntil;
        setFreezeTimer(frozen ? Math.ceil((stateRef.current.freezeUntil - Date.now()) / 1000) : 0);
        const speedFactor = frozen ? 0.25 : 1;

        for (const cap of capsulesRef.current) {
          cap.x += cap.vx * dt * speedFactor;
          cap.y += cap.vy * dt * speedFactor;
          if (cap.x < 70 || cap.x > 730) cap.vx *= -1;
        }

        // Check ground impact of target capsule
        const missedTarget = capsulesRef.current.find((c) => c.isTarget && c.y >= 415);
        if (missedTarget) {
          const wave = wavesRef.current[stateRef.current.waveIdx];
          if (wave) {
            void submitToeflAnswer({
              sessionId: sessionIdRef.current,
              wordId: wave.wordId,
              dimension: 'recognition',
              correct: false,
              responseMs: Date.now() - waveStartRef.current,
            }).then((r) => onProgressUpdated(r.player, r.analytics));
          }

          if (stateRef.current.shieldActive) {
            stateRef.current.shieldActive = false;
            setShieldActive(false);
            setBannerNote(
              t('toefl.wordDefender.shieldSavedBanner', { word: missedTarget.label })
            );
            advanceWaveOrEnd(stateRef.current.waveIdx + 1);
          } else {
            stateRef.current.combo = 0;
            stateRef.current.lives -= 1;
            setCombo(0);
            setLives(stateRef.current.lives);
            if (!prefersReducedMotion) shakeRef.current = 0.28;
            gameAudio.playWrong();
            if (stateRef.current.lives <= 0) {
              void endDefender(false);
            } else {
              advanceWaveOrEnd(stateRef.current.waveIdx + 1);
            }
          }
        }
      }

      // Update particles
      particlesRef.current = particlesRef.current
        .map((p) => ({
          ...p,
          x: p.x + p.vx * dt,
          y: p.y + p.vy * dt,
          life: p.life - dt,
        }))
        .filter((p) => p.life > 0);

      if (shakeRef.current > 0) {
        shakeRef.current = Math.max(0, shakeRef.current - dt);
      }

      // Render Frame
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        ctx.save();
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (shakeRef.current > 0 && !prefersReducedMotion) {
          const mag = shakeRef.current * 14;
          ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
        }

        // Background star grid
        ctx.fillStyle = '#060A14';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
        ctx.lineWidth = 1;
        for (let gx = 0; gx < canvas.width; gx += 40) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, canvas.height);
          ctx.stroke();
        }
        for (let gy = 0; gy < canvas.height; gy += 40) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(canvas.width, gy);
          ctx.stroke();
        }

        // Defense horizon line
        ctx.strokeStyle = stateRef.current.shieldActive ? '#34D399' : '#38BDF8';
        ctx.lineWidth = stateRef.current.shieldActive ? 4 : 2;
        ctx.beginPath();
        ctx.moveTo(0, 420);
        ctx.lineTo(canvas.width, 420);
        ctx.stroke();

        // Falling word capsules
        for (const cap of capsulesRef.current) {
          const rx = cap.x - cap.width / 2;
          const ry = cap.y - cap.height / 2;

          ctx.fillStyle = cap.isGolden ? 'rgba(245, 158, 11, 0.24)' : 'rgba(15, 23, 42, 0.92)';
          ctx.strokeStyle = cap.isGolden ? '#FBBF24' : '#38BDF8';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(rx, ry, cap.width, cap.height, 12);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#F8FAFC';
          ctx.font = 'bold 16px Manrope, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(cap.label, cap.x, cap.y);
        }

        // Particles
        for (const p of particlesRef.current) {
          ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.restore();
      }

      if (!stateRef.current.ended) {
        rafId = requestAnimationFrame(loop);
      }
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [phase, advanceWaveOrEnd, endDefender, onProgressUpdated, prefersReducedMotion, t]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || phase !== 'playing') return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const cx = (e.clientX - rect.left) * scaleX;
    const cy = (e.clientY - rect.top) * scaleY;

    const hit = capsulesRef.current.find(
      (c) =>
        cx >= c.x - c.width / 2 &&
        cx <= c.x + c.width / 2 &&
        cy >= c.y - c.height / 2 &&
        cy <= c.y + c.height / 2
    );
    if (hit) handleCapsuleHit(hit);
  };

  const triggerFreeze = () => {
    if (freezeCharges <= 0 || phase !== 'playing') return;
    setFreezeCharges((c) => c - 1);
    stateRef.current.freezeUntil = Date.now() + 5000;
    gameAudio.playPowerup();
    setBannerNote(t('toefl.wordDefender.freezeBanner'));
  };

  const triggerEmp = () => {
    if (empCharges <= 0 || phase !== 'playing') return;
    const target = capsulesRef.current.find((c) => c.isTarget);
    setEmpCharges((c) => c - 1);
    gameAudio.playPowerup();
    if (target) handleCapsuleHit(target);
  };

  const handleTypedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = typedIntercept.trim().toLowerCase();
    if (!q) return;
    const match = capsulesRef.current.find((c) => c.label.toLowerCase() === q);
    if (match) {
      handleCapsuleHit(match);
    } else {
      setBannerNote(t('toefl.wordDefender.noMatchBanner', { input: typedIntercept.trim() }));
    }
  };

  return (
    <GameShell
      gameId="word-defender"
      title={t('toefl.wordDefender.title')}
      tagline={t('toefl.wordDefender.tagline')}
      phase={phase}
      themeId={player.activeTheme}
      soundMuted={soundMuted}
      onToggleSound={onToggleSound}
      onExit={onExit}
      onStart={() => void startDefender()}
      onPause={() => setPhase('paused')}
      onResume={() => setPhase('playing')}
      onRestart={() => void startDefender()}
      score={score}
      combo={combo}
      lives={lives}
      maxLives={4}
      timerLabel={
        freezeTimer > 0 ? t('toefl.wordDefender.frozenTimer', { sec: freezeTimer }) : undefined
      }
      progressLabel={
        phase === 'playing'
          ? t('toefl.wordDefender.progressLabel', { current: waveIdx + 1, total: waves.length })
          : undefined
      }
      summary={summary}
    >
      {currentWave && (
        <div className="w-full max-w-4xl space-y-3">
          {/* Active Clue & Power-up Bar */}
          <div className="rounded-2xl bg-slate-900/95 border border-white/15 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider">
                <span className="text-cyan-300">{t('toefl.wordDefender.targetClue')}</span>
                {currentWave.isGolden && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40">
                    <Sparkles className="w-3 h-3" />
                    {t('toefl.wordDefender.goldenWave')}
                  </span>
                )}
                {shieldActive && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                    <Shield className="w-3 h-3" />
                    {t('toefl.wordDefender.shieldReady')}
                  </span>
                )}
              </div>
              <p className="text-base sm:text-lg font-bold text-white leading-snug">
                {currentWave.clueText}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={freezeCharges <= 0}
                onClick={triggerFreeze}
                className="min-h-11 px-3.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-xs font-bold text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Snowflake className="w-4 h-4" />
                {t('toefl.wordDefender.freezeBtn', { count: freezeCharges })}
              </button>
              <button
                type="button"
                disabled={empCharges <= 0}
                onClick={triggerEmp}
                className="min-h-11 px-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-xs font-bold text-amber-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Zap className="w-4 h-4" />
                {t('toefl.wordDefender.empBtn', { count: empCharges })}
              </button>
            </div>
          </div>

          {/* 60fps Interactive Canvas */}
          <div className="relative rounded-3xl overflow-hidden border border-white/15 shadow-2xl bg-[#060A14]">
            <canvas
              ref={canvasRef}
              width={800}
              height={450}
              onClick={handleCanvasClick}
              className="w-full h-auto block cursor-crosshair touch-manipulation"
            />
          </div>

          {/* Optional Direct Keyboard Intercept + Status */}
          <form onSubmit={handleTypedSubmit} className="flex flex-col sm:flex-row items-center gap-3">
            <input
              type="text"
              value={typedIntercept}
              onChange={(e) => setTypedIntercept(e.target.value)}
              placeholder={t('toefl.wordDefender.inputPlaceholder')}
              className="w-full sm:flex-1 min-h-11 px-4 rounded-xl bg-slate-900 border border-white/15 focus:border-cyan-400 focus:outline-none text-sm font-mono text-white"
            />
            <button
              type="submit"
              className="w-full sm:w-auto min-h-11 px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-extrabold cursor-pointer"
            >
              {t('toefl.wordDefender.interceptBtn')}
            </button>
            <span className="text-xs text-slate-400 truncate max-w-xs">{bannerNote}</span>
          </form>
        </div>
      )}
    </GameShell>
  );
};
