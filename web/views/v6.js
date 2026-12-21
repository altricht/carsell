/* M-12 / V6 版本管理：四版本信息、当前生效版本指针、冻结/对比/回滚/重放显式确认与留痕提示。 */

import { h } from '../ui/dom.js';
import { chartWithEquivalent } from '../ui/charts.js';
import { VERSION_STATES, MODEL_STATES, PLACEHOLDER } from '../contract/normalize.js';
import { viewSection, resultKit, panel, confirmButton } from './section.js';

const VERSION_COLUMNS = [
  { key: 'label', label: '版本项' }, { key: 'value', label: '版本标识 / 快照' },
  { key: 'operator', label: '操作人' }, { key: 'time', label: '时间' },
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
      ],
    });
  },
};
