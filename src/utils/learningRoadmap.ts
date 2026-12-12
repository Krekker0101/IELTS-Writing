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

  // Map evaluated task attempts & best band by taskId and taskType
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

  // Stage definitions with real Study Plan mastery thresholds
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

  // Stage 1: Foundation (Always unlocked)
  const s1Unlocked = true;
  const s1t1Types = format === 'academic' ? ['Line Graph', 'Bar Chart'] : ['Complaints', 'Requests'];
  const s1t1Stats = aggregateByTypes(s1t1Types);
  const s1Spk1 = speakingByPart.get(1) ?? { count: 0, bestBand: null };

  stageSpecs.push({
    stageNumber: 1,
    title: 'Базовая калибровка и фундамент',
    description: 'Освоение формата экзамена, стартовые замеры Writing Task 1 и базовой беглости Speaking Part 1.',
    requiredPlanTasks: 0,
    requiredFullDays: 0,
    requiredMinBand: null,
    isUnlocked: s1Unlocked,
    unlockRequirementSummary: 'Открыт с первого дня после калибровки цели',
    modules: [
      {
        id: 'mod-1-1-diag',
        code: '1.1',
        title: 'Стратегия 4 навыков и ритм плана',
        subtitle: 'Калибровка дневного бюджета L/R/W/S под ваш целевой Band',
        skill: 'strategy',
        targetRoute: 'study-plan',
        ctaLabel: 'Открыть учебный план',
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
        checklistTips: [
          'Закройте первые 2 блока в сегодняшнем расписании Study Plan',
          'Проверьте баланс минут по 4 навыкам относительно цели',
        ],
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-1-2-t1-core',
        code: '1.2',
        title:
          format === 'academic'
            ? 'Task 1 · Линейные графики и столбчатые диаграммы'
            : 'GT Task 1 · Деловые жалобы и запросы',
        subtitle:
          format === 'academic'
            ? 'Чёткий Overview, отбор ключевых пиков и точные глаголы динамики'
            : 'Официальный тон, структура письма и покрытие всех 3 пунктов',
        skill: 'writing',
        targetRoute: 'practice1',
        ctaLabel: 'Тренировать Task 1',
        ...evaluateModuleStatus(s1Unlocked, s1t1Stats.count, s1t1Stats.bestBand, completedPlanTasks, 0),
        bestBand: s1t1Stats.bestBand,
        targetBand,
        attemptsCount: s1t1Stats.count,
        studyPlanTasksRequired: 0,
        checklistTips:
          format === 'academic'
            ? [
                'Выделяйте общий тренд (Overview) без перечисления всех цифр подряд',
                'Используйте минимум 150 слов и точные предлоги времени',
              ]
            : [
                'Начинайте письмо с прямой формулировки цели обращения',
                'Раскройте каждый буллит задания отдельным абзацем',
              ],
        linkedTaskIds: findTasksByTypes(1, s1t1Types),
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-1-3-spk-p1',
        code: '1.3',
        title: 'Speaking Part 1 · Уверенные бытовые ответы',
        subtitle: 'Развёрнутые ответы на 2–3 предложения без заученных шаблонов',
        skill: 'speaking',
        targetRoute: 'speaking',
        ctaLabel: 'Практиковать Part 1',
        ...evaluateModuleStatus(s1Unlocked, s1Spk1.count, s1Spk1.bestBand, completedPlanTasks, 0),
        bestBand: s1Spk1.bestBand,
        targetBand,
        attemptsCount: s1Spk1.count,
        studyPlanTasksRequired: 0,
        checklistTips: [
          'Добавляйте причину или короткий личный пример к каждому ответу',
          'Следите за ровным темпом без длинных заполненных пауз',
        ],
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: part1Topics,
      },
    ],
  });

  // Stage 2: Structure & Error Closure (Requires 2 Study Plan tasks OR 1 evaluated submission)
  const s2Unlocked = completedPlanTasks >= 2 || submissions.length >= 1;
  const s2t1Types =
    format === 'academic' ? ['Pie Chart', 'Table'] : ['Advice', 'Informal Letters'];
  const s2t1Stats = aggregateByTypes(s2t1Types);
  const s2t2Types = ['Agree or Disagree', 'Opinion Essays', 'Discuss Both Views', 'Discussion Essays'];
  const s2t2Stats = aggregateByTypes(s2t2Types);

  stageSpecs.push({
    stageNumber: 2,
    title: 'Структура аргументации и устранение ошибок',
    description: 'Переход к полным эссе Task 2, сравнительным данным и закрытию первых шаблонов ошибок.',
    requiredPlanTasks: 2,
    requiredFullDays: 0,
    requiredMinBand: null,
    isUnlocked: s2Unlocked,
    unlockRequirementSummary: 'Порог: 2 выполненных блока в Study Plan (или 1 проверенное эссе)',
    modules: [
      {
        id: 'mod-2-1-t1-comp',
        code: '2.1',
        title:
          format === 'academic'
            ? 'Task 1 · Круговые диаграммы и таблицы'
            : 'GT Task 1 · Советы и неформальные письма',
        subtitle:
          format === 'academic'
            ? 'Группировка категорий, пропорции и сравнительные конструкции'
            : 'Естественный полуофициальный/дружеский регистр и логичные связки',
        skill: 'writing',
        targetRoute: 'practice1',
        ctaLabel: 'Открыть Task 1',
        ...evaluateModuleStatus(s2Unlocked, s2t1Stats.count, s2t1Stats.bestBand, completedPlanTasks, 2),
        bestBand: s2t1Stats.bestBand,
        targetBand,
        attemptsCount: s2t1Stats.count,
        studyPlanTasksRequired: 2,
        checklistTips: [
          'Сравнивайте крупнейшие и наименьшие доли вместо сухого списка',
          'Чередуйте выражения долей: accounted for, comprised, a third of',
        ],
        linkedTaskIds: findTasksByTypes(1, s2t1Types),
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-2-2-t2-opinion',
        code: '2.2',
        title: 'Task 2 · Тезис и баланс точек зрения',
        subtitle: 'Чёткая позиция во вступлении, PEEL-абзацы и логичный вывод',
        skill: 'writing',
        targetRoute: 'practice2',
        ctaLabel: 'Написать эссе Task 2',
        ...evaluateModuleStatus(s2Unlocked, s2t2Stats.count, s2t2Stats.bestBand, completedPlanTasks, 2),
        bestBand: s2t2Stats.bestBand,
        targetBand,
        attemptsCount: s2t2Stats.count,
        studyPlanTasksRequired: 2,
        checklistTips: [
          'Формулируйте ясную позицию сразу во вступлении и сохраняйте её до конца',
          'В каждом основном абзаце приводите конкретный аргумент + пример',
        ],
        linkedTaskIds: findTasksByTypes(2, s2t2Types),
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-2-3-errors',
        code: '2.3',
        title: 'Закрытие повторяющихся ошибок',
        subtitle: 'Отработка слабых правил из Error Journal до серии 3/3',
        skill: 'strategy',
        targetRoute: 'progress',
        ctaLabel: 'Открыть журнал ошибок',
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
        checklistTips: [
          'Доведите минимум 2 правила в журнале ошибок до статуса «Освоено»',
          'Снижайте плотность повторяющихся ошибок ниже 5 на 1000 слов',
        ],
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
    ],
  });

  // Stage 3: Maps, Processes & Part 2 Monologue (Requires 6 plan tasks OR 1 full day + 1 submission)
  const s3Unlocked = completedPlanTasks >= 6 || (completedFullDays >= 1 && submissions.length >= 1);
  const s3t1Types =
    format === 'academic' ? ['Maps', 'Process Diagrams'] : ['Explanations'];
  const s3t1Stats = aggregateByTypes(s3t1Types);
  const s3t2Types = ['Problem and Solution', 'Cause and Effect'];
  const s3t2Stats = aggregateByTypes(s3t2Types);
  const s3Spk2 = speakingByPart.get(2) ?? { count: 0, bestBand: null };

  stageSpecs.push({
    stageNumber: 3,
    title: 'Процессы, карты и монологи Part 2',
    description: 'Сложные визуальные форматы Task 1, причинно-следственные эссе и двухминутный монолог.',
    requiredPlanTasks: 6,
    requiredFullDays: 1,
    requiredMinBand: null,
    isUnlocked: s3Unlocked,
    unlockRequirementSummary: 'Порог: 6 блоков в Study Plan (или 1 полный день L/R/W/S + 1 эссе)',
    modules: [
      {
        id: 'mod-3-1-maps-proc',
        code: '3.1',
        title:
          format === 'academic'
            ? 'Task 1 · Карты изменений и диаграммы процессов'
            : 'GT Task 1 · Детальные объяснения и ситуации',
        subtitle:
          format === 'academic'
            ? 'Пассивный залог, пространственные маркеры и последовательность этапов'
            : 'Чёткая хронология событий и конструктивные предложения',
        skill: 'writing',
        targetRoute: 'practice1',
        ctaLabel: 'Открыть задания',
        ...evaluateModuleStatus(s3Unlocked, s3t1Stats.count, s3t1Stats.bestBand, completedPlanTasks, 6),
        bestBand: s3t1Stats.bestBand,
        targetBand,
        attemptsCount: s3t1Stats.count,
        studyPlanTasksRequired: 6,
        checklistTips: [
          'В процессах описывайте каждый этап от входа до результата в Passive Voice',
          'На картах указывайте стороны света (north-east, adjacent to)',
        ],
        linkedTaskIds: findTasksByTypes(1, s3t1Types),
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-3-2-prob-cause',
        code: '3.2',
        title: 'Task 2 · Проблемы, причины и решения',
        subtitle: 'Точная связь между причиной проблемы и реалистичным решением',
        skill: 'writing',
        targetRoute: 'practice2',
        ctaLabel: 'Тренировать Task 2',
        ...evaluateModuleStatus(s3Unlocked, s3t2Stats.count, s3t2Stats.bestBand, completedPlanTasks, 6),
        bestBand: s3t2Stats.bestBand,
        targetBand,
        attemptsCount: s3t2Stats.count,
        studyPlanTasksRequired: 6,
        checklistTips: [
          'Следите, чтобы каждое предложенное решение прямо отвечало на указанную причину',
          'Избегайте общих фраз — уточняйте механизм реализации',
        ],
        linkedTaskIds: findTasksByTypes(2, s3t2Types),
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-3-3-spk-p2',
        code: '3.3',
        title: 'Speaking Part 2 · Карточка Cue Card (1+2 мин)',
        subtitle: 'Планирование за 60 секунд и связная история на 2 минуты',
        skill: 'speaking',
        targetRoute: 'speaking',
        ctaLabel: 'Пройти Cue Card',
        ...evaluateModuleStatus(s3Unlocked, s3Spk2.count, s3Spk2.bestBand, completedPlanTasks, 6),
        bestBand: s3Spk2.bestBand,
        targetBand,
        attemptsCount: s3Spk2.count,
        studyPlanTasksRequired: 6,
        checklistTips: [
          'Используйте быстрые заметки для 4 пунктов карточки и одной детали-истории',
          'Переключайте времена: прошлое событие → влияние на настоящее',
        ],
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: part2Topics,
      },
    ],
  });

  // Stage 4: Lexical Range & Live Fluency (Requires 12 plan tasks OR 3 full days + speaking/writing activity)
  const s4Unlocked = completedPlanTasks >= 12 || completedFullDays >= 3;
  const s4t1Types = ['Mixed Charts', 'Object and Technical Diagrams'];
  const s4t1Stats = aggregateByTypes(s4t1Types);

  stageSpecs.push({
    stageNumber: 4,
    title: 'Академическая лексика и живая беглость',
    description: 'Точность академических коллокаций, комплексные графики и спонтанный диалог с AI Coach.',
    requiredPlanTasks: 12,
    requiredFullDays: 3,
    requiredMinBand: null,
    isUnlocked: s4Unlocked,
    unlockRequirementSummary: 'Порог: 12 блоков в Study Plan (или 3 полных дня L/R/W/S)',
    modules: [
      {
        id: 'mod-4-1-mixed',
        code: '4.1',
        title:
          format === 'academic'
            ? 'Task 1 · Смешанные и технические схемы'
            : 'GT Writing · Смешанные регистры и точность стиля',
        subtitle: 'Синтез нескольких источников данных в единый логичный обзор',
        skill: 'writing',
        targetRoute: format === 'academic' ? 'practice1' : 'practice2',
        ctaLabel: 'Открыть практику',
        ...evaluateModuleStatus(s4Unlocked, s4t1Stats.count, s4t1Stats.bestBand, completedPlanTasks, 12),
        bestBand: s4t1Stats.bestBand,
        targetBand,
        attemptsCount: s4t1Stats.count,
        studyPlanTasksRequired: 12,
        checklistTips: [
          'Связывайте оба графика в Overview одной обобщающей мыслью',
          'Не путайте единицы измерения (проценты vs абсолютные значения)',
        ],
        linkedTaskIds: findTasksByTypes(1, s4t1Types),
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-4-2-vocab',
        code: '4.2',
        title: 'Словарь C1/C2 и устойчивые коллокации',
        subtitle: 'Тренировка академической лексики для Reading и Lexical Resource',
        skill: 'reading',
        targetRoute: 'toefl-games',
        ctaLabel: 'Открыть TOEFL Game World',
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
        checklistTips: [
          'Выучите 10–15 академических коллокаций и перенесите их в эссе',
          'Отработайте перефразирование ключевых слов из текстов Reading',
        ],
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-4-3-coach',
        code: '4.3',
        title: 'AI Coach · Диалог без пауз и слов-паразитов',
        subtitle: 'Живое голосовое общение с разбором уверенности речи',
        skill: 'speaking',
        targetRoute: 'coach',
        ctaLabel: 'Начать диалог с Coach',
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
        checklistTips: [
          'Используйте заметки перед нажатием Push-to-Talk для структуры ответа',
          'Снижайте количество «um/uh» и длинных пауз при переходе к примеру',
        ],
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
    ],
  });

  // Stage 5: High-Band Mastery (Requires 20 plan tasks OR 5 full days + measured band >= 6.5)
  const s5Unlocked =
    completedPlanTasks >= 20 || (completedFullDays >= 5 && bestMeasuredOverall >= 6.5);
  const s5t2Types = ['Advantages and Disadvantages', 'Two-Part Questions'];
  const s5t2Stats = aggregateByTypes(s5t2Types);
  const s5Spk3 = speakingByPart.get(3) ?? { count: 0, bestBand: null };

  stageSpecs.push({
    stageNumber: 5,
    title: 'Уровень Band 7.5+ · Сложная аргументация',
    description: 'Двухсоставные эссе, абстрактная дискуссия Speaking Part 3 и шлифовка текста через редакции.',
    requiredPlanTasks: 20,
    requiredFullDays: 5,
    requiredMinBand: 6.5,
    isUnlocked: s5Unlocked,
    unlockRequirementSummary: 'Порог: 20 блоков в Study Plan (или 5 полных дней + Band ≥ 6.5)',
    modules: [
      {
        id: 'mod-5-1-twopart',
        code: '5.1',
        title: 'Task 2 · Двухсоставные вопросы и оценка плюсов/минусов',
        subtitle: 'Равномерное раскрытие обеих частей вопроса без потери фокуса',
        skill: 'writing',
        targetRoute: 'practice2',
        ctaLabel: 'Открыть Task 2',
        ...evaluateModuleStatus(s5Unlocked, s5t2Stats.count, s5t2Stats.bestBand, completedPlanTasks, 20),
        bestBand: s5t2Stats.bestBand,
        targetBand,
        attemptsCount: s5t2Stats.count,
        studyPlanTasksRequired: 20,
        checklistTips: [
          'Отводите по отдельному абзацу на каждый вопрос задания',
          'Усиливайте грамматический диапазон сложными условными конструкциями',
        ],
        linkedTaskIds: findTasksByTypes(2, s5t2Types),
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-5-2-spk-p3',
        code: '5.2',
        title: 'Speaking Part 3 · Абстрактные дискуссии',
        subtitle: 'Обобщения, сопоставление трендов и гипотетические сценарии',
        skill: 'speaking',
        targetRoute: 'speaking',
        ctaLabel: 'Тренировать Part 3',
        ...evaluateModuleStatus(s5Unlocked, s5Spk3.count, s5Spk3.bestBand, completedPlanTasks, 20),
        bestBand: s5Spk3.bestBand,
        targetBand,
        attemptsCount: s5Spk3.count,
        studyPlanTasksRequired: 20,
        checklistTips: [
          'Переходите от личных примеров к общественным и экономическим трендам',
          'Используйте конструкции уступки: while it is true that..., nevertheless...',
        ],
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: part3Topics,
      },
      {
        id: 'mod-5-3-revisions',
        code: '5.3',
        title: 'Шлифовка работ через редакции v2+',
        subtitle: 'Доведение существующего эссе на +0.5–1.0 Band выше после правок',
        skill: 'writing',
        targetRoute: 'writing-dashboard',
        ctaLabel: 'Открыть Writing Studio',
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
        checklistTips: [
          'Перепишите абзацы с низким баллом Coherence или Grammar в отчёте',
          'Сравните первую и вторую редакции по критериям экзаменатора',
        ],
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
    ],
  });

  // Stage 6: Full Exam Simulation (Requires 28 plan tasks OR 7 full days + >= 2 submissions/mocks)
  const s6Unlocked =
    completedPlanTasks >= 28 || (completedFullDays >= 7 && submissions.length + speakingSessions.length >= 2);

  stageSpecs.push({
    stageNumber: 6,
    title: 'Финальная симуляция экзамена',
    description: 'Полноформатные тесты на время, проверка выносливости и предэкзаменационная разгрузка.',
    requiredPlanTasks: 28,
    requiredFullDays: 7,
    requiredMinBand: Math.max(6.5, targetBand - 0.5),
    isUnlocked: s6Unlocked,
    unlockRequirementSummary: 'Порог: 28 блоков в Study Plan (или 7 полных дней L/R/W/S)',
    modules: [
      {
        id: 'mod-6-1-wmock',
        code: '6.1',
        title: 'Full Writing Mock Test (60 минут)',
        subtitle: 'Task 1 + Task 2 в одном тайминге с взвешенным итоговым Band',
        skill: 'writing',
        targetRoute: 'mock',
        ctaLabel: 'Запустить Writing Mock',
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
        checklistTips: [
          'Держите тайминг: максимум 20 минут на Task 1 и 40 минут на Task 2',
          'Оставьте 3 минуты в конце на проверку артиклей, согласования и орфографии',
        ],
        linkedTaskIds: [],
        linkedMockIds: formatMocks,
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-6-2-smock',
        code: '6.2',
        title: 'Full Speaking Interview (Parts 1–3)',
        subtitle: 'Полное интервью от знакомства до Part 3 без подсказок',
        skill: 'speaking',
        targetRoute: 'speaking',
        ctaLabel: 'Пройти Speaking Mock',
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
        checklistTips: [
          'Пройдите все 3 части подряд для проверки концентрации',
          'Оцените итоговую беглость и лексическое разнообразие в отчёте',
        ],
        linkedTaskIds: [],
        linkedMockIds: [],
        linkedSpeakingTopicIds: [],
      },
      {
        id: 'mod-6-3-taper',
        code: '6.3',
        title: 'Буфер перед экзаменом и финальный срез',
        subtitle: 'Спокойное повторение заметок за 2–3 дня до экзамена без перегруза',
        skill: 'listening',
        targetRoute: 'study-plan',
        ctaLabel: 'Проверить буфер в плане',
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
        checklistTips: [
          'Сфокусируйтесь на лёгком аудировании и повторении освоенных правил',
          'Исключите тяжёлые пробники в последние 48 часов до теста',
        ],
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
        ? 'Этап полностью освоен'
        : `${masteredInStage} из ${modulesWithStage.length} модулей освоено`
      : `Осталось ${remainingTasks} бл. в Study Plan`;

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
