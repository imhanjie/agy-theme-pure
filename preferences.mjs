import {spawnSync} from 'node:child_process';
import {powershell, windows} from './platform.mjs';
import palettes from './palettes.json' with {type: 'json'};

function preferredLanguages() {
  if (windows) {
    const result = spawnSync(powershell, ['-NoProfile', '-NonInteractive', '-Command', '(Get-UICulture).Name'],
      {encoding: 'utf8', timeout: 2000, windowsHide: true});
    return result.stdout?.trim() || Intl.DateTimeFormat().resolvedOptions().locale;
  }
  return spawnSync('/usr/bin/defaults', ['read', '-g', 'AppleLanguages'], {encoding: 'utf8', timeout: 2000}).stdout;
}

export function systemDefaultLocale(preferred = preferredLanguages()) {
  const first = preferred?.match(/^\s*\(\s*"?([\w-]+)/)?.[1] ?? preferred ?? '';
  const [language, ...parts] = first.toLowerCase().split(/[-_]/);
  if (language === 'ja' || language === 'ko') return language;
  if (!['zh', 'yue', 'cmn'].includes(language)) return 'en';
  if (parts.includes('hans')) return 'zh-CN';
  if (parts.includes('hant') || parts.some(part => ['tw', 'hk', 'mo'].includes(part))) return 'zh-TW';
  return language === 'yue' ? 'zh-TW' : 'zh-CN';
}

// This function is also embedded in the renderer. Older files contain only locale and time.
export function normalizePreference(value, catalog = palettes) {
  if (!value || !['zh-CN', 'zh-TW', 'en', 'ja', 'ko'].includes(value.locale) ||
      !Number.isSafeInteger(value.time) || value.time < 0) return null;
  const validSpinners = [
    'orb', 'braille', 'braillewave', 'dna', 'scan', 'rain', 'scanline', 'pulse',
    'snake', 'sparkle', 'cascade', 'columns', 'orbit', 'breathe', 'waverows',
    'checkerboard', 'helix', 'fillsweep', 'diagswipe'
  ];
  const {enabled = true, translationEnabled = true, palette = 'classic', spinner = 'orb', smoothing = true, composerGlow = true, showContextUsage = true, showGeminiQuota = true, quotaStyle = 'ticks', audioVisualizer = false, autoCheckUpdates = true} = value;
  if (typeof enabled !== 'boolean' || typeof translationEnabled !== 'boolean' ||
      typeof palette !== 'string' || !Object.hasOwn(catalog, palette) ||
      typeof spinner !== 'string' || !validSpinners.includes(spinner) ||
      typeof smoothing !== 'boolean' || typeof composerGlow !== 'boolean' ||
      typeof showContextUsage !== 'boolean' || typeof showGeminiQuota !== 'boolean' ||
      !['ticks', 'line'].includes(quotaStyle) ||
      typeof audioVisualizer !== 'boolean' || typeof autoCheckUpdates !== 'boolean') return null;
  // Migrate an explicitly disabled translator to the original English interface.
  return {locale: translationEnabled ? value.locale : 'en', enabled, palette, spinner, smoothing, composerGlow, showContextUsage, showGeminiQuota, quotaStyle, audioVisualizer, autoCheckUpdates, time: value.time};
}
