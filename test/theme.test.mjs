import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { normalizePreference, systemDefaultLocale } from '../preferences.mjs';
import palettes from '../palettes.json' with {type: 'json'};
import { patchWorkbenchScript, themeWorkbenchScript } from '../workbench-resource.mjs';
import { escapeXml, isSupportedNodeVersion, renderLaunchAgentPlist } from '../install.mjs';

test('first launch uses only the first macOS language, with English as the fallback', () => {
  for (const language of ['zh', 'zh-Hans-CN', 'zh-Hans-TW', 'zh-CN', 'yue-Hans']) {
    assert.equal(systemDefaultLocale(`(\n  "${language}",\n  "en-US"\n)`), 'zh-CN');
  }
  for (const language of ['zh-Hant', 'zh-Hant-CN', 'zh_HK', 'zh-TW', 'zh-MO', 'yue-Hant-HK', 'cmn-Hant-TW']) {
    assert.equal(systemDefaultLocale(`("${language}", "en-US")`), 'zh-TW');
  }
  for (const [language, locale] of [['ja', 'ja'], ['ja-JP', 'ja'], ['ko_KR', 'ko'], ['ko', 'ko']]) {
    assert.equal(systemDefaultLocale(`("${language}", en)`), locale);
    assert.equal(normalizePreference({locale, time: 9}).locale, locale);
  }
  for (const languages of ['(en, "zh-Hans")', '("fr-CA", "zh-Hant")', '()', '', null]) {
    assert.equal(systemDefaultLocale(languages), 'en');
  }
});

test('legacy preferences keep the language and use the current appearance defaults', () => {
  assert.deepEqual(normalizePreference({locale: 'en', time: 9}), {
    locale: 'en', palette: 'classic', smoothing: true, showContextUsage: true, showGeminiQuota: true, showOverviewUsage: true, audioVisualizer: false, time: 9
  });
  assert.equal(normalizePreference({locale: 'zh-TW', time: 9}).locale, 'zh-TW');
  const classic = {locale: 'zh-CN', palette: 'classic', smoothing: false, audioVisualizer: false, time: 10};
  assert.deepEqual(normalizePreference(classic), {...classic, showContextUsage: true, showGeminiQuota: true, showOverviewUsage: true});
  assert.deepEqual(normalizePreference({...classic, showContextUsage: false}), {...classic, showContextUsage: false, showGeminiQuota: true, showOverviewUsage: true});
  assert.deepEqual(normalizePreference({...classic, showGeminiQuota: false}), {...classic, showContextUsage: true, showGeminiQuota: false, showOverviewUsage: true});
  assert.equal(normalizePreference({...classic, showOverviewUsage: false}).showOverviewUsage, false);
  assert.equal(normalizePreference({...classic, showOverviewUsage: 'false'}), null);
  assert.equal(normalizePreference({...classic, showGeminiQuota: 'false'}), null);
  assert.equal(normalizePreference({...classic, showContextUsage: 'false'}), null);
  assert.equal(normalizePreference({...classic, smoothing: 'false'}), null);
  assert.equal(normalizePreference({...classic, palette: 'unknown'}), null);
  assert.equal(normalizePreference({...classic, palette: 'sage'}).palette, 'sage');
});

test('zh-CN.json is valid JSON with expected top-level sections', async () => {
  const raw = await readFile(new URL('../zh-CN.json', import.meta.url), 'utf8');
  const catalog = JSON.parse(raw);
  const expectedSections = [
    'archiveNotification',
    'mentionCategories',
    'systemCommandDescriptions',
    'queuedMessages',
    'feedbackConfirmation',
    'overview',
    'review',
    'ui',
    'settings',
    'tools',
    'approval',
    'menu',
    'hints'
  ];
  for (const section of expectedSections) {
    assert.ok(catalog[section] && typeof catalog[section] === 'object', `missing section: ${section}`);
    assert.ok(Object.keys(catalog[section]).length > 0, `empty section: ${section}`);
  }
});

test('patchWorkbenchScript patches dark preset and native menu serializer once', () => {
  const sample = [
    'const dlc={background:"#070708",foreground:"#FFFFFF",primary:"#2F71E3"};',
    'n=elc[k].includes(j0[k]??"")?Ilc(b,k):b??{};$lc(h,a,p,n);',
    'function ogb(a,b,c="cmi"){return a.map((d,f)=>{f=d.id||`${c}-${f}`;d.onClick&&b.set(f,d.onClick);var g={id:f,label:d.label,type:d.type};return g;})}'
  ].join('\n');

  const result = patchWorkbenchScript(sample);
  assert.equal(result.darkPresetPatched, true);
  assert.equal(result.menuPatched, true);
  assert.match(result.body, /get background\(\)/);
  assert.match(result.body, /__agyPureLanguage\?\.menuLabel\(d\.id,d\.label\)\?\?d\.label/);
  assert.equal(themeWorkbenchScript(sample), result.body);
});

test('patchWorkbenchScript leaves unmatched or duplicated fragments untouched', () => {
  const unmatched = 'console.log("other version");';
  const res1 = patchWorkbenchScript(unmatched);
  assert.equal(res1.darkPresetPatched, false);
  assert.equal(res1.menuPatched, false);
  assert.equal(res1.body, unmatched);

  const dupSerializer =
    'function ogb(a,b,c="cmi"){return a.map((d,f)=>{f=d.id||`${c}-${f}`;d.onClick&&b.set(f,d.onClick);var g={id:f,label:d.label,';
  const res2 = patchWorkbenchScript(dupSerializer + dupSerializer);
  assert.equal(res2.menuPatched, false);
  assert.equal(res2.body, dupSerializer + dupSerializer);
});

