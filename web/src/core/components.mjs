/**
 * FD-03/04/08/09/11 共享组件：语义化表格、图表与文本等价物、表单、状态分支、
 * 导出/订阅面板、审计表与归因抽屉。所有数值统一经 format.mjs 的四要素渲染器。
 */
import { escapeHtml, renderNumber, renderNumberText } from './format.mjs';
import {
  CONSISTENCY_STATES, FORECAST_NOT_TARGET, PENDING_TEXT,
  intervalValidity, measureLabel, qualityLabel,
} from './rules.mjs';

const h = escapeHtml;

/** 质量标识值 → 标签字典；未知值不得误标为「脏数据」（FE-B-06）。 */
const QUALITY_FLAGS = Object.freeze({
  '脏数据（质量规则未通过）': 'dirty',
  '已豁免（附豁免说明）': 'exempt',
  '正常': 'normal',
});

export function sampleBanner(notice) {
  return `<p class="notice" role="note">${h(notice)}</p>`;
}

export function contextBarContent(state, ctx = {}) {
  const label = measureLabel(state.measure_type);
  return `
    <span class="ctx-item">口径：<strong id="ctx-measure">${h(label)}</strong></span>
    <span class="ctx-item">版本 ID：<strong id="ctx-version">${h(state.version_id)}</strong></span>
    <span class="ctx-item">情景：<strong id="ctx-scenario">${h(state.scenario_id)}</strong></span>
    <a class="ctx-item" href="#/versions" data-route="versions">四版本摘要入口</a>
    <a class="ctx-item" href="#/forecast" data-route="forecast">任务状态入口${ctx.taskId ? `（${h(ctx.taskId)}）` : ''}</a>
    <button class="ctx-item" type="button" data-action="open-export" id="open-export">导出/订阅(V-03)</button>
    <button class="ctx-item" type="button" data-action="assumptions" id="open-assumptions">假设说明入口</button>`;
}

export function navLinks(role, allowed, routes) {
  if (!role) return '<li><a href="#/login" data-route="login" data-action="nav">登录(P-01)</a></li>';
  return routes
    .filter((route) => allowed.includes(route.id))
    .map((route) => `<li><a href="#/${h(route.id)}" data-route="${h(route.id)}" data-action="nav">${h(route.short)}</a></li>`)
    .join('');
}

export function statusBlock(view) {
  if (!view || view.kind === 'ok') return '';
  const actions = view.actions.map((a, i) => `<button type="button" class="btn" data-action="status-recover" data-recover="${h(a)}" data-recover-kind="${h(view.actionKinds?.[i] ?? 'back')}">${h(a)}</button>`).join('');
  return `<section class="status-block" role="status" aria-label="状态：${h(view.title)}">
    <h2>${h(view.title)}</h2>
    <p>${h(view.message)}</p>
    <p class="snapshot">${h(view.snapshotText)}</p>
    <div class="actions">${actions}</div>
  </section>`;
}

function svgChart(points) {
  const forecast = points.filter((p) => p.phase === '预测');
  const history = points.filter((p) => p.phase === '历史');
  const values = [
    ...forecast.flatMap((p) => [p.p10, p.p50, p.p90, p.point]),
    ...history.map((p) => p.actual),
  ].filter((v) => typeof v === 'number');
  const min = Math.min(...values) - 10;
  const max = Math.max(...values) + 10;
  const span = max - min || 1;
  const x = (i, total) => 40 + (i * 520) / Math.max(1, total - 1);
  const y = (v) => 220 - ((v - min) / span) * 190;
  const line = (key, cls, dash) => `<polyline class="${cls}" ${dash ? `stroke-dasharray="${dash}"` : ''} points="${forecast.map((p, i) => `${x(i, forecast.length)},${y(p[key])}`).join(' ')}" />`;
  const historyPoints = history.map((p, i) => `<rect class="actual-mark" x="${x(i, history.length) - 4}" y="${y(p.actual) - 4}" width="8" height="8" />`).join('');
  return `<svg viewBox="0 0 600 240" role="img" aria-label="销量趋势图：点预测折线、P10 与 P90 虚线区间带、P50 点线、历史实际方块标记；完整数值见下方文本等价表格">
    <line class="axis" x1="40" y1="220" x2="580" y2="220" />
    ${line('p10', 'band-line', '6 4')}${line('p90', 'band-line', '6 4')}
    ${line('p50', 'median-line', '2 3')}${line('point', 'point-line', '')}
    ${historyPoints}
  </svg>`;
}

