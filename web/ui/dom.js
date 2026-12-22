/* 包级共享 helper（无领域 receiver）：极小的结构描述符 → DOM 渲染器。
 * 采用描述符而非框架，使 M-14 的静态/行为检查可在 Node 内置 test runner 中执行；
 * 呈现载体可整体替换（DP-F6 / FD-A2），不引入组件库或构建管线。
 */

/** 生成结构描述符；attrs 中的 on* 为事件处理器，其余按 DOM 属性写出。 */
export function h(tag, attrs = {}, ...children) {
  const flat = children.flat(Infinity).filter(
    (c) => c !== null && c !== undefined && c !== false && c !== ''
  );
  return {
    tag,
    attrs: { ...attrs },
    children: flat.map((c) =>
      typeof c === 'object' && c !== null && 'tag' in c ? c : String(c)
    ),
  };
}

/** 深度遍历描述符（含自身）。 */
export function walk(node, visit) {
  if (!node || typeof node !== 'object' || !('tag' in node)) return;
  visit(node);
  for (const child of node.children || []) walk(child, visit);
}

/** 收集满足条件的描述符。 */
export function findAll(node, predicate) {
  const found = [];
  walk(node, (n) => { if (predicate(n)) found.push(n); });
  return found;
}

/** 拼接静态文本，用于检查可访问名称、四要素与替代摘要。 */
export function textOf(node) {
  let text = '';
  walk(node, (n) => {
    for (const child of n.children || []) if (typeof child === 'string') text += child + ' ';
  });
  return text.replace(/\s+/g, ' ').trim();
}

/** 把描述符渲染为真实 DOM 节点。 */
export function render(node, doc = globalThis.document) {
  if (typeof node === 'string' || typeof node === 'number') {
    return doc.createTextNode(String(node));
  }
  const el = doc.createElement(node.tag);
  for (const [key, value] of Object.entries(node.attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'disabled' || key === 'hidden' || key === 'selected' || key === 'checked') {
      if (value === true) el.setAttribute(key, '');
      if (value === true && key in el) el[key] = true;
    } else if (key === 'value') {
      el.value = value;
      el.setAttribute('value', String(value));
    } else {
      el.setAttribute(key, value === true ? '' : String(value));
    }
  }
  for (const child of node.children || []) el.appendChild(render(child, doc));
  return el;
}

/** 清空并以描述符替换容器内容。 */
export function mount(container, node) {
  container.replaceChildren();
  if (node) container.appendChild(render(node, container.ownerDocument));
}
