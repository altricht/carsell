/* M-14 / VU-1~VU-6 的 bootstrap 行为夹具：
 * 用带焦点语义的最小假 DOM 装载真实的 app.js，模拟 change / click / hashchange / resize，
 * 断言字段映射、F-A/F-B 流程、焦点、显式确认、重试、触点完整性、错误关联与结果区停用。
 *
 * 边界：这是 Node 内行为夹具，**不是**浏览器、辅助技术或视口走查；VU-3~VU-6 的
 * 浏览器/设备矩阵部分仍见 checks/walkthrough.md（待执行）。不使用未回填数值。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

/* 顶层载入时不设置 document，app.js 不会执行装配；仅取分派表供完整性夹具使用。 */
const { FLOW_TO_ACTION, HANDLED_ACTIONS } = await import('../app.js');
import { SEMANTIC_ACTIONS } from '../contract/client.js';
import { VIEWS } from '../views/index.js';
import { findAll } from '../ui/dom.js';
import { createSession } from '../state/session.js';
import { createContractClient } from '../contract/client.js';
import { createFlows } from '../state/flows.js';
import { DEMO_FIXTURE } from '../fixtures/demo.js';

/* ---------- 最小假 DOM（含焦点与游离节点语义） ---------- */
function matchesOne(el, selector) {
  const sel = selector.trim();
  if (!sel) return false;
  if (sel.startsWith('#')) return el.attrs.id === sel.slice(1);
  let rest = sel;
  let tag = null;
  const tagMatch = rest.match(/^[a-zA-Z][\w-]*/);
  if (tagMatch) { tag = tagMatch[0]; rest = rest.slice(tag.length); }
  if (tag && el.tag !== tag) return false;
  const tokens = rest.match(/\[[^\]]+\]|:not\([^)]*\)/g) || [];
  if (!tag && tokens.length === 0) return false;
  for (const token of tokens) {
    if (token.startsWith(':not(')) continue;
    const body = token.slice(1, -1);
    const op = body.includes('^=') ? '^=' : (body.includes('=') ? '=' : '');
    let key, val;
    if (op) {
      const i = body.indexOf(op);
      key = body.slice(0, i);
      val = body.slice(i + op.length).replace(/^["']|["']$/g, '');
    } else key = body;
    if (!(key in el.attrs)) return false;
    if (op === '=' && String(el.attrs[key]) !== val) return false;
    if (op === '^=' && !String(el.attrs[key]).startsWith(val)) return false;
  }
  return true;
}
function matches(el, selector) {
  return selector.split(',').some((part) => matchesOne(el, part));
}
function descendants(node, acc = []) {
  for (const c of node.children || []) if (c && c.tag) { acc.push(c); descendants(c, acc); }
  return acc;
}
function makeElement(tag, doc) {
  const el = {
    tag, attrs: {}, children: [], listeners: {}, value: undefined,
    hidden: false, disabled: false, selected: false, parentNode: null, ownerDocument: doc,
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === 'hidden') this.hidden = true;
      if (k === 'disabled') this.disabled = true;
      if (k === 'selected') this.selected = true;
      if (k === 'value') this.value = String(v);
      if (k === 'name' || k === 'id' || k === 'class') this[k] = String(v);
    },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; },
    replaceChildren(...nodes) {
      const removed = descendants(this);
      if (doc.activeElement && (removed.includes(doc.activeElement) || doc.activeElement === this)) doc.activeElement = doc.body;
      for (const n of removed) n.parentNode = null;
      this.children = [...nodes];
      for (const n of nodes) if (n) n.parentNode = this;
    },
    focus() {
      if (this.hidden || this.disabled) return;
      if (this !== doc.body && !descendants(doc.body).includes(this)) return; // 游离节点 focus 为 no-op
      let n = this;
      while (n) { if (n.hidden) return; n = n.parentNode; }
      doc.activeElement = this;
    },
    querySelector(sel) { return descendants(this).find((e) => matches(e, sel)) || null; },
    querySelectorAll(sel) { return descendants(this).filter((e) => matches(e, sel)); },
    closest(sel) { let n = this; while (n) { if (n.attrs && matches(n, sel)) return n; n = n.parentNode; } return null; },
  };
  Object.defineProperty(el, 'textContent', {
    get() { return this.children.map((c) => (c.tag ? c.textContent : (c.text ?? ''))).join(''); },
    set(v) { this.children = [{ text: String(v), ownerDocument: doc }]; },
  });
  return el;
}
function makeDoc() {
  const doc = {
    activeElement: null, title: '',
    createElement(tag) { return makeElement(tag, doc); },
    createTextNode(text) { return { text, ownerDocument: doc }; },
    getElementById(id) { return descendants(doc.body).find((e) => e.attrs.id === id) || null; },
    querySelector(sel) { return descendants(doc.body).find((e) => matches(e, sel)) || null; },
  };
  doc.body = makeElement('body', doc);
  doc.activeElement = doc.body;
  for (const [id, tag] of [['app-nav', 'nav'], ['nav-toggle', 'button'], ['app-main', 'main'],
    ['status-live', 'div'], ['source-banner', 'div'], ['confirm-root', 'div']]) {
    const el = makeElement(tag, doc);
    el.setAttribute('id', id);
    doc.body.appendChild(el);
  }
  return doc;
}

