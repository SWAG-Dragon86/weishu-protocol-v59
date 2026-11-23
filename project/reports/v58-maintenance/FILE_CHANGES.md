# 文件变更

## 修改

- `开始测试.cmd` 保留双击方式，按 PowerShell 的返回码报告本次执行及当轮诊断位置。
- `project/scripts/Start-V5.8-Windows.ps1` 隔离每轮结果，校验后发布兼容 ZIP，保留当轮标准输出和诊断。
- `project/scripts/Start-V5.4-Server-Windows.ps1` 在浏览器运行依赖缺失时调用固定上游的复制脚本，并记录可定位的错误。
- `project/scripts/run-v58-native-transport.mjs` 标识协议测试的战斗夹具。
- `project/scripts/run-v58-real-flow.mjs` 校验步数上限、实际 Battle 运行与错误计数。
- `project/scripts/run-v58-final-gate.mjs` 用报告来源及战斗计数校验 V5.8 探针。

- `project/scripts/patch-v54-engine.mjs` 保留先前补丁清单的 V5.4 原始哈希和附加补丁元数据。

## 新增

- 根目录 `README.md`、`ARCHITECTURE.md`、`DEVELOPMENT_STATUS.md`、`CODEX_HANDOFF.md`。
- `project/Stronghold-Protocol/public/vendor/` 下的 9 个运行依赖由随包的固定上游脚本从既有依赖生成。
- `project/history/V5.8_原始交付输出/` 保存随包 ZIP 和标记的副本，供后续运行更新根目录时追溯。
- `project/reports/v58-maintenance/` 保存问题清单、测试报告、完整基线、导入清单、数据哈希和文件差异。

移动 0，删除 0。细分到每个文件的 SHA-256 见 [基线](baseline-files.csv)、[前后差异](file-diff.json) 与 [正式数据对照](canonical-sha256.csv)。

本轮执行生成了项目运行目录和运行时提示，并刷新了包根兼容结果 ZIP 和标记。根目录旧 ZIP 和旧标记与历史目录副本的 SHA-256 一致。新增运行资料的文件级清单见前后差异。
