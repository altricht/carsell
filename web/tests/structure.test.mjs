/**
 * 展示层结构与边界的静态 / 单元检查（node:test，零依赖）。
 * 说明：这些是源码结构与纯函数行为检查，不是浏览器可访问性、辅助技术、
 * 视口矩阵或 FAC-01~28 的验收执行记录；标准等级 / 断点 / 支持矩阵仍待 OU-01~03 关闭。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const jsDir = join(src, 'js');

const read = (path) => readFile(path, 'utf8');
const listJs = async () => (await readdir(jsDir)).filter((name) => name.endsWith('.js'));

const {
  PAGES, renderPage, apiBoundaryNote, BUILDERS,
} = await import('../src/js/pages.js');
const {
  getResultContext, getPermissionResult, decide, displayValue, displayFlag,
  displayJudgement, isPending, PENDING_FILL, PENDING_JUDGEMENT, NON_COMMITMENT,
  SM01_STATES, SM02_STATES, SM03_STATES,
} = await import('../src/js/data.js');
const { EQUIVALENT_COLUMNS } = await import('../src/js/result.js');
const { stateLabel, STATE_LABELS } = await import('../src/js/status.js');

test('模块图可解析：所有共享构件模块可直接导入', async () => {
  const files = await listJs();
  assert.equal(files.length, 10);
  for (const file of files) {
    await import(`../src/js/${file}`);
  }
});

test('FAC-01 落点：P-01~10 恰好 10 个页面、编号与标题唯一', () => {
  assert.equal(PAGES.length, 10);
  assert.deepEqual(PAGES.map((p) => p.id),
    ['p-01', 'p-02', 'p-03', 'p-04', 'p-05', 'p-06', 'p-07', 'p-08', 'p-09', 'p-10']);
  assert.equal(new Set(PAGES.map((p) => p.title)).size, 10);
  const allFdc = new Set(PAGES.flatMap((p) => p.fdc));
  assert.equal(allFdc.size, 14);
  for (const page of PAGES) {
    assert.ok(page.fdc.every((id) => /^(0[1-9]|1[0-4])$/.test(id)));
    assert.ok(page.parts.length > 0);
    assert.ok(page.parts.every((part) => typeof BUILDERS[part] === 'function'), `${page.id} 存在未定义构件`);
    assert.ok(page.states.every((state) => state in STATE_LABELS));
  }
  assert.equal(typeof renderPage, 'function');
  assert.match(apiBoundaryNote.toString(), /IV-12/);
});

test('FDC-03 状态原语：七类状态均有文字标签', () => {
  assert.equal(Object.keys(STATE_LABELS).length, 7);
  assert.equal(stateLabel('pending_fill'), PENDING_FILL);
  assert.equal(stateLabel('unknown'), PENDING_FILL);
  assert.ok(Object.keys(SM01_STATES).length >= 7);
  assert.ok(Object.keys(SM02_STATES).length === 4);
  assert.ok(Object.keys(SM03_STATES).length >= 5);
});

test('design.md 2.5：无注入时结果上下文不含任何业务数值', () => {
  const ctx = getResultContext();
  for (const key of ['measure_type', 'p10', 'p50', 'p90', 'point', 'unit', 'horizon',
    'dictionary_version', 'version_ids', 'assumptions', 'generated_at', 'hierarchy_error']) {
    assert.equal(isPending(ctx[key]), true, `${key} 不应有占位数值`);
  }
  assert.equal(displayValue(null), PENDING_FILL);
  assert.equal(displayValue(undefined), PENDING_FILL);
  assert.equal(displayValue(''), PENDING_FILL);
  assert.equal(displayValue(0), '0');
  assert.equal(displayFlag(null), PENDING_FILL);
  assert.equal(displayFlag(false), '否（未换算）');
  assert.equal(displayJudgement(null), PENDING_JUDGEMENT);
  assert.equal(ctx.non_commitment, NON_COMMITMENT);
  assert.equal(ctx.pending_fill, true);
  assert.ok(Object.isFrozen(ctx));
});

test('2.5 同一对象：注入后缺省字段仍为「待回填」，字段由调用方提供', () => {
  globalThis.__CARSELL_RESULT_CONTEXT__ = { measure_type: 'retail' };
  try {
    const ctx = getResultContext();
    assert.equal(ctx.measure_type, 'retail');
    assert.equal(displayValue(ctx.p50), PENDING_FILL);
    assert.equal(ctx.non_commitment, NON_COMMITMENT);
  } finally {
    delete globalThis.__CARSELL_RESULT_CONTEXT__;
  }
});

test('FDC-11：权限来自统一判定来源，无来源时不裁定角色 × 能力矩阵', () => {
  assert.equal(getPermissionResult(), null);
  const unset = decide('launch_forecast');
  assert.equal(unset.allowed, false);
  assert.equal(unset.state, 'pending_fill');
  assert.match(unset.reason, /权限判定结果待回填/);
  globalThis.__CARSELL_PERMISSIONS__ = { capabilities: ['view_results'], denyReason: '越权拒绝：无该操作权限' };
  try {
    assert.equal(decide('view_results').allowed, true);
    const denied = decide('launch_forecast');
    assert.equal(denied.state, 'denied');
    assert.match(denied.reason, /越权拒绝/);
  } finally {
    delete globalThis.__CARSELL_PERMISSIONS__;
  }
});

test('FAC-17 / IV-11 落点：等价表覆盖口径、版本、周期、单位、点预测、区间、版本差异、归因项', () => {
  const labels = EQUIVALENT_COLUMNS.map((c) => c.label);
  for (const label of ['口径', '版本', '周期', '单位', '点预测', 'P10', 'P50', 'P90', '版本差异', '归因项']) {
    assert.ok(labels.includes(label), `缺少列：${label}`);
  }
});

test('FDC-02 / IV-02：上下文条固定可见，含非承诺标注且无折叠入口', async () => {
  const source = await read(join(jsDir, 'result.js'));
  for (const label of ['口径（measure_type）', '是否已换算', '来源口径', '假设说明', 'P10', 'P50', 'P90']) {
    assert.ok(source.includes(label), `缺少上下文项：${label}`);
  }
  assert.ok(source.includes('non-commitment'));
  assert.ok(source.includes('固定可见'));
  assert.ok(source.includes('不提供关闭 / 折叠到不可见的入口'));
});

test('AX / RS 落点：入口页语义、状态公告、焦点与减少动效偏好', async () => {
  const html = await read(join(src, 'index.html'));
  const css = await read(join(src, 'styles.css'));
  assert.match(html, /<html lang="zh-CN">/);
  assert.match(html, /class="skip-link"/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /aria-live="assertive"/);
  for (const token of [':focus-visible', 'prefers-reduced-motion', 'overflow-x: auto', 'aria-current']) {
    assert.ok(css.includes(token) || html.includes(token), `缺少：${token}`);
  }
  const shell = await read(join(jsDir, 'shell.js'));
  assert.match(shell, /aria-label': '主导航'/);
  assert.match(shell, /showModal\(\)/);
  assert.match(shell, /nav\.hidden/);
});

test('接口边界：不新增端点、不自行请求、不换算、不回写', async () => {
  const files = await listJs();
  for (const file of files) {
    const source = await read(join(jsDir, file));
    assert.ok(!source.includes('fetch('), `${file} 不应自行发起请求`);
    assert.ok(!source.includes('XMLHttpRequest'), `${file} 不应自行发起请求`);
    assert.ok(!/https?:\/\//.test(source), `${file} 不应包含端点地址`);
    assert.ok(!source.includes('/api/'), `${file} 不应新增 API 端点`);
  }
  const data = await read(join(jsDir, 'data.js'));
  assert.match(data, /不新增端点/);
  assert.match(data, /不编造占位数字/);
});

test('构建命令：node scripts/build.mjs 产出可运行的静态目录', async () => {
  const output = execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: root, encoding: 'utf8' });
  assert.match(output, /构建完成/);
  for (const rel of ['index.html', 'styles.css', 'js/app.js', 'js/pages.js', 'js/data.js']) {
    const info = await stat(join(root, 'dist', rel));
    assert.ok(info.isFile(), `缺少构建产物：${rel}`);
  }
});

test('package.json：仅声明构建与测试命令，无第三方依赖', async () => {
  const pkg = JSON.parse(await read(join(root, 'package.json')));
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.private, true);
  assert.ok(pkg.scripts.build.includes('scripts/build.mjs'));
  assert.ok(pkg.scripts.test.includes('node --test'));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
});
