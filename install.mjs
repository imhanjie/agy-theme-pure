#!/usr/bin/env node
// Installer, LaunchAgent manager, launcher, and diagnostics for agy-theme-pure.
import { accessSync, constants as fsConstants } from 'node:fs';
import { mkdir, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

import {windows, portFile, windowsAppInfo, launchAntigravity, ensurePlatformAndNode, isSupportedNodeVersion, samePath} from './platform.mjs';
import {windowsLog, startupLink, installWindowsShortcuts, removeWindowsShortcuts, startWindowsAgent, stopWindowsAgent, queryAgent} from './windows-agent.mjs';
import {installRoot, appDir, legacyDir, preferencesPath, migratePreferences, installFromSource, withInstallLock} from './deployment.mjs';
import {locales, readCatalog} from './i18n.mjs';
import {normalizePreference, systemDefaultLocale} from './preferences.mjs';

export const VERIFIED_APP_VERSIONS = ['2.35.2', '2.36.0', '2.38.0'];
export const VERIFIED_APP_VERSION = VERIFIED_APP_VERSIONS.at(-1);
export const SERVICE_LABEL = 'com.agy-theme-pure.agent';

const projectDir = dirname(fileURLToPath(import.meta.url));
const themeEntry = join(projectDir, 'theme.mjs');
const preferenceDir = installRoot;
const preferenceFile = preferencesPath;
const pidFile = join(preferenceDir, 'runner.pid');
const launchAgentsDir = join(homedir(), 'Library', 'LaunchAgents');
const plistPath = join(launchAgentsDir, `${SERVICE_LABEL}.plist`);
const serviceFile = windows ? startupLink : plistPath;
const logFile = windows ? windowsLog : join(homedir(), 'Library', 'Logs', 'agy-theme-pure.log');

export {parseNodeVersion, isSupportedNodeVersion} from './platform.mjs';

export function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function renderLaunchAgentPlist({
  label = SERVICE_LABEL,
  nodePath = process.execPath,
  scriptPath = join(appDir, 'theme.mjs'),
  workingDirectory = appDir,
  logPath = logFile
} = {}) {
  const args = [nodePath, scriptPath, '--managed', '--no-launch', '--no-watch']
    .map(item => `    <string>${escapeXml(item)}</string>`)
    .join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    '  <key>Label</key>',
    `  <string>${escapeXml(label)}</string>`,
    '  <key>ProgramArguments</key>',
    '  <array>',
    args,
    '  </array>',
    '  <key>WorkingDirectory</key>',
    `  <string>${escapeXml(workingDirectory)}</string>`,
    '  <key>RunAtLoad</key>',
    '  <true/>',
    '  <key>KeepAlive</key>',
    '  <true/>',
    '  <key>StandardOutPath</key>',
    `  <string>${escapeXml(logPath)}</string>`,
    '  <key>StandardErrorPath</key>',
    `  <string>${escapeXml(logPath)}</string>`,
    '</dict>',
    '</plist>',
    ''
  ].join('\n');
}

