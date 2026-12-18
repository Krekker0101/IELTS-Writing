import express from 'express';
import { and, eq } from 'drizzle-orm';
import { requireAdmin, requireVip, type AuthRequest } from '../../src/middleware/auth.ts';
import { db } from '../../src/db/index.ts';
import { users } from '../../src/db/schema.ts';
import {
  getEntitlements,
  recordFunnelEvent,
  redactTrialCheckResultForUser,
} from '../../src/db/users.ts';
import type {
  AnalysisProgressEvent,
  AssessmentEngineMode,
  DiagnosticIntakePayload,
  DraftEntry,
  EssayVersionGenerationMode,
  EvaluationSettings,
  IeltsFormat,
  MockTest,
  PracticeMode,
  SpeakingTurnRecord,
  Submission,
  TaskEvaluation,
  TaskNumber,
  TaskSubmissionPart,
  TimeDistributionBreakdown,
  TrialCheckResult,
  UiLanguageCode,
  UserStudyPlanState,
  WritingTask,
} from '../../src/types/ielts.ts';
import { scanDraftsForComplexVocabulary } from '../../src/utils/draftVocabularyScanner.ts';
import { getUserLocalDateIso } from '../../src/utils/timezone.ts';
import {
  enforceDailyAiRequestQuota,
  enforceEssayQuotaAndLength,
  isGeminiApiKeyConfigured,
  PROMPT_VERSIONS,
  recordAiUsage,
} from '../config/ai.ts';
import {
  autoRecalculateStudyPlanInDb,
  readUserDb,
  saveUserDiagnosticAndStudyPlan,
  updateUserStudyPlan,
  withUserLock,
  writeUserDb,
} from '../dbStore.ts';
import { generateDiagnosticAndPlan } from '../diagnosticAi.ts';
import { buildExaminerComparison } from '../examinerComparison.ts';
import { extractVocabularyFlashcardsFromJournal } from '../flashcardExtractor.ts';
import {
  classifyCustomTopicWithAI,
  enrichSubmissionContextualGrammarWithAI,
  evaluateEssayStreamWithAI,
  extractDraftVocabularyWithAI,
  generateDailyTipWithAI,
  generateEssayVersionWithAI,
  generateMasteryQuizWithAI,
  generatePersonalizedExercisesWithAI,
  generateVocabularyFlashcardsWithAI,
  type GeminiProgressUpdate,
} from '../gemini.ts';
import { detectGrammarAndSpelling } from '../internalExaminer/grammarEngine.ts';
import {
  evaluateEssayWithInternalExaminer,
  generateLocalEssayVersion,
  generateLocalPersonalizedExercises,
} from '../internalExaminer/index.ts';
import { analyzeDocumentNlp } from '../internalExaminer/nlpEngine.ts';
import { generateLocalMasteryQuiz } from '../masteryQuizGenerator.ts';
import {
  deleteNormalizedDraft,
  loadGlobalIeltsCatalog,
  saveGlobalCatalogKey,
  syncNormalizedSubmission,
  syncWritingMistakesForSubmission,
  updateMistakeMasteryInDb,
  upsertNormalizedDraft,
} from '../normalizedStore.ts';
import {
  checkAiRateLimit,
  computeEtaSeconds,
  formatGeminiError,
  getRateLimitKey,
  initSseResponse,
  runSinglePartAssessment,
  sanitizeTimeDistribution,
  sendQuotaError,
  validateImagePayload,
  writeSseEvent,
} from '../routeHelpers.ts';
import {
  classifyTopicBodySchema,
  contextualGrammarBodySchema,
  createMockTestBodySchema,
  createTaskBodySchema,
  dailyTipGenerateBodySchema,
  diagnosticAnalyzePlanBodySchema,
  emptyBodySchema,
  engineSelectBodySchema,
  evaluateSubmissionBodySchema,
  exerciseAnswerBodySchema,
  flashcardsFromDraftsBodySchema,
  flashcardsGenerateBodySchema,
  generateVersionBodySchema,
  masteryQuizAnswerBodySchema,
  putDraftBodySchema,
  reviseSubmissionBodySchema,
  runSecondaryEngineBodySchema,
  trialCheckBodySchema,
  updateTaskBodySchema,
  validateBody,
  writingOutlineCoachBodySchema,
} from '../schemas.ts';
import { evaluateSpeakingSessionWithAI } from '../speakingGemini.ts';
import { computeSpeakingTurnObjectiveMetrics } from '../speakingMetrics.ts';
import { awardStudyXp, calculateOverallWritingBand, countWords } from '../store.ts';
import { generatePreWritingOutlineCoachWithAI } from '../writingOutlineCoach.ts';

