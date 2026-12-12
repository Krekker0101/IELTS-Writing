import 'dotenv/config';
import assert from 'node:assert/strict';
import { eq, sql } from 'drizzle-orm';
import { createPool, db } from '../src/db/index.ts';
import {
  aiUsage,
  complaints,
  essays,
  essayScores,
  mistakes,
  paymentCheckouts,
  promoRedemptions,
  speakingScores,
  speakingSessions,
  studyPlans,
  subscriptions,
  subscriptionsLog,
  toeflUserProgress,
  userDiagnostics,
  users,
  userWorkspaces,
} from '../src/db/schema.ts';
import type { SpeakingSessionRecord, Submission } from '../src/types/ielts.ts';
import {
  createNormalizedComplaint,
  deleteNormalizedDraft,
  exportFullUserDataJson,
  getAudioPathForUserTurn,
  listComplaintsForAccess,
  purgeAllUserDatabaseData,
  purgeExpiredSpeakingAudioObjects,
  syncNormalizedSpeakingSession,
  syncNormalizedSubmission,
  syncWritingMistakesForSubmission,
  updateNormalizedComplaintStatus,
  upsertNormalizedDraft,
} from '../server/normalizedStore.ts';
import { autoRecalculateStudyPlanInDb, readUserDb } from '../server/dbStore.ts';
import { readSpeakingAudioObject } from '../server/storage/audioStorage.ts';

