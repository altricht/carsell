/* 单页「报告」流程编排（FD-M-5、FD-IF-5、FD-S-4/S-6）。
 * 唯一的 client.request 出口仍只在本文件；报告能力以查询参数的「语义角色」表达，
 * 不新增物理端点、字段、错误码或语义动作（FD-IF-1、O-8/FO-4 待确认）。
 * 失败/未配置一律不产生半成品数值，也不伪造销量或预测值。
 */

import {
  normalizeReport, normalizeManufacturers, normalizeForecastSeries, selectionInReport,
} from '../contract/normalize.js';
import { normalizeError, ERROR_CATEGORIES } from '../contract/errors.js';

/** 三个报告语义角色，均由已登记的 results.query / master.query 承载。 */
export const REPORT_ROLES = Object.freeze({
  MASTER: 'report.master',
  OVERVIEW: 'report.overview',
  FORECAST: 'report.forecast',
});

const failed = (error, extra = {}) => ({ ok: false, data: null, error: normalizeError(error), ...extra });

export function createFlows({ client, session }) {
  const paramsFor = (role, extra = {}) => ({ ...session.queryParams(), role, ...extra });

  /** 结构出口统一：未配置/失败时返回显式 notice 或归一化错误，不返回业务数值。 */
  function outcome(response) {
    if (response.ok) return { ok: true, error: null, notice: null, source: response.source };
    return {
      ok: false,
      source: response.source,
      notice: response.notice ?? null,
      error: response.error ? normalizeError(response.error) : null,
    };
  }

  /** 厂商清单：只来自 master.query 归一化结果；未给时占位/禁用，不杜撰厂商名。 */
  async function loadMaster() {
    const response = await client.request('master.query', paramsFor(REPORT_ROLES.MASTER));
    const result = outcome(response);
    if (!result.ok) return { ...result, master: normalizeManufacturers(null) };
    return { ...result, master: normalizeManufacturers(response.data) };
  }

  /** 三件展示（概览指标 / 月度趋势 / 车型明细）消费同一归一化输出。 */
  async function loadReport() {
    const response = await client.request('results.query', paramsFor(REPORT_ROLES.OVERVIEW));
    const result = outcome(response);
    if (!result.ok) return { ...result, report: normalizeReport(null, { source: response.source }) };
    return {
      ...result,
      report: normalizeReport(response.data, {
        source: response.source,
        selectedCar: session.get().selectedCar,
      }),
    };
  }

  /** 核心功能：选 1 款车 → 未来 12 个月点预测 + P10–P90 + 月度明细 + 区间带同源。 */
  async function loadForecast(carId = session.get().selectedCar) {
    if (!carId) {
      return {
        ok: false, source: null, notice: '尚未选择车型：请先在车型明细中选定 1 款车',
        error: null, forecast: null,
      };
    }
    const response = await client.request('results.query', paramsFor(REPORT_ROLES.FORECAST, { car_id: carId }));
    const result = outcome(response);
    if (!result.ok) return { ...result, forecast: null };
    const forecast = normalizeForecastSeries(response.data?.forecast ?? response.data);
    return { ...result, forecast };
  }

  /** 已选车型脱离新筛选结果集时按同一规则清理，不残留旧数值、不生成新数值（FD-S-5）。 */
  function reconcileSelection(report) {
    const selected = session.get().selectedCar;
    if (selected && !selectionInReport(report, selected)) {
      session.set({ selectedCar: null });
      return { cleared: true, carId: selected };
    }
    return { cleared: false, carId: selected };
  }

  /** 校验辅助：单选与筛选维度不填猜测默认值。 */
  function validateSelection(carId) {
    if (!carId) return failed({ category: ERROR_CATEGORIES.VALIDATION_ERROR, detail: '缺少必填项：已选车型' });
    return null;
  }

  return { loadMaster, loadReport, loadForecast, reconcileSelection, validateSelection };
}
