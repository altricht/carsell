/* 唯一单页「报告」装配（FD-M-13、A-3~A-8、FG-1~FG-6）。
 * 不引入视图注册表、路由或多入口；所有展示件消费同一次归一化输出 ctx.report，
 * 预测区消费 ctx.forecast（与月度明细、区间带同源同组月份标签）。
 * 不生成任何销量/预测数值；未回填一律占位，演示夹具与真实数据路径可区分。
 */

import { h } from '../ui/dom.js';
import { reportFilters } from '../ui/forms.js';
import { chartWithEquivalent } from '../ui/charts.js';
import { flowContainer, REDUCED_MOTION_NOTE } from '../ui/layout.js';
import { statusPanel } from '../ui/status.js';
import { forecastFourElements, forecastNotes, FORECAST_NOT_TARGET } from '../ui/four-elements.js';
import { reportSection, panel } from './section.js';
import {
  PLACEHOLDER, MEASURE_UNCONFIGURED, VERSION_UNCONFIGURED,
  normalizeMonthLabels, formatInterval, formatForecastRow,
} from '../contract/normalize.js';

const display = (v) => v === null || v === undefined ? PLACEHOLDER : String(v);
const measureLabel = (report) => report?.measure?.configured ? report.measure.label : MEASURE_UNCONFIGURED;
const versionDisplay = (report) => report?.version?.present ? report.version.display : VERSION_UNCONFIGURED;

/** A-3 筛选区：两个独立控件，清除只改目标维度。 */
function filtersSection(ctx) {
  return reportSection({
    id: 'report-filters', title: '筛选', status: ctx.status,
    description: '车型分类与厂商分类为两个正交维度，可单独或组合使用；切换后三件展示同源联动。',
    children: [reportFilters(ctx.session, { master: ctx.master, error: ctx.error })],
  });
}

/** A-4 概览指标区：圆角卡片，名称/口径/单位可读，不含达标判定。 */
function metricsSection(ctx) {
  const report = ctx.report;
  const cards = report.metrics.length
    ? report.metrics.map((metric) => h('article', { class: 'card metric-card', 'aria-label': `概览指标：${metric.label}` },
        h('h3', {}, metric.label),
        h('p', { class: 'metric-value' }, display(metric.value)),
        h('p', { class: 'hint' }, `口径：${metric.measure.configured ? metric.measure.label : MEASURE_UNCONFIGURED}；单位：${metric.unit}`),
        metric.note ? h('p', { class: 'hint' }, metric.note) : null))
    : [h('p', { class: 'card empty-state', role: 'note' }, '暂无概览指标：当前筛选与数据源下无可展示数据，不填充伪造数值。')];
  return reportSection({
    id: 'report-metrics', title: '概览指标', status: ctx.status,
    description: '指标与车型明细、月度趋势图处于同一筛选状态；阈值未回填时数值判定未启用。',
    children: [flowContainer(cards, { label: '概览指标卡片区' })],
  });
}

/** A-5 月度趋势图区：图形 + 常驻文本摘要 + 可键盘切换等价数据表，三者同源。 */
function trendSection(ctx) {
  const report = ctx.report;
  const measure = measureLabel(report);
  const version = versionDisplay(report);
  const rows = report.trend.months.map((month) => ({
    label: month.label,
    value: month.value,
    shape: '实线 + 文本标签',
    series: '历史/实际期',
    measure,
    version,
  }));
  const columns = [
    { key: 'label', label: '月份标签' },
    { key: 'value', label: '实际销量（含口径）' },
    { key: 'series', label: '系列' },
    { key: 'measure', label: '口径' },
    { key: 'version', label: '版本' },
  ];
  const chart = chartWithEquivalent({
    id: 'report-trend-chart', title: '月度趋势（历史/实际期）', pattern: '月度趋势',
    kindText: '历史/实际期',
    summary: report.trend.note || '与当前筛选同源的历史/实际期月度趋势；预测期在下方 12 个月预测区以区间带单独承载',
    columns, rows, measure, version,
  });
  return reportSection({
    id: 'report-trend', title: '月度趋势', status: ctx.status,
    description: '系列以文本标签、形状与图例区分；等价数据表与图形同数据、同口径，可键盘切换。',
    children: [chart, report.trend.present ? null
      : h('p', { class: 'hint', role: 'note' }, '月份标签与数值待契约回填：不推断年月、不填充占位以外的数值。')],
  });
}

