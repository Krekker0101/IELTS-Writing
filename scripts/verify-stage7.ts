import 'dotenv/config';
import assert from 'node:assert/strict';
import { and, eq } from 'drizzle-orm';
import { createPool, db } from '../src/db/index.ts';
import { aiUsage, funnelEvents, users } from '../src/db/schema.ts';
import {
  getAdminFunnelAnalytics,
  recordFunnelEvent,
  redactTrialCheckResultForUser,
} from '../src/db/users.ts';
import type { FunnelEventName, TrialCheckResult } from '../src/types/ielts.ts';
import type { AcademicWordSetId } from '../src/types/toefl.ts';
import { PROMPT_VERSIONS, recordAiUsage } from '../server/config/ai.ts';
import { getPublicPlansCatalog, SERVER_PLAN_PRICING } from '../server/config/plans.ts';
import { ACADEMIC_WORD_SETS, TOEFL_WORDS } from '../server/toeflData/index.ts';
import { startGameSession } from '../server/toeflEngine.ts';
import { createDailyMissions, createWeeklyMissions, getIsoWeekStr, getTodayDateStr } from '../server/toeflStore.ts';

function isoDaysFromToday(days: number): string {
  const now = new Date();
  const utc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days);
  return new Date(utc).toISOString().slice(0, 10);
}

