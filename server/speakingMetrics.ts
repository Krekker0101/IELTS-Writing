import type {
  FluencySignals,
  SpeakingObjectiveMetricsSummary,
  SpeakingTurnRecord,
} from '../src/types/ielts.ts';

const SPOKEN_FILLER_REGEX =
  /\b(?:um+|uh+|er+|erm+|ah+|you\s+know|i\s+mean|sort\s+of|kind\s+of|basically|actually|literally)\b/gi;

const SPOKEN_PAUSE_MARKER_REGEX = /(?:\.\.\.|…|\[pause\]|\s—\s|\s--\s)/gi;

export interface TurnObjectiveMetrics {
  totalWordsCount: number;
  uniqueWordsCount: number;
  lexicalDiversityTtr: number;
  wordsPerMinute: number;
  fillerWordsDetected: string[];
  fillerWordsCount: number;
  pauseMarkersCount: number;
  longPausesCount: number;
  pauseDurationEstimateSec: number;
  avgPauseDurationSec: number;
}

export function extractSpokenWords(transcript: string): string[] {
  const matches = String(transcript ?? '')
    .toLowerCase()
    .match(/[a-z']+/g);
  return (matches ?? []).filter((w) => w.replace(/'/g, '').length > 0);
}

/**
 * Deterministically computes objective speech metrics (WPM, pauses & pause duration estimate,
 * filler words, and lexical diversity TTR) from verbatim transcript + turn duration,
 * blending safely with audio-derived hesitation signals when available.
 */
export function computeSpeakingTurnObjectiveMetrics(params: {
  transcript: string;
  durationSec: number;
  aiSignals?: Partial<FluencySignals>;
}): TurnObjectiveMetrics {
  const durationSec = Math.max(0, Number(params.durationSec) || 0);
  const words = extractSpokenWords(params.transcript);
  const totalWordsCount = words.length;
  const uniqueSet = new Set(words);
  const uniqueWordsCount = uniqueSet.size;
  const lexicalDiversityTtr =
    totalWordsCount > 0 ? Number((uniqueWordsCount / totalWordsCount).toFixed(2)) : 0;

  // Deterministic WPM from verbatim transcript & duration; fallback to AI estimate only if duration is missing/tiny
  const detWpm =
    durationSec >= 2 && totalWordsCount > 0
      ? Math.round((totalWordsCount / durationSec) * 60)
      : Math.max(0, Math.round(Number(params.aiSignals?.estimatedWpm) || 0));

  const wordsPerMinute = Math.min(280, Math.max(0, detWpm));

  // Filler scan (transcript regex + AI audio filler detections)
  const detectedMatches = String(params.transcript ?? '').match(SPOKEN_FILLER_REGEX) ?? [];
  const fillerWordsDetected = Array.from(
    new Set(detectedMatches.map((m) => m.trim().toLowerCase()))
  ).slice(0, 10);
  const aiFillerCount = Math.max(0, Math.round(Number(params.aiSignals?.fillerWordsCount) || 0));
  const fillerWordsCount = Math.max(detectedMatches.length, aiFillerCount);

  // Pause & hesitation duration estimation:
  // Baseline natural conversational speech rate ~135 WPM (~2.25 words/sec).
  // Remaining duration above expected vocalization time represents thinking pauses/silence.
  const pauseMarkers = String(params.transcript ?? '').match(SPOKEN_PAUSE_MARKER_REGEX) ?? [];
  const pauseMarkersCount = pauseMarkers.length;
  const aiLongPauses = Math.max(0, Math.round(Number(params.aiSignals?.longPausesCount) || 0));

  let pauseDurationEstimateSec = 0;
  let extraDurationPauses = 0;
  if (durationSec >= 3 && totalWordsCount > 0) {
    const expectedActiveSpeechSec = totalWordsCount / 2.25;
    const rawGapSec = Math.max(0, durationSec - expectedActiveSpeechSec);
    // Count only non-trivial gap as pause time (> 1.5s overhead for mic start/stop)
    pauseDurationEstimateSec = Number(Math.max(0, rawGapSec - 1.5).toFixed(1));
    if (pauseDurationEstimateSec >= 2.0) {
      extraDurationPauses = Math.floor(pauseDurationEstimateSec / 2.5);
    }
  } else if (aiLongPauses > 0 || pauseMarkersCount > 0) {
    pauseDurationEstimateSec = Number((Math.max(aiLongPauses, pauseMarkersCount) * 1.8).toFixed(1));
  }

  const longPausesCount = Math.max(aiLongPauses, pauseMarkersCount, extraDurationPauses);
  const avgPauseDurationSec =
    longPausesCount > 0 && pauseDurationEstimateSec > 0
      ? Number((pauseDurationEstimateSec / longPausesCount).toFixed(1))
      : longPausesCount > 0
      ? 1.8
      : 0;

  return {
    totalWordsCount,
    uniqueWordsCount,
    lexicalDiversityTtr,
    wordsPerMinute,
    fillerWordsDetected,
    fillerWordsCount,
    pauseMarkersCount,
    longPausesCount,
    pauseDurationEstimateSec,
    avgPauseDurationSec,
  };
}

export function mergeSpeakingTurnFluencySignals(params: {
  transcript: string;
  durationSec: number;
  aiSignals: Partial<FluencySignals>;
}): FluencySignals {
  const obj = computeSpeakingTurnObjectiveMetrics(params);
  const selfCorrectionsCount = Math.max(
    0,
    Math.round(Number(params.aiSignals.selfCorrectionsCount) || 0)
  );
  const repetitionsCount = Math.max(
    0,
    Math.round(Number(params.aiSignals.repetitionsCount) || 0)
  );

  const fallbackConfidence = Math.max(
    25,
    92 -
      obj.longPausesCount * 9 -
      obj.fillerWordsCount * 6 -
      repetitionsCount * 5
  );
  const confidenceScore = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        Number.isFinite(Number(params.aiSignals.confidenceScore))
          ? Number(params.aiSignals.confidenceScore)
          : fallbackConfidence
      )
    )
  );

  return {
    estimatedWpm: obj.wordsPerMinute,
    wordsPerMinute: obj.wordsPerMinute,
    longPausesCount: obj.longPausesCount,
    pauseDurationEstimateSec: obj.pauseDurationEstimateSec,
    avgPauseDurationSec: obj.avgPauseDurationSec,
    fillerWordsCount: obj.fillerWordsCount,
    fillerWordsDetected: obj.fillerWordsDetected,
    selfCorrectionsCount,
    repetitionsCount,
    totalWordsCount: obj.totalWordsCount,
    uniqueWordsCount: obj.uniqueWordsCount,
    lexicalDiversityTtr: obj.lexicalDiversityTtr,
    confidenceScore,
    confidenceNote:
      typeof params.aiSignals.confidenceNote === 'string' &&
      params.aiSignals.confidenceNote.trim()
        ? params.aiSignals.confidenceNote.trim()
        : undefined,
  };
}

export function aggregateSpeakingObjectiveMetrics(
  turns: SpeakingTurnRecord[]
): SpeakingObjectiveMetricsSummary {
  const combinedTranscript = turns.map((t) => t.transcript || '').join(' ');
  const combinedWords = extractSpokenWords(combinedTranscript);
  const totalWordsCount = combinedWords.length;
  const uniqueWordsCount = new Set(combinedWords).size;
  const lexicalDiversityTtr =
    totalWordsCount > 0 ? Number((uniqueWordsCount / totalWordsCount).toFixed(2)) : 0;

  let totalDurationSec = 0;
  let totalFillerWords = 0;
  let totalLongPauses = 0;
  let totalPauseDurationSec = 0;
  const fillerSet = new Set<string>();
  const turnWpms: number[] = [];

  for (const t of turns) {
    const obj = computeSpeakingTurnObjectiveMetrics({
      transcript: t.transcript || '',
      durationSec: t.durationSec || 0,
      aiSignals: t.fluencySignals,
    });
    totalDurationSec += Math.max(0, t.durationSec || 0);
    totalFillerWords += obj.fillerWordsCount;
    totalLongPauses += obj.longPausesCount;
    totalPauseDurationSec += obj.pauseDurationEstimateSec;
    for (const f of t.fluencySignals?.fillerWordsDetected ?? obj.fillerWordsDetected) {
      fillerSet.add(f);
    }
    if (obj.wordsPerMinute > 0) {
      turnWpms.push(obj.wordsPerMinute);
    }
  }

  const avgWpm =
    totalDurationSec >= 3 && totalWordsCount > 0
      ? Math.round((totalWordsCount / totalDurationSec) * 60)
      : turnWpms.length > 0
      ? Math.round(turnWpms.reduce((a, b) => a + b, 0) / turnWpms.length)
      : 0;

  const avgPauseDurationSec =
    totalLongPauses > 0 && totalPauseDurationSec > 0
      ? Number((totalPauseDurationSec / totalLongPauses).toFixed(1))
      : 0;

  return {
    avgWpm: Math.min(280, Math.max(0, avgWpm)),
    totalWordsCount,
    uniqueWordsCount,
    lexicalDiversityTtr,
    totalFillerWords,
    topFillerWords: Array.from(fillerSet).slice(0, 8),
    totalLongPauses,
    totalPauseDurationSec: Number(totalPauseDurationSec.toFixed(1)),
    avgPauseDurationSec,
  };
}
