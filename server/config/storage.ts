import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

function parsePositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export type AudioStorageDriver = 'auto' | 'gcs' | 'local';

function resolveAudioDriver(): AudioStorageDriver {
  const raw = (process.env.AUDIO_STORAGE_DRIVER ?? 'auto').trim().toLowerCase();
  if (raw === 'gcs' || raw === 'local') return raw;
  return 'auto';
}

export const AUDIO_STORAGE_CONFIG = {
  /** Number of days Speaking audio recordings are kept before automatic TTL deletion */
  retentionDays: parsePositiveInt(process.env.AUDIO_RETENTION_DAYS, 90, 1, 3650),
  /** Cloud Storage / Firebase Storage bucket name */
  bucketName: (
    process.env.GCS_AUDIO_BUCKET ||
    process.env.FIREBASE_STORAGE_BUCKET ||
    firebaseConfig.storageBucket ||
    ''
  ).trim(),
  /** Logical object prefix inside bucket */
  prefix: (process.env.AUDIO_STORAGE_PREFIX || 'speaking-audio').replace(/^\/+|\/+$/g, ''),
  /** Maximum single audio turn payload in bytes (15 MB) */
  maxAudioBytes: 15 * 1024 * 1024,
  /** Driver selection: 'gcs' enforces Cloud Storage, 'local' uses confined disk store, 'auto' tries Cloud Storage when credentials are present and falls back cleanly */
  driver: resolveAudioDriver(),
} as const;

export function computeAudioExpiresAt(
  createdAt: Date | string = new Date(),
  retentionDays: number = AUDIO_STORAGE_CONFIG.retentionDays
): Date {
  const baseMs =
    createdAt instanceof Date ? createdAt.getTime() : Date.parse(createdAt) || Date.now();
  return new Date(baseMs + retentionDays * 86_400_000);
}
