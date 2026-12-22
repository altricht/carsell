/* M-01 契约适配层：唯一取数出口（DP-F2、AC-FC-01）。
 *
 * 只消费 DRD 9 的「能力级契约类别」与语义动作；不猜测物理字段名、错误码、
 * 分页、版本化路由或联调地址（O16/DO-2/FO-4 待关闭）。未配置任何端点时
 * 返回「契约未配置」的显式结果，而不是伪造成功响应。
 * 联调关闭后只需在 configure() 注入端点与信封，L1–L3 不变（3.9 归一化先行）。
 */

/** DRD 9 七类契约类别；frontendConsumes=false 者为入向/非前端入口，仅登记不调用。 */
export const CONTRACT_CATEGORIES = Object.freeze({
  DATA_INGEST: { id: 'data-ingest', label: '数据源接入 API / 文件通道', frontendConsumes: false },
  FORECAST_START: { id: 'forecast-start', label: '预测发起 API', frontendConsumes: true },
  RESULT_QUERY: { id: 'result-query', label: '预测结果查询 API', frontendConsumes: true },
  ACTUALS_BACKFILL: { id: 'actuals-backfill', label: '实际值回填 API', frontendConsumes: false },
  MASTER_DATA: { id: 'master-data', label: '主数据与口径字典 API', frontendConsumes: true },
  EXPORT_SUBSCRIPTION: { id: 'report-export-subscription', label: '报表导出 / 订阅', frontendConsumes: true },
  DOWNSTREAM: { id: 'downstream-integration', label: '下游系统集成（只读消费）', frontendConsumes: false },
});

export const CONTRACT_UNAVAILABLE = 'contract-unavailable';

/**
 * 语义动作 → 契约类别的归属（FD-O1 关闭前只表达「由哪类契约承载」，
 * 不发明已定接口、不直连数据底座）。V4/V5/V6/V8 动作按 4.4 归入已有类别。
 */
export const SEMANTIC_ACTIONS = Object.freeze({
  'forecast.start': CONTRACT_CATEGORIES.FORECAST_START.id,
  'task.refresh': CONTRACT_CATEGORIES.FORECAST_START.id,
  'results.query': CONTRACT_CATEGORIES.RESULT_QUERY.id,
  'results.level': CONTRACT_CATEGORIES.RESULT_QUERY.id,
  'results.deviation': CONTRACT_CATEGORIES.RESULT_QUERY.id,
  'results.versions': CONTRACT_CATEGORIES.RESULT_QUERY.id,
  'results.version-diff': CONTRACT_CATEGORIES.RESULT_QUERY.id,
  'results.quality-report': CONTRACT_CATEGORIES.RESULT_QUERY.id,
  'results.audit': CONTRACT_CATEGORIES.RESULT_QUERY.id,
  'results.backtest-report': CONTRACT_CATEGORIES.RESULT_QUERY.id,
  'master.query': CONTRACT_CATEGORIES.MASTER_DATA.id,
  'master.config': CONTRACT_CATEGORIES.MASTER_DATA.id,
  'export.request': CONTRACT_CATEGORIES.EXPORT_SUBSCRIPTION.id,
  'subscription.query': CONTRACT_CATEGORIES.EXPORT_SUBSCRIPTION.id,
  'subscription.configure': CONTRACT_CATEGORIES.EXPORT_SUBSCRIPTION.id,
  'scenario.save': CONTRACT_CATEGORIES.RESULT_QUERY.id,
  'scenario.delete': CONTRACT_CATEGORIES.RESULT_QUERY.id,
  'alert.confirm': CONTRACT_CATEGORIES.RESULT_QUERY.id,
  'alert.release': CONTRACT_CATEGORIES.RESULT_QUERY.id,
  'version.freeze': CONTRACT_CATEGORIES.RESULT_QUERY.id,
  'version.compare': CONTRACT_CATEGORIES.RESULT_QUERY.id,
  'version.rollback': CONTRACT_CATEGORIES.RESULT_QUERY.id,
  'version.replay': CONTRACT_CATEGORIES.RESULT_QUERY.id,
  'quality.exemption': CONTRACT_CATEGORIES.MASTER_DATA.id,
  'quality.exemption.revoke': CONTRACT_CATEGORIES.MASTER_DATA.id,
  'feature.register': CONTRACT_CATEGORIES.MASTER_DATA.id,
  'model.submit': CONTRACT_CATEGORIES.MASTER_DATA.id,
  'model.approve': CONTRACT_CATEGORIES.MASTER_DATA.id,
});

