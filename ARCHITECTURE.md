# V5.8 工程架构

```text
游戏 CMD → Start-V5.4-Server-Windows.ps1 → Stronghold-Protocol/server/index.js
  HTTP → public/index.html → public/js/main.js → WeishuRouteHost
  WebSocket → Lobby / Match host → shared/protocol.js → Match.handle
    Match → V5.4 经济与回合挂接 → PlayerState / pool / native inventory
          → V5.7 进化目录与事务 → V5.8 公开和私人状态、g.weishu.route
          → Battle 或客户端战斗 → 结算
测试 CMD → Start-V5.8-Windows.ps1 → pin / 补丁 / 单元 / 原生研究 / V5.8 准入
  V5.0 锁定数据 → ssot.mjs → 来源审计和研究阵容 → 准入报告
```

## 数据边界

`project/src/ssot.mjs` 根据 `canonical.lock.json` 校验九个正式载荷。卡牌、大小盟约、路线、机制、规则、拒绝条目、冲突和来源各自有独立文件。锁自身由本次 SHA-256 前后对比单独验证。目录内 `v44-audit-input.json` 是历史计算输入，供 `audit-v44.mjs` 读取。上游的 `Stronghold-Protocol/data/` 是原生 Match 基础数据，游戏启动仍加载这套数据。当前未把 122 张卡的自定义面板和技能整体覆盖到原生卡池。

`run-v56-natural-bridge.mjs` 用正式来源约束研究目标阵容，再用原生 Match 的实际商店与库存执行事务。V5.2 的参数网格、适配器的历史装备、V5.5 的 300 层候选 Boss 样本沿各自研究入口读取。

## 运行模块

| 代码 | 调用与职责 |
| --- | --- |
| `Stronghold-Protocol/server/index.js`、`server/lobby.js` | HTTP 静态资源、房间和 WebSocket 会话，委托原生 Match 或匹配宿主 |
| `server/match/Match.js`、`PlayerState.js`、`pool.js` | 四席状态、阶级与库存、商店、装备、精锐合成、回合切换 |
| `src/weishu-v54-native.mjs` → `server/match/weishuV54.mjs` | 活跃的自定义经济挂接。签名库存允许超额，保留原生归还与守恒。出售反馈按玩家记录。第 15 回合起补五次基础刷新，独立记账。原生隐藏 Boss 条件保留，普通分支在第 14 回合 Boss 后进入无尽 |
| `src/v57-catalog.mjs`、`src/v57-route-runtime.mjs` → 引擎同目录模块 | 22 条路线目录、200 层和六名不同成员的资格、同大盟约互斥、选择账本、获准效果处理器接口 |
| `src/v58-live-route-bridge.mjs` → `weishuV58.mjs` | 包装 Match 的消息与公开状态方法，给玩家私人状态补路线选项，拒绝正式模式里的未实现选项 |
| `client-v58/weishu-routes.js`、`.css` | 补丁复制到 `public/js/`、`public/css/`。原生主页面挂载组件，读取 `weishuEvolution`，通过网络发送 `g.weishu.route` |
| `server/sim/Battle.js`、`server/match/match/clientCombat.js` | 上游战斗与客户端结算通道。V5.8 探针用服务端原生 Battle，普通游戏保留上游客户端战斗路径 |
| `scripts/patch-v54-engine.mjs`、`patch-v57-engine.mjs`、`patch-v58-engine.mjs` | 按顺序向固定引擎副本挂接 V5.4、V5.7、V5.8。补丁清单和原始备份用于检查和重复执行 |
| `src/v57-ssot-blockers.mjs`、`src/v58-strict-acceptance.mjs` | 读取锁定来源、核对玩家凭据和同局原生证据。验收脚本单独汇总工程执行状态与正式准入状态 |

引擎表中的 `server/` 和 `public/` 路径相对于 `project/Stronghold-Protocol/`。其余路径相对于 `project/`。两个游戏模式设置相同的引擎路径，在启动前分别启用或关闭 V5.4、V5.7、V5.8 开关。伤害减免公式位于上游 server/sim/attack/calculation.js，战斗结算由 Battle 与相邻攻击模块执行。随包引擎以 `.yoshu-source-revision` 记录固定版本，V5.8 清单覆盖补丁的七个文件。

