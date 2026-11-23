@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
echo [V5.0] Starting repaired Windows launcher (Native)...
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\Start-V5.0-Windows.ps1" -Mode Native -RepoPath "%~1"
set "WS_EXIT=%ERRORLEVEL%"
echo.
echo [V5.0] Exit code: %WS_EXIT%
echo [V5.0] See results folder and V5.0_...ChatGPT.zip.
pause
exit /b %WS_EXIT%
