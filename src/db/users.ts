import crypto from 'node:crypto';
import { and, desc, eq, gt, gte, isNull, lt, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  funnelEvents,
  paymentCheckouts,
  promoCodes,
  promoRedemptions,
  staffAssignments,
  studyPlans,
  subscriptions,
  subscriptionsLog,
  userDiagnostics,
  users,
} from './schema.ts';
import {
  adminAuth,
  canUseIdentityToolkitAdminApi,
  isIdentityToolkitBlockedError,
  markIdentityToolkitBlocked,
} from '../lib/firebase-admin.ts';
import type {
  AdminFunnelAnalyticsResponse,
  AdminFunnelStageRow,
  AdminPromoCodesResponse,
  AdminUserRow,
  AdminUsersAnalyticsResponse,
  FunnelEventName,
  PromoCodeRow,
  PromoRedemptionResult,
  StaffAssignmentRow,
  SubscriptionPlanId,
  SubscriptionSource,
  TrialCheckResult,
  UserAccessState,
  UserEntitlements,
} from '../types/ielts.ts';
import {
  getCountryConfig,
  getPeriodDisplayLabel,
  getTierDisplayLabel,
  PLAN_CATALOG,
  resolveDurationDays,
  type BillingPeriod,
  type CountryCode,
  type PaidSubscriptionTier,
  type SubscriptionStatus,
  type SubscriptionTier,
  type UserRole,
} from '../utils/pricing.ts';
import {
  calculateServerPlanQuote,
  PLAN_LIMITS,
  PLAN_PRIORITY,
  type ServerPlanQuote,
} from '../../server/config/plans.ts';
import {
  getPaymentProvider,
  type CreateCheckoutResult,
  type ParsedPaymentWebhookEvent,
} from '../../server/payments/PaymentProvider.ts';

export type DbUserRecord = typeof users.$inferSelect;
export type DbSubscriptionRecord = typeof subscriptions.$inferSelect;
export type DbPaymentCheckoutRecord = typeof paymentCheckouts.$inferSelect;

type DbExecutor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export function normalizeEmail(email?: string | null): string {
  return (email ?? '').trim().toLowerCase();
}

export function isAppleRelayEmail(email?: string | null): boolean {
  const norm = normalizeEmail(email);
  return (
    norm.endsWith('@privaterelay.appleid.com') ||
    norm.endsWith('@privaterelay.icloud.com')
  );
}

export function isSyntheticFallbackEmail(email?: string | null): boolean {
  return normalizeEmail(email).endsWith('.local');
}

/**
 * Security invariant (Account Linking & Privilege Elevation):
 * Unverified emails (for example GitHub accounts where email_verified !== true or
 * unverified email/password sign-ups) and Apple Private Relay forwarding addresses
 * (@privaterelay.appleid.com / @privaterelay.icloud.com) MUST NEVER claim
 * staff_assignments, bootstrap admin rights, or automatically merge privileges
 * with another account by email address.
 */
export function isTrustedVerifiedEmail(params: {
  email?: string | null;
  emailVerified?: boolean;
  authProvider?: string | null;
}): boolean {
  if (params.emailVerified !== true) return false;
  const norm = normalizeEmail(params.email);
  if (!norm || !norm.includes('@')) return false;
  if (isSyntheticFallbackEmail(norm)) return false;
  if (isAppleRelayEmail(norm)) return false;
  if (params.authProvider === 'anonymous') return false;
  return true;
}

export function getAdminBootstrapEmails(): Set<string> {
  const raw = process.env.ADMIN_BOOTSTRAP_EMAILS ?? '';
  return new Set(
    raw
      .split(',')
      .map((entry) => normalizeEmail(entry))
      .filter((entry) => entry.includes('@') && !isAppleRelayEmail(entry))
  );
}

export async function syncFirebaseRoleClaim(params: {
  uid: string;
  role: UserRole;
  existingTokenRole?: unknown;
  revokeTokensOnDemote?: boolean;
}): Promise<boolean> {
  if (!canUseIdentityToolkitAdminApi()) {
    return false;
  }
  try {
    if (params.existingTokenRole === params.role && !params.revokeTokensOnDemote) {
      return false;
    }
    const userRecord = await adminAuth.getUser(params.uid);
    const currentClaims = (userRecord.customClaims ?? {}) as Record<string, unknown>;
    if (currentClaims.role !== params.role) {
      await adminAuth.setCustomUserClaims(params.uid, {
        ...currentClaims,
        role: params.role,
      });
    }
    if (params.revokeTokensOnDemote && params.role === 'user') {
      await adminAuth.revokeRefreshTokens(params.uid);
    }
    return true;
  } catch (err) {
    if (isIdentityToolkitBlockedError(err)) {
      markIdentityToolkitBlocked();
      return false;
    }
    console.warn(
      '[auth] Failed to sync Firebase custom claims:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

function normalizePaidPlan(raw?: string | null): PaidSubscriptionTier | null {
  if (raw === 'sprint' || raw === 'standard' || raw === 'pro') return raw;
  return null;
}

function normalizeSource(raw?: string | null): SubscriptionSource {
  if (raw === 'gift' || raw === 'admin_gift') return 'gift';
  if (raw === 'promo') return 'promo';
  if (raw === 'staff') return 'staff';
  return 'payment';
}

function isSubscriptionRowCurrentlyActive(
  row: DbSubscriptionRecord,
  nowMs = Date.now()
): boolean {
  if (row.status !== 'active') return false;
  if (!row.expiresAt) return true;
  return new Date(row.expiresAt).getTime() > nowMs;
}

function pickBestActiveSubscription(
  rows: DbSubscriptionRecord[],
  nowMs = Date.now()
): DbSubscriptionRecord | null {
  const active = rows.filter((r) => isSubscriptionRowCurrentlyActive(r, nowMs));
  if (active.length === 0) return null;

  active.sort((a, b) => {
    const planA: SubscriptionPlanId =
      a.plan === 'staff' ? 'staff' : normalizePaidPlan(a.plan) ?? 'free';
    const planB: SubscriptionPlanId =
      b.plan === 'staff' ? 'staff' : normalizePaidPlan(b.plan) ?? 'free';
    const prioDiff = PLAN_PRIORITY[planB] - PLAN_PRIORITY[planA];
    if (prioDiff !== 0) return prioDiff;
    const expA = a.expiresAt ? new Date(a.expiresAt).getTime() : Number.MAX_SAFE_INTEGER;
    const expB = b.expiresAt ? new Date(b.expiresAt).getTime() : Number.MAX_SAFE_INTEGER;
    return expB - expA;
  });
  return active[0];
}

function computeEffectivePlanExpiresAt(
  rows: DbSubscriptionRecord[],
  plan: PaidSubscriptionTier,
  nowMs = Date.now()
): Date | null {
  let latestMs: number | null = null;
  for (const row of rows) {
    if (!isSubscriptionRowCurrentlyActive(row, nowMs)) continue;
    if (row.plan !== plan) continue;
    if (!row.expiresAt) return null;
    const expMs = new Date(row.expiresAt).getTime();
    if (latestMs === null || expMs > latestMs) {
      latestMs = expMs;
    }
  }
  return latestMs !== null ? new Date(latestMs) : null;
}

export function buildEntitlementsFromData(
  user: DbUserRecord,
  userSubscriptions: DbSubscriptionRecord[],
  nowMs = Date.now()
): { entitlements: UserEntitlements; activeBest: DbSubscriptionRecord | null; effectiveExpiresAt: Date | null } {
  const role: UserRole =
    user.role === 'admin' ? 'admin' : user.role === 'manager' ? 'manager' : 'user';

  if (role === 'admin' || role === 'manager') {
    return {
      entitlements: {
        isVip: true,
        plan: 'staff',
        expiresAt: null,
        source: 'staff',
        limits: PLAN_LIMITS.staff,
      },
      activeBest: null,
      effectiveExpiresAt: null,
    };
  }

  const best = pickBestActiveSubscription(userSubscriptions, nowMs);
  if (!best) {
    return {
      entitlements: {
        isVip: false,
        plan: 'free',
        expiresAt: null,
        source: null,
        limits: PLAN_LIMITS.free,
      },
      activeBest: null,
      effectiveExpiresAt: null,
    };
  }

  const paidPlan = normalizePaidPlan(best.plan);
  if (!paidPlan) {
    return {
      entitlements: {
        isVip: false,
        plan: 'free',
        expiresAt: null,
        source: null,
        limits: PLAN_LIMITS.free,
      },
      activeBest: null,
      effectiveExpiresAt: null,
    };
  }

  const effectiveExpiresAt = computeEffectivePlanExpiresAt(userSubscriptions, paidPlan, nowMs);
  return {
    entitlements: {
      isVip: true,
      plan: paidPlan,
      expiresAt: effectiveExpiresAt ? effectiveExpiresAt.toISOString() : null,
      source: normalizeSource(best.source),
      limits: PLAN_LIMITS[paidPlan],
    },
    activeBest: best,
    effectiveExpiresAt,
  };
}

/**
 * Single server-side source of truth for VIP entitlements and plan limits.
 * Reads `users.role` and active rows from the `subscriptions` table.
 */
export async function getEntitlements(
  userId: number,
  executor: DbExecutor = db
): Promise<UserEntitlements> {
  const [userRows, subRows] = await Promise.all([
    executor.select().from(users).where(eq(users.id, userId)).limit(1),
    executor
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.userId, userId),
          eq(subscriptions.status, 'active'),
          or(isNull(subscriptions.expiresAt), gt(subscriptions.expiresAt, new Date()))
        )
      )
      .orderBy(desc(subscriptions.createdAt)),
  ]);

  const user = userRows[0];
  if (!user) {
    return {
      isVip: false,
      plan: 'free',
      expiresAt: null,
      source: null,
      limits: PLAN_LIMITS.free,
    };
  }

  return buildEntitlementsFromData(user, subRows).entitlements;
}

