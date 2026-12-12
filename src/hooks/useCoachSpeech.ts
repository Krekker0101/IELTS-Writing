import { useCallback, useEffect, useRef, useState } from 'react';
import type { CoachPersona, CoachVoiceName, SpeakingMode } from '../types/ielts';
import { AudioOutputStreamBuffer, readSseStream } from '../utils/audioStreamBuffer';
import { authorizedFetch } from '../utils/apiFetch';

export interface SpeakOptions {
  voiceName: CoachVoiceName;
  speed?: number;
  mode?: SpeakingMode;
  persona?: CoachPersona;
  onEnded?: () => void;
}

const CAPTION_WINDOW_WORDS = 16;

function buildProgressiveSubtitle(words: string[], ratio: number): string {
  if (words.length === 0) return '';
  const clamped = Math.max(0.05, Math.min(1, ratio));
  const targetCount = Math.max(1, Math.min(words.length, Math.ceil(words.length * clamped)));
  const start = Math.max(0, targetCount - CAPTION_WINDOW_WORDS);
  const slice = words.slice(start, targetCount);
  return (start > 0 ? '… ' : '') + slice.join(' ');
}

function makeCacheKey(text: string, opts: Pick<SpeakOptions, 'voiceName' | 'mode' | 'persona'>): string {
  return `${opts.voiceName || 'Kore'}::${opts.mode || 'coaching'}::${opts.persona || 'classic'}::${text.trim()}`;
}

