/* 单页「报告」装配（FD-M-12、FD-IF-6）。
 *
 * 单向数据流：筛选/单选操作 → state/session.js 业务状态 → state/flows.js 编排 →
 * contract/client.js 唯一取数出口 → contract/normalize.js 归一化 → views/report.js 呈现。
 * 无 hash 路由、无视图注册表、无多入口导航；契约未配置时为占位/禁用态，
 * ?demo=1 显式启用结构演示夹具并标注来源与版本；未知字段一律不补猜测值。
 *
 * 横切约定：重绘前后稳定焦点标识保存/归还；触点分派表与呈现触点一一对应；
 * 视口/导航折叠/动效偏好只改呈现状态，不重置筛选与单车选择状态。
 */

import { h, mount } from './ui/dom.js';
import { createContractClient } from './contract/client.js';
import { normalizeReport, CAR_CATEGORIES, PLACEHOLDER } from './contract/normalize.js';
import { errorStatus } from './contract/errors.js';
import { createSession } from './state/session.js';
import { createFlows } from './state/flows.js';
import { createNavController, navigation } from './ui/layout.js';
import { announce } from './ui/status.js';
import { createTableToggle } from './ui/charts.js';
import { buildReport } from './views/report.js';
import { DEMO_FIXTURE, DEMO_BANNER } from './fixtures/demo.js';

/** bootstrap 触点分派表覆盖的 data-action 集合（toggle-table 由 createTableToggle 自行接管）。 */
export const HANDLED_ACTIONS = Object.freeze([
  'clear-filter', 'select-car', 'clear-selection', 'retry', 'toggle-table',
]);

const FILTER_LABELS = Object.freeze({ category: '车型分类', manufacturer: '厂商分类' });
const FILTER_KEYS = Object.freeze(['category', 'manufacturer']);

