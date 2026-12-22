/* M-09 图形 + 等价文本摘要 / 可访问数据表 / 可切换视图（A11Y-4/5、RESP-3/4）。
 * 系列以文本标签、形状与图例区分，颜色不是唯一编码；替代内容含口径、区间与版本。
 */

import { h } from './dom.js';
import { PLACEHOLDER, formatInterval, MEASURE_UNCONFIGURED, VERSION_UNCONFIGURED } from '../contract/normalize.js';

/** 可访问数据表：caption + th[scope] + 文本单元格；不产生横向不可达死角（表格可纵向降级）。 */
export function accessibleTable({ id, caption, columns, rows }) {
  return h('div', { class: 'table-scroll', id: `${id}-table-wrap` },
    h('table', { id: `${id}-table` },
      h('caption', {}, caption),
      h('thead', {}, h('tr', {}, ...columns.map((c) => h('th', { scope: 'col' }, c.label)))),
      h('tbody', {}, ...rows.map((row) =>
        h('tr', {}, ...columns.map((c) => h('td', {}, row[c.key] === null || row[c.key] === undefined ? PLACEHOLDER : String(row[c.key]))))))));
}

/**
 * 图形与等价替代同数据、同四要素。
 * 文本摘要常驻；完整数据表可键盘切换（按钮 aria-expanded / aria-controls）。
 */
export function chartWithEquivalent({
  id, title, summary, columns = [], rows = [],
  measure = MEASURE_UNCONFIGURED, interval = { p10: null, p50: null, p90: null },
  version = VERSION_UNCONFIGURED, pattern = '区间带',
} = {}) {
  const caption = `${title} 等价数据表（口径：${measure}；版本：${version}）`;
  const summaryText = `${title} 文本摘要：${summary || '数据待契约回填'}。${formatInterval(interval, measure, version)}。系列以文本标签与形状区分，不以颜色为唯一编码。`;
  return h('figure', { class: 'chart-figure', 'aria-label': title, 'data-pattern': pattern },
    h('figcaption', {}, title),
    h('p', { class: 'chart-summary' }, summaryText),
    h('div', { class: 'chart-visual', 'aria-hidden': 'true', 'data-series-text-labels': 'true' },
      ...rows.map((row) => h('div', { class: 'bar', 'data-shape': 'solid-outline' },
        `${String(row.label ?? title)}：${row.value === null || row.value === undefined ? PLACEHOLDER : String(row.value)}`))),
    h('p', { class: 'hint' }, `图例：${pattern}（实线边框 + 文本标签）；口径：${measure}；区间：${formatInterval(interval, measure, version)}`),
    h('button', {
      type: 'button', class: 'chart-toggle', 'data-action': 'toggle-table',
      'aria-expanded': 'false', 'aria-controls': `${id}-table-wrap`, 'data-chart-id': id,
    }, '显示等价数据表'),
    accessibleTable({ id, caption, columns, rows }),
  );
}

/** 表格切换控制器：只改呈现，不改数据或四要素（FD-O4 关闭前的机制实现）。 */
export function createTableToggle(root, announce) {
  const toggles = [...root.querySelectorAll('[data-action="toggle-table"]')];
  for (const button of toggles) {
    const wrap = root.querySelector(`#${button.getAttribute('aria-controls')}`);
    if (!wrap) continue;
    wrap.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', () => {
      const open = button.getAttribute('aria-expanded') === 'true';
      button.setAttribute('aria-expanded', String(!open));
      button.textContent = open ? '显示等价数据表' : '收起等价数据表';
      wrap.hidden = open;
      if (announce) announce(`${button.closest('figure')?.getAttribute('aria-label') || '图表'}：${open ? '已收起' : '已显示'}等价数据表`);
    });
  }
  return toggles.length;
}
