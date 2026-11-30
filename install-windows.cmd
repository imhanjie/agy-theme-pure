@echo off
setlocal
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-windows.ps1"
if not errorlevel 1 exit /b 0
echo.
echo Installation failed. See the message above.
pause
exit /b 1
