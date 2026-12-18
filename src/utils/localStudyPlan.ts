import type {
  AdaptiveTrainingPlanSummary,
  AiDiagnosticAnalysis,
  IeltsFormat,
  PreferredTimeOfDay,
  SkillBandsMap,
  UserProfile,
  UserStudyPlanState,
} from '../types/ielts';
import type { AppRoute } from '../components/SidebarNav';
import i18n, { getIntlLocale, getUiLanguage } from '../i18n';

export type SkillKey = 'listening' | 'reading' | 'writing' | 'speaking';

export interface SkillBands {
  listening: number;
  reading: number;
  writing: number;
  speaking: number;
}

export interface LocalDeviceStudyProfile {
  deviceId: string;
  registeredAt: string;
  learnerName: string;
  format: IeltsFormat;
  currentBand: number;
  targetBand: number;
  skillBands: SkillBands;
  targetSkillMinimums?: SkillBandsMap;
  preferredTimeOfDay?: PreferredTimeOfDay;
  examDate: string; // YYYY-MM-DD
  dailyGoalMinutes: number;
  taperDaysBeforeExam: 2 | 3;
  restDays: string[]; // English weekday names e.g. ['Sunday']
  completedTasks: Record<string, boolean>;
  dayNotes: Record<string, string>;
  aiAnalysis?: AiDiagnosticAnalysis | null;
  adaptiveFocus?: AdaptiveTrainingPlanSummary | null;
}

export type StudyPlanInput = LocalDeviceStudyProfile | UserStudyPlanState;

export interface SkillRoutineItem {
  skill: SkillKey;
  skillLabel: string;
  shortCode: 'L' | 'R' | 'W' | 'S';
  minutes: number;
  title: string;
  details: string;
  tip: string;
  resourceHint: string;
  siteRoute?: AppRoute;
  siteRouteLabel?: string;
  taskKey: string;
  completed: boolean;
}

export interface FourSkillScheduledDay {
  dayIndex: number; // 1-based from today
  offset: number; // 0 = today
  isoDate: string;
  dateLabel: string;
  fullDateLabel: string;
  weekdayName: string;
  weekdayShortRu: string;
  phase: 'active' | 'taper' | 'exam';
  phaseLabel: string;
  isRestDay: boolean;
  isMockDay: boolean;
  totalMinutes: number;
  projectedBand: number;
  completedCount: number;
  skills: Record<SkillKey, SkillRoutineItem>;
}

const STORAGE_KEY = 'ielts_lab_local_plan_v1';

export function toIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(base: Date, offset: number): Date {
  const copy = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  copy.setDate(copy.getDate() + offset);
  return copy;
}

export function parseIsoDateLocal(iso: string): Date | null {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

export function daysBetweenToday(examDateStr: string): number {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = parseIsoDateLocal(examDateStr);
  if (!target) return 21;
  const diff = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(1, diff);
}

function generateLocalDeviceId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `dev-${crypto.randomUUID().slice(0, 8)}`;
    }
  } catch {
    // ignore
  }
  return `dev-${Math.random().toString(36).slice(2, 10)}`;
}

export function roundHalfBand(val: number): number {
  return Math.round(val * 2) / 2;
}

