import type {
  DiscourseMarkerInventory,
  FlowAndCohesionCritique,
  ParagraphTransitionAudit,
  ParagraphTransitionLinkType,
  WritingTask,
} from '../src/types/ielts.ts';
import type { InternalFinding } from './internalExaminer/grammarEngine.ts';
import type { AnalyzedParagraph, NlpDocumentAnalysis } from './internalExaminer/nlpEngine.ts';
import type { SemanticTaskAnalysis } from './internalExaminer/semanticLogicTaskEngine.ts';
import type { VocabularyCohesionProfile } from './internalExaminer/vocabularyCohesionEngine.ts';

export interface FlowCohesionReport {
  critique: FlowAndCohesionCritique;
  findings: InternalFinding[];
  abruptShiftCount: number;
  repetitiveStallCount: number;
  intraFragmentationRatio: number;
  fragmentedShortParaCount: number;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has',
  'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'can', 'may', 'might',
  'must', 'it', 'its', 'they', 'their', 'them', 'this', 'that', 'these', 'those', 'which',
  'who', 'whom', 'where', 'when', 'while', 'whereas', 'although', 'though', 'because',
  'since', 'if', 'unless', 'than', 'then', 'so', 'such', 'more', 'most', 'less', 'least',
  'very', 'also', 'however', 'therefore', 'moreover', 'furthermore', 'overall', 'into',
  'over', 'under', 'about', 'between', 'among', 'during', 'through', 'per', 'there',
  'not', 'no', 'all', 'both', 'each', 'every', 'some', 'any', 'many', 'much', 'few',
  'other', 'another', 'one', 'two', 'three', 'we', 'our', 'you', 'your', 'i', 'my',
  'firstly', 'secondly', 'thirdly', 'finally', 'conclusion', 'conclude', 'summary',
  'example', 'instance', 'people', 'thing', 'things', 'make', 'get', 'take', 'give',
]);

const TOPIC_EQUIVALENCE_GROUPS: string[][] = [
  ['remote', 'telework', 'home', 'hybrid', 'office', 'commute', 'commuting', 'workplace', 'employee', 'employees', 'worker', 'workers', 'staff', 'productivity', 'job', 'career', 'employment', 'firm', 'company', 'colleague', 'manager'],
  ['transport', 'transit', 'traffic', 'congestion', 'bus', 'train', 'railway', 'underground', 'road', 'highway', 'vehicle', 'car', 'cars', 'commuter', 'commuters', 'fuel', 'parking'],
  ['education', 'school', 'university', 'student', 'students', 'teacher', 'curriculum', 'learning', 'study', 'academic', 'degree', 'online', 'tuition', 'classroom'],
  ['environment', 'environmental', 'climate', 'emission', 'emissions', 'pollution', 'carbon', 'energy', 'green', 'sustainable', 'sustainability', 'waste', 'recycling', 'eco'],
  ['economy', 'economic', 'economies', 'budget', 'cost', 'costs', 'money', 'funding', 'investment', 'tax', 'financial', 'expenditure', 'revenue', 'income', 'salary', 'price', 'affordability', 'affordable'],
  ['city', 'cities', 'urban', 'metropolitan', 'town', 'towns', 'district', 'districts', 'borough', 'boroughs', 'municipal', 'population', 'resident', 'residents', 'inhabitant', 'inhabitants', 'manhattan'],
  ['technology', 'digital', 'internet', 'automation', 'software', 'device', 'laptop', 'computer', 'screen', 'keyboard', 'online', 'ai', 'platform'],
  ['health', 'wellbeing', 'stress', 'mental', 'burnout', 'physical', 'medical', 'hospital', 'disease', 'diet', 'exercise', 'sedentary', 'sleep'],
  ['government', 'authorities', 'state', 'policy', 'policies', 'regulation', 'law', 'legislation', 'public', 'council', 'subsidy', 'investment'],
  ['advantage', 'advantages', 'benefit', 'benefits', 'merit', 'positive', 'gain', 'gains', 'drawback', 'drawbacks', 'disadvantage', 'disadvantages', 'risk', 'challenge', 'problem', 'solution'],
  ['laptop', 'delivery', 'order', 'store', 'refund', 'replacement', 'damaged', 'cracked', 'screen', 'repair', 'courier', 'company', 'customer', 'deadline', 'consulting'],
];

