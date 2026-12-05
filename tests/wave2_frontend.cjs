'use strict';
async function testWorkbench(){
  const input={value:'',setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}},menu={},popup={};
  const timers=new Map(),requests=[],pending=[];let timerId=0;
  const sandbox={navigator:{},window:{},localStorage:{getItem:()=>null},document:{getElementById:id=>({promptInput:input,slashMenu:menu,composerSuggest:popup})[id]||null},
    setTimeout(fn,delay){assert.equal(delay,120);timers.set(++timerId,fn);return timerId;},clearTimeout(id){timers.delete(id);},
    fetchStub(url){requests.push(url);return url.includes('/harnesses')?Promise.resolve({harnesses:[{id:'codex',name:'Codex',installed:true,logged_in:true}]}):new Promise(resolve=>pending.push(resolve));}};
  vm.runInNewContext(source.replace('  init();',`apiFetch=fetchStub;storeDraft=syncComposerActions=()=>{};Object.assign(globalThis,{state,effortsForSelection,normalizeEffort,renderCard,renderUnifiedDiff,showSlashMenu,slashKeys,mentionAt});`),sandbox);
  const {state:workspace,showSlashMenu,slashKeys}=sandbox;
  workspace.engines=[{id:'codex',efforts:['','high'],preset_models:[{id:'mini',efforts:['','low']}]}];Object.assign(workspace,{selectedEngine:'codex',selectedModel:'mini',selectedEffort:'high',workspaceDir:'/workspace',activeThreadId:'cloud',permissionMode:'plan'});
  assert.deepEqual([...sandbox.effortsForSelection('codex','mini')],['','low']);sandbox.normalizeEffort();assert.equal(workspace.selectedEffort,'');
  const reply={id:8,status:'done',role:'assistant',content:'方案',engine:'codex'};workspace.messages=[reply];assert.match(sandbox.renderCard(reply,0),/data-approve-plan="0"/);workspace.permissionMode='auto';assert.doesNotMatch(sandbox.renderCard(reply,0),/data-approve-plan=/);
  const diff=sandbox.renderUnifiedDiff('@@ 块头\n+<img>\n-<script>');assert.match(diff,/wb-hunk/);assert.match(diff,/wb-add">\+&lt;img&gt;/);assert.match(diff,/wb-del">-&lt;script&gt;/);assert.doesNotMatch(diff,/<img>|<script>/);
  const type=(text,end=text.length)=>{input.value=text;input.setSelectionRange(end,end);showSlashMenu();};
  const key=name=>slashKeys({key:name,preventDefault(){}});const tick=()=>new Promise(resolve=>setImmediate(resolve));
  type('/age');assert.match(menu.innerHTML,/\/agents/);key('Escape');assert.equal(popup.hidden,true);
  type('a@host');assert.equal(sandbox.mentionAt(input),null);
  type('查 @old 后文',6);const old=timers.get(timerId)();type('查 @app 后文',6);const next=timers.get(timerId)();pending[1]({files:[{path:'app.js'},{path:'static/app.css'}]});await next;
  pending[0]({files:[{path:'obsolete'}]});await old;assert.doesNotMatch(menu.innerHTML,/obsolete/);key('ArrowDown');key('Enter');assert.equal(input.value,'查 `static/app.css` 后文');assert.equal(popup.hidden,true);
  type('@sub');await tick();assert.match(menu.innerHTML,/@sub:codex/);key('Tab');assert.equal(input.value,'@sub:codex ');assert.equal(requests.filter(url=>url.includes('harnesses')).length,1);
  console.log('工作台档位、批准按钮、差异转义及光标补全测试通过');
}
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname,'../static/app.js'),'utf8');
testWorkbench().catch(error=>{console.error(error);process.exitCode=1;});
const context = {navigator:{},window:{},localStorage:{getItem:()=>null}};

