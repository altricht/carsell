/* M-12 视图注册表：V1–V8 的唯一入口集合（导航、路由与检查夹具共用）。 */

import v1 from './v1.js';
import v2 from './v2.js';
import v3 from './v3.js';
import v4 from './v4.js';
import v5 from './v5.js';
import v6 from './v6.js';
import v7 from './v7.js';
import v8 from './v8.js';

export const VIEWS = Object.freeze([v1, v2, v3, v4, v5, v6, v7, v8]);
export const VIEW_IDS = Object.freeze(VIEWS.map((v) => v.id));
export const RESULT_VIEW_IDS = Object.freeze(VIEWS.filter((v) => v.isResultView).map((v) => v.id));

export function viewById(id) {
  return VIEWS.find((v) => v.id === id) || null;
}
