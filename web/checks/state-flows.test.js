/* FD-V-2：报告流程、筛选联动、单选预测、脱离结果集清理、错误/重试语义。
 * 结果为 Node 内置夹具的机制性观察，不是浏览器/辅助技术/视口走查或 FAC 通过结论。 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { createSession } from '../state/session.js';
import { createContractClient, SEMANTIC_ACTIONS } from '../contract/client.js';
import { createFlows, REPORT_ROLES } from '../state/flows.js';
import { DEMO_FIXTURE } from '../fixtures/demo.js';
import { FORECAST_MONTHS, normalizeReport, selectionInReport } from '../contract/normalize.js';

function harness({ fixtureMode = true, endpoints = {}, fetchImpl } = {}) {
  const session = createSession();
  const client = createContractClient({ fixtureMode, fixture: DEMO_FIXTURE, endpoints, fetchImpl });
  const flows = createFlows({ client, session });
  const calls = [];
  const original = client.request.bind(client);
  client.request = async (action, params) => { calls.push({ action, params }); return original(action, params); };
  return { session, client, flows, calls };
}

test('报告能力只使用已登记语义动作，以查询参数语义角色表达', async () => {
  const { flows, calls } = harness();
  await flows.loadMaster();
  await flows.loadReport();
  await flows.loadForecast('structure-slot');
  assert.ok(calls.every((c) => c.action === 'master.query' || c.action === 'results.query'));
  assert.ok(Object.values(SEMANTIC_ACTIONS).includes('result-query'));
  assert.equal(calls[0].params.role, REPORT_ROLES.MASTER);
  assert.equal(calls[1].params.role, REPORT_ROLES.OVERVIEW);
  assert.equal(calls[2].params.role, REPORT_ROLES.FORECAST);
  assert.equal(calls[2].params.car_id, 'structure-slot');
});

test('筛选维度正交：三种组合分别作为查询参数，不互相覆盖', async () => {
  const { session, flows, calls } = harness();
  session.set({ category: 'suv' });
  await flows.loadReport();
  session.set({ manufacturer: '厂商标识占位' });
  await flows.loadReport();
  session.set({ category: null });
  await flows.loadReport();
  const filters = calls.map((c) => c.params).filter((p) => p.role === REPORT_ROLES.OVERVIEW);
  assert.deepEqual(filters.map((p) => [p.category, p.manufacturer]), [
    ['suv', null], ['suv', '厂商标识占位'], [null, '厂商标识占位'],
  ]);
});

test('契约未配置时显式 notice，且不产生任何业务数值', async () => {
  const { flows } = harness({ fixtureMode: false });
  const master = await flows.loadMaster();
  const report = await flows.loadReport();
  const forecast = await flows.loadForecast('structure-slot');
  assert.equal(master.ok, false);
  assert.match(master.notice, /契约未配置/);
  assert.equal(report.ok, false);
  assert.equal(report.report.empty, true);
  assert.equal(forecast.ok, false);
  assert.equal(forecast.forecast, null);
  assert.ok(report.report.metrics.every((m) => m.value === null));
});

test('演示夹具下报告三件与 12 个月预测结构齐备，但数值均为 null', async () => {
  const { flows } = harness();
  const report = await flows.loadReport();
  const forecast = await flows.loadForecast('structure-slot');
  assert.equal(report.ok, true);
  assert.equal(report.report.cars.length, 1);
  assert.equal(report.report.metrics.length, 1);
  assert.equal(report.report.cars[0].value, null);
  assert.equal(forecast.ok, true);
  assert.equal(forecast.forecast.months.length, FORECAST_MONTHS);
  assert.ok(forecast.forecast.months.every((m) => m.point === null && !m.interval.present && m.ordered));
  assert.equal(forecast.forecast.complete, false);
});

test('单选校验、改选与脱离结果集按同一规则清理，不残留旧数值', async () => {
  const { session, flows } = harness();
  assert.ok(flows.validateSelection(null) !== null);
  assert.equal(flows.validateSelection('structure-slot'), null);
  session.set({ selectedCar: 'structure-slot' });
  const inSet = normalizeReport(DEMO_FIXTURE.respond('results.query', { role: 'report.overview' }));
  assert.equal(selectionInReport(inSet, 'structure-slot'), true);
  assert.deepEqual(flows.reconcileSelection(inSet), { cleared: false, carId: 'structure-slot' });
  const emptySet = normalizeReport(null);
  assert.deepEqual(flows.reconcileSelection(emptySet), { cleared: true, carId: 'structure-slot' });
  assert.equal(session.get().selectedCar, null);
});

test('区间上下限倒置被显式标记，不静默呈现矛盾区间', () => {
  const inverted = {
    forecast: {
      months: ['月份甲'],
      points: [{ point: 60, p10: 90, p50: 60, p90: 10 }],
      measure_type: 'retail',
      version: { data_version: 'd', feature_version: 'f', model_version: 'm', params_snapshot: 'p' },
      assumptions: '假设说明占位',
    },
  };
  const series = normalizeReport({ forecast: inverted.forecast }).forecast;
  assert.equal(series.inverted, true);
  assert.ok(series.missing.includes('区间上下限倒置'));
  assert.equal(series.complete, false);
});

test('请求实现抛错归一化为可读错误，不产生半成品预测', async () => {
  const { flows } = harness({
    fixtureMode: false,
    endpoints: { 'result-query': 'https://example.invalid/contract' },
    fetchImpl: async () => { throw new Error('网络不可用'); },
  });
  const report = await flows.loadReport();
  assert.equal(report.ok, false);
  assert.equal(report.report.empty, true);
  assert.equal(report.error.category, 'unknown');
  const forecast = await flows.loadForecast('structure-slot');
  assert.equal(forecast.forecast, null);
});
