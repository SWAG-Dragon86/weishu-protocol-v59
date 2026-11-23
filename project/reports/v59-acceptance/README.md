# V5.9 首场正式 Boss 验收

本页保留上一轮候选依据。当前执行命令、审批回执版本和锁定经济预检见 [首场验收冲刺](../v59-sprint/README.md)。

## 审批和启动

审批对象为 `package.v59.seed-20261127.first-boss`。本次核对的 190 项含 184 项有研究支持的候选和 6 项重要平衡风险。历史已批准、历史决定需恢复和缺有效证据的待审数值分别为 0、0、0。历史已确认的硬规则、三张卡的阶级和谢拉格指定配装已在执行器里回查锁定来源，不在 190 项里重复投票。整包可以作一次审批。[唯一审批表](../v59-integration/APPROVAL.md) · [机器可读配置](../v59-integration/pending-approval.json)

执行器逐项核对稳定 ID、字段类型与单位、原生面板范围、技能与模组引用、经济权重、装备和 Boss 基线。数据、原生引擎及补丁的摘要纳入整包校验。收到实际用户批准后，回执须记录 `schema: weishu.v59.user-approval/1`、`packageId`、`decision: APPROVED`、审批表的 `digest` 和明确的用户决定来源 `reference`。修改候选值或执行代码后需要重新生成提案并核对摘要。

从 `project` 在 PowerShell 运行，Node.js 22 可用工程自带版本。

```powershell
$node = '运行环境/node-v22.16.0-win-x64/node.exe'
& $node scripts/run-v59-formal-boss.mjs --verify
& $node scripts/run-v59-formal-boss.mjs --trial
$approvalReceipt = 'C:/path/to/user-approval.json'
& $node scripts/run-v59-formal-boss.mjs --approval $approvalReceipt
```

`--verify` 只校验。 `--trial` 以同一引擎和资产从 R1 运行候选模式。正式模式要求回执，重新自然经营完整四席并写出新的结果目录。执行器从原生 `onMerge`、`onGain` 和叠层事件检查实际来源，核对八名精锐、两槽装备、技能、模组及四条进化。自然达标阵容原样进入固定领袖的原生 ABYSS 试场。保留自然层数、原生临时状态和装备，不加载旧阵容存档。

## ABYSS 候选试跑

种子 20261127 从 R1 到 R50，完成 206 场原生结算。四席各八精锐及 16 件可追溯装备，盟约分别为 477、325、1023、827 层。V5.0 `legacy_rule_056` 要求共享池等于四份 ABYSS 单人血量。固定领袖为卢西恩，随包基础防御 600、法抗 40，共享池 1200 万，最低扣血 300 万。旧 156 万 NORMAL 池和精确 300 层研究账本保留。[锁定规则](../../data/mechanisms.json) · [原生 Boss 表](../../Stronghold-Protocol/data/bosses.json) · [旧研究账本](../../results/v59-native-Erjh3H/20261127-mature-bridge-adaptive-layout.json)

候选在 **49.93 游戏秒**清空共享池，四条路线都记录实战事件。四席原生归属伤害依次约为 4,990,580、351,211、3,903,302、1,073,643，另有 1,681,264 无干员归属伤害。永冻路线的 1,680,250 实扣血保留在无归属账本及该席盟约贡献内。所有实际扣血与血池变化对齐。正式开场及通过均为 **0 场**。[候选完整账本](../../results/v59-acceptance-vnpYjM/20261127-mature-bridge-adaptive-layout.json) · [执行日志](candidate-boss.log)

## 永冻与 22 条路线

原生规则对领袖单次结算先取上整，达到 30 万整次取消。原永冻曲线在 1200 和 1600 层对应 30 万和 40 万，旧压力场各有 69 次取消，所涉命中实际扣血为零。按正式机制保留每秒一次无来源真伤、虚拟冻窗和原生限伤。两套候选都在原生路线直接产生低于限伤的单跳，既有复测的两档均零取消。首场采用下档，200 层 30,000，每层增加 125，最高 280,000。上档为 40,000、150、280,000。[原生限伤](../../Stronghold-Protocol/server/sim/attack/health.js) · [逐跳证据](../../results/v59-combat-matrix-STs0nW/eternal-probe.json) · [原生曲线测试](../../test/v59-research-evolution.test.mjs)

`node scripts/run-v59-combat-matrix.mjs --route-acceptance` 对 22 条路线各执行一组 60 秒的精确 300 层、双装备原生配对研究，记录阵容、路线参数、实扣血、无路线对照和路线事件。此入口使用同一领袖面板的一席受控原生战斗。极限吞噬、血债清算、帝国铁军在该环境未触发，继续引用各自已通过的条件专项。正式状态保持待验收。[22 条配对结果](../../results/v59-combat-matrix-jN0H1T/route-acceptance.json) · [吞噬专项](../../test/v59-research-evolution.test.mjs) · [血债与战功专项](../../test/v59-final-routes.test.mjs)

## 天赋与回归

对缺独立证据的 198 个天赋分支补测后，49 个获得独立原生证据，其中 23 个属于首场阵容。范围涵盖面板、伤害事件、召唤、状态和技能周期。另对银灰反隐、焰尾闪避反击和艾丝黛尔附近击杀回血做了普通与精锐独立条件测试。余下 149 个中，143 个还需定位具体条件或观测事件，6 个没有可有效屏蔽的结构化运行载荷，需要按各自技能组继续验证。[逐分支状态与来源](talent-coverage.json) · [条件触发测试](../../test/v59-talent-trigger.test.mjs)

`node scripts/run-v59-final-browser.mjs --snapshot-states` 在四个独立 Chrome 里完成逐席战斗重连。同场同时间的原生服务器快照对齐盾层、狼影数量、弹药和共享血量。1001 层场景中弹匣上限为 339，四次检查余弹分别为 329、321、311、298。战斗资料同时核对圣约送葬人的 S3、`uniequip_003_excu2` 模组和伺夜召唤归属。受控联机使用 NORMAL 共享池，美术资源缺失仍按原记录保留。[四 Chrome 记录](../../results/v59-final-browser-GBHmYq/report.json)

工程回归 260 项、固定上游专项 75 项、原生对照 57 项全部通过。配置校验、合成来源复核、击杀或 60 秒判定、无归属伤害和永冻两套候选都增加了测试。10 个 V5.0 锁定文件与固定提交核对见完整性记录。[工程回归](project-regression.log) · [上游专项](upstream-regression.log) · [原生对照](upstream-route-controls.log) · [完整性](integrity.json)

新增 [验收入口](../../scripts/run-v59-formal-boss.mjs)、[审批和准入校验](../../src/v59-formal-boss.mjs) 及 [验证测试](../../test/v59-formal-boss.test.mjs)。扩展 [自然经营与 Boss](../../scripts/run-v59-native-paired.mjs)、[审批生成](../../scripts/run-v59-decision-table.mjs)、[天赋和路线矩阵](../../scripts/run-v59-combat-matrix.mjs)、[浏览器重连](../../scripts/run-v59-final-browser.mjs) 和 [永冻原生曲线](../../src/v59-research-evolution.mjs)。用既有补丁同步固定引擎运行文件。候选审批表直接作为回执提交时，命令返回非零且未进入对局。[未批准拒绝日志](unapproved-rejected.log)
