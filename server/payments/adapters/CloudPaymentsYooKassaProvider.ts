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
 * Russia / CIS RUB PSP adapter: YooKassa / CloudPayments (MIR, SBP, RUB cards).
 * Supports YooKassa (YOOKASSA_SHOP_ID, YOOKASSA_SECRET_KEY) and CloudPayments (CLOUDPAYMENTS_PUBLIC_ID, CLOUDPAYMENTS_SECRET_KEY).
 */
export class CloudPaymentsYooKassaProvider implements PaymentProvider {
  readonly providerName = 'cloudpayments_yookassa';
  readonly supportedMethods = ['rub_card'];

  private hasYooKassa(): boolean {
    return Boolean(
      (process.env.YOOKASSA_SHOP_ID ?? '').trim() &&
        (process.env.YOOKASSA_SECRET_KEY ?? '').trim()
    );
  }

  private hasCloudPayments(): boolean {
    return Boolean(
      (process.env.CLOUDPAYMENTS_PUBLIC_ID ?? '').trim() &&
        (process.env.CLOUDPAYMENTS_SECRET_KEY ?? '').trim()
    );
  }

  isConfigured(): boolean {
    return this.hasYooKassa() || this.hasCloudPayments();
  }

  async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    const externalPaymentId = `rub_${crypto.randomUUID().replace(/-/g, '')}`;
    const appUrl = (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    const returnUrl = input.successUrl || `${appUrl}/?payment=success&provider=rub`;

    if (this.hasYooKassa()) {
      const shopId = (process.env.YOOKASSA_SHOP_ID ?? '').trim();
      const secretKey = (process.env.YOOKASSA_SECRET_KEY ?? '').trim();
      const auth = Buffer.from(`${shopId}:${secretKey}`).toString('base64');

      const response = await fetch('https://api.yookassa.ru/v3/payments', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
          'Idempotence-Key': externalPaymentId,
        },
        body: JSON.stringify({
          amount: {
            value: Number(input.amountLocal).toFixed(2),
            currency: input.currencyCode,
          },
          confirmation: {
            type: 'redirect',
            return_url: returnUrl,
          },
          capture: true,
          description: `IELTS Lab ${input.planId} (${input.durationDays}d)`,
          metadata: {
            externalPaymentId,
            userId: String(input.userId),
            planId: input.planId,
            period: input.period,
            durationDays: String(input.durationDays),
            paymentMethodId: input.paymentMethodId,
          },
        }),
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        throw new Error(`YooKassa checkout error (${response.status}): ${errText.slice(0, 200)}`);
      }

      const data = (await response.json()) as {
        confirmation?: { confirmation_url?: string };
      };
      return {
        provider: this.providerName,
        externalPaymentId,
        checkoutUrl: data.confirmation?.confirmation_url ?? null,
        status: 'pending',
        configured: true,
        message: 'YooKassa payment link created.',
      };
    }

    if (this.hasCloudPayments()) {
      return {
        provider: this.providerName,
        externalPaymentId,
        checkoutUrl: `${appUrl}/pay/cloudpayments?invoice=${encodeURIComponent(externalPaymentId)}`,
        status: 'pending',
        configured: true,
        message: 'CloudPayments widget invoice initialized.',
      };
    }

    return {
      provider: this.providerName,
      externalPaymentId,
      checkoutUrl: null,
      status: 'pending',
      configured: false,
      message:
        'YooKassa / CloudPayments credentials (YOOKASSA_SHOP_ID + YOOKASSA_SECRET_KEY or CLOUDPAYMENTS_PUBLIC_ID + CLOUDPAYMENTS_SECRET_KEY) are not configured yet.',
    };
  }

  verifyWebhook(rawBody: Buffer, headers: IncomingHttpHeaders): WebhookVerificationResult {
    const cpSecret = (process.env.CLOUDPAYMENTS_SECRET_KEY ?? '').trim();
    const ykSecret = (process.env.YOOKASSA_SECRET_KEY ?? '').trim();

    if (!cpSecret && !ykSecret) {
      return {
        valid: false,
        reason: 'Neither CLOUDPAYMENTS_SECRET_KEY nor YOOKASSA_SECRET_KEY is configured.',
      };
    }

    // CloudPayments Content-HMAC (Base64 HMAC-SHA256)
    const contentHmac = getHeaderString(headers, 'content-hmac') ?? getHeaderString(headers, 'x-content-hmac');
    if (contentHmac && cpSecret) {
      const expectedB64 = crypto
        .createHmac('sha256', cpSecret)
        .update(rawBody)
        .digest('base64');
      const a = Buffer.from(contentHmac.trim(), 'utf8');
      const b = Buffer.from(expectedB64, 'utf8');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return { valid: true };
      }
      return { valid: false, reason: 'CloudPayments Content-HMAC signature mismatch.' };
    }

    // Generic HMAC-SHA256 hex signature (YooKassa / gateway webhook proxy)
    const hexSig =
      getHeaderString(headers, 'x-yookassa-signature') ??
      getHeaderString(headers, 'x-webhook-signature') ??
      getHeaderString(headers, 'x-signature');
    const secret = ykSecret || cpSecret;
    if (hexSig && secret) {
      const cleaned = hexSig.trim().replace(/^sha256=/i, '').toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(cleaned)) {
        return { valid: false, reason: 'Malformed HMAC-SHA256 signature.' };
      }
      const expectedHex = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
      const a = Buffer.from(cleaned, 'hex');
      const b = Buffer.from(expectedHex, 'hex');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return { valid: true };
      }
    }

    return { valid: false, reason: 'Invalid YooKassa / CloudPayments webhook signature.' };
  }

  parseEvent(rawBody: Buffer): ParsedPaymentWebhookEvent {
    const payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    const obj = (payload.object as Record<string, unknown> | undefined) ?? payload;
    const meta = (obj.metadata as Record<string, unknown> | undefined) ?? {};

    const externalPaymentId = String(
      meta.externalPaymentId ?? payload.InvoiceId ?? payload.externalPaymentId ?? obj.id ?? ''
    ).trim();

    if (!externalPaymentId) {
      throw new Error('YooKassa/CloudPayments payload missing externalPaymentId / InvoiceId.');
    }

    const rawType = String(payload.event ?? payload.type ?? payload.Status ?? '');
    let type: ParsedPaymentWebhookEvent['type'] = 'unknown';
    if (
      rawType === 'payment.succeeded' ||
      rawType === 'Completed' ||
      rawType === 'Pay'
    ) {
      type = 'payment.succeeded';
    } else if (rawType === 'payment.canceled' || rawType === 'payment.failed' || rawType === 'Fail') {
      type = 'payment.failed';
    } else if (rawType === 'refund.succeeded' || rawType === 'payment.refunded' || rawType === 'Refund') {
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
      eventId: String(payload.id ?? payload.TransactionId ?? `rub_${externalPaymentId}`),
      type,
      externalPaymentId,
      userId: meta.userId ? Number(meta.userId) : undefined,
      planId,
      period,
      durationDays: meta.durationDays ? Number(meta.durationDays) : undefined,
      currencyCode: 'RUB',
      paymentMethodId: 'rub_card',
      rawType,
    };
  }
}
