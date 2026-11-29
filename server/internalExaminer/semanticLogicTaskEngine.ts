import type {
  ContentCheckItem,
  ParagraphAnalysisItem,
  TaskRecognitionSummary,
  WritingTask,
} from '../../src/types/ielts.ts';
import type { InternalFinding } from './grammarEngine.ts';
import type { AnalyzedParagraph, NlpDocumentAnalysis } from './nlpEngine.ts';

export interface SemanticTaskAnalysis {
  taskRecognition: TaskRecognitionSummary;
  contentChecklist: ContentCheckItem[];
  paragraphAnalysis: ParagraphAnalysisItem[];
  semanticPromptRelevance: number; // 0..1
  claimSupportRatio: number; // 0..1
  stanceClarityScore: number; // 0..1
  dataAccuracyScore: number; // 0..1 (1 if not applicable)
  duplicateSentenceRatio: number; // 0..1
  promptCopyRatio: number; // 0..1
  isGibberishOrBroken: boolean;
  findings: InternalFinding[];
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has',
  'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'can', 'may', 'might',
  'this', 'that', 'these', 'those', 'which', 'who', 'where', 'when', 'while', 'about',
  'some', 'many', 'more', 'most', 'other', 'such', 'into', 'over', 'than', 'their', 'they',
  'you', 'your', 'write', 'following', 'below', 'above', 'chart', 'graph', 'table', 'essay',
  'letter', 'reasons', 'examples', 'relevant', 'knowledge', 'experience', 'words', 'least',
  'now', 'today', 'nowadays', 'trend', 'outweigh', 'discuss', 'extent', 'agree', 'disagree',
  'opinion', 'give', 'think', 'believe', 'both', 'views', 'own', 'what', 'how', 'why',
]);

