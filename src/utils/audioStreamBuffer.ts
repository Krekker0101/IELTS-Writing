import { translate } from '../i18n';

export interface CapturedAudioPayload {
  audioBase64: string;
  mimeType: string;
  durationSec: number;
  byteLength: number;
  buildDataUrl: () => string;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    parts.push(String.fromCharCode(...sub));
  }
  return btoa(parts.join(''));
}

export function pcm24kBase64ToFloat32(base64: string): Float32Array {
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

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function pickPreferredAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

export async function readSseStream(
  res: Response,
  onEvent: (event: string, data: unknown) => void,
  signal?: AbortSignal
): Promise<void> {
  if (!res.body) {
    throw new Error(translate('common.streamUnsupported'));
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const dispatchFrame = (rawFrame: string) => {
    const lines = rawFrame.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length === 0) return;
    const parsed = JSON.parse(dataLines.join('\n')) as unknown;
    onEvent(eventName, parsed);
  };

  while (true) {
    if (signal?.aborted) break;
    const { value, done } = await reader.read();
    if (done) break;
    if (signal?.aborted) break;

    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    let sepIdx = buffer.indexOf('\n\n');
    while (sepIdx !== -1) {
      const frame = buffer.slice(0, sepIdx).trim();
      buffer = buffer.slice(sepIdx + 2);
      if (frame) dispatchFrame(frame);
      sepIdx = buffer.indexOf('\n\n');
    }
  }
  if (!signal?.aborted) {
    const tail = buffer.trim();
    if (tail) dispatchFrame(tail);
  }
}

/**
 * Persistent low-latency input stream buffer:
 * Keeps mic hardware + AudioContext warm across turns and incrementally converts
 * incoming MediaRecorder slices into contiguous Uint8Array chunks while speaking.
 */
export class AudioInputStreamBuffer {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBuf: Uint8Array<ArrayBuffer> | null = null;

  private recorder: MediaRecorder | null = null;
  private activeMimeType = 'audio/webm';
  private startedAtMs = 0;
  private bufferedSlices: Uint8Array[] = [];
  private totalBytes = 0;
  private sliceChain: Promise<void> = Promise.resolve();

  async warmUp(): Promise<{ stream: MediaStream; analyser: AnalyserNode }> {
    const hasLiveTrack =
      this.stream !== null &&
      this.stream.getAudioTracks().some((t) => t.readyState === 'live');

    if (!hasLiveTrack) {
      if (this.stream) {
        this.stream.getTracks().forEach((t) => t.stop());
        this.stream = null;
      }
      if (this.ctx) {
        this.ctx.close().catch(() => {});
        this.ctx = null;
        this.analyser = null;
        this.freqBuf = null;
      }

      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    }

    if (!this.ctx || this.ctx.state === 'closed' || !this.analyser) {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioContextCtor();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      const src = ctx.createMediaStreamSource(this.stream!);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.6;
      src.connect(analyser);

      this.ctx = ctx;
      this.analyser = analyser;
      this.freqBuf = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    } else if (this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => {});
    }

    return { stream: this.stream!, analyser: this.analyser! };
  }

  async startCapture(sliceIntervalMs = 200): Promise<AnalyserNode> {
    await this.abortCapture();
    const { stream, analyser } = await this.warmUp();

    this.bufferedSlices = [];
    this.totalBytes = 0;
    this.sliceChain = Promise.resolve();
    this.startedAtMs = Date.now();

    const preferredMime = pickPreferredAudioMimeType();
    const recorder = new MediaRecorder(stream, {
      ...(preferredMime ? { mimeType: preferredMime } : {}),
      audioBitsPerSecond: 24000,
    });
    this.activeMimeType = recorder.mimeType || preferredMime || 'audio/webm';

    recorder.ondataavailable = (ev) => {
      if (!ev.data || ev.data.size === 0) return;
      const chunkBlob = ev.data;
      // Eagerly drain Blob bytes into typed arrays while user keeps speaking
      this.sliceChain = this.sliceChain
        .then(() => chunkBlob.arrayBuffer())
        .then((ab) => {
          const view = new Uint8Array(ab);
          if (view.length > 0) {
            this.bufferedSlices.push(view);
            this.totalBytes += view.length;
          }
        })
        .catch(() => {});
    };

    recorder.start(sliceIntervalMs);
    this.recorder = recorder;
    return analyser;
  }

  readMicLevel(): number {
    if (!this.analyser || !this.freqBuf) return 0;
    this.analyser.getByteFrequencyData(this.freqBuf);
    let sum = 0;
    const bins = Math.min(24, this.freqBuf.length);
    for (let i = 1; i < bins; i++) sum += this.freqBuf[i];
    const avg = sum / Math.max(1, bins - 1);
    return Math.min(100, Math.round((avg / 75) * 100));
  }

  isCapturing(): boolean {
    return this.recorder !== null && this.recorder.state !== 'inactive';
  }

  async stopAndFlush(): Promise<CapturedAudioPayload> {
    const rec = this.recorder;
    this.recorder = null;
    const durationSec = Math.max(1, Math.round((Date.now() - this.startedAtMs) / 1000));
    const mimeType = this.activeMimeType;

    if (rec && rec.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        rec.onstop = () => resolve();
        rec.onerror = () => resolve();
        try {
          rec.stop();
        } catch {
          resolve();
        }
      });
    }

    await this.sliceChain;

    const merged = new Uint8Array(this.totalBytes);
    let offset = 0;
    for (const slice of this.bufferedSlices) {
      merged.set(slice, offset);
      offset += slice.length;
    }

    this.bufferedSlices = [];
    this.totalBytes = 0;

    const audioBase64 = uint8ToBase64(merged);
    return {
      audioBase64,
      mimeType,
      durationSec,
      byteLength: merged.byteLength,
      buildDataUrl: () => `data:${mimeType};base64,${audioBase64}`,
    };
  }

  async abortCapture(): Promise<void> {
    const rec = this.recorder;
    this.recorder = null;
    if (rec && rec.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        rec.onstop = () => resolve();
        rec.onerror = () => resolve();
        try {
          rec.stop();
        } catch {
          resolve();
        }
      });
    }
    await this.sliceChain;
    this.bufferedSlices = [];
    this.totalBytes = 0;
  }

  release(): void {
    const rec = this.recorder;
    this.recorder = null;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.onstop = null;
        rec.onerror = null;
        rec.stop();
      } catch {
        // ignore
      }
    }
    this.bufferedSlices = [];
    this.totalBytes = 0;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.analyser = null;
    this.freqBuf = null;
  }
}

