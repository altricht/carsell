/**
 * DOM 级运行时场景（node:test + tests/helpers/dom-stub.mjs，零第三方依赖）。
 *
 * 说明：这些是「用最小 DOM stub 执行的模块级 / 端到端场景样本」，覆盖路由、
 * 表单提交、动作回调、导出一致性阻断、图表等价表示、表格排序与版本动作。
 * 它们不是浏览器、辅助技术、可访问性树、四类视口、对比度或 FAC-01~28 的
 * 验收执行记录；注入的样例数值均为测试夹具，不是业务数值或达标判定依据。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from './helpers/dom-stub.mjs';

const INJECTIONS = [
  '__CARSELL_RESULT_CONTEXT__', '__CARSELL_PERMISSIONS__', '__CARSELL_TASK__',
  '__CARSELL_VERSION__', '__CARSELL_EXPORT_CONTEXT__', '__CARSELL_ACTIONS__',
];

// 先安装 DOM 再导入业务模块：app.js 在检测到 #app 时会自动 bootstrap 一次。
installDom({ hash: '#/p-01' });
const { bootstrap } = await import('../src/js/app.js');
const { PAGES, BUILDERS } = await import('../src/js/pages.js');
const { chartEquivalent } = await import('../src/js/result.js');
const { dataTable } = await import('../src/js/table.js');
const { versionPanel } = await import('../src/js/interactions.js');

function fresh(t, { hash = '#/p-01', injections = {}, narrow = false } = {}) {
  for (const key of INJECTIONS) delete globalThis[key];
  for (const [key, value] of Object.entries(injections)) globalThis[key] = value;
  t.after(() => {
    for (const key of INJECTIONS) delete globalThis[key];
  });
  const dom = installDom({ hash, narrow });
  bootstrap();
  return dom;
}

const text = (node) => (node ? node.textContent : '');
const buttonByText = (scope, label) => scope.querySelectorAll('button').find((node) => text(node) === label);
const sectionByLabel = (dom, label) => dom.document.querySelectorAll('section.panel')
  .find((node) => node.getAttribute('aria-label') === label);
const liveText = (dom) => `${text(dom.polite)} ${text(dom.assertive)}`;

/** 测试夹具：模拟适配层注入的完整结果上下文（非业务数值，仅用于比对逻辑核验）。 */
const COMPLETE_CONTEXT = Object.freeze({
  measure_type: 'retail', converted: false, source_measure: 'retail',
  dictionary_version: 'dict-1', version_ids: 'v1', hierarchy_levels: 'brand',
  hierarchy_path: ['brand', 'series'], horizon: '1', unit: '辆',
  point: 100, p10: 80, p50: 100, p90: 120, assumptions: '假设说明样例',
  generated_at: '2026-01-01T00:00:00Z', version_diff: 'v0→v1',
  attribution: '季节项', hierarchy_error: '0.01',
  pending_fill: false, pending_judgement: false,
});

// ---- 路由 / 跳转主内容（FAC-01/11/12/19、AX-01/03/10、评审 R-01） ----

test('页面路由：hash 切换同步标题、唯一 h1、aria-current 与状态公告', (t) => {
  const dom = fresh(t, { hash: '#/p-01' });
  assert.equal(dom.document.querySelectorAll('.app-nav a').length, 10);
  assert.equal(text(dom.document.querySelector('#main h1')), 'P-01 数据接入与质量');
  assert.match(dom.document.title, /数据接入与质量/);
  assert.equal(dom.document.querySelectorAll('.app-nav a[aria-current]').length, 1);
  assert.equal(dom.document.querySelector('.app-nav a[aria-current]').dataset.page, 'p-01');

  dom.setHash('#/p-04');
  assert.equal(text(dom.document.querySelector('#main h1')), 'P-04 预测结果与下钻');
  assert.match(dom.document.title, /预测结果与下钻/);
  assert.equal(dom.document.querySelector('.app-nav a[aria-current]').dataset.page, 'p-04');
  assert.match(text(dom.polite), /已打开页面：预测结果与下钻/);
});

