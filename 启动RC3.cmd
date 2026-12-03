@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
set "PROJECT=%~dp0project"
set "NODE=%PROJECT%\运行环境\node-v22.16.0-win-x64\node.exe"
if not exist "%NODE%" (
  echo [FAILED] Portable Node.js 22 is missing.
  pause
  exit /b 3
)
"%NODE%" "%PROJECT%\scripts\start-v59-rc1-server.mjs" --rc3-final-balance
set "EXIT_CODE=%ERRORLEVEL%"
echo [INFO] Server exit code %EXIT_CODE%.
pause
exit /b %EXIT_CODE%
