import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {normalizePreference} from '../preferences.mjs';
import palettes from '../palettes.json' with {type: 'json'};
import { spinnerIds, spinnerOptions, spinners, spinnerStyles } from '../spinners.mjs';
import { patchWorkbenchScript, themeWorkbenchResource, themeWorkbenchScript } from '../workbench-resource.mjs';
import { escapeXml, isSupportedNodeVersion, renderLaunchAgentPlist } from '../install.mjs';
import { isWorkbenchPage, samePath } from '../platform.mjs';

test('workbench discovery accepts 2.40 HTTP and legacy HTTPS on the active local debugger', () => {
  const page = {
    type: 'page', url: 'http://127.0.0.1:51685/',
    webSocketDebuggerUrl: 'ws://127.0.0.1:51682/devtools/page/example'
  };
  const matches = overrides => isWorkbenchPage({...page, ...overrides}, 51682);
  assert.equal(matches({}), true);
  assert.equal(matches({url: 'http://127.0.0.1:51685/c/abc-123?project=example'}), true);
  assert.equal(matches({url: 'http://127.0.0.1:51685/c/abc+xyz'}), true);
  assert.equal(matches({url: 'https://127.0.0.1:51685/', webSocketDebuggerUrl: 'ws://localhost:51682/devtools/page/example'}), true);
  assert.equal(matches({type: 'worker'}), false);
  for (const url of ['', 'about:blank', 'data:text/html,', 'http://127.0.0.1/', 'http://127.0.0.1:51685/preview',
    'http://127.0.0.1:51685/plugins-preview', 'http://127.0.0.1:51685/terminal-standalone', 'http://127.0.0.1:51685/artifact',
    'http://127.0.0.1.example.org:51685/', 'https://example.org/', 'http://user@127.0.0.1:51685/']) {
    assert.equal(matches({url}), false, url);
  }
  for (const webSocketDebuggerUrl of [undefined, 'invalid', 'ws://127.0.0.1:51685/', 'ws://example.org:51682/', 'http://localhost:51682/']) {
    assert.equal(matches({webSocketDebuggerUrl}), false, webSocketDebuggerUrl);
  }
});

test('2.40 workbench routes keep the same target when switching away from chat', () => {
  const page = {type: 'page', webSocketDebuggerUrl: 'ws://127.0.0.1:51682/devtools/page/example'};
  for (const path of [
    '/?settingsOpen=true', '/c/first+second', '/battle/abc', '/forked/source/destination',
    '/view/project', '/view/project/sub/path', '/settings', '/settings-standalone', '/history',
    '/feeds', '/chatski-connect', '/sidecars', '/sidecars/triggers/abc', '/plugins/installed',
    '/customizations', '/customizations/marketplaces/example/plugins/tool', '/customizations/sidecars/abc'
  ]) {
    const url = 'http://127.0.0.1:51685' + path;
    assert.equal(isWorkbenchPage({...page, url}, 51682), true, path);
  }
});

test('preferences require no language and ignore retired options from older installs', () => {
  assert.deepEqual(normalizePreference({time: 9}), {
    enabled: true, palette: 'classic', spinner: 'orb', smoothing: true, composerGlow: true, showContextUsage: true, showGeminiQuota: true, quotaStyle: 'ticks', audioVisualizer: false, autoCheckUpdates: true, time: 9
  });
  const existing = {enabled: false, palette: 'sage', spinner: 'helix', time: 9};
  assert.deepEqual(normalizePreference({...existing, locale: 'ja', translationEnabled: false}), normalizePreference(existing));
  assert.equal(normalizePreference({...existing, enabled: 'false'}), null);
});

test('appearance defaults and switches are validated', () => {
  const classic = {enabled: true, palette: 'classic', spinner: 'orb', smoothing: false, composerGlow: false, audioVisualizer: false, autoCheckUpdates: true, time: 10};
  assert.deepEqual(normalizePreference(classic), {...classic, showContextUsage: true, showGeminiQuota: true, quotaStyle: 'ticks'});
  assert.deepEqual(normalizePreference({...classic, showContextUsage: false}), {...classic, showContextUsage: false, showGeminiQuota: true, quotaStyle: 'ticks'});
  assert.deepEqual(normalizePreference({...classic, showGeminiQuota: false}), {...classic, showContextUsage: true, showGeminiQuota: false, quotaStyle: 'ticks'});
  assert.deepEqual(normalizePreference({...classic, showOverviewUsage: false}), normalizePreference(classic));
  assert.equal(normalizePreference({...classic, showGeminiQuota: 'false'}), null);
  assert.equal(normalizePreference({...classic, showContextUsage: 'false'}), null);
  assert.equal(normalizePreference({...classic, autoCheckUpdates: false}).autoCheckUpdates, false);
  assert.equal(normalizePreference({...classic, autoCheckUpdates: 'false'}), null);
  assert.equal(normalizePreference({...classic, composerGlow: 'false'}), null);
  assert.equal(normalizePreference({...classic, smoothing: 'false'}), null);
  assert.equal(normalizePreference({...classic, palette: 'unknown'}), null);
  assert.equal(normalizePreference({...classic, palette: 'sage'}).palette, 'sage');
  assert.equal(normalizePreference({...classic, spinner: 'unknown'}), null);
  assert.equal(normalizePreference({...classic, spinner: 'helix'}).spinner, 'helix');
});

