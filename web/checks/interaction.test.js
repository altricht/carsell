/* 测试验证节点事件级回归夹具：以最小假 DOM 合成 click/change/toggle-table，
 * 驱动真实 app.js 的事件委托、重试、焦点归还、筛选后预测与混合状态。
 * 响应均为「结构样例」（非真实销量、非真实预测、非验收证据、非已核实参数）。
 * 不是浏览器/辅助技术/视口走查；那部分见 checks/walkthrough.md（待执行）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const FORECAST_MONTHS = 12;
const SAMPLE_MANUFACTURER = '厂商标识占位';
const sampleMonths = Array.from({ length: FORECAST_MONTHS }, (_, i) => `结构样例月 ${i + 1}`);

function sampleForecast(point) {
  return {
    months: sampleMonths,
    points: sampleMonths.map(() => ({ point, p10: point - 20, p50: point, p90: point + 30 })),
    measure_type: 'retail',
    assumptions: '假设说明（结构占位）',
    version: { data_version: 'd', feature_version: 'f', model_version: 'm', params_snapshot: 'p' },
  };
}
function okResponder(point = 100) {
  return (action, params) => {
    if (action === 'master.query') {
      return { ok: true, source: 'contract', error: null, data: { manufacturers: [{ value: SAMPLE_MANUFACTURER, label: SAMPLE_MANUFACTURER }] } };
    }
    if (params?.role === 'report.forecast') {
      return { ok: true, source: 'contract', error: null, data: { forecast: sampleForecast(point) } };
    }
    return {
      ok: true, source: 'contract', error: null,
      data: {
        cars: [{ car_id: 'car-sample', name: '结构样例车型', category: 'suv', manufacturer: SAMPLE_MANUFACTURER, value: null }],
        metrics: [], trend: { months: [], points: [] }, result: { measure_type: null },
      },
    };
  };
}

/* ---------- 最小假 DOM（带焦点、游离节点与事件处理器） ---------- */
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
      if (k === 'name' || k === 'id') this[k] = String(v);
      if (k === 'hidden' || k === 'disabled') this[k] = true;
    },
    getAttribute(k) { return this.attrs[k] ?? null; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; },
    replaceChildren(...nodes) {
      for (const old of this.children) if (old && typeof old === 'object') old.parentNode = null;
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
    querySelectorAll(sel) { return descendants(doc.body).filter((el) => matchesOne(el, sel)); },
  };
  doc.body = fakeElement('body', doc);
  doc.activeElement = doc.body;
  for (const id of ids) {
    const tag = id === 'app-nav' ? 'nav' : id === 'app-main' ? 'main' : 'div';
    const el = fakeElement(tag, doc);
    el.attrs.id = id;
    if (id === 'app-main') el.attrs.tabindex = '-1';
    byId[id] = el;
    doc.body.appendChild(el);
  }
  return doc;
}
const tick = async () => { for (let i = 0; i < 24; i += 1) await Promise.resolve(); };
async function fire(el, type, target) {
  const handler = el.listeners[type];
  assert.ok(handler, `缺少 ${type} 事件处理器`);
  await handler({ target, preventDefault() {} });
  await tick();
}
function attached(el, doc) {
  let node = el;
  while (node) { if (node === doc.body) return true; node = node.parentNode; }
  return false;
}

let bootCount = 0;
async function boot() {
  bootCount += 1;
  const doc = fakeDoc(['app-nav', 'nav-toggle', 'app-main', 'status-live', 'source-banner']);
  globalThis.document = doc;
  globalThis.location = { search: '' };
  globalThis.matchMedia = () => ({ matches: false });
  globalThis.addEventListener = () => {};
  await import(`../app.js?interaction=${bootCount}`);
  await tick();
  const api = globalThis.__carsell;
  delete globalThis.document;
  delete globalThis.location;
  delete globalThis.__carsell;
  const calls = [];
  const respond = (fn) => {
    api.client.request = async (action, params) => { calls.push({ action, params }); return fn(action, params); };
  };
  respond(okResponder());
  return {
    doc, api, calls, respond,
    main: doc.getElementById('app-main'),
    clearCalls: () => { calls.length = 0; },
  };
}
const select = (main, name) => main.querySelectorAll('[name]').find((el) => el.attrs.name === name);
const button = (main, action) => main.querySelector(`[data-action="${action}"]`);

