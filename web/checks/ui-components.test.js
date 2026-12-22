/* M-14 / VU-1、VU-4 结构性检查：四要素、状态播报、表单标签/错误关联、图表等价替代、导航、确认。 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { h, findAll, textOf } from '../ui/dom.js';
import { fourElements, FORECAST_NOT_TARGET } from '../ui/four-elements.js';
import { statusPanel, liveRegion, announce } from '../ui/status.js';
import { formField } from '../ui/forms.js';
import { chartWithEquivalent, accessibleTable } from '../ui/charts.js';
import { navigation, REDUCED_MOTION_NOTE } from '../ui/layout.js';
import { confirmation } from '../ui/confirm.js';
import { normalizeResult } from '../contract/normalize.js';
import { VIEWS } from '../views/index.js';

test('四要素条：点预测与区间同现、常驻「预测 ≠ 目标」、缺项占位', () => {
  const empty = fourElements(null);
  assert.equal(empty.attrs['aria-label'], '预测四要素');
  assert.equal(empty.attrs['data-complete'], 'false');
  assert.equal(findAll(empty, (n) => n.tag === 'dt').length, 4);
  const text = textOf(empty);
  assert.ok(text.includes(FORECAST_NOT_TARGET));
  assert.ok(text.includes('待调研确认'));
  assert.ok(text.includes('P10') && text.includes('P50') && text.includes('P90'));
  const full = fourElements(normalizeResult({
    measure_type: 'retail', point: 100,
    interval: { p10: 80, p50: 100, p90: 120 }, assumptions: '假设说明样例',
    version: { data_version: 'd', feature_version: 'f', model_version: 'm', params_snapshot: 'p' },
  }));
  assert.equal(full.attrs['data-complete'], 'true');
  assert.ok(textOf(full).includes('假设说明样例'));
  /* 负向：四要素不齐时已有数值也不得展示（FB-02、FD-P4、F-02）。 */
  const partial = fourElements(normalizeResult({
    measure_type: 'retail', point: 100, interval: { p10: 80, p50: 100, p90: 120 },
    assumptions: null, version: {},
  }));
  assert.equal(partial.attrs['data-complete'], 'false');
  assert.doesNotMatch(textOf(partial), /100（口径：零售）/);
  assert.doesNotMatch(textOf(partial), /P10：80/);
  assert.match(textOf(partial), /缺少/);
});

test('状态面板与统一播报区为静态文本 + live region 双通道', () => {
  const disabled = statusPanel({ kind: 'judgement-disabled' });
  assert.ok(textOf(disabled).includes('数值判定未启用'));
  assert.equal(disabled.attrs.role, 'note');
  const failed = statusPanel({ kind: 'task-failed', retryable: true });
  assert.equal(failed.attrs.role, 'alert');
  assert.equal(findAll(failed, (n) => n.attrs['data-action'] === 'retry').length, 1);
  assert.ok(textOf(failed).includes('不展示部分结果'));
  const region = liveRegion();
  assert.equal(region.attrs.role, 'status');
  assert.equal(region.attrs['aria-live'], 'polite');
  assert.equal(region.attrs['aria-atomic'], 'true');
  const fakeDoc = { createTextNode: (t) => ({ text: t }) };
  const fake = { ownerDocument: fakeDoc, replaceChildren: (n) => { fake.written = n; } };
  assert.equal(announce(fake, '任务状态：运行中'), '任务状态：运行中');
  assert.equal(fake.written.text, '任务状态：运行中');
});

test('表单控件：可访问名称、说明、必填标识、错误关联与禁用态可感知', () => {
  const field = formField({
    name: 'period', label: '预测周期（月）', required: true,
    description: 'FR-05 的滚动预测周期', error: '请选择周期',
    options: [{ value: 1, label: '1 个月' }],
  });
  const label = findAll(field, (n) => n.tag === 'label')[0];
  const select = findAll(field, (n) => n.tag === 'select')[0];
  assert.equal(label.attrs.for, select.attrs.id);
  assert.equal(select.attrs['aria-required'], 'true');
  assert.equal(select.attrs['aria-invalid'], 'true');
  assert.ok(select.attrs['aria-describedby'].includes('field-period-hint'));
  assert.ok(select.attrs['aria-describedby'].includes('field-period-error'));
  assert.ok(findAll(field, (n) => n.attrs.id === 'field-period-error').length === 1);
  assert.ok(findAll(field, (n) => n.attrs.role === 'alert').length === 1);
  assert.ok(textOf(field).includes('（必填）'));
  const unfilled = formField({ name: 'cfg', label: '配置项', disabled: true });
  assert.equal(findAll(unfilled, (n) => n.tag === 'select')[0].attrs.disabled, true);
  assert.ok(textOf(unfilled).includes('数值判定未启用'));
});

