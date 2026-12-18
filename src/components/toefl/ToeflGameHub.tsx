import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Coins,
  Compass,
  Flame,
  Gamepad2,
  Loader2,
  Lock,
  Palette,
  Play,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getIntlLocale } from '../../i18n';
import type {
  AcademicWordSetId,
  ToeflAnalyticsSummary,
  ToeflGameId,
  ToeflPlayerProgress,
  ToeflThemeId,
} from '../../types/toefl';
import { gameAudio } from '../../utils/gameAudio';
import { GameEmblem } from './GameShell';
import { ToeflAnalyticsView } from './ToeflAnalyticsView';
import { ToeflDictionaryExplorer } from './ToeflDictionaryExplorer';
import {
  fetchToeflBootstrap,
  type ToeflBootstrapWithThemes,
  updateToeflPreferences,
} from './toeflApi';
import { BossBattleGame } from './games/BossBattleGame';
import { MemoryMatchGame } from './games/MemoryMatchGame';
import { SentenceArchitectGame } from './games/SentenceArchitectGame';
import { WordBuilderGame } from './games/WordBuilderGame';
import { WordDefenderGame } from './games/WordDefenderGame';
import { WordDetectiveGame } from './games/WordDetectiveGame';
import { WordQuestGame } from './games/WordQuestGame';
import { WordRushGame } from './games/WordRushGame';

interface ToeflGameHubProps {
  onPlayingStateChange?: (isPlaying: boolean) => void;
}

type HubTab = 'arena' | 'dictionary' | 'analytics' | 'rewards';

const GAME_CARDS: Array<{
  id: ToeflGameId;
  accent: string;
}> = [
  {
    id: 'word-quest',
    accent: 'from-cyan-500/20 to-blue-600/15 border-cyan-400/30',
  },
  {
    id: 'word-rush',
    accent: 'from-amber-500/20 to-orange-600/15 border-amber-400/30',
  },
  {
    id: 'memory-match',
    accent: 'from-emerald-500/20 to-teal-600/15 border-emerald-400/30',
  },
  {
    id: 'word-builder',
    accent: 'from-sky-500/20 to-indigo-600/15 border-sky-400/30',
  },
  {
    id: 'boss-battle',
    accent: 'from-rose-500/20 to-red-600/15 border-rose-400/30',
  },
  {
    id: 'word-detective',
    accent: 'from-violet-500/20 to-purple-600/15 border-violet-400/30',
  },
  {
    id: 'sentence-architect',
    accent: 'from-teal-500/20 to-emerald-600/15 border-teal-400/30',
  },
  {
    id: 'word-defender',
    accent: 'from-cyan-500/25 to-violet-600/15 border-cyan-400/40',
  },
];

const HUB_THEMES: Record<ToeflThemeId, string> = {
  'midnight-academy': 'from-[#070B16] via-[#0B1224] to-[#080E1D]',
  'emerald-sanctuary': 'from-[#06140F] via-[#0A2018] to-[#06120D]',
  'solar-atelier': 'from-[#160F07] via-[#21160A] to-[#120C05]',
  'royal-obsidian': 'from-[#0F081A] via-[#190E2B] to-[#0A0512]',
};

