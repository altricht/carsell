/* 包级共享 helper（无领域 receiver）：8 个薄视图共用的语义骨架，避免各视图重复实现 L2 规则。 */

import { h } from '../ui/dom.js';
import { fourElements } from '../ui/four-elements.js';
import { statusPanel } from '../ui/status.js';
import { queryPanel } from '../ui/query-data.js';

/** 语义标题层级：页面 h1 → 视图 h2 → 区块 h3，不跳级；地标由 aria-labelledby 命名。 */
export function viewSection({ id, title, description = '', children = [] }) {
  return h('section', {
    class: 'view-section', 'aria-labelledby': `${id}-title`, 'data-view': id,
  },
    h('h2', { id: `${id}-title` }, `${id.toUpperCase()} ${title}`),
    description ? h('p', { class: 'hint' }, description) : null,
    ...children);
}

/** 结果类视图常驻四要素 + 「预测 ≠ 目标」 + 统一状态面板。 */
export function resultKit(ctx) {
  return [fourElements(ctx.result || null), statusPanel(ctx.status || { kind: 'info' })];
}

/** 视图声明的只读语义动作 → 归一化应答的等价文本摘要/数据表；无数据时返回空数组。 */
export function queryPanels(ctx) {
  const actions = ctx.contractActions || [];
  const data = ctx.queryData || {};
  return actions.filter((action) => data[action]).map((action) => queryPanel(action, data[action]));
}

/** 写操作按钮：统一显式确认入口（M-11）。 */
export function confirmButton({ label, action, title = '确认操作' }) {
  return h('button', {
    type: 'button', 'data-action': 'confirm-write', 'data-contract-action': action,
    'data-confirm-title': title, 'aria-label': `${label}（需显式确认）`,
  }, label);
}

/** 简单区块。 */
export function panel(title, children, attrs = {}) {
  return h('section', { class: 'panel', 'aria-label': title, ...attrs },
    h('h3', {}, title), ...children);
}
