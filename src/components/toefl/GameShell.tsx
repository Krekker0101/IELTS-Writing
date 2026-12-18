import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Flame,
  Heart,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getIntlLocale } from '../../i18n';
import type { ToeflGameId, ToeflThemeId } from '../../types/toefl';
import { gameAudio } from '../../utils/gameAudio';

export type GameShellPhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export interface GameSummaryStats {
  score: number;
  accuracy: number;
  correctCount: number;
  totalQuestions: number;
  maxCombo: number;
  xpEarned?: number;
  coinsEarned?: number;
  subtitle?: string;
}

interface GameShellProps {
  gameId: ToeflGameId;
  title: string;
  tagline: string;
  phase: GameShellPhase;
  themeId: ToeflThemeId;
  soundMuted: boolean;
  onToggleSound: () => void;
  onExit: () => void;
  onStart: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onRestart?: () => void;
  score: number;
  combo: number;
  lives?: number;
  maxLives?: number;
  timerLabel?: string;
  progressLabel?: string;
  titleOptions?: React.ReactNode;
  summary?: GameSummaryStats | null;
  postGameExtra?: React.ReactNode;
  children: React.ReactNode;
}

const THEME_GRADIENTS: Record<ToeflThemeId, { bg: string; accent: string; badge: string }> = {
  'midnight-academy': {
    bg: 'from-[#070B16] via-[#0D1428] to-[#080E1E]',
    accent: 'text-cyan-300',
    badge: 'border-cyan-500/35 bg-cyan-500/10 text-cyan-200',
  },
  'emerald-sanctuary': {
    bg: 'from-[#071510] via-[#0B221A] to-[#06130E]',
    accent: 'text-emerald-300',
    badge: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200',
  },
  'solar-atelier': {
    bg: 'from-[#171008] via-[#24180B] to-[#140D06]',
    accent: 'text-amber-300',
    badge: 'border-amber-500/35 bg-amber-500/10 text-amber-200',
  },
  'royal-obsidian': {
    bg: 'from-[#11091C] via-[#1C1030] to-[#0B0614]',
    accent: 'text-violet-300',
    badge: 'border-violet-500/35 bg-violet-500/10 text-violet-200',
  },
};

export const GameEmblem: React.FC<{ gameId: ToeflGameId; className?: string }> = ({
  gameId,
  className = 'w-12 h-12',
}) => {
  switch (gameId) {
    case 'word-quest':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="gq1" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="28" fill="url(#gq1)" opacity="0.18" />
          <path
            d="M32 10 L40 28 L54 32 L38 40 L32 54 L26 40 L10 32 L24 28 Z"
            fill="none"
            stroke="#38BDF8"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="32" r="5" fill="#FBBF24" />
        </svg>
      );
    case 'word-rush':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path
            d="M36 8 L16 34 H30 L26 56 L48 28 H34 Z"
            fill="#F59E0B"
            stroke="#FEF08A"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'memory-match':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect x="10" y="14" width="24" height="32" rx="5" fill="#1E293B" stroke="#34D399" strokeWidth="2.8" />
          <rect x="30" y="18" width="24" height="32" rx="5" fill="#0F172A" stroke="#38BDF8" strokeWidth="2.8" />
          <circle cx="42" cy="34" r="5" fill="#34D399" />
        </svg>
      );
    case 'word-builder':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect x="10" y="20" width="13" height="16" rx="3" fill="#0EA5E9" />
          <rect x="25.5" y="14" width="13" height="16" rx="3" fill="#22C55E" />
          <rect x="41" y="24" width="13" height="16" rx="3" fill="#F59E0B" />
          <path d="M12 46 H52" stroke="#94A3B8" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    case 'boss-battle':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path
            d="M32 10 L50 18 V33 C50 44 41 51 32 55 C23 51 14 44 14 33 V18 Z"
            fill="#7F1D1D"
            fillOpacity="0.45"
            stroke="#F87171"
            strokeWidth="3"
          />
          <path d="M23 30 L32 21 L41 30 L32 42 Z" fill="#FBBF24" />
        </svg>
      );
    case 'word-detective':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <circle cx="28" cy="28" r="14" fill="none" stroke="#A78BFA" strokeWidth="3.2" />
          <line x1="38" y1="38" x2="52" y2="52" stroke="#A78BFA" strokeWidth="4.5" strokeLinecap="round" />
          <circle cx="28" cy="28" r="4" fill="#38BDF8" />
        </svg>
      );
    case 'sentence-architect':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path d="M16 48 L48 16 L52 20 L20 52 L12 54 Z" fill="#34D399" />
          <path d="M14 20 H34 M14 30 H26" stroke="#94A3B8" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    case 'word-defender':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <polygon points="32,10 48,46 32,39 16,46" fill="#22D3EE" stroke="#E0F2FE" strokeWidth="2.5" strokeLinejoin="round" />
          <circle cx="32" cy="52" r="3" fill="#F59E0B" />
        </svg>
      );
  }
};

