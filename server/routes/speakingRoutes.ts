import express from 'express';
import { requireAdmin, requireVip, type AuthRequest } from '../../src/middleware/auth.ts';
import type {
  CoachPersona,
  CoachVoiceName,
  FocusEventRecord,
  SpeakingMockTest,
  SpeakingMode,
  SpeakingPartNumber,
  SpeakingSessionRecord,
  SpeakingTopic,
  SpeakingTurnRecord,
  UserProfile,
} from '../../src/types/ielts.ts';
import { enforceDailyAiRequestQuota, enforceLiveCoachQuota } from '../config/ai.ts';
import { AUDIO_STORAGE_CONFIG } from '../config/storage.ts';
import {
  autoRecalculateStudyPlanInDb,
  readUserDb,
  withUserLock,
  writeUserDb,
} from '../dbStore.ts';
import { isUserLiveSessionActive } from '../liveCoachBridge.ts';
import {
  deleteAllSpeakingAudioForUser,
  getAudioPathForUserTurn,
  loadGlobalIeltsCatalog,
  loadNormalizedSpeakingSessions,
  saveGlobalCatalogKey,
  syncNormalizedSpeakingSession,
  updateSpeakingSessionImprovedAnswer,
} from '../normalizedStore.ts';
import {
  checkAiRateLimit,
  formatGeminiError,
  getRateLimitKey,
  initSseResponse,
  sendQuotaError,
} from '../routeHelpers.ts';
import {
  createSpeakingMockTestBodySchema,
  createSpeakingTopicBodySchema,
  speakingCoachTurnStreamBodySchema,
  speakingConversationBodySchema,
  speakingEvaluateBodySchema,
  speakingImproveBodySchema,
  speakingTurnBodySchema,
  suggestSpeakingQuestionsBodySchema,
  ttsBodySchema,
  validateBody,
} from '../schemas.ts';
import {
  evaluateSpeakingSessionWithAI,
  generateCoachOpeningWithAI,
  generateExaminerSpeech,
  generateImprovedSpeakingAnswerWithAI,
  processSpeakingTurnWithAI,
  runCoachConversationTurnWithAI,
  streamExaminerSpeechPcm,
  suggestSpeakingQuestionsWithAI,
} from '../speakingGemini.ts';
import { readSpeakingAudioObject } from '../storage/audioStorage.ts';
import { awardStudyXp } from '../store.ts';

