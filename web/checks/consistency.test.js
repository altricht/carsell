/* FD-V-2：演示夹具隔离、归一化无猜测默认值、状态解耦、同源同口径。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { DEMO_FIXTURE, DEMO_SOURCE, DEMO_VERSION, DEMO_BANNER, demoConfigs } from '../fixtures/demo.js';
import {
  normalizeConfig, normalizeReport, normalizeMonthLabels, normalizeForecastSeries,
  PLACEHOLDER, FORECAST_MONTHS, CAR_CATEGORIES,
} from '../contract/normalize.js';
import { createSession } from '../state/session.js';
import { createContractClient } from '../contract/client.js';
import { createFlows } from '../state/flows.js';

test('演示夹具显式标注来源/版本/性质，并与真实业务数据隔离', () => {
  assert.ok(DEMO_SOURCE.includes('演示夹具'));
  assert.ok(DEMO_VERSION.startsWith('demo-fixture'));
  assert.ok(DEMO_BANNER.includes('演示/样例，非真实销量'));
  assert.ok(DEMO_BANNER.includes(DEMO_SOURCE));
  assert.ok(DEMO_BANNER.includes(DEMO_VERSION));
  assert.equal(DEMO_FIXTURE.source, DEMO_SOURCE);
  assert.equal(DEMO_FIXTURE.version, DEMO_VERSION);
});

test('演示夹具不含业务数值、厂商名清单、年月推断或阈值（FDM-02/04）', () => {
  const src = readFileSync(new URL('../fixtures/demo.js', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/[:=]\s*-?\d+(?:\.\d+)?/.test(src), '夹具不应包含业务数值');
  const master = DEMO_FIXTURE.respond('master.query');
  assert.deepEqual(master.manufacturers, []);
  for (const [key, raw] of Object.entries(demoConfigs())) {
    const c = normalizeConfig(raw, key);
    assert.equal(c.status, 'unfilled');
    assert.equal(c.value, null);
    assert.equal(c.display, PLACEHOLDER);
    assert.equal(c.judgementEnabled, false);
  }
  const overview = DEMO_FIXTURE.respond('results.query', { role: 'report.overview' });
  assert.equal(overview.cars[0].value, null);
  assert.equal(overview.metrics[0].value, null);
  assert.deepEqual(overview.trend.months, []);
  const forecast = DEMO_FIXTURE.respond('results.query', { role: 'report.forecast' });
  assert.equal(forecast.forecast.points.length, FORECAST_MONTHS);
  assert.ok(forecast.forecast.points.every((p) => p.point === null && p.p10 === null && p.p90 === null));
  assert.deepEqual(forecast.forecast.months, [], '不推断年月标签');
});

test('归一化不产生数值默认值，月份标签唯一产生处不推断年月', () => {
  const src = readFileSync(new URL('../contract/normalize.js', import.meta.url), 'utf8');
  assert.ok(!/\|\|\s*0\b/.test(src));
  assert.ok(!/\?\?\s*0\b/.test(src));
  const months = normalizeMonthLabels([]);
  assert.equal(months.length, FORECAST_MONTHS);
  assert.ok(months.every((m) => m.label.startsWith('月份标签未回填') && m.configured === false));
  const given = normalizeMonthLabels(['标签甲', '标签乙'], 2);
  assert.deepEqual(given.map((m) => m.label), ['标签甲', '标签乙']);
  const series = normalizeForecastSeries(DEMO_FIXTURE.respond('results.query', { role: 'report.forecast' }).forecast);
  assert.equal(series.complete, false);
  assert.equal(series.inverted, false);
  assert.equal(series.months.length, FORECAST_MONTHS);
  assert.ok(series.months.every((m) => m.point === null && !m.interval.present));
});

test('单次归一化输出被三件展示与预测区共享，不出现第二数据源', () => {
  const payload = DEMO_FIXTURE.respond('results.query', { role: 'report.overview' });
  const report = normalizeReport(payload, { source: 'demo-fixture' });
  assert.equal(report.cars.length, 1);
  assert.equal(report.metrics.length, 1);
  assert.equal(report.trend.months.length, 0);
  assert.equal(report.source, 'demo-fixture');
  assert.ok(report.note.includes('非真实销量'));
  assert.equal(report.cars[0].value, null);
  assert.ok(report.measure.configured === false);
});

test('呈现状态变化不重置业务状态，查询参数与页面同源（FD-S-2、RV-02）', async () => {
  const session = createSession();
  const client = createContractClient({ fixtureMode: true, fixture: DEMO_FIXTURE });
  const flows = createFlows({ client, session });
  session.set({ category: 'suv', manufacturer: '厂商标识占位', selectedCar: 'structure-slot' });
  const before = session.queryParams();
  session.setViewport('portrait');
  session.foldNav(true);
  assert.deepEqual(session.queryParams(), before);
  assert.deepEqual(session.presentation(), { viewport: 'portrait', navFolded: true });
  const report = (await flows.loadReport()).report;
  assert.equal(report.selectedCar, 'structure-slot');
  assert.equal(session.get().category, 'suv');
  assert.ok(CAR_CATEGORIES.some((c) => c.value === 'suv'));
  session.set({ category: '不存在分类' });
  assert.equal(session.get().category, 'suv', '未知枚举被白名单拒绝');
  session.set({ viewport: 'wide', view: 'v1' });
  assert.equal(session.get().viewport, 'portrait', 'set() 不得写呈现状态');
});

test('归一化报告不产生达标判定，也不含已核实的阈值/换算系数', () => {
  const report = normalizeReport(null);
  const text = JSON.stringify(report);
  assert.ok(!text.includes('已达标') && !text.includes('精度达标'));
  assert.ok(!/换算系数|告警阈值|容差/.test(text));
});
