/**
 * FD-12 业务规则与约束执行点（与 src/carsell/measures.py / metrics.py 语义对齐）。
 * 前端只做展示与语义对齐：不内置换算系数、不重算指标、不重命名指标、
 * 不内置阈值/容差/达标线，不判定等级符合或清单覆盖。
 */

export class MeasureError extends Error {
  constructor(message) {
    super(message);
    this.name = 'MeasureError';
  }
}

// 恰六枚举，标签与 MEASURE_LABELS 一致（R-02、FE-B-01）。
export const MEASURE_TYPES = Object.freeze([
  'wholesale', 'retail', 'insurance', 'delivery', 'order', 'export',
]);
export const MEASURE_LABELS = Object.freeze({
  wholesale: '批发',
  retail: '零售',
  insurance: '上险',
  delivery: '交付',
  order: '订单',
  export: '出口',
});

export const PENDING_TEXT = '未提供-待回填';
export const FORECAST_NOT_TARGET = '预测 ≠ 目标';

export function validateMeasure(value) {
  if (typeof value !== 'string') throw new MeasureError('measure_type 必须是字符串');
  const normalized = value.trim().toLowerCase();
  if (!MEASURE_TYPES.includes(normalized)) {
    throw new MeasureError(`未知口径 ${String(value)}；合法值：${MEASURE_TYPES.join('/')}`);
  }
  return normalized;
}

export function measureLabel(value) {
  return MEASURE_LABELS[validateMeasure(value)];
}

/** 汇总前执行：跨口径混加被拒绝，保留原筛选（R-03、assert_same_measure）。 */
export function assertSameMeasure(items) {
  let found = null;
  (items ?? []).forEach((item, index) => {
    if (!item || !('measure_type' in item)) {
      throw new MeasureError(`第 ${index} 条记录缺少 measure_type`);
    }
    const value = validateMeasure(item.measure_type);
    if (found === null) found = value;
    else if (found !== value) {
      throw new MeasureError(
        `跨口径混加被拒绝：已见 ${found}，第 ${index} 条为 ${value}；请先按口径字典换算并标注`,
      );
    }
  });
  return found;
}

export function rejectCrossMeasure(current, requested) {
  if (Array.isArray(requested) && requested.length > 1) {
    return { rejected: true, message: '口径必选单选；跨口径混加被拒绝，请先按口径字典换算并标注', measure: current };
  }
  const other = Array.isArray(requested) ? requested[0] : requested;
  if (other && other !== current) {
    return { rejected: true, message: '跨口径混加被拒绝，请先按口径字典换算并标注', measure: current };
  }
  return { rejected: false, message: '', measure: current };
}

/** R-05：P10 ≤ P50 ≤ P90 且下界 ≤ 上界；异常走 FD-04 数据异常态。 */
export function intervalValidity(point) {
  if (!point || typeof point !== 'object') return false;
  const { p10, p50, p90 } = point;
  if (![p10, p50, p90].every((n) => typeof n === 'number' && Number.isFinite(n))) return false;
  return p10 <= p50 && p50 <= p90 && p10 <= p90;
}

export const CONSISTENCY_STATES = Object.freeze({
  consistent: '一致',
  inconsistent: '不一致',
  pending: PENDING_TEXT,
});

/** R-14 / FE-B-08：容差未回填一律「未提供-待回填」，不判定为「一致」。 */
export function consistencyState({ toleranceProvided = false, differenceWithinTolerance = null } = {}) {
  if (!toleranceProvided || differenceWithinTolerance === null) return CONSISTENCY_STATES.pending;
  return differenceWithinTolerance ? CONSISTENCY_STATES.consistent : CONSISTENCY_STATES.inconsistent;
}

/** R-11：质量状态标识（文本冗余），不判达标、不进入导出结论。 */
export function qualityLabel(flag) {
  switch (flag) {
    case 'dirty': return '脏数据（质量规则未通过）';
    case 'exempt': return '已豁免（附豁免说明）';
    case 'normal': return '正常';
    default: return PENDING_TEXT;
  }
}

/** 指标语义只作展示对齐，公式以 metrics.py 为准（R-06）。 */
export const METRIC_SEMANTICS = Object.freeze({
  WAPE: '主指标；sum|a-f| / sum|a|',
  MAPE: '跳过实际值为 0 的样本',
  RMSE: '均方根误差',
  MAE: '平均绝对误差',
  Bias: '正值表示整体高估',
  区间覆盖率: 'P10–P90 名义水平 0.8',
  基线提升率: '(baseline_wape - model_wape) / baseline_wape',
});