/** A-6 车型明细区：每行可识别到 1 款车，单选进入 A-7。 */
function carsSection(ctx) {
  const report = ctx.report;
  const selected = ctx.session.get().selectedCar;
  const rows = report.cars.map((car) => h('tr', {
    'data-car-id': car.id ?? null,
    'data-selected': String(Boolean(selected && selected === car.id)),
  },
    h('th', { scope: 'row' }, car.name),
    h('td', {}, car.category.label),
    h('td', {}, car.manufacturer.label),
    h('td', {}, display(car.value)),
    car.selectable
      ? h('td', {}, h('button', {
          type: 'button', 'data-action': 'select-car', 'data-car-id': car.id,
          'aria-pressed': String(Boolean(selected && selected === car.id)),
          'aria-label': `选定 ${car.name}，查看未来 12 个月销量预测`,
        }, selected === car.id ? '已选中' : '查看 12 个月预测'))
      : h('td', {}, h('span', { class: 'hint' }, '无法选择（车型标识未回填）'))));
  const table = h('div', { class: 'table-scroll' },
    h('table', { class: 'cars-table' },
      h('caption', {}, `车型明细（口径：${measureLabel(report)}；版本：${versionDisplay(report)}${ctx.source?.mode === 'demo-fixture' ? '；演示/样例，非真实销量' : ''}）`),
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col' }, '车型（1 款车）'),
        h('th', { scope: 'col' }, '车型分类'),
        h('th', { scope: 'col' }, '厂商分类'),
        h('th', { scope: 'col' }, '销量（含口径）'),
        h('th', { scope: 'col' }, '选择'))),
      h('tbody', {}, ...rows)));
  return reportSection({
    id: 'report-cars', title: '车型明细', status: ctx.status,
    description: '随车型分类 × 厂商分类组合联动；每行单选 1 款车触发未来 12 个月销量预测。',
    children: [
      h('div', { class: 'card' },
        report.cars.length ? table
          : h('p', { class: 'empty-state', role: 'note' }, '当前组合无结果：不回退到无关数据、不填充伪造数值。'),
        selected ? h('button', {
          type: 'button', class: 'clear-selection', 'data-action': 'clear-selection',
          'aria-label': '取消已选车型并清理预测结果',
        }, '取消选择') : null),
    ],
  });
}

