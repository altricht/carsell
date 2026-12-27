/** 展示层入口：唯一页面标题 / 语言属性由 index.html 与路由保证（FDC-01、AX-05/10）。 */
import { el } from './dom.js';
import { getResultContext } from './data.js';
import { announce } from './status.js';
import { focusHeading, permissionNotice, renderShell, setActivePage } from './shell.js';
import { PAGES, apiBoundaryNote, renderPage } from './pages.js';

function currentPage() {
  const id = window.location.hash.replace(/^#\/?/, '');
  return PAGES.find((page) => page.id === id) || PAGES[0];
}

/** 片段链接（如「跳转到主内容」的 #main）与非法地址不是页面路由，不得触发整页装配。 */
function isPageHash(hash) {
  const id = String(hash).replace(/^#\/?/, '');
  return PAGES.some((page) => page.id === id);
}

function render() {
  const page = currentPage();
  const ctx = getResultContext();
  document.title = `${page.title} · 汽车销量预测系统`;
  const main = document.getElementById('main');
  main.replaceChildren(
    el('h1', { tabindex: '-1', text: `${page.id.toUpperCase()} ${page.title}` }),
    el('p', { class: 'panel-note', text: `装配构件：FDC-${page.fdc.join('、FDC-')}；必需状态见「本页必需状态说明」。` }),
    permissionNotice(),
    el('div', { class: 'page-grid' }, renderPage(page, ctx)),
    apiBoundaryNote(),
  );
  setActivePage(page.id);
  announce(`已打开页面：${page.title}。`, false);
  focusHeading();
}

export function bootstrap() {
  const root = document.getElementById('app');
  if (!root) return;
  renderShell(root, PAGES);
  const skip = document.querySelector('.skip-link');
  if (skip) {
    skip.addEventListener('click', (event) => {
      event.preventDefault();
      const main = document.getElementById('main');
      if (main) main.focus();
    });
  }
  window.addEventListener('hashchange', () => {
    if (!isPageHash(window.location.hash)) {
      announce('当前地址不是页面路由，已保持原有页面，未重新装配页面。', false);
      return;
    }
    render();
  });
  render();
}

if (typeof document !== 'undefined' && document.getElementById('app')) bootstrap();
