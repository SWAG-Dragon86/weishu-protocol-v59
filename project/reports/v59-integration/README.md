# V5.9 整合、平衡与验收

四个种子的原生对局已形成四席同时八名场上目标精锐、每席 16 件合法取得的场上装备、主盟约达到 300 层的研究构筑。正式 Boss 试验与通过均为 0 场。路线数值和部分队伍的面板、装备组合、技能与模组仍待批准。

## A 四人成熟研究构筑

20261126 的原策略沿用固定四个目标盟约。原生开局抽签禁用了拉特兰及若干副盟约，空弦、莫斯提马、圣约送葬人、塑心和新约能天使在该局被排除。见行者在该期不进商店，极光在第二期下半缺原生定义。重复花钱刷新无法补齐这些名额。

自动经营现可在开局按原生禁用结果和实际库存选择四个目标盟约。候选模式从固定上游第一期移植同身份极光的普通和精锐记录、技能与驻守，只在研究数据视图增加她的独立库存。前期站位复用原生布局规划和换位接口，已获得的正常晋升奖励从 R6 可按需要购买，后期装备复用规则继续保留。普通玩家的操作入口和原生费用规则保持原样。

| 种子 | R50 每席 8 精锐 / 16 装备 | 各席主盟约及层数 | 同局研究 Boss |
| --- | --- | --- | --- |
| 20261124 | 四席 | 谢拉格 717、拉特兰 5719、萨尔贡 757、阿戈尔 1072 | 8.53 秒清空 |
| 20261126 | 四席 | 谢拉格 832、萨尔贡 1893、叙拉古 3044、阿戈尔 1131 | 12.77 秒清空 |
| 20261127 | 四席 | 谢拉格 863、萨尔贡 325、卡西米尔 1023、阿戈尔 824 | 24.07 秒清空 |
| 20261134 | 四席 | 谢拉格 823、拉特兰 3003、叙拉古 3082、萨尔贡 680 | 12.10 秒清空 |

20261124、20261126、20261127 的详细复跑分别记录了 215、204、206 场原生 Battle，以及 1,034、1,004、898 笔库存获得、合成、出售和盟约结算事件。四席的场上装备通过原生获取与穿戴回执检查，谢拉格八套批准技能和模组逐个与 Battle 输入核对。研究改进前的 20261124 在 R14 失败，历史结果仍在。20261125、20261128、20261132 和 20261133 采用新策略也未完成，分别终止于 R13、R14、R14 和 R15。[20261124 新账本](../../results/v59-native-1Pa9yP/20261124-mature-bridge-adaptive-layout.json) · [20261126 新账本](../../results/v59-native-vd4Owg/20261126-mature-bridge-adaptive-layout.json) · [20261127 新账本](../../results/v59-native-vd4Owg/20261127-mature-bridge-adaptive-layout.json) · [20261124 原失败账本](../../results/v59-native-mWNQyj/20261124-mature-bridge-reuse-gear.json) · [20261124 至 20261128 批次](../../results/v59-native-yB9kJ5/summary.json) · [20261132 至 20261134 批次](../../results/v59-native-uaVdmT/summary.json)

## B 逐卡原生行为

为 122 张建立普通、精锐各三种场景，共 **732 场、0 个 Battle 错误**。每种形态记录面板、实战攻速间隔、职业特性、天赋索引、技能次数、模组和装备，以及实际伤害类型、命中目标、治疗、护盾附加、召唤和状态事件。场景分别使用单目标、高物防多目标及同一高物防场的装备和盟约进化组合。

共 371 场观测到技能发动、160 场观测到治疗、43 场附加护盾、61 场部署召唤物、219 场对敌人施加状态，173 场命中多个目标。报告保留每个形态的触发证据和空项。被动天赋、冷门技能、模组所有分支和各卡的正式自定义面板仍需逐项核验。早露和深律沿用已有隔离候选实现。[122 卡逐形态矩阵](../../results/v59-combat-matrix-XLvaep/card-matrix.json) · [合法获取与出战底稿](../../results/v59-card-paths-ZoDZVx/report.json)

