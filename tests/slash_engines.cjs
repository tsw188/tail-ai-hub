'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../static/app.js'),'utf8');
const input={value:'',style:{},focus(){},setAttribute(){},removeAttribute(){}}, menu={hidden:true}, popup={hidden:true};
const calls=[],toasts=[],sheets=[];
let offline=false,compactResult={mode:'native',engine:'agy',summary:'保留结论'};
const ctx={performance,setInterval,clearInterval,setTimeout:fn=>fn(),Blob,URL,navigator:{},window:{},localStorage:{getItem:()=>null},document:{body:{appendChild(){}},createElement:()=>({dataset:{},click(){},remove(){}}),getElementById:id=>({promptInput:input,slashMenu:menu,composerSuggest:popup})[id]||null},toasts,sheets,
  async request(path,opts={}){
    calls.push({path,method:opts.method,body:opts.body && JSON.parse(opts.body),silent:opts.silent});
    if(path.startsWith('/api/slash-commands')){
      if(offline)throw Error('HTTP 404');
      return {cli_label:'测试 CLI',discovery:{runtime:true,skills_count:1},commands:[{name:'/project-docs',aliases:['/docs'],source:'skill',execution:'native_passthrough',description:'查文档'}]};
    }
    if(path.endsWith('/compact'))return compactResult;
    if(path.endsWith('?peek=1'))return {messages:[]};
    throw Error('模拟网络中断');
  }};
