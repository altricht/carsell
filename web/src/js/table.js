/** FDC-07 长表格与滚动容器原语（AX-05、RS-04、FAC-14/25）。 */
import { el } from './dom.js';
import { displayValue, PENDING_FILL } from './data.js';
import { announce } from './status.js';

/**
 * @param {{id:string, caption:string, columns:Array<{key:string,label:string}>,
 *          rows?:Array<object>, emptyReason?:string, regionLabel?:string}} options
 */
export function dataTable({ id, caption, columns, rows = [], emptyReason, regionLabel }) {
  const bodyRows = [];
  if (rows.length === 0) {
    bodyRows.push(el('tr', {}, [
      el('td', { class: 'empty-cell', colspan: String(columns.length) },
        emptyReason || '暂无数据：既有结果查询接口未提供本表记录，下一步为补齐前置数据或调整筛选条件。'),
    ]));
  } else {
    for (const row of rows) {
      bodyRows.push(el('tr', {}, columns.map((col, index) =>
        el(index === 0 ? 'th' : 'td', { scope: index === 0 ? 'row' : null },
          displayValue(row[col.key])))));
    }
  }
  const tbody = el('tbody', {}, bodyRows);

  const headCells = columns.map((col, index) => {
    const thElement = el('th', { scope: 'col', 'aria-sort': 'none' });
    const sortButton = el('button', { type: 'button', 'aria-label': `按${col.label}排序` }, `${col.label} ⇅`);
    sortButton.addEventListener('click', () => {
      const table = thElement.closest('table');
      const previous = thElement.getAttribute('aria-sort');
      Array.from(table.querySelectorAll('thead th')).forEach((th) => th.setAttribute('aria-sort', 'none'));
      const direction = previous === 'ascending' ? 'descending' : 'ascending';
      const current = Array.from(tbody.querySelectorAll('tr'));
      if (!tbody.querySelector('.empty-cell')) {
        current.sort((a, b) => {
          const left = a.children[index]?.textContent || '';
          const right = b.children[index]?.textContent || '';
          const pending = (value) => value === PENDING_FILL || value === '';
          // 「待回填」/ 空值在升序与降序都排末尾；数值列按数值而非字典序比较。
          if (pending(left)) return pending(right) ? 0 : 1;
          if (pending(right)) return -1;
          const numeric = (value) => {
            const parsed = Number(String(value).replace(/,/g, ''));
            return String(value).trim() !== '' && Number.isFinite(parsed) ? parsed : null;
          };
          const l = numeric(left);
          const r = numeric(right);
          const comparison = l !== null && r !== null
            ? l - r
            : left.localeCompare(right, 'zh-CN');
          return direction === 'ascending' ? comparison : -comparison;
        });
        current.forEach((tr) => tbody.append(tr));
      }
      thElement.setAttribute('aria-sort', direction);
      announce(`表格已按${col.label}${direction === 'ascending' ? '升序' : '降序'}排列。`);
    });
    thElement.append(sortButton);
    return thElement;
  });

  const table = el('table', { id }, [
    el('caption', { text: caption }),
    el('thead', {}, el('tr', {}, headCells)),
    tbody,
  ]);

  return el('div', {
    class: 'table-scroll',
    role: 'region',
    'aria-label': regionLabel || caption,
    tabindex: '0',
  }, table);
}
