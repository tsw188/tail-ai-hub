'use strict';
const fs=require('node:fs'), http=require('node:http'), os=require('node:os'), path=require('node:path');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'../static');
async function scenario(){
  const check=(ok,msg)=>{if(!ok)throw Error(msg);};
  async function until(test,label){
    for(let i=0;i<100;i++){if(test())return;await new Promise(resolve=>setTimeout(resolve,30));}
    throw Error(label);
  }
  const one=(parent,sel)=>{const el=parent.querySelector(sel);check(el,'找不到 '+sel);return el;};
  const changed='src/有 空格.js',outside='outside.txt',id='sa_deck',url='/api/subagents/runs/'+id;
  const run={id,depth:1,harness:'codex',status:'done',permission_mode:'plan',round_index:2,max_rounds:3,
    task_kind:'review',task:'核查本轮差异',routing_reason:'主力配额达到阈值',allowed_paths:['src/'],
    ancestors:[{id,depth:1}],thinking:'逐项核查',file_changes:[
      {path:changed,change_type:'modified',added_lines:1,removed_lines:1,can_revert:true,diff_text:'-旧值\n+新值'},
      {path:outside,change_type:'added',added_lines:1,removed_lines:0,out_of_scope:true,diff_text:'+越界内容'}]};
  const engine={id:'codex',name:'Codex',logged_in:true,installed:true};
  const harnesses=[engine,
    {id:'claude',name:'Claude',logged_in:true,installed:true},
    {id:'agy',name:'AGY',logged_in:true,installed:true},
    {id:'kimi',name:'Kimi',logged_in:true,installed:true},
    {id:'glm',name:'GLM',logged_in:true,installed:true},
    {id:'custom_fb4a4a20',name:'Example Gateway',logged_in:true,installed:true,is_custom:true},
    {id:'custom_openai_official',name:'OpenAI 官方 API',logged_in:true,installed:true,is_custom:true},
    {id:'droid',name:'Droid',logged_in:true,installed:true},
    {id:'openclaw',name:'OpenClaw',logged_in:true,installed:true},
    {id:'muse',name:'Muse',logged_in:true,installed:true},
    {id:'pi',name:'Pi',logged_in:false,installed:true},
    {id:'custom_gw_dup',name:'重复网关渠道',logged_in:true,installed:true,is_custom:true}];
  const prefs=[],writes=[],diffs=[],unexpected=[];
  const realFetch=window.fetch.bind(window);
  // 只接管本页 API；不连接线上服务。保留 apiFetch、偏好防抖和事件委托的真实路径。
  window.fetch=async (input,opts={})=>{
    if(!String(input).startsWith('/api/'))return realFetch(input,opts);
    const method=opts.method||'GET',body=opts.body&&JSON.parse(opts.body);
    if(method==='POST' && input!=='/api/ui-prefs')writes.push({input,body});
    if(input==='/api/subagents/harnesses' && method==='GET')return Response.json({harnesses});
    if(input==='/api/ui-prefs' && method==='POST'){prefs.push(body);return Response.json({});}
    if(input===url && method==='GET')return Response.json({run});
    if(input===url+'/diff?path='+encodeURIComponent(changed) && method==='GET'){
      diffs.push(input);return Response.json({diff:' context\n'.repeat(162)+'+完整差异末行'});
    }
    if(input===url+'/revert-file' && method==='POST'){
      return Response.json({run:{...run,file_changes:run.file_changes.map(fc=>fc.path===body.path?{...fc,reverted:true}:fc)}});
    }
    unexpected.push(method+' '+input);return Response.json({}, {status:404});
  };
  state.activeThreadId='thread'; state.uiPrefs.drawer_open=false;
  Object.assign(state.uiPrefs,{subagent_auto_route:true,subagent_escalate_effort:false,eco_subagent:'',
    subagent_models:{codex:{model:'test-model',effort:'low'}}});
  bindEvents();
  const pop=$('modePopover');$('modeChipBtn').click();check(!pop.hidden,'模式浮层未打开');
  await until(()=>pop.querySelector('[data-eco-harness="codex"]'),'就绪引擎未显示');
  const eco=()=>one(pop,'.mode-eco-box');
  const summary=one(eco(),'summary');check(summary.textContent.includes('智能分流与返工升档'),'分流标题');summary.click();
  async function preference(selector,expected){
    check(eco().open,'分流选项意外折叠');check(!pop.querySelector('select,button:not([type])'),'浮层表单契约');
    const count=prefs.length;
    one(eco(),selector).click();await until(()=>prefs.length>count,'偏好未写入 '+selector);
    check(prefs.length===count+1,'偏好重复请求');
    for(const [key,value] of Object.entries(expected))check(prefs[count][key]===value,'偏好载荷错误 '+key);
  }
  await preference('[data-toggle-pref="subagent_escalate_effort"]',{subagent_escalate_effort:true,subagent_auto_route:true});
  await preference('[data-toggle-pref="subagent_auto_route"]',{subagent_escalate_effort:true,subagent_auto_route:false});
  await preference('[data-eco-harness="codex"]',{eco_subagent:'codex',eco_subagent_model:'test-model',eco_subagent_effort:'low'});
  check(one(eco(),'[data-eco-harness=""]').textContent==='不启用','关闭兜底入口');
  await preference('[data-eco-harness=""]',{eco_subagent:'',eco_subagent_model:'',eco_subagent_effort:''});
  $('modeChipBtn').click();

  // 三个 CLI 账号共用一个 Codex 标签，子代理独立选择挂载账号及其目录。
  state.permissionMode='delegate';state.defaultSubagent='codex';state.uiPrefs.show_unauth_engines=false;
  state.engines=[engine,
    {id:'claude',name:'Claude',logged_in:true,installed:true},
    {id:'agy',name:'AGY',logged_in:true,installed:true},
    {id:'kimi',name:'Kimi',logged_in:true,installed:true},
    {id:'glm',name:'GLM',logged_in:true,installed:true},
    {id:'droid',name:'Droid',logged_in:true,installed:true},
    {id:'openclaw',name:'OpenClaw',logged_in:true,installed:true},
    {id:'muse',name:'Muse',logged_in:true,installed:true}];
  state.customProviders=[
    {id:'custom_fb4a4a20',name:'Example Gateway',has_key:true,models:['deepseek-v4.1-flash','kimi-k2.5'],default_model:'deepseek-v4.1-flash'},
    {id:'custom_openai_official',name:'OpenAI 官方 API',has_key:true,models:['gpt-5.4'],default_model:'gpt-5.4'},
    {id:'custom_nokey',name:'未配密钥渠道',has_key:false,models:[],default_model:''}];
  state.engineAccounts={codex:{active:'default',items:[
    {id:'default',name:'默认账号'},{id:'acct_1',name:'Example Gateway'},{id:'acct_2',name:'OpenAI 官方 API'}]}};
  state.gatewayBindings={codex:{acct_1:{provider_id:'custom_fb4a4a20'},acct_2:{provider_id:'custom_openai_official'}}};
  $('modeChipBtn').click();check(!pop.hidden,'模式浮层未打开');
  await until(()=>pop.querySelector('[data-subagent-account="acct_1"]'),'Example Gateway 子代理账号未显示');
  check(one(pop,'details.mode-subagents').open,'子代理区默认未展开');
  const noSpill=label=>{
    for(const [node,name] of [[pop,'浮层'],...['.model-tabs','.mode-models','.mode-efforts'].map(sel=>[one(pop,sel),sel])]){
      check(node.scrollWidth<=node.clientWidth,`${label} ${name} 横向溢出 ${node.scrollWidth}>${node.clientWidth}`);
    }
  };
  const npu=one(pop,'[data-subagent-account="acct_1"]');
  check(npu.textContent.includes('Example Gateway')&&!npu.textContent.includes('custom_fb4a4a20'),'Example Gateway 显示裸 ID');
  check(!pop.querySelector('[data-harness="pi"]'),'未登录引擎默认应折叠');
  check(!pop.querySelector('[data-harness^="custom_"]'),'出现独立渠道标签');
  check(one(pop,'footer').textContent.includes('未登录'),'隐藏文案未统计未登录引擎');
  noSpill('默认');
  npu.click();
  await until(()=>pop.querySelector('[data-subagent-account="acct_1"][aria-pressed="true"]'),'Example Gateway 账号未切换');
  check(one(pop,'.mode-models').textContent.includes('deepseek-v4.1-flash'),'Example Gateway 模型列表未展示');
  check(state.engineAccounts.codex.active==='default','子代理切换影响了主账号');
  await until(()=>prefs.at(-1).default_subagent_account==='acct_1','账号偏好未持久化');
  check(prefs.at(-1).subagent_models.codex.account==='acct_1','每引擎账号偏好缺失');
  noSpill('切换后');
  one(pop,'[data-all]').click();
  await until(()=>pop.querySelectorAll('[data-harness]').length===10,'临时展开未显示全部 CLI');
  check([...pop.querySelectorAll('[data-harness]')].every(el=>el.getClientRects().length>0),'临时展开后仍有子代理不可见');
  check(!pop.querySelector('[data-harness^="custom_"]'),'临时展开出现独立渠道标签');
  noSpill('临时展开');
  $('modeChipBtn').click();

  const message={id:1,role:'assistant',engine:'codex',status:'done',content:'完成',subagent_runs:[run]};
  state.messages=[message];const chat=$('chatStream');chat.innerHTML=renderCard(message,0);
  const card=one(chat,'.subagent-card'),tags=[...card.querySelectorAll('.run-tag')].map(el=>el.textContent);
  check(tags.includes('第 2 轮')&&tags.includes('只读审查'),'主对话卡片标签');card.click();
  const pane=$('subagentPane');await until(()=>!pane.hidden&&pane.querySelector('.subagent-file-card'),'未打开文件详情');
  const meta=Object.fromEntries([...pane.querySelectorAll('dt')].map(dt=>[dt.textContent,dt.nextElementSibling.textContent]));
  check(meta['轮次']?.includes('2/3')&&meta['路由策略']===run.routing_reason&&meta['允许路径']==='src/','抽屉元数据');
  check(one(pane,'.subagent-guard-alert').textContent.includes('越界'),'缺越界告警');
  const file=name=>one(pane,`details[data-run-section="fc_${name}"]`);
  for(const name of [changed,outside]){
    const el=file(name);check(!el.open,'文件未折叠');one(el,'summary').click();check(el.open,'文件未展开');
  }
  check(one(file(outside),'summary').textContent.includes('越界'),'越界文件标记');
  const think=()=>one(pane,'details[data-run-section="think"]');one(think(),'summary').click();
  const counts=one(file(changed),'.subagent-line-count').textContent;check(counts.includes('+1')&&counts.includes('-1'),'净行数');
  for(const [sel,text,channel] of [['.diff-add','+新值',1],['.diff-del','-旧值',0]]){
    const line=one(file(changed),sel),rgb=getComputedStyle(line).backgroundColor.match(/[\d.]+/g).map(Number);
    check(line.textContent===text&&rgb[channel]>rgb[1-channel]&&rgb[3]!==0,'净差异内容与着色 '+text);
  }
  const action=key=>one(file(changed),`[data-${key}]`);
  action('load-full-diff').click();await until(()=>file(changed).textContent.includes('+完整差异末行'),'完整差异未更新');
  check(diffs.length===1,'完整差异请求次数');
  const visible=el=>el.getClientRects().length>0;
  function ask(){
    check(visible(action('revert-ask'))&&!visible(action('revert-confirm')),'确认前按钮状态');
    action('revert-ask').click();check(visible(action('revert-confirm'))&&visible(action('revert-cancel')),'内联确认不可见');
  }
  ask();action('revert-cancel').click();check(writes.length===0,'取消不应发送 POST');
  ask();action('revert-confirm').click();await until(()=>one(file(changed),'summary').textContent.includes('已回滚'),'回滚标签未更新');
  check(writes.length===1&&writes[0].input===url+'/revert-file'&&JSON.stringify(writes[0].body)===JSON.stringify({path:changed}),'回滚请求次数、端点或载荷错误');
  check(!file(changed).querySelector('[data-revert-ask],[data-revert-confirm],[data-revert-cancel]'),'回滚按钮残留');
  check(file(outside).open&&think().open,'回滚后丢失其他展开状态');check(!unexpected.length,'意外请求 '+unexpected.join(', '));
}
const script=fs.readFileSync(path.join(root,'app.js'),'utf8').replace('  init();',
  `(${scenario.toString()})().then(()=>report('通过'),error=>report(error.stack));`);