export function resolveUserAccess(
  user: DbUserRecord,
  userSubscriptions?: DbSubscriptionRecord[]
): UserAccessState {
  const role: UserRole =
    user.role === 'admin' ? 'admin' : user.role === 'manager' ? 'manager' : 'user';
  const isAdmin = role === 'admin';
  const isManager = role === 'manager';
  const isFreeAdminAccess = isAdmin || isManager;
  const countryCfg = getCountryConfig(user.countryCode);
  const nowMs = Date.now();

  if (userSubscriptions !== undefined) {
    const { entitlements, activeBest, effectiveExpiresAt } = buildEntitlementsFromData(
      user,
      userSubscriptions,
      nowMs
    );

    const bestTier: SubscriptionTier =
      activeBest && normalizePaidPlan(activeBest.plan)
        ? normalizePaidPlan(activeBest.plan)!
        : 'free';

    const latestInactiveOrExpired =
      !activeBest && userSubscriptions.length > 0 ? userSubscriptions[0] : null;

    const status: SubscriptionStatus = activeBest
      ? activeBest.source === 'gift'
        ? 'gifted'
        : 'active'
      : latestInactiveOrExpired && latestInactiveOrExpired.status === 'active'
      ? 'expired'
      : user.subscriptionStatus === 'expired'
      ? 'expired'
      : 'inactive';

    const daysLeft =
      activeBest && effectiveExpiresAt
        ? Math.max(1, Math.ceil((effectiveExpiresAt.getTime() - nowMs) / 86_400_000))
        : null;

    const period: BillingPeriod | null =
      activeBest?.period === 'days' ||
      activeBest?.period === 'week' ||
      activeBest?.period === 'month' ||
      activeBest?.period === 'year'
        ? activeBest.period
        : null;

    return {
      userId: user.id,
      email: user.email,
      role,
      isPrimaryAdmin: false,
      isAdmin,
      isManager,
      hasVipAccess: entitlements.isVip,
      isFreeAdminAccess,
      countryCode: countryCfg.countryCode,
      currencyCode: countryCfg.currencyCode,
      subscription: {
        tier: bestTier,
        status,
        period,
        durationDays: activeBest?.durationDays ?? null,
        startedAt: activeBest?.startsAt
          ? new Date(activeBest.startsAt).toISOString()
          : null,
        expiresAt: effectiveExpiresAt ? effectiveExpiresAt.toISOString() : null,
        daysLeft,
        source: entitlements.source,
        giftedByEmail: activeBest?.grantedByEmail ?? null,
        giftNote: activeBest?.note ?? null,
      },
      entitlements,
    };
  }

  // Fallback snapshot mapping when subscription rows were not supplied
  const rawTier: SubscriptionTier =
    user.subscriptionTier === 'sprint' ||
    user.subscriptionTier === 'standard' ||
    user.subscriptionTier === 'pro'
      ? user.subscriptionTier
      : 'free';

  const rawStatus: SubscriptionStatus =
    user.subscriptionStatus === 'active' ||
    user.subscriptionStatus === 'gifted' ||
    user.subscriptionStatus === 'expired'
      ? user.subscriptionStatus
      : 'inactive';

  const expiresAt = user.subscriptionExpiresAt ? new Date(user.subscriptionExpiresAt) : null;
  const isNotExpired = !expiresAt || expiresAt.getTime() > nowMs;
  const hasPaidOrGiftedSub =
    rawTier !== 'free' &&
    (rawStatus === 'active' || rawStatus === 'gifted') &&
    isNotExpired;

  const effectiveStatus: SubscriptionStatus =
    rawTier !== 'free' && (rawStatus === 'active' || rawStatus === 'gifted') && !isNotExpired
      ? 'expired'
      : rawStatus;

  const daysLeft =
    hasPaidOrGiftedSub && expiresAt
      ? Math.max(1, Math.ceil((expiresAt.getTime() - nowMs) / 86_400_000))
      : null;

  const plan: SubscriptionPlanId = isFreeAdminAccess
    ? 'staff'
    : hasPaidOrGiftedSub
    ? rawTier
    : 'free';

  const entitlements: UserEntitlements = {
    isVip: isFreeAdminAccess || hasPaidOrGiftedSub,
    plan,
    expiresAt: isFreeAdminAccess ? null : hasPaidOrGiftedSub && expiresAt ? expiresAt.toISOString() : null,
    source: isFreeAdminAccess
      ? 'staff'
      : hasPaidOrGiftedSub
      ? rawStatus === 'gifted'
        ? 'gift'
        : 'payment'
      : null,
    limits: PLAN_LIMITS[plan],
  };

  return {
    userId: user.id,
    email: user.email,
    role,
    isPrimaryAdmin: false,
    isAdmin,
    isManager,
    hasVipAccess: entitlements.isVip,
    isFreeAdminAccess,
    countryCode: countryCfg.countryCode,
    currencyCode: countryCfg.currencyCode,
    subscription: {
      tier: hasPaidOrGiftedSub ? rawTier : 'free',
      status: effectiveStatus,
      period:
        user.subscriptionPeriod === 'days' ||
        user.subscriptionPeriod === 'week' ||
        user.subscriptionPeriod === 'month' ||
        user.subscriptionPeriod === 'year'
          ? user.subscriptionPeriod
          : null,
      durationDays: user.subscriptionDurationDays ?? null,
      startedAt: user.subscriptionStartedAt
        ? new Date(user.subscriptionStartedAt).toISOString()
        : null,
      expiresAt: expiresAt ? expiresAt.toISOString() : null,
      daysLeft,
      source: entitlements.source,
      giftedByEmail: user.giftedByEmail ?? null,
      giftNote: user.giftNote ?? null,
    },
    entitlements,
    trialCheckUsed: user.trialCheckUsed === true,
  };
}

