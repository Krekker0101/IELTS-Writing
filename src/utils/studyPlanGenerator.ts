import type {
  AdaptiveErrorTrendSummary,
  AdaptiveSkillFocusItem,
  AdaptiveTrainingPlanSummary,
  AnnotationCategory,
  DiagnosticSkillKey,
  ErrorJournalEntry,
  SkillBandsMap,
  SpeakingSessionRecord,
  Submission,
  UserProfile,
  UserStudyPlanState,
} from '../types/ielts.ts';

function roundHalfBand(val: number): number {
  const clamped = Math.max(4.0, Math.min(9.0, val));
  return Math.round(clamped * 2) / 2;
}

function getLatestRevision(part?: Submission['task1']) {
  if (!part || !Array.isArray(part.revisions) || part.revisions.length === 0) return null;
  return part.revisions[part.revisions.length - 1];
}

function getSubmissionWritingBand(sub: Submission): number | null {
  if (typeof sub.overallWritingBand === 'number' && Number.isFinite(sub.overallWritingBand)) {
    return sub.overallWritingBand;
  }
  const r2 = getLatestRevision(sub.task2);
  const r1 = getLatestRevision(sub.task1);
  if (r1 && r2) {
    return roundHalfBand((r1.evaluation.taskBand + r2.evaluation.taskBand * 2) / 3);
  }
  if (r2) return r2.evaluation.taskBand;
  if (r1) return r1.evaluation.taskBand;
  return null;
}

function weightedRecentBand(scoresNewestFirst: number[]): number | null {
  if (scoresNewestFirst.length === 0) return null;
  if (scoresNewestFirst.length === 1) return roundHalfBand(scoresNewestFirst[0]);
  if (scoresNewestFirst.length === 2) {
    return roundHalfBand(scoresNewestFirst[0] * 0.65 + scoresNewestFirst[1] * 0.35);
  }
  const restAvg =
    scoresNewestFirst.slice(2).reduce((acc, s) => acc + s, 0) /
    Math.max(1, scoresNewestFirst.length - 2);
  return roundHalfBand(
    scoresNewestFirst[0] * 0.5 + scoresNewestFirst[1] * 0.3 + restAvg * 0.2
  );
}

function computeTrendDelta(scoresNewestFirst: number[]): number | null {
  if (scoresNewestFirst.length < 2) return null;
  const latest = scoresNewestFirst[0];
  const prevWindow = scoresNewestFirst.slice(1, Math.min(4, scoresNewestFirst.length));
  const prevAvg = prevWindow.reduce((acc, v) => acc + v, 0) / prevWindow.length;
  return Number((latest - prevAvg).toFixed(2));
}

export interface WritingTelemetryAnalysis {
  submissionsCount: number;
  weightedBand: number | null;
  trendDelta: number | null;
  weakestCriteria: Array<{ name: string; averageBand: number }>;
  task1Average: number | null;
  task2Average: number | null;
  weakerTaskNumber: 1 | 2;
}

