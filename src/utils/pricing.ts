import { getIntlLocale, translate } from '../i18n/index.ts';

export type UserRole = 'user' | 'manager' | 'admin';

export type SubscriptionTier = 'free' | 'sprint' | 'standard' | 'pro';
export type PaidSubscriptionTier = Exclude<SubscriptionTier, 'free'>;
export type BillingPeriod = 'days' | 'week' | 'month' | 'year';
export type SubscriptionStatus = 'inactive' | 'active' | 'gifted' | 'expired';

export type CountryCode =
  | 'TJ'
  | 'US'
  | 'EU'
  | 'RU'
  | 'UZ'
  | 'KZ'
  | 'KG'
  | 'GB'
  | 'TR'
  | 'AE';

export type CurrencyCode =
  | 'TJS'
  | 'USD'
  | 'EUR'
  | 'RUB'
  | 'UZS'
  | 'KZT'
  | 'KGS'
  | 'GBP'
  | 'TRY'
  | 'AED';

export interface CountryCurrencyConfig {
  countryCode: CountryCode;
  countryNameRu: string;
  countryNameEn: string;
  currencyCode: CurrencyCode;
  currencyNameRu: string;
  symbol: string;
  ratePerUsd: number;
  decimals: number;
}

export const COUNTRIES_CATALOG: CountryCurrencyConfig[] = [
  {
    countryCode: 'TJ',
    countryNameRu: 'Таджикистан',
    countryNameEn: 'Tajikistan',
    currencyCode: 'TJS',
    currencyNameRu: 'сомони',
    symbol: 'с.',
    ratePerUsd: 10.65,
    decimals: 2,
  },
  {
    countryCode: 'US',
    countryNameRu: 'США',
    countryNameEn: 'United States',
    currencyCode: 'USD',
    currencyNameRu: 'доллары США',
    symbol: '$',
    ratePerUsd: 1.0,
    decimals: 2,
  },
  {
    countryCode: 'EU',
    countryNameRu: 'Европа (Еврозона)',
    countryNameEn: 'Eurozone',
    currencyCode: 'EUR',
    currencyNameRu: 'евро',
    symbol: '€',
    ratePerUsd: 0.92,
    decimals: 2,
  },
  {
    countryCode: 'RU',
    countryNameRu: 'Россия',
    countryNameEn: 'Russia',
    currencyCode: 'RUB',
    currencyNameRu: 'российские рубли',
    symbol: '₽',
    ratePerUsd: 98.0,
    decimals: 0,
  },
  {
    countryCode: 'UZ',
    countryNameRu: 'Узбекистан',
    countryNameEn: 'Uzbekistan',
    currencyCode: 'UZS',
    currencyNameRu: 'узбекистанские сумы',
    symbol: 'сум',
    ratePerUsd: 12850,
    decimals: 0,
  },
  {
    countryCode: 'KZ',
    countryNameRu: 'Казахстан',
    countryNameEn: 'Kazakhstan',
    currencyCode: 'KZT',
    currencyNameRu: 'тенге',
    symbol: '₸',
    ratePerUsd: 510,
    decimals: 0,
  },
  {
    countryCode: 'KG',
    countryNameRu: 'Кыргызстан',
    countryNameEn: 'Kyrgyzstan',
    currencyCode: 'KGS',
    currencyNameRu: 'кыргызские сомы',
    symbol: 'сом',
    ratePerUsd: 86.8,
    decimals: 0,
  },
  {
    countryCode: 'GB',
    countryNameRu: 'Великобритания',
    countryNameEn: 'United Kingdom',
    currencyCode: 'GBP',
    currencyNameRu: 'фунты стерлингов',
    symbol: '£',
    ratePerUsd: 0.79,
    decimals: 2,
  },
  {
    countryCode: 'TR',
    countryNameRu: 'Турция',
    countryNameEn: 'Turkey',
    currencyCode: 'TRY',
    currencyNameRu: 'турецкие лиры',
    symbol: '₺',
    ratePerUsd: 34.8,
    decimals: 2,
  },
  {
    countryCode: 'AE',
    countryNameRu: 'ОАЭ',
    countryNameEn: 'UAE',
    currencyCode: 'AED',
    currencyNameRu: 'дирхамы ОАЭ',
    symbol: 'AED',
    ratePerUsd: 3.67,
    decimals: 2,
  },
];

