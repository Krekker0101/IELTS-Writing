import type { PlanLimits, SubscriptionPlanId } from '../../src/types/ielts.ts';
import {
  COUNTRIES_CATALOG,
  PLAN_CATALOG,
  convertUsdToLocal,
  formatCurrencyAmount,
  getCountryByCurrency,
  getCountryConfig,
  resolveDurationDays,
  type BillingPeriod,
  type CountryCode,
  type CountryCurrencyConfig,
  type CurrencyCode,
  type MultiCurrencyQuoteItem,
  type PaidSubscriptionTier,
} from '../../src/utils/pricing.ts';

export interface ServerPlanPricingSpec {
  id: PaidSubscriptionTier;
  priority: number;
  defaultPeriod: BillingPeriod;
  allowedPeriods: BillingPeriod[];
  /** Fixed USD price per day for 'sprint' (period === 'days') */
  usdPerDay?: number;
  /** Fixed USD prices by billing period */
  pricesUsd: Partial<Record<Exclude<BillingPeriod, 'days'>, number>>;
}

/**
 * Single authoritative server-side pricing configuration.
 * Edit prices or limits here without modifying checkout or billing logic.
 */
export const SERVER_PLAN_PRICING: Record<PaidSubscriptionTier, ServerPlanPricingSpec> = {
  sprint: {
    id: 'sprint',
    priority: 1,
    defaultPeriod: 'days',
    allowedPeriods: ['days'],
    usdPerDay: 0.9,
    pricesUsd: {},
  },
  standard: {
    id: 'standard',
    priority: 2,
    defaultPeriod: 'month',
    allowedPeriods: ['week', 'month', 'year'],
    pricesUsd: {
      week: 5.9,
      month: 16.9,
      year: 129.0,
    },
  },
  pro: {
    id: 'pro',
    priority: 3,
    defaultPeriod: 'month',
    allowedPeriods: ['week', 'month', 'year'],
    pricesUsd: {
      week: 9.9,
      month: 29.9,
      year: 229.0,
    },
  },
};

export const PLAN_PRIORITY: Record<SubscriptionPlanId, number> = {
  free: 0,
  sprint: 1,
  standard: 2,
  pro: 3,
  staff: 4,
};

