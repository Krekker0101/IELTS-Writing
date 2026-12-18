import express from 'express';
import { requireAdmin, type AuthRequest } from '../../src/middleware/auth.ts';
import type {
  AcademicWordSetId,
  ToeflAnswerPayload,
  ToeflCompleteSessionPayload,
  ToeflGameId,
  ToeflThemeId,
} from '../../src/types/toefl.ts';
import { enforceDailyAiRequestQuota } from '../config/ai.ts';
import {
  readGlobalToeflVocabDb,
  readUserDb,
  readUserToeflDb,
  withUserLock,
  writeGlobalToeflVocabDb,
  writeUserToeflDb,
} from '../dbStore.ts';
import { updateMistakeMasteryInDb } from '../normalizedStore.ts';
import { checkAiRateLimit, getRateLimitKey, sendQuotaError } from '../routeHelpers.ts';
import {
  toeflAdminImportBodySchema,
  toeflPreferencesBodySchema,
  toeflSentenceEvaluateBodySchema,
  toeflSessionAnswerBodySchema,
  toeflSessionCompleteBodySchema,
  toeflSessionStartBodySchema,
  validateBody,
} from '../schemas.ts';
import { buildWordSetsCatalog } from '../toeflData/index.ts';
import {
  ACHIEVEMENTS_CATALOG,
  ALL_DIMENSIONS,
  applySm2Update,
  buildAnalyticsSummary,
  checkAndUnlockAchievements,
  completeGameSession,
  evaluateSentenceArchitect,
  incrementMissions,
  recordSessionAnswer,
  startGameSession,
  THEMES_CATALOG,
} from '../toeflEngine.ts';
import {
  exportVocabToCsv,
  exportVocabToXlsxBase64,
  validateAndParseImport,
} from '../toeflImport.ts';
import { loadUserMistakeVocabulary } from '../toeflMistakeSync.ts';
import { readToeflRegions } from '../toeflStore.ts';

async function loadMergedUserVocab(userId: number) {
  const baseVocab = await readGlobalToeflVocabDb();
  const { mistakeWords, mergedVocab } = await loadUserMistakeVocabulary(userId, baseVocab);
  return { baseVocab, mistakeWords, mergedVocab };
}

