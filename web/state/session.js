/* M-04 会话状态：口径/层级/周期/版本/情景/任务与视口状态解耦（RESP-7）。
 * 视口变化或导航折叠只改呈现状态，绝不重置业务状态、不填猜测默认值。
 */

import { MEASURE_TYPES } from '../contract/normalize.js';

export const PERIODS = Object.freeze([1, 3, 6, 12]); // FR-05 明确的预测周期，非待确认数值

/* 启用车型层级、区域层级深度与最小粒度由 normalizeLevelTree() 的配置项三元组提供
 * （FE-O-13 / FD-O-08 待裁决）；会话只承接已选择的层级标识，未配置时为 null（FB-10）。 */
export function createSession(initial = {}) {
  const state = {
    view: 'v1',
    measureType: null,
    level: null,
    regionLevel: null,
    period: null,
    version: null,
    scenario: null,
    task: null,
    viewport: 'wide',
    navFolded: false,
    ...initial,
  };

  function set(patch = {}) {
    for (const [key, value] of Object.entries(patch)) {
      if (!(key in state) || key === 'viewport' || key === 'navFolded') continue;
      if (key === 'period' && value !== null && !PERIODS.includes(Number(value))) continue;
      if (key === 'measureType' && value !== null &&
          !MEASURE_TYPES.some((m) => m.value === String(value).toLowerCase())) continue;
      state[key] = value;
    }
    return snapshot();
  }

  /** 只改视口状态（RESP-7 核心）。 */
  function setViewport(viewport) {
    state.viewport = String(viewport);
    return snapshot();
  }

  /** 只改导航折叠状态；不移除任何视图入口（RESP-2）。 */
  function foldNav(folded) {
    state.navFolded = Boolean(folded);
    return snapshot();
  }

  function snapshot() { return { ...state }; }

  /** 页面与导出共用同一组参数（FHB-6、4.6）。 */
  function queryParams() {
    return {
      measure_type: state.measureType,
      level: state.level,
      region_level: state.regionLevel,
      period: state.period,
      version: state.version,
      scenario: state.scenario,
    };
  }

  return { get: snapshot, set, setViewport, foldNav, queryParams };
}
