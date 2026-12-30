/* 前端页面 / 交互 / 可访问性结构 / 响应式的可复现离线自检。
 * 运行：node --test tests/frontend.test.js   （Node 内置 test runner，无第三方依赖）
 * 性质：无浏览器、读屏、视口、设备工具；DOM 替身 + 离线夹具 + 静态几何/CSS 核对，
 *       不等同于 47 FAC / 26 AC / T1–T5 / TF1~TF5 的逐条验收判定。
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const WEB = path.join(__dirname, '..', 'web');
const APP_SRC = fs.readFileSync(path.join(WEB, 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(WEB, 'styles.css'), 'utf8');
const HTML = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
const BASE_DATA = JSON.parse(fs.readFileSync(path.join(WEB, 'data/site-data.json'), 'utf8'));
const clone = (value) => JSON.parse(JSON.stringify(value));
// 只在测试进程里把纯函数挂到 contract 上（源码注入，不改动 app.js）
const PROBE_SRC = APP_SRC.replace('if (typeof module',
  'contract.__probe = { label: label, buildChart: buildChart }; if (typeof module');
const contract = (() => {
  const sandbox = { module: { exports: {} } };
  vm.runInNewContext(PROBE_SRC, sandbox, { filename: 'app.js' });
  return sandbox.module.exports;
})();
const label = contract.__probe.label;
const buildChart = contract.__probe.buildChart;

/* ---------- 最小 DOM 替身（仅覆盖 app.js 实际使用的 API） ---------- */
const IDS = ['data-note', 'category-groups', 'maker-groups', 'category-panel', 'maker-panel',
  'category-status', 'maker-status', 'sales-body', 'sales-status', 'sales-selected',
  'forecast-body', 'forecast-status', 'forecast-selected', 'forecast-button', 'footer-meta'];

function createShim(fixture) {
  const els = new Map();
  const raf = [];
  class El {
    constructor(id) {
      this.id = id;
      this._html = '';
      this._text = '';
      this.attrs = {};
      this.listeners = {};
      this.disabled = false;
      this.textWrites = 0;
      this.dataset = {};
    }
    set innerHTML(v) { this._html = String(v); }
    get innerHTML() { return this._html; }
    set textContent(v) { this.textWrites += 1; this._text = String(v); }
    get textContent() { return this._text; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
    dispatch(type, event) { (this.listeners[type] || []).forEach((fn) => fn(event)); }
    focus() { document.activeElement = this; }
  }
  IDS.forEach((id) => els.set(id, new El(id)));
  const document = {
    activeElement: null,
    getElementById: (id) => els.get(id) || null,
    querySelectorAll(sel) {
      if (sel !== '[data-focus-key]') return [];
      const out = [];
      els.forEach((el) => {
        const re = /data-focus-key="([^"]+)"/g;
        let m;
        while ((m = re.exec(el.innerHTML)) !== null) {
          out.push({ dataset: { focusKey: m[1] }, disabled: false, focus() { document.activeElement = this; } });
        }
      });
      return out;
    }
  };
  const window = {
    fetch() {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(clone(fixture)) });
    },
    requestAnimationFrame(cb) { raf.push(cb); }
  };
  vm.runInNewContext(APP_SRC, { document, window, module: { exports: {} } }, { filename: 'app.js' });
  return {
    el: (id) => els.get(id),
    document,
    // fetch 的 .then 链用宏任务排空，随后同步执行 rAF 回调
    async settle() { await new Promise((resolve) => setImmediate(resolve)); },
    flushRaf() { const q = raf.splice(0); q.forEach((cb) => cb()); },
    pendingRaf: () => raf.length,
    clickGroup(containerId, groupId) {
      els.get(containerId).dispatch('click', {
        target: { closest: (q) => q === '[data-group-id]' ? { dataset: { groupId } } : null }
      });
    },
    clickModel(panelId, modelId) {
      els.get(panelId).dispatch('click', {
        target: { closest: (q) => q === '[data-model-id]' ? { dataset: { modelId } } : null }
      });
    },
    clickForecast() { els.get('forecast-button').dispatch('click', { target: {} }); }
  };
}

