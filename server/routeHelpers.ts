import type express from 'express';
import type { AuthRequest } from '../src/middleware/auth.ts';
import type {
  AssessmentEngineMode,
  EvaluationSettings,
  TaskEvaluation,
  TimeDistributionBreakdown,
  WritingTask,
} from '../src/types/ielts.ts';
import {
  checkRevisionStreamWithAI,
  evaluateEssayStreamWithAI,
  type GeminiProgressUpdate,
} from './gemini.ts';
import type { QuotaViolationResult } from './config/ai.ts';
import { evaluateEssayWithInternalExaminer } from './internalExaminer/index.ts';
import { buildExaminerComparison } from './examinerComparison.ts';
import { recordAiFailureMetric } from './monitoring.ts';

const aiRateWindowMs = 60_000;
const aiMaxRequestsPerMin = 30;
const aiRequestLog = new Map<string, number[]>();

export function checkAiRateLimit(key: string): boolean {
  const now = Date.now();
  if (aiRequestLog.size > 5000) {
    for (const [k, list] of aiRequestLog.entries()) {
      const fresh = list.filter((t) => now - t < aiRateWindowMs);
      if (fresh.length === 0) aiRequestLog.delete(k);
      else aiRequestLog.set(k, fresh);
    }
  }
  const timestamps = (aiRequestLog.get(key) ?? []).filter((t) => now - t < aiRateWindowMs);
  if (timestamps.length >= aiMaxRequestsPerMin) {
    aiRequestLog.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  aiRequestLog.set(key, timestamps);
  return true;
}

export function getRateLimitKey(req: AuthRequest): string {
  return req.user?.uid || req.ip || 'local';
}

export function validateImagePayload(imageUrl?: string): string | null {
  if (!imageUrl) return null;
  if (imageUrl.startsWith('/src/assets/')) return null;
  if (imageUrl.startsWith('data:')) {
    const match = imageUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i);
    if (!match) {
      return 'Поддерживаются только изображения PNG, JPEG или WebP.';
    }
    const approxBytes = (match[2].length * 3) / 4;
    if (approxBytes > 5 * 1024 * 1024) {
      return 'Размер изображения не должен превышать 5 МБ.';
    }
    return null;
  }
  return 'Некорректный формат изображения.';
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  recordAiFailureMetric('gemini', msg);
  if (msg.includes('GEMINI_API_KEY')) {
    return {
      status: 500,
      message: 'Серверный ключ Gemini API не настроен. Проверьте Secrets в панели управления.',
    };
  }
  if (msg.includes('GenerateRequestsPerDay') || msg.includes('free_tier_requests')) {
    return {
      status: 429,
      message:
        'Исчерпан дневной лимит запросов бесплатного тарифа Gemini API (20 запросов/день). Повторите позже или переключитесь на Internal IELTS Examiner.',
    };
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Превышен лимит запросов к ИИ. Подождите 30–60 секунд или выберите Internal IELTS Examiner.',
    };
  }
  if (msg.includes('503') || msg.includes('UNAVAILABLE')) {
    return {
      status: 503,
      message:
        'Сервис ИИ временно перегружен из-за высокой нагрузки. Ваш текст сохранён — повторите отправку или используйте Internal IELTS Examiner.',
    };
  }
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Ошибка доступа к Gemini API. Проверьте корректность API-ключа.',
    };
  }
  return {
    status: 500,
    message: 'Ошибка при обработке запроса. Повторите попытку позже.',
  };
}

export function sendQuotaError(
  res: express.Response,
  q: Extract<QuotaViolationResult, { ok: false }>
): void {
  if (q.retryAfterSec > 0) {
    res.setHeader('Retry-After', String(Math.ceil(q.retryAfterSec)));
  }
  res.status(q.status).json({
    code: q.code,
    quotaType: q.quotaType,
    resetAt: q.resetAt,
    retryAfterSec: q.retryAfterSec,
    limit: q.limit,
    used: q.used,
    error: q.error,
  });
}

