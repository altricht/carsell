/* M-06 四要素条、口径徽标、「预测 ≠ 目标」常驻提示与点预测/区间同现（FHB-1、DP-F3）。 */

import { h } from './dom.js';
import {
  PLACEHOLDER, FORECAST_NOT_TARGET, VERSION_UNCONFIGURED,
  formatValue, formatInterval, normalizeResult,
} from '../contract/normalize.js';

/** 由归一化模型一次渲染；缺任一要素即标注「口径/版本未配置」态，不补猜测值。 */
export function fourElements(resultLike = null) {
  const result = resultLike && 'fourElements' in resultLike ? resultLike : normalizeResult(resultLike);
  const { measure, point, interval, assumptions, version } = result;
  const label = measure.configured ? measure.label : `口径未配置（${PLACEHOLDER}）`;
  /* 缺一不允许展示：complete=false 时点预测与区间一律占位，不输出任何已有点预测/区间数值（FB-02、FD-P4）。 */
  const shownPoint = result.complete ? point : null;
  const shownInterval = result.complete ? interval : { p10: null, p50: null, p90: null };
  const shownAssumptions = result.complete ? assumptions : null;
  const shownVersion = result.complete && version.present ? version : null;
  const items = [
    h('div', {},
      h('dt', {}, '口径标识'),
      h('dd', {}, h('span', { class: 'measure-badge', 'aria-label': `口径标识：${result.complete ? label : PLACEHOLDER}` },
        result.complete ? label : `口径未配置（${PLACEHOLDER}）`))),
    h('div', {},
      h('dt', {}, '点预测与 P10/P50/P90 区间'),
      h('dd', { 'data-fill-status': result.complete ? 'filled' : 'unfilled' },
        formatValue(shownPoint, label), h('br'), formatInterval(shownInterval, label, shownVersion ? shownVersion.display : VERSION_UNCONFIGURED))),
    h('div', {},
      h('dt', {}, '假设说明'),
      h('dd', { 'data-fill-status': shownAssumptions ? 'filled' : 'unfilled' }, shownAssumptions || `假设说明未提供（${PLACEHOLDER}）`)),
    h('div', {},
      h('dt', {}, '版本标识'),
      h('dd', { 'data-fill-status': shownVersion?.present ? 'filled' : 'unfilled' },
        shownVersion
          ? `数据版本 ${shownVersion.data} / 特征版本 ${shownVersion.feature} / 模型版本 ${shownVersion.model} / 参数快照 ${shownVersion.params}`
          : `${VERSION_UNCONFIGURED}（${PLACEHOLDER}）`)),
  ];
  return h('section', {
    class: 'four-elements',
    'aria-label': '预测四要素',
    'data-complete': String(result.complete),
  },
    h('h3', {}, '预测四要素'),
    h('p', { class: 'notice-forecast-not-target' }, FORECAST_NOT_TARGET),
    h('p', { class: 'hint' }, '缩写说明：P10/P50/P90 为预测区间分位数标记，与点预测、口径和版本标识一并呈现；分位数取值以契约响应为准，未回填时占位。'),
    h('dl', {}, items),
    result.complete ? null
      : h('p', { class: 'status-notice', role: 'note' },
          `口径/版本未配置：缺少${result.missing.join('、')}，相关数值以「${PLACEHOLDER}」占位`),
  );
}

export { FORECAST_NOT_TARGET };
