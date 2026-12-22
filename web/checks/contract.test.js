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
