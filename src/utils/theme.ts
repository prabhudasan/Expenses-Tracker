import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { AppMode, ThemePreference } from '../types/index.ts';

export function resolveEffectiveTheme(preference?: ThemePreference): 'light' | 'dark' {
  return preference === 'dark' ? 'dark' : 'light';
}

export function resolveThemeColorMeta(
  effective: 'light' | 'dark',
  appMode: AppMode = 'personal'
): string {
  if (appMode === 'official') {
    return effective === 'dark' ? '#090D0F' : '#0F766E';
  }
  return effective === 'dark' ? '#090E1A' : '#0A66E5';
}

export function applyThemeToDocument(
  preference?: ThemePreference,
  appMode: AppMode = 'personal'
): 'light' | 'dark' {
  const effective = resolveEffectiveTheme(preference);
  const resolvedMode: AppMode = appMode === 'official' ? 'official' : 'personal';

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    if (effective === 'dark') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }

    root.classList.toggle('mode-official', resolvedMode === 'official');
    root.setAttribute('data-app-mode', resolvedMode);

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', resolveThemeColorMeta(effective, resolvedMode));
    }
  }

  try {
    if (typeof window !== 'undefined' && Capacitor.isNativePlatform()) {
      SystemBars.setStyle({
        style: effective === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
      }).catch(() => {
        // Ignore on unsupported environments
      });
    }
  } catch {
    // Ignore when Capacitor bridge is not active (web/node test)
  }

  return effective;
}
