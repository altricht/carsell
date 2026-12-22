/* M-12 / V4 情景对比：五类可调参数、命名情景、≥2 情景差异、基准只读快照、删除显式确认。 */

import { h } from '../ui/dom.js';
import { formField } from '../ui/forms.js';
import { chartWithEquivalent } from '../ui/charts.js';
import { SCENARIO_STATES } from '../contract/normalize.js';
import { PLACEHOLDER } from '../contract/normalize.js';
import { viewSection, resultKit, panel, confirmButton, queryPanels } from './section.js';

export const SCENARIO_PARAMETERS = Object.freeze([
  { key: 'price', label: '价格 / 终端优惠' },
  { key: 'policy', label: '政策开关' },
  { key: 'competitor', label: '竞品事件' },
  { key: 'capacity', label: '产能上限' },
  { key: 'launch', label: '上市节奏' },
]);

const COMPARE_COLUMNS = [
  { key: 'label', label: '对比情景' }, { key: 'baseline', label: '基准只读快照' },
  { key: 'diff', label: '差异（含口径与版本）' }, { key: 'state', label: '情景状态' },
];

export default {
  id: 'v4', title: '情景对比', isResultView: true,
  contractActions: ['results.query', 'scenario.save', 'scenario.delete'],
  states: [...SCENARIO_STATES],
  build(ctx) {
    const measure = ctx.result?.measure.label ?? '口径未配置';
    const interval = ctx.result?.interval ?? { p10: null, p50: null, p90: null };
    const version = ctx.result?.version.present ? ctx.result.version.display : '版本未配置';
    /* 并排行只由已确认保存的情景状态生成；无记录时给空态占位，不伪造「已命名保存」情景（FB-04、FC-10）。 */
    const scenarios = Array.isArray(ctx.scenarios) ? ctx.scenarios : [];
    const compareRows = scenarios.length
      ? scenarios.map((s) => ({
          label: s.name, baseline: PLACEHOLDER, diff: s.diff ?? null,
          state: s.state ?? '已命名保存',
        }))
      : [{ label: `尚无已命名保存的情景（${PLACEHOLDER}）`, baseline: PLACEHOLDER, diff: null, state: '空态' }];
    return viewSection({
      id: 'v4', title: '情景对比',
      description: '五类参数调整均标注「情景假设」；基准为只读快照，情景前后基准版本结果不变；差异带口径与版本。',
      children: [
        ...resultKit(ctx),
        ...queryPanels(ctx),
        panel('基准只读快照', [
          h('p', { class: 'status-notice' }, '情景假设：以下参数仅用于模拟，不污染基准结果'),
          h('p', { class: 'hint' }, `基准版本：${version}；口径：${measure}；基准结果只读，不随情景操作变化。`),
        ]),
        panel('五类可调参数与命名保存', [
          h('div', { class: 'row-flow' },
            ...SCENARIO_PARAMETERS.map((p) => formField({
              name: `scenario_${p.key}`, label: p.label, control: 'input',
              description: `情景假设：${p.label}（数值待契约/调研回填，不填猜测值）`,
              disabled: true,
            }))),
          formField({ name: 'scenario_name', label: '情景名称', control: 'input', required: true, description: '命名保存后可对比，需 ≥2 个情景', error: ctx.error?.scenario_name }),
          h('div', { class: 'row-flow' },
            h('button', { type: 'button', 'data-action': 'flow', 'data-flow': 'saveScenario' }, '命名保存情景'),
            h('button', { type: 'button', 'data-action': 'confirm-write', 'data-contract-action': 'scenario.delete', 'data-confirm-title': '删除情景' }, '删除情景（需确认）')),
          h('p', { class: 'hint' }, '删除为显式写操作并提示留痕；审计记录以后端为准（前端表现不替代鉴权）。'),
        ]),
        chartWithEquivalent({
          id: 'v4-compare', title: '≥2 情景差异对比', pattern: '差异带',
          summary: '情景差异以文本标签与形状区分，不以颜色为唯一编码；差异带口径与版本',
          columns: COMPARE_COLUMNS,
          rows: compareRows,
          measure, interval, version,
        }),
        h('p', { class: 'hint' }, `情景状态语义：${SCENARIO_STATES.join(' → ')}`),
        confirmButton({ label: '删除情景（显式确认）', action: 'scenario.delete', title: '删除情景' }),
      ],
    });
  },
};
