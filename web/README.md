# carsell 前端预测看板（web/）

本目录是 `design.md` 第 4 章「最小实现方案」（约束见第 3 章）的落地：L0 契约适配 → L1 状态与编排 → L2 共享呈现基础件 → L3 八视图装配，L4 可访问性/响应式横切机制，L5 演示夹具与检查夹具。采用**无框架依赖的静态载体**（FD-A2 可选最小起步建议，不是选型裁决；FE-O-06 / D-05 待关闭，呈现载体可整体替换）。

## 运行与验证命令

```sh
# 前端检查夹具（Node 内置 test runner，无需安装依赖）
cd web && npm test          # 等价于 node --test checks/*.test.js

# 仓库既有 Python 基础件测试（与本目录无关，用于回归确认基线未被破坏）
python3 -m unittest discover -s tests -v

# 页面：用静态文件服务器打开 web/index.html（需支持 ES module 的 MIME 类型）
# 例：python3 -m http.server 8000 --directory web
```

- 默认打开：契约未联调，呈现「契约未配置」与占位/禁用态，不产生业务数值。
- 机制走查：在 URL 追加 `?demo=1` 显式启用 `fixtures/demo.js`（结构样例，无业务数值，标注来源与版本）；**不得**作为真实业务数据或验收证据（DR-7、FO-9/DO-6）。
- 契约联调：由 `createContractClient().configure(categoryId, url)` 注入 DRD 9 契约类别的端点，物理字段名/错误码/分页/路由集中在 `contract/client.js`、`contract/normalize.js`、`contract/errors.js`，L1–L3 不变（O16/DO-2/FO-4）。

## 目录

| 路径 | 对应模块 | 职责 |
|---|---|---|
| `index.html`、`styles/base.css`、`app.js` | 载体与 bootstrap | 语言声明、跳转链接、导航地标、统一播报区、路由与事件装配 |
| `contract/` | M-01/M-02/M-03 | 唯一取数出口、响应归一化、错误归一化 |
| `state/` | M-04/M-05 | 会话状态（视口解耦）、F-A~F-F 流程编排 |
| `ui/` | M-06~M-11、`dom.js` | 四要素、状态播报、表单、图表等价替代、流动布局/导航、写操作确认；`dom.js` 为无 receiver 的包级 helper |
| `views/` | M-12 | V1–V8 薄装配 + `section.js` 共享语义骨架 |
| `fixtures/demo.js` | M-13 | 标注来源与版本的结构演示夹具 |
| `checks/` | M-14 | Node 内置检查夹具与人工走查清单 |

## 编号映射与状态登记（FD-O-10 / FE-O-18，登记不裁决）

代码注释与检查夹具标题沿用参考分支的旧编号（`AC-F*`、`VU-*`、`FR-01~10`、`FHB-*`、`FO-*`、`DO-*`、`A11Y-*`、`RESP-*`）。本轮需求与设计的编号体系为 `FG`、`V-01~V-12`、`FB`、`FE-FR`、`FC`、`FE-O`、`FD-O`、`FE-A~E` / `FE-S1~S4`。映射仅作追溯登记，**不得**据旧编号或夹具通过宣称本轮 FC-01~29 已执行或 FE-A~E / FE-S1~S4 已验收；最终统一标注待 S8 / FE-O-18 / FD-O-10 裁决。

| 本轮编号 | 本目录对应落点 | 旧编号（仅参考标记） |
|---|---|---|
| FE-FR-01、FE-FR-11~13、FB-12 | `index.html`、`styles/base.css`、`ui/`、`app.js` | AC-FC-01/03/04、A11Y-*/RESP-*、VU-1/4/5 |
| FE-FR-02/03、FB-01/02/11 | `contract/normalize.js`、`ui/four-elements.js` | FHB-1/2/3、AC-FC-04 |
| FE-FR-04/07/08/10、FB-04/05/09 | `state/`、`ui/status.js`、`ui/confirm.js` | F-A~F-F、A11Y-11、AC-FI-*、VU-2/3 |
| FE-FR-01/05/06/09、FD-O-01 | `views/v1.js`~`v8.js`（12→8 归并，V-07/V-08 在 V6、V-09/V-10 在 V8 补齐关键元素） | AC-FV-01~08、VU-3 |
| FC-01~29、FE-S1~S4 | `checks/*.test.js`（静态/行为夹具）、`checks/walkthrough.md`（人工走查待执行） | VU-1/2/3~6、BS-* |
| FE-O-01~19、FD-O-02~10 | `web/README.md` 边界段、`checks/walkthrough.md` 前置说明、L0 注入点与占位态 | FO-*、DO-*、O16 |

**12→8 归并**：V-01~V-12 关键元素按 `design.md` 4.3 映射由 8 个装配视图承载；本轮补齐 V-07（回测报告分层/周期/窗口/参数种子）、V-08（特征元数据/漂移告警/注册表）、V-09（数据源/采集任务/质量规则结果/重试入口）、V-10（谱系/生命周期/生效区间/字典查询导出/换算标注状态）的**可读结构与占位**，不回填任何数值、阈值、格式或结论；视图清单最终形态仍待 FE-O-07 / FD-O-08 / S4 / S8 裁决。

## 边界

- 只经 DRD 9 契约取数，不直连数据底座存储；`carsell` 内不实现模型/特征/接入调度/存储（FHB-7、AC-FC-01/03）。
- 未回填的「待调研确认」数值、精度阈值、容差、换算系数、无障碍等级/对比度/放大倍率、响应式断点、控件目标尺寸、性能预算**一律不写入代码**；未回填项为占位/禁用态与「数值判定未启用」（FHB-2、AC-FC-04、FO-1/2/7/15）。
- 样式用内容驱动的流动布局与 `prefers-reduced-motion`，不声明设备断点或无障碍等级结论。
- 文档（`requirement.md`、`design.md`、`review.md`、`delivery.md`、`implementation.md`）留在任务工作区根目录，不入库。
