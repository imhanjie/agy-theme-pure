import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, mkdir, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {normalizePreference} from '../preferences.mjs';
import {installFromSource, migratePreferences, runFile, withInstallLock} from '../deployment.mjs';
import {applyRelease, automaticUpdateChecks, checkRelease} from '../updater.mjs';

test('automatic checks run immediately and hourly, and stop when disabled', t => {
  t.mock.timers.enable({apis: ['setInterval']});
  let checks = 0;
  const enable = automaticUpdateChecks(() => checks++);
  enable(false);
  enable(true);
  enable(true);
  t.mock.timers.tick(3_599_999);
  assert.equal(checks, 1);
  t.mock.timers.tick(1);
  assert.equal(checks, 2);
  enable(false);
  t.mock.timers.tick(7_200_000);
  assert.equal(checks, 2);
  enable(true);
  assert.equal(checks, 3);
  enable(false);
});

test('release checks distinguish missing releases, rate limits and an older remote version', async () => {
  const respond = (body, status = 200) => async () => Response.json(body, {status});
  assert.equal((await checkRelease('1.0.0', respond({}, 404))).status, 'unpublished');
  await assert.rejects(checkRelease('1.0.0', respond({}, 403)), /403/);
  assert.equal((await checkRelease('1.10.0', respond({tag_name: 'v1.2.0'}))).status, 'current');
  await assert.rejects(checkRelease('1.0.0', respond({tag_name: 'v1.0.1', assets: []})), /SHA-256/);
});

test('install, verify a bundled release and upgrade in place without losing preferences', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'agy-update-test-'));
  t.after(() => rm(temp, {recursive: true, force: true}));
  const source = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
  const root = join(temp, 'plugin'), legacy = join(temp, 'legacy');
  await mkdir(legacy);
  await writeFile(join(legacy, 'language.json'), '{"locale":"en","palette":"sage","time":3}');
  await migratePreferences(root, legacy);
  await writeFile(join(legacy, 'language.json'), '{"time":4,"palette":"classic"}');
  await migratePreferences(root, legacy);
  await withInstallLock(() => installFromSource(source, root), root);
  const app = join(root, 'app'), pkgPath = join(app, 'package.json');
  const pkg = JSON.parse(await readFile(pkgPath, 'utf8'));
  const version = pkg.version;
  pkg.version = '0.0.0';
  await writeFile(pkgPath, JSON.stringify(pkg));
  await writeFile(join(app, 'obsolete'), 'old');

  const npm = process.env.npm_execpath;
  await runFile(npm ? process.execPath : 'npm', [...(npm ? [npm] : []), 'pack', '--ignore-scripts', '--cache', join(temp, 'cache'), '--pack-destination', temp], {cwd: source});
  const name = 'agy-theme-pure-' + version + '.tgz';
  const bytes = await readFile(join(temp, name));
  const asset = {name, size: bytes.length, digest: 'sha256:' + createHash('sha256').update(bytes).digest('hex')};
  const release = await checkRelease('0.0.0', async () => Response.json({tag_name: 'v' + version, assets: [asset]}));
  assert.equal(release.status, 'available');
  const download = async url => {
    assert.equal(url, 'https://github.com/imhanjie/agy-theme-pure/releases/download/v' + version + '/' + name);
    return new Response(bytes);
  };
  await assert.rejects(applyRelease(root, {...release, digest: 'sha256:' + '0'.repeat(64)}, download), /SHA-256/);
  await assert.rejects(applyRelease(root, release, async () => { throw Error('interrupted'); }), /interrupted/);
  await assert.rejects(applyRelease(root, {...release, version: '100.0.0'}, download), /更新包名称或版本不匹配/);
  assert.equal(JSON.parse(await readFile(pkgPath)).version, '0.0.0');
  assert.equal(await readFile(join(app, 'obsolete'), 'utf8'), 'old');

  await applyRelease(root, release, download);
  assert.equal(JSON.parse(await readFile(pkgPath)).version, version);
  assert.deepEqual((await readdir(root)).sort(), ['app', 'preferences.json']);
  assert.deepEqual(JSON.parse(await readFile(join(root, 'preferences.json'), 'utf8')), normalizePreference({palette: 'sage', time: 3}));
  await assert.rejects(readFile(join(app, 'obsolete')), {code: 'ENOENT'});
  await assert.rejects(applyRelease(root, release, download), /安装版本已经变化/);
  const {stdout} = await runFile(process.execPath, [join(app, 'theme.mjs'), '--help'], {cwd: temp});
  assert.match(stdout, /no-launch/);
});
