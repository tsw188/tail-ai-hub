'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const app = fs.readFileSync(require.resolve('../static/app.js'), 'utf8');
const nodes = new Map(), storage = new Map();
function node(id) {
  if (!nodes.has(id)) nodes.set(id, {
    dataset: {}, style: { setProperty() {} }, innerHTML: '', listeners: new Map(),
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {}, getAttribute: () => null,
    querySelector: () => null, querySelectorAll: () => [],
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    },
  });
  return nodes.get(id);
}

const list = node('threadList');
node('modelPopover').hidden = true;
const document = Object.assign(node('document'), {
  getElementById: node, body: node('body'), documentElement: node('html'), visibilityState: 'visible',
});
let pendingSave;
const ctx = {
  MutationObserver: class { observe() {} },
  document, navigator: {}, innerHeight: 800, window: { innerWidth: 1280, addEventListener() {} },
  requestAnimationFrame: () => 1,
  localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
  CSS: { escape: String }, setInterval: () => 1, clearInterval() {},
  setTimeout(fn) { pendingSave = fn; return 1; }, clearTimeout() {},
  async request() { return {}; },
};
vm.runInNewContext(app.replace('  init();', `
  apiFetch = request;
  paintInbox = refreshInbox = refreshOverview = syncPcStatusUI = syncControlsUI = notifyInbox = renderStream = () => {};
  bindEvents();
  Object.assign(globalThis, {state, renderThreads});
`), ctx);
const { state } = ctx;

const KEY = '/work';
const titles = () => [...list.innerHTML.matchAll(/data-tid="([^"]+)"/g)].map(m => m[1]);
const moreRow = () => list.innerHTML.match(/data-expand-folder="([^"]+)"[^>]*>还有 (\d+) 条 · 展开</);

async function clickExpand(key) {
  const target = {
    dataset: { expandFolder: key },
    getAttribute: name => name === 'data-expand-folder' ? key : null,
    closest(selector) { return selector === '[data-expand-folder]' ? this : null; },
  };
  for (const listener of list.listeners.get('click')) await listener({ target, stopPropagation() {} });
}

async function main() {
  // 14 条普通会话：默认只渲染最近 10 条，剩下 4 条收进「展开」。
  state.threads = Array.from({ length: 14 }, (_, i) => ({
    id: 't' + (13 - i), title: '会话' + i, workspace_dir: KEY + '/', updated_at: 1000 - i,
  }));
  state.activeThreadId = null;
  ctx.renderThreads();
  assert.equal(titles().length, 10, '默认只渲染 10 条');
  assert.deepEqual(titles().slice(0, 2), ['t13', 't12'], '保留最近更新的两条');
  assert.ok(moreRow(), '超出部分应出现展开入口');
  assert.equal(moreRow()[2], '4', '提示隐藏条数');

  // 运行中、未读、置顶即使排在 10 条之后也必须可见（置顶会被排到最前，已在前 10 条内）。
  state.threads[13].running = true;   // t0，排在最后
  state.threads[12].unread_done = 1;  // t1，排在倒数第二
  state.threads[5].pinned = 1;        // 原本就在前 10 条内
  ctx.renderThreads();
  assert.ok(titles().includes('t0'), '运行中会话必须可见');
  assert.ok(titles().includes('t1'), '未读会话必须可见');
  assert.ok(titles().includes('t8'), '置顶会话必须可见');
  assert.equal(titles().length, 12, '10 条 + 运行中与未读两条必须保留项');
  assert.equal(moreRow()[2], '2', '必须保留项不再计入隐藏条数');

  // 点「展开」后全量渲染，且状态只写本地、不提交远端。
  await clickExpand(KEY);
  assert.equal(titles().length, 14, '展开后渲染全部会话');
  assert.equal(moreRow(), null, '展开后不再出现展开入口');
  assert.deepEqual(JSON.parse(storage.get('tailai_ui_prefs_v1')).sidebar_expanded_folders, [KEY]);

  // 再点一次收起，回到 10 条。
  await clickExpand(KEY);
  assert.equal(titles().length, 12, '再次点击收起');
  assert.deepEqual(JSON.parse(storage.get('tailai_ui_prefs_v1')).sidebar_expanded_folders, []);

  // 不超过 10 条时不截断、不出现展开入口。
  state.threads = state.threads.slice(0, 5).map(t => ({ ...t, running: false, unread_done: 0, pinned: 0 }));
  ctx.renderThreads();
  assert.equal(titles().length, 5);
  assert.equal(moreRow(), null);

  console.log('侧栏文件夹默认 10 条、必须保留项与展开收起回归通过');
}
main().catch(err => { console.error(err); process.exitCode = 1; });
