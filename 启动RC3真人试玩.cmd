@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
set "PROJECT=%~dp0project"
set "NODE=%PROJECT%\运行环境\node-v22.16.0-win-x64\node.exe"
if not exist "%NODE%" (
  echo [FAILED] Portable Node.js 22 is missing. Extract the entire Windows playtest ZIP.
  pause
  exit /b 3
)
if not defined HOST set "HOST=0.0.0.0"
if not defined PORT set "PORT=27591"
set "SP_TEST_MODE=0"
set "SP_STUDIO=off"
set "OPEN_BROWSER="
if /I "%~1"=="--open-browser" set "OPEN_BROWSER=--open-browser"
echo RC3 human playtest
echo Host browser: http://127.0.0.1:%PORT%/
echo 2D fallback: http://127.0.0.1:%PORT%/?board=2d
echo Share the printed LAN address and the room code with the other three players.
"%NODE%" "%PROJECT%\scripts\start-v59-rc1-server.mjs" --rc3-human-playtest %OPEN_BROWSER%
set "EXIT_CODE=%ERRORLEVEL%"
echo [INFO] Server exit code %EXIT_CODE%.
if defined OPEN_BROWSER if "%EXIT_CODE%"=="0" exit /b 0
pause
exit /b %EXIT_CODE%
