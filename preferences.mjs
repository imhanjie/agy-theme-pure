import {spawnSync} from 'node:child_process';
import palettes from './palettes.json' with {type: 'json'};

// Read the first macOS UI language, independently of the shell or LaunchAgent's locale.
export function systemDefaultLocale(appleLanguages = spawnSync('/usr/bin/defaults', ['read', '-g', 'AppleLanguages'], {
  encoding: 'utf8', timeout: 2000
}).stdout) {
  const first = appleLanguages?.match(/^\s*\(\s*"?([\w-]+)/)?.[1] ?? '';
  return /^(zh|yue|cmn)(?:[-_]|$)/i.test(first) ? 'zh-CN' : 'en';
}

// This function is also embedded in the renderer. Older files contain only locale and time.
export function normalizePreference(value, catalog = palettes) {
  if (!value || !['zh-CN', 'en'].includes(value.locale) ||
      !Number.isSafeInteger(value.time) || value.time < 0) return null;
  const {palette = 'classic', smoothing = true, showContextUsage = true, showGeminiQuota = true, showOverviewUsage = true, audioVisualizer = false} = value;
  if (typeof palette !== 'string' || !Object.hasOwn(catalog, palette) || typeof smoothing !== 'boolean' ||
      typeof showContextUsage !== 'boolean' || typeof showGeminiQuota !== 'boolean' || typeof showOverviewUsage !== 'boolean' || typeof audioVisualizer !== 'boolean') return null;
  return {locale: value.locale, palette, smoothing, showContextUsage, showGeminiQuota, showOverviewUsage, audioVisualizer, time: value.time};
}
