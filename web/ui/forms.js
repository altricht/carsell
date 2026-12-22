/* M-08 参数/配置/订阅控件：可访问名称、说明、必填标识、错误关联、占位/禁用（A11Y-3、RESP-5）。 */

import { h } from './dom.js';
import { PLACEHOLDER, MEASURE_TYPES, JUDGEMENT_DISABLED, levelTreeOf } from '../contract/normalize.js';
import { PERIODS } from '../state/session.js';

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
        h('option', { value: '' }, disabled ? PLACEHOLDER : '请选择'),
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

/** 口径/层级/周期/区域/版本/情景共享筛选区；视口变化不移除标签与可访问名称。 */
export function parameterForm(session, { error = null, configs = {} } = {}) {
  const s = session.get();
  /* 层级选项由「值 / 来源 / 回填状态」配置项驱动；未回填只给占位与禁用态（FB-10、FD-C-04）。 */
  const tree = levelTreeOf(configs);
  const treeHint = tree.configured
    ? `层级树按配置渲染；来源：${tree.source}；回填状态：已回填`
    : '启用层级、区域层级深度与最小粒度待 FE-O-13 / FD-O-08 裁决；未回填时占位并禁用数值判定';
  return h('section', { class: 'form-panel', 'aria-label': '预测参数与筛选' },
    h('h3', {}, '预测参数与筛选'),
    h('div', { class: 'row-flow' },
      formField({
        name: 'measure_type', label: '口径', required: true,
        description: '每笔销量事实带口径标识；跨口径混加被拒绝（口径换算规则未双签不可启用）',
        options: MEASURE_TYPES.map((m) => ({ value: m.value, label: m.label })),
        value: s.measureType, error: error?.measure_type,
      }),
      formField({
        name: 'level', label: '车型层级', required: true,
        description: treeHint,
        options: tree.levels.map((v) => ({ value: v, label: v })), value: s.level,
        disabled: !tree.configured, error: error?.level,
      }),
      formField({
        name: 'region_level', label: '区域层级',
        description: treeHint,
        options: tree.regionLevels.map((v) => ({ value: v, label: v })), value: s.regionLevel,
        disabled: !tree.configured, error: error?.region_level,
      }),
      formField({
        name: 'period', label: '预测周期（月）', required: true,
        description: 'FR-05 的滚动预测周期 1 / 3 / 6 / 12 个月',
        options: PERIODS.map((v) => ({ value: v, label: `${v} 个月` })),
        value: s.period, error: error?.period,
      }),
      formField({
        name: 'version', label: '版本',
        description: '按版本查询；当前生效版本指针以版本管理视图为准',
        options: [], value: s.version,
        disabled: !configs.versionConfigured,
      }),
      formField({
        name: 'scenario', label: '情景',
        description: '情景假设需标注，基准结果为只读快照',
        options: [], value: s.scenario,
        disabled: !configs.scenarioConfigured,
      }),
    ),
  );
}
