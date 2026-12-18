import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Briefcase,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Globe,
  GraduationCap,
  Headphones,
  Loader2,
  Mic,
  PenTool,
  ShieldCheck,
  Sparkles,
  Sun,
  Sunset,
  Moon,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  AiDiagnosticAnalysis,
  AppDatabase,
  DiagnosticIntakePayload,
  DiagnosticLevelSource,
  DiagnosticPurpose,
  DiagnosticSkillKey,
  IeltsFormat,
  PreferredTimeOfDay,
  SkillBandsMap,
  UserProfile,
} from '../types/ielts';
import { authorizedFetch } from '../utils/apiFetch';
import { addDays, daysBetweenToday, roundHalfBand, toIsoDateLocal } from '../utils/localStudyPlan';

interface DiagnosticOnboardingWizardProps {
  userProfile: UserProfile;
  existingIntake?: DiagnosticIntakePayload | null;
  isRecalibration?: boolean;
  onCancel?: () => void;
  onCompleted: (payload: { db: AppDatabase; analysis: AiDiagnosticAnalysis }) => void;
}

type StepNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

const TOTAL_STEPS = 12;

const CHAPTER_DEFS: Array<{ id: 1 | 2 | 3 | 4; steps: StepNumber[] }> = [
  { id: 1, steps: [1, 2, 3] },
  { id: 2, steps: [4, 5] },
  { id: 3, steps: [6, 7, 8] },
  { id: 4, steps: [9, 10, 11, 12] },
];

const PURPOSE_DEFS: Array<{
  id: DiagnosticPurpose;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'university', icon: GraduationCap },
  { id: 'immigration', icon: Globe },
  { id: 'career', icon: Briefcase },
  { id: 'personal', icon: Compass },
];

const TIME_OF_DAY_DEFS: Array<{
  id: PreferredTimeOfDay;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'morning', icon: Sun },
  { id: 'afternoon', icon: Clock },
  { id: 'evening', icon: Moon },
  { id: 'flexible', icon: Sunset },
];

const LEVEL_SOURCE_IDS: DiagnosticLevelSource[] = [
  'mini_diagnostic',
  'mock_test',
  'official_ielts',
  'self_estimate',
];

const WEEK_DAY_IDS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

const BAND_CURRENT_OPTIONS = [4.0, 4.5, 5.0, 5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5];
const BAND_TARGET_OPTIONS = [5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0];
const DAILY_MINUTE_VALUES = [30, 45, 60, 90, 120, 150] as const;

const SKILL_META: Array<{
  key: DiagnosticSkillKey;
  label: string;
  short: 'L' | 'R' | 'W' | 'S';
  icon: React.ComponentType<{ className?: string }>;
  barColor: string;
}> = [
  { key: 'listening', label: 'Listening', short: 'L', icon: Headphones, barColor: 'bg-sky-600' },
  { key: 'reading', label: 'Reading', short: 'R', icon: BookOpen, barColor: 'bg-emerald-600' },
  { key: 'writing', label: 'Writing', short: 'W', icon: PenTool, barColor: 'bg-blue-700' },
  { key: 'speaking', label: 'Speaking', short: 'S', icon: Mic, barColor: 'bg-[#FF4B3A]' },
];

const GRAMMAR_OPTIONS = ['it rained', 'raining', 'of raining', 'to rain'];
const VOCAB_OPTIONS = ['make down', 'do away', 'mitigate', 'decline'];
const STRATEGY_OPTIONS = [
  'In 2000, solar energy was 12%, while coal stood at 54%, and in 2020 they changed to 38% and 29%.',
  'Overall, renewable energy consumption rose steadily over the period, whereas reliance on fossil fuels declined noticeably.',
  'Nowadays, energy is a very controversial topic for many governments around the world.',
];

const STAGE_EASE = [0.16, 1, 0.3, 1] as const;

const stepVariants = {
  enter: (dir: number) => ({
    opacity: 0,
    x: dir >= 0 ? 32 : -32,
    scale: 0.985,
  }),
  center: {
    opacity: 1,
    x: 0,
    scale: 1,
    transition: {
      duration: 0.32,
      ease: STAGE_EASE,
    },
  },
  exit: (dir: number) => ({
    opacity: 0,
    x: dir >= 0 ? -32 : 32,
    scale: 0.985,
    transition: {
      duration: 0.2,
      ease: STAGE_EASE,
    },
  }),
};

const cardListVariants = {
  hidden: {},
  show: {
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.04,
    },
  },
};

const cardItemVariants = {
  hidden: { opacity: 0, y: 12 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.28, ease: STAGE_EASE },
  },
};

