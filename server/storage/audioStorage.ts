import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { adminStorage, hasFirebaseAdminCredentials } from '../../src/lib/firebase-admin.ts';
import { AUDIO_STORAGE_CONFIG, computeAudioExpiresAt } from '../config/storage.ts';

const LOCAL_AUDIO_ROOT = path.resolve(process.cwd(), '.data', 'audio-objects');

let gcsBlockedForProcess = false;

function isGcsCredentialOrPermissionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('Could not load the default credentials') ||
    msg.includes('ENOENT') ||
    msg.includes('403') ||
    msg.includes('404') ||
    msg.includes('Permission') ||
    msg.includes('does not have storage.objects') ||
    msg.includes('bucket does not exist') ||
    msg.includes('The specified bucket does not exist')
  );
}

function shouldAttemptGcs(): boolean {
  if (AUDIO_STORAGE_CONFIG.driver === 'local') return false;
  if (!AUDIO_STORAGE_CONFIG.bucketName) return false;
  if (AUDIO_STORAGE_CONFIG.driver === 'gcs') return !gcsBlockedForProcess;
  // In 'auto' mode, only attempt GCS if credentials/ADC are present or Cloud Run env is set
  return (hasFirebaseAdminCredentials || Boolean(process.env.K_SERVICE)) && !gcsBlockedForProcess;
}

function sanitizeSegment(raw: string, fallback = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '_').slice(0, 96);
  return cleaned || fallback;
}

function extFromMimeType(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  return 'webm';
}

export function buildTurnAudioStoragePath(params: {
  userId: number;
  sessionId: string;
  turnId: string;
  mimeType: string;
}): string {
  const ext = extFromMimeType(params.mimeType);
  const safeSession = sanitizeSegment(params.sessionId, 'session');
  const safeTurn = sanitizeSegment(params.turnId, 'turn');
  return `${AUDIO_STORAGE_CONFIG.prefix}/users/${params.userId}/speaking/${safeSession}/${safeTurn}.${ext}`;
}