export function createWritingRouter(): express.Router {
  const router = express.Router();

  router.get('/trial-check', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const entitlements = req.entitlements ?? (await getEntitlements(user.id));
    const [freshUser] = await db
      .select({
        trialCheckUsed: users.trialCheckUsed,
        trialCheckUsedAt: users.trialCheckUsedAt,
        trialCheckResultJson: users.trialCheckResultJson,
      })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    const rawResult = freshUser?.trialCheckResultJson as TrialCheckResult | null | undefined;
    res.json({
      used: freshUser?.trialCheckUsed === true,
      usedAt: freshUser?.trialCheckUsedAt ? freshUser.trialCheckUsedAt.toISOString() : null,
      result: rawResult ? redactTrialCheckResultForUser(rawResult, entitlements.isVip) : null,
    });
  });

  router.post(
    '/trial-check',
    validateBody(trialCheckBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const body = req.body as {
        mode: 'writing' | 'speaking';
        promptText: string;
        text: string;
      };

      if (!checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({ error: 'Слишком много запросов. Повторите через минуту.' });
        return;
      }

      const wordCount = countWords(body.text);
      const minWords = body.mode === 'writing' ? 40 : 15;
      const maxWords = body.mode === 'writing' ? 600 : 350;
      if (wordCount < minWords) {
        res.status(400).json({
          error:
            body.mode === 'writing'
              ? `Для пробной проверки Task 2 напишите хотя бы ${minWords} слов (сейчас: ${wordCount}).`
              : `Для пробной проверки Speaking Part 1 напишите ответ от ${minWords} слов (сейчас: ${wordCount}).`,
        });
        return;
      }
      if (wordCount > maxWords) {
        res.status(400).json({
          error: `Превышен максимальный объём для пробной проверки (${wordCount}/${maxWords} слов).`,
        });
        return;
      }

      try {
        const entitlements = req.entitlements ?? (await getEntitlements(user.id));

        const outcome = await withUserLock(user.id, async () => {
          const [freshUser] = await db
            .select({
              trialCheckUsed: users.trialCheckUsed,
              trialCheckResultJson: users.trialCheckResultJson,
              uiLanguage: users.uiLanguage,
            })
            .from(users)
            .where(eq(users.id, user.id))
            .limit(1);

          if (freshUser?.trialCheckUsed) {
            const prev = freshUser.trialCheckResultJson as TrialCheckResult | null | undefined;
            return {
              alreadyUsed: true as const,
              existingResult: prev
                ? redactTrialCheckResultForUser(prev, entitlements.isVip)
                : null,
            };
          }

          const trialLang: 'ru' | 'en' = freshUser?.uiLanguage === 'en' ? 'en' : 'ru';
          const trialSettings: EvaluationSettings = {
            feedbackLanguage: trialLang,
            strictness: 'standard',
            customExaminerNote: 'Free trial check: keep feedback sharp and actionable.',
            preferredEngine: 'external',
            externalModel: 'fast',
            timerMode: 'untimed',
          };

          let fullResult: TrialCheckResult;

          if (body.mode === 'writing') {
            const syntheticTask: WritingTask = {
              id: 'trial-task-2',
              title: 'Free Trial IELTS Writing Task 2',
              format: 'academic',
              taskNumber: 2,
              taskType: 'Discuss Both Views',
              promptText: body.promptText,
              tags: ['Trial Check'],
              difficulty: 'Band 7.0',
              recommendedMinutes: 40,
              isCustom: false,
              createdAt: new Date().toISOString(),
            };

            let evalResult: TaskEvaluation;
            if (isGeminiApiKeyConfigured()) {
              evalResult = await evaluateEssayStreamWithAI(
                syntheticTask,
                body.text,
                trialSettings,
                undefined,
                user.id,
                'trial_check_writing'
              );
            } else {
              evalResult = evaluateEssayWithInternalExaminer(
                syntheticTask,
                body.text,
                trialSettings
              );
              await recordAiUsage({
                userId: user.id,
                feature: 'trial_check_writing',
                model: 'internal-ielts-examiner',
                promptVersion: PROMPT_VERSIONS.trial_check_writing,
                inputTokens: 0,
                outputTokens: 0,
              });
            }

            const allErrors = (evalResult.annotations ?? []).map((a) => ({
              originalPhrase: a.originalPhrase,
              correction: a.correction,
              category: a.category,
              explanation:
                a.explanation || a.whyIncorrect || 'Исправьте формулировку по стандарту IELTS.',
            }));
            const criterionWeaknesses = evalResult.criteria.flatMap((c) => c.weaknesses ?? []);
            const criterionSteps = evalResult.criteria.flatMap((c) => c.nextBandSteps ?? []);
            const fallbackWeaknesses =
              criterionWeaknesses.length > 0
                ? criterionWeaknesses
                : evalResult.topPriorities ?? [];

            const topTwoErrors =
              allErrors.length > 0
                ? allErrors.slice(0, 2)
                : fallbackWeaknesses.slice(0, 2).map((w: string) => ({
                    originalPhrase: 'Ключевая зона роста',
                    correction:
                      criterionSteps[0] || 'Усильте аргументацию и точность формулировок.',
                    category: 'Task Response',
                    explanation: w,
                  }));

            const actionPlanSteps = [
              ...(evalResult.topPriorities ?? []),
              ...criterionSteps,
              ...(evalResult.flowAndCohesion?.actionableFixes ?? []),
            ]
              .filter(Boolean)
              .slice(0, 6);

            fullResult = {
              mode: 'writing',
              promptText: body.promptText,
              text: body.text,
              wordCount,
              overallBand: evalResult.taskBand,
              bandLow:
                evalResult.bandLow ?? Math.max(4, Number((evalResult.taskBand - 0.5).toFixed(1))),
              bandHigh:
                evalResult.bandHigh ??
                Math.min(9, Number((evalResult.taskBand + 0.5).toFixed(1))),
              summaryTeaser:
                evalResult.summary ||
                `Предварительная оценка Writing Task 2: Band ${evalResult.taskBand.toFixed(1)}.`,
              topTwoErrors,
              totalErrorsFound: Math.max(allErrors.length, topTwoErrors.length),
              totalCriteriaCount: evalResult.criteria.length || 4,
              isVipUnlocked: entitlements.isVip,
              modelUsed: evalResult.model_used ?? evalResult.modelVersion,
              promptVersion: evalResult.prompt_version ?? PROMPT_VERSIONS.trial_check_writing,
              createdAt: new Date().toISOString(),
              criteriaBreakdown: evalResult.criteria.map((c) => ({
                name: c.name,
                band: c.band,
                explanation: c.explanation,
                evidenceQuotes: c.evidenceQuotes,
                whyNotHigherBand: c.whyNotHigherBand,
              })),
              actionPlanSteps,
              sentenceRewrites: allErrors,
              lockedPreview: {
                criteriaNames: evalResult.criteria.map((c) => c.name),
                hiddenPlanStepsCount: Math.max(actionPlanSteps.length, 3),
                hiddenCorrectionsCount: Math.max(allErrors.length - topTwoErrors.length, 0),
              },
            };
          } else {
            const nlp = analyzeDocumentNlp(body.text);
            const ruleFindings = detectGrammarAndSpelling(nlp, {
              format: 'academic',
              taskNumber: 2,
              feedbackLanguage: trialLang,
              promptText: body.promptText,
              taskTitle: 'Free Trial Speaking Part 1',
            });
            const detMetrics = computeSpeakingTurnObjectiveMetrics({
              transcript: body.text,
              durationSec: Math.max(15, Math.round(wordCount / 2.1)),
            });

            const turnDurationSec = Math.max(15, Math.round(wordCount / 2.1));
            const syntheticTurn: SpeakingTurnRecord = {
              id: 'trial-turn-1',
              part: 1,
              questionText: body.promptText,
              transcript: body.text,
              durationSec: turnDurationSec,
              uncertainWords: [],
              fluencySignals: {
                estimatedWpm: detMetrics.wordsPerMinute || 125,
                wordsPerMinute: detMetrics.wordsPerMinute || 125,
                longPausesCount: detMetrics.longPausesCount,
                fillerWordsCount: detMetrics.fillerWordsCount,
                pauseDurationEstimateSec: detMetrics.pauseDurationEstimateSec,
                lexicalDiversityTtr: detMetrics.lexicalDiversityTtr,
                selfCorrectionsCount: 0,
                repetitionsCount: 0,
              },
              annotations: ruleFindings.slice(0, 8).map((f, idx) => ({
                id: `trial-sp-err-${idx + 1}`,
                startSec: 0,
                endSec: turnDurationSec,
                wordOrPhrase: f.originalPhrase,
                minimalCorrection: f.correction,
                category:
                  f.category === 'Vocabulary' || f.category === 'Collocations'
                    ? 'Lexical Resource'
                    : 'Grammar',
                subRule: f.subRule || 'Speaking Clarity',
                severity: f.severity,
                confidence: f.confidence || 'medium',
                explanation: f.explanation,
                ieltsImpact:
                  f.ieltsImpact || 'Влияет на критерии Lexical Resource и Grammatical Range.',
                tip: f.improvementTip || f.explanation,
              })),
            };

            const spEval = isGeminiApiKeyConfigured()
              ? await evaluateSpeakingSessionWithAI({
                  title: 'Free Trial Speaking Part 1',
                  mode: 'practice',
                  persona: 'classic',
                  isFullMock: false,
                  part: 1,
                  turns: [syntheticTurn],
                  settings: trialSettings,
                  userId: user.id,
                  featureOverride: 'trial_check_speaking',
                })
              : await (async () => {
                  const baseBand = Math.max(
                    4.5,
                    Math.min(
                      7.5,
                      Math.round(
                        (5.0 +
                          Math.min(1.5, wordCount / 65) +
                          Math.min(0.8, detMetrics.lexicalDiversityTtr * 0.9) -
                          Math.min(1.2, ruleFindings.length * 0.15)) *
                          2
                      ) / 2
                    )
                  );
                  await recordAiUsage({
                    userId: user.id,
                    feature: 'trial_check_speaking',
                    model: 'internal-ielts-examiner',
                    promptVersion: PROMPT_VERSIONS.trial_check_speaking,
                    inputTokens: 0,
                    outputTokens: 0,
                  });
                  return {
                    speakingBand: baseBand,
                    bandLow: Math.max(4, Number((baseBand - 0.5).toFixed(1))),
                    bandHigh: Math.min(9, Number((baseBand + 0.5).toFixed(1))),
                    isPartialPractice: true,
                    summary: `Предварительная диагностика Speaking Part 1 (${wordCount} сл., ${detMetrics.wordsPerMinute || 125} WPM): Band ${baseBand.toFixed(1)}.`,
                    strengths: ['Ответ соответствует вопросу Speaking Part 1 и содержит связанную речь.'],
                    topPriorities: [
                      'Расширяйте ответ 2–3 конкретными деталями и связками причины/примера.',
                      'Увеличьте долю точных академических коллокаций без повторения базовых слов.',
                    ],
                    nextRecommendedExercise:
                      'Пройдите Speaking Part 1 с голосовым разбором и отработайте 2 сложные грамматические структуры.',
                    criteria: [
                      {
                        name: 'Fluency and Coherence',
                        band: baseBand,
                        explanation: 'Оценка темпа речи и связности высказывания.',
                        evidenceQuotes: [body.text.slice(0, 120)],
                        whyNotHigherBand:
                          'Требуется более плавное развёртывание ответа без коротких обрывов.',
                        strengths: ['Понятная логика ответа'],
                        weaknesses: ['Ограниченное развитие аргумента'],
                        nextBandSteps: ['Добавляйте 1–2 поясняющих предложения к каждому тезису.'],
                      },
                      {
                        name: 'Lexical Resource',
                        band: baseBand,
                        explanation: 'Оценка словарного запаса и точности словосочетаний.',
                        evidenceQuotes: [body.text.slice(0, 120)],
                        whyNotHigherBand: 'Недостаточно устойчивых коллокаций уровня Band 7+.',
                        strengths: ['Уместная базовая лексика'],
                        weaknesses: ['Повторы частых слов'],
                        nextBandSteps: ['Заменяйте общие прилагательные точными синонимами.'],
                      },
                      {
                        name: 'Grammatical Range and Accuracy',
                        band: Math.max(4, baseBand - (ruleFindings.length >= 2 ? 0.5 : 0)),
                        explanation: 'Оценка разнообразия и чистоты грамматических конструкций.',
                        evidenceQuotes: [body.text.slice(0, 120)],
                        whyNotHigherBand: 'Встречаются локальные грамматические неточности.',
                        strengths: ['Базовый порядок слов сохранён'],
                        weaknesses: ['Необходим контроль времён и артиклей'],
                        nextBandSteps: [
                          'Используйте сложноподчинённые предложения с because/although.',
                        ],
                      },
                      {
                        name: 'Pronunciation',
                        band: baseBand,
                        explanation:
                          'Предварительная оценка по текстовой транскрипции (для точного анализа нужен микрофон).',
                        evidenceQuotes: [body.text.slice(0, 120)],
                        whyNotHigherBand:
                          'Для оценки интонации и ударения требуется аудиозапись в Speaking Lab.',
                        strengths: ['Чёткая структура фраз'],
                        weaknesses: ['Аудиодорожка не записана в быстром текстовом триале'],
                        nextBandSteps: ['Запишите ответ голосом в Speaking Lab.'],
                      },
                    ],
                    model_used: 'internal-ielts-examiner',
                    prompt_version: PROMPT_VERSIONS.trial_check_speaking,
                  };
                })();

            const ruleErrors = syntheticTurn.annotations.map((a) => ({
              originalPhrase: a.wordOrPhrase,
              correction: a.minimalCorrection,
              category: a.category,
              explanation: a.explanation,
            }));
            const topTwoErrors =
              ruleErrors.length >= 2
                ? ruleErrors.slice(0, 2)
                : [
                    ...ruleErrors,
                    ...(spEval.topPriorities ?? []).map((p) => ({
                      originalPhrase: 'Зона роста Speaking',
                      correction:
                        spEval.nextRecommendedExercise ||
                        'Добавьте развёрнутые детали и сложные связки.',
                      category: 'Fluency & Coherence',
                      explanation: p,
                    })),
                  ].slice(0, 2);

            const actionPlanSteps = [
              ...(spEval.topPriorities ?? []),
              spEval.nextRecommendedExercise,
              ...spEval.criteria.flatMap((c) => c.nextBandSteps ?? []),
            ]
              .filter(Boolean)
              .slice(0, 6);

            fullResult = {
              mode: 'speaking',
              promptText: body.promptText,
              text: body.text,
              wordCount,
              overallBand: spEval.speakingBand,
              bandLow:
                spEval.bandLow ?? Math.max(4, Number((spEval.speakingBand - 0.5).toFixed(1))),
              bandHigh:
                spEval.bandHigh ?? Math.min(9, Number((spEval.speakingBand + 0.5).toFixed(1))),
              summaryTeaser:
                spEval.summary ||
                `Предварительная оценка Speaking Part 1: Band ${spEval.speakingBand.toFixed(1)}.`,
              topTwoErrors,
              totalErrorsFound: Math.max(ruleErrors.length, topTwoErrors.length),
              totalCriteriaCount: spEval.criteria.length || 4,
              isVipUnlocked: entitlements.isVip,
              modelUsed: spEval.model_used,
              promptVersion: spEval.prompt_version ?? PROMPT_VERSIONS.trial_check_speaking,
              createdAt: new Date().toISOString(),
              criteriaBreakdown: spEval.criteria.map((c) => ({
                name: c.name,
                band: c.band,
                explanation: c.explanation,
                evidenceQuotes: c.evidenceQuotes,
                whyNotHigherBand: c.whyNotHigherBand,
              })),
              actionPlanSteps,
              sentenceRewrites: ruleErrors,
              lockedPreview: {
                criteriaNames: spEval.criteria.map((c) => c.name),
                hiddenPlanStepsCount: Math.max(actionPlanSteps.length, 3),
                hiddenCorrectionsCount: Math.max(ruleErrors.length - topTwoErrors.length, 0),
              },
            };
          }

          const updatedRows = await db
            .update(users)
            .set({
              trialCheckUsed: true,
              trialCheckUsedAt: new Date(),
              trialCheckResultJson: fullResult as unknown as Record<string, unknown>,
              updatedAt: new Date(),
            })
            .where(and(eq(users.id, user.id), eq(users.trialCheckUsed, false)))
            .returning({ id: users.id });

          if (updatedRows.length === 0) {
            return {
              alreadyUsed: true as const,
              existingResult: redactTrialCheckResultForUser(fullResult, entitlements.isVip),
            };
          }

          await recordFunnelEvent({
            eventName: 'trial_check_done',
            userId: user.id,
            source: `landing_${body.mode}`,
            metadata: {
              mode: body.mode,
              overallBand: fullResult.overallBand,
              wordCount: fullResult.wordCount,
            },
          });

          return {
            alreadyUsed: false as const,
            result: redactTrialCheckResultForUser(fullResult, entitlements.isVip),
          };
        });

        if (outcome.alreadyUsed) {
          res.status(409).json({
            code: 'TRIAL_ALREADY_USED',
            error: 'Бесплатная пробная проверка (1 на аккаунт) уже использована.',
            existingResult: outcome.existingResult,
          });
          return;
        }

        res.json({ ok: true, result: outcome.result });
      } catch (err) {
        console.error('[trial-check] failed:', err);
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.post(
    '/diagnostic/analyze-plan',
    validateBody(diagnosticAnalyzePlanBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const body = req.body as Partial<DiagnosticIntakePayload>;

      const clampBand = (val: unknown, fallback: number): number => {
        const n = Number(val);
        if (!Number.isFinite(n)) return fallback;
        return Math.round(Math.max(4.0, Math.min(9.0, n)) * 2) / 2;
      };

      const rawDate = typeof body.examDate === 'string' ? body.examDate.trim() : '';
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
        ? rawDate
        : new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

      const rawSkills = body.skillBands ?? {
        listening: body.currentOverallBand ?? 6.0,
        reading: body.currentOverallBand ?? 6.0,
        writing: body.currentOverallBand ?? 6.0,
        speaking: body.currentOverallBand ?? 6.0,
      };
      const skillBands = {
        listening: clampBand(rawSkills.listening, 6.0),
        reading: clampBand(rawSkills.reading, 6.0),
        writing: clampBand(rawSkills.writing, 6.0),
        speaking: clampBand(rawSkills.speaking, 6.0),
      };

      const targetBand = clampBand(body.targetBand, 7.5);
      const rawMin = body.targetSkillMinimums ?? {
        listening: targetBand,
        reading: targetBand,
        writing: targetBand,
        speaking: targetBand,
      };
      const targetSkillMinimums = {
        listening: clampBand(rawMin.listening, targetBand),
        reading: clampBand(rawMin.reading, targetBand),
        writing: clampBand(rawMin.writing, targetBand),
        speaking: clampBand(rawMin.speaking, targetBand),
      };

      const validDays = [
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
        'Sunday',
      ];
      const restDays = Array.isArray(body.restDays)
        ? body.restDays
            .filter((d): d is string => typeof d === 'string' && validDays.includes(d))
            .slice(0, 5)
        : ['Sunday'];

      const intake: DiagnosticIntakePayload = {
        learnerName:
          (typeof body.learnerName === 'string' ? body.learnerName.trim() : '') ||
          user.displayName ||
          'Кандидат IELTS',
        format: body.format === 'general' ? 'general' : 'academic',
        purpose:
          body.purpose === 'immigration' ||
          body.purpose === 'career' ||
          body.purpose === 'personal'
            ? body.purpose
            : 'university',
        examDate: validDate,
        dailyGoalMinutes: Math.max(
          20,
          Math.min(240, Math.round(Number(body.dailyGoalMinutes) || 60))
        ),
        preferredTimeOfDay:
          body.preferredTimeOfDay === 'morning' ||
          body.preferredTimeOfDay === 'afternoon' ||
          body.preferredTimeOfDay === 'flexible'
            ? body.preferredTimeOfDay
            : 'evening',
        taperDaysBeforeExam: body.taperDaysBeforeExam === 3 ? 3 : 2,
        restDays,
        currentOverallBand: clampBand(
          body.currentOverallBand ??
            (skillBands.listening +
              skillBands.reading +
              skillBands.writing +
              skillBands.speaking) /
              4,
          6.0
        ),
        skillBands,
        targetBand,
        targetSkillMinimums,
        levelSource:
          body.levelSource === 'official_ielts' ||
          body.levelSource === 'mock_test' ||
          body.levelSource === 'mini_diagnostic'
            ? body.levelSource
            : 'self_estimate',
        weaknesses: Array.isArray(body.weaknesses)
          ? body.weaknesses.filter((w): w is string => typeof w === 'string').slice(0, 15)
          : [],
        miniDiagnostic: body.miniDiagnostic
          ? {
              grammarChoiceIndex:
                typeof body.miniDiagnostic.grammarChoiceIndex === 'number'
                  ? body.miniDiagnostic.grammarChoiceIndex
                  : undefined,
              vocabChoiceIndex:
                typeof body.miniDiagnostic.vocabChoiceIndex === 'number'
                  ? body.miniDiagnostic.vocabChoiceIndex
                  : undefined,
              strategyChoiceIndex:
                typeof body.miniDiagnostic.strategyChoiceIndex === 'number'
                  ? body.miniDiagnostic.strategyChoiceIndex
                  : undefined,
              writingSampleText:
                typeof body.miniDiagnostic.writingSampleText === 'string'
                  ? body.miniDiagnostic.writingSampleText.slice(0, 1800)
                  : undefined,
              speakingConfidenceLevel:
                body.miniDiagnostic.speakingConfidenceLevel === 'low' ||
                body.miniDiagnostic.speakingConfidenceLevel === 'high'
                  ? body.miniDiagnostic.speakingConfidenceLevel
                  : 'moderate',
              readingSpeedComfort:
                body.miniDiagnostic.readingSpeedComfort === 'struggle_time' ||
                body.miniDiagnostic.readingSpeedComfort === 'comfortable'
                  ? body.miniDiagnostic.readingSpeedComfort
                  : 'moderate',
            }
          : undefined,
      };

      try {
        const quota = await enforceDailyAiRequestQuota(user.id);
        if (!quota.ok) {
          sendQuotaError(res, quota);
          return;
        }
        const appDb = await readUserDb(user);
        const analysis = await generateDiagnosticAndPlan({ intake, appDb, userId: user.id });

        const existingPlan = appDb.studyPlan;
        const nextStudyPlan: UserStudyPlanState = {
          learnerName: intake.learnerName,
          format: intake.format,
          currentBand: analysis.calibratedCurrentBand,
          targetBand: intake.targetBand,
          skillBands: analysis.calibratedSkillBands,
          targetSkillMinimums: intake.targetSkillMinimums,
          examDate: intake.examDate,
          dailyGoalMinutes: intake.dailyGoalMinutes,
          preferredTimeOfDay: intake.preferredTimeOfDay,
          taperDaysBeforeExam: intake.taperDaysBeforeExam,
          restDays: intake.restDays,
          completedTasks: existingPlan?.completedTasks ?? {},
          dayNotes: existingPlan?.dayNotes ?? {},
          aiAnalysis: analysis,
          updatedAt: new Date().toISOString(),
        };

        const updatedDb = await withUserLock(user.id, () =>
          saveUserDiagnosticAndStudyPlan({
            user,
            intake,
            analysis,
            studyPlan: nextStudyPlan,
          })
        );

        res.json({
          ok: true,
          analysis,
          studyPlan: updatedDb.studyPlan,
          db: updatedDb,
        });
      } catch (err) {
        console.error('[diagnostic/analyze-plan] failed:', err);
        res.status(500).json({
          error: 'Не удалось построить диагностику и расписание.',
        });
      }
    }
  );

  router.patch('/study-plan', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const patch = (req.body ?? {}) as Partial<UserStudyPlanState> & {
      earnedXpDelta?: number;
      streakDaysHint?: number;
    };
    try {
      const updatedPlan = await withUserLock(user.id, async () => {
        const next = await updateUserStudyPlan({ user, patch });
        const appDb = await readUserDb(user);
        appDb.userProfile = {
          ...appDb.userProfile,
          name: next.learnerName || appDb.userProfile.name,
          format: next.format,
          currentBand: next.currentBand,
          skillBands: next.skillBands,
          targetBand: next.targetBand,
          targetSkillMinimums: next.targetSkillMinimums,
          examDate: next.examDate,
          dailyGoalMinutes: next.dailyGoalMinutes,
          taperDaysBeforeExam: next.taperDaysBeforeExam,
          restDays: next.restDays,
        };
        if (typeof patch.earnedXpDelta === 'number' && patch.earnedXpDelta > 0) {
          appDb.userProfile = awardStudyXp(appDb.userProfile, Math.round(patch.earnedXpDelta));
        }
        if (typeof patch.streakDaysHint === 'number' && patch.streakDaysHint > 0) {
          const today = getUserLocalDateIso(appDb.userProfile.timezone);
          const existingDates = Array.isArray(appDb.userProfile.activityDates)
            ? appDb.userProfile.activityDates
            : [];
          appDb.userProfile.streakDays = Math.max(
            appDb.userProfile.streakDays,
            Math.round(patch.streakDaysHint)
          );
          appDb.userProfile.lastActiveDate = today;
          appDb.userProfile.activityDates = Array.from(new Set([...existingDates, today]))
            .sort()
            .slice(-120);
        }
        await writeUserDb(user, appDb);
        return { plan: next, userProfile: appDb.userProfile };
      });
      res.json(updatedPlan);
    } catch (err) {
      console.error('[study-plan] patch failed:', err);
      res.status(500).json({ error: 'Ошибка обновления плана.' });
    }
  });

  router.post(
    '/study-plan/recalculate',
    validateBody(emptyBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      try {
        const result = await withUserLock(user.id, async () => {
          const appDb = await readUserDb(user);
          return autoRecalculateStudyPlanInDb({
            user,
            appDb,
            triggerSource: 'manual_recalculate',
          });
        });
        res.json({
          ok: true,
          plan: result.plan,
          userProfile: result.userProfile,
          adaptiveFocus: result.adaptiveFocus,
        });
      } catch (err) {
        console.error('[study-plan/recalculate] failed:', err);
        res.status(500).json({
          error: 'Не удалось пересчитать учебный план.',
        });
      }
    }
  );

  router.post('/tasks', validateBody(createTaskBodySchema), async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const body = req.body as Partial<WritingTask>;
    if (body.isCustom === false && !req.accessState?.isAdmin) {
      res
        .status(403)
        .json({ error: 'Добавлять официальные задания библиотеки может только администратор.' });
      return;
    }
    if (!body.promptText || !body.promptText.trim()) {
      res.status(400).json({ error: 'Текст задания обязателен.' });
      return;
    }
    const imgErr = validateImagePayload(body.imageUrl);
    if (imgErr) {
      res.status(400).json({ error: imgErr });
      return;
    }

    const newTask: WritingTask = {
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: (body.title || 'Custom Writing Topic').trim(),
      format: body.format === 'general' ? 'general' : 'academic',
      taskNumber: body.taskNumber === 1 ? 1 : 2,
      taskType: (body.taskType || 'Agree or Disagree') as WritingTask['taskType'],
      promptText: body.promptText.trim(),
      bulletPoints: Array.isArray(body.bulletPoints)
        ? body.bulletPoints.map((b) => b.trim()).filter(Boolean)
        : undefined,
      imageUrl: body.imageUrl || undefined,
      chartSpec: body.chartSpec || undefined,
      tags: Array.isArray(body.tags)
        ? body.tags.map((t) => t.trim()).filter(Boolean)
        : ['Custom'],
      difficulty: body.difficulty || 'Band 7.0',
      recommendedMinutes:
        typeof body.recommendedMinutes === 'number' && body.recommendedMinutes > 0
          ? body.recommendedMinutes
          : body.taskNumber === 1
          ? 20
          : 40,
      isCustom: body.isCustom !== false,
      aiDetectedType: body.aiDetectedType,
      createdAt: new Date().toISOString(),
      learningHints: body.learningHints,
    };

    if (newTask.isCustom) {
      await withUserLock(user.id, async () => {
        const userDb = await readUserDb(user);
        userDb.tasks.unshift(newTask);
        await writeUserDb(user, userDb);
      });
    } else {
      const catalog = await loadGlobalIeltsCatalog();
      await saveGlobalCatalogKey('ielts_tasks', [newTask, ...catalog.tasks]);
    }
    res.status(201).json(newTask);
  });

  router.put('/tasks/:id', validateBody(updateTaskBodySchema), async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const { id } = req.params;
    const body = req.body as Partial<WritingTask>;
    const imgErr = validateImagePayload(body.imageUrl);
    if (imgErr) {
      res.status(400).json({ error: imgErr });
      return;
    }

    const catalog = await loadGlobalIeltsCatalog();
    const globalIdx = catalog.tasks.findIndex((t) => t.id === id);
    if (globalIdx !== -1) {
      if (!req.accessState?.isAdmin) {
        res
          .status(403)
          .json({ error: 'Редактировать задания библиотеки может только администратор.' });
        return;
      }
      const updatedTask: WritingTask = {
        ...catalog.tasks[globalIdx],
        ...body,
        id: catalog.tasks[globalIdx].id,
        isCustom: body.isCustom ?? catalog.tasks[globalIdx].isCustom,
      };
      const nextTasks = [...catalog.tasks];
      nextTasks[globalIdx] = updatedTask;
      await saveGlobalCatalogKey('ielts_tasks', nextTasks);
      res.json(updatedTask);
      return;
    }

    const outcome = await withUserLock(user.id, async () => {
      const userDb = await readUserDb(user);
      const idx = userDb.tasks.findIndex((t) => t.id === id && t.isCustom);
      if (idx === -1) return { status: 404 as const };
      userDb.tasks[idx] = {
        ...userDb.tasks[idx],
        ...body,
        id: userDb.tasks[idx].id,
        isCustom: userDb.tasks[idx].isCustom,
      };
      await writeUserDb(user, userDb);
      return { status: 200 as const, task: userDb.tasks[idx] };
    });
    if (outcome.status === 404) {
      res.status(404).json({ error: 'Задание не найдено.' });
      return;
    }
    res.json(outcome.task);
  });

  router.delete('/tasks/:id', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const { id } = req.params;
    const catalog = await loadGlobalIeltsCatalog();
    const isOfficial = catalog.tasks.some((t) => t.id === id);
    if (isOfficial) {
      if (!req.accessState?.isAdmin) {
        res
          .status(403)
          .json({ error: 'Удалять задания официальной библиотеки может только администратор.' });
        return;
      }
      await Promise.all([
        saveGlobalCatalogKey(
          'ielts_tasks',
          catalog.tasks.filter((t) => t.id !== id)
        ),
        saveGlobalCatalogKey(
          'ielts_mock_tests',
          catalog.mockTests.filter((m) => m.task1Id !== id && m.task2Id !== id)
        ),
      ]);
      res.json({ ok: true });
      return;
    }

    const status = await withUserLock(user.id, async () => {
      const userDb = await readUserDb(user);
      const target = userDb.tasks.find((t) => t.id === id && t.isCustom);
      if (!target) return 404 as const;
      userDb.tasks = userDb.tasks.filter((t) => t.id !== id);
      await writeUserDb(user, userDb);
      return 200 as const;
    });
    if (status === 404) {
      res.status(404).json({ error: 'Задание не найдено.' });
      return;
    }
    res.json({ ok: true });
  });

  router.post(
    '/mock-tests',
    requireAdmin,
    validateBody(createMockTestBodySchema),
    async (req: AuthRequest, res) => {
      const body = req.body as Partial<MockTest>;
      if (!body.title || !body.task1Id || !body.task2Id) {
        res.status(400).json({ error: 'Укажите название и оба задания (Task 1 и Task 2).' });
        return;
      }
      const catalog = await loadGlobalIeltsCatalog();
      const userDb = await readUserDb(req.dbUser!);
      const allTasks = [...catalog.tasks, ...userDb.tasks];
      const t1 = allTasks.find((t) => t.id === body.task1Id && t.taskNumber === 1);
      const t2 = allTasks.find((t) => t.id === body.task2Id && t.taskNumber === 2);
      if (!t1 || !t2) {
        res.status(400).json({ error: 'Выбранные задания не найдены.' });
        return;
      }
      const mock: MockTest = {
        id: `mock-${Date.now()}`,
        title: body.title.trim(),
        format: body.format === 'general' ? 'general' : 'academic',
        description: (
          body.description || 'Полный тренировочный тест IELTS Writing (60 минут).'
        ).trim(),
        difficulty: body.difficulty || 'Band 7.0',
        task1Id: t1.id,
        task2Id: t2.id,
        totalMinutes: 60,
        createdAt: new Date().toISOString(),
      };
      await saveGlobalCatalogKey('ielts_mock_tests', [mock, ...catalog.mockTests]);
      res.status(201).json(mock);
    }
  );

  router.delete('/mock-tests/:id', requireAdmin, async (req: AuthRequest, res) => {
    const { id } = req.params;
    const catalog = await loadGlobalIeltsCatalog();
    await saveGlobalCatalogKey(
      'ielts_mock_tests',
      catalog.mockTests.filter((m) => m.id !== id)
    );
    res.json({ ok: true });
  });

  router.put('/drafts/:key', validateBody(putDraftBodySchema), async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const { key } = req.params;
    const body = req.body as Partial<DraftEntry>;
    const saved = await withUserLock(user.id, async () => {
      const userDb = await readUserDb(user);
      const existing = userDb.drafts[key];
      const nextBookmarked =
        typeof body.bookmarked === 'boolean' ? body.bookmarked : existing?.bookmarked;
      const nextBookmarkedAt =
        typeof body.bookmarked === 'boolean'
          ? body.bookmarked
            ? existing?.bookmarkedAt ?? new Date().toISOString()
            : undefined
          : existing?.bookmarkedAt;

      const draft: DraftEntry = {
        key,
        task1Text: body.task1Text ?? existing?.task1Text ?? '',
        task2Text: body.task2Text ?? existing?.task2Text ?? '',
        remainingSeconds:
          typeof body.remainingSeconds === 'number'
            ? body.remainingSeconds
            : existing?.remainingSeconds ?? 0,
        startedAtIso: existing?.startedAtIso ?? body.startedAtIso ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        bookmarked: nextBookmarked,
        bookmarkedAt: nextBookmarkedAt,
        bookmarkTitle:
          typeof body.bookmarkTitle === 'string'
            ? body.bookmarkTitle.trim() || undefined
            : existing?.bookmarkTitle,
      };
      await upsertNormalizedDraft(user.id, draft);
      return draft;
    });
    res.json(saved);
  });

  router.patch('/drafts/:key/bookmark', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const { key } = req.params;
    const body = req.body as {
      bookmarked?: boolean;
      bookmarkTitle?: string;
      task1Text?: string;
      task2Text?: string;
      remainingSeconds?: number;
    };
    const result = await withUserLock(user.id, async () => {
      const userDb = await readUserDb(user);
      const existing = userDb.drafts[key];
      if (!existing && typeof body.task1Text !== 'string' && typeof body.task2Text !== 'string') {
        return null;
      }
      const nextBookmarked =
        typeof body.bookmarked === 'boolean' ? body.bookmarked : !existing?.bookmarked;
      const now = new Date().toISOString();
      const draft: DraftEntry = {
        key,
        task1Text: typeof body.task1Text === 'string' ? body.task1Text : existing?.task1Text ?? '',
        task2Text: typeof body.task2Text === 'string' ? body.task2Text : existing?.task2Text ?? '',
        remainingSeconds:
          typeof body.remainingSeconds === 'number'
            ? body.remainingSeconds
            : existing?.remainingSeconds ?? 0,
        startedAtIso: existing?.startedAtIso ?? now,
        updatedAt: existing?.updatedAt ?? now,
        bookmarked: nextBookmarked,
        bookmarkedAt: nextBookmarked ? existing?.bookmarkedAt ?? now : undefined,
        bookmarkTitle:
          typeof body.bookmarkTitle === 'string'
            ? body.bookmarkTitle.trim() || undefined
            : existing?.bookmarkTitle,
      };
      userDb.drafts[key] = draft;
      await upsertNormalizedDraft(user.id, draft);
      return { draft, drafts: userDb.drafts };
    });
    if (!result) {
      res.status(404).json({ error: 'Черновик не найден.' });
      return;
    }
    res.json(result);
  });

  router.delete('/drafts/:key', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const { key } = req.params;
    await withUserLock(user.id, async () => {
      await deleteNormalizedDraft(user.id, key);
    });
    res.json({ ok: true });
  });

  router.post(
    '/ai/classify-topic',
    validateBody(classifyTopicBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      if (!checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
        return;
      }

      const { promptText, formatHint, taskNumberHint, imageUrl } = req.body as {
        promptText?: string;
        formatHint?: IeltsFormat;
        taskNumberHint?: TaskNumber;
        imageUrl?: string;
      };

      if (!promptText || !promptText.trim()) {
        res.status(400).json({ error: 'Введите текст условия задания для классификации.' });
        return;
      }
      const imgErr = validateImagePayload(imageUrl);
      if (imgErr) {
        res.status(400).json({ error: imgErr });
        return;
      }

      const quota = await enforceDailyAiRequestQuota(user.id);
      if (!quota.ok) {
        sendQuotaError(res, quota);
        return;
      }

      try {
        const result = await classifyCustomTopicWithAI({
          promptText: promptText.trim(),
          formatHint,
          taskNumberHint,
          imageUrl,
          userId: user.id,
        });
        res.json(result);
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  // Guided Pre-Writing Outline Builder + Band 8 Drills (with deterministic fallback)
  router.post(
    '/writing/outline-coach',
    validateBody(writingOutlineCoachBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const body = req.body as {
        taskId?: string;
        taskNumber: TaskNumber;
        format?: IeltsFormat;
        taskType: string;
        promptText: string;
        uiLanguage?: UiLanguageCode;
        currentDraftText?: string;
        useAi?: boolean;
      };

      let allowAi = body.useAi !== false && isGeminiApiKeyConfigured();
      if (allowAi) {
        if (!checkAiRateLimit(getRateLimitKey(req))) {
          allowAi = false;
        } else {
          const quota = await enforceDailyAiRequestQuota(user.id);
          if (!quota.ok) {
            allowAi = false;
          }
        }
      }

      try {
        const coach = await generatePreWritingOutlineCoachWithAI({
          taskNumber: body.taskNumber,
          format: body.format === 'general' ? 'general' : 'academic',
          taskType: body.taskType,
          promptText: body.promptText,
          uiLanguage: body.uiLanguage ?? 'ru',
          currentDraftText: body.currentDraftText,
          useAi: allowAi,
          userId: user.id,
        });
        res.json({ coach });
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.post(
    '/submissions/evaluate',
    validateBody(evaluateSubmissionBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const body = req.body as {
        mode: 'mock' | PracticeMode;
        format: IeltsFormat;
        engineMode?: AssessmentEngineMode;
        mockTestId?: string;
        draftKey?: string;
        task1?: {
          taskId: string;
          essayText: string;
          timeSpentSec: number;
          timeDistribution?: TimeDistributionBreakdown;
        };
        task2?: {
          taskId: string;
          essayText: string;
          timeSpentSec: number;
          timeDistribution?: TimeDistributionBreakdown;
        };
      };

      if (!body.task1 && !body.task2) {
        res.status(400).json({ error: 'Необходимо написать ответ хотя бы на одно задание.' });
        return;
      }

      const userDb = await readUserDb(user);
      const engineMode: AssessmentEngineMode =
        body.engineMode || userDb.settings.preferredEngine || 'internal';
      if (engineMode === 'compare') {
        const entitlements = await getEntitlements(user.id);
        if (!entitlements.isVip) {
          res.status(403).json({
            code: 'VIP_REQUIRED',
            error: 'Двойная проверка Compare Both Engines доступна только по VIP-подписке.',
          });
          return;
        }
      }
      if (engineMode !== 'internal' && !checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({
          error:
            'Слишком много запросов к External AI. Попробуйте через минуту или переключитесь на Internal Examiner.',
        });
        return;
      }

      try {
        let part1: TaskSubmissionPart | undefined;
        let part2: TaskSubmissionPart | undefined;

        const taskObj1 =
          body.task1 && body.task1.essayText.trim()
            ? userDb.tasks.find((t) => t.id === body.task1!.taskId)
            : undefined;
        const taskObj2 =
          body.task2 && body.task2.essayText.trim()
            ? userDb.tasks.find((t) => t.id === body.task2!.taskId)
            : undefined;

        if (body.task1 && body.task1.essayText.trim() && !taskObj1) {
          res.status(404).json({ error: 'Задание Task 1 не найдено.' });
          return;
        }
        if (body.task2 && body.task2.essayText.trim() && !taskObj2) {
          res.status(404).json({ error: 'Задание Task 2 не найдено.' });
          return;
        }

        const quotaTasks: Array<{ taskNumber: TaskNumber; wordCount: number }> = [];
        if (taskObj1 && body.task1) {
          quotaTasks.push({ taskNumber: 1, wordCount: countWords(body.task1.essayText) });
        }
        if (taskObj2 && body.task2) {
          quotaTasks.push({ taskNumber: 2, wordCount: countWords(body.task2.essayText) });
        }
        const quota = await enforceEssayQuotaAndLength({
          userId: user.id,
          tasks: quotaTasks,
          usesExternalAi: engineMode !== 'internal',
        });
        if (!quota.ok) {
          sendQuotaError(res, quota);
          return;
        }

        const [res1, res2] = await Promise.all([
          taskObj1 && body.task1
            ? runSinglePartAssessment({
                task: taskObj1,
                essayText: body.task1.essayText,
                settings: userDb.settings,
                engineMode,
                userId: user.id,
              })
            : Promise.resolve(undefined),
          taskObj2 && body.task2
            ? runSinglePartAssessment({
                task: taskObj2,
                essayText: body.task2.essayText,
                settings: userDb.settings,
                engineMode,
                userId: user.id,
              })
            : Promise.resolve(undefined),
        ]);

        if (taskObj1 && body.task1 && res1) {
          const td1 = sanitizeTimeDistribution(body.task1.timeDistribution);
          part1 = {
            taskId: taskObj1.id,
            taskTitle: taskObj1.title,
            taskType: taskObj1.taskType,
            taskNumber: 1,
            promptSnapshot: taskObj1.promptText,
            timeSpentSec: body.task1.timeSpentSec || td1?.totalSec || 0,
            ...(td1 ? { timeDistribution: td1 } : {}),
            revisions: [
              {
                version: 1,
                essayText: body.task1.essayText,
                wordCount: countWords(body.task1.essayText),
                createdAt: new Date().toISOString(),
                evaluation: res1.evaluation,
                secondaryEvaluation: res1.secondaryEvaluation,
                comparisonReport: res1.comparisonReport,
              },
            ],
          };
        }

        if (taskObj2 && body.task2 && res2) {
          const td2 = sanitizeTimeDistribution(body.task2.timeDistribution);
          part2 = {
            taskId: taskObj2.id,
            taskTitle: taskObj2.title,
            taskType: taskObj2.taskType,
            taskNumber: 2,
            promptSnapshot: taskObj2.promptText,
            timeSpentSec: body.task2.timeSpentSec || td2?.totalSec || 0,
            ...(td2 ? { timeDistribution: td2 } : {}),
            revisions: [
              {
                version: 1,
                essayText: body.task2.essayText,
                wordCount: countWords(body.task2.essayText),
                createdAt: new Date().toISOString(),
                evaluation: res2.evaluation,
                secondaryEvaluation: res2.secondaryEvaluation,
                comparisonReport: res2.comparisonReport,
              },
            ],
          };
        }

        if (!part1 && !part2) {
          res
            .status(400)
            .json({ error: 'Текст ответа пустой. Напишите хотя бы несколько предложений.' });
          return;
        }

        const savedResult = await withUserLock(user.id, async () => {
          const latestDb = await readUserDb(user);
          const mockObj = body.mockTestId
            ? latestDb.mockTests.find((m) => m.id === body.mockTestId)
            : undefined;

          const overallWritingBand =
            part1 && part2
              ? calculateOverallWritingBand(
                  part1.revisions[0].evaluation.taskBand,
                  part2.revisions[0].evaluation.taskBand
                )
              : undefined;

          const now = new Date().toISOString();
          const submission: Submission = {
            id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            mode: body.mode || 'practice',
            format: body.format || 'academic',
            engineMode,
            mockTestId: mockObj?.id,
            mockTestTitle: mockObj?.title,
            createdAt: now,
            updatedAt: now,
            task1: part1,
            task2: part2,
            overallWritingBand,
          };

          latestDb.submissions.unshift(submission);
          latestDb.userProfile = awardStudyXp(
            latestDb.userProfile,
            overallWritingBand ? 45 : 25
          );
          await syncNormalizedSubmission(user.id, submission);
          await syncWritingMistakesForSubmission(user.id, submission, latestDb.errorJournal);
          if (body.draftKey) {
            delete latestDb.drafts[body.draftKey];
            await deleteNormalizedDraft(user.id, body.draftKey);
          }
          const recalc = await autoRecalculateStudyPlanInDb({
            user,
            appDb: latestDb,
            triggerSource: 'auto_submission',
          });
          return {
            submission,
            errorJournal: latestDb.errorJournal,
            studyPlan: recalc.plan,
            userProfile: recalc.userProfile,
          };
        });

        res.status(201).json(savedResult);
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.post(
    '/submissions/evaluate-stream',
    validateBody(evaluateSubmissionBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const body = req.body as {
        mode: 'mock' | PracticeMode;
        format: IeltsFormat;
        engineMode?: AssessmentEngineMode;
        mockTestId?: string;
        draftKey?: string;
        task1?: {
          taskId: string;
          essayText: string;
          timeSpentSec: number;
          timeDistribution?: TimeDistributionBreakdown;
        };
        task2?: {
          taskId: string;
          essayText: string;
          timeSpentSec: number;
          timeDistribution?: TimeDistributionBreakdown;
        };
      };

      const hasTask1 = Boolean(body.task1 && body.task1.essayText.trim());
      const hasTask2 = Boolean(body.task2 && body.task2.essayText.trim());

      if (!hasTask1 && !hasTask2) {
        res
          .status(400)
          .json({ error: 'Текст ответа пустой. Напишите хотя бы несколько предложений.' });
        return;
      }

      const userDb = await readUserDb(user);
      const engineMode: AssessmentEngineMode =
        body.engineMode || userDb.settings.preferredEngine || 'internal';
      if (engineMode === 'compare') {
        const entitlements = await getEntitlements(user.id);
        if (!entitlements.isVip) {
          res.status(403).json({
            code: 'VIP_REQUIRED',
            error: 'Двойная проверка Compare Both Engines доступна только по VIP-подписке.',
          });
          return;
        }
      }
      if (engineMode !== 'internal' && !checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({
          error:
            'Слишком много запросов к External AI. Попробуйте через минуту или используйте Internal IELTS Examiner.',
        });
        return;
      }
      const taskObj1 = hasTask1 ? userDb.tasks.find((t) => t.id === body.task1!.taskId) : undefined;
      const taskObj2 = hasTask2 ? userDb.tasks.find((t) => t.id === body.task2!.taskId) : undefined;

      if (hasTask1 && !taskObj1) {
        res.status(404).json({ error: 'Задание Task 1 не найдено.' });
        return;
      }
      if (hasTask2 && !taskObj2) {
        res.status(404).json({ error: 'Задание Task 2 не найдено.' });
        return;
      }

      const streamQuotaTasks: Array<{ taskNumber: TaskNumber; wordCount: number }> = [];
      if (hasTask1 && taskObj1 && body.task1) {
        streamQuotaTasks.push({ taskNumber: 1, wordCount: countWords(body.task1.essayText) });
      }
      if (hasTask2 && taskObj2 && body.task2) {
        streamQuotaTasks.push({ taskNumber: 2, wordCount: countWords(body.task2.essayText) });
      }
      const streamQuota = await enforceEssayQuotaAndLength({
        userId: user.id,
        tasks: streamQuotaTasks,
        usesExternalAi: engineMode !== 'internal',
      });
      if (!streamQuota.ok) {
        sendQuotaError(res, streamQuota);
        return;
      }

      initSseResponse(res);

      let clientClosed = false;
      res.on('close', () => {
        if (!res.writableEnded) {
          clientClosed = true;
        }
      });

      const startedAt = Date.now();
      const isDualMock = hasTask1 && hasTask2;
      let lastProgress: AnalysisProgressEvent = {
        percent: 4,
        stageKey: 'connect',
        stage: 'Подготовка проверки',
        detail: isDualMock
          ? 'Запускаем параллельную экспертизу Task 1 и Task 2…'
          : 'Отправляем задание и ваш ответ в модель Gemini…',
        taskNumber: hasTask1 ? 1 : 2,
        taskStepLabel: isDualMock ? 'Параллельная проверка Task 1 + Task 2' : undefined,
        charsReceived: 0,
        annotationsDetected: 0,
        elapsedSec: 0,
        estimatedRemainingSec: null,
      };

      const emitProgress = (evt: AnalysisProgressEvent) => {
        lastProgress = evt;
        if (!clientClosed) {
          writeSseEvent(res, 'progress', evt);
        }
      };

      emitProgress(lastProgress);

      const heartbeat = setInterval(() => {
        if (clientClosed || res.writableEnded) return;
        const elapsedMs = Date.now() - startedAt;
        const elapsedSec = Math.floor(elapsedMs / 1000);
        const nextPercent =
          lastProgress.stageKey === 'connect' && lastProgress.percent < 20
            ? lastProgress.percent + 1
            : lastProgress.percent;
        emitProgress({
          ...lastProgress,
          percent: nextPercent,
          elapsedSec,
          estimatedRemainingSec: computeEtaSeconds(nextPercent, elapsedMs),
        });
      }, 850);

      let task1Update: GeminiProgressUpdate = {
        percent: 6,
        stageKey: 'connect',
        stage: 'Подключение к модели Gemini',
        detail: 'Передаём Task 1…',
        charsReceived: 0,
        annotationsDetected: 0,
      };
      let task2Update: GeminiProgressUpdate = {
        percent: 6,
        stageKey: 'connect',
        stage: 'Подключение к модели Gemini',
        detail: 'Передаём Task 2…',
        charsReceived: 0,
        annotationsDetected: 0,
      };

      const mapProgress = (
        taskNum: TaskNumber,
        stepLabel: string | undefined,
        update: GeminiProgressUpdate
      ) => {
        if (taskNum === 1) task1Update = update;
        else task2Update = update;

        const elapsedMs = Date.now() - startedAt;
        const combinedRaw = isDualMock
          ? task1Update.percent * 0.45 + task2Update.percent * 0.55
          : update.percent;
        const scaledPercent = Math.round(4 + (91 * combinedRaw) / 100);
        const clamped = Math.max(lastProgress.percent, Math.min(95, scaledPercent));

        emitProgress({
          ...update,
          percent: clamped,
          taskNumber: taskNum,
          taskStepLabel: isDualMock ? 'Параллельная проверка Task 1 + Task 2' : stepLabel,
          charsReceived: isDualMock
            ? task1Update.charsReceived + task2Update.charsReceived
            : update.charsReceived,
          annotationsDetected: isDualMock
            ? task1Update.annotationsDetected + task2Update.annotationsDetected
            : update.annotationsDetected,
          elapsedSec: Math.floor(elapsedMs / 1000),
          estimatedRemainingSec: computeEtaSeconds(clamped, elapsedMs),
        });
      };

      try {
        const [res1, res2] = await Promise.all([
          hasTask1 && taskObj1 && body.task1
            ? runSinglePartAssessment({
                task: taskObj1,
                essayText: body.task1.essayText,
                settings: userDb.settings,
                engineMode,
                userId: user.id,
                onProgress: (u) => mapProgress(1, 'Task 1', u),
              })
            : Promise.resolve(undefined),
          hasTask2 && taskObj2 && body.task2
            ? runSinglePartAssessment({
                task: taskObj2,
                essayText: body.task2.essayText,
                settings: userDb.settings,
                engineMode,
                userId: user.id,
                onProgress: (u) => mapProgress(2, 'Task 2', u),
              })
            : Promise.resolve(undefined),
        ]);

        let part1: TaskSubmissionPart | undefined;
        let part2: TaskSubmissionPart | undefined;

        if (hasTask1 && taskObj1 && body.task1 && res1) {
          const td1 = sanitizeTimeDistribution(body.task1.timeDistribution);
          part1 = {
            taskId: taskObj1.id,
            taskTitle: taskObj1.title,
            taskType: taskObj1.taskType,
            taskNumber: 1,
            promptSnapshot: taskObj1.promptText,
            timeSpentSec: body.task1.timeSpentSec || td1?.totalSec || 0,
            ...(td1 ? { timeDistribution: td1 } : {}),
            revisions: [
              {
                version: 1,
                essayText: body.task1.essayText,
                wordCount: countWords(body.task1.essayText),
                createdAt: new Date().toISOString(),
                evaluation: res1.evaluation,
                secondaryEvaluation: res1.secondaryEvaluation,
                comparisonReport: res1.comparisonReport,
              },
            ],
          };
        }

        if (hasTask2 && taskObj2 && body.task2 && res2) {
          const td2 = sanitizeTimeDistribution(body.task2.timeDistribution);
          part2 = {
            taskId: taskObj2.id,
            taskTitle: taskObj2.title,
            taskType: taskObj2.taskType,
            taskNumber: 2,
            promptSnapshot: taskObj2.promptText,
            timeSpentSec: body.task2.timeSpentSec || td2?.totalSec || 0,
            ...(td2 ? { timeDistribution: td2 } : {}),
            revisions: [
              {
                version: 1,
                essayText: body.task2.essayText,
                wordCount: countWords(body.task2.essayText),
                createdAt: new Date().toISOString(),
                evaluation: res2.evaluation,
                secondaryEvaluation: res2.secondaryEvaluation,
                comparisonReport: res2.comparisonReport,
              },
            ],
          };
        }

        const elapsedMs = Date.now() - startedAt;
        emitProgress({
          ...lastProgress,
          percent: 97,
          stageKey: 'saving',
          stage: 'Сохранение результатов и обновление профиля ошибок',
          detail: 'Рассчитываем итоговый Band Score и обновляем журнал ошибок…',
          elapsedSec: Math.floor(elapsedMs / 1000),
          estimatedRemainingSec: 1,
        });

        const saved = await withUserLock(user.id, async () => {
          const latestDb = await readUserDb(user);
          const mockObj = body.mockTestId
            ? latestDb.mockTests.find((m) => m.id === body.mockTestId)
            : undefined;

          const overallWritingBand =
            part1 && part2
              ? calculateOverallWritingBand(
                  part1.revisions[0].evaluation.taskBand,
                  part2.revisions[0].evaluation.taskBand
                )
              : undefined;

          const focusEvents = Array.isArray((req.body as { focusEvents?: unknown }).focusEvents)
            ? (req.body as {
                focusEvents: Array<{
                  type: 'fullscreen_exit' | 'tab_hidden' | 'window_blur';
                  at: string;
                }>;
              }).focusEvents
            : [];

          const now = new Date().toISOString();
          const submission: Submission = {
            id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            mode: body.mode || 'practice',
            format: body.format || 'academic',
            engineMode,
            mockTestId: mockObj?.id,
            mockTestTitle: mockObj?.title,
            createdAt: now,
            updatedAt: now,
            task1: part1,
            task2: part2,
            overallWritingBand,
            focusEvents: focusEvents.length > 0 ? focusEvents : undefined,
            sessionIntegrity: focusEvents.length > 0 ? 'interrupted' : 'standard',
          };

          latestDb.submissions.unshift(submission);
          latestDb.userProfile = awardStudyXp(
            latestDb.userProfile,
            overallWritingBand ? 45 : 25
          );
          await syncNormalizedSubmission(user.id, submission);
          await syncWritingMistakesForSubmission(user.id, submission, latestDb.errorJournal);
          if (body.draftKey) {
            delete latestDb.drafts[body.draftKey];
            await deleteNormalizedDraft(user.id, body.draftKey);
          }
          const recalc = await autoRecalculateStudyPlanInDb({
            user,
            appDb: latestDb,
            triggerSource: 'auto_submission',
          });
          return {
            submission,
            errorJournal: latestDb.errorJournal,
            studyPlan: recalc.plan,
            userProfile: recalc.userProfile,
          };
        });

        emitProgress({
          ...lastProgress,
          percent: 100,
          stageKey: 'done',
          stage: 'Проверка завершена',
          detail: 'Диагностический отчёт готов.',
          elapsedSec: Math.floor((Date.now() - startedAt) / 1000),
          estimatedRemainingSec: 0,
        });

        if (!clientClosed) {
          writeSseEvent(res, 'done', saved);
        }
        res.end();
      } catch (err) {
        const formatted = formatGeminiError(err);
        console.error('[evaluate-stream] failed:', err instanceof Error ? err.message : String(err));
        if (!clientClosed) {
          writeSseEvent(res, 'error', { error: formatted.message, status: formatted.status });
        }
        res.end();
      } finally {
        clearInterval(heartbeat);
      }
    }
  );

  router.post(
    '/submissions/:id/revise-stream',
    validateBody(reviseSubmissionBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const { id } = req.params;
      const { taskNumber, revisedText, engineMode: bodyEngine } = req.body as {
        taskNumber: TaskNumber;
        revisedText: string;
        engineMode?: AssessmentEngineMode;
      };

      if (!revisedText || !revisedText.trim()) {
        res.status(400).json({ error: 'Исправленный текст не может быть пустым.' });
        return;
      }

      const userDb = await readUserDb(user);
      const submission = userDb.submissions.find((s) => s.id === id);
      if (!submission) {
        res.status(404).json({ error: 'Работа не найдена.' });
        return;
      }

      const engineMode: AssessmentEngineMode =
        bodyEngine || submission.engineMode || userDb.settings.preferredEngine || 'internal';
      if (engineMode === 'compare') {
        const entitlements = await getEntitlements(user.id);
        if (!entitlements.isVip) {
          res.status(403).json({
            code: 'VIP_REQUIRED',
            error: 'Двойная проверка Compare Both Engines доступна только по VIP-подписке.',
          });
          return;
        }
      }
      if (engineMode !== 'internal' && !checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
        return;
      }

      const part = taskNumber === 1 ? submission.task1 : submission.task2;
      if (!part) {
        res.status(404).json({ error: 'Эта часть задания отсутствует в данной работе.' });
        return;
      }

      const taskObj = userDb.tasks.find((t) => t.id === part.taskId);
      if (!taskObj) {
        res.status(404).json({ error: 'Исходное задание не найдено в библиотеке.' });
        return;
      }

      const revQuota = await enforceEssayQuotaAndLength({
        userId: user.id,
        tasks: [{ taskNumber, wordCount: countWords(revisedText) }],
        usesExternalAi: engineMode !== 'internal',
      });
      if (!revQuota.ok) {
        sendQuotaError(res, revQuota);
        return;
      }

      const latestRevision = part.revisions[part.revisions.length - 1];
      initSseResponse(res);

      let clientClosed = false;
      res.on('close', () => {
        if (!res.writableEnded) clientClosed = true;
      });

      const startedAt = Date.now();
      let lastProgress: AnalysisProgressEvent = {
        percent: 5,
        stageKey: 'connect',
        stage: 'Подготовка сравнения версий',
        detail: 'Сравниваем исходную и обновлённую редакции…',
        taskNumber,
        taskStepLabel: `Редакция v${part.revisions.length + 1}`,
        charsReceived: 0,
        annotationsDetected: 0,
        elapsedSec: 0,
        estimatedRemainingSec: null,
      };

      const emitProgress = (evt: AnalysisProgressEvent) => {
        lastProgress = evt;
        if (!clientClosed) writeSseEvent(res, 'progress', evt);
      };

      emitProgress(lastProgress);

      const heartbeat = setInterval(() => {
        if (clientClosed || res.writableEnded) return;
        const elapsedMs = Date.now() - startedAt;
        const nextPercent =
          lastProgress.stageKey === 'connect' && lastProgress.percent < 11
            ? lastProgress.percent + 1
            : lastProgress.percent;
        emitProgress({
          ...lastProgress,
          percent: nextPercent,
          elapsedSec: Math.floor(elapsedMs / 1000),
          estimatedRemainingSec: computeEtaSeconds(nextPercent, elapsedMs),
        });
      }, 900);

      try {
        const assessed = await runSinglePartAssessment({
          task: taskObj,
          essayText: revisedText,
          settings: userDb.settings,
          engineMode,
          userId: user.id,
          previousEval: latestRevision.evaluation,
          originalEssay: latestRevision.essayText,
          onProgress: (update) => {
            const elapsedMs = Date.now() - startedAt;
            const clamped = Math.max(lastProgress.percent, Math.min(95, update.percent));
            emitProgress({
              ...update,
              percent: clamped,
              taskNumber,
              taskStepLabel: `Редакция v${part.revisions.length + 1}`,
              elapsedSec: Math.floor(elapsedMs / 1000),
              estimatedRemainingSec: computeEtaSeconds(clamped, elapsedMs),
            });
          },
        });

        emitProgress({
          ...lastProgress,
          percent: 97,
          stageKey: 'saving',
          stage: 'Сохранение новой редакции',
          detail: 'Пересчитываем общий балл и обновляем журнал ошибок…',
          elapsedSec: Math.floor((Date.now() - startedAt) / 1000),
          estimatedRemainingSec: 1,
        });

        const saved = await withUserLock(user.id, async () => {
          const latestDb = await readUserDb(user);
          const freshSub = latestDb.submissions.find((s) => s.id === id);
          if (!freshSub) throw new Error('Работа не найдена при сохранении.');
          const freshPart = taskNumber === 1 ? freshSub.task1 : freshSub.task2;
          if (!freshPart) throw new Error('Часть задания не найдена при сохранении.');

          freshPart.revisions.push({
            version: freshPart.revisions.length + 1,
            essayText: revisedText,
            wordCount: countWords(revisedText),
            createdAt: new Date().toISOString(),
            evaluation: assessed.evaluation,
            secondaryEvaluation: assessed.secondaryEvaluation,
            comparisonReport: assessed.comparisonReport,
          });

          if (freshSub.task1 && freshSub.task2) {
            const t1Latest = freshSub.task1.revisions[freshSub.task1.revisions.length - 1];
            const t2Latest = freshSub.task2.revisions[freshSub.task2.revisions.length - 1];
            freshSub.overallWritingBand = calculateOverallWritingBand(
              t1Latest.evaluation.taskBand,
              t2Latest.evaluation.taskBand
            );
          }

          freshSub.updatedAt = new Date().toISOString();
          await syncNormalizedSubmission(user.id, freshSub);
          await syncWritingMistakesForSubmission(user.id, freshSub, latestDb.errorJournal);
          const recalc = await autoRecalculateStudyPlanInDb({
            user,
            appDb: latestDb,
            triggerSource: 'auto_submission',
          });
          return {
            submission: freshSub,
            errorJournal: latestDb.errorJournal,
            studyPlan: recalc.plan,
            userProfile: recalc.userProfile,
          };
        });

        emitProgress({
          ...lastProgress,
          percent: 100,
          stageKey: 'done',
          stage: 'Повторная проверка завершена',
          detail: 'Отчёт по новой редакции готов.',
          elapsedSec: Math.floor((Date.now() - startedAt) / 1000),
          estimatedRemainingSec: 0,
        });

        if (!clientClosed) writeSseEvent(res, 'done', saved);
        res.end();
      } catch (err) {
        const formatted = formatGeminiError(err);
        if (!clientClosed) {
          writeSseEvent(res, 'error', { error: formatted.message, status: formatted.status });
        }
        res.end();
      } finally {
        clearInterval(heartbeat);
      }
    }
  );

  router.post(
    '/submissions/:id/revise',
    validateBody(reviseSubmissionBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const { id } = req.params;
      const { taskNumber, revisedText, engineMode: bodyEngine } = req.body as {
        taskNumber: TaskNumber;
        revisedText: string;
        engineMode?: AssessmentEngineMode;
      };

      if (!revisedText || !revisedText.trim()) {
        res.status(400).json({ error: 'Исправленный текст не может быть пустым.' });
        return;
      }

      const userDb = await readUserDb(user);
      const submission = userDb.submissions.find((s) => s.id === id);
      if (!submission) {
        res.status(404).json({ error: 'Работа не найдена.' });
        return;
      }

      const engineMode: AssessmentEngineMode =
        bodyEngine || submission.engineMode || userDb.settings.preferredEngine || 'internal';
      if (engineMode === 'compare') {
        const entitlements = await getEntitlements(user.id);
        if (!entitlements.isVip) {
          res.status(403).json({
            code: 'VIP_REQUIRED',
            error: 'Двойная проверка Compare Both Engines доступна только по VIP-подписке.',
          });
          return;
        }
      }
      if (engineMode !== 'internal' && !checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
        return;
      }

      const part = taskNumber === 1 ? submission.task1 : submission.task2;
      if (!part) {
        res.status(404).json({ error: 'Эта часть задания отсутствует в данной работе.' });
        return;
      }

      const taskObj = userDb.tasks.find((t) => t.id === part.taskId);
      if (!taskObj) {
        res.status(404).json({ error: 'Исходное задание не найдено в библиотеке.' });
        return;
      }

      const revQuota = await enforceEssayQuotaAndLength({
        userId: user.id,
        tasks: [{ taskNumber, wordCount: countWords(revisedText) }],
        usesExternalAi: engineMode !== 'internal',
      });
      if (!revQuota.ok) {
        sendQuotaError(res, revQuota);
        return;
      }

      const latestRevision = part.revisions[part.revisions.length - 1];

      try {
        const assessed = await runSinglePartAssessment({
          task: taskObj,
          essayText: revisedText,
          settings: userDb.settings,
          engineMode,
          userId: user.id,
          previousEval: latestRevision.evaluation,
          originalEssay: latestRevision.essayText,
        });

        const saved = await withUserLock(user.id, async () => {
          const latestDb = await readUserDb(user);
          const freshSub = latestDb.submissions.find((s) => s.id === id);
          if (!freshSub) throw new Error('Работа не найдена.');
          const freshPart = taskNumber === 1 ? freshSub.task1! : freshSub.task2!;

          freshPart.revisions.push({
            version: freshPart.revisions.length + 1,
            essayText: revisedText,
            wordCount: countWords(revisedText),
            createdAt: new Date().toISOString(),
            evaluation: assessed.evaluation,
            secondaryEvaluation: assessed.secondaryEvaluation,
            comparisonReport: assessed.comparisonReport,
          });

          if (freshSub.task1 && freshSub.task2) {
            const t1Latest = freshSub.task1.revisions[freshSub.task1.revisions.length - 1];
            const t2Latest = freshSub.task2.revisions[freshSub.task2.revisions.length - 1];
            freshSub.overallWritingBand = calculateOverallWritingBand(
              t1Latest.evaluation.taskBand,
              t2Latest.evaluation.taskBand
            );
          }

          freshSub.updatedAt = new Date().toISOString();
          await syncNormalizedSubmission(user.id, freshSub);
          await syncWritingMistakesForSubmission(user.id, freshSub, latestDb.errorJournal);
          const recalc = await autoRecalculateStudyPlanInDb({
            user,
            appDb: latestDb,
            triggerSource: 'auto_submission',
          });
          return {
            submission: freshSub,
            errorJournal: latestDb.errorJournal,
            studyPlan: recalc.plan,
            userProfile: recalc.userProfile,
          };
        });

        res.json(saved);
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.post(
    '/submissions/:id/run-secondary-engine',
    requireVip,
    validateBody(runSecondaryEngineBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const { id } = req.params;
      const { taskNumber, targetEngine } = req.body as {
        taskNumber: TaskNumber;
        targetEngine?: 'internal' | 'external';
      };

      const userDb = await readUserDb(user);
      const submission = userDb.submissions.find((s) => s.id === id);
      if (!submission) {
        res.status(404).json({ error: 'Работа не найдена.' });
        return;
      }

      const part = taskNumber === 1 ? submission.task1 : submission.task2;
      if (!part) {
        res.status(404).json({ error: 'Часть задания не найдена.' });
        return;
      }

      const taskObj = userDb.tasks.find((t) => t.id === part.taskId);
      if (!taskObj) {
        res.status(404).json({ error: 'Задание не найдено.' });
        return;
      }

      const latestRev = part.revisions[part.revisions.length - 1];
      const currentEngine = latestRev.evaluation.engineUsed ?? 'external_ai';
      const engineToRun: 'internal' | 'external' =
        targetEngine || (currentEngine === 'internal' ? 'external' : 'internal');

      if (engineToRun === 'external') {
        if (!checkAiRateLimit(getRateLimitKey(req))) {
          res
            .status(429)
            .json({ error: 'Слишком много запросов к External AI. Попробуйте через минуту.' });
          return;
        }
        const secQuota = await enforceEssayQuotaAndLength({
          userId: user.id,
          tasks: [{ taskNumber, wordCount: countWords(latestRev.essayText) }],
          usesExternalAi: true,
        });
        if (!secQuota.ok) {
          sendQuotaError(res, secQuota);
          return;
        }
      }

      try {
        const secondaryEval =
          engineToRun === 'internal'
            ? evaluateEssayWithInternalExaminer(taskObj, latestRev.essayText, userDb.settings)
            : await evaluateEssayStreamWithAI(
                taskObj,
                latestRev.essayText,
                userDb.settings,
                undefined,
                user.id
              );

        const internalEval = currentEngine === 'internal' ? latestRev.evaluation : secondaryEval;
        const externalEval =
          currentEngine === 'external_ai' ? latestRev.evaluation : secondaryEval;
        const comparisonReport = buildExaminerComparison(
          internalEval,
          externalEval,
          userDb.settings.feedbackLanguage
        );

        const freshSub = await withUserLock(user.id, async () => {
          const latestDb = await readUserDb(user);
          const sub = latestDb.submissions.find((s) => s.id === id);
          if (!sub) return null;
          const freshPart = taskNumber === 1 ? sub.task1! : sub.task2!;
          const rev = freshPart.revisions[freshPart.revisions.length - 1];
          rev.secondaryEvaluation = secondaryEval;
          rev.comparisonReport = comparisonReport;
          sub.updatedAt = new Date().toISOString();
          await syncNormalizedSubmission(user.id, sub);
          return sub;
        });

        if (!freshSub) {
          res.status(404).json({ error: 'Работа не найдена при сохранении.' });
          return;
        }
        res.json({ submission: freshSub });
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.post(
    '/submissions/:id/generate-version',
    validateBody(generateVersionBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const { id } = req.params;
      const { taskNumber, mode, engine } = req.body as {
        taskNumber: TaskNumber;
        mode: EssayVersionGenerationMode;
        engine?: 'internal' | 'external';
      };

      const userDb = await readUserDb(user);
      const submission = userDb.submissions.find((s) => s.id === id);
      if (!submission) {
        res.status(404).json({ error: 'Работа не найдена.' });
        return;
      }
      const part = taskNumber === 1 ? submission.task1 : submission.task2;
      if (!part) {
        res.status(404).json({ error: 'Часть задания не найдена.' });
        return;
      }
      const taskObj = userDb.tasks.find((t) => t.id === part.taskId);
      if (!taskObj) {
        res.status(404).json({ error: 'Исходное задание не найдено.' });
        return;
      }

      const latestRev = part.revisions[part.revisions.length - 1];
      const useEngine =
        engine || (latestRev.evaluation.engineUsed === 'external_ai' ? 'external' : 'internal');

      const isVipVersionMode =
        mode === 'band7_plus' ||
        mode === 'band8_demo' ||
        mode === 'model_answer' ||
        useEngine === 'external';
      if (isVipVersionMode) {
        const entitlements = await getEntitlements(user.id);
        if (!entitlements.isVip) {
          res.status(403).json({
            code: 'VIP_REQUIRED',
            error:
              'Генерация версий Band 7.0+, Band 8.0+ Demo, Model Answer и External AI переписывание доступны с VIP-подпиской.',
          });
          return;
        }
      }

      if (useEngine === 'external') {
        if (!checkAiRateLimit(getRateLimitKey(req))) {
          res.status(429).json({ error: 'Слишком много запросов к External AI.' });
          return;
        }
        const verQuota = await enforceDailyAiRequestQuota(user.id);
        if (!verQuota.ok) {
          sendQuotaError(res, verQuota);
          return;
        }
      }

      try {
        const version =
          useEngine === 'internal'
            ? generateLocalEssayVersion(
                taskObj,
                latestRev.essayText,
                mode,
                userDb.settings.feedbackLanguage
              )
            : await generateEssayVersionWithAI({
                task: taskObj,
                essayText: latestRev.essayText,
                mode,
                settings: userDb.settings,
                userId: user.id,
              });

        const freshSub = await withUserLock(user.id, async () => {
          const latestDb = await readUserDb(user);
          const sub = latestDb.submissions.find((s) => s.id === id);
          if (!sub) return null;
          const freshPart = taskNumber === 1 ? sub.task1! : sub.task2!;
          const rev = freshPart.revisions[freshPart.revisions.length - 1];
          const existing = rev.evaluation.generatedVersions ?? [];
          rev.evaluation.generatedVersions = [
            version,
            ...existing.filter((v) => v.mode !== mode || v.engineUsed !== version.engineUsed),
          ].slice(0, 10);
          sub.updatedAt = new Date().toISOString();
          await syncNormalizedSubmission(user.id, sub);
          return sub;
        });

        res.json(freshSub ? { version, submission: freshSub } : { version });
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.post(
    '/submissions/:id/contextual-grammar',
    requireVip,
    validateBody(contextualGrammarBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const { id } = req.params;
      const { taskNumber, revisionVersion } = (req.body ?? {}) as {
        taskNumber?: TaskNumber;
        revisionVersion?: number;
      };

      if (!checkAiRateLimit(getRateLimitKey(req))) {
        res
          .status(429)
          .json({ error: 'Слишком много запросов к External AI. Попробуйте через минуту.' });
        return;
      }

      const grammarQuota = await enforceDailyAiRequestQuota(user.id);
      if (!grammarQuota.ok) {
        sendQuotaError(res, grammarQuota);
        return;
      }

      const userDb = await readUserDb(user);
      const submission = userDb.submissions.find((s) => s.id === id);
      if (!submission) {
        res.status(404).json({ error: 'Работа не найдена.' });
        return;
      }

      const resolvedTaskNum: TaskNumber =
        taskNumber === 1 && submission.task1
          ? 1
          : taskNumber === 2 && submission.task2
          ? 2
          : submission.task1
          ? 1
          : 2;

      const part = resolvedTaskNum === 1 ? submission.task1 : submission.task2;
      if (!part || part.revisions.length === 0) {
        res.status(404).json({ error: 'Часть задания не найдена.' });
        return;
      }

      const taskObj = userDb.tasks.find((t) => t.id === part.taskId);
      if (!taskObj) {
        res.status(404).json({ error: 'Исходное задание не найдено.' });
        return;
      }

      const targetRevIdx =
        typeof revisionVersion === 'number'
          ? part.revisions.findIndex((r) => r.version === revisionVersion)
          : part.revisions.length - 1;
      const revIndex = targetRevIdx >= 0 ? targetRevIdx : part.revisions.length - 1;
      const targetRev = part.revisions[revIndex];

      try {
        const enrichedEvaluation = await enrichSubmissionContextualGrammarWithAI({
          task: taskObj,
          essayText: targetRev.essayText,
          evaluation: targetRev.evaluation,
          settings: userDb.settings,
          userId: user.id,
        });

        const saved = await withUserLock(user.id, async () => {
          const latestDb = await readUserDb(user);
          const freshSub = latestDb.submissions.find((s) => s.id === id);
          if (!freshSub) return null;
          const freshPart = resolvedTaskNum === 1 ? freshSub.task1 : freshSub.task2;
          if (!freshPart || !freshPart.revisions[revIndex]) return null;
          const existingResolved = freshPart.revisions[revIndex].resolvedAnnotations;
          freshPart.revisions[revIndex] = {
            ...freshPart.revisions[revIndex],
            evaluation: enrichedEvaluation,
            resolvedAnnotations: existingResolved,
          };
          freshSub.updatedAt = new Date().toISOString();
          await syncNormalizedSubmission(user.id, freshSub);
          await syncWritingMistakesForSubmission(user.id, freshSub, latestDb.errorJournal);
          const refreshedDb = await readUserDb(user);
          return { submission: freshSub, errorJournal: refreshedDb.errorJournal };
        });

        if (!saved) {
          res.status(404).json({ error: 'Работа не найдена при сохранении.' });
          return;
        }
        res.json(saved);
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.patch('/submissions/:id/annotations/:annId', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const { id, annId } = req.params;
    const { taskNumber, status, customText } = req.body as {
      taskNumber: TaskNumber;
      status: 'accepted' | 'rejected' | 'edited';
      customText?: string;
    };

    const saved = await withUserLock(user.id, async () => {
      const userDb = await readUserDb(user);
      const submission = userDb.submissions.find((s) => s.id === id);
      if (!submission) return null;
      const part = taskNumber === 1 ? submission.task1 : submission.task2;
      if (!part) return null;
      const latestRev = part.revisions[part.revisions.length - 1];
      latestRev.resolvedAnnotations = {
        ...(latestRev.resolvedAnnotations ?? {}),
        [annId]: {
          status,
          customText: customText?.trim() || undefined,
          updatedAt: new Date().toISOString(),
        },
      };
      submission.updatedAt = new Date().toISOString();
      await syncNormalizedSubmission(user.id, submission);
      await syncWritingMistakesForSubmission(user.id, submission, userDb.errorJournal);
      const refreshedDb = await readUserDb(user);
      return { submission, errorJournal: refreshedDb.errorJournal };
    });
    if (!saved) {
      res.status(404).json({ error: 'Работа не найдена.' });
      return;
    }
    res.json(saved);
  });

  router.patch('/submissions/:id/bookmark', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const { id } = req.params;
    const body = (req.body ?? {}) as { bookmarked?: boolean; bookmarkNote?: string };

    const submission = await withUserLock(user.id, async () => {
      const userDb = await readUserDb(user);
      const sub = userDb.submissions.find((s) => s.id === id);
      if (!sub) return null;
      const nextBookmarked = typeof body.bookmarked === 'boolean' ? body.bookmarked : !sub.bookmarked;
      sub.bookmarked = nextBookmarked;
      sub.bookmarkedAt = nextBookmarked ? sub.bookmarkedAt ?? new Date().toISOString() : undefined;
      if (typeof body.bookmarkNote === 'string') {
        sub.bookmarkNote = body.bookmarkNote.trim().slice(0, 180) || undefined;
      } else if (!nextBookmarked) {
        sub.bookmarkNote = undefined;
      }
      await syncNormalizedSubmission(user.id, sub);
      return sub;
    });
    if (!submission) {
      res.status(404).json({ error: 'Работа не найдена.' });
      return;
    }
    res.json({ submission });
  });

  router.post(
    '/exercises/generate',
    validateBody(engineSelectBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const { engine } = (req.body ?? {}) as { engine?: 'internal' | 'external' };
      const userDb = await readUserDb(user);
      const activeErrors = userDb.errorJournal.filter((e) => !e.mastered);
      if (activeErrors.length === 0) {
        res.status(400).json({
          error:
            'Сначала отправьте хотя бы одну работу на проверку, чтобы сформировать персональные упражнения по вашим ошибкам.',
        });
        return;
      }

      const useEngine =
        engine || (userDb.settings.preferredEngine === 'external' ? 'external' : 'internal');

      if (useEngine === 'internal') {
        const newExercises = generateLocalPersonalizedExercises(
          userDb.errorJournal,
          userDb.settings.feedbackLanguage
        );
        const exercises = await withUserLock(user.id, async () => {
          const latest = await readUserDb(user);
          latest.exercises = [...newExercises, ...latest.exercises].slice(0, 30);
          await writeUserDb(user, latest);
          return latest.exercises;
        });
        res.json({ exercises, engine: 'internal' });
        return;
      }

      if (!checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({
          error: 'Слишком много запросов к ИИ. Попробуйте через минуту или выберите Internal Engine.',
        });
        return;
      }
      const exQuota = await enforceDailyAiRequestQuota(user.id);
      if (!exQuota.ok) {
        sendQuotaError(res, exQuota);
        return;
      }

      try {
        const newExercises = await generatePersonalizedExercisesWithAI(
          userDb.errorJournal,
          userDb.settings.feedbackLanguage,
          user.id
        );
        const exercises = await withUserLock(user.id, async () => {
          const latest = await readUserDb(user);
          latest.exercises = [
            ...newExercises.map((e) => ({ ...e, sourceEngine: 'external_ai' as const })),
            ...latest.exercises,
          ].slice(0, 30);
          await writeUserDb(user, latest);
          return latest.exercises;
        });
        res.json({ exercises, engine: 'external_ai' });
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.post(
    '/mastery-quiz/generate',
    validateBody(engineSelectBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const body = (req.body ?? {}) as { engine?: 'internal' | 'external' };
      const userDb = await readUserDb(user);

      if (userDb.errorJournal.length === 0) {
        res.status(400).json({
          error:
            'Сначала завершите хотя бы одну проверку эссе, чтобы сформировать Mastery Quiz по словам из вашего журнала ошибок.',
        });
        return;
      }

      const useEngine: 'internal' | 'external' =
        body.engine === 'external' ? 'external' : 'internal';

      if (useEngine === 'internal') {
        const questions = generateLocalMasteryQuiz({
          errorJournal: userDb.errorJournal,
          submissions: userDb.submissions,
          feedbackLanguage: userDb.settings.feedbackLanguage,
          count: 5,
        });
        if (questions.length === 0) {
          res.status(400).json({
            error:
              'В журнале ошибок пока недостаточно конкретных примеров слов и фраз для генерации квиза.',
          });
          return;
        }
        res.json({
          quiz: {
            id: `quiz-${Date.now()}`,
            questions,
            engine: 'internal',
            sourceWords: Array.from(new Set(questions.map((q) => q.targetWord))),
            createdAt: new Date().toISOString(),
          },
        });
        return;
      }

      if (!checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({
          error: 'Слишком много запросов к ИИ. Попробуйте через минуту или используйте Internal Engine.',
        });
        return;
      }
      const quizQuota = await enforceDailyAiRequestQuota(user.id);
      if (!quizQuota.ok) {
        sendQuotaError(res, quizQuota);
        return;
      }

      try {
        const aiQuiz = await generateMasteryQuizWithAI({
          errorJournal: userDb.errorJournal,
          submissions: userDb.submissions,
          feedbackLanguage: userDb.settings.feedbackLanguage,
          userId: user.id,
        });
        const questions = [...aiQuiz.questions];

        if (questions.length < 5) {
          const localPad = generateLocalMasteryQuiz({
            errorJournal: userDb.errorJournal,
            submissions: userDb.submissions,
            feedbackLanguage: userDb.settings.feedbackLanguage,
            count: 5,
          });
          for (const q of localPad) {
            if (questions.length >= 5) break;
            if (!questions.some((existing) => existing.prompt === q.prompt)) {
              questions.push(q);
            }
          }
        }

        if (questions.length === 0) {
          res
            .status(400)
            .json({ error: 'В журнале ошибок пока нет слов для формирования Mastery Quiz.' });
          return;
        }

        res.json({
          quiz: {
            id: `quiz-ai-${Date.now()}`,
            questions: questions.slice(0, 5),
            engine: 'external',
            sourceWords: Array.from(new Set(questions.slice(0, 5).map((q) => q.targetWord))),
            model_used: aiQuiz.model_used,
            prompt_version: aiQuiz.prompt_version,
            createdAt: new Date().toISOString(),
          },
        });
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.post(
    '/mastery-quiz/answer',
    validateBody(masteryQuizAnswerBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const { ruleKey, subRule, category, isCorrect } = (req.body ?? {}) as {
        ruleKey?: string;
        subRule?: string;
        category?: string;
        isCorrect?: boolean;
      };
      const errorJournal = await withUserLock(user.id, async () => {
        const userDb = await readUserDb(user);
        if (typeof isCorrect === 'boolean') {
          await updateMistakeMasteryInDb({
            userId: user.id,
            ruleKey,
            subRule,
            category,
            isCorrect,
          });
          await autoRecalculateStudyPlanInDb({
            user,
            appDb: userDb,
            triggerSource: 'auto_error_journal',
          });
        }
        return userDb.errorJournal;
      });
      res.json({ errorJournal });
    }
  );

  router.post(
    '/flashcards/generate',
    validateBody(flashcardsGenerateBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const body = (req.body ?? {}) as {
        engine?: 'internal' | 'external';
        focusSubRule?: string;
      };
      const userDb = await readUserDb(user);
      const hasWritingAnnotations = userDb.submissions.some((s) =>
        [s.task1, s.task2].some(
          (p) => (p?.revisions[p.revisions.length - 1]?.evaluation.annotations.length ?? 0) > 0
        )
      );
      const hasSpeakingAnnotations = userDb.speakingSessions.some((ses) =>
        ses.turns.some((t) => t.annotations.length > 0)
      );

      if (!hasWritingAnnotations && !hasSpeakingAnnotations && userDb.errorJournal.length === 0) {
        res.status(400).json({
          error:
            'Сначала завершите хотя бы одну проверку Writing или Speaking, чтобы сформировать карточки слов по вашим реальным ошибкам.',
        });
        return;
      }

      const useEngine: 'internal' | 'external' =
        body.engine === 'external'
          ? 'external'
          : body.engine === 'internal'
          ? 'internal'
          : userDb.settings.preferredEngine === 'external'
          ? 'external'
          : 'internal';

      const existingTerms = userDb.flashcards.map((c) => c.term);

      if (useEngine === 'internal') {
        const created = extractVocabularyFlashcardsFromJournal({
          errorJournal: userDb.errorJournal,
          submissions: userDb.submissions,
          speakingSessions: userDb.speakingSessions,
          existingTerms,
          feedbackLanguage: userDb.settings.feedbackLanguage,
          focusSubRule: body.focusSubRule,
          limit: 8,
        });

        if (created.length === 0 && userDb.flashcards.length === 0) {
          res.status(400).json({
            error: 'В журнале ошибок пока не найдено новой лексики или коллокаций для карточек.',
          });
          return;
        }

        const result = await withUserLock(user.id, async () => {
          const latest = await readUserDb(user);
          const seen = new Set(latest.flashcards.map((c) => c.term.toLowerCase()));
          const fresh = created.filter((c) => c.term && !seen.has(c.term.toLowerCase()));
          latest.flashcards = [...fresh, ...latest.flashcards].slice(0, 40);
          await writeUserDb(user, latest);
          return { flashcards: latest.flashcards, addedCount: fresh.length, engine: 'internal' };
        });
        res.json(result);
        return;
      }

      if (!checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({
          error: 'Слишком много запросов к ИИ. Попробуйте через минуту или выберите Internal Extractor.',
        });
        return;
      }
      const flashQuota = await enforceDailyAiRequestQuota(user.id);
      if (!flashQuota.ok) {
        sendQuotaError(res, flashQuota);
        return;
      }

      try {
        const created = await generateVocabularyFlashcardsWithAI({
          submissions: userDb.submissions,
          speakingSessions: userDb.speakingSessions,
          errorJournal: userDb.errorJournal,
          existingTerms,
          feedbackLanguage: userDb.settings.feedbackLanguage,
          focusSubRule: body.focusSubRule,
          userId: user.id,
        });
        if (created.length === 0 && userDb.flashcards.length === 0) {
          res.status(400).json({
            error: 'В последних работах не найдено ошибок для формирования словарных карточек.',
          });
          return;
        }
        const result = await withUserLock(user.id, async () => {
          const latest = await readUserDb(user);
          const seen = new Set(latest.flashcards.map((c) => c.term.toLowerCase()));
          const fresh = created.filter((c) => c.term && !seen.has(c.term.toLowerCase()));
          latest.flashcards = [...fresh, ...latest.flashcards].slice(0, 40);
          await writeUserDb(user, latest);
          return { flashcards: latest.flashcards, addedCount: fresh.length, engine: 'external' };
        });
        res.json(result);
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.post(
    '/flashcards/from-drafts',
    requireVip,
    validateBody(flashcardsFromDraftsBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const body = (req.body ?? {}) as {
        liveDraft?: {
          draftKey: string;
          title?: string;
          task1Text?: string;
          task2Text?: string;
        };
        maxCards?: number;
      };

      const userDb = await readUserDb(user);
      const existingTerms = userDb.flashcards.map((c) => c.term);
      const scan = scanDraftsForComplexVocabulary({
        drafts: userDb.drafts,
        liveDraft: body.liveDraft,
        existingTerms,
      });

      if (scan.sources.length === 0 || scan.totalWords < 8) {
        res.status(400).json({
          error:
            'В черновиках Writing Workspace пока слишком мало текста (нужно минимум 8 слов), чтобы извлечь сложную лексику.',
        });
        return;
      }

      if (!checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({
          error: 'Слишком много запросов к ИИ. Подождите минуту перед следующим обновлением словаря.',
        });
        return;
      }
      const draftVocabQuota = await enforceDailyAiRequestQuota(user.id);
      if (!draftVocabQuota.ok) {
        sendQuotaError(res, draftVocabQuota);
        return;
      }

      try {
        const created = await extractDraftVocabularyWithAI({
          drafts: scan.sources,
          candidateWords: scan.candidates,
          existingTerms,
          feedbackLanguage: userDb.settings.feedbackLanguage,
          maxCards: typeof body.maxCards === 'number' ? body.maxCards : 6,
          userId: user.id,
        });

        const saved = await withUserLock(user.id, async () => {
          const latest = await readUserDb(user);
          const seen = new Set(latest.flashcards.map((c) => c.term.toLowerCase()));
          const fresh = created.filter((c) => c.term && !seen.has(c.term.toLowerCase()));
          latest.flashcards = [...fresh, ...latest.flashcards].slice(0, 60);
          await writeUserDb(user, latest);
          return { flashcards: latest.flashcards, addedCards: fresh, addedCount: fresh.length };
        });

        res.json({
          ...saved,
          scannedDrafts: scan.sources.length,
          totalWords: scan.totalWords,
          candidateCount: scan.candidates.length,
        });
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.post(
    '/daily-tip/generate',
    validateBody(dailyTipGenerateBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      if (!checkAiRateLimit(getRateLimitKey(req))) {
        res.status(429).json({ error: 'Слишком много запросов к ИИ. Попробуйте через минуту.' });
        return;
      }

      const body = (req.body ?? {}) as { forceRefresh?: boolean; dateIso?: string };
      const dateIso =
        typeof body.dateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dateIso)
          ? body.dateIso
          : getUserLocalDateIso(user.timezone);

      const userDb = await readUserDb(user);
      if (userDb.errorJournal.length === 0) {
        res.status(400).json({
          error:
            'Пока нет записей в журнале ошибок. Завершите хотя бы одну проверку Writing или Speaking, чтобы ИИ сформировал персональный совет дня.',
        });
        return;
      }

      const errorCountSnapshot = userDb.errorJournal.reduce(
        (sum, entry) => sum + (entry.occurrences || 0),
        0
      );

      if (
        !body.forceRefresh &&
        userDb.dailyTip &&
        userDb.dailyTip.dateIso === dateIso &&
        userDb.dailyTip.language === userDb.settings.feedbackLanguage &&
        userDb.dailyTip.errorCountSnapshot === errorCountSnapshot
      ) {
        res.json({ dailyTip: userDb.dailyTip, cached: true });
        return;
      }

      const tipQuota = await enforceDailyAiRequestQuota(user.id);
      if (!tipQuota.ok) {
        sendQuotaError(res, tipQuota);
        return;
      }

      try {
        const tip = await generateDailyTipWithAI({
          errorJournal: userDb.errorJournal,
          feedbackLanguage: userDb.settings.feedbackLanguage,
          dateIso,
          userId: user.id,
        });
        await withUserLock(user.id, async () => {
          const latest = await readUserDb(user);
          latest.dailyTip = tip;
          await writeUserDb(user, latest);
        });
        res.json({ dailyTip: tip, cached: false });
      } catch (err) {
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  router.patch('/flashcards/:id', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const { id } = req.params;
    const { mastered } = req.body as { mastered?: boolean };
    const result = await withUserLock(user.id, async () => {
      const userDb = await readUserDb(user);
      const idx = userDb.flashcards.findIndex((c) => c.id === id);
      if (idx === -1) return null;
      const current = userDb.flashcards[idx];
      const updated = {
        ...current,
        mastered: typeof mastered === 'boolean' ? mastered : !current.mastered,
        reviewCount: (current.reviewCount || 0) + 1,
      };
      userDb.flashcards[idx] = updated;
      await writeUserDb(user, userDb);
      return { flashcard: updated, flashcards: userDb.flashcards };
    });
    if (!result) {
      res.status(404).json({ error: 'Карточка не найдена.' });
      return;
    }
    res.json(result);
  });

  router.delete('/flashcards/:id', async (req: AuthRequest, res) => {
    const user = req.dbUser!;
    const { id } = req.params;
    const flashcards = await withUserLock(user.id, async () => {
      const userDb = await readUserDb(user);
      const next = userDb.flashcards.filter((c) => c.id !== id);
      if (next.length === userDb.flashcards.length) return null;
      userDb.flashcards = next;
      await writeUserDb(user, userDb);
      return userDb.flashcards;
    });
    if (!flashcards) {
      res.status(404).json({ error: 'Карточка не найдена.' });
      return;
    }
    res.json({ flashcards });
  });

  router.post(
    '/exercises/:id/answer',
    validateBody(exerciseAnswerBodySchema),
    async (req: AuthRequest, res) => {
      const user = req.dbUser!;
      const { id } = req.params;
      const { selectedIndex } = req.body as { selectedIndex: number };
      const result = await withUserLock(user.id, async () => {
        const userDb = await readUserDb(user);
        const exIdx = userDb.exercises.findIndex((e) => e.id === id);
        if (exIdx === -1) return null;

        const exercise = userDb.exercises[exIdx];
        const isCorrect = selectedIndex === exercise.correctIndex;
        exercise.completed = true;
        exercise.answeredCorrectly = isCorrect;
        userDb.exercises[exIdx] = exercise;
        await writeUserDb(user, userDb);

        await updateMistakeMasteryInDb({
          userId: user.id,
          subRule: exercise.targetSubRule,
          category: exercise.category,
          isCorrect,
        });
        await autoRecalculateStudyPlanInDb({
          user,
          appDb: userDb,
          triggerSource: 'auto_error_journal',
        });
        return { exercise, isCorrect, errorJournal: userDb.errorJournal };
      });
      if (!result) {
        res.status(404).json({ error: 'Упражнение не найдено.' });
        return;
      }
      res.json(result);
    }
  );

  return router;
}
