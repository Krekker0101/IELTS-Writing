import { enCommon } from './common.ts';
import { enDashboard } from './dashboard.ts';
import { enWriting } from './writing.ts';
import { enSpeaking } from './speaking.ts';

export const enTranslation = {
  ...enCommon,
  ...enDashboard,
  ...enWriting,
  ...enSpeaking,
} as const;
