import type {
  ErrorJournalEntry,
  IeltsFormat,
  MockTest,
  SpeakingSessionRecord,
  SpeakingTopic,
  Submission,
  UserProfile,
  UserStudyPlanState,
  WritingTask,
} from '../types/ielts.ts';
import type { AppRoute } from '../components/SidebarNav.tsx';
import { computeLocalStreakAndXp } from './localStudyPlan.ts';
import i18n, { getUiLanguage } from '../i18n/index.ts';

export type RoadmapModuleStatus = 'mastered' | 'in_progress' | 'unlocked' | 'locked';

export interface RoadmapTopicModule {
  id: string;
  stageNumber: number;
  code: string;
  title: string;
  subtitle: string;
  skill: 'listening' | 'reading' | 'writing' | 'speaking' | 'strategy';
  targetRoute: AppRoute;
  ctaLabel: string;
  status: RoadmapModuleStatus;
  masteryPercent: number;
  bestBand: number | null;
  targetBand: number;
  attemptsCount: number;
  studyPlanTasksRequired: number;
  checklistTips: string[];
  linkedTaskIds: string[];
  linkedMockIds: string[];
  linkedSpeakingTopicIds: string[];
}

export interface RoadmapStage {
  stageNumber: number;
  title: string;
  description: string;
  requiredPlanTasks: number;
  requiredFullDays: number;
  requiredMinBand: number | null;
  isUnlocked: boolean;
  isCompleted: boolean;
  progressPercent: number;
  unlockRequirementSummary: string;
  remainingLabel: string;
  modules: RoadmapTopicModule[];
}

export interface LearningRoadmapSummary {
  format: IeltsFormat;
  completedPlanTasks: number;
  completedFullDays: number;
  planXpEarned: number;
  currentBand: number;
  targetBand: number;
  masteredModulesCount: number;
  unlockedModulesCount: number;
  totalModulesCount: number;
  overallRoadmapPercent: number;
  nextLockedStage: {
    stageNumber: number;
    title: string;
    tasksRemaining: number;
    fullDaysRemaining: number;
    requirementText: string;
  } | null;
  stages: RoadmapStage[];
}

function getLatestSubmissionBand(sub: Submission): number | null {
  if (typeof sub.overallWritingBand === 'number') return sub.overallWritingBand;
  const r2 = sub.task2?.revisions[sub.task2.revisions.length - 1];
  const r1 = sub.task1?.revisions[sub.task1.revisions.length - 1];
  return r2?.evaluation.taskBand ?? r1?.evaluation.taskBand ?? null;
}