async function readyPage(fixture = BASE_DATA) {
  const shim = createShim(fixture);
  await shim.settle();
  return shim;
}
async function coreFlow(fixture = BASE_DATA, modelId = 'model-01') {
  const shim = await readyPage(fixture);
  shim.clickGroup('category-groups', 'cat:passenger');
  shim.clickModel('category-panel', modelId);
  shim.clickForecast();
  return shim;
}
const rowCount = (html, caption) => {
  const part = html.slice(html.indexOf(caption));
  const body = part.slice(part.indexOf('<tbody>'), part.indexOf('</tbody>'));
  return (body.match(/<tr>/g) || []).length;
};
const pointsOf = (html, cls) => {
  const m = new RegExp('<polyline class="' + cls + '" points="([^"]+)"').exec(html);
  assert.ok(m, '缺少 ' + cls + ' 折线');
  return m[1].split(' ').map((p) => p.split(',').map(Number));
};
const cutoffX = (html) => {
  const m = /<line class="cutoff-line" x1="([^"]+)"/.exec(html);
  assert.ok(m, '缺少截止月分界线');
  return Number(m[1]);
};

/* ---------- 1. 数据契约 / 离线夹具（VP-06 的离线核对部分） ---------- */
test('C1 默认夹具通过 shape 校验，核心车型得到恰 12 期结果', () => {
  assert.equal(contract.checkDatasetShape(BASE_DATA), null);
  const r = contract.evaluateForecast(BASE_DATA, 'model-01');
  assert.equal(r.status, 'ready');
  assert.equal(r.rows.length, 12);
  assert.equal(r.historyRows.length, 24);
  assert.equal(r.historyRows[23].month, '2026-11');
  assert.deepEqual(Array.from(r.rows.map((x) => x.month)), Array.from(contract.monthSequence('2026-12', 12)));
  assert.ok(r.rows.every((x) => Number.isFinite(x.point) && x.point >= 0));
  assert.ok(r.rows.every((x) => x.unit === BASE_DATA.meta.unit && x.measure_type === BASE_DATA.meta.measure_type));
});

test('C2 同一输入重复发起结果一致（IX-16 可复现比对范围）', () => {
  const a = contract.evaluateForecast(BASE_DATA, 'model-01');
  const b = contract.evaluateForecast(BASE_DATA, 'model-01');
  assert.deepEqual(a.rows, b.rows);
  assert.equal(a.status, b.status);
});

test('C3 失败态记录不输出任何数字', () => {
  for (const [id, status] of [['model-10', 'insufficient_data'], ['model-11', 'validation_failed'], ['model-12', 'insufficient_data']]) {
    const r = contract.evaluateForecast(BASE_DATA, id);
    assert.equal(r.status, status, id);
    assert.equal(r.rows.length, 0, id);
    assert.ok(r.reason.length > 0, id);
  }
});

test('C4 结果行 measure_type 缺失/非字符串/未知值/跨口径均给出显式校验失败，不抛异常', () => {
  const cases = [
    ['缺失', (r) => { delete r.measure_type; }],
    ['null', (r) => { r.measure_type = null; }],
    ['数字', (r) => { r.measure_type = 7; }],
    ['未知值', (r) => { r.measure_type = 'unknown'; }],
    ['跨口径', (r) => { r.measure_type = 'wholesale'; }]
  ];
  for (const [name, mutate] of cases) {
    const d = clone(BASE_DATA);
    mutate(d.forecasts['model-01'].rows[3]);
    let r;
    assert.doesNotThrow(() => { r = contract.evaluateForecast(d, 'model-01'); }, name);
    assert.equal(r.status, 'validation_failed', name + ' 应返回校验失败');
    assert.equal(r.rows.length, 0, name + ' 不得输出数字');
    assert.ok(r.reason.length > 0, name + ' 应给出原因');
  }
});