const MARKER_FAMILIES: Record<
  keyof Pick<
    DiscourseMarkerInventory,
    'additive' | 'contrastive' | 'causal' | 'exemplifying' | 'sequencing' | 'conclusive'
  >,
  string[]
> = {
  additive: ['moreover', 'furthermore', 'in addition', 'additionally', 'besides', 'alongside', 'similarly', 'likewise'],
  contrastive: [
    'however',
    'nevertheless',
    'nonetheless',
    'on the other hand',
    'in sharp contrast',
    'in contrast',
    'by contrast',
    'conversely',
    'whereas',
    'although',
    'even though',
    'despite this',
    'despite',
    'yet',
  ],
  causal: [
    'therefore',
    'consequently',
    'as a result',
    'as a consequence',
    'thus',
    'hence',
    'accordingly',
    'due to',
    'because',
    'thereby',
    'leading to',
  ],
  exemplifying: ['for example', 'for instance', 'such as', 'specifically', 'in particular', 'notably', 'to illustrate'],
  sequencing: ['firstly', 'secondly', 'thirdly', 'finally', 'initially', 'subsequently', 'meanwhile', 'overall', 'broadly speaking'],
  conclusive: ['in conclusion', 'to conclude', 'to sum up', 'in summary', 'to summarize', 'ultimately', 'all in all'],
};

const CONTRAST_OPENERS = [
  'however',
  'nevertheless',
  'nonetheless',
  'on the other hand',
  'in contrast',
  'in sharp contrast',
  'by contrast',
  'conversely',
  'despite this',
  'yet',
  'although',
  'while',
];

const ANAPHORIC_BRIDGES = /\b(this|these|those|such|that|they|their|its|former|latter|despite this|such trends|this trend|this shift|this issue|this problem|this approach|these measures|these benefits|these drawbacks)\b/i;

function extractConceptTokens(text: string): Set<string> {
  const words = text.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  return new Set(words.filter((w) => !STOP_WORDS.has(w)));
}

function getSemanticGroupsForTokens(tokens: Set<string>): Set<number> {
  const groups = new Set<number>();
  for (const tok of tokens) {
    TOPIC_EQUIVALENCE_GROUPS.forEach((grp, idx) => {
      if (grp.some((g) => tok === g || (tok.length >= 5 && g.startsWith(tok.slice(0, 5))) || (g.length >= 5 && tok.startsWith(g.slice(0, 5))))) {
        groups.add(idx);
      }
    });
  }
  return groups;
}

function computeThematicOverlap(a: Set<string>, b: Set<string>): { score: number; sharedTerms: string[] } {
  if (a.size === 0 || b.size === 0) return { score: 0, sharedTerms: [] };
  const sharedTerms: string[] = [];
  let hits = 0;

  for (const tok of a) {
    if (b.has(tok)) {
      hits += 1;
      if (sharedTerms.length < 4) sharedTerms.push(tok);
      continue;
    }
    const stem = tok.slice(0, Math.max(4, tok.length - 3));
    for (const cand of b) {
      const candStem = cand.slice(0, Math.max(4, cand.length - 3));
      if (cand.startsWith(stem) || tok.startsWith(candStem)) {
        hits += 0.8;
        if (sharedTerms.length < 4) sharedTerms.push(tok);
        break;
      }
    }
  }

  const groupsA = getSemanticGroupsForTokens(a);
  const groupsB = getSemanticGroupsForTokens(b);
  let sharedGroupHits = 0;
  for (const g of groupsA) {
    if (groupsB.has(g)) {
      sharedGroupHits += 1;
    }
  }

  const lexicalScore = hits / Math.min(a.size, b.size);
  const semanticGroupScore =
    groupsA.size > 0 && groupsB.size > 0
      ? sharedGroupHits / Math.min(groupsA.size, groupsB.size)
      : 0;

  const combined = Math.min(1, lexicalScore * 0.68 + semanticGroupScore * 0.55);
  return {
    score: Number(combined.toFixed(2)),
    sharedTerms,
  };
}

