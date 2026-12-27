/** FDC-01 页面外壳与一致导航、FDC-05 焦点与键盘基础设施、FDC-12 折叠导航（AX-01/02/03/05/10、RS-05）。 */
import { el } from './dom.js';
import { decide } from './data.js';
import { announce } from './status.js';

const NARROW = '(max-width: 48rem)';

export function renderShell(root, pages) {
  const navList = el('ul', {}, pages.map((page) => el('li', {},
    el('a', { href: `#/${page.id}`, 'data-page': page.id }, `${page.id.toUpperCase()} ${page.title}`))));
  const nav = el('nav', { class: 'app-nav', id: 'app-nav', 'aria-label': '主导航' }, navList);
  const toggle = el('button', {
    class: 'nav-toggle', type: 'button', 'aria-expanded': 'true', 'aria-controls': 'app-nav',
  }, '展开或收起主导航');

  const media = window.matchMedia(NARROW);
  const applyNav = () => {
    toggle.hidden = !media.matches;
    nav.hidden = media.matches && toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(!nav.hidden));
  };
  toggle.addEventListener('click', () => {
    nav.hidden = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!nav.hidden));
    announce(nav.hidden ? '主导航已收起，隐藏项不可聚焦。' : '主导航已展开。');
  });
  media.addEventListener('change', applyNav);
  applyNav();

  const help = el('button', { type: 'button', id: 'help-button' }, '使用说明');
  const dialog = el('dialog', { id: 'help-dialog', 'aria-labelledby': 'help-title' }, [
    el('h2', { id: 'help-title', text: '使用说明' }),
    el('p', { text: '本系统输出为带区间与假设说明的预测，不构成销量目标或经营承诺。' }),
    el('ul', {}, [
      el('li', { text: '可用 Tab / Shift+Tab 遍历全部控件，页面首个焦点为「跳转到主内容」。' }),
      el('li', { text: '图表均可切换为等价数据表；长表格滚动容器可用键盘聚焦后滚动。' }),
      el('li', { text: '未回填的口径、阈值与参数显示「待回填」/「待判定」，不展示推测值。' }),
      el('li', { text: '状态变化通过状态消息公告，不会移动当前焦点。' }),
    ]),
    el('button', { type: 'button', id: 'help-close' }, '关闭使用说明'),
  ]);
  let returnFocus = null;
  help.addEventListener('click', () => {
    returnFocus = document.activeElement;
    dialog.showModal();
  });
  dialog.querySelector('#help-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (returnFocus && document.contains(returnFocus)) returnFocus.focus();
  });

  const main = el('main', { id: 'main', class: 'app-main', tabindex: '-1' });
  const footer = el('footer', { class: 'app-footer' }, [
    el('p', { text: '展示层只读消费既有接口；V1.0 不提供回写下游业务系统、自动定价或生产排程下发入口（IV-12、BR-16）。' }),
  ]);

  root.append(el('div', { class: 'app-shell' }, [
    el('header', { class: 'app-header' }, [
      el('div', { class: 'header-row' }, [
        el('p', { class: 'app-title', text: '汽车销量预测系统 · 展示层' }),
        el('div', { class: 'header-actions' }, [help, toggle]),
      ]),
      nav,
      dialog,
    ]),
    main,
    footer,
  ]));
}

export function setActivePage(pageId) {
  for (const link of document.querySelectorAll('.app-nav a')) {
    if (link.dataset.page === pageId) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

/** 导航后把焦点放到唯一 h1（AX-03：状态切换后焦点不丢失、顺序与阅读顺序一致）。 */
export function focusHeading() {
  const heading = document.querySelector('#main h1');
  if (heading) heading.focus();
}

/** FDC-11：页面 / 导出 / 订阅 / API 共用同一权限判定来源，隐藏控件不可聚焦。 */
export function actionGroup(capability, label, controls) {
  const decision = decide(capability);
  const section = el('section', { class: 'panel', 'aria-label': label }, [
    el('h2', { text: label }),
    el('p', { class: 'panel-note', text: decision.allowed
      ? '统一权限判定结果允许本操作；导出 / 订阅 / API 路径使用同一判定来源。'
      : decision.reason }),
  ]);
  const buttons = el('div', { class: 'button-row' }, controls);
  if (!decision.allowed) buttons.hidden = true;
  section.append(buttons);
  return section;
}

export function permissionNotice() {
  const decision = decide('view_results');
  if (decision.allowed || decision.state === 'pending_fill') {
    return el('p', { class: 'panel-note', text: decision.reason });
  }
  return el('div', { role: 'alert', class: 'panel' }, [
    el('strong', { text: '越权拒绝：' }),
    decision.reason,
    el('p', { text: '下一步：联系管理员核对权限口径，并到 P-10 审计日志查询拒绝记录。' }),
  ]);
}
