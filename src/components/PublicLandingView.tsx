import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Gamepad2,
  Lock,
  Mail,
  Mic,
  PenTool,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import { CoachMascot } from './CoachMascot';
import { AppleLogoIcon, GithubLogoIcon, GoogleLogoIcon } from './AuthModal';

interface PublicOverviewPayload {
  writingTasksCount: number;
  writingMocksCount: number;
  speakingTopicsCount: number;
  speakingMocksCount: number;
  toeflWordsCount: number;
  modules: string[];
}

interface PublicLandingViewProps {
  signingIn: boolean;
  authError: string | null;
  onSignIn: () => void;
  onSignInGoogle: () => void;
  onSignInApple: () => void;
  onSignInGithub: () => void;
  highlightGateNotice?: boolean;
}

export const PublicLandingView: React.FC<PublicLandingViewProps> = ({
  signingIn,
  authError,
  onSignIn,
  onSignInGoogle,
  onSignInApple,
  onSignInGithub,
  highlightGateNotice = false,
}) => {
  const [overview, setOverview] = useState<PublicOverviewPayload | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/public/overview')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setOverview(data as PublicOverviewPayload);
      })
      .catch(() => {
        // fallback numbers already handled cleanly
      });
    return () => {
      active = false;
    };
  }, []);

  const steps = [
    {
      num: '01',
      title: 'Регистрация за 1 клик',
      desc: 'Вход через Email, Google, Apple или GitHub создаёт ваш личный изолированный кабинет в облачной БД — прогресс, черновики и история оценок сохраняются между устройствами.',
      icon: ShieldCheck,
    },
    {
      num: '02',
      title: 'Глубокая диагностика',
      desc: 'Вы указываете формат (Academic / General), цель, точную дату экзамена, дневной бюджет времени, текущие баллы по L/R/W/S и проходите короткий срез знаний.',
      icon: ClipboardCheck,
    },
    {
      num: '03',
      title: 'AI-анализ разрыва и сроков',
      desc: 'Система рассчитывает доступные часы до экзамена, оценивает реалистичность цели, выявляет узкие места и расставляет приоритеты по максимальному ROI.',
      icon: BarChart3,
    },
    {
      num: '04',
      title: 'Личное расписание на каждый день',
      desc: 'Вы получаете пошаговые фазы и ежедневный план по Listening, Reading, Writing и Speaking, привязанный к тренажёрам платформы.',
      icon: CalendarCheck,
    },
  ];

  const lockedModules = [
    {
      title: 'Writing Studio & Dual Examiner',
      stat: `${overview?.writingTasksCount ?? 18}+ заданий · ${overview?.writingMocksCount ?? 4} Mock`,
      desc: 'Тренажёр Task 1 и Task 2 с построчной разметкой ошибок, проверкой логики абзацев и сравнением Internal vs External AI.',
      icon: PenTool,
      accent: 'text-blue-700 bg-blue-50',
    },
    {
      title: 'Speaking Lab & Live AI Coach',
      stat: `${overview?.speakingTopicsCount ?? 14}+ тем · Gemini Live`,
      desc: 'Полноценное интервью Parts 1–3 с голосом экзаменатора, оценкой уверенности речи, темпа и интерактивным голосовым коучем.',
      icon: Mic,
      accent: 'text-[#FF4B3A] bg-red-50',
    },
    {
      title: 'Личный AI-план и Журнал ошибок',
      stat: '4 навыка · Адаптивное время',
      desc: 'Персональный график L/R/W/S до даты экзамена, карточки из ваших черновиков, Mastery Quiz и динамика Band Score.',
      icon: Target,
      accent: 'text-emerald-700 bg-emerald-50',
    },
    {
      title: 'TOEFL & Academic 1,800 Words',
      stat: `${overview?.toeflWordsCount ?? 1800} слов · 6 режимов`,
      desc: 'Игровое освоение академической лексики по интервальному повторению SM-2 и проверке собственных предложений.',
      icon: Gamepad2,
      accent: 'text-purple-700 bg-purple-50',
    },
  ];

  return (
    <div className="max-w-[1160px] mx-auto px-6 py-8 sm:py-10 space-y-10">
      {highlightGateNotice && (
        <div
          role="status"
          className="bg-slate-900 text-white rounded-2xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium">
            <Lock className="w-4 h-4 text-[#FF4B3A] shrink-0" />
            Войдите через Email, Google, Apple или GitHub, чтобы открыть персональную диагностику, тренажёры и расписание.
          </span>
          <button
            type="button"
            disabled={signingIn}
            onClick={onSignIn}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-[#FF4B3A] hover:bg-[#e84232] rounded-xl whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {signingIn ? 'Подключение…' : 'Войти сейчас'}
          </button>
        </div>
      )}

      {/* Hero Section */}
      <section className="hero-pastel-mesh border border-white/80 rounded-3xl px-6 py-10 sm:px-12 sm:py-14 liquid-glass-interactive">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#FF4B3A]">
              <Sparkles className="w-4 h-4" />
              <span>Персональная система подготовки к IELTS</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-bold text-slate-900 tracking-tight leading-[1.12] text-balance">
              Точный план до вашего целевого Band Score — под ваш уровень и срок
            </h1>

            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
              Зарегистрируйтесь, пройдите 3-минутную диагностику по всем 4 навыкам (Listening, Reading, Writing, Speaking) и получите индивидуальную дорожную карту с ежедневным расписанием и AI-тренажёрами.
            </p>

            {authError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
                {authError}
              </div>
            )}

            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={onSignIn}
                  className="inline-flex items-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-[#FF4B3A] hover:bg-[#e84232] rounded-2xl shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Mail className="w-4 h-4" />
                  <span>{signingIn ? 'Выполняем вход…' : 'Войти / Регистрация по Email'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  disabled={signingIn}
                  onClick={onSignInGoogle}
                  className="inline-flex items-center gap-2 px-4 py-3 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-2xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <GoogleLogoIcon className="w-4 h-4 shrink-0" />
                  <span>Google</span>
                </button>

                <button
                  type="button"
                  disabled={signingIn}
                  onClick={onSignInApple}
                  className="inline-flex items-center gap-2 px-4 py-3 text-xs font-semibold text-white bg-slate-950 hover:bg-slate-800 rounded-2xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <AppleLogoIcon className="w-4 h-4 shrink-0" />
                  <span>Apple</span>
                </button>

                <button
                  type="button"
                  disabled={signingIn}
                  onClick={onSignInGithub}
                  className="inline-flex items-center gap-2 px-4 py-3 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 rounded-2xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <GithubLogoIcon className="w-4 h-4 shrink-0" />
                  <span>GitHub</span>
                </button>
              </div>

              <span className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                Личный аккаунт · Облачное хранение прогресса
              </span>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-3 border-t border-slate-900/10 max-w-lg">
              <div>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900">4 навыка</p>
                <p className="text-[11px] text-slate-600">L · R · W · S аналитика</p>
              </div>
              <div>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  {overview ? `${overview.writingTasksCount + overview.speakingTopicsCount}+` : '32+'}
                </p>
                <p className="text-[11px] text-slate-600">Заданий и тем IELTS</p>
              </div>
              <div>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  {overview?.toeflWordsCount ?? 1800}
                </p>
                <p className="text-[11px] text-slate-600">Слов в тренажёре</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="bg-white/85 backdrop-blur-md border border-white rounded-3xl p-6 w-full max-w-md space-y-5 shadow-sm">
              <div className="flex items-center gap-4">
                <CoachMascot state="encouraging" persona="classic" size="md" />
                <div>
                  <p className="text-xs font-semibold text-[#FF4B3A]">После входа откроется</p>
                  <h2 className="text-lg font-bold text-slate-900 leading-snug">
                    Мастер диагностики и личный кабинет
                  </h2>
                </div>
              </div>

              <ul className="space-y-2.5 text-xs text-slate-700">
                {[
                  'Точный расчёт часов и реалистичности цели до даты экзамена',
                  'Индивидуальное распределение минут на Listening, Reading, Writing и Speaking',
                  'AI-оценка ваших эссе, аудиоответов и диалоги с Live Coach',
                  'Персональный журнал ошибок, карточки слов и Streak-прогресс',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Step Methodology */}
      <section className="space-y-4">
        <div>
          <p className="text-xs font-semibold text-[#FF4B3A] uppercase tracking-wider">
            Методика подготовки
          </p>
          <h2 className="text-2xl font-bold text-slate-900 mt-1">
            Как платформа строит ваш индивидуальный маршрут
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {steps.map((s) => {
            const Icon = s.icon;
            return (
              <div
                key={s.num}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 liquid-glass-interactive"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-slate-400">{s.num}</span>
                  <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center">
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
                <h3 className="text-base font-bold text-slate-900">{s.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{s.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Locked Features Showcase */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-blue-700 uppercase tracking-wider">
              Доступно после регистрации
            </p>
            <h2 className="text-2xl font-bold text-slate-900 mt-1">
              Рабочие студии и тренажёры платформы
            </h2>
          </div>
          <button
            type="button"
            disabled={signingIn}
            onClick={onSignIn}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF4B3A] hover:underline whitespace-nowrap cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            Войти, чтобы разблокировать все модули →
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {lockedModules.map((mod) => {
            const Icon = mod.icon;
            return (
              <div
                key={mod.title}
                className="bg-white border border-slate-200 rounded-2xl p-5 flex items-start justify-between gap-4 liquid-glass-interactive"
              >
                <div className="flex items-start gap-4 min-w-0">
                  <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${mod.accent}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="text-[11px] font-mono font-semibold text-slate-500">{mod.stat}</p>
                    <h3 className="text-base font-bold text-slate-900">{mod.title}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{mod.desc}</p>
                  </div>
                </div>
                <Lock className="w-4 h-4 text-slate-300 shrink-0 mt-1" aria-hidden="true" />
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="bg-slate-900 text-white rounded-3xl p-7 sm:p-9 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-xs font-semibold text-emerald-400 inline-flex items-center gap-1.5">
            <BookOpen className="w-4 h-4" />
            Готовы определить ваш точный уровень и стартовать?
          </p>
          <h2 className="text-2xl font-bold">
            Создайте профиль через Email, Google, Apple или GitHub за 2 минуты
          </h2>
          <p className="text-xs text-slate-300">
            Все персональные данные, черновики, аудио и расписание изолированы и привязаны исключительно к вашему аккаунту.
          </p>
        </div>
        <button
          type="button"
          disabled={signingIn}
          onClick={onSignIn}
          className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-[#FF4B3A] hover:bg-[#e84232] rounded-2xl whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          <span>{signingIn ? 'Авторизация…' : 'Войти и пройти диагностику'}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>
    </div>
  );
};