/** A-7 单车 12 个月预测区：点预测 + P10–P90 + 12 个月月度明细 + 区间带。 */
function forecastSection(ctx) {
  const selected = ctx.session.get().selectedCar;
  const forecast = ctx.forecast;
  const months = forecast?.months ?? normalizeMonthLabels([]);
  /* A-7 的口径/版本/假设只取自 forecast，概览响应仅供 A-4/A-5/A-6（RF-01）。 */
  const measure = forecast?.measure?.configured ? forecast.measure.label : MEASURE_UNCONFIGURED;
  const version = forecast?.version?.present ? forecast.version.display : VERSION_UNCONFIGURED;
  const stateText = !selected ? '未选中车型：请在车型明细中选定 1 款车'
    : !forecast ? '预测数据未配置或未联调：占位/禁用态，不产生业务数值'
      : forecast.complete ? '预测结构齐备：12 个月逐月结果同源'
        : `预测结构不完整：${forecast.missing.join('、') || PLACEHOLDER}，缺失项以占位呈现`;

  const detailRows = months.map((month) => ({
    label: month.label,
    point: month.point ?? null,
    p10: month.interval?.p10 ?? null,
    p90: month.interval?.p90 ?? null,
    series: '预测期（非实际销量、非销售目标）',
    measure,
    version,
    text: formatForecastRow({ ...month, interval: month.interval ?? { p10: null, p50: null, p90: null } }, forecast),
  }));
  const detail = h('div', { class: 'table-scroll' },
    h('table', { class: 'forecast-table' },
      h('caption', {}, `未来 12 个月月度明细（口径：${measure}；版本：${version}；${FORECAST_NOT_TARGET}）`),
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col' }, '月份标签'),
        h('th', { scope: 'col' }, '点预测'),
        h('th', { scope: 'col' }, 'P10'),
        h('th', { scope: 'col' }, 'P90'),
        h('th', { scope: 'col' }, '系列'),
        h('th', { scope: 'col' }, '口径'),
        h('th', { scope: 'col' }, '版本'))),
      h('tbody', {}, ...detailRows.map((row) => h('tr', { 'data-month': row.label },
        h('th', { scope: 'row' }, row.label),
        h('td', {}, display(row.point)),
        h('td', {}, display(row.p10)),
        h('td', {}, display(row.p90)),
        h('td', {}, row.series),
        h('td', {}, row.measure),
        h('td', {}, row.version))))));

  const band = chartWithEquivalent({
    id: 'report-forecast-band', title: '未来 12 个月预测区间带', pattern: 'P10–P90 区间带',
    kindText: '预测期',
    summary: '预测期由本区唯一承载；点预测与 P10–P90 区间带和月度明细共用同一组月份标签；历史/实际期在上方月度趋势区',
    columns: [
      { key: 'label', label: '月份标签' },
      { key: 'point', label: '点预测' },
      { key: 'p10', label: 'P10' },
      { key: 'p90', label: 'P90' },
      { key: 'series', label: '系列' },
      { key: 'measure', label: '口径' },
      { key: 'version', label: '版本' },
      { key: 'text', label: '可读文本（含口径/版本）' },
    ],
    rows: detailRows.map((row) => ({ ...row, value: row.point, shape: '虚线区间带 + 文本标签' })),
    measure, version,
    /* 摘要/图例与等价表、图形、月度明细消费同一 detailRows（RF-02）。 */
    intervalText: `逐月区间（与等价表/图形/明细同源）：${detailRows.map((row) => row.text).join('；')}`,
  });

  return reportSection({
    id: 'report-forecast', title: '单车未来 12 个月销量预测', status: ctx.status,
    description: '从车型明细单选 1 款车触发；点预测、P10–P90 区间、12 个月月度明细与区间带同源同口径。',
    children: [
      h('div', { class: 'card', 'data-forecast-state': !selected ? 'unselected' : forecast?.complete ? 'complete' : 'placeholder' },
        h('h3', {}, '预测状态'),
        h('p', { class: 'status-notice' }, stateText),
        h('p', { class: 'hint' }, `已选车型标识：${display(selected)}；${FORECAST_NOT_TARGET}`),
        h('p', { class: 'hint' }, `区间说明（首月示例，逐月值见明细与区间带）：${formatInterval(months[0]?.interval ?? { p10: null, p50: null, p90: null }, measure, version)}`),
        selected ? h('button', {
          type: 'button', 'data-action': 'clear-selection', 'aria-label': '取消已选车型并清理预测结果',
        }, '取消选择') : null),
      forecastFourElements(forecast),
      panel('12 个月月度明细', [detail]),
      band,
    ],
  });
}

/** A-8 说明区：常驻可读，不随动效关闭或布局降级消失。 */
function notesSection(ctx) {
  return reportSection({
    id: 'report-notes', title: '说明', status: ctx.status,
    description: '数据性质、缩写、假设与动效说明在此常驻可读；本页为唯一主页面「报告」。',
    children: [
      forecastNotes(ctx.forecast),
      panel('数据性质与来源', [
        h('p', {}, `数据性质：${ctx.source?.label ?? PLACEHOLDER}；来源标识：${display(ctx.source?.source)}；版本：${display(ctx.source?.version)}`),
        h('p', { class: 'hint' }, ctx.source?.mode === 'demo-fixture'
          ? '演示/样例，非真实销量：仅结构占位，不得作为验收证据。'
          : '真实数据路径与物理字段待契约联调；未配置时仅占位/禁用态，不产生达标判定。'),
      ]),
      h('p', { class: 'hint', role: 'note' }, REDUCED_MOTION_NOTE),
    ],
  });
}

/** 单页报告唯一装配入口（无视图注册表、无 hash 路由）。 */
export function buildReport(ctx) {
  /* data-initial 只在首次装配出现，用于把入场渐入限定为一次性（RF-09、DL-6）。 */
  return h('div', { class: 'report', 'data-report-page': 'report', 'data-initial': ctx.initial ? 'true' : null },
    statusPanel(ctx.status || { kind: 'info' }),
    filtersSection(ctx),
    metricsSection(ctx),
    trendSection(ctx),
    carsSection(ctx),
    forecastSection(ctx),
    notesSection(ctx));
}

export default { id: 'report', title: '报告', build: buildReport };
