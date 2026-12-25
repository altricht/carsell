/**
 * FD-01 应用骨架、路由与语义壳层；FD-06 响应式由 styles.css 承担。
 * hash 路由 + URL 查询串承载筛选状态（分享链接/刷新可复现，DQ-01 未关闭前不锁定契约）。
 */
import { createAdapter } from './core/adapter.mjs';
import { createStore, FILTER_FIELDS, parseState, rejectCrossMeasure } from './core/state.mjs';
import { createDemoProvider, ROLES, STATUS_DEMOS, roleMenu } from './core/demo.mjs';
import { ROUTES, DIALOGS, navigationHtml, routeById } from './core/pages.mjs';
import { contextBarContent, filterForm, statusBlock } from './core/components.mjs';
import { renderExport } from './core/format.mjs';
import { assertSameMeasure, intervalValidity, MEASURE_TYPES, PENDING_TEXT, measureLabel } from './core/rules.mjs';
import { statusView } from './core/status.mjs';
import {
  announce, clearFieldErrors, closeDialog, openDialog, setCurrentNav, setFieldError, trapFocus,
} from './core/a11y.mjs';
import { captureFocus, restoreFocus } from './core/focus.mjs';

/** 只在内容变化时重建区域，避免无关重渲染销毁焦点控件。 */
function setHtml(el, html) {
  if (el && el.innerHTML !== html) el.innerHTML = html;
}

