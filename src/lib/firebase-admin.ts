import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

function parseServiceAccountFromEnv() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw || !raw.trim()) return null;
  try {
    return JSON.parse(raw);
  } catch (err) {
    console.warn(
      '[firebase-admin] Invalid FIREBASE_SERVICE_ACCOUNT_JSON; falling back to projectId-only init:',
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}

const serviceAccount = parseServiceAccountFromEnv();
export const hasFirebaseAdminCredentials = Boolean(
  serviceAccount || process.env.GOOGLE_APPLICATION_CREDENTIALS
);

const storageBucketName =
  (process.env.GCS_AUDIO_BUCKET || process.env.FIREBASE_STORAGE_BUCKET || firebaseConfig.storageBucket || '').trim() ||
  undefined;

export const firebaseAdminApp: App =
  getApps()[0] ??
  initializeApp(
    serviceAccount
      ? {
          credential: cert(serviceAccount),
          projectId: firebaseConfig.projectId,
          storageBucket: storageBucketName,
        }
      : {
          projectId: firebaseConfig.projectId,
          storageBucket: storageBucketName,
        }
  );

export const adminAuth = getAuth(firebaseAdminApp);
export const adminStorage = getStorage(firebaseAdminApp);

let identityToolkitBlocked = false;

export function isIdentityToolkitBlockedError(err: unknown): boolean {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    code === 'auth/internal-error' ||
    msg.includes('identitytoolkit.googleapis.com') ||
    msg.includes('status 403') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('Could not load the default credentials')
  );
}

export function canUseIdentityToolkitAdminApi(): boolean {
  return hasFirebaseAdminCredentials && !identityToolkitBlocked;
}

export function markIdentityToolkitBlocked(): void {
  identityToolkitBlocked = true;
}

/**
 * Verifies Firebase ID token signature, issuer, audience, and expiry locally via public Google certs.
 * Only passes checkRevoked=true when explicit service-account credentials & FIREBASE_CHECK_REVOKED=true
 * are configured, falling back automatically if Identity Toolkit Admin API returns 403.
 */
export async function verifyFirebaseIdToken(token: string): Promise<DecodedIdToken> {
  const shouldCheckRevoked =
    process.env.FIREBASE_CHECK_REVOKED === 'true' && canUseIdentityToolkitAdminApi();

  if (shouldCheckRevoked) {
    try {
      return await adminAuth.verifyIdToken(token, true);
    } catch (err) {
      if (isIdentityToolkitBlockedError(err)) {
        markIdentityToolkitBlocked();
        return await adminAuth.verifyIdToken(token, false);
      }
      throw err;
    }
  }

  return await adminAuth.verifyIdToken(token, false);
}