test('RF-06：事件委托驱动筛选/清除/单选/等价表格切换，并断言调用序列与呈现状态', async () => {
  const { doc, api, main, calls, clearCalls } = await boot();
  clearCalls();
  const category = select(main, 'category');
  category.value = 'suv';
  await fire(main, 'change', category);
  assert.equal(api.session.get().category, 'suv');
  assert.ok(calls.some((c) => c.params?.role === 'report.overview' && c.params.category === 'suv'));

  api.session.set({ manufacturer: SAMPLE_MANUFACTURER });
  const clearManufacturer = main.querySelector('[data-action="clear-filter"][data-dimension="manufacturer"]');
  await fire(main, 'click', clearManufacturer);
  assert.equal(api.session.get().manufacturer, null);
  assert.equal(api.session.get().category, 'suv', '清除只改目标维度');

  const carButton = button(main, 'select-car');
  assert.ok(carButton, '演示结构样例响应应产生单选按钮');
  await fire(main, 'click', carButton);
  assert.equal(api.session.get().selectedCar, 'car-sample');
  assert.ok(calls.some((c) => c.params?.role === 'report.forecast' && c.params.car_id === 'car-sample'));
  assert.equal(api.state.forecast.months.length, FORECAST_MONTHS);

  const toggle = button(main, 'toggle-table');
  assert.ok(toggle);
  const wrap = main.querySelector(`#${toggle.attrs['aria-controls']}`);
  assert.ok(wrap);
  await fire(toggle, 'click', toggle);
  assert.equal(toggle.attrs['aria-expanded'], 'true');
  assert.equal(wrap.hidden, false);
  await fire(toggle, 'click', toggle);
  assert.equal(toggle.attrs['aria-expanded'], 'false');
  assert.equal(wrap.hidden, true);
  assert.equal(doc.getElementById('app-nav').querySelectorAll('[data-anchor]').length, 6, '单页锚点不因交互变化');
});

test('RF-04a：重试重新加载 master.query，厂商维度可恢复', async () => {
  const { api, main, calls, clearCalls } = await boot();
  clearCalls();
  const retry = button(main, 'retry');
  assert.ok(retry, '未配置态应给出可重试入口');
  await fire(main, 'click', retry);
  assert.ok(calls.some((c) => c.action === 'master.query'), `重试调用序列=${JSON.stringify(calls.map((c) => [c.action, c.params?.role]))}`);
  assert.ok(calls.some((c) => c.params?.role === 'report.overview'));
  assert.notEqual(select(main, 'manufacturer').disabled, true, '厂商控件应随主数据恢复启用');
  assert.equal(button(main, 'retry'), null, '成功后重试入口消失');
});

test('RF-04b：已选车型被清空后的预测重试给出明确指引并退出失败循环', async () => {
  const { api, main, respond, calls, clearCalls } = await boot();
  await fire(main, 'click', button(main, 'retry'));
  await fire(main, 'click', button(main, 'select-car'));
  respond((action, params) => params?.role === 'report.forecast'
    ? { ok: false, source: 'contract', data: null, error: { category: 'task-failed', detail: '结构样例失败' } }
    : okResponder()(action, params));
  await fire(main, 'click', button(main, 'select-car'));
  assert.ok(button(main, 'retry'), '预测失败应给出重试入口');
  api.session.set({ selectedCar: null });
  clearCalls();
  await fire(main, 'click', button(main, 'retry'));
  assert.equal(api.state.retryAction, null, '无已选车型时须清理重试动作，避免失败循环');
  assert.ok(!calls.some((c) => c.params?.role === 'report.forecast' && c.params.car_id === null));
  assert.match(api.state.status.message, /重新选定|选定 1 款车/);
});

