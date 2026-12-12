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
import { AIStatusIndicator } from './AIStatusIndicator';
import { CoachMascot } from './CoachMascot';
import { VoiceCommandButton } from './VoiceCommandControl';
import type { UserAccessState, UserProfile } from '../types/ielts';
import { calculateLearningStreak } from '../utils/learningStreak';
import { getLevelProgress } from '../utils/levelSystem';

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
  voiceControl,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const levelInfo = getLevelProgress(userProfile?.xp ?? 0);
  const sidebarStreak = calculateLearningStreak(userProfile);

  const mainNav: Array<{
    id: AppRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
    featured?: boolean;
    publicAccess?: boolean;
  }> = [
    { id: 'home', label: isAuthenticated ? 'Главная' : 'Обзор платформы', icon: Home, publicAccess: true },
    { id: 'study-plan', label: 'Учебный план', icon: CalendarCheck },
    { id: 'roadmap', label: 'Карта тем', icon: MapIcon },
    { id: 'writing-dashboard', label: 'Writing Studio', icon: Compass },
    { id: 'mock', label: 'Writing Mock', icon: PenTool },
    { id: 'practice1', label: 'Writing Task 1', icon: Layers },
    { id: 'practice2', label: 'Writing Task 2', icon: BookOpen },
    { id: 'topics', label: 'Мои темы', icon: FileEdit },
    { id: 'speaking', label: 'Speaking Lab', icon: Mic, badge: 'NEW' },
    { id: 'coach', label: 'AI Coach', icon: Sparkles, badge: 'VIP', featured: true },
    { id: 'toefl-games', label: 'TOEFL Game World', icon: Gamepad2, badge: '1800' },
    { id: 'progress', label: 'Прогресс и ошибки', icon: TrendingUp },
    {
      id: 'vip',
      label: userAccess?.hasVipAccess ? 'VIP-статус' : 'Подписка VIP',
      icon: Crown,
      badge: userAccess?.isAdmin ? 'ADMIN' : userAccess?.hasVipAccess ? 'ACTIVE' : 'PRO',
    },
  ];

  const handleSelect = (id: AppRoute) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const renderLinks = () => (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div className="px-5 h-16 flex items-center justify-between border-b border-slate-100 shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('home')}
          className="flex items-center gap-2.5 text-left cursor-pointer group px-2 py-1.5 -mx-2 rounded-xl border border-transparent hover:bg-white/60 hover:border-white/80 hover:shadow-xs transition-all liquid-glass-interactive liquid-glass-nav-link"
        >
          <CoachMascot
            size="sm"
            persona={userProfile?.coachPersona ?? 'classic'}
            reducedMotion={userProfile?.reducedMotion}
          />
          <div>
            <span className="text-base font-bold tracking-tight text-slate-900 block leading-none group-hover:text-[#FF4B3A] transition-colors">
              IELTS Lab
            </span>
            <span className="text-[11px] text-slate-500 font-medium">
              Writing &amp; Speaking
            </span>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
          aria-label="Закрыть меню"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Nav Links */}
      <nav className="flex-1 px-3.5 py-4 space-y-1 overflow-y-auto">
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
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer my-2 border border-white/25 liquid-glass-interactive liquid-glass-tinted liquid-glass-nav-link ${
                  locked
                    ? 'bg-slate-800 text-white/90 hover:bg-slate-900'
                    : active
                    ? 'bg-[#e03828] text-white shadow-sm'
                    : 'bg-[#FF4B3A] text-white hover:bg-[#e84232] shadow-sm'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {locked ? (
                  <Lock className="w-3.5 h-3.5 text-white/80 shrink-0" />
                ) : item.badge ? (
                  <span className="text-[10px] font-bold bg-white/20 px-1.5 py-0.5 rounded uppercase tracking-wide">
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
              className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer liquid-glass-interactive liquid-glass-nav-link ${
                active
                  ? 'bg-white/80 border border-white/90 shadow-xs text-slate-900 font-semibold backdrop-blur-md'
                  : locked
                  ? 'text-slate-400 border border-transparent hover:bg-white/50 hover:text-slate-700'
                  : 'text-slate-600 border border-transparent hover:bg-white/65 hover:border-white/85 hover:shadow-xs hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 whitespace-nowrap">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[#FF4B3A]' : locked ? 'text-slate-300' : 'text-slate-400'
                  }`}
                />
                <span>{item.label}</span>
              </span>
              {locked ? (
                <Lock className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              ) : item.badge ? (
                <span className="text-[10px] font-bold text-white bg-[#FF4B3A] px-1.5 py-0.5 rounded uppercase">
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Bottom Profile, Settings & Auth */}
      <div className="px-3.5 py-3 border-t border-white/70 space-y-1 shrink-0">
        {isAuthenticated && userProfile ? (
          <div className="px-3 py-2.5 rounded-xl bg-white/65 backdrop-blur-md border border-white/85 shadow-xs mb-2 space-y-1.5 liquid-glass-interactive">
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
                <span className="font-semibold text-slate-800 truncate">{userProfile.name}</span>
              </div>
              <span
                className={`font-mono tabular-nums font-semibold inline-flex items-center gap-1 shrink-0 ${
                  sidebarStreak.isActive ? 'text-amber-700' : 'text-slate-500'
                }`}
              >
                <Flame
                  className={`w-3.5 h-3.5 ${
                    sidebarStreak.isActive
                      ? 'text-[#FF4B3A] fill-amber-400/75'
                      : 'text-slate-400'
                  }`}
                />
                {sidebarStreak.consecutiveDays}д
              </span>
            </div>
            {userEmail && (
              <p className="text-[10px] text-slate-400 truncate">{userEmail}</p>
            )}
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600">
              <span className="font-sans font-semibold text-slate-800">
                Ур. {levelInfo.level} · {levelInfo.title}
              </span>
              <span>{levelInfo.totalXp} XP</span>
            </div>
            <div
              className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden"
              title={`До уровня ${levelInfo.level + 1}: ${levelInfo.xpRemaining} XP`}
            >
              <div
                className="h-full bg-[#FF4B3A] rounded-full transition-all duration-300"
                style={{ width: `${levelInfo.progressPercent}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
              Цель Band {userProfile.targetBand.toFixed(1)} · ещё {levelInfo.xpRemaining} XP
            </p>
          </div>
        ) : (
          <div className="px-3 py-3 rounded-xl bg-white/75 border border-slate-200 shadow-xs mb-2 space-y-2.5">
            <p className="text-xs font-bold text-slate-900">Вход в личный кабинет</p>
            <p className="text-[11px] text-slate-600 leading-snug">
              Войдите через Email, Google, Apple или GitHub, чтобы открыть диагностику, тренажёры и личный план.
            </p>
            {onSignIn && (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => {
                  setMobileOpen(false);
                  onSignIn();
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#FF4B3A] hover:bg-[#e84232] rounded-xl cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                {signingIn ? 'Входим…' : 'Войти / Регистрация'}
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => handleSelect('settings')}
          className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer border liquid-glass-interactive liquid-glass-nav-link ${
            currentRoute === 'settings'
              ? 'bg-white/80 border-white/90 shadow-xs text-slate-900 font-semibold backdrop-blur-md'
              : !isAuthenticated
              ? 'border-transparent text-slate-400 hover:bg-white/50 hover:text-slate-700'
              : 'border-transparent text-slate-600 hover:bg-white/65 hover:border-white/85 hover:shadow-xs hover:text-slate-900'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <Settings
              className={`w-4 h-4 shrink-0 ${
                currentRoute === 'settings' ? 'text-[#FF4B3A]' : 'text-slate-400'
              }`}
            />
            <span>Настройки</span>
          </span>
          {!isAuthenticated && <Lock className="w-3.5 h-3.5 text-slate-300" />}
        </button>

        {isAuthenticated && userAccess?.isAdmin && (
          <button
            type="button"
            onClick={() => handleSelect('admin')}
            className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer border liquid-glass-interactive liquid-glass-nav-link ${
              currentRoute === 'admin'
                ? 'bg-white/80 border-white/90 shadow-xs text-slate-900 font-semibold backdrop-blur-md'
                : 'border-transparent text-slate-600 hover:bg-white/65 hover:border-white/85 hover:shadow-xs hover:text-slate-900'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Shield
                className={`w-4 h-4 shrink-0 ${
                  currentRoute === 'admin' ? 'text-[#FF4B3A]' : 'text-slate-400'
                }`}
              />
              <span>Админ-панель</span>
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
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-600 border border-transparent hover:bg-white/65 hover:border-white/85 hover:shadow-xs hover:text-slate-900 transition-all cursor-pointer liquid-glass-interactive liquid-glass-nav-link"
          >
            <Compass className="w-4 h-4 shrink-0 text-slate-400" />
            <span>Гид по платформе</span>
          </button>
        )}

        {isAuthenticated && onSignOut && (
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onSignOut();
            }}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-600 border border-transparent hover:bg-red-50 hover:text-red-700 transition-all cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0 text-slate-400" />
            <span>Выйти из аккаунта</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Left Sidebar */}
      <aside
        data-onboarding="sidebar"
        className="hidden lg:flex lg:flex-col lg:w-[252px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen liquid-glass-chrome border-r border-white/75 z-30"
      >
        {renderLinks()}
      </aside>

      {/* Mobile Top Header */}
      <header
        data-onboarding="mobile-nav"
        className="lg:hidden sticky top-0 z-30 liquid-glass-chrome border-b border-white/75 px-4 h-14 flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="p-2 -ml-1 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Открыть навигацию"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => handleSelect('home')}
            className="flex items-center gap-2 px-2 py-1 -mx-1 rounded-xl border border-transparent hover:bg-white/60 hover:border-white/80 transition-all cursor-pointer liquid-glass-interactive liquid-glass-nav-link"
          >
            <CoachMascot
              size="sm"
              persona={userProfile?.coachPersona ?? 'classic'}
              reducedMotion={userProfile?.reducedMotion}
            />
            <span className="font-bold text-sm text-slate-900">IELTS Lab</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {isAuthenticated && userProfile ? (
            <>
              <span className="text-[11px] font-mono tabular-nums font-bold text-slate-700 whitespace-nowrap">
                Ур.{levelInfo.level} · {levelInfo.totalXp} XP
              </span>
              {voiceControl && (
                <VoiceCommandButton
                  compact
                  isSupported={voiceControl.isSupported}
                  isListening={voiceControl.isListening}
                  onToggle={voiceControl.onToggle}
                  onOpenHelp={voiceControl.onOpenHelp}
                />
              )}
              <AIStatusIndicator compact />
              <button
                type="button"
                onClick={() => handleSelect('speaking')}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#FF4B3A] rounded-lg whitespace-nowrap cursor-pointer liquid-glass-interactive liquid-glass-tinted liquid-glass-nav-link"
              >
                <span>Speaking</span>
              </button>
            </>
          ) : (
            <>
              <AIStatusIndicator compact />
              {onSignIn && (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={onSignIn}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#FF4B3A] rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {signingIn ? 'Вход…' : 'Войти'}
                </button>
              )}
            </>
          )}
        </div>
        {isAuthenticated && (
          <div
            className="absolute bottom-0 left-0 right-0 h-[2px] bg-slate-100"
            aria-hidden="true"
          >
            <div
              className="h-full bg-[#FF4B3A] transition-all duration-300"
              style={{ width: `${levelInfo.progressPercent}%` }}
            />
          </div>
        )}
      </header>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-xs"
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
  voiceControl?: VoiceControlSlotProps;
}

const ROUTE_TITLES: Record<AppRoute, string> = {
  home: 'Главная панель подготовки',
  'study-plan': 'Персональный учебный план',
  roadmap: 'Интерактивная дорожная карта тем IELTS',
  'writing-dashboard': 'Writing Studio · Центр подготовки и оценки',
  mock: 'Writing Mock Tests (60 минут)',
  practice1: 'Writing Task 1 · Тренировка',
  practice2: 'Writing Task 2 · Тренировка',
  topics: 'Мои темы Writing',
  speaking: 'Speaking Lab · Экзамен и практика',
  coach: 'AI Coach · Живая разговорная практика',
  'toefl-games': 'TOEFL Vocabulary Game World · 1,800 Words',
  vip: 'VIP-подписка · Гибкие тарифы и валюты',
  progress: 'Прогресс, журнал ошибок и упражнения',
  settings: 'Настройки профиля и приватности',
  admin: 'Администрирование платформы и пользователей',
  workspace: 'Экзаменационная студия Writing',
  'speaking-workspace': 'Голосовая студия Speaking',
  'speaking-report': 'Диагностический отчёт Speaking',
  report: 'Диагностический отчёт Writing',
};

export const TopContextBar: React.FC<TopContextBarProps> = ({
  currentRoute,
  isAuthenticated,
  xp,
  userProfile,
  userAccess,
  signingIn = false,
  onSignIn,
  onNavigate,
  voiceControl,
}) => {
  const levelInfo = getLevelProgress(xp);
  const learningStreak = calculateLearningStreak(userProfile);
  const animateFire = learningStreak.isActive && !userProfile?.reducedMotion;

  const streakTooltip = learningStreak.isActive
    ? learningStreak.practicedToday
      ? `Серия занятий: ${learningStreak.consecutiveDays} дн. подряд · Активность сегодня засчитана`
      : `Серия занятий: ${learningStreak.consecutiveDays} дн. подряд · Завершите задание сегодня, чтобы продлить серию`
    : 'Серия не активна · Завершите тренировку сегодня, чтобы запустить серию';

  return (
    <div className="hidden lg:flex sticky top-0 z-20 h-14 liquid-glass-chrome border-b border-white/75 px-6 xl:px-8 items-center justify-between gap-4">
      <span className="text-sm font-medium text-slate-600 truncate min-w-0">
        {isAuthenticated
          ? ROUTE_TITLES[currentRoute] ?? 'IELTS Writing & Speaking Lab'
          : 'IELTS Writing & Speaking Lab · Персональная подготовка после входа'}
      </span>

      <div className="flex items-center gap-2 xl:gap-3 shrink-0">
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
                  ? 'bg-amber-50/85 border-amber-200/90 hover:bg-amber-50 text-slate-900'
                  : 'bg-white/65 border-white/80 hover:bg-white/85 hover:border-white/95 text-slate-600'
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
                      : 'text-slate-400'
                  }`}
                />
              </span>
              <span className="text-xs font-mono font-bold tabular-nums text-slate-900">
                {learningStreak.consecutiveDays} дн.
              </span>
              <span className="hidden xl:inline text-[11px] font-medium text-slate-500">
                {learningStreak.isActive
                  ? learningStreak.practicedToday
                    ? 'Серия активна'
                    : 'Продлить сегодня'
                  : 'Нет серии'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('progress')}
              title={`Уровень ${levelInfo.level} (${levelInfo.title}): ${levelInfo.totalXp} XP · До следующего уровня осталось ${levelInfo.xpRemaining} XP`}
              className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-white/65 border border-white/80 hover:bg-white/85 hover:border-white/95 shadow-xs transition-all whitespace-nowrap shrink-0 cursor-pointer liquid-glass-interactive liquid-glass-nav-link"
            >
              <span className="text-xs font-bold text-slate-900">
                Ур. {levelInfo.level} · {levelInfo.title}
              </span>
              <div
                className="w-24 xl:w-32 h-2 bg-slate-200 rounded-full overflow-hidden"
                role="progressbar"
                aria-valuenow={levelInfo.progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Прогресс уровня ${levelInfo.level}`}
              >
                <div
                  className="h-full bg-[#FF4B3A] rounded-full transition-all duration-300"
                  style={{ width: `${levelInfo.progressPercent}%` }}
                />
              </div>
              <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-600">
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
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
                userAccess?.hasVipAccess
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
              }`}
            >
              <Crown className="w-3.5 h-3.5 text-[#FF4B3A]" />
              <span>
                {userAccess?.isAdmin
                  ? 'Admin · VIP'
                  : userAccess?.hasVipAccess
                  ? `VIP${userAccess.subscription.daysLeft ? ` · ${userAccess.subscription.daysLeft}д` : ''}`
                  : 'VIP'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('speaking')}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-white/65 border border-white/80 rounded-lg hover:bg-white/85 hover:border-white/95 shadow-xs transition-all whitespace-nowrap shrink-0 cursor-pointer liquid-glass-interactive liquid-glass-nav-link"
            >
              <span>Speaking Mock</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('mock')}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-all whitespace-nowrap shrink-0 cursor-pointer liquid-glass-interactive liquid-glass-tinted liquid-glass-nav-link"
            >
              <span>Writing Mock</span>
            </button>
          </>
        ) : (
          <>
            <AIStatusIndicator />
            {onSignIn && (
              <button
                type="button"
                disabled={signingIn}
                onClick={onSignIn}
                className="inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-white bg-[#FF4B3A] hover:bg-[#e84232] rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{signingIn ? 'Подключение…' : 'Войти / Регистрация'}</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
};

