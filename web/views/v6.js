/* M-12 / V6 版本管理：四版本信息、当前生效版本指针、冻结/对比/回滚/重放显式确认与留痕提示。 */

import { h } from '../ui/dom.js';
import { chartWithEquivalent } from '../ui/charts.js';
import { VERSION_STATES, MODEL_STATES, PLACEHOLDER, JUDGEMENT_DISABLED } from '../contract/normalize.js';
import { viewSection, resultKit, panel, confirmButton, queryPanels } from './section.js';

const VERSION_COLUMNS = [
  { key: 'label', label: '版本项' }, { key: 'value', label: '版本标识 / 快照' },
  { key: 'operator', label: '操作人' }, { key: 'time', label: '时间' },
];

/* V-07 关键元素落位（design.md 4.3 / FD-O-01）：只补可读结构与占位，不填窗口、阈值或结论。 */
const BACKTEST_COLUMNS = [
  { key: 'label', label: '回测报告项' }, { key: 'scope', label: '覆盖维度' },
  { key: 'value', label: '指标值 / 基线对比' }, { key: 'state', label: '回填状态' },
];
const BACKTEST_ROWS = [
  { label: '滚动原点窗口', scope: '滚动切分，禁止未来信息泄漏', value: null, state: PLACEHOLDER },
  { label: '四类分层指标', scope: '长历史稳定 / 改款换代 / 全新冷启动 / 长尾低销量', value: null, state: PLACEHOLDER },
  { label: '分周期指标', scope: '滚动预测周期 1 / 3 / 6 / 12 个月', value: null, state: PLACEHOLDER },
  { label: '基线对比', scope: '同期比 / 移动平均基线', value: null, state: PLACEHOLDER },
  { label: '压力窗口', scope: '压力情景窗口（取值待回填）', value: null, state: PLACEHOLDER },
  { label: '参数与随机种子', scope: '复现参数与种子记录', value: null, state: PLACEHOLDER },
  { label: '冷启动单独结论', scope: '全新冷启动分层单独可读', value: null, state: PLACEHOLDER },
];

/* V-08 关键元素落位（design.md 4.3 / FD-O-01）：特征元数据、漂移告警与模型注册表可读可定位。 */
const REGISTRY_COLUMNS = [
  { key: 'label', label: '注册项' }, { key: 'value', label: '元数据 / 记录' },
  { key: 'state', label: '回填状态' },
];
const REGISTRY_ROWS = [
  { label: '特征定义', value: null, state: PLACEHOLDER },
  { label: '特征来源', value: null, state: PLACEHOLDER },
  { label: '滞后阶数', value: null, state: PLACEHOLDER },
  { label: '可用起点', value: null, state: PLACEHOLDER },
  { label: '漂移告警', value: null, state: PLACEHOLDER },
  { label: '模型注册表', value: null, state: PLACEHOLDER },
];

