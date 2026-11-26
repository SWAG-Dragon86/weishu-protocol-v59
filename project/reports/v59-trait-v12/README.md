# V5.9 特性重构 V1.2 交付记录

在 `v59-trait-redesign` 从 `3e4a4a7` 构建。双击工程根目录的 `启动特性V1.2.cmd` 启动研究版。脚本生成独立运行时 `project/运行环境/v59-trait-v12-engine`，旧启动入口仍可使用。

特性构建摘要为 `ac9ba16b0f4c507ea97adf034fdbc60d2039cc5dbde579b984153ccf9f0468cb`。底层使用 RC2 最终候选摘要 `f37f30c72e1e40825f31f647d9372800969ea7ada3345a4fc1a59170356e28da`。交接包 SHA-256 为 `2578062d88ba37713454db0b062fdf09102509353fbfe842628a9e7b2024e98f`。工程中保留八个交接原件。

## 逐卡实装

123 张干员的 246 个形态均观察到实际原生特性效果。逐卡表记录旧驻防、新驻防或专属脚本、标签、实装状态和对应证据。专项测试补查了叠层截断和取消、乌萨斯击杀临时层、艾丽妮的实际技力收益、早露 S3 永久层、锏的终结伤害、投资人、协防、购卡与合成。测试使用原生 Match 和 Battle 构造各特性的触发条件，覆盖范围以逐卡表所列证据为准。

协防沿用原版 `emptyShip`。两名不同成员在场激活。友方物理与法术承伤乘 0.8，普通与精锐协防成员伤害分别乘 1.2、1.4。0、300、10000 层专项结果一致。百炼嘉维尔、阿斯卡纶和新增的缪尔赛思进入协防。罗德岛盟约在本配置停止激活和收层，原生技能的阵营标识保留。原生商店、奖励池与合成按 123 张普通卡的有效 ID 供货，历史自选编队入口保留。

焰尾与史尔特尔的四个形态按交接决定沿用原机制，分别等待低阶赠卡和突袭部署叠层的承接者。维伊的原攻速和烈夏的原临时层按交接决定延续。战斗中校正了凛御银灰新旧增层重复结算、部分移植驻防指向旧载荷，以及 Mon3tr 应从实际结算值复制层数的问题。

- [逐卡 CSV](operator-traits.csv) · [逐卡 JSON](operator-traits.json) · [246 形态原生数据](per-form.json) · [补测](per-form-supplement.json) · [原生边界专项](native-edges.json)

## 11 盟约成长与候选校准

从最终摘要的 14 局账本提取实际永久层数变化，按早期、中期和成型统计。每 90 秒速率以游戏时间折算。受控原生 Battle 用当前配置比较 300 层与增加相应自然层数后的输出，记录 DPS、治疗及存活。谢拉格、维多利亚、萨尔贡各有一个成型独立种子，灵敏度比较采用各自的全阶段样本。

炎的成型均值为 19.19 层/回合、21.01 层/90 秒。斜率从 0.0135 改为候选 0.006811654 后，同步长的平均 DPS 增量由 6.61% 降至 4.51%。莱塔尼亚为 26.94 层/回合、28.22 层/90 秒。斜率从 0.002 改为候选 0.001041986 后，平均 DPS 增量由 6.40% 降至 5.40%。两项候选只在独立 Battle 输入中试验。游戏继续使用当前 RC2 数值，采用候选前仍需联合自然经营和 Boss 复测。

- [11 盟约速率表](growth.csv) · [取样和配对明细](growth.json) · [运行时数值清单](runtime-diff.json)

## 自然经营与 Boss

最终摘要共测试 14 局，13 局抵达 R50，3 局满足四席自然构筑的技术准入并达到玩家伤害门槛。其余 11 局的逐席失败码、层数、交易、存活与进化证据见准入账本。一份 20261128 自然账本止于 R15。后续自然成型优先补维多利亚、谢拉格和萨尔贡的独立样本。

