/* 单页报告导航与流动布局（FD-M-9、FP-01、FRESP-01/02）。
 * 唯一 nav 地标标识「报告」，只承载页面内定位锚点，不是视图/路由入口列表；
 * 折叠只改呈现，不移除任何锚点、不重置业务状态。
 */

import { h } from './dom.js';

/** 页面内定位锚点：与 8 视图/多入口导航可区分，无 hash 路由。 */
export const REPORT_ANCHORS = Object.freeze([
  { id: 'report-filters', label: '筛选' },
  { id: 'report-metrics', label: '概览指标' },
  { id: 'report-trend', label: '月度趋势' },
  { id: 'report-cars', label: '车型明细' },
  { id: 'report-forecast', label: '12 个月预测' },
  { id: 'report-notes', label: '说明' },
]);

export function navigation({ folded = false } = {}) {
  return h('ul', { class: 'nav-list', 'aria-label': '报告页内定位', 'data-folded': String(folded) },
    ...REPORT_ANCHORS.map((item) => h('li', {},
      h('a', {
        href: `#${item.id}`,
        'aria-label': `本报告内定位：${item.label}`,
        'data-anchor': item.id,
      }, item.label))));
}

/** 内容驱动的流动容器；窄视口由 CSS 自动降级为纵向，不移除内容。 */
export function flowContainer(children, { label = '报告内容区' } = {}) {
  return h('div', { class: 'grid-flow', role: 'group', 'aria-label': label }, ...children);
}

/** 折叠导航控制器：只切 data-folded 与 aria-expanded，不移除任何入口。 */
export function createNavController({ toggle, nav, session, announce }) {
  if (!toggle || !nav) return null;
  function apply(folded) {
    nav.setAttribute('data-folded', String(folded));
    toggle.setAttribute('aria-expanded', String(!folded));
    toggle.textContent = folded ? '展开页内定位' : '折叠页内定位';
    session.foldNav(folded);
    if (announce) announce(folded ? '页内定位已折叠，全部锚点仍保留' : '页内定位已展开');
  }
  toggle.addEventListener('click', () => apply(session.get().navFolded !== true));
  apply(session.get().navFolded === true);
  return { apply };
}

export const REDUCED_MOTION_NOTE = '减少动效偏好下界面完整可用；关键信息不以动效为唯一传达手段，无自动无限循环动画';
