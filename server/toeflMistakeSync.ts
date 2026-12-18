import { and, desc, eq } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import { mistakes } from '../src/db/schema.ts';
import type { AcademicWordSetId, ToeflWordRecord } from '../src/types/toefl.ts';

const LEXICAL_CATEGORY_RE = /(?:lexical|vocab|collocat|spell|\blr\b|word\s*choice)/i;

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'but',
  'for',
  'nor',
  'with',
  'from',
  'into',
  'onto',
  'that',
  'this',
  'these',
  'those',
  'their',
  'there',
  'they',
  'them',
  'have',
  'has',
  'had',
  'been',
  'being',
  'will',
  'would',
  'could',
  'should',
  'very',
  'more',
  'most',
  'some',
  'many',
  'much',
  'such',
  'than',
  'then',
  'when',
  'where',
  'which',
  'while',
  'about',
  'also',
  'your',
  'ours',
]);

export function isLexicalMistakeCategory(category?: string | null): boolean {
  return LEXICAL_CATEGORY_RE.test(String(category || '').trim());
}

function extractTargetLexeme(corrected: string, original: string): string | null {
  const cleanCorrected = String(corrected || '')
    .replace(/["'“”«»()[\]{}.,!?;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanCorrected) return null;

  const origWords = new Set(
    String(original || '')
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
  );
  const tokens = cleanCorrected.split(' ').filter((t) => /^[a-zA-Z][a-zA-Z-]{2,}$/.test(t));
  if (tokens.length === 0) return null;

  // Prefer the first substantive word introduced in correction that isn't a stop-word
  const preferred = tokens.find(
    (t) => !STOP_WORDS.has(t.toLowerCase()) && !origWords.has(t.toLowerCase())
  );
  if (preferred) return preferred.toLowerCase();

  const nonStop = tokens.find((t) => !STOP_WORDS.has(t.toLowerCase()));
  if (nonStop) return nonStop.toLowerCase();

  return tokens[0].toLowerCase();
}

export function buildPersonalMistakeWords(params: {
  mistakeRows: Array<{
    id: number;
    category: string;
    subRule: string;
    original: string;
    corrected: string;
    explanation: string;
    sentenceSnippet: string | null;
    mastered: boolean;
  }>;
  baseVocab: ToeflWordRecord[];
}): {
  mistakeWords: ToeflWordRecord[];
  matchedCatalogWordIds: Map<string, { hint: string; original: string; ruleKeyHint?: string }>;
  mergedVocab: ToeflWordRecord[];
} {
  const { mistakeRows, baseVocab } = params;
  const matchedCatalogWordIds = new Map<
    string,
    { hint: string; original: string; ruleKeyHint?: string }
  >();
  const personalWords: ToeflWordRecord[] = [];
  const seenLexemes = new Set<string>();

  const catalogByForm = new Map<string, ToeflWordRecord>();
  for (const w of baseVocab) {
    catalogByForm.set(w.word.toLowerCase(), w);
    for (const form of w.wordForms ?? []) {
      const cleanForm = form.toLowerCase().trim();
      if (cleanForm && !catalogByForm.has(cleanForm)) {
        catalogByForm.set(cleanForm, w);
      }
    }
  }

  for (const row of mistakeRows) {
    if (row.mastered || !isLexicalMistakeCategory(row.category)) continue;
    const lexeme = extractTargetLexeme(row.corrected, row.original);
    if (!lexeme || seenLexemes.has(lexeme)) continue;
    seenLexemes.add(lexeme);

    const hint = `${row.original} → ${row.corrected}`;
    const catalogMatch = catalogByForm.get(lexeme);
    if (catalogMatch) {
      if (!matchedCatalogWordIds.has(catalogMatch.id)) {
        matchedCatalogWordIds.set(catalogMatch.id, {
          hint,
          original: row.original,
          ruleKeyHint: `${row.category}::${row.subRule}`,
        });
      }
      continue;
    }

    const explanationClean =
      row.explanation?.trim() ||
      `Use "${row.corrected}" instead of "${row.original}" (${row.subRule}).`;
    const exampleClean =
      row.sentenceSnippet?.trim() ||
      `Make sure to use "${row.corrected}" instead of "${row.original}" in formal IELTS responses.`;

    personalWords.push({
      id: `mistake-lr-${row.id}`,
      word: lexeme,
      pronunciation: lexeme,
      ipa: `/${lexeme}/`,
      partOfSpeech: 'noun',
      tajikTranslation: row.corrected.trim().slice(0, 120),
      russianTranslation: `${row.corrected.trim()} — ${explanationClean}`.slice(0, 180),
      definition: explanationClean.slice(0, 260),
      exampleSentence: exampleClean.slice(0, 260),
      synonyms: [],
      antonyms: [],
      collocations: row.corrected.trim() !== lexeme ? [row.corrected.trim()] : [],
      wordForms: [lexeme],
      difficulty: 3,
      relatedWords: [],
      topic: 'Personal Mistakes (LR)',
      regionIndex: 1,
      wordSets: ['mistakes'] as AcademicWordSetId[],
      fromUserMistake: true,
      mistakeHint: hint,
      originalMistakePhrase: row.original,
      mistakeSubRule: row.subRule,
      mistakeRecordId: row.id,
    });
  }

  const mergedVocab: ToeflWordRecord[] = [
    ...personalWords.slice(0, 60),
    ...baseVocab.map((w) => {
      const match = matchedCatalogWordIds.get(w.id);
      if (!match) return w;
      const existingSets = Array.isArray(w.wordSets) ? w.wordSets : [];
      const nextSets: AcademicWordSetId[] = existingSets.includes('mistakes')
        ? existingSets
        : [...existingSets, 'mistakes'];
      return {
        ...w,
        wordSets: nextSets,
        fromUserMistake: true,
        mistakeHint: match.hint,
        originalMistakePhrase: match.original,
      };
    }),
  ];

  const mistakeWords = mergedVocab.filter(
    (w) => w.fromUserMistake || w.wordSets?.includes('mistakes')
  );

  return {
    mistakeWords,
    matchedCatalogWordIds,
    mergedVocab,
  };
}

export async function loadUserMistakeVocabulary(
  userId: number,
  baseVocab: ToeflWordRecord[]
): Promise<{
  mistakeWords: ToeflWordRecord[];
  mergedVocab: ToeflWordRecord[];
}> {
  try {
    const rows = await db
      .select({
        id: mistakes.id,
        category: mistakes.category,
        subRule: mistakes.subRule,
        original: mistakes.original,
        corrected: mistakes.corrected,
        explanation: mistakes.explanation,
        sentenceSnippet: mistakes.sentenceSnippet,
        mastered: mistakes.mastered,
      })
      .from(mistakes)
      .where(and(eq(mistakes.userId, userId), eq(mistakes.mastered, false)))
      .orderBy(desc(mistakes.createdAt))
      .limit(120);

    const built = buildPersonalMistakeWords({
      mistakeRows: rows,
      baseVocab,
    });
    return {
      mistakeWords: built.mistakeWords,
      mergedVocab: built.mergedVocab,
    };
  } catch (err) {
    console.warn(
      '[toeflMistakeSync] Failed to query user LR mistakes:',
      err instanceof Error ? err.message : String(err)
    );
    return {
      mistakeWords: [],
      mergedVocab: baseVocab,
    };
  }
}
