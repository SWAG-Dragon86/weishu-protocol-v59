# V5.9 P0–P2 收尾结果

正式 Boss 开场与通过均为 **0 场**。四组自然局已满足人口、精锐、装备来源和层数要求。谢拉格八个技能与模组组合已按正式数据核对。其余已出战队伍的配装、干员面板和路线系数仍待批准。[唯一待批准参数清单](../v59-integration/pending-approval.json)

## 自然构筑与精确 300 层

按原种子复跑 R50，自然回合、购买和合成流水、Boss 前的阵容完全一致。仅将独立研究 Battle 的四个目标盟约输入设为 300 层。装备、站位、技能、模组和进化选择继承源局。共享血池仍为 1,560,000，预算 60 游戏秒。

| 种子 | 首次四席均达 300 层 | 首次四席达研究构筑条件 | 原 R50 清空时间 | 精确 300 层清空时间 |
| --- | ---: | ---: | ---: | ---: |
| 20261124 | R25 | R32 | 8.53 秒 | 15.03 秒 |
| 20261126 | R20 | R32 | 12.77 秒 | 15.40 秒 |
| 20261127 | R28 | R32 | 24.07 秒 | 30.43 秒 |
| 20261134 | R22 | R34 | 12.10 秒 | 15.03 秒 |

16 席 R50 的精锐与装备都有原生来源。16 次进化选择均核实达到 200 层并满足六名成员门槛。永冻只对领袖虚拟冻结结算，四局中有三场精确 300 层研究战观察到实效。20261124 对应的这场研究战未观察到永冻。其余席位的路线均有同局自然战斗触发记录，报告保留每次触发及计数。[16 席正式准入与触发证据](../../results/v59-native-JeKXcX/closeout.json)

原自然层数下，20261124 水月一人造成约 133 万实扣血，归一后仍约 89.4 万。20261126 和 20261127 的永冻分别贡献 124.8 万和 43.15 万。20261134 的叙拉古原生标记伤害约 44.3 万，永冻约 34.9 万。精确 300 层把 20261126 的永冻降至 60 万。两种层数的每场实扣血与共享池净减一致。永冻的周期真伤归入机制账本，玩家榜按原生操作者口径计数。精确 300 层四局未见单次限伤。高层机制的实际限伤结果见下节。[20261124](../../results/v59-native-JeKXcX/20261124-mature-bridge-adaptive-layout.json) · [20261126](../../results/v59-native-JeKXcX/20261126-mature-bridge-adaptive-layout.json) · [20261127](../../results/v59-native-JeKXcX/20261127-mature-bridge-adaptive-layout.json) · [20261134](../../results/v59-native-JeKXcX/20261134-mature-bridge-adaptive-layout.json)

## 122 张干员证据

在前轮 732 场基础上，新增 **809 个 75 秒原生分支试验**。809 个技能或模组输入均按要求加载，0 个引擎错误。791 个观察到技能启动，787 个观察到技能结束，6 个被动分支在观察结束时仍激活。183 个模组与无模组对照均有面板或运行结果差异。19 张卡观察到天赋专属标签，另有 35 个分支出现护盾、115 个出现技能治疗、32 个部署自身召唤物、312 个记录到技能窗口多目标扣血。单卡条件场用实际技能运行时做受控启动。

无目标时，莎草 S2 拒绝锁定，Mon3tr S3 拒绝在缺重构体时开启。使用固定上游的独立多干员与召唤物专项验证这些启动条件及技能结束。该批 156 项通过，包括莎草的链疗与护盾、Mon3tr 重构体切换、普罗旺斯天赋和止颂的自选配置。逐卡表标出确切载入、触发、面板差异和剩余空项。其余天赋尚需要逐机制触发证据。[809 个分支](../../results/v59-combat-matrix-0bcmf5/card-branches.json) · [156 项干员专项](operator-specialty.log)

## 22 条进化强度

新增 **352 组、704 场 120 秒**配对，用可在商店出现的维式重锤和坚守盾牌做对照。每条路线覆盖 200、300、1001、1600 层与普通单体、高防群体、高法抗群体、原生 Boss 场的耐久领袖。312 组的进化侧观测到完整技能循环。实际追加伤害嵌套重入计数为 0。路线各自的持续、技能窗口、爆发和周期 DPS、元素槽贡献及触发空项均在结果中。[120 秒路线矩阵](../../results/v59-combat-matrix-fWqS5y/route-long.json) · [原条件触发专项](../../results/v59-combat-matrix-V7uLmY/route-focused.json)

- 永冻的现行候选在 1200 层达到原生单次限伤，1200、1600 两档各取消 69 次周期伤害。控制免疫领袖仍维持行动能力并开启虚拟冻结窗口。两条隔离候选在 300 层用 42,500 或 55,000 真伤每跳，1200、1600 层有实际结算。建议先验证 200 层 30,000、每层加 125、单次上限 280,000 的曲线。[九场免疫领袖曲线对照](../../results/v59-combat-matrix-B5Cfdq/eternal-probe.json)
- 灼燃在 300 层 Boss 对照为灼燃槽新增约 5,791，完成两次爆发。群体场测到 27 次爆发。失去炎佑后该组 120 秒持续 DPS 仍下降 8,477 至 18,606。装备、敌方血量和阵容条件可由同组对照复核。
- 沙海吞噬在静止靶产生减速事件，此场景对持续 DPS 的差为 0。极限吞噬、生命演化、骑士誓约、帝国铁军仍使用原有吞噬、击杀或协作阻挡专项证明触发。破冰在统一班底的领袖场有虚拟冻结记录，独立命中证据沿用既有原生路线专项。