export const VALID_COUNTRY_CODES = new Set<CountryCode>(
  COUNTRIES_CATALOG.map((c) => c.countryCode)
);

export function normalizeCountryCode(raw?: string | null): CountryCode {
  if (!raw) return 'TJ';
  const upper = raw.trim().toUpperCase();
  if (VALID_COUNTRY_CODES.has(upper as CountryCode)) {
    return upper as CountryCode;
  }
  const euCountries = new Set([
    'DE',
    'FR',
    'IT',
    'ES',
    'NL',
    'BE',
    'AT',
    'PT',
    'FI',
    'IE',
    'GR',
    'LT',
    'LV',
    'EE',
    'SK',
    'SI',
    'PL',
    'CZ',
  ]);
  if (euCountries.has(upper)) return 'EU';
  return 'US';
}

export function getCountryConfig(countryCode?: string | null): CountryCurrencyConfig {
  const code = normalizeCountryCode(countryCode);
  return COUNTRIES_CATALOG.find((c) => c.countryCode === code) ?? COUNTRIES_CATALOG[0];
}

export function getCountryByCurrency(currencyCode?: string | null): CountryCurrencyConfig {
  const upper = (currencyCode || 'TJS').trim().toUpperCase();
  return (
    COUNTRIES_CATALOG.find((c) => c.currencyCode === upper) ?? COUNTRIES_CATALOG[0]
  );
}

export interface PlanTierDefinition {
  id: PaidSubscriptionTier;
  nameRu: string;
  taglineRu: string;
  badgeRu: string;
  defaultPeriod: BillingPeriod;
  allowedPeriods: BillingPeriod[];
  featuresRu: string[];
  fixedUsd: {
    daysPerDay?: number;
    week?: number;
    month?: number;
    year?: number;
  };
}

export interface PaymentMethodCatalogItem {
  id: string;
  labelRu: string;
  descriptionRu: string;
  currencyCode: CurrencyCode;
  supportedCountries: CountryCode[];
}

