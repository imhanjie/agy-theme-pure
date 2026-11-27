// Ask before relaunching a normally opened macOS Antigravity instance.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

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
      '-o', 'pid=,lstart=,command='], { env: { ...process.env, LC_ALL: 'C' } }));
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
    if (app) return { pid, key: pid + '/' + started, app, debug: /\s--remote-debugging-(?:port|pipe)\b/.test(command) };
  }
  return null;
}

async function confirmReopen(english, signal) {
  const buttons = english ? ['Later', 'Reopen'] : ['稍后', '重新打开'];
  const message = english
    ? 'Reopen Antigravity to load your theme? Running tasks may be interrupted. Choose Later to continue in the current window.'
    : '要重新打开 Antigravity 以加载主题吗？正在执行的任务可能会中断。选择「稍后」可继续使用当前窗口。';
  const [later, reopen] = buttons;
  const script = `button returned of (display dialog "${message}" with title "agy-theme-pure" buttons {"${later}", "${reopen}"} default button 1 cancel button 1)`;
  try {
    const { stdout } = await run('/usr/bin/osascript', ['-e', script], { signal });
    return stdout.trim() === reopen;
  } catch (error) {
    if (signal.aborted || error.stderr?.includes('(-128)')) return false;
    throw error;
  }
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

export async function reopenIfConfirmed(host, { confirm, current = runningHost, quit = requestQuit,
  open = (path, signal) => run('/usr/bin/open', ['-a', path, '--args', '--remote-debugging-port=0'], { signal }),
  wait = () => delay(500), signal }) {
  if (!await confirm() || signal.aborted) return false;
  const active = await current();
  if (active?.key !== host.key || active.debug || signal.aborted || !await quit(host, signal)) return false;
  // Respect Antigravity's own quit dialog. Never force a quit after cancellation or timeout.
  for (let attempt = 0; attempt < 60 && !signal.aborted; attempt++) {
    await wait();
    const remaining = await current();
    if (signal.aborted) return false;
    if (!remaining) {
      await open(host.app, signal);
      return true;
    }
    if (remaining.key !== host.key) return false;
  }
  return false;
}

export function createReopenGuard(directory, locale, { current = runningHost, ask = confirmReopen,
  reopen = reopenIfConfirmed, now = Date.now, log = console.warn, onReopened } = {}) {
  const stamp = join(directory, 'reopen-prompt.json');
  const shutdown = new AbortController();
  let previous, nextCheck = 0, observed, dialog, task;
  return {
    async check() {
      if (shutdown.signal.aborted || now() < nextCheck) return;
      nextCheck = now() + 4000;
      const host = await current();
      const key = host && !host.debug ? host.key : undefined;
      if (key !== observed) {
        dialog?.abort();
        observed = key;
        return; // Give the new process another poll to finish starting.
      }
      if (!key || task || shutdown.signal.aborted) return;
      if (previous === undefined) {
        try { previous = JSON.parse(await readFile(stamp, 'utf8')); }
        catch (error) { if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error; previous = null; }
      }
      if (previous === key) return;
      await writeFile(stamp + '.tmp', JSON.stringify(key), { mode: 0o600 });
      await rename(stamp + '.tmp', stamp);
      if (shutdown.signal.aborted) return;
      previous = key;
      dialog = new AbortController();
      const confirm = async () => {
        try { return await ask(locale() === 'en', dialog.signal); }
        finally { dialog = undefined; }
      };
      task = reopen(host, { current, confirm, signal: shutdown.signal })
        .then(opened => { if (opened) onReopened?.(); })
        .catch(error => { if (!shutdown.signal.aborted) log('主题重开提示失败：' + error.message); })
        .finally(() => { task = undefined; });
    },
    connected() { dialog?.abort(); observed = undefined; },
    stop() { shutdown.abort(); dialog?.abort(); }
  };
}
