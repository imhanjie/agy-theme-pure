import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import {launchAntigravity, windows} from './platform.mjs';
import {createWindowsHostMonitor} from './windows-host.mjs';

const coldStartMs = 12_000;
const quitTimeoutMs = 30_000;
const run = promisify(execFile);
const appPaths = ['/Applications/Antigravity.app', join(homedir(), 'Applications/Antigravity.app')];

async function runningHost() {
  let pids;
  try {
    ({ stdout: pids } = await run('/usr/bin/pgrep', ['-x', '-u', String(process.getuid()), 'Antigravity']));
  } catch (error) {
    if (error.code === 1) return null;
    throw error;
  }
  let rows;
  try {
    ({ stdout: rows } = await run('/bin/ps', ['-ww', '-p', pids.trim().split(/\s+/).join(','),
      '-o', 'pid=,lstart=,command='], { env: { ...process.env, LC_ALL: 'C', TZ: 'UTC0' } }));
  } catch (error) {
    if (error.code === 1) return null; // Quit between pgrep and ps.
    throw error;
  }
  for (const line of rows.trim().split('\n')) {
    const match = /^\s*(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s+(.+)$/.exec(line);
    if (!match) continue;
    const [, pid, started, command] = match;
    const app = appPaths.find(path => {
      const binary = path + '/Contents/MacOS/Antigravity';
      return command === binary || command.startsWith(binary + ' ');
    });
    if (app) return { pid, startedAt: Date.parse(started + ' GMT'), key: pid + '/' + started, app, debug: /\s--remote-debugging-(?:port|pipe)\b/.test(command) };
  }
  return null;
}

async function requestQuit(host, signal) {
  const script = `ObjC.import('AppKit'); function run([pid, path]) {
    const app = $.NSRunningApplication.runningApplicationWithProcessIdentifier(Number(pid));
    return Boolean(app && ObjC.unwrap(app.bundleIdentifier) === 'com.google.antigravity'
      && ObjC.unwrap(app.bundleURL.path) === path && app.terminate);
  }`;
  const { stdout } = await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script, host.pid, host.app], { signal });
  return stdout.trim() === 'true';
}

function isColdStart(host, time) {
  const age = time - host?.startedAt;
  return host && !host.debug && !host.hasArguments && age >= 0 && age < coldStartMs;
}

export async function reopenColdStart(host, { current = runningHost, quit = requestQuit,
  open = (path, signal) => run('/usr/bin/open', ['-a', path, '--args', '--remote-debugging-port=0'], { signal }),
  wait = () => delay(500), now = Date.now, signal }) {
  const active = await current();
  if (active?.key !== host.key || !isColdStart(active, now()) || signal.aborted || !await quit(host, signal)) return false;
  // Respect Antigravity's native quit or save dialog.
  const deadline = now() + quitTimeoutMs;
  while (!signal.aborted && now() < deadline) {
    await wait();
    let remaining;
    try { remaining = await current(); }
    catch { continue; } // A transient query failure cannot confirm that the app has exited.
    if (signal.aborted || now() >= deadline) return false;
    if (!remaining) {
      await open(host.app, signal);
      return true;
    }
    if (remaining.key !== host.key) return false;
  }
  return false;
}

export function createReopenGuard(directory, { current, reopen,
  now = Date.now, onReopened } = {}) {
  const monitor = windows && !current ? createWindowsHostMonitor() : null;
  current ??= monitor?.current ?? runningHost;
  reopen ??= monitor
    ? (host, options) => reopenColdStart(host, {...options, quit: monitor.quit, open: launchAntigravity})
    : reopenColdStart;
  // Reuse the legacy stamp so an in-app upgrade honors a previously dismissed prompt.
  const stamp = join(directory, 'reopen-prompt.json');
  const shutdown = new AbortController();
  let previous, nextCheck = 0;
  async function loadStamp() {
    if (previous !== undefined) return;
    try {
      const stored = JSON.parse(await readFile(stamp, 'utf8'));
      previous = typeof stored === 'string' ? { key: stored } : stored;
    } catch (error) {
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
      previous = null;
    }
  }
  async function saveStamp(value) {
    await writeFile(stamp + '.tmp', JSON.stringify(value), { mode: 0o600 });
    await rename(stamp + '.tmp', stamp);
    previous = value;
  }
  return {
    async check() {
      if (shutdown.signal.aborted || now() < nextCheck) return;
      nextCheck = now() + 2000;
      const host = await current();
      if (!isColdStart(host, now())) return;
      await loadStamp();
      if (host.key === previous?.key || host.startedAt <= previous?.blockedUntil) return;
      // Cover the quit wait and the replacement launch even if it ignores the debug flag.
      await saveStamp({ key: host.key, blockedUntil: now() + quitTimeoutMs + coldStartMs });
      if (!shutdown.signal.aborted && await reopen(host, { current, now, signal: shutdown.signal })) onReopened?.();
    },
    async connected() {
      monitor?.close();
      await loadStamp();
      if (previous?.blockedUntil) await saveStamp({ key: previous.key });
    },
    stop() { shutdown.abort(); monitor?.close(); }
  };
}