export default {
  id: 'v6', title: '版本管理', isResultView: true,
  contractActions: ['results.versions', 'results.version-diff', 'results.backtest-report', 'version.freeze', 'version.compare', 'version.rollback', 'version.replay'],
  states: [...VERSION_STATES],
  build(ctx) {
    const v = ctx.result?.version;
    const measure = ctx.result?.measure.label ?? '口径未配置';
    const interval = ctx.result?.interval ?? { p10: null, p50: null, p90: null };
    const version = v?.present ? v.display : '版本未配置';
    const rows = [
      { label: '数据版本', value: v?.data ?? null, operator: v?.operator ?? null, time: v?.time ?? null },
      { label: '特征版本', value: v?.feature ?? null, operator: v?.operator ?? null, time: v?.time ?? null },
      { label: '模型版本', value: v?.model ?? null, operator: v?.operator ?? null, time: v?.time ?? null },
      { label: '参数快照', value: v?.params ?? null, operator: v?.operator ?? null, time: v?.time ?? null },
    ];
    return viewSection({
      id: 'v6', title: '版本管理',
      description: '四版本信息与当前生效版本指针显式可见；冻结/对比/回滚/重放为显式操作并提示留痕，历史结果不覆盖。',
      children: [
        ...resultKit(ctx),
        ...queryPanels(ctx),
        panel('当前生效版本指针', [
          h('p', { class: 'status-notice', 'aria-label': `当前生效版本指针：${v?.activePointer ?? PLACEHOLDER}` },
            `当前生效版本指针：${v?.activePointer ?? PLACEHOLDER}（回滚后可切换，指针始终可见）`),
          h('p', { class: 'hint' }, `版本状态语义：${VERSION_STATES.join(' → ')}；历史结果按版本存储而非覆盖写。`),
        ]),
        chartWithEquivalent({
          id: 'v6-versions', title: '四版本信息与差异查看', pattern: '版本差异',
          summary: '版本列表含四版本信息、操作人与时间；差异有等价文本/表格替代',
          columns: VERSION_COLUMNS, rows, measure, interval, version,
        }),
        h('div', { class: 'row-flow' },
          h('button', { type: 'button', 'data-action': 'flow', 'data-flow': 'versionsQuery' }, '查询四版本信息'),
          h('button', { type: 'button', 'data-action': 'flow', 'data-flow': 'versionDiff' }, '查看版本差异'),
          h('button', { type: 'button', 'data-action': 'flow', 'data-flow': 'backtestReport' }, '查看回测报告')),
        panel('版本操作（均为显式确认）', [
          h('div', { class: 'row-flow' },
            ...[
              ['version.freeze', '冻结版本'],
              ['version.compare', '对比版本'],
              ['version.rollback', '回滚版本'],
              ['version.replay', '重放版本'],
            ].map(([action, title]) => confirmButton({ label: title, action, title }))),
          h('p', { class: 'hint' }, '操作结果可感知、可重试/撤销提示；审计留痕由后端承接。高敏操作最终角色与语义待 FO-10/FO-18/DO-10 关闭。'),
        ]),
        panel('F-F 回测与模型上线入口（受限）', [
          h('p', { class: 'hint' }, `模型版本状态语义：${MODEL_STATES.join(' → ')}；回测报告只出数值，不做阈值达标结论。`),
          h('div', { class: 'row-flow' },
            h('button', { type: 'button', 'data-action': 'confirm-write', 'data-contract-action': 'feature.register', 'data-confirm-title': '特征注册' }, '特征注册（需确认）'),
            h('button', { type: 'button', 'data-action': 'confirm-write', 'data-contract-action': 'model.submit', 'data-confirm-title': '模型版本提交' }, '模型版本提交（需确认）'),
            h('button', { type: 'button', 'data-action': 'confirm-write', 'data-contract-action': 'model.approve', 'data-confirm-title': '上线审批' }, '上线审批入口（需确认）')),
          h('p', { class: 'hint' }, '回测报告与特征注册/重放入口：数值结论属 C 类，S7/S8 关闭前不判定达标。'),
        ]),
        panel('V-07 实验与回测报告（关键元素）', [
          h('p', { class: 'hint' }, '本节承载需求视图 V-07 的可读结构：滚动原点窗口、四类分层指标、分周期指标、基线对比、压力窗口、参数与随机种子；均由契约提供，未回填一律占位。'),
          chartWithEquivalent({
            id: 'v6-backtest', title: '回测报告分层与周期可读性', pattern: '分层报告',
            summary: '四类分层与冷启动单独结论、分周期指标与基线对比可读；窗口、参数与种子可定位',
            columns: BACKTEST_COLUMNS, rows: BACKTEST_ROWS, measure, interval, version,
          }),
          h('p', { class: 'hint' }, `回测报告只给数值，${JUDGEMENT_DISABLED}；精度达标判定属产品级 C 类，PL-07 回填前不产生结论（FC-29、FB-11）。`),
        ]),
        panel('V-08 特征与模型注册（关键元素）', [
          h('p', { class: 'hint' }, '本节承载需求视图 V-08 的可读结构：特征定义、来源、滞后阶数、可用起点、漂移告警与模型注册表；注册动作仍走上方显式确认入口。'),
          chartWithEquivalent({
            id: 'v6-registry', title: '特征元数据与模型注册表', pattern: '注册表',
            summary: '特征元数据项齐备可读，漂移告警与模型注册表可定位；元数据由主数据与口径字典契约提供',
            columns: REGISTRY_COLUMNS, rows: REGISTRY_ROWS, measure, interval, version,
          }),
          h('p', { class: 'hint' }, `元数据与漂移告警状态未回填时以「${PLACEHOLDER}」占位并禁用数值判定，不内嵌判定规则。`),
        ]),
      ],
    });
  },
};
