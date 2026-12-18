import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import type { EvaluationSettings, TaskEvaluation, WritingTask } from '../src/types/ielts.ts';
import { isGeminiApiKeyConfigured } from '../server/config/ai.ts';
import { evaluateEssayWithAI } from '../server/gemini.ts';
import { evaluateEssayWithInternalExaminer } from '../server/internalExaminer/index.ts';

interface CalibrationEssayItem {
  id: string;
  title: string;
  task: WritingTask;
  text: string;
  official_scores: {
    overall: number;
    tr_ta: number;
    cc: number;
    lr: number;
    gra: number;
  };
  notes?: string;
}

interface MetricVector {
  tr_ta: number;
  cc: number;
  lr: number;
  gra: number;
  overall: number;
}

function parseCliArgs(argv: string[]): {
  file: string;
  engine: 'external' | 'internal';
  model: 'primary' | 'fast';
  limit: number | null;
  maxMae: number | null;
  minWithinHalfPct: number | null;
  jsonOut: string | null;
} {
  let file = path.resolve(process.cwd(), 'calibration/essays.json');
  let engine: 'external' | 'internal' = isGeminiApiKeyConfigured() ? 'external' : 'internal';
  let model: 'primary' | 'fast' = 'primary';
  let limit: number | null = null;
  let maxMae: number | null = null;
  let minWithinHalfPct: number | null = null;
  let jsonOut: string | null = null;

  for (const arg of argv) {
    if (arg.startsWith('--file=')) {
      file = path.resolve(process.cwd(), arg.slice('--file='.length));
    } else if (arg.startsWith('--engine=')) {
      const val = arg.slice('--engine='.length).trim().toLowerCase();
      if (val === 'internal' || val === 'external') engine = val;
    } else if (arg.startsWith('--model=')) {
      const val = arg.slice('--model='.length).trim().toLowerCase();
      if (val === 'fast' || val === 'primary') model = val;
    } else if (arg.startsWith('--limit=')) {
      const n = Number(arg.slice('--limit='.length));
      if (Number.isFinite(n) && n > 0) limit = Math.floor(n);
    } else if (arg.startsWith('--max-mae=')) {
      const n = Number(arg.slice('--max-mae='.length));
      if (Number.isFinite(n) && n > 0) maxMae = n;
    } else if (arg.startsWith('--min-within-half=')) {
      const n = Number(arg.slice('--min-within-half='.length));
      if (Number.isFinite(n) && n >= 0) minWithinHalfPct = n;
    } else if (arg.startsWith('--json-out=')) {
      jsonOut = path.resolve(process.cwd(), arg.slice('--json-out='.length));
    }
  }

  return { file, engine, model, limit, maxMae, minWithinHalfPct, jsonOut };
}

function extractMetricsFromEvaluation(ev: TaskEvaluation): MetricVector {
  const overall = Number(ev.taskBand) || 5.0;
  let tr_ta = overall;
  let cc = overall;
  let lr = overall;
  let gra = overall;

  for (const c of ev.criteria ?? []) {
    const lower = (c.name || '').toLowerCase();
    const b = Number(c.band) || overall;
    if (lower.includes('task')) tr_ta = b;
    else if (lower.includes('coherence')) cc = b;
    else if (lower.includes('lexical')) lr = b;
    else if (lower.includes('gramma')) gra = b;
  }

  return { tr_ta, cc, lr, gra, overall };
}