export function buildStudyPlanStateFromProfile(
  userProfile: UserProfile,
  existing?: UserStudyPlanState | null
): UserStudyPlanState {
  if (existing) {
    return {
      ...existing,
      learnerName: existing.learnerName || userProfile.name || String(i18n.t('home.candidateDefault')),
      format: existing.format || userProfile.format || 'academic',
      currentBand: existing.currentBand || userProfile.currentBand || 6.0,
      targetBand: existing.targetBand || userProfile.targetBand || 7.5,
      skillBands: existing.skillBands ??
        userProfile.skillBands ?? {
          listening: userProfile.currentBand || 6.0,
          reading: userProfile.currentBand || 6.0,
          writing: userProfile.currentBand || 6.0,
          speaking: userProfile.currentBand || 6.0,
        },
      targetSkillMinimums: existing.targetSkillMinimums ??
        userProfile.targetSkillMinimums ?? {
          listening: userProfile.targetBand || 7.5,
          reading: userProfile.targetBand || 7.5,
          writing: userProfile.targetBand || 7.5,
          speaking: userProfile.targetBand || 7.5,
        },
      examDate:
        existing.examDate && /^\d{4}-\d{2}-\d{2}$/.test(existing.examDate)
          ? existing.examDate
          : userProfile.examDate && /^\d{4}-\d{2}-\d{2}$/.test(userProfile.examDate)
          ? userProfile.examDate
          : toIsoDateLocal(addDays(new Date(), 30)),
      dailyGoalMinutes: existing.dailyGoalMinutes || userProfile.dailyGoalMinutes || 60,
      preferredTimeOfDay: existing.preferredTimeOfDay || 'evening',
      taperDaysBeforeExam: existing.taperDaysBeforeExam === 3 ? 3 : 2,
      restDays: Array.isArray(existing.restDays)
        ? existing.restDays
        : userProfile.restDays || ['Sunday'],
      completedTasks: existing.completedTasks ?? {},
      dayNotes: existing.dayNotes ?? {},
      adaptiveFocus: existing.adaptiveFocus ?? null,
    };
  }

  const baseBand = userProfile.currentBand && userProfile.currentBand >= 4 ? userProfile.currentBand : 6.0;
  const target =
    userProfile.targetBand && userProfile.targetBand >= baseBand
      ? userProfile.targetBand
      : Math.max(7.0, baseBand + 0.5);
  const validExam =
    userProfile.examDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(userProfile.examDate) &&
    daysBetweenToday(userProfile.examDate) >= 1
      ? userProfile.examDate
      : toIsoDateLocal(addDays(new Date(), 30));

  return {
    learnerName: userProfile.name || String(i18n.t('home.candidateDefault')),
    format: userProfile.format || 'academic',
    currentBand: baseBand,
    targetBand: target,
    skillBands: userProfile.skillBands ?? {
      listening: baseBand,
      reading: baseBand,
      writing: baseBand,
      speaking: baseBand,
    },
    targetSkillMinimums: userProfile.targetSkillMinimums ?? {
      listening: target,
      reading: target,
      writing: target,
      speaking: target,
    },
    examDate: validExam,
    dailyGoalMinutes: userProfile.dailyGoalMinutes >= 20 ? userProfile.dailyGoalMinutes : 60,
    preferredTimeOfDay: 'evening',
    taperDaysBeforeExam: userProfile.taperDaysBeforeExam === 3 ? 3 : 2,
    restDays: userProfile.restDays?.length ? userProfile.restDays : ['Sunday'],
    completedTasks: {},
    dayNotes: {},
    aiAnalysis: null,
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultLocalPlan(seed?: {
  format?: IeltsFormat;
  currentBand?: number;
  targetBand?: number;
  examDate?: string;
  dailyGoalMinutes?: number;
  taperDaysBeforeExam?: 2 | 3;
  restDays?: string[];
  learnerName?: string;
}): LocalDeviceStudyProfile {
  const baseBand = seed?.currentBand && seed.currentBand >= 4 ? seed.currentBand : 6.0;
  const target =
    seed?.targetBand && seed.targetBand >= baseBand ? seed.targetBand : Math.max(7.0, baseBand + 0.5);
  const defaultExam =
    seed?.examDate && /^\d{4}-\d{2}-\d{2}$/.test(seed.examDate) && daysBetweenToday(seed.examDate) >= 1
      ? seed.examDate
      : toIsoDateLocal(addDays(new Date(), 21));

  return {
    deviceId: generateLocalDeviceId(),
    registeredAt: new Date().toISOString(),
    learnerName: seed?.learnerName?.trim() || String(i18n.t('home.candidateDefault')),
    format: seed?.format ?? 'academic',
    currentBand: baseBand,
    targetBand: target,
    skillBands: {
      listening: baseBand,
      reading: baseBand,
      writing: baseBand,
      speaking: baseBand,
    },
    examDate: defaultExam,
    dailyGoalMinutes:
      seed?.dailyGoalMinutes && seed.dailyGoalMinutes >= 30 ? seed.dailyGoalMinutes : 60,
    taperDaysBeforeExam: seed?.taperDaysBeforeExam === 3 ? 3 : 2,
    restDays: seed?.restDays && seed.restDays.length > 0 ? seed.restDays : ['Sunday'],
    completedTasks: {},
    dayNotes: {},
  };
}

export function loadOrCreateLocalDevicePlan(seed?: {
  format?: IeltsFormat;
  currentBand?: number;
  targetBand?: number;
  examDate?: string;
  dailyGoalMinutes?: number;
  taperDaysBeforeExam?: 2 | 3;
  restDays?: string[];
  learnerName?: string;
}): LocalDeviceStudyProfile {
  if (typeof window === 'undefined') {
    return createDefaultLocalPlan(seed);
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalDeviceStudyProfile>;
      if (parsed && typeof parsed.deviceId === 'string') {
        const fallback = createDefaultLocalPlan(seed);
        const validExamDate =
          parsed.examDate && /^\d{4}-\d{2}-\d{2}$/.test(parsed.examDate) && daysBetweenToday(parsed.examDate) >= 1
            ? parsed.examDate
            : fallback.examDate;

        return {
          ...fallback,
          ...parsed,
          examDate: validExamDate,
          skillBands: {
            ...fallback.skillBands,
            ...(parsed.skillBands ?? {}),
          },
          restDays: Array.isArray(parsed.restDays) ? parsed.restDays : fallback.restDays,
          completedTasks:
            parsed.completedTasks && typeof parsed.completedTasks === 'object'
              ? parsed.completedTasks
              : {},
          dayNotes:
            parsed.dayNotes && typeof parsed.dayNotes === 'object'
              ? parsed.dayNotes
              : {},
        };
      }
    }
  } catch {
    // ignore corrupted localStorage and recreate cleanly
  }

  const created = createDefaultLocalPlan(seed);
  saveLocalDevicePlan(created);
  return created;
}

export function saveLocalDevicePlan(plan: LocalDeviceStudyProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(plan));
  } catch {
    // ignore quota errors
  }
}

