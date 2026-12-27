/**
 * 测试专用的最小 DOM stub（零第三方依赖，仅被 tests/*.test.mjs 引用，不进入 dist/）。
 *
 * 能力边界（必须如实声明）：只实现展示层源码实际用到的 DOM API 子集，用于执行
 * 路由 / 表单提交 / 导出阻断 / 表格排序 / aria 关系等 DOM 级运行时场景；
 * 不实现布局、样式计算、真实焦点顺序、可访问性树、屏幕阅读器、视口或对比度，
 * 因此不能替代 FVP-03~08 的浏览器 / 辅助技术验证，也不产生 FAC 应留存证据。
 *
 * 与真实浏览器的已知差异：
 * - announce() 的 window.setTimeout(0) 被同步执行，便于断言 live region 文本；
 * - 事件不冒泡（测试直接对目标节点派发 submit / click）；
 * - 点击带 href="#..." 的链接由 clickLink() 显式模拟浏览器默认行为（改写 hash + hashchange）。
 */
export function installDom({ hash = '#/p-01', narrow = false } = {}) {
  const windowListeners = new Map();

  class StubNode {
    constructor() {
      this.childNodes = [];
      this.parentNode = null;
      this._listeners = new Map();
    }
    get children() {
      return this.childNodes.filter((node) => node instanceof StubElement);
    }
    get textContent() {
      return this.childNodes.map((node) => node.textContent).join('');
    }
    set textContent(value) {
      this.replaceChildren(new StubText(value));
    }
    append(...items) {
      for (const item of items) {
        const node = item instanceof StubNode ? item : new StubText(item);
        if (node.parentNode) node.remove();
        node.parentNode = this;
        this.childNodes.push(node);
      }
      return this;
    }
    replaceChildren(...items) {
      for (const child of [...this.childNodes]) child.parentNode = null;
      this.childNodes = [];
      this.append(...items);
      return this;
    }
    remove() {
      if (!this.parentNode) return;
      const index = this.parentNode.childNodes.indexOf(this);
      if (index >= 0) this.parentNode.childNodes.splice(index, 1);
      this.parentNode = null;
    }
    descendants() {
      const out = [];
      const walk = (node) => {
        for (const child of node.childNodes) {
          if (child instanceof StubElement) out.push(child);
          walk(child);
        }
      };
      walk(this);
      return out;
    }
    querySelectorAll(selector) {
      const parts = String(selector).trim().split(/\s+/);
      const last = parts[parts.length - 1];
      return this.descendants().filter((node) => {
        if (!matchesSimple(node, last)) return false;
        let ancestor = node.parentNode;
        for (let index = parts.length - 2; index >= 0; index -= 1) {
          let found = false;
          while (ancestor) {
            if (matchesSimple(ancestor, parts[index])) {
              found = true;
              ancestor = ancestor.parentNode;
              break;
            }
            ancestor = ancestor.parentNode;
          }
          if (!found) return false;
        }
        return true;
      });
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
    closest(selector) {
      let node = this;
      while (node) {
        if (matchesSimple(node, selector)) return node;
        node = node.parentNode;
      }
      return null;
    }
    addEventListener(type, handler) {
      if (!this._listeners.has(type)) this._listeners.set(type, []);
      this._listeners.get(type).push(handler);
    }
    dispatchEvent(event) {
      const evt = { type: event.type, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      evt.target = this;
      for (const handler of [...(this._listeners.get(evt.type) || [])]) handler(evt);
      return !evt.defaultPrevented;
    }
    focus() {
      document.activeElement = this;
    }
    showModal() {
      this._open = true;
    }
    close() {
      this._open = false;
      this.dispatchEvent({ type: 'close' });
    }
  }

  class StubText extends StubNode {
    constructor(text) {
      super();
      this._text = String(text);
    }
    get textContent() {
      return this._text;
    }
    set textContent(value) {
      this._text = String(value);
    }
  }

  class StubElement extends StubNode {
    constructor(tagName) {
      super();
      this._tagName = String(tagName).toUpperCase();
      this._attrs = new Map();
      this.dataset = {};
      this._value = undefined;
    }
    get tagName() {
      return this._tagName;
    }
    get id() {
      return this.getAttribute('id') || '';
    }
    set id(value) {
      this.setAttribute('id', value);
    }
    get className() {
      return this.getAttribute('class') || '';
    }
    set className(value) {
      this.setAttribute('class', value);
    }
    get hidden() {
      return this.hasAttribute('hidden');
    }
    set hidden(value) {
      if (value) this.setAttribute('hidden', '');
      else this.removeAttribute('hidden');
    }
    get disabled() {
      return this.hasAttribute('disabled');
    }
    set disabled(value) {
      if (value) this.setAttribute('disabled', '');
      else this.removeAttribute('disabled');
    }
    get value() {
      if (this._value !== undefined) return this._value;
      if (this.tagName === 'SELECT') {
        const first = this.querySelector('option');
        return first ? (first.getAttribute('value') ?? first.textContent) : '';
      }
      return '';
    }
    set value(value) {
      this._value = String(value);
    }
    setAttribute(name, value) {
      this._attrs.set(name, String(value));
      if (name.startsWith('data-')) {
        const key = name.slice(5).replace(/-([a-z])/g, (_, char) => char.toUpperCase());
        this.dataset[key] = String(value);
      }
    }
    getAttribute(name) {
      return this._attrs.has(name) ? this._attrs.get(name) : null;
    }
    hasAttribute(name) {
      return this._attrs.has(name);
    }
    removeAttribute(name) {
      this._attrs.delete(name);
    }
  }

  function matchesSimple(node, selector) {
    if (!(node instanceof StubElement)) return false;
    let rest = String(selector);
    const tagMatch = rest.match(/^[a-zA-Z][\w-]*/);
    let tag = null;
    if (tagMatch) {
      tag = tagMatch[0].toUpperCase();
      rest = rest.slice(tagMatch[0].length);
    }
    const classes = [];
    let id = null;
    const attrs = [];
    const token = /([.#])([\w-]+)|\[([^\]]+)\]/g;
    let match;
    while ((match = token.exec(rest)) !== null) {
      if (match[1] === '.') classes.push(match[2]);
      else if (match[1] === '#') id = match[2];
      else attrs.push(match[3]);
    }
    if (tag && node.tagName !== tag) return false;
    if (id && node.id !== id) return false;
    if (classes.some((name) => !node.className.split(/\s+/).includes(name))) return false;
    for (const attr of attrs) {
      const parsed = attr.match(/^([\w-]+)(?:=["']?([^"']*)["']?)?$/);
      if (!parsed) return false;
      const value = node.getAttribute(parsed[1]);
      if (value === null) return false;
      if (parsed[2] !== undefined && value !== parsed[2]) return false;
    }
    return true;
  }

  const root = new StubElement('body');
  const document = {
    title: '汽车销量预测系统',
    activeElement: null,
    createElement(tagName) {
      return new StubElement(tagName);
    },
    createTextNode(text) {
      return new StubText(text);
    },
    getElementById(id) {
      return root.querySelectorAll(`#${id}`)[0] || null;
    },
    querySelector(selector) {
      return root.querySelector(selector);
    },
    querySelectorAll(selector) {
      return root.querySelectorAll(selector);
    },
    contains(node) {
      return node === root || root.descendants().includes(node);
    },
  };

  const skip = document.createElement('a');
  skip.className = 'skip-link';
  skip.setAttribute('href', '#main');
  skip.textContent = '跳转到主内容';
  const app = document.createElement('div');
  app.id = 'app';
  const polite = document.createElement('div');
  polite.id = 'app-live-polite';
  polite.setAttribute('role', 'status');
  polite.setAttribute('aria-live', 'polite');
  const assertive = document.createElement('div');
  assertive.id = 'app-live-assertive';
  assertive.setAttribute('role', 'alert');
  assertive.setAttribute('aria-live', 'assertive');
  root.append(skip, app, polite, assertive);

  const window = {
    location: { hash },
    addEventListener(type, handler) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(handler);
    },
    matchMedia() {
      return { matches: narrow, addEventListener() {}, addListener() {} };
    },
    // announce() 的 0ms 延时在 stub 中同步执行，便于断言消息内容；不代表浏览器时序。
    setTimeout(handler) {
      handler();
      return 0;
    },
  };

  globalThis.document = document;
  globalThis.window = window;
  globalThis.Node = StubNode;

  const fire = (type) => {
    for (const handler of [...(windowListeners.get(type) || [])]) handler({ type });
  };
  const setHash = (value) => {
    window.location.hash = value;
    fire('hashchange');
  };
  const click = (node) => {
    if (!node || node.disabled || node.hidden) return false;
    return node.dispatchEvent({ type: 'click' });
  };
  const clickLink = (node) => {
    const proceeded = click(node);
    if (proceeded) {
      const href = node.getAttribute('href');
      if (href && href.startsWith('#')) setHash(href);
    }
    return proceeded;
  };
  const submit = (form) => form.dispatchEvent({ type: 'submit' });

  return { document, window, root, skip, app, polite, assertive, setHash, click, clickLink, submit, fire };
}
