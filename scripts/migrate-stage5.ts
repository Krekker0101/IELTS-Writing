import 'dotenv/config';
import { eq, sql } from 'drizzle-orm';
import { createPool, db } from '../src/db/index.ts';
import {
  complaints,
  essays,
  essayScores,
  globalCatalog,
  mistakes,
  speakingScores,
  speakingSessions,
  users,
  userWorkspaces,
} from '../src/db/schema.ts';
import type {
  AppDatabase,
  ComplaintRecord,
  DraftEntry,
  ErrorJournalEntry,
  SpeakingSessionRecord,
  Submission,
} from '../src/types/ielts.ts';
import { AUDIO_STORAGE_CONFIG } from '../server/config/storage.ts';
import {
  createNormalizedComplaint,
  loadGlobalIeltsCatalog,
  syncNormalizedSpeakingSession,
  syncNormalizedSubmission,
  syncWritingMistakesForSubmission,
  upsertNormalizedDraft,
} from '../server/normalizedStore.ts';

async function getBeforeCounts() {
  const rows = await db
    .select({
      userId: userWorkspaces.userId,
      workspaceJson: userWorkspaces.workspaceJson,
    })
    .from(userWorkspaces);

  let draftsCount = 0;
  let submissionsCount = 0;
  let essayRevisionsCount = 0;
  let scoresExpected = 0;
  let speakingSessionsCount = 0;
  let base64AudioTurns = 0;
  let errorJournalRules = 0;
  let writingMistakesExpected = 0;
  let speakingMistakesExpected = 0;
  let complaintsCount = 0;

  for (const row of rows) {
    const ws = (row.workspaceJson ?? {}) as Partial<AppDatabase>;
    const drafts = ws.drafts && typeof ws.drafts === 'object' ? Object.values(ws.drafts) : [];
    draftsCount += drafts.length;

    const subs = Array.isArray(ws.submissions) ? ws.submissions : [];
    submissionsCount += subs.length;
    for (const sub of subs) {
      for (const part of [sub.task1, sub.task2]) {
        if (!part) continue;
        const revs = Array.isArray(part.revisions) ? part.revisions : [];
        essayRevisionsCount += revs.length;
        for (const rev of revs) {
          scoresExpected += 1 + (rev.secondaryEvaluation ? 1 : 0);
        }
        const latest = revs[revs.length - 1];
        if (latest) {
          writingMistakesExpected += (latest.evaluation?.annotations ?? []).filter(
            (a) => a.severity === 'error'
          ).length;
        }
      }
    }

    const sessions = Array.isArray(ws.speakingSessions) ? ws.speakingSessions : [];
    speakingSessionsCount += sessions.length;
    for (const ses of sessions) {
      for (const turn of ses.turns ?? []) {
        if (turn.audioDataUrl && turn.audioDataUrl.startsWith('data:audio/')) {
          base64AudioTurns += 1;
        }
        speakingMistakesExpected += (turn.annotations ?? []).filter(
          (a) => a.severity === 'error'
        ).length;
      }
    }

    const journal = Array.isArray(ws.errorJournal) ? ws.errorJournal : [];
    errorJournalRules += journal.length;

    const cmps = Array.isArray(ws.complaints) ? ws.complaints : [];
    complaintsCount += cmps.length;
  }

  return {
    workspacesCount: rows.length,
    draftsCount,
    submissionsCount,
    essayRevisionsCount,
    scoresExpected,
    speakingSessionsCount,
    base64AudioTurns,
    errorJournalRules,
    mistakesExpected: writingMistakesExpected + speakingMistakesExpected,
    complaintsCount,
    rows,
  };
}

async function getAfterCounts() {
  const [
    [draftRows],
    [submittedRows],
    [essayScoreRows],
    [speakingRows],
    [speakingScoreRows],
    [mistakeRows],
    [complaintRows],
    [catalogRows],
    allSpeakingMetrics,
  ] = await Promise.all([
    db.select({ c: sql<number>`count(*)::int` }).from(essays).where(eq(essays.status, 'draft')),
    db.select({ c: sql<number>`count(*)::int` }).from(essays).where(eq(essays.status, 'submitted')),
    db.select({ c: sql<number>`count(*)::int` }).from(essayScores),
    db.select({ c: sql<number>`count(*)::int` }).from(speakingSessions),
    db.select({ c: sql<number>`count(*)::int` }).from(speakingScores),
    db.select({ c: sql<number>`count(*)::int` }).from(mistakes),
    db.select({ c: sql<number>`count(*)::int` }).from(complaints),
    db.select({ c: sql<number>`count(*)::int` }).from(globalCatalog),
    db.select({ metricsJson: speakingSessions.metricsJson }).from(speakingSessions),
  ]);

  let remainingBase64InSpeakingDb = 0;
  for (const r of allSpeakingMetrics) {
    const raw = JSON.stringify(r.metricsJson ?? {});
    if (raw.includes('data:audio/')) remainingBase64InSpeakingDb += 1;
  }

  return {
    draftsInEssaysTable: draftRows?.c ?? 0,
    submittedRevisionsInEssaysTable: submittedRows?.c ?? 0,
    essayScoresCount: essayScoreRows?.c ?? 0,
    speakingSessionsCount: speakingRows?.c ?? 0,
    speakingScoresCount: speakingScoreRows?.c ?? 0,
    mistakesCount: mistakeRows?.c ?? 0,
    complaintsCount: complaintRows?.c ?? 0,
    globalCatalogCount: catalogRows?.c ?? 0,
    remainingBase64InSpeakingDb,
  };
}