export async function getUserAccessState(
  user: DbUserRecord,
  executor: DbExecutor = db
): Promise<UserAccessState> {
  const userSubs = await executor
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userId, user.id))
    .orderBy(desc(subscriptions.createdAt));

  return resolveUserAccess(user, userSubs);
}

async function syncUserSubscriptionSnapshot(
  tx: DbExecutor,
  userId: number,
  now = new Date()
): Promise<DbUserRecord> {
  const [userRows, subRows] = await Promise.all([
    tx.select().from(users).where(eq(users.id, userId)).limit(1),
    tx
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.userId, userId),
          eq(subscriptions.status, 'active'),
          or(isNull(subscriptions.expiresAt), gt(subscriptions.expiresAt, now))
        )
      )
      .orderBy(desc(subscriptions.createdAt)),
  ]);

  const user = userRows[0];
  if (!user) {
    throw new Error('Пользователь не найден.');
  }

  const best = pickBestActiveSubscription(subRows, now.getTime());
  if (!best) {
    const cleared = await tx
      .update(users)
      .set({
        subscriptionTier: 'free',
        subscriptionStatus: 'inactive',
        subscriptionPeriod: null,
        subscriptionDurationDays: null,
        subscriptionExpiresAt: null,
        giftedByEmail: null,
        giftNote: null,
        updatedAt: now,
      })
      .where(eq(users.id, userId))
      .returning();
    return cleared[0] ?? user;
  }

  const paidPlan = normalizePaidPlan(best.plan) ?? 'standard';
  const effectiveExpiresAt =
    computeEffectivePlanExpiresAt(subRows, paidPlan, now.getTime()) ??
    best.expiresAt ??
    now;

  const updated = await tx
    .update(users)
    .set({
      subscriptionTier: paidPlan,
      subscriptionStatus: best.source === 'gift' ? 'gifted' : 'active',
      subscriptionPeriod: best.period,
      subscriptionDurationDays: best.durationDays,
      subscriptionStartedAt: best.startsAt,
      subscriptionExpiresAt: effectiveExpiresAt,
      giftedByEmail: best.grantedByEmail ?? null,
      giftNote: best.note ?? null,
      updatedAt: now,
    })
    .where(eq(users.id, userId))
    .returning();

  return updated[0] ?? user;
}

async function computeStackedDatesForTier(
  tx: DbExecutor,
  userId: number,
  tier: PaidSubscriptionTier,
  durationDays: number,
  now = new Date()
): Promise<{ startsAt: Date; expiresAt: Date }> {
  // Only stack onto an active subscription of the SAME tier so a cheap sprint
  // never extends an active higher tier (e.g. pro).
  const activeSameTier = await tx
    .select()
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.userId, userId),
        eq(subscriptions.plan, tier),
        eq(subscriptions.status, 'active'),
        gt(subscriptions.expiresAt, now)
      )
    )
    .orderBy(desc(subscriptions.expiresAt))
    .limit(1);

  const startsAt =
    activeSameTier[0]?.expiresAt &&
    new Date(activeSameTier[0].expiresAt).getTime() > now.getTime()
      ? new Date(activeSameTier[0].expiresAt)
      : now;

  const expiresAt = new Date(startsAt.getTime() + durationDays * 86_400_000);
  return { startsAt, expiresAt };
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  emailVerified?: boolean;
  authProvider?: string | null;
  displayName?: string | null;
  photoUrl?: string | null;
  detectedCountryCode?: CountryCode | null;
}): Promise<DbUserRecord> {
  try {
    const cleanEmail = (params.email || `${params.uid}@user.local`).trim();
    const normEmail = normalizeEmail(cleanEmail);
    const verified = params.emailVerified === true;
    const authProvider = params.authProvider ?? null;
    const trustedIdentity = isTrustedVerifiedEmail({
      email: cleanEmail,
      emailVerified: verified,
      authProvider,
    });
    const countryCfg = getCountryConfig(params.detectedCountryCode ?? 'TJ');

    const syncedUser = await db.transaction(async (tx) => {
      let assignedRole: UserRole | null = null;

      // Only verified, non-relay emails may claim a pre-assigned staff role or bootstrap admin.
      if (trustedIdentity) {
        const staffRow = await tx
          .select()
          .from(staffAssignments)
          .where(eq(staffAssignments.email, normEmail))
          .limit(1);
        if (staffRow[0]) {
          assignedRole = staffRow[0].role === 'admin' ? 'admin' : 'manager';
        } else {
          const bootstrapEmails = getAdminBootstrapEmails();
          if (bootstrapEmails.has(normEmail)) {
            // Bootstrap rule: promote ONLY when no admin exists in DB yet.
            const adminCountRows = await tx
              .select({ cnt: sql<number>`count(*)::int` })
              .from(users)
              .where(eq(users.role, 'admin'));
            if ((adminCountRows[0]?.cnt ?? 0) === 0) {
              assignedRole = 'admin';
            }
          }
        }
      }

      const existingBefore = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.uid, params.uid))
        .limit(1);
      const isNewAccount = existingBefore.length === 0;

      const result = await tx
        .insert(users)
        .values({
          uid: params.uid,
          email: cleanEmail,
          emailVerified: verified,
          authProvider,
          displayName: params.displayName ?? null,
          photoUrl: params.photoUrl ?? null,
          role: assignedRole ?? 'user',
          countryCode: countryCfg.countryCode,
          currencyCode: countryCfg.currencyCode,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: cleanEmail,
            emailVerified: verified,
            ...(authProvider ? { authProvider } : {}),
            ...(params.displayName ? { displayName: params.displayName } : {}),
            ...(params.photoUrl ? { photoUrl: params.photoUrl } : {}),
            ...(assignedRole ? { role: assignedRole } : {}),
            updatedAt: new Date(),
          },
        })
        .returning();

      const resolvedUser =
        result[0] ??
        (await tx.select().from(users).where(eq(users.uid, params.uid)).limit(1))[0];
      if (!resolvedUser) {
        throw new Error('Failed to load user record after upsert.');
      }

      if (isNewAccount) {
        await tx.insert(funnelEvents).values({
          eventName: 'signup',
          userId: resolvedUser.id,
          sessionId: null,
          source: authProvider ?? 'firebase',
          metadataJson: {
            countryCode: resolvedUser.countryCode,
          },
        });
      }

      return resolvedUser;
    });

    return syncedUser;
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Database error while syncing user account.', { cause: error });
  }
}

