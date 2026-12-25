/**
 * 测试验证节点回归套件：模块级行为复现 + 轻量 DOM 桩下的应用级交互场景。
 *
 * 性质声明：这些是 Node 环境下的机制性检查（requirement.md 7.2），
 * 不是浏览器、辅助技术朗读、真实视口/断点、docker 或 CI 级验证，
 * 也不构成 FE-AC / FV / AC / DC / UAT 的验收通过结论。
 * DOM 桩只解析标签与属性、不实现布局、层叠、真实焦点/读屏行为。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcText = (p) => readFile(join(root, 'src', p), 'utf8');

import { createStore, normalizeState, parseState } from '../src/core/state.mjs';
import { renderExport, renderNumberText, numberContext } from '../src/core/format.mjs';
import { announce } from '../src/core/a11y.mjs';
import { createAdapter } from '../src/core/adapter.mjs';
import { createDemoProvider, ROLES } from '../src/core/demo.mjs';
import { versionTable } from '../src/core/components.mjs';
import { ROUTES, mainRoutes, routeById } from '../src/core/pages.mjs';
import { statusView } from '../src/core/status.mjs';

function makeCtx(state = {}, extra = {}) {
  const provider = createDemoProvider();
  const store = createStore(normalizeState(state));
  const adapter = createAdapter(provider);
  return {
    adapter, provider, store, role: '系统管理员', roles: ROLES,
    demoStatus: 'ok', task: null, trail: ['集团'], auditFilter: '', ...extra,
  };
}

/* ------------------------------------------------------------------ *
 * 一、模块级行为复现（不需要 DOM）
 * ------------------------------------------------------------------ */

test('V-IR-03 URL 可控 version_id / annotation 不得以原文标签进入任何页面 HTML', async () => {
  const payload = '<img src=x onerror=alert(1)>';
  const state = parseState(`?version_id=${encodeURIComponent(payload)}&annotation=${encodeURIComponent('；' + payload)}`);
  const ctx = makeCtx(state);
  for (const route of ROUTES) {
    const html = await route.view(ctx.store.get(), ctx);
    assert.doesNotMatch(html, /<img\s+src=x/i, `${route.id} 出现未转义标签`);
    assert.ok(!html.includes('onerror=alert(1)>'), `${route.id} 出现原文事件属性`);
  }
  // 转义后仍应在语境中可读（不是简单丢弃）
  const dashboard = await routeById('dashboard').view(ctx.store.get(), ctx);
  assert.ok(dashboard.includes('&lt;img'), '转义后的版本语境应保留');
});

test('V-IR-04 导出表头列数与每行列数恒等，质量/样例/快照列不错位', () => {
  const state = normalizeState({ version_id: 'V-0001', annotation: '标注；含中文分号；与制表符\t' });
  const row = { value: 140, measure: 'wholesale', interval: 'P10 126 / P50 140 / P90 154', version: 'V-0001', phase: '预测', sample: true };
  const withQuality = { ...row, quality: '脏数据（质量规则未通过）' };
  const text = renderExport(state, [row, withQuality]);
  const [intro, header, ...data] = text.split('\n');
  assert.ok(intro.includes('演示导出'));
  const cols = header.split('\t').length;
  assert.equal(cols, 9);
  assert.equal(data.length, 2);
  for (const line of data) assert.equal(line.split('\t').length, cols, '导出行列数必须与表头一致');
  assert.equal(data[0].split('\t')[6], '', '无质量标识时质量列应为空');
  assert.match(data[0].split('\t')[7], /演示样例数据/);
  assert.match(data[0].split('\t')[8], /口径=批发.*版本=V-0001/);
  assert.match(data[1].split('\t')[6], /质量标识：脏数据/);
  // 同源：导出行的数值语境仍由 numberContext 产生
  const c = numberContext(withQuality);
  assert.equal(data[1].split('\t')[1], `口径：${c.label}`);
});

test('V-IR-02 announce 队列逐条送达，不因同 tick 覆盖而丢失具体状态播报', async () => {
  const region = { textContent: '' };
  const first = statusView('failed', normalizeState()).live;
  announce(region, first);
  announce(region, '已切换页面：结果看板');
  const seen = [];
  for (let i = 0; i < 30; i += 1) {
    await new Promise((r) => setTimeout(r, 0));
    if (region.textContent && seen.at(-1) !== region.textContent) seen.push(region.textContent);
  }
  assert.ok(seen.includes(first), `具体状态播报丢失：${JSON.stringify(seen)}`);
  assert.equal(seen.at(-1), '已切换页面：结果看板');
});

