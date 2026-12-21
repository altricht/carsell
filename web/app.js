/* carsell 前端预测看板 bootstrap：装配 L0–L3，不实现任何后端领域逻辑。
 *
 * 单向数据流：视图操作 → L1 状态与编排 → L0 契约适配 → DRD 9 接口/文件导出；
 * 响应沿归一化 → 状态更新 → 共享呈现基础件 → 视图呈现，动态状态进入统一播报区。
 * 契约未关闭时默认呈现「契约未配置」；演示夹具仅在显式 ?demo=1 时启用并标注来源与版本。
 */

import { h, mount, render } from './ui/dom.js';
import { createContractClient } from './contract/client.js';
import { normalizeResult, normalizeConfig, PLACEHOLDER } from './contract/normalize.js';
import { normalizeError } from './contract/errors.js';
import { createSession, LEVELS, REGION_LEVELS } from './state/session.js';
import { createFlows } from './state/flows.js';
import { createNavController, navigation } from './ui/layout.js';
import { announce } from './ui/status.js';
import { createTableToggle } from './ui/charts.js';
import { confirmation, createConfirmController } from './ui/confirm.js';
import { VIEWS, viewById, VIEW_IDS } from './views/index.js';
import { DEMO_FIXTURE, DEMO_BANNER } from './fixtures/demo.js';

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

  /** 演示夹具的配置项也经 L0 归一化为「值 / 来源 / 回填状态」，不直接消费裸结构。 */
  function normalizedConfigs(raw) {
    const out = {};
    for (const [key, value] of Object.entries(raw || {})) {
      out[key] = value && typeof value === 'object' && 'value' in value
        ? normalizeConfig(value, key) : value;
    }
    return out;
  }

  const state = {
    result: null,
    status: fixtureMode
      ? { kind: 'info', message: DEMO_BANNER }
      : { kind: 'contract-unavailable', message: '契约未配置：物理接口未联调，仅可走查机制与占位态' },
    configs: fixtureMode ? normalizedConfigs(DEMO_FIXTURE.configs()) : {},
    error: null,
  };

  /* 统一确认对话框（M-11） */
  confirmRoot.appendChild(render(confirmation({ id: 'confirm-dialog' })));
  const confirmController = createConfirmController({
    root: confirmRoot,
    announce: say,
    onConfirm: async (action) => {
      const outcome = await flows.performWrite(action, {}, { confirmed: true });
      state.status = outcome.error
        ? { kind: 'error', message: outcome.error.message, detail: outcome.error.detail, retryable: outcome.error.retryable }
        : { kind: outcome.ok ? 'success' : 'info', message: outcome.notice || '操作结果可感知' };
      say(state.status.message);
      draw();
    },
  });

  const navController = createNavController({ toggle: navToggle, nav, session, announce: say });

  function drawNav() {
    mount(nav, navigation(VIEWS.map((v) => ({ id: v.id, title: v.title })), {
      active: session.get().view, folded: session.get().navFolded,
    }));
  }

  function draw() {
    const view = viewById(session.get().view) || VIEWS[0];
    drawNav();
    if (banner) {
      const source = client.describeSource();
      mount(banner, h('p', { class: 'hint', role: 'note' },
        `数据来源：${source.label}；来源标识：${source.source ?? PLACEHOLDER}；版本：${source.version ?? PLACEHOLDER}；` +
        (source.mode === 'demo-fixture' ? DEMO_BANNER : '不直连数据底座存储，仅经 DRD 9 契约取数')));
    }
    mount(main, view.build({ ...state, session, flows, client, source: client.describeSource() }));
    createTableToggle(main, say);
    doc.title = `${view.id.toUpperCase()} ${view.title} · 汽车销量预测系统`;
  }

  function route() {
    const id = String(globalThis.location.hash || '').replace('#', '');
    const next = VIEW_IDS.includes(id) ? id : 'v1';
    session.set({ view: next });
    say(`已进入 ${next.toUpperCase()} ${viewById(next).title}`);
    draw();
  }

  /** 统一事件委托：流程、写操作确认、下钻、重试、导航与键盘可达控件。 */
  main.addEventListener('click', async (event) => {
    const button = event.target.closest?.('[data-action]');
    if (!button) return;
    const action = button.getAttribute('data-action');

    if (action === 'flow') {
      const flow = button.getAttribute('data-flow');
      let outcome;
      if (flow === 'startForecast') outcome = await flows.startForecast(session.queryParams());
      else if (flow === 'refreshTask') outcome = await flows.refreshTask();
      else if (flow === 'loadResults') outcome = await flows.loadResults();
      else if (flow === 'requestExport') outcome = await flows.requestExport();
      else if (flow === 'qualityReport' || flow === 'subscriptionQuery') {
        outcome = await flows.query(flow === 'qualityReport' ? 'results.quality-report' : 'subscription.query');
      } else outcome = { ok: false, notice: '未登记的触点' };

      if (outcome?.result) state.result = outcome.result;
      if (outcome?.error) {
        const e = outcome.error.category ? outcome.error : normalizeError(outcome.error);
        state.status = { kind: 'error', message: e.message, detail: e.detail, retryable: e.retryable };
        state.error = e.category === 'validation-error' ? { period: e.detail } : null;
      } else {
        state.status = {
          kind: outcome?.ok ? 'success' : (outcome?.notice ? 'info' : 'info'),
          message: outcome?.notice || `操作完成：${flow}（结果与页面同参，随附四要素）`,
          retryable: Boolean(outcome?.retryable),
        };
        state.error = null;
      }
      say(state.status.message);
      draw();
      return;
    }

    if (action === 'confirm-write') {
      const contractAction = button.getAttribute('data-contract-action');
      if (button.disabled) { say('数值判定未启用：该操作不可执行'); return; }
      if (confirmController) {
        const title = button.getAttribute('data-confirm-title') || '确认操作';
        const dialog = confirmController.dialog;
        dialog.setAttribute('data-confirm-action', contractAction);
        const heading = doc.getElementById('confirm-dialog-title');
        if (heading) heading.textContent = title;
        confirmController.open(button);
      }
      return;
    }

    if (action === 'drill') {
      const direction = button.getAttribute('data-direction');
      const s = session.get();
      const idx = LEVELS.indexOf(s.level);
      const nextLevel = direction === 'down' ? Math.min(idx + 1, LEVELS.length - 1) : Math.max(idx - 1, 0);
      const rIdx = REGION_LEVELS.indexOf(s.regionLevel);
      const nextRegion = direction === 'down' ? Math.min(rIdx + 1, REGION_LEVELS.length - 1) : Math.max(rIdx - 1, 0);
      session.set({ level: LEVELS[nextLevel], regionLevel: REGION_LEVELS[nextRegion] });
      say(`层级已${direction === 'down' ? '进入下一层' : '返回上级'}：${LEVELS[nextLevel]} × ${REGION_LEVELS[nextRegion]}`);
      draw();
      return;
    }

    if (action === 'retry') {
      say('已触发重试：不展示半成品数值，等待任务状态');
      draw();
    }
  });

  /* 参数控件：只更新会话状态，不产生猜测默认值；视口/导航状态不受影响（RESP-7）。 */
  main.addEventListener('change', (event) => {
    const field = event.target;
    if (!field?.name) return;
    const value = field.value === '' ? null : (field.name === 'period' ? Number(field.value) : field.value);
    session.set({ [field.name]: value });
    say(`${field.name} 已切换，当前口径/层级/版本/情景与任务状态保持不变`);
  });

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
