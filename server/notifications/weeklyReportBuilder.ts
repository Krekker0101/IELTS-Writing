import { desc, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  essayScores,
  mistakes,
  speakingScores,
  studyPlans,
  users,
} from '../../src/db/schema.ts';
import { getLocalDatePartsInTimezone, normalizeTimezone } from '../../src/utils/timezone.ts';

export interface CriterionProgressItem {
  code: 'Overall' | 'TR/TA' | 'CC' | 'LR' | 'GRA' | 'FC' | 'P';
  previousAvg: number | null;
  currentAvg: number | null;
  delta: number | null;
  improved: boolean;
}

export interface ScoreSampleRow {
  createdAt: Date | string;
  overall: number;
  trTa?: number | null;
  cc?: number | null;
  lr?: number | null;
  gra?: number | null;
  fc?: number | null;
  p?: number | null;
}

export interface WeeklyProgressDigest {
  uiLanguage: 'ru' | 'en';
  timezone: string;
  isoWeek: string;
  streakDays: number;
  targetBand: number;
  todayTaskTitle: string;
  topFocusArea: string;
  criterionDeltas: CriterionProgressItem[];
  headlineSummary: string;
  essaysThisWeek: number;
  speakingThisWeek: number;
}

function roundHalf(n: number): number {
  return Math.round(n * 2) / 2;
}

function avgOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Number(mean.toFixed(1));
}

export function computeCriterionDeltaReport(params: {
  essayRows: ScoreSampleRow[];
  speakingRows: ScoreSampleRow[];
  now?: Date;
  uiLanguage?: 'ru' | 'en';
}): {
  criterionDeltas: CriterionProgressItem[];
  essaysThisWeek: number;
  speakingThisWeek: number;
  headlineSummary: string;
} {
  const nowMs = (params.now ?? new Date()).getTime();
  const oneWeekAgoMs = nowMs - 7 * 86_400_000;
  const twoWeeksAgoMs = nowMs - 14 * 86_400_000;
  const lang = params.uiLanguage === 'en' ? 'en' : 'ru';

  const toMs = (d: Date | string) => (d instanceof Date ? d.getTime() : Date.parse(String(d)));

  const essaysCur = params.essayRows.filter((r) => {
    const t = toMs(r.createdAt);
    return t >= oneWeekAgoMs && t <= nowMs;
  });
  const essaysPrev = params.essayRows.filter((r) => {
    const t = toMs(r.createdAt);
    return t >= twoWeeksAgoMs && t < oneWeekAgoMs;
  });

  const spkCur = params.speakingRows.filter((r) => {
    const t = toMs(r.createdAt);
    return t >= oneWeekAgoMs && t <= nowMs;
  });
  const spkPrev = params.speakingRows.filter((r) => {
    const t = toMs(r.createdAt);
    return t >= twoWeeksAgoMs && t < oneWeekAgoMs;
  });

  const collect = (
    curRows: ScoreSampleRow[],
    prevRows: ScoreSampleRow[],
    getter: (r: ScoreSampleRow) => number | null | undefined
  ) => {
    const curVals = curRows.map(getter).filter((v): v is number => typeof v === 'number' && v > 0);
    const prevVals = prevRows.map(getter).filter((v): v is number => typeof v === 'number' && v > 0);
    const currentAvg = avgOrNull(curVals);
    const previousAvg = avgOrNull(prevVals);
    const delta =
      currentAvg !== null && previousAvg !== null
        ? Number((currentAvg - previousAvg).toFixed(1))
        : null;
    return {
      previousAvg,
      currentAvg,
      delta,
      improved: delta !== null && delta > 0,
    };
  };

  const mergedCur = [...essaysCur, ...spkCur];
  const mergedPrev = [...essaysPrev, ...spkPrev];

  const criterionDeltas: CriterionProgressItem[] = [
    {
      code: 'CC',
      ...collect(essaysCur, essaysPrev, (r) => r.cc),
    },
    {
      code: 'TR/TA',
      ...collect(essaysCur, essaysPrev, (r) => r.trTa),
    },
    {
      code: 'LR',
      ...collect(mergedCur, mergedPrev, (r) => r.lr),
    },
    {
      code: 'GRA',
      ...collect(mergedCur, mergedPrev, (r) => r.gra),
    },
    {
      code: 'FC',
      ...collect(spkCur, spkPrev, (r) => r.fc),
    },
    {
      code: 'P',
      ...collect(spkCur, spkPrev, (r) => r.p),
    },
    {
      code: 'Overall',
      ...collect(mergedCur, mergedPrev, (r) => r.overall),
    },
  ];

  const bestImproved = criterionDeltas
    .filter((c) => c.delta !== null && c.delta > 0 && c.previousAvg !== null && c.currentAvg !== null)
    .sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0))[0];

  let headlineSummary = '';
  if (bestImproved && bestImproved.previousAvg !== null && bestImproved.currentAvg !== null) {
    const prevStr = roundHalf(bestImproved.previousAvg).toFixed(1);
    const curStr = roundHalf(bestImproved.currentAvg).toFixed(1);
    headlineSummary =
      lang === 'en'
        ? `${bestImproved.code} improved from ${prevStr} to ${curStr} (+${bestImproved.delta?.toFixed(1)})`
        : `${bestImproved.code} вырос с ${prevStr} до ${curStr} (+${bestImproved.delta?.toFixed(1)})`;
  } else {
    const latestMetric = criterionDeltas.find((c) => c.currentAvg !== null);
    if (latestMetric && latestMetric.currentAvg !== null) {
      headlineSummary =
        lang === 'en'
          ? `Current weekly average ${latestMetric.code}: ${latestMetric.currentAvg.toFixed(1)}`
          : `Средний результат за неделю (${latestMetric.code}): ${latestMetric.currentAvg.toFixed(1)}`;
    } else {
      headlineSummary =
        lang === 'en'
          ? 'Complete 1 essay or Speaking session this week to unlock criterion delta tracking.'
          : 'Сдайте 1 эссе или Speaking-сессию на этой неделе, чтобы увидеть динамику по критериям.';
    }
  }

  return {
    criterionDeltas,
    essaysThisWeek: essaysCur.length,
    speakingThisWeek: spkCur.length,
    headlineSummary,
  };
}

