/**
 * FD-07 消费侧数据适配层与写操作审计钩子。
 * 只做语义级请求/响应映射与错误分类；不定义 URL、方法、错误码数值、
 * 字段类型、分页或任务状态命名（FI-01~FI-10 / FDR-01）。
 * 写操作集中触发审计事件；读操作只改读取目标，不写基准版本。
 */
import { classifyError } from './status.mjs';

export const WRITE_ACTIONS = Object.freeze([
  '发起预测', '保存情景', '阈值配置', '冻结版本', '订阅配置',
]);

// 幂等组合（语义级；幂等键构成待 DQ-03/FE-O-3 关闭）。
const IDEMPOTENCY_FIELDS = Object.freeze([
  'measure_type', 'product_level', 'region_level', 'horizon', 'window',
  'powertrain', 'price_band', 'data_version', 'scenario_params',
]);

function stableKey(payload) {
  const picked = {};
  for (const field of IDEMPOTENCY_FIELDS) picked[field] = payload?.[field] ?? null;
  return JSON.stringify(picked);
}

export function createAdapter(provider, options = {}) {
  const actor = options.actor ?? '演示账号（脱敏）';
  const now = options.now ?? (() => new Date().toISOString());
  const announce = options.announce ?? (() => {});
  const audit = [];
  const submissions = new Map();

  function record(action, object, before, after) {
    const event = { actor, time: now(), action, object, before, after };
    audit.push(event);
    announce(`${action} 已记录审计事件`);
    return { ...event };
  }

  return {
    auditLog: () => audit.map((event) => ({ ...event })),
    /** 只读消费：绝不调用 write / provider.commit。 */
    async read(resource, query = {}) {
      try {
        const data = await provider.read(resource, { ...query });
        if (!data || data.kind === 'empty' || (Array.isArray(data.rows) && data.rows.length === 0)) {
          return { kind: 'empty', data: null, snapshot: { ...query } };
        }
        if (data.kind && data.kind !== 'ok') {
          return { kind: classifyError({ kind: data.kind }), data: null, snapshot: { ...query } };
        }
        return { kind: 'ok', data, snapshot: { ...query } };
      } catch (error) {
        return { kind: classifyError(error), data: null, snapshot: { ...query } };
      }
    },
    /** 唯一写操作入口（4.4 约束 2、R-15、FI-09）。 */
    async write(action, payload = {}) {
      if (!WRITE_ACTIONS.includes(action)) throw new Error(`未登记的写操作：${action}`);
      const result = provider.commit ? await provider.commit(action, payload) : null;
      return record(action, payload.object ?? action, payload.before ?? null, result?.after ?? payload.after ?? null);
    },
    async startForecast(payload = {}) {
      const key = stableKey(payload);
      if (submissions.has(key)) {
        return { taskId: submissions.get(key), duplicate: true };
      }
      const task = await provider.submit({ ...payload });
      submissions.set(key, task.taskId);
      await this.write('发起预测', { ...payload, object: `预测任务 ${task.taskId}` });
      announce('预测任务已提交，任务状态入口可见');
      return { taskId: task.taskId, duplicate: false };
    },
    async taskStatus(taskId) {
      const task = await provider.task(taskId);
      if (task.status === '成功' || task.status === '失败') announce(`预测任务终态：${task.status}`);
      return task;
    },
    async rerun(taskId) {
      const task = await provider.rerun(taskId);
      await this.write('发起预测', { object: `预测任务 ${taskId}（重跑）`, before: '失败', after: task.status });
      return task;
    },
  };
}