## 测试和历史引用

- 当前一键入口在补丁之后先运行 V5.7 路线事务和 V5.8 协议探针，再运行项目与适配器的单元测试。V5.4 库存、V5.5 隐藏分支、V5.6 成对经济和原生普通波、V5.5 候选 Boss 相继执行。最后运行 V5.7 证据审计、V5.8 原生短战斗和正式准入汇总。
- `src/economy.mjs`、`dynamic-pool.mjs`、`v53*` 属于逐代研究。V5.3.2 与 V5.3.3 的权重函数形似，但售后标记属性和库存读写有差异。V5.3 与 V5.3.1 的种子辅助函数相同，周边抽牌与回合模型不同。保留历史复现入口以及目前运行所依赖的 V5.4 实现。
- `upstream-adapter/bin/run-native-v4*.mjs` 和 `run-native-v5*.mjs` 有旧版、研究脚本和专项文档入口。V5.5 候选 Boss 调用旧原生跑手并复用 V5.2 网格校验。 `run-v58-offline-audit.mjs` 可独立复核随包的 V5.6 用户经济证据。
- `test/v521-increment.test.mjs` 读取 V5.2 的 910 场历史状态。 `test/v57-p0-p2-integrity.test.mjs` 与离线审计读取 `evidence/v56-user-results/`。 `run-v51-economy-audit.mjs` 读取 `sources/` 内的装备来源记录。 `extract-v44-evidence.py` 可从历史 ZIP 重建单独的审计输入。移动这些文件会影响现有入口。
- 导入的文件级清单见 [依赖图](project/reports/v58-maintenance/module-dependencies.json)。表达式动态导入由各运行脚本和实测补充。仅观察到无当前启动器引用的入口应保留，历史脚本仍可以被手动调用。

| 其他入口 | 职责和调用关系 |
| --- | --- |
| scripts/validate-ssot.mjs、seal-ssot.mjs | 前者校验锁和正式记录。后者写锁，需要正式数据维护授权，当前启动流程不会调用 |
| scripts/build-ssot.py、card-audit.py、harvest-original-data.mjs | 数据生成与采集工具。引用资料来自 sources 或固定上游，生成、候选与正式审批分别维护 |
| scripts/run-v51-sweep.mjs、run-v52-tests.mjs、run-v521-tests.mjs、run-v522-attr.mjs | V5.1 至 V5.2.2 的参数网格、增量与补跑。网格模块计算方案，适配器执行原生战斗 |
| scripts/run-v53-dynamic.mjs、run-v531-study.mjs | 用不同的模拟器测动态权重和售后反馈。直接命令入口与历史版本关联，不被现行游戏调用 |
| scripts/run-v532-native-match.mjs、run-v533-native-ledger.mjs、run-v533-round15-native.mjs | 独立运行对应的实验适配器。V5.3.3 额外有外层历史 CMD |
| scripts/run-v54-native-ledger.mjs、run-v55-p0-edges.mjs | 当前流程仍使用的库存守恒、刷新与隐藏 Boss 分支探针 |
| scripts/run-v56-natural-bridge.mjs、run-v56-paired-audit.mjs、run-v56-native-economic-probes.mjs | 成对经济、策略对比及 R30 真实普通战斗探针。使用独立输出与证据字段 |
| scripts/run-v57-integrated-audit.mjs、run-v58-offline-audit.mjs | V5.7 接受显式证据目录或读取随包归档。V5.8 离线审计只复核已有证据，未进入本轮一键跑手 |
| scripts/run-v58-native-transport.mjs、run-v58-real-flow.mjs、run-v58-final-gate.mjs | 分别验证消息路由、真实服务器战斗和证据准入 |
| upstream-adapter/bin/patch-upstream.mjs、src/kjerag-native.mjs、src/v44-telemetry.mjs、src/v50-native-ledger.mjs | 早期上游补丁、谢拉格候选实验、原生战斗事件记录、伤害来源分账。由旧版和专项跑手读取 |
| upstream-adapter/legacy/v3.9/run-native.mjs | 历史快照。现行程序与测试没有运行入口引用它，归档位置下的相对导入缺失 |
