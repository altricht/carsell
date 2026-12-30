/* M-02 响应归一化：把物理响应归一化为语义模型（3.9「未知即显式」）。
 *
 * 缺失/未知一律标为「未回填/未知」，不填默认阈值、不填换算系数、不假定口径相同。
 * 物理字段名只在 M-01/M-02/M-03 三处集中，联调关闭后改这三处即可。
 */

export const PLACEHOLDER = '待调研确认';
export const JUDGEMENT_DISABLED = '数值判定未启用';
export const FORECAST_NOT_TARGET = '预测 ≠ 目标';
export const MEASURE_CONFLICT = '跨口径混加被拒绝，请先按口径字典换算并标注';
export const MEASURE_UNCONFIGURED = '口径未配置';
export const VERSION_UNCONFIGURED = '版本未配置';

/** 仅用于显示的口径标签；口径字典与换算规则以后端主数据为准，本模块不内置系数。 */
export const MEASURE_TYPES = Object.freeze([
  { value: 'wholesale', label: '批发', short: '批发' },
  { value: 'retail', label: '零售', short: '零售' },
  { value: 'insurance', label: '上险', short: '上险' },
  { value: 'delivery', label: '交付', short: '交付' },
  { value: 'order', label: '订单', short: '订单' },
  { value: 'export', label: '出口', short: '出口' },
]);

export const TASK_STATES = Object.freeze(['待执行', '运行中', '成功', '失败', '失败告警']);
export const VERSION_STATES = Object.freeze(['已生成', '已冻结', '可对比', '可回滚', '可重放']);
export const SCENARIO_STATES = Object.freeze(['草稿', '已命名保存', '可对比', '已删除/失效']);
export const ALERT_STATES = Object.freeze(['未触发', '已触发', '已确认', '已解除/关闭']);
export const BATCH_STATES = Object.freeze(['接入中', '质量校验', '通过', '不通过', '已登记豁免']);
export const MODEL_STATES = Object.freeze(['已注册', '审批通过', '可上线']);
export const CONFIG_STATES = Object.freeze(['未回填', '已回填（来源可追溯）', '生效']);

const isBlank = (v) => v === null || v === undefined || v === '' ||
  (typeof v === 'string' && (v.trim() === '' || v.trim() === PLACEHOLDER)) ||
  (typeof v === 'number' && !Number.isFinite(v));

/** 口径标识 → { value, label, configured }；未知不猜测。 */
export function normalizeMeasureType(raw) {
  if (isBlank(raw)) return { value: null, label: MEASURE_UNCONFIGURED, configured: false };
  const key = String(raw).trim().toLowerCase();
  const hit = MEASURE_TYPES.find((m) => m.value === key);
  return hit
    ? { value: hit.value, label: hit.label, configured: true }
    : { value: key, label: `口径未识别（${key}）`, configured: false };
}

/** 跨口径汇总前的校验（HB-1 / FHB-3）；冲突返回固定可读文案，不静默汇总。 */
export function checkMeasureConsistency(items = []) {
  const list = items || [];
  const measures = list.map((item) => normalizeMeasureType(item?.measure_type ?? item?.measureType ?? item?.measure));
  const distinct = [...new Set(measures.filter((m) => m.configured).map((m) => m.value))];
  if (distinct.length > 1) {
    return { ok: false, conflict: true, message: MEASURE_CONFLICT, measures: distinct };
  }
  // 未配置/未知口径不得被静默当作「相同」，进入「口径未配置」态（FHB-3、3.9 未知即显式）。
  if (measures.some((m) => !m.configured)) {
    return { ok: false, conflict: false, message: MEASURE_UNCONFIGURED, measures: distinct };
  }
  return { ok: true, conflict: false, message: null, measures: distinct };
}

/** 配置项三元组「值 / 来源 / 回填状态」；未回填绝不产生数值。 */
export function normalizeConfig(raw, key = null) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const value = obj.value ?? obj.threshold ?? obj.coefficient ?? null;
  const source = obj.source ?? obj.origin ?? null;
  const statusRaw = obj.status ?? obj.fillStatus ?? obj.filled ?? null;
  const filled = statusRaw === 'filled' || statusRaw === '已回填' || statusRaw === true;
  const usable = filled && !isBlank(value) && !isBlank(source);
  return {
    key: key ?? obj.key ?? obj.name ?? '配置项',
    value: usable ? value : null,
    source: usable ? String(source) : (isBlank(source) ? null : String(source)),
    status: usable ? 'filled' : 'unfilled',
    display: usable ? String(value) : PLACEHOLDER,
    judgementEnabled: usable,
  };
}