export function computeLocalStreakAndXp(plan: Pick<StudyPlanInput, 'completedTasks'>): {
  completedSkillCount: number;
  completedFullDays: number;
  streakDays: number;
  xp: number;
} {
  const completedTasks = plan.completedTasks ?? {};
  const keys = Object.keys(completedTasks).filter((k) => completedTasks[k]);
  const completedSkillCount = keys.length;

  const byDate: Record<string, number> = {};
  for (const k of keys) {
    const [iso] = k.split('::');
    if (iso) byDate[iso] = (byDate[iso] || 0) + 1;
  }

  const completedFullDays = Object.values(byDate).filter((c) => c >= 4).length;

  let streak = 0;
  const now = new Date();
  const todayIso = toIsoDateLocal(now);
  const startOffset = byDate[todayIso] ? 0 : -1;
  for (let i = startOffset; i >= -90; i--) {
    const iso = toIsoDateLocal(addDays(now, i));
    if (byDate[iso] && byDate[iso] > 0) {
      streak++;
    } else {
      break;
    }
  }

  return {
    completedSkillCount,
    completedFullDays,
    streakDays: streak,
    xp: completedSkillCount * 10 + completedFullDays * 20,
  };
}

interface DrillTemplate {
  title: string;
  details: string;
  tip: string;
  resourceHint: string;
  siteRoute?: AppRoute;
  siteRouteLabel?: string;
}

function trLocal(key: string, lng: string, opts?: Record<string, unknown>): string {
  return String(i18n.t(key, { lng, ...opts }));
}

function getListeningDrills(lng: string): DrillTemplate[] {
  const list = i18n.t('studyPlan.localDrills.listening', { lng, returnObjects: true }) as Array<{
    title: string;
    details: string;
    tip: string;
    resourceHint: string;
  }>;
  return Array.isArray(list) ? list : [];
}

