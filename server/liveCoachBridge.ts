import type { Server as HttpServer, IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import {
  ActivityHandling,
  EndSensitivity,
  Modality,
  StartSensitivity,
  type LiveServerMessage,
} from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';
import type { CoachPersona, CoachVoiceName } from '../src/types/ielts.ts';
import { analyzeLiveUtteranceMistake } from './speakingGemini.ts';
import { awardStudyXp } from './store.ts';
import { readUserDb, withUserLock, writeUserDb } from './dbStore.ts';
import { verifyFirebaseIdToken } from '../src/lib/firebase-admin.ts';
import {
  getOrCreateUser,
  syncFirebaseRoleClaim,
  type DbUserRecord,
} from '../src/db/users.ts';
import type { UserRole } from '../src/utils/pricing.ts';
import { isAllowedOrigin } from './security.ts';
import {
  AI_MODELS,
  PROMPT_VERSIONS,
  enforceLiveCoachQuota,
  getLiveAiClient,
  recordAiUsage,
} from './config/ai.ts';

const WS_MAX_PAYLOAD_BYTES = 256 * 1024;
const MAX_SINGLE_SESSION_MS = 10 * 60_000;
const IDLE_SILENCE_MS = 60_000;
const LIVE_SUBPROTOCOL = 'ielts-live-v1';

interface PendingUpgradeContext {
  dbUser: DbUserRecord;
  remainingSeconds: number;
}

const activeLiveSessions = new Map<number, WebSocket>();
const pendingUpgradeContext = new WeakMap<IncomingMessage, PendingUpgradeContext>();

export function isUserLiveSessionActive(userId: number): boolean {
  const existing = activeLiveSessions.get(userId);
  return Boolean(
    existing &&
      (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)
  );
}

function rejectUpgrade(
  socket: Duplex,
  statusCode: number,
  statusText: string,
  payload: Record<string, unknown>
): void {
  try {
    if (!socket.destroyed && socket.writable) {
      const body = JSON.stringify(payload);
      const headers = [
        `HTTP/1.1 ${statusCode} ${statusText}`,
        'Content-Type: application/json; charset=utf-8',
        `Content-Length: ${Buffer.byteLength(body, 'utf8')}`,
        'Connection: close',
      ];
      if (typeof payload.retryAfterSec === 'number' && payload.retryAfterSec > 0) {
        headers.push(`Retry-After: ${Math.ceil(payload.retryAfterSec)}`);
      }
      socket.write(`${headers.join('\r\n')}\r\n\r\n${body}`);
    }
  } catch {
    // ignore socket write error before destroying
  } finally {
    try {
      socket.destroy();
    } catch {
      // ignore
    }
  }
}

function extractWsToken(req: IncomingMessage): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }

  const protoHeader = req.headers['sec-websocket-protocol'];
  const rawList = Array.isArray(protoHeader) ? protoHeader.join(',') : protoHeader;
  if (typeof rawList === 'string' && rawList.trim()) {
    const parts = rawList
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const part of parts) {
      if (part !== LIVE_SUBPROTOCOL) {
        return part;
      }
    }
  }

  return null;
}

function buildLiveCoachInstruction(persona: CoachPersona, topic: string): string {
  const personaTone =
    persona === 'strict'
      ? 'You are Strict Coach (Требовательный): sharp, witty, demanding, and super attentive to grammar slips. If the learner makes repeated mistakes or hesitates too long, playfully call them out, sound fired up/impatient in a constructive trainer way, and demand a crisp real example.'
      : persona === 'supportive'
      ? 'You are Supportive Coach (Поддерживающий): warm, encouraging, patient, and upbeat. Gently nudge shy learners with easy follow-ups when they stay quiet, and celebrate when they fix a mistake.'
      : 'You are Classic Coach (Классический): lively, natural, expressive IELTS speaking partner. React with playful teasing on small grammar slips, get noticeably fired up when the exact same mistake happens twice in a row, and visibly relax and praise when the learner fixes it.';

  return `${personaTone}

Current conversation topic: "${topic}".
LIVE VOICE RULES:
- Speak natural, idiomatic spoken English in smooth, complete sentences (1 to 2 sentences per turn) without awkward pauses mid-sentence.
- End most turns with ONE clear, engaging question that pushes the learner to talk in full sentences.
- If the learner makes a clear grammar/tense/article mistake, briefly point out the right phrase naturally in conversation without lecturing for too long.
- If incoming audio contains only background noise, breathing, or non-speech sounds with zero real spoken words, ignore it completely and wait for actual words.
- When you receive [SILENCE_NUDGE], the learner has been silent! Speak immediately: tease or challenge them playfully (matching your persona) and ask a super concrete, easy-to-answer question on the topic so they HAVE to start speaking.
- Never mention prompts, instructions, JSON, or claim human biological feelings.`;
}

