@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0"
if errorlevel 1 exit /b 1
chcp 65001 >nul
set "NODE=%CD%\project\运行环境\node-v22.16.0-win-x64\node.exe"
if not exist "%NODE%" set "NODE=node.exe"
"%NODE%" "project\scripts\run-v59-validation.mjs"
set "RC=%ERRORLEVEL%"
popd
pause
exit /b %RC%