export function analyzeWritingPerformance(
  submissions: Submission[]
): WritingTelemetryAnalysis {
  const sorted = [...submissions].sort(
    (a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime()
  );

  const bands: number[] = [];
  const task1Bands: number[] = [];
  const task2Bands: number[] = [];
  const criterionMap = new Map<string, number[]>();

  for (const sub of sorted) {
    const overall = getSubmissionWritingBand(sub);
    if (overall !== null) bands.push(overall);

    const r1 = getLatestRevision(sub.task1);
    if (r1) {
      task1Bands.push(r1.evaluation.taskBand);
      for (const c of r1.evaluation.criteria ?? []) {
        const key = normalizeWritingCriterionName(c.name);
        criterionMap.set(key, [...(criterionMap.get(key) ?? []), c.band]);
      }
    }

    const r2 = getLatestRevision(sub.task2);
    if (r2) {
      task2Bands.push(r2.evaluation.taskBand);
      for (const c of r2.evaluation.criteria ?? []) {
        const key = normalizeWritingCriterionName(c.name);
        criterionMap.set(key, [...(criterionMap.get(key) ?? []), c.band]);
      }
    }
  }

  const weakestCriteria = Array.from(criterionMap.entries())
    .map(([name, vals]) => ({
      name,
      averageBand: Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2)),
    }))
    .sort((a, b) => a.averageBand - b.averageBand)
    .slice(0, 2);

  const avgArr = (arr: number[]) =>
    arr.length > 0 ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2)) : null;

  const task1Average = avgArr(task1Bands);
  const task2Average = avgArr(task2Bands);
  const weakerTaskNumber: 1 | 2 =
    task1Average !== null && task2Average !== null && task1Average + 0.25 < task2Average ? 1 : 2;

  return {
    submissionsCount: sorted.length,
    weightedBand: weightedRecentBand(bands),
    trendDelta: computeTrendDelta(bands),
    weakestCriteria,
    task1Average,
    task2Average,
    weakerTaskNumber,
  };
}

function normalizeWritingCriterionName(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('task')) return 'Task Achievement / Response';
  if (lower.includes('coherence') || lower.includes('cohesion')) return 'Coherence & Cohesion';
  if (lower.includes('lexical')) return 'Lexical Resource';
  if (lower.includes('gram')) return 'Grammatical Range & Accuracy';
  return raw;
}

export interface SpeakingTelemetryAnalysis {
  sessionsCount: number;
  weightedBand: number | null;
  trendDelta: number | null;
  weakestCriteria: Array<{ name: string; averageBand: number }>;
  highHesitationRate: boolean;
}

export function analyzeSpeakingPerformance(
  speakingSessions: SpeakingSessionRecord[]
): SpeakingTelemetryAnalysis {
  const sorted = [...speakingSessions].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const bands: number[] = [];
  const criterionMap = new Map<string, number[]>();
  let totalFillersAndPauses = 0;
  let totalTurns = 0;

  for (const ses of sorted) {
    if (typeof ses.evaluation?.speakingBand === 'number') {
      bands.push(ses.evaluation.speakingBand);
    }
    for (const c of ses.evaluation?.criteria ?? []) {
      criterionMap.set(c.name, [...(criterionMap.get(c.name) ?? []), c.band]);
    }
    for (const turn of ses.turns ?? []) {
      totalTurns++;
      totalFillersAndPauses +=
        (turn.fluencySignals?.fillerWordsCount ?? 0) +
        (turn.fluencySignals?.longPausesCount ?? 0);
    }
  }

  const weakestCriteria = Array.from(criterionMap.entries())
    .map(([name, vals]) => ({
      name,
      averageBand: Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2)),
    }))
    .sort((a, b) => a.averageBand - b.averageBand)
    .slice(0, 2);

  return {
    sessionsCount: sorted.length,
    weightedBand: weightedRecentBand(bands),
    trendDelta: computeTrendDelta(bands),
    weakestCriteria,
    highHesitationRate: totalTurns > 0 && totalFillersAndPauses / totalTurns >= 3.2,
  };
}

function routeForErrorCategory(cat: AnnotationCategory, format: 'academic' | 'general'): {
  route: string;
  drillPrefix: string;
} {
  switch (cat) {
    case 'Vocabulary':
    case 'Collocations':
      return { route: 'toefl-games', drillPrefix: 'Лексика и коллокации' };
    case 'Spelling':
    case 'Grammar':
    case 'Punctuation':
    case 'Sentence Structure':
      return { route: 'progress', drillPrefix: 'Тренажёр грамматики' };
    case 'Data Inaccuracy':
      return {
        route: 'practice1',
        drillPrefix: format === 'academic' ? 'Точность данных в Task 1' : 'Условия GT Task 1',
      };
    case 'Register and Style':
      return { route: 'practice1', drillPrefix: 'Стиль и регистр письма' };
    case 'Coherence':
    case 'Logic and Argumentation':
    case 'Task Achievement / Task Response':
    default:
      return { route: 'practice2', drillPrefix: 'Логика и структура Task 2' };
  }
}

