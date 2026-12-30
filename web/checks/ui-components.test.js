/* FD-V-1 FA11Y 结构性夹具：四要素、状态播报、控件标签/错误关联、图表等价替代、缩写说明。 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { h, findAll, textOf } from '../ui/dom.js';
import { fourElements, forecastNotes, FORECAST_NOT_TARGET } from '../ui/four-elements.js';
import { statusPanel, liveRegion, announce } from '../ui/status.js';
import { formField, reportFilters } from '../ui/forms.js';
import { chartWithEquivalent, accessibleTable } from '../ui/charts.js';
import { navigation, REDUCED_MOTION_NOTE } from '../ui/layout.js';
import { normalizeResult, CAR_CATEGORIES } from '../contract/normalize.js';
import { createSession } from '../state/session.js';

test('四要素条：点预测与区间同现、常驻「预测 ≠ 目标」、缺项占位', () => {
  const empty = fourElements(null);
  assert.equal(empty.attrs['aria-label'], '预测四要素');
  assert.equal(empty.attrs['data-complete'], 'false');
  assert.equal(findAll(empty, (n) => n.tag === 'dt').length, 4);
  assert.ok(textOf(empty).includes(FORECAST_NOT_TARGET));
  assert.ok(textOf(empty).includes('待调研确认'));
  const full = fourElements(normalizeResult({
    measure_type: 'retail', point: 100,
    interval: { p10: 80, p50: 100, p90: 120 }, assumptions: '假设说明样例',
    version: { data_version: 'd', feature_version: 'f', model_version: 'm', params_snapshot: 'p' },
  }));
  assert.equal(full.attrs['data-complete'], 'true');
  assert.ok(textOf(full).includes('假设说明样例'));
});

test('缩写解释、假设说明位置与「预测 ≠ 目标」在说明区常驻', () => {
  const notes = forecastNotes(null);
  const text = textOf(notes);
  assert.ok(text.includes('P10') && text.includes('P50') && text.includes('P90'));
  assert.ok(text.includes('与点预测的关系待确认'));
  assert.ok(text.includes('假设说明位置'));
  assert.ok(text.includes(FORECAST_NOT_TARGET));
  assert.ok(text.includes('数值判定未启用'));
});

test('状态面板与统一播报区为静态文本 + live region 双通道', () => {
  const disabled = statusPanel({ kind: 'judgement-disabled' });
  assert.ok(textOf(disabled).includes('数值判定未启用'));
  assert.equal(disabled.attrs.role, 'note');
  const failed = statusPanel({ kind: 'task-failed', retryable: true });
  assert.equal(failed.attrs.role, 'alert');
  assert.equal(findAll(failed, (n) => n.attrs['data-action'] === 'retry').length, 1);
  const region = liveRegion();
  assert.equal(region.attrs.role, 'status');
  assert.equal(region.attrs['aria-live'], 'polite');
  assert.equal(region.attrs['aria-atomic'], 'true');
  const fakeDoc = { createTextNode: (t) => ({ text: t }) };
  const fake = { ownerDocument: fakeDoc, replaceChildren: (n) => { fake.written = n; } };
  assert.equal(announce(fake, '报告状态：正在加载'), '报告状态：正在加载');
  assert.equal(fake.written.text, '报告状态：正在加载');
});

test('筛选控件：标签/说明/错误关联、6 类选项、独立厂商控件与清除入口', () => {
  const field = formField({
    name: 'category', label: '车型分类', required: true,
    description: '固定枚举', error: '请修正分类',
    options: CAR_CATEGORIES.map((c) => ({ value: c.value, label: c.label })),
  });
  const label = findAll(field, (n) => n.tag === 'label')[0];
  const select = findAll(field, (n) => n.tag === 'select')[0];
  assert.equal(label.attrs.for, select.attrs.id);
  assert.equal(select.attrs['aria-required'], 'true');
  assert.equal(select.attrs['aria-invalid'], 'true');
  assert.ok(select.attrs['aria-describedby'].includes('field-category-hint'));
  assert.ok(select.attrs['aria-describedby'].includes('field-category-error'));
  assert.ok(textOf(field).includes('（必填）'));
  const unfilled = formField({ name: 'cfg', label: '配置项', disabled: true });
  assert.equal(findAll(unfilled, (n) => n.tag === 'select')[0].attrs.disabled, true);
  assert.ok(textOf(unfilled).includes('数值判定未启用'));
  const session = createSession();
  const filters = reportFilters(session, { master: { options: [], present: false, note: null } });
  assert.equal(findAll(filters, (n) => n.tag === 'select').length, 2);
  assert.deepEqual(findAll(filters, (n) => n.tag === 'select').map((s) => s.attrs.name), ['category', 'manufacturer']);
  assert.equal(findAll(filters, (n) => n.attrs['data-action'] === 'clear-filter').length, 2);
  assert.ok(textOf(filters).includes('正交'));
});

test('图表：文本摘要常驻、等价表含 caption/th scope、可键盘切换、非颜色唯一编码', () => {
  const chart = chartWithEquivalent({
    id: 'c1', title: '未来 12 个月预测区间带', summary: '预测期区间带结构',
    columns: [{ key: 'label', label: '月份' }, { key: 'value', label: '点预测' }],
    rows: [{ label: '月份标签未回填（第 1 位）', value: null, shape: '虚线区间带 + 文本标签' }],
    measure: '零售', interval: { p10: null, p50: null, p90: null }, version: '版本未配置',
    kindText: '预测期',
  });
  assert.equal(chart.tag, 'figure');
  assert.equal(chart.attrs['data-series-kind'], '预测期');
  const text = textOf(chart);
  assert.ok(text.includes('文本摘要'));
  assert.ok(text.includes('口径：零售'));
  assert.ok(text.includes('不以颜色为唯一编码'));
  assert.ok(text.includes('虚线区间带'));
  assert.equal(findAll(chart, (n) => n.attrs['aria-hidden'] === 'true').length, 1);
  assert.equal(findAll(chart, (n) => n.tag === 'caption').length, 1);
  assert.ok(findAll(chart, (n) => n.tag === 'th' && n.attrs.scope === 'col').length >= 2);
  const toggle = findAll(chart, (n) => n.attrs['data-action'] === 'toggle-table')[0];
  assert.equal(toggle.attrs['aria-expanded'], 'false');
  assert.equal(toggle.attrs['aria-controls'], 'c1-table-wrap');
  assert.equal(accessibleTable({ id: 'x', caption: 'c', columns: [], rows: [] }).tag, 'div');
});

test('页内定位折叠后锚点与可访问名称全部保留', () => {
  for (const folded of [false, true]) {
    const nav = navigation({ folded });
    const links = findAll(nav, (n) => n.tag === 'a');
    assert.equal(links.length, 6);
    assert.ok(links.every((l) => l.attrs['aria-label'] && l.attrs['data-anchor']));
    assert.ok(links.every((l) => !l.attrs['data-view'] && !l.attrs['aria-current']));
  }
  assert.match(REDUCED_MOTION_NOTE, /减少动效/);
});

test('h() 描述符 helper 支持混合子节点与空值过滤', () => {
  const tree = h('div', {}, h('p', {}, '文本'), [h('span', {}, '更多文本'), null, false]);
  assert.equal(findAll(tree, (n) => n.tag === 'span').length, 1);
  assert.equal(textOf(tree), '文本 更多文本');
});
