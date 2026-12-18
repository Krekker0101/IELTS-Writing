import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { sql } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import { isGeminiApiKeyConfigured } from './config/ai.ts';
import { AUDIO_STORAGE_CONFIG } from './config/storage.ts';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LOG_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_RE = /(password|secret|token|apikey|api_key|authorization|cookie)/i;

function getConfiguredLogLevel(): LogLevel {
  const raw = (process.env.LOG_LEVEL || 'info').trim().toLowerCase();
  if (raw === 'debug' || raw === 'info' || raw === 'warn' || raw === 'error') {
    return raw;
  }
  return 'info';
}

export function sanitizeLogMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(meta)) {
    if (SENSITIVE_KEY_RE.test(key)) {
      out[key] = '[REDACTED]';
    } else if (val instanceof Error) {
      out[key] = { name: val.name, message: val.message };
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
      out[key] = sanitizeLogMeta(val as Record<string, unknown>);
    } else {
      out[key] = val;
    }
  }
  return out;
}

export function emitStructuredLog(
  level: LogLevel,
  event: string,
  meta?: Record<string, unknown>
): void {
  const configured = getConfiguredLogLevel();
  if (LOG_PRIORITY[level] < LOG_PRIORITY[configured]) return;
  // Keep test runs quiet for routine info/debug logs unless explicitly enabled
  if (process.env.NODE_ENV === 'test' && level === 'info' && !process.env.ENABLE_TEST_LOGS) {
    return;
  }

  const record = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(sanitizeLogMeta(meta) ?? {}),
  };
  const serialized = JSON.stringify(record);
  if (level === 'error') {
    console.error(serialized);
  } else if (level === 'warn') {
    console.warn(serialized);
  } else {
    console.log(serialized);
  }
}

export const logger = {
  debug: (event: string, meta?: Record<string, unknown>) => emitStructuredLog('debug', event, meta),
  info: (event: string, meta?: Record<string, unknown>) => emitStructuredLog('info', event, meta),
  warn: (event: string, meta?: Record<string, unknown>) => emitStructuredLog('warn', event, meta),
  error: (event: string, meta?: Record<string, unknown>) => emitStructuredLog('error', event, meta),
};

export interface AlertRecord {
  id: string;
  severity: 'warning' | 'critical';
  code: string;
  message: string;
  createdAt: string;
  meta?: Record<string, unknown>;
}

const ALERT_COOLDOWN_MS = 5 * 60 * 1000;
const recentAlerts: AlertRecord[] = [];
const lastAlertSentAt = new Map<string, number>();

const rollingMetrics = {
  startedAt: Date.now(),
  totalRequests: 0,
  status2xx: 0,
  status4xx: 0,
  status5xx: 0,
  aiErrors: 0,
  recent5xxTimestamps: [] as number[],
  totalLatencyMs: 0,
};

export function resetMonitoringStateForTest(): void {
  recentAlerts.length = 0;
  lastAlertSentAt.clear();
  rollingMetrics.startedAt = Date.now();
  rollingMetrics.totalRequests = 0;
  rollingMetrics.status2xx = 0;
  rollingMetrics.status4xx = 0;
  rollingMetrics.status5xx = 0;
  rollingMetrics.aiErrors = 0;
  rollingMetrics.recent5xxTimestamps = [];
  rollingMetrics.totalLatencyMs = 0;
}

export async function triggerAlert(params: {
  severity: 'warning' | 'critical';
  code: string;
  message: string;
  meta?: Record<string, unknown>;
  webhookDispatcher?: (url: string, body: AlertRecord) => Promise<void>;
}): Promise<{ dispatched: boolean; alert: AlertRecord }> {
  const now = Date.now();
  const alert: AlertRecord = {
    id: crypto.randomUUID(),
    severity: params.severity,
    code: params.code,
    message: params.message,
    createdAt: new Date(now).toISOString(),
    meta: sanitizeLogMeta(params.meta),
  };

  recentAlerts.unshift(alert);
  if (recentAlerts.length > 50) {
    recentAlerts.length = 50;
  }

  emitStructuredLog('error', 'system_alert', {
    alertCode: alert.code,
    severity: alert.severity,
    message: alert.message,
    meta: alert.meta,
  });

  const lastAt = lastAlertSentAt.get(alert.code) ?? 0;
  const cooldownElapsed = now - lastAt >= ALERT_COOLDOWN_MS;
  const webhookUrl = (process.env.ALERT_WEBHOOK_URL || '').trim();

  if (!cooldownElapsed || (!webhookUrl && !params.webhookDispatcher)) {
    return { dispatched: false, alert };
  }

  lastAlertSentAt.set(alert.code, now);
  try {
    if (params.webhookDispatcher) {
      await params.webhookDispatcher(webhookUrl || 'mock://alert', alert);
    } else if (webhookUrl) {
      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(alert),
      });
    }
    return { dispatched: true, alert };
  } catch (err) {
    logger.warn('alert_webhook_failed', {
      alertCode: alert.code,
      error: err instanceof Error ? err.message : String(err),
    });
    return { dispatched: false, alert };
  }
}

