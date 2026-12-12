import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { verifyFirebaseIdToken } from '../lib/firebase-admin.ts';
import {
  getEntitlements,
  getOrCreateUser,
  getUserAccessState,
  syncFirebaseRoleClaim,
  type DbUserRecord,
} from '../db/users.ts';
import {
  detectCountryFromRequestHeaders,
  normalizeCountryCode,
  type UserRole,
} from '../utils/pricing.ts';
import type { UserAccessState, UserEntitlements } from '../types/ielts.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: DbUserRecord;
  accessState?: UserAccessState;
  entitlements?: UserEntitlements;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Требуется авторизация. Войдите или зарегистрируйтесь, чтобы использовать платформу.',
    });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({
      error: 'Требуется авторизация. Токен доступа отсутствует.',
    });
    return;
  }

  try {
    const decoded = await verifyFirebaseIdToken(token);
    req.user = decoded;

    const provider = decoded.firebase?.sign_in_provider ?? 'firebase';
    const emailVerified = decoded.email_verified === true;

    // Prefer proxy/edge geo headers over client-supplied header hint.
    const headerGeoCountry = detectCountryFromRequestHeaders(req.headers);
    const clientCountryHeader =
      typeof req.headers['x-user-country'] === 'string'
        ? normalizeCountryCode(req.headers['x-user-country'])
        : null;
    const detectedCountryCode = headerGeoCountry ?? clientCountryHeader;

    const dbUser = await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email || `${decoded.uid}@${provider}.local`,
      emailVerified,
      authProvider: provider,
      displayName: typeof decoded.name === 'string' ? decoded.name : null,
      photoUrl: typeof decoded.picture === 'string' ? decoded.picture : null,
      detectedCountryCode,
    });

    const access = await getUserAccessState(dbUser);
    req.dbUser = dbUser;
    req.accessState = access;
    req.entitlements = access.entitlements;

    // Synchronize the DB role into Firebase custom claims when out of sync.
    await syncFirebaseRoleClaim({
      uid: decoded.uid,
      role: access.role,
      existingTokenRole: decoded.role,
    });

    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({
      error: 'Сессия истекла или недействительна. Выполните вход заново.',
    });
  }
};

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !req.accessState) {
      res.status(401).json({
        error: 'Требуется авторизация.',
      });
      return;
    }
    if (!allowedRoles.includes(req.accessState.role)) {
      res.status(403).json({
        error:
          allowedRoles.length === 1 && allowedRoles[0] === 'admin'
            ? 'Доступ разрешён только администратору платформы.'
            : 'Доступ разрешён только сотрудникам (администратор или менеджер).',
      });
      return;
    }
    next();
  };
}

export const requireAdmin = requireRole('admin');

export const requireStaff = requireRole('admin', 'manager');

export const requireVip = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  if (!req.dbUser) {
    res.status(401).json({ error: 'Требуется авторизация.' });
    return;
  }
  const entitlements = await getEntitlements(req.dbUser.id);
  req.entitlements = entitlements;
  if (!entitlements.isVip) {
    res.status(403).json({
      code: 'VIP_REQUIRED',
      error:
        'Эта функция доступна только с активной VIP-подпиской. Оформите удобный тариф (на несколько дней, неделю, месяц или год) на странице VIP-подписки.',
    });
    return;
  }
  next();
};
