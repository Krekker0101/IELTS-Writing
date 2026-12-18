import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const FORBIDDEN_CLIENT_TOKENS = [
  'GEMINI_API_KEY',
  'SQL_PASSWORD',
  'SQL_HOST',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_WEBHOOK_SECRET',
  'PAYMENT_SECRET_KEY',
  'PAYMENT_WEBHOOK_SECRET',
  'RESEND_API_KEY',
  'ADMIN_BOOTSTRAP_EMAILS',
  'ALERT_WEBHOOK_URL',
  'FIREBASE_SERVICE_ACCOUNT',
];

function collectFiles(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

describe('Client Bundle & Source Security Audit (No Secret Leakage)', () => {
  it('verifies client src/ never references private server secret keys or VITE_ secret vars', () => {
    const clientFiles = collectFiles(path.join(ROOT, 'src'), ['.ts', '.tsx', '.js', '.jsx']).filter(
      // Exclude backend-only folders placed under src/db, src/middleware, src/lib/firebase-admin
      (f) => {
        const rel = path.relative(ROOT, f).replace(/\\/g, '/');
        return (
          !rel.startsWith('src/db/') &&
          !rel.startsWith('src/middleware/') &&
          !rel.endsWith('firebase-admin.ts')
        );
      }
    );

    expect(clientFiles.length).toBeGreaterThan(20);

    const uiDocEnvNames = new Set(['GEMINI_API_KEY', 'TELEGRAM_BOT_TOKEN']);
    const runtimeSecretNames = FORBIDDEN_CLIENT_TOKENS.filter((t) => !uiDocEnvNames.has(t));

    for (const file of clientFiles) {
      const rel = path.relative(ROOT, file).replace(/\\/g, '/');
      const isLocaleCopy = rel.startsWith('src/i18n/locales/');
      const content = fs.readFileSync(file, 'utf8');

      for (const secretName of isLocaleCopy ? runtimeSecretNames : FORBIDDEN_CLIENT_TOKENS) {
        expect(content, `Unexpected reference to ${secretName} in ${file}`).not.toContain(secretName);
      }

      if (isLocaleCopy) {
        expect(content).not.toMatch(/(?:GEMINI_API_KEY|TELEGRAM_BOT_TOKEN)\s*[=:]/);
      }
      expect(content).not.toMatch(/process\.env\./);
      expect(content).not.toMatch(/VITE_GEMINI/i);
      expect(content).not.toMatch(/AIzaSy[0-9A-Za-z_-]{30,}/);
      expect(content).not.toMatch(/dangerouslySetInnerHTML/);
    }
  });

  it('audits built dist/assets JS chunks (if present) for leaked private secrets or tokens', () => {
    const distAssetsDir = path.join(ROOT, 'dist', 'assets');
    if (!fs.existsSync(distAssetsDir)) {
      return; // Skip if dist has not been built yet in isolated CI unit phase
    }
    const jsBundles = collectFiles(distAssetsDir, ['.js']);
    expect(jsBundles.length).toBeGreaterThan(0);

    const firebaseConfigPath = path.join(ROOT, 'firebase-applet-config.json');
    let allowedPublicFirebaseApiKey = '';
    if (fs.existsSync(firebaseConfigPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as { apiKey?: string };
        allowedPublicFirebaseApiKey = parsed.apiKey ?? '';
      } catch {
        allowedPublicFirebaseApiKey = '';
      }
    }

    const uiDocEnvNames = new Set(['GEMINI_API_KEY', 'TELEGRAM_BOT_TOKEN']);
    const forbiddenInBundle = FORBIDDEN_CLIENT_TOKENS.filter((t) => !uiDocEnvNames.has(t));
    for (const bundle of jsBundles) {
      const content = fs.readFileSync(bundle, 'utf8');
      for (const secretName of forbiddenInBundle) {
        expect(content, `Leaked server token ${secretName} inside ${bundle}`).not.toContain(secretName);
      }
      expect(content).not.toMatch(/(?:GEMINI_API_KEY|TELEGRAM_BOT_TOKEN)\s*[=:]/);
      const googleKeys = content.match(/AIzaSy[0-9A-Za-z_-]{30,}/g) ?? [];
      for (const key of googleKeys) {
        expect(
          key,
          `Unexpected non-Firebase Google API key found in client bundle ${bundle}`
        ).toBe(allowedPublicFirebaseApiKey);
      }
      if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.length > 8) {
        expect(content).not.toContain(process.env.GEMINI_API_KEY);
      }
      expect(content).not.toMatch(/-----BEGIN PRIVATE KEY-----/);
    }
  });
});
