# 卫戍协议 V4.0｜谢拉格原生战斗引擎最小侵入式接入

**阶段：适配和回归测试完成，原生七Boss实战尚未完成。** 不得将14条任务配置称为实战，也不得把历史Python代理DPS当成正式伤害结果。V3.9全部源文件及原有CLI均保留在本包中，新增`legacy/v3.9/`存放被替换前的原样源代码。

## 主要修正

1. 虚拟冻结需要给Boss真实的`freeze`识别标志，才能由上游灵知、极光等按冻结目标正常处理，同时Boss仍能行动。V3.9仅注入`findBuff('freeze')`，会漏掉读取`target.s.flags.freeze`的技能。V4.0的原生补丁只让`this.isBoss && flags.virtualFreeze`跳过因冻结导致的stun，**真正的眩晕、沉睡及浮空仍生效**。
2. 移除默认手工注入灵知1.5倍脆弱的做法，保留兼容模式开关`compatManualGnosis`（默认关闭）；直接用上游灵知黑板、范围和技能循环。
3. 极光冻结目标增伤只由上游技能代码结算一次；V3.9遗留的补偿钩子在真实`flags.freeze`出现时自动退出。
4. 永冻真伤不通过删除、恢复Boss Buff解决干员增伤：新补丁在伤判过滤器以及Boss单次伤害上限估算两处严格跳过**带`custom:kjerag:eternal`标签**的干员来源增伤。Boss自己的阶段减伤、护盾及单次伤害限制仍按引擎结算。V3.9原兼容逻辑保留，但默认关闭。
5. 锏S3终结斩：首个终结命中的伤害计算前，对其当下攻击范围全体敌人施加寒冷。寒冷持续时间没有找到定稿值：`degenFinisherColdSeconds=null`，当前只产生日志，绝不默认为某个秒数。
6. 寒冷单独不破冰；成功直接命中虚拟冻结才能破冰；附加伤害不自触发递归。保留未定稿数值为`null`，历史317倍候选继续废弃，历史`1.35+0.01*S`增伤继续隔离。

## 已运行的测试

- `node --test test/*.test.mjs`：**21/21通过**（V3.9原14项回归 + V4.0新增7项）。测试使用轻量事件替身和源码锚点审计。**这不等于上游Battle真机集成已通过**。
- `node bin/run-native.mjs --plan`：确实生成**7Boss×2路线=14条**计划，状态仍为“未运行真实Boss战”。
- 代码与原任务、旧数据、旧文件均保留；未调大任何数值，未把待核验参数当成用户定稿。

## 在完整上游仓库执行原生Battle

要求 Node.js 22+、Git，仓库固定在`55f528e9fc4872388360ee85e13eca8594856204`。**本包没有私自伪造或内嵌整套上游源码**。Windows PowerShell示例：

```powershell
git clone https://github.com/sganggs/Stronghold-Protocol.git C:\Stronghold-Protocol
git -C C:\Stronghold-Protocol checkout 55f528e9fc4872388360ee85e13eca8594856204
cd C:\weishu-v40
node --test test\*.test.mjs
node bin\patch-upstream.mjs --repo C:\Stronghold-Protocol             # 预览三处修改
node bin\patch-upstream.mjs --repo C:\Stronghold-Protocol --apply   # 仅该固定版本，可逆备份
node bin\run-native.mjs --repo C:\Stronghold-Protocol --inspect    # 审计八张精锐、技能、模组、地图、源码
node bin\run-native.mjs --repo C:\Stronghold-Protocol --run        # 条件全满足才执行14场
```

模拟器入口及参数与V3.9兼容：`--repo`、`--plan`、`--inspect`、`--run`、`--seconds-game`、`--out`、`--strict-modules`。为了保持前序统一口径，默认60**游戏秒**。上游正常战斗加速为2倍，如果统一目标是**现实60秒**，需显式`--seconds-game 120`，不能混合两种时间口径的结果。

如果需恢复上游源码：

```powershell
node bin\patch-upstream.mjs --repo C:\Stronghold-Protocol --restore
```

该脚本在原文件旁保留`.yoshu-v40.backup`完整快照，仅修改`server/sim/units.js`、`server/sim/attack/effects.js`、`server/sim/attack/hit.js`，其余源码、数据和UI不动。上游源码版本不一致时拒绝写入。

## 仍需明确并接入

- 破冰伤害类型、K200和每层成长；永冻D200和每层成长；锏S3自定义施寒持续时间；历史寒冷增伤是否采纳。
- 自定义八精锐属性、模组及技能差异表，盟约层数属性增长，用户版本300层Boss属性及单次限伤是否保留。
- 本项目22条路线/16次盟约的其余插件。当前原生转接代码仅为谢拉格，不等于22条路线完成。
- 原生14场应记录各BOSS有效削血率、技能伤害、冻结覆盖、破冰、死亡、漏怪、实际战斗错误。

## 开源要求

Stronghold-Protocol仓库遵循GPL-3.0；游戏素材与版权另行核查。用户允许基于开源引擎继续开发，不代表获得原游戏素材的独立授权。
