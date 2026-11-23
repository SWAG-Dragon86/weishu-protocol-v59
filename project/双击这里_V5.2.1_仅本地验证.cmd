@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\Start-V5.2.1-Windows.ps1" -Mode Local %*
set "EC=%ERRORLEVEL%"
echo.
echo [V5.2.1] Exit code: %EC%. Results ZIP is inside this folder.
pause
exit /b %EC%