/** FD-09：图表 + 始终可见的语义化表格等价物；区间异常时不渲染区间带。 */
export function chartFigure(data, state, options = {}) {
  const points = data.points ?? [];
  const invalid = points.some((p) => p.phase === '预测' && !intervalValidity(p));
  const showBand = !invalid && !options.forceAnomaly;
  const rows = points.map((p) => {
    const interval = p.phase === '预测' && showBand ? `P10 ${p.p10} / P50 ${p.p50} / P90 ${p.p90}` : null;
    const value = p.phase === '预测' ? p.point : p.actual;
    const qualityText = p.quality ? qualityLabel(QUALITY_FLAGS[p.quality]) : '';
    const quality = qualityText && qualityText !== PENDING_TEXT ? qualityText : null;
    return `<tr>
      <th scope="row">${h(p.period)}</th>
      <td>${h(p.phase)}</td>
      <td>${renderNumber({ value, measure: state.measure_type, interval, version: data.version, phase: p.phase, assumption: '假设说明入口', quality, sample: true })}</td>
      <td>${showBand && p.phase === '预测' ? h(`区间带 ${interval}`) : (p.phase === '预测' ? '区间带未渲染（异常态保留点预测）' : '不适用')}</td>
      <td>${p.quality ? `<span class="badge" role="note">${h(qualityText)}</span>` : '<span class="badge">正常</span>'}</td>
    </tr>`;
  }).join('');
  return `<figure class="chart-figure" aria-label="结果趋势图与文本等价表格">
    ${sampleBanner(data.notice)}
    ${showBand ? svgChart(points) : '<p class="notice" role="note">区间下界 > 上界：不渲染区间带，保留点预测与语境条（FD-04 数据异常态）。</p>'}
    <figcaption>图例（非颜色冗余）：点预测=实线，P10/P90=虚线，P50=点线，历史实际=方块；<strong>${h(FORECAST_NOT_TARGET)}</strong>；版本 ${h(data.version)}；口径 ${h(measureLabel(state.measure_type))}。</figcaption>
    <div class="table-scroll" tabindex="0" role="region" aria-label="结果数据表格，可横向滚动（键盘可滚动）">
      <table>
        <caption>与图表等价的文本/表格数值（同源渲染，含口径、区间、版本与历史/预测分界）</caption>
        <thead><tr><th scope="col">周期</th><th scope="col">历史/预测</th><th scope="col">数值与四要素语境</th><th scope="col">区间说明</th><th scope="col">质量标识</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <p class="table-scroll-hint">窄屏或放大文本时表格容器可横向滚动（键盘 Tab 聚焦后方向键滚动）。</p>
  </figure>`;
}

export function filterForm(state, dict) {
  const options = (field, items, label) => {
    const opts = items.map((item) => {
      const value = typeof item === 'string' ? item : item.id;
      const text = typeof item === 'string' ? item : item.label;
      return `<option value="${h(value)}"${String(state[field]) === String(value) ? ' selected' : ''}>${h(text)}</option>`;
    }).join('');
    return `<div class="field"><label for="filter-${h(field)}">${h(label)}</label>
      <select id="filter-${h(field)}" name="${h(field)}" data-field="${h(field)}">${opts}</select></div>`;
  };
  return `<form id="global-filter" aria-label="全局筛选器（口径必选单选）" class="filter-form">
    ${options('measure_type', dict.measures, '口径（必选单选）')}
    ${options('product_level', dict.product_levels, '产品层级')}
    ${options('region_level', dict.region_levels, '区域层级')}
    ${options('horizon', dict.horizons, '预测周期（月）')}
    ${options('window', dict.windows, '时间/回测窗口')}
    ${options('powertrain', dict.powertrains, '动力类型')}
    ${options('price_band', dict.price_bands, '价格带')}
    ${options('version_id', dict.versions, '版本（只读读取目标）')}
    ${options('scenario_id', dict.scenarios, '情景')}
    ${options('annotation', dict.annotations, '标注态')}
    <div class="actions">
      <button class="btn primary" type="submit">应用筛选（全页同步刷新）</button>
      <button class="btn" type="button" data-action="share">生成分享链接</button>
      <button class="btn" type="button" data-action="cross-measure">尝试跨口径汇总</button>
    </div>
    <p class="notice" role="note">${h(dict.role_notice)}；${h(dict.contract_notice)}</p>
  </form>`;
}

