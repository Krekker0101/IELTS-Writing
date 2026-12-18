import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  Globe,
  Mail,
  Send,
  Shield,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { setUiLanguage } from '../i18n';
import type { CoachPersona, CoachVoiceName, UserProfile } from '../types/ielts';
import type { EvaluatedAchievement } from '../utils/achievements';
import { AchievementsSection } from './AchievementsSection';
import { PWAInstallButton } from './PWAInstallPrompt';
import { useReducedTransparencyState } from '../hooks/usePWAInstall';
import { authorizedFetch } from '../utils/apiFetch';
import {
  COMMON_TIMEZONES,
  detectBrowserTimezone,
  normalizeTimezone,
} from '../utils/timezone';

interface SettingsViewProps {
  userProfile: UserProfile;
  achievements?: EvaluatedAchievement[];
  onUpdateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  onAudioDeleted: () => Promise<void>;
  onAllUserDataCleared: () => Promise<void>;
  onDeleteAccount?: (confirmText: 'DELETE') => Promise<{ ok: boolean; error?: string }>;
  onOpenDiagnosticWizard?: () => void;
}

const VOICE_IDS: CoachVoiceName[] = ['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir'];

export const SettingsView: React.FC<SettingsViewProps> = ({
  userProfile,
  achievements = [],
  onUpdateProfile,
  onAudioDeleted,
  onAllUserDataCleared,
  onDeleteAccount,
  onOpenDiagnosticWizard,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === 'en';

  const [name, setName] = useState(userProfile.name);
  const [targetBand, setTargetBand] = useState(userProfile.targetBand);
  const [examDate, setExamDate] = useState(userProfile.examDate);
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(userProfile.dailyGoalMinutes);
  const [leaderboardUsername, setLeaderboardUsername] = useState(
    userProfile.leaderboardUsername ?? ''
  );
  const [showUsernameOnLeaderboard, setShowUsernameOnLeaderboard] = useState(
    Boolean(userProfile.showUsernameOnLeaderboard)
  );
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmAudioWipe, setConfirmAudioWipe] = useState(false);
  const [confirmFullWipe, setConfirmFullWipe] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);

  const [timezone, setTimezone] = useState(() => normalizeTimezone(userProfile.timezone));
  const [telegramConnected, setTelegramConnected] = useState(false);
  const [telegramUsername, setTelegramUsername] = useState<string | null>(null);
  const [telegramEnabled, setTelegramEnabled] = useState(true);
  const [reminderHour, setReminderHour] = useState(19);
  const [weeklyEmailOptIn, setWeeklyEmailOptIn] = useState(false);
  const [telegramLinkData, setTelegramLinkData] = useState<{
    code: string;
    deepLinkUrl: string | null;
    botUsername: string | null;
    configured: boolean;
  } | null>(null);
  const [notifNotice, setNotifNotice] = useState<string | null>(null);
  const [notifBusy, setNotifBusy] = useState(false);

  const voices = useMemo(
    () =>
      VOICE_IDS.map((id) => ({
        id,
        label: t(`settings.voices.${id}`),
      })),
    [t]
  );

  useEffect(() => {
    let active = true;
    void authorizedFetch('/api/notifications/preferences')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setTimezone(normalizeTimezone(data.timezone || userProfile.timezone));
        setTelegramConnected(Boolean(data.telegramConnected));
        setTelegramUsername(data.telegramUsername ?? null);
        setTelegramEnabled(Boolean(data.telegramEnabled));
        setReminderHour(
          typeof data.telegramReminderHour === 'number' ? data.telegramReminderHour : 19
        );
        setWeeklyEmailOptIn(Boolean(data.weeklyEmailOptIn));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userProfile.timezone]);

  const handleSaveNotificationPrefs = async (patch: {
    timezone?: string;
    telegramReminderHour?: number;
    telegramEnabled?: boolean;
    weeklyEmailOptIn?: boolean;
  }) => {
    setNotifBusy(true);
    setNotifNotice(null);
    try {
      const res = await authorizedFetch('/api/notifications/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = await res.json();
        setTimezone(normalizeTimezone(data.timezone));
        setTelegramEnabled(Boolean(data.telegramEnabled));
        setReminderHour(data.telegramReminderHour ?? 19);
        setWeeklyEmailOptIn(Boolean(data.weeklyEmailOptIn));
        if (patch.timezone) {
          await onUpdateProfile({ timezone: data.timezone });
        }
        setNotifNotice(t('settings.notifUpdated'));
      }
    } finally {
      setNotifBusy(false);
    }
  };

  const handleGenerateTelegramLink = async () => {
    setNotifBusy(true);
    setNotifNotice(null);
    try {
      const res = await authorizedFetch('/api/notifications/telegram/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        const data = await res.json();
        setTelegramLinkData(data);
      }
    } finally {
      setNotifBusy(false);
    }
  };

  const handleTestTelegram = async (kind: 'daily' | 'weekly') => {
    setNotifBusy(true);
    setNotifNotice(null);
    try {
      const res = await authorizedFetch('/api/notifications/telegram/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind }),
      });
      if (res.ok) {
        const data = await res.json();
        setNotifNotice(
          data.result?.sent
            ? t('settings.telegramSentNotice')
            : data.result?.reason || t('settings.telegramTestFallback')
        );
      }
    } finally {
      setNotifBusy(false);
    }
  };

  const handleUnsubscribeTelegram = async () => {
    setNotifBusy(true);
    setNotifNotice(null);
    try {
      const res = await authorizedFetch('/api/notifications/telegram/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        setTelegramEnabled(false);
        setNotifNotice(t('settings.telegramUnsubscribedNotice'));
      }
    } finally {
      setNotifBusy(false);
    }
  };

  const handleTestWeeklyEmail = async () => {
    setNotifBusy(true);
    setNotifNotice(null);
    try {
      const res = await authorizedFetch('/api/notifications/weekly-email/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun: false }),
      });
      if (res.ok) {
        const data = await res.json();
        setNotifNotice(
          data.result?.sent
            ? t('settings.emailSentNotice')
            : t('settings.emailPreviewNotice', { subject: data.result?.subject || '' })
        );
      }
    } finally {
      setNotifBusy(false);
    }
  };

  const handleExportUserData = async () => {
    setIsExporting(true);
    try {
      const res = await authorizedFetch('/api/user-data/export');
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ielts-lab-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setIsExporting(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedUsername = leaderboardUsername.trim().replace(/\s+/g, ' ').slice(0, 24);
    await onUpdateProfile({
      name: name.trim() || t('settings.candidateDefault'),
      targetBand,
      examDate,
      dailyGoalMinutes,
      leaderboardUsername: cleanedUsername,
      showUsernameOnLeaderboard: cleanedUsername.length > 0 ? showUsernameOnLeaderboard : false,
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const { autoDetectedReason } = useReducedTransparencyState(userProfile.reducedTransparency);
  const detectedTz = detectBrowserTimezone();

  const telegramStatusLabel = telegramConnected
    ? telegramEnabled
      ? t('settings.telegramStatusActive', {
          username: telegramUsername ? ` (@${telegramUsername})` : '',
        })
      : t('settings.telegramStatusDisabled')
    : t('settings.telegramStatusUnlinked');

  return (
    <div className="max-w-[920px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">{t('settings.pageTitle')}</h1>
        <p className="text-sm text-slate-600 mt-1">{t('settings.pageSubtitle')}</p>
      </div>

      {/* Study Profile */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
      >
        <h2 className="text-base font-bold text-slate-900">{t('settings.profileSection')}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t('settings.displayName')}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t('settings.formatLabel')}
            </label>
            <select
              value={userProfile.format}
              onChange={(e) =>
                onUpdateProfile({ format: e.target.value === 'general' ? 'general' : 'academic' })
              }
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
            >
              <option value="academic">{t('settings.formatAcademic')}</option>
              <option value="general">{t('settings.formatGeneral')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t('settings.targetBandLabel')}
            </label>
            <input
              type="number"
              step="0.5"
              min="5.0"
              max="9.0"
              value={targetBand}
              onChange={(e) => setTargetBand(Number(e.target.value))}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t('settings.examDateLabel')}
            </label>
            <input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t('settings.dailyGoalLabel')}
            </label>
            <input
              type="number"
              min="5"
              max="120"
              step="5"
              value={dailyGoalMinutes}
              onChange={(e) => setDailyGoalMinutes(Number(e.target.value))}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t('settings.usernameLabel')}
            </label>
            <input
              type="text"
              maxLength={24}
              value={leaderboardUsername}
              onChange={(e) => setLeaderboardUsername(e.target.value)}
              placeholder={t('settings.usernamePlaceholder')}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl"
            />
            <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={showUsernameOnLeaderboard}
                onChange={(e) => setShowUsernameOnLeaderboard(e.target.checked)}
                className="rounded border-slate-300 text-[#FF4B3A]"
              />
              <span>{t('settings.usernamePublicToggle')}</span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-3">
            {savedNotice ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                {t('settings.savedSuccess')}
              </span>
            ) : (
              <span />
            )}
            {onOpenDiagnosticWizard && (
              <button
                type="button"
                onClick={onOpenDiagnosticWizard}
                className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                {t('settings.recalibrateLink')}
              </button>
            )}
          </div>
          <button
            type="submit"
            className="px-5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-xl hover:bg-blue-800 cursor-pointer"
          >
            {t('settings.saveProfileBtn')}
          </button>
        </div>
      </form>

      {/* User Achievements */}
      {achievements.length > 0 && <AchievementsSection achievements={achievements} />}

      {/* Language, Timezone, Telegram & Email Notifications */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
            <Globe className="w-4 h-4 text-blue-700" />
            {t('settings.langAndNotifSection')}
          </h2>
          {notifNotice && (
            <span className="text-xs font-semibold text-emerald-700">{notifNotice}</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t('settings.uiLanguageLabel')}
            </label>
            <select
              value={
                userProfile.uiLanguage === 'en' ||
                userProfile.uiLanguage === 'tg' ||
                userProfile.uiLanguage === 'ru'
                  ? userProfile.uiLanguage
                  : isEn
                  ? 'en'
                  : 'ru'
              }
              onChange={(e) => {
                const raw = e.target.value;
                const nextLang = raw === 'en' ? 'en' : raw === 'tg' ? 'tg' : 'ru';
                setUiLanguage(nextLang);
                void onUpdateProfile({ uiLanguage: nextLang });
              }}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
            >
              <option value="ru">{t('settings.uiLanguageRuOption')}</option>
              <option value="en">{t('settings.uiLanguageEnOption')}</option>
              <option value="tg">{t('settings.uiLanguageTgOption')}</option>
            </select>
            <p className="text-[11px] text-slate-500 mt-1">{t('settings.uiLanguageNote')}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">{t('settings.regionalComingSoon')}</p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t('settings.timezoneLabel')}
            </label>
            <select
              value={timezone}
              onChange={(e) => void handleSaveNotificationPrefs({ timezone: e.target.value })}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
            >
              {!COMMON_TIMEZONES.some((tz) => tz.id === timezone) && (
                <option value={timezone}>{timezone}</option>
              )}
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz.id} value={tz.id}>
                  {isEn ? tz.labelEn : tz.labelRu}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void handleSaveNotificationPrefs({ timezone: detectedTz })}
              className="text-[11px] font-semibold text-blue-700 hover:underline mt-1 cursor-pointer"
            >
              {t('settings.detectTimezoneBtn', { tz: detectedTz })}
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t('settings.reminderTimeLabel')}
            </label>
            <select
              value={reminderHour}
              onChange={(e) =>
                void handleSaveNotificationPrefs({
                  telegramReminderHour: Number(e.target.value),
                })
              }
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
            >
              {[7, 8, 9, 10, 12, 15, 18, 19, 20, 21, 22].map((h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, '0')}:00 ({timezone})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[var(--color-action-text)]" />
              <span className="text-sm font-bold text-slate-900">
                {t('settings.telegramBotTitle')}
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                  telegramConnected && telegramEnabled
                    ? 'bg-emerald-100 text-emerald-800'
                    : telegramConnected
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {telegramStatusLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={notifBusy}
                onClick={() => void handleGenerateTelegramLink()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                {telegramConnected ? t('settings.telegramRelinkBtn') : t('settings.telegramLinkBtn')}
              </button>
              <button
                type="button"
                disabled={notifBusy}
                onClick={() => void handleTestTelegram('daily')}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                {t('settings.telegramTestPlanBtn')}
              </button>
              {telegramEnabled && (
                <button
                  type="button"
                  disabled={notifBusy}
                  onClick={() => void handleUnsubscribeTelegram()}
                  className="px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer"
                >
                  {t('settings.telegramUnsubscribeBtn')}
                </button>
              )}
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">{t('settings.telegramDesc')}</p>

          {telegramLinkData && (
            <div className="bg-white border border-blue-200 rounded-xl p-3 text-xs space-y-1.5">
              <p className="font-semibold text-slate-900">
                {t('settings.telegramOneTimeCode')}{' '}
                <code className="px-1.5 py-0.5 rounded bg-slate-100 font-mono text-blue-800">
                  {telegramLinkData.code}
                </code>
              </p>
              {telegramLinkData.deepLinkUrl ? (
                <a
                  href={telegramLinkData.deepLinkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                >
                  {t('settings.telegramOpenBotLink', {
                    username: telegramLinkData.botUsername || 'ielts_lab_bot',
                  })}
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : (
                <p className="text-slate-600">
                  {t('settings.telegramManualCmdPre')}{' '}
                  <code className="font-mono">/start {telegramLinkData.code}</code>{' '}
                  {t('settings.telegramManualCmdPost')}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100">
          <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={weeklyEmailOptIn}
              onChange={(e) =>
                void handleSaveNotificationPrefs({ weeklyEmailOptIn: e.target.checked })
              }
              className="mt-1 w-4 h-4 accent-blue-700"
            />
            <span>
              <span className="font-medium inline-flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-500" />
                {t('settings.emailDigestLabel', { email: userProfile.email })}
              </span>
              <span className="block text-xs text-slate-500">{t('settings.emailDigestHint')}</span>
            </span>
          </label>
          <button
            type="button"
            disabled={notifBusy}
            onClick={() => void handleTestWeeklyEmail()}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            {t('settings.emailTestBtn')}
          </button>
        </div>
      </div>

      {/* AI Coach & Voice */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
          <Volume2 className="w-4 h-4 text-[#FF4B3A]" />
          {t('settings.coachVoiceSection')}
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t('settings.coachPersonaLabel')}
            </label>
            <select
              value={userProfile.coachPersona}
              onChange={(e) =>
                onUpdateProfile({ coachPersona: e.target.value as CoachPersona })
              }
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
            >
              <option value="classic">{t('settings.coachPersonas.classic')}</option>
              <option value="strict">{t('settings.coachPersonas.strict')}</option>
              <option value="supportive">{t('settings.coachPersonas.supportive')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t('settings.coachVoiceTtsLabel')}
            </label>
            <select
              value={userProfile.coachVoice}
              onChange={(e) =>
                onUpdateProfile({ coachVoice: e.target.value as CoachVoiceName })
              }
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
            >
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t('settings.coachSpeedLabel', { speed: userProfile.coachSpeed.toFixed(2) })}
            </label>
            <select
              value={userProfile.coachSpeed}
              onChange={(e) => onUpdateProfile({ coachSpeed: Number(e.target.value) })}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
            >
              <option value={0.85}>{t('settings.coachSpeedSlow')}</option>
              <option value={1.0}>{t('settings.coachSpeedNormal')}</option>
              <option value={1.1}>{t('settings.coachSpeedFast')}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Accessibility */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
        <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
          <Eye className="w-4 h-4 text-blue-700" />
          {t('settings.a11ySection')}
        </h2>
        <label className="flex items-center justify-between py-2 text-sm text-slate-700 cursor-pointer">
          <span>{t('settings.largeFontToggle')}</span>
          <input
            type="checkbox"
            checked={userProfile.fontSize === 'large'}
            onChange={(e) =>
              onUpdateProfile({ fontSize: e.target.checked ? 'large' : 'normal' })
            }
            className="w-4 h-4 accent-blue-700"
          />
        </label>
        <label className="flex items-center justify-between py-2 text-sm text-slate-700 cursor-pointer border-t border-slate-100">
          <span>{t('settings.highContrastToggle')}</span>
          <input
            type="checkbox"
            checked={userProfile.highContrast}
            onChange={(e) => onUpdateProfile({ highContrast: e.target.checked })}
            className="w-4 h-4 accent-blue-700"
          />
        </label>
        <label className="flex items-center justify-between gap-4 py-2 text-sm text-slate-700 cursor-pointer border-t border-slate-100">
          <span>{t('settings.reducedMotionToggle')}</span>
          <input
            type="checkbox"
            checked={userProfile.reducedMotion}
            onChange={(e) => onUpdateProfile({ reducedMotion: e.target.checked })}
            className="w-4 h-4 accent-blue-700 shrink-0"
          />
        </label>
        <label className="flex items-center justify-between gap-4 py-2 text-sm text-slate-700 cursor-pointer border-t border-slate-100">
          <div>
            <span className="font-medium block">{t('settings.reducedTransparencyTitle')}</span>
            <span className="text-xs text-slate-600">
              {autoDetectedReason
                ? t('settings.reducedTransparencyAutoNote')
                : t('settings.reducedTransparencyManualNote')}
            </span>
          </div>
          <input
            type="checkbox"
            checked={Boolean(userProfile.reducedTransparency)}
            onChange={(e) => onUpdateProfile({ reducedTransparency: e.target.checked })}
            className="w-4 h-4 accent-blue-700 shrink-0"
          />
        </label>
        <label className="flex items-center justify-between gap-4 py-2 text-sm text-slate-700 cursor-pointer border-t border-slate-100">
          <span>{t('settings.showHeroBannerToggle')}</span>
          <input
            type="checkbox"
            checked={userProfile.showHeroBanner}
            onChange={(e) => onUpdateProfile({ showHeroBanner: e.target.checked })}
            className="w-4 h-4 accent-blue-700 shrink-0"
          />
        </label>
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-600">{t('settings.pwaInstallHint')}</span>
          <PWAInstallButton compact />
        </div>
      </div>

      {/* Audio Privacy & Data Export/Delete */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
          <Shield className="w-4 h-4 text-emerald-700" />
          {t('settings.privacySection')}
        </h2>

        <label className="flex items-center justify-between py-2 text-sm text-slate-700 cursor-pointer">
          <div>
            <span className="font-medium block">{t('settings.storeAudioTitle')}</span>
            <span className="text-xs text-slate-500">{t('settings.storeAudioDesc')}</span>
          </div>
          <input
            type="checkbox"
            checked={userProfile.storeAudioRecordings}
            onChange={(e) => onUpdateProfile({ storeAudioRecordings: e.target.checked })}
            className="w-4 h-4 accent-blue-700 shrink-0 ml-4"
          />
        </label>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={isExporting}
            onClick={handleExportUserData}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            {isExporting ? t('settings.exportingBtn') : t('settings.exportBtn')}
          </button>

          {!confirmAudioWipe ? (
            <button
              type="button"
              onClick={() => setConfirmAudioWipe(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl hover:bg-amber-100 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              {t('settings.deleteAudioBtn')}
            </button>
          ) : (
            <button
              type="button"
              onClick={async () => {
                await onAudioDeleted();
                setConfirmAudioWipe(false);
              }}
              className="px-4 py-2 text-xs font-bold text-white bg-amber-600 rounded-xl cursor-pointer"
            >
              {t('settings.confirmDeleteAudioBtn')}
            </button>
          )}

          {!confirmFullWipe ? (
            <button
              type="button"
              onClick={() => setConfirmFullWipe(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl hover:bg-red-100 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              {t('settings.clearProgressBtn')}
            </button>
          ) : (
            <button
              type="button"
              onClick={async () => {
                await onAllUserDataCleared();
                setConfirmFullWipe(false);
              }}
              className="px-4 py-2 text-xs font-bold text-white bg-red-600 rounded-xl cursor-pointer"
            >
              {t('settings.confirmClearProgressBtn')}
            </button>
          )}
        </div>
      </div>

      {/* Account Deletion (GDPR / Full Purge) */}
      {onDeleteAccount && (
        <div className="bg-red-50/40 border border-red-200 rounded-2xl p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-red-900 inline-flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-red-700" />
              {t('settings.deleteAccountSection')}
            </h2>
            <p className="text-xs text-red-800 leading-relaxed">
              {t('settings.deleteAccountWarning')}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <input
              type="text"
              value={deleteConfirmInput}
              onChange={(e) => {
                setDeleteConfirmInput(e.target.value);
                setDeleteAccountError(null);
              }}
              placeholder={t('settings.deleteAccountPlaceholder')}
              aria-label={t('settings.deleteAccountAria')}
              className="px-3.5 py-2 text-xs font-mono border border-red-200 bg-white rounded-xl sm:w-64"
            />
            <button
              type="button"
              disabled={deleteConfirmInput.trim() !== 'DELETE' || isDeletingAccount}
              onClick={async () => {
                setIsDeletingAccount(true);
                setDeleteAccountError(null);
                try {
                  const res = await onDeleteAccount('DELETE');
                  if (!res.ok) {
                    setDeleteAccountError(res.error || t('settings.deleteAccountError'));
                  }
                } finally {
                  setIsDeletingAccount(false);
                }
              }}
              className="px-4 py-2 text-xs font-bold text-white bg-red-600 rounded-xl hover:bg-red-700 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
            >
              {isDeletingAccount
                ? t('settings.deletingAccountBtn')
                : t('settings.deleteAccountBtn')}
            </button>
          </div>

          {deleteAccountError && (
            <p className="text-xs font-medium text-red-700">{deleteAccountError}</p>
          )}
        </div>
      )}
    </div>
  );
};
