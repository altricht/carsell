/* 汽车销量报告 · 单页静态站点逻辑（零构建、零依赖、无后端）
 * IF-01 静态数据契约 -> IF-02 loadData -> IF-04 state/render -> IF-05 同源图表与等价表格
 * IF-03 getForecast 是预测适配器边界：初始实现只读数据契约，不含运行时求解逻辑。
 */
(function () {
  'use strict';

  var CATEGORY_ENUM = Object.freeze(['乘用车', 'SUV', 'MPV', '双门轿跑', '房车', '越野车']);
  var ALL = '全部';
  // IF-07：取值与中文标签和 src/carsell/measures.py 的 MEASURE_TYPES / MEASURE_LABELS 一致；不内置换算系数。
  var MEASURE_LABELS = Object.freeze({
    wholesale: '批发', retail: '零售', insurance: '上险',
    delivery: '交付', order: '订单', export: '出口'
  });
  var UNIT = '辆';
  var DATA_URL = 'data/carsell.sample.json';
  var SVG_NS = 'http://www.w3.org/2000/svg';

  var state = {
    category: ALL,
    maker: ALL,
    selected_model: null,
    forecast_state: 'idle',
    data_version: null
  };
  var data = null;
  var forecastReason = '';

  /* ---------------- 基础工具 ---------------- */

  function isNonNegative(v) {
    return typeof v === 'number' && isFinite(v) && v >= 0;
  }
  function isMonth(v) {
    return typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
  }
  function monthIndex(m) {
    return Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
  }
  function monthAt(index) {
    var y = Math.floor(index / 12);
    var m = index % 12 + 1;
    return y + '-' + (m < 10 ? '0' + m : String(m));
  }
  function nextMonth(m) { return monthAt(monthIndex(m) + 1); }
  function monthRange(start, end) {
    var out = [];
    var a = monthIndex(start), b = monthIndex(end);
    if (b - a > 600) { throw new Error('月份跨度过大，拒绝渲染'); }
    for (var i = a; i <= b; i++) { out.push(monthAt(i)); }
    return out;
  }
  function formatMonth(m) {
    return m.slice(0, 4) + ' 年 ' + Number(m.slice(5, 7)) + ' 月';
  }
  function formatNumber(n) {
    return Math.round(n).toLocaleString('zh-CN');
  }
  function measureLabel(measure) {
    return MEASURE_LABELS[measure] || measure;
  }

  /* ---------------- IF-02 数据加载与校验 ---------------- */

  function fail(message) { throw new Error(message); }

  function validateContract(d) {
    if (!d || typeof d !== 'object') { fail('数据契约不是有效对象'); }
    ['meta', 'categories', 'makers', 'models', 'sales', 'forecasts', 'trace'].forEach(function (k) {
      if (!d[k]) { fail('数据契约缺少 ' + k); }
    });
    var meta = d.meta;
    if (!Object.prototype.hasOwnProperty.call(MEASURE_LABELS, meta.measure_type)) {
      fail('非法 measure_type：' + meta.measure_type);
    }
    ['data_version', 'generated_at', 'source_kind', 'source_note'].forEach(function (k) {
      if (typeof meta[k] !== 'string' || !meta[k]) { fail('meta.' + k + ' 缺失'); }
    });
    if (!Array.isArray(d.categories) || d.categories.length !== 6 ||
        CATEGORY_ENUM.some(function (c) { return d.categories.indexOf(c) < 0; }) ||
        d.categories.some(function (c) { return CATEGORY_ENUM.indexOf(c) < 0; })) {
      fail('categories 必须恰为 6 类且与需求原话逐字一致');
    }
    if (!Array.isArray(d.makers) || !Array.isArray(d.models) || !Array.isArray(d.sales)) {
      fail('makers / models / sales 必须为数组');
    }
    var makerNames = {};
    d.makers.forEach(function (mk) {
      if (!mk.maker_id || !mk.name || makerNames[mk.name]) { fail('厂商条目非法或重复'); }
      makerNames[mk.name] = true;
    });
    var modelIds = {};
    d.models.forEach(function (m) {
      if (!m.model_id || modelIds[m.model_id]) { fail('车型 model_id 缺失或重复'); }
      if (!m.name) { fail('车型名称缺失'); }
      if (CATEGORY_ENUM.indexOf(m.category) < 0) { fail('6 类之外的分类值被拒绝：' + m.category); }
      if (!makerNames[m.maker]) { fail('车型厂商不在厂商清单内：' + m.maker); }
      modelIds[m.model_id] = m;
    });
    var seenFact = {};
    d.sales.forEach(function (f) {
      if (!modelIds[f.model_id]) { fail('销量事实指向未知车型'); }
      if (f.measure_type !== meta.measure_type) { fail('销量事实口径与全站口径不一致'); }
      if (!isMonth(f.month)) { fail('月份格式非法：' + f.month); }
      if (!isNonNegative(f.volume)) { fail('销量数值必须非负且有限'); }
      var key = f.model_id + '|' + f.month;
      if (seenFact[key]) { fail('重复的月度销量事实：' + key); }
      seenFact[key] = true;
    });
    ['data_version', 'method_version', 'parameters_snapshot', 'measure_type', 'generated_at'].forEach(function (k) {
      if (!d.trace[k]) { fail('trace 缺少留痕字段 ' + k); }
    });
    if (d.trace.measure_type !== meta.measure_type) { fail('trace 口径与全站口径不一致'); }

    // 有预置结果的车型必须通过 12 点契约；缺失条目留给 IF-03 呈现 insufficient。
    Object.keys(d.forecasts).forEach(function (mid) {
      if (!modelIds[mid]) { fail('预测结果指向未知车型'); }
      var check = validateForecastEntry(d, mid, d.forecasts[mid]);
      if (!check.ok) { fail(mid + '：' + check.message); }
    });
    return d;
  }

  function loadData() {
    if (typeof fetch !== 'function') {
      return Promise.reject(new Error('当前环境不支持 fetch，请通过静态文件服务访问本页。'));
    }
    return fetch(DATA_URL).then(function (res) {
      if (!res.ok) { throw new Error('数据文件不可用（HTTP ' + res.status + '）'); }
      return res.json();
    }).then(validateContract).catch(function (err) {
      throw new Error('数据加载失败：' + err.message + '。请通过静态文件服务访问本页（例如 nginx 或 python3 -m http.server）。');
    });
  }

  /* ---------------- 口径隔离（概念复用 assert_same_measure） ---------------- */

  function assertSameMeasure(facts) {
    var found = null;
    facts.forEach(function (f) {
      if (!Object.prototype.hasOwnProperty.call(MEASURE_LABELS, f.measure_type)) {
        fail('未知口径：' + f.measure_type);
      }
      if (found === null) { found = f.measure_type; }
      else if (found !== f.measure_type) { fail('跨口径混加被拒绝'); }
    });
    return found;
  }

  /* ---------------- IF-04 派生视图 ---------------- */

  function deriveCandidates(d, st) {
    return d.models.filter(function (m) {
      return (st.category === ALL || m.category === st.category) &&
             (st.maker === ALL || m.maker === st.maker);
    });
  }

  function historyPoints(d, modelId) {
    var facts = d.sales.filter(function (f) { return f.model_id === modelId; });
    if (!facts.length) { return []; }
    var byMonth = {};
    var first = null, last = null;
    facts.forEach(function (f) {
      byMonth[f.month] = f.volume;
      if (first === null || f.month < first) { first = f.month; }
      if (last === null || f.month > last) { last = f.month; }
    });
    // 连续日历序列：缺失月份以 value:null 显式标注，绝不以 0 填充。
    return monthRange(first, last).map(function (month) {
      return { month: month, value: Object.prototype.hasOwnProperty.call(byMonth, month) ? byMonth[month] : null };
    });
  }

  function deriveSalesView(d, candidates) {
    var inScope = {};
    candidates.forEach(function (m) { inScope[m.model_id] = true; });
    var facts = d.sales.filter(function (f) { return inScope[f.model_id]; });
    assertSameMeasure(facts); // 汇总前先做口径一致性校验
    var empty = {
      points: [], total: 0, average: 0, latest: null, monthsWithData: 0,
      measure: d.meta.measure_type, data_version: d.meta.data_version
    };
    if (!candidates.length || !facts.length) { return empty; }

    var span = {}, byKey = {}, globalFirst = null, globalLast = null;
    facts.forEach(function (f) {
      byKey[f.model_id + '|' + f.month] = f.volume;
      if (!span[f.model_id]) { span[f.model_id] = { first: f.month, last: f.month }; }
      if (f.month < span[f.model_id].first) { span[f.model_id].first = f.month; }
      if (f.month > span[f.model_id].last) { span[f.model_id].last = f.month; }
      if (globalFirst === null || f.month < globalFirst) { globalFirst = f.month; }
      if (globalLast === null || f.month > globalLast) { globalLast = f.month; }
    });

    var points = monthRange(globalFirst, globalLast).map(function (month) {
      var expected = 0, reported = 0, value = 0;
      candidates.forEach(function (m) {
        var s = span[m.model_id];
        if (!s || month < s.first || month > s.last) { return; } // 尚未开始/已结束的序列不算缺失
        expected++;
        var key = m.model_id + '|' + month;
        if (Object.prototype.hasOwnProperty.call(byKey, key)) { reported++; value += byKey[key]; }
      });
      return {
        month: month,
        value: reported ? value : null,
        expected: expected,
        missing: expected - reported,
        partial: expected - reported > 0
      };
    });
    var withData = points.filter(function (p) { return p.value !== null; });
    var total = withData.reduce(function (s, p) { return s + p.value; }, 0);
    return {
      points: points,
      total: total,
      average: withData.length ? total / withData.length : 0,
      latest: withData.length ? withData[withData.length - 1] : null,
      monthsWithData: withData.length,
      measure: d.meta.measure_type,
      data_version: d.meta.data_version
    };
  }

  /* ---------------- IF-03 预测适配器 ---------------- */

  function validateForecastEntry(d, modelId, entry) {
    var bad = function (message) { return { ok: false, message: message }; };
    if (!entry || typeof entry !== 'object') { return bad('预测条目缺失'); }
    if (entry.measure_type !== d.meta.measure_type) { return bad('预测口径与历史不一致'); }
    if (!Array.isArray(entry.points) || entry.points.length !== 12) { return bad('预测点数必须为 12'); }
    var hist = historyPoints(d, modelId);
    if (!hist.length) { return bad('该车无历史序列'); }
    var expected = nextMonth(hist[hist.length - 1].month);
    if (entry.points[0].month !== expected) { return bad('起算月应为 ' + expected); }
    for (var i = 0; i < 12; i++) {
      var p = entry.points[i];
      if (!p || !isMonth(p.month)) { return bad('预测月份格式非法'); }
      if (i > 0 && p.month !== nextMonth(entry.points[i - 1].month)) { return bad('预测月份不连续'); }
      if (!isNonNegative(p.value)) { return bad('预测值必须非负且有限'); }
    }
    return { ok: true, message: '' };
  }

  function getForecast(d, modelId) {
    var model = d.models.filter(function (m) { return m.model_id === modelId; })[0];
    if (!model) { return { status: 'error', reason: '车型标识无效，无法读取预测结果。' }; }
    var hist = historyPoints(d, modelId);
    var last12 = hist.slice(-12);
    if (hist.length < 12 || last12.some(function (p) { return p.value === null; })) {
      return { status: 'insufficient', reason: '历史数据不足或存在中断，无法给出可靠预测；不以 0 或均值补齐，也不输出编造数值。' };
    }
    var entry = d.forecasts[modelId];
    if (!entry) {
      return { status: 'insufficient', reason: '该车暂无预置预测结果，数据不足，不输出编造数值。' };
    }
    var check = validateForecastEntry(d, modelId, entry);
    if (!check.ok) { return { status: 'error', reason: '预测结果校验失败：' + check.message + '。' }; }
    return {
      status: 'success',
      points: entry.points.map(function (p) { return { month: p.month, value: p.value }; }),
      trace: d.trace
    };
  }

  function deriveForecastView(d, st) {
    var res = getForecast(d, st.selected_model);
    if (res.status !== 'success') { return { status: res.status, reason: res.reason }; }
    var total = res.points.reduce(function (s, p) { return s + p.value; }, 0);
    return {
      status: 'success',
      history: historyPoints(d, st.selected_model),
      points: res.points,
      total: total,
      average: total / 12,
      trace: res.trace,
      measure: d.meta.measure_type,
      data_version: d.meta.data_version
    };
  }

  // 适配器边界：推迟一个事件循环，让 loading 态可读，并预留未来异步数据源替换点。
  function forecastAdapter(modelId) {
    return new Promise(function (resolve) {
      setTimeout(function () {
        try { resolve(getForecast(data, modelId)); }
        catch (err) { resolve({ status: 'error', reason: '预测适配器异常：' + err.message }); }
      }, 0);
    });
  }

  /* ---------------- 轻量 DOM 帮助函数（不用 innerHTML） ---------------- */

  function byId(id) { return document.getElementById(id); }
  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    if (text !== undefined && text !== null) { node.textContent = String(text); }
    return node;
  }
  function svgEl(tag, attrs, text) {
    var node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    if (text !== undefined && text !== null) { node.textContent = String(text); }
    return node;
  }
  function clear(node) {
    while (node.firstChild) { node.removeChild(node.firstChild); }
  }
  function clearTable(table) {
    Array.prototype.slice.call(table.childNodes).forEach(function (node) {
      if (String(node.tagName).toUpperCase() !== 'CAPTION') { table.removeChild(node); }
    });
  }
  function closestData(node, attr) {
    while (node && node.getAttribute) {
      if (node.getAttribute(attr) !== null) { return node; }
      node = node.parentNode;
    }
    return null;
  }
  function show(node, visible) {
    if (visible) { node.removeAttribute('hidden'); }
    else { node.setAttribute('hidden', 'hidden'); }
  }

  /* ---------------- IF-05 图表与等价表格（同源数组） ---------------- */

  function niceMax(values) {
    var max = Math.max.apply(null, values.concat([1]));
    var pow = Math.pow(10, Math.floor(Math.log(max) / Math.LN10));
    var step = pow / 2;
    return Math.max(step, Math.ceil(max / step) * step) * 1.1;
  }

  function renderChart(svg, months, lines, hint, measure, version) {
    clear(svg);
    var W = 960, H = Number(svg.getAttribute('viewBox').split(' ')[3]) || 360;
    var padL = 72, padR = 26, padT = 26, padB = 56;
    var values = [];
    lines.forEach(function (line) {
      line.points.forEach(function (p) { if (p.value !== null && isFinite(p.value)) { values.push(p.value); } });
    });
    if (!values.length) { return; }
    var top = niceMax(values);
    var x = function (i) { return padL + (W - padL - padR) * (months.length < 2 ? 0 : i / (months.length - 1)); };
    var y = function (v) { return H - padB - (H - padT - padB) * (v / top); };
    var monthPos = {};
    months.forEach(function (m, i) { monthPos[m] = i; });

    [0, 0.5, 1].forEach(function (ratio) {
      var gy = y(top * ratio);
      svg.appendChild(svgEl('line', { x1: padL, y1: gy, x2: W - padR, y2: gy, 'class': 'grid-line' }));
      svg.appendChild(svgEl('text', { x: padL - 12, y: gy + 5, 'text-anchor': 'end', 'class': 'axis-label' },
        formatNumber(top * ratio)));
    });
    var labelEvery = Math.max(1, Math.ceil(months.length / 10));
    months.forEach(function (m, i) {
      if (i % labelEvery !== 0 && i !== months.length - 1) { return; }
      // 窄屏隐藏一半标注（.axis-label--dense），完整月份信息由等价表格承载
      var cls = 'axis-label' + (i % (labelEvery * 2) !== 0 ? ' axis-label--dense' : '');
      svg.appendChild(svgEl('text', {
        x: x(i), y: H - padB + 28, 'text-anchor': 'middle', 'class': cls
      }, m.slice(2).replace('-', '/')));
    });

    lines.forEach(function (line) {
      var segment = [];
      var flush = function () {
        if (segment.length > 1) {
          var d = segment.map(function (p, i) {
            return (i ? 'L' : 'M') + x(monthPos[p.month]).toFixed(1) + ' ' + y(p.value).toFixed(1);
          }).join(' ');
          svg.appendChild(svgEl('path', { d: d, 'class': 'line line--' + line.kind }));
        }
        segment = [];
      };
      line.points.forEach(function (p) {
        if (p.value === null || !isFinite(p.value)) { flush(); return; } // 缺失月不连线
        segment.push(p);
        var tip = formatMonth(p.month) + ' · ' + measureLabel(measure) + ' ' +
                  formatNumber(p.value) + ' ' + UNIT + ' · 数据版本 ' + version +
                  (p.partial ? ' · 部分车型缺失 ' + p.missing + ' 款（未以 0 填充）' : '');
        var dot = svgEl('circle', {
          cx: x(monthPos[p.month]), cy: y(p.value), r: 4.5, 'class': 'dot dot--' + line.kind
        });
        dot.appendChild(svgEl('title', {}, tip));
        dot.addEventListener('mouseenter', function () { hint.textContent = tip; });
        svg.appendChild(dot);
      });
      flush();
    });
  }

  function renderTable(table, columns, rows) {
    clearTable(table);
    var thead = el('thead');
    var hr = el('tr');
    columns.forEach(function (c) { hr.appendChild(el('th', { scope: 'col' }, c)); });
    thead.appendChild(hr);
    table.appendChild(thead);
    var tbody = el('tbody');
    rows.forEach(function (row) {
      var tr = el('tr');
      row.forEach(function (cell) { tr.appendChild(el('td', {}, cell)); });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
  }

  function renderKeyFigures(container, items) {
    clear(container);
    items.forEach(function (item) {
      var box = el('div', { 'class': 'key-figure' });
      box.appendChild(el('dt', {}, item.label));
      var dd = el('dd', {}, item.value);
      if (item.unit) { dd.appendChild(el('span', { 'class': 'unit' }, item.unit)); }
      if (item.note) { dd.appendChild(el('span', { 'class': 'key-note' }, item.note)); }
      box.appendChild(dd);
      container.appendChild(box);
    });
  }

  /* ---------------- render ---------------- */

  function isCandidate(id) {
    return deriveCandidates(data, state).some(function (m) { return m.model_id === id; });
  }

  function applyBoundaryGuard() {
    if (state.selected_model && !isCandidate(state.selected_model)) {
      state.selected_model = null;
      state.forecast_state = 'idle';
      forecastReason = '';
    }
  }

  function renderSwitch(container, values, attr, current) {
    clear(container);
    [ALL].concat(values).forEach(function (value) {
      var button = el('button', {
        type: 'button', 'class': 'switch', 'aria-pressed': value === current ? 'true' : 'false'
      }, value);
      button.setAttribute(attr, value);
      container.appendChild(button);
    });
  }

  function renderSwitches(candidates) {
    renderSwitch(byId('category-switch'), CATEGORY_ENUM, 'data-category', state.category);
    renderSwitch(byId('maker-switch'), data.makers.map(function (m) { return m.name; }), 'data-maker', state.maker);
    byId('category-summary').textContent = '当前车型分类：' + state.category + '（6 类并列标签，语义重叠待 Q2 确认）';
    byId('maker-summary').textContent = '当前汽车厂商：' + state.maker + ' · 厂商清单来自数据 · 该范围候选车型 ' + candidates.length + ' 款';
  }

  function measureNote() {
    return '口径：' + measureLabel(data.meta.measure_type) + ' · 单位：' + UNIT +
           ' · 数据版本：' + data.meta.data_version;
  }

  function renderSales(candidates) {
    var view = deriveSalesView(data, candidates);
    var scope = byId('sales-scope');
    scope.textContent = '当前范围：车型分类 ' + state.category + ' · 汽车厂商 ' + state.maker +
      ' · 候选车型 ' + candidates.length + ' 款 · ' + measureNote();
    var content = byId('sales-content');
    var emptyBox = byId('sales-empty');
    if (!view.points.length) {
      show(content, false);
      show(emptyBox, true);
      clear(emptyBox);
      emptyBox.appendChild(el('p', {}, '当前车型分类与汽车厂商的交集为空，无销量数据可展示。'));
      var clearBtn = el('button', { type: 'button', 'class': 'text-button', 'data-action': 'clear-filters' }, '清除筛选');
      emptyBox.appendChild(clearBtn);
      renderKeyFigures(byId('sales-key'), [{
        label: '当前范围销量', value: '不适用', note: '无候选车型，不做 0 填充'
      }]);
      return;
    }
    show(emptyBox, false);
    show(content, true);

    var linePoints = [{ kind: 'history', points: view.points }];
    var months = view.points.map(function (p) { return p.month; });
    renderChart(byId('sales-chart'), months, linePoints, byId('sales-hint'), view.measure, view.data_version);

    var rows = view.points.map(function (p) {
      return [formatMonth(p.month),
        p.value === null ? '缺失（未以 0 填充）' : formatNumber(p.value) + ' ' + UNIT,
        measureLabel(view.measure), UNIT,
        p.partial ? '部分车型缺失 ' + p.missing + ' 款（未以 0 填充）' : '完整'];
    });
    renderTable(byId('sales-table'), ['月份', '销量', '口径', '单位', '数据状态'], rows);

    renderKeyFigures(byId('sales-key'), [
      { label: '最新月销量', value: view.latest ? formatNumber(view.latest.value) : '不适用', unit: UNIT,
        note: view.latest && view.latest.partial ? '含缺失车型，未以 0 填充' : measureLabel(view.measure) + ' · ' + view.data_version },
      { label: '区间合计', value: formatNumber(view.total), unit: UNIT,
        note: '单一口径内汇总 · ' + view.monthsWithData + ' 个月' },
      { label: '月均销量', value: formatNumber(view.average), unit: UNIT,
        note: '仅按有数据的月份平均' }
    ]);
  }

  function renderHero(heroLine) {
    var months = heroLine[0].points.map(function (p) { return p.month; });
    renderChart(byId('hero-chart'), months, heroLine, byId('hero-hint'), data.meta.measure_type, data.meta.data_version);
    var rows = heroLine[0].points.map(function (p) {
      return [formatMonth(p.month),
        p.value === null ? '缺失（未以 0 填充）' : formatNumber(p.value) + ' ' + UNIT,
        measureLabel(data.meta.measure_type), UNIT,
        p.partial ? '部分车型缺失 ' + p.missing + ' 款（未以 0 填充）' : '完整'];
    });
    renderTable(byId('hero-table'), ['月份', '销量', '口径', '单位', '数据状态'], rows);
    byId('hero-note').textContent = data.meta.source_note;
  }

  function renderModelPicker(candidates) {
    var picker = byId('model-picker');
    clear(picker);
    if (!candidates.length) {
      picker.appendChild(el('p', { 'class': 'note' }, '当前筛选没有候选车型，请在上方清除筛选。'));
      return;
    }
    candidates.forEach(function (m) {
      var wrap = el('div', { 'class': 'model-choice' });
      var input = el('input', {
        type: 'radio', name: 'selected-model', id: 'choice-' + m.model_id, value: m.model_id
      });
      if (state.selected_model === m.model_id) { input.setAttribute('checked', 'checked'); }
      var label = el('label', { 'for': 'choice-' + m.model_id });
      label.appendChild(document.createTextNode(m.name));
      label.appendChild(el('span', { 'class': 'choice-note' }, m.category + ' · ' + m.maker));
      wrap.appendChild(input);
      wrap.appendChild(label);
      picker.appendChild(wrap);
    });
  }

  function renderForecast() {
    var status = byId('forecast-status');
    var body = byId('forecast-body');
    clear(status);
    var model = data.models.filter(function (m) { return m.model_id === state.selected_model; })[0];
    var name = model ? model.name : '';

    if (state.forecast_state === 'idle') {
      status.appendChild(el('p', {}, '尚未选择车型。选 1 款车后将就地显示未来 12 个月的月度预测。'));
      show(body, false);
      return;
    }
    if (state.forecast_state === 'loading') {
      status.appendChild(el('p', {}, '正在读取「' + name + '」的 12 个月预测结果……'));
      show(body, false);
      return;
    }
    if (state.forecast_state === 'insufficient') {
      status.appendChild(el('p', {}, forecastReason || '数据不足，无法给出可靠预测。'));
      show(body, false);
      return;
    }
    if (state.forecast_state === 'error') {
      status.appendChild(el('p', {}, forecastReason || '预测结果不可用，未展示任何数值。'));
      status.appendChild(el('button', { type: 'button', 'class': 'text-button', 'data-action': 'retry' }, '重试'));
      show(body, false);
      return;
    }

    var view = deriveForecastView(data, state);
    if (view.status !== 'success') {
      status.appendChild(el('p', {}, view.reason || '预测结果校验未通过，未展示任何数值。'));
      status.appendChild(el('button', { type: 'button', 'class': 'text-button', 'data-action': 'retry' }, '重试'));
      show(body, false);
      return;
    }
    status.appendChild(el('p', {}, '已显示「' + name + '」的未来 12 个月预测，共 12 个月度点。'));
    show(body, true);

    // 虚线段从历史最后一个点起笔，形成同坐标系衔接；不把预测画成已发生历史。
    var lastHistory = view.history[view.history.length - 1];
    var forecastLine = [{ month: lastHistory.month, value: lastHistory.value }].concat(view.points);
    var months = view.history.map(function (p) { return p.month; }).concat(view.points.map(function (p) { return p.month; }));
    renderChart(byId('forecast-chart'), months, [
      { kind: 'history', points: view.history },
      { kind: 'forecast', points: forecastLine }
    ], byId('forecast-hint'), view.measure, view.data_version);

    var rows = view.history.map(function (p) {
      return ['历史', formatMonth(p.month),
        p.value === null ? '缺失（未以 0 填充）' : formatNumber(p.value) + ' ' + UNIT,
        measureLabel(view.measure), UNIT, p.value === null ? '缺失' : '完整'];
    }).concat(view.points.map(function (p) {
      return ['预测', formatMonth(p.month), formatNumber(p.value) + ' ' + UNIT,
        measureLabel(view.measure), UNIT, '预测点'];
    }));
    renderTable(byId('forecast-table'), ['类型', '月份', '销量', '口径', '单位', '数据状态'], rows);

    renderKeyFigures(byId('forecast-key'), [
      { label: '12 个月预测合计', value: formatNumber(view.total), unit: UNIT,
        note: measureLabel(view.measure) + ' · 口径内计算 · ' + view.data_version },
      { label: '12 个月月均', value: formatNumber(view.average), unit: UNIT,
        note: '由同一 12 个预测点计算' },
      { label: '预测点数', value: String(view.points.length), unit: '个',
        note: view.points[0].month + ' 至 ' + view.points[11].month }
    ]);

    var trace = byId('forecast-trace');
    clear(trace);
    var traceItems = [
      ['数据版本', view.trace.data_version],
      ['方法 / 模型版本', view.trace.method_version],
      ['参数快照', view.trace.parameters_snapshot],
      ['口径与单位', measureLabel(view.trace.measure_type) + ' · ' + UNIT],
      ['生成时间', view.trace.generated_at]
    ];
    traceItems.forEach(function (item) {
      trace.appendChild(el('dt', {}, item[0]));
      trace.appendChild(el('dd', {}, item[1]));
    });
  }

  function renderFooter() {
    byId('footer-source').textContent = data.meta.source_kind === 'sample'
      ? '样例数据（非真实市场统计） · ' + data.meta.source_note
      : data.meta.source_note;
    byId('footer-measure').textContent = measureLabel(data.meta.measure_type);
    byId('footer-version').textContent = data.meta.data_version + '（生成于 ' + data.meta.generated_at + '）';
    byId('sample-badge').textContent = data.meta.source_kind === 'sample'
      ? '样例数据 · 非真实市场统计 · 数据版本 ' + data.meta.data_version
      : '数据版本 ' + data.meta.data_version;
  }

  function render() {
    applyBoundaryGuard();
    var candidates = deriveCandidates(data, state);
    renderSwitches(candidates);
    // 首屏主视觉使用「全部」范围的同源数据，不受筛选影响；S3 图表随筛选变化。
    var heroLine = [{ kind: 'hero', points: deriveSalesView(data, data.models).points }];
    renderSales(candidates);
    renderHero(heroLine);
    renderModelPicker(candidates);
    renderForecast();
    renderFooter();
  }

  /* ---------------- 事件委托（IX 联动） ---------------- */

  function onModelSelect(id) {
    if (!isCandidate(id)) { return; }
    state.selected_model = id;
    state.forecast_state = 'loading';
    forecastReason = '';
    render();
    forecastAdapter(id).then(function (res) {
      if (state.selected_model !== id) { return; } // 过期结果丢弃
      state.forecast_state = res.status;
      forecastReason = res.reason || '';
      render();
    });
  }

  function bindEvents() {
    byId('category-switch').addEventListener('click', function (e) {
      var node = closestData(e.target, 'data-category');
      if (!node) { return; }
      var value = node.getAttribute('data-category');
      if (value !== ALL && CATEGORY_ENUM.indexOf(value) < 0) { return; } // E5 非法值拒绝
      state.category = value;
      applyBoundaryGuard();
      render();
    });
    byId('maker-switch').addEventListener('click', function (e) {
      var node = closestData(e.target, 'data-maker');
      if (!node) { return; }
      var value = node.getAttribute('data-maker');
      var legal = [ALL].concat(data.makers.map(function (m) { return m.name; }));
      if (legal.indexOf(value) < 0) { return; }
      state.maker = value;
      applyBoundaryGuard();
      render();
    });
    byId('model-picker').addEventListener('change', function (e) {
      var node = e.target;
      if (!node.getAttribute || node.getAttribute('name') !== 'selected-model') { return; }
      onModelSelect(node.value);
    });
    byId('sales-empty').addEventListener('click', function (e) {
      if (!closestData(e.target, 'data-action')) { return; }
      state.category = ALL;
      state.maker = ALL;
      applyBoundaryGuard();
      render();
    });
    byId('forecast-status').addEventListener('click', function (e) {
      var node = closestData(e.target, 'data-action');
      if (!node || node.getAttribute('data-action') !== 'retry') { return; }
      if (state.selected_model) { onModelSelect(state.selected_model); }
    });
  }

  function showFatal(err) {
    var message = '数据不可用：' + err.message;
    var box = byId('forecast-status');
    clear(box);
    box.appendChild(el('p', {}, message));
    show(byId('forecast-body'), false);
    var emptyBox = byId('sales-empty');
    clear(emptyBox);
    emptyBox.appendChild(el('p', {}, message));
    show(emptyBox, true);
    show(byId('sales-content'), false);
    byId('hero-note').textContent = message;
  }

  function mount(contract) {
    data = validateContract(contract);
    state.data_version = data.meta.data_version;
    bindEvents();
    render();
    return data;
  }

  function bootstrap() {
    loadData().then(mount).catch(showFatal);
  }

  // 只读的验证/适配面：不引入依赖，不影响页面行为。
  globalThis.CarsellReport = Object.freeze({
    CATEGORY_ENUM: CATEGORY_ENUM, MEASURE_LABELS: MEASURE_LABELS, UNIT: UNIT, ALL: ALL, DATA_URL: DATA_URL,
    state: state,
    validateContract: validateContract, loadData: loadData, assertSameMeasure: assertSameMeasure,
    deriveCandidates: deriveCandidates, deriveSalesView: deriveSalesView, historyPoints: historyPoints,
    validateForecastEntry: validateForecastEntry, getForecast: getForecast, deriveForecastView: deriveForecastView,
    monthRange: monthRange, nextMonth: nextMonth, formatMonth: formatMonth, measureLabel: measureLabel,
    mount: mount, render: render, bootstrap: bootstrap
  });

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('DOMContentLoaded', bootstrap);
  }
}());
