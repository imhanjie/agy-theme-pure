import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {powershell, windowsExecutable} from './platform.mjs';

// Keep one shell while waiting for a normal launch. A poll with no matching
// window only enumerates processes by name; CIM is needed only for a new window.
const monitorScript = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
$exe = $env:AGY_APP_PATH
$name = [IO.Path]::GetFileNameWithoutExtension($exe)
$session = [Diagnostics.Process]::GetCurrentProcess().SessionId
$known = $null
while ($null -ne ($request = [Console]::ReadLine())) {
  try {
    $hostInfo = $null
    $closed = $false
    $list = [Diagnostics.Process]::GetProcessesByName($name)
    try {
      foreach ($p in $list) {
        if ($p.SessionId -ne $session -or $p.HasExited) { continue }
        $isKnown = $known -and $known.pid -eq $p.Id
        if (!$isKnown -and $p.MainWindowHandle -eq 0) { continue }
        if ($p.MainModule.FileName -ne $exe) { continue }
        $started = ([DateTimeOffset]$p.StartTime).ToUnixTimeMilliseconds()
        $key = "$($p.Id)/$started"
        if ($key -ne $known.key) {
          $row = Get-CimInstance Win32_Process -Filter "ProcessId=$($p.Id)" -Property CommandLine
          if (!$row.CommandLine -or $row.CommandLine -match '\s"--type=|\s--type=') { continue }
          # Leave explicit profiles and launches with arguments (e.g. deep links) alone.
          $argsText = ($row.CommandLine -replace '^\s*(?:"[^"]+"|\S+)\s*', '').Trim()
          $known = @{pid=$p.Id; startedAt=$started; key=$key; app=$exe; hasArguments=($argsText.Length -gt 0);
                     debug=($argsText -match '--remote-debugging-(port|pipe)\b')}
        }
        $hostInfo = $known
        if ($request -eq "quit $key" -and !$known.hasArguments -and $p.MainWindowHandle -ne 0 -and
            ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - $started) -lt 12000) {
          $closed = $p.CloseMainWindow()
        }
        break
      }
    } finally { foreach ($p in $list) { $p.Dispose() } }
    if (!$hostInfo) { $known = $null }
    if ($request -eq 'current') { $reply = $hostInfo } else { $reply = $closed }
    if ($null -eq $reply) { [Console]::WriteLine('null') }
    else { [Console]::WriteLine((ConvertTo-Json -InputObject $reply -Compress)) }
  } catch { [Console]::WriteLine('{"error":true}') }
}`;

export function createWindowsHostMonitor() {
  let worker;
  function close() {
    worker?.child.kill();
    worker = undefined;
  }
  // The reopen guard issues one request at a time.
  async function request(command) {
    if (!worker) {
      const app = windowsExecutable();
      if (!app) return null;
      const child = spawn(powershell, ['-NoProfile', '-NonInteractive', '-Command', monitorScript], {
        env: {...process.env, AGY_APP_PATH: app}, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore']
      });
      const lines = createInterface({input: child.stdout})[Symbol.asyncIterator]();
      worker = {child, lines};
      const ended = () => { if (worker?.child === child) close(); };
      child.once('error', ended);
      child.once('exit', ended);
      child.stdin.on('error', ended);
    }
    const {child, lines} = worker;
    const timeout = setTimeout(() => child.kill(), 5000);
    try {
      child.stdin.write(command + '\n');
      const line = await lines.next();
      if (line.done) throw Error('Windows 启动检测已断开');
      const reply = JSON.parse(line.value);
      if (reply?.error) throw Error('Windows 启动检测暂时不可用');
      return reply;
    } finally { clearTimeout(timeout); }
  }
  return {current: () => request('current'), quit: host => request('quit ' + host.key), close};
}
