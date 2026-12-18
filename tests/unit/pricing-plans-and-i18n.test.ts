import { describe, expect, it } from 'vitest';
import {
  calculateServerPlanQuote,
  computeExamSprintDays,
  getPublicPlansCatalog,
  PLAN_LIMITS,
} from '../../server/config/plans.ts';
import { enTranslation } from '../../src/i18n/locales/en/index.ts';
import { ruTranslation } from '../../src/i18n/locales/ru/index.ts';

function flattenKeys(obj: unknown, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  if (!obj || typeof obj !== 'object') return out;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(out, flattenKeys(v, key));
    } else {
      out[key] = typeof v;
    }
  }
  return out;
}

describe('Server Plans Pricing & Strict RU/EN Locale Parity', () => {
  it('calculates authoritative server checkout quotes and enforces sprint/hidden rules', () => {
    const sprintQuote = calculateServerPlanQuote({
      planId: 'sprint',
      period: 'days',
      days: 10,
      paymentMethodId: 'card_usd',
    });
    expect(sprintQuote.amountUsd).toBe(9.0);
    expect(sprintQuote.durationDays).toBe(10);
    expect(sprintQuote.paymentCurrencyCode).toBe('USD');

    // Minimum floor on 1-day sprint ($1.50 minimum)
    const oneDaySprint = calculateServerPlanQuote({
      planId: 'sprint',
      period: 'days',
      days: 1,
      paymentMethodId: 'tjs_local',
    });
    expect(oneDaySprint.amountUsd).toBe(1.5);
    expect(oneDaySprint.paymentCurrencyCode).toBe('TJS');

    // Public catalog shows Free, VIP Month (standard), and Exam Sprint (hidden legacy pro omitted)
    const publicCatalog = getPublicPlansCatalog({ examDate: '2026-12-27' });
    expect(publicCatalog.map((p) => p.id)).toEqual(['free', 'standard', 'sprint']);
    expect(publicCatalog.some((p) => p.id === 'pro')).toBe(false);

    // Hidden legacy pro remains available for internal resolution & limits
    const fullCatalog = getPublicPlansCatalog({ includeHidden: true });
    expect(fullCatalog.find((p) => p.id === 'pro')?.hidden).toBe(true);
    expect(PLAN_LIMITS.free.dailyEssayChecks).toBeLessThan(PLAN_LIMITS.standard.dailyEssayChecks);
    expect(computeExamSprintDays('invalid-date', 7).days).toBe(7);
  });

  it('maintains strict 1:1 key parity across all Russian and English UI translation modules', () => {
    const enKeys = flattenKeys(enTranslation);
    const ruKeys = flattenKeys(ruTranslation);

    const missingInRu = Object.keys(enKeys).filter((k) => !(k in ruKeys));
    const missingInEn = Object.keys(ruKeys).filter((k) => !(k in enKeys));

    expect(missingInRu).toEqual([]);
    expect(missingInEn).toEqual([]);
    expect(Object.keys(enKeys).length).toBeGreaterThan(3000);
  });
});
