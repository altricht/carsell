/* carsell 前端预测看板 bootstrap：装配 L0–L3，不实现任何后端领域逻辑。
 *
 * 单向数据流：视图操作 → L1 状态与编排 → L0 契约适配 → DRD 9 接口/文件导出；
 * 响应沿归一化 → 状态更新 → 共享呈现基础件 → 视图呈现，动态状态进入统一播报区。
 * 契约未关闭时默认呈现「契约未配置」；演示夹具仅在显式 ?demo=1 时启用并标注来源与版本。
 *
 * 装配层的三项横切约定（不属任何领域 Repo/handler）：
 * 1. 表单 name → 会话状态键的显式映射，其余 name 作为视图局部参数承接，不静默丢弃；
 * 2. 全量重绘前后的稳定焦点标识保存/归还，确认路径先关闭对话框再重绘；
 * 3. 触点分派表与视图声明一一对应，未登记触点显式提示而非静默无响应。
 */

import { h, mount, render } from './ui/dom.js';
import { createContractClient, SEMANTIC_ACTIONS } from './contract/client.js';
import {
  normalizeResult, normalizeConfig, normalizeLevelTree, normalizeQueryData,
  levelTreeOf, PLACEHOLDER,
} from './contract/normalize.js';
import { normalizeError, errorStatus } from './contract/errors.js';
import { createSession } from './state/session.js';
import { createFlows, validateForecastParams } from './state/flows.js';
import { createNavController, navigation } from './ui/layout.js';
import { announce } from './ui/status.js';
import { createTableToggle } from './ui/charts.js';
import { confirmation, createConfirmController } from './ui/confirm.js';
import { VIEWS, viewById, VIEW_IDS } from './views/index.js';
import { DEMO_FIXTURE, DEMO_BANNER } from './fixtures/demo.js';

/** 视图 data-flow → DRD 9 契约类别下已登记的语义动作（FD-O1 关闭前的类别级映射）。 */
export const FLOW_TO_ACTION = Object.freeze({
  startForecast: 'forecast.start',
  refreshTask: 'task.refresh',
  loadResults: 'results.query',
  requestExport: 'export.request',
  saveScenario: 'scenario.save',
  qualityReport: 'results.quality-report',
  subscriptionQuery: 'subscription.query',
  masterQuery: 'master.query',
  masterConfig: 'master.config',
  levelResults: 'results.level',
  deviationResults: 'results.deviation',
  versionsQuery: 'results.versions',
  versionDiff: 'results.version-diff',
  auditQuery: 'results.audit',
  backtestReport: 'results.backtest-report',
});

/** bootstrap 分派表覆盖的 data-action 集合（含由 createTableToggle 自行接管的表格切换）。 */
export const HANDLED_ACTIONS = Object.freeze(['flow', 'confirm-write', 'drill', 'retry', 'toggle-table']);

/** 表单 name → 会话状态键（驼峰）；其余 name 进入视图局部参数，不改业务状态白名单。 */
const FIELD_TO_SESSION = Object.freeze({ measure_type: 'measureType', region_level: 'regionLevel' });
const SESSION_FIELDS = Object.freeze(['measureType', 'level', 'regionLevel', 'period', 'version', 'scenario']);
const FIELD_LABELS = Object.freeze({ measure_type: '口径', level: '层级', period: '周期' });

