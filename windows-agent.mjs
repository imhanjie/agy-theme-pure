import {spawn} from 'node:child_process';
import {open, mkdir, rm} from 'node:fs/promises';
import {connect} from 'node:net';
import {dirname, join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {appDir, installRoot, runFile} from './deployment.mjs';
import {appData, listenPipe, pipeName, powershell, windowsExecutable} from './platform.mjs';

const programs = join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
export const startupLink = join(programs, 'Startup', 'agy-theme-pure.lnk');
const launchLink = join(programs, 'Antigravity (Pure).lnk');
export const windowsLog = join(installRoot, 'agy-theme-pure.log');

export function serveWindowsAgent(stop, expectLaunch) {
  return listenPipe(installRoot, 'agent', socket => {
    socket.setTimeout(2500, () => socket.destroy());
    socket.on('error', () => socket.destroy());
    socket.once('data', data => {
      const command = data.toString();
      if (command === 'stop') stop();
      if (command === 'expect-launch') expectLaunch();
      socket.end(String(process.pid));
    });
  });
}

export async function queryAgent(command = 'status') {
  return new Promise((resolve, reject) => {
    const socket = connect(pipeName(installRoot, 'agent'));
    let reply = '';
    socket.setTimeout(3000, () => socket.destroy(Error('后台进程响应超时')));
    socket.once('connect', () => socket.write(command));
    socket.on('data', data => { reply += data; });
    socket.once('end', () => resolve(Number(reply) || null));
    socket.once('error', error => ['ENOENT', 'ECONNREFUSED'].includes(error.code) ? resolve(null) : reject(error));
  });
}

export async function stopWindowsAgent() {
  if (!await queryAgent('stop')) return;
  for (let i = 0; i < 100; i++) {
    await delay(100);
    if (!await queryAgent()) return;
  }
  throw Error('后台进程仍在退出，请稍后重试。');
}

export async function spawnWindowsAgent() {
  const log = await open(windowsLog, 'a');
  try {
    const child = spawn(process.execPath, [join(appDir, 'theme.mjs'), '--managed', '--no-watch', '--no-launch'], {
      cwd: installRoot, detached: true, windowsHide: true, stdio: ['ignore', log.fd, log.fd]
    });
    await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
    child.unref();
  } finally { await log.close(); }
}

export async function startWindowsAgent() {
  if (await queryAgent()) return;
  await spawnWindowsAgent();
  for (let i = 0; i < 50; i++) {
    await delay(100);
    if (await queryAgent()) return;
  }
  throw Error('后台进程启动失败，请查看 ' + windowsLog);
}

export async function installWindowsShortcuts() {
  await mkdir(dirname(startupLink), {recursive: true});
  const quote = path => "'" + path.replaceAll("'", "''") + "'";
  for (const [link, command] of [[startupLink, 'agent'], [launchLink, 'launch']]) {
    const appOverride = command === 'launch' && process.env.AGY_APP_PATH
      ? '$env:AGY_APP_PATH=' + quote(process.env.AGY_APP_PATH) + '; ' : '';
    const args = '-NoProfile -NonInteractive -WindowStyle Hidden -Command "' + appOverride + '& ' + quote(process.execPath) + ' ' +
      quote(join(appDir, 'install.mjs')) + ' ' + command + '"';
    await runFile(powershell, ['-NoProfile', '-NonInteractive', '-Command',
      "$ErrorActionPreference='Stop'; $s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:AGY_LINK); " +
      '$s.TargetPath=$env:AGY_TARGET; $s.Arguments=$env:AGY_ARGS; $s.WorkingDirectory=$env:AGY_DIR; ' +
      'if ($env:AGY_ICON) { $s.IconLocation=$env:AGY_ICON }; $s.WindowStyle=7; $s.Save()'], {
      windowsHide: true, env: {...process.env, AGY_LINK: link, AGY_TARGET: powershell, AGY_DIR: installRoot,
        AGY_ARGS: args, AGY_ICON: windowsExecutable() || ''}
    });
  }
}

export async function removeWindowsShortcuts() {
  await Promise.all([startupLink, launchLink].map(file => rm(file, {force: true})));
}
