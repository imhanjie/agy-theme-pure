import {pluginError} from './i18n.mjs';
// Installed code and user settings have separate lifetimes.
import {constants} from 'node:fs';
import {copyFile, cp, mkdir, mkdtemp, readFile, rename, rm, stat} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

export const runFile = promisify(execFile);
export const installRoot = join(homedir(), '.gemini', 'antigravity', 'agy-theme-pure');
export const appDir = join(installRoot, 'app');
export const preferencesPath = join(installRoot, 'preferences.json');
export const legacyDir = join(homedir(), 'Library', 'Application Support', 'agy-theme-pure');

export async function migratePreferences(root = installRoot, legacy = legacyDir) {
  await mkdir(root, {recursive: true, mode: 0o700});
  try {
    await copyFile(join(legacy, 'language.json'), join(root, 'preferences.json'), constants.COPYFILE_EXCL);
  } catch (error) {
    if (!['ENOENT', 'EEXIST'].includes(error.code)) throw error;
  }
}

// shlock acquires the lock atomically and detects stale owners on macOS.
export async function withInstallLock(operation, root = installRoot) {
  await mkdir(root, {recursive: true, mode: 0o700});
  const path = join(root, '.install.lock');
  try {
    await runFile('/usr/bin/shlock', ['-p', String(process.pid), '-f', path]);
  } catch (error) {
    throw pluginError('update.error.installLocked', undefined, {cause: error});
  }
  try { return await operation(); }
  finally { await rm(path, {force: true}); }
}

export async function stageAndReplace(root, version, populate) {
  const stage = await mkdtemp(join(root, '.install-'));
  try {
    const next = join(stage, 'app');
    await mkdir(next);
    await populate(next, stage);
    const pkg = JSON.parse(await readFile(join(next, 'package.json'), 'utf8'));
    if (pkg.name !== 'agy-theme-pure' || pkg.version !== version) throw pluginError('update.error.versionMismatch');
    for (const name of ['install.mjs', 'theme.mjs', 'sidebar.js', 'sidebar.css', 'planning-orb.png', 'settings.js', 'language.js', 'i18n.mjs', 'en.json', 'zh-CN.json', 'zh-TW.json', 'ja.json', 'ko.json', 'node_modules/ws/package.json']) {
      if (!(await stat(join(next, name))).isFile()) throw pluginError('update.error.missingFile', {name});
    }
    // Load the runtime imports and verify the entry point before replacing anything.
    await runFile(process.execPath, [join(next, 'theme.mjs'), '--help'], {cwd: next, timeout: 8000});
    await rm(join(root, 'app'), {recursive: true, force: true});
    await rename(next, join(root, 'app'));
  } finally {
    await rm(stage, {recursive: true, force: true});
  }
}

export async function installFromSource(source, root = installRoot) {
  if (source === join(root, 'app')) return;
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
