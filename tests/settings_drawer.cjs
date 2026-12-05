'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../static/app.js'), 'utf8');
const element = () => ({hidden:true,style:{},offsetWidth:320,classList:{toggle(){},remove(){}},setAttribute(){},querySelector(){return null;},getBoundingClientRect(){return {left:90,bottom:614};}});
const nodes = Object.fromEntries(['sheetOverlay','sheetPanel','sheetBody','sheetTitle','modelPopover','modelChipBtn'].map(key=>[key,element()]));
let anchorTop=580;
const ctx={navigator:{},window:{},innerWidth:920,innerHeight:720,localStorage:{_m:{},getItem(k){return Object.hasOwn(this._m,k)?this._m[k]:null;},setItem(k,v){this._m[k]=String(v);}},requestAnimationFrame(){},document:{documentElement:{dataset:{theme:'light',chatWidth:'full'},setAttribute(k,v){if(k==='data-chat-width')this.dataset.chatWidth=v;else if(k==='data-theme')this.dataset.theme=v;}},getElementById:key=>nodes[key],querySelector:selector=>({getBoundingClientRect:()=>selector==='.floating-header'?{bottom:50}:{top:anchorTop}})}};
const pending=[];ctx.request=url=>new Promise(resolve=>pending.push({url,resolve}));
vm.runInNewContext(source.replace('  init();','  apiFetch=request; Object.assign(globalThis,{state,changeUsageDays,openSettingsSheet,openModelSheet,groupEngineModels,overviewQuotaRows,overviewProgress,applyChatWidth});'),ctx);
const droid={id:'droid',name:'Factory Droid',logged_in:true,preset_models:[{id:'claude-fable-5',label:'Fable'},{id:'claude-sonnet-5',label:'Sonnet'}]};
ctx.state.engines=[droid,{id:'claude',name:'Claude',logged_in:false}];
ctx.state.selectedEngine='droid';ctx.state.uiPrefs.recent_models=[{engine:'droid',model:'claude-sonnet-5',effort:'high'},{engine:'claude',model:'未登录的最近模型'}];
assert.deepEqual(Array.from(ctx.groupEngineModels('droid',droid.preset_models),group=>group.rate),['4×','0.8×']);
function menu(engine){ctx.openModelSheet(engine);return nodes.modelPopover.innerHTML;}
const html=menu('droid');assert.match(html,/model-rate-badge mono">4×/);assert.match(html,/model-rate-badge mono">0\.8×/);assert.match(html,/最近常用/);assert.doesNotMatch(html,/未登录的最近模型|data-model-tab="claude"/);assert.match(html,/已隐藏 1 个未登录项/);assert.equal((html.match(/<footer\b/g)||[]).length,1);
assert.equal(nodes.modelPopover.style.top,'auto');assert.equal(nodes.modelPopover.style.maxHeight,'514px');
anchorTop=175;nodes.modelChipBtn.getBoundingClientRect=()=>({left:80,bottom:240});
assert.match(menu('droid'),/model-rate-badge mono">4×/);assert.equal(nodes.modelPopover.style.top,'248px');
assert.match(menu('claude'),/data-model-tab="claude"/);ctx.state.uiPrefs.show_unauth_engines=true;assert.match(menu('droid'),/data-model-tab="claude"/);
const stale=/外观与阅读|铺满主区|推理折叠块|出正文|防裸连|实时验真|中转站|甲骨文/;
function pane(tab){
  ctx.openSettingsSheet(tab);
  const content=nodes.sheetBody.innerHTML, [nav,body]=content.split('</nav>');
  assert.equal((nav.match(/data-settings-tab=/g)||[]).length,5);
  assert.match(nav,/class="settings-nav-foot"[\s\S]*data-open-pty="1"/);
  assert.doesNotMatch(nav,/↗|settings-ext|data-open-usage|data-settings-tab="custom"/);
  if(['auth','custom'].includes(tab))assert.match(body,/模型与账号[\s\S]*官方账号登录、API Key 接入与本机网关[\s\S]*API Key 凭据池与本机网关/);
  assert.doesNotMatch(content,stale);assert.doesNotMatch(content,/<select\b/i);
  assert.equal(body.includes('data-setting="show_unauth_engines"'),['auth','custom'].includes(tab));
  return body;
}
ctx.state.usageCache={analytics:{days:ctx.state.usageDays}};
for(const [tab,marker] of Object.entries({general:'通用与外观',auth:'刷新状态',custom:'新增兼容 API 渠道',network:'检测连通性',system:'访问口令',usage:'data-usage-tab="analytics"'})){
  const body=pane(tab);assert.ok(body.includes(marker));
  if(tab==='system')assert.match(body,/data-open-pty="1"/);
  if(tab==='general'){
    assert.match(body,/class="setting-seg"/);assert.match(body,/>铺满<[^]*>宽屏<[^]*>适中</);
    assert.deepEqual(Array.from(body.matchAll(/class="setting-switch" role="switch"[^>]*data-setting="([^"]+)"/g),m=>m[1]),['task_popup_notify','browser_notify','enter']);
  }
}
for(const [online,mode,marker] of [[false,'A','电脑离线'],[true,'A','pcUnlockBForm'],[true,'B','pcSheetLockABtn']]){
  ctx.state.pcHosts=[{online,ws_connected:online,mode,host_label:'测试电脑'}];assert.ok(pane('network').includes(marker));
}
ctx.applyChatWidth('wide');assert.equal(ctx.document.documentElement.dataset.chatWidth,'wide');assert.equal(ctx.localStorage.getItem('tailai_chat_width'),'wide');
ctx.applyChatWidth('invalid');assert.equal(ctx.document.documentElement.dataset.chatWidth,'full');
const rows=ctx.overviewQuotaRows({quotas:[{engine:'private',logged_in:false,windows:[{label:'私有额度',used_pct:10}]},{engine:'agy',logged_in:true,windows:[{label:'Gemini 5h',used_pct:4},{label:'Claude/GPT 周',used_pct:85}]}]});
assert.equal(rows.length,2);assert.match(rows[0],/Gemini[\s\S]*96%/);assert.match(rows[1],/Claude\/GPT[\s\S]*hot[\s\S]*15%/);assert.doesNotMatch(rows.join(''),/私有额度/);
const progress=ctx.overviewProgress({duration_ms:65000,tool_events:[{name:'TodoWrite',detail:{todos:[{content:'检查',status:'completed'},{content:'测试',status:'in_progress'}]}}]});
assert.match(progress,/任务进度 1\/2/);assert.match(progress,/50%/);assert.match(progress,/✓ 检查/);assert.match(progress,/工具调用 1 ›[\s\S]*01:05/);assert.match(ctx.overviewProgress(),/上下文/);
async function embeddedUsage(){
  const body={innerHTML:''};
  nodes.settingsPane={dataset:{tab:'usage'},querySelector:sel=>sel==='.settings-pane-body'?body:null};
  ctx.state.usageCache=null;
  ctx.openSettingsSheet('usage');
  const layout=nodes.sheetBody.innerHTML;
  const request=pending.find(r=>r.url.startsWith('/api/usage/summary?days=7'));
  assert.ok(request);
  request.resolve({analytics:{days:7}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(body.innerHTML,/data-usage-tab="quotas"/);
  assert.equal(nodes.sheetBody.innerHTML,layout);
  body.innerHTML='';
  const change=ctx.changeUsageDays(30);
  pending.at(-1).resolve({analytics:{days:30}});
  await change;
  assert.equal(ctx.state.usageCache.analytics.days,30);
  assert.match(body.innerHTML,/data-usage-tab="quotas"/);
  assert.equal(nodes.sheetBody.innerHTML,layout);
}
embeddedUsage().then(()=>console.log('设置导航、内嵌用量刷新与选模测试通过')).catch(err=>{console.error(err);process.exitCode=1;});
