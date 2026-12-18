import type { ToeflWordRecord } from '../../src/types/toefl.ts';
import type { RawToeflTuple } from './batch01.ts';
import { REGION_1_TOPIC, REGION_1_WORDS, REGION_2_TOPIC, REGION_2_WORDS } from './batch01.ts';
import { REGION_3_TOPIC, REGION_3_WORDS, REGION_4_TOPIC, REGION_4_WORDS } from './batch02.ts';
import { REGION_5_TOPIC, REGION_5_WORDS, REGION_6_TOPIC, REGION_6_WORDS } from './batch03.ts';
import { REGION_7_TOPIC, REGION_7_WORDS, REGION_8_TOPIC, REGION_8_WORDS } from './batch04.ts';
import { REGION_9_TOPIC, REGION_9_WORDS, REGION_10_TOPIC, REGION_10_WORDS } from './batch05.ts';
import { REGION_11_TOPIC, REGION_11_WORDS, REGION_12_TOPIC, REGION_12_WORDS } from './batch06.ts';
import { REGION_13_TOPIC, REGION_13_WORDS, REGION_14_TOPIC, REGION_14_WORDS } from './batch07.ts';
import { REGION_15_TOPIC, REGION_15_WORDS, REGION_16_TOPIC, REGION_16_WORDS } from './batch08.ts';
import { REGION_17_TOPIC, REGION_17_WORDS, REGION_18_TOPIC, REGION_18_WORDS } from './batch09.ts';

export interface ToeflRegionMeta {
  regionIndex: number;
  topic: string;
  description: string;
  wordCount: number;
}

interface RegionSource {
  regionIndex: number;
  topic: string;
  description: string;
  tuples: RawToeflTuple[];
}

const REGION_SOURCES: RegionSource[] = [
  {
    regionIndex: 1,
    topic: REGION_1_TOPIC,
    description: 'Core academic verbs, hypothesis framing, and foundational analytical reasoning.',
    tuples: REGION_1_WORDS,
  },
  {
    regionIndex: 2,
    topic: REGION_2_TOPIC,
    description: 'Evidence evaluation, deductive logic, causation, and structured argumentation.',
    tuples: REGION_2_WORDS,
  },
  {
    regionIndex: 3,
    topic: REGION_3_TOPIC,
    description: 'Geoscience, hydrology, ecology, biodiversity, and atmospheric systems.',
    tuples: REGION_3_WORDS,
  },
  {
    regionIndex: 4,
    topic: REGION_4_TOPIC,
    description: 'Cellular biology, physiology, clinical diagnostics, and public health.',
    tuples: REGION_4_WORDS,
  },
  {
    regionIndex: 5,
    topic: REGION_5_TOPIC,
    description: 'Mechanics, electromagnetism, optics, and experimental scientific instrumentation.',
    tuples: REGION_5_WORDS,
  },
  {
    regionIndex: 6,
    topic: REGION_6_TOPIC,
    description: 'Algorithms, network infrastructure, civil engineering, and automated fabrication.',
    tuples: REGION_6_WORDS,
  },
  {
    regionIndex: 7,
    topic: REGION_7_TOPIC,
    description: 'Ancient civilizations, historiography, migration, and cultural archaeology.',
    tuples: REGION_7_WORDS,
  },
  {
    regionIndex: 8,
    topic: REGION_8_TOPIC,
    description: 'Societal institutions, urban dynamics, governance, and demographic shifts.',
    tuples: REGION_8_WORDS,
  },
  {
    regionIndex: 9,
    topic: REGION_9_TOPIC,
    description: 'Macroeconomics, trade balances, fiscal strategy, and capital allocation.',
    tuples: REGION_9_WORDS,
  },
  {
    regionIndex: 10,
    topic: REGION_10_TOPIC,
    description: 'Constitutional principles, jurisprudence, regulatory compliance, and civic ethics.',
    tuples: REGION_10_WORDS,
  },
  {
    regionIndex: 11,
    topic: REGION_11_TOPIC,
    description: 'Memory formation, attention, cognitive biases, and human behavioral drivers.',
    tuples: REGION_11_WORDS,
  },
  {
    regionIndex: 12,
    topic: REGION_12_TOPIC,
    description: 'Visual arts, architectural form, narrative craft, and aesthetic critique.',
    tuples: REGION_12_WORDS,
  },
  {
    regionIndex: 13,
    topic: REGION_13_TOPIC,
    description: 'Rates of transformation, continuity, divergence, and dynamic equilibrium.',
    tuples: REGION_13_WORDS,
  },
  {
    regionIndex: 14,
    topic: REGION_14_TOPIC,
    description: 'Quantitative comparison, proportionality, calibration, and spatial magnitude.',
    tuples: REGION_14_WORDS,
  },
  {
    regionIndex: 15,
    topic: REGION_15_TOPIC,
    description: 'Catalysts, friction, negotiation, mitigation, and structural resolution.',
    tuples: REGION_15_WORDS,
  },
  {
    regionIndex: 16,
    topic: REGION_16_TOPIC,
    description: 'Rhetoric, editorial clarity, journalism, and persuasive discourse.',
    tuples: REGION_16_WORDS,
  },
  {
    regionIndex: 17,
    topic: REGION_17_TOPIC,
    description: 'High-precision descriptive modifiers, nuance, and evaluative stance.',
    tuples: REGION_17_WORDS,
  },
  {
    regionIndex: 18,
    topic: REGION_18_TOPIC,
    description: 'Distinguished C1–C2 academic lexicon for mastery and scholarly synthesis.',
    tuples: REGION_18_WORDS,
  },
];

