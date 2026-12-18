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
      countryNameEn: country.countryNameEn,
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

export interface PlanDisplaySpec {
  id: 'free' | PaidSubscriptionTier;
  isPaid: boolean;
  hidden: boolean;
  displayOrder: number;
  titleRu: string;
  subtitleRu: string;
  badgeRu: string;
  audienceRu: string;
  examDateDriven?: boolean;
  featuresRu: string[];
}

/**
 * Presentation & visibility settings for the pricing screen.
 * Legacy tiers (e.g. 'pro') are marked `hidden: true` rather than removed
 * so active subscriptions, promo codes, and admin gifts continue working.
 * Existing prices in SERVER_PLAN_PRICING remain unchanged.
 */
export const PLAN_DISPLAY_CATALOG: Record<'free' | PaidSubscriptionTier, PlanDisplaySpec> = {
  free: {
    id: 'free',
    isPaid: false,
    hidden: false,
    displayOrder: 1,
    titleRu: 'Бесплатно',
    subtitleRu: 'Базовая практика, диагностика и 1 пробная проверка с общим Band Score',
    badgeRu: 'Старт без карты',
    audienceRu: 'Для знакомства с форматом',
    featuresRu: [
      '1 пробная AI-проверка (Overall Band и 2 главные ошибки)',
      'До 5 базовых проверок эссе в день (Internal Engine)',
      'Модуль Academic Vocabulary (1,800 слов + наборы AWL и IELTS)',
      'Трекер прогресса и таймер до даты экзамена',
    ],
  },
  standard: {
    id: 'standard',
    isPaid: true,
    hidden: false,
    displayOrder: 2,
    titleRu: 'VIP месяц',
    subtitleRu: 'Полный разбор по 4 критериям, AI Coach и персональный план подготовки',
    badgeRu: 'Популярный выбор',
    audienceRu: 'Для системной подготовки на 1–3+ месяца',
    featuresRu: [
      'Полный разбор по 4 критериям (TR/TA, CC, LR, GRA) с цитатами',
      'Исправления по предложениям, Band 8.0+ версии и учебный план',
      'Живой голосовой AI Coach и сравнение движков Compare Both',
      'До 60 AI-проверок эссе и 30 мин Live Coach в день',
    ],
  },
  sprint: {
    id: 'sprint',
    isPaid: true,
    hidden: false,
    displayOrder: 3,
    titleRu: '«До экзамена»',
    subtitleRu: 'Доступ ровно на число дней до выбранной даты вашего IELTS',
    badgeRu: 'По дате экзамена',
    audienceRu: 'Для финального рывка перед тестом',
    examDateDriven: true,
    featuresRu: [
      'Все VIP-инструменты и полный разбор 4 критериев на срок до экзамена',
      'Авторасчёт срока по дате экзамена из диагностики (от 1 до 30 дней)',
      'Голосовой AI Coach (15 мин/день) и двойная экспертиза эссе',
      'Выгодная подневная ставка $0.90/день без лишней переплаты',
    ],
  },
  pro: {
    id: 'pro',
    isPaid: true,
    hidden: true,
    displayOrder: 99,
    titleRu: PLAN_CATALOG.pro.nameRu,
    subtitleRu: PLAN_CATALOG.pro.taglineRu,
    badgeRu: PLAN_CATALOG.pro.badgeRu,
    audienceRu: 'Архивный максимальный тариф',
    featuresRu: PLAN_CATALOG.pro.featuresRu,
  },
};

export function computeExamSprintDays(
  examDate?: string | null,
  fallbackDays = 5
): {
  days: number;
  examDate: string | null;
  daysUntilExamRaw: number | null;
  source: 'exam_date' | 'default';
} {
  const cleanFallback = Math.max(1, Math.min(30, Math.round(fallbackDays || 5)));
  if (!examDate || !/^\d{4}-\d{2}-\d{2}$/.test(examDate.trim())) {
    return {
      days: cleanFallback,
      examDate: null,
      daysUntilExamRaw: null,
      source: 'default',
    };
  }
  const trimmed = examDate.trim();
  const [y, m, d] = trimmed.split('-').map(Number);
  const targetUtc = Date.UTC(y, (m || 1) - 1, d || 1);
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const diffDays = Math.ceil((targetUtc - todayUtc) / 86_400_000);
  if (!Number.isFinite(diffDays)) {
    return {
      days: cleanFallback,
      examDate: null,
      daysUntilExamRaw: null,
      source: 'default',
    };
  }
  const clamped = Math.max(1, Math.min(30, diffDays));
  return {
    days: clamped,
    examDate: trimmed,
    daysUntilExamRaw: diffDays,
    source: 'exam_date',
  };
}

