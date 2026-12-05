'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const app = fs.readFileSync(require.resolve('../static/app.js'), 'utf8');
const nodes = {
  sheetBody: { innerHTML: '', querySelector: () => null },
  sheetOverlay: { hidden: false },
  sheetTitle: { textContent: '用量与配额 (Usage)' },
};
const ctx = {
  navigator: {},
  window: {},
  localStorage: { getItem: () => null, setItem: () => {} },
  document: {
    documentElement: { dataset: { theme: 'light' } },
    getElementById: id => nodes[id] || null,
    querySelector: () => null,
  },
};
vm.runInNewContext(app.replace('  init();', `
  Object.assign(globalThis, { state, renderUsageSheetContent, renderQuotaForecastCard, renderQuotaCard, pricingFor });
`), ctx);

// 1. 新后端返回精确 forecasts（含增量校准与周期推算）
ctx.state.usageTab = 'quotas';
ctx.state.usageCache = {
  quotas: [
    {
      engine: 'agy',
      name: 'AGY (Gemini)',
      logged_in: true,
      windows: [
        { label: 'Gemini Models 5h', window: '5h', used_pct: 12.6, reset_at_iso: '2026-12-02T18:12:47Z' },
        { label: 'Gemini Models weekly', window: 'weekly', used_pct: 17.8, reset_at_iso: '2026-12-08T06:58:23Z' },
      ],
      forecasts: [
        {
          engine: 'agy',
          account: '20X',
          window: '5h',
          group: 'Gemini Models',
          used_pct: 12.6,
          remaining_pct: 87.4,
          window_tokens: 244624914,
          window_cost_usd: 101.9878,
          sample_tokens: 60000000,
          sample_cost_usd: 30,
          sample_pct: 5,
          cost_known: true,
          est_limit_tokens: 1200000000,
          est_remaining_tokens: 1048800000,
          est_limit_cost_usd: 600,
          est_remaining_cost_usd: 524.4,
          method: 'delta',
          note: '增量校准：本周期内额度 +5% 对应本机 12 轮消耗',
        },
        {
          engine: 'agy',
          account: '20X',
          window: 'weekly',
          group: 'Gemini Models',
          used_pct: 17.8,
          remaining_pct: 82.2,
          window_tokens: 284474507,
          window_cost_usd: 119.9091,
          sample_tokens: 284474507,
          sample_cost_usd: 119.9091,
          sample_pct: 17.8,
          cost_known: true,
          est_limit_tokens: 1598171388,
          est_remaining_tokens: 1313696881,
          est_limit_cost_usd: 673.65,
          est_remaining_cost_usd: 553.74,
          method: 'window',
          note: '按当前对齐窗口本机 151 轮累计消耗推算',
        },
      ],
    },
  ],
  quota_forecasts: [],
  analytics: { days: 7, by_engine: [], all_time_by_engine: {} },
};

const html = ctx.renderUsageSheetContent();
assert.match(html, /class="forecast-brand"><span class="provider-dot">/);
const empty = {...ctx.state.usageCache.quotas[0].forecasts[0], used_pct:0, window_tokens:0, est_limit_tokens:null, note:'尚未产生窗口消耗'};
const emptyHtml = ctx.renderQuotaForecastCard({quotas:[{engine:'agy', logged_in:true, forecasts:[empty]}]});
assert.equal(emptyHtml.split(empty.note).length - 1, 1);
assert.doesNotMatch(html, /多引擎状态矩阵|engine-matrix/, '官方账号配额页不应再展示多引擎状态矩阵');
assert.match(html, /5h \/ 周 \/ 月限额容量预测/);
// AGY 官方只返回 5h 与周窗口，没有月限额就不应渲染空的月槽
assert.doesNotMatch(html, /预计月总限额/, '无月限额的引擎不应出现月限额槽位');
assert.match(html, /增量校准/);
assert.match(html, /1\.20B Tokens[\s\S]*\$600\.00/);
assert.match(html, /1\.60B Tokens[\s\S]*\$673\.65/);
assert.match(html, /已用 <strong>244\.62M<\/strong> Tokens \(\$101\.99\) · 消耗 <strong>12\.6%<\/strong>/);
assert.match(html, /class="quota-forecast-inline mono"/, '引擎配额卡内部应附带紧凑预测条');