test('C5 契约变异矩阵（19 项中的关键不合格情形均被拒绝）', () => {
  const mutate = (fn) => { const d = clone(BASE_DATA); fn(d); return contract.evaluateForecast(d, 'model-01'); };
  const rejected = [
    () => mutate((d) => { d.forecasts['model-01'].rows.pop(); }),
    () => mutate((d) => { d.forecasts['model-01'].rows[3].month = '2027-02'; }),
    () => mutate((d) => { d.forecasts['model-01'].rows[3].unit = '台'; }),
    () => mutate((d) => { d.forecasts['model-01'].rows[3].point = -1; }),
    () => mutate((d) => { d.forecasts['model-01'].rows[3].lower = 999; d.forecasts['model-01'].rows[3].upper = 1000; }),
    () => mutate((d) => { d.forecasts['model-01'].data_version = 'other'; }),
    () => mutate((d) => { delete d.forecasts['model-01']; }),
    () => mutate((d) => { d.sales[0].volume = -1; }),
    () => mutate((d) => { d.sales[0].month = '2027-01'; }),
    () => mutate((d) => { d.sales[0].measure_type = 'wholesale'; }),
    () => mutate((d) => { d.meta.measure_type = 'nope'; }),
    () => mutate((d) => { d.categories.reverse(); }),
    () => mutate((d) => { d.models[1].model_id = 'model-01'; })
  ];
  rejected.forEach((fn, i) => {
    const r = fn();
    assert.notEqual(r.status, 'ready', '变异 #' + (i + 1) + ' 不应通过');
    assert.equal(r.rows.length, 0, '变异 #' + (i + 1) + ' 不得输出数字');
  });
});

test('C6 shape 校验覆盖 IF-01 必填元信息、归属关系与键合法性', () => {
  const bad = (fn) => { const d = clone(BASE_DATA); fn(d); return contract.checkDatasetShape(d); };
  const cases = [
    ['缺 unit', (d) => { delete d.meta.unit; }],
    ['缺 data_version', (d) => { delete d.meta.data_version; }],
    ['缺 source', (d) => { delete d.meta.source; }],
    ['缺 license_notice', (d) => { delete d.meta.license_notice; }],
    ['缺 time_range', (d) => { delete d.meta.time_range; }],
    ['销量归属不存在车型', (d) => { d.sales[0].model_id = 'ghost'; }],
    ['预测记录键不属于车型', (d) => { d.forecasts.ghost = clone(d.forecasts['model-01']); }],
    ['口径非字符串', (d) => { d.meta.measure_type = 3; }]
  ];
  for (const [name, fn] of cases) assert.ok(typeof bad(fn) === 'string' && bad(fn).length > 0, name + ' 应被 shape 校验拒绝');
});

test('C7 历史末月必须等于数据截止月，且口径标签使用归一化值', () => {
  const d = clone(BASE_DATA);
  d.sales = d.sales.filter((r) => !(r.model_id === 'model-01' && r.month === '2026-11'));
  const h = contract.validateHistory(d, 'model-01');
  assert.equal(h.ok, false);
  assert.match(h.reason, /截止月/);
  const n = clone(BASE_DATA);
  n.meta.measure_type = ' Retail ';
  assert.equal(contract.checkDatasetShape(n), null);
  assert.equal(label(n), '零售（retail）');
});

/* ---------- 2. SVG 几何与文本可读线索（S1-01 / S4-01） ---------- */
test('G1 预测虚线是历史实线的同图延伸：首点落在截止月分界，末点落在最后一期', () => {
  const r = contract.evaluateForecast(BASE_DATA, 'model-01');
  const svg = buildChart('forecast-chart', 'T', 'D', r.historyRows, r.rows, '2026-11');
  const cutoff = cutoffX(svg);
  const hist = pointsOf(svg, 'history-line');
  const fore = pointsOf(svg, 'forecast-line');
  assert.equal(hist.length, 24);
  assert.equal(fore.length, 13, '预测折线含截止月衔接点 + 12 期');
  assert.equal(hist[hist.length - 1][0], cutoff, '历史末点应落在分界线');
  assert.equal(fore[0][0], cutoff, '预测首点应与分界线重合');
  assert.equal(fore[0][1], hist[hist.length - 1][1], '衔接点数值应连续');
  assert.ok(fore.every((p, i) => i === 0 || p[0] > fore[i - 1][0]), '预测 x 应严格递增');
  assert.ok(fore.every((p) => p[0] >= cutoff && p[0] <= 702), '预测点不得落入历史月份区间或越界');
  assert.equal(fore[fore.length - 1][0], 702);
  assert.match(svg, /实线：历史实际　虚线：预测/);
  assert.match(svg, /截止月 2026-11/);
});