async function runMigration() {
  console.log('=== Stage 5 Migration: user_workspaces -> normalized tables ===');
  const before = await getBeforeCounts();
  console.log('BEFORE (from user_workspaces JSONB):', {
    workspacesCount: before.workspacesCount,
    draftsCount: before.draftsCount,
    submissionsCount: before.submissionsCount,
    essayRevisionsCount: before.essayRevisionsCount,
    scoresExpected: before.scoresExpected,
    speakingSessionsCount: before.speakingSessionsCount,
    base64AudioTurns: before.base64AudioTurns,
    errorJournalRules: before.errorJournalRules,
    mistakesExpected: before.mistakesExpected,
    complaintsCount: before.complaintsCount,
  });

  // Ensure global catalog keys exist in global_catalog
  await loadGlobalIeltsCatalog();

  for (const row of before.rows) {
    const ws = (row.workspaceJson ?? {}) as Partial<AppDatabase>;
    const userId = row.userId;

    // 1. Sync leaderboard summary onto users table
    const prof = ws.userProfile;
    if (prof) {
      await db
        .update(users)
        .set({
          xp: Math.max(0, Math.round(Number(prof.xp) || 0)),
          streakDays: Math.max(0, Math.round(Number(prof.streakDays) || 0)),
          lastActiveDate: prof.lastActiveDate || null,
          targetBand: Number(prof.targetBand) || 7.5,
          studyFormat: prof.format === 'general' ? 'general' : 'academic',
          leaderboardUsername: prof.leaderboardUsername?.trim() || null,
          showUsernameOnLeaderboard: Boolean(prof.showUsernameOnLeaderboard),
        })
        .where(eq(users.id, userId));
    }

    // 2. Migrate drafts
    const draftsObj = (ws.drafts ?? {}) as Record<string, DraftEntry>;
    for (const draft of Object.values(draftsObj)) {
      if (!draft || !draft.key) continue;
      await upsertNormalizedDraft(userId, draft);
    }

    // 3. Migrate submissions + essay_scores + writing mistakes
    const previousJournal = Array.isArray(ws.errorJournal)
      ? (ws.errorJournal as ErrorJournalEntry[])
      : [];
    const subs = Array.isArray(ws.submissions) ? (ws.submissions as Submission[]) : [];
    for (const sub of subs) {
      if (!sub || !sub.id) continue;
      await syncNormalizedSubmission(userId, sub);
      await syncWritingMistakesForSubmission(userId, sub, previousJournal);
    }

    // 4. Migrate speaking sessions + upload any base64 audio to Cloud Storage + speaking_scores + speaking mistakes
    const sessions = Array.isArray(ws.speakingSessions)
      ? (ws.speakingSessions as SpeakingSessionRecord[])
      : [];
    const storeAudio = ws.userProfile?.storeAudioRecordings !== false;
    const retentionDays =
      typeof ws.userProfile?.audioRetentionDays === 'number' && ws.userProfile.audioRetentionDays > 0
        ? ws.userProfile.audioRetentionDays
        : AUDIO_STORAGE_CONFIG.retentionDays;

    for (const ses of sessions) {
      if (!ses || !ses.id) continue;
      await syncNormalizedSpeakingSession(userId, ses, {
        storeAudio,
        retentionDays,
      });
    }

    // 5. Migrate complaints (idempotent via onConflictDoNothing on externalId)
    const cmps = Array.isArray(ws.complaints) ? (ws.complaints as ComplaintRecord[]) : [];
    for (const cmp of cmps) {
      if (!cmp || !cmp.id) continue;
      try {
        await createNormalizedComplaint(userId, cmp);
      } catch {
        // already migrated
      }
    }
  }

  const after = await getAfterCounts();
  console.log('AFTER (normalized PostgreSQL tables):', after);

  const checksPassed =
    after.draftsInEssaysTable >= before.draftsCount &&
    after.submittedRevisionsInEssaysTable >= before.essayRevisionsCount &&
    after.essayScoresCount >= before.scoresExpected &&
    after.speakingSessionsCount >= before.speakingSessionsCount &&
    after.speakingScoresCount >= before.speakingSessionsCount &&
    after.mistakesCount >= before.mistakesExpected &&
    after.complaintsCount >= before.complaintsCount &&
    after.remainingBase64InSpeakingDb === 0;

  if (!checksPassed) {
    throw new Error('Stage 5 migration count verification failed!');
  }
  console.log('PASS: Stage 5 migration and before/after parity check succeeded (user_workspaces preserved).');
}

runMigration()
  .catch((err) => {
    console.error('Migration error:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await createPool().end();
  });