test('RF-05：重试成功与取消选择后焦点归还不落到游离节点', async () => {
  {
    const { doc, main } = await boot();
    const retry = button(main, 'retry');
    retry.focus();
    await fire(main, 'click', retry);
    assert.ok(doc.activeElement, '焦点不应丢失');
    assert.ok(attached(doc.activeElement, doc), '焦点应归还到仍挂载的稳定目标，而非被替换的按钮');
    assert.notEqual(doc.activeElement.attrs['data-action'], 'retry');
  }
  {
    const { doc, main } = await boot();
    await fire(main, 'click', button(main, 'retry'));
    await fire(main, 'click', button(main, 'select-car'));
    const clear = button(main, 'clear-selection');
    assert.ok(clear);
    clear.focus();
    await fire(main, 'click', clear);
    assert.ok(attached(doc.activeElement, doc), '取消选择后焦点须有兜底归还');
  }
});

test('RF-11：筛选变更后预测区不残留上一筛选状态的数值', async () => {
  const { api, main, respond, calls, clearCalls } = await boot();
  await fire(main, 'click', button(main, 'retry'));
  await fire(main, 'click', button(main, 'select-car'));
  assert.equal(api.state.forecast.months[0].point, 100);
  respond(okResponder(200));
  clearCalls();
  const category = select(main, 'category');
  category.value = 'suv';
  await fire(main, 'change', category);
  const point = api.state.forecast?.months?.[0]?.point ?? null;
  assert.ok(point === null || point === 200, `预测区残留旧筛选数值：${point}`);
  assert.ok(calls.some((c) => c.params?.role === 'report.forecast' && c.params.category === 'suv') || point === null,
    '保留预测须按同一筛选状态刷新');
});

test('RF-12：运行期注入契约端点后 dataNature 与来源标注同步', async () => {
  const { api, main } = await boot();
  assert.equal(api.session.get().dataNature, 'unconfigured');
  api.client.configure('result-query', 'https://example.invalid/contract');
  const category = select(main, 'category');
  category.value = 'suv';
  await fire(main, 'change', category);
  assert.equal(api.client.describeSource().mode, 'contract');
  assert.equal(api.session.get().dataNature, 'real');
});

test('RF-10：会话白名单拒绝的字段级错误与筛选控件关联', async () => {
  const { api, main, calls, clearCalls } = await boot();
  clearCalls();
  const category = select(main, 'category');
  category.value = '不存在分类';
  await fire(main, 'change', category);
  assert.equal(api.session.get().category, null, '未知枚举不得写入业务状态');
  assert.ok(main.querySelector('[aria-invalid="true"]'), '应在控件上给出 aria-invalid');
  assert.ok(main.querySelector('#field-category-error'), '应有与控件关联的错误说明');
  assert.equal(calls.length, 0, '字段被拒绝时不应发起取数');
  category.value = 'suv';
  await fire(main, 'change', category);
  assert.equal(main.querySelector('[aria-invalid="true"]'), null, '成功路径清理字段级错误');
});

test('RF-14：master 失败、overview 成功的混合态给出「部分数据可用」说明', async () => {
  const { api, main, respond, clearCalls } = await boot();
  respond((action, params) => action === 'master.query'
    ? { ok: false, source: 'contract', data: null, error: { category: 'task-failed', detail: '结构样例主数据失败' } }
    : okResponder()(action, params));
  clearCalls();
  await fire(main, 'click', button(main, 'retry'));
  assert.match(String(api.state.status.detail || ''), /部分数据可用/);
  assert.ok(button(main, 'retry'), '混合态仍保留可执行的重试入口');
});