function fileExists(targetPath) {
  try {
    accessSync(targetPath, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

async function readActivePid(file = pidFile) {
  try {
    const pid = Number((await readFile(file, 'utf8')).trim());
    return isProcessAlive(pid) ? pid : null;
  } catch {
    return null;
  }
}

function guiDomain() {
  if (typeof process.getuid !== 'function') return null;
  return `gui/${process.getuid()}`;
}

function isLaunchAgentLoaded() {
  const domain = guiDomain();
  if (!domain) return false;
  const result = spawnSync('/bin/launchctl', ['print', `${domain}/${SERVICE_LABEL}`], { stdio: 'ignore' });
  return result.status === 0;
}

function detectAntigravityApp() {
  if (windows) return windowsAppInfo();
  const candidates = [
    '/Applications/Antigravity.app',
    join(homedir(), 'Applications', 'Antigravity.app')
  ];
  for (const appPath of candidates) {
    const infoPlist = join(appPath, 'Contents', 'Info.plist');
    if (!fileExists(infoPlist)) continue;
    let version = null;
    const plutil = spawnSync('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', infoPlist], {
      encoding: 'utf8'
    });
    if (plutil.status === 0) version = plutil.stdout.trim() || null;
    return { appPath, version };
  }
  return null;
}

async function probeDebugPages() {
  try {
    const port = Number((await readFile(portFile, 'utf8')).split(/\r?\n/)[0]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return { ok: false, reason: '调试端口文件无效' };
    const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
      signal: AbortSignal.timeout(1500),
      redirect: 'error'
    });
    if (!response.ok) return { ok: false, port, reason: `HTTP ${response.status}` };
    const targets = (await response.json()).filter(page => {
      if (page.type !== 'page' || !page.webSocketDebuggerUrl) return false;
      try {
        const origin = new URL(page.url);
        const ws = new URL(page.webSocketDebuggerUrl);
        return origin.protocol === 'https:' && origin.hostname === '127.0.0.1' &&
          ws.protocol === 'ws:' && ['localhost', '127.0.0.1'].includes(ws.hostname) && +ws.port === port;
      } catch {
        return false;
      }
    });
    return { ok: true, port, count: targets.length };
  } catch (error) {
    return { ok: false, reason: error.code === 'ENOENT' ? '未检测到调试端口（应用未以调试模式启动）' : (error.code ?? error.message) };
  }
}

function ensureDependencies() {
  const wsPkg = join(projectDir, 'node_modules', 'ws', 'package.json');
  if (fileExists(wsPkg)) return;
  console.log('未检测到依赖 ws，正在运行 npm ci…');
  const npmCli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const install = windows && fileExists(npmCli)
    ? spawnSync(process.execPath, [npmCli, 'ci'], {cwd: projectDir, stdio: 'inherit'})
    : spawnSync(windows ? 'cmd.exe' : 'npm', windows ? ['/d', '/c', 'npm.cmd ci'] : ['ci'], {cwd: projectDir, stdio: 'inherit'});
  if (install.status !== 0) {
    throw Error('依赖安装失败，请手动执行 npm ci 后重试。');
  }
}

async function cmdInstall(flags) {
  ensureDependencies();
  const existingPid = await readActivePid() || await readActivePid(join(legacyDir, 'runner.pid'));
  if (existingPid && !(windows ? await queryAgent() : isLaunchAgentLoaded())) {
    throw Error(`检测到前台实例正在运行（PID ${existingPid}），请先按 Ctrl+C 停止前台进程后再安装后台服务。`);
  }

  await migratePreferences();
  await installFromSource(projectDir);
  if (windows) {
    await stopWindowsAgent();
    await installWindowsShortcuts();
    await startWindowsAgent();
    console.log('已安装后台服务，下次直接打开原版 Antigravity 即可。使用 Antigravity (Pure) 可直接带主题启动。');
    console.log('运行日志：' + logFile);
    if (flags.has('--launch')) await cmdLaunch();
    return;
  }
  const domain = guiDomain();
  await mkdir(launchAgentsDir, { recursive: true });
  await mkdir(dirname(logFile), { recursive: true });
  await writeFile(plistPath, renderLaunchAgentPlist(), { mode: 0o644 });

  const unloaded = spawnSync('/bin/launchctl', ['bootout', `${domain}/${SERVICE_LABEL}`], { stdio: 'ignore' });
  // bootout may return before launchd has released the previous service.
  let bootstrap;
  for (let attempt = 0; attempt < 12; attempt++) {
    bootstrap = spawnSync('/bin/launchctl', ['bootstrap', domain, plistPath], { encoding: 'utf8' });
    if (bootstrap.status !== 5 || unloaded.status !== 0) break;
    await delay(250);
  }
  if (bootstrap.status !== 0) {
    throw Error(`LaunchAgent 加载失败：${(bootstrap.stderr || bootstrap.stdout || '').trim() || '未知错误'}`);
  }

  console.log(`已安装并启动后台监听服务（${SERVICE_LABEL}）。`);
  console.log(`服务配置：${plistPath}`);
  console.log(`运行日志：${logFile}`);

  if (flags.has('--launch')) {
    await launchAntigravity();
    console.log('已通过调试模式启动 Antigravity。');
  } else {
    console.log('');
    console.log('下次可直接从 Dock 打开 Antigravity，后台服务会在需要时自动重新打开一次并加载主题。也可以直接运行：');
    console.log('  node install.mjs launch');
    console.log('或：');
    console.log('  npm run launch');
  }
}

async function cmdUninstall(flags) {
  if (windows) {
    await stopWindowsAgent();
    await removeWindowsShortcuts();
  } else {
    const domain = guiDomain();
    const unloaded = spawnSync('/bin/launchctl', ['bootout', `${domain}/${SERVICE_LABEL}`], { stdio: 'ignore' });
    if (fileExists(plistPath)) {
      await unlink(plistPath);
      console.log(`已移除后台服务配置：${plistPath}`);
    } else if (unloaded.status === 0) {
      console.log(`已停止后台服务（${SERVICE_LABEL}）。`);
    } else {
      console.log('未检测到已安装的后台服务。');
    }
  }

  await rm(appDir, {recursive: true, force: true});
  if (flags.has('--purge')) {
    await rm(preferencesPath, {force: true});
    await rm(join(legacyDir, 'language.json'), {force: true});
    await rm(join(installRoot, 'reopen-prompt.json'), {force: true});
    await rm(logFile, { force: true });
    console.log(`已清理配置目录与日志：${preferenceDir}`);
  } else {
    console.log(`已保留插件偏好（${preferenceFile}），如需一并清理请运行：node install.mjs uninstall --purge`);
  }
}

async function cmdLaunch() {
  ensurePlatformAndNode();
  const loaded = windows ? await queryAgent() : isLaunchAgentLoaded();
  const pid = await readActivePid();
  if (windows && fileExists(startupLink)) {
    if (!loaded && !pid) await startWindowsAgent();
    if (!(await probeDebugPages()).ok) await queryAgent('expect-launch');
  }
  await launchAntigravity();
  console.log('已通过调试模式启动 Antigravity。');
  if (!loaded && !pid && !(windows && fileExists(startupLink))) {
    console.log('提示：当前未检测到运行中的主题加载器。你可以运行 `node install.mjs install` 安装后台服务，或运行 `npm start` 前台加载。');
  }
}

function cmdStart(rawArgs) {
  ensurePlatformAndNode();
  ensureDependencies();
  const child = spawn(process.execPath, [themeEntry, ...rawArgs], {
    cwd: projectDir,
    stdio: 'inherit'
  });
  child.on('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    process.exit(code ?? 0);
  });
}

