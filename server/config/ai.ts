import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { aiUsage } from '../../src/db/schema.ts';
import { getEntitlements } from '../../src/db/users.ts';
import type {
  AiUsageRecord,
  ExternalModelProfile,
  TaskNumber,
  UserEntitlements,
} from '../../src/types/ielts.ts';

/**
 * Single authoritative registry for all Gemini model IDs, SDK clients,
 * prompt versions, cost estimation rates, fallback logging, and user quotas.
 * No other file in server/ or src/ may hardcode Gemini model IDs.
 */
export const AI_MODELS = {
  primary: process.env.GEMINI_PRIMARY_MODEL?.trim() || 'gemini-4-hydrogen',
  fast: process.env.GEMINI_FAST_MODEL?.trim() || 'gemini-3.5-flash-lite',
  tts: process.env.GEMINI_TTS_MODEL?.trim() || 'gemini-3.8-flash-lite-tts',
  live: process.env.GEMINI_LIVE_MODEL?.trim() || 'gemini-4-live',
} as const;

export const GEMINI_MODEL = AI_MODELS.primary;
export const GEMINI_FAST_MODEL = AI_MODELS.fast;

export const PROMPT_VERSIONS = {
  writing_eval: 'writing_eval.v3',
  writing_revise: 'writing_revise.v3',
  writing_version: 'writing_version.v3',
  contextual_grammar: 'contextual_grammar.v3',
  classify_topic: 'classify_topic.v3',
  exercises: 'exercises.v3',
  mastery_quiz: 'mastery_quiz.v3',
  flashcards: 'flashcards.v3',
  draft_vocab: 'draft_vocab.v3',
  daily_tip: 'daily_tip.v3',
  diagnostic_plan: 'diagnostic_plan.v3',
  speaking_turn: 'speaking_turn.v3',
  speaking_eval: 'speaking_eval.v3',
  speaking_coach: 'speaking_coach.v3',
  speaking_coach_opening: 'speaking_coach_opening.v3',
  speaking_tts: 'speaking_tts.v2',
  speaking_questions: 'speaking_questions.v3',
  live_coach: 'live_coach.v2',
  live_utterance: 'live_utterance.v3',
  toefl_sentence: 'toefl_sentence.v3',
  trial_check_writing: 'trial_check_writing.v1',
  trial_check_speaking: 'trial_check_speaking.v1',
  writing_outline: 'writing_outline.v1',
} as const;

export type AiFeatureKey = keyof typeof PROMPT_VERSIONS;

interface ModelRateSpec {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
  audioPerSecondUsd: number;
}

const MODEL_COST_RATES: Record<string, ModelRateSpec> = {
  [AI_MODELS.primary]: {
    inputPerMillionUsd: 0.15,
    outputPerMillionUsd: 0.6,
    audioPerSecondUsd: 0.0005,
  },
  [AI_MODELS.fast]: {
    inputPerMillionUsd: 0.075,
    outputPerMillionUsd: 0.3,
    audioPerSecondUsd: 0.00025,
  },
  [AI_MODELS.tts]: {
    inputPerMillionUsd: 0.075,
    outputPerMillionUsd: 0.6,
    audioPerSecondUsd: 0.00025,
  },
  [AI_MODELS.live]: {
    inputPerMillionUsd: 0.15,
    outputPerMillionUsd: 0.6,
    audioPerSecondUsd: 0.00042,
  },
};

export function resolveExternalModelProfile(raw?: string | null): ExternalModelProfile {
  if (typeof raw === 'string') {
    const normalized = raw.trim().toLowerCase();
    if (normalized === 'fast' || normalized.includes('lite')) {
      return 'fast';
    }
  }
  return 'primary';
}

export function resolveModelIdFromProfile(raw?: string | null): string {
  return resolveExternalModelProfile(raw) === 'fast' ? AI_MODELS.fast : AI_MODELS.primary;
}

export function isFastModelId(model: string): boolean {
  return model === AI_MODELS.fast;
}

export function resolveThinkingLevelForModel(model: string, desired: ThinkingLevel): ThinkingLevel {
  // Primary text model supports LOW/MEDIUM/HIGH (rejects MINIMAL with HTTP 400).
  if (model === AI_MODELS.primary && desired === ThinkingLevel.MINIMAL) {
    return ThinkingLevel.LOW;
  }
  return desired;
}

export const DETERMINISTIC_AI_SEED = 42;
export const EVALUATION_TEMPERATURE = 0.1;

export function getDeterministicGenerationConfig(
  model: string,
  thinkingLevel: ThinkingLevel,
  temperature = EVALUATION_TEMPERATURE
): {
  temperature: number;
  seed: number;
  thinkingConfig: { thinkingLevel: ThinkingLevel };
} {
  return {
    temperature,
    seed: DETERMINISTIC_AI_SEED,
    thinkingConfig: {
      thinkingLevel: resolveThinkingLevelForModel(model, thinkingLevel),
    },
  };
}