function formatWordId(seq: number): string {
  return `toefl-${String(seq).padStart(4, '0')}`;
}

const AWL_REGIONS = new Set([1, 2, 13, 14, 15, 17, 18]);
const EDUCATION_REGIONS = new Set([7, 11, 12, 16]);
const ENVIRONMENT_REGIONS = new Set([3]);
const TECHNOLOGY_REGIONS = new Set([5, 6]);
const HEALTH_REGIONS = new Set([4]);

const AWL_KEYWORD_RE =
  /\b(analy|assess|concept|constitut|context|data|defin|deriv|distribut|econom|establish|estimat|eviden|factor|formul|function|identif|incom|indicat|interpret|involv|issu|major|method|occur|percent|period|polic|principl|proceed|process|requir|research|respond|role|section|significan|similar|sourc|specif|structur|theor|var|evaluat|synthes|hypothes|paradigm|criteria|phenomen|coherent|empiric)\w*/i;
const EDUCATION_KEYWORD_RE =
  /\b(educat|learn|teach|school|universit|student|curricul|literac|pedagog|scholar|lectur|cognit|study|academic|thesis|exam|instruct|tutor|mentor|intellectual|comprehend|aptitude)\w*/i;
const ENVIRONMENT_KEYWORD_RE =
  /\b(ecolog|climate|carbon|pollut|sustain|habitat|species|forest|ocean|glacier|erosion|emission|recycl|renew|drought|ecosystem|conserv|biodivers|atmospher|geolog|hydrol|aquifer|wildlife|greenhouse|soil|flora|fauna)\w*/i;
const TECHNOLOGY_KEYWORD_RE =
  /\b(algorithm|digital|comput|software|hardware|network|cyber|autom|robot|encrypt|virtual|silicon|artificial|sensor|device|engin|innovat|code|interface|telecomm|machine|quantum|electron|protocol)\w*/i;
const HEALTH_KEYWORD_RE =
  /\b(health|medic|clinic|disease|symptom|therap|immun|nutrit|diet|mental|stress|hospital|vaccin|chronic|well-being|sleep|pathogen|diagnos|biolog|cellular|physiol|anatom|prevent|sanit)\w*/i;

export function resolveWordSetsForRecord(word: Pick<
  ToeflWordRecord,
  'word' | 'definition' | 'exampleSentence' | 'topic' | 'regionIndex' | 'wordSets'
>): Array<'awl' | 'education' | 'environment' | 'technology' | 'health'> {
  const sets = new Set<'awl' | 'education' | 'environment' | 'technology' | 'health'>();
  const hay = `${word.word} ${word.definition} ${word.exampleSentence} ${word.topic}`;

  if (AWL_REGIONS.has(word.regionIndex) || AWL_KEYWORD_RE.test(hay)) {
    sets.add('awl');
  }
  if (EDUCATION_REGIONS.has(word.regionIndex) || EDUCATION_KEYWORD_RE.test(hay)) {
    sets.add('education');
  }
  if (ENVIRONMENT_REGIONS.has(word.regionIndex) || ENVIRONMENT_KEYWORD_RE.test(hay)) {
    sets.add('environment');
  }
  if (TECHNOLOGY_REGIONS.has(word.regionIndex) || TECHNOLOGY_KEYWORD_RE.test(hay)) {
    sets.add('technology');
  }
  if (HEALTH_REGIONS.has(word.regionIndex) || HEALTH_KEYWORD_RE.test(hay)) {
    sets.add('health');
  }
  if (sets.size === 0) {
    sets.add('awl');
  }
  return Array.from(sets);
}

