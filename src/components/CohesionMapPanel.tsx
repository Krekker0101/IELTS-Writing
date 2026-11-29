import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Link2,
  XCircle,
} from 'lucide-react';
import type {
  FlowAndCohesionCritique,
  ParagraphAnalysisItem,
  ParagraphTransitionAudit,
  ParagraphTransitionLinkType,
  TextAnnotation,
} from '../types/ielts';

interface CohesionMapPanelProps {
  flow?: FlowAndCohesionCritique;
  essayText: string;
  paragraphAnalysis?: ParagraphAnalysisItem[];
  coherenceBand?: number;
  annotations: TextAnnotation[];
  isRu: boolean;
  onJumpToAnnotation?: (annId: string) => void;
}

type SelectionTarget =
  | { kind: 'transition'; index: number }
  | { kind: 'paragraph'; paragraphNumber: number };

const FALLBACK_MARKERS = {
  additive: ['moreover', 'furthermore', 'in addition', 'additionally', 'besides', 'similarly', 'likewise'],
  contrastive: ['however', 'nevertheless', 'nonetheless', 'on the other hand', 'in contrast', 'by contrast', 'conversely', 'whereas', 'although', 'despite'],
  causal: ['therefore', 'consequently', 'as a result', 'thus', 'hence', 'accordingly', 'because', 'due to'],
  exemplifying: ['for example', 'for instance', 'such as', 'specifically', 'in particular', 'notably'],
  sequencing: ['firstly', 'secondly', 'thirdly', 'finally', 'initially', 'subsequently', 'meanwhile', 'overall'],
  conclusive: ['in conclusion', 'to conclude', 'to sum up', 'in summary', 'ultimately', 'all in all'],
} as const;

const FALLBACK_STOP = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from',
  'as', 'is', 'are', 'was', 'were', 'be', 'been', 'have', 'has', 'had', 'this', 'that', 'these',
  'those', 'it', 'its', 'they', 'their', 'which', 'who', 'where', 'when', 'while', 'will', 'would',
  'could', 'should', 'can', 'may', 'people', 'more', 'most', 'very', 'also', 'many', 'some', 'such',
]);

