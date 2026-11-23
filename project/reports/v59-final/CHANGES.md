# V5.9 本轮文件变更

| 类型 | 文件 |
| --- | --- |
| 修改 | `src/v57-route-runtime.mjs`、`src/v58-live-route-bridge.mjs`、`src/v59-research-evolution.mjs` |
| 修改 | `client-v58/weishu-routes.js`、`scripts/patch-v58-engine.mjs`、`scripts/patch-v59-evolutions.mjs` |
| 修改 | `scripts/run-v59-native-paired.mjs`、上层 `V5.9_README.md`、`CODEX_HANDOFF.md` |
| 新增 | `scripts/run-v59-card-paths.mjs`、`scripts/run-v59-final-browser.mjs` |
| 新增 | `test/v59-final-routes.test.mjs`、`test/v59-aurora-stock.test.mjs` |
| 修改 | 引擎 `server/match/weishuV57.mjs`、`server/match/weishuV58.mjs`、`shared/protocol.js`、`public/js/weishu-routes.js` |
| 修改 | 引擎 `server/sim/Battle.js`、`server/sim/weishuResearchEvolution.js`、`server/sim/content/bonds/regulation.js` |
| 新增受管补丁 | 引擎 `server/sim/ai.js`、`server/sim/battle/lifecycle.js`、`server/sim/content/tokens.js`，原始文件保留路径 |
| 修改 | 引擎 `test/e2e/fastServer.mjs`，增加专用测试房间的固定种子和高层数夹具 |
| 修改 | 引擎 `.weishu-v57-patch-manifest.json`、`.weishu-v58-patch-manifest.json`、`.weishu-v59-evolutions.json`，同步源文件哈希 |
| 新增证据 | `reports/v59-final/`、`results/v59-card-paths-*/`、`results/v59-final-browser-*/`、`results/v59-native-*/` 的本轮结果 |

移动 0 项，删除 0 项。保留旧结果和失败样本。三份 Windows CMD 启动方式继续可用。