export function buildLearningRoadmap(params: {
  userProfile: UserProfile;
  studyPlan?: UserStudyPlanState | null;
  submissions: Submission[];
  speakingSessions: SpeakingSessionRecord[];
  errorJournal: ErrorJournalEntry[];
  tasks: WritingTask[];
  mockTests: MockTest[];
  speakingTopics: SpeakingTopic[];
}): LearningRoadmapSummary {
  const {
    userProfile,
    studyPlan,
    submissions,
    speakingSessions,
    errorJournal,
    tasks,
    mockTests,
    speakingTopics,
  } = params;

  const lng = (userProfile as { uiLanguage?: string }).uiLanguage || getUiLanguage();
  const tr = (key: string, opts?: Record<string, unknown>): string =>
    String(i18n.t(key, { lng, ...opts }));
  const trTips = (key: string): string[] => {
    const val = i18n.t(key, { lng, returnObjects: true });
    return Array.isArray(val) ? val.map(String) : [String(val)];
  };

  const format: IeltsFormat = studyPlan?.format ?? userProfile.format ?? 'academic';
  const currentBand = studyPlan?.currentBand ?? userProfile.currentBand ?? 6.0;
  const targetBand = studyPlan?.targetBand ?? userProfile.targetBand ?? 7.5;

  const planStats = computeLocalStreakAndXp({
    completedTasks: studyPlan?.completedTasks ?? {},
  });
  const completedPlanTasks = planStats.completedSkillCount;
  const completedFullDays = planStats.completedFullDays;

  const masteredErrorsCount = errorJournal.filter((e) => e.mastered).length;
  const activeErrorsCount = errorJournal.filter((e) => !e.mastered).length;

  const taskAttempts = new Map<string, { count: number; bestBand: number | null }>();
  const taskTypeAttempts = new Map<string, { count: number; bestBand: number | null }>();

  const registerTaskAttempt = (taskId: string | undefined, taskType: string | undefined, band: number | null) => {
    if (taskId) {
      const prev = taskAttempts.get(taskId) ?? { count: 0, bestBand: null };
      taskAttempts.set(taskId, {
        count: prev.count + 1,
        bestBand: band !== null ? Math.max(prev.bestBand ?? 0, band) : prev.bestBand,
      });
    }
    if (taskType) {
      const prevType = taskTypeAttempts.get(taskType) ?? { count: 0, bestBand: null };
      taskTypeAttempts.set(taskType, {
        count: prevType.count + 1,
        bestBand: band !== null ? Math.max(prevType.bestBand ?? 0, band) : prevType.bestBand,
      });
    }
  };

  let maxRevisionsInAnySubmission = 1;
  let bestMeasuredWritingBand: number | null = null;

  for (const sub of submissions) {
    const overall = getLatestSubmissionBand(sub);
    if (overall !== null) {
      bestMeasuredWritingBand = Math.max(bestMeasuredWritingBand ?? 0, overall);
    }
    if (sub.task1) {
      const rev = sub.task1.revisions[sub.task1.revisions.length - 1];
      const matchedTask = tasks.find((t) => t.id === sub.task1?.taskId);
      registerTaskAttempt(sub.task1.taskId, matchedTask?.taskType, rev?.evaluation.taskBand ?? null);
      maxRevisionsInAnySubmission = Math.max(maxRevisionsInAnySubmission, sub.task1.revisions.length);
    }
    if (sub.task2) {
      const rev = sub.task2.revisions[sub.task2.revisions.length - 1];
      const matchedTask = tasks.find((t) => t.id === sub.task2?.taskId);
      registerTaskAttempt(sub.task2.taskId, matchedTask?.taskType, rev?.evaluation.taskBand ?? null);
      maxRevisionsInAnySubmission = Math.max(maxRevisionsInAnySubmission, sub.task2.revisions.length);
    }
  }

  let bestSpeakingBand: number | null = null;
  const speakingByPart = new Map<number, { count: number; bestBand: number | null }>();
  let speakingMocksCount = 0;

  for (const ses of speakingSessions) {
    const b = ses.evaluation?.speakingBand ?? null;
    if (b !== null) {
      bestSpeakingBand = Math.max(bestSpeakingBand ?? 0, b);
    }
    if (ses.isFullMock) {
      speakingMocksCount++;
    }
    const partNum = ses.part ?? 1;
    const prev = speakingByPart.get(partNum) ?? { count: 0, bestBand: null };
    speakingByPart.set(partNum, {
      count: prev.count + 1,
      bestBand: b !== null ? Math.max(prev.bestBand ?? 0, b) : prev.bestBand,
    });
  }

  const writingMocksCompleted = submissions.filter((s) => s.mode === 'mock').length;
  const bestMeasuredOverall = Math.max(
    currentBand,
    bestMeasuredWritingBand ?? 0,
    bestSpeakingBand ?? 0
  );

  const findTasksByTypes = (taskNum: 1 | 2, types: string[]): string[] =>
    tasks
      .filter(
        (t) =>
          t.format === format &&
          t.taskNumber === taskNum &&
          types.some((tp) => t.taskType.toLowerCase().includes(tp.toLowerCase()))
      )
      .map((t) => t.id);

  const aggregateByTypes = (types: string[]) => {
    let count = 0;
    let bestBand: number | null = null;
    for (const [tp, stats] of taskTypeAttempts.entries()) {
      if (types.some((wanted) => tp.toLowerCase().includes(wanted.toLowerCase()))) {
        count += stats.count;
        if (stats.bestBand !== null) {
          bestBand = Math.max(bestBand ?? 0, stats.bestBand);
        }
      }
    }
    return { count, bestBand };
  };

  const evaluateModuleStatus = (
    stageUnlocked: boolean,
    attempts: number,
    bestBand: number | null,
    planTasksDone: number,
    planTasksThreshold: number,
    customMasteredCondition?: boolean
  ): { status: RoadmapModuleStatus; masteryPercent: number } => {
    if (!stageUnlocked) {
      return { status: 'locked', masteryPercent: 0 };
    }
    const reachedGoalBand = bestBand !== null && bestBand >= Math.max(6.0, targetBand - 0.5);
    if (customMasteredCondition || (attempts >= 1 && reachedGoalBand)) {
      return { status: 'mastered', masteryPercent: 100 };
    }
    if (attempts >= 1 || planTasksDone > planTasksThreshold) {
      const bandBoost = bestBand !== null ? Math.min(45, Math.round((bestBand / targetBand) * 45)) : 25;
      const attemptBoost = Math.min(35, attempts * 20);
      return {
        status: 'in_progress',
        masteryPercent: Math.min(90, Math.max(30, bandBoost + attemptBoost)),
      };
    }
    return { status: 'unlocked', masteryPercent: 15 };
  };

  const part1Topics = speakingTopics.filter((t) => t.part === 1).map((t) => t.id);
  const part2Topics = speakingTopics.filter((t) => t.part === 2).map((t) => t.id);
  const part3Topics = speakingTopics.filter((t) => t.part === 3).map((t) => t.id);
  const formatMocks = mockTests.filter((m) => m.format === format).map((m) => m.id);

  const stageSpecs: Array<{
    stageNumber: number;
    title: string;
    description: string;
    requiredPlanTasks: number;
    requiredFullDays: number;
    requiredMinBand: number | null;
    isUnlocked: boolean;
    unlockRequirementSummary: string;
    modules: Omit<RoadmapTopicModule, 'stageNumber'>[];
  }> = [];

  // Stage 1
  const s1Unlocked = true;
  const s1t1Types = format === 'academic' ? ['Line Graph', 'Bar Chart'] : ['Complaints', 'Requests'];
  const s1t1Stats = aggregateByTypes(s1t1Types);
  const s1Spk1 = speakingByPart.get(1) ?? { count: 0, bestBand: null };
  const mod12Key = format === 'academic' ? 'mod-1-2-t1-core-ac' : 'mod-1-2-t1-core-gt';

  stageSpecs.push({
    stageNumber: 1,
    title: tr('roadmap.stages.1.title'),
    description: tr('roadmap.stages.1.description'),
    requiredPlanTasks: 0,
    requiredFullDays: 0,
    requiredMinBand: null,
    isUnlocked: s1Unlocked,
    unlockRequirementSummary: tr('roadmap.stages.1.unlockReq'),
    modules: [
      {
        id: 'mod-1-1-diag',
        code: '1.1',
        title: tr('roadmap.modules.mod-1-1-diag.title'),
        subtitle: tr('roadmap.modules.mod-1-1-diag.subtitle'),
        skill: 'strategy',
        targetRoute: 'study-plan',
        ctaLabel: tr('roadmap.modules.mod-1-1-diag.cta'),
        ...evaluateModuleStatus(
          s1Unlocked,
          completedPlanTasks > 0 ? 1 : 0,
          currentBand,
          completedPlanTasks,
          0,
          Boolean(userProfile.onboardingCompleted) && completedPlanTasks >= 2
        ),
        bestBand: currentBand,
        targetBand,
        attemptsCount: completedPlanTasks,
        studyPlanTasksRequired: 2,
        checklistTips: trTips('roadmap.modules.mod-1-1-diag.tips'),
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-1-2-t1-core',
        code: '1.2',
        title: tr(`roadmap.modules.${mod12Key}.title`),
        subtitle: tr(`roadmap.modules.${mod12Key}.subtitle`),
        skill: 'writing',
        targetRoute: 'practice1',
        ctaLabel: tr(`roadmap.modules.${mod12Key}.cta`),
        ...evaluateModuleStatus(s1Unlocked, s1t1Stats.count, s1t1Stats.bestBand, completedPlanTasks, 0),
        bestBand: s1t1Stats.bestBand,
        targetBand,
        attemptsCount: s1t1Stats.count,
        studyPlanTasksRequired: 0,
        checklistTips: trTips(`roadmap.modules.${mod12Key}.tips`),
        linkedTaskIds: findTasksByTypes(1, s1t1Types),
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-1-3-spk-p1',
        code: '1.3',
        title: tr('roadmap.modules.mod-1-3-spk-p1.title'),
        subtitle: tr('roadmap.modules.mod-1-3-spk-p1.subtitle'),
        skill: 'speaking',
        targetRoute: 'speaking',
        ctaLabel: tr('roadmap.modules.mod-1-3-spk-p1.cta'),
        ...evaluateModuleStatus(s1Unlocked, s1Spk1.count, s1Spk1.bestBand, completedPlanTasks, 0),
        bestBand: s1Spk1.bestBand,
        targetBand,
        attemptsCount: s1Spk1.count,
        studyPlanTasksRequired: 0,
        checklistTips: trTips('roadmap.modules.mod-1-3-spk-p1.tips'),
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: part1Topics,
      },
    ],
  });

  // Stage 2
  const s2Unlocked = completedPlanTasks >= 2 || submissions.length >= 1;
  const s2t1Types =
    format === 'academic' ? ['Pie Chart', 'Table'] : ['Advice', 'Informal Letters'];
  const s2t1Stats = aggregateByTypes(s2t1Types);
  const s2t2Types = ['Agree or Disagree', 'Opinion Essays', 'Discuss Both Views', 'Discussion Essays'];
  const s2t2Stats = aggregateByTypes(s2t2Types);
  const mod21Key = format === 'academic' ? 'mod-2-1-t1-comp-ac' : 'mod-2-1-t1-comp-gt';

  stageSpecs.push({
    stageNumber: 2,
    title: tr('roadmap.stages.2.title'),
    description: tr('roadmap.stages.2.description'),
    requiredPlanTasks: 2,
    requiredFullDays: 0,
    requiredMinBand: null,
    isUnlocked: s2Unlocked,
    unlockRequirementSummary: tr('roadmap.stages.2.unlockReq'),
    modules: [
      {
        id: 'mod-2-1-t1-comp',
        code: '2.1',
        title: tr(`roadmap.modules.${mod21Key}.title`),
        subtitle: tr(`roadmap.modules.${mod21Key}.subtitle`),
        skill: 'writing',
        targetRoute: 'practice1',
        ctaLabel: tr(`roadmap.modules.${mod21Key}.cta`),
        ...evaluateModuleStatus(s2Unlocked, s2t1Stats.count, s2t1Stats.bestBand, completedPlanTasks, 2),
        bestBand: s2t1Stats.bestBand,
        targetBand,
        attemptsCount: s2t1Stats.count,
        studyPlanTasksRequired: 2,
        checklistTips: trTips(`roadmap.modules.${mod21Key}.tips`),
        linkedTaskIds: findTasksByTypes(1, s2t1Types),
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-2-2-t2-opinion',
        code: '2.2',
        title: tr('roadmap.modules.mod-2-2-t2-opinion.title'),
        subtitle: tr('roadmap.modules.mod-2-2-t2-opinion.subtitle'),
        skill: 'writing',
        targetRoute: 'practice2',
        ctaLabel: tr('roadmap.modules.mod-2-2-t2-opinion.cta'),
        ...evaluateModuleStatus(s2Unlocked, s2t2Stats.count, s2t2Stats.bestBand, completedPlanTasks, 2),
        bestBand: s2t2Stats.bestBand,
        targetBand,
        attemptsCount: s2t2Stats.count,
        studyPlanTasksRequired: 2,
        checklistTips: trTips('roadmap.modules.mod-2-2-t2-opinion.tips'),
        linkedTaskIds: findTasksByTypes(2, s2t2Types),
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-2-3-errors',
        code: '2.3',
        title: tr('roadmap.modules.mod-2-3-errors.title'),
        subtitle: tr('roadmap.modules.mod-2-3-errors.subtitle'),
        skill: 'strategy',
        targetRoute: 'progress',
        ctaLabel: tr('roadmap.modules.mod-2-3-errors.cta'),
        ...evaluateModuleStatus(
          s2Unlocked,
          masteredErrorsCount,
          null,
          completedPlanTasks,
          2,
          masteredErrorsCount >= 2 || (submissions.length >= 1 && activeErrorsCount === 0)
        ),
        bestBand: null,
        targetBand,
        attemptsCount: masteredErrorsCount,
        studyPlanTasksRequired: 2,
        checklistTips: trTips('roadmap.modules.mod-2-3-errors.tips'),
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
    ],
  });

  // Stage 3
  const s3Unlocked = completedPlanTasks >= 6 || (completedFullDays >= 1 && submissions.length >= 1);
  const s3t1Types =
    format === 'academic' ? ['Maps', 'Process Diagrams'] : ['Explanations'];
  const s3t1Stats = aggregateByTypes(s3t1Types);
  const s3t2Types = ['Problem and Solution', 'Cause and Effect'];
  const s3t2Stats = aggregateByTypes(s3t2Types);
  const s3Spk2 = speakingByPart.get(2) ?? { count: 0, bestBand: null };
  const mod31Key = format === 'academic' ? 'mod-3-1-maps-proc-ac' : 'mod-3-1-maps-proc-gt';

  stageSpecs.push({
    stageNumber: 3,
    title: tr('roadmap.stages.3.title'),
    description: tr('roadmap.stages.3.description'),
    requiredPlanTasks: 6,
    requiredFullDays: 1,
    requiredMinBand: null,
    isUnlocked: s3Unlocked,
    unlockRequirementSummary: tr('roadmap.stages.3.unlockReq'),
    modules: [
      {
        id: 'mod-3-1-maps-proc',
        code: '3.1',
        title: tr(`roadmap.modules.${mod31Key}.title`),
        subtitle: tr(`roadmap.modules.${mod31Key}.subtitle`),
        skill: 'writing',
        targetRoute: 'practice1',
        ctaLabel: tr(`roadmap.modules.${mod31Key}.cta`),
        ...evaluateModuleStatus(s3Unlocked, s3t1Stats.count, s3t1Stats.bestBand, completedPlanTasks, 6),
        bestBand: s3t1Stats.bestBand,
        targetBand,
        attemptsCount: s3t1Stats.count,
        studyPlanTasksRequired: 6,
        checklistTips: trTips(`roadmap.modules.${mod31Key}.tips`),
        linkedTaskIds: findTasksByTypes(1, s3t1Types),
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-3-2-prob-cause',
        code: '3.2',
        title: tr('roadmap.modules.mod-3-2-prob-cause.title'),
        subtitle: tr('roadmap.modules.mod-3-2-prob-cause.subtitle'),
        skill: 'writing',
        targetRoute: 'practice2',
        ctaLabel: tr('roadmap.modules.mod-3-2-prob-cause.cta'),
        ...evaluateModuleStatus(s3Unlocked, s3t2Stats.count, s3t2Stats.bestBand, completedPlanTasks, 6),
        bestBand: s3t2Stats.bestBand,
        targetBand,
        attemptsCount: s3t2Stats.count,
        studyPlanTasksRequired: 6,
        checklistTips: trTips('roadmap.modules.mod-3-2-prob-cause.tips'),
        linkedTaskIds: findTasksByTypes(2, s3t2Types),
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-3-3-spk-p2',
        code: '3.3',
        title: tr('roadmap.modules.mod-3-3-spk-p2.title'),
        subtitle: tr('roadmap.modules.mod-3-3-spk-p2.subtitle'),
        skill: 'speaking',
        targetRoute: 'speaking',
        ctaLabel: tr('roadmap.modules.mod-3-3-spk-p2.cta'),
        ...evaluateModuleStatus(s3Unlocked, s3Spk2.count, s3Spk2.bestBand, completedPlanTasks, 6),
        bestBand: s3Spk2.bestBand,
        targetBand,
        attemptsCount: s3Spk2.count,
        studyPlanTasksRequired: 6,
        checklistTips: trTips('roadmap.modules.mod-3-3-spk-p2.tips'),
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: part2Topics,
      },
    ],
  });

  // Stage 4
  const s4Unlocked = completedPlanTasks >= 12 || completedFullDays >= 3;
  const s4t1Types = ['Mixed Charts', 'Object and Technical Diagrams'];
  const s4t1Stats = aggregateByTypes(s4t1Types);
  const mod41Key = format === 'academic' ? 'mod-4-1-mixed-ac' : 'mod-4-1-mixed-gt';

  stageSpecs.push({
    stageNumber: 4,
    title: tr('roadmap.stages.4.title'),
    description: tr('roadmap.stages.4.description'),
    requiredPlanTasks: 12,
    requiredFullDays: 3,
    requiredMinBand: null,
    isUnlocked: s4Unlocked,
    unlockRequirementSummary: tr('roadmap.stages.4.unlockReq'),
    modules: [
      {
        id: 'mod-4-1-mixed',
        code: '4.1',
        title: tr(`roadmap.modules.${mod41Key}.title`),
        subtitle: tr(`roadmap.modules.${mod41Key}.subtitle`),
        skill: 'writing',
        targetRoute: format === 'academic' ? 'practice1' : 'practice2',
        ctaLabel: tr(`roadmap.modules.${mod41Key}.cta`),
        ...evaluateModuleStatus(s4Unlocked, s4t1Stats.count, s4t1Stats.bestBand, completedPlanTasks, 12),
        bestBand: s4t1Stats.bestBand,
        targetBand,
        attemptsCount: s4t1Stats.count,
        studyPlanTasksRequired: 12,
        checklistTips: trTips(`roadmap.modules.${mod41Key}.tips`),
        linkedTaskIds: findTasksByTypes(1, s4t1Types),
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-4-2-vocab',
        code: '4.2',
        title: tr('roadmap.modules.mod-4-2-vocab.title'),
        subtitle: tr('roadmap.modules.mod-4-2-vocab.subtitle'),
        skill: 'reading',
        targetRoute: 'toefl-games',
        ctaLabel: tr('roadmap.modules.mod-4-2-vocab.cta'),
        ...evaluateModuleStatus(
          s4Unlocked,
          completedPlanTasks >= 14 ? 1 : 0,
          null,
          completedPlanTasks,
          12,
          completedPlanTasks >= 16 && masteredErrorsCount >= 3
        ),
        bestBand: null,
        targetBand,
        attemptsCount: completedPlanTasks >= 12 ? completedPlanTasks - 11 : 0,
        studyPlanTasksRequired: 12,
        checklistTips: trTips('roadmap.modules.mod-4-2-vocab.tips'),
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-4-3-coach',
        code: '4.3',
        title: tr('roadmap.modules.mod-4-3-coach.title'),
        subtitle: tr('roadmap.modules.mod-4-3-coach.subtitle'),
        skill: 'speaking',
        targetRoute: 'coach',
        ctaLabel: tr('roadmap.modules.mod-4-3-coach.cta'),
        ...evaluateModuleStatus(
          s4Unlocked,
          speakingSessions.length,
          bestSpeakingBand,
          completedPlanTasks,
          12
        ),
        bestBand: bestSpeakingBand,
        targetBand,
        attemptsCount: speakingSessions.length,
        studyPlanTasksRequired: 12,
        checklistTips: trTips('roadmap.modules.mod-4-3-coach.tips'),
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
    ],
  });

  // Stage 5
  const s5Unlocked =
    completedPlanTasks >= 20 || (completedFullDays >= 5 && bestMeasuredOverall >= 6.5);
  const s5t2Types = ['Advantages and Disadvantages', 'Two-Part Questions'];
  const s5t2Stats = aggregateByTypes(s5t2Types);
  const s5Spk3 = speakingByPart.get(3) ?? { count: 0, bestBand: null };

  stageSpecs.push({
    stageNumber: 5,
    title: tr('roadmap.stages.5.title'),
    description: tr('roadmap.stages.5.description'),
    requiredPlanTasks: 20,
    requiredFullDays: 5,
    requiredMinBand: 6.5,
    isUnlocked: s5Unlocked,
    unlockRequirementSummary: tr('roadmap.stages.5.unlockReq'),
    modules: [
      {
        id: 'mod-5-1-twopart',
        code: '5.1',
        title: tr('roadmap.modules.mod-5-1-twopart.title'),
        subtitle: tr('roadmap.modules.mod-5-1-twopart.subtitle'),
        skill: 'writing',
        targetRoute: 'practice2',
        ctaLabel: tr('roadmap.modules.mod-5-1-twopart.cta'),
        ...evaluateModuleStatus(s5Unlocked, s5t2Stats.count, s5t2Stats.bestBand, completedPlanTasks, 20),
        bestBand: s5t2Stats.bestBand,
        targetBand,
        attemptsCount: s5t2Stats.count,
        studyPlanTasksRequired: 20,
        checklistTips: trTips('roadmap.modules.mod-5-1-twopart.tips'),
        linkedTaskIds: findTasksByTypes(2, s5t2Types),
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-5-2-spk-p3',
        code: '5.2',
        title: tr('roadmap.modules.mod-5-2-spk-p3.title'),
        subtitle: tr('roadmap.modules.mod-5-2-spk-p3.subtitle'),
        skill: 'speaking',
        targetRoute: 'speaking',
        ctaLabel: tr('roadmap.modules.mod-5-2-spk-p3.cta'),
        ...evaluateModuleStatus(s5Unlocked, s5Spk3.count, s5Spk3.bestBand, completedPlanTasks, 20),
        bestBand: s5Spk3.bestBand,
        targetBand,
        attemptsCount: s5Spk3.count,
        studyPlanTasksRequired: 20,
        checklistTips: trTips('roadmap.modules.mod-5-2-spk-p3.tips'),
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: part3Topics,
      },
      {
        id: 'mod-5-3-revisions',
        code: '5.3',
        title: tr('roadmap.modules.mod-5-3-revisions.title'),
        subtitle: tr('roadmap.modules.mod-5-3-revisions.subtitle'),
        skill: 'writing',
        targetRoute: 'writing-dashboard',
        ctaLabel: tr('roadmap.modules.mod-5-3-revisions.cta'),
        ...evaluateModuleStatus(
          s5Unlocked,
          maxRevisionsInAnySubmission > 1 ? maxRevisionsInAnySubmission - 1 : 0,
          bestMeasuredWritingBand,
          completedPlanTasks,
          20,
          maxRevisionsInAnySubmission >= 2 && (bestMeasuredWritingBand ?? 0) >= Math.max(6.5, targetBand - 0.5)
        ),
        bestBand: bestMeasuredWritingBand,
        targetBand,
        attemptsCount: Math.max(0, maxRevisionsInAnySubmission - 1),
        studyPlanTasksRequired: 20,
        checklistTips: trTips('roadmap.modules.mod-5-3-revisions.tips'),
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
    ],
  });

  // Stage 6
  const s6Unlocked =
    completedPlanTasks >= 28 || (completedFullDays >= 7 && submissions.length + speakingSessions.length >= 2);

  stageSpecs.push({
    stageNumber: 6,
    title: tr('roadmap.stages.6.title'),
    description: tr('roadmap.stages.6.description'),
    requiredPlanTasks: 28,
    requiredFullDays: 7,
    requiredMinBand: Math.max(6.5, targetBand - 0.5),
    isUnlocked: s6Unlocked,
    unlockRequirementSummary: tr('roadmap.stages.6.unlockReq'),
    modules: [
      {
        id: 'mod-6-1-wmock',
        code: '6.1',
        title: tr('roadmap.modules.mod-6-1-wmock.title'),
        subtitle: tr('roadmap.modules.mod-6-1-wmock.subtitle'),
        skill: 'writing',
        targetRoute: 'mock',
        ctaLabel: tr('roadmap.modules.mod-6-1-wmock.cta'),
        ...evaluateModuleStatus(
          s6Unlocked,
          writingMocksCompleted,
          bestMeasuredWritingBand,
          completedPlanTasks,
          28
        ),
        bestBand: bestMeasuredWritingBand,
        targetBand,
        attemptsCount: writingMocksCompleted,
        studyPlanTasksRequired: 28,
        checklistTips: trTips('roadmap.modules.mod-6-1-wmock.tips'),
        linkedTaskIds: [],
        linkedMockIds: formatMocks,
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-6-2-smock',
        code: '6.2',
        title: tr('roadmap.modules.mod-6-2-smock.title'),
        subtitle: tr('roadmap.modules.mod-6-2-smock.subtitle'),
        skill: 'speaking',
        targetRoute: 'speaking',
        ctaLabel: tr('roadmap.modules.mod-6-2-smock.cta'),
        ...evaluateModuleStatus(
          s6Unlocked,
          speakingMocksCount,
          bestSpeakingBand,
          completedPlanTasks,
          28
        ),
        bestBand: bestSpeakingBand,
        targetBand,
        attemptsCount: speakingMocksCount,
        studyPlanTasksRequired: 28,
        checklistTips: trTips('roadmap.modules.mod-6-2-smock.tips'),
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-6-3-taper',
        code: '6.3',
        title: tr('roadmap.modules.mod-6-3-taper.title'),
        subtitle: tr('roadmap.modules.mod-6-3-taper.subtitle'),
        skill: 'listening',
        targetRoute: 'study-plan',
        ctaLabel: tr('roadmap.modules.mod-6-3-taper.cta'),
        ...evaluateModuleStatus(
          s6Unlocked,
          completedFullDays >= 7 ? 1 : 0,
          currentBand,
          completedPlanTasks,
          28,
          completedFullDays >= 7 && currentBand >= targetBand - 0.5
        ),
        bestBand: currentBand,
        targetBand,
        attemptsCount: completedFullDays,
        studyPlanTasksRequired: 28,
        checklistTips: trTips('roadmap.modules.mod-6-3-taper.tips'),
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
    ],
  });

  const stages: RoadmapStage[] = stageSpecs.map((spec) => {
    const modulesWithStage: RoadmapTopicModule[] = spec.modules.map((m) => ({
      ...m,
      stageNumber: spec.stageNumber,
    }));
    const masteredInStage = modulesWithStage.filter((m) => m.status === 'mastered').length;
    const progressPercent = Math.round(
      modulesWithStage.reduce((acc, m) => acc + m.masteryPercent, 0) /
        Math.max(1, modulesWithStage.length)
    );
    const isCompleted = masteredInStage === modulesWithStage.length;

    const remainingTasks = Math.max(0, spec.requiredPlanTasks - completedPlanTasks);
    const remainingLabel = spec.isUnlocked
      ? isCompleted
        ? tr('roadmap.stageCompleted')
        : tr('roadmap.stageProgress', { done: masteredInStage, total: modulesWithStage.length })
      : tr('roadmap.stageRemaining', { count: remainingTasks });

    return {
      stageNumber: spec.stageNumber,
      title: spec.title,
      description: spec.description,
      requiredPlanTasks: spec.requiredPlanTasks,
      requiredFullDays: spec.requiredFullDays,
      requiredMinBand: spec.requiredMinBand,
      isUnlocked: spec.isUnlocked,
      isCompleted,
      progressPercent,
      unlockRequirementSummary: spec.unlockRequirementSummary,
      remainingLabel,
      modules: modulesWithStage,
    };
  });

  const allModules = stages.flatMap((s) => s.modules);
  const masteredModulesCount = allModules.filter((m) => m.status === 'mastered').length;
  const unlockedModulesCount = allModules.filter((m) => m.status !== 'locked').length;
  const overallRoadmapPercent = Math.round(
    allModules.reduce((acc, m) => acc + m.masteryPercent, 0) / Math.max(1, allModules.length)
  );

  const firstLocked = stages.find((s) => !s.isUnlocked) ?? null;
  const nextLockedStage = firstLocked
    ? {
        stageNumber: firstLocked.stageNumber,
        title: firstLocked.title,
        tasksRemaining: Math.max(0, firstLocked.requiredPlanTasks - completedPlanTasks),
        fullDaysRemaining: Math.max(0, firstLocked.requiredFullDays - completedFullDays),
        requirementText: firstLocked.unlockRequirementSummary,
      }
    : null;

  return {
    format,
    completedPlanTasks,
    completedFullDays,
    planXpEarned: planStats.xp,
    currentBand,
    targetBand,
    masteredModulesCount,
    unlockedModulesCount,
    totalModulesCount: allModules.length,
    overallRoadmapPercent,
    nextLockedStage,
    stages,
  };
}
