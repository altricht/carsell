/* M-12 / V8 管理配置 / 审计：来源与回填状态、未双签换算规则不可启用、越权拒绝、审计查询。 */

import { h } from '../ui/dom.js';
import { formField } from '../ui/forms.js';
import { chartWithEquivalent } from '../ui/charts.js';
import { statusPanel } from '../ui/status.js';
import {
  PLACEHOLDER, CONFIG_STATES, BATCH_STATES, JUDGEMENT_DISABLED,
  MEASURE_UNCONFIGURED, VERSION_UNCONFIGURED,
} from '../contract/normalize.js';
import { viewSection, panel, confirmButton, queryPanels } from './section.js';

const AUDIT_COLUMNS = [
  { key: 'label', label: '审计记录' }, { key: 'source', label: '来源' },
  { key: 'status', label: '回填 / 操作状态' }, { key: 'trace', label: '留痕' },
];

/* V-09 关键元素落位（design.md 4.3 / FD-O-01）：采集任务状态、质量规则结果与重试入口以查询/提示为主。 */
const QUALITY_COLUMNS = [
  { key: 'label', label: '数据源与质量项' }, { key: 'value', label: '配置 / 规则结果' },
  { key: 'state', label: '状态与回填状态' },
];
const QUALITY_ROWS = [
  { label: '数据源配置', value: null, state: PLACEHOLDER },
  { label: '采集任务状态', value: null, state: `批次状态语义：${BATCH_STATES.join(' / ')}` },
  { label: '质量规则结果', value: null, state: PLACEHOLDER },
  { label: '豁免登记', value: null, state: '有效豁免另行标注，需鉴权与留痕' },
  { label: '重试入口', value: null, state: '失败时由统一状态面板给出可重试按钮，重试执行真实语义动作' },
];

/* V-10 关键元素落位（design.md 4.3 / FD-O-01）：谱系、生命周期、生效区间与换算标注状态可读。 */
const DICTIONARY_COLUMNS = [
  { key: 'label', label: '主数据与口径字典项' }, { key: 'value', label: '内容 / 数值' },
  { key: 'state', label: '回填 / 标注状态' },
];
const DICTIONARY_ROWS = [
  { label: '数据谱系', value: null, state: PLACEHOLDER },
  { label: '生命周期', value: null, state: PLACEHOLDER },
  { label: '生效区间', value: null, state: PLACEHOLDER },
  { label: '口径字典查询', value: null, state: '经主数据与口径字典契约查询' },
  { label: '口径字典导出', value: null, state: '导出与页面数值一致性由同参导出核对' },
  { label: '换算标注状态', value: null, state: '口径字典未双签时不提供跨口径换算值，仅展示原口径并标注' },
];