export const ToeflGameHub: React.FC<ToeflGameHubProps> = ({ onPlayingStateChange }) => {
  const { t, i18n } = useTranslation();
  const intlLocale = getIntlLocale(i18n.language);
  const [bootstrap, setBootstrap] = useState<ToeflBootstrapWithThemes | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<HubTab>('arena');
  const [selectedWordSet, setSelectedWordSet] = useState<AcademicWordSetId | 'all'>('all');
  const [activeGame, setActiveGame] = useState<ToeflGameId | null>(null);
  const [themeNotice, setThemeNotice] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    void fetchToeflBootstrap()
      .then((data) => {
        if (!mounted) return;
        setBootstrap(data);
        gameAudio.setMuted(data.player.soundMuted);
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : t('toefl.hub.loadErrorFallback'));
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [t]);

  useEffect(() => {
    onPlayingStateChange?.(activeGame !== null);
    return () => {
      onPlayingStateChange?.(false);
    };
  }, [activeGame, onPlayingStateChange]);

  const handleProgressUpdated = (
    nextPlayer: ToeflPlayerProgress,
    nextAnalytics: ToeflAnalyticsSummary
  ) => {
    setBootstrap((prev) =>
      prev ? { ...prev, player: nextPlayer, analytics: nextAnalytics } : prev
    );
  };

  const handleToggleSound = async () => {
    if (!bootstrap) return;
    const nextMuted = !bootstrap.player.soundMuted;
    gameAudio.setMuted(nextMuted);
    setBootstrap((prev) =>
      prev ? { ...prev, player: { ...prev.player, soundMuted: nextMuted } } : prev
    );
    try {
      const res = await updateToeflPreferences({ soundMuted: nextMuted });
      setBootstrap((prev) => (prev ? { ...prev, player: res.player } : prev));
    } catch {
      // keep optimistic UI
    }
  };

  const handleSelectOrBuyTheme = async (themeId: ToeflThemeId) => {
    if (!bootstrap) return;
    setThemeNotice(null);
    const unlocked = bootstrap.player.unlockedThemes.includes(themeId);
    try {
      const res = await updateToeflPreferences(
        unlocked ? { activeTheme: themeId } : { purchaseTheme: themeId }
      );
      setBootstrap((prev) => (prev ? { ...prev, player: res.player } : prev));
      setThemeNotice(unlocked ? t('toefl.hub.themeActivated') : t('toefl.hub.themeUnlocked'));
    } catch (err) {
      setThemeNotice(err instanceof Error ? err.message : t('toefl.hub.themeUpdateError'));
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] rounded-3xl bg-slate-950 text-white flex flex-col items-center justify-center gap-3 p-8">
        <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
        <p className="text-sm text-slate-300">
          {t('toefl.hub.loadingWords', { count: (1800).toLocaleString(intlLocale) })}
        </p>
      </div>
    );
  }

  if (error || !bootstrap) {
    return (
      <div className="rounded-3xl bg-rose-950/80 border border-rose-500/30 p-8 text-center text-rose-100 space-y-3">
        <p className="font-bold">{t('toefl.hub.initErrorTitle')}</p>
        <p className="text-sm opacity-80">{error}</p>
      </div>
    );
  }

  const { player, analytics, regions, wordSetsCatalog = [], achievementsCatalog, themesCatalog } = bootstrap;

  // Render active full-viewport game shell when a game is launched
  if (activeGame) {
    const sharedProps = {
      player,
      regions,
      wordSet: selectedWordSet === 'all' ? undefined : selectedWordSet,
      soundMuted: player.soundMuted,
      onToggleSound: () => void handleToggleSound(),
      onExit: () => {
        setActiveGame(null);
        void fetchToeflBootstrap().then((fresh) => setBootstrap(fresh));
      },
      onProgressUpdated: handleProgressUpdated,
    };

    switch (activeGame) {
      case 'word-quest':
        return <WordQuestGame {...sharedProps} />;
      case 'word-rush':
        return <WordRushGame {...sharedProps} />;
      case 'memory-match':
        return <MemoryMatchGame {...sharedProps} />;
      case 'word-builder':
        return <WordBuilderGame {...sharedProps} />;
      case 'boss-battle':
        return <BossBattleGame {...sharedProps} />;
      case 'word-detective':
        return <WordDetectiveGame {...sharedProps} />;
      case 'sentence-architect':
        return <SentenceArchitectGame {...sharedProps} />;
      case 'word-defender':
        return <WordDefenderGame {...sharedProps} />;
    }
  }

  const unlockedRegionsCount = Object.values(player.regionProgress).filter((r) => r.unlocked).length;
  const hubGradient = HUB_THEMES[player.activeTheme] ?? HUB_THEMES['midnight-academy'];
  const getWordSetLabel = (wsId: AcademicWordSetId, fallbackTitle: string, fallbackRu: string) =>
    t(`toefl.wordSetTitles.${wsId}`, {
      defaultValue: i18n.language === 'en' ? fallbackTitle : fallbackRu,
    });

  const activeWordSetObj = wordSetsCatalog.find((ws) => ws.id === selectedWordSet);

  return (
    <div
      className={`rounded-3xl bg-gradient-to-br ${hubGradient} text-slate-100 border border-white/10 shadow-2xl p-5 sm:p-8 space-y-8`}
    >
      {/* Hero HUD Header */}
      <section className="rounded-3xl bg-slate-900/75 border border-white/10 p-5 sm:p-7 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-cyan-300">
              <Gamepad2 className="w-4 h-4" />
              {t('toefl.hub.heroBadge', { count: bootstrap.totalWords.toLocaleString(intlLocale) })}
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
              {t('toefl.hub.heroTitle')}
            </h1>
            <p className="text-sm text-slate-300 max-w-2xl">
              {t('toefl.hub.heroDesc')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="px-4 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-center">
              <span className="text-[11px] font-mono uppercase text-slate-400 block">
                {t('toefl.hub.levelLabel')}
              </span>
              <span className="text-xl font-extrabold font-mono tabular-nums text-cyan-300">
                {t('toefl.hub.levelValue', { level: player.level })}
              </span>
            </div>
            <div className="px-4 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-center">
              <span className="text-[11px] font-mono uppercase text-slate-400 block">
                {t('toefl.hub.totalXpLabel')}
              </span>
              <span className="text-xl font-extrabold font-mono tabular-nums text-white">
                {player.xp.toLocaleString(intlLocale)}
              </span>
            </div>
            <div className="px-4 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-400/25 text-center">
              <span className="text-[11px] font-mono uppercase text-amber-300 inline-flex items-center gap-1">
                <Coins className="w-3.5 h-3.5" />
                {t('toefl.hub.coinsLabel')}
              </span>
              <span className="text-xl font-extrabold font-mono tabular-nums text-amber-200 block">
                {player.coins.toLocaleString(intlLocale)}
              </span>
            </div>
            <div className="px-4 py-2.5 rounded-2xl bg-rose-500/10 border border-rose-400/25 text-center">
              <span className="text-[11px] font-mono uppercase text-rose-300 inline-flex items-center gap-1">
                <Flame className="w-3.5 h-3.5" />
                {t('toefl.hub.streakLabel')}
              </span>
              <span className="text-xl font-extrabold font-mono tabular-nums text-rose-200 block">
                {t('toefl.hub.streakDays', { count: player.streakDays })}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleToggleSound()}
              className="w-12 h-12 rounded-2xl bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-cyan-300 cursor-pointer"
              aria-label={player.soundMuted ? t('toefl.hub.unmuteAria') : t('toefl.hub.muteAria')}
            >
              {player.soundMuted ? <VolumeX className="w-5 h-5 text-slate-400" /> : <Volume2 className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Live Mastery Telemetry Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-white/10">
          <div className="rounded-2xl bg-slate-950/60 border border-white/5 p-3">
            <span className="text-[11px] text-slate-400 block">{t('toefl.hub.telemetryEncountered')}</span>
            <span className="text-lg font-extrabold font-mono tabular-nums text-white">
              {analytics.encounteredCount} / {analytics.totalWords}
            </span>
          </div>
          <div className="rounded-2xl bg-slate-950/60 border border-white/5 p-3">
            <span className="text-[11px] text-slate-400 block">{t('toefl.hub.telemetryMastered')}</span>
            <span className="text-lg font-extrabold font-mono tabular-nums text-emerald-300">
              {analytics.masteredCount}
            </span>
          </div>
          <div className="rounded-2xl bg-slate-950/60 border border-white/5 p-3">
            <span className="text-[11px] text-slate-400 block">{t('toefl.hub.telemetryNeedsRevision')}</span>
            <span className="text-lg font-extrabold font-mono tabular-nums text-rose-300">
              {analytics.needsRevisionCount}
            </span>
          </div>
          <div className="rounded-2xl bg-slate-950/60 border border-white/5 p-3">
            <span className="text-[11px] text-slate-400 block">{t('toefl.hub.telemetryRegionsOpen')}</span>
            <span className="text-lg font-extrabold font-mono tabular-nums text-cyan-300">
              {unlockedRegionsCount} / 18
            </span>
          </div>
          <div className="rounded-2xl bg-slate-950/60 border border-white/5 p-3 col-span-2 sm:col-span-1">
            <span className="text-[11px] text-slate-400 block">{t('toefl.hub.telemetryOverallMastery')}</span>
            <span className="text-lg font-extrabold font-mono tabular-nums text-amber-300">
              {analytics.overallMasteryPercent}%
            </span>
          </div>
        </div>
      </section>

      {/* Hub Navigation Tabs */}
      <nav className="flex flex-wrap gap-2">
        {(
          [
            ['arena', t('toefl.hub.tabArena'), Gamepad2],
            ['dictionary', t('toefl.hub.tabDictionary'), BookOpen],
            ['analytics', t('toefl.hub.tabAnalytics'), BarChart3],
            ['rewards', t('toefl.hub.tabRewards'), Trophy],
          ] as Array<[HubTab, string, React.ComponentType<{ className?: string }>]>
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`min-h-11 px-4 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer ${
              tab === id
                ? 'bg-cyan-500 text-slate-950 border-cyan-300 shadow-lg shadow-cyan-500/20'
                : 'bg-white/5 hover:bg-white/10 text-slate-200 border-white/10'
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </nav>

      {/* Tab Content */}
      {tab === 'arena' && (
        <div className="space-y-8">
          {/* Curated IELTS/Academic Word Sets Selector */}
          {wordSetsCatalog.length > 0 && (
            <section className="rounded-3xl bg-slate-900/80 border border-white/10 p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-white">{t('toefl.wordSetsTitle')}</h2>
                  <p className="text-xs text-slate-400">
                    {t('toefl.wordSetsSubtitle')}
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-cyan-300">
                  {selectedWordSet === 'all'
                    ? t('toefl.hub.allWordsSummary', { count: bootstrap.totalWords.toLocaleString(intlLocale) })
                    : t('toefl.hub.wordSetSummary', {
                        title: activeWordSetObj
                          ? getWordSetLabel(activeWordSetObj.id, activeWordSetObj.title, activeWordSetObj.titleRu)
                          : selectedWordSet,
                        count: activeWordSetObj?.wordCount ?? 0,
                      })}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedWordSet('all')}
                  className={`min-h-10 px-3.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    selectedWordSet === 'all'
                      ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                      : 'bg-white/5 hover:bg-white/10 text-slate-200 border-white/10'
                  }`}
                >
                  {t('toefl.allWordsBtn', { count: bootstrap.totalWords })}
                </button>
                {wordSetsCatalog.map((ws) => (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={() => setSelectedWordSet(ws.id)}
                    title={ws.description}
                    className={`min-h-10 px-3.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      selectedWordSet === ws.id
                        ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                        : ws.id === 'mistakes' && ws.wordCount > 0
                        ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border-rose-400/35'
                        : 'bg-white/5 hover:bg-white/10 text-slate-200 border-white/10'
                    }`}
                  >
                    {getWordSetLabel(ws.id, ws.title, ws.titleRu)} ·{' '}
                    <span className="font-mono tabular-nums opacity-85">{ws.wordCount}</span>
                  </button>
                ))}
              </div>
              {typeof bootstrap.userMistakeWordsCount === 'number' && bootstrap.userMistakeWordsCount > 0 && (
                <p className="text-xs text-rose-200 bg-rose-500/10 border border-rose-400/25 rounded-xl px-3.5 py-2">
                  {t('toefl.mistakesAddedBanner')}{' '}
                  <strong className="font-mono">{bootstrap.userMistakeWordsCount}</strong>.{' '}
                  {t('toefl.mistakesBannerHint')}
                </p>
              )}
            </section>
          )}

          {/* 8 Playable Games Launcher Grid */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-cyan-300" />
                {t('toefl.hub.chooseGameTitle')}
              </h2>
              <span className="text-xs font-mono text-slate-400">
                {t('toefl.hub.chooseGameSub')}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {GAME_CARDS.map((g) => {
                const record = player.highScores[g.id];
                const gameTitle = t(`toefl.gameCards.${g.id}.title`);
                const gameFocus = t(`toefl.gameCards.${g.id}.focus`);
                const gameSubtitle = t(`toefl.gameCards.${g.id}.subtitle`);
                return (
                  <div
                    key={g.id}
                    className={`rounded-3xl bg-gradient-to-br ${g.accent} border p-5 flex flex-col justify-between gap-4 hover:scale-[1.01] transition-transform`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="w-12 h-12 rounded-2xl bg-slate-950/60 border border-white/10 flex items-center justify-center shrink-0">
                          <GameEmblem gameId={g.id} className="w-9 h-9" />
                        </div>
                        <span className="text-[11px] font-mono text-slate-300 bg-slate-950/50 px-2.5 py-1 rounded-lg border border-white/10">
                          {record
                            ? t('toefl.hub.bestScore', { score: record.bestScore })
                            : t('toefl.hub.unplayed')}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-lg font-extrabold text-white">{gameTitle}</h3>
                        <p className="text-xs text-cyan-200 font-medium mt-0.5">{gameFocus}</p>
                        <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{gameSubtitle}</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveGame(g.id)}
                      className="w-full min-h-11 rounded-xl bg-white text-slate-950 hover:bg-cyan-300 text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      {t('toefl.hub.playGameBtn', { title: gameTitle })}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Daily Missions & Weekly Challenges */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-3xl bg-slate-900/80 border border-white/10 p-5 space-y-3">
              <h3 className="text-sm font-bold uppercase tracking-wider font-mono text-cyan-300">
                {t('toefl.hub.dailyMissions')}
              </h3>
              <div className="space-y-2.5">
                {player.dailyMissions.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-white inline-flex items-center gap-1.5">
                        {m.completed && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                        {m.title}
                      </span>
                      <span className="font-mono text-amber-300">
                        +{m.xpReward} XP · +{m.coinReward}{t('toefl.hub.coinsShort')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">{m.description}</p>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={`h-full ${m.completed ? 'bg-emerald-400' : 'bg-cyan-400'}`}
                          style={{
                            width: `${Math.min(100, Math.round((m.progress / m.targetValue) * 100))}%`,
                          }}
                        />
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-slate-300">
                        {m.progress}/{m.targetValue}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-3xl bg-slate-900/80 border border-white/10 p-5 space-y-3">
              <h3 className="text-sm font-bold uppercase tracking-wider font-mono text-amber-300">
                {t('toefl.hub.weeklyChallenges')}
              </h3>
              <div className="space-y-2.5">
                {player.weeklyMissions.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-white inline-flex items-center gap-1.5">
                        {m.completed && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                        {m.title}
                      </span>
                      <span className="font-mono text-amber-300">
                        +{m.xpReward} XP · +{m.coinReward}{t('toefl.hub.coinsShort')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">{m.description}</p>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={`h-full ${m.completed ? 'bg-emerald-400' : 'bg-amber-400'}`}
                          style={{
                            width: `${Math.min(100, Math.round((m.progress / m.targetValue) * 100))}%`,
                          }}
                        />
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-slate-300">
                        {m.progress}/{m.targetValue}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 18 Regions Quick Status */}
          <section className="rounded-3xl bg-slate-900/80 border border-white/10 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold uppercase tracking-wider font-mono text-white inline-flex items-center gap-2">
                <Compass className="w-4 h-4 text-cyan-300" />
                {t('toefl.hub.curriculumRegionsTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setActiveGame('word-quest')}
                className="text-xs font-bold text-cyan-300 hover:underline cursor-pointer"
              >
                {t('toefl.hub.openWorldMap')}
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
              {regions.map((r) => {
                const rp = player.regionProgress[r.regionIndex];
                const unlocked = rp?.unlocked ?? r.regionIndex === 1;
                return (
                  <div
                    key={r.regionIndex}
                    className={`rounded-2xl border p-3 text-xs space-y-1 ${
                      unlocked
                        ? 'bg-slate-950/75 border-cyan-500/30 text-white'
                        : 'bg-slate-950/40 border-white/5 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono font-bold">
                      <span>{t('toefl.hub.regionTitle', { index: r.regionIndex })}</span>
                      {!unlocked && <Lock className="w-3.5 h-3.5" />}
                    </div>
                    <p className="truncate text-[11px] opacity-85">{r.topic}</p>
                    <span className="text-[10px] font-mono text-amber-300 block">
                      {t('toefl.hub.stagesProgress', { done: rp?.levelsCompleted ?? 0 })}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {tab === 'dictionary' && (
        <ToeflDictionaryExplorer
          regions={regions}
          wordSetsCatalog={wordSetsCatalog}
          initialWordSet={selectedWordSet}
        />
      )}

      {tab === 'analytics' && <ToeflAnalyticsView analytics={analytics} />}

      {tab === 'rewards' && (
        <div className="space-y-8">
          {/* Cosmetic Theme Shop */}
          <section className="rounded-3xl bg-slate-900/85 border border-white/10 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white inline-flex items-center gap-2">
                <Palette className="w-5 h-5 text-cyan-300" />
                {t('toefl.hub.themesShopTitle')}
              </h2>
              <span className="text-sm font-mono font-bold text-amber-300">
                {t('toefl.hub.balanceCoins', { coins: player.coins.toLocaleString(intlLocale) })}
              </span>
            </div>
            {themeNotice && (
              <p className="text-xs text-cyan-300 bg-cyan-500/10 border border-cyan-400/25 px-3 py-2 rounded-xl">
                {themeNotice}
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {themesCatalog.map((th) => {
                const isUnlocked = player.unlockedThemes.includes(th.id);
                const isActive = player.activeTheme === th.id;
                return (
                  <div
                    key={th.id}
                    className={`rounded-2xl border p-4 space-y-3 ${
                      isActive
                        ? 'bg-cyan-500/15 border-cyan-400'
                        : 'bg-slate-950/70 border-white/10'
                    }`}
                  >
                    <div>
                      <h4 className="text-sm font-bold text-white">{th.name}</h4>
                      <p className="text-xs text-slate-400 mt-1">{th.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSelectOrBuyTheme(th.id)}
                      className={`w-full min-h-10 rounded-xl text-xs font-bold cursor-pointer ${
                        isActive
                          ? 'bg-emerald-400 text-slate-950'
                          : isUnlocked
                          ? 'bg-white/10 hover:bg-white/20 text-white'
                          : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                      }`}
                    >
                      {isActive
                        ? t('toefl.hub.equipped')
                        : isUnlocked
                        ? t('toefl.hub.equipTheme')
                        : t('toefl.hub.unlockThemeCoins', { cost: th.costCoins })}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Achievements Gallery */}
          <section className="rounded-3xl bg-slate-900/85 border border-white/10 p-6 space-y-4">
            <h2 className="text-base font-bold text-white inline-flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-300" />
              {t('toefl.hub.achievementsTitle', {
                unlocked: Object.keys(player.unlockedAchievements).length,
                total: achievementsCatalog.length,
              })}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {achievementsCatalog.map((ach) => {
                const unlockedAt = player.unlockedAchievements[ach.id];
                return (
                  <div
                    key={ach.id}
                    className={`rounded-2xl border p-4 space-y-2 ${
                      unlockedAt
                        ? 'bg-emerald-500/10 border-emerald-400/40'
                        : 'bg-slate-950/60 border-white/10 opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-white">{ach.title}</span>
                      {unlockedAt ? (
                        <Trophy className="w-4 h-4 text-amber-300 shrink-0" />
                      ) : (
                        <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-300">{ach.description}</p>
                    {unlockedAt && (
                      <span className="text-[11px] font-mono text-emerald-300 block">
                        {t('toefl.hub.unlockedDate', { date: unlockedAt.slice(0, 10) })}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
