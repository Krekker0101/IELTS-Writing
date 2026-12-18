import 'dotenv/config';
import http from 'http';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createPool } from './src/db/index.ts';
import { processPaymentWebhookEvent } from './src/db/users.ts';
import { requireAuth, requireRole, type AuthRequest } from './src/middleware/auth.ts';
import { attachLiveCoachWebSocket } from './server/liveCoachBridge.ts';
import { logger, requestMonitoringMiddleware } from './server/monitoring.ts';
import { purgeExpiredSpeakingAudioObjects } from './server/normalizedStore.ts';
import { startNotificationScheduler } from './server/notifications/scheduler.ts';
import { getPaymentProvider } from './server/payments/PaymentProvider.ts';
import { createBillingAndAdminRouter } from './server/routes/billingAndAdminRoutes.ts';
import { createHealthAndAuthRouter } from './server/routes/healthAndAuthRoutes.ts';
import { createNotificationsAndAccountRouter } from './server/routes/notificationsAndAccountRoutes.ts';
import { createSpeakingRouter } from './server/routes/speakingRoutes.ts';
import { createToeflRouter } from './server/routes/toeflRoutes.ts';
import { createWritingRouter } from './server/routes/writingRoutes.ts';
import {
  adminApiLimiter,
  apiNotFoundHandler,
  authApiLimiter,
  CorsForbiddenError,
  createHelmetMiddleware,
  createStrictCorsMiddleware,
  generalApiLimiter,
  promoApiLimiter,
} from './server/security.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(createHelmetMiddleware());
app.use(createStrictCorsMiddleware());
app.use(requestMonitoringMiddleware);

// Payment provider webhook MUST receive raw unparsed bytes for HMAC verification
// and MUST bypass the Firebase user auth gate.
app.post(
  '/api/billing/webhook',
  express.raw({ type: 'application/json', limit: '256kb' }),
  async (req, res) => {
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}));

    const providerHint =
      typeof req.query.provider === 'string' ? req.query.provider : undefined;
    const provider = getPaymentProvider({
      providerHint,
      headers: req.headers,
    });
    const verification = provider.verifyWebhook(rawBody, req.headers);
    if (!verification.valid) {
      res.status(401).json({
        error: verification.reason || 'Недействительная подпись платёжного webhook.',
      });
      return;
    }

    try {
      const event = provider.parseEvent(rawBody);
      const outcome = await processPaymentWebhookEvent(event);
      res.status(200).json(outcome);
    } catch (err) {
      console.error('[billing/webhook] processing failed:', err);
      res.status(400).json({ error: 'Некорректное содержимое webhook-события.' });
    }
  }
);

const LARGE_PAYLOAD_PATHS = new Set([
  '/api/tasks',
  '/api/ai/classify-topic',
  '/api/speaking/turn',
  '/api/speaking/turn-stream',
  '/api/speaking/evaluate',
  '/api/speaking/conversation',
  '/api/speaking/coach/turn-stream',
  '/api/toefl/admin/import',
]);
const json1mb = express.json({ limit: '1mb' });
const json16mb = express.json({ limit: '16mb' });

app.use((req, res, next) => {
  if (
    LARGE_PAYLOAD_PATHS.has(req.path) ||
    (req.method === 'PUT' && req.path.startsWith('/api/tasks/'))
  ) {
    json16mb(req, res, next);
    return;
  }
  json1mb(req, res, next);
});

// General IP rate limiter before auth DB work
app.use('/api', generalApiLimiter);

// Global API Auth Gate: only health check, public overview, funnel telemetry,
// Telegram bot webhook, and signed email unsubscribe accept pre-auth requests
app.use('/api', (req, res, next) => {
  if (
    req.path === '/healthz' ||
    req.path === '/ai/health' ||
    req.path === '/public/overview' ||
    req.path === '/analytics/funnel' ||
    req.path === '/telegram/webhook' ||
    req.path === '/notifications/email/unsubscribe'
  ) {
    next();
    return;
  }
  void requireAuth(req as AuthRequest, res, next);
});

