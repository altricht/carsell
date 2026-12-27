/**
 * 静态展示层构建：把 src/ 中「运行所需的内容」装配到 dist/。
 * 无第三方依赖、无网络请求、无环境变量注入，构建产物仅为静态文件。
 */
import { cp, mkdir, readFile, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const dist = join(root, 'dist');

const required = ['index.html', 'styles.css', 'js/app.js'];

for (const rel of required) {
  await readFile(join(src, rel), 'utf8');
}

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await cp(join(src, 'index.html'), join(dist, 'index.html'));
await cp(join(src, 'styles.css'), join(dist, 'styles.css'));
await cp(join(src, 'js'), join(dist, 'js'), { recursive: true });

const html = await readFile(join(dist, 'index.html'), 'utf8');
if (!/<html[^>]*lang="zh-CN"/.test(html)) {
  throw new Error('构建失败：入口页缺少 lang="zh-CN"');
}
if (!/id="app"/.test(html) || !/aria-live="polite"/.test(html)) {
  throw new Error('构建失败：入口页缺少应用根节点或状态公告区');
}

console.log(`构建完成：${dist}`);