export function recordHttpOutcome(status: number, durationMs: number): void {
  rollingMetrics.totalRequests += 1;
  rollingMetrics.totalLatencyMs += Math.max(0, durationMs);
  if (status >= 500) {
    rollingMetrics.status5xx += 1;
    const now = Date.now();
    rollingMetrics.recent5xxTimestamps.push(now);
    rollingMetrics.recent5xxTimestamps = rollingMetrics.recent5xxTimestamps.filter(
      (ts) => now - ts <= 5 * 60 * 1000
    );
    if (rollingMetrics.recent5xxTimestamps.length >= 5) {
      void triggerAlert({
        severity: 'critical',
        code: 'HTTP_5XX_SPIKE',
        message: `Detected ${rollingMetrics.recent5xxTimestamps.length} server 5xx responses within 5 minutes.`,
        meta: { recentCount: rollingMetrics.recent5xxTimestamps.length },
      });
    }
  } else if (status >= 400) {
    rollingMetrics.status4xx += 1;
  } else {
    rollingMetrics.status2xx += 1;
  }
}

export function recordAiFailureMetric(feature: string, errorMessage: string): void {
  rollingMetrics.aiErrors += 1;
  logger.warn('ai_execution_failure', {
    feature,
    errorMessage: errorMessage.slice(0, 240),
  });
  if (rollingMetrics.aiErrors % 10 === 0) {
    void triggerAlert({
      severity: 'warning',
      code: 'AI_ERROR_THRESHOLD',
      message: `Accumulated ${rollingMetrics.aiErrors} AI call failures since boot.`,
      meta: { latestFeature: feature },
    });
  }
}

export function requestMonitoringMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const incomingId = req.headers['x-request-id'];
  const requestId =
    typeof incomingId === 'string' && incomingId.trim().length > 0 && incomingId.length <= 64
      ? incomingId.trim()
      : crypto.randomUUID();

  res.setHeader('x-request-id', requestId);
  const startNs = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
    const pathClean = req.originalUrl.split('?')[0];
    if (pathClean.startsWith('/api')) {
      recordHttpOutcome(res.statusCode, durationMs);
      const level: LogLevel =
        res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      emitStructuredLog(level, 'http_request', {
        requestId,
        method: req.method,
        path: pathClean,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 10) / 10,
      });
    }
  });

  next();
}

export type DbReadinessProbeFn = () => Promise<void>;

const defaultDbProbe: DbReadinessProbeFn = async () => {
  await db.execute(sql`SELECT 1`);
};

export async function checkDatabaseReadiness(
  probeFn: DbReadinessProbeFn = defaultDbProbe
): Promise<{
  ok: boolean;
  latencyMs: number;
  error?: string;
}> {
  const start = Date.now();
  try {
    await probeFn();
    return {
      ok: true,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database readiness probe failed';
    void triggerAlert({
      severity: 'critical',
      code: 'DB_UNREACHABLE',
      message: 'PostgreSQL readiness check failed.',
      meta: { error: message },
    });
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: message,
    };
  }
}

export async function buildHealthzPayload(probeFn?: DbReadinessProbeFn): Promise<{
  httpStatus: number;
  body: {
    status: 'ok' | 'degraded';
    timestamp: string;
    uptimeSec: number;
    checks: {
      database: { ok: boolean; latencyMs: number; error?: string };
      geminiConfigured: boolean;
      audioStorageDriver: string;
    };
  };
}> {
  const dbCheck = await checkDatabaseReadiness(probeFn);
  const ok = dbCheck.ok;
  return {
    httpStatus: ok ? 200 : 503,
    body: {
      status: ok ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      uptimeSec: Math.round((Date.now() - rollingMetrics.startedAt) / 1000),
      checks: {
        database: dbCheck,
        geminiConfigured: isGeminiApiKeyConfigured(),
        audioStorageDriver: AUDIO_STORAGE_CONFIG.driver,
      },
    },
  };
}

export function getMonitoringMetricsSnapshot() {
  const avgLatencyMs =
    rollingMetrics.totalRequests > 0
      ? Math.round((rollingMetrics.totalLatencyMs / rollingMetrics.totalRequests) * 10) / 10
      : 0;
  const mem = process.memoryUsage();
  return {
    uptimeSec: Math.round((Date.now() - rollingMetrics.startedAt) / 1000),
    requests: {
      total: rollingMetrics.totalRequests,
      status2xx: rollingMetrics.status2xx,
      status4xx: rollingMetrics.status4xx,
      status5xx: rollingMetrics.status5xx,
      avgLatencyMs,
    },
    aiErrors: rollingMetrics.aiErrors,
    memoryMb: {
      rss: Math.round(mem.rss / (1024 * 1024)),
      heapUsed: Math.round(mem.heapUsed / (1024 * 1024)),
    },
    recentAlerts: [...recentAlerts],
  };
}