/**
 * Wraps user-supplied text in an explicit XML-style untrusted boundary and neutralizes
 * attempted closing tags inside the payload to defend against prompt injection.
 */
export function wrapUntrustedInput(tagName: string, rawText: string | undefined | null): string {
  const safeTag = tagName.replace(/[^a-z0-9_-]/gi, '_') || 'untrusted_input';
  const raw = String(rawText ?? '');
  const escaped = raw.replace(new RegExp(`</?${safeTag}\\b`, 'gi'), (m) =>
    m.replace('<', '[escaped_tag_open]')
  );
  return `<${safeTag}>\n${escaped}\n</${safeTag}>`;
}

function getConfiguredApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return apiKey;
}

export function isGeminiApiKeyConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY;
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

export function getAiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getConfiguredApiKey(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function getTtsAiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getConfiguredApiKey(),
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function getLiveAiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getConfiguredApiKey(),
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function estimateAiCostUsd(params: {
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  audioSeconds?: number;
}): number {
  const rate = MODEL_COST_RATES[params.model] ?? MODEL_COST_RATES[AI_MODELS.primary];
  const input = Math.max(0, Number(params.inputTokens) || 0);
  const output = Math.max(0, Number(params.outputTokens) || 0);
  const audioSec = Math.max(0, Number(params.audioSeconds) || 0);

  const cost =
    (input * rate.inputPerMillionUsd + output * rate.outputPerMillionUsd) / 1_000_000 +
    audioSec * rate.audioPerSecondUsd;

  return Number(cost.toFixed(6));
}

export function logModelFallback(params: {
  feature: string;
  fromModel: string;
  toModel: string;
  reason: string;
}): void {
  console.warn(
    `[ai-fallback] feature=${params.feature} from=${params.fromModel} to=${params.toModel} reason=${params.reason.slice(0, 220)}`
  );
}

export async function recordAiUsage(params: {
  userId?: number | null;
  feature: AiFeatureKey | string;
  model: string;
  promptVersion?: string;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
  inputTokens?: number;
  outputTokens?: number;
  audioSeconds?: number;
  latencyMs?: number;
  status?: 'success' | 'error';
}): Promise<void> {
  const userId = typeof params.userId === 'number' && params.userId > 0 ? params.userId : null;
  if (!userId) return;

  const inputTokens = Math.max(
    0,
    Math.round(params.inputTokens ?? params.usageMetadata?.promptTokenCount ?? 0)
  );
  const outputTokens = Math.max(
    0,
    Math.round(params.outputTokens ?? params.usageMetadata?.candidatesTokenCount ?? 0)
  );
  const audioSeconds = Math.max(0, Number((params.audioSeconds ?? 0).toFixed(2)));
  const latencyMs = Math.max(0, Math.round(params.latencyMs ?? 0));
  const costEstimate = estimateAiCostUsd({
    model: params.model,
    inputTokens,
    outputTokens,
    audioSeconds,
  });

  try {
    await db.insert(aiUsage).values({
      userId,
      feature: params.feature,
      model: params.model,
      promptVersion: params.promptVersion ?? null,
      inputTokens,
      outputTokens,
      audioSeconds,
      costEstimate,
      latencyMs,
      status: params.status === 'error' ? 'error' : 'success',
    });
  } catch (err) {
    console.warn(
      '[ai-usage] failed to persist usage row:',
      err instanceof Error ? err.message : String(err)
    );
  }
}

export async function listAiUsageRecords(params?: {
  userId?: number;
  limit?: number;
}): Promise<{
  records: AiUsageRecord[];
  summary: {
    totalRequests: number;
    totalTokens: number;
    estimatedCostUsd: number;
    avgLatencyMs: number;
    successRate: number;
  };
}> {
  const limit = Math.max(1, Math.min(200, params?.limit ?? 50));
  const whereClause = params?.userId ? eq(aiUsage.userId, params.userId) : undefined;

  const [rows, aggRows] = await Promise.all([
    db
      .select()
      .from(aiUsage)
      .where(whereClause)
      .orderBy(desc(aiUsage.createdAt))
      .limit(limit),
    db
      .select({
        totalRequests: sql<number>`count(*)::int`,
        totalTokens: sql<number>`coalesce(sum(${aiUsage.inputTokens} + ${aiUsage.outputTokens}), 0)::bigint`,
        estimatedCostUsd: sql<number>`coalesce(sum(${aiUsage.costEstimate}), 0)::real`,
        avgLatencyMs: sql<number>`coalesce(avg(${aiUsage.latencyMs}), 0)::real`,
        successCount: sql<number>`coalesce(sum(case when ${aiUsage.status} = 'success' then 1 else 0 end), 0)::int`,
      })
      .from(aiUsage)
      .where(whereClause),
  ]);

  const records: AiUsageRecord[] = rows.map((r) => ({
    id: `usage-${r.id}`,
    endpoint: r.feature,
    model: r.model,
    promptVersion: r.promptVersion ?? undefined,
    promptTokens: r.inputTokens,
    outputTokens: r.outputTokens,
    totalTokens: r.inputTokens + r.outputTokens,
    audioSeconds: r.audioSeconds,
    latencyMs: r.latencyMs,
    estimatedCostUsd: Number(Number(r.costEstimate || 0).toFixed(6)),
    status: r.status === 'error' ? 'error' : 'success',
    createdAt: r.createdAt.toISOString(),
  }));

  const agg = aggRows[0];
  const totalRequests = Number(agg?.totalRequests ?? 0);
  const totalTokens = Number(agg?.totalTokens ?? 0);
  const estimatedCostUsd = Number(Number(agg?.estimatedCostUsd ?? 0).toFixed(5));
  const avgLatencyMs = totalRequests > 0 ? Math.round(Number(agg?.avgLatencyMs ?? 0)) : 0;
  const successCount = Number(agg?.successCount ?? 0);
  const successRate = totalRequests > 0 ? Number((successCount / totalRequests).toFixed(2)) : 1;

  return {
    records,
    summary: {
      totalRequests,
      totalTokens,
      estimatedCostUsd,
      avgLatencyMs,
      successRate,
    },
  };
}

export function getDailyQuotaResetWindow(): {
  dayStart: Date;
  resetAt: string;
  retryAfterSec: number;
} {
  const now = new Date();
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
  const resetDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0)
  );
  const retryAfterSec = Math.max(1, Math.ceil((resetDate.getTime() - now.getTime()) / 1000));
  return {
    dayStart,
    resetAt: resetDate.toISOString(),
    retryAfterSec,
  };
}

