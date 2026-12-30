/* M-14 / VU-2 契约适配层自动检查：未知即显式、无猜测默认值、错误映射、四要素齐备。 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PLACEHOLDER, MEASURE_CONFLICT, normalizeResult, normalizeConfig, normalizeInterval,
  normalizeVersion, normalizeMeasureType, normalizeTask, checkMeasureConsistency,
  formatValue, formatInterval,
} from '../contract/normalize.js';
import { normalizeError, errorStatus, ERROR_CATEGORIES } from '../contract/errors.js';
import { createContractClient, SEMANTIC_ACTIONS, CONTRACT_CATEGORIES } from '../contract/client.js';
import { DEMO_FIXTURE } from '../fixtures/demo.js';

test('缺失/未知一律标为未回填，不产生猜测默认值', () => {
  const r = normalizeResult(null);
  assert.equal(r.complete, false);
  assert.equal(r.point, null);
  assert.deepEqual(r.interval, { p10: null, p50: null, p90: null, present: false });
  assert.equal(r.assumptions, null);
  assert.equal(r.version.present, false);
  assert.equal(r.missing.length, 4);
  assert.equal(normalizeMeasureType('unknown-x').configured, false);
  assert.equal(normalizeTask({ state: '不存在的状态' }).state, '未知');
});

test('配置项三元组：未回填时值为 null、显示占位、数值判定关闭', () => {
  /* 仅测归一化结构；以下均为无业务含义的占位，不表示任何已回填阈值或来源（FO-15 仍待确认）。 */
  for (const raw of [null, {}, { value: '值占位' }, { value: '值占位', source: '来源占位' }, { value: PLACEHOLDER, source: '来源占位', status: 'filled' }]) {
    const c = normalizeConfig(raw, '配置项结构占位');
    assert.equal(c.value, null);
    assert.equal(c.status, 'unfilled');
    assert.equal(c.display, PLACEHOLDER);
    assert.equal(c.judgementEnabled, false);
  }
  const filled = normalizeConfig({ value: '值占位', source: '来源占位回填记录', status: 'filled' }, '配置项结构占位');
  assert.equal(filled.status, 'filled');
  assert.equal(filled.judgementEnabled, true);
});

test('跨口径混加被明确拒绝，不静默汇总', () => {
  const conflict = checkMeasureConsistency([{ measure_type: 'retail' }, { measure_type: 'export' }]);
  assert.equal(conflict.ok, false);
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.message, MEASURE_CONFLICT);
  assert.equal(checkMeasureConsistency([{ measure_type: 'retail' }, { measure_type: 'retail' }]).ok, true);
  assert.equal(checkMeasureConsistency([{}]).message, '口径未配置');
});

test('区间与版本不完整时进入占位态，格式化文本含口径与版本', () => {
  const partial = normalizeInterval({ p10: 10, p50: 20 });
  assert.equal(partial.present, false);
  assert.equal(partial.p90, null);
  const v = normalizeVersion({ data_version: 'd', feature_version: 'f' });
  assert.equal(v.present, false);
  const label = normalizeMeasureType('retail').label;
  assert.match(formatValue(null, label), new RegExp(PLACEHOLDER));
  assert.match(formatInterval(partial, label, v.display), /口径：零售/);
  assert.match(formatInterval(partial, label, v.display), /版本：/);
  assert.match(formatInterval(partial, label, v.display), new RegExp(PLACEHOLDER));
});

test('四要素齐备才允许结果呈现；失败不产生部分结果', () => {
  const r = normalizeResult({
    measure_type: 'retail', point: 100,
    interval: { p10: 80, p50: 100, p90: 120 },
    assumptions: '假设说明样例',
    version: { data_version: 'd1', feature_version: 'f1', model_version: 'm1', params_snapshot: 'p1', active_pointer: 'current' },
  });
  assert.equal(r.complete, true);
  assert.deepEqual(r.missing, []);
  assert.equal(r.fourElements.measure, '零售');
  assert.equal(r.version.activePointer, 'current');
  const half = normalizeResult({ measure_type: 'retail', point: 100, interval: { p10: 80, p50: 100, p90: 120 } });
  assert.equal(half.complete, false);
  assert.ok(half.missing.includes('假设说明'));
});

test('错误类别映射为可读提示与可重试标志，不吞错误', () => {
  const conflict = normalizeError({ category: ERROR_CATEGORIES.MEASURE_CONFLICT });
  assert.equal(conflict.message, MEASURE_CONFLICT);
  assert.equal(conflict.renderData, false);
  assert.equal(normalizeError({ code: 'permission_denied' }).category, ERROR_CATEGORIES.PERMISSION_DENIED);
  assert.equal(normalizeError({ code: '未定义码' }).category, ERROR_CATEGORIES.UNKNOWN);
  assert.equal(normalizeError({ category: 'task-failed', detail: '任务失败原因' }).retryable, true);
  assert.equal(errorStatus({ category: 'quality-blocked' }).kind, 'quality-blocked');
});

test('未配置端点时不伪造契约响应；非前端契约类别不可调用', async () => {
  const client = createContractClient();
  assert.equal(client.describeSource().mode, 'contract-unavailable');
  const result = await client.request('results.query', {});
  assert.equal(result.ok, false);
  assert.equal(result.data, null);
  assert.match(result.notice, /契约未配置/);
  assert.equal(SEMANTIC_ACTIONS['results.query'], CONTRACT_CATEGORIES.RESULT_QUERY.id);
  assert.equal(CONTRACT_CATEGORIES.DATA_INGEST.frontendConsumes, false);
  assert.equal(CONTRACT_CATEGORIES.ACTUALS_BACKFILL.frontendConsumes, false);
  assert.equal(CONTRACT_CATEGORIES.DOWNSTREAM.frontendConsumes, false);
  const unknownAction = await client.request('未登记动作');
  assert.equal(unknownAction.ok, false);
  assert.match(unknownAction.error.detail, /未登记的语义动作/);
  assert.equal(SEMANTIC_ACTIONS['data-ingest.write'], undefined);
});

