import cors from 'cors';
import helmet from 'helmet';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import type { Request, Response, NextFunction } from 'express';

export class CorsForbiddenError extends Error {
  status = 403;
  constructor(message = 'Origin not allowed by CORS policy.') {
    super(message);
    this.name = 'CorsForbiddenError';
  }
}

function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'MY_APP_URL') return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch {
    // Allow bare host entries like example.com -> https://example.com
    if (/^[a-z0-9.-]+(:\d+)?$/i.test(trimmed)) {
      return `https://${trimmed}`;
    }
    return null;
  }
}

export function getEnvAllowedOrigins(): {
  explicitEnvListConfigured: boolean;
  origins: Set<string>;
} {
  const rawList = [
    process.env.CORS_ALLOWED_ORIGINS ?? '',
    process.env.ALLOWED_ORIGINS ?? '',
  ]
    .filter(Boolean)
    .join(',');

  const explicitEntries = rawList
    .split(',')
    .map(normalizeOrigin)
    .filter((v): v is string => Boolean(v));

  const origins = new Set<string>(explicitEntries);

  const appUrlOrigin = process.env.APP_URL ? normalizeOrigin(process.env.APP_URL) : null;
  if (appUrlOrigin) {
    origins.add(appUrlOrigin);
  }

  if (process.env.NODE_ENV !== 'production') {
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
    origins.add('http://localhost:5173');
    origins.add('http://127.0.0.1:5173');
  }

  return {
    explicitEnvListConfigured: explicitEntries.length > 0,
    origins,
  };
}

function getHeaderSingle(val: string | string[] | undefined): string | undefined {
  if (Array.isArray(val)) return val[0];
  return val;
}

export function isSameHostOrigin(
  origin: string,
  hostHeader?: string | string[],
  forwardedHostHeader?: string | string[]
): boolean {
  const normalizedOrigin = normalizeOrigin(origin);
  if (!normalizedOrigin) return false;
  let originHost: string;
  try {
    originHost = new URL(normalizedOrigin).host.toLowerCase();
  } catch {
    return false;
  }
  const candidates = [
    getHeaderSingle(forwardedHostHeader),
    getHeaderSingle(hostHeader),
  ]
    .filter((h): h is string => Boolean(h && h.trim()))
    .map((h) => h.split(',')[0].trim().toLowerCase());

  return candidates.includes(originHost);
}

export function isAllowedOrigin(params: {
  origin?: string;
  hostHeader?: string | string[];
  forwardedHostHeader?: string | string[];
  requireOriginHeader?: boolean;
}): boolean {
  const { origin, hostHeader, forwardedHostHeader, requireOriginHeader = false } = params;
  if (!origin) {
    return !requireOriginHeader;
  }
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;

  const { explicitEnvListConfigured, origins } = getEnvAllowedOrigins();
  if (origins.has(normalized)) {
    return true;
  }

  // If no explicit CORS_ALLOWED_ORIGINS list is configured yet, allow exact same-host origin
  // (e.g. Cloud Run / AI Studio preview host) while still blocking third-party origins.
  if (!explicitEnvListConfigured) {
    return isSameHostOrigin(normalized, hostHeader, forwardedHostHeader);
  }

  return false;
}

export function createStrictCorsMiddleware() {
  return cors((req, callback) => {
    const origin = req.headers.origin;
    if (
      isAllowedOrigin({
        origin,
        hostHeader: req.headers.host,
        forwardedHostHeader: req.headers['x-forwarded-host'],
        requireOriginHeader: false,
      })
    ) {
      callback(null, {
        origin: origin || false,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-User-Country'],
        maxAge: 600,
      });
      return;
    }
    callback(new CorsForbiddenError(`Blocked CORS origin: ${origin ?? 'unknown'}`));
  });
}

export function createHelmetMiddleware() {
  const isProd = process.env.NODE_ENV === 'production';
  return helmet({
    // AI Studio renders the app inside a cross-origin preview iframe.
    frameguard: false,
    // Firebase signInWithPopup requires same-origin-allow-popups for Google/Apple/GitHub OAuth windows.
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: isProd
      ? {
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: [
              "'self'",
              "'unsafe-inline'",
              'https://apis.google.com',
              'https://www.gstatic.com',
              'https://appleid.cdn-apple.com',
            ],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
            fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
            imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
            mediaSrc: ["'self'", 'data:', 'blob:'],
            connectSrc: [
              "'self'",
              'ws:',
              'wss:',
              'https://*.googleapis.com',
              'https://*.firebaseio.com',
              'https://identitytoolkit.googleapis.com',
              'https://securetoken.googleapis.com',
              'https://appleid.apple.com',
              'https://github.com',
            ],
            frameSrc: [
              "'self'",
              'https://*.firebaseapp.com',
              'https://accounts.google.com',
              'https://appleid.apple.com',
              'https://github.com',
            ],
            manifestSrc: ["'self'"],
            workerSrc: ["'self'", 'blob:'],
            objectSrc: ["'none'"],
            baseUri: ["'self'"],
          },
        }
      : false,
  });
}

function rateLimitKeyFromReq(req: Request): string {
  const uidHint = (req as { user?: { uid?: string } }).user?.uid;
  if (uidHint) return `uid:${uidHint}`;
  const rawIp = req.ip || req.socket?.remoteAddress || '127.0.0.1';
  return `ip:${ipKeyGenerator(rawIp)}`;
}

export const generalApiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 240,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: (req) => req.path === '/ai/health',
  message: {
    error: 'Слишком много запросов с вашего адреса. Подождите минуту и повторите попытку.',
  },
});

export const authApiLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: rateLimitKeyFromReq,
  message: {
    error: 'Слишком много запросов авторизации. Подождите несколько минут.',
  },
});

export const promoApiLimiter = rateLimit({
  windowMs: 10 * 60_000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: rateLimitKeyFromReq,
  message: {
    error: 'Превышен лимит попыток ввода промокода (5 за 10 минут). Повторите позже.',
  },
});

export const adminApiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 90,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: rateLimitKeyFromReq,
  message: {
    error: 'Слишком много запросов к административным маршрутам. Подождите минуту.',
  },
});

export function apiNotFoundHandler(req: Request, res: Response, _next: NextFunction): void {
  res.status(404).json({ error: `Маршрут ${req.method} ${req.originalUrl} не найден.` });
}