function collectDiscourseMarkerInventory(
  doc: NlpDocumentAnalysis,
  vocabProfile: VocabularyCohesionProfile
): DiscourseMarkerInventory {
  const lower = doc.rawText.toLowerCase();
  const markerCounts = new Map<string, number>();

  const scanFamily = (markers: string[]): string[] => {
    const found: string[] = [];
    for (const marker of markers) {
      const escaped = marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      const re = new RegExp(`\\b${escaped}\\b`, 'gi');
      const matches = lower.match(re) ?? [];
      if (matches.length > 0) {
        found.push(matches.length > 1 ? `${marker} (×${matches.length})` : marker);
        markerCounts.set(marker, (markerCounts.get(marker) ?? 0) + matches.length);
      }
    }
    return found;
  };

  const additive = scanFamily(MARKER_FAMILIES.additive);
  const contrastive = scanFamily(MARKER_FAMILIES.contrastive);
  const causal = scanFamily(MARKER_FAMILIES.causal);
  const exemplifying = scanFamily(MARKER_FAMILIES.exemplifying);
  const sequencing = scanFamily(MARKER_FAMILIES.sequencing);
  const conclusive = scanFamily(MARKER_FAMILIES.conclusive);

  const repeatedMarkers = Array.from(markerCounts.entries())
    .filter(([, count]) => count >= 3)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([marker, count]) => ({ marker, count }));

  return {
    additive,
    contrastive,
    causal,
    exemplifying,
    sequencing,
    conclusive,
    referencingPronounsCount: vocabProfile.cohesiveReferenceCount,
    mechanicalOpenerCount: vocabProfile.mechanicalLinkerCount,
    repeatedMarkers,
  };
}

function extractOpeningMarkers(paragraphText: string): string[] {
  const openingWindow = paragraphText.slice(0, 140).toLowerCase();
  const allMarkers = Object.values(MARKER_FAMILIES).flat();
  const found: string[] = [];
  for (const mk of allMarkers) {
    const escaped = mk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(openingWindow)) {
      found.push(mk);
    }
  }
  return Array.from(new Set(found)).slice(0, 4);
}

function isShortLetterMetaParagraph(
  p: AnalyzedParagraph,
  idx: number,
  total: number,
  task: WritingTask
): boolean {
  if (task.format !== 'general' || task.taskNumber !== 1) return false;
  if (p.wordCount > 10) return false;
  return (
    /^(dear|hi|hello)\b/i.test(p.text) ||
    /\b(yours|regards|wishes|sincerely|faithfully)\b/i.test(p.text) ||
    idx === total - 1
  );
}

