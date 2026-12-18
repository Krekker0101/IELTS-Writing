import React, { useState } from 'react';
import {
  BookOpen,
  CalendarCheck,
  Compass,
  Crown,
  FileEdit,
  Flame,
  Gamepad2,
  Home,
  Layers,
  Lock,
  LogIn,
  LogOut,
  Map as MapIcon,
  Menu,
  Mic,
  PenTool,
  Settings,
  Shield,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AIStatusIndicator } from './AIStatusIndicator';
import { CoachMascot } from './CoachMascot';
import { PWAInstallButton } from './PWAInstallPrompt';
import { VoiceCommandButton } from './VoiceCommandControl';
import type { UserAccessState, UserProfile } from '../types/ielts';
import { calculateLearningStreak } from '../utils/learningStreak';
import { getLevelProgress } from '../utils/levelSystem';
import { getUiLanguage, setUiLanguage, type UiLanguage } from '../i18n';

export type AppRoute =
  | 'home'
  | 'study-plan'
  | 'roadmap'
  | 'writing-dashboard'
  | 'mock'
  | 'practice1'
  | 'practice2'
  | 'topics'
  | 'speaking'
  | 'coach'
  | 'toefl-games'
  | 'vip'
  | 'progress'
  | 'settings'
  | 'admin'
  | 'workspace'
  | 'speaking-workspace'
  | 'speaking-report'
  | 'report';

export interface VoiceControlSlotProps {
  isSupported: boolean;
  isListening: boolean;
  onToggle: () => void;
  onOpenHelp: () => void;
}

interface SidebarNavProps {
  currentRoute: AppRoute;
  userProfile?: UserProfile;
  userAccess?: UserAccessState | null;
  isAuthenticated: boolean;
  signingIn?: boolean;
  userEmail?: string | null;
  userPhotoUrl?: string | null;
  onNavigate: (route: AppRoute) => void;
  onSignIn?: () => void;
  onSignOut?: () => void;
  onReplayOnboarding?: () => void;
  onChangeUiLanguage?: (lang: UiLanguage) => void;
  voiceControl?: VoiceControlSlotProps;
}

