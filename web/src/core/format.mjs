/**
 * FD-03 数值四要素共享渲染器。
 * 所有页面数值、表格/文本等价物与导出文件复用同一渲染结果（FE-B-05/12）。
 * 任一数值必须同屏给出口径中文标签、区间或假设说明入口、版本标识、
 * 历史/预测分界，并带「预测 ≠ 目标」提示；缺失口径即抛错，禁止无口径裸数字。
 */
import { FORECAST_NOT_TARGET, MEASURE_LABELS, PENDING_TEXT, measureLabel } from './rules.mjs';

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function numberContext(options = {}) {
  const {
    value,
    measure,
    interval = null,
    version,
    phase = '预测',
    assumption = '假设说明入口',
    quality = null,
    sample = false,
  } = options;
  if (!measure) throw new Error('禁止无口径裸数字：缺少 measure_type');
  if (version === undefined || version === null || version === '') {
    throw new Error('数值缺少版本标识');
  }
  const label = measureLabel(measure);
  const intervalText = interval ? `区间 ${interval}` : `假设说明：${assumption}`;
  return {
    label,
    measure,
    value: value === undefined || value === null ? PENDING_TEXT : value,
    intervalText,
    versionText: `版本 ${version}`,
    phaseText: `历史/预测分界：${phase}`,
    hint: FORECAST_NOT_TARGET,
    qualityText: quality ? `质量标识：${quality}（不判达标、不进入导出结论）` : '',
    sampleText: sample ? '演示样例数据（非生产参数、非预测结论）' : '',
  };
}

/** 文本等价物与导出文件共用的单一渲染结果。 */
export function renderNumberText(options) {
  const c = numberContext(options);
  return [
    `${c.value}`,
    `口径：${c.label}`,
    c.intervalText,
    c.versionText,
    c.phaseText,
    c.hint,
    c.qualityText,
    c.sampleText,
  ].filter(Boolean).join('；');
}

export function renderNumber(options) {
  const c = numberContext(options);
  const text = renderNumberText(options);
  const parts = [
    `<strong>${escapeHtml(c.value)}</strong>`,
    `<span class="num-label">口径：${escapeHtml(c.label)}</span>`,
    `<span class="num-interval">${escapeHtml(c.intervalText)}</span>`,
    `<span class="num-version">${escapeHtml(c.versionText)}</span>`,
    `<span class="num-phase">${escapeHtml(c.phaseText)}</span>`,
    `<span class="num-hint">${escapeHtml(c.hint)}</span>`,
  ];
  if (c.qualityText) {
    parts.push(`<span class="num-quality" role="note">${escapeHtml(c.qualityText)}</span>`);
  }
  if (c.sampleText) parts.push(`<span class="num-sample">${escapeHtml(c.sampleText)}</span>`);
  return `<span class="number-context" role="group" data-measure="${escapeHtml(c.measure)}" aria-label="${escapeHtml(text)}">${parts.join('')}</span>`;
}

/**
 * FD-11 导出：以当前筛选 + 版本快照生成制表符分隔文本；
 * 每行数值由 renderNumberText 生成，与页面及文本等价物同源。
 * 格式/渠道待 FE-O-8/DQ-04 关闭，此处只做机制与一致性。
 */
/** 制表符分隔文本的单列值：单元内制表符/换行一律折叠，避免撕开列数。 */
function cell(value) {
  return String(value ?? '').replaceAll('\t', ' ').replaceAll('\r', ' ').replaceAll('\n', ' ');
}

export function renderExport(state, rows) {
  const HEADERS = [
    '值', '口径中文标签', '区间/假设说明', '版本标识', '历史/预测分界', '提示', '质量标识', '样例来源',
    '筛选快照',
  ];
  const header = HEADERS.join('\t');
  const snapshot = cell(`口径=${MEASURE_LABELS[state.measure_type] ?? PENDING_TEXT};版本=${state.version_id};情景=${state.scenario_id};周期=${state.horizon};回测窗口=${state.window};标注态=${state.annotation}`);
  // 逐行从 numberContext 显式构造固定 9 列，不从文本切割反推列（FE-AC-11 同源且不错位）。
  const lines = rows.map((row) => {
    const c = numberContext(row);
    return [
      c.value, `口径：${c.label}`, c.intervalText, c.versionText, c.phaseText, c.hint,
      c.qualityText, c.sampleText, snapshot,
    ].map(cell).join('\t');
  });
  return ['销量预测系统 Web · 演示导出（制表符分隔文本；导出格式待 FE-O-8）', header, ...lines].join('\n');
}
