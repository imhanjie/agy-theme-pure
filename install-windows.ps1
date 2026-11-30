param([switch]$Uninstall)

$ErrorActionPreference = 'Stop'

function Test-NodeRuntime([string]$node) {
    if (!$node -or !(Test-Path -LiteralPath $node -PathType Leaf)) { return $false }
    if (!$Uninstall -and !(Test-Path -LiteralPath (Join-Path (Split-Path $node) 'node_modules\npm\bin\npm-cli.js'))) { return $false }
    $version = & $node -p process.versions.node
    return ($LASTEXITCODE -eq 0 -and [version]$version -ge [version]'22.13.0')
}

function Get-NodeRuntime {
    $systemNode = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($systemNode -and (Test-NodeRuntime $systemNode.Source)) { return $systemNode.Source }

    $root = Join-Path $env:USERPROFILE '.gemini\antigravity\agy-theme-pure\runtime'
    if ($Uninstall) {
        foreach ($dir in (Get-ChildItem -LiteralPath $root -Directory -Filter 'node-*-win-*' -ErrorAction SilentlyContinue)) {
            $node = Join-Path $dir.FullName 'node.exe'
            if (Test-NodeRuntime $node) { return $node }
        }
    }
    $arch = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
    $checksums = @{
        x64   = 'e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f'
        arm64 = 'b3cc74a295b39d4f273271e96f58c06dd2b35757ca12abec64c7d0598b434f14'
    }
    if (!$checksums.ContainsKey($arch)) { throw "No bundled runtime for $arch. Install Node.js 22.13 or newer and retry." }
    $version = 'v24.22.3'
    $name = "node-$version-win-$arch"
    $destination = Join-Path $root $name
    $node = Join-Path $destination 'node.exe'
    if (Test-NodeRuntime $node) { return $node }

    $stage = Join-Path $root ('.download-' + [Guid]::NewGuid().ToString('N'))
    [void][IO.Directory]::CreateDirectory($stage)
    try {
        Write-Host "Downloading Node.js $version ($arch) from nodejs.org..."
        $archive = Join-Path $stage "$name.zip"
        $ProgressPreference = 'SilentlyContinue'
        Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$version/$name.zip" -OutFile $archive
        if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $checksums[$arch]) {
            throw 'The Node.js download failed SHA-256 verification. Run the installer again.'
        }
        & (Join-Path $env:SystemRoot 'System32\tar.exe') -xf $archive -C $stage
        if ($LASTEXITCODE -ne 0) { throw 'Could not extract the Node.js download.' }
        try { [IO.Directory]::Move((Join-Path $stage $name), $destination) }
        catch { if (!(Test-NodeRuntime $node)) { throw } } # Another installer may have finished first.
    } finally {
        if ((Split-Path (Resolve-Path -LiteralPath $stage).Path) -eq $root) {
            Remove-Item -LiteralPath $stage -Recurse -Force
        }
    }
    return $node
}

try {
    $node = Get-NodeRuntime
    $env:Path = (Split-Path $node) + ';' + $env:Path
    $entry = Join-Path $PSScriptRoot 'install.mjs'
    if ($Uninstall) { & $node $entry uninstall }
    else { & $node $entry install --launch }
    exit $LASTEXITCODE
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