let bootCount = 0;
let winListeners = {};
let lastRequests = [];

async function fire(el, type, event = {}) {
  for (const fn of el.listeners[type] || []) await fn({ target: el, preventDefault() {}, ...event });
}
async function boot({ demo = false } = {}) {
  bootCount += 1;
  const doc = makeDoc();
  winListeners = {};
  lastRequests = [];
  globalThis.document = doc;
  globalThis.location = { search: demo ? '?demo=1' : '', hash: '' };
  globalThis.matchMedia = () => ({ matches: false });
  globalThis.addEventListener = (type, fn) => { (winListeners[type] ||= []).push(fn); };
  globalThis.fetch = async (_url, init) => {
    lastRequests.push({ action: JSON.parse(init?.body || '{}'), url: _url });
    return { ok: false, status: 503, json: async () => ({ error: { category: 'task-failed', detail: '模拟失败' } }) };
  };
  await import(`../app.js?boot=${bootCount}`);
  const main = doc.getElementById('app-main');
  const nav = doc.getElementById('app-nav');
  const live = doc.getElementById('status-live');
  const api = {
    doc, main, nav, live, car: globalThis.__carsell, requests: lastRequests,
    desc: (root = main) => descendants(root),
    find: (key, value, root = main) => descendants(root).find((e) => e.attrs[key] === value) || null,
    click: (el) => fire(main, 'click', { target: el }),
    fire: (el, type, event) => fire(el, type, event),
    change: (el, value) => { el.focus(); el.value = value; return fire(main, 'change', { target: el }); },
    input: (el, value) => { el.focus(); el.value = value; return fire(main, 'input', { target: el }); },
    go: (hash) => { globalThis.location.hash = hash; for (const fn of winListeners.hashchange || []) fn({}); },
    resize: () => { for (const fn of winListeners.resize || []) fn({}); },
    say: () => live.textContent,
    panel: () => api.find('class', 'status-panel')?.textContent ?? '',
    dialog: () => doc.getElementById('confirm-dialog'),
  };
  return api;
}

function viewContext() {
  const session = createSession();
  const client = createContractClient({ fixtureMode: true, fixture: DEMO_FIXTURE });
  const flows = createFlows({ client, session });
  return {
    session, client, flows, result: null, configs: DEMO_FIXTURE.configs(), error: null,
    viewParams: {}, status: { kind: 'contract-unavailable' }, source: client.describeSource(),
  };
}

/* ---------- 行为夹具 ---------- */

