/**
 * P-01~10 页面装配矩阵（design.md 2.3）。
 * 每个页面只由共享构件 FDC-01~14 装配，不引入页面专属的一次性机制；
 * 权限约束文字沿用 4.1 P 表，8.1 矩阵与 4.1 P 表冲突由 OU-04 / F-02 关闭，此处不裁定。
 */
import { el } from './dom.js';
import { getActions } from './data.js';
import { contextBar, chartEquivalent, exportPreview, judgementPanel, EQUIVALENT_COLUMNS } from './result.js';
import { dataTable } from './table.js';
import { createForm } from './forms.js';
import { longTaskPanel, stateSamples, statusRegion, announce } from './status.js';
import { actionGroup, permissionNotice } from './shell.js';
import { drilldownPanel, scenarioPanel, versionPanel } from './interactions.js';

const S = Object.freeze({
  load: 'loading', normal: 'normal', empty: 'empty', failed: 'failed',
  pending: 'pending_fill', denied: 'denied', readonly: 'readonly',
});

/** 页面清单与装配矩阵（编号、必需状态、构件组合与 FAC 落点保持一致）。 */
export const PAGES = Object.freeze([
  {
    id: 'p-01', title: '数据接入与质量',
    fdc: ['01', '03', '04', '07', '11', '14'],
    states: [S.load, S.normal, S.empty, S.failed, S.denied],
    parts: ['states', 'status', 'form', 'table', 'permissions', 'task'],
    table: { caption: '采集任务列表与质量报告', columns: [
      { key: 'task_id', label: '任务 ID' }, { key: 'status', label: '状态' },
      { key: 'quality', label: '质量报告' }, { key: 'exemption', label: '豁免原因文本' },
    ] },
    form: { legend: '采集任务配置与豁免登记', fields: [
      { name: 'source', label: '数据源标识', required: true, hint: '仅登记配置，不回填任何数值阈值。' },
      { name: 'reason', label: '豁免原因', hint: '豁免登记必须给出原因文本。' },
    ] },
    capability: 'configure_source',
  },
  {
    id: 'p-02', title: '汇总看板',
    fdc: ['01', '02', '03', '06', '08', '11', '12'],
    states: [S.load, S.normal, S.empty, S.failed, S.pending, S.denied, S.readonly],
    parts: ['context', 'states', 'status', 'chart', 'drilldown', 'permissions', 'responsive'],
    capability: 'view_results',
  },
  {
    id: 'p-03', title: '预测发起',
    fdc: ['01', '03', '04', '05', '11', '14'],
    states: [S.load, S.normal, S.failed, S.pending, S.denied],
    parts: ['states', 'status', 'form', 'keyboard', 'permissions', 'task'],
    form: { legend: '预测参数', fields: [
      { name: 'measure', label: '口径', type: 'select', required: true,
        options: [{ value: '', label: '待回填（主口径由 O2 决定）' }], hint: '主口径未回填显示「待回填」，禁止发起对外结果。' },
      { name: 'level', label: '层级', type: 'select', required: true,
        options: [{ value: '', label: '待回填（层级选项由主数据接口给出）' }] },
      { name: 'horizon', label: '周期', type: 'select', required: true,
        options: [{ value: '', label: '待回填（周期选项由接口给出）' }] },
      { name: 'assumptions', label: '假设说明', hint: '随参数快照留痕。' },
    ] },
    capability: 'launch_forecast',
  },
  {
    id: 'p-04', title: '预测结果与下钻',
    fdc: ['01', '02', '03', '05', '06', '07', '08', '10', '11', '12'],
    states: [S.load, S.normal, S.empty, S.failed, S.pending, S.denied, S.readonly],
    parts: ['context', 'states', 'status', 'keyboard', 'chart', 'table', 'drilldown', 'export', 'permissions', 'responsive'],
    table: { caption: '结果明细（长表格）', columns: EQUIVALENT_COLUMNS },
    capability: 'export_subscribe',
  },
  {
    id: 'p-05', title: '情景模拟与对比',
    fdc: ['01', '02', '03', '04', '05', '06', '09', '12', '13'],
    states: [S.load, S.normal, S.empty, S.failed, S.pending, S.denied, S.readonly],
    parts: ['context', 'states', 'status', 'form', 'keyboard', 'chart', 'scenario', 'version', 'responsive'],
    form: { legend: '情景变量调节（键盘等价）', fields: [
      { name: 'variable', label: '变量', type: 'select', required: true,
        options: [{ value: '', label: '待回填（变量清单由接口给出）' }], hint: '未回填变量标注「不参与计算」。' },
      { name: 'note', label: '假设说明', hint: '变量调节不生成业务数值。' },
    ] },
    capability: 'scenario_compare',
  },
  {
    id: 'p-06', title: '偏差预警与归因',
    fdc: ['01', '02', '03', '06', '07', '11', '12'],
    states: [S.load, S.normal, S.empty, S.failed, S.pending, S.denied],
    parts: ['context', 'states', 'status', 'chart', 'table', 'judgement', 'permissions', 'responsive'],
    table: { caption: '偏差列表与归因贡献', columns: [
      { key: 'measure_type', label: '口径' }, { key: 'deviation', label: '偏差' },
      { key: 'feature', label: '特征贡献' }, { key: 'event', label: '事件贡献' },
      { key: 'structure', label: '结构贡献' }, { key: 'alarm', label: '告警等级（文字标签）' },
    ] },
    capability: 'view_results',
  },
  {
    id: 'p-07', title: '报表与订阅',
    fdc: ['01', '03', '04', '10', '11', '14'],
    states: [S.load, S.normal, S.empty, S.failed, S.denied],
    parts: ['states', 'status', 'form', 'export', 'permissions', 'task'],
    form: { legend: '订阅配置', fields: [
      { name: 'channel', label: '订阅渠道标识', required: true, hint: '格式 / 渠道 / 频率待 OD-05、OU-09 确认，不预设取值。' },
    ] },
    capability: 'export_subscribe',
  },
  {
    id: 'p-08', title: '实验与回测',
    fdc: ['01', '02', '03', '06', '07', '12', '13'],
    states: [S.load, S.normal, S.empty, S.failed, S.pending, S.denied],
    parts: ['context', 'states', 'status', 'chart', 'table', 'version', 'responsive'],
    table: { caption: '分层 × 分周期指标报告（无隐藏列）', columns: [
      { key: 'layer', label: '分层' }, { key: 'horizon', label: '周期' },
      { key: 'wape', label: 'WAPE' }, { key: 'mape', label: 'MAPE' },
      { key: 'rmse', label: 'RMSE' }, { key: 'mae', label: 'MAE' },
      { key: 'bias', label: 'Bias' }, { key: 'coverage', label: '区间覆盖率' },
    ] },
    capability: 'view_results',
  },
  {
    id: 'p-09', title: '版本中心',
    fdc: ['01', '03', '05', '07', '11', '13'],
    states: [S.load, S.normal, S.empty, S.failed, S.denied, S.readonly],
    parts: ['states', 'status', 'keyboard', 'table', 'permissions', 'version'],
    table: { caption: '四版本快照与重放比对记录', columns: [
      { key: 'version_ids', label: '四版本快照' }, { key: 'status', label: '版本状态' },
      { key: 'operator', label: '操作人' }, { key: 'diff', label: '逐层级差异' },
      { key: 'replay', label: '重放比对记录' },
    ] },
    capability: 'version_freeze',
  },
  {
    id: 'p-10', title: '配置与审计',
    fdc: ['01', '03', '04', '07', '11', '13', '14'],
    states: [S.load, S.normal, S.empty, S.failed, S.pending, S.denied],
    parts: ['states', 'status', 'form', 'table', 'permissions', 'version', 'task'],
    table: { caption: '审计日志检索结果', columns: [
      { key: 'operator', label: '操作人' }, { key: 'action', label: '操作' },
      { key: 'version', label: '版本记录' }, { key: 'result', label: '写操作结果' },
    ] },
    form: { legend: '配置变更', fields: [
      { name: 'config_type', label: '配置类型', type: 'select', required: true,
        options: [{ value: '', label: '待回填（配置类型由接口给出）' }] },
      { name: 'effective_at', label: '生效时间', hint: '配置变更不自动回填数值阈值。' },
    ] },
    capability: 'configure_source',
  },
]);