export const GameShell: React.FC<GameShellProps> = ({
  gameId,
  title,
  tagline,
  phase,
  themeId,
  soundMuted,
  onToggleSound,
  onExit,
  onStart,
  onPause,
  onResume,
  onRestart,
  score,
  combo,
  lives,
  maxLives = 3,
  timerLabel,
  progressLabel,
  titleOptions,
  summary,
  postGameExtra,
  children,
}) => {
  const { t, i18n } = useTranslation();
  const intlLocale = getIntlLocale(i18n.language);
  const palette = THEME_GRADIENTS[themeId] ?? THEME_GRADIENTS['midnight-academy'];

  useEffect(() => {
    gameAudio.setMuted(soundMuted);
  }, [soundMuted]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (phase === 'playing' && onPause) {
          onPause();
        } else if (phase === 'paused' && onResume) {
          onResume();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, onPause, onResume]);

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col bg-gradient-to-br ${palette.bg} text-slate-100 select-none overflow-hidden`}
    >
      {/* Top Minimal HUD Bar */}
      <header className="h-16 px-4 sm:px-6 border-b border-white/10 bg-slate-950/60 backdrop-blur-md flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onExit}
            className="w-11 h-11 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition-colors shrink-0"
            aria-label={t('toefl.shell.exitAria')}
          >
            <X className="w-5 h-5" />
          </button>
          <GameEmblem gameId={gameId} className="w-9 h-9 shrink-0" />
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold tracking-tight text-white truncate">
              {title}
            </h1>
            {progressLabel && (
              <p className="text-xs text-slate-400 font-mono tabular-nums truncate">
                {progressLabel}
              </p>
            )}
          </div>
        </div>

        {/* Live Telemetry */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {typeof lives === 'number' && (
            <div className="hidden sm:flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10">
              {Array.from({ length: maxLives }).map((_, i) => (
                <Heart
                  key={i}
                  className={`w-4 h-4 ${
                    i < lives ? 'text-rose-400 fill-rose-400' : 'text-slate-700'
                  }`}
                />
              ))}
            </div>
          )}

          {timerLabel && (
            <div className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 font-mono tabular-nums text-xs sm:text-sm font-semibold text-amber-300">
              {timerLabel}
            </div>
          )}

          {combo > 1 && (
            <div className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-300 font-mono tabular-nums text-xs sm:text-sm font-bold">
              <Flame className="w-4 h-4 text-amber-400" />
              x{combo}
            </div>
          )}

          <div className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 font-mono tabular-nums text-xs sm:text-sm font-bold text-white">
            {t('toefl.shell.ptsUnit', { score: score.toLocaleString(intlLocale) })}
          </div>

          <button
            type="button"
            onClick={onToggleSound}
            className="w-11 h-11 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition-colors"
            aria-label={soundMuted ? t('toefl.shell.unmuteAria') : t('toefl.shell.muteAria')}
          >
            {soundMuted ? <VolumeX className="w-5 h-5 text-slate-400" /> : <Volume2 className="w-5 h-5 text-cyan-300" />}
          </button>

          {phase === 'playing' && onPause && (
            <button
              type="button"
              onClick={onPause}
              className="w-11 h-11 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition-colors"
              aria-label={t('toefl.shell.pauseAria')}
            >
              <Pause className="w-5 h-5" />
            </button>
          )}
        </div>
      </header>

      {/* Main Viewport Stage */}
      <main className="relative flex-1 overflow-y-auto flex items-center justify-center p-4 sm:p-6">
        {phase === 'title' ? (
          <div className="w-full max-w-xl rounded-3xl bg-slate-900/90 border border-white/15 p-6 sm:p-8 shadow-2xl text-center space-y-6">
            <div className="mx-auto w-20 h-20 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center">
              <GameEmblem gameId={gameId} className="w-14 h-14" />
            </div>
            <div className="space-y-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                {title}
              </h2>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">{tagline}</p>
            </div>

            {titleOptions && <div className="text-left">{titleOptions}</div>}

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={onExit}
                className="flex-1 min-h-12 px-5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-sm font-semibold text-slate-200 cursor-pointer transition-colors"
              >
                {t('toefl.shell.backToHub')}
              </button>
              <button
                type="button"
                onClick={onStart}
                className="flex-[2] min-h-12 px-6 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-sm font-bold text-white shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 cursor-pointer transition-all"
              >
                <Play className="w-4 h-4 fill-current" />
                {t('toefl.shell.launchGame')}
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-5xl mx-auto flex flex-col items-center justify-center">
            {children}
          </div>
        )}

        {/* Pause Modal */}
        {phase === 'paused' && (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-white/15 p-6 text-center space-y-5 shadow-2xl">
              <h3 className="text-xl font-bold text-white">{t('toefl.shell.gamePaused')}</h3>
              <p className="text-sm text-slate-400">{t('toefl.shell.pauseDesc')}</p>
              <div className="space-y-2.5">
                {onResume && (
                  <button
                    type="button"
                    onClick={onResume}
                    className="w-full min-h-12 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm cursor-pointer transition-colors"
                  >
                    {t('toefl.shell.resumeGame')}
                  </button>
                )}
                {onRestart && (
                  <button
                    type="button"
                    onClick={onRestart}
                    className="w-full min-h-12 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm cursor-pointer transition-colors"
                  >
                    {t('toefl.shell.restartRun')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onExit}
                  className="w-full min-h-12 rounded-xl border border-white/15 text-slate-300 hover:bg-white/5 font-semibold text-sm cursor-pointer transition-colors"
                >
                  {t('toefl.shell.exitToHub')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Victory / Game Over Modal */}
        {(phase === 'victory' || phase === 'gameover') && summary && (
          <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
            <div className="w-full max-w-lg rounded-3xl bg-slate-900 border border-white/15 p-6 sm:p-8 space-y-6 shadow-2xl my-auto">
              <div className="text-center space-y-2">
                <div
                  className={`mx-auto w-16 h-16 rounded-2xl flex items-center justify-center border ${
                    phase === 'victory'
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                      : 'bg-rose-500/15 border-rose-400/40 text-rose-300'
                  }`}
                >
                  <Trophy className="w-8 h-8" />
                </div>
                <h3 className="text-2xl font-extrabold text-white">
                  {phase === 'victory' ? t('toefl.shell.sessionComplete') : t('toefl.shell.runEnded')}
                </h3>
                {summary.subtitle && <p className="text-sm text-slate-300">{summary.subtitle}</p>}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl bg-white/5 border border-white/10 p-3 text-center">
                  <span className="block text-[11px] uppercase tracking-wider text-slate-400">
                    {t('toefl.shell.accuracy')}
                  </span>
                  <span className="text-xl font-extrabold font-mono tabular-nums text-emerald-300">
                    {summary.accuracy}%
                  </span>
                </div>
                <div className="rounded-2xl bg-white/5 border border-white/10 p-3 text-center">
                  <span className="block text-[11px] uppercase tracking-wider text-slate-400">
                    {t('toefl.shell.score')}
                  </span>
                  <span className="text-xl font-extrabold font-mono tabular-nums text-white">
                    {summary.score}
                  </span>
                </div>
                <div className="rounded-2xl bg-white/5 border border-white/10 p-3 text-center">
                  <span className="block text-[11px] uppercase tracking-wider text-slate-400">
                    {t('toefl.shell.maxCombo')}
                  </span>
                  <span className="text-xl font-extrabold font-mono tabular-nums text-amber-300">
                    x{summary.maxCombo}
                  </span>
                </div>
                <div className="rounded-2xl bg-white/5 border border-white/10 p-3 text-center">
                  <span className="block text-[11px] uppercase tracking-wider text-slate-400">
                    {t('toefl.shell.rewards')}
                  </span>
                  <span className="text-sm font-bold font-mono tabular-nums text-cyan-300 block mt-1">
                    {t('toefl.shell.rewardsValue', {
                      xp: summary.xpEarned ?? 0,
                      coins: summary.coinsEarned ?? 0,
                    })}
                  </span>
                </div>
              </div>

              {postGameExtra}

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={onExit}
                  className="flex-1 min-h-12 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-sm font-semibold text-slate-200 cursor-pointer transition-colors"
                >
                  {t('toefl.shell.backToHub')}
                </button>
                {onRestart && (
                  <button
                    type="button"
                    onClick={onRestart}
                    className="flex-[1.5] min-h-12 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-sm font-bold text-white flex items-center justify-center gap-2 cursor-pointer transition-all"
                  >
                    <RotateCcw className="w-4 h-4" />
                    {t('toefl.shell.playAgain')}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
