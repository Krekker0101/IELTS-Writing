import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, Share, WifiOff, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  fullWidth?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  fullWidth = false,
  className = '',
}) => {
  const { t } = useTranslation();
  const { canInstall, isIOS, hasNativePrompt, promptInstall } = usePWAInstall();
  const [iosModalOpen, setIosModalOpen] = useState(false);

  useEffect(() => {
    if (!iosModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIosModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [iosModalOpen]);

  if (!canInstall) return null;

  const handleClick = async () => {
    if (hasNativePrompt) {
      await promptInstall();
    } else if (isIOS) {
      setIosModalOpen(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label={t('pwa.installAria')}
        className={`inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white/90 text-slate-900 hover:bg-white font-semibold transition-colors cursor-pointer min-h-[44px] ${
          compact ? 'px-3 py-2 text-xs' : 'px-3.5 py-2 text-xs'
        } ${fullWidth ? 'w-full' : ''} ${className}`}
      >
        <Download className="w-4 h-4 text-[var(--color-action-text)] shrink-0" />
        <span className="truncate">{compact ? t('pwa.install') : t('pwa.installFull')}</span>
      </button>

      {iosModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t('pwa.iosModalAria')}
          onClick={() => setIosModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white border border-slate-200 p-6 shadow-xl space-y-4 text-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--color-action-text)]">
                  {t('pwa.iosPlatform')}
                </p>
                <h2 className="text-lg font-bold text-slate-900 mt-1">{t('pwa.iosTitle')}</h2>
              </div>
              <button
                type="button"
                onClick={() => setIosModalOpen(false)}
                aria-label={t('pwa.iosCloseAria')}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-3 text-sm text-slate-700">
              <li className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <span>
                  {t('pwa.iosStep1Pre')}{' '}
                  <strong className="inline-flex items-center gap-1">
                    <Share className="w-3.5 h-3.5" /> {t('pwa.iosStep1Btn')}
                  </strong>{' '}
                  {t('pwa.iosStep1Post')}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <span>
                  {t('pwa.iosStep2Pre')} <strong>{t('pwa.iosStep2Strong')}</strong>{' '}
                  {t('pwa.iosStep2Post')}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                  3
                </span>
                <span>
                  {t('pwa.iosStep3Pre')} <strong>{t('pwa.iosStep3Strong')}</strong>{' '}
                  {t('pwa.iosStep3Post')}
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setIosModalOpen(false)}
              className="w-full min-h-[44px] rounded-xl bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] text-white text-xs font-bold cursor-pointer"
            >
              {t('pwa.gotIt')}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

interface OfflineStatusBannerProps {
  isOnline: boolean;
  onRetry?: () => void;
}

export const OfflineStatusBanner: React.FC<OfflineStatusBannerProps> = ({
  isOnline,
  onRetry,
}) => {
  const { t } = useTranslation();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-amber-100 border-b border-amber-300 text-amber-950 px-4 py-2 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 z-40"
    >
      <span className="inline-flex items-center gap-2 min-w-0">
        <WifiOff className="w-4 h-4 text-amber-800 shrink-0" />
        <span className="truncate">{t('pwa.offlineBanner')}</span>
      </span>
      <button
        type="button"
        onClick={() => (onRetry ? onRetry() : window.location.reload())}
        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-900 text-white hover:bg-amber-950 cursor-pointer shrink-0"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        {t('common.refresh')}
      </button>
    </div>
  );
};

export const OfflineFallbackScreen: React.FC<{ onRetry: () => void }> = ({ onRetry }) => {
  const { t } = useTranslation();

  return (
    <div className="min-h-screen bg-[#eff4fb] flex items-center justify-center p-5">
      <main className="w-full max-w-md rounded-3xl bg-white border border-slate-200 p-7 text-center shadow-sm space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-900 flex items-center justify-center mx-auto">
          <WifiOff className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-bold text-slate-900">{t('pwa.offlineScreenTitle')}</h1>
          <p className="text-sm text-slate-700 leading-relaxed">{t('pwa.offlineScreenBody')}</p>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] text-white text-sm font-bold cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          {t('pwa.retryConnect')}
        </button>
      </main>
    </div>
  );
};