/** 共享构件装配：同一构件在所有页面复用，口径 / 状态 / 权限 / 图表等价只定义一次。 */
export const BUILDERS = Object.freeze({
  context: (page, ctx) => contextBar(ctx),
  states: (page) => stateSamples(page.states),
  status: (page, ctx) => statusRegion({
    state: ctx.pending_fill === false ? 'normal' : 'pending_fill',
    reason: ctx.pending_fill === false
      ? '既有结果查询接口已提供本页数据。'
      : '既有接口适配层尚未提供本页业务数值，页面保持「待回填」，不展示推测值。',
  }),
  chart: (page, ctx) => chartEquivalent(ctx, {
    id: `${page.id}-chart`, caption: `${page.title} · 图表等价数据表`,
  }),
  table: (page, ctx) => dataTable({
    id: `${page.id}-table`, caption: page.table.caption, columns: page.table.columns,
    rows: Array.isArray(ctx.rows) ? ctx.rows : [],
    regionLabel: `${page.table.caption}（可键盘滚动）`,
  }),
  drilldown: (page, ctx) => drilldownPanel(ctx),
  scenario: (page, ctx) => scenarioPanel(ctx),
  export: (page, ctx) => exportPreview(ctx),
  judgement: (page, ctx) => judgementPanel(ctx),
  version: () => versionPanel(),
  task: () => longTaskPanel(),
  form: (page) => {
    const ready = typeof getActions().submit === 'function';
    const section = createForm({
      id: `${page.id}-form`,
      legend: page.form.legend,
      fields: page.form.fields,
      onSubmit: (values) => {
        const action = getActions().submit;
        if (typeof action !== 'function') {
          announce(`${page.form.legend}：动作未接入，未提交任何请求。`, true);
          return;
        }
        action(page.id, values);
        announce(`${page.form.legend}：已提交，等待既有接口返回任务状态；重复提交按幂等键处理。`);
      },
    });
    const button = section.querySelector('button[type="submit"]');
    if (!ready && button) button.disabled = true;
    if (!ready) {
      section.append(el('p', {
        class: 'panel-note',
        text: '动作未接入：等待既有接口适配层注入 submit 回调，未提交任何请求；提交入口不可用。',
      }));
    }
    return section;
  },
  keyboard: () => el('section', { class: 'panel', 'aria-label': '键盘与焦点' }, [
    el('h2', { text: '键盘与焦点' }),
    el('p', { text: '页面首个可聚焦项为「跳转到主内容」；DOM 顺序与阅读顺序一致；无仅悬停 / 仅拖拽 / 仅双击功能。' }),
    el('p', { class: 'panel-note', text: '「使用说明」弹层有焦点进入与返回；状态公告不移动焦点（AX-01/02/03、FDC-05）。' }),
  ]),
  permissions: (page) => {
    const ready = typeof getActions().operate === 'function';
    const button = el('button', {
      type: 'button',
      disabled: !ready,
      onclick: () => {
        const action = getActions().operate;
        if (typeof action !== 'function') {
          announce('动作未接入，未提交任何请求。', true);
          return;
        }
        action(page.id, page.capability);
        announce('已提交操作请求，等待既有接口返回结果。');
      },
    }, '执行操作');
    const section = actionGroup(page.capability, '统一权限判定下的操作入口', [
      button,
      el('a', { href: '#/p-10' }, '审计日志入口'),
    ]);
    if (!ready) {
      section.append(el('p', {
        class: 'panel-note',
        text: '动作未接入：等待既有接口适配层注入 operate 回调，未提交任何请求；操作入口不可用。',
      }));
    }
    return section;
  },
  responsive: () => el('section', { class: 'panel', 'aria-label': '适配与动效偏好' }, [
    el('h2', { text: '适配与动效偏好' }),
    el('p', { text: '窄屏折叠导航的隐藏项不可聚焦；图表可切换等价数据表；长表格滚动容器可键盘聚焦后滚动。' }),
    el('p', { class: 'panel-note', text: '遵循系统「减少动效」偏好；断点 / 支持矩阵待 OU-02、OU-03 关闭，本页不作达标判定。' }),
  ]),
});

export function renderPage(page, ctx) {
  return page.parts.map((part) => BUILDERS[part](page, ctx));
}

/** API / 文件触点说明：只读消费，不提供任何回写入口（IV-12、BR-16、FII-07）。 */
export function apiBoundaryNote() {
  return el('p', { class: 'panel-note', text: 'API / 文件触点：只读消费既有七类接口，无下游业务系统回写入口（IV-12、BR-16、FII-07）。' });
}
