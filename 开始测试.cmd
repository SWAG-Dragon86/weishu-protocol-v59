@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "ROOT=%~dp0"
set "SCRIPT=%ROOT%project\scripts\Start-V5.8-Windows.ps1"
set "PS_EXE=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
set "EXIT_CODE=0"
if not exist "%PS_EXE%" goto :no_powershell
if not exist "%SCRIPT%" goto :no_script
pushd "%ROOT%"
if errorlevel 1 goto :no_folder

echo [V5.8] One-run native P0-P2 study and authoritative source audit.
"%PS_EXE%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%"
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" goto :failed
echo [EXECUTED] Research completed; official 300-stack Boss acceptance remains BLOCKED.
echo [UPLOAD] V5.8_P0P2_RESULTS.zip next to this launcher.
goto :done
:failed
echo [FAILED] Exit code: %EXIT_CODE%
echo [UPLOAD] Use the diagnostics path printed for this run.
echo [LOGS] project\results\v58-runs
goto :done
:no_powershell
set "EXIT_CODE=3"
echo [FAILED] Windows PowerShell 5.1 not found.
goto :end
:no_script
set "EXIT_CODE=4"
echo [FAILED] V5.8 launcher script missing.
goto :end
:no_folder
set "EXIT_CODE=5"
echo [FAILED] Cannot open package folder.
goto :end
:done
popd
:end
echo.
pause
exit /b %EXIT_CODE%
