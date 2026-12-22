/* M-12 / V1 总览看板：总量与结构趋势、动力类型/价格带分布、P10–P90 区间带、版本标识。 */

import { h } from '../ui/dom.js';
import { parameterForm } from '../ui/forms.js';
import { chartWithEquivalent } from '../ui/charts.js';
import { flowContainer, REDUCED_MOTION_NOTE } from '../ui/layout.js';
import { PLACEHOLDER, formatInterval } from '../contract/normalize.js';
import { viewSection, resultKit, queryPanels } from './section.js';

const COLUMNS = [
  { key: 'label', label: '维度' }, { key: 'value', label: '点预测（含口径）' },
  { key: 'interval', label: 'P10–P90 区间' }, { key: 'version', label: '版本标识' },
];
const rows = (measure, interval, version) => [
  { label: '总量趋势', value: null, interval: formatInterval(interval, measure, version), version: version || PLACEHOLDER },
  { label: '动力类型结构分布', value: null, interval: formatInterval(interval, measure, version), version: version || PLACEHOLDER },
  { label: '价格带结构分布', value: null, interval: formatInterval(interval, measure, version), version: version || PLACEHOLDER },
];

export default {
  id: 'v1', title: '总览看板', isResultView: true,
  contractActions: ['results.query', 'master.query'],
  states: ['正常结果', '待确认参数', '无数据', '口径未配置'],
  build(ctx) {
    const measure = ctx.result?.measure.label ?? '口径未配置';
    const interval = ctx.result?.interval ?? { p10: null, p50: null, p90: null };
    const version = ctx.result?.version.present ? ctx.result.version.display : null;
    return viewSection({
      id: 'v1', title: '总览看板',
      description: '切换口径/周期/版本查看总量与结构；图表均附等价文本摘要与可访问数据表。',
      children: [
        parameterForm(ctx.session, { configs: ctx.configs || {} }),
        ...resultKit(ctx),
        ...queryPanels(ctx),
        h('div', { class: 'row-flow' },
          h('button', { type: 'button', 'data-action': 'flow', 'data-flow': 'masterQuery' }, '查询主数据与口径字典')),
        flowContainer([
          chartWithEquivalent({
            id: 'v1-band', title: '总量与 P10–P90 区间带', pattern: '区间带',
            summary: '总量与结构趋势的区间带；点预测与区间同现，分层维度保留（不以总体均值掩盖冷启动误差）',
            columns: COLUMNS, rows: rows(measure, interval, version),
            measure, interval, version: version ?? '版本未配置',
          }),
          chartWithEquivalent({
            id: 'v1-structure', title: '动力类型与价格带结构分布', pattern: '结构分布',
            summary: '动力类型 × 价格带结构分布；系列以文本标签与形状区分，不以颜色为唯一编码',
            columns: COLUMNS, rows: rows(measure, interval, version),
            measure, interval, version: version ?? '版本未配置',
          }),
        ], { label: '总览图表区' }),
        h('p', { class: 'hint' }, REDUCED_MOTION_NOTE),
        h('p', { class: 'hint' }, '四类车型分层（长历史稳定 / 改款换代 / 全新冷启动 / 长尾低销量）维度保留；出口口径与国内预测隔离展示。'),
        h('a', { href: '#v3' }, '进入 V3 层级下钻'),
      ],
    });
  },
};
