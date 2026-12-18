import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Clock,
  Compass,
  Mic,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  SpeakingMockTest,
  SpeakingMode,
  SpeakingPartNumber,
  SpeakingQuestionItem,
  SpeakingTopic,
} from '../types/ielts';
import { authorizedFetch } from '../utils/apiFetch';

interface SpeakingHubViewProps {
  speakingTopics: SpeakingTopic[];
  speakingMockTests: SpeakingMockTest[];
  onStartMock: (mock: SpeakingMockTest, mode: SpeakingMode) => void;
  onStartTopic: (topic: SpeakingTopic, mode: SpeakingMode) => void;
  onTopicCreated: (topic: SpeakingTopic) => void;
  onTopicDeleted: (id: string) => void;
}

export const SpeakingHubView: React.FC<SpeakingHubViewProps> = ({
  speakingTopics,
  speakingMockTests,
  onStartMock,
  onStartTopic,
  onTopicCreated,
  onTopicDeleted,
}) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'mock' | 'part1' | 'part2' | 'part3' | 'custom'>('mock');
  const [mode, setMode] = useState<SpeakingMode>('practice');

  // Custom Speaking topic form state
  const [customTitle, setCustomTitle] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [customPart, setCustomPart] = useState<SpeakingPartNumber>(1);
  const [cuePrompt, setCuePrompt] = useState('');
  const [cueBulletsText, setCueBulletsText] = useState('');
  const [linkedPart3Id, setLinkedPart3Id] = useState('');
  const [draftQuestions, setDraftQuestions] = useState<SpeakingQuestionItem[]>([]);
  const [newQuestionText, setNewQuestionText] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const part3Topics = useMemo(
    () => speakingTopics.filter((t) => t.part === 3),
    [speakingTopics]
  );

  const filteredTopics = useMemo(() => {
    if (tab === 'part1') return speakingTopics.filter((t) => t.part === 1);
    if (tab === 'part2') return speakingTopics.filter((t) => t.part === 2);
    if (tab === 'part3') return speakingTopics.filter((t) => t.part === 3);
    if (tab === 'custom') return speakingTopics.filter((t) => t.isCustom);
    return [];
  }, [speakingTopics, tab]);

  const handleAddUserQuestion = () => {
    const trimmed = newQuestionText.trim();
    if (!trimmed) return;
    setDraftQuestions((prev) => [
      ...prev,
      { id: `usr-q-${Date.now()}-${prev.length}`, text: trimmed, source: 'user' },
    ]);
    setNewQuestionText('');
  };

  const handleSuggestAiQuestions = async () => {
    if (!customTitle.trim()) {
      setFormError(t('speakingHub.errEnterTitle'));
      return;
    }
    setFormError(null);
    setAiLoading(true);
    try {
      const res = await authorizedFetch('/api/speaking/suggest-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: customTitle.trim(),
          part: customPart,
          description: customDesc.trim(),
          existingQuestions: draftQuestions.map((q) => q.text),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('speakingHub.errGenQuestions'));
      setDraftQuestions((prev) => [...prev, ...(data.questions || [])]);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t('speakingHub.errGenQuestions'));
    } finally {
      setAiLoading(false);
    }
  };

  const handleCreateCustomTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!customTitle.trim()) {
      setFormError(t('speakingHub.errEnterTitle'));
      return;
    }

    const questionsToSave =
      customPart === 2
        ? [
            {
              id: `cue-q-${Date.now()}`,
              text: cuePrompt.trim() || `Describe ${customTitle.trim()}. Speak for 1 to 2 minutes.`,
              source: 'user' as const,
            },
          ]
        : draftQuestions.length > 0
        ? draftQuestions
        : newQuestionText.trim()
        ? [{ id: `usr-q-${Date.now()}`, text: newQuestionText.trim(), source: 'user' as const }]
        : [];

    if (customPart !== 2 && questionsToSave.length === 0) {
      setFormError(t('speakingHub.errNoQuestions'));
      return;
    }

    setSaving(true);
    try {
      const res = await authorizedFetch('/api/speaking/topics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: customTitle.trim(),
          description: customDesc.trim(),
          part: customPart,
          questions: questionsToSave,
          cueCard:
            customPart === 2
              ? {
                  prompt: cuePrompt.trim() || `Describe ${customTitle.trim()}.`,
                  bullets: cueBulletsText
                    .split('\n')
                    .map((b) => b.trim())
                    .filter(Boolean),
                }
              : undefined,
          linkedPart3TopicId: customPart === 2 && linkedPart3Id ? linkedPart3Id : undefined,
          isCustom: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('speakingHub.errCreateTopic'));
      onTopicCreated(data);
      setCustomTitle('');
      setCustomDesc('');
      setCuePrompt('');
      setCueBulletsText('');
      setDraftQuestions([]);
      setNewQuestionText('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t('speakingHub.errSave'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTopic = async (id: string) => {
    const res = await authorizedFetch(`/api/speaking/topics/${id}`, { method: 'DELETE' });
    if (res.ok) {
      onTopicDeleted(id);
    }
  };

  return (
    <div className="max-w-[1160px] mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t('speakingHub.kicker')}
          </p>
          <h1 className="text-3xl font-bold text-slate-900 mt-1">{t('speakingHub.title')}</h1>
          <p className="text-sm text-slate-600 mt-1.5 max-w-2xl">
            {t('speakingHub.subtitle')}
          </p>
        </div>
      </div>

      {/* Speaking Mode Selector */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-3 gap-3 liquid-glass-interactive">
        {(
          [
            {
              id: 'exam' as SpeakingMode,
              title: t('speakingHub.examModeTitle'),
              desc: t('speakingHub.examModeDesc'),
              icon: ShieldCheck,
            },
            {
              id: 'practice' as SpeakingMode,
              title: t('speakingHub.practiceModeTitle'),
              desc: t('speakingHub.practiceModeDesc'),
              icon: Clock,
            },
            {
              id: 'coaching' as SpeakingMode,
              title: t('speakingHub.coachingModeTitle'),
              desc: t('speakingHub.coachingModeDesc'),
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
              onClick={() => setMode(m.id)}
              className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer liquid-glass-interactive liquid-glass-clickable ${
                active
                  ? 'border-[#FF4B3A] bg-red-50/40'
                  : 'border-slate-200 hover:border-slate-300 bg-white'
              }`}
            >
              <div className="flex items-center gap-2">
                <Icon className={`w-4 h-4 ${active ? 'text-[#FF4B3A]' : 'text-slate-500'}`} />
                <span className="text-sm font-bold text-slate-900">{m.title}</span>
              </div>
              <p className="text-xs text-slate-600 mt-1">{m.desc}</p>
            </button>
          );
        })}
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'mock', label: t('speakingHub.tabFullMock') },
            { id: 'part1', label: t('speakingHub.tabPart1') },
            { id: 'part2', label: t('speakingHub.tabPart2') },
            { id: 'part3', label: t('speakingHub.tabPart3') },
            { id: 'custom', label: t('speakingHub.tabCustom') },
          ] as const
        ).map((tabItem) => (
          <button
            key={tabItem.id}
            type="button"
            onClick={() => setTab(tabItem.id)}
            className={`px-4 py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
              tab === tabItem.id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
            }`}
          >
            {tabItem.label}
          </button>
        ))}
      </div>

      {/* Full Mock List */}
      {tab === 'mock' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {speakingMockTests.map((mock) => {
            const p1 = speakingTopics.find((topic) => topic.id === mock.part1TopicId);
            const p2 = speakingTopics.find((topic) => topic.id === mock.part2TopicId);
            const p3 = speakingTopics.find((topic) => topic.id === mock.part3TopicId);
            return (
              <div
                key={mock.id}
                className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between liquid-glass-interactive"
              >
                <div>
                  <p className="text-xs text-slate-500">
                    {t('speakingHub.mockLabel', { difficulty: mock.difficulty, mins: mock.totalMinutes })}
                  </p>
                  <h2 className="text-lg font-bold text-slate-900 mt-1.5">{mock.title}</h2>
                  <p className="text-sm text-slate-600 mt-2">{mock.description}</p>
                  <div className="mt-4 pt-4 border-t border-slate-100 space-y-1.5 text-xs text-slate-700">
                    <p><span className="font-semibold">Part 1:</span> {p1?.title ?? '—'}</p>
                    <p><span className="font-semibold">Part 2 Cue Card:</span> {p2?.title ?? '—'}</p>
                    <p><span className="font-semibold">Part 3:</span> {p3?.title ?? '—'}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onStartMock(mock, mode)}
                  disabled={!p1 || !p2 || !p3}
                  className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[var(--color-action)] rounded-xl hover:bg-[var(--color-action-hover)] disabled:opacity-40 cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                  {t('speakingHub.startMockWithMode', { mode })}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Custom Topic Creator in "custom" tab */}
      {tab === 'custom' && (
        <form
          onSubmit={handleCreateCustomTopic}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 liquid-glass-interactive"
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">{t('speakingHub.createCustomTitle')}</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t('speakingHub.createCustomSubtitle')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">{t('speakingHub.topicNameLabel')}</label>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder={t('speakingHub.topicNamePlaceholder')}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{t('speakingHub.partLabel')}</label>
              <select
                value={customPart}
                onChange={(e) => setCustomPart(Number(e.target.value) as SpeakingPartNumber)}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
              >
                <option value={1}>{t('speakingHub.part1Opt')}</option>
                <option value={2}>{t('speakingHub.part2Opt')}</option>
                <option value={3}>{t('speakingHub.part3Opt')}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{t('speakingHub.descOptionalLabel')}</label>
            <input
              type="text"
              value={customDesc}
              onChange={(e) => setCustomDesc(e.target.value)}
              placeholder={t('speakingHub.descPlaceholder')}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400"
            />
          </div>

          {customPart === 2 ? (
            <div className="space-y-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('speakingHub.cueCardTaskLabel')}</label>
                <input
                  type="text"
                  value={cuePrompt}
                  onChange={(e) => setCuePrompt(e.target.value)}
                  placeholder="Describe a building you visited that impressed you."
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('speakingHub.cueBulletsLabel')}
                </label>
                <textarea
                  rows={3}
                  value={cueBulletsText}
                  onChange={(e) => setCueBulletsText(e.target.value)}
                  placeholder={'where it is\nwhen you visited it\nand explain why it impressed you'}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('speakingHub.linkPart3Label')}
                </label>
                <select
                  value={linkedPart3Id}
                  onChange={(e) => setLinkedPart3Id(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  <option value="">{t('speakingHub.noPart3Link')}</option>
                  {part3Topics.map((topic) => (
                    <option key={topic.id} value={topic.id}>
                      {topic.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div className="space-y-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">{t('speakingHub.topicQuestionsLabel')}</span>
                <button
                  type="button"
                  onClick={handleSuggestAiQuestions}
                  disabled={aiLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-purple-700 bg-purple-50 border border-purple-200 rounded-lg hover:bg-purple-100 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {aiLoading ? t('speakingHub.generatingQuestions') : t('speakingHub.suggestAiQuestions')}
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newQuestionText}
                  onChange={(e) => setNewQuestionText(e.target.value)}
                  placeholder={t('speakingHub.enterQuestionEnPlaceholder')}
                  className="flex-1 px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                />
                <button
                  type="button"
                  onClick={handleAddUserQuestion}
                  className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:border-slate-300 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t('speakingHub.addBtn')}
                </button>
              </div>

              {draftQuestions.length > 0 && (
                <ul className="space-y-2">
                  {draftQuestions.map((q) => (
                    <li
                      key={q.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded font-semibold shrink-0 ${
                            q.source === 'ai'
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {q.source === 'ai' ? t('speakingHub.tagAi') : t('speakingHub.tagMine')}
                        </span>
                        <span className="text-slate-800 truncate">{q.text}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftQuestions((prev) => prev.filter((item) => item.id !== q.id))
                        }
                        aria-label={t('speakingHub.deleteQuestionAria')}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {formError && <p className="text-xs text-red-600">{formError}</p>}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-xl hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              {saving ? t('speakingHub.savingTopic') : t('speakingHub.saveTopicBtn')}
            </button>
          </div>
        </form>
      )}

      {/* Topics Grid for Part 1 / 2 / 3 / Custom */}
      {tab !== 'mock' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredTopics.map((topic) => (
            <div
              key={topic.id}
              className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between liquid-glass-interactive"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    Part {topic.part} · {topic.difficulty} · {topic.sourceLabel}
                  </span>
                  {topic.isCustom && (
                    <button
                      type="button"
                      onClick={() => handleDeleteTopic(topic.id)}
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                      aria-label={t('speakingHub.deleteTopicAria')}
                      title={t('speakingHub.deleteTopicAria')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <h2 className="text-lg font-bold text-slate-900 mt-1.5">{topic.title}</h2>
                {topic.description && (
                  <p className="text-sm text-slate-600 mt-1.5">{topic.description}</p>
                )}

                {topic.cueCard ? (
                  <div className="mt-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1.5">
                    <p className="font-semibold text-slate-900">{topic.cueCard.prompt}</p>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {topic.cueCard.bullets.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <ul className="mt-4 space-y-1.5 text-xs text-slate-700">
                    {topic.questions.slice(0, 3).map((q) => (
                      <li key={q.id} className="flex items-start gap-2">
                        <span className="text-slate-400">•</span>
                        <span>{q.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  {topic.part === 2
                    ? t('speakingHub.part2TimeMeta')
                    : t('speakingHub.questionsMeta', { count: topic.questions.length })}{' '}
                  · {mode}
                </span>
                <button
                  type="button"
                  onClick={() => onStartTopic(topic, mode)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-xl hover:bg-blue-800 cursor-pointer"
                >
                  {t('speakingHub.startPracticeArrow')}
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
