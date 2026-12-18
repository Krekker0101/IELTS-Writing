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
import { useTranslation } from 'react-i18next';
import { getIntlLocale } from '../i18n';
import type {
  PromoRedemptionResult,
  PublicPlanCatalogItem,
  UserAccessState,
} from '../types/ielts';
import { authorizedFetch } from '../utils/apiFetch';
import { trackFunnelEvent } from '../utils/funnelClient';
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
  const { t } = useTranslation();

  return (
    <div
      className={`bg-white border border-slate-200 rounded-2xl ${
        compact ? 'p-5' : 'p-6 sm:p-8'
      } space-y-4`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
            <Crown className="w-4 h-4 text-amber-700" />
            <span>{t('pricing.vipPromptTag')}</span>
          </div>
          <h3 className={`${compact ? 'text-base' : 'text-xl'} font-semibold text-slate-900`}>
            {featureTitle}
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">{featureDescription}</p>
        </div>

        <button
          type="button"
          onClick={onOpenPricing}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Lock className="w-3.5 h-3.5" />
          {t('pricing.vipPromptBtn')}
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
  examDate?: string | null;
  onAccessUpdated: (nextAccess: UserAccessState) => void;
}

export const SubscriptionPricingView: React.FC<SubscriptionPricingViewProps> = ({
  access,
  examDate,
  onAccessUpdated,
}) => {
  const { t, i18n } = useTranslation();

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
  const [serverPlans, setServerPlans] = useState<PublicPlanCatalogItem[] | null>(null);
  const [plansExamDateUsed, setPlansExamDateUsed] = useState<string | null>(null);
  const [sprintDaysInitialized, setSprintDaysInitialized] = useState(false);
  const [paymentMethodId, setPaymentMethodId] = useState<string>(() =>
    getDefaultPaymentMethodIdForCountry(initialCountry)
  );
  const [submitting, setSubmitting] = useState(false);
  const [savingCountry, setSavingCountry] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [redeemingPromo, setRedeemingPromo] = useState(false);
  const [promoFeedback, setPromoFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const vipBenefits = useMemo(
    () =>
      t('pricing.vipBenefits', { returnObjects: true }) as Array<{
        title: string;
        desc: string;
      }>,
    [t]
  );

  useEffect(() => {
    void trackFunnelEvent('paywall_view', {
      source: 'subscription_pricing',
      oncePerSession: false,
      metadata: { currentPlan: access?.subscription.tier ?? 'free' },
    });
  }, []);

  useEffect(() => {
    let active = true;
    const qs = examDate ? `?examDate=${encodeURIComponent(examDate)}` : '';
    authorizedFetch(`/api/billing/plans${qs}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { plans?: PublicPlanCatalogItem[]; examDateUsed?: string | null } | null) => {
        if (!active || !data?.plans) return;
        setServerPlans(data.plans);
        setPlansExamDateUsed(data.examDateUsed ?? null);
        const sprintItem = data.plans.find((p) => p.id === 'sprint');
        if (!sprintDaysInitialized && sprintItem?.recommendedDays) {
          setSprintDays(sprintItem.recommendedDays);
          setSprintDaysInitialized(true);
        }
      })
      .catch(() => {
        // Fallback uses local catalog defaults if network momentarily fails
      });
    return () => {
      active = false;
    };
  }, [examDate, sprintDaysInitialized]);

  useEffect(() => {
    if (access?.countryCode) {
      const nextCode = getCountryConfig(access.countryCode).countryCode;
      setSelectedCountry(nextCode);
    }
  }, [access?.countryCode]);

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
    [fixedPricing.priceUsd, i18n.language]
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
      };
      if (!res.ok) {
        throw new Error(data.error || t('pricing.checkoutErrDefault'));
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
          t('pricing.checkoutCreatedMsg', { id: data.externalPaymentId ?? '' }),
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : t('pricing.checkoutErrFallback'),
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
        throw new Error(data.error || t('pricing.promoErrDefault'));
      }
      if (data.access) {
        onAccessUpdated(data.access);
      }
      setPromoCodeInput('');
      setPromoFeedback({
        ok: true,
        text: data.message || t('pricing.promoSuccessDefault', { code: cleaned }),
      });
    } catch (err) {
      setPromoFeedback({
        ok: false,
        text: err instanceof Error ? err.message : t('pricing.promoErrFallback'),
      });
    } finally {
      setRedeemingPromo(false);
    }
  };

  const autoDetectedCountry = useMemo(() => detectCountryFromClient(), []);
  const autoDetectedCountryCfg = getCountryConfig(autoDetectedCountry);

  const defaultPlansFallback = useMemo<PublicPlanCatalogItem[]>(() => {
    const freeFeatures = t('pricing.freeFeatures', { returnObjects: true }) as string[];
    const standardFeatures = t('pricing.features.standard', { returnObjects: true }) as string[];
    const sprintFeatures = t('pricing.features.sprint', { returnObjects: true }) as string[];
    const sprintUsd = Number(Math.max(1.5, 0.9 * sprintDays).toFixed(2));
    return [
      {
        id: 'free',
        isPaid: false,
        hidden: false,
        displayOrder: 1,
        nameRu: t('pricing.freeTierName'),
        taglineRu: t('pricing.freeTierTagline'),
        badgeRu: t('pricing.freeTierBadge'),
        audienceRu: t('pricing.freeTierBadge'),
        examDateDriven: false,
        recommendedDays: null,
        examDateUsed: null,
        daysUntilExamRaw: null,
        defaultPeriod: null,
        allowedPeriods: [],
        usdPerDay: null,
        pricesUsd: {},
        previewUsd: 0,
        previewLocal: 0,
        previewCurrencyCode: countryCfg.currencyCode,
        previewFormatted: formatCurrencyAmount(0, countryCfg.currencyCode),
        featuresRu: freeFeatures,
        limits: {
          compareEngines: false,
          externalEssayVersions: false,
          contextualGrammar: false,
          liveVoiceCoach: false,
          flashcardsFromDrafts: false,
          priorityExternalModel: false,
          dailyExternalAiRequests: 10,
          dailyEssayChecks: 5,
          dailyLiveCoachMinutes: 0,
          maxEssayWordsTask1: 350,
          maxEssayWordsTask2: 450,
        },
      },
      {
        id: 'standard',
        isPaid: true,
        hidden: false,
        displayOrder: 2,
        nameRu: t('pricing.standardName'),
        taglineRu: t('pricing.standardTagline'),
        badgeRu: t('pricing.standardBadge'),
        audienceRu: t('pricing.standardBadge'),
        examDateDriven: false,
        recommendedDays: null,
        examDateUsed: null,
        daysUntilExamRaw: null,
        defaultPeriod: 'month',
        allowedPeriods: ['week', 'month', 'year'],
        usdPerDay: null,
        pricesUsd: { week: 5.9, month: 16.9, year: 129 },
        previewUsd: 16.9,
        previewLocal: convertUsdToLocal(16.9, countryCfg),
        previewCurrencyCode: countryCfg.currencyCode,
        previewFormatted: formatCurrencyAmount(
          convertUsdToLocal(16.9, countryCfg),
          countryCfg.currencyCode
        ),
        featuresRu: standardFeatures,
        limits: {
          compareEngines: true,
          externalEssayVersions: true,
          contextualGrammar: true,
          liveVoiceCoach: true,
          flashcardsFromDrafts: true,
          priorityExternalModel: false,
          dailyExternalAiRequests: 120,
          dailyEssayChecks: 60,
          dailyLiveCoachMinutes: 30,
          maxEssayWordsTask1: 450,
          maxEssayWordsTask2: 500,
        },
      },
      {
        id: 'sprint',
        isPaid: true,
        hidden: false,
        displayOrder: 3,
        nameRu: t('pricing.sprintName'),
        taglineRu: t('pricing.sprintTagline'),
        badgeRu: t('pricing.sprintBadge'),
        audienceRu: t('pricing.sprintBadge'),
        examDateDriven: true,
        recommendedDays: sprintDays,
        examDateUsed: examDate ?? null,
        daysUntilExamRaw: null,
        defaultPeriod: 'days',
        allowedPeriods: ['days'],
        usdPerDay: 0.9,
        pricesUsd: {},
        previewUsd: sprintUsd,
        previewLocal: convertUsdToLocal(sprintUsd, countryCfg),
        previewCurrencyCode: countryCfg.currencyCode,
        previewFormatted: formatCurrencyAmount(
          convertUsdToLocal(sprintUsd, countryCfg),
          countryCfg.currencyCode
        ),
        featuresRu: sprintFeatures,
        limits: {
          compareEngines: true,
          externalEssayVersions: true,
          contextualGrammar: true,
          liveVoiceCoach: true,
          flashcardsFromDrafts: true,
          priorityExternalModel: false,
          dailyExternalAiRequests: 60,
          dailyEssayChecks: 25,
          dailyLiveCoachMinutes: 15,
          maxEssayWordsTask1: 400,
          maxEssayWordsTask2: 450,
        },
      },
    ];
  }, [countryCfg, examDate, sprintDays, t]);

  const localizePlanDisplay = (planItem: PublicPlanCatalogItem) => {
    if (i18n.language !== 'en') {
      return {
        name: planItem.nameRu,
        tagline: planItem.taglineRu,
        badge: planItem.badgeRu,
        features: planItem.featuresRu,
      };
    }
    if (planItem.id === 'free') {
      const f = t('pricing.freeFeatures', { returnObjects: true });
      return {
        name: t('pricing.freeTierName'),
        tagline: t('pricing.freeTierTagline'),
        badge: t('pricing.freeTierBadge'),
        features: Array.isArray(f) ? (f as string[]) : planItem.featuresRu,
      };
    }
    const key = planItem.id as PaidSubscriptionTier;
    const f = t(`pricing.features.${key}`, { returnObjects: true });
    return {
      name: t(`pricing.${key}Name`, { defaultValue: planItem.nameRu }),
      tagline: t(`pricing.${key}Tagline`, { defaultValue: planItem.taglineRu }),
      badge: t(`pricing.${key}Badge`, { defaultValue: planItem.badgeRu }),
      features: Array.isArray(f) ? (f as string[]) : planItem.featuresRu,
    };
  };

  return (
    <div className="max-w-[1240px] mx-auto px-3.5 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header + Auto Country & Display Currency Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
            <Crown className="w-4 h-4 text-amber-700" />
            <span>{t('pricing.pageKicker')}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            {t('pricing.pageTitle')}
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">{t('pricing.pageSubtitle')}</p>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 shrink-0 min-w-[270px]">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <Globe2 className="w-3.5 h-3.5 text-blue-700" />
              {t('pricing.previewCurrencyTitle')}
            </span>
            {savingCountry && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />}
          </div>
          <select
            value={selectedCountry}
            onChange={(e) => void handleCountryChange(e.target.value as CountryCode)}
            aria-label={t('pricing.previewCurrencyAria')}
            className="w-full px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg"
          >
            {COUNTRIES_CATALOG.map((c) => (
              <option key={c.countryCode} value={c.countryCode}>
                {t(`pricing.countries.${c.countryCode}`, { defaultValue: c.countryNameRu })} (
                {c.currencyCode} ·{' '}
                {t(`pricing.currencies.${c.currencyCode}`, { defaultValue: c.currencyNameRu })})
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-500">
            {t('pricing.browserAutoDetect', {
              country: t(`pricing.countries.${autoDetectedCountry}`, {
                defaultValue: autoDetectedCountryCfg.countryNameRu,
              }),
              currency: autoDetectedCountryCfg.currencyCode,
            })}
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
                {access.isAdmin ? t('pricing.adminFreeTitle') : t('pricing.managerFreeTitle')}
              </p>
              <p className="text-xs text-emerald-800 mt-0.5">
                {t('pricing.staffFreeDesc', { email: access.email })}
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold text-emerald-800 whitespace-nowrap">
            {t('pricing.staffFreeBadge')}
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
                {t('pricing.activePlanLine', {
                  tier: getTierDisplayLabel(access.subscription.tier),
                  gift: access.subscription.status === 'gifted' ? t('pricing.giftTag') : '',
                })}
              </p>
              <p className="text-xs text-slate-700 mt-0.5 font-mono tabular-nums">
                {t('pricing.daysLeftAndUntil', {
                  days: access.subscription.daysLeft ?? '—',
                  date: access.subscription.expiresAt
                    ? new Date(access.subscription.expiresAt).toLocaleDateString(
                        getIntlLocale(i18n.language)
                      )
                    : '—',
                })}
              </p>
              {access.subscription.giftNote && (
                <p className="text-xs text-blue-900 mt-1">
                  {access.subscription.status === 'gifted'
                    ? t('pricing.giftComment', { note: access.subscription.giftNote })
                    : t('pricing.giftBasis', { note: access.subscription.giftNote })}
                </p>
              )}
            </div>
          </div>
          <span className="text-xs font-semibold text-blue-800 whitespace-nowrap">
            {t('pricing.canExtendAnytime')}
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
              {t('pricing.promoTitle')}
            </h2>
            <p className="text-xs text-slate-600">{t('pricing.promoSubtitle')}</p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0 lg:min-w-[420px]">
            <input
              type="text"
              value={promoCodeInput}
              onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
              placeholder={t('pricing.promoPlaceholder')}
              aria-label={t('pricing.promoAria')}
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
                  {t('pricing.promoChecking')}
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  {t('pricing.promoSubmit')}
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
            {t('pricing.vipBenefitsTitle')}
          </h2>
          <span className="text-xs text-slate-500">{t('pricing.vipBenefitsNote')}</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {vipBenefits.map((item) => (
            <div key={item.title} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <p className="text-xs font-bold text-slate-900">{item.title}</p>
              <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Server-Driven Tier Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {(serverPlans ?? defaultPlansFallback)
          .filter((item) => !item.hidden)
          .map((planItem) => {
            const loc = localizePlanDisplay(planItem);

            if (!planItem.isPaid || planItem.id === 'free') {
              const isFreeCurrent = !access?.hasVipAccess;
              return (
                <div
                  key={planItem.id}
                  className="rounded-2xl p-6 border border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                          {loc.badge}
                        </p>
                        <h3 className="text-xl font-bold text-slate-900 mt-0.5">{loc.name}</h3>
                      </div>
                      <ShieldCheck className="w-5 h-5 text-slate-500 shrink-0" />
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">{loc.tagline}</p>

                    <div className="pt-2 border-t border-slate-200/80">
                      <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                        {formatCurrencyAmount(0, countryCfg.currencyCode)}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                        {t('pricing.freeUsdZero')}
                      </p>
                    </div>

                    <ul className="space-y-2 text-xs text-slate-700">
                      {loc.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-2">
                    <span className="block w-full text-center py-2.5 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700">
                      {isFreeCurrent ? t('pricing.freeCurrentBtn') : t('pricing.freeDefaultBtn')}
                    </span>
                  </div>
                </div>
              );
            }

            const paidKey = planItem.id as PaidSubscriptionTier;
            const isSelected = selectedTier === paidKey;
            const activeDays = paidKey === 'sprint' ? sprintDays : undefined;
            const defaultPeriodForCard = planItem.defaultPeriod ?? PLAN_CATALOG[paidKey].defaultPeriod;
            const previewPrice = getFixedPlanPriceUsd({
              tier: paidKey,
              period: defaultPeriodForCard,
              days: activeDays,
            });
            const previewLocal = convertUsdToLocal(previewPrice.priceUsd, countryCfg);

            return (
              <div
                key={planItem.id}
                onClick={() => {
                  setSelectedTier(paidKey);
                  if (paidKey === 'sprint' && planItem.recommendedDays) {
                    setSprintDays(planItem.recommendedDays);
                  }
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedTier(paidKey);
                  }
                }}
                className={`rounded-2xl p-6 border transition-all cursor-pointer flex flex-col justify-between gap-5 bg-white ${
                  isSelected
                    ? 'border-[var(--color-action)] ring-2 ring-[var(--color-action)]/20'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide">
                        {loc.badge}
                      </p>
                      <h3 className="text-xl font-bold text-slate-900 mt-0.5">{loc.name}</h3>
                    </div>
                    {paidKey === 'sprint' ? (
                      <Zap className="w-5 h-5 text-amber-600 shrink-0" />
                    ) : (
                      <Crown className="w-5 h-5 text-amber-700 shrink-0" />
                    )}
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">{loc.tagline}</p>

                  {paidKey === 'sprint' && (plansExamDateUsed || planItem.examDateUsed) && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900 font-mono tabular-nums">
                      {t('pricing.sprintExamHint', {
                        date: plansExamDateUsed ?? planItem.examDateUsed,
                      })}{' '}
                      <strong>
                        {t('common.daysShort', { count: planItem.recommendedDays ?? sprintDays })}
                      </strong>
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-100">
                    <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                      {formatCurrencyAmount(previewLocal, countryCfg.currencyCode)}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                      ${previewPrice.priceUsd.toFixed(2)} USD ·{' '}
                      {getPeriodDisplayLabel(defaultPeriodForCard, sprintDays)}
                    </p>
                  </div>

                  <ul className="space-y-2 text-xs text-slate-700">
                    {loc.features.map((feat) => (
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
                        ? 'bg-[var(--color-action)] text-white'
                        : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                    }`}
                  >
                    {isSelected ? t('pricing.selectedBtn') : t('pricing.selectBtn')}
                  </span>
                </div>
              </div>
            );
          })}
      </div>

      {/* Interactive Configurator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-blue-700" />
                {t('pricing.configTitle', { tier: getTierDisplayLabel(selectedTier) })}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">{t('pricing.configSubtitle')}</p>
            </div>
          </div>

          {selectedTier === 'sprint' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <CalendarClock className="w-4 h-4 text-amber-600" />
                  {t('pricing.howManyDaysLabel')}
                </label>
                <span className="font-mono tabular-nums font-bold text-slate-900">
                  {t('common.daysShort', { count: sprintDays })}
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
                    {t('common.daysShort', { count: d })}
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
              <p className="text-xs font-semibold text-slate-800">{t('pricing.subPeriodLabel')}</p>
              <div className="grid grid-cols-3 gap-2">
                {(['week', 'month', 'year'] as const).map((pid) => (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => setSelectedPeriod(pid)}
                    className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                      effectivePeriod === pid
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span className="block text-xs font-bold">
                      {t(`pricing.periodOptions.${pid}.label`)}
                    </span>
                    <span
                      className={`block text-[11px] mt-0.5 ${
                        effectivePeriod === pid ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {t(`pricing.periodOptions.${pid}.sub`)}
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
              {t('pricing.paymentMethodSelectLabel')}
            </label>
            <select
              id="payment-method-select"
              value={paymentMethodId}
              onChange={(e) => setPaymentMethodId(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl"
            >
              {PAYMENT_METHODS_CATALOG.map((m) => (
                <option key={m.id} value={m.id}>
                  {t(`pricing.paymentMethods.${m.id}.label`, { defaultValue: m.labelRu })}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500">
              {t(`pricing.paymentMethods.${selectedPaymentMethod.id}.desc`, {
                defaultValue: selectedPaymentMethod.descriptionRu,
              })}{' '}
              · {t('pricing.previewCountryPriceNote')}{' '}
              {formatCurrencyAmount(displayLocalAmount, countryCfg.currencyCode)}
            </p>
          </div>

          {/* Primary Total Summary & Checkout Button */}
          <div className="p-4 rounded-xl bg-slate-900 text-white space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <p className="text-xs text-slate-300">
                  {t('pricing.toPayLabel', { currency: selectedPaymentMethod.currencyCode })}
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums mt-0.5">
                  {formatCurrencyAmount(paymentLocalAmount, paymentCurrencyCfg.currencyCode)}
                </p>
                <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                  {t('pricing.tariffUsdLabel', { usd: fixedPricing.priceUsd.toFixed(2) })}
                </p>
              </div>
              <div className="text-right text-xs text-slate-300 font-mono tabular-nums">
                <p>{getTierDisplayLabel(selectedTier)}</p>
                <p>{t('common.daysShort', { count: fixedPricing.durationDays })}</p>
              </div>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleStartCheckout()}
              className="w-full py-2.5 px-4 text-xs font-bold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-xl transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {t('pricing.creatingSessionBtn')}
                </>
              ) : access?.isFreeAdminAccess ? (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  {t('pricing.adminAlreadyOpenBtn')}
                </>
              ) : (
                <>
                  <Crown className="w-4 h-4 text-amber-200" />
                  {t('pricing.proceedToPayBtn', {
                    amount: formatCurrencyAmount(paymentLocalAmount, paymentCurrencyCfg.currencyCode),
                  })}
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
                {t('pricing.allCurrenciesTitle')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t('pricing.allCurrenciesSubtitle', {
                  tier: getTierDisplayLabel(selectedTier),
                  days: fixedPricing.durationDays,
                })}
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
                      {t(`pricing.countries.${item.countryCode}`, {
                        defaultValue: item.countryNameRu,
                      })}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {item.currencyCode} ·{' '}
                      {t(`pricing.currencies.${item.currencyCode}`, {
                        defaultValue: item.currencyNameRu,
                      })}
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
