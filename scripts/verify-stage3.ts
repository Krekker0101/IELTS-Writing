import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { db, createPool } from '../src/db/index.ts';
import {
  paymentCheckouts,
  promoCodes,
  promoRedemptions,
  subscriptions,
  subscriptionsLog,
  users,
} from '../src/db/schema.ts';
import {
  createPendingCheckout,
  createPromoCode,
  getEntitlements,
  giftUserSubscription,
  processPaymentWebhookEvent,
  redeemPromoCode,
} from '../src/db/users.ts';
import { calculateServerPlanQuote } from '../server/config/plans.ts';
import { StubPaymentProvider } from '../server/payments/PaymentProvider.ts';
import { billingCheckoutBodySchema } from '../server/schemas.ts';

async function main() {
  const createdUserIds: number[] = [];
  const createdPromoIds: number[] = [];
  const prevWebhookSecret = process.env.PAYMENT_WEBHOOK_SECRET;
  process.env.PAYMENT_WEBHOOK_SECRET =
    prevWebhookSecret || 'stage3_test_webhook_secret_1234567890';

  try {
    console.log('1) Checking server-authoritative pricing & Zod field stripping...');
    const quote = calculateServerPlanQuote({
      planId: 'pro',
      period: 'month',
      paymentMethodId: 'tjs_local',
      displayCountryCode: 'US',
    });
    assert.equal(quote.amountUsd, 29.9);
    assert.equal(quote.paymentCurrencyCode, 'TJS');
    assert.equal(quote.displayCurrencyCode, 'USD');

    const parsed = billingCheckoutBodySchema.safeParse({
      planId: 'standard',
      period: 'month',
      paymentMethodId: 'card_usd',
      chosenUsd: 0.01,
      amount: 0,
      amountUsd: 0,
      currency: 'USD',
      isVip: true,
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal('chosenUsd' in parsed.data, false);
      assert.equal('amount' in parsed.data, false);
      assert.equal('currency' in parsed.data, false);
      assert.equal('isVip' in parsed.data, false);
    }

    console.log('2) Checking getEntitlements for admin, manager, and free user...');
    const adminEnt = await getEntitlements(1);
    assert.equal(adminEnt.isVip, true);
    assert.equal(adminEnt.plan, 'staff');
    assert.equal(adminEnt.source, 'staff');

    const suffix = crypto.randomUUID().slice(0, 8);
    const [freeUser] = await db
      .insert(users)
      .values({
        uid: `test_free_${suffix}`,
        email: `test_free_${suffix}@example.com`,
        emailVerified: true,
        role: 'user',
        countryCode: 'TJ',
        currencyCode: 'TJS',
      })
      .returning();
    createdUserIds.push(freeUser.id);

    const [managerUser] = await db
      .insert(users)
      .values({
        uid: `test_mgr_${suffix}`,
        email: `test_mgr_${suffix}@example.com`,
        emailVerified: true,
        role: 'manager',
        countryCode: 'US',
        currencyCode: 'USD',
      })
      .returning();
    createdUserIds.push(managerUser.id);

    const freeEntBefore = await getEntitlements(freeUser.id);
    assert.equal(freeEntBefore.isVip, false);
    assert.equal(freeEntBefore.plan, 'free');

    const mgrEnt = await getEntitlements(managerUser.id);
    assert.equal(mgrEnt.isVip, true);
    assert.equal(mgrEnt.plan, 'staff');
    assert.equal(mgrEnt.source, 'staff');

    console.log('3) Checking checkout does NOT grant VIP & signed webhook is idempotent...');
    const { checkout, quote: chkQuote } = await createPendingCheckout({
      user: freeUser,
      planId: 'standard',
      period: 'month',
      paymentMethodId: 'tjs_local',
    });
    assert.equal(checkout.status, 'pending');
    assert.equal(chkQuote.paymentCurrencyCode, 'TJS');
    assert.equal((await getEntitlements(freeUser.id)).isVip, false);

    const provider = new StubPaymentProvider();
    const webhookBody = Buffer.from(
      JSON.stringify({
        id: `evt_${suffix}`,
        type: 'payment.succeeded',
        data: {
          externalPaymentId: checkout.externalPaymentId,
        },
      }),
      'utf8'
    );

    const badVerify = provider.verifyWebhook(webhookBody, {
      'x-webhook-signature': '0'.repeat(64),
    });
    assert.equal(badVerify.valid, false);

    const validSig = crypto
      .createHmac('sha256', process.env.PAYMENT_WEBHOOK_SECRET)
      .update(webhookBody)
      .digest('hex');
    const goodVerify = provider.verifyWebhook(webhookBody, {
      'x-webhook-signature': `sha256=${validSig}`,
    });
    assert.equal(goodVerify.valid, true);

    const parsedEvent = provider.parseEvent(webhookBody);
    const firstWebhook = await processPaymentWebhookEvent(parsedEvent);
    assert.equal(firstWebhook.action, 'activated');
    assert.equal(firstWebhook.idempotent, false);

    const entAfterPay = await getEntitlements(freeUser.id);
    assert.equal(entAfterPay.isVip, true);
    assert.equal(entAfterPay.plan, 'standard');
    assert.equal(entAfterPay.source, 'payment');

    // Duplicate webhook with exact same externalPaymentId must NOT extend or duplicate
    const secondWebhook = await processPaymentWebhookEvent(parsedEvent);
    assert.equal(secondWebhook.action, 'already_processed');
    assert.equal(secondWebhook.idempotent, true);

    const entAfterDup = await getEntitlements(freeUser.id);
    assert.equal(entAfterDup.expiresAt, entAfterPay.expiresAt);
    const subRowsForExt = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.externalPaymentId, checkout.externalPaymentId));
    assert.equal(subRowsForExt.length, 1);

    console.log('4) Checking 10 parallel promo redemptions (same user & 10 users max_uses=1)...');
    const promoRes = await createPromoCode({
      code: `RACE-${suffix.toUpperCase()}`,
      tier: 'sprint',
      period: 'days',
      durationDays: 3,
      maxUses: 5,
      createdByEmail: 'admin@example.com',
    });
    if (!promoRes.ok) throw new Error(promoRes.error);
    createdPromoIds.push(promoRes.promo.id);

    // 10 parallel attempts by the SAME user -> only 1 succeeds!
    const sameUserResults = await Promise.all(
      Array.from({ length: 10 }, () =>
        redeemPromoCode({ userId: freeUser.id, rawCode: promoRes.promo.code })
      )
    );
    const sameUserSuccesses = sameUserResults.filter((r) => r.ok).length;
    assert.equal(sameUserSuccesses, 1);

    const [promoAfterSameUser] = await db
      .select()
      .from(promoCodes)
      .where(eq(promoCodes.id, promoRes.promo.id));
    assert.equal(promoAfterSameUser.usedCount, 1);

    // Check tier-stacking protection: standard expiry must NOT be extended by sprint promo!
    const entAfterSprintPromo = await getEntitlements(freeUser.id);
    assert.equal(entAfterSprintPromo.plan, 'standard');
    assert.equal(entAfterSprintPromo.expiresAt, entAfterPay.expiresAt);

    // Now test 10 DIFFERENT users racing on a maxUses=1 promo code!
    const singleUsePromo = await createPromoCode({
      code: `ONE-${suffix.toUpperCase()}`,
      tier: 'pro',
      period: 'week',
      durationDays: 7,
      maxUses: 1,
      createdByEmail: 'admin@example.com',
    });
    if (!singleUsePromo.ok) throw new Error(singleUsePromo.error);
    createdPromoIds.push(singleUsePromo.promo.id);

    const raceUsers = await db
      .insert(users)
      .values(
        Array.from({ length: 10 }, (_, idx) => ({
          uid: `test_race_${idx}_${suffix}`,
          email: `test_race_${idx}_${suffix}@example.com`,
          emailVerified: true,
          role: 'user',
          countryCode: 'US',
          currencyCode: 'USD',
        }))
      )
      .returning();
    for (const u of raceUsers) createdUserIds.push(u.id);

    const raceResults = await Promise.all(
      raceUsers.map((u) =>
        redeemPromoCode({ userId: u.id, rawCode: singleUsePromo.promo.code })
      )
    );
    const raceSuccesses = raceResults.filter((r) => r.ok).length;
    assert.equal(raceSuccesses, 1);

    const [promoAfterRace] = await db
      .select()
      .from(promoCodes)
      .where(eq(promoCodes.id, singleUsePromo.promo.id));
    assert.equal(promoAfterRace.usedCount, 1);

    const redemptionsCount = await db
      .select()
      .from(promoRedemptions)
      .where(eq(promoRedemptions.promoCodeId, singleUsePromo.promo.id));
    assert.equal(redemptionsCount.length, 1);

    console.log('5) Checking admin gift writes to subscriptions + subscriptions_log...');
    await giftUserSubscription({
      targetUserId: freeUser.id,
      adminEmail: 'darkpuls08@gmail.com',
      tier: 'pro',
      period: 'month',
      durationDays: 30,
      note: 'Stage 3 verification gift',
    });
    const entAfterGift = await getEntitlements(freeUser.id);
    assert.equal(entAfterGift.isVip, true);
    assert.equal(entAfterGift.plan, 'pro');
    assert.equal(entAfterGift.source, 'gift');

    console.log('ALL STAGE 3 CHECKS PASSED!');
  } finally {
    if (createdPromoIds.length > 0) {
      await db.delete(promoCodes).where(inArray(promoCodes.id, createdPromoIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(subscriptionsLog).where(inArray(subscriptionsLog.userId, createdUserIds));
      await db.delete(subscriptions).where(inArray(subscriptions.userId, createdUserIds));
      await db.delete(paymentCheckouts).where(inArray(paymentCheckouts.userId, createdUserIds));
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    if (prevWebhookSecret === undefined) {
      delete process.env.PAYMENT_WEBHOOK_SECRET;
    } else {
      process.env.PAYMENT_WEBHOOK_SECRET = prevWebhookSecret;
    }
    await createPool().end();
  }
}

main().catch((err) => {
  console.error('Stage 3 verification failed:', err);
  process.exit(1);
});