test('BS-01 参数控件字段映射到会话，F-A 可发起且导出同参（FR-01、AC-FV-02、AC-FI-01、FHB-6）', async () => {
  const a = await boot({ demo: true });
  assert.equal(a.find('name', 'measure_type') !== null, true, 'V1 应有口径控件');
  await a.change(a.find('name', 'measure_type'), 'retail');
  await a.change(a.find('name', 'level'), '车系');
  await a.change(a.find('name', 'region_level'), '省');
  await a.change(a.find('name', 'period'), '3');
  const params = a.car.session.queryParams();
  assert.deepEqual(params, {
    measure_type: 'retail', level: '车系', region_level: '省', period: 3, version: null, scenario: null,
  });
  assert.equal(a.car.flows.validateForecastParams(params).ok, true);
  a.go('#v2');
  await a.click(a.find('data-flow', 'startForecast'));
  assert.ok(a.car.state.session.task?.id, '发起预测后任务 ID 应可见');
  assert.doesNotMatch(a.panel(), /缺少必填项/);
  assert.match(a.panel(), /预测任务已发起/);
  a.go('#v7');
  assert.match(a.main.textContent, /口径=零售/);
  await a.click(a.find('data-flow', 'requestExport'));
  assert.doesNotMatch(a.panel(), /未登记的触点/);
});

test('BS-02 校验错误关联到缺失字段的控件（FR-04、AC-A11Y-03、AC-FV-02）', async () => {
  const a = await boot();
  a.go('#v2');
  await a.click(a.find('data-flow', 'startForecast'));
  assert.match(a.panel(), /缺少必填项/);
  const errs = a.car.state.error || {};
  assert.ok(errs.measure_type, '口径字段应有结构化错误');
  assert.ok(errs.period, '周期字段应有结构化错误');
  for (const name of ['measure_type', 'period']) {
    const ctl = a.find('name', name);
    assert.equal(ctl?.attrs['aria-invalid'], 'true', `${name} 应标记 aria-invalid`);
    assert.ok((ctl?.attrs['aria-describedby'] || '').includes(`field-${name}-error`));
    assert.equal(a.find('id', `field-${name}-error`)?.attrs.role, 'alert');
  }
  assert.match(a.find('id', 'field-measure_type-error')?.textContent || '', /口径/);
  assert.match(a.find('id', 'field-period-error')?.textContent || '', /周期/);
  assert.ok(!a.find('name', 'level')?.attrs['aria-invalid'], '已有层级不应误报');
});

test('BS-03 连续操作焦点不丢失，确认后焦点归还（FR-02、AC-A11Y-02/11、RESP-6）', async () => {
  const a = await boot({ demo: true });
  a.go('#v2');
  const start = a.find('data-flow', 'startForecast');
  start.focus();
  await a.click(start);
  assert.equal(a.doc.activeElement?.attrs['data-flow'], 'startForecast', '点击后焦点应保留在等价控件');
  assert.ok(a.desc().includes(a.doc.activeElement), '焦点目标必须在文档中');
  const refresh = a.find('data-flow', 'refreshTask');
  refresh.focus();
  await a.click(refresh);
  assert.equal(a.doc.activeElement?.attrs['data-flow'], 'refreshTask');
  const navLink = a.find('data-view', 'v3', a.nav);
  navLink.focus();
  a.go('#v3');
  assert.equal(a.doc.activeElement?.attrs['data-view'], 'v3', '路由重绘后导航焦点应保留');
  a.go('#v4');
  const trigger = a.find('data-action', 'confirm-write');
  trigger.focus();
  await a.click(trigger);
  assert.equal(a.dialog().hidden, false);
  assert.equal(a.doc.activeElement?.attrs['data-confirm'], 'yes');
  await a.fire(a.dialog().querySelector('[data-confirm="yes"]'), 'click');
  assert.equal(a.dialog().hidden, true);
  assert.equal(a.doc.activeElement?.attrs['data-action'], 'confirm-write', '确认后焦点应归还在文档中的等价控件');
  assert.ok(a.desc().includes(a.doc.activeElement), '归还目标不得为游离节点');
  // Esc 关闭路径
  await a.click(a.find('data-action', 'confirm-write'));
  await a.fire(a.dialog(), 'keydown', { key: 'Escape' });
  assert.equal(a.dialog().hidden, true);
  assert.equal(a.doc.activeElement?.attrs['data-action'], 'confirm-write');
});

