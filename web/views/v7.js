/* M-12 / V7 报表与订阅：导出与页面数值一致、随附四要素；订阅配置与导出记录可查询。 */

import { h } from '../ui/dom.js';
import { formField } from '../ui/forms.js';
import { chartWithEquivalent } from '../ui/charts.js';
import { PLACEHOLDER, normalizeMeasureType } from '../contract/normalize.js';
import { viewSection, resultKit, panel, queryPanels } from './section.js';

const RECORD_COLUMNS = [
  { key: 'label', label: '导出 / 订阅记录' }, { key: 'params', label: '口径/层级/周期/版本/情景参数' },
  { key: 'elements', label: '四要素随附' }, { key: 'state', label: '状态' },
];

export default {
  id: 'v7', title: '报表与订阅', isResultView: true,
  contractActions: ['export.request', 'subscription.query', 'subscription.configure'],
  states: ['正常结果', '无数据', '契约未配置'],
  build(ctx) {
    const measure = ctx.result?.measure.label ?? '口径未配置';
    const interval = ctx.result?.interval ?? { p10: null, p50: null, p90: null };
    const version = ctx.result?.version.present ? ctx.result.version.display : '版本未配置';
    const params = ctx.session.queryParams();
    /* 四要素齐备才允许导出；未齐备时按钮禁用并给出程序可确定的禁用态（FB-02、FC-12）。 */
    const canExport = ctx.result?.complete === true;
    const paramsText = [
      `口径=${params.measure_type ? normalizeMeasureType(params.measure_type).label : PLACEHOLDER}`, `层级=${params.level}`,
      `区域=${params.region_level}`, `周期=${params.period ?? PLACEHOLDER}`,
      `版本=${params.version ?? PLACEHOLDER}`, `情景=${params.scenario ?? PLACEHOLDER}`,
    ].join(' / ');
    return viewSection({
      id: 'v7', title: '报表与订阅',
      description: '导出请求与页面取数使用同一组参数；导出结果随附口径、区间、假设说明与版本标识；订阅配置与记录可查询。',
      children: [
        ...resultKit(ctx),
        ...queryPanels(ctx),
        panel('报表导出', [
          h('p', { 'aria-label': `本次导出参数：${paramsText}`, class: 'hint' }, `本次导出参数（与页面同参）：${paramsText}`),
          h('div', { class: 'row-flow' },
            h('button', {
              type: 'button', 'data-action': 'flow', 'data-flow': 'requestExport',
              disabled: !canExport, 'data-fill-status': canExport ? 'filled' : 'unfilled',
            }, '导出报表'),
            h('button', { type: 'button', 'data-action': 'flow', 'data-flow': 'subscriptionQuery' }, '查询订阅配置')),
          canExport ? null
            : h('p', { class: 'hint' }, '四要素未齐备：不允许展示与导出预测数值，导出请求不会发出；请先按口径/版本配置补全后再试（FB-02、FD-C-03）。'),
          h('p', { class: 'hint' }, '导出格式、订阅通道与推送频率待 FO-8/DO-4 关闭，此处不写猜测值；各视口与辅助技术形态下入口、反馈与四要素不降级。'),
        ]),
        panel('定时订阅配置', [
          h('div', { class: 'row-flow' },
            formField({ name: 'subscription_scope', label: '订阅范围', description: '订阅配置可查询；范围与口径一致' }),
            formField({ name: 'subscription_channel', label: '订阅通道', control: 'input', disabled: true, description: '通道待 FO-8/DO-4 关闭，不填猜测值' }),
            formField({ name: 'subscription_frequency', label: '推送频率', control: 'input', disabled: true, description: '频率待 FO-8/DO-4 关闭，不填猜测值' })),
          h('button', { type: 'button', 'data-action': 'confirm-write', 'data-contract-action': 'subscription.configure', 'data-confirm-title': '保存订阅配置' }, '保存订阅配置（需确认）'),
        ]),
        chartWithEquivalent({
          id: 'v7-records', title: '导出记录与四要素一致性', pattern: '记录表',
          summary: '导出与页面数值逐项比对；随附口径、区间、假设说明与版本标识',
          columns: RECORD_COLUMNS,
          rows: [
            { label: '最近导出记录', params: paramsText, elements: '口径 / 区间 / 假设说明 / 版本标识', state: PLACEHOLDER },
            { label: '订阅记录', params: paramsText, elements: '口径 / 区间 / 假设说明 / 版本标识', state: PLACEHOLDER },
          ],
          measure, interval, version,
        }),
      ],
    });
  },
};
