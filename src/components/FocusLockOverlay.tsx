import React from 'react';
import { AlertTriangle, Lock, Maximize2, ShieldAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { FocusEventRecord } from '../types/ielts';

interface FocusLockOverlayProps {
  visible: boolean;
  reason: FocusEventRecord['type'] | null;
  violationCount: number;
  sessionTitle: string;
  onUnlockAndReenterFullscreen: () => void;
  onEmergencyExit?: () => void;
}

export const FocusLockOverlay: React.FC<FocusLockOverlayProps> = ({
  visible,
  reason,
  violationCount,
  sessionTitle,
  onUnlockAndReenterFullscreen,
  onEmergencyExit,
}) => {
  const { t } = useTranslation();

  if (!visible) return null;

  const reasonLabelMap: Record<FocusEventRecord['type'], string> = {
    fullscreen_exit: t('focusLock.reasonFullscreen'),
    tab_hidden: t('focusLock.reasonTab'),
    window_blur: t('focusLock.reasonBlur'),
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="focus-lock-title"
      className="fixed inset-0 z-[70] bg-slate-950/95 backdrop-blur-md text-white flex items-center justify-center p-6"
    >
      <div className="max-w-lg w-full bg-slate-900 border border-slate-700/80 rounded-2xl p-7 space-y-5 shadow-2xl">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#FF4B3A]/15 border border-[#FF4B3A]/40 text-[#FF4B3A] flex items-center justify-center shrink-0">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-rose-400">
              {t('focusLock.kicker')}
            </p>
            <h2 id="focus-lock-title" className="text-xl font-bold text-white">
              {t('focusLock.suspendedTitle')}
            </h2>
            <p className="text-xs text-slate-400 truncate">{sessionTitle}</p>
          </div>
        </div>

        <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-4 space-y-2 text-xs text-slate-200">
          <p className="font-semibold inline-flex items-center gap-1.5 text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {reason ? reasonLabelMap[reason] : t('focusLock.reasonFallback')}
          </p>
          <p className="text-slate-300 leading-relaxed">
            {t('focusLock.explanation')}
          </p>
          <p className="font-mono tabular-nums text-[11px] text-slate-400">
            {t('focusLock.violationsLine', { count: violationCount })}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
          {onEmergencyExit ? (
            <button
              type="button"
              onClick={onEmergencyExit}
              className="px-4 py-2.5 text-xs font-medium text-slate-300 bg-slate-800 border border-slate-700 rounded-xl hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              {t('focusLock.exitSession')}
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onUnlockAndReenterFullscreen}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[var(--color-action)] rounded-xl hover:bg-[var(--color-action-hover)] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
            {t('focusLock.reenterFullscreen')}
          </button>
        </div>

        <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 shrink-0 text-[#FF4B3A]" />
          {t('focusLock.screenLockFooter')}
        </p>
      </div>
    </div>
  );
};
