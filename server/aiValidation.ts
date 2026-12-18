import { z } from 'zod';

/**
 * Distinct non-transient error thrown when an AI response violates JSON syntax
 * or Zod schema validation. Must not trigger long network backoff loops;
 * callers handle strictly 1 validation retry then fail explicitly.
 */
export class InvalidAiResponseError extends Error {
  public readonly code = 'INVALID_AI_RESPONSE';
  public readonly details?: string;

  constructor(message: string, details?: string) {
    super(message);
    this.name = 'InvalidAiResponseError';
    this.details = details;
  }
}

export function cleanModelJsonText(raw: string): string {
  let text = String(raw ?? '').trim();
  if (text.startsWith('```')) {
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  }
  return text;
}

const bandNumberSchema = z.number().finite().min(0).max(9);

const cappedEvidenceQuotesSchema = z.preprocess(
  (val) =>
    Array.isArray(val)
      ? val
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter(Boolean)
          .slice(0, 3)
      : val,
  z.array(z.string().trim().min(1)).min(1).max(3)
);

const normalizedContinuityScoreSchema = z.preprocess(
  (val) => {
    if (typeof val === 'number' && Number.isFinite(val) && val > 1 && val <= 100) {
      return Number((val / 100).toFixed(2));
    }
    return val;
  },
  z.number().finite().min(0).max(1)
);

const normalizedAnnotationSeveritySchema = z.preprocess(
  (val) => {
    if (typeof val !== 'string') return val;
    const lower = val.trim().toLowerCase();
    if (lower === 'error' || lower === 'major' || lower === 'critical' || lower === 'high') {
      return 'error';
    }
    if (lower === 'suggestion' || lower === 'warning' || lower === 'minor' || lower === 'info' || lower === 'tip' || lower === 'style') {
      return 'suggestion';
    }
    return lower;
  },
  z.enum(['error', 'suggestion'])
);

const normalizedConfidenceSchema = z.preprocess(
  (val) => {
    if (typeof val !== 'string') return val;
    const lower = val.trim().toLowerCase();
    if (lower === 'high' || lower === 'medium' || lower === 'low') return lower;
    return 'medium';
  },
  z.enum(['high', 'medium', 'low'])
);

export const writingCriterionZodSchema = z.object({
  name: z.string().trim().min(2),
  band: bandNumberSchema,
  evidenceQuotes: cappedEvidenceQuotesSchema,
  matchedDescriptorPhrases: z.array(z.string().trim().min(1)).default([]),
  whyNotHigherBand: z.string().trim().min(5),
  explanation: z.string().trim().min(10),
  strengths: z.array(z.string().trim().min(1)).default([]),
  weaknesses: z.array(z.string().trim().min(1)).min(1),
  nextBandSteps: z.array(z.string().trim().min(1)).min(1),
});

export const writingAnnotationPracticeZodSchema = z.object({
  question: z.string().trim().min(1),
  options: z.array(z.string().trim().min(1)).min(2).max(6),
  correctIndex: z.number().int().min(0).max(5),
  explanation: z.string().trim().min(1),
});

export const writingAnnotationZodSchema = z.object({
  originalPhrase: z.string().trim().min(1),
  correction: z.string().trim().min(1),
  category: z.string().trim().min(1),
  subRule: z.string().trim().min(1),
  severity: normalizedAnnotationSeveritySchema,
  confidence: normalizedConfidenceSchema,
  explanation: z.string().trim().min(1),
  whyIncorrect: z.string().trim().optional(),
  grammarContext: z.string().trim().optional(),
  ieltsRuleReference: z.string().trim().optional(),
  correctedInSentence: z.string().trim().optional(),
  ieltsImpact: z.string().trim().min(1),
  improvementTip: z.string().trim().min(1),
  alternatives: z.array(z.string().trim().min(1)).optional(),
  learningTopic: z.string().trim().optional(),
  practice: writingAnnotationPracticeZodSchema.optional(),
});

