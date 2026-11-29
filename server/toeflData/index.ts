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
        throw new Error(`Duplicate TOEFL headword detected during catalog build: "${word}"`);
      }
      seenHeadwords.add(lower);

      sequence += 1;
      const pronunciation = ipa.replaceAll('/', '').trim();
      words.push({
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
      });
    }
  }

  return { words, regions };
}

const catalog = buildVerifiedCatalog();

export const TOEFL_WORDS: ToeflWordRecord[] = catalog.words;
export const TOEFL_REGIONS: ToeflRegionMeta[] = catalog.regions;
