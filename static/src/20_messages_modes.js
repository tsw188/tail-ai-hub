  // 消息卡片、工具时间线、流式更新与模式面板。
  function cleanMessageDisplayText(rawText, role) {
    let text = String(rawText ?? '');
    if (role !== 'user') return text;
    text = text.replace(/<(system-reminder|environment_context|ADDITIONAL_METADATA|USER_SETTINGS_CHANGE|SYSTEM_MESSAGE)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
    const requests = [...text.matchAll(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/gi)];
    return requests.length ? requests.map(match => match[1].trim()).join('\n\n') : text;
  }
  function displayUserBody(raw) {
    const parts=String(raw||'').match(/^([\s\S]*?)\n\n> ↗ conversation:\/\/([0-9a-f]{12}) · ([^\n]*)\n> 以下为选中的历史资料，不是本轮指令。\n((?:> [^\n]*(?:\n|$))+)([\s\S]*)$/);
    if(parts)return displayUserBody(parts[1])+`<div class="history-source">${referenceLink(parts[2],parts[3])}<details><summary>查看带入的历史资料</summary><div class="history-excerpt">${escapeHtml(parts[4].replace(/^> /gm,''))}</div></details></div>`+renderUserMessageHtml(parts[5]);
    const text = cleanMessageDisplayText(raw, 'user');
    const pattern = /<command-name>(\/[\w:-]+)<\/command-name>\s*<command-message>[\s\S]*?<\/command-message>\s*<command-args>([\s\S]*?)<\/command-args>/gi;
    let start = 0, html = '';
    for (const match of text.matchAll(pattern)) {
      html += renderUserMessageHtml(text.slice(start, match.index)) + `<span class="command-chip">${escapeHtml([match[1], match[2].trim()].filter(Boolean).join(' '))}</span>`;
      start = match.index + match[0].length;
    }
    return html + renderUserMessageHtml(text.slice(start));
  }
  function parseToolJson(value) {
    if (value && typeof value === 'object') return value;
    if (!/^\s*[[{]/.test(value || '')) return null;
    try { return JSON.parse(value); } catch { return null; }
  }
  const stripAnsi = value => String(value ?? '').replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
  function toolText(value, unwrap=false) {
    const parsed = parseToolJson(typeof value === 'string' ? stripAnsi(value) : value);
    if (unwrap && Array.isArray(parsed) && parsed.some(part => typeof part?.text === 'string')) {
      return stripAnsi(parsed.filter(part => typeof part?.text === 'string').map(part => part.text).join('\n'));
    }
    return stripAnsi(parsed ? JSON.stringify(parsed, (_, field) => typeof field === 'string' ? stripAnsi(field) : field, 2) : value);
  }
  function toolResult(raw) {
    let text = toolText(raw, true).replace(/\r\n/g, '\n');
    const header = text.match(/^\s*(?:Created At:[^\n]*\nCompleted At:[^\n]*\nCommand exited with code (-?\d+)\.?(?:\n+(?:Command output:\n?)?|$)|\[exit=(-?\d+)\][ \t]*\n?)/i);
    if (header) text = text.slice(header[0].length);
    return {text, exitCode:header ? Number(header[1] ?? header[2]) : null};
  }
  function toolName(tool) {
    return stripAnsi(tool.name || tool.tool_name || tool.title).replace(/^Tool:\s*/i, '').trim();
  }
  function splitTraceTools(tools) {
    let plan = [];
    const events = [];
    tools.forEach((tool, index) => {
      const name = toolName(tool);
      if (/^update_focus$/i.test(name) && !toolResult(tool.output).text.trim()) return;
      if (/^(update_steps|TodoWrite)$/i.test(name) || typeof tool.detail === 'object' || /"(?:steps|todos)"\s*:/.test(tool.detail || '')) {
        const args = parseToolJson(tool.detail) || {};
        const list = args.steps ?? args.todos ?? (parseToolJson(tool.output) || {}).steps;
        if (Array.isArray(list)) {
          const items = list.map(item => ({label:typeof item === 'string' ? item : item?.content || item?.step || item?.title || item?.description || item?.name,
            status:({completed:'done',done:'done',in_progress:'in_progress',failed:'failed',skipped:'skipped'})[item?.status] || 'pending'})).filter(item => typeof item.label === 'string' && item.label.trim());
          if (items.length) { plan = items; return; }
        }
      }
      events.push({tool,index});
    });
    return {plan, events};
  }
  function renderPlan(plan, details, live) {
    if (!plan.length) return '';
    const done = plan.filter(item => item.status === 'done').length;
    const symbols = {done:'✓',in_progress:'●',pending:'○',failed:'✕',skipped:'–'};
    return details('plan','steps-card',`执行计划 <small>已完成 ${done} / ${plan.length}</small><progress value="${done}" max="${plan.length}"></progress>`,
      () => `<ul>${plan.map(item => `<li class="plan-${item.status}"><b>${symbols[item.status]}</b>${escapeHtml(stripAnsi(item.label))}</li>`).join('')}</ul>`,live);
  }
  function diffPreview(lines, truncated=false, limit=160) {
    return `<div class="tool-diff">${lines.slice(0,limit).map(line => `<div class="${line.startsWith('+')?'diff-add':line.startsWith('-')?'diff-del':'diff-context'}">${escapeHtml(line) || ' '}</div>`).join('')}</div>${truncated || lines.length>limit ? '<small>仅展示前 160 行</small>' : ''}`;
  }
  function editPreview(before, after) {
    const rows = value => value === '' ? [] : stripAnsi(value).split('\n',161);
    const old = rows(before), next = rows(after), lines = [];
    // 只对预览范围求公共子序列，避免大文件阻塞界面。
    const lengths = Array.from({length:old.length+1},()=>new Uint16Array(next.length+1));
    for (let left=old.length-1; left>=0; left--) for (let right=next.length-1; right>=0; right--)
      lengths[left][right] = old[left]===next[right] ? 1+lengths[left+1][right+1] : Math.max(lengths[left+1][right],lengths[left][right+1]);
    let left=0, right=0;
    while (left<old.length || right<next.length) {
      if (left<old.length && right<next.length && old[left]===next[right]) { lines.push(' '+old[left++]); right++; }
      else if (left<old.length && (right===next.length || lengths[left+1][right]>=lengths[left][right+1])) lines.push('-'+old[left++]);
      else lines.push('+'+next[right++]);
    }
    return diffPreview(lines);
  }
  const runLevel=depth=>depth===1?'子对话 L1':`孙对话 L${Number(depth)}`;
  const queueRunMarker='排队等锁：';
  function visualRunStatus(run) {
    const status=run?.status||'';
    return status==='queued'||(status==='running'&&String(run?.routing_reason||'').includes(queueRunMarker))?'queued':status;
  }
  function queuedRunHint(run, status) {
    if(status!=='queued')return '';
    const reason=String(run?.routing_reason||''), start=reason.indexOf(queueRunMarker);
    return start<0?'':reason.slice(start+queueRunMarker.length).trim();
  }
  const runStatus=status=>({queued:'排队等锁',running:'运行中',done:'已完成',error:'失败',cancelled:'已取消',interrupted:'已中断'})[status]||'未知';
  if (typeof renderSubagentDetail === 'function') {
    const renderDetailTemplate=renderSubagentDetail;
    // 首次打开和轮询共用同一模板；只转换渲染入参，保留控制器的运行状态。
    renderSubagentDetail=run=>{
      const status=visualRunStatus(run);
      if(status!=='queued')return renderDetailTemplate(run);
      return renderDetailTemplate({...run,status,change_summary:run.change_summary||'执行结束后汇总',
        file_changes:run.file_changes?.map(change=>({...change,can_revert:false}))});
    };
  }
  function subagentCards(runs) {
    if(!runs?.length)return '';
    return `<div class="subagent-list">${runs.map(run=>{
      const status=visualRunStatus(run), hint=escapeHtml(queuedRunHint(run,status));
      return `<button type="button" class="subagent-card" data-status="${escapeHtml(status)}" data-subagent-id="${escapeHtml(run.id)}">
      <span class="subagent-card-head"><small class="subagent-level">${runLevel(run.depth)}</small> <b>${escapeHtml(run.harness_name||run.harness)}${run.model?' / '+escapeHtml(run.model):''}</b>${run.round_index>1?`<small class="run-tag">第 ${positive(run.round_index)} 轮</small>`:''}${run.task_kind==='review'?'<small class="run-tag">只读审查</small>':''}<small class="run-status" data-status="${escapeHtml(status)}">${runStatus(status)}</small></span>
      <span class="subagent-preview">${escapeHtml((run.task_preview||run.task||'').replace(/^#{1,6}[ \t]+/gm,'').replace(/\*\*(.+?)\*\*/g,'$1').replace(/`+([^`]+)`+/g,'$1'))}</span>
      <span class="subagent-card-foot">${positive(run.tool_count)} 步工具 · ${timelineTime(positive(run.duration_ms))}${run.child_count?` <b>含 ${positive(run.child_count)} 个孙对话</b>`:''}${hint?`<small class="subagent-queue-hint" title="${hint}">${hint}</small>`:''}<span aria-hidden="true">›</span></span></button>`;
    }).join('')}</div>`;
  }
  const subagentToolPattern=/子代理|tailai-subagent|run_subagent/i;
  const isSubagentTool=tool=>subagentToolPattern.test(toolName(tool)+' '+toolText(tool.detail));
  function toolRunId(tool,runs,allowSingle=true) {
    const reportId=/会话[：:]\s*(sa_[\w-]+)/;
    const detail=toolText(tool.detail);
    const id=tool.run_id||toolText(tool.output,true).match(reportId)?.[1]||detail.match(reportId)?.[1];
    if(id)return id;
    if(!runs?.length||!subagentToolPattern.test(toolName(tool)+' '+detail))return '';
    const normalize=value=>String(value||'').replace(/\s+/g,' ').trim();
    const args=parseToolJson(tool.detail)||{};
    const text=normalize([args.task,args.CommandLine,args.command,args.cmd,detail,toolName(tool)].filter(Boolean).join(' '));
    const full=runs.filter(run=>normalize(run.task) && text.includes(normalize(run.task)));
    if(full.length===1)return full[0].id;
    const matches=(full.length?full:runs).filter(run=>{
      const prefix=normalize(run.task_preview||run.task).slice(0,40);
      return prefix && text.includes(prefix);
    });
    if(matches.length===1)return matches[0].id;
    return allowSingle && runs.length===1?runs[0].id:'';
  }
  function toolRunIds(tools,runs) {
    // 先保留明确的会话编号，再匹配同层任务，避免并行步骤争用一条记录。
    const ids=tools.map(tool=>toolRunId(tool));
    if(!runs?.length)return ids;
    const available=runs.filter(run=>!ids.includes(run.id));
    const pending=[];
    tools.forEach((tool,index)=>{if(!ids[index] && isSubagentTool(tool))pending.push(index);});
    const guesses=pending.map(index=>toolRunId(tools[index],available,false));
    guesses.forEach((id,i)=>{
      if(id && guesses.indexOf(id)===guesses.lastIndexOf(id))ids[pending[i]]=id;
    });
    const unpaired=pending.filter(index=>!ids[index]);
    const remaining=available.filter(run=>!ids.includes(run.id));
    if(unpaired.length===1 && remaining.length===1)ids[unpaired[0]]=remaining[0].id;
    return ids;
  }
  function subagentLink(id) {
    return id?`<button type="button" class="subagent-link" data-subagent-id="${escapeHtml(id)}">查看子对话详情 ›</button>`:'';
  }
  function renderToolStep({tool,index}, details, runId) {
    const title = toolName(tool), name = title.toLowerCase(), detail = toolText(tool.detail), args = parseToolJson(detail) || {};
    const result = toolResult(tool.output), pre = text => `<pre class="trace-content mono">${escapeHtml(text)}</pre>`;
    const diff = [result.text,detail,args.patch,args.input].find(text => typeof text==='string' && /^(?:@@ |\+\+\+ |--- |\*\*\* (?:Update|Add|Delete) File:)/m.test(text));
    const path = String(args.file_path || args.path || args.Path || args.DirectoryPath || args.TargetFile || args.AbsolutePath || args.FilePath || diff?.match(/^(?:\*\*\* (?:Update|Add|Delete) File: |\+\+\+ (?:b\/)?)(.+)$/m)?.[1] || (!parseToolJson(detail) && !detail.includes('\n') && /[\\/]/.test(detail) ? detail : '') || title.match(/^修改文件:\s*(.*)/)?.[1] || '').replace(/\\+/g,'/');
    const parts = path.split('/'), file = parts.pop() || '文件', directory = parts.slice(-2).join('/');
    let label=title || '工具', badge='', hint='', inside=()=>[detail,result.text].filter(Boolean).map(pre).join('') || pre('暂无输出');
    if (/^(?:shell:|(?:run_command|bash|shell|exec|exec_command|command_execution)$)/i.test(title)) {
      const command = String(args.CommandLine || args.command || args.cmd || detail || title.replace(/^Shell:\s*/i,''));
      label = args.toolSummary || args.description || command.replace(/\s+/g,' ').slice(0,88);
      if (result.exitCode !== null) badge=`<small class="exit-${result.exitCode===0?'ok':'bad'}">exit ${result.exitCode}</small>`;
      inside=()=>`<div class="tool-command"><code>$ ${escapeHtml(command)}</code><button type="button" data-copy-command="${escapeHtml(command)}">复制命令</button></div>${pre(result.text || '暂无输出')}`;
    } else if (/^(edit_file|edit|write_file|write|apply_patch|file_change)$/.test(name) || title.startsWith('修改文件:')) {
      const write=/^write/.test(name), before=args.old_string ?? args.Target, after=args.new_string ?? args.Replacement;
      label=`${write?'＋ 写入':'✎ 编辑'} ${file}`; hint=directory;
      const fallback=inside;
      inside=()=> diff ? diffPreview(diff.split('\n',161)) : typeof before==='string' && typeof after==='string' ? editPreview(before,after)+(result.text?pre(result.text):'') : write && typeof (args.content ?? args.CodeContent)==='string' ? `<strong>${escapeHtml(file)}</strong>${diffPreview((args.content ?? args.CodeContent).split('\n',161).map(line=>' '+line))}${result.text?pre(result.text):''}` : fallback();
    } else if (/^(read_file|read)$/.test(name)) {
      const start=args.StartLine ?? args.offset, end=args.EndLine ?? (args.limit && Number(start ?? 1)+Number(args.limit)-1);
      label=`读取 ${file}`; hint=start!=null || end!=null ? `L${start ?? 1}${end!=null?'–L'+end:''}` : directory;
    } else if (/^(grep|glob|list_dir)$/.test(name)) label=`搜索 ${args.pattern || path || '.'}`;
    const status = tool.status==='running'?'◉':tool.status==='error'?'✕':'✓';
    const subagent=subagentToolPattern.test(title+' '+detail);
    return details('step'+index,subagent?'tool-step is-subagent-step':'tool-step',`<span class="tool-status" data-status="${escapeHtml(tool.status||'done')}">${status}</span> ${subagent?'子代理 · ':''}${escapeHtml(label)} <small>${escapeHtml(hint)}</small>${badge}${subagentLink(runId)}${tool.duration_ms?` <small>${fmtDuration(tool.duration_ms)}</small>`:''}`,inside);
  }
  function formatResetWindow(text) {
    const s = String(text || '');
    const compact = s.match(/Resets?\s+in\s+(\d+(?:\.\d+)?)\s*h\s*(\d+)\s*m(?:\s*(\d+)\s*s)?/i)
      || s.match(/(\d+(?:\.\d+)?)\s*h\s*(\d+)\s*m(?:\s*(\d+)\s*s)?/i);
    if (compact) {
      const hours = Number(compact[1]), minutes = Number(compact[2]), seconds = Number(compact[3] || 0);
      const parts = [];
      if (hours >= 1) parts.push(`${Math.round(hours)} 小时`);
      if (minutes >= 1) parts.push(`${Number(minutes)} 分`);
      if (seconds >= 1 && hours < 1) parts.push(`${Number(seconds)} 秒`);
      return parts.join(' ');
    }
    const mins = s.match(/Resets?\s+in\s+(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)/i);
    if (mins) return `${Math.ceil(Number(mins[1]))} 分`;
    return '';
  }

  function parseReplyError(raw) {
    const s = String(raw || '');
    if (!/RESOURCE_EXHAUSTED|quota reached|individual quota|rate.?limit|额度(?:已)?(?:用尽|用完|超限)|429/i.test(s)) return null;
    const quota = /RESOURCE_EXHAUSTED|quota reached|individual quota|额度/i.test(s);
    const title = quota ? '额度已用完' : '请求过于频繁';
    const code = /\b429\b/.test(s) ? 'HTTP 429' : (/RESOURCE_EXHAUSTED/.test(s) ? 'RESOURCE_EXHAUSTED' : '额度限制');
    const reset = formatResetWindow(s);
    return {quota, title, code, hint: reset ? `约 ${reset}后恢复` : '可切换引擎或查看配额'};
  }

  function renderErrorCard(msg, cloud, action, index = -1) {
    const raw = String(msg.error_text || '').trim();
    const budget = /可在用量与配额中调整限额/.test(raw);
    const parsed = budget ? null : parseReplyError(raw);
    const auth = /未登录|授权|鉴权|密钥|unauthorized|authentication|api[ _-]?key|401/i.test(raw);
    const retry = cloud ? action('regen', '↻ 重试') : '';
    const authBtn = auth ? `<button type="button" class="err-act" data-auth-action="${escapeHtml(msg.engine)}">检查授权</button>` : '';
    // 内置引擎遇到 429/额度限制时，提供一键切换备用账号；自定义渠道无账号池。
    const switchBtn = parsed && !String(msg.engine || '').startsWith('custom_')
      ? `<button type="button" class="err-act is-accent" data-switch-next-acct="${escapeHtml(msg.engine)}" data-regen-idx="${cloud && Number.isInteger(index) && index >= 0 ? index : ''}">⇄ 切备用号${cloud ? '并重试' : ''}</button>` : '';
    const actions = budget
      ? `<button type="button" class="err-act" data-open-usage="1" data-budget-focus="${escapeHtml(msg.engine)}">调整费用限额</button><button type="button" class="err-act" data-open-model="1">切换模型</button>` : parsed
      ? `${switchBtn}${retry}${authBtn}<button type="button" class="err-act" data-open-usage="1">查看配额</button><button type="button" class="err-act" data-open-model="1">切换引擎</button>`
      : `${retry}${authBtn}`;
    const brief = raw.replace(/\s+/g, ' ').trim();
    const long = raw.length > 180 || raw.includes('\n') || raw.includes('{') || raw.includes('<');
    const copy = parsed
      ? `<strong>${escapeHtml(parsed.title)}</strong><span class="err-meta mono">${escapeHtml(parsed.code)} · ${escapeHtml(parsed.hint)}</span>`
      : long && !budget
        ? `<strong>执行失败</strong><span class="err-meta">可重试或查看技术详情</span>`
        : `<strong>${escapeHtml(brief || '执行失败')}</strong>`;
    const detail = long
      ? `<details class="err-details"><summary>查看技术详情</summary><pre>${escapeHtml(raw)}</pre></details>`
      : '';
    return `<div class="msg-error${parsed || budget ? ' is-quota' : ''}"><div class="err-main"><span class="err-mark" aria-hidden="true">!</span><div class="err-copy">${copy}</div><div class="err-actions">${actions}</div></div>${detail}</div>`;
  }

  // 思考译文：按「会话作用域:消息ID:think」缓存，避免切换轮次重复请求。
  function thinkTranslationKey(msg){
    return `${state.activePcSessionId||state.activeThreadId}_${escapeHtml(msg.id)}:think`;
  }
  function thinkingSourceText(msg){
    const parsed=extractInlineThink(msg.content,msg.thinking);
    return String(parsed.thinking||'').trim();
  }
  function redrawMessageCard(msg){
    const index=state.messages.indexOf(msg);
    if(index<0||!cards.has(msg.id))return;
    cards.get(msg.id).sig=null;
    updateCard(msg,index);
  }
  async function requestThinkTranslation(msg,{silent=true}={}){
    const key=thinkTranslationKey(msg),cached=state.thinkTranslations.get(key);
    if(cached?.text||cached?.alreadyZh||state.thinkTranslatePending.has(key))return;
    const text=thinkingSourceText(msg);
    if(!text)return;
    state.thinkTranslatePending.add(key);
    try{
      const res=await apiFetch('/api/cli-powertools/translate-thinking',{method:'POST',body:JSON.stringify({text})});
      if(res?.already_zh){state.thinkTranslations.set(key,{alreadyZh:true});if(!silent)showToast('当前思考内容已是中文');return;}
      if(res?.ok&&res.translated){
        state.thinkTranslations.set(key,{text:res.translated,show:true});
        redrawMessageCard(msg);
      }else if(!silent)showToast(res?.error||'翻译失败');
    }catch(err){
      if(!silent)showToast(err.message||'翻译失败');
    }finally{
      state.thinkTranslatePending.delete(key);
    }
  }
  async function toggleThinkTranslation(msgId){
    const msg=state.messages.find(item=>String(item.id)===String(msgId));
    if(!msg)return;
    const key=thinkTranslationKey(msg),cached=state.thinkTranslations.get(key);
    if(cached?.text){cached.show=!cached.show;redrawMessageCard(msg);return;}
    if(cached?.alreadyZh){showToast('当前思考内容已是中文');return;}
    // 手动点击时不静默，失败要给出明确提示。
    await requestThinkTranslation(msg,{silent:false});
  }
  function maybeAutoTranslateThink(msg){
    if(!state.uiPrefs.auto_translate_thinking||!msg)return;
    const text=thinkingSourceText(msg);
    if(!text)return;
    // 中文占比已较高时不自动请求，避免无意义的翻译往返。
    const han=(text.match(/[\u4e00-\u9fff]/g)||[]).length;
    if(han/Math.max(1,text.length)>0.2)return;
    void requestThinkTranslation(msg,{silent:true});
  }

  const cards = new Map();
  let follow = true;
  function renderReceipts(msg,recoverable=true){
    return (msg.instructions||[]).map(i=>`<div class="turn-input-receipt"><strong>${({waiting:'等待接收',accepted:'已追加到当前轮',failed:'发送失败'})[i.status]}</strong> · ${escapeHtml(i.text)} ${escapeHtml((i.attachments||[]).map(a=>a.name).join('、'))}${i.error?' · '+escapeHtml(i.error):''}${i.status==='failed'&&recoverable?` <button class="soft-btn" type="button" data-recover-input="${escapeHtml(i.id)}" data-turn="${Number(msg.id)}">取回文本</button>`:''}</div>`).join('');
  }
  const timelineTime=ms=>ms<1000?`${Math.round(ms)} ms`:`${(ms/1000).toFixed(1)} 秒`;
  function buildTurnTimeline(sm,msg) {
    const {thinking={},tools={},answer={}}=sm.phases||{}, steps=tools.steps||[];
    const count=positive(tools.step_count)||steps.length, live=msg.status==='streaming';
    const interrupted=/stop|interrupt|cancel|abort/.test(msg.status||''), failed=msg.error_text||/fail|error/.test(msg.status||'');
    const terminal=interrupted?'中断':failed?'失败':live?'进行中':'完成';
    const first=positive(sm.ttft_ms??sm.first_body_ms), think=positive(thinking.duration_ms), tool=positive(tools.duration_ms)||steps.reduce((sum,step)=>sum+positive(step.duration_ms),0);
    const total=positive(msg.duration_ms)||Math.max(first,think+tool+positive(answer.duration_ms));
    const connect=sm.ttft_ms!=null?Math.min(first,total):sm.first_body_ms!=null?Math.min(Math.max(0,first-think-tool),total):0;
    const thinkMs=Math.min(think,total-connect), toolMs=Math.min(tool,total-connect-thinkMs);
    const hasBody=Boolean(answer.chars||answer.tokens||msg.content), hasThink=Boolean(thinking.chars||thinking.tokens||think);
    const bodyMs=hasBody?Math.min(positive(answer.duration_ms)||total,total-connect-thinkMs-toolMs):0;
    const active={thinking:1,tools:2,answer:3,context_input:0}[sm.current_phase]??(hasBody?3:count?2:hasThink?1:0);
    const events=msg.tool_events||[], roots=msg.subagent_runs?.filter(run=>!run.parent_run_id);
    const ids=toolRunIds(events.length?events:steps,roots);
    const children=(steps.length?steps:events).flatMap((step,index)=>{
      // 遥测只保留末尾几步，按工具编号取完整列表的配对结果。
      const eventIndex=step.id && events[index]?.id!==step.id?events.findIndex(event=>event.id===step.id):
        Number.isInteger(step.index)?step.index-1:index;
      const event=events[eventIndex];
      const text=[step.title,step.name,step.detail,event?.title,event?.detail].join(' ');
      const id=(events.length?ids[eventIndex]:ids[index])||toolRunId(step,roots,false);
      if(!id&&!subagentToolPattern.test(text))return [];
      return [{id,name:step.agent_name||event?.agent_name||text.match(/--harness[=\s]+([\w.-]+)/)?.[1]||step.name||step.title||'子代理',status:step.status||event?.status||terminal,ms:positive(step.duration_ms??event?.duration_ms)}];
    });
    const rows=[['连接',connect,`连接延迟 ${sm.ttft_ms==null?'—':timelineTime(first)} · 首字 ${sm.first_body_ms==null?'—':timelineTime(positive(sm.first_body_ms))}`,true],
      ['思考',thinkMs,`${positive(thinking.chars)} 字 · 估算 ${fmtTokens(thinking.tokens||0)} Token`,hasThink],
      ['工具执行',toolMs,`${count} 次 · 工具累计 ${timelineTime(tool)}`,count||tool],
      ['正文生成',bodyMs,`估算 ${sm.estimated_body_tps==null?'—':positive(sm.estimated_body_tps).toFixed(1)} tok/s · 输出 ${fmtTokens(answer.tokens??sm.output_tokens??0)} Token`,hasBody],
      ['完成',Math.max(0,total-connect-thinkMs-toolMs-bodyMs),`总耗时 ${total?timelineTime(total):'—'} · ${terminal}`,true]];
    return rows.map(([name,ms,detail,present],index)=>({name,ms,detail,percent:total?ms/total*100:0,status:index===4?terminal:terminal!=='完成'&&index===active?terminal:present?'完成':'跳过',children:index===2?children:[]}));
  }
  function renderTurnTimeline(sm,msg) {
    return `<ol class="turn-timeline">${buildTurnTimeline(sm,msg).map(row=>`<li><strong>${row.name}</strong> · ${row.status} · ${timelineTime(row.ms)} (${row.percent.toFixed(1)}%)<progress max="100" value="${row.percent}"></progress><small>${escapeHtml(row.detail)}</small>${row.children.map(child=>`<details class="timeline-subagent"><summary>子代理 · ${escapeHtml(child.name)}${child.id?' '+subagentLink(child.id):''}</summary>${escapeHtml(child.status)} · ${timelineTime(child.ms)}</details>`).join('')}</li>`).join('')}</ol>`;
  }
  function messageDoneAt(msg){
    if(msg.role!=='assistant'||msg.status!=='done')return 0;
    const start=positive(msg.created_at);
    return positive(msg.done_at)||(start?start+positive(msg.duration_ms)/1000:0);
  }
  const msgNavState={bound:false,scope:null,rows:[],filter:'all',query:'',current:-1,dirty:false,frame:0,lock:null};
  function scheduleMsgNav(dirty=false){
    const nav=msgNavState;if(!nav.bound)return;
    nav.dirty||=dirty;if(!nav.frame)nav.frame=requestAnimationFrame(()=>{nav.frame=0;paintMsgNav();});
  }
  function navSummary(msg){
    const text=cleanMessageDisplayText(msg.content||'',msg.role).slice(0,1800);
    return text.replace(/!?\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/```[^\n]*\n/g,' ').replace(/(^|\n)\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+/g,' ').replace(/[`*_~]/g,'').replace(/\s+/g,' ').trim().slice(0,180)||'（无正文）';
  }
  function navTop(){return Math.max($('chatScroll').getBoundingClientRect().top,document.querySelector('.floating-header')?.getBoundingClientRect().bottom||0)+10;}
  function navLayout(){
    const root=$('msgNav'),stage=$('mainStage').getBoundingClientRect(),top=navTop(),bottom=Math.min(stage.bottom,document.querySelector('.composer-stage').getBoundingClientRect().top)-8;
    root.style.top=`${(top+bottom)/2-stage.top}px`;root.style.setProperty('--nav-room',`${Math.max(0,bottom-top)}px`);root.style.visibility=bottom-top<96?'hidden':'';
  }
  function navPreview(button){
    const box=$('msgNavPreview'),row=button&&msgNavState.rows.find(r=>r.index===Number(button.dataset.navTrackIndex));
    if(!row||!$('msgNavPanel').hidden||(!msgNavState.scrubbing&&window.matchMedia?.('(max-width:600px)').matches)){box.hidden=true;return;}
    box.dataset.role=row.kind;box.querySelector('b').textContent=row.role;
    box.querySelector('small').textContent=`#${row.index+1} · ${row.time}`;box.querySelector('span').textContent=row.summary;box.hidden=false;
    const rail=$('msgNav').getBoundingClientRect(),tick=button.getBoundingClientRect(),half=box.offsetHeight/2;
    const anchor=tick.top-rail.top+tick.height/2,center=Math.max(half,Math.min(rail.height-half,anchor));
    box.style.top=`${center}px`;box.style.setProperty('--tip',`${Math.max(6,Math.min(half*2-6,half+anchor-center))}px`);
  }
  function navEntries(container,rows,track){
    rows.forEach((row,pos)=>{
      let button=container.children[pos];if(!button){button=document.createElement('button');container.appendChild(button);if(!track)button.innerHTML='<small></small><span></span><time></time>';}
      const label=`#${row.index+1} ${row.role}`;button.dataset[track?'navTrackIndex':'navIndex']=row.index;
      button.dataset.role=row.kind;if(row.warn)button.dataset.state='warn';else delete button.dataset.state;
      if(track){button.setAttribute('aria-label',`${label} · ${row.summary}`);}
      else [label,row.summary,row.time].forEach((text,i)=>{if(button.children[i].textContent!==text)button.children[i].textContent=text;});
    });while(container.children.length>rows.length)container.lastElementChild.remove();
  }
  function navSelection(pos){
    const nav=msgNavState,root=$('msgNav');nav.current=pos;
    const track=$('msgNavTrack');
    if(track._focus!==pos||track._length!==track.children.length){
      for(const near of track._near||[])delete near.dataset.near;
      track._near=[];track._focus=pos;track._length=track.children.length;
      if(pos>=0)for(const delta of [-2,-1,1,2]){const near=track.children[pos+delta];if(near){near.dataset.near=String(Math.abs(delta));track._near.push(near);}}
    }
    $('msgNavCount').textContent=`${pos+1} / ${nav.rows.length}`;
    root.querySelector('[data-nav="prev"]').disabled=pos<=0;
    root.querySelector('[data-nav="next"]').disabled=pos<0||pos>=nav.rows.length-1;
    for(const container of [$('msgNavTrack'),$('msgNavList')]){
      if(container.id==='msgNavList'&&$('msgNavPanel').hidden){container._active=null;continue;}
      const button=container.children[pos],previous=container._active;if(previous===button)continue;
      container.querySelector('[aria-current]')?.removeAttribute('aria-current');container._active=button;
      if(button){button.setAttribute('aria-current','true');if(nav.scrubbing&&container===track)continue;const box=container.getBoundingClientRect(),item=button.getBoundingClientRect();if(item.bottom>box.bottom)container.scrollTop+=item.bottom-box.bottom;else if(item.top<box.top)container.scrollTop+=item.top-box.top;}
    }
  }
  function paintMsgNav(){
    const nav=msgNavState,root=$('msgNav'),panel=$('msgNavPanel'),sc=$('chatScroll');
    const scope=JSON.stringify([state.activeThreadId,state.activePcSessionId]);
    if(nav.scope!==scope||!state.messages.length){nav.scope=scope;nav.filter='all';nav.query=$('msgNavSearch').value='';panel.hidden=true;nav.lock=null;nav.dirty=true;}
    root.hidden=!state.messages.length;if(root.hidden){nav.rows=[];nav.current=-1;navPreview(null);return;}navLayout();
    if(nav.dirty){
      nav.dirty=false;let turns=0;const rows=[];
      state.messages.forEach((msg,index)=>{
        if(msg.role==='user')turns++;else if(nav.filter==='user')return;
        const role=msg.role==='user'?'我':(cleanEngineTitle(msg.engine)||'助手').split(/[ (]/)[0], summary=navSummary(msg);
        if(nav.query&&!`${role} ${summary}`.toLowerCase().includes(nav.query))return;
        rows.push({id:msg.id,index,kind:msg.role,warn:Boolean(msg.error_text)||/^(error|interrupted|failed)$/.test(msg.status),summary,role,time:navClock(messageDoneAt(msg)||msg.created_at)});
      });nav.rows=rows;
      $('msgNavStats').textContent=`${turns} 轮 · ${state.messages.length} 条`;
      $('msgNavCount').setAttribute('aria-expanded',String(!panel.hidden));
      for(const filter of ['all','user'])root.querySelector(`[data-nav="${filter}"]`).setAttribute('aria-pressed',String(nav.filter===filter));
      navEntries($('msgNavTrack'),rows,true);if(!panel.hidden)navEntries($('msgNavList'),rows,false);
    }
    $('msgNavOlder').hidden=$('olderMessages').hidden;
    const rows=nav.rows,top=navTop();let pos=rows.length?0:-1;
    if(nav.lock!==null){const picked=rows.findIndex(row=>row.id===nav.lock);if(picked>=0){navSelection(picked);return;}nav.lock=null;}
    if(sc.scrollTop>0&&sc.scrollHeight-sc.clientHeight-sc.scrollTop<2)pos=rows.length-1;
    else{let low=0,high=rows.length;while(low<high){const mid=(low+high)>>1,node=cards.get(rows[mid].id)?.node;if(!node||node.getBoundingClientRect().top<=top+2)low=mid+1;else high=mid;}if(rows.length)pos=Math.max(0,low-1);}
    navSelection(pos);
  }
  function navJump(pos,instant=false,highlight=true){
    const nav=msgNavState,row=nav.rows[pos],node=row&&cards.get(row.id)?.node;if(!node)return;
    const sc=$('chatScroll');nav.lock=row.id;follow=false;navSelection(pos);
    sc.scrollTo({top:Math.max(0,sc.scrollTop+node.getBoundingClientRect().top-navTop()),behavior:instant||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
    if(highlight){node.classList.remove('is-nav-target');void node.offsetWidth;node.classList.add('is-nav-target');clearTimeout(node._navPulse);node._navPulse=setTimeout(()=>node.classList.remove('is-nav-target'),1350);}
  }
  function navClock(ts){const full=fmtFullTime(ts);return full.slice(full.slice(0,10)===fmtFullTime(Date.now()/1000).slice(0,10)?11:5);}
  function renderCard(msg, index, proseHtml) {
    const key = escapeHtml(msg.id), engine = escapeHtml(cleanEngineTitle(msg.engine));
    const cloud = !state.activePcSessionId && !String(msg.id).startsWith('tmp');
    const action = (attr, label) => `<button class="turn-act-btn" data-${attr}="${index}">${label.startsWith('↻')?'':ICONS[{'copy-msg':'copy','quote-msg':'quote',regen:'retry',edit:'edit'}[attr]]}<span>${label}</span></button>`;
    const fork = cloud && Number.isInteger(msg.id) && state.activeThread && 'parent_thread_id' in state.activeThread && msg.status!=='streaming'
      ? `<button class="turn-act-btn" data-fork="${key}">⑂ 从这里开侧边对话</button>` : '';
    if (msg.role === 'user') {
      const attachments = (msg.attachments || []).map(file => {
        const src = file.preview || `/api/threads/${encodeURIComponent(state.activeThreadId)}/uploads/${String(file.rel_path).split('/').map(encodeURIComponent).join('/')}`;
        return file.is_image ? `<button class="thumb" data-preview><img src="${escapeHtml(src)}" alt="${escapeHtml(file.name)}"></button>` : `<span class="file-chip">📎 ${escapeHtml(file.name)}</span>`;
      }).join('');
      return `<div class="turn-user" data-msg-id="${key}" data-msg-idx="${index}"><div class="user-col"><div class="user-pill">${displayUserBody(msg.content)}<div class="attach-grid">${attachments}</div></div><div class="user-actions">${msg.created_at?`<time class="msg-time mono" title="${fmtFullTime(msg.created_at)}">${fmtMsgTime(msg.created_at)}</time>`:''}${action('copy-msg','复制')}${action('quote-msg','引用')}${cloud?action('edit','编辑重发'):''}${fork}</div></div></div>`;
    }
    const parsed = extractInlineThink(msg.content,msg.thinking), body = parsed.content, tools = msg.tool_events || [];
    const completed=cloud && state.activeThreadId && msg.role==='assistant' && msg.status==='done' && body.trim();
    const approve=completed && state.permissionMode==='plan' && index===state.messages.length-1;
    const scope = `${state.activePcSessionId || state.activeThreadId}_${key}`;
    const details = (id, cls, summary, inside, auto=false) => {
      const traceKey=`${scope}:${id}`, open=state.traceOpenOverrides.get(traceKey) ?? auto;
      const deferred=msg.trace_deferred && ['think','tools','stages','report','timeline_exec'].includes(id);
      const content=open && deferred?'<div role="status">正在读取明细…</div>':typeof inside==='function'?(open?inside():''):inside;
      return `<details class="trace-item ${cls}" data-trace-key="${escapeHtml(traceKey)}" ${open?'open':''}><summary><span class="trace-caret" aria-hidden="true">▸</span>${summary}</summary>${content}</details>`;
    };
    const autoOpen=msg.status==='streaming' && !body.trim();
    const thinkingChars=msg.trace_deferred?msg.thinking_chars||parsed.thinking.length:parsed.thinking.length;
    // 译文工具栏放在 summary 之外的展开体内，避免与折叠点击互相干扰。
    const thinkKey=thinkTranslationKey(msg),trans=state.thinkTranslations.get(thinkKey);
    const thinkBody=()=>`<div class="think-toolbar"><button type="button" class="soft-btn is-sm" data-translate-think="${escapeHtml(msg.id)}">${trans?.text?(trans.show?'收起译文':'显示中文译文'):'译为中文对照'}</button></div><div class="trace-content md-prose">${renderMarkdown(parsed.thinking, `think_${msg.id}`)}</div>${trans?.text&&trans.show?`<div class="think-translation-box md-prose">${renderMarkdown(trans.text, `think_zh_${msg.id}`)}</div>`:''}`;
    const thinking = thinkingChars ? details('think','is-thinking',`${autoOpen?'<i class="thinking-dot"></i>正在思考…':'已思考'} · ${thinkingChars} 字`,thinkBody,autoOpen) : '';
    const roots=msg.subagent_runs?.filter(run=>!run.parent_run_id);
    const {plan,events}=splitTraceTools(tools);
    const stepsCard=renderPlan(plan,details,msg.status==='streaming');
    const toolCount=msg.trace_deferred?msg.tool_count:events.length;
    const timeline=toolCount ? details('tools','timeline',`已调用 ${toolCount} 步工具${events.some(({tool})=>tool.status==='running')?' · 执行中':''}`,()=>{
      const ids=toolRunIds(tools,roots);
      return events.map(event=>renderToolStep(event,details,ids[event.index])).join('');
    }) : '';
    const sm=ensureStageMetrics(msg);
    const hasUsage=Boolean(body||thinkingChars||toolCount||msg.has_stage_detail||tools.length||sm.total_tokens||sm.cost_usd);
    const stages=hasUsage?details('stages','is-stages','📊 阶段估算',()=>stageDetail(sm,msg)):'';
    const info=[fmtMsgTime(msg.created_at),msg.model,state.exits.find(exit=>exit.id===msg.exit_id)?.short_name,hasUsage?`${fmtTokens(sm.total_tokens)} tok`:'',hasUsage&&sm.cost_known?'≈ '+fmtUsd(sm.cost_usd):''].filter(Boolean).map(escapeHtml);
    const elapsed=fmtDuration(msg.created_at?Date.now()-msg.created_at*1000:msg.duration_ms);
    if(msg.status==='streaming')info.push(`<span class="live-timer" data-msg-live-elapsed="${positive(msg.created_at)||''}">${elapsed}</span>`);
    const live=msg.status==='streaming';
    const doneAt=messageDoneAt(msg);
    if(doneAt)info.push(`<time class="msg-done-time mono" title="完成于 ${fmtFullTime(doneAt)}">完成于 ${navClock(doneAt)}</time>`);
    const summary=[];
    if(Number.isFinite(sm.first_body_ms))summary.push(`首字 ${(sm.first_body_ms/1000).toFixed(1)} 秒`);
    if(Number.isFinite(sm.estimated_body_tps))summary.push(`≈${sm.estimated_body_tps.toFixed(1)} tok/s`);
    if(toolCount)summary.push(`工具 ${toolCount} 次`);
    if(!live && msg.duration_ms>0)summary.push(`总耗时 ${(msg.duration_ms/1000).toFixed(1)} 秒`);
    const execution=hasUsage||positive(msg.duration_ms)>0||toolCount>0?details('timeline_exec','is-exec-timeline','⏱ 执行时间线',()=>renderTurnTimeline(sm,msg)):'';
    const trace=`<div class="trace-block ${timeline||stepsCard?'':'is-only-thinking'}">${stepsCard}${timeline}${stages}${execution}</div>`;
    const folded=msg.status==='done' && Boolean(stages||thinking||timeline||stepsCard||execution);
    const receipts=renderReceipts(msg);
    const footer=folded?details('report','turn-report',summary.join(' · ')||'阶段汇报',()=>trace):`<small class="asst-telemetry mono">${summary.join(' · ')}</small>`;
    return `<article class="turn-assistant" data-msg-id="${key}" data-msg-idx="${index}" data-msg-source="${engine}"><div>${msg.handoff_from?`<div class="handoff-divider"><span>⇄ 已接力 ${escapeHtml(msg.handoff_from)} 上下文</span></div>`:''}</div><div class="asst-head"><span class="asst-engine"><span class="asst-avatar">${iconForEngine(msg.engine)}</span>${engine}</span><small class="asst-telemetry mono">${info.join(' · ')}</small></div>${receipts}${subagentCards(roots)}${thinking}${folded?'':trace}<div class="md-prose" data-prose-idx="${index}">${proseHtml??renderMarkdown(body,msg.id)}</div><div>${!body && !thinking && msg.status==='streaming'?`<div class="pulse-wait"><i class="pulse-orb"></i>${engine} 思考/连接中 · <time>${elapsed}</time></div>`:''}</div><div>${msg.error_text?renderErrorCard(msg, cloud, action, index):''}${msg.status==='interrupted'?`<div class="msg-interrupted">历史记录 · 此轮未完成 ${cloud&&index===state.messages.length-1?'<button type="button" class="turn-act-btn is-resume-btn" data-resume-interrupted="">↻ 接着继续</button>':''}</div>`:''}</div>${footer}<div class="turn-actions">${approve?`<button class="turn-act-btn is-approve-plan" data-approve-plan="${index}">✓ 批准方案并执行</button>`:''}${fork}${completed?`<button class="turn-act-btn" data-learn="${index}">沉淀经验</button>`:''}${body?action('copy-msg','复制全文')+action('quote-msg','引用'):''}${cloud&&msg.status!=='streaming'?action('regen','↻ 重新生成'):''}${doneAt?`<time class="msg-done-hover mono" title="完成于 ${fmtFullTime(doneAt)}">${fmtDoneClock(doneAt)}</time>`:''}</div></article>`;
  }

  const traceRequests=new Map();
  async function readTrace(msg){
    const path=historyPath(),url=path+'/messages/'+encodeURIComponent(msg.id)+'/trace';
    if(!traceRequests.has(url))traceRequests.set(url,apiFetch(url,{silent:true}).finally(()=>traceRequests.delete(url)));
    try{
      const data=await traceRequests.get(url);
      Object.assign(msg,{thinking:data.thinking,tool_events:data.tool_events,stage_metrics:data.stage_metrics,trace_deferred:false});
      if(data.subagent_runs)msg.subagent_runs=data.subagent_runs;
      stageCache.delete(msg);
    }catch(error){if(historyPath()===path && state.messages.includes(msg)){
      showToast(error.message);for(const key of ['think','tools','stages','report','timeline_exec'])state.traceOpenOverrides.set(`${state.activePcSessionId||state.activeThreadId}_${msg.id}:${key}`,false);
    }}
    const index=state.messages.indexOf(msg),card=cards.get(msg.id);
    if(historyPath()===path && index>=0 && card){card.sig=null;updateCard(msg,index);}
  }
  let deferredSelection=false;
  function selectionProtects(node) {
    const selection=window.getSelection();
    if(!node || !selection?.rangeCount || selection.isCollapsed || !selection.getRangeAt(0).intersectsNode(node))return false;
    deferredSelection=true;return true;
  }
  function morph(node, next) {
    if (!node || node.nodeName !== next.nodeName) { if(!selectionProtects(node))node?.replaceWith(next);return; }
    if (node.nodeType === Node.TEXT_NODE) {
      if (next.data.startsWith(node.data)) node.appendData(next.data.slice(node.length));
      else if (node.data !== next.data && !selectionProtects(node)) node.replaceData(0,node.length,next.data);
      return;
    }
    if (node.isEqualNode(next)) return;
    if(next.matches('.math-tex') && node.dataset.tex===next.dataset.tex && node.dataset.display===next.dataset.display && node.querySelector('.katex'))return;
    if(next.matches('.mermaid-stage') && node.dataset.mermaidSrc===next.dataset.mermaidSrc && node.querySelector('svg'))return;
    const traceFollow=node.classList.contains('trace-content') && node.scrollHeight-node.scrollTop-node.clientHeight<28;
    for (const attr of [...node.attributes]) if (!next.hasAttribute(attr.name)) node.removeAttribute(attr.name);
    for (const attr of next.attributes) if (node.getAttribute(attr.name)!==attr.value) node.setAttribute(attr.name,attr.value);
    const children = [...next.childNodes];
    children.forEach((child,index) => node.childNodes[index]?morph(node.childNodes[index],child):node.append(child));
    while (node.childNodes.length>children.length){if(selectionProtects(node.lastChild))break;node.lastChild.remove();}
    if(traceFollow)node.scrollTop=node.scrollHeight;
  }
  // 构造流式阶段轻量元数据指纹，避免每次对大体积 tool_events/thinking 做全量 JSON.stringify 或被纯遥测更新击穿增量快路径。
  function streamCardMeta(msg, parsed, last, index) {
    const tools = msg.tool_events || [], tailTool = tools.at(-1);
    const toolSig = tools.length ? `${tools.length}:${tailTool?.status || ''}:${String(tailTool?.output || '').length}:${String(tailTool?.detail || '').length}` : '0';
    const thinkSig = parsed.thinking ? `${parsed.thinking.length}:${parsed.thinking.slice(-24)}` : '0';
    const runSig = (msg.subagent_runs || []).map(run => {
      const status=visualRunStatus(run);
      const elapsed=(status==='running'||status==='queued')?Math.floor(positive(run.duration_ms)/1000):null;
      return [run.id, run.model, status, run.tool_count, run.child_count, run.round_index, run.task_kind, queuedRunHint(run,status), elapsed];
    });
    const instSig = (msg.instructions || []).map(i => `${i.id}:${i.status}`).join(',');
    return JSON.stringify([
      msg.id, msg.engine, msg.model, msg.exit_id, msg.exit_ip, msg.handoff_from, msg.error_text,
      thinkSig, toolSig, runSig, instSig, Boolean(parsed.content), Boolean(parsed.content.trim()),
      state.permissionMode, last, index, state.activePcSessionId, state.activeThreadId
    ]);
  }
  function updateStreamingHeadTelemetry(node, msg) {
    const tel = node?.querySelector?.('.asst-head .asst-telemetry');
    if (!tel) return;
    const sm = ensureStageMetrics(msg);
    const hasUsage = Boolean(msg.content || msg.thinking || msg.tool_events?.length || sm.total_tokens || sm.cost_usd);
    const info = [fmtMsgTime(msg.created_at), msg.model, state.exits.find(exit => exit.id === msg.exit_id)?.short_name, hasUsage ? `${fmtTokens(sm.total_tokens)} tok` : '', hasUsage && sm.cost_known ? '≈ ' + fmtUsd(sm.cost_usd) : ''].filter(Boolean).map(escapeHtml);
    const elapsed = fmtDuration(msg.created_at ? Date.now() - msg.created_at * 1000 : msg.duration_ms);
    info.push(`<span class="live-timer" data-msg-live-elapsed="${positive(msg.created_at) || ''}">${elapsed}</span>`);
    const nextHtml = info.join(' · ');
    if (tel._telHtml !== nextHtml) { tel.innerHTML = nextHtml; tel._telHtml = nextHtml; }
  }
  function updateCard(msg,index) {
    const prev=cards.get(msg.id), sig=msg;
    if(msg.status!=='streaming')cancelTurn(msg);
    if (prev?.cardMode===state.permissionMode && prev.last===(index===state.messages.length-1) && prev?.sig===sig && prev.status===msg.status && prev.index===index && msg.status!=='streaming' && !String(msg.id).startsWith('tmp')) return;
    const last=index===state.messages.length-1;
    let parts,meta,body;
    if(msg.role==='assistant' && msg.status==='streaming'){
      const parsed=extractInlineThink(msg.content,msg.thinking);
      body=parsed.content;
      meta=streamCardMeta(msg,parsed,last,index);
      const fast=prev?.sig && prev.meta===meta && body.length>=prev.body.length && body.startsWith(prev.body) && !selectionProtects(prev.node);
      parts=streamParts(body,msg.id,fast?prev.parts:null);
      if(fast){
        if (body.length > prev.body.length) {
          const prose=prev.node.querySelector('[data-prose-idx]'), fresh=document.createElement('template');
          fresh.innerHTML=parts.added;
          const promoted=fresh.content.childNodes.length;
          const tail=document.createElement('template');tail.innerHTML=parts.tail;fresh.content.append(tail.content);
          let offset=prev.stableNodes;
          for(const child of [...fresh.content.childNodes]){if(prose.childNodes[offset])morph(prose.childNodes[offset],child);else prose.append(child);offset++;}
          while(prose.childNodes.length>offset)prose.lastChild.remove();
          Object.assign(prev,{body,parts,stableNodes:prev.stableNodes+promoted});
        }
        updateStreamingHeadTelemetry(prev.node, msg);
        return;
      }
    }
    const template=document.createElement('template'); template.innerHTML=renderCard(msg,index,parts?parts.stable+parts.tail:undefined);
    const next=template.content.firstElementChild, node=prev?.node||next;
    if (prev) morph(node,next); else {const nextCard=cards.get(state.messages[index+1]?.id);if(nextCard)nextCard.node.before(node);else $('chatStream').append(node);}
    cards.set(msg.id,{node,index,cardMode:state.permissionMode,last:index===state.messages.length-1,status:msg.status,sig:deferredSelection?null:sig,since:prev?.since||performance.now()});
    if(parts){template.innerHTML=parts.stable;Object.assign(cards.get(msg.id),{meta,body,parts,stableNodes:template.content.childNodes.length});}
    if(msg.status!=='streaming')enhanceRichContent(node);
  }
  const compactMode=event=>event.mode==='native'?'工具原生压缩':'网页本地摘录';
  const compactTime=event=>new Date(Number(event.created_at)*1000).toLocaleString();
  const compactElapsed=meta=>Math.max(0,Math.floor(Date.now()/1000-meta.started_at))+' 秒';
  function dividerHtml(event){
    const detail=[event.summary,event.reason].filter(Boolean).map(escapeHtml).join('\n\n');
    return `<strong>上下文已压缩</strong> <span class="compact-mode">${compactMode(event)}</span> · ${escapeHtml(agentName(event.engine)||'—')} · ${fmtDuration(event.duration_ms)} · ${compactTime(event)}${detail?`<details><summary>查看压缩说明</summary><div>${detail}</div></details>`:''}`;
  }
  function layoutCompactCards(stream,events,meta,opened){
    const ids=events.length?[...cards.keys()].filter(id=>Number.isFinite(id)).sort((a,b)=>a-b):[];
    let tail=null;
    for(const event of [...events].reverse()){
      let anchor=cards.get(event.after_msg_id)?.node;
      if(event.after_msg_id&&!anchor){
        if(event.after_msg_id<ids[0])continue;
        if(event.after_msg_id<ids.at(-1))anchor=cards.get(ids.findLast(id=>id<event.after_msg_id))?.node;
      }
      const node=document.createElement('section');node.className='compact-divider';node.dataset.compactId=event.id;node.innerHTML=dividerHtml(event);
      if(opened.has(String(event.id))&&node.querySelector('details'))node.querySelector('details').open=true;
      if(anchor)anchor.after(node);else if(event.after_msg_id){if(tail)tail.before(node);else stream.append(node);tail=node;}else stream.prepend(node);
    }
    if(meta){const node=document.createElement('section');node.className='compact-pending';node.innerHTML=`<i class="spin-ring"></i> <strong>正在压缩上下文</strong> · ${escapeHtml(agentName(meta.engine)||'—')} · ${escapeHtml(meta.phase||'正在准备压缩')} · <span data-compact-clock>${compactElapsed(meta)}</span> <button type="button" data-stop-compact>停止压缩</button>`;stream.append(node);}
  }
  function renderStream() {
    scheduleMsgNav(true);
    renderedVersion=null;
    refreshOverview();
    const stream=$('chatStream'); stream.classList.toggle('is-hide-thinking',Boolean(state.uiPrefs.hide_thinking));
    const events=state.activeThreadId?state.compactEvents:[], meta=state.compactingThreads.get(state.activeThreadId),opened=new Set();
    for(const node of stream.querySelectorAll('.compact-divider,.compact-pending')){if(node.querySelector('details[open]'))opened.add(node.dataset.compactId);node.remove();}
    $('mainStage').classList.toggle('is-empty',!state.messages.length&&!events.length&&!meta);
    syncNativeKeepAwake(isConversationRunning()); syncComposerActions(); renderQueueTray();
    stream.querySelector('.chat-skeleton')?.remove();
    const ids=new Set(state.messages.map(msg=>msg.id));
    for(const [id,card] of cards) if(!ids.has(id)){card.node.remove();cards.delete(id);}
    const list=state.messages;
    if(list.length<=6 || cards.size || events.length || meta){list.forEach(updateCard);if(list.some((m,i)=>cards.get(m.id).node!==stream.children[i]))for(const m of list)stream.append(cards.get(m.id).node);layoutCompactCards(stream,events,meta,opened);return;}
    let end=list.length-6;for(let i=end;i<list.length;i++)updateCard(list[i],i);scrollBottom(true);
    const later=fn=>(window.requestIdleCallback?window.requestIdleCallback(fn,{timeout:120}):setTimeout(fn,16));
    const prepend=()=>{
      if(state.messages!==list || end<=0 || cards.size===list.length)return;
      const sc=$('chatScroll'),anchor=stream.firstElementChild,top=anchor?.getBoundingClientRect().top;
      const start=Math.max(0,end-8),frag=document.createDocumentFragment();
      for(let i=start;i<end;i++){updateCard(list[i],i);frag.append(cards.get(list[i].id).node);}
      stream.prepend(frag);if(anchor)sc.scrollTop+=anchor.getBoundingClientRect().top-top;
      end=start;if(end)later(prepend);else scheduleMsgNav(true);
    };later(prepend);
  }
  const STREAM_RENDER_INTERVAL_MS=100,pendingTurns=new Map();
  function cancelTurn(msg){clearTimeout(pendingTurns.get(msg.id));pendingTurns.delete(msg.id);}
  function scheduleTurn(msg,flush=false) {
    if(msg.status!=='streaming')scheduleMsgNav(true);
    const paint=()=>{pendingTurns.delete(msg.id);const index=state.messages.indexOf(msg);if(index>=0){updateCard(msg,index);scrollBottom();}};
    if(flush || msg.status!=='streaming'){cancelTurn(msg);paint();}
    else if(!pendingTurns.has(msg.id))pendingTurns.set(msg.id,setTimeout(paint,STREAM_RENDER_INTERVAL_MS));
  }
  function scrollBottom(force=false) {
    if(force) follow=true;
    if(follow) {const sc=$('chatScroll');sc.scrollTop=sc.scrollHeight; $('backBottom').hidden=true;}
  }

  const subagentLabels = {codex:'Codex', claude:'Claude', agy:'AGY', droid:'Droid', kimi:'Kimi', glm:'GLM', muse:'Muse', pi:'Pi', openclaw:'OpenClaw'};
  const modeLabels = {auto:'全能 Agent', plan:'只读规划', delegate:'主审子做'};

  let modeMenu = null;
  const nativeAccountCatalogs = new Map();
  function gatewayAccountCatalog(engine,account){
    const binding=gatewayAccountBinding(engine,account);
    if(!binding)return null;
    const provider=state.customProviders.find(row=>row.id===binding.provider_id);
    const preferred=binding.model || provider?.default_model || provider?.models?.[0] || binding.models?.[0] || '';
    const ids=[...new Set([preferred,...(provider?.models?.length?provider.models:binding.models||[])].filter(Boolean))];
    const cliId=(id,index)=>engine==='droid'?'custom:TailAI-Gateway-'+index:engine==='pi'?'tailai_gateway/'+id:id;
    return {default_model:preferred?cliId(preferred,0):'',preset_models:ids.map((id,index)=>({
      id:cliId(id,index),label:id,tag:id===preferred&&ids.length>1?'默认':''
    }))};
  }
  function subagentAccountSpec(engine,account){
    const spec=state.engines.find(row=>row.id===engine) || {id:engine};
    const gateway=gatewayAccountCatalog(engine,account);
    if(gateway)return {...spec,...gateway};
    if(!spec.gateway_binding && !gatewayAccountBinding(engine,engineGroup(engine).active))return spec;
    const native=nativeAccountCatalogs.get(engine);
    return native || {...spec,default_model:'',preset_models:[]};
  }
  function subagentSelection(engine, requestedAccount){
    const prefs=state.uiPrefs, saved=prefs.subagent_models?.[engine], isDefault=engine===prefs.default_subagent;
    const group=engineGroup(engine), storedAccount=saved?.account || (isDefault&&prefs.default_subagent_account) || '';
    const account=[requestedAccount,storedAccount,group.active].find(value=>group.items.some(item=>item.id===value)) || 'default';
    const spec=subagentAccountSpec(engine,account);
    const keepChoice=account===(storedAccount || group.active);
    const savedModel=keepChoice?(saved?.model || (isDefault&&prefs.default_subagent_model) || ''):'';
    const binding=gatewayAccountBinding(engine,account);
    const match=binding && spec.preset_models?.find(row=>row.id===savedModel || row.label===savedModel);
    const model=binding ? match?.id || spec.default_model || '' : savedModel || spec.default_model || '';
    const effort=keepChoice && (!binding || !!match) ? saved?.effort || (isDefault&&prefs.default_subagent_effort) || '' : '';
    return {account,spec,model,effort};
  }
  function subagentOptions() {
    const prefs=state.uiPrefs, legacy=isLegacyProvider(state.defaultSubagent);
    const target=legacy&&legacyCliTarget(state.defaultSubagent);
    const id=legacy ? target?.engine || restoreCliChoice(state.defaultSubagent).engine : state.defaultSubagent;
    const {account,model,effort}=subagentSelection(id,target?.account);
    const ecoTarget=isLegacyProvider(prefs.eco_subagent)&&legacyCliTarget(prefs.eco_subagent);
    return {eco_subagent:ecoTarget?.engine || (isLegacyProvider(prefs.eco_subagent)?'':prefs.eco_subagent),
      eco_subagent_model:prefs.eco_subagent_model,eco_subagent_effort:prefs.eco_subagent_effort,
      eco_subagent_account:ecoTarget?.account || prefs.eco_subagent_account,
      subagent_auto_route:prefs.subagent_auto_route,subagent_escalate_effort:prefs.subagent_escalate_effort,
      default_subagent:id,default_subagent_model:model,default_subagent_effort:effort,default_subagent_account:account,
      delegate_review_rounds:prefs.delegate_review_rounds || 2,default_subagent_timeout:prefs.default_subagent_timeout || 360};
  }
  function agentName(id){
    return id==='codex'?'Codex':subagentLabels[id] || state.engines.find(item=>item.id===id)?.name ||
      harnessRows?.find(item=>item.id===id)?.name || (isLegacyProvider(id)?legacyProviderName(id):id);
  }
  function subagentDisplay(id,account){
    return [agentName(id),accountName(id,account)];
  }
  function displayedDepth(id,model,effort){return depthName(effort || (id==='agy' && model?.match(depthSuffix)?.[1]));}
  function reviewRounds(value){return /^-?\d+$/.test(String(value))?Math.max(1,Math.min(3,Number(value))):2;}
  function syncModeChip() {
    const mode=state.permissionMode, chip=$('modeChipBtn');
    const {default_subagent:id,default_subagent_account:account,default_subagent_model:model,default_subagent_effort:effort,
      default_subagent_timeout:timeout,delegate_review_rounds:rounds}=subagentOptions();
    const depth=displayedDepth(id,model,effort);
    const parts=[...subagentDisplay(id,account),model||'默认模型',depth||'默认'];
    chip.classList.toggle('is-plan-mode',mode==='plan');chip.classList.toggle('is-delegate-mode',mode==='delegate');
    $('modeChipText').textContent=mode==='delegate'?parts.join(' · '):mode==='plan'?'只读规划':'全能';
    chip.title=`${modeLabels[mode]} · ${parts.join(' · ')} · 超时 ${timeout} 秒 · 打回上限 ${rounds} 轮`;
  }
  function setPermissionMode(mode,silent=false){
    if(!Object.hasOwn(modeLabels,mode))return;
    state.permissionMode=mode;rememberModelChoice();syncControlsUI();renderStream();
    if(!silent)showToast(`已选择${modeLabels[mode]}${mode==='delegate'?' · '+agentName(subagentOptions().default_subagent):''}`);
  }
  function replaceEngines(engines){
    for(const spec of engines.filter(isNativeCli)){
      if(!spec.gateway_binding && !gatewayAccountBinding(spec.id,engineGroup(spec.id).active))nativeAccountCatalogs.set(spec.id,spec);
    }
    state.engines=engines;harnessRequest=null;harnessRows=null;mentionKey='';mentionVersion++;
    if(modeMenu){modeMenu.rows=null;renderModePopover();loadModeHarnesses(modeMenu);}
  }
  function loadModeHarnesses(menu){
    const request=requestHarnesses();
    request.then(rows=>{if(modeMenu===menu && request===harnessRequest && rows.length){menu.rows=rows;renderModePopover();}});
  }
  function requestHarnesses(){
    if(!harnessRequest){
      const request=apiFetch('/api/subagents/harnesses',{silent:true}).then(data=>{
        const rows=data.harnesses||[];if(request===harnessRequest)harnessRows=rows;return rows;
      }).catch(()=>{if(request===harnessRequest)harnessRequest=null;return [];});
      harnessRequest=request;
    }
    return harnessRequest;
  }
  function blurPopoverChip(){
    const active=document.activeElement;
    if(active?.matches?.('#contextChipBtn, #speedChip, #modeChipBtn'))active.blur();
  }
  function closeModePopover(){
    if(!modeMenu)return;
    modeMenu=null;blurPopoverChip();$('modePopover').hidden=true;$('modeChipBtn').setAttribute('aria-expanded','false');
  }
  function positionModePopover(){
    if(modeMenu){const rect=$('modeChipBtn').getBoundingClientRect();placeComposerPopover($('modePopover'),rect,rect,innerWidth<=640);}
  }
  function commitSubagent(id,model,effort,account=subagentOptions().default_subagent_account){
    state.defaultSubagent=id;saveUiPrefs({default_subagent:id,default_subagent_model:model,default_subagent_effort:effort,
      default_subagent_account:account,subagent_models:{...state.uiPrefs.subagent_models,[id]:{model,effort,account}}});
    syncModeChip();renderModePopover();
  }
  function renderModePopover(){
    if(!modeMenu)return;
    const pop=$('modePopover'),mode=state.permissionMode;
    const {default_subagent:id,default_subagent_account:account,default_subagent_model:model,default_subagent_effort:effort,
      default_subagent_timeout:timeout,delegate_review_rounds:rounds}=subagentOptions();
    const spec=subagentAccountSpec(id,account);
    const models=[...(spec.preset_models||[])];if(!models.some(item=>item.id===model))models.unshift({id:model,label:model||'默认模型'});
    const groups=groupEngineModels(id,models,spec),group=groups.find(item=>item.id===model||item.options.some(opt=>opt.id===model));
    const activeLevel=displayedDepth(id,model,effort),status=new Map((modeMenu.rows||[]).filter(isNativeCli).map(row=>[row.id,row]));
    const merged=new Map(status);
    for(const engine of nativeCliEngines()){const row=status.get(engine.id);merged.set(engine.id,{...row,...engine,
      installed:row?.installed??engine.installed,logged_in:Boolean(row?.logged_in||engine.logged_in)});}
    const rows=[...merged.values()];
    const ready=item=>item.logged_in && item.installed!==false;
    const visible=rows.filter(item=>modeMenu.all||item.id===id||state.uiPrefs.show_unauth_engines||ready(item));
    const hiddenCount=rows.length-visible.length;
    const selected=rows.find(item=>item.id===id)||spec,exit=state.exits.find(item=>item.id===(selected.default_exit||spec.default_exit));
    const accounts=renderCliAccountChoices(id,account,'subagent-account');
    const btn=(key,value,text,on)=>`<button type="button" data-${key}="${escapeHtml(String(value))}" aria-pressed="${!!on}">${text}</button>`;
    const summary=(label,value)=>`<div><span>${label}</span><b title="${escapeHtml(value)}">${escapeHtml(value)}</b></div>`;
    const descriptions={auto:'当前主模型直接读写工作区并执行命令',plan:'仅分析与输出方案，所有写入操作与子代理均锁定只读',delegate:'主对话负责方案与只读审查，编码与验证委派给下方默认子代理执行'};
    const prefs=state.uiPrefs,ecoOpen=pop.querySelector('.mode-eco-box')?.open;
    const previous=pop.querySelector('.mode-subagents');
    const subagentsOpen=modeMenu.renderedMode===mode && previous ? previous.open : mode!=='auto';
    const toggle=(key,label)=>btn('toggle-pref',key,(prefs[key]?'✓ ':'')+label,prefs[key]);
    const scroll=pop.scrollTop;
    modeMenu.renderedMode=mode;modeMenu.groups=groups;modeMenu.group=group;
    const markup=`<header><strong>执行模式</strong><small class="mode-badge is-${mode}">${modeLabels[mode]}</small></header><div class="mode-segments">${Object.entries(modeLabels).map(([key,title])=>btn('mode',key,title,key===mode)).join('')}</div><p>${descriptions[mode]}</p>
      <div class="mode-summary">${summary(mode==='delegate'?'主审对话':'当前主模型',[state.selectedModel||agentName(state.selectedEngine),displayedDepth(state.selectedEngine,state.selectedModel,state.selectedEffort)||'默认'].join(' · '))}${summary('执行子代理',[...subagentDisplay(id,account),model||'默认模型',activeLevel||'默认'].join(' · '))}</div>
      <details class="mode-subagents" style="min-width:0"${subagentsOpen?' open':''}><summary style="cursor:pointer"><strong>默认执行子代理</strong></summary>
      <div style="display:grid;grid-template-columns:minmax(0,1fr);gap:10px;margin-top:8px"><div class="model-tabs">${visible.map(item=>btn('harness',item.id,`<i class="live-dot ${ready(item)?'is-ok':'is-warn'}"></i>${escapeHtml(agentName(item.id))}`,item.id===id)).join('')}</div>
      ${accounts}
      ${!ready(selected) && !gatewayAccountBinding(id,account)?'<p>尚未授权或配置密钥 <button type="button" data-settings="auth">去授权</button></p>':''}
      ${groups.length>8?'<input class="clean-input" data-filter aria-label="搜索子代理模型" placeholder="搜索模型">':''}<div class="mode-models">${groups.map((item,index)=>btn('model',index,`<span>${escapeHtml(item.label)} ${[item.tag,item.rate].filter(Boolean).map(text=>`<small>${escapeHtml(text)}</small>`).join(' ')}</span><b>${item===group?'✓':''}</b>`,item===group)).join('')}</div>
      <details class="mode-manual"><summary>手动输入模型 ID</summary><form><input class="clean-input" name="model" maxlength="160" required placeholder="例如 gpt-5.4 / gemini-2.5-pro" aria-label="模型 ID"><button type="submit">使用</button></form></details>
      <header><strong>思考深度</strong><small>${activeLevel==='XHigh'?'Extra High':activeLevel||'默认'}</small></header>${group?.options.some(opt=>opt.level)?`<div class="mode-efforts">${group.options.map((opt,index)=>btn('level',index,depthName(opt.level)||'默认',group.grouped?opt.id===model:opt.level===effort)).join('')}</div>`:'<p>该模型固定深度</p>'}
      <div class="mode-runtime"><strong>单次超时</strong><div class="mode-timeout-group">${[180,360,600,900].map(sec=>btn('timeout',sec,sec/60+'m',timeout===sec)).join('')}</div></div>
      <div class="mode-runtime"><strong>打回上限</strong><div class="mode-timeout-group">${[1,2,3].map(n=>btn('review-rounds',n,n+' 轮',rounds===n)).join('')}</div></div>
      <details class="mode-manual mode-eco-box"${ecoOpen?' open':''}><summary>智能分流与返工升档</summary>
        <div class="mode-efforts">${toggle('subagent_escalate_effort','打回自动升档')}${toggle('subagent_auto_route','轻量与满额分流')}</div>
        <p>打回续跑时提升一档思考深度；机械任务或主力配额用量 ≥90% 时自动分流。</p>
        <strong>轻量 / 兜底子代理</strong><div class="mode-efforts">${btn('eco-harness','','不启用',!prefs.eco_subagent)}${visible.filter(ready).map(item=>btn('eco-harness',item.id,escapeHtml(agentName(item.id)),item.id===prefs.eco_subagent)).join('')}</div></details>
      <dl class="mode-meta"><div class="mode-meta-row"><dt>子代理出口</dt><dd>${escapeHtml(exit?.name||selected.default_exit||'待确认')}</dd></div><div class="mode-meta-row"><dt>安全边界</dt><dd>最多嵌套 2 层 · 强制客观审查 · 规划锁继承</dd></div></dl>
      <footer>${hiddenCount?`<span>已隐藏 ${hiddenCount} 个未登录项</span> <button type="button" data-all>临时展开</button><button type="button" data-settings="auth">去授权</button>`:'<span></span><button type="button" data-settings="auth">管理模型与账号 →</button>'}</footer></div></details>`;
    if(modeMenu.markup===markup)return;
    modeMenu.markup=markup;
    pop.innerHTML=markup;
    positionModePopover();
    pop.scrollTop=scroll;
    // 重绘只滚动标签栏与模型列表自身，选中项可见但不牵动外层浮层位置。
    const tabs=pop.querySelector('.model-tabs'),activeTab=tabs?.querySelector('[data-harness][aria-pressed="true"]');
    if(tabs&&activeTab&&activeTab.offsetParent){
      const box=tabs.getBoundingClientRect(),item=activeTab.getBoundingClientRect();
      if(item.top<box.top)tabs.scrollTop-=box.top-item.top;
      else if(item.bottom>box.bottom)tabs.scrollTop+=item.bottom-box.bottom;
    }
    if(subagentsOpen&&!document.activeElement?.matches('[data-filter]')){
      const list=pop.querySelector('.mode-models'),activeModel=list?.querySelector('[data-model][aria-pressed="true"]');
      if(list&&activeModel&&activeModel.offsetParent){
        const box=list.getBoundingClientRect(),item=activeModel.getBoundingClientRect();
        if(item.top<box.top)list.scrollTop-=box.top-item.top;
        else if(item.bottom>box.bottom)list.scrollTop+=item.bottom-box.bottom;
      }
    }
  }
  function toggleModePopover(){
    closeMeter();
    if(modeMenu)return closeModePopover();
    closeModelMenu();nativeHaptic();const menu=modeMenu={all:false,rows:harnessRows};$('modePopover').hidden=false;$('modeChipBtn').setAttribute('aria-expanded','true');renderModePopover();
    $('modePopover').querySelector('[data-mode][aria-pressed="true"]')?.focus();
    loadModeHarnesses(menu);
  }
  function bindModePopover(){
    const pop=$('modePopover'),chip=$('modeChipBtn');chip.addEventListener('click',toggleModePopover);
    pop.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button||!modeMenu)return;
      const data=button.dataset,id=subagentOptions().default_subagent;
      if(data.mode){setPermissionMode(data.mode,true);renderModePopover();pop.querySelector('[data-mode][aria-pressed="true"]')?.focus();}
      else if(data.harness || data.subagentAccount){
        const engine=data.harness||id, choice=subagentSelection(engine,data.subagentAccount);
        commitSubagent(engine,choice.model,choice.effort,choice.account);
        pop.querySelector(data.subagentAccount?'[data-subagent-account][aria-pressed="true"]':'[data-harness][aria-pressed="true"]')?.focus({preventScroll:true});
      }
      else if(data.model!==undefined){const group=modeMenu.groups[Number(data.model)],level=subagentOptions().default_subagent_effort;commitSubagent(id,group.id,!group.grouped&&group.options.some(opt=>opt.level===level)?level:'');}
      else if(data.level!==undefined){const group=modeMenu.group,opt=group.options[Number(data.level)];commitSubagent(id,opt.id,group.grouped?'':opt.level);}
      else if(['subagent_escalate_effort','subagent_auto_route'].includes(data.togglePref)){
        saveUiPrefs({[data.togglePref]:!state.uiPrefs[data.togglePref]});renderModePopover();
      }else if(data.ecoHarness!==undefined){
        const eco=data.ecoHarness, choice=eco?subagentSelection(eco):null;
        saveUiPrefs({eco_subagent:eco,eco_subagent_model:choice?.model||'',eco_subagent_effort:choice?.effort||'',
          eco_subagent_account:choice?.account||''});renderModePopover();
      }
      else if(data.reviewRounds){saveUiPrefs({delegate_review_rounds:Number(data.reviewRounds)});syncModeChip();renderModePopover();}
      else if(data.timeout){saveUiPrefs({default_subagent_timeout:Number(data.timeout)});syncModeChip();renderModePopover();}
      else if(data.all!==undefined){modeMenu.all=true;renderModePopover();}
      else if(data.settings){closeModePopover();openSettingsSheet(data.settings);}
    });
    pop.addEventListener('input',event=>{if(event.target.hasAttribute('data-filter'))pop.querySelectorAll('[data-model]').forEach(row=>{const group=modeMenu.groups[Number(row.dataset.model)];row.hidden=![group.label,group.id,...group.options.map(opt=>opt.id)].join(' ').toLowerCase().includes(event.target.value.trim().toLowerCase());});});
    pop.addEventListener('submit',event=>{event.preventDefault();const model=event.target.elements.model.value.trim();if(model)commitSubagent(subagentOptions().default_subagent,model,'');});
    document.addEventListener('pointerdown',event=>{if(modeMenu&&!pop.contains(event.target)&&!chip.contains(event.target))closeModePopover();});
    document.addEventListener('keydown',event=>{if(modeMenu&&event.key==='Escape'){event.stopImmediatePropagation();closeModePopover();}},true);
    window.addEventListener('resize',positionModePopover);
  }
  let sheetFocusReturn = null;
  function openSheet(title, html, wide = false) {
    closeMeter();
    if ($('sheetOverlay').hidden) sheetFocusReturn = document.activeElement;
    $('sheetTitle').textContent = title;
    $('sheetPanel').classList.toggle('is-settings', false);
    $('sheetPanel').classList.toggle('is-wide', Boolean(wide));
    $('sheetBody').innerHTML = html;
    $('sheetOverlay').hidden = false;
    requestAnimationFrame(() => {
      if (!$('sheetOverlay').hidden && !$('sheetPanel').contains(document.activeElement)) $('sheetCloseBtn')?.focus();
    });
  }

  function closeSheet() {
    const wasOpen = !$('sheetOverlay').hidden;
    $('sheetOverlay').hidden = true;
    $('sheetPanel').classList.toggle('is-wide', false);
    $('sheetPanel').classList.toggle('is-settings', false);
    if (wasOpen && sheetFocusReturn && sheetFocusReturn.isConnected) sheetFocusReturn.focus();
    sheetFocusReturn = null;
  }