test('BS-04 重试执行真实动作而非只播报（FR-03、AC-FV-02、A11Y-6）', async () => {
  const a = await boot();
  a.car.client.configure('forecast-start', 'https://example.invalid/forecast-start');
  a.go('#v2');
  await a.change(a.find('name', 'measure_type'), 'retail');
  await a.change(a.find('name', 'period'), '3');
  await a.click(a.find('data-flow', 'startForecast'));
  assert.match(a.panel(), /预测任务失败|不展示部分结果/);
  assert.equal(a.car.state.session.task, null);
  const retry = a.find('data-action', 'retry');
  assert.ok(retry, '失败后应有重试按钮');
  const failing = a.requests.length;
  globalThis.fetch = async (_url, init) => {
    a.requests.push({ action: JSON.parse(init?.body || '{}'), url: _url });
    return { ok: true, json: async () => ({ data: { task_id: 't-retry', state: '待执行' } }) };
  };
  retry.focus();
  await a.click(retry);
  assert.ok(a.requests.length > failing, '重试应产生真实契约请求');
  assert.equal(a.car.state.session.task?.id, 't-retry');
  assert.match(a.panel(), /预测任务已发起/);
  assert.equal(a.find('data-action', 'retry'), null, '成功后不应再显示重试按钮');
  assert.notEqual(a.doc.activeElement?.attrs['data-action'], 'retry', '重绘后不应残留失效的重试按钮焦点');
});

test('BS-05 命名保存情景经显式确认与真实语义动作提交名称与参数（FR-03/05、AC-FV-04、AC-FI-02、A11Y-11）', async () => {
  const a = await boot();
  a.car.client.configure('result-query', 'https://example.invalid/result-query');
  a.go('#v4');
  const nameInput = a.find('name', 'scenario_name');
  await a.input(nameInput, '情景 A');
  const save = a.find('data-flow', 'saveScenario');
  assert.ok(save);
  await a.click(save);
  assert.equal(a.dialog().hidden, false, '命名保存应打开显式确认对话框');
  assert.equal(a.dialog().attrs['data-confirm-action'], 'scenario.save');
  globalThis.fetch = async (_url, init) => {
    a.requests.push({ action: JSON.parse(init?.body || '{}'), url: _url });
    return { ok: true, json: async () => ({ data: { acknowledged: true } }) };
  };
  await a.fire(a.dialog().querySelector('[data-confirm="yes"]'), 'click');
  assert.equal(a.requests.length, 1, '确认后应发起一次语义动作');
  assert.equal(a.requests[0].action.action, 'scenario.save');
  assert.equal(a.requests[0].action.params.name, '情景 A');
  assert.ok('scenario_price' in a.requests[0].action.params, '五类情景参数应随动作提交');
  assert.match(a.panel(), /操作已提交|留痕/);
  assert.doesNotMatch(a.panel(), /未登记的触点/);
  assert.equal(a.dialog().hidden, true);
  assert.ok(a.desc().includes(a.doc.activeElement), '确认后焦点应在文档中');
});

test('BS-06 触点完整性：每个 data-flow / data-action / contractActions 都有分派（FR-05、FR-08）', () => {
  const flows = new Set();
  const actions = new Set();
  const writes = new Set();
  const declared = new Set();
  for (const view of VIEWS) {
    for (const action of view.contractActions) declared.add(action);
    const node = view.build(viewContext());
    findAll(node, (n) => {
      if (n.attrs['data-flow']) flows.add(n.attrs['data-flow']);
      if (n.attrs['data-action']) actions.add(n.attrs['data-action']);
      if (n.attrs['data-contract-action']) writes.add(n.attrs['data-contract-action']);
      return false;
    });
  }
  for (const flow of flows) assert.ok(FLOW_TO_ACTION[flow], `data-flow=${flow} 无分派`);
  for (const action of actions) assert.ok(HANDLED_ACTIONS.includes(action), `data-action=${action} 无处理分支`);
  for (const action of writes) assert.ok(SEMANTIC_ACTIONS[action], `data-contract-action=${action} 未登记语义动作`);
  const reachable = new Set([...Object.values(FLOW_TO_ACTION), ...writes]);
  for (const action of declared) assert.ok(reachable.has(action), `${action} 已声明但无触点`);
  assert.ok(flows.size >= 10, '视图应提供覆盖各类别语义动作的触点');
});

