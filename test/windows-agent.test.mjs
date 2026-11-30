import assert from 'node:assert/strict';
import {copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {runFile, withInstallLock} from '../deployment.mjs';

test('Windows login startup, reinstall, pause, resume and uninstall', {skip: process.platform !== 'win32'}, async t => {
  const home = await mkdtemp(join(tmpdir(), "agy user's 本地-"));
  const env = {...process.env, USERPROFILE: home, APPDATA: join(home, 'Roaming'), AGY_APP_PATH: join(home, 'unused.exe')};
  const root = join(home, '.gemini', 'antigravity', 'agy-theme-pure');
  const installer = fileURLToPath(new URL('../install.mjs', import.meta.url));
  const command = (...args) => runFile(process.execPath, [installer, ...args], {env, windowsHide: true, timeout: 20000});
  t.after(async () => {
    await command('stop');
    await rm(home, {recursive: true, force: true});
  });
  await command('install');
  const programs = join(env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  const shortcut = join(programs, 'Antigravity (Pure).lnk'), login = join(programs, 'Startup', 'agy-theme-pure.lnk');
  for (const path of [shortcut, login]) assert.ok((await stat(path)).size > 0);
  assert.match((await command('status')).stdout, /后台服务状态：运行中/);
  const prefs = '{"locale":"en","time":2,"autoCheckUpdates":false}';
  await writeFile(join(root, 'preferences.json'), prefs);
  await command('install');
  await command('stop');
  assert.match((await command('status')).stdout, /后台服务状态：未运行/);
  await command('agent');
  assert.match((await command('status')).stdout, /后台服务状态：运行中/);
  // Double-click the installed wrapper from its own directory, without Node on PATH.
  const runtime = join(root, 'runtime', 'node-v' + process.versions.node + '-win-' + process.arch);
  await mkdir(runtime, {recursive: true});
  await copyFile(process.execPath, join(runtime, 'node.exe'));
  const system32 = join(process.env.SystemRoot, 'System32');
  const cleanEnv = Object.fromEntries(Object.entries(env).filter(([key]) => key.toLowerCase() !== 'path'));
  cleanEnv.Path = system32;
  await runFile(join(system32, 'cmd.exe'), ['/d', '/c', 'uninstall-windows.cmd'], {
    cwd: join(root, 'app'), env: cleanEnv, windowsHide: true, timeout: 20000
  });
  assert.ok((await stat(join(runtime, 'node.exe'))).isFile());
  assert.ok((await stat(join(root, 'agy-theme-pure.log'))).isFile());
  assert.equal(await readFile(join(root, 'preferences.json'), 'utf8'), prefs);
  for (const path of [shortcut, login, join(root, 'app'), join(root, 'runner.pid')])
    await assert.rejects(stat(path), {code: 'ENOENT'});
});

test('Windows installers cannot replace the same installation concurrently', {skip: process.platform !== 'win32'}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'agy-lock-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  await withInstallLock(() => assert.rejects(withInstallLock(assert.fail, root), {messageId: 'update.error.installLocked'}), root);
  assert.equal(await withInstallLock(() => 42, root), 42);
});