function getReadingDrills(format: IeltsFormat, lng: string): DrillTemplate[] {
  const key = format === 'general' ? 'studyPlan.localDrills.readingGeneral' : 'studyPlan.localDrills.readingAcademic';
  const list = i18n.t(key, { lng, returnObjects: true }) as Array<{
    title: string;
    details: string;
    tip: string;
    resourceHint: string;
    cta?: string;
  }>;
  if (!Array.isArray(list)) return [];
  return list.map((item) => ({
    title: item.title,
    details: item.details,
    tip: item.tip,
    resourceHint: item.resourceHint,
    ...(item.cta ? { siteRoute: 'toefl-games' as AppRoute, siteRouteLabel: item.cta } : {}),
  }));
}

function getWritingDrills(format: IeltsFormat, lng: string): DrillTemplate[] {
  const key = format === 'general' ? 'studyPlan.localDrills.writingGeneral' : 'studyPlan.localDrills.writingAcademic';
  const routes: AppRoute[] = ['practice1', 'practice2', 'practice1', 'progress', 'practice2'];
  const list = i18n.t(key, { lng, returnObjects: true }) as Array<{
    title: string;
    details: string;
    tip: string;
    resourceHint: string;
    cta?: string;
  }>;
  if (!Array.isArray(list)) return [];
  return list.map((item, idx) => ({
    title: item.title,
    details: item.details,
    tip: item.tip,
    resourceHint: item.resourceHint,
    siteRoute: routes[idx] ?? 'practice2',
    siteRouteLabel: item.cta,
  }));
}

function getSpeakingDrills(lng: string): DrillTemplate[] {
  const routes: AppRoute[] = ['speaking', 'speaking', 'coach', 'speaking', 'speaking'];
  const list = i18n.t('studyPlan.localDrills.speaking', { lng, returnObjects: true }) as Array<{
    title: string;
    details: string;
    tip: string;
    resourceHint: string;
    cta?: string;
  }>;
  if (!Array.isArray(list)) return [];
  return list.map((item, idx) => ({
    title: item.title,
    details: item.details,
    tip: item.tip,
    resourceHint: item.resourceHint,
    siteRoute: routes[idx] ?? 'speaking',
    siteRouteLabel: item.cta,
  }));
}

export function allocateDailyMinutes(
  totalMinutes: number,
  skillBands: SkillBands,
  targetBand: number,
  targetSkillMinimums?: SkillBandsMap
): Record<SkillKey, number> {
  const effectiveTarget = (k: SkillKey) =>
    Math.max(targetBand, targetSkillMinimums?.[k] ?? targetBand);
  const gaps: Record<SkillKey, number> = {
    listening: Math.max(0.25, effectiveTarget('listening') - skillBands.listening + 0.5),
    reading: Math.max(0.25, effectiveTarget('reading') - skillBands.reading + 0.5),
    writing: Math.max(0.25, effectiveTarget('writing') - skillBands.writing + 0.65),
    speaking: Math.max(0.25, effectiveTarget('speaking') - skillBands.speaking + 0.5),
  };
  const sum = gaps.listening + gaps.reading + gaps.writing + gaps.speaking;

  const raw: Record<SkillKey, number> = {
    listening: Math.max(5, Math.round((totalMinutes * gaps.listening) / sum / 5) * 5),
    reading: Math.max(5, Math.round((totalMinutes * gaps.reading) / sum / 5) * 5),
    writing: Math.max(10, Math.round((totalMinutes * gaps.writing) / sum / 5) * 5),
    speaking: Math.max(5, Math.round((totalMinutes * gaps.speaking) / sum / 5) * 5),
  };

  const diff = totalMinutes - (raw.listening + raw.reading + raw.writing + raw.speaking);
  raw.writing = Math.max(5, raw.writing + diff);
  return raw;
}

function getPhaseLabelForOffset(
  offset: number,
  plan: StudyPlanInput,
  isMockDay: boolean,
  lng: string
): string {
  if (isMockDay) return trLocal('studyPlan.phaseMock', lng);
  const phases = plan.aiAnalysis?.personalizedPhases;
  if (phases && phases.length > 0) {
    let acc = 0;
    for (const ph of phases) {
      acc += Math.max(1, ph.durationDays);
      if (offset < acc) {
        return trLocal('studyPlan.phaseNum', lng, {
          num: ph.phaseNumber,
          title: ph.title.replace(/^(?:Фаза|Phase)\s*\d+\s*[·:-]?\s*/i, '').slice(0, 28),
        });
      }
    }
  }
  return trLocal('studyPlan.phaseActive', lng);
}

