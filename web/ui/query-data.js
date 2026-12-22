/* M-09 辅助呈现：只读查询应答的等价文本摘要 + 可访问数据表（FD-C-02/04、FB-03/13）。
 * 数据由 L0 normalizeQueryData() 归一化为语义行；本模块不含字段名猜测、不做数值判定。
 * 未回填/未查询时只给占位，查询结果随附来源与动作标识，便于非视觉方式定位。
 */

import { h } from './dom.js';
import { PLACEHOLDER } from '../contract/normalize.js';
import { accessibleTable } from './charts.js';

const safeId = (action) => `query-${String(action).replace(/[^\w-]/g, '-')}`;

/** 单个语义动作的查询结果面板；normalized = normalizeQueryData(action, raw) 的输出。 */
export function queryPanel(action, normalized) {
  const rows = normalized?.rows || [];
  const id = safeId(action);
  const summary = rows.map((r) => `${r.label}：${r.value}`).join('；') || PLACEHOLDER;
  return h('section', {
    class: 'panel query-data', 'aria-label': `查询结果：${action}`,
    'data-query-action': action,
    'data-fill-status': normalized?.configured ? 'filled' : 'unfilled',
    'data-complete': String(Boolean(normalized?.complete)),
  },
    h('h3', {}, `查询结果：${action}`),
    h('p', { class: 'chart-summary' }, `契约数据文本摘要：${summary}`),
    h('p', { class: 'hint' }, '归一化后的应答以等价文本摘要与数据表同时呈现；缺失项以「待调研确认」占位，不做数值判定。'),
    accessibleTable({
      id, caption: `${action} 等价数据表`,
      columns: [{ key: 'label', label: '字段路径' }, { key: 'value', label: '归一化取值' }],
      rows,
    }),
  );
}
