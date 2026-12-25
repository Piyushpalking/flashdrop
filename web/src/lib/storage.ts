import type { AppSettings, HistoryEntry, ThemePreference } from '../types';
import { detectDevice } from '../utils';

const SETTINGS_KEY = 'flashdrop_settings_v1';
const HISTORY_KEY = 'flashdrop_history_v1';
const THEME_KEY = 'color-scheme';
const MAX_HISTORY = 200;

export function getDefaultSettings(): AppSettings {
  const detected = detectDevice();
  return {
    deviceName: detected.name,
    deviceType: detected.type,
    transferMode: 'auto',
    chunkSizeKb: 256,
    autoAccept: true,
    verifyChecksum: false,
    e2eePassphrase: '',
    receiveOnly: false,
    incognito: false,
    soundEnabled: true,
    customServerUrl: '',
    dropTtlSec: 3600,
    dropMaxDownloads: 0,
    dropPin: '',
  };
}

export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...defaults,
      ...parsed,
      chunkSizeKb: ([64, 128, 256, 512] as const).includes(parsed.chunkSizeKb as 256)
        ? (parsed.chunkSizeKb as 64 | 128 | 256 | 512)
        : 256,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(entries: HistoryEntry[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, MAX_HISTORY)));
  } catch {
    // Ignore storage errors
  }
}

export function loadThemePreference(): ThemePreference {
  try {
    const val = localStorage.getItem(THEME_KEY);
    if (val === 'light' || val === 'dark') return val;
  } catch {
    // Ignore
  }
  return 'system';
}

export function applyThemePreference(pref: ThemePreference): void {
  const meta = document.querySelector('meta[name="color-scheme"]');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved = pref === 'system' ? (prefersDark ? 'dark' : 'light') : pref;

  if (meta) {
    meta.setAttribute('content', pref === 'system' ? 'light dark' : pref);
  }
  document.documentElement.classList.toggle('dark', resolved === 'dark');

  try {
    if (pref === 'system') {
      localStorage.removeItem(THEME_KEY);
    } else {
      localStorage.setItem(THEME_KEY, pref);
    }
  } catch {
    // Ignore storage errors
  }
}
