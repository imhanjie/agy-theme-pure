import palettes from './palettes.json' with {type: 'json'};

// This function is also embedded in the renderer. Ignore obsolete fields in saved preferences.
export function normalizePreference(value, catalog = palettes) {
  if (!value || !Number.isSafeInteger(value.time) || value.time < 0) return null;
  const validSpinners = [
    'orb', 'braille', 'braillewave', 'dna', 'scan', 'rain', 'scanline', 'pulse',
    'snake', 'sparkle', 'cascade', 'columns', 'orbit', 'breathe', 'waverows',
    'checkerboard', 'helix', 'fillsweep', 'diagswipe'
  ];
  const {enabled = true, palette = 'classic', spinner = 'orb', smoothing = true, composerGlow = true, showContextUsage = true, showGeminiQuota = true, quotaStyle = 'ticks', audioVisualizer = false, autoCheckUpdates = true} = value;
  if (typeof enabled !== 'boolean' ||
      typeof palette !== 'string' || !Object.hasOwn(catalog, palette) ||
      typeof spinner !== 'string' || !validSpinners.includes(spinner) ||
      typeof smoothing !== 'boolean' || typeof composerGlow !== 'boolean' ||
      typeof showContextUsage !== 'boolean' || typeof showGeminiQuota !== 'boolean' ||
      !['ticks', 'line'].includes(quotaStyle) ||
      typeof audioVisualizer !== 'boolean' || typeof autoCheckUpdates !== 'boolean') return null;
  return {enabled, palette, spinner, smoothing, composerGlow, showContextUsage, showGeminiQuota, quotaStyle, audioVisualizer, autoCheckUpdates, time: value.time};
}