/** 点预测与 P10/P50/P90 区间；缺任一即为不完整，不补零、不补猜测值。 */
export function normalizeInterval(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const read = (...keys) => {
    for (const k of keys) {
      const v = obj[k];
      if (typeof v === 'number' && Number.isFinite(v)) return v;
    }
    return null;
  };
  const interval = {
    p10: read('p10', 'P10', 'lower'),
    p50: read('p50', 'P50', 'point', 'median'),
    p90: read('p90', 'P90', 'upper'),
  };
  const present = Object.values(interval).every((v) => v !== null);
  return { ...interval, present };
}

/** 四版本信息与当前生效版本指针（FR-09 / 6.2）。 */
export function normalizeVersion(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const version = {
    data: obj.data_version ?? obj.dataVersion ?? null,
    feature: obj.feature_version ?? obj.featureVersion ?? null,
    model: obj.model_version ?? obj.modelVersion ?? null,
    params: obj.params_snapshot ?? obj.paramsSnapshot ?? null,
    activePointer: obj.active_pointer ?? obj.activePointer ?? obj.active ?? null,
    operator: obj.operator ?? null,
    time: obj.time ?? obj.created_at ?? null,
  };
  const present = ['data', 'feature', 'model', 'params'].every((k) => !isBlank(version[k]));
  return { ...version, present, display: present ? '四版本信息齐备' : VERSION_UNCONFIGURED };
}

/** 任务状态；未知即「未知」，不假定成功。 */
export function normalizeTask(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const state = TASK_STATES.includes(obj.state ?? obj.status)
    ? (obj.state ?? obj.status) : '未知';
  return {
    id: obj.task_id ?? obj.id ?? null,
    state,
    retryable: state === '失败' || state === '失败告警',
    succeeded: state === '成功',
    reason: obj.reason ?? obj.message ?? null,
  };
}

/** 结果归一化：四要素齐备才允许结果呈现，失败不产生部分结果。 */
export function normalizeResult(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const measure = normalizeMeasureType(obj.measure_type ?? obj.measureType);
  const pointRaw = obj.point ?? obj.p50 ?? obj.forecast ?? null;
  const point = typeof pointRaw === 'number' && Number.isFinite(pointRaw) ? pointRaw : null;
  const interval = normalizeInterval(obj.interval ?? obj.quantiles ?? obj);
  const assumptions = isBlank(obj.assumptions ?? obj.assumption)
    ? null : String(obj.assumptions ?? obj.assumption);
  const version = normalizeVersion(obj.version ?? obj.versions);
  const missing = [];
  if (!measure.configured) missing.push('口径标识');
  if (!interval.present || point === null) missing.push('点预测与 P10/P50/P90 区间');
  if (!assumptions) missing.push('假设说明');
  if (!version.present) missing.push('版本标识');
  return {
    measure, point, interval, assumptions, version, missing,
    complete: missing.length === 0,
    fourElements: { measure: measure.label, interval, assumptions, version },
  };
}

/** 数值显示一律带口径标注；缺失显示占位，不做任何数值判定。 */
export function formatValue(value, measureLabel = MEASURE_UNCONFIGURED) {
  if (value === null || value === undefined || (typeof value === 'number' && !Number.isFinite(value))) {
    return `${PLACEHOLDER}（口径：${measureLabel}）`;
  }
  return `${String(value)}（口径：${measureLabel}）`;
}

/** 区间文本：包含口径、区间与版本，缩放后不截断单位/口径/版本信息（A11Y-9）。 */
export function formatInterval(interval, measureLabel = MEASURE_UNCONFIGURED, versionDisplay = VERSION_UNCONFIGURED) {
  const part = (label, v) => `${label}：${v === null ? PLACEHOLDER : String(v)}`;
  return [
    part('P10', interval.p10), part('P50', interval.p50), part('P90', interval.p90),
    `口径：${measureLabel}`, `版本：${versionDisplay}`,
  ].join(' / ');
}

