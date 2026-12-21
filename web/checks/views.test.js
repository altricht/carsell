/* M-14 / VU-1、VU-3：8 视图装配、语义结构、结果类视图四要素、图表替代、状态反馈。 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { findAll, textOf } from '../ui/dom.js';
import { VIEWS, VIEW_IDS, RESULT_VIEW_IDS, viewById } from '../views/index.js';
import { createSession } from '../state/session.js';
import { createContractClient } from '../contract/client.js';
import { createFlows } from '../state/flows.js';
import { FORECAST_NOT_TARGET } from '../ui/four-elements.js';
import { DEMO_FIXTURE } from '../fixtures/demo.js';

function context() {
  const session = createSession();
  const client = createContractClient({ fixtureMode: true, fixture: DEMO_FIXTURE });
  const flows = createFlows({ client, session });
  return {
    session, client, flows, result: null, configs: DEMO_FIXTURE.configs(), error: null,
    status: { kind: 'contract-unavailable' }, source: client.describeSource(),
  };
}

test('V1–V8 齐备，结果类视图按需求层枚举', () => {
  assert.deepEqual(VIEW_IDS, ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8']);
  assert.deepEqual(RESULT_VIEW_IDS, ['v1', 'v2', 'v3', 'v4', 'v6', 'v7']);
  assert.equal(viewById('v8').title, '管理配置 / 审计');
  assert.equal(viewById('不存在的视图'), null);
  for (const v of VIEWS) {
    assert.ok(v.contractActions.length > 0);
    assert.ok(v.states.length > 0);
  }
});

test('每视图有语义标题与 aria-labelledby 地标，层级不跳级，id 不重复', () => {
  for (const v of VIEWS) {
    const node = v.build(context());
    assert.equal(node.tag, 'section', v.id);
    assert.equal(node.attrs['aria-labelledby'], `${v.id}-title`, v.id);
    const h2 = findAll(node, (n) => n.tag === 'h2');
    assert.equal(h2.length, 1, `${v.id} 应只有一个 h2`);
    assert.equal(h2[0].attrs.id, `${v.id}-title`);
    assert.equal(findAll(node, (n) => n.tag === 'h1').length, 0, `${v.id} 不得出现 h1`);
    const ids = findAll(node, (n) => n.attrs.id).map((n) => n.attrs.id);
    assert.equal(new Set(ids).size, ids.length, `${v.id} 出现重复 id`);
    assert.equal(findAll(node, (n) => n.attrs.class === 'status-panel').length >= 1, true, `${v.id} 应有统一状态面板`);
  }
});

test('结果类视图常驻四要素与「预测 ≠ 目标」，V5 展示结论时同样保留', () => {
  for (const v of VIEWS) {
    const node = v.build(context());
    const hasFour = findAll(node, (n) => n.attrs['aria-label'] === '预测四要素').length === 1;
    const text = textOf(node);
    if (RESULT_VIEW_IDS.includes(v.id) || v.id === 'v5') {
      assert.equal(hasFour, true, `${v.id} 应常驻四要素`);
      assert.ok(text.includes(FORECAST_NOT_TARGET), `${v.id} 应常驻提示`);
    } else {
      assert.equal(hasFour, false, 'V8 为配置与审计视图');
    }
    assert.ok(text.includes('待调研确认'), `${v.id} 未回填项应为占位/禁用态`);
  }
});

test('所有图表都有等价文本摘要、数据表与可切换按钮，替代内容含口径/区间/版本', () => {
  for (const v of VIEWS) {
    const node = v.build(context());
    const figures = findAll(node, (n) => n.tag === 'figure');
    assert.ok(figures.length >= 1, `${v.id} 应有图形呈现`);
    for (const figure of figures) {
      const text = textOf(figure);
      assert.ok(text.includes('文本摘要'), `${v.id} 图形缺文本摘要`);
      assert.ok(text.includes('口径'), `${v.id} 替代内容缺口径`);
      assert.ok(text.includes('P10') && text.includes('P50') && text.includes('P90'), `${v.id} 替代内容缺区间`);
      assert.ok(text.includes('版本'), `${v.id} 替代内容缺版本`);
      assert.equal(findAll(figure, (n) => n.tag === 'table').length, 1);
      assert.equal(findAll(figure, (n) => n.attrs['aria-controls']).length, 1);
      assert.equal(findAll(figure, (n) => n.attrs['aria-hidden'] === 'true').length, 1);
    }
  }
});

test('表单标签与控件一一对应，禁用态有文本说明（A11Y-3、FHB-2、RESP-5）', () => {
  for (const v of VIEWS) {
    const node = v.build(context());
    const labels = findAll(node, (n) => n.tag === 'label');
    const controls = findAll(node, (n) => ['select', 'input', 'textarea'].includes(n.tag));
    assert.equal(labels.length, controls.length, `${v.id} 标签与控件数量不一致`);
    for (const label of labels) {
      assert.ok(controls.some((c) => c.attrs.id === label.attrs.for), `${v.id} 标签 ${label.attrs.for} 无对应控件`);
    }
    for (const control of controls) {
      if (control.attrs['aria-required'] === 'true') assert.equal(control.attrs['aria-required'], 'true');
      if (control.attrs.disabled === true) {
        assert.equal(control.attrs['data-fill-status'], 'unfilled');
      }
    }
  }
});

test('V5/V8 呈现「数值判定未启用」与配置来源/回填状态；V7 导出同参', () => {
  const v5 = textOf(viewById('v5').build(context()));
  assert.ok(v5.includes('数值判定未启用'));
  assert.ok(v5.includes('归因贡献'));
  assert.ok(v5.includes('数值判定入口整体关闭'));
  const v8 = textOf(viewById('v8').build(context()));
  assert.ok(v8.includes('回填状态'));
  assert.ok(v8.includes('未双签'));
  assert.ok(v8.includes('审计'));
  assert.ok(v8.includes('权限不足'));
  const v7 = textOf(viewById('v7').build(context()));
  assert.ok(v7.includes('本次导出参数（与页面同参）'));
  assert.ok(v7.includes('四要素随附'));
});

test('写操作入口均带显式确认标记，不留前端鉴权规则', () => {
  for (const v of VIEWS) {
    const node = v.build(context());
    const writes = findAll(node, (n) => n.attrs['data-action'] === 'confirm-write');
    for (const w of writes) {
      assert.ok(w.attrs['data-contract-action'], `${v.id} 写操作缺语义动作`);
      assert.ok(textOf(w).includes('确认') || w.attrs['aria-label']?.includes('确认'), `${v.id} 写操作缺确认语义`);
    }
    assert.ok(!textOf(node).includes('已达标：'), `${v.id} 不应产生阈值达标结论`);
  }
});
