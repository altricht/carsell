/**
 * FDC-02 结果上下文条（固定可见）、FDC-06 图表 ↔ 等价数据表双表示、
 * FDC-10 导出 / 订阅上下文预览与阻断反馈。
 * 三者都消费 design.md 2.5 的同一份结果上下文对象（IV-01/02/09/11、BR-18）。
 */
import { el } from './dom.js';
import {
  NON_COMMITMENT, decide, displayFlag, displayJudgement, displayValue,
  getExportContext, getActions,
} from './data.js';
import { dataTable } from './table.js';
import { announce } from './status.js';

const CONTEXT_FIELDS = [
  ['measure_type', '口径（measure_type）', displayValue],
  ['converted', '是否已换算', displayFlag],
  ['source_measure', '来源口径', displayValue],
  ['dictionary_version', '口径字典版本', displayValue],
  ['version_ids', '四版本快照标识', displayValue],
  ['hierarchy_levels', '层级', displayValue],
  ['horizon', '周期', displayValue],
  ['unit', '单位', displayValue],
  ['generated_at', '生成时间', displayValue],
  ['p10', 'P10', displayValue],
  ['p50', 'P50', displayValue],
  ['p90', 'P90', displayValue],
  ['assumptions', '假设说明', displayValue],
];

/** 同屏固定展示，不提供关闭 / 折叠到不可见的入口（IV-02、FAC-04）。 */
export function contextBar(ctx) {
  return el('section', { class: 'panel context-bar span-all', 'aria-label': '结果上下文（固定可见）' }, [
    el('h2', { text: '结果上下文（固定可见）' }),
    el('dl', {}, CONTEXT_FIELDS.flatMap(([key, label, format]) => [
      el('dt', { text: label }),
      el('dd', { text: format(ctx[key]) }),
    ])),
    el('p', { class: 'non-commitment', text: ctx.non_commitment || NON_COMMITMENT }),
    el('p', { class: 'panel-note', text: '阈值 / 容差 / 产能参数未回填时显示「待回填」，不作达标判定；告警仅显示「待判定」。' }),
  ]);
}

/** 等价数据表列：覆盖口径、版本、周期、单位、点预测、区间、版本差异、归因项（IV-11、FAC-17）。 */
export const EQUIVALENT_COLUMNS = Object.freeze([
  { key: 'measure_type', label: '口径' },
  { key: 'version_ids', label: '版本' },
  { key: 'horizon', label: '周期' },
  { key: 'unit', label: '单位' },
  { key: 'point', label: '点预测' },
  { key: 'p10', label: 'P10' },
  { key: 'p50', label: 'P50' },
  { key: 'p90', label: 'P90' },
  { key: 'version_diff', label: '版本差异' },
  { key: 'attribution', label: '归因项' },
]);

/** 图形仅为装饰（aria-hidden）；文字图例 + 图案 + 等价表承载信息（AX-07/08、IV-03/11、RS-03）。 */
export function chartEquivalent(ctx, { id = 'chart-equivalent', caption = '图表等价数据表' } = {}) {
  const tableId = `${id}-table`;
  const visual = el('div', { class: 'chart-visual', 'aria-hidden': 'true' }, [
    el('p', { class: 'panel-note', text: ctx.series?.length
      ? '图形化区间带（装饰）；完整数值见下方固定文字摘要与等价数据表。'
      : '图形化区间带暂无可绘制数据（不绘制推测曲线）；数值见下方固定文字摘要与等价数据表。' }),
    el('div', { class: 'chart-band' }, [
      el('span', { class: 'band-p10', text: 'P10 下界（虚线）' }),
      el('span', { class: 'band-p50', text: 'P50 中位（实线＋斜纹）' }),
      el('span', { class: 'band-p90', text: 'P90 上界（点线）' }),
    ]),
  ]);

  const legend = el('ul', { class: 'legend' }, [
    el('li', { text: '文字图例：P10 = 下界（虚线）、P50 = 中位（实线＋斜纹）、P90 = 上界（点线）；区分不依赖颜色。' }),
    el('li', { text: '口径、版本、周期、单位、点预测、区间、版本差异与归因项均在等价数据表中逐列给出。' }),
  ]);

  const rows = (Array.isArray(ctx.series) ? ctx.series : []).map((item) => ({
    measure_type: item.measure_type ?? ctx.measure_type,
    version_ids: item.version_ids ?? ctx.version_ids,
    horizon: item.horizon ?? ctx.horizon,
    unit: item.unit ?? ctx.unit,
    point: item.point,
    p10: item.p10,
    p50: item.p50,
    p90: item.p90,
    version_diff: item.version_diff ?? ctx.version_diff,
    attribution: item.attribution ?? ctx.attribution,
  }));

  // aria-controls 指向被实际折叠的滚动容器；内层 table 另用 id，避免 id 重复。
  const table = dataTable({
    id: `${tableId}-inner`,
    caption,
    columns: EQUIVALENT_COLUMNS,
    rows,
    regionLabel: `${caption}（可键盘滚动）`,
  });
  table.id = tableId;

  // 等价数值的文字摘要固定可见：折叠等价表后仍保留一份不可隐藏的数值表示。
  const summary = el('p', {
    class: 'chart-equivalent-summary',
    text: rows.length
      ? rows.map((row, index) => `第 ${index + 1} 行：${EQUIVALENT_COLUMNS
        .map((col) => `${col.label}=${displayValue(row[col.key])}`).join('；')}`).join(' ')
      : '暂无数据：既有结果查询接口未提供本图数值，不生成推测值；等价数据表显示空态原因与下一步。',
  });

  const toggle = el('button', { type: 'button', 'aria-expanded': 'true', 'aria-controls': tableId }, '隐藏等价数据表');
  toggle.addEventListener('click', () => {
    const show = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(show));
    table.hidden = !show;
    toggle.textContent = show ? '隐藏等价数据表' : '显示等价数据表';
    announce(show ? '已显示等价数据表。' : '已隐藏等价数据表；固定文字摘要仍提供等价数值。');
  });

  return el('section', { class: 'panel', 'aria-label': '图表与等价数据表' }, [
    el('h2', { text: '图表与等价数据表' }),
    visual,
    legend,
    summary,
    toggle,
    table,
    el('p', { class: 'panel-note', text: '文字摘要固定可见且不可隐藏；等价数据表可折叠，切换按钮的 aria-controls 与 aria-expanded 指向同一滚动容器。数值与桌面视图来自同一结果上下文对象（RS-03、BR-18）。' }),
  ]);
}

