import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { notificationLogs, users } from '../../src/db/schema.ts';
import { buildWeeklyProgressReport } from './weeklyReportBuilder.ts';

export type EmailTransportFn = (params: {
  to: string;
  from: string;
  subject: string;
  html: string;
  text: string;
}) => Promise<{ ok: boolean; status: number; reason?: string }>;

const defaultEmailTransport: EmailTransportFn = async ({ to, from, subject, html, text }) => {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const webhookUrl = (process.env.EMAIL_WEBHOOK_URL || '').trim();

  if (resendKey) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to: [to], subject, html, text }),
    });
    return {
      ok: res.ok,
      status: res.status,
      reason: res.ok ? undefined : `Resend HTTP ${res.status}`,
    };
  }

  if (webhookUrl) {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, subject, html, text }),
    });
    return {
      ok: res.ok,
      status: res.status,
      reason: res.ok ? undefined : `Email webhook HTTP ${res.status}`,
    };
  }

  return {
    ok: true,
    status: 202,
    reason: 'RESEND_API_KEY / EMAIL_WEBHOOK_URL not configured — dry-run preview generated.',
  };
};

export function isEmailTransportConfigured(): boolean {
  return Boolean(
    (process.env.RESEND_API_KEY || '').trim() || (process.env.EMAIL_WEBHOOK_URL || '').trim()
  );
}

async function ensureUnsubscribeToken(userId: number, existing?: string | null): Promise<string> {
  if (existing && existing.length >= 16) return existing;
  const token = crypto.randomBytes(24).toString('hex');
  await db
    .update(users)
    .set({ emailUnsubscribeToken: token })
    .where(eq(users.id, userId));
  return token;
}