test('FD-S-7 端到端机制链路：单页进入 → 组合筛选 → 三件联动 → 单选 → 12 个月预测 → 明细/区间带 → 呈现状态解耦', async () => {
  const { doc, api, main, calls, clearCalls } = await boot();
  await fire(main, 'click', button(main, 'retry'));   // 契约样例响应可用（结构样例，非真实数据）
  clearCalls();

  // 进入唯一主页面「报告」
  assert.equal(api.page, 'report');
  assert.equal(doc.getElementById('app-nav').querySelectorAll('[data-anchor]').length, 6);
  assert.equal(main.querySelectorAll('[data-report-section]').length, 6);

  // 车型分类 → 厂商分类（独立维度组合）
  const category = select(main, 'category');
  category.value = 'suv';
  await fire(main, 'change', category);
  assert.equal(api.session.get().category, 'suv');
  const manufacturer = select(main, 'manufacturer');
  assert.notEqual(manufacturer.disabled, true);
  manufacturer.value = SAMPLE_MANUFACTURER;
  await fire(main, 'change', manufacturer);
  assert.equal(api.session.get().manufacturer, SAMPLE_MANUFACTURER);
  const overviewParams = calls.filter((c) => c.params?.role === 'report.overview').map((c) => [c.params.category, c.params.manufacturer]);
  assert.ok(overviewParams.some(([cat, mfr]) => cat === 'suv' && mfr === SAMPLE_MANUFACTURER));
  assert.ok(overviewParams.every(([cat]) => cat === 'suv' || cat === null), '三件展示由同一筛选状态驱动');

  // 三件展示齐备（概览指标 / 月度趋势 / 车型明细），来源与「预测 ≠ 目标」常驻
  for (const text of ['概览指标', '月度趋势', '车型明细', '预测 ≠ 目标', '数据性质']) {
    assert.ok(main.textContent.includes(text), `报告缺少常驻信息：${text}`);
  }
  assert.ok(doc.getElementById('source-banner').textContent.includes('数据性质'));
  assert.equal(api.state.report.cars.length, 1);

  // 选定 1 款车 → 12 个月点预测 + P10–P90 + 月度明细 + 唯一区间带
  await fire(main, 'click', button(main, 'select-car'));
  assert.equal(api.session.get().selectedCar, 'car-sample');
  assert.equal(api.state.forecast.months.length, FORECAST_MONTHS);
  assert.equal(api.state.forecast.complete, true);
  const detail = main.querySelector('[class="forecast-table"]');
  assert.equal(detail.querySelectorAll('[data-month]').length, FORECAST_MONTHS);
  const band = main.querySelectorAll('[data-pattern]').find((f) => f.attrs['data-pattern'] === 'P10–P90 区间带');
  assert.ok(band);
  assert.equal(band.querySelectorAll('[data-month]').length, FORECAST_MONTHS, '区间带与明细共用同一组月份标签');
  assert.ok(allText(band).includes('结构样例月 1'));
  const four = main.querySelectorAll('[aria-label="预测四要素"]')[0];
  assert.ok(four && allText(four).includes('假设说明（结构占位）'), '四要素与预测结果同源');

  // 呈现状态变化（导航折叠 / 视口 / 等价表格切换 / 动效偏好机制）不重置业务状态
  api.navController.apply(true);
  api.session.setViewport('portrait');
  const toggle = button(main, 'toggle-table');
  await fire(toggle, 'click', toggle);
  assert.equal(toggle.attrs['aria-expanded'], 'true');
  assert.equal(api.session.get().category, 'suv');
  assert.equal(api.session.get().manufacturer, SAMPLE_MANUFACTURER);
  assert.equal(api.session.get().selectedCar, 'car-sample');
  assert.equal(api.state.forecast.months.length, FORECAST_MONTHS);

  // 清除维度只改目标维度；已选车型脱离结果集时按同一规则清理
  await fire(main, 'click', main.querySelector('[data-action="clear-filter"][data-dimension="category"]'));
  assert.equal(api.session.get().category, null);
  assert.equal(api.session.get().manufacturer, SAMPLE_MANUFACTURER);
  assert.equal(api.session.get().selectedCar, 'car-sample');
  assert.ok(calls.some((c) => c.params?.role === 'report.forecast' && c.params.category === null && c.params.manufacturer === SAMPLE_MANUFACTURER),
    '清除维度后预测按同一筛选状态刷新');
});
function allText(node) {
  if (!node) return '';
  return typeof node.textContent === 'string' ? node.textContent : '';
}
