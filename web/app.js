/* 汽车销量报告 · 单页只读前端
 * - 数据来源：随站点提供的静态文件 data/site-data.json（构建期可整份替换为离线夹具）。
 * - 预测能力：读取离线预生成结果记录 → 只读校验 → 渲染；无运行时接口、无算法调用。
 * - 口径命名与 carsell/src/carsell/measures.py 的 MEASURE_TYPES / MEASURE_LABELS 对齐。
 */
(function () {
  'use strict';

  var MEASURE_TYPES = ['wholesale', 'retail', 'insurance', 'delivery', 'order', 'export'];
  var MEASURE_LABELS = {
    wholesale: '批发', retail: '零售', insurance: '上险',
    delivery: '交付', order: '订单', export: '出口'
  };
  var FIXED_CATEGORIES = ['乘用车', 'SUV', 'MPV', '双门轿跑', '房车', '越野车'];
  var FORECAST_MONTHS = 12;

  function MeasureError(message) { this.name = 'MeasureError'; this.message = message; }
  MeasureError.prototype = Object.create(Error.prototype);

  // 与 measures.validate_measure / assert_same_measure 同语义（只读校验，不汇总跨口径数据）。
  function validateMeasure(value) {
    if (typeof value !== 'string') throw new MeasureError('measure_type 必须是字符串');
    var normalized = value.trim().toLowerCase();
    if (MEASURE_TYPES.indexOf(normalized) === -1) throw new MeasureError('未知口径：' + value);
    return normalized;
  }

  function assertSameMeasure(items) {
    var found = null;
    for (var i = 0; i < items.length; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(items[i], 'measure_type')) {
        throw new MeasureError('缺少 measure_type');
      }
      var value = validateMeasure(items[i].measure_type);
      if (found === null) found = value;
      else if (value !== found) throw new MeasureError('跨口径混加被拒绝：' + found + ' / ' + value);
    }
    return found;
  }

  function parseMonth(month) {
    if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
    var year = Number(month.slice(0, 4));
    var mon = Number(month.slice(5, 7));
    return { year: year, month: mon, index: year * 12 + mon };
  }

  function monthAt(index) {
    var year = Math.floor((index - 1) / 12);
    var mon = ((index - 1) % 12) + 1;
    return year + '-' + (mon < 10 ? '0' + mon : String(mon));
  }

  function nextMonth(month) {
    var parsed = parseMonth(month);
    return parsed ? monthAt(parsed.index + 1) : null;
  }

  function monthSequence(start, count) {
    var out = [];
    var cursor = start;
    for (var i = 0; i < count; i += 1) { out.push(cursor); cursor = nextMonth(cursor); }
    return out;
  }

  function esc(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function formatNumber(value) {
    return Number(value).toLocaleString('zh-CN', { maximumFractionDigits: 2 });
  }

  function label(data) {
    var raw = data && data.meta ? data.meta.measure_type : '';
    var measure = raw;
    try { measure = validateMeasure(raw); }
    catch (err) { measure = String(raw === undefined || raw === null ? '' : raw); }
    return (MEASURE_LABELS[measure] || '未知口径') + (measure ? '（' + measure + '）' : '');
  }

  function checkDatasetShape(data) {
    if (!data || !data.meta || !Array.isArray(data.categories) || !Array.isArray(data.makers) ||
        !Array.isArray(data.models) || !Array.isArray(data.sales) || !data.forecasts ||
        typeof data.forecasts !== 'object') {
      return '静态数据结构不完整';
    }
    var names = data.categories.map(function (c) { return c.name; });
    if (names.length !== FIXED_CATEGORIES.length ||
        names.some(function (name, i) { return name !== FIXED_CATEGORIES[i]; })) {
      return '车型分类必须为固定的六类且顺序不变';
    }
    var categoryIds = {};
    for (var c = 0; c < data.categories.length; c += 1) {
      var id = data.categories[c].id;
      if (!id || categoryIds[id]) return '车型分类标识缺失或重复';
      categoryIds[id] = true;
    }
    // IF-01 必填元信息：缺失时以明确原因拒绝，不在页面渲染空值或泛化错误。
    var required = ['unit', 'data_version', 'source', 'license_notice'];
    for (var r = 0; r < required.length; r += 1) {
      if (typeof data.meta[required[r]] !== 'string' || !data.meta[required[r]].trim()) {
        return '元信息缺少必填字段：' + required[r];
      }
    }
    if (!data.meta.time_range || typeof data.meta.time_range.start !== 'string' ||
        typeof data.meta.time_range.end !== 'string') return '元信息时间范围不合法';
    try { validateMeasure(data.meta.measure_type); }
    catch (err) { return '数据口径不合法：' + err.message; }
    if (!parseMonth(data.meta.data_cutoff_month)) return '数据截止月不合法';
    var makerIds = {};
    for (var k = 0; k < data.makers.length; k += 1) {
      var makerId = data.makers[k].maker_id;
      if (!makerId || makerIds[makerId]) return '厂商标识缺失或重复';
      makerIds[makerId] = true;
    }
    var ids = {};
    for (var i = 0; i < data.models.length; i += 1) {
      var model = data.models[i];
      if (!model.model_id || ids[model.model_id]) return '车型标识缺失或重复';
      ids[model.model_id] = true;
      if (!categoryIds[model.category]) return '车型分类归属不合法';
      if (!makerIds[model.maker_id]) return '车型厂商归属不合法';
    }
    for (var s = 0; s < data.sales.length; s += 1) {
      if (!ids[data.sales[s].model_id]) return '销量记录车型归属不合法';
    }
    for (var key in data.forecasts) {
      if (Object.prototype.hasOwnProperty.call(data.forecasts, key) && !ids[key]) {
        return '预测记录车型归属不合法：' + key;
      }
    }
    return null;
  }

  // IF-01 只读校验链：口径合法 → 口径一致 → 唯一键/非负/连续/截止月 → 才允许展示。
  function validateHistory(data, modelId) {
    var shapeError = checkDatasetShape(data);
    if (shapeError) return { ok: false, kind: 'validation_failed', reason: shapeError, rows: [] };
    var meta = data.meta;
    var measure = validateMeasure(meta.measure_type);
    var cutoff = parseMonth(meta.data_cutoff_month);
    var rows = data.sales.filter(function (r) { return r.model_id === modelId; });
    if (!rows.length) {
      return { ok: false, kind: 'insufficient_data', reason: '该车无销量序列。', rows: [] };
    }
    try { assertSameMeasure(rows); }
    catch (err) {
      return { ok: false, kind: 'validation_failed', reason: '销量序列口径不一致：' + err.message, rows: [] };
    }
    var seen = {};
    for (var i = 0; i < rows.length; i += 1) {
      var row = rows[i];
      var month = parseMonth(row.month);
      if (!month || month.index > cutoff.index) {
        return { ok: false, kind: 'validation_failed', reason: '销量月份不合法或超出数据截止月。', rows: [] };
      }
      var rowMeasure;
      try { rowMeasure = validateMeasure(row.measure_type); }
      catch (err) {
        return { ok: false, kind: 'validation_failed', reason: '销量记录口径不合法：' + err.message, rows: [] };
      }
      if (rowMeasure !== measure || row.unit !== meta.unit) {
        return { ok: false, kind: 'validation_failed', reason: '销量记录的口径或单位与数据集元信息不一致。', rows: [] };
      }
      if (typeof row.volume !== 'number' || !isFinite(row.volume) || row.volume < 0) {
        return { ok: false, kind: 'validation_failed', reason: '销量数值缺失或为负。', rows: [] };
      }
      var key = row.model_id + '|' + row.month + '|' + row.measure_type;
      if (seen[key]) {
        return { ok: false, kind: 'validation_failed', reason: '销量记录主键重复。', rows: [] };
      }
      seen[key] = true;
    }
    rows = rows.slice().sort(function (a, b) { return parseMonth(a.month).index - parseMonth(b.month).index; });
    for (var j = 1; j < rows.length; j += 1) {
      if (parseMonth(rows[j].month).index !== parseMonth(rows[j - 1].month).index + 1) {
        return { ok: false, kind: 'validation_failed', reason: '销量月份不连续，缺失月份未作填充。', rows: [] };
      }
    }
    // 图的 x 轴按序列索引定位：历史末月必须等于截止月，否则月份缺口会被画成连续折线。
    if (parseMonth(rows[rows.length - 1].month).index !== cutoff.index) {
      return { ok: false, kind: 'validation_failed',
        reason: '销量历史末月与数据截止月不一致，图中不得把月份缺口画成连续序列。', rows: [] };
    }
    return { ok: true, kind: 'ready', reason: '', rows: rows };
  }

  function validateForecastRows(data, modelId, historyRows) {
    var meta = data.meta;
    var measure = validateMeasure(meta.measure_type);
    var record = data.forecasts[modelId];
    if (!record) return { status: 'validation_failed', reason: '缺少该车的离线结果记录。', rows: [] };
    if (record.status === 'insufficient_data') {
      return { status: 'insufficient_data', reason: record.reason || '历史数据不足。', rows: [] };
    }
    if (record.status === 'validation_failed') {
      return { status: 'validation_failed', reason: record.reason || '离线结果记录未通过校验。', rows: [] };
    }
    if (record.status !== 'ready') {
      return { status: 'validation_failed', reason: '离线结果记录状态未识别。', rows: [] };
    }
    if (!historyRows.length) {
      return { status: 'insufficient_data', reason: '该车无同口径历史销量序列。', rows: [] };
    }
    if (record.data_version !== meta.data_version) {
      return { status: 'validation_failed', reason: '结果记录的数据版本与当前数据集版本不一致。', rows: [] };
    }
    var rows = record.rows;
    if (!Array.isArray(rows) || rows.length !== FORECAST_MONTHS) {
      return { status: 'validation_failed', reason: '结果条数不符合连续十二期要求。', rows: [] };
    }
    var expected = monthSequence(nextMonth(meta.data_cutoff_month), FORECAST_MONTHS);
    for (var i = 0; i < rows.length; i += 1) {
      var row = rows[i];
      if (row.month !== expected[i]) {
        return { status: 'validation_failed', reason: '结果月份不连续或起点不是数据截止月的下一个月。', rows: [] };
      }
      // 结果行字段类型/缺失/未知值统一归一为显式失败态，不抛异常到 UI 状态机之外。
      var rowMeasure;
      try { rowMeasure = validateMeasure(row.measure_type); }
      catch (err) {
        return { status: 'validation_failed',
          reason: '结果第 ' + (i + 1) + ' 行口径不合法：' + err.message, rows: [] };
      }
      if (rowMeasure !== measure || row.unit !== meta.unit) {
        return { status: 'validation_failed', reason: '结果口径或单位与历史序列不一致。', rows: [] };
      }
      if (typeof row.point !== 'number' || !isFinite(row.point) || row.point < 0) {
        return { status: 'validation_failed', reason: '点预测值缺失或为负。', rows: [] };
      }
      // IX-15 条件项：仅当离线记录提供区间时校验非负与包含点预测。
      if (row.lower !== undefined || row.upper !== undefined) {
        if (typeof row.lower !== 'number' || typeof row.upper !== 'number' ||
            !isFinite(row.lower) || !isFinite(row.upper) || row.lower < 0 ||
            row.lower > row.point || row.point > row.upper) {
          return { status: 'validation_failed', reason: '预测区间不合格（需非负且包含点预测）。', rows: [] };
        }
      }
    }
    return { status: 'ready', reason: '', rows: rows, record: record };
  }

  // 核心：取离线记录 → 只读校验 → 状态机结果；不计算、不发请求、不写回。
  function evaluateForecast(data, modelId) {
    // 兜底：任何未预期的校验异常都归一为显式失败原因，不得让加载态永久停留。
    try {
      var history = validateHistory(data, modelId);
      if (!history.ok) {
        return { status: history.kind, reason: history.reason, rows: [], historyRows: [] };
      }
      var result = validateForecastRows(data, modelId, history.rows);
      result.historyRows = history.rows;
      return result;
    } catch (err) {
      return { status: 'validation_failed',
        reason: '离线结果未通过只读校验：' + (err && err.message ? err.message : '未知错误'),
        rows: [], historyRows: [] };
    }
  }

  var contract = {
    MEASURE_TYPES: MEASURE_TYPES, MEASURE_LABELS: MEASURE_LABELS,
    FIXED_CATEGORIES: FIXED_CATEGORIES, FORECAST_MONTHS: FORECAST_MONTHS,
    validateMeasure: validateMeasure, assertSameMeasure: assertSameMeasure,
    parseMonth: parseMonth, nextMonth: nextMonth, monthSequence: monthSequence,
    checkDatasetShape: checkDatasetShape, validateHistory: validateHistory,
    validateForecastRows: validateForecastRows, evaluateForecast: evaluateForecast
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = contract;
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  var state = {
    data: null,
    loadError: '',
    selectedModelId: null,
    expandedGroupId: null,
    forecastStatus: 'idle',
    forecastRows: [],
    forecastReason: '',
    forecastRecord: null,
    forecastRequestId: 0
  };

  function byId(id) { return document.getElementById(id); }

  function findModel(modelId) {
    if (!state.data) return null;
    return state.data.models.find(function (m) { return m.model_id === modelId; }) || null;
  }

  function nameOf(list, key, value, field) {
    var found = list.find(function (item) { return item[key] === value; });
    return found ? found[field] : '未知';
  }

  // textContent 赋值属于 DOM 变更，可能重复触发 role="status" 播报；仅在文本变化时写入。
  function setText(element, text) {
    var value = text || '';
    if (element.textContent !== value) element.textContent = value;
  }
  function statusText(selector, text) { setText(byId(selector), text); }

  function renderGroups(containerId, items, kind, idField, nameField) {
    var panelId = kind === 'cat' ? 'category-panel' : 'maker-panel';
    byId(containerId).innerHTML = items.map(function (item) {
      var groupId = kind + ':' + item[idField];
      var open = state.expandedGroupId === groupId;
      return '<button type="button" class="group-card" data-focus-key="group:' + esc(groupId) +
        '" data-group-id="' + esc(groupId) + '" aria-controls="' + panelId +
        '" aria-expanded="' + (open ? 'true' : 'false') + '"><span>' + esc(item[nameField]) +
        '</span><span class="hint">' + (open ? '已展开，点选收起' : '点选展开车型') + '</span></button>';
    }).join('');
  }

  function renderPanel(kind, panelId, statusId, label) {
    var panel = byId(panelId);
    var groupId = state.expandedGroupId;
    if (!state.data || !groupId || groupId.indexOf(kind + ':') !== 0) {
      panel.innerHTML = '<p class="panel-note">点选上方卡片后，车型在此就地展开。</p>';
      statusText(statusId, '');
      return;
    }
    var key = groupId.slice(kind.length + 1);
    var models = state.data.models.filter(function (m) {
      return kind === 'cat' ? m.category === key : m.maker_id === key;
    });
    if (!models.length) {
      panel.innerHTML = '<p class="panel-note">该组暂无车型。</p>';
      statusText(statusId, '已展开「' + label + '」，暂无车型。');
      return;
    }
    panel.innerHTML = '<ul class="model-grid">' + models.map(function (m) {
      var selected = state.selectedModelId === m.model_id;
      var catName = nameOf(state.data.categories, 'id', m.category, 'name');
      var makerName = nameOf(state.data.makers, 'maker_id', m.maker_id, 'name');
      return '<li><button type="button" class="model-card" data-focus-key="model:' + esc(m.model_id) +
        '" data-model-id="' + esc(m.model_id) + '" aria-pressed="' + (selected ? 'true' : 'false') +
        '"><span>' + esc(m.name) + '</span><span class="hint">所属厂商：' + esc(makerName) +
        ' · 分类：' + esc(catName) + '</span><span class="marker">' +
        (selected ? '已选中' : '未选中') + '</span></button></li>';
    }).join('') + '</ul>';
    statusText(statusId, '已展开「' + label + '」，显示 ' + models.length + ' 款车型。');
  }

  function metaList(data, extra) {
    var meta = data.meta;
    var range = meta.time_range ? meta.time_range.start + ' 至 ' + meta.time_range.end : '随数据标注';
    var entries = [
      ['销量口径', label(data)], ['单位', meta.unit], ['时间范围', range],
      ['数据截止月', meta.data_cutoff_month], ['数据版本', meta.data_version],
      ['数据更新时间', meta.updated_at || '随数据标注']
    ].concat(extra || []);
    return '<dl class="meta-list">' + entries.map(function (entry) {
      return '<div><dt>' + esc(entry[0]) + '</dt><dd>' + esc(entry[1]) + '</dd></div>';
    }).join('') + '</dl>';
  }

  // 图形与数值表成对实现；不依赖悬停，历史实线、预测虚线、截止月分界均有文字线索。
  function buildChart(prefix, title, description, historyRows, forecastRows, cutoffMonth) {
    var width = 720, height = 300;
    var padL = 62, padR = 18, padT = 52, padB = 48;
    var points = historyRows.map(function (r) { return { month: r.month, value: r.volume }; })
      .concat((forecastRows || []).map(function (r) { return { month: r.month, value: r.point }; }));
    var values = points.map(function (p) { return p.value; });
    var max = Math.max.apply(null, values.concat([1])) * 1.12;
    var n = points.length;
    var x = function (i) { return padL + (n <= 1 ? 0 : (width - padL - padR) * i / (n - 1)); };
    var y = function (v) { return padT + (height - padT - padB) * (1 - v / max); };
    var svg = [];
    svg.push('<svg class="chart" viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-labelledby="' +
      prefix + '-title" aria-describedby="' + prefix + '-desc" focusable="false">');
    svg.push('<title id="' + prefix + '-title">' + esc(title) + '</title>');
    svg.push('<desc id="' + prefix + '-desc">' + esc(description) + '</desc>');
    svg.push('<text class="legend-label" x="' + padL + '" y="18">实线：历史实际' +
      (forecastRows && forecastRows.length ? '　虚线：预测' : '') + '</text>');
    for (var g = 0; g <= 3; g += 1) {
      var value = max * (3 - g) / 3;
      var gy = y(value);
      svg.push('<line class="grid-line" x1="' + padL + '" y1="' + gy + '" x2="' + (width - padR) + '" y2="' + gy + '"/>');
      svg.push('<text x="' + (padL - 8) + '" y="' + (gy + 4) + '" text-anchor="end">' + esc(formatNumber(Math.round(value))) + '</text>');
    }
    var step = Math.max(1, Math.ceil(n / 6));
    for (var i = 0; i < n; i += 1) {
      if (i % step !== 0 && i !== n - 1) continue;
      var anchor = i === 0 ? 'start' : (i === n - 1 ? 'end' : 'middle');
      svg.push('<text x="' + x(i) + '" y="' + (height - padB + 22) + '" text-anchor="' + anchor + '">' +
        esc(points[i].month) + '</text>');
    }
    var boundary = historyRows.length - 1;
    if (boundary >= 0 && boundary < n) {
      var bx = x(boundary);
      svg.push('<line class="cutoff-line" x1="' + bx + '" y1="' + padT + '" x2="' + bx + '" y2="' + (height - padB) + '"/>');
      var labelX = Math.min(width - padR, Math.max(padL + 40, bx));
      var labelAnchor = labelX >= width - padR - 1 ? 'end' :
        (labelX <= padL + 41 ? 'start' : 'middle');
      svg.push('<text x="' + labelX + '" y="38" text-anchor="' + labelAnchor + '">截止月 ' +
        esc(cutoffMonth) + '</text>');
    }
    // x() 按全序列索引归一化：切片必须用全局偏移，预测虚线才是同图延伸而非覆盖历史区间。
    var toPoints = function (list, offset) {
      var base = offset || 0;
      return list.map(function (p, idx) { return x(base + idx) + ',' + y(p.value); }).join(' ');
    };
    svg.push('<polyline class="history-line" points="' +
      toPoints(points.slice(0, historyRows.length), 0) + '"/>');
    if (forecastRows && forecastRows.length) {
      svg.push('<polyline class="forecast-line" points="' +
        toPoints(points.slice(historyRows.length - 1), historyRows.length - 1) + '"/>');
    }
    svg.push('</svg>');
    return svg.join('');
  }

  function historyTable(rows, data) {
    return '<div class="table-wrap"><table><caption>历史实际 · 月度销量（' + esc(data.meta.unit) + '）</caption>' +
      '<thead><tr><th scope="col">月份</th><th scope="col">历史实际销量（' + esc(data.meta.unit) +
      '）</th><th scope="col">口径</th><th scope="col">单位</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td>' + esc(r.month) + '</td><td>' + esc(formatNumber(r.volume)) + '</td><td>' +
          esc(label(data)) + '</td><td>' + esc(r.unit) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function renderSales() {
    var body = byId('sales-body');
    var model = findModel(state.selectedModelId);
    if (!model) {
      body.innerHTML = '<p class="empty-state">请先选择一款车：在「车型分类」或「厂商分类」中点选一款车型。</p>';
      statusText('sales-status', '');
      return;
    }
    var history = validateHistory(state.data, model.model_id);
    if (!history.ok) {
      body.innerHTML = '<p class="notice">暂无数据：' + esc(history.reason) + '</p>';
      statusText('sales-status', '销量数据不可用，未展示数值。');
      return;
    }
    var rows = history.rows;
    body.innerHTML = metaList(state.data) +
      '<figure><figcaption>历史月度销量时间序列</figcaption>' +
      buildChart('hist-chart', model.name + ' 历史月度销量时间序列',
        '按月的销量折线图；每个月份与数值见紧随其后的历史实际数值表。',
        rows, [], state.data.meta.data_cutoff_month) +
      '<p class="chart-note">实线为历史实际；竖虚线为数据截止月 ' + esc(state.data.meta.data_cutoff_month) +
      ' 的分界。图中数值可由下方数值表完整读取，无需悬停。</p></figure>' +
      historyTable(rows, state.data);
    statusText('sales-status', '已展示「' + model.name + '」的历史销量图与数值表。');
  }

  function forecastTable(rows, data) {
    return '<div class="table-wrap"><table><caption>预测 · 未来 12 个月（共 ' + rows.length + ' 行）</caption>' +
      '<thead><tr><th scope="col">月份</th><th scope="col">点预测值（' + esc(data.meta.unit) +
      '）</th><th scope="col">口径</th><th scope="col">单位</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td>' + esc(r.month) + '</td><td>' + esc(formatNumber(r.point)) + '</td><td>' +
          esc(label(data)) + '</td><td>' + esc(r.unit) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function renderForecast() {
    var body = byId('forecast-body');
    var button = byId('forecast-button');
    var model = findModel(state.selectedModelId);
    // 加载态用 aria-disabled + 事件忽略（不真正 disabled），避免键盘焦点丢失（AX-04、IX-08）。
    button.disabled = !model;
    button.setAttribute('aria-disabled', state.forecastStatus === 'loading' ? 'true' : 'false');
    body.removeAttribute('aria-busy');
    if (!model) {
      body.innerHTML = '<p class="empty-state">请先选择一款车，再发起预测。</p>';
      statusText('forecast-status', '');
      return;
    }
    if (state.forecastStatus === 'idle') {
      body.innerHTML = '<p class="empty-state">已选择「' + esc(model.name) +
        '」。点击「预测未来 12 个月」查看该车随站点提供的离线预测结果。</p>';
      statusText('forecast-status', '待发起预测。');
      return;
    }
    if (state.forecastStatus === 'loading') {
      body.setAttribute('aria-busy', 'true');
      body.innerHTML = '<p class="empty-state">正在校验并准备结果…</p>';
      statusText('forecast-status', '预测中：正在读取并校验离线结果记录。');
      return;
    }
    if (state.forecastStatus !== 'ready') {
      var heading = state.forecastStatus === 'insufficient_data' ? '数据不足，无法预测' : '校验失败';
      body.innerHTML = '<p class="notice"><strong>' + heading + '</strong>：' + esc(state.forecastReason) +
        ' 本状态不输出任何预测数值。</p>';
      statusText('forecast-status', heading + '，未输出任何数字。');
      return;
    }
    var history = validateHistory(state.data, model.model_id);
    if (!history.ok) {
      body.innerHTML = '<p class="notice">校验失败：历史数据不可用。</p>';
      statusText('forecast-status', '校验失败，未输出任何数字。');
      return;
    }
    var record = state.forecastRecord || {};
    var assumptions = [
      '数据截止月：' + state.data.meta.data_cutoff_month,
      '数据版本：' + state.data.meta.data_version,
      '结果生成时间：' + (record.generated_at || '随结果记录标注'),
      '口径与单位：' + label(state.data) + ' / ' + state.data.meta.unit,
      '方法与假设：' + (record.method_assumptions || state.data.meta.method_assumptions || '随结果记录标注'),
      '预测 ≠ 目标：预测不是已发生销量，也不作为销量承诺或考核目标。',
      '可复现性：结果为离线预生成记录；同一车型、同一数据版本与同口径历史序列重复发起，结果记录一致。'
    ];
    var demoNote = state.data.meta.demo
      ? '<p class="chart-note">【演示数据】本页数值为示意夹具，非真实销量数据。</p>' : '';
    body.innerHTML = metaList(state.data, [['结果生成时间', record.generated_at || '随结果记录标注']]) +
      '<figure><figcaption>历史实际与预测 · 同一时间序列图延伸</figcaption>' +
      buildChart('forecast-chart', model.name + ' 历史实际与未来 12 个月预测',
        '实线为历史实际，虚线为预测；数据截止月为分界。历史数值见「销量数据」数值表，预测数值见本区 12 行数值表。',
        history.rows, state.forecastRows, state.data.meta.data_cutoff_month) +
      '<p class="chart-note">竖虚线标出数据截止月 ' + esc(state.data.meta.data_cutoff_month) +
      '；实线为历史实际，虚线为预测。图中数值可由数值表完整读取，无需悬停。</p></figure>' +
      '<div class="result-group"><h3>预测结果（12 行）</h3>' + demoNote +
      forecastTable(state.forecastRows, state.data) +
      '<ul class="assumptions">' + assumptions.map(function (text) {
        return '<li>' + esc(text) + '</li>';
      }).join('') + '</ul></div>';
    statusText('forecast-status', '结果就绪：已展示「' + model.name + '」的 12 条预测结果。');
  }

  function render() {
    var active = document.activeElement;
    var focusKey = active && active.dataset ? active.dataset.focusKey : null;
    if (!state.data) {
      setText(byId('data-note'), state.loadError || '数据说明加载中。');
      byId('category-groups').innerHTML = '';
      byId('maker-groups').innerHTML = '';
      byId('category-panel').innerHTML = '';
      byId('maker-panel').innerHTML = '';
      byId('sales-body').innerHTML = '<p class="empty-state">静态数据不可用，页面不展示任何销量或预测数值。</p>';
      byId('forecast-body').innerHTML = '<p class="empty-state">静态数据不可用，无法发起预测。</p>';
      byId('forecast-button').disabled = true;
      setText(byId('footer-meta'), '数据来源、口径、版本与素材许可说明随静态数据加载。');
      return;
    }
    var model = findModel(state.selectedModelId);
    var selectedText = model ? '当前选中：' + model.name : '当前选中：尚未选择';
    setText(byId('sales-selected'), selectedText);
    setText(byId('forecast-selected'), selectedText);
    var demo = state.data.meta.demo ? '【演示数据】' : '';
    setText(byId('data-note'), demo + '数据版本 ' + state.data.meta.data_version +
      ' · 口径 ' + label(state.data) + ' · 数据截止月 ' + state.data.meta.data_cutoff_month +
      '。' + state.data.meta.source);
    setText(byId('footer-meta'), '数据来源：' + state.data.meta.source +
      ' 口径说明：' + label(state.data) + ' / ' + state.data.meta.unit +
      '。数据版本：' + state.data.meta.data_version + '，更新时间：' +
      (state.data.meta.updated_at || '随数据标注') + '。素材许可：' + state.data.meta.license_notice);
    renderGroups('category-groups', state.data.categories, 'cat', 'id', 'name');
    renderGroups('maker-groups', state.data.makers, 'maker', 'maker_id', 'name');
    var expandedLabel = '';
    if (state.expandedGroupId) {
      var parts = state.expandedGroupId.split(':');
      var kind = parts.shift();
      var key = parts.join(':');
      expandedLabel = kind === 'cat'
        ? nameOf(state.data.categories, 'id', key, 'name')
        : nameOf(state.data.makers, 'maker_id', key, 'name');
    }
    renderPanel('cat', 'category-panel', 'category-status', expandedLabel);
    renderPanel('maker', 'maker-panel', 'maker-status', expandedLabel);
    renderSales();
    renderForecast();
    if (focusKey) {
      var targets = document.querySelectorAll('[data-focus-key]');
      for (var i = 0; i < targets.length; i += 1) {
        if (targets[i].dataset.focusKey === focusKey && !targets[i].disabled) {
          targets[i].focus({ preventScroll: true });
          break;
        }
      }
    }
  }

  function selectModel(modelId) {
    if (state.selectedModelId === modelId) return;
    state.selectedModelId = modelId;
    // EV-06：改选后清空结果，不残留上一款车的数字。
    state.forecastStatus = 'idle';
    state.forecastRows = [];
    state.forecastReason = '';
    state.forecastRecord = null;
    state.forecastRequestId += 1; // 使改选前发起的异步回调失效
    render();
  }

  function onGroupClick(event) {
    var button = event.target.closest('[data-group-id]');
    if (!button || !state.data) return;
    var groupId = button.dataset.groupId;
    // IX-04 默认：同一时刻仅一个展开组（跨 B2/B3）。
    state.expandedGroupId = state.expandedGroupId === groupId ? null : groupId;
    render(); // 焦点归还触发元素（render 内按 data-focus-key 恢复）
  }

  function onModelClick(event) {
    var button = event.target.closest('[data-model-id]');
    if (!button || !state.data) return;
    selectModel(button.dataset.modelId);
  }

  function onForecastClick() {
    if (!state.selectedModelId || state.forecastStatus === 'loading') return;
    var modelId = state.selectedModelId;
    state.forecastRequestId += 1;
    var requestId = state.forecastRequestId;
    state.forecastStatus = 'loading';
    state.forecastRows = [];
    state.forecastReason = '';
    state.forecastRecord = null;
    render();
    // 仅让加载态绘制一次，不模拟计算耗时、进度或精度结论。
    window.requestAnimationFrame(function () {
      // 改选车型或重新发起后，旧回调不得写入结果区。
      if (requestId !== state.forecastRequestId || state.selectedModelId !== modelId ||
          state.forecastStatus !== 'loading') return;
      var result;
      try { result = evaluateForecast(state.data, modelId); }
      catch (err) {
        result = { status: 'validation_failed',
          reason: '离线结果未通过只读校验：' + (err && err.message ? err.message : '未知错误'),
          rows: [], record: null };
      }
      state.forecastStatus = result.status;
      state.forecastRows = result.rows;
      state.forecastReason = result.reason;
      state.forecastRecord = result.record || null;
      render(); // 失败态同样清除 aria-busy / aria-disabled，保留重试能力
    });
  }

  function bootstrap() {
    ['category-groups', 'maker-groups'].forEach(function (id) {
      byId(id).addEventListener('click', onGroupClick);
    });
    ['category-panel', 'maker-panel'].forEach(function (id) {
      byId(id).addEventListener('click', onModelClick);
    });
    byId('forecast-button').addEventListener('click', onForecastClick);
    render();
    // 唯一的静态资源读取点；失败时保持显式空态，不填充任何数字。
    window.fetch('data/site-data.json').then(function (response) {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    }).then(function (data) {
      var error = checkDatasetShape(data);
      if (error) {
        state.loadError = '静态数据未通过只读校验：' + error + '；页面不展示任何数值。';
        render(); // 显式错误必须到达 role="status" 区域，不得停留「加载中」
        return;
      }
      state.data = data;
      state.loadError = '';
      render();
    }).catch(function () {
      state.loadError = '静态数据加载失败；页面不展示任何销量或预测数值。';
      render();
    });
  }

  bootstrap();
})();
