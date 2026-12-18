/**
 * Shared timezone utilities usable safely in both browser and Node.js server.
 * Ensures learning streaks, daily goals, and Telegram/email reminders evaluate
 * against the user's configured IANA timezone rather than raw server UTC.
 */

export interface TimezoneOption {
  id: string;
  labelRu: string;
  labelEn: string;
}

export const DEFAULT_USER_TIMEZONE = 'Asia/Dushanbe';

export const COMMON_TIMEZONES: TimezoneOption[] = [
  { id: 'Asia/Dushanbe', labelRu: 'Душанбе (UTC+5)', labelEn: 'Dushanbe (UTC+5)' },
  { id: 'Asia/Tashkent', labelRu: 'Ташкент (UTC+5)', labelEn: 'Tashkent (UTC+5)' },
  { id: 'Asia/Almaty', labelRu: 'Алматы / Астана (UTC+5)', labelEn: 'Almaty / Astana (UTC+5)' },
  { id: 'Asia/Bishkek', labelRu: 'Бишкек (UTC+6)', labelEn: 'Bishkek (UTC+6)' },
  { id: 'Europe/Moscow', labelRu: 'Москва (UTC+3)', labelEn: 'Moscow (UTC+3)' },
  { id: 'Asia/Dubai', labelRu: 'Дубай (UTC+4)', labelEn: 'Dubai (UTC+4)' },
  { id: 'Europe/Istanbul', labelRu: 'Стамбул (UTC+3)', labelEn: 'Istanbul (UTC+3)' },
  { id: 'Europe/London', labelRu: 'Лондон (UTC+0/+1)', labelEn: 'London (UTC+0/+1)' },
  { id: 'Europe/Berlin', labelRu: 'Берлин (UTC+1/+2)', labelEn: 'Berlin (UTC+1/+2)' },
  { id: 'Asia/Singapore', labelRu: 'Сингапур (UTC+8)', labelEn: 'Singapore (UTC+8)' },
  { id: 'America/New_York', labelRu: 'Нью-Йорк (UTC-5/-4)', labelEn: 'New York (UTC-5/-4)' },
  { id: 'UTC', labelRu: 'UTC (Всемирное время)', labelEn: 'UTC (Coordinated Universal Time)' },
];

export function normalizeTimezone(raw?: string | null): string {
  const candidate = typeof raw === 'string' ? raw.trim() : '';
  if (!candidate) return DEFAULT_USER_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return DEFAULT_USER_TIMEZONE;
  }
}

export function detectBrowserTimezone(): string {
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function') {
      const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (resolved) return normalizeTimezone(resolved);
    }
  } catch {
    // ignore
  }
  return DEFAULT_USER_TIMEZONE;
}

export function getIsoWeekFromDateParts(year: number, month: number, day: number): string {
  const d = new Date(Date.UTC(year, month - 1, day));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getLocalDatePartsInTimezone(
  timezone?: string | null,
  referenceDate: Date = new Date()
): {
  timezone: string;
  dateIso: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekdayIndex: number; // 0 = Sunday .. 6 = Saturday
  weekdayEn: string;
  isoWeek: string;
} {
  const tz = normalizeTimezone(timezone);
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });

  const parts = fmt.formatToParts(referenceDate);
  const getNum = (type: string, fallback: number): number => {
    const raw = parts.find((p) => p.type === type)?.value;
    const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN;
    return Number.isFinite(parsed) ? parsed : fallback;
  };

  const year = getNum('year', referenceDate.getUTCFullYear());
  const month = getNum('month', referenceDate.getUTCMonth() + 1);
  const day = getNum('day', referenceDate.getUTCDate());
  let hour = getNum('hour', referenceDate.getUTCHours());
  if (hour === 24) hour = 0;
  const minute = getNum('minute', referenceDate.getUTCMinutes());

  const weekdayShort = (parts.find((p) => p.type === 'weekday')?.value || 'Sun').slice(0, 3);
  const WEEKDAY_MAP: Record<string, { index: number; full: string }> = {
    Sun: { index: 0, full: 'Sunday' },
    Mon: { index: 1, full: 'Monday' },
    Tue: { index: 2, full: 'Tuesday' },
    Wed: { index: 3, full: 'Wednesday' },
    Thu: { index: 4, full: 'Thursday' },
    Fri: { index: 5, full: 'Friday' },
    Sat: { index: 6, full: 'Saturday' },
  };
  const wd = WEEKDAY_MAP[weekdayShort] ?? { index: 0, full: 'Sunday' };

  const dateIso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(
    day
  ).padStart(2, '0')}`;

  return {
    timezone: tz,
    dateIso,
    year,
    month,
    day,
    hour,
    minute,
    weekdayIndex: wd.index,
    weekdayEn: wd.full,
    isoWeek: getIsoWeekFromDateParts(year, month, day),
  };
}

export function getUserLocalDateIso(timezone?: string | null, referenceDate: Date = new Date()): string {
  return getLocalDatePartsInTimezone(timezone, referenceDate).dateIso;
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}