export async function setUserOnboardingCompleted(
  userId: number,
  completed: boolean
): Promise<DbUserRecord | null> {
  try {
    const updated = await db
      .update(users)
      .set({
        onboardingCompleted: completed,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return updated[0] ?? null;
  } catch (error) {
    console.error('Database query failed in setUserOnboardingCompleted:', error);
    throw new Error('Database error while updating onboarding status.', { cause: error });
  }
}

export async function updateUserCountryPreference(
  userId: number,
  countryCode: string
): Promise<DbUserRecord | null> {
  const cfg = getCountryConfig(countryCode);
  const updated = await db
    .update(users)
    .set({
      countryCode: cfg.countryCode,
      currencyCode: cfg.currencyCode,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning();
  return updated[0] ?? null;
}

export async function createPendingCheckout(params: {
  user: DbUserRecord;
  planId: PaidSubscriptionTier;
  period: BillingPeriod;
  days?: number;
  paymentMethodId?: string;
}): Promise<{ checkout: CreateCheckoutResult; quote: ServerPlanQuote; record: DbPaymentCheckoutRecord }> {
  const quote = calculateServerPlanQuote({
    planId: params.planId,
    period: params.period,
    days: params.days,
    paymentMethodId: params.paymentMethodId,
    displayCountryCode: params.user.countryCode,
  });

  const provider = getPaymentProvider({ paymentMethodId: quote.paymentMethod.id });
  const checkout = await provider.createCheckout({
    userId: params.user.id,
    userEmail: params.user.email,
    planId: quote.planId,
    period: quote.period,
    durationDays: quote.durationDays,
    paymentMethodId: quote.paymentMethod.id,
    currencyCode: quote.paymentCurrencyCode,
    amountLocal: quote.paymentAmountLocal,
    amountUsd: quote.amountUsd,
  });

  const now = new Date();
  const inserted = await db
    .insert(paymentCheckouts)
    .values({
      externalPaymentId: checkout.externalPaymentId,
      provider: checkout.provider,
      userId: params.user.id,
      plan: quote.planId,
      period: quote.period,
      durationDays: quote.durationDays,
      paymentMethodId: quote.paymentMethod.id,
      countryCode: quote.paymentCountryCode,
      currencyCode: quote.paymentCurrencyCode,
      amountLocal: quote.paymentAmountLocal,
      amountUsd: quote.amountUsd,
      status: checkout.status,
      checkoutUrl: checkout.checkoutUrl,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return {
    checkout,
    quote,
    record: inserted[0],
  };
}

export async function processPaymentWebhookEvent(
  event: ParsedPaymentWebhookEvent
): Promise<{
  ok: boolean;
  idempotent: boolean;
  action: 'activated' | 'already_processed' | 'failed' | 'refunded' | 'ignored';
}> {
  if (event.type === 'unknown') {
    return { ok: true, idempotent: false, action: 'ignored' };
  }

  return db.transaction(async (tx) => {
    const now = new Date();

    if (event.type === 'payment.failed') {
      await tx
        .update(paymentCheckouts)
        .set({ status: 'failed', updatedAt: now })
        .where(
          and(
            eq(paymentCheckouts.externalPaymentId, event.externalPaymentId),
            eq(paymentCheckouts.status, 'pending')
          )
        );
      return { ok: true, idempotent: false, action: 'failed' as const };
    }

    if (event.type === 'payment.refunded') {
      await tx
        .update(paymentCheckouts)
        .set({ status: 'refunded', updatedAt: now })
        .where(eq(paymentCheckouts.externalPaymentId, event.externalPaymentId));

      const revokedRows = await tx
        .update(subscriptions)
        .set({ status: 'revoked' })
        .where(
          and(
            eq(subscriptions.externalPaymentId, event.externalPaymentId),
            eq(subscriptions.status, 'active')
          )
        )
        .returning({ userId: subscriptions.userId });

      for (const row of revokedRows) {
        await syncUserSubscriptionSnapshot(tx, row.userId, now);
      }

      return {
        ok: true,
        idempotent: revokedRows.length === 0,
        action: 'refunded' as const,
      };
    }

    // event.type === 'payment.succeeded'
    // 1. Idempotency check by unique external_payment_id in subscriptions
    const existingSub = await tx
      .select({ id: subscriptions.id })
      .from(subscriptions)
      .where(eq(subscriptions.externalPaymentId, event.externalPaymentId))
      .limit(1);

    if (existingSub[0]) {
      return {
        ok: true,
        idempotent: true,
        action: 'already_processed' as const,
      };
    }

    // 2. Resolve authoritative order details from server-side payment_checkouts if present
    const checkoutRows = await tx
      .select()
      .from(paymentCheckouts)
      .where(eq(paymentCheckouts.externalPaymentId, event.externalPaymentId))
      .limit(1);
    const checkout = checkoutRows[0];

    const targetUserId = checkout?.userId ?? event.userId;
    if (!targetUserId) {
      throw new Error('Webhook payment.succeeded missing target userId.');
    }

    const userRows = await tx
      .select()
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);
    const targetUser = userRows[0];
    if (!targetUser) {
      throw new Error('Webhook payment.succeeded references unknown user.');
    }

    const quote = checkout
      ? {
          planId: normalizePaidPlan(checkout.plan) ?? 'standard',
          period: (checkout.period as BillingPeriod) || 'month',
          durationDays: checkout.durationDays,
          paymentCountryCode: getCountryConfig(checkout.countryCode).countryCode,
          paymentCurrencyCode: checkout.currencyCode,
          paymentAmountLocal: checkout.amountLocal,
          amountUsd: checkout.amountUsd,
        }
      : (() => {
          const serverQuote = calculateServerPlanQuote({
            planId: event.planId ?? 'standard',
            period: event.period ?? 'month',
            days: event.durationDays,
            paymentMethodId: event.paymentMethodId,
            displayCountryCode: targetUser.countryCode,
          });
          return {
            planId: serverQuote.planId,
            period: serverQuote.period,
            durationDays: serverQuote.durationDays,
            paymentCountryCode: serverQuote.paymentCountryCode,
            paymentCurrencyCode: serverQuote.paymentCurrencyCode,
            paymentAmountLocal: serverQuote.paymentAmountLocal,
            amountUsd: serverQuote.amountUsd,
          };
        })();

    const { startsAt, expiresAt } = await computeStackedDatesForTier(
      tx,
      targetUser.id,
      quote.planId,
      quote.durationDays,
      now
    );

    const insertedSub = await tx
      .insert(subscriptions)
      .values({
        userId: targetUser.id,
        plan: quote.planId,
        period: quote.period,
        durationDays: quote.durationDays,
        status: 'active',
        startsAt,
        expiresAt,
        source: 'payment',
        externalPaymentId: event.externalPaymentId,
        countryCode: quote.paymentCountryCode,
        currencyCode: quote.paymentCurrencyCode,
        amountLocal: quote.paymentAmountLocal,
        amountUsd: quote.amountUsd,
        grantedByEmail: null,
        note: `Оплата ${event.externalPaymentId}`,
        createdAt: now,
      })
      .onConflictDoNothing({ target: subscriptions.externalPaymentId })
      .returning();

    if (!insertedSub[0]) {
      return {
        ok: true,
        idempotent: true,
        action: 'already_processed' as const,
      };
    }

    if (checkout) {
      await tx
        .update(paymentCheckouts)
        .set({ status: 'paid', updatedAt: now })
        .where(eq(paymentCheckouts.id, checkout.id));
    }

    await tx.insert(subscriptionsLog).values({
      userId: targetUser.id,
      tier: quote.planId,
      period: quote.period,
      durationDays: quote.durationDays,
      countryCode: quote.paymentCountryCode,
      currencyCode: quote.paymentCurrencyCode,
      amountLocal: quote.paymentAmountLocal,
      amountUsd: quote.amountUsd,
      source: 'payment',
      grantedByEmail: null,
      note: `Подтверждена оплата ${event.externalPaymentId}`,
      expiresAt,
      createdAt: now,
    });

    await syncUserSubscriptionSnapshot(tx, targetUser.id, now);

    await tx.insert(funnelEvents).values({
      eventName: 'payment_success',
      userId: targetUser.id,
      sessionId: null,
      source: 'webhook',
      metadataJson: {
        plan: quote.planId,
        period: quote.period,
        durationDays: quote.durationDays,
        amountUsd: quote.amountUsd,
        currency: quote.paymentCurrencyCode,
      },
      createdAt: now,
    });

    return {
      ok: true,
      idempotent: false,
      action: 'activated' as const,
    };
  });
}

export async function giftUserSubscription(params: {
  targetUserId: number;
  adminEmail: string;
  tier: PaidSubscriptionTier;
  period: BillingPeriod;
  durationDays?: number;
  note?: string | null;
}): Promise<DbUserRecord | null> {
  return db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(users)
      .where(eq(users.id, params.targetUserId))
      .limit(1);
    if (!existing[0]) return null;

    const target = existing[0];
    const resolvedDays = resolveDurationDays(params.period, params.durationDays);
    const now = new Date();
    const { startsAt, expiresAt } = await computeStackedDatesForTier(
      tx,
      target.id,
      params.tier,
      resolvedDays,
      now
    );

    const cleanNote =
      params.note?.trim().slice(0, 220) || 'Подарок от администратора IELTS Lab';
    const cfg = getCountryConfig(target.countryCode);
    const adminEmail = normalizeEmail(params.adminEmail);

    await tx.insert(subscriptions).values({
      userId: target.id,
      plan: params.tier,
      period: params.period,
      durationDays: resolvedDays,
      status: 'active',
      startsAt,
      expiresAt,
      source: 'gift',
      externalPaymentId: null,
      countryCode: cfg.countryCode,
      currencyCode: cfg.currencyCode,
      amountLocal: 0,
      amountUsd: 0,
      grantedByEmail: adminEmail,
      note: cleanNote,
      createdAt: now,
    });

    await tx.insert(subscriptionsLog).values({
      userId: target.id,
      tier: params.tier,
      period: params.period,
      durationDays: resolvedDays,
      countryCode: cfg.countryCode,
      currencyCode: cfg.currencyCode,
      amountLocal: 0,
      amountUsd: 0,
      source: 'gift',
      grantedByEmail: adminEmail,
      note: cleanNote,
      expiresAt,
      createdAt: now,
    });

    return syncUserSubscriptionSnapshot(tx, target.id, now);
  });
}

export async function revokeUserSubscription(
  targetUserId: number
): Promise<DbUserRecord | null> {
  return db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);
    if (!existing[0]) return null;

    const now = new Date();
    await tx
      .update(subscriptions)
      .set({ status: 'revoked' })
      .where(and(eq(subscriptions.userId, targetUserId), eq(subscriptions.status, 'active')));

    return syncUserSubscriptionSnapshot(tx, targetUserId, now);
  });
}