export interface PublicPlanCatalogItem {
  id: 'free' | PaidSubscriptionTier;
  isPaid: boolean;
  hidden: boolean;
  displayOrder: number;
  nameRu: string;
  taglineRu: string;
  badgeRu: string;
  audienceRu: string;
  examDateDriven: boolean;
  recommendedDays: number | null;
  examDateUsed: string | null;
  daysUntilExamRaw: number | null;
  defaultPeriod: BillingPeriod | null;
  allowedPeriods: BillingPeriod[];
  usdPerDay: number | null;
  pricesUsd: Partial<Record<Exclude<BillingPeriod, 'days'>, number>>;
  previewUsd: number;
  previewLocal: number;
  previewCurrencyCode: CurrencyCode;
  previewFormatted: string;
  featuresRu: string[];
  limits: PlanLimits;
}

export function getPublicPlansCatalog(options?: {
  includeHidden?: boolean;
  examDate?: string | null;
  countryCode?: string | null;
  sprintDaysOverride?: number | null;
}): PublicPlanCatalogItem[] {
  const includeHidden = options?.includeHidden === true;
  const countryCfg = getCountryConfig(options?.countryCode);
  const sprintMeta = computeExamSprintDays(options?.examDate, options?.sprintDaysOverride ?? 5);
  const effectiveSprintDays =
    typeof options?.sprintDaysOverride === 'number' && Number.isFinite(options.sprintDaysOverride)
      ? Math.max(1, Math.min(30, Math.round(options.sprintDaysOverride)))
      : sprintMeta.days;

  const orderedSpecs = (Object.values(PLAN_DISPLAY_CATALOG) as PlanDisplaySpec[])
    .filter((spec) => includeHidden || !spec.hidden)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  return orderedSpecs.map((spec) => {
    if (!spec.isPaid || spec.id === 'free') {
      return {
        id: 'free',
        isPaid: false,
        hidden: spec.hidden,
        displayOrder: spec.displayOrder,
        nameRu: spec.titleRu,
        taglineRu: spec.subtitleRu,
        badgeRu: spec.badgeRu,
        audienceRu: spec.audienceRu,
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
        featuresRu: spec.featuresRu,
        limits: PLAN_LIMITS.free,
      };
    }

    const paidId = spec.id as PaidSubscriptionTier;
    const priceSpec = SERVER_PLAN_PRICING[paidId];
    const quote = calculateServerPlanQuote({
      planId: paidId,
      period: priceSpec.defaultPeriod,
      days: paidId === 'sprint' ? effectiveSprintDays : undefined,
      displayCountryCode: countryCfg.countryCode,
    });

    return {
      id: paidId,
      isPaid: true,
      hidden: spec.hidden,
      displayOrder: spec.displayOrder,
      nameRu: spec.titleRu,
      taglineRu: spec.subtitleRu,
      badgeRu: spec.badgeRu,
      audienceRu: spec.audienceRu,
      examDateDriven: Boolean(spec.examDateDriven),
      recommendedDays: paidId === 'sprint' ? effectiveSprintDays : null,
      examDateUsed: paidId === 'sprint' ? sprintMeta.examDate : null,
      daysUntilExamRaw: paidId === 'sprint' ? sprintMeta.daysUntilExamRaw : null,
      defaultPeriod: priceSpec.defaultPeriod,
      allowedPeriods: priceSpec.allowedPeriods,
      usdPerDay: priceSpec.usdPerDay ?? null,
      pricesUsd: priceSpec.pricesUsd,
      previewUsd: quote.amountUsd,
      previewLocal: quote.displayAmountLocal,
      previewCurrencyCode: quote.displayCurrencyCode,
      previewFormatted: formatCurrencyAmount(quote.displayAmountLocal, quote.displayCurrencyCode),
      featuresRu: spec.featuresRu,
      limits: PLAN_LIMITS[paidId],
    };
  });
}