export function createToeflRouter(): express.Router {
  const router = express.Router();

  router.get('/toefl/bootstrap', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const { baseVocab, mistakeWords, mergedVocab } = await loadMergedUserVocab(user.id);
    const regions = readToeflRegions(baseVocab);
    const wordSetsCatalog = buildWordSetsCatalog(mergedVocab);
    const progressDb = await readUserToeflDb(user.id, user.timezone);
    const analytics = buildAnalyticsSummary(mergedVocab, progressDb.player);
    const activeSession =
      Object.values(progressDb.sessions)
        .filter((s) => !s.completed)
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] ?? null;

    res.json({
      totalWords: baseVocab.length,
      userMistakeWordsCount: mistakeWords.length,
      regions,
      wordSetsCatalog,
      player: progressDb.player,
      analytics,
      achievementsCatalog: ACHIEVEMENTS_CATALOG,
      themesCatalog: THEMES_CATALOG,
      activeSession,
    });
  });

  router.get('/toefl/words', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const { mergedVocab: vocab } = await loadMergedUserVocab(user.id);
    const progressDb = await readUserToeflDb(user.id, user.timezone);
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const wordSet =
      typeof req.query.wordSet === 'string' && req.query.wordSet !== 'all'
        ? (req.query.wordSet.trim() as AcademicWordSetId)
        : null;
    const region =
      typeof req.query.region === 'string' && req.query.region !== 'all'
        ? Number(req.query.region)
        : null;
    const stateFilter = typeof req.query.state === 'string' ? req.query.state.trim() : 'all';
    const difficultyFilter =
      typeof req.query.difficulty === 'string' && req.query.difficulty !== 'all'
        ? Number(req.query.difficulty)
        : null;
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 60));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const filtered = vocab.filter((w) => {
      if (wordSet && !w.wordSets?.includes(wordSet) && !(wordSet === 'mistakes' && w.fromUserMistake)) {
        return false;
      }
      if (region && w.regionIndex !== region) return false;
      if (difficultyFilter && w.difficulty !== difficultyFilter) return false;
      const progState = progressDb.player.wordProgress[w.id]?.state ?? 'new';
      if (stateFilter !== 'all' && progState !== stateFilter) return false;
      if (q) {
        const hay = `${w.word} ${w.tajikTranslation} ${w.russianTranslation} ${w.definition} ${w.topic} ${w.mistakeHint ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const slice = filtered.slice(offset, offset + limit).map((w) => ({
      ...w,
      progress: progressDb.player.wordProgress[w.id] ?? null,
    }));

    res.json({ total: filtered.length, offset, limit, items: slice });
  });

  router.post('/toefl/sessions/start', validateBody(toeflSessionStartBodySchema), async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const body = req.body as {
      gameId?: ToeflGameId;
      mode?: string;
      wordSet?: AcademicWordSetId;
      regionIndex?: number;
      levelIndex?: number;
    };
    if (!body?.gameId) {
      res.status(400).json({ error: 'gameId is required' });
      return;
    }

    const { mergedVocab: vocab } = await loadMergedUserVocab(user.id);
    const started = await withUserLock(user.id, async () => {
      const progressDb = await readUserToeflDb(user.id, user.timezone);
      const out = startGameSession({
        db: progressDb,
        vocab,
        gameId: body.gameId!,
        mode: body.mode,
        wordSet: body.wordSet,
        regionIndex: body.regionIndex,
        levelIndex: body.levelIndex,
      });
      await writeUserToeflDb(user.id, progressDb);
      return out;
    });
    res.json(started);
  });

  router.post('/toefl/sessions/answer', validateBody(toeflSessionAnswerBodySchema), async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const payload = req.body as ToeflAnswerPayload;
    if (
      !payload?.wordId ||
      !payload?.dimension ||
      !ALL_DIMENSIONS.includes(payload.dimension) ||
      typeof payload.correct !== 'boolean'
    ) {
      res.status(400).json({ error: 'wordId, valid dimension, and correct are required' });
      return;
    }
    try {
      const { mergedVocab: vocab } = await loadMergedUserVocab(user.id);
      const out = await withUserLock(user.id, async () => {
        const progressDb = await readUserToeflDb(user.id, user.timezone);
        const result = recordSessionAnswer({ db: progressDb, vocab, payload, timezone: user.timezone });
        if (result.fromUserMistake && result.matchedMistakeSubRule) {
          await updateMistakeMasteryInDb({
            userId: user.id,
            subRule: result.matchedMistakeSubRule,
            category: 'Lexical Resource',
            isCorrect: payload.correct,
          });
        }
        await writeUserToeflDb(user.id, progressDb);
        return {
          ...result,
          analytics: buildAnalyticsSummary(vocab, progressDb.player),
        };
      });
      res.json(out);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Word not found' });
    }
  });

  router.post('/toefl/sessions/complete', validateBody(toeflSessionCompleteBodySchema), async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const payload = req.body as ToeflCompleteSessionPayload;
    if (!payload?.sessionId || !payload?.gameId) {
      res.status(400).json({ error: 'sessionId and gameId are required' });
      return;
    }
    const { mergedVocab: vocab } = await loadMergedUserVocab(user.id);
    const out = await withUserLock(user.id, async () => {
      const progressDb = await readUserToeflDb(user.id, user.timezone);
      const result = completeGameSession({ db: progressDb, vocab, payload, timezone: user.timezone });
      await writeUserToeflDb(user.id, progressDb);
      return {
        ...result,
        analytics: buildAnalyticsSummary(vocab, progressDb.player),
      };
    });
    res.json(out);
  });

  router.post('/toefl/sentence-evaluate', validateBody(toeflSentenceEvaluateBodySchema), async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const body = req.body as {
      wordId?: string;
      sentence?: string;
      preferExternalAi?: boolean;
    };
    if (!body?.wordId || typeof body.sentence !== 'string') {
      res.status(400).json({ error: 'wordId and sentence are required' });
      return;
    }
    const { mergedVocab: vocab } = await loadMergedUserVocab(user.id);
    const word = vocab.find((w) => w.id === body.wordId);
    if (!word) {
      res.status(404).json({ error: 'Target word not found' });
      return;
    }

    const allowAi = Boolean(body.preferExternalAi) && checkAiRateLimit(getRateLimitKey(req));
    if (allowAi) {
      const toeflQuota = await enforceDailyAiRequestQuota(user.id);
      if (!toeflQuota.ok) {
        sendQuotaError(res, toeflQuota);
        return;
      }
    }
    const userDbForSettings = await readUserDb(user);
    const evaluation = await evaluateSentenceArchitect({
      word,
      sentence: body.sentence,
      preferExternalAi: allowAi,
      userId: user.id,
      feedbackLanguage: userDbForSettings.settings.feedbackLanguage,
    });

    const out = await withUserLock(user.id, async () => {
      const progressDb = await readUserToeflDb(user.id, user.timezone);
      const sm2 = applySm2Update({
        player: progressDb.player,
        word,
        dimension: 'production',
        correct: evaluation.isValid,
        responseMs: 6000,
        timezone: user.timezone,
      });
      if (evaluation.isValid) {
        progressDb.player.sentencesBuiltCount += 1;
        incrementMissions(progressDb.player, 'sentences_built', 1);
      }
      const newlyUnlocked = checkAndUnlockAchievements(progressDb.player, vocab.length);
      await writeUserToeflDb(user.id, progressDb);
      return {
        evaluation,
        xpAwarded: sm2.xpAwarded,
        coinsAwarded: sm2.coinsAwarded,
        newlyUnlockedAchievements: newlyUnlocked,
        player: progressDb.player,
        analytics: buildAnalyticsSummary(vocab, progressDb.player),
      };
    });

    res.json(out);
  });

  router.post('/toefl/preferences', validateBody(toeflPreferencesBodySchema), async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const body = req.body as {
      soundMuted?: boolean;
      activeTheme?: ToeflThemeId;
      purchaseTheme?: ToeflThemeId;
    };
    try {
      const player = await withUserLock(user.id, async () => {
        const progressDb = await readUserToeflDb(user.id, user.timezone);
        if (typeof body.soundMuted === 'boolean') {
          progressDb.player.soundMuted = body.soundMuted;
        }
        if (body.purchaseTheme) {
          const theme = THEMES_CATALOG.find((t) => t.id === body.purchaseTheme);
          if (!theme) throw new Error('Unknown theme');
          if (!progressDb.player.unlockedThemes.includes(theme.id)) {
            if (progressDb.player.coins < theme.costCoins) {
              throw new Error('Insufficient coins to unlock theme');
            }
            progressDb.player.coins -= theme.costCoins;
            progressDb.player.unlockedThemes.push(theme.id);
          }
          progressDb.player.activeTheme = theme.id;
        }
        if (body.activeTheme && progressDb.player.unlockedThemes.includes(body.activeTheme)) {
          progressDb.player.activeTheme = body.activeTheme;
        }
        await writeUserToeflDb(user.id, progressDb);
        return progressDb.player;
      });
      res.json({ player });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid preference update' });
    }
  });

  router.post('/toefl/admin/import', requireAdmin, validateBody(toeflAdminImportBodySchema), async (req: AuthRequest, res) => {
    const body = req.body as {
      format?: 'json' | 'csv' | 'xlsx';
      content?: string;
      replaceCatalog?: boolean;
    };
    if (!body?.format || typeof body.content !== 'string') {
      res.status(400).json({
        ok: false,
        importedCount: 0,
        errors: [{ row: 0, field: 'request', message: 'format and content are required.' }],
      });
      return;
    }

    const { report, records } = await validateAndParseImport({
      format: body.format,
      content: body.content,
    });
    if (!report.ok || !records) {
      res.status(422).json(report);
      return;
    }

    if (body.replaceCatalog !== false) {
      await writeGlobalToeflVocabDb(records);
    }
    res.json(report);
  });

  router.get('/toefl/admin/export', requireAdmin, async (req: AuthRequest, res) => {
    const format = typeof req.query.format === 'string' ? req.query.format : 'json';
    const vocab = await readGlobalToeflVocabDb();

    if (format === 'csv') {
      const csv = exportVocabToCsv(vocab);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="toefl-1800-vocabulary.csv"');
      res.send(csv);
      return;
    }

    if (format === 'xlsx') {
      const base64 = await exportVocabToXlsxBase64(vocab);
      const buf = Buffer.from(base64, 'base64');
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', 'attachment; filename="toefl-1800-vocabulary.xlsx"');
      res.send(buf);
      return;
    }

    res.setHeader('Content-Disposition', 'attachment; filename="toefl-1800-vocabulary.json"');
    res.json(vocab);
  });

  return router;
}