async function runVerification() {
  const ts = Date.now();
  const email = `stage5-verify-${ts}@example.com`;
  const uid = `stage5-verify-uid-${ts}`;

  console.log('1. Creating ephemeral Stage 5 test user in PostgreSQL...');
  const [testUser] = await db
    .insert(users)
    .values({
      uid,
      email,
      displayName: 'Stage5 Verifier',
      role: 'user',
      onboardingCompleted: true,
    })
    .returning();
  assert.ok(testUser?.id, 'Expected created test user id');
  const userId = testUser.id;

  try {
    console.log('2. Verifying normalized draft -> submission -> essay_scores -> mistakes...');
    await upsertNormalizedDraft(userId, {
      key: 'task_verify-t2',
      task1Text: '',
      task2Text: 'Draft text before submitting.',
      remainingSeconds: 1800,
      startedAtIso: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      bookmarked: true,
    });

    const submissionId = `sub_verify_${ts}`;
    const sampleSubmission: Submission = {
      id: submissionId,
      mode: 'practice',
      format: 'academic',
      engineMode: 'internal',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      overallWritingBand: 6.5,
      task2: {
        taskId: 't2_verify',
        taskTitle: 'Stage 5 Verification Essay',
        taskType: 'Opinion',
        taskNumber: 2,
        promptSnapshot: 'Some people believe technology isolates people. Discuss.',
        timeSpentSec: 940,
        revisions: [
          {
            version: 1,
            essayText:
              'Although technology connects individuals globally, excessive screen time often reduce face-to-face communication in local communities.',
            wordCount: 16,
            createdAt: new Date().toISOString(),
            evaluation: {
              taskBand: 6.5,
              model_used: 'gemini-3-flash-preview',
              prompt_version: 'v5.0',
              summary: 'Clear position with minor subject-verb agreement slip.',
              topPriorities: ['Check singular/plural verb agreement'],
              contentChecklist: [
                { label: 'Clear thesis', met: true, note: 'Position stated clearly.' },
              ],
              criteria: [
                {
                  name: 'Task Response',
                  band: 6.5,
                  explanation: 'Addresses prompt clearly.',
                  strengths: ['Clear stance'],
                  weaknesses: ['Brief conclusion'],
                  nextBandSteps: ['Extend examples'],
                },
                {
                  name: 'Coherence and Cohesion',
                  band: 7.0,
                  explanation: 'Logical progression.',
                  strengths: ['Effective subordinators'],
                  weaknesses: ['Minor repetition'],
                  nextBandSteps: ['Vary cohesive devices'],
                },
                {
                  name: 'Lexical Resource',
                  band: 6.5,
                  explanation: 'Appropriate academic vocabulary.',
                  strengths: ['Natural collocations'],
                  weaknesses: ['Moderate range'],
                  nextBandSteps: ['Use less common lexis'],
                },
                {
                  name: 'Grammatical Range and Accuracy',
                  band: 6.0,
                  explanation: 'Subject-verb agreement slip present.',
                  strengths: ['Complex clause attempt'],
                  weaknesses: ['Agreement error'],
                  nextBandSteps: ['Fix 3rd-person singular -s'],
                },
              ],
              annotations: [
                {
                  id: 'ann_1',
                  startIndex: 74,
                  endIndex: 80,
                  originalPhrase: 'often reduce',
                  correction: 'often reduces',
                  category: 'Grammar',
                  subRule: 'Subject-Verb Agreement',
                  severity: 'error',
                  confidence: 'high',
                  explanation: 'Uncountable subject requires singular verb.',
                  ieltsImpact: 'Reduces GRA accuracy.',
                  improvementTip: 'Identify head noun before choosing verb form.',
                },
              ],
            },
          },
        ],
      },
    };

    await syncNormalizedSubmission(userId, sampleSubmission);
    await syncWritingMistakesForSubmission(userId, sampleSubmission);
    await deleteNormalizedDraft(userId, 'task_verify-t2');

    const [essayRows, scoreRows, mistakeRows] = await Promise.all([
      db.select().from(essays).where(eq(essays.userId, userId)),
      db.select().from(essayScores).where(eq(essayScores.userId, userId)),
      db.select().from(mistakes).where(eq(mistakes.userId, userId)),
    ]);

    assert.equal(essayRows.length, 1, 'Draft should be deleted and 1 submitted essay stored');
    assert.equal(essayRows[0].status, 'submitted');
    assert.equal(scoreRows.length, 1);
    assert.equal(scoreRows[0].trTa, 6.5);
    assert.equal(scoreRows[0].cc, 7.0);
    assert.equal(scoreRows[0].lr, 6.5);
    assert.equal(scoreRows[0].gra, 6.0);
    assert.equal(scoreRows[0].bandLow, 6.0);
    assert.equal(scoreRows[0].bandHigh, 7.0);
    assert.equal(mistakeRows.length, 1);
    assert.equal(mistakeRows[0].sourceType, 'writing');

    console.log('3. Verifying Speaking audio upload, zero base64 in PostgreSQL, and 90-day TTL purge...');
    const sampleBytes = Buffer.from('stage5-fake-webm-audio-binary-stream');
    const sampleDataUrl = `data:audio/webm;base64,${sampleBytes.toString('base64')}`;
    const speakingId = `spk_verify_${ts}`;
    const turnId = `turn_verify_${ts}`;

    const speakingRecord: SpeakingSessionRecord = {
      id: speakingId,
      title: 'Part 2 Verification Cue Card',
      part: 2,
      isFullMock: false,
      mode: 'practice',
      createdAt: new Date().toISOString(),
      durationSec: 45,
      focusEvents: [],
      sessionIntegrity: 'standard',
      turns: [
        {
          id: turnId,
          part: 2,
          questionText: 'Describe a useful skill you learned.',
          audioDataUrl: sampleDataUrl,
          durationSec: 45,
          transcript: 'I learned how to cook pasta two years ago and it save me lots of time.',
          uncertainWords: [],
          fluencySignals: {
            estimatedWpm: 120,
            longPausesCount: 1,
            fillerWordsCount: 1,
            selfCorrectionsCount: 0,
            repetitionsCount: 0,
          },
          annotations: [
            {
              id: 'spk_ann_1',
              startSec: 4,
              endSec: 6,
              wordOrPhrase: 'it save me',
              minimalCorrection: 'it saved me',
              category: 'Grammar',
              subRule: 'Past Simple Tense',
              severity: 'error',
              confidence: 'high',
              explanation: 'Use past simple for completed action two years ago.',
              ieltsImpact: 'Affects GRA tense consistency.',
              tip: 'Match verb tense to past time markers.',
            },
          ],
        },
      ],
      evaluation: {
        speakingBand: 6.5,
        isPartialPractice: true,
        model_used: 'gemini-3-flash-preview',
        prompt_version: 'v5.0',
        summary: 'Natural delivery with occasional past tense slip.',
        strengths: ['Steady speech rate'],
        topPriorities: ['Maintain past tense'],
        nextRecommendedExercise: 'Past simple storytelling drill',
        criteria: [
          {
            name: 'Fluency and Coherence',
            band: 6.5,
            explanation: 'Smooth flow.',
            strengths: ['Natural pacing'],
            weaknesses: ['Occasional hesitation'],
            nextBandSteps: ['Extend linking'],
          },
          {
            name: 'Lexical Resource',
            band: 6.5,
            explanation: 'Good topic lexis.',
            strengths: ['Clear phrasing'],
            weaknesses: ['Simple modifiers'],
            nextBandSteps: ['Add idioms carefully'],
          },
          {
            name: 'Grammatical Range and Accuracy',
            band: 6.0,
            explanation: 'Tense slip in past narrative.',
            strengths: ['Compound clauses'],
            weaknesses: ['Past tense inconsistency'],
            nextBandSteps: ['Consistent past verbs'],
          },
          {
            name: 'Pronunciation',
            band: 7.0,
            explanation: 'Clear articulation.',
            strengths: ['Intelligible rhythm'],
            weaknesses: ['Flat intonation'],
            nextBandSteps: ['Stress content words'],
          },
        ],
      },
    };

    const storedSession = await syncNormalizedSpeakingSession(userId, speakingRecord, {
      storeAudio: true,
      retentionDays: 90,
    });
    const audioPath = await getAudioPathForUserTurn({
      userId,
      sessionExternalId: speakingId,
      turnId,
    });
    assert.ok(audioPath, 'audioPath must be stored in normalized speaking_sessions');
    assert.equal(storedSession.turns[0].audioDataUrl, undefined, 'audioDataUrl must be stripped');

    const [speakingRow] = await db
      .select()
      .from(speakingSessions)
      .where(eq(speakingSessions.userId, userId));
    assert.ok(speakingRow?.audioExpiresAt, 'audioExpiresAt must be set');
    assert.ok(
      speakingRow.audioExpiresAt.getTime() > Date.now() + 80 * 24 * 60 * 60 * 1000,
      'audioExpiresAt should be ~90 days in the future'
    );
    assert.equal(
      JSON.stringify(speakingRow.metricsJson).includes('data:audio/'),
      false,
      'No base64 audio may remain in speaking_sessions.metrics_json'
    );

    const downloaded = await readSpeakingAudioObject(audioPath);
    assert.ok(downloaded, 'Stored audio object should be readable');
    assert.equal(downloaded.buffer.toString('utf8'), sampleBytes.toString('utf8'));

    // Verify reading back normalized workspace
    const userDb = await readUserDb(testUser);
    assert.equal(userDb.submissions.length, 1);
    assert.equal(userDb.speakingSessions.length, 1);
    assert.ok(userDb.errorJournal.length >= 2);

    // Force expiration into past and run TTL purge
    await db
      .update(speakingSessions)
      .set({ audioExpiresAt: new Date(Date.now() - 60_000) })
      .where(eq(speakingSessions.id, speakingRow.id));
    const purgedAudio = await purgeExpiredSpeakingAudioObjects();
    assert.ok(purgedAudio >= 1, 'Expired speaking audio should be purged');
    const afterExpiryRead = await readSpeakingAudioObject(audioPath);
    assert.equal(afterExpiryRead, null, 'Expired audio file should be removed from storage');

    console.log('4. Verifying global complaints table + cross-user moderation...');
    const cmpId = `cmp_verify_${ts}`;
    await createNormalizedComplaint(userId, {
      id: cmpId,
      submissionId,
      taskNumber: 2,
      annotationId: 'ann_1',
      originalPhrase: 'often reduce',
      correction: 'often reduces',
      category: 'Grammar',
      reason: 'Stage 5 moderation test complaint',
      status: 'open',
      createdAt: new Date().toISOString(),
    });
    const staffList = await listComplaintsForAccess({ userId: userId + 9999, isStaff: true });
    assert.ok(staffList.some((c) => c.id === cmpId), 'Staff should see student complaint globally');
    const resolvedCmp = await updateNormalizedComplaintStatus({
      complaintId: cmpId,
      status: 'resolved',
      staffEmail: 'moderator@example.com',
    });
    assert.equal(resolvedCmp?.status, 'resolved');

    console.log('5. Verifying StudyPlan recalculation directly from PostgreSQL normalized tables...');
    const recalcResult = await autoRecalculateStudyPlanInDb({
      user: testUser,
      appDb: userDb,
      triggerSource: 'manual_recalculate',
    });
    assert.ok(
      (recalcResult.plan.adaptiveFocus?.submissionsAnalyzed ?? 0) >= 1,
      'Adaptive focus must count submitted essays from normalized essays table'
    );
    assert.ok(
      (recalcResult.plan.adaptiveFocus?.speakingSessionsAnalyzed ?? 0) >= 1,
      'Adaptive focus must count speaking sessions from normalized speaking_sessions table'
    );
    assert.ok(
      (recalcResult.plan.adaptiveFocus?.weakestWritingCriteria.length ?? 0) > 0,
      'Weakest writing criteria must be derived from essay_scores'
    );
    assert.ok(
      (recalcResult.plan.adaptiveFocus?.weakestSpeakingCriteria.length ?? 0) > 0,
      'Weakest speaking criteria must be derived from speaking_scores'
    );

    console.log('6. Verifying full JSON data export...');
    const exported = await exportFullUserDataJson(userId);
    assert.equal(exported.exportVersion, 'stage5-normalized-v1');
    assert.ok(Array.isArray(exported.submissions) && exported.submissions.length === 1);
    assert.ok(Array.isArray(exported.speakingSessions) && exported.speakingSessions.length === 1);
    assert.ok(Array.isArray(exported.errorJournal) && exported.errorJournal.length >= 2);
    assert.ok(exported.normalizedRecords && typeof exported.normalizedRecords === 'object');

    console.log('7. Verifying full account deletion across all PostgreSQL tables and Storage...');
    const purgeResult = await purgeAllUserDatabaseData(userId);
    assert.equal(purgeResult.remainingRowsTotal, 0, 'purgeAllUserDatabaseData must leave 0 rows');

    const tableCounts = await Promise.all([
      db.select({ c: sql<number>`count(*)::int` }).from(users).where(eq(users.id, userId)),
      db.select({ c: sql<number>`count(*)::int` }).from(essays).where(eq(essays.userId, userId)),
      db.select({ c: sql<number>`count(*)::int` }).from(essayScores).where(eq(essayScores.userId, userId)),
      db.select({ c: sql<number>`count(*)::int` }).from(speakingSessions).where(eq(speakingSessions.userId, userId)),
      db.select({ c: sql<number>`count(*)::int` }).from(speakingScores).where(eq(speakingScores.userId, userId)),
      db.select({ c: sql<number>`count(*)::int` }).from(mistakes).where(eq(mistakes.userId, userId)),
      db.select({ c: sql<number>`count(*)::int` }).from(complaints).where(eq(complaints.userId, userId)),
      db.select({ c: sql<number>`count(*)::int` }).from(studyPlans).where(eq(studyPlans.userId, userId)),
      db.select({ c: sql<number>`count(*)::int` }).from(userDiagnostics).where(eq(userDiagnostics.userId, userId)),
      db.select({ c: sql<number>`count(*)::int` }).from(userWorkspaces).where(eq(userWorkspaces.userId, userId)),
      db.select({ c: sql<number>`count(*)::int` }).from(toeflUserProgress).where(eq(toeflUserProgress.userId, userId)),
      db.select({ c: sql<number>`count(*)::int` }).from(subscriptions).where(eq(subscriptions.userId, userId)),
      db.select({ c: sql<number>`count(*)::int` }).from(subscriptionsLog).where(eq(subscriptionsLog.userId, userId)),
      db.select({ c: sql<number>`count(*)::int` }).from(paymentCheckouts).where(eq(paymentCheckouts.userId, userId)),
      db.select({ c: sql<number>`count(*)::int` }).from(promoRedemptions).where(eq(promoRedemptions.userId, userId)),
      db.select({ c: sql<number>`count(*)::int` }).from(aiUsage).where(eq(aiUsage.userId, userId)),
    ]);

    const independentTotal = tableCounts.reduce((acc, r) => acc + (r[0]?.c ?? 0), 0);
    assert.equal(independentTotal, 0, 'Every single user-scoped PostgreSQL table must have 0 rows');

    console.log('PASS: All Stage 5 verification checks passed with 0 residual rows!');
  } catch (err) {
    // Cleanup ephemeral user even on assertion failure
    await purgeAllUserDatabaseData(userId).catch(() => undefined);
    throw err;
  }
}

runVerification()
  .catch((err) => {
    console.error('Stage 5 verification failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await createPool().end();
  });
