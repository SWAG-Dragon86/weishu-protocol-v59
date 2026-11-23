# V5.9 首场 Boss 正式验收冲刺

本页记录正式批准前的预检。20261127 首场现已通过正式验收，结果见 [本轮验证](../v59-release/README.md)。

首场验收等待用户批准 `package.v59.seed-20261127.first-boss`。当前摘要为 `fd4d0c6f4da87ca5bd41e2455d74828f5b35ad6e67c465369837254737339c19`。正式开场与通过均为 0。184 项候选可整批审查，6 项风险另列依据、候选和实测范围。[审批包](../v59-integration/pending-approval.json) · [批量审批及六项风险](DECISIONS.md) · [机器审计](decisions.json)

## 预检结果

本轮发现旧候选局使用上游 4 到 12 金。本轮只在验收执行器接入 V5.0 锁定经济，从第 1 回合 6 金逐回合加 1，第 14 回合起 19 金，余额不跨回合。普通买入价 3、售出价 1，至简保留已决定的 1 金。商店继续用 V5.4 无限卡池、个人出售反馈及第 15 回合起的免费刷新。

种子 20261127 在锁定经济下从 R1 到 R50。四席各八精锐、16 件原生来源可追溯装备，实际层数为 475、1089、1222、752。四条进化实际触发，下档永冻组在 44.87 游戏秒内清空 1200 万 ABYSS 共享血池，四席原生结算。上档永冻的同种子配对为 42.63 秒。两组原生限伤次数均为 0。旧 49.93 秒样本和精确 300 层研究继续保留。[自然预检摘要](../../results/v59-sprint-final/acceptance.json) · [下档逐回合账本](../../results/v59-sprint-final/20261127-mature-bridge-adaptive-layout.json) · [上档账本](../../results/v59-sprint-locked-upper/20261127-mature-bridge-adaptive-layout.json)

## 天赋和进化

149 个缺证据的天赋分支完成了新一轮条件测试。92 个补齐独立证据，其中 29 个来自本轮新增专项，63 个匹配到已复验的同形态原生断言。20261127 阵容中列入补测的 21 个分支都已获得独立证据。其余 57 个仍需按专属条件进一步隔离，逐分支表记录了尝试和证据路径。

极限吞噬、血债清算、帝国铁军在统一领袖场景分别缺少前方合法猎物、达到阈值的异常目标实际伤害和计入场次的击杀。本轮各补一组条件配对，三条均触发。领袖实际扣血与随从扣血分别记录。[逐分支状态](decisions.json) · [三条路线原生配对](../../results/v59-combat-matrix-qul4ub/route-conditions.json)

## 四客户端长测

四个独立 Chrome 压测 362.98 秒，71 个采样点，推进到 R6。完成 16 组买卖和 16 次服务器私有快照重连核对，四席均返回大厅并开始第二局。浏览器记录未出现未处理拒绝。服务器 RSS 采样范围 115 至 135 MiB。强制 GC 后三席从约 28 至 29 MiB 降至约 28 MiB，GuestC 从 10.07 升至 27.28 MiB。单次两端采样不足以确定该席是否存在长期泄漏。[本轮压测](../../results/v59-browser-Oqp4bc/report.json)

修正测试脚本对免费刷新和出售的判定。刷新核对实际消耗的免费额度或余额，出售按 UID 验证。重连须收到新私有快照才比较状态。先前超时记录保留。[刷新超时](../../results/v59-browser-heRdZt/report.json) · [出售超时](../../results/v59-browser-eDrhxd/report.json)

## 正式执行

用户可一次批准整包。回执采用 UTF-8 JSON，`schema` 为 `weishu.v59.user-approval/2`，`packageId` 与 `digest` 使用当前包，`decision` 为 `APPROVED`，`reference` 记录真实用户决定。 `approvedIds` 必须完整覆盖审批包的 190 个 ID。

```powershell
$node = '运行环境/node-v22.16.0-win-x64/node.exe'
& $node scripts/run-v59-formal-boss.mjs --verify
$approvalReceipt = 'C:/path/to/user-approval.json'
& $node scripts/run-v59-formal-boss.mjs --approval $approvalReceipt
```

正式入口重校配置摘要和 190 个 ID，再从 R1 开始。通过自然准入后，执行器核对 60 秒内真实扣血、四席结果及共享池。原生击杀可以提前结算。三套回归成功后，外层才写出 `FORMAL_ACCEPTED`。未批准输入已验证会在开局前被拒绝。[拒绝记录](unapproved.log) · [执行入口](../../scripts/run-v59-formal-boss.mjs)

## 回归和文件

最终 289 项工程回归、75 项固定上游专项、57 项原生路线对照及 40 项天赋复验通过。10 个 V5.0 锁定文件 SHA-256 与固定上游提交一致。[工程回归](engineering.log) · [上游专项](../../results/v59-sprint-final/upstream.log) · [路线对照](../../results/v59-sprint-final/native-routes.log) · [天赋日志一](previous-talent-controls.log) · [天赋日志二](branch-controls.log) · [天赋日志三](extra-branch-controls.log) · [天赋日志四](conditions-controls.log) · [完整性](integrity.json)

本轮代码修改集中在 [验收校验](../../src/v59-formal-boss.mjs)、[自然经营与原生结算](../../scripts/run-v59-native-paired.mjs)、[自动回归入口](../../scripts/run-v59-formal-boss.mjs)、[审批包生成](../../scripts/run-v59-decision-table.mjs)、[机制验证矩阵](../../scripts/run-v59-combat-matrix.mjs)、[四客户端压测](../../scripts/run-v59-browser-coop.mjs)、[天赋专项](../../test/v59-talent-trigger.test.mjs) 和 [审批回归](../../test/v59-formal-boss.test.mjs)。[审批审计生成器](../../scripts/run-v59-sprint-audit.mjs) 重建 184/6 分组及 149 个分支结果。