export function forecastForm(state, dict, task) {
  const opts = (items, selected) => items.map((i) => `<option value="${h(i)}"${i === selected ? ' selected' : ''}>${h(i)}</option>`).join('');
  return `<form id="forecast-form" aria-label="预测发起表单" class="stack-form">
    <label for="f-measure">口径</label>
    <select id="f-measure" name="measure_type">${opts(dict.measures.map((m) => m.id), state.measure_type)}</select>
    <label for="f-product">产品层级</label>
    <select id="f-product" name="product_level">${opts(dict.product_levels, state.product_level)}</select>
    <label for="f-region">区域层级</label>
    <select id="f-region" name="region_level">${opts(dict.region_levels, state.region_level)}</select>
    <label for="f-horizon">周期（月）</label>
    <select id="f-horizon" name="horizon">${opts(dict.horizons, state.horizon)}</select>
    <label for="f-scenario">情景参数</label>
    <input id="f-scenario" name="scenario_params" type="text" value="演示参数（未提供-待回填）" />
    <label class="check"><input type="checkbox" name="simulate_failure" id="f-fail" /> 演示：模拟一次失败（用于状态与重跑机制）</label>
    <div class="actions"><button class="btn primary" type="submit">发起预测（仅键盘可提交）</button></div>
  </form>
  <section aria-label="任务状态" class="task-panel" role="status">
    <h2>任务状态</h2>
    ${task ? `<p>任务 ID：<strong>${h(task.taskId)}</strong>；状态：<span class="badge">${h(task.status)}</span>${task.reason ? `；失败原因：${h(task.reason)}` : ''}${task.versionId ? `；新版本：${h(task.versionId)}` : ''}</p>
      <div class="actions">
        <button class="btn" type="button" data-action="task-refresh" data-task="${h(task.taskId)}">刷新任务状态</button>
        <button class="btn" type="button" data-action="rerun" data-task="${h(task.taskId)}">重跑入口</button>
      </div>` : '<p>尚未发起任务。终态、失败原因与重跑入口将在提交后显示。</p>'}
  </section>`;
}

export function scenarioSection(data, state) {
  const cards = data.scenarios.map((s) => `<article class="card" aria-label="${h(s.name)}">
    <h3>${h(s.name)}</h3>
    <p>${h(s.params)}</p><p>${h(s.cap)}；${h(s.nonNegative)}</p>
    <p>与基准差异：<span class="badge" role="note">${h(PENDING_TEXT)}（不依赖单一颜色）</span></p>
  </article>`).join('');
  return `<section aria-label="基准版本（只读）"><h2>基准版本（只读锁定）</h2>
    <p>${h(data.baseline.name)}；版本 ${h(data.baseline.id)}；数值 ${h(data.baseline.value)}；情景不写基准。</p></section>
    <form id="scenario-form" aria-label="情景命名保存" class="stack-form">
      <label for="scenario-name">情景名称</label><input id="scenario-name" name="name" type="text" required />
      <label for="scenario-param">参数组</label><input id="scenario-param" name="params" type="text" value="未提供-待回填" />
      <div class="actions"><button class="btn primary" type="submit">命名保存情景（写操作触发审计）</button></div>
    </form>
    <section aria-label="情景并排对比"><h2>≥2 情景并排对比</h2>
      <div class="card-grid">${cards}</div>
      <ul>${data.constraints.map((c) => `<li>${h(c)}</li>`).join('')}</ul>
      <p><button class="btn" type="button" data-action="back-to-baseline">回看基准数值（读操作）</button></p>
    </section>`;
}

