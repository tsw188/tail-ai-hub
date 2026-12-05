'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = name => fs.readFileSync(require.resolve('../static/' + name), 'utf8');
const app = read('app.js'), index = read('index.html'), css = read('app.css');
new vm.Script(app);
const ids = Array.from(index.matchAll(/\sid\s*=\s*["']([^"']+)["']/gi), m => m[1]);
assert.equal(new Set(ids).size, ids.length);
assert.equal(css.split('{').length, css.split('}').length);
assert.doesNotMatch(app, /<select\b/i);
for (const file of ['css', 'js']) assert.match(index, new RegExp('/static/app\\.' + file + '\\?[^"]*&amp;gw=1(?:&amp;|")'));

const ctx = {navigator: {}, window: {}, document: {getElementById() { return null; }}, localStorage: {getItem() { return null; }}};
const calls = [], notices = [];
const p = {id: 'custom_gw', name: '测试<&>', models: ['m1'], default_model: 'm1', source: 'local-gateway', has_key: true};
const ordinary = {id: 'custom_other', name: '普通渠道', models: [], has_key: true};
const bindings = {pi: {acc: {provider_id: p.id, provider_name: p.name, name: '独立账号'}}};
const group = {active: 'acc', items: [{id: 'default', name: '默认账号'}, {id: 'acc', name: '独立账号'}]};
const gateways = [
  {id: 'ollama', name: 'Ollama', base_url: 'http://127.0.0.1:11434/v1', protocol: 'openai', available: true, models: ['m1']},
  {id: 'anthropic', name: 'Anthropic 网关', base_url: 'http://127.0.0.1:9000', protocol: 'anthropic', available: false, models: [], error: '需要网关 API Key'}
];
ctx.mockApi = async (path, opts) => {
  calls.push({path, method: opts.method, body: opts.body && JSON.parse(opts.body)});
  if (path.startsWith('/api/gateways/discover')) return {gateways, gateway_bindings: bindings};
  return {gateway_bindings: bindings, engine_accounts: {pi: group}, custom_providers: [p, ordinary], engines: []};
};
ctx.notice = s => notices.push(s);
vm.runInNewContext(app.replace('  init();', [
  'apiFetch = mockApi; showToast = notice; syncControlsUI = () => {}; replaceEngines = rows => state.engines = rows;',
  'openSheet = (title,html) => globalThis.sheet = html;',
  'Object.assign(globalThis,{state,loadGatewayDiscover,gatewayAction,submitGatewayForm,updateGatewayDraft,renderCustomProvidersPane,renderAccountRows,renderUsageSheetContent,loadCustomDraftFromId});'
].join('\n')), ctx);