function buildMockPlayerProgress() {
  const today = getTodayDateStr();
  const week = getIsoWeekStr();
  return {
    xp: 0,
    level: 1,
    coins: 100,
    streakDays: 0,
    lastActivityDate: null,
    soundMuted: false,
    activeTheme: 'midnight-academy' as const,
    unlockedThemes: ['midnight-academy' as const],
    wordProgress: {},
    regionProgress: {
      1: {
        regionIndex: 1,
        unlocked: true,
        levelsCompleted: 0,
        bossDefeated: false,
        bestAccuracy: 0,
        starsEarned: 0,
      },
    },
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

async function main() {
  console.log('\n=== Stage 7 Verification ===\n');

  // 1. Server-driven Pricing Catalog & Exam-Date Sprint Calculation
  const examDate12 = isoDaysFromToday(12);
  const visiblePlans = getPublicPlansCatalog({ examDate: examDate12, countryCode: 'TJ' });
  assert.equal(visiblePlans.length, 3, 'Pricing catalog must expose 3 curated visible plans');
  assert.deepEqual(
    visiblePlans.map((p) => p.id),
    ['free', 'standard', 'sprint'],
    'Visible tiers must be free, standard, sprint in order'
  );
  const sprintPlan = visiblePlans.find((p) => p.id === 'sprint');
  assert.ok(sprintPlan, 'Sprint plan must exist');
  assert.equal(sprintPlan.recommendedDays, 12, 'Sprint days must auto-calculate from examDate');
  assert.equal(sprintPlan.examDateUsed, examDate12);

  const allPlans = getPublicPlansCatalog({ includeHidden: true, examDate: examDate12 });
  assert.equal(allPlans.length, 4, 'Hidden pro tier must remain intact when includeHidden=true');
  const hiddenPro = allPlans.find((p) => p.id === 'pro');
  assert.equal(hiddenPro?.hidden, true, 'Legacy pro tier must be marked hidden');

  // Ensure existing prices were never altered
  assert.equal(SERVER_PLAN_PRICING.sprint.usdPerDay, 0.9);
  assert.deepEqual(SERVER_PLAN_PRICING.standard.pricesUsd, {
    week: 5.9,
    month: 16.9,
    year: 129.0,
  });
  assert.deepEqual(SERVER_PLAN_PRICING.pro.pricesUsd, {
    week: 9.9,
    month: 29.9,
    year: 229.0,
  });
  console.log('[OK] 1. Server-driven plans catalog, hidden pro tier, and unchanged prices verified');

  // 2. Academic Vocabulary 5 Word Sets
  const expectedSetIds: AcademicWordSetId[] = ['awl', 'education', 'environment', 'technology', 'health'];
  assert.equal(ACADEMIC_WORD_SETS.length, 5);
  for (const id of expectedSetIds) {
    const meta = ACADEMIC_WORD_SETS.find((s) => s.id === id);
    assert.ok(meta && meta.wordCount > 0, `Word set "${id}" must exist and contain words`);
  }
  assert.ok(
    TOEFL_WORDS.every((w) => Array.isArray(w.wordSets) && w.wordSets.length > 0),
    'Every word in Academic Vocabulary must belong to >= 1 wordSet'
  );

  const vocabById = new Map(TOEFL_WORDS.map((w) => [w.id, w]));
  for (const wsId of expectedSetIds) {
    const started = startGameSession({
      db: { player: buildMockPlayerProgress(), sessions: {} },
      vocab: TOEFL_WORDS,
      gameId: 'word-rush',
      mode: 'normal',
      wordSet: wsId,
    });
    assert.ok(started.session.wordIds.length > 0, `Session for wordSet=${wsId} must select words`);
    for (const wid of started.session.wordIds) {
      const rec = vocabById.get(wid);
      assert.ok(rec?.wordSets?.includes(wsId), `Word ${wid} must belong to wordSet=${wsId}`);
    }
  }
  console.log(
    '[OK] 2. Academic Vocabulary 5 word packs verified:',
    ACADEMIC_WORD_SETS.map((s) => `${s.id}=${s.wordCount}`).join(', ')
  );

  // 3. Trial Check atomic 1-per-account limit, paywall redaction, ai_usage & 6-stage Conversion Funnel
  const ts = Date.now();
  const testEmail = `stage7_verify_${ts}@example.com`;
  const testSessionId = `ses-stage7-${ts}`;
  let createdUserId: number | null = null;

  try {
    const [insertedUser] = await db
      .insert(users)
      .values({
        uid: `uid-stage7-${ts}`,
        email: testEmail,
        displayName: 'Stage7 Verifier',
        role: 'user',
        emailVerified: true,
        authProvider: 'google.com',
        trialCheckUsed: false,
      })
      .returning({ id: users.id });
    assert.ok(insertedUser?.id, 'Must create temporary verification user');
    createdUserId = insertedUser.id;

    const fullTrialResult: TrialCheckResult = {
      mode: 'writing',
      promptText: 'Some people argue that universities should focus on practical skills.',
      text: 'In contemporary societies, tertiary institutions play a pivotal role...',
      wordCount: 258,
      overallBand: 6.5,
      bandLow: 6.0,
      bandHigh: 7.0,
      summaryTeaser: 'Хорошая структура эссе, но встречаются неточности в артиклях и коллокациях.',
      topTwoErrors: [
        {
          originalPhrase: 'many informations',
          correction: 'much information',
          category: 'Grammar & Syntax',
          explanation: 'Неисчисляемое существительное information не имеет формы множественного числа.',
        },
        {
          originalPhrase: 'make a research',
          correction: 'conduct research',
          category: 'Lexical Resource',
          explanation: 'В академическом английском используется устойчивая коллокация conduct research.',
        },
      ],
      totalErrorsFound: 5,
      totalCriteriaCount: 4,
      isVipUnlocked: false,
      modelUsed: 'internal-ielts-examiner',
      promptVersion: PROMPT_VERSIONS.trial_check_writing,
      createdAt: new Date().toISOString(),
      criteriaBreakdown: [
        { name: 'Task Response', band: 6.5, explanation: 'Good coverage.' },
        { name: 'Coherence and Cohesion', band: 6.5, explanation: 'Clear paragraphing.' },
        { name: 'Lexical Resource', band: 6.0, explanation: 'Some repetition.' },
        { name: 'Grammatical Range and Accuracy', band: 6.0, explanation: 'Minor slips.' },
      ],
      actionPlanSteps: ['Practice countable vs uncountable nouns.', 'Replace general verbs with academic collocations.'],
      sentenceRewrites: [
        {
          originalPhrase: 'many informations',
          correction: 'much information',
          category: 'Grammar & Syntax',
          explanation: 'Uncountable noun.',
        },
        {
          originalPhrase: 'make a research',
          correction: 'conduct research',
          category: 'Lexical Resource',
          explanation: 'Collocation.',
        },
        {
          originalPhrase: 'on the other sides',
          correction: 'on the other hand',
          category: 'Coherence & Cohesion',
          explanation: 'Fixed discourse marker.',
        },
      ],
      lockedPreview: {
        criteriaNames: [
          'Task Response',
          'Coherence and Cohesion',
          'Lexical Resource',
          'Grammatical Range and Accuracy',
        ],
        hiddenPlanStepsCount: 2,
        hiddenCorrectionsCount: 3,
      },
    };

    const freeRedacted = redactTrialCheckResultForUser(fullTrialResult, false);
    assert.equal(freeRedacted.isVipUnlocked, false);
    assert.equal(freeRedacted.overallBand, 6.5);
    assert.equal(freeRedacted.topTwoErrors.length, 2);
    assert.equal(freeRedacted.criteriaBreakdown, undefined, 'Non-VIP result must strip criteriaBreakdown');
    assert.equal(freeRedacted.actionPlanSteps, undefined, 'Non-VIP result must strip actionPlanSteps');
    assert.equal(freeRedacted.sentenceRewrites, undefined, 'Non-VIP result must strip sentenceRewrites');

    const vipUnlocked = redactTrialCheckResultForUser(fullTrialResult, true);
    assert.equal(vipUnlocked.isVipUnlocked, true);
    assert.equal(vipUnlocked.criteriaBreakdown?.length, 4);
    assert.equal(vipUnlocked.actionPlanSteps?.length, 2);
    assert.equal(vipUnlocked.sentenceRewrites?.length, 3);

    // Atomic 1-per-account check
    const firstLock = await db
      .update(users)
      .set({
        trialCheckUsed: true,
        trialCheckUsedAt: new Date(),
        trialCheckResultJson: fullTrialResult as unknown as Record<string, unknown>,
      })
      .where(and(eq(users.id, createdUserId), eq(users.trialCheckUsed, false)))
      .returning({ id: users.id });
    assert.equal(firstLock.length, 1, 'First trial check must lock user.trialCheckUsed atomically');

    const secondLock = await db
      .update(users)
      .set({ trialCheckUsed: true })
      .where(and(eq(users.id, createdUserId), eq(users.trialCheckUsed, false)))
      .returning({ id: users.id });
    assert.equal(secondLock.length, 0, 'Second trial check on same user must be rejected');

    await recordAiUsage({
      userId: createdUserId,
      feature: 'trial_check_writing',
      model: 'internal-ielts-examiner',
      promptVersion: PROMPT_VERSIONS.trial_check_writing,
      inputTokens: 120,
      outputTokens: 85,
    });
    const usageRows = await db
      .select({ id: aiUsage.id, feature: aiUsage.feature })
      .from(aiUsage)
      .where(eq(aiUsage.userId, createdUserId));
    assert.equal(usageRows.length, 1);
    assert.equal(usageRows[0].feature, 'trial_check_writing');
    console.log('[OK] 3. Trial check atomic lock, paywall redaction, and ai_usage verified');

    // Funnel 6 stages roundtrip
    const beforeFunnel = await getAdminFunnelAnalytics(7);
    const stages: FunnelEventName[] = [
      'landing_view',
      'signup',
      'trial_check_done',
      'paywall_view',
      'checkout_start',
      'payment_success',
    ];
    for (const ev of stages) {
      await recordFunnelEvent({
        eventName: ev,
        userId: ev === 'landing_view' ? null : createdUserId,
        sessionId: testSessionId,
        source: 'verify_stage7',
        metadata: { testRun: ts },
      });
    }
    const afterFunnel = await getAdminFunnelAnalytics(7);
    assert.ok(afterFunnel.totals.landingViews >= beforeFunnel.totals.landingViews + 1);
    assert.ok(afterFunnel.totals.signups >= beforeFunnel.totals.signups + 1);
    assert.ok(afterFunnel.totals.trialChecksDone >= beforeFunnel.totals.trialChecksDone + 1);
    assert.ok(afterFunnel.totals.paywallViews >= beforeFunnel.totals.paywallViews + 1);
    assert.ok(afterFunnel.totals.checkoutStarts >= beforeFunnel.totals.checkoutStarts + 1);
    assert.ok(afterFunnel.totals.paymentSuccesses >= beforeFunnel.totals.paymentSuccesses + 1);
    assert.equal(afterFunnel.stages.length, 6);
    console.log('[OK] 4. Conversion funnel (6 stages) PostgreSQL roundtrip & aggregation verified');
  } finally {
    await db.delete(funnelEvents).where(eq(funnelEvents.sessionId, testSessionId));
    if (createdUserId) {
      await db.delete(aiUsage).where(eq(aiUsage.userId, createdUserId));
      await db.delete(users).where(eq(users.id, createdUserId));
    }
    await createPool().end();
  }

  console.log('\n=== Stage 7 Verification PASSED ===\n');
}

main().catch((err) => {
  console.error('\nStage 7 Verification FAILED:', err);
  process.exit(1);
});
