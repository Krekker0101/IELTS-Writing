import crypto from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { notificationLogs, users } from '../../src/db/schema.ts';
import { getLocalDatePartsInTimezone, normalizeTimezone } from '../../src/utils/timezone.ts';
import { buildWeeklyProgressReport } from './weeklyReportBuilder.ts';

export type TelegramTransportFn = (params: {
  url: string;
  payload: Record<string, unknown>;
}) => Promise<{ ok: boolean; status: number; body?: unknown }>;

const defaultTelegramTransport: TelegramTransportFn = async ({ url, payload }) => {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body };
};

export function getTelegramBotConfig() {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const botUsername = (process.env.TELEGRAM_BOT_USERNAME || '').replace(/^@/, '').trim();
  const webhookSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  return {
    configured: Boolean(botToken),
    botToken,
    botUsername,
    webhookSecret,
  };
}

export async function generateTelegramLinkToken(userId: number): Promise<{
  code: string;
  expiresAt: string;
  botUsername: string | null;
  deepLinkUrl: string | null;
  configured: boolean;
}> {
  const code = `IELTS-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const expiresAtDate = new Date(Date.now() + 20 * 60 * 1000);
  await db
    .update(users)
    .set({
      telegramLinkCode: code,
      telegramLinkExpiresAt: expiresAtDate,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));

  const cfg = getTelegramBotConfig();
  return {
    code,
    expiresAt: expiresAtDate.toISOString(),
    botUsername: cfg.botUsername || null,
    deepLinkUrl: cfg.botUsername
      ? `https://t.me/${cfg.botUsername}?start=${encodeURIComponent(code)}`
      : null,
    configured: cfg.configured,
  };
}