export const PAYMENT_METHODS_CATALOG: PaymentMethodCatalogItem[] = [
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

export function getDefaultPaymentMethodIdForCountry(countryCode?: string | null): string {
  const cfg = getCountryConfig(countryCode);
  return (
    PAYMENT_METHODS_CATALOG.find((m) => m.currencyCode === cfg.currencyCode)?.id ?? 'card_usd'
  );
}

export function getPaymentMethodCatalogItem(id?: string | null): PaymentMethodCatalogItem {
  return (
    PAYMENT_METHODS_CATALOG.find((m) => m.id === id) ??
    PAYMENT_METHODS_CATALOG.find((m) => m.id === 'card_usd') ??
    PAYMENT_METHODS_CATALOG[0]
  );
}

export const PLAN_CATALOG: Record<PaidSubscriptionTier, PlanTierDefinition> = {
  sprint: {
    id: 'sprint',
    nameRu: 'Экзаменационный спринт',
    taglineRu: 'Бюджетный доступ ровно на несколько дней до экзамена',
    badgeRu: 'Эконом перед экзаменом',
    defaultPeriod: 'days',
    allowedPeriods: ['days'],
    featuresRu: [
      'Двойная AI-проверка (Compare Both Engines) на период спринта',
      'Генератор эталонов Band 8.0+ / Model Answer и контекстная грамматика',
      'Голосовой AI Coach для финальной разминки Speaking',
    ],
    fixedUsd: {
      daysPerDay: 0.9,
    },
  },
  standard: {
    id: 'standard',
    nameRu: 'Standard VIP',
    taglineRu: 'Оптимальный доступ на неделю, месяц или год подготовки',
    badgeRu: 'Популярный выбор',
    defaultPeriod: 'month',
    allowedPeriods: ['week', 'month', 'year'],
    featuresRu: [
      'Безлимитный AI Coach (голосовые диалоги + разбор ошибок)',
      'Двойная экспертиза Compare Both (Internal + External Gemini)',
      'Улучшенные версии эссе Band 7.0+, Band 8.0+ и Model Answer',
      'Авто-генератор флеш-карточек и тренажёров из ваших черновиков',
    ],
    fixedUsd: {
      week: 5.9,
      month: 16.9,
      year: 129.0,
    },
  },
  pro: {
    id: 'pro',
    nameRu: 'Pro Max VIP',
    taglineRu: 'Максимальный тариф с расширенной диагностикой и приоритетом ИИ',
    badgeRu: 'Максимум результата',
    defaultPeriod: 'month',
    allowedPeriods: ['week', 'month', 'year'],
    featuresRu: [
      'Всё из тарифа Standard VIP без ограничений на все режимы',
      'Приоритетная модель External AI + углублённый контекстный разбор',
      'Персональный экспорт прогресса и приоритетное обновление планов',
    ],
    fixedUsd: {
      week: 9.9,
      month: 29.9,
      year: 229.0,
    },
  },
};

export function resolveDurationDays(period: BillingPeriod, customDays?: number): number {
  if (period === 'days') {
    const n = Math.round(Number(customDays) || 5);
    return Math.max(1, Math.min(30, n));
  }
  if (period === 'week') return 7;
  if (period === 'month') return 30;
  return 365;
}

export function getFixedPlanPriceUsd(params: {
  tier: PaidSubscriptionTier;
  period: BillingPeriod;
  days?: number;
}): { priceUsd: number; durationDays: number } {
  const def = PLAN_CATALOG[params.tier];
  const effectivePeriod = def.allowedPeriods.includes(params.period)
    ? params.period
    : def.defaultPeriod;
  const durationDays = resolveDurationDays(effectivePeriod, params.days);

  if (effectivePeriod === 'days') {
    const perDay = def.fixedUsd.daysPerDay ?? 0.9;
    return {
      priceUsd: Number(Math.max(1.5, perDay * durationDays).toFixed(2)),
      durationDays,
    };
  }

  return {
    priceUsd: Number((def.fixedUsd[effectivePeriod] ?? 16.9).toFixed(2)),
    durationDays,
  };
}

export function convertUsdToLocal(usdAmount: number, country: CountryCurrencyConfig): number {
  const raw = usdAmount * country.ratePerUsd;
  if (country.decimals === 0) {
    if (country.currencyCode === 'UZS') {
      return Math.round(raw / 500) * 500;
    }
    return Math.round(raw);
  }
  return Number(raw.toFixed(country.decimals));
}

export function formatCurrencyAmount(
  amount: number,
  currencyCode: CurrencyCode
): string {
  const cfg = getCountryByCurrency(currencyCode);
  const formatted = amount.toLocaleString(getIntlLocale(), {
    minimumFractionDigits: cfg.decimals,
    maximumFractionDigits: cfg.decimals,
  });
  if (cfg.currencyCode === 'USD' || cfg.currencyCode === 'EUR' || cfg.currencyCode === 'GBP') {
    return `${cfg.symbol}${formatted}`;
  }
  return `${formatted} ${cfg.symbol}`;
}

export interface MultiCurrencyQuoteItem {
  countryCode: CountryCode;
  countryNameRu: string;
  countryNameEn: string;
  currencyCode: CurrencyCode;
  currencyNameRu: string;
  symbol: string;
  amount: number;
  formatted: string;
}

export function computeAllCurrencyTotals(usdAmount: number): MultiCurrencyQuoteItem[] {
  return COUNTRIES_CATALOG.map((country) => {
    const amount = convertUsdToLocal(usdAmount, country);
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
}

export function detectCountryFromClient(): CountryCode {
  if (typeof window === 'undefined') return 'TJ';
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const tzLower = tz.toLowerCase();
    if (tzLower.includes('dushanbe')) return 'TJ';
    if (tzLower.includes('tashkent') || tzLower.includes('samarkand')) return 'UZ';
    if (
      tzLower.includes('almaty') ||
      tzLower.includes('astana') ||
      tzLower.includes('qyzylorda') ||
      tzLower.includes('aqtobe')
    ) {
      return 'KZ';
    }
    if (tzLower.includes('bishkek')) return 'KG';
    if (
      tzLower.includes('moscow') ||
      tzLower.includes('samara') ||
      tzLower.includes('yekaterinburg') ||
      tzLower.includes('novosibirsk') ||
      tzLower.includes('vladivostok')
    ) {
      return 'RU';
    }
    if (tzLower.includes('london')) return 'GB';
    if (tzLower.includes('istanbul')) return 'TR';
    if (tzLower.includes('dubai')) return 'AE';
    if (
      tzLower.startsWith('europe/berlin') ||
      tzLower.startsWith('europe/paris') ||
      tzLower.startsWith('europe/rome') ||
      tzLower.startsWith('europe/madrid') ||
      tzLower.startsWith('europe/amsterdam') ||
      tzLower.startsWith('europe/vienna') ||
      tzLower.startsWith('europe/warsaw')
    ) {
      return 'EU';
    }
    if (tzLower.startsWith('america/')) return 'US';

    const lang = (navigator.language || '').toLowerCase();
    if (lang.startsWith('tg') || lang.includes('-tj')) return 'TJ';
    if (lang.startsWith('uz') || lang.includes('-uz')) return 'UZ';
    if (lang.startsWith('kk') || lang.includes('-kz')) return 'KZ';
    if (lang.startsWith('ky') || lang.includes('-kg')) return 'KG';
    if (lang.includes('-gb')) return 'GB';
    if (lang.startsWith('tr')) return 'TR';
    if (lang.startsWith('de') || lang.startsWith('fr') || lang.startsWith('es') || lang.startsWith('it')) {
      return 'EU';
    }
    if (lang.startsWith('ru')) return 'RU';
    if (lang.startsWith('en')) return 'US';
  } catch {
    // ignore detection errors
  }
  return 'TJ';
}

export function detectCountryFromRequestHeaders(headers: {
  'cf-ipcountry'?: string | string[];
  'x-appengine-country'?: string | string[];
  'x-country-code'?: string | string[];
  'accept-language'?: string | string[];
}): CountryCode | null {
  const headerCountry =
    headers['cf-ipcountry'] ?? headers['x-appengine-country'] ?? headers['x-country-code'];
  if (typeof headerCountry === 'string' && headerCountry.trim() && headerCountry.trim().toUpperCase() !== 'ZZ') {
    return normalizeCountryCode(headerCountry);
  }
  const lang = typeof headers['accept-language'] === 'string' ? headers['accept-language'].toLowerCase() : '';
  if (!lang) return null;
  if (lang.includes('tg') || lang.includes('-tj')) return 'TJ';
  if (lang.includes('uz')) return 'UZ';
  if (lang.includes('kk')) return 'KZ';
  if (lang.includes('ky')) return 'KG';
  if (lang.includes('-gb')) return 'GB';
  if (lang.includes('tr')) return 'TR';
  if (lang.includes('-us')) return 'US';
  return null;
}

export function getTierDisplayLabel(tier: SubscriptionTier): string {
  switch (tier) {
    case 'sprint':
      return translate('pricing.sprintName');
    case 'standard':
      return translate('pricing.standardName');
    case 'pro':
      return translate('pricing.proName');
    default:
      return translate('pricing.freeTierName');
  }
}

export function getPeriodDisplayLabel(period?: string | null, durationDays?: number | null): string {
  if (period === 'days') {
    const d = durationDays && durationDays > 0 ? durationDays : 5;
    return translate('pricing.periods.days', { count: d });
  }
  if (period === 'week') return translate('pricing.periods.week');
  if (period === 'month') return translate('pricing.periods.month');
  if (period === 'year') return translate('pricing.periods.year');
  return '—';
}
