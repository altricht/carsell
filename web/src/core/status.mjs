/**
 * FD-04 统一状态/异常分支渲染器（4.3 五态 + 区间倒置异常 + 带质量标识数值）。
 * 每态有文案、可恢复动作、筛选快照与可播报文案；超时不把部分结果当完整结果。
 * 错误按语义分类，不定义错误码数值（O10/DQ-03 待关闭）。
 */
import { MEASURE_LABELS, PENDING_TEXT } from './rules.mjs';

/** 可恢复动作的语义种类（动作文案 → 实际处理分支），避免一律复位演示开关。 */
export const RECOVER_KINDS = Object.freeze({
  '取消/返回': 'back',
  '调整筛选': 'filter',
  '返回上层': 'back',
  '查看接入状态(V-05)': 'route-ingest',
  '重试': 'retry',
  '重跑(F-01)': 'route-forecast',
  '缩小范围': 'scope',
  '返回已授权范围': 'route-dashboard',
  '申请权限入口（认证方式待 O6）': 'permission',
  '查看质量报告(V-05)': 'route-ingest',
  '返回表单': 'route-forecast',
});

export const STATUS_KINDS = Object.freeze([
  'ok', 'loading', 'empty', 'failed', 'timeout', 'forbidden',
  'interval-anomaly', 'quality', 'validation',
]);

export function classifyError(error) {
  const kind = error && typeof error === 'object' ? (error.kind ?? error.type) : undefined;
  switch (kind) {
    case 'network-or-query': case 'service-failure': return 'failed';
    case 'timeout': return 'timeout';
    case 'forbidden': return 'forbidden';
    case 'validation': return 'validation';
    case 'empty': case 'not-ready': return 'empty';
    default: return 'failed';
  }
}

const VIEWS = {
  loading: {
    title: '加载中',
    message: '查询或任务进行中；语境条中的口径与版本标签保留。超时后转为失败态。',
    actions: ['取消/返回', '调整筛选'],
  },
  empty: {
    title: '空数据',
    message: '当前口径、层级、周期下无数据；必要时标注数据到达滞后或质量状态。不使用占位数字伪装结果。',
    actions: ['调整筛选', '返回上层', '查看接入状态(V-05)'],
  },
  failed: {
    title: '接口失败',
    message: '服务或查询失败；保留当前筛选快照并显示失败原因入口。',
    actions: ['重试', '重跑(F-01)', '调整筛选'],
  },
  timeout: {
    title: '超时',
    message: '超过约定等待（具体数值待 O2）；已加载部分有明确边界，不作为完整结果展示。',
    actions: ['重试', '缩小范围'],
  },
  forbidden: {
    title: '无权限',
    message: '越权路由/接口/区域与品牌范围外被明确拒绝，不暴露非授权数据或菜单。',
    actions: ['返回已授权范围', '申请权限入口（认证方式待 O6）'],
  },
  'interval-anomaly': {
    title: '区间数据异常',
    message: '区间下界 > 上界：不渲染区间带，保留点预测与语境条；请查看 V-05 接入状态或重试。',
    actions: ['查看接入状态(V-05)', '重试', '调整筛选'],
  },
  quality: {
    title: '带质量标识的数值',
    message: '显示状态徽标与说明（文本冗余）；不判达标、不进入导出结论。阈值' + PENDING_TEXT + '。',
    actions: ['查看质量报告(V-05)', '调整筛选'],
  },
  validation: {
    title: '业务校验失败',
    message: '跨口径汇总或参数越界被拒绝；保留原筛选，不产生写操作。',
    actions: ['返回表单', '调整筛选'],
  },
};

/** 返回状态视图数据（纯数据，由 components 渲染为语义化 HTML）。 */
export function statusView(kind, snapshot = {}) {
  const key = STATUS_KINDS.includes(kind) ? kind : 'failed';
  if (key === 'ok') return { kind, title: '', message: '', actions: [], live: '', snapshot: { ...snapshot } };
  const view = VIEWS[key];
  const label = MEASURE_LABELS[snapshot.measure_type] ?? PENDING_TEXT;
  const snapshotText = `筛选快照：口径 ${label}；版本 ${snapshot.version_id ?? PENDING_TEXT}；周期 ${snapshot.horizon ?? PENDING_TEXT}；回测窗口 ${snapshot.window ?? PENDING_TEXT}；标注态 ${snapshot.annotation ?? PENDING_TEXT}`;
  return {
    kind: key,
    title: view.title,
    message: view.    message,
    actions: [...view.actions],
    actionKinds: view.actions.map((a) => RECOVER_KINDS[a] ?? 'back'),
    snapshot: { ...snapshot },
    snapshotText,
    live: `${view.title}：${view.message}`,
  };
}