const input = value => ({value});
const button = (gwAction, extra = {}) => ({dataset: {gwAction, ...extra}});
const form = (kind, elements) => ({dataset: {gwForm: kind}, elements});
async function run() {
  ctx.state.customProviders = [p, ordinary];
  await Promise.all([ctx.loadGatewayDiscover(), ctx.loadGatewayDiscover()]);
  await ctx.loadGatewayDiscover();
  assert.equal(calls.length, 1);
  await ctx.gatewayAction(button('discover'));
  assert.equal(calls.at(-1).path, '/api/gateways/discover?force=true');
  let html = ctx.renderCustomProvidersPane();
  for (const label of ['本机网关发现', '导入网关', 'Ollama', 'Anthropic 网关', '127.0.0.1:11434/v1',
    '在线', '1 个模型', '↻ 同步', '解绑']) assert.ok(html.includes(label), label);
  assert.match(html, /name="protocol" value="openai" checked/);
  assert.equal((html.match(/>挂给 CLI</g) || []).length, 2);
  assert.doesNotMatch(html, /测试<&>|<select\b/i);

  const fields = {gateway_id: input('anthropic'), protocol: input('anthropic'), api_key: input('仅供模拟')};
  const local = form('local', fields);
  ctx.updateGatewayDraft({form: local, name: 'gateway_id'});
  html = ctx.renderCustomProvidersPane();
  assert.match(html, /name="protocol" value="anthropic" checked/);
  assert.match(html, /需要网关 API Key/);
  await ctx.submitGatewayForm(local);
  assert.deepEqual(calls.at(-1), {path: '/api/gateways/import', method: 'POST', body: {
    gateway_id: 'anthropic', protocol: 'anthropic', api_key: '仅供模拟'
  }});
  assert.doesNotMatch(JSON.stringify(ctx.state), /仅供模拟/);
  await ctx.gatewayAction(button('sync', {provider: p.id}));
  assert.equal(calls.at(-1).path, '/api/gateways/sync/' + p.id);
  await ctx.gatewayAction(button('bind', {provider: p.id}));
  html = ctx.renderCustomProvidersPane();
  for (const label of ['挂载目标', 'Codex', 'Factory Droid', 'Pi', '挂载后立即切换到此账号', '确认挂载']) assert.ok(html.includes(label), label);
  await ctx.submitGatewayForm(form('bind', {engine: input('pi'), model: input('m1'), namedItem: () => input('独立账号'), activate: {checked: true}}));
  assert.deepEqual(calls.at(-1).body, {provider_id: p.id, engine: 'pi', model: 'm1', name: '独立账号', activate: true});
  assert.ok(ctx.state.engineAccounts.pi && !ctx.state.gatewayBindModal);
  ctx.sheet=ctx.renderAccountRows('pi',group,'official');
  assert.match(ctx.sheet, /网关 · 测试&lt;&amp;&gt;/);
  assert.equal((ctx.sheet.match(/网关 · /g) || []).length, 1);
  await ctx.gatewayAction(button('unbind', {engine: 'pi', account: 'acc'}));
  assert.equal(calls.at(-1).path, '/api/gateways/bind-cli/pi/acc');
  assert.equal(calls.at(-1).method, 'DELETE');

  const official = {id: 'custom_openai_official', name: 'OpenAI 官方 API', has_key: true, models: ['gpt'], default_exit: 'direct'};
  ctx.state.customProviders.push(official);
  ctx.loadCustomDraftFromId(official.id);
  html = ctx.renderCustomProvidersPane();
  assert.doesNotMatch(html, /id="officialKeyForm"/);
  assert.match(html, /data-gw-action="bind" data-provider="custom_openai_official">挂给 CLI/);
  assert.match(html, /data-del-custom="custom_openai_official">移除官方 Key/);
  assert.doesNotMatch(html, /data-use-custom|选模使用|data-draft-proto="codex"/);
  assert.match(html, /id="customProviderForm"[^>]*data-official="true"[\s\S]*OpenAI 官方接口[\s\S]*已配置 · 本机直连 · 1 个模型[\s\S]*value="https:\/\/api\.openai\.com\/v1" readonly/);
  assert.match(html, /name="bind_engine" value="codex" checked/);
  ctx.state.usageTab = 'quotas';
  ctx.state.usageCache = {};
  assert.doesNotMatch(ctx.renderUsageSheetContent(), /导入网关 \/ 挂载 CLI/);
  ctx.state.usageCache.gateways = gateways;
  html = ctx.renderUsageSheetContent();
  for (const label of ['本机网关', 'Ollama', '在线', '127.0.0.1:9000', '需要网关 API Key',
    '不可用', '导入网关 / 挂载 CLI']) assert.ok(html.includes(label), label);
  assert.doesNotMatch(html, /NaN|undefined/);
  ctx.state.usageCache.quotas = [{engine: 'codex', logged_in: true}, {engine: 'claude', logged_in: false}];
  html = ctx.renderUsageSheetContent();
  assert.match(html, /已就绪与近期活跃服务/);
  assert.match(html, /未登录项详情/);
  ctx.state.usageTab = 'analytics';
  assert.match(ctx.renderUsageSheetContent(), /模型服务消耗分布/);
  console.log('网关发现与刷新、导入与凭据边界、同步及 CLI 挂载解绑、账号徽标、网关可用状态及静态结构通过');
}
run().catch(err => { console.error(err); process.exitCode = 1; });
