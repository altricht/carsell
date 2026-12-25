/**
 * FD-10 页面/视图最小装配：每个页面是薄装配层，只补页面特有最小控件，
 * 复用 FD-01~09/11/12 的横切基座与共享组件（2.4 装配表）。
 */
import {
  assumptionsContent, auditTable, chartFigure, deviationTable, dictionaryView,
  drawerContent, exportPanelContent, forecastForm, hierarchyView, ingestList,
  metricTable, navLinks, sampleBanner, scenarioSection, statusBlock, versionCompare, versionTable,
} from './components.mjs';
import { escapeHtml as h } from './format.mjs';
import { PENDING_TEXT, FORECAST_NOT_TARGET, measureLabel } from './rules.mjs';
import { statusView } from './status.mjs';

async function load(ctx, resource) {
  // 演示状态随读侧查询传递，使 quality 演示态与正文数据联动（读操作不写基准）。
  const result = await ctx.adapter.read(resource, { ...ctx.store.get(), demoStatus: ctx.demoStatus });
  if (result.kind !== 'ok') return null;
  return result.data;
}

/** 页面特有装配前的统一状态/异常分支（FD-04）；异常/质量态保留点预测与语境条。 */
const KEEP_CONTENT = new Set(['ok', 'interval-anomaly', 'quality']);
function withStatus(ctx, content) {
  const view = statusView(ctx.demoStatus, ctx.store.get());
  const banner = sampleBanner(ctx.provider.notice);
  const block = view.kind === 'ok' ? '' : statusBlock(view);
  return `${banner}${block}${KEEP_CONTENT.has(view.kind) ? content : ''}`;
}

export const ROUTES = [
  {
    id: 'login', code: 'P-01', title: '登录', short: '登录(P-01)', main: false,
    async view(state, ctx) {
      const options = ctx.roles.map((r) => `<option value="${r}"${r === ctx.role ? ' selected' : ''}>${r}</option>`).join('');
      return `<section aria-label="登录"><h2>角色化入口</h2>
        <p class="notice" role="note">认证方式待 FE-O-4/O6 关闭；本页仅演示角色化菜单机制，不做真实认证，不检查或使用凭据。</p>
        <form id="login-form" aria-label="账号与角色" class="stack-form">
          <label for="login-account">账号</label><input id="login-account" name="account" type="text" autocomplete="off" />
          <label for="login-role">角色</label><select id="login-role" name="role">${options}</select>
          <div class="actions"><button class="btn primary" type="submit">进入（演示角色会话）</button></div>
        </form>
        <p>认证失败/无权限反馈：越权路由显示「无权限」态，不暴露非授权内容。</p></section>`;
    },
  },
  {
    id: 'dashboard', code: 'P-02', title: '结果看板', short: '结果看板(P-02)', main: true,
    async view(state, ctx) {
      const data = await load(ctx, 'forecast');
      const anomaly = ctx.demoStatus === 'interval-anomaly'
        || (data?.points ?? []).some((p) => p.phase === '预测' && p.p10 > p.p90);
      const body = data ? `<section aria-label="结果趋势"><h2>点预测、区间带与历史/预测分界</h2>
        <p class="notice" role="note">${FORECAST_NOT_TARGET}；与上一版本差异：${PENDING_TEXT}；假设说明入口见语境条；版本 ${h(data.version)}；口径 ${h(measureLabel(state.measure_type))}。</p>
        ${chartFigure(data, state, { forceAnomaly: ctx.demoStatus === 'interval-anomaly' })}
        <p><a class="btn" href="#/drilldown" data-route="drilldown">层级下钻(V-01)</a></p></section>
        ${anomaly && ctx.demoStatus !== 'interval-anomaly' ? statusBlock(statusView('interval-anomaly', state)) : ''}` : '';
      return withStatus(ctx, body);
    },
  },
  {
    id: 'forecast', code: 'P-03', title: '预测发起与任务状态', short: '预测发起(P-03)', main: true,
    async view(state, ctx) {
      const dict = await load(ctx, 'dictionary');
      return withStatus(ctx, dict ? forecastForm(state, dict, ctx.task) : '');
    },
  },
  {
    id: 'scenarios', code: 'P-04', title: '情景模拟', short: '情景模拟(P-04)', main: true,
    async view(state, ctx) {
      const data = await load(ctx, 'scenarios');
      return withStatus(ctx, data ? scenarioSection(data, state) : '');
    },
  },
  {
    id: 'deviation', code: 'P-05', title: '偏差预警与归因', short: '偏差预警(P-05)', main: true,
    async view(state, ctx) {
      const data = await load(ctx, 'deviations');
      return withStatus(ctx, data ? deviationTable(data) : '');
    },
  },
  {
    id: 'versions', code: 'P-06', title: '版本管理', short: '版本管理(P-06)', main: true,
    async view(state, ctx) {
      const data = await load(ctx, 'versions');
      return withStatus(ctx, data ? versionTable(data, state) : '');
    },
  },
  {
    id: 'accuracy', code: 'P-07', title: '精度与回测报告', short: '精度报告(P-07)', main: true,
    async view(state, ctx) {
      const data = await load(ctx, 'accuracy');
      return withStatus(ctx, data ? metricTable(data) : '');
    },
  },
  {
    id: 'admin', code: 'P-08', title: '管理配置', short: '管理配置(P-08)', main: true,
    async view(state, ctx) {
      const dict = await load(ctx, 'dictionary');
      return withStatus(ctx, dict ? dictionaryView(dict, state) : '');
    },
  },
  {
    id: 'drilldown', code: 'V-01', title: '层级下钻', short: '层级下钻(V-01)', main: false,
    async view(state, ctx) {
      const data = await load(ctx, 'hierarchy');
      return withStatus(ctx, data ? hierarchyView(data, state, ctx.trail) : '');
    },
  },
  {
    id: 'version-compare', code: 'V-02', title: '版本对比与重放', short: '版本对比(V-02)', main: false,
    async view(state, ctx) { return withStatus(ctx, versionCompare(state)); },
  },
  {
    id: 'audit', code: 'V-04', title: '审计日志', short: '审计日志(V-04)', main: false,
    async view(state, ctx) {
      const events = ctx.auditFilter
        ? ctx.adapter.auditLog().filter((e) => e.action.includes(ctx.auditFilter))
        : ctx.adapter.auditLog();
      return withStatus(ctx, auditTable(events));
    },
  },
  {
    id: 'ingest', code: 'V-05', title: '接入状态与质量报告查看', short: '接入状态(V-05)', main: false,
    async view(state, ctx) {
      const data = await load(ctx, 'ingest');
      return withStatus(ctx, data ? ingestList(data) : '');
    },
  },
];

export const DIALOGS = {
  export: exportPanelContent,
  drawer: drawerContent,
  assumptions: assumptionsContent,
};

export function routeById(id) {
  return ROUTES.find((route) => route.id === id);
}

/** V-03 / V-06 为面板与抽屉，不单独计入 AC-01 的 7 类主页面计数。 */
export function mainRoutes() {
  return ROUTES.filter((route) => route.main);
}

export function navigationHtml(role, allowed) {
  return navLinks(role, allowed, ROUTES.filter((r) => r.id !== 'login'));
}
