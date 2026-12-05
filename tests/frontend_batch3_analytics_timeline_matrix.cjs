'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../static/app.js'), 'utf8');
const nodes = {sheetBody:{querySelector:()=>null}, sheetOverlay:{hidden:false}, sheetTitle:{textContent:'Usage'}};
const requests = [];
const models = Array.from({length:10}, (_, index)=>({model:`模型${index}`, engine:index%2?'pi':'agy', tokens:100-index, cost_usd:index}));
const daily = [{date:'12-01',tokens:100,input_tokens:80,cached_tokens:20,output_tokens:20,cost_usd:1,turns:2},
  {date:'12-02',tokens:50,input_tokens:30,cached_tokens:10,output_tokens:20,cost_usd:3,turns:1}];
const summary = days=>({analytics:{days, daily, totals:{total_tokens:days*10}, by_engine:['pi','agy'].map(engine=>({engine,turns:1,avg_ms:100,share_pct:50})), by_model:models}});
const ctx = {navigator:{},window:{},localStorage:{getItem:()=>null}, document:{getElementById:id=>nodes[id]},
  request:async url=>{requests.push(url);return summary(Number(url.split('=').pop()));}};
vm.runInNewContext(source.replace('  init();', `apiFetch=request; rememberModelChoice=syncControlsUI=closeSheet=showToast=()=>{};
  Object.assign(globalThis,{state,renderTrendSvg,trendDates,usageDelta,modelRanking,handleUsageChoice,changeUsageDays,handleTrendEvent,modelBill,buildTurnTimeline,renderTurnTimeline,renderCard,renderQuotaForecastCard,renderUsageSheetContent,renderProviderBudgetCard});`),ctx);
