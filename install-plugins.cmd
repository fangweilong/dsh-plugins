@echo off
rem One-click install. Double-click this file. Arguments are passed through to
rem install-plugins.ps1, for example: install-plugins.cmd -DryRun
setlocal
set "SCRIPT=%~dp0install-plugins.ps1"

where pwsh >nul 2>nul
if %errorlevel%==0 (
    pwsh -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" %*
) else (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" %*
)

set "CODE=%errorlevel%"
echo.
pause
exit /b %CODE%
