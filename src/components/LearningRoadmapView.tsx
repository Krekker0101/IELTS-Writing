import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Compass,
  Headphones,
  Lock,
  Mic,
  PenTool,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Target,
  Unlock,
} from 'lucide-react';
import type {
  ErrorJournalEntry,
  MockTest,
  SpeakingSessionRecord,
  SpeakingTopic,
  Submission,
  UserProfile,
  UserStudyPlanState,
  WritingTask,
} from '../types/ielts';
import type { AppRoute } from './SidebarNav';
import {
  buildLearningRoadmap,
  type RoadmapModuleStatus,
  type RoadmapStage,
  type RoadmapTopicModule,
} from '../utils/learningRoadmap';

interface LearningRoadmapViewProps {
  userProfile: UserProfile;
  studyPlan?: UserStudyPlanState | null;
  submissions: Submission[];
  speakingSessions: SpeakingSessionRecord[];
  errorJournal: ErrorJournalEntry[];
  tasks: WritingTask[];
  mockTests: MockTest[];
  speakingTopics: SpeakingTopic[];
  onNavigate: (route: AppRoute) => void;
  onStartTask: (task: WritingTask) => void;
  onStartMock: (mock: MockTest) => void;
}

type FilterMode = 'all' | 'unlocked' | 'mastered' | 'locked';

const SKILL_ICON: Record<RoadmapTopicModule['skill'], React.ComponentType<{ className?: string }>> = {
  listening: Headphones,
  reading: BookOpen,
  writing: PenTool,
  speaking: Mic,
  strategy: Compass,
};