test('G2 B4 历史图的截止月标注不被右边界裁切', () => {
  const r = contract.evaluateForecast(BASE_DATA, 'model-01');
  const svg = buildChart('hist-chart', 'T', 'D', r.historyRows, [], '2026-11');
  const m = /<text x="([^"]+)" y="38" text-anchor="([^"]+)">截止月 2026-11<\/text>/.exec(svg);
  assert.ok(m);
  const x = Number(m[1]);
  assert.equal(x, cutoffX(svg));
  assert.equal(m[2], 'end', '右边界处的标注应使用 end 锚点');
});

test('G3 图有 role=img + title/desc，X 轴刻度月份与序列索引对应', () => {
  const r = contract.evaluateForecast(BASE_DATA, 'model-01');
  const svg = buildChart('forecast-chart', '历史与预测', '说明', r.historyRows, r.rows, '2026-11');
  assert.match(svg, /role="img" aria-labelledby="forecast-chart-title" aria-describedby="forecast-chart-desc"/);
  assert.match(svg, /<title id="forecast-chart-title">历史与预测<\/title>/);
  assert.match(svg, /<desc id="forecast-chart-desc">说明<\/desc>/);
  const ticks = [...svg.matchAll(/<text x="[^"]+" y="274" text-anchor="[^"]+">(\d{4}-\d{2})<\/text>/g)].map((m) => m[1]);
  assert.ok(ticks.length >= 2);
  assert.equal(ticks[0], '2024-12');
  assert.equal(ticks[ticks.length - 1], '2027-11');
});

/* ---------- 3. 端到端场景（DOM 替身，非浏览器验收） ---------- */
test('E1 TF-3 核心路径：加载态 → 忽略重复提交 → 12 行结果 + 图与分界一致', async () => {
  const shim = await coreFlow();
  assert.equal(shim.el('forecast-status').textContent, '预测中：正在读取并校验离线结果记录。');
  assert.equal(shim.el('forecast-body').getAttribute('aria-busy'), 'true');
  assert.equal(shim.el('forecast-button').getAttribute('aria-disabled'), 'true');
  shim.clickForecast(); // 加载态重复提交
  assert.equal(shim.el('forecast-status').textContent, '预测中：正在读取并校验离线结果记录。');
  assert.equal(shim.pendingRaf(), 1, '重复提交不得注册第二个回调');
  shim.flushRaf();
  const html = shim.el('forecast-body').innerHTML;
  assert.equal(rowCount(html, '预测 · 未来 12 个月'), 12);
  assert.match(shim.el('forecast-status').textContent, /结果就绪：已展示「示意车型 01」的 12 条预测结果。/);
  assert.equal(shim.el('forecast-body').getAttribute('aria-busy'), null, '结果态应清除 aria-busy');
  assert.equal(shim.el('forecast-button').getAttribute('aria-disabled'), 'false');
  assert.equal(pointsOf(html, 'forecast-line')[0][0], cutoffX(html));
  assert.match(html, /预测 ≠ 目标/);
  assert.match(html, /方法与假设/);
  // B4 图 + 表成对
  assert.match(shim.el('sales-body').innerHTML, /<svg class="chart"/);
  assert.ok(rowCount(shim.el('sales-body').innerHTML, '历史实际 · 月度销量') === 24);
});

test('E2 TF-4 结果行字段异常：显式校验失败、无数字、状态可恢复、可重试', async () => {
  const d = clone(BASE_DATA);
  delete d.forecasts['model-01'].rows[3].measure_type;
  const shim = await coreFlow(d);
  shim.flushRaf();
  const html = shim.el('forecast-body').innerHTML;
  assert.match(shim.el('forecast-status').textContent, /校验失败，未输出任何数字。/);
  assert.match(html, /校验失败/);
  assert.ok(html.includes('measure_type') || html.includes('口径'), '应给出具体失败原因');
  assert.equal(html.includes('<table'), false, '失败态不得输出数值表');
  assert.equal(shim.el('forecast-body').getAttribute('aria-busy'), null, '不得卡在加载态');
  assert.equal(shim.el('forecast-button').getAttribute('aria-disabled'), 'false', '必须允许重试');
  shim.clickForecast();
  shim.flushRaf();
  assert.match(shim.el('forecast-status').textContent, /校验失败，未输出任何数字。/);
});