export function isValidAudioStoragePath(storagePath: string): boolean {
  if (!storagePath || storagePath.includes('\0') || storagePath.includes('..')) return false;
  return /^[a-zA-Z0-9_-]+\/users\/\d+\/speaking\/[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(
    storagePath
  );
}

function resolveConfinedLocalPath(storagePath: string): string {
  if (!isValidAudioStoragePath(storagePath)) {
    throw new Error('Invalid audio storage path');
  }
  const candidate = path.resolve(LOCAL_AUDIO_ROOT, storagePath);
  if (!candidate.startsWith(LOCAL_AUDIO_ROOT + path.sep)) {
    throw new Error('Path traversal rejected for audio object');
  }
  return candidate;
}

export function parseAudioDataUrl(dataUrl: string): { buffer: Buffer; mimeType: string } | null {
  const trimmed = dataUrl.trim();
  const match = trimmed.match(/^data:(audio\/[a-zA-Z0-9.+_-]+)(?:;[a-zA-Z0-9.=_-]+)*;base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buffer.length === 0 || buffer.length > AUDIO_STORAGE_CONFIG.maxAudioBytes) {
    return null;
  }
  return { buffer, mimeType };
}

export interface StoredAudioResult {
  storagePath: string;
  contentType: string;
  byteSize: number;
  sha256: string;
  expiresAt: Date;
  backend: 'gcs' | 'local';
}

export async function storeSpeakingTurnAudio(params: {
  userId: number;
  sessionId: string;
  turnId: string;
  audioDataUrl: string;
  retentionDays?: number;
}): Promise<StoredAudioResult | null> {
  const parsed = parseAudioDataUrl(params.audioDataUrl);
  if (!parsed) return null;

  const storagePath = buildTurnAudioStoragePath({
    userId: params.userId,
    sessionId: params.sessionId,
    turnId: params.turnId,
    mimeType: parsed.mimeType,
  });
  const expiresAt = computeAudioExpiresAt(
    new Date(),
    params.retentionDays ?? AUDIO_STORAGE_CONFIG.retentionDays
  );
  const sha256 = crypto.createHash('sha256').update(parsed.buffer).digest('hex');

  if (shouldAttemptGcs()) {
    try {
      const bucket = adminStorage.bucket(AUDIO_STORAGE_CONFIG.bucketName);
      const file = bucket.file(storagePath);
      await file.save(parsed.buffer, {
        resumable: false,
        contentType: parsed.mimeType,
        metadata: {
          cacheControl: 'private, max-age=86400',
          customTime: expiresAt.toISOString(),
          metadata: {
            userId: String(params.userId),
            sessionId: params.sessionId,
            turnId: params.turnId,
            expiresAt: expiresAt.toISOString(),
            sha256,
          },
        },
      });
      return {
        storagePath,
        contentType: parsed.mimeType,
        byteSize: parsed.buffer.length,
        sha256,
        expiresAt,
        backend: 'gcs',
      };
    } catch (err) {
      if (AUDIO_STORAGE_CONFIG.driver === 'gcs' && !isGcsCredentialOrPermissionError(err)) {
        throw err;
      }
      if (isGcsCredentialOrPermissionError(err)) {
        gcsBlockedForProcess = true;
        console.warn(
          '[audioStorage] Cloud Storage unavailable in this runtime, using confined local object store:',
          err instanceof Error ? err.message : String(err)
        );
      }
    }
  }

  const localPath = resolveConfinedLocalPath(storagePath);
  await fs.mkdir(path.dirname(localPath), { recursive: true });
  await fs.writeFile(localPath, parsed.buffer);
  await fs.writeFile(
    `${localPath}.meta.json`,
    JSON.stringify({
      storagePath,
      contentType: parsed.mimeType,
      byteSize: parsed.buffer.length,
      sha256,
      expiresAt: expiresAt.toISOString(),
      userId: params.userId,
    }),
    'utf-8'
  );

  return {
    storagePath,
    contentType: parsed.mimeType,
    byteSize: parsed.buffer.length,
    sha256,
    expiresAt,
    backend: 'local',
  };
}

export async function readSpeakingAudioObject(
  storagePath: string
): Promise<{ buffer: Buffer; contentType: string } | null> {
  if (!isValidAudioStoragePath(storagePath)) return null;

  if (shouldAttemptGcs()) {
    try {
      const bucket = adminStorage.bucket(AUDIO_STORAGE_CONFIG.bucketName);
      const file = bucket.file(storagePath);
      const [exists] = await file.exists();
      if (exists) {
        const [[buffer], [meta]] = await Promise.all([file.download(), file.getMetadata()]);
        return {
          buffer,
          contentType: typeof meta?.contentType === 'string' ? meta.contentType : 'audio/webm',
        };
      }
    } catch (err) {
      if (isGcsCredentialOrPermissionError(err)) {
        gcsBlockedForProcess = true;
      }
    }
  }

  try {
    const localPath = resolveConfinedLocalPath(storagePath);
    const buffer = await fs.readFile(localPath);
    let contentType = 'audio/webm';
    try {
      const metaRaw = await fs.readFile(`${localPath}.meta.json`, 'utf-8');
      const meta = JSON.parse(metaRaw) as { contentType?: string };
      if (typeof meta.contentType === 'string' && meta.contentType.startsWith('audio/')) {
        contentType = meta.contentType;
      }
    } catch {
      // infer from extension
      if (storagePath.endsWith('.m4a')) contentType = 'audio/mp4';
      else if (storagePath.endsWith('.wav')) contentType = 'audio/wav';
      else if (storagePath.endsWith('.ogg')) contentType = 'audio/ogg';
    }
    return { buffer, contentType };
  } catch {
    return null;
  }
}

export async function deleteSpeakingAudioObject(storagePath: string): Promise<void> {
  if (!isValidAudioStoragePath(storagePath)) return;

  if (shouldAttemptGcs()) {
    try {
      const bucket = adminStorage.bucket(AUDIO_STORAGE_CONFIG.bucketName);
      await bucket.file(storagePath).delete({ ignoreNotFound: true });
    } catch (err) {
      if (isGcsCredentialOrPermissionError(err)) {
        gcsBlockedForProcess = true;
      }
    }
  }

  try {
    const localPath = resolveConfinedLocalPath(storagePath);
    await fs.rm(localPath, { force: true });
    await fs.rm(`${localPath}.meta.json`, { force: true });
  } catch {
    // ignore missing files
  }
}

export async function deleteAllUserSpeakingAudio(userId: number): Promise<number> {
  let deletedCount = 0;
  const userPrefix = `${AUDIO_STORAGE_CONFIG.prefix}/users/${userId}/`;

  if (shouldAttemptGcs()) {
    try {
      const bucket = adminStorage.bucket(AUDIO_STORAGE_CONFIG.bucketName);
      const [files] = await bucket.getFiles({ prefix: userPrefix });
      deletedCount += files.length;
      await bucket.deleteFiles({ prefix: userPrefix, force: true });
    } catch (err) {
      if (isGcsCredentialOrPermissionError(err)) {
        gcsBlockedForProcess = true;
      }
    }
  }

  const localUserDir = path.resolve(LOCAL_AUDIO_ROOT, AUDIO_STORAGE_CONFIG.prefix, 'users', String(userId));
  if (localUserDir.startsWith(LOCAL_AUDIO_ROOT + path.sep)) {
    try {
      const entries = await fs.readdir(localUserDir, { recursive: true });
      deletedCount += entries.filter((e) => !String(e).endsWith('.meta.json')).length;
    } catch {
      // dir may not exist
    }
    await fs.rm(localUserDir, { recursive: true, force: true }).catch(() => undefined);
  }

  return deletedCount;
}
