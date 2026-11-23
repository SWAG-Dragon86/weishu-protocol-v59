@echo off
setlocal DisableDelayedExpansion
set "ROOT=%~dp0"
set "SCRIPT=%ROOT%project\scripts\Start-V5.3.3-Windows.ps1"
set "PS_EXE=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
set "EXIT_CODE=0"
pushd "%ROOT%"
if errorlevel 1 (
 echo [ERROR] Cannot open this folder.
 set "EXIT_CODE=2"
 goto :finish
)
if not exist "%SCRIPT%" (
 echo [ERROR] Launcher script is missing.
 set "EXIT_CODE=3"
 goto :finish
)
echo [V5.3.3] Native Match ledger and round-15 economy study.
"%PS_EXE%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%"
set "EXIT_CODE=%ERRORLEVEL%"
if "%EXIT_CODE%"=="0" (
 echo [SUCCESS] Upload the result ZIP alongside this launcher.
) else (
 echo [FAILED] Upload the diagnostic ZIP alongside this launcher.
)
:finish
echo Press any key to close.
pause >nul
popd
endlocal & exit /b %EXIT_CODE%
