import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Flame,
  Pencil,
  Trophy,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { IeltsFormat, LeaderboardEntry, UserProfile } from '../types/ielts';
import { getLevelProgress } from '../utils/levelSystem';
import { authorizedFetch } from '../utils/apiFetch';

interface RankedEntry extends LeaderboardEntry {
  rank: number;
}

interface GlobalLeaderboardProps {
  userProfile: UserProfile;
  initialEntries?: LeaderboardEntry[];
  onUpdateProfile: (patch: Partial<UserProfile>) => Promise<void>;
}

type FormatFilter = 'all' | IeltsFormat;
type ScopeFilter = 'top' | 'around';

export const GlobalLeaderboard: React.FC<GlobalLeaderboardProps> = ({
  userProfile,
  initialEntries = [],
  onUpdateProfile,
}) => {
  const { t } = useTranslation();

  const [serverPeers, setServerPeers] = useState<LeaderboardEntry[]>(() =>
    initialEntries.filter((e) => !e.isCurrentUser && e.id !== 'current-user')
  );
  const [isLoading, setIsLoading] = useState(initialEntries.length === 0);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [scope, setScope] = useState<ScopeFilter>('top');

  const [isEditingUsername, setIsEditingUsername] = useState(false);
  const [usernameDraft, setUsernameDraft] = useState(
    userProfile.leaderboardUsername ?? ''
  );
  const [showUsernameDraft, setShowUsernameDraft] = useState(
    Boolean(userProfile.showUsernameOnLeaderboard)
  );
  const [isSavingUsername, setIsSavingUsername] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      streak: String(userProfile.streakDays || 0),
      xp: String(userProfile.xp || 0),
    });

    authorizedFetch(`/api/leaderboard?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(t('leaderboard.loadError'));
        return (await res.json()) as {
          entries: RankedEntry[];
          currentUserRank: number;
          totalParticipants: number;
        };
      })
      .then((data) => {
        if (!active) return;
        const peers = data.entries
          .filter((e) => !e.isCurrentUser && e.id !== 'current-user')
          .map(({ rank: _rank, ...rest }) => rest);
        setServerPeers(peers);
        setFetchError(null);
      })
      .catch((err) => {
        if (!active) return;
        setFetchError(err instanceof Error ? err.message : t('leaderboard.loadError'));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    userProfile.streakDays,
    userProfile.xp,
    userProfile.leaderboardUsername,
    userProfile.showUsernameOnLeaderboard,
    userProfile.format,
    userProfile.targetBand,
    t,
  ]);

  const rankedAll = useMemo<RankedEntry[]>(() => {
    const showUsername = Boolean(userProfile.showUsernameOnLeaderboard);
    const trimmedName = (userProfile.leaderboardUsername ?? '').trim();
    const currentUserEntry: LeaderboardEntry = {
      id: 'current-user',
      username: showUsername
        ? trimmedName || userProfile.name?.trim() || undefined
        : undefined,
      showUsername,
      streakDays: userProfile.streakDays || 0,
      xp: userProfile.xp || 0,
      targetBand: userProfile.targetBand || 7.5,
      format: userProfile.format || 'academic',
      lastActiveDate:
        userProfile.lastActiveDate || new Date().toISOString().slice(0, 10),
      isCurrentUser: true,
    };

    const filteredPeers =
      formatFilter === 'all'
        ? serverPeers
        : serverPeers.filter((e) => e.format === formatFilter);

    const includeCurrent =
      formatFilter === 'all' || currentUserEntry.format === formatFilter;

    const combined = includeCurrent
      ? [...filteredPeers, currentUserEntry]
      : filteredPeers;

    combined.sort((a, b) => {
      if (b.streakDays !== a.streakDays) return b.streakDays - a.streakDays;
      if (b.xp !== a.xp) return b.xp - a.xp;
      return b.targetBand - a.targetBand;
    });

    return combined.map((entry, idx) => ({
      ...entry,
      rank: idx + 1,
    }));
  }, [
    serverPeers,
    formatFilter,
    userProfile.showUsernameOnLeaderboard,
    userProfile.leaderboardUsername,
    userProfile.name,
    userProfile.streakDays,
    userProfile.xp,
    userProfile.targetBand,
    userProfile.format,
    userProfile.lastActiveDate,
  ]);

  const currentUserRow = rankedAll.find((e) => e.isCurrentUser) ?? null;

  const visibleEntries = useMemo(() => {
    if (rankedAll.length === 0) return [];
    if (scope === 'around' && currentUserRow) {
      const idx = rankedAll.findIndex((e) => e.isCurrentUser);
      const start = Math.max(0, idx - 3);
      const end = Math.min(rankedAll.length, idx + 4);
      return rankedAll.slice(start, end);
    }
    return rankedAll.slice(0, 10);
  }, [rankedAll, scope, currentUserRow]);

  const showPinnedUserRow =
    scope === 'top' &&
    currentUserRow !== null &&
    !visibleEntries.some((e) => e.isCurrentUser);

  const nextRankEntry = useMemo(() => {
    if (!currentUserRow || currentUserRow.rank <= 1) return null;
    return rankedAll.find((e) => e.rank === currentUserRow.rank - 1) ?? null;
  }, [rankedAll, currentUserRow]);

  const openEditor = () => {
    setUsernameDraft(userProfile.leaderboardUsername ?? '');
    setShowUsernameDraft(
      userProfile.leaderboardUsername
        ? Boolean(userProfile.showUsernameOnLeaderboard)
        : true
    );
    setIsEditingUsername(true);
    setSaveFeedback(null);
  };

  const handleSaveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingUsername(true);
    const cleaned = usernameDraft.trim().replace(/\s+/g, ' ').slice(0, 24);
    try {
      await onUpdateProfile({
        leaderboardUsername: cleaned,
        showUsernameOnLeaderboard: cleaned.length > 0 ? showUsernameDraft : false,
      });
      setIsEditingUsername(false);
      setSaveFeedback(
        cleaned.length > 0 && showUsernameDraft
          ? t('leaderboard.usernameUpdated', { name: cleaned })
          : t('leaderboard.participatingAnon')
      );
      window.setTimeout(() => setSaveFeedback(null), 3000);
    } finally {
      setIsSavingUsername(false);
    }
  };

  const handleToggleVisibility = async () => {
    const nextShow = !userProfile.showUsernameOnLeaderboard;
    if (nextShow && !(userProfile.leaderboardUsername ?? '').trim()) {
      openEditor();
      return;
    }
    setIsSavingUsername(true);
    try {
      await onUpdateProfile({ showUsernameOnLeaderboard: nextShow });
      setSaveFeedback(
        nextShow ? t('leaderboard.usernameNowVisible') : t('leaderboard.usernameHidden')
      );
      window.setTimeout(() => setSaveFeedback(null), 2500);
    } finally {
      setIsSavingUsername(false);
    }
  };

  const activePublicUsername = userProfile.showUsernameOnLeaderboard
    ? (userProfile.leaderboardUsername ?? '').trim() || userProfile.name?.trim()
    : '';

  const streakGap =
    nextRankEntry && currentUserRow
      ? Math.max(1, nextRankEntry.streakDays - currentUserRow.streakDays)
      : 0;

  return (
    <section
      aria-label={t('leaderboard.sectionAria')}
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden liquid-glass-interactive"
    >
      <div className="px-4 sm:px-6 py-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-600 flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900">
              {t('leaderboard.sectionTitle')}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{t('leaderboard.rankingSub')}</span>
              {currentUserRow && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-800">
                    {t('leaderboard.rankOfTotal', {
                      rank: currentUserRow.rank,
                      total: rankedAll.length,
                    })}
                  </span>
                </>
              )}
              {nextRankEntry && currentUserRow ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {t('leaderboard.gapToNextPre', { rank: nextRankEntry.rank })}{' '}
                    <span className="font-mono tabular-nums font-semibold text-[var(--color-action-text)]">
                      {t('common.daysShort', { count: streakGap })}
                    </span>
                  </span>
                </>
              ) : currentUserRow?.rank === 1 ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-emerald-700">
                    {t('leaderboard.leaderBadge')}
                  </span>
                </>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div
            role="group"
            aria-label={t('leaderboard.formatFilterAria')}
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
          >
            {(
              [
                { id: 'all', label: t('leaderboard.allFilter') },
                { id: 'academic', label: 'Academic' },
                { id: 'general', label: 'General' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFormatFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  formatFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label={t('leaderboard.scopeAria')}
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
          >
            <button
              type="button"
              onClick={() => setScope('top')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                scope === 'top'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('leaderboard.top10')}
            </button>
            <button
              type="button"
              onClick={() => setScope('around')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                scope === 'around'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('leaderboard.aroundMe')}
            </button>
          </div>
        </div>
      </div>

      <div className="px-4 sm:px-6 py-3.5 bg-slate-50/70 border-b border-slate-100">
        {!isEditingUsername ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
              {activePublicUsername ? (
                <>
                  <span>{t('leaderboard.displayedAs')}</span>
                  <span className="font-semibold text-slate-900">
                    {activePublicUsername}
                  </span>
                </>
              ) : (
                <span>
                  {t('leaderboard.displayedAnonPrefix')}{' '}
                  <span className="font-semibold text-slate-900">
                    {t('leaderboard.anonParticipant')}
                  </span>
                  {t('leaderboard.displayedAnonSuffix')}
                </span>
              )}
              {saveFeedback && (
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <Check className="w-3.5 h-3.5" />
                  {saveFeedback}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={openEditor}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                {userProfile.leaderboardUsername
                  ? t('leaderboard.editUsername')
                  : t('leaderboard.setUsername')}
              </button>
              <button
                type="button"
                disabled={isSavingUsername}
                onClick={handleToggleVisibility}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {userProfile.showUsernameOnLeaderboard ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                    {t('leaderboard.hideName')}
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5 text-slate-500" />
                    {t('leaderboard.showName')}
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSaveUsername}
            className="flex flex-col md:flex-row md:items-center justify-between gap-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
              <label htmlFor="leaderboard-username-input" className="sr-only">
                {t('leaderboard.usernameInputAria')}
              </label>
              <input
                id="leaderboard-username-input"
                type="text"
                maxLength={24}
                value={usernameDraft}
                onChange={(e) => setUsernameDraft(e.target.value)}
                placeholder={t('leaderboard.usernamePlaceholder')}
                className="w-full sm:max-w-[260px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF4B3A]/30 focus:border-[#FF4B3A]"
              />
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showUsernameDraft}
                  onChange={(e) => setShowUsernameDraft(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-[#FF4B3A] focus:ring-[#FF4B3A]"
                />
                <span>{t('leaderboard.showMyUsernameCheckbox')}</span>
              </label>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                disabled={isSavingUsername}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[var(--color-action)] rounded-lg hover:bg-[var(--color-action-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Check className="w-3.5 h-3.5" />
                {t('common.save')}
              </button>
              <button
                type="button"
                onClick={() => setIsEditingUsername(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                {t('common.cancel')}
              </button>
            </div>
          </form>
        )}
      </div>

      {isLoading ? (
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="px-6 py-3 flex items-center justify-between animate-pulse"
            >
              <div className="flex items-center gap-4">
                <div className="w-6 h-4 bg-slate-100 rounded" />
                <div className="w-36 h-4 bg-slate-100 rounded" />
              </div>
              <div className="w-20 h-4 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : fetchError && rankedAll.length === 0 ? (
        <div className="px-6 py-8 text-center text-xs text-slate-500">
          {fetchError}
        </div>
      ) : visibleEntries.length === 0 ? (
        <div className="px-6 py-8 text-center space-y-2">
          <p className="text-sm font-medium text-slate-700">
            {t('leaderboard.noMatchFilter')}
          </p>
          <button
            type="button"
            onClick={() => setFormatFilter('all')}
            className="text-xs font-semibold text-[var(--color-action-text)] hover:underline cursor-pointer"
          >
            {t('leaderboard.showAllParticipants')}
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-medium text-slate-500">
                <th className="py-2.5 pl-6 pr-3 w-14">#</th>
                <th className="py-2.5 px-3">{t('leaderboard.learnerCol')}</th>
                <th className="py-2.5 px-3 hidden sm:table-cell">
                  {t('leaderboard.directionCol')}
                </th>
                <th className="py-2.5 px-3 text-right hidden md:table-cell">
                  {t('leaderboard.xpColLabel')}
                </th>
                <th className="py-2.5 pl-3 pr-6 text-right">Streak</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {visibleEntries.map((entry) => (
                <LeaderboardRow key={entry.id} entry={entry} />
              ))}

              {showPinnedUserRow && currentUserRow && (
                <>
                  <tr>
                    <td
                      colSpan={5}
                      className="py-1.5 text-center text-xs font-mono text-slate-400 bg-slate-50/50"
                    >
                      · · ·
                    </td>
                  </tr>
                  <LeaderboardRow entry={currentUserRow} />
                </>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

const LeaderboardRow: React.FC<{ entry: RankedEntry }> = ({ entry }) => {
  const { t } = useTranslation();
  const levelInfo = getLevelProgress(entry.xp);
  const displayName = entry.showUsername && entry.username
    ? entry.username
    : entry.isCurrentUser
    ? t('leaderboard.youHidden')
    : t('leaderboard.anonParticipant');

  const rankStyle =
    entry.rank === 1
      ? 'text-amber-600 font-bold'
      : entry.rank === 2
      ? 'text-slate-700 font-bold'
      : entry.rank === 3
      ? 'text-orange-700 font-bold'
      : 'text-slate-500 font-medium';

  return (
    <tr
      className={
        entry.isCurrentUser
          ? 'bg-[#FF4B3A]/[0.05] hover:bg-[#FF4B3A]/[0.08] transition-colors'
          : 'hover:bg-slate-50/80 transition-colors'
      }
    >
      <td className={`py-3 pl-6 pr-3 font-mono tabular-nums text-xs ${rankStyle}`}>
        #{entry.rank}
      </td>

      <td className="py-3 px-3 min-w-[160px]">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`truncate ${
              entry.isCurrentUser
                ? 'font-bold text-slate-900'
                : entry.showUsername && entry.username
                ? 'font-medium text-slate-800'
                : 'text-slate-500 italic'
            }`}
          >
            {displayName}
          </span>
          {entry.isCurrentUser && entry.showUsername && entry.username && (
            <span className="text-xs font-semibold text-[var(--color-action-text)] shrink-0">
              {t('leaderboard.youTag')}
            </span>
          )}
        </div>
      </td>

      <td className="py-3 px-3 hidden sm:table-cell text-xs text-slate-500 whitespace-nowrap">
        <span>{entry.format === 'academic' ? 'Academic' : 'General'}</span>
        <span aria-hidden="true" className="mx-1.5">
          ·
        </span>
        <span className="font-mono tabular-nums">
          {t('leaderboard.targetPrefix', { band: entry.targetBand.toFixed(1) })}
        </span>
      </td>

      <td className="py-3 px-3 text-right hidden md:table-cell text-xs text-slate-600 font-mono tabular-nums whitespace-nowrap">
        {t('leaderboard.levelPrefix', { level: levelInfo.level, xp: entry.xp })}
      </td>

      <td className="py-3 pl-3 pr-6 text-right whitespace-nowrap">
        <span className="inline-flex items-center justify-end gap-1.5 font-mono tabular-nums font-bold text-slate-900">
          <Flame
            className={`w-3.5 h-3.5 ${
              entry.streakDays >= 7
                ? 'text-[#FF4B3A]'
                : entry.streakDays > 0
                ? 'text-amber-500'
                : 'text-slate-300'
            }`}
          />
          {t('common.daysShort', { count: entry.streakDays })}
        </span>
      </td>
    </tr>
  );
};
