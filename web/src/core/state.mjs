/**
 * FD-02 单一全局筛选状态与传播/序列化。
 * 覆盖上游 design.md 3.4 状态字段表全部字段；measure_type 必选单选；
 * 任一字段变化 → 订阅者同步收到完整新状态（全页同步刷新，避免新旧口径数字同屏）。
 * 序列化形式仅用于分享链接复现（DQ-01/FE-O-3 未关闭前不锁定为已确认契约）。
 */
import { MeasureError, rejectCrossMeasure, validateMeasure } from './rules.mjs';

export const FILTER_FIELDS = Object.freeze([
  'measure_type',      // 口径（必选单选六枚举）
  'product_level',     // 产品层级
  'region_level',      // 区域层级
  'horizon',           // 预测周期 1/3/6/12 月
  'window',            // 时间 / 回测窗口
  'powertrain',        // 动力类型
  'price_band',        // 价格带
  'version_id',        // 当前展示版本（只读读取目标）
  'scenario_id',       // 当前情景
  'annotation',        // 标注态：质量状态 / 口径换算标注 / 数据到达滞后说明
]);

export const DEFAULT_STATE = Object.freeze({
  measure_type: 'wholesale',
  product_level: '集团',
  region_level: '全国',
  horizon: '3',
  window: '当前查看期',
  powertrain: '全部',
  price_band: '全部',
  version_id: 'V-0001',
  scenario_id: '基准',
  annotation: '质量状态/口径换算标注/数据到达滞后说明',
});

export function normalizeState(input = {}) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const state = {};
  for (const field of FILTER_FIELDS) {
    const value = source[field];
    if (Array.isArray(value)) {
      // 口径必选单选；其他字段同样不接受多选混入。
      if (field === 'measure_type') {
        throw new MeasureError('口径必选且单选，不接受多选或跨口径汇总');
      }
      state[field] = String(value[0] ?? DEFAULT_STATE[field]);
    } else if (value === undefined || value === null || value === '') {
      state[field] = DEFAULT_STATE[field];
    } else {
      state[field] = String(value);
    }
  }
  state.measure_type = validateMeasure(state.measure_type);
  return state;
}

/** 稳定顺序序列化，便于分享链接与刷新复现（FE-AC-03）。 */
export function serializeState(state) {
  const normalized = normalizeState(state);
  const params = new URLSearchParams();
  for (const field of FILTER_FIELDS) params.set(field, normalized[field]);
  return params.toString();
}

export function parseState(input) {
  if (typeof input === 'string') {
    return normalizeState(Object.fromEntries(new URLSearchParams(input.replace(/^\?/, ''))));
  }
  return normalizeState(input);
}

export function createStore(initial = DEFAULT_STATE) {
  let state = normalizeState(initial);
  const listeners = new Set();
  return {
    get: () => ({ ...state }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(patch = {}) {
      state = normalizeState({ ...state, ...patch });
      // 同步通知全部订阅者：图表 / 汇总 / 下钻 / 导出面板统一刷新。
      for (const listener of listeners) listener({ ...state });
      return { ...state };
    },
    serialize: () => serializeState(state),
  };
}

export { rejectCrossMeasure };
