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
  const items = [
    h('div', {},
      h('dt', {}, '口径标识'),
      h('dd', {}, h('span', { class: 'measure-badge', 'aria-label': `口径标识：${label}` }, label))),
    h('div', {},
      h('dt', {}, '点预测与 P10/P50/P90 区间'),
      h('dd', {}, formatValue(point, label), h('br'), formatInterval(interval, label, version.display))),
    h('div', {},
      h('dt', {}, '假设说明'),
      h('dd', { 'data-fill-status': assumptions ? 'filled' : 'unfilled' }, assumptions || `假设说明未提供（${PLACEHOLDER}）`)),
    h('div', {},
      h('dt', {}, '版本标识'),
      h('dd', { 'data-fill-status': version.present ? 'filled' : 'unfilled' },
        version.present
          ? `数据版本 ${version.data} / 特征版本 ${version.feature} / 模型版本 ${version.model} / 参数快照 ${version.params}`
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