export function sanitizeTimeDistribution(raw: unknown): TimeDistributionBreakdown | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Record<string, unknown>;
  const planningSec = Math.max(0, Math.round(Number(candidate.planningSec) || 0));
  const writingSec = Math.max(0, Math.round(Number(candidate.writingSec) || 0));
  const reviewingSec = Math.max(0, Math.round(Number(candidate.reviewingSec) || 0));
  const sum = planningSec + writingSec + reviewingSec;
  if (sum <= 0) return undefined;
  return {
    planningSec,
    writingSec,
    reviewingSec,
    totalSec: sum,
    source: candidate.source === 'estimated' ? 'estimated' : 'tracked',
  };
}

export function computeEtaSeconds(percent: number, elapsedMs: number): number | null {
  const elapsedSec = elapsedMs / 1000;
  if (percent < 15 || elapsedSec < 1.5 || percent >= 100) return null;
  const raw = Math.round((elapsedSec * (100 - percent)) / percent);
  return Math.max(1, Math.min(90, raw));
}

export function initSseResponse(res: express.Response): void {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
}

export function writeSseEvent(res: express.Response, event: string, data: unknown): void {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export async function runSinglePartAssessment(params: {
  task: WritingTask;
  essayText: string;
  settings: EvaluationSettings;
  engineMode: AssessmentEngineMode;
  userId?: number;
  onProgress?: (u: GeminiProgressUpdate) => void;
  previousEval?: TaskEvaluation;
  originalEssay?: string;
}): Promise<{
  evaluation: TaskEvaluation;
  secondaryEvaluation?: TaskEvaluation;
  comparisonReport?: ReturnType<typeof buildExaminerComparison>;
}> {
  const { task, essayText, settings, engineMode, userId, onProgress, previousEval, originalEssay } = params;

  if (engineMode === 'internal') {
    onProgress?.({
      percent: 32,
      stageKey: 'checklist',
      stage: 'Internal IELTS Examiner: структурный и смысловой разбор',
      detail: 'Анализируем синтаксис, коллокации, точность данных и требования задания…',
      charsReceived: essayText.length,
      annotationsDetected: 0,
    });
    const internalEval = evaluateEssayWithInternalExaminer(
      task,
      essayText,
      settings,
      previousEval,
      originalEssay
    );
    onProgress?.({
      percent: 90,
      stageKey: 'criteria',
      stage: 'Расчёт баллов и пошаговый разбор предложений',
      detail: `Готово замечаний: ${internalEval.annotations.length}`,
      charsReceived: essayText.length,
      annotationsDetected: internalEval.annotations.length,
    });
    return { evaluation: internalEval };
  }

  if (engineMode === 'external') {
    const extEval =
      previousEval && originalEssay
        ? await checkRevisionStreamWithAI(task, originalEssay, previousEval, essayText, settings, onProgress, userId)
        : await evaluateEssayStreamWithAI(task, essayText, settings, onProgress, userId);
    return { evaluation: extEval };
  }

  const internalEval = evaluateEssayWithInternalExaminer(
    task,
    essayText,
    settings,
    previousEval,
    originalEssay
  );

  onProgress?.({
    percent: 22,
    stageKey: 'checklist',
    stage: 'Internal Examiner завершил разбор · ждём External AI',
    detail: `Internal Band: ${internalEval.taskBand.toFixed(1)} (${internalEval.annotations.length} заметок). Сравниваем с External AI…`,
    charsReceived: essayText.length,
    annotationsDetected: internalEval.annotations.length,
  });

  try {
    const extEval =
      previousEval && originalEssay
        ? await checkRevisionStreamWithAI(task, originalEssay, previousEval, essayText, settings, onProgress, userId)
        : await evaluateEssayStreamWithAI(task, essayText, settings, onProgress, userId);

    const comparisonReport = buildExaminerComparison(
      internalEval,
      extEval,
      settings.feedbackLanguage
    );
    return {
      evaluation: internalEval,
      secondaryEvaluation: extEval,
      comparisonReport,
    };
  } catch (err) {
    const formatted = formatGeminiError(err);
    return {
      evaluation: {
        ...internalEval,
        chartUncertaintyNote: `External AI недоступен для сравнения (${formatted.message}). Показана независимая оценка Internal IELTS Examiner; вы можете повторить запуск второго движка кнопкой в отчёте.`,
      },
    };
  }
}
