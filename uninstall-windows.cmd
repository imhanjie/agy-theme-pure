@echo off
rem Leave the batch context before PowerShell removes the installed copy.
(goto) 2>nul & cd /d "%TEMP%" && "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-windows.ps1" -Uninstall
