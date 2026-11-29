import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Flame,
  Layers,
  MapPin,
} from 'lucide-react';
import type {
  ParagraphAnalysisItem,
  TextAnnotation,
} from '../types/ielts';

type ErrorDimension = 'grammar' | 'vocabulary' | 'cohesion';
type HeatmapLens = 'all' | ErrorDimension;

interface ErrorDistributionMapProps {
  essayText: string;
  annotations: TextAnnotation[];
  paragraphAnalysis?: ParagraphAnalysisItem[];
  resolvedMap: Record<
    string,
    { status: 'accepted' | 'rejected' | 'edited'; customText?: string }
  >;
  selectedAnnId: string | null;
  isRu: boolean;
  onSelectAnnotation: (annId: string) => void;
}

interface ParsedParagraph {
  number: number;
  role: string;
  start: number;
  end: number;
  text: string;
  wordCount: number;
}

function getErrorDimension(ann: TextAnnotation): ErrorDimension {
  if (
    ann.category === 'Grammar' ||
    ann.category === 'Punctuation' ||
    ann.category === 'Sentence Structure' ||
    ann.category === 'Spelling'
  ) {
    return 'grammar';
  }
  if (
    ann.category === 'Vocabulary' ||
    ann.category === 'Collocations' ||
    ann.category === 'Register and Style'
  ) {
    return 'vocabulary';
  }
  return 'cohesion';
}

function parseEssayParagraphs(
  essayText: string,
  paragraphAnalysis?: ParagraphAnalysisItem[]
): ParsedParagraph[] {
  const result: ParsedParagraph[] = [];
  const lineRegex = /[^\n]+/g;
  let match: RegExpExecArray | null;
  while ((match = lineRegex.exec(essayText)) !== null) {
    const rawLine = match[0];
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const leadingWs = rawLine.length - rawLine.trimStart().length;
    const start = match.index + leadingWs;
    const end = start + trimmed.length;
    const idx = result.length;
    const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
    const role =
      paragraphAnalysis?.[idx]?.role ||
      (idx === 0 ? 'Introduction' : 'Body');

    result.push({
      number: idx + 1,
      role,
      start,
      end,
      text: trimmed,
      wordCount,
    });
  }
  return result;
}

type HeatLevel = 0 | 1 | 2 | 3 | 4;

function getHeatLevel(densityPer100Words: number, errorCount: number): HeatLevel {
  if (errorCount === 0) return 0;
  if (densityPer100Words >= 7.0 || errorCount >= 5) return 4;
  if (densityPer100Words >= 4.6 || errorCount >= 4) return 3;
  if (densityPer100Words >= 2.6 || errorCount >= 2) return 2;
  return 1;
}

const HEAT_META: Record<
  HeatLevel,
  {
    labelRu: string;
    labelEn: string;
    swatchCls: string;
    paragraphSurfaceByLens: Record<HeatmapLens, string>;
    tileSurfaceByLens: Record<HeatmapLens, string>;
    textCls: string;
  }
