import type { AppRoute } from '../components/SidebarNav';
import { getUiLanguage, translate } from '../i18n';

export interface VoiceCommandRule {
  route: AppRoute;
  labelKey: string;
  examplesRu: string[];
  examplesEn: string[];
  patterns: RegExp[];
}

export interface VoiceCommandMatch {
  route: AppRoute;
  label: string;
  matchedTranscript: string;
}

const VOICE_COMMAND_SPECS: VoiceCommandRule[] = [
  {
    route: 'home',
    labelKey: 'voice.routes.home',
    examplesRu: ['перейти на главную', 'домой'],
    examplesEn: ['go home', 'open dashboard'],
    patterns: [
      /(?:перейти|вернись|открой|открыть|зайди)?\s*(?:на\s+)?главн/i,
      /(?:^|\s)домой(?=\s|$)/i,
      /\b(?:go\s+)?home\b/i,
      /\bdashboard\b/i,
    ],
  },
  {
    route: 'practice1',
    labelKey: 'voice.routes.practice1',
    examplesRu: ['начать практику', 'задание 1'],
    examplesEn: ['start practice', 'task 1'],
    patterns: [
      /практик[аиуе]?\s*(?:1|один|перв|task\s*1)?$/i,
      /(?:начать|открой|открыть|запусти)\s+практик/i,
      /\b(?:start|open)\s+practice\b/i,
      /(?:writing\s*)?(?:task|таск|задание)\s*(?:1|one|один|первое)/i,
    ],
  },
  {
    route: 'practice2',
    labelKey: 'voice.routes.practice2',
    examplesRu: ['практика 2', 'эссе'],
    examplesEn: ['task 2', 'essay'],
    patterns: [
      /практик[аиуе]?\s*(?:2|два|втор)/i,
      /(?:writing\s*)?(?:task|таск|задание)\s*(?:2|two|два|второе)/i,
      /(?:^|\s)эссе(?=\s|$)/i,
      /\bessay\b/i,
    ],
  },
  {
    route: 'mock',
    labelKey: 'voice.routes.mock',
    examplesRu: ['открыть мок тест', 'письменный экзамен'],
    examplesEn: ['open mock test', 'writing mock'],
    patterns: [
      /(?:writing\s*)?mock/i,
      /(?:^|\s)мок(?:\s*тест)?(?=\s|$)/i,
      /письменн\w*\s*экзамен/i,
      /пробн\w*\s*(?:тест|экзамен)/i,
    ],
  },
  {
    route: 'speaking',
    labelKey: 'voice.routes.speaking',
    examplesRu: ['открыть спикинг', 'устный экзамен'],
    examplesEn: ['open speaking', 'speaking lab'],
    patterns: [
      /\bspeaking\b/i,
      /спикинг/i,
      /говорени/i,
      /разговорн\w*\s*(?:практик|экзамен)/i,
      /устн\w*\s*экзамен/i,
    ],
  },
  {
    route: 'coach',
    labelKey: 'voice.routes.coach',
    examplesRu: ['открыть коуча', 'ai coach'],
    examplesEn: ['open coach', 'ai coach'],
    patterns: [
      /\b(?:ai\s*)?coach\b/i,
      /коуч/i,
      /наставник/i,
      /жив\w*\s*диалог/i,
    ],
  },
  {
    route: 'study-plan',
    labelKey: 'voice.routes.studyPlan',
    examplesRu: ['учебный план', 'открыть расписание'],
    examplesEn: ['study plan', 'open schedule'],
    patterns: [
      /(?:учебный\s*)?план/i,
      /расписани/i,
      /календар/i,
      /\bstudy\s*plan\b/i,
      /\bschedule\b/i,
    ],
  },
  {
    route: 'roadmap',
    labelKey: 'voice.routes.roadmap',
    examplesRu: ['карта тем', 'дорожная карта'],
    examplesEn: ['topic roadmap', 'open roadmap'],
    patterns: [
      /карт[ауе]\s*тем/i,
      /дорожн\w*\s*карт/i,
      /\broadmap\b/i,
    ],
  },
  {
    route: 'topics',
    labelKey: 'voice.routes.topics',
    examplesRu: ['мои темы'],
    examplesEn: ['my topics'],
    patterns: [
      /мои\s*тем/i,
      /\bmy\s*topics\b/i,
      /свои\s*задани/i,
    ],
  },
  {
    route: 'progress',
    labelKey: 'voice.routes.progress',
    examplesRu: ['открыть прогресс', 'журнал ошибок'],
    examplesEn: ['open progress', 'error journal'],
    patterns: [
      /прогресс/i,
      /статистик/i,
      /аналитик/i,
      /журнал\s*ошибок/i,
      /карточки/i,
      /\bprogress\b/i,
      /\berror\s*journal\b/i,
    ],
  },
  {
    route: 'settings',
    labelKey: 'voice.routes.settings',
    examplesRu: ['открыть настройки', 'профиль'],
    examplesEn: ['open settings', 'profile'],
    patterns: [
      /настройк/i,
      /профил/i,
      /\bsettings\b/i,
      /\bprofile\b/i,
    ],
  },
  {
    route: 'admin',
    labelKey: 'voice.routes.admin',
    examplesRu: ['админ панель'],
    examplesEn: ['admin panel'],
    patterns: [
      /админ/i,
      /библиотек\w*\s*задан/i,
      /\badmin\b/i,
    ],
  },
];

export function getVoiceCommandRules(): Array<{
  route: AppRoute;
  label: string;
  examples: string[];
}> {
  const isEn = getUiLanguage() === 'en';
  return VOICE_COMMAND_SPECS.map((spec) => ({
    route: spec.route,
    label: translate(spec.labelKey),
    examples: isEn ? spec.examplesEn : spec.examplesRu,
  }));
}

export function matchVoiceCommand(rawTranscript: string): VoiceCommandMatch | null {
  const normalized = rawTranscript
    .trim()
    .toLowerCase()
    .replace(/[.,!?;:«»"'()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) return null;

  const priorityOrder: AppRoute[] = [
    'practice2',
    'mock',
    'speaking',
    'coach',
    'roadmap',
    'study-plan',
    'topics',
    'progress',
    'settings',
    'admin',
    'home',
    'practice1',
  ];

  for (const routeId of priorityOrder) {
    const rule = VOICE_COMMAND_SPECS.find((r) => r.route === routeId);
    if (!rule) continue;
    if (rule.patterns.some((re) => re.test(normalized))) {
      return {
        route: rule.route,
        label: translate(rule.labelKey),
        matchedTranscript: rawTranscript.trim(),
      };
    }
  }

  return null;
}