test('R-01：点击「跳转到主内容」不切页、不改标题 / h1 / aria-current，焦点落在 main', (t) => {
  const dom = fresh(t, { hash: '#/p-04' });
  const before = {
    title: dom.document.title,
    heading: text(dom.document.querySelector('#main h1')),
    current: dom.document.querySelector('.app-nav a[aria-current]').dataset.page,
    parts: dom.document.querySelector('#main .page-grid').children.length,
  };
  dom.clickLink(dom.skip);
  assert.equal(dom.document.title, before.title);
  assert.equal(text(dom.document.querySelector('#main h1')), before.heading);
  assert.equal(dom.document.querySelector('.app-nav a[aria-current]').dataset.page, before.current);
  assert.equal(dom.document.querySelector('#main .page-grid').children.length, before.parts);
  assert.equal(dom.document.activeElement, dom.document.getElementById('main'));
  assert.equal(dom.window.location.hash, '#/p-04');
  assert.doesNotMatch(text(dom.polite), /已打开页面：数据接入与质量/);
});

test('R-01 加固：非页面路由的片段 hash 不触发整页重渲染', (t) => {
  const dom = fresh(t, { hash: '#/p-04' });
  const heading = text(dom.document.querySelector('#main h1'));
  dom.setHash('#main');
  assert.equal(text(dom.document.querySelector('#main h1')), heading);
  assert.equal(dom.document.querySelector('.app-nav a[aria-current]').dataset.page, 'p-04');
  dom.setHash('#/unknown');
  assert.equal(text(dom.document.querySelector('#main h1')), heading);
});

test('10 页装配烟测：72 个共享构件实例可装配且标题 / 装配数一致', (t) => {
  let total = 0;
  for (const page of PAGES) {
    const dom = fresh(t, { hash: `#/${page.id}` });
    assert.equal(text(dom.document.querySelector('#main h1')), `${page.id.toUpperCase()} ${page.title}`);
    assert.equal(dom.document.querySelector('#main .page-grid').children.length, page.parts.length);
    assert.equal(dom.document.querySelector('.app-nav a[aria-current]').dataset.page, page.id);
    total += page.parts.length;
  }
  assert.equal(total, 72);
});

// ---- 表单 / 动作回调（AX-09、IV-05/10、FAC-03/18、评审 R-02） ----

function fillForecastForm(dom) {
  const form = dom.document.getElementById('p-03-form');
  for (const [id, value] of [['measure', 'retail'], ['level', 'brand'], ['horizon', '1']]) {
    dom.document.getElementById(`p-03-form-${id}`).value = value;
  }
  return form;
}

test('R-02：无适配层动作注入时表单不产生成功类公告，且给出未接入原因', (t) => {
  const dom = fresh(t, { hash: '#/p-03' });
  dom.submit(fillForecastForm(dom));
  assert.doesNotMatch(liveText(dom), /已提交|已完成|幂等键处理/);
  const section = sectionByLabel(dom, '预测参数');
  assert.match(text(section), /动作未接入/);
});

test('R-02：无 operate 回调时「执行操作」不可用且无成功类公告', (t) => {
  const dom = fresh(t, {
    hash: '#/p-03',
    injections: { __CARSELL_PERMISSIONS__: { capabilities: ['launch_forecast'] } },
  });
  const section = sectionByLabel(dom, '统一权限判定下的操作入口');
  const button = buttonByText(section, '执行操作');
  assert.ok(button);
  assert.equal(button.disabled, true);
  assert.match(text(section), /动作未接入/);
  assert.equal(dom.click(button), false);
  assert.doesNotMatch(liveText(dom), /已提交操作请求/);
});

test('注入 submit / operate 回调后动作真实调用且公告与实际动作一致', (t) => {
  const calls = [];
  const dom = fresh(t, {
    hash: '#/p-03',
    injections: {
      __CARSELL_PERMISSIONS__: { capabilities: ['launch_forecast'] },
      __CARSELL_ACTIONS__: {
        submit: (...args) => calls.push(['submit', ...args]),
        operate: (...args) => calls.push(['operate', ...args]),
      },
    },
  });
  dom.submit(fillForecastForm(dom));
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'submit');
  assert.equal(calls[0][1], 'p-03');
  assert.equal(calls[0][2].measure, 'retail');
  assert.match(text(dom.polite), /已提交/);

  const section = sectionByLabel(dom, '统一权限判定下的操作入口');
  const button = buttonByText(section, '执行操作');
  assert.equal(button.disabled, false);
  dom.click(button);
  assert.equal(calls.length, 2);
  assert.equal(calls[1][0], 'operate');
});

// ---- 导出一致性阻断（IV-09、FAC-10、BR-18、评审 R-03） ----

function exportPanel(dom) {
  const section = sectionByLabel(dom, '导出与订阅上下文预览');
  assert.ok(section, '缺少导出预览构件');
  return { section, deliver: buttonByText(section, '导出 / 订阅') };
}