async function testModePopover(){
  const handlers={},label={},chip={classList:{toggle(){}},addEventListener(_,fn){this.click=fn;},focus(){},setAttribute(k,v){this[k]=v;},getBoundingClientRect:()=>({top:600,bottom:632,left:12})};
  const pop={style:{},hidden:true,querySelector:()=>null,addEventListener(k,fn){handlers[k]=fn;}};
  const env={...context,closed:0,window:{addEventListener(){}},innerWidth:400,innerHeight:800,document:{querySelector:()=>null,addEventListener(){},getElementById:id=>({modeChipBtn:chip,modeChipText:label,modePopover:pop})[id]}};
  vm.runInNewContext(source.replace('  init();',`closeModelMenu=()=>closed++;rememberModelChoice=renderStream=nativeHaptic=()=>{};
    syncControlsUI=syncModeChip;saveUiPrefs=patch=>Object.assign(state.uiPrefs,patch);
    apiFetch=async()=>({harnesses:[{id:'codex',installed:true,logged_in:true}]});bindModePopover();Object.assign(globalThis,{state,subagentOptions});`),env);
  const engine=(id,models)=>({id,name:id,default_model:models[0],preset_models:models.map(id=>({id})),efforts:['','xhigh'],default_exit:'direct',installed:true,logged_in:true});
  env.state.engines=[{...engine('codex',['gpt-5.4','other']),logged_in:false},engine('agy',['gemini-2.5-flash-low','gemini-2.5-flash-high']),{...engine('custom_example',['remote']),is_custom:true},{...engine('glm',['glm']),logged_in:false}];
  env.state.exits=[{id:'direct',name:'本机直连',label:'错误字段'}];env.state.uiPrefs.show_unauth_engines=false;
  Object.assign(env.state.uiPrefs,{default_subagent:'codex',default_subagent_model:'gpt-5.4',default_subagent_effort:'high'});
  env.state.defaultSubagent='agy';assert.equal(env.subagentOptions().default_subagent_model,'gemini-2.5-flash-low');assert.equal(env.subagentOptions().default_subagent_effort,'');env.state.defaultSubagent='codex';
  const choose=(key,val)=>{assert.ok(pop.innerHTML.includes(val===''?`data-${key}`:`data-${key}="${val}"`));handlers.click({target:{closest:()=>({dataset:{[key]:val}})}});};
  chip.click();await new Promise(resolve=>setImmediate(resolve));assert.equal(env.closed,1);assert.equal(pop.hidden,false);assert.equal(chip['aria-expanded'],'true');assert.equal(pop.style.maxHeight,'624px');
  assert.match(pop.innerHTML,/本机直连/);assert.doesNotMatch(pop.innerHTML,/错误字段|data-harness="glm"|<select\b|<header>子代理出口|<header>安全边界/);
  assert.doesNotMatch(pop.innerHTML,/<button(?![^>]*\btype="(?:button|submit)")/);assert.match(pop.innerHTML,/mode-meta-row/);
  choose('mode','plan');assert.equal(label.textContent,'只读规划');choose('mode','auto');assert.equal(label.textContent,'全能');choose('mode','delegate');assert.match(label.textContent,/Codex · 默认账号 · gpt-5\.4/);
  choose('model','1');assert.match(label.textContent,/Codex/);choose('level','1');assert.equal(env.state.uiPrefs.default_subagent_effort,'xhigh');choose('model','0');assert.match(label.textContent,/Codex · 默认账号 · gpt-5\.4/);
  choose('harness','agy');choose('level','1');assert.equal(env.state.uiPrefs.default_subagent_model,'gemini-2.5-flash-high');assert.equal(env.state.uiPrefs.default_subagent_effort,'');choose('level','0');assert.equal(env.state.uiPrefs.default_subagent_model,'gemini-2.5-flash-low');
  env.state.engineAccounts={codex:{active:'default',items:[{id:'default',name:'默认账号'},{id:'key',name:'兼容渠道'}]}};
  env.state.gatewayBindings={codex:{key:{provider_id:'custom_example',models:['remote','remote-two'],model:'remote'}}};
  choose('harness','codex');
  handlers.click({target:{closest:()=>({dataset:{subagentAccount:'key'}})}});
  assert.doesNotMatch(pop.innerHTML,/data-harness="custom_/);
  assert.equal(env.state.uiPrefs.default_subagent,'codex');
  assert.equal(env.state.uiPrefs.default_subagent_model,'remote');
  assert.equal(env.subagentOptions().default_subagent_account,'key');
  assert.equal(env.state.uiPrefs.subagent_models.codex.account,'key');
  choose('timeout','600');assert.equal(env.state.uiPrefs.default_subagent_timeout,600);
  assert.match(pop.innerHTML,/强制客观审查/);assert.match(pop.innerHTML,/data-review-rounds="3" aria-pressed="false"/);
  handlers.click({target:{closest:()=>({dataset:{reviewRounds:'3'}})}});assert.equal(env.state.uiPrefs.delegate_review_rounds,3);
  assert.equal(env.subagentOptions().delegate_review_rounds,3);assert.match(chip.title,/打回上限 3 轮/);assert.match(pop.innerHTML,/data-review-rounds="3" aria-pressed="true"/);
  choose('all','');assert.match(pop.innerHTML,/data-harness="glm"/);chip.click();assert.equal(pop.hidden,true);assert.equal(chip['aria-expanded'],'false');
  const css=fs.readFileSync(path.join(__dirname,'../static/app.css'),'utf8');assert.doesNotMatch(css,/\.mode-sheet[^{}]*::before/);assert.match(css,/\.mode-efforts\s*\{[^}]*flex-wrap:wrap/);
}
testModePopover().catch(error=>{console.error(error);process.exitCode=1;});
vm.runInNewContext(source.replace('  init();','  Object.assign(globalThis,{renderMarkdown,renderCard,state,reconnectOnClose});'),context);
const {renderMarkdown:md,renderCard,state}=context;
const table=md('| A | B | C |\n| :--- | :---: | ---: |\n| 1 | 2 | 3 |');
assert.match(table,/<div class="md-table-wrap"><table>/);
for(const align of ['left','center','right'])assert.ok(table.includes(`text-align:${align}`));
assert.match(md('4. a\n  - b\n    1. c\n5. d'),/<ol start="4"><li>a<ul><li>b<ol start="1"><li>c<\/li><\/ol><\/li><\/ul><\/li><li>d/);
assert.match(md('> q1\n> q2'),/<blockquote>q1<br>q2<\/blockquote>/);
for(let level=1;level<=6;level++)assert.match(md('#'.repeat(level)+' hello'),new RegExp(`<h${level}>hello`));
const code=md('```js\n<script>\n```\n```py\nprint(2)',123);
assert.ok(code.includes('id="cb_123_0"') && code.includes('data-copy-code="cb_123_1"') && code.includes('print(2)</code>'));
assert.ok(md('```js\nx','another').includes('cb_another_0'));
assert.ok(!code.includes('<script>') && code.includes('&lt;script&gt;'));
assert.ok(!md('[bad](javascript:alert(1))').includes('<a '));
assert.match(md('<script>x</script>\n`**safe**`\n---'),/&lt;script&gt;x&lt;\/script&gt;.*<code class="inline-code">\*\*safe\*\*<\/code>.*<hr>/);
assert.match(md('**Bold** *italic* [link](https://example.com)'),/<strong>Bold<\/strong> <em>italic<\/em> <a href="https:\/\/example.com"/);
state.activeThreadId='thread';
const sample={id:91,role:'assistant',engine:'codex',status:'streaming',content:''};
const trace=events=>renderCard({...sample,tool_events:events},0);
const plan=trace([{title:'Tool: TodoWrite',detail:'{"todos":[{"content":"旧步骤"}]}'},{title:'Tool: update_steps',detail:'{"steps":[{"step":"检查","status":"done"},{"step":"修复","status":"in_progress"}]}'},{title:'Tool: update_focus',output:''}]);
assert.match(plan,/steps-card[^>]* open/);assert.match(plan,/已完成 1 \/ 2/);assert.match(plan,/plan-in_progress/);assert.doesNotMatch(plan,/已调用|旧步骤|update_focus/);
const shell={title:'Tool: Bash',detail:JSON.stringify({description:'查看状态',command:'echo ok'}),output:JSON.stringify([{type:'text',text:'Created At: a\nCompleted At: b\nCommand exited with code 3.\n\nCommand output:\n\x1b[31mfirst\x1b[0m'},{type:'text',text:'second'}])};
assert.doesNotMatch(trace([shell]),/查看状态|first/);
state.traceOpenOverrides.set('thread_91:tools',true);
assert.match(trace([shell]),/查看状态.*exit 3/);assert.doesNotMatch(trace([shell]),/first/);
state.traceOpenOverrides.set('thread_91:step0',true);
assert.match(trace([shell]),/first\nsecond/);assert.doesNotMatch(trace([shell]),/Created At:|\x1b/);
assert.match(trace([{...shell,output:'[exit=0]\nok'}]),/exit-ok">exit 0/);
const edit=trace([{title:'Tool: edit_file',detail:JSON.stringify({file_path:'C:\\repo\\demo.js',Target:'a\nold\nc',Replacement:'a\n<new>\nc'})}]);
for(const part of ['✎ 编辑 demo.js','tool-diff','diff-context"> a','diff-del">-old','diff-add">+&lt;new&gt;','diff-context"> c'])assert.ok(edit.includes(part));
const xml='<USER_REQUEST><command-name>/model</command-name><command-message>model</command-message><command-args>&</command-args></USER_REQUEST><ADDITIONAL_METADATA>隐藏</ADDITIONAL_METADATA><SYSTEM_MESSAGE>隐藏</SYSTEM_MESSAGE>';
const synced=Object.freeze({id:90,role:'user',content:xml});
assert.match(renderCard(synced,0),/command-chip">\/model &amp;<\/span>/);assert.doesNotMatch(renderCard(synced,0),/隐藏|command-name|USER_REQUEST/);assert.equal(synced.content,xml);
assert.doesNotMatch(renderCard({...synced,content:'提问<system-reminder>隐藏</system-reminder><environment_context>隐藏</environment_context>'},0),/隐藏|environment_context/);
assert.match(code,/data-wrap-code="cb_123_0"/);
const message={id:20,role:'assistant',engine:'droid',status:'streaming',thinking:'analysis',content:''};
assert.match(renderCard(message,1),/data-trace-key="thread_20:think" open/);
const dualMessage={...message,thinking:'**重点**\n- 列表\n```js\n<script>\n```',content:'```js\nbody\n```'};
assert.doesNotMatch(renderCard(dualMessage,1),/cb_think_20_0|重点/);
state.traceOpenOverrides.set('thread_20:think',true);
const dual=renderCard(dualMessage,1);
state.traceOpenOverrides.delete('thread_20:think');
for(const fragment of ['<strong>重点</strong>','<ul><li>列表','&lt;script&gt;', 'id="cb_think_20_0"','id="cb_20_0"'])assert.ok(dual.includes(fragment));
assert.ok(!dual.includes('<script>'));
message.content='partial';message.status='error';message.error_text='network error';
const error=renderCard(message,1);
for(const text of ['partial','network error','↻ 重试','↻ 重新生成'])assert.ok(error.includes(text));
assert.ok(!error.includes('thread_20:think" open'));
state.traceOpenOverrides.set('thread_20:think',true);
assert.match(renderCard(message,1),/thread_20:think" open/);
const user=renderCard({id:10,role:'user',content:'> quote\n\n问',attachments:[{name:'图',is_image:true,rel_path:'group/a b.png'}]},0);
assert.match(user,/user-quote-box/);assert.match(user,/\/api\/threads\/thread\/uploads\/group\/a%20b.png/);
const timers=[];context.setTimeout=(fn,delay)=>{const timer={fn,delay};timers.push(timer);return timer;};
context.clearTimeout=timer=>{const index=timers.indexOf(timer);if(index>=0)timers.splice(index,1);};
let tries=0;
for(const delay of [1000,2000,4000,8000,10000,10000]){
  const socket=state.threadWs={}; context.reconnectOnClose(socket,'threadWs','thread','activeThreadId',()=>tries++);
  socket.onclose();const timer=timers.pop();assert.equal(timer.delay,delay);timer.fn();
}
assert.equal(tries,6);state.threadWs=null;state.activeThreadId=null;
console.log('Wave 2 Markdown, message, attachment and reconnect contracts passed');

async function testOptimisticSend(fail) {
  const promptInput={value:'原始草稿',style:{}}, calls=[], cardsSeen=[], sockets=[];
  let resolveSend, rejectSend;
  const response=new Promise((resolve,reject)=>{resolveSend=resolve;rejectSend=reject;});
  const harness={...context,navigator:{},performance:{now:()=>52},promptInput,calls,cardsSeen,sockets,response,
    document:{getElementById:()=>promptInput},sessionStorage:{setItem(){}},renderFiles:null};
  const setup=`
    rememberModelChoice=()=>{}; renderFiles=renderThreads=renderQuoteTray=syncControlsUI=scrollBottom=showToast=()=>{};
    renderStream=()=>cardsSeen.push(state.messages.map(message=>({...message})));
    connectThreadWs=id=>sockets.push(id);
    apiFetch=(path,options)=>{calls.push([path,JSON.parse(options.body)]);return response;};
    Object.assign(globalThis,{sendOrStop,state});`;
  vm.runInNewContext(source.replace('  init();',setup),harness);
  harness.state.engineAccounts={codex:{active:'default',items:[{id:'default',name:'默认账号'},{id:'work-key',name:'执行账号'}]}};
  harness.state.uiPrefs.default_subagent_account='work-key';
  const sending=harness.sendOrStop();
  assert.equal(promptInput.value,'');assert.equal(cardsSeen[0][0].content,'原始草稿');
  assert.equal(cardsSeen[0][1].status,'streaming');
  assert.equal(calls.length,1);assert.equal(calls[0][0],'/api/threads/new/send');
  assert.ok(!('mode' in calls[0][1]));
  assert.equal(calls[0][1].default_subagent_account,'work-key');
  if(fail)rejectSend(new Error('offline'));
  else resolveSend({thread:{id:'created'},user_message:{id:1},assistant_message:{id:2}});
  await sending;
  if(fail){assert.equal(promptInput.value,'原始草稿');assert.equal(harness.state.messages.length,0);}
  else{assert.equal(harness.state.messages[0].id,1);assert.equal(harness.state.messages[1].id,2);assert.equal(sockets.at(-1),'created');}
}
async function testRunningComposer(mode,outcome){
  const nodes=new Map(), calls=[], notices=[], sockets=[];
  const element=id=>{
    if(!nodes.has(id)) nodes.set(id,{value:'',style:{},classList:{toggle(){},remove(){}}});
    return nodes.get(id);
  };
  let resolve,reject;
  const response=new Promise((yes,no)=>{resolve=yes;reject=no;});
  const harness={...context,crypto:require('node:crypto'),document:{getElementById:element},matchMedia:()=>({matches:false}),calls,sockets,notices,response};
  vm.runInNewContext(source.replace('  init();',`
    rememberModelChoice=renderThreads=renderStream=renderFiles=scrollBottom=()=>{};
    showToast=text=>notices.push(text);connectThreadWs=id=>sockets.push(id);
    apiFetch=(path,options)=>{calls.push([path,JSON.parse(options.body)]);return response;};
    Object.assign(globalThis,{state,composerKeydown,syncComposerActions});`),harness);
  const state=harness.state, input=element('promptInput');
  state.engineAccounts={codex:{active:'default',items:[{id:'default',name:'默认账号'},{id:'work-key',name:'执行账号'}]}};
  state.uiPrefs.subagent_models={codex:{account:'work-key'}};
  state.turnControls=true;state.activeThreadId='t';state.activeThread={id:'t',running:true,active_turn_id:1,supports_steer:mode==='steer'||outcome==='started'};
  state.messages=[{id:1,status:'streaming'}];
  const enter=()=>harness.composerKeydown({key:mode==='queue'&&outcome==='started'?'Tab':'Enter',preventDefault(){}});
  harness.syncComposerActions();assert.equal(element('stopBtn').hidden,false);assert.equal(element('sendBtn').hidden,true);
  await enter();assert.equal(calls.length,0);
  input.value='追加任务';harness.syncComposerActions();assert.equal(element('queueBtn').hidden,false);
  for(const event of [{key:'Enter',isComposing:true},{key:'Enter',keyCode:229},{key:'Tab',isComposing:true},{key:'Enter',shiftKey:true}]){
    harness.composerKeydown({...event,preventDefault(){throw Error('不应拦截选词或换行');}});
    assert.equal(calls.length,0);
  }
  assert.match(element('turnHint').textContent,state.activeThread.supports_steer?/Enter 追加/:/当前对话暂不支持同轮追加，将排队发送/);
  const pending=enter();assert.equal(input.value,'');assert.equal(state.messages.length,1);
  assert.equal(calls.length,1);assert.equal(calls[0][0],'/api/threads/t/send');assert.equal(calls[0][1].mode,mode);
  assert.equal(calls[0][1].default_subagent_account,'work-key');
  await enter();assert.equal(calls.length,1);
  const queued=outcome==='queued', thread={id:'t',running:true,queued_count:+queued,queued_turns:queued?[{id:'q',text:'追加任务'}]:[]};
  if(outcome==='failure'){input.value='后来输入';reject(new Error('离线'));}
  else if(mode==='steer')resolve({turn_id:1,instruction:{id:'a',text:'追加任务',status:'waiting'}});
  else resolve({queued,thread,...(queued?{}:{user_message:{id:2},assistant_message:{id:3}})});
  await pending;
  assert.equal(calls.length,1);
  if(outcome==='failure'){assert.equal(input.value,'追加任务\n后来输入');assert.equal(state.messages.length,1);return;}
  if(mode==='steer'){assert.equal(calls[0][1].turn_id,1);assert.equal(state.messages.length,1);assert.equal(state.messages[0].status,'streaming');assert.equal(state.messages[0].instructions[0].status,'waiting');return;}
  assert.equal(state.activeThread,thread);assert.equal(state.threads[0],thread);
  if(queued){assert.doesNotMatch(element('queueTray').innerHTML,/data-promote-queue=/);assert.equal(state.messages.length,1);assert.ok(notices.includes('已排队'));}
  else {assert.equal(state.messages.length,3);assert.equal(sockets.at(-1),'t');}
}
async function testQueueEvents(){
  const tray={classList:{}}, harness={...context,WebSocket:class {},location:{protocol:'https:',host:'localhost'},
    document:{getElementById:id=>id==='queueTray'?tray:null}};
  vm.runInNewContext(source.replace('  init();',`
    renderStream=renderThreads=scrollBottom=()=>{};
    Object.assign(globalThis,{connectThreadWs,state});`),harness);
  const state=harness.state;
  state.activeThreadId='active';state.activeThread={id:'active',running:true};
  harness.connectThreadWs('active');
  const deliver=event=>state.threadWs.onmessage({data:JSON.stringify(event)});
  await deliver({type:'queue_updated',queued_turns:[{id:'one',text:'待发'},{id:'two',text:'<草稿>'}],queue_paused:true});
  assert.equal(state.threads[0].queued_count,2);assert.equal(tray.hidden,false);
  assert.match(tray.innerHTML,/已暂停自动续发/);assert.match(tray.innerHTML,/data-clear-queue="1"/);assert.match(tray.innerHTML,/&lt;草稿&gt;/);
  const started={type:'queued_turn_started',thread:{id:'active',running:true,queued_count:0,queued_turns:[]},user_message:{id:5},assistant_message:{id:6,status:'streaming'}};
  await deliver(started);await deliver(started);
  assert.equal(state.messages.length,2);assert.equal(state.threads[0].queued_count,0);assert.equal(tray.hidden,true);
}
async function testLiveModelChoice(){
  const calls=[], replies=[];
  const h={...context,calls,replies,clearTimeout,document:{hidden:true,visibilityState:"hidden",getElementById:()=>null}};
  vm.runInNewContext(source.replace('  init();',`
    saveUiPrefs=syncControlsUI=renderThreads=renderStream=scrollBottom=()=>{};
    conversationData=async()=>({thread:{id:'t',preferred_engine:'old',preferred_model:'stale'}});
    apiFetch=(path,opts)=>{calls.push(JSON.parse(opts.body));return new Promise(r=>replies.push(r));};
    Object.assign(globalThis,{state,chooseEngine,loadThread,pendingChoices});`),h);
  const s=h.state;s.activeThreadId='t';s.activeThread={id:'t'};
  s.engines=[{id:'one'},{id:'two'}];s.uiPrefs.engine_models={one:{model:'first'},two:{model:'latest'}};
  h.chooseEngine('one');h.chooseEngine('two');
  assert.equal(s.activeThread.preferred_model,'latest');assert.equal(calls.length,1);
  await h.loadThread('t',false);assert.equal(s.selectedModel,'latest');assert.equal(s.selectedEngine,'two');
  replies.shift()();await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls.map(c=>c.preferred_model),['first','latest']);
  replies.shift()();await h.pendingChoices.get('t').done;
}
Promise.all([testLiveModelChoice(),testQueueEvents(),testOptimisticSend(false),testOptimisticSend(true),testRunningComposer('queue','queued'),testRunningComposer('queue','failure'),testRunningComposer('queue','started'),testRunningComposer('steer','started')])
  .then(()=>console.log('空闲直发、运行态回车、插话、竞态直发及草稿恢复契约通过'))
  .catch(error=>{console.error(error);process.exitCode=1;});

const chip=md('[x](file:///C:/my%20dir/http_routes.py#L10-L20)');
const highlighted=md('```js\nconst n = 42; // 说明\n"<x>"\n```');
for(const kind of ['kw','num','com','str'])assert.ok(highlighted.includes(`class="tok-${kind}"`));
assert.equal(highlighted.match(/<code [^>]*>(.*?)<\/code>/s)[1].replace(/<[^>]+>/g,''),'const n = 42; // 说明\n&quot;&lt;x&gt;&quot;');
for(const [prefix,kind] of [['+','diff-add'],['-','diff-del'],['@@','tok-meta']])assert.ok(md('```patch\n'+prefix+'test\n```').includes(`class="${kind}">${prefix}test`));
assert.match(md('> [!tip] 同行\n> 第二行'),/md-alert is-tip.*技巧.*同行<br>第二行/);
assert.match(md('- [x] 完成\n- [ ] 待办'),/disabled checked><span>完成.*disabled><span>待办/);
assert.match(md('| A |\n| --- |\n| x<br />y |'),/x<br>y/);
assert.match(md('~~删~~ <kbd>Esc</kbd> \\$5 \\*'),/<del>删<\/del> <kbd class="nc-kbd mono">Esc<\/kbd> \$5 \*/);
assert.match(md('https://example.com/docs），继续'),/docs<\/a>），继续/);
assert.match(md('[**文档**](https://example.com)'),/<strong>文档<\/strong><\/a>/);
assert.match(md('[`app.js`](file:///data/apps/x.js#L10)'),/data-copy-path="\/data\/apps\/x.js:10".*inline-code">app.js/);
assert.match(md('[记录](conversation://uuid)'),/class="md-file-chip" href="conversation:\/\/uuid"/);
assert.match(md('![图](/static/icon.svg)'),/data-preview><img src="\/static\/icon.svg" alt="图" loading="lazy"/);
assert.doesNotMatch(md('![图](javascript:bad) <img src=x> <iframe>'),/<img|<iframe/);
for(const input of ['$$x\n+y$$','\\[x\n+y\\]'])assert.match(md(input),/class="math-tex is-block" data-display="1" data-tex="x\n\+y"/);
for(const input of ['$x+1$','\\(x+1\\)'])assert.match(md(input),/data-display="0" data-tex="x\+1"/);
for(const input of ['$5 到 $10','$123$','`$$x$$`','```js\n$$x$$\n```'])assert.doesNotMatch(md(input),/class="math-tex/);
const diagram=md('```mermaid\ngraph TD\nA-->B\n```',22);
for(const part of ['code-card mermaid-card','data-toggle-mermaid="cb_22_0"','data-copy-code="cb_22_0"','data-mermaid-src="graph TD\nA--&gt;B"','id="cb_22_0"'])assert.ok(diagram.includes(part));
assert.match(md('```xml\n<svg></svg>\n```'),/data-preview-svg=/);
assert.match(renderCard({role:'user',id:928,content:'> 引用\n\n`code` https://example.com\n```js\nconst x=1\n```'},0),/user-quote-box.*inline-code.*<a href=.*<pre><code>.*tok-kw/s);
assert.match(chip,/data-copy-path="C:\/my dir\/http_routes.py:10-20"/);assert.match(chip,/L10–20/);assert.match(chip,/http_routes.py/);assert.ok(!chip.includes('href='));
assert.ok(!md('`[a](file:///tmp/a)`').includes('md-file-chip'));assert.ok(!md('[a](file:///tmp/%00bad)').includes('md-file-chip'));
