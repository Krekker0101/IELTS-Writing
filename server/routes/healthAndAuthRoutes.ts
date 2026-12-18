import express from 'express';
import type { AuthRequest } from '../../src/middleware/auth.ts';
import { getUserAccessState } from '../../src/db/users.ts';
import { readUserDb } from '../dbStore.ts';
import { checkGeminiApiHealth } from '../gemini.ts';
import { buildHealthzPayload, getMonitoringMetricsSnapshot } from '../monitoring.ts';
import { emptyBodySchema, validateBody } from '../schemas.ts';
import {
  SEED_MOCK_TESTS,
  SEED_SPEAKING_MOCK_TESTS,
  SEED_SPEAKING_TOPICS,
  SEED_TASKS,
} from '../seedData.ts';

export function createHealthAndAuthRouter(): express.Router {
  const router = express.Router();

  // Public Platform Overview (safe static catalog counts only — no user data)
  router.get('/public/overview', (_req, res) => {
    res.json({
      writingTasksCount: SEED_TASKS.length,
      writingMocksCount: SEED_MOCK_TESTS.length,
      speakingTopicsCount: SEED_SPEAKING_TOPICS.length,
      speakingMocksCount: SEED_SPEAKING_MOCK_TESTS.length,
      toeflWordsCount: 1800,
      modules: [
        'Diagnostic & Personal Study Plan',
        'Academic & General Writing Studio',
        'Dual-Engine IELTS Examiner',
        'Speaking Lab & Live AI Coach',
        'Error Journal & Flashcards',
        'Academic Vocabulary · 1,800 Words (AWL & IELTS Topics)',
      ],
    });
  });

  // Readiness & Liveness Health Check (verifies PostgreSQL connectivity, never leaks secrets)
  router.get('/healthz', async (_req, res) => {
    const healthz = await buildHealthzPayload();
    res.status(healthz.httpStatus).json(healthz.body);
  });

  // Admin System Monitoring & Alerts Telemetry
  router.get('/admin/system-health', async (_req, res) => {
    const [healthz, metrics] = await Promise.all([
      buildHealthzPayload(),
      Promise.resolve(getMonitoringMetricsSnapshot()),
    ]);
    res.json({
      readiness: healthz.body,
      metrics,
    });
  });

  // Public AI Health
  router.get('/ai/health', async (req, res) => {
    const forceProbe = req.query.force === '1' || req.query.force === 'true';
    const health = await checkGeminiApiHealth(forceProbe);
    res.json(health);
  });

  // Verified session inspection & sync
  router.get('/auth/me', async (req: AuthRequest, res) => {
    const dbUser = req.dbUser!;
    const access = req.accessState ?? (await getUserAccessState(dbUser));
    res.json({
      userId: dbUser.id,
      email: dbUser.email,
      emailVerified: dbUser.emailVerified,
      role: access.role,
      access,
    });
  });

  router.post('/auth/sync', validateBody(emptyBodySchema), async (req: AuthRequest, res) => {
    const dbUser = req.dbUser!;
    const access = req.accessState ?? (await getUserAccessState(dbUser));
    res.json({
      ok: true,
      userId: dbUser.id,
      email: dbUser.email,
      emailVerified: dbUser.emailVerified,
      access,
    });
  });

  // Bootstrap authenticated user's isolated state + role/subscription access summary
  router.get('/bootstrap', async (req: AuthRequest, res) => {
    try {
      const db = await readUserDb(req.dbUser!);
      const access = req.accessState ?? (await getUserAccessState(req.dbUser!));
      res.json({ ...db, access });
    } catch (err) {
      console.error('[bootstrap] failed:', err);
      res.status(500).json({ error: 'Ошибка загрузки профиля.' });
    }
  });

  return router;
}