/**
 * Persistent 24kHz PCM stream output buffer with jitter-smoothed lookahead scheduling,
 * real-time AnalyserNode vocal meter, and LRU AudioBuffer[] prefetch/replay cache.
 */
export class AudioOutputStreamBuffer {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBuf: Uint8Array<ArrayBuffer> | null = null;

  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private streamStartTime = 0;
  private scheduledEndTime = 0;
  private streamClosed = false;
  private onCompleteCb: (() => void) | undefined;

  private cache = new Map<string, AudioBuffer[]>();
  private activeRecordingKey: string | null = null;
  private activeRecordingBuffers: AudioBuffer[] = [];

  private readonly maxCacheEntries = 14;

  async ensureContext(): Promise<AudioContext> {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioContextCtor({ sampleRate: 24000 });
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.65;
      analyser.connect(ctx.destination);
      this.ctx = ctx;
      this.analyser = analyser;
      this.freqBuf = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.nextStartTime = ctx.currentTime;
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  hasCached(key: string): boolean {
    const hit = this.cache.get(key);
    return Boolean(hit && hit.length > 0);
  }

  private saveToCache(key: string, buffers: AudioBuffer[]): void {
    if (buffers.length === 0) return;
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxCacheEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
    this.cache.set(key, buffers);
  }

  beginStreamSession(cacheKey?: string, onComplete?: () => void): void {
    this.resetPlayback();
    this.streamClosed = false;
    this.onCompleteCb = onComplete;
    this.activeRecordingKey = cacheKey || null;
    this.activeRecordingBuffers = [];
    this.streamStartTime = 0;
    this.scheduledEndTime = 0;
  }

  resetPlayback(): void {
    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
    this.onCompleteCb = undefined;
    this.streamClosed = false;
    this.activeRecordingKey = null;
    this.activeRecordingBuffers = [];
    if (this.ctx && this.ctx.state !== 'closed') {
      this.nextStartTime = this.ctx.currentTime;
      this.streamStartTime = this.ctx.currentTime;
      this.scheduledEndTime = this.ctx.currentTime;
    } else {
      this.nextStartTime = 0;
      this.streamStartTime = 0;
      this.scheduledEndTime = 0;
    }
  }

  private scheduleBuffer(buffer: AudioBuffer, rate: number): void {
    if (!this.ctx || !this.analyser) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    const clampedRate = Math.max(0.8, Math.min(1.3, rate || 1.0));
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = clampedRate;
    source.connect(this.analyser);

    const now = this.ctx.currentTime;
    // Slight 35ms jitter buffer cushion on initial chunk or underrun
    const startAt =
      this.nextStartTime <= now + 0.012 ? now + 0.035 : this.nextStartTime;
    if (this.streamStartTime === 0 || this.activeSources.size === 0) {
      this.streamStartTime = startAt;
    }
    const duration = buffer.duration / clampedRate;
    this.nextStartTime = startAt + duration;
    this.scheduledEndTime = this.nextStartTime;

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && this.streamClosed) {
        const cb = this.onCompleteCb;
        this.onCompleteCb = undefined;
        cb?.();
      }
    };
    source.start(startAt);
  }

  async decodePcm24k(base64: string): Promise<AudioBuffer | null> {
    const ctx = await this.ensureContext();
    const samples = pcm24kBase64ToFloat32(base64);
    if (samples.length < 24) return null;
    const buf = ctx.createBuffer(1, samples.length, 24000);
    buf.getChannelData(0).set(samples);
    return buf;
  }

  async decodeWav(base64: string): Promise<AudioBuffer | null> {
    const ctx = await this.ensureContext();
    const ab = base64ToArrayBuffer(base64);
    return ctx.decodeAudioData(ab);
  }

  async pushChunk(
    chunk: { data?: string; format?: string },
    opts: { rate: number; storeOnly?: boolean; cacheAccumulator?: AudioBuffer[] }
  ): Promise<boolean> {
    if (!chunk.data) return false;
    const audioBuf =
      chunk.format === 'wav'
        ? await this.decodeWav(chunk.data).catch(() => null)
        : await this.decodePcm24k(chunk.data).catch(() => null);
    if (!audioBuf) return false;

    if (opts.cacheAccumulator) {
      opts.cacheAccumulator.push(audioBuf);
    }
    if (this.activeRecordingKey && !opts.storeOnly) {
      this.activeRecordingBuffers.push(audioBuf);
    }
    if (!opts.storeOnly) {
      this.scheduleBuffer(audioBuf, opts.rate);
    }
    return true;
  }

  commitCache(cacheKey: string, buffers: AudioBuffer[]): void {
    this.saveToCache(cacheKey, buffers);
  }

  markStreamEnded(): boolean {
    this.streamClosed = true;
    if (this.activeRecordingKey && this.activeRecordingBuffers.length > 0) {
      this.saveToCache(this.activeRecordingKey, this.activeRecordingBuffers);
    }
    this.activeRecordingKey = null;
    this.activeRecordingBuffers = [];

    if (this.activeSources.size === 0) {
      const cb = this.onCompleteCb;
      this.onCompleteCb = undefined;
      cb?.();
      return true;
    }
    return false;
  }

  async playCached(cacheKey: string, rate: number, onComplete?: () => void): Promise<boolean> {
    const cached = this.cache.get(cacheKey);
    if (!cached || cached.length === 0) return false;

    await this.ensureContext();
    this.resetPlayback();
    this.streamClosed = true;
    this.onCompleteCb = onComplete;
    for (const buf of cached) {
      this.scheduleBuffer(buf, rate);
    }
    return true;
  }

  isActive(): boolean {
    return this.activeSources.size > 0;
  }

  getProgressRatio(): number {
    if (!this.ctx || this.scheduledEndTime <= this.streamStartTime) return 0;
    const total = this.scheduledEndTime - this.streamStartTime;
    const elapsed = Math.max(0, this.ctx.currentTime - this.streamStartTime);
    return Math.max(0.05, Math.min(1, elapsed / total));
  }

  getSpeechLevel(): number {
    if (!this.analyser || !this.freqBuf || this.activeSources.size === 0) return 0;
    this.analyser.getByteFrequencyData(this.freqBuf);
    let sum = 0;
    const count = Math.min(28, this.freqBuf.length);
    for (let i = 1; i < count; i++) sum += this.freqBuf[i];
    const avg = sum / Math.max(1, count - 1);
    return Math.min(100, Math.round((avg / 85) * 100));
  }

  dispose(): void {
    this.resetPlayback();
    this.cache.clear();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.analyser = null;
    this.freqBuf = null;
  }
}
