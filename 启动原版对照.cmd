@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "ROOT=%~dp0"
set "SCRIPT=%ROOT%project\scripts\Start-V5.4-Server-Windows.ps1"
set "PS_EXE=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
set "EXIT_CODE=0"
if not exist "%SCRIPT%" goto :missing
if not exist "%PS_EXE%" goto :missing
"%PS_EXE%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" -Mode Original
set "EXIT_CODE=%ERRORLEVEL%"
goto :end
:missing
set "EXIT_CODE=3"
echo [FAILED] Windows PowerShell or V5.4 server helper is missing.
:end
echo [INFO] Server process exit code: %EXIT_CODE%
echo Press any key to close this window.
pause >nul
endlocal & exit /b %EXIT_CODE%
