import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Circle, Loader2 } from 'lucide-react';
import type { AnalysisProgressEvent } from '../types/ielts';

interface AnalysisProgressPanelProps {
  progress: AnalysisProgressEvent | null;
  isRevision?: boolean;
}

const STAGE_ORDER: Record<AnalysisProgressEvent['stageKey'], number> = {
  connect: 0,
  checklist: 1,
  annotations: 1,
  criteria: 2,
  revision_diff: 2,
  anchoring: 3,
  saving: 3,
  done: 4,
};

export const AnalysisProgressPanel: React.FC<AnalysisProgressPanelProps> = ({
  progress,
  isRevision = false,
}) => {
  const { t } = useTranslation();
  const [displayElapsed, setDisplayElapsed] = useState<number>(
    progress?.elapsedSec ?? 0
  );

  useEffect(() => {
    if (typeof progress?.elapsedSec === 'number') {
      setDisplayElapsed(progress.elapsedSec);
    }
  }, [progress?.elapsedSec]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setDisplayElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const percent = progress?.percent ?? 4;
  const stageKey = progress?.stageKey ?? 'connect';
  const activeStepIdx = STAGE_ORDER[stageKey] ?? 0;

  const steps = (
    isRevision
      ? t('analysisProgress.revSteps', { returnObjects: true })
      : t('analysisProgress.initSteps', { returnObjects: true })
  ) as string[];

  const etaText =
    progress?.estimatedRemainingSec !== null &&
    progress?.estimatedRemainingSec !== undefined &&
    percent < 100
      ? t('analysisProgress.etaRemaining', { sec: progress.estimatedRemainingSec })
      : percent >= 97
      ? t('analysisProgress.etaAlmostDone')
      : t('analysisProgress.etaEstimating');

  return (
    <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900">
            {progress?.stage ?? t('analysisProgress.defaultStage')}
            {progress?.taskStepLabel ? ` · ${progress.taskStepLabel}` : ''}
          </p>
          <p className="text-xs text-slate-600 mt-0.5">
            {progress?.detail ?? t('analysisProgress.defaultDetail')}
          </p>
        </div>

        <div className="flex items-baseline gap-3 shrink-0 font-mono tabular-nums">
          <span className="text-xs text-slate-500">
            {t('analysisProgress.elapsedLabel', { sec: displayElapsed, eta: etaText })}
          </span>
          <span className="text-base font-semibold text-blue-700">{percent}%</span>
        </div>
      </div>

      {/* Smooth Progress Bar */}
      <div
        className="w-full h-2 bg-slate-200 rounded-full overflow-hidden"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full bg-blue-700 rounded-full transition-all duration-300 ease-out"
          style={{ width: `${percent}%` }}
        />
      </div>

      {/* 4-Step Pipeline Checklist + Live Stream Telemetry */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {steps.map((label, idx) => {
            const isCompleted = activeStepIdx > idx || percent >= 100;
            const isActive = activeStepIdx === idx && percent < 100;
            return (
              <span
                key={label}
                className={`inline-flex items-center gap-1.5 text-[11px] ${
                  isCompleted
                    ? 'text-emerald-700 font-medium'
                    : isActive
                    ? 'text-blue-700 font-semibold'
                    : 'text-slate-400'
                }`}
              >
                {isCompleted ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : isActive ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Circle className="w-3.5 h-3.5 shrink-0" />
                )}
                {label}
              </span>
            );
          })}
        </div>

        {progress && progress.charsReceived > 0 && (
          <span className="text-[11px] text-slate-500 font-mono tabular-nums shrink-0">
            {progress.annotationsDetected > 0
              ? t('analysisProgress.streamNotesPrefix', { count: progress.annotationsDetected })
              : ''}
            {t('analysisProgress.streamKbFromAi', {
              kb: (progress.charsReceived / 1024).toFixed(1),
            })}
          </span>
        )}
      </div>
    </div>
  );
};