## 四 Chrome 压力与异常

四 Chrome 压力段持续 **603.4 秒**，进入 R8。四席共完成 20 组实付购买和回售、21 次主动断开和重连。各页采样 JS 堆最高 83.2 MiB，最后一组为 34.2–41.3 MiB。服务器对局阶段记录 RSS 72–130 MB，结算后读数为 61 MB。原压力段完成后有席位先进入 RESULT，旧测试脚本继续寻找战斗退出按钮，整条旧用例保留失败状态。

修复后用独立四客户端结算用例核实四页收到结算、点击退出并从新房间开始下一局。两次独立商店用例每次点击购入三张伺夜、实付 9 金币、原生精锐合成。两次替换均核实旧装备离场、其余装备保留，新装备和狼群通过重连进入原生战斗及浏览器部署事件。该装备替换用例用专门的测试库存。[压力原始日志](../../results/v59-browser-fqDeoQ/report.json) · [结算与重开复测](../../results/v59-browser-de7xQ9/report.json) · [两次合成与替换](../../results/v59-browser-route-choices-izgSoe/report.json)

错误监听将原有五次未处理拒绝定位到 `sprite_shadow.png` 的加载。影子贴图改用现有资源加载器，失败时使用原有程序化阴影。复测仍观察到五次该资源的 404，页面未处理异常由五次降到零，四端结算和重开通过。其他缺失美术资源的请求和部分 Spine 加载警告仍可在报告中查看。[修复前错误来源](../../results/v59-browser-1ZgxGq/report.json) · [修复后四端复测](../../results/v59-browser-zz87U2/report.json)

已有 22 条按钮锁定、1001 层战斗重连、领袖共享池同步继续使用此前浏览器证据。[22 条点击](../../results/v59-browser-route-choices-sDsMmo/report.json) · [1001 层战斗重连](../../results/v59-final-browser-Ednjr2/report.json) · [共享池和无尽](../../results/v59-final-browser-d7bhPe/report.json)

## 代码与回归

- 扩展 `scripts/run-v59-native-paired.mjs`，支持指定种子和精确 300 层战斗输入，以实际共享池复核逐笔 HP 事件。
- 修复 `src/v59-battle-measurement.mjs` 的技能启动记账。技能 `onStart` 先于 `skillStart` 事件造成的伤害现在纳入技能窗口。元素槽、爆发与实扣血单独计量。新增对应回归。
- 扩展 `scripts/run-v59-combat-matrix.mjs`、`scripts/run-v59-approval-list.mjs`，新增 `scripts/run-v59-closeout.mjs`，用于受控技能分支、长循环、候选曲线和来源比对。
- 扩展 `scripts/run-v59-browser-coop.mjs` 处理联机压力与实际结算退出。扩展 `scripts/run-v59-browser-route-choices.mjs` 验证实际进战的装备替换。修复 `Stronghold-Protocol/public/js/render/app.js` 缺失影子贴图时的未处理拒绝。
- 资源与渲染相关测试 63 项通过，9 项依其资源条件跳过。首次沙箱运行中四个模拟下载重命名失败，使用普通 Windows 临时目录复测通过。[资源与渲染复测](render-resources-verified.log)
- 在外层 `V5.9_README.md` 和 `CODEX_HANDOFF.md` 补当前入口。结果与日志分次保留，待批参数原路径已更新。
- Node.js 22.16.0 下 242 项工程回归、75 项固定上游专项、57 项原生对照均通过。V5.0 锁定文件、固定上游提交和 Windows 入口保留。三项上游 GUI 仍按自身资源门槛跳过。[工程回归](project-regression.log) · [上游专项](upstream-regression.log) · [原生对照](upstream-route-controls.log) · [完整性](integrity.json) · [上游 GUI 跳过证据](../v59-integration/browser-elite-loadout.log)

## 复现入口

在 `project` 目录使用随包 Node.js 22。

```powershell
$node = '.\运行环境\node-v22.16.0-win-x64\node.exe'
& $node scripts/run-v59-native-paired.mjs --seed-list 20261124,20261126,20261127,20261134 --rounds 50 --bridge-only --mature-bridge --reuse-gear --adaptive-rosters --adapt-layout --approved-loadouts --boss-preview --strict-300
& $node scripts/run-v59-combat-matrix.mjs --skill-branches --long-routes --eternal-probe
& $node scripts/run-v59-browser-route-choices.mjs --market-only --replacement
$env:WEISHU_V59_STRESS = '1'
$env:WEISHU_V59_SOAK_SECONDS = '600'
& $node scripts/run-v59-browser-coop.mjs
```

为单独复测结算与缺影子贴图时的回退，在新的 PowerShell 窗口设 `WEISHU_V59_RESULT_REPLAY=1` 后执行同一个浏览器脚本。
