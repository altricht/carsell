/* 单页报告分区的共享语义骨架（FD-M-13、FA11Y-01/10）。
 * 页面 h1 → 分区 h2 → 区块 h3 不跳级；每个分区以 aria-labelledby 命名，命名与锚点一致。
 */

import { h } from '../ui/dom.js';

/** 分区：稳定的 id / 标题 / 描述 / 状态语义，导航锚点与之对应。 */
export function reportSection({ id, title, description = '', children = [], status = null }) {
  return h('section', {
    class: 'report-section', id, 'aria-labelledby': `${id}-title`,
    'data-report-section': id,
  },
    h('h2', { id: `${id}-title` }, title),
    description ? h('p', { class: 'section-lead' }, description) : null,
    status ? h('p', { class: 'hint', 'data-status-kind': status.kind ?? 'info' }, `当前状态：${status.message || '状态提示'}`) : null,
    ...children);
}

/** 圆角卡片语义区块；标题层级不跳级。 */
export function panel(title, children, attrs = {}) {
  return h('section', { class: 'card', 'aria-label': title, ...attrs },
    h('h3', {}, title), ...children);
}