export default {
  id: 'v8', title: '管理配置 / 审计', isResultView: false,
  contractActions: ['master.config', 'results.audit', 'results.quality-report', 'quality.exemption', 'quality.exemption.revoke'],
  states: [...CONFIG_STATES, ...BATCH_STATES],
  build(ctx) {
    const configs = ctx.configs || {};
    const configEntries = Object.entries(configs).filter(([, v]) => v && typeof v === 'object' && 'status' in v);
    return viewSection({
      id: 'v8', title: '管理配置 / 审计',
      description: '配置项显示来源与回填状态；未双签换算规则不可启用；越权操作被拒绝；审计日志可非视觉查询。',
      children: [
        statusPanel(ctx.status || { kind: 'info' }),
        ...queryPanels(ctx),
        panel('数据源、口径字典与阈值配置', [
          h('div', { class: 'row-flow' },
            ...configEntries.map(([key, config]) => formField({
              name: `config_${key}`, label: config.key, control: 'input',
              description: `来源：${config.source ?? PLACEHOLDER}；回填状态：${config.status === 'filled' ? '已回填' : '未回填'}；禁止硬编码阈值`,
              value: config.status === 'filled' ? config.display : null,
              disabled: config.status !== 'filled',
            }))),
          !configEntries.length ? h('p', { class: 'hint' }, `配置项待主数据与口径字典契约回填，以「${PLACEHOLDER}」占位。`) : null,
          statusPanel({ kind: 'judgement-disabled' }),
          h('p', { class: 'hint' }, `配置项状态语义：${CONFIG_STATES.join(' → ')}；「生效」态门槛待 FO-12 关闭；${JUDGEMENT_DISABLED} 时不显示达标结论。`),
        ]),
        panel('口径换算规则与权限', [
          h('button', { type: 'button', disabled: true, 'data-fill-status': 'unfilled', 'aria-label': '启用口径换算规则（未双签，不可启用）' }, '启用口径换算规则（未双签不可启用）'),
          h('p', { class: 'hint' }, '换算系数不内置；口径字典双签与生效区间由主数据契约提供。越权操作明确拒绝，不渲染越权数据（后端鉴权为准）。'),
          /* 规则说明为普通静态文本；真实拒绝事件由统一状态面板按错误类别呈现。 */
          h('p', { class: 'hint' }, '规则说明：权限不足时菜单/数据不可见或明确拒绝，以后端鉴权为准。'),
        ]),
        panel('数据接入质量门禁', [
          h('p', { class: 'hint' }, `数据批次状态语义：${BATCH_STATES.join(' → ')}；脏数据不展示为有效预测。`),
          h('div', { class: 'row-flow' },
            h('button', { type: 'button', 'data-action': 'flow', 'data-flow': 'qualityReport' }, '查看质量报告'),
            h('button', { type: 'button', 'data-action': 'flow', 'data-flow': 'masterConfig' }, '查询配置来源与回填状态'),
            h('button', { type: 'button', 'data-action': 'flow', 'data-flow': 'auditQuery' }, '查询审计日志'),
            confirmButton({ label: '豁免登记（需鉴权、限期、留痕）', action: 'quality.exemption', title: '质量豁免登记' }),
            confirmButton({ label: '撤销豁免', action: 'quality.exemption.revoke', title: '撤销质量豁免' })),
          h('p', { class: 'hint' }, '规则说明：数据质量门禁受阻时脏数据不展示为有效预测；有效豁免另行标注。'),
        ]),
        chartWithEquivalent({
          id: 'v8-audit', title: '写操作与数据变更审计日志', pattern: '审计表格',
          summary: '审计日志可以非视觉方式查询；含豁免、审批、回滚与配置生效记录',
          columns: AUDIT_COLUMNS,
          rows: [
            { label: '豁免登记 / 撤销', source: PLACEHOLDER, status: PLACEHOLDER, trace: '后端审计承接' },
            { label: '审批 / 回滚', source: PLACEHOLDER, status: PLACEHOLDER, trace: '后端审计承接' },
            { label: '配置生效', source: PLACEHOLDER, status: PLACEHOLDER, trace: '后端审计承接' },
          ],
          measure: MEASURE_UNCONFIGURED, interval: { p10: null, p50: null, p90: null }, version: VERSION_UNCONFIGURED,
        }),
        panel('V-09 数据源与质量报告（关键元素）', [
          h('p', { class: 'hint' }, '本节承载需求视图 V-09 的可读结构：数据源配置、采集任务状态、质量规则结果、豁免登记与重试入口；完整规则结果由契约提供，不展示部分写入结果。'),
          chartWithEquivalent({
            id: 'v8-quality', title: '数据源、采集任务与质量规则结果', pattern: '质量报告',
            summary: '采集任务状态、质量规则结果与豁免登记可定位；失败重试由统一状态面板承接',
            columns: QUALITY_COLUMNS, rows: QUALITY_ROWS,
            measure: MEASURE_UNCONFIGURED, interval: { p10: null, p50: null, p90: null }, version: VERSION_UNCONFIGURED,
          }),
        ]),
        panel('V-10 主数据与口径字典（关键元素）', [
          h('p', { class: 'hint' }, '本节承载需求视图 V-10 的可读结构：谱系与生命周期、生效区间、口径字典查询/导出与换算标注状态；口径先行，跨口径混加被拒绝。'),
          chartWithEquivalent({
            id: 'v8-dictionary', title: '谱系、生效区间与口径字典', pattern: '字典表格',
            summary: '谱系与生命周期、生效区间、字典查询与导出、换算标注状态可定位且带等价文本替代',
            columns: DICTIONARY_COLUMNS, rows: DICTIONARY_ROWS,
            measure: MEASURE_UNCONFIGURED, interval: { p10: null, p50: null, p90: null }, version: VERSION_UNCONFIGURED,
          }),
          h('p', { class: 'hint' }, `${JUDGEMENT_DISABLED}：换算系数、阈值与生效区间取值均未回填，不内置猜测值（FB-11、FE-O-08）。`),
        ]),
      ],
    });
  },
};