test('E3 异步竞态：loading 期间改选车型后，未点击预测不得出现另一款车的结果', async () => {
  const shim = await coreFlow();
  shim.clickModel('category-panel', 'model-02');
  assert.equal(shim.el('forecast-status').textContent, '待发起预测。');
  shim.flushRaf();
  assert.equal(shim.el('forecast-status').textContent, '待发起预测。');
  assert.equal(shim.el('forecast-body').innerHTML.includes('<table'), false);
  assert.equal(shim.el('forecast-body').getAttribute('aria-busy'), null);
  shim.clickForecast();
  shim.flushRaf();
  assert.match(shim.el('forecast-status').textContent, /示意车型 02/);
  assert.equal(rowCount(shim.el('forecast-body').innerHTML, '预测 · 未来 12 个月'), 12);
});

test('E4 结构不合法数据集：显式错误提示必须到达页面（不能停留「加载中」）', async () => {
  const d = clone(BASE_DATA);
  d.categories.reverse();
  const shim = await readyPage(d);
  assert.match(shim.el('data-note').textContent, /静态数据未通过只读校验/);
  assert.match(shim.el('sales-body').innerHTML, /静态数据不可用/);
  assert.match(shim.el('forecast-body').innerHTML, /静态数据不可用/);
  assert.equal(shim.el('forecast-button').disabled, true);
});

test('E5 未选中空态、唯一选中态、改选清空、失败记录态不输出数字', async () => {
  const shim = await readyPage();
  assert.equal(shim.el('forecast-button').disabled, true);
  assert.match(shim.el('sales-body').innerHTML, /请先选择一款车/);
  assert.match(shim.el('forecast-body').innerHTML, /请先选择一款车/);
  shim.clickGroup('category-groups', 'cat:passenger');
  assert.equal(shim.el('category-panel').innerHTML.match(/aria-expanded/g), null);
  assert.equal((shim.el('category-groups').innerHTML.match(/aria-expanded="true"/g) || []).length, 1);
  shim.clickModel('category-panel', 'model-01');
  assert.equal((shim.el('category-panel').innerHTML.match(/aria-pressed="true"/g) || []).length, 1);
  assert.match(shim.el('sales-selected').textContent, /示意车型 01/);
  shim.clickForecast(); shim.flushRaf();
  assert.equal(rowCount(shim.el('forecast-body').innerHTML, '预测 · 未来 12 个月'), 12);
  shim.clickGroup('maker-groups', 'maker:m1');
  assert.equal((shim.el('category-groups').innerHTML.match(/aria-expanded="true"/g) || []).length, 0, '同一时刻仅一个展开组');
  shim.clickModel('maker-panel', 'model-03');
  assert.equal(shim.el('forecast-status').textContent, '待发起预测。', '改选应清空结果');
  assert.equal(shim.el('forecast-body').innerHTML.includes('<table'), false);
  shim.clickGroup('category-groups', 'cat:passenger');
  shim.clickModel('category-panel', 'model-11');
  shim.clickForecast(); shim.flushRaf();
  assert.match(shim.el('forecast-status').textContent, /校验失败，未输出任何数字。/);
  assert.equal(shim.el('forecast-body').innerHTML.includes('<table'), false);
});

test('E6 状态文本幂等：未变化的 role=status 文本不得被重复赋值（读屏播报）', async () => {
  const shim = await readyPage();
  const ids = ['data-note', 'category-status', 'maker-status', 'sales-status', 'forecast-status'];
  const before = ids.map((id) => [id, shim.el(id).textContent, shim.el(id).textWrites]);
  shim.clickGroup('maker-groups', 'maker:m1'); // 与 B2/B4/B5 状态无关的操作
  before.forEach(([id, text, writes]) => {
    if (shim.el(id).textContent === text) {
      assert.equal(shim.el(id).textWrites, writes, id + ' 文本未变化却被重写');
    }
  });
});

test('E7 焦点恢复：展开/车型按键后 data-focus-key 元素可重新获得焦点', async () => {
  const shim = await readyPage();
  const pseudo = { dataset: { focusKey: 'group:cat:passenger' } };
  shim.document.activeElement = pseudo;
  shim.clickGroup('category-groups', 'cat:passenger');
  assert.equal(shim.document.activeElement.dataset.focusKey, 'group:cat:passenger');
});

test('E8 结果区就地标注演示数据，避免长页滚动后脱离声明语境', async () => {
  const shim = await coreFlow();
  shim.flushRaf();
  assert.match(shim.el('forecast-body').innerHTML, /演示数据|非真实销量数据/);
});

