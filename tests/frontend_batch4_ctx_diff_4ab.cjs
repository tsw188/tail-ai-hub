'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const read=name=>fs.readFileSync(require.resolve('../static/'+name),'utf8');
const nodes=new Map(),calls=[],toasts=[];let response={},compressed=0;
function node(id){
  if(!nodes.has(id)){
    const classes=new Set();nodes.set(id,{classes,hidden:true,events:{},style:{},dataset:{},
      classList:{toggle:(name,on)=>on?classes.add(name):classes.delete(name)},setAttribute(name,value){this[name]=value;},
      addEventListener(type,fn){this.events[type]=fn;},focus(){},getBoundingClientRect:()=>({left:80,top:420})});
  }
  return nodes.get(id);
}
const env={document:Object.assign(node('document'),{getElementById:node}),window:node('window'),navigator:{},localStorage:{getItem:()=>null},
  innerWidth:900,innerHeight:700,requestAnimationFrame(){},request:async(url,opts)=>{calls.push([url,opts]);return response;},toast:text=>toasts.push(text),compact:()=>compressed++};
vm.runInNewContext(read('app.js').replace('  init();',`apiFetch=request;showToast=toast;compactFromComposer=compact;
  openSheet=renderStream=scrollBottom=connectThreadWs=()=>{};
  waitingPair=text=>[{role:'user',content:text},{role:'assistant'}];
  Object.assign(globalThis,{state,contextCard,renderContextChip,bindMeters,parseDiffSections,renderDiffView,openDiffSheet,
    renderQuotaCard,fmtResetTime,restoreOption,replay,
    setStats:ctx=>computeActiveContextStats=()=>ctx});`),env);
