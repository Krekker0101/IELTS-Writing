import { useCallback, useEffect, useRef, useState } from 'react';
import type { CoachPersona, CoachVisualState, CoachVoiceName } from '../types/ielts';
import { authorizedFetch } from '../utils/apiFetch';

export type TurnCoachPhase =
  | 'idle'
  | 'coach_thinking'
  | 'coach_speaking'
  | 'waiting_user'
  | 'error';

export interface CoachTranscriptTurn {
  id: string;
  role: 'coach' | 'user';
  text: string;
  gentleFix?: { original: string; better: string; reasonRu: string };
}

interface StartTurnCoachOptions {
  topic: string;
  persona: CoachPersona;
  voiceName: CoachVoiceName;
  speed?: number;
  onProfileXp?: (xp: number, streakDays: number) => void;
}

interface ReplyEventPayload {
  userTranscript?: string;
  coachReply: string;
  hasMistake?: boolean;
  emotionHint?: 'encouraging' | 'teasing' | 'angry_fire' | 'calming_down';
  mistakeStreak?: number;
  gentleFix?: CoachTranscriptTurn['gentleFix'];
  userProfile?: { xp: number; streakDays: number };
  model_used?: string;
  prompt_version?: string;
}

const CAPTION_WINDOW_WORDS = 18;

function formatCaptionWindow(fullText: string): string {
  const words = fullText.trim().split(/\s+/).filter(Boolean);
  if (words.length <= CAPTION_WINDOW_WORDS) return words.join(' ');
  return '… ' + words.slice(-CAPTION_WINDOW_WORDS).join(' ');
}

function pcm24kBase64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(len / 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Не удалось прочитать аудиозапись.'));
    reader.readAsDataURL(blob);
  });
}

function pickRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return undefined;
}

