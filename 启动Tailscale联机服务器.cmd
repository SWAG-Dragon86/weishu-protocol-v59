@echo off
chcp 65001 >nul
setlocal
set "PROJECT=%~dp0project"
set "NODE=%PROJECT%\运行环境\node-v22.16.0-win-x64\node.exe"
set "TAILSCALE=%ProgramFiles%\Tailscale\tailscale.exe"
if not exist "%NODE%" (
  echo 找不到内置 Node.js，请检查工程目录。
  pause
  exit /b 1
)
if not exist "%TAILSCALE%" (
  echo 请先安装并登录 Tailscale。
  pause
  exit /b 1
)
echo 卫戍协议：蜕变 V1.2.2 联机服务器
echo Tailscale 地址：
"%TAILSCALE%" ip -4
echo 参与者访问 http://^<上方地址^>:27592/，输入房间密钥。
echo 主机可只运行服务器，由任意玩家创建房间。
powershell.exe -NoProfile -Command "try { if ((Invoke-RestMethod 'http://127.0.0.1:27592/healthz' -TimeoutSec 2).ok) { exit 0 } } catch {}; exit 1" >nul 2>nul
if not errorlevel 1 (
  echo 游戏服务器已经运行，无需重复启动。
  pause
  exit /b 0
)
set "HOST=0.0.0.0"
set "PORT=27592"
"%NODE%" "%PROJECT%\scripts\start-v59-economy-v2.mjs"
pause
