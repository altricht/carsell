/* M-14 / VU-2、VU-6：演示夹具隔离、导出一致性与归一化无猜测默认值。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { DEMO_FIXTURE, DEMO_SOURCE, DEMO_VERSION, DEMO_BANNER, demoConfigs } from '../fixtures/demo.js';
import { normalizeConfig, normalizeResult, PLACEHOLDER } from '../contract/normalize.js';
import { createSession } from '../state/session.js';
import { createContractClient } from '../contract/client.js';
import { createFlows } from '../state/flows.js';

test('演示夹具显式标注来源与版本、与真实业务数据隔离', () => {
  assert.ok(DEMO_SOURCE.includes('演示夹具'));
  assert.ok(DEMO_VERSION.startsWith('demo-fixture'));
  assert.ok(DEMO_BANNER.includes('非真实业务数据'));
  assert.ok(DEMO_BANNER.includes(DEMO_SOURCE));
  assert.ok(DEMO_BANNER.includes(DEMO_VERSION));
  assert.equal(DEMO_FIXTURE.source, DEMO_SOURCE);
  assert.equal(DEMO_FIXTURE.version, DEMO_VERSION);
});

test('演示夹具不含业务数值、阈值、容差或换算系数（DR-7、AC-FC-04）', () => {
  const src = readFileSync(fileURLToPath(new URL('../fixtures/demo.js', import.meta.url)), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  // 只检查代码中的数值字面量赋值；注释里的需求编号（M-13、DR-7）不属于业务数值。
  assert.ok(!/[:=]\s*-?\d+(?:\.\d+)?/.test(src), '夹具不应包含业务数值');
  for (const action of ['results.query', 'results.level', 'results.deviation', 'results.versions']) {
    const payload = DEMO_FIXTURE.respond(action);
    assert.equal(payload.result.point, null);
    assert.deepEqual(payload.result.interval, { p10: null, p50: null, p90: null });
    assert.equal(payload.result.assumptions, null);
    assert.equal(payload.result.version.data_version, null);
  }
  const configs = demoConfigs();
  for (const [key, raw] of Object.entries(configs)) {
    if (typeof raw !== 'object' || raw === null) continue;
    const c = normalizeConfig(raw, key);
    assert.equal(c.status, 'unfilled');
    assert.equal(c.value, null);
    assert.equal(c.display, PLACEHOLDER);
    assert.equal(c.judgementEnabled, false);
  }
});

test('归一化不产生数值默认值：不完整结果一律占位', () => {
  const src = readFileSync(fileURLToPath(new URL('../contract/normalize.js', import.meta.url)), 'utf8');
  assert.ok(!/\|\|\s*0\b/.test(src), '归一化层不得用 0 作为数值兜底');
  assert.ok(!/\?\?\s*0\b/.test(src), '归一化层不得用 0 作为数值兜底');
  const r = normalizeResult(DEMO_FIXTURE.respond('results.query').result);
  assert.equal(r.complete, false);
  assert.equal(r.point, null);
  assert.equal(r.version.present, false);
});

test('四要素门禁：不齐不导出；齐备时同参且导出输出随附四要素；视口变化后仍同参', async () => {
  const session = createSession();
  const client = createContractClient({ fixtureMode: true, fixture: DEMO_FIXTURE });
  const flows = createFlows({ client, session });
  session.set({ measureType: 'retail', level: '配置层级 A', regionLevel: '配置区域 A', period: 12, version: 'v-001' });
  const before = session.queryParams();
  const blocked = await flows.requestExport();
  assert.equal(blocked.ok, false);
  assert.equal(blocked.data, null);
  assert.match(blocked.notice, /不允许导出/);
  const complete = normalizeResult({
    measure_type: 'retail', point: 100, interval: { p10: 80, p50: 100, p90: 120 },
    assumptions: '假设说明样例',
    version: { data_version: 'd', feature_version: 'f', model_version: 'm', params_snapshot: 'p' },
  });
  const exported = await flows.requestExport(complete);
  const loaded = await flows.loadResults();
  assert.deepEqual(exported.params, before);
  assert.deepEqual(loaded.params, before);
  assert.ok('four_elements' in exported.data);
  assert.equal(exported.data.four_elements.measure, '零售');
  session.setViewport('portrait');
  session.foldNav(true);
  const exportedAgain = await flows.requestExport(complete);
  assert.deepEqual(exportedAgain.params, before, 'RESP-8：视口/导航变化不应改变导出参数');
});