// Route-group rate limiters & strict role guards
app.use('/api/auth', authApiLimiter);
app.use('/api/billing/redeem-promo', promoApiLimiter);
app.use('/api/promo', promoApiLimiter);
app.use('/api/admin', adminApiLimiter, requireRole('admin'));

// Mount modular API routers
app.use('/api', createHealthAndAuthRouter());
app.use('/api', createBillingAndAdminRouter());
app.use('/api', createWritingRouter());
app.use('/api', createSpeakingRouter());
app.use('/api', createToeflRouter());
app.use('/api', createNotificationsAndAccountRouter());

async function startServer() {
  // Structured JSON 404 for unknown /api/* paths before Vite/SPA HTML fallback
  app.use('/api', apiNotFoundHandler);

  const httpServer = http.createServer(app);
  httpServer.requestTimeout = 180_000;
  httpServer.keepAliveTimeout = 65_000;

  if (process.env.NODE_ENV !== 'production') {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    if (disableHmr) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript; charset=utf-8').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: disableHmr ? false : { server: httpServer },
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Global Express error handler without leaking internal stack traces
  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof CorsForbiddenError) {
      res.status(403).json({ error: 'Доступ с данного источника запрещён политикой CORS.' });
      return;
    }
    const typedErr = err as { type?: string; status?: number };
    if (typedErr?.type === 'entity.too.large' || typedErr?.status === 413) {
      res.status(413).json({ error: 'Слишком большой размер запроса.' });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Некорректный JSON в теле запроса.' });
      return;
    }
    logger.error('unhandled_express_error', {
      method: req.method,
      path: req.originalUrl,
      error: err instanceof Error ? err : new Error(String(err)),
    });
    if (!res.headersSent) {
      res.status(500).json({ error: 'Внутренняя ошибка сервера. Попробуйте позже.' });
    }
  });

  const wss = attachLiveCoachWebSocket(httpServer);

  // Periodic TTL cleanup for expired Speaking audio objects in Cloud Storage / object store
  void purgeExpiredSpeakingAudioObjects()
    .then((count) => {
      if (count > 0) logger.info('audio_ttl_startup_purge', { deletedCount: count });
    })
    .catch((err) =>
      logger.warn('audio_ttl_startup_purge_skipped', {
        error: err instanceof Error ? err.message : String(err),
      })
    );

  const audioTtlTimer = setInterval(() => {
    void purgeExpiredSpeakingAudioObjects().catch(() => {});
  }, 6 * 3600 * 1000);
  audioTtlTimer.unref();

  const stopNotificationScheduler = startNotificationScheduler();

  const shutdown = (signal: string) => {
    logger.info('server_shutdown', { signal });
    clearInterval(audioTtlTimer);
    stopNotificationScheduler();
    wss.close(() => {
      httpServer.close(() => {
        void createPool()
          .end()
          .catch(() => {})
          .finally(() => {
            process.exit(0);
          });
      });
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  httpServer.listen(PORT, '0.0.0.0', () => {
    logger.info('server_started', { port: PORT, env: process.env.NODE_ENV || 'development' });
  });
}

const isTestRuntime =
  process.env.NODE_ENV === 'test' ||
  Boolean(process.env.VITEST);

if (isTestRuntime) {
  app.use('/api', apiNotFoundHandler);
  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof CorsForbiddenError) {
      res.status(403).json({ error: 'Доступ с данного источника запрещён политикой CORS.' });
      return;
    }
    logger.error('unhandled_test_express_error', {
      method: req.method,
      path: req.originalUrl,
      error: err instanceof Error ? err : new Error(String(err)),
    });
    if (!res.headersSent) {
      res.status(500).json({ error: 'Внутренняя ошибка сервера. Попробуйте позже.' });
    }
  });
} else {
  startServer();
}

export { app };