// 2. 旧后端无 quota_forecasts / forecasts 字段时，前端自动降级估算
const legacyData = {
  quotas: [
    {
      engine: 'codex',
      name: 'Codex',
      logged_in: true,
      windows: [
        { label: '5 小时窗口', used_pct: 20 },
        { label: '7 天周限额', used_pct: 40 },
      ],
    },
  ],
  analytics: {
    days: 7,
    by_engine: [{ engine: 'codex', today_tokens: 20000000, today_cost_usd: 10, tokens: 80000000, cost_usd: 40, turns: 8 }],
  },
};
const fallbackHtml = ctx.renderQuotaForecastCard(legacyData);
assert.match(fallbackHtml, /近似估算/);
assert.match(fallbackHtml, /100\.00M Tokens[\s\S]*\$50\.00/);
assert.match(fallbackHtml, /200\.00M Tokens[\s\S]*\$100\.00/);

// 3. 验证前端模型价格与后端一致，且多模型降级估算分别按各自单价算费与拆分展示
const proRate = ctx.pricingFor('gemini-2.5-pro-high', 'agy');
assert.equal(proRate.in_per_1m, 1.25);
assert.equal(proRate.cache_per_1m, 0.31);
assert.equal(proRate.out_per_1m, 10);
const multiModelData = {
  quotas: [
    {
      engine: 'agy',
      name: 'AGY (Gemini)',
      logged_in: true,
      windows: [{ label: 'Gemini Models weekly', window: 'weekly', used_pct: 10 }],
    },
  ],
  analytics: {
    days: 7,
    by_engine: [{ engine: 'agy', today_tokens: 2000000, tokens: 2000000, cost_usd: 0, turns: 2 }],
    by_model: [
      { engine: 'agy', model: 'gemini-2.5-flash-xhigh', input_tokens: 1000000, cached_tokens: 0, output_tokens: 0, tokens: 1000000, cost_usd: 0, turns: 1 },
      { engine: 'agy', model: 'gemini-2.5-pro-high', input_tokens: 1000000, cached_tokens: 0, output_tokens: 0, tokens: 1000000, cost_usd: 0, turns: 1 },
    ],
  },
};
const multiHtml = ctx.renderQuotaForecastCard(multiModelData);
// Flash $0.30 和 Pro $1.25 合计 $1.55，按 10% 推算 $15.50
assert.match(multiHtml, /\$15\.50/);
assert.match(multiHtml, /gemini-2.5-flash-xhigh[\s\S]*\$0\.3\/\$0\.075\/\$2\.5[\s\S]*单模上限(?:<\/span>)? ≈ 51\.67M/);
assert.match(multiHtml, /gemini-2.5-pro-high[\s\S]*\$1\.25\/\$0\.31\/\$10[\s\S]*单模上限(?:<\/span>)? ≈ 12\.40M/);

// 4. Droid 月度限额：官方月度窗口参与预测并独立成格
const monthlyData = {
  quotas: [
    {
      engine: 'droid',
      name: 'Factory Droid',
      logged_in: true,
      windows: [
        { label: 'Standard · 5 小时窗口', used_pct: 5 },
        { label: 'Standard · 7 天周限额', used_pct: 1 },
        { label: 'Standard · 月度限额', used_pct: 10 },
      ],
    },
  ],
  analytics: {
    days: 7,
    by_engine: [{ engine: 'droid', today_tokens: 10000000, today_cost_usd: 5, tokens: 50000000, cost_usd: 25, turns: 5 }],
  },
};
const monthlyHtml = ctx.renderQuotaForecastCard(monthlyData);
assert.match(monthlyHtml, /预计月总限额/);
assert.match(monthlyHtml, /plan-pill mono">Standard</);
// 月窗口按 50M / 10% = 500M 推算
assert.match(monthlyHtml, /500\.00M Tokens/);

console.log('5h/周/月限额预测前端契约、分模型定价与无矩阵回归通过');