test('R-03：导出物上下文缺失时阻断，不显示「一致」，交付不可用', (t) => {
  const calls = [];
  const dom = fresh(t, {
    hash: '#/p-04',
    injections: {
      __CARSELL_PERMISSIONS__: { capabilities: ['export_subscribe'] },
      __CARSELL_ACTIONS__: { export: () => calls.push(1) },
    },
  });
  const { section, deliver } = exportPanel(dom);
  assert.match(text(section), /阻断/);
  assert.doesNotMatch(text(section), /一致（同版本|上下文一致，可提交交付请求/);
  assert.match(text(section), /待回填/);
  assert.equal(deliver.disabled, true);
  assert.equal(dom.click(deliver), false);
  assert.equal(calls.length, 0);
});

test('R-03：页面与导出上下文全部「待回填」时不得判定一致 / 不得解锁交付', (t) => {
  const calls = [];
  const dom = fresh(t, {
    hash: '#/p-04',
    injections: {
      __CARSELL_EXPORT_CONTEXT__: {},
      __CARSELL_PERMISSIONS__: { capabilities: ['export_subscribe'] },
      __CARSELL_ACTIONS__: { export: () => calls.push(1) },
    },
  });
  const { section, deliver } = exportPanel(dom);
  assert.match(text(section), /阻断/);
  assert.doesNotMatch(text(section), /一致（同版本|上下文一致，可提交交付请求/);
  assert.match(text(section), /待回填|缺失/);
  assert.equal(deliver.disabled, true);
  assert.equal(dom.click(deliver), false);
  assert.equal(calls.length, 0);
});

test('完整且逐字段一致的上下文才判定一致并允许交付', (t) => {
  const calls = [];
  const dom = fresh(t, {
    hash: '#/p-04',
    injections: {
      __CARSELL_RESULT_CONTEXT__: { ...COMPLETE_CONTEXT },
      __CARSELL_EXPORT_CONTEXT__: { ...COMPLETE_CONTEXT },
      __CARSELL_PERMISSIONS__: { capabilities: ['export_subscribe'] },
      __CARSELL_ACTIONS__: { export: (ctx) => calls.push(ctx) },
    },
  });
  const { section, deliver } = exportPanel(dom);
  assert.match(text(section), /一致/);
  assert.equal(deliver.disabled, false);
  dom.click(deliver);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].measure_type, 'retail');
  assert.match(text(dom.polite), /已提交导出/);
});

test('元数据 / 数值字段不一致或缺失时逐字段阻断并给出字段清单', (t) => {
  const dom = fresh(t, {
    hash: '#/p-04',
    injections: {
      __CARSELL_RESULT_CONTEXT__: { ...COMPLETE_CONTEXT },
      __CARSELL_EXPORT_CONTEXT__: { ...COMPLETE_CONTEXT, measure_type: 'wholesale', p50: 999 },
      __CARSELL_PERMISSIONS__: { capabilities: ['export_subscribe'] },
      __CARSELL_ACTIONS__: { export() {} },
    },
  });
  const { section, deliver } = exportPanel(dom);
  assert.match(text(section), /阻断/);
  assert.match(text(section), /measure_type/);
  assert.match(text(section), /p50/);
  assert.equal(deliver.disabled, true);

  const missing = fresh(t, {
    hash: '#/p-04',
    injections: {
      __CARSELL_EXPORT_CONTEXT__: { ...COMPLETE_CONTEXT },
      __CARSELL_PERMISSIONS__: { capabilities: ['export_subscribe'] },
    },
  });
  const missingPanel = exportPanel(missing);
  assert.match(text(missingPanel.section), /阻断/);
  assert.match(text(missingPanel.section), /待回填|缺失/);
  assert.equal(missingPanel.deliver.disabled, true);
});

