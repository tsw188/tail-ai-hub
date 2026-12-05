  // 实时会话连接、本机同步与工作区切换。
  function previewUrl(file) {
    if(!previews.has(file)) previews.set(file,URL.createObjectURL(file));return previews.get(file);
  }
  function releasePreview(file) {if(previews.has(file)){URL.revokeObjectURL(previews.get(file));previews.delete(file);}}
  function waitingPair(text,batch=[]) {
    const prefix='tmp'+performance.now();
    const created_at=Date.now()/1000;
    return [{id:prefix+'u',role:'user',created_at,content:text,attachments:batch.map(file=>({name:file.name,is_image:file.type.startsWith('image/'),preview:file.type.startsWith('image/')?previewUrl(file):''}))},
      {id:prefix+'a',role:'assistant',created_at,model:state.selectedModel,engine:state.selectedEngine,status:'streaming',content:''}];
  }
  function bindPair(pair,result) {
    pair.forEach((msg,index)=>{
      const real=index?result.assistant_message:result.user_message, card=cards.get(msg.id);
      if(card){cards.delete(msg.id);cards.set(real.id,card);card.node.dataset.msgId=real.id;}
      Object.assign(msg,real);
    });
  }
  const retryDelays={threadWs:1000,pcWs:1000};
  function reconnectOnClose(ws,slot,id,current,connect) {
    ws.onclose=ev=>{
      if(state[slot]!==ws || state[current]!==id) return;
      const fast=ev?.code===4012 || ev?.code===1012, delay=fast?120:retryDelays[slot];
      if(!fast)retryDelays[slot]=Math.min(delay*2,10000);
      setTimeout(()=>{if(state[slot]===ws && state[current]===id)connect(id);},delay);
    };
  }
  let termAssets;
  function loadTerminalAssets() {
    if(!termAssets){
      const asset=(name,css=false)=>new Promise((resolve,reject)=>{
        const el=document.createElement(css?'link':'script'), url='/static/vendor/'+name+'?v=1.0.0-oss';
        if(css){el.rel='stylesheet';el.href=url;}else el.src=url;
        el.onload=resolve;el.onerror=()=>{el.remove();reject(new Error('终端组件加载失败，请重试'));};document.head.append(el);
      });
      termAssets=Promise.all([asset('xterm.css',true),asset('xterm.js').then(()=>asset('addon-fit.js'))]).catch(err=>{termAssets=null;throw err;});
    }return termAssets;
  }

  function connectThreadWs(tid, version, liveStamp) {
    if (state.threadWs) {
      try { state.threadWs.close(); } catch (_) {}
      state.threadWs = null;
    }
    if (!tid) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const stampQuery = validVersion(version) ? '&known_version='+version : (validVersion(liveStamp) ? '&live_stamp='+liveStamp : '');
    const ws = new WebSocket(`${proto}//${location.host}/ws/threads/${encodeURIComponent(tid)}?page=1&slim=1${stampQuery}`);
    state.threadWs = ws;
    reconnectOnClose(ws,'threadWs',tid,'activeThreadId',connectThreadWs);

    ws.onmessage = async (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (_) { return; }
      if(state.threadWs!==ws || tid!==state.activeThreadId) return;
      if(msg.type==='slot_redirect' && msg.thread_id===state.activeThreadId){
        retryDelays.threadWs=120;
        connectThreadWs(tid);
        return;
      }
      retryDelays.threadWs=1000;
      if(msg.type==='snapshot' && msg.unchanged){
        const okVer=validVersion(version)&&msg.version===version;
        const okLive=validVersion(liveStamp)&&msg.live_stamp===liveStamp;
        if(!okVer && !okLive)connectThreadWs(tid);
        return;
      }
      if (msg.type === 'snapshot' && msg.thread && msg.thread.id === state.activeThreadId) {
        state.compactEvents=msg.compact_events||[];state.compactionStatus=msg.compaction_status??null;syncCompactThread(msg.thread);
        applyQueueThread(msg.thread);
        resetHistory(msg);state.messages=msg.messages||[];
        renderStream();
        syncControlsUI();
        scrollBottom();
      } else if(['compact_started','compact_progress','compact_done'].includes(msg.type)){
        if(msg.type==='compact_done')handleCompactResult(msg.thread,{...msg.result,
          compaction_status:Object.hasOwn(msg,'compaction_status')?msg.compaction_status:msg.result?.compaction_status});
        else setCompactState(tid,msg.compacting_meta);
        renderThreads();renderStream();scrollBottom();
      } else if (msg.type === 'queue_updated') {
        const queued=msg.queued_turns || [];
        applyQueueThread({...state.activeThread,id:tid,queued_turns:queued,queued_count:queued.length,queue_paused:Boolean(msg.queue_paused)});
      } else if (msg.type === 'turn_instructions') {
        const m=state.messages.find(x=>x.id===msg.message_id);if(m){m.instructions=msg.instructions;if(cards.has(m.id))cards.get(m.id).sig=null;renderStream();}
      } else if (msg.type === 'queued_turn_started') {
        applyQueueThread(msg.thread || state.activeThread); mergeTurn(msg);
      } else if (msg.type === 'turn_started' && msg.thread_id === state.activeThreadId) {
        if (state.activeThread) state.activeThread.running = true;
        const m = state.messages.find((x) => x.id === msg.message_id);
        if (m) {
          m.exit_ip = msg.exit_ip || m.exit_ip;
          m.handoff_from = msg.handoff_from || m.handoff_from;
        }
        renderStream();
      } else if ((msg.type === 'turn_update' || msg.type === 'turn_heartbeat' || msg.type === 'turn_telemetry') && msg.thread_id === state.activeThreadId) {
        const heartbeat=msg.type==='turn_heartbeat';
        const m=state.messages.find(x=>x.id===msg.message_id)
          || (heartbeat ? state.messages.findLast(x=>x.role==='assistant' && x.status==='streaming') : null);
        if (m) {
          let contentChanged = false;
          if (msg.content != null && msg.content !== m.content) { m.content = msg.content; contentChanged = true; }
          if (msg.thinking != null && msg.thinking !== m.thinking) { m.thinking = msg.thinking; contentChanged = true; }
          if (Array.isArray(msg.tool_events)) { m.tool_events = msg.tool_events; contentChanged = true; }
          if (Array.isArray(msg.subagent_runs)) { m.subagent_runs = msg.subagent_runs; if(cards.has(m.id))cards.get(m.id).sig=null; contentChanged = true; }
          if (msg.exit_ip) m.exit_ip = msg.exit_ip;
          m.status = 'streaming';
          if(msg.telemetry){
            m.stage_metrics=msg.telemetry.stage_metrics || msg.telemetry;
            for(const key of ['input_tokens','cached_tokens','output_tokens','reasoning_tokens','cost_usd'])if(msg.telemetry[key]!=null)m[key]=msg.telemetry[key];
            // 实时上下文、阶段与步进快照：短会话不会裁剪 stage_metrics，需读顶层字段。
            if(msg.telemetry.elapsed_ms!=null)m._liveElapsedMs=msg.telemetry.elapsed_ms;
            const phase=msg.telemetry.current_phase || m.stage_metrics?.current_phase;
            if(phase)m._livePhase=phase;
            if(msg.telemetry.last_api_step)m._lastApiStep=msg.telemetry.last_api_step;
            if('prev_api_step_input' in msg.telemetry)m._prevApiStepInput=msg.telemetry.prev_api_step_input;
          }
          if (contentChanged || msg.telemetry || msg.type === 'turn_update') scheduleTurn(m);
        }
        if (m || heartbeat) {
          if (typeof syncStreamingMeters === 'function') syncStreamingMeters(); else syncControlsUI();
        }
      } else if (msg.type === 'turn_done' && msg.thread_id === state.activeThreadId) {
        const finished=state.messages.find(item=>item.id===msg.message_id);
        const row={...state.threads.find(item=>item.id===tid),...state.activeThread,...msg.thread};
        notifyInbox({...row,id:tid,running:msg.thread?.running??false,last_status:msg.status,last_msg_id:msg.message_id??row.last_msg_id,
          last_preview:finished?.content||row.last_preview,error_text:msg.error_text||finished?.error_text},msg.status);
        if(finished){finished.status=msg.status||'done';scheduleTurn(finished,true);}
        refreshSlashDirectory(true);
        scheduleDiff(true);
        nativeHaptic();
        state.usageStale = true;
        if (usageVisible()) void refreshUsageView(false);
        if (state.uiPrefs.drawer_open) void loadDrawerUsage(false);
        if(visiblePage())await selectThread(state.activeThreadId, false);
        else state.hiddenFinishedId=msg.thread_id;
      }
    };
  }

  function closePcSessionWs() {
    if (state.pcWs) {
      try { state.pcWs.close(); } catch (_) {}
      state.pcWs = null;
    }
  }

  function connectPcSessionWs(sid, version) {
    closePcSessionWs();
    if (!sid) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/ws/pc-sessions/${encodeURIComponent(sid)}?page=1&slim=1${validVersion(version)?'&known_version='+version:''}`);
    state.pcWs = ws;
    reconnectOnClose(ws,'pcWs',sid,'activePcSessionId',connectPcSessionWs);
    ws.onmessage = async (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (_) { return; }
      if(state.pcWs!==ws) return;
      retryDelays.pcWs=1000;
      if(msg.type==='snapshot' && msg.unchanged){if(!validVersion(version)||msg.version!==version)connectPcSessionWs(sid);return;}
      if (msg.type === 'snapshot' && msg.session && msg.session.id === state.activePcSessionId) {
        state.activePcSession = msg.session;
        resetHistory(msg);state.messages=msg.messages||[];
        if (msg.host) state.pcHosts = [msg.host, ...state.pcHosts.filter((h) => h.host_id !== msg.host.host_id)];
        renderStream();
        syncControlsUI();
        scrollBottom();
      } else if (msg.type === 'queue_updated') {
        Object.assign(state.activePcSession,msg);renderQueueTray();
      } else if (msg.type === 'error') { showToast(msg.message);
      } else if (msg.type === 'turn_started' && msg.session_id === state.activePcSessionId) {
        const row=state.pcSessions.find(item=>item.id===msg.session_id);
        if(row){row.running=true;row.taskRun=row.last_started_at=Date.now()/1000;state.pcUnreadDone.delete(row.id);renderThreads();}
        if (state.activePcSession) Object.assign(state.activePcSession,{running:true,active_turn_id:msg.active_turn_id});
        if(msg.assistant_message)mergeTurn(msg);
        renderStream();
      } else if ((msg.type === 'turn_update' || msg.type === 'turn_heartbeat' || msg.type === 'turn_telemetry') && msg.session_id === state.activePcSessionId) {
        const m = state.messages.find((x) => x.id === msg.message_id);
        if (m) {
          let contentChanged = false;
          if (msg.content != null && msg.content !== m.content) { m.content = msg.content; contentChanged = true; }
          if (msg.thinking != null && msg.thinking !== m.thinking) { m.thinking = msg.thinking; contentChanged = true; }
          if (Array.isArray(msg.tool_events)) { m.tool_events = msg.tool_events; contentChanged = true; }
          m.status = 'streaming';
          if(msg.telemetry){
            m.stage_metrics=msg.telemetry.stage_metrics || msg.telemetry;
            for(const key of ['input_tokens','cached_tokens','output_tokens','reasoning_tokens','cost_usd'])if(msg.telemetry[key]!=null)m[key]=msg.telemetry[key];
            // 实时上下文、阶段与步进快照：短会话不会裁剪 stage_metrics，需读顶层字段。
            if(msg.telemetry.elapsed_ms!=null)m._liveElapsedMs=msg.telemetry.elapsed_ms;
            const phase=msg.telemetry.current_phase || m.stage_metrics?.current_phase;
            if(phase)m._livePhase=phase;
            if(msg.telemetry.last_api_step)m._lastApiStep=msg.telemetry.last_api_step;
            if('prev_api_step_input' in msg.telemetry)m._prevApiStepInput=msg.telemetry.prev_api_step_input;
          }
          if (typeof syncStreamingMeters === 'function') syncStreamingMeters(); else syncControlsUI();
          if (contentChanged || msg.telemetry || msg.type === 'turn_update') scheduleTurn(m);
        }
      } else if (msg.type === 'turn_done' && msg.session_id === state.activePcSessionId) {
        const finished=state.messages.findLast(item=>item.role==='assistant' && item.status==='streaming');
        const listRow=state.pcSessions.find(item=>item.id===sid);
        const row=listRow||state.activePcSession;
        const status=msg.status || (msg.ok===false?'error':'done');
        const ended={...pcCompletionTiming(row),running:false,last_status:status};
        if(status!=='cancelled' && (row?.last_status!=='cancelled'||row.running))notifyInbox({...state.activePcSession,...row,id:sid,running:false,last_status:status,
          taskRun:row?.taskRun??row?.last_started_at??row?.source_updated_at,last_preview:finished?.content||row?.last_preview,error_text:msg.error_text},status,'pc');
        if(listRow){
          if (listRow.running) {
            retainFinishedPcRow(listRow);
            if (!visiblePage() && status !== 'cancelled') state.pcUnreadDone.set(sid, isUnsuccessful(ended) ? 2 : 1);
          }
          Object.assign(listRow,ended);
          renderThreads();
        }
        if(finished){finished.status=status;if(msg.error_text)finished.error_text=msg.error_text;scheduleTurn(finished,true);}
        refreshSlashDirectory(true);
        nativeHaptic();
        await selectPcSession(sid, false);
        await refreshPcSessions(false);
      }
    };
  }

  function cleanSessionTitle(title, fallback = '未命名会话') {
    return String(title ?? '').replace(/^(?:\s*@\[Quote\])+\s*/i, '').trim() || fallback;
  }

  function pcCompletionTiming(row, endedAt = Date.now()/1000) {
    const startedAt = positive(row?.last_started_at);
    return {last_done_at: endedAt, last_duration_ms: startedAt ? Math.max(0, Math.round((endedAt-startedAt)*1000)) : 0};
  }
  function retainFinishedPcRow(session) {
    if (!runningOnly || quickFilterScope !== 'pc') return;
    const key = quickFilterKey(session, true);
    if (!runningViewOrder.has(key)) runningViewOrder.set(key, false);
  }
  function applyPcSessionList(sessions) {
    const previous = new Map(state.pcSessions.map(item => [item.id, item]));
    for (const session of sessions) {
      const prev = previous.get(session.id);
      if (session.running) {
        session.last_started_at ||= (prev?.running && prev.last_started_at) || session.source_updated_at || Date.now()/1000;
        session.taskRun = session.last_started_at;
        state.pcUnreadDone.delete(session.id);
        continue;
      }
      session.taskRun = prev?.taskRun ?? prev?.last_started_at ?? prev?.source_updated_at;
      if (prev?.running) {
        retainFinishedPcRow(session);
        const updatedAt = positive(session.source_updated_at || session.updated_at);
        const timing = pcCompletionTiming(prev, updatedAt > positive(prev.last_started_at) ? updatedAt : undefined);
        if (!(state.activePcSessionId === session.id && visiblePage())) state.pcUnreadDone.set(session.id, isUnsuccessful(session) ? 2 : 1);
        if (session.last_status !== 'cancelled') notifyInbox(session, isUnsuccessful(session) ? session.last_status : 'done', 'pc');
        session.last_done_at ||= timing.last_done_at;
        session.last_duration_ms ??= timing.last_duration_ms;
      } else if (prev) {
        // 旧版列表不返回结束字段，保留上一轮已从实时事件得知的状态与耗时。
        for (const key of ['last_status', 'last_done_at', 'last_duration_ms']) {
          if (session[key] == null && prev[key] != null) session[key] = prev[key];
        }
      }
    }
    state.pcSessions = sessions;
  }
  let pcListRequest;
  function refreshPcSessions(showError=false,silent=false){return pcListRequest ||= fetchPcSessions(showError,silent).finally(()=>{pcListRequest=null;});}
  async function fetchPcSessions(showError,silent=false) {
    try {
      const data = await apiFetch('/api/pc/sessions?limit=150', {silent});
      state.pcHosts = data.hosts || [];
      applyPcSessionList(data.sessions || []);
      state.pcSessionsLoaded=true;state.pcSessionsDeferred=false;
      state.pcSessionCount=data.session_count ?? data.hosts?.reduce((sum,h)=>sum+(h.session_count||0),0) ?? state.pcSessions.length;
      if(state.sideScope==='pc'||effectiveSidebarGroupBy()==='env')renderThreads();else syncPcStatusUI();
      syncControlsUI();
    } catch (err) {
      if (showError) showToast(err.message || '刷新本机会话失败');
    }
  }

  async function triggerPcSyncNow({ silent = false, refreshActive = true } = {}) {
    if (state.pcSyncInFlight) return null;
    state.pcSyncInFlight = true;
    const topBtn = $('topPcPullBtn');
    const topLbl = $('topPcPullLabel');
    const miniBtn = $('pcRefreshBtn');
    if (!silent && topBtn) {topBtn.classList.add('is-busy');topBtn.title='正在拉取本机会话…';topBtn.setAttribute('aria-busy','true');}
    if (!silent && miniBtn) miniBtn.classList.add('is-busy');
    if (topLbl && !silent) topLbl.textContent = '拉取中…';

    try {
      const host = primaryPcHost();
      const res = await apiFetch('/api/pc/sync-now', {
        method: 'POST', silent: Boolean(silent),
        body: JSON.stringify({ host_id: host ? host.host_id : '' })
      });
      if (res.hosts) state.pcHosts = res.hosts;
      if (res.sessions && !state.pcSessionsDeferred) applyPcSessionList(res.sessions);
      state.pcSessionCount=res.session_count ?? res.hosts?.reduce((sum,h)=>sum+(h.session_count||0),0) ?? state.pcSessionCount;
      if(state.sideScope==='pc'){renderThreads();syncControlsUI();}else syncPcStatusUI();

      if (refreshActive && state.activePcSessionId && !state.activePcSession?.running) {
        const det = await apiFetch(`/api/pc/sessions/${encodeURIComponent(state.activePcSessionId)}`).catch(() => null);
        if (det && det.session) {
          state.activePcSession = det.session;
          state.messages = det.messages || [];
          renderStream();
          syncControlsUI();
        }
      }

      if (topLbl) {
        if (!res.online) {
          topLbl.textContent = silent ? '拉取本机' : '本机离线';
        } else if (Number(res.synced || 0) > 0) {
          topLbl.textContent = `已拉取 +${res.synced}`;
        } else {
          topLbl.textContent = silent ? '拉取本机' : '已是最新';
        }
        if (topLbl.textContent !== '拉取本机') {
          setTimeout(() => {
            if ($('topPcPullLabel') && !state.pcSyncInFlight) $('topPcPullLabel').textContent = '拉取本机';
          }, 2200);
        }
      }
      return res;
    } catch (err) {
      if (!silent && topLbl) {
        topLbl.textContent = '拉取失败';
        setTimeout(() => {
          if ($('topPcPullLabel') && !state.pcSyncInFlight) $('topPcPullLabel').textContent = '拉取本机';
        }, 2200);
      }
      return null;
    } finally {
      state.pcSyncInFlight = false;
      if(topBtn){topBtn.title=topLbl?.textContent||'拉取本机会话';topBtn.setAttribute('aria-busy','false');}
      if (topBtn) topBtn.classList.remove('is-busy');
      if (miniBtn) miniBtn.classList.remove('is-busy');
    }
  }

  function selectPcSession(sid,reconnect=true){return selectConversation(sid,true,reconnect,loadPcSession);}
  async function loadPcSession(sid, reconnect) {
    if (visiblePage()) clearPcSessionUnread(sid);
    if (state.threadWs) {
      try { state.threadWs.close(); } catch (_) {}
      state.threadWs = null;
    }
    const epoch=reconnect?beginSelection(sid,true):navigation;
    const path=`/api/pc/sessions/${encodeURIComponent(sid)}`, result=await conversationData(path,epoch);
    const data=result?.unchanged?detailCache.get(path):result;
    if(!data || navigation!==epoch || state.activePcSessionId!==sid)return;
    state.activePcSessionId = null;
    state.activePcSession = null;
    state.activeThreadId = null;
    state.activeThread = null;
    state.activePcSessionId = data.session.id;
    state.activePcSession = data.session;
    if(!result.unchanged || renderedPath!==path || renderedVersion!==data.version)state.messages=data.messages?.slice()||[];
    resetHistory(data);
    if (data.host) {
      state.pcHosts = [data.host, ...state.pcHosts.filter((h) => h.host_id !== data.host.host_id)];
    }
    const choice = pcChoices.get(sid);
    if (choice && (isLegacyProvider(choice.preferred_engine) || state.engines.some(e => e.id === choice.preferred_engine))) {
      restoreComposerChoice(choice.preferred_engine,choice.preferred_model,choice.preferred_effort,true);
    } else if (data.session.engine && (isLegacyProvider(data.session.engine) || state.engines.some(e => e.id === data.session.engine))) {
      restoreComposerChoice(data.session.engine,'','',true);
    }
    const host = primaryPcHost();
    if (!(host && host.mode === 'B' && host.ws_connected && state.pcTargetMode === 'B')) {
      state.pcTargetMode = 'A';
    }
    finishConversationView(epoch,reconnect,data.version,result.unchanged);
    if (reconnect) {updateHistoryLocation(null);rememberOpen(sid,true);connectPcSessionWs(sid,data.version); }
  }

  function pcContent(wantUnlockB = false) {
    const host = primaryPcHost();
    const isOnline = Boolean(host && host.online);
    const isWs = Boolean(host && host.ws_connected);
    const isModeB = Boolean(host && host.mode === 'B' && isWs);
    const syncTimeStr = host && host.last_sync_at
      ? new Date(host.last_sync_at * 1000).toLocaleString('zh-CN', { hour12: false })
      : '尚未同步';
    const remMin = isModeB ? Math.max(1, Math.ceil((host.mode_b_remaining_sec || 60) / 60)) : 0;
    const caps = (host && host.capabilities) || {};
    const localEngs = (caps.engines || []).join(' / ') || 'codex / claude / agy';

    const statusBadge = !host
      ? `<span class="subtle-tag">尚未连接电脑</span>`
      : (isModeB
          ? `<span class="subtle-tag is-ok">模式 B · 本机执行（剩余约 ${remMin} 分钟）</span>`
          : (isOnline
              ? `<span class="subtle-tag is-accent">模式 A · 在线同步</span>`
              : `<span class="subtle-tag">电脑离线 · 可查看已同步会话</span>`));

    const unlockFormHtml = (host && isWs && !isModeB)
      ? `<form id="pcUnlockBForm" class="custom-form-box" style="margin-top:6px;">
           <div style="font-weight:600;font-size:13px;">临时开启模式 B（本机直接执行）</div>
           <div style="font-size:12px;color:var(--ink-2);line-height:1.55;">
             输入仅保存在你 Windows 电脑本地的<strong>独立解锁 PIN</strong>（云端不保存此 PIN），即可临时允许手机把指令发回电脑原目录调用本地 CLI（<code>${escapeHtml(localEngs)}</code>），到期自动退回只读模式 A。
           </div>
           <div class="form-grid-2">
             <div>
               <label class="field-label" for="pcPinInp">本机独立解锁 PIN</label>
               <input id="pcPinInp" type="password" class="clean-input" placeholder="输入电脑端配置的 PIN" required autocomplete="off" />
             </div>
             <div>
               <label class="field-label" for="pcTtlSel">自动锁回模式 A 时长</label>
               <input type="hidden" id="pcTtlSel" value="60"><div class="effort-pills">${[30,60,120,240].map(ttl=>`<button type="button" class="mini-seg ${ttl===60?'is-active':''}" data-ttl="${ttl}">${ttl} 分钟</button>`).join('')}</div>
             </div>
           </div>
           <div id="pcUnlockErr" class="err-msg" hidden></div>
           <button type="submit" class="solid-btn" id="pcUnlockSubmitBtn">验证 PIN 并开启模式 B</button>
         </form>`
      : (isModeB
          ? `<div class="custom-form-box is-mode-b-box">
               <div class="sheet-sec-bar">
                 <div class="setting-copy">
                   <div class="pc-mode-b-title"><span class="btn-ic">${ICONS.monitor}</span><span>模式 B · 本机执行已开启</span></div>
                   <small>可用引擎：<code>${escapeHtml(localEngs)}</code> · 剩余约 ${remMin} 分钟自动退回模式 A</small>
                 </div>
                 <button type="button" class="soft-btn is-danger" id="pcSheetLockABtn">切回只读模式</button>
               </div>
             </div>`
          : `<div class="custom-form-box">
               <div class="quota-note" style="color:var(--ink-2);line-height:1.6;">
                 电脑未连接，可能已休眠。你仍可查看已同步的会话，选择<strong>「云端接力」</strong>在云端无缝继续对话。
               </div>
             </div>`);

    return `<div class="pc-setting-stack">
         <div class="quota-card">
           <div class="quota-head">
             <div class="quota-brand">
               <span class="btn-ic is-accent">${ICONS.monitor}</span>
               <span>${escapeHtml(host ? host.host_label : 'Windows 本机')}</span>
               ${statusBadge}
             </div>
             <button type="button" class="soft-btn is-sm" id="pcSheetRefreshBtn"><span class="btn-ic">${ICONS.refresh}</span><span>刷新同步</span></button>
           </div>
           <div class="pc-meta-chips mono">
             <span>已归档 ${host ? host.session_count : 0} 条</span>
             <span>最近同步 ${escapeHtml(syncTimeStr)}</span>
           </div>
           <ul class="apk-features">
             <li><strong>模式 A（只读同步）</strong>：电脑不开放入站端口，也不执行远程命令。系统会将 AGY / Codex / Claude 会话增量同步至云端工作台。</li>
             <li><strong>模式 B（限时本机执行）</strong>：可在电脑上开启，或在电脑在线时输入 PIN 临时开启，在原工作目录中读写代码。</li>
           </ul>
         </div>
         ${unlockFormHtml}
       </div>`;
  }

  function selectThread(tid,reconnect=true){return selectConversation(tid,false,reconnect,loadThread);}
  async function loadThread(tid, reconnect) {
    if(visiblePage())markThreadRead(tid);
    const epoch=reconnect?beginSelection(tid,false):navigation;
    const path=`/api/threads/${encodeURIComponent(tid)}`, result=await conversationData(path,epoch);
    const data=result?.unchanged?detailCache.get(path):result;
    if(!data || navigation!==epoch || state.activeThreadId!==tid)return;
    state.activeThreadId = data.thread.id;
    if (currentChoice?.id === tid) Object.assign(data.thread, currentChoice.choice);
    state.activeThread = data.thread;
    state.compactEvents=data.compact_events||[];state.compactionStatus=data.compaction_status??null;syncCompactThread(data.thread);
    if(!result.unchanged || renderedPath!==path || renderedVersion!==data.version)state.messages=data.messages?.slice()||[];
    resetHistory(data);
    restoreComposerChoice(data.thread.preferred_engine || state.uiPrefs.last_engine || 'agy',
      data.thread.preferred_model,data.thread.preferred_effort,reconnect);
    state.selectedExit = data.thread.preferred_exit || 'auto';
    state.permissionMode = data.thread.permission_mode || 'auto';
    state.workspaceDir = data.thread.workspace_dir || state.workspaceDir;

    finishConversationView(epoch,reconnect,data.version,result.unchanged);
    if (reconnect) {updateHistoryLocation(tid);rememberOpen(tid,false);connectThreadWs(tid,data.version,data._liveStamp); }
  }

  async function startFreshCanvas(targetWorkspaceDir = '') {
    const removedSelection = (state.activeThreadId && !state.threads.some(item => item.id === state.activeThreadId)) ||
      (state.activePcSessionId && !state.pcSessions.some(item => item.id === state.activePcSessionId));
    closeMeter();
    closeBranch();
    stopIdleDetail();
    detailController?.abort();selection=null;currentChoice=null;
    storeDraft();navigation++;loadingConversation=false;resetHistory();
    closePcSessionWs();
    state.activePcSessionId = null;
    state.activePcSession = null;
    if (state.threadWs) {
      try { state.threadWs.close(); } catch (_) {}
      state.threadWs = null;
    }
    state.activeThreadId = null;
    state.activeThread = null;
    state.messages = [];
    state.compactEvents=[];state.compactionStatus=null;
    restoreDraft('new');updateHistoryLocation(null);
    if (targetWorkspaceDir) {
      state.workspaceDir = targetWorkspaceDir;
      saveUiPrefs({ last_workspace_dir: targetWorkspaceDir });
    }
    // 开启新对话时优先沿用上次使用的引擎、模型、思考强度与出口
    applyLastUsedModelPrefs();
    if(removedSelection)renderThreads();else syncSelectedRow();
    renderStream();
    syncControlsUI();
    toggleMobileSidebar(false);
    if ($('promptInput')) {
      try { $('promptInput').focus(); } catch (_) {}
    }
  }
