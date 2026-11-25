# Codex 开发交接

当前开发版本为 V5.9。先读 [首场正式 Boss 与本轮验证](project/reports/v59-release/README.md) 和 [唯一正式审批决策表](project/reports/v59-integration/APPROVAL.md)。[首场预检](project/reports/v59-sprint/README.md)、[此前的机制验收](project/reports/v59-final/README.md) 和 [架构](ARCHITECTURE.md)保留开发基线。

22 条进化已接入原生研究 Battle，122 张卡有原生获取和出战路径。种子 20261127 用用户批准的 190 项配置从 R1 自然经营，在 R50 以四席成熟构筑通过原生 ABYSS 共享 Boss 验收。累计正式通过 1 场。190 项只授权该场。其余 537 项候选和 10 项证据缺口继续沿用原审批表。深律的研究配置、20261124 原 R14 失败与旧 Boss 研究都可从收尾报告追溯。

用户于 2026-11-25 确认早露 S3 的乌萨斯叠层永久保留并跨回合结算。同一次 S3 的每个不同锁定目标只记一次。原 RC1 附带的临时层数描述保留为来源记录，现行规则以这条确认与 [RC1 交付报告](project/reports/v59-rc1/README.md)为准。

1. `project/data/` 的 V5.0 JSON 与 `canonical.lock.json` 是正式来源。独立保留版本、候选与来源记录。任何正式改数值的任务先核对审批范围与来源，当前整理范围只保护原有数据。
2. 上游固定为 `sganggs/Stronghold-Protocol@55f528e9fc4872388360ee85e13eca8594856204`。服务器副本在 `project/Stronghold-Protocol/`，改造源在 `project/src/`、`project/client-v58/` 与三个 `patch-v*-engine.mjs`。同步纳入补丁的源文件和产物，使用原有的清单校验。
3. 游戏、对照与完整测试使用外层三个 CMD。离线回归和锁定数据校验命令见 README。完整测试的新报告位于 `project/results/v58-runs/<运行ID>/`。
4. `project/evidence/`、`history/`、`legacy/`、`sources/` 和随包的 `results/` 保留历史研究。V5.2 的实际状态见 `evidence/V5.2_用户原生910场_20261118/`，其中执行状态为 910/938 场、部分失败，继承任务见 `docs/Codex_V5.2_下一步实施任务.md`。旧路径含现行测试所需的证据。
5. 逐项确认卡牌面板、技能、模组和路线效果的正式来源。已有候选用例可用于检验 Battle 处理器。继续按现有门槛进行 300 层 Boss 正式验收。

[文件变更](project/reports/v58-maintenance/FILE_CHANGES.md)记录本轮整理交付。由启动入口或测试回归产生的后续运行记录应放在各自的结果目录。