function start() {
  const $ = (id) => document.getElementById(id);
  const els = {
    nav: $('main-nav'), navList: $('nav-list'), context: $('context-values'),
    filterHost: $('filter-host'), demoSwitch: $('demo-status'), title: $('page-title'),
    pageView: $('page-view'), main: $('main'), live: $('live-region'),
    dialogs: {
      export: { el: $('export-panel'), host: $('export-content') },
      drawer: { el: $('drawer'), host: $('drawer-content') },
      assumptions: { el: $('assumptions-panel'), host: $('assumptions-content') },
    },
  };

  const provider = createDemoProvider();
  const live = (text) => announce(els.live, text);
  const adapter = createAdapter(provider, { announce: live });
  const store = createStore(parseState(window.location.search));
  let role = '';
  try { role = sessionStorage.getItem('carsell-web-role') ?? ''; } catch { role = ''; }
  let demoStatus = 'ok';
  let task = null;
  let trail = ['集团'];
  let auditFilter = '';
  let drawerEntryId = '';
  let renderedRouteId = '';

  function isAllowed(route) {
    if (route.id === 'login') return true;
    if (!role) return false;
    if (route.main) return roleMenu(role).includes(route.id);
    if (route.id === 'audit' || route.id === 'ingest') return role === '系统管理员';
    return route.id === 'drilldown' || route.id === 'version-compare';
  }

  function currentRoute() {
    const id = window.location.hash.replace(/^#\/?/, '').split('?')[0];
    return routeById(id) ?? routeById('login');
  }

  function urlWithState() {
    return `${window.location.pathname}?${store.serialize()}${window.location.hash}`;
  }

  function syncUrl() {
    try { window.history.replaceState(null, '', urlWithState()); } catch { /* 非 HTTP 环境下忽略 */ }
  }

  function context() {
    return { adapter, provider, store, role, roles: ROLES, demoStatus, task, trail, auditFilter };
  }

  function activeDialog() {
    return Object.values(els.dialogs).map((d) => d.el).find((el) => !el.hidden) ?? null;
  }

  /** aria-modal 的背景隔离：打开时设 inert，关闭时移除（与 trapFocus 互补）。 */
  function setBackgroundInert(on) {
    for (const el of document.querySelectorAll('.app-header, .filter-region, #main, .app-footer')) {
      try { el.inert = on; } catch { /* 不支持 inert 的环境忽略 */ }
    }
  }

  function showDialog(key, html, trigger) {
    const dialog = els.dialogs[key];
    if (!dialog) return;
    setHtml(dialog.host, html);
    setBackgroundInert(true);
    openDialog(dialog.el, trigger);
    live(`已打开${key === 'export' ? '导出与订阅面板' : key === 'drawer' ? '归因详情抽屉' : '假设说明'}，按 Esc 关闭且焦点返回触发控件`);
  }

  function closeActiveDialog() {
    const dialog = activeDialog();
    if (!dialog) return;
    closeDialog(dialog);
    setBackgroundInert(false);
    live('已关闭面板，焦点返回触发控件');
  }

  /** 已打开的 V-03/V-06 面板随筛选/状态刷新，保留面板内焦点。 */
  function refreshActiveDialog(state) {
    const key = Object.keys(els.dialogs).find((k) => !els.dialogs[k].el.hidden);
    if (!key) return;
    let html = '';
    if (key === 'export') html = DIALOGS.export(state);
    else if (key === 'assumptions') html = DIALOGS.assumptions(state);
    else if (key === 'drawer') {
      const data = provider.read('deviations');
      html = DIALOGS.drawer(data.attributions.find((a) => a.id === drawerEntryId));
    }
    const focus = captureFocus(document);
    setHtml(els.dialogs[key].host, html);
    restoreFocus(document, focus);
  }

  function feedback(kind, message) {
    els.pageView.insertAdjacentHTML('afterbegin', statusBlock(statusView(kind, store.get())));
    live(message);
  }

  async function render(options = {}) {
    const focus = captureFocus(document);
    const route = currentRoute();
    const state = store.get();
    els.title.textContent = `${route.title}（${route.code}）`;
    setHtml(els.context, contextBarContent(state, { taskId: task?.taskId }));
    setHtml(els.navList, navigationHtml(role, ROUTES.filter((r) => r.id !== 'login' && isAllowed(r)).map((r) => r.id)));
    setCurrentNav(els.nav, route.id);
    setHtml(els.filterHost, filterForm(state, provider.read('dictionary')));
    setHtml(els.demoSwitch, STATUS_DEMOS
      .map((s) => `<option value="${s.id}"${s.id === demoStatus ? ' selected' : ''}>${s.label}</option>`).join(''));

    let html = '';
    if (!role && route.id !== 'login') {
      html = `<section aria-label="登录提示"><h2>需要角色化入口</h2><p>请先从 P-01 登录进入（演示角色会话，认证方式待 FE-O-4/O6）。</p><a class="btn" href="#/login" data-route="login">前往登录</a></section>`;
    } else if (!isAllowed(route)) {
      html = statusBlock(statusView('forbidden', state));
    } else {
      html = await route.view(state, context());
    }
    setHtml(els.pageView, html);
    refreshActiveDialog(state);
    // 重渲染后在等价控件上恢复键盘焦点，不回落到 <body>。
    restoreFocus(document, focus);
    renderedRouteId = route.id;
    // 「已切换页面」只在真实路由变化时播报，且不覆盖状态/进度/终态的具体播报。
    if (options.routeChange) live(`已切换页面：${route.title}`);
  }

  store.subscribe(() => { syncUrl(); render(); });
  window.addEventListener('hashchange', () => {
    render({ routeChange: currentRoute().id !== renderedRouteId });
  });

  document.addEventListener('keydown', (event) => {
    const dialog = activeDialog();
    if (!dialog) return;
    if (event.key === 'Escape') { event.preventDefault(); closeActiveDialog(); }
    else if (event.key === 'Tab') trapFocus(event, dialog);
  });

  els.demoSwitch.addEventListener('change', (event) => {
    demoStatus = event.target.value;
    const view = statusView(demoStatus, store.get());
    live(view.live || `状态切换：${demoStatus}`);
    render();
  });

  document.addEventListener('submit', async (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const id = form.id;
    if (!['global-filter', 'forecast-form', 'scenario-form', 'export-form', 'audit-filter', 'login-form'].includes(id)) return;
    event.preventDefault();
    clearFieldErrors(form);

    if (id === 'global-filter') {
      const patch = Object.fromEntries(FILTER_FIELDS.map((f) => [f, form.elements[f]?.value]));
      try {
        store.set(patch);
        live(`筛选已更新：口径 ${measureLabel(store.get().measure_type)}；全页同步刷新`);
      } catch (error) {
        setFieldError(form.elements.measure_type, error.message);
        live(`筛选被拒绝：${error.message}`);
      }
      return;
    }

    if (id === 'login-form') {
      const nextRole = form.elements.role.value;
      if (!ROLES.includes(nextRole)) { setFieldError(form.elements.role, '请选择角色'); return; }
      role = nextRole;
      try { sessionStorage.setItem('carsell-web-role', role); } catch { /* 忽略存储限制 */ }
      window.location.hash = '#/dashboard';
      live(`已进入演示角色会话：${role}；角色可见性矩阵待 O6 关闭`);
      render();
      return;
    }

    if (id === 'forecast-form') {
      const state = store.get();
      const payload = {
        measure_type: form.elements.measure_type.value,
        product_level: form.elements.product_level.value,
        region_level: form.elements.region_level.value,
        horizon: form.elements.horizon.value,
        window: state.window, powertrain: state.powertrain, price_band: state.price_band,
        data_version: state.version_id,
        scenario_params: form.elements.scenario_params.value.trim(),
        simulate_failure: form.elements.simulate_failure.checked,
      };
      // 校验错误与出错字段一一关联（FE-AC-18 表单错误关联），不统一挂到口径字段。
      let invalidField = null;
      let invalidMessage = '';
      try { assertSameMeasure([{ measure_type: payload.measure_type, volume: null }]); }
      catch (error) { invalidField = form.elements.measure_type; invalidMessage = error.message; }
      if (!invalidField && !['1', '3', '6', '12'].includes(payload.horizon)) {
        invalidField = form.elements.horizon; invalidMessage = '周期仅支持 1/3/6/12 月';
      }
      if (!invalidField && !payload.scenario_params) {
        invalidField = form.elements.scenario_params; invalidMessage = '情景参数必填';
      }
      if (invalidField) {
        setFieldError(invalidField, invalidMessage);
        live(`表单校验失败：${invalidMessage}；未产生写操作`);
        return;
      }
      const result = await adapter.startForecast(payload);
      task = await adapter.taskStatus(result.taskId);
      live(result.duplicate ? '重复提交未产生重复结果（幂等机制）' : `预测任务 ${result.taskId} 已提交，状态 ${task.status}`);
      render();
      return;
    }

    if (id === 'scenario-form') {
      const name = form.elements.name.value.trim();
      const params = form.elements.params.value.trim();
      if (!name) { setFieldError(form.elements.name, '情景名称必填'); live('情景名称必填，未产生写操作'); return; }
      if (/-\d/.test(params)) {
        setFieldError(form.elements.params, '参数越界（非负约束）被拒绝，未产生写操作');
        live('参数越界被拒绝，未产生写操作；基准版本保持不变');
        return;
      }
      await adapter.write('保存情景', { name, params, object: `情景 ${name}`, before: PENDING_TEXT, after: name });
      render();
      return;
    }

    if (id === 'export-form') {
      const state = store.get();
      const progress = $('export-progress');
      if (progress) progress.textContent = '导出进度：生成中…';
      live('导出进度：生成中');
      const result = await adapter.read('export', state);
      // 区间倒置与带质量标识的数值不进入导出结论（FE-B-06、RV-07）。
      const rows = (result.data?.rows ?? [])
        .filter((p) => intervalValidity(p) && !p.quality)
        .map((p) => ({
          value: p.point, measure: state.measure_type,
          interval: `P10 ${p.p10} / P50 ${p.p50} / P90 ${p.p90}`,
          version: state.version_id, phase: p.phase, sample: true,
        }));
      const text = renderExport(state, rows);
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'carsell-web-export.txt';
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      if (form.elements.subscribe.checked) {
        await adapter.write('订阅配置', { object: '订阅配置（渠道未提供-待回填）', before: PENDING_TEXT, after: '按配置推送' });
      }
      if (progress) progress.textContent = '导出进度：完成（与页面同源）';
      live('导出进度：完成，导出内容复用页面数值语境');
      return;
    }

    if (id === 'audit-filter') {
      auditFilter = form.elements.action.value.trim();
      render();
    }
  });

  document.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    const state = store.get();

    switch (action) {
      case 'nav': return; // hashchange 负责渲染
      case 'share': {
        syncUrl();
        live('分享链接已写入地址栏：刷新或重开可复现筛选状态');
        try { await navigator.clipboard.writeText(window.location.href); } catch { /* 剪贴板不可用不影响复现 */ }
        return;
      }
      case 'cross-measure': {
        const other = MEASURE_TYPES.find((m) => m !== state.measure_type);
        const result = rejectCrossMeasure(state.measure_type, [state.measure_type, other]);
        feedback('validation', result.message || '跨口径混加被拒绝，保留原筛选，未产生写操作');
        return;
      }
      case 'open-export': showDialog('export', DIALOGS.export(state), target); return;
      case 'assumptions': showDialog('assumptions', DIALOGS.assumptions(state), target); return;
      case 'close-dialog': closeActiveDialog(); return;
      case 'open-drawer': {
        const data = provider.read('deviations');
        const entry = data.attributions.find((a) => a.id === target.dataset.entry);
        drawerEntryId = entry?.id ?? '';
        showDialog('drawer', DIALOGS.drawer(entry), target);
        return;
      }
      case 'task-refresh': {
        task = await adapter.taskStatus(target.dataset.task);
        live(`任务 ${task.taskId} 状态：${task.status}`);
        render();
        return;
      }
      case 'rerun': {
        task = await adapter.rerun(target.dataset.task);
        live(`任务 ${task.taskId} 已重跑，状态 ${task.status}`);
        render();
        return;
      }
      case 'freeze': {
        try {
          await adapter.write('冻结版本', { version_id: target.dataset.version, object: `版本 ${target.dataset.version}`, before: '未冻结', after: '已冻结' });
          live(`版本 ${target.dataset.version} 已冻结（写操作触发审计）`);
          render();
        } catch (error) {
          feedback('validation', `冻结被拒绝：${error.message}；未产生写操作`);
        }
        return;
      }
      case 'threshold': {
        await adapter.write('阈值配置', { object: '告警阈值（未提供-待回填）', before: PENDING_TEXT, after: PENDING_TEXT });
        live('阈值配置写操作已触发审计；阈值未回填，不判超标');
        return;
      }
      case 'back-to-baseline': live('回看基准数值（读操作），基准版本未被写入'); return;
      case 'replay': live('同版本参数重放为读侧操作；结果不一致视为异常并给出原因入口'); return;
      case 'drill': {
        const node = target.dataset.node;
        const nodes = provider.read('hierarchy').product;
        trail = nodes.slice(0, nodes.indexOf(node) + 1);
        render();
        return;
      }
      case 'breadcrumb': {
        trail = trail.slice(0, Number(target.dataset.depth) + 1);
        render();
        return;
      }
      case 'export-dictionary': {
        const measures = provider.read('dictionary').measures;
        const text = ['口径字典（演示导出）', ...measures.map((m) => `${m.label}\t${m.id}`)].join('\n');
        const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url; link.download = 'carsell-measures.txt';
        document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url);
        await adapter.write('订阅配置', { object: '口径字典导出（演示）', before: PENDING_TEXT, after: '已导出' });
        live('口径字典已导出（演示），写操作已触发审计');
        return;
      }
      case 'status-recover': {
        const recover = target.dataset.recover;
        const kind = target.dataset.recoverKind ?? 'back';
        let note = '';
        if (kind === 'route-ingest') {
          if (isAllowed(routeById('ingest'))) window.location.hash = '#/ingest';
          else note = '需系统管理员权限才能查看 V-05，认证/权限矩阵待 O6，未跳转越权页';
        } else if (kind === 'route-forecast') window.location.hash = '#/forecast';
        else if (kind === 'route-dashboard') window.location.hash = '#/dashboard';
        else if (kind === 'filter') {
          const field = document.getElementById('filter-measure_type');
          if (field?.focus) field.focus();
          note = '焦点已定位到口径筛选字段';
        } else if (kind === 'scope') {
          store.set({ product_level: '集团', region_level: '全国' });
          note = '已收窄到集团/全国范围';
        } else if (kind === 'retry') {
          demoStatus = 'ok'; els.demoSwitch.value = 'ok'; render();
          note = '已重试读取，演示状态恢复为正常';
        } else if (kind === 'permission') note = '申请权限入口：认证方式待 O6，保持已授权范围';
        else if (kind === 'back') {
          if (window.location.hash !== '#/dashboard') window.location.hash = '#/dashboard';
          note = '已返回上层/取消';
        }
        live(`可恢复操作：${recover}${note ? `；${note}` : ''}`);
        return;
      }
      default: return;
    }
  });

  syncUrl();
  render();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
