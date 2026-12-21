# carsell 前端预测看板（web/）

本目录是 `design.md` 第 3 章「前端最小实现方案」的落地：L0 契约适配 → L1 状态与编排 → L2 共享呈现基础件 → L3 八视图装配，L4 可访问性/响应式横切机制，L5 演示夹具与检查夹具。采用**无框架依赖的静态载体**（FD-A2 可选最小起步建议；O8/O9/DO-1 未定稿，呈现载体可整体替换）。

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

## 边界

- 只经 DRD 9 契约取数，不直连数据底座存储；`carsell` 内不实现模型/特征/接入调度/存储（FHB-7、AC-FC-01/03）。
- 未回填的「待调研确认」数值、精度阈值、容差、换算系数、无障碍等级/对比度/放大倍率、响应式断点、控件目标尺寸、性能预算**一律不写入代码**；未回填项为占位/禁用态与「数值判定未启用」（FHB-2、AC-FC-04、FO-1/2/7/15）。
- 样式用内容驱动的流动布局与 `prefers-reduced-motion`，不声明设备断点或无障碍等级结论。
- 文档（`requirement.md`、`design.md`、`review.md`、`delivery.md`、`implementation.md`）留在任务工作区根目录，不入库。