test('BS-07 失败/冲突后不保留旧结果，默认页无静态 role=alert 重复播报（FR-06/07、FHB-3/5、A11Y-6）', async () => {
  const a = await boot();
  for (const id of ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8']) {
    a.go(`#${id}`);
    assert.equal(a.desc().filter((e) => e.attrs.role === 'alert').length, 0, `${id} 默认态不应有断言式播报`);
  }
  a.go('#v8');
  assert.match(a.main.textContent, /权限不足/);
  a.car.client.configure('result-query', 'https://example.invalid/result-query');
  const good = {
    measure_type: 'retail', point: 100, interval: { p10: 80, p50: 100, p90: 120 },
    assumptions: '假设说明样例',
    version: { data_version: 'd', feature_version: 'f', model_version: 'm', params_snapshot: 'p' },
  };
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ data: { items: [{ measure_type: 'retail', ...good }], result: good } }) });
  a.go('#v2');
  await a.click(a.find('data-flow', 'loadResults'));
  assert.equal(a.car.state.result?.complete, true);
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ data: { items: [{ measure_type: 'retail' }, { measure_type: 'export' }] } }) });
  await a.click(a.find('data-flow', 'loadResults'));
  assert.match(a.panel(), /跨口径混加被拒绝/);
  assert.equal(a.car.state.result, null, '冲突后不得保留旧结果数值');
  assert.equal(a.find('aria-label', '预测四要素')?.attrs['data-complete'], 'false');
  assert.ok(a.live.textContent.length > 0, '统一播报区应有动态状态文本');
});

test('BS-09 等价数据表展开态与视图局部参数在重绘后保留（FR-02、RESP-3/4/5/7、A11Y-5）', async () => {
  const a = await boot({ demo: true });
  a.go('#v1');
  const toggle = a.find('data-action', 'toggle-table');
  toggle.focus();
  await a.fire(toggle, 'click');
  assert.equal(toggle.attrs['aria-expanded'], 'true');
  assert.match(a.say(), /已显示等价数据表/);
  await a.change(a.find('name', 'measure_type'), 'retail');
  const reopened = a.find('data-chart-id', toggle.attrs['data-chart-id']);
  assert.equal(reopened?.attrs['aria-expanded'], 'true', '重绘不应收起已展开的等价数据表');
  assert.equal(a.car.session.queryParams().measure_type, 'retail');
  assert.equal(a.doc.activeElement?.attrs.name, 'measure_type', '参数控件重绘后焦点保留');
  a.go('#v4');
  await a.input(a.find('name', 'scenario_name'), '情景 B');
  a.go('#v4');
  assert.equal(a.find('name', 'scenario_name')?.value, '情景 B', '视图局部参数不因重绘丢失');
});

test('BS-10 演示夹具写操作不伪装成真实提交（FR-10、DR-7、FO-9/DO-6、A11Y-11）', async () => {
  const a = await boot({ demo: true });
  a.go('#v4');
  const confirmed = await a.car.flows.performWrite('scenario.save', { name: '情景 A' }, { confirmed: true });
  assert.equal(confirmed.simulated, true);
  assert.match(confirmed.notice, /未真实提交/);
  assert.doesNotMatch(confirmed.notice, /^操作已提交/);
});

test('BS-08 视口变化不重置业务状态；任务状态未知不查询结果（RESP-7、FR-09、AC-RESP-07、FHB-5）', async () => {
  const a = await boot({ demo: true });
  await a.change(a.find('name', 'measure_type'), 'retail');
  await a.change(a.find('name', 'period'), '3');
  const before = a.car.session.queryParams();
  a.resize();
  assert.deepEqual(a.car.session.queryParams(), before);
  assert.equal(a.car.state.session.viewport, 'landscape');
  a.car.session.set({ task: { id: 't-unknown', state: '未知' } });
  const blocked = await a.car.flows.loadResults();
  assert.equal(blocked.ok, false);
  assert.equal(blocked.result, undefined);
  assert.match(blocked.notice, /未知/);
});
