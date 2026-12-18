/**
 * Regional Uzbek (uz) UI scaffold.
 * Missing keys automatically fall back to `ru` via i18next `fallbackLng`.
 * Drop partial or complete Uzbek overrides into this object to activate `uz`.
 */
export const uzTranslation = {
  app: {
    brand: 'IELTS Lab',
    switchLangShort: 'Interfeys tili',
  },
  common: {
    save: 'Saqlash',
    cancel: 'Bekor qilish',
    close: 'Yopish',
    loading: 'Yuklanmoqda...',
  },
  nav: {
    home: 'Bosh sahifa',
    studyPlan: "O'quv rejasi",
    roadmap: "Mavzular xaritasi",
    writingDashboard: 'Writing Studio',
    speaking: 'Speaking Lab',
    coach: 'AI Coach',
    toeflGames: 'Academic Vocabulary',
    progress: 'Taraqqiyot va xatolar',
    settings: 'Sozlamalar',
    pricing: 'VIP Tariflar',
  },
} as const;
