import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReopenGuard, reopenIfConfirmed } from '../reopen.mjs';
import { renderLaunchAgentPlist } from '../install.mjs';

const host = { key: '123/start1', pid: '123', app: '/Applications/Antigravity.app', debug: false };

test('reopen only after explicit approval and the same instance actually exits', async () => {
  for (const [confirm, states, expected] of [
    [false, [], []],
    [true, [{ ...host, key: 'different' }], []],
    [true, [{ ...host, debug: true }], []],
    [true, [host, host, null], ['quit', 'open']],
    [true, [host, { ...host, key: 'replacement' }], ['quit']],
    [true, [host], ['quit']] // The native quit dialog was cancelled.
  ]) {
    const calls = [];
    await reopenIfConfirmed(host, {
      confirm: async () => confirm, current: async () => states.length ? states.shift() : host,
      quit: async () => { calls.push('quit'); return true; },
      open: async path => { assert.equal(path, host.app); calls.push('open'); },
      wait: async () => {}, signal: new AbortController().signal
    });
    assert.deepEqual(calls, expected);
  }
});

test('background service prompts once per plain launch, including across service restarts', async t => {
  assert.match(renderLaunchAgentPlist(), /<string>--ask-reopen<\/string>/);
  const directory = await mkdtemp(join(tmpdir(), 'agy-reopen-'));
  t.after(() => rm(directory, { recursive:true, force:true }));
  let active = null, time = 0, prompts = 0;
  const make = () => createReopenGuard(directory, () => 'zh-CN', {
    now: () => time += 5000, current: async () => active,
    ask: async () => { prompts++; return false; }
  });
  let guard = make();
  async function poll() {
    await guard.check();
    await new Promise(resolve => setImmediate(resolve));
  }
  await poll(); active = { ...host, debug:true }; await poll(); await poll();
  assert.equal(prompts, 0);
  active = host; await poll(); await poll(); await poll();
  assert.equal(prompts, 1);
  guard.stop(); guard = make(); await poll(); await poll();
  assert.equal(prompts, 1);
  active = { ...host, key: '123/start2' }; await poll(); await poll();
  assert.equal(prompts, 2);
  guard.stop();
});
