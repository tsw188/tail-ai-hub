'use strict';
const fs=require('node:fs'), http=require('node:http'), os=require('node:os'), path=require('node:path');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'../static');
async function scenario(){
  const check=(test,label)=>{if(!test)throw Error(label);};
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function until(fn,label){
    for(let tries=0;tries<80;tries++){if(fn())return;await wait(50);}
    throw Error(label);
  }
  const base={depth:1,status:'running',harness:'codex',harness_name:'Codex',model:'测试模型',effort:'high',
    permission_mode:'plan',exit_id:'测试出口',tool_count:2,duration_ms:1250,child_count:1,task:'检查接口',task_preview:'检查接口'};
  const rootRun={...base,id:'sa_top',parent_run_id:''};
  const child={...base,id:'sa_child',parent_run_id:rootRun.id,depth:2,status:'error',task:'验证结果',task_preview:'验证结果',child_count:0};
  const rootTool={title:'Shell: tailai-subagent',detail:'tailai-subagent 检查接口',output:'子代理：Codex｜会话：sa_top｜模式：plan',status:'done'};
  const grandTool={title:'run_subagent',detail:'会话：sa_child',output:'',status:'done'};
  const message={id:1,role:'assistant',engine:'codex',status:'done',content:'完成',tool_events:[rootTool],subagent_runs:[rootRun,child]};
  state.messages=[message];state.activeThreadId='thread';state.exits=[];
  state.uiPrefs.drawer_open=false;
  const tree={
    sa_top:{...rootRun,task:'### 任务目标\n检查 `demo.txt` 与 **接口**：检查接口',ancestors:[rootRun],children:[child],tool_events:[grandTool,{title:'shell',detail:'pwd',output:'/work'},
      {title:'read_file',detail:{path:'demo.txt'}},{title:'grep',detail:{pattern:'接口'}}],
      thinking:'**分析记录**',content:'**执行回复**',changed_files:['demo.txt'],change_summary:'修改 1 项',diff_excerpt:'-旧行\n+新行'},
    sa_child:{...child,ancestors:[rootRun,child],children:[],tool_events:[],changed_files:[],content:'孙任务回复',error_text:'测试错误'}
  };
  const calls=[],pane=$('subagentPane'),body=$('subagentBody'),chat=$('chatStream');
  let defer,completed=false,copied='';
  apiFetch=async(url,opts)=>{
    const id=url.split('/').pop();check(url==='/api/subagents/runs/'+id&&opts.silent,'只读静默请求');
    calls.push(id);if(defer){const fn=defer;defer=null;await fn();}
    return {run:{...tree[id],status:completed&&id==='sa_top'?'done':tree[id].status}};
  };
  copyTextSafe=async value=>{copied=value;return true;};showToast=()=>{};bindEvents();
  for(const key of ['report','tools','timeline_exec'])state.traceOpenOverrides.set('thread_1:'+key,true);
  const task='按顺序核对接口的分页、筛选、权限校验以及断点续传行为，逐个记录输入输出和边界条件。'.repeat(8);
  const longRun={...rootRun,task,task_preview:task.slice(0,160),tool_count:0,child_count:0};
  const other={...rootRun,id:'sa_other',task:'验证另一份配置',task_preview:'验证另一份配置'};
  const commandTool={title:'Shell',detail:{cmd:'tailai-subagent '+task.slice(0,12)+'\n   '+task.slice(12,54)},status:'running'};
  longRun.task=task.slice(0,12)+'  \n'+task.slice(12);
  longRun.task_preview=longRun.task.slice(0,160);
  const live={...message,status:'streaming',content:'主对话正文',tool_events:[commandTool],subagent_runs:[]};
  state.messages=[live];updateCard(live,0);
  const refresh=()=>{live.content+='继续';updateCard(live,0);};
  const liveCard=()=>chat.querySelector('.subagent-card[data-subagent-id="sa_top"]');
  live.subagent_runs=[other,longRun];refresh();
  check(liveCard()?.textContent.includes('0 步工具'),'流式正文中新建子对话卡片');
  check(liveCard().dataset.status==='running','主卡片运行态');
  for(const section of ['.tool-step','.turn-timeline']){
    const link=chat.querySelector(section+' .subagent-link');
    check(link?.dataset.subagentId===longRun.id && link.textContent==='查看子对话详情 ›','运行中长命令预览配对 '+section);
    link.click();await until(()=>subagentView?.run?.id===longRun.id,'打开运行中的长命令');$('subagentClose').click();
  }
  longRun.tool_count++;refresh();check(liveCard().textContent.includes('1 步工具'),'工具数流式增长');
  longRun.child_count++;live.subagent_runs.push(child);refresh();
  check(liveCard().textContent.includes('含 1 个孙对话') && chat.querySelectorAll('.subagent-card').length===2,'流式新增孙对话徽章');
  longRun.status='done';refresh();check(liveCard().dataset.status==='done' && liveCard().querySelector('.run-status').dataset.status==='done','子对话完成态实时更新');
  const unknown={title:'run_subagent',detail:'截断',status:'running'};
  const fallback={...live,tool_events:[unknown,{title:'shell',detail:'pwd'},rootTool]};
  const probe=document.createElement('div');probe.innerHTML=renderCard(fallback,0);
  const links=Array.from(probe.querySelectorAll('.tool-step'),step=>step.querySelector('.subagent-link')?.dataset.subagentId);
  check(links[0]===other.id && !links[1] && links[2]===longRun.id,'保留显式 ID，剩余步骤唯一配对');
  probe.innerHTML=renderCard({...live,tool_events:[unknown,unknown],subagent_runs:[longRun]},0);
  check(!probe.querySelector('.subagent-link'),'多个未配对步骤不争用唯一候选');
  cards.clear();calls.length=0;state.messages=[message];
  chat.innerHTML=renderCard(message,0);
  const card=chat.querySelector('.subagent-card'),step=chat.querySelector('.tool-step .subagent-link'),timeline=chat.querySelector('.turn-timeline .subagent-link');
  check(chat.querySelectorAll('.subagent-card').length===1 && card.textContent.includes('含 1 个孙对话')&&card.textContent.includes('2 步工具'),'顶层卡片');
  check(step.dataset.subagentId===rootRun.id&&timeline.dataset.subagentId===rootRun.id,'两处步骤入口');
  check(!renderCard({...message,subagent_runs:undefined,tool_events:[]},0).includes('subagent-list'),'历史消息无空入口');
  const ready=id=>until(()=>subagentView?.run?.id===id&&!$('subagentNotice').textContent.includes('错误'),'加载 '+id);
  card.click();await ready('sa_top');
  check(!pane.hidden&&!$('subagentShade').hidden,'抽屉和遮罩');
  check(document.activeElement===pane,'打开后焦点应落在抽屉本身');
  const labels=[...body.querySelectorAll('.tool-step > summary')].map(el=>el.textContent.trim());
  check(labels.includes('✓ 读取 demo.txt') && labels.includes('✓ 搜索 接口'),'读取和搜索步骤使用纯文本标签');
  check(!labels.some(text=>/📄|🔍/u.test(text)),'工具步骤不应含文件或搜索 Emoji');
  for(const value of ['子对话 L1','运行中','Codex','测试模型','high','只读规划','测试出口','1.3 秒','检查接口','分析记录','工具调用明细','工作区客观变更','demo.txt','执行回复'])
    check(body.textContent.includes(value),'详情缺少 '+value);
  check(body.querySelector('.diff-add')&&body.querySelector('.diff-del')&&body.querySelector('.md-prose strong'),'差异着色与 Markdown');
  const prose=body.querySelector('.run-task.md-prose');
  check(prose?.querySelector('h3')?.textContent==='任务目标' && prose.querySelector('code')?.textContent==='demo.txt' && prose.querySelector('strong')?.textContent==='接口' && !prose.textContent.includes('### '),'指令 Markdown 结构');
  check(getComputedStyle(body.querySelector('details.run-section > summary')).listStyleType==='none','隐藏原生箭头');
  check(body.querySelector('.subagent-meta-status')?.dataset.status==='running','概览状态属性');
  check($('subagentCrumbs').textContent==='主对话 › 子对话 L1','根层面包屑');
  const command=body.querySelector('[data-copy-command]');command.closest('details').open=true;command.click();check(copied==='pwd','复制命令');
  await until(()=>calls.length>=2,'运行中轮询');
  check(body.querySelector('[data-copy-command]').closest('details').open,'轮询保留折叠状态');
  body.querySelector('.subagent-card').click();await ready('sa_child');
  check($('subagentCrumbs').textContent==='主对话 › 子对话 L1 › 孙对话 L2'&&body.querySelector('.msg-error').textContent.includes('测试错误'),'孙对话面包屑及错误卡');
  $('subagentCrumbs').querySelector('[data-subagent-id]').click();await ready('sa_top');
  body.querySelector('.subagent-link').click();await ready('sa_child');
  $('subagentBack').click();await ready('sa_top');
  completed=true;$('subagentRefresh').click();await until(()=>subagentView?.run?.status==='done','完成态刷新');
  const stopped=calls.length;await wait(1650);check(calls.length===stopped,'完成态停止轮询');
  $('subagentBack').click();check(pane.hidden,'根层返回主对话');
  completed=false;const folded=step.closest('details').open;step.click();await ready('sa_top');
  check(step.closest('details').open===folded,'步骤折叠状态稳定');
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));check(pane.hidden,'Esc 关闭');
  const closed=calls.length;await wait(1650);check(calls.length===closed,'关闭后停止轮询');
  let release;defer=()=>new Promise(resolve=>{release=resolve;});timeline.click();
  $('subagentShade').click();release();await wait(20);check(pane.hidden&&!subagentView,'过期响应不重开抽屉');
  card.click();await ready('sa_top');$('subagentClose').click();check(pane.hidden,'关闭按钮');
}
const script=fs.readFileSync(path.join(root,'app.js'),'utf8').replace('  init();',
  `(${scenario.toString()})().then(()=>report('通过'),error=>report(error.stack));`);
const page=fs.readFileSync(path.join(root,'index.html'),'utf8').replace('<head>','<head><script>function report(result){fetch("/result",{method:"POST",body:result})}window.onerror=m=>report(String(m));</script>');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'subagent-drilldown-'));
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
