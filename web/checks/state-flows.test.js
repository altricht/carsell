/* M-14 / VU-2、VU-3：会话状态、流程编排、任务状态语义与导出同参检查。 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { createSession, PERIODS, LEVELS } from '../state/session.js';
import { createFlows, validateForecastParams } from '../state/flows.js';
import { createContractClient } from '../contract/client.js';
import { DEMO_FIXTURE } from '../fixtures/demo.js';

function rig(extra = {}) {
  const session = createSession();
  const client = createContractClient({ fixtureMode: true, fixture: DEMO_FIXTURE, ...extra });
  const flows = createFlows({ client, session });
  return { session, client, flows };
}

test('视口/方向变化与导航折叠不重置业务状态（RESP-7、AC-RESP-07）', () => {
  const s = createSession();
  s.set({ measureType: 'retail', level: '车系', period: 6, version: 'v-001', scenario: '情景 A', task: { id: 't-1', state: '运行中' } });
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

test('会话拒绝猜测默认值与非法取值', () => {
  const s = createSession();
  s.set({ period: 9, measureType: '未识别口径' });
  assert.equal(s.get().period, null);
  assert.equal(s.get().measureType, null);
  s.set({ period: 12, measureType: 'export' });
  assert.equal(s.get().period, 12);
  assert.equal(s.get().measureType, 'export');
  assert.deepEqual(PERIODS, [1, 3, 6, 12]);
  assert.deepEqual(LEVELS, ['集团', '品牌', '车系', '车型款']);
});

test('参数校验缺失即返回明确校验错误，不发起预测', async () => {
  assert.equal(validateForecastParams({ measure_type: 'retail', level: '集团', period: 3 }).ok, true);
  const { session, flows } = rig();
  const r = await flows.startForecast(session.queryParams());
  assert.equal(r.ok, false);
  assert.equal(r.error.category, 'validation-error');
  assert.match(r.error.detail, /缺少必填项/);
  assert.equal(session.get().task, null);
});

test('F-A 发起与刷新：任务 ID 与状态可见；失败不产生部分结果', async () => {
  const { session, flows } = rig();
  const params = { measure_type: 'retail', level: '集团', period: 3 };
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

test('导出与页面取数同一组参数，随附四要素（FHB-6、RESP-8、VU-6）', async () => {
  const { session, flows } = rig();
  session.set({ measureType: 'retail', level: '品牌', period: 6, version: 'v-001', scenario: '情景 A' });
  const exported = await flows.requestExport();
  assert.deepEqual(exported.params, session.queryParams());
  const loaded = await flows.loadResults();
  assert.deepEqual(loaded.params, exported.params);
  assert.ok('four_elements' in exported.data);
});