export const PLAN_LIMITS: Record<SubscriptionPlanId, PlanLimits> = {
  free: {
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
  sprint: {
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
  standard: {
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
  pro: {
    compareEngines: true,
    externalEssayVersions: true,
    contextualGrammar: true,
    liveVoiceCoach: true,
    flashcardsFromDrafts: true,
    priorityExternalModel: true,
    dailyExternalAiRequests: 350,
    dailyEssayChecks: 200,
    dailyLiveCoachMinutes: 90,
    maxEssayWordsTask1: 500,
    maxEssayWordsTask2: 650,
  },
  staff: {
    compareEngines: true,
    externalEssayVersions: true,
    contextualGrammar: true,
    liveVoiceCoach: true,
    flashcardsFromDrafts: true,
    priorityExternalModel: true,
    dailyExternalAiRequests: 10_000,
    dailyEssayChecks: 10_000,
    dailyLiveCoachMinutes: 10_000,
    maxEssayWordsTask1: 1_200,
    maxEssayWordsTask2: 1_500,
  },
};

export interface PaymentMethodDefinition {
  id: string;
  labelRu: string;
  descriptionRu: string;
  currencyCode: CurrencyCode;
  supportedCountries: CountryCode[];
}

/**
 * Payment currency during checkout is derived strictly from the selected payment method,
 * never from a client-editable amount or arbitrary currency override.
 */
export const PAYMENT_METHODS: PaymentMethodDefinition[] = [
  {
    id: 'tjs_local',
    labelRu: 'Корти Милли / Alif / DC (TJS)',
    descriptionRu: 'Оплата в сомони Таджикистана (TJS)',
    currencyCode: 'TJS',
    supportedCountries: ['TJ'],
  },
  {
    id: 'card_usd',
    labelRu: 'Международная карта Visa / Mastercard (USD)',
    descriptionRu: 'Списание в долларах США (USD)',
    currencyCode: 'USD',
    supportedCountries: ['US', 'TJ', 'UZ', 'KZ', 'KG', 'TR', 'AE', 'EU', 'GB', 'RU'],
  },
  {
    id: 'card_eur',
    labelRu: 'SEPA / Visa / Mastercard (EUR)',
    descriptionRu: 'Списание в евро (EUR)',
    currencyCode: 'EUR',
    supportedCountries: ['EU'],
  },
  {
    id: 'rub_card',
    labelRu: 'Банковская карта МИР / СБП (RUB)',
    descriptionRu: 'Оплата в российских рублях (RUB)',
    currencyCode: 'RUB',
    supportedCountries: ['RU'],
  },
  {
    id: 'uzs_card',
    labelRu: 'Uzcard / Humo (UZS)',
    descriptionRu: 'Оплата в узбекистанских сумах (UZS)',
    currencyCode: 'UZS',
    supportedCountries: ['UZ'],
  },
  {
    id: 'kzt_card',
    labelRu: 'Kaspi / Карта РК (KZT)',
    descriptionRu: 'Оплата в казахстанских тенге (KZT)',
    currencyCode: 'KZT',
    supportedCountries: ['KZ'],
  },
  {
    id: 'kgs_card',
    labelRu: 'Элкарт / MBank (KGS)',
    descriptionRu: 'Оплата в кыргызских сомах (KGS)',
    currencyCode: 'KGS',
    supportedCountries: ['KG'],
  },
  {
    id: 'gbp_card',
    labelRu: 'UK Debit / Credit Card (GBP)',
    descriptionRu: 'Списание в фунтах стерлингов (GBP)',
    currencyCode: 'GBP',
    supportedCountries: ['GB'],
  },
  {
    id: 'try_card',
    labelRu: 'Troy / Visa / Mastercard (TRY)',
    descriptionRu: 'Оплата в турецких лирах (TRY)',
    currencyCode: 'TRY',
    supportedCountries: ['TR'],
  },
  {
    id: 'aed_card',
    labelRu: 'UAE Card / Apple Pay (AED)',
    descriptionRu: 'Оплата в дирхамах ОАЭ (AED)',
    currencyCode: 'AED',
    supportedCountries: ['AE'],
  },
];

export const PAYMENT_METHOD_BY_ID = new Map<string, PaymentMethodDefinition>(
  PAYMENT_METHODS.map((m) => [m.id, m])
);

export function getDefaultPaymentMethodForCountry(countryCode?: string | null): PaymentMethodDefinition {
  const cfg = getCountryConfig(countryCode);
  return (
    PAYMENT_METHODS.find((m) => m.currencyCode === cfg.currencyCode) ??
    PAYMENT_METHODS.find((m) => m.id === 'card_usd') ??
    PAYMENT_METHODS[0]
  );
}

export function resolvePaymentMethod(
  paymentMethodId?: string | null,
  fallbackCountryCode?: string | null
): PaymentMethodDefinition {
  if (paymentMethodId && PAYMENT_METHOD_BY_ID.has(paymentMethodId.trim())) {
    return PAYMENT_METHOD_BY_ID.get(paymentMethodId.trim())!;
  }
  return getDefaultPaymentMethodForCountry(fallbackCountryCode);
}

export function getCurrencyRatesTable(): Record<CurrencyCode, CountryCurrencyConfig> {
  return COUNTRIES_CATALOG.reduce(
    (acc, item) => {
      acc[item.currencyCode] = item;
      return acc;
    },
    {} as Record<CurrencyCode, CountryCurrencyConfig>
  );
}

export interface ServerPlanQuote {
  planId: PaidSubscriptionTier;
  period: BillingPeriod;
  durationDays: number;
  amountUsd: number;
  paymentMethod: PaymentMethodDefinition;
  paymentCurrencyCode: CurrencyCode;
  paymentAmountLocal: number;
  paymentCountryCode: CountryCode;
  displayCountryCode: CountryCode;
  displayCurrencyCode: CurrencyCode;
  displayAmountLocal: number;
  allCurrencies: MultiCurrencyQuoteItem[];
}

export function calculateServerPlanQuote(params: {
  planId?: string | null;
  period?: string | null;
  days?: number | null;
  paymentMethodId?: string | null;
  displayCountryCode?: string | null;
}): ServerPlanQuote {
  const planId: PaidSubscriptionTier =
    params.planId === 'sprint' || params.planId === 'pro' ? params.planId : 'standard';

  const spec = SERVER_PLAN_PRICING[planId];
  const requestedPeriod = params.period as BillingPeriod | undefined;
  const period: BillingPeriod =
    requestedPeriod && spec.allowedPeriods.includes(requestedPeriod)
      ? requestedPeriod
      : spec.defaultPeriod;

  const durationDays = resolveDurationDays(period, params.days ?? undefined);

  let rawUsd: number;
  if (period === 'days') {
    const perDay = spec.usdPerDay ?? 0.9;
    rawUsd = Math.max(1.5, perDay * durationDays);
  } else {
    rawUsd = spec.pricesUsd[period] ?? 16.9;
  }
  const amountUsd = Number(rawUsd.toFixed(2));

  // Display currency uses auto-detected / selected country preview only.
  const displayCfg = getCountryConfig(params.displayCountryCode);
  const displayAmountLocal = convertUsdToLocal(amountUsd, displayCfg);

  // Checkout payment currency is derived strictly from the selected payment method.
  const paymentMethod = resolvePaymentMethod(params.paymentMethodId, displayCfg.countryCode);
  const paymentCurrencyCfg = getCountryByCurrency(paymentMethod.currencyCode);
  const paymentAmountLocal = convertUsdToLocal(amountUsd, paymentCurrencyCfg);

  const allCurrencies: MultiCurrencyQuoteItem[] = COUNTRIES_CATALOG.map((country) => {
    const amount = convertUsdToLocal(amountUsd, country);
    return {
      countryCode: country.countryCode,
      countryNameRu: country.countryNameRu,
      currencyCode: country.currencyCode,
      currencyNameRu: country.currencyNameRu,
      symbol: country.symbol,
      amount,
      formatted: formatCurrencyAmount(amount, country.currencyCode),
    };
  });

  return {
    planId,
    period,
    durationDays,
    amountUsd,
    paymentMethod,
    paymentCurrencyCode: paymentCurrencyCfg.currencyCode,
    paymentAmountLocal,
    paymentCountryCode: paymentCurrencyCfg.countryCode,
    displayCountryCode: displayCfg.countryCode,
    displayCurrencyCode: displayCfg.currencyCode,
    displayAmountLocal,
    allCurrencies,
  };
}

export function getPublicPlansCatalog() {
  return (['sprint', 'standard', 'pro'] as PaidSubscriptionTier[]).map((id) => {
    const uiDef = PLAN_CATALOG[id];
    const priceSpec = SERVER_PLAN_PRICING[id];
    return {
      id,
      nameRu: uiDef.nameRu,
      taglineRu: uiDef.taglineRu,
      badgeRu: uiDef.badgeRu,
      defaultPeriod: priceSpec.defaultPeriod,
      allowedPeriods: priceSpec.allowedPeriods,
      usdPerDay: priceSpec.usdPerDay ?? null,
      pricesUsd: priceSpec.pricesUsd,
      featuresRu: uiDef.featuresRu,
      limits: PLAN_LIMITS[id],
    };
  });
}
