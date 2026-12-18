import i18n, { type TOptions } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { ruTranslation } from './locales/ru/index.ts';
import { enTranslation } from './locales/en/index.ts';
import { uzTranslation } from './locales/uz/index.ts';
import { tgTranslation } from './locales/tg/index.ts';
import { kkTranslation } from './locales/kk/index.ts';

export const SUPPORTED_UI_LANGUAGES = ['ru', 'en', 'tg'] as const;
export const REGIONAL_SCAFFOLD_LANGUAGES = ['uz', 'kk'] as const;
export const ALL_LOCALE_CODES = ['ru', 'en', 'tg', 'uz', 'kk'] as const;

export type UiLanguage = (typeof SUPPORTED_UI_LANGUAGES)[number];
export type LocaleCode = (typeof ALL_LOCALE_CODES)[number];

export interface UiLanguageCatalogItem {
  code: LocaleCode;
  nativeLabel: string;
  englishName: string;
  intlLocale: string;
  status: 'active' | 'coming_soon';
}

export const UI_LANGUAGE_CATALOG: UiLanguageCatalogItem[] = [
  { code: 'ru', nativeLabel: 'Русский', englishName: 'Russian', intlLocale: 'ru-RU', status: 'active' },
  { code: 'en', nativeLabel: 'English', englishName: 'English', intlLocale: 'en-US', status: 'active' },
  { code: 'tg', nativeLabel: 'Тоҷикӣ', englishName: 'Tajik', intlLocale: 'tg-TJ', status: 'active' },
  { code: 'uz', nativeLabel: 'Oʻzbekcha', englishName: 'Uzbek', intlLocale: 'uz-UZ', status: 'coming_soon' },
  { code: 'kk', nativeLabel: 'Қазақша', englishName: 'Kazakh', intlLocale: 'kk-KZ', status: 'coming_soon' },
];

export const UI_LANGUAGE_STORAGE_KEY = 'ielts_ui_language';

export function normalizeUiLanguage(raw?: string | null): UiLanguage {
  const clean = (raw || '').trim().toLowerCase().split(/[-_]/)[0];
  if (clean === 'en') return 'en';
  if (clean === 'tg') return 'tg';
  return 'ru';
}

function detectInitialUiLanguage(): UiLanguage {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(UI_LANGUAGE_STORAGE_KEY);
      if (saved === 'en' || saved === 'ru' || saved === 'tg') return saved;
    } catch {
      // ignore storage access issues
    }
    try {
      const nav = (window.navigator?.language || '').toLowerCase();
      if (nav.startsWith('en')) return 'en';
      if (nav.startsWith('tg')) return 'tg';
    } catch {
      // ignore
    }
  }
  return 'ru';
}

const resources = {
  ru: { translation: ruTranslation },
  en: { translation: enTranslation },
  tg: { translation: tgTranslation },
  uz: { translation: uzTranslation },
  kk: { translation: kkTranslation },
} as const;

if (!i18n.isInitialized) {
  const initialLng = detectInitialUiLanguage();
  void i18n.use(initReactI18next).init({
    resources,
    lng: initialLng,
    fallbackLng: ['ru', 'en'],
    supportedLngs: ['ru', 'en', 'tg', 'uz', 'kk'],
    defaultNS: 'translation',
    interpolation: {
      escapeValue: false,
    },
    returnNull: false,
  });

  if (typeof document !== 'undefined') {
    document.documentElement.lang = initialLng;
  }
}

export function getUiLanguage(): UiLanguage {
  return normalizeUiLanguage(i18n.resolvedLanguage || i18n.language);
}

export function setUiLanguage(lang?: string | null): UiLanguage {
  const normalized = normalizeUiLanguage(lang);
  if (i18n.language !== normalized) {
    void i18n.changeLanguage(normalized);
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(UI_LANGUAGE_STORAGE_KEY, normalized);
    } catch {
      // ignore
    }
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = normalized;
  }
  return normalized;
}

export function getIntlLocale(lang?: string | null): string {
  const code = normalizeUiLanguage(lang ?? getUiLanguage());
  if (code === 'en') return 'en-US';
  if (code === 'tg') return 'tg-TJ';
  return 'ru-RU';
}

export function translate(key: string, options?: Record<string, unknown>): string {
  return String(options ? i18n.t(key, options as TOptions) : i18n.t(key));
}

export { ruTranslation, enTranslation, uzTranslation, tgTranslation, kkTranslation };
export default i18n;
