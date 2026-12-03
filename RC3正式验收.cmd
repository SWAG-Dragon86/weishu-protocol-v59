@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
set "PROJECT=%~dp0project"
set "NODE=%PROJECT%\运行环境\node-v22.16.0-win-x64\node.exe"
if not exist "%NODE%" exit /b 3
if "%~1"=="" (
  "%NODE%" "%PROJECT%\scripts\run-v59-rc3-acceptance.mjs" --rc3-final-balance
) else (
  "%NODE%" "%PROJECT%\scripts\run-v59-rc3-acceptance.mjs" --rc3-final-balance "--approval=%~f1"
)
set "EXIT_CODE=%ERRORLEVEL%"
pause
exit /b %EXIT_CODE%
