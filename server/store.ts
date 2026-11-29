import fs from 'fs';
import path from 'path';
import type {
  AppDatabase,
  ErrorJournalEntry,
  LeaderboardEntry,
  Submission,
  TaskEvaluation,
  TextAnnotation,
  UserProfile,
} from '../src/types/ielts.ts';
import { evaluateAchievements } from '../src/utils/achievements.ts';
import { extractSentenceSnippetFromText } from '../src/utils/sentenceSnippet.ts';
import { getRubricDescriptorPhrases } from './ieltsRubricService.ts';
import { INITIAL_DB } from './seedData.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

export function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function syncDbAchievements(db: AppDatabase): AppDatabase {
  const { mergedUnlocked } = evaluateAchievements({
    userProfile: db.userProfile,
    submissions: db.submissions,
    speakingSessions: db.speakingSessions,
    errorJournal: db.errorJournal,
    flashcards: db.flashcards,
  });
  db.userProfile = {
    ...db.userProfile,
    unlockedAchievements: mergedUnlocked,
  };
  return db;
}

export function readDb(): AppDatabase {
  ensureDataDir();
  if (!fs.existsSync(DB_FILE)) {
    const fresh = structuredClone(INITIAL_DB);
    writeDb(fresh);
    return fresh;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<AppDatabase>;
    const hydrated: AppDatabase = {
      tasks: Array.isArray(parsed.tasks) && parsed.tasks.length > 0 ? parsed.tasks : structuredClone(INITIAL_DB.tasks),
      mockTests: Array.isArray(parsed.mockTests) && parsed.mockTests.length > 0 ? parsed.mockTests : structuredClone(INITIAL_DB.mockTests),
      submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
      errorJournal: Array.isArray(parsed.errorJournal) ? parsed.errorJournal : [],
      exercises: Array.isArray(parsed.exercises) ? parsed.exercises : [],
      flashcards: Array.isArray(parsed.flashcards) ? parsed.flashcards : [],
      complaints: Array.isArray(parsed.complaints) ? parsed.complaints : [],
      drafts: parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts : {},
      settings: {
        ...structuredClone(INITIAL_DB.settings),
        ...(parsed.settings ?? {}),
      },
      speakingTopics:
        Array.isArray(parsed.speakingTopics) && parsed.speakingTopics.length > 0
          ? parsed.speakingTopics
          : structuredClone(INITIAL_DB.speakingTopics),
      speakingMockTests:
        Array.isArray(parsed.speakingMockTests) && parsed.speakingMockTests.length > 0
          ? parsed.speakingMockTests
          : structuredClone(INITIAL_DB.speakingMockTests),
      speakingSessions: Array.isArray(parsed.speakingSessions) ? parsed.speakingSessions : [],
      userProfile: {
        ...structuredClone(INITIAL_DB.userProfile),
        ...(parsed.userProfile ?? {}),
      },
      leaderboard:
        Array.isArray(parsed.leaderboard) && parsed.leaderboard.length > 0
          ? parsed.leaderboard
          : structuredClone(INITIAL_DB.leaderboard),
      dailyTip: parsed.dailyTip ?? null,
      aiUsageLog: Array.isArray(parsed.aiUsageLog) ? parsed.aiUsageLog : [],
      lastCalibration: parsed.lastCalibration ?? null,
    };
    return syncDbAchievements(hydrated);
  } catch {
    const fresh = structuredClone(INITIAL_DB);
    writeDb(fresh);
    return fresh;
  }
}

