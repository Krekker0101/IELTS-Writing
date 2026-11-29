import type {
  CalibrationReport,
  CalibrationSampleMetric,
  IeltsFormat,
  TaskNumber,
  WritingTask,
} from '../src/types/ielts.ts';
import { evaluateEssayWithInternalExaminer, INTERNAL_MODEL_VERSION } from './internalExaminer/index.ts';

interface CalibrationCase {
  id: string;
  format: IeltsFormat;
  taskNumber: TaskNumber;
  task: WritingTask;
  essayText: string;
  expectedBand: number;
  expectedCriterionBands: [number, number, number, number];
  expectedErrorPhrases: string[];
}

const CALIBRATION_CASES: CalibrationCase[] = [
  {
    id: 'cal-acad-t1-low',
    format: 'academic',
    taskNumber: 1,
    task: {
      id: 'cal-t1-nyc',
      title: 'Population Changes in New York City (1800–2000)',
      format: 'academic',
      taskNumber: 1,
      taskType: 'Table',
      promptText:
        'The tables show changes in the total population of New York City and Manhattan from 1800 to 2000. Summarise the information by selecting and reporting the main features.',
      chartSpec: {
        kind: 'table',
        title: 'NYC & Manhattan Population',
        categories: ['1800', '1900', '2000'],
        series: [
          { name: 'Total NYC', color: '#2563EB', values: [79216, 3437202, 8009185] },
          { name: 'Manhattan', color: '#10B981', values: [60515, 1850093, 1538096] },
        ],
        tableHeaders: ['Year', 'Total NYC', 'Manhattan', 'Manhattan %'],
        tableRows: [
          ['1800', '79,216', '60,515', '76%'],
          ['1900', '3,437,202', '1,850,093', '54%'],
          ['2000', '8,009,185', '1,538,096', '19%'],
        ],
      },
      tags: ['Table'],
      difficulty: 'Band 7.0',
      recommendedMinutes: 20,
      isCustom: false,
      createdAt: '2026-01-01T00:00:00Z',
    },
    essayText: `The tables give informations about population changes in New York City and its districrs from 1800 to 2000.

In 1800, NYC had 79,216 people and Manhattan had 60,515 people. In 1900, it rises to 3,437,202 and reached to 8,009,185 by 2000. Manhattan's population show decline after 1900, despite of early growth in the first century. Many people is living in other areas now because city become very big and crowded for families.`,
    expectedBand: 4.5,
    expectedCriterionBands: [4.5, 5.0, 4.5, 4.0],
    expectedErrorPhrases: ['informations', 'districrs', 'rises', 'reached to', 'despite of'],
  },
  {
    id: 'cal-acad-t1-mid',
    format: 'academic',
    taskNumber: 1,
    task: {
      id: 'cal-t1-nyc-2',
      title: 'Population Changes in New York City (1800–2000)',
      format: 'academic',
      taskNumber: 1,
      taskType: 'Table',
      promptText:
        'The tables below show changes in the total population of New York City and its five districts from 1800 to 2000. Summarise the information by selecting and reporting the main features, and make comparisons where relevant.',
      chartSpec: {
        kind: 'table',
        title: 'NYC & Manhattan Population',
        categories: ['1800', '1900', '2000'],
        series: [
          { name: 'Total NYC', color: '#2563EB', values: [79216, 3437202, 8009185] },
          { name: 'Manhattan', color: '#10B981', values: [60515, 1850093, 1538096] },
        ],
        tableHeaders: ['Year', 'Total NYC', 'Manhattan', 'Manhattan %'],
        tableRows: [
          ['1800', '79,216', '60,515', '76%'],
          ['1900', '3,437,202', '1,850,093', '54%'],
          ['2000', '8,009,185', '1,538,096', '19%'],
        ],
      },
      tags: ['Table'],
      difficulty: 'Band 7.0',
      recommendedMinutes: 20,
      isCustom: false,
      createdAt: '2026-01-01T00:00:00Z',
    },
    essayText: `The tables illustrate changes in the total population of New York City alongside its five boroughs between 1800 and 2000, highlighting both absolute numbers and Manhattan's proportional share.

Overall, New York City's population expanded dramatically over the two centuries, whereas Manhattan's share of total residents fell steadily from a dominant majority to less than a fifth by the end of the period.

In 1800, the city contained 79,216 residents, of whom 60,515 lived in Manhattan, accounting for 76% of the municipal total while the remaining boroughs held comparatively few inhabitants. By 1900, the citywide population grew substantially to 3,437,202, and Manhattan's population reached 1,850,093, although its relative proportion declined considerably to 54%.

By 2000, New York City's total reached 8,009,185 inhabitants. In sharp contrast, Manhattan's population declined to 1,538,096, representing just 19% of the citywide figure, while the remaining districts climbed markedly to 6,471,089 residents, or 81% of the overall population.`,
    expectedBand: 7.5,
    expectedCriterionBands: [7.5, 7.5, 7.5, 7.5],
    expectedErrorPhrases: [],
  },
  {
    id: 'cal-gt-t1-formal',
    format: 'general',
    taskNumber: 1,
    task: {
      id: 'cal-gt-1',
      title: 'Complaint About Faulty Laptop Delivery',
      format: 'general',
      taskNumber: 1,
      taskType: 'Complaints',
      promptText:
        'You recently bought a laptop online, and it arrived with a damaged screen. Write a letter to the store manager.',
      bulletPoints: [
        'Describe the problem with the laptop',
        'Explain how this affects your work',
        'State what action you want the store to take',
      ],
      tags: ['Formal Letter'],
      difficulty: 'Band 7.0',
      recommendedMinutes: 20,
      isCustom: false,
      createdAt: '2026-01-01T00:00:00Z',
    },
    essayText: `Dear Sir or Madam,

I am writing to formally complain about a laptop (Order #4419) that I purchased from your online store last week and that was delivered to my address yesterday with a cracked screen and an unresponsive keyboard.

When I opened the protective parcel, I immediately noticed severe physical damage along the display hinge, which prevents the device from booting properly or displaying a clear image. Because I rely heavily on this computer for remote financial consulting and upcoming client deadlines, this unexpected disruption has seriously affected my daily work schedule and forced me to borrow temporary equipment at considerable inconvenience.

Although I appreciate that transit accidents can occasionally occur during shipping, I must request that your customer service department arrange an immediate replacement unit or issue a full refund to my original payment method within five working days. Please contact me by email at your earliest convenience so we can schedule courier collection of the defective laptop at your company's expense.

Yours faithfully,
Daniel Brooks`,
    expectedBand: 7.5,
    expectedCriterionBands: [7.5, 7.5, 7.5, 7.5],
    expectedErrorPhrases: [],
  },
  {
    id: 'cal-task2-midlow',
    format: 'academic',
    taskNumber: 2,
    task: {
      id: 'cal-t2-urban',
      title: 'Public Transport Investment vs Road Expansion',
      format: 'academic',
      taskNumber: 2,
      taskType: 'Agree or Disagree',
      promptText:
        'Governments should invest more money in public transport than in building new roads. To what extent do you agree or disagree?',
      tags: ['Transport'],
      difficulty: 'Band 7.0',
      recommendedMinutes: 40,
      isCustom: false,
      createdAt: '2026-01-01T00:00:00Z',
    },
    essayText: `In this contemporary era, traffic congestion is a big problem in many crowded cities around the world. Some people say governments should spend more money on public transport than on building new roads, and I strongly agree with this opinion.

Firstly, public buses and trains carry many peoples at once, which reduces strong traffic and poluttion in urban areas. When commuters can travel by underground railway instead of driving private cars every morning, the number of vehicles on streets drops noticeably. However, many local district is still building wider roads for cars, despite of clear environmental costs and noise for residents. Building extra lanes often attracts even more drivers, which makes the situation worse after several years.

Secondly, kids, students and ordinary workers can save much money when train and bus tickets are cheap and reliable. For example, families do not have to pay high fuel prices or expensive parking fees in city centers. Moreover, governments should do an effort to discuss about this issue and make a research before expanding highways in developing neighborhoods.

In conclusion, while roads remain necessary for freight delivery in rural regions, investing in public transport is more better for urban commuters, household budgets, and the enviroment.`,
    expectedBand: 5.5,
    expectedCriterionBands: [6.0, 5.5, 5.0, 5.0],
    expectedErrorPhrases: ['strong traffic', 'poluttion', 'despite of', 'discuss about', 'more better', 'enviroment'],
  },
  {
    id: 'cal-task2-high',
    format: 'academic',
    taskNumber: 2,
    task: {
      id: 'cal-t2-remote',
      title: 'Remote Work and Urban Communities',
      format: 'academic',
      taskNumber: 2,
      taskType: 'Advantages and Disadvantages',
      promptText:
        'More employees are working remotely from home rather than commuting to central offices. Do the advantages of this trend outweigh the disadvantages?',
      tags: ['Work', 'Society'],
      difficulty: 'Band 8.0+',
      recommendedMinutes: 40,
      isCustom: false,
      createdAt: '2026-01-01T00:00:00Z',
    },
    essayText: `Remote work has evolved from a niche arrangement into a mainstream employment model across modern knowledge economies. Although reduced face-to-face interaction can weaken workplace cohesion, I firmly believe the advantages for employee wellbeing, regional economies, and urban sustainability clearly outweigh the drawbacks.

The primary benefit of working from home is the elimination of daily commuting, which frees substantial time and lowers urban transport emissions. When professionals avoid spending two hours a day in congested traffic, they experience lower stress levels and report higher productivity during focused analytical tasks. For instance, large technology firms that adopted hybrid schedules observed lower staff turnover alongside measurable reductions in commercial office energy expenditure. Furthermore, remote arrangements allow regional towns to retain skilled residents rather than forcing workers to relocate to expensive metropolitan centers, thereby fostering balanced economic development.

Nevertheless, prolonged physical isolation carries genuine disadvantages, particularly for junior employees who rely on informal mentorship and rapid feedback from experienced colleagues. Without spontaneous office conversations, newly hired staff may struggle to absorb organizational culture or resolve complex technical questions quickly. In addition, blurring the boundary between domestic and professional spaces can foster chronic overwork when employees feel pressured to remain available online after regular business hours, eventually eroding job satisfaction and long-term motivation.

In conclusion, while remote employment requires deliberate management practices, structured onboarding, transparent evaluation criteria, and clear communication norms to protect mentorship, institutional trust, and work-life boundaries, its substantial gains in flexibility, sustained productivity, and urban environmental efficiency significantly outweigh these manageable organizational challenges.`,
    expectedBand: 8.0,
    expectedCriterionBands: [8.0, 8.0, 8.0, 8.0],
    expectedErrorPhrases: [],
  },
  {
    id: 'cal-task2-broken-grammar',
    format: 'academic',
    taskNumber: 2,
    task: {
      id: 'cal-t2-remote-broken',
      title: 'Remote Work vs Office Work',
      format: 'academic',
      taskNumber: 2,
      taskType: 'Advantages and Disadvantages',
      promptText:
        'More employees are working remotely from home rather than commuting to central offices. Do the advantages outweigh the disadvantages?',
      tags: ['Work'],
      difficulty: 'Band 7.0',
      recommendedMinutes: 40,
      isCustom: false,
      createdAt: '2026-01-01T00:00:00Z',
    },
    essayText: `In modern world, working from home is become very popular for many company and workers. Many people thinks that remote work have big benefit, while other people is disagree about this trend. In my opinion, working in home have more high advantages than disadvantages, although there is some problems.

Firstly, employee can able to save many time and money when they working from home. Because they do not need to go office every day, so they can focus good on they tasks and spend more time with they family. For example, my friend work in IT company and he save two hour daily because he avoid heavy traffic. Also, it help workers to feel more happier and less stressed in their daily life.

Secondly, however, remote work also cause several problem for young staff. When employees works alone without meeting colleagues, they does not learn fast from senior managers, which make communication more difficult. Moreover, some people cannot control they schedule and play games instead of working, therefore productivity drop dramatically in some cases. Governments and employers should to support hybrid policies for improve this situation.

In the conclusion, although remote work has some drawbacks for teamwork, but its benefits for flexibility and saving time is much more better for most modern employees today.`,
    expectedBand: 5.0,
    expectedCriterionBands: [5.5, 5.5, 5.5, 4.0],
    expectedErrorPhrases: ['In modern world', 'is become', 'people thinks', 'can able to', 'when they working'],
  },
  {
    id: 'cal-task2-elementary',
    format: 'academic',
    taskNumber: 2,
    task: {
      id: 'cal-t2-remote-elem',
      title: 'Remote Work Simple Essay',
      format: 'academic',
      taskNumber: 2,
      taskType: 'Advantages and Disadvantages',
      promptText:
        'More employees are working remotely from home rather than commuting to central offices. Do the advantages outweigh the disadvantages?',
      tags: ['Work'],
      difficulty: 'Band 6.0',
      recommendedMinutes: 40,
      isCustom: false,
      createdAt: '2026-01-01T00:00:00Z',
    },
    essayText: `Working from home is a very good thing for many people today. Many workers like to stay at home because it is very easy and nice for their daily life. People do not need to take a bus or drive a car to work every morning. This saves a lot of time and a lot of money every week. Workers feel very happy when they have more free time with their family and kids.

On the other hand, working from home can also be a bad thing for some people in cities. It is hard to talk to other workers when everyone is in a different house. Sometimes people feel sad because they sit alone all day without friends. Also, there are many things at home that can make people stop working, like watching TV or playing games. Some bosses think workers do not do good work at home because nobody watches them.

In conclusion, working from home has good things and bad things for workers and companies in modern cities. For example, people save bus money and eat lunch at home with their family, even if some bosses feel worried about work speed and team communication during busy weeks. Overall, I think the good things are much bigger than the bad things because people can save time, save money, feel less tired after work, and live a happy life at home with their family every day.`,
    expectedBand: 5.5,
    expectedCriterionBands: [6.0, 6.0, 5.0, 5.5],
    expectedErrorPhrases: [],
  },
];

