import crypto from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import type {
  CreateCheckoutInput,
  CreateCheckoutResult,
  ParsedPaymentWebhookEvent,
  PaymentProvider,
  WebhookVerificationResult,
} from '../PaymentProvider.ts';
import type { BillingPeriod, PaidSubscriptionTier } from '../../../src/utils/pricing.ts';

function getHeaderString(headers: IncomingHttpHeaders, key: string): string | null {
  const val = headers[key.toLowerCase()];
  if (Array.isArray(val)) return val[0] ?? null;
  return typeof val === 'string' ? val : null;
}

export class StripePaymentProvider implements PaymentProvider {
  readonly providerName = 'stripe';
  readonly supportedMethods = ['card_usd', 'card_eur', 'gbp_card', 'try_card', 'aed_card'];

  isConfigured(): boolean {
    return Boolean((process.env.STRIPE_SECRET_KEY ?? '').trim());
  }

  async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    const secretKey = (process.env.STRIPE_SECRET_KEY ?? '').trim();
    const externalPaymentId = `stripe_${crypto.randomUUID().replace(/-/g, '')}`;

    if (!secretKey) {
      return {
        provider: this.providerName,
        externalPaymentId,
        checkoutUrl: null,
        status: 'pending',
        configured: false,
        message:
          'Stripe API key (STRIPE_SECRET_KEY) is not configured yet. Checkout session stored in pending state.',
      };
    }

    const appUrl = (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    const successUrl = input.successUrl || `${appUrl}/?payment=success&provider=stripe`;
    const cancelUrl = input.cancelUrl || `${appUrl}/?payment=cancelled&provider=stripe`;
    const unitAmountMinor = Math.max(100, Math.round(input.amountLocal * 100));

    const form = new URLSearchParams({
      mode: 'payment',
      success_url: successUrl,
      cancel_url: cancelUrl,
      client_reference_id: externalPaymentId,
      customer_email: input.userEmail,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': input.currencyCode.toLowerCase(),
      'line_items[0][price_data][unit_amount]': String(unitAmountMinor),
      'line_items[0][price_data][product_data][name]': `IELTS Lab VIP (${input.planId}, ${input.durationDays}d)`,
      'metadata[externalPaymentId]': externalPaymentId,
      'metadata[userId]': String(input.userId),
      'metadata[planId]': input.planId,
      'metadata[period]': input.period,
      'metadata[durationDays]': String(input.durationDays),
      'metadata[paymentMethodId]': input.paymentMethodId,
    });

    const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Stripe checkout error (${response.status}): ${errText.slice(0, 200)}`);
    }

    const data = (await response.json()) as { id?: string; url?: string };
    return {
      provider: this.providerName,
      externalPaymentId,
      checkoutUrl: typeof data.url === 'string' ? data.url : null,
      status: 'pending',
      configured: true,
      message: 'Stripe Checkout session created.',
    };
  }

  verifyWebhook(rawBody: Buffer, headers: IncomingHttpHeaders): WebhookVerificationResult {
    const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET ?? '').trim();
    if (!webhookSecret) {
      return { valid: false, reason: 'STRIPE_WEBHOOK_SECRET is not configured on the server.' };
    }

    const sigHeader = getHeaderString(headers, 'stripe-signature');
    if (!sigHeader) {
      return { valid: false, reason: 'Missing stripe-signature header.' };
    }

    const parts = Object.fromEntries(
      sigHeader.split(',').map((kv) => {
        const [k, v] = kv.split('=');
        return [k?.trim(), v?.trim()];
      })
    ) as Record<string, string | undefined>;

    const timestamp = parts.t;
    const v1 = parts.v1;
    if (!timestamp || !v1 || !/^[a-f0-9]{64}$/i.test(v1)) {
      return { valid: false, reason: 'Malformed stripe-signature header.' };
    }

    const ageSec = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
    if (!Number.isFinite(ageSec) || ageSec > 300) {
      return { valid: false, reason: 'Stripe webhook timestamp expired or invalid.' };
    }

    const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
    const expectedHex = crypto
      .createHmac('sha256', webhookSecret)
      .update(signedPayload)
      .digest('hex');

    const providedBuf = Buffer.from(v1.toLowerCase(), 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return { valid: false, reason: 'Stripe signature verification failed.' };
    }

    return { valid: true };
  }

  parseEvent(rawBody: Buffer): ParsedPaymentWebhookEvent {
    const payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    const rawType = typeof payload.type === 'string' ? payload.type : '';
    const dataObj = ((payload.data as Record<string, unknown> | undefined)?.object ??
      payload) as Record<string, unknown>;
    const meta = (dataObj.metadata as Record<string, unknown> | undefined) ?? {};

    const externalPaymentId =
      (typeof meta.externalPaymentId === 'string' && meta.externalPaymentId.trim()) ||
      (typeof dataObj.client_reference_id === 'string' && dataObj.client_reference_id.trim()) ||
      (typeof dataObj.id === 'string' && dataObj.id.trim()) ||
      '';

    if (!externalPaymentId) {
      throw new Error('Stripe webhook payload missing externalPaymentId.');
    }

    let type: ParsedPaymentWebhookEvent['type'] = 'unknown';
    if (rawType === 'checkout.session.completed' || rawType === 'payment_intent.succeeded') {
      type = 'payment.succeeded';
    } else if (rawType === 'payment_intent.payment_failed' || rawType === 'checkout.session.expired') {
      type = 'payment.failed';
    } else if (rawType === 'charge.refunded') {
      type = 'payment.refunded';
    }

    const rawPlan = meta.planId;
    const planId: PaidSubscriptionTier | undefined =
      rawPlan === 'sprint' || rawPlan === 'standard' || rawPlan === 'pro' ? rawPlan : undefined;
    const rawPeriod = meta.period;
    const period: BillingPeriod | undefined =
      rawPeriod === 'days' || rawPeriod === 'week' || rawPeriod === 'month' || rawPeriod === 'year'
        ? rawPeriod
        : undefined;

    return {
      eventId: typeof payload.id === 'string' ? payload.id : `stripe_${externalPaymentId}`,
      type,
      externalPaymentId,
      userId: meta.userId ? Number(meta.userId) : undefined,
      planId,
      period,
      durationDays: meta.durationDays ? Number(meta.durationDays) : undefined,
      paymentMethodId:
        typeof meta.paymentMethodId === 'string' ? meta.paymentMethodId : undefined,
      rawType,
    };
  }
}