## C 22 条进化平衡研究

每条路线在 200、300、1001、1600 层走四种 60 秒场景，包含普通单体、高物防群体、高法抗群体及单体 Boss 标志目标。**352 组、1,760 场**比较无盟约、仅盟约、盟约与装备、路线及路线和装备五种输入。角色、随机种子和目标在组内匹配。记录持续 DPS、技能窗口 DPS、滚动五秒峰值、完整技能周期 DPS、对照差值和路线追加伤害。没有第二次同技能施放的场次保留空周期指标。

另跑四条条件路线的 16 组专项比较，分别用前方吞噬、可击杀敌人或协作阻挡核验其触发。合计 32 场。全部矩阵与专项未观察到有标记路线追加伤害的嵌套重入。基础矩阵的单 Boss 场使用带 Boss 标志的耐久目标。它用于比较伤害条件，正式共享血池使用 D 阶段原生 Boss。各路线未改数值，也不按总 DPS 齐平。[22 条路线矩阵](../../results/v59-combat-matrix-XLvaep/route-matrix.json) · [16 组条件触发专项](../../results/v59-combat-matrix-V7uLmY/route-focused.json)

原生伤害口径中，基础伤害额记作 `A`，有效防御或法抗为 `max(0, 面板值 − 固定穿透) × (1 − 百分比穿透)`。物理结算基础额为 `max(A − 有效防御, 0.05 × A)`，法术为 `max(A × (1 − min(100, 有效法抗) / 100), 0.05 × A)`。真伤跳过上述减免。随后按伤害类型应用实际增减伤、护盾和特殊结算。共享 Boss 血池只累计 `hpChanged` 记录的实扣血，原生单次限伤按结算额向上取整，达到 300,000 时取消整次命中。[伤害公式](../../Stronghold-Protocol/server/sim/attack/calculation.js) · [实际扣血与限伤](../../Stronghold-Protocol/server/sim/attack/health.js)

## D 同局 Boss

保留 20261126 原研究结果，15.1 秒清空 1,560,000 血量。新结果从四席自然养成的阵容直接进入独立研究 Boss 场，继承原干员、装备和层数。入场时各席已选择研究进化。20261124 研究场记录 84 次实扣血与 7 次技能启动。首个短场只看到拉特兰和阿戈尔的路线事件。萨尔贡在同局自然轮次已有实效记录，谢拉格的永冻需要 Boss 虚拟冻结窗口，本次 8.53 秒场未观察到它触发。

20261126 的 99 笔和 20261127 的 120 笔实扣血分别合计 1,560,000。20261126 永冻贡献 1,248,000（80%），叙拉古带盟约标记的伤害贡献 157,200（10.1%）。20261127 永冻贡献 431,500（27.7%），卡西米尔带盟约标记的伤害贡献约 103,371（6.6%）。永冻周期真伤按历史规则进入共享池及路线账本，玩家榜保持原生操作者归属。盟约带来的间接增伤可在 C 阶段配对矩阵查看。[20261126 实扣血与归属](../../results/v59-native-vd4Owg/20261126-mature-bridge-adaptive-layout.json) · [20261127 实扣血与归属](../../results/v59-native-vd4Owg/20261127-mature-bridge-adaptive-layout.json)

正式未开场。谢拉格的八套批准配装已验证，其余席位仍缺配装审批，路线数值尚无正式批准。当前四个研究构筑使用原局超过 300 层的层数，未人为改为 300 层。[20261124 Boss 实扣血和技能事件](../../results/v59-native-1Pa9yP/20261124-mature-bridge-adaptive-layout.json) · [15.1 秒原研究对照](../../results/v59-native-RLNduD/20261126-mature-bridge-reuse-gear.json)

## E 四 Chrome 与稳定性

