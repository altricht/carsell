/* FD-IF-6 / FAC-INT：bootstrap 触点分派、显示映射、来源三态、焦点与呈现解耦的静态/机制夹具。
 * 边界：Node 内置夹具，不是浏览器、辅助技术或视口走查；见 checks/walkthrough.md（待执行）。
 * 顶层载入时不设置 document，app.js 不会执行装配。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { HANDLED_ACTIONS, FIELD_TO_SESSION } = await import('../app.js');
import { createContractClient } from '../contract/client.js';
import { DEMO_FIXTURE, DEMO_BANNER } from '../fixtures/demo.js';
import { createSession } from '../state/session.js';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');

test('触点分派表与呈现触点一一对应，未登记触点显式提示', () => {
  assert.deepEqual([...HANDLED_ACTIONS], ['clear-filter', 'select-car', 'clear-selection', 'retry', 'toggle-table']);
  for (const action of HANDLED_ACTIONS) assert.ok(app.includes(`action === '${action}'`), `${action} 无分派分支`);
  assert.ok(app.includes('未登记的触点'));
  assert.ok(!app.includes('confirm-write') && !app.includes('FLOW_TO_ACTION') && !app.includes('data-flow'));
});

test('name → 业务状态键显式映射，且不存在 hash 路由或视图切换', () => {
  assert.deepEqual(FIELD_TO_SESSION, { category: 'category', manufacturer: 'manufacturer' });
  assert.ok(!app.includes('hashchange'));
  assert.ok(!app.includes('location.hash'));
  assert.ok(!app.includes('drawNav()'));
  assert.ok(app.includes('mount(nav, navigation('));
  assert.ok(app.includes('createNavController'));
});

test('演示夹具只在显式 ?demo=1 启用，来源三态可识别', async () => {
  assert.match(app, /get\('demo'\)\s*===\s*'1'/);
  const unavailable = createContractClient();
  assert.equal(unavailable.describeSource().mode, 'contract-unavailable');
  const implicit = createContractClient({ fixture: DEMO_FIXTURE });
  assert.equal(implicit.describeSource().mode, 'contract-unavailable');
  const explicit = createContractClient({ fixtureMode: true, fixture: DEMO_FIXTURE });
  assert.equal(explicit.describeSource().mode, 'demo-fixture');
  assert.ok(explicit.describeSource().source.includes('演示夹具'));
  const configured = createContractClient({ endpoints: { 'result-query': 'https://example.invalid/contract' } });
  assert.equal(configured.describeSource().mode, 'contract');
  assert.ok(DEMO_BANNER.includes('非真实销量'));
});

test('重绘前后焦点标识保存/归还；等价表格展开态只改呈现', () => {
  assert.ok(app.includes('function focusSelector'));
  assert.ok(app.includes('function restoreFocus'));
  assert.ok(app.includes('const openTables'));
  assert.ok(app.includes('createTableToggle(main, say)'));
  assert.ok(app.includes("button.setAttribute('aria-expanded', 'true')"));
});

test('视口变化只写呈现状态、不重绘、不重置业务状态', () => {
  const pos = app.indexOf('const onViewportChange');
  const body = app.slice(pos, pos + 400);
  assert.ok(body.includes('session.setViewport'));
  assert.ok(!body.includes('draw()'));
  assert.ok(!body.includes('session.set({'));
  const session = createSession();
  session.set({ category: 'mpv', selectedCar: 'structure-slot' });
  session.setViewport('portrait');
  session.foldNav(true);
  assert.equal(session.get().category, 'mpv');
  assert.equal(session.get().selectedCar, 'structure-slot');
});

test('统一状态播报、重试入口与只读装配信息存在，且不含凭据', () => {
  assert.ok(app.includes('announce(live, message)'));
  assert.ok(app.includes('applyOutcomes'));
  assert.ok(app.includes('async function retry()'));
  assert.ok(app.includes('globalThis.__carsell'));
  assert.ok(!/api[_-]?key|password|secret|Bearer\s+/i.test(app));
});
