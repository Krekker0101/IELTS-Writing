import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, BookOpen, Info, Quote, Target, X } from 'lucide-react';
import type { CriterionDescriptorTooltipModel } from '../utils/ieltsBandDescriptors';

interface CriterionDescriptorTooltipProps {
  criterionName: string;
  model: CriterionDescriptorTooltipModel;
  align?: 'left' | 'right';
  isRu: boolean;
}

export const CriterionDescriptorTooltip: React.FC<CriterionDescriptorTooltipProps> = ({
  criterionName,
  model,
  align = 'right',
  isRu,
}) => {
  const [isHovered, setIsHovered] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const tooltipId = useId();

  const isOpen = isPinned || isHovered;
  const lowerInt = Math.floor(Math.max(2, Math.min(9, model.awardedBand)));

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsPinned(false);
        setIsHovered(false);
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsPinned(false);
        setIsHovered(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const handleMouseEnter = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    if (isPinned) return;
    closeTimerRef.current = window.setTimeout(() => {
      setIsHovered(false);
    }, 120);
  };

  const alignmentClasses =
    align === 'left'
      ? 'right-0 md:right-auto md:left-0'
      : 'right-0';

  return (
    <div
      ref={containerRef}
      className="relative inline-flex items-center"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        aria-describedby={isOpen ? tooltipId : undefined}
        aria-label={
          isRu
            ? `Info: официальный дескриптор IELTS для ${criterionName} (${model.awardedBand.toFixed(1)})`
            : `Info: IELTS Public Band Descriptor for ${criterionName} (${model.awardedBand.toFixed(1)})`
        }
        onClick={() => setIsPinned((prev) => !prev)}
        onFocus={() => setIsHovered(true)}
        onBlur={(e) => {
          if (!isPinned && !containerRef.current?.contains(e.relatedTarget as Node | null)) {
            setIsHovered(false);
          }
        }}
        className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
          isOpen
            ? 'bg-blue-700 border-blue-700 text-white'
            : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-300 hover:bg-blue-50/70'
        }`}
        title={
          isRu
            ? 'Info: ключевые фразы официального дескриптора IELTS и причины балла'
            : 'Info: Official IELTS Public Band Descriptor phrases & score breakdown'
        }
      >
        <Info className="w-3.5 h-3.5 shrink-0" />
        <span>Info</span>
      </button>

      {isOpen && (
        <div
          id={tooltipId}
          role="tooltip"
          className={`absolute top-full mt-2 z-40 w-[340px] sm:w-[430px] max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-xl shadow-2xl p-4 text-left space-y-3 ${alignmentClasses}`}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-slate-100">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                {model.bandTierHeadline}
              </p>
              <h4 className="text-sm font-semibold text-slate-900 mt-0.5">
                {criterionName} ·{' '}
                <span className="font-mono tabular-nums text-blue-700">
                  {model.awardedBand.toFixed(1)}
                </span>
              </h4>
            </div>
            {isPinned && (
              <button
                type="button"
                onClick={() => {
                  setIsPinned(false);
                  setIsHovered(false);
                }}
                aria-label={isRu ? 'Закрыть подсказку' : 'Close descriptor tooltip'}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Official IELTS Public Band Descriptor Key Phrases */}
          {model.officialKeyPhrases.length > 0 && (
            <div className="p-3 rounded-lg bg-indigo-50/70 border border-indigo-200/80 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-950">
                <Quote className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                <span>
                  {isRu
                    ? `Ключевые формулировки IELTS Public Band Descriptors (Band ${lowerInt})`
                    : `IELTS Public Band Descriptor Key Phrases (Band ${lowerInt})`}
                </span>
              </div>
              <ul className="space-y-1">
                {model.officialKeyPhrases.map((phrase, idx) => (
                  <li
                    key={idx}
                    className="text-[11px] text-indigo-950/90 leading-snug pl-2.5 border-l-2 border-indigo-400 italic"
                  >
                    “{phrase}”
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Descriptor Interpretation & Core Criteria */}
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800">
              <BookOpen className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              <span>
                {isRu ? 'Что означает эта оценка' : 'Why this Band mark applies'}
              </span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">{model.descriptorSummary}</p>
            <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-600">
              {model.descriptorBullets.map((b, idx) => (
                <li key={idx}>{b}</li>
              ))}
            </ul>
          </div>

          {/* Specific Essay Weaknesses */}
          {model.whyAwardedWeaknesses.length > 0 && (
            <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200/80 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-900">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>
                  {isRu
                    ? 'Конкретные причины оценки в вашей работе'
                    : 'Specific weaknesses behind this score'}
                </span>
              </div>
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-amber-950/90 leading-relaxed">
                {model.whyAwardedWeaknesses.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Next Band Target */}
          <div className="p-3 rounded-lg bg-blue-50/60 border border-blue-200/70 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-900">
              <Target className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              <span>
                {model.nextBandTarget !== null
                  ? isRu
                    ? `Путь к Band ${model.nextBandTarget.toFixed(1)}+`
                    : `To reach Band ${model.nextBandTarget.toFixed(1)}+`
                  : isRu
                  ? 'Уровень Band 9.0'
                  : 'Band 9.0 Benchmark'}
              </span>
            </div>
            <p className="text-[11px] text-blue-950/90 leading-relaxed">{model.nextBandGap}</p>
            {model.nextBandKeyPhrases.length > 0 && (
              <p className="text-[11px] text-blue-900/80 italic leading-snug">
                {isRu ? 'Целевой ориентир: ' : 'Target descriptor phrase: '}
                “{model.nextBandKeyPhrases[0]}”
              </p>
            )}
            {model.actionSteps.length > 0 && (
              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-blue-900/90">
                {model.actionSteps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
