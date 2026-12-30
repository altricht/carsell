/* FD-V-1/2：单页报告分区、语义结构、筛选独立性、三件展示、12 个月预测区。 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { h, findAll, textOf } from '../ui/dom.js';
import { buildReport } from '../views/report.js';
import { createSession } from '../state/session.js';
import {
  normalizeReport, normalizeManufacturers, normalizeForecastSeries,
  CAR_CATEGORIES, FORECAST_MONTHS,
} from '../contract/normalize.js';
import { DEMO_FIXTURE } from '../fixtures/demo.js';
import { REPORT_ANCHORS } from '../ui/layout.js';

function context({ selected = null, fixture = false } = {}) {
  const session = createSession();
  session.set({ selectedCar: selected });
  const payload = fixture ? DEMO_FIXTURE.respond('results.query', { role: 'report.overview' }) : null;
  const report = normalizeReport(payload, { source: fixture ? 'demo-fixture' : 'contract-unavailable' });
  const forecast = fixture
    ? normalizeForecastSeries(DEMO_FIXTURE.respond('results.query', { role: 'report.forecast' }).forecast)
    : null;
  return {
    session, report, forecast,
    master: normalizeManufacturers(fixture ? DEMO_FIXTURE.respond('master.query') : null),
    status: { kind: fixture ? 'success' : 'contract-unavailable', message: fixture ? '报告数据已更新' : '契约未配置：仅可走查机制与占位态' },
    error: null,
    source: { mode: fixture ? 'demo-fixture' : 'contract-unavailable', label: '来源占位', source: null, version: null },
  };
}

test('唯一主页面：六个逻辑分区、标题层级不跳级、锚点与分区一致', () => {
  const tree = buildReport(context());
  assert.equal(tree.attrs['data-report-page'], 'report');
  const sections = findAll(tree, (n) => n.attrs['data-report-section']);
  assert.deepEqual(sections.map((s) => s.attrs.id), REPORT_ANCHORS.map((a) => a.id));
  const headings = findAll(tree, (n) => n.tag === 'h2');
  assert.equal(headings.length, sections.length);
  for (const section of sections) {
    assert.equal(section.attrs['aria-labelledby'], `${section.attrs.id}-title`);
    assert.equal(findAll(section, (n) => n.attrs.id === `${section.attrs.id}-title`).length, 1);
  }
  assert.equal(findAll(tree, (n) => n.attrs['data-view']).length, 0);
  assert.equal(findAll(tree, (n) => n.tag === 'h1').length, 0, 'h1 由页面载体提供，分区从 h2 起');
});

test('筛选区：6 类固定枚举 + 全部/未选择附加状态；厂商为独立控件', () => {
  const tree = buildReport(context());
  const category = findAll(tree, (n) => n.attrs.name === 'category' && n.tag === 'select')[0];
  const manufacturer = findAll(tree, (n) => n.attrs.name === 'manufacturer' && n.tag === 'select')[0];
  assert.ok(category && manufacturer, '两个独立筛选控件');
  const options = findAll(category, (n) => n.tag === 'option');
  assert.equal(options.length, CAR_CATEGORIES.length + 1);
  assert.equal(options[0].attrs.value, '');
  assert.deepEqual(options.slice(1).map((o) => o.children[0]), CAR_CATEGORIES.map((c) => c.label));
  assert.equal(manufacturer.attrs.disabled, true, '厂商清单未回填时占位/禁用');
  assert.ok(textOf(tree).includes('不杜撰厂商名称'));
  const clears = findAll(tree, (n) => n.attrs['data-action'] === 'clear-filter');
  assert.deepEqual(clears.map((b) => b.attrs['data-dimension']), ['category', 'manufacturer']);
  assert.ok(clears.every((b) => b.attrs['aria-label']));
});

test('三件展示齐备且共享同一状态语义，空态不填充伪造数值', () => {
  const emptyTree = buildReport(context());
  assert.equal(findAll(emptyTree, (n) => n.attrs.class === 'card metric-card').length, 0);
  assert.ok(textOf(emptyTree).includes('暂无概览指标'));
  assert.ok(textOf(emptyTree).includes('当前组合无结果'));
  const stateNotes = findAll(emptyTree, (n) => n.attrs['data-status-kind']);
  assert.ok(stateNotes.length >= 6);
  assert.ok(stateNotes.every((n) => n.attrs['data-status-kind'] === 'contract-unavailable'));
  const demoTree = buildReport(context({ fixture: true }));
  assert.equal(findAll(demoTree, (n) => n.attrs.class === 'card metric-card').length, 1);
  assert.equal(findAll(demoTree, (n) => n.tag === 'table' && n.attrs.class === 'cars-table').length, 1);
  assert.equal(findAll(demoTree, (n) => n.attrs['data-chart-id'] === 'report-trend-chart').length, 1);
  assert.ok(findAll(demoTree, (n) => n.attrs['data-status-kind']).every((n) => n.attrs['data-status-kind'] === 'success'));
});

test('预测区：12 个月月度明细、点预测与 P10–P90、区间带同源同标签', () => {
  const tree = buildReport(context({ fixture: true, selected: 'structure-slot' }));
  const section = findAll(tree, (n) => n.attrs.id === 'report-forecast')[0];
  const monthRows = findAll(section, (n) => n.tag === 'tr' && n.attrs['data-month']);
  assert.equal(monthRows.length, FORECAST_MONTHS);
  const labels = monthRows.map((r) => r.attrs['data-month']);
  assert.equal(new Set(labels).size, FORECAST_MONTHS);
  const band = findAll(section, (n) => n.attrs['data-chart-id'] === 'report-forecast-band')[0];
  assert.ok(band);
  const caption = findAll(section, (n) => n.tag === 'caption').map((c) => textOf(c)).join(' ');
  assert.ok(caption.includes('未来 12 个月月度明细'));
  assert.ok(textOf(section).includes('预测 ≠ 目标'));
  assert.ok(textOf(section).includes('P10') && textOf(section).includes('P90'));
  assert.equal(findAll(section, (n) => n.attrs['data-action'] === 'toggle-table').length, 1);
});

test('未选中车型与已选车型的单选入口、取消选择与播报语义', () => {
  const unselected = buildReport(context());
  assert.ok(textOf(unselected).includes('未选中车型'));
  assert.equal(findAll(unselected, (n) => n.attrs['data-action'] === 'select-car').length, 0);
  const selectedTree = buildReport(context({ fixture: true, selected: 'structure-slot' }));
  const buttons = findAll(selectedTree, (n) => n.attrs['data-action'] === 'select-car');
  assert.equal(buttons.length, 1);
  assert.equal(buttons[0].attrs['aria-pressed'], 'true');
  assert.equal(buttons[0].attrs['data-car-id'], 'structure-slot');
  assert.ok(findAll(selectedTree, (n) => n.attrs['data-action'] === 'clear-selection').length >= 1);
});

test('说明区常驻：缩写解释、假设说明位置、来源标注与减少动效说明', () => {
  const tree = buildReport(context({ fixture: true }));
  const notes = findAll(tree, (n) => n.attrs.id === 'report-notes')[0];
  const text = textOf(notes);
  assert.ok(text.includes('P10') && text.includes('P50') && text.includes('P90'));
  assert.ok(text.includes('预测 ≠ 目标'));
  assert.ok(text.includes('假设说明位置'));
  assert.ok(text.includes('数据性质'));
  assert.ok(text.includes('减少动效'));
  assert.ok(textOf(tree).includes('演示/样例结构占位') === false);
});

test('h()/findAll()/textOf() 描述符 helper 可用于静态结构检查', () => {
  const tree = h('div', {}, h('p', {}, '文本'), [h('span', {}, '更多文本'), null]);
  assert.equal(findAll(tree, (n) => n.tag === 'p').length, 1);
  assert.equal(textOf(tree), '文本 更多文本');
});