test('越权拒绝或导出动作未接入时交付不可用且点击不触发回调', (t) => {
  const denied = fresh(t, {
    hash: '#/p-04',
    injections: {
      __CARSELL_RESULT_CONTEXT__: { ...COMPLETE_CONTEXT },
      __CARSELL_EXPORT_CONTEXT__: { ...COMPLETE_CONTEXT },
      __CARSELL_PERMISSIONS__: { capabilities: ['view_results'], denyReason: '越权拒绝：无导出权限' },
      __CARSELL_ACTIONS__: { export() {} },
    },
  });
  const deniedPanel = exportPanel(denied);
  assert.match(text(deniedPanel.section), /越权拒绝/);
  assert.equal(deniedPanel.deliver.disabled, true);

  const noAction = fresh(t, {
    hash: '#/p-04',
    injections: {
      __CARSELL_RESULT_CONTEXT__: { ...COMPLETE_CONTEXT },
      __CARSELL_EXPORT_CONTEXT__: { ...COMPLETE_CONTEXT },
      __CARSELL_PERMISSIONS__: { capabilities: ['export_subscribe'] },
    },
  });
  const { section, deliver } = exportPanel(noAction);
  assert.equal(deliver.disabled, true);
  assert.match(text(section), /动作未接入/);
  assert.equal(noAction.click(deliver), false);
});

// ---- 图表等价表示 / aria 关系（IV-11、FAC-13/17/26、RS-03、评审 M-04） ----

test('M-04：aria-controls 指向实际折叠的容器，折叠后仍有可见的等价数值摘要', (t) => {
  const dom = fresh(t, { hash: '#/p-04' });
  const ctx = { series: [{ point: 100, p10: 80, p50: 100, p90: 120 }] };
  const section = chartEquivalent(ctx, { id: 'x-chart', caption: '核验用图表等价数据表' });
  dom.root.append(section);
  const toggle = section.querySelectorAll('button')
    .find((node) => node.hasAttribute('aria-controls'));
  assert.ok(toggle);
  const target = dom.document.getElementById(toggle.getAttribute('aria-controls'));
  assert.ok(target, 'aria-controls 应指向文档内存在的元素');
  assert.equal(target.querySelectorAll('table').length, 1);
  assert.equal(dom.document.querySelectorAll(`#${toggle.getAttribute('aria-controls')}`).length, 1);
  assert.equal(target.hidden, false);

  const summary = section.querySelector('.chart-equivalent-summary');
  assert.ok(summary, '折叠后应保留等价数值的文字表示');
  assert.equal(summary.hidden, false);
  assert.match(text(summary), /100/);
  assert.match(text(summary), /120/);

  dom.click(toggle);
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(target.hidden, true);
  assert.equal(summary.hidden, false);
  assert.match(text(summary), /100/);
  dom.click(toggle);
  assert.equal(target.hidden, false);
});

// ---- 长表格排序（FAC-14、评审 m-01） ----

test('m-01：数值列按数值排序，「待回填」在升序 / 降序均排末尾', (t) => {
  const dom = fresh(t, { hash: '#/p-08' });
  const table = dataTable({
    id: 'sort-check', caption: '排序核验', columns: [{ key: 'n', label: '数值' }],
    rows: [{ n: 10 }, { n: 2 }, { n: 100 }, { n: null }],
  });
  dom.root.append(table);
  const sort = table.querySelectorAll('button')[0];
  const values = () => table.querySelectorAll('tbody tr').map((row) => text(row));
  dom.click(sort);
  assert.deepEqual(values(), ['2', '10', '100', '待回填']);
  assert.equal(table.querySelector('thead th').getAttribute('aria-sort'), 'ascending');
  dom.click(sort);
  assert.deepEqual(values(), ['100', '10', '2', '待回填']);
  assert.equal(table.querySelector('thead th').getAttribute('aria-sort'), 'descending');
});

// ---- 版本动作（IV-05、RS-09、评审 m-03） ----

test('m-03：注入版本但缺 replay 回调时重放入口禁用并给出原因', (t) => {
  const dom = fresh(t, {
    hash: '#/p-09',
    injections: { __CARSELL_VERSION__: { status: 'published', operator: 'tester' } },
  });
  const panel = versionPanel();
  dom.root.append(panel);
  const replay = buttonByText(panel, '重放历史版本');
  assert.equal(replay.disabled, true);
  assert.match(text(panel), /未接入/);
  assert.equal(dom.click(replay), false);
});

test('注入 replay 回调后重放入口可用且只调用一次', (t) => {
  const calls = [];
  const dom = fresh(t, {
    hash: '#/p-09',
    injections: {
      __CARSELL_VERSION__: { status: 'published', operator: 'tester' },
      __CARSELL_ACTIONS__: { replay: (version) => calls.push(version) },
    },
  });
  const panel = versionPanel();
  dom.root.append(panel);
  const replay = buttonByText(panel, '重放历史版本');
  assert.equal(replay.disabled, false);
  dom.click(replay);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].status, 'published');
});