受控预设场验证 22 个实际按钮、四页选择同步及服务器永久锁定。独立的 R1 联机用真实界面操作购买、部署、出售和刷新，战斗结算后重连。四客户端持续运行 181.7 秒，到达 R4，未记录意外断线。浏览器页面 JS 堆峰值约 86 MiB，服务器采样 RSS 为 116–130 MB。测试结束退出房间并开始了新局。

四浏览器商店夹具预置了待售品，实际点击购买三张伺夜并支付 9 金币，完成原生精锐合成、穿戴装备、部署狼群及重连。重连后同一精锐和同一狼群进入原生战斗规格，能够在浏览器部署事件中找到对应 UID，精锐所用技能、模组与装备也一致。已有帝国军团、皇帝国度在 1001 层战斗中重连的同步证据，以及四人共享 Boss 血池和无尽阶段证据。三项上游 GUI 专项因缺少游戏美术资源跳过。[22 条按钮专项](../../results/v59-browser-route-choices-sDsMmo/report.json) · [联机持续运行](../../results/v59-browser-4nbp77/report.json) · [商店、合成、重连与出战](../../results/v59-browser-route-choices-EDUijf/report.json) · [战斗实时重连](../../results/v59-final-browser-Ednjr2/report.json) · [共享血池与超千层](../../results/v59-final-browser-d7bhPe/report.json) · [上游 GUI 跳过记录](browser-elite-loadout.log)

## F 正式数值待批准

新增一份清单，列出锁定数据中仍待定的字段、实际研究系数、300 层对照、候选建议与完全缺失项。已经批准的正式规则和谢拉格套装沿用原记录。未发现可核实且尚未落实的新增正式数值。[集中待批准清单](pending-approval.json)

## G 回归与代码变更

Node.js 22.16.0 下 **241 项工程回归、75 项上游专项、57 项原生对照**通过。10 个 V5.0 锁定文件 SHA-256 和固定提交 `55f528e9fc4872388360ee85e13eca8594856204` 核对通过。[工程回归](project-regression.log) · [上游专项](upstream-regression.log) · [原生对照](upstream-route-controls.log) · [完整性](integrity.json)

- 新增 `src/v59-natural-rosters.mjs`、`src/v59-battle-measurement.mjs` 和 `test/v59-integration-study.test.mjs`。
- 新增 `scripts/run-v59-combat-matrix.mjs`、`scripts/run-v59-approval-list.mjs` 和 `scripts/run-v59-browser-route-choices.mjs`。
- 调整 `src/v56-economy-policy.mjs`、`scripts/run-v59-native-paired.mjs`、`scripts/run-v59-browser-coop.mjs`。从 `src/v59-research-evolution.mjs` 导出现有研究系数，并更新固定引擎的 `Stronghold-Protocol/server/sim/weishuResearchEvolution.js` 安装副本及 `Stronghold-Protocol/.weishu-v59-evolutions.json` 清单。
- 调整 `Stronghold-Protocol/test/e2e/fastServer.mjs`，让受控规程或默认期次夹具设置相应盟约。Windows 入口继续沿用原文件。
- 外层 `V5.9_README.md` 增加本报告入口。本目录收录审批清单、测试日志和哈希清单，各次运行结果写入新的结果目录。移动与删除各 0 项。

## 复现

在 `project` 目录执行以下命令，各次研究均写入新的结果目录。

```powershell
$node = '.\运行环境\node-v22.16.0-win-x64\node.exe'
& $node scripts/run-v59-native-paired.mjs --seed-start 20261124 --seeds 5 --rounds 50 --bridge-only --mature-bridge --reuse-gear --adaptive-rosters --adapt-layout --approved-loadouts --boss-preview
& $node scripts/run-v59-combat-matrix.mjs
& $node scripts/run-v59-combat-matrix.mjs --focused-only
& $node scripts/run-v59-browser-route-choices.mjs
& $node scripts/run-v59-browser-route-choices.mjs --market-only
$env:WEISHU_V59_SOAK_SECONDS = '180'
& $node scripts/run-v59-browser-coop.mjs
```
