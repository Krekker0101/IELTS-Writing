import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, Check, Download, FileSpreadsheet, ImagePlus, Loader2, Plus, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import type { ToeflImportReport } from '../types/toefl';
import type {
  AiUsageRecord,
  AssessmentEngineMode,
  CalibrationReport,
  ComplaintRecord,
  EvaluationSettings,
  IeltsFormat,
  MockTest,
  SpeakingMockTest,
  SpeakingTopic,
  Submission,
  TaskNumber,
  TaskTypeLabel,
  WritingTask,
} from '../types/ielts';

interface AdminViewProps {
  tasks: WritingTask[];
  mockTests: MockTest[];
  speakingTopics?: SpeakingTopic[];
  speakingMockTests?: SpeakingMockTest[];
  submissions: Submission[];
  complaints: ComplaintRecord[];
  settings: EvaluationSettings;
  onTaskCreated: (task: WritingTask) => void;
  onTaskDeleted: (taskId: string) => void;
  onMockCreated: (mock: MockTest) => void;
  onMockDeleted: (mockId: string) => void;
  onSpeakingTopicDeleted?: (id: string) => void;
  onSpeakingMockCreated?: (mock: SpeakingMockTest) => void;
  onSpeakingMockDeleted?: (id: string) => void;
  onComplaintUpdated: (complaint: ComplaintRecord) => void;
  onSettingsUpdated: (settings: EvaluationSettings) => void;
}

