# carsell/web · 展示层（静态前端）

零第三方依赖的静态前端，只落在 DRD 第 8 节的「展示层」，消费既有七类接口的适配层注入结果，不新增端点。

```sh
npm test        # node:test：源码结构 / 纯函数边界检查 + DOM stub 运行时场景
npm run build   # node scripts/build.mjs，把 src/ 装配到 dist/
```

`tests/helpers/dom-stub.mjs` 是测试专用的最小 DOM stub，`tests/dom.test.mjs` 用它执行路由、
表单提交、动作回调、导出一致性阻断、图表等价表示、表格排序与版本动作的 DOM 级场景。
这些场景不是浏览器 / 辅助技术 / 视口 / 对比度验证，也不构成 FAC-01~28 的用例执行记录。

`dist/index.html` 可由任意静态文件服务器托管；页面使用 hash 路由（`#/p-01` ~ `#/p-10`），无需服务端回退规则。

## 适配层注入点（由既有接口适配层在 `js/app.js` 之前装载）

| 全局变量 | 用途 | 未提供时 |
|---|---|---|
| `__CARSELL_RESULT_CONTEXT__` | FII-03 结果上下文对象（design.md 2.5 / 3.3） | 业务数值全部为 `null`，界面显示「待回填」 |
| `__CARSELL_PERMISSIONS__` | 统一权限判定结果（`{ capabilities: [], denyReason }`，FDC-11 / IF-07） | 操作入口不可用，给出「权限判定结果待回填」文字反馈 |
| `__CARSELL_TASK__` | FII-02 任务 ID 与 SM-01 状态轨迹 | 显示空轨迹，不模拟进度 |
| `__CARSELL_VERSION__` | SM-02 版本状态与操作人 | 版本状态待回填 |
| `__CARSELL_EXPORT_CONTEXT__` | FII-06 导出物上下文 | 交付前逐字段核对（元数据 + 数值）无法完成，一致性核对显示「阻断」，阻断交付 |
| `__CARSELL_ACTIONS__` | 既有接口动作回调（`submit` / `operate` / `cancel` / `retry` / `export` / `replay`） | 对应按钮不可用并给出「动作未接入」原因，不产生「已提交」类公告 |

导出一致性核对把 `measure_type`、`converted`、`source_measure`、`dictionary_version`、
`version_ids`、`hierarchy_levels`、`hierarchy_path`、`horizon`、`unit`、`generated_at`、
`assumptions` 与 `point` / `p10` / `p50` / `p90` / `version_diff` / `attribution`
逐字段与页面结果上下文比对；任一侧缺失或不一致即阻断，并列出字段清单，不给出一致结论。

前端不自行请求、不换算口径、不二次汇总、不编造占位数字；阈值 / 断点 / 支持矩阵待 OU-01~03 与 O4 / O5 关闭后才作达标判定。