/* ==========================================================================
 * 单页「报告」的月度序列语义角色（FD-IF-2）。
 * 物理字段映射只集中在本文件；不补零、不补猜测值、不推断起始月或年月标签，
 * 不生成销量/预测数值，也不把「待调研确认」数值当作已核实参数。
 * ========================================================================== */

/** 任务输入给定的固定展示枚举；「全部/未选择」是附加状态，不是第 7 类（FP-03、FHB-2）。 */
export const CAR_CATEGORIES = Object.freeze([
  { value: 'passenger', label: '乘用车' },
  { value: 'suv', label: 'SUV' },
  { value: 'mpv', label: 'MPV' },
  { value: 'coupe', label: '双门轿跑' },
  { value: 'rv', label: '房车' },
  { value: 'offroad', label: '越野车' },
]);

/** 核心功能范围：未来 12 个月（FG-6），不是精度阈值或已核实参数。 */
export const FORECAST_MONTHS = 12;

export const MONTH_LABEL_UNFILLED = '月份标签未回填';
export const CAR_NAME_UNFILLED = '车型名称未回填';
export const MANUFACTURER_UNFILLED = '厂商清单未回填';

const numericOrNull = (v) => typeof v === 'number' && Number.isFinite(v) ? v : null;
const textOrNull = (v) => isBlank(v) ? null : String(v).trim();
const labelOfCategory = (v) => CAR_CATEGORIES.find((c) => c.value === v)?.label ?? null;

/**
 * 月份标签的唯一产生处（FD-P-5、FD-R-5）。
 * 只接受契约提供的标签；缺失时以「月份标签未回填」占位并保留 12 个结构位置，
 * 绝不根据当前日期、筛选或序号推断年月（O-3、RV-05）。
 */
export function normalizeMonthLabels(raw, count = FORECAST_MONTHS) {
  const labels = Array.isArray(raw) ? raw
    : Array.isArray(raw?.months) ? raw.months
      : Array.isArray(raw?.labels) ? raw.labels : [];
  const out = [];
  for (let index = 0; index < count; index += 1) {
    const candidate = labels[index];
    const rawLabel = typeof candidate === 'string' ? candidate
      : (candidate && typeof candidate === 'object' ? (candidate.label ?? candidate.month ?? null) : null);
    const label = textOrNull(rawLabel);
    out.push({
      index: index + 1,
      label: label ?? `${MONTH_LABEL_UNFILLED}（第 ${index + 1} 位）`,
      configured: label !== null,
    });
  }
  return Object.freeze(out);
}