export async function assignStaffRoleByEmail(params: {
  email: string;
  role: UserRole;
  assignedByEmail: string;
  note?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const cleanEmail = normalizeEmail(params.email);
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { ok: false, error: 'Укажите корректный email сотрудника.' };
  }
  if (isAppleRelayEmail(cleanEmail) || isSyntheticFallbackEmail(cleanEmail)) {
    return {
      ok: false,
      error:
        'Нельзя назначать права персонала на анонимный Apple Relay или технический адрес.',
    };
  }

  const now = new Date();
  const cleanNote = params.note?.trim().slice(0, 180) || null;

  const matchedUsers = await db
    .select()
    .from(users)
    .where(sql`lower(trim(${users.email})) = ${cleanEmail}`);

  // Prevent removing the last admin account in the database.
  if (params.role !== 'admin') {
    const otherAdmins = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'admin'), sql`lower(trim(${users.email})) <> ${cleanEmail}`))
      .limit(1);
    const demotingAnAdmin = matchedUsers.some((u) => u.role === 'admin');
    if (demotingAnAdmin && otherAdmins.length === 0) {
      return { ok: false, error: 'Нельзя снять права с последнего администратора платформы.' };
    }
  }

  if (params.role === 'user') {
    await db.delete(staffAssignments).where(eq(staffAssignments.email, cleanEmail));
  } else {
    await db
      .insert(staffAssignments)
      .values({
        email: cleanEmail,
        role: params.role,
        assignedByEmail: normalizeEmail(params.assignedByEmail),
        note: cleanNote,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: staffAssignments.email,
        set: {
          role: params.role,
          assignedByEmail: normalizeEmail(params.assignedByEmail),
          note: cleanNote,
          updatedAt: now,
        },
      });
  }

  for (const u of matchedUsers) {
    // Unverified accounts (for example unverified GitHub emails) cannot be elevated to staff.
    if (params.role !== 'user' && !u.emailVerified) {
      continue;
    }
    await db
      .update(users)
      .set({
        role: params.role,
        updatedAt: now,
      })
      .where(eq(users.id, u.id));

    await syncFirebaseRoleClaim({
      uid: u.uid,
      role: params.role,
      revokeTokensOnDemote: u.role !== 'user' && params.role === 'user',
    });
  }

  return { ok: true };
}

export async function listAdminUsersAnalytics(): Promise<AdminUsersAnalyticsResponse> {
  const [userRows, staffRows, subRows] = await Promise.all([
    db.select().from(users).orderBy(desc(users.createdAt)),
    db.select().from(staffAssignments).orderBy(desc(staffAssignments.updatedAt)),
    db.select().from(subscriptions).orderBy(desc(subscriptions.createdAt)),
  ]);

  const subsByUserId = new Map<number, DbSubscriptionRecord[]>();
  for (const sub of subRows) {
    const arr = subsByUserId.get(sub.userId) ?? [];
    arr.push(sub);
    subsByUserId.set(sub.userId, arr);
  }

  const knownEmails = new Set(userRows.map((u) => normalizeEmail(u.email)));
  const countryBuckets = new Map<
    string,
    {
      countryCode: string;
      countryNameRu: string;
      currencyCode: string;
      count: number;
      vipCount: number;
    }
  >();
  const tariffBuckets = new Map<string, { tierKey: string; labelRu: string; count: number }>([
    [
      'admin_free',
      { tierKey: 'admin_free', labelRu: 'Админ / Менеджер (бесплатный VIP)', count: 0 },
    ],
    ['pro', { tierKey: 'pro', labelRu: getTierDisplayLabel('pro'), count: 0 }],
    ['standard', { tierKey: 'standard', labelRu: getTierDisplayLabel('standard'), count: 0 }],
    ['sprint', { tierKey: 'sprint', labelRu: getTierDisplayLabel('sprint'), count: 0 }],
    ['free', { tierKey: 'free', labelRu: getTierDisplayLabel('free'), count: 0 }],
  ]);

  let vipUsersCount = 0;
  let giftedUsersCount = 0;
  let adminUsersCount = 0;
  let managerUsersCount = 0;

  const mappedUsers: AdminUserRow[] = userRows.map((u) => {
    const access = resolveUserAccess(u, subsByUserId.get(u.id) ?? []);
    if (access.isAdmin) adminUsersCount += 1;
    if (access.isManager) managerUsersCount += 1;
    if (access.hasVipAccess) vipUsersCount += 1;
    if (access.subscription.status === 'gifted') giftedUsersCount += 1;

    const cCfg = getCountryConfig(access.countryCode);
    const existingCountry = countryBuckets.get(cCfg.countryCode) ?? {
      countryCode: cCfg.countryCode,
      countryNameRu: cCfg.countryNameRu,
      currencyCode: cCfg.currencyCode,
      count: 0,
      vipCount: 0,
    };
    existingCountry.count += 1;
    if (access.hasVipAccess) existingCountry.vipCount += 1;
    countryBuckets.set(cCfg.countryCode, existingCountry);

    if (access.isFreeAdminAccess) {
      tariffBuckets.get('admin_free')!.count += 1;
    } else if (
      access.hasVipAccess &&
      (access.subscription.tier === 'pro' ||
        access.subscription.tier === 'standard' ||
        access.subscription.tier === 'sprint')
    ) {
      tariffBuckets.get(access.subscription.tier)!.count += 1;
    } else {
      tariffBuckets.get('free')!.count += 1;
    }

    return {
      id: u.id,
      email: u.email,
      displayName: u.displayName,
      photoUrl: u.photoUrl,
      role: access.role,
      isPrimaryAdmin: false,
      countryCode: access.countryCode,
      currencyCode: access.currencyCode,
      onboardingCompleted: u.onboardingCompleted,
      subscription: access.subscription,
      hasVipAccess: access.hasVipAccess,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
    };
  });

  if (adminUsersCount === 1) {
    for (const row of mappedUsers) {
      if (row.role === 'admin') {
        row.isPrimaryAdmin = true;
      }
    }
  }

  const mappedStaff: StaffAssignmentRow[] = staffRows.map((s) => ({
    id: s.id,
    email: s.email,
    role: s.role === 'admin' ? 'admin' : 'manager',
    assignedByEmail: s.assignedByEmail,
    note: s.note,
    isActiveUser: knownEmails.has(normalizeEmail(s.email)),
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  }));

  return {
    totalUsers: mappedUsers.length,
    vipUsersCount,
    giftedUsersCount,
    adminUsersCount,
    managerUsersCount,
    byCountry: Array.from(countryBuckets.values()).sort((a, b) => b.count - a.count),
    byTariff: Array.from(tariffBuckets.values()),
    users: mappedUsers,
    staffAssignments: mappedStaff,
  };
}