export async function sendTelegramMessage(params: {
  chatId: string;
  text: string;
  includeUnsubscribeButton?: boolean;
  uiLanguage?: 'ru' | 'en';
  transport?: TelegramTransportFn;
}): Promise<{
  ok: boolean;
  sent: boolean;
  dryRun: boolean;
  reason?: string;
}> {
  const cfg = getTelegramBotConfig();
  const transport = params.transport ?? defaultTelegramTransport;
  const replyMarkup =
    params.includeUnsubscribeButton !== false
      ? {
          inline_keyboard: [
            [
              {
                text:
                  params.uiLanguage === 'en'
                    ? '🔕 Unsubscribe'
                    : '🔕 Отписаться от напоминаний',
                callback_data: 'unsubscribe',
              },
            ],
          ],
        }
      : undefined;

  if (!cfg.configured && !params.transport) {
    return {
      ok: true,
      sent: false,
      dryRun: true,
      reason: 'TELEGRAM_BOT_TOKEN не задан — сообщение сформировано в режиме предпросмотра.',
    };
  }

  const token = cfg.botToken || 'mock-token';
  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  try {
    const out = await transport({
      url,
      payload: {
        chat_id: params.chatId,
        text: params.text,
        parse_mode: 'HTML',
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      },
    });
    return {
      ok: out.ok,
      sent: out.ok,
      dryRun: false,
      reason: out.ok ? undefined : `Telegram HTTP ${out.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      sent: false,
      dryRun: false,
      reason: err instanceof Error ? err.message : 'Telegram request failed',
    };
  }
}

async function logNotificationDelivery(params: {
  userId: number;
  channel: 'telegram' | 'email';
  notificationType: 'daily_plan' | 'streak_warning' | 'weekly_report' | 'test';
  status: 'sent' | 'dry_run' | 'failed' | 'unsubscribed';
  recipient?: string | null;
  summary: string;
}) {
  await db.insert(notificationLogs).values({
    userId: params.userId,
    channel: params.channel,
    notificationType: params.notificationType,
    status: params.status,
    recipient: params.recipient ?? null,
    summary: params.summary.slice(0, 600),
    createdAt: new Date(),
  });
}

export async function formatDailyReminderMessage(userId: number): Promise<{
  text: string;
  uiLanguage: 'ru' | 'en';
  dateIso: string;
} | null> {
  const report = await buildWeeklyProgressReport(userId);
  if (!report) return null;
  const parts = getLocalDatePartsInTimezone(report.timezone);
  const text =
    report.uiLanguage === 'en'
      ? `<b>IELTS Lab — Daily Study Plan</b>\nTarget Band: <b>${report.targetBand.toFixed(1)}</b> · Streak: <b>${report.streakDays}d</b>\n\nToday's task:\n• ${report.todayTaskTitle}\nFocus: ${report.topFocusArea}`
      : `<b>IELTS Lab — Задача на сегодня</b>\nЦель: <b>Band ${report.targetBand.toFixed(1)}</b> · Серия: <b>${report.streakDays} дн.</b>\n\nПлан на сегодня:\n• ${report.todayTaskTitle}\nФокус: ${report.topFocusArea}`;
  return { text, uiLanguage: report.uiLanguage, dateIso: parts.dateIso };
}

export async function formatStreakWarningMessage(userId: number): Promise<{
  text: string;
  uiLanguage: 'ru' | 'en';
  dateIso: string;
} | null> {
  const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!u) return null;
  const lang: 'ru' | 'en' = u.uiLanguage === 'en' ? 'en' : 'ru';
  const parts = getLocalDatePartsInTimezone(u.timezone);
  const text =
    lang === 'en'
      ? `<b>Streak Alert (${u.streakDays} days)</b>\nYour study streak may reset at midnight (${parts.timezone}). Complete 1 quick vocabulary sprint or 5-minute writing draft today to keep it alive!`
      : `<b>Серия (${u.streakDays} дн.) может сгореть!</b>\nДо конца дня по вашему времени (${parts.timezone}) осталось немного. Пройдите быструю тренировку лексики или запишите короткий ответ Speaking, чтобы сохранить серию.`;
  return { text, uiLanguage: lang, dateIso: parts.dateIso };
}

export async function formatWeeklyTelegramMessage(userId: number): Promise<{
  text: string;
  uiLanguage: 'ru' | 'en';
  isoWeek: string;
} | null> {
  const report = await buildWeeklyProgressReport(userId);
  if (!report) return null;

  const lines = report.criterionDeltas
    .filter((d) => d.currentAvg !== null)
    .map((d) => {
      if (d.previousAvg !== null && d.delta !== null && d.delta !== 0) {
        const sign = d.delta > 0 ? `+${d.delta.toFixed(1)}` : d.delta.toFixed(1);
        return `• ${d.code}: ${d.previousAvg.toFixed(1)} → ${d.currentAvg!.toFixed(1)} (${sign})`;
      }
      return `• ${d.code}: ${d.currentAvg!.toFixed(1)}`;
    });

  const text =
    report.uiLanguage === 'en'
      ? `<b>Weekly IELTS Report (${report.isoWeek})</b>\n${report.headlineSummary}\n\nSessions this week: Writing ${report.essaysThisWeek} · Speaking ${report.speakingThisWeek}\n${lines.join('\n') || 'Complete your first graded session next week.'}`
      : `<b>Еженедельный отчёт IELTS (${report.isoWeek})</b>\n${report.headlineSummary}\n\nПрактика за неделю: Writing — ${report.essaysThisWeek} · Speaking — ${report.speakingThisWeek}\n${lines.join('\n') || 'Завершите проверенную сессию, чтобы отслеживать динамику.'}`;

  return { text, uiLanguage: report.uiLanguage, isoWeek: report.isoWeek };
}

export async function sendDailyStudyReminder(
  userId: number,
  options?: { transport?: TelegramTransportFn; forcePreview?: boolean }
) {
  const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!u) return { ok: false, error: 'User not found' };
  const built = await formatDailyReminderMessage(userId);
  if (!built) return { ok: false, error: 'Could not build reminder' };

  if (!u.telegramChatId || !u.telegramEnabled) {
    await logNotificationDelivery({
      userId,
      channel: 'telegram',
      notificationType: 'daily_plan',
      status: 'dry_run',
      summary: built.text,
    });
    return { ok: true, sent: false, dryRun: true, previewText: built.text };
  }

  const res = await sendTelegramMessage({
    chatId: u.telegramChatId,
    text: built.text,
    uiLanguage: built.uiLanguage,
    transport: options?.transport,
  });

  if (res.sent) {
    await db
      .update(users)
      .set({ telegramLastDailySentDate: built.dateIso })
      .where(eq(users.id, userId));
  }

  await logNotificationDelivery({
    userId,
    channel: 'telegram',
    notificationType: 'daily_plan',
    status: res.sent ? 'sent' : res.dryRun ? 'dry_run' : 'failed',
    recipient: u.telegramChatId,
    summary: built.text,
  });

  return { ...res, previewText: built.text };
}

