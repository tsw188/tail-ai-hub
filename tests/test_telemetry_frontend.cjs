'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../static/app.js'), 'utf8');
const context = {navigator:{}, window:{}, localStorage:{getItem:()=>null}};
vm.runInNewContext(source.replace('  init();', '  Object.assign(globalThis,{rowState,rowTime,rowSub,folderBadges,pricingFor,calcModelCostUsd,renderCard,ensureStageMetrics,groupEngineModels,state});'),context);
assert.match(context.rowState({running:true}), /spin-ring/);
assert.match(context.rowState({unread_done:1}), /is-done-unread/);
assert.match(context.rowState({unread_done:2}), /is-err-unread/);
assert.equal(context.rowState({unread_done:0}), '');
assert.match(context.folderBadges([{unread_done:2}]), /folder-unread-badge/);
assert.match(context.rowTime({updated_at:100}), /<time/);
assert.match(context.rowSub({updated_at:100,total_tokens:123,total_cost_usd:1}), /123/);
const rates = ({in_per_1m,cache_per_1m,out_per_1m}) => [in_per_1m,cache_per_1m,out_per_1m];
for (const [model,expected] of Object.entries({
  'gpt-5.4': [2.5,.25,15],
  'gpt-5.4-codex': [2.5,.25,15],
  'gpt-4.1-nano': [.1,.025,.4],
  'gemini-2.5-pro-high': [1.25,.31,10],
  'google/gemini-2.5-pro': [1.25,.31,10],
  'google/gemini-2.5-flash-xhigh': [.3,.075,2.5],
  'gemini-2.5-flash': [.3,.075,2.5],
  'claude-fable-5.2': [8,.2,40],
  'claude-fable-5-2': [8,.2,40],
  'claude-opus-4-1': [15,1.5,75],
  'opus': [5,.5,25],
  'claude-sonnet-5': [2,.1,10],
  'claude-haiku-5-5': [.1,.01,.5],
  'kimi-k3.1-pro': [2,.2,10],
  'glm-5.3': [1.4,.14,4.4],
  'muse-spark-1.2': [1.25,.15,4.25],
})) assert.deepEqual(rates(context.pricingFor(model)), expected, model);
const calc = (model,input,cache,output,stored=9) => {
  const {cost,known}=context.calcModelCostUsd(model,'codex',input,cache,output,stored);
  return [cost,known];
};
assert.deepEqual(calc('gpt-5.4',1000,200,100), [.00355,true]);
assert.deepEqual(calc('gpt-5.4',0,0,100), [.0015,true]);
assert.deepEqual(calc('gpt-5.4',0,0,0), [0,true]);
assert.deepEqual(calc('hy4flash-free',1000,200,100), [0,true]);
assert.deepEqual(calc('custom-gpt-5.4',1000,200,100), [9,true]);
assert.deepEqual(calc('custom-gpt-5.4',1000,200,100,0), [0,false]);
const message = {id:9,role:'assistant',status:'streaming',created_at:100,model:'gpt-5.4',content:'正文',input_tokens:1000,output_tokens:100};
assert.equal(context.ensureStageMetrics(message).cost_usd, .004);
assert.match(context.renderCard(message,1), /is-stages/);
const exactZero = context.ensureStageMetrics({...message,input_tokens:0,output_tokens:0,cost_usd:9,stage_metrics:{exact_usage:true}});
assert.equal(exactZero.total_tokens,0);
assert.equal(exactZero.cost_usd,0);
console.log('遥测徽标、参考费率与分阶段面板通过');
const legacy={...message,input_tokens:100,output_tokens:10,stage_metrics:{exact_usage:true,total_tokens:110,phases:{context_input:{tokens:50},tools:{tokens:1000,call_tokens:0,result_tokens:1000,feed_input_tokens:50}}}};
const sm=context.ensureStageMetrics(legacy);
assert.equal(Object.values(sm.phases).reduce((n,p)=>n+p.tokens,0),110);
assert.equal(sm.phases.tools.result_tokens,1000);
assert.match(context.renderCard(legacy,1),/110 tok · ≈ \$/);
assert.doesNotMatch(context.renderCard(legacy,1),/接口实报/);
const stageKey=context.renderCard(legacy,1).match(/data-trace-key="([^"]+:stages)"/)[1];
context.state.traceOpenOverrides.set(stageKey,true);
assert.match(context.renderCard(legacy,1),/100 in \/ 10 out · 接口实报 · 参考费率估算/);