/** 表单 name → 会话业务状态键的显式映射，其余 name 不静默写入业务状态。 */
export const FIELD_TO_SESSION = Object.freeze({ category: 'category', manufacturer: 'manufacturer' });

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
  const say = (message) => announce(live, message);

  const state = {
    master: null,
    report: normalizeReport(null),
    forecast: null,
    status: fixtureMode
      ? { kind: 'info', message: DEMO_BANNER }
      : { kind: 'contract-unavailable', message: '契约未配置：物理接口未联调，仅可走查机制与占位态' },
    error: null,
    retryAction: null,
  };
  let firstDraw = true;

  /* 数据性质由 describeSource() 判定：真实／演示样例／未配置三态可识别（FD-S-3）。 */
  const describe = () => client.describeSource();
  const natureOf = (mode) => mode === 'demo-fixture' ? 'demo' : mode === 'contract' ? 'real' : 'unconfigured';
  session.set({ dataNature: natureOf(describe().mode) });

  /* ---------- 重绘前后的稳定焦点标识（FA11Y-02、FRESP-06） ---------- */
  function focusSelector(el) {
    if (!el || !el.getAttribute) return null;
    const attr = (key) => el.getAttribute(key);
    if (attr('data-action') === 'select-car' && attr('data-car-id')) return `[data-car-id="${attr('data-car-id')}"][data-action="select-car"]`;
    if (attr('data-action')) return `[data-action="${attr('data-action')}"]${attr('data-dimension') ? `[data-dimension="${attr('data-dimension')}"]` : ''}`;
    if (attr('data-chart-id')) return `[data-chart-id="${attr('data-chart-id')}"]`;
    if (attr('name')) return `[name="${attr('name')}"]`;
    return attr('id') ? `#${attr('id')}` : null;
  }
  function restoreFocus(selector) {
    if (!selector) return;
    const focusable = (el) => el && !el.disabled && !el.hidden && typeof el.focus === 'function';
    const target = doc.querySelector?.(selector) || main.querySelector?.(selector) || nav.querySelector?.(selector);
    if (focusable(target)) { target.focus(); return; }
    /* 消失控件（重试/取消选择）后归还到稳定可聚焦地标，避免焦点落到 body（RF-05）。 */
    if (focusable(main)) { main.focus(); return; }
    if (focusable(navToggle)) navToggle.focus();
  }

  const navController = createNavController({ toggle: navToggle, nav, session, announce: say });
  mount(nav, navigation({ folded: session.get().navFolded }));

  function draw() {
    const focus = focusSelector(doc.activeElement);
    const openTables = [...(main.querySelectorAll?.('[data-action="toggle-table"]') || [])]
      .filter((b) => b.getAttribute('aria-expanded') === 'true')
      .map((b) => b.getAttribute('data-chart-id'));
    const source = describe();
    /* 运行期注入端点后来源标注与业务键 dataNature 由同一 describeSource() 派生（RF-12）。 */
    session.set({ dataNature: natureOf(source.mode) });
    if (banner) {
      mount(banner, h('div', { class: 'source-content' },
        h('p', { class: 'source-label', 'data-source-mode': source.mode },
          `数据性质：${source.label}；来源标识：${source.source ?? PLACEHOLDER}；版本：${source.version ?? PLACEHOLDER}`),
        h('p', { class: 'hint' }, source.mode === 'demo-fixture'
          ? `${DEMO_BANNER}；演示/样例数据不得作为验收证据。`
          : '不直连数据底座存储，仅经已登记契约取数；未回填项以占位/禁用态呈现。')));
    }
    mount(main, buildReport({ ...state, session, source, initial: firstDraw }));
    firstDraw = false;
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
    doc.title = '汽车销量预测系统 · 报告';
    restoreFocus(focus);
  }

  /** 统一结果承接：错误/未配置不产生半成品数值；混合态显式说明；重试动作为描述符。 */
  function applyOutcomes(outcomes, label) {
    const failures = outcomes.filter((o) => o?.error || !o?.ok);
    const successes = outcomes.filter((o) => o?.ok && !o?.error);
    const problem = failures.find((o) => o?.error) || failures[0];
    const partialNote = failures.length && successes.length
      ? `部分数据可用：${successes.length} 个语义角色已完成、${failures.length} 个未完成；未完成部分以占位/错误说明呈现，不产生半成品数值`
      : null;
    const withDetail = (status) => ({
      ...status,
      detail: [status.detail, partialNote].filter(Boolean).join('；') || null,
    });
    if (problem?.error) {
      const status = errorStatus(problem.error);
      state.status = withDetail({ kind: status.kind, message: status.message, detail: status.detail, retryable: status.retryable });
    } else if (problem) {
      state.status = withDetail({
        kind: 'contract-unavailable',
        message: problem.notice || '当前操作未完成：仅可走查机制与占位态，不产生业务数值',
        retryable: true,
      });
    } else {
      state.status = { kind: 'success', message: '报告数据已更新：三件展示与预测结果各自同源同口径', detail: partialNote };
    }
    state.retryAction = problem ? {
      kind: label === 'forecast' ? 'forecast' : 'report',
      includeMaster: label !== 'forecast',
      carId: label === 'forecast' ? session.get().selectedCar : null,
    } : null;
    state.error = null;
    say(state.status.message);
  }

  /** 三件展示刷新；已选车型脱离新结果集时按同一规则清理 A-7，不残留旧数值。 */
  async function refresh({ includeMaster = false } = {}) {
    state.status = { kind: 'loading', message: '正在加载：筛选联动与预测呈现均以文本同步播报' };
    state.error = null;
    draw();
    const outcomes = [];
    if (includeMaster) {
      const result = await flows.loadMaster();
      state.master = result.master;
      outcomes.push(result);
    }
    const result = await flows.loadReport();
    state.report = result.report;
    outcomes.push(result);
    const reconciled = flows.reconcileSelection(state.report);
    if (reconciled.cleared) {
      state.forecast = null;
      say('已选车型脱离当前筛选结果集：预测区已清理，不残留旧车型数值');
    } else if (state.forecast && session.get().selectedCar) {
      /* 筛选状态变化时按同一规则刷新预测，不残留上一筛选状态下的逐月数值（RF-11）。 */
      const forecastResult = await flows.loadForecast(session.get().selectedCar);
      state.forecast = forecastResult.forecast;
      outcomes.push(forecastResult);
    }
    applyOutcomes(outcomes, 'report');
    draw();
  }

  async function selectCar(carId) {
    const invalid = flows.validateSelection(carId);
    if (invalid) { applyOutcomes([invalid], 'forecast'); draw(); return; }
    session.set({ selectedCar: carId });
    state.forecast = null;
    state.status = { kind: 'loading', message: `正在加载已选车型的未来 12 个月预测` };
    draw();
    const result = await flows.loadForecast(carId);
    state.forecast = result.forecast;
    applyOutcomes([result], 'forecast');
    draw();
  }

  async function retry() {
    const action = state.retryAction;
    if (!action) { say('当前没有可重试的操作'); return; }
    say(`正在重试：${action.kind}`);
    if (action.kind === 'forecast') {
      const carId = session.get().selectedCar;
      if (!carId) {
        state.retryAction = null;
        state.forecast = null;
        state.status = { kind: 'info', message: '请重新在车型明细中选定 1 款车后再试；预测结果未生成，不残留旧数值' };
        say(state.status.message);
        draw();
        return;
      }
      await selectCar(carId);
      return;
    }
    /* report 类重试固定重新加载 master.query，恢复厂商独立维度（RF-04）。 */
    await refresh({ includeMaster: action.includeMaster });
  }

  /** 统一事件委托：清除、单选、取消选择、重试；等价表格切换交给 createTableToggle。 */
  main.addEventListener('click', async (event) => {
    const button = event.target.closest?.('[data-action]');
    if (!button) return;
    const action = button.getAttribute('data-action');
    if (action === 'toggle-table') return;
    if (!HANDLED_ACTIONS.includes(action)) {
      state.status = { kind: 'info', message: `未登记的触点：${action || '（无标识）'}` };
      say(state.status.message);
      draw();
      return;
    }
    if (action === 'clear-filter') {
      const dimension = button.getAttribute('data-dimension');
      if (!FILTER_KEYS.includes(dimension)) { say('未登记的筛选维度'); return; }
      session.set({ [dimension]: null });
      say(`已清除${FILTER_LABELS[dimension]}，另一维度保持不变`);
      await refresh();
      return;
    }
    if (action === 'select-car') {
      await selectCar(button.getAttribute('data-car-id'));
      return;
    }
    if (action === 'clear-selection') {
      session.set({ selectedCar: null });
      state.forecast = null;
      say('已取消选择，预测区已清理，不残留旧车型数值');
      state.status = { kind: 'info', message: '未选中车型：请在车型明细中选定 1 款车' };
      draw();
      return;
    }
    if (action === 'retry') await retry();
  });

  /** 两个独立筛选控件：显式 name → 业务键映射，白名单拒绝猜测默认值。 */
  main.addEventListener('change', async (event) => {
    const field = event.target;
    if (!field?.name || !FILTER_KEYS.includes(field.name)) return;
    const key = FIELD_TO_SESSION[field.name] ?? field.name;
    const value = field.value === '' || field.value === undefined ? null : field.value;
    const before = session.get()[key];
    session.set({ [key]: value });
    const after = session.get()[key];
    if (after !== value && before !== value) {
      /* 字段级校验错误映射到对应控件（aria-invalid / aria-describedby / role=alert）。 */
      state.error = { [key]: `${FILTER_LABELS[key]}取值未登记或被会话白名单拒绝，未写入猜测默认值；请重新选择` };
      say(`${FILTER_LABELS[key]}取值被会话白名单拒绝，未写入猜测默认值`);
      draw();
      return;
    }
    state.error = null;
    say(`${FILTER_LABELS[key]}已切换；另一维度与已选车型按同一规则保持或清理`);
    await refresh();
  });

  nav.addEventListener('click', (event) => {
    const link = event.target.closest?.('[data-anchor]');
    if (link) say(`本报告内定位：${link.textContent || link.getAttribute('data-anchor')}`);
  });

  /* 视口/方向变化只记录呈现状态，且不重绘，业务状态与焦点均不受影响（FD-S-2、FRESP-07）。 */
  const onViewportChange = () => {
    const portrait = globalThis.matchMedia?.('(orientation: portrait)').matches;
    session.setViewport(portrait ? 'portrait' : 'landscape');
  };
  globalThis.addEventListener?.('resize', onViewportChange);
  onViewportChange();
  refresh({ includeMaster: true });

  /* 便于机制走查的只读装配信息（不暴露凭据、不产生业务数值）。 */
  globalThis.__carsell = Object.freeze({
    page: 'report', session, client, flows, navController,
    actions: HANDLED_ACTIONS, categories: CAR_CATEGORIES,
    get state() { return { ...state, session: session.get() }; },
  });
}
