# Codex V5.2 继承及后续开发交接

优先级1：保留 `data/*.json` 与 `data/canonical.lock.json` 不变；严禁把V5.2 `src/v52-grid.mjs`实验系数回写正式规则。继续继承V4.4、V5.0、V5.1全部测试和代码，不删除旧文件。

优先级2：在真正固定源码环境运行`node scripts/run-v52-tests.mjs --repo C:\...\Stronghold-Protocol`。检查实际八名干员`attackAudit`是否全部递增，排查`hitCapAudit`统计原生FX包裹是否覆盖全部HitCap。若运行异常，查`results/v52/native-batches/<batch>/v52-native.log`及`v52-batch-meta.json`，修复后重新运行同一命令；缓存签名自动处理旧结果。

优先级3：拓展卡牌与技能切换测试。当前七构筑包括站位、灵知及圣聆初雪的原生技能切换、装备交换以及复合变体。今后需要按用户最终确定的122候选卡与盟约限制，引入真实可用的替补干员及更多合法技能和队伍人口门槛；不能静默更改默认角色技能。

优先级4：独立接入真实商店概率、有限共享卡池、等级费用、装备合成及合法获取；等待规则权威确认。禁止用`run-v52-economy.mjs`30次合成供货回放冒充30场正式运营。其`realEconomyTests`已硬编码为0。

优先级5：建立原生Boss等级成长规则与合法装备配置之后，再在200/300/500层逐层复验，并用同种子匹配比较评估构筑差异。高难Boss应保留应对玩法而非靠纯倍数增长。所有固定伤害贡献、Boss机制自损、额外真实伤害按`hpChanged.kind`分账。
