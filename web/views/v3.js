/* M-12 / V3 层级下钻：按配置化层级树渲染车型层级 × 区域层级；不固化最小粒度（FB-10、FE-O-13）。 */

import { h } from '../ui/dom.js';
import { parameterForm } from '../ui/forms.js';
import { chartWithEquivalent } from '../ui/charts.js';
import { PLACEHOLDER, formatInterval, levelTreeOf } from '../contract/normalize.js';
import { viewSection, resultKit, panel, queryPanels } from './section.js';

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
    const tree = levelTreeOf(ctx.configs || {});
    const measure = ctx.result?.measure.label ?? '口径未配置';
    const interval = ctx.result?.interval ?? { p10: null, p50: null, p90: null };
    const version = ctx.result?.version.present ? ctx.result.version.display : '版本未配置';
    const sliceTo = (levels, current) => {
      const idx = levels.indexOf(current);
      return idx < 0 ? levels.slice(0, 1) : levels.slice(0, idx + 1);
    };
    const path = tree.configured
      ? `${sliceTo(tree.levels, s.level).join(' → ')} × ${sliceTo(tree.regionLevels, s.regionLevel).join(' → ')}`
      : `层级树未配置（${PLACEHOLDER}）`;
    const drillAttrs = tree.configured
      ? { 'data-action': 'drill', 'data-fill-status': 'filled' }
      : { 'data-action': 'drill', 'data-fill-status': 'unfilled', disabled: true };
    return viewSection({
      id: 'v3', title: '层级下钻',
      description: '层级与下钻粒度由主数据配置提供；未回填时只给占位/禁用态，不写死层级数或下钻下限。每层保持口径一致与区间显示，出口/漏斗口径隔离。',
      children: [
        parameterForm(ctx.session, { configs: ctx.configs || {} }),
        ...resultKit(ctx),
        ...queryPanels(ctx),
        panel('层级路径与逐级操作', [
          h('p', { 'aria-label': `当前层级路径：${path}`, class: 'hint' }, `当前层级路径：${path}`),
          h('div', { class: 'row-flow' },
            h('button', { type: 'button', ...drillAttrs, 'data-direction': 'down', 'aria-label': '进入下一层级' }, '进入下一层'),
            h('button', { type: 'button', ...drillAttrs, 'data-direction': 'up', 'aria-label': '返回上一层级' }, '返回上级'),
            h('button', { type: 'button', 'data-action': 'flow', 'data-flow': 'levelResults' }, '按当前层级查询结果'),
            h('a', { href: '#v1' }, '返回 V1 总览看板')),
          h('ul', {}, ...(tree.configured
            ? tree.levels.map((level) => h('li', {},
                `${level}${level === s.level ? '（当前层）' : ''}：口径 ${measure}，区间 ${formatInterval(interval, measure, version)}`))
            : [h('li', {}, `启用层级待配置回填（${PLACEHOLDER}）`)])),
          tree.configured ? null
            : h('p', { class: 'hint' }, `层级树配置项未回填：${tree.display}；来源：${tree.source ?? PLACEHOLDER}；数值判定未启用。`),
        ]),
        chartWithEquivalent({
          id: 'v3-level', title: '层级下钻数值与区间', pattern: '下钻图表',
          summary: '层级树按配置渲染；每层数值与区间保持同一口径；动力类型 × 价格带分层维度保留；订单/锁单/交付漏斗与出口口径隔离展示',
          columns: COLUMNS,
          rows: tree.levels.map((level) => ({ label: level, path, value: null, interval: formatInterval(interval, measure, version) })),
          measure, interval, version,
        }),
        h('p', { class: 'hint' }, `版本标识：${version}；待确认项以「${PLACEHOLDER}」占位。`),
      ],
    });
  },
};