/**
 * @param {object} opts
 * @param {Function} [opts.fetchImpl] 可注入的请求实现（默认 globalThis.fetch）
 * @param {Record<string,string>} [opts.endpoints] 契约类别 id → 端点；默认空（未联调）
 * @param {Function} [opts.envelope] 语义动作信封构造器（物理字段待 O16/DO-2 关闭）
 * @param {object|null} [opts.fixture] 标注来源与版本的演示夹具（仅结构样例）
 * @param {boolean} [opts.fixtureMode=false] 必须显式开启，绝不自动伪装成契约响应
 */
export function createContractClient({
  fetchImpl,
  endpoints = {},
  envelope,
  fixture = null,
  fixtureMode = false,
} = {}) {
  const configured = { ...endpoints };
  const doFetch = fetchImpl || ((...args) => globalThis.fetch(...args));
  const makeEnvelope = envelope || ((action, params) => ({ action, params }));

  function configure(categoryId, url) {
    if (typeof url === 'string' && url.length > 0) configured[categoryId] = url;
    else delete configured[categoryId];
  }

  function categoryOf(action) {
    return SEMANTIC_ACTIONS[action] || null;
  }

  function describeSource() {
    if (fixtureMode && fixture) {
      return {
        mode: 'demo-fixture',
        label: '演示夹具（结构样例，非真实业务数据，不用于验收）',
        source: fixture.source,
        version: fixture.version,
      };
    }
    /* 只有「前端消费」类别中至少一个已配置端点，才算进入契约态；
     * 仅配置入向/非前端类别不得让来源横幅谎报「已联调」（FD-C-02、FD-C-04）。 */
    const consumable = Object.values(CONTRACT_CATEGORIES)
      .filter((c) => c.frontendConsumes).some((c) => Boolean(configured[c.id]));
    if (consumable) {
      return { mode: 'contract', label: 'DRD 9 契约', source: 'carsell_app', version: '契约版本待 O16/DO-2 关闭' };
    }
    return {
      mode: 'contract-unavailable', label: '契约未配置（待 O16/DO-2/FO-4 关闭）',
      source: null, version: null,
      reason: Object.keys(configured).length ? '仅配置了非前端消费类别，前端取数入口未联调' : null,
    };
  }

  /** 统一返回 { ok, data, source, error }；error 交由 M-03 归一化。 */
  async function request(action, params = {}) {
    const category = categoryOf(action);
    if (!category) {
      return { ok: false, data: null, source: describeSource().mode, error: { category: CONTRACT_UNAVAILABLE, detail: `未登记的语义动作：${action}` } };
    }
    const meta = Object.values(CONTRACT_CATEGORIES).find((c) => c.id === category);
    if (!meta || !meta.frontendConsumes) {
      return { ok: false, data: null, source: describeSource().mode, error: { category: CONTRACT_UNAVAILABLE, detail: '该契约类别不是前端取数入口' } };
    }

    if (fixtureMode && fixture) {
      const data = fixture.respond ? fixture.respond(action, params) : null;
      return { ok: true, data, source: 'demo-fixture', error: null, action, category };
    }

    const url = configured[category];
    if (!url) {
      return {
        ok: false, data: null, source: 'contract-unavailable', error: null,
        action, category,
        notice: '契约未配置：物理字段名、错误码、分页、版本化路由与联调环境待 O16/DO-2/FO-4 关闭；当前仅可走查机制与占位态',
      };
    }
    try {
      const response = await doFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(makeEnvelope(action, params)),
      });
      const raw = await response.json();
      if (response.ok === false || raw?.error) {
        return { ok: false, data: null, source: 'contract', error: raw?.error || { category: 'unknown', detail: `HTTP ${response.status}` }, action, category };
      }
      return { ok: true, data: raw?.data ?? raw, source: 'contract', error: null, action, category };
    } catch (cause) {
      return { ok: false, data: null, source: 'contract', error: { category: 'unknown', detail: String(cause?.message || cause) }, action, category };
    }
  }

  return { configure, request, categoryOf, describeSource, get endpoints() { return { ...configured }; } };
}