export function metricTable(data) {
  const rows = data.rows.map((r) => `<tr><th scope="row">${h(r.lifecycle)}</th><td>${h(r.horizon)}</td><td>${h(r.metric)}</td><td>${h(r.value)}</td><td>${h(r.semantics)}</td></tr>`).join('');
  return `<section aria-label="精度与回测指标"><h2>指标语义化表格（四类分层 × 分周期）</h2>
    <div class="table-scroll" tabindex="0" role="region" aria-label="精度指标表格，可横向滚动">
      <table><caption>WAPE 为主指标；数值未提供-待回填，不显示达标线或「已达标」结论</caption>
        <thead><tr><th scope="col">车型分层</th><th scope="col">周期（月）</th><th scope="col">指标</th><th scope="col">数值</th><th scope="col">公式/语义（以 metrics.py 为准）</th></tr></thead>
        <tbody>${rows}</tbody></table></div>
    <h2>基线对比（模块默认值标注）</h2><ul>${data.baselines.map((b) => `<li>${h(b.name)}：${h(b.note)}</li>`).join('')}</ul>
    <h2>禁止未来信息泄漏标注</h2><ul>${data.notes.map((n) => `<li>${h(n)}</li>`).join('')}</ul>
    <p class="notice" role="note">阈值 ${h(data.thresholds)}；不判定达标，也不按总体均值合并分层指标。</p></section>`;
}

export function deviationTable(data) {
  const rows = data.rows.map((r) => `<tr><th scope="row">${h(r.id)}</th><td>${h(r.period)}</td><td>${h(r.actual)}</td><td>${h(r.deviation)}</td><td><span class="badge" role="note">${h(r.alert)}</span></td></tr>`).join('');
  return `<section aria-label="偏差列表"><h2>偏差列表与告警状态</h2>
    <div class="table-scroll" tabindex="0" role="region" aria-label="偏差表格，可横向滚动">
      <table><caption>告警状态有文本冗余；阈值未提供-待回填，不判超标</caption>
        <thead><tr><th scope="col">编号</th><th scope="col">周期</th><th scope="col">实际值</th><th scope="col">偏差</th><th scope="col">告警状态</th></tr></thead>
        <tbody>${rows}</tbody></table></div>
    <p>阈值配置入口：<button class="btn" type="button" data-action="threshold">阈值配置（${h(data.threshold)}）</button>；归属待 RV-03/FE-O-9 关闭。</p>
    <h2>归因条目入口（V-06 抽屉）</h2>
    <ul>${data.attributions.map((a) => `<li>${h(a.label)}（${h(a.type)}）<button class="btn" type="button" data-action="open-drawer" data-entry="${h(a.id)}">打开归因详情</button></li>`).join('')}</ul></section>`;
}

export function versionTable(data, state = {}) {
  const rows = data.rows.map((v) => `<tr><th scope="row">${h(v.id)}</th><td>${h(v.data)}</td><td>${h(v.feature)}</td><td>${h(v.model)}</td><td>${h(v.param)}</td><td>${h(v.operator)}</td><td>${h(v.time)}</td><td><span class="badge">${v.frozen ? '已冻结' : '未冻结'}</span></td></tr>`).join('');
  return `<section aria-label="版本列表"><h2>四版本与操作人/时间</h2>
    <div class="table-scroll" tabindex="0" role="region" aria-label="版本表格，可横向滚动">
      <table><caption>历史版本只读，不被覆盖；操作人脱敏展示</caption>
        <thead><tr><th scope="col">版本</th><th scope="col">数据版本</th><th scope="col">特征版本</th><th scope="col">模型版本</th><th scope="col">参数版本</th><th scope="col">操作人</th><th scope="col">时间</th><th scope="col">状态</th></tr></thead>
        <tbody>${rows}</tbody></table></div>
    <div class="actions">
      <a class="btn" href="#/version-compare" data-route="version-compare">对比/重放(V-02)</a>
      <button class="btn" type="button" data-action="freeze" data-version="${h(state.version_id || data.rows.at(-1)?.id || '')}">冻结当前版本（写操作触发审计）</button>
    </div>
    <p class="notice" role="note">${h(data.rollback)}；重放任务消费来源待 RV-04 关闭。</p></section>`;
}

