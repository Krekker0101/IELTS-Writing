import express from 'express';
import { requireAdmin, type AuthRequest } from '../../src/middleware/auth.ts';
import { verifyFirebaseIdToken } from '../../src/lib/firebase-admin.ts';
import {
  assignStaffRoleByEmail,
  createPendingCheckout,
  createPromoCode,
  deletePromoCode,
  getAdminFunnelAnalytics,
  getOrCreateUser,
  getUserAccessState,
  getUserLatestExamDate,
  giftUserSubscription,
  listAdminPromoCodes,
  listAdminUsersAnalytics,
  recordFunnelEvent,
  redeemPromoCode,
  revokeUserSubscription,
  updatePromoCodeStatus,
  updateUserCountryPreference,
} from '../../src/db/users.ts';
import {
  normalizeCountryCode,
  PLAN_CATALOG,
  type BillingPeriod,
  type PaidSubscriptionTier,
  type UserRole,
} from '../../src/utils/pricing.ts';
import {
  calculateServerPlanQuote,
  getPublicPlansCatalog,
  PAYMENT_METHODS,
} from '../config/plans.ts';
import { listSupportedPaymentAdapters } from '../payments/PaymentProvider.ts';
import { listAiUsageRecords } from '../config/ai.ts';
import { runInternalCalibration } from '../calibrationDataset.ts';
import { readUserDb, withUserLock, writeUserDb } from '../dbStore.ts';
import {
  adminGiftBodySchema,
  adminStaffBodySchema,
  analyticsFunnelBodySchema,
  billingCheckoutBodySchema,
  billingCountryBodySchema,
  billingSubscribeBodySchema,
  createPromoBodySchema,
  redeemPromoBodySchema,
  validateBody,
} from '../schemas.ts';

