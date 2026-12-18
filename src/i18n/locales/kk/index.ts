/**
 * Regional Kazakh (kk) UI scaffold.
 * Missing keys automatically fall back to `ru` via i18next `fallbackLng`.
 * Drop partial or complete Kazakh overrides into this object to activate `kk`.
 */
export const kkTranslation = {
  app: {
    brand: 'IELTS Lab',
    switchLangShort: 'Интерфейс тілі',
  },
  common: {
    save: 'Сақтау',
    cancel: 'Бас тарту',
    close: 'Жабу',
    loading: 'Жүктелуде...',
  },
  nav: {
    home: 'Басты бет',
    studyPlan: 'Оқу жоспары',
    roadmap: 'Тақырыптар картасы',
    writingDashboard: 'Writing Studio',
    speaking: 'Speaking Lab',
    coach: 'AI Coach',
    toeflGames: 'Academic Vocabulary',
    progress: 'Прогресс және қателер',
    settings: 'Баптаулар',
    pricing: 'VIP Тарифтер',
  },
} as const;