export async function sendStreakBurnWarning(
  userId: number,
  options?: { transport?: TelegramTransportFn }
) {
  const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!u) return { ok: false, error: 'User not found' };
  const built = await formatStreakWarningMessage(userId);
  if (!built) return { ok: false, error: 'Could not build warning' };

  if (!u.telegramChatId || !u.telegramEnabled) {
    await logNotificationDelivery({
      userId,
      channel: 'telegram',
      notificationType: 'streak_warning',
      status: 'dry_run',
      summary: built.text,
    });
    return { ok: true, sent: false, dryRun: true, previewText: built.text };
  }

  const res = await sendTelegramMessage({
    chatId: u.telegramChatId,
    text: built.text,
    uiLanguage: built.uiLanguage,
    transport: options?.transport,
  });

  if (res.sent) {
    await db
      .update(users)
      .set({ telegramLastStreakWarnDate: built.dateIso })
      .where(eq(users.id, userId));
  }

  await logNotificationDelivery({
    userId,
    channel: 'telegram',
    notificationType: 'streak_warning',
    status: res.sent ? 'sent' : res.dryRun ? 'dry_run' : 'failed',
    recipient: u.telegramChatId,
    summary: built.text,
  });

  return { ...res, previewText: built.text };
}

export async function sendWeeklyTelegramReport(
  userId: number,
  options?: { transport?: TelegramTransportFn }
) {
  const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!u) return { ok: false, error: 'User not found' };
  const built = await formatWeeklyTelegramMessage(userId);
  if (!built) return { ok: false, error: 'Could not build report' };

  if (!u.telegramChatId || !u.telegramEnabled) {
    await logNotificationDelivery({
      userId,
      channel: 'telegram',
      notificationType: 'weekly_report',
      status: 'dry_run',
      summary: built.text,
    });
    return { ok: true, sent: false, dryRun: true, previewText: built.text };
  }

  const res = await sendTelegramMessage({
    chatId: u.telegramChatId,
    text: built.text,
    uiLanguage: built.uiLanguage,
    transport: options?.transport,
  });

  if (res.sent) {
    await db
      .update(users)
      .set({ telegramLastWeeklySentWeek: built.isoWeek })
      .where(eq(users.id, userId));
  }

  await logNotificationDelivery({
    userId,
    channel: 'telegram',
    notificationType: 'weekly_report',
    status: res.sent ? 'sent' : res.dryRun ? 'dry_run' : 'failed',
    recipient: u.telegramChatId,
    summary: built.text,
  });

  return { ...res, previewText: built.text };
}

export async function sendTestTelegramReminder(
  userId: number,
  kind: 'daily' | 'streak' | 'weekly' | 'test',
  options?: { transport?: TelegramTransportFn }
) {
  if (kind === 'daily') return sendDailyStudyReminder(userId, options);
  if (kind === 'streak') return sendStreakBurnWarning(userId, options);
  if (kind === 'weekly') return sendWeeklyTelegramReport(userId, options);

  const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!u) return { ok: false, error: 'User not found' };
  const lang: 'ru' | 'en' = u.uiLanguage === 'en' ? 'en' : 'ru';
  const parts = getLocalDatePartsInTimezone(u.timezone);
  const text =
    lang === 'en'
      ? `<b>IELTS Lab — Test Reminder</b>\nConnection active! Reminders will arrive at ${String(u.telegramReminderHour ?? 19).padStart(2, '0')}:00 (${parts.timezone}).`
      : `<b>IELTS Lab — Тестовое напоминание</b>\nСвязь с ботом работает! Ежедневные напоминания настроены на ${String(u.telegramReminderHour ?? 19).padStart(2, '0')}:00 (${parts.timezone}).`;

  const res = u.telegramChatId
    ? await sendTelegramMessage({
        chatId: u.telegramChatId,
        text,
        uiLanguage: lang,
        transport: options?.transport,
      })
    : {
        ok: true,
        sent: false,
        dryRun: true,
        reason: 'Telegram ещё не привязан — сформирован тестовый текст.',
      };

  await logNotificationDelivery({
    userId,
    channel: 'telegram',
    notificationType: 'test',
    status: res.sent ? 'sent' : res.dryRun ? 'dry_run' : 'failed',
    recipient: u.telegramChatId ?? null,
    summary: text,
  });

  return { ...res, previewText: text };
}