test('演示夹具必须显式开启，且明确标注来源与模式', async () => {
  const implicit = createContractClient({ fixture: DEMO_FIXTURE });
  assert.equal((await implicit.request('results.query')).ok, false);
  const client = createContractClient({ fixtureMode: true, fixture: DEMO_FIXTURE });
  const source = client.describeSource();
  assert.equal(source.mode, 'demo-fixture');
  assert.ok(source.source.includes('结构演示夹具'));
  assert.ok(source.version.length > 0);
  const r = await client.request('results.query');
  assert.equal(r.source, 'demo-fixture');
  assert.equal(r.data.result.point, null);
});

test('请求实现抛错时归一化为可读错误，不产生半成品数值', async () => {
  const client = createContractClient({
    endpoints: { 'result-query': 'https://example.invalid/contract' },
    fetchImpl: async () => { throw new Error('网络不可用'); },
  });
  const r = await client.request('results.query');
  assert.equal(r.ok, false);
  assert.equal(r.data, null);
  assert.equal(r.error.category, 'unknown');
});

/* --- 单页报告月度序列语义角色（FD-IF-2、FAC-FC-02~06） --- */
import {
  CAR_CATEGORIES, FORECAST_MONTHS, normalizeMonthLabels, normalizeForecastSeries,
  normalizeManufacturers, normalizeTrend, normalizeReport, normalizeCarRow,
  selectionInReport, formatForecastRow,
} from '../contract/normalize.js';

test('6 类固定枚举与 12 个月功能范围；月份标签由一处产生且不推断年月', () => {
  assert.deepEqual(CAR_CATEGORIES.map((c) => c.label), ['乘用车', 'SUV', 'MPV', '双门轿跑', '房车', '越野车']);
  assert.equal(FORECAST_MONTHS, 12);
  const empty = normalizeMonthLabels([]);
  assert.equal(empty.length, 12);
  assert.ok(empty.every((m) => !m.configured));
  assert.equal(normalizeMonthLabels(['标签甲'], 1)[0].label, '标签甲');
  const trend = normalizeTrend({ months: ['历史月标签'], points: [{ value: null }] });
  assert.deepEqual(trend.months.map((m) => m.label), ['历史月标签']);
});

test('厂商清单与车型行未知即显式，不杜撰名称或数值', () => {
  const empty = normalizeManufacturers(null);
  assert.equal(empty.present, false);
  assert.match(empty.note, /不杜撰厂商名称/);
  const given = normalizeManufacturers([{ value: 'm', label: '厂商标识占位' }]);
  assert.equal(given.present, true);
  assert.equal(given.options[0].label, '厂商标识占位');
  const car = normalizeCarRow({ car_id: 'c', name: null, category: 'suv', value: null });
  assert.equal(car.category.label, 'SUV');
  assert.equal(car.value, null);
  assert.equal(car.selectable, true);
});

test('12 个月预测：点/区间同源、区间不倒置、缺月/多月不静默通过', () => {
  const raw = {
    months: Array.from({ length: 12 }, (_, i) => `月份标签 ${i + 1}`),
    points: Array.from({ length: 12 }, () => ({ point: 60, p10: 40, p50: 60, p90: 90 })),
    measure_type: 'retail',
    assumptions: '假设说明占位',
    version: { data_version: 'd', feature_version: 'f', model_version: 'm', params_snapshot: 'p' },
  };
  const series = normalizeForecastSeries(raw);
  assert.equal(series.months.length, 12);
  assert.equal(series.inverted, false);
  assert.equal(series.complete, true);
  assert.ok(series.months.every((m) => m.ordered && m.point === 60));
  assert.match(formatForecastRow(series.months[0], normalizeReport(raw)), /口径：零售/);
  raw.points[3] = { point: 60, p10: 95, p50: 60, p90: 20 };
  const inverted = normalizeForecastSeries(raw);
  assert.equal(inverted.inverted, true);
  assert.equal(inverted.complete, false);
  assert.ok(inverted.missing.includes('区间上下限倒置'));
  const partial = normalizeForecastSeries({ ...raw, points: raw.points.slice(0, 3) });
  assert.equal(partial.months.length, 12);
  assert.equal(partial.complete, false);
});

test('单次归一化输出同时承载三件展示与预测区；筛选结果集判定不生成新数值', () => {
  const payload = {
    manufacturers: [],
    cars: [{ car_id: 'c', name: null, category: 'suv', manufacturer: null, value: null }],
    metrics: [{ key: 'm', label: '指标占位', value: null }],
    trend: { months: [], points: [] },
    forecast: { months: [], points: [] },
  };
  const report = normalizeReport(payload, { source: 'contract' });
  assert.equal(report.cars.length, 1);
  assert.equal(report.metrics.length, 1);
  assert.equal(report.trend.present, false);
  assert.equal(report.forecast.months.length, 12);
  assert.equal(selectionInReport(report, 'c'), true);
  assert.equal(selectionInReport(report, 'other'), false);
  assert.equal(report.empty, false);
});