export const writingEvaluationZodSchema = z.object({
  contentChecklist: z
    .array(
      z.object({
        label: z.string().trim().min(1),
        met: z.boolean(),
        note: z.string().trim().min(1),
      })
    )
    .min(1),
  fillerAudit: z.object({
    detectedFillerPhrases: z.array(z.string()),
    fillerSeverity: z.string().trim().min(1),
    substantiveWordEstimate: z.number().finite().min(0),
    penaltyRationale: z.string().trim().min(1),
  }),
  annotations: z.array(writingAnnotationZodSchema),
  flowAndCohesion: z.object({
    overallFlowScore: z.number().finite().min(0).max(100),
    cohesionBandCeilingImpact: z.string().trim().min(1),
    thematicFragmentationDetected: z.boolean(),
    fragmentationSeverity: z.string().trim().min(1),
    paragraphTransitions: z.array(
      z.object({
        fromParagraph: z.number().int().min(0),
        toParagraph: z.number().int().min(0),
        fromRole: z.string().trim().min(1),
        toRole: z.string().trim().min(1),
        linkType: z.string().trim().min(1),
        continuityScore: normalizedContinuityScoreSchema,
        discourseMarkersUsed: z.array(z.string()),
        bridgingConcepts: z.array(z.string()),
        critique: z.string().trim().min(1),
      })
    ),
    strengths: z.array(z.string()),
    weaknesses: z.array(z.string()),
    actionableFixes: z.array(z.string()),
    summary: z.string().trim().min(1),
  }),
  criteria: z.array(writingCriterionZodSchema).length(4),
  taskBand: bandNumberSchema,
  bandLow: bandNumberSchema.optional(),
  bandHigh: bandNumberSchema.optional(),
  summary: z.string().trim().min(5),
  topPriorities: z.array(z.string().trim().min(1)).min(1),
  detailedFeedback: z
    .object({
      criticalMistakes: z.array(z.string()).default([]),
      minorMistakes: z.array(z.string()).default([]),
      structuralProblems: z.array(z.string()).default([]),
      vocabularyProblems: z.array(z.string()).default([]),
      grammaticalProblems: z.array(z.string()).default([]),
      argumentationProblems: z.array(z.string()).default([]),
    })
    .optional(),
  chartDataUncertain: z.boolean().optional(),
  chartUncertaintyNote: z.string().optional(),
});

export const writingRevisionZodSchema = writingEvaluationZodSchema.extend({
  revisionDiff: z.object({
    fixedErrors: z.array(z.string()),
    remainingErrors: z.array(z.string()),
    newErrors: z.array(z.string()),
    bandDelta: z.number().finite().min(-9).max(9),
    summary: z.string().trim().min(1),
  }),
});

export const speakingTurnZodSchema = z.object({
  transcript: z.string(),
  uncertainWords: z.array(z.string()).default([]),
  clarityOk: z.boolean(),
  repeatPrompt: z.string().default(''),
  fluencySignals: z.object({
    estimatedWpm: z.number().finite().min(0).max(400),
    longPausesCount: z.number().int().min(0).max(200),
    fillerWordsCount: z.number().int().min(0).max(200),
    selfCorrectionsCount: z.number().int().min(0).max(200),
    repetitionsCount: z.number().int().min(0).max(200),
    confidenceScore: z.number().finite().min(0).max(100),
    confidenceNote: z.string().trim().min(1),
  }),
  annotations: z.array(
    z.object({
      startSec: z.number().finite().min(0),
      endSec: z.number().finite().min(0),
      wordOrPhrase: z.string().trim().min(1),
      minimalCorrection: z.string().trim().min(1),
      category: z.enum(['Fluency', 'Lexical Resource', 'Grammar', 'Pronunciation']),
      subRule: z.string().trim().min(1),
      severity: z.enum(['error', 'suggestion', 'uncertain_transcription']),
      confidence: z.enum(['high', 'medium', 'low']),
      explanation: z.string().trim().min(1),
      ieltsImpact: z.string().trim().min(1),
      tip: z.string().trim().min(1),
      pronunciationTarget: z.string().optional(),
      repeatDrillPhrase: z.string().optional(),
    })
  ),
  examinerFollowUp: z.string().trim().min(1),
  coachTip: z.string().optional(),
});

export const speakingCriterionZodSchema = z.object({
  name: z.string().trim().min(2),
  band: bandNumberSchema,
  evidenceQuotes: cappedEvidenceQuotesSchema,
  whyNotHigherBand: z.string().trim().min(5),
  explanation: z.string().trim().min(10),
  strengths: z.array(z.string().trim().min(1)).default([]),
  weaknesses: z.array(z.string().trim().min(1)).min(1),
  nextBandSteps: z.array(z.string().trim().min(1)).min(1),
});

export const speakingImprovedTurnZodSchema = z.object({
  part: z.number().int().min(1).max(3).optional(),
  questionText: z.string().trim().min(1),
  improvedTranscript: z.string().trim().min(5),
});

export const speakingImprovedZodSchema = z.object({
  improvedAnswer: z.string().trim().min(10),
  improvedAnswerNotes: z.string().trim().min(5),
  improvedTurns: z.array(speakingImprovedTurnZodSchema).optional().default([]),
});

export const speakingEvaluationZodSchema = z.object({
  speakingBand: bandNumberSchema,
  bandLow: bandNumberSchema.optional(),
  bandHigh: bandNumberSchema.optional(),
  summary: z.string().trim().min(5),
  strengths: z.array(z.string().trim().min(1)).default([]),
  topPriorities: z.array(z.string().trim().min(1)).min(1),
  nextRecommendedExercise: z.string().trim().min(3),
  coachObservation: z.string().optional(),
  uncertaintyNote: z.string().optional(),
  improvedAnswer: z.string().trim().optional(),
  improvedAnswerNotes: z.string().trim().optional(),
  improvedTurns: z.array(speakingImprovedTurnZodSchema).optional(),
  criteria: z.array(speakingCriterionZodSchema).length(4),
});

