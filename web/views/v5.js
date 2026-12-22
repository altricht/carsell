/* M-12 / V5 偏差预警与归因：区域筛选、告警状态、三类贡献下钻；阈值未回填时「数值判定未启用」。 */

import { h } from '../ui/dom.js';
import { formField } from '../ui/forms.js';
import { chartWithEquivalent } from '../ui/charts.js';
import { statusPanel } from '../ui/status.js';
import { JUDGEMENT_DISABLED, PLACEHOLDER, ALERT_STATES } from '../contract/normalize.js';
import { viewSection, resultKit, panel, confirmButton, queryPanels } from './section.js';

const DEVIATION_COLUMNS = [
  { key: 'label', label: '区域 / 偏差项' }, { key: 'state', label: '告警状态（文本标识）' },
  { key: 'value', label: '偏差数值（含口径）' }, { key: 'contribution', label: '归因贡献' },
];

export default {
  id: 'v5', title: '偏差预警与归因', isResultView: false,
  contractActions: ['results.deviation', 'alert.confirm', 'alert.release'],
  states: [...ALERT_STATES, JUDGEMENT_DISABLED],
  build(ctx) {
    const config = ctx.configs?.alertThreshold || null;
    const judgementEnabled = Boolean(config?.judgementEnabled);
    const measure = ctx.result?.measure.label ?? '口径未配置';
    const interval = ctx.result?.interval ?? { p10: null, p50: null, p90: null };
    const version = ctx.result?.version.present ? ctx.result.version.display : '版本未配置';
    return viewSection({
      id: 'v5', title: '偏差预警与归因',
      description: '按区域筛选偏差与告警，下钻特征/事件/结构贡献；阈值未回填时不产生超阈值结论。',
      children: [
        /* V5 展示偏差与告警结论时同样保留四要素（需求层枚举）。 */
        ...resultKit(ctx),
        ...queryPanels(ctx),
        panel('区域筛选与阈值配置', [
          h('div', { class: 'row-flow' },
            formField({ name: 'region', label: '区域筛选', description: '区域隔离；可键盘操作且标签随布局保留', options: [], value: null }),
            h('p', { 'aria-label': `告警阈值配置：${config?.display ?? PLACEHOLDER}`, class: 'hint' },
              `告警阈值：${config?.display ?? PLACEHOLDER}；来源：${config?.source ?? PLACEHOLDER}；回填状态：${config?.status === 'filled' ? '已回填' : '未回填'}`)),
          h('div', { class: 'row-flow' },
            h('button', { type: 'button', 'data-action': 'flow', 'data-flow': 'deviationResults' }, '查询偏差与归因')),
          !judgementEnabled ? statusPanel({ kind: 'judgement-disabled' }) : null,
        ]),
        panel('告警记录与操作', [
          h('p', { class: 'hint' }, `告警状态语义：${ALERT_STATES.join(' → ')}；状态同时有文本/图标标识，不以颜色为唯一编码。`),
          h('div', { class: 'row-flow' },
            h('button', { type: 'button', 'data-action': 'confirm-write', 'data-contract-action': 'alert.confirm', 'data-confirm-title': '确认告警', 'aria-label': '确认告警（需显式确认）', disabled: !judgementEnabled }, '确认告警'),
            h('button', { type: 'button', 'data-action': 'confirm-write', 'data-contract-action': 'alert.release', 'data-confirm-title': '解除告警', 'aria-label': '解除告警（需显式确认）', disabled: !judgementEnabled }, '解除告警')),
          !judgementEnabled ? h('p', { class: 'hint' }, `数值判定入口整体关闭：${JUDGEMENT_DISABLED}`) : null,
        ]),
        chartWithEquivalent({
          id: 'v5-deviation', title: '偏差列表与归因贡献', pattern: '贡献条形',
          summary: '偏差、告警状态与特征/事件/结构贡献可追溯；质量门禁受阻时脏数据不展示为有效预测',
          columns: DEVIATION_COLUMNS,
          rows: [
            { label: '区域示例 A', state: '未触发', value: null, contribution: '特征贡献' },
            { label: '区域示例 B', state: '未触发', value: null, contribution: '事件贡献' },
            { label: '区域示例 C', state: '未触发', value: null, contribution: '结构贡献' },
          ],
          measure, interval, version,
        }),
        confirmButton({ label: '豁免登记（显式确认）', action: 'quality.exemption', title: '质量豁免登记' }),
      ],
    });
  },
};
