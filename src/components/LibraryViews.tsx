import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  BookOpen,
  Clock,
  Compass,
  Cpu,
  Crown,
  Scale,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  AssessmentEngineMode,
  IeltsFormat,
  MockTest,
  PracticeMode,
  TaskNumber,
  TimerMode,
  WritingTask,
} from '../types/ielts';

const ENGINE_SELECTOR_OPTIONS: Array<{
  id: AssessmentEngineMode;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'internal', icon: Cpu },
  { id: 'external', icon: Sparkles },
  { id: 'compare', icon: Scale },
];

interface EngineSelectorStripProps {
  value: AssessmentEngineMode;
  onChange: (mode: AssessmentEngineMode) => void;
  hasVipAccess?: boolean;
  onOpenPricing?: () => void;
}

const EngineSelectorStrip: React.FC<EngineSelectorStripProps> = ({
  value,
  onChange,
  hasVipAccess = true,
  onOpenPricing,
}) => {
  const { t } = useTranslation();
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 liquid-glass-interactive">
      <div>
        <p className="text-xs font-semibold text-slate-900">{t('library.engineStripTitle')}</p>
        <p className="text-[11px] text-slate-500 mt-0.5">{t('library.engineStripDesc')}</p>
      </div>
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
        {ENGINE_SELECTOR_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = value === opt.id;
          const locked = opt.id === 'compare' && !hasVipAccess;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                if (locked) {
                  onOpenPricing?.();
                  return;
                }
                onChange(opt.id);
              }}
              title={t(`library.engineOptions.${opt.id}.shortDesc`)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
              {t(`library.engineOptions.${opt.id}.label`)}
              {locked && <Crown className="w-3 h-3 text-amber-700" />}
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface MockTestListViewProps {
  mockTests: MockTest[];
  tasks: WritingTask[];
  defaultEngineMode?: AssessmentEngineMode;
  defaultTimerMode?: TimerMode;
  hasVipAccess?: boolean;
  onOpenPricing?: () => void;
  onStartMock: (
    mock: MockTest,
    engineMode?: AssessmentEngineMode,
    timerMinutes?: number | null
  ) => void;
}

export const MockTestListView: React.FC<MockTestListViewProps> = ({
  mockTests,
  tasks,
  defaultEngineMode = 'internal',
  defaultTimerMode = 'timed',
  hasVipAccess = true,
  onOpenPricing,
  onStartMock,
}) => {
  const { t } = useTranslation();
  const [formatFilter, setFormatFilter] = useState<'all' | IeltsFormat>('all');
  const [engineMode, setEngineMode] = useState<AssessmentEngineMode>(
    !hasVipAccess && defaultEngineMode === 'compare' ? 'internal' : defaultEngineMode
  );
  const [timerMode, setTimerMode] = useState<TimerMode>(defaultTimerMode);

  const filtered = useMemo(
    () =>
      mockTests.filter((m) =>
        formatFilter === 'all' ? true : m.format === formatFilter
      ),
    [mockTests, formatFilter]
  );

  return (
    <div className="max-w-[1240px] mx-auto px-3.5 sm:px-6 py-6 sm:py-10 space-y-8">
      <div
        data-onboarding="mock-test-list-view"
        className="flex flex-col md:flex-row md:items-end justify-between gap-4 rounded-2xl p-2 -m-2"
      >
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t('library.mockKicker')}
          </p>
          <h1 className="text-3xl font-semibold text-slate-900 mt-1">
            {t('library.mockTitle')}
          </h1>
          <p className="text-sm text-slate-600 mt-2 max-w-2xl">
            {t('library.mockSubtitle')}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          {(
            [
              { id: 'all', label: t('library.formatAll') },
              { id: 'academic', label: t('library.formatAcademic') },
              { id: 'general', label: t('library.formatGeneral') },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFormatFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                formatFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex-1">
          <EngineSelectorStrip
            value={engineMode}
            onChange={setEngineMode}
            hasVipAccess={hasVipAccess}
            onOpenPricing={onOpenPricing}
          />
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3 liquid-glass-interactive shrink-0">
          <span className="text-xs font-semibold text-slate-900 whitespace-nowrap">{t('library.timerModeLabel')}</span>
          <div
            role="group"
            aria-label={t('library.timerModeAria')}
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
          >
            <button
              type="button"
              aria-pressed={timerMode === 'timed'}
              onClick={() => setTimerMode('timed')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                timerMode === 'timed'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('library.timedOption')}
            </button>
            <button
              type="button"
              aria-pressed={timerMode === 'untimed'}
              onClick={() => setTimerMode('untimed')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                timerMode === 'untimed'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('library.untimedOption')}
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((mock) => {
          const t1 = tasks.find((tk) => tk.id === mock.task1Id);
          const t2 = tasks.find((tk) => tk.id === mock.task2Id);
          return (
            <div
              key={mock.id}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between hover:border-slate-300 transition-colors liquid-glass-interactive"
            >
              <div>
                <p className="text-xs text-slate-500">
                  {mock.format === 'academic' ? t('library.formatAcademicFull') : t('library.formatGeneralFull')} ·{' '}
                  {mock.difficulty} · {timerMode === 'timed' ? t('library.minsShort', { mins: mock.totalMinutes }) : t('library.untimedLabel')}
                </p>
                <h2 className="text-lg font-semibold text-slate-900 mt-2">
                  {mock.title}
                </h2>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  {mock.description}
                </p>

                <div className="mt-5 pt-4 border-t border-slate-100 space-y-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-slate-800">
                      Task 1 ({t1?.taskType ?? '—'} · {t('library.wordsMinPlus', { count: 150 })}):{' '}
                    </span>
                    <span className="text-slate-600">{t1?.title ?? t('library.taskNotFound')}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-800">
                      Task 2 ({t2?.taskType ?? '—'} · {t('library.wordsMinPlus', { count: 250 })}):{' '}
                    </span>
                    <span className="text-slate-600">{t2?.title ?? t('library.taskNotFound')}</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  onStartMock(mock, engineMode, timerMode === 'timed' ? mock.totalMinutes : null)
                }
                disabled={!t1 || !t2}
                className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
              >
                {timerMode === 'timed'
                  ? t('library.startExamTimed', { mins: mock.totalMinutes })
                  : t('library.startExamUntimed')}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface TaskPracticeListViewProps {
  taskNumber: TaskNumber;
  tasks: WritingTask[];
  defaultEngineMode?: AssessmentEngineMode;
  defaultTimerMode?: TimerMode;
  hasVipAccess?: boolean;
  onOpenPricing?: () => void;
  onStartTask: (
    task: WritingTask,
    mode: PracticeMode,
    timerMinutes: number | null,
    engineMode?: AssessmentEngineMode
  ) => void;
}

export const TaskPracticeListView: React.FC<TaskPracticeListViewProps> = ({
  taskNumber,
  tasks,
  defaultEngineMode = 'internal',
  defaultTimerMode = 'timed',
  hasVipAccess = true,
  onOpenPricing,
  onStartTask,
}) => {
  const { t } = useTranslation();
  const [format, setFormat] = useState<IeltsFormat>('academic');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [mode, setMode] = useState<PracticeMode>('practice');
  const [timerEnabled, setTimerEnabled] = useState<boolean>(defaultTimerMode === 'timed');
  const [engineMode, setEngineMode] = useState<AssessmentEngineMode>(
    !hasVipAccess && defaultEngineMode === 'compare' ? 'internal' : defaultEngineMode
  );

  const defaultMinutes = taskNumber === 1 ? 20 : 40;
  const minWords = taskNumber === 1 ? 150 : 250;

  const availableTasks = useMemo(
    () => tasks.filter((tk) => tk.taskNumber === taskNumber && tk.format === format),
    [tasks, taskNumber, format]
  );

  const taskTypes = useMemo(() => {
    const set = new Set<string>();
    availableTasks.forEach((tk) => set.add(tk.taskType));
    return ['all', ...Array.from(set)];
  }, [availableTasks]);

  const filteredTasks = useMemo(
    () =>
      availableTasks.filter((tk) =>
        typeFilter === 'all' ? true : tk.taskType === typeFilter
      ),
    [availableTasks, typeFilter]
  );

  const handleModeChange = (nextMode: PracticeMode) => {
    setMode(nextMode);
    if (nextMode === 'exam') {
      setTimerEnabled(true);
    } else if (nextMode === 'practice') {
      setTimerEnabled(false);
    }
  };

  return (
    <div className="max-w-[1240px] mx-auto px-3.5 sm:px-6 py-6 sm:py-10 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t('library.practiceKicker', { minWords, mins: defaultMinutes })}
          </p>
          <h1 className="text-3xl font-semibold text-slate-900 mt-1">
            {t('library.practiceTitle', { num: taskNumber })}
          </h1>
          <p className="text-sm text-slate-600 mt-2 max-w-2xl">
            {taskNumber === 1
              ? t('library.practiceSubtitle1')
              : t('library.practiceSubtitle2')}
          </p>
        </div>

        {/* Format Segmented Control */}
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => {
              setFormat('academic');
              setTypeFilter('all');
            }}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              format === 'academic'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('library.formatAcademicFull')}
          </button>
          <button
            type="button"
            onClick={() => {
              setFormat('general');
              setTypeFilter('all');
            }}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              format === 'general'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('library.formatGeneral')}
          </button>
        </div>
      </div>

      {/* Mode & Timer Configuration Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5 liquid-glass-interactive">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
          {(
            [
              {
                id: 'exam' as PracticeMode,
                title: t('library.modeExam'),
                desc: t('library.modeExamDesc'),
                icon: ShieldCheck,
              },
              {
                id: 'practice' as PracticeMode,
                title: t('library.modePractice'),
                desc: t('library.modePracticeDesc'),
                icon: Clock,
              },
              {
                id: 'learning' as PracticeMode,
                title: t('library.modeLearning'),
                desc: t('library.modeLearningDesc'),
                icon: Compass,
              },
            ] as const
          ).map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleModeChange(m.id)}
                className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer liquid-glass-interactive liquid-glass-clickable ${
                  active
                    ? 'border-blue-700 bg-blue-50/60'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Icon className={`w-4 h-4 ${active ? 'text-blue-700' : 'text-slate-500'}`} />
                  <span className={`text-sm font-semibold ${active ? 'text-blue-900' : 'text-slate-900'}`}>
                    {m.title}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">{m.desc}</p>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 pt-3 lg:pt-0 lg:pl-5 lg:border-l border-slate-200 shrink-0">
          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={timerEnabled}
              onChange={(e) => setTimerEnabled(e.target.checked)}
              className="w-4 h-4 accent-blue-700 rounded cursor-pointer"
            />
            <span className="whitespace-nowrap">{t('library.timerCheckbox', { mins: defaultMinutes })}</span>
          </label>
        </div>
      </div>

      <EngineSelectorStrip
        value={engineMode}
        onChange={setEngineMode}
        hasVipAccess={hasVipAccess}
        onOpenPricing={onOpenPricing}
      />

      {/* Task Type Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {taskTypes.map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => setTypeFilter(type)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              typeFilter === type
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
            }`}
          >
            {type === 'all' ? t('library.allTaskTypes') : type}
          </button>
        ))}
      </div>

      {/* Tasks Grid */}
      {filteredTasks.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center liquid-glass-interactive">
          <BookOpen className="w-7 h-7 text-slate-400 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-800">
            {t('library.noTasksTitle')}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {t('library.noTasksDesc')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredTasks.map((task) => (
            <div
              key={task.id}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between hover:border-slate-300 transition-colors liquid-glass-interactive"
            >
              <div>
                <p className="text-xs text-slate-500">
                  {task.format === 'academic' ? t('library.formatAcademic') : t('library.formatGeneral')} · {task.taskType} ·{' '}
                  {task.difficulty} · {t('library.minWordsShort', { minWords })}
                </p>
                <h2 className="text-lg font-semibold text-slate-900 mt-1.5">
                  {task.title}
                </h2>
                <p className="text-sm text-slate-600 mt-2.5 line-clamp-3 leading-relaxed">
                  {task.promptText}
                </p>
                {task.tags.length > 0 && (
                  <p className="text-xs text-slate-400 mt-3">
                    {task.tags.join(' · ')}
                  </p>
                )}
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {timerEnabled ? t('library.minsShort', { mins: defaultMinutes }) : t('library.noTimerLabel')} · {mode}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onStartTask(task, mode, timerEnabled ? defaultMinutes : null, engineMode)
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {t('library.startPracticeBtn')}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
