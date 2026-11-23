# V5.9 首场正式 Boss 与本轮验证

种子 **20261127** 的首场 Boss 通过正式验收，累计 **1 场**。190 项回执经现有校验器验证。用户确认永冻采用原审批包下档，每秒真实伤害为 `min(280000, 30000 + 125 × (L − 200))`。批准只用于该种子的首场配置。[用户回执](../../user-approval.json) · [正式验收结果](../../results/v59-formal-20261127/acceptance.json)

## ABYSS 共享血池

| 模式 | 谢拉格、萨尔贡、卡西米尔、阿戈尔层数 | 实际扣血 | 战斗终点 | 正式通过 |
| --- | --- | --- | --- | --- |
| 同局自然成长 | 475、1089、1222、752 | 12,000,000（100%） | 44.87 游戏秒击杀 | 1 |
| 独立精确 300 层研究 | 300、300、300、300 | 10,909,731.98（90.91%） | 60.00 游戏秒剩 1,090,268.02 HP | 0 |

两场各自从 R1 经营至 R50。自然验收四席全员存活，每席八名目标精锐、16 件可追溯装备，四条路线在原生 Battle 中触发。精确 300 层研究只在独立输入副本覆盖主盟约层数，并核对棋子 UID、装备、技能和模组。两场都使用 1,200 万共享血池。原生取消伤害均为 0。[自然经营及 Boss 账本](../../results/v59-formal-20261127/20261127-mature-bridge-adaptive-layout.json) · [精确 300 层摘要](../../results/v59-exact-300-20261127-abyss/research-summary.json) · [精确 300 层完整账本](../../results/v59-exact-300-20261127-abyss/20261127-mature-bridge-adaptive-layout.json)

| 实际扣血归属 | 自然验收 | 300 层研究 |
| --- | ---: | ---: |
| 谢拉格席 | 3,190,414.60 | 3,270,292.74 |
| 萨尔贡席 | 1,127,522.11 | 1,757,771.97 |
| 卡西米尔席 | 4,886,894.70 | 2,509,555.04 |
| 阿戈尔席 | 1,184,867.20 | 1,331,185.83 |
| 原生无来源事件，含永冻 | 1,610,301.40 | 2,040,926.40 |

永冻在自然验收中触发 25 跳，扣血 1,609,375。精确 300 层研究触发 48 跳，扣血 2,040,000。其他三条进化的叠层、冠军或成长事件计数分别为 19、5、9 和 27、4、5。原生伤害账本可以追溯这些触发，未独立归因的间接收益保留在席位伤害里。

## 逐卡机制与候选数值

本轮针对 57 个缺证据的分支完成补测，53 个补齐独立触发证据。上一轮的 149 项专项累计有 145 项独立证据。历阵锐枪芬普通、精锐的「轻装上阵」依赖战场费用及下一名部署折扣。当前模式未实现该费用路径。海沫普通、精锐的「罹患，浸染」限集成战略。逐项表记录了测试期次、源码、断言和日志。[57 项明细](result.json) · [原生天赋专项](../../test/v59-talent-trigger.test.mjs) · [既有原生绝对值复验](reused-native-proof.log)

537 项包外候选已逐项检查 ID、目标、字段形状、面板边界及证据路径，覆盖 1,692 个具体字段。其中 517 项与同身份、同形态的原生档案再核对，18 条路线复核了 44 个运行时系数。10 项证据不足的自定义数值留在原审批表。部分原生天赋新增了实战证据，自定义绝对值仍待决。122 张干员的获取出战证据继续保留，整套永久定稿仍需逐卡处理。[唯一审批清单](../v59-integration/pending-approval.json) · [122 张获取与出战](../../results/v59-card-paths-ZoDZVx/report.json)

保留 732 场逐卡战斗及 809 个独立技能和模组分支输入。809 个样本包含 626 个技能输入和 183 个模组输入。797 个观察到技能启动或被动生效。分支档案可追溯余下样本的条件，各机制以实际触发记录为准。[逐卡分支](../../results/v59-combat-matrix-0bcmf5/card-branches.json) · [既有专项说明](../v59-closeout/README.md)

## 高层路线

22 条路线各在 199、200、2001、2200、4000 层跑了四类场景，共 440 组对照和 880 场原生 Battle。未观察到额外伤害递归。199 层以未选择路线作为直接效果对照。已永久选定的「灼燃」按锁定规则持续禁召炎佑，夹具单独核对暂停行为。[逐路线强度与限伤](../../results/v59-combat-matrix-9L0V6b/route-endurance.json)