const assertPhaseTotals = metrics => {
  const phases=Object.values(metrics.phases);
  assert.equal(phases.reduce((sum,p)=>sum+p.tokens,0),metrics.total_tokens);
  assert.ok(Math.abs(phases.reduce((sum,p)=>sum+p.cost_usd,0)-metrics.cost_usd)<1e-12);
};
const agyCounts={input_tokens:5000,cached_tokens:4600,output_tokens:1000,reasoning_tokens:500};
const apiSteps=[
  {exact_usage:true,input_tokens:1000,cached_tokens:700,output_tokens:100,reasoning_tokens:30},
  {exact_usage:true,input_tokens:1000,cached_tokens:300,output_tokens:120,reasoning_tokens:10},
];
const agyStage={...agyCounts,exact_usage:true,total_tokens:6000,cost_usd:9,api_steps:apiSteps,
  pricing:{pricing_known:true,matched_model:'gemini-2.5-pro-high',in_per_1m:2,cache_per_1m:.8,out_per_1m:4,multiplier:2},
  phases:{context_input:{tokens:4500,cached_tokens:4500,cost_usd:2},thinking:{tokens:500,cost_usd:2},
    tools:{call_tokens:100,feed_input_tokens:500,result_tokens:800,cost_usd:2,steps:[{arg_tokens:12,output_tokens:800,cost_usd:2}]},
    answer:{tokens:400,cost_usd:3}},
};
const agy={...message,...agyCounts,engine:'agy',model:'gemini-2.5-pro-high',cost_usd:9,stage_metrics:agyStage};
const agyMetrics=context.ensureStageMetrics(agy);
const tokenCounts = m => [m.input_tokens,m.cached_tokens,m.output_tokens,m.reasoning_tokens];
assert.deepEqual(tokenCounts(agyMetrics),[2000,1000,220,40]);
assert.equal(agyMetrics.total_tokens,2220);
assert.equal(agyMetrics.cost_usd,.00752);
assert.deepEqual(rates(agyMetrics.pricing),[2.5,.62,20]);
assert.equal(agyMetrics.pricing.multiplier,2);
assert.equal(agyMetrics.phases.tools.result_tokens,800);
assert.ok(agyMetrics.phases.tools.cost_usd > 0 && agyMetrics.phases.tools.cost_usd < agyMetrics.cost_usd);
assert.equal(agyMetrics.phases.tools.steps[0].cost_usd,agyMetrics.phases.tools.cost_usd);
assertPhaseTotals(agyMetrics);
assert.equal(agyStage.phases.tools.steps[0].cost_usd,2); // 不改写存量快照。
for(const [stagePatch,expected] of [
  [{api_steps:[apiSteps[0],{...apiSteps[1],exact_usage:false}]},[5000,4600,1000,500]],
  [{api_steps:[apiSteps[0],{...apiSteps[1],cached_tokens:'300'}]},[5000,4600,1000,500]],
  [{api_steps:[apiSteps[1]],ctx_stats:[0,2]},[5000,4600,1000,500]],
  [{input_tokens:2000,cached_tokens:1000},[2000,1000,1000,500]],
  [{output_tokens:220,reasoning_tokens:40},[5000,4600,220,40]],
  [{api_steps:[{exact_usage:true,input_tokens:2000,output_tokens:220}]},[2000,0,220,0]],
]) assert.deepEqual(tokenCounts(context.ensureStageMetrics({...agy,stage_metrics:{...agyStage,...stagePatch}})),expected);
assert.deepEqual(tokenCounts(context.ensureStageMetrics({...agy,engine:'codex'})),[5000,4600,1000,500]);

const mixedStage={pricing:{pricing_known:false,multiplier:1.5},cost_usd:9,model_breakdown:[
  {model:'claude-sonnet-5-5',input_tokens:1000,cached_tokens:500,output_tokens:100,cost_usd:4,pricing:{out_per_1m:999}},
  {model:'claude-opus-5-5',input_tokens:2000,cached_tokens:500,output_tokens:200,cost_usd:5,pricing:{out_per_1m:999}},
]};
const mixedMetrics=context.ensureStageMetrics({...message,engine:'claude',model:'claude-opus-5-5',input_tokens:3000,cached_tokens:1000,output_tokens:300,stage_metrics:mixedStage});
assert.equal(mixedMetrics.cost_known,true);
assert.equal(mixedMetrics.cost_usd,.018225);
assert.deepEqual([...mixedMetrics.model_breakdown].map(item=>item.cost_usd),[.003075,.01515]);
assert.deepEqual([...mixedMetrics.model_breakdown].map(item=>rates(item.pricing).map(rate=>Number(rate.toFixed(6)))),[[3,.15,15],[6,.3,30]]);
assertPhaseTotals(mixedMetrics);

