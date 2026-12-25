/**
 * 前端机制性单元与静态检查（node --test，无第三方依赖）。
 * 对应 design.md FD-01~FD-12 的机制落点；不构成 FE-AC / AC / DC 验收或等级符合判定。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => join(root, 'src', p);
const read = (p) => readFile(join(root, p), 'utf8');

import {
  MEASURE_TYPES, MEASURE_LABELS, PENDING_TEXT, assertSameMeasure, consistencyState,
  intervalValidity, measureLabel, qualityLabel, validateMeasure,
} from '../src/core/rules.mjs';
import { FILTER_FIELDS, createStore, normalizeState, parseState, rejectCrossMeasure, serializeState } from '../src/core/state.mjs';
import { numberContext, renderExport, renderNumber, renderNumberText } from '../src/core/format.mjs';
import { STATUS_KINDS, classifyError, statusView } from '../src/core/status.mjs';
import { createAdapter, WRITE_ACTIONS } from '../src/core/adapter.mjs';
import { ROLES, STATUS_DEMOS, createDemoProvider, roleMenu } from '../src/core/demo.mjs';
import { chartFigure } from '../src/core/components.mjs';
import { ROUTES, mainRoutes } from '../src/core/pages.mjs';

const base = { measure: 'retail', version: 'V-0001', phase: '预测', interval: 'P10 10 / P50 12 / P90 14' };

test('FD-12 六口径枚举与中文标签按 measures.py 对齐', () => {
  assert.equal(MEASURE_TYPES.length, 6);
  assert.deepEqual(MEASURE_TYPES, ['wholesale', 'retail', 'insurance', 'delivery', 'order', 'export']);
  assert.deepEqual(Object.values(MEASURE_LABELS), ['批发', '零售', '上险', '交付', '订单', '出口']);
  assert.equal(measureLabel('RETAIL '), '零售');
  assert.throws(() => validateMeasure('unknown'), /未知口径/);
});

test('FD-12 跨口径混加拒绝、不内置换算系数与阈值', async () => {
  assert.equal(assertSameMeasure([{ measure_type: 'retail' }, { measure_type: 'retail' }]), 'retail');
  assert.throws(() => assertSameMeasure([{ measure_type: 'retail' }, { measure_type: 'order' }]), /跨口径混加被拒绝/);
  const result = rejectCrossMeasure('retail', ['retail', 'order']);
  assert.equal(result.rejected, true);
  assert.equal(result.measure, 'retail'); // 保留原筛选
  assert.match(result.message, /换算并标注/);
  const rules = await read('src/core/rules.mjs');
  assert.doesNotMatch(rules, /换算系数\s*[:=]\s*\d/);
  assert.doesNotMatch(rules, /达标线\s*[:=]\s*\d/);
});

test('FD-09/12 区间有效性、一致性三态与质量标识', () => {
  assert.equal(intervalValidity({ p10: 10, p50: 12, p90: 14 }), true);
  assert.equal(intervalValidity({ p10: 18, p50: 12, p90: 10 }), false);
  assert.equal(consistencyState({ toleranceProvided: false }), PENDING_TEXT);
  assert.equal(consistencyState({ toleranceProvided: true, differenceWithinTolerance: true }), '一致');
  assert.equal(qualityLabel('dirty'), '脏数据（质量规则未通过）');
});

test('FD-02 筛选字段覆盖 3.4 全部字段、口径必选单选', () => {
  assert.deepEqual(FILTER_FIELDS, [
    'measure_type', 'product_level', 'region_level', 'horizon', 'window',
    'powertrain', 'price_band', 'version_id', 'scenario_id', 'annotation',
  ]);
  assert.equal(normalizeState({}).measure_type, 'wholesale');
  assert.throws(() => normalizeState({ measure_type: ['retail', 'order'] }), /必选且单选/);
  assert.throws(() => normalizeState({ measure_type: 'bogus' }), /未知口径/);
});

test('FD-02 序列化可复现、任一字段变化全页同步通知', () => {
  const state = normalizeState({ measure_type: 'insurance', horizon: '12', window: '回测窗口（滚动原点）', annotation: '质量标注' });
  const query = serializeState(state);
  assert.deepEqual(parseState(query), state);
  assert.deepEqual(parseState(`?${query}`), state);
  const store = createStore();
  let calls = 0;
  let last = null;
  store.subscribe((next) => { calls += 1; last = next; });
  for (const field of FILTER_FIELDS) {
    store.set({ [field]: field === 'measure_type' ? 'export' : `测试-${field}` });
  }
  assert.equal(calls, FILTER_FIELDS.length);
  assert.equal(last.measure_type, 'export');
  assert.equal(last.annotation, '测试-annotation');
  assert.equal(store.serialize(), serializeState(store.get()));
});

test('FD-03 数值四要素、文本等价物与导出同源，禁止无口径裸数字', () => {
  const text = renderNumberText({ ...base, value: 12 });
  for (const part of ['12', '口径：零售', '区间 P10', '版本 V-0001', '历史/预测分界：预测', '预测 ≠ 目标']) {
    assert.ok(text.includes(part), `缺少 ${part}`);
  }
  const html = renderNumber({ ...base, value: 12, sample: true });
  assert.match(html, /aria-label="[^"]*口径：零售[^"]*"/);
  assert.match(html, /data-measure="retail"/);
  assert.match(html, /演示样例数据/);
  assert.equal(renderNumberText({ ...base, value: 12 }), text);
  assert.throws(() => renderNumberText({ ...base, measure: null }), /禁止无口径裸数字/);
  assert.throws(() => renderNumberText({ ...base, version: '' }), /版本标识/);
  const exportText = renderExport(normalizeState({ measure_type: 'retail', version_id: 'V-0001' }), [{ ...base, value: 12 }]);
  assert.ok(exportText.includes('口径：零售'));
  // 同源按列核对：不再用「文本切割后是否被包含」这种会漏掉列错位的弱断言（IR-04/IR-12）。
  const [intro, header, ...lines] = exportText.split('\n');
  assert.ok(intro.includes('演示导出'));
  assert.equal(header.split('\t').length, 9);
  assert.equal(lines.length, 1);
  const cols = lines[0].split('\t');
  assert.equal(cols.length, 9);
  assert.equal(cols[0], '12');
  assert.equal(cols[1], `口径：${numberContext({ ...base, value: 12 }).label}`);
  assert.equal(cols[2], numberContext({ ...base, value: 12 }).intervalText);
  assert.equal(cols[3], '版本 V-0001');
  assert.equal(cols[5], numberContext({ ...base, value: 12 }).hint);
  assert.ok(cols[8].includes('版本=V-0001'));
  for (const word of ['已达标', '符合某等级', '已覆盖某清单', '超标']) {
    assert.ok(!text.includes(word) && !exportText.includes(word));
  }
});

test('FD-04 五态 + 区间异常 + 质量态均有文案、动作、快照与播报', () => {
  for (const kind of STATUS_KINDS.filter((k) => k !== 'ok')) {
    const view = statusView(kind, normalizeState());
    assert.ok(view.title && view.message, kind);
    assert.ok(view.actions.length > 0, kind);
    assert.ok(view.live.includes(view.title), kind);
    assert.match(view.snapshotText, /筛选快照：口径/);
    assert.ok(view.snapshot.measure_type);
  }
  assert.equal(classifyError({ kind: 'timeout' }), 'timeout');
  assert.equal(classifyError({ kind: 'forbidden' }), 'forbidden');
  assert.equal(classifyError({ kind: 'network-or-query' }), 'failed');
  assert.equal(classifyError({ kind: 'validation' }), 'validation');
  assert.equal(statusView('ok').title, '');
});

test('FD-07 幂等、写操作集中审计、读操作不写基准', async () => {
  let commits = 0;
  const spy = createDemoProvider();
  const originalCommit = spy.commit;
  spy.commit = async (...args) => { commits += 1; return originalCommit(...args); };
  const adapter = createAdapter(spy, { actor: '测试账号（脱敏）', now: () => '测试时间' });
  const payload = { measure_type: 'retail', horizon: '3', scenario_params: '演示参数' };
  const first = await adapter.startForecast(payload);
  const second = await adapter.startForecast({ ...payload });
  assert.equal(second.duplicate, true);
  assert.equal(second.taskId, first.taskId);
  assert.equal(commits, 1); // 重复提交不产生重复写操作/结果
  await adapter.read('forecast', normalizeState());
  assert.equal(commits, 1);
  const events = adapter.auditLog();
  assert.equal(events.length, 1);
  assert.equal(events[0].action, '发起预测');
  for (const key of ['actor', 'time', 'action', 'object', 'before', 'after']) assert.ok(key in events[0]);
  await assert.rejects(() => adapter.write('未登记操作'), /未登记的写操作/);
  assert.ok(WRITE_ACTIONS.includes('冻结版本') && WRITE_ACTIONS.includes('订阅配置'));
  const task = await adapter.taskStatus(first.taskId);
  assert.equal(task.status, '运行');
  const done = await adapter.taskStatus(first.taskId);
  assert.equal(done.status, '成功');
  assert.ok(done.versionId.startsWith('V-'));
});

test('FD-08 任务失败与重跑入口、状态播报机制', async () => {
  const messages = [];
  const adapter = createAdapter(createDemoProvider(), { announce: (m) => messages.push(m) });
  const { taskId } = await adapter.startForecast({ measure_type: 'order', simulate_failure: true });
  await adapter.taskStatus(taskId);
  const failed = await adapter.taskStatus(taskId);
  assert.equal(failed.status, '失败');
  assert.ok(failed.reason);
  assert.ok(messages.some((m) => m.includes('终态：失败')));
  const rerun = await adapter.rerun(taskId);
  assert.equal(rerun.status, '排队');
  assert.ok(adapter.auditLog().some((e) => e.object.includes('重跑')));
});

test('FD-09 图表文本等价物、区间异常不渲染区间带', () => {
  const provider = createDemoProvider();
  const state = normalizeState({ version_id: 'V-0001' });
  const normal = chartFigure(provider.read('forecast', state), state);
  assert.match(normal, /band-line/);
  assert.match(normal, /<caption>/);
  assert.match(normal, /aria-label="[^"]*文本等价/);
  assert.match(normal, /预测 ≠ 目标/);
  const inverted = chartFigure(provider.read('forecast', { ...state, annotation: '演示：构造区间倒置' }), state);
  assert.doesNotMatch(inverted, /band-line/);
  assert.match(inverted, /区间下界 > 上界/);
  assert.match(inverted, /口径：批发/); // 保留点预测与语境条
});

test('FD-09/10 四类分层 × 分周期、无达标结论、阈值待回填', () => {
  const provider = createDemoProvider();
  const accuracy = provider.read('accuracy');
  assert.equal(accuracy.rows.length, 4 * 4 * 7);
  assert.equal(new Set(accuracy.rows.map((r) => r.lifecycle)).size, 4);
  assert.equal(new Set(accuracy.rows.map((r) => r.horizon)).size, 4);
  assert.equal(accuracy.thresholds, PENDING_TEXT);
  assert.ok(accuracy.rows.every((r) => r.value === PENDING_TEXT));
  const text = JSON.stringify(accuracy);
  assert.doesNotMatch(text, /已达标|达标线\s*[:=]\s*\d/);
  assert.ok(accuracy.notes.some((n) => n.includes('train = series[:origin]')));
  assert.ok(accuracy.baselines.some((b) => b.note.includes('模块默认值')));
  assert.equal(provider.read('versions').rows.length, 4);
  assert.equal(provider.read('hierarchy').tolerance, PENDING_TEXT);
  assert.equal(provider.read('scenarios').baseline.readonly, true);
  assert.equal(provider.read('ingest').rows.length, 3);
});

test('FD-01/10 页面与视图装配齐全（7 类主页面 + 附属视图）', async () => {
  assert.equal(mainRoutes().length, 7);
  assert.equal(ROUTES.length, 12);
  assert.equal(ROLES.length, 6);
  assert.equal(STATUS_DEMOS.length, 8);
  const provider = createDemoProvider();
  const store = createStore();
  const adapter = createAdapter(provider);
  const ctx = { adapter, provider, store, role: '系统管理员', roles: ROLES, demoStatus: 'ok', task: null, trail: ['集团'], auditFilter: '' };
  for (const route of ROUTES) {
    assert.ok(route.title && route.code, route.id);
    const html = await route.view(store.get(), ctx);
    assert.ok(html.length > 60, `${route.id} 空白页`);
    assert.match(html, /<h2|<section/, `${route.id} 缺少层级标题/区块`);
  }
  assert.ok(roleMenu('系统管理员').includes('admin'));
  assert.ok(!roleMenu('管理层').includes('forecast'));
});

test('FD-05/06 静态可访问性与响应式机制落点', async () => {
  const html = await read('src/index.html');
  for (const part of ['lang="zh-CN"', 'name="viewport"', 'class="skip-link"', 'role="banner"', 'aria-label="主导航"', 'aria-label="数值语境条', 'aria-live="polite"', 'role="status"', 'role="dialog"', 'aria-modal="true"', '<main', '<h1 id="page-title"']) {
    assert.ok(html.includes(part), `index.html 缺少 ${part}`);
  }
  assert.match(html, /<script type="module" src="\.\/app\.mjs"/);
  assert.match(html, /<link rel="stylesheet" href="\.\/styles\.css"/);
  const css = await read('src/styles.css');
  for (const part of [':focus-visible', 'prefers-reduced-motion', 'prefers-contrast', '@media', 'overflow-x: auto', 'grid-template-columns: repeat(auto-fit']) {
    assert.ok(css.includes(part), `styles.css 缺少 ${part}`);
  }
  assert.doesNotMatch(css, /position:\s*fixed[^;]*width:\s*\d{3}px/);
  await stat(src('core/a11y.mjs'));
  const a11y = await read('src/core/a11y.mjs');
  for (const part of ['Escape', 'trapFocus', 'aria-describedby', 'aria-invalid', 'aria-current']) {
    assert.ok(a11y.includes(part) || html.includes(part) || (await read('src/app.mjs')).includes(part), part);
  }
});

test('FD-01 应用入口模块图可解析、动作与路由引用均有落点', async () => {
  const old = globalThis.document;
  globalThis.document = { readyState: 'loading', addEventListener() {} };
  try { await import('../src/app.mjs'); } finally { globalThis.document = old; }
  const app = await read('src/app.mjs');
  const components = await read('src/core/components.mjs');
  const pages = await read('src/core/pages.mjs');
  const html = await read('src/index.html');
  const sources = `${components}\n${pages}\n${html}`;
  const actions = new Set([...sources.matchAll(/data-action="([^"]+)"/g)].map((m) => m[1]));
  for (const action of actions) assert.ok(app.includes(`case '${action}'`), `缺少动作处理 ${action}`);
  const hrefs = new Set([...sources.matchAll(/href="#\/([^"]+)"/g)].map((m) => m[1]).filter((v) => !v.includes('${')));
  for (const href of hrefs) assert.ok(ROUTES.some((r) => r.id === href), `缺少路由 ${href}`);
});

test('构建产物只含运行所需静态资源', async () => {
  const built = await read('scripts/build.mjs');
  assert.match(built, /cp\(src, dist/);
  assert.match(built, /\.env\|credential\|secret/);
  for (const f of ['index.html', 'styles.css', 'app.mjs', 'core/rules.mjs', 'core/pages.mjs']) {
    await stat(join(root, 'dist', f));
  }
});
