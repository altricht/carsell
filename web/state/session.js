/* 单页「报告」会话状态（FD-S-1/S-2/S-5、FI-08、RV-02）。
 * 业务状态：车型分类、厂商分类、已选车型、数据性质；
 * 呈现状态：视口/方向、导航折叠。两类动作严格分开，呈现变化绝不重置业务状态，
 * 白名单拒绝未知键与猜测默认值。
 */

import { CAR_CATEGORIES } from '../contract/normalize.js';

export const DATA_NATURES = Object.freeze(['unconfigured', 'demo', 'real']);
export const REPORT_BUSINESS_KEYS = Object.freeze(['category', 'manufacturer', 'selectedCar', 'dataNature']);
export const FILTER_KEYS = Object.freeze(['category', 'manufacturer']);

export function createSession(initial = {}) {
  const state = {
    category: null,
    manufacturer: null,
    selectedCar: null,
    dataNature: 'unconfigured',
    viewport: 'wide',
    navFolded: false,
    ...initial,
  };

  /** 业务状态写入；未登记键、猜测默认值与非法枚举一律拒绝。 */
  function set(patch = {}) {
    for (const [key, value] of Object.entries(patch)) {
      if (!REPORT_BUSINESS_KEYS.includes(key)) continue;
      if (key === 'category' && value !== null &&
          !CAR_CATEGORIES.some((c) => c.value === String(value))) continue;
      if (key === 'manufacturer' && value !== null && String(value).trim() === '') continue;
      if (key === 'selectedCar' && value !== null && String(value).trim() === '') continue;
      if (key === 'dataNature' && !DATA_NATURES.includes(String(value))) continue;
      state[key] = value === '' ? null : value;
    }
    return snapshot();
  }

  /** 只改视口/方向呈现状态（FD-S-2）。 */
  function setViewport(viewport) {
    state.viewport = String(viewport);
    return snapshot();
  }

  /** 只改导航折叠呈现状态，不移除任何页面内定位锚点。 */
  function foldNav(folded) {
    state.navFolded = Boolean(folded);
    return snapshot();
  }

  function snapshot() { return { ...state }; }

  /** 查询参数与页面展示同源：两个独立维度 + 已选车型（FD-IF-4）。 */
  function queryParams() {
    return {
      category: state.category,
      manufacturer: state.manufacturer,
      selected_car: state.selectedCar,
    };
  }

  /** 呈现状态单独导出，便于检查「不重置业务状态」。 */
  function presentation() {
    return { viewport: state.viewport, navFolded: state.navFolded };
  }

  return { get: snapshot, set, setViewport, foldNav, queryParams, presentation };
}
