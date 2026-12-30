/* M-06 四要素条、口径徽标、「预测 ≠ 目标」常驻提示与点预测/区间同现（FHB-1、DP-F3）。 */

import { h } from './dom.js';
import {
  PLACEHOLDER, FORECAST_NOT_TARGET, VERSION_UNCONFIGURED, MEASURE_UNCONFIGURED,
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
          `预测要素未齐备：缺少${result.missing.join('、')}，相关数值以「${PLACEHOLDER}」占位`),
  );
}

/**
 * 预测区四要素入口：以「同一 forecast 归一化输出」为唯一语义源（RF-01）。
 * 点预测/区间示例取该 12 个月序列的第 1 个月并显式标注，逐月值仍以月度明细与区间带为准；
 * 不预设 point === P50（O-10 待确认），不补零、不臆造口径或版本。
 */
export function forecastFourElements(forecast = null) {
  const first = forecast?.months?.[0] ?? null;
  const measure = forecast?.measure ?? { configured: false, label: MEASURE_UNCONFIGURED };
  const version = forecast?.version ?? { present: false, display: VERSION_UNCONFIGURED };
  const resultLike = {
    fourElements: {},
    measure,
    point: first?.point ?? null,
    interval: first?.interval ?? { p10: null, p50: null, p90: null },
    assumptions: forecast?.assumptions ?? null,
    version,
    complete: Boolean(forecast?.complete),
    missing: forecast?.missing ?? ['口径标识', '点预测与 P10/P50/P90 区间', '假设说明', '版本标识'],
  };
  const section = fourElements(resultLike);
  section.children.push(h('p', { class: 'hint', role: 'note' },
    `四要素与 12 个月月度明细、区间带取自同一预测响应；点预测与区间示例为该序列第 1 个月（${first?.label ?? PLACEHOLDER}），逐月值见月度明细与区间带。`));
  return section;
}

/**
 * A-7/A-8 常驻语义说明（FA11Y-06、FAC-FC-07）：
 * 「预测 ≠ 目标」、P10/P50/P90 缩写解释、假设说明位置与演示标注说明不随动效/布局关闭消失。
 */
export function forecastNotes(forecast = null) {
  return h('section', { class: 'card forecast-notes', 'aria-label': '预测语义与缩写说明' },
    h('h3', {}, '预测语义说明'),
    h('p', { class: 'notice-forecast-not-target' }, FORECAST_NOT_TARGET),
    h('p', {}, '预测值不是已发生的历史销量，也不是销售目标；预测期与历史/实际期以文案、图例与形状区分。'),
    h('dl', {},
      h('div', {}, h('dt', {}, 'P10'), h('dd', {}, '预测区间的下分位数标记；取值以契约响应为准，未回填时占位。')),
      h('div', {}, h('dt', {}, 'P50'), h('dd', {}, '预测区间的中位分位数标记；与点预测的关系待确认（O-10），不预设等同。')),
      h('div', {}, h('dt', {}, 'P90'), h('dd', {}, '预测区间的上分位数标记；区间上下限不倒置。')),
    ),
    h('p', { class: 'hint' }, `假设说明位置：${forecast?.assumptions || `未提供（${PLACEHOLDER}）`}；精度/阈值相关判定：数值判定未启用（待调研确认项未回填）。`),
  );
}

export { FORECAST_NOT_TARGET };