test('图表：文本摘要常驻、等价数据表含 caption/th scope、可键盘切换、非颜色单一编码', () => {
  const chart = chartWithEquivalent({
    id: 'c1', title: '区间带', summary: '区间带结构',
    columns: [{ key: 'label', label: '维度' }, { key: 'value', label: '数值' }],
    rows: [{ label: 'A', value: null }],
    measure: '零售', interval: { p10: null, p50: null, p90: null }, version: '版本未配置',
  });
  assert.equal(chart.tag, 'figure');
  assert.equal(chart.attrs['aria-label'], '区间带');
  const text = textOf(chart);
  assert.ok(text.includes('文本摘要'));
  assert.ok(text.includes('口径：零售'));
  assert.ok(text.includes('版本：版本未配置'));
  assert.ok(text.includes('不以颜色为唯一编码'));
  assert.equal(findAll(chart, (n) => n.attrs['aria-hidden'] === 'true').length, 1);
  assert.equal(findAll(chart, (n) => n.tag === 'caption').length, 1);
  assert.ok(findAll(chart, (n) => n.tag === 'th' && n.attrs.scope === 'col').length >= 2);
  const toggle = findAll(chart, (n) => n.attrs['data-action'] === 'toggle-table')[0];
  assert.equal(toggle.attrs['aria-expanded'], 'false');
  assert.equal(toggle.attrs['aria-controls'], 'c1-table-wrap');
  assert.equal(findAll(chart, (n) => n.attrs.id === 'c1-table-wrap').length, 1);
  assert.ok(text.includes('图例：'));
  assert.equal(accessibleTable({ id: 'x', caption: 'c', columns: [], rows: [] }).tag, 'div');
});

test('导航折叠后 8 个视图入口与可访问名称全部保留（RESP-2）', () => {
  const items = VIEWS.map((v) => ({ id: v.id, title: v.title }));
  for (const folded of [false, true]) {
    const nav = navigation(items, { active: 'v3', folded });
    const links = findAll(nav, (n) => n.tag === 'a');
    assert.equal(links.length, 8);
    assert.deepEqual(links.map((l) => l.attrs.href), ['#v1', '#v2', '#v3', '#v4', '#v5', '#v6', '#v7', '#v8']);
    assert.ok(links.every((l) => l.attrs['aria-label']));
    assert.equal(links.filter((l) => l.attrs['aria-current'] === 'page').length, 1);
  }
  assert.match(REDUCED_MOTION_NOTE, /减少动效/);
});

test('写操作确认对话框具备 dialog 语义、命名与 Esc 可关闭的控制器入口', () => {
  const dialog = confirmation({ id: 'confirm-dialog', title: '冻结版本', action: 'version.freeze' });
  assert.equal(dialog.attrs.role, 'dialog');
  assert.equal(dialog.attrs['aria-modal'], 'true');
  assert.equal(dialog.attrs.hidden, true);
  assert.equal(dialog.attrs['aria-labelledby'], 'confirm-dialog-title');
  assert.equal(dialog.attrs['aria-describedby'], 'confirm-dialog-desc');
  assert.equal(dialog.attrs['data-confirm-action'], 'version.freeze');
  assert.equal(findAll(dialog, (n) => n.tag === 'button').length, 2);
  assert.ok(textOf(dialog).includes('冻结版本'));
});

test('h()/findAll()/textOf() 描述符 helper 可用于静态结构检查', () => {
  const tree = h('div', {}, h('p', {}, '文本'), [h('span', {}, '更多文本'), null]);
  assert.equal(findAll(tree, (n) => n.tag === 'p').length, 1);
  assert.equal(textOf(tree), '文本 更多文本');
});
