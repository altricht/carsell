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

/**
 * 层级树配置项（FE-O-13 / FD-O-08 待裁决）：沿用「值 / 来源 / 回填状态」三元组。
 * 启用层级、区域层级深度与最小下钻粒度一律由配置提供；未回填只给空数组与占位，
 * 前端不固化层级数、层级取值或下钻下限（FB-10、FE-FR-06）。
 * 物理字段候选集中在本模块（M-02），联调后只需改此处。
 */
export function normalizeLevelTree(raw, key = 'levelTree') {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const body = obj.value && typeof obj.value === 'object' ? obj.value : obj;
  const source = obj.source ?? obj.origin ?? null;
  const statusRaw = obj.status ?? obj.fillStatus ?? obj.filled ?? null;
  const filled = statusRaw === 'filled' || statusRaw === '已回填' || statusRaw === true;
  const readList = (...keys) => {
    for (const k of keys) {
      const v = body[k];
      if (Array.isArray(v)) return v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim());
    }
    return [];
  };
  const levels = readList('levels', 'hierarchy', '车型层级');
  const regionLevels = readList('regionLevels', 'region_levels', '区域层级');
  const usable = filled && !isBlank(source) && levels.length > 0 && regionLevels.length > 0;
  return {
    key: key ?? obj.key ?? obj.name ?? '层级树配置',
    levels: usable ? levels : [],
    regionLevels: usable ? regionLevels : [],
    source: usable ? String(source) : (isBlank(source) ? null : String(source)),
    status: usable ? 'filled' : 'unfilled',
    configured: usable,
    display: usable ? `层级树已按配置回填（来源：${source}）` : PLACEHOLDER,
    judgementEnabled: usable,
  };
}

/** 视图/表单统一取归一化后的层级树；已归一化的对象直接复用，避免重复包装。 */
export function levelTreeOf(configs = {}) {
  const raw = configs.levelTree ?? configs.level_tree ?? null;
  return raw && typeof raw === 'object' && 'configured' in raw && Array.isArray(raw.levels)
    ? raw : normalizeLevelTree(raw);
}

/**
 * 只读查询应答归一化为「可读行」语义模型（FD-C-02 / FD-C-04）：
 * 缺失/未知一律 PLACEHOLDER，不补零、不猜测字段名含义、不做数值判定。
 * 结果类应答（含 result 字段）受 normalizeResult().complete 四要素门禁；
 * 未齐备时只输出缺项说明，不泄露点预测/区间半成品（FB-02、FB-05）。
 */
export function normalizeQueryData(action, raw) {
  const entries = [];
  const visit = (value, path) => {
    if (value === null || value === undefined || value === '') {
      entries.push({ label: path || '应答', value: PLACEHOLDER });
      return;
    }
    if (Array.isArray(value)) {
      if (!value.length) entries.push({ label: path || '应答', value: PLACEHOLDER });
      else value.forEach((v, i) => visit(v, `${path}[${i}]`));
      return;
    }
    if (typeof value === 'object') {
      const keys = Object.keys(value);
      if (!keys.length) entries.push({ label: path || '应答', value: PLACEHOLDER });
      else for (const k of keys) visit(value[k], path ? `${path}.${k}` : k);
      return;
    }
    entries.push({ label: path || '应答', value: String(value) });
  };
  const obj = raw && typeof raw === 'object' ? raw : {};
  const resultLike = obj.result ?? null;
  if (resultLike && typeof resultLike === 'object') {
    const normalized = normalizeResult(resultLike);
    if (!normalized.complete) {
      return {
        action, rows: [{ label: '四要素未齐备', value: `缺少${normalized.missing.join('、')}；相关数值不展示、不导出` }],
        configured: false, complete: false, missing: normalized.missing,
      };
    }
  }
  visit(raw, '');
  return { action, rows: entries, configured: entries.length > 0, complete: true, missing: [] };
}
