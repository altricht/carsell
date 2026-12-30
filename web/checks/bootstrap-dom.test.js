/* FD-V-2 / FAC-INT：用最小假 DOM 装载真实 app.js 的装配行为夹具。
 * 只验证描述符渲染与触点分派不抛错、业务状态解耦与演示标注；
 * 不是浏览器、辅助技术、视口或真实数据走查（见 checks/walkthrough.md，待执行）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

/* ---------- 最小假 DOM ---------- */
function matchesOne(el, selector) {
  const sel = String(selector || '').trim();
  if (!sel) return false;
  if (sel.startsWith('#')) return el.attrs.id === sel.slice(1);
  let rest = sel;
  let tag = null;
  const tagMatch = rest.match(/^[a-zA-Z][\w-]*/);
  if (tagMatch) { tag = tagMatch[0]; rest = rest.slice(tag.length); }
  if (tag && el.tag !== tag) return false;
  const tokens = rest.match(/\[[^\]]+\]/g) || [];
  if (!tag && tokens.length === 0) return false;
  return tokens.every((token) => {
    const body = token.slice(1, -1);
    const i = body.indexOf('=');
    if (i < 0) return body in el.attrs;
    const key = body.slice(0, i);
    const val = body.slice(i + 1).replace(/^["']|["']$/g, '');
    return el.attrs[key] === val;
  });
}
function descendants(node, acc = []) {
  for (const child of node.children || []) {
    if (typeof child === 'object' && child.tag) { acc.push(child); descendants(child, acc); }
  }
  return acc;
}
function fakeElement(tag, doc, text) {
  return {
    tag, attrs: {}, children: [], listeners: {}, value: undefined, hidden: false, disabled: false,
    ownerDocument: doc, parentNode: null, text, focused: false,
    get textContent() {
      if (typeof this.text === 'string') return this.text;
      return (this.children || []).map((c) => {
        if (typeof c === 'string') return c;
        if (typeof c.textContent === 'string') return c.textContent;
        return typeof c.text === 'string' ? c.text : '';
      }).join('');
    },
    set textContent(v) { this.text = String(v); this.children = []; },
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === 'hidden' || k === 'disabled') this[k] = true;
    },
    getAttribute(k) { return this.attrs[k] ?? null; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; },
    replaceChildren(...nodes) {
      this.children = nodes;
      for (const n of nodes) if (n && typeof n === 'object') n.parentNode = this;
    },
    querySelector(sel) { return descendants(this).find((el) => matchesOne(el, sel)) || null; },
    querySelectorAll(sel) { return descendants(this).filter((el) => matchesOne(el, sel)); },
    closest(sel) {
      let node = this;
      while (node) { if (matchesOne(node, sel)) return node; node = node.parentNode; }
      return null;
    },
    focus() { this.focused = true; doc.activeElement = this; },
    getAttributeNode() { return null; },
  };
}
function fakeDoc(ids) {
  const byId = {};
  const doc = {
    activeElement: null,
    title: '',
    createElement(tag) { return fakeElement(tag, doc); },
    createTextNode(text) { return { text, ownerDocument: doc, parentNode: null }; },
    getElementById(id) { return byId[id] || null; },
    querySelector(sel) { return descendants(doc.body).find((el) => matchesOne(el, sel)) || null; },
  };
  doc.body = fakeElement('body', doc);
  for (const id of ids) {
    const tag = id === 'app-nav' ? 'nav' : id === 'app-main' ? 'main' : 'div';
    const el = fakeElement(tag, doc);
    el.attrs.id = id;
    byId[id] = el;
    doc.body.appendChild(el);
  }
  return doc;
}
const tick = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };

let bootCount = 0;
async function boot({ demo = false } = {}) {
  bootCount += 1;
  const doc = fakeDoc(['app-nav', 'nav-toggle', 'app-main', 'status-live', 'source-banner']);
  globalThis.document = doc;
  globalThis.location = { search: demo ? '?demo=1' : '' };
  globalThis.matchMedia = () => ({ matches: false });
  globalThis.addEventListener = () => {};
  await import(`../app.js?bootstrap-dom=${bootCount}`);
  await tick();
  const api = globalThis.__carsell;
  delete globalThis.document;
  delete globalThis.location;
  delete globalThis.__carsell;
  return { doc, api };
}

test('装配不抛错：单页报告渲染出分区、页内定位与来源标注', async () => {
  const { doc, api } = await boot();
  assert.equal(api.page, 'report');
  const main = doc.getElementById('app-main');
  assert.equal(main.querySelectorAll('[data-report-section]').length, 6);
  assert.equal(doc.getElementById('app-nav').querySelectorAll('[data-anchor]').length, 6);
  assert.match(doc.getElementById('source-banner').textContent, /数据性质/);
  assert.match(main.textContent, /预测 ≠ 目标/);
  assert.match(main.textContent, /契约未配置/);
  assert.equal(api.state.report.empty, true);
  assert.equal(api.session.get().dataNature, 'unconfigured');
});

test('显式 ?demo=1 才启用演示夹具，并标注来源与版本', async () => {
  const { doc, api } = await boot({ demo: true });
  assert.equal(api.client.describeSource().mode, 'demo-fixture');
  assert.equal(api.session.get().dataNature, 'demo');
  const banner = doc.getElementById('source-banner').textContent;
  assert.match(banner, /演示\/样例，非真实销量/);
  assert.match(banner, /demo-fixture-report-structure-v1/);
  assert.ok(doc.getElementById('app-main').textContent.includes('未来 12 个月月度明细'));
});

test('视口/导航折叠只写呈现状态，不重置筛选与单车选择', async () => {
  const { api } = await boot();
  api.session.set({ category: 'suv', manufacturer: '厂商标识占位', selectedCar: 'structure-slot' });
  api.session.setViewport('portrait');
  api.navController.apply(true);
  const s = api.session.get();
  assert.equal(s.category, 'suv');
  assert.equal(s.manufacturer, '厂商标识占位');
  assert.equal(s.selectedCar, 'structure-slot');
  assert.deepEqual(api.session.presentation(), { viewport: 'portrait', navFolded: true });
});

test('清除维度只改目标维度；已选车型脱离结果集时预测区被清理', async () => {
  const { api } = await boot();
  api.session.set({ category: 'mpv', manufacturer: '厂商标识占位', selectedCar: 'structure-slot' });
  api.flows.reconcileSelection(api.state.report);
  assert.equal(api.session.get().selectedCar, null);
  const before = api.session.queryParams();
  api.session.set({ category: null });
  assert.deepEqual(api.session.queryParams(), { ...before, category: null });
  assert.equal(api.session.get().manufacturer, '厂商标识占位');
});