// ================= VIP PROMO CODES =================

const PROMO_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PROMO_CODE_PATTERN = /^[A-Z0-9_-]{4,32}$/;

export function normalizePromoCode(raw?: string | null): string {
  return (raw ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

export function generateReadablePromoCode(prefix = 'VIP'): string {
  const cleanPrefix =
    prefix
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8) || 'VIP';
  const bytes = crypto.randomBytes(8);
  const chars = Array.from(bytes, (b) => PROMO_ALPHABET[b % PROMO_ALPHABET.length]);
  return `${cleanPrefix}-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}`;
}

function mapPromoRow(row: typeof promoCodes.$inferSelect): PromoCodeRow {
  const tier: PaidSubscriptionTier =
    row.tier === 'sprint' || row.tier === 'standard' ? row.tier : 'pro';
  const period: BillingPeriod =
    row.period === 'days' || row.period === 'week' || row.period === 'year'
      ? row.period
      : 'month';
  return {
    id: row.id,
    code: row.code,
    tier,
    period,
    durationDays: row.durationDays,
    maxUses: row.maxUses ?? null,
    usedCount: row.usedCount,
    isActive: row.isActive,
    note: row.note ?? null,
    createdByEmail: row.createdByEmail,
    expiresAt: row.expiresAt ? new Date(row.expiresAt).toISOString() : null,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export async function listAdminPromoCodes(): Promise<AdminPromoCodesResponse> {
  const rows = await db.select().from(promoCodes).orderBy(desc(promoCodes.createdAt));
  const nowMs = Date.now();
  const mapped = rows.map(mapPromoRow);

  let activeCodesCount = 0;
  let totalRedemptionsCount = 0;

  for (const item of mapped) {
    totalRedemptionsCount += item.usedCount;
    const notExpired = !item.expiresAt || new Date(item.expiresAt).getTime() > nowMs;
    const hasUsesLeft = item.maxUses === null || item.usedCount < item.maxUses;
    if (item.isActive && notExpired && hasUsesLeft) {
      activeCodesCount += 1;
    }
  }

  return {
    totalCodes: mapped.length,
    activeCodesCount,
    totalRedemptionsCount,
    promoCodes: mapped,
  };
}

export async function createPromoCode(params: {
  code?: string | null;
  tier?: PaidSubscriptionTier;
  period?: BillingPeriod;
  durationDays?: number;
  maxUses?: number | null;
  expiresAt?: string | null;
  note?: string | null;
  createdByEmail: string;
}): Promise<{ ok: true; promo: PromoCodeRow } | { ok: false; status: number; error: string }> {
  const tier: PaidSubscriptionTier =
    params.tier === 'sprint' || params.tier === 'standard' ? params.tier : 'pro';
  const def = PLAN_CATALOG[tier];
  const period: BillingPeriod =
    params.period && def.allowedPeriods.includes(params.period)
      ? params.period
      : def.defaultPeriod;
  const resolvedDays = resolveDurationDays(period, params.durationDays);

  let resolvedMaxUses: number | null = null;
  if (params.maxUses !== undefined && params.maxUses !== null) {
    const parsedMax = Number(params.maxUses);
    if (!Number.isInteger(parsedMax) || parsedMax < 1 || parsedMax > 100000) {
      return {
        ok: false,
        status: 400,
        error:
          'Лимит активаций должен быть целым числом от 1 до 100 000 (или пустым для безлимита).',
      };
    }
    resolvedMaxUses = parsedMax;
  }

  let resolvedExpiresAt: Date | null = null;
  if (params.expiresAt && params.expiresAt.trim()) {
    const rawDate = params.expiresAt.trim();
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? new Date(`${rawDate}T23:59:59.999Z`)
      : new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) {
      return {
        ok: false,
        status: 400,
        error: 'Укажите корректную дату окончания действия промокода.',
      };
    }
    if (parsed.getTime() <= Date.now()) {
      return {
        ok: false,
        status: 400,
        error: 'Дата окончания промокода должна быть в будущем.',
      };
    }
    resolvedExpiresAt = parsed;
  }

  let finalCode = normalizePromoCode(params.code);
  if (finalCode) {
    if (!PROMO_CODE_PATTERN.test(finalCode)) {
      return {
        ok: false,
        status: 400,
        error:
          'Промокод должен содержать от 4 до 32 символов (латиница A-Z, цифры 0-9, дефис или _).',
      };
    }
  } else {
    finalCode = generateReadablePromoCode(
      tier === 'pro' ? 'PRO' : tier === 'sprint' ? 'SPRINT' : 'VIP'
    );
  }

  const cleanNote = params.note?.trim().slice(0, 220) || null;
  const now = new Date();

  try {
    const inserted = await db
      .insert(promoCodes)
      .values({
        code: finalCode,
        tier,
        period,
        durationDays: resolvedDays,
        maxUses: resolvedMaxUses,
        usedCount: 0,
        isActive: true,
        note: cleanNote,
        createdByEmail: normalizeEmail(params.createdByEmail),
        expiresAt: resolvedExpiresAt,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (!inserted[0]) {
      return { ok: false, status: 500, error: 'Не удалось сохранить промокод.' };
    }
    return { ok: true, promo: mapPromoRow(inserted[0]) };
  } catch (err) {
    const errObj = err as { code?: string; cause?: { code?: string } };
    const pgCode = errObj?.code ?? errObj?.cause?.code;
    if (pgCode === '23505') {
      return { ok: false, status: 409, error: `Промокод «${finalCode}» уже существует.` };
    }
    throw err;
  }
}

export async function updatePromoCodeStatus(
  promoId: number,
  isActive: boolean
): Promise<PromoCodeRow | null> {
  const updated = await db
    .update(promoCodes)
    .set({
      isActive,
      updatedAt: new Date(),
    })
    .where(eq(promoCodes.id, promoId))
    .returning();
  return updated[0] ? mapPromoRow(updated[0]) : null;
}

export async function deletePromoCode(promoId: number): Promise<boolean> {
  const deleted = await db
    .delete(promoCodes)
    .where(eq(promoCodes.id, promoId))
    .returning({ id: promoCodes.id });
  return deleted.length > 0;
}

class PromoRedemptionError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function redeemPromoCode(params: {
  userId: number;
  rawCode: string;
}): Promise<
  | ({ ok: true } & PromoRedemptionResult)
  | { ok: false; status: number; error: string }
> {
  const cleanCode = normalizePromoCode(params.rawCode);
  if (!cleanCode || !PROMO_CODE_PATTERN.test(cleanCode)) {
    return {
      ok: false,
      status: 400,
      error: 'Введите корректный промокод (4–32 латинских символа, цифры, «-» или «_»).',
    };
  }

  try {
    const result = await db.transaction(async (tx) => {
      const userRows = await tx
        .select()
        .from(users)
        .where(eq(users.id, params.userId))
        .limit(1);
      const user = userRows[0];
      if (!user) {
        throw new PromoRedemptionError(404, 'Пользователь не найден.');
      }

      const now = new Date();

      const promoRows = await tx
        .select()
        .from(promoCodes)
        .where(eq(promoCodes.code, cleanCode))
        .limit(1);
      const promo = promoRows[0];
      if (!promo) {
        throw new PromoRedemptionError(
          400,
          'Промокод недействителен, отключён или исчерпан.'
        );
      }

      // Check per-user duplicate first (unique index promo_redemptions_code_user_idx enforces atomically)
      const existingRedemption = await tx
        .select({ id: promoRedemptions.id })
        .from(promoRedemptions)
        .where(
          and(
            eq(promoRedemptions.promoCodeId, promo.id),
            eq(promoRedemptions.userId, user.id)
          )
        )
        .limit(1);
      if (existingRedemption[0]) {
        throw new PromoRedemptionError(409, 'Вы уже активировали этот промокод ранее.');
      }

      // Atomic conditional increment in transaction: prevents concurrent oversubscription
      const incremented = await tx
        .update(promoCodes)
        .set({
          usedCount: sql`${promoCodes.usedCount} + 1`,
          updatedAt: now,
        })
        .where(
          and(
            eq(promoCodes.id, promo.id),
            eq(promoCodes.isActive, true),
            or(isNull(promoCodes.expiresAt), gt(promoCodes.expiresAt, now)),
            or(isNull(promoCodes.maxUses), lt(promoCodes.usedCount, promoCodes.maxUses))
          )
        )
        .returning();

      if (!incremented[0]) {
        throw new PromoRedemptionError(
          400,
          'Промокод недействителен, отключён или исчерпан.'
        );
      }

      // Unique (promo_code_id, user_id) constraint guarantees a user can never redeem twice
      // even under parallel race conditions.
      await tx.insert(promoRedemptions).values({
        promoCodeId: promo.id,
        userId: user.id,
        userEmail: user.email,
        redeemedAt: now,
      });

      const promoTier: PaidSubscriptionTier =
        promo.tier === 'sprint' || promo.tier === 'standard' ? promo.tier : 'pro';
      const promoPeriod: BillingPeriod =
        promo.period === 'days' || promo.period === 'week' || promo.period === 'year'
          ? promo.period
          : 'month';

      // Stack only on the same tier so a cheap sprint promo never extends an active pro subscription.
      const { startsAt, expiresAt } = await computeStackedDatesForTier(
        tx,
        user.id,
        promoTier,
        promo.durationDays,
        now
      );

      const promoNote = promo.note
        ? `Промокод ${promo.code}: ${promo.note}`
        : `Промокод ${promo.code}`;
      const cfg = getCountryConfig(user.countryCode);

      await tx.insert(subscriptions).values({
        userId: user.id,
        plan: promoTier,
        period: promoPeriod,
        durationDays: promo.durationDays,
        status: 'active',
        startsAt,
        expiresAt,
        source: 'promo',
        externalPaymentId: null,
        countryCode: cfg.countryCode,
        currencyCode: cfg.currencyCode,
        amountLocal: 0,
        amountUsd: 0,
        grantedByEmail: promo.createdByEmail,
        note: promoNote,
        createdAt: now,
      });

      const updatedUser = await syncUserSubscriptionSnapshot(tx, user.id, now);

      await tx.insert(subscriptionsLog).values({
        userId: updatedUser.id,
        tier: promoTier,
        period: promoPeriod,
        durationDays: promo.durationDays,
        countryCode: cfg.countryCode,
        currencyCode: cfg.currencyCode,
        amountLocal: 0,
        amountUsd: 0,
        source: 'promo',
        grantedByEmail: promo.createdByEmail,
        note: promoNote,
        expiresAt,
        createdAt: now,
      });

      const nextAccess = await getUserAccessState(updatedUser, tx);
      const periodLabel = getPeriodDisplayLabel(promoPeriod, promo.durationDays);
      return {
        ok: true as const,
        access: nextAccess,
        promo: {
          code: promo.code,
          tier: promoTier,
          period: promoPeriod,
          durationDays: promo.durationDays,
        },
        message: nextAccess.isFreeAdminAccess
          ? `Промокод ${promo.code} проверен и засчитан (${getTierDisplayLabel(promoTier)} · ${periodLabel}). Для вашего аккаунта админа/менеджера VIP уже открыт бесплатно.`
          : `Промокод ${promo.code} активирован! Вам открыт тариф «${getTierDisplayLabel(promoTier)}» (${periodLabel}). Все VIP-функции уже доступны.`,
      };
    });

    return result;
  } catch (err) {
    if (err instanceof PromoRedemptionError) {
      return { ok: false, status: err.status, error: err.message };
    }
    const errObj = err as { code?: string; cause?: { code?: string } };
    const pgCode = errObj?.code ?? errObj?.cause?.code;
    if (pgCode === '23505') {
      return {
        ok: false,
        status: 409,
        error: 'Вы уже активировали этот промокод ранее.',
      };
    }
    throw err;
  }
}

export async function recordFunnelEvent(
  params: {
    eventName: FunnelEventName;
    userId?: number | null;
    sessionId?: string | null;
    source?: string | null;
    metadata?: Record<string, unknown>;
  },
  executor: DbExecutor = db
): Promise<void> {
  try {
    await executor.insert(funnelEvents).values({
      eventName: params.eventName,
      userId: typeof params.userId === 'number' && params.userId > 0 ? params.userId : null,
      sessionId: params.sessionId ? params.sessionId.trim().slice(0, 128) : null,
      source: params.source ? params.source.trim().slice(0, 80) : null,
      metadataJson: params.metadata ?? {},
    });
  } catch (err) {
    console.warn(
      '[funnel] failed to record event:',
      params.eventName,
      err instanceof Error ? err.message : String(err)
    );
  }
}

export async function getUserLatestExamDate(userId: number): Promise<string | null> {
  try {
    const diagRows = await db
      .select({ examDate: userDiagnostics.examDate })
      .from(userDiagnostics)
      .where(eq(userDiagnostics.userId, userId))
      .limit(1);
    const diagDate = diagRows[0]?.examDate;
    if (diagDate && /^\d{4}-\d{2}-\d{2}$/.test(diagDate.trim())) {
      return diagDate.trim();
    }

    const planRows = await db
      .select({ planConfig: studyPlans.planConfig })
      .from(studyPlans)
      .where(eq(studyPlans.userId, userId))
      .limit(1);
    const rawPlanDate = (planRows[0]?.planConfig as { examDate?: unknown } | undefined)?.examDate;
    if (typeof rawPlanDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawPlanDate.trim())) {
      return rawPlanDate.trim();
    }
  } catch (err) {
    console.warn('[users] getUserLatestExamDate fallback:', err instanceof Error ? err.message : String(err));
  }
  return null;
}

export function redactTrialCheckResultForUser(
  stored: TrialCheckResult,
  isVip: boolean
): TrialCheckResult {
  if (isVip) {
    return {
      ...stored,
      isVipUnlocked: true,
    };
  }
  return {
    mode: stored.mode,
    promptText: stored.promptText,
    text: stored.text,
    wordCount: stored.wordCount,
    overallBand: stored.overallBand,
    bandLow: stored.bandLow,
    bandHigh: stored.bandHigh,
    summaryTeaser: stored.summaryTeaser,
    topTwoErrors: (stored.topTwoErrors ?? []).slice(0, 2),
    totalErrorsFound: stored.totalErrorsFound,
    totalCriteriaCount: stored.totalCriteriaCount,
    isVipUnlocked: false,
    modelUsed: stored.modelUsed,
    promptVersion: stored.promptVersion,
    createdAt: stored.createdAt,
    lockedPreview: stored.lockedPreview,
  };
}

const FUNNEL_STAGE_DEFINITIONS: Array<{ eventName: FunnelEventName; labelRu: string }> = [
  { eventName: 'landing_view', labelRu: 'Просмотр лендинга' },
  { eventName: 'signup', labelRu: 'Регистрация (Google / Auth)' },
  { eventName: 'trial_check_done', labelRu: 'Пробная AI-проверка' },
  { eventName: 'paywall_view', labelRu: 'Открытие тарифов (Paywall)' },
  { eventName: 'checkout_start', labelRu: 'Начало оформления оплаты' },
  { eventName: 'payment_success', labelRu: 'Успешная оплата' },
];

export async function getAdminFunnelAnalytics(daysParam = 30): Promise<AdminFunnelAnalyticsResponse> {
  const days = Math.max(1, Math.min(365, Math.round(daysParam || 30)));
  const sinceDate = new Date(Date.now() - days * 86_400_000);

  const [aggRows, dailyRows, recentRows] = await Promise.all([
    db
      .select({
        eventName: funnelEvents.eventName,
        totalCount: sql<number>`count(*)::int`,
        uniqueActors: sql<number>`count(distinct coalesce(${funnelEvents.userId}::text, ${funnelEvents.sessionId}, 'ev-' || ${funnelEvents.id}::text))::int`,
      })
      .from(funnelEvents)
      .where(gte(funnelEvents.createdAt, sinceDate))
      .groupBy(funnelEvents.eventName),
    db
      .select({
        day: sql<string>`to_char(date_trunc('day', ${funnelEvents.createdAt} AT TIME ZONE 'UTC'), 'YYYY-MM-DD')`,
        eventName: funnelEvents.eventName,
        totalCount: sql<number>`count(*)::int`,
      })
      .from(funnelEvents)
      .where(gte(funnelEvents.createdAt, sinceDate))
      .groupBy(
        sql`to_char(date_trunc('day', ${funnelEvents.createdAt} AT TIME ZONE 'UTC'), 'YYYY-MM-DD')`,
        funnelEvents.eventName
      )
      .orderBy(sql`to_char(date_trunc('day', ${funnelEvents.createdAt} AT TIME ZONE 'UTC'), 'YYYY-MM-DD')`),
    db
      .select({
        id: funnelEvents.id,
        eventName: funnelEvents.eventName,
        userId: funnelEvents.userId,
        userEmail: users.email,
        source: funnelEvents.source,
        createdAt: funnelEvents.createdAt,
      })
      .from(funnelEvents)
      .leftJoin(users, eq(funnelEvents.userId, users.id))
      .where(gte(funnelEvents.createdAt, sinceDate))
      .orderBy(desc(funnelEvents.createdAt))
      .limit(30),
  ]);

  const countByEvent = new Map<string, { count: number; uniqueActors: number }>();
  for (const row of aggRows) {
    countByEvent.set(row.eventName, {
      count: Number(row.totalCount ?? 0),
      uniqueActors: Number(row.uniqueActors ?? 0),
    });
  }

  const landingCount = countByEvent.get('landing_view')?.count ?? 0;
  let prevCount = 0;

  const stages: AdminFunnelStageRow[] = FUNNEL_STAGE_DEFINITIONS.map((def, idx) => {
    const stat = countByEvent.get(def.eventName) ?? { count: 0, uniqueActors: 0 };
    const conversionFromPrevPercent =
      idx === 0
        ? stat.count > 0
          ? 100
          : 0
        : prevCount > 0
        ? Number(((stat.count / prevCount) * 100).toFixed(1))
        : 0;
    const conversionFromLandingPercent =
      landingCount > 0 ? Number(((stat.count / landingCount) * 100).toFixed(1)) : 0;
    const dropOffPercent =
      idx === 0 || prevCount <= 0
        ? 0
        : Number(Math.max(0, 100 - (stat.count / prevCount) * 100).toFixed(1));
    prevCount = stat.count;

    return {
      eventName: def.eventName,
      labelRu: def.labelRu,
      count: stat.count,
      uniqueActors: stat.uniqueActors,
      conversionFromPrevPercent,
      conversionFromLandingPercent,
      dropOffPercent,
    };
  });

  const dailyMap = new Map<
    string,
    {
      date: string;
      landing_view: number;
      signup: number;
      trial_check_done: number;
      paywall_view: number;
      checkout_start: number;
      payment_success: number;
    }
  >();

  for (const row of dailyRows) {
    const entry = dailyMap.get(row.day) ?? {
      date: row.day,
      landing_view: 0,
      signup: 0,
      trial_check_done: 0,
      paywall_view: 0,
      checkout_start: 0,
      payment_success: 0,
    };
    if (row.eventName in entry) {
      entry[row.eventName as FunnelEventName] = Number(row.totalCount ?? 0);
    }
    dailyMap.set(row.day, entry);
  }

  const signups = countByEvent.get('signup')?.count ?? 0;
  const trialChecksDone = countByEvent.get('trial_check_done')?.count ?? 0;
  const paywallViews = countByEvent.get('paywall_view')?.count ?? 0;
  const checkoutStarts = countByEvent.get('checkout_start')?.count ?? 0;
  const paymentSuccesses = countByEvent.get('payment_success')?.count ?? 0;

  return {
    days,
    sinceIso: sinceDate.toISOString(),
    totals: {
      landingViews: landingCount,
      signups,
      trialChecksDone,
      paywallViews,
      checkoutStarts,
      paymentSuccesses,
      overallConversionPercent:
        landingCount > 0 ? Number(((paymentSuccesses / landingCount) * 100).toFixed(2)) : 0,
      trialToPaymentPercent:
        trialChecksDone > 0
          ? Number(((paymentSuccesses / trialChecksDone) * 100).toFixed(2))
          : 0,
    },
    stages,
    dailySeries: Array.from(dailyMap.values()),
    recentEvents: recentRows.map((r) => ({
      id: r.id,
      eventName: r.eventName as FunnelEventName,
      userId: r.userId ?? null,
      userEmail: r.userEmail ?? null,
      source: r.source ?? null,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

