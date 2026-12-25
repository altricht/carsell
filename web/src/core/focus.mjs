/**
 * FD-05 焦点稳定标识：全量重渲染前记录当前焦点控件，渲染后在等价控件上恢复。
 * 只依赖 DOM 最小接口（id / data-* / name / closest），不引入第三方依赖。
 * 目标等级与辅助技术清单待 FE-O-2 关闭，此处只实现机制（FE-B-11）。
 */

/** 由稳定语义属性构造焦点标识；无稳定标识时返回 null（如 <body>）。 */
export function focusKey(el) {
  if (!el || typeof el !== 'object') return null;
  if (el.id) return `id:${el.id}`;
  const action = el.getAttribute?.('data-action');
  if (action) {
    const detail = [
      el.getAttribute('data-entry'), el.getAttribute('data-task'),
      el.getAttribute('data-version'), el.getAttribute('data-node'),
      el.getAttribute('data-depth'), el.getAttribute('data-recover'),
      el.getAttribute('data-recover-kind'),
    ].filter((v) => v !== null && v !== undefined && v !== '');
    return `action:${action}${detail.length ? `|${detail.join('|')}` : ''}`;
  }
  const name = el.getAttribute?.('name');
  if (name) {
    const formId = el.form?.id ?? el.closest?.('form')?.id ?? '';
    return `field:${formId}:${name}`;
  }
  return null;
}

export function captureFocus(doc) {
  return focusKey(doc?.activeElement);
}

export function findByFocusKey(doc, key) {
  if (!key || !doc?.querySelectorAll) return null;
  for (const el of doc.querySelectorAll('*')) {
    if (focusKey(el) === key) return el;
  }
  return null;
}

/** 渲染后恢复焦点；等价控件不存在时回退到主内容地标，避免焦点落到 <body>。 */
export function restoreFocus(doc, key, fallbackId = 'main') {
  if (!key) return false;
  const target = findByFocusKey(doc, key) ?? doc.getElementById?.(fallbackId);
  if (!target || typeof target.focus !== 'function') return false;
  try { target.focus({ preventScroll: true }); } catch { target.focus(); }
  return true;
}