const {state} = ctx;
const click = dataset=>assert.equal(ctx.handleUsageChoice({closest:()=>({dataset})}),true);
function testTrendLock() {
  const badge={}, preview={}, today={}, metrics={};
  const nodes={'.trend-selected':badge,'.trend-preview':preview,'[data-usage-today]':today,'.trend-metrics':metrics};
  const points=daily.map((day,index)=>{
    const classes=new Set(['chart-pt']);
    return {dataset:{trendIndex:index}, contains:()=>false, setAttribute(name,value){this[name]=value;},
      classList:{toggle:(name,on)=>on?classes.add(name):classes.delete(name),contains:name=>classes.has(name)}};
  });
  const svg={contains:()=>false};
  const card={querySelector:selector=>selector==='#chartHoverLabel'?{querySelector:s=>nodes[s]}:null,querySelectorAll:()=>points};
  const target={closest:selector=>({'.usage-trend-card':card,'.usage-chart':svg,'.chart-pt':points[0]})[selector]};
  const event=(type,extra={})=>ctx.handleTrendEvent({type,target,preventDefault(){},...extra});
  event('mouseover');
  assert.equal(state.usageSelectedDate,'12-02');
  assert.equal(preview.textContent,'预览 12-01');
  assert.match(metrics.innerHTML,/\$1\.00/);
  event('click');
  assert.equal(state.usageSelectedDate,'12-01');
  assert.equal(badge.textContent,'已选 12-01');
  assert.equal(points[0]['aria-pressed'],'true');
  assert.equal(points[1]['aria-pressed'],'false');
  assert.equal(today.hidden,false);
  event('mouseout');
  assert.equal(preview.hidden,true);
  assert.ok(points[0].classList.contains('is-locked') && points[0].classList.contains('is-current'));
  state.usageSelectedDate='12-02';
  event('keydown',{key:' '});
  assert.equal(state.usageSelectedDate,'12-01');
  state.usageSelectedDate='';
}
function testTrendSvg() {
  const seven=Array.from({length:7},(_,i)=>({...daily[i%2],date:`12-0${i+1}`}));
  const svg=ctx.renderTrendSvg(seven);
  assert.equal((svg.match(/class="trend-grid"/g)||[]).length,3);
  assert.equal((svg.match(/class="trend-area layer-/g)||[]).length,3);
  assert.equal((svg.match(/class="trend-edge layer-/g)||[]).length,3);
  assert.doesNotMatch(svg,/usage-layer|trend-stack|trend-zero/);
  assert.equal((svg.match(/class="trend-x-label"/g)||[]).length,7);
  assert.match(svg,/class="trend-x-label">12-03/);
  assert.match(svg,/class="trend-line" d="M[^"]*C/);
  assert.match(svg,/等效费用/);
  assert.doesNotMatch(svg,/NaN|Infinity/);
  const zero=ctx.renderTrendSvg([{date:'12-03'},{date:'12-04'}]);
  for(const [,path] of zero.matchAll(/class="trend-edge layer-\d" d="([^"]+)"/g))
    assert.ok([...path.matchAll(/,([\d.]+)/g)].every(([,y])=>Number(y)===169));
  assert.doesNotMatch(zero,/NaN|Infinity/);
  const clamped=ctx.renderTrendSvg([{date:'12-04',tokens:4,input_tokens:4,cached_tokens:8,output_tokens:-1}]);
  assert.match(clamped,/class="trend-edge layer-0" d="M320,169"/);
  assert.match(clamped,/class="trend-edge layer-1" d="M320,48"/);
  assert.match(clamped,/class="trend-edge layer-2" d="M320,48"/);
  const thirty=Array.from({length:30},(_,i)=>({...daily[i%2],date:`11-${String(i+1).padStart(2,'0')}`}));
  state.usageSelectedDate='11-03';
  const long=ctx.renderTrendSvg(thirty);
  assert.equal((long.match(/class="trend-x-label"/g)||[]).length,6);
  for (const day of ['11-01','11-30']) assert.match(long,new RegExp(`class="trend-x-label">${day}`));
  assert.match(long,/class="chart-pt is-current is-locked" data-trend-index="2"/);
  assert.match(long,/class="trend-date-mark"><rect x="-29" y="-11" width="58" height="22" rx="11"\/><text>11-03/);
  for (let selected=0;selected<thirty.length;selected++) {
    const positions=Array.from(ctx.trendDates(thirty.length,selected)).sort(([a],[b])=>a-b);
    const days=positions.map(([i])=>i);
    assert.ok([0,6,12,17,23,29,selected].every(i=>days.includes(i)));
    assert.ok(positions.every(([,x],i)=>x>=29 && x<=611 && (i===0 || x-positions[i-1][1]>=64-1e-6)));
  }
  state.usageSelectedDate='';
}
async function analytics() {
  Object.assign(state,{usageTab:'analytics',usageCache:summary(7),usageMetric:'tokens'});
  testTrendSvg();
  for(const metric of ['cost','turns','tokens']) {
    click({usageMetric:metric});
    assert.equal(state.usageMetric,metric);
    assert.match(nodes.sheetBody.innerHTML,/aria-label="Tokens、费用与对话轮次趋势"/);
    assert.match(nodes.sheetBody.innerHTML,/已选 12-02/);
    assert.match(nodes.sheetBody.innerHTML,/class="chart-head-left"[^\n]+全引擎汇总[^\n]+较昨日 -50\.0%/);
    assert.doesNotMatch(nodes.sheetBody.innerHTML,/data-usage-metric=/);
  }
  testTrendLock();
  const stale={engine:'codex',model:'gpt-5.4',input_tokens:2e6,cached_tokens:1e6,output_tokens:1e6,cost_usd:27,cost_known:false,
    pricing:{pricing_known:true,in_per_1m:8,cache_per_1m:.8,out_per_1m:18}};
  assert.match(ctx.modelBill([stale]),/1,000,000 \/ 1,000,000 \/ 1,000,000<\/td><td>2\.5 \/ 0\.25 \/ 15<\/td><td>≈ \$17\.75/);
  assert.match(ctx.modelBill([{...stale,model:'unregistered-model'}]),/8 \/ 0.8 \/ 18<\/td>/);
  for(const [values,expected] of [[[2,3],'+50.0%'],[[4,1],'-75.0%'],[[2,2],'持平'],[[0,2],'昨日 0'],[[3],'暂无对比数据']])
    assert.ok(ctx.usageDelta(values.map(tokens=>({tokens})),'tokens').includes(expected));
  const ranks=rows=>Array.from(ctx.modelRanking(rows).matchAll(/<strong>\d+\. 模型(\d+)<\/strong>/g),match=>Number(match[1]));
  assert.deepEqual(ranks(models),[9,8,7,6,5,4,3,2]);
  assert.deepEqual(ranks(models.map(row=>({...row,cost_usd:0}))),[0,1,2,3,4,5,6,7]);
  for(const filter of ['pi','']) {
    click({usageEngineFilter:filter});
    assert.equal(state.usageEngineFilter,filter);
    const [rank,bill]=nodes.sheetBody.innerHTML.split('<h4>按具体模型计费排行</h4>');
    for(const html of [rank,bill]){assert.match(html,/模型9/);assert.equal(html.includes('模型8'),!filter);}
    assert.equal(rank.includes('清除筛选'),Boolean(filter));
  }
  state.usageSelectedDate='12-01';
  for(const days of [30,7]) {
    await ctx.changeUsageDays(days);
    assert.equal(state.usageSelectedDate,'12-01');
    assert.equal(requests.at(-1),`/api/usage/summary?days=${days}`);
    assert.match(nodes.sheetBody.innerHTML,new RegExp(`${days}日总 Tokens</div>\\s*<div[^>]*>${days*10}</div>`));
  }
}
function timeline() {
  const msg={id:'tmp1',role:'assistant',engine:'pi',status:'done',duration_ms:900,content:'正文'};
  const sm={first_body_ms:600,phases:{thinking:{duration_ms:200},tools:{steps:[{title:'tailai-subagent --harness codex',duration_ms:300}]},answer:{duration_ms:250}}};
  const rows=ctx.buildTurnTimeline(sm,msg);
  assert.deepEqual(Array.from(rows,row=>row.name),['连接','思考','工具执行','正文生成','完成']);
  assert.deepEqual(Array.from(rows,row=>row.ms),[100,200,300,250,50]);
  assert.match(rows[0].detail,/连接延迟 — · 首字 600 ms/);
  for(const [metrics,expected] of [[{ttft_ms:70},70],[{ttft_ms:0},0],[{first_body_ms:400},0],[{first_body_ms:null},0]])
    assert.equal(ctx.buildTurnTimeline({...sm,...metrics},msg)[0].ms,expected);
  assert.match(ctx.renderTurnTimeline(sm,msg),/<details class="timeline-subagent"><summary>子代理 · codex<\/summary>[^<]*300 ms<\/details>/);
  for(const [status,label] of [['streaming','进行中'],['failed','失败'],['interrupted','中断']]){
    const fallback=ctx.buildTurnTimeline({}, {status});
    assert.equal(fallback[0].status,label);assert.equal(fallback[4].status,label);
    assert.ok(fallback.every(row=>row.ms===0&&row.percent===0));
  }
  const empty={...msg,status:'streaming',content:'',duration_ms:0};
  assert.doesNotMatch(ctx.renderCard(empty,0,''),/is-exec-timeline/);
  assert.match(ctx.renderCard({...empty,duration_ms:1},0,''),/is-exec-timeline/);
  const done={...empty,status:'done',duration_ms:1};
  assert.doesNotMatch(ctx.renderCard(done,0,''),/is-exec-timeline/);
  state.traceOpenOverrides.set(`${state.activePcSessionId||state.activeThreadId}_${done.id}:report`,true);
  assert.match(ctx.renderCard(done,0,''),/turn-report[\s\S]*is-exec-timeline/);
}
function forecast() {
  state.usageTab='quotas';
  state.usageCache={
    quotas:[
      {engine:'agy',logged_in:true,windows:[{window:'5h',label:'Gemini Models 5h',used_pct:10},{window:'weekly',label:'Gemini Models weekly',used_pct:25}]},
    ],
    analytics:{days:7,by_engine:[{engine:'agy',today_tokens:50000000,today_cost_usd:20,tokens:125000000,cost_usd:50,turns:10}]}
  };
  const sheet=ctx.renderUsageSheetContent();
  assert.doesNotMatch(sheet,/多引擎状态矩阵|engine-matrix/);
  assert.match(sheet,/5h \/ 周 \/ 月限额容量预测/);
  assert.match(sheet,/500\.00M Tokens[\s\S]*\$200\.00/);
}
function budgetMeters() {
  const provider={id:'custom_openai_official',name:'OpenAI 官方 API'};
  const budget={daily_limit_usd:5,total_limit_usd:50,daily_remaining_usd:0,total_remaining_usd:45,
    daily_used_pct:99.9999999,total_used_pct:10,exhausted:true,reason:'daily'};
  const render=overrides=>ctx.renderProviderBudgetCard({...provider,budget:{...budget,...overrides}});
  const exhausted=render();
  assert.match(exhausted,/class="quota-bar-track is-exhausted"[^>]+aria-label="每日限额剩余比例"[^>]+aria-valuenow="0" aria-valuetext="已耗尽"/);
  assert.match(exhausted,/class="quota-bar-track"[^>]+aria-label="累计限额剩余比例"[^>]+aria-valuenow="90"/);
  assert.equal((render({daily_remaining_usd:0,total_remaining_usd:0,total_used_pct:100}).match(/quota-bar-track is-exhausted/g)||[]).length,2);
  const remaining=render({daily_remaining_usd:.002,daily_used_pct:99.96,exhausted:false,reason:''});
  assert.doesNotMatch(remaining,/is-exhausted|budget-stop/);
  assert.match(remaining,/&lt;0\.1%/);
  for(const field of ['daily_limit_usd','total_limit_usd'])
    assert.equal((remaining.match(new RegExp(`data-budget-field="${field}" data-budget-preset=`, 'g'))||[]).length,5);
}
(async()=>{await analytics();timeline();forecast();budgetMeters();console.log('用量分析、执行时间线、限额预测与预算卡专项回归通过');})().catch(error=>{console.error(error);process.exitCode=1;});
