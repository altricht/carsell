/* 单页报告筛选区（FD-M-7、FP-03/FP-04、FA11Y-03、FRESP-05）。
 * 车型分类 6 类固定枚举 + 「全部/未选择」附加状态；厂商分类是独立控件、正交可组合。
 * 两个控件各自可清除，清除只改目标维度；标签/说明/错误关联在折叠与重排后保留。
 */

import { h } from './dom.js';
import { PLACEHOLDER, JUDGEMENT_DISABLED, CAR_CATEGORIES, MANUFACTURER_UNFILLED } from '../contract/normalize.js';

/** 单个控件：label[for] + aria-describedby（说明/错误）+ aria-required + aria-invalid。 */
export function formField({
  name, label, description = '', required = false, options = [], value = null,
  disabled = false, error = null, placeholder = PLACEHOLDER, control = 'select',
} = {}) {
  const id = `field-${name}`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [description ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');
  const attrs = {
    id, name, 'aria-describedby': describedBy || null,
    'aria-required': required ? 'true' : null,
    'aria-invalid': error ? 'true' : null,
    disabled: disabled || null,
    'data-fill-status': disabled ? 'unfilled' : 'filled',
  };
  const ctl = control === 'input'
    ? h('input', { ...attrs, type: 'text', value: value ?? '', placeholder: disabled ? PLACEHOLDER : placeholder })
    : h('select', attrs,
        h('option', { value: '' }, disabled ? PLACEHOLDER : '全部/未选择'),
        ...options.map((opt) => h('option', {
          value: String(opt.value), selected: value !== null && String(value) === String(opt.value) ? true : null,
        }, opt.label)));
  return h('div', { class: 'field' },
    h('label', { for: id }, label,
      required ? h('span', { class: 'required-mark' }, '（必填）') : null),
    description ? h('p', { class: 'hint', id: hintId }, description) : null,
    ctl,
    error ? h('p', { class: 'error-text', id: errorId, role: 'alert' }, String(error)) : null,
    disabled ? h('p', { class: 'hint' }, `该项未回填，以「${PLACEHOLDER}」占位并禁用数值判定：${JUDGEMENT_DISABLED}`) : null,
  );
}

/** 清除单个维度的按钮：键盘可达、目标明确，不与呈现偏好变更混为一条规则。 */
function clearButton(dimension, label) {
  return h('button', {
    type: 'button', class: 'clear-filter', 'data-action': 'clear-filter',
    'data-dimension': dimension, 'aria-label': `清除${label}筛选，仅重置该维度`,
  }, `清除${label}`);
}

/** 两个独立筛选控件；厂商清单来自归一化数据，未回填时占位/禁用且不杜撰厂商名。 */
export function reportFilters(session, { master = null, error = null } = {}) {
  const s = session.get();
  const manufacturerOptions = master?.options || [];
  return h('div', { class: 'report-filters', role: 'group', 'aria-label': '报告筛选维度' },
    h('div', { class: 'card filter-card' },
      h('h3', {}, 'A-3a 车型分类'),
      formField({
        name: 'category', label: '车型分类',
        description: '固定 6 类：乘用车、SUV、MPV、双门轿跑、房车、越野车；「全部/未选择」为附加状态',
        options: CAR_CATEGORIES.map((c) => ({ value: c.value, label: c.label })),
        value: s.category, error: error?.category,
      }),
      clearButton('category', '车型分类'),
      h('p', { class: 'hint' }, '选择分类后，车型明细、概览指标与月度趋势图在同一筛选状态下联动。'),
    ),
    h('div', { class: 'card filter-card' },
      h('h3', {}, 'A-3b 厂商分类'),
      formField({
        name: 'manufacturer', label: '厂商分类',
        description: '独立筛选维度，与车型分类正交、可组合；厂商清单与归属来自归一化数据',
        options: manufacturerOptions,
        value: s.manufacturer, disabled: !master?.present,
        error: error?.manufacturer,
      }),
      clearButton('manufacturer', '厂商分类'),
      master?.present ? null
        : h('p', { class: 'hint', role: 'note' }, `${MANUFACTURER_UNFILLED}：不杜撰厂商名称，控件以占位/禁用态呈现。`),
    ),
  );
}
