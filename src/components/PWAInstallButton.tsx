import React, { useState } from 'react';
import { Check, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
}) => {
  const { isInstallable, isStandalone, isIOS, isInstalling, promptInstall } =
    usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isStandalone) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Installed App</span>
      </span>
    );
  }

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await promptInstall();
      if (outcome !== 'accepted') {
        return;
      }
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={isInstalling}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
          isInstallable
            ? 'border-[#6B4CE6] bg-[#6B4CE6] text-white hover:bg-[#5A3BD4]'
            : 'border-[#E2DCF2] bg-[#FAF9FE] text-[#433E56] hover:border-[#CFC4EC] hover:bg-[#F3F0FA]'
        } ${compact ? 'px-2.5 py-1.5 text-xs' : 'w-full px-3 py-2 text-xs'}`}
      >
        {isIOS ? (
          <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>
          {isInstallable
            ? isInstalling
              ? 'Installing…'
              : 'Install PlanMate'
            : isIOS
              ? 'Install on iPhone / iPad'
              : 'Install App'}
        </span>
      </button>

      {showGuideModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1D2B]/40 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#EAE6F4] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="pwa-install-guide-title"
                  className="font-display text-base font-semibold text-[#1F1D2B]"
                >
                  Install PlanMate AI
                </h3>
                <p className="mt-1 text-xs text-[#57536A] leading-relaxed">
                  Run PlanMate in a dedicated window with quick launch from your
                  home screen or desktop.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close installation instructions"
                className="rounded-lg p-1.5 text-[#7B768F] hover:bg-[#F3F0FA] hover:text-[#1F1D2B] transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-xs text-[#433E56]">
                <li className="flex items-start gap-2.5 rounded-xl bg-[#F8F7FC] border border-[#EFEBF8] p-3">
                  <span className="font-mono font-semibold text-[#6B4CE6]">
                    1.
                  </span>
                  <span>
                    Open this page in <strong>Safari</strong> and tap the{' '}
                    <Share
                      className="inline h-3.5 w-3.5 text-[#6B4CE6]"
                      aria-hidden="true"
                    />{' '}
                    <strong>Share</strong> button in the browser toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-xl bg-[#F8F7FC] border border-[#EFEBF8] p-3">
                  <span className="font-mono font-semibold text-[#6B4CE6]">
                    2.
                  </span>
                  <span>
                    Scroll down and select{' '}
                    <strong>Add to Home Screen</strong>, then tap{' '}
                    <strong>Add</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-xl bg-[#F8F7FC] border border-[#EFEBF8] p-3">
                  <span className="font-mono font-semibold text-[#6B4CE6]">
                    3.
                  </span>
                  <span>
                    Launch <strong>PlanMate</strong> from your Home Screen to
                    enable iOS Web Push notifications (requires iOS 16.4+).
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-xs text-[#433E56]">
                <li className="flex items-start gap-2.5 rounded-xl bg-[#F8F7FC] border border-[#EFEBF8] p-3">
                  <span className="font-mono font-semibold text-[#6B4CE6]">
                    1.
                  </span>
                  <span>
                    <strong>Desktop Chrome / Edge:</strong> Click the{' '}
                    <strong>Install</strong> icon on the right side of your
                    address bar, or open the browser menu and select{' '}
                    <strong>Install PlanMate AI</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-xl bg-[#F8F7FC] border border-[#EFEBF8] p-3">
                  <span className="font-mono font-semibold text-[#6B4CE6]">
                    2.
                  </span>
                  <span>
                    <strong>Android Chrome:</strong> Tap the browser menu (⋮)
                    and choose <strong>Add to Home screen</strong> or{' '}
                    <strong>Install app</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-xl bg-[#F8F7FC] border border-[#EFEBF8] p-3">
                  <span className="font-mono font-semibold text-[#6B4CE6]">
                    3.
                  </span>
                  <span>
                    If you are viewing inside an embedded preview frame, open the
                    app URL directly in a top-level browser tab to install.
                  </span>
                </li>
              </ol>
            )}

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="rounded-xl bg-[#1F1D2B] px-4 py-2 text-xs font-medium text-white hover:bg-[#312E42] transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