test('E9 全 12 款车型端到端状态矩阵：无永久加载态，ready 图几何一致，失败态可重试', async () => {
  for (const m of BASE_DATA.models) {
    const shim = await readyPage();
    shim.clickGroup('category-groups', 'cat:' + m.category);
    shim.clickModel('category-panel', m.model_id);
    shim.clickForecast();
    shim.flushRaf();
    const status = shim.el('forecast-status').textContent;
    const html = shim.el('forecast-body').innerHTML;
    assert.doesNotMatch(status, /预测中|加载中/, m.model_id + ' 不得停在加载态');
    assert.equal(shim.el('forecast-body').getAttribute('aria-busy'), null, m.model_id);
    assert.equal(shim.el('forecast-button').getAttribute('aria-disabled'), 'false', m.model_id);
    if (status.startsWith('结果就绪')) {
      assert.equal(rowCount(html, '预测 · 未来 12 个月'), 12, m.model_id);
      const fore = pointsOf(html, 'forecast-line');
      assert.equal(fore[0][0], cutoffX(html), m.model_id + ' 预测首点应对齐分界');
      assert.equal(fore[fore.length - 1][0], 702, m.model_id + ' 预测末点应落在最后一期');
      assert.match(html, /演示数据/);
    } else {
      assert.match(status, /未输出任何数字/, m.model_id);
      assert.equal(html.includes('<table'), false, m.model_id);
      assert.match(html, /校验失败|数据不足/, m.model_id);
      shim.clickForecast(); // 失败态可重试
      shim.flushRaf();
      assert.equal(shim.el('forecast-status').textContent, status, m.model_id + ' 重试结果应一致');
    }
  }
});

test('E10 元信息缺字段的夹具：bootstrap 结构校验失败提示到达页面', async () => {
  const d = clone(BASE_DATA);
  delete d.meta.unit;
  const shim = await readyPage(d);
  assert.match(shim.el('data-note').textContent, /静态数据未通过只读校验：元信息缺少必填字段：unit/);
  assert.equal(shim.el('forecast-button').disabled, true);
});

/* ---------- 4. 静态结构 / 响应式 CSS 核对（非视口实测） ---------- */
test('S1 静态骨架：语言、唯一标题/主标题、页内锚点、唯一静态按钮', () => {
  assert.match(HTML, /<html lang="zh-CN">/);
  assert.equal((HTML.match(/<title>/g) || []).length, 1);
  assert.equal((HTML.match(/<h1/g) || []).length, 1);
  assert.equal((HTML.match(/<h2/g) || []).length, 5);
  assert.equal((HTML.match(/<button/g) || []).length, 1);
  assert.equal((HTML.match(/href="#/g) || []).length, 5);
  assert.equal((HTML.match(/role="status"/g) || []).length, 5);
  assert.match(HTML, /<main>/);
  assert.match(CSS, /:focus-visible/);
  assert.match(CSS, /@media \(prefers-reduced-motion: no-preference\)/);
  // 淡入类确实被页面使用，且只在 no-preference 下定义（减弱动效下为最终状态）
  assert.equal((HTML.match(/class="[^"]*fade-in/g) || []).length, 6);
  assert.equal((CSS.match(/\.fade-in\s*\{[^}]*animation:/g) || []).length, 1);
});

test('S2 窄屏图表有适配规则，按几何换算图内文字不小于 9 CSS px', () => {
  const media = /@media \(max-width: 40rem\) \{([\s\S]*?)\n\}/.exec(CSS);
  assert.ok(media, '缺少窄屏媒体查询');
  const block = media[1];
  assert.match(block, /\.chart text\s*\{[^}]*font-size:\s*(\d+(?:\.\d+)?)px/, '窄屏需放大图内文字');
  assert.match(block, /vector-effect:\s*non-scaling-stroke|stroke-width/, '窄屏需处理线宽');
  const font = Number(/font-size:\s*(\d+(?:\.\d+)?)px/.exec(block)[1]);
  const widths = [320, 375, 414, 640];
  widths.forEach((w) => {
    const padding = Math.max(20, 0.04 * w);
    const scale = (w - 2 * padding) / 720;
    assert.ok(font * scale >= 9, w + 'px 视口下图内文字仅 ' + (font * scale).toFixed(2) + ' CSS px');
  });
});
