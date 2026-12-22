/* M-03 错误归一化：错误类别 → 可读提示 + 可重试标志（不吞错误、不展示半成品数值）。
 * 错误码本身的物理取值属 O16/DO-2 待关闭，此处只保留类别语义与原始码透传。
 */

import { MEASURE_CONFLICT } from './normalize.js';

export const ERROR_CATEGORIES = Object.freeze({
  MEASURE_CONFLICT: 'measure-conflict',
  PERMISSION_DENIED: 'permission-denied',
  QUALITY_BLOCKED: 'quality-blocked',
  TASK_FAILED: 'task-failed',
  VALIDATION_ERROR: 'validation-error',
  CONTRACT_UNAVAILABLE: 'contract-unavailable',
  UNKNOWN: 'unknown',
});

const MESSAGES = Object.freeze({
  [ERROR_CATEGORIES.MEASURE_CONFLICT]: MEASURE_CONFLICT,
  [ERROR_CATEGORIES.PERMISSION_DENIED]: '权限不足：该视图或数据范围不可访问，已拒绝呈现（后端鉴权为准）',
  [ERROR_CATEGORIES.QUALITY_BLOCKED]: '数据质量门禁受阻：脏数据不展示为有效预测，请查看质量报告；有效豁免另行标注',
  [ERROR_CATEGORIES.TASK_FAILED]: '预测任务失败：不展示部分结果，可重试',
  [ERROR_CATEGORIES.VALIDATION_ERROR]: '入参校验未通过：请修正标识的必填项后重试',
  [ERROR_CATEGORIES.CONTRACT_UNAVAILABLE]: '契约未配置或未联调：仅可走查机制与占位态，不产生业务数值',
  [ERROR_CATEGORIES.UNKNOWN]: '发生未分类错误：不展示半成品数值，可重试或联系管理员',
});

const ALIASES = Object.freeze({
  'measure_conflict': ERROR_CATEGORIES.MEASURE_CONFLICT,
  'permission_denied': ERROR_CATEGORIES.PERMISSION_DENIED,
  'quality_blocked': ERROR_CATEGORIES.QUALITY_BLOCKED,
  'task_failed': ERROR_CATEGORIES.TASK_FAILED,
  'validation_error': ERROR_CATEGORIES.VALIDATION_ERROR,
  'contract_unavailable': ERROR_CATEGORIES.CONTRACT_UNAVAILABLE,
});

/** 归一化任意来源的错误；未知类别落到可读的通用错误，不吞错误。 */
export function normalizeError(raw) {
  const obj = raw && typeof raw === 'object' ? raw : { detail: String(raw ?? '') };
  const candidate = obj.category ?? obj.error_category ?? obj.code ?? obj.type ?? null;
  const category = Object.values(ERROR_CATEGORIES).includes(candidate)
    ? candidate
    : (ALIASES[candidate] || ERROR_CATEGORIES.UNKNOWN);
  const retryable = category === ERROR_CATEGORIES.TASK_FAILED ||
    category === ERROR_CATEGORIES.VALIDATION_ERROR ||
    category === ERROR_CATEGORIES.UNKNOWN;
  return {
    category,
    message: MESSAGES[category],
    detail: obj.detail ?? obj.message ?? null,
    rawCode: candidate && !Object.values(ERROR_CATEGORIES).includes(candidate) ? String(candidate) : null,
    retryable,
    /* 任何错误类别到达时都停用结果区：越权/质量门禁/任务失败/未知类别不得与旧数值同屏，
     * 也不得展示半成品（FB-05/06/11、design.md 5.5、FD-C-04）。 */
    renderData: false,
  };
}

/** 页面状态所需的错误提示对象（供 M-07 状态面板使用）。 */
export function errorStatus(raw) {
  const error = normalizeError(raw);
  return {
    kind: error.category === ERROR_CATEGORIES.MEASURE_CONFLICT ? 'measure-conflict'
      : error.category === ERROR_CATEGORIES.PERMISSION_DENIED ? 'permission-denied'
      : error.category === ERROR_CATEGORIES.QUALITY_BLOCKED ? 'quality-blocked'
      : error.category === ERROR_CATEGORIES.TASK_FAILED ? 'task-failed'
      : error.category === ERROR_CATEGORIES.CONTRACT_UNAVAILABLE ? 'contract-unavailable'
      : 'error',
    message: error.message,
    detail: error.detail,
    retryable: error.retryable,
  };
}
