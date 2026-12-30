/* FD-V-1：描述符 → DOM 渲染器的属性、事件与布尔属性行为（最小假 DOM）。
 * 不覆盖真实浏览器/辅助技术/视口行为；那部分见 checks/walkthrough.md（待执行）。 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { h, render, mount } from '../ui/dom.js';
import { navigation, REPORT_ANCHORS } from '../ui/layout.js';

function fakeElement(tag, doc) {
  return {
    tag, attrs: {}, children: [], listeners: {}, value: undefined, hidden: false, disabled: false,
    ownerDocument: doc,
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'hidden' || k === 'disabled') this[k] = true; },
    getAttribute(k) { return this.attrs[k] ?? null; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; },
    replaceChildren(...nodes) { this.children = nodes; for (const n of nodes) n.parentNode = this; },
    focus() { this.focused = true; },
  };
}
function fakeDoc() {
  const doc = {
    activeElement: null,
    createElement(tag) { return fakeElement(tag, doc); },
    createTextNode(text) { return { text, ownerDocument: doc }; },
  };
  return doc;
}

test('render 写出语义属性、布尔属性与事件处理器', () => {
  const doc = fakeDoc();
  let clicked = 0;
  const node = h('button', {
    type: 'button', 'aria-expanded': 'false', 'aria-controls': 't', disabled: true, onclick: () => { clicked += 1; },
  }, '显示等价数据表');
  const el = render(node, doc);
  assert.equal(el.tag, 'button');
  assert.equal(el.attrs.type, 'button');
  assert.equal(el.attrs['aria-expanded'], 'false');
  assert.equal(el.attrs['aria-controls'], 't');
  assert.equal(el.disabled, true);
  assert.equal(el.children[0].text, '显示等价数据表');
  el.listeners.click();
  assert.equal(clicked, 1);
});

test('mount 清空并替换容器内容；唯一导航只渲染页内定位锚点', () => {
  const doc = fakeDoc();
  const container = fakeElement('nav', doc);
  container.appendChild(fakeElement('span', doc));
  mount(container, navigation({ folded: false }));
  assert.equal(container.children.length, 1);
  const list = container.children[0];
  assert.equal(list.tag, 'ul');
  assert.equal(list.attrs['aria-label'], '报告页内定位');
  assert.equal(list.children.length, REPORT_ANCHORS.length);
  assert.equal(list.children[0].children[0].attrs.href, '#report-filters');
  assert.equal(list.children[0].children[0].attrs['data-anchor'], 'report-filters');
  assert.ok(list.children.every((li) => li.children[0].attrs['aria-label']));
  assert.ok(list.children.every((li) => !li.children[0].attrs['data-view']));
  mount(container, navigation({ folded: true }));
  assert.equal(container.children[0].attrs['data-folded'], 'true');
  assert.equal(container.children[0].children.length, REPORT_ANCHORS.length, '折叠只改呈现，不移除锚点');
  mount(container, null);
  assert.equal(container.children.length, 0);
});