export const diagnosticPlanZodSchema = z.object({
  feasibilityHeadline: z.string().trim().min(3),
  feasibilityExplanation: z.string().trim().min(10),
  bottlenecksSummary: z.string().trim().min(5),
  coachAdvice: z.string().trim().min(5),
  topPriorities: z
    .array(
      z.object({
        skill: z.string().trim().min(1),
        title: z.string().trim().min(1),
        reason: z.string().trim().min(1),
        roiImpact: z.string().trim().min(1),
        recommendedAction: z.string().trim().min(1),
        targetRoute: z.string().optional(),
      })
    )
    .min(2),
  personalizedPhases: z
    .array(
      z.object({
        phaseNumber: z.number().int().min(1),
        title: z.string().trim().min(1),
        dateRangeLabel: z.string().optional(),
        durationDays: z.number().int().min(1),
        primaryFocusSkills: z.array(z.string()).min(1),
        targetOutcome: z.string().trim().min(1),
        weeklyRoutineSummary: z.string().trim().min(1),
        keyDrills: z.array(
          z.object({
            skill: z.string().trim().min(1),
            title: z.string().trim().min(1),
            platformRoute: z.string().optional(),
            frequencyPerWeek: z.number().int().min(1),
          })
        ),
      })
    )
    .min(2),
});

export const toeflSentenceZodSchema = z.object({
  isValid: z.boolean(),
  score: z.number().finite().min(0).max(100),
  usesTargetWord: z.boolean(),
  meaningScore: z.number().finite().min(0).max(100),
  grammarScore: z.number().finite().min(0).max(100),
  collocationScore: z.number().finite().min(0).max(100),
  naturalnessScore: z.number().finite().min(0).max(100),
  explanation: z.string().trim().min(1),
  correctedVersion: z.string().trim().min(1),
  alternativeNaturalSentence: z.string().trim().min(1),
  learningRecommendation: z.string().trim().min(1),
  errors: z.array(
    z.object({
      phrase: z.string().trim().min(1),
      correction: z.string().trim().min(1),
      explanation: z.string().trim().min(1),
    })
  ),
});

export function validateJsonWithZod<T>(
  rawText: string,
  schema: z.ZodType<T>,
  label: string
): T {
  const cleaned = cleanModelJsonText(rawText);
  if (!cleaned) {
    throw new InvalidAiResponseError(`Empty JSON response from AI (${label}).`);
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch (err) {
    throw new InvalidAiResponseError(
      `Malformed JSON from AI (${label}): ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const check = schema.safeParse(parsedJson);
  if (!check.success) {
    const issueSummary = check.error.issues
      .slice(0, 4)
      .map((iss) => `${iss.path.join('.') || 'root'}: ${iss.message}`)
      .join('; ');
    throw new InvalidAiResponseError(
      `Schema validation failed for AI response (${label}): ${issueSummary}`,
      issueSummary
    );
  }

  return check.data;
}

/**
 * Executes an AI call and validates JSON against the supplied Zod schema.
 * On invalid JSON / Zod schema failure, retries ONCE (`isRetry = true`),
 * then throws InvalidAiResponseError rather than returning fake fallback data.
 */
export async function executeWithZodValidationRetry<T, M>(params: {
  label: string;
  schema: z.ZodType<T>;
  runAttempt: (isRetry: boolean, validationHint?: string) => Promise<{ rawText: string; meta: M }>;
}): Promise<{ data: T; meta: M; attempts: number }> {
  let firstError: InvalidAiResponseError | null = null;

  for (let attempt = 1; attempt <= 2; attempt++) {
    const isRetry = attempt === 2;
    const hint = firstError
      ? `Previous output failed strict JSON/schema validation (${firstError.message}). Return ONLY valid JSON matching every required field accurately.`
      : undefined;

    const { rawText, meta } = await params.runAttempt(isRetry, hint);
    try {
      const data = validateJsonWithZod(rawText, params.schema, params.label);
      return { data, meta, attempts: attempt };
    } catch (err) {
      if (err instanceof InvalidAiResponseError) {
        firstError = err;
        console.warn(
          `[ai-zod] ${params.label} attempt ${attempt}/2 failed validation: ${err.message}`
        );
        if (attempt === 2) {
          throw err;
        }
        continue;
      }
      throw err;
    }
  }

  throw firstError ?? new InvalidAiResponseError(`Validation failed for ${params.label}.`);
}