function fmtSigned(n: number): string {
  const rounded = Number(n.toFixed(2));
  return rounded > 0 ? `+${rounded.toFixed(2)}` : rounded.toFixed(2);
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (!fs.existsSync(args.file)) {
    console.error(`Calibration file not found: ${args.file}`);
    process.exit(1);
  }

  const raw = JSON.parse(fs.readFileSync(args.file, 'utf8')) as CalibrationEssayItem[];
  const dataset = args.limit ? raw.slice(0, args.limit) : raw;

  if (args.engine === 'external' && !isGeminiApiKeyConfigured()) {
    console.warn('[calibration] GEMINI_API_KEY is not set; falling back to internal engine.');
    args.engine = 'internal';
  }

  const settings: EvaluationSettings = {
    strictness: 'standard',
    feedbackLanguage: 'ru',
    externalModel: args.model,
    customExaminerNote: '',
  };

  console.log(`\n=== IELTS Writing Calibration Runner ===`);
  console.log(`Dataset: ${path.relative(process.cwd(), args.file)} (${dataset.length} essays)`);
  console.log(`Engine:  ${args.engine}${args.engine === 'external' ? ` (${args.model})` : ''}\n`);

  const absErrors: Record<keyof MetricVector, number[]> = {
    tr_ta: [],
    cc: [],
    lr: [],
    gra: [],
    overall: [],
  };
  const signedErrors: Record<keyof MetricVector, number[]> = {
    tr_ta: [],
    cc: [],
    lr: [],
    gra: [],
    overall: [],
  };

  let passedWithinHalf = 0;
  let evaluatedCount = 0;
  let failedCount = 0;
  const itemResults: Array<{
    id: string;
    predicted: MetricVector;
    official: MetricVector;
    absOverallError: number;
    modelUsed: string;
    promptVersion: string;
  }> = [];

  for (let i = 0; i < dataset.length; i++) {
    const item = dataset[i];
    const wordCount = item.text.trim().split(/\s+/).filter(Boolean).length;
    console.log(`[${i + 1}/${dataset.length}] ${item.id} (${wordCount}w) — ${item.title}`);

    try {
      const ev =
        args.engine === 'external'
          ? await evaluateEssayWithAI(item.task, item.text, settings)
          : evaluateEssayWithInternalExaminer(item.task, item.text, settings);

      const pred = extractMetricsFromEvaluation(ev);
      const exp = item.official_scores;

      const keys: Array<keyof MetricVector> = ['tr_ta', 'cc', 'lr', 'gra', 'overall'];
      const diffs: Record<string, string> = {};
      for (const k of keys) {
        const err = pred[k] - exp[k];
        absErrors[k].push(Math.abs(err));
        signedErrors[k].push(err);
        diffs[k] = `${pred[k].toFixed(1)} vs ${exp[k].toFixed(1)} (${err >= 0 ? '+' : ''}${err.toFixed(1)})`;
      }

      if (Math.abs(pred.overall - exp.overall) <= 0.5) {
        passedWithinHalf += 1;
      }
      evaluatedCount += 1;

      itemResults.push({
        id: item.id,
        predicted: pred,
        official: exp,
        absOverallError: Math.abs(pred.overall - exp.overall),
        modelUsed: ev.model_used ?? ev.engineUsed ?? 'internal',
        promptVersion: ev.prompt_version ?? 'n/a',
      });

      const quoteCounts = (ev.criteria ?? []).map((c) => c.evidenceQuotes?.length ?? 0).join('/');
      console.log(
        `   Model: ${ev.model_used ?? ev.engineUsed ?? 'internal'} | Prompt: ${ev.prompt_version ?? 'n/a'} | Range: ${ev.bandLow ?? '-'}-${ev.bandHigh ?? '-'} | Quotes: [${quoteCounts}]`
      );
      console.log(
        `   TA/TR: ${diffs.tr_ta} | CC: ${diffs.cc} | LR: ${diffs.lr} | GRA: ${diffs.gra} | Overall: ${diffs.overall}`
      );
    } catch (err) {
      failedCount += 1;
      console.error(
        `   ERROR evaluating ${item.id}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  console.log(`\n=== Calibration Summary (${evaluatedCount}/${dataset.length} succeeded, ${failedCount} failed) ===`);
  let overallMae = Number.POSITIVE_INFINITY;
  let withinPct = 0;
  const summaryMetrics: Record<string, { mae: number; bias: number }> = {};

  if (evaluatedCount > 0) {
    const keys: Array<{ key: keyof MetricVector; label: string }> = [
      { key: 'tr_ta', label: 'TA / TR' },
      { key: 'cc', label: 'CC     ' },
      { key: 'lr', label: 'LR     ' },
      { key: 'gra', label: 'GRA    ' },
      { key: 'overall', label: 'OVERALL' },
    ];
    console.log(`Criterion |   MAE  | Mean Bias`);
    console.log(`----------+--------+----------`);
    for (const { key, label } of keys) {
      const mae = absErrors[key].reduce((a, b) => a + b, 0) / absErrors[key].length;
      const bias = signedErrors[key].reduce((a, b) => a + b, 0) / signedErrors[key].length;
      summaryMetrics[key] = { mae: Number(mae.toFixed(3)), bias: Number(bias.toFixed(3)) };
      if (key === 'overall') overallMae = mae;
      console.log(`${label}   | ${mae.toFixed(2)}   | ${fmtSigned(bias)}`);
    }
    withinPct = Math.round((passedWithinHalf / evaluatedCount) * 100);
    console.log(`\nWithin ±0.5 Overall Band: ${passedWithinHalf}/${evaluatedCount} (${withinPct}%)\n`);
  }

  if (args.jsonOut) {
    fs.writeFileSync(
      args.jsonOut,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          engine: args.engine,
          model: args.model,
          evaluatedCount,
          failedCount,
          withinHalfBandPct: withinPct,
          metrics: summaryMetrics,
          items: itemResults,
        },
        null,
        2
      )
    );
  }

  let regressionFailed = failedCount > 0 && evaluatedCount === 0;
  if (args.maxMae !== null && overallMae > args.maxMae) {
    console.error(
      `[regression] OVERALL MAE ${overallMae.toFixed(2)} exceeded threshold --max-mae=${args.maxMae.toFixed(2)}`
    );
    regressionFailed = true;
  }
  if (args.minWithinHalfPct !== null && withinPct < args.minWithinHalfPct) {
    console.error(
      `[regression] Within ±0.5 Band (${withinPct}%) below threshold --min-within-half=${args.minWithinHalfPct}%`
    );
    regressionFailed = true;
  }

  process.exit(regressionFailed ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal calibration error:', err);
  process.exit(1);
});
