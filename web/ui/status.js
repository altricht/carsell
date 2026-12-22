/* M-07 统一状态反馈与状态播报（A11Y-6、6.3 状态播报、FHB-2/5）。
 * 静态文本 + 统一播报区双通道，不依赖视觉闪烁或动效。
 */

import { h } from './dom.js';
import { PLACEHOLDER, JUDGEMENT_DISABLED } from '../contract/normalize.js';

export const STATUS_KINDS = Object.freeze([
  'loading', 'empty', 'empty-measure', 'error', 'error-validation', 'measure-conflict',
  'permission-denied', 'quality-blocked', 'task-failed', 'judgement-disabled',
  'contract-unavailable', 'success', 'info',
]);

const TEXT = Object.freeze({
  loading: '正在加载：请稍候，任务状态与结果将以文本同步播报',
  empty: '无数据：当前口径/层级/周期下没有可展示数据',
  'empty-measure': '口径未配置：请先从主数据与口径字典选择口径',
  error: '发生错误：可按提示重试',
  'error-validation': '入参校验未通过：请修正标识的必填项',
  'measure-conflict': '跨口径混加被拒绝，请先按口径字典换算并标注',
  'permission-denied': '权限不足：菜单/数据不可见或明确拒绝（后端鉴权为准）',
  'quality-blocked': '数据质量门禁受阻：脏数据不展示为有效预测，可查看质量报告；有效豁免另行标注',
  'task-failed': '预测任务失败：不展示部分结果，可重试',
  'judgement-disabled': `${JUDGEMENT_DISABLED}：阈值配置项未回填，不显示「已达标/未达标」结论`,
  'contract-unavailable': '契约未配置或未联调：仅可走查机制与占位态，不产生业务数值',
  success: '操作成功：结果与状态已更新',
  info: '状态提示',
});

/* 只有真实错误类别到达时才使用断言式播报；默认「契约未配置」是常驻说明，
 * 不应在每次重绘时与统一播报区（role=status）重复触发 alert（6.3、A11Y-6）。 */
const ERROR_KINDS = new Set([
  'error', 'error-validation', 'measure-conflict', 'permission-denied',
  'quality-blocked', 'task-failed',
]);

/** 状态面板（静态文本通道）；可被辅助技术按普通文本读取。 */
export function statusPanel(state = {}) {
  const kind = STATUS_KINDS.includes(state.kind) ? state.kind : 'info';
  const message = state.message || TEXT[kind];
  const retryable = Boolean(state.retryable);
  return h('div', {
    class: 'status-panel',
    role: ERROR_KINDS.has(kind) ? 'alert' : 'note',
    'data-status-kind': kind,
  },
    h('p', { class: ERROR_KINDS.has(kind) ? 'error-text' : 'status-notice' }, message),
    state.detail ? h('p', { class: 'hint' }, String(state.detail)) : null,
    kind === 'judgement-disabled' ? h('p', { class: 'hint' }, `未回填项以「${PLACEHOLDER}」占位或禁用，不参与数值判定`) : null,
    retryable
      ? h('button', { type: 'button', 'data-action': 'retry', 'aria-label': '重试当前操作' }, '重试')
      : null,
  );
}

/** 统一播报区：页面唯一 live region，动态状态经 announce() 写入。 */
export function liveRegion() {
  return h('div', {
    id: 'status-live', class: 'status-live', role: 'status',
    'aria-live': 'polite', 'aria-atomic': 'true',
  });
}

/** 播报静态文本同等内容；不依赖动效。 */
export function announce(region, message) {
  if (!region || !message) return null;
  region.replaceChildren(region.ownerDocument.createTextNode(String(message)));
  return String(message);
}

export { JUDGEMENT_DISABLED };