function buildClientFallbackFlow(
  essayText: string,
  paragraphAnalysis: ParagraphAnalysisItem[] | undefined,
  isRu: boolean
): FlowAndCohesionCritique {
  const lower = essayText.toLowerCase();
  const extract = (list: readonly string[]) =>
    list.filter((m) => new RegExp(`\\b${m.replace(/\s+/g, '\\s+')}\\b`, 'i').test(lower));

  const additive = extract(FALLBACK_MARKERS.additive);
  const contrastive = extract(FALLBACK_MARKERS.contrastive);
  const causal = extract(FALLBACK_MARKERS.causal);
  const exemplifying = extract(FALLBACK_MARKERS.exemplifying);
  const sequencing = extract(FALLBACK_MARKERS.sequencing);
  const conclusive = extract(FALLBACK_MARKERS.conclusive);

  const refMatches = lower.match(/\b(this|these|those|such|their|thereby|former|latter)\b/g) ?? [];
  const paraTexts = essayText
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && p.split(/\s+/).length >= 8);

  const getTokens = (t: string) =>
    new Set(
      t
        .toLowerCase()
        .replace(/[^a-z\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !FALLBACK_STOP.has(w))
    );

  const paragraphTransitions: ParagraphTransitionAudit[] = [];
  for (let i = 1; i < paraTexts.length; i++) {
    const prevTokens = getTokens(paraTexts[i - 1]);
    const currTokens = getTokens(paraTexts[i]);
    const shared = Array.from(currTokens).filter((w) => prevTokens.has(w)).slice(0, 5);
    const firstSentence = (paraTexts[i].split(/(?<=[.!?])\s+/)[0] || '').toLowerCase();
    const boundaryMarkers = [
      ...additive,
      ...contrastive,
      ...causal,
      ...exemplifying,
      ...sequencing,
      ...conclusive,
    ].filter((m) => firstSentence.includes(m));
    const hasContrast = contrastive.some((m) => firstSentence.includes(m));
    const hasConclusive = conclusive.some((m) => firstSentence.includes(m));
    const continuityScore = Number(
      Math.min(0.95, Math.max(0.1, shared.length * 0.22 + (boundaryMarkers.length > 0 ? 0.2 : 0))).toFixed(2)
    );
    const linkType: ParagraphTransitionLinkType = hasConclusive && i === paraTexts.length - 1
      ? 'conclusive_synthesis'
      : hasContrast
      ? 'contrastive_pivot'
      : shared.length === 0 && !boundaryMarkers.length
      ? 'abrupt_shift'
      : 'builds_on_previous';

    const fromRole = paragraphAnalysis?.[i - 1]?.role || (i === 1 ? 'Introduction' : 'Body');
    const toRole = paragraphAnalysis?.[i]?.role || (i === paraTexts.length - 1 ? 'Conclusion' : 'Body');

    paragraphTransitions.push({
      fromParagraph: i,
      toParagraph: i + 1,
      fromRole,
      toRole,
      linkType,
      continuityScore,
      discourseMarkersUsed: boundaryMarkers.slice(0, 4),
      bridgingConcepts: shared,
      critique:
        linkType === 'abrupt_shift'
          ? isRu
            ? `Переход к абзацу ${i + 1} выглядит резким: мало общих концептов с абзацем ${i}.`
            : `Transition into Paragraph ${i + 1} appears abrupt with minimal lexical bridging from Paragraph ${i}.`
          : isRu
          ? `Абзац ${i + 1} логически связан с предыдущим блоком${shared.length > 0 ? ` через ключевые понятия (${shared.slice(0, 3).join(', ')})` : ''}.`
          : `Paragraph ${i + 1} builds upon Paragraph ${i}${shared.length > 0 ? ` through shared concepts (${shared.slice(0, 3).join(', ')})` : ''}.`,
    });
  }

  const abruptCount = paragraphTransitions.filter((t) => t.linkType === 'abrupt_shift').length;
  const fragmentationSeverity = abruptCount >= 2 ? 'severe' : abruptCount === 1 ? 'moderate' : 'none';
  const overallFlowScore = Math.max(
    25,
    Math.min(
      95,
      Math.round(
        (paragraphTransitions.length > 0
          ? paragraphTransitions.reduce((s, t) => s + t.continuityScore, 0) / paragraphTransitions.length
          : 0.45) *
          85 +
          Math.min(15, refMatches.length * 2)
      )
    )
  );

  return {
    overallFlowScore,
    cohesionBandCeilingImpact:
      fragmentationSeverity === 'none'
        ? isRu
          ? 'Тематическая целостность выдержана на уровне абзацев.'
          : 'Paragraph-level thematic progression is intact.'
        : isRu
        ? 'Обнаружены резкие смысловые переходы между абзацами, ограничивающие Coherence & Cohesion.'
        : 'Abrupt inter-paragraph shifts limit Coherence & Cohesion progression.',
    thematicFragmentationDetected: fragmentationSeverity !== 'none',
    fragmentationSeverity,
    fragmentationPenaltyApplied: fragmentationSeverity === 'severe' ? 1.0 : fragmentationSeverity === 'moderate' ? 0.5 : 0,
    discourseMarkers: {
      additive,
      contrastive,
      causal,
      exemplifying,
      sequencing,
      conclusive,
      referencingPronounsCount: refMatches.length,
      mechanicalOpenerCount: 0,
      repeatedMarkers: [],
    },
    paragraphTransitions,
    strengths: [
      isRu
        ? `Зафиксировано ${refMatches.length} местоименных/указательных отсылок (this/such/their).`
        : `Detected ${refMatches.length} referential cohesion links (this/such/their).`,
    ],
    weaknesses:
      abruptCount > 0
        ? [
            isRu
              ? `Выявлено ${abruptCount} резких смысловых перехода между абзацами.`
              : `Detected ${abruptCount} abrupt thematic shift(s) across paragraphs.`,
          ]
        : [],
    actionableFixes: [
      isRu
        ? 'Усиливайте связь абзацев через отсылки к предыдущей мысли в первом предложении нового блока.'
        : 'Strengthen paragraph openings by explicitly linking back to the previous paragraph’s core idea.',
    ],
    summary: isRu
      ? `Индекс связности текста: ${overallFlowScore}/100.`
      : `Overall flow & cohesion index: ${overallFlowScore}/100.`,
  };
}

