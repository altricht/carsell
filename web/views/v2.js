/* M-12 / V2 预测工作台：F-A 发起、任务 ID 与状态流转、点预测/区间/与上一版本差异/主要归因。 */

import { h } from '../ui/dom.js';
import { parameterForm } from '../ui/forms.js';
import { chartWithEquivalent } from '../ui/charts.js';
import { statusPanel } from '../ui/status.js';
import { PLACEHOLDER, formatInterval, TASK_STATES } from '../contract/normalize.js';
import { viewSection, resultKit, panel, queryPanels } from './section.js';

const DIFF_COLUMNS = [
  { key: 'label', label: '对比项' }, { key: 'value', label: '数值（含口径）' },
  { key: 'version', label: '版本标识' },
];

export default {
  id: 'v2', title: '预测工作台', isResultView: true,
  contractActions: ['forecast.start', 'task.refresh', 'results.query', 'master.query'],
  states: ['待执行', '运行中', '成功', '失败', '失败告警'],
  build(ctx) {
    const task = ctx.session.get().task;
    const measure = ctx.result?.measure.label ?? '口径未配置';
    const interval = ctx.result?.interval ?? { p10: null, p50: null, p90: null };
    const version = ctx.result?.version.present ? ctx.result.version.display : null;
    return viewSection({
      id: 'v2', title: '预测工作台',
      description: '参数校验 → 发起（返回任务 ID）→ 状态刷新 → 成功后才查询结果；失败可重试且不展示部分结果。',
      children: [
        parameterForm(ctx.session, { error: ctx.error || null, configs: ctx.configs || {} }),
        ...resultKit(ctx),
        ...queryPanels(ctx),
        panel('预测任务', [
          h('div', { class: 'row-flow' },
            h('button', { type: 'button', 'data-action': 'flow', 'data-flow': 'startForecast' }, '发起预测'),
            h('button', { type: 'button', 'data-action': 'flow', 'data-flow': 'refreshTask' }, '刷新任务状态'),
            h('button', { type: 'button', 'data-action': 'flow', 'data-flow': 'loadResults' }, '查询结果')),
          h('dl', {},
            h('div', {}, h('dt', {}, '任务 ID'), h('dd', { 'data-fill-status': task?.id ? 'filled' : 'unfilled' }, task?.id || PLACEHOLDER)),
            h('div', {}, h('dt', {}, '任务状态'), h('dd', { 'aria-live': 'polite' }, task?.state ?? '未发起')),
            h('div', {}, h('dt', {}, '状态机语义'), h('dd', {}, TASK_STATES.join(' → ')))),
          h('p', { class: 'hint' }, '同一入参重复提交以任务 ID 复用状态；刷新形态（轮询/推送）待 DO-2/DO-3 关闭。'),
        ]),
        task?.state === '失败' || task?.state === '失败告警'
          ? statusPanel({ kind: 'task-failed', retryable: true, detail: task.reason || undefined })
          : null,
        panel('与上一版本差异与主要归因', [
          chartWithEquivalent({
            id: 'v2-diff', title: '与上一版本差异及主要归因', pattern: '差异带',
            summary: '差异与归因贡献（特征/事件/结构）随结果查询返回；数值未回填时以占位呈现',
            columns: DIFF_COLUMNS,
            rows: [
              { label: '与本版本点预测', value: null, version: version || PLACEHOLDER },
              { label: '与上一版本差异', value: null, version: version || PLACEHOLDER },
              { label: '主要归因贡献', value: null, version: version || PLACEHOLDER },
            ],
            measure, interval, version: version ?? '版本未配置',
          }),
          h('p', { class: 'hint' }, `区间：${formatInterval(interval, measure, version ?? '版本未配置')}`),
          h('a', { href: '#v7' }, '导出与订阅（V7）'),
        ]),
      ],
    });
  },
};