export function createSpeakingRouter(): express.Router {
  const router = express.Router();

  router.post(
    '/speaking/topics',
    validateBody(createSpeakingTopicBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const body = req.body as Partial<SpeakingTopic>;
      if (body.isCustom === false && !req.accessState?.isAdmin) {
        res
          .status(403)
          .json({ error: 'Добавлять официальные Speaking-темы может только администратор.' });
        return;
      }
      if (!body.title || !body.title.trim()) {
        res.status(400).json({ error: 'Укажите название Speaking-темы.' });
        return;
      }
      const part: SpeakingPartNumber = body.part === 2 ? 2 : body.part === 3 ? 3 : 1;
      const newTopic: SpeakingTopic = {
        id: `spk-topic-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: body.title.trim(),
        description: (body.description || '').trim(),
        part,
        difficulty: body.difficulty || 'Band 7.0',
        tags: Array.isArray(body.tags)
          ? body.tags.map((t) => t.trim()).filter(Boolean)
          : [`Part ${part}`],
        isCustom: body.isCustom !== false,
        sourceLabel:
          body.isCustom === false ? body.sourceLabel || 'Авторское задание платформы' : 'Моя тема',
        questions: Array.isArray(body.questions)
          ? body.questions
              .map((q, idx) => ({
                id: q.id || `spk-q-${Date.now()}-${idx}`,
                text: String(q.text || '').trim(),
                source: q.source || 'user',
              }))
              .filter((q) => q.text.length > 0)
          : [],
        cueCard: body.cueCard,
        linkedPart3TopicId: body.linkedPart3TopicId || undefined,
        notes: body.notes || undefined,
        createdAt: new Date().toISOString(),
      };
      if (newTopic.isCustom) {
        await withUserLock(user.id, async () => {
          const db = await readUserDb(user);
          db.speakingTopics.unshift(newTopic);
          await writeUserDb(user, db);
        });
      } else {
        const catalog = await loadGlobalIeltsCatalog();
        await saveGlobalCatalogKey('ielts_speaking_topics', [newTopic, ...catalog.speakingTopics]);
      }
      res.status(201).json(newTopic);
    }
  );

  router.delete('/speaking/topics/:id', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const { id } = req.params;
    const catalog = await loadGlobalIeltsCatalog();
    const isOfficial = catalog.speakingTopics.some((t) => t.id === id);
    if (isOfficial) {
      if (!req.accessState?.isAdmin) {
        res
          .status(403)
          .json({ error: 'Удалять официальные Speaking-темы может только администратор.' });
        return;
      }
      await Promise.all([
        saveGlobalCatalogKey(
          'ielts_speaking_topics',
          catalog.speakingTopics.filter((t) => t.id !== id)
        ),
        saveGlobalCatalogKey(
          'ielts_speaking_mock_tests',
          catalog.speakingMockTests.filter(
            (m) => m.part1TopicId !== id && m.part2TopicId !== id && m.part3TopicId !== id
          )
        ),
      ]);
      res.json({ ok: true });
      return;
    }

    const status = await withUserLock(user.id, async () => {
      const db = await readUserDb(user);
      const target = db.speakingTopics.find((t) => t.id === id && t.isCustom);
      if (!target) return 404 as const;
      db.speakingTopics = db.speakingTopics.filter((t) => t.id !== id);
      await writeUserDb(user, db);
      return 200 as const;
    });
    if (status === 404) {
      res.status(404).json({ error: 'Тема не найдена.' });
      return;
    }
    res.json({ ok: true });
  });

  router.post(
    '/speaking/mock-tests',
    requireAdmin,
    validateBody(createSpeakingMockTestBodySchema),
    async (req: AuthRequest, res) => {
      const body = req.body as Partial<SpeakingMockTest>;
      if (!body.title || !body.part1TopicId || !body.part2TopicId || !body.part3TopicId) {
        res.status(400).json({ error: 'Выберите название и темы для всех 3 частей Speaking.' });
        return;
      }
      const mock: SpeakingMockTest = {
        id: `spk-mock-${Date.now()}`,
        title: body.title.trim(),
        description: (body.description || 'Полный устный мок-тест IELTS Speaking (Parts 1–3).').trim(),
        difficulty: body.difficulty || 'Band 7.0',
        part1TopicId: body.part1TopicId,
        part2TopicId: body.part2TopicId,
        part3TopicId: body.part3TopicId,
        totalMinutes: 14,
        createdAt: new Date().toISOString(),
      };
      const catalog = await loadGlobalIeltsCatalog();
      await saveGlobalCatalogKey('ielts_speaking_mock_tests', [
        mock,
        ...catalog.speakingMockTests,
      ]);
      res.status(201).json(mock);
    }
  );

  router.delete('/speaking/mock-tests/:id', requireAdmin, async (req: AuthRequest, res) => {
    const { id } = req.params;
    const catalog = await loadGlobalIeltsCatalog();
    await saveGlobalCatalogKey(
      'ielts_speaking_mock_tests',
      catalog.speakingMockTests.filter((m) => m.id !== id)
    );
    res.json({ ok: true });
  });

  router.post(
    '/speaking/suggest-questions',
    validateBody(suggestSpeakingQuestionsBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      if (!checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
        return;
      }
      const { title, part, description, existingQuestions } = req.body as {
        title?: string;
        part?: SpeakingPartNumber;
        description?: string;
        existingQuestions?: string[];
      };
      if (!title || !title.trim()) {
        res.status(400).json({ error: 'Укажите название темы для генерации вопросов.' });
        return;
      }
      const qQuota = await enforceDailyAiRequestQuota(user.id);
      if (!qQuota.ok) {
        sendQuotaError(res, qQuota);
        return;
      }
      try {
        const result = await suggestSpeakingQuestionsWithAI({
          title: title.trim(),
          part: part === 2 ? 2 : part === 3 ? 3 : 1,
          description,
          existingQuestions: Array.isArray(existingQuestions) ? existingQuestions : [],
          userId: user.id,
        });
        res.json(result);
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.post('/speaking/tts', validateBody(ttsBodySchema), async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    if (!checkAiRateLimit(getRateLimitKey(req))) {
      res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
      return;
    }
    const { text, voiceName, mode, persona } = req.body as {
      text?: string;
      voiceName?: CoachVoiceName;
      mode?: SpeakingMode;
      persona?: CoachPersona;
    };
    if (!text || !text.trim()) {
      res.status(400).json({ error: 'Текст для озвучки обязателен.' });
      return;
    }
    const ttsQuota = await enforceDailyAiRequestQuota(user.id);
    if (!ttsQuota.ok) {
      sendQuotaError(res, ttsQuota);
      return;
    }
    try {
      const result = await generateExaminerSpeech({
        text: text.trim().slice(0, 1200),
        voiceName,
        mode,
        persona,
        userId: user.id,
      });
      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  router.post(
    '/speaking/tts-stream',
    validateBody(ttsBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      if (!checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
        return;
      }
      const { text, voiceName, mode, persona } = req.body as {
        text?: string;
        voiceName?: CoachVoiceName;
        mode?: SpeakingMode;
        persona?: CoachPersona;
      };
      if (!text || !text.trim()) {
        res.status(400).json({ error: 'Текст для озвучки обязателен.' });
        return;
      }
      const ttsQuota = await enforceDailyAiRequestQuota(user.id);
      if (!ttsQuota.ok) {
        sendQuotaError(res, ttsQuota);
        return;
      }

      initSseResponse(res);
      const abortCtrl = new AbortController();
      let clientClosed = false;
      req.on('close', () => {
        clientClosed = true;
        abortCtrl.abort();
      });

      const sendEvent = (event: string, data: unknown) => {
        if (clientClosed || res.writableEnded) return;
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      const cleanText = text.trim().slice(0, 1200);
      let streamedChunks = 0;

      try {
        const stats = await streamExaminerSpeechPcm({
          text: cleanText,
          voiceName,
          mode,
          persona,
          signal: abortCtrl.signal,
          userId: user.id,
          onPcmChunk: (base64Pcm) => {
            streamedChunks += 1;
            sendEvent('audio_chunk', { data: base64Pcm, format: 'pcm24k' });
          },
        });
        if (stats.chunksSent === 0 && !clientClosed) {
          const wav = await generateExaminerSpeech({
            text: cleanText,
            voiceName,
            mode,
            persona,
            userId: user.id,
          });
          sendEvent('audio_chunk', {
            data: wav.audioBase64,
            mimeType: wav.mimeType,
            format: 'wav',
          });
          streamedChunks += 1;
        }
        sendEvent('done', { ok: true, chunks: streamedChunks });
        if (!res.writableEnded) res.end();
      } catch (err) {
        if (streamedChunks === 0 && !clientClosed) {
          try {
            const wav = await generateExaminerSpeech({
              text: cleanText,
              voiceName,
              mode,
              persona,
              userId: user.id,
            });
            sendEvent('audio_chunk', {
              data: wav.audioBase64,
              mimeType: wav.mimeType,
              format: 'wav',
            });
            sendEvent('done', { ok: true, chunks: 1 });
            if (!res.writableEnded) res.end();
            return;
          } catch (fallbackErr) {
            const formatted = formatGeminiError(fallbackErr);
            sendEvent('error', { error: formatted.message });
            if (!res.writableEnded) res.end();
            return;
          }
        }
        const formatted = formatGeminiError(err);
        sendEvent('error', { error: formatted.message });
        if (!res.writableEnded) res.end();
      }
    }
  );

  router.post(
    '/speaking/turn',
    validateBody(speakingTurnBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      if (!checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
        return;
      }
      const body = req.body as {
        topicTitle: string;
        part: SpeakingPartNumber;
        questionText: string;
        mode: SpeakingMode;
        persona: CoachPersona;
        durationSec: number;
        history: Array<{ question: string; transcript: string }>;
        audioBase64?: string;
        mimeType?: string;
        typedFallbackText?: string;
      };

      if (!body.audioBase64 && (!body.typedFallbackText || !body.typedFallbackText.trim())) {
        res
          .status(400)
          .json({ error: 'Запишите голосовой ответ или введите текстовый ответ (в режиме доступности).' });
        return;
      }

      const turnQuota = await enforceDailyAiRequestQuota(user.id);
      if (!turnQuota.ok) {
        sendQuotaError(res, turnQuota);
        return;
      }

      const db = await readUserDb(user);
      try {
        const result = await processSpeakingTurnWithAI({
          topicTitle: body.topicTitle || 'IELTS Speaking',
          part: body.part === 2 ? 2 : body.part === 3 ? 3 : 1,
          questionText: body.questionText || '',
          mode: body.mode || 'practice',
          persona: body.persona || db.userProfile.coachPersona,
          durationSec: Number(body.durationSec) || 10,
          history: Array.isArray(body.history) ? body.history : [],
          audioBase64: body.audioBase64,
          mimeType: body.mimeType,
          typedFallbackText: body.typedFallbackText,
          feedbackLanguage: db.settings.feedbackLanguage,
          userId: user.id,
        });
        res.json(result);
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.post(
    '/speaking/turn-stream',
    validateBody(speakingTurnBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      if (!checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
        return;
      }
      const body = req.body as {
        topicTitle: string;
        part: SpeakingPartNumber;
        questionText: string;
        mode: SpeakingMode;
        persona: CoachPersona;
        voiceName?: CoachVoiceName;
        durationSec: number;
        history: Array<{ question: string; transcript: string }>;
        audioBase64?: string;
        mimeType?: string;
        typedFallbackText?: string;
        nextQuestionText?: string;
        skipNextTts?: boolean;
      };

      if (!body.audioBase64 && (!body.typedFallbackText || !body.typedFallbackText.trim())) {
        res
          .status(400)
          .json({ error: 'Запишите голосовой ответ или введите текстовый ответ (в режиме доступности).' });
        return;
      }

      const turnQuota = await enforceDailyAiRequestQuota(user.id);
      if (!turnQuota.ok) {
        sendQuotaError(res, turnQuota);
        return;
      }

      initSseResponse(res);
      const abortCtrl = new AbortController();
      let clientClosed = false;
      req.on('close', () => {
        clientClosed = true;
        abortCtrl.abort();
      });

      const sendEvent = (event: string, data: unknown) => {
        if (clientClosed || res.writableEnded) return;
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      const db = await readUserDb(user);
      const mode: SpeakingMode = body.mode || 'practice';
      const persona: CoachPersona = body.persona || db.userProfile.coachPersona;
      const voiceName: CoachVoiceName = body.voiceName || db.userProfile.coachVoice || 'Kore';

      try {
        const result = await processSpeakingTurnWithAI({
          topicTitle: body.topicTitle || 'IELTS Speaking',
          part: body.part === 2 ? 2 : body.part === 3 ? 3 : 1,
          questionText: body.questionText || '',
          mode,
          persona,
          durationSec: Number(body.durationSec) || 10,
          history: Array.isArray(body.history) ? body.history : [],
          audioBase64: body.audioBase64,
          mimeType: body.mimeType,
          typedFallbackText: body.typedFallbackText,
          feedbackLanguage: db.settings.feedbackLanguage,
          preferFast: true,
          userId: user.id,
        });

        if (clientClosed) return;
        sendEvent('turn_result', result);

        const ttsTargetText =
          result.clarityOk === false
            ? result.repeatPrompt || 'I did not catch that clearly, could you please repeat?'
            : !body.skipNextTts && body.nextQuestionText
            ? body.nextQuestionText.trim()
            : '';

        if (ttsTargetText) {
          let streamedChunks = 0;
          sendEvent('tts_start', {
            text: ttsTargetText,
            isRepeatPrompt: result.clarityOk === false,
          });
          try {
            const stats = await streamExaminerSpeechPcm({
              text: ttsTargetText.slice(0, 1200),
              voiceName,
              mode,
              persona,
              signal: abortCtrl.signal,
              userId: user.id,
              onPcmChunk: (base64Pcm) => {
                streamedChunks += 1;
                sendEvent('audio_chunk', { data: base64Pcm, format: 'pcm24k' });
              },
            });
            if (stats.chunksSent === 0 && !clientClosed) {
              const wav = await generateExaminerSpeech({
                text: ttsTargetText.slice(0, 1200),
                voiceName,
                mode,
                persona,
                userId: user.id,
              });
              sendEvent('audio_chunk', {
                data: wav.audioBase64,
                mimeType: wav.mimeType,
                format: 'wav',
              });
            }
          } catch {
            if (streamedChunks === 0 && !clientClosed) {
              try {
                const wav = await generateExaminerSpeech({
                  text: ttsTargetText.slice(0, 1200),
                  voiceName,
                  mode,
                  persona,
                  userId: user.id,
                });
                sendEvent('audio_chunk', {
                  data: wav.audioBase64,
                  mimeType: wav.mimeType,
                  format: 'wav',
                });
              } catch {
                sendEvent('audio_unavailable', {});
              }
            }
          }
        }

        sendEvent('done', { ok: true });
        if (!res.writableEnded) res.end();
      } catch (err) {
        const formatted = formatGeminiError(err);
        sendEvent('error', { error: formatted.message });
        if (!res.writableEnded) res.end();
      }
    }
  );

  router.post(
    '/speaking/evaluate',
    validateBody(speakingEvaluateBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      if (!checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
        return;
      }
      const body = req.body as {
        topicId?: string;
        mockTestId?: string;
        title: string;
        part?: SpeakingPartNumber;
        isFullMock: boolean;
        mode: SpeakingMode;
        persona?: CoachPersona;
        durationSec: number;
        turns: SpeakingTurnRecord[];
        focusEvents?: FocusEventRecord[];
      };

      if (!Array.isArray(body.turns) || body.turns.length === 0) {
        res.status(400).json({ error: 'Нет записанных ответов для оценки.' });
        return;
      }

      const evalQuota = await enforceDailyAiRequestQuota(user.id);
      if (!evalQuota.ok) {
        sendQuotaError(res, evalQuota);
        return;
      }

      const db = await readUserDb(user);
      try {
        const evaluation = await evaluateSpeakingSessionWithAI({
          title: body.title || 'IELTS Speaking Session',
          mode: body.mode || 'practice',
          persona: body.persona || db.userProfile.coachPersona,
          isFullMock: Boolean(body.isFullMock),
          part: body.part,
          turns: body.turns,
          settings: db.settings,
          userId: user.id,
        });

        const saved = await withUserLock(user.id, async () => {
          const latestDb = await readUserDb(user);
          const focusEvents = Array.isArray(body.focusEvents) ? body.focusEvents : [];
          const rawSessionRecord: SpeakingSessionRecord = {
            id: `spk-ses-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            topicId: body.topicId,
            mockTestId: body.mockTestId,
            title: body.title || 'IELTS Speaking Session',
            part: body.part,
            isFullMock: Boolean(body.isFullMock),
            mode: body.mode || 'practice',
            createdAt: new Date().toISOString(),
            durationSec: Math.max(1, Math.round(body.durationSec || 0)),
            turns: body.turns,
            evaluation,
            focusEvents,
            sessionIntegrity: focusEvents.length > 0 ? 'interrupted' : 'standard',
          };
          const persistedSession = await syncNormalizedSpeakingSession(user.id, rawSessionRecord, {
            storeAudio: latestDb.userProfile.storeAudioRecordings,
            retentionDays:
              latestDb.userProfile.audioRetentionDays || AUDIO_STORAGE_CONFIG.retentionDays,
          });
          latestDb.speakingSessions.unshift(persistedSession);
          latestDb.userProfile = awardStudyXp(
            latestDb.userProfile,
            body.isFullMock ? 45 : 25
          );
          const recalc = await autoRecalculateStudyPlanInDb({
            user,
            appDb: latestDb,
            triggerSource: 'auto_speaking',
          });
          return {
            session: persistedSession,
            userProfile: recalc.userProfile,
            studyPlan: recalc.plan,
          };
        });

        res.status(201).json(saved);
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.post(
    '/speaking/sessions/:id/improve',
    validateBody(speakingImproveBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      if (!checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
        return;
      }
      const sessionId = String(req.params.id || '').trim();
      const body = (req.body ?? {}) as { forceRefresh?: boolean };
      const appDb = await readUserDb(user);
      const session = appDb.speakingSessions.find((s) => s.id === sessionId);
      if (!session) {
        res.status(404).json({ error: 'Speaking-сессия не найдена.' });
        return;
      }

      if (session.evaluation.improvedAnswer && !body.forceRefresh) {
        res.json({ evaluation: session.evaluation });
        return;
      }

      const quota = await enforceDailyAiRequestQuota(user.id);
      if (!quota.ok) {
        sendQuotaError(res, quota);
        return;
      }

      try {
        const improved = await generateImprovedSpeakingAnswerWithAI({
          title: session.title,
          turns: session.turns,
          feedbackLanguage: appDb.settings.feedbackLanguage,
          userId: user.id,
        });
        const updatedEval =
          (await updateSpeakingSessionImprovedAnswer({
            userId: user.id,
            sessionExternalId: session.id,
            improvedAnswer: improved.improvedAnswer,
            improvedAnswerNotes: improved.improvedAnswerNotes,
            improvedTurns: improved.improvedTurns,
          })) ?? {
            ...session.evaluation,
            improvedAnswer: improved.improvedAnswer,
            improvedAnswerNotes: improved.improvedAnswerNotes,
            improvedTurns: improved.improvedTurns,
          };
        res.json({ evaluation: updatedEval });
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.post(
    '/speaking/conversation',
    requireVip,
    validateBody(speakingConversationBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      if (!checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
        return;
      }
      const body = req.body as {
        topicTitle: string;
        persona: CoachPersona;
        mistakeStreak?: number;
        history: Array<{ role: 'coach' | 'user'; text: string }>;
        audioBase64?: string;
        mimeType?: string;
        typedText?: string;
      };
      if (!body.audioBase64 && (!body.typedText || !body.typedText.trim())) {
        res.status(400).json({ error: 'Скажите фразу или отправьте текст.' });
        return;
      }
      const convQuota = await enforceDailyAiRequestQuota(user.id);
      if (!convQuota.ok) {
        sendQuotaError(res, convQuota);
        return;
      }
      try {
        const result = await runCoachConversationTurnWithAI({
          topicTitle: body.topicTitle || 'Everyday English & IELTS Topics',
          persona: body.persona || 'classic',
          mistakeStreak: typeof body.mistakeStreak === 'number' ? body.mistakeStreak : 0,
          history: Array.isArray(body.history) ? body.history : [],
          audioBase64: body.audioBase64,
          mimeType: body.mimeType,
          typedText: body.typedText,
          userId: user.id,
        });
        const userProfile = await withUserLock(user.id, async () => {
          const db = await readUserDb(user);
          db.userProfile = awardStudyXp(db.userProfile, 5);
          await writeUserDb(user, db);
          return db.userProfile;
        });
        res.json({ ...result, userProfile });
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.get('/speaking/live-coach/preflight', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const quota = await enforceLiveCoachQuota(user.id);
    if (!quota.ok) {
      sendQuotaError(res, quota);
      return;
    }
    if (isUserLiveSessionActive(user.id)) {
      res.status(409).json({
        code: 'SESSION_ALREADY_ACTIVE',
        error: 'У вас уже запущена активная сессия Live Coach. Завершите её перед открытием новой.',
      });
      return;
    }
    res.json({
      ok: true,
      remainingSeconds: quota.remainingSeconds,
      limitMinutes: quota.entitlements.limits.dailyLiveCoachMinutes,
      resetAt: quota.stats.resetAt,
    });
  });

  router.post(
    '/speaking/coach/turn-stream',
    requireVip,
    validateBody(speakingCoachTurnStreamBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      if (!checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
        return;
      }

      const body = req.body as {
        action?: 'start' | 'reply' | 'topic_change';
        topicTitle?: string;
        persona?: CoachPersona;
        voiceName?: CoachVoiceName;
        mistakeStreak?: number;
        history?: Array<{ role: 'coach' | 'user'; text: string }>;
        audioBase64?: string;
        mimeType?: string;
        typedText?: string;
      };

      const action =
        body.action === 'start' || body.action === 'topic_change' ? body.action : 'reply';
      if (action === 'reply' && !body.audioBase64 && (!body.typedText || !body.typedText.trim())) {
        res.status(400).json({ error: 'Запишите голосовой ответ или введите сообщение.' });
        return;
      }

      const coachQuota = await enforceDailyAiRequestQuota(user.id);
      if (!coachQuota.ok) {
        sendQuotaError(res, coachQuota);
        return;
      }

      initSseResponse(res);
      const abortCtrl = new AbortController();
      let clientClosed = false;
      req.on('close', () => {
        clientClosed = true;
        abortCtrl.abort();
      });

      const sendEvent = (event: string, data: unknown) => {
        if (clientClosed || res.writableEnded) return;
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      const topicTitle = body.topicTitle?.trim() || 'Everyday Routines & Work-Life Balance';
      const persona: CoachPersona =
        body.persona === 'strict' || body.persona === 'supportive' ? body.persona : 'classic';
      const voiceName: CoachVoiceName =
        body.voiceName === 'Puck' ||
        body.voiceName === 'Charon' ||
        body.voiceName === 'Fenrir' ||
        body.voiceName === 'Zephyr'
          ? body.voiceName
          : 'Kore';

      try {
        sendEvent('status', { phase: 'thinking' });

        let userTranscript = '';
        let coachReply = '';
        let hasMistake = false;
        let emotionHint: 'encouraging' | 'teasing' | 'angry_fire' | 'calming_down' = 'encouraging';
        let gentleFix: { original: string; better: string; reasonRu: string } | undefined;
        let modelUsed: string | undefined;
        let promptVersion: string | undefined;
        let nextStreak = Math.max(0, Number(body.mistakeStreak) || 0);
        let updatedProfile: UserProfile | undefined;

        if (action === 'start' || action === 'topic_change') {
          const opening = await generateCoachOpeningWithAI({
            topicTitle,
            persona,
            isTopicChange: action === 'topic_change',
            userId: user.id,
          });
          coachReply = opening.coachReply;
          modelUsed = opening.model_used;
          promptVersion = opening.prompt_version;
          nextStreak = 0;
        } else {
          const turnRes = await runCoachConversationTurnWithAI({
            topicTitle,
            persona,
            mistakeStreak: nextStreak,
            history: Array.isArray(body.history) ? body.history : [],
            audioBase64: body.audioBase64,
            mimeType: body.mimeType,
            typedText: body.typedText,
            userId: user.id,
          });
          userTranscript = turnRes.userTranscript;
          coachReply = turnRes.coachReply;
          hasMistake = turnRes.hasMistake;
          emotionHint = turnRes.emotionHint;
          gentleFix = turnRes.gentleFix;
          modelUsed = turnRes.model_used;
          promptVersion = turnRes.prompt_version;

          if (userTranscript.trim().length > 0) {
            nextStreak = hasMistake ? nextStreak + 1 : 0;
            updatedProfile = await withUserLock(user.id, async () => {
              const db = await readUserDb(user);
              db.userProfile = awardStudyXp(db.userProfile, 5);
              await writeUserDb(user, db);
              return db.userProfile;
            }).catch(() => undefined);
          }
        }

        if (clientClosed) return;

        sendEvent('reply', {
          userTranscript,
          coachReply,
          hasMistake,
          emotionHint,
          mistakeStreak: nextStreak,
          gentleFix,
          userProfile: updatedProfile,
          model_used: modelUsed,
          prompt_version: promptVersion,
        });

        let streamedChunks = 0;
        try {
          const streamStats = await streamExaminerSpeechPcm({
            text: coachReply.slice(0, 1000),
            voiceName,
            mode: 'coaching',
            persona,
            signal: abortCtrl.signal,
            userId: user.id,
            onPcmChunk: (base64Pcm) => {
              streamedChunks += 1;
              sendEvent('audio_chunk', { data: base64Pcm, format: 'pcm24k' });
            },
          });
          if (streamStats.chunksSent === 0 && !clientClosed) {
            const wav = await generateExaminerSpeech({
              text: coachReply.slice(0, 1000),
              voiceName,
              mode: 'coaching',
              persona,
              userId: user.id,
            });
            sendEvent('audio_chunk', {
              data: wav.audioBase64,
              mimeType: wav.mimeType,
              format: 'wav',
            });
            streamedChunks += 1;
          }
        } catch {
          if (streamedChunks === 0 && !clientClosed) {
            try {
              const wav = await generateExaminerSpeech({
                text: coachReply.slice(0, 1000),
                voiceName,
                mode: 'coaching',
                persona,
                userId: user.id,
              });
              sendEvent('audio_chunk', {
                data: wav.audioBase64,
                mimeType: wav.mimeType,
                format: 'wav',
              });
            } catch {
              sendEvent('audio_unavailable', {});
            }
          }
        }

        sendEvent('done', { ok: true });
        if (!res.writableEnded) res.end();
      } catch (err) {
        const formatted = formatGeminiError(err);
        sendEvent('error', { error: formatted.message });
        if (!res.writableEnded) res.end();
      }
    }
  );

  router.get('/speaking/audio/:sessionId/:turnId', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const { sessionId, turnId } = req.params;
    const storagePath = await getAudioPathForUserTurn({
      userId: user.id,
      sessionExternalId: sessionId,
      turnId,
    });
    if (!storagePath) {
      res.status(404).json({ error: 'Аудиозапись не найдена или истёк срок хранения.' });
      return;
    }
    const obj = await readSpeakingAudioObject(storagePath);
    if (!obj) {
      res.status(404).json({ error: 'Файл аудиозаписи отсутствует в хранилище.' });
      return;
    }
    res.setHeader('Content-Type', obj.contentType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Content-Length', String(obj.buffer.length));
    res.send(obj.buffer);
  });

  router.delete('/speaking/audio', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const speakingSessions = await withUserLock(user.id, async () => {
      await deleteAllSpeakingAudioForUser(user.id);
      return loadNormalizedSpeakingSessions(user.id);
    });
    res.json({ ok: true, speakingSessions });
  });

  return router;
}
