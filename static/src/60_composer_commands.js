  // 附件、队列、斜杠命令、差异审查与提交。
  let files = [];
  let sending = false;
  function clearFiles() { files = []; renderFiles(); }
  function renderFiles() {
    syncComposerActions();
    const box = $('attachmentList');
    box.replaceChildren();
    for (const f of files) {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'soft-btn';
      btn.textContent = `${f.name} ×`; btn.title = `移除 ${f.name}`;
      if(f.type.startsWith('image/')) {const img=new Image();img.src=previewUrl(f);img.className='file-preview';btn.prepend(img);}
      btn.onclick = () => { if (!sending) { releasePreview(f);files = files.filter(x => x !== f); renderFiles(); } };
      box.append(btn);
    }
  }
  function queueFiles(added) {
    if (sending) return;
    if (state.activePcSessionId) return showToast('附件目前仅支持云端会话');
    const next = files.concat(Array.from(added));
    if (next.length > 8 || next.reduce((n, f) => n + f.size, 0) > 8 * 1024 * 1024) return showToast('每条消息最多 8 个附件，合计不超过 8 MiB');
    files = next; renderFiles();
  }
  function encodeFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('无法读取附件：' + file.name));
      reader.onload = () => resolve({name: file.name, data: reader.result.split(',')[1]});
      reader.readAsDataURL(file);
    });
  }
  function isConversationRunning() {
    return Boolean(state.compactingThreads.has(state.activeThreadId)||state.activeThread?.compacting||state.activeThread?.running || state.activePcSession?.running || state.messages.some(message=>message.status==='streaming'));
  }

  function hasComposerDraft() {
    return Boolean($('promptInput')?.value?.trim() || files.length || state.quotes.length);
  }

  function newRequestId(){
    return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  }
  function runningAction(thread=state.activePcSessionId?null:state.activeThread){
    return state.turnControls && thread?.supports_steer && thread?.active_turn_id ? 'steer' : 'queue';
  }
  function syncComposerActions() {
    if(slashItems.length && !mentionKey) showSlashMenu(false);
    const running=isConversationRunning(), draft=hasComposerDraft();
    const pcCloudMode=Boolean(state.activePcSessionId && state.pcTargetMode!=='B');
    const send=$('sendBtn'), queue=$('queueBtn'), stop=$('stopBtn'), input=$('promptInput'), hint=$('turnHint');
    const native=!pcCloudMode && runningAction()==='steer', label=pcCloudMode?'转至云端发送':(native?'追加到当前轮':'排队发送');
    if(stop) stop.hidden=!running;
    if(queue) queue.hidden=!running || !draft || pcCloudMode;
    if(hint){hint.hidden=!running;hint.textContent=pcCloudMode?'本机正在运行 · 发送消息或点「立即转云端继续 (A)」将直接接管到云端':!state.turnControls?'运行中发送需要服务升级，草稿会保留':native?'Enter 追加到当前轮 · Tab 排队发送':'当前对话暂不支持同轮追加，将排队发送';}
    if(send){
      send.hidden=running && !draft;
      send.classList?.toggle('is-queue',running && !native && !pcCloudMode);
      send.title=running?label+' (Enter)':'发送消息 (Enter)';
      send.setAttribute?.('aria-label',running?label:'发送');
    }
    const icon=$('sendBtnIcon'); if(icon && icon.innerHTML!==ICONS.arrowUp) icon.innerHTML=ICONS.arrowUp;
    if(input) input.placeholder=running?(pcCloudMode?'输入补充指令并直接转云端继续…（Enter 发送）':`补充或修正指令…（Enter ${label}）`):state.activePcSession ?
      (state.pcTargetMode==='B'?`直接在本机 (${state.activePcSession.workspace_dir || '原目录'}) 运行 Agent 读写代码…`:'输入问题发送，或点上方「立即云端接力 (A)」直接转入云端…'):'输入任务或提问…（输入 / 查看命令）';
  }

  function currentQueue(){
    return (state.activePcSessionId ? state.activePcSession : state.activeThread)?.queued_turns || [];
  }
  function renderQueueTray(){
    const tray=$('queueTray'); if(!tray?.classList) return;
    const items=currentQueue(), running=isConversationRunning();
    const paused=!running || (state.activePcSessionId?state.activePcSession?.queue_paused:state.activeThread?.queue_paused);
    tray.hidden=!items.length;
    tray.innerHTML=!items.length?'':`<div class="queue-header"><strong>⏳ 待发队列 (${items.length})</strong><span class="${paused?'queue-paused':''}">${paused?'已暂停自动续发 · 可点「立即发送」或「编辑」':'已排队 · 本轮完成后逐条发送'}</span>${items.length>=2?'<button type="button" data-clear-queue="1">清空队列</button>':''}</div>`+items.map((item,index)=>{
      const id=escapeHtml(String(item.id));
      return `<div class="queue-row"><span>${index+1}</span><span class="queue-summary">${escapeHtml(item.text || '附件')}</span>${item.attachments?.length?`<span>📎 ${item.attachments.length}</span>`:''}<div class="queue-tools">${running?'':`<button type="button" data-promote-queue="${id}">立即发送</button>`}<button type="button" data-edit-queue="${id}">✎ 编辑</button><button type="button" data-del-queue="${id}" aria-label="删除待发项">✕</button></div></div>`;
    }).join('');
  }

  function applyQueueThread(thread){
    if(!thread) return;
    const index=state.threads.findIndex(item=>item.id===thread.id);
    if(index<0) state.threads.unshift(thread); else state.threads[index]=thread;
    if(thread.id===state.activeThreadId) state.activeThread=thread;
    renderThreads(new Set([thread.id])); renderQueueTray(); syncComposerActions();
  }
  function mergeTurn(result){
    // 新一轮助手消息上屏时，将此前残留的流式消息立即收敛为已停止或已完成，避免双流式脉冲闪烁
    if(result.assistant_message){
      const endedStatus = 'done';
      for(const item of state.messages){
        if(item.status==='streaming' && item.id!==result.assistant_message.id) item.status=endedStatus;
      }
    }
    for(const message of [result.user_message,result.assistant_message]){
      if(!message) continue;
      const existing=state.messages.find(item=>item.id===message.id);
      if(!existing) state.messages.push(message);
      else if(existing.status!=='streaming' || !existing.content) {Object.assign(existing,message);if(cards.has(existing.id))cards.get(existing.id).sig=null;}
    }
    renderStream(); scrollBottom(true);
  }

  async function queueAction(button){
    const data=button.dataset, id=data.promoteQueue ?? data.editQueue ?? data.delQueue;
    const item=currentQueue().find(entry=>String(entry.id)===id), epoch=navigation, origin=draftKey();
    if(!item && !data.clearQueue) return;
    if(state.activePcSessionId){
      const path=`/api/pc/sessions/${encodeURIComponent(state.activePcSessionId)}/queue`+(item?'/'+encodeURIComponent(id):'');
      const result=await apiFetch(path+(data.promoteQueue?'/promote':''),{method:data.promoteQueue?'POST':'DELETE'});
      if(epoch===navigation){Object.assign(state.activePcSession,result.session||result);if(data.promoteQueue)mergeTurn(result);}
    } else {
      const tid=state.activeThreadId, path=`/api/threads/${encodeURIComponent(tid)}/queue`+(item?'/'+encodeURIComponent(id):'');
      const result=data.promoteQueue ? await apiFetch(path+'/promote',{method:'POST'}) : await apiFetch(path,{method:'DELETE'});
      applyQueueThread(result.thread);
      if(epoch===navigation && data.promoteQueue){mergeTurn(result);connectThreadWs(tid);}
      if(data.editQueue && result.removed===false) return;
    }
    if(data.editQueue){
      if(epoch!==navigation){const draft=drafts.get(origin);storeDraft(origin,[draft?.text,item.text].filter(Boolean).join('\n'),draft?.attachments||[],draft?.quotes||[]);return;}
      const input=$('promptInput'); input.value=[input.value,item.text].filter(Boolean).join('\n');
      input.dispatchEvent(new Event('input')); input.focus?.();
      if(item.attachments?.length) showToast('文本已恢复，附件需重新选择');
    }
    renderQueueTray(); syncComposerActions();
  }

  async function stopActiveRun(){
    if(loadingConversation || !isConversationRunning()) return;
    if(sending && !(state.activeThread?.active_turn_id || state.activePcSession?.active_turn_id)){stopQueued=true;return;}
    const sid=state.activePcSessionId, id=sid || state.activeThreadId; if(!id) return;

    nativeHaptic();
    await apiFetch(`${sid?'/api/pc/sessions':'/api/threads'}/${encodeURIComponent(id)}/stop`,{method:'POST',body:JSON.stringify({turn_id:(sid?state.activePcSession:state.activeThread)?.active_turn_id})});
    renderQueueTray();
  }

  function sendOrStop() {
    const pcCloudMode = Boolean(state.activePcSessionId && state.pcTargetMode !== 'B');
    return submitComposer(!pcCloudMode && isConversationRunning() ? runningAction() : undefined);
  }

  function applyPcHandoffResult(pcsid, hoRes, opts = {}) {
    const pcRow = state.pcSessions.find((item) => item.id === pcsid);
    if (pcRow) {
      pcRow.imported_thread_id = hoRes.thread.id;
      pcRow.running = false;
    }
    detailCache.delete('/api/pc/sessions/' + encodeURIComponent(pcsid));
    detailCache.delete('/api/threads/' + encodeURIComponent(hoRes.thread.id));
    const cloudThread = Object.assign({}, hoRes.thread, { running: Boolean(hoRes.started || hoRes.thread.running) });
    state.threads = [cloudThread, ...state.threads.filter((x) => x.id !== cloudThread.id)];
    if (opts.epoch !== undefined && opts.epoch !== navigation) {
      renderThreads();
      if (opts.notify) showToast('云端接力已完成，可在云端会话列表查看');
      return;
    }
    closePcSessionWs();
    state.activePcSessionId = null;
    state.activePcSession = null;
    state.sideScope = 'cloud';
    state.activeThreadId = cloudThread.id;
    updateHistoryLocation(cloudThread.id);
    rememberOpen(cloudThread.id, false);
    state.activeThread = cloudThread;
    resetHistory();
    state.messages = hoRes.messages || [];
    state.compactEvents=hoRes.compact_events||[];state.compactionStatus=hoRes.compaction_status??null;
    if (opts.carryDraft) {
      storeDraft(opts.origin, '', [], []);
      const ta = $('promptInput');
      if (ta) { ta.value = opts.rawDraft || ''; ta.style.height = 'auto'; }
      state.quotes = opts.activeQuotes || [];
      storeDraft(cloudThread.id, opts.rawDraft || '', [], state.quotes);
      renderQuoteTray();
    }
    connectThreadWs(state.activeThreadId);
    renderThreads();
    renderStream();
    syncControlsUI();
    scrollBottom(true);
    if (opts.focusComposer && !cloudThread.running) {
      if (typeof matchMedia !== 'function' || !matchMedia('(pointer: coarse)').matches) $('promptInput')?.focus?.();
    }
    if (opts.notify) {
      if (opts.resumeError) showToast('已导入云端会话，但自动续跑失败：' + opts.resumeError, 4500);
      else if (opts.stopWarning) showToast(opts.stopWarning, 4200);
      else if (opts.action === 'took_over_running') showToast('已停止本机运行并转至云端继续执行');
      else if (opts.action === 'resumed_pending') showToast('已导入本机会话并在云端继续回复');
      else if (opts.action === 'imported') showToast('已导入并跳转至云端会话');
    }
  }

  async function handoffActivePcSession() {
    if (loadingConversation || sending || state.pcHandoffInFlight) return;
    if (!state.activePcSessionId || !state.activePcSession) return;
    const pcsid = state.activePcSessionId;
    const sess = state.activePcSession;
    const epoch = navigation;
    const origin = draftKey();
    const ta = $('promptInput');
    const rawDraft = ta ? ta.value : '';
    const activeQuotes = cloneQuotes(state.quotes);
    const wasRunning = Boolean(sess.running || state.messages.some((m) => m.status === 'streaming'));
    const activeTurnId = sess.active_turn_id;

    state.pcTargetMode = 'A';
    state.pcHandoffInFlight = true;
    rememberModelChoice(false);
    syncControlsUI();

    try {
      const hoRes = await apiFetch(`/api/pc/sessions/${encodeURIComponent(pcsid)}/handoff`, {
        method: 'POST',
        body: JSON.stringify({
          text: '',
          resume_pending: true,
          takeover_running: true,
          engine: state.selectedEngine,
          model: state.selectedModel,
          effort: state.selectedEffort,
          exit_id: state.selectedExit,
          permission_mode: state.permissionMode,
          ...subagentOptions(),
          workspace_dir: state.workspaceDir
        })
      });

      let action = hoRes.handoff_action || 'imported';
      let stopWarning = hoRes.stop_warning || '';
      let resumeError = '';

      // 兼容尚未重启加载新版 handoff 的旧后端：由前端补齐停止本机 + 末尾未回复/运行中续跑
      if (!hoRes.handoff_handled_takeover) {
        if (wasRunning) {
          try {
            await apiFetch(`/api/pc/sessions/${encodeURIComponent(pcsid)}/stop`, {
              method: 'POST',
              silent: true,
              body: JSON.stringify(activeTurnId != null ? { turn_id: activeTurnId } : {})
            });
          } catch (_) {
            stopWarning = '本机未确认停止，已直接转至云端继续';
          }
        }
        if (!hoRes.started) {
          const importedMsgs = Array.isArray(hoRes.messages) ? hoRes.messages : [];
          let effectiveTail = null;
          let skippedEmptyAsst = false;
          for (let i = importedMsgs.length - 1; i >= 0; i--) {
            const m = importedMsgs[i];
            if (m.role !== 'assistant') { effectiveTail = m; break; }
            const hasBody = Boolean((m.content || '').trim());
            const hasTools = Boolean(Array.isArray(m.tool_events) && m.tool_events.length);
            const hasErr = Boolean((m.error_text || '').trim());
            if (!hasBody && !hasTools && !hasErr) {
              skippedEmptyAsst = true;
              continue;
            }
            effectiveTail = m;
            break;
          }
          const hasAnyUser = importedMsgs.some((m) => m.role === 'user' && (m.content || '').trim());
          try {
            if (effectiveTail && effectiveTail.role === 'user' && (effectiveTail.content || '').trim()) {
              const started = await apiFetch(
                `/api/threads/${encodeURIComponent(hoRes.thread.id)}/messages/${encodeURIComponent(effectiveTail.id)}/regenerate`,
                {
                  method: 'POST',
                  body: JSON.stringify({
                    engine: state.selectedEngine,
                    model: state.selectedModel,
                    effort: state.selectedEffort,
                    permission_mode: state.permissionMode,
                    ...subagentOptions()
                  })
                }
              );
              hoRes.started = started;
              if (started.thread) hoRes.thread = started.thread;
              const kept = importedMsgs.filter((m) => m.id <= effectiveTail.id);
              if (started.assistant_message) kept.push(started.assistant_message);
              hoRes.messages = kept;
              action = wasRunning ? 'took_over_running' : 'resumed_pending';
            } else if (
              effectiveTail && effectiveTail.role === 'assistant' && hasAnyUser && (
                wasRunning
                || skippedEmptyAsst
                || ['streaming', 'cancelled', 'interrupted'].includes(effectiveTail.status)
                || (!(effectiveTail.content || '').trim() && Array.isArray(effectiveTail.tool_events) && effectiveTail.tool_events.length)
              )
            ) {
              const started = await apiFetch(`/api/threads/${encodeURIComponent(hoRes.thread.id)}/send`, {
                method: 'POST',
                body: JSON.stringify({
                  text: '已从本机转至云端接力，请结合以上前序对话与已完成进展，直接继续完成用户的上一条未完任务。',
                  engine: state.selectedEngine,
                  model: state.selectedModel,
                  effort: state.selectedEffort,
                  exit_id: state.selectedExit,
                  permission_mode: state.permissionMode,
                  ...subagentOptions(),
                  workspace_dir: state.workspaceDir
                })
              });
              hoRes.started = started;
              if (started.thread) hoRes.thread = started.thread;
              const nextMsgs = importedMsgs.slice();
              if (started.user_message) nextMsgs.push(started.user_message);
              if (started.assistant_message) nextMsgs.push(started.assistant_message);
              hoRes.messages = nextMsgs;
              action = wasRunning ? 'took_over_running' : 'resumed_pending';
            }
          } catch (err) {
            resumeError = err.message || '请检查连接';
          }
        }
      }

      applyPcHandoffResult(pcsid, hoRes, {
        epoch,
        origin,
        rawDraft,
        activeQuotes,
        carryDraft: true,
        focusComposer: true,
        action,
        stopWarning,
        resumeError,
        notify: true
      });
    } catch (err) {
      showToast('云端接力失败：' + (err.message || '请检查连接'));
    } finally {
      state.pcHandoffInFlight = false;
      syncControlsUI();
    }
  }

  function openResumeList(){
    if(window.innerWidth<=860) toggleMobileSidebar(true);
    else $('appShell').classList.remove('sidebar-collapsed');
    const tab=$(state.sideScope==='pc'?'scopePcTab':'scopeCloudTab');
    tab?.focus();
  }

  async function updateThreadMeta(tid,patch){
    try {
      const result=await apiFetch(`/api/threads/${encodeURIComponent(tid)}`,{method:'PATCH',body:JSON.stringify(patch)});
      const row=state.threads.find(item=>item.id===tid);
      if(row) Object.assign(row,result.thread);
      renderThreads();
      if(state.activeThreadId===tid && state.activeThread){Object.assign(state.activeThread,result.thread);syncControlsUI();}
      return true;
    } catch(err){showToast(err.message);return false;}
  }

  function openRenameSheet(thread){
    if(!thread) return showToast('请在已有云端会话中使用 /rename');
    openSheet('重命名会话','<form id="renameForm" class="inline-form-row"><input class="clean-input" id="renameTitle" required maxlength="180" aria-label="会话标题"><button type="submit" class="solid-btn">保存</button></form>');
    const form=$('renameForm'), input=$('renameTitle');
    input.value=thread.title; input.focus(); input.select();
    form.onsubmit=async event=>{
      event.preventDefault();
      const title=input.value.trim();
      if(title && await updateThreadMeta(thread.id,{title}) && $('renameForm')===form) closeSheet();
    };
  }

  // 本机版本的命令参考快照，不包含用户技能；安装包条目也可能受账号、平台和功能开关限制。
  const slashCatalog = {
    "kimi": [
        "Kimi CLI 1.51.0",
        "init compact clear yolo afk plan add-dir export import exit help btw version model editor changelog feedback new title sessions task theme web vis upgrade mcp hooks undo fork quit h ? reset release-notes rename resume"
    ],
    "codex": [
        "Codex CLI 0.128.0",
        "model fast approvals permissions keymap experimental autoreview memories skills review rename new resume fork init compact plan goal collab agent side copy diff mention status debug-config title statusline theme mcp apps plugins logout quit exit feedback ps stop clean clear personality realtime settings subagents"
    ],
    "claude": [
        "Claude Code 2.1.333",
        "access add-dir advisor agents artifacts auto-mode-setup autocompact autofix-pr background branch brief btw bug cd clear cloud-plugins color compact config context copy daemon design-consent design-login design-revoke desktop diff effort exit export extra-usage fast feedback focus fork goal help hooks ide import init insights install install-github-app install-slack-app list-agents login logout mcp memory mobile model output-style passes pause-memory permissions plan plugin powerup privacy-settings pro-trial-expired project rate-limit-options recap reload-plugins reload-skills remote-control remote-env rename restart resume scroll-speed session setup-bedrock setup-vertex skill-doctor skills status stop subtask tasks team-onboarding teleport terminal-setup theme tui ultraplan ultrareview upgrade usage usage-credits use-case version voice web-setup wellbeing workflows"
    ],
    "droid": [
        "Factory Droid 1.24.0",
        "account agent-effectiveness-report answer archive automations billing btw bug cd clear commands compact compress connectors context copy cost create-skill cwd diagnostics droids exit fast favorite fork handoff help hooks ide install-slack-app language limits link-work login logout loop mcp missions model new pin plugins quit readiness-fix readiness-report rename resume review rewind-conversation sessions settings settings-debug setup-incident-response share side skills stats status statusline terminal-setup themes tree tui vim workstreams"
    ],
    "agy": [
        "AGY 1.5.20",
        "agents artifact btw changelog clear config context copy credits dictate diff effort exit feedback fork help hooks keybindings logout mcp model open permissions plugin projects rename resume rewind search skills statusline tasks thinking title usage"
    ],
    "pi": ["Pi Coding Agent", "login logout settings model new resume"],
    "openclaw": ["OpenClaw 嵌入式", "model config"],
    "muse": [
        "Muse 1.4.25-R9361.1",
        "clear compact copy effort exit export feedback login logout model new permissions plan quit resume skills usage"
    ]
};
  function slashDriver(){
    const id=state.selectedEngine;
    return id==='glm' || (id==='kimi' && state.kimiConfig.has_key) ? 'claude' : id;
  }
  function nativeNames(){return (slashCatalog[slashDriver()]?.[1] || '').split(' ').filter(Boolean);}
  function lastSlashReply(){return state.messages.findLast(m=>m.role==='assistant' && m.content && m.status!=='streaming');}
  async function copySlashReply(){showToast(await copyTextSafe(lastSlashReply()?.content) ? '已复制最近一条回复' : '未能复制回复');}
  async function exportSlashChat(){
    const tid=state.activeThreadId, epoch=navigation;
    const data=await apiFetch(`/api/threads/${encodeURIComponent(tid)}?peek=1`);
    if(navigation!==epoch) return;
    const text=(data.messages||[]).filter(m=>['assistant','user'].includes(m.role)).map(m=>`## ${m.role==='user'?'用户':'助手'}\n\n${m.content||''}`).join('\n\n');
    const url=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download=`TailAI-${tid}.md`;
    document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
    showToast('已导出对话 Markdown');
  }
  const workspaceApi=(path,dir)=>path+'?workspace_dir='+encodeURIComponent(dir||'');
  const postWorkbench=(path,data)=>apiFetch(path,{method:'POST',body:JSON.stringify(data)});
  function learnFromTurn(index){
    const input=$('promptInput');if(!input || !savedCloud()) return;
    const source=Number.isInteger(index)?`第 ${index+1} 条消息`:'刚才的讨论';
    input.value=`请从${source}提炼已确认的约束、适用范围和验证方法，去重后更新本目录 AGENTS.local.md；如需修改 AGENTS.md，请先列出改动并等我确认。`;
    storeDraft();syncComposerActions();input.focus?.();
  }
  async function openRulesSheet(initialTab='workspace'){
    if(state.activePcSessionId) return showToast('请选择云端工作区');
    const dir=state.workspaceDir;
    openSheet('分层规则','<section id="rulesPane">正在读取规则…</section>',true);
    const pane=$('rulesPane');if(!pane) return;
    let bundle, tab=initialTab, armedKey='', armedTimer=null;
    const clearArm=()=>{armedKey='';clearTimeout(armedTimer);};
    const draw=()=>{
      clearArm();
      const ws=bundle.workspace, global=tab==='global', local=!global && ws.mode!=='dedicated';
      const doc=global?bundle.global_rules:ws, content=local?ws.local_supplement:doc.content;
      const stamp=local?ws.local_supplement_updated_at:doc.updated_at;
      pane.innerHTML=`<div class="seg-tabs is-two"><button type="button" class="seg-tab ${global?'':'is-active'}" data-scope="workspace">当前工作区规则</button><button type="button" class="seg-tab ${global?'is-active':''}" data-scope="global">全局总规则</button></div>
        <p class="quota-note">${global?'修改将同步作用于 Gemini / Codex / Claude / GLM / Kimi 及所有继承目录，保存自动留存历史备份。':ws.mode==='inherited'?'当前目录继承全局 AGENTS.md 真源；以下仅编辑本目录附加补充规则。':local?'本目录尚无主规则，可先添加补充规则。':'当前目录使用独立 AGENTS.md。'}</p>
        <div class="wb-tools"><code class="mono">${escapeHtml(local?ws.local_supplement_path:doc.path)}</code>${global?'':local?'<button type="button" class="soft-btn is-sm" data-convert="dedicated">转为独立 AGENTS.md</button>':'<button type="button" class="soft-btn is-sm" data-convert="inherit_global">恢复继承全局规则</button>'}</div>
        <textarea class="wb-editor clean-input" maxlength="128000" aria-label="规则正文"></textarea><div class="wb-tools"><button type="button" class="solid-btn" data-save>保存规则</button><output></output></div>`;
      const editor=pane.querySelector('textarea'), status=pane.querySelector('output');editor.value=content||'';
      const report=()=>{status.textContent=`${editor.value.length} 字符 · ${stamp?new Date(stamp*1000).toLocaleString():'尚未修改'}${bundle.backup_path?' · 备份：'+bundle.backup_path.split('/').pop():''}`;};report();editor.oninput=report;
      pane.onclick=async event=>{
        const button=event.target.closest('button');if(!button || pane.dataset.busy) return;
        if(button.dataset.scope){
          if(button.dataset.scope===tab) return;
          if(editor.value!==content && armedKey!=='scope:'+button.dataset.scope){
            armedKey='scope:'+button.dataset.scope;clearTimeout(armedTimer);armedTimer=setTimeout(clearArm,4000);
            showToast('有未保存修改，再次点击标签将放弃修改并切换');return;
          }
          clearArm();tab=button.dataset.scope;draw();return;
        }
        const convert=button.dataset.convert;
        if(convert && armedKey!=='convert:'+convert){
          armedKey='convert:'+convert;clearTimeout(armedTimer);armedTimer=setTimeout(clearArm,4000);
          showToast(convert==='dedicated'?'再次点击确认：复制全局规则为本目录独立文件':'再次点击确认：恢复继承全局规则（当前文件将自动备份）');return;
        }
        clearArm();
        pane.dataset.busy='1';button.disabled=true;editor.readOnly=true;
        try{bundle=await postWorkbench('/api/rules',{scope:tab,workspace_dir:dir,workspace_mode:convert||(local?'supplement':'dedicated'),content:convert==='dedicated'?bundle.global_rules.content:editor.value});draw();showToast('规则已保存');}
        catch(error){showToast(error.message);}finally{delete pane.dataset.busy;button.disabled=false;editor.readOnly=false;}
      };
    };
    try{bundle=await apiFetch(workspaceApi('/api/rules',dir));draw();}catch(error){pane.textContent=error.message;}
  }
  const diffResults=new Map(),diffRequests=new Map();
  let diffTimer;
  function scheduleDiff(force=false){
    clearTimeout(diffTimer);
    if(!state.uiPrefs.drawer_open)return;
    const badge=$('drawerDiff'),dir=state.workspaceDir;if(!badge)return;
    const btn=badge.closest?.('button');
    const paint=result=>{if(!state.uiPrefs.drawer_open||state.activePcSessionId||state.workspaceDir!==dir)return;
      if(btn)btn.disabled=!result.is_git;badge.classList?.toggle('is-changed',Boolean(result.summary.changed));badge.textContent=result.is_git?String(result.summary.changed):'非 Git';};
    const cached=diffResults.get(dir);
    if(dir&&!state.activePcSessionId&&!force&&cached&&Date.now()-cached.time<15000){paint(cached.result);return;}
    if(btn)btn.disabled=true;badge.textContent='—';badge.classList?.remove?.('is-changed');
    if(!dir||state.activePcSessionId)return;
    diffTimer=setTimeout(()=>{
      if(!state.uiPrefs.drawer_open)return;
      if(!diffRequests.has(dir))diffRequests.set(dir,apiFetch(workspaceApi('/api/workspaces/git-diff',dir),{silent:true}).then(result=>{
        diffResults.set(dir,{result,time:Date.now()});paint(result);refreshOverview();
      }).catch(()=>{}).finally(()=>diffRequests.delete(dir)));
    },180);
  }
  function renderUnifiedDiff(text){return `<pre class="wb-diff">${text.split('\n').map(line=>`<code class="${line.startsWith('@@')?'wb-hunk':line.startsWith('+')?'wb-add':line.startsWith('-')?'wb-del':''}">${escapeHtml(line)||' '}</code>`).join('')}</pre>`;}
  // 跟踪文件带 Git 头，未跟踪文件只有统一差异头；块内的加减号始终是正文。
  function diffPath(raw){
    let path=(raw||'').split('\t')[0];
    if(path.startsWith('"')){
      try{path=JSON.parse(path.replace(/(?:\\[0-7]{3})+/g,oct=>decodeURIComponent(oct.replace(/\\([0-7]{3})/g,(_,n)=>'%'+parseInt(n,8).toString(16).padStart(2,'0')))));}catch{}
    }
    return path==='/dev/null'?'':path.replace(/^[ab]\//,'');
  }
  function parseDiffSections(diffText,files=[],targetFile=''){
    if(!diffText)return [];
    const lines=diffText.replace(/\n$/,'').split('\n'), sections=new Map();
    let current=null,oldLeft=0,newLeft=0,gitHeader=false;
    const start=path=>{
      path=path||targetFile||(files.length===1&&files[0].path)||'当前差异';
      if(!sections.has(path))sections.set(path,{path,lines:[],add:0,del:0});
      current=sections.get(path);oldLeft=newLeft=0;
    };
    for(let index=0;index<lines.length;index++){
      const line=lines[index];
      if(line.startsWith('diff --git ')){
        const match=line.match(/^diff --git (?:"(?:\\.|[^"\\])*"|.*?) ("b\/.*"|b\/.*)$/);
        start(diffPath(match?.[1]));gitHeader=true;
      }else if(!oldLeft&&!newLeft&&line.startsWith('--- ')&&lines[index+1]?.startsWith('+++ ')){
        const path=diffPath(lines[index+1].slice(4))||diffPath(line.slice(4));
        if(!gitHeader||current.path!==path)start(path);
        current.lines.push(line,lines[++index]);gitHeader=false;continue;
      }else{
        if(!current)start('');
        const hunk=line.match(/^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/);
        if(hunk){oldLeft=Number(hunk[1]??1);newLeft=Number(hunk[2]??1);gitHeader=false;}
        else if(line.startsWith('+')){current.add++;newLeft=Math.max(0,newLeft-1);}
        else if(line.startsWith('-')){current.del++;oldLeft=Math.max(0,oldLeft-1);}
        else if(line.startsWith(' ')){oldLeft=Math.max(0,oldLeft-1);newLeft=Math.max(0,newLeft-1);}
      }
      current.lines.push(line);
    }
    return [...sections.values()];
  }
  function diffTree(files){
    const group=()=>({dirs:new Map(),rows:[]}),root=group();
    for(const file of files){
      let parent=root;const parts=file.path.split('/'),name=parts.pop();
      for(const dir of parts){if(!parent.dirs.has(dir))parent.dirs.set(dir,group());parent=parent.dirs.get(dir);}
      parent.rows.push(`<button type="button" class="diff-tree-btn" data-review="${escapeHtml(file.path)}"><span class="diff-st mono">${escapeHtml((file.status||'').trim()||'M')}</span><span class="diff-tree-name mono">${escapeHtml(name)}</span><span class="diff-stat mono"><i class="is-add">+${file.add}</i> / <i class="is-del">-${file.del}</i></span></button>`);
    }
    const render=(name,node)=>`<details open data-diff-dir><summary>${escapeHtml(name)}</summary>${node.rows.join('')}${[...node.dirs].map(([dir,child])=>render(dir,child)).join('')}</details>`;
    return render('根目录',root);
  }
  function renderDiffView(result,{targetFile=''}={}){
    const files=result.files||[], sections=parseDiffSections(result.diff,files,targetFile), partial=Boolean(targetFile||result.truncated);
    const stats=new Map(files.map(file=>[file.path,{...file,add:Number(file.insertions)||0,del:Number(file.deletions)||0}]));
    for(const part of sections){
      const file=stats.get(part.path)||{path:part.path};
      file.add=partial?(file.insertions??part.add):part.add;file.del=partial?(file.deletions??part.del):part.del;stats.set(part.path,file);
    }
    const rows=[...stats.values()],sum=key=>rows.reduce((total,file)=>total+file[key],0),summary=partial?result.summary||{}:{};
    const large=stats.size>3||sections.reduce((total,part)=>total+part.lines.length,0)>240;
    const cards=sections.map((part,index)=>{
      const {add,del}=stats.get(part.path),open=targetFile||!large||(index<3&&part.lines.length<=80);
      return `<details class="diff-file-card" data-diff-file="${escapeHtml(part.path)}" ${open?'open':''}><summary>${escapeHtml(part.path)} · +${add} / -${del} · ${add+del} 行改动</summary>${renderUnifiedDiff(part.lines.join('\n'))}</details>`;
    }).join('');
    return `<div class="wb-tools"><strong>${escapeHtml(result.branch)}</strong><code class="mono">${escapeHtml(result.repo_root)}</code><b>修改 ${summary.changed??stats.size} 个文件 · +${summary.insertions??sum('add')} / -${summary.deletions??sum('del')}</b><button type="button" class="soft-btn is-sm is-accent" data-worktree>新建 Worktree</button><button type="button" class="soft-btn is-sm" data-diff-open="1">全部展开</button><button type="button" class="soft-btn is-sm" data-diff-open="0">全部折叠</button></div><div class="diff-filter-row"><input type="search" class="clean-input diff-filter-inp" data-diff-filter aria-label="按路径筛选" placeholder="按路径筛选…"><button type="button" class="soft-btn is-sm" data-review="">全部改动</button></div><nav class="diff-tree">${diffTree(rows)}</nav>${cards||'暂无文本差异'}${result.truncated?'<p class="quota-note">差异已截断，可按文件查看。</p>':''}`;
  }
  function filterDiffView(pane,value){
    const term=value.trim().toLowerCase();
    for(const row of pane.querySelectorAll('.diff-tree [data-review],[data-diff-file]'))row.hidden=!(row.dataset.review??row.dataset.diffFile).toLowerCase().includes(term);
    for(const dir of pane.querySelectorAll('[data-diff-dir]'))dir.hidden=!dir.querySelector('[data-review]:not([hidden])');
  }
  async function openDiffSheet(targetFile=''){
    const dir=state.workspaceDir;openSheet('Git 改动审查','<section id="diffPane">正在读取差异…</section>',true);
    const pane=$('diffPane');if(!pane)return;
    try{const result=await apiFetch(workspaceApi('/api/workspaces/git-diff',dir)+'&file='+encodeURIComponent(targetFile));
      if(!result.is_git){pane.textContent='当前工作区不是 Git 仓库';return;}
      pane.innerHTML=renderDiffView(result,{targetFile});
      pane.oninput=event=>{if(event.target.matches('[data-diff-filter]'))filterDiffView(pane,event.target.value);};
      pane.onclick=event=>{
        const button=event.target.closest('button');if(!button)return;
        if(button.hasAttribute('data-worktree'))openWorktree();
        else if(button.hasAttribute('data-review'))openDiffSheet(button.dataset.review);
        else if(button.hasAttribute('data-diff-open'))for(const card of pane.querySelectorAll('[data-diff-file]'))card.open=button.dataset.diffOpen==='1';
      };
    }catch(error){pane.textContent=error.message;}
  }
  function openWorktree(){
    const dir=state.workspaceDir;
    openSheet('新建隔离分支对话 (Worktree)',`<form id="worktreeCreateForm" class="custom-form-box"><p class="quota-note">在独立 Git Worktree 目录中新建分支会话，避免污染当前工作区改动。</p><label class="field-label" for="worktreeLabelInp">分支简短标识（可选，留空自动命名）</label><input id="worktreeLabelInp" class="clean-input mono" maxlength="48" placeholder="例如：feat-cache / fix-ui" autocomplete="off"><div class="quota-actions"><button type="button" class="soft-btn" id="worktreeCancelBtn">取消</button><button type="submit" class="solid-btn" id="worktreeSubmitBtn">创建并进入对话</button></div></form>`);
    const form=$('worktreeCreateForm'), input=$('worktreeLabelInp'), cancel=$('worktreeCancelBtn'), submit=$('worktreeSubmitBtn');
    input?.focus();
    if(cancel) cancel.onclick=()=>closeSheet();
    if(form) form.onsubmit=async event=>{
      event.preventDefault();
      if(submit) submit.disabled=true;
      try{
        const result=await postWorkbench('/api/workspaces/worktree',{workspace_dir:dir,label:(input?.value||'').trim()});
        state.workspaces=result.workspaces;closeSheet();await startFreshCanvas(result.worktree_path);
        showToast('已创建隔离 Worktree 分支');
      }catch(error){if(submit) submit.disabled=false;showToast(error.message);}
    };
  }
  const savedCloud=()=>Boolean(state.activeThreadId && !state.activePcSessionId);
  // 第四列为网页可用条件，第五列为驱动限制；所有入口共用同一次能力判断。
  const slashCommands = [
    ['/agents','查看或编辑分层规则',openRulesSheet,()=>!state.activePcSessionId],['/rules','查看或编辑分层规则',openRulesSheet,()=>!state.activePcSessionId],
    ['/worktree','新建隔离分支对话',openWorktree,()=>!state.activePcSessionId],['/learn','提炼对话经验到规则',learnFromTurn,savedCloud],
    ['/sub','选择就绪的原生子代理',()=>{const input=$('promptInput');input.value='@sub';input.focus?.();storeDraft();showSlashMenu();}],
    // 常驻主动任务 (Dots) 网页管理面板入口
    ['/dots', '打开常驻主动任务 (Dots) 管理面板', () => openDotsSheet()],
    ['/usage','查看会话用量与账号额度',showSlashUsage], ['/compact','压缩较早对话，保留最近两轮',compactFromComposer,()=>savedCloud() && !isConversationRunning() && state.slashCaps?.compact],
    ['/context','查看上下文窗口',openContextBreakdownSheet], ['/new','新建对话',startFreshCanvas],
    ['/monitor','查看 CLI 逐跳监控与异常诊断',()=>openCliDiagnosticsSheet()],
    ['/help','查看网页命令和原生终端说明',showSlashHelp], ['/model','打开模型选择面板',openModelSheet],
    ['/resume','打开历史会话列表',openResumeList], ['/rename','重命名当前云端会话',()=>openRenameSheet(state.activeThread),savedCloud],
    ['/plan','启用网页只读规划模式（不发送消息）',()=>setPermissionMode('plan'),null,'kimi codex claude agy muse'],
    ['/delegate','切换主审子做模式',()=>setPermissionMode('delegate')], ['/auto','切换全能模式',()=>setPermissionMode('auto')],
    ['/copy','复制最近一条已结束的助手回复',copySlashReply,()=>Boolean(lastSlashReply()),'codex claude agy droid muse'],
    ['/export','下载完整云端对话正文（Markdown，不含附件和工具日志）',exportSlashChat,savedCloud,'kimi claude muse'],
    ['/diff','查看云端工作区的 Git 改动',openDiffSheet,()=>!state.activePcSessionId && state.slashCaps?.diff],
    ['/effort','打开网页思考等级面板',openEffortSheet],
    ['/theme','切换网页浅色 / 深色主题',()=>$('themeBtn').click(),null,'kimi claude droid'],
    ['/version','查看已核对的 CLI 版本',()=>showToast(slashCatalog[slashDriver()]?.[0] || '当前渠道无本地 CLI 版本'),null,'kimi claude']
  ];
  const slashLabels={native:'工具原生',skill:'技能',web:'网页',terminal:'仅终端'};
  const slashHandlers=new Map(slashCommands.map(row=>[row[0],row]));
  const nativeRoutes={codex:'init goal review',claude:'init goal review',kimi:'init',agy:'goal plan grill-me teamwork boost learn schedule browser',droid:'review',muse:''};
  const nativeHints={init:'初始化工作区',goal:'设置任务目标',review:'审查代码变更','security-review':'审查代码安全性',plan:'进入原生规划模式','grill-me':'逐项追问需求',teamwork:'启动团队协作',boost:'加速任务',learn:'学习当前会话经验',schedule:'安排定时任务',browser:'使用浏览器'};
  const slashCache=new Map(), slashRequests=new Map();
  const slashKey=()=>JSON.stringify([state.selectedEngine,state.workspaceDir]);
  let lastSlashKey=null;
  async function refreshSlashDirectory(force=false){
    if(!state.slashCaps?.discovery){lastSlashKey=null;return;}
    const key=slashKey();if(!force && lastSlashKey===key)return;
    lastSlashKey=key;
    const request=Symbol();slashRequests.set(key,request);
    try{
      const data=await apiFetch(`/api/slash-commands?engine=${encodeURIComponent(state.selectedEngine)}&workspace_dir=${encodeURIComponent(state.workspaceDir||'')}`,{silent:true});
      if(!Array.isArray(data.commands))throw Error('命令目录无效');
      if(slashRequests.get(key)===request)slashCache.set(key,data);
    }catch{if(slashRequests.get(key)===request)slashCache.delete(key);}
    finally{if(slashRequests.get(key)===request)slashRequests.delete(key);}
    if(key===slashKey() && document.activeElement===$('promptInput'))showSlashMenu(false);
  }
  function slashDirectory(){
    const driver=slashDriver(), live=state.slashCaps?.discovery && slashCache.get(slashKey());
    const rows=new Map();
    const add=(name,source,execution,description)=>rows.set(name,{name,source,execution,description,aliases:[]});
    for(const token of [...nativeNames(),...(driver in nativeRoutes?'hooks mcp settings config statusline permissions feedback fork'.split(' '):[])])add('/'+token,'terminal','terminal_only','在右侧原生终端（PTY）中使用');
    for(const [name,hint] of slashCommands)add(name,'web','web_action',hint);
    for(const token of (nativeRoutes[driver]||'').split(' ').filter(Boolean))add('/'+token,'native',driver==='codex' && token==='review'?'native_rpc':'native_passthrough',nativeHints[token]);
    add('/compact',driver in nativeRoutes?'native':'web','native_compact','压缩当前会话，可附加保留要求');
    const aliases={'/quota':'/usage','/status':'/usage','/clear':'/new','/compress':'/compact'};
    if(driver==='kimi')Object.assign(aliases,{'/sessions':'/resume','/title':'/rename','/reset':'/new','/h':'/help','/?':'/help'});
    if(driver==='droid')Object.assign(aliases,{'/sessions':'/resume','/themes':'/theme'});
    for(const [alias,name] of Object.entries(aliases)){rows.delete(alias);rows.get(name).aliases.push(alias);}
    for(const row of live?.commands||[]){
      const base=rows.get(row.name);
      rows.set(row.name,{...row,aliases:[...new Set([...(row.aliases||[]),...(base?.aliases||[])])],description:row.source==='web' && row.execution==='web_action'?slashHandlers.get(row.name)?.[1]||row.description:row.description});
    }
    return {rows:[...rows.values()],live,driver};
  }
  const terminalReason='仅右侧原生终端可用';
  function slashBlocked(name,reason){return showToast(reason===terminalReason?`${name} 仅在右侧原生终端（PTY）中可用`:'暂不可用 · '+reason);}
  function slashReason(row){
    if(row.execution==='terminal_only')return terminalReason;
    if(row.execution!=='web_action' && row.execution!=='native_compact')return '';
    const name=row.name, local=Boolean(state.activePcSessionId);
    if(local && ['/compact','/rename','/export','/learn','/rules','/worktree','/agents','/diff'].includes(name))return '需已保存云端会话';
    if(name==='/compact'){
      if(state.compactingThreads.has(state.activeThreadId)||state.activeThread?.compacting)return '本会话正在压缩上下文';
      if(isConversationRunning())return '当前回复完成后可用';
      if(!state.activeThreadId)return '请先发送消息';
      if(!state.slashCaps?.compact)return '后端未加载压缩接口';
    }
    const handler=slashHandlers.get(name);
    if(!handler)return '网页尚未接入此命令';
    if(handler[3] && !handler[3]())return name==='/copy'?'尚无助手回复':name==='/diff'?'后端未加载差异接口':'需已保存云端会话';
    return '';
  }
  function showSlashHelp(){
    const {rows,driver,live}=slashDirectory();
    const label=live?.cli_label || slashCatalog[driver]?.[0] || driver;
    const status=live?`已动态接入后端目录 · 发现 ${live.discovery?.skills_count||0} 项技能`:'使用本地内置回退目录';
    const groups={native:'工具原生命令',skill:'已发现技能',web:'网页工作台命令',terminal:'仅原生终端命令'};
    openSheet('聊天命令',`<p>${escapeHtml(label)} · ${escapeHtml(status)}</p>`+Object.entries(groups).map(([source,title])=>{
      const items=rows.filter(row=>row.source===source).map(row=>{const reason=slashReason(row);return `<li><strong>${escapeHtml([row.name,...row.aliases].join(' · '))}</strong>：${escapeHtml(row.description)}${reason?' · 暂不可用：'+escapeHtml(reason):''}</li>`;});
      return `<section class="quota-card"><strong>${title}</strong><ul>${items.join('')||'<li>暂无</li>'}</ul></section>`;
    }).join(''));
  }
  let slashIndex = 0, slashItems = [];
  let mentionKey='', mentionTimer, mentionVersion=0, harnessRequest, harnessRows;
  function mentionAt(input){
    if(!input || state.activePcSessionId) return null;
    const end=input.selectionStart??input.value.length;
    if((input.selectionEnd??end)!==end)return null;
    const text=input.value.slice(0,end);
    // 子代理提及允许冒号或横向空白作为分隔符；普通文件提及仍以空白结束。
    const sub=text.match(/(?:^|[\s（(，。；：、])(@sub(?:(?::[ \t]*|[ \t]+)([^\s@`]*))?)$/iu);
    if(sub)return {start:end-sub[1].length,end,query:sub[2]||'',subagent:true};
    const match=text.match(/(?:^|[\s（(，。；：、])@([^\s@`]*?)$/u);
    return match?{start:end-match[1].length-1,end,query:match[1]}:null;
  }
  function clearMention(){
    mentionKey='';mentionVersion++;
    if(mentionTimer!==undefined){clearTimeout(mentionTimer);mentionTimer=undefined;}
  }
  function setSuggestVisible(visible){
    for(const box of [$('composerSuggest'),$('slashMenu')]) if(box)box.hidden=!visible;
  }
  function drawSuggestions(){
    const input=$('promptInput'), menu=$('slashMenu');if(!menu || !input)return;
    setSuggestVisible(Boolean(slashItems.length));
    menu.innerHTML=slashItems.map(([name,hint,,source,reason],index)=>`<button type="button" tabindex="-1" role="option" id="slash-opt-${index}" data-slash="${escapeHtml(name)}" ${reason?'class="is-disabled" aria-disabled="true"':''} aria-selected="${index===slashIndex}"><strong>${escapeHtml(name)}</strong>${source?`<small class="slash-badge">${slashLabels[source]}</small>`:''}<span>${escapeHtml(reason===terminalReason?reason:hint+(reason?' · 暂不可用 · '+reason:''))}</span></button>`).join('');
    if(slashItems.length)input.setAttribute?.('aria-activedescendant',`slash-opt-${slashIndex}`);
    else input.removeAttribute?.('aria-activedescendant');
  }
  function showMentions(input,token){
    const value=input.value, key=JSON.stringify([state.workspaceDir,navigation,value,token.end]);if(key===mentionKey)return;
    clearMention();mentionKey=key;slashItems=[];slashIndex=0;
    const version=mentionVersion, dir=state.workspaceDir, epoch=navigation;
    const current=()=>version===mentionVersion && epoch===navigation && state.workspaceDir===dir && mentionAt(input)?.end===token.end && input.value===value;
    const query=token.query.toLowerCase();
    const agentChoices=rows=>rows.flatMap(row=>{
      if(!isNativeCli(row) || !row.installed || !row.logged_in)return [];
      const title=({codex:'Codex',claude:'Claude Code',agy:'AGY (Gemini)',droid:'Factory Droid'})[row.id]||row.name;
      if(![row.id,row.name,title,...(row.aliases||[])].join(' ').toLowerCase().includes(query))return [];
      const name='@sub:'+row.id;
      return [[name,'🤖 '+title+' Harness',name+' ']];
    });
    let agents=harnessRows?agentChoices(harnessRows):[], paths=[];
    const draw=()=>{if(current()){const selected=slashItems[slashIndex]?.[0];slashItems=[...agents,...paths];slashIndex=Math.max(0,slashItems.findIndex(row=>row[0]===selected));drawSuggestions();}};
    draw();
    if(!harnessRows)requestHarnesses().then(rows=>{agents=agentChoices(rows);draw();});
    if(token.subagent)return;
    mentionTimer=setTimeout(async()=>{mentionTimer=undefined;
      try{const result=await apiFetch(workspaceApi('/api/workspaces/files',dir)+'&q='+encodeURIComponent(token.query)+'&limit=24',{silent:true});
        paths=(result.files||[]).map(file=>['@'+file.path,'工作区文件','`'+file.path+'`']);draw();}catch{/* 检索失败不影响已就绪的子代理。 */}
    },120);
  }
  function hideSlashMenu(){
    clearMention();slashItems=[];slashIndex=0;setSuggestVisible(false);
    $('promptInput')?.removeAttribute?.('aria-activedescendant');
  }
  function showSlashMenu(reset=true){
    const input=$('promptInput');if(!input)return;
    const token=mentionAt(input);if(token)return showMentions(input,token);
    if(mentionKey)clearMention();
    const query=input.value.toLowerCase();
    if(!/^\/[^\s/]*$/u.test(query) || files.length || state.quotes.length)return hideSlashMenu();
    const keyword=query.slice(1), sources=Object.keys(slashLabels);
    slashItems=slashDirectory().rows.flatMap(row=>{
      const score=name=>name.toLowerCase()===query?0:name.toLowerCase().startsWith(query)?1:name.toLowerCase().includes(keyword)?2:3;
      const match=[row.name,...row.aliases].sort((left,right)=>score(left)-score(right))[0], rank=score(match);
      if(rank===3 && !row.description?.toLowerCase().includes(keyword))return [];
      return [[match,(match!==row.name?row.name+' · ':'')+row.description,null,row.source,slashReason(row),rank]];
    }).sort((left,right)=>Boolean(left[4])-Boolean(right[4]) || left[5]-right[5] || sources.indexOf(left[3])-sources.indexOf(right[3]));
    if(!slashItems.length) return hideSlashMenu();
    if(reset || slashIndex>=slashItems.length) slashIndex=0;
    drawSuggestions();
    if(!reset && document.activeElement===input) document.getElementById(`slash-opt-${slashIndex}`)?.scrollIntoView?.({block:'nearest'});
  }
  function acceptSlash(name,execute){
    const input=$('promptInput');if(!input)return;
    if(mentionKey){
      const token=mentionAt(input), choice=slashItems.find(row=>row[0]===name);
      if(!token || !choice || mentionKey!==JSON.stringify([state.workspaceDir,navigation,input.value,token.end]))return hideSlashMenu();
      const value=choice[2], caret=token.start+value.length;
      const reuseSpace=value.startsWith('@sub:') && input.value[token.end]===' ';
      input.value=input.value.slice(0,token.start)+value+input.value.slice(token.end+Number(reuseSpace));input.setSelectionRange?.(caret,caret);
      hideSlashMenu();storeDraft();syncComposerActions();input.focus?.();return;
    }
    const reason=slashItems.find(row=>row[0]===name)?.[4];if(reason)return slashBlocked(name,reason);
    input.value=name; storeDraft(); hideSlashMenu();
    if(execute) return submitComposer();
    input.focus();
  }
  function slashKeys(event){
    if(event.key==='Escape' && mentionKey){event.preventDefault();event.stopPropagation?.();hideSlashMenu();return true;}
    if(!slashItems.length || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
    if(!['ArrowUp','ArrowDown','Tab','Enter','Escape'].includes(event.key)) return false;
    event.preventDefault(); event.stopPropagation?.();
    if(event.key==='Escape') hideSlashMenu();
    else if(event.key==='Tab' || event.key==='Enter') acceptSlash(slashItems[slashIndex][0],event.key==='Enter');
    else {slashIndex=(slashIndex+slashItems.length+(event.key==='ArrowDown'?1:-1))%slashItems.length;drawSuggestions();document.getElementById(`slash-opt-${slashIndex}`)?.scrollIntoView?.({block:'nearest'});}
    return true;
  }

  const compactRequests=new Set(), compactNotices=new Map();
  function setCompactState(tid,meta,thread){
    if(meta)state.compactingThreads.set(tid,meta);else state.compactingThreads.delete(tid);
    for(const item of [state.threads.find(row=>row.id===tid),tid===state.activeThreadId&&state.activeThread]){
      if(item)Object.assign(item,{compacting:!!meta,compacting_meta:meta,running:!!meta||!!thread?.running});
    }
    if(meta&&tid===state.activeThreadId&&visiblePage()){
      const clock=$('chatStream')?.querySelector('[data-compact-clock]');
      if(clock)clock.textContent=compactElapsed(meta);
    }
  }
  function syncCompactThread(thread){
    if(thread.compacting)setCompactState(thread.id,thread.compacting_meta||{engine:thread.last_engine,started_at:Date.now()/1000},thread);
    else if(!compactRequests.has(thread.id)&&state.compactingThreads.has(thread.id))setCompactState(thread.id,null,thread);
  }
  function mergeCompactResult(tid,result){
    detailCache.delete('/api/threads/'+encodeURIComponent(tid));
    if(tid!==state.activeThreadId)return;
    if(result.compaction_status!==undefined)state.compactionStatus=result.compaction_status;
    if(Array.isArray(result.compact_events))state.compactEvents=result.compact_events;
    else if(result.event&&!state.compactEvents.some(event=>event.id===result.event.id))state.compactEvents.push(result.event);
    if(meterMenu?.kind==='context')drawMeter(meterMenu);
  }
  function compactNotice(tid,title,result){
    const key=result.started_at||result.event?.id;
    if(key&&compactNotices.get(tid)===key)return;
    if(key)compactNotices.set(tid,key);
    const active=tid===state.activeThreadId;
    const label=result.message||(result.mode==='native'?'工具原生压缩已完成':'上下文压缩已完成');
    showToast((active?'':`「${title||tid}」`)+label+(result.duration_ms!=null?` · ${fmtDuration(result.duration_ms)}`:''),active?4200:4800);
  }
  function handleCompactResult(thread,result){
    setCompactState(thread.id,null,thread);mergeCompactResult(thread.id,result);
    if(!compactRequests.has(thread.id))compactNotice(thread.id,thread.title,result);
  }
  async function compactFromComposer(instructions=''){
    const reason=slashReason({name:'/compact',execution:'native_compact'});if(reason)return showToast(reason);
    const tid=state.activeThreadId,title=state.activeThread?.title||tid,engine=state.selectedEngine;
    if(compactRequests.has(tid))return showToast('本会话正在压缩上下文');
    const startedMs=Date.now();
    compactRequests.add(tid);setCompactState(tid,{engine,started_at:startedMs/1000,phase:'正在准备压缩'});
    syncComposerActions();renderThreads();renderStream();scrollBottom(true);showToast(`正在压缩上下文（${agentName(engine)}）…`,3200);
    try {
      const result=await apiFetch(`/api/threads/${encodeURIComponent(tid)}/compact`,{method:'POST',body:JSON.stringify({engine,instructions,fallback_web:true})});
      if(tid===state.activeThreadId&&!('compact_events' in result)&&!('event' in result)&&!('compaction_status' in result)&&result.mode&&!['cancelled','error'].includes(result.mode)&&result.compacted!==false&&!(result.mode==='web_fallback'&&result.message?.includes('没有需要压缩'))){
        const now=Date.now();
        result.event={id:'local-'+now,after_msg_id:state.messages.at(-1)?.id||0,mode:result.mode,engine:result.engine||engine,message:result.message||'',summary:result.summary||'',reason:result.reason||'',duration_ms:result.duration_ms??(now-startedMs),created_at:now/1000};
      }
      mergeCompactResult(tid,result);compactNotice(tid,title,result);
    } catch(e){compactNotice(tid,title,{message:e.message});}
    finally{detailCache.delete('/api/threads/'+encodeURIComponent(tid));compactRequests.delete(tid);if(state.compactingThreads.has(tid))setCompactState(tid,null);renderThreads();if(tid===state.activeThreadId){syncComposerActions();renderStream();}}
  }

  async function showSlashUsage(){
    const tid=state.activeThreadId, pc=state.activePcSessionId, engine=state.selectedEngine;
    openSheet('当前会话用量', '<div class="quota-card"><strong>会话 Token · 已结束轮次</strong><div id="slashTokens">读取中…</div></div><div class="quota-card"><strong>所选引擎账号额度</strong><div id="slashQuota">读取中…</div></div>');
    const tokens=$('slashTokens'), quota=$('slashQuota');
    async function readTokens(){
      if(pc || !tid){tokens.textContent=pc?'本机会话未提供实报统计':'0 Token · 尚无消息';return;}
      try {
        const u=await apiFetch(`/api/threads/${encodeURIComponent(tid)}/usage`);
        tokens.textContent=(!u.turns?'尚无已结束轮次':u.reported_turns?`实报合计 ${u.reported_tokens.toLocaleString()} Token`:'暂无实报 Token') + (u.turns>u.reported_turns?`；${u.turns-u.reported_turns} 轮无完整实报，未计入`: '');
      } catch(e){tokens.textContent='无法读取：'+e.message;}
    }
    async function readQuota(){
      try {
        const res=await apiFetch('/api/usage/summary?days=7');
        const q=(res.quotas||[]).find(item=>item.engine===engine), parts=[];
        if(q?.credits_total!=null) parts.push(`剩余 ${q.credits_total} 积分`);
        else if(q?.credits) parts.push(`余额 ${q.credits}`);
        for(const w of q?.windows||[]){
          const value=w.value_text || (Number.isFinite(w.used_pct)?`剩余 ${(100-w.used_pct).toFixed(1)}%`:'');
          if(value) parts.push(`${w.label}：${value}`);
        }
        quota.textContent=`${q?.name || engine} · ${parts.join('；') || '当前无法查询剩余额度'}`+(q?.stale && parts.length?'（上次查询结果）':'');
      } catch(e){quota.textContent='无法读取：'+e.message;}
    }
    await Promise.all([readTokens(),readQuota()]);
  }

  let composing=false;
  function enterSubmits(event){
    if(!isTouchLayout())return true;
    const ipad=/iPad/.test(navigator.userAgent)||(navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
    const soft=window.visualViewport && innerHeight-window.visualViewport.height>120;
    return (event.ctrlKey || event.metaKey || pointerKind==='mouse' || (ipad && !soft && event.code==='Enter') || localStorage.getItem('tailai:enter')==='on');
  }
  function composerKeydown(event){
    if(composing || event.isComposing || event.keyCode===229) return;
    if(isConversationRunning() && !(state.activePcSessionId && state.pcTargetMode!=='B') && hasComposerDraft() && event.key==='Tab' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey){
      event.preventDefault();return submitComposer('queue');
    }
    if(slashKeys(event)) return;
    if(event.key!=='Enter' || event.shiftKey || event.altKey) return;
    if(!enterSubmits(event))return;
    if(isConversationRunning()){event.preventDefault();if(hasComposerDraft())return sendOrStop();return;}
    event.preventDefault();
    return sendOrStop();
  }

  async function submitComposer(mode) {
    if (loadingConversation || sending) return;

    const ta = $('promptInput');
    const rawDraft = ta.value.trim();
    const batch = files.slice();
    const activeQuotes = cloneQuotes(state.quotes);
    if (!rawDraft && !batch.length && !activeQuotes.length) return;

    const ref=activeQuotes.find(q=>q.threadId), snippets=activeQuotes.filter(q=>!q.threadId);
    if(ref && (!state.threadHistoryEnabled || state.activePcSessionId)){showToast('当前会话不支持云端引用');return;}
    let nativeSlash=false, draft=rawDraft;
    if(!batch.length && !activeQuotes.length && rawDraft.startsWith('/')){
      const token=rawDraft.split(/\s+/,1)[0], args=rawDraft.slice(token.length).trim();
      const rows=slashDirectory().rows, matches=name=>name.toLowerCase()===token.toLowerCase();
      const row=rows.find(item=>matches(item.name)) || rows.find(item=>item.aliases.some(matches));
      if(row){
        const reason=slashReason(row);if(reason)return slashBlocked(row.name,reason);
        if(row.execution==='native_compact' || row.execution==='web_action'){
          if(row.execution==='web_action' && args && row.name!=='/dots')return showToast(`网页暂不支持 ${token} 的行内参数，请单独输入命令`);
          ta.value='';ta.style.height='auto';hideSlashMenu();storeDraft();syncComposerActions();
          try{return row.execution==='native_compact'?await compactFromComposer(args):(row.name==='/dots' && args?openDotsSheet(args):await slashHandlers.get(row.name)[2]());}catch(error){return showToast(error.message);}
        }
        nativeSlash=row.source==='skill' || ['native_passthrough','native_rpc'].includes(row.execution);
        if(nativeSlash)draft=row.name+rawDraft.slice(token.length);
      }
    }
    let text = formatQuotePayload(snippets,draft);

    // 每次实际发送时同步持久化本次所选模型组合，下次默认优先复用
    rememberModelChoice(false);

    if(ref && !text)text='请结合所选历史继续讨论。';
    const turnId=state.activeThread?.active_turn_id;
    const requestId=mode==='steer'?newRequestId():null;
    const targetId=state.activeThreadId;
    if(mode && !state.turnControls){showToast('服务升级后可在运行中追加或排队；草稿已保留');return;}
    const origin=draftKey(), epoch=navigation, pair=mode?[]:waitingPair(text,batch);
    const pcWasRunning = Boolean(state.activePcSessionId && (state.activePcSession?.running || state.messages.some((m) => m.status === 'streaming')));
    const pcActiveTurnId = state.activePcSession?.active_turn_id;
    if(state.activePcSessionId && state.pcTargetMode==='B' && !(primaryPcHost()?.mode==='B' && primaryPcHost()?.ws_connected)){openPcControlSheet(true);return;}
    if(mode && state.activePcSessionId && state.pcTargetMode!=='B'){showToast('请先切换至本机模式 B 后再续发');return;}
    if(!mode){if(state.activePcSessionId) closePcSessionWs();else connectThreadWs(null);
      state.messages.push(...pair);renderStream();scrollBottom(true);}
    files=[];renderFiles();storeDraft(origin,'',[],[]);
    sending = true;stopQueued=false;
    pendingQuoteSlots={key:origin,texts:snippets.map(item=>item.text)};
    nativeHaptic();
    ta.value = '';
    ta.style.height = 'auto';
    state.quotes = [];
    renderQuoteTray();

    // 已接收的消息只重新同步界面，不再恢复到草稿。
    let accepted=false;
    try {
      if(mode==='steer') showToast('等待接收');
      if (state.activePcSessionId && state.activePcSession) {
        const pcsid = state.activePcSessionId;
        const host = primaryPcHost();
        const isModeB = Boolean(host && host.mode === 'B' && host.ws_connected);

        if (state.pcTargetMode === 'B') {
          if (!isModeB) {
            ta.value = rawDraft;
            state.quotes = activeQuotes;
            files=batch;renderFiles();storeDraft();renderQuoteTray();
            openPcControlSheet(true);
            return;
          }
          const execRes = await apiFetch(`/api/pc/sessions/${encodeURIComponent(pcsid)}/exec`, {
            method: 'POST',
            body: JSON.stringify({
              text, mode,
              engine: state.selectedEngine,
              model: state.selectedModel,
              effort: state.selectedEffort,
              permission_mode: state.permissionMode === 'delegate' ? 'auto' : state.permissionMode,
              workspace_dir: state.activePcSession.workspace_dir || ''
            })
          });
          accepted=true;
          if(epoch!==navigation)return;
          if(execRes.queued){Object.assign(state.activePcSession,execRes);renderQueueTray();showToast('已排队');return;}
          if(mode){state.activePcSession=execRes.session;mergeTurn(execRes);connectPcSessionWs(pcsid);return;}
          state.activePcSession = Object.assign(execRes.session, { running: true });
          bindPair(pair,execRes);connectPcSessionWs(pcsid);
          renderThreads();
          renderStream();
          syncControlsUI();
          scrollBottom(true);
          return;
        }

        // Mode A Default: Seamless Cloud Handoff on Oracle
        const hoRes = await apiFetch(`/api/pc/sessions/${encodeURIComponent(pcsid)}/handoff`, {
          method: 'POST',
          body: JSON.stringify({
            text,
            takeover_running: true,
            engine: state.selectedEngine,
            model: state.selectedModel,
            effort: state.selectedEffort,
            exit_id: state.selectedExit,
            permission_mode: state.permissionMode, ...subagentOptions(),
            workspace_dir: state.workspaceDir
          })
        });
        accepted=true;
        let stopWarning = hoRes.stop_warning || '';
        if (pcWasRunning && !hoRes.handoff_handled_takeover) {
          try {
            await apiFetch(`/api/pc/sessions/${encodeURIComponent(pcsid)}/stop`, {
              method: 'POST',
              silent: true,
              body: JSON.stringify(pcActiveTurnId != null ? { turn_id: pcActiveTurnId } : {})
            });
          } catch (_) {
            stopWarning = '本机未确认停止，已直接转至云端继续';
          }
        }
        applyPcHandoffResult(pcsid, hoRes, {
          epoch,
          action: hoRes.handoff_action || (pcWasRunning ? 'took_over_running' : 'sent'),
          stopWarning,
          notify: Boolean(stopWarning || pcWasRunning)
        });
        return;
      }

      const target = state.activeThreadId || 'new';
      const res = await apiFetch(`/api/threads/${encodeURIComponent(target)}/${batch.length ? 'send-with-files' : 'send'}`, {
        method: 'POST',
        body: JSON.stringify({
          text,
          engine: state.selectedEngine,
          model: state.selectedModel,
          effort: state.selectedEffort,
          exit_id: state.selectedExit,
          permission_mode: state.permissionMode, ...subagentOptions(),
          workspace_dir: state.workspaceDir,
          ...(nativeSlash ? {native_slash:true} : {}),
          ...(ref ? {thread_reference:{thread_id:ref.threadId,messages:ref.items.map(({id,version})=>({id,version}))}} : {}),
          ...(mode ? {mode} : {}),
          ...(mode==='steer'?{turn_id:turnId,request_id:requestId}:{}),
          ...(batch.length ? {attachments: await Promise.all(batch.map(encodeFile))} : {})
        })
      });
      accepted=true;
      if(mode){
        batch.forEach(releasePreview);
        if(mode==='steer'){
          if(origin===draftKey()){
            const msg=state.messages.find(x=>x.id===turnId), item=res.instruction;
            if(msg && item && !(msg.instructions||[]).some(i=>i.id===item.id)){
              msg.instructions=[...(msg.instructions||[]),item];renderStream();
            }
          }
          return;
        }
        applyQueueThread(res.thread);
        if(epoch!==navigation) return;
        if(res.queued){showToast('已排队');return;}
        mergeTurn(res); connectThreadWs(res.thread.id); return;
      }
      if(epoch!==navigation){batch.forEach(releasePreview);return;}
      if(state.activeThreadId!==res.thread.id){state.compactEvents=[];state.compactionStatus=null;}
      state.activeThreadId=res.thread.id;updateHistoryLocation(res.thread.id);
      state.activeThread = Object.assign(res.thread, { running: true });
      state.threads=[state.activeThread,...state.threads.filter(thread=>thread.id!==res.thread.id)];
      bindPair(pair,res);connectThreadWs(res.thread.id);
      batch.forEach(releasePreview);
      renderThreads(new Set([res.thread.id]));
      renderStream();
      syncControlsUI();
      scrollBottom(true);
    } catch (err) {
      if(accepted){
        if(epoch!==navigation)return;
        try {
          if(state.activeThreadId)connectThreadWs(state.activeThreadId);
          else if(state.activePcSessionId)connectPcSessionWs(state.activePcSessionId);
          else throw err;
          showToast('消息已接收，正在重新同步会话，请勿重复发送');
        } catch(_){showToast('消息已接收，请刷新页面查看，不必重新发送');}
        return;
      }
      if(mode==='steer' && err instanceof TypeError){
        try {
          const receipt=await apiFetch(`/api/threads/${encodeURIComponent(targetId)}/messages/${turnId}/instructions/${requestId}`,{silent:true});
          if(receipt.instruction){batch.forEach(releasePreview);if(origin===draftKey())connectThreadWs(targetId);return;}
        } catch(_) {showToast('连接中断，无法核对追加回执；未自动重发，请先查看本轮记录');}
      }
      showToast('发送失败：'+(err.message || '请检查连接'));
      if(origin!==draftKey()){const old=drafts.get(origin)||{};storeDraft(origin,[rawDraft,old.text].filter(Boolean).join('\n'),[...batch,...(old.attachments||[])],[...activeQuotes,...(old.quotes||[])]);return;}
      state.messages=state.messages.filter(msg=>!pair.includes(msg));
      ta.value=[rawDraft,ta.value].filter(Boolean).join('\n');files=[...batch,...files];state.quotes=[...activeQuotes,...state.quotes];storeDraft();renderFiles();renderQuoteTray();renderStream();
      if(state.activeThreadId)connectThreadWs(state.activeThreadId);else if(state.activePcSessionId)connectPcSessionWs(state.activePcSessionId);
    } finally {pendingQuoteSlots=null;sending=false;syncComposerActions();if(stopQueued && epoch===navigation)stopActiveRun().catch(err=>showToast(err.message));}
  }