function getParagraphBounds(essayText: string): Array<{ number: number; start: number; end: number }> {
  const bounds: Array<{ number: number; start: number; end: number }> = [];
  const regex = /[^\r\n]+(?:\r?\n(?![ \t]*\r?\n)[^\r\n]+)*/g;
  let match: RegExpExecArray | null;
  let idx = 1;
  while ((match = regex.exec(essayText)) !== null) {
    bounds.push({
      number: idx++,
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return bounds;
}

const LINK_STYLE_MAP: Record<
  ParagraphTransitionLinkType,
  {
    stroke: string;
    dash?: string;
    textCls: string;
    surfaceCls: string;
    labelRu: string;
    labelEn: string;
  }
> = {
  builds_on_previous: {
    stroke: '#059669',
    textCls: 'text-emerald-800',
    surfaceCls: 'bg-emerald-50/70 border-emerald-300',
    labelRu: 'Развивает идею',
    labelEn: 'Builds on prev',
  },
  contrastive_pivot: {
    stroke: '#0284C7',
    textCls: 'text-sky-800',
    surfaceCls: 'bg-sky-50/70 border-sky-300',
    labelRu: 'Контрастный поворот',
    labelEn: 'Contrastive pivot',
  },
  conclusive_synthesis: {
    stroke: '#475569',
    textCls: 'text-slate-800',
    surfaceCls: 'bg-slate-100/80 border-slate-300',
    labelRu: 'Итоговый синтез',
    labelEn: 'Synthesis',
  },
  repetitive_stall: {
    stroke: '#D97706',
    dash: '5 4',
    textCls: 'text-amber-800',
    surfaceCls: 'bg-amber-50/80 border-amber-300',
    labelRu: 'Повтор / застой',
    labelEn: 'Repetitive stall',
  },
  abrupt_shift: {
    stroke: '#DC2626',
    dash: '4 4',
    textCls: 'text-red-800',
    surfaceCls: 'bg-red-50/80 border-red-300',
    labelRu: 'Тематический разрыв',
    labelEn: 'Abrupt break',
  },
};

function renderLinkIcon(linkType: ParagraphTransitionLinkType, className = 'w-3.5 h-3.5 shrink-0') {
  if (linkType === 'builds_on_previous') return <CheckCircle2 className={`${className} text-emerald-700`} />;
  if (linkType === 'contrastive_pivot') return <ArrowLeftRight className={`${className} text-sky-700`} />;
  if (linkType === 'conclusive_synthesis') return <Link2 className={`${className} text-slate-700`} />;
  if (linkType === 'repetitive_stall') return <AlertTriangle className={`${className} text-amber-700`} />;
  return <XCircle className={`${className} text-red-700`} />;
}

export const CohesionMapPanel: React.FC<CohesionMapPanelProps> = ({
  flow: providedFlow,
  essayText,
  paragraphAnalysis,
  coherenceBand,
  annotations,
  isRu,
  onJumpToAnnotation,
}) => {
  const flow = useMemo(
    () => providedFlow ?? buildClientFallbackFlow(essayText, paragraphAnalysis, isRu),
    [providedFlow, essayText, paragraphAnalysis, isRu]
  );
  const transitions = flow.paragraphTransitions;
  const hasBreaksOrStalls = transitions.some(
    (t) => t.linkType === 'abrupt_shift' || t.linkType === 'repetitive_stall'
  );

  const [mapFilter, setMapFilter] = useState<'all' | 'issues'>('all');

  const defaultSelection = useMemo<SelectionTarget>(() => {
    if (transitions.length === 0) {
      return { kind: 'paragraph', paragraphNumber: 1 };
    }
    const firstIssueIdx = transitions.findIndex(
      (t) => t.linkType === 'abrupt_shift' || t.linkType === 'repetitive_stall'
    );
    return { kind: 'transition', index: firstIssueIdx >= 0 ? firstIssueIdx : 0 };
  }, [transitions]);

  const [selection, setSelection] = useState<SelectionTarget>(defaultSelection);

  useEffect(() => {
    setSelection(defaultSelection);
  }, [defaultSelection]);

  const paragraphBounds = useMemo(() => getParagraphBounds(essayText), [essayText]);

  const paragraphNodes = useMemo(() => {
    const analysisByNum = new Map<number, ParagraphAnalysisItem>();
    for (const item of paragraphAnalysis ?? []) {
      analysisByNum.set(item.index + 1, item);
    }

    const orderedNums: number[] = [];
    const roleByNum = new Map<number, string>();
    for (const tr of transitions) {
      if (!orderedNums.includes(tr.fromParagraph)) orderedNums.push(tr.fromParagraph);
      if (!orderedNums.includes(tr.toParagraph)) orderedNums.push(tr.toParagraph);
      if (!roleByNum.has(tr.fromParagraph)) roleByNum.set(tr.fromParagraph, tr.fromRole);
      if (!roleByNum.has(tr.toParagraph)) roleByNum.set(tr.toParagraph, tr.toRole);
    }

    if (orderedNums.length === 0) {
      if (paragraphAnalysis && paragraphAnalysis.length > 0) {
        for (const p of paragraphAnalysis) {
          orderedNums.push(p.index + 1);
          roleByNum.set(p.index + 1, p.role);
        }
      } else {
        orderedNums.push(1);
        roleByNum.set(1, 'Body');
      }
    }

    return orderedNums.map((pNum) => {
      const analysis = analysisByNum.get(pNum);
      const bound = paragraphBounds.find((b) => b.number === pNum);
      const snippet = bound
        ? essayText.slice(bound.start, bound.end).replace(/\s+/g, ' ').trim()
        : '';
      const paraAnnotations = bound
        ? annotations.filter(
            (a) =>
              a.startIndex >= bound.start &&
              a.startIndex <= bound.end &&
              (a.category === 'Coherence' || a.category === 'Logic and Argumentation')
          )
        : [];
      const incoming = transitions.find((t) => t.toParagraph === pNum) ?? null;
      const outgoing = transitions.find((t) => t.fromParagraph === pNum) ?? null;

      return {
        paragraphNumber: pNum,
        role: roleByNum.get(pNum) || analysis?.role || 'Body',
        wordCount: analysis?.wordCount ?? (snippet ? snippet.split(/\s+/).length : 0),
        mainIdea:
          analysis?.mainIdea ||
          (snippet.length > 130 ? `${snippet.slice(0, 127)}...` : snippet),
        effectiveness: analysis?.logicalEffectiveness ?? 'moderate',
        strengths: analysis?.strengths ?? [],
        weaknesses: analysis?.weaknesses ?? [],
        incoming,
        outgoing,
        coherenceAnnotations: paraAnnotations,
      };
    });
  }, [paragraphAnalysis, transitions, paragraphBounds, essayText, annotations]);

  const activeTransitionIndex =
    selection.kind === 'transition' && transitions[selection.index]
      ? selection.index
      : -1;
  const activeTransition: ParagraphTransitionAudit | null =
    activeTransitionIndex >= 0 ? transitions[activeTransitionIndex] : null;
  const activeParagraphNode =
    selection.kind === 'paragraph'
      ? paragraphNodes.find((n) => n.paragraphNumber === selection.paragraphNumber) ??
        paragraphNodes[0] ??
        null
      : null;

  const markerGroups = useMemo(
    () => [
      {
        key: 'additive',
        label: isRu ? 'Дополнение' : 'Additive',
        color: '#0284C7',
        items: flow.discourseMarkers.additive,
      },
      {
        key: 'contrastive',
        label: isRu ? 'Контраст' : 'Contrastive',
        color: '#7C3AED',
        items: flow.discourseMarkers.contrastive,
      },
      {
        key: 'causal',
        label: isRu ? 'Причина / следствие' : 'Causal',
        color: '#059669',
        items: flow.discourseMarkers.causal,
      },
      {
        key: 'exemplifying',
        label: isRu ? 'Примеры' : 'Exemplifying',
        color: '#D97706',
        items: flow.discourseMarkers.exemplifying,
      },
      {
        key: 'sequencing',
        label: isRu ? 'Порядок' : 'Sequencing',
        color: '#475569',
        items: flow.discourseMarkers.sequencing,
      },
      {
        key: 'conclusive',
        label: isRu ? 'Вывод' : 'Conclusive',
        color: '#0F172A',
        items: flow.discourseMarkers.conclusive,
      },
    ],
    [flow.discourseMarkers, isRu]
  );

  const totalMarkersCount = markerGroups.reduce((sum, g) => sum + g.items.length, 0);
  const activeCategoryCount = markerGroups.filter((g) => g.items.length > 0).length;

  const severityHeader = (() => {
    if (flow.fragmentationSeverity === 'severe') {
      return {
        text: isRu
          ? `Выраженная фрагментация (−${flow.fragmentationPenaltyApplied.toFixed(1)} CC)`
          : `Severe Fragmentation (−${flow.fragmentationPenaltyApplied.toFixed(1)} CC)`,
        textCls: 'text-red-800',
        bannerCls: 'bg-red-50/80 border-red-200 text-red-950',
        icon: <XCircle className="w-4 h-4 text-red-700 shrink-0" />,
      };
    }
    if (flow.fragmentationSeverity === 'moderate') {
      return {
        text: isRu
          ? `Тематическая фрагментация (−${flow.fragmentationPenaltyApplied.toFixed(1)} CC)`
          : `Thematic Fragmentation (−${flow.fragmentationPenaltyApplied.toFixed(1)} CC)`,
        textCls: 'text-orange-800',
        bannerCls: 'bg-orange-50/80 border-orange-200 text-orange-950',
        icon: <AlertTriangle className="w-4 h-4 text-orange-700 shrink-0" />,
      };
    }
    if (flow.fragmentationSeverity === 'mild') {
      return {
        text: isRu ? 'Небольшие сбои переходов' : 'Mild Flow Constraints',
        textCls: 'text-amber-800',
        bannerCls: 'bg-amber-50/70 border-amber-200 text-amber-950',
        icon: <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />,
      };
    }
    return {
      text: isRu ? 'Целостная логическая прогрессия' : 'Cohesive Progression',
      textCls: 'text-emerald-800',
      bannerCls: 'bg-slate-50 border-slate-200 text-slate-800',
      icon: <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />,
    };
  })();

  const stepTransition = (dir: -1 | 1) => {
    if (transitions.length === 0) return;
    const current = activeTransitionIndex >= 0 ? activeTransitionIndex : 0;
    const next = (current + dir + transitions.length) % transitions.length;
    setSelection({ kind: 'transition', index: next });
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200/80">
        <div className="space-y-1 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <GitBranch className="w-4 h-4 text-sky-700 shrink-0" />
            <h2 className="text-lg font-semibold text-slate-900 text-balance">
              {isRu
                ? 'Карта связности, потока мыслей и дискурсивных маркеров'
                : 'Flow & Cohesion Map'}
            </h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            {isRu
              ? 'Интерактивная схема преемственности абзацев: нажмите на любой абзац или соединительный мостик, чтобы увидеть общие концепты, дискурсивные маркеры и разрывы логики.'
              : 'Interactive paragraph progression diagram: click any paragraph node or connector bridge to inspect bridging concepts, discourse markers, and thematic breaks.'}
          </p>
        </div>

        {/* Clean Unboxed Typographic Telemetry */}
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 font-mono tabular-nums">
          <span className={`inline-flex items-center gap-1.5 font-sans font-semibold ${severityHeader.textCls}`}>
            {severityHeader.icon}
            {severityHeader.text}
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            {isRu ? 'Поток' : 'Flow'}:{' '}
            <strong className="text-slate-900">{flow.overallFlowScore}/100</strong>
          </span>
          {typeof coherenceBand === 'number' && (
            <>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                CC Band:{' '}
                <strong className="text-sky-800">{coherenceBand.toFixed(1)}</strong>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Band Ceiling & Summary Callout */}
      <div className={`border rounded-lg px-4 py-3 text-xs space-y-1 ${severityHeader.bannerCls}`}>
        <p className="font-semibold">{flow.cohesionBandCeilingImpact}</p>
        <p className="leading-relaxed opacity-90">{flow.summary}</p>
      </div>

      {/* Visual Cohesion Map Stage + Inspector */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {isRu ? 'Визуальная карта прогрессии абзацев' : 'Visual Cohesion Map'}
            </h3>
            {hasBreaksOrStalls && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setMapFilter('all')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    mapFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {isRu ? 'Все переходы' : 'All Links'}
                </button>
                <button
                  type="button"
                  onClick={() => setMapFilter('issues')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    mapFilter === 'issues'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {isRu ? 'Только разрывы' : 'Breaks Only'}
                </button>
              </div>
            )}
          </div>

          {transitions.length > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => stepTransition(-1)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                {isRu ? 'Назад' : 'Prev'}
              </button>
              <span className="text-xs font-mono tabular-nums text-slate-500 px-1.5">
                {activeTransitionIndex >= 0
                  ? `${activeTransitionIndex + 1}/${transitions.length}`
                  : `1/${transitions.length}`}
              </span>
              <button
                type="button"
                onClick={() => stepTransition(1)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                {isRu ? 'Далее' : 'Next'}
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Interactive Node-Link Flow Diagram */}
        <div className="border border-slate-200 rounded-xl bg-slate-50/70 p-4 md:p-5 overflow-x-auto">
          <div className="flex flex-col lg:flex-row lg:items-stretch gap-3 lg:gap-0 min-w-0">
            {paragraphNodes.map((node, idx) => {
              const isNodeSelected =
                selection.kind === 'paragraph' &&
                selection.paragraphNumber === node.paragraphNumber;

              const nextNode = paragraphNodes[idx + 1];
              const bridgeIdx = nextNode
                ? transitions.findIndex(
                    (t) =>
                      t.fromParagraph === node.paragraphNumber &&
                      t.toParagraph === nextNode.paragraphNumber
                  )
                : -1;
              const bridge = bridgeIdx >= 0 ? transitions[bridgeIdx] : null;
              const isBridgeSelected =
                selection.kind === 'transition' && selection.index === bridgeIdx;
              const bridgeStyle = bridge
                ? LINK_STYLE_MAP[bridge.linkType] ?? LINK_STYLE_MAP.builds_on_previous
                : null;
              const isDimmedByFilter =
                mapFilter === 'issues' &&
                bridge &&
                bridge.linkType !== 'abrupt_shift' &&
                bridge.linkType !== 'repetitive_stall';

              const nodeStatus =
                node.incoming?.linkType === 'abrupt_shift'
                  ? {
                      icon: <XCircle className="w-3.5 h-3.5 text-red-700 shrink-0" />,
                      label: isRu ? 'Разрыв связи' : 'Disconnected',
                      borderCls: 'border-red-300',
                    }
                  : node.effectiveness === 'weak' || node.incoming?.linkType === 'repetitive_stall'
                  ? {
                      icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />,
                      label: isRu ? 'Слабая связка' : 'Weak link',
                      borderCls: 'border-amber-300',
                    }
                  : {
                      icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />,
                      label: isRu ? 'Связано' : 'Connected',
                      borderCls: 'border-slate-200',
                    };

              return (
                <React.Fragment key={node.paragraphNumber}>
                  {/* Paragraph Node */}
                  <button
                    type="button"
                    onClick={() =>
                      setSelection({ kind: 'paragraph', paragraphNumber: node.paragraphNumber })
                    }
                    className={`text-left flex-1 min-w-[205px] rounded-xl p-3.5 border transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                      isNodeSelected
                        ? 'bg-white border-sky-700 ring-2 ring-sky-600/20'
                        : `bg-white ${nodeStatus.borderCls} hover:border-slate-400`
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 font-mono tabular-nums">
                          P{node.paragraphNumber} · {node.role}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500">
                          {node.wordCount} {isRu ? 'сл.' : 'w'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed line-clamp-3">
                        {node.mainIdea ||
                          (isRu ? 'Содержательный абзац ответа.' : 'Essay body paragraph.')}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                        {nodeStatus.icon}
                        {nodeStatus.label}
                      </span>
                      {node.coherenceAnnotations.length > 0 && (
                        <span className="font-mono tabular-nums text-amber-800 font-medium">
                          {node.coherenceAnnotations.length}{' '}
                          {isRu ? 'замеч.' : 'note(s)'}
                        </span>
                      )}
                    </div>
                  </button>

                  {/* Connector Bridge between P(i) and P(i+1) */}
                  {bridge && bridgeStyle && (
                    <div
                      className={`flex lg:flex-col items-center justify-center shrink-0 lg:w-32 px-1 py-1 transition-opacity ${
                        isDimmedByFilter ? 'opacity-30' : 'opacity-100'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelection({ kind: 'transition', index: bridgeIdx })}
                        className={`w-full rounded-lg border px-2.5 py-2 text-center transition-all cursor-pointer space-y-1 ${
                          isBridgeSelected
                            ? `${bridgeStyle.surfaceCls} ring-2 ring-sky-600/25`
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                        title={
                          isRu
                            ? `Переход Абзац ${bridge.fromParagraph} → Абзац ${bridge.toParagraph}`
                            : `Transition P${bridge.fromParagraph} to P${bridge.toParagraph}`
                        }
                      >
                        {/* Desktop Horizontal SVG Vector Line */}
                        <div className="hidden lg:block w-full">
                          <svg
                            viewBox="0 0 110 18"
                            className="w-full h-4 overflow-visible"
                            aria-hidden="true"
                          >
                            <line
                              x1="2"
                              y1="9"
                              x2={bridge.linkType === 'abrupt_shift' ? '44' : '98'}
                              y2="9"
                              stroke={bridgeStyle.stroke}
                              strokeWidth="2.2"
                              strokeDasharray={bridgeStyle.dash}
                              strokeLinecap="round"
                            />
                            {bridge.linkType === 'abrupt_shift' ? (
                              <>
                                <line
                                  x1="64"
                                  y1="9"
                                  x2="98"
                                  y2="9"
                                  stroke={bridgeStyle.stroke}
                                  strokeWidth="2.2"
                                  strokeDasharray={bridgeStyle.dash}
                                  strokeLinecap="round"
                                />
                                <path
                                  d="M49 4 L59 14 M59 4 L49 14"
                                  stroke="#DC2626"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                />
                              </>
                            ) : null}
                            <polygon
                              points="97,4 107,9 97,14"
                              fill={bridgeStyle.stroke}
                            />
                          </svg>
                        </div>

                        {/* Mobile Vertical SVG Vector Line */}
                        <div className="flex lg:hidden justify-center">
                          <svg viewBox="0 0 24 22" className="w-6 h-5" aria-hidden="true">
                            <line
                              x1="12"
                              y1="1"
                              x2="12"
                              y2="15"
                              stroke={bridgeStyle.stroke}
                              strokeWidth="2"
                              strokeDasharray={bridgeStyle.dash}
                            />
                            <polygon points="7,14 17,14 12,21" fill={bridgeStyle.stroke} />
                          </svg>
                        </div>

                        <div className="flex items-center justify-center gap-1 text-[11px] font-semibold">
                          {renderLinkIcon(bridge.linkType, 'w-3 h-3 shrink-0')}
                          <span className={`font-mono tabular-nums ${bridgeStyle.textCls}`}>
                            {Math.round(Math.max(0, Math.min(1, bridge.continuityScore)) * 100)}%
                          </span>
                        </div>
                        <p className="text-[11px] font-medium text-slate-700 leading-tight truncate">
                          {isRu ? bridgeStyle.labelRu : bridgeStyle.labelEn}
                        </p>
                        {bridge.discourseMarkersUsed.length > 0 && (
                          <p className="text-[10px] font-mono text-sky-800 truncate">
                            “{bridge.discourseMarkersUsed[0]}”
                          </p>
                        )}
                      </button>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Selected Transition / Paragraph Inspector */}
        {activeTransition && (
          <div className="border border-slate-200 rounded-xl p-5 bg-white space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                {renderLinkIcon(activeTransition.linkType, 'w-4 h-4 shrink-0')}
                <h4 className="text-sm font-semibold text-slate-900">
                  {isRu
                    ? `Переход: Абзац ${activeTransition.fromParagraph} (${activeTransition.fromRole}) → Абзац ${activeTransition.toParagraph} (${activeTransition.toRole})`
                    : `Transition: Paragraph ${activeTransition.fromParagraph} (${activeTransition.fromRole}) → Paragraph ${activeTransition.toParagraph} (${activeTransition.toRole})`}
                </h4>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-medium text-slate-600">
                  {isRu
                    ? LINK_STYLE_MAP[activeTransition.linkType].labelRu
                    : LINK_STYLE_MAP[activeTransition.linkType].labelEn}
                </span>
                <div className="flex items-center gap-2">
                  <div className="w-24 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.round(Math.max(0, Math.min(1, activeTransition.continuityScore)) * 100)}%`,
                        backgroundColor: LINK_STYLE_MAP[activeTransition.linkType].stroke,
                      }}
                    />
                  </div>
                  <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                    {Math.round(Math.max(0, Math.min(1, activeTransition.continuityScore)) * 100)}%
                  </span>
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-700 leading-relaxed">{activeTransition.critique}</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-slate-100 text-xs">
              <div className="space-y-1.5">
                <p className="font-semibold text-slate-900">
                  {isRu
                    ? 'Связующие смысловые концепты (от предыдущего абзаца)'
                    : 'Bridging Concepts (Carried From Previous Paragraph)'}
                </p>
                {activeTransition.bridgingConcepts.length > 0 ? (
                  <p className="text-slate-700 leading-relaxed">
                    {activeTransition.bridgingConcepts.join(' · ')}
                  </p>
                ) : (
                  <p className="text-red-700">
                    {isRu
                      ? 'Явных общих концептов с предыдущим абзацем не найдено — читателю приходится угадывать связь.'
                      : 'No shared semantic concepts bridging this transition — topic linkage is abrupt.'}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="font-semibold text-slate-900">
                  {isRu
                    ? 'Дискурсивные маркеры на границе абзаца'
                    : 'Discourse Markers at Paragraph Boundary'}
                </p>
                {activeTransition.discourseMarkersUsed.length > 0 ? (
                  <p className="font-mono text-sky-900">
                    {activeTransition.discourseMarkersUsed.join(' · ')}
                  </p>
                ) : (
                  <p className="text-slate-500">
                    {isRu
                      ? 'В начале нового абзаца нет явного маркера перехода (используется либо скрытая когезия, либо переход отсутствует).'
                      : 'No explicit opening linker detected at this boundary.'}
                  </p>
                )}
                {(() => {
                  const targetNode = paragraphNodes.find(
                    (n) => n.paragraphNumber === activeTransition.toParagraph
                  );
                  const firstAnn = targetNode?.coherenceAnnotations[0];
                  if (!firstAnn || !onJumpToAnnotation) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => onJumpToAnnotation(firstAnn.id)}
                      className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-900 underline underline-offset-2 cursor-pointer"
                    >
                      {isRu
                        ? 'Показать разрыв связности в тексте →'
                        : 'Jump to flagged break in essay →'}
                    </button>
                  );
                })()}
              </div>
            </div>
          </div>
        )}

        {activeParagraphNode && (
          <div className="border border-slate-200 rounded-xl p-5 bg-white space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <h4 className="text-sm font-semibold text-slate-900">
                {isRu
                  ? `Абзац ${activeParagraphNode.paragraphNumber} — ${activeParagraphNode.role}`
                  : `Paragraph ${activeParagraphNode.paragraphNumber} — ${activeParagraphNode.role}`}
              </h4>
              <span className="text-xs font-mono tabular-nums text-slate-600">
                {activeParagraphNode.wordCount} {isRu ? 'слов' : 'words'} ·{' '}
                {isRu ? 'эффективность' : 'effectiveness'}: {activeParagraphNode.effectiveness}
              </span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              <span className="font-semibold text-slate-900">
                {isRu ? 'Центральная мысль: ' : 'Central topic: '}
              </span>
              {activeParagraphNode.mainIdea}
            </p>
            {(activeParagraphNode.strengths.length > 0 || activeParagraphNode.weaknesses.length > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 text-xs">
                {activeParagraphNode.strengths.length > 0 && (
                  <p className="text-emerald-800">
                    <span className="font-semibold">{isRu ? 'Сильно: ' : 'Strength: '}</span>
                    {activeParagraphNode.strengths.join('; ')}
                  </p>
                )}
                {activeParagraphNode.weaknesses.length > 0 && (
                  <p className="text-amber-800">
                    <span className="font-semibold">{isRu ? 'Риск: ' : 'Issue: '}</span>
                    {activeParagraphNode.weaknesses.join('; ')}
                  </p>
                )}
              </div>
            )}
            {activeParagraphNode.coherenceAnnotations.length > 0 && onJumpToAnnotation && (
              <button
                type="button"
                onClick={() => onJumpToAnnotation(activeParagraphNode.coherenceAnnotations[0].id)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-900 underline underline-offset-2 cursor-pointer"
              >
                {isRu
                  ? `Перейти к замечанию по связности (${activeParagraphNode.coherenceAnnotations.length}) →`
                  : `Inspect coherence annotation (${activeParagraphNode.coherenceAnnotations.length}) →`}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Discourse Marker Balance & Inventory */}
      <div className="space-y-4 pt-4 border-t border-slate-200/80">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {isRu
                ? 'Баланс дискурсивных маркеров и референциальной когезии'
                : 'Discourse Markers & Cohesive Referencing Balance'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {isRu
                ? `Задействовано ${activeCategoryCount} из 6 функциональных групп (${totalMarkersCount} маркеров)`
                : `${activeCategoryCount} of 6 functional categories used (${totalMarkersCount} total markers)`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 font-mono tabular-nums">
            <span>
              {isRu ? 'Отсылки (this/such/their)' : 'Referencing (this/such/their)'}:{' '}
              <strong className="text-slate-900">
                {flow.discourseMarkers.referencingPronounsCount}
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              {isRu ? 'Вводные клише в начале строк' : 'Sentence-initial linkers'}:{' '}
              <strong
                className={
                  flow.discourseMarkers.mechanicalOpenerCount >= 4
                    ? 'text-amber-800'
                    : 'text-slate-900'
                }
              >
                {flow.discourseMarkers.mechanicalOpenerCount}
              </strong>
            </span>
          </div>
        </div>

        {/* Proportional Functional Mix Bar */}
        {totalMarkersCount > 0 && (
          <div className="space-y-1.5">
            <div className="h-2.5 w-full rounded-md bg-slate-100 overflow-hidden flex">
              {markerGroups.map((grp) => {
                if (grp.items.length === 0) return null;
                const widthPct = (grp.items.length / totalMarkersCount) * 100;
                return (
                  <div
                    key={grp.key}
                    style={{ width: `${widthPct}%`, backgroundColor: grp.color }}
                    title={`${grp.label}: ${grp.items.length}`}
                  />
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
              {markerGroups.map((grp) => (
                <span key={grp.key} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-sm inline-block shrink-0"
                    style={{ backgroundColor: grp.color }}
                  />
                  <span>{grp.label}</span>
                  <span className="font-mono tabular-nums text-slate-900 font-medium">
                    {grp.items.length}
                  </span>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Clean Hairline Grid of Detected Markers (Zero-Pill) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:gap-px bg-slate-200 overflow-hidden">
          {markerGroups.map((grp) => (
            <div key={grp.key} className="bg-white p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">{grp.label}</span>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {grp.items.length}
                </span>
              </div>
              {grp.items.length > 0 ? (
                <p className="text-xs text-slate-700 leading-relaxed font-mono">
                  {grp.items.join(' · ')}
                </p>
              ) : (
                <p className="text-xs text-slate-400">
                  {isRu ? 'Не использованы' : 'None detected'}
                </p>
              )}
            </div>
          ))}
        </div>

        {flow.discourseMarkers.repeatedMarkers.length > 0 && (
          <div className="flex items-start gap-2.5 text-xs text-amber-900 bg-amber-50/80 border border-amber-200 rounded-lg px-3.5 py-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <p>
              <span className="font-semibold">
                {isRu ? 'Повтор маркеров (снижает гибкость CC): ' : 'Overused markers (limits CC flexibility): '}
              </span>
              {flow.discourseMarkers.repeatedMarkers
                .map((r) => `"${r.marker}" (×${r.count})`)
                .join(' · ')}
            </p>
          </div>
        )}
      </div>

      {/* Critique Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-slate-200/80 text-xs">
        <div>
          <p className="font-semibold text-emerald-800 mb-1.5">
            {isRu ? 'Сильные стороны связности' : 'Cohesion Strengths'}
          </p>
          <ul className="list-disc pl-4 space-y-1 text-slate-600 leading-relaxed">
            {flow.strengths.map((s, idx) => (
              <li key={idx}>{s}</li>
            ))}
          </ul>
        </div>
        <div>
          <p className="font-semibold text-amber-800 mb-1.5">
            {isRu ? 'Проблемы переходов' : 'Flow & Cohesion Weaknesses'}
          </p>
          <ul className="list-disc pl-4 space-y-1 text-slate-600 leading-relaxed">
            {(flow.weaknesses.length > 0
              ? flow.weaknesses
              : [
                  isRu
                    ? 'Критичных разрывов логики между абзацами не зафиксировано.'
                    : 'No critical thematic breaks detected between paragraphs.',
                ]
            ).map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
        <div>
          <p className="font-semibold text-sky-800 mb-1.5">
            {isRu ? 'Как усилить поток мыслей' : 'Actionable Fixes'}
          </p>
          <ul className="list-disc pl-4 space-y-1 text-slate-600 leading-relaxed">
            {flow.actionableFixes.map((fix, idx) => (
              <li key={idx}>{fix}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};
