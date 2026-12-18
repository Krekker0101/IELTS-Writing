import { authorizedFetch } from './apiFetch';

const FUNNEL_SESSION_KEY = 'ielts_funnel_session_id';
const PENDING_TRIAL_STORAGE_KEY = 'ielts_pending_trial_check';

export interface PendingTrialCheckDraft {
  mode: 'writing' | 'speaking';
  promptText: string;
  text: string;
  createdAt: string;
}

export function getOrCreateFunnelSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(FUNNEL_SESSION_KEY);
    if (existing && existing.length >= 8) return existing;
    const created = `ses_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(FUNNEL_SESSION_KEY, created);
    return created;
  } catch {
    return `ses_${Date.now().toString(36)}`;
  }
}

export async function trackFunnelEvent(
  eventName: 'landing_view' | 'paywall_view',
  options?: {
    source?: string;
    metadata?: Record<string, unknown>;
    oncePerSession?: boolean;
  }
): Promise<void> {
  const once = options?.oncePerSession !== false;
  const dedupeKey = `ielts_funnel_sent_${eventName}`;
  try {
    if (once && window.sessionStorage.getItem(dedupeKey) === '1') {
      return;
    }
    if (once) {
      window.sessionStorage.setItem(dedupeKey, '1');
    }
  } catch {
    // ignore storage errors
  }

  try {
    const sessionId = getOrCreateFunnelSessionId();
    await authorizedFetch('/api/analytics/funnel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventName,
        sessionId,
        source: options?.source ?? 'web',
        metadata: options?.metadata ?? {},
      }),
    });
  } catch {
    // non-blocking telemetry
  }
}

export function savePendingTrialCheckDraft(draft: Omit<PendingTrialCheckDraft, 'createdAt'>): void {
  try {
    const payload: PendingTrialCheckDraft = {
      ...draft,
      createdAt: new Date().toISOString(),
    };
    window.sessionStorage.setItem(PENDING_TRIAL_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function readPendingTrialCheckDraft(): PendingTrialCheckDraft | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_TRIAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingTrialCheckDraft>;
    if (
      (parsed.mode === 'writing' || parsed.mode === 'speaking') &&
      typeof parsed.promptText === 'string' &&
      typeof parsed.text === 'string' &&
      parsed.text.trim().length > 0
    ) {
      return {
        mode: parsed.mode,
        promptText: parsed.promptText,
        text: parsed.text,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
      };
    }
  } catch {
    // ignore malformed draft
  }
  return null;
}

export function clearPendingTrialCheckDraft(): void {
  try {
    window.sessionStorage.removeItem(PENDING_TRIAL_STORAGE_KEY);
  } catch {
    // ignore
  }
}