export function auditTable(events) {
  const rows = events.map((e, i) => `<tr><th scope="row">${i + 1}</th><td>${h(e.actor)}</td><td>${h(e.time)}</td><td>${h(e.action)}</td><td>${h(e.object)}</td><td>${h(e.before ?? PENDING_TEXT)}</td><td>${h(e.after ?? PENDING_TEXT)}</td></tr>`).join('');
  return `<section aria-label="审计日志"><h2>写操作审计（V-04）</h2>
    <form id="audit-filter" aria-label="审计查询筛选" class="stack-form">
      <label for="audit-action">按操作筛选</label><input id="audit-action" name="action" type="search" placeholder="留空显示全部" />
      <button class="btn" type="submit">查询</button>
    </form>
    <div class="table-scroll" tabindex="0" role="region" aria-label="审计表格，可横向滚动">
      <table><caption>操作人/时间/对象/前后值；越权拒绝记录是否可查待 RV-09 关闭</caption>
        <thead><tr><th scope="col">#</th><th scope="col">操作人</th><th scope="col">时间</th><th scope="col">操作</th><th scope="col">对象</th><th scope="col">前值</th><th scope="col">后值</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="7">${h(PENDING_TEXT)}：尚无写操作，执行配置写操作后可查询。</td></tr>`}</tbody></table></div></section>`;
}

export function ingestList(data) {
  return `<section aria-label="接入状态与质量报告（只读查看）"><h2>接入状态与质量报告</h2>
    <ul>${data.rows.map((r) => `<li>${h(r.name)}：<span class="badge" role="note">${h(r.state)}</span>；${h(r.text)}</li>`).join('')}</ul>
    <p>${h(data.lag)}；V-05 只读查看，不承担接入实现。</p></section>`;
}

export function hierarchyView(data, state, trail) {
  const current = trail.at(-1) ?? data.product[0];
  return `<section aria-label="层级下钻"><h2>层级树与面包屑（V-01）</h2>
    <nav aria-label="面包屑"><ol class="breadcrumb">${trail.map((t, i) => `<li>${i === trail.length - 1 ? `<span aria-current="location">${h(t)}</span>` : `<button class="btn link" type="button" data-action="breadcrumb" data-depth="${i}">${h(t)}</button>`}</li>`).join('')}</ol></nav>
    <div class="actions">${data.product.map((p) => `<button class="btn" type="button" data-action="drill" data-node="${h(p)}" aria-pressed="${p === current}">${h(p)}</button>`).join('')}</div>
    <p>交叉维度：${data.cross.map(h).join('、')}；区域层级由主数据驱动，深度待 FE-O-7。</p>
    <p>一致性三态：<span class="badge" role="note">${h(CONSISTENCY_STATES.pending)}</span>（容差 ${h(data.tolerance)}，容差未回填不判定为「一致」）。</p>
    <p>各层独立指标：${h(PENDING_TEXT)}；口径 ${h(measureLabel(state.measure_type))}；版本 ${h(state.version_id)}。</p>
    <p class="notice" role="note">${h(data.notice)}</p></section>`;
}

export function versionCompare(state) {
  return `<section aria-label="版本对比与重放"><h2>两版本差异与同版本参数重放（V-02）</h2>
    <p>版本 A：${h(state.version_id)}；版本 B：${h(PENDING_TEXT)}（由版本列表选择，字段级契约待 FE-O-3）。</p>
    <p>差异文本等价物：<span class="badge" role="note">${h(PENDING_TEXT)}</span>；不以单一颜色区分。</p>
    <p>历史版本只读；重放结果不一致视为异常并给出原因入口。</p>
    <div class="actions"><button class="btn" type="button" data-action="replay">同版本参数重放（读侧）</button><a class="btn" href="#/versions" data-route="versions">返回版本管理</a></div>
    <p class="notice" role="note">「回滚」入口承载待 RV-01/FE-O-9 关闭；重放任务消费来源待 RV-04 关闭。</p></section>`;
}

export function dictionaryView(dict, state) {
  return `<section aria-label="口径字典"><h2>口径字典（查询/导出）</h2>
    <ul>${dict.measures.map((m) => `<li>${h(m.label)}（${h(m.id)}）</li>`).join('')}</ul>
    <p>字典/调度/权限查看：${h(PENDING_TEXT)}（配置由主数据/字典驱动，不硬编码）。</p>
    <p>车型历史归属/生效区间控件承载待 RV-05 关闭。</p>
    <div class="actions">
      <button class="btn" type="button" data-action="threshold">告警阈值配置（${h(PENDING_TEXT)}）</button>
      <button class="btn" type="button" data-action="export-dictionary">导出口径字典（演示）</button>
      <a class="btn" href="#/audit" data-route="audit">审计日志(V-04)</a>
      <a class="btn" href="#/ingest" data-route="ingest">接入状态(V-05)</a>
    </div>
    <p class="notice" role="note">当前口径 ${h(measureLabel(state.measure_type))}；写操作集中触发审计（4.4 约束 2）。</p></section>`;
}

export function drawerContent(entry) {
  return `<h2 id="drawer-title">归因详情（V-06）</h2>
    <p>三类归因贡献：特征贡献 / 事件贡献 / 结构贡献，均可追溯到具体特征或事件。</p>
    ${entry ? `<p>当前条目：${h(entry.label)}（${h(entry.type)}）；${h(entry.trace)}。</p>` : `<p>${h(PENDING_TEXT)}。</p>`}
    <p>归因展示层级与钻取终点待 DQ-05 关闭；窄屏不遮挡归因依据。</p>
    <button class="btn" type="button" data-action="close-dialog">关闭抽屉（Esc 同效，焦点返回触发控件）</button>`;
}

export function exportPanelContent(state) {
  return `<h2 id="export-title">导出与订阅（V-03）</h2>
    <p>按当前筛选 + 版本快照导出：口径 ${h(measureLabel(state.measure_type))}；版本 ${h(state.version_id)}；情景 ${h(state.scenario_id)}；回测窗口 ${h(state.window)}；标注态 ${h(state.annotation)}。</p>
    <p>导出文件逐项复用页面数值语境（口径标签、区间、版本号、假设说明）。格式/渠道待 FE-O-8/DQ-04 关闭。</p>
    <form id="export-form" aria-label="导出配置" class="stack-form">
      <label for="export-scope">导出范围</label>
      <select id="export-scope" name="scope"><option>当前筛选 + 版本快照</option></select>
      <label class="check"><input type="checkbox" name="subscribe" id="export-subscribe" /> 订阅按配置推送（渠道未提供-待回填）</label>
      <div class="actions"><button class="btn primary" type="submit">生成演示导出</button></div>
    </form>
    <p id="export-progress" role="status" aria-live="polite">导出进度：未开始。</p>
    <button class="btn" type="button" data-action="close-dialog">关闭面板（Esc 同效）</button>`;
}

export function assumptionsContent(state) {
  return `<h2 id="assumptions-title">假设说明入口</h2>
    <p>口径：${h(measureLabel(state.measure_type))}；版本：${h(state.version_id)}；情景：${h(state.scenario_id)}。</p>
    <p>区间或假设说明、版本标识、历史/预测分界与「${h(FORECAST_NOT_TARGET)}」提示随每个数值传播；语境条不可折叠到「帮助」里。</p>
    <p>特征可用起点、数据到达滞后、滚动原点切分说明见精度与回测报告；阈值 ${h(PENDING_TEXT)}。</p>
    <button class="btn" type="button" data-action="close-dialog">关闭（Esc 同效）</button>`;
}

export { renderNumberText };
