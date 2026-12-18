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

/**
 * Uzbekistan regional PSP adapter: Payme / Click / Uzcard / Humo (UZS).
 * Supports Payme (PAYME_MERCHANT_ID, PAYME_SECRET_KEY) and Click (CLICK_SERVICE_ID, CLICK_SECRET_KEY).
 */
export class PaymeClickProvider implements PaymentProvider {
  readonly providerName = 'payme_click';
  readonly supportedMethods = ['uzs_card'];

  private hasPayme(): boolean {
    return Boolean(
      (process.env.PAYME_MERCHANT_ID ?? '').trim() &&
        (process.env.PAYME_SECRET_KEY ?? '').trim()
    );
  }

  private hasClick(): boolean {
    return Boolean(
      (process.env.CLICK_SERVICE_ID ?? '').trim() &&
        (process.env.CLICK_SECRET_KEY ?? '').trim()
    );
  }

  isConfigured(): boolean {
    return this.hasPayme() || this.hasClick();
  }

  async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    const externalPaymentId = `uzpay_${crypto.randomUUID().replace(/-/g, '')}`;
    const appUrl = (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    const returnUrl = input.successUrl || `${appUrl}/?payment=success&provider=uzs`;

    if (this.hasPayme()) {
      const merchantId = (process.env.PAYME_MERCHANT_ID ?? '').trim();
      const amountTiyin = Math.max(100, Math.round(input.amountLocal * 100));
      const params = [
        `m=${merchantId}`,
        `ac.order_id=${externalPaymentId}`,
        `a=${amountTiyin}`,
        `c=${encodeURIComponent(returnUrl)}`,
      ].join(';');
      const encoded = Buffer.from(params, 'utf8').toString('base64');
      return {
        provider: this.providerName,
        externalPaymentId,
        checkoutUrl: `https://checkout.paycom.uz/${encoded}`,
        status: 'pending',
        configured: true,
        message: 'Payme (Uzcard / Humo) checkout link created.',
      };
    }

    if (this.hasClick()) {
      const serviceId = (process.env.CLICK_SERVICE_ID ?? '').trim();
      const merchantId = (process.env.CLICK_MERCHANT_ID ?? '').trim();
      const url = new URL('https://my.click.uz/services/pay');
      url.searchParams.set('service_id', serviceId);
      if (merchantId) url.searchParams.set('merchant_id', merchantId);
      url.searchParams.set('amount', String(Math.round(input.amountLocal)));
      url.searchParams.set('transaction_param', externalPaymentId);
      url.searchParams.set('return_url', returnUrl);
      return {
        provider: this.providerName,
        externalPaymentId,
        checkoutUrl: url.toString(),
        status: 'pending',
        configured: true,
        message: 'Click (Uzcard / Humo) checkout link created.',
      };
    }

    return {
      provider: this.providerName,
      externalPaymentId,
      checkoutUrl: null,
      status: 'pending',
      configured: false,
      message:
        'Payme / Click credentials (PAYME_MERCHANT_ID + PAYME_SECRET_KEY or CLICK_SERVICE_ID + CLICK_SECRET_KEY) are not configured yet.',
    };
  }

  verifyWebhook(rawBody: Buffer, headers: IncomingHttpHeaders): WebhookVerificationResult {
    const paymeSecret = (process.env.PAYME_SECRET_KEY ?? '').trim();
    const clickSecret = (process.env.CLICK_SECRET_KEY ?? '').trim();

    if (!paymeSecret && !clickSecret) {
      return {
        valid: false,
        reason: 'Neither PAYME_SECRET_KEY nor CLICK_SECRET_KEY is configured.',
      };
    }

    // Payme Basic Auth check ("Basic base64(Paycom:<key>)")
    const authHeader = getHeaderString(headers, 'authorization');
    if (authHeader && authHeader.startsWith('Basic ') && paymeSecret) {
      const decoded = Buffer.from(authHeader.slice(6).trim(), 'base64').toString('utf8');
      const providedKey = decoded.includes(':') ? decoded.split(':').slice(1).join(':') : '';
      const a = Buffer.from(providedKey, 'utf8');
      const b = Buffer.from(paymeSecret, 'utf8');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return { valid: true };
      }
      return { valid: false, reason: 'Payme Authorization signature mismatch.' };
    }

    // HMAC-SHA256 gateway proxy header or Click signature
    const sigHeader =
      getHeaderString(headers, 'x-payme-signature') ??
      getHeaderString(headers, 'x-webhook-signature') ??
      getHeaderString(headers, 'x-signature');

    const secretToUse = paymeSecret || clickSecret;
    if (sigHeader && secretToUse) {
      const cleaned = sigHeader.trim().replace(/^sha256=/i, '').toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(cleaned)) {
        return { valid: false, reason: 'Malformed HMAC-SHA256 signature.' };
      }
      const expected = crypto.createHmac('sha256', secretToUse).update(rawBody).digest('hex');
      const a = Buffer.from(cleaned, 'hex');
      const b = Buffer.from(expected, 'hex');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return { valid: true };
      }
    }

    return { valid: false, reason: 'Invalid Payme/Click webhook credentials.' };
  }

  parseEvent(rawBody: Buffer): ParsedPaymentWebhookEvent {
    const payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    const method = typeof payload.method === 'string' ? payload.method : '';
    const params = (payload.params as Record<string, unknown> | undefined) ?? payload;
    const account = (params.account as Record<string, unknown> | undefined) ?? {};

    const externalPaymentId = String(
      account.order_id ??
        payload.merchant_trans_id ??
        payload.externalPaymentId ??
        params.id ??
        ''
    ).trim();

    if (!externalPaymentId) {
      throw new Error('Payme/Click payload missing order_id / externalPaymentId.');
    }

    let type: ParsedPaymentWebhookEvent['type'] = 'unknown';
    const rawType = method || String(payload.type ?? payload.status ?? '');
    if (method === 'PerformTransaction' || rawType === 'payment.succeeded' || payload.error === 0) {
      type = 'payment.succeeded';
    } else if (method === 'CancelTransaction' || rawType === 'payment.refunded') {
      type = 'payment.refunded';
    } else if (rawType === 'payment.failed') {
      type = 'payment.failed';
    }

    const rawPlan = account.plan_id ?? params.planId;
    const planId: PaidSubscriptionTier | undefined =
      rawPlan === 'sprint' || rawPlan === 'standard' || rawPlan === 'pro' ? rawPlan : undefined;
    const rawPeriod = account.period ?? params.period;
    const period: BillingPeriod | undefined =
      rawPeriod === 'days' || rawPeriod === 'week' || rawPeriod === 'month' || rawPeriod === 'year'
        ? rawPeriod
        : undefined;

    return {
      eventId: String(payload.id ?? params.id ?? `uzpay_${externalPaymentId}`),
      type,
      externalPaymentId,
      planId,
      period,
      currencyCode: 'UZS',
      paymentMethodId: 'uzs_card',
      rawType,
    };
  }
}
