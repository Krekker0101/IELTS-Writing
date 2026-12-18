import { ruCommon } from './common.ts';
import { ruDashboard } from './dashboard.ts';
import { ruWriting } from './writing.ts';
import { ruSpeaking } from './speaking.ts';

export const ruTranslation = {
  ...ruCommon,
  ...ruDashboard,
  ...ruWriting,
  ...ruSpeaking,
} as const;

export type TranslationSchema = typeof ruTranslation;
