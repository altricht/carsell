/* FD-V-1：单页报告静态结构 / 协作落位 / 边界扫描（FAC-IA、FAC-BND、FAC-DEP）。
 * 只是静态夹具，不是浏览器、辅助技术、视口走查或 FAC「通过」结论。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CAR_CATEGORIES, FORECAST_MONTHS } from '../contract/normalize.js';
import { REPORT_ANCHORS } from '../ui/layout.js';

const WEB = fileURLToPath(new URL('../', import.meta.url));

function walkFiles(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walkFiles(full, acc);
    else acc.push(full);
  }
  return acc;
}
const files = walkFiles(WEB);
const jsFiles = files.filter((f) => f.endsWith('.js'));
const read = (p) => readFileSync(p, 'utf8');
const rel = (f) => relative(WEB, f).replace(/\\/g, '/');

test('单页骨架：语言声明、跳转链接、唯一导航地标、主内容区、统一播报区、标题与 noscript', () => {
  const html = read(join(WEB, 'index.html'));
  assert.match(html, /<html lang="zh-CN">/);
  assert.match(html, /class="skip-link" href="#app-main"/);
  assert.match(html, /<nav id="app-nav"[^>]*aria-label="报告页内定位"/);
  assert.equal((html.match(/<nav\b/g) || []).length, 1);
  assert.match(html, /<main id="app-main"/);
  assert.match(html, /<h1>报告<\/h1>/);
  assert.match(html, /<title>汽车销量预测系统 · 报告<\/title>/);
  assert.match(html, /id="status-live"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /<script type="module" src="\.\/app\.js">/);
  assert.match(html, /<noscript>/);
  assert.ok(!html.includes('http://') && !html.includes('https://'), '页面不引入外部依赖/CDN');
  assert.ok(!/api[_-]?key|token|password|secret/i.test(html), '页面不含凭据');
});

test('8 视图 / 多入口已移除：无注册表、无视图文件、无 hash 路由', () => {
  const app = read(join(WEB, 'app.js'));
  assert.ok(!files.some((f) => rel(f) === 'views/index.js'));
  assert.ok(!files.some((f) => /^views\/v[1-8]\.js$/.test(rel(f))));
  assert.ok(files.some((f) => rel(f) === 'views/report.js'));
  assert.ok(!app.includes('hashchange') && !app.includes('location.hash'));
  assert.ok(!app.includes('VIEWS') && !app.includes('route('));
  assert.ok(!/data-view=|VIEW_IDS/.test(app));
  const nav = read(join(WEB, 'ui/layout.js'));
  assert.ok(!nav.includes('aria-current') && !nav.includes('data-view'));
  assert.deepEqual(REPORT_ANCHORS.map((a) => a.id), [
    'report-filters', 'report-metrics', 'report-trend', 'report-cars', 'report-forecast', 'report-notes',
  ]);
});

test('车型分类恰为固定 6 类，核心预测范围为 12 个月', () => {
  assert.deepEqual(CAR_CATEGORIES.map((c) => c.label), ['乘用车', 'SUV', 'MPV', '双门轿跑', '房车', '越野车']);
  assert.equal(CAR_CATEGORIES.length, 6);
  assert.equal(FORECAST_MONTHS, 12);
});

test('前端取数路径唯一：HTTP 请求只出现在契约适配层，client.request 只在流程编排层', () => {
  const shipped = jsFiles.filter((f) => !rel(f).startsWith('checks/'));
  const withFetch = shipped.filter((f) => /\bfetch\s*\(|globalThis\.fetch|XMLHttpRequest|WebSocket\(/.test(read(f)));
  assert.deepEqual(withFetch.map(rel), ['contract/client.js']);
  const callers = shipped.filter((f) => /client\.request\(/.test(read(f))).map(rel).sort();
  assert.deepEqual(callers, ['state/flows.js']);
});

test('不含后端领域实现、不直连数据底座存储', () => {
  const forbidden = /CREATE TABLE|INSERT INTO|SELECT .* FROM|indexedDB|localStorage|sessionStorage|\.fit\(|train_model|feature_store|sqlalchemy|psycopg|pymysql/i;
  const shipped = jsFiles.filter((f) => !rel(f).startsWith('checks/'));
  for (const f of shipped) assert.ok(!forbidden.test(read(f)), `${rel(f)} 含后端/存储实现特征`);
  assert.ok(!files.some((f) => /\.(py|sql)$/.test(f)), 'web/ 内不得出现 Python/SQL 实现');
});

test('未回填数值、建议阈值、换算系数、断点与凭据不入代码', () => {
  const banned = [
    /WAPE\s*[<>=!:]+\s*\d/, /Bias\s*容差\s*[:=]\s*\d/, /覆盖率\s*[:=]\s*0\.\d/,
    /换算系数\s*[:=]\s*\d/, /阈值\s*[:=]\s*\d+(?:\.\d+)?/,
    /@media\s*\(\s*(max|min)-width/i,
    /gh[pousr]_[A-Za-z0-9]{20,}/, /Bearer\s+[A-Za-z0-9._-]{20,}/,
  ];
  for (const f of files.filter((x) => /\.(js|css|html|json|md)$/.test(x))) {
    const src = read(f);
    for (const pattern of banned) assert.ok(!pattern.test(src), `${rel(f)} 命中禁止模式 ${pattern}`);
  }
});

test('样式实现六项设计语言的结构性落点与横切机制，不声明设备断点', () => {
  const css = read(join(WEB, 'styles/base.css'));
  assert.match(css, /flex-wrap:\s*wrap/);
  assert.match(css, /repeat\(auto-fit/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /@media \(forced-colors: active\)/);
  assert.match(css, /backdrop-filter/);
  assert.match(css, /--radius-card/);
  assert.match(css, /@keyframes report-fade-in/);
  assert.match(css, /font-weight:\s*lighter/);
  assert.ok(!/@media\s*\(\s*(max|min)-width/i.test(css));
});

test('交付文档与走查清单齐备', () => {
  assert.ok(files.some((f) => rel(f) === 'checks/walkthrough.md'));
  assert.ok(files.some((f) => rel(f) === 'README.md'));
  const pkg = JSON.parse(read(join(WEB, 'package.json')));
  assert.equal(pkg.scripts.test, 'node --test checks/*.test.js');
});
