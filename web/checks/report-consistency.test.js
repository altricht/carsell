/* 测试验证节点回归夹具：核心预测区同源同口径、归一化边界、动效与演示标注。
 * 所有月份/名称/数值均为「结构样例」，用于复现呈现矛盾；非真实销量、非真实预测、
 * 非「待调研确认」参数回填、非 FAC/AC 验收证据。无浏览器，仅为描述符/归一化级夹具。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { findAll, textOf } from '../ui/dom.js';
import { buildReport } from '../views/report.js';
import { createSession } from '../state/session.js';
import {
  normalizeReport, normalizeForecastSeries, normalizeManufacturers, FORECAST_MONTHS,
} from '../contract/normalize.js';

const WEB = new URL('../', import.meta.url);
const months = Array.from({ length: FORECAST_MONTHS }, (_, i) => `结构样例月 ${i + 1}`);
const version = { data_version: 'd', feature_version: 'f', model_version: 'm', params_snapshot: 'p' };
const forecastRaw = {
  months,
  points: months.map(() => ({ point: 100, p10: 80, p50: 100, p90: 130 })),
  measure_type: 'retail',
  assumptions: '假设说明（结构占位）',
  version,
};
const overviewRaw = {
  cars: [{ car_id: 'car-sample', name: '结构样例车型', category: 'suv', manufacturer: '厂商标识占位', value: null }],
  metrics: [{ key: 'm', label: '指标占位', value: null }],
  trend: { months: ['历史月标签'], points: [{ value: null }] },
  result: { measure_type: 'retail', point: null, interval: { p10: 400, p50: 555, p90: 700 }, assumptions: null },
};

function context({ demo = false, forecast = true } = {}) {
  const session = createSession();
  session.set({ selectedCar: 'car-sample' });
  return {
    session,
    report: normalizeReport(overviewRaw, { source: demo ? 'demo-fixture' : 'contract' }),
    forecast: forecast ? normalizeForecastSeries(forecastRaw) : null,
    master: normalizeManufacturers([{ value: '厂商标识占位', label: '厂商标识占位' }]),
    status: { kind: 'success', message: '结构样例状态' },
    error: null,
    source: { mode: demo ? 'demo-fixture' : 'contract', label: '结构样例来源', source: null, version: null },
  };
}
const section = (tree, id) => findAll(tree, (n) => n.attrs.id === id)[0];
const figure = (tree, kind) => findAll(tree, (n) => n.tag === 'figure' && n.attrs['data-series-kind'] === kind)[0];

test('RF-01：A-7 四要素、明细口径与版本取自同一 forecast 响应，而非概览响应', () => {
  const tree = buildReport(context());
  const forecast = context().forecast;
  const area = section(tree, 'report-forecast');
  const four = findAll(area, (n) => n.attrs['aria-label'] === '预测四要素')[0];
  const fourText = textOf(four);
  assert.ok(fourText.includes('假设说明（结构占位）'), '四要素须呈现预测响应的假设说明');
  assert.ok(!fourText.includes('假设说明未提供'), '四要素不得与预测响应矛盾');
  assert.ok(fourText.includes('四版本信息齐备'), '四要素须呈现预测响应的版本');
  assert.ok(!fourText.includes('口径/版本未配置'), '预测四要素齐备时不得报未配置');
  const caption = findAll(area, (n) => n.tag === 'caption').filter((n) => textOf(n).includes('月度明细')).map(textOf).join(' ');
  assert.ok(caption.includes('四版本信息齐备'), `明细 caption 应取 forecast 版本，实际：${caption}`);
  assert.ok(forecast.complete);
});

test('RF-02：区间带摘要/图例/图形/等价表/月度明细五者同源（月份、点预测、P10/P90、口径、版本）', () => {
  const tree = buildReport(context());
  const area = section(tree, 'report-forecast');
  const band = figure(area, '预测期');
  const summary = textOf(findAll(band, (n) => n.attrs.class === 'chart-summary')[0]);
  const legend = textOf(findAll(band, (n) => n.attrs.class === 'hint')[0]);
  const table = textOf(findAll(band, (n) => n.tag === 'table')[0]);
  const visual = textOf(findAll(band, (n) => n.attrs.class === 'chart-visual')[0]);
  const detail = textOf(findAll(area, (n) => n.tag === 'table' && n.attrs.class === 'forecast-table')[0]);
  for (const [name, text] of [['摘要', summary], ['图例', legend], ['等价表', table], ['图形', visual], ['明细', detail]]) {
    assert.ok(text.includes('结构样例月 1'), `${name} 缺同组月份标签`);
    assert.ok(text.includes('100') && text.includes('80') && text.includes('130'), `${name} 缺点预测/P10/P90：${text.slice(0, 160)}`);
    assert.ok(text.includes('零售') && text.includes('四版本信息齐备'), `${name} 缺预测口径/版本：${text.slice(0, 160)}`);
  }
  assert.ok(!summary.includes('P10：待调研确认'), '摘要不得与等价表的区间数值矛盾');
  assert.ok(table.includes('可读文本') || table.includes('点预测｜') || table.includes('结构样例月 1｜点预测'), '等价表须消费逐月可读文本');
});

test('RF-03：历史/实际期趋势图摘要与图例不出现预测分位数', () => {
  const tree = buildReport(context());
  const chart = figure(section(tree, 'report-trend'), '历史/实际期');
  const text = textOf(chart);
  assert.ok(!text.includes('P10：400') && !text.includes('P90：700'), `历史期混入预测区间：${text.slice(0, 200)}`);
  assert.ok(!/区间：P10：/.test(text), '历史期不应呈现预测区间带图例');
  assert.ok(text.includes('历史/实际期'));
});

test('RF-07：点预测越出 P10–P90 区间时显式标记为不完整，不静默通过', () => {
  const outside = normalizeForecastSeries({
    ...forecastRaw,
    points: months.map(() => ({ point: 9999, p10: 10, p50: 20, p90: 30 })),
  });
  assert.equal(outside.complete, false);
  assert.ok(outside.missing.some((m) => /越出|矛盾|区间/.test(m)), JSON.stringify(outside.missing));
  assert.equal(outside.pointWithinInterval, false);
  assert.ok(outside.months.every((m) => m.withinInterval === false));
});

test('RF-08：13 个月与重复月份标签须显式检出，不静默截断或重复 data-month', () => {
  const extra = normalizeForecastSeries({
    ...forecastRaw,
    months: [...months, '结构样例月 13'],
    points: [...forecastRaw.points, { point: 100, p10: 80, p50: 100, p90: 130 }],
  });
  assert.equal(extra.months.length, FORECAST_MONTHS, '仍保留 12 个结构位置');
  assert.equal(extra.extra, 1);
  assert.equal(extra.providedCount, 13);
  assert.equal(extra.complete, false);
  assert.ok(extra.missing.some((m) => /多月|月份/.test(m)), JSON.stringify(extra.missing));
  const duplicated = normalizeForecastSeries({ ...forecastRaw, months: months.map((_, i) => i === 11 ? months[0] : months[i]) });
  assert.equal(duplicated.complete, false);
  assert.ok(duplicated.duplicateMonths.includes('结构样例月 1'));
  assert.ok(duplicated.missing.some((m) => /重复/.test(m)), JSON.stringify(duplicated.missing));
});

test('RF-09：入场渐入只在首次装配生效，后续重绘不重播', () => {
  const css = readFileSync(new URL('../styles/base.css', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.ok(!/\.report-section,?\s*\.glass-nav\s*\{[^}]*animation:\s*report-fade-in/s.test(css),
    '动画不得挂在每次重建的 .report-section 上');
  assert.match(css, /\.report\[data-initial[^\]]*\][^{]*\.report-section\s*\{[^}]*animation:\s*report-fade-in/s);
  assert.match(app, /initial/);
  const first = buildReport({ ...context(), initial: true });
  const next = buildReport(context());
  assert.equal(first.attrs['data-initial'], 'true');
  assert.equal(next.attrs['data-initial'] ?? null, null);
});

test('RF-10：运行期字段级错误关联接线，不再恒为 null', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.ok(/state\.error\s*=\s*\{/.test(app), '应把字段级错误映射为 { category, manufacturer }');
  assert.match(app, /state\.error\s*=\s*null/, '成功路径须清理字段级错误');
});

test('RF-12：draw/applyOutcomes 按 describeSource() 同步 dataNature，避免第二份状态漂移', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const drawBody = app.slice(app.indexOf('function draw()'), app.indexOf('function draw()') + 1200);
  assert.match(drawBody, /dataNature/);
  assert.match(drawBody, /describe\(\)|const source/);
});

test('RF-13：演示态车型明细有表级/行级「演示/样例」标注（不新增数值）', () => {
  const tree = buildReport(context({ demo: true }));
  const cars = section(tree, 'report-cars');
  assert.match(textOf(cars), /演示\/样例，非真实销量/);
  assert.ok(!textOf(tree).includes('演示/样例结构占位'), '不得把夹具内部 note 当作业务名称展示');
});

test('RF-14：混合态（部分角色失败）给出「部分数据可用」静态说明而非单一状态掩盖', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /部分数据可用/);
  assert.match(app, /outcomes\.filter|successes|failures/);
});
