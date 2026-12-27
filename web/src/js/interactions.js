/** FDC-08 层级路径与下钻、FDC-09 情景变量与命名保存、FDC-13 版本状态与写操作留痕。 */
import { el } from './dom.js';
import { SM02_STATES, displayValue, getActions, getVersion } from './data.js';
import { dataTable } from './table.js';
import { announce } from './status.js';

/** FDC-08：可见层级路径与键盘可达的逐层下钻；城市层不硬编码（OU-07 / F-09）。 */
export function drilldownPanel(ctx) {
  const path = Array.isArray(ctx.hierarchy_path) ? ctx.hierarchy_path : [];
  const trail = el('nav', { class: 'breadcrumb panel', 'aria-label': '层级路径' }, [
    el('h2', { text: '层级路径' }),
    path.length
      ? el('ol', {}, path.map((item, index) => el('li', {},
          el('button', { type: 'button', 'aria-current': index === path.length - 1 ? 'location' : null },
            String(item)))))
      : el('p', { class: 'panel-note', text: '层级路径待回填：既有结果查询接口未提供层级数据，不生成推测层级。' }),
    el('p', { class: 'panel-note', text: '路径层级由主数据与结果接口给出；是否包含城市层随 O7 / OU-07 关闭结论调整，此处不硬编码。' }),
  ]);
  for (const button of trail.querySelectorAll('button')) {
    button.addEventListener('click', () => announce(`已选择层级：${button.textContent}。下钻结果与汇总视图同源。`));
  }
  return el('div', { class: 'page-grid' }, [
    el('div', { class: 'span-all' }, trail),
    el('section', { class: 'panel', 'aria-label': '层级一致性误差' }, [
      el('h2', { text: '层级一致性误差（单独报告）' }),
      el('p', { text: displayValue(ctx.hierarchy_error) }),
      el('p', { class: 'panel-note', text: '下钻与汇总视图同源；误差由应用服务层给出，前端不自行汇总（IV-06、BR-06）。' }),
    ]),
  ]);
}

/** FDC-09：变量调节有键盘等价方式、命名保存 ≥2 情景、基准版本号 / 快照全程可见且不变。 */
export function scenarioPanel(ctx) {
  const baseline = displayValue(ctx.version_ids);
  const saved = [];
  const list = el('ul', {}, el('li', { text: '尚未保存情景：请命名保存至少两个情景后再查看逐层级差异。' }));
  const tableHost = el('div');

  const nameInput = el('input', { id: 'scenario-name', type: 'text', autocomplete: 'off' });
  const save = el('button', { type: 'button' }, '命名保存情景');
  save.addEventListener('click', () => {
    const name = nameInput.value.trim();
    if (!name) {
      announce('情景名称未填写，请先填写名称再保存。', true);
      nameInput.focus();
      return;
    }
    saved.push({ name, baseline });
    nameInput.value = '';
    list.replaceChildren(...saved.map((item) => el('li', { text: `${item.name}（基准版本：${item.baseline}）` })));
    if (saved.length >= 2) {
      tableHost.replaceChildren(dataTable({
        id: 'scenario-compare',
        caption: '基准与情景逐层级差异（等价数据表）',
        columns: [
          { key: 'name', label: '情景名称' },
          { key: 'baseline', label: '基准版本号' },
          { key: 'horizon', label: '周期' },
          { key: 'point', label: '点预测' },
          { key: 'diff', label: '逐层级差异' },
        ],
        rows: saved.map((item) => ({
          name: item.name, baseline: item.baseline, horizon: null, point: null, diff: null,
        })),
        regionLabel: '情景逐层级差异表（可键盘滚动）',
      }));
    }
    announce(`已保存情景「${name}」，基准版本保持为 ${baseline}。`);
  });

  return el('section', { class: 'panel', 'aria-label': '情景模拟与对比' }, [
    el('h2', { text: '情景模拟与对比' }),
    el('p', {}, [el('strong', { text: '基准版本号 / 结果快照：' }), baseline, '（对比全程不变）']),
    el('div', { class: 'field' }, [
      el('label', { for: 'scenario-name' }, '情景名称（必填）'),
      el('p', { class: 'hint', id: 'scenario-name-hint', text: '仅保存名称与基准版本，不生成任何业务数值。' }),
      nameInput,
    ]),
    el('p', { class: 'panel-note', text: '变量调节使用标准表单控件（键盘等价）；未回填变量标注「不参与计算」，不参与任何数值生成。' }),
    el('div', { class: 'button-row' }, save),
    el('h3', { text: '已保存情景' }),
    list,
    tableHost,
  ]);
}

/** FDC-13：冻结后编辑入口不可用且原因可读；写操作后显示操作人与版本记录入口。 */
export function versionPanel() {
  const version = getVersion();
  const state = version?.status || null;
  const frozen = state === 'frozen';
  const edit = el('button', { type: 'button', disabled: frozen }, '编辑版本');
  const actions = getActions();
  const replayReady = typeof actions.replay === 'function';
  const replay = el('button', { type: 'button', disabled: !version || !replayReady }, '重放历史版本');
  replay.addEventListener('click', () => {
    const action = getActions().replay;
    if (typeof action !== 'function') {
      announce('动作未接入，未提交任何请求。', true);
      return;
    }
    action(version);
    announce('已提交重放请求，等待既有接口返回逐指标 / 逐层级比对记录。');
  });

  return el('section', { class: 'panel', 'aria-label': '版本状态与写操作留痕' }, [
    el('h2', { text: '版本状态与写操作留痕' }),
    el('p', {}, [el('strong', { text: '版本状态：' }), state ? (SM02_STATES[state] || state) : '待回填']),
    el('p', {}, [el('strong', { text: '操作人：' }), displayValue(version?.operator)]),
    el('p', { class: 'panel-note', text: frozen
      ? '版本已冻结：编辑入口不可用，原因：冻结后不可编辑、不可覆盖写（SM-02、BR-08）。'
      : '冻结后编辑入口不可用且原因可读；写操作后显示操作人与版本记录入口。' }),
    el('div', { class: 'button-row' }, [edit, replay]),
    el('p', {}, el('a', { href: '#/p-09' }, '版本记录入口：P-09 版本中心')),
    el('p', { class: 'panel-note', text: !replayReady
      ? '动作未接入：等待既有接口适配层注入 replay 回调，未提交任何请求；重放入口不可用。'
      : '重放仅向既有接口提交请求，界面不自行生成比对记录。' }),
    el('p', { class: 'panel-note', text: '回滚 / 重放结果不与历史覆盖写混淆；不新增 SM-02 状态（OU-05）。' }),
  ]);
}
