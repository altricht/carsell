/**
 * 展示层数据边界（design.md 2.5「单一结果上下文对象」、3.3 最小字段集、FII-01~07）。
 *
 * - 前端不新增端点、不自行 fetch、不做口径换算、不二次汇总、不编造占位数字
 *   （IV-01/04/06、BR-01/02/06、A5、design.md 3.1）。
 * - 注入点由「既有七类接口」的适配层在页面装载前提供；未提供时业务数值一律为
 *   null，界面显示「待回填」/「待判定」（IV-04、FDC-03）。
 * - 权限判定结果来自统一来源（FDC-11、IF-07、BR-15）；此处不裁定 8.1 矩阵与
 *   4.1 P 表的冲突（OU-04 / F-02）。
 */

export const PENDING_FILL = '待回填';
export const PENDING_JUDGEMENT = '待判定';

export const NON_COMMITMENT = '预测 ≠ 目标：结果为带区间与假设说明的预测，不构成销量目标或经营承诺。';

/** SM-01/02/03 的文字标签（只表达既定状态名称，不新增状态、不补取消分支：OU-08 / F-12）。 */
export const SM01_STATES = Object.freeze({
  created: '已创建', queued: '已排队', running: '运行中', validating: '校验中',
  published: '已发布', failed: '失败', cancelled: '已取消',
});
export const SM02_STATES = Object.freeze({
  draft: '生成中', published: '已发布', frozen: '已冻结', superseded: '已被新版本取代',
});
export const SM03_STATES = Object.freeze({
  scheduled: '已排程', running: '运行中', succeeded: '已完成', failed: '失败', retrying: '重试中',
});

const EMPTY_CONTEXT = Object.freeze({
  measure_type: null,
  converted: null,
  source_measure: null,
  dictionary_version: null,
  version_ids: null,
  hierarchy_path: [],
  hierarchy_levels: null,
  horizon: null,
  unit: null,
  point: null,
  p10: null,
  p50: null,
  p90: null,
  assumptions: null,
  non_commitment: NON_COMMITMENT,
  generated_at: null,
  version_diff: null,
  attribution: null,
  hierarchy_error: null,
  pending_fill: true,
  pending_judgement: true,
  missing_items: [],
  series: [],
  rows: [],
});

/** 所有结果视图（上下文条 / 图表 / 等价表 / 导出预览）共用这一份对象。 */
export function getResultContext() {
  const injected = globalThis.__CARSELL_RESULT_CONTEXT__;
  if (!injected || typeof injected !== 'object') return EMPTY_CONTEXT;
  return Object.freeze({ ...EMPTY_CONTEXT, ...injected });
}

export function isPending(value) {
  return value === null || value === undefined || value === '';
}

export function displayValue(value) {
  return isPending(value) ? PENDING_FILL : String(value);
}

export function displayFlag(value) {
  if (isPending(value)) return PENDING_FILL;
  return value === true || value === 'true' ? '是（已按字典换算）' : '否（未换算）';
}

export function displayJudgement(value) {
  return isPending(value) ? PENDING_JUDGEMENT : String(value);
}

/** 统一权限判定结果；capability 只是向统一来源询问的「操作标识」，不是角色能力矩阵。 */
export function getPermissionResult() {
  const result = globalThis.__CARSELL_PERMISSIONS__;
  return result && typeof result === 'object' ? result : null;
}

export function decide(capability) {
  const result = getPermissionResult();
  if (!result || !Array.isArray(result.capabilities)) {
    return {
      allowed: false,
      state: 'pending_fill',
      reason: '权限判定结果待回填：操作入口暂不可用，请联系管理员补齐统一权限判定来源。',
    };
  }
  if (result.capabilities.includes(capability)) return { allowed: true, state: 'normal', reason: '' };
  return {
    allowed: false,
    state: 'denied',
    reason: result.denyReason || `越权拒绝：统一权限判定结果不含「${capability}」操作，可在 P-10 审计日志查询。`,
  };
}

/** 既有接口适配层注入的任务 / 版本 / 导出上下文 / 动作回调；前端不定义端点。 */
export function getTask() {
  const task = globalThis.__CARSELL_TASK__;
  return task && typeof task === 'object' ? task : null;
}
export function getVersion() {
  const version = globalThis.__CARSELL_VERSION__;
  return version && typeof version === 'object' ? version : null;
}
export function getExportContext() {
  const value = globalThis.__CARSELL_EXPORT_CONTEXT__;
  return value && typeof value === 'object' ? value : null;
}
export function getActions() {
  const actions = globalThis.__CARSELL_ACTIONS__;
  return actions && typeof actions === 'object' ? actions : {};
}