export async function handleTelegramWebhook(params: {
  payload: Record<string, unknown>;
  secretHeader?: string | string[] | undefined;
  transport?: TelegramTransportFn;
}): Promise<{ ok: boolean; handled: string; status: number }> {
  const cfg = getTelegramBotConfig();
  const headerSecret = Array.isArray(params.secretHeader)
    ? params.secretHeader[0]
    : params.secretHeader;
  if (cfg.webhookSecret && headerSecret !== cfg.webhookSecret) {
    return { ok: false, handled: 'invalid_secret', status: 401 };
  }

  const update = params.payload ?? {};
  const callbackQuery = update.callback_query as
    | {
        id?: string;
        data?: string;
        from?: { id?: number; username?: string };
        message?: { chat?: { id?: number } };
      }
    | undefined;

  if (callbackQuery?.data === 'unsubscribe') {
    const chatIdNum = callbackQuery.message?.chat?.id ?? callbackQuery.from?.id;
    const chatId = chatIdNum ? String(chatIdNum) : '';
    if (chatId) {
      const [userRow] = await db
        .select()
        .from(users)
        .where(eq(users.telegramChatId, chatId))
        .limit(1);
      if (userRow) {
        await db
          .update(users)
          .set({ telegramEnabled: false, updatedAt: new Date() })
          .where(eq(users.id, userRow.id));
        await logNotificationDelivery({
          userId: userRow.id,
          channel: 'telegram',
          notificationType: 'test',
          status: 'unsubscribed',
          recipient: chatId,
          summary: 'Unsubscribed via Telegram inline button',
        });
        const lang: 'ru' | 'en' = userRow.uiLanguage === 'en' ? 'en' : 'ru';
        await sendTelegramMessage({
          chatId,
          text:
            lang === 'en'
              ? 'You have unsubscribed from IELTS Lab Telegram reminders. You can re-enable them anytime in Settings.'
              : 'Вы отписались от напоминаний IELTS Lab в Telegram. Вы можете снова включить их в разделе Настройки.',
          includeUnsubscribeButton: false,
          transport: params.transport,
        });
      }
    }
    return { ok: true, handled: 'callback_unsubscribe', status: 200 };
  }

  const message = update.message as
    | {
        text?: string;
        chat?: { id?: number };
        from?: { username?: string };
      }
    | undefined;

  const text = (message?.text || '').trim();
  const chatId = message?.chat?.id ? String(message.chat.id) : '';
  const tgUsername = message?.from?.username || null;

  if (!chatId || !text) {
    return { ok: true, handled: 'ignored', status: 200 };
  }

  if (text.startsWith('/start')) {
    const code = text.replace(/^\/start\s*/i, '').trim().toUpperCase();
    if (code) {
      const [matchedUser] = await db
        .select()
        .from(users)
        .where(eq(users.telegramLinkCode, code))
        .limit(1);

      if (
        matchedUser &&
        (!matchedUser.telegramLinkExpiresAt ||
          matchedUser.telegramLinkExpiresAt.getTime() >= Date.now())
      ) {
        await db
          .update(users)
          .set({
            telegramChatId: chatId,
            telegramUsername: tgUsername,
            telegramEnabled: true,
            telegramLinkCode: null,
            telegramLinkExpiresAt: null,
            updatedAt: new Date(),
          })
          .where(eq(users.id, matchedUser.id));

        const lang: 'ru' | 'en' = matchedUser.uiLanguage === 'en' ? 'en' : 'ru';
        await sendTelegramMessage({
          chatId,
          text:
            lang === 'en'
              ? `Account linked! Daily study reminders will be sent at ${String(matchedUser.telegramReminderHour ?? 19).padStart(2, '0')}:00 (${normalizeTimezone(matchedUser.timezone)}).`
              : `Аккаунт привязан! Напоминания будут приходить в ${String(matchedUser.telegramReminderHour ?? 19).padStart(2, '0')}:00 (${normalizeTimezone(matchedUser.timezone)}).`,
          uiLanguage: lang,
          transport: params.transport,
        });
        return { ok: true, handled: 'linked', status: 200 };
      }
    }

    await sendTelegramMessage({
      chatId,
      text: 'Чтобы привязать IELTS Lab, откройте «Настройки → Напоминания» в приложении и нажмите кнопку «Привязать Telegram».',
      includeUnsubscribeButton: false,
      transport: params.transport,
    });
    return { ok: true, handled: 'start_no_code', status: 200 };
  }

  if (text === '/stop' || text === '/unsubscribe') {
    const [u] = await db
      .select()
      .from(users)
      .where(eq(users.telegramChatId, chatId))
      .limit(1);
    if (u) {
      await db
        .update(users)
        .set({ telegramEnabled: false, updatedAt: new Date() })
        .where(eq(users.id, u.id));
    }
    await sendTelegramMessage({
      chatId,
      text: 'Напоминания IELTS Lab отключены. Вы всегда можете включить их обратно в настройках.',
      includeUnsubscribeButton: false,
      transport: params.transport,
    });
    return { ok: true, handled: 'command_unsubscribe', status: 200 };
  }

  return { ok: true, handled: 'noop', status: 200 };
}

