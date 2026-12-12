import {createHash} from 'node:crypto';
import {createServer} from 'node:net';
import {execFile, spawn, spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {homedir} from 'node:os';
import {join, posix, win32} from 'node:path';
import {promisify} from 'node:util';

export const windows = process.platform === 'win32';
const home = homedir();
export const appData = process.env.APPDATA || join(home, 'AppData', 'Roaming');
const profile = windows ? join(appData, 'Antigravity') : join(home, 'Library', 'Application Support', 'Antigravity');
export const portFile = join(profile, 'DevToolsActivePort');
export const powershell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const run = promisify(execFile);

// These routes share the 2.40 workbench. Switching tabs changes the URL but
// keeps the same document and CDP target. Exclude unrelated local previews.
function isHttpWorkbenchPath(path) {
  return path === '/' || /^\/(?:feeds|history|settings|settings-standalone|chatski-connect)\/?$/.test(path) ||
    /^\/(?:c|battle)\/[^/]+\/?$/.test(path) || /^\/forked\/[^/]+\/[^/]+\/?$/.test(path) ||
    /^\/view\/[^/]+(?:\/|$)/.test(path) || /^\/(?:sidecars|customizations|plugins)(?:\/|$)/.test(path);
}

export function isWorkbenchPage(page, port) {
  if (page?.type !== 'page' || !page.webSocketDebuggerUrl) return false;
  try {
    const origin = new URL(page.url);
    const ws = new URL(page.webSocketDebuggerUrl);
    const httpWorkbench = origin.protocol === 'http:' && Number(origin.port) > 0 && isHttpWorkbenchPath(origin.pathname);
    return (origin.protocol === 'https:' || httpWorkbench) && origin.hostname === '127.0.0.1' &&
      !origin.username && !origin.password && !ws.username && !ws.password &&
      ws.protocol === 'ws:' && ['localhost', '127.0.0.1'].includes(ws.hostname) && Number(ws.port) === port;
  } catch {
    // A transient or malformed target must not hide the other windows.
    return false;
  }
}

export function windowsExecutable() {
  if (process.env.AGY_APP_PATH) return existsSync(process.env.AGY_APP_PATH) ? process.env.AGY_APP_PATH : undefined;
  const candidates = [
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs'),
    join(home, 'AppData', 'Local', 'Programs'), process.env.ProgramFiles, process.env['ProgramFiles(x86)']
  ];
  return candidates.filter(Boolean).map(dir => join(dir, 'Antigravity', 'Antigravity.exe')).find(path => existsSync(path));
}

export function windowsAppInfo() {
  const appPath = windowsExecutable();
  if (!appPath) return null;
  const result = spawnSync(powershell, ['-NoProfile', '-NonInteractive', '-Command',
    '(Get-Item -LiteralPath $env:AGY_APP_PATH).VersionInfo.FileVersion'], {
    env: {...process.env, AGY_APP_PATH: appPath}, encoding: 'utf8', windowsHide: true
  });
  return {appPath, version: result.stdout?.trim()};
}

export async function launchAntigravity(executable) {
  if (!windows) {
    await run('/usr/bin/open', ['-a', 'Antigravity', '--args', '--remote-debugging-port=0']);
    return;
  }
  executable ??= windowsExecutable();
  if (!executable) throw Error('找不到 Antigravity.exe，可用 AGY_APP_PATH 指定完整路径。');
  const child = spawn(executable, ['--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'], {
    detached: true, stdio: 'ignore'
  });
  await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
  child.unref();
}

export function samePath(a, b, platform = process.platform) {
  if (!a || !b) return false;
  if (platform === 'win32') return win32.resolve(a).toLowerCase() === win32.resolve(b).toLowerCase();
  return posix.resolve(a) === posix.resolve(b);
}

export function pipeName(root, purpose) {
  const hash = createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0, 24);
  return '\\\\.\\pipe\\agy-theme-pure-' + hash + '-' + purpose;
}

// Windows releases the named pipe when its owner exits, including after a crash.
export async function listenPipe(root, purpose, handler) {
  const server = createServer(handler);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(pipeName(root, purpose), resolve);
  });
  return () => new Promise(resolve => server.close(resolve));
}

export function parseNodeVersion(version = process.versions.node) {
  const [major = 0, minor = 0, patch = 0] = String(version).replace(/^v/, '').split('.').map(Number);
  return { major, minor, patch };
}

export function isSupportedNodeVersion(version = process.versions.node, platform = process.platform) {
  const { major, minor } = parseNodeVersion(version);
  if (platform === 'win32') return major > 22 || (major === 22 && minor >= 13);
  return major > 20 || (major === 20 && minor >= 19);
}

export function ensurePlatformAndNode() {
  if (!windows && process.platform !== 'darwin') {
    throw Error('当前版本适配 Windows 和 macOS Antigravity。');
  }
  if (!isSupportedNodeVersion()) {
    throw Error(`需要 Node.js ${windows ? '22.13' : '20.19'} 或更高版本，当前版本为 v${process.versions.node}。`);
  }
}