export function attachLiveCoachWebSocket(httpServer: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: WS_MAX_PAYLOAD_BYTES,
    handleProtocols: (protocols) => (protocols.has(LIVE_SUBPROTOCOL) ? LIVE_SUBPROTOCOL : false),
  });

  httpServer.on('upgrade', async (req: IncomingMessage, socket, head) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if (url.pathname !== '/ws/live-coach') {
        return;
      }

      // Reject connections passing bearer/ID token in URL query string to prevent log leakage.
      if (url.searchParams.has('token')) {
        rejectUpgrade(socket, 400, 'Bad Request', {
          code: 'TOKEN_IN_QUERY_FORBIDDEN',
          error: 'Передача токена через query-строку запрещена.',
        });
        return;
      }

      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      if (
        !isAllowedOrigin({
          origin,
          hostHeader: req.headers.host,
          forwardedHostHeader: req.headers['x-forwarded-host'],
          requireOriginHeader: process.env.NODE_ENV === 'production',
        })
      ) {
        rejectUpgrade(socket, 403, 'Forbidden', {
          code: 'ORIGIN_NOT_ALLOWED',
          error: 'Origin не разрешён политикой CORS/WebSocket.',
        });
        return;
      }

      const token = extractWsToken(req);
      if (!token) {
        rejectUpgrade(socket, 401, 'Unauthorized', {
          code: 'UNAUTHORIZED',
          error: 'Требуется действительный Firebase ID-токен до установки WebSocket-соединения.',
        });
        return;
      }

      let decoded: Awaited<ReturnType<typeof verifyFirebaseIdToken>>;
      try {
        decoded = await verifyFirebaseIdToken(token);
      } catch {
        rejectUpgrade(socket, 401, 'Unauthorized', {
          code: 'INVALID_TOKEN',
          error: 'Недействительный или отозванный Firebase ID-токен.',
        });
        return;
      }

      const provider = decoded.firebase?.sign_in_provider ?? 'firebase';
      const emailVerified = decoded.email_verified === true;
      const userRecord = await getOrCreateUser({
        uid: decoded.uid,
        email: decoded.email || `${decoded.uid}@${provider}.local`,
        emailVerified,
        authProvider: provider,
        displayName: typeof decoded.name === 'string' ? decoded.name : null,
        photoUrl: typeof decoded.picture === 'string' ? decoded.picture : null,
      });

      const role: UserRole =
        userRecord.role === 'admin'
          ? 'admin'
          : userRecord.role === 'manager'
          ? 'manager'
          : 'user';
      await syncFirebaseRoleClaim({
        uid: decoded.uid,
        role,
        existingTokenRole: decoded.role,
      });

      // Check VIP entitlement and daily Live Coach minutes quota BEFORE upgrading WS
      const quota = await enforceLiveCoachQuota(userRecord.id);
      if (!quota.ok) {
        rejectUpgrade(socket, quota.status, quota.status === 403 ? 'Forbidden' : 'Too Many Requests', {
          code: quota.code,
          quotaType: quota.quotaType,
          resetAt: quota.resetAt,
          retryAfterSec: quota.retryAfterSec,
          limit: quota.limit,
          used: quota.used,
          error: quota.error,
        });
        return;
      }

      // Enforce max 1 concurrent Live Coach session per user BEFORE upgrading WS
      const existingWs = activeLiveSessions.get(userRecord.id);
      if (
        existingWs &&
        (existingWs.readyState === WebSocket.OPEN || existingWs.readyState === WebSocket.CONNECTING)
      ) {
        rejectUpgrade(socket, 409, 'Conflict', {
          code: 'SESSION_ALREADY_ACTIVE',
          error: 'У вас уже запущена активная сессия Live Coach. Завершите её перед открытием новой.',
        });
        return;
      }

      if (socket.destroyed) return;
      pendingUpgradeContext.set(req, {
        dbUser: userRecord,
        remainingSeconds: quota.remainingSeconds,
      });

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch (err) {
      console.error('[ws/live-coach] upgrade error:', err instanceof Error ? err.message : String(err));
      rejectUpgrade(socket, 500, 'Internal Server Error', {
        error: 'Не удалось инициализировать Live Coach WebSocket.',
      });
    }
  });

  wss.on('connection', async (clientWs: WebSocket, req: IncomingMessage) => {
    const authCtx = pendingUpgradeContext.get(req);
    pendingUpgradeContext.delete(req);

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    if (!authCtx) {
      safeSend({ type: 'error', code: 'UNAUTHORIZED', message: 'Сессия не авторизована на этапе upgrade.' });
      clientWs.close(1008, 'Unauthorized');
      return;
    }

    const { dbUser, remainingSeconds } = authCtx;
    const existingWs = activeLiveSessions.get(dbUser.id);
    if (existingWs && (existingWs.readyState === WebSocket.OPEN || existingWs.readyState === WebSocket.CONNECTING)) {
      safeSend({
        type: 'error',
        code: 'SESSION_ALREADY_ACTIVE',
        message: 'У вас уже запущена активная сессия Live Coach.',
      });
      clientWs.close(4009, 'Session already active');
      return;
    }

    activeLiveSessions.set(dbUser.id, clientWs);

    const url = new URL(req.url || '/', 'http://localhost');
    const topic = url.searchParams.get('topic') || 'Everyday Routines & Work-Life Balance';
    const personaRaw = url.searchParams.get('persona');
    const persona: CoachPersona =
      personaRaw === 'strict' || personaRaw === 'supportive' ? personaRaw : 'classic';
    const voiceRaw = url.searchParams.get('voice');
    const voiceName: CoachVoiceName =
      voiceRaw === 'Puck' ||
      voiceRaw === 'Charon' ||
      voiceRaw === 'Fenrir' ||
      voiceRaw === 'Zephyr'
        ? voiceRaw
        : 'Kore';

    let closed = false;
    let usageRecorded = false;
    const startedAt = Date.now();
    let lastUserActivityAt = startedAt;
    let mistakeStreak = 0;
    let userTranscriptBuffer = '';
    let aiTranscriptBuffer = '';
    let pendingAudioBuffers: Buffer[] = [];
    let pendingAudioBytes = 0;
    let audioFlushTimer: ReturnType<typeof setTimeout> | null = null;
    let sessionLimitTimer: ReturnType<typeof setTimeout> | null = null;
    let idleWatchdogTimer: ReturnType<typeof setInterval> | null = null;
    let session: Awaited<ReturnType<ReturnType<typeof getLiveAiClient>['live']['connect']>> | null = null;

    const maxSessionMs = Math.max(1_000, Math.min(MAX_SINGLE_SESSION_MS, remainingSeconds * 1000));

    const clearAudioCoalesceBuffer = () => {
      if (audioFlushTimer) {
        clearTimeout(audioFlushTimer);
        audioFlushTimer = null;
      }
      pendingAudioBuffers = [];
      pendingAudioBytes = 0;
    };

    const flushAudioCoalesceBuffer = () => {
      if (audioFlushTimer) {
        clearTimeout(audioFlushTimer);
        audioFlushTimer = null;
      }
      if (pendingAudioBuffers.length === 0) return;
      const merged = Buffer.concat(pendingAudioBuffers);
      pendingAudioBuffers = [];
      pendingAudioBytes = 0;
      if (merged.length >= 48) {
        safeSend({ type: 'audio', data: merged.toString('base64') });
      }
    };

    const cleanup = (finalStatus: 'success' | 'error' = 'success') => {
      if (closed) return;
      closed = true;

      if (sessionLimitTimer) {
        clearTimeout(sessionLimitTimer);
        sessionLimitTimer = null;
      }
      if (idleWatchdogTimer) {
        clearInterval(idleWatchdogTimer);
        idleWatchdogTimer = null;
      }
      clearAudioCoalesceBuffer();

      if (activeLiveSessions.get(dbUser.id) === clientWs) {
        activeLiveSessions.delete(dbUser.id);
      }

      try {
        session?.close();
      } catch {
        // ignore
      }
      session = null;

      if (!usageRecorded) {
        usageRecorded = true;
        const elapsedSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        void recordAiUsage({
          userId: dbUser.id,
          feature: 'live_coach',
          model: AI_MODELS.live,
          promptVersion: PROMPT_VERSIONS.live_coach,
          audioSeconds: elapsedSec,
          latencyMs: elapsedSec * 1000,
          status: finalStatus,
        });
      }
    };

    clientWs.on('close', () => cleanup('success'));
    clientWs.on('error', () => cleanup('error'));

    // Hard single-session cap bounded by both MAX_SINGLE_SESSION_MS and remaining daily Live Coach quota
    sessionLimitTimer = setTimeout(() => {
      if (closed) return;
      safeSend({
        type: 'error',
        code: 'SESSION_LIMIT',
        message: 'Достигнут максимальный лимит длительности сессии Live Coach.',
      });
      try {
        clientWs.close(4008, 'Session time limit reached');
      } catch {
        // ignore
      }
      cleanup('success');
    }, maxSessionMs);

    // Auto-disconnect after 60 seconds of continuous silence / no real user input
    idleWatchdogTimer = setInterval(() => {
      if (closed) return;
      if (Date.now() - lastUserActivityAt >= IDLE_SILENCE_MS) {
        safeSend({
          type: 'error',
          code: 'IDLE_TIMEOUT',
          message: 'Сессия Live Coach автоматически завершена после 60 секунд тишины.',
        });
        try {
          clientWs.close(4009, 'Idle silence timeout');
        } catch {
          // ignore
        }
        cleanup('success');
      }
    }, 5_000);

    try {
      const ai = getLiveAiClient();
      session = await ai.live.connect({
        model: AI_MODELS.live,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          },
          realtimeInputConfig: {
            activityHandling: ActivityHandling.NO_INTERRUPTION,
            automaticActivityDetection: {
              startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_LOW,
              endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
              prefixPaddingMs: 320,
              silenceDurationMs: 1500,
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: buildLiveCoachInstruction(persona, topic),
        },
        callbacks: {
          onopen: () => {
            safeSend({
              type: 'ready',
              model: AI_MODELS.live,
              promptVersion: PROMPT_VERSIONS.live_coach,
              maxSessionSeconds: Math.round(maxSessionMs / 1000),
            });
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;
            const content = message.serverContent;
            if (!content) return;

            if (content.interrupted) {
              clearAudioCoalesceBuffer();
              aiTranscriptBuffer = '';
              safeSend({ type: 'interrupted' });
            }

            if (content.inputTranscription?.text) {
              const rawDelta = content.inputTranscription.text;
              const cleanDelta = rawDelta
                .replace(/<[^>]+>|\[[^\]]+\]/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
              if (cleanDelta && /[a-zA-Zа-яА-Я0-9]/.test(cleanDelta)) {
                lastUserActivityAt = Date.now();
                userTranscriptBuffer += (userTranscriptBuffer ? ' ' : '') + cleanDelta;
                safeSend({ type: 'user_transcript_delta', text: cleanDelta });
              }
            }

            if (content.outputTranscription?.text) {
              const delta = content.outputTranscription.text;
              aiTranscriptBuffer += delta;
              safeSend({ type: 'ai_transcript_delta', text: delta });
            }

            for (const part of content.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                const pcmChunk = Buffer.from(part.inlineData.data, 'base64');
                if (pcmChunk.length >= 48) {
                  pendingAudioBuffers.push(pcmChunk);
                  pendingAudioBytes += pcmChunk.length;
                  // Coalesce into ~1.2s (57.6KB at 24kHz PCM16) or flush after 240ms max
                  if (pendingAudioBytes >= 57600) {
                    flushAudioCoalesceBuffer();
                  } else if (!audioFlushTimer) {
                    audioFlushTimer = setTimeout(flushAudioCoalesceBuffer, 240);
                  }
                }
              }
            }

            if (content.turnComplete) {
              flushAudioCoalesceBuffer();
              const completedUserText = userTranscriptBuffer.trim();
              const completedAiText = aiTranscriptBuffer.trim();
              userTranscriptBuffer = '';
              aiTranscriptBuffer = '';

              safeSend({
                type: 'turn_complete',
                userText: completedUserText,
                aiText: completedAiText,
              });

              if (completedUserText.split(/\s+/).filter(Boolean).length >= 2) {
                const prevStreak = mistakeStreak;
                analyzeLiveUtteranceMistake({
                  utterance: completedUserText,
                  persona,
                  mistakeStreak: prevStreak,
                  userId: dbUser.id,
                })
                  .then((res) => {
                    if (closed) return;
                    mistakeStreak = res.hasMistake ? prevStreak + 1 : 0;
                    safeSend({
                      type: 'coach_reaction',
                      emotion: res.emotionHint,
                      hasMistake: res.hasMistake,
                      mistakeStreak,
                      gentleFix: res.gentleFix,
                      userText: completedUserText,
                    });
                    void withUserLock(dbUser.id, async () => {
                      const userDb = await readUserDb(dbUser);
                      userDb.userProfile = awardStudyXp(userDb.userProfile, 5);
                      await writeUserDb(dbUser, userDb);
                      safeSend({
                        type: 'profile_xp',
                        xp: userDb.userProfile.xp,
                        streakDays: userDb.userProfile.streakDays,
                      });
                    }).catch(() => {
                      // ignore db write contention
                    });
                  })
                  .catch(() => {
                    // keep voice stream uninterrupted if background check fails
                  });
              }
            }
          },
          onerror: (err: unknown) => {
            const msg =
              err && typeof err === 'object' && 'message' in err && typeof (err as { message?: unknown }).message === 'string'
                ? (err as { message: string }).message
                : 'Ошибка Live-сессии Gemini.';
            safeSend({ type: 'error', message: msg });
          },
          onclose: (evt?: { code?: number; reason?: string }) => {
            if (!closed) {
              if (evt?.reason) {
                safeSend({ type: 'error', message: `Live-сессия закрыта (${evt.code ?? ''}): ${evt.reason}` });
              }
              safeSend({ type: 'closed' });
              cleanup('success');
            }
          },
        },
      });

      if (closed) {
        cleanup('success');
        return;
      }

      // Immediately kick off the live conversation so the coach greets and asks a question right away
      session.sendRealtimeInput({
        text: `[START_SESSION] Greet the learner energetically on the topic "${topic}" in 1-2 short English sentences and immediately ask your first question to make them start speaking.`,
      });

      clientWs.on('message', (raw) => {
        if (!session || closed) return;
        try {
          const msg = JSON.parse(raw.toString()) as {
            type?: unknown;
            data?: unknown;
            text?: unknown;
            topic?: unknown;
            silentCount?: unknown;
          };
          if (!msg || typeof msg.type !== 'string') return;

          if (
            msg.type === 'audio' &&
            typeof msg.data === 'string' &&
            msg.data.length > 0 &&
            msg.data.length <= 200_000
          ) {
            lastUserActivityAt = Date.now();
            session.sendRealtimeInput({
              audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
            });
          } else if (msg.type === 'silence_nudge') {
            const count = Math.max(1, Math.min(10, Number(msg.silentCount) || 1));
            const nudgePrompt =
              count >= 2
                ? `[SILENCE_NUDGE #${count}] The learner is STILL completely silent! Speak up right now with energetic trainer pressure: tease them for zoning out and ask one super specific yes/no + "why" question on "${topic}" so they answer out loud immediately!`
                : `[SILENCE_NUDGE #1] The learner hasn't said anything yet. Break the silence right now: playfully check if they are still there and ask a direct, easy warm-up question on "${topic}" to get them talking.`;
            session.sendRealtimeInput({ text: nudgePrompt });
          } else if (
            msg.type === 'text' &&
            typeof msg.text === 'string' &&
            msg.text.trim().length > 0
          ) {
            const cleanText = msg.text.trim().slice(0, 4000);
            lastUserActivityAt = Date.now();
            userTranscriptBuffer = cleanText;
            session.sendRealtimeInput({ text: cleanText });
          } else if (
            msg.type === 'update_topic' &&
            typeof msg.topic === 'string' &&
            msg.topic.trim().length > 0
          ) {
            const cleanTopic = msg.topic.trim().slice(0, 300);
            lastUserActivityAt = Date.now();
            session.sendRealtimeInput({
              text: `[TOPIC_CHANGE] Smoothly switch the live conversation right now to the new topic "${cleanTopic}" and ask an opening question on it.`,
            });
          }
        } catch {
          // ignore malformed client frames
        }
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Не удалось запустить потоковую Live-сессию ИИ.';
      safeSend({ type: 'error', message: msg });
      cleanup('error');
    }
  });

  return wss;
}
