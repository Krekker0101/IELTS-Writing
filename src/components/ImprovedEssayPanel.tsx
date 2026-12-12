import React, { useMemo, useState } from 'react';
import { AlertCircle, BookOpen, CheckCircle2, Cpu, Crown, Loader2, Sparkles } from 'lucide-react';
import type {
  EssayVersionGenerationMode,
  GeneratedEssayVersion,
  Submission,
  TaskNumber,
} from '../types/ielts';
import { authorizedFetch } from '../utils/apiFetch';
import { VipUpgradePrompt } from './SubscriptionPricingView';

interface ImprovedEssayPanelProps {
  submissionId: string;
  taskNumber: TaskNumber;
  originalEssay: string;
  existingVersions?: GeneratedEssayVersion[];
  defaultEngine: 'internal' | 'external';
  onSubmissionUpdated: (updated: Submission) => void;
  hasVipAccess?: boolean;
  onOpenPricing?: () => void;
}

const VIP_ESSAY_MODES = new Set<EssayVersionGenerationMode>([
  'band7_plus',
  'band8_demo',
  'model_answer',
]);

const MODE_LABELS: Array<{
  id: EssayVersionGenerationMode;
  label: string;
  desc: string;
  vip?: boolean;
}> = [
  {
    id: 'corrected',
    label: 'Исправленная (Corrected)',
    desc: 'Устраняет грамматические, орфографические и пунктуационные ошибки с сохранением вашего стиля.',
  },
  {
    id: 'improved',
    label: 'Улучшенная (Improved)',
    desc: 'Усиливает лексические коллокации, связки и естественность формулировок.',
  },
  {
    id: 'band7_plus',
    label: 'Уровень Band 7.0+',
    desc: 'Демонстрирует устойчивую структуру, точные сравнения/аргументы и академический регистр.',
    vip: true,
  },
  {
    id: 'band8_demo',
    label: 'Уровень Band 8.0+ Demo',
    desc: 'Образец высокого уровня со сложным синтаксисом и точной лексикой по теме.',
    vip: true,
  },
  {
    id: 'model_answer',
    label: 'Model Answer',
    desc: 'Эталонный вариант ответа для сравнения структуры, обзора и аргументации.',
    vip: true,
  },
];