test('isSupportedNodeVersion enforces Node >= 20.19', () => {
  assert.equal(isSupportedNodeVersion('20.18.9'), false);
  assert.equal(isSupportedNodeVersion('18.20.0'), false);
  assert.equal(isSupportedNodeVersion('20.19.0'), true);
  assert.equal(isSupportedNodeVersion('20.20.2'), true);
  assert.equal(isSupportedNodeVersion('22.0.0'), true);
});

test('renderLaunchAgentPlist escapes XML characters safely', () => {
  assert.equal(escapeXml(`a&b<c>"d"'e'`), 'a&amp;b&lt;c&gt;&quot;d&quot;&apos;e&apos;');
  const plist = renderLaunchAgentPlist({
    label: 'com.test.agent',
    nodePath: '/usr/local/bin/node',
    scriptPath: '/tmp/a&b/theme.mjs',
    workingDirectory: '/tmp/a&b',
    logPath: '/tmp/log<1>.txt'
  });
  assert.match(plist, /<string>com\.test\.agent<\/string>/);
  assert.match(plist, /<string>\/tmp\/a&amp;b\/theme\.mjs<\/string>/);
  assert.match(plist, /<string>--no-launch<\/string>/);
  assert.match(plist, /<string>--no-watch<\/string>/);
  assert.match(plist, /<string>\/tmp\/log&lt;1&gt;\.txt<\/string>/);
});

test('2.36.0 keeps the light and dark pickers and applied backgrounds in sync', () => {
  const seed = 'Czc={background:"#070708",foreground:"#FFFFFF",primary:"#2F71E3"}';
  const apply = 'p=E0[l].includes(G0[l]??"")?iAc(b,l):b??{};zAc(h,k,r,p);';
  const lightSeed = 'Bzc={background:"#FFFFFF",foreground:"#0A0A0C",primary:"#2F75C3"}';
  const bundle = `const ${lightSeed},${seed}; let p; ${apply} return l === 'dark' ? Czc.background : Bzc.background;`;
  const patched = patchWorkbenchScript(bundle, 'claude');
  assert.equal(patched.darkPresetPatched, true);
  const render = new Function('E0', 'G0', 'l', 'b', 'iAc', 'zAc', 'h', 'k', 'r', patched.body);
  for (const [mode, selected, custom, expected] of [
    ['dark', 'default', {}, '#0b0b0b'],
    ['dark', 'default', { background: '#456789' }, '#456789'],
    ['light', 'default', {}, '#f9f9f7'],
    ['light', 'default', { background: '#345678' }, '#345678'],
    ['light', 'custom', {}, undefined],
    ['dark', 'custom', {}, undefined]
  ]) {
    let applied;
    const picker = render({ [mode]: ['default'] }, { [mode]: selected }, mode, custom,
      value => value, (_host, _key, _variant, values) => { applied = values; });
    assert.equal(picker, mode === 'dark' ? '#0b0b0b' : '#f9f9f7');
    assert.equal(applied.background, expected);
  }
  const classicBundle = patchWorkbenchScript(bundle).body;
  const classicRender = new Function('globalThis', 'E0', 'G0', 'l', 'b', 'iAc', 'zAc', 'h', 'k', 'r', classicBundle);
  for (const [runtime, mode, expected] of [
    [{}, 'dark', '#181818'],
    [{}, 'light', '#ffffff'],
    [{__agyPureLanguage: {paletteCanvas: palettes.claude.colors.canvas}}, 'light', '#f9f9f7'],
    [{__agyPureLanguage: {paletteCanvas: palettes.sage.colors.canvas}}, 'light', '#f3f8f1'],
    [{__agyPureLanguage: {paletteCanvas: palettes.sage.colors.canvas}}, 'dark', '#142019']
  ]) {
    let applied;
    const picker = classicRender(runtime, {[mode]: ['default']}, {[mode]: 'default'}, mode, {},
      value => value, (_host, _key, _variant, values) => { applied = values; });
    assert.equal(picker, expected);
    assert.equal(applied.background, expected);
  }
  for (const ambiguous of [bundle + apply, bundle + seed, seed, apply]) {
    assert.equal(patchWorkbenchScript(ambiguous).body, ambiguous);
  }
});

test('2.36.0 native menu keeps action IDs and falls back to the original label', () => {
  const src = 'function Yjb(a,b,c="cmi"){return a.map((d,f)=>{f=d.id||`${c}-${f}`;d.onClick&&b.set(f,d.onClick);var g={id:f,label:d.label,type:d.type};return g})}';
  const patched = patchWorkbenchScript(src);
  assert.equal(patched.menuPatched, true);
  const makeMenu = new Function('globalThis', patched.body + ';return Yjb;');
  const item = {label:'Copy Project Name', onClick() {}};
  for (const [runtime, label] of [[{}, item.label], [{__agyPureLanguage:{menuLabel:()=>'复制项目名称'}}, '复制项目名称']]) {
    const handlers = new Map();
    const [entry] = makeMenu(runtime)([item], handlers);
    assert.equal(entry.label, label);
    assert.equal(handlers.get(entry.id), item.onClick);
  }
});
