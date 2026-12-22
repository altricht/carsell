/* M-14 / VU-2、VU-3：会话状态、流程编排、任务状态语义与导出同参检查。 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { createSession, PERIODS } from '../state/session.js';
import { createFlows, validateForecastParams } from '../state/flows.js';
import { createContractClient } from '../contract/client.js';
import { normalizeLevelTree, normalizeResult } from '../contract/normalize.js';
import { DEMO_FIXTURE } from '../fixtures/demo.js';

function rig(extra = {}) {
  const session = createSession();
  const client = createContractClient({ fixtureMode: true, fixture: DEMO_FIXTURE, ...extra });
  const flows = createFlows({ client, session });
  return { session, client, flows };
}

test('视口/方向变化与导航折叠不重置业务状态（RESP-7、AC-RESP-07）', () => {
  const s = createSession();
  s.set({ measureType: 'retail', level: '配置层级 A', period: 6, version: 'v-001', scenario: '情景 A', task: { id: 't-1', state: '运行中' } });
  const before = s.get();
  s.setViewport('portrait');
  s.foldNav(true);
  const after = s.get();
  assert.equal(after.viewport, 'portrait');
  assert.equal(after.navFolded, true);
  for (const key of ['measureType', 'level', 'regionLevel', 'period', 'version', 'scenario', 'task']) {
    assert.deepEqual(after[key], before[key], `${key} 不应被视口变化重置`);
  }
  assert.equal(s.queryParams().measure_type, 'retail');
});

test('会话拒绝猜测默认值与非法取值；层级树按配置渲染、未回填不固化粒度（FB-10）', () => {
  const s = createSession();
  s.set({ period: 9, measureType: '未识别口径' });
  assert.equal(s.get().period, null);
  assert.equal(s.get().measureType, null);
  assert.equal(s.get().level, null, '层级树未回填时不给写死的默认层级');
  s.set({ period: 12, measureType: 'export' });
  assert.equal(s.get().period, 12);
  assert.equal(s.get().measureType, 'export');
  assert.deepEqual(PERIODS, [1, 3, 6, 12]);
  const unfilled = normalizeLevelTree({ value: null, source: null, status: 'unfilled' });
  assert.equal(unfilled.configured, false);
  assert.deepEqual(unfilled.levels, []);
  assert.deepEqual(unfilled.regionLevels, []);
  const configured = normalizeLevelTree({
    value: { levels: ['配置层级 A', '配置层级 B'], regionLevels: ['配置区域 A'] },
    source: '主数据与口径字典契约', status: 'filled',
  });
  assert.equal(configured.configured, true);
  assert.deepEqual(configured.levels, ['配置层级 A', '配置层级 B']);
  assert.deepEqual(configured.regionLevels, ['配置区域 A']);
});

test('参数校验缺失即返回明确校验错误，不发起预测', async () => {
  assert.equal(validateForecastParams({ measure_type: 'retail', level: '配置层级 A', period: 3 }).ok, true);
  const { session, flows } = rig();
  const r = await flows.startForecast(session.queryParams());
  assert.equal(r.ok, false);
  assert.equal(r.error.category, 'validation-error');
  assert.match(r.error.detail, /缺少必填项/);
  assert.equal(session.get().task, null);
});

test('F-A 发起与刷新：任务 ID 与状态可见；失败不产生部分结果', async () => {
  const { session, flows } = rig();
  const params = { measure_type: 'retail', level: '配置层级 A', period: 3 };
  const started = await flows.startForecast(params);
  assert.equal(started.ok, true);
  assert.equal(started.task.id, 'demo-task-id');
  assert.equal(session.get().task.state, '待执行');
  const refreshed = await flows.refreshTask();
  assert.equal(refreshed.ok, true);
  const blocked = await flows.loadResults();
  assert.equal(blocked.ok, false);
  assert.equal(blocked.result, undefined);
  assert.match(blocked.notice, /不展示部分结果/);
  // 状态成功后才允许查询，且结果数值仍为占位（夹具不含业务数值）
  session.set({ task: { id: 'demo-task-id', state: '成功' } });
  const loaded = await flows.loadResults();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.result.point, null);
  assert.equal(loaded.result.complete, false);
});

test('跨口径冲突由归一化层拒绝，不返回数值', async () => {
  const { session } = rig();
  session.set({ task: { id: 't', state: '成功' } });
  const fake = createContractClient({
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ data: { items: [{ measure_type: 'retail' }, { measure_type: 'export' }] } }),
    }),
  });
  fake.configure('result-query', 'https://example.invalid/result');
  const flows2 = createFlows({ client: fake, session });
  const conflict = await flows2.loadResults();
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error.category, 'measure-conflict');
  assert.match(conflict.error.message, /跨口径混加被拒绝/);
  assert.equal(conflict.result, undefined);
});

test('写操作需显式确认并给出留痕提示（A11Y-11、F-D/F-E）', async () => {
  const { flows } = rig();
  const unconfirmed = await flows.performWrite('version.freeze', {});
  assert.equal(unconfirmed.ok, false);
  assert.equal(unconfirmed.needsConfirm, true);
  const confirmed = await flows.performWrite('version.rollback', {}, { confirmed: true });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.auditHint, true);
  assert.match(confirmed.notice, /留痕/);
});

test('四要素不齐不导出；齐备时导出同参且请求随附四要素（FB-02/09、FD-C-03、RESP-8）', async () => {
  const { session, flows } = rig();
  session.set({ measureType: 'retail', level: '配置层级 A', period: 6, version: 'v-001', scenario: '情景 A' });
  const before = session.queryParams();
  const blocked = await flows.requestExport(null);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.blocked, true);
  assert.equal(blocked.data, null);
  assert.match(blocked.notice, /不允许导出/);
  const partial = await flows.requestExport(normalizeResult({ measure_type: 'retail', point: 100, interval: { p10: 80, p50: 100, p90: 120 } }));
  assert.equal(partial.blocked, true, '缺假设说明/版本标识仍不得导出');
  const complete = normalizeResult({
    measure_type: 'retail', point: 100, interval: { p10: 80, p50: 100, p90: 120 },
    assumptions: '假设说明样例',
    version: { data_version: 'd', feature_version: 'f', model_version: 'm', params_snapshot: 'p' },
  });
  assert.equal(complete.complete, true);
  let sent = null;
  const c = createContractClient({
    endpoints: { 'report-export-subscription': 'https://example.invalid/export' },
    fetchImpl: async (_u, init) => {
      sent = JSON.parse(init.body);
      return { ok: true, json: async () => ({ data: { export: null, four_elements: null } }) };
    },
  });
  const flows2 = createFlows({ client: c, session });
  const exported = await flows2.requestExport(complete);
  assert.equal(sent.action, 'export.request');
  assert.ok('four_elements' in sent.params, '导出请求应随附四要素而非仅会话参数');
  assert.deepEqual(exported.fourElements, complete.fourElements);
  assert.deepEqual(exported.params, before);
  const loaded = await flows.loadResults();
  assert.deepEqual(loaded.params, exported.params);
  session.setViewport('portrait');
  session.foldNav(true);
  const again = await flows2.requestExport(complete);
  assert.deepEqual(again.params, before, '视口/导航变化不应改变导出参数');
  const fixtureExported = await flows.requestExport(complete);
  assert.ok('four_elements' in fixtureExported.data);
});
