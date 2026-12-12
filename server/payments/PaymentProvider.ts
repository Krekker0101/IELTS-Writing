import crypto from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import type {
  BillingPeriod,
  CurrencyCode,
  PaidSubscriptionTier,
} from '../../src/utils/pricing.ts';

export interface CreateCheckoutInput {
  userId: number;
  userEmail: string;
  planId: PaidSubscriptionTier;
  period: BillingPeriod;
  durationDays: number;
  paymentMethodId: string;
  currencyCode: CurrencyCode;
  amountLocal: number;
  amountUsd: number;
  successUrl?: string;
  cancelUrl?: string;
}

export interface CreateCheckoutResult {
  provider: string;
  externalPaymentId: string;
  checkoutUrl: string | null;
  status: 'pending';
  configured: boolean;
  message: string;
}

export interface WebhookVerificationResult {
  valid: boolean;
  reason?: string;
}

export type PaymentWebhookEventType =
  | 'payment.succeeded'
  | 'payment.failed'
  | 'payment.refunded'
  | 'unknown';

export interface ParsedPaymentWebhookEvent {
  eventId: string;
  type: PaymentWebhookEventType;
  externalPaymentId: string;
  userId?: number;
  planId?: PaidSubscriptionTier;
  period?: BillingPeriod;
  durationDays?: number;
  currencyCode?: string;
  amountLocal?: number;
  amountUsd?: number;
  paymentMethodId?: string;
  rawType: string;
}

export interface PaymentProvider {
  readonly providerName: string;
  createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult>;
  verifyWebhook(
    rawBody: Buffer,
    headers: IncomingHttpHeaders
  ): WebhookVerificationResult;
  parseEvent(rawBody: Buffer): ParsedPaymentWebhookEvent;
}

function getHeaderString(
  headers: IncomingHttpHeaders,
  key: string
): string | null {
  const val = headers[key.toLowerCase()];
  if (Array.isArray(val)) return val[0] ?? null;
  return typeof val === 'string' ? val : null;
}

export class StubPaymentProvider implements PaymentProvider {
  readonly providerName = 'stub';

  async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    const externalPaymentId = `chk_${crypto.randomUUID().replace(/-/g, '')}`;
    return {
      provider: this.providerName,
      externalPaymentId,
      checkoutUrl: null,
      status: 'pending',
      configured: false,
      message:
        `Создана платёжная сессия ${externalPaymentId} (${input.amountLocal} ${input.currencyCode}). Реальный платёжный провайдер (PSP) ещё не подключён — для активации VIP дождитесь подтверждения оплаты через webhook или используйте промокод / подарок администратора.`,
    };
  }

  verifyWebhook(
    rawBody: Buffer,
    headers: IncomingHttpHeaders
  ): WebhookVerificationResult {
    const secret = (process.env.PAYMENT_WEBHOOK_SECRET ?? '').trim();
    if (!secret) {
      return {
        valid: false,
        reason: 'PAYMENT_WEBHOOK_SECRET is not configured on the server.',
      };
    }

    const rawSigHeader =
      getHeaderString(headers, 'x-webhook-signature') ??
      getHeaderString(headers, 'x-payment-signature') ??
      getHeaderString(headers, 'x-signature');

    if (!rawSigHeader) {
      return {
        valid: false,
        reason: 'Missing webhook signature header.',
      };
    }

    const cleanedSig = rawSigHeader.trim().replace(/^sha256=/i, '').toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(cleanedSig)) {
      return {
        valid: false,
        reason: 'Malformed HMAC-SHA256 signature format.',
      };
    }

    const expectedHex = crypto
      .createHmac('sha256', secret)
      .update(rawBody)
      .digest('hex');

    const providedBuf = Buffer.from(cleanedSig, 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return {
        valid: false,
        reason: 'Webhook signature mismatch.',
      };
    }

    return { valid: true };
  }

  parseEvent(rawBody: Buffer): ParsedPaymentWebhookEvent {
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    } catch {
      throw new Error('Invalid JSON webhook payload.');
    }

    const rawType = typeof payload.type === 'string' ? payload.type.trim() : '';
    const data =
      payload.data && typeof payload.data === 'object'
        ? (payload.data as Record<string, unknown>)
        : payload;

    const externalPaymentId =
      typeof data.externalPaymentId === 'string'
        ? data.externalPaymentId.trim()
        : typeof data.external_payment_id === 'string'
        ? data.external_payment_id.trim()
        : '';

    if (!externalPaymentId) {
      throw new Error('Webhook payload missing externalPaymentId.');
    }

    let type: PaymentWebhookEventType = 'unknown';
    if (rawType === 'payment.succeeded' || rawType === 'checkout.session.completed') {
      type = 'payment.succeeded';
    } else if (rawType === 'payment.failed') {
      type = 'payment.failed';
    } else if (rawType === 'payment.refunded' || rawType === 'charge.refunded') {
      type = 'payment.refunded';
    }

    const rawPlan =
      typeof data.planId === 'string'
        ? data.planId
        : typeof data.plan === 'string'
        ? data.plan
        : undefined;
    const planId: PaidSubscriptionTier | undefined =
      rawPlan === 'sprint' || rawPlan === 'standard' || rawPlan === 'pro'
        ? rawPlan
        : undefined;

    const rawPeriod = typeof data.period === 'string' ? data.period : undefined;
    const period: BillingPeriod | undefined =
      rawPeriod === 'days' ||
      rawPeriod === 'week' ||
      rawPeriod === 'month' ||
      rawPeriod === 'year'
        ? rawPeriod
        : undefined;

    return {
      eventId:
        typeof payload.id === 'string' && payload.id.trim()
          ? payload.id.trim()
          : `evt_${externalPaymentId}`,
      type,
      externalPaymentId,
      userId: typeof data.userId === 'number' ? data.userId : undefined,
      planId,
      period,
      durationDays:
        typeof data.durationDays === 'number' ? data.durationDays : undefined,
      currencyCode:
        typeof data.currencyCode === 'string' ? data.currencyCode : undefined,
      amountLocal:
        typeof data.amountLocal === 'number' ? data.amountLocal : undefined,
      amountUsd: typeof data.amountUsd === 'number' ? data.amountUsd : undefined,
      paymentMethodId:
        typeof data.paymentMethodId === 'string'
          ? data.paymentMethodId
          : undefined,
      rawType,
    };
  }
}

export function getPaymentProvider(): PaymentProvider {
  const configured = (process.env.PAYMENT_PROVIDER ?? 'stub').trim().toLowerCase();
  switch (configured) {
    case 'stub':
    default:
      return new StubPaymentProvider();
  }
}
