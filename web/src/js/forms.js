/** FDC-04 表单与校验原语（AX-06、IV-10、FAC-03/15、IF-01/06）。 */
import { el } from './dom.js';
import { announce } from './status.js';

/** 只做界面层必填 / 输入校验；后端校验规则与业务参数不在此实现。 */
export function createForm({ id, legend, fields, submitLabel = '提交', onSubmit }) {
  const form = el('form', { id, novalidate: true });
  const summary = el('div', {
    class: 'error-summary',
    role: 'alert',
    tabindex: '-1',
    hidden: true,
    'aria-label': '错误摘要',
  });
  const fieldNodes = new Map();

  const fieldset = el('fieldset', {}, el('legend', { text: legend }));
  for (const field of fields) {
    const inputId = `${id}-${field.name}`;
    const hintId = `${inputId}-hint`;
    const errorId = `${inputId}-error`;
    let input;
    if (field.type === 'select') {
      input = el('select', { id: inputId, name: field.name, required: !!field.required });
      for (const option of field.options || []) {
        input.append(el('option', { value: option.value }, option.label));
      }
    } else {
      input = el('input', {
        id: inputId,
        name: field.name,
        type: field.type || 'text',
        required: !!field.required,
        autocomplete: 'off',
      });
    }
    input.setAttribute('aria-describedby', `${hintId} ${errorId}`);
    const error = el('p', { class: 'field-error', id: errorId });
    fieldNodes.set(field.name, { input, error, label: field.label });
    fieldset.append(el('div', { class: 'field' }, [
      el('label', { for: inputId }, `${field.label}${field.required ? '（必填）' : ''}`),
      el('p', { class: 'hint', id: hintId, text: field.hint || '填写或选择后可提交。' }),
      input,
      error,
    ]));
  }
  form.append(summary, fieldset, el('button', { type: 'submit' }, submitLabel));

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const errors = [];
    for (const [name, { input, error, label }] of fieldNodes) {
      const invalid = input.required && !input.value.trim();
      input.setAttribute('aria-invalid', String(invalid));
      error.textContent = invalid ? `${label}未填写，请补全后再提交。` : '';
      if (invalid) errors.push({ name, id: input.id, label });
    }
    if (errors.length) {
      summary.replaceChildren(
        el('strong', { text: `发现 ${errors.length} 项错误：` }),
        el('ul', {}, errors.map((item) => el('li', {},
          el('a', {
            href: `#${item.id}`,
            onclick: (clickEvent) => {
              clickEvent.preventDefault();
              fieldNodes.get(item.name).input.focus();
            },
          }, `定位到${item.label}`)))),
      );
      summary.hidden = false;
      summary.focus();
      announce(`提交未通过校验，发现 ${errors.length} 项错误。`, true);
      return;
    }
    summary.hidden = true;
    summary.replaceChildren();
    const values = Object.fromEntries(
      Array.from(fieldNodes, ([name, { input }]) => [name, input.value.trim()]),
    );
    onSubmit(values);
  });

  return el('section', { class: 'panel', 'aria-label': legend }, [
    el('h2', { text: legend }),
    form,
  ]);
}
