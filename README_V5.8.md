V5.9 开发副本请从 [V5.9 使用与验收说明](V5.9_README.md) 开始。

# 卫戍协议自定义工程 V5.8

本工程在固定的 Stronghold-Protocol 上游上运行自定义对局。Node.js 提供 HTTP、WebSocket、房间与对局调度，浏览器客户端运行原版界面与 V5.8 进化组件。研究与验收使用 JavaScript，部分历史数据整理使用 Python。

## Windows 启动

- 双击 `启动游戏.cmd` 进入 V5.8 自定义模式。
- 双击 `启动原版对照.cmd` 使用同一上游副本运行对照模式。服务地址以命令窗口提示为准，通常是 [本机 3000 端口](http://localhost:3000/)。
- 双击 `开始测试.cmd` 执行当前完整 P0–P2 流程，约束检查通过后在包根生成 `V5.8_P0P2_RESULTS.zip`。正式 300 层 Boss 验收状态单独写入 JSON。
- `历史测试_V5.3.3.cmd` 和 `project/双击这里_V5.*.cmd` 对应旧版本。历史启动器的输出按各版本命名。

需要 Windows PowerShell 5.1、Node.js 22 或兼容更新版。完整包内含便携 Node.js 22.16.0、上游副本与 Node 依赖。游戏入口在浏览器依赖缺少时运行随附的 `tools/vendor.mjs`。补装上游依赖时进入 `project/Stronghold-Protocol/`，使用该目录的锁文件执行 `npm ci --no-audit --no-fund`。固定上游标识是 `55f528e9fc4872388360ee85e13eca8594856204`。游戏素材的就绪程度取决于现有包，完整美术与音频未纳入本轮验证。

## 开发与验证

各命令从 `project/` 执行，可先将便携 Node 的目录加入当前 PowerShell 会话的 PATH。

```powershell
$env:Path = (Resolve-Path '.\运行环境\node-v22.16.0-win-x64').Path + ';' + $env:Path
node scripts/validate-ssot.mjs
$tests = @(Get-ChildItem test,upstream-adapter\test -File -Filter '*.test.mjs' | ForEach-Object FullName)
node --test @tests
```

完整测试的每轮输出位于 `project/results/v58-runs/<运行ID>/`。运行失败时以窗口打印的本轮诊断路径为准。包根结果 ZIP 供既有上传流程使用，记录最近一次发布的成功执行。随包历史输出见 `project/history/V5.8_原始交付输出/`。

| 位置 | 内容 |
| --- | --- |
| `project/data/` | V5.0 锁定正式数据与 V4.4 审计输入 |
| `project/src/`、`project/client-v58/` | 自定义挂接源代码、研究模块、进化界面源 |
| `project/Stronghold-Protocol/` | 固定版本的可运行上游副本、浏览器资源及依赖 |
| `project/scripts/`、`project/test/` | 补丁、启动器、现行及历版试验、回归 |
| `project/upstream-adapter/` | 历代原生战斗与数据采集适配 |
| `project/docs/`、`project/reports/` | 版本说明、审计结论、整理报告 |
| `project/evidence/`、`project/history/`、`project/legacy/`、`project/sources/`、`project/results/` | 原始证据、历史交付、早期源码包、来源台账与执行产物 |

当前 V5.8 可运行经济和无尽流程，并接入了 200 层路线选择界面与原生 Match 校验。自定义卡牌审批、22 条路线战斗效果及 300 层 Boss 正式验收的状态见 [开发状态](DEVELOPMENT_STATUS.md)。模块详情见 [架构](ARCHITECTURE.md)，接手工程先读 [Codex 交接](CODEX_HANDOFF.md)。
