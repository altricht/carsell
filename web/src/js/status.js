/** FDC-03 状态与公告原语；FDC-14 长任务反馈与取消 / 重试（RS-09、AX-09、IV-05）。 */
import { el } from './dom.js';
import { SM01_STATES, displayValue, getActions, getTask } from './data.js';

export const STATE_LABELS = Object.freeze({
  loading: '加载中',
  normal: '正常',
  empty: '空态',
  failed: '失败 / 错误',
  pending_fill: '待回填',
  denied: '越权 / 拒绝',
  readonly: '只读或已冻结',
});

const STATE_NEXT_STEP = Object.freeze({
  loading: '请等待状态公告更新；如需离开当前页，可使用导航。',
  normal: '可继续使用页面内的键盘操作。',
  empty: '下一步：补齐前置数据或调整筛选条件后重试，不展示推测值。',
  failed: '下一步：重试、补齐配置或联系管理员。',
  pending_fill: '下一步：等待 S1–S9 调研回填口径、阈值与参数；不作达标判定。',
  denied: '下一步：联系管理员核对权限口径，并到 P-10 审计日志查询拒绝记录。',
  readonly: '下一步：以新版本方式表达变更，历史版本不可覆盖写。',
});

export function stateLabel(state) {
  return STATE_LABELS[state] || STATE_LABELS.pending_fill;
}

/** 状态消息只写进 live region，不移动焦点（AX-09、FDC-03）。 */
export function announce(message, assertive = false) {
  const region = document.getElementById(assertive ? 'app-live-assertive' : 'app-live-polite');
  if (!region) return;
  region.textContent = '';
  window.setTimeout(() => { region.textContent = message; }, 0);
}

/** 当前状态：一律以文字表达并带可访问名称，不依赖颜色 / 图标 / 动效（IV-08、AX-04）。 */
export function statusRegion({ state = 'pending_fill', reason, nextStep, label = '状态与反馈' } = {}) {
  const text = reason || '既有接口适配层尚未提供本页数据，不展示推测值。';
  return el('section', { class: 'panel status-region', 'aria-label': label }, [
    el('h2', { text: label }),
    el('p', { class: 'status-line' }, [
      el('strong', { text: `当前状态：${stateLabel(state)}` }),
      `。${text}`,
    ]),
    el('p', { class: 'panel-note', text: `下一步：${nextStep || STATE_NEXT_STEP[state]}` }),
  ]);
}

/** 七类状态的文字样本（FAC-02 的结构落点，不是用例执行证据、不是业务数据）。 */
export function stateSamples(states) {
  return el('section', { class: 'panel', 'aria-label': '本页必需状态说明' }, [
    el('h2', { text: '本页必需状态说明' }),
    el('p', { class: 'panel-note', text: '页面状态一律以文字表达；以下为本页适用的状态名称与处理口径。' }),
    el('ul', { class: 'state-samples' },
      states.map((state) => el('li', {}, [
        el('strong', { text: `${stateLabel(state)}：` }),
        STATE_NEXT_STEP[state],
      ]))),
  ]);
}

/** FDC-14：任务 ID、SM-01 状态轨迹、缺口清单与取消 / 重试反馈。 */
export function longTaskPanel() {
  const task = getTask();
  const actions = getActions();
  const trajectory = Array.isArray(task?.trajectory) ? task.trajectory : [];
  const missing = Array.isArray(task?.missing_items) ? task.missing_items : [];

  const cancel = el('button', { type: 'button', disabled: typeof actions.cancel !== 'function' }, '取消任务');
  const retry = el('button', { type: 'button', disabled: typeof actions.retry !== 'function' }, '重试任务');
  cancel.addEventListener('click', () => {
    actions.cancel(task);
    announce('已提交取消请求，等待既有接口返回任务状态。');
  });
  retry.addEventListener('click', () => {
    actions.retry(task);
    announce('已提交重试请求，等待既有接口返回任务状态。');
  });

  return el('section', { class: 'panel', 'aria-label': '长任务反馈' }, [
    el('h2', { text: '长任务反馈' }),
    el('p', {}, [el('strong', { text: '任务 ID：' }), displayValue(task?.task_id)]),
    el('p', {}, [
      el('strong', { text: '当前状态：' }),
      task?.status ? (SM01_STATES[task.status] || task.status) : '待回填（既有接口未提供任务状态）',
    ]),
    el('h3', { text: '状态轨迹（SM-01）' }),
    trajectory.length
      ? el('ol', { class: 'task-track' }, trajectory.map((item) => el('li', {
        text: `${SM01_STATES[item.status] || item.status}${item.at ? ` · ${item.at}` : ''}`,
      })))
      : el('p', { class: 'panel-note', text: '暂无状态轨迹：等待预测发起接口返回任务记录，不生成模拟进度。' }),
    el('h3', { text: '缺口清单' }),
    missing.length
      ? el('ul', {}, missing.map((item) => el('li', { text: String(item) })))
      : el('p', { class: 'panel-note', text: '暂无缺口清单。' }),
    el('div', { class: 'button-row' }, [cancel, retry]),
    el('p', { class: 'panel-note', text: typeof actions.cancel !== 'function'
      ? '取消 / 重试需由既有任务接口适配层注入动作；未接入时按钮不可用，原因如上。'
      : '取消 / 重试仅向既有任务接口提交请求，界面不自行改写状态机状态。' }),
  ]);
}