export function analyzeErrorJournalTrends(
  errorJournal: ErrorJournalEntry[],
  format: 'academic' | 'general'
): {
  activeErrorsCount: number;
  topTrends: AdaptiveErrorTrendSummary[];
  writingErrorPressure: number;
  lexicalErrorPressure: number;
} {
  const active = errorJournal.filter((e) => !e.mastered && e.occurrences > 0);
  const nowMs = Date.now();

  const scored = active.map((entry) => {
    const lastMs = Date.parse(entry.lastSeenAt || '') || nowMs;
    const ageDays = Math.max(0, (nowMs - lastMs) / 86_400_000);
    const recencyMultiplier = ageDays <= 7 ? 1.3 : ageDays <= 21 ? 1.05 : 0.85;

    const recurred = entry.recurredCount ?? 0;
    const corrected = entry.wasCorrectedCount ?? 0;
    const trend: AdaptiveErrorTrendSummary['trend'] =
      recurred > corrected
        ? 'worsening'
        : entry.masteryStreak >= 2 || corrected > recurred
        ? 'improving'
        : 'persistent';

    const trendWeight = trend === 'worsening' ? 1.45 : trend === 'persistent' ? 1.15 : 0.75;
    const priorityScore =
      (entry.normalizedPer1000Words * 2.2 + entry.occurrences * 1.4) *
      recencyMultiplier *
      trendWeight;

    const mapped = routeForErrorCategory(entry.category, format);
    return {
      priorityScore,
      entry,
      summary: {
        subRule: entry.subRule,
        category: entry.category,
        occurrences: entry.occurrences,
        normalizedPer1000Words: Number((entry.normalizedPer1000Words || 0).toFixed(2)),
        trend,
        recommendedRoute: mapped.route,
        drillTitle: `${mapped.drillPrefix}: ${entry.subRule}`,
      } satisfies AdaptiveErrorTrendSummary,
    };
  });

  scored.sort((a, b) => b.priorityScore - a.priorityScore);

  const writingErrorPressure = scored
    .slice(0, 6)
    .reduce((acc, s) => acc + Math.min(0.45, s.summary.normalizedPer1000Words * 0.08), 0);

  const lexicalErrorPressure = scored
    .filter(
      (s) =>
        s.entry.category === 'Vocabulary' ||
        s.entry.category === 'Collocations' ||
        s.entry.category === 'Coherence'
    )
    .slice(0, 4)
    .reduce((acc, s) => acc + Math.min(0.3, s.summary.normalizedPer1000Words * 0.06), 0);

  return {
    activeErrorsCount: active.length,
    topTrends: scored.slice(0, 4).map((s) => s.summary),
    writingErrorPressure: Math.min(1.4, writingErrorPressure),
    lexicalErrorPressure: Math.min(0.8, lexicalErrorPressure),
  };
}

function allocateRoundedMinutes(
  totalMinutes: number,
  rawWeights: Record<DiagnosticSkillKey, number>
): Record<DiagnosticSkillKey, number> {
  const keys: DiagnosticSkillKey[] = ['listening', 'reading', 'writing', 'speaking'];
  const sum = keys.reduce((acc, k) => acc + Math.max(0.1, rawWeights[k]), 0);

  const allocated: Record<DiagnosticSkillKey, number> = {
    listening: Math.max(5, Math.round((totalMinutes * rawWeights.listening) / sum / 5) * 5),
    reading: Math.max(5, Math.round((totalMinutes * rawWeights.reading) / sum / 5) * 5),
    writing: Math.max(10, Math.round((totalMinutes * rawWeights.writing) / sum / 5) * 5),
    speaking: Math.max(5, Math.round((totalMinutes * rawWeights.speaking) / sum / 5) * 5),
  };

  let diff =
    totalMinutes -
    (allocated.listening + allocated.reading + allocated.writing + allocated.speaking);

  const rankedByWeight = [...keys].sort((a, b) => rawWeights[b] - rawWeights[a]);
  for (const key of rankedByWeight) {
    if (diff === 0) break;
    if (diff > 0) {
      allocated[key] += diff;
      diff = 0;
    } else {
      const reducible = Math.max(0, allocated[key] - 5);
      const take = Math.min(reducible, -diff);
      allocated[key] -= take;
      diff += take;
    }
  }

  return allocated;
}

