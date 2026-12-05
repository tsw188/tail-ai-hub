  // 原生终端、登录、启动数据与交互辅助。
  function closeImagePreview(){const overlay=$('imageOverlay');overlay.hidden=true;overlay.classList.remove('is-zoomed');}
  function refitPty() {
    if (!$('ptyOverlay').hidden && state.fitAddon && state.xterm) {
      try {
        const size=window.innerWidth<768?12.5:13.5;
        if(state.xterm.options.fontSize!==size)state.xterm.options.fontSize=size;
        state.fitAddon.fit();
        if (state.ptyWs && state.ptyWs.readyState === WebSocket.OPEN) {
          state.ptyWs.send(JSON.stringify({ type: 'resize', cols: state.xterm.cols, rows: state.xterm.rows }));
        }
      } catch (_) {}
    }
  }

  let ptyCopyUrlTimer;
  async function copyPtyAuthUrl() {
    const button = $('ptyCopyUrlBtn');
    const url = button.dataset.url || $('ptyOpenUrlBtn').getAttribute('href');
    if (!url || url === '#') return;
    if (!await copyTextSafe(url)) {
      showToast('复制失败，请右键「打开官方授权页」复制链接');
      return;
    }
    clearTimeout(ptyCopyUrlTimer);
    button.textContent = '已复制';
    ptyCopyUrlTimer = setTimeout(() => { button.textContent = '复制链接'; }, 1400);
  }

  async function openPtyDrawer(initCmd = '', exitOverride = '', delayedSlash = '', engine = '', account = '') {
    closeSheet();
    toggleMobileSidebar(false);
    if(engine && !account)account=!$('ptyOverlay').hidden && state.ptyAccountEngine===engine ? state.ptyAccountId : engineGroup(engine).active;
    state.ptyAccountEngine=engine;state.ptyAccountId=account;
    state.ptyNeedsRefresh=Boolean(engine || /\b(login|auth|doctor)\b/i.test(initCmd || ''));
    const title=$('ptyOverlay').querySelector('.pty-heading');
    if(title)title.textContent=engine?cleanEngineTitle(engine)+' · '+accountName(engine,account):'原生终端';
    const cwdChip = $('ptyCwdChip');
    if (cwdChip) {
      const rawDir = String(state.workspaceDir || '').replace(/\/+$/, '');
      const shortDir = rawDir ? (rawDir.split('/').pop() || rawDir) : '';
      cwdChip.hidden = !shortDir;
      cwdChip.textContent = shortDir ? `~/${shortDir}` : '';
      cwdChip.title = rawDir ? `工作目录：${rawDir}` : '';
    }
    const conn = $('ptyConnState');
    if (conn) {
      conn.textContent = '连接中…';
      conn.classList?.remove?.('is-online', 'is-offline');
    }
    const loginMenu = $('ptyLoginMenu');
    if (loginMenu) loginMenu.hidden = true;
    $('ptyLoginMenuBtn')?.setAttribute?.('aria-expanded', 'false');
    $('ptyOverlay').hidden = false;
    $('ptyAuthBar').hidden = true;
    $('ptyAuthCodeBox').hidden = true;
    $('ptyCopyCodeBtn').hidden = true;
    $('ptyOpenUrlBtn').hidden = true;
    $('ptyOpenUrlBtn').href = '#';
    const copyUrlBtn = $('ptyCopyUrlBtn');
    if (copyUrlBtn) {
      clearTimeout(ptyCopyUrlTimer);
      copyUrlBtn.hidden = true;
      copyUrlBtn.dataset.url = '';
      copyUrlBtn.textContent = '复制链接';
    }
    if ($('ptyAuthPasteForm')) $('ptyAuthPasteForm').hidden = true;

    if (exitOverride && exitOverride !== 'auto') {
      state.ptyExitId = exitOverride;
      syncControlsUI();
    }

    const finish = requestFeedback(true);
    try {await loadTerminalAssets();}catch(err){showToast(err.message);return;}finally{finish();}
    if($('ptyOverlay').hidden)return;
    if (!state.xterm && window.Terminal) {
      const term = new window.Terminal({
        cursorBlink: true,
        fontSize: window.innerWidth < 768 ? 12.5 : 13.5,
        fontFamily: 'JBMonoVar, ui-monospace, Menlo, Consolas, monospace',
        theme: { background: '#0d1017', foreground: '#e2e8f0', cursor: '#818cf8' }
      });
      const fit = window.FitAddon ? new window.FitAddon.FitAddon() : null;
      if (fit) term.loadAddon(fit);
      term.open($('xtermMount'));
      if (fit) { try { fit.fit(); } catch (_) {} }
      term.onData((data) => {
        if (state.ptyWs && state.ptyWs.readyState === WebSocket.OPEN) {
          state.ptyWs.send(JSON.stringify({ type: 'input', data }));
        }
      });
      state.xterm = term;
      state.fitAddon = fit;
    } else if (state.xterm) {
      state.xterm.clear();
    }

    if (state.ptyWs) {
      try { state.ptyWs.close(); } catch (_) {}
      state.ptyWs = null;
    }

    const cols = state.xterm ? state.xterm.cols : 100;
    const rows = state.xterm ? state.xterm.rows : 28;
    const qs = new URLSearchParams({
      cols: String(cols),
      rows: String(rows),
      cwd: state.workspaceDir || '',
      exit_id: state.ptyExitId || 'direct',
      ...(engine?{engine,account:account||engineGroup(engine).active}:{}),
      cmd: initCmd || ''
    });
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/ws/pty?${qs.toString()}`);
    state.ptyWs = ws;

    ws.onopen = () => {
      const c = $('ptyConnState');
      if (c && state.ptyWs === ws) {
        c.textContent = '已就绪';
        c.classList?.remove?.('is-offline');
        c.classList?.add?.('is-online');
      }
      if (delayedSlash) {
        setTimeout(() => {
          if (state.ptyWs === ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'input', data: delayedSlash + '\r' }));
          }
        }, 1600);
      }
    };

    ws.onclose = () => {
      const c = $('ptyConnState');
      if (c && state.ptyWs === ws) {
        c.textContent = '已断开';
        c.classList?.remove?.('is-online');
        c.classList?.add?.('is-offline');
      }
    };

    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (_) { return; }
      if (msg.type === 'output' && state.xterm) {
        state.xterm.write(msg.data);
      } else if (msg.type === 'auth_helper') {
        state.ptyNeedsRefresh = true;
        $('ptyAuthBar').hidden = false;
        if (msg.code) {
          $('ptyAuthCodeBox').hidden = false;
          $('ptyAuthCode').textContent = msg.code;
          $('ptyCopyCodeBtn').hidden = false;
          $('ptyCopyCodeBtn').dataset.code = msg.code;
        }
        if (msg.url) {
          $('ptyOpenUrlBtn').hidden = false;
          $('ptyOpenUrlBtn').href = msg.url;
          if (copyUrlBtn) {
            copyUrlBtn.dataset.url = msg.url;
            copyUrlBtn.hidden = false;
          }
          if ($('ptyAuthPasteForm') && !msg.code) {
            $('ptyAuthPasteForm').hidden = false;
          }
        }
        setTimeout(refitPty, 60);
      }
    };

    setTimeout(() => {
      refitPty();
      if (state.xterm && !isTouchLayout()) state.xterm.focus();
    }, 120);
  }

  async function closePtyDrawer() {
    const accountEngine=state.returnAccountPanel;state.returnAccountPanel='';
    const shouldRefresh = Boolean(state.ptyNeedsRefresh || accountEngine);
    state.ptyNeedsRefresh = false;
    $('ptyOverlay').hidden = true;
    if(accountEngine)accountPanel(accountEngine,engineGroup(accountEngine));
    if (state.ptyWs) {
      try { state.ptyWs.close(); } catch (_) {}
      state.ptyWs = null;
    }
    if (!shouldRefresh) return;
    clearUsageSnapshot();
    const res = await apiFetch('/api/engines/refresh', { method: 'POST', silent: true }).catch(() => null);
    if (res && res.engines) {
      replaceEngines(res.engines);
      if (res.engine_accounts) state.engineAccounts = res.engine_accounts;
      state.gatewayBindings = res.gateway_bindings || {};
      if (res.custom_providers) state.customProviders = res.custom_providers;
      if (res.glm_config) state.glmConfig = res.glm_config;
      if (res.kimi_config) state.kimiConfig = res.kimi_config;
      if (res.muse_config) state.museConfig = res.muse_config;
      syncControlsUI();
    }
  }

  function triggerAuthForEngine(eid) {
    if (eid === 'glm') {
      openGlmKeySheet();
      return;
    }
    if (eid === 'kimi') {
      openKimiKeySheet();
      return;
    }
    if (String(eid).startsWith('custom_')) {
      loadCustomDraftFromId(eid);
      refreshCustomPane();
      openCustomManagerSheet();
      return;
    }
    loginEngineInPty(eid);
  }

  function loginEngineInPty(eid, account) {
    if (eid === 'factory-status') {
      openNativeTuiUsageInPty('droid');
      return;
    }
    if (eid === 'glm') {
      openGlmKeySheet();
      return;
    }
    const spec = getEngineSpec(eid);
    openPtyDrawer(spec.login_cmd || eid, spec.default_exit || 'direct', '', eid, account);
  }

  function openNativeTuiUsageInPty(eid) {
    const spec = getEngineSpec(eid);
    const exitId = spec.default_exit || 'direct';
    if (eid === 'droid') {
      const cmd = state.engines.find((engine) => engine.id === 'droid')?.login_cmd || '"$HOME/.local/bin/droid"';
      openPtyDrawer(`timeout 15 ${cmd} doctor --checks auth --timeout 5000`, exitId, '', eid);
    } else if (eid === 'agy') {
      openPtyDrawer('agy', exitId, '/usage', eid);
    } else if (eid === 'claude') {
      openPtyDrawer('claude', exitId, '/usage', eid);
    } else if (eid === 'kimi') {
      openPtyDrawer('kimi', exitId, '/usage', eid);
    } else if (eid === 'pi' || eid === 'openclaw') {
      openPtyDrawer(spec.login_cmd, exitId, '', eid);
    } else if (eid === 'muse') {
      openPtyDrawer('muse usage', exitId, '', eid);
    } else {
      openPtyDrawer('codex', exitId, '/status', eid);
    }
  }

  function resetCustomDraft() {
    state.customDraft = {
      id: '',
      name: '',
      protocol: 'openai',
      default_exit: 'direct',
      base_url: '',
      api_key: '',
      models: [],
      default_model: ''
    };
  }

  function syncCustomDraftInputs() {
    if ($('cpNameInp')) state.customDraft.name = $('cpNameInp').value;
    if ($('cpUrlInp')) state.customDraft.base_url = $('cpUrlInp').value;
    if ($('cpKeyInp')) state.customDraft.api_key = $('cpKeyInp').value;
  }

  async function loadGatewayDiscover(force = false) {
    if (state.gatewayDiscoverLoading || state.gatewayBusy || (state.gatewayDiscover && !force)) return;
    const previous = state.gatewayBindings;
    state.gatewayDiscoverLoading = true;
    state.gatewayError = '';
    redrawGatewayDiscover();
    try {
      const res = await apiFetch('/api/gateways/discover' + (force ? '?force=true' : ''), {silent: true});
      state.gatewayDiscover = res;
      if (res.gateway_bindings && state.gatewayBindings===previous && JSON.stringify(res.gateway_bindings)!==JSON.stringify(previous)) {
        state.gatewayBindings = res.gateway_bindings;
        redrawGatewaySaved();
      }
    } catch (err) {
      if(!state.gatewayBusy)state.gatewayError = err.status === 404 ? '当前服务尚未加载网关接口。' : err.message || '网关发现失败';
    } finally {
      state.gatewayDiscoverLoading = false;
      redrawGatewayDiscover();
    }
  }

  function loadCustomDraftFromId(pid) {
    const found = (state.customProviders || []).find((x) => x.id === pid);
    if (pid === officialId) {
      resetCustomDraft();
      Object.assign(state.customDraft, {id: officialId, base_url: openAIBase, default_exit: found?.default_exit || 'direct'});
      return;
    }
    if (!found) {
      resetCustomDraft();
      return;
    }
    state.customDraft = {
      id: found.id,
      name: found.name || '',
      protocol: normalizeGatewayProtocol(found.protocol),
      default_exit: found.default_exit || 'direct',
      base_url: found.base_url || '',
      api_key: '',
      models: [...(found.models || [])],
      default_model: found.default_model || ''
    };
  }

  const whenIdle=work=>window.requestIdleCallback?window.requestIdleCallback(work,{timeout:1000}):setTimeout(work,16);
  let desktopSyncScheduled=false;
  async function fetchBootstrapData() {
    const pre = typeof window !== 'undefined' ? window.__tailaiBootstrapPreload : null;
    if (pre) {
      window.__tailaiBootstrapPreload = null;
      try {
        const resp = await pre;
        if (resp) {
          if (resp.status === 401) {
            stopIdleDetail(); detailCache.clear();
            $('lockOverlay').hidden = false;
            throw new Error('需要口令解锁');
          }
          if (resp.ok) return await resp.json();
        }
      } catch (err) {
        if (err && err.message === '需要口令解锁') throw err;
      }
    }
    return apiFetch('/api/bootstrap');
  }
  async function loadBootstrap() {
    const data = await fetchBootstrapData();
    whenIdle(()=>{try{
      const {engines,workspaces,exits}=data;
      const fields='id title workspace_dir parent_thread_id pinned queued_count running unread_done last_started_at last_done_at last_duration_ms total_tokens updated_at created_at'.split(' ');
      const threads=(data.threads||[]).slice(0,40).map(row=>Object.fromEntries(fields.map(key=>[key,row[key]])));
      localStorage.setItem('tailai:shell:v17',JSON.stringify({engines,workspaces,exits,threads}));
    }catch(_){}});
    state.threadHistoryEnabled = data.thread_history_enabled === true;
    state.engineAccounts = data.engine_accounts;
    state.gatewayBindings = data.gateway_bindings || {};
    state.contextWindows = data.context_windows;
    state.turnControls = data.turn_controls === 1;
    state.slashCaps = data.slash_capabilities || {};
    replaceEngines(data.engines || []);
    state.customProviders = data.custom_providers || [];
    state.glmConfig = data.glm_config || state.glmConfig;
    state.kimiConfig = data.kimi_config || state.kimiConfig;
    // 同步常驻主动任务 (Dots) 开关、汇总统计与 Muse 授权配置
    if (data.dots_enabled !== undefined) state.dotsEnabled = Boolean(data.dots_enabled);
    if (data.dots_summary) state.dotsSummary = data.dots_summary;
    if (data.muse_config) state.museConfig = data.muse_config;
    state.exits = data.exits || [];
    state.workspaces = data.workspaces || [];
    state.threads = data.threads || [];
    state.threadsVersion = data.threads_version || '';
    connectEventsWs();
    if (data.pc_status) {
      state.pcHosts = data.pc_status.hosts || [];
      state.pcSessions = data.pc_status.sessions || [];
      state.pcSessionCount=data.pc_status.session_count ?? null;
      state.pcSessionsDeferred=Boolean(data.pc_status.sessions_deferred);
      state.pcSessionsLoaded=!state.pcSessionsDeferred && Array.isArray(data.pc_status.sessions);
    }
    state.ptyExitId = data.pty_exit_id || 'direct';
    state.peer = data.peer || null;
    state.hasPasscode = Boolean(data.has_passcode);
    state.appInfo = data.app_info || null;

    // 合并服务端跨端保存的 ui_prefs（优先保留本地最新值，补齐跨端记录）
    if (data.ui_prefs && typeof data.ui_prefs === 'object') {
      const rp = data.ui_prefs;
      mergeSidebarPrefs(rp);
      if('delegate_review_rounds' in rp)state.uiPrefs.delegate_review_rounds=reviewRounds(rp.delegate_review_rounds);
      for(const key of ['default_subagent_model','default_subagent_effort','default_subagent_account','default_subagent_timeout','subagent_models'])if(key in rp)state.uiPrefs[key]=rp[key];
      for(const key of ['eco_subagent','eco_subagent_model','eco_subagent_effort','eco_subagent_account'])if(key in rp)state.uiPrefs[key]=rp[key]||'';
      for(const key of ['subagent_auto_route','subagent_escalate_effort'])if(key in rp)state.uiPrefs[key]=rp[key]!==false;
      if (rp.default_subagent) state.defaultSubagent = state.uiPrefs.default_subagent = rp.default_subagent;
      if (!state.uiPrefs.last_engine && rp.last_engine) {
        state.uiPrefs.last_engine = rp.last_engine;
        state.uiPrefs.last_model = rp.last_model || '';
        state.uiPrefs.last_effort = rp.last_effort || '';
        state.uiPrefs.last_exit = rp.last_exit || state.uiPrefs.last_exit;
        state.uiPrefs.last_permission_mode = rp.last_permission_mode || state.uiPrefs.last_permission_mode;
      }
      if (!state.uiPrefs.last_workspace_dir && rp.last_workspace_dir) {
        state.uiPrefs.last_workspace_dir = rp.last_workspace_dir;
      }
      if (rp.engine_models && typeof rp.engine_models === 'object') {
        state.uiPrefs.engine_models = Object.assign({}, rp.engine_models, state.uiPrefs.engine_models || {});
      }
      if (!state.uiPrefs.recent_models.length && Array.isArray(rp.recent_models)) {
        state.uiPrefs.recent_models = rp.recent_models;
      }
      if (Array.isArray(rp.sidebar_folders) && rp.sidebar_folders.length) {
        const mergedFolders = [...state.uiPrefs.sidebar_folders];
        for (const fp of rp.sidebar_folders) {
          if (!mergedFolders.some((x) => normWsPath(x) === normWsPath(fp))) mergedFolders.push(fp);
        }
        state.uiPrefs.sidebar_folders = mergedFolders;
      }
      if (!state.uiPrefs.collapsed_folders.length && Array.isArray(rp.collapsed_folders)) {
        state.uiPrefs.collapsed_folders = rp.collapsed_folders;
      }
      if (typeof rp.hide_thinking === 'boolean' && localStorage.getItem(UI_PREFS_STORAGE_KEY) === null) {
        state.uiPrefs.hide_thinking = rp.hide_thinking;
      }
      const missingPrefs={};
      for(const key of drawerPrefKeys){
        if(typeof rp[key]==='boolean')state.uiPrefs[key]=rp[key];
        else if(initPrefs[key]===true)missingPrefs[key]=true;
      }
      if(Object.keys(missingPrefs).length)apiFetch('/api/ui-prefs',{method:'POST',body:JSON.stringify(missingPrefs),silent:true}).catch(()=>{});
      saveUiPrefs({}, false);
    }

    // 若首次升级尚未记录上次模型，则自动继承最近一条历史会话的模型配置
    if (!state.uiPrefs.last_engine && state.threads.length > 0) {
      const latestT = state.threads[0];
      if (latestT.preferred_engine) {
        saveUiPrefs({
          last_engine: latestT.preferred_engine,
          last_model: latestT.preferred_model || '',
          last_effort: latestT.preferred_effort || '',
          last_exit: latestT.preferred_exit || 'auto',
          last_workspace_dir: latestT.workspace_dir || ''
        }, true);
      }
    }

    if (!state.activeThreadId && !state.activePcSessionId) {
      applyLastUsedModelPrefs();
      if (state.uiPrefs.last_workspace_dir && state.workspaces.some((w) => normWsPath(w.path) === normWsPath(state.uiPrefs.last_workspace_dir))) {
        state.workspaceDir = state.uiPrefs.last_workspace_dir;
      }
    }

    if (!state.workspaceDir && state.workspaces[0]) {
      state.workspaceDir = state.workspaces[0].path;
    }

    syncControlsUI();
    renderThreads();
    renderStream();

    // Auto-pull once silently when opened from desktop PC Web and local host is online
    if (window.innerWidth > 820 && !isNativeAndroidApp) {
      const pcHost = primaryPcHost();
      if (!desktopSyncScheduled && pcHost?.ws_connected) {
        desktopSyncScheduled=true;setTimeout(()=>whenIdle(()=>{if(visiblePage() && $('lockOverlay').hidden)triggerPcSyncNow({silent:true,refreshActive:false});}),2500);
      }
    }

    const deep=state.threadHistoryEnabled && /^#thread=([0-9a-f]{12})$/.exec(location.hash);
    if(deep && !state.activeThreadId && !state.activePcSessionId)await jumpHistory(deep[1]);
    scheduleIdleDetail();
    refreshInbox();refreshOverview();
    if(state.uiPrefs.drawer_open)loadDrawerUsage();
  }

  // 文件还原仅适用于编辑重发，兼容没有快照字段的旧服务。
  function restoreOption(available){
    const hint=available===true?'回到本条发送前的 Git 工作区快照':available===false?'该消息无可用快照或已切换工作区':'需后端支持还原，未生效时将仅重发消息';
    return `<label class="inline-restore-opt"><input type="checkbox" data-restore-workspace ${available===false?'disabled':''}> 同时还原工作区文件 <small>${hint}</small></label>`;
  }
  function restoreFeedback(result,requested){
    const files=Array.isArray(result.restored_files)?result.restored_files:[];
    if(result.workspace_restored===true)return [`已还原 ${files.length} 个工作区文件`+(files.length?`（${files.slice(0,3).join('、')}${files.length>3?'…':''}）`:''),result.restore_note].filter(Boolean).join('；');
    if(requested&&result.workspace_restored===undefined)return '已编辑重发（当前运行后端暂未加载工作区还原能力）';
    if(result.restore_note||result.workspace_restored!==undefined||Array.isArray(result.restored_files))return '已编辑重发；'+(result.restore_note||'未还原工作区文件');
    return '';
  }
  async function replay(index, content, options = {}) {
    if(sending || loadingConversation || !state.activeThreadId)return;
    const original=state.messages.slice(), target=original[index], tid=state.activeThreadId, epoch=navigation;
    const editing=content!==undefined, userIndex=editing?index:original.slice(0,index).map(msg=>msg.role).lastIndexOf('user');
    if(userIndex<0 && historyPage.before!=null && !editing){
      await loadOlder();const next=state.messages.indexOf(target);if(epoch===navigation && next>=0 && next!==index)return replay(next);return;
    }
    if(userIndex<0 || (editing&&!content.trim()))return;
    const pair=waitingPair(editing?content:original[userIndex].content);
    Object.assign(pair[0],original[userIndex],{content:pair[0].content});
    sending=true;stopQueued=false;connectThreadWs(null);
    state.messages=[...original.slice(0,userIndex),...pair];renderStream();scrollBottom(true);
    try {
      const result=await apiFetch(`/api/threads/${encodeURIComponent(tid)}/messages/${target.id}/${editing?'edit':'regenerate'}`,{method:'POST',body:JSON.stringify({content,...(editing?{restore_workspace:Boolean(options?.restoreWorkspace)}:{}),engine:state.selectedEngine,model:state.selectedModel,effort:state.selectedEffort,exit_id:state.selectedExit,permission_mode:state.permissionMode,...subagentOptions()})});
      if(epoch!==navigation)return;
      bindPair(pair,result);state.activeThread=result.thread;renderStream();
      const feedback=editing&&restoreFeedback(result,options?.restoreWorkspace);if(feedback)showToast(feedback);
    }catch(err){if(epoch===navigation){state.messages=original;renderStream();if(editing){$('promptInput').value=content;storeDraft();}}showToast(err.message);}
    finally{sending=false;if(epoch===navigation){connectThreadWs(tid);if(stopQueued)stopActiveRun().catch(err=>showToast(err.message));}}
  }
  let pointerKind='', initiatingButton=null, requestsVisible=0;
  const busyButtons=new Map();
  const buttonKey=button=>button?.id || (button?.form?.id?button.form.id+':'+button.type:JSON.stringify({...button?.dataset}));
  function requestFeedback(explicit) {
    const button=initiatingButton, key=buttonKey(button);let visible=false;
    const reveal=()=>{visible=true;requestsVisible++;$('loadBar').classList.add('is-loading');};
    const timer=(explicit||button)?(reveal(),null):setTimeout(reveal,90);
    if(button && button.id!=='sendBtn'){busyButtons.set(key,(busyButtons.get(key)||0)+1);button.classList.add('is-busy');button.setAttribute('aria-busy','true');}
    return ()=>{clearTimeout(timer);if(visible && !--requestsVisible)$('loadBar').classList.remove('is-loading');
      if(button && button.id!=='sendBtn'){const left=busyButtons.get(key)-1;if(left)busyButtons.set(key,left);else{busyButtons.delete(key);button.classList.remove('is-busy');button.removeAttribute('aria-busy');}}
    };
  }
  function bindResponsiveModelPopover() {
    const pop = $('modelPopover'), stage = $('mainStage');
    const island = stage.querySelector('.composer-island');
    const place = () => {
      if (pop.hidden) return;
      const bounds = popoverBounds(), rect = island.getBoundingClientRect();
      const phone = innerWidth <= 640;
      const below = rect.bottom + 8, above = Math.min(bounds.bottom, rect.top - 8);
      // 空白页仅当下方空间真正充足（>=320px 或不小于上方可用高度）时才放下方，否则回退上方。
      const spaceBelow = bounds.bottom - below, spaceAbove = above - bounds.top;
      const useBelow = stage.classList.contains('is-empty') && (spaceBelow >= 320 || spaceBelow >= spaceAbove);
      const useAbove = !useBelow && phone && spaceAbove >= 160;
      pop.toggleAttribute('data-responsive-placement', useBelow || useAbove);
      if (!useBelow && !useAbove) return;

      // 空白页优先放在输入岛下方；手机有对话时保留顶部空间，不盖住输入岛。
      const available = useBelow ? bounds.bottom - below : above - bounds.top;
      const height = phone ? Math.min(available, (window.visualViewport?.height || innerHeight) * .62) : available;
      pop.style.setProperty('--model-top', useBelow ? `${below}px` : 'auto');
      pop.style.setProperty('--model-bottom', useAbove ? `${innerHeight - above}px` : 'auto');
      pop.style.setProperty('--model-room', `${height}px`);
    };
    new MutationObserver(place).observe(pop, {attributes: true, attributeFilter: ['hidden']});
    if (window.ResizeObserver) {
      const observer = new ResizeObserver(place);
      observer.observe(stage);
      observer.observe(island);
    }
    // 软键盘弹起时 visualViewport 会单独 resize，需要重算可用空间与定位。
    window.visualViewport?.addEventListener('resize', place);
    return place;
  }
  function bindWaveEvents() {
    for(const type of ['click','submit']) document.addEventListener(type,event=>{
      const button=event.submitter || event.target.closest('button,[data-tid],[data-pcsid]');
      if(button && busyButtons.has(buttonKey(button))){event.preventDefault();event.stopImmediatePropagation();return;}
      initiatingButton=button;setTimeout(()=>{if(initiatingButton===button)initiatingButton=null;},0);
    },true);
    document.addEventListener('pointerdown',event=>{pointerKind=event.pointerType;},true);
    document.addEventListener('selectionchange',()=>{if(deferredSelection && window.getSelection()?.isCollapsed){deferredSelection=false;renderStream();scrollBottom();}});
    $('olderMessages').addEventListener('click',loadOlder);
    const scroll=$('chatScroll');
    let scrollRaf = 0;
    scroll.addEventListener('scroll',()=>{
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        const atBottom = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 90;
        if (follow !== atBottom) { follow = atBottom; $('backBottom').hidden = follow; }
        if (!follow && scroll.scrollTop < 72) loadOlder();
      });
    },{passive:true});
    $('backBottom').onclick=()=>{follow=true;scroll.scrollTo({top:scroll.scrollHeight,behavior:'smooth'});};
    let fitTimer;
    const placeResponsiveModel = bindResponsiveModelPopover();
    const fitViewport=()=>{
      const view=window.visualViewport,height=view?.height||innerHeight,top=view?.offsetTop||0,style=document.documentElement.style;
      style.setProperty('--visual-height',height+'px');style.setProperty('--visual-top',top+'px');style.setProperty('--keyboard-gap',Math.max(0,innerHeight-height-top)+'px');
      positionModelMenu();placeResponsiveModel();positionModePopover();positionMeter();
      clearTimeout(fitTimer);if(!$('ptyOverlay').hidden)fitTimer=setTimeout(refitPty,80);
    };
    window.addEventListener('resize',()=>{if(!floatingSidebar())toggleMobileSidebar(false);syncSidebarToggleAria();fitViewport();});
    window.addEventListener('orientationchange',fitViewport);
    window.visualViewport?.addEventListener('resize',fitViewport);window.visualViewport?.addEventListener('scroll',fitViewport);fitViewport();
    for(const handle of document.querySelectorAll('.sheet-drag-handle')){
      let start=null;handle.onpointerdown=e=>{start=e.clientY;handle.setPointerCapture(e.pointerId);};handle.onpointercancel=()=>{start=null;};
      handle.onpointerup=e=>{if(start!==null && e.clientY-start>48){if(handle.closest('#ptyOverlay'))closePtyDrawer();else closeSheet();}start=null;};
    }
    let pcRefreshing=false, pcRefreshTimer=null;
    function pollPcSessions(){
      if(pcRefreshing||!state.pcSessions.some(item=>item.running))return;
      pcRefreshing=true;
      refreshPcSessions(false).finally(()=>{pcRefreshing=false;});
    }
    function syncPcRefreshTimer(){
      if(!visiblePage()){
        clearInterval(pcRefreshTimer);
        pcRefreshTimer=null;
      }else if(pcRefreshTimer===null){
        pcRefreshTimer=setInterval(pollPcSessions,5000);
      }
    }
    document.addEventListener('visibilitychange',()=>{
      syncPcRefreshTimer();
      if(!visiblePage())return;
      if(state.activeThreadId)markThreadRead(state.activeThreadId);
      if(state.activePcSessionId)clearPcSessionUnread(state.activePcSessionId);
      if(sending||loadingConversation)return;
      const pc=state.activePcSessionId, tid=state.activeThreadId, socket=pc?state.pcWs:state.threadWs;
      if((pc||tid) && ((tid && state.hiddenFinishedId===tid)||socket?.readyState!==WebSocket.OPEN || state.messages.some(msg=>msg.status==='streaming'))){
        state.hiddenFinishedId=null;
        const epoch=navigation;
        if(pc)closePcSessionWs();else connectThreadWs(null);
        (pc?selectPcSession(pc,false):selectThread(tid,false)).finally(()=>{if(epoch===navigation)(pc?connectPcSessionWs(pc):connectThreadWs(tid));});
      }
    });
    document.addEventListener('keydown', event => {
      if (!$('sheetOverlay').hidden && event.key === 'Tab') {
        const focusables = [...$('sheetPanel').querySelectorAll('button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')]
          .filter((el) => !el.hidden && el.getClientRects().length);
        if (focusables.length) {
          const first = focusables[0], last = focusables[focusables.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
          else if (!$('sheetPanel').contains(document.activeElement)) { event.preventDefault(); first.focus(); }
        }
      }
      if (event.key !== 'Escape') return;
      if(!event.defaultPrevented && window.__tailaiHandleBack())event.preventDefault();
    });
    $('imageOverlay').onclick=event=>{if(event.target===$('fullImage'))$('imageOverlay').classList.toggle('is-zoomed');else closeImagePreview();};
    document.addEventListener('click',event=>{
      const ttl=event.target.closest('[data-ttl]');if(ttl){$('pcTtlSel').value=ttl.dataset.ttl;ttl.parentElement.querySelectorAll('button').forEach(btn=>btn.classList.toggle('is-active',btn===ttl));}
      const img=event.target.closest('[data-preview] img');if(img){$('fullImage').src=img.src;$('fullImage').alt=img.alt;$('imageOverlay').hidden=false;$('imageOverlay').focus();}
    });
    startLiveTicker();
    syncPcRefreshTimer();
    $('chatStream').addEventListener('click',event=>{
      const btn=event.target.closest('button');if(!btn)return;
      if(btn.hasAttribute('data-recover-input')){
        const item=state.messages.find(m=>m.id===Number(btn.dataset.turn))?.instructions?.find(i=>i.id===btn.dataset.recoverInput);
        if(item?.status==='failed'){const input=$('promptInput');input.value=[input.value,item.text,...(item.attachments||[]).map(a=>'.tailai_uploads/'+a.rel_path)].filter(Boolean).join('\n');input.dispatchEvent(new Event('input'));input.focus();}
        return;
      }
      if(btn.hasAttribute('data-learn')) return learnFromTurn(Number(btn.dataset.learn));
      if(btn.hasAttribute('data-resume-interrupted')){
        const last=state.messages.at(-1);
        if(savedCloud() && last?.status==='interrupted' && String(last.id)===btn.closest('[data-msg-id]')?.dataset.msgId)runInboxAction({thread_id:state.activeThreadId,last_msg_id:last.id,kind:'interrupted'},'run');
        return;
      }
      if(btn.hasAttribute('data-approve-plan')){
        if(!savedCloud() || state.permissionMode!=='plan' || Number(btn.dataset.approvePlan)!==state.messages.length-1 || isConversationRunning()) return;
        setPermissionMode('auto', true);
        $('promptInput').value='已确认上述方案，请切换为执行模式一次性完整落地修改并完成验证。';
        return submitComposer();
      }
      if(btn.hasAttribute('data-regen'))return replay(Number(btn.dataset.regen));
      if(btn.hasAttribute('data-edit')){
        const col=btn.closest('.user-col');if(col.querySelector('form'))return;
        const index=Number(btn.dataset.edit), form=document.createElement('form');
        form.className='inline-editor';form.innerHTML='<textarea class="clean-input" aria-label="编辑提问" rows="4"></textarea>'+restoreOption(state.messages[index].can_restore_workspace)+'<button class="soft-btn">保存并重发</button> <button type="button" class="soft-btn">取消</button>';
        col.append(form);const area=form.querySelector('textarea');area.value=state.messages[index].content;area.focus();
        form.lastChild.onclick=()=>form.remove();form.onsubmit=e=>{e.preventDefault();if(area.value.trim()){const box=form.querySelector('[data-restore-workspace]');form.remove();replay(index,area.value,{restoreWorkspace:!box.disabled&&box.checked});}};
      }
    });
  }

  function bindQuoteSelection() {
    bindQuoteEditor();
    const popEl = $('selectionPopover');
    let selTimer = null;
    const hideSelPopover = () => {
      state.pendingSelection=null;
      if (popEl && !popEl.hidden) popEl.hidden = true;
    };
    const updateSelPopover = () => {
      if (!popEl || quoteEditor) return;
      const sel = window.getSelection ? window.getSelection() : null;
      if (!sel || sel.isCollapsed || !sel.rangeCount) {
        hideSelPopover();
        return;
      }
      const txt = sel.toString().trim();
      if (!txt) {
        hideSelPopover();
        return;
      }
      const range = sel.getRangeAt(0);
      const anc = range.commonAncestorContainer.nodeType === 1
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement;
      if (!anc || !anc.closest('#chatStream') || anc.closest('.trace-block') || anc.closest('.turn-actions') || anc.closest('.user-actions') || anc.closest('.code-head')) {
        hideSelPopover();
        return;
      }
      const msgArt = anc.closest('[data-msg-idx]');
      const srcLabel = msgArt
        ? (msgArt.getAttribute('data-msg-source') || (msgArt.classList.contains('turn-user') ? '我的提问' : '助手回复'))
        : '助手回复';
      const rect = range.getBoundingClientRect();
      state.pendingSelection = { text: txt, source: srcLabel, rect };
      if (!rect || (rect.width === 0 && rect.height === 0)) {
        hideSelPopover();
        return;
      }
      popEl.hidden = false;
      const popW = popEl.offsetWidth || 176;
      const popH = popEl.offsetHeight || 36;
      let left = rect.left + rect.width / 2 - popW / 2;
      left = Math.max(10, Math.min(window.innerWidth - popW - 10, left));
      const bounds=popoverBounds();
      let top = isTouchLayout()?rect.bottom+12:rect.top-popH-8;
      if(top<bounds.top)top=rect.bottom+8;
      top=Math.max(bounds.top,Math.min(bounds.bottom-popH,top));
      popEl.style.left = `${Math.round(left)}px`;
      popEl.style.top = `${Math.round(top)}px`;
    };

    document.addEventListener('mouseup', (e) => {
      if (popEl && popEl.contains(e.target)) return;
      setTimeout(updateSelPopover, 16);
    });
    document.addEventListener('selectionchange', () => {
      if (selTimer) clearTimeout(selTimer);
      selTimer = setTimeout(updateSelPopover, 130);
    });
    $('chatScroll').addEventListener('scroll', hideSelPopover, { passive: true });

    for(const button of [ $('selQuoteBtn'), $('selCopyBtn') ]){
      button?.addEventListener('pointerdown',event=>event.preventDefault());
      button?.addEventListener('touchstart',event=>{event.preventDefault();button.click();},{passive:false});
    }
    if ($('selQuoteBtn')) {
      $('selQuoteBtn').addEventListener('mousedown', (e) => e.preventDefault());
      $('selQuoteBtn').addEventListener('click', () => {
        if (state.pendingSelection && state.pendingSelection.text) {
          nativeHaptic();
          openQuoteEditor(state.pendingSelection.text,state.pendingSelection.source,state.pendingSelection.rect);
          try { window.getSelection().removeAllRanges(); } catch (_) {}
          hideSelPopover();
        }
      });
    }
    if ($('selCopyBtn')) {
      $('selCopyBtn').addEventListener('mousedown', (e) => e.preventDefault());
      $('selCopyBtn').addEventListener('click', async () => {
        if (state.pendingSelection && state.pendingSelection.text) {
          const ok = await copyTextSafe(state.pendingSelection.text);
          if (ok) showToast('✓ 已复制选中内容');
          try { window.getSelection().removeAllRanges(); } catch (_) {}
          hideSelPopover();
        }
      });
    }
    $('quoteTray').addEventListener('click', e=>{
      const editQuote=e.target.closest('[data-edit-quote]');if(editQuote){const quote=state.quotes[Number(editQuote.dataset.editQuote)];if(quote)openQuoteEditor(quote.text,quote.source,editQuote.getBoundingClientRect());return;}
      const delQuoteBtn = e.target.closest('[data-del-quote]');
      if (delQuoteBtn) {
        const qIdx = Number(delQuoteBtn.getAttribute('data-del-quote'));
        state.quotes.splice(qIdx, 1);storeDraft();
        renderQuoteTray();
        return;
      }
    });
  }