/** 单车 12 个月预测：逐月点预测与 P10–P90、区间不倒置、口径/版本/假设与预测/实际区分。 */
export function normalizeForecastSeries(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const rawLabels = obj.months ?? obj.month_labels ?? obj.labels;
  const providedLabels = Array.isArray(rawLabels) ? rawLabels
    : Array.isArray(rawLabels?.months) ? rawLabels.months
      : Array.isArray(rawLabels?.labels) ? rawLabels.labels : [];
  const months = normalizeMonthLabels(rawLabels, FORECAST_MONTHS);
  const entries = Array.isArray(obj.points) ? obj.points
    : Array.isArray(obj.series) ? obj.series
      : Array.isArray(obj.items) ? obj.items : [];
  const measure = normalizeMeasureType(obj.measure_type ?? obj.measureType ?? obj.measure);
  const version = normalizeVersion(obj.version ?? obj.versions);
  const assumptions = textOrNull(obj.assumptions ?? obj.assumption);

  /* 响应提供的月份数与重复标签显式记录：保留 12 个结构位置，但绝不静默丢弃多余响应。 */
  const providedCount = providedLabels.length;
  const extra = Math.max(0, providedCount - FORECAST_MONTHS);
  const configuredLabels = providedLabels.map((candidate) => {
    const rawLabel = typeof candidate === 'string' ? candidate
      : (candidate && typeof candidate === 'object' ? (candidate.label ?? candidate.month ?? null) : null);
    return textOrNull(rawLabel);
  }).filter((label) => label !== null);
  const duplicateMonths = Object.freeze([...new Set(configuredLabels.filter((label, index, all) => all.indexOf(label) !== index))]);

  const rows = months.map((month, index) => {
    const entry = entries[index] && typeof entries[index] === 'object' ? entries[index] : {};
    const interval = normalizeInterval(entry.interval ?? entry.quantiles ?? entry);
    const point = numericOrNull(entry.point ?? entry.p50 ?? entry.forecast ?? null);
    const ordered = !(interval.p10 !== null && interval.p90 !== null && interval.p10 > interval.p90);
    /* 不预设 point === P50（O-10 待确认）；只检出「点预测落在 [p10,p90] 之外」这一呈现矛盾。 */
    const withinInterval = !(point !== null && interval.p10 !== null && interval.p90 !== null &&
      (point < interval.p10 || point > interval.p90));
    return {
      ...month,
      point,
      interval,
      ordered,
      withinInterval,
      actual: numericOrNull(entry.actual ?? entry.actual_sales ?? null),
      kind: 'forecast',
      configured: month.configured && point !== null && interval.present && ordered && withinInterval,
    };
  });
  const rowsComplete = rows.length === FORECAST_MONTHS && rows.every((r) => r.configured);
  const missing = [];
  if (rows.some((r) => r.label.startsWith(MONTH_LABEL_UNFILLED))) missing.push('月份标签');
  if (rows.some((r) => r.point === null || !r.interval.present)) missing.push('逐月点预测与 P10–P90 区间');
  if (rows.some((r) => !r.ordered)) missing.push('区间上下限倒置');
  if (rows.some((r) => !r.withinInterval)) missing.push('点预测越出 P10–P90 区间');
  if (duplicateMonths.length) missing.push('月份标签重复');
  if (extra > 0) missing.push(`月份标签多于 ${FORECAST_MONTHS} 个（响应提供 ${providedCount} 个）`);
  if (!measure.configured) missing.push('口径标识');
  if (!version.present) missing.push('版本标识');
  const complete = rowsComplete && missing.length === 0;
  return {
    months: rows,
    measure, version, assumptions,
    complete,
    missing,
    inverted: rows.some((r) => !r.ordered),
    pointWithinInterval: rows.every((r) => r.withinInterval),
    providedCount, extra, duplicateMonths,
    display: complete ? '12 个月预测结构齐备' : `预测结构不完整：${missing.join('、') || PLACEHOLDER}`,
  };
}

/** 厂商清单只来自归一化数据；未给时为空 + 显式说明，绝不杜撰厂商名称（O-1/O-5/O-6）。 */
export function normalizeManufacturers(raw) {
  const list = Array.isArray(raw) ? raw
    : Array.isArray(raw?.manufacturers) ? raw.manufacturers
      : Array.isArray(raw?.items) ? raw.items : [];
  const options = list.map((item) => {
    const obj = item && typeof item === 'object' ? item : { name: item };
    const value = textOrNull(obj.value ?? obj.id ?? obj.code ?? obj.name);
    const label = textOrNull(obj.label ?? obj.name ?? obj.value);
    return value && label ? { value, label, configured: true } : { value: null, label: null, configured: false };
  }).filter((o) => o.configured);
  return {
    options: Object.freeze(options),
    present: options.length > 0,
    note: options.length > 0 ? null : `${MANUFACTURER_UNFILLED}：不杜撰厂商名称，筛选控件以占位/禁用态呈现`,
  };
}

/** 车型明细行：每行可识别到 1 款车；数值/名称缺失一律占位，不生成业务数值。 */
export function normalizeCarRow(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const id = textOrNull(obj.car_id ?? obj.id ?? obj.value ?? null);
  const name = textOrNull(obj.name ?? obj.label ?? obj.car_name ?? null);
  const categoryValue = textOrNull(obj.category ?? obj.category_id ?? obj.vehicle_type ?? null);
  const manufacturerValue = textOrNull(obj.manufacturer ?? obj.maker ?? obj.brand ?? null);
  return {
    id,
    name: name ?? CAR_NAME_UNFILLED,
    category: { value: categoryValue, label: labelOfCategory(categoryValue) ?? (categoryValue ?? PLACEHOLDER) },
    manufacturer: { value: manufacturerValue, label: manufacturerValue ?? PLACEHOLDER },
    value: numericOrNull(obj.value ?? obj.sales ?? obj.actual ?? null),
    measure: normalizeMeasureType(obj.measure_type ?? obj.measureType),
    selectable: id !== null,
  };
}

