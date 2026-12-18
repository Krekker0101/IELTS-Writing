import { describe, expect, it } from 'vitest';
import {
  analyzeLexicalVariety,
  applyLexicalReplacement,
  findActiveWordUpgradeAtCursor,
  formatSuggestionForMatch,
  scanDraftUpgradeMatches,
} from '../../src/utils/lexicalUpgradeEngine.ts';

describe('Lexical Upgrade Engine & Variety Score Tracker', () => {
  it('returns empty tier metrics for blank drafts', () => {
    const empty = analyzeLexicalVariety('   \n  ');
    expect(empty.totalWords).toBe(0);
    expect(empty.lexicalVarietyScore).toBe(0);
    expect(empty.bandEstimate).toBe('—');
    expect(empty.bandTier).toBe('empty');
    expect(empty.repeatedWords).toEqual([]);
    expect(empty.upgradeOpportunities).toEqual([]);
  });

  it('scores academic C1+ drafts markedly higher than repetitive Band 5.5 drafts', () => {
    const basicDraft =
      'Nowadays many people think this is a very good thing and a very big problem for many people because of many bad things.';
    const academicDraft =
      'In contemporary society, urban congestion has surged considerably, underscoring the paramount need to implement sustainable transit policies. Furthermore, prioritizing municipal rail investments can substantially mitigate emissions while fostering equitable economic mobility and resilient civic infrastructure.';

    const basicReport = analyzeLexicalVariety(basicDraft);
    const academicReport = analyzeLexicalVariety(academicDraft);

    expect(basicReport.repeatedWords.some((r) => r.word === 'people' || r.word === 'many')).toBe(
      true
    );
    expect(basicReport.upgradeOpportunities.length).toBeGreaterThanOrEqual(4);
    expect(academicReport.academicLexisCount).toBeGreaterThanOrEqual(4);
    expect(academicReport.lexicalVarietyScore).toBeGreaterThan(basicReport.lexicalVarietyScore);
    expect(['Band 7.0–7.5', 'Band 8.0+']).toContain(academicReport.bandEstimate);
  });

  it('detects multi-word phrases and single words at caret or selection', () => {
    const draft = 'From one hand, public transport is very cheap in rural districts.';
    // Caret inside "From one hand" (indices 0..13)
    const phraseMatch = findActiveWordUpgradeAtCursor(draft, 5, 5);
    expect(phraseMatch).not.toBeNull();
    expect(phraseMatch?.ruleId).toBe('from_one_hand');
    expect(phraseMatch?.matchedText).toBe('From one hand');

    // Caret touching "very"
    const veryIdx = draft.indexOf('very');
    const wordMatch = findActiveWordUpgradeAtCursor(draft, veryIdx + 2, veryIdx + 2);
    expect(wordMatch?.ruleId).toBe('very');
    expect(wordMatch?.matchedText).toBe('very');

    // Highlighted selection matching "cheap"
    const cheapIdx = draft.indexOf('cheap');
    const selectedMatch = findActiveWordUpgradeAtCursor(draft, cheapIdx, cheapIdx + 5);
    expect(selectedMatch?.ruleId).toBe('cheap');

    // Non-upgradable word "districts"
    const distIdx = draft.indexOf('districts');
    expect(findActiveWordUpgradeAtCursor(draft, distIdx + 2, distIdx + 2)).toBeNull();
  });

  it('applies lexical replacement preserving leading capitalization and exact caret offset', () => {
    const draft = 'From one hand, this policy is very good.';
    const phraseMatch = findActiveWordUpgradeAtCursor(draft, 2, 2);
    expect(phraseMatch).not.toBeNull();

    const upgraded1 = applyLexicalReplacement(draft, phraseMatch!, 'on the one hand');
    expect(upgraded1.appliedPhrase).toBe('On the one hand');
    expect(upgraded1.nextText).toBe('On the one hand, this policy is very good.');
    expect(upgraded1.nextCaretPos).toBe('On the one hand'.length);

    const goodIdx = upgraded1.nextText.indexOf('good');
    const goodMatch = findActiveWordUpgradeAtCursor(upgraded1.nextText, goodIdx + 1, goodIdx + 1);
    const upgraded2 = applyLexicalReplacement(upgraded1.nextText, goodMatch!, 'beneficial');
    expect(upgraded2.nextText).toBe('On the one hand, this policy is very beneficial.');
    expect(formatSuggestionForMatch('Very', 'considerably')).toBe('Considerably');
  });

  it('scans draft upgrade matches without duplicate overlaps inside multi-word phrases', () => {
    const text = 'From one hand, a lot of cities see costs go up.';
    const matches = scanDraftUpgradeMatches(text);
    const ruleIds = matches.map((m) => m.ruleId);
    expect(ruleIds).toContain('from_one_hand');
    expect(ruleIds).toContain('a_lot_of');
    expect(ruleIds).toContain('go_up');
  });
});