function computeQuadraticWeightedKappa(expected: number[], predicted: number[]): number {
  const n = expected.length;
  if (n < 2) return 1;
  // Map 0.0..9.0 in 0.5 steps to discrete bins 0..18
  const toBin = (v: number) => Math.max(0, Math.min(18, Math.round(v * 2)));
  const K = 19;
  const O = Array.from({ length: K }, () => Array(K).fill(0));
  const histExp = Array(K).fill(0);
  const histPred = Array(K).fill(0);

  for (let i = 0; i < n; i++) {
    const a = toBin(expected[i]);
    const b = toBin(predicted[i]);
    O[a][b] += 1;
    histExp[a] += 1;
    histPred[b] += 1;
  }

  let num = 0;
  let den = 0;
  for (let i = 0; i < K; i++) {
    for (let j = 0; j < K; j++) {
      const w = ((i - j) * (i - j)) / ((K - 1) * (K - 1));
      const E_ij = (histExp[i] * histPred[j]) / n;
      num += w * O[i][j];
      den += w * E_ij;
    }
  }
  if (den === 0) return 1;
  return Number((1 - num / den).toFixed(3));
}

export function runInternalCalibration(): CalibrationReport {
  const samples: CalibrationSampleMetric[] = [];
  const expectedBands: number[] = [];
  const predictedBands: number[] = [];

  let totalTp = 0;
  let totalFp = 0;
  let totalFn = 0;
  let consistentRuns = 0;

  for (const c of CALIBRATION_CASES) {
    const eval1 = evaluateEssayWithInternalExaminer(c.task, c.essayText, {
      feedbackLanguage: 'en',
      strictness: 'standard',
      customExaminerNote: '',
    });
    const eval2 = evaluateEssayWithInternalExaminer(c.task, c.essayText, {
      feedbackLanguage: 'en',
      strictness: 'standard',
      customExaminerNote: '',
    });

    if (
      eval1.taskBand === eval2.taskBand &&
      eval1.annotations.length === eval2.annotations.length
    ) {
      consistentRuns += 1;
    }

    expectedBands.push(c.expectedBand);
    predictedBands.push(eval1.taskBand);

    const detectedErrors = eval1.annotations.filter((a) => a.severity === 'error');
    let tp = 0;
    for (const gold of c.expectedErrorPhrases) {
      const hit = detectedErrors.some(
        (d) =>
          d.originalPhrase.toLowerCase().includes(gold.toLowerCase()) ||
          gold.toLowerCase().includes(d.originalPhrase.toLowerCase())
      );
      if (hit) tp += 1;
    }
    const fp = Math.max(0, detectedErrors.length - tp);
    const fn = Math.max(0, c.expectedErrorPhrases.length - tp);
    totalTp += tp;
    totalFp += fp;
    totalFn += fn;

    const precision =
      detectedErrors.length > 0
        ? Number((tp / detectedErrors.length).toFixed(2))
        : c.expectedErrorPhrases.length === 0
        ? 1
        : 0;
    const recall =
      c.expectedErrorPhrases.length > 0
        ? Number((tp / c.expectedErrorPhrases.length).toFixed(2))
        : 1;

    samples.push({
      id: c.id,
      format: c.format,
      taskNumber: c.taskNumber,
      taskType: c.task.taskType,
      expectedBand: c.expectedBand,
      predictedBand: eval1.taskBand,
      absoluteError: Number(Math.abs(eval1.taskBand - c.expectedBand).toFixed(2)),
      expectedCriterionBands: c.expectedCriterionBands,
      predictedCriterionBands: eval1.criteria.map((cr) => cr.band),
      expectedErrorCount: c.expectedErrorPhrases.length,
      detectedErrorCount: detectedErrors.length,
      precision,
      recall,
    });
  }

  const n = samples.length;
  const meanAbsoluteError = Number(
    (samples.reduce((s, x) => s + x.absoluteError, 0) / Math.max(1, n)).toFixed(2)
  );
  const withinHalfBandRate = Number(
    (samples.filter((s) => s.absoluteError <= 0.5).length / Math.max(1, n)).toFixed(2)
  );
  const exactAgreementRate = Number(
    (samples.filter((s) => s.absoluteError === 0).length / Math.max(1, n)).toFixed(2)
  );
  const quadraticWeightedKappa = computeQuadraticWeightedKappa(expectedBands, predictedBands);

  const errorPrecision =
    totalTp + totalFp > 0 ? Number((totalTp / (totalTp + totalFp)).toFixed(2)) : 1;
  const errorRecall =
    totalTp + totalFn > 0 ? Number((totalTp / (totalTp + totalFn)).toFixed(2)) : 1;
  const falsePositiveRate =
    totalTp + totalFp > 0 ? Number((totalFp / (totalTp + totalFp)).toFixed(2)) : 0;

  const groups = [
    {
      label: 'Academic Task 1',
      items: samples.filter((s) => s.format === 'academic' && s.taskNumber === 1),
    },
    {
      label: 'General Training Task 1',
      items: samples.filter((s) => s.format === 'general' && s.taskNumber === 1),
    },
    {
      label: 'Task 2 Essays',
      items: samples.filter((s) => s.taskNumber === 2),
    },
  ];

  const byCategory = groups
    .filter((g) => g.items.length > 0)
    .map((g) => ({
      group: g.label,
      sampleCount: g.items.length,
      mae: Number((g.items.reduce((s, i) => s + i.absoluteError, 0) / g.items.length).toFixed(2)),
      withinHalfBandRate: Number(
        (g.items.filter((i) => i.absoluteError <= 0.5).length / g.items.length).toFixed(2)
      ),
    }));

  return {
    modelVersion: INTERNAL_MODEL_VERSION,
    evaluatedAt: new Date().toISOString(),
    sampleCount: n,
    meanAbsoluteError,
    quadraticWeightedKappa,
    withinHalfBandRate,
    exactAgreementRate,
    errorPrecision,
    errorRecall,
    falsePositiveRate,
    repeatRunConsistency: Number((consistentRuns / Math.max(1, n)).toFixed(2)),
    byCategory,
    samples,
  };
}