/** 概览指标：名称/口径可读，未回填即占位；不出现「已达标／未达标」判定。 */
export function normalizeMetric(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  return {
    key: textOrNull(obj.key ?? obj.name ?? obj.label),
    label: textOrNull(obj.label ?? obj.name) ?? '指标名称未回填',
    value: numericOrNull(obj.value ?? obj.amount ?? null),
    unit: textOrNull(obj.unit) ?? '单位未回填',
    measure: normalizeMeasureType(obj.measure_type ?? obj.measureType),
    note: textOrNull(obj.note ?? obj.description),
  };
}

/** 历史/实际期趋势：月份标签同样来自唯一产生处；标签数由契约给出，不推断。 */
export function normalizeTrend(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const provided = Array.isArray(obj.months) ? obj.months
    : Array.isArray(obj.labels) ? obj.labels : [];
  const months = normalizeMonthLabels(provided, provided.length);
  const entries = Array.isArray(obj.points) ? obj.points : Array.isArray(obj.series) ? obj.series : [];
  const rows = months.map((month, index) => {
    const entry = entries[index] && typeof entries[index] === 'object' ? entries[index] : {};
    return {
      ...month,
      value: numericOrNull(entry.value ?? entry.actual ?? entry.point ?? null),
      kind: 'actual',
    };
  });
  return {
    months: rows,
    measure: normalizeMeasureType(obj.measure_type ?? obj.measureType),
    present: rows.length > 0,
    note: rows.length > 0 ? null : `${MONTH_LABEL_UNFILLED}：历史/实际期趋势月份标签与数值待契约回填`,
  };
}

/**
 * 报告单次响应的统一归一化输出（FD-P-5、FD-IF-2）。
 * 概览指标、月度趋势图、车型明细与预测区都消费这一个对象，避免不同源。
 */
export function normalizeReport(raw, { source = 'contract', selectedCar = null } = {}) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const manufacturers = normalizeManufacturers(obj.manufacturers ?? obj.master?.manufacturers ?? obj.master);
  const carRows = Array.isArray(obj.cars) ? obj.cars : Array.isArray(obj.items) ? obj.items : [];
  const cars = Object.freeze(carRows.map(normalizeCarRow));
  const metricRows = Array.isArray(obj.metrics) ? obj.metrics : Array.isArray(obj.indicators) ? obj.indicators : [];
  const metrics = Object.freeze(metricRows.map(normalizeMetric));
  const trend = normalizeTrend(obj.trend ?? obj.history ?? {});
  const hasForecast = obj.forecast !== null && obj.forecast !== undefined;
  const forecast = hasForecast ? normalizeForecastSeries(obj.forecast) : null;
  const result = normalizeResult(obj.result ?? obj);
  return {
    source,
    manufacturers,
    cars,
    metrics,
    trend,
    forecast,
    result,
    selectedCar,
    measure: result.measure,
    version: result.version,
    assumptions: result.assumptions,
    empty: cars.length === 0 && metrics.length === 0 && !trend.present,
    note: source === 'demo-fixture' ? '演示/样例结构，非真实销量；不得用于验收结论' : null,
  };
}

/** 已选车型是否仍在当前筛选结果集内（FD-S-5、RV-03；不生成新数值）。 */
export function selectionInReport(report, carId) {
  if (!carId || !report) return false;
  return (report.cars || []).some((car) => car.id === carId);
}

/** 逐月点预测与区间的可读文本（同源同口径，含月份标签、口径与版本）。 */
export function formatForecastRow(row, report) {
  const measureLabel = report?.measure?.configured ? report.measure.label : MEASURE_UNCONFIGURED;
  const versionDisplay = report?.version?.present ? report.version.display : VERSION_UNCONFIGURED;
  return `${row.label}｜点预测：${row.point === null ? PLACEHOLDER : String(row.point)}｜${formatInterval(row.interval, measureLabel, versionDisplay)}`;
}