const unknown={...message,model:'custom-gpt-5.4',cost_usd:5,stage_metrics:{pricing:{matched_model:'codex_default'},cost_usd:5}};
assert.equal(context.ensureStageMetrics(unknown).cost_known,false);
const savedPrice={pricing_known:true,matched_model:'private-model',in_per_1m:2,cache_per_1m:.2,out_per_1m:10};
const privateMetrics=context.ensureStageMetrics({...unknown,stage_metrics:{pricing:savedPrice,cost_usd:5}});
assert.equal(privateMetrics.pricing,savedPrice);
assert.equal(privateMetrics.cost_known,true);
assert.equal(privateMetrics.cost_usd,5);
assert.match(context.renderCard(unknown,1),/费用未知/);
assert.doesNotMatch(context.renderCard(unknown,1).match(/asst-telemetry mono">(.*?)<\/small>/)[1],/费用未知|≈/);
const measured={...message,tool_events:[{id:'1',title:'读取文件',status:'done'}],stage_metrics:{first_body_ms:1200,estimated_body_tps:32.5}};
assert.match(context.renderCard(measured,1),/首字 1.2 秒 · ≈32.5 tok\/s · 工具 1 次/);
const done={...measured,status:'done',duration_ms:18000};
const closed=context.renderCard(done,1);
assert.match(closed,/正文[\s\S]*首字 1.2 秒 · ≈32.5 tok\/s · 工具 1 次 · 总耗时 18.0 秒/);
assert.doesNotMatch(closed,/class="trace-block/);
context.state.traceOpenOverrides.set(closed.match(/data-trace-key="([^"]+:report)"/)[1],true);
assert.match(context.renderCard(done,1),/已调用 1 步工具/);
assert.doesNotMatch(context.renderCard({...done,stage_metrics:{}},1),/首字|tok\/s/);
const plainError = context.renderCard({...message,status:'error',error_text:'network error'},1);
assert.match(plainError,/network error/);
assert.match(plainError,/↻ 重试/);
assert.doesNotMatch(plainError,/查看技术详情/);
const quotaText = '进程退出码 3： Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 1h22m40s.\nAGY_ERROR: {"short_error":"RESOURCE_EXHAUSTED (code 429): Individual quota reached. Resets in 1h22m40s.","status":"RESOURCE_EXHAUSTED","error_code":429}';
const quotaError = context.renderCard({...message,status:'error',error_text:quotaText},1);
assert.match(quotaError,/额度已用完/);
assert.match(quotaError,/HTTP 429 · 约 1 小时 22 分后恢复/);
assert.match(quotaError,/data-open-usage="1"/);
assert.match(quotaError,/data-open-model="1"/);
assert.match(quotaError,/查看技术详情/);
assert.match(quotaError,/&quot;RESOURCE_EXHAUSTED/);
const html = fs.readFileSync(require.resolve('../static/index.html'), 'utf8');
assert.match(html, /id="composerMoreBtn"[^>]*aria-expanded="false"[^>]*aria-controls="composerMoreTools"/);
assert.match(html, /id="scopeCloudTab"[^>]*role="tab"[^>]*aria-selected="true"/);
assert.match(html, /id="scopePcTab"[^>]*role="tab"[^>]*aria-selected="false"/);
assert.match(source, /syncSidebarToggleAria/);
assert.match(source, /aria-current="true"/);
const thoughtDone = context.renderCard({...message, id:99, status:'done', thinking:'**重点分析**\n- 第一点', content:'最终答复'}, 1);
assert.match(thoughtDone, /已思考 · 14 字<\/summary><\/details><div class="md-prose"[^>]*><p>最终答复<\/p>/);
assert.doesNotMatch(thoughtDone,/重点分析/);
const slim={...message,id:100,status:'done',trace_deferred:true,thinking_chars:1400,tool_count:4,has_stage_detail:true};
assert.match(context.renderCard(slim,1),/已思考 · 1400 字/);
assert.match(context.renderCard(slim,1),/工具 4 次/);
context.state.traceOpenOverrides.set('null_100:think',true);
assert.match(context.renderCard(slim,1),/正在读取明细…/);
assert.doesNotMatch(thoughtDone, /data-trace-key="null_99:think"[^>]*open/);
const grouped = context.groupEngineModels('agy', [
  {id:'gemini-2.5-flash-high', label:'Gemini 2.5 Flash (High)'},
  {id:'gemini-2.5-flash-xhigh', label:'Gemini 2.5 Flash (XHigh)'},
  {id:'gemini-2.5-flash-medium', label:'Gemini 2.5 Flash (Medium)'},
  {id:'gemini-2.5-flash-low', label:'Gemini 2.5 Flash (Low)'},
  {id:'gemini-pro-orchestrator-neon', label:'Orchestrator (Neon)'}
]);
assert.equal(grouped.length, 2);
assert.equal(grouped[0].label, 'Gemini 2.5 Flash');
assert.deepEqual([...grouped[0].options.map(o => o.level)], ['low', 'medium', 'high', 'xhigh']);
assert.equal(grouped[1].grouped, false);
const css = fs.readFileSync(require.resolve('../static/app.css'), 'utf8');
assert.match(css, /\.composer-textarea:focus-visible\s*\{\s*outline:\s*none/);