export const LearningRoadmapView: React.FC<LearningRoadmapViewProps> = ({
  userProfile,
  studyPlan,
  submissions,
  speakingSessions,
  errorJournal,
  tasks,
  mockTests,
  speakingTopics,
  onNavigate,
  onStartTask,
  onStartMock,
}) => {
  const { t, i18n } = useTranslation();
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [previewPlanTasks, setPreviewPlanTasks] = useState<number | null>(null);
  const [selectedModuleId, setSelectedModuleId] = useState<string>('mod-1-2-t1-core');

  const skillName: Record<RoadmapTopicModule['skill'], string> = useMemo(
    () => ({
      listening: 'Listening',
      reading: 'Reading',
      writing: 'Writing',
      speaking: 'Speaking',
      strategy: t('roadmap.skillStrategy'),
    }),
    [t]
  );

  const statusMeta: Record<
    RoadmapModuleStatus,
    {
      label: string;
      textClass: string;
      icon: React.ComponentType<{ className?: string }>;
    }
  > = useMemo(
    () => ({
      mastered: {
        label: t('roadmap.statusMastered'),
        textClass: 'text-emerald-700',
        icon: CheckCircle2,
      },
      in_progress: {
        label: t('roadmap.statusInProgress'),
        textClass: 'text-blue-700',
        icon: Sparkles,
      },
      unlocked: {
        label: t('roadmap.stageOpen'),
        textClass: 'text-slate-800',
        icon: Unlock,
      },
      locked: {
        label: t('roadmap.stageLocked'),
        textClass: 'text-slate-400',
        icon: Lock,
      },
    }),
    [t]
  );

  const effectiveStudyPlan = useMemo<UserStudyPlanState | null>(() => {
    if (previewPlanTasks === null) return studyPlan ?? null;
    const simulatedCompleted: Record<string, boolean> = {};
    for (let i = 0; i < previewPlanTasks; i++) {
      const dayOffset = Math.floor(i / 4);
      const skillIdx = i % 4;
      const skillNames = ['listening', 'reading', 'writing', 'speaking'];
      const d = new Date();
      d.setDate(d.getDate() - dayOffset);
      const iso = d.toISOString().slice(0, 10);
      simulatedCompleted[`${iso}::${skillNames[skillIdx]}`] = true;
    }
    return {
      learnerName: studyPlan?.learnerName ?? userProfile.name,
      format: studyPlan?.format ?? userProfile.format,
      currentBand: studyPlan?.currentBand ?? userProfile.currentBand ?? 6.0,
      targetBand: studyPlan?.targetBand ?? userProfile.targetBand,
      skillBands: studyPlan?.skillBands ??
        userProfile.skillBands ?? {
          listening: 6.0,
          reading: 6.0,
          writing: 6.0,
          speaking: 6.0,
        },
      targetSkillMinimums: studyPlan?.targetSkillMinimums ??
        userProfile.targetSkillMinimums ?? {
          listening: userProfile.targetBand,
          reading: userProfile.targetBand,
          writing: userProfile.targetBand,
          speaking: userProfile.targetBand,
        },
      examDate: studyPlan?.examDate ?? userProfile.examDate,
      dailyGoalMinutes: studyPlan?.dailyGoalMinutes ?? userProfile.dailyGoalMinutes,
      preferredTimeOfDay: studyPlan?.preferredTimeOfDay ?? 'evening',
      taperDaysBeforeExam: studyPlan?.taperDaysBeforeExam ?? 2,
      restDays: studyPlan?.restDays ?? userProfile.restDays,
      completedTasks: simulatedCompleted,
      dayNotes: studyPlan?.dayNotes ?? {},
      aiAnalysis: studyPlan?.aiAnalysis ?? null,
      adaptiveFocus: studyPlan?.adaptiveFocus ?? null,
      updatedAt: new Date().toISOString(),
    };
  }, [previewPlanTasks, studyPlan, userProfile]);

  const roadmap = useMemo(
    () =>
      buildLearningRoadmap({
        userProfile,
        studyPlan: effectiveStudyPlan,
        submissions,
        speakingSessions,
        errorJournal,
        tasks,
        mockTests,
        speakingTopics,
      }),
    [
      userProfile,
      effectiveStudyPlan,
      submissions,
      speakingSessions,
      errorJournal,
      tasks,
      mockTests,
      speakingTopics,
      i18n.language,
    ]
  );

  const visibleStages = useMemo<RoadmapStage[]>(() => {
    if (filterMode === 'all') return roadmap.stages;
    return roadmap.stages.filter((st) => {
      if (filterMode === 'unlocked') return st.isUnlocked;
      if (filterMode === 'locked') return !st.isUnlocked;
      if (filterMode === 'mastered') return st.modules.some((m) => m.status === 'mastered');
      return true;
    });
  }, [roadmap.stages, filterMode]);

  const selectedModule = useMemo<RoadmapTopicModule>(() => {
    for (const st of roadmap.stages) {
      const found = st.modules.find((m) => m.id === selectedModuleId);
      if (found) return found;
    }
    return roadmap.stages[0].modules[0];
  }, [roadmap.stages, selectedModuleId]);

  const selectedStage = useMemo(
    () =>
      roadmap.stages.find((s) => s.stageNumber === selectedModule.stageNumber) ??
      roadmap.stages[0],
    [roadmap.stages, selectedModule.stageNumber]
  );

  const matchedTasks = useMemo(
    () => tasks.filter((tItem) => selectedModule.linkedTaskIds.includes(tItem.id)).slice(0, 3),
    [tasks, selectedModule.linkedTaskIds]
  );

  const matchedMocks = useMemo(
    () => mockTests.filter((m) => selectedModule.linkedMockIds.includes(m.id)).slice(0, 2),
    [mockTests, selectedModule.linkedMockIds]
  );

  const matchedSpeakingTopics = useMemo(
    () =>
      speakingTopics
        .filter((tp) => selectedModule.linkedSpeakingTopicIds.includes(tp.id))
        .slice(0, 3),
    [speakingTopics, selectedModule.linkedSpeakingTopicIds]
  );

  const reducedMotion = Boolean(userProfile.reducedMotion);
  const sliderValue = previewPlanTasks ?? roadmap.completedPlanTasks;

  const SelectedSkillIcon = SKILL_ICON[selectedModule.skill];
  const selectedStatusMeta = statusMeta[selectedModule.status];
  const SelectedStatusIcon = selectedStatusMeta.icon;

  return (
    <div className="max-w-[1220px] mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-6">
      {/* Header & Study Plan Threshold Summary */}
      <section className="hero-pastel-mesh border border-slate-200/80 rounded-3xl p-5 sm:p-7 space-y-5 liquid-glass-interactive">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 font-mono tabular-nums">
              <span className="font-sans font-semibold text-[var(--color-action-text)] inline-flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-[#FF4B3A]" />
                {t('roadmap.kicker')}
              </span>
              <span aria-hidden="true">·</span>
              <span>{roadmap.format === 'academic' ? 'Academic' : 'General Training'}</span>
              <span aria-hidden="true">·</span>
              <span>
                Band {roadmap.currentBand.toFixed(1)} → {roadmap.targetBand.toFixed(1)}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
              {t('roadmap.headline')}
            </h1>

            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {t('roadmap.subhead')}
            </p>
          </div>

          {/* Real KPI Summary Grid (Single-Elevation, Tabular Numerals) */}
          <div className="grid grid-cols-3 gap-3 shrink-0 font-mono tabular-nums">
            <div className="bg-white/90 border border-slate-200 rounded-2xl px-4 py-3">
              <p className="text-[11px] font-sans text-slate-500">{t('roadmap.kpiPlanBlocks')}</p>
              <p className="text-xl font-bold text-slate-900 mt-0.5">
                {roadmap.completedPlanTasks}
              </p>
              <p className="text-[11px] font-sans text-slate-500">
                {t('roadmap.kpiFullDays', { count: roadmap.completedFullDays })}
              </p>
            </div>
            <div className="bg-white/90 border border-slate-200 rounded-2xl px-4 py-3">
              <p className="text-[11px] font-sans text-slate-500">{t('roadmap.kpiUnlockedModules')}</p>
              <p className="text-xl font-bold text-slate-900 mt-0.5">
                {roadmap.unlockedModulesCount}/{roadmap.totalModulesCount}
              </p>
              <p className="text-[11px] font-sans text-slate-500">
                {t('roadmap.kpiMastered', { count: roadmap.masteredModulesCount })}
              </p>
            </div>
            <div className="bg-white/90 border border-slate-200 rounded-2xl px-4 py-3">
              <p className="text-[11px] font-sans text-slate-500">{t('roadmap.kpiOverall')}</p>
              <p className="text-xl font-bold text-[var(--color-action-text)] mt-0.5">
                {roadmap.overallRoadmapPercent}%
              </p>
              <p className="text-[11px] font-sans text-slate-500">{t('roadmap.kpiMapSub')}</p>
            </div>
          </div>
        </div>

        {/* Next Unlock Milestone Progress Bar */}
        <div className="bg-white/85 border border-slate-200 rounded-2xl px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900">
                {roadmap.nextLockedStage
                  ? t('roadmap.nextThresholdStage', {
                      num: roadmap.nextLockedStage.stageNumber,
                      title: roadmap.nextLockedStage.title,
                    })
                  : t('roadmap.allStagesUnlocked')}
              </span>
              <span className="font-mono tabular-nums text-slate-600">
                {roadmap.nextLockedStage
                  ? t('roadmap.blocksRemaining', { count: roadmap.nextLockedStage.tasksRemaining })
                  : t('roadmap.finalReached')}
              </span>
            </div>
            <div
              className="h-2 w-full bg-slate-200 rounded-full overflow-hidden"
              role="progressbar"
              aria-valuenow={roadmap.overallRoadmapPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={t('roadmap.progressAria')}
            >
              <div
                className="h-full bg-[#FF4B3A] rounded-full transition-all duration-300"
                style={{ width: `${roadmap.overallRoadmapPercent}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('study-plan')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CalendarCheck className="w-3.5 h-3.5 text-[#FF4B3A]" />
            {t('roadmap.doBlocksBtn')}
          </button>
        </div>
      </section>

      {/* Filter & Interactive Mastery Threshold Simulator Bar */}
      <section className="bg-white border border-slate-200 rounded-2xl px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-xl self-start">
          {(
            [
              { id: 'all', label: t('roadmap.filterAll') },
              { id: 'unlocked', label: t('roadmap.filterUnlocked') },
              { id: 'mastered', label: t('roadmap.filterMastered') },
              { id: 'locked', label: t('roadmap.filterLocked') },
            ] as Array<{ id: FilterMode; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterMode === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Interactive Slider to Preview Unlock Thresholds */}
        <div className="flex flex-wrap items-center gap-3">
          <label
            htmlFor="roadmap-threshold-slider"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
            <span>{t('roadmap.thresholdLabel')}</span>
            <span className="font-mono tabular-nums text-slate-900">
              {t('roadmap.blocksShort', { count: sliderValue })}
            </span>
          </label>
          <input
            id="roadmap-threshold-slider"
            type="range"
            min={0}
            max={32}
            step={1}
            value={sliderValue}
            onChange={(e) => setPreviewPlanTasks(Number(e.target.value))}
            className="w-36 sm:w-44 accent-[#FF4B3A] cursor-pointer"
          />
          {previewPlanTasks !== null ? (
            <button
              type="button"
              onClick={() => setPreviewPlanTasks(null)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              {t('roadmap.resetPreview')}
            </button>
          ) : (
            <span className="text-[11px] text-slate-500 whitespace-nowrap">
              {t('roadmap.dragSliderHint')}
            </span>
          )}
        </div>
      </section>

      {/* Two-Zone Split Canvas: Progressive Stage Path (Left) + Topic Inspector Deck (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Zone (7 cols): Interactive Stages & Topic Nodes */}
        <div className="lg:col-span-7 space-y-3">
          {visibleStages.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-900">
                {t('roadmap.noStagesFound')}
              </p>
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl cursor-pointer"
              >
                {t('roadmap.showAllStages')}
              </button>
            </div>
          ) : (
            visibleStages.map((stage, idx) => (
              <React.Fragment key={stage.stageNumber}>
                <motion.section
                  initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reducedMotion ? 0 : 0.22, delay: reducedMotion ? 0 : idx * 0.03 }}
                  aria-label={t('roadmap.stageAria', { num: stage.stageNumber, title: stage.title })}
                  className={`rounded-2xl border p-5 space-y-4 transition-colors ${
                    stage.isUnlocked
                      ? 'bg-white border-slate-200'
                      : 'bg-slate-50/90 border-slate-200/80'
                  }`}
                >
                  {/* Stage Header */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono tabular-nums font-bold text-slate-900">
                          {t('roadmap.stageCode', { num: `0${stage.stageNumber}` })}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            stage.isCompleted
                              ? 'text-emerald-700'
                              : stage.isUnlocked
                              ? 'text-blue-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {stage.isCompleted ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : stage.isUnlocked ? (
                            <Unlock className="w-3.5 h-3.5" />
                          ) : (
                            <Lock className="w-3.5 h-3.5" />
                          )}
                          {stage.isCompleted
                            ? t('roadmap.stageUnlocked')
                            : stage.isUnlocked
                            ? t('roadmap.stageOpen')
                            : t('roadmap.stageLocked')}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {stage.remainingLabel}
                        </span>
                      </div>

                      <h2 className="text-base font-bold text-slate-900">{stage.title}</h2>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {stage.description}
                      </p>
                    </div>

                    <div className="text-left sm:text-right shrink-0 font-mono tabular-nums">
                      <span className="text-sm font-bold text-slate-900">
                        {stage.progressPercent}%
                      </span>
                      <p className="text-[11px] font-sans text-slate-500">
                        {t('roadmap.stageThreshold', { count: stage.requiredPlanTasks })}
                      </p>
                    </div>
                  </div>

                  {/* Topic Module Nodes inside Stage */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {stage.modules.map((mod) => {
                      const SkillIcon = SKILL_ICON[mod.skill];
                      const modStatusMeta = statusMeta[mod.status];
                      const StatusIcon = modStatusMeta.icon;
                      const isSelected = selectedModule.id === mod.id;

                      return (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => setSelectedModuleId(mod.id)}
                          aria-pressed={isSelected}
                          className={`text-left p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2.5 cursor-pointer ${
                            isSelected
                              ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                              : mod.status === 'locked'
                              ? 'border-slate-200/80 bg-white/70 opacity-80 hover:opacity-100'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums font-bold text-slate-500">
                                <SkillIcon className="w-3.5 h-3.5 text-slate-700" />
                                {mod.code}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-semibold ${modStatusMeta.textClass}`}
                              >
                                <StatusIcon className="w-3 h-3 shrink-0" />
                                <span>{modStatusMeta.label}</span>
                              </span>
                            </div>

                            <p className="text-xs font-bold text-slate-900 leading-snug line-clamp-2">
                              {mod.title}
                            </p>
                          </div>

                          <div className="space-y-1.5 pt-1">
                            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  mod.status === 'mastered'
                                    ? 'bg-emerald-600'
                                    : mod.status === 'in_progress'
                                    ? 'bg-blue-600'
                                    : mod.status === 'unlocked'
                                    ? 'bg-slate-400'
                                    : 'bg-slate-200'
                                }`}
                                style={{ width: `${mod.masteryPercent}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                              <span>{skillName[mod.skill]}</span>
                              <span>
                                {mod.bestBand !== null
                                  ? `Band ${mod.bestBand.toFixed(1)}`
                                  : `${mod.masteryPercent}%`}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </motion.section>

                {/* Flow Connector Between Stages */}
                {idx < visibleStages.length - 1 && (
                  <div className="flex items-center justify-center py-0.5" aria-hidden="true">
                    <div
                      className={`inline-flex items-center gap-2 text-[11px] font-mono px-2.5 py-0.5 ${
                        visibleStages[idx + 1].isUnlocked ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                      <span>
                        {visibleStages[idx + 1].isUnlocked
                          ? t('roadmap.thresholdPassed')
                          : t('roadmap.unlocksAt', { count: visibleStages[idx + 1].requiredPlanTasks })}
                      </span>
                    </div>
                  </div>
                )}
              </React.Fragment>
            ))
          )}
        </div>

        {/* Right Zone (5 cols): Interactive Topic Inspector & Practice Launcher */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20">
          <AnimatePresence mode="wait">
            <motion.div
              key={selectedModule.id}
              initial={reducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: reducedMotion ? 0 : 0.18 }}
              className="bg-white border border-slate-200 rounded-3xl p-6 space-y-5"
            >
              {/* Module Metadata Kicker */}
              <div className="space-y-2 border-b border-slate-100 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums font-semibold text-slate-600">
                    <SelectedSkillIcon className="w-3.5 h-3.5 text-[#FF4B3A]" />
                    {t('roadmap.moduleLabel', {
                      code: selectedModule.code,
                      skill: skillName[selectedModule.skill],
                    })}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${selectedStatusMeta.textClass}`}
                  >
                    <SelectedStatusIcon className="w-3.5 h-3.5" />
                    {selectedStatusMeta.label}
                  </span>
                </div>

                <h2 className="text-lg font-bold text-slate-900 leading-snug">
                  {selectedModule.title}
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {selectedModule.subtitle}
                </p>
              </div>

              {/* Metrics Strip */}
              <div className="grid grid-cols-3 gap-3 font-mono tabular-nums border-b border-slate-100 pb-4">
                <div>
                  <p className="text-[11px] font-sans text-slate-500">{t('roadmap.masteryLabel')}</p>
                  <p className="text-lg font-bold text-slate-900">{selectedModule.masteryPercent}%</p>
                </div>
                <div>
                  <p className="text-[11px] font-sans text-slate-500">{t('roadmap.bestBandLabel')}</p>
                  <p className="text-lg font-bold text-slate-900">
                    {selectedModule.bestBand !== null ? selectedModule.bestBand.toFixed(1) : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-sans text-slate-500">{t('roadmap.stageThresholdLabel')}</p>
                  <p className="text-lg font-bold text-slate-900">
                    {t('roadmap.blocksShort', { count: selectedStage.requiredPlanTasks })}
                  </p>
                </div>
              </div>

              {/* Unlock Requirement Banner if Locked */}
              {selectedModule.status === 'locked' ? (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-slate-900">
                        {t('roadmap.lockedHeading')}
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {t('roadmap.lockedProgress', {
                          summary: selectedStage.unlockRequirementSummary,
                          done: roadmap.completedPlanTasks,
                          req: selectedStage.requiredPlanTasks,
                        })}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewPlanTasks(null);
                      onNavigate('study-plan');
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl cursor-pointer"
                  >
                    <CalendarCheck className="w-3.5 h-3.5 text-[#FF4B3A]" />
                    {t('roadmap.openPlanRemaining', {
                      remaining: Math.max(0, selectedStage.requiredPlanTasks - roadmap.completedPlanTasks),
                    })}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Checklist Criteria */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-900">
                      {t('roadmap.criteriaHeading', { band: selectedModule.targetBand.toFixed(1) })}
                    </p>
                    <ul className="space-y-1.5">
                      {selectedModule.checklistTips.map((tip, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-2 text-xs text-slate-600 leading-relaxed"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Direct Matching Library Tasks / Mocks / Speaking Topics */}
                  {matchedTasks.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <p className="text-xs font-bold text-slate-900">
                        {t('roadmap.libTasksHeading')}
                      </p>
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl">
                        {matchedTasks.map((task) => (
                          <button
                            key={task.id}
                            type="button"
                            onClick={() => onStartTask(task)}
                            className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors cursor-pointer first:rounded-t-2xl last:rounded-b-2xl"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate">
                                {task.title}
                              </p>
                              <p className="text-[11px] font-mono tabular-nums text-slate-500">
                                {task.taskType} · {t('common.minutesShort', { count: task.recommendedMinutes })}
                              </p>
                            </div>
                            <Play className="w-3.5 h-3.5 text-[#FF4B3A] shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {matchedMocks.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <p className="text-xs font-bold text-slate-900">
                        {t('roadmap.libMocksHeading')}
                      </p>
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl">
                        {matchedMocks.map((mock) => (
                          <button
                            key={mock.id}
                            type="button"
                            onClick={() => onStartMock(mock)}
                            className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors cursor-pointer first:rounded-t-2xl last:rounded-b-2xl"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate">
                                {mock.title}
                              </p>
                              <p className="text-[11px] font-mono tabular-nums text-slate-500">
                                {t('roadmap.mockSummary', { mins: mock.totalMinutes })}
                              </p>
                            </div>
                            <Play className="w-3.5 h-3.5 text-[#FF4B3A] shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {matchedSpeakingTopics.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <p className="text-xs font-bold text-slate-900">
                        {t('roadmap.libSpeakingHeading')}
                      </p>
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl">
                        {matchedSpeakingTopics.map((topic) => (
                          <button
                            key={topic.id}
                            type="button"
                            onClick={() => onNavigate('speaking')}
                            className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors cursor-pointer first:rounded-t-2xl last:rounded-b-2xl"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate">
                                {topic.title}
                              </p>
                              <p className="text-[11px] font-mono tabular-nums text-slate-500">
                                {t('roadmap.speakingSummary', {
                                  part: topic.part,
                                  count: topic.questions.length,
                                })}
                              </p>
                            </div>
                            <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Primary Action CTA */}
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewPlanTasks(null);
                      onNavigate(selectedModule.targetRoute);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-xl transition-colors cursor-pointer"
                  >
                    <span>{selectedModule.ctaLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </aside>
      </div>
    </div>
  );
};
