import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { patchWorkbenchScript, themeWorkbenchScript } from '../workbench-resource.mjs';
import { escapeXml, isSupportedNodeVersion, renderLaunchAgentPlist } from '../install.mjs';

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
  assert.match(result.body, /background:"#181818"/);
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