const doc = globalThis.document;
if (doc) {
  const fixtureMode = new URLSearchParams(globalThis.location.search).get('demo') === '1';
  const session = createSession();
  const client = createContractClient({ fixtureMode, fixture: DEMO_FIXTURE });
  const flows = createFlows({ client, session });

  const nav = doc.getElementById('app-nav');
  const navToggle = doc.getElementById('nav-toggle');
  const main = doc.getElementById('app-main');
  const live = doc.getElementById('status-live');
  const banner = doc.getElementById('source-banner');
  const confirmRoot = doc.getElementById('confirm-root');

  const say = (message) => announce(live, message);

  /** 演示夹具与契约应答的配置项都经 L0 归一化为「值 / 来源 / 回填状态」，不直接消费裸结构。 */
  function normalizedConfigs(raw) {
    const out = {};
    for (const [key, value] of Object.entries(raw || {})) {
      if (key === 'levelTree' || key === 'level_tree') { out.levelTree = normalizeLevelTree(value, key); continue; }
      out[key] = value && typeof value === 'object' && 'value' in value
        ? normalizeConfig(value, key) : value;
    }
    return out;
  }

  function applyConfigs(raw) {
    if (raw && typeof raw === 'object') state.configs = { ...state.configs, ...normalizedConfigs(raw) };
  }

  const state = {
    result: null,
    status: fixtureMode
      ? { kind: 'info', message: DEMO_BANNER }
      : { kind: 'contract-unavailable', message: '契约未配置：物理接口未联调，仅可走查机制与占位态' },
    configs: fixtureMode ? normalizedConfigs(DEMO_FIXTURE.configs()) : {},
    queryData: {},
    scenarios: [],
    error: null,
    viewParams: {},
    retryAction: null,
  };
  let pendingParams = {};

  /* ---------- 重绘前后的稳定焦点标识（A11Y-2、RESP-6） ---------- */
  function focusSelector(el) {
    if (!el || !el.getAttribute) return null;
    const attr = (key) => el.getAttribute(key);
    if (attr('data-flow')) return `[data-flow="${attr('data-flow')}"]`;
    if (attr('data-contract-action')) return `[data-contract-action="${attr('data-contract-action')}"]`;
    if (attr('data-direction')) return `[data-direction="${attr('data-direction')}"]`;
    if (attr('data-action') === 'retry') return '[data-action="retry"]';
    if (attr('data-chart-id')) return `[data-chart-id="${attr('data-chart-id')}"]`;
    if (attr('data-view')) return `[data-view="${attr('data-view')}"]`;
    if (attr('name')) return `[name="${attr('name')}"]`;
    return attr('id') ? `#${attr('id')}` : null;
  }
  function restoreFocus(selector) {
    if (!selector) return;
    /* 按稳定标识在导航/主内容中取回等价控件；文档级 querySelector 不可用时同样有效。 */
    const target = doc.querySelector?.(selector)
      || main.querySelector?.(selector) || nav.querySelector?.(selector);
    if (target && !target.disabled && !target.hidden && typeof target.focus === 'function') target.focus();
  }

  /** 视图局部参数：会话白名单之外的控件值在此承接，供语义动作/写操作提交（FR-05）。 */
  function collectViewParams() {
    const params = { ...state.viewParams };
    for (const el of main.querySelectorAll?.('[name]') || []) {
      const name = el.getAttribute?.('name');
      if (!name) continue;
      /* 未回填/禁用项以 null 显式纳入参数，不填猜测值（FHB-2、FR-05）。 */
      params[name] = el.disabled ? null
        : (el.value === '' || el.value === undefined ? null : el.value);
    }
    return params;
  }

  /* 统一确认对话框（M-11） */
  confirmRoot.appendChild(render(confirmation({ id: 'confirm-dialog' })));
  const confirmController = createConfirmController({
    root: confirmRoot,
    announce: say,
    onConfirm: async (action) => {
      const params = pendingParams;
      pendingParams = {};
      const outcome = await flows.performWrite(action, params, { confirmed: true });
      /* 情景并排行只追加经真实语义动作确认保存的情景；演示夹具应答不伪装成已保存（FB-04、FC-10）。 */
      if (action === 'scenario.save' && outcome.ok && !outcome.simulated) {
        const name = params.name ?? params.scenario_name ?? null;
        if (name && !state.scenarios.some((s) => s.name === name)) {
          state.scenarios.push({ name, state: '已命名保存', diff: null });
        }
      }
      state.status = outcome.error
        ? { kind: 'error', message: outcome.error.message, detail: outcome.error.detail, retryable: outcome.error.retryable }
        : { kind: outcome.ok ? 'success' : 'info', message: outcome.notice || '操作结果可感知' };
      say(state.status.message);
      draw();
    },
  });

  function openConfirm(trigger, action, title) {
    if (!confirmController) return;
    const dialog = confirmController.dialog;
    dialog.setAttribute('data-confirm-action', action);
    const heading = doc.getElementById('confirm-dialog-title');
    if (heading) heading.textContent = title;
    confirmController.open(trigger);
  }

  const navController = createNavController({ toggle: navToggle, nav, session, announce: say });

  function drawNav() {
    mount(nav, navigation(VIEWS.map((v) => ({ id: v.id, title: v.title })), {
      active: session.get().view, folded: session.get().navFolded,
    }));
  }

  function draw() {
    const focus = focusSelector(doc.activeElement);
    /* 等价数据表展开态属呈现状态，重绘不移除其内容可达性（RESP-3/4）。 */
    const openTables = [...(main.querySelectorAll?.('[data-action="toggle-table"]') || [])]
      .filter((b) => b.getAttribute('aria-expanded') === 'true')
      .map((b) => b.getAttribute('data-chart-id'));
    const view = viewById(session.get().view) || VIEWS[0];
    drawNav();
    if (banner) {
      const source = client.describeSource();
      mount(banner, h('p', { class: 'hint', role: 'note' },
        `数据来源：${source.label}；来源标识：${source.source ?? PLACEHOLDER}；版本：${source.version ?? PLACEHOLDER}；` +
        (source.mode === 'demo-fixture' ? DEMO_BANNER : '不直连数据底座存储，仅经 DRD 9 契约取数')));
    }
    /* 四要素不齐时视图只收到 null（占位态），不把半成品数值散落到 L3 的图表/摘要（FB-02、FD-C-03）。 */
    const shownResult = state.result?.complete ? state.result : null;
    mount(main, view.build({
      ...state, result: shownResult, session, flows, client,
      source: client.describeSource(), contractActions: view.contractActions,
    }));
    /* 回填视图局部参数，不重置会话业务状态（RESP-5/7）。 */
    for (const [name, value] of Object.entries(state.viewParams)) {
      const el = main.querySelector?.(`[name="${name}"]`);
      if (el && !el.disabled && value !== null && el.value !== value) el.value = value;
    }
    createTableToggle(main, say);
    for (const id of openTables) {
      const button = main.querySelector?.(`[data-chart-id="${id}"]`);
      const wrap = main.querySelector?.(`#${id}-table-wrap`);
      if (button && wrap) {
        wrap.hidden = false;
        button.setAttribute('aria-expanded', 'true');
        button.textContent = '收起等价数据表';
      }
    }
    doc.title = `${view.id.toUpperCase()} ${view.title} · 汽车销量预测系统`;
    restoreFocus(focus);
  }

  function route() {
    const id = String(globalThis.location.hash || '').replace('#', '');
    const next = VIEW_IDS.includes(id) ? id : 'v1';
    session.set({ view: next });
    say(`已进入 ${next.toUpperCase()} ${viewById(next).title}`);
    draw();
  }

  /** 入参校验错误按字段名关联到各控件（A11Y-3）。 */
  function validationFieldErrors() {
    const errors = {};
    for (const field of validateForecastParams(session.queryParams()).missingFields || []) {
      if (FIELD_LABELS[field]) errors[field] = `缺少必填项：${FIELD_LABELS[field]}`;
    }
    return errors;
  }

  /** 统一结果承接：错误按真实类别播报并停用结果区；只读应答归一化后进入视图（FD-C-02/04）。 */
  function applyOutcome(outcome, label) {
    const action = FLOW_TO_ACTION[label] || label;
    /* 任何错误/未成功应答都不得与旧数值或旧查询数据同屏（FB-05/06/11、design.md 5.5）。 */
    if (outcome?.error || outcome?.ok === false) {
      state.result = null;
      state.queryData = {};
    }
    if (outcome?.error) {
      const e = outcome.error.category ? outcome.error : normalizeError(outcome.error);
      const status = errorStatus(e);
      state.status = { kind: status.kind, message: e.message, detail: e.detail, retryable: e.retryable };
      state.error = e.category === 'validation-error' ? validationFieldErrors() : null;
      if (e.renderData === false) state.result = null;
      state.retryAction = label;
    } else {
      state.status = {
        kind: outcome?.ok ? 'success' : 'info',
        /* 不无条件声称「随附四要素」：只描述实际承接的归一化结果（FG-04、FC-15）。 */
        message: outcome?.notice || `已受理：${label}；应答按语义模型归一化，未配置项以「${PLACEHOLDER}」占位`,
        retryable: Boolean(outcome?.retryable),
      };
      state.error = null;
      state.retryAction = outcome?.ok ? null : label;
    }
    if (outcome?.result) {
      state.result = outcome.result;
      if (!outcome.result.complete) {
        state.status = {
          kind: 'info',
          message: `四要素未齐备，不允许展示与导出：缺少${outcome.result.missing.join('、')}`,
        };
      }
    }
    /* 只读查询的 data 由 L0 归一的语义行，交由视图声明的等价文本摘要/数据表承接。 */
    if (outcome?.ok && outcome.data !== null && outcome.data !== undefined && !outcome.error) {
      state.queryData[action] = normalizeQueryData(action, outcome.data);
    }
    const configs = outcome?.data?.configs ?? outcome?.data?.config ?? null;
    if (configs && !outcome.error) applyConfigs(configs);
    const treeRaw = outcome?.data?.levelTree ?? outcome?.data?.level_tree ?? null;
    if (treeRaw && !outcome.error) applyConfigs({ levelTree: treeRaw });
    say(state.status.message);
  }

  /** 按 flow 名调用 L1 编排；所有取数仍只在 state/flows.js → contract/client.js。 */
  async function invoke(flow, extraParams = {}) {
    if (flow === 'startForecast') return flows.startForecast(session.queryParams());
    if (flow === 'refreshTask') return flows.refreshTask();
    if (flow === 'loadResults') return flows.loadResults();
    if (flow === 'requestExport') return flows.requestExport(state.result);
    return flows.query(FLOW_TO_ACTION[flow], { ...collectViewParams(), ...extraParams });
  }

  /** 统一事件委托：流程、写操作确认、下钻、重试、导航与键盘可达控件。 */
  main.addEventListener('click', async (event) => {
    const button = event.target.closest?.('[data-action]');
    if (!button) return;
    const action = button.getAttribute('data-action');

    if (action === 'flow') {
      if (button.disabled) { say('数值判定未启用：该触点不可执行'); return; }
      const flow = button.getAttribute('data-flow');
      const semantic = FLOW_TO_ACTION[flow];
      if (!semantic || !SEMANTIC_ACTIONS[semantic]) {
        state.status = { kind: 'info', message: `未登记的触点：${flow || '（无标识）'}` };
        state.error = null;
        say(state.status.message);
        draw();
        return;
      }
      if (flow === 'saveScenario') {
        pendingParams = collectViewParams();
        const name = typeof pendingParams.scenario_name === 'string' ? pendingParams.scenario_name.trim() : null;
        if (!name) {
          state.status = { kind: 'error', message: '入参校验未通过：请修正标识的必填项后重试', detail: '缺少必填项：情景名称' };
          state.error = { scenario_name: '缺少必填项：情景名称' };
          say(state.status.message);
          draw();
          return;
        }
        pendingParams.name = name;
        openConfirm(button, semantic, '命名保存情景');
        return;
      }
      applyOutcome(await invoke(flow), flow);
      draw();
      return;
    }

    if (action === 'confirm-write') {
      const contractAction = button.getAttribute('data-contract-action');
      if (button.disabled) { say('数值判定未启用：该操作不可执行'); return; }
      if (!SEMANTIC_ACTIONS[contractAction]) { say(`未登记的语义动作：${contractAction}`); return; }
      pendingParams = collectViewParams();
      openConfirm(button, contractAction, button.getAttribute('data-confirm-title') || '确认操作');
      return;
    }

    if (action === 'drill') {
      const tree = levelTreeOf(state.configs);
      if (!tree.configured) {
        state.status = { kind: 'info', message: `层级树未配置（${PLACEHOLDER}）：不固化下钻层级或最小粒度` };
        say(state.status.message);
        draw();
        return;
      }
      const direction = button.getAttribute('data-direction');
      const s = session.get();
      const idx = tree.levels.indexOf(s.level);
      const nextLevel = direction === 'down' ? Math.min(idx + 1, tree.levels.length - 1) : Math.max(idx - 1, 0);
      const rIdx = tree.regionLevels.indexOf(s.regionLevel);
      const nextRegion = direction === 'down' ? Math.min(rIdx + 1, tree.regionLevels.length - 1) : Math.max(rIdx - 1, 0);
      const level = tree.levels[nextLevel];
      const regionLevel = tree.regionLevels[nextRegion];
      session.set({ level, regionLevel });
      const outcome = await invoke('levelResults', { level, region_level: regionLevel });
      applyOutcome(outcome, 'levelResults');
      say(`层级已${direction === 'down' ? '进入下一层' : '返回上级'}：${level} × ${regionLevel}；${state.status.message}`);
      draw();
      return;
    }

    if (action === 'retry') {
      const flow = state.retryAction;
      if (!flow || !FLOW_TO_ACTION[flow]) { say('当前没有可重试的操作'); return; }
      say(`正在重试：${flow}`);
      applyOutcome(await invoke(flow), flow);
      draw();
    }
  });

  /* 参数控件：会话字段显式映射、其余作为视图局部参数承接；视口/导航状态不受影响（RESP-7）。 */
  const onFieldChange = (event, redraw = true) => {
    const field = event.target;
    if (!field?.name) return;
    const value = field.value === '' || field.value === undefined
      ? null : (field.name === 'period' ? Number(field.value) : field.value);
    const key = FIELD_TO_SESSION[field.name] ?? field.name;
    if (SESSION_FIELDS.includes(key)) {
      const before = session.get()[key];
      session.set({ [key]: value });
      const after = session.get()[key];
      if (after !== value && before !== value) {
        say(`${field.name} 取值被会话白名单拒绝，未写入猜测默认值`);
      } else {
        say(`${field.name} 已切换，当前口径/层级/版本/情景与任务状态保持不变`);
      }
    } else {
      state.viewParams[field.name] = value;
      say(`${field.name} 已记录为视图参数，随契约动作提交或查询`);
    }
    if (redraw) draw();
  };
  main.addEventListener('change', onFieldChange);
  /* 文本输入逐字更新局部参数但不重绘，避免打字时焦点丢失（A11Y-2、RESP-5）。 */
  main.addEventListener('input', (event) => onFieldChange(event, false));

  nav.addEventListener('click', (event) => {
    const link = event.target.closest?.('[data-view]');
    if (link) say(`导航选择 ${link.getAttribute('data-view').toUpperCase()}`);
  });

  /* 视口/方向变化只记录呈现状态，业务状态不重置（RESP-7）；不声明断点数值。 */
  const onViewportChange = () => {
    const portrait = globalThis.matchMedia?.('(orientation: portrait)').matches;
    session.setViewport(portrait ? 'portrait' : 'landscape');
  };
  globalThis.addEventListener?.('resize', onViewportChange);
  globalThis.addEventListener?.('hashchange', route);
  onViewportChange();
  route();

  /* 便于机制走查的只读装配信息（不暴露凭据、不产生业务数值）。 */
  globalThis.__carsell = Object.freeze({
    session, client, flows, views: VIEWS.map((v) => v.id),
    get state() { return { ...state, session: session.get() }; },
    navController,
    normalizeResult, normalizeConfig,
  });
}