test('quota progress defaults to ticks and preserves the selected style when hidden', () => {
  const pref = {time: 1};
  assert.equal(normalizePreference(pref).quotaStyle, 'ticks');
  const hidden = normalizePreference({...pref, showGeminiQuota: false, quotaStyle: 'line'});
  assert.equal(normalizePreference({...hidden, showGeminiQuota: true}).quotaStyle, 'line');
  for (const quotaStyle of ['unknown', false, null])
    assert.equal(normalizePreference({...pref, quotaStyle}), null);
});

test('spinner catalog includes the default orb and all 18 unicode-animations styles', () => {
  assert.equal(spinnerIds[0], 'orb');
  assert.equal(spinnerIds.length, 19);
  const css = spinnerStyles();
  // Adding an animation should not add workbench selector matches to every render.
  assert.doesNotMatch(css, /:has\(|\[data-testid/);
  const options = spinnerOptions();
  for (const id of spinnerIds) {
    assert.ok(options[id]?.label);
    assert.equal(typeof options[id].label, 'string');
    if (id === 'orb') continue;
    const spec = spinners[id];
    assert.equal(spec.type, 'unicode');
    assert.ok(Array.isArray(spec.frames) && spec.frames.length >= 4);
    assert.ok(Number.isInteger(spec.interval) && spec.interval > 0);
    assert.match(css, new RegExp(`@keyframes agy-spinner-${id}\\b`));
    const animation = `agy-spinner-${id} ${spec.frames.length * spec.interval}ms steps(1, end) infinite`;
    assert.ok(css.includes(`html[data-agy-spinner="${id}"] { --agy-spinner-frame: ${JSON.stringify(spec.frames[0])}; --agy-spinner-animation: ${animation}; }`));
    assert.match(css, new RegExp(`data-spinner="${id}"`));
  }
});

test('renderer migrates appearance settings and leaves the native language untouched', async () => {
  const source = await readFile(new URL('../settings.js', import.meta.url), 'utf8');
  const root = {lang: 'ja', dataset: {}, toggleAttribute() {}, removeAttribute() {}};
  const window = {addEventListener() {}, removeEventListener() {}};
  const document = {documentElement: root, body: {}, querySelector: () => null};
  const store = new Map([['agy-pure:display-language', JSON.stringify({locale: 'en', time: 8, palette: 'sage'})]]);
  const storage = {getItem: key => store.get(key), setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key)};
  const mount = new Function('window', 'document', 'localStorage', 'MutationObserver', 'cancelAnimationFrame',
    source + '\nreturn mountWorkbench;')(window, document, storage, class { observe() {} disconnect() {} }, () => {});
  mount(normalizePreference({time: 0}), 'test', normalizePreference, palettes, spinnerOptions(), '1.0.0');
  assert.equal(root.dataset.agyPalette, 'sage');
  assert.equal(store.has('agy-pure:display-language'), false);
  assert.deepEqual(JSON.parse(store.get('agy-pure:preferences')), normalizePreference({time: 8, palette: 'sage'}));
  assert.equal(root.lang, 'ja');
  window.__agyPureSettings.sync({enabled: false, time: 9});
  window.__agyPureSettings.remove();
  assert.equal(root.lang, 'ja');
});

test('patchWorkbenchScript changes the dark preset without altering native menu labels', () => {
  const sample = [
    'const dlc={background:"#070708",foreground:"#FFFFFF",primary:"#2F71E3"};',
    'n=elc[k].includes(j0[k]??"")?Ilc(b,k):b??{};$lc(h,a,p,n);',
    'function ogb(a,b,c="cmi"){return a.map((d,f)=>{f=d.id||`${c}-${f}`;d.onClick&&b.set(f,d.onClick);var g={id:f,label:d.label,type:d.type};return g;})}'
  ].join('\n');

  const result = patchWorkbenchScript(sample);
  assert.equal(result.darkPresetPatched, true);
  assert.match(result.body, /get background\(\)/);
  assert.ok(result.body.endsWith(sample.slice(sample.indexOf('function ogb'))));
  const original = sample + '\nalign:"end",offset:6,"data-testid":"permissions-menu"';
  const disabled = patchWorkbenchScript(original, 'classic', palettes, false);
  assert.equal(disabled.darkPresetPatched, false);
  assert.equal(disabled.body, original);
  assert.equal(themeWorkbenchScript(sample), result.body);
});

test('disabled themes pass through the original workbench response without reading it', async () => {
  const commands = [];
  const url = 'http://127.0.0.1/main.js';
  await themeWorkbenchResource(async method => commands.push(method),
    {requestId: '1', request: {url, method: 'GET'}, responseStatusCode: 200},
    url, assert.fail, 'classic', palettes, false);
  assert.deepEqual(commands, ['Fetch.continueRequest']);
});

test('isSupportedNodeVersion enforces Node >= 20.19', () => {
  assert.equal(isSupportedNodeVersion('20.18.9', 'darwin'), false);
  assert.equal(isSupportedNodeVersion('18.20.0', 'darwin'), false);
  assert.equal(isSupportedNodeVersion('20.19.0', 'darwin'), true);
  assert.equal(isSupportedNodeVersion('20.20.2', 'darwin'), true);
  assert.equal(isSupportedNodeVersion('22.0.0', 'darwin'), true);
});

test('Windows supports the bundled SQLite reader from Node 22.13', () => {
  assert.equal(isSupportedNodeVersion('22.12.0', 'win32'), false);
  assert.equal(isSupportedNodeVersion('22.13.0', 'win32'), true);
});

test('samePath compares Windows paths case-insensitively and preserves case on macOS', () => {
  assert.equal(samePath('c:\\Users\\Alice\\app\\theme.mjs', 'C:\\users\\alice\\app\\theme.mjs', 'win32'), true);
  assert.equal(samePath('C:/Users/Alice/app/./theme.mjs', 'C:\\Users\\Alice\\app\\theme.mjs', 'win32'), true);
  assert.equal(samePath('C:\\Users\\Alice\\app', 'C:\\Users\\Alice\\other', 'win32'), false);
  assert.equal(samePath('/Users/Alice/app', '/Users/alice/app', 'darwin'), false);
  assert.equal(samePath('/Users/Alice/app/', '/Users/Alice/./app', 'darwin'), true);
  assert.equal(samePath('', '/Users/Alice/app', 'darwin'), false);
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
    [{__agyPureSettings: {paletteCanvas: palettes.claude.colors.canvas}}, 'light', '#f9f9f7'],
    [{__agyPureSettings: {paletteCanvas: palettes.sage.colors.canvas}}, 'light', '#f3f8f1'],
    [{__agyPureSettings: {paletteCanvas: palettes.sage.colors.canvas}}, 'dark', '#142019']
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

test('2.40.0 applies default backgrounds only through the verified preset helper', () => {
  const helper = 'function B_(a,b){return F3c[a].includes(b??"")}';
  const apply = 'p=B_(l,o_[l])?u4c(b,l):b??{};L4c(h,k,r,p);';
  const source = [
    'const D3c={background:"#FFFFFF",foreground:"#0A0A0C",primary:"#2F75C3"},E3c={background:"#070708",foreground:"#FFFFFF",primary:"#2F71E3"};',
    helper, 'let p,h,k,r;', apply
  ].join('\n');
  const patched = patchWorkbenchScript(source, 'sage');
  assert.equal(patched.darkPresetPatched, true);
  const render = new Function('F3c', 'o_', 'l', 'b', 'u4c', 'L4c', patched.body);
  for (const [mode, preset, override, expected] of [
    ['light', undefined, {}, '#f3f8f1'],
    ['dark', 'Default Dark', {}, '#142019'],
    ['dark', 'Default Dark', {background: '#123456'}, '#123456'],
    ['dark', 'Legacy Dark', {}, undefined]
  ]) {
    let applied;
    render({[mode]: ['', 'Default Dark']}, {[mode]: preset}, mode, override, value => value,
      (_host, _key, _variant, values) => { applied = values; });
    assert.equal(applied.background, expected);
  }
  for (const unknown of [source.replace(helper, ''), source.replace('function B_', 'function C_'), source + apply, source + helper]) {
    assert.equal(patchWorkbenchScript(unknown).body, unknown);
  }
});

test('navigator scroll coordinates match the themed pitch for both turns and groups', () => {
  const source = 'var c=0,d=0,f=0,g=false;for(let h of items)a=h.kind==="dot"?11:17,g||(d=c,f=a,g=h.kind==="dot"&&h.index===index),c+=a;return{contentHeight:c,itemTop:d,itemHeight:f}';
  const measure = new Function('document', 'getComputedStyle', 'items', 'index', 'a', patchWorkbenchScript(source).body);
  const rows = Array.from({length:120}, (_, index) => ({kind:index % 2 ? 'dot' : 'bar', index}));
  const run = spacing => measure({documentElement:{}}, () => ({getPropertyValue:() => spacing}), rows, 119);
  assert.deepEqual(run('10px'), {contentHeight:1200,itemTop:1190,itemHeight:10});
  assert.deepEqual(run(''), {contentHeight:1680,itemTop:1669,itemHeight:11});
});
