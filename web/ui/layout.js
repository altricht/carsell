/* M-10 流动布局容器、可折叠导航、纵向/表格降级与减少动效约定（RESP-1/2/3、A11Y-7/8）。 */

import { h } from './dom.js';

/** 导航地标唯一；8 视图入口在折叠态全部保留（折叠只改呈现，不改功能集合）。 */
export function navigation(items, { active = 'v1', folded = false } = {}) {
  return h('ul', { class: 'nav-list', 'aria-label': '看板视图列表', 'data-folded': String(folded) },
    ...items.map((item) => h('li', {},
      h('a', {
        href: `#${item.id}`,
        'aria-current': item.id === active ? 'page' : null,
        'aria-label': `${item.title}（${item.id.toUpperCase()}）`,
        'data-view': item.id,
      }, `${item.id.toUpperCase()} ${item.title}`))));
}

/** 内容驱动的流动容器；窄视口由 CSS 自动降级为纵向，不移除内容。 */
export function flowContainer(children, { label = '看板内容区' } = {}) {
  return h('div', { class: 'grid-flow', role: 'group', 'aria-label': label }, ...children);
}

/** 折叠导航控制器：只切 data-folded 与 aria-expanded，不移除任何入口。 */
export function createNavController({ toggle, nav, session, announce }) {
  if (!toggle || !nav) return null;
  function apply(folded) {
    nav.setAttribute('data-folded', String(folded));
    toggle.setAttribute('aria-expanded', String(!folded));
    toggle.textContent = folded ? '展开导航' : '折叠导航';
    session.foldNav(folded);
    if (announce) announce(folded ? '导航已折叠，全部 8 个视图入口仍保留' : '导航已展开');
  }
  toggle.addEventListener('click', () => apply(session.get().navFolded !== true));
  apply(session.get().navFolded === true);
  return { apply };
}

export const REDUCED_MOTION_NOTE = '减少动效偏好下界面完整可用；关键信息不以动效为唯一传达手段，无自动无限循环动画';