export function buildWordSetsCatalog(words: ToeflWordRecord[]) {
  const counts = {
    awl: 0,
    education: 0,
    environment: 0,
    technology: 0,
    health: 0,
    mistakes: 0,
  };
  for (const w of words) {
    const sets = w.wordSets?.length ? w.wordSets : resolveWordSetsForRecord(w);
    for (const s of sets) {
      if (s in counts) {
        counts[s] += 1;
      }
    }
  }
  return [
    {
      id: 'mistakes' as const,
      title: 'My LR Mistakes',
      titleRu: 'Мои ошибки (LR)',
      description: 'Personal vocabulary and collocations extracted from your own Writing and Speaking mistakes.',
      wordCount: counts.mistakes,
    },
    {
      id: 'awl' as const,
      title: 'AWL (Academic Word List)',
      titleRu: 'AWL — Академический список',
      description: 'Core high-frequency academic verbs, hedging modifiers, logic, and essay synthesis vocabulary.',
      wordCount: counts.awl,
    },
    {
      id: 'education' as const,
      title: 'Education & Society',
      titleRu: 'Education — Образование и мышление',
      description: 'Learning, cognition, research, rhetoric, universities, and pedagogy for Task 2 & Reading.',
      wordCount: counts.education,
    },
    {
      id: 'environment' as const,
      title: 'Environment & Climate',
      titleRu: 'Environment — Экология и климат',
      description: 'Ecology, climate policy, biodiversity, emissions, conservation, and earth sciences.',
      wordCount: counts.environment,
    },
    {
      id: 'technology' as const,
      title: 'Technology & Innovation',
      titleRu: 'Technology — Технологии и наука',
      description: 'Computing, automation, engineering systems, research tools, and digital transformation.',
      wordCount: counts.technology,
    },
    {
      id: 'health' as const,
      title: 'Health & Medicine',
      titleRu: 'Health — Здоровье и медицина',
      description: 'Public health, nutrition, clinical research, mental well-being, and biology.',
      wordCount: counts.health,
    },
  ];
}

export function enrichVocabWithWordSets(words: ToeflWordRecord[]): ToeflWordRecord[] {
  return words.map((w) => ({
    ...w,
    wordSets: w.wordSets && w.wordSets.length > 0 ? w.wordSets : resolveWordSetsForRecord(w),
  }));
}

function buildVerifiedCatalog(): {
  words: ToeflWordRecord[];
  regions: ToeflRegionMeta[];
} {
  const words: ToeflWordRecord[] = [];
  const regions: ToeflRegionMeta[] = [];
  const seenHeadwords = new Set<string>();
  let sequence = 0;

  for (const region of REGION_SOURCES) {
    regions.push({
      regionIndex: region.regionIndex,
      topic: region.topic,
      description: region.description,
      wordCount: region.tuples.length,
    });

    for (const tuple of region.tuples) {
      const [
        rawWord,
        ipa,
        partOfSpeech,
        tajikTranslation,
        russianTranslation,
        definition,
        exampleSentence,
        synonyms,
        antonyms,
        collocations,
        wordForms,
        relatedWords,
        difficulty,
      ] = tuple;

      const word = rawWord.trim();
      const lower = word.toLowerCase();
      if (seenHeadwords.has(lower)) {
        throw new Error(`Duplicate Academic Vocabulary headword detected during catalog build: "${word}"`);
      }
      seenHeadwords.add(lower);

      sequence += 1;
      const pronunciation = ipa.replaceAll('/', '').trim();
      const baseRecord: ToeflWordRecord = {
        id: formatWordId(sequence),
        word,
        pronunciation,
        ipa,
        partOfSpeech,
        tajikTranslation: tajikTranslation.trim(),
        russianTranslation: russianTranslation.trim(),
        definition: definition.trim(),
        exampleSentence: exampleSentence.trim(),
        synonyms: synonyms.map((s) => s.trim()).filter(Boolean),
        antonyms: antonyms.map((s) => s.trim()).filter(Boolean),
        collocations: collocations.map((s) => s.trim()).filter(Boolean),
        wordForms: wordForms.map((s) => s.trim()).filter(Boolean),
        difficulty,
        relatedWords: relatedWords.map((s) => s.trim()).filter(Boolean),
        topic: region.topic,
        regionIndex: region.regionIndex,
      };
      baseRecord.wordSets = resolveWordSetsForRecord(baseRecord);
      words.push(baseRecord);
    }
  }

  return { words, regions };
}

const catalog = buildVerifiedCatalog();

export const TOEFL_WORDS: ToeflWordRecord[] = catalog.words;
export const TOEFL_REGIONS: ToeflRegionMeta[] = catalog.regions;
export const ACADEMIC_WORD_SETS = buildWordSetsCatalog(catalog.words);