export function useCoachSpeech() {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isTtsLoading, setIsTtsLoading] = useState(false);
  const [speechLevel, setSpeechLevel] = useState(0);
  const [liveSubtitle, setLiveSubtitle] = useState('');
  const [isSubtitleVisible, setIsSubtitleVisible] = useState(false);

  const outputBufferRef = useRef<AudioOutputStreamBuffer | null>(null);
  if (!outputBufferRef.current) {
    outputBufferRef.current = new AudioOutputStreamBuffer();
  }

  const abortCtrlRef = useRef<AbortController | null>(null);
  const rafRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);
  const speakSessionRef = useRef(0);
  const inflightPrefetchRef = useRef<Set<string>>(new Set());

  const activeWordsRef = useRef<string[]>([]);
  const activeCleanTextRef = useRef('');
  const activeSpeedRef = useRef(1.0);
  const activeOnEndedRef = useRef<(() => void) | undefined>(undefined);
  const activeChunksCountRef = useRef(0);

  const clearTimersAndPlayback = useCallback(() => {
    if (abortCtrlRef.current) {
      abortCtrlRef.current.abort();
      abortCtrlRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (fallbackTimerRef.current !== null) {
      window.clearInterval(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    outputBufferRef.current?.resetPlayback();
  }, []);

  const stop = useCallback(() => {
    speakSessionRef.current += 1;
    clearTimersAndPlayback();
    setIsSpeaking(false);
    setIsTtsLoading(false);
    setSpeechLevel(0);
    setIsSubtitleVisible(false);
    setLiveSubtitle('');
  }, [clearTimersAndPlayback]);

  useEffect(() => {
    const buffer = outputBufferRef.current;
    return () => {
      if (abortCtrlRef.current) abortCtrlRef.current.abort();
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      if (fallbackTimerRef.current !== null) window.clearInterval(fallbackTimerRef.current);
      buffer?.dispose();
    };
  }, []);

  const scheduleSubtitleFade = useCallback((sessionId: number, onEnded?: () => void) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setIsSpeaking(false);
    setSpeechLevel(0);
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      if (speakSessionRef.current !== sessionId) return;
      setIsSubtitleVisible(false);
      setLiveSubtitle('');
      onEnded?.();
    }, 900);
  }, []);

  const startMeterLoop = useCallback((sessionId: number, words: string[]) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
    }
    let lastUpdate = 0;
    const tick = () => {
      if (speakSessionRef.current !== sessionId) return;
      const now = performance.now();
      const buf = outputBufferRef.current;
      if (buf && now - lastUpdate >= 50) {
        lastUpdate = now;
        const level = buf.getSpeechLevel();
        setSpeechLevel(level);
        const ratio = buf.getProgressRatio();
        if (ratio > 0) {
          setLiveSubtitle(buildProgressiveSubtitle(words, ratio));
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const startTimedSubtitleFallback = useCallback(
    (text: string, speed: number, sessionId: number, onEnded?: () => void) => {
      const words = text.trim().split(/\s+/).filter(Boolean);
      if (words.length === 0) {
        scheduleSubtitleFade(sessionId, onEnded);
        return;
      }
      const totalMs = Math.max(1600, Math.round((words.length / (2.6 * speed)) * 1000));
      const startedAt = performance.now();
      setIsSpeaking(true);
      setIsSubtitleVisible(true);

      if (fallbackTimerRef.current !== null) {
        window.clearInterval(fallbackTimerRef.current);
      }
      fallbackTimerRef.current = window.setInterval(() => {
        if (speakSessionRef.current !== sessionId) return;
        const elapsed = performance.now() - startedAt;
        const ratio = Math.min(1, elapsed / totalMs);
        setLiveSubtitle(buildProgressiveSubtitle(words, ratio));
        const wave = 34 + Math.round(Math.abs(Math.sin(elapsed * 0.015)) * 46);
        setSpeechLevel(ratio < 1 ? wave : 0);

        if (ratio >= 1) {
          if (fallbackTimerRef.current !== null) {
            window.clearInterval(fallbackTimerRef.current);
            fallbackTimerRef.current = null;
          }
          scheduleSubtitleFade(sessionId, onEnded);
        }
      }, 90);
    },
    [scheduleSubtitleFade]
  );

  const hasCached = useCallback(
    (text: string, opts: Pick<SpeakOptions, 'voiceName' | 'mode' | 'persona'>): boolean => {
      const clean = text.trim();
      if (!clean || !outputBufferRef.current) return false;
      return outputBufferRef.current.hasCached(makeCacheKey(clean, opts));
    },
    []
  );

  const prefetch = useCallback(async (text: string, opts: SpeakOptions): Promise<void> => {
    const clean = text.trim();
    const buf = outputBufferRef.current;
    if (!clean || !buf) return;

    const cacheKey = makeCacheKey(clean, opts);
    if (buf.hasCached(cacheKey) || inflightPrefetchRef.current.has(cacheKey)) return;

    inflightPrefetchRef.current.add(cacheKey);
    const decodedAccumulator: AudioBuffer[] = [];

    try {
      const res = await authorizedFetch('/api/speaking/tts-stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          text: clean.slice(0, 1200),
          voiceName: opts.voiceName,
          mode: opts.mode || 'coaching',
          persona: opts.persona || 'classic',
        }),
      });
      if (!res.ok || !res.body) return;

      await readSseStream(res, (event, data) => {
        if (event === 'audio_chunk') {
          const chunk = data as { data?: string; format?: string };
          void buf.pushChunk(chunk, {
            rate: opts.speed || 1.0,
            storeOnly: true,
            cacheAccumulator: decodedAccumulator,
          });
        }
      });

      // Allow any microtask PCM/WAV decodes to settle before committing cache
      await new Promise((r) => setTimeout(r, 30));
      if (decodedAccumulator.length > 0) {
        buf.commitCache(cacheKey, decodedAccumulator);
      }
    } catch {
      // Prefetch failures are completely silent
    } finally {
      inflightPrefetchRef.current.delete(cacheKey);
    }
  }, []);

  /**
   * Direct stream-buffer ingestion for turn-stream SSE (eliminates second TTS roundtrip).
   */
  const beginExternalStream = useCallback(
    (text: string, opts: SpeakOptions): number => {
      speakSessionRef.current += 1;
      const sessionId = speakSessionRef.current;
      clearTimersAndPlayback();

      const clean = text.trim();
      const words = clean.split(/\s+/).filter(Boolean);
      const speed = opts.speed || 1.0;

      activeWordsRef.current = words;
      activeCleanTextRef.current = clean;
      activeSpeedRef.current = speed;
      activeOnEndedRef.current = opts.onEnded;
      activeChunksCountRef.current = 0;

      const cacheKey = clean ? makeCacheKey(clean, opts) : undefined;
      outputBufferRef.current?.beginStreamSession(cacheKey, () => {
        if (speakSessionRef.current !== sessionId) return;
        setLiveSubtitle(buildProgressiveSubtitle(words, 1));
        scheduleSubtitleFade(sessionId, opts.onEnded);
      });

      setIsTtsLoading(true);
      setIsSpeaking(false);
      setSpeechLevel(0);
      setLiveSubtitle(buildProgressiveSubtitle(words, 0.14));
      setIsSubtitleVisible(Boolean(clean));
      return sessionId;
    },
    [clearTimersAndPlayback, scheduleSubtitleFade]
  );

  const pushExternalChunk = useCallback(
    async (sessionId: number, chunk: { data?: string; format?: string }): Promise<void> => {
      if (speakSessionRef.current !== sessionId || !outputBufferRef.current) return;
      const added = await outputBufferRef.current.pushChunk(chunk, {
        rate: activeSpeedRef.current,
      });
      if (!added || speakSessionRef.current !== sessionId) return;
      activeChunksCountRef.current += 1;
      if (activeChunksCountRef.current === 1) {
        setIsTtsLoading(false);
        setIsSpeaking(true);
        startMeterLoop(sessionId, activeWordsRef.current);
      }
    },
    [startMeterLoop]
  );

  const finishExternalStream = useCallback(
    (sessionId: number) => {
      if (speakSessionRef.current !== sessionId || !outputBufferRef.current) return;
      if (activeChunksCountRef.current === 0) {
        setIsTtsLoading(false);
        startTimedSubtitleFallback(
          activeCleanTextRef.current,
          activeSpeedRef.current,
          sessionId,
          activeOnEndedRef.current
        );
        return;
      }
      outputBufferRef.current.markStreamEnded();
    },
    [startTimedSubtitleFallback]
  );

  const speak = useCallback(
    async (text: string, opts: SpeakOptions) => {
      const clean = text.trim();
      if (!clean || !outputBufferRef.current) return;

      speakSessionRef.current += 1;
      const sessionId = speakSessionRef.current;
      clearTimersAndPlayback();

      const words = clean.split(/\s+/).filter(Boolean);
      const speed = opts.speed || 1.0;
      const cacheKey = makeCacheKey(clean, opts);
      const buf = outputBufferRef.current;

      setLiveSubtitle(buildProgressiveSubtitle(words, 0.14));
      setIsSubtitleVisible(true);

      // 0ms instant hit from stream buffer prefetch/replay cache
      if (buf.hasCached(cacheKey)) {
        setIsTtsLoading(false);
        setIsSpeaking(true);
        startMeterLoop(sessionId, words);
        const started = await buf.playCached(cacheKey, speed, () => {
          if (speakSessionRef.current !== sessionId) return;
          setLiveSubtitle(buildProgressiveSubtitle(words, 1));
          scheduleSubtitleFade(sessionId, opts.onEnded);
        });
        if (started) return;
      }

      setIsTtsLoading(true);
      setIsSpeaking(false);
      setSpeechLevel(0);

      const ctrl = new AbortController();
      abortCtrlRef.current = ctrl;

      let chunksPlayed = 0;
      const pendingDecodes: Promise<void>[] = [];

      buf.beginStreamSession(cacheKey, () => {
        if (speakSessionRef.current !== sessionId) return;
        setLiveSubtitle(buildProgressiveSubtitle(words, 1));
        scheduleSubtitleFade(sessionId, opts.onEnded);
      });

      try {
        const res = await authorizedFetch('/api/speaking/tts-stream', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: JSON.stringify({
            text: clean.slice(0, 1200),
            voiceName: opts.voiceName,
            mode: opts.mode || 'coaching',
            persona: opts.persona || 'classic',
          }),
          signal: ctrl.signal,
        });

        if (!res.ok || !res.body) {
          throw new Error('TTS stream unavailable');
        }

        await readSseStream(
          res,
          (event, data) => {
            if (speakSessionRef.current !== sessionId) return;
            if (event === 'audio_chunk') {
              const chunk = data as { data?: string; format?: string };
              const job = buf.pushChunk(chunk, { rate: speed }).then((ok) => {
                if (!ok || speakSessionRef.current !== sessionId) return;
                chunksPlayed += 1;
                if (chunksPlayed === 1) {
                  setIsTtsLoading(false);
                  setIsSpeaking(true);
                  startMeterLoop(sessionId, words);
                }
              });
              pendingDecodes.push(job);
            } else if (event === 'error') {
              throw new Error('TTS stream error');
            }
          },
          ctrl.signal
        );

        await Promise.allSettled(pendingDecodes);
        if (speakSessionRef.current !== sessionId) return;

        if (chunksPlayed === 0) {
          setIsTtsLoading(false);
          startTimedSubtitleFallback(clean, speed, sessionId, opts.onEnded);
          return;
        }
        buf.markStreamEnded();
      } catch {
        if (ctrl.signal.aborted || speakSessionRef.current !== sessionId) return;
        setIsTtsLoading(false);
        startTimedSubtitleFallback(clean, speed, sessionId, opts.onEnded);
      }
    },
    [clearTimersAndPlayback, scheduleSubtitleFade, startMeterLoop, startTimedSubtitleFallback]
  );

  return {
    isSpeaking,
    isTtsLoading,
    speechLevel,
    liveSubtitle,
    isSubtitleVisible,
    speak,
    prefetch,
    hasCached,
    beginExternalStream,
    pushExternalChunk,
    finishExternalStream,
    stop,
  };
}
