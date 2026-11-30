import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReopenGuard, reopenColdStart } from '../reopen.mjs';
import { renderLaunchAgentPlist } from '../install.mjs';

const host = { key: '123/start1', pid: '123', startedAt: 1000, app: '/Applications/Antigravity.app', debug: false };

test('cold start reopens only after the same app exits normally', async () => {
  for (const [states, expected] of [
    [[null], []],
    [[{ ...host, startedAt: -20_000 }], []],
    [[{ ...host, key: 'different' }], []],
    [[{ ...host, debug: true }], []],
    [[{ ...host, hasArguments: true }], []],
    [[host, host, null], ['quit', 'open']],
    [[host, Error('process list changed'), null], ['quit', 'open']],
    [[host, { ...host, key: 'replacement' }], ['quit']],
    [[host], ['quit']] // The native quit dialog was cancelled.
  ]) {
    const calls = [];
    let time = host.startedAt;
    const opened = await reopenColdStart(host, {
      current: async () => {
        const next = states.length ? states.shift() : host;
        if (next instanceof Error) throw next;
        return next;
      },
      quit: async () => { calls.push('quit'); return true; },
      open: async path => { assert.equal(path, host.app); calls.push('open'); },
      wait: async () => { time += 500; }, now: () => time, signal: new AbortController().signal
    });
    assert.deepEqual(calls, expected);
    assert.equal(opened, expected.includes('open'));
  }
});

test('stopping the service during native quit cancels reopening', async () => {
  const controller = new AbortController();
  assert.equal(await reopenColdStart(host, {
    current: async () => host, quit: async () => true, wait: async () => controller.abort(),
    open: assert.fail, now: () => host.startedAt, signal: controller.signal
  }), false);
});

test('managed launches reopen once and suppress a replacement loop across service restarts', async t => {
  assert.match(renderLaunchAgentPlist(), /<string>--managed<\/string>/);
  const directory = await mkdtemp(join(tmpdir(), 'agy-reopen-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let active = null, time = 30_000, reopened = 0;
  const make = () => createReopenGuard(directory, {
    now: () => time, current: async () => active, reopen: async () => true,
    onReopened: () => reopened++
  });
  let guard = make();
  async function poll(next) {
    active = next;
    time += 2000;
    await guard.check();
  }
  await poll(null);
  await poll(host); // Already open when the user installs the plugin.
  await poll({ ...host, startedAt: time, debug: true });
  assert.equal(reopened, 0);
  const fresh = { ...host, startedAt: time };
  await poll(fresh);
  await poll(fresh);
  assert.equal(reopened, 1);
  guard.stop();
  guard = make();
  await poll(fresh);
  const replacement = { ...host, key: '456/start2', startedAt: time };
  await poll(replacement);
  assert.equal(reopened, 1);
  await guard.connected(); // A successful connection allows another intentional cold launch immediately.
  await poll({ ...host, key: '789/start3', startedAt: time });
  assert.equal(reopened, 2);
  guard.stop();
});

test('an existing installation honors the old stamp when upgraded in place', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'agy-upgraded-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(join(directory, 'reopen-prompt.json'), JSON.stringify(host.key));
  const guard = createReopenGuard(directory, {
    now: () => host.startedAt, current: async () => host, reopen: assert.fail
  });
  await guard.check();
  guard.stop();
});