export const SidebarNav: React.FC<SidebarNavProps> = ({
  currentRoute,
  userProfile,
  userAccess,
  isAuthenticated,
  signingIn = false,
  userEmail,
  userPhotoUrl,
  onNavigate,
  onSignIn,
  onSignOut,
  onReplayOnboarding,
  onChangeUiLanguage,
  voiceControl,
}) => {
  const { t, i18n } = useTranslation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const activeLang = getUiLanguage();
  const levelInfo = getLevelProgress(userProfile?.xp ?? 0);
  const sidebarStreak = calculateLearningStreak(userProfile);

  const handleLanguageSwitch = (lang: UiLanguage) => {
    if (onChangeUiLanguage) {
      onChangeUiLanguage(lang);
    } else {
      setUiLanguage(lang);
    }
  };

  const mainNav: Array<{
    id: AppRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
    badgeVariant?: 'action' | 'vip' | 'info';
    featured?: boolean;
    publicAccess?: boolean;
  }> = [
    {
      id: 'home',
      label: isAuthenticated ? t('nav.home') : t('nav.overview'),
      icon: Home,
      publicAccess: true,
    },
    { id: 'study-plan', label: t('nav.studyPlan'), icon: CalendarCheck },
    { id: 'roadmap', label: t('nav.roadmap'), icon: MapIcon },
    { id: 'writing-dashboard', label: t('nav.writingDashboard'), icon: Compass },
    { id: 'mock', label: t('nav.mock'), icon: PenTool },
    { id: 'practice1', label: t('nav.practice1'), icon: Layers },
    { id: 'practice2', label: t('nav.practice2'), icon: BookOpen },
    { id: 'topics', label: t('nav.topics'), icon: FileEdit },
    { id: 'speaking', label: t('nav.speaking'), icon: Mic, badge: t('nav.badgeNew', { defaultValue: 'NEW' }), badgeVariant: 'info' },
    { id: 'coach', label: t('nav.coach'), icon: Sparkles, badge: t('common.vip'), badgeVariant: 'vip', featured: true },
    { id: 'toefl-games', label: t('nav.toeflGames'), icon: Gamepad2, badge: '1800', badgeVariant: 'info' },
    { id: 'progress', label: t('nav.progress'), icon: TrendingUp },
    {
      id: 'vip',
      label: userAccess?.hasVipAccess ? t('nav.vipStatus') : t('nav.pricing'),
      icon: Crown,
      badge: userAccess?.isAdmin ? 'ADMIN' : userAccess?.hasVipAccess ? 'ACTIVE' : 'VIP',
      badgeVariant: 'vip',
    },
  ];

  const handleSelect = (id: AppRoute) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const renderLinks = () => (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div className="px-5 h-16 flex items-center justify-between border-b border-slate-200/75 shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('home')}
          className="flex items-center gap-2.5 text-left cursor-pointer group px-2 py-1.5 -mx-2 rounded-xl border border-transparent hover:bg-white/75 hover:border-white/90 hover:shadow-xs transition-all liquid-glass-interactive liquid-glass-nav-link"
        >
          <CoachMascot
            size="sm"
            persona={userProfile?.coachPersona ?? 'classic'}
            reducedMotion={userProfile?.reducedMotion}
          />
          <div>
            <span className="text-base font-bold tracking-tight text-slate-900 block leading-none group-hover:text-[var(--color-action-text)] transition-colors">
              {t('app.brand')}
            </span>
            <span className="text-[11px] text-slate-600 font-medium">
              {t('nav.taglineSub')}
            </span>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 hover:text-slate-900 rounded-xl hover:bg-slate-100 cursor-pointer"
          aria-label={t('nav.closeMenu')}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Nav Links */}
      <nav aria-label={t('nav.mainNavAria')} className="flex-1 px-3.5 py-4 space-y-1 overflow-y-auto">
        {mainNav.map((item) => {
          const Icon = item.icon;
          const active = currentRoute === item.id;
          const locked = !isAuthenticated && !item.publicAccess;

          if (item.featured) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer my-2 border border-white/25 liquid-glass-interactive liquid-glass-tinted liquid-glass-nav-link ${
                  locked
                    ? 'bg-slate-800 text-white hover:bg-slate-900'
                    : active
                    ? 'bg-[var(--color-action-hover)] text-white shadow-sm'
                    : 'bg-[var(--color-action)] text-white hover:bg-[var(--color-action-hover)] shadow-sm'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {locked ? (
                  <Lock className="w-3.5 h-3.5 text-white/90 shrink-0" />
                ) : item.badge ? (
                  <span className="text-[10px] font-bold bg-amber-200 text-amber-950 px-1.5 py-0.5 rounded uppercase tracking-wide">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`w-full min-h-[42px] flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer liquid-glass-interactive liquid-glass-nav-link ${
                active
                  ? 'bg-white/90 border border-white shadow-xs text-slate-900 font-semibold backdrop-blur-md'
                  : locked
                  ? 'text-slate-600 border border-transparent hover:bg-white/60 hover:text-slate-900'
                  : 'text-slate-700 border border-transparent hover:bg-white/75 hover:border-white/90 hover:shadow-xs hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 whitespace-nowrap min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active
                      ? item.id === 'vip'
                        ? 'text-amber-700'
                        : 'text-[#FF4B3A]'
                      : item.id === 'vip'
                      ? 'text-amber-700'
                      : 'text-slate-600'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {locked ? (
                <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              ) : item.badge ? (
                item.badgeVariant === 'vip' ? (
                  <span className="text-[10px] font-bold text-amber-900 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded uppercase shrink-0">
                    {item.badge}
                  </span>
                ) : (
                  <span className="text-[10px] font-bold text-white bg-slate-800 px-1.5 py-0.5 rounded uppercase shrink-0">
                    {item.badge}
                  </span>
                )
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Bottom Profile, Settings & Auth */}
      <div className="px-3.5 py-3 border-t border-white/75 space-y-1 shrink-0">
        {isAuthenticated && userProfile ? (
          <div className="px-3 py-2.5 rounded-xl bg-white/80 backdrop-blur-md border border-white/90 shadow-xs mb-2 space-y-1.5 liquid-glass-interactive">
            <div className="flex items-center justify-between text-xs gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {userPhotoUrl ? (
                  <img
                    src={userPhotoUrl}
                    alt=""
                    className="w-5 h-5 rounded-full object-cover shrink-0 border border-slate-200"
                    referrerPolicy="no-referrer"
                  />
                ) : null}
                <span className="font-semibold text-slate-900 truncate">{userProfile.name}</span>
              </div>
              <span
                className={`font-mono tabular-nums font-semibold inline-flex items-center gap-1 shrink-0 ${
                  sidebarStreak.isActive ? 'text-amber-800' : 'text-slate-600'
                }`}
              >
                <Flame
                  className={`w-3.5 h-3.5 ${
                    sidebarStreak.isActive
                      ? 'text-[#FF4B3A] fill-amber-400/75'
                      : 'text-slate-500'
                  }`}
                />
                {t('nav.streakCompact', { days: sidebarStreak.consecutiveDays })}
              </span>
            </div>
            {userEmail && (
              <p className="text-[11px] text-slate-600 truncate">{userEmail}</p>
            )}
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-700">
              <span className="font-sans font-semibold text-slate-900">
                {t('nav.levelShort', { level: levelInfo.level })} · {levelInfo.title}
              </span>
              <span>{levelInfo.totalXp} XP</span>
            </div>
            <div
              className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden"
              title={t('nav.xpToNextTitle', { level: levelInfo.level + 1, xp: levelInfo.xpRemaining })}
            >
              <div
                className="h-full bg-[#FF4B3A] rounded-full transition-all duration-300"
                style={{ width: `${levelInfo.progressPercent}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-600 font-mono tabular-nums">
              {t('nav.targetAndXp', { band: userProfile.targetBand.toFixed(1), xp: levelInfo.xpRemaining })}
            </p>
          </div>
        ) : (
          <div className="px-3 py-3 rounded-xl bg-white/85 border border-slate-200 shadow-xs mb-2 space-y-2.5">
            <p className="text-xs font-bold text-slate-900">{t('nav.guestBoxTitle')}</p>
            <p className="text-[11px] text-slate-600 leading-snug">
              {t('nav.guestBoxDesc')}
            </p>
            {onSignIn && (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => {
                  setMobileOpen(false);
                  onSignIn();
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-xl cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                {signingIn ? t('nav.signingInShort') : t('nav.loginOrRegister')}
              </button>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 px-2 py-1.5">
          <span className="text-[11px] font-semibold text-slate-600">{t('app.switchLangShort')}</span>
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white/80 p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => handleLanguageSwitch('ru')}
              className={`px-2 py-0.5 rounded-md cursor-pointer whitespace-nowrap ${
                activeLang === 'ru' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              RU
            </button>
            <button
              type="button"
              onClick={() => handleLanguageSwitch('en')}
              className={`px-2 py-0.5 rounded-md cursor-pointer whitespace-nowrap ${
                activeLang === 'en' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => handleLanguageSwitch('tg')}
              className={`px-2 py-0.5 rounded-md cursor-pointer whitespace-nowrap ${
                activeLang === 'tg' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              TJ
            </button>
          </div>
        </div>

        <PWAInstallButton fullWidth className="mb-1" />

        <button
          type="button"
          onClick={() => handleSelect('settings')}
          className={`w-full min-h-[40px] flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer border liquid-glass-interactive liquid-glass-nav-link ${
            currentRoute === 'settings'
              ? 'bg-white/90 border-white shadow-xs text-slate-900 font-semibold backdrop-blur-md'
              : 'border-transparent text-slate-700 hover:bg-white/75 hover:border-white/90 hover:shadow-xs hover:text-slate-900'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <Settings
              className={`w-4 h-4 shrink-0 ${
                currentRoute === 'settings' ? 'text-[#FF4B3A]' : 'text-slate-600'
              }`}
            />
            <span>{t('nav.settings')}</span>
          </span>
          {!isAuthenticated && <Lock className="w-3.5 h-3.5 text-slate-500" />}
        </button>

        {isAuthenticated && userAccess?.isAdmin && (
          <button
            type="button"
            onClick={() => handleSelect('admin')}
            className={`w-full min-h-[40px] flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer border liquid-glass-interactive liquid-glass-nav-link ${
              currentRoute === 'admin'
                ? 'bg-white/90 border-white shadow-xs text-slate-900 font-semibold backdrop-blur-md'
                : 'border-transparent text-slate-700 hover:bg-white/75 hover:border-white/90 hover:shadow-xs hover:text-slate-900'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Shield
                className={`w-4 h-4 shrink-0 ${
                  currentRoute === 'admin' ? 'text-[#FF4B3A]' : 'text-slate-600'
                }`}
              />
              <span>{t('nav.admin')}</span>
            </span>
          </button>
        )}

        {isAuthenticated && onReplayOnboarding && (
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onReplayOnboarding();
            }}
            className="w-full min-h-[40px] flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-700 border border-transparent hover:bg-white/75 hover:border-white/90 hover:shadow-xs hover:text-slate-900 transition-all cursor-pointer liquid-glass-interactive liquid-glass-nav-link"
          >
            <Compass className="w-4 h-4 shrink-0 text-slate-600" />
            <span>{t('nav.platformGuide')}</span>
          </button>
        )}

        {isAuthenticated && onSignOut && (
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onSignOut();
            }}
            className="w-full min-h-[40px] flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-700 border border-transparent hover:bg-red-50 hover:text-red-800 transition-all cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0 text-slate-600" />
            <span>{t('nav.logoutFull')}</span>
          </button>
        )}
      </div>
    </div>
  );

  const isWritingActive =
    currentRoute === 'writing-dashboard' ||
    currentRoute === 'mock' ||
    currentRoute === 'practice1' ||
    currentRoute === 'practice2' ||
    currentRoute === 'topics';

  const mobileTabs: Array<{
    id: AppRoute | 'drawer';
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    isActive: boolean;
  }> = [
    { id: 'home', label: t('nav.home'), icon: Home, isActive: currentRoute === 'home' },
    { id: 'study-plan', label: t('nav.mobilePlan'), icon: CalendarCheck, isActive: currentRoute === 'study-plan' || currentRoute === 'roadmap' },
    { id: 'writing-dashboard', label: t('nav.mobileWriting'), icon: PenTool, isActive: isWritingActive },
    { id: 'speaking', label: t('nav.mobileSpeaking'), icon: Mic, isActive: currentRoute === 'speaking' || currentRoute === 'coach' },
    { id: 'drawer', label: t('nav.menu'), icon: Menu, isActive: mobileOpen },
  ];

  // Ensure re-render on language change even if nested memoization happens
  void i18n.language;

  return (
    <>
      {/* Desktop Left Sidebar */}
      <aside
        data-onboarding="sidebar"
        className="hidden lg:flex lg:flex-col lg:w-[252px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen liquid-glass-chrome border-r border-white/75 z-30"
      >
        {renderLinks()}
      </aside>

      {/* Compact Mobile & Tablet Top Header (streak + VIP always accessible) */}
      <header
        data-onboarding="mobile-nav"
        className="lg:hidden sticky top-0 z-30 liquid-glass-chrome border-b border-white/75 px-2.5 sm:px-4 h-12 sm:h-14 flex items-center justify-between gap-2 min-w-0"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="hidden md:flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
            aria-label={t('nav.openMenu')}
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => handleSelect('home')}
            className="flex items-center gap-1.5 px-1.5 py-1 rounded-xl border border-transparent hover:bg-white/70 transition-all cursor-pointer min-w-0"
          >
            <CoachMascot
              size="sm"
              persona={userProfile?.coachPersona ?? 'classic'}
              reducedMotion={userProfile?.reducedMotion}
            />
            <span className="font-bold text-sm text-slate-900 truncate">{t('app.brand')}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white/80 p-0.5 text-[10px] font-bold">
            <button
              type="button"
              onClick={() => handleLanguageSwitch('ru')}
              className={`px-1.5 py-0.5 rounded cursor-pointer whitespace-nowrap ${
                activeLang === 'ru' ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              RU
            </button>
            <button
              type="button"
              onClick={() => handleLanguageSwitch('en')}
              className={`px-1.5 py-0.5 rounded cursor-pointer whitespace-nowrap ${
                activeLang === 'en' ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => handleLanguageSwitch('tg')}
              className={`px-1.5 py-0.5 rounded cursor-pointer whitespace-nowrap ${
                activeLang === 'tg' ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              TJ
            </button>
          </div>

          {isAuthenticated && userProfile ? (
            <>
              <button
                type="button"
                onClick={() => handleSelect('progress')}
                aria-label={t('nav.streakAria', { days: sidebarStreak.consecutiveDays })}
                className="min-h-[40px] inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50/90 border border-amber-200 text-xs font-mono tabular-nums font-bold text-slate-900 cursor-pointer shrink-0"
              >
                <Flame
                  aria-hidden="true"
                  className={`w-3.5 h-3.5 ${
                    sidebarStreak.isActive ? 'text-[#FF4B3A] fill-amber-400' : 'text-slate-500'
                  }`}
                />
                <span>{t('nav.streakCompact', { days: sidebarStreak.consecutiveDays })}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelect('vip')}
                aria-label={userAccess?.hasVipAccess ? t('nav.vipActiveAria') : t('nav.vipOpenAria')}
                className={`min-h-[40px] inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0 ${
                  userAccess?.hasVipAccess
                    ? 'bg-amber-100 border-amber-300 text-amber-900'
                    : 'bg-amber-50 border-amber-300 text-amber-900'
                }`}
              >
                <Crown className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
                <span>{userAccess?.isAdmin ? 'Admin' : 'VIP'}</span>
              </button>

              {voiceControl && (
                <div className="hidden sm:block">
                  <VoiceCommandButton
                    compact
                    isSupported={voiceControl.isSupported}
                    isListening={voiceControl.isListening}
                    onToggle={voiceControl.onToggle}
                    onOpenHelp={voiceControl.onOpenHelp}
                  />
                </div>
              )}

              <AIStatusIndicator compact />
            </>
          ) : (
            <>
              <AIStatusIndicator compact />
              {onSignIn && (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={onSignIn}
                  className="min-h-[40px] px-3 py-1.5 text-xs font-semibold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {signingIn ? t('nav.signingInShort') : t('nav.login')}
                </button>
              )}
            </>
          )}
        </div>

        {isAuthenticated && (
          <div
            className="absolute bottom-0 left-0 right-0 h-[2px] bg-slate-200/80"
            aria-hidden="true"
          >
            <div
              className="h-full bg-[#FF4B3A] transition-all duration-300"
              style={{ width: `${levelInfo.progressPercent}%` }}
            />
          </div>
        )}
      </header>

      {/* Mobile Fixed Bottom Tab Bar (< 768px) */}
      {isAuthenticated && (
        <nav
          aria-label={t('nav.bottomNavAria')}
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 liquid-glass-chrome border-t border-slate-200/90 px-1 pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-5 items-center h-14">
            {mobileTabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (tab.id === 'drawer') {
                      setMobileOpen(true);
                    } else {
                      handleSelect(tab.id);
                    }
                  }}
                  aria-current={tab.isActive && tab.id !== 'drawer' ? 'page' : undefined}
                  aria-label={tab.label}
                  className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 px-1 rounded-xl transition-colors cursor-pointer ${
                    tab.isActive
                      ? 'text-[var(--color-action-text)] font-bold'
                      : 'text-slate-700 hover:text-slate-900 font-medium'
                  }`}
                >
                  <Icon
                    className={`w-5 h-5 ${
                      tab.isActive ? 'text-[#FF4B3A]' : 'text-slate-700'
                    }`}
                  />
                  <span className="text-[10px] leading-none tracking-tight truncate max-w-full">
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Mobile & Tablet Slide-Over Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label={t('nav.menuDialogAria')}>
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] liquid-glass-modal h-full z-10">
            {renderLinks()}
          </div>
        </div>
      )}
    </>
  );
};

interface TopContextBarProps {
  currentRoute: AppRoute;
  isAuthenticated: boolean;
  xp: number;
  userProfile?: UserProfile | null;
  userAccess?: UserAccessState | null;
  signingIn?: boolean;
  onSignIn?: () => void;
  onNavigate: (route: AppRoute) => void;
  onChangeUiLanguage?: (lang: UiLanguage) => void;
  voiceControl?: VoiceControlSlotProps;
}

export const TopContextBar: React.FC<TopContextBarProps> = ({
  currentRoute,
  isAuthenticated,
  xp,
  userProfile,
  userAccess,
  signingIn = false,
  onSignIn,
  onNavigate,
  onChangeUiLanguage,
  voiceControl,
}) => {
  const { t } = useTranslation();
  const activeLang = getUiLanguage();
  const levelInfo = getLevelProgress(xp);
  const learningStreak = calculateLearningStreak(userProfile);
  const animateFire = learningStreak.isActive && !userProfile?.reducedMotion;

  const handleLanguageSwitch = (lang: UiLanguage) => {
    if (onChangeUiLanguage) {
      onChangeUiLanguage(lang);
    } else {
      setUiLanguage(lang);
    }
  };

  const streakTooltip = learningStreak.isActive
    ? learningStreak.practicedToday
      ? t('nav.streakTooltipToday', { days: learningStreak.consecutiveDays })
      : t('nav.streakTooltipExtend', { days: learningStreak.consecutiveDays })
    : t('nav.streakTooltipInactive');

  const routeTitle = t(`nav.routeTitles.${currentRoute}`, {
    defaultValue: t('app.brand'),
  });

  return (
    <div className="hidden lg:flex sticky top-0 z-20 h-14 liquid-glass-chrome border-b border-white/75 px-6 xl:px-8 items-center justify-between gap-4">
      <span className="text-sm font-medium text-slate-700 truncate min-w-0">
        {isAuthenticated ? routeTitle : t('nav.guestContextBanner')}
      </span>

      <div className="flex items-center gap-2 xl:gap-3 shrink-0">
        <div
          className="inline-flex items-center rounded-xl border border-white/85 bg-white/75 p-0.5 text-[11px] font-bold shadow-xs shrink-0"
          role="group"
          aria-label={t('app.switchLangShort')}
        >
          <button
            type="button"
            onClick={() => handleLanguageSwitch('ru')}
            className={`px-2 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeLang === 'ru'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            RU
          </button>
          <button
            type="button"
            onClick={() => handleLanguageSwitch('en')}
            className={`px-2 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeLang === 'en'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => handleLanguageSwitch('tg')}
            className={`px-2 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeLang === 'tg'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            TJ
          </button>
        </div>

        {isAuthenticated ? (
          <>
            <button
              type="button"
              onClick={() => onNavigate('progress')}
              title={streakTooltip}
              aria-label={streakTooltip}
              data-streak-active={learningStreak.isActive ? 'true' : 'false'}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border shadow-xs transition-all whitespace-nowrap shrink-0 cursor-pointer liquid-glass-interactive liquid-glass-nav-link ${
                learningStreak.isActive
                  ? 'bg-amber-50/90 border-amber-200/90 hover:bg-amber-50 text-slate-900'
                  : 'bg-white/75 border-white/85 hover:bg-white/90 text-slate-700'
              }`}
            >
              <span className="relative inline-flex items-center justify-center w-4 h-4 shrink-0">
                {animateFire && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-amber-400/50 blur-[4px] streak-fire-glow"
                  />
                )}
                <Flame
                  aria-hidden="true"
                  className={`relative w-4 h-4 ${
                    learningStreak.isActive
                      ? `text-[#FF4B3A] fill-amber-400 ${animateFire ? 'streak-fire-flicker' : ''}`
                      : 'text-slate-500'
                  }`}
                />
              </span>
              <span className="text-xs font-mono font-bold tabular-nums text-slate-900">
                {t('nav.streakLabel', { days: learningStreak.consecutiveDays })}
              </span>
              <span className="hidden xl:inline text-[11px] font-medium text-slate-600">
                {learningStreak.isActive
                  ? learningStreak.practicedToday
                    ? t('nav.streakActive')
                    : t('nav.streakExtend')
                  : t('nav.streakNone')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('progress')}
              title={t('nav.levelProgressTitle', {
                level: levelInfo.level,
                title: levelInfo.title,
                total: levelInfo.totalXp,
                remaining: levelInfo.xpRemaining,
              })}
              className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-white/75 border border-white/85 hover:bg-white/95 shadow-xs transition-all whitespace-nowrap shrink-0 cursor-pointer liquid-glass-interactive liquid-glass-nav-link"
            >
              <span className="text-xs font-bold text-slate-900">
                {t('nav.levelShort', { level: levelInfo.level })} · {levelInfo.title}
              </span>
              <div
                className="w-24 xl:w-32 h-2 bg-slate-200 rounded-full overflow-hidden"
                role="progressbar"
                aria-valuenow={levelInfo.progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={t('nav.levelProgressAria', { level: levelInfo.level })}
              >
                <div
                  className="h-full bg-[#FF4B3A] rounded-full transition-all duration-300"
                  style={{ width: `${levelInfo.progressPercent}%` }}
                />
              </div>
              <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-700">
                {levelInfo.xpIntoLevel}/{levelInfo.xpRequiredForLevel} XP
              </span>
            </button>

            {voiceControl && (
              <VoiceCommandButton
                isSupported={voiceControl.isSupported}
                isListening={voiceControl.isListening}
                onToggle={voiceControl.onToggle}
                onOpenHelp={voiceControl.onOpenHelp}
              />
            )}

            <AIStatusIndicator />
            <button
              type="button"
              onClick={() => onNavigate('vip')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
                userAccess?.hasVipAccess
                  ? 'bg-amber-100 border-amber-300 text-amber-950 hover:bg-amber-200/80'
                  : 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
              }`}
            >
              <Crown className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
              <span>
                {userAccess?.isAdmin
                  ? 'Admin · VIP'
                  : userAccess?.hasVipAccess
                  ? `VIP${userAccess.subscription.daysLeft ? ` · ${t('nav.streakCompact', { days: userAccess.subscription.daysLeft })}` : ''}`
                  : 'VIP'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('speaking')}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-white/80 border border-white/90 rounded-lg hover:bg-white shadow-xs transition-all whitespace-nowrap shrink-0 cursor-pointer liquid-glass-interactive liquid-glass-nav-link"
            >
              <span>Speaking Mock</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('mock')}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-all whitespace-nowrap shrink-0 cursor-pointer liquid-glass-interactive liquid-glass-tinted liquid-glass-nav-link"
            >
              <span>{t('nav.mock')}</span>
            </button>
          </>
        ) : (
          <>
            <AIStatusIndicator />
            <PWAInstallButton compact />
            {onSignIn && (
              <button
                type="button"
                disabled={signingIn}
                onClick={onSignIn}
                className="inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{signingIn ? t('nav.connecting') : t('nav.loginOrRegister')}</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
};