const page=fs.readFileSync(path.join(root,'index.html'),'utf8').replace('<head>','<head><script>function report(result){fetch("/result",{method:"POST",body:result})}window.onerror=m=>report(String(m));</script>');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'delegate-deck-'));
let browser,timer,done=false;
function finish(result){
  if(done)return;done=true;clearTimeout(timer);console.log(result);process.exitCode=result==='通过'?0:1;
  browser?.kill();server.close();server.closeAllConnections();
}
const server=http.createServer((req,res)=>{
  if(req.url==='/result'){let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{res.end();finish(body);});return;}
  const url=req.url.split('?')[0];
  if(url==='/')res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end(page);
  else if(url==='/static/app.js')res.writeHead(200,{'content-type':'application/javascript'}).end(script);
  else if(url==='/static/app.css')res.writeHead(200,{'content-type':'text/css'}).end(fs.readFileSync(path.join(root,'app.css')));
  else res.writeHead(404).end();
});
server.listen(0,'127.0.0.1',()=>{
  const bin=process.env.CHROMIUM_BIN||['/usr/bin/chromium','/usr/bin/chromium-browser','/tmp/chromium'].find(fs.existsSync)||'chromium';
  browser=spawn(bin,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking',
    '--window-size=390,800','--user-data-dir='+profile,`http://127.0.0.1:${server.address().port}/`],{stdio:'ignore'});
  browser.on('error',error=>finish(error.message));browser.on('exit',()=>finish('浏览器提前退出'));
  timer=setTimeout(()=>finish('浏览器测试超时'),20000);
});
process.on('exit',()=>fs.rmSync(profile,{recursive:true,force:true,maxRetries:3}));