vm.runInNewContext(source.replace('  init();',`showToast=text=>toasts.push(text);openSheet=(title,html)=>sheets.push(html);apiFetch=request;
storeDraft=syncComposerActions=rememberModelChoice=renderThreads=renderFiles=renderStream=scrollBottom=connectThreadWs=renderQuoteTray=()=>{};
Object.assign(globalThis,{state,cards,detailCache,layoutCompactCards,drawMeter,compactFromComposer,switchThread(id){navigation++;state.activeThreadId=id;state.activeThread={id};state.compactEvents=[];state.compactionStatus=null;},showSlashHelp,showSlashMenu,acceptSlash,composerKeydown,submitComposer,refreshSlashDirectory});`),ctx);
const {state}=ctx;
function type(value){input.value=value;ctx.showSlashMenu();return menu.innerHTML;}
function key(name){ctx.composerKeydown({key:name,preventDefault(){}});}
async function submit(value){type(value);await ctx.submitComposer();}
async function sent(value,canonical=value){await submit(value);const call=calls.at(-1);assert.equal(call.path,'/api/threads/t/send');assert.equal(call.method,'POST');assert.equal(call.body.text,canonical);assert.equal(call.body.native_slash,true);}
(async()=>{
  Object.assign(state,{selectedEngine:'agy',workspaceDir:'/工作区',activeThreadId:null,activeThread:null,messages:[],slashCaps:{compact:true,diff:true}});
  await ctx.refreshSlashDirectory();assert.equal(calls.length,0);
  assert.match(type('/compac'),/data-slash="\/compact"[^>]*aria-disabled="true"/);assert.equal(popup.hidden,false);assert.match(menu.innerHTML,/请先发送消息/);
  key('Enter');assert.equal(input.value,'/compac');assert.match(toasts.pop(),/请先发送消息/);
  ctx.acceptSlash('/compact',true);assert.equal(input.value,'/compac');assert.match(toasts.pop(),/请先发送消息/);
  state.activeThreadId='t';state.activeThread={running:true};assert.match(type('/compac'),/当前回复完成后可用/);key('Enter');assert.equal(input.value,'/compac');assert.match(toasts.pop(),/当前回复完成后可用/);
  state.activeThread.running=false;await submit('/compact 保留结论');assert.equal(menu.hidden,true);
  assert.deepEqual(calls.pop(),{path:'/api/threads/t/compact',method:'POST',silent:undefined,body:{engine:'agy',instructions:'保留结论',fallback_web:true}});assert.match(toasts.pop(),/工具原生压缩已完成/);
  const event=state.compactEvents.at(-1);assert.match(event.id,/^local-/);assert.equal(event.summary,'保留结论');assert(event.duration_ms>=0);
  const nodes=[],stream={append:node=>nodes.push(node),prepend:node=>nodes.unshift(node)};
  ctx.cards.set(5,{node:{}});ctx.layoutCompactCards(stream,[{...event,after_msg_id:4},{...event,after_msg_id:8}],null,new Set());
  assert.equal(nodes.length,1);assert.equal(nodes[0].className,'compact-divider');assert.match(nodes[0].innerHTML,/<details><summary>查看压缩说明[\s\S]*保留结论/);
  const pop={};ctx.drawMeter({pop,kind:'context',messages:[]});assert.match(pop.innerHTML,/最近压缩：/);
  const status={source:'native_transcript',mode:'native',compact_count:3,compacted_turns:8,
    pre_tokens:378791,post_tokens:5283,refreshed_after_compact:false};
  compactResult={mode:'native',engine:'agy',compaction_status:status};
  await ctx.compactFromComposer();
  assert.equal(state.compactionStatus,status);assert.equal(state.compactEvents.length,1);assert.equal(state.compactEvents[0],event);
  ctx.drawMeter({pop,kind:'context',messages:[]});assert.match(pop.innerHTML,/共 3 次 · 已压缩前 8 轮（378\.8k → 5\.3k）/);
  const savedEvent={id:7,after_msg_id:5,mode:'native',engine:'agy',summary:'保留结论',duration_ms:40,created_at:1796323435};
  compactResult={mode:'native',event:savedEvent,compact_events:[savedEvent],compaction_status:status};
  await ctx.compactFromComposer();assert.equal(state.compactEvents.length,1);assert.equal(state.compactEvents[0],savedEvent);
  let finish;compactResult=new Promise(resolve=>{finish=resolve;});state.activeThread.title='原会话';
  const pending=ctx.compactFromComposer();assert(state.compactingThreads.has('t'));assert.match(toasts.pop(),/正在压缩上下文/);
  ctx.layoutCompactCards(stream,[],state.compactingThreads.get('t'),new Set());assert.equal(nodes.at(-1).className,'compact-pending');
  const before=calls.length;await ctx.compactFromComposer();assert.equal(calls.length,before);
  ctx.switchThread('other');ctx.detailCache.set('/api/threads/t',{});finish({mode:'native'});await pending;
  assert.match(toasts.pop(),/「原会话」工具原生压缩已完成/);assert(!state.compactingThreads.has('t'));assert(!ctx.detailCache.has('/api/threads/t'));assert.equal(state.compactEvents.length,0);ctx.switchThread('t');
  for(const result of [{mode:'web_fallback',message:'网页摘录完成'},{message:'旧版摘录完成'}]){compactResult=result;await submit('/compress');assert.equal(toasts.pop(),result.message);}
  state.slashCaps.discovery=true;await ctx.refreshSlashDirectory();assert.equal(calls.at(-1).silent,true);assert.match(decodeURIComponent(calls.at(-1).path),/engine=agy&workspace_dir=\/工作区/);
  for(const badge of ['工具原生','技能','网页','仅终端'])assert(type('/').includes(badge));assert.match(type('/project-doc'),/\/project-docs.*技能/);
  await sent('/goal');await sent('/docs 查文档','/project-docs 查文档');await sent('/project-docs 查文档');
  ctx.showSlashHelp();const html=sheets.pop();for(const label of ['测试 CLI','发现 1 项技能','工具原生命令','已发现技能','网页工作台命令','仅原生终端命令','尚无助手回复'])assert(html.includes(label));
  state.selectedEngine='codex';type('/project-doc');assert.equal(menu.hidden,true);await sent('/review 关注并发');
  state.selectedEngine='kimi';assert.match(type('/sess'),/\/sessions/);assert.match(type('/quo'),/\/quota/);await submit('/export');assert.equal(calls.at(-1).path,'/api/threads/t?peek=1');
  assert.equal(toasts.pop(),'已导出对话 Markdown');
  assert.match(type('/fork'),/<span>仅右侧原生终端可用<\/span>/);
  const terminalToast='/fork 仅在右侧原生终端（PTY）中可用';
  key('Enter');assert.equal(toasts.pop(),terminalToast);ctx.acceptSlash('/fork',true);assert.equal(toasts.pop(),terminalToast);
  await submit('/fork');assert.equal(toasts.pop(),terminalToast);assert.equal(input.value,'/fork');await submit('/model 参数');assert.match(toasts.pop(),/行内参数/);
  Object.assign(state,{activePcSessionId:null,activeThreadId:'t',pcTargetMode:'B'});
  for(const name of ['/compact','/diff']){const html=type(name);assert.match(html,new RegExp(`data-slash="${name}" (?![^>]*aria-disabled)[^>]*>`));assert.doesNotMatch(html,/需已保存云端会话/);}
  state.activePcSessionId='pc';for(const name of ['/diff','/rename','/export','/rules','/worktree','/compact']){const html=type(name);assert.match(html,new RegExp(`data-slash="${name}"[^>]*aria-disabled="true"`));assert.match(html,/需已保存云端会话/);}
  Object.assign(state,{selectedEngine:'agy',activePcSessionId:null,pcTargetMode:'A'});offline=true;const count=toasts.length;await ctx.refreshSlashDirectory(true);assert.equal(toasts.length,count);assert.match(type('/compac'),/\/compact/);
  assert.equal(menu.hidden,false);ctx.showSlashHelp();assert.match(sheets.pop(),/本地内置回退目录/);
  for(const token of ['goal','grill-me','teamwork','boost','schedule','browser'])assert.match(type('/'+token),/工具原生/);
  console.log('斜杠菜单、禁用原因、动态发现、离线回退、四组帮助及实际发送载荷均通过');
})().catch(error=>{console.error(error);process.exitCode=1;});