> = {
  0: {
    labelRu: 'Чисто',
    labelEn: 'Clean',
    swatchCls: 'bg-emerald-50 border border-emerald-200',
    paragraphSurfaceByLens: {
      all: 'bg-white border-slate-200',
      grammar: 'bg-white border-slate-200',
      vocabulary: 'bg-white border-slate-200',
      cohesion: 'bg-white border-slate-200',
    },
    tileSurfaceByLens: {
      all: 'bg-white border-slate-200',
      grammar: 'bg-white border-slate-200',
      vocabulary: 'bg-white border-slate-200',
      cohesion: 'bg-white border-slate-200',
    },
    textCls: 'text-emerald-800',
  },
  1: {
    labelRu: 'Низкая',
    labelEn: 'Low',
    swatchCls: 'bg-amber-50 border border-amber-200',
    paragraphSurfaceByLens: {
      all: 'bg-amber-50/45 border-amber-200/80',
      grammar: 'bg-rose-50/35 border-rose-200/75',
      vocabulary: 'bg-amber-50/45 border-amber-200/80',
      cohesion: 'bg-sky-50/45 border-sky-200/80',
    },
    tileSurfaceByLens: {
      all: 'bg-amber-50/55 border-amber-200',
      grammar: 'bg-rose-50/45 border-rose-200',
      vocabulary: 'bg-amber-50/55 border-amber-200',
      cohesion: 'bg-sky-50/55 border-sky-200',
    },
    textCls: 'text-amber-800',
  },
  2: {
    labelRu: 'Средняя',
    labelEn: 'Moderate',
    swatchCls: 'bg-amber-100 border border-amber-300',
    paragraphSurfaceByLens: {
      all: 'bg-amber-50/85 border-amber-300/90',
      grammar: 'bg-rose-50/70 border-rose-300/85',
      vocabulary: 'bg-amber-100/55 border-amber-300/90',
      cohesion: 'bg-sky-50/85 border-sky-300/90',
    },
    tileSurfaceByLens: {
      all: 'bg-amber-100/65 border-amber-300',
      grammar: 'bg-rose-100/55 border-rose-300',
      vocabulary: 'bg-amber-100/70 border-amber-300',
      cohesion: 'bg-sky-100/65 border-sky-300',
    },
    textCls: 'text-amber-900',
  },
  3: {
    labelRu: 'Очаг',
    labelEn: 'Hotspot',
    swatchCls: 'bg-orange-200/80 border border-orange-300',
    paragraphSurfaceByLens: {
      all: 'bg-orange-50/90 border-orange-300',
      grammar: 'bg-rose-100/60 border-rose-300',
      vocabulary: 'bg-orange-100/55 border-orange-300',
      cohesion: 'bg-indigo-50/85 border-indigo-300',
    },
    tileSurfaceByLens: {
      all: 'bg-orange-100/80 border-orange-300',
      grammar: 'bg-rose-100/80 border-rose-300',
      vocabulary: 'bg-orange-100/80 border-orange-300',
      cohesion: 'bg-indigo-100/75 border-indigo-300',
    },
    textCls: 'text-orange-900',
  },
  4: {
    labelRu: 'Критично',
    labelEn: 'Critical',
    swatchCls: 'bg-rose-200 border border-rose-400',
    paragraphSurfaceByLens: {
      all: 'bg-rose-100/65 border-rose-300',
      grammar: 'bg-rose-100/75 border-rose-400',
      vocabulary: 'bg-amber-100/80 border-orange-400',
      cohesion: 'bg-indigo-100/70 border-indigo-400',
    },
    tileSurfaceByLens: {
      all: 'bg-rose-100/90 border-rose-400',
      grammar: 'bg-rose-100/95 border-rose-400',
      vocabulary: 'bg-orange-200/75 border-orange-400',
      cohesion: 'bg-indigo-100/90 border-indigo-400',
    },
    textCls: 'text-rose-900',
  },
};

function renderHeatIcon(level: HeatLevel, className = 'w-3.5 h-3.5 shrink-0') {
  if (level === 0) return <CheckCircle2 className={`${className} text-emerald-700`} />;
  if (level >= 3) return <Flame className={`${className} text-rose-700`} />;
  return <AlertTriangle className={`${className} text-amber-700`} />;
}

function getSpanHeatClass(ann: TextAnnotation, isSelected: boolean): string {
  const dim = getErrorDimension(ann);
  const ring = isSelected ? 'ring-2 ring-slate-900 ring-offset-1' : '';
  if (dim === 'grammar') {
    return `bg-rose-200/70 text-slate-950 border-b-2 border-rose-600 hover:bg-rose-200 ${ring}`;
  }
  if (dim === 'vocabulary') {
    return `bg-amber-200/70 text-slate-950 border-b-2 border-amber-600 hover:bg-amber-200 ${ring}`;
  }
  return `bg-sky-200/70 text-slate-950 border-b-2 border-sky-600 hover:bg-sky-200 ${ring}`;
}

