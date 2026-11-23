# V5.9 进化与自然经营增量文件清单

## 源文件

| 变更 | 路径 | 职责 |
| --- | --- | --- |
| 新增 | `src/v59-research-evolution.mjs` | 八条候选路线的原生事件、收益和归属 |
| 新增 | `src/v59-confirmed-loadout.mjs` | 按已锁定的技能和模组 ID 映射同名同身份干员 |
| 新增 | `scripts/patch-v59-evolutions.mjs` | 固定提交上的增量补丁与文件哈希 |
| 新增 | `scripts/run-v59-research-browser.mjs` | Chrome 预设场的选项点击与 BattleSpec 链路 |
| 新增 | `test/v59-research-evolution.test.mjs` | 15 项原生选择、战斗和边界验证 |
| 修改 | `src/v57-route-runtime.mjs`、`src/v58-live-route-bridge.mjs` | 研究选项启用、Battle 投影和暂停状态 |
| 修改 | `client-v58/weishu-routes.js` | 现有进化面板的研究状态文字 |
| 修改 | `scripts/run-v59-native-paired.mjs` | 过渡经营、已锁定配置、战斗证据和同局共享池研究 |
| 修改 | `scripts/run-v59-validation.mjs`、`scripts/Start-V5.8-Windows.ps1` | 应用原生适配和运行版本回归 |

## 固定引擎私有副本

- 新增 `server/sim/weishuResearchEvolution.js` 和 `.weishu-v59-evolutions.json`。
- 修改 `server/sim/Battle.js`、`server/sim/content/devices.js`、`server/sim/content/bonds/core.js`、`server/sim/content/bonds/regulation.js`。补丁记录前后哈希。
- 同步 `server/match/weishuV57.mjs`、`server/match/weishuV58.mjs`、`public/js/weishu-routes.js` 及原有 V5.7/V5.8 补丁清单。

## 证据与入口

- 新增本目录的进展说明、22 条路线状态、122 张卡运行证据、锁定数据校验及三份回归日志。
- 新增 `results/v59-native-*/` 的对照复测和 Boss 结果，以及 `results/v59-route-browser-*/` 的浏览器记录。保留失败场。
- 更新上层 `V5.9_README.md` 和 `CODEX_HANDOFF.md` 的当前入口。
- 移动 0 个，删除 0 个。外层 CMD 原路径保留，V5.0 正式数据及固定上游提交校验通过。
