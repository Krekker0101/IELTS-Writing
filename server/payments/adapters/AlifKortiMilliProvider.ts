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
 * Tajikistan regional PSP adapter: Alif Pay / Korti Milli / Dushanbe City (TJS).
 * Requires ALIF_MERCHANT_ID and ALIF_SECRET_KEY (and optionally ALIF_API_URL).
 */
export class AlifKortiMilliProvider implements PaymentProvider {
  readonly providerName = 'alif_korti_milli';
  readonly supportedMethods = ['tjs_local'];

  isConfigured(): boolean {
    return Boolean(
      (process.env.ALIF_MERCHANT_ID ?? '').trim() &&
        (process.env.ALIF_SECRET_KEY ?? '').trim()
    );
  }

  async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    const merchantId = (process.env.ALIF_MERCHANT_ID ?? '').trim();
    const secretKey = (process.env.ALIF_SECRET_KEY ?? '').trim();
    const apiBase = (process.env.ALIF_API_URL ?? 'https://web.alif.tj').replace(/\/+$/, '');
    const externalPaymentId = `alif_${crypto.randomUUID().replace(/-/g, '')}`;

    if (!merchantId || !secretKey) {
      return {
        provider: this.providerName,
        externalPaymentId,
        checkoutUrl: null,
        status: 'pending',
        configured: false,
        message:
          'Alif / Korti Milli merchant credentials (ALIF_MERCHANT_ID, ALIF_SECRET_KEY) are not configured yet.',
      };
    }

    const appUrl = (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    const callbackUrl = `${appUrl}/api/billing/webhook?provider=${this.providerName}`;
    const returnUrl = input.successUrl || `${appUrl}/?payment=success&provider=alif`;
    const amountStr = Number(input.amountLocal).toFixed(2);
    const tokenPayload = `${merchantId}${externalPaymentId}${amountStr}${callbackUrl}`;
    const token = crypto.createHmac('sha256', secretKey).update(tokenPayload).digest('hex');

    const response = await fetch(`${apiBase}/v2/invoice`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Merchant-Key': merchantId,
        'X-Signature': token,
      },
      body: JSON.stringify({
        key: merchantId,
        orderId: externalPaymentId,
        amount: amountStr,
        currency: input.currencyCode,
        callbackUrl,
        returnUrl,
        info: `IELTS Lab ${input.planId} (${input.durationDays}d)`,
        email: input.userEmail,
        token,
        meta: {
          userId: input.userId,
          planId: input.planId,
          period: input.period,
          durationDays: input.durationDays,
          paymentMethodId: input.paymentMethodId,
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Alif checkout error (${response.status}): ${errText.slice(0, 200)}`);
    }

    const data = (await response.json()) as { checkoutUrl?: string; url?: string; paymentUrl?: string };
    return {
      provider: this.providerName,
      externalPaymentId,
      checkoutUrl: data.checkoutUrl ?? data.paymentUrl ?? data.url ?? null,
      status: 'pending',
      configured: true,
      message: 'Alif / Korti Milli payment invoice created.',
    };
  }

  verifyWebhook(rawBody: Buffer, headers: IncomingHttpHeaders): WebhookVerificationResult {
    const secretKey = (process.env.ALIF_SECRET_KEY ?? '').trim();
    if (!secretKey) {
      return { valid: false, reason: 'ALIF_SECRET_KEY is not configured on the server.' };
    }

    const headerSig =
      getHeaderString(headers, 'x-alif-signature') ??
      getHeaderString(headers, 'x-signature') ??
      getHeaderString(headers, 'x-webhook-signature');

    let signatureHex = headerSig ? headerSig.trim().replace(/^sha256=/i, '').toLowerCase() : '';
    if (!signatureHex) {
      try {
        const parsed = JSON.parse(rawBody.toString('utf8')) as { token?: string };
        if (typeof parsed.token === 'string') {
          signatureHex = parsed.token.trim().toLowerCase();
        }
      } catch {
        // handled below
      }
    }

    if (!/^[a-f0-9]{64}$/.test(signatureHex)) {
      return { valid: false, reason: 'Missing or malformed Alif HMAC-SHA256 signature.' };
    }

    const expectedHex = crypto.createHmac('sha256', secretKey).update(rawBody).digest('hex');
    const providedBuf = Buffer.from(signatureHex, 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return { valid: false, reason: 'Alif webhook signature mismatch.' };
    }

    return { valid: true };
  }

  parseEvent(rawBody: Buffer): ParsedPaymentWebhookEvent {
    const payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    const rawStatus = String(payload.status ?? payload.type ?? '').toLowerCase();
    const externalPaymentId = String(
      payload.orderId ?? payload.order_id ?? payload.externalPaymentId ?? ''
    ).trim();

    if (!externalPaymentId) {
      throw new Error('Alif webhook payload missing orderId.');
    }

    let type: ParsedPaymentWebhookEvent['type'] = 'unknown';
    if (rawStatus === 'ok' || rawStatus === 'paid' || rawStatus === 'succeeded' || rawStatus === 'payment.succeeded') {
      type = 'payment.succeeded';
    } else if (rawStatus === 'failed' || rawStatus === 'error' || rawStatus === 'cancelled') {
      type = 'payment.failed';
    } else if (rawStatus === 'refunded' || rawStatus === 'payment.refunded') {
      type = 'payment.refunded';
    }

    const meta = (payload.meta as Record<string, unknown> | undefined) ?? {};
    const rawPlan = meta.planId;
    const planId: PaidSubscriptionTier | undefined =
      rawPlan === 'sprint' || rawPlan === 'standard' || rawPlan === 'pro' ? rawPlan : undefined;
    const rawPeriod = meta.period;
    const period: BillingPeriod | undefined =
      rawPeriod === 'days' || rawPeriod === 'week' || rawPeriod === 'month' || rawPeriod === 'year'
        ? rawPeriod
        : undefined;

    return {
      eventId: String(payload.transactionId ?? payload.id ?? `alif_${externalPaymentId}`),
      type,
      externalPaymentId,
      userId: meta.userId ? Number(meta.userId) : undefined,
      planId,
      period,
      durationDays: meta.durationDays ? Number(meta.durationDays) : undefined,
      currencyCode: 'TJS',
      paymentMethodId: 'tjs_local',
      rawType: rawStatus,
    };
  }
}