export function createBillingAndAdminRouter(): express.Router {
  const router = express.Router();

  // ================= BILLING, COUNTRY/CURRENCY & VIP SUBSCRIPTIONS =================

  router.get('/billing/plans', async (req: AuthRequest, res) => {
    const user = req.dbUser;
    const queryExamDate = typeof req.query.examDate === 'string' ? req.query.examDate.trim() : null;
    const resolvedExamDate =
      queryExamDate || (user ? await getUserLatestExamDate(user.id) : null);
    const sprintDaysOverride =
      typeof req.query.days === 'string' && Number.isFinite(Number(req.query.days))
        ? Number(req.query.days)
        : null;
    const includeHidden =
      req.query.includeHidden === '1' && req.accessState?.isAdmin === true;

    res.json({
      plans: getPublicPlansCatalog({
        includeHidden,
        examDate: resolvedExamDate,
        countryCode: req.accessState?.countryCode,
        sprintDaysOverride,
      }),
      examDateUsed: resolvedExamDate,
      paymentMethods: PAYMENT_METHODS,
      paymentAdapters: listSupportedPaymentAdapters(),
    });
  });

  router.get('/billing/quote', (req: AuthRequest, res) => {
    const planIdRaw =
      typeof req.query.planId === 'string'
        ? req.query.planId
        : typeof req.query.tier === 'string'
        ? req.query.tier
        : 'standard';
    const periodRaw = typeof req.query.period === 'string' ? req.query.period : undefined;
    const days = typeof req.query.days === 'string' ? Number(req.query.days) : undefined;
    const paymentMethodId =
      typeof req.query.paymentMethodId === 'string' ? req.query.paymentMethodId : undefined;
    const displayCountry =
      typeof req.query.country === 'string'
        ? req.query.country
        : req.accessState?.countryCode;

    const quote = calculateServerPlanQuote({
      planId: planIdRaw,
      period: periodRaw,
      days,
      paymentMethodId,
      displayCountryCode: displayCountry,
    });

    res.json({
      planId: quote.planId,
      tier: quote.planId,
      period: quote.period,
      durationDays: quote.durationDays,
      amountUsd: quote.amountUsd,
      paymentMethodId: quote.paymentMethod.id,
      paymentCurrencyCode: quote.paymentCurrencyCode,
      paymentAmountLocal: quote.paymentAmountLocal,
      countryCode: quote.displayCountryCode,
      currencyCode: quote.displayCurrencyCode,
      localAmount: quote.displayAmountLocal,
      allCurrencies: quote.allCurrencies,
    });
  });

  router.post('/billing/country', validateBody(billingCountryBodySchema), async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const { countryCode } = req.body as { countryCode: string };
    const updated = await updateUserCountryPreference(user.id, normalizeCountryCode(countryCode));
    if (!updated) {
      res.status(404).json({ error: 'Пользователь не найден.' });
      return;
    }
    const access = await getUserAccessState(updated);
    res.json({ ok: true, access });
  });

  router.post('/billing/checkout', validateBody(billingCheckoutBodySchema), async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const currentAccess = req.accessState ?? (await getUserAccessState(user));
    const body = req.body as {
      planId?: PaidSubscriptionTier;
      tier?: PaidSubscriptionTier;
      period?: BillingPeriod;
      days?: number;
      paymentMethodId?: string;
    };

    if (currentAccess.isFreeAdminAccess) {
      res.json({
        ok: true,
        alreadyFreeAdmin: true,
        access: currentAccess,
        message: 'У вас уже есть полный бесплатный доступ ко всем VIP-функциям.',
      });
      return;
    }

    const rawPlan = body.planId ?? body.tier;
    const planId: PaidSubscriptionTier =
      rawPlan === 'sprint' || rawPlan === 'pro' ? rawPlan : 'standard';
    const def = PLAN_CATALOG[planId];
    const period: BillingPeriod =
      body.period && def.allowedPeriods.includes(body.period) ? body.period : def.defaultPeriod;

    try {
      const { checkout, quote } = await createPendingCheckout({
        user,
        planId,
        period,
        days: body.days,
        paymentMethodId: body.paymentMethodId,
      });

      await recordFunnelEvent({
        eventName: 'checkout_start',
        userId: user.id,
        source: 'pricing_view',
        metadata: {
          planId: quote.planId,
          period: quote.period,
          durationDays: quote.durationDays,
          amountUsd: quote.amountUsd,
          currency: quote.paymentCurrencyCode,
        },
      });

      res.status(202).json({
        ok: true,
        status: checkout.status,
        configured: checkout.configured,
        externalPaymentId: checkout.externalPaymentId,
        checkoutUrl: checkout.checkoutUrl,
        message: checkout.message,
        quote: {
          planId: quote.planId,
          period: quote.period,
          durationDays: quote.durationDays,
          amountUsd: quote.amountUsd,
          paymentMethodId: quote.paymentMethod.id,
          paymentCurrencyCode: quote.paymentCurrencyCode,
          paymentAmountLocal: quote.paymentAmountLocal,
          allCurrencies: quote.allCurrencies,
        },
      });
    } catch (err) {
      console.error('[billing/checkout] failed:', err);
      res.status(500).json({
        error: 'Не удалось создать платёжную сессию.',
      });
    }
  });

  // Legacy direct activation endpoint disabled: VIP is granted only via verified payment webhook, promo code, gift, or staff role.
  router.post('/billing/subscribe', validateBody(billingSubscribeBodySchema), async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const currentAccess = req.accessState ?? (await getUserAccessState(user));
    if (currentAccess.isFreeAdminAccess) {
      res.json({
        ok: true,
        alreadyFreeAdmin: true,
        access: currentAccess,
        message: 'У вас уже есть полный бесплатный доступ ко всем VIP-функциям.',
      });
      return;
    }
    res.status(402).json({
      ok: false,
      code: 'PAYMENT_REQUIRED',
      error:
        'Прямая активация подписки без подтверждённой оплаты отключена. Оформите платёж через /api/billing/checkout или активируйте промокод.',
    });
  });

  // ================= ADMIN USERS, COUNTRY/TARIFF ANALYTICS, GIFTING & STAFF =================

  router.get('/admin/users', requireAdmin, async (_req: AuthRequest, res) => {
    try {
      const analytics = await listAdminUsersAnalytics();
      res.json(analytics);
    } catch (err) {
      console.error('[admin/users] failed:', err);
      res.status(500).json({
        error: 'Не удалось загрузить статистику пользователей.',
      });
    }
  });

  router.post('/admin/users/:userId/gift', requireAdmin, validateBody(adminGiftBodySchema), async (req: AuthRequest, res) => {
    const adminUser = req.dbUser!;
    const targetUserId = Number(req.params.userId);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      res.status(400).json({ error: 'Некорректный ID пользователя.' });
      return;
    }
    const body = req.body as {
      tier?: PaidSubscriptionTier;
      period?: BillingPeriod;
      days?: number;
      durationDays?: number;
      note?: string;
      giftNote?: string;
    };
    const tier: PaidSubscriptionTier =
      body.tier === 'sprint' || body.tier === 'pro' ? body.tier : 'standard';
    const def = PLAN_CATALOG[tier];
    const period: BillingPeriod =
      body.period && def.allowedPeriods.includes(body.period) ? body.period : def.defaultPeriod;
    const resolvedDurationDays = body.durationDays ?? body.days;
    const resolvedGiftNote = body.giftNote ?? body.note;

    try {
      const updated = await giftUserSubscription({
        targetUserId,
        adminEmail: adminUser.email,
        tier,
        period,
        durationDays: resolvedDurationDays,
        note: resolvedGiftNote,
      });
      if (!updated) {
        res.status(404).json({ error: 'Пользователь не найден.' });
        return;
      }
      const analytics = await listAdminUsersAnalytics();
      res.json({ ok: true, analytics });
    } catch (err) {
      console.error('[admin/gift] failed:', err);
      res.status(500).json({
        error: 'Не удалось подарить подписку.',
      });
    }
  });

  router.delete('/admin/users/:userId/subscription', requireAdmin, async (req: AuthRequest, res) => {
    const targetUserId = Number(req.params.userId);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      res.status(400).json({ error: 'Некорректный ID пользователя.' });
      return;
    }
    const updated = await revokeUserSubscription(targetUserId);
    if (!updated) {
      res.status(404).json({ error: 'Пользователь не найден.' });
      return;
    }
    const analytics = await listAdminUsersAnalytics();
    res.json({ ok: true, analytics });
  });

  router.post('/admin/staff', requireAdmin, validateBody(adminStaffBodySchema), async (req: AuthRequest, res) => {
    const adminUser = req.dbUser!;
    const body = req.body as {
      email: string;
      role?: UserRole;
      note?: string;
    };
    const role: UserRole =
      body.role === 'admin' || body.role === 'manager' ? body.role : 'user';

    if (
      body.email &&
      body.email.trim().toLowerCase() === adminUser.email.trim().toLowerCase() &&
      role !== 'admin'
    ) {
      res.status(400).json({ error: 'Нельзя снять права администратора с самого себя.' });
      return;
    }

    const outcome = await assignStaffRoleByEmail({
      email: body.email ?? '',
      role,
      assignedByEmail: adminUser.email,
      note: body.note,
    });
    if (!outcome.ok) {
      res.status(400).json({ error: outcome.error || 'Не удалось обновить роль сотрудника.' });
      return;
    }
    const analytics = await listAdminUsersAnalytics();
    res.json({ ok: true, analytics });
  });

  // ================= VIP PROMO CODES & ADMIN ANALYTICS / CALIBRATION =================

  router.post('/billing/redeem-promo', validateBody(redeemPromoBodySchema), async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const body = req.body as { code: string };

    try {
      const outcome = await redeemPromoCode({
        userId: user.id,
        rawCode: body.code,
      });
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json(outcome);
    } catch (err) {
      console.error('[billing/redeem-promo] failed:', err);
      res.status(500).json({
        error: 'Не удалось применить промокод.',
      });
    }
  });

  router.get('/admin/promo-codes', requireAdmin, async (_req: AuthRequest, res) => {
    try {
      const data = await listAdminPromoCodes();
      res.json(data);
    } catch (err) {
      console.error('[admin/promo-codes] list failed:', err);
      res.status(500).json({
        error: 'Не удалось загрузить список промокодов.',
      });
    }
  });

  router.post('/admin/promo-codes', requireAdmin, validateBody(createPromoBodySchema), async (req: AuthRequest, res) => {
    const adminUser = req.dbUser!;
    const body = req.body as {
      code?: string | null;
      tier?: PaidSubscriptionTier;
      period?: BillingPeriod;
      durationDays?: number;
      maxUses?: number | null;
      expiresAt?: string | null;
      note?: string | null;
    };

    try {
      const created = await createPromoCode({
        code: body.code,
        tier: body.tier,
        period: body.period,
        durationDays: body.durationDays,
        maxUses: body.maxUses === undefined ? null : body.maxUses,
        expiresAt: body.expiresAt ?? null,
        note: body.note ?? null,
        createdByEmail: adminUser.email,
      });
      if (!created.ok) {
        res.status(created.status).json({ error: created.error });
        return;
      }
      const list = await listAdminPromoCodes();
      res.status(201).json({ ok: true, promo: created.promo, data: list });
    } catch (err) {
      console.error('[admin/promo-codes] create failed:', err);
      res.status(500).json({
        error: 'Не удалось создать промокод.',
      });
    }
  });

  router.patch('/admin/promo-codes/:id', requireAdmin, async (req: AuthRequest, res) => {
    const promoId = Number(req.params.id);
    if (!Number.isInteger(promoId) || promoId <= 0) {
      res.status(400).json({ error: 'Некорректный ID промокода.' });
      return;
    }
    const body = (req.body ?? {}) as { isActive?: boolean };
    if (typeof body.isActive !== 'boolean') {
      res.status(400).json({ error: 'Передайте булево значение isActive.' });
      return;
    }
    try {
      const updated = await updatePromoCodeStatus(promoId, body.isActive);
      if (!updated) {
        res.status(404).json({ error: 'Промокод не найден.' });
        return;
      }
      const list = await listAdminPromoCodes();
      res.json({ ok: true, promo: updated, data: list });
    } catch (err) {
      console.error('[admin/promo-codes] patch failed:', err);
      res.status(500).json({
        error: 'Не удалось обновить статус промокода.',
      });
    }
  });

  router.delete('/admin/promo-codes/:id', requireAdmin, async (req: AuthRequest, res) => {
    const promoId = Number(req.params.id);
    if (!Number.isInteger(promoId) || promoId <= 0) {
      res.status(400).json({ error: 'Некорректный ID промокода.' });
      return;
    }
    try {
      const deleted = await deletePromoCode(promoId);
      if (!deleted) {
        res.status(404).json({ error: 'Промокод не найден.' });
        return;
      }
      const list = await listAdminPromoCodes();
      res.json({ ok: true, data: list });
    } catch (err) {
      console.error('[admin/promo-codes] delete failed:', err);
      res.status(500).json({
        error: 'Не удалось удалить промокод.',
      });
    }
  });

  router.get('/admin/funnel', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const days = typeof req.query.days === 'string' ? Number(req.query.days) : 30;
      const report = await getAdminFunnelAnalytics(Number.isFinite(days) ? days : 30);
      res.json(report);
    } catch (err) {
      console.error('[admin/funnel] failed:', err);
      res.status(500).json({ error: 'Не удалось загрузить воронку конверсии.' });
    }
  });

  router.post('/analytics/funnel', validateBody(analyticsFunnelBodySchema), async (req: AuthRequest, res) => {
    const body = req.body as {
      eventName: 'landing_view' | 'paywall_view';
      sessionId?: string;
      source?: string;
      metadata?: Record<string, unknown>;
    };

    let userId: number | null = req.dbUser?.id ?? null;
    if (!userId) {
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.slice('Bearer '.length).trim();
        if (token) {
          try {
            const decoded = await verifyFirebaseIdToken(token);
            const dbUser = await getOrCreateUser({
              uid: decoded.uid,
              email: decoded.email || `${decoded.uid}@${decoded.firebase?.sign_in_provider ?? 'firebase'}.local`,
              emailVerified: decoded.email_verified === true,
              authProvider: decoded.firebase?.sign_in_provider ?? 'firebase',
              displayName: typeof decoded.name === 'string' ? decoded.name : null,
              photoUrl: typeof decoded.picture === 'string' ? decoded.picture : null,
            });
            userId = dbUser.id;
          } catch {
            // Allow anonymous landing_view event recording if token is stale/absent
          }
        }
      }
    }

    await recordFunnelEvent({
      eventName: body.eventName,
      userId,
      sessionId: body.sessionId ?? null,
      source: body.source ?? null,
      metadata: body.metadata ?? {},
    });

    res.status(202).json({ ok: true });
  });

  router.get('/calibration/run', requireAdmin, async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const report = runInternalCalibration();
    await withUserLock(user.id, async () => {
      const db = await readUserDb(user);
      db.lastCalibration = report;
      await writeUserDb(user, db);
    });
    res.json({ report });
  });

  router.get('/ai/usage', requireAdmin, async (_req: AuthRequest, res) => {
    const usage = await listAiUsageRecords({ limit: 50 });
    res.json(usage);
  });

  return router;
}
