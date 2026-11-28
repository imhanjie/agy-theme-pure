import {spawn, execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {access, mkdir, readFile, rename, rm} from 'node:fs/promises';
import {homedir, release} from 'node:os';
import {join, dirname} from 'node:path';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, 'audio-meter.m');
const plist = join(here, 'audio-meter.plist');
const bundled = join(here, 'audio-meter');

async function build(output, archFlags) {
  // Pass the plist path as its own argument so paths with commas work as well.
  await run('/usr/bin/xcrun', ['clang', '-fobjc-arc', '-O2', '-mmacosx-version-min=14.2', ...archFlags,
    '-framework', 'Foundation', '-framework', 'CoreAudio', '-framework', 'Accelerate',
    '-Xlinker', '-sectcreate', '-Xlinker', '__TEXT', '-Xlinker', '__info_plist', '-Xlinker', plist, source, '-o', output]);
  await run('/usr/bin/codesign', ['--force', '--sign', '-', '--identifier', 'com.agy-theme-pure.audio-meter', output]);
}

async function executable() {
  try { await access(bundled, constants.X_OK); return bundled; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const key = createHash('sha256').update(await readFile(source)).update(await readFile(plist)).update(process.arch).digest('hex');
  const directory = join(homedir(), 'Library', 'Caches', 'agy-theme-pure', 'audio');
  const binary = join(directory, key);
  try { await access(binary, constants.X_OK); return binary; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  await mkdir(directory, {recursive: true, mode: 0o700});
  const temp = binary + '.' + process.pid;
  try { await build(temp, []); await rename(temp, binary); }
  finally { await rm(temp, {force: true}); }
  return binary;
}

// A single system tap feeds all visible conversation windows.
export function createAudioMeter(onFrame, resolveBinary = executable) {
  let child, generation = 0, active = false, failed = false, status = 'idle';
  async function start(ticket) {
    try {
      const [major, minor] = release().split('.').map(Number);
      if (major < 23 || (major === 23 && minor < 2)) { status = 'unsupported'; failed = true; return; }
      const binary = await resolveBinary();
      if (ticket !== generation) return;
      const process = spawn(binary, [], {stdio: ['ignore', 'pipe', 'ignore']});
      child = process;
      const lines = createInterface({input: process.stdout});
      lines.on('line', line => {
        if (ticket !== generation) return;
        const bands = line.split(' ').map(Number);
        if (bands.length === 8 && bands.every(n => Number.isInteger(n) && n >= 0 && n <= 100)) {
          status = 'ready';
          onFrame(bands);
        }
      });
      function ended() {
        if (ticket !== generation) return;
        child = undefined;
        failed = true;
        status = 'unavailable';
        onFrame(null);
      }
      process.once('error', ended);
      process.once('exit', ended);
    } catch {
      if (ticket === generation) { failed = true; status = 'build-error'; onFrame(null); }
    }
  }
  return {
    get status() { return status; },
    sync(enabled, needed) {
      if (!enabled) failed = false;
      const want = enabled && needed;
      if (want === active) return;
      active = want;
      generation++;
      if (want && !failed) { status = 'starting'; void start(generation); }
      else {
        child?.kill();
        child = undefined;
        if (!failed) status = 'idle';
        onFrame(null);
      }
    }
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === '--build') {
  await build(bundled, ['-arch', 'arm64', '-arch', 'x86_64']);
}
