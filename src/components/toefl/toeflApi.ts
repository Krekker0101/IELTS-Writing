import type {
  AcademicWordSetId,
  SentenceEvaluationResult,
  ToeflAnalyticsSummary,
  ToeflAnswerPayload,
  ToeflBootstrapResponse,
  ToeflCompleteSessionPayload,
  ToeflGameId,
  ToeflPlayerProgress,
  ToeflThemeId,
  ToeflWordRecord,
  WordProgressRecord,
} from '../../types/toefl';
import { authorizedFetch } from '../../utils/apiFetch';

export interface ToeflBootstrapWithThemes extends ToeflBootstrapResponse {
  themesCatalog: Array<{
    id: ToeflThemeId;
    name: string;
    description: string;
    costCoins: number;
  }>;
}

export async function fetchToeflBootstrap(): Promise<ToeflBootstrapWithThemes> {
  const res = await authorizedFetch('/api/toefl/bootstrap');
  if (!res.ok) throw new Error('Failed to load Academic Vocabulary');
  return res.json();
}

export async function fetchToeflWords(params: {
  q?: string;
  region?: string;
  state?: string;
  difficulty?: string;
  wordSet?: AcademicWordSetId | 'all';
  limit?: number;
  offset?: number;
}): Promise<{
  total: number;
  items: Array<ToeflWordRecord & { progress: WordProgressRecord | null }>;
}> {
  const sp = new URLSearchParams();
  if (params.q) sp.set('q', params.q);
  if (params.region && params.region !== 'all') sp.set('region', params.region);
  if (params.state && params.state !== 'all') sp.set('state', params.state);
  if (params.difficulty && params.difficulty !== 'all') sp.set('difficulty', params.difficulty);
  if (params.wordSet && params.wordSet !== 'all') sp.set('wordSet', params.wordSet);
  if (params.limit) sp.set('limit', String(params.limit));
  if (params.offset) sp.set('offset', String(params.offset));

  const res = await authorizedFetch(`/api/toefl/words?${sp.toString()}`);
  if (!res.ok) throw new Error('Failed to query Academic Vocabulary');
  return res.json();
}

async function readToeflError(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  return body.error || fallback;
}

export async function startToeflSession(params: {
  gameId: ToeflGameId;
  mode?: string;
  wordSet?: AcademicWordSetId;
  regionIndex?: number;
  levelIndex?: number;
}) {
  const res = await authorizedFetch('/api/toefl/sessions/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error(await readToeflError(res, 'Failed to start game session'));
  return res.json();
}

export async function submitToeflAnswer(payload: ToeflAnswerPayload): Promise<{
  xpAwarded: number;
  coinsAwarded: number;
  cappedEasyXp: boolean;
  player: ToeflPlayerProgress;
  analytics: ToeflAnalyticsSummary;
  newlyUnlockedAchievements: string[];
}> {
  const res = await authorizedFetch('/api/toefl/sessions/answer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readToeflError(res, 'Failed to record answer'));
  return res.json();
}

export async function completeToeflSession(payload: ToeflCompleteSessionPayload): Promise<{
  alreadyClaimed: boolean;
  bonusXp: number;
  bonusCoins: number;
  accuracy?: number;
  player: ToeflPlayerProgress;
  analytics: ToeflAnalyticsSummary;
  newlyUnlockedAchievements: string[];
}> {
  const res = await authorizedFetch('/api/toefl/sessions/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readToeflError(res, 'Failed to complete session'));
  return res.json();
}

export async function evaluateToeflSentence(params: {
  wordId: string;
  sentence: string;
  preferExternalAi?: boolean;
}): Promise<{
  evaluation: SentenceEvaluationResult;
  xpAwarded: number;
  coinsAwarded: number;
  player: ToeflPlayerProgress;
  analytics: ToeflAnalyticsSummary;
  newlyUnlockedAchievements: string[];
}> {
  const res = await authorizedFetch('/api/toefl/sentence-evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error(await readToeflError(res, 'Failed to evaluate sentence'));
  return res.json();
}

export async function updateToeflPreferences(params: {
  soundMuted?: boolean;
  activeTheme?: ToeflThemeId;
  purchaseTheme?: ToeflThemeId;
}): Promise<{ player: ToeflPlayerProgress }> {
  const res = await authorizedFetch('/api/toefl/preferences', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || 'Failed to update preferences');
  }
  return res.json();
}