export async function buildWeeklyProgressReport(
  userId: number,
  now: Date = new Date()
): Promise<WeeklyProgressDigest | null> {
  const [userRow] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!userRow) return null;

  const uiLanguage: 'ru' | 'en' = userRow.uiLanguage === 'en' ? 'en' : 'ru';
  const timezone = normalizeTimezone(userRow.timezone);
  const localParts = getLocalDatePartsInTimezone(timezone, now);

  const [essayRows, speakingRows, planRows, mistakeRows] = await Promise.all([
    db
      .select({
        createdAt: essayScores.createdAt,
        overall: essayScores.overall,
        trTa: essayScores.trTa,
        cc: essayScores.cc,
        lr: essayScores.lr,
        gra: essayScores.gra,
      })
      .from(essayScores)
      .where(eq(essayScores.userId, userId))
      .orderBy(desc(essayScores.createdAt))
      .limit(80),
    db
      .select({
        createdAt: speakingScores.createdAt,
        overall: speakingScores.overall,
        fc: speakingScores.fc,
        lr: speakingScores.lr,
        gra: speakingScores.gra,
        p: speakingScores.p,
      })
      .from(speakingScores)
      .where(eq(speakingScores.userId, userId))
      .orderBy(desc(speakingScores.createdAt))
      .limit(80),
    db.select().from(studyPlans).where(eq(studyPlans.userId, userId)).limit(1),
    db
      .select({
        category: mistakes.category,
        subRule: mistakes.subRule,
      })
      .from(mistakes)
      .where(eq(mistakes.userId, userId))
      .orderBy(desc(mistakes.createdAt))
      .limit(15),
  ]);

  const { criterionDeltas, essaysThisWeek, speakingThisWeek, headlineSummary } =
    computeCriterionDeltaReport({
      essayRows,
      speakingRows,
      now,
      uiLanguage,
    });

  const planCfg = (planRows[0]?.planConfig ?? {}) as {
    adaptiveFocus?: { nextDrillTitle?: string; primaryWeaknessLabel?: string };
    aiAnalysis?: {
      personalizedPhases?: Array<{ keyDrills?: Array<{ title?: string }> }>;
    };
  };

  const todayTaskTitle =
    planCfg.adaptiveFocus?.nextDrillTitle ||
    planCfg.aiAnalysis?.personalizedPhases?.[0]?.keyDrills?.[0]?.title ||
    (uiLanguage === 'en'
      ? 'Complete 1 IELTS Writing Task 2 or 15 min Speaking practice'
      : 'Выполните 1 тренировку IELTS Writing Task 2 или 15 мин Speaking');

  const topFocusArea =
    planCfg.adaptiveFocus?.primaryWeaknessLabel ||
    (mistakeRows[0] ? `${mistakeRows[0].category}: ${mistakeRows[0].subRule}` : '') ||
    (uiLanguage === 'en' ? 'Cohesion & Academic Vocabulary' : 'Связность (CC) и академическая лексика (LR)');

  return {
    uiLanguage,
    timezone,
    isoWeek: localParts.isoWeek,
    streakDays: userRow.streakDays || 0,
    targetBand: userRow.targetBand || 7.5,
    todayTaskTitle,
    topFocusArea,
    criterionDeltas,
    headlineSummary,
    essaysThisWeek,
    speakingThisWeek,
  };
}
