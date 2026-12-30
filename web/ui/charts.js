/* 图形 + 等价文本摘要 / 可访问数据表 / 可切换视图（FD-M-8、FP-05c、FA11Y-04/05）。
 * 图形、常驻文本摘要、等价数据表三者消费同一归一化 rows；
 * 系列以文本标签、形状、图例与状态文本区分，颜色不是唯一编码；替代含口径、区间与版本。
 */

import { h } from './dom.js';
import { PLACEHOLDER, formatInterval, MEASURE_UNCONFIGURED, VERSION_UNCONFIGURED } from '../contract/normalize.js';

const show = (v) => v === null || v === undefined ? PLACEHOLDER : String(v);

/** 可访问数据表：caption + th[scope] + 文本单元格；不产生横向不可达死角（表格可纵向降级）。 */
export function accessibleTable({ id, caption, columns, rows }) {
  return h('div', { class: 'table-scroll', id: `${id}-table-wrap` },
    h('table', { id: `${id}-table` },
      h('caption', {}, caption),
      h('thead', {}, h('tr', {}, ...columns.map((c) => h('th', { scope: 'col' }, c.label)))),
      h('tbody', {}, ...rows.map((row) =>
        h('tr', {}, ...columns.map((c) => h('td', {}, show(row[c.key]))))))));
}

/**
 * 图形与等价替代同数据、同口径、同月份标签。
 * 文本摘要常驻；完整数据表可键盘切换（按钮 aria-expanded / aria-controls）。
 * `kindText` 与 `shape` 用于区分历史/实际期与预测期，不以颜色为唯一编码。
 */
export function chartWithEquivalent({
  id, title, summary, columns = [], rows = [],
  measure = MEASURE_UNCONFIGURED, interval = null, intervalText = null,
  version = VERSION_UNCONFIGURED, pattern = '月度趋势', kindText = '历史/实际期',
} = {}) {
  /* intervalText 由同一 rows 派生；未给 interval 表示「该图无区间系列」，
   * 与「区间未回填」是两种语义，历史/实际期图表不呈现预测分位数。 */
  const intervalSummary = intervalText ?? (interval ? formatInterval(interval, measure, version) : null);
  const caption = `${title} 等价数据表（口径：${measure}；版本：${version}；系列：${kindText}）`;
  const summaryText = `${title} 文本摘要：${summary || '数据待契约回填'}。${intervalSummary ? `${intervalSummary}。` : ''}系列：${kindText}；以文本标签、形状与图例区分，不以颜色为唯一编码。`;
  return h('figure', {
    class: 'chart-figure card', 'aria-label': title, 'data-pattern': pattern, 'data-series-kind': kindText,
  },
    h('figcaption', {}, title),
    h('p', { class: 'chart-summary' }, summaryText),
    h('div', { class: 'chart-visual', 'aria-hidden': 'true', 'data-series-text-labels': 'true' },
      ...rows.map((row) => h('div', {
        class: 'bar', 'data-shape': row.shape || 'solid-outline', 'data-month': row.label ?? null,
      },
        `${show(row.label ?? title)}｜${kindText}｜${show(row.value)}` +
        (row.p10 !== undefined || row.p90 !== undefined
          ? `｜P10–P90：${show(row.p10)} – ${show(row.p90)}` : '') +
        `｜口径：${measure}｜版本：${version}`))),
    h('p', { class: 'hint' }, `图例：${kindText}（${pattern}，${rows[0]?.shape || '实线边框 + 文本标签'}）；口径：${measure}；版本：${version}` +
      (intervalSummary ? `；区间：${intervalSummary}` : '')),
    h('button', {
      type: 'button', class: 'chart-toggle', 'data-action': 'toggle-table',
      'aria-expanded': 'false', 'aria-controls': `${id}-table-wrap`, 'data-chart-id': id,
    }, '显示等价数据表'),
    accessibleTable({ id, caption, columns, rows }),
  );
}

/** 表格切换控制器：只改呈现，不改数据或口径（FD-S-2）。 */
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