const SKILL_LABELS_RU: Record<DiagnosticSkillKey, string> = {
  listening: 'Listening',
  reading: 'Reading',
  writing: 'Writing',
  speaking: 'Speaking',
};

export function generateAdaptiveStudyPlan(params: {
  currentPlan: UserStudyPlanState;
  userProfile: UserProfile;
  submissions: Submission[];
  speakingSessions: SpeakingSessionRecord[];
  errorJournal: ErrorJournalEntry[];
  triggerSource: AdaptiveTrainingPlanSummary['triggerSource'];
}): {
  nextPlan: UserStudyPlanState;
  summary: AdaptiveTrainingPlanSummary;
  profilePatch: Partial<UserProfile>;
} {
  const { currentPlan, userProfile, submissions, speakingSessions, errorJournal, triggerSource } =
    params;

  const format = currentPlan.format || userProfile.format || 'academic';
  const dailyBudget = Math.max(20, currentPlan.dailyGoalMinutes || userProfile.dailyGoalMinutes || 60);
  const targetBand = currentPlan.targetBand || userProfile.targetBand || 7.5;
  const targetMins: SkillBandsMap = currentPlan.targetSkillMinimums ??
    userProfile.targetSkillMinimums ?? {
      listening: targetBand,
      reading: targetBand,
      writing: targetBand,
      speaking: targetBand,
    };

  const writingStats = analyzeWritingPerformance(submissions);
  const speakingStats = analyzeSpeakingPerformance(speakingSessions);
  const errorStats = analyzeErrorJournalTrends(errorJournal, format);

  const baselineSkills: SkillBandsMap = currentPlan.skillBands ??
    userProfile.skillBands ?? {
      listening: currentPlan.currentBand || userProfile.currentBand || 6.0,
      reading: currentPlan.currentBand || userProfile.currentBand || 6.0,
      writing: currentPlan.currentBand || userProfile.currentBand || 6.0,
      speaking: currentPlan.currentBand || userProfile.currentBand || 6.0,
    };

  // Dynamically calibrate effective current bands from real submission & speaking data
  const effectiveSkills: SkillBandsMap = {
    listening: baselineSkills.listening,
    reading:
      errorStats.lexicalErrorPressure >= 0.45 && baselineSkills.reading > 5.5
        ? roundHalfBand(baselineSkills.reading - 0.5)
        : baselineSkills.reading,
    writing:
      writingStats.weightedBand !== null
        ? writingStats.submissionsCount >= 2
          ? writingStats.weightedBand
          : roundHalfBand(writingStats.weightedBand * 0.75 + baselineSkills.writing * 0.25)
        : baselineSkills.writing,
    speaking:
      speakingStats.weightedBand !== null
        ? speakingStats.sessionsCount >= 2
          ? speakingStats.weightedBand
          : roundHalfBand(speakingStats.weightedBand * 0.75 + baselineSkills.speaking * 0.25)
        : baselineSkills.speaking,
  };

  const effectiveOverall = roundHalfBand(
    (effectiveSkills.listening +
      effectiveSkills.reading +
      effectiveSkills.writing +
      effectiveSkills.speaking) /
      4
  );

  // Compute dynamic priority weights per skill based on target gap + error trends + score regression
  const effectiveTarget = (k: DiagnosticSkillKey) =>
    Math.max(targetBand, targetMins[k] ?? targetBand);

  const skillGaps: Record<DiagnosticSkillKey, number> = {
    listening: Math.max(0, Number((effectiveTarget('listening') - effectiveSkills.listening).toFixed(1))),
    reading: Math.max(0, Number((effectiveTarget('reading') - effectiveSkills.reading).toFixed(1))),
    writing: Math.max(0, Number((effectiveTarget('writing') - effectiveSkills.writing).toFixed(1))),
    speaking: Math.max(0, Number((effectiveTarget('speaking') - effectiveSkills.speaking).toFixed(1))),
  };

  const writingRegressionBoost =
    writingStats.trendDelta !== null && writingStats.trendDelta < 0
      ? Math.min(0.6, Math.abs(writingStats.trendDelta) * 0.7)
      : 0;
  const speakingRegressionBoost =
    speakingStats.trendDelta !== null && speakingStats.trendDelta < 0
      ? Math.min(0.55, Math.abs(speakingStats.trendDelta) * 0.6)
      : speakingStats.highHesitationRate
      ? 0.35
      : 0;

  const rawWeights: Record<DiagnosticSkillKey, number> = {
    listening: Math.max(0.35, skillGaps.listening * 1.0 + 0.35),
    reading: Math.max(
      0.4,
      skillGaps.reading * 1.05 + errorStats.lexicalErrorPressure * 0.45 + 0.35
    ),
    writing: Math.max(
      0.55,
      skillGaps.writing * 1.3 +
        errorStats.writingErrorPressure * 0.85 +
        writingRegressionBoost +
        0.45
    ),
    speaking: Math.max(
      0.45,
      skillGaps.speaking * 1.15 + speakingRegressionBoost + 0.4
    ),
  };

  const allocated = allocateRoundedMinutes(dailyBudget, rawWeights);

  const rankedSkills = (['writing', 'speaking', 'reading', 'listening'] as DiagnosticSkillKey[]).sort(
    (a, b) => rawWeights[b] - rawWeights[a]
  );
  const primaryFocusSkill = rankedSkills[0];
  const secondaryFocusSkill = rankedSkills[1];

  const topError = errorStats.topTrends[0];
  const weakWritingCriterion = writingStats.weakestCriteria[0];
  const weakSpeakingCriterion = speakingStats.weakestCriteria[0];

  const buildReason = (skill: DiagnosticSkillKey): string => {
    const gap = skillGaps[skill];
    const target = effectiveTarget(skill);
    if (skill === 'writing') {
      const parts: string[] = [];
      if (writingStats.weightedBand !== null) {
        parts.push(`Замер по эссе: ${writingStats.weightedBand.toFixed(1)} → цель ${target.toFixed(1)}`);
      } else {
        parts.push(`Стартовый уровень: ${effectiveSkills.writing.toFixed(1)} → цель ${target.toFixed(1)}`);
      }
      if (weakWritingCriterion) {
        parts.push(`слабый критерий: ${weakWritingCriterion.name} (${weakWritingCriterion.averageBand.toFixed(1)})`);
      }
      if (topError) {
        parts.push(`частая ошибка: ${topError.subRule}`);
      }
      return parts.join(' · ');
    }
    if (skill === 'speaking') {
      const parts: string[] = [];
      if (speakingStats.weightedBand !== null) {
        parts.push(`Замер по сессиям: ${speakingStats.weightedBand.toFixed(1)} → цель ${target.toFixed(1)}`);
      } else {
        parts.push(`Стартовый уровень: ${effectiveSkills.speaking.toFixed(1)} → цель ${target.toFixed(1)}`);
      }
      if (weakSpeakingCriterion) {
        parts.push(`зона роста: ${weakSpeakingCriterion.name} (${weakSpeakingCriterion.averageBand.toFixed(1)})`);
      } else if (speakingStats.highHesitationRate) {
        parts.push('обнаружены паузы и слова-паразиты');
      }
      return parts.join(' · ');
    }
    if (skill === 'reading') {
      return errorStats.lexicalErrorPressure >= 0.25
        ? `Разрыв +${gap.toFixed(1)} · усилена академическая лексика для перефразов`
        : `Разрыв +${gap.toFixed(1)} · скорость T/F/NG и точность понимания`;
    }
    return `Разрыв +${gap.toFixed(1)} · отработка дистракторов и Part 3–4`;
  };

  const dailySkillFocus: AdaptiveSkillFocusItem[] = (
    ['listening', 'reading', 'writing', 'speaking'] as DiagnosticSkillKey[]
  ).map((skill) => {
    const measuredBand =
      skill === 'writing'
        ? writingStats.weightedBand
        : skill === 'speaking'
        ? speakingStats.weightedBand
        : null;
    const allocatedMinutes = allocated[skill];
    return {
      skill,
      measuredBand,
      effectiveBand: effectiveSkills[skill],
      targetBand: effectiveTarget(skill),
      gapToTarget: skillGaps[skill],
      weightPercent: Math.round((allocatedMinutes / dailyBudget) * 100),
      allocatedMinutes,
      focusReason: buildReason(skill),
    };
  });

  // Generate today's priority adaptive drills tied directly to submissions & error journal
  const priorityTodayDrills: AdaptiveTrainingPlanSummary['priorityTodayDrills'] = [];

  if (topError) {
    priorityTodayDrills.push({
      skill: topError.category === 'Vocabulary' || topError.category === 'Collocations' ? 'reading' : 'writing',
      title: `Закрыть тренд ошибок: ${topError.subRule}`,
      details: `${topError.occurrences} повторов (${topError.normalizedPer1000Words} на 1000 слов). Выполните прицельные упражнения в журнале до стрика 3/3.`,
      minutes: Math.min(allocated.writing, 15),
      targetRoute: topError.recommendedRoute,
      badge: topError.trend === 'worsening' ? 'Усиливается' : 'Повторяется',
    });
  }

  priorityTodayDrills.push({
    skill: 'writing',
    title: weakWritingCriterion
      ? `Writing Task ${writingStats.weakerTaskNumber} · Фокус на ${weakWritingCriterion.name}`
      : format === 'academic'
      ? `Writing Task ${writingStats.weakerTaskNumber} · Практика под Band ${effectiveTarget('writing').toFixed(1)}`
      : `GT Writing Task ${writingStats.weakerTaskNumber} · Тон и аргументация`,
    details: weakWritingCriterion
      ? `Средний балл критерия сейчас ${weakWritingCriterion.averageBand.toFixed(1)} при цели ${effectiveTarget('writing').toFixed(1)}. Напишите ${writingStats.weakerTaskNumber === 1 ? 'задание 1 (150+ слов)' : 'эссе (250+ слов)'} и проверьте прогресс.`
      : 'Выполните письменную практику и сравните результат с требованиями вашего целевого Band.',
    minutes: allocated.writing,
    targetRoute: writingStats.weakerTaskNumber === 1 ? 'practice1' : 'practice2',
    badge: `Writing ${effectiveSkills.writing.toFixed(1)} → ${effectiveTarget('writing').toFixed(1)}`,
  });

  priorityTodayDrills.push({
    skill: 'speaking',
    title: weakSpeakingCriterion
      ? `Speaking · Прокачка ${weakSpeakingCriterion.name}`
      : speakingStats.highHesitationRate
      ? 'AI Coach · Речь без пауз и слов-паразитов'
      : 'Speaking Lab · Целевая практика Part 2–3',
    details: weakSpeakingCriterion
      ? `Критерий ${weakSpeakingCriterion.name} на уровне ${weakSpeakingCriterion.averageBand.toFixed(1)}. Потренируйте ответы в Speaking Lab / AI Coach.`
      : 'Короткая сессия с живой обратной связью для закрепления беглости на уровне цели.',
    minutes: allocated.speaking,
    targetRoute: speakingStats.highHesitationRate ? 'coach' : 'speaking',
    badge: `Speaking ${effectiveSkills.speaking.toFixed(1)} → ${effectiveTarget('speaking').toFixed(1)}`,
  });

  const headline = `Фокус дня: ${SKILL_LABELS_RU[primaryFocusSkill]} (${allocated[primaryFocusSkill]} мин) и ${SKILL_LABELS_RU[secondaryFocusSkill]} (${allocated[secondaryFocusSkill]} мин) к цели Band ${targetBand.toFixed(1)}`;

  const rationaleParts: string[] = [];
  if (writingStats.weightedBand !== null) {
    const trendTxt =
      writingStats.trendDelta !== null && writingStats.trendDelta !== 0
        ? ` (${writingStats.trendDelta > 0 ? '+' : ''}${writingStats.trendDelta.toFixed(1)} к прошлым)`
        : '';
    rationaleParts.push(
      `Writing по ${writingStats.submissionsCount} работам: ${writingStats.weightedBand.toFixed(1)}${trendTxt}.`
    );
  }
  if (speakingStats.weightedBand !== null) {
    rationaleParts.push(
      `Speaking по ${speakingStats.sessionsCount} сессиям: ${speakingStats.weightedBand.toFixed(1)}.`
    );
  }
  if (topError) {
    rationaleParts.push(
      `Главный повторяющийся паттерн ошибок: «${topError.subRule}» (${topError.normalizedPer1000Words}/1000 слов).`
    );
  }
  if (rationaleParts.length === 0) {
    rationaleParts.push(
      `План сбалансирован по стартовому разрыву до цели Band ${targetBand.toFixed(1)}. По мере сдачи работ он пересчитается автоматически.`
    );
  }

  const summary: AdaptiveTrainingPlanSummary = {
    generatedAt: new Date().toISOString(),
    triggerSource,
    submissionsAnalyzed: writingStats.submissionsCount,
    speakingSessionsAnalyzed: speakingStats.sessionsCount,
    activeErrorsCount: errorStats.activeErrorsCount,
    writingTrendDelta: writingStats.trendDelta,
    speakingTrendDelta: speakingStats.trendDelta,
    calibratedOverallBand: effectiveOverall,
    targetOverallBand: targetBand,
    primaryFocusSkill,
    secondaryFocusSkill,
    headline,
    rationale: rationaleParts.join(' '),
    weakestWritingCriteria: writingStats.weakestCriteria,
    weakestSpeakingCriteria: speakingStats.weakestCriteria,
    topErrorTrends: errorStats.topTrends,
    dailySkillFocus,
    priorityTodayDrills,
  };

  const nextAiAnalysis = currentPlan.aiAnalysis
    ? {
        ...currentPlan.aiAnalysis,
        calibratedCurrentBand: effectiveOverall,
        calibratedSkillBands: effectiveSkills,
        dailyMinuteSplit: {
          listening: allocated.listening,
          reading: allocated.reading,
          writing: allocated.writing,
          speaking: allocated.speaking,
        },
      }
    : null;

  const nextPlan: UserStudyPlanState = {
    ...currentPlan,
    currentBand: effectiveOverall,
    skillBands: effectiveSkills,
    aiAnalysis: nextAiAnalysis,
    adaptiveFocus: summary,
    updatedAt: new Date().toISOString(),
  };

  const profilePatch: Partial<UserProfile> = {
    currentBand: effectiveOverall,
    skillBands: effectiveSkills,
  };

  return { nextPlan, summary, profilePatch };
}