/**
 * 交付前逐字段核对：元数据（口径 / 版本 / 周期 / 单位 / 层级 / 换算标注 / 假设说明 /
 * 生成时间）与数值（点预测、P10/P50/P90、版本差异、归因项）都纳入比对。
 * 未提供 / 空值一律视为「待回填」，不得与另一侧的「待回填」折叠成一致（IV-09、BR-18）。
 */
const CONSISTENCY_KEYS = Object.freeze([
  'measure_type', 'converted', 'source_measure', 'dictionary_version', 'version_ids',
  'hierarchy_levels', 'hierarchy_path', 'horizon', 'unit', 'generated_at', 'assumptions',
  'point', 'p10', 'p50', 'p90', 'version_diff', 'attribution',
]);

/** 按字段类型规范化：区分「未提供 / 空」与「有值」，数组 / 对象不退化成 [object Object]。 */
function normalizeContextValue(value) {
  if (value === null || value === undefined || value === '') return null;
  if (Array.isArray(value)) {
    return value.length ? value.map(normalizeContextValue).join('|') : null;
  }
  if (typeof value === 'object') {
    const names = Object.keys(value).sort();
    return names.length ? names.map((name) => `${name}:${normalizeContextValue(value[name])}`).join(',') : null;
  }
  return String(value).trim() || null;
}

/** FDC-10：交付前预览上下文并与页面核对；不一致或待回填时阻断交付且给出原因（IV-09、BR-18）。 */
export function exportPreview(ctx) {
  const exportCtx = getExportContext();
  const actions = getActions();
  const permission = decide('export_subscribe');
  const missing = [];
  const differences = [];
  for (const key of CONSISTENCY_KEYS) {
    const pageValue = normalizeContextValue(ctx[key]);
    const exported = exportCtx ? normalizeContextValue(exportCtx[key]) : null;
    if (pageValue === null || exported === null) missing.push(key);
    else if (pageValue !== exported) differences.push(key);
  }
  const actionReady = typeof actions.export === 'function';
  const blocked = !exportCtx || missing.length > 0 || differences.length > 0
    || !permission.allowed || !actionReady;
  const reasons = [];
  if (!exportCtx) reasons.push('导出物上下文待回填：交付前需与页面上下文核对。');
  if (missing.length) reasons.push(`上下文待回填 / 缺失字段：${missing.join('、')}；阻断交付，不作一致结论。`);
  if (differences.length) reasons.push(`上下文不一致字段：${differences.join('、')}；阻断交付。`);
  if (!permission.allowed) reasons.push(permission.reason);
  if (!actionReady) reasons.push('动作未接入：等待既有接口适配层注入 export 回调，未提交任何请求。');

  const deliver = el('button', { type: 'button', disabled: blocked }, '导出 / 订阅');
  deliver.addEventListener('click', () => {
    if (blocked || typeof actions.export !== 'function') {
      announce('交付被阻断，未提交任何请求。', true);
      return;
    }
    actions.export(ctx);
    announce('已提交导出 / 订阅请求，等待既有接口返回任务状态。');
  });

  return el('section', { class: 'panel', 'aria-label': '导出与订阅上下文预览' }, [
    el('h2', { text: '导出与订阅上下文预览' }),
    el('dl', {}, [
      el('dt', { text: '页面结果上下文（逐字段）' }),
      el('dd', { text: CONSISTENCY_KEYS.map((key) => `${key}=${displayValue(ctx[key])}`).join(' · ') }),
      el('dt', { text: '导出物上下文（逐字段）' }),
      el('dd', { text: exportCtx
        ? CONSISTENCY_KEYS.map((key) => `${key}=${displayValue(exportCtx[key])}`).join(' · ')
        : '待回填（既有导出 / 订阅接口未提供上下文）' }),
      el('dt', { text: '一致性核对' }),
      el('dd', { text: blocked
        ? '阻断（未完成一致性核对）'
        : `一致（已逐字段核对 ${CONSISTENCY_KEYS.length} 项：同版本、同口径、同层级与数值）` }),
    ]),
    el('p', { class: 'panel-note', text: reasons.length ? reasons.join(' ') : '上下文一致，可提交交付请求。' }),
    el('div', { class: 'button-row' }, deliver),
  ]);
}

/** 阈值未回填仅显示「待判定」，不展示推测性告警结论（IV-04、BR-12）。 */
export function judgementPanel(ctx) {
  return el('section', { class: 'panel', 'aria-label': '阈值与告警判定' }, [
    el('h2', { text: '阈值与告警判定' }),
    el('p', {}, [el('strong', { text: '告警判定：' }), displayJudgement(ctx.pending_judgement === false ? ctx.alarm_level : null)]),
    el('p', { class: 'panel-note', text: '阈值 / 容差 / 产能参数未回填前不作达标判定，也不生成推测性告警结论。' }),
  ]);
}
