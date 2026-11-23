# 给Codex：V5.1 原生数值搜索及经济落地后续

请从本目录继续，不要更换已有 V5.0 唯一数据源，也不要把实验参数封为“已定稿”。

1. 先运行 `node scripts/run-all.mjs`，确保包括 `v51-grid` 在内的全部单元测试通过。检查 `data/canonical.lock.json` 与源文件一致。
2. 运行 `node scripts/run-v51-sweep.mjs --plan --out results/v51`，检查计划表为840 + 28 = 868场；不得把 `PLAN_ONLY` 计入实战。
3. 有固定提交且补丁完整的原生仓库时运行全体62批次。若报错，依据 `results/v51/experiments/<job>/v51-console.log` 修复；只修改V5.1适配，不删旧脚本/选项。
4. 按35场每条路线的最差削血率筛选破冰及永冻候选；分开计算普通攻击、技能、装备、破冰/永冻和Boss自身机制伤害。以HP事件总账为准，不能重复加算 `damageApplied` 与 `hpChanged`。
5. 审核真实装备取得：当前16件实验金装中4件带 `shopExcluded`，5件需要谢拉格盟约，不能通过“直接发装备”作为合法经济证明；共享卡池库存、抽卡概率、真实整局购买记录仍需来源。
6. 六阶逐卡技能、普通/精锐和商店经济应在并行分支继续，不要因谢拉格数字扫描而停工。未经批准的自定义面板保持 `null`。
7. 所有程序出口都应报告 `planned`, `executed`, `engineErrors`, `referenceOnly`, `formalAccepted`，若未完整执行，状态为 `BLOCKED` 或 `PARTIAL_ERRORS`。
