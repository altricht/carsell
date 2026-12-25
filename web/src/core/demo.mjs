/**
 * 消费侧演示数据源（FD-07 的可替换 provider）。
 * 仓库中不存在已实现的接口（FI-01~FI-10 均为语义级契约），因此本模块只提供
 * 「界面机制可用」的本地样例：所有数值都标注为演示样例、非生产参数、非预测结论；
 * 精度数值、阈值、容差、换算系数、权限矩阵、错误码一律「未提供-待回填」。
 * 替换为真实 provider 时不需要改动 FD-01~FD-12 的页面与横切基座。
 */
import { MEASURE_LABELS, MEASURE_TYPES, PENDING_TEXT } from './rules.mjs';

export const SAMPLE_NOTICE = '演示样例数据（非生产参数、非预测结论；与口径无关，仅用于界面机制演示）';
export const CONTRACT_NOTICE = '字段级契约、错误码、分页与任务状态机待 FE-O-3/O10/DQ-03 关闭';

export const ROLES = Object.freeze([
  '销售规划分析师', '产销协同/供应链', '区域销售负责人',
  '数据/算法工程师', '系统管理员', '管理层',
]);

/** 角色化菜单机制（待 O6 关闭，不作为 FE-AC-14 的权限判定基准）。 */
export function roleMenu(role) {
  const all = ['dashboard', 'forecast', 'scenarios', 'deviation', 'versions', 'accuracy', 'admin'];
  switch (role) {
    case '销售规划分析师': return all.filter((r) => r !== 'admin');
    case '产销协同/供应链': return ['dashboard', 'scenarios', 'deviation', 'versions'];
    case '区域销售负责人': return ['dashboard', 'scenarios', 'deviation', 'versions'];
    case '数据/算法工程师': return all;
    case '系统管理员': return ['dashboard', 'versions', 'admin'];
    case '管理层': return ['dashboard', 'versions'];
    default: return [];
  }
}

export const STATUS_DEMOS = Object.freeze([
  { id: 'ok', label: '正常（演示数据）' },
  { id: 'loading', label: '演示：加载中' },
  { id: 'empty', label: '演示：空数据' },
  { id: 'failed', label: '演示：接口失败' },
  { id: 'timeout', label: '演示：超时' },
  { id: 'forbidden', label: '演示：无权限' },
  { id: 'interval-anomaly', label: '演示：区间下界 > 上界' },
  { id: 'quality', label: '演示：带质量标识的数值' },
]);

const SAMPLE_SERIES = [
  { period: 'M-3', phase: '历史', actual: 120 },
  { period: 'M-2', phase: '历史', actual: 128 },
  { period: 'M-1', phase: '历史', actual: 135 },
  { period: 'M+1', phase: '预测', point: 140, p10: 126, p50: 140, p90: 154 },
  { period: 'M+2', phase: '预测', point: 146, p10: 130, p50: 146, p90: 162 },
  { period: 'M+3', phase: '预测', point: 152, p10: 136, p50: 152, p90: 168 },
];

const LIFECYCLE_CLASSES = ['长历史稳定车型', '改款换代', '全新冷启动', '长尾低销量'];
const HORIZONS = ['1', '3', '6', '12'];
const METRIC_NAMES = ['WAPE', 'MAPE', 'RMSE', 'MAE', 'Bias', '区间覆盖率', '基线提升率'];

