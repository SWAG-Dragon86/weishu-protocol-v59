# V5.9 代码变更

- src/v57-route-runtime.mjs 从原生计算人数中扣除调和与额外人数加成。src/v58-live-route-bridge.mjs 向面板和服务器选择校验提供一致的进化状态。
- src/weishu-v54-native.mjs 对自定义 Match 声明不上限。scripts/patch-v59-layers.mjs 更新固定副本中的 13 个配套文件，覆盖准备期、Battle 规则、结算、客户端结果校验和面板，并保存文件的前后哈希。旧一键测试在 V5.8 补丁之后执行这一增量。
- 新增 scripts/run-v59-native-paired.mjs，在同种子下用真实 Battle 执行两套策略并记录购买、销售、部署、装备、每轮阵容、层数、战斗结算与 Boss 血池。脚本运行通过与对局目标达成分别记录。
- 新增 scripts/run-v59-browser-coop.mjs，用四个隔离的浏览器身份操作实际界面，保留客户端和服务器诊断。
- 新增 scripts/run-v59-source-audit.mjs，读取九个 V5.0 正式载荷并输出逐卡、逐路线与运行时入口核对。
- 新增 V5.9专项验证.cmd 和 scripts/run-v59-validation.mjs。保留三个原有双击入口、历史测试、研究记录与已交付包。
- 新增两项原生层数边界测试和一项进化人数与暂停恢复测试。原有 200 项测试均通过，本轮合计 203 项。固定上游层数、盟约面板和客户端结算相关套件另通过 75 项。
- 包根最近测试 ZIP 和成功标记随旧入口执行刷新。复制前的同名文件留在 project/history/V5.9开发前V5.8基线/。

[固定引擎层数补丁清单](../../Stronghold-Protocol/.weishu-v59-layer-manifest.json) · [逐文件差异](file-diff.json) · [正式数据哈希](source-summary.json) · [补充回归](upstream-layer-regression.log)