export async function sendWeeklyEmailDigest(
  userId: number,
  options?: { isTest?: boolean; transport?: EmailTransportFn }
): Promise<{
  ok: boolean;
  sent: boolean;
  dryRun: boolean;
  subject?: string;
  previewText?: string;
  previewHtml?: string;
  reason?: string;
}> {
  const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!u) return { ok: false, sent: false, dryRun: false, reason: 'User not found' };

  if (!u.weeklyEmailOptIn && !options?.isTest) {
    return { ok: true, sent: false, dryRun: true, reason: 'User opted out of weekly email reports' };
  }
  if (!u.email || u.email.endsWith('.local')) {
    return { ok: true, sent: false, dryRun: true, reason: 'No deliverable user email address' };
  }

  const report = await buildWeeklyProgressReport(userId);
  if (!report) return { ok: false, sent: false, dryRun: false, reason: 'Unable to build report' };

  const token = await ensureUnsubscribeToken(userId, u.emailUnsubscribeToken);
  const appUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  const unsubscribeUrl = `${appUrl}/api/notifications/email/unsubscribe?token=${encodeURIComponent(token)}`;

  const lang = report.uiLanguage;
  const subject =
    lang === 'en'
      ? `IELTS Lab Weekly Progress (${report.isoWeek}): ${report.headlineSummary}`
      : `IELTS Lab — Еженедельный отчёт (${report.isoWeek}): ${report.headlineSummary}`;

  const deltaRows = report.criterionDeltas
    .filter((d) => d.currentAvg !== null)
    .map((d) => {
      if (d.previousAvg !== null && d.delta !== null && d.delta !== 0) {
        const sign = d.delta > 0 ? `+${d.delta.toFixed(1)}` : d.delta.toFixed(1);
        return `${d.code}: ${d.previousAvg.toFixed(1)} -> ${d.currentAvg!.toFixed(1)} (${sign})`;
      }
      return `${d.code}: ${d.currentAvg!.toFixed(1)}`;
    });

  const text =
    lang === 'en'
      ? `${report.headlineSummary}\n\nStreak: ${report.streakDays}d | Target: Band ${report.targetBand.toFixed(1)}\nNext task: ${report.todayTaskTitle}\nFocus: ${report.topFocusArea}\n\n${deltaRows.join('\n')}\n\nUnsubscribe: ${unsubscribeUrl}`
      : `${report.headlineSummary}\n\nСерия: ${report.streakDays} дн. | Цель: Band ${report.targetBand.toFixed(1)}\nСледующая задача: ${report.todayTaskTitle}\nФокус: ${report.topFocusArea}\n\n${deltaRows.join('\n')}\n\nОтписаться в один клик: ${unsubscribeUrl}`;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #0f172a; background: #f8fafc;">
      <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px;">
        <h2 style="margin: 0 0 8px 0; color: #0f172a;">IELTS Lab · ${report.isoWeek}</h2>
        <p style="font-size: 16px; font-weight: 600; color: #1d4ed8; margin: 0 0 16px 0;">${report.headlineSummary}</p>
        <p style="font-size: 14px; color: #334155;">
          ${lang === 'en' ? 'Streak' : 'Серия'}: <strong>${report.streakDays}</strong> ·
          ${lang === 'en' ? 'Target' : 'Цель'}: <strong>Band ${report.targetBand.toFixed(1)}</strong>
        </p>
        ${
          deltaRows.length > 0
            ? `<ul style="font-size: 14px; color: #1e293b; padding-left: 20px;">${deltaRows
                .map((row) => `<li>${row}</li>`)
                .join('')}</ul>`
            : ''
        }
        <p style="font-size: 13px; color: #475569; margin-top: 16px;">
          <strong>${lang === 'en' ? 'Next task' : 'Следующая задача'}:</strong> ${report.todayTaskTitle}
        </p>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
        <p style="font-size: 12px; color: #64748b;">
          <a href="${unsubscribeUrl}" style="color: #475569;">${
            lang === 'en' ? 'Unsubscribe from weekly email reports' : 'Отписаться от еженедельных писем'
          }</a>
        </p>
      </div>
    </div>
  `.trim();

  const from = (process.env.EMAIL_FROM || 'IELTS Lab <noreply@ieltslab.app>').trim();
  const configured = isEmailTransportConfigured();
  const transport = options?.transport ?? defaultEmailTransport;
  const result = await transport({ to: u.email, from, subject, html, text });
  const dryRun = !configured && !options?.transport;
  const sent = result.ok && !dryRun;

  if (sent && !options?.isTest) {
    await db
      .update(users)
      .set({ weeklyEmailLastSentWeek: report.isoWeek })
      .where(eq(users.id, userId));
  }

  await db.insert(notificationLogs).values({
    userId,
    channel: 'email',
    notificationType: options?.isTest ? 'test' : 'weekly_report',
    status: sent ? 'sent' : dryRun ? 'dry_run' : 'failed',
    recipient: u.email,
    summary: subject.slice(0, 500),
    createdAt: new Date(),
  });

  return {
    ok: result.ok,
    sent,
    dryRun,
    subject,
    previewText: text,
    previewHtml: html,
    reason: result.reason,
  };
}

export async function unsubscribeEmailByToken(token: string): Promise<{
  ok: boolean;
  uiLanguage: 'ru' | 'en';
}> {
  const clean = token.trim();
  if (!clean) return { ok: false, uiLanguage: 'ru' };

  const [u] = await db
    .select()
    .from(users)
    .where(eq(users.emailUnsubscribeToken, clean))
    .limit(1);
  if (!u) return { ok: false, uiLanguage: 'ru' };

  await db
    .update(users)
    .set({ weeklyEmailOptIn: false, updatedAt: new Date() })
    .where(eq(users.id, u.id));

  await db.insert(notificationLogs).values({
    userId: u.id,
    channel: 'email',
    notificationType: 'weekly_report',
    status: 'unsubscribed',
    recipient: u.email,
    summary: 'Unsubscribed via one-click email link',
    createdAt: new Date(),
  });

  return { ok: true, uiLanguage: u.uiLanguage === 'en' ? 'en' : 'ru' };
}
