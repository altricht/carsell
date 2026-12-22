/* M-05 流程编排：F-A~F-F 的契约动作与 4.10 状态语义（3.5）。
 * 幂等由后端任务 ID 承接；失败不产生部分结果；不实现模型/特征/接入调度/存储逻辑。
 */

import { normalizeTask, normalizeResult, checkMeasureConsistency } from '../contract/normalize.js';
import { normalizeError, ERROR_CATEGORIES } from '../contract/errors.js';

export { TASK_STATES, VERSION_STATES, SCENARIO_STATES, ALERT_STATES, BATCH_STATES, MODEL_STATES, CONFIG_STATES }
  from '../contract/normalize.js';

const failed = (error, extra = {}) => ({ ok: false, data: null, error: normalizeError(error), ...extra });

/** F-A 参数校验：缺失即校验错误，不填猜测默认值；同时返回结构化字段名用于错误关联。 */
const PARAMETER_FIELDS = Object.freeze([
  ['measure_type', '口径'], ['level', '层级'], ['period', '周期'],
]);

export function validateForecastParams(params = {}) {
  const missingFields = PARAMETER_FIELDS.filter(([field]) => !params[field]).map(([field]) => field);
  const missing = missingFields.map((field) => PARAMETER_FIELDS.find(([f]) => f === field)[1]);
  return {
    ok: missing.length === 0, missing, missingFields,
    category: ERROR_CATEGORIES.VALIDATION_ERROR,
  };
}

export function createFlows({ client, session }) {
  /** F-A：发起 → 任务 ID → 状态刷新 → 成功后才查询结果。 */
  async function startForecast(params = {}) {
    const check = validateForecastParams(params);
    if (!check.ok) {
      return failed({ category: check.category, detail: `缺少必填项：${check.missing.join('、')}` });
    }
    const started = await client.request('forecast.start', params);
    if (!started.ok) {
      if (started.notice) return { ok: false, data: null, error: null, notice: started.notice, source: started.source };
      return failed(started.error);
    }
    const task = normalizeTask(started.data);
    session.set({ task });
    return { ok: true, task, notice: '预测任务已发起，任务 ID 与状态可见', source: started.source };
  }

  /** 刷新动作抽象，不固定轮询间隔或推送通道（FD-O3）。 */
  async function refreshTask(taskId = session.get().task?.id ?? null) {
    if (!taskId) return failed({ category: ERROR_CATEGORIES.VALIDATION_ERROR, detail: '尚无任务 ID' });
    const response = await client.request('task.refresh', { task_id: taskId });
    if (!response.ok) {
      if (response.notice) return { ok: false, data: null, error: null, notice: response.notice };
      return failed(response.error);
    }
    const task = normalizeTask(response.data);
    session.set({ task });
    return { ok: true, task, notice: `任务状态：${task.state}`, retryable: task.retryable };
  }

  /** 结果查询：任务未成功时不返回任何数值（FHB-5）。 */
  async function loadResults(action = 'results.query') {
    const task = session.get().task;
    /* 未知状态一律显式，不假定成功（3.9、FHB-5）。 */
    if (task && task.state !== '成功') {
      return { ok: false, data: null, error: null, notice: `任务状态为「${task.state}」，未确认成功，不展示部分结果`, retryable: task.retryable || task.state === '未知' };
    }
    const params = session.queryParams();
    const response = await client.request(action, params);
    if (!response.ok) {
      if (response.notice) return { ok: false, data: null, error: null, notice: response.notice, params, source: response.source };
      return failed(response.error, { params });
    }
    const items = Array.isArray(response.data?.items) ? response.data.items : (Array.isArray(response.data) ? response.data : []);
    const consistency = checkMeasureConsistency(items);
    if (!consistency.ok) {
      return failed({ category: consistency.conflict ? ERROR_CATEGORIES.MEASURE_CONFLICT : ERROR_CATEGORIES.VALIDATION_ERROR, detail: consistency.message }, { params });
    }
    const result = normalizeResult(response.data?.result ?? (items.length ? items[0] : response.data));
    return { ok: true, result, items, params, source: response.source, notice: result.complete ? null : '四要素未齐备，进入口径/版本未配置态' };
  }

  /** F-B / F-D / F-C / F-E / F-F 的语义写动作统一走「显式确认后的单一契约出口」。 */
  async function performWrite(action, params = {}, { confirmed = false } = {}) {
    if (!confirmed) return { ok: false, data: null, error: null, notice: '写操作需显式确认（A11Y-11）', needsConfirm: true };
    const response = await client.request(action, { ...session.queryParams(), ...params });
    if (!response.ok) {
      if (response.notice) return { ok: false, data: null, error: null, notice: response.notice, auditHint: true };
      return failed(response.error, { auditHint: true });
    }
    const simulated = response.source === 'demo-fixture';
    return {
      ok: true, data: response.data, simulated, source: response.source,
      /* 演示夹具的应答不得伪装成真实提交或真实留痕（DR-7、FO-9/DO-6）。 */
      notice: simulated
        ? '演示夹具已应答（未真实提交）：不产生真实留痕，审计留痕由后端承接'
        : '操作已提交，结果与留痕提示可感知；审计留痕由后端承接',
      auditHint: true,
    };
  }

  /** 只读查询触点（质量报告、订阅配置、回测报告、审计）：同样只经 L0 契约适配层。 */
  async function query(action, extraParams = {}) {
    const params = { ...session.queryParams(), ...extraParams };
    const response = await client.request(action, params);
    return {
      ok: response.ok, data: response.data, notice: response.notice, params,
      error: response.error ? normalizeError(response.error) : null,
    };
  }

  /** V7 导出：与页面取数同一组参数；四要素齐备才允许，请求随附四要素（FB-02/09、FD-C-03）。 */
  async function requestExport(result = null) {
    const params = session.queryParams();
    const normalized = result && 'complete' in result ? result : normalizeResult(result);
    if (!normalized.complete) {
      return {
        params, ok: false, data: null, error: null, blocked: true,
        notice: `四要素未齐备，不允许导出：缺少${normalized.missing.join('、')}`,
      };
    }
    const fourElements = normalized.fourElements;
    const response = await client.request('export.request', { ...params, four_elements: fourElements });
    return {
      params, fourElements, ok: response.ok, data: response.data,
      notice: response.notice, error: response.error ? normalizeError(response.error) : null,
    };
  }

  return { startForecast, refreshTask, loadResults, performWrite, query, requestExport, validateForecastParams };
}