export function createDemoProvider() {
  const tasks = new Map();
  let counter = 0;
  const scenarios = [
    { id: 'S-0001', name: '演示情景 A', params: '价格/优惠：未提供-待回填', cap: '产能上限封顶：机制可见', nonNegative: '非负约束：机制可见' },
    { id: 'S-0002', name: '演示情景 B', params: '政策开关：未提供-待回填', cap: '产能上限封顶：机制可见', nonNegative: '非负约束：机制可见' },
  ];
  const versions = [
    { id: 'V-0001', data: 'D-0001', feature: 'F-0001', model: 'M-0001', param: 'P-0001', operator: '操***', time: '演示时间 1', frozen: true },
    { id: 'V-0002', data: 'D-0002', feature: 'F-0002', model: 'M-0002', param: 'P-0002', operator: '操***', time: '演示时间 2', frozen: true },
    { id: 'V-0003', data: 'D-0003', feature: 'F-0003', model: 'M-0003', param: 'P-0003', operator: '操***', time: '演示时间 3', frozen: false },
    { id: 'V-0004', data: 'D-0004', feature: 'F-0004', model: 'M-0004', param: 'P-0004', operator: '操***', time: '演示时间 4', frozen: false },
  ];

  const dictionary = {
    measures: MEASURE_TYPES.map((id) => ({ id, label: MEASURE_LABELS[id] })),
    product_levels: ['集团', '品牌', '车系', '车型款'],
    region_levels: ['全国', '大区', '省', '城市'],
    horizons: HORIZONS,
    windows: ['当前查看期', '回测窗口（滚动原点）'],
    powertrains: ['全部', 'BEV', 'PHEV', 'EREV', 'ICE'],
    price_bands: ['全部', '价格带枚举由主数据提供'],
    versions: versions.map((v) => ({ id: v.id, label: v.id })),
    scenarios: ['基准', ...scenarios.map((s) => s.name)],
    annotations: ['质量状态/口径换算标注/数据到达滞后说明', '演示：构造区间倒置', '演示：带质量标识'],
    role_notice: '角色可见性矩阵待 O6 关闭，本菜单仅为角色驱动机制',
    contract_notice: CONTRACT_NOTICE,
  };

  function forecastPoints(query) {
    const inverted = String(query.annotation ?? '').includes('区间倒置');
    const flagged = String(query.annotation ?? '').includes('质量标识') || query.demoStatus === 'quality';
    return SAMPLE_SERIES.map((row, index) => {
      const point = { ...row, measure_type: query.measure_type, quality: null, sample: true };
      if (inverted && index === 4) { point.p10 = 170; point.p90 = 130; }
      if (flagged && index === 5) point.quality = '脏数据（质量规则未通过）';
      return point;
    });
  }

  function accuracyRows() {
    const rows = [];
    for (const lifecycle of LIFECYCLE_CLASSES) {
      for (const horizon of HORIZONS) {
        for (const metric of METRIC_NAMES) {
          rows.push({ lifecycle, horizon, metric, semantics: metricSemantics(metric), value: PENDING_TEXT });
        }
      }
    }
    return rows;
  }

  function metricSemantics(metric) {
    const map = {
      WAPE: '主指标；sum|a-f| / sum|a|',
      MAPE: '跳过实际值为 0 的样本',
      RMSE: '均方根误差',
      MAE: '平均绝对误差',
      Bias: '正值表示整体高估',
      区间覆盖率: 'P10–P90 名义水平 0.8',
      基线提升率: '(baseline_wape - model_wape) / baseline_wape',
    };
    return map[metric];
  }

  const provider = {
    notice: SAMPLE_NOTICE,
    read(resource, query = {}) {
      switch (resource) {
        case 'dictionary': return { ...dictionary, scenarios: ['基准', ...scenarios.map((s) => s.name)] };
        case 'forecast': return {
          version: query.version_id ?? 'V-0001',
          scenario: query.scenario_id ?? '基准',
          points: forecastPoints(query),
          notice: SAMPLE_NOTICE,
          sample: true,
          previousDiff: '与上一版本差异：数值未提供-待回填',
          contract: CONTRACT_NOTICE,
        };
        case 'accuracy': return {
          rows: accuracyRows(),
          baselines: [
            { name: '移动平均', note: '默认窗口 3（模块默认值，非业务验收参数）' },
            { name: '同期比', note: '默认周期 12（模块默认值，非业务验收参数）' },
          ],
          notes: [
            '滚动原点切分：train = series[:origin]；不做随机切分',
            '特征可用起点：未提供-待回填',
            '数据到达滞后：未提供-待回填',
            '阈值/达标线：未提供-待回填，不显示达标结论',
          ],
          thresholds: PENDING_TEXT,
        };
        case 'deviations': return {
          rows: [
            { id: 'D-01', period: 'M-1', actual: PENDING_TEXT, deviation: PENDING_TEXT, alert: '告警阈值未提供-待回填，不判超标', state: '阈值待回填' },
            { id: 'D-02', period: 'M-2', actual: PENDING_TEXT, deviation: PENDING_TEXT, alert: '告警阈值未提供-待回填，不判超标', state: '阈值待回填' },
          ],
          attributions: [
            { id: 'A-01', type: '特征贡献', label: '特征贡献（演示条目）', trace: '追溯特征标识：未提供-待回填' },
            { id: 'A-02', type: '事件贡献', label: '事件贡献（演示条目）', trace: '追溯事件标识：未提供-待回填' },
            { id: 'A-03', type: '结构贡献', label: '结构贡献（演示条目）', trace: '追溯结构标识：未提供-待回填' },
          ],
          threshold: PENDING_TEXT,
        };
        case 'versions': return { rows: versions.map((v) => ({ ...v })), readonly: true, rollback: '「回滚」承载待 RV-01/FE-O-9 关闭' };
        case 'scenarios': return {
          baseline: { id: 'V-0001', name: '基准版本（只读）', readonly: true, value: PENDING_TEXT },
          scenarios: scenarios.map((s) => ({ ...s })),
          constraints: ['产能上限封顶：机制可见（数值未提供-待回填）', '非负约束：机制可见（数值未提供-待回填）'],
        };
        case 'hierarchy': return {
          product: ['集团', '品牌', '车系', '车型款'],
          region: ['全国', '大区', '省', '城市'],
          cross: ['动力类型（主数据驱动）', '价格带（主数据驱动）'],
          tolerance: PENDING_TEXT,
          notice: '层级深度与交叉维度待 FE-O-7/O5 关闭；由主数据/字典驱动不硬编码',
        };
        case 'ingest': return {
          rows: [
            { name: '数据源接入状态', state: '未提供-待回填', text: '状态标识有文本冗余' },
            { name: '质量报告', state: '未提供-待回填', text: '脏数据/豁免状态带说明' },
            { name: '外部数据授权结论', state: '未提供-待回填', text: '只读查看，不承担接入实现' },
          ],
          lag: '数据到达滞后：未提供-待回填',
        };
        case 'export': return { rows: forecastPoints(query).filter((p) => p.phase === '预测') };
        default: return { rows: [], empty: true };
      }
    },
    async submit(payload = {}) {
      counter += 1;
      const taskId = `T-${String(counter).padStart(4, '0')}`;
      const task = { taskId, status: '排队', reason: '', versionId: '', steps: 0, simulateFailure: Boolean(payload.simulate_failure) };
      tasks.set(taskId, task);
      return { taskId, status: task.status };
    },
    async task(taskId) {
      const task = tasks.get(taskId);
      if (!task) return { taskId, status: '失败', reason: '演示：任务不存在', versionId: '' };
      if (task.status === '排队') task.status = '运行';
      else if (task.status === '运行') {
        task.status = task.simulateFailure ? '失败' : '成功';
        task.reason = task.simulateFailure ? '演示：模拟任务失败（无错误码数值）' : '';
        task.versionId = task.simulateFailure ? '' : `V-${String(1000 + counter).padStart(4, '0')}`;
      }
      return { ...task };
    },
    async rerun(taskId) {
      const task = tasks.get(taskId);
      if (!task) throw new Error('演示：任务不存在');
      task.status = '排队';
      task.simulateFailure = false;
      return { ...task };
    },
    async commit(action, payload = {}) {
      if (action === '保存情景') {
        const name = String(payload.name ?? '').trim();
        if (!name) throw new Error('情景名称必填');
        scenarios.push({
          id: `S-${String(scenarios.length + 1).padStart(4, '0')}`,
          name,
          params: '演示参数快照',
          cap: '产能上限封顶：机制可见',
          nonNegative: '非负约束：机制可见',
        });
        return { after: name };
      }
      if (action === '冻结版本') {
        const version = versions.find((v) => v.id === payload.version_id);
        if (!version) throw new Error(`未知版本 ${String(payload.version_id ?? '')}：冻结被拒绝`);
        version.frozen = true;
        return { after: payload.version_id ?? '' };
      }
      return { after: payload.after ?? '' };
    },
  };
  return provider;
}
