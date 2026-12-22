/* M-14 / VU-1、VU-7：静态结构与协作落位检查（AC-FC-01/03/04、A11Y-1/7/10、RESP-1/2）。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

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

test('页面骨架：语言声明、跳转链接、唯一导航地标、主内容区与统一播报区', () => {
  const html = read(join(WEB, 'index.html'));
  assert.match(html, /<html lang="zh-CN">/);
  assert.match(html, /class="skip-link" href="#app-main"/);
  assert.match(html, /<nav id="app-nav"[^>]*aria-label="看板视图导航"/);
  assert.match(html, /<main id="app-main"/);
  assert.match(html, /id="status-live"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /<script type="module" src="\.\/app\.js">/);
  assert.match(html, /<noscript>/);
  assert.ok(!html.includes('http://') && !html.includes('https://'), '页面不引入外部依赖/CDN');
  assert.ok(!/api[_-]?key|token|password|secret/i.test(html), '页面不含凭据');
});

test('前端取数路径唯一：HTTP 请求只出现在契约适配层（AC-FC-01）', () => {
  const shipped = jsFiles.filter((f) => !rel(f).startsWith('checks/'));
  const withFetch = shipped.filter((f) => /\bfetch\s*\(|globalThis\.fetch|XMLHttpRequest|WebSocket\(/.test(read(f)));
  assert.deepEqual(withFetch.map(rel), ['contract/client.js']);
  const callers = shipped.filter((f) => /client\.request\(/.test(read(f))).map(rel).sort();
  assert.deepEqual(callers, ['state/flows.js'], '仅 L1 编排可调用 L0 契约动作；视图与 bootstrap 不自行取数');
});

test('carsell 前端不含后端领域实现、不直连数据底座存储（AC-FC-03、FHB-7）', () => {
  const forbidden = /CREATE TABLE|INSERT INTO|SELECT .* FROM|indexedDB|localStorage|sessionStorage|\.fit\(|train_model|feature_store|sqlalchemy|psycopg|pymysql/i;
  const shipped = jsFiles.filter((f) => !rel(f).startsWith('checks/'));
  for (const f of shipped) assert.ok(!forbidden.test(read(f)), `${rel(f)} 含后端/存储实现特征`);
  const backendNames = /(^|\/)(model|training|ingest|etl|feature_engineering|storage|repository)\.js$/i;
  for (const f of files) assert.ok(!backendNames.test(rel(f)), `${rel(f)} 疑似后端领域落位`);
  assert.ok(!files.some((f) => /\.(py|sql)$/.test(f)), 'web/ 内不得出现 Python/SQL 实现');
});

test('未回填数值、建议阈值、换算系数、断点与凭据不入代码（AC-FC-04、AC-R5、FO-1/2/15）', () => {
  const banned = [
    /WAPE\s*[<>=!:]+\s*\d/, /Bias\s*容差\s*[:=]\s*\d/, /覆盖率\s*[:=]\s*0\.\d/,
    /换算系数\s*[:=]\s*\d/, /阈值\s*[:=]\s*\d+(?:\.\d+)?/,
    /@media\s*\(\s*(max|min)-width/i,
    /gh[pousr]_[A-Za-z0-9]{20,}/, /Bearer\s+[A-Za-z0-9._-]{20,}/,
  ];
  for (const f of files.filter((x) => /\.(js|css|html|json)$/.test(x))) {
    const src = read(f);
    for (const pattern of banned) assert.ok(!pattern.test(src), `${rel(f)} 命中禁止模式 ${pattern}`);
  }
});

test('层级树不冻结业务层级取值与最小粒度（F-04；FB-10、FE-O-13 待裁决）', () => {
  /* 启用层级/区域层级深度待 FE-O-13 / FD-O-08 裁决；代码与夹具均不得写死取值或用深比较冻结。 */
  /* 用转义构造，避免本夹具自身含有被检查的业务层级字面量。 */
  const banned = ['\u96c6\u56e2', '\u54c1\u724c', '\u8f66\u7cfb', '\u8f66\u578b\u6b3e',
    '\u5168\u56fd', '\u5927\u533a', '\u7701', '\u57ce\u5e02'];
  for (const f of jsFiles) {
    const src = read(f);
    for (const word of banned) assert.ok(!src.includes(word), `${rel(f)} 出现写死的业务层级取值「${word}」`);
  }
  assert.ok(read(join(WEB, 'contract/normalize.js')).includes('normalizeLevelTree'));
});

test('样式实现流动布局、焦点可见与减少动效，不声明设备断点（RESP-1/3、A11Y-2/7）', () => {
  const css = read(join(WEB, 'styles/base.css'));
  assert.match(css, /flex-wrap:\s*wrap/);
  assert.match(css, /repeat\(auto-fit/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.ok(!/@media\s*\(\s*(max|min)-width/i.test(css));
});

test('8 个视图文件与注册表一一对应，文档与检查夹具齐备', () => {
  const index = read(join(WEB, 'views/index.js'));
  for (let i = 1; i <= 8; i += 1) assert.match(index, new RegExp(`import v${i} from '\\./v${i}\\.js'`));
  for (let i = 1; i <= 8; i += 1) assert.ok(files.some((f) => rel(f) === `views/v${i}.js`));
  assert.ok(files.some((f) => rel(f) === 'checks/walkthrough.md'));
  assert.ok(files.some((f) => rel(f) === 'README.md'));
});