async function cmdStatus() {
  const serviceInstalled = fileExists(serviceFile);
  const loaded = windows ? await queryAgent() : isLaunchAgentLoaded();
  const pid = await readActivePid();
  const debug = await probeDebugPages();
  let locale;
  try {
    locale = normalizePreference(JSON.parse(await readFile(preferenceFile, 'utf8')))?.locale;
  } catch { /* default */ }
  locale ??= systemDefaultLocale() + '（系统默认）';

  console.log(`后台服务文件：${serviceInstalled ? `已安装 (${serviceFile})` : '未安装'}`);
  console.log(`后台服务状态：${loaded ? '运行中' : '未运行'}`);
  console.log(`加载器进程：  ${pid ? `运行中 (PID ${pid})` : '未运行'}`);
  console.log(`界面语言偏好：${locale}`);
  console.log(`调试端口连接：${debug.ok ? `已就绪 (127.0.0.1:${debug.port}，${debug.count} 个工作台窗口)` : debug.reason}`);
}

async function cmdDoctor() {
  let hasError = false;
  const ok = msg => console.log(`✓ ${msg}`);
  const warn = msg => console.log(`⚠ ${msg}`);
  const fail = msg => { hasError = true; console.log(`✗ ${msg}`); };

  if (windows || process.platform === 'darwin') ok(`操作系统：${windows ? 'Windows' : 'macOS'} (${process.arch})`);
  else fail(`操作系统不受支持：${process.platform}（支持 Windows 和 macOS）`);

  if (isSupportedNodeVersion()) ok(`Node.js：v${process.versions.node}`);
  else fail(`Node.js 版本过低：v${process.versions.node}（需要 >= ${windows ? '22.13' : '20.19'}）`);

  const wsPkg = join(projectDir, 'node_modules', 'ws', 'package.json');
  if (fileExists(wsPkg)) {
    const wsMeta = JSON.parse(await readFile(wsPkg, 'utf8'));
    ok(`依赖 ws：v${wsMeta.version}`);
  } else {
    fail('依赖 ws 尚未安装，请运行 npm ci');
  }

  const requiredFiles = ['deployment.mjs', 'platform.mjs', 'windows-agent.mjs', 'session-usage.mjs', 'audio-meter.mjs', 'updater.mjs', 'theme.mjs', 'reopen.mjs', 'workbench-resource.mjs', 'sidebar.css', 'planning-orb.png', 'spinners.mjs', 'sidebar.js', 'language.js', 'settings.js', 'preferences.mjs', 'palettes.json', 'i18n.mjs', ...locales.map(locale => locale + '.json')];
  const missing = requiredFiles.filter(file => !fileExists(join(projectDir, file)));
  if (missing.length === 0) {
    try {
      for (const locale of locales) {
        const {host, plugin} = await readCatalog(locale);
        if (!host?.ui || !Object.keys(plugin ?? {}).length) throw Error(locale);
      }
      ok(`主题与词典文件完整（${locales.join('、')}）`);
    } catch (error) {
      fail(`界面词典解析失败：${error.message}`);
    }
  } else {
    fail(`缺少核心文件：${missing.join(', ')}`);
  }

  const app = detectAntigravityApp();
  if (!app) {
    warn(windows ? '找不到 Antigravity.exe，请检查 AGY_APP_PATH 或安装位置' : '未在 /Applications 或 ~/Applications 检测到 Antigravity.app');
  } else if (VERIFIED_APP_VERSIONS.includes(app.version)) {
    ok(`Antigravity：v${app.version}（已验证版本，${app.appPath}）`);
  } else if (app.version) {
    warn(`Antigravity：v${app.version}（已验证版本为 ${VERIFIED_APP_VERSIONS.join(' / ')}，如遇样式或补丁异常欢迎提 Issue）`);
  } else {
    ok(`Antigravity：已安装于 ${app.appPath}`);
  }

  const pid = await readActivePid();
  const loaded = windows ? await queryAgent() : isLaunchAgentLoaded();
  if (loaded && pid) ok(`后台服务运行正常（PID ${pid}）`);
  else if (pid) ok(`前台加载器运行中（PID ${pid}）`);
  else if (fileExists(serviceFile)) warn('后台服务已安装但未运行，可重新执行 node install.mjs install');
  else warn('主题加载器未运行（可运行 npm start 或 node install.mjs install）');

  const debug = await probeDebugPages();
  if (debug.ok) {
    ok(`本机调试连接正常（127.0.0.1:${debug.port}，发现 ${debug.count} 个工作台窗口）`);
  } else {
    warn(`调试连接：${debug.reason}`);
  }

  if (fileExists(preferenceFile)) {
    try {
      const saved = JSON.parse(await readFile(preferenceFile, 'utf8'));
      ok(`插件偏好文件正常（${saved.locale}）`);
    } catch (error) {
      if (error.code === 'EPERM' || error.code === 'EACCES') {
        warn(`无权限读取插件偏好文件：${preferenceFile}（${error.code}）`);
      } else {
        warn(`插件偏好文件损坏：${preferenceFile}`);
      }
    }
  } else {
    ok('插件偏好文件尚未生成（首次更改插件设置时自动创建）');
  }

  if (hasError) process.exitCode = 1;
}