领袖单跳伤害结算向上取整达到 300,000 时，原生引擎取消整跳。审判庭·猎潮在 4000 层的候选与对照均出现 55 次拒绝。深潮蔓延在 2200 层出现 53 比 0 次，在 4000 层出现 56 比 55 次。取消事件来自伊比利亚持续伤害，记录包含原始金额、结算金额和标签。正式审批内四条路线的系数未调整。[原生限伤](../../Stronghold-Protocol/server/sim/attack/health.js)

永冻旧曲线在 1200、1600 层各取消 69 跳。两个候选曲线在 1999 至 4000 层的原生探针中均保留每秒单跳。首场下档曲线在 2001 层为 255,125，2200 层达到 280,000，限伤次数为 0。长期成长规则仍待批准。22 条路线已有统一的精确 300 层 ABYSS 配对入口。三条需要专属触发条件的路线另有原生对照。[永冻逐跳记录](../../results/v59-combat-matrix-STs0nW/eternal-probe.json) · [永冻高层断言](../../test/v59-research-evolution.test.mjs) · [22 条路线标准化 Boss 研究](../../results/v59-combat-matrix-jN0H1T/route-acceptance.json) · [三条条件路线](../../results/v59-combat-matrix-qul4ub/route-conditions.json)

## 联机与回归

四 Chrome 用实际 WebSocket 快照验证 2001 层的战斗重连、已选路线、护盾、弹药、狼群、模组和共享 Boss 池。该浏览器夹具使用独立研究构筑。已保留前轮 362.98 秒长测，含 16 次重连、16 组买卖及重新开局。[高层重连](../../results/v59-final-browser-9WdSw5/report.json) · [先前长测](../../results/v59-browser-Oqp4bc/report.json)

联合长测与结算重开复跑通过。四 Chrome 运行 424.86 秒，84 次采样，第 2、3 回合完成 8 组买卖和 8 次重连，四席在第 149.10 秒采样点均已结算，随后停留在结算页并进入第二局。三席强制回收后的堆占用约 27.69 至 27.92 MiB，GuestC 从刚重载后的 10.03 MiB 升至 26.97 MiB。样本记录了缺失素材请求，未捕获页面异常及未处理拒绝均为 0。内存采样不能判定长期泄漏。[通过记录](../../results/v59-browser-n7aVC6/report.json) · [提前结算反例](../../results/v59-browser-xzV66f/report.json) · [出售识别反例](../../results/v59-browser-Rswpj8/report.json)

本轮 336 项工程回归、75 项固定上游专项、57 项原生路线对照通过。10 个 V5.0 文件逐个比对 SHA-256，固定上游仍为 `55f528e9fc4872388360ee85e13eca8594856204`。Windows 启动入口通过 CRLF、无 BOM 与 `setlocal` 静态检查。[工程日志](engineering.log) · [上游日志](upstream.log) · [路线日志](native-routes.log) · [数据锁](result.json)

## 新增与改动

| 文件 | 变更 |
| --- | --- |
| [用户回执](../../user-approval.json) | 记录真实批准、摘要和 190 个 ID |
| [300 层研究入口](../../scripts/run-v59-exact-300-abyss.mjs) | 在独立进程重跑自然经营，创建精确 300 层 ABYSS 研究副本 |
| [战斗矩阵](../../scripts/run-v59-combat-matrix.mjs) | 增加高层与待测分支；修正永久选择和暂停的对照条件 |
| [进化专项](../../test/v59-research-evolution.test.mjs)、[干员专项](../../test/v59-talent-trigger.test.mjs) | 增加独立原生断言、按期次注入 Battle 内容和备用对照 |
| [四浏览器入口](../../scripts/run-v59-final-browser.mjs)、[测试服务器夹具](../../Stronghold-Protocol/test/e2e/fastServer.mjs) | 2001 层端到端夹具，比较重连前后正确的动态层数 |
| [浏览器长测](../../scripts/run-v59-browser-coop.mjs) | 联合压测至少覆盖两个准备回合，出售按钮绑定实际被选中棋子的 UID |
| [交付审计入口](../../scripts/run-v59-release-audit.mjs) | 核对回执、包外候选、逐项触发证据和锁文件 |

本轮修改集中在批准回执、研究执行器和测试夹具。正式运行时的配置摘要仍为 `fd4d0c6f4da87ca5bd41e2455d74828f5b35ad6e67c465369837254737339c19`。

从 `project` 目录复查或执行，脚本会为正式对局创建新的结果目录。

```powershell
$node = './运行环境/node-v22.16.0-win-x64/node.exe'
& $node scripts/run-v59-formal-boss.mjs --verify
& $node scripts/run-v59-formal-boss.mjs --approval user-approval.json
& $node scripts/run-v59-exact-300-abyss.mjs
& $node scripts/run-v59-release-audit.mjs
```
