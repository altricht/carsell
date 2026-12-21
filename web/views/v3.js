/* M-12 / V3 层级下钻：集团→品牌→车系→车型款 × 全国→大区→省→城市 × 动力类型 × 价格带。 */

import { h } from '../ui/dom.js';
import { parameterForm } from '../ui/forms.js';
import { chartWithEquivalent } from '../ui/charts.js';
import { LEVELS, REGION_LEVELS } from '../state/session.js';
import { PLACEHOLDER, formatInterval } from '../contract/normalize.js';
import { viewSection, resultKit, panel } from './section.js';

const COLUMNS = [
  { key: 'label', label: '下钻层级' }, { key: 'path', label: '层级路径' },
  { key: 'value', label: '点预测（含口径）' }, { key: 'interval', label: '区间' },
];

export default {
  id: 'v3', title: '层级下钻', isResultView: true,
  contractActions: ['results.level', 'master.query'],
  states: ['正常结果', '口径未配置', '无数据'],
  build(ctx) {
    const s = ctx.session.get();
    const measure = ctx.result?.measure.label ?? '口径未配置';
    const interval = ctx.result?.interval ?? { p10: null, p50: null, p90: null };
    const version = ctx.result?.version.present ? ctx.result.version.display : '版本未配置';
    const path = `${LEVELS.slice(0, LEVELS.indexOf(s.level) + 1).join(' → ')} × ${REGION_LEVELS.slice(0, REGION_LEVELS.indexOf(s.regionLevel) + 1).join(' → ')}`;
    return viewSection({
      id: 'v3', title: '层级下钻',
      description: '逐级下钻到「车型款 × 区域」并可返回上级；每层保持口径一致与区间显示，出口/漏斗口径隔离。',
      children: [
        parameterForm(ctx.session, { configs: ctx.configs || {} }),
        ...resultKit(ctx),
        panel('层级路径与逐级操作', [
          h('p', { 'aria-label': `当前层级路径：${path}`, class: 'hint' }, `当前层级路径：${path}`),
          h('div', { class: 'row-flow' },
            h('button', { type: 'button', 'data-action': 'drill', 'data-direction': 'down', 'aria-label': '进入下一层级' }, '进入下一层'),
            h('button', { type: 'button', 'data-action': 'drill', 'data-direction': 'up', 'aria-label': '返回上一层级' }, '返回上级'),
            h('button', { type: 'button', 'data-action': 'flow', 'data-flow': 'levelResults' }, '按当前层级查询结果'),
            h('a', { href: '#v1' }, '返回 V1 总览看板')),
          h('ul', {}, ...LEVELS.map((level) => h('li', {},
            `${level}${level === s.level ? '（当前层）' : ''}：口径 ${measure}，区间 ${formatInterval(interval, measure, version)}`))),
        ]),
        chartWithEquivalent({
          id: 'v3-level', title: '层级下钻数值与区间', pattern: '下钻图表',
          summary: '每层数值与区间保持同一口径；动力类型 × 价格带分层维度保留；订单/锁单/交付漏斗与出口口径隔离展示',
          columns: COLUMNS,
          rows: LEVELS.map((level) => ({ label: level, path, value: null, interval: formatInterval(interval, measure, version) })),
          measure, interval, version,
        }),
        h('p', { class: 'hint' }, `版本标识：${version}；待确认项以「${PLACEHOLDER}」占位。`),
      ],
    });
  },
};