export const ImprovedEssayPanel: React.FC<ImprovedEssayPanelProps> = ({
  submissionId,
  taskNumber,
  originalEssay,
  existingVersions = [],
  defaultEngine,
  onSubmissionUpdated,
  hasVipAccess = true,
  onOpenPricing,
}) => {
  const [selectedMode, setSelectedMode] = useState<EssayVersionGenerationMode>('corrected');
  const [engine, setEngine] = useState<'internal' | 'external'>(
    !hasVipAccess && defaultEngine === 'external' ? 'internal' : defaultEngine
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [compareSideBySide, setCompareSideBySide] = useState(true);
  const [activeVersionId, setActiveVersionId] = useState<string | null>(
    existingVersions[0]?.id ?? null
  );

  const selectedRequiresVip =
    !hasVipAccess && (VIP_ESSAY_MODES.has(selectedMode) || engine === 'external');

  const activeVersion = useMemo(() => {
    if (existingVersions.length === 0) return null;
    return (
      existingVersions.find((v) => v.id === activeVersionId) ??
      existingVersions.find((v) => v.mode === selectedMode && v.engineUsed === (engine === 'external' ? 'external_ai' : 'internal')) ??
      existingVersions[0]
    );
  }, [existingVersions, activeVersionId, selectedMode, engine]);

  const handleGenerate = async () => {
    if (selectedRequiresVip) {
      onOpenPricing?.();
      return;
    }
    setErrorMsg(null);
    setIsGenerating(true);
    try {
      const res = await authorizedFetch(`/api/submissions/${submissionId}/generate-version`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskNumber,
          mode: selectedMode,
          engine,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 403 && data?.code === 'VIP_REQUIRED') {
          onOpenPricing?.();
          return;
        }
        throw new Error(data.error || 'Не удалось сгенерировать версию ответа.');
      }
      if (data.version) {
        setActiveVersionId((data.version as GeneratedEssayVersion).id);
      }
      if (data.submission) {
        onSubmissionUpdated(data.submission as Submission);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка генерации варианта ответа.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Исходный текст студента остаётся неизменным · Учебная демонстрация
          </p>
          <h2 className="text-xl font-semibold text-slate-900 mt-1">
            Генератор улучшенных версий и Model Answer
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setEngine('internal')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                engine === 'internal'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              Internal
            </button>
            <button
              type="button"
              onClick={() => setEngine('external')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                engine === 'external'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              External AI {!hasVipAccess && '· VIP'}
            </button>
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Генерация…
              </>
            ) : selectedRequiresVip ? (
              <>
                <Crown className="w-3.5 h-3.5 text-amber-300" />
                Открыть VIP-генерацию
              </>
            ) : (
              <>
                <BookOpen className="w-3.5 h-3.5" />
                Сгенерировать вариант
              </>
            )}
          </button>
        </div>
      </div>

      {/* Mode Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {MODE_LABELS.map((m) => {
          const active = selectedMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setSelectedMode(m.id)}
              className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                active
                  ? 'border-blue-700 bg-blue-50/60'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <p className={`text-xs font-semibold ${active ? 'text-blue-900' : 'text-slate-900'}`}>
                  {m.label}
                </p>
                {m.vip && !hasVipAccess && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#FF4B3A] shrink-0">
                    <Crown className="w-3 h-3" />
                    VIP
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-600 mt-1 leading-snug">{m.desc}</p>
            </button>
          );
        })}
      </div>

      {selectedRequiresVip && (
        <VipUpgradePrompt
          compact
          featureTitle="Эталоны Band 7.0+ / Band 8.0+ / Model Answer и External AI (VIP)"
          featureDescription="Бесплатно доступны режимы Corrected и Improved на внутреннем движке. Переработка вашего текста до уровня Band 7.0–8.0+ и генерация эталонных Model Answer открываются с VIP-подпиской."
          onOpenPricing={() => onOpenPricing?.()}
        />
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Existing Versions Switcher */}
      {existingVersions.length > 0 && activeVersion && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {existingVersions.map((ver) => (
                <button
                  key={ver.id}
                  type="button"
                  onClick={() => setActiveVersionId(ver.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    activeVersion.id === ver.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {MODE_LABELS.find((m) => m.id === ver.mode)?.label ?? ver.mode} ·{' '}
                  {ver.engineUsed === 'external_ai' ? 'AI' : 'Internal'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setCompareSideBySide((v) => !v)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {compareSideBySide ? 'Показать только новый вариант' : 'Сравнить с оригиналом'}
            </button>
          </div>

          <div
            className={`grid gap-5 ${
              compareSideBySide ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {compareSideBySide && (
              <div className="p-5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <p className="text-xs font-semibold text-slate-600">
                  Исходный текст студента (без изменений)
                </p>
                <div className="text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
                  {originalEssay}
                </div>
              </div>
            )}

            <div className="p-5 rounded-xl border border-blue-200 bg-blue-50/20 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-blue-900">
                  {MODE_LABELS.find((m) => m.id === activeVersion.mode)?.label ??
                    activeVersion.mode}
                </span>
                <span className="text-slate-500 font-mono tabular-nums">
                  {activeVersion.text.trim().split(/\s+/).filter(Boolean).length} слов
                </span>
              </div>
              <div className="text-sm leading-relaxed text-slate-900 whitespace-pre-wrap">
                {activeVersion.text}
              </div>
            </div>
          </div>

          {activeVersion.keyChanges.length > 0 && (
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
              <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                Ключевые улучшения ({activeVersion.keyChanges.length})
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {activeVersion.keyChanges.map((chg, idx) => (
                  <div key={idx} className="p-3 rounded-lg bg-white border border-slate-200 space-y-1">
                    <p className="text-[11px] font-semibold text-slate-500">{chg.category}</p>
                    {chg.before && (
                      <p className="text-red-700 line-through">{chg.before}</p>
                    )}
                    <p className="text-emerald-800 font-medium">→ {chg.after}</p>
                    <p className="text-slate-600">{chg.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5">
            {activeVersion.disclaimer}
          </p>
        </div>
      )}
    </section>
  );
};