export const ErrorDistributionMap: React.FC<ErrorDistributionMapProps> = ({
  essayText,
  annotations,
  paragraphAnalysis,
  resolvedMap,
  selectedAnnId,
  isRu,
  onSelectAnnotation,
}) => {
  const [lens, setLens] = useState<HeatmapLens>('all');
  const [focusedParagraph, setFocusedParagraph] = useState<number | null>(null);
  const paragraphRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const activeAnnotations = useMemo(
    () =>
      annotations
        .filter((a) => resolvedMap[a.id]?.status !== 'rejected')
        .sort((a, b) => a.startIndex - b.startIndex),
    [annotations, resolvedMap]
  );

  const paragraphs = useMemo(
    () => parseEssayParagraphs(essayText, paragraphAnalysis),
    [essayText, paragraphAnalysis]
  );

  const paragraphStats = useMemo(() => {
    return paragraphs.map((p) => {
      const inParagraph = activeAnnotations.filter(
        (a) => a.startIndex >= p.start && a.startIndex < p.end
      );
      const grammarCount = inParagraph.filter((a) => getErrorDimension(a) === 'grammar').length;
      const vocabularyCount = inParagraph.filter((a) => getErrorDimension(a) === 'vocabulary').length;
      const cohesionCount = inParagraph.filter((a) => getErrorDimension(a) === 'cohesion').length;

      const filtered =
        lens === 'all'
          ? inParagraph
          : inParagraph.filter((a) => getErrorDimension(a) === lens);

      const density =
        p.wordCount > 0 ? Number(((filtered.length / p.wordCount) * 100).toFixed(1)) : 0;
      const heatLevel = getHeatLevel(density, filtered.length);

      return {
        ...p,
        allInParagraph: inParagraph,
        filteredAnnotations: filtered,
        counts: {
          grammar: grammarCount,
          vocabulary: vocabularyCount,
          cohesion: cohesionCount,
          total: inParagraph.length,
        },
        density,
        heatLevel,
      };
    });
  }, [paragraphs, activeAnnotations, lens]);

  const totals = useMemo(() => {
    const grammar = activeAnnotations.filter((a) => getErrorDimension(a) === 'grammar').length;
    const vocabulary = activeAnnotations.filter((a) => getErrorDimension(a) === 'vocabulary').length;
    const cohesion = activeAnnotations.filter((a) => getErrorDimension(a) === 'cohesion').length;
    return {
      all: activeAnnotations.length,
      grammar,
      vocabulary,
      cohesion,
    };
  }, [activeAnnotations]);

  const peakHotspot = useMemo(() => {
    let best: (typeof paragraphStats)[number] | null = null;
    for (const p of paragraphStats) {
      if (p.filteredAnnotations.length === 0) continue;
      if (!best || p.density > best.density || (p.density === best.density && p.filteredAnnotations.length > best.filteredAnnotations.length)) {
        best = p;
      }
    }
    return best;
  }, [paragraphStats]);

  const handleParagraphJump = (pNum: number) => {
    setFocusedParagraph((prev) => (prev === pNum ? null : pNum));
    const el = paragraphRefs.current[pNum];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const renderParagraphHeatmapText = (
    p: (typeof paragraphStats)[number]
  ): React.ReactNode => {
    const pText = essayText.slice(p.start, p.end);
    const spans = [...p.filteredAnnotations].sort((a, b) => a.startIndex - b.startIndex);

    // Split paragraph into sentence slices to add warm thermal halo behind dense-error sentences
    const sentenceRegex = /[^.!?]+(?:[.!?]+|$)/g;
    const sentenceMatches: Array<{ start: number; end: number }> = [];
    let sm: RegExpExecArray | null;
    while ((sm = sentenceRegex.exec(pText)) !== null) {
      if (sm[0].length === 0) break;
      sentenceMatches.push({
        start: p.start + sm.index,
        end: p.start + sm.index + sm[0].length,
      });
    }
    if (sentenceMatches.length === 0) {
      sentenceMatches.push({ start: p.start, end: p.end });
    }

    return sentenceMatches.map((sen, sIdx) => {
      const senAnnotations = spans.filter(
        (a) => a.startIndex >= sen.start && a.startIndex < sen.end
      );
      const isDenseCluster = senAnnotations.length >= 2;
      const clusterCls = isDenseCluster
        ? lens === 'cohesion'
          ? 'bg-sky-100/80 rounded px-0.5'
          : lens === 'vocabulary'
          ? 'bg-amber-100/85 rounded px-0.5'
          : 'bg-rose-100/80 rounded px-0.5'
        : '';

      const nodes: React.ReactNode[] = [];
      let cursor = sen.start;

      for (const ann of senAnnotations) {
        const clampedStart = Math.max(cursor, ann.startIndex);
        const clampedEnd = Math.min(sen.end, ann.endIndex);
        if (clampedEnd <= clampedStart) continue;

        if (clampedStart > cursor) {
          nodes.push(
            <span key={`txt-${cursor}`}>{essayText.slice(cursor, clampedStart)}</span>
          );
        }

        const isSelected = selectedAnnId === ann.id;
        nodes.push(
          <button
            key={ann.id}
            type="button"
            onClick={() => onSelectAnnotation(ann.id)}
            className={`inline text-left px-0.5 rounded-sm transition-colors cursor-pointer ${getSpanHeatClass(
              ann,
              isSelected
            )}`}
            title={`${ann.category}: ${ann.correction}`}
          >
            {essayText.slice(clampedStart, clampedEnd)}
          </button>
        );
        cursor = clampedEnd;
      }

      if (cursor < sen.end) {
        nodes.push(<span key={`tail-${cursor}`}>{essayText.slice(cursor, sen.end)}</span>);
      }

      return (
        <span key={`sen-${sIdx}`} className={clusterCls}>
          {nodes}
        </span>
      );
    });
  };

  if (paragraphs.length === 0) {
    return null;
  }

  const maxDensity = Math.max(
    1,
    ...paragraphStats.map((p) => p.density)
  );

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      {/* Header & Category Lens Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200/80">
        <div className="space-y-1 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <MapPin className="w-4 h-4 text-rose-700 shrink-0" />
            <h2 className="text-lg font-semibold text-slate-900 text-balance">
              {isRu ? 'Карта распределения ошибок (Error Distribution Map)' : 'Error Distribution Map'}
            </h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            {isRu
              ? 'Тепловая карта поверх текста эссе: определяет абзацы и предложения с наибольшей концентрацией грамматических, лексических и логико-когезивных ошибок.'
              : 'Thermal heatmap overlaid across your essay text to pinpoint paragraphs and sentences with high concentrations of grammar, vocabulary, or cohesion errors.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              { id: 'all', label: isRu ? `Все (${totals.all})` : `All (${totals.all})` },
              { id: 'grammar', label: isRu ? `Грамматика (${totals.grammar})` : `Grammar (${totals.grammar})` },
              { id: 'vocabulary', label: isRu ? `Лексика (${totals.vocabulary})` : `Vocabulary (${totals.vocabulary})` },
              { id: 'cohesion', label: isRu ? `Связность (${totals.cohesion})` : `Cohesion (${totals.cohesion})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setLens(tab.id)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 font-mono tabular-nums ${
                lens === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Hotspot Callout + Paragraph Density Minimap */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-700">
            <Layers className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="font-semibold text-slate-900">
              {isRu ? 'Концентрация ошибок по абзацам' : 'Paragraph Error Concentration'}
            </span>
          </div>
          {peakHotspot ? (
            <span className="text-slate-700 font-mono tabular-nums">
              {isRu ? 'Главный очаг' : 'Peak hotspot'}:{' '}
              <strong className="text-rose-800">
                P{peakHotspot.number} ({peakHotspot.role})
              </strong>{' '}
              · {peakHotspot.filteredAnnotations.length}{' '}
              {isRu ? 'замеч.' : 'errors'} · {peakHotspot.density}/100{isRu ? 'сл.' : 'w'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-emerald-800 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
              {isRu
                ? 'В выбранной категории ошибок по абзацам не обнаружено.'
                : 'No active errors detected under the selected filter.'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {paragraphStats.map((p) => {
            const meta = HEAT_META[p.heatLevel];
            const isFocused = focusedParagraph === p.number;
            const barWidth = p.filteredAnnotations.length === 0
              ? 0
              : Math.max(12, Math.min(100, Math.round((p.density / maxDensity) * 100)));

            return (
              <button
                key={p.number}
                type="button"
                onClick={() => handleParagraphJump(p.number)}
                className={`text-left rounded-lg border p-3 transition-all cursor-pointer space-y-2 ${
                  meta.tileSurfaceByLens[lens]
                } ${isFocused ? 'ring-2 ring-slate-900' : 'hover:border-slate-400'}`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900 font-mono tabular-nums truncate">
                    P{p.number} · {p.role}
                  </span>
                  <span className={`inline-flex items-center gap-1 font-medium shrink-0 ${meta.textCls}`}>
                    {renderHeatIcon(p.heatLevel, 'w-3 h-3 shrink-0')}
                    {isRu ? meta.labelRu : meta.labelEn}
                  </span>
                </div>

                <div className="h-1.5 w-full bg-white/80 border border-slate-200/70 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      p.heatLevel >= 4
                        ? 'bg-rose-600'
                        : p.heatLevel === 3
                        ? 'bg-orange-500'
                        : p.heatLevel === 2
                        ? 'bg-amber-500'
                        : p.heatLevel === 1
                        ? 'bg-amber-400'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 font-mono tabular-nums">
                  <span>
                    {p.filteredAnnotations.length}{' '}
                    {isRu ? 'ошиб.' : 'err'} · {p.density}/100{isRu ? 'с' : 'w'}
                  </span>
                  <span>
                    G:{p.counts.grammar} · V:{p.counts.vocabulary} · C:{p.counts.cohesion}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Thermal Heatmap Overlaid on Essay Text */}
      <div className="space-y-3 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-800">
            {isRu
              ? 'Тепловая карта по тексту эссе (нажмите на выделенный фрагмент для разбора)'
              : 'Heatmap Over Essay Text (Click any highlighted span to inspect)'}
          </p>
          {focusedParagraph !== null && (
            <button
              type="button"
              onClick={() => setFocusedParagraph(null)}
              className="text-xs font-medium text-sky-700 hover:text-sky-900 underline underline-offset-2 cursor-pointer"
            >
              {isRu ? 'Сбросить фокус абзаца' : 'Clear paragraph focus'}
            </button>
          )}
        </div>

        <div className="space-y-3 bg-slate-50/60 border border-slate-200 rounded-xl p-4">
          {paragraphStats.map((p) => {
            const meta = HEAT_META[p.heatLevel];
            const isDimmed = focusedParagraph !== null && focusedParagraph !== p.number;

            return (
              <div
                key={p.number}
                ref={(el) => {
                  paragraphRefs.current[p.number] = el;
                }}
                className={`rounded-lg border p-4 space-y-2.5 transition-opacity ${
                  meta.paragraphSurfaceByLens[lens]
                } ${focusedParagraph === p.number ? 'ring-2 ring-slate-900/80' : ''} ${
                  isDimmed ? 'opacity-45' : 'opacity-100'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-900/10 text-xs">
                  <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-slate-700">
                    <span className="font-semibold text-slate-900 font-sans">
                      {isRu ? `Абзац ${p.number}` : `Paragraph ${p.number}`} · {p.role}
                    </span>
                    <span aria-hidden="true" className="text-slate-400">·</span>
                    <span>
                      {p.wordCount} {isRu ? 'сл.' : 'words'}
                    </span>
                    <span aria-hidden="true" className="text-slate-400">·</span>
                    <span>
                      G:{p.counts.grammar} / V:{p.counts.vocabulary} / C:{p.counts.cohesion}
                    </span>
                  </div>

                  <div className={`inline-flex items-center gap-1.5 text-xs font-semibold font-mono tabular-nums ${meta.textCls}`}>
                    {renderHeatIcon(p.heatLevel, 'w-3.5 h-3.5 shrink-0')}
                    <span className="font-sans">
                      {isRu ? meta.labelRu : meta.labelEn}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {p.filteredAnnotations.length} ({p.density}/100{isRu ? 'с' : 'w'})
                    </span>
                  </div>
                </div>

                <p className="text-[14.5px] leading-[1.85] text-slate-900 whitespace-pre-wrap">
                  {renderParagraphHeatmapText(p)}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Thermal Scale & Dimension Legend */}
      <div className="pt-3 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-4 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold text-slate-800">
            {isRu ? 'Плотность:' : 'Heat scale:'}
          </span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span key={lvl} className="inline-flex items-center gap-1.5">
              <span className={`w-3 h-3 rounded-sm inline-block ${HEAT_META[lvl].swatchCls}`} />
              <span>{isRu ? HEAT_META[lvl].labelRu : HEAT_META[lvl].labelEn}</span>
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-1.5 bg-rose-500 rounded-sm inline-block" />
            {isRu ? 'Грамматика' : 'Grammar'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-1.5 bg-amber-500 rounded-sm inline-block" />
            {isRu ? 'Лексика' : 'Vocabulary'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-1.5 bg-sky-500 rounded-sm inline-block" />
            {isRu ? 'Связность и логика' : 'Cohesion & Logic'}
          </span>
        </div>
      </div>
    </section>
  );
};