export const AdminView: React.FC<AdminViewProps> = ({
  tasks,
  mockTests,
  speakingTopics = [],
  speakingMockTests = [],
  submissions,
  complaints,
  settings,
  onTaskCreated,
  onTaskDeleted,
  onMockCreated,
  onMockDeleted,
  onSpeakingTopicDeleted,
  onSpeakingMockCreated,
  onSpeakingMockDeleted,
  onComplaintUpdated,
  onSettingsUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<
    'tasks' | 'mocks' | 'speaking' | 'complaints' | 'calibration' | 'toefl-vocab' | 'settings'
  >('tasks');
  const [toeflFormat, setToeflFormat] = useState<'csv' | 'xlsx' | 'json'>('csv');
  const [toeflReplaceCatalog, setToeflReplaceCatalog] = useState(true);
  const [toeflImporting, setToeflImporting] = useState(false);
  const [toeflReport, setToeflReport] = useState<ToeflImportReport | null>(null);
  const [toeflError, setToeflError] = useState<string | null>(null);
  const [toeflFileName, setToeflFileName] = useState<string | null>(null);
  const [toeflStats, setToeflStats] = useState<{ totalWords: number; regionCount: number } | null>(null);
  const [spkMockTitle, setSpkMockTitle] = useState('');
  const [spkP1Id, setSpkP1Id] = useState(
    speakingTopics.find((t) => t.part === 1)?.id ?? ''
  );
  const [spkP2Id, setSpkP2Id] = useState(
    speakingTopics.find((t) => t.part === 2)?.id ?? ''
  );
  const [spkP3Id, setSpkP3Id] = useState(
    speakingTopics.find((t) => t.part === 3)?.id ?? ''
  );

  // New Library Task form
  const [title, setTitle] = useState('');
  const [format, setFormat] = useState<IeltsFormat>('academic');
  const [taskNumber, setTaskNumber] = useState<TaskNumber>(1);
  const [taskType, setTaskType] = useState<TaskTypeLabel>('Bar Chart');
  const [difficulty, setDifficulty] = useState<WritingTask['difficulty']>('Band 7.0');
  const [promptText, setPromptText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [taskError, setTaskError] = useState<string | null>(null);

  // New Mock Test form
  const [mockTitle, setMockTitle] = useState('');
  const [mockFormat, setMockFormat] = useState<IeltsFormat>('academic');
  const [mockDesc, setMockDesc] = useState('');
  const [task1Id, setTask1Id] = useState(
    tasks.find((t) => t.taskNumber === 1 && t.format === 'academic')?.id ?? ''
  );
  const [task2Id, setTask2Id] = useState(
    tasks.find((t) => t.taskNumber === 2 && t.format === 'academic')?.id ?? ''
  );

  // Settings state
  const [feedbackLanguage, setFeedbackLanguage] = useState<'ru' | 'en'>(settings.feedbackLanguage);
  const [strictness, setStrictness] = useState<'standard' | 'strict'>(settings.strictness);
  const [customExaminerNote, setCustomExaminerNote] = useState(settings.customExaminerNote);
  const [preferredEngine, setPreferredEngine] = useState<AssessmentEngineMode>(
    settings.preferredEngine ?? 'internal'
  );
  const [externalModel, setExternalModel] = useState<'gemini-4-hydrogen' | 'gemini-3.1-flash-lite'>(
    settings.externalModel ?? 'gemini-4-hydrogen'
  );
  const [settingsSaved, setSettingsSaved] = useState(false);

  // Calibration & AI telemetry state
  const [calibration, setCalibration] = useState<CalibrationReport | null>(null);
  const [loadingCal, setLoadingCal] = useState(false);
  const [aiUsage, setAiUsage] = useState<{
    records: AiUsageRecord[];
    summary: {
      totalRequests: number;
      totalTokens: number;
      estimatedCostUsd: number;
      avgLatencyMs: number;
      successRate: number;
    };
  } | null>(null);

  const loadToeflSummary = async () => {
    try {
      const res = await fetch('/api/toefl/bootstrap');
      if (res.ok) {
        const data = (await res.json()) as { totalWords: number; regions: unknown[] };
        setToeflStats({ totalWords: data.totalWords, regionCount: data.regions.length });
      }
    } catch {
      // ignore summary fetch errors
    }
  };

  useEffect(() => {
    if (activeTab === 'toefl-vocab' && !toeflStats) {
      void loadToeflSummary();
    }
  }, [activeTab, toeflStats]);

  const handleToeflFileUpload = async (file: File | null) => {
    if (!file) return;
    setToeflError(null);
    setToeflReport(null);
    setToeflFileName(file.name);
    setToeflImporting(true);

    try {
      const ext = file.name.split('.').pop()?.toLowerCase();
      const detectedFormat: 'csv' | 'xlsx' | 'json' =
        ext === 'xlsx' ? 'xlsx' : ext === 'json' ? 'json' : ext === 'csv' ? 'csv' : toeflFormat;
      setToeflFormat(detectedFormat);

      let content = '';
      if (detectedFormat === 'xlsx') {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const chunks: string[] = [];
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
        }
        content = btoa(chunks.join(''));
      } else {
        content = await file.text();
      }

      const res = await fetch('/api/toefl/admin/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format: detectedFormat,
          content,
          replaceCatalog: toeflReplaceCatalog,
        }),
      });
      const report = (await res.json()) as ToeflImportReport;
      setToeflReport(report);
      if (res.ok && report.ok) {
        await loadToeflSummary();
      }
    } catch (err) {
      setToeflError(err instanceof Error ? err.message : 'Ошибка загрузки файла');
    } finally {
      setToeflImporting(false);
    }
  };

  const loadCalibrationAndUsage = async () => {
    setLoadingCal(true);
    try {
      const [calRes, usageRes] = await Promise.all([
        fetch('/api/calibration/run'),
        fetch('/api/ai/usage'),
      ]);
      if (calRes.ok) {
        const calData = await calRes.json();
        setCalibration(calData.report as CalibrationReport);
      }
      if (usageRes.ok) {
        const usageData = await usageRes.json();
        setAiUsage(usageData);
      }
    } finally {
      setLoadingCal(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'calibration' && !calibration && !loadingCal) {
      void loadCalibrationAndUsage();
    }
  }, [activeTab]);

  const handleImageFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setTaskError('Размер изображения не должен превышать 5 МБ.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setImageUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleCreateLibraryTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setTaskError(null);
    if (!title.trim() || !promptText.trim()) {
      setTaskError('Заполните название и текст задания.');
      return;
    }
    const res = await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        format,
        taskNumber,
        taskType,
        difficulty,
        promptText,
        imageUrl: imageUrl || undefined,
        isCustom: false,
        tags: ['Official Library'],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setTaskError(data.error || 'Ошибка создания задания.');
      return;
    }
    onTaskCreated(data as WritingTask);
    setTitle('');
    setPromptText('');
    setImageUrl('');
  };

  const handleCreateMock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mockTitle.trim() || !task1Id || !task2Id) return;
    const res = await fetch('/api/mock-tests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: mockTitle,
        format: mockFormat,
        description: mockDesc,
        task1Id,
        task2Id,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      onMockCreated(data as MockTest);
      setMockTitle('');
      setMockDesc('');
    }
  };

  const handleComplaintStatus = async (
    id: string,
    status: ComplaintRecord['status']
  ) => {
    const res = await fetch(`/api/complaints/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      onComplaintUpdated((await res.json()) as ComplaintRecord);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        feedbackLanguage,
        strictness,
        customExaminerNote,
        preferredEngine,
        externalModel,
        timerMode: settings.timerMode ?? 'timed',
      }),
    });
    if (res.ok) {
      onSettingsUpdated((await res.json()) as EvaluationSettings);
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 2500);
    }
  };

  const avgBand = (() => {
    const bands: number[] = [];
    for (const s of submissions) {
      if (s.overallWritingBand !== undefined) bands.push(s.overallWritingBand);
      else if (s.task2) bands.push(s.task2.revisions[0].evaluation.taskBand);
      else if (s.task1) bands.push(s.task1.revisions[0].evaluation.taskBand);
    }
    if (bands.length === 0) return '—';
    return (bands.reduce((a, b) => a + b, 0) / bands.length).toFixed(1);
  })();

  const openComplaintsCount = complaints.filter((c) => c.status === 'open').length;

  return (
    <div className="max-w-[1240px] mx-auto px-6 py-10 space-y-8">
      <div>
        <p className="text-xs font-medium text-slate-500">
          Управление библиотекой · Mock Tests · Настройки ИИ · Жалобы
        </p>
        <h1 className="text-3xl font-semibold text-slate-900 mt-1">
          Административная панель
        </h1>
      </div>

      {/* Aggregated Platform Stats (Section 19) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Заданий в базе</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {tasks.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Mock Tests</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {mockTests.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Средний Band (по работам)</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {avgBand}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Открытых жалоб на ИИ</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {openComplaintsCount}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
        {(
          [
            { id: 'tasks', label: 'Writing задания' },
            { id: 'mocks', label: 'Writing Mock Tests' },
            { id: 'speaking', label: `Speaking (${speakingTopics.length})` },
            { id: 'complaints', label: `Жалобы на ИИ (${openComplaintsCount})` },
            { id: 'calibration', label: 'Калибровка и AI Мониторинг' },
            { id: 'toefl-vocab', label: 'TOEFL 1,800 Словарь' },
            { id: 'settings', label: 'Настройки проверки' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
              activeTab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'tasks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateLibraryTask}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">Добавить задание в библиотеку</h2>
            {taskError && <p className="text-xs text-red-700">{taskError}</p>}
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Название задания"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as IeltsFormat)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="academic">Academic</option>
                <option value="general">General Training</option>
              </select>
              <select
                value={taskNumber}
                onChange={(e) => setTaskNumber(Number(e.target.value) as TaskNumber)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value={1}>Task 1</option>
                <option value={2}>Task 2</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as TaskTypeLabel)}
                placeholder="Тип (напр. Bar Chart)"
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as WritingTask['difficulty'])}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="Band 6.0">Band 6.0</option>
                <option value="Band 7.0">Band 7.0</option>
                <option value="Band 8.0+">Band 8.0+</option>
              </select>
            </div>
            <textarea
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              rows={4}
              placeholder="Текст условия на английском..."
              className="w-full p-3 text-sm border border-slate-200 rounded-lg"
            />
            {taskNumber === 1 && (
              <div>
                {!imageUrl ? (
                  <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg text-xs text-slate-600 cursor-pointer hover:bg-slate-50">
                    <ImagePlus className="w-4 h-4" /> Прикрепить схему/график
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleImageFile(e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                ) : (
                  <div className="flex items-center justify-between text-xs bg-slate-50 p-2 rounded-lg border border-slate-200">
                    <span>Изображение прикреплено</span>
                    <button type="button" onClick={() => setImageUrl('')} className="text-red-700 cursor-pointer">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Добавить в библиотеку
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {tasks.map((t) => (
              <div
                key={t.id}
                className="px-5 py-3.5 border-b border-slate-100 last:border-0 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">
                    {t.format === 'academic' ? 'Academic' : 'GT'} · Task {t.taskNumber} ·{' '}
                    {t.taskType} · {t.difficulty} · {t.isCustom ? 'Личная' : 'Библиотека'}
                  </p>
                  <p className="text-sm font-medium text-slate-900 truncate">{t.title}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await fetch(`/api/tasks/${t.id}`, { method: 'DELETE' });
                    if (res.ok) onTaskDeleted(t.id);
                  }}
                  className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer shrink-0"
                  aria-label="Удалить"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'mocks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateMock}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">Создать Mock Test</h2>
            <input
              type="text"
              value={mockTitle}
              onChange={(e) => setMockTitle(e.target.value)}
              placeholder="Название Mock Test"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <select
              value={mockFormat}
              onChange={(e) => {
                const next = e.target.value as IeltsFormat;
                setMockFormat(next);
                setTask1Id(tasks.find((t) => t.taskNumber === 1 && t.format === next)?.id ?? '');
                setTask2Id(tasks.find((t) => t.taskNumber === 2 && t.format === next)?.id ?? '');
              }}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="academic">Academic</option>
              <option value="general">General Training</option>
            </select>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Задание Task 1</label>
              <select
                value={task1Id}
                onChange={(e) => setTask1Id(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {tasks
                  .filter((t) => t.taskNumber === 1 && t.format === mockFormat)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Задание Task 2</label>
              <select
                value={task2Id}
                onChange={(e) => setTask2Id(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {tasks
                  .filter((t) => t.taskNumber === 2 && t.format === mockFormat)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </select>
            </div>
            <textarea
              value={mockDesc}
              onChange={(e) => setMockDesc(e.target.value)}
              rows={2}
              placeholder="Краткое описание теста"
              className="w-full p-3 text-sm border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Создать Mock Test
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {mockTests.map((m) => (
              <div
                key={m.id}
                className="px-5 py-4 border-b border-slate-100 last:border-0 flex items-center justify-between gap-4"
              >
                <div>
                  <p className="text-xs text-slate-500">
                    {m.format === 'academic' ? 'Academic' : 'General Training'} · {m.totalMinutes} мин
                  </p>
                  <p className="text-sm font-semibold text-slate-900">{m.title}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{m.description}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await fetch(`/api/mock-tests/${m.id}`, { method: 'DELETE' });
                    if (res.ok) onMockDeleted(m.id);
                  }}
                  className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer shrink-0"
                  aria-label="Удалить Mock Test"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'speaking' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!spkMockTitle.trim() || !spkP1Id || !spkP2Id || !spkP3Id) return;
              const res = await fetch('/api/speaking/mock-tests', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  title: spkMockTitle,
                  part1TopicId: spkP1Id,
                  part2TopicId: spkP2Id,
                  part3TopicId: spkP3Id,
                }),
              });
              const data = await res.json();
              if (res.ok) {
                onSpeakingMockCreated?.(data as SpeakingMockTest);
                setSpkMockTitle('');
              }
            }}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">Создать Speaking Mock Test</h2>
            <input
              type="text"
              value={spkMockTitle}
              onChange={(e) => setSpkMockTitle(e.target.value)}
              placeholder="Название Speaking Mock Test"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <select
              value={spkP1Id}
              onChange={(e) => setSpkP1Id(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {speakingTopics.filter((t) => t.part === 1).map((t) => (
                <option key={t.id} value={t.id}>Part 1: {t.title}</option>
              ))}
            </select>
            <select
              value={spkP2Id}
              onChange={(e) => setSpkP2Id(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {speakingTopics.filter((t) => t.part === 2).map((t) => (
                <option key={t.id} value={t.id}>Part 2: {t.title}</option>
              ))}
            </select>
            <select
              value={spkP3Id}
              onChange={(e) => setSpkP3Id(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {speakingTopics.filter((t) => t.part === 3).map((t) => (
                <option key={t.id} value={t.id}>Part 3: {t.title}</option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#FF4B3A] rounded-lg hover:bg-[#e84232] cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Создать Speaking Mock
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <p className="px-5 py-3 text-xs font-semibold text-slate-500 bg-slate-50 border-b border-slate-100">
                Speaking Mock Tests ({speakingMockTests.length})
              </p>
              {speakingMockTests.map((m) => (
                <div
                  key={m.id}
                  className="px-5 py-3.5 border-b border-slate-100 last:border-0 flex items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{m.title}</p>
                    <p className="text-xs text-slate-500">{m.difficulty} · ~{m.totalMinutes} мин</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch(`/api/speaking/mock-tests/${m.id}`, { method: 'DELETE' });
                      if (res.ok) onSpeakingMockDeleted?.(m.id);
                    }}
                    className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <p className="px-5 py-3 text-xs font-semibold text-slate-500 bg-slate-50 border-b border-slate-100">
                Speaking-темы ({speakingTopics.length})
              </p>
              {speakingTopics.map((t) => (
                <div
                  key={t.id}
                  className="px-5 py-3 border-b border-slate-100 last:border-0 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">Part {t.part} · {t.sourceLabel}</p>
                    <p className="text-sm font-medium text-slate-900 truncate">{t.title}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch(`/api/speaking/topics/${t.id}`, { method: 'DELETE' });
                      if (res.ok) onSpeakingTopicDeleted?.(t.id);
                    }}
                    className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'complaints' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {complaints.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">
              Жалоб на замечания ИИ пока не поступало.
            </p>
          ) : (
            complaints.map((c) => (
              <div
                key={c.id}
                className="p-5 border-b border-slate-100 last:border-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 text-xs">
                  <p className="text-slate-500">
                    {c.category} · Статус: <span className="font-semibold text-slate-800">{c.status}</span>
                  </p>
                  <p className="text-sm font-medium text-slate-900">
                    «{c.originalPhrase}» → «{c.correction}»
                  </p>
                  <p className="text-slate-700">Причина: {c.reason}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleComplaintStatus(c.id, 'resolved')}
                    className="px-3 py-1.5 text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg cursor-pointer"
                  >
                    Подтвердить ошибку ИИ
                  </button>
                  <button
                    type="button"
                    onClick={() => handleComplaintStatus(c.id, 'dismissed')}
                    className="px-3 py-1.5 text-xs font-medium bg-slate-50 text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    Отклонить
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'calibration' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">
                  Эталонная валидация Internal IELTS Examiner (MAE, QWK, Precision/Recall/FPR, Repeatability)
                </p>
                <h2 className="text-lg font-semibold text-slate-900 mt-0.5">
                  Калибровка внутреннего движка
                </h2>
              </div>
              <button
                type="button"
                onClick={loadCalibrationAndUsage}
                disabled={loadingCal}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {loadingCal ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Пересчитать калибровку
              </button>
            </div>

            {calibration ? (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">MAE (Mean Absolute Error)</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {calibration.meanAbsoluteError.toFixed(2)}
                    </p>
                  </div>
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Quadratic Weighted Kappa</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {calibration.quadraticWeightedKappa.toFixed(2)}
                    </p>
                  </div>
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Согласие ±0.5 / Точное</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {Math.round(calibration.withinHalfBandRate * 100)}% /{' '}
                      {Math.round(calibration.exactAgreementRate * 100)}%
                    </p>
                  </div>
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Precision / Recall / FPR</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {Math.round(calibration.errorPrecision * 100)}% /{' '}
                      {Math.round(calibration.errorRecall * 100)}% /{' '}
                      {Math.round(calibration.falsePositiveRate * 100)}%
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  {calibration.byCategory.map((cat) => (
                    <div
                      key={cat.group}
                      className="p-4 rounded-lg border border-slate-200 bg-white flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{cat.group}</p>
                        <p className="text-slate-500 mt-0.5">
                          Образцов: {cat.sampleCount} · ±0.5: {Math.round(cat.withinHalfBandRate * 100)}%
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        MAE {cat.mae.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="text-left py-2.5 px-4 font-semibold">Образец</th>
                        <th className="text-left py-2.5 px-4 font-semibold">Формат / Тип</th>
                        <th className="text-right py-2.5 px-4 font-semibold">Ожидаемый Band</th>
                        <th className="text-right py-2.5 px-4 font-semibold">Internal Band</th>
                        <th className="text-right py-2.5 px-4 font-semibold">Отклонение</th>
                        <th className="text-right py-2.5 px-4 font-semibold">Найдено ошибок</th>
                      </tr>
                    </thead>
                    <tbody>
                      {calibration.samples.map((s) => (
                        <tr key={s.id} className="border-b border-slate-100 last:border-0">
                          <td className="py-2.5 px-4 font-mono text-slate-700">{s.id}</td>
                          <td className="py-2.5 px-4 text-slate-800">
                            {s.format === 'academic' ? 'Academic' : 'GT'} · Task {s.taskNumber} ·{' '}
                            {s.taskType}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {s.expectedBand.toFixed(1)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                            {s.predictedBand.toFixed(1)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {s.absoluteError.toFixed(1)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {s.detectedErrorCount} / {s.expectedErrorCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  Модель: {calibration.modelVersion} · Повторяемость при повторном прогоне:{' '}
                  {Math.round(calibration.repeatRunConsistency * 100)}%
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-500">Загрузка калибровочного отчёта…</p>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-700" />
              <h2 className="text-lg font-semibold text-slate-900">
                Мониторинг External AI (токены, стоимость и задержка)
              </h2>
            </div>
            {aiUsage ? (
              <>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-xs">
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Запросов</p>
                    <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {aiUsage.summary.totalRequests}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Всего токенов</p>
                    <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {aiUsage.summary.totalTokens}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Оценка затрат</p>
                    <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      ${aiUsage.summary.estimatedCostUsd.toFixed(4)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Средняя задержка</p>
                    <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {aiUsage.summary.avgLatencyMs} мс
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Успешность</p>
                    <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {Math.round(aiUsage.summary.successRate * 100)}%
                    </p>
                  </div>
                </div>
                {aiUsage.records.length > 0 && (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="text-left py-2 px-3 font-semibold">Эндпоинт</th>
                          <th className="text-left py-2 px-3 font-semibold">Модель</th>
                          <th className="text-right py-2 px-3 font-semibold">Токены</th>
                          <th className="text-right py-2 px-3 font-semibold">Задержка</th>
                          <th className="text-right py-2 px-3 font-semibold">Статус</th>
                        </tr>
                      </thead>
                      <tbody>
                        {aiUsage.records.slice(0, 12).map((r) => (
                          <tr key={r.id} className="border-b border-slate-100 last:border-0">
                            <td className="py-2 px-3 font-mono text-slate-800">{r.endpoint}</td>
                            <td className="py-2 px-3 text-slate-600">{r.model}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {r.totalTokens}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {r.latencyMs} мс
                            </td>
                            <td
                              className={`py-2 px-3 text-right font-semibold ${
                                r.status === 'success' ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {r.status}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-slate-500">Загрузка статистики AI…</p>
            )}
          </div>
        </div>
      )}

      {activeTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="max-w-xl bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Настройки калибровки и движка оценивания
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Движок оценивания по умолчанию
            </label>
            <select
              value={preferredEngine}
              onChange={(e) => setPreferredEngine(e.target.value as AssessmentEngineMode)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="internal">Internal IELTS Examiner (офлайн и мгновенно)</option>
              <option value="external">External AI Examiner (облачная модель Gemini)</option>
              <option value="compare">Compare Both Assessments (оба движка рядом)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Модель для External AI Examiner
            </label>
            <select
              value={externalModel}
              onChange={(e) =>
                setExternalModel(
                  e.target.value as 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite'
                )
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="gemini-4-hydrogen">gemini-4-hydrogen (основная)</option>
              <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (быстрая)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Язык объяснений и комментариев
            </label>
            <select
              value={feedbackLanguage}
              onChange={(e) => setFeedbackLanguage(e.target.value as 'ru' | 'en')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="ru">Русский (термины IELTS на английском)</option>
              <option value="en">English only</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Строгость оценивания
            </label>
            <select
              value={strictness}
              onChange={(e) => setStrictness(e.target.value as 'standard' | 'strict')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="standard">Стандартная калибровка IELTS</option>
              <option value="strict">Повышенная строгость (Band 7.5+ фокус)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Дополнительная инструкция экзаменатору
            </label>
            <textarea
              value={customExaminerNote}
              onChange={(e) => setCustomExaminerNote(e.target.value)}
              rows={3}
              placeholder="Например: Особое внимание уделять артиклям и связкам между абзацами."
              className="w-full p-3 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              Сохранить настройки
            </button>
            {settingsSaved && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
                <Check className="w-3.5 h-3.5" /> Сохранено
              </span>
            )}
          </div>
        </form>
      )}

      {activeTab === 'toefl-vocab' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-blue-700" />
                База 1,800 TOEFL слов · Импорт и Экспорт
              </h2>
              <p className="text-xs text-slate-500">
                Строгая валидация: отклоняются дубликаты слов/ID, пустые переводы (таджикский/английский), некорректные регионы и уровни сложности.
              </p>
            </div>
            {toeflStats && (
              <div className="flex items-center gap-3 shrink-0 text-xs font-mono tabular-nums">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 font-semibold">
                  Слов: {toeflStats.totalWords}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 font-semibold">
                  Регионов: {toeflStats.regionCount}
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-medium text-slate-700">Формат по умолчанию:</label>
                {(['csv', 'xlsx', 'json'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setToeflFormat(fmt)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer uppercase ${
                      toeflFormat === fmt
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={toeflReplaceCatalog}
                  onChange={(e) => setToeflReplaceCatalog(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Заменить активный каталог при успешной валидации (иначе только проверка файла)</span>
              </label>

              <label className="block border-2 border-dashed border-slate-200 hover:border-blue-400 rounded-xl p-6 text-center cursor-pointer transition-colors bg-slate-50/50">
                <input
                  type="file"
                  accept=".csv,.xlsx,.json"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    void handleToeflFileUpload(file);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <div className="flex flex-col items-center gap-2">
                  {toeflImporting ? (
                    <Loader2 className="w-6 h-6 text-blue-700 animate-spin" />
                  ) : (
                    <Upload className="w-6 h-6 text-slate-400" />
                  )}
                  <span className="text-sm font-semibold text-slate-800">
                    {toeflImporting
                      ? 'Проверка и импорт словаря...'
                      : 'Выберите файл CSV, XLSX или JSON'}
                  </span>
                  <span className="text-xs text-slate-500">
                    {toeflFileName ? `Последний файл: ${toeflFileName}` : 'Поддерживаются таблицы 1,800 слов с таджикским и русским переводами'}
                  </span>
                </div>
              </label>

              {toeflError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {toeflError}
                </div>
              )}

              {toeflReport && (
                <div
                  className={`p-4 rounded-xl border space-y-3 ${
                    toeflReport.ok
                      ? 'bg-emerald-50 border-emerald-200'
                      : 'bg-red-50 border-red-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold inline-flex items-center gap-1.5 text-slate-900">
                      {toeflReport.ok ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-700" />
                          Валидация пройдена · {toeflReport.importedCount} уникальных слов
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-4 h-4 text-red-700" />
                          Импорт отклонён · найдено ошибок: {toeflReport.errors.length}
                        </>
                      )}
                    </span>
                  </div>

                  {toeflReport.errors.length > 0 && (
                    <div className="max-h-56 overflow-y-auto bg-white border border-red-200 rounded-lg divide-y divide-slate-100">
                      {toeflReport.errors.slice(0, 50).map((err, idx) => (
                        <div key={idx} className="px-3 py-2 text-xs flex items-start gap-3">
                          <span className="font-mono tabular-nums font-semibold text-red-700 shrink-0">
                            Стр. {err.row}
                          </span>
                          <span className="font-mono text-slate-600 shrink-0">{err.field}</span>
                          <span className="text-slate-800">{err.message}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Download className="w-4 h-4 text-slate-600" />
                Экспорт текущего словаря (1,800 слов)
              </h3>
              <p className="text-xs text-slate-600">
                Скачайте текущий словарь в качестве шаблона для редактирования и повторного импорта.
              </p>
              <div className="flex flex-col gap-2">
                <a
                  href="/api/toefl/admin/export?format=xlsx"
                  download="toefl-1800-vocabulary.xlsx"
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 text-center"
                >
                  Скачать XLSX (Excel)
                </a>
                <a
                  href="/api/toefl/admin/export?format=csv"
                  download="toefl-1800-vocabulary.csv"
                  className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 text-center"
                >
                  Скачать CSV (UTF-8)
                </a>
                <a
                  href="/api/toefl/admin/export?format=json"
                  download="toefl-1800-vocabulary.json"
                  className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 text-center"
                >
                  Скачать JSON
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