export async function getNotificationPreferences(userId: number) {
  const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!u) return null;

  const recentLogs = await db
    .select()
    .from(notificationLogs)
    .where(eq(notificationLogs.userId, userId))
    .orderBy(desc(notificationLogs.createdAt))
    .limit(12);

  const cfg = getTelegramBotConfig();
  return {
    timezone: normalizeTimezone(u.timezone),
    uiLanguage: u.uiLanguage === 'en' ? 'en' : 'ru',
    telegramConnected: Boolean(u.telegramChatId),
    telegramUsername: u.telegramUsername ?? null,
    telegramEnabled: Boolean(u.telegramEnabled),
    telegramReminderHour: typeof u.telegramReminderHour === 'number' ? u.telegramReminderHour : 19,
    telegramBotUsername: cfg.botUsername || null,
    telegramConfigured: cfg.configured,
    weeklyEmailOptIn: Boolean(u.weeklyEmailOptIn),
    recentLogs: recentLogs.map((l) => ({
      id: l.id,
      channel: l.channel,
      notificationType: l.notificationType,
      status: l.status,
      summary: l.summary,
      createdAt: l.createdAt.toISOString(),
    })),
  };
}

export async function updateNotificationPreferences(
  userId: number,
  patch: {
    timezone?: string;
    telegramReminderHour?: number;
    telegramEnabled?: boolean;
    weeklyEmailOptIn?: boolean;
  }
) {
  const updateSet: Partial<typeof users.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (typeof patch.timezone === 'string' && patch.timezone.trim()) {
    updateSet.timezone = normalizeTimezone(patch.timezone);
  }
  if (typeof patch.telegramReminderHour === 'number') {
    updateSet.telegramReminderHour = Math.max(0, Math.min(23, Math.round(patch.telegramReminderHour)));
  }
  if (typeof patch.telegramEnabled === 'boolean') {
    updateSet.telegramEnabled = patch.telegramEnabled;
  }
  if (typeof patch.weeklyEmailOptIn === 'boolean') {
    updateSet.weeklyEmailOptIn = patch.weeklyEmailOptIn;
  }

  await db.update(users).set(updateSet).where(eq(users.id, userId));
  return getNotificationPreferences(userId);
}
