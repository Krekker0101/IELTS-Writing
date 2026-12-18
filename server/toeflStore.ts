import fs from 'fs';
import path from 'path';
import type {
  ToeflActiveSession,
  ToeflMission,
  ToeflPlayerProgress,
  ToeflThemeId,
  ToeflWordRecord,
} from '../src/types/toefl.ts';
import { TOEFL_REGIONS, TOEFL_WORDS } from './toeflData/index.ts';
import { getLocalDatePartsInTimezone } from '../src/utils/timezone.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const VOCAB_FILE = path.join(DATA_DIR, 'toefl_vocab.json');
const PROGRESS_FILE = path.join(DATA_DIR, 'toefl_progress.json');

export interface ToeflProgressDb {
  player: ToeflPlayerProgress;
  sessions: Record<string, ToeflActiveSession>;
}

export function getTodayDateStr(date = new Date(), timezone?: string | null): string {
  if (timezone) {
    return getLocalDatePartsInTimezone(timezone, date).dateIso;
  }
  return date.toISOString().slice(0, 10);
}

export function getIsoWeekStr(date = new Date(), timezone?: string | null): string {
  if (timezone) {
    return getLocalDatePartsInTimezone(timezone, date).isoWeek;
  }
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function createDailyMissions(dateStr: string): ToeflMission[] {
  return [
    {
      id: `daily-answers-${dateStr}`,
      period: 'daily',
      title: 'Daily Vocabulary Sprint',
      description: 'Answer 20 vocabulary challenges across any game.',
      targetType: 'answers',
      targetValue: 20,
      progress: 0,
      xpReward: 60,
      coinReward: 25,
      completed: false,
    },
    {
      id: `daily-correct-${dateStr}`,
      period: 'daily',
      title: 'Precision Strike',
      description: 'Score 12 accurate answers without guessing blindly.',
      targetType: 'correct_answers',
      targetValue: 12,
      progress: 0,
      xpReward: 75,
      coinReward: 30,
      completed: false,
    },
    {
      id: `daily-spelling-${dateStr}`,
      period: 'daily',
      title: 'Orthography Drill',
      description: 'Complete 5 spelling or word-building challenges.',
      targetType: 'spelling_correct',
      targetValue: 5,
      progress: 0,
      xpReward: 65,
      coinReward: 25,
      completed: false,
    },
  ];
}

export function createWeeklyMissions(weekStr: string): ToeflMission[] {
  return [
    {
      id: `weekly-games-${weekStr}`,
      period: 'weekly',
      title: 'Arcade Marathon',
      description: 'Complete 8 full game sessions across Academic Vocabulary.',
      targetType: 'games_completed',
      targetValue: 8,
      progress: 0,
      xpReward: 240,
      coinReward: 100,
      completed: false,
    },
    {
      id: `weekly-boss-${weekStr}`,
      period: 'weekly',
      title: 'Regional Conqueror',
      description: 'Defeat 2 Boss Battles or Regional Boss encounters.',
      targetType: 'boss_defeated',
      targetValue: 2,
      progress: 0,
      xpReward: 300,
      coinReward: 120,
      completed: false,
    },
    {
      id: `weekly-sentences-${weekStr}`,
      period: 'weekly',
      title: 'Academic Composer',
      description: 'Craft 10 valid academic sentences in Sentence Architect.',
      targetType: 'sentences_built',
      targetValue: 10,
      progress: 0,
      xpReward: 220,
      coinReward: 90,
      completed: false,
    },
  ];
}

export function createInitialPlayerProgress(timezone?: string | null): ToeflPlayerProgress {
  const today = getTodayDateStr(new Date(), timezone);
  const week = getIsoWeekStr(new Date(), timezone);
  const regionProgress: ToeflPlayerProgress['regionProgress'] = {};
  for (let i = 1; i <= 18; i++) {
    regionProgress[i] = {
      regionIndex: i,
      unlocked: i === 1,
      levelsCompleted: 0,
      bossDefeated: false,
      bestAccuracy: 0,
      starsEarned: 0,
    };
  }

  return {
    xp: 0,
    level: 1,
    coins: 100,
    streakDays: 0,
    lastActivityDate: null,
    soundMuted: false,
    activeTheme: 'midnight-academy',
    unlockedThemes: ['midnight-academy'],
    wordProgress: {},
    regionProgress,
    highScores: {},
    unlockedAchievements: {},
    dailyMissionsDate: today,
    dailyMissions: createDailyMissions(today),
    weeklyMissionsWeek: week,
    weeklyMissions: createWeeklyMissions(week),
    easyMasteredXpDate: today,
    easyMasteredXpEarnedToday: 0,
    history: [],
    perfectBossBattles: 0,
    perfectSpellingRuns: 0,
    sentencesBuiltCount: 0,
    gamesCompletedCount: 0,
  };
}

function atomicWriteJson(filePath: string, data: unknown): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function readToeflVocab(): ToeflWordRecord[] {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(VOCAB_FILE)) {
    atomicWriteJson(VOCAB_FILE, TOEFL_WORDS);
    return structuredClone(TOEFL_WORDS);
  }
  try {
    const raw = fs.readFileSync(VOCAB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as ToeflWordRecord[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Fallback to verified built-in catalog if vocab store was corrupted
  }
  atomicWriteJson(VOCAB_FILE, TOEFL_WORDS);
  return structuredClone(TOEFL_WORDS);
}

export function writeToeflVocab(words: ToeflWordRecord[]): void {
  atomicWriteJson(VOCAB_FILE, words);
}

export function readToeflRegions(words: ToeflWordRecord[]) {
  const counts = new Map<number, number>();
  for (const w of words) {
    counts.set(w.regionIndex, (counts.get(w.regionIndex) ?? 0) + 1);
  }
  return TOEFL_REGIONS.map((r) => ({
    ...r,
    wordCount: counts.get(r.regionIndex) ?? 0,
  }));
}

export function readToeflProgressDb(): ToeflProgressDb {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(PROGRESS_FILE)) {
    const initial: ToeflProgressDb = {
      player: createInitialPlayerProgress(),
      sessions: {},
    };
    atomicWriteJson(PROGRESS_FILE, initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(PROGRESS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ToeflProgressDb>;
    const defaults = createInitialPlayerProgress();
    const player: ToeflPlayerProgress = {
      ...defaults,
      ...(parsed.player ?? {}),
      regionProgress: {
        ...defaults.regionProgress,
        ...(parsed.player?.regionProgress ?? {}),
      },
      unlockedThemes:
        Array.isArray(parsed.player?.unlockedThemes) && parsed.player.unlockedThemes.length > 0
          ? (parsed.player.unlockedThemes as ToeflThemeId[])
          : defaults.unlockedThemes,
    };

    // Roll daily / weekly missions automatically when day or week changes
    const today = getTodayDateStr();
    if (player.dailyMissionsDate !== today) {
      player.dailyMissionsDate = today;
      player.dailyMissions = createDailyMissions(today);
    }
    const week = getIsoWeekStr();
    if (player.weeklyMissionsWeek !== week) {
      player.weeklyMissionsWeek = week;
      player.weeklyMissions = createWeeklyMissions(week);
    }
    if (player.easyMasteredXpDate !== today) {
      player.easyMasteredXpDate = today;
      player.easyMasteredXpEarnedToday = 0;
    }

    return {
      player,
      sessions: parsed.sessions ?? {},
    };
  } catch {
    const fallback: ToeflProgressDb = {
      player: createInitialPlayerProgress(),
      sessions: {},
    };
    atomicWriteJson(PROGRESS_FILE, fallback);
    return fallback;
  }
}

export function writeToeflProgressDb(db: ToeflProgressDb): void {
  // Trim old completed sessions to keep progress file compact
  const sessionEntries = Object.entries(db.sessions);
  if (sessionEntries.length > 40) {
    sessionEntries.sort((a, b) => b[1].startedAt.localeCompare(a[1].startedAt));
    db.sessions = Object.fromEntries(sessionEntries.slice(0, 40));
  }
  atomicWriteJson(PROGRESS_FILE, db);
}
