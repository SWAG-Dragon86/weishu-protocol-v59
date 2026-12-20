# 卫戍协议 V5.9 · 经济 V2 真人试玩

这是自定义卫戍协议的私有开发仓库。当前电脑端和手机版使用相同的经济 V2 候选配置。

## 下载与游玩

- [在线手机及电脑试玩](https://game-production-b6a3b1f3.up.railway.app/?board=2d)
- [Windows 完整试玩包及测试证据](https://github.com/SWAG-Dragon86/weishu-protocol-v59/releases)

将 Windows 完整试玩包解压到本地，双击 `启动经济V2试玩.cmd`。服务器就绪后自动打开浏览器。默认端口27592，支持同一房间的四人联机。

## 当前经济参数

| 项目 | 固定试玩候选 |
|---|---|
| 基础收入 | R1至R5为6至10，随后每两回合增加1，R15起15 |
| 升本费用 | 5 / 7 / 10 / 10 / 10，每回合降1 |
| 普通干员 | 购买3，出售1 |
| 基础免费刷新 | R15起每回合5次 |
| 投资人权重 | 0.60 |
| 激活大盟约权重 | 1.25 |
| 大盟约六名成员权重 | 1.60 |
| 个人出售反馈 | 1.05 |

经济 V2 摘要 `45a2f61fe09b53dfafba71eaadde0cfb0d1fe4da509f03bdb8256202942a4d1d`。本轮经济研究完成32局原生对局、5829次原生 Battle 构造、301项工程回归。候选状态见 [经济 V2 验证报告](project/reports/v59-economy-v2/README.md)。

## 开发入口

- `project/rc3/` 和 `project/trait-v12/` 维护自定义规则、特性及候选数值。
- `project/scripts/` 保存构建、启动、原生验证、云端部署及研究脚本。
- `project/Stronghold-Protocol/` 保存固定上游及适配源码，固定提交为 `55f528e9fc4872388360ee85e13eca8594856204`。
- `project/运行环境/v59-economy-v2-engine/` 为当前电脑试玩运行时的源码、配置和客户端。
- `project/运行环境/v59-rc3-cloud-r22-upload/` 为当前手机版的部署源码。
- `project/data/` 保存 V5.0 锁定数据及批准来源。

开发环境使用 Node.js 22。源码 checkout 中通过当前运行时的 `package-lock.json` 安装依赖。大型模型、音频、贴图和免安装 Node.js 由私有发布附件提供，完整 Windows 包可直接运行。本轮经济研究账本随发布附件提供，已提交的历史报告保存在 Git 记录中，完整历史原始档案保存在本地。

## 版本与来源

保留原190项已批准配置与历史验收证据。经济 V2 是实际试玩候选。上游许可及来源声明随源码和试玩包保存。

历史工程入口见 [V5.8 说明](README_V5.8.md) 与 [V5.9 交接](V5.9_README.md)。

