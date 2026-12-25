/**
 * FD-05 可访问性横切基座：动态状态播报（消息队列）、抽屉/面板焦点管理、Esc 关闭与焦点返回、
 * 表单错误与字段关联、当前导航项状态。目标等级/辅助技术清单待 FE-O-2 关闭，
 * 这里只实现机制，不宣称符合某等级（FE-B-11）。
 */
import { focusKey } from './focus.mjs';

let lastAnnouncement = '';
let triggerSeq = 0;
const queues = new WeakMap();

/**
 * 同一 aria-live 区的播报按队列逐条写入，避免同 tick 内「先清空 + setTimeout」互相覆盖，
 * 使状态终态/进度/告警的具体文案都能被辅助技术感知（FE-AC-18）。
 */
export function announce(region, text) {
  if (!region || !text || text === lastAnnouncement) return;
  lastAnnouncement = text;
  let queue = queues.get(region);
  if (!queue) { queue = { items: [], timer: null }; queues.set(region, queue); }
  queue.items.push(text);
  if (queue.timer !== null) return text;

  const step = () => {
    queue.timer = null;
    const next = queue.items.shift();
    if (!next) return;
    region.textContent = '';
    queue.timer = globalThis.setTimeout(() => {
      queue.timer = null;
      // 仅当该条仍是本轮最后被排入的可见消息时写入；队列逐条推进。
      region.textContent = next;
      if (queue.items.length) queue.timer = globalThis.setTimeout(step, 0);
    }, 0);
  };
  queue.timer = globalThis.setTimeout(step, 0);
  return text;
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function focusable(container) {
  return [...container.querySelectorAll(FOCUSABLE)].filter((el) => !el.hidden && el.offsetParent !== null);
}

function findDialogTrigger(doc, dialog) {
  const key = dialog.dataset.triggerKey;
  if (key) {
    // 按稳定语义标识在新 DOM 中定位等价控件（触发控件可能已被重渲染替换）。
    for (const el of doc.querySelectorAll('*')) {
      if (focusKey(el) === key) return el;
    }
  }
  const id = dialog.dataset.triggerId;
  if (id) {
    const el = doc.getElementById(id);
    if (el) return el;
  }
  // 触发控件被重渲染销毁时，回退到主内容地标而非让焦点停在隐藏面板内。
  return doc.getElementById('main');
}

export function openDialog(dialog, trigger) {
  if (!dialog) return;
  const doc = dialog.ownerDocument ?? document;
  // 无 id 的触发控件补稳定 id 与语义标识，供关闭时在新 DOM 中定位等价控件。
  if (trigger && !trigger.id) trigger.id = `dialog-trigger-${++triggerSeq}`;
  if (trigger) {
    trigger.setAttribute('data-dialog-trigger', '1');
    dialog.dataset.triggerKey = focusKey(trigger) ?? '';
  } else dialog.dataset.triggerKey = '';
  dialog.hidden = false;
  dialog.dataset.triggerId = trigger?.id ?? '';
  const first = focusable(dialog)[0] ?? dialog;
  first.focus();
}

export function closeDialog(dialog, focusTarget) {
  if (!dialog) return;
  const doc = dialog.ownerDocument ?? document;
  dialog.hidden = true;
  const trigger = focusTarget ?? findDialogTrigger(doc, dialog);
  if (trigger && typeof trigger.focus === 'function') trigger.focus();
}

/** 抽屉/面板内 Tab 循环，避免键盘陷阱之外的焦点逃逸。 */
export function trapFocus(event, dialog) {
  if (event.key !== 'Tab' || !dialog || dialog.hidden) return false;
  const items = focusable(dialog);
  if (items.length === 0) return false;
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault(); last.focus(); return true;
  }
  if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault(); first.focus(); return true;
  }
  return false;
}

export function setFieldError(field, message) {
  if (!field) return;
  const id = `${field.id || field.name}-error`;
  let hint = document.getElementById(id);
  if (!hint) {
    hint = document.createElement('span');
    hint.id = id;
    hint.className = 'field-error';
    field.insertAdjacentElement('afterend', hint);
  }
  hint.textContent = message;
  field.setAttribute('aria-invalid', 'true');
  const describedBy = new Set((field.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean));
  describedBy.add(id);
  field.setAttribute('aria-describedby', [...describedBy].join(' '));
  field.focus();
}

export function clearFieldErrors(form) {
  if (!form) return;
  for (const el of form.querySelectorAll('.field-error')) el.textContent = '';
  for (const el of form.querySelectorAll('[aria-invalid="true"]')) {
    el.removeAttribute('aria-invalid');
    // 同步移除仅由错误提示添加的 aria-describedby 引用，避免指向空 <span>。
    const rest = (el.getAttribute('aria-describedby') ?? '')
      .split(/\s+/).filter(Boolean).filter((id) => !/-error$/.test(id));
    if (rest.length) el.setAttribute('aria-describedby', rest.join(' '));
    else el.removeAttribute('aria-describedby');
  }
}

export function setCurrentNav(nav, route) {
  if (!nav) return;
  for (const link of nav.querySelectorAll('[data-route]')) {
    if (link.dataset.route === route) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}