export function useTurnCoachSession() {
  const [phase, setPhase] = useState<TurnCoachPhase>('idle');
  const [isMicActive, setIsMicActive] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [speechLevel, setSpeechLevel] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [coachEmotion, setCoachEmotion] = useState<CoachVisualState>('idle');
  const [mistakeStreak, setMistakeStreak] = useState(0);
  const [liveSubtitle, setLiveSubtitle] = useState('');
  const [isSubtitleVisible, setIsSubtitleVisible] = useState(false);
  const [latestGentleFix, setLatestGentleFix] =
    useState<CoachTranscriptTurn['gentleFix'] | null>(null);
  const [history, setHistory] = useState<CoachTranscriptTurn[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recordingSec, setRecordingSec] = useState(0);
  const [canReplayLast, setCanReplayLast] = useState(false);

  const phaseRef = useRef<TurnCoachPhase>('idle');
  const setPhaseSynced = useCallback((next: TurnCoachPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const sessionOptsRef = useRef<StartTurnCoachOptions>({
    topic: 'Everyday Routines & Work-Life Balance',
    persona: 'classic',
    voiceName: 'Kore',
    speed: 1.0,
  });
  const historyRef = useRef<CoachTranscriptTurn[]>([]);
  const mistakeStreakRef = useRef(0);
  const isMutedRef = useRef(false);
  const sessionTokenRef = useRef(0);
  const abortCtrlRef = useRef<AbortController | null>(null);

  // Persistent Audio Output Pipeline (single 24kHz AudioContext across turns)
  const outCtxRef = useRef<AudioContext | null>(null);
  const outAnalyserRef = useRef<AnalyserNode | null>(null);
  const outFreqBufRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef(0);
  const streamEndedRef = useRef(false);
  const currentReplyTextRef = useRef('');
  const cachedBuffersRef = useRef<AudioBuffer[]>([]);

  // Persistent Mic Input + MediaRecorder Pipeline
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const micFreqBufRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingStartAtRef = useRef<number>(0);

  // Timers & rAF
  const rafRef = useRef<number | null>(null);
  const lastUiMeterAtRef = useRef(0);
  const fallbackTimerRef = useRef<number | null>(null);
  const recordingTickRef = useRef<number | null>(null);

  const clearPlaybackTimersAndSources = useCallback(() => {
    if (fallbackTimerRef.current !== null) {
      window.clearInterval(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    for (const src of activeSourcesRef.current) {
      try {
        src.onended = null;
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current.clear();
    if (outCtxRef.current) {
      nextStartTimeRef.current = outCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    setSpeechLevel(0);
  }, []);

  const stopRecorderOnly = useCallback((): Promise<Blob | null> => {
    if (recordingTickRef.current !== null) {
      window.clearInterval(recordingTickRef.current);
      recordingTickRef.current = null;
    }
    setRecordingSec(0);
    setMicLevel(0);

    const rec = recorderRef.current;
    if (!rec) {
      recordedChunksRef.current = [];
      return Promise.resolve(null);
    }
    recorderRef.current = null;

    if (rec.state === 'inactive') {
      const blob =
        recordedChunksRef.current.length > 0
          ? new Blob(recordedChunksRef.current, { type: rec.mimeType || 'audio/webm' })
          : null;
      recordedChunksRef.current = [];
      return Promise.resolve(blob);
    }

    return new Promise((resolve) => {
      const mimeType = rec.mimeType || 'audio/webm';
      rec.onstop = () => {
        const blob =
          recordedChunksRef.current.length > 0
            ? new Blob(recordedChunksRef.current, { type: mimeType })
            : null;
        recordedChunksRef.current = [];
        resolve(blob);
      };
      rec.onerror = () => {
        recordedChunksRef.current = [];
        resolve(null);
      };
      try {
        rec.stop();
      } catch {
        recordedChunksRef.current = [];
        resolve(null);
      }
    });
  }, []);

  const startUserListeningTurn = useCallback(
    (token: number) => {
      if (sessionTokenRef.current !== token) return;
      clearPlaybackTimersAndSources();
      setPhaseSynced('waiting_user');
      setCoachEmotion((curr) =>
        curr === 'angry_fire' || curr === 'teasing' || curr === 'calming_down'
          ? curr
          : 'listening'
      );

      if (recordingTickRef.current !== null) {
        window.clearInterval(recordingTickRef.current);
      }
      recordingStartAtRef.current = Date.now();
      setRecordingSec(0);
      recordingTickRef.current = window.setInterval(() => {
        if (sessionTokenRef.current !== token || phaseRef.current !== 'waiting_user') return;
        setRecordingSec(Math.floor((Date.now() - recordingStartAtRef.current) / 1000));
      }, 500);

      const stream = micStreamRef.current;
      if (!stream || isMutedRef.current || typeof MediaRecorder === 'undefined') {
        return;
      }

      try {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      } catch {
        // ignore
      }

      try {
        const mimeType = pickRecorderMimeType();
        const rec = new MediaRecorder(stream, {
          ...(mimeType ? { mimeType } : {}),
          audioBitsPerSecond: 24000,
        });
        recordedChunksRef.current = [];
        rec.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            recordedChunksRef.current.push(ev.data);
          }
        };
        rec.start(250);
        recorderRef.current = rec;
      } catch {
        recorderRef.current = null;
      }
    },
    [clearPlaybackTimersAndSources, setPhaseSynced]
  );

  const scheduleAudioBuffer = useCallback(
    (buffer: AudioBuffer, token: number, cacheThisBuffer = true) => {
      const ctx = outCtxRef.current;
      const analyser = outAnalyserRef.current;
      if (!ctx || !analyser || sessionTokenRef.current !== token) return;

      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      if (cacheThisBuffer) {
        cachedBuffersRef.current.push(buffer);
        setCanReplayLast(true);
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const rate = Math.max(0.8, Math.min(1.3, sessionOptsRef.current.speed || 1.0));
      source.playbackRate.value = rate;
      source.connect(analyser);

      const now = ctx.currentTime;
      const startAt =
        nextStartTimeRef.current <= now + 0.015 ? now + 0.04 : nextStartTimeRef.current;
      nextStartTimeRef.current = startAt + buffer.duration / rate;

      activeSourcesRef.current.add(source);
      setPhaseSynced('coach_speaking');

      source.onended = () => {
        activeSourcesRef.current.delete(source);
        if (sessionTokenRef.current !== token) return;
        if (
          activeSourcesRef.current.size === 0 &&
          streamEndedRef.current &&
          phaseRef.current === 'coach_speaking'
        ) {
          startUserListeningTurn(token);
        }
      };

      source.start(startAt);
    },
    [setPhaseSynced, startUserListeningTurn]
  );

  const runTimedSubtitleFallback = useCallback(
    (text: string, token: number) => {
      const words = text.trim().split(/\s+/).filter(Boolean);
      if (words.length === 0) {
        startUserListeningTurn(token);
        return;
      }
      const speed = sessionOptsRef.current.speed || 1.0;
      const totalMs = Math.max(1500, Math.round((words.length / (2.7 * speed)) * 1000));
      const startedAt = performance.now();
      setPhaseSynced('coach_speaking');
      setIsSubtitleVisible(true);

      if (fallbackTimerRef.current !== null) {
        window.clearInterval(fallbackTimerRef.current);
      }
      fallbackTimerRef.current = window.setInterval(() => {
        if (sessionTokenRef.current !== token || phaseRef.current !== 'coach_speaking') {
          if (fallbackTimerRef.current !== null) {
            window.clearInterval(fallbackTimerRef.current);
            fallbackTimerRef.current = null;
          }
          return;
        }
        const elapsed = performance.now() - startedAt;
        const ratio = Math.min(1, elapsed / totalMs);
        const targetCount = Math.max(1, Math.ceil(words.length * ratio));
        setLiveSubtitle(formatCaptionWindow(words.slice(0, targetCount).join(' ')));
        setSpeechLevel(ratio < 1 ? 30 + Math.round(Math.abs(Math.sin(elapsed * 0.016)) * 45) : 0);

        if (ratio >= 1) {
          if (fallbackTimerRef.current !== null) {
            window.clearInterval(fallbackTimerRef.current);
            fallbackTimerRef.current = null;
          }
          startUserListeningTurn(token);
        }
      }, 85);
    },
    [setPhaseSynced, startUserListeningTurn]
  );

  const runTurnRequest = useCallback(
    async (payload: {
      action: 'start' | 'reply' | 'topic_change';
      audioBase64?: string;
      mimeType?: string;
      typedText?: string;
    }) => {
      sessionTokenRef.current += 1;
      const token = sessionTokenRef.current;

      if (abortCtrlRef.current) {
        abortCtrlRef.current.abort();
      }
      const ctrl = new AbortController();
      abortCtrlRef.current = ctrl;

      clearPlaybackTimersAndSources();
      await stopRecorderOnly();

      cachedBuffersRef.current = [];
      setCanReplayLast(false);
      streamEndedRef.current = false;
      currentReplyTextRef.current = '';
      setErrorMsg(null);
      setPhaseSynced('coach_thinking');
      setCoachEmotion('thinking');

      let receivedAudioChunks = 0;
      let receivedAnyReply = false;
      let audioUnavailable = false;
      let pendingDecodeCount = 0;

      try {
        const res = await authorizedFetch('/api/speaking/coach/turn-stream', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: JSON.stringify({
            action: payload.action,
            topicTitle: sessionOptsRef.current.topic,
            persona: sessionOptsRef.current.persona,
            voiceName: sessionOptsRef.current.voiceName,
            mistakeStreak: mistakeStreakRef.current,
            history: historyRef.current.slice(-8).map((m) => ({ role: m.role, text: m.text })),
            audioBase64: payload.audioBase64,
            mimeType: payload.mimeType,
            typedText: payload.typedText,
          }),
          signal: ctrl.signal,
        });

        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || contentType.includes('application/json')) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errData.error || 'Не удалось получить ответ AI Coach.');
        }
        if (!res.body) {
          throw new Error('Браузер не поддерживает потоковый ответ.');
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        const handleSseEvent = (eventName: string, data: unknown) => {
          if (sessionTokenRef.current !== token) return;

          if (eventName === 'reply') {
            receivedAnyReply = true;
            const r = data as ReplyEventPayload;
            currentReplyTextRef.current = r.coachReply;

            const uText = (r.userTranscript || '').trim();
            const cText = (r.coachReply || '').trim();

            if (typeof r.mistakeStreak === 'number') {
              mistakeStreakRef.current = r.mistakeStreak;
              setMistakeStreak(r.mistakeStreak);
            }
            if (r.emotionHint) {
              setCoachEmotion(r.emotionHint);
            } else {
              setCoachEmotion('encouraging');
            }

            if (r.gentleFix) {
              setLatestGentleFix(r.gentleFix);
            } else if (r.emotionHint === 'calming_down') {
              setLatestGentleFix(null);
            }

            if (uText || cText) {
              const additions: CoachTranscriptTurn[] = [];
              if (uText) {
                additions.push({ id: `u-${Date.now()}`, role: 'user', text: uText });
              }
              if (cText) {
                additions.push({
                  id: `c-${Date.now() + 1}`,
                  role: 'coach',
                  text: cText,
                  gentleFix: r.gentleFix,
                });
              }
              const nextHistory = [...historyRef.current, ...additions];
              historyRef.current = nextHistory;
              setHistory(nextHistory);
            }

            if (r.userProfile) {
              sessionOptsRef.current.onProfileXp?.(r.userProfile.xp, r.userProfile.streakDays);
            }

            setLiveSubtitle(formatCaptionWindow(cText));
            setIsSubtitleVisible(Boolean(cText));
          } else if (eventName === 'audio_chunk') {
            const chunk = data as { data?: string; format?: string };
            if (!chunk.data || !outCtxRef.current) return;
            const ctx = outCtxRef.current;

            if (chunk.format === 'wav') {
              receivedAudioChunks += 1;
              pendingDecodeCount += 1;
              const ab = base64ToArrayBuffer(chunk.data);
              ctx
                .decodeAudioData(ab)
                .then((audioBuf) => {
                  pendingDecodeCount = Math.max(0, pendingDecodeCount - 1);
                  if (sessionTokenRef.current !== token) return;
                  scheduleAudioBuffer(audioBuf, token, true);
                })
                .catch(() => {
                  pendingDecodeCount = Math.max(0, pendingDecodeCount - 1);
                  if (
                    sessionTokenRef.current === token &&
                    activeSourcesRef.current.size === 0 &&
                    streamEndedRef.current
                  ) {
                    runTimedSubtitleFallback(currentReplyTextRef.current, token);
                  }
                });
            } else {
              const floatSamples = pcm24kBase64ToFloat32(chunk.data);
              if (floatSamples.length >= 24) {
                receivedAudioChunks += 1;
                const audioBuf = ctx.createBuffer(1, floatSamples.length, 24000);
                audioBuf.getChannelData(0).set(floatSamples);
                scheduleAudioBuffer(audioBuf, token, true);
              }
            }
          } else if (eventName === 'audio_unavailable') {
            audioUnavailable = true;
          } else if (eventName === 'error') {
            const errObj = data as { error?: string };
            throw new Error(errObj.error || 'Ошибка AI Coach.');
          }
        };

        const processFrame = (rawFrame: string) => {
          const lines = rawFrame.split('\n');
          let eventName = 'message';
          const dataLines: string[] = [];
          for (const line of lines) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
          }
          if (dataLines.length === 0) return;
          const parsed = JSON.parse(dataLines.join('\n'));
          handleSseEvent(eventName, parsed);
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (sessionTokenRef.current !== token) return;

          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
          let sepIdx = buffer.indexOf('\n\n');
          while (sepIdx !== -1) {
            const frame = buffer.slice(0, sepIdx).trim();
            buffer = buffer.slice(sepIdx + 2);
            if (frame) processFrame(frame);
            sepIdx = buffer.indexOf('\n\n');
          }
        }
        const tail = buffer.trim();
        if (tail) processFrame(tail);

        if (sessionTokenRef.current !== token) return;
        streamEndedRef.current = true;

        if (!receivedAnyReply) {
          throw new Error('Тренер не успел ответить. Попробуйте ещё раз.');
        }

        if (audioUnavailable || (receivedAudioChunks === 0 && pendingDecodeCount === 0)) {
          runTimedSubtitleFallback(currentReplyTextRef.current, token);
        } else if (activeSourcesRef.current.size === 0 && pendingDecodeCount === 0) {
          // Audio already finished playing before stream closed
          startUserListeningTurn(token);
        }
      } catch (err) {
        if (ctrl.signal.aborted || sessionTokenRef.current !== token) return;
        setErrorMsg(err instanceof Error ? err.message : 'Ошибка соединения с AI Coach.');
        setPhaseSynced('error');
        setCoachEmotion('reconnecting');
      }
    },
    [
      clearPlaybackTimersAndSources,
      runTimedSubtitleFallback,
      scheduleAudioBuffer,
      setPhaseSynced,
      startUserListeningTurn,
      stopRecorderOnly,
    ]
  );

  const stopSession = useCallback(() => {
    sessionTokenRef.current += 1;
    if (abortCtrlRef.current) {
      abortCtrlRef.current.abort();
      abortCtrlRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    clearPlaybackTimersAndSources();
    void stopRecorderOnly();

    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (micCtxRef.current) {
      micCtxRef.current.close().catch(() => {});
      micCtxRef.current = null;
    }
    if (outCtxRef.current) {
      outCtxRef.current.close().catch(() => {});
      outCtxRef.current = null;
    }
    outAnalyserRef.current = null;
    outFreqBufRef.current = null;
    micAnalyserRef.current = null;
    micFreqBufRef.current = null;
    cachedBuffersRef.current = [];

    setPhaseSynced('idle');
    setIsMicActive(false);
    setSpeechLevel(0);
    setMicLevel(0);
    setCoachEmotion('idle');
    setIsSubtitleVisible(false);
    setLiveSubtitle('');
    setRecordingSec(0);
    setCanReplayLast(false);
  }, [clearPlaybackTimersAndSources, setPhaseSynced, stopRecorderOnly]);

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, [stopSession]);

  const startSession = useCallback(
    async (opts: StartTurnCoachOptions) => {
      stopSession();
      sessionOptsRef.current = opts;
      historyRef.current = [];
      mistakeStreakRef.current = 0;
      setHistory([]);
      setMistakeStreak(0);
      setLatestGentleFix(null);
      setErrorMsg(null);
      setPhaseSynced('coach_thinking');
      setCoachEmotion('thinking');

      try {
        const AudioContextCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

        const outCtx = new AudioContextCtor({ sampleRate: 24000 });
        if (outCtx.state === 'suspended') {
          await outCtx.resume().catch(() => {});
        }
        const outAnalyser = outCtx.createAnalyser();
        outAnalyser.fftSize = 128;
        outAnalyser.smoothingTimeConstant = 0.65;
        outAnalyser.connect(outCtx.destination);
        outCtxRef.current = outCtx;
        outAnalyserRef.current = outAnalyser;
        outFreqBufRef.current = new Uint8Array(new ArrayBuffer(outAnalyser.frequencyBinCount));
        nextStartTimeRef.current = outCtx.currentTime;

        // Acquire mic once for the whole session (zero per-turn hardware setup lag)
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          micStreamRef.current = stream;
          const micCtx = new AudioContextCtor();
          if (micCtx.state === 'suspended') {
            await micCtx.resume().catch(() => {});
          }
          const micSrc = micCtx.createMediaStreamSource(stream);
          const micAnalyser = micCtx.createAnalyser();
          micAnalyser.fftSize = 128;
          micAnalyser.smoothingTimeConstant = 0.6;
          micSrc.connect(micAnalyser);
          micCtxRef.current = micCtx;
          micAnalyserRef.current = micAnalyser;
          micFreqBufRef.current = new Uint8Array(new ArrayBuffer(micAnalyser.frequencyBinCount));
          setIsMicActive(true);
        } catch {
          setIsMicActive(false);
        }

        // Single lightweight throttled meter loop (~16fps) for mouth sync & mic visualizer
        const tickMeters = () => {
          const now = performance.now();
          if (now - lastUiMeterAtRef.current >= 60) {
            lastUiMeterAtRef.current = now;
            const curPhase = phaseRef.current;

            if (curPhase === 'coach_speaking' && outAnalyserRef.current && outFreqBufRef.current) {
              if (activeSourcesRef.current.size > 0) {
                outAnalyserRef.current.getByteFrequencyData(outFreqBufRef.current);
                let sum = 0;
                const bins = Math.min(28, outFreqBufRef.current.length);
                for (let i = 1; i < bins; i++) sum += outFreqBufRef.current[i];
                const avg = sum / Math.max(1, bins - 1);
                setSpeechLevel(Math.min(100, Math.round((avg / 85) * 100)));
              }
            }

            if (
              curPhase === 'waiting_user' &&
              !isMutedRef.current &&
              micAnalyserRef.current &&
              micFreqBufRef.current
            ) {
              micAnalyserRef.current.getByteFrequencyData(micFreqBufRef.current);
              let sum = 0;
              const bins = Math.min(24, micFreqBufRef.current.length);
              for (let i = 1; i < bins; i++) sum += micFreqBufRef.current[i];
              const avg = sum / Math.max(1, bins - 1);
              setMicLevel(Math.min(100, Math.round((avg / 75) * 100)));
            }
          }
          rafRef.current = requestAnimationFrame(tickMeters);
        };
        rafRef.current = requestAnimationFrame(tickMeters);

        await runTurnRequest({ action: 'start' });
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Не удалось запустить голосовой режим тренера.'
        );
        setPhaseSynced('error');
        setCoachEmotion('reconnecting');
      }
    },
    [runTurnRequest, setPhaseSynced, stopSession]
  );

  const finishUserTurn = useCallback(async () => {
    if (phaseRef.current !== 'waiting_user') return;

    const blob = await stopRecorderOnly();
    if (!blob || blob.size < 450) {
      setErrorMsg('Запись слишком короткая — скажите ответ вслух или отправьте текстом ниже.');
      startUserListeningTurn(sessionTokenRef.current);
      return;
    }

    const base64 = await blobToBase64(blob);
    await runTurnRequest({
      action: 'reply',
      audioBase64: base64,
      mimeType: blob.type || 'audio/webm',
    });
  }, [runTurnRequest, startUserListeningTurn, stopRecorderOnly]);

  const skipCoachSpeaking = useCallback(() => {
    if (phaseRef.current !== 'coach_speaking') return;
    if (abortCtrlRef.current) {
      abortCtrlRef.current.abort();
      abortCtrlRef.current = null;
    }
    startUserListeningTurn(sessionTokenRef.current);
  }, [startUserListeningTurn]);

  const replayLastQuestion = useCallback(() => {
    const buffers = cachedBuffersRef.current;
    if (buffers.length === 0 || !outCtxRef.current || phaseRef.current === 'coach_thinking') {
      return;
    }
    const token = sessionTokenRef.current;
    void stopRecorderOnly();
    clearPlaybackTimersAndSources();
    streamEndedRef.current = true;
    setLiveSubtitle(formatCaptionWindow(currentReplyTextRef.current));
    setIsSubtitleVisible(Boolean(currentReplyTextRef.current));
    for (const buf of buffers) {
      scheduleAudioBuffer(buf, token, false);
    }
  }, [clearPlaybackTimersAndSources, scheduleAudioBuffer, stopRecorderOnly]);

  const restartUserRecording = useCallback(async () => {
    if (phaseRef.current !== 'waiting_user') return;
    setErrorMsg(null);
    await stopRecorderOnly();
    startUserListeningTurn(sessionTokenRef.current);
  }, [startUserListeningTurn, stopRecorderOnly]);

  const sendTextTurn = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean || phaseRef.current === 'idle' || phaseRef.current === 'coach_thinking') return;
      await runTurnRequest({ action: 'reply', typedText: clean });
    },
    [runTurnRequest]
  );

  const changeTopic = useCallback(
    async (nextTopic: string) => {
      sessionOptsRef.current = { ...sessionOptsRef.current, topic: nextTopic };
      if (phaseRef.current === 'idle' || phaseRef.current === 'error') return;
      await runTurnRequest({ action: 'topic_change' });
    },
    [runTurnRequest]
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      if (phaseRef.current === 'waiting_user') {
        if (next) {
          void stopRecorderOnly();
        } else {
          startUserListeningTurn(sessionTokenRef.current);
        }
      }
      return next;
    });
  }, [startUserListeningTurn, stopRecorderOnly]);

  return {
    phase,
    isMicActive,
    isMuted,
    isSpeaking: phase === 'coach_speaking',
    isThinking: phase === 'coach_thinking',
    isWaitingUser: phase === 'waiting_user',
    speechLevel,
    micLevel,
    recordingSec,
    coachEmotion,
    mistakeStreak,
    liveSubtitle,
    isSubtitleVisible,
    latestGentleFix,
    history,
    errorMsg,
    canReplayLast,
    startSession,
    stopSession,
    finishUserTurn,
    skipCoachSpeaking,
    replayLastQuestion,
    restartUserRecording,
    toggleMute,
    sendTextTurn,
    changeTopic,
  };
}
