import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  CreditCard,
  Crown,
  Gift,
  Globe2,
  Loader2,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Ticket,
  Zap,
} from 'lucide-react';
import type { PromoRedemptionResult, UserAccessState } from '../types/ielts';
import { authorizedFetch } from '../utils/apiFetch';
import {
  COUNTRIES_CATALOG,
  PAYMENT_METHODS_CATALOG,
  PLAN_CATALOG,
  computeAllCurrencyTotals,
  convertUsdToLocal,
  detectCountryFromClient,
  formatCurrencyAmount,
  getCountryByCurrency,
  getCountryConfig,
  getDefaultPaymentMethodIdForCountry,
  getFixedPlanPriceUsd,
  getPaymentMethodCatalogItem,
  getPeriodDisplayLabel,
  getTierDisplayLabel,
  type BillingPeriod,
  type CountryCode,
  type PaidSubscriptionTier,
} from '../utils/pricing';

interface VipUpgradePromptProps {
  featureTitle: string;
  featureDescription: string;
  highlights?: string[];
  onOpenPricing: () => void;
  compact?: boolean;
}

export const VipUpgradePrompt: React.FC<VipUpgradePromptProps> = ({
  featureTitle,
  featureDescription,
  highlights = [],
  onOpenPricing,
  compact = false,
}) => {
  return (
    <div
      className={`bg-white border border-slate-200 rounded-2xl ${
        compact ? 'p-5' : 'p-6 sm:p-8'
      } space-y-4`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
            <Crown className="w-4 h-4 text-[#FF4B3A]" />
            <span>VIP-функция платформы</span>
          </div>
          <h3 className={`${compact ? 'text-base' : 'text-xl'} font-semibold text-slate-900`}>
            {featureTitle}
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">{featureDescription}</p>
        </div>

        <button
          type="button"
          onClick={onOpenPricing}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#FF4B3A] hover:bg-[#e84232] rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Lock className="w-3.5 h-3.5" />
          Открыть VIP-доступ
        </button>
      </div>

      {highlights.length > 0 && (
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs text-slate-700">
          {highlights.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

interface SubscriptionPricingViewProps {
  access?: UserAccessState | null;
  onAccessUpdated: (nextAccess: UserAccessState) => void;
}

const VIP_BENEFITS = [
  {
    title: 'AI Coach · Живой голосовой наставник',
    desc: 'Интерактивный диалог на английском с анализом ошибок в реальном времени и выбором голоса и строгости.',
  },
  {
    title: 'Compare Both Engines (Двойная экспертиза)',
    desc: 'Параллельная оценка вашей работы двумя независимыми движками (Internal Examiner + External Gemini AI) с таблицей расхождений.',
  },
  {
    title: 'Эталоны Band 8.0+ и Model Answer',
    desc: 'Генерация улучшенных версий вашего эссе до Band 7.0+, Band 8.0+ Demo, Model Answer и контекстный ИИ-разбор грамматики.',
  },
  {
    title: 'Авто-извлечение словаря из черновиков',
    desc: 'Умный подбор сложных академических выражений из ваших текущих черновиков в интерактивную колоду карточек.',
  },
];

export const SubscriptionPricingView: React.FC<SubscriptionPricingViewProps> = ({
  access,
  onAccessUpdated,
}) => {
  const initialCountry = useMemo(
    () =>
      access?.countryCode
        ? getCountryConfig(access.countryCode).countryCode
        : detectCountryFromClient(),
    [access?.countryCode]
  );

  const [selectedCountry, setSelectedCountry] = useState<CountryCode>(initialCountry);
  const [selectedTier, setSelectedTier] = useState<PaidSubscriptionTier>('standard');
  const [selectedPeriod, setSelectedPeriod] = useState<BillingPeriod>('month');
  const [sprintDays, setSprintDays] = useState<number>(5);
  const [paymentMethodId, setPaymentMethodId] = useState<string>(() =>
    getDefaultPaymentMethodIdForCountry(initialCountry)
  );
  const [submitting, setSubmitting] = useState(false);
  const [savingCountry, setSavingCountry] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [redeemingPromo, setRedeemingPromo] = useState(false);
  const [promoFeedback, setPromoFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (access?.countryCode) {
      const nextCode = getCountryConfig(access.countryCode).countryCode;
      setSelectedCountry(nextCode);
    }
  }, [access?.countryCode]);

  // Keep period valid when switching tier
  useEffect(() => {
    const allowed = PLAN_CATALOG[selectedTier].allowedPeriods;
    if (!allowed.includes(selectedPeriod)) {
      setSelectedPeriod(PLAN_CATALOG[selectedTier].defaultPeriod);
    }
  }, [selectedTier, selectedPeriod]);

  const effectivePeriod = useMemo(() => {
    const allowed = PLAN_CATALOG[selectedTier].allowedPeriods;
    return allowed.includes(selectedPeriod)
      ? selectedPeriod
      : PLAN_CATALOG[selectedTier].defaultPeriod;
  }, [selectedTier, selectedPeriod]);

  const fixedPricing = useMemo(
    () =>
      getFixedPlanPriceUsd({
        tier: selectedTier,
        period: effectivePeriod,
        days: sprintDays,
      }),
    [selectedTier, effectivePeriod, sprintDays]
  );

  const countryCfg = useMemo(() => getCountryConfig(selectedCountry), [selectedCountry]);
  const selectedPaymentMethod = useMemo(
    () => getPaymentMethodCatalogItem(paymentMethodId),
    [paymentMethodId]
  );
  const paymentCurrencyCfg = useMemo(
    () => getCountryByCurrency(selectedPaymentMethod.currencyCode),
    [selectedPaymentMethod.currencyCode]
  );

  const displayLocalAmount = useMemo(
    () => convertUsdToLocal(fixedPricing.priceUsd, countryCfg),
    [fixedPricing.priceUsd, countryCfg]
  );
  const paymentLocalAmount = useMemo(
    () => convertUsdToLocal(fixedPricing.priceUsd, paymentCurrencyCfg),
    [fixedPricing.priceUsd, paymentCurrencyCfg]
  );
  const allCurrencies = useMemo(
    () => computeAllCurrencyTotals(fixedPricing.priceUsd),
    [fixedPricing.priceUsd]
  );

  const handleCountryChange = async (nextCode: CountryCode) => {
    setSelectedCountry(nextCode);
    setPaymentMethodId(getDefaultPaymentMethodIdForCountry(nextCode));
    setSavingCountry(true);
    try {
      const res = await authorizedFetch('/api/billing/country', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ countryCode: nextCode }),
      });
      if (res.ok) {
        const data = (await res.json()) as { access?: UserAccessState };
        if (data.access) onAccessUpdated(data.access);
      }
    } finally {
      setSavingCountry(false);
    }
  };

  const handleStartCheckout = async () => {
    setFeedback(null);
    setSubmitting(true);
    try {
      // Client sends ONLY planId, period, days (for sprint), and paymentMethodId.
      // Final price and currency are calculated strictly on the server.
      const res = await authorizedFetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId: selectedTier,
          period: effectivePeriod,
          days: effectivePeriod === 'days' ? sprintDays : undefined,
          paymentMethodId,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        alreadyFreeAdmin?: boolean;
        access?: UserAccessState;
        status?: string;
        externalPaymentId?: string;
        checkoutUrl?: string | null;
        message?: string;
        error?: string;
        quote?: {
          paymentAmountLocal: number;
          paymentCurrencyCode: string;
        };
      };
      if (!res.ok) {
        throw new Error(data.error || 'Не удалось создать платёжную сессию.');
      }
      if (data.access) {
        onAccessUpdated(data.access);
      }
      if (data.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }
      setFeedback({
        ok: Boolean(data.alreadyFreeAdmin),
        text:
          data.message ||
          `Создана заявка на оплату ${data.externalPaymentId ?? ''}. Ожидается подтверждение платёжного провайдера.`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Ошибка создания платежа.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRedeemPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = promoCodeInput.trim().toUpperCase();
    if (!cleaned || redeemingPromo) return;
    setPromoFeedback(null);
    setRedeemingPromo(true);
    try {
      const res = await authorizedFetch('/api/billing/redeem-promo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleaned }),
      });
      const data = (await res.json()) as Partial<PromoRedemptionResult> & { error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Не удалось активировать промокод.');
      }
      if (data.access) {
        onAccessUpdated(data.access);
      }
      setPromoCodeInput('');
      setPromoFeedback({
        ok: true,
        text:
          data.message ||
          `Промокод ${cleaned} успешно активирован! Все VIP-функции открыты.`,
      });
    } catch (err) {
      setPromoFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Ошибка активации промокода.',
      });
    } finally {
      setRedeemingPromo(false);
    }
  };

  const autoDetectedCountry = useMemo(() => detectCountryFromClient(), []);

  return (
    <div className="max-w-[1240px] mx-auto px-6 py-8 space-y-6">
      {/* Header + Auto Country & Display Currency Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF4B3A]">
            <Crown className="w-4 h-4" />
            <span>VIP-подписка · Тарифы и мультивалютный расчёт</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            Тарифы VIP-подготовки IELTS
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Подключитесь на несколько дней до экзамена, неделю, месяц или год. Страна используется для предпросмотра цен, а валюта списания определяется выбранным способом оплаты и подтверждается сервером.
          </p>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 shrink-0 min-w-[270px]">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <Globe2 className="w-3.5 h-3.5 text-blue-700" />
              Валюта предпросмотра
            </span>
            {savingCountry && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />}
          </div>
          <select
            value={selectedCountry}
            onChange={(e) => void handleCountryChange(e.target.value as CountryCode)}
            aria-label="Выбор страны и валюты предпросмотра"
            className="w-full px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg"
          >
            {COUNTRIES_CATALOG.map((c) => (
              <option key={c.countryCode} value={c.countryCode}>
                {c.countryNameRu} ({c.currencyCode} · {c.currencyNameRu})
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-500">
            Автоопределение браузера: {getCountryConfig(autoDetectedCountry).countryNameRu} (
            {getCountryConfig(autoDetectedCountry).currencyCode})
          </p>
        </div>
      </div>

      {/* Current Subscription / Free Admin Access Status */}
      {access?.isFreeAdminAccess ? (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-emerald-950">
                {access.isAdmin
                  ? 'Бесплатный доступ Администратора активен'
                  : 'Бесплатный доступ Менеджера активен'}
              </p>
              <p className="text-xs text-emerald-800 mt-0.5">
                Оплата не требуется — все VIP-функции платформы ({access.email}) полностью разблокированы. Вы можете посмотреть актуальные тарифы и конвертацию валют ниже.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold text-emerald-800 whitespace-nowrap">
            VIP · БЕЗ ОПЛАТЫ
          </span>
        </div>
      ) : access?.hasVipAccess ? (
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            {access.subscription.status === 'gifted' ? (
              <Gift className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="text-sm font-bold text-slate-900">
                Активен тариф: {getTierDisplayLabel(access.subscription.tier)}
                {access.subscription.status === 'gifted' ? ' (Подарок от администратора)' : ''}
              </p>
              <p className="text-xs text-slate-700 mt-0.5 font-mono tabular-nums">
                Осталось дней: {access.subscription.daysLeft ?? '—'} · Действует до{' '}
                {access.subscription.expiresAt
                  ? new Date(access.subscription.expiresAt).toLocaleDateString('ru-RU')
                  : '—'}
              </p>
              {access.subscription.giftNote && (
                <p className="text-xs text-blue-900 mt-1">
                  {access.subscription.status === 'gifted'
                    ? `Комментарий к подарку: «${access.subscription.giftNote}»`
                    : `Основание: ${access.subscription.giftNote}`}
                </p>
              )}
            </div>
          </div>
          <span className="text-xs font-semibold text-blue-800 whitespace-nowrap">
            Можно продлить в любое время
          </span>
        </div>
      ) : null}

      {/* Quick Promo Code Activation */}
      <form
        onSubmit={(e) => void handleRedeemPromo(e)}
        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 max-w-xl">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Ticket className="w-4 h-4 text-[#FF4B3A]" />
              Есть промокод? Мгновенная активация VIP
            </h2>
            <p className="text-xs text-slate-600">
              Введите промокод от администратора или партнёра, чтобы сразу открыть VIP-доступ без оплаты (или продлить текущий тариф).
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0 lg:min-w-[420px]">
            <input
              type="text"
              value={promoCodeInput}
              onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
              placeholder="Например: VIP-7K4M-9P2Q"
              aria-label="Промокод VIP"
              maxLength={32}
              className="flex-1 px-3.5 py-2.5 text-sm font-mono font-semibold tracking-wider uppercase text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#FF4B3A]"
            />
            <button
              type="submit"
              disabled={redeemingPromo || promoCodeInput.trim().length < 4}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {redeemingPromo ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Проверка…
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Активировать промокод
                </>
              )}
            </button>
          </div>
        </div>

        {promoFeedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-medium ${
              promoFeedback.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {promoFeedback.text}
          </div>
        )}
      </form>

      {/* VIP Features Showcase */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#FF4B3A]" />
            Что открывает VIP-подписка
          </h2>
          <span className="text-xs text-slate-500">Доступ сразу после подтверждения оплаты или промокода</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {VIP_BENEFITS.map((item) => (
            <div key={item.title} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <p className="text-xs font-bold text-slate-900">{item.title}</p>
              <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Tier Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {(['sprint', 'standard', 'pro'] as PaidSubscriptionTier[]).map((tierKey) => {
          const def = PLAN_CATALOG[tierKey];
          const isSelected = selectedTier === tierKey;
          const previewPrice = getFixedPlanPriceUsd({
            tier: tierKey,
            period: def.defaultPeriod,
            days: tierKey === 'sprint' ? sprintDays : undefined,
          });
          const previewLocal = convertUsdToLocal(previewPrice.priceUsd, countryCfg);

          return (
            <div
              key={tierKey}
              onClick={() => setSelectedTier(tierKey)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedTier(tierKey);
                }
              }}
              className={`rounded-2xl p-6 border transition-all cursor-pointer flex flex-col justify-between gap-5 bg-white ${
                isSelected
                  ? 'border-[#FF4B3A] ring-2 ring-[#FF4B3A]/20'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                      {def.badgeRu}
                    </p>
                    <h3 className="text-xl font-bold text-slate-900 mt-0.5">{def.nameRu}</h3>
                  </div>
                  {tierKey === 'sprint' ? (
                    <Zap className="w-5 h-5 text-amber-600 shrink-0" />
                  ) : tierKey === 'pro' ? (
                    <Crown className="w-5 h-5 text-[#FF4B3A] shrink-0" />
                  ) : (
                    <Sparkles className="w-5 h-5 text-blue-700 shrink-0" />
                  )}
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{def.taglineRu}</p>

                <div className="pt-2 border-t border-slate-100">
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    {formatCurrencyAmount(previewLocal, countryCfg.currencyCode)}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                    ${previewPrice.priceUsd.toFixed(2)} USD ·{' '}
                    {getPeriodDisplayLabel(def.defaultPeriod, sprintDays)}
                  </p>
                </div>

                <ul className="space-y-2 text-xs text-slate-700">
                  {def.featuresRu.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-2">
                <span
                  className={`block w-full text-center py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                    isSelected
                      ? 'bg-[#FF4B3A] text-white'
                      : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                  }`}
                >
                  {isSelected ? 'Выбран для оформления' : 'Выбрать тариф'}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Interactive Configurator: Duration + Payment Method + All Currencies Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Plan Duration & Payment Method Selector */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-blue-700" />
                Настройка срока и способа оплаты: {getTierDisplayLabel(selectedTier)}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Стоимость фиксирована тарифом. Валюта списания зависит от выбранного способа оплаты.
              </p>
            </div>
          </div>

          {selectedTier === 'sprint' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <CalendarClock className="w-4 h-4 text-amber-600" />
                  Сколько дней до экзамена?
                </label>
                <span className="font-mono tabular-nums font-bold text-slate-900">
                  {sprintDays} дн.
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {[3, 5, 7, 10, 14].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSprintDays(d)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer font-mono tabular-nums ${
                      sprintDays === d
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {d} дн.
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={1}
                max={30}
                value={sprintDays}
                onChange={(e) => setSprintDays(Number(e.target.value))}
                className="w-full accent-[#FF4B3A]"
              />
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-slate-800">Период подписки</p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'week', label: 'На неделю', sub: '7 дней' },
                    { id: 'month', label: 'На месяц', sub: '30 дней' },
                    { id: 'year', label: 'На год', sub: '365 дней · выгодно' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPeriod(p.id)}
                    className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                      effectivePeriod === p.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span className="block text-xs font-bold">{p.label}</span>
                    <span
                      className={`block text-[11px] mt-0.5 ${
                        effectivePeriod === p.id ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {p.sub}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Payment Method Selector */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <label
              htmlFor="payment-method-select"
              className="text-xs font-semibold text-slate-800 flex items-center gap-1.5"
            >
              <CreditCard className="w-4 h-4 text-blue-700" />
              Способ оплаты (определяет валюту списания)
            </label>
            <select
              id="payment-method-select"
              value={paymentMethodId}
              onChange={(e) => setPaymentMethodId(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl"
            >
              {PAYMENT_METHODS_CATALOG.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.labelRu}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500">
              {selectedPaymentMethod.descriptionRu} · Предпросмотр в выбранной стране:{' '}
              {formatCurrencyAmount(displayLocalAmount, countryCfg.currencyCode)}
            </p>
          </div>

          {/* Primary Total Summary & Checkout Button */}
          <div className="p-4 rounded-xl bg-slate-900 text-white space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <p className="text-xs text-slate-300">
                  К оплате ({selectedPaymentMethod.currencyCode})
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums mt-0.5">
                  {formatCurrencyAmount(paymentLocalAmount, paymentCurrencyCfg.currencyCode)}
                </p>
                <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                  Тариф: ${fixedPricing.priceUsd.toFixed(2)} USD
                </p>
              </div>
              <div className="text-right text-xs text-slate-300 font-mono tabular-nums">
                <p>{getTierDisplayLabel(selectedTier)}</p>
                <p>{fixedPricing.durationDays} дн.</p>
              </div>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleStartCheckout()}
              className="w-full py-2.5 px-4 text-xs font-bold text-white bg-[#FF4B3A] hover:bg-[#e84232] rounded-xl transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Создание платёжной сессии…
                </>
              ) : access?.isFreeAdminAccess ? (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  Доступ уже открыт бесплатно (Админ)
                </>
              ) : (
                <>
                  <Crown className="w-4 h-4" />
                  Перейти к оплате ·{' '}
                  {formatCurrencyAmount(paymentLocalAmount, paymentCurrencyCfg.currencyCode)}
                </>
              )}
            </button>
          </div>

          {feedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs font-medium ${
                feedback.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {feedback.text}
            </div>
          )}
        </div>

        {/* Right: All Currencies Conversion Board */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Стоимость по всем валютам
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Пересчёт тарифа «{getTierDisplayLabel(selectedTier)}» ({fixedPricing.durationDays} дн.) по серверным курсам.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums font-bold text-blue-700 whitespace-nowrap">
              ${fixedPricing.priceUsd.toFixed(2)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {allCurrencies.map((item) => {
              const isCurrent = item.countryCode === selectedCountry;
              return (
                <button
                  key={item.countryCode}
                  type="button"
                  onClick={() => void handleCountryChange(item.countryCode)}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                    isCurrent
                      ? 'bg-blue-50/70 border-blue-300'
                      : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100/70'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {item.countryNameRu}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {item.currencyCode} · {item.currencyNameRu}
                    </p>
                  </div>
                  <span
                    className={`text-sm font-bold font-mono tabular-nums shrink-0 ${
                      isCurrent ? 'text-blue-800' : 'text-slate-900'
                    }`}
                  >
                    {item.formatted}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
