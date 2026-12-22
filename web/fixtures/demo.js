/* M-13 演示夹具：仅「结构样例」，用于契约未联调时的机制走查（3.9、FO-9/DO-6、DR-7）。
 *
 * 明确隔离：不含任何业务数值、建议阈值、容差、换算系数或凭据；
 * 所有数值字段为 null，由 M-02 归一化为「待调研确认」占位/禁用态。
 * 不得被呈现为真实业务数据，不得用于宣称验收通过。
 */

export const DEMO_SOURCE = 'carsell/web/fixtures/demo.js（前端结构演示夹具，非业务数据）';
export const DEMO_VERSION = 'demo-fixture-structure-v1';

export const DEMO_BANNER = `演示夹具（结构样例）：来源 ${DEMO_SOURCE}；版本 ${DEMO_VERSION}；不含业务数值，非真实业务数据，不得用于验收结论`;

const PLACEHOLDER_ROWS = [
  { label: '结构样例 A', measure_type: 'retail', p10: null, p50: null, p90: null },
  { label: '结构样例 B', measure_type: 'retail', p10: null, p50: null, p90: null },
];

/** 配置项三元组样例：回填状态一律未回填，不提供任何数值或来源猜测。 */
export function demoConfigs() {
  return {
    alertThreshold: { key: '告警阈值', value: null, source: null, status: 'unfilled' },
    tolerance: { key: '容差带', value: null, source: null, status: 'unfilled' },
    conversionRule: { key: '口径换算规则（需双签）', value: null, source: null, status: 'unfilled' },
    /* 层级树配置项样例未回填：不提供层级数、层级取值或最小粒度（FE-O-13 待裁决）。 */
    levelTree: { key: '层级树配置', value: null, source: null, status: 'unfilled' },
    versionConfigured: false,
    scenarioConfigured: false,
  };
}

/** 语义动作 → 结构响应；不伪装成物理接口响应（不生成字段名/错误码断言）。 */
export function respond(action) {
  switch (action) {
    case 'forecast.start':
      return { task_id: 'demo-task-id', state: '待执行', reason: null };
    case 'task.refresh':
      return { task_id: 'demo-task-id', state: '待执行', reason: null };
    case 'results.query':
    case 'results.level':
    case 'results.deviation':
    case 'results.versions':
    case 'results.version-diff':
    case 'results.backtest-report':
      return {
        result: {
          measure_type: 'retail', point: null,
          interval: { p10: null, p50: null, p90: null },
          assumptions: null,
          version: { data_version: null, feature_version: null, model_version: null, params_snapshot: null },
        },
        items: PLACEHOLDER_ROWS,
      };
    case 'master.query':
    case 'master.config':
      return { configs: demoConfigs(), measure_types: ['wholesale', 'retail', 'insurance', 'delivery', 'order', 'export'] };
    case 'export.request':
      return { export: null, four_elements: { measure: '零售', interval: null, assumptions: null, version: null } };
    case 'subscription.query':
    case 'subscription.configure':
      return { subscription: null, records: [] };
    case 'results.audit':
    case 'results.quality-report':
      return { records: [], quality_report: null };
    default:
      return { acknowledged: true, audit_hint: '后端审计承接', data: null };
  }
}

export const DEMO_FIXTURE = Object.freeze({
  source: DEMO_SOURCE,
  version: DEMO_VERSION,
  banner: DEMO_BANNER,
  respond,
  configs: demoConfigs,
});
