import {windows, appData, listenPipe, samePath} from './platform.mjs';
// Installed code and user settings have separate lifetimes.
import {normalizePreference} from './preferences.mjs';
import {copyFile, cp, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

export const runFile = promisify(execFile);
export const installRoot = join(homedir(), '.gemini', 'antigravity', 'agy-theme-pure');
export const appDir = join(installRoot, 'app');
export const preferencesPath = join(installRoot, 'preferences.json');
export const legacyDir = windows ? join(appData, 'agy-theme-pure') : join(homedir(), 'Library', 'Application Support', 'agy-theme-pure');

export async function migratePreferences(root = installRoot, legacy = legacyDir) {
  await mkdir(root, {recursive: true, mode: 0o700});
  try {
    // Older installs stored all appearance options in this file.
    const saved = normalizePreference(JSON.parse(await readFile(join(legacy, 'language.json'), 'utf8')));
    if (saved) await writeFile(join(root, 'preferences.json'), JSON.stringify(saved), {flag: 'wx', mode: 0o600});
  } catch (error) {
    if (!(error instanceof SyntaxError) && !['ENOENT', 'EEXIST'].includes(error.code)) throw error;
  }
}

// shlock acquires the lock atomically and detects stale owners on macOS.
export async function withInstallLock(operation, root = installRoot) {
  await mkdir(root, {recursive: true, mode: 0o700});
  if (windows) {
    let release;
    try { release = await listenPipe(root, 'install', socket => socket.destroy()); }
    catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
      throw new Error('安装目录正被占用或无法写入，请稍后重试。', {cause: error});
    }
    try { return await operation(); } finally { await release(); }
  }
  const path = join(root, '.install.lock');
  try {
    await runFile('/usr/bin/shlock', ['-p', String(process.pid), '-f', path]);
  } catch (error) {
    throw new Error('安装目录正被占用或无法写入，请稍后重试。', {cause: error});
  }
  try { return await operation(); }
  finally { await rm(path, {force: true}); }
}

export async function stageAndReplace(root, version, populate) {
  // Recover if the previous process exited between renames.
  const backup = join(root, '.previous-app'), current = join(root, 'app');
  try {
    await stat(current);
    await rm(backup, {recursive: true, force: true});
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    try { await rename(backup, current); }
    catch (restoreError) { if (restoreError.code !== 'ENOENT') throw restoreError; }
  }
  const stage = await mkdtemp(join(root, '.install-'));
  try {
    const next = join(stage, 'app');
    await mkdir(next);
    await populate(next, stage);
    const pkg = JSON.parse(await readFile(join(next, 'package.json'), 'utf8'));
    if (pkg.name !== 'agy-theme-pure' || pkg.version !== version) throw new Error('更新包名称或版本不匹配');
    if (Array.isArray(pkg.os) && !pkg.os.includes(process.platform)) throw new Error('此发布包不支持当前操作系统。');
    for (const name of ['install.mjs', 'theme.mjs', 'sidebar.js', 'sidebar.css', 'planning-orb.png', 'spinners.mjs', 'settings.js', 'prompts.js', 'prompt-store.mjs', 'preferences.mjs', 'palettes.json', 'node_modules/ws/package.json']) {
      if (!(await stat(join(next, name))).isFile()) throw new Error(`缺少运行文件：${name}`);
    }
    // Load the runtime imports and verify the entry point before replacing anything.
    await runFile(process.execPath, [join(next, 'theme.mjs'), '--help'], {cwd: next, timeout: 8000});
    // Keep the previous installation until the verified directory is in place.
    try { await rename(current, backup); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    try { await rename(next, current); }
    catch (error) {
      try { await rename(backup, current); }
      catch (restoreError) { if (restoreError.code !== 'ENOENT') throw restoreError; }
      throw error;
    }
    await rm(backup, {recursive: true, force: true});
  } finally {
    await rm(stage, {recursive: true, force: true});
  }
}

export async function installFromSource(source, root = installRoot) {
  if (samePath(source, join(root, 'app'))) return;
  const pkg = JSON.parse(await readFile(join(source, 'package.json'), 'utf8'));
  await stageAndReplace(root, pkg.version, async next => {
    for (const file of ['package.json', 'LICENSE', ...pkg.files]) {
      try { await copyFile(join(source, file), join(next, file)); }
      catch (error) {
        // Source checkouts build the optional native meter on first use.
        if (file !== 'audio-meter' || error.code !== 'ENOENT') throw error;
      }
    }
    await mkdir(join(next, 'node_modules'));
    for (const name of pkg.bundleDependencies) {
      await cp(join(source, 'node_modules', name), join(next, 'node_modules', name), {recursive: true, dereference: true});
    }
  });
}
