import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {createAudioMeter, compileWindowsMeter} from '../audio-meter.mjs';
import {runFile} from '../deployment.mjs';

test('each input frequency animates its band and silence restores zero', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'agy-spectrum-'));
  t.after(() => rm(temp, {recursive: true, force: true}));
  if (process.platform === 'win32') {
    const bin = join(temp, 'check.exe');
    await compileWindowsMeter(bin, ['/main:CheckSpectrum', fileURLToPath(new URL('audio-spectrum.cs', import.meta.url))]);
    await runFile(bin, []);
    return;
  }
  const bin = join(temp, 'check');
  await runFile('/usr/bin/xcrun', ['clang', '-fobjc-arc', '-O2', '-mmacosx-version-min=14.2',
    '-framework', 'Foundation', '-framework', 'CoreAudio', '-framework', 'Accelerate',
    fileURLToPath(new URL('audio-spectrum.m', import.meta.url)), '-o', bin]);
  await runFile(bin, []);
});

test('the meter runs only when enabled and needed, ignoring cancelled starts', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'agy-meter-'));
  t.after(() => rm(temp, {recursive: true, force: true}));
  const fixture = join(temp, 'fake-meter.cjs');
  await writeFile(fixture, "console.log('10 20 30 40 50 60 70 80'); setInterval(() => {}, 1000)");
  const bin = [process.execPath, fixture];
  let starts = 0, resolve;
  const frames = [];
  const meter = createAudioMeter(frame => frames.push(frame), () => {
    starts++;
    return new Promise(done => { resolve = done; });
  });
  t.after(() => meter.sync(false, false));
  meter.sync(false, true);
  meter.sync(true, false);
  assert.equal(starts, 0);
  meter.sync(true, true);
  meter.sync(false, true);
  resolve(bin);
  await delay(20);
  assert.deepEqual(frames, [null]);
  meter.sync(true, true);
  meter.sync(true, true);
  assert.equal(starts, 2);
  resolve(bin);
  for (let i = 0; i < 100 && meter.status !== 'ready'; i++) await delay(10);
  assert.deepEqual(frames.at(-1), [10,20,30,40,50,60,70,80]);
  meter.sync(true, false);
  assert.equal(meter.status, 'idle');
  assert.equal(frames.at(-1), null);
});