| 种子 | 四席实际盟约层数 | 自然构筑玩家伤害占比 | 精确 300 层研究扣血比例 |
| --- | --- | ---: | ---: |
| 20261124 | 791 / 1575 / 1080 / 3288 | 66.01% | 25.62% |
| 20261127 | 1448 / 456 / 1059 / 861 | 37.43% | 14.11% |
| 20261134 | 576 / 1222 / 1397 / 1065 | 65.46% | 31.15% |

两组均用 1200 万原生 ABYSS 共享血池，三组各执行了 60 游戏秒。标准化 300 层使用独立输入，沿用同一局的自然装备、技能与模组。准入以可归因到玩家的伤害计算。自然战 20261127 的扣血记录中还有 2360 点场地伤害。V1.2 正式通过 0 场。原 190 项审批配置和其正式通过的一场仍可查验。

- [自然准入及分席账本](admission.json) · [精确 300 层与定向对照](boss-exact-300.json) · [原正式验收记录](../../results/v59-formal-20261127/acceptance.json)

## 原生验证与四浏览器

- 22 条路线共 704 个原生配对。覆盖 199、200、300、1001、1600、2200、3000、10000 层及单体、高防、高法抗和 Boss 场景。独立的 300 层入口和三个触发补测提供各路线的实际事件证据。未观察到额外伤害递归或原生执行错误。
- 四浏览器完成共同经营、断线重连、结算和重开。专项完成四席战中重连，逐席核对含护盾、弹药、狼群、模组、1001 层状态和共享 Boss 血池的同一广播帧。第一次测试按时间匹配混入了重连立即帧。测试改用 `m.field` 标记立即帧并另存失败日志，匹配同场的后续广播帧后全部通过。浏览器日志仍有缺失美术资源的既有 404。
- 36 项受影响回归通过。核验 20 个保护文件的 SHA-256，包括 10 个正式锁文件、原审批和正式 Boss 账本。上游固定为 `55f528e9fc4872388360ee85e13eca8594856204`。

- [704 对原生战斗](../../results/v59-combat-matrix-nCMl3U/route-endurance.json) · [22 条路线 300 层](../../results/v59-combat-matrix-nCMl3U/route-acceptance.json) · [三个触发补测](../../results/v59-combat-matrix-nCMl3U/route-conditions.json)
- [四浏览器自然交互](../../results/v59-browser-x4AJSh/report.json) · [四席战中重连](../../results/v59-final-browser-od9gPg/report.json) · [受影响回归](affected-regression.log) · [保护摘要](protected-baseline-hashes.json)

## 复现

从 `project` 目录执行。自然经营复用 [分组及种子](cohorts.json)，输出至独立结果目录。早期构建 A–D 的结果和诊断保留于原目录及 [首轮日志](first-pass/)。

```powershell
node scripts/prepare-v59-rc1.mjs --rc2-final
node scripts/prepare-v59-rc1.mjs --trait-v12
node scripts/check-v59-trait-v12.mjs --trait-v12
node scripts/check-v59-trait-v12.mjs --trait-v12 --supplement --ids=op_101
node scripts/check-v59-trait-edges.mjs --trait-v12
node scripts/report-v59-trait-coverage.mjs --trait-v12
node scripts/run-v59-rc1.mjs routes --trait-v12
node scripts/run-v59-rc1.mjs browser --trait-v12
node scripts/run-v59-rc1.mjs browser-combat --trait-v12
$group = (Get-Content reports/v59-trait-v12/cohorts.json -Raw | ConvertFrom-Json).groups.G
$env:WEISHU_RC1_TARGETS = ConvertTo-Json -Compress -InputObject @($group.intent)
node scripts/run-v59-rc1.mjs natural --trait-v12 --rc2-policy=transition --seed-list ($group.seeds -join ',') --out results/v59-trait-v12-G-replay
Remove-Item Env:WEISHU_RC1_TARGETS
node scripts/report-v59-rc1.mjs --trait-v12
node scripts/run-v59-rc2-boss.mjs --trait-v12
node scripts/report-v59-trait-growth.mjs --trait-v12
```