export const DiagnosticOnboardingWizard: React.FC<DiagnosticOnboardingWizardProps> = ({
  userProfile,
  existingIntake,
  isRecalibration = false,
  onCancel,
  onCompleted,
}) => {
  const { t } = useTranslation();

  const chapters = useMemo(
    () =>
      CHAPTER_DEFS.map((c) => ({
        ...c,
        label: t(`diagnostic.chapters.${c.id}`),
      })),
    [t]
  );

  const purposes = useMemo(
    () =>
      PURPOSE_DEFS.map((p) => ({
        ...p,
        label: t(`diagnostic.purposesFull.${p.id}.label`),
        sub: t(`diagnostic.purposesFull.${p.id}.sub`),
        typicalTarget: t(`diagnostic.purposesFull.${p.id}.typicalTarget`),
      })),
    [t]
  );

  const timeOfDayOptions = useMemo(
    () =>
      TIME_OF_DAY_DEFS.map((o) => ({
        ...o,
        label: t(`diagnostic.timeOfDay.${o.id}.label`),
        sub: t(`diagnostic.timeOfDay.${o.id}.sub`),
      })),
    [t]
  );

  const levelSources = useMemo(
    () =>
      LEVEL_SOURCE_IDS.map((id) => ({
        id,
        label: t(`diagnostic.levelSourcesFull.${id}.label`),
        desc: t(`diagnostic.levelSourcesFull.${id}.desc`),
        precisionLabel: t(`diagnostic.levelSourcesFull.${id}.precisionLabel`),
      })),
    [t]
  );

  const weekDays = useMemo(
    () =>
      WEEK_DAY_IDS.map((id) => ({
        id,
        label: t(`studyPlan.weekdaysShort.${id}`),
      })),
    [t]
  );

  const dailyMinuteOptions = useMemo(
    () =>
      DAILY_MINUTE_VALUES.map((mins) => ({
        mins,
        tag: t(`diagnostic.dailyTags.${mins}`),
      })),
    [t]
  );

  const weaknessOptions = useMemo(() => {
    const raw = t('diagnostic.weaknessList', { returnObjects: true });
    return Array.isArray(raw) ? (raw as string[]) : [];
  }, [t]);

  const [step, setStep] = useState<StepNumber>(1);
  const [direction, setDirection] = useState<number>(1);
  const [highestVisited, setHighestVisited] = useState<StepNumber>(1);

  // Core intake states
  const [learnerName, setLearnerName] = useState(
    existingIntake?.learnerName || userProfile.name || ''
  );
  const [format, setFormat] = useState<IeltsFormat>(
    existingIntake?.format || userProfile.format || 'academic'
  );
  const [purpose, setPurpose] = useState<DiagnosticPurpose>(
    existingIntake?.purpose || 'university'
  );
  const [examDate, setExamDate] = useState(() => {
    const candidate = existingIntake?.examDate || userProfile.examDate;
    if (candidate && /^\d{4}-\d{2}-\d{2}$/.test(candidate) && daysBetweenToday(candidate) >= 2) {
      return candidate;
    }
    return toIsoDateLocal(addDays(new Date(), 45));
  });
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState<number>(
    existingIntake?.dailyGoalMinutes || userProfile.dailyGoalMinutes || 60
  );
  const [preferredTimeOfDay, setPreferredTimeOfDay] = useState<PreferredTimeOfDay>(
    existingIntake?.preferredTimeOfDay || 'evening'
  );
  const [restDays, setRestDays] = useState<string[]>(
    existingIntake?.restDays || userProfile.restDays || ['Sunday']
  );
  const [taperDaysBeforeExam, setTaperDaysBeforeExam] = useState<2 | 3>(
    existingIntake?.taperDaysBeforeExam || userProfile.taperDaysBeforeExam || 2
  );

  const [levelSource, setLevelSource] = useState<DiagnosticLevelSource>(
    existingIntake?.levelSource || 'mini_diagnostic'
  );
  const [skillBands, setSkillBands] = useState<SkillBandsMap>(
    existingIntake?.skillBands ??
      userProfile.skillBands ?? {
        listening: userProfile.currentBand || 6.0,
        reading: userProfile.currentBand || 6.0,
        writing: userProfile.currentBand || 6.0,
        speaking: userProfile.currentBand || 6.0,
      }
  );
  const [targetBand, setTargetBand] = useState<number>(
    existingIntake?.targetBand || userProfile.targetBand || 7.5
  );
  const [customMinimumsOpen, setCustomMinimumsOpen] = useState<boolean>(false);
  const [targetSkillMinimums, setTargetSkillMinimums] = useState<SkillBandsMap>(
    existingIntake?.targetSkillMinimums ??
      userProfile.targetSkillMinimums ?? {
        listening: userProfile.targetBand || 7.5,
        reading: userProfile.targetBand || 7.5,
        writing: userProfile.targetBand || 7.5,
        speaking: userProfile.targetBand || 7.5,
      }
  );

  // Calibrated 3-question mini diagnostic (backend matches: Q1=1, Q2=2, Q3=1)
  const [grammarChoiceIndex, setGrammarChoiceIndex] = useState<number | undefined>(
    existingIntake?.miniDiagnostic?.grammarChoiceIndex
  );
  const [vocabChoiceIndex, setVocabChoiceIndex] = useState<number | undefined>(
    existingIntake?.miniDiagnostic?.vocabChoiceIndex
  );
  const [strategyChoiceIndex, setStrategyChoiceIndex] = useState<number | undefined>(
    existingIntake?.miniDiagnostic?.strategyChoiceIndex
  );
  const [speakingConfidenceLevel, setSpeakingConfidenceLevel] = useState<'low' | 'moderate' | 'high'>(
    existingIntake?.miniDiagnostic?.speakingConfidenceLevel || 'moderate'
  );
  const [readingSpeedComfort, setReadingSpeedComfort] = useState<
    'struggle_time' | 'moderate' | 'comfortable'
  >(existingIntake?.miniDiagnostic?.readingSpeedComfort || 'moderate');
  const [writingSampleText, setWritingSampleText] = useState(
    existingIntake?.miniDiagnostic?.writingSampleText || ''
  );
  const [weaknesses, setWeaknesses] = useState<string[]>(existingIntake?.weaknesses || []);

  // Submission / Analyzing Choreography
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeStepIndex, setAnalyzeStepIndex] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentOverallBand = useMemo(
    () =>
      roundHalfBand(
        (skillBands.listening + skillBands.reading + skillBands.writing + skillBands.speaking) / 4
      ),
    [skillBands]
  );

  const daysRemaining = useMemo(() => daysBetweenToday(examDate), [examDate]);
  const activeStudyDaysEstimate = useMemo(() => {
    const weeklyActiveRatio = Math.max(3, 7 - restDays.length) / 7;
    return Math.max(1, Math.round((daysRemaining - taperDaysBeforeExam) * weeklyActiveRatio));
  }, [daysRemaining, restDays.length, taperDaysBeforeExam]);
  const totalBudgetHours = useMemo(
    () => Math.max(1, Math.round((activeStudyDaysEstimate * dailyGoalMinutes) / 60)),
    [activeStudyDaysEstimate, dailyGoalMinutes]
  );

  const bandGap = useMemo(
    () => Math.max(0, Number((targetBand - currentOverallBand).toFixed(1))),
    [targetBand, currentOverallBand]
  );

  const liveMinutePreview = useMemo(() => {
    const gaps = {
      listening: Math.max(0.25, (customMinimumsOpen ? targetSkillMinimums.listening : targetBand) - skillBands.listening),
      reading: Math.max(0.25, (customMinimumsOpen ? targetSkillMinimums.reading : targetBand) - skillBands.reading),
      writing: Math.max(0.5, ((customMinimumsOpen ? targetSkillMinimums.writing : targetBand) - skillBands.writing) * 1.25),
      speaking: Math.max(0.5, ((customMinimumsOpen ? targetSkillMinimums.speaking : targetBand) - skillBands.speaking) * 1.2),
    };
    const sum = gaps.listening + gaps.reading + gaps.writing + gaps.speaking;
    const l = Math.max(10, Math.round((dailyGoalMinutes * gaps.listening) / sum));
    const r = Math.max(10, Math.round((dailyGoalMinutes * gaps.reading) / sum));
    const w = Math.max(10, Math.round((dailyGoalMinutes * gaps.writing) / sum));
    const s = Math.max(10, dailyGoalMinutes - l - r - w);
    return { listening: l, reading: r, writing: w, speaking: s };
  }, [dailyGoalMinutes, skillBands, targetBand, targetSkillMinimums, customMinimumsOpen]);

  const currentChapter = useMemo(
    () => chapters.find((c) => c.steps.includes(step)) ?? chapters[0],
    [chapters, step]
  );

  const goToStep = (next: StepNumber) => {
    if (analyzing || next === step) return;
    setDirection(next > step ? 1 : -1);
    setStep(next);
    setHighestVisited((prev) => (next > prev ? next : prev));
  };

  const goNext = () => {
    if (step < TOTAL_STEPS) {
      goToStep((step + 1) as StepNumber);
    }
  };

  const goBack = () => {
    if (step > 1) {
      goToStep((step - 1) as StepNumber);
    }
  };

  // Keyboard shortcuts: Enter for Next (outside textarea), 1-4 for mini-quiz options
  useEffect(() => {
    if (analyzing) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target?.tagName === 'TEXTAREA' ||
        (target?.tagName === 'INPUT' && (target as HTMLInputElement).type === 'text');

      if (!isTextInput && (step === 9 || step === 10 || step === 11)) {
        const num = Number(e.key);
        if (num >= 1 && num <= 4) {
          if (step === 9 && num <= GRAMMAR_OPTIONS.length) {
            setGrammarChoiceIndex(num - 1);
          } else if (step === 10 && num <= VOCAB_OPTIONS.length) {
            setVocabChoiceIndex(num - 1);
          } else if (step === 11 && num <= STRATEGY_OPTIONS.length) {
            setStrategyChoiceIndex(num - 1);
          }
        }
      }

      if (e.key === 'Enter' && target?.tagName !== 'TEXTAREA' && target?.tagName !== 'BUTTON') {
        if (step < TOTAL_STEPS) {
          e.preventDefault();
          goNext();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [step, analyzing]);

  const toggleRestDay = (id: string) => {
    setRestDays((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : prev.length < 4 ? [...prev, id] : prev
    );
  };

  const toggleWeakness = (w: string) => {
    setWeaknesses((prev) => (prev.includes(w) ? prev.filter((x) => x !== w) : [...prev, w]));
  };

  const handleOverallPreset = (band: number) => {
    setSkillBands({ listening: band, reading: band, writing: band, speaking: band });
    if (targetBand < band) {
      setTargetBand(Math.min(9.0, band + 0.5));
    }
  };

  const handleTargetOverallChange = (nextTarget: number) => {
    setTargetBand(nextTarget);
    if (!customMinimumsOpen) {
      setTargetSkillMinimums({
        listening: nextTarget,
        reading: nextTarget,
        writing: nextTarget,
        speaking: nextTarget,
      });
    }
  };

  const handleRunDiagnosticAndPlan = async () => {
    setErrorMsg(null);
    setAnalyzing(true);
    setAnalyzeStepIndex(0);

    const t1 = window.setTimeout(() => setAnalyzeStepIndex(1), 950);
    const t2 = window.setTimeout(() => setAnalyzeStepIndex(2), 2050);
    const t3 = window.setTimeout(() => setAnalyzeStepIndex(3), 3200);

    try {
      const payload: DiagnosticIntakePayload = {
        learnerName: learnerName.trim() || userProfile.name || t('diagnostic.sidebar.candidateDefault'),
        format,
        purpose,
        examDate,
        dailyGoalMinutes,
        preferredTimeOfDay,
        taperDaysBeforeExam,
        restDays,
        currentOverallBand,
        skillBands,
        targetBand,
        targetSkillMinimums: customMinimumsOpen
          ? targetSkillMinimums
          : {
              listening: targetBand,
              reading: targetBand,
              writing: targetBand,
              speaking: targetBand,
            },
        levelSource,
        weaknesses,
        miniDiagnostic: {
          grammarChoiceIndex,
          vocabChoiceIndex,
          strategyChoiceIndex,
          writingSampleText: writingSampleText.trim() || undefined,
          speakingConfidenceLevel,
          readingSpeedComfort,
        },
      };

      const res = await authorizedFetch('/api/diagnostic/analyze-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        db?: AppDatabase;
        analysis?: AiDiagnosticAnalysis;
        error?: string;
      };
      if (!res.ok || !data.db || !data.analysis) {
        throw new Error(data.error || t('diagnostic.analyzeErrDefault'));
      }

      onCompleted({ db: data.db, analysis: data.analysis });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : t('diagnostic.analyzeErrFallback')
      );
      setAnalyzing(false);
    } finally {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    }
  };

  const progressPercent = Math.round((step / TOTAL_STEPS) * 100);
  const horizonCategory =
    daysRemaining <= 21
      ? { label: t('diagnostic.steps.s3horizonSprint'), tone: 'text-[var(--color-action-text)]' }
      : daysRemaining <= 50
      ? { label: t('diagnostic.steps.s3horizonBalanced'), tone: 'text-blue-700' }
      : daysRemaining <= 100
      ? { label: t('diagnostic.steps.s3horizonOptimal'), tone: 'text-emerald-700' }
      : { label: t('diagnostic.steps.s3horizonMarathon'), tone: 'text-slate-800' };

  const selectedPurposeObj = purposes.find((p) => p.id === purpose) ?? purposes[0];

  const analyzeStages = useMemo(() => {
    const raw = t('diagnostic.analyzeStages', { returnObjects: true });
    return Array.isArray(raw) ? (raw as string[]) : [];
  }, [t]);

  const writingWordsCount = useMemo(
    () => writingSampleText.trim().split(/\s+/).filter(Boolean).length,
    [writingSampleText]
  );

  return (
    <MotionConfig reducedMotion={userProfile.reducedMotion ? 'always' : 'user'}>
      <div className="w-full max-w-[1140px] mx-auto py-2 sm:py-5">
        <div className="bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden">
          {/* Top Chapter Progress Header */}
          <div className="hero-pastel-mesh px-5 py-5 sm:px-8 border-b border-slate-200/80 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-700">
                <GraduationCap className="w-4 h-4 text-[#FF4B3A]" />
                <span>
                  {isRecalibration
                    ? t('diagnostic.recalibHeader')
                    : t('diagnostic.initHeader')}
                </span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {String(step).padStart(2, '0')} / {TOTAL_STEPS}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <span className="hidden sm:inline text-xs text-slate-600">
                  {t('diagnostic.sectionOf4', { current: currentChapter.id, label: currentChapter.label })}
                </span>
                {isRecalibration && onCancel && !analyzing && (
                  <button
                    type="button"
                    onClick={onCancel}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white/80 hover:bg-white border border-white rounded-xl cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <X className="w-3.5 h-3.5" />
                    {t('common.close')}
                  </button>
                )}
              </div>
            </div>

            {/* Smooth Segmented Chapter Rail + Continuous Spring Bar */}
            <div className="space-y-2">
              <div className="h-1.5 w-full bg-slate-200/80 rounded-full overflow-hidden">
                <motion.div
                  className="h-full bg-[#FF4B3A] rounded-full"
                  initial={false}
                  animate={{ width: `${progressPercent}%` }}
                  transition={{ type: 'spring', stiffness: 260, damping: 28 }}
                />
              </div>

              <div className="grid grid-cols-4 gap-2 pt-1">
                {chapters.map((chap) => {
                  const firstStep = chap.steps[0];
                  const isActive = currentChapter.id === chap.id;
                  const isDone = chap.steps[chap.steps.length - 1] < step;
                  const canJump = !analyzing && (firstStep <= highestVisited || isRecalibration);
                  return (
                    <button
                      key={chap.id}
                      type="button"
                      disabled={!canJump}
                      onClick={() => canJump && goToStep(firstStep)}
                      className={`text-left py-1.5 px-2.5 rounded-xl transition-colors flex items-center justify-between gap-2 ${
                        isActive
                          ? 'bg-white/90 text-slate-900 shadow-xs'
                          : isDone
                          ? 'text-slate-700 hover:bg-white/60 cursor-pointer'
                          : canJump
                          ? 'text-slate-600 hover:bg-white/50 cursor-pointer'
                          : 'text-slate-400 cursor-default'
                      }`}
                    >
                      <span className="text-[11px] sm:text-xs font-semibold truncate">
                        0{chap.id}. {chap.label}
                      </span>
                      {isDone && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Main 2-Zone Body: Focused Single-Decision Stage (Left) + Live Evolving Passport (Right) */}
          {analyzing ? (
            <div className="p-8 sm:p-14 flex flex-col items-center justify-center min-h-[480px]">
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.35, ease: STAGE_EASE }}
                className="max-w-lg w-full space-y-8 text-center"
              >
                {/* Animated Concentric Diagnostic Gauge */}
                <div className="relative w-28 h-28 mx-auto flex items-center justify-center">
                  <svg className="w-28 h-28 -rotate-90" viewBox="0 0 112 112" aria-hidden="true">
                    <circle
                      cx="56"
                      cy="56"
                      r="46"
                      fill="none"
                      stroke="#E2E8F0"
                      strokeWidth="6"
                    />
                    <motion.circle
                      cx="56"
                      cy="56"
                      r="46"
                      fill="none"
                      stroke="#FF4B3A"
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={289}
                      initial={{ strokeDashoffset: 250 }}
                      animate={{ strokeDashoffset: Math.max(24, 240 - analyzeStepIndex * 65) }}
                      transition={{ duration: 0.7, ease: STAGE_EASE }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <Loader2 className="w-6 h-6 text-[#FF4B3A] animate-spin" />
                    <span className="text-[11px] font-mono tabular-nums font-bold text-slate-800 mt-1">
                      {Math.min(96, 28 + analyzeStepIndex * 22)}%
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <h2 className="text-2xl font-bold text-slate-900 text-balance">
                    {t('diagnostic.analyzingTitle')}
                  </h2>
                  <p className="text-sm text-slate-600 font-mono tabular-nums">
                    {t('diagnostic.analyzingMeta', {
                      current: currentOverallBand.toFixed(1),
                      target: targetBand.toFixed(1),
                      days: daysRemaining,
                      hours: totalBudgetHours,
                    })}
                  </p>
                </div>

                <div className="space-y-2.5 text-left bg-slate-50 border border-slate-200/80 rounded-2xl p-4 sm:p-5">
                  {analyzeStages.map((stageLabel, idx) => {
                    const isDone = idx < analyzeStepIndex;
                    const isCurrent = idx === analyzeStepIndex;
                    return (
                      <motion.div
                        key={stageLabel}
                        initial={{ opacity: 0.45 }}
                        animate={{ opacity: isDone || isCurrent ? 1 : 0.45 }}
                        className="flex items-center gap-3 py-1.5"
                      >
                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                            isDone
                              ? 'bg-emerald-600 text-white'
                              : isCurrent
                              ? 'bg-[#FF4B3A] text-white'
                              : 'bg-slate-200 text-slate-500'
                          }`}
                        >
                          {isDone ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <span className="text-[11px] font-mono tabular-nums font-bold">
                              {idx + 1}
                            </span>
                          )}
                        </div>
                        <span
                          className={`text-xs sm:text-sm ${
                            isCurrent
                              ? 'font-semibold text-slate-900'
                              : isDone
                              ? 'text-slate-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {stageLabel}
                        </span>
                      </motion.div>
                    );
                  })}
                </div>
              </motion.div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
              {/* Left / Primary Stage: 1 Question at a Time */}
              <div className="lg:col-span-8 p-6 sm:p-8 lg:p-10 flex flex-col justify-between min-h-[500px]">
                <AnimatePresence mode="wait" custom={direction}>
                  <motion.div
                    key={step}
                    custom={direction}
                    variants={stepVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    className="space-y-7"
                  >
                    {/* STEP 1: NAME & IELTS FORMAT */}
                    {step === 1 && (
                      <>
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-500">
                            {t('diagnostic.steps.s1kicker')}
                          </p>
                          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
                            {t('diagnostic.steps.s1title')}
                          </h1>
                          <p className="text-sm text-slate-600 leading-relaxed">
                            {t('diagnostic.steps.s1sub')}
                          </p>
                        </div>

                        <div className="space-y-2">
                          <label htmlFor="diag-name" className="text-xs font-bold text-slate-700 block">
                            {t('diagnostic.steps.s1nameLabel')}
                          </label>
                          <input
                            id="diag-name"
                            type="text"
                            value={learnerName}
                            onChange={(e) => setLearnerName(e.target.value)}
                            placeholder={t('diagnostic.steps.s1namePlaceholder')}
                            className="w-full px-4 py-3.5 text-base font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-2xl focus:outline-none focus:border-slate-900 transition-colors"
                          />
                        </div>

                        <div className="space-y-2.5">
                          <span className="text-xs font-bold text-slate-700 block">
                            {t('diagnostic.steps.s1formatLabel')}
                          </span>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            {(
                              [
                                {
                                  id: 'academic',
                                  title: 'IELTS Academic',
                                  desc: t('diagnostic.steps.s1acadDesc'),
                                  icon: GraduationCap,
                                },
                                {
                                  id: 'general',
                                  title: 'IELTS General Training',
                                  desc: t('diagnostic.steps.s1genDesc'),
                                  icon: Globe,
                                },
                              ] as const
                            ).map((item) => {
                              const Icon = item.icon;
                              const selected = format === item.id;
                              return (
                                <motion.button
                                  key={item.id}
                                  type="button"
                                  whileTap={{ scale: 0.985 }}
                                  onClick={() => setFormat(item.id)}
                                  className={`relative p-5 rounded-2xl border text-left transition-colors cursor-pointer ${
                                    selected
                                      ? 'border-[#FF4B3A] bg-red-50/35'
                                      : 'border-slate-200 bg-white hover:border-slate-300'
                                  }`}
                                >
                                  {selected && (
                                    <motion.div
                                      layoutId="format-active-ring"
                                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                      className="absolute inset-0 rounded-2xl ring-2 ring-[#FF4B3A] pointer-events-none"
                                    />
                                  )}
                                  <div className="flex items-start justify-between gap-3">
                                    <div
                                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                                        selected
                                          ? 'bg-[#FF4B3A] text-white'
                                          : 'bg-slate-100 text-slate-700'
                                      }`}
                                    >
                                      <Icon className="w-5 h-5" />
                                    </div>
                                    <div
                                      className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors ${
                                        selected
                                          ? 'bg-[#FF4B3A] border-[#FF4B3A] text-white'
                                          : 'border-slate-300'
                                      }`}
                                    >
                                      {selected && <Check className="w-3 h-3" />}
                                    </div>
                                  </div>
                                  <h3 className="text-base font-bold text-slate-900 mt-4">
                                    {item.title}
                                  </h3>
                                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                                    {item.desc}
                                  </p>
                                </motion.button>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    )}

                    {/* STEP 2: PRIMARY GOAL / PURPOSE */}
                    {step === 2 && (
                      <>
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-500">
                            {t('diagnostic.steps.s2kicker')}
                          </p>
                          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
                            {t('diagnostic.steps.s2title')}
                          </h1>
                          <p className="text-sm text-slate-600 leading-relaxed">
                            {t('diagnostic.steps.s2sub')}
                          </p>
                        </div>

                        <motion.div
                          variants={cardListVariants}
                          initial="hidden"
                          animate="show"
                          className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
                        >
                          {purposes.map((p) => {
                            const Icon = p.icon;
                            const selected = purpose === p.id;
                            return (
                              <motion.button
                                key={p.id}
                                variants={cardItemVariants}
                                whileHover={{ y: -2 }}
                                whileTap={{ scale: 0.985 }}
                                type="button"
                                onClick={() => setPurpose(p.id)}
                                className={`relative p-5 rounded-2xl border text-left transition-colors cursor-pointer ${
                                  selected
                                    ? 'border-[#FF4B3A] bg-red-50/35'
                                    : 'border-slate-200 bg-white hover:border-slate-300'
                                }`}
                              >
                                {selected && (
                                  <motion.div
                                    layoutId="purpose-active-ring"
                                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                    className="absolute inset-0 rounded-2xl ring-2 ring-[#FF4B3A] pointer-events-none"
                                  />
                                )}
                                <div className="flex items-start justify-between gap-3">
                                  <div
                                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                                      selected
                                        ? 'bg-[#FF4B3A] text-white'
                                        : 'bg-slate-100 text-slate-700'
                                    }`}
                                  >
                                    <Icon className="w-5 h-5" />
                                  </div>
                                  {selected && (
                                    <CheckCircle2 className="w-5 h-5 text-[#FF4B3A] shrink-0" />
                                  )}
                                </div>
                                <h3 className="text-base font-bold text-slate-900 mt-4">
                                  {p.label}
                                </h3>
                                <p className="text-xs text-slate-600 mt-1">{p.sub}</p>
                                <p className="text-[11px] font-semibold text-blue-700 mt-3">
                                  {p.typicalTarget}
                                </p>
                              </motion.button>
                            );
                          })}
                        </motion.div>
                      </>
                    )}

                    {/* STEP 3: EXAM DATE & PREPARATION HORIZON */}
                    {step === 3 && (
                      <>
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-500">
                            {t('diagnostic.steps.s3kicker')}
                          </p>
                          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
                            {t('diagnostic.steps.s3title')}
                          </h1>
                          <p className="text-sm text-slate-600 leading-relaxed">
                            {t('diagnostic.steps.s3sub')}
                          </p>
                        </div>

                        <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-5">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div>
                              <span className="text-xs font-semibold text-slate-500 block">
                                {t('diagnostic.steps.s3leftLabel')}
                              </span>
                              <motion.div
                                key={daysRemaining}
                                initial={{ opacity: 0.6, y: 4 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.22 }}
                                className="flex items-baseline gap-2.5 mt-1"
                              >
                                <span className="text-4xl font-bold font-mono tabular-nums text-slate-900">
                                  {daysRemaining}
                                </span>
                                <span className="text-sm font-semibold text-slate-600">
                                  {t('diagnostic.steps.s3weeksCount', {
                                    weeks: Math.max(1, Math.round(daysRemaining / 7)),
                                  })}
                                </span>
                              </motion.div>
                            </div>
                            <div className="text-left sm:text-right">
                              <span className="text-xs text-slate-500 block">
                                {t('diagnostic.steps.s3paceModeLabel')}
                              </span>
                              <span className={`text-sm font-bold ${horizonCategory.tone}`}>
                                {horizonCategory.label}
                              </span>
                            </div>
                          </div>

                          {/* Horizon Visual Scale */}
                          <div className="space-y-2">
                            <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                              <motion.div
                                className="h-full bg-blue-700 rounded-full"
                                initial={false}
                                animate={{
                                  width: `${Math.min(100, Math.max(8, Math.round((daysRemaining / 180) * 100)))}%`,
                                }}
                                transition={{ type: 'spring', stiffness: 260, damping: 28 }}
                              />
                            </div>
                            <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
                              <span>{t('diagnostic.steps.s3today')}</span>
                              <span>{t('diagnostic.steps.s3d30')}</span>
                              <span>{t('diagnostic.steps.s3d90')}</span>
                              <span>{t('diagnostic.steps.s3d180')}</span>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end pt-2">
                            <div className="sm:col-span-5 space-y-1.5">
                              <label htmlFor="diag-exam-date" className="text-xs font-bold text-slate-700 block">
                                {t('diagnostic.steps.s3pickDate')}
                              </label>
                              <input
                                id="diag-exam-date"
                                type="date"
                                min={toIsoDateLocal(addDays(new Date(), 2))}
                                value={examDate}
                                onChange={(e) => {
                                  if (e.target.value) setExamDate(e.target.value);
                                }}
                                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-900"
                              />
                            </div>

                            <div className="sm:col-span-7 space-y-1.5">
                              <span className="text-xs font-bold text-slate-700 block">
                                {t('diagnostic.steps.s3quickHorizon')}
                              </span>
                              <div className="grid grid-cols-5 gap-1.5">
                                {[14, 30, 60, 90, 180].map((d) => {
                                  const targetIso = toIsoDateLocal(addDays(new Date(), d));
                                  const isPreset = Math.abs(daysRemaining - d) <= 1;
                                  return (
                                    <button
                                      key={d}
                                      type="button"
                                      onClick={() => setExamDate(targetIso)}
                                      className={`py-2.5 text-xs font-mono tabular-nums font-bold rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
                                        isPreset
                                          ? 'bg-slate-900 text-white border-slate-900'
                                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                                      }`}
                                    >
                                      {t('diagnostic.steps.s3dayChip', { days: d })}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </div>
                      </>
                    )}

                    {/* STEP 4: DAILY MINUTES BUDGET */}
                    {step === 4 && (
                      <>
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-500">
                            {t('diagnostic.steps.s4kicker')}
                          </p>
                          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
                            {t('diagnostic.steps.s4title')}
                          </h1>
                          <p className="text-sm text-slate-600 leading-relaxed">
                            {t('diagnostic.steps.s4sub')}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                          {dailyMinuteOptions.map((opt) => {
                            const selected = dailyGoalMinutes === opt.mins;
                            return (
                              <motion.button
                                key={opt.mins}
                                whileHover={{ y: -2 }}
                                whileTap={{ scale: 0.98 }}
                                type="button"
                                onClick={() => setDailyGoalMinutes(opt.mins)}
                                className={`relative p-4 rounded-2xl border text-left transition-colors cursor-pointer ${
                                  selected
                                    ? 'border-[#FF4B3A] bg-red-50/35'
                                    : 'border-slate-200 bg-white hover:border-slate-300'
                                }`}
                              >
                                {selected && (
                                  <motion.div
                                    layoutId="minutes-active-ring"
                                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                    className="absolute inset-0 rounded-2xl ring-2 ring-[#FF4B3A] pointer-events-none"
                                  />
                                )}
                                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                                  {opt.mins} <span className="text-xs font-sans font-semibold text-slate-500">{t('diagnostic.steps.s4minsPerDay')}</span>
                                </div>
                                <div className={`text-xs font-semibold mt-1.5 ${selected ? 'text-[var(--color-action-text)]' : 'text-slate-500'}`}>
                                  {opt.tag}
                                </div>
                              </motion.button>
                            );
                          })}
                        </div>

                        {/* Live Budget Visualization */}
                        <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-5 space-y-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-800">
                              {t('diagnostic.steps.s4fundLabel')}
                            </span>
                            <span className="text-base font-bold font-mono tabular-nums text-blue-700">
                              {t('diagnostic.steps.s4fundHours', {
                                hours: totalBudgetHours,
                                days: activeStudyDaysEstimate,
                              })}
                            </span>
                          </div>

                          <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-200">
                            {SKILL_META.map((s) => {
                              const pct = Math.round((liveMinutePreview[s.key] / dailyGoalMinutes) * 100);
                              return (
                                <motion.div
                                  key={s.key}
                                  initial={false}
                                  animate={{ width: `${pct}%` }}
                                  transition={{ type: 'spring', stiffness: 240, damping: 28 }}
                                  className={`${s.barColor} h-full`}
                                  title={t('diagnostic.steps.s4skillMinDay', {
                                    label: s.label,
                                    mins: liveMinutePreview[s.key],
                                  })}
                                />
                              );
                            })}
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                            {SKILL_META.map((s) => (
                              <div key={s.key} className="flex items-center gap-2 text-slate-700">
                                <span className={`w-2.5 h-2.5 rounded-sm ${s.barColor} shrink-0`} />
                                <span className="font-medium">{s.label}</span>
                                <span className="font-mono tabular-nums font-bold text-slate-900 ml-auto">
                                  {t('common.minutesShort', { count: liveMinutePreview[s.key] })}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </>
                    )}

                    {/* STEP 5: STUDY RHYTHM (TIME OF DAY, REST DAYS, TAPER) */}
                    {step === 5 && (
                      <>
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-500">
                            {t('diagnostic.steps.s5kicker')}
                          </p>
                          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
                            {t('diagnostic.steps.s5title')}
                          </h1>
                          <p className="text-sm text-slate-600 leading-relaxed">
                            {t('diagnostic.steps.s5sub')}
                          </p>
                        </div>

                        <div className="space-y-6">
                          {/* Preferred Time of Day */}
                          <div className="space-y-2.5">
                            <span className="text-xs font-bold text-slate-700 block">
                              {t('diagnostic.steps.s5whenLabel')}
                            </span>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                              {timeOfDayOptions.map((opt) => {
                                const Icon = opt.icon;
                                const selected = preferredTimeOfDay === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setPreferredTimeOfDay(opt.id)}
                                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                                      selected
                                        ? 'border-slate-900 bg-slate-900 text-white'
                                        : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
                                    }`}
                                  >
                                    <Icon className={`w-4 h-4 mb-2 ${selected ? 'text-[#FF4B3A]' : 'text-slate-500'}`} />
                                    <div className="text-xs font-bold">{opt.label}</div>
                                    <div className={`text-[11px] mt-0.5 ${selected ? 'text-slate-300' : 'text-slate-500'}`}>
                                      {opt.sub}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Light Recovery Days */}
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-slate-700">
                                {t('diagnostic.steps.s5restLabel')}
                              </span>
                              <span className="text-xs font-mono tabular-nums text-slate-500">
                                {t('diagnostic.steps.s5restSelected', { count: restDays.length })}
                              </span>
                            </div>
                            <div className="grid grid-cols-7 gap-2">
                              {weekDays.map((w) => {
                                const active = restDays.includes(w.id);
                                return (
                                  <motion.button
                                    key={w.id}
                                    whileTap={{ scale: 0.94 }}
                                    type="button"
                                    onClick={() => toggleRestDay(w.id)}
                                    className={`py-3 text-xs font-bold rounded-xl border transition-colors cursor-pointer ${
                                      active
                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                                    }`}
                                  >
                                    {w.label}
                                  </motion.button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Pre-exam Taper */}
                          <div className="space-y-2.5">
                            <span className="text-xs font-bold text-slate-700 block">
                              {t('diagnostic.steps.s5taperLabel')}
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {([
                                { days: 2 as const, title: t('diagnostic.steps.s5taper2Title'), desc: t('diagnostic.steps.s5taper2Desc') },
                                { days: 3 as const, title: t('diagnostic.steps.s5taper3Title'), desc: t('diagnostic.steps.s5taper3Desc') },
                              ]).map((opt) => {
                                const active = taperDaysBeforeExam === opt.days;
                                return (
                                  <button
                                    key={opt.days}
                                    type="button"
                                    onClick={() => setTaperDaysBeforeExam(opt.days)}
                                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                                      active
                                        ? 'border-blue-700 bg-blue-50/40 ring-1 ring-blue-700'
                                        : 'border-slate-200 bg-white hover:border-slate-300'
                                    }`}
                                  >
                                    <div className="text-xs font-bold text-slate-900">{opt.title}</div>
                                    <div className="text-[11px] text-slate-600 mt-1">{opt.desc}</div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </>
                    )}

                    {/* STEP 6: LEVEL SOURCE */}
                    {step === 6 && (
                      <>
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-500">
                            {t('diagnostic.steps.s6kicker')}
                          </p>
                          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
                            {t('diagnostic.steps.s6title')}
                          </h1>
                          <p className="text-sm text-slate-600 leading-relaxed">
                            {t('diagnostic.steps.s6sub')}
                          </p>
                        </div>

                        <motion.div
                          variants={cardListVariants}
                          initial="hidden"
                          animate="show"
                          className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
                        >
                          {levelSources.map((src) => {
                            const selected = levelSource === src.id;
                            return (
                              <motion.button
                                key={src.id}
                                variants={cardItemVariants}
                                whileHover={{ y: -2 }}
                                whileTap={{ scale: 0.985 }}
                                type="button"
                                onClick={() => setLevelSource(src.id)}
                                className={`relative p-5 rounded-2xl border text-left transition-colors cursor-pointer ${
                                  selected
                                    ? 'border-blue-700 bg-blue-50/40'
                                    : 'border-slate-200 bg-white hover:border-slate-300'
                                }`}
                              >
                                {selected && (
                                  <motion.div
                                    layoutId="level-source-ring"
                                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                    className="absolute inset-0 rounded-2xl ring-2 ring-blue-700 pointer-events-none"
                                  />
                                )}
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold text-blue-700">
                                    {src.precisionLabel}
                                  </span>
                                  {selected && <CheckCircle2 className="w-4 h-4 text-blue-700" />}
                                </div>
                                <h3 className="text-base font-bold text-slate-900 mt-2">
                                  {src.label}
                                </h3>
                                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                                  {src.desc}
                                </p>
                              </motion.button>
                            );
                          })}
                        </motion.div>
                      </>
                    )}

                    {/* STEP 7: PER-SKILL CURRENT BANDS + ANIMATED BARS */}
                    {step === 7 && (
                      <>
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-500">
                            {t('diagnostic.steps.s7kicker')}
                          </p>
                          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
                            {t('diagnostic.steps.s7title')}
                          </h1>
                          <p className="text-sm text-slate-600 leading-relaxed">
                            {t('diagnostic.steps.s7sub')}
                          </p>
                        </div>

                        {/* Quick Overall Preset Strip */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-700">
                              {t('diagnostic.steps.s7presetLabel')}
                            </span>
                            <span className="text-xs font-mono tabular-nums font-bold text-slate-900">
                              {t('diagnostic.steps.s7avgLabel', { band: currentOverallBand.toFixed(1) })}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {BAND_CURRENT_OPTIONS.map((b) => {
                              const allEqual =
                                skillBands.listening === b &&
                                skillBands.reading === b &&
                                skillBands.writing === b &&
                                skillBands.speaking === b;
                              return (
                                <button
                                  key={b}
                                  type="button"
                                  onClick={() => handleOverallPreset(b)}
                                  className={`px-3 py-1.5 text-xs font-mono tabular-nums font-bold rounded-xl border transition-colors cursor-pointer ${
                                    allEqual
                                      ? 'bg-slate-900 text-white border-slate-900'
                                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
                                  }`}
                                >
                                  {b.toFixed(1)}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Animated 4-Skill Equalizer & Individual Selectors */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          {SKILL_META.map((m) => {
                            const Icon = m.icon;
                            const val = skillBands[m.key];
                            const pct = Math.round(((val - 3.5) / 5.5) * 100);
                            return (
                              <div
                                key={m.key}
                                className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
                                    <Icon className="w-4 h-4 text-[#FF4B3A]" />
                                    {m.label}
                                  </span>
                                  <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                                    {val.toFixed(1)}
                                  </span>
                                </div>

                                <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                                  <motion.div
                                    className={`h-full ${m.barColor} rounded-full`}
                                    initial={false}
                                    animate={{ width: `${Math.min(100, Math.max(10, pct))}%` }}
                                    transition={{ type: 'spring', stiffness: 280, damping: 28 }}
                                  />
                                </div>

                                <div className="flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSkillBands((prev) => ({
                                        ...prev,
                                        [m.key]: Math.max(4.0, roundHalfBand(prev[m.key] - 0.5)),
                                      }))
                                    }
                                    className="px-3 py-1.5 text-xs font-bold bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                                  >
                                    −0.5
                                  </button>
                                  <select
                                    aria-label={t('diagnostic.steps.s7ariaSkill', { skill: m.label })}
                                    value={val}
                                    onChange={(e) =>
                                      setSkillBands((prev) => ({
                                        ...prev,
                                        [m.key]: Number(e.target.value),
                                      }))
                                    }
                                    className="flex-1 px-2.5 py-1.5 text-xs font-mono tabular-nums font-semibold bg-white border border-slate-200 rounded-lg text-center"
                                  >
                                    {BAND_CURRENT_OPTIONS.map((b) => (
                                      <option key={b} value={b}>
                                        Band {b.toFixed(1)}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSkillBands((prev) => ({
                                        ...prev,
                                        [m.key]: Math.min(8.5, roundHalfBand(prev[m.key] + 0.5)),
                                      }))
                                    }
                                    className="px-3 py-1.5 text-xs font-bold bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                                  >
                                    +0.5
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}

                    {/* STEP 8: TARGET OVERALL BAND + OPTIONAL SKILL MINIMUMS */}
                    {step === 8 && (
                      <>
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-500">
                            {t('diagnostic.steps.s8kicker')}
                          </p>
                          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
                            {t('diagnostic.steps.s8title')}
                          </h1>
                          <p className="text-sm text-slate-600 leading-relaxed">
                            {t('diagnostic.steps.s8sub')}
                          </p>
                        </div>

                        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                          {BAND_TARGET_OPTIONS.map((b) => {
                            const selected = targetBand === b;
                            const belowCurrent = b < currentOverallBand;
                            return (
                              <motion.button
                                key={b}
                                whileTap={{ scale: 0.94 }}
                                type="button"
                                disabled={belowCurrent}
                                onClick={() => handleTargetOverallChange(b)}
                                className={`relative py-3.5 rounded-2xl border text-center font-mono tabular-nums text-base font-bold transition-colors ${
                                  belowCurrent
                                    ? 'border-slate-100 bg-slate-50 text-slate-300 cursor-not-allowed'
                                    : selected
                                    ? 'border-[var(--color-action)] bg-[var(--color-action)] text-white shadow-sm cursor-pointer'
                                    : 'border-slate-200 bg-white text-slate-800 hover:border-slate-400 cursor-pointer'
                                }`}
                              >
                                {b.toFixed(1)}
                              </motion.button>
                            );
                          })}
                        </div>

                        {/* Gap Delta Card */}
                        <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="space-y-1">
                            <span className="text-xs font-semibold text-slate-500 block">
                              {t('diagnostic.steps.s8gapLabel')}
                            </span>
                            <div className="flex items-center gap-2.5 text-lg font-bold font-mono tabular-nums text-slate-900">
                              <span>{currentOverallBand.toFixed(1)}</span>
                              <ArrowRight className="w-4 h-4 text-[#FF4B3A]" />
                              <span className="text-[var(--color-action-text)]">{targetBand.toFixed(1)}</span>
                              <span className="text-sm font-semibold text-blue-700">
                                ({bandGap > 0
                                  ? t('diagnostic.steps.s8gapVal', { gap: bandGap.toFixed(1) })
                                  : t('diagnostic.steps.s8holdVal')})
                              </span>
                            </div>
                          </div>
                          <div className="text-xs text-slate-600">
                            {t('diagnostic.steps.s8budgetPre')}{' '}
                            <span className="font-mono tabular-nums font-bold text-slate-900">
                              ~{t('common.hoursShort', { count: totalBudgetHours })}
                            </span>{' '}
                            {t('diagnostic.steps.s8budgetMid')}{' '}
                            <span className="font-mono tabular-nums font-bold text-slate-900">
                              {t('common.daysShort', { count: daysRemaining })}
                            </span>
                          </div>
                        </div>

                        <div className="space-y-3">
                          <button
                            type="button"
                            onClick={() => setCustomMinimumsOpen((v) => !v)}
                            className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            {customMinimumsOpen
                              ? t('diagnostic.steps.s8hideMins')
                              : t('diagnostic.steps.s8showMins')}
                          </button>

                          <AnimatePresence initial={false}>
                            {customMinimumsOpen && (
                              <motion.div
                                initial={{ opacity: 0, y: -8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -8 }}
                                transition={{ duration: 0.22, ease: STAGE_EASE }}
                                className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1"
                              >
                                {SKILL_META.map((m) => (
                                  <div
                                    key={m.key}
                                    className="p-3 rounded-xl border border-blue-200 bg-blue-50/35 space-y-1.5"
                                  >
                                    <span className="text-xs font-bold text-slate-900 block">
                                      {m.label} min
                                    </span>
                                    <select
                                      value={targetSkillMinimums[m.key]}
                                      onChange={(e) =>
                                        setTargetSkillMinimums((prev) => ({
                                          ...prev,
                                          [m.key]: Number(e.target.value),
                                        }))
                                      }
                                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums font-bold bg-white border border-blue-200 rounded-lg"
                                    >
                                      {BAND_TARGET_OPTIONS.map((b) => (
                                        <option key={b} value={b}>
                                          Min {b.toFixed(1)}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                ))}
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      </>
                    )}

                    {/* STEP 9: MINI DIAGNOSTIC Q1 (GRAMMAR) */}
                    {step === 9 && (
                      <>
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-500">
                            {t('diagnostic.steps.s9kicker')}
                          </p>
                          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
                            {t('diagnostic.steps.s9title')}
                          </h1>
                          <p className="text-sm text-slate-600 leading-relaxed">
                            {t('diagnostic.steps.s9subPre')} <span className="font-mono font-semibold text-slate-800">1–4</span> {t('diagnostic.steps.s9subPost')}
                          </p>
                        </div>

                        <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200/90 text-base sm:text-lg font-medium text-slate-900 leading-relaxed">
                          "Despite <span className="inline-block px-3 py-0.5 mx-1 rounded-lg bg-white border border-slate-300 font-mono font-bold text-[var(--color-action-text)]">{grammarChoiceIndex !== undefined ? GRAMMAR_OPTIONS[grammarChoiceIndex] : '______'}</span> heavily all morning, the outdoor concert attracted thousands of attendees."
                        </div>

                        <motion.div
                          variants={cardListVariants}
                          initial="hidden"
                          animate="show"
                          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                        >
                          {GRAMMAR_OPTIONS.map((opt, idx) => {
                            const selected = grammarChoiceIndex === idx;
                            const keyLabel = ['A', 'B', 'C', 'D'][idx];
                            return (
                              <motion.button
                                key={opt}
                                variants={cardItemVariants}
                                whileTap={{ scale: 0.98 }}
                                type="button"
                                onClick={() => setGrammarChoiceIndex(idx)}
                                className={`p-4 rounded-2xl border text-left flex items-center gap-3.5 transition-colors cursor-pointer ${
                                  selected
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white text-slate-800 border-slate-200 hover:border-slate-400'
                                }`}
                              >
                                <span
                                  className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 ${
                                    selected
                                      ? 'bg-[var(--color-action)] text-white'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {keyLabel}
                                </span>
                                <span className="text-sm font-semibold">{opt}</span>
                              </motion.button>
                            );
                          })}
                        </motion.div>
                      </>
                    )}

                    {/* STEP 10: MINI DIAGNOSTIC Q2 (ACADEMIC VOCABULARY) */}
                    {step === 10 && (
                      <>
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-500">
                            {t('diagnostic.steps.s10kicker')}
                          </p>
                          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
                            {t('diagnostic.steps.s10title')}
                          </h1>
                          <p className="text-sm text-slate-600 leading-relaxed">
                            {t('diagnostic.steps.s10sub')}
                          </p>
                        </div>

                        <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200/90 text-base sm:text-lg font-medium text-slate-900 leading-relaxed">
                          "Governments should implement strict measures to <span className="inline-block px-3 py-0.5 mx-1 rounded-lg bg-white border border-slate-300 font-mono font-bold text-[var(--color-action-text)]">{vocabChoiceIndex !== undefined ? VOCAB_OPTIONS[vocabChoiceIndex] : '______'}</span> the negative effects of rapid urbanization."
                        </div>

                        <motion.div
                          variants={cardListVariants}
                          initial="hidden"
                          animate="show"
                          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                        >
                          {VOCAB_OPTIONS.map((opt, idx) => {
                            const selected = vocabChoiceIndex === idx;
                            const keyLabel = ['A', 'B', 'C', 'D'][idx];
                            return (
                              <motion.button
                                key={opt}
                                variants={cardItemVariants}
                                whileTap={{ scale: 0.98 }}
                                type="button"
                                onClick={() => setVocabChoiceIndex(idx)}
                                className={`p-4 rounded-2xl border text-left flex items-center gap-3.5 transition-colors cursor-pointer ${
                                  selected
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white text-slate-800 border-slate-200 hover:border-slate-400'
                                }`}
                              >
                                <span
                                  className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 ${
                                    selected
                                      ? 'bg-[var(--color-action)] text-white'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {keyLabel}
                                </span>
                                <span className="text-sm font-semibold">{opt}</span>
                              </motion.button>
                            );
                          })}
                        </motion.div>
                      </>
                    )}

                    {/* STEP 11: MINI DIAGNOSTIC Q3 (IELTS STRATEGY) */}
                    {step === 11 && (
                      <>
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-500">
                            {t('diagnostic.steps.s11kicker')}
                          </p>
                          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
                            {t('diagnostic.steps.s11title')}
                          </h1>
                          <p className="text-sm text-slate-600 leading-relaxed">
                            {t('diagnostic.steps.s11sub')}
                          </p>
                        </div>

                        <motion.div
                          variants={cardListVariants}
                          initial="hidden"
                          animate="show"
                          className="space-y-3"
                        >
                          {STRATEGY_OPTIONS.map((opt, idx) => {
                            const selected = strategyChoiceIndex === idx;
                            const keyLabel = ['A', 'B', 'C'][idx];
                            return (
                              <motion.button
                                key={opt}
                                variants={cardItemVariants}
                                whileTap={{ scale: 0.985 }}
                                type="button"
                                onClick={() => setStrategyChoiceIndex(idx)}
                                className={`w-full p-4 rounded-2xl border text-left flex items-start gap-3.5 transition-colors cursor-pointer ${
                                  selected
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white text-slate-800 border-slate-200 hover:border-slate-400'
                                }`}
                              >
                                <span
                                  className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                                    selected
                                      ? 'bg-[var(--color-action)] text-white'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {keyLabel}
                                </span>
                                <span className="text-sm leading-relaxed font-medium">{opt}</span>
                              </motion.button>
                            );
                          })}
                        </motion.div>
                      </>
                    )}

                    {/* STEP 12: WRITING SAMPLE, FLUENCY/SPEED & BOTTLENECKS */}
                    {step === 12 && (
                      <>
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-500">
                            {t('diagnostic.steps.s12kicker')}
                          </p>
                          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
                            {t('diagnostic.steps.s12title')}
                          </h1>
                          <p className="text-sm text-slate-600 leading-relaxed">
                            {t('diagnostic.steps.s12sub')}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <label className="text-xs font-bold text-slate-700 block">
                              {t('diagnostic.steps.s12speakingLabel')}
                            </label>
                            <select
                              value={speakingConfidenceLevel}
                              onChange={(e) =>
                                setSpeakingConfidenceLevel(
                                  e.target.value as 'low' | 'moderate' | 'high'
                                )
                              }
                              className="w-full px-3.5 py-2.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl"
                            >
                              <option value="low">{t('diagnostic.steps.s12spkLow')}</option>
                              <option value="moderate">{t('diagnostic.steps.s12spkMod')}</option>
                              <option value="high">{t('diagnostic.steps.s12spkHigh')}</option>
                            </select>
                          </div>

                          <div className="space-y-1.5">
                            <label className="text-xs font-bold text-slate-700 block">
                              {t('diagnostic.steps.s12readingLabel')}
                            </label>
                            <select
                              value={readingSpeedComfort}
                              onChange={(e) =>
                                setReadingSpeedComfort(
                                  e.target.value as 'struggle_time' | 'moderate' | 'comfortable'
                                )
                              }
                              className="w-full px-3.5 py-2.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl"
                            >
                              <option value="struggle_time">{t('diagnostic.steps.s12readLow')}</option>
                              <option value="moderate">{t('diagnostic.steps.s12readMod')}</option>
                              <option value="comfortable">{t('diagnostic.steps.s12readHigh')}</option>
                            </select>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <label htmlFor="diag-writing-sample" className="text-xs font-bold text-slate-700">
                              {t('diagnostic.steps.s12sampleLabel')}
                            </label>
                            <span className="text-[11px] font-mono tabular-nums text-slate-500">
                              {t('diagnostic.steps.s12words', { count: writingWordsCount })}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">
                            "Do you think technology improves modern education? Why or why not?"
                          </p>
                          <textarea
                            id="diag-writing-sample"
                            rows={3}
                            value={writingSampleText}
                            onChange={(e) => setWritingSampleText(e.target.value)}
                            placeholder="Although digital tools occasionally distract students, technology significantly enhances access to academic resources..."
                            className="w-full px-4 py-3 text-xs sm:text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-2xl focus:outline-none focus:border-slate-900 resize-y"
                          />
                        </div>

                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-700">
                              {t('diagnostic.steps.s12weakLabel')}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-slate-500">
                              {t('diagnostic.steps.s12checked', { count: weaknesses.length })}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {weaknessOptions.map((w) => {
                              const checked = weaknesses.includes(w);
                              return (
                                <button
                                  key={w}
                                  type="button"
                                  onClick={() => toggleWeakness(w)}
                                  className={`px-3.5 py-2.5 rounded-xl border text-left text-xs flex items-center gap-2.5 transition-colors cursor-pointer ${
                                    checked
                                      ? 'bg-red-50/70 border-[#FF4B3A] text-slate-900 font-semibold'
                                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                                  }`}
                                >
                                  <span
                                    className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                                      checked
                                        ? 'bg-[#FF4B3A] border-[#FF4B3A] text-white'
                                        : 'border-slate-300 bg-white'
                                    }`}
                                  >
                                    {checked && <Check className="w-3 h-3" />}
                                  </span>
                                  <span>{w}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {errorMsg && (
                          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                            <span>{errorMsg}</span>
                          </div>
                        )}
                      </>
                    )}
                  </motion.div>
                </AnimatePresence>

                {/* Bottom Navigation Bar */}
                <div className="pt-8 mt-8 border-t border-slate-100 flex items-center justify-between gap-3">
                  {step > 1 ? (
                    <button
                      type="button"
                      onClick={goBack}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer transition-colors"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      {t('common.back')}
                    </button>
                  ) : (
                    <span className="text-xs text-slate-500">
                      {t('diagnostic.footerHint')}
                    </span>
                  )}

                  {step < TOTAL_STEPS ? (
                    <button
                      type="button"
                      onClick={goNext}
                      className="inline-flex items-center gap-2 px-6 py-3 text-xs sm:text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl cursor-pointer transition-colors"
                    >
                      {t('common.continue')}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRunDiagnosticAndPlan}
                      className="inline-flex items-center gap-2 px-6 py-3 text-xs sm:text-sm font-semibold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-xl shadow-sm cursor-pointer transition-colors"
                    >
                      <Sparkles className="w-4 h-4" />
                      {t('diagnostic.analyzeSubmitBtn')}
                    </button>
                  )}
                </div>
              </div>

              {/* Right / Live Evolving IELTS Blueprint Sidebar */}
              <aside className="lg:col-span-4 bg-slate-50/85 border-t lg:border-t-0 lg:border-l border-slate-200/80 p-6 sm:p-8 flex flex-col justify-between space-y-6">
                <div className="space-y-5">
                  <div>
                    <p className="text-xs font-semibold text-slate-500">
                      {t('diagnostic.sidebar.liveTitle')}
                    </p>
                    <h2 className="text-base font-bold text-slate-900 mt-0.5 truncate">
                      {learnerName.trim() || userProfile.name || t('diagnostic.sidebar.candidateDefault')}
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {format === 'academic' ? 'Academic' : 'General Training'} · {selectedPurposeObj.label}
                    </p>
                  </div>

                  {/* Key Metrics Hairline List */}
                  <div className="divide-y divide-slate-200/80 border-y border-slate-200/80">
                    <button
                      type="button"
                      onClick={() => goToStep(3)}
                      className="w-full py-3 flex items-center justify-between text-left hover:bg-white/60 px-2 -mx-2 rounded-lg transition-colors cursor-pointer"
                    >
                      <span className="text-xs text-slate-600">{t('diagnostic.sidebar.toExam')}</span>
                      <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        {t('common.daysShort', { count: daysRemaining })}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => goToStep(4)}
                      className="w-full py-3 flex items-center justify-between text-left hover:bg-white/60 px-2 -mx-2 rounded-lg transition-colors cursor-pointer"
                    >
                      <span className="text-xs text-slate-600">{t('diagnostic.sidebar.budget')}</span>
                      <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        {t('diagnostic.sidebar.budgetVal', {
                          mins: dailyGoalMinutes,
                          hours: totalBudgetHours,
                        })}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => goToStep(7)}
                      className="w-full py-3 flex items-center justify-between text-left hover:bg-white/60 px-2 -mx-2 rounded-lg transition-colors cursor-pointer"
                    >
                      <span className="text-xs text-slate-600">{t('diagnostic.sidebar.currentTarget')}</span>
                      <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        {currentOverallBand.toFixed(1)} → <span className="text-[var(--color-action-text)]">{targetBand.toFixed(1)}</span>
                      </span>
                    </button>
                  </div>

                  {/* Mini 4-Skill Equalizer Bars */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">{t('diagnostic.sidebar.profileSkills')}</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {bandGap > 0
                          ? t('diagnostic.sidebar.growthDelta', { gap: bandGap.toFixed(1) })
                          : t('diagnostic.sidebar.atGoal')}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-2 items-end h-20 pt-2">
                      {SKILL_META.map((m) => {
                        const val = skillBands[m.key];
                        const heightPct = Math.round(((val - 3.5) / 5.5) * 100);
                        return (
                          <button
                            key={m.key}
                            type="button"
                            onClick={() => goToStep(7)}
                            className="flex flex-col items-center gap-1.5 h-full justify-end group cursor-pointer"
                          >
                            <span className="text-[11px] font-mono tabular-nums font-bold text-slate-800">
                              {val.toFixed(1)}
                            </span>
                            <div className="w-full flex-1 bg-slate-200/80 rounded-lg overflow-hidden flex items-end">
                              <motion.div
                                className={`w-full ${m.barColor} rounded-t-md`}
                                initial={false}
                                animate={{ height: `${Math.min(100, Math.max(15, heightPct))}%` }}
                                transition={{ type: 'spring', stiffness: 260, damping: 26 }}
                              />
                            </div>
                            <span className="text-[11px] font-bold text-slate-600 group-hover:text-slate-900">
                              {m.short}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Mini-Diagnostic Checklist */}
                  <div className="space-y-2 pt-1">
                    <span className="text-xs font-semibold text-slate-700 block">
                      {t('diagnostic.sidebar.statusTitle')}
                    </span>
                    <div className="space-y-1.5 text-xs">
                      {[
                        { label: 'Grammar & Accuracy', done: grammarChoiceIndex !== undefined, stepNum: 9 as StepNumber },
                        { label: 'Academic Vocabulary', done: vocabChoiceIndex !== undefined, stepNum: 10 as StepNumber },
                        { label: 'IELTS Strategy', done: strategyChoiceIndex !== undefined, stepNum: 11 as StepNumber },
                        { label: t('diagnostic.sidebar.statusSample'), done: weaknesses.length > 0 || writingWordsCount > 0, stepNum: 12 as StepNumber },
                      ].map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => goToStep(item.stepNum)}
                          className="w-full flex items-center justify-between py-1 text-left text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          <span>{item.label}</span>
                          {item.done ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : (
                            <span className="text-[11px] font-mono text-slate-400">{t('diagnostic.sidebar.waiting')}</span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Compact Bottom Note */}
                <div className="pt-4 border-t border-slate-200/80 text-[11px] text-slate-500 leading-relaxed flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    {t('diagnostic.sidebar.footerNote')}
                  </span>
                </div>
              </aside>
            </div>
          )}
        </div>
      </div>
    </MotionConfig>
  );
};