export interface DailyAiUsageSnapshot {
  essayChecksToday: number;
  externalRequestsToday: number;
  liveCoachSecondsToday: number;
  resetAt: string;
  retryAfterSec: number;
}

export async function getUserDailyAiStats(userId: number): Promise<DailyAiUsageSnapshot> {
  const { dayStart, resetAt, retryAfterSec } = getDailyQuotaResetWindow();

  const [essayRes, totalRes, liveRes] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(aiUsage)
      .where(
        and(
          eq(aiUsage.userId, userId),
          gte(aiUsage.createdAt, dayStart),
          eq(aiUsage.status, 'success'),
          inArray(aiUsage.feature, ['writing_eval', 'writing_revise'])
        )
      ),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(aiUsage)
      .where(
        and(
          eq(aiUsage.userId, userId),
          gte(aiUsage.createdAt, dayStart),
          eq(aiUsage.status, 'success')
        )
      ),
    db
      .select({ totalSec: sql<number>`coalesce(sum(${aiUsage.audioSeconds}), 0)::real` })
      .from(aiUsage)
      .where(
        and(
          eq(aiUsage.userId, userId),
          gte(aiUsage.createdAt, dayStart),
          eq(aiUsage.feature, 'live_coach')
        )
      ),
  ]);

  return {
    essayChecksToday: Number(essayRes[0]?.count ?? 0),
    externalRequestsToday: Number(totalRes[0]?.count ?? 0),
    liveCoachSecondsToday: Number(liveRes[0]?.totalSec ?? 0),
    resetAt,
    retryAfterSec,
  };
}

export type QuotaViolationResult =
  | { ok: true; entitlements: UserEntitlements; stats: DailyAiUsageSnapshot }
  | {
      ok: false;
      status: number;
      code: 'QUOTA_EXCEEDED' | 'VIP_REQUIRED';
      quotaType: 'daily_essay_checks' | 'max_essay_words' | 'daily_live_coach_minutes' | 'daily_ai_requests' | 'vip_feature';
      resetAt: string;
      retryAfterSec: number;
      limit: number;
      used: number;
      error: string;
    };

function formatResetTimeRu(iso: string): string {
  try {
    return new Date(iso).toLocaleString('ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
    }) + ' UTC';
  } catch {
    return iso;
  }
}

