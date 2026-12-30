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
if not defined HOST set "HOST=0.0.0.0"
if not defined PORT set "PORT=27592"
echo Weishu Protocol V1.2.1 Windows playtest
echo Preferred host port: %PORT% - actual game URL will be printed after launch.
echo 2D fallback: add ?board=2d to the actual game URL.
echo Share the printed LAN address and the room code with the other players.
"%NODE%" "%PROJECT%\scripts\start-v59-economy-v2.mjs" --open-browser
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" pause
exit /b %EXIT_CODE%
