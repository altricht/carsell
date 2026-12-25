/**
 * 前端构建（FD-10 交付形态）：只做静态资源装配 + 入口完整性校验。
 * 仅使用 Node 核心模块，无第三方依赖、无网络访问、无密钥或本地配置注入。
 */
import { cp, mkdir, readFile, readdir, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const dist = join(root, 'dist');

const REQUIRED = [
  'index.html',
  'styles.css',
  'app.mjs',
  'core/rules.mjs',
  'core/state.mjs',
  'core/format.mjs',
  'core/status.mjs',
  'core/a11y.mjs',
  'core/focus.mjs',
  'core/adapter.mjs',
  'core/demo.mjs',
  'core/components.mjs',
  'core/pages.mjs',
];

for (const rel of REQUIRED) {
  try {
    await stat(join(src, rel));
  } catch {
    throw new Error(`构建失败：缺少必需文件 src/${rel}`);
  }
}

const html = await readFile(join(src, 'index.html'), 'utf8');
const refs = [...html.matchAll(/(?:src|href)="(\.\/[^"?#]+)"/g)].map((m) => m[1]);
for (const ref of refs) {
  try {
    await stat(join(src, ref.replace(/^\.\//, '')));
  } catch {
    throw new Error(`构建失败：index.html 引用不存在 ${ref}`);
  }
}

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await cp(src, dist, { recursive: true });

async function listFiles(dir, prefix = '') {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await listFiles(join(dir, entry.name), rel)));
    else out.push(rel);
  }
  return out;
}

const files = await listFiles(dist);
if (files.some((f) => /^\.env|credential|secret/i.test(f))) {
  throw new Error('构建失败：产物中出现本地配置或凭据文件');
}

console.log(`build ok: ${files.length} files -> ${dist}`);