export function writeDb(db: AppDatabase): void {
  ensureDataDir();
  syncDbAchievements(db);
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function roundToHalfBand(score: number): number {
  const clamped = Math.max(0, Math.min(9, score));
  return Math.round(clamped * 2) / 2;
}

export function calculateOverallWritingBand(task1Band: number, task2Band: number): number {
  // Official IELTS Writing weighting: Task 2 carries double weight of Task 1
  const weighted = (task1Band + task2Band * 2) / 3;
  return roundToHalfBand(weighted);
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function rebuildErrorJournal(
  submissions: Submission[],
  previousJournal: ErrorJournalEntry[]
): ErrorJournalEntry[] {
  const streakMap = new Map<string, { streak: number; mastered: boolean }>();
  for (const entry of previousJournal) {
    streakMap.set(entry.key, { streak: entry.masteryStreak, mastered: entry.mastered });
  }

  let totalWordsEvaluated = 0;
  const bucket = new Map<
    string,
    {
      key: string;
      subRule: string;
      category: TextAnnotation['category'];
      occurrences: number;
      wasCorrectedCount: number;
      recurredCount: number;
      lastSeenAt: string;
      examples: ErrorJournalEntry['examples'];
    }
  >();

  for (const sub of submissions) {
    const parts = [sub.task1, sub.task2].filter(Boolean);
    for (const part of parts) {
      if (!part) continue;
      const latest = part.revisions[part.revisions.length - 1];
      if (!latest) continue;
      totalWordsEvaluated += Math.max(1, latest.wordCount);

      // Count errors fixed across revisions (present in v1, absent in latest)
      const firstRev = part.revisions[0];
      const latestConfirmed = latest.evaluation.annotations.filter((a) => a.severity === 'error');
      const latestKeys = new Set(
        latestConfirmed.map((a) => `${a.category}::${a.subRule || a.category}`.toLowerCase())
      );

      if (part.revisions.length > 1 && firstRev) {
        for (const oldAnn of firstRev.evaluation.annotations.filter((a) => a.severity === 'error')) {
          const oldKey = `${oldAnn.category}::${oldAnn.subRule || oldAnn.category}`.toLowerCase();
          if (!latestKeys.has(oldKey)) {
            const existing = bucket.get(oldKey);
            if (existing) {
              existing.wasCorrectedCount += 1;
            }
          }
        }
      }

      const resolvedMap = latest.resolvedAnnotations ?? {};
      for (const ann of latestConfirmed) {
        const subRule = ann.subRule || ann.category;
        const key = `${ann.category}::${subRule}`.toLowerCase();
        const existing = bucket.get(key);
        const resState = resolvedMap[ann.id];
        const isResolved = resState?.status === 'accepted' || resState?.status === 'edited';
        const sentenceSnippet =
          extractSentenceSnippetFromText(
            latest.essayText,
            ann.originalPhrase,
            ann.startIndex,
            ann.endIndex
          ) ?? undefined;
        const example = {
          submissionId: sub.id,
          taskTitle: part.taskTitle,
          taskType: part.taskType,
          engineUsed: latest.evaluation.engineUsed ?? 'external_ai',
          originalPhrase: ann.originalPhrase,
          sentenceSnippet,
          correction: resState?.customText || ann.correction,
          explanation: ann.explanation,
          resolved: isResolved,
          createdAt: latest.createdAt,
        };
        if (existing) {
          existing.occurrences += 1;
          existing.recurredCount += 1;
          if (isResolved) existing.wasCorrectedCount += 1;
          if (latest.createdAt > existing.lastSeenAt) {
            existing.lastSeenAt = latest.createdAt;
          }
          if (existing.examples.length < 20) {
            existing.examples.unshift(example);
          }
        } else {
          bucket.set(key, {
            key,
            subRule,
            category: ann.category,
            occurrences: 1,
            wasCorrectedCount: isResolved ? 1 : 0,
            recurredCount: 0,
            lastSeenAt: latest.createdAt,
            examples: [example],
          });
        }
      }
    }
  }

  const denom = Math.max(100, totalWordsEvaluated);
  const result: ErrorJournalEntry[] = [];
  for (const item of bucket.values()) {
    const prev = streakMap.get(item.key);
    result.push({
      key: item.key,
      subRule: item.subRule,
      category: item.category,
      occurrences: item.occurrences,
      totalWordsEvaluated,
      normalizedPer1000Words: Number(((item.occurrences / denom) * 1000).toFixed(2)),
      masteryStreak: prev?.streak ?? 0,
      mastered: prev?.mastered ?? false,
      wasCorrectedCount: item.wasCorrectedCount,
      recurredCount: item.recurredCount,
      lastSeenAt: item.lastSeenAt,
      examples: item.examples,
    });
  }

  result.sort((a, b) => b.occurrences - a.occurrences);
  return result;
}

export function updateEvaluationWithServerAnchors(
  essayText: string,
  evaluation: TaskEvaluation,
  options?: {
    taskNumber?: 1 | 2;
    strictness?: 'standard' | 'strict';
  }
): TaskEvaluation {
  const anchored: TextAnnotation[] = [];
  const occupiedRanges: Array<{ start: number; end: number }> = [];
  let cursorHint = 0;

  for (let i = 0; i < (evaluation.annotations || []).length; i++) {
    const raw = evaluation.annotations[i];
    const phrase = (raw.originalPhrase || '').trim();
    if (!phrase || phrase.length > 260) continue;

    // Locate exact substring in essayText, trying near cursorHint first, then from start
    let idx = essayText.indexOf(phrase, cursorHint);
    if (idx === -1) {
      idx = essayText.indexOf(phrase);
    }
    if (idx === -1) {
      // Case-insensitive fallback
      const lowerEssay = essayText.toLowerCase();
      const lowerPhrase = phrase.toLowerCase();
      idx = lowerEssay.indexOf(lowerPhrase, cursorHint);
      if (idx === -1) {
        idx = lowerEssay.indexOf(lowerPhrase);
      }
    }
    if (idx === -1) continue;

    const end = idx + phrase.length;
    const overlaps = occupiedRanges.some(
      (r) => !(end <= r.start || idx >= r.end)
    );
    if (overlaps) continue;

    occupiedRanges.push({ start: idx, end });
    cursorHint = end;

    anchored.push({
      ...raw,
      id: raw.id || `ann-${i + 1}-${idx}`,
      startIndex: idx,
      endIndex: end,
      originalPhrase: essayText.slice(idx, end),
      correction: raw.correction || essayText.slice(idx, end),
    });
  }

  anchored.sort((a, b) => a.startIndex - b.startIndex);

  // Deterministic IELTS sanity guardrails to prevent LLM grade inflation
  const rawWordCount = countWords(essayText);
  const fillerSeverity = evaluation.fillerAnalysis?.severity ?? 'none';
  const wordCount =
    evaluation.fillerAnalysis &&
    fillerSeverity !== 'none' &&
    typeof evaluation.fillerAnalysis.substantiveWordCount === 'number'
      ? Math.min(rawWordCount, evaluation.fillerAnalysis.substantiveWordCount)
      : rawWordCount;
  const paragraphCount = essayText
    .trim()
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean).length;
  const taskNumber = options?.taskNumber ?? 2;
  const strictness = options?.strictness ?? 'standard';

  const confirmedErrors = anchored.filter((a) => a.severity === 'error');
  const grammarErrors = confirmedErrors.filter((a) =>
    ['Grammar', 'Sentence Structure', 'Punctuation'].includes(a.category)
  ).length;
  const lexicalErrors = confirmedErrors.filter((a) =>
    ['Vocabulary', 'Collocations', 'Spelling', 'Register and Style'].includes(a.category)
  ).length;
  const dataOrTaskErrors = confirmedErrors.filter((a) =>
    ['Data Inaccuracy', 'Logic and Argumentation', 'Task Achievement / Task Response'].includes(a.category)
  ).length;
  const unmetChecklistCount = (evaluation.contentChecklist || []).filter((c) => !c.met).length;

  const normBase = taskNumber === 1 ? 150 : 250;
  const densityScale = normBase / Math.max(80, rawWordCount);
  const scaledGrammar = grammarErrors * densityScale;
  const scaledLexical = lexicalErrors * densityScale;

  // Compute objective upper bounds per IELTS official descriptors
  let taskCap = 9.0;
  if (taskNumber === 1) {
    if (wordCount < 75) taskCap = Math.min(taskCap, 3.5);
    else if (wordCount < 115) taskCap = Math.min(taskCap, 4.5);
    else if (wordCount < 145) taskCap = Math.min(taskCap, 5.5);
    else if (wordCount < 150) taskCap = Math.min(taskCap, 6.0);
  } else {
    if (wordCount < 100) taskCap = Math.min(taskCap, 3.5);
    else if (wordCount < 165) taskCap = Math.min(taskCap, 4.5);
    else if (wordCount < 215) taskCap = Math.min(taskCap, 5.5);
    else if (wordCount < 250) taskCap = Math.min(taskCap, 6.0);
  }
  if (unmetChecklistCount >= 3) taskCap = Math.min(taskCap, 4.5);
  else if (unmetChecklistCount === 2) taskCap = Math.min(taskCap, 5.5);
  else if (unmetChecklistCount === 1) taskCap = Math.min(taskCap, 6.5);
  if (dataOrTaskErrors >= 2) taskCap = Math.min(taskCap, 5.5);
  else if (dataOrTaskErrors === 1) taskCap = Math.min(taskCap, 6.5);

  let coherenceCap = 9.0;
  if (rawWordCount >= 120 && paragraphCount <= 1) {
    coherenceCap = 5.0;
  } else if (rawWordCount >= 180 && paragraphCount <= 2) {
    coherenceCap = 6.0;
  }
  if (wordCount < (taskNumber === 1 ? 90 : 140)) {
    coherenceCap = Math.min(coherenceCap, 4.5);
  }

  let grammarCap = 9.0;
  if (grammarErrors >= 14 || scaledGrammar >= 13.0) grammarCap = 4.5;
  else if (grammarErrors >= 9 || scaledGrammar >= 8.5) grammarCap = 5.0;
  else if (grammarErrors >= 6 || scaledGrammar >= 5.5) grammarCap = 5.5;
  else if (grammarErrors >= 4 || scaledGrammar >= 3.8) grammarCap = 6.0;
  else if (grammarErrors >= 3 || scaledGrammar >= 2.5) grammarCap = 6.5;
  else if (grammarErrors >= 2 || scaledGrammar >= 1.6) grammarCap = 7.5;

  let lexicalCap = 9.0;
  if (lexicalErrors >= 10 || scaledLexical >= 9.0) lexicalCap = 4.5;
  else if (lexicalErrors >= 7 || scaledLexical >= 6.5) lexicalCap = 5.0;
  else if (lexicalErrors >= 5 || scaledLexical >= 4.5) lexicalCap = 5.5;
  else if (lexicalErrors >= 3 || scaledLexical >= 2.8) lexicalCap = 6.0;
  else if (lexicalErrors >= 2 || scaledLexical >= 1.6) lexicalCap = 7.0;

  // Penalize generic boilerplate / memorized template filler per IELTS Public Band Descriptors
  if (fillerSeverity === 'high') {
    taskCap = Math.min(taskCap, 5.5);
    lexicalCap = Math.min(lexicalCap, 5.5);
    coherenceCap = Math.min(coherenceCap, 6.0);
  } else if (fillerSeverity === 'moderate') {
    taskCap = Math.min(taskCap, 6.0);
    lexicalCap = Math.min(lexicalCap, 6.0);
  }

  // Enforce IELTS Coherence & Cohesion caps when thematic fragmentation is detected across paragraphs
  const fragSeverity = evaluation.flowAndCohesion?.fragmentationSeverity;
  if (fragSeverity === 'severe') {
    coherenceCap = Math.min(coherenceCap, 5.5);
  } else if (fragSeverity === 'moderate') {
    coherenceCap = Math.min(coherenceCap, 6.0);
  } else if (fragSeverity === 'mild') {
    coherenceCap = Math.min(coherenceCap, 7.0);
  }

  // Under-length submissions lack sufficient sample to demonstrate Band 6.5+/7.5+ lexis & grammar
  if (taskNumber === 1) {
    if (wordCount < 75) {
      grammarCap = Math.min(grammarCap, 4.5);
      lexicalCap = Math.min(lexicalCap, 4.5);
    } else if (wordCount < 115) {
      grammarCap = Math.min(grammarCap, 5.5);
      lexicalCap = Math.min(lexicalCap, 5.5);
    } else if (wordCount < 145) {
      grammarCap = Math.min(grammarCap, 6.5);
      lexicalCap = Math.min(lexicalCap, 6.5);
    }
  } else {
    if (wordCount < 100) {
      grammarCap = Math.min(grammarCap, 4.5);
      lexicalCap = Math.min(lexicalCap, 4.5);
    } else if (wordCount < 165) {
      grammarCap = Math.min(grammarCap, 5.5);
      lexicalCap = Math.min(lexicalCap, 5.5);
    } else if (wordCount < 220) {
      grammarCap = Math.min(grammarCap, 6.5);
      lexicalCap = Math.min(lexicalCap, 6.5);
    }
  }

  const validCriteria = (evaluation.criteria || []).slice(0, 4).map((c) => {
    const preCapBand = roundToHalfBand(Number(c.band) || 5.0);
    let band = preCapBand;
    const lowerName = (c.name || '').toLowerCase();
    let critKey: 'TA' | 'TR' | 'CC' | 'LR' | 'GRA' = 'GRA';
    if (lowerName.includes('task')) {
      critKey = taskNumber === 1 ? 'TA' : 'TR';
      band = Math.min(band, taskCap);
    } else if (lowerName.includes('coherence')) {
      critKey = 'CC';
      band = Math.min(band, coherenceCap);
    } else if (lowerName.includes('lexical')) {
      critKey = 'LR';
      band = Math.min(band, lexicalCap);
    } else if (lowerName.includes('gramma')) {
      critKey = 'GRA';
      band = Math.min(band, grammarCap);
    }
    if (strictness === 'strict' && band >= 6.5 && (confirmedErrors.length >= 4 || unmetChecklistCount >= 1)) {
      band = Math.max(4.0, band - 0.5);
    }
    const finalBand = roundToHalfBand(band);
    if (finalBand < preCapBand) {
      const oldTag = preCapBand.toFixed(1);
      const newTag = finalBand.toFixed(1);
      return {
        ...c,
        band: finalBand,
        matchedDescriptorPhrases: getRubricDescriptorPhrases(critKey, finalBand),
        explanation: c.explanation ? c.explanation.replaceAll(oldTag, newTag) : c.explanation,
        whyNotHigherBand: c.whyNotHigherBand
          ? c.whyNotHigherBand.replaceAll(oldTag, newTag)
          : c.whyNotHigherBand,
      };
    }
    return {
      ...c,
      band: finalBand,
    };
  });

  let taskBand: number;
  if (validCriteria.length === 4) {
    const avg = validCriteria.reduce((acc, item) => acc + item.band, 0) / 4;
    taskBand =
      strictness === 'strict'
        ? roundToHalfBand(Math.floor((avg + 0.05) * 2) / 2)
        : roundToHalfBand(avg);
  } else {
    taskBand = roundToHalfBand(Math.min(Number(evaluation.taskBand) || 5.0, taskCap));
  }

  return {
    ...evaluation,
    taskBand,
    criteria: validCriteria,
    annotations: anchored,
  };
}

export function awardStudyXp(profile: UserProfile, earnedXp: number): UserProfile {
  const today = new Date().toISOString().slice(0, 10);
  const lastDate = profile.lastActiveDate || '';
  let streakDays = profile.streakDays || 0;
  if (lastDate !== today) {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    streakDays = lastDate === yesterday ? streakDays + 1 : Math.max(1, streakDays);
  }
  return {
    ...profile,
    xp: (profile.xp || 0) + earnedXp,
    streakDays,
    lastActiveDate: today,
  };
}

export function buildRankedLeaderboard(
  db: AppDatabase,
  overrideStreak?: number,
  overrideXp?: number
): {
  entries: Array<LeaderboardEntry & { rank: number }>;
  currentUserRank: number;
  totalParticipants: number;
} {
  const peers = db.leaderboard.filter(
    (entry) => !entry.isCurrentUser && entry.id !== 'current-user'
  );
  const showUsername = Boolean(db.userProfile.showUsernameOnLeaderboard);
  const cleanUsername = (db.userProfile.leaderboardUsername ?? '').trim();

  const currentUserEntry: LeaderboardEntry = {
    id: 'current-user',
    username: showUsername ? cleanUsername || db.userProfile.name?.trim() || undefined : undefined,
    showUsername,
    streakDays: Math.max(db.userProfile.streakDays || 0, overrideStreak ?? 0),
    xp: Math.max(db.userProfile.xp || 0, overrideXp ?? 0),
    targetBand: db.userProfile.targetBand || 7.5,
    format: db.userProfile.format || 'academic',
    lastActiveDate: db.userProfile.lastActiveDate || new Date().toISOString().slice(0, 10),
    isCurrentUser: true,
  };

  const combined = [...peers, currentUserEntry].sort((a, b) => {
    if (b.streakDays !== a.streakDays) return b.streakDays - a.streakDays;
    if (b.xp !== a.xp) return b.xp - a.xp;
    return b.targetBand - a.targetBand;
  });

  const ranked = combined.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));

  const currentUserRow = ranked.find((e) => e.isCurrentUser);
  return {
    entries: ranked,
    currentUserRank: currentUserRow?.rank ?? ranked.length,
    totalParticipants: ranked.length,
  };
}