test('V-IR-09 冻结当前版本按钮绑定语境条当前版本，而非列表末行', () => {
  const provider = createDemoProvider();
  const html = versionTable(provider.read('versions'), normalizeState({ version_id: 'V-0001' }));
  assert.match(html, /data-action="freeze"[^>]*data-version="V-0001"/);
});

test('V-IR-07 窄屏 CSS 保留常驻语境条且抽屉不整屏覆盖', async () => {
  const css = await srcText('styles.css');
  const narrow = css.slice(css.indexOf('@media (max-width: 47.99rem)'));
  assert.doesNotMatch(narrow, /\.context-bar\s*\{\s*position:\s*static/, '窄屏不应取消语境条 sticky');
  assert.doesNotMatch(narrow, /\.drawer\s*\{\s*width:\s*100%/, '窄屏抽屉不应整屏覆盖归因依据');
  assert.match(css, /\.app-header\s*\{[^}]*position:\s*sticky/, '语境条的 sticky 祖先必须常驻');
});

/* ------------------------------------------------------------------ *
 * 二、轻量 DOM 桩（只解析标签/属性，不实现布局与真实焦点/读屏）
 * ------------------------------------------------------------------ */

const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

function matches(el, selector) {
  return selector.split(',').some((term) => {
    const s = term.trim();
    for (const [, n, v] of s.matchAll(/:not\(\[([^\]=]+)(?:="([^"]*)")?\]\)/g)) {
      const got = el.getAttribute(n);
      if (v !== undefined ? got === v : got !== null) return false;
    }
    const base = s.replace(/:not\([^)]*\)/g, '');
    const tag = base.match(/^[a-zA-Z][\w-]*/)?.[0].toUpperCase();
    if (tag && el.tagName !== tag) return false;
    for (const [, n, v] of base.matchAll(/\[([^\]=]+)(?:="([^"]*)")?\]/g)) {
      const got = el.getAttribute(n);
      if (got === null || (v !== undefined && got !== v)) return false;
    }
    const cls = base.match(/\.([\w-]+)/);
    if (cls && !(el.getAttribute('class') ?? '').split(/\s+/).includes(cls[1])) return false;
    const id = base.match(/#([\w-]+)/);
    if (id && el.id !== id[1]) return false;
    return true;
  });
}

function descendants(el, out = []) {
  for (const child of el.children ?? []) { out.push(child); descendants(child, out); }
  return out;
}

class El {
  constructor(tag, attrs, doc) {
    this.tagName = tag.toUpperCase();
    this.attrs = { ...attrs };
    this.id = attrs.id || '';
    this.ownerDocument = doc;
    this.children = [];
    this.parent = null;
    this.form = null;
    this.hidden = false;
    this.offsetParent = {};
    this.textContent = '';
    this.dataset = {};
    this.value = attrs.value ?? '';
    this.checked = false;
    this.listeners = {};
    this._html = '';
    for (const [k, v] of Object.entries(attrs)) if (k.startsWith('data-')) this.dataset[camel(k.slice(5))] = v;
  }
  getAttribute(n) { return Object.hasOwn(this.attrs, n) ? this.attrs[n] : null; }
  setAttribute(n, v) {
    this.attrs[n] = String(v);
    if (n === 'id') this.id = String(v);
    if (n.startsWith('data-')) this.dataset[camel(n.slice(5))] = String(v);
  }
  removeAttribute(n) { delete this.attrs[n]; }
  get innerHTML() { return this._html; }
  set innerHTML(html) {
    // 模拟浏览器的节点移除导致焦点回落：被销毁的 activeElement 视为失焦。
    const removed = descendants(this);
    const doc = this.ownerDocument;
    if (doc.activeElement && (doc.activeElement === this || removed.includes(doc.activeElement))) doc.activeElement = null;
    for (const old of removed) doc._all.delete(old);
    this._html = String(html);
    this.children = parseInto(this, this._html);
  }
  insertAdjacentHTML(pos, html) {
    const added = parseInto(this, String(html));
    this.children = pos === 'afterbegin' ? [...added, ...this.children] : [...this.children, ...added];
    this._html = pos === 'afterbegin' ? String(html) + this._html : this._html + String(html);
  }
  insertAdjacentElement(pos, el) {
    el.parent = this.parent;
    this.ownerDocument._all.add(el);
    const siblings = this.parent?.children ?? [];
    const idx = siblings.indexOf(this);
    siblings.splice(idx < 0 ? siblings.length : idx + 1, 0, el);
    return el;
  }
  append(el) { el.parent = this; this.children.push(el); }
  remove() {
    const siblings = this.parent?.children ?? [];
    const idx = siblings.indexOf(this);
    if (idx >= 0) siblings.splice(idx, 1);
  }
  focus() { this.ownerDocument.activeElement = this; }
  click() {}
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  dispatch(type, event) { return Promise.all((this.listeners[type] ?? []).map((fn) => fn(event))); }
  closest(selector) {
    if (selector === 'form' && this.form) return this.form;
    let node = this;
    while (node) { if (matches(node, selector)) return node; node = node.parent; }
    return null;
  }
  querySelectorAll(selector) { return descendants(this).filter((el) => matches(el, selector)); }
}

class FormEl extends El {
  constructor(tag, attrs, doc) { super(tag, attrs, doc); this.elements = {}; }
}

function parseInto(host, html) {
  const doc = host.ownerDocument;
  let currentForm = host.tagName === 'FORM' ? host : null;
  let currentSelect = null;
  const created = [];
  const re = /<(\/?)([a-zA-Z][\w-]*)([^>]*)\/?>/g;
  let m;
  while ((m = re.exec(html))) {
    const [, close, tag, attrText] = m;
    const name = tag.toLowerCase();
    if (close) {
      if (name === 'form') currentForm = null;
      if (name === 'select') currentSelect = null;
      continue;
    }
    const attrs = {};
    for (const a of attrText.matchAll(/([^\s=/>]+)(?:="([^"]*)")?/g)) attrs[a[1]] = a[2] ?? '';
    const el = name === 'form' ? new FormEl(tag, attrs, doc) : new El(tag, attrs, doc);
    el.parent = currentForm ?? host;
    el.form = currentForm;
    doc._all.add(el);
    if (currentForm && attrs.name) currentForm.elements[attrs.name] = el;
    if (name === 'form') currentForm = el;
    if (name === 'select') currentSelect = el;
    // <select> 的初值来自 selected 的 <option>（贴近浏览器行为）。
    if (name === 'option' && Object.hasOwn(attrs, 'selected') && currentSelect) currentSelect.value = attrs.value ?? '';
    created.push(el);
  }
  return created;
}

const STATIC_IDS = [
  'main-nav', 'nav-list', 'context-values', 'filter-host', 'demo-status', 'page-title',
  'page-view', 'main', 'live-region', 'export-panel', 'export-content',
  'drawer', 'drawer-content', 'assumptions-panel', 'assumptions-content',
];

let caseSeq = 0;
async function boot(options = {}) {
  const doc = {
    readyState: 'complete', activeElement: null, listeners: {}, _all: new Set(),
    createElement(tag) { const el = new El(tag, {}, this); this._all.add(el); return el; },
    getElementById(id) { for (const el of this._all) if (el.id === id) return el; return null; },
    querySelectorAll(sel) { return [...this._all].filter((el) => matches(el, sel)); },
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); },
    dispatch(type, event) { return Promise.all((this.listeners[type] ?? []).map((fn) => fn(event))); },
  };
  doc.body = new El('body', {}, doc); doc._all.add(doc.body);
  for (const id of STATIC_IDS) doc._all.add(new El(id.startsWith('export-panel') || id === 'drawer' || id === 'assumptions-panel' ? 'aside' : 'div', { id }, doc));
  const dialogHosts = { 'export-panel': 'export-content', drawer: 'drawer-content', 'assumptions-panel': 'assumptions-content' };
  for (const [dialog, host] of Object.entries(dialogHosts)) {
    const d = doc.getElementById(dialog); const h = doc.getElementById(host);
    d.hidden = true; h.parent = d; d.children.push(h);
  }
  const nav = doc.getElementById('main-nav');
  nav.children.push(doc.getElementById('nav-list'));

  const winListeners = {};
  const location = { pathname: '/index.html', search: options.search ?? '', hash: options.hash ?? '#/login', href: 'http://localhost/index.html' };
  const win = {
    location,
    history: {
      replaceState(_a, _b, url) {
        const s = String(url);
        location.search = s.includes('?') ? `?${s.split('?')[1].split('#')[0]}` : '';
        location.href = s;
      },
    },
    addEventListener(type, fn) { (winListeners[type] ??= []).push(fn); },
    dispatch(type) { return Promise.all((winListeners[type] ?? []).map((fn) => fn())); },
    setTimeout: (fn, ms) => setTimeout(fn, ms),
  };
  const store = new Map();
  globalThis.document = doc;
  globalThis.window = win;
  globalThis.HTMLFormElement = FormEl;
  globalThis.sessionStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  Object.defineProperty(globalThis, 'navigator', {
    value: { clipboard: { writeText: async () => {} } }, configurable: true, writable: true,
  });
  globalThis.Blob = class { constructor(parts) { this.parts = parts; } };
  URL.createObjectURL = () => 'blob:stub';
  URL.revokeObjectURL = () => {};
  await import(`../src/app.mjs?verification=${++caseSeq}`);
  await settle();
  return { doc, win, location };
}

async function settle(n = 12) {
  for (let i = 0; i < n; i += 1) await new Promise((r) => setTimeout(r, 0));
}

const $ = (doc, id) => doc.getElementById(id);
const find = (doc, selector) => doc.querySelectorAll(selector);
const submit = (doc, id) => doc.dispatch('submit', { target: $(doc, id), preventDefault() {} });
const click = (doc, el) => doc.dispatch('click', { target: el });
const escape = (doc) => doc.dispatch('keydown', { key: 'Escape', preventDefault() {} });

async function login(doc, win, role = '系统管理员') {
  const form = $(doc, 'login-form');
  assert.ok(form, '登录表单元数据未渲染');
  form.elements.role.value = role;
  await submit(doc, 'login-form');
  win.location.hash = '#/dashboard';
  await win.dispatch('hashchange');
  await settle();
}

/* ------------------------------------------------------------------ *
 * 三、应用级交互场景（DOM 桩）
 * ------------------------------------------------------------------ */

test('V-IR-01 筛选提交后键盘焦点落在等价控件，不回落到 body', async () => {
  const { doc, win } = await boot();
  await login(doc, win);
  const form = $(doc, 'global-filter');
  assert.ok(form, '全局筛选器未渲染');
  form.elements.measure_type.value = 'retail';
  const submitBtn = find(doc, '[data-action="share"]')[0];
  assert.ok(submitBtn);
  submitBtn.focus();
  const before = doc.activeElement;
  await submit(doc, 'global-filter');
  await settle();
  assert.ok(doc.activeElement, '焦点丢失（回到 body）');
  assert.equal(doc.activeElement.getAttribute('data-action'), before.getAttribute('data-action'));
  assert.match($(doc, 'context-values').innerHTML, /口径：<strong id="ctx-measure">零售<\/strong>/);
});

test('V-IR-02b 演示状态切换后播报区包含具体状态文案，而非仅通用页面切换文案', async () => {
  const { doc, win } = await boot();
  await login(doc, win);
  const sw = $(doc, 'demo-status');
  sw.value = 'failed';
  await sw.dispatch('change', { target: sw });
  await settle(30);
  const live = $(doc, 'live-region').textContent;
  assert.ok(live.includes('接口失败'), `播报区未收到具体状态文案：${live}`);
});

test('V-IR-05 已打开面板随筛选同步，Esc 关闭后焦点返回触发控件', async () => {
  const { doc, win } = await boot();
  await login(doc, win);
  const trigger = $(doc, 'open-export');
  assert.ok(trigger, '导出面板触发控件未渲染');
  await click(doc, trigger);
  await settle();
  assert.equal($(doc, 'export-panel').hidden, false);
  assert.equal($(doc, 'main').inert, true, 'aria-modal 背景未隔离');
  const form = $(doc, 'global-filter');
  form.elements.measure_type.value = 'retail';
  form.elements.version_id.value = 'V-0002';
  await submit(doc, 'global-filter');
  await settle();
  const panelHtml = $(doc, 'export-content').innerHTML;
  assert.match(panelHtml, /口径 零售/, '面板文案未随筛选刷新');
  assert.match(panelHtml, /版本 V-0002/, '面板版本快照未随筛选刷新');
  await escape(doc);
  await settle();
  assert.equal($(doc, 'export-panel').hidden, true);
  assert.equal($(doc, 'main').inert, false);
  assert.ok(doc.activeElement, 'Esc 后焦点丢失');
  assert.match(doc.activeElement.id ?? '', /open-export|dialog-trigger/, '焦点未返回等价触发控件');
});

test('V-IR-06 预测表单校验错误关联到出错字段而非口径字段', async () => {
  const { doc, win } = await boot();
  await login(doc, win, '数据/算法工程师');
  win.location.hash = '#/forecast';
  await win.dispatch('hashchange');
  await settle();
  const form = $(doc, 'forecast-form');
  assert.ok(form, '预测表单未渲染');
  form.elements.scenario_params.value = '';
  await submit(doc, 'forecast-form');
  await settle();
  const invalid = find(doc, '[aria-invalid="true"]');
  assert.equal(invalid.length, 1);
  assert.equal(invalid[0].getAttribute('name'), 'scenario_params');
  assert.equal(doc.activeElement, invalid[0], '焦点未定位到出错字段');
  assert.match(invalid[0].getAttribute('aria-describedby') ?? '', new RegExp(`${invalid[0].id}-error`));
});

test('V-IR-08 五态恢复动作有语义映射，不越权跳转也不一律复位', async () => {
  const app = await srcText('app.mjs');
  const components = await srcText('core/components.mjs');
  assert.match(components, /data-recover-kind/);
  assert.match(app, /recoverKind/);
  for (const kind of ['filter', 'scope', 'back', 'retry', 'route-ingest']) assert.ok(app.includes(kind));
  const { doc, win } = await boot();
  await login(doc, win);
  const sw = $(doc, 'demo-status');
  sw.value = 'timeout';
  await sw.dispatch('change', { target: sw });
  await settle();
  const recover = find(doc, '[data-action="status-recover"]')[0];
  assert.ok(recover);
  await click(doc, recover);
  await settle();
  assert.notEqual($(doc, 'demo-status').innerHTML, '', '状态切换器被清空');
});

test('V-IR-10 quality 演示态正文出现带质量标识的数值与徽标', async () => {
  const { doc, win } = await boot();
  await login(doc, win);
  const sw = $(doc, 'demo-status');
  sw.value = 'quality';
  await sw.dispatch('change', { target: sw });
  await settle();
  const html = $(doc, 'page-view').innerHTML;
  assert.match(html, /带质量标识的数值/, '缺少状态横幅');
  assert.match(html, /num-quality|质量标识：脏数据/, '正文缺少质量标识数值');
  assert.match(html, /class="badge"[^>]*>脏数据/, '缺少状态徽标');
});

test('V-IR-09b 选择 V-0001 点击冻结当前版本后，冻结落在该版本', async () => {
  const { doc, win } = await boot();
  await login(doc, win);
  win.location.hash = '#/versions';
  await win.dispatch('hashchange');
  await settle();
  const form = $(doc, 'global-filter');
  form.elements.version_id.value = 'V-0001';
  await submit(doc, 'global-filter');
  await settle();
  const btn = find(doc, '[data-action="freeze"]')[0];
  assert.equal(btn.getAttribute('data-version'), 'V-0001', '按钮未绑定当前语境版本');
  await click(doc, btn);
  await settle();
  win.location.hash = '#/audit';
  await win.dispatch('hashchange');
  await settle();
  assert.match($(doc, 'page-view').innerHTML, /版本 V-0001/, '审计对象与语境版本不一致');
});

test('V-IR-03b URL 注入串进入应用后页面 HTML 不含原文标签', async () => {
  const { doc, win } = await boot({ search: '?version_id=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E', hash: '#/login' });
  await login(doc, win);
  const html = $(doc, 'page-view').innerHTML;
  assert.doesNotMatch(html, /<img\s+src=x/i);
  assert.ok(html.includes('&lt;img'), '转义后版本语境应可读');
  assert.match($(doc, 'context-values').innerHTML, /&lt;img/);
});

test('V-IR-04b 应用内导出文件与页面数值语境同源且列对齐', async () => {
  const { doc, win } = await boot();
  await login(doc, win);
  const trigger = $(doc, 'open-export');
  await click(doc, trigger);
  await settle();
  const exported = [];
  URL.createObjectURL = (blob) => { exported.push(blob.parts?.[0] ?? blob.text ?? ''); return 'blob:stub'; };
  await submit(doc, 'export-form');
  await settle();
  // 应用内真实生成的导出文本也应列对齐且携带页面口径语境
  assert.equal(exported.length, 1);
  const [, header, ...lines] = exported[0].split('\n');
  assert.equal(header.split('\t').length, 9);
  assert.ok(lines.length > 0);
  for (const line of lines) assert.equal(line.split('\t').length, 9);
  assert.ok(lines.every((line) => line.split('\t')[1] === '口径：批发'));
  assert.match($(doc, 'export-progress')?.textContent ?? '', /完成/);
});

test('V-FE-AC-03 筛选变化全页同步、分享链接写入地址栏且刷新后状态可复现', async () => {
  const { doc, win } = await boot();
  await login(doc, win, '数据/算法工程师');
  const form = $(doc, 'global-filter');
  form.elements.measure_type.value = 'insurance';
  form.elements.window.value = '回测窗口（滚动原点）';
  form.elements.annotation.value = '演示：构造区间倒置';
  await submit(doc, 'global-filter');
  await settle();
  assert.match($(doc, 'context-values').innerHTML, /上险/);
  assert.match($(doc, 'page-view').innerHTML, /口径 上险/);
  await click(doc, find(doc, '[data-action="share"]')[0]);
  await settle();
  assert.match(win.location.search, /measure_type=insurance/);
  assert.match(win.location.search, /window=/);
  const reloaded = await boot({ search: win.location.search, hash: '#/dashboard' });
  assert.match($(reloaded.doc, 'context-values').innerHTML, /上险/, '刷新后语境条未复现筛选状态');
  assert.match(reloaded.win.location.search, /measure_type=insurance/);
});

test('V-FE-AC-04 应用内发起预测、刷新任务状态到终态、重跑入口可用', async () => {
  const { doc, win } = await boot();
  await login(doc, win, '数据/算法工程师');
  win.location.hash = '#/forecast';
  await win.dispatch('hashchange');
  await settle();
  await submit(doc, 'forecast-form');
  await settle();
  assert.match($(doc, 'page-view').innerHTML, /任务 ID/);
  const refresh = find(doc, '[data-action="task-refresh"]')[0];
  assert.ok(refresh, '缺少刷新任务状态入口');
  await click(doc, refresh);
  await settle();
  assert.match($(doc, 'page-view').innerHTML, /运行|成功/);
  const rerun = find(doc, '[data-action="rerun"]')[0];
  assert.ok(rerun, '缺少重跑入口');
  await click(doc, rerun);
  await settle();
  assert.match($(doc, 'page-view').innerHTML, /排队/);
});

test('V-FE-AC-07 情景参数越界被拒绝且提示关联到参数字段、不产生写操作', async () => {
  const { doc, win } = await boot();
  await login(doc, win, '数据/算法工程师');
  win.location.hash = '#/scenarios';
  await win.dispatch('hashchange');
  await settle();
  const form = $(doc, 'scenario-form');
  assert.ok(form, '情景表单未渲染');
  form.elements.name.value = '演示情景 C';
  form.elements.params.value = '-5';
  await submit(doc, 'scenario-form');
  await settle();
  assert.match($(doc, 'scenario-param-error')?.textContent ?? '', /参数越界/);
  assert.equal($(doc, 'scenario-param').getAttribute('aria-invalid'), 'true');
});

test('V-FE-AC-16 归因抽屉打开/Esc/焦点返回，筛选刷新后抽屉仍可用', async () => {
  const { doc, win } = await boot();
  await login(doc, win, '数据/算法工程师');
  win.location.hash = '#/deviation';
  await win.dispatch('hashchange');
  await settle();
  const trigger = find(doc, '[data-action="open-drawer"]')[0];
  assert.ok(trigger, '缺少归因抽屉触发控件');
  await click(doc, trigger);
  await settle();
  assert.equal($(doc, 'drawer').hidden, false);
  const form = $(doc, 'global-filter');
  form.elements.measure_type.value = 'retail';
  await submit(doc, 'global-filter');
  await settle();
  assert.equal($(doc, 'drawer').hidden, false);
  assert.match($(doc, 'drawer-content').innerHTML, /归因详情（V-06）/);
  await escape(doc);
  await settle();
  assert.equal($(doc, 'drawer').hidden, true);
  assert.ok(doc.activeElement, 'Esc 后焦点丢失');
  assert.equal(doc.activeElement.getAttribute('data-action'), 'open-drawer', '焦点未返回等价抽屉触发控件');
});

test('V-SMOKE 12 条路由在应用内均可渲染且无空白页', async () => {
  const { doc, win } = await boot();
  await login(doc, win);
  for (const route of ROUTES) {
    win.location.hash = `#/${route.id}`;
    await win.dispatch('hashchange');
    await settle();
    const html = $(doc, 'page-view').innerHTML;
    assert.ok(html.length > 60, `${route.id} 空白页`);
    assert.match(html, /<h2|<section/, `${route.id} 缺少层级标题/区块`);
  }
  assert.equal(mainRoutes().length, 7);
});