function printHelp() {
  console.log([
    'agy-theme-pure 管理工具（Windows / macOS Antigravity 明暗主题与多语言界面）',
    '',
    '用法：node install.mjs <命令> [选项]',
    '',
    '命令：',
    '  install [--launch]   安装并启动 当前用户的后台监听服务，可选立即打开应用',
    '  uninstall [--purge]  停止并移除后台监听服务（加 --purge 一并清理插件偏好和日志）',
    '  launch               以调试模式启动 Antigravity（配合后台服务使用）',
    '  start                前台运行并监听文件热更新（等同 npm start，按 Ctrl+C 还原）',
    ...(windows ? ['  stop / agent         暂停 / 恢复 Windows 后台监听服务'] : []),
    '  status               查看后台服务、进程与工作台连接状态',
    '  doctor               一键检查 Node、依赖、Antigravity 版本与调试连接',
    '  help                 显示本帮助信息'
  ].join('\n'));
}

async function main() {
  const [command = 'help', ...rest] = process.argv.slice(2);
  const flags = new Set(rest);
  switch (command) {
    case 'install': ensurePlatformAndNode(); await withInstallLock(() => cmdInstall(flags)); break;
    case 'uninstall': ensurePlatformAndNode(); await withInstallLock(() => cmdUninstall(flags)); break;
    case 'stop':
      if (!windows) throw Error('macOS 开发调试请使用 launchctl bootout。');
      await stopWindowsAgent(); break;
    case 'agent':
      if (!windows) throw Error('此命令仅用于 Windows 登录启动项');
      ensurePlatformAndNode();
      await startWindowsAgent(); break;
    case 'launch': await cmdLaunch(); break;
    case 'start': cmdStart(rest); break;
    case 'status': await cmdStatus(); break;
    case 'doctor': await cmdDoctor(); break;
    case 'help':
    case '--help':
    case '-h':
      printHelp();
      break;
    default:
      console.error(`未知命令：${command}\n`);
      printHelp();
      process.exitCode = 1;
  }
}

const isDirectRun = samePath(process.argv[1], fileURLToPath(import.meta.url));
if (isDirectRun) {
  main().catch(error => {
    console.error(`错误：${error.message}`);
    process.exit(1);
  });
}
