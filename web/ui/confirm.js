/* M-11 写操作显式确认、可感知结果与可重试/撤销提示（A11Y-2/11、F-D/F-E）。
 * 弹出层支持 Esc 关闭、焦点约束与焦点归还；审计留痕由后端承接，前端不内嵌角色规则。
 */

import { h } from './dom.js';

export function confirmation({
  id = 'confirm-dialog', title = '确认操作', description = '',
  confirmLabel = '确认', cancelLabel = '取消', action = '',
} = {}) {
  return h('div', {
    id, class: 'panel confirm-dialog', role: 'dialog', 'aria-modal': 'true',
    'aria-labelledby': `${id}-title`, 'aria-describedby': `${id}-desc`, hidden: true,
    'data-confirm-action': action,
  },
    h('h3', { id: `${id}-title` }, title),
    h('p', { id: `${id}-desc` }, description || '此操作为写操作，将提交到后端并留痕；请显式确认。'),
    h('p', { class: 'hint' }, '操作结果可感知；失败可重试，需撤销时按后端审计语义另行操作。前端表现不替代鉴权。'),
    h('div', { class: 'row-flow' },
      h('button', { type: 'button', 'data-confirm': 'yes' }, confirmLabel),
      h('button', { type: 'button', 'data-confirm': 'no' }, cancelLabel)),
  );
}

/** Esc 关闭且焦点归还；Tab 在对话框内循环，避免键盘陷阱。 */
export function createConfirmController({ root, onConfirm, onClose, announce }) {
  const dialog = root.querySelector('[role="dialog"]');
  if (!dialog) return null;
  let returnFocusTo = null;

  function close(reason = 'cancel') {
    if (dialog.hidden) return;
    dialog.hidden = true;
    if (returnFocusTo && typeof returnFocusTo.focus === 'function') returnFocusTo.focus();
    if (onClose) onClose(reason);
    if (announce) announce(reason === 'confirm' ? '操作已确认提交' : '已取消操作');
  }

  function open(trigger = null) {
    returnFocusTo = trigger || root.ownerDocument.activeElement;
    dialog.hidden = false;
    dialog.querySelector('[data-confirm="yes"]')?.focus();
    if (announce) announce(`确认对话框已打开：${dialog.getAttribute('aria-labelledby') ? root.querySelector(`#${dialog.getAttribute('aria-labelledby')}`)?.textContent : '写操作'}`);
  }

  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); close('cancel'); return; }
    if (event.key !== 'Tab') return;
    const focusables = [...dialog.querySelectorAll('button, [href], input, select, [tabindex]:not([tabindex="-1"])')]
      .filter((el) => !el.disabled && !el.hidden);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && root.ownerDocument.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && root.ownerDocument.activeElement === last) { event.preventDefault(); first.focus(); }
  });

  dialog.querySelector('[data-confirm="no"]')?.addEventListener('click', () => close('cancel'));
  dialog.querySelector('[data-confirm="yes"]')?.addEventListener('click', async () => {
    /* 先关闭并归还焦点，再执行可能的重绘；重绘后由 bootstrap 按稳定标识归还到等价控件。 */
    const action = dialog.getAttribute('data-confirm-action');
    close('confirm');
    if (onConfirm) await onConfirm(action);
  });

  return { open, close, get dialog() { return dialog; } };
}
