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
 * Kazakhstan & Kyrgyzstan regional PSP adapter: PayBox / Freedom Pay / Kaspi / Elcart (KZT / KGS).
 * Requires PAYBOX_MERCHANT_ID and PAYBOX_SECRET_KEY (and optional PAYBOX_API_URL).
 */
export class PayBoxKaspiProvider implements PaymentProvider {
  readonly providerName = 'paybox_kaspi';
  readonly supportedMethods = ['kzt_card', 'kgs_card'];

  isConfigured(): boolean {
    return Boolean(
      (process.env.PAYBOX_MERCHANT_ID ?? '').trim() &&
        (process.env.PAYBOX_SECRET_KEY ?? '').trim()
    );
  }

  private signPayBoxParams(scriptName: string, params: Record<string, string>, secretKey: string): string {
    const keys = Object.keys(params).sort();
    const values = keys.map((k) => params[k]);
    const joined = [scriptName, ...values, secretKey].join(';');
    return crypto.createHash('md5').update(joined).digest('hex');
  }

  async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    const merchantId = (process.env.PAYBOX_MERCHANT_ID ?? '').trim();
    const secretKey = (process.env.PAYBOX_SECRET_KEY ?? '').trim();
    const apiBase = (process.env.PAYBOX_API_URL ?? 'https://api.freedompay.kz').replace(/\/+$/, '');
    const externalPaymentId = `pbox_${crypto.randomUUID().replace(/-/g, '')}`;

    if (!merchantId || !secretKey) {
      return {
        provider: this.providerName,
        externalPaymentId,
        checkoutUrl: null,
        status: 'pending',
        configured: false,
        message:
          'PayBox / Freedom Pay / Kaspi credentials (PAYBOX_MERCHANT_ID, PAYBOX_SECRET_KEY) are not configured yet.',
      };
    }

    const appUrl = (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    const params: Record<string, string> = {
      pg_merchant_id: merchantId,
      pg_order_id: externalPaymentId,
      pg_amount: String(Number(input.amountLocal).toFixed(2)),
      pg_currency: input.currencyCode,
      pg_description: `IELTS Lab ${input.planId} (${input.durationDays}d)`,
      pg_salt: crypto.randomBytes(8).toString('hex'),
      pg_result_url: `${appUrl}/api/billing/webhook?provider=${this.providerName}`,
      pg_success_url: input.successUrl || `${appUrl}/?payment=success&provider=paybox`,
      pg_failure_url: input.cancelUrl || `${appUrl}/?payment=cancelled&provider=paybox`,
      pg_user_contact_email: input.userEmail,
    };
    params.pg_sig = this.signPayBoxParams('init_payment.php', params, secretKey);

    const response = await fetch(`${apiBase}/init_payment.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
    });

    const text = await response.text();
    if (!response.ok) {
      throw new Error(`PayBox init error (${response.status}): ${text.slice(0, 200)}`);
    }

    const redirectMatch = text.match(/<pg_redirect_url>([^<]+)<\/pg_redirect_url>/i);
    return {
      provider: this.providerName,
      externalPaymentId,
      checkoutUrl: redirectMatch?.[1]?.trim() ?? null,
      status: 'pending',
      configured: true,
      message: 'PayBox / Freedom Pay checkout session created.',
    };
  }

  verifyWebhook(rawBody: Buffer, headers: IncomingHttpHeaders): WebhookVerificationResult {
    const secretKey = (process.env.PAYBOX_SECRET_KEY ?? '').trim();
    if (!secretKey) {
      return { valid: false, reason: 'PAYBOX_SECRET_KEY is not configured on the server.' };
    }

    const sigHeader =
      getHeaderString(headers, 'x-paybox-signature') ??
      getHeaderString(headers, 'x-webhook-signature') ??
      getHeaderString(headers, 'x-signature');

    if (sigHeader) {
      const cleaned = sigHeader.trim().replace(/^sha256=/i, '').toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(cleaned)) {
        return { valid: false, reason: 'Malformed PayBox HMAC-SHA256 signature.' };
      }
      const expected = crypto.createHmac('sha256', secretKey).update(rawBody).digest('hex');
      const a = Buffer.from(cleaned, 'hex');
      const b = Buffer.from(expected, 'hex');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return { valid: true };
      }
      return { valid: false, reason: 'PayBox HMAC signature mismatch.' };
    }

    // Native pg_sig verification for JSON payloads
    try {
      const payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
      const pgSig = typeof payload.pg_sig === 'string' ? payload.pg_sig.trim().toLowerCase() : '';
      if (pgSig && /^[a-f0-9]{32}$/.test(pgSig)) {
        const cleanParams: Record<string, string> = {};
        for (const [k, v] of Object.entries(payload)) {
          if (k !== 'pg_sig' && v !== undefined && v !== null) {
            cleanParams[k] = String(v);
          }
        }
        const expectedMd5 = this.signPayBoxParams('webhook', cleanParams, secretKey);
        const a = Buffer.from(pgSig, 'hex');
        const b = Buffer.from(expectedMd5, 'hex');
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          return { valid: true };
        }
      }
    } catch {
      // invalid JSON handled in parse
    }

    return { valid: false, reason: 'Missing or invalid PayBox webhook signature.' };
  }

  parseEvent(rawBody: Buffer): ParsedPaymentWebhookEvent {
    const payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    const externalPaymentId = String(
      payload.pg_order_id ?? payload.externalPaymentId ?? payload.orderId ?? ''
    ).trim();

    if (!externalPaymentId) {
      throw new Error('PayBox webhook payload missing pg_order_id / externalPaymentId.');
    }

    const pgResult = String(payload.pg_result ?? '');
    const rawType = String(payload.type ?? payload.status ?? pgResult);
    let type: ParsedPaymentWebhookEvent['type'] = 'unknown';
    if (pgResult === '1' || rawType === 'payment.succeeded' || rawType === 'paid') {
      type = 'payment.succeeded';
    } else if (pgResult === '0' || rawType === 'payment.failed' || rawType === 'failed') {
      type = 'payment.failed';
    } else if (rawType === 'payment.refunded' || rawType === 'refunded') {
      type = 'payment.refunded';
    }

    const rawPlan = payload.planId;
    const planId: PaidSubscriptionTier | undefined =
      rawPlan === 'sprint' || rawPlan === 'standard' || rawPlan === 'pro' ? rawPlan : undefined;
    const rawPeriod = payload.period;
    const period: BillingPeriod | undefined =
      rawPeriod === 'days' || rawPeriod === 'week' || rawPeriod === 'month' || rawPeriod === 'year'
        ? rawPeriod
        : undefined;

    return {
      eventId: String(payload.pg_payment_id ?? payload.id ?? `pbox_${externalPaymentId}`),
      type,
      externalPaymentId,
      planId,
      period,
      currencyCode: typeof payload.pg_currency === 'string' ? payload.pg_currency : 'KZT',
      paymentMethodId: payload.pg_currency === 'KGS' ? 'kgs_card' : 'kzt_card',
      rawType,
    };
  }
}