export async function enforceEssayQuotaAndLength(params: {
  userId: number;
  tasks: Array<{ taskNumber: TaskNumber; wordCount: number }>;
  usesExternalAi: boolean;
}): Promise<QuotaViolationResult> {
  const [entitlements, stats] = await Promise.all([
    getEntitlements(params.userId),
    getUserDailyAiStats(params.userId),
  ]);

  for (const t of params.tasks) {
    const maxWords =
      t.taskNumber === 1
        ? entitlements.limits.maxEssayWordsTask1
        : entitlements.limits.maxEssayWordsTask2;
    if (t.wordCount > maxWords) {
      return {
        ok: false,
        status: 422,
        code: 'QUOTA_EXCEEDED',
        quotaType: 'max_essay_words',
        resetAt: stats.resetAt,
        retryAfterSec: stats.retryAfterSec,
        limit: maxWords,
        used: t.wordCount,
        error: `Превышен лимит объёма эссе для Task ${t.taskNumber} по тарифу «${entitlements.plan}»: ${t.wordCount} из максимум ${maxWords} слов.`,
      };
    }
  }

  if (params.usesExternalAi) {
    if (stats.essayChecksToday >= entitlements.limits.dailyEssayChecks) {
      return {
        ok: false,
        status: 429,
        code: 'QUOTA_EXCEEDED',
        quotaType: 'daily_essay_checks',
        resetAt: stats.resetAt,
        retryAfterSec: stats.retryAfterSec,
        limit: entitlements.limits.dailyEssayChecks,
        used: stats.essayChecksToday,
        error: `Дневной лимит ИИ-проверок эссе исчерпан (${stats.essayChecksToday}/${entitlements.limits.dailyEssayChecks} по тарифу «${entitlements.plan}»). Сброс лимита: ${formatResetTimeRu(stats.resetAt)}.`,
      };
    }

    if (stats.externalRequestsToday >= entitlements.limits.dailyExternalAiRequests) {
      return {
        ok: false,
        status: 429,
        code: 'QUOTA_EXCEEDED',
        quotaType: 'daily_ai_requests',
        resetAt: stats.resetAt,
        retryAfterSec: stats.retryAfterSec,
        limit: entitlements.limits.dailyExternalAiRequests,
        used: stats.externalRequestsToday,
        error: `Дневной лимит обращений к ИИ исчерпан (${stats.externalRequestsToday}/${entitlements.limits.dailyExternalAiRequests}). Сброс лимита: ${formatResetTimeRu(stats.resetAt)}.`,
      };
    }
  }

  return { ok: true, entitlements, stats };
}

export async function enforceDailyAiRequestQuota(userId: number): Promise<QuotaViolationResult> {
  const [entitlements, stats] = await Promise.all([
    getEntitlements(userId),
    getUserDailyAiStats(userId),
  ]);

  if (stats.externalRequestsToday >= entitlements.limits.dailyExternalAiRequests) {
    return {
      ok: false,
      status: 429,
      code: 'QUOTA_EXCEEDED',
      quotaType: 'daily_ai_requests',
      resetAt: stats.resetAt,
      retryAfterSec: stats.retryAfterSec,
      limit: entitlements.limits.dailyExternalAiRequests,
      used: stats.externalRequestsToday,
      error: `Дневной лимит ИИ-запросов исчерпан (${stats.externalRequestsToday}/${entitlements.limits.dailyExternalAiRequests} по тарифу «${entitlements.plan}»). Сброс: ${formatResetTimeRu(stats.resetAt)}.`,
    };
  }

  return { ok: true, entitlements, stats };
}

export async function enforceLiveCoachQuota(
  userId: number
): Promise<
  | { ok: true; entitlements: UserEntitlements; stats: DailyAiUsageSnapshot; remainingSeconds: number }
  | Extract<QuotaViolationResult, { ok: false }>
> {
  const [entitlements, stats] = await Promise.all([
    getEntitlements(userId),
    getUserDailyAiStats(userId),
  ]);

  if (!entitlements.isVip || !entitlements.limits.liveVoiceCoach || entitlements.limits.dailyLiveCoachMinutes <= 0) {
    return {
      ok: false,
      status: 403,
      code: 'VIP_REQUIRED',
      quotaType: 'vip_feature',
      resetAt: stats.resetAt,
      retryAfterSec: stats.retryAfterSec,
      limit: 0,
      used: 0,
      error: 'Live Coach доступен только при активной VIP-подписке.',
    };
  }

  const limitSeconds = entitlements.limits.dailyLiveCoachMinutes * 60;
  const remainingSeconds = Math.floor(limitSeconds - stats.liveCoachSecondsToday);
  if (remainingSeconds <= 0) {
    const usedMin = Math.round((stats.liveCoachSecondsToday / 60) * 10) / 10;
    return {
      ok: false,
      status: 429,
      code: 'QUOTA_EXCEEDED',
      quotaType: 'daily_live_coach_minutes',
      resetAt: stats.resetAt,
      retryAfterSec: stats.retryAfterSec,
      limit: entitlements.limits.dailyLiveCoachMinutes,
      used: usedMin,
      error: `Дневная квота минут Live Coach исчерпана (${usedMin}/${entitlements.limits.dailyLiveCoachMinutes} мин). Сброс лимита: ${formatResetTimeRu(stats.resetAt)}.`,
    };
  }

  return { ok: true, entitlements, stats, remainingSeconds };
}
