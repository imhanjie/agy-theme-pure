import assert from 'node:assert/strict';
import {execFile, spawn} from 'node:child_process';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {promisify} from 'node:util';
import test from 'node:test';
import {createReopenGuard} from '../reopen.mjs';

test('Windows normally closes a new GUI host and relaunches that executable once', {skip: process.platform !== 'win32'}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'agy cold start-'));
  const exe = join(dir, 'TestWorkbench.exe');
  const log = join(dir, 'launches.txt');
  const source = join(dir, 'Host.cs');
  const compiler = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe');
  const previous = process.env.AGY_APP_PATH;
  process.env.AGY_APP_PATH = exe;
  let reopened = 0;
  const guard = createReopenGuard(dir, {onReopened: () => reopened++});
  t.after(async () => {
    guard.stop();
    if (previous === undefined) delete process.env.AGY_APP_PATH;
    else process.env.AGY_APP_PATH = previous;
    await rm(source, {force: true});
    await rm(dir, {recursive: true, force: true, maxRetries: 15, retryDelay: 100});
  });
  await writeFile(source, `
    using System;
    using System.IO;
    using System.Windows.Forms;
    class Host : Form {
      protected override bool ShowWithoutActivation { get { return true; } }
      [STAThread] static void Main(string[] args) {
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        var form = new Host { Opacity = 0, Text = "Theme test" };
        form.Shown += delegate { File.AppendAllText(Path.Combine(dir, "launches.txt"), "start " + String.Join(" ", args) + "\\n"); };
        form.FormClosed += delegate { File.AppendAllText(Path.Combine(dir, "launches.txt"), "closed\\n"); };
        var timer = new Timer { Interval = 100 };
        timer.Tick += delegate { if (!File.Exists(Path.Combine(dir, "Host.cs"))) form.Close(); };
        timer.Start();
        Application.Run(form);
      }
    }`);
  await promisify(execFile)(compiler, ['/nologo', '/target:winexe', '/reference:System.Windows.Forms.dll', '/out:' + exe, source], {windowsHide: true});
  const child = spawn(exe, [], {stdio: 'ignore'});
  await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    await guard.check();
    if ((await readFile(log, 'utf8').catch(() => '')).includes('--remote-debugging-port=0')) break;
    await delay(200);
  }
  assert.equal(reopened, 1);
  assert.deepEqual((await readFile(log, 'utf8')).trimEnd().split('\n'), [
    'start ', 'closed', 'start --remote-debugging-address=127.0.0.1 --remote-debugging-port=0'
  ]);
});