function extractKeywords(text: string): Set<string> {
  const tokens = (text.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((t) => !STOP_WORDS.has(t));
  return new Set(tokens);
}

const SEMANTIC_EQUIVALENTS: string[][] = [
  ['advantage', 'benefit', 'merit', 'positive', 'gain', 'strength', 'pro'],
  ['disadvantage', 'drawback', 'downside', 'negative', 'risk', 'challenge', 'limitation', 'con'],
  ['work', 'job', 'employment', 'career', 'consulting', 'schedule', 'deadline', 'office', 'business'],
  ['problem', 'issue', 'damage', 'fault', 'broken', 'cracked', 'defective', 'unresponsive', 'difficulty'],
  ['action', 'replace', 'replacement', 'refund', 'repair', 'arrange', 'resolve', 'compensation', 'solution'],
  ['affect', 'impact', 'disrupt', 'disrupted', 'influence', 'effect', 'force', 'forced'],
  ['remote', 'telework', 'home', 'hybrid', 'flexible'],
  ['commute', 'commuting', 'travel', 'transit', 'traffic', 'transport', 'transportation'],
  ['city', 'urban', 'metropolitan', 'town', 'district', 'borough', 'municipality'],
  ['government', 'authority', 'authorities', 'state', 'policy', 'policies', 'council'],
  ['population', 'residents', 'inhabitants', 'people', 'citizens', 'demographic', 'employees', 'workers', 'staff', 'individuals'],
];

function jaccardOverlap(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let hits = 0;
  for (const item of a) {
    if (b.has(item)) {
      hits += 1;
      continue;
    }
    // Prefix stem match (e.g. urban / urbanization, transport / transportation)
    const stem = item.slice(0, Math.max(4, item.length - 3));
    let matched = false;
    for (const candidate of b) {
      if (candidate.startsWith(stem) || item.startsWith(candidate.slice(0, Math.max(4, candidate.length - 3)))) {
        hits += 0.8;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    // Semantic synonym group match
    for (const grp of SEMANTIC_EQUIVALENTS) {
      if (grp.some((g) => item.startsWith(g.slice(0, Math.min(5, g.length))))) {
        if (Array.from(b).some((c) => grp.some((g) => c.startsWith(g.slice(0, Math.min(5, g.length)))))) {
          hits += 0.75;
          break;
        }
      }
    }
  }
  return Math.min(1, hits / Math.min(a.size, b.size));
}

function classifyAcademicTask1(task: WritingTask): string {
  const combined = `${task.taskType} ${task.title} ${task.promptText}`.toLowerCase();
  if (combined.includes('life cycle') || combined.includes('lifecycle')) return 'Life Cycle';
  if (combined.includes('process') || combined.includes('diagram') || combined.includes('manufactur') || combined.includes('stage')) {
    return 'Process Diagram';
  }
  if (combined.includes('map') || combined.includes('redevelop') || combined.includes('layout')) return 'Maps';
  if (combined.includes('mixed') || task.chartSpec?.kind === 'mixed' || (combined.includes('chart') && combined.includes('table'))) {
    return 'Mixed Charts';
  }
  if (combined.includes('pie') || task.chartSpec?.kind === 'pie') return 'Pie Chart (Static/Comparison)';
  if (combined.includes('table') || task.chartSpec?.kind === 'table') return 'Table';
  if (combined.includes('line') || task.chartSpec?.kind === 'line') return 'Line Graph (Dynamic Data)';
  if (combined.includes('bar') || task.chartSpec?.kind === 'bar') return 'Bar Chart';
  return task.taskType || 'Academic Visual Summary';
}

function classifyTask2Prompt(task: WritingTask): {
  type: string;
  requiredComponents: string[];
} {
  const p = task.promptText.toLowerCase();
  if (p.includes('discuss both') && (p.includes('give your own opinion') || p.includes('give your opinion'))) {
    return {
      type: 'Discuss Both Views and Give Opinion',
      requiredComponents: ['View A analysis', 'View B analysis', 'Clear personal opinion', 'Developed support & examples'],
    };
  }
  if (p.includes('discuss both')) {
    return {
      type: 'Discuss Both Views',
      requiredComponents: ['View A analysis', 'View B analysis', 'Balanced conclusion'],
    };
  }
  if (p.includes('outweigh')) {
    return {
      type: 'Advantages Outweigh Disadvantages',
      requiredComponents: ['Advantages analysis', 'Disadvantages analysis', 'Clear outweigh stance'],
    };
  }
  if (p.includes('advantages') && p.includes('disadvantages')) {
    return {
      type: 'Advantages and Disadvantages',
      requiredComponents: ['Advantages analysis', 'Disadvantages analysis', 'Supporting examples'],
    };
  }
  if (p.includes('to what extent do you agree') || p.includes('agree or disagree')) {
    return {
      type: 'Agree or Disagree (Opinion)',
      requiredComponents: ['Clear stance in intro & conclusion', 'Body arguments supporting stance', 'Counter-argument or nuance', 'Relevant examples'],
    };
  }
  if ((p.includes('cause') || p.includes('why')) && (p.includes('solution') || p.includes('solve') || p.includes('measure'))) {
    return {
      type: 'Causes and Solutions',
      requiredComponents: ['Root causes explained', 'Concrete solutions proposed', 'Logical cause-solution link'],
    };
  }
  if (p.includes('problem') && p.includes('solution')) {
    return {
      type: 'Problem and Solution',
      requiredComponents: ['Core problems explained', 'Viable solutions proposed', 'Specific supporting details'],
    };
  }
  if (p.includes('cause') && p.includes('effect')) {
    return {
      type: 'Cause and Effect',
      requiredComponents: ['Causes analyzed', 'Effects/consequences analyzed', 'Supporting evidence'],
    };
  }
  if (p.includes('positive or negative development')) {
    return {
      type: 'Positive or Negative Development',
      requiredComponents: ['Clear evaluation (positive/negative)', 'Supporting arguments', 'Concrete examples'],
    };
  }
  const questionMarks = (task.promptText.match(/\?/g) ?? []).length;
  if (questionMarks >= 2) {
    return {
      type: 'Two-Part / Direct Questions',
      requiredComponents: ['Direct answer to Question 1', 'Direct answer to Question 2', 'Supporting reasoning'],
    };
  }
  return {
    type: task.taskType || 'Argumentative Essay',
    requiredComponents: ['Direct prompt coverage', 'Clear thesis', 'Developed supporting arguments'],
  };
}

function classifyGeneralLetter(task: WritingTask): {
  purpose: string;
  expectedTone: 'formal' | 'semi-formal' | 'informal';
} {
  const p = `${task.title} ${task.promptText}`.toLowerCase();
  let expectedTone: 'formal' | 'semi-formal' | 'informal' = 'semi-formal';
  if (p.includes('friend') || p.includes('penpal') || p.includes('relative') || p.includes('classmate') || p.includes('informal')) {
    expectedTone = 'informal';
  } else if (
    p.includes('manager') ||
    p.includes('director') ||
    p.includes('editor') ||
    p.includes('council') ||
    p.includes('sir or madam') ||
    p.includes('company') ||
    p.includes('formal') ||
    p.includes('application') ||
    p.includes('complaint')
  ) {
    expectedTone = 'formal';
  }

  let purpose = 'Explaining a situation';
  if (p.includes('complain') || p.includes('dissatisfied') || p.includes('broken') || p.includes('damaged')) purpose = 'Making a complaint';
  else if (p.includes('apolog') || p.includes('sorry')) purpose = 'Apologizing';
  else if (p.includes('invit') || p.includes('reunion') || p.includes('party')) purpose = 'Inviting someone';
  else if (p.includes('advise') || p.includes('advice') || p.includes('recommend')) purpose = 'Giving advice / suggestions';
  else if (p.includes('apply') || p.includes('job') || p.includes('position') || p.includes('volunteer')) purpose = 'Applying or expressing interest';
  else if (p.includes('thank') || p.includes('grateful')) purpose = 'Thanking someone';
  else if (p.includes('arrange') || p.includes('schedule') || p.includes('book')) purpose = 'Making arrangements';
  else if (p.includes('request') || p.includes('ask for') || p.includes('information')) purpose = 'Requesting information';
  else if (p.includes('suggest')) purpose = 'Making suggestions';

  return { purpose, expectedTone };
}

function collectChartValidNumbers(task: WritingTask): {
  exactNumbers: Set<number>;
  years: Set<number>;
  seriesTrends: Array<{
    name: string;
    direction: 'up' | 'down' | 'flat' | 'mixed';
    hasUpSegment: boolean;
    hasDownSegment: boolean;
    startVal: number;
    endVal: number;
  }>;
  isPercentUnit: boolean;
} {
  const exactNumbers = new Set<number>();
  const years = new Set<number>();
  const seriesTrends: Array<{
    name: string;
    direction: 'up' | 'down' | 'flat' | 'mixed';
    hasUpSegment: boolean;
    hasDownSegment: boolean;
    startVal: number;
    endVal: number;
  }> = [];
  let isPercentUnit = false;

  const addNumber = (n: number) => {
    if (!Number.isFinite(n)) return;
    exactNumbers.add(n);
    exactNumbers.add(Math.round(n));
    exactNumbers.add(Number(n.toFixed(1)));
  };

  // Extract any numbers/years in promptText too
  for (const m of task.promptText.matchAll(/\b\d+(?:,\d{3})*(?:\.\d+)?\b/g)) {
    const num = Number(m[0].replace(/,/g, ''));
    if (num >= 1700 && num <= 2100) years.add(num);
    addNumber(num);
  }

  const c = task.chartSpec;
  if (!c) return { exactNumbers, years, seriesTrends, isPercentUnit };

  if (c.unit && c.unit.includes('%')) isPercentUnit = true;
  if (c.pieSlices && c.pieSlices.length > 0) isPercentUnit = true;

  for (const cat of c.categories ?? []) {
    for (const m of String(cat).matchAll(/\b\d{4}\b/g)) {
      years.add(Number(m[0]));
    }
  }

  for (const s of c.series ?? []) {
    const vals = s.values ?? [];
    for (const v of vals) addNumber(v);
    if (vals.length >= 2) {
      const startVal = vals[0];
      const endVal = vals[vals.length - 1];
      let hasUpSegment = false;
      let hasDownSegment = false;
      for (let k = 1; k < vals.length; k++) {
        if (vals[k] > vals[k - 1]) hasUpSegment = true;
        if (vals[k] < vals[k - 1]) hasDownSegment = true;
      }
      let direction: 'up' | 'down' | 'flat' | 'mixed' = 'flat';
      const diff = endVal - startVal;
      if (hasUpSegment && hasDownSegment) direction = 'mixed';
      else if (Math.abs(diff) <= Math.max(0.5, Math.abs(startVal) * 0.02)) direction = 'flat';
      else if (diff > 0) direction = 'up';
      else direction = 'down';
      seriesTrends.push({
        name: s.name.toLowerCase(),
        direction,
        hasUpSegment,
        hasDownSegment,
        startVal,
        endVal,
      });
    }
  }

  for (const p of c.pieSlices ?? []) {
    addNumber(p.value);
    if (p.value > 0 && p.value < 100) addNumber(100 - p.value);
  }
  for (const p of c.secondaryPie?.slices ?? []) {
    addNumber(p.value);
    if (p.value > 0 && p.value < 100) addNumber(100 - p.value);
  }

  for (const row of c.tableRows ?? []) {
    const rowNums: number[] = [];
    for (const cell of row) {
      const str = String(cell);
      for (const m of str.matchAll(/\d+(?:,\d{3})*(?:\.\d+)?/g)) {
        const val = Number(m[0].replace(/,/g, ''));
        if (val >= 1700 && val <= 2100) years.add(val);
        addNumber(val);
        rowNums.push(val);
        if (str.includes('%') && val > 0 && val < 100) {
          addNumber(100 - val);
        }
      }
      if (str.includes('%')) isPercentUnit = true;
    }
    // Allow simple row sums/differences (e.g. "other districts = total - Manhattan")
    if (rowNums.length >= 2) {
      for (let i = 0; i < rowNums.length; i++) {
        for (let j = i + 1; j < rowNums.length; j++) {
          addNumber(Math.abs(rowNums[i] - rowNums[j]));
          addNumber(rowNums[i] + rowNums[j]);
        }
      }
    }
  }

  // Also allow column sums/differences across tableRows (e.g. comparing Total NYC - Manhattan across rows)
  if (Array.isArray(c.tableRows) && c.tableRows.length >= 2) {
    const colValues: number[][] = [];
    for (const row of c.tableRows) {
      row.forEach((cell, idx) => {
        const cleaned = Number(String(cell).replace(/[,%$£€\s]/g, ''));
        if (Number.isFinite(cleaned)) {
          colValues[idx] = colValues[idx] ?? [];
          colValues[idx].push(cleaned);
        }
      });
    }
    for (const col of colValues) {
      if (col.length >= 2) {
        addNumber(col[col.length - 1] - col[0]);
      }
    }
  }

  return { exactNumbers, years, seriesTrends, isPercentUnit };
}

function isNumberCloseToChart(num: number, validSet: Set<number>): boolean {
  if (validSet.has(num)) return true;
  for (const v of validSet) {
    const tol = Math.max(1.5, Math.abs(v) * 0.04); // Allow reasonable rounding like "nearly 80,000" or "about 76%"
    if (Math.abs(v - num) <= tol) return true;
  }
  return false;
}

function verifyTask1DataAccuracy(
  task: WritingTask,
  doc: NlpDocumentAnalysis,
  isRu: boolean
): {
  checked: boolean;
  accuracyRate: number;
  verifiedNumbers: string[];
  dataErrors: string[];
  findings: InternalFinding[];
} {
  const { exactNumbers, years, seriesTrends } = collectChartValidNumbers(task);
  if (exactNumbers.size === 0 && !task.chartSpec) {
    return {
      checked: false,
      accuracyRate: 1,
      verifiedNumbers: [],
      dataErrors: [],
      findings: [],
    };
  }

  const verifiedNumbers: string[] = [];
  const dataErrors: string[] = [];
  const findings: InternalFinding[] = [];

  for (const sen of doc.sentences) {
    // 1. Verify cited numerical values against chartSpec
    const numRegex = /\b\d+(?:,\d{3})*(?:\.\d+)?%?/g;
    let m: RegExpExecArray | null;
    while ((m = numRegex.exec(sen.text)) !== null) {
      const raw = m[0];
      const numericVal = Number(raw.replace(/[,%]/g, ''));
      if (!Number.isFinite(numericVal)) continue;

      // Skip small ordinal/structural numbers like "two centuries", "five districts" or years
      if (years.has(numericVal) || (numericVal <= 10 && !raw.includes('%') && !raw.includes('.'))) {
        continue;
      }

      if (isNumberCloseToChart(numericVal, exactNumbers)) {
        verifiedNumbers.push(raw);
      } else {
        // Check if it looks like an approximation like "millions" or multiplier
        const msg = isRu
          ? `Значение «${raw}» не совпадает с данными таблицы/графика.`
          : `Reported figure "${raw}" does not match the source chart/table values.`;
        dataErrors.push(msg);
        const absStart = sen.startIndex + m.index;
        findings.push({
          id: `int-data-${absStart}`,
          startIndex: absStart,
          endIndex: absStart + raw.length,
          originalPhrase: raw,
          correction: '[verify figure against chart]',
          category: 'Data Inaccuracy',
          subRule: 'Incorrect / Unverified Chart Figure',
          severity: 'error',
          confidence: 'medium',
          findingSource: 'model',
          explanation: isRu
            ? `Число «${raw}» отсутствует в исходных данных графика/таблицы (или неверно рассчитано).`
            : `The figure "${raw}" is not supported by the source visual data.`,
          whyIncorrect: isRu ? 'Фактическая неточность при передаче данных графика.' : 'Factual inaccuracy in reporting visual data.',
          ieltsImpact: isRu
            ? 'Искажение данных напрямую снижает Task Achievement в Academic Task 1.'
            : 'Inaccurate data reporting directly lowers Task Achievement in Academic Task 1.',
          improvementTip: isRu
            ? 'Сверяйте каждую цифру и единицу измерения (%, тысячи, абсолютные значения) с исходной таблицей.'
            : 'Double-check every figure and unit directly against the chart before submitting.',
          alternatives: ['Verify against source table/chart'],
          learningTopic: 'Task 1 Data Accuracy',
          sentenceIndex: sen.index,
        });
      }
    }

    // 2. Verify trend direction when a specific series name is paired with up/down verbs (skip multi-series contrast sentences)
    const senLower = sen.text.toLowerCase();
    const isMultiSeriesContrast = /\b(whereas|while|in contrast|by contrast|compared to|compared with)\b/i.test(sen.text);
    const GENERIC_SERIES_WORDS = new Set(['total', 'all', 'other', 'others', 'average', 'rate', 'share', 'number', 'percentage', 'city', 'people']);
    for (const tr of seriesTrends) {
      if (isMultiSeriesContrast) continue;
      const specificParts = tr.name
        .split(/\s+/)
        .filter((p) => p.length >= 3 && !GENERIC_SERIES_WORDS.has(p));
      if (specificParts.length === 0) continue;
      const mentionsSeries = specificParts.some((p) => new RegExp(`\\b${p}\\b`, 'i').test(senLower));
      if (!mentionsSeries) continue;

      const hasUpVerb = /\b(rose|increased|grew|climbed|surged|soared|expanded|doubled|tripled|went up)\b/i.test(sen.text);
      const hasDownVerb = /\b(fell|decreased|declined|dropped|plummeted|shrank|halved|contracted|went down)\b/i.test(sen.text);

      // Only flag inverted trend if the series NEVER moved in that direction (or sentence explicitly summarizes "overall")
      const isOverallClaim = /\b(overall|throughout|entire period|over the two centuries|from \d{4} to \d{4})\b/i.test(sen.text);
      const invalidUp = hasUpVerb && !hasDownVerb && (!tr.hasUpSegment || (isOverallClaim && tr.direction === 'down'));
      const invalidDown = hasDownVerb && !hasUpVerb && (!tr.hasDownSegment || (isOverallClaim && tr.direction === 'up'));

      if (invalidUp) {
        const upM = /\b(rose|increased|grew|climbed|surged|soared|went up)\b/i.exec(sen.text);
        if (upM && upM.index !== undefined) {
          const absStart = sen.startIndex + upM.index;
          const msg = isRu
            ? `Для «${tr.name}» указан рост («${upM[0]}»), хотя по графику показатель снизился (${tr.startVal} → ${tr.endVal}).`
            : `Series "${tr.name}" decreased overall (${tr.startVal} → ${tr.endVal}), contradicting "${upM[0]}".`;
          dataErrors.push(msg);
          findings.push({
            id: `int-trend-${absStart}`,
            startIndex: absStart,
            endIndex: absStart + upM[0].length,
            originalPhrase: upM[0],
            correction: 'declined',
            category: 'Data Inaccuracy',
            subRule: 'Inverted Trend Description',
            severity: 'error',
            confidence: 'high',
            findingSource: 'model',
            explanation: msg,
            whyIncorrect: isRu ? 'Направление тренда перепутано с противоположным.' : 'Trend direction contradicts the source series.',
            ieltsImpact: isRu ? 'Серьёзная ошибка по критерию Task Achievement.' : 'Serious Task Achievement data inaccuracy.',
            improvementTip: isRu ? 'Проверяйте начальное и конечное значение каждой линии перед выбором глагола тренда.' : 'Check start and end points of each series before choosing increase/decrease verbs.',
            alternatives: ['declined', 'fell', 'decreased'],
            learningTopic: 'Task 1 Trend Accuracy',
            sentenceIndex: sen.index,
          });
        }
      } else if (invalidDown) {
        const dnM = /\b(fell|decreased|declined|dropped|plummeted|shrank|went down)\b/i.exec(sen.text);
        if (dnM && dnM.index !== undefined) {
          const absStart = sen.startIndex + dnM.index;
          const msg = isRu
            ? `Для «${tr.name}» указано снижение («${dnM[0]}»), хотя по графику показатель вырос (${tr.startVal} → ${tr.endVal}).`
            : `Series "${tr.name}" increased overall (${tr.startVal} → ${tr.endVal}), contradicting "${dnM[0]}".`;
          dataErrors.push(msg);
          findings.push({
            id: `int-trend-${absStart}`,
            startIndex: absStart,
            endIndex: absStart + dnM[0].length,
            originalPhrase: dnM[0],
            correction: 'increased',
            category: 'Data Inaccuracy',
            subRule: 'Inverted Trend Description',
            severity: 'error',
            confidence: 'high',
            findingSource: 'model',
            explanation: msg,
            whyIncorrect: isRu ? 'Направление тренда перепутано с противоположным.' : 'Trend direction contradicts the source series.',
            ieltsImpact: isRu ? 'Серьёзная ошибка по критерию Task Achievement.' : 'Serious Task Achievement data inaccuracy.',
            improvementTip: isRu ? 'Проверяйте начальное и конечное значение каждой линии перед выбором глагола тренда.' : 'Check start and end points of each series before choosing increase/decrease verbs.',
            alternatives: ['increased', 'rose', 'grew'],
            learningTopic: 'Task 1 Trend Accuracy',
            sentenceIndex: sen.index,
          });
        }
      }
    }
  }

  const totalChecked = verifiedNumbers.length + dataErrors.length;
  const accuracyRate = totalChecked > 0 ? Number((verifiedNumbers.length / totalChecked).toFixed(2)) : 1;

  return {
    checked: true,
    accuracyRate,
    verifiedNumbers: Array.from(new Set(verifiedNumbers)).slice(0, 14),
    dataErrors,
    findings,
  };
}

function inferParagraphRole(
  para: AnalyzedParagraph,
  index: number,
  total: number,
  task: WritingTask
): ParagraphAnalysisItem['role'] {
  const lower = para.text.toLowerCase();
  if (task.format === 'general' && task.taskNumber === 1) {
    if (index === 0) return 'Opening';
    if (index === total - 1 && (lower.includes('sincerely') || lower.includes('faithfully') || lower.includes('regards') || lower.includes('look forward'))) {
      return 'Closing';
    }
    return 'Body';
  }
  if (index === 0) return 'Introduction';
  if (
    task.taskNumber === 1 &&
    (/\b(overall|in general|to summarize|broadly speaking|on the whole)\b/i.test(lower) ||
      (index === 1 && !/\d{2,}/.test(para.text)))
  ) {
    return 'Overview';
  }
  if (
    index === total - 1 &&
    total >= 3 &&
    (task.taskNumber === 2 || /\b(overall|in conclusion|to conclude|to sum up|in summary)\b/i.test(lower))
  ) {
    return task.taskNumber === 1 && /\boverall\b/i.test(lower) ? 'Overview' : 'Conclusion';
  }
  return 'Body';
}

export function analyzeSemanticsAndTask(
  task: WritingTask,
  doc: NlpDocumentAnalysis,
  feedbackLanguage: 'ru' | 'en'
): SemanticTaskAnalysis {
  const isRu = feedbackLanguage !== 'en';
  const findings: InternalFinding[] = [];
  const promptKeywords = extractKeywords(`${task.title} ${task.promptText} ${(task.bulletPoints ?? []).join(' ')}`);

  const paragraphAnalysis: ParagraphAnalysisItem[] = [];
  let relevanceSum = 0;
  let relevanceCount = 0;
  let bodyParagraphsWithExamplesOrReasons = 0;
  let totalBodyParagraphs = 0;

  doc.paragraphs.forEach((p, idx) => {
    const role = inferParagraphRole(p, idx, doc.paragraphs.length, task);
    const isShortLetterMeta =
      task.format === 'general' &&
      task.taskNumber === 1 &&
      p.wordCount <= 8 &&
      (/^(dear|hi|hello)\b/i.test(p.text) || /\b(yours|regards|wishes|sincerely|faithfully)\b/i.test(p.text) || idx === doc.paragraphs.length - 1);

    const pKeywords = extractKeywords(p.text);
    const rel = jaccardOverlap(promptKeywords, pKeywords);
    if (!isShortLetterMeta) {
      relevanceSum += rel;
      relevanceCount += 1;
    }

    const hasReasonMarker =
      /\b(because|since|as a result|consequently|therefore|due to|this leads to|which means|so that|allowing|forcing|resulting in|when\s+[a-z]+|without\s+[a-z]+|particularly|which\s+(?:frees|lowers|creates|prevents|enables))\b/i.test(
        p.text
      );
    const hasExampleOrData =
      /\b(for example|for instance|such as|specifically|in particular|study|research|data|survey|firms|companies|workers|employees|residents|newly hired|lower-income)\b/i.test(
        p.text
      ) || /\d+%?/.test(p.text);

    if (role === 'Body') {
      totalBodyParagraphs += 1;
      if (hasReasonMarker || hasExampleOrData) {
        bodyParagraphsWithExamplesOrReasons += 1;
      }
    }

    const strengths: string[] = [];
    const weaknesses: string[] = [];
    const suggestions: string[] = [];

    if (isShortLetterMeta || rel >= 0.25) {
      strengths.push(isRu ? 'Абзац удерживает связь с темой задания.' : 'Paragraph stays aligned with the prompt topic.');
    } else {
      weaknesses.push(isRu ? 'Слабая лексико-смысловая привязка к ключевым понятиям задания.' : 'Weak semantic alignment with prompt keywords.');
      suggestions.push(isRu ? 'Явнее свяжите аргумент абзаца с формулировкой вопроса.' : 'Tie the paragraph topic sentence directly to the prompt question.');
    }

    if (role === 'Body' && p.wordCount < 45 && task.taskNumber === 2) {
      weaknesses.push(isRu ? `Короткий основной абзац (${p.wordCount} слов) — аргумент недостаточно раскрыт.` : `Underdeveloped body paragraph (${p.wordCount} words).`);
      suggestions.push(isRu ? 'Разверните цепочку: тезис → причина → конкретный пример → вывод.' : 'Expand using Claim → Explanation → Example → Result.');
    } else if (role === 'Body' && hasReasonMarker && hasExampleOrData) {
      strengths.push(isRu ? 'Есть и объяснение причины, и конкретный пример/данные.' : 'Combines reasoning with specific evidence/example.');
    } else if (role === 'Body' && !hasExampleOrData && task.taskNumber === 2) {
      weaknesses.push(isRu ? 'Не хватает конкретного примера или подтверждающего факта.' : 'Lacks a concrete supporting example or illustration.');
      suggestions.push(isRu ? 'Добавьте конкретный пример (for instance...) для повышения Task Response.' : 'Include a specific illustrative example to strengthen Task Response.');
    }

    let effectiveness: ParagraphAnalysisItem['logicalEffectiveness'] = 'moderate';
    if (weaknesses.length === 0 && (strengths.length >= 2 || p.wordCount >= 40)) effectiveness = 'strong';
    else if (weaknesses.length >= 2 || (!isShortLetterMeta && p.wordCount < 25)) effectiveness = 'weak';

    const firstSentence = p.sentences[0]?.text ?? p.text.slice(0, 90);
    paragraphAnalysis.push({
      index: idx + 1,
      role,
      wordCount: p.wordCount,
      mainIdea: firstSentence.length > 110 ? `${firstSentence.slice(0, 107)}…` : firstSentence,
      logicalEffectiveness: effectiveness,
      relevanceScore: Number((isShortLetterMeta ? 1 : rel).toFixed(2)),
      strengths,
      weaknesses,
      suggestions,
    });
  });

  const wholeEssayOverlap = jaccardOverlap(promptKeywords, extractKeywords(doc.rawText));
  const avgParaRel = relevanceCount > 0 ? relevanceSum / relevanceCount : 0;
  const semanticPromptRelevance = Number(
    Math.min(1, avgParaRel * 0.55 + wholeEssayOverlap * 0.45).toFixed(2)
  );
  const claimSupportRatio =
    totalBodyParagraphs > 0 ? Number((bodyParagraphsWithExamplesOrReasons / totalBodyParagraphs).toFixed(2)) : 0.45;

  // Detect sentence duplication, prompt copying, and gibberish/non-English input
  const normSentences = doc.sentences.map((s) =>
    s.text.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim()
  );
  const uniqueSentences = new Set(normSentences.filter((s) => s.length >= 12));
  const duplicateSentenceRatio =
    normSentences.length > 0
      ? Number(Math.max(0, (normSentences.length - uniqueSentences.size) / normSentences.length).toFixed(2))
      : 0;

  const promptNorm = task.promptText.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  let copiedCount = 0;
  for (const sNorm of normSentences) {
    if (sNorm.split(' ').length >= 6 && promptNorm.includes(sNorm)) {
      copiedCount += 1;
    }
  }
  const promptCopyRatio =
    normSentences.length > 0 ? Number((copiedCount / normSentences.length).toFixed(2)) : 0;

  const finiteSentenceRatio =
    doc.sentenceCount > 0
      ? doc.sentences.filter((s) => s.hasFiniteVerb).length / doc.sentenceCount
      : 0;
  const isGibberishOrBroken =
    doc.unknownWordRatio >= 0.14 ||
    (doc.wordCount >= 15 && finiteSentenceRatio < 0.45);

  // Task-specific recognition & checklist
  const contentChecklist: ContentCheckItem[] = [];
  const minWords = task.taskNumber === 1 ? 150 : 250;
  const meetsLength = doc.wordCount >= minWords;

  contentChecklist.push({
    label: isRu ? `Объём текста (минимум ${minWords} слов)` : `Minimum Word Count (${minWords}+ words)`,
    met: meetsLength,
    note: meetsLength
      ? isRu
        ? `Написано ${doc.wordCount} слов — минимальный порог выполнен.`
        : `${doc.wordCount} words written — meets minimum target.`
      : isRu
      ? `Написано ${doc.wordCount} из ${minWords} обязательных слов — применяется штраф за недобор объёма.`
      : `Only ${doc.wordCount} of ${minWords} required words — under-length penalty applies.`,
  });

  let taskRecognition: TaskRecognitionSummary;
  let dataAccuracyScore = 1;
  let stanceClarityScore = 0.85;

  if (task.format === 'academic' && task.taskNumber === 1) {
    const detectedType = classifyAcademicTask1(task);
    const hasOverviewPara = paragraphAnalysis.some((p) => p.role === 'Overview');
    const overviewMarkers = /\b(overall|in general|broadly|on the whole|in summary|to summarize|clear(?:ly)?|main trend|notably)\b/i.test(
      doc.rawText
    );
    const overviewPara = paragraphAnalysis.find((p) => p.role === 'Overview');
    const overviewHasOnlyNumbers = overviewPara ? (overviewPara.mainIdea.match(/\d+/g) ?? []).length >= 4 : false;
    const overviewQuality: TaskRecognitionSummary['overviewQuality'] =
      hasOverviewPara && !overviewHasOnlyNumbers
        ? 'effective'
        : overviewMarkers
        ? 'present_weak'
        : 'missing';

    contentChecklist.push({
      label: isRu ? 'Чёткий обзор ключевых трендов (Overview)' : 'Clear Summary Overview',
      met: overviewQuality === 'effective',
      note:
        overviewQuality === 'effective'
          ? isRu
            ? 'Выделен отдельный обзор главных тенденций и контрастов без перегрузки деталями.'
            : 'Dedicated overview summarizes main trends and comparisons effectively.'
          : overviewQuality === 'present_weak'
          ? isRu
            ? 'Обзор намечен, но сформулирован слишком общо или смешан с конкретными цифрами.'
            : 'Overview signal exists, but needs a clearer standalone summary of main trends.'
          : isRu
          ? 'Отсутствует чёткий Overview — по стандартам IELTS это ограничивает Task Achievement на Band 5.0.'
          : 'Missing clear Overview — caps Task Achievement around Band 5.0.',
    });

    const dataCheck = verifyTask1DataAccuracy(task, doc, isRu);
    findings.push(...dataCheck.findings);
    dataAccuracyScore = dataCheck.checked ? dataCheck.accuracyRate : 1;

    contentChecklist.push({
      label: isRu ? 'Точность цифр, процентов и сравнений' : 'Data & Comparison Accuracy',
      met: dataCheck.dataErrors.length === 0,
      note:
        dataCheck.dataErrors.length === 0
          ? isRu
            ? 'Числовые данные и направления трендов соответствуют исходному заданию.'
            : 'Reported figures and trend directions align with the source data.'
          : isRu
          ? `Обнаружены возможные расхождения в данных (${dataCheck.dataErrors.length}): ${dataCheck.dataErrors[0]}`
          : `Detected ${dataCheck.dataErrors.length} potential data discrepancy: ${dataCheck.dataErrors[0]}`,
    });

    const hasComparisons = /\b(while|whereas|compared to|in contrast|higher than|lower than|more than|less than|respectively|largest|smallest|double|triple)\b/i.test(
      doc.rawText
    );
    contentChecklist.push({
      label: isRu ? 'Сравнение и логическая группировка' : 'Relevant Comparisons & Grouping',
      met: hasComparisons && doc.paragraphCount >= 3,
      note:
        hasComparisons && doc.paragraphCount >= 3
          ? isRu
            ? 'Присутствуют сопоставительные конструкции и логическое деление на абзацы.'
            : 'Uses comparative language with logical paragraph grouping.'
          : isRu
          ? 'Добавьте явные сравнения между категориями (whereas, compared with) и чёткую структуру из 3–4 абзацев.'
          : 'Add explicit comparisons (whereas, in contrast) and clear 3–4 paragraph grouping.',
    });

    // Flag missing overview in text if absent
    if (overviewQuality === 'missing' && doc.sentences[1]) {
      const s = doc.sentences[1];
      findings.push({
        id: `int-no-overview-${s.startIndex}`,
        startIndex: s.startIndex,
        endIndex: Math.min(s.endIndex, s.startIndex + Math.min(s.text.length, 48)),
        originalPhrase: s.text.slice(0, Math.min(s.text.length, 48)),
        correction: 'Overall, [summarize the 2 most prominent trends without specific figures].',
        category: 'Task Achievement / Task Response',
        subRule: 'Missing Task 1 Overview',
        severity: 'error',
        confidence: 'high',
        findingSource: 'rule',
        explanation: isRu
          ? 'В Academic Task 1 не обнаружен чёткий абзац Overview (начинающийся с Overall / In general).'
          : 'Academic Task 1 lacks a clear Overview paragraph summarizing overall trends.',
        whyIncorrect: isRu ? 'Без Overview невозможно получить Band 6.0+ за Task Achievement.' : 'Without an overview, Task Achievement cannot exceed Band 5.0.',
        ieltsImpact: isRu ? 'Критическое требование IELTS Academic Task 1.' : 'Core Band descriptor requirement for Academic Task 1.',
        improvementTip: isRu ? 'Выделите 2-й абзац под 2 ключевых тренда без цифр, начиная со слова "Overall,".' : 'Place a dedicated 2-sentence Overview right after the introduction starting with "Overall,".',
        alternatives: ['Overall, the most notable trend is that...'],
        learningTopic: 'Academic Task 1 Overview',
        sentenceIndex: s.index,
      });
    }

    taskRecognition = {
      detectedTaskType: detectedType,
      confidence: 'high',
      mainTopic: task.title,
      mainQuestion: task.promptText.slice(0, 140),
      requiredComponents: ['Paraphrased Introduction', 'Clear Overview', 'Key Data Selection', 'Accurate Comparisons'],
      addressedComponents: contentChecklist.filter((c) => c.met).map((c) => c.label),
      missingComponents: contentChecklist.filter((c) => !c.met).map((c) => c.label),
      overviewQuality,
      dataAccuracyReport: {
        checked: dataCheck.checked,
        accuracyRate: dataCheck.accuracyRate,
        verifiedNumbers: dataCheck.verifiedNumbers,
        dataErrors: dataCheck.dataErrors,
      },
    };
  } else if (task.format === 'general' && task.taskNumber === 1) {
    const letterMeta = classifyGeneralLetter(task);
    const hasSalutation = /^(dear|hi|hello)\b/i.test(doc.rawText.trim());
    const hasSignOff = /\b(yours faithfully|yours sincerely|best regards|kind regards|best wishes|warm regards|cheers|love)\b/i.test(
      doc.rawText
    );
    const usesFaithfully = /yours faithfully/i.test(doc.rawText);
    const usesSincerely = /yours sincerely/i.test(doc.rawText);
    const usesSirMadam = /dear sir(?:\s+or\s+|\s*\/\s*)madam/i.test(doc.rawText);
    const signOffMismatch = (usesSirMadam && usesSincerely) || (hasSalutation && !usesSirMadam && usesFaithfully);

    contentChecklist.push({
      label: isRu
        ? `Соответствие регистра письма (${letterMeta.expectedTone})`
        : `Consistent Letter Tone (${letterMeta.expectedTone})`,
      met: hasSalutation && hasSignOff && !signOffMismatch,
      note: signOffMismatch
        ? isRu
          ? 'Несовпадение обращения и прощания: с «Dear Sir or Madam» сочетается «Yours faithfully», а с фамилией — «Yours sincerely».'
          : 'Salutation/sign-off mismatch: "Dear Sir or Madam" pairs with "Yours faithfully", named recipients with "Yours sincerely".'
        : hasSalutation && hasSignOff
        ? isRu
          ? `Письмо оформлено с корректным обращением и завершением в тоне ${letterMeta.expectedTone}.`
          : `Appropriate opening and closing for a ${letterMeta.expectedTone} letter.`
        : isRu
        ? 'Проверьте наличие стандартного обращения (Dear ...) и завершения письма (Yours sincerely / Best wishes).'
        : 'Include a proper salutation and sign-off matching the letter tone.',
    });

    // Check every bullet point semantic coverage
    const bullets = task.bulletPoints ?? [];
    const missedBullets: string[] = [];
    bullets.forEach((b) => {
      const bKeys = extractKeywords(b);
      const overlap = jaccardOverlap(bKeys, extractKeywords(doc.rawText));
      if (overlap < 0.2) {
        missedBullets.push(b);
      }
    });

    contentChecklist.push({
      label: isRu ? 'Раскрытие всех пунктов плана (bullet points)' : 'Coverage of All Bullet Points',
      met: missedBullets.length === 0,
      note:
        missedBullets.length === 0
          ? isRu
            ? `Все обязательные пункты задания (${bullets.length}) отражены в письме.`
            : `All ${bullets.length} prompt bullet points are addressed.`
          : isRu
          ? `Возможно, недостаточно раскрыт пункт: «${missedBullets[0]}».`
          : `Bullet point may be underdeveloped or missed: "${missedBullets[0]}".`,
    });

    const openingSample = `${doc.paragraphs[0]?.text ?? ''} ${doc.paragraphs[1]?.text ?? ''}`;
    const clearPurpose = /\b(i am writing to|this letter is to|i wanted to|thank you for|i would like to|i am sorry|congratulations)\b/i.test(
      openingSample
    );
    contentChecklist.push({
      label: isRu ? 'Ясная коммуникативная цель в первом абзаце' : 'Clear Purpose in Opening Paragraph',
      met: clearPurpose,
      note: clearPurpose
        ? isRu
          ? 'Цель письма чётко обозначена с первых строк.'
          : 'Letter purpose is clearly stated in the opening.'
        : isRu
        ? 'Сформулируйте цель письма прямо в первом предложении («I am writing to...»).'
        : 'State the reason for writing explicitly in the opening sentence.',
    });

    // Detect register mismatch inside informal vs formal letter
    if (letterMeta.expectedTone === 'formal') {
      const slangM = /\b(hey guys|what's up|wanna|gonna|cheers|lots of love|lol)\b/i.exec(doc.rawText);
      if (slangM && slangM.index !== undefined) {
        findings.push({
          id: `int-reg-gt-${slangM.index}`,
          startIndex: slangM.index,
          endIndex: slangM.index + slangM[0].length,
          originalPhrase: slangM[0],
          correction: 'I would appreciate your assistance',
          category: 'Register and Style',
          subRule: 'Inappropriate Informal Register in Formal Letter',
          severity: 'error',
          confidence: 'high',
          findingSource: 'rule',
          explanation: isRu
            ? `Фраза «${slangM[0]}» недопустима в официальном письме.`
            : `"${slangM[0]}" is overly informal for a formal IELTS General Training letter.`,
          whyIncorrect: isRu ? 'Нарушен официальный регистр письма.' : 'Informal expression inside a formal letter.',
          ieltsImpact: isRu ? 'Неуместный тон снижает Task Achievement до Band 5.5–6.0.' : 'Tone inconsistency reduces Task Achievement.',
          improvementTip: isRu ? 'Используйте вежливые официальные формулы ("I would be grateful if...", "Yours faithfully").' : 'Use polite formal phrasing throughout.',
          alternatives: ['Dear Sir or Madam', 'Yours faithfully'],
          learningTopic: 'General Training Letter Register',
          sentenceIndex: 0,
        });
      }
    }

    taskRecognition = {
      detectedTaskType: `${letterMeta.expectedTone === 'formal' ? 'Formal' : letterMeta.expectedTone === 'informal' ? 'Informal' : 'Semi-formal'} Letter · ${letterMeta.purpose}`,
      confidence: 'high',
      mainTopic: task.title,
      mainQuestion: task.promptText.slice(0, 140),
      requiredComponents: bullets.length > 0 ? bullets : ['Clear purpose', 'Consistent tone', 'Proper closing'],
      addressedComponents: bullets.filter((b) => !missedBullets.includes(b)),
      missingComponents: missedBullets,
      letterTone: letterMeta.expectedTone,
      letterPurpose: letterMeta.purpose,
    };
  } else {
    // Task 2 Academic or General Training
    const t2Meta = classifyTask2Prompt(task);
    const introText = doc.paragraphs[0]?.text ?? '';
    const conclusionText = doc.paragraphs[doc.paragraphs.length - 1]?.text ?? '';
    const hasOpinionSignal = /\b(i believe|i think|i agree|i disagree|in my opinion|from my perspective|this essay will argue|largely agree|outweigh|to a large extent|i contend|both views|bigger than)\b/i.test(
      `${introText} ${conclusionText}`
    );
    const hasAgreesIntro = /\bi\s+(?:strongly\s+)?agree\b/i.test(introText);
    const hasDisagreesConclusion = /\bi\s+(?:strongly\s+)?disagree\b/i.test(conclusionText);
    const stanceContradiction = hasAgreesIntro && hasDisagreesConclusion;

    stanceClarityScore = stanceContradiction ? 0.35 : hasOpinionSignal ? 0.9 : 0.6;

    contentChecklist.push({
      label: isRu ? 'Чёткая позиция / тезис во вступлении и выводе' : 'Clear Thesis & Consistent Position',
      met: hasOpinionSignal && !stanceContradiction,
      note: stanceContradiction
        ? isRu
          ? 'Позиция во вступлении и заключении противоречит друг другу.'
          : 'Position in the introduction contradicts the conclusion.'
        : hasOpinionSignal
        ? isRu
          ? 'Позиция автора заявлена ясно и сохраняется до заключения.'
          : 'Writer position is stated clearly and maintained.'
        : isRu
        ? 'Сформулируйте более явный тезис во вступлении (например, «I firmly believe that...»).'
        : 'State your thesis/stance explicitly in both the introduction and conclusion.',
    });

    const hasBalancedParagraphs = doc.paragraphCount >= 4 && claimSupportRatio >= 0.5;
    contentChecklist.push({
      label: isRu ? 'Развитие аргументов (причина + пример)' : 'Argument Development & Examples',
      met: hasBalancedParagraphs,
      note: hasBalancedParagraphs
        ? isRu
          ? 'Основные абзацы подкреплены объяснениями и примерами.'
          : 'Body paragraphs include reasoning and concrete examples.'
        : isRu
          ? 'Недостаточно развита аргументация или мало абзацев: раскройте каждую мысль через причину, пример и следствие.'
          : 'Arguments need deeper explanation and concrete illustrative examples across 4+ paragraphs.',
    });

    // Check task-type specific dual coverage (e.g. both advantages & disadvantages, problems & solutions, both views)
    const lowerAll = doc.rawText.toLowerCase();
    let promptPartsCovered = semanticPromptRelevance >= 0.24 && !isGibberishOrBroken && promptCopyRatio < 0.35;
    if (t2Meta.type.includes('Discuss Both')) {
      const hasContrast = /\b(on the one hand|on the other hand|other people|opponents|critics|some argue|however|nevertheless|conversely|while)\b/i.test(lowerAll);
      if (!hasContrast) promptPartsCovered = false;
    } else if (t2Meta.type.includes('Problem and Solution') || t2Meta.type.includes('Causes and Solutions')) {
      const hasProblem = /\b(problem|issue|challenge|cause|reason|factor|lead to|result in)\b/i.test(lowerAll);
      const hasSolution = /\b(solution|measure|solve|address|tackle|implement|should|government|policy|policies)\b/i.test(lowerAll);
      if (!hasProblem || !hasSolution) promptPartsCovered = false;
    } else if (t2Meta.type.includes('Advantages')) {
      const hasPro = /\b(advantage|benefit|positive|merit|pro|gain|good thing|good things)\b/i.test(lowerAll);
      const hasCon = /\b(disadvantage|drawback|negative|downside|risk|challenge|bad thing|bad things|however|nevertheless|on the other hand)\b/i.test(lowerAll);
      if (!hasPro || !hasCon) promptPartsCovered = false;
    }

    contentChecklist.push({
      label: isRu ? 'Соответствие типу вопроса и всем его частям' : 'Full Coverage of Prompt Parts',
      met: promptPartsCovered,
      note: promptPartsCovered
        ? isRu
          ? `Эссе отвечает на ключевые аспекты вопроса («${t2Meta.type}»).`
          : `Essay addresses the "${t2Meta.type}" prompt requirements.`
        : isRu
        ? `Неполное раскрытие частей вопроса («${t2Meta.type}») или уход от темы.`
        : `Incomplete coverage of all parts of the "${t2Meta.type}" question or weak topic focus.`,
    });

    // Logic & Argumentation finding for unsupported short claims or contradictions
    if (stanceContradiction && doc.paragraphs[doc.paragraphs.length - 1]) {
      const lastP = doc.paragraphs[doc.paragraphs.length - 1];
      findings.push({
        id: `int-stance-${lastP.startIndex}`,
        startIndex: lastP.startIndex,
        endIndex: Math.min(lastP.endIndex, lastP.startIndex + Math.min(lastP.text.length, 60)),
        originalPhrase: lastP.text.slice(0, Math.min(lastP.text.length, 60)),
        correction: '[align conclusion stance with introduction thesis]',
        category: 'Logic and Argumentation',
        subRule: 'Stance Contradiction',
        severity: 'error',
        confidence: 'high',
        findingSource: 'model',
        explanation: isRu
          ? 'Позиция в заключении противоречит заявленному во вступлении тезису.'
          : 'The stance in your conclusion conflicts with your thesis in the introduction.',
        whyIncorrect: isRu ? 'Нарушена последовательность позиции по Task Response.' : 'Inconsistent position across the essay.',
        ieltsImpact: isRu ? 'Противоречивая позиция ограничивает Task Response на Band 5.5–6.0.' : 'Unclear or contradictory position caps Task Response at Band 5.5–6.0.',
        improvementTip: isRu ? 'Проверяйте, чтобы вывод повторял и усиливал ваш исходный тезис другими словами.' : 'Ensure the conclusion reinforces the exact thesis stated in the introduction.',
        alternatives: ['In conclusion, I maintain that...'],
        learningTopic: 'Consistent Essay Stance',
        sentenceIndex: lastP.sentences[0]?.index ?? doc.sentences.length - 1,
      });
    } else if (totalBodyParagraphs > 0 && claimSupportRatio < 0.5) {
      const weakBody = doc.paragraphs.find((p, i) => i > 0 && i < doc.paragraphs.length - 1 && p.wordCount < 55);
      if (weakBody) {
        findings.push({
          id: `int-arg-${weakBody.startIndex}`,
          startIndex: weakBody.startIndex,
          endIndex: Math.min(weakBody.endIndex, weakBody.startIndex + Math.min(weakBody.text.length, 52)),
          originalPhrase: weakBody.text.slice(0, Math.min(weakBody.text.length, 52)),
          correction: '[expand with explanation and specific example]',
          category: 'Logic and Argumentation',
          subRule: 'Underdeveloped Argument / Missing Evidence',
          severity: 'suggestion',
          confidence: 'medium',
          findingSource: 'model',
          explanation: isRu
            ? 'Основной абзац содержит тезис без достаточного развёрнутого объяснения и примера (Claim → Why → Example).'
            : 'Body paragraph states a claim without sufficient causal explanation or concrete example.',
          whyIncorrect: isRu ? 'Аргумент не доведён до уровня Band 7+.' : 'Argument remains asserted rather than fully developed.',
          ieltsImpact: isRu ? 'Недоразвитые идеи удерживают Task Response на уровне Band 6.0.' : 'Underdeveloped ideas keep Task Response around Band 6.0.',
          improvementTip: isRu ? 'Добавьте цепочку: "This occurs because... For instance, ... Consequently, ...".' : 'Follow every topic sentence with "because..." and a specific "For example...".',
          alternatives: ['Add a concrete real-world example'],
          learningTopic: 'PEEL Paragraph Development',
          sentenceIndex: weakBody.sentences[0]?.index ?? 1,
        });
      }
    }

    taskRecognition = {
      detectedTaskType: t2Meta.type,
      confidence: 'high',
      mainTopic: task.title,
      mainQuestion: task.promptText.slice(0, 150),
      requiredComponents: t2Meta.requiredComponents,
      addressedComponents: contentChecklist.filter((c) => c.met).map((c) => c.label),
      missingComponents: contentChecklist.filter((c) => !c.met).map((c) => c.label),
    };
  }

  return {
    taskRecognition,
    contentChecklist,
    paragraphAnalysis,
    semanticPromptRelevance,
    claimSupportRatio,
    stanceClarityScore,
    dataAccuracyScore,
    duplicateSentenceRatio,
    promptCopyRatio,
    isGibberishOrBroken,
    findings,
  };
}
