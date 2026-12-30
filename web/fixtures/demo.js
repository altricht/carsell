/* 演示夹具（FD-M-15、FDM-01~05）：仅「结构样例」，用于契约未联调时的机制走查。
 *
 * 明确隔离：标注来源与版本；不含任何业务数值、厂商名称清单、车型名称、年月推断、
 * 建议阈值、容差、换算系数或凭据；所有数值字段为 null，回填状态一律未回填。
 * 只有 URL 显式 ?demo=1 才启用；不得被呈现为真实销量，不得用于宣称验收通过。
 */

import { FORECAST_MONTHS } from '../contract/normalize.js';

export const DEMO_SOURCE = 'carsell/web/fixtures/demo.js（前端报告结构演示夹具，非真实业务数据）';
export const DEMO_VERSION = 'demo-fixture-report-structure-v1';

export const DEMO_BANNER = `演示/样例，非真实销量：来源 ${DEMO_SOURCE}；版本 ${DEMO_VERSION}；仅结构占位，不得用于验收结论`;

/** 配置项三元组样例：回填状态一律未回填，不提供任何数值或来源猜测。 */
export function demoConfigs() {
  return {
    alertThreshold: { key: '告警阈值', value: null, source: null, status: 'unfilled' },
    tolerance: { key: '容差带', value: null, source: null, status: 'unfilled' },
    conversionRule: { key: '口径换算规则（需双签）', value: null, source: null, status: 'unfilled' },
  };
}

/** 12 个结构位置：月份标签与数值均留空，由归一化层显式占位，绝不推断年月。 */
function forecastStructure() {
  return {
    months: [],
    points: Array.from({ length: FORECAST_MONTHS }, () => ({
      point: null, p10: null, p50: null, p90: null, actual: null,
    })),
    assumptions: null,
    version: { data_version: null, feature_version: null, model_version: null, params_snapshot: null },
  };
}

/** 车型明细结构占位：名称/厂商/数值一律未回填，只回显调用方传入的筛选语义。 */
function carStructure(params) {
  return {
    car_id: 'structure-slot',
    name: null,
    category: params?.category ?? null,
    manufacturer: params?.manufacturer ?? null,
    value: null,
    measure_type: null,
    note: '演示/样例结构占位，非真实车型，非真实销量',
  };
}

/** 语义动作 → 报告形状的结构样例；不伪装成物理接口响应，不生成业务数值。 */
export function respond(action, params = {}) {
  switch (action) {
    case 'master.query':
      return { manufacturers: [], configs: demoConfigs(), note: '厂商清单未回填：不杜撰厂商名称' };
    case 'results.query':
      if (params?.role === 'report.forecast') {
        return { forecast: forecastStructure(), result: { measure_type: null, point: null }, note: '演示/样例结构，非真实预测' };
      }
      return {
        cars: [carStructure(params)],
        metrics: [{ key: null, label: null, value: null, unit: null, measure_type: null }],
        trend: { months: [], points: [] },
        result: {
          measure_type: null, point: null,
          interval: { p10: null, p50: null, p90: null },
          assumptions: null,
          version: { data_version: null, feature_version: null, model_version: null, params_snapshot: null },
        },
        note: '演示/样例结构，非真实销量',
      };
    default:
      return { acknowledged: true, data: null, note: '演示/样例结构应答，不含业务数值' };
  }
}

export const DEMO_FIXTURE = Object.freeze({
  source: DEMO_SOURCE,
  version: DEMO_VERSION,
  banner: DEMO_BANNER,
  respond,
  configs: demoConfigs,
});