export function analyzeFlowAndCohesion(params: {
  doc: NlpDocumentAnalysis;
  task: WritingTask;
  vocabProfile: VocabularyCohesionProfile;
  semanticProfile: SemanticTaskAnalysis;
  feedbackLanguage: 'ru' | 'en';
}): FlowCohesionReport {
  const { doc, task, vocabProfile, semanticProfile, feedbackLanguage } = params;
  const isRu = feedbackLanguage !== 'en';
  const findings: InternalFinding[] = [];

  const discourseMarkers = collectDiscourseMarkerInventory(doc, vocabProfile);
  const promptTokens = extractConceptTokens(
    `${task.title} ${task.promptText} ${(task.bulletPoints ?? []).join(' ')}`
  );

  // Filter content paragraphs (skipping GT salutation/sign-off metadata lines)
  const contentParas = doc.paragraphs
    .map((p, idx) => ({
      para: p,
      analysis: semanticProfile.paragraphAnalysis[idx],
      isMeta: isShortLetterMetaParagraph(p, idx, doc.paragraphs.length, task),
    }))
    .filter((item) => !item.isMeta);

  const introTokens = contentParas[0] ? extractConceptTokens(contentParas[0].para.text) : promptTokens;
  const paragraphTransitions: ParagraphTransitionAudit[] = [];
  let abruptShiftCount = 0;
  let repetitiveStallCount = 0;

  for (let i = 1; i < contentParas.length; i++) {
    const prev = contentParas[i - 1];
    const curr = contentParas[i];
    const prevTokens = extractConceptTokens(prev.para.text);
    const currTokens = extractConceptTokens(curr.para.text);
    const currFirstSentence = curr.para.sentences[0]?.text ?? curr.para.text.slice(0, 120);

    const { score: prevOverlap, sharedTerms: prevShared } = computeThematicOverlap(prevTokens, currTokens);
    const { score: introOverlap, sharedTerms: introShared } = computeThematicOverlap(introTokens, currTokens);
    const { score: promptOverlap } = computeThematicOverlap(promptTokens, currTokens);

    const openingMarkers = extractOpeningMarkers(curr.para.text);
    const hasContrastOpener = CONTRAST_OPENERS.some((c) =>
      currFirstSentence.toLowerCase().startsWith(c) ||
      new RegExp(`\\b${c}\\b`, 'i').test(currFirstSentence)
    );
    const hasAnaphoricBridge = ANAPHORIC_BRIDGES.test(currFirstSentence);
    const currRole = curr.analysis?.role ?? 'Body';
    const prevRole = prev.analysis?.role ?? 'Body';

    // Exact lemma overlap to catch circular repetition stalls between body paragraphs
    const currExactCount = Array.from(currTokens).filter((t) => prevTokens.has(t)).length;
    const exactOverlapRatio =
      currTokens.size > 0 ? currExactCount / Math.min(currTokens.size, Math.max(1, prevTokens.size)) : 0;

    let linkType: ParagraphTransitionLinkType = 'builds_on_previous';
    let continuityScore = Math.min(
      1,
      Number(
        (
          prevOverlap * 0.56 +
          Math.max(introOverlap, promptOverlap) * 0.34 +
          (hasAnaphoricBridge ? 0.14 : 0) +
          (openingMarkers.length > 0 ? 0.08 : 0)
        ).toFixed(2)
      )
    );

    // Check conclusive synthesis vs contrastive pivot vs repetitive stall vs abrupt thematic shift
    if (currRole === 'Conclusion' || currRole === 'Overview') {
      const anchorOverlap = Math.max(prevOverlap, introOverlap, promptOverlap);
      if (anchorOverlap < 0.14 && !hasAnaphoricBridge) {
        linkType = 'abrupt_shift';
        abruptShiftCount += 1;
        continuityScore = Math.min(continuityScore, 0.32);
      } else {
        linkType = 'conclusive_synthesis';
        continuityScore = Math.max(continuityScore, 0.72);
      }
    } else if (
      prevRole === 'Body' &&
      currRole === 'Body' &&
      exactOverlapRatio >= 0.62 &&
      curr.para.wordCount >= 30
    ) {
      linkType = 'repetitive_stall';
      repetitiveStallCount += 1;
      continuityScore = Math.min(continuityScore, 0.42);
    } else if (
      (prevOverlap < 0.16 && Math.max(introOverlap, promptOverlap) < 0.20 && !hasAnaphoricBridge) ||
      (prevOverlap < 0.10 && !hasAnaphoricBridge && !hasContrastOpener)
    ) {
      linkType = 'abrupt_shift';
      abruptShiftCount += 1;
      continuityScore = Math.min(continuityScore, 0.28);
    } else if (hasContrastOpener && Math.max(prevOverlap, introOverlap, promptOverlap) >= 0.16) {
      linkType = 'contrastive_pivot';
      continuityScore = Math.max(continuityScore, 0.74);
    }

    const bridgingConcepts = Array.from(new Set([...prevShared, ...introShared])).slice(0, 4);
    const fromNum = prev.analysis?.index ?? i;
    const toNum = curr.analysis?.index ?? i + 1;

    let critique = '';
    if (linkType === 'abrupt_shift') {
      critique = isRu
        ? `Тематический разрыв: абзац ${toNum} слабо опирается на абзац ${fromNum} и базовый тезис введения${
            openingMarkers.length > 0 ? ` (формальная связка «${openingMarkers[0]}» не компенсирует смену темы)` : ' (отсутствует переходный мостик)'
          }.`
        : `Thematic fragmentation: Paragraph ${toNum} shifts abruptly without building upon Paragraph ${fromNum} or the introduction's core thread${
            openingMarkers.length > 0 ? ` (the standalone marker "${openingMarkers[0]}" does not bridge the topic shift)` : ''
          }.`;

      const snippet = currFirstSentence.slice(0, Math.min(currFirstSentence.length, 54));
      const senObj = curr.para.sentences[0];
      findings.push({
        id: `flow-frag-${curr.para.startIndex}`,
        startIndex: curr.para.startIndex,
        endIndex: curr.para.startIndex + snippet.length,
        originalPhrase: snippet,
        correction: '[bridge explicitly to the previous paragraph or main thesis]',
        category: 'Coherence',
        subRule: 'Thematic Fragmentation Between Paragraphs',
        severity: 'error',
        confidence: 'high',
        findingSource: 'rule',
        explanation: critique,
        whyIncorrect: isRu
          ? 'Новый абзац не развивает предыдущий блок и не содержит содержательной связки с главным тезисом.'
          : 'New paragraph fails to build logically upon the previous paragraph or maintain thematic progression.',
        ieltsImpact: isRu
          ? 'По критерию Coherence and Cohesion «thematic fragmentation / lack of overall progression» ограничивает балл уровнем Band 5.0–6.0.'
          : 'Under Coherence and Cohesion, thematic fragmentation and lack of progression cap the band at 5.0–6.0.',
        improvementTip: isRu
          ? 'Начните абзац с отсылки к прошлому тезису или ключевому термину задания (например: «Building on this point...», «Despite these gains...»).'
          : 'Open with a thematic bridge linking back to the previous idea ("Building on this...", "Despite these benefits...").',
        alternatives: ['Building on this point,', 'Despite these advantages,', 'Turning to the opposite factor,'],
        learningTopic: 'Paragraph Progression & Thematic Flow',
        sentenceIndex: senObj?.index ?? i,
      });
    } else if (linkType === 'repetitive_stall') {
      critique = isRu
        ? `Застой развития: абзац ${toNum} во многом повторяет лексику абзаца ${fromNum} вместо перехода к новому аспекту аргументации.`
        : `Progression stall: Paragraph ${toNum} heavily recycles ideas/vocabulary from Paragraph ${fromNum} instead of advancing a distinct point.`;
    } else if (linkType === 'contrastive_pivot') {
      critique = isRu
        ? `Логичный контрастный переход (${openingMarkers.join(', ') || 'contrastive frame'}): абзац ${toNum} противопоставлен абзацу ${fromNum}${
            bridgingConcepts.length > 0 ? ` по общей линии (${bridgingConcepts.join(', ')})` : ''
          }.`
        : `Effective contrastive pivot (${openingMarkers.join(', ') || 'contrastive frame'}): Paragraph ${toNum} counterbalances Paragraph ${fromNum}${
            bridgingConcepts.length > 0 ? ` around shared concepts (${bridgingConcepts.join(', ')})` : ''
          }.`;
    } else if (linkType === 'conclusive_synthesis') {
      critique = isRu
        ? `Абзац ${toNum} (${currRole}) обобщает предыдущие аргументы${
            bridgingConcepts.length > 0 ? ` через ключевые концепты (${bridgingConcepts.join(', ')})` : ''
          }.`
        : `Paragraph ${toNum} (${currRole}) synthesizes prior threads${
            bridgingConcepts.length > 0 ? ` across key concepts (${bridgingConcepts.join(', ')})` : ''
          }.`;
    } else {
      critique = isRu
        ? `Абзац ${toNum} последовательно развивает предыдущий блок${
            bridgingConcepts.length > 0 ? ` (связующие понятия: ${bridgingConcepts.join(', ')})` : ''
          }.`
        : `Paragraph ${toNum} builds coherently on Paragraph ${fromNum}${
            bridgingConcepts.length > 0 ? ` (bridging concepts: ${bridgingConcepts.join(', ')})` : ''
          }.`;
    }

    paragraphTransitions.push({
      fromParagraph: fromNum,
      toParagraph: toNum,
      fromRole: prev.analysis?.role ?? 'Body',
      toRole: currRole,
      linkType,
      continuityScore,
      discourseMarkersUsed: openingMarkers,
      bridgingConcepts,
      critique,
    });
  }

  // Intra-paragraph sentence-to-sentence chaining check
  let totalSentencePairs = 0;
  let brokenSentencePairs = 0;
  for (const item of contentParas) {
    const sents = item.para.sentences;
    if (sents.length < 3) continue;
    for (let s = 1; s < sents.length; s++) {
      totalSentencePairs += 1;
      const prevS = extractConceptTokens(sents[s - 1].text);
      const currS = extractConceptTokens(sents[s].text);
      const { score } = computeThematicOverlap(prevS, currS);
      const hasBridge = ANAPHORIC_BRIDGES.test(sents[s].text) || extractOpeningMarkers(sents[s].text).length > 0;
      if (score < 0.10 && !hasBridge) {
        brokenSentencePairs += 1;
      }
    }
  }
  const intraFragmentationRatio =
    totalSentencePairs > 0 ? Number((brokenSentencePairs / totalSentencePairs).toFixed(2)) : 0;

  const fragmentedShortParaCount = contentParas.filter(
    (item, idx) => idx > 0 && idx < contentParas.length - 1 && item.para.wordCount < 30
  ).length;

  // Repeated discourse marker finding
  if (discourseMarkers.repeatedMarkers.length > 0) {
    const topRep = discourseMarkers.repeatedMarkers[0];
    const escaped = topRep.marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    const re = new RegExp(`\\b${escaped}\\b`, 'gi');
    let occ = 0;
    let match: RegExpExecArray | null;
    while ((match = re.exec(doc.rawText)) !== null) {
      occ += 1;
      if (occ === 3) {
        const start = match.index;
        const orig = match[0];
        const sen = doc.sentences.find((s) => start >= s.startIndex && start <= s.endIndex);
        findings.push({
          id: `flow-rep-mk-${start}`,
          startIndex: start,
          endIndex: start + orig.length,
          originalPhrase: orig,
          correction: '[vary transition or use referential cohesion]',
          category: 'Coherence',
          subRule: 'Repeated Discourse Marker',
          severity: 'suggestion',
          confidence: 'medium',
          findingSource: 'rule',
          explanation: isRu
            ? `Дискурсивный маркер «${topRep.marker}» повторён ${topRep.count} раза. Чередуйте вводные связки с местоименными отсылками («this trend», «such measures») и синонимами.`
            : `The discourse marker "${topRep.marker}" appears ${topRep.count} times. Vary transitions using referencing ("this trend", "such measures") or alternative linkers.`,
          whyIncorrect: isRu
            ? 'Однообразное повторение одной и той же связки снижает естественность когезии.'
            : 'Repetitive reliance on the same cohesive device.',
          ieltsImpact: isRu
            ? 'Повторяющиеся маркеры ограничивают Coherence and Cohesion уровнем Band 6.0.'
            : 'Repetitive markers hold Coherence and Cohesion around Band 6.0.',
          improvementTip: isRu
            ? 'Заменяйте повторы точной ссылкой на предыдущую мысль («Despite this shift...», «Conversely...»).'
            : 'Vary markers or link clauses via referencing pronouns and subordination.',
          alternatives: ['Conversely', 'By contrast', 'Despite this shift'],
          learningTopic: 'Varied Cohesive Devices',
          sentenceIndex: sen?.index ?? 0,
        });
        break;
      }
    }
  }

  // Determine severity & Band ceiling
  let fragmentationSeverity: FlowAndCohesionCritique['fragmentationSeverity'] = 'none';
  if (
    (doc.wordCount >= 120 && doc.paragraphCount <= 1) ||
    abruptShiftCount >= 2 ||
    (abruptShiftCount >= 1 && fragmentedShortParaCount >= 2) ||
    (abruptShiftCount >= 1 && intraFragmentationRatio >= 0.55)
  ) {
    fragmentationSeverity = 'severe';
  } else if (
    abruptShiftCount === 1 ||
    (fragmentedShortParaCount >= 2 && contentParas.length >= 4) ||
    (repetitiveStallCount >= 1 && intraFragmentationRatio >= 0.45) ||
    intraFragmentationRatio >= 0.55
  ) {
    fragmentationSeverity = 'moderate';
  } else if (
    repetitiveStallCount >= 1 ||
    discourseMarkers.repeatedMarkers.length >= 2 ||
    (doc.wordCount >= 180 && doc.paragraphCount <= 2) ||
    (intraFragmentationRatio >= 0.35 && totalSentencePairs >= 4)
  ) {
    fragmentationSeverity = 'mild';
  }

  const thematicFragmentationDetected =
    fragmentationSeverity === 'moderate' || fragmentationSeverity === 'severe';
  const fragmentationPenaltyApplied =
    fragmentationSeverity === 'severe' ? 1.0 : fragmentationSeverity === 'moderate' ? 0.5 : 0;

  const avgTransitionScore =
    paragraphTransitions.length > 0
      ? paragraphTransitions.reduce((s, t) => s + t.continuityScore, 0) / paragraphTransitions.length
      : doc.paragraphCount >= 2
      ? 0.65
      : 0.25;

  const totalMarkerCategories = [
    discourseMarkers.additive,
    discourseMarkers.contrastive,
    discourseMarkers.causal,
    discourseMarkers.exemplifying,
    discourseMarkers.sequencing,
    discourseMarkers.conclusive,
  ].filter((arr) => arr.length > 0).length;

  const rawFlowScore =
    avgTransitionScore * 58 +
    Math.min(1, totalMarkerCategories / 4) * 20 +
    Math.min(1, discourseMarkers.referencingPronounsCount / Math.max(3, doc.sentenceCount * 0.7)) * 22 -
    abruptShiftCount * 18 -
    repetitiveStallCount * 10 -
    fragmentedShortParaCount * 8 -
    (intraFragmentationRatio > 0.35 ? Math.round((intraFragmentationRatio - 0.3) * 25) : 0) -
    (doc.wordCount >= 120 && doc.paragraphCount <= 1 ? 30 : 0);

  const overallFlowScore = Math.max(12, Math.min(98, Math.round(rawFlowScore)));

  const cohesionBandCeilingImpact =
    fragmentationSeverity === 'severe'
      ? isRu
        ? 'Штраф за тематическую фрагментацию (−1.0 / потолок CC ≤ Band 5.0–5.5): абзацы логически не вытекают друг из друга или текст не структурирован.'
        : 'Thematic fragmentation penalty (−1.0 / CC ceiling ≤ Band 5.0–5.5): paragraphs lack progressive development across the essay.'
      : fragmentationSeverity === 'moderate'
      ? isRu
        ? 'Штраф за тематическую фрагментацию (−0.5 / потолок CC ≤ Band 6.0): обнаружен резкий смысловой скачок между абзацами или предложениями без связующего мостика.'
        : 'Thematic fragmentation penalty (−0.5 / CC ceiling ≤ Band 6.0): abrupt topic shift detected without a cohesive bridge.'
      : fragmentationSeverity === 'mild'
      ? isRu
        ? 'Лёгкое ограничение CC (≤ Band 6.5–7.0): встречаются повторяющиеся маркеры, слабые переходы внутри абзаца или недостаточно явная связь.'
        : 'Minor CC constraint (≤ Band 6.5–7.0): repetitive markers or minor progression stalls limit seamless flow.'
      : isRu
      ? 'Тематическая целостность выдержана: каждый абзац опирается на предыдущий и развивает общую линию аргументации (без штрафа за фрагментацию).'
      : 'Thematic progression is intact: each paragraph builds logically upon the previous block (no fragmentation penalty).';

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const actionableFixes: string[] = [];

  if (abruptShiftCount === 0 && contentParas.length >= 3) {
    strengths.push(
      isRu
        ? `Последовательная связь между ${contentParas.length} содержательными абзацами без резких смысловых обрывов.`
        : `Consistent progression across ${contentParas.length} content paragraphs without abrupt topic jumps.`
    );
  }
  if (totalMarkerCategories >= 3) {
    strengths.push(
      isRu
        ? `Разнообразный набор дискурсивных маркеров (${totalMarkerCategories} функциональных групп: контраст, причина/следствие, примеры и др.).`
        : `Balanced functional range of discourse markers (${totalMarkerCategories} distinct categories).`
    );
  }
  if (discourseMarkers.referencingPronounsCount >= 3) {
    strengths.push(
      isRu
        ? `Активно используются местоименные и указательные отсылки (${discourseMarkers.referencingPronounsCount}×: this, such, their), формирующие скрытую когезию.`
        : `Effective cohesive referencing (${discourseMarkers.referencingPronounsCount} instances of this/such/their) supporting internal flow.`
    );
  }
  if (strengths.length === 0) {
    strengths.push(
      isRu
        ? 'Присутствуют базовые попытки последовательно изложить мысли по теме.'
        : 'Basic attempt to sequence ideas around the prompt.'
    );
  }

  if (doc.wordCount >= 120 && doc.paragraphCount <= 1) {
    weaknesses.push(
      isRu
        ? 'Текст написан сплошным полотном (1 абзац), из-за чего отсутствует абзацная логика (Band ≤ 5.0 по CC).'
        : 'Single-block essay lacks paragraphing structure (caps CC ≤ Band 5.0).'
    );
    actionableFixes.push(
      isRu
        ? 'Разделите ответ на 4–5 логических абзацев: Introduction, Body 1, Body 2, Conclusion.'
        : 'Split the essay into 4 clear functional paragraphs (Introduction, Body 1, Body 2, Conclusion).'
    );
  }
  for (const tr of paragraphTransitions) {
    if (tr.linkType === 'abrupt_shift' || tr.linkType === 'repetitive_stall') {
      weaknesses.push(tr.critique);
    }
  }
  if (intraFragmentationRatio >= 0.38 && totalSentencePairs >= 3) {
    weaknesses.push(
      isRu
        ? `Разрывы связности внутри абзацев (${Math.round(intraFragmentationRatio * 100)}% соседних предложений не связаны общей лексикой или отсылками).`
        : `Intra-paragraph discontinuity (${Math.round(intraFragmentationRatio * 100)}% of adjacent sentences lack lexical or referential links).`
    );
    actionableFixes.push(
      isRu
        ? 'Связывайте соседние предложения методом «данное → новое» (начинайте следующее предложение с ссылки на ключевой элемент предыдущего: "This shift...", "Such pressure...").'
        : 'Chain adjacent sentences using given-to-new progression ("This approach...", "Such pressure...").'
    );
  }
  if (discourseMarkers.repeatedMarkers.length > 0) {
    weaknesses.push(
      isRu
        ? `Повтор дискурсивных маркеров: ${discourseMarkers.repeatedMarkers.map((r) => `«${r.marker}» (×${r.count})`).join(', ')}.`
        : `Overused discourse markers: ${discourseMarkers.repeatedMarkers.map((r) => `"${r.marker}" (×${r.count})`).join(', ')}.`
    );
    actionableFixes.push(
      isRu
        ? 'Замените повторяющиеся вводные слова разнообразными смысловыми переходами (however → nevertheless / in sharp contrast / conversely).'
        : 'Replace repeated linkers with varied semantic transitions and embedded clauses.'
    );
  }
  if (vocabProfile.mechanicalLinkerCount >= 4) {
    weaknesses.push(
      isRu
        ? `Избыток механических вводных связок в начале предложений (${vocabProfile.mechanicalLinkerCount}×).`
        : `Over-reliance on sentence-initial mechanical linkers (${vocabProfile.mechanicalLinkerCount} instances).`
    );
    actionableFixes.push(
      isRu
        ? 'Уберите часть вводных слов в начале строк и интегрируйте логическую связь внутрь сложного предложения.'
        : 'Reduce front-loaded sentence linkers by embedding contrast or cause inside complex clauses.'
    );
  }
  if (abruptShiftCount > 0) {
    actionableFixes.push(
      isRu
        ? 'В первой фразе каждого нового абзаца явно показывайте, как он продолжает, противопоставляет или конкретизирует предыдущий абзац.'
        : 'Begin every new body paragraph with an explicit conceptual bridge back to the previous paragraph or central thesis.'
    );
  }
  if (actionableFixes.length === 0) {
    actionableFixes.push(
      isRu
        ? 'Для уровня Band 8.5–9.0 делайте переходы между абзацами ещё более незаметными через синонимические цепочки и скрытую отсылку.'
        : 'To reach Band 8.5–9.0, rely even more on seamless lexical chains and unobtrusive referential transitions.'
    );
  }

  const summary = isRu
    ? thematicFragmentationDetected
      ? `Обнаружена тематическая фрагментация (${fragmentationSeverity === 'severe' ? 'выраженная' : 'умеренная'}): индекс потока мыслей ${overallFlowScore}/100. Выявлено смысловых разрывов между абзацами: ${abruptShiftCount}, застойных повторов: ${repetitiveStallCount}. ${cohesionBandCeilingImpact}`
      : `Поток мыслей и связность абзацев оценены на ${overallFlowScore}/100. Абзацы последовательно развивают предыдущие блоки (контрастных/синтезирующих переходов: ${paragraphTransitions.filter((t) => t.linkType !== 'abrupt_shift').length}), задействовано ${totalMarkerCategories} групп дискурсивных маркеров и ${discourseMarkers.referencingPronounsCount} отсылок.`
    : thematicFragmentationDetected
    ? `Thematic fragmentation detected (${fragmentationSeverity}): overall flow score ${overallFlowScore}/100 with ${abruptShiftCount} abrupt paragraph shift(s) and ${repetitiveStallCount} repetitive stall(s). ${cohesionBandCeilingImpact}`
    : `Flow & cohesion score: ${overallFlowScore}/100. Paragraphs build progressively across ${paragraphTransitions.length} transition(s) using ${totalMarkerCategories} discourse-marker categories and ${discourseMarkers.referencingPronounsCount} cohesive references.`;

  return {
    critique: {
      overallFlowScore,
      cohesionBandCeilingImpact,
      thematicFragmentationDetected,
      fragmentationSeverity,
      fragmentationPenaltyApplied,
      discourseMarkers,
      paragraphTransitions,
      strengths: strengths.slice(0, 4),
      weaknesses: weaknesses.slice(0, 5),
      actionableFixes: actionableFixes.slice(0, 4),
      summary,
    },
    findings,
    abruptShiftCount,
    repetitiveStallCount,
    intraFragmentationRatio,
    fragmentedShortParaCount,
  };
}