export function buildFourSkillSchedule(
  plan: StudyPlanInput,
  maxDaysLimit = 90
): FourSkillScheduledDay[] {
  const lng = getUiLanguage();
  const intlLocale = getIntlLocale(lng);
  const sp = (k: string, opts?: Record<string, unknown>) =>
    trLocal(`studyPlan.localDrills.special.${k}`, lng, opts);

  const now = new Date();
  const totalDaysToExam = daysBetweenToday(plan.examDate);
  const taperDays = plan.taperDaysBeforeExam === 3 ? 3 : 2;
  const activeDaysTotal = Math.max(1, totalDaysToExam - taperDays);
  const displayLimit = Math.min(totalDaysToExam, maxDaysLimit);

  const listeningDrills = getListeningDrills(lng);
  const readingDrills = getReadingDrills(plan.format, lng);
  const writingDrills = getWritingDrills(plan.format, lng);
  const speakingDrills = getSpeakingDrills(lng);
  const bandGap = Math.max(0, plan.targetBand - plan.currentBand);

  const adaptiveFocus = plan.adaptiveFocus;
  const aiSplit = plan.aiAnalysis?.dailyMinuteSplit;
  const aiSplitSum = aiSplit
    ? aiSplit.listening + aiSplit.reading + aiSplit.writing + aiSplit.speaking
    : 0;

  const computeAllocForPlan = (): Record<SkillKey, number> => {
    if (adaptiveFocus && adaptiveFocus.dailySkillFocus?.length === 4) {
      const map: Record<SkillKey, number> = {
        listening: 15,
        reading: 15,
        writing: 20,
        speaking: 10,
      };
      let rawSum = 0;
      for (const item of adaptiveFocus.dailySkillFocus) {
        map[item.skill] = item.allocatedMinutes;
        rawSum += item.allocatedMinutes;
      }
      if (Math.abs(rawSum - plan.dailyGoalMinutes) <= 5) {
        return map;
      }
      if (rawSum > 0) {
        const scale = plan.dailyGoalMinutes / rawSum;
        const scaled: Record<SkillKey, number> = {
          listening: Math.max(5, Math.round((map.listening * scale) / 5) * 5),
          reading: Math.max(5, Math.round((map.reading * scale) / 5) * 5),
          writing: Math.max(10, Math.round((map.writing * scale) / 5) * 5),
          speaking: Math.max(5, Math.round((map.speaking * scale) / 5) * 5),
        };
        const diff =
          plan.dailyGoalMinutes -
          (scaled.listening + scaled.reading + scaled.writing + scaled.speaking);
        scaled.writing = Math.max(5, scaled.writing + diff);
        return scaled;
      }
    }

    if (aiSplit && aiSplitSum > 0) {
      if (Math.abs(aiSplitSum - plan.dailyGoalMinutes) <= 5) {
        return { ...aiSplit };
      }
      const scale = plan.dailyGoalMinutes / aiSplitSum;
      const scaled: Record<SkillKey, number> = {
        listening: Math.max(5, Math.round((aiSplit.listening * scale) / 5) * 5),
        reading: Math.max(5, Math.round((aiSplit.reading * scale) / 5) * 5),
        writing: Math.max(10, Math.round((aiSplit.writing * scale) / 5) * 5),
        speaking: Math.max(5, Math.round((aiSplit.speaking * scale) / 5) * 5),
      };
      const diff =
        plan.dailyGoalMinutes -
        (scaled.listening + scaled.reading + scaled.writing + scaled.speaking);
      scaled.writing = Math.max(5, scaled.writing + diff);
      return scaled;
    }
    return allocateDailyMinutes(
      plan.dailyGoalMinutes,
      plan.skillBands,
      plan.targetBand,
      plan.targetSkillMinimums
    );
  };

  const days: FourSkillScheduledDay[] = [];

  for (let offset = 0; offset <= displayLimit; offset++) {
    const dateObj = addDays(now, offset);
    const isoDate = toIsoDateLocal(dateObj);
    const weekdayName = dateObj.toLocaleDateString('en-US', { weekday: 'long' });
    const weekdayShortRu = dateObj.toLocaleDateString(intlLocale, { weekday: 'short' });
    const dateLabel = dateObj.toLocaleDateString(intlLocale, {
      day: '2-digit',
      month: 'short',
    });
    const fullDateLabel = dateObj.toLocaleDateString(intlLocale, {
      day: 'numeric',
      month: 'long',
      weekday: 'long',
    });

    const daysRemaining = totalDaysToExam - offset;
    const isRestDay = plan.restDays.includes(weekdayName);

    const makeItem = (
      skill: SkillKey,
      skillLabel: string,
      shortCode: 'L' | 'R' | 'W' | 'S',
      minutes: number,
      tpl: DrillTemplate
    ): SkillRoutineItem => {
      const taskKey = `${isoDate}::${skill}`;
      return {
        skill,
        skillLabel,
        shortCode,
        minutes,
        title: tpl.title,
        details: tpl.details,
        tip: tpl.tip,
        resourceHint: tpl.resourceHint,
        siteRoute: tpl.siteRoute,
        siteRouteLabel: tpl.siteRouteLabel,
        taskKey,
        completed: Boolean(plan.completedTasks?.[taskKey]),
      };
    };

    // 1. EXAM DAY
    if (daysRemaining === 0) {
      const skills: Record<SkillKey, SkillRoutineItem> = {
        listening: makeItem('listening', 'Listening', 'L', 5, {
          title: sp('examListeningTitle'),
          details: sp('examListeningDetails'),
          tip: sp('examListeningTip'),
          resourceHint: sp('examListeningHint'),
        }),
        reading: makeItem('reading', 'Reading', 'R', 5, {
          title: sp('examReadingTitle'),
          details: sp('examReadingDetails'),
          tip: sp('examReadingTip'),
          resourceHint: sp('examReadingHint'),
        }),
        writing: makeItem('writing', 'Writing', 'W', 5, {
          title: sp('examWritingTitle'),
          details: sp(plan.format === 'academic' ? 'examWritingDetailsAc' : 'examWritingDetailsGt'),
          tip: sp('examWritingTip'),
          resourceHint: sp('examWritingHint'),
        }),
        speaking: makeItem('speaking', 'Speaking', 'S', 5, {
          title: sp('examSpeakingTitle'),
          details: sp('examSpeakingDetails'),
          tip: sp('examSpeakingTip'),
          resourceHint: sp('examSpeakingHint'),
          siteRoute: 'coach',
          siteRouteLabel: sp('examSpeakingCta'),
        }),
      };

      const completedCount = Object.values(skills).filter((s) => s.completed).length;
      days.push({
        dayIndex: offset + 1,
        offset,
        isoDate,
        dateLabel,
        fullDateLabel,
        weekdayName,
        weekdayShortRu,
        phase: 'exam',
        phaseLabel: trLocal('studyPlan.phaseExam', lng),
        isRestDay: false,
        isMockDay: true,
        totalMinutes: 20,
        projectedBand: plan.targetBand,
        completedCount,
        skills,
      });
      continue;
    }

    // 2. PRE-EXAM TAPER DAYS
    if (daysRemaining <= taperDays) {
      const taperStep = taperDays - daysRemaining + 1;
      const isLastDayBeforeExam = daysRemaining === 1;
      const skills: Record<SkillKey, SkillRoutineItem> = {
        listening: makeItem('listening', 'Listening', 'L', 10, {
          title: sp(isLastDayBeforeExam ? 'taperListeningLast' : 'taperListeningPrev'),
          details: sp(isLastDayBeforeExam ? 'taperListeningLastDet' : 'taperListeningPrevDet'),
          tip: sp('taperListeningTip'),
          resourceHint: sp('taperListeningHint'),
        }),
        reading: makeItem('reading', 'Reading', 'R', 10, {
          title: sp(isLastDayBeforeExam ? 'taperReadingLast' : 'taperReadingPrev'),
          details: sp(isLastDayBeforeExam ? 'taperReadingLastDet' : 'taperReadingPrevDet'),
          tip: sp('taperReadingTip'),
          resourceHint: sp('taperReadingHint'),
        }),
        writing: makeItem('writing', 'Writing', 'W', 10, {
          title: sp(taperStep === 1 ? 'taperWritingTitle1' : 'taperWritingTitle2'),
          details: sp(taperStep === 1 ? 'taperWritingDet1' : 'taperWritingDet2'),
          tip: sp('taperWritingTip'),
          resourceHint: sp('taperWritingHint'),
          siteRoute: 'progress',
          siteRouteLabel: sp('taperWritingCta'),
        }),
        speaking: makeItem('speaking', 'Speaking', 'S', 10, {
          title: sp('taperSpeakingTitle'),
          details: sp('taperSpeakingDet'),
          tip: sp('taperSpeakingTip'),
          resourceHint: sp('taperSpeakingHint'),
          siteRoute: 'coach',
          siteRouteLabel: sp('taperSpeakingCta'),
        }),
      };

      const completedCount = Object.values(skills).filter((s) => s.completed).length;
      days.push({
        dayIndex: offset + 1,
        offset,
        isoDate,
        dateLabel,
        fullDateLabel,
        weekdayName,
        weekdayShortRu,
        phase: 'taper',
        phaseLabel: trLocal('studyPlan.phaseTaper', lng, { days: daysRemaining }),
        isRestDay: false,
        isMockDay: false,
        totalMinutes: 40,
        projectedBand: plan.targetBand,
        completedCount,
        skills,
      });
      continue;
    }

    // 3. REST / RECOVERY DAY
    if (isRestDay) {
      const skills: Record<SkillKey, SkillRoutineItem> = {
        listening: makeItem('listening', 'Listening', 'L', 10, {
          title: sp('restListeningTitle'),
          details: sp('restListeningDet'),
          tip: sp('restListeningTip'),
          resourceHint: sp('restListeningHint'),
        }),
        reading: makeItem('reading', 'Reading', 'R', 5, {
          title: sp('restReadingTitle'),
          details: sp('restReadingDet'),
          tip: sp('restReadingTip'),
          resourceHint: sp('restReadingHint'),
        }),
        writing: makeItem('writing', 'Writing', 'W', 5, {
          title: sp('restWritingTitle'),
          details: sp('restWritingDet'),
          tip: sp('restWritingTip'),
          resourceHint: sp('restWritingHint'),
          siteRoute: 'progress',
          siteRouteLabel: sp('restWritingCta'),
        }),
        speaking: makeItem('speaking', 'Speaking', 'S', 5, {
          title: sp('restSpeakingTitle'),
          details: sp('restSpeakingDet'),
          tip: sp('restSpeakingTip'),
          resourceHint: sp('restSpeakingHint'),
          siteRoute: 'coach',
          siteRouteLabel: sp('restSpeakingCta'),
        }),
      };

      const completedCount = Object.values(skills).filter((s) => s.completed).length;
      const progressRatio = Math.min(1, (offset + 1) / activeDaysTotal);
      days.push({
        dayIndex: offset + 1,
        offset,
        isoDate,
        dateLabel,
        fullDateLabel,
        weekdayName,
        weekdayShortRu,
        phase: 'active',
        phaseLabel: trLocal('studyPlan.phaseRest', lng),
        isRestDay: true,
        isMockDay: false,
        totalMinutes: 25,
        projectedBand: roundHalfBand(plan.currentBand + bandGap * progressRatio),
        completedCount,
        skills,
      });
      continue;
    }

    // 4. ACTIVE TRAINING DAY
    const alloc = computeAllocForPlan();
    const isMockDay = offset > 0 && (offset + 1) % 7 === 0 && plan.dailyGoalMinutes >= 60;

    const lDrill = isMockDay
      ? listeningDrills[4]
      : listeningDrills[offset % Math.max(1, listeningDrills.length - 1)];

    let rDrill = isMockDay
      ? readingDrills[4]
      : readingDrills[offset % Math.max(1, readingDrills.length - 1)];
    let wDrill: DrillTemplate = isMockDay
      ? {
          title: sp('mockWritingTitle'),
          details: sp(plan.format === 'academic' ? 'mockWritingDetAc' : 'mockWritingDetGt'),
          tip: sp('mockWritingTip'),
          resourceHint: sp('mockWritingHint'),
          siteRoute: 'mock' as AppRoute,
          siteRouteLabel: sp('mockWritingCta'),
        }
      : writingDrills[offset % Math.max(1, writingDrills.length)];
    let sDrill: DrillTemplate = isMockDay
      ? {
          title: sp('mockSpeakingTitle'),
          details: sp('mockSpeakingDet'),
          tip: sp('mockSpeakingTip'),
          resourceHint: sp('mockSpeakingHint'),
          siteRoute: 'speaking' as AppRoute,
          siteRouteLabel: sp('mockSpeakingCta'),
        }
      : speakingDrills[offset % Math.max(1, speakingDrills.length)];

    if (!isMockDay && adaptiveFocus && (offset === 0 || offset % 2 === 0)) {
      const topErr = adaptiveFocus.topErrorTrends?.[0];
      const adaptiveWriting = adaptiveFocus.priorityTodayDrills?.find((d) => d.skill === 'writing');
      const adaptiveSpeaking = adaptiveFocus.priorityTodayDrills?.find((d) => d.skill === 'speaking');

      if (offset === 0 && topErr && (topErr.category === 'Vocabulary' || topErr.category === 'Collocations')) {
        rDrill = {
          title: sp('adaptiveLexisTitle', { rule: topErr.subRule }),
          details: sp('adaptiveLexisDet', { count: topErr.occurrences }),
          tip: sp('adaptiveLexisTip'),
          resourceHint: sp('adaptiveLexisHint'),
          siteRoute: (topErr.recommendedRoute as AppRoute) || 'toefl-games',
          siteRouteLabel: sp('adaptiveLexisCta'),
        };
      }
      if (adaptiveWriting && offset === 0) {
        wDrill = {
          title: adaptiveWriting.title,
          details: adaptiveWriting.details,
          tip: topErr
            ? sp('adaptiveWritingTipRule', {
                rule: topErr.subRule,
                per1000: topErr.normalizedPer1000Words,
              })
            : sp('adaptiveWritingTipDefault'),
          resourceHint: sp('adaptiveDayHint'),
          siteRoute: (adaptiveWriting.targetRoute as AppRoute) || 'practice2',
          siteRouteLabel: sp('adaptiveWritingCta'),
        };
      }
      if (adaptiveSpeaking && offset === 0) {
        sDrill = {
          title: adaptiveSpeaking.title,
          details: adaptiveSpeaking.details,
          tip: sp('adaptiveSpeakingTip'),
          resourceHint: sp('adaptiveDayHint'),
          siteRoute: (adaptiveSpeaking.targetRoute as AppRoute) || 'speaking',
          siteRouteLabel: sp('adaptiveSpeakingCta'),
        };
      }
    }

    const skills: Record<SkillKey, SkillRoutineItem> = {
      listening: makeItem('listening', 'Listening', 'L', alloc.listening, lDrill),
      reading: makeItem('reading', 'Reading', 'R', alloc.reading, rDrill),
      writing: makeItem('writing', 'Writing', 'W', alloc.writing, wDrill),
      speaking: makeItem('speaking', 'Speaking', 'S', alloc.speaking, sDrill),
    };

    const completedCount = Object.values(skills).filter((s) => s.completed).length;
    const progressRatio = Math.min(1, (offset + 1) / activeDaysTotal);

    days.push({
      dayIndex: offset + 1,
      offset,
      isoDate,
      dateLabel,
      fullDateLabel,
      weekdayName,
      weekdayShortRu,
      phase: 'active',
      phaseLabel: getPhaseLabelForOffset(offset, plan, isMockDay, lng),
      isRestDay: false,
      isMockDay,
      totalMinutes: alloc.listening + alloc.reading + alloc.writing + alloc.speaking,
      projectedBand: roundHalfBand(plan.currentBand + bandGap * progressRatio),
      completedCount,
      skills,
    });
  }

  return days;
}
