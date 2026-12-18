import { beforeEach, describe, expect, it } from 'vitest';
import { computeCriterionDeltaReport } from '../../server/notifications/weeklyReportBuilder.ts';
import { handleTelegramWebhook } from '../../server/notifications/telegramBot.ts';
import {
  buildHealthzPayload,
  checkDatabaseReadiness,
  getMonitoringMetricsSnapshot,
  recordHttpOutcome,
  resetMonitoringStateForTest,
  triggerAlert,
} from '../../server/monitoring.ts';

describe('Notifications, Weekly Report & Monitoring Integration', () => {
  beforeEach(() => {
    resetMonitoringStateForTest();
  });

  it('formats weekly criterion improvement headline accurately (e.g. CC 5.5 -> 6.0)', () => {
    const now = new Date('2026-12-17T12:00:00Z');
    const report = computeCriterionDeltaReport({
      now,
      uiLanguage: 'ru',
      essayRows: [
        // Previous week (8-14 days ago)
        { createdAt: new Date('2026-12-06T10:00:00Z'), overall: 5.5, trTa: 5.5, cc: 5.5, lr: 5.5, gra: 5.5 },
        // Current week (0-7 days ago)
        { createdAt: new Date('2026-12-15T10:00:00Z'), overall: 6.0, trTa: 5.5, cc: 6.0, lr: 5.5, gra: 5.5 },
      ],
      speakingRows: [],
    });

    const cc = report.criterionDeltas.find((c) => c.code === 'CC');
    expect(cc?.previousAvg).toBe(5.5);
    expect(cc?.currentAvg).toBe(6.0);
    expect(cc?.delta).toBe(0.5);
    expect(cc?.improved).toBe(true);
    expect(report.headlineSummary).toContain('CC вырос с 5.5 до 6.0');
  });

  it('rejects Telegram webhook with invalid secret token when configured', async () => {
    const prevSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
    process.env.TELEGRAM_WEBHOOK_SECRET = 'expected-secret-123';
    try {
      const denied = await handleTelegramWebhook({
        payload: { message: { text: '/start' } },
        secretHeader: 'wrong-secret',
      });
      expect(denied.ok).toBe(false);
      expect(denied.status).toBe(401);
      expect(denied.handled).toBe('invalid_secret');
    } finally {
      if (prevSecret === undefined) delete process.env.TELEGRAM_WEBHOOK_SECRET;
      else process.env.TELEGRAM_WEBHOOK_SECRET = prevSecret;
    }
  });

  it('reports /api/healthz ok (200) when DB passes and degraded (503) + alert when DB fails', async () => {
    const healthy = await buildHealthzPayload(async () => {});
    expect(healthy.httpStatus).toBe(200);
    expect(healthy.body.status).toBe('ok');
    expect(healthy.body.checks.database.ok).toBe(true);

    const dbDown = await checkDatabaseReadiness(async () => {
      throw new Error('ECONNREFUSED');
    });
    expect(dbDown.ok).toBe(false);
    expect(dbDown.error).toContain('ECONNREFUSED');

    const degraded = await buildHealthzPayload(async () => {
      throw new Error('SQL pool exhausted');
    });
    expect(degraded.httpStatus).toBe(503);
    expect(degraded.body.status).toBe('degraded');

    const snap = getMonitoringMetricsSnapshot();
    expect(snap.recentAlerts.some((a) => a.code === 'DB_UNREACHABLE')).toBe(true);
  });

  it('triggers HTTP_5XX_SPIKE alert and dispatches webhook with cooldown deduplication', async () => {
    const sentUrls: string[] = [];
    const dispatcher = async (url: string) => {
      sentUrls.push(url);
    };

    const first = await triggerAlert({
      severity: 'critical',
      code: 'CUSTOM_ALERT',
      message: 'Test critical incident',
      webhookDispatcher: dispatcher,
    });
    const secondImmediate = await triggerAlert({
      severity: 'critical',
      code: 'CUSTOM_ALERT',
      message: 'Duplicate within cooldown',
      webhookDispatcher: dispatcher,
    });

    expect(first.dispatched).toBe(true);
    expect(secondImmediate.dispatched).toBe(false);
    expect(sentUrls.length).toBe(1);

    for (let i = 0; i < 5; i++) {
      recordHttpOutcome(500, 120);
    }
    const snap = getMonitoringMetricsSnapshot();
    expect(snap.requests.status5xx).toBe(5);
    expect(snap.recentAlerts.some((a) => a.code === 'HTTP_5XX_SPIKE')).toBe(true);
  });
});
