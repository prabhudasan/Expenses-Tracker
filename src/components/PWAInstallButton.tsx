import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall, useOnlineStatus } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Suppress when already running as an installed standalone app or inside Electron
  const isElectron = typeof window !== 'undefined' && !!window.electronAPI?.isElectron;
  if (isInstalled || isElectron) {
    return null;
  }

  // Native Chromium / Android / Desktop install prompt available
  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center gap-1.5 rounded-xl bg-gradient-to-br from-[#0A66E5] to-[#2563EB] hover:brightness-105 text-white font-semibold shadow-[0_8px_18px_-6px_rgba(10,102,229,0.45),inset_0_1px_0_rgba(255,255,255,0.3)] transition-all cursor-pointer active:scale-[0.985] ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
        }`}
        aria-label="Install Expense Tracker app"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  // Guided install button for Android (when prompt isn't fired yet) or iOS Safari
  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`flex items-center gap-1.5 rounded-xl glass-subcard hover:bg-white/80 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 font-semibold transition-all cursor-pointer active:scale-[0.985] ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-1.5 text-xs'
        }`}
        aria-label="Install on mobile device"
      >
        <Smartphone className="w-3.5 h-3.5 text-[#0A66E5] dark:text-[#60A5FA]" />
        <span className="hidden sm:inline">{isIOS ? 'Install on iOS' : 'Android / APK'}</span>
        <span className="sm:hidden">Install</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 dark:bg-black/70 backdrop-blur-md p-4">
          <div className="w-full max-w-md rounded-[28px] glass-panel-elevated p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-sky-500/15 border border-sky-400/25 text-[#0A66E5] dark:text-[#60A5FA] flex items-center justify-center">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {isIOS ? 'Install on iPhone / iPad' : 'Install on Android'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Works 100% offline with local storage
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white/60 dark:hover:bg-white/10 cursor-pointer"
                aria-label="Close install guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="p-3.5 glass-subcard rounded-2xl text-xs text-slate-700 dark:text-slate-300 space-y-1.5">
                <p>1. Tap the <strong>Share</strong> button in Safari toolbar.</p>
                <p>2. Scroll down and tap <strong>Add to Home Screen</strong>.</p>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-slate-700 dark:text-slate-300">
                <div className="p-3.5 bg-sky-500/10 rounded-2xl border border-sky-400/25 space-y-1.5">
                  <p className="font-bold text-sky-900 dark:text-sky-200">Option 1: Install via Chrome</p>
                  <p className="text-sky-900/90 dark:text-sky-300/90 leading-relaxed">
                    1. Open the app URL in <strong>Google Chrome</strong> on your Android device.<br />
                    2. Tap the <strong>⋮ (3-dots)</strong> menu in the top-right corner.<br />
                    3. Tap <strong>Add to Home screen</strong> → <strong>Install</strong>.<br />
                    4. Expense Tracker launches offline from your home screen.
                  </p>
                </div>

                <div className="p-3.5 glass-subcard rounded-2xl space-y-1.5">
                  <p className="font-bold text-slate-900 dark:text-white">Option 2: Build Android .APK</p>
                  <p className="text-slate-600 dark:text-slate-400">
                    A Capacitor Android project is configured in this codebase. On a PC with Android Studio, run:
                  </p>
                  <pre className="bg-slate-900/90 dark:bg-black/60 text-sky-300 p-2.5 rounded-xl text-[11px] overflow-x-auto font-mono border border-white/10">
                    npm run android:sync{'\n'}npx cap open android
                  </pre>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] py-2 rounded-xl bg-gradient-to-br from-[#0A66E5] to-[#2563EB] hover:brightness-105 text-white text-xs font-bold shadow-[0_8px_18px_-6px_rgba(10,102,229,0.45),inset_0_1px_0_rgba(255,255,255,0.3)] cursor-pointer active:scale-[0.99]"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-[calc(4.5rem+var(--app-safe-bottom))] md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-2xl bg-amber-600/90 backdrop-blur-md border border-amber-300/35 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 flex-shrink-0" />
      <span>Offline Mode — Local storage active</span>
    </div>
  );
};
