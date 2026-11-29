import type { ErrorExampleRecord, Submission } from '../types/ielts';

function isSentenceBoundaryDot(text: string, dotIdx: number): boolean {
  const prev = dotIdx > 0 ? text[dotIdx - 1] : '';
  const next = dotIdx + 1 < text.length ? text[dotIdx + 1] : '';
  // Skip decimal numbers like 45.2 or Band 7.5
  if (/\d/.test(prev) && /\d/.test(next)) return false;

  // Skip common abbreviations like e.g., i.e., etc., vs., Dr., Mr., Mrs., Ms.
  const windowBefore = text.slice(Math.max(0, dotIdx - 5), dotIdx + 1).toLowerCase();
  if (/(?:^|[\s(])(?:e\.g\.|i\.e\.|etc\.|vs\.|dr\.|mr\.|mrs\.|ms\.)$/.test(windowBefore)) {
    return false;
  }

  return next === '' || /[\s"'”’)\]]/.test(next);
}

export function extractSentenceSnippetFromText(
  essayText: string,
  originalPhrase: string,
  startIndex?: number,
  endIndex?: number
): string | null {
  const phrase = (originalPhrase || '').trim();
  if (!essayText || !phrase) return null;

  let idx = -1;
  let matchLen = phrase.length;

  if (
    typeof startIndex === 'number' &&
    typeof endIndex === 'number' &&
    startIndex >= 0 &&
    endIndex > startIndex &&
    endIndex <= essayText.length
  ) {
    const sliced = essayText.slice(startIndex, endIndex);
    if (sliced.trim().toLowerCase() === phrase.toLowerCase()) {
      idx = startIndex;
      matchLen = endIndex - startIndex;
    }
  }

  if (idx === -1) {
    idx = essayText.indexOf(phrase);
  }
  if (idx === -1) {
    idx = essayText.toLowerCase().indexOf(phrase.toLowerCase());
  }
  if (idx === -1) return null;

  // Walk backward to sentence boundary
  let sentStart = 0;
  for (let i = idx - 1; i >= 0; i--) {
    const ch = essayText[i];
    if (ch === '\n' || ch === '\r') {
      sentStart = i + 1;
      break;
    }
    if (ch === '!' || ch === '?' || (ch === '.' && isSentenceBoundaryDot(essayText, i))) {
      sentStart = i + 1;
      break;
    }
  }

  while (sentStart < idx && /\s/.test(essayText[sentStart])) {
    sentStart += 1;
  }

  // Walk forward to sentence boundary
  let sentEnd = essayText.length;
  for (let i = idx + matchLen; i < essayText.length; i++) {
    const ch = essayText[i];
    if (ch === '\n' || ch === '\r') {
      sentEnd = i;
      break;
    }
    if (ch === '!' || ch === '?' || (ch === '.' && isSentenceBoundaryDot(essayText, i))) {
      sentEnd = i + 1;
      break;
    }
  }

  const rawSlice = essayText.slice(sentStart, sentEnd);
  const normalized = rawSlice.replace(/\s+/g, ' ').trim();
  if (!normalized) return null;
  if (normalized.length <= 220) return normalized;

  // Focused window around the phrase if the sentence is unusually long
  const normPhraseIdx = normalized.toLowerCase().indexOf(phrase.toLowerCase());
  if (normPhraseIdx === -1) {
    return `${normalized.slice(0, 217).trimEnd()}…`;
  }

  let winStart = Math.max(0, normPhraseIdx - 85);
  let winEnd = Math.min(normalized.length, normPhraseIdx + phrase.length + 85);

  if (winStart > 0) {
    const nextSpace = normalized.indexOf(' ', winStart);
    if (nextSpace !== -1 && nextSpace < normPhraseIdx) {
      winStart = nextSpace + 1;
    }
  }
  if (winEnd < normalized.length) {
    const prevSpace = normalized.lastIndexOf(' ', winEnd);
    if (prevSpace !== -1 && prevSpace > normPhraseIdx + phrase.length) {
      winEnd = prevSpace;
    }
  }

  const prefix = winStart > 0 ? '… ' : '';
  const suffix = winEnd < normalized.length ? ' …' : '';
  return `${prefix}${normalized.slice(winStart, winEnd).trim()}${suffix}`;
}

export function resolveErrorExampleSentenceSnippet(
  example: ErrorExampleRecord,
  submissions: Submission[]
): string | null {
  if (example.sentenceSnippet && example.sentenceSnippet.trim().length > 0) {
    return example.sentenceSnippet.trim();
  }

  const phrase = (example.originalPhrase || '').trim();
  if (!phrase || submissions.length === 0) return null;

  const matchingSub = submissions.find((s) => s.id === example.submissionId);
  const candidateSubs = matchingSub
    ? [matchingSub, ...submissions.filter((s) => s.id !== matchingSub.id)]
    : submissions;

  for (const sub of candidateSubs) {
    const rawParts = [sub.task2, sub.task1].filter(
      (p): p is NonNullable<typeof sub.task2> => Boolean(p && p.revisions.length > 0)
    );
    const orderedParts = [...rawParts].sort((a, b) => {
      const aMatch = a.taskTitle === example.taskTitle ? 1 : 0;
      const bMatch = b.taskTitle === example.taskTitle ? 1 : 0;
      return bMatch - aMatch;
    });

    for (const part of orderedParts) {
      for (let r = part.revisions.length - 1; r >= 0; r--) {
        const rev = part.revisions[r];
        if (!rev.essayText) continue;

        const matchingAnn = rev.evaluation.annotations.find(
          (a) => a.originalPhrase.trim().toLowerCase() === phrase.toLowerCase()
        );
        const extracted = extractSentenceSnippetFromText(
          rev.essayText,
          phrase,
          matchingAnn?.startIndex,
          matchingAnn?.endIndex
        );
        if (extracted) return extracted;
      }
    }

    // If we matched the exact submissionId and searched all its parts, don't scan unrelated essays
    if (matchingSub && sub.id === matchingSub.id) {
      break;
    }
  }

  return null;
}

export function splitSnippetForHighlight(
  snippet: string,
  phrase: string
): { before: string; match: string; after: string } | null {
  const cleanPhrase = (phrase || '').trim();
  if (!snippet || !cleanPhrase) return null;
  const idx = snippet.toLowerCase().indexOf(cleanPhrase.toLowerCase());
  if (idx === -1) return null;
  return {
    before: snippet.slice(0, idx),
    match: snippet.slice(idx, idx + cleanPhrase.length),
    after: snippet.slice(idx + cleanPhrase.length),
  };
}
