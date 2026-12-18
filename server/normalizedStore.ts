import { and, desc, eq, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import {
  aiUsage,
  complaints,
  essays,
  essayScores,
  globalCatalog,
  mistakes,
  notificationLogs,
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
import type {
  AnnotationCategory,
  ComplaintRecord,
  DraftEntry,
  ErrorJournalEntry,
  MockTest,
  SpeakingEvaluation,
  SpeakingMockTest,
  SpeakingPartNumber,
  SpeakingSessionRecord,
  SpeakingTopic,
  SpeakingTurnRecord,
  Submission,
  TaskEvaluation,
  TaskNumber,
  TaskSubmissionPart,
  WritingTask,
} from '../src/types/ielts.ts';
import { extractSentenceSnippetFromText } from '../src/utils/sentenceSnippet.ts';
import { AUDIO_STORAGE_CONFIG, computeAudioExpiresAt } from './config/storage.ts';
import {
  deleteAllUserSpeakingAudio,
  deleteSpeakingAudioObject,
  storeSpeakingTurnAudio,
} from './storage/audioStorage.ts';
import {
  SEED_MOCK_TESTS,
  SEED_SPEAKING_MOCK_TESTS,
  SEED_SPEAKING_TOPICS,
  SEED_TASKS,
} from './seedData.ts';

function roundHalf(n: number): number {
  return Math.round(Math.max(0, Math.min(9, n)) * 2) / 2;
}

export function extractEssayCriterionBands(evaluation: TaskEvaluation): {
  overall: number;
  trTa: number;
  cc: number;
  lr: number;
  gra: number;
  bandLow: number;
  bandHigh: number;
} {
  const overall = roundHalf(Number(evaluation.taskBand) || 5.0);
  let trTa = overall;
  let cc = overall;
  let lr = overall;
  let gra = overall;

  for (const c of evaluation.criteria ?? []) {
    const name = (c.name || '').toLowerCase();
    const band = roundHalf(Number(c.band) || overall);
    if (name.includes('task')) trTa = band;
    else if (name.includes('coher')) cc = band;
    else if (name.includes('lex')) lr = band;
    else if (name.includes('gram')) gra = band;
  }

  const bandLow =
    typeof evaluation.bandLow === 'number' && Number.isFinite(evaluation.bandLow)
      ? roundHalf(evaluation.bandLow)
      : Math.max(0, roundHalf(overall - 0.5));
  const bandHigh =
    typeof evaluation.bandHigh === 'number' && Number.isFinite(evaluation.bandHigh)
      ? roundHalf(evaluation.bandHigh)
      : Math.min(9, roundHalf(overall + 0.5));

  return {
    overall,
    trTa,
    cc,
    lr,
    gra,
    bandLow,
    bandHigh,
  };
}

export function extractSpeakingCriterionBands(evaluation: SpeakingEvaluation): {
  overall: number;
  fc: number;
  lr: number;
  gra: number;
  p: number;
} {
  const overall = roundHalf(Number(evaluation.speakingBand) || 5.0);
  let fc = overall;
  let lr = overall;
  let gra = overall;
  let p = overall;

  for (const c of evaluation.criteria ?? []) {
    const name = (c.name || '').toLowerCase();
    const band = roundHalf(Number(c.band) || overall);
    if (name.includes('fluen') || name.includes('coher')) fc = band;
    else if (name.includes('lex')) lr = band;
    else if (name.includes('gram')) gra = band;
    else if (name.includes('pron')) p = band;
  }

  return { overall, fc, lr, gra, p };
}

function countWordsSimple(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export async function upsertNormalizedDraft(userId: number, draft: DraftEntry): Promise<void> {
  const combinedText =
    draft.task1Text && draft.task2Text
      ? `${draft.task1Text}\n\n---\n\n${draft.task2Text}`
      : draft.task2Text || draft.task1Text || '';
  const wordCount = countWordsSimple(draft.task1Text || '') + countWordsSimple(draft.task2Text || '');
  const taskNumber = draft.key.includes('t1') ? 1 : 2;
  const updatedAt = draft.updatedAt ? new Date(draft.updatedAt) : new Date();
  const createdAt = draft.startedAtIso ? new Date(draft.startedAtIso) : updatedAt;

  await db
    .insert(essays)
    .values({
      userId,
      submissionId: null,
      draftKey: draft.key,
      taskId: draft.key.replace(/^task_/, ''),
      taskNumber,
      version: 1,
      taskType: 'Draft',
      promptText: '',
      text: combinedText,
      wordCount,
      status: 'draft',
      format: 'academic',
      mode: 'practice',
      isMock: draft.key.startsWith('mock_'),
      mockTestId: draft.key.startsWith('mock_') ? draft.key.replace(/^mock_/, '') : null,
      timeSpentSec: 0,
      metadataJson: {
        task1Text: draft.task1Text ?? '',
        task2Text: draft.task2Text ?? '',
        remainingSeconds: draft.remainingSeconds ?? 0,
        startedAtIso: draft.startedAtIso ?? createdAt.toISOString(),
        bookmarked: Boolean(draft.bookmarked),
        bookmarkedAt: draft.bookmarkedAt ?? null,
        bookmarkTitle: draft.bookmarkTitle ?? null,
      },
      createdAt,
      updatedAt,
    })
    .onConflictDoUpdate({
      target: [essays.userId, essays.draftKey],
      set: {
        text: combinedText,
        wordCount,
        metadataJson: {
          task1Text: draft.task1Text ?? '',
          task2Text: draft.task2Text ?? '',
          remainingSeconds: draft.remainingSeconds ?? 0,
          startedAtIso: draft.startedAtIso ?? createdAt.toISOString(),
          bookmarked: Boolean(draft.bookmarked),
          bookmarkedAt: draft.bookmarkedAt ?? null,
          bookmarkTitle: draft.bookmarkTitle ?? null,
        },
        updatedAt,
      },
    });
}

export async function deleteNormalizedDraft(userId: number, draftKey: string): Promise<void> {
  await db
    .delete(essays)
    .where(and(eq(essays.userId, userId), eq(essays.draftKey, draftKey), eq(essays.status, 'draft')));
}

export async function syncNormalizedSubmission(userId: number, submission: Submission): Promise<void> {
  const parts: Array<TaskSubmissionPart | undefined> = [submission.task1, submission.task2];

  for (const part of parts) {
    if (!part) continue;
    for (const rev of part.revisions) {
      const createdAt = rev.createdAt ? new Date(rev.createdAt) : new Date(submission.createdAt);
      const updatedAt = submission.updatedAt ? new Date(submission.updatedAt) : createdAt;
      const meta: Record<string, unknown> = {
        timeDistribution: part.timeDistribution ?? null,
        focusEvents: submission.focusEvents ?? null,
        sessionIntegrity: submission.sessionIntegrity ?? 'standard',
        bookmarked: Boolean(submission.bookmarked),
        bookmarkedAt: submission.bookmarkedAt ?? null,
        bookmarkNote: submission.bookmarkNote ?? null,
        overallWritingBand: submission.overallWritingBand ?? null,
        resolvedAnnotations: rev.resolvedAnnotations ?? null,
        comparisonReport: rev.comparisonReport ?? null,
      };

      const [essayRow] = await db
        .insert(essays)
        .values({
          userId,
          submissionId: submission.id,
          draftKey: null,
          taskId: part.taskId,
          taskTitle: part.taskTitle,
          taskNumber: part.taskNumber,
          version: rev.version,
          taskType: part.taskType,
          promptText: part.promptSnapshot,
          text: rev.essayText,
          wordCount: rev.wordCount,
          status: 'submitted',
          format: submission.format,
          mode: submission.mode,
          engineMode: submission.engineMode ?? null,
          isMock: submission.mode === 'mock',
          mockTestId: submission.mockTestId ?? null,
          mockTestTitle: submission.mockTestTitle ?? null,
          timeSpentSec: Math.max(0, Math.round(part.timeSpentSec || 0)),
          metadataJson: meta,
          createdAt,
          updatedAt,
        })
        .onConflictDoUpdate({
          target: [essays.userId, essays.submissionId, essays.taskNumber, essays.version],
          set: {
            text: rev.essayText,
            wordCount: rev.wordCount,
            timeSpentSec: Math.max(0, Math.round(part.timeSpentSec || 0)),
            metadataJson: meta,
            updatedAt,
          },
        })
        .returning({ id: essays.id });

      const primaryBands = extractEssayCriterionBands(rev.evaluation);
      await db
        .insert(essayScores)
        .values({
          essayId: essayRow.id,
          userId,
          role: 'primary',
          engine: rev.evaluation.engineUsed ?? 'external_ai',
          overall: primaryBands.overall,
          trTa: primaryBands.trTa,
          cc: primaryBands.cc,
          lr: primaryBands.lr,
          gra: primaryBands.gra,
          bandLow: primaryBands.bandLow,
          bandHigh: primaryBands.bandHigh,
          modelUsed: rev.evaluation.model_used ?? rev.evaluation.modelVersion ?? null,
          promptVersion: rev.evaluation.prompt_version ?? null,
          feedbackJson: rev.evaluation as unknown as Record<string, unknown>,
          createdAt,
        })
        .onConflictDoUpdate({
          target: [essayScores.essayId, essayScores.role],
          set: {
            engine: rev.evaluation.engineUsed ?? 'external_ai',
            overall: primaryBands.overall,
            trTa: primaryBands.trTa,
            cc: primaryBands.cc,
            lr: primaryBands.lr,
            gra: primaryBands.gra,
            bandLow: primaryBands.bandLow,
            bandHigh: primaryBands.bandHigh,
            modelUsed: rev.evaluation.model_used ?? rev.evaluation.modelVersion ?? null,
            promptVersion: rev.evaluation.prompt_version ?? null,
            feedbackJson: rev.evaluation as unknown as Record<string, unknown>,
          },
        });

      if (rev.secondaryEvaluation) {
        const secBands = extractEssayCriterionBands(rev.secondaryEvaluation);
        await db
          .insert(essayScores)
          .values({
            essayId: essayRow.id,
            userId,
            role: 'secondary',
            engine: rev.secondaryEvaluation.engineUsed ?? 'external_ai',
            overall: secBands.overall,
            trTa: secBands.trTa,
            cc: secBands.cc,
            lr: secBands.lr,
            gra: secBands.gra,
            bandLow: secBands.bandLow,
            bandHigh: secBands.bandHigh,
            modelUsed: rev.secondaryEvaluation.model_used ?? rev.secondaryEvaluation.modelVersion ?? null,
            promptVersion: rev.secondaryEvaluation.prompt_version ?? null,
            feedbackJson: rev.secondaryEvaluation as unknown as Record<string, unknown>,
            createdAt,
          })
          .onConflictDoUpdate({
            target: [essayScores.essayId, essayScores.role],
            set: {
              engine: rev.secondaryEvaluation.engineUsed ?? 'external_ai',
              overall: secBands.overall,
              trTa: secBands.trTa,
              cc: secBands.cc,
              lr: secBands.lr,
              gra: secBands.gra,
              bandLow: secBands.bandLow,
              bandHigh: secBands.bandHigh,
              modelUsed: rev.secondaryEvaluation.model_used ?? rev.secondaryEvaluation.modelVersion ?? null,
              promptVersion: rev.secondaryEvaluation.prompt_version ?? null,
              feedbackJson: rev.secondaryEvaluation as unknown as Record<string, unknown>,
            },
          });
      }
    }
  }
}

export async function syncNormalizedSpeakingSession(
  userId: number,
  session: SpeakingSessionRecord,
  options?: { storeAudio?: boolean; retentionDays?: number }
): Promise<SpeakingSessionRecord> {
  const storeAudio = options?.storeAudio !== false;
  const retentionDays = options?.retentionDays ?? AUDIO_STORAGE_CONFIG.retentionDays;
  const createdAt = session.createdAt ? new Date(session.createdAt) : new Date();
  let primaryAudioPath: string | null = null;
  let audioExpiresAt: Date | null = null;

  const cleanTurns: SpeakingTurnRecord[] = [];
  for (const turn of session.turns ?? []) {
    let audioPath = turn.audioPath;

    if (storeAudio && turn.audioDataUrl && turn.audioDataUrl.startsWith('data:audio/')) {
      const stored = await storeSpeakingTurnAudio({
        userId,
        sessionId: session.id,
        turnId: turn.id,
        audioDataUrl: turn.audioDataUrl,
        retentionDays,
      });
      if (stored) {
        audioPath = stored.storagePath;
        if (!audioExpiresAt || stored.expiresAt > audioExpiresAt) {
          audioExpiresAt = stored.expiresAt;
        }
      }
    } else if (!storeAudio) {
      audioPath = undefined;
    }

    if (audioPath && !primaryAudioPath) {
      primaryAudioPath = audioPath;
      if (!audioExpiresAt) {
        audioExpiresAt = computeAudioExpiresAt(createdAt, retentionDays);
      }
    }

    const { audioDataUrl: _stripBase64, ...restTurn } = turn;
    cleanTurns.push({
      ...restTurn,
      ...(audioPath ? { audioPath } : {}),
    });
  }

  const questionSummary = cleanTurns[0]?.questionText || session.title;
  const transcriptSummary = cleanTurns
    .map((t, idx) => `Q${idx + 1} (${t.questionText}): ${t.transcript}`)
    .join('\n');

  const avgWpm =
    cleanTurns.length > 0
      ? Math.round(
          cleanTurns.reduce((sum, t) => sum + (t.fluencySignals?.estimatedWpm || 0), 0) /
            cleanTurns.length
        )
      : 0;
  const totalPauses = cleanTurns.reduce((sum, t) => sum + (t.fluencySignals?.longPausesCount || 0), 0);
  const totalFillers = cleanTurns.reduce((sum, t) => sum + (t.fluencySignals?.fillerWordsCount || 0), 0);

  const metricsJson: Record<string, unknown> = {
    avgWpm,
    totalPauses,
    totalFillers,
    turns: cleanTurns,
    focusEvents: session.focusEvents ?? [],
    sessionIntegrity: session.sessionIntegrity ?? 'standard',
  };

  const [sessionRow] = await db
    .insert(speakingSessions)
    .values({
      externalId: session.id,
      userId,
      topicId: session.topicId ?? null,
      mockTestId: session.mockTestId ?? null,
      title: session.title,
      part: session.part ?? null,
      isFullMock: Boolean(session.isFullMock),
      mode: session.mode,
      question: questionSummary,
      transcript: transcriptSummary,
      audioPath: primaryAudioPath,
      audioExpiresAt,
      durationSec: Math.max(0, Math.round(session.durationSec || 0)),
      metricsJson,
      createdAt,
    })
    .onConflictDoUpdate({
      target: [speakingSessions.userId, speakingSessions.externalId],
      set: {
        audioPath: primaryAudioPath,
        audioExpiresAt,
        transcript: transcriptSummary,
        metricsJson,
      },
    })
    .returning({ id: speakingSessions.id });

  const bands = extractSpeakingCriterionBands(session.evaluation);
  await db
    .insert(speakingScores)
    .values({
      sessionId: sessionRow.id,
      userId,
      overall: bands.overall,
      fc: bands.fc,
      lr: bands.lr,
      gra: bands.gra,
      p: bands.p,
      modelUsed: session.evaluation.model_used ?? null,
      promptVersion: session.evaluation.prompt_version ?? null,
      feedbackJson: session.evaluation as unknown as Record<string, unknown>,
      createdAt,
    })
    .onConflictDoUpdate({
      target: [speakingScores.sessionId],
      set: {
        overall: bands.overall,
        fc: bands.fc,
        lr: bands.lr,
        gra: bands.gra,
        p: bands.p,
        modelUsed: session.evaluation.model_used ?? null,
        promptVersion: session.evaluation.prompt_version ?? null,
        feedbackJson: session.evaluation as unknown as Record<string, unknown>,
      },
    });

  // Sync speaking mistakes into normalized mistakes table
  await syncSpeakingMistakesForSession(userId, { ...session, turns: cleanTurns });

  return {
    ...session,
    turns: cleanTurns,
  };
}

export async function syncSpeakingMistakesForSession(
  userId: number,
  session: SpeakingSessionRecord
): Promise<void> {
  const existingMasteryRows = await db
    .select({
      ruleKey: mistakes.ruleKey,
      masteryStreak: mistakes.masteryStreak,
      mastered: mistakes.mastered,
    })
    .from(mistakes)
    .where(eq(mistakes.userId, userId));

  const masteryMap = new Map<string, { streak: number; mastered: boolean }>();
  for (const r of existingMasteryRows) {
    const prev = masteryMap.get(r.ruleKey);
    if (!prev || r.masteryStreak > prev.streak || (r.mastered && !prev.mastered)) {
      masteryMap.set(r.ruleKey, { streak: r.masteryStreak, mastered: r.mastered });
    }
  }

  await db
    .delete(mistakes)
    .where(
      and(
        eq(mistakes.userId, userId),
        eq(mistakes.sourceType, 'speaking'),
        eq(mistakes.sourceId, session.id)
      )
    );

  const rowsToInsert: Array<typeof mistakes.$inferInsert> = [];
  const createdAt = session.createdAt ? new Date(session.createdAt) : new Date();

  for (const turn of session.turns ?? []) {
    for (const ann of turn.annotations ?? []) {
      if (ann.severity !== 'error') continue;
      const subRule = ann.subRule || ann.category;
      const ruleKey = `${ann.category}::${subRule}`.toLowerCase();
      const m = masteryMap.get(ruleKey);
      rowsToInsert.push({
        userId,
        sourceType: 'speaking',
        sourceId: session.id,
        ruleKey,
        subRule,
        category: ann.category,
        original: ann.wordOrPhrase,
        corrected: ann.minimalCorrection,
        explanation: ann.explanation,
        sentenceSnippet: turn.transcript.slice(0, 220),
        taskTitle: session.title,
        taskType: `Speaking Part ${turn.part}`,
        engineUsed: 'external_ai',
        resolved: false,
        masteryStreak: m?.streak ?? 0,
        mastered: m?.mastered ?? false,
        createdAt,
      });
    }
  }

  if (rowsToInsert.length > 0) {
    await db.insert(mistakes).values(rowsToInsert);
  }
}

export async function syncWritingMistakesForSubmission(
  userId: number,
  submission: Submission,
  previousJournal?: ErrorJournalEntry[]
): Promise<void> {
  const masteryMap = new Map<string, { streak: number; mastered: boolean }>();
  for (const entry of previousJournal ?? []) {
    masteryMap.set(entry.key.toLowerCase(), {
      streak: entry.masteryStreak,
      mastered: entry.mastered,
    });
  }

  const existingMasteryRows = await db
    .select({
      ruleKey: mistakes.ruleKey,
      masteryStreak: mistakes.masteryStreak,
      mastered: mistakes.mastered,
    })
    .from(mistakes)
    .where(eq(mistakes.userId, userId));

  for (const r of existingMasteryRows) {
    const prev = masteryMap.get(r.ruleKey);
    if (!prev || r.masteryStreak > prev.streak || (r.mastered && !prev.mastered)) {
      masteryMap.set(r.ruleKey, { streak: r.masteryStreak, mastered: r.mastered });
    }
  }

  await db
    .delete(mistakes)
    .where(
      and(
        eq(mistakes.userId, userId),
        eq(mistakes.sourceType, 'writing'),
        eq(mistakes.sourceId, submission.id)
      )
    );

  const rowsToInsert: Array<typeof mistakes.$inferInsert> = [];
  for (const part of [submission.task1, submission.task2]) {
    if (!part || part.revisions.length === 0) continue;
    const latest = part.revisions[part.revisions.length - 1];
    const resolvedMap = latest.resolvedAnnotations ?? {};
    const createdAt = latest.createdAt ? new Date(latest.createdAt) : new Date(submission.createdAt);

    for (const ann of latest.evaluation.annotations ?? []) {
      if (ann.severity !== 'error') continue;
      const subRule = ann.subRule || ann.category;
      const ruleKey = `${ann.category}::${subRule}`.toLowerCase();
      const resState = resolvedMap[ann.id];
      const isResolved = resState?.status === 'accepted' || resState?.status === 'edited';
      const sentenceSnippet =
        extractSentenceSnippetFromText(
          latest.essayText,
          ann.originalPhrase,
          ann.startIndex,
          ann.endIndex
        ) ?? undefined;
      const m = masteryMap.get(ruleKey);
      rowsToInsert.push({
        userId,
        sourceType: 'writing',
        sourceId: submission.id,
        ruleKey,
        subRule,
        category: ann.category,
        original: ann.originalPhrase,
        corrected: resState?.customText || ann.correction,
        explanation: ann.explanation,
        sentenceSnippet: sentenceSnippet ?? null,
        taskTitle: part.taskTitle,
        taskType: part.taskType,
        engineUsed: latest.evaluation.engineUsed ?? 'external_ai',
        resolved: isResolved,
        masteryStreak: m?.streak ?? 0,
        mastered: m?.mastered ?? false,
        createdAt,
      });
    }
  }

  if (rowsToInsert.length > 0) {
    await db.insert(mistakes).values(rowsToInsert);
  }
}

export async function updateMistakeMasteryInDb(params: {
  userId: number;
  ruleKey?: string;
  subRule?: string;
  category?: string;
  isCorrect: boolean;
}): Promise<void> {
  const { userId, ruleKey, subRule, category, isCorrect } = params;
  const userRows = await db.select().from(mistakes).where(eq(mistakes.userId, userId));
  const matching = userRows.filter(
    (m) =>
      (ruleKey && m.ruleKey === ruleKey.toLowerCase()) ||
      (subRule && m.subRule.toLowerCase() === subRule.toLowerCase()) ||
      (!ruleKey && !subRule && category && m.category === category)
  );
  if (matching.length === 0) return;
  const targetKeys = Array.from(new Set(matching.map((m) => m.ruleKey)));
  const maxStreak = matching.reduce((acc, m) => Math.max(acc, m.masteryStreak), 0);
  const nextStreak = isCorrect ? maxStreak + 1 : 0;
  const nextMastered = isCorrect && nextStreak >= 3;

  await db
    .update(mistakes)
    .set({
      masteryStreak: nextStreak,
      mastered: nextMastered,
    })
    .where(and(eq(mistakes.userId, userId), inArray(mistakes.ruleKey, targetKeys)));
}

export async function loadNormalizedEssaysAndDrafts(userId: number): Promise<{
  submissions: Submission[];
  drafts: Record<string, DraftEntry>;
}> {
  const [essayRows, scoreRows] = await Promise.all([
    db
      .select()
      .from(essays)
      .where(eq(essays.userId, userId))
      .orderBy(desc(essays.createdAt)),
    db.select().from(essayScores).where(eq(essayScores.userId, userId)),
  ]);

  const scoresByEssayId = new Map<
    number,
    {
      primary?: typeof essayScores.$inferSelect;
      secondary?: typeof essayScores.$inferSelect;
    }
  >();
  for (const s of scoreRows) {
    const existing = scoresByEssayId.get(s.essayId) ?? {};
    if (s.role === 'secondary') existing.secondary = s;
    else existing.primary = s;
    scoresByEssayId.set(s.essayId, existing);
  }

  const drafts: Record<string, DraftEntry> = {};
  const submissionMap = new Map<string, Submission>();

  for (const row of essayRows) {
    const meta = (row.metadataJson ?? {}) as Record<string, unknown>;
    if (row.status === 'draft' && row.draftKey) {
      drafts[row.draftKey] = {
        key: row.draftKey,
        task1Text:
          typeof meta.task1Text === 'string'
            ? meta.task1Text
            : row.taskNumber === 1
            ? row.text
            : '',
        task2Text:
          typeof meta.task2Text === 'string'
            ? meta.task2Text
            : row.taskNumber === 2
            ? row.text
            : '',
        remainingSeconds: typeof meta.remainingSeconds === 'number' ? meta.remainingSeconds : 0,
        startedAtIso:
          typeof meta.startedAtIso === 'string' ? meta.startedAtIso : row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        bookmarked: typeof meta.bookmarked === 'boolean' ? meta.bookmarked : undefined,
        bookmarkedAt: typeof meta.bookmarkedAt === 'string' ? meta.bookmarkedAt : undefined,
        bookmarkTitle: typeof meta.bookmarkTitle === 'string' ? meta.bookmarkTitle : undefined,
      };
      continue;
    }

    if (row.status === 'submitted' && row.submissionId) {
      let sub = submissionMap.get(row.submissionId);
      if (!sub) {
        sub = {
          id: row.submissionId,
          mode: (row.mode as Submission['mode']) || 'practice',
          format: row.format === 'general' ? 'general' : 'academic',
          engineMode: (row.engineMode as Submission['engineMode']) || undefined,
          mockTestId: row.mockTestId ?? undefined,
          mockTestTitle: row.mockTestTitle ?? undefined,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
          overallWritingBand:
            typeof meta.overallWritingBand === 'number' ? meta.overallWritingBand : undefined,
          bookmarked: Boolean(meta.bookmarked) || undefined,
          bookmarkedAt: typeof meta.bookmarkedAt === 'string' ? meta.bookmarkedAt : undefined,
          bookmarkNote: typeof meta.bookmarkNote === 'string' ? meta.bookmarkNote : undefined,
          focusEvents: Array.isArray(meta.focusEvents)
            ? (meta.focusEvents as Submission['focusEvents'])
            : undefined,
          sessionIntegrity:
            meta.sessionIntegrity === 'interrupted' ? 'interrupted' : 'standard',
        };
        submissionMap.set(row.submissionId, sub);
      }

      const rowScores = scoresByEssayId.get(row.id);
      const rawPrimary = (rowScores?.primary?.feedbackJson ?? {
        taskBand: rowScores?.primary?.overall ?? 5.0,
        bandLow: rowScores?.primary?.bandLow ?? Math.max(0, roundHalf((rowScores?.primary?.overall ?? 5.0) - 0.5)),
        bandHigh: rowScores?.primary?.bandHigh ?? Math.min(9, roundHalf((rowScores?.primary?.overall ?? 5.0) + 0.5)),
        criteria: [],
        summary: '',
        topPriorities: [],
        contentChecklist: [],
        annotations: [],
      }) as unknown as TaskEvaluation;
      const primaryEval: TaskEvaluation = {
        ...rawPrimary,
        bandLow:
          rawPrimary.bandLow ??
          rowScores?.primary?.bandLow ??
          Math.max(0, roundHalf((rawPrimary.taskBand ?? 5.0) - 0.5)),
        bandHigh:
          rawPrimary.bandHigh ??
          rowScores?.primary?.bandHigh ??
          Math.min(9, roundHalf((rawPrimary.taskBand ?? 5.0) + 0.5)),
      };

      const revision = {
        version: row.version,
        essayText: row.text,
        wordCount: row.wordCount,
        createdAt: row.createdAt.toISOString(),
        evaluation: primaryEval,
        secondaryEvaluation: rowScores?.secondary
          ? (rowScores.secondary.feedbackJson as unknown as TaskEvaluation)
          : undefined,
        comparisonReport: meta.comparisonReport
          ? (meta.comparisonReport as Submission['task1'] extends infer P
              ? P extends { revisions: Array<infer R> }
                ? R extends { comparisonReport?: infer C }
                  ? C
                  : never
                : never
              : never)
          : undefined,
        resolvedAnnotations: meta.resolvedAnnotations as
          | Record<string, { status: 'accepted' | 'rejected' | 'edited'; customText?: string; updatedAt: string }>
          | undefined,
      };

      const targetKey = row.taskNumber === 1 ? 'task1' : 'task2';
      let part = sub[targetKey];
      if (!part) {
        part = {
          taskId: row.taskId ?? '',
          taskTitle: row.taskTitle ?? 'Writing Task',
          taskType: row.taskType,
          taskNumber: (row.taskNumber === 1 ? 1 : 2) as TaskNumber,
          promptSnapshot: row.promptText,
          revisions: [],
          timeSpentSec: row.timeSpentSec,
          timeDistribution: meta.timeDistribution as TaskSubmissionPart['timeDistribution'],
        };
        sub[targetKey] = part;
      }
      part.revisions.push(revision);
      part.revisions.sort((a, b) => a.version - b.version);
    }
  }

  const submissions = Array.from(submissionMap.values()).sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
  return { submissions, drafts };
}

export async function loadNormalizedSpeakingSessions(
  userId: number
): Promise<SpeakingSessionRecord[]> {
  const [sessionRows, scoreRows] = await Promise.all([
    db
      .select()
      .from(speakingSessions)
      .where(eq(speakingSessions.userId, userId))
      .orderBy(desc(speakingSessions.createdAt)),
    db.select().from(speakingScores).where(eq(speakingScores.userId, userId)),
  ]);

  const scoreBySessionId = new Map<number, typeof speakingScores.$inferSelect>();
  for (const sc of scoreRows) {
    scoreBySessionId.set(sc.sessionId, sc);
  }

  return sessionRows.map((row) => {
    const metrics = (row.metricsJson ?? {}) as Record<string, unknown>;
    const rawTurns = Array.isArray(metrics.turns) ? (metrics.turns as SpeakingTurnRecord[]) : [];
    const turns = rawTurns.map((t) => {
      const { audioDataUrl: _strip, ...clean } = t;
      return clean;
    });
    const scoreRow = scoreBySessionId.get(row.id);
    const evaluation: SpeakingEvaluation = scoreRow
      ? (scoreRow.feedbackJson as unknown as SpeakingEvaluation)
      : {
          speakingBand: 5.5,
          isPartialPractice: !row.isFullMock,
          criteria: [],
          summary: '',
          strengths: [],
          topPriorities: [],
          nextRecommendedExercise: '',
        };

    return {
      id: row.externalId,
      topicId: row.topicId ?? undefined,
      mockTestId: row.mockTestId ?? undefined,
      title: row.title,
      part:
        row.part === 1 || row.part === 2 || row.part === 3
          ? (row.part as SpeakingPartNumber)
          : undefined,
      isFullMock: row.isFullMock,
      mode: (row.mode as SpeakingSessionRecord['mode']) || 'practice',
      createdAt: row.createdAt.toISOString(),
      durationSec: row.durationSec,
      turns,
      evaluation,
      focusEvents: Array.isArray(metrics.focusEvents)
        ? (metrics.focusEvents as SpeakingSessionRecord['focusEvents'])
        : [],
      sessionIntegrity: metrics.sessionIntegrity === 'interrupted' ? 'interrupted' : 'standard',
    };
  });
}

export async function updateSpeakingSessionImprovedAnswer(params: {
  userId: number;
  sessionExternalId: string;
  improvedAnswer: string;
  improvedAnswerNotes: string;
  improvedTurns: Array<{ part?: number; questionText: string; improvedTranscript: string }>;
}): Promise<SpeakingEvaluation | null> {
  const [row] = await db
    .select()
    .from(speakingSessions)
    .where(
      and(
        eq(speakingSessions.userId, params.userId),
        eq(speakingSessions.externalId, params.sessionExternalId)
      )
    )
    .limit(1);
  if (!row) return null;

  const [scoreRow] = await db
    .select()
    .from(speakingScores)
    .where(eq(speakingScores.sessionId, row.id))
    .limit(1);
  if (!scoreRow) return null;

  const currentEval = (scoreRow.feedbackJson ?? {}) as unknown as SpeakingEvaluation;
  const nextEval: SpeakingEvaluation = {
    ...currentEval,
    improvedAnswer: params.improvedAnswer,
    improvedAnswerNotes: params.improvedAnswerNotes,
    improvedTurns: params.improvedTurns,
  };

  await db
    .update(speakingScores)
    .set({
      feedbackJson: nextEval as unknown as Record<string, unknown>,
    })
    .where(eq(speakingScores.id, scoreRow.id));

  return nextEval;
}

export async function loadNormalizedErrorJournal(
  userId: number,
  submissions?: Submission[]
): Promise<ErrorJournalEntry[]> {
  const rows = await db
    .select()
    .from(mistakes)
    .where(eq(mistakes.userId, userId))
    .orderBy(desc(mistakes.createdAt));

  if (rows.length === 0) return [];

  let totalWordsEvaluated = 0;
  for (const sub of submissions ?? []) {
    for (const part of [sub.task1, sub.task2]) {
      const latest = part?.revisions[part.revisions.length - 1];
      if (latest) totalWordsEvaluated += Math.max(1, latest.wordCount);
    }
  }
  const denom = Math.max(100, totalWordsEvaluated);

  const bucket = new Map<
    string,
    {
      key: string;
      subRule: string;
      category: AnnotationCategory;
      occurrences: number;
      wasCorrectedCount: number;
      masteryStreak: number;
      mastered: boolean;
      lastSeenAt: string;
      examples: ErrorJournalEntry['examples'];
    }
  >();

  for (const r of rows) {
    const createdIso = r.createdAt.toISOString();
    const existing = bucket.get(r.ruleKey);
    const example = {
      submissionId: r.sourceId,
      taskTitle: r.taskTitle ?? (r.sourceType === 'speaking' ? 'Speaking Session' : 'Writing Task'),
      taskType: r.taskType ?? undefined,
      engineUsed: (r.engineUsed as 'internal' | 'external_ai') ?? 'external_ai',
      originalPhrase: r.original,
      sentenceSnippet: r.sentenceSnippet ?? undefined,
      correction: r.corrected,
      explanation: r.explanation,
      resolved: r.resolved,
      createdAt: createdIso,
    };

    if (existing) {
      existing.occurrences += 1;
      if (r.resolved) existing.wasCorrectedCount += 1;
      existing.masteryStreak = Math.max(existing.masteryStreak, r.masteryStreak);
      existing.mastered = existing.mastered || r.mastered;
      if (createdIso > existing.lastSeenAt) existing.lastSeenAt = createdIso;
      if (existing.examples.length < 20) existing.examples.push(example);
    } else {
      bucket.set(r.ruleKey, {
        key: r.ruleKey,
        subRule: r.subRule,
        category: r.category as AnnotationCategory,
        occurrences: 1,
        wasCorrectedCount: r.resolved ? 1 : 0,
        masteryStreak: r.masteryStreak,
        mastered: r.mastered,
        lastSeenAt: createdIso,
        examples: [example],
      });
    }
  }

  return Array.from(bucket.values())
    .map((item) => ({
      key: item.key,
      subRule: item.subRule,
      category: item.category,
      occurrences: item.occurrences,
      totalWordsEvaluated,
      normalizedPer1000Words: Number(((item.occurrences / denom) * 1000).toFixed(2)),
      masteryStreak: item.masteryStreak,
      mastered: item.mastered,
      wasCorrectedCount: item.wasCorrectedCount,
      recurredCount: Math.max(0, item.occurrences - 1),
      lastSeenAt: item.lastSeenAt,
      examples: item.examples,
    }))
    .sort((a, b) => b.occurrences - a.occurrences);
}

export async function createNormalizedComplaint(
  userId: number,
  record: ComplaintRecord
): Promise<ComplaintRecord> {
  const now = record.createdAt ? new Date(record.createdAt) : new Date();
  await db.insert(complaints).values({
    externalId: record.id,
    userId,
    submissionId: record.submissionId || null,
    taskNumber: record.taskNumber ?? 2,
    annotationId: record.annotationId || null,
    originalPhrase: record.originalPhrase || '',
    correction: record.correction || '',
    category: record.category || 'Grammar',
    reason: record.reason,
    status: record.status || 'open',
    createdAt: now,
    updatedAt: now,
  });
  return record;
}

export async function listComplaintsForAccess(params: {
  userId: number;
  isStaff: boolean;
}): Promise<ComplaintRecord[]> {
  const rows = params.isStaff
    ? await db.select().from(complaints).orderBy(desc(complaints.createdAt)).limit(200)
    : await db
        .select()
        .from(complaints)
        .where(eq(complaints.userId, params.userId))
        .orderBy(desc(complaints.createdAt))
        .limit(100);

  return rows.map((r) => ({
    id: r.externalId,
    submissionId: r.submissionId ?? '',
    taskNumber: (r.taskNumber === 1 ? 1 : 2) as TaskNumber,
    annotationId: r.annotationId ?? '',
    originalPhrase: r.originalPhrase,
    correction: r.correction,
    category: r.category,
    reason: r.reason,
    status: (r.status === 'resolved' || r.status === 'dismissed' ? r.status : 'open') as ComplaintRecord['status'],
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function updateNormalizedComplaintStatus(params: {
  complaintId: string;
  status: ComplaintRecord['status'];
  staffEmail: string;
}): Promise<ComplaintRecord | null> {
  const [updated] = await db
    .update(complaints)
    .set({
      status: params.status,
      resolvedByEmail: params.staffEmail,
      updatedAt: new Date(),
    })
    .where(eq(complaints.externalId, params.complaintId))
    .returning();

  if (!updated) return null;
  return {
    id: updated.externalId,
    submissionId: updated.submissionId ?? '',
    taskNumber: (updated.taskNumber === 1 ? 1 : 2) as TaskNumber,
    annotationId: updated.annotationId ?? '',
    originalPhrase: updated.originalPhrase,
    correction: updated.correction,
    category: updated.category,
    reason: updated.reason,
    status: updated.status as ComplaintRecord['status'],
    createdAt: updated.createdAt.toISOString(),
  };
}

export async function getAudioPathForUserTurn(params: {
  userId: number;
  sessionExternalId: string;
  turnId: string;
}): Promise<string | null> {
  const [row] = await db
    .select()
    .from(speakingSessions)
    .where(
      and(
        eq(speakingSessions.userId, params.userId),
        eq(speakingSessions.externalId, params.sessionExternalId)
      )
    )
    .limit(1);

  if (!row) return null;
  const metrics = (row.metricsJson ?? {}) as { turns?: SpeakingTurnRecord[] };
  const turn = (metrics.turns ?? []).find((t) => t.id === params.turnId);
  return turn?.audioPath ?? null;
}

export async function deleteAllSpeakingAudioForUser(userId: number): Promise<void> {
  const rows = await db
    .select()
    .from(speakingSessions)
    .where(eq(speakingSessions.userId, userId));

  for (const row of rows) {
    if (row.audioPath) {
      await deleteSpeakingAudioObject(row.audioPath);
    }
    const metrics = (row.metricsJson ?? {}) as Record<string, unknown> & {
      turns?: SpeakingTurnRecord[];
    };
    const nextTurns = Array.isArray(metrics.turns)
      ? metrics.turns.map(({ audioPath: _p, audioDataUrl: _d, ...rest }) => rest)
      : [];

    await db
      .update(speakingSessions)
      .set({
        audioPath: null,
        audioExpiresAt: null,
        metricsJson: { ...metrics, turns: nextTurns },
      })
      .where(eq(speakingSessions.id, row.id));
  }

  await deleteAllUserSpeakingAudio(userId);
}

export async function purgeExpiredSpeakingAudioObjects(): Promise<number> {
  const now = new Date();
  const expiredRows = await db
    .select()
    .from(speakingSessions)
    .where(and(isNotNull(speakingSessions.audioExpiresAt), lte(speakingSessions.audioExpiresAt, now)))
    .limit(200);

  let purgedCount = 0;
  for (const row of expiredRows) {
    const metrics = (row.metricsJson ?? {}) as Record<string, unknown> & {
      turns?: SpeakingTurnRecord[];
    };
    const pathsToDelete = new Set<string>();
    if (row.audioPath) pathsToDelete.add(row.audioPath);
    for (const turn of metrics.turns ?? []) {
      if (turn.audioPath) pathsToDelete.add(turn.audioPath);
    }

    for (const storagePath of pathsToDelete) {
      await deleteSpeakingAudioObject(storagePath);
      purgedCount += 1;
    }

    const cleanedTurns = Array.isArray(metrics.turns)
      ? metrics.turns.map(({ audioPath: _p, audioDataUrl: _d, ...rest }) => rest)
      : [];

    await db
      .update(speakingSessions)
      .set({
        audioPath: null,
        audioExpiresAt: null,
        metricsJson: { ...metrics, turns: cleanedTurns },
      })
      .where(eq(speakingSessions.id, row.id));
  }

  return purgedCount;
}

export async function loadGlobalIeltsCatalog(): Promise<{
  tasks: WritingTask[];
  mockTests: MockTest[];
  speakingTopics: SpeakingTopic[];
  speakingMockTests: SpeakingMockTest[];
}> {
  try {
    const keys = [
      'ielts_tasks',
      'ielts_mock_tests',
      'ielts_speaking_topics',
      'ielts_speaking_mock_tests',
    ];
    const rows = await db
      .select()
      .from(globalCatalog)
      .where(inArray(globalCatalog.catalogKey, keys));
    const map = new Map(rows.map((r) => [r.catalogKey, r.payloadJson]));

    const tasks = Array.isArray(map.get('ielts_tasks'))
      ? (map.get('ielts_tasks') as WritingTask[])
      : structuredClone(SEED_TASKS);
    const mockTests = Array.isArray(map.get('ielts_mock_tests'))
      ? (map.get('ielts_mock_tests') as MockTest[])
      : structuredClone(SEED_MOCK_TESTS);
    const speakingTopics = Array.isArray(map.get('ielts_speaking_topics'))
      ? (map.get('ielts_speaking_topics') as SpeakingTopic[])
      : structuredClone(SEED_SPEAKING_TOPICS);
    const speakingMockTests = Array.isArray(map.get('ielts_speaking_mock_tests'))
      ? (map.get('ielts_speaking_mock_tests') as SpeakingMockTest[])
      : structuredClone(SEED_SPEAKING_MOCK_TESTS);

    if (rows.length < keys.length) {
      await Promise.all([
        !map.has('ielts_tasks') ? saveGlobalCatalogKey('ielts_tasks', tasks) : Promise.resolve(),
        !map.has('ielts_mock_tests')
          ? saveGlobalCatalogKey('ielts_mock_tests', mockTests)
          : Promise.resolve(),
        !map.has('ielts_speaking_topics')
          ? saveGlobalCatalogKey('ielts_speaking_topics', speakingTopics)
          : Promise.resolve(),
        !map.has('ielts_speaking_mock_tests')
          ? saveGlobalCatalogKey('ielts_speaking_mock_tests', speakingMockTests)
          : Promise.resolve(),
      ]);
    }

    return { tasks, mockTests, speakingTopics, speakingMockTests };
  } catch (err) {
    console.warn('[globalCatalog] Fallback to seed catalog:', err instanceof Error ? err.message : String(err));
    return {
      tasks: structuredClone(SEED_TASKS),
      mockTests: structuredClone(SEED_MOCK_TESTS),
      speakingTopics: structuredClone(SEED_SPEAKING_TOPICS),
      speakingMockTests: structuredClone(SEED_SPEAKING_MOCK_TESTS),
    };
  }
}

export async function saveGlobalCatalogKey(catalogKey: string, payload: unknown): Promise<void> {
  await db
    .insert(globalCatalog)
    .values({
      catalogKey,
      payloadJson: payload,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: globalCatalog.catalogKey,
      set: {
        payloadJson: payload,
        updatedAt: new Date(),
      },
    });
}

export async function exportFullUserDataJson(userId: number): Promise<Record<string, unknown>> {
  const [
    [userRow],
    [diagRow],
    [planRow],
    [workspaceRow],
    [toeflRow],
    essayRows,
    essayScoreRows,
    speakingRows,
    speakingScoreRows,
    mistakeRows,
    complaintRows,
    subRows,
    subLogRows,
    checkoutRows,
    promoRows,
    aiUsageRows,
  ] = await Promise.all([
    db.select().from(users).where(eq(users.id, userId)).limit(1),
    db.select().from(userDiagnostics).where(eq(userDiagnostics.userId, userId)).limit(1),
    db.select().from(studyPlans).where(eq(studyPlans.userId, userId)).limit(1),
    db.select().from(userWorkspaces).where(eq(userWorkspaces.userId, userId)).limit(1),
    db.select().from(toeflUserProgress).where(eq(toeflUserProgress.userId, userId)).limit(1),
    db.select().from(essays).where(eq(essays.userId, userId)).orderBy(desc(essays.createdAt)),
    db.select().from(essayScores).where(eq(essayScores.userId, userId)).orderBy(desc(essayScores.createdAt)),
    db.select().from(speakingSessions).where(eq(speakingSessions.userId, userId)).orderBy(desc(speakingSessions.createdAt)),
    db.select().from(speakingScores).where(eq(speakingScores.userId, userId)).orderBy(desc(speakingScores.createdAt)),
    db.select().from(mistakes).where(eq(mistakes.userId, userId)).orderBy(desc(mistakes.createdAt)),
    db.select().from(complaints).where(eq(complaints.userId, userId)).orderBy(desc(complaints.createdAt)),
    db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).orderBy(desc(subscriptions.createdAt)),
    db.select().from(subscriptionsLog).where(eq(subscriptionsLog.userId, userId)).orderBy(desc(subscriptionsLog.createdAt)),
    db.select().from(paymentCheckouts).where(eq(paymentCheckouts.userId, userId)).orderBy(desc(paymentCheckouts.createdAt)),
    db.select().from(promoRedemptions).where(eq(promoRedemptions.userId, userId)).orderBy(desc(promoRedemptions.redeemedAt)),
    db.select().from(aiUsage).where(eq(aiUsage.userId, userId)).orderBy(desc(aiUsage.createdAt)).limit(500),
  ]);

  const [{ submissions, drafts }, normalizedSpeaking, normalizedErrors] = await Promise.all([
    loadNormalizedEssaysAndDrafts(userId),
    loadNormalizedSpeakingSessions(userId),
    loadNormalizedErrorJournal(userId),
  ]);

  const ws = (workspaceRow?.workspaceJson ?? {}) as Record<string, unknown>;

  return {
    exportedAt: new Date().toISOString(),
    exportVersion: 'stage5-normalized-v1',
    account: userRow
      ? {
          id: userRow.id,
          uid: userRow.uid,
          email: userRow.email,
          displayName: userRow.displayName,
          role: userRow.role,
          countryCode: userRow.countryCode,
          currencyCode: userRow.currencyCode,
          xp: userRow.xp,
          streakDays: userRow.streakDays,
          lastActiveDate: userRow.lastActiveDate,
          uiLanguage: userRow.uiLanguage,
          timezone: userRow.timezone,
          createdAt: userRow.createdAt.toISOString(),
        }
      : null,
    userProfile: ws.userProfile ?? null,
    settings: ws.settings ?? null,
    diagnosticIntake: diagRow ?? null,
    studyPlan: planRow ?? null,
    customTopics: Array.isArray(ws.tasks)
      ? (ws.tasks as Array<{ isCustom?: boolean }>).filter((t) => t.isCustom)
      : [],
    customSpeakingTopics: Array.isArray(ws.speakingTopics)
      ? (ws.speakingTopics as Array<{ isCustom?: boolean }>).filter((t) => t.isCustom)
      : [],
    drafts,
    submissions,
    speakingSessions: normalizedSpeaking,
    errorJournal: normalizedErrors,
    exercises: Array.isArray(ws.exercises) ? ws.exercises : [],
    flashcards: Array.isArray(ws.flashcards) ? ws.flashcards : [],
    complaints: complaintRows,
    normalizedRecords: {
      essays: essayRows,
      essayScores: essayScoreRows,
      speakingSessions: speakingRows,
      speakingScores: speakingScoreRows,
      mistakes: mistakeRows,
    },
    billing: {
      subscriptions: subRows,
      subscriptionLogs: subLogRows,
      paymentCheckouts: checkoutRows,
      promoRedemptions: promoRows,
    },
    aiUsage: aiUsageRows,
    toeflProgress: toeflRow?.progressJson ?? null,
  };
}

export async function purgeAllUserDatabaseData(userId: number): Promise<{
  deletedAudioObjects: number;
  remainingRowsTotal: number;
}> {
  const deletedAudioObjects = await deleteAllUserSpeakingAudio(userId);

  const remainingRowsTotal = await db.transaction(async (tx) => {
    await tx.delete(essayScores).where(eq(essayScores.userId, userId));
    await tx.delete(essays).where(eq(essays.userId, userId));
    await tx.delete(speakingScores).where(eq(speakingScores.userId, userId));
    await tx.delete(speakingSessions).where(eq(speakingSessions.userId, userId));
    await tx.delete(mistakes).where(eq(mistakes.userId, userId));
    await tx.delete(complaints).where(eq(complaints.userId, userId));
    await tx.delete(promoRedemptions).where(eq(promoRedemptions.userId, userId));
    await tx.delete(paymentCheckouts).where(eq(paymentCheckouts.userId, userId));
    await tx.delete(subscriptions).where(eq(subscriptions.userId, userId));
    await tx.delete(subscriptionsLog).where(eq(subscriptionsLog.userId, userId));
    await tx.delete(aiUsage).where(eq(aiUsage.userId, userId));
    await tx.delete(notificationLogs).where(eq(notificationLogs.userId, userId));
    await tx.delete(userDiagnostics).where(eq(userDiagnostics.userId, userId));
    await tx.delete(studyPlans).where(eq(studyPlans.userId, userId));
    await tx.delete(userWorkspaces).where(eq(userWorkspaces.userId, userId));
    await tx.delete(toeflUserProgress).where(eq(toeflUserProgress.userId, userId));
    await tx.delete(users).where(eq(users.id, userId));

    const checks = await Promise.all([
      tx.select({ c: sql<number>`count(*)::int` }).from(users).where(eq(users.id, userId)),
      tx.select({ c: sql<number>`count(*)::int` }).from(essays).where(eq(essays.userId, userId)),
      tx.select({ c: sql<number>`count(*)::int` }).from(essayScores).where(eq(essayScores.userId, userId)),
      tx.select({ c: sql<number>`count(*)::int` }).from(speakingSessions).where(eq(speakingSessions.userId, userId)),
      tx.select({ c: sql<number>`count(*)::int` }).from(speakingScores).where(eq(speakingScores.userId, userId)),
      tx.select({ c: sql<number>`count(*)::int` }).from(mistakes).where(eq(mistakes.userId, userId)),
      tx.select({ c: sql<number>`count(*)::int` }).from(userWorkspaces).where(eq(userWorkspaces.userId, userId)),
      tx.select({ c: sql<number>`count(*)::int` }).from(subscriptions).where(eq(subscriptions.userId, userId)),
      tx.select({ c: sql<number>`count(*)::int` }).from(aiUsage).where(eq(aiUsage.userId, userId)),
    ]);

    return checks.reduce((sum, rows) => sum + (rows[0]?.c ?? 0), 0);
  });

  return { deletedAudioObjects, remainingRowsTotal };
}

export async function clearUserProgressNormalized(userId: number): Promise<void> {
  await deleteAllSpeakingAudioForUser(userId);
  await db.transaction(async (tx) => {
    await tx.delete(essayScores).where(eq(essayScores.userId, userId));
    await tx.delete(essays).where(eq(essays.userId, userId));
    await tx.delete(speakingScores).where(eq(speakingScores.userId, userId));
    await tx.delete(speakingSessions).where(eq(speakingSessions.userId, userId));
    await tx.delete(mistakes).where(eq(mistakes.userId, userId));
    await tx.delete(complaints).where(eq(complaints.userId, userId));
    await tx.delete(studyPlans).where(eq(studyPlans.userId, userId));
    await tx.delete(userDiagnostics).where(eq(userDiagnostics.userId, userId));
    await tx
      .update(users)
      .set({
        xp: 0,
        streakDays: 0,
        lastActiveDate: null,
        onboardingCompleted: false,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));
  });
}