const {state}=env;
function context(){
  Object.assign(state,{activeThreadId:'saved',slashCaps:{compact:true},messages:[]});env.bindMeters();
  for(const [pct,level] of [[null,''],[69.9,''],[70,'warn'],[84.9,'warn'],[85,'danger'],[94.9,'danger'],[95,'critical'],[110,'critical']]){
    const ctx={activeUsed:pct||0,ctxLimit:pct==null?0:100,pct,win:{label:'窗口'}};env.setStats(ctx);env.renderContextChip(ctx);
    const html=env.contextCard([]);assert.equal(node('contextChipText').classes.has('is-ctx-critical'),level==='critical');
    assert.equal(node('contextChipBtn').classes.has('is-ctx-warn'),level==='warn');assert.equal(node('contextChipBtn').classes.has('is-ctx-danger'),pct>=85);
    if(level)assert.match(html,new RegExp(`ctx-alert ${level}`));else assert.doesNotMatch(html,/ctx-alert/);
  }
  const pop=node('contextPopover'),open=()=>node('contextChipBtn').events.click(),click=()=>pop.events.click({target:{closest:key=>key==='[data-ctx-compact]'}});
  open();assert.doesNotMatch(pop.innerHTML,/data-ctx-compact disabled/);click();assert.ok(pop.hidden);assert.equal(compressed,1);
  for(const [changes,reason] of [[{activePcSessionId:'local'},'需已保存云端会话'],[{activeThread:{running:true}},'当前回复完成后可用'],[{slashCaps:{}},'后端未加载压缩接口']]){
    Object.assign(state,{activePcSessionId:null,activeThread:null,slashCaps:{compact:true}},changes);open();assert.match(pop.innerHTML,/data-ctx-compact disabled/);assert.ok(pop.innerHTML.includes(reason));click();assert.equal(compressed,1);open();
  }
}
async function diff(){
  const paths=['root','src/a','src/lib/b','docs/c'],patch=(path,count)=>`diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1 +1,${count} @@\n--- old\n+++ new\n`+'+x\n'.repeat(count-1);
  response={branch:'dev',repo_root:'/repo',is_git:true,files:paths.map(path=>({path,status:' M'})),diff:paths.map((path,index)=>patch(path,index===1?82:1)).join('')};
  await env.openDiffSheet();const pane=node('diffPane'),html=pane.innerHTML;
  for(const text of ['dev','/repo','修改 4 个文件 · +85 / -4','根目录','<summary>lib</summary>','data-diff-filter','新建 Worktree'])assert.ok(html.includes(text),text);
  assert.match(html,/data-diff-file="root" open/);assert.doesNotMatch(html,/data-diff-file="(?:src\/a|docs\/c)" open/);
  const rows=paths.map(review=>({dataset:{review}})),cards=paths.map(diffFile=>({dataset:{diffFile}})),dirs=rows.map(row=>({querySelector:()=>!row.hidden}));
  pane.querySelectorAll=selector=>selector==='[data-diff-dir]'?dirs:selector==='[data-diff-file]'?cards:[...rows,...cards];
  pane.oninput({target:{matches:()=>true,value:'LIB'}});for(const list of [rows,cards,dirs])assert.deepEqual(list.map(row=>row.hidden),[true,true,false,true]);
  for(const value of ['1','0']){pane.onclick({target:{closest:()=>({hasAttribute:key=>key==='data-diff-open',dataset:{diffOpen:value}})}});assert.ok(cards.every(card=>card.open===(value==='1')));}
  const plain='--- /dev/null\n+++ b/new\n@@ -0,0 +1 @@\n+text\n';
  assert.equal(env.parseDiffSections(plain)[0].path,'new');assert.equal(env.parseDiffSections(plain)[0].add,1);
  const binary=env.parseDiffSections('diff --git a/icon b/icon\nBinary files differ\n'+plain);
  assert.equal(binary.length,2);assert.equal(binary[0].add,0);assert.equal(binary[1].add,1);
  assert.equal(env.parseDiffSections(response.diff+plain).length,5);assert.equal(env.parseDiffSections('@@ -1 +1 @@\n-old\n+new',[],'selected')[0].del,1);
  assert.match(env.renderDiffView({...response,truncated:true,summary:{changed:9,insertions:165,deletions:10}},{targetFile:'src/a'}),/修改 9 个文件 · \+165 \/ -10/);
  assert.match(env.renderDiffView(response,{targetFile:'src/a'}),/data-diff-file="src\/a" open/);
}
function quota(){
  const windows=[{window:'5h',used_pct:10,reset_at:1900000000},{window:'weekly',used_pct:20,reset_text:'周日重置'}];
  const html=env.renderQuotaCard({engine:'agy',logged_in:true,windows});
  for(const win of windows)assert.ok(html.includes(env.fmtResetTime(win)));
  assert.match(html,/data-pty-usage="agy"/);
}
async function edit(){
  for(const [available,hint] of [[true,'发送前'],[false,'无可用快照'],[undefined,'需后端支持']]){
    const html=env.restoreOption(available);assert.ok(html.includes(hint));assert.doesNotMatch(html,/checked/);assert.equal(html.includes('disabled'),available===false);
  }
  for(const [requested,result,feedback] of [[false,{},null],[true,{workspace_restored:true,restored_files:['a.js','b.css'],restore_note:'完成'},'已还原 2 个工作区文件（a.js、b.css）；完成'],[true,{workspace_restored:false,restore_note:'无快照'},'无快照'],[true,{},'暂未加载'],[null,{},null]]){
    const editing=requested!==null;state.messages=[{role:'user',id:'u',content:'前'},{role:'assistant',id:'a'}];state.activeThreadId='tid';response={thread:{},...result};toasts.length=0;
    if(editing)await env.replay(0,'后',requested?{restoreWorkspace:true}:undefined);else await env.replay(1);
    const [url,opts]=calls.at(-1);assert.equal(url,'/api/threads/tid/messages/'+(editing?'u/edit':'a/regenerate'));const body=JSON.parse(opts.body);
    if(editing)assert.equal(body.restore_workspace,requested);else assert.ok(!Object.hasOwn(body,'restore_workspace'));
    if(feedback)assert.ok(toasts.at(-1)?.includes(feedback),String(toasts));else assert.deepEqual(toasts,[]);
  }
}
function assets(){
  const html=read('index.html');for(const ext of ['css','js']){
    const tags=html.match(new RegExp(`/static/app\\.${ext}\\?[^" ]+`,'g'));assert.equal(tags.length,1);
    const params='v=1.0.0-oss&delegate=v3&layout=full1&'+(ext==='js'?'accounts=1&turns=2&':'')+'history=1&quote=inline1&ptyauth=1&ctxstats=1&slash=native1&feopt=b24';
    const actual=tags[0].split('?')[1],expected=params.replaceAll('&','&amp;');
    assert.ok(actual===expected||actual.startsWith(expected+'&amp;'),actual);
  }
}
(async()=>{context();await diff();quota();await edit();assets();console.log('上下文、差异审查、AGY、编辑还原与资源版本专项通过');})().catch(error=>{console.error(error);process.exitCode=1;});
