  // 共享状态、偏好、正文排版与引用批注。

  const ICONS = {
    bell: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 17h16l-2-3V9a6 6 0 0 0-12 0v5l-2 3zm6 3a2 2 0 0 0 4 0"/></svg>',
    settings: '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    diff: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 11v6M9 14h6"/></svg>',
    file: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>',
    external: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M13 4h7v7m0-7L10 14m0-9H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4"/></svg>',
    lock: '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/></svg>',
    pin: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m14 3 7 7-3 1-3 6-3-3-7 7 7-7-4-4 6-3z"/></svg>',
    edit: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m4 16 12-12 4 4L8 20l-5 1zM14 6l4 4"/></svg>',
    archive: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 9h16v11H4zM3 4h18v5H3zM10 13h4"/></svg>',
    trash: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg>',
    retry: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 11a8 8 0 1 1 2 7M4 4v7h7"/></svg>',
    sidebar: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2.5"/><line x1="9" y1="4" x2="9" y2="20"/></svg>',
    panelRight: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2.5"/><line x1="15" y1="4" x2="15" y2="20"/><line x1="17.5" y1="9" x2="18.8" y2="9"/><line x1="17.5" y1="13" x2="18.8" y2="13"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>',
    globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14.5 14.5 0 0 0 0 18 14.5 14.5 0 0 0 0-18"/></svg>',
    chart: '<svg viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
    key: '<svg viewBox="0 0 24 24"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m21 3-9.3 9.3M15 8l3 3"/></svg>',
    terminal: '<svg viewBox="0 0 24 24"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
    download: '<svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    chevronDown: '<svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>',
    swap: '<svg viewBox="0 0 24 24"><path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/></svg>',
    arrowUp: '<svg viewBox="0 0 24 24"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="6 11 12 5 18 11"/></svg>',
    stop: '<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none"/></svg>',
    sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
    moon: '<svg viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
    agy: '<svg viewBox="0 0 24 24"><path d="M12 2 C13.2 8.8 15.2 10.8 22 12 C15.2 13.2 13.2 15.2 12 22 C10.8 15.2 8.8 13.2 2 12 C8.8 10.8 10.8 8.8 12 2 Z" fill="#3b82f6" stroke="none"/></svg>',
    codex: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5" stroke="#10b981" stroke-width="2.2"/><circle cx="12" cy="12" r="2.6" fill="#10b981" stroke="none"/></svg>',
    claude: '<svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" stroke="#d97757" stroke-width="2.15"/></svg>',
    kimi: '<svg viewBox="0 0 24 24"><path d="M7 5v14M16.5 5 9.5 12l7 7" stroke="#6366f1" stroke-width="2.2"/><circle cx="17.5" cy="6.5" r="2" fill="#0ea5e9" stroke="none"/></svg>',
    glm: '<svg viewBox="0 0 24 24"><polygon points="12 3 19.8 7.5 19.8 16.5 12 21 4.2 16.5 4.2 7.5" stroke="#2563eb" stroke-width="2"/><path d="M9 9.5h6l-6 5h6" stroke="#2563eb" stroke-width="1.9"/></svg>',
    muse: '<svg viewBox="0 0 24 24"><path d="M7.2 8.5C4.5 8.5 3 10.4 3 12.6c0 2.3 1.7 3.9 3.8 3.9 2.3 0 3.9-2.1 5.2-4.2 1.3 2.1 2.9 4.2 5.2 4.2 2.1 0 3.8-1.6 3.8-3.9 0-2.2-1.5-4.1-4.2-4.1-2.2 0-3.6 1.7-4.8 3.6-1.2-1.9-2.6-3.6-4.8-3.6Z" stroke="#8b5cf6" stroke-width="2.05"/></svg>',
    droid: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="4" stroke="#ef792f"/><path d="M7 10h3m4 0h3M9 15h6" stroke="#ef792f" stroke-width="2.5"/></svg>',
    custom: '<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" stroke="#f59e0b" stroke-width="2"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" stroke="#f59e0b" stroke-width="2"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1"/></svg>',
    check: '<svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>',
    quote: '<svg viewBox="0 0 24 24"><path d="M10 11H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6c0 2.5-1.5 4-4 5"/><path d="M20 11h-4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6c0 2.5-1.5 4-4 5"/></svg>',
    brain: '<svg viewBox="0 0 24 24"><path d="M9.5 3a3.5 3.5 0 0 0-3.3 4.7A3.8 3.8 0 0 0 4 11.2c0 1.5.9 2.8 2.2 3.4A3.5 3.5 0 0 0 9.5 20H11V3Z"/><path d="M14.5 3a3.5 3.5 0 0 1 3.3 4.7 3.8 3.8 0 0 1 2.2 3.5c0 1.5-.9 2.8-2.2 3.4A3.5 3.5 0 0 1 14.5 20H13V3Z"/></svg>',
    refresh: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>',
    search: '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7.5"/><path d="m20 20-3.8-3.8"/></svg>',
    layers: '<svg aria-hidden="true" viewBox="0 0 24 24"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/><polyline points="2 17 12 22 22 17"/></svg>',
    clock: '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>',
    branch: '<svg aria-hidden="true" viewBox="0 0 24 24"><line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>',
    paperclip: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>',
    zap: '<svg aria-hidden="true" viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    more: '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/></svg>',
    monitor: '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="2.5" y="4" width="19" height="13" rx="2.5"/><path d="M8 21h8M12 17v4"/></svg>'
  };

  function selectedWindow() {
    const table = state.contextWindows, engine = state.selectedEngine, model = state.selectedModel;
    const rows = table?.models?.[engine];
    const row = model && rows && Object.hasOwn(rows,model) && rows[model];
    if(Number.isSafeInteger(row?.tokens) && row.tokens>0) return {tokens:row.tokens,label:row.source==='reported'?'运行时上报':row.source==='catalog'?'模型目录':'模型配置',known:true,approx:false};
    return {tokens:0,label:'窗口上限未知',known:false,approx:false};
  }
  const isNativeAndroidApp = /TailAIAndroid/i.test(navigator.userAgent || '') || Boolean(window.TailAINative);
  const UI_PREFS_STORAGE_KEY = 'tailai_ui_prefs_v1';
  // 底栏监控胶囊：窗口占比、本步增量、缓存命中、生成速率、实时阶段秒表。
  const DEFAULT_HUD_CAPSULES = ['context', 'delta', 'cache', 'speed', 'phase'];
  const HUD_CAPSULE_KEYS = ['context', 'delta', 'cache', 'speed', 'phase'];
  function cleanHudCapsules(value) {
    if (!Array.isArray(value)) return [...DEFAULT_HUD_CAPSULES];
    return [...new Set(value.filter(key => HUD_CAPSULE_KEYS.includes(key)))];
  }
  // 读取用户勾选的胶囊集合；未配置时沿用默认五项。
  function hudCapsuleSet() {
    return new Set(cleanHudCapsules(state.uiPrefs?.hud_capsules));
  }


  function loadLocalUiPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(UI_PREFS_STORAGE_KEY) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch (_) {
      return {};
    }
  }

  const drawerPrefKeys=['show_unauth_engines','drawer_open','drawer_pinned'];
  const initPrefs = loadLocalUiPrefs();
  const sidebarGroups = [['project','项目'],['repo','Repo'],['env','环境'],['status','状态'],['none','无']];
  const sidebarSorts = [['manual','Manual Order'],['updated','最近更新'],['created','创建时间']];
  const sidebarChoice = (choices, value) => choices.some(([id]) => id === value);
  const sidebarGroupPatch = mode => ({sidebar_group_by:mode, sidebar_mode:mode === 'none' ? 'flat' : 'folders'});
  const initialGroup = sidebarChoice(sidebarGroups, initPrefs.sidebar_group_by) ? initPrefs.sidebar_group_by
    : !Object.hasOwn(initPrefs, 'sidebar_group_by') && initPrefs.sidebar_mode === 'flat' ? 'none' : 'project';
  function sidebarIdList(list, maxItems, maxLength) {
    const ids = new Set();
    if (Array.isArray(list)) for (const raw of list) {
      if (typeof raw !== 'string') continue;
      const id = raw.trim();
      if (id && id.length <= maxLength) ids.add(id);
      if (ids.size === maxItems) break;
    }
    return [...ids];
  }
  function effectiveSidebarGroupBy() {
    const {sidebar_mode:mode, sidebar_group_by:group} = state.uiPrefs;
    if (mode === 'flat' && group === 'project') return 'none';
    if (mode === 'folders' && group === 'none') return 'project';
    return sidebarChoice(sidebarGroups, group) ? group : 'project';
  }
  const effectiveSidebarSortBy = () => sidebarChoice(sidebarSorts, state.uiPrefs.sidebar_sort_by) ? state.uiPrefs.sidebar_sort_by : 'manual';
  const sidebarSyncKeys = ['sidebar_group_by','sidebar_mode','sidebar_sort_by','sidebar_archived_only','sidebar_manual_order','archived_threads'];
  const localSidebarEdits = new Set();
  function mergeSidebarPrefs(remote) {
    const group = remote.sidebar_group_by;
    if (!localSidebarEdits.has('sidebar_group_by') && !localSidebarEdits.has('sidebar_mode')) {
      if (sidebarChoice(sidebarGroups, group)) Object.assign(state.uiPrefs, sidebarGroupPatch(group));
      else if (!Object.hasOwn(initPrefs, 'sidebar_group_by') && !Object.hasOwn(initPrefs, 'sidebar_mode') && remote.sidebar_mode === 'flat') {
        Object.assign(state.uiPrefs, sidebarGroupPatch('none'));
      }
    }
    const merge = (key, valid, clean = value => value) => {
      if (!localSidebarEdits.has(key) && valid(remote[key])) state.uiPrefs[key] = clean(remote[key]);
    };
    merge('sidebar_sort_by', value => sidebarChoice(sidebarSorts, value));
    merge('sidebar_archived_only', value => typeof value === 'boolean');
    merge('sidebar_manual_order', Array.isArray, value => sidebarIdList(value, 200, 160));
    merge('archived_threads', Array.isArray, value => sidebarIdList(value, 300, 64));
    // 底栏监控胶囊与思考译文偏好同样跨端同步；本地已保存则优先保留本地。
    if (Array.isArray(remote.hud_capsules) && !localSidebarEdits.has('hud_capsules')) {
      state.uiPrefs.hud_capsules = cleanHudCapsules(remote.hud_capsules);
    }
    if (typeof remote.auto_translate_thinking === 'boolean' && !localSidebarEdits.has('auto_translate_thinking')) {
      state.uiPrefs.auto_translate_thinking = remote.auto_translate_thinking;
    }
  }

  const state = {
    engines: [],
    customProviders: [],
    gatewayBindings: {},
    gatewayDiscover: null,
    gatewayBusy: false,
    gatewayDiscoverLoading: false,
    gatewayError: '',
    gatewayBindModal: null,
    gatewayDraft: {gateway_id: '', protocol: ''},
    glmConfig: { site: 'cn', has_key: false, masked_key: '' },
    kimiConfig: { has_key: false, masked_key: '' },
    exits: [],
    workspaces: [],
    threads: [],
    turnControls: false,
    activeThreadId: null,
    activeThread: null,
    messages: [],
    compactEvents: [], compactionStatus: null, compactingThreads: new Map(),
    selectedEngine: initPrefs.last_engine || 'agy',
    selectedModel: initPrefs.last_model || '',
    selectedEffort: initPrefs.last_effort || '',
    selectedExit: initPrefs.last_exit || 'auto',
    defaultSubagent: initPrefs.default_subagent || 'codex',
    permissionMode: initPrefs.last_permission_mode || 'auto',
    workspaceDir: initPrefs.last_workspace_dir || '',
    uiPrefs: {
      browser_notify: initPrefs.browser_notify === true,
      task_popup_notify: initPrefs.task_popup_notify !== false,
      eco_subagent: initPrefs.eco_subagent || '',
      eco_subagent_model: initPrefs.eco_subagent_model || '',
      eco_subagent_effort: initPrefs.eco_subagent_effort || '',
      eco_subagent_account: initPrefs.eco_subagent_account || '',
      subagent_auto_route: initPrefs.subagent_auto_route !== false,
      subagent_escalate_effort: initPrefs.subagent_escalate_effort !== false,
      default_subagent_model:initPrefs.default_subagent_model||'', default_subagent_effort:initPrefs.default_subagent_effort||'',
      delegate_review_rounds:reviewRounds(initPrefs.delegate_review_rounds), default_subagent_timeout:initPrefs.default_subagent_timeout||360, subagent_models:initPrefs.subagent_models||{},
      default_subagent: initPrefs.default_subagent || 'codex',
      default_subagent_account: initPrefs.default_subagent_account || '',
      last_engine: initPrefs.last_engine || '',
      last_model: initPrefs.last_model || '',
      last_effort: initPrefs.last_effort || '',
      last_exit: initPrefs.last_exit || 'auto',
      last_permission_mode: initPrefs.last_permission_mode || 'auto',
      last_workspace_dir: initPrefs.last_workspace_dir || '',
      engine_models: (initPrefs.engine_models && typeof initPrefs.engine_models === 'object') ? initPrefs.engine_models : {},
      ...Object.fromEntries(drawerPrefKeys.map(key=>[key,initPrefs[key]===true])),
      recent_models: Array.isArray(initPrefs.recent_models) ? initPrefs.recent_models : [],
      sidebar_folders: Array.isArray(initPrefs.sidebar_folders) ? initPrefs.sidebar_folders : [],
      collapsed_folders: Array.isArray(initPrefs.collapsed_folders) ? initPrefs.collapsed_folders : [],
      sidebar_expanded_folders: Array.isArray(initPrefs.sidebar_expanded_folders) ? initPrefs.sidebar_expanded_folders : [],
      ...sidebarGroupPatch(initialGroup),
      sidebar_sort_by: sidebarChoice(sidebarSorts, initPrefs.sidebar_sort_by) ? initPrefs.sidebar_sort_by : 'manual',
      sidebar_archived_only: initPrefs.sidebar_archived_only === true,
      sidebar_manual_order: sidebarIdList(initPrefs.sidebar_manual_order, 200, 160),
      archived_threads: sidebarIdList(initPrefs.archived_threads, 300, 64),
      hide_thinking: Boolean(initPrefs.hide_thinking),
      // 未配置时默认展示全部 5 个监控胶囊；允许用户自由增减。
      hud_capsules: cleanHudCapsules(initPrefs.hud_capsules),
      auto_translate_thinking: initPrefs.auto_translate_thinking === true
    },
    traceOpenOverrides: new Map(),
    // 思考译文内存缓存：键为「会话作用域:消息ID:think」，值为译文与展开状态。
    thinkTranslations: new Map(),
    thinkTranslatePending: new Set(),
    quotes: [],
    pendingSelection: null,
    ptyExitId: 'direct',
    peer: null,
    hasPasscode: false,
    appInfo: null,
    usageCache: null,
    usageStale: false,
    usageTab: 'quotas',
    usageDays: 7,
    usageMetric: 'tokens',
    usageSelectedDate: '',
    usageEngineFilter: '',
    usageReqSeq: 0,
    customDraft: {
      id: '',
      name: '',
      protocol: 'openai',
      default_exit: 'direct',
      base_url: '',
      api_key: '',
      models: [],
      default_model: ''
    },
    glmDraftSite: 'cn',
    modelSearchQuery: '',
    sideScope: 'cloud',
    pcHosts: [],
    eventsWs: null, liveProgress: new Map(), pcUnreadDone: new Map(),
    pcSessions: [], pcSessionCount: null, pcSessionsDeferred: false, pcSessionsLoaded: false,
    pcFilterEngine: '',
    pcSearchQuery: '',
    activePcSessionId: null,
    activePcSession: null,
    pcTargetMode: 'A',
    pcWs: null,
    pcSyncInFlight: false,
    pcHandoffInFlight: false,
    threadWs: null,
    ptyWs: null,
    xterm: null,
    fitAddon: null,
    // 常驻主动任务 (Dots) 与多账号配额状态
    dotsEnabled: true,
    dotsSummary: { total: 0, enabled: 0, running: 0, needs_confirm: 0, notified_today: 0, silent_today: 0 },
    dotsTasks: [],
    dotsLoading: false,
    dotsRunsMap: {},
    dotsFormOpen: false,
    dotsDraft: null,
    dotsConfirmDeleteId: '',
    inboxSheetTab: 'inbox',
    accountQuotas: {},
    museConfig: { logged_in: false }
  };

  // 本地只保存用量汇总接口的公开快照；恢复后先显示，再异步核对。
  const usageStorageKey = 'tailai:usage:v1';
  try {
    const obj = JSON.parse(localStorage.getItem(usageStorageKey));
    if (obj && Array.isArray(obj.quotas) && obj.analytics && typeof obj.analytics === 'object' && !Array.isArray(obj.analytics)) {
      state.usageCache = obj;
      state.usageStale = true;
    }
  } catch (_) {}

  let prefsSaveTimer = null;
  const pendingSidebarPrefs = {};
  let toastTimer = null;

  function saveUiPrefs(patch = {}, syncRemote = true) {
    Object.assign(state.uiPrefs, patch);
    try {
      localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(state.uiPrefs));
    } catch (_) {}
    if (!syncRemote) return;
    for (const key of sidebarSyncKeys) if (Object.hasOwn(patch, key)) {
      localSidebarEdits.add(key);
      pendingSidebarPrefs[key] = patch[key];
    }
    if (prefsSaveTimer) clearTimeout(prefsSaveTimer);
    prefsSaveTimer = setTimeout(() => {
      // 不用本地默认值覆盖另一端刚保存的侧栏选项，只提交本次防抖内的修改。
      const payload = {...state.uiPrefs};
      for (const key of sidebarSyncKeys) {
        if (Object.hasOwn(pendingSidebarPrefs, key)) payload[key] = pendingSidebarPrefs[key];
        else delete payload[key];
        delete pendingSidebarPrefs[key];
      }
      apiFetch('/api/ui-prefs', {method:'POST', body:JSON.stringify(payload)}).catch(() => {});
    }, 320);
  }

  function rememberModelChoice(syncThread=true) {
    normalizeEffort();
    const eng = state.selectedEngine || 'agy';
    const mod = state.selectedModel || '';
    const eff = state.selectedEffort || '';
    const em = Object.assign({}, state.uiPrefs.engine_models || {});
    em[eng] = { model: mod, effort: eff };
    const rec = [
      { engine: eng, model: mod, effort: eff },
      ...(state.uiPrefs.recent_models || []).filter((r) => !(r.engine === eng && (r.model || '') === mod && (r.effort || '') === eff))
    ].slice(0, 5);
    saveUiPrefs({
      last_engine: eng,
      last_model: mod,
      last_effort: eff,
      last_exit: state.selectedExit || 'auto',
      last_permission_mode: state.permissionMode || 'auto',
      last_workspace_dir: state.workspaceDir || '',
      engine_models: em,
      recent_models: rec
    });
    if (!syncThread) return;
    const choice = {preferred_engine: eng, preferred_model: mod, preferred_effort: eff,
      preferred_exit: state.selectedExit || 'auto', permission_mode: state.permissionMode || 'auto'};
    if (state.activePcSessionId) pcChoices.set(state.activePcSessionId, choice);
    else if (state.activeThreadId) saveThreadChoice(state.activeThreadId, choice);
  }

  const pcChoices = new Map(), pendingChoices = new Map();
  let currentChoice = null;
  function saveThreadChoice(id, choice) {
    currentChoice = {id, choice};
    if (state.activeThread?.id === id) Object.assign(state.activeThread, choice);
    const row = state.threads.find(t => t.id === id);
    if (row) Object.assign(row, choice);
    // 同一会话顺序保存，旧响应不覆盖新的选择或运行状态。
    const previous = pendingChoices.get(id);
    const write = () => apiFetch(`/api/threads/${encodeURIComponent(id)}`, {
      method: 'PATCH', body: JSON.stringify(choice)
    });
    const entry = {choice};
    entry.done = (previous ? previous.done.then(write) : write()).catch(() => {
      if (pendingChoices.get(id) === entry && state.activeThreadId === id)
        showToast('当前选择已生效，但未保存到云端');
    }).finally(() => { if (pendingChoices.get(id) === entry) pendingChoices.delete(id); });
    pendingChoices.set(id, entry);
  }

  const isNativeCli = row => Boolean(row?.id && !row.is_custom && !row.id.startsWith('custom_'));
  const nativeCliEngines = () => state.engines.filter(isNativeCli);
  const isLegacyProvider = id => String(id || '').startsWith('custom_');
  const legacyProviderName = id => state.customProviders.find(row => row.id === id)?.name || '旧 API 渠道';

  function legacyCliTarget(providerId) {
    const matches = nativeCliEngines().flatMap(({id: engine}) =>
      Object.entries(state.gatewayBindings?.[engine] || {}).flatMap(([account, binding]) =>
        binding.provider_id === providerId ? [{engine, account}] : []));
    return matches.find(({engine, account}) => engineGroup(engine).active === account) || matches[0];
  }

  function restoreCliChoice(engine, model='', effort='', notify=false) {
    const engines = nativeCliEngines();
    if (!engines.length) return {engine: isLegacyProvider(engine) ? 'codex' : engine, model:'', effort:''};
    const legacy = isLegacyProvider(engine), target = legacy && legacyCliTarget(engine);
    const spec = engines.find(row => row.id === (legacy ? target?.engine : engine));
    if (!spec) {
      const fallback = engines.find(row => row.logged_in && row.installed !== false) || engines[0];
      if (legacy && notify) showToast('旧渠道尚未挂载，请前往设置 → 模型与账号挂给 CLI', 3500);
      return {engine: fallback.id, model:fallback.default_model || '', effort:''};
    }
    if (!legacy) return {engine:spec.id, model, effort};
    const match = target.account === engineGroup(spec.id).active &&
      spec.preset_models?.find(row => row.id === model || row.label === model);
    if (notify && target.account !== engineGroup(spec.id).active)
      showToast('已切至 '+cleanEngineTitle(spec.id)+'，可在选模中切换到 '+accountName(spec.id,target.account), 3500);
    return {engine:spec.id, model:match?.id || spec.default_model || '', effort:match ? effort : ''};
  }

  function restoreComposerChoice(engine, model, effort, notify=false) {
    const selected = restoreCliChoice(engine, model, effort, notify);
    state.selectedEngine = selected.engine;
    state.selectedModel = selected.model;
    state.selectedEffort = selected.effort;
  }

  function chooseEngine(id) {
    if (state.selectedEngine === id || !nativeCliEngines().some(row => row.id === id)) return;
    const saved = state.uiPrefs.engine_models?.[id];
    restoreComposerChoice(id, saved?.model, saved?.effort);
    rememberModelChoice();
    syncControlsUI();
  }

  function applyLastUsedModelPrefs() {
    const p = state.uiPrefs;
    const last = p.last_engine || state.selectedEngine;
    if (state.engines.length) {
      restoreComposerChoice(last, p.last_model, p.last_effort, true);
      if (isLegacyProvider(last)) saveUiPrefs({last_engine:state.selectedEngine,last_model:state.selectedModel,last_effort:state.selectedEffort});
    }
    if (p.last_exit) state.selectedExit = p.last_exit;
    if (p.last_permission_mode) state.permissionMode = p.last_permission_mode;
    if (p.default_subagent) state.defaultSubagent = p.default_subagent;
  }

  function normWsPath(p) {
    return String(p || '').trim().replace(/\\/g, '/').replace(/\/+$/, '') || '/';
  }

  function showToast(msg, durationMs=1700) {
    const el = $('uxToast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, durationMs);
  }

  async function copyTextSafe(text) {
    const str = String(text || '');
    if (!str) return false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
        await navigator.clipboard.writeText(str);
        return true;
      }
    } catch (_) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.setAttribute('readonly', 'readonly');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, str.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) return true;
    } catch (_) {}
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(str);
        return true;
      }
    } catch (_) {}
    return false;
  }

  function extractInlineThink(rawContent, rawThinking) {
    let body = String(rawContent || '');
    let think = String(rawThinking || '');
    const stripped = body.replace(/^\s+/, '');
    const low = stripped.toLowerCase();
    if (low.length > 0 && low.length < 7 && '<think>'.startsWith(low)) {
      return { content: '', thinking: think };
    }
    if (low.startsWith('<think>')) {
      const endIdx = low.indexOf('</think>');
      let inl = '';
      if (endIdx === -1) {
        inl = stripped.slice(7).replace(/^\r?\n/, '');
        body = '';
      } else {
        inl = stripped.slice(7, endIdx).trim();
        body = stripped.slice(endIdx + 8).replace(/^\r?\n/, '');
      }
      if (inl && !think.includes(inl)) {
        think = think ? `${think}\n${inl}` : inl;
      }
    }
    return { content: body, thinking: think };
  }

  const $ = (id) => document.getElementById(id);

  function iconForEngine(eid) {
    if (String(eid || '').startsWith('custom_')) return ICONS.custom;
    return ICONS[eid] || ICONS.agy;
  }

  function fmtTokens(n) {
    const v = Number(n || 0);
    if (v >= 1_000_000) return (v / 1_000_000).toFixed(2) + 'M';
    if (v >= 1_000) return (v / 1_000).toFixed(1) + 'k';
    return String(v);
  }

  function fmtWindowTokens(n) {
    return fmtTokens(n).replace(/(\.\d*?[1-9])0+(?=[kM])|\.0+(?=[kM])/, '$1');
  }

  function fmtBytes(b) {
    const v = Number(b || 0);
    if (v >= 1073741824) return (v / 1073741824).toFixed(2) + ' GB';
    if (v >= 1048576) return (v / 1048576).toFixed(1) + ' MB';
    if (v >= 1024) return (v / 1024).toFixed(1) + ' KB';
    return v + ' B';
  }

  function fmtUsd(u) {
    const v = Number(u || 0);
    if (v <= 0) return '$0.00';
    if (v < 0.01) return '$' + v.toFixed(4);
    return '$' + v.toFixed(2);
  }

  const quotaClock = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });

  function quotaTimestamp(raw) {
    const text = String(raw ?? '').trim();
    const n = /^\d+(?:\.\d+)?$/.test(text) ? Number(text) : NaN;
    const ms = Number.isFinite(n) ? (n < 1e11 ? n * 1000 : n)
      : /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(text) ? Date.parse(text) : NaN;
    // 排除纪元占位值、无效时间以及超出日期范围的数字。
    return ms >= Date.UTC(2000, 0, 1) && Number.isFinite(new Date(ms).valueOf()) ? ms : null;
  }

  function fmtResetTime(win, credits = false) {
    // 旧积分快照混用了到期和重置时间，没有区分字段时不能标为刷新。
    const legacy = credits && !Object.hasOwn(win, 'expires_at_iso');
    const ms = legacy ? null : quotaTimestamp(win.reset_at) ?? quotaTimestamp(win.reset_at_iso);
    let text = `下次刷新：${!legacy && win.reset_text || '暂未提供'}`;
    if (ms !== null) {
      const mins = Math.ceil((ms - Date.now()) / 60000);
      const left = mins >= 1440 ? `${Math.floor(mins / 1440)} 天 ${Math.floor(mins % 1440 / 60)} 小时`
        : mins >= 60 ? `${Math.floor(mins / 60)} 小时 ${mins % 60} 分` : `${mins} 分钟`;
      const clock = `${quotaClock.format(ms)}（本地时间）`;
      text = mins > 0 ? `下次刷新：${clock} · 约 ${left}后` : `上次记录的刷新时间：${clock} · 已到，请重新查询`;
    }
    const expiry = quotaTimestamp(win.expires_at_iso);
    if (expiry !== null) text += ` · 积分到期：${quotaClock.format(expiry)}（本地时间）`;
    return text;
  }

  const tokenEstimates = new Map();
  function estCharsToTokens(str) {
    const s = String(str || '');
    if (!s) return 0;
    if(tokenEstimates.has(s))return tokenEstimates.get(s);
    let asc = 0;
    for (let i = 0; i < s.length; i++) {
      if (s.charCodeAt(i) < 128) asc++;
    }
    const estimate=Math.max(1, Math.ceil(asc / 3.8 + (s.length - asc) / 1.6));
    if(s.length<=32768){tokenEstimates.set(s,estimate);if(tokenEstimates.size>256)tokenEstimates.delete(tokenEstimates.keys().next().value);}
    return estimate;
  }

  function nativeHaptic() {
    try { if (window.TailAINative && window.TailAINative.hapticTick) window.TailAINative.hapticTick(); } catch (_) {}
  }

  function syncNativeBars(theme) {
    try { if (window.TailAINative && window.TailAINative.setTheme) window.TailAINative.setTheme(theme); } catch (_) {}
  }

  function syncNativeKeepAwake(awake) {
    try { if (window.TailAINative && window.TailAINative.setKeepScreenOn) window.TailAINative.setKeepScreenOn(Boolean(awake)); } catch (_) {}
  }

  function openExternalUrl(url) {
    if (!url) return;
    try {
      if (window.TailAINative && window.TailAINative.openExternal) {
        window.TailAINative.openExternal(url);
        return;
      }
    } catch (_) {}
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  window.__tailaiHandleBack = function () {
    if (!$('lockOverlay').hidden) return false;
    if (quoteEditor) { finishQuoteEditor('cancel'); return true; }
    if (!$('imageOverlay').hidden) { closeImagePreview(); return true; }
    if (!$('selectionPopover').hidden) { $('selectionPopover').hidden=true; return true; }
    if (meterMenu) { closeMeter(true); return true; }
    if (modelMenu) { closeModelMenu(true); return true; }
    if (modeMenu) { closeModePopover(true); return true; }
    if (typeof closeSideFilter === 'function' && closeSideFilter(true)) return true;
    if (!$('sheetOverlay').hidden) { closeSheet(); return true; }
    if (!$('ptyLoginMenu').hidden) { $('ptyLoginMenuBtn').click(); return true; }
    if (!$('ptyOverlay').hidden) { closePtyDrawer(); return true; }
    if (side) { closeBranch(); return true; }
    if (state.uiPrefs.drawer_open && (!state.uiPrefs.drawer_pinned || window.innerWidth <= 1180)) { setOverview(false); return true; }
    if ($('sidebar').classList.contains('is-mobile-open')) { toggleMobileSidebar(false); return true; }
    return false;
  };

  function injectIcons(root = document) {
    root.querySelectorAll('[data-ic]').forEach((el) => {
      const k = el.getAttribute('data-ic');
      if (ICONS[k]) el.innerHTML = ICONS[k];
    });
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const wrappedCode = new Set();
  const codeLanguages = new Set('js javascript ts typescript jsx tsx py python sh bash zsh shell json yaml yml toml ini sql css html xml go rust c cpp java'.split(' '));
  const keywords = new Set('const let var if elif else for while in of do done then fi case switch return break continue class def function func fn async await import from export default try except catch finally throw new this true false null none public private static void int string struct package use impl match mut select insert update delete where join as into create table and or not'.split(' '));
  function highlightCode(raw,lang) {
    const token=(kind,value)=>`<span class="${kind}">${escapeHtml(value)}</span>`;
    if (/^(diff|patch)$/.test(lang)) return raw.split('\n').map(line=>{
      const kind=line.startsWith('@@')?'tok-meta':line.startsWith('+')?'diff-add':line.startsWith('-')?'diff-del':'';
      return kind?token(kind,line):escapeHtml(line);
    }).join('\n');
    if (!codeLanguages.has(lang)) return escapeHtml(raw);
    const comments=/^(py|python|sh|bash|zsh|shell|yaml|yml|toml|ini)$/.test(lang)?'#[^\\n]*':lang==='sql'?'--[^\\n]*|/\\*[\\s\\S]*?(?:\\*/|$)':/^(html|xml)$/.test(lang)?'<!--[\\s\\S]*?(?:-->|$)':'//[^\\n]*|/\\*[\\s\\S]*?(?:\\*/|$)';
    const lexer=new RegExp(`(${comments})|("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\x60(?:\\\\.|[^\x60\\\\])*\x60)|(${/\b\d+(?:\.\d+)?\b/.source})|([a-zA-Z_$][\\w$]*)`,'g');
    let html='',offset=0;
    for(const match of raw.matchAll(lexer)) {
      const [value,comment,string,number,word]=match;
      const kind=comment?'tok-com':string?'tok-str':number?'tok-num':keywords.has(word.toLowerCase())?'tok-kw':'';
      html+=escapeHtml(raw.slice(offset,match.index))+(kind?token(kind,value):escapeHtml(value));offset=match.index+value.length;
    }
    return html+escapeHtml(raw.slice(offset));
  }
  function mathNode(raw,tex,block=false,protect) {
    const tag=block?'div':'span';
    return `<${tag} class="math-tex${block?' is-block':''}" data-display="${block?'1':'0'}" data-tex="${protect?protect('tex',tex):escapeHtml(tex)}">${escapeHtml(raw)}</${tag}>`;
  }
  function webLink(url,label) {
    return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  }
  function bareLink(raw) {
    let url=raw.replace(/[，。；！）、,.;!?]+$/u,'');
    let excess=(url.match(/\)/g)||[]).length-(url.match(/\(/g)||[]).length;
    while(excess-->0 && url.endsWith(')'))url=url.slice(0,-1);
    return webLink(url,escapeHtml(url))+escapeHtml(raw.slice(url.length));
  }
  function formatText(raw) {
    return escapeHtml(raw).replace(/\*\*(.+?)\*\*|__(.+?)__/g,(_,a,b)=>`<strong>${a||b}</strong>`).replace(/\*([^*]+)\*|(?:^|\b)_([^_]+)_(?=\b|$)/g,(_,a,b)=>`<em>${a||b}</em>`).replace(/~~(.+?)~~/g,'<del>$1</del>');
  }
  const inlineCode=raw=>`<code class="inline-code">${escapeHtml(raw.slice(1,-1))}</code>`;
  const linkLabel=raw=>raw.split(/(`[^`]+`)/g).map(part=>part.startsWith('`')&&part.endsWith('`')?inlineCode(part):formatText(part)).join('');
  const wrapKey = key => JSON.stringify([state.activePcSessionId || state.activeThreadId,key]);
  const highlightCache=new Map();
  function cachedHighlight(src,lang) {
    const key=JSON.stringify([lang,src]);
    if(highlightCache.has(key))return highlightCache.get(key);
    const html=highlightCode(src,lang);
    if(src.length<=64000){if(highlightCache.size>=200)highlightCache.delete(highlightCache.keys().next().value);highlightCache.set(key,html);}
    return html;
  }
  function streamParts(body,id,previous) {
    const start=previous?.end||0, rest=body.slice(start);
    let boundary=0;
    const tokens=/^[ \t]*(`{3,})[^\n]*|`[^`\n]+`|\\\\|\\\$|\$\$|\\\[|\n[ \t]*\r?\n/gm;
    for(let token;(token=tokens.exec(rest));){
      if(token[1]){
        const close=new RegExp('^[ \\t]*`{'+token[1].length+',}[ \\t]*\\r?$','gm');close.lastIndex=tokens.lastIndex;
        if(!close.exec(rest))break;
        tokens.lastIndex=close.lastIndex;
      }else if(token[0]==='$$'||token[0]==='\\['){
        const end=rest.indexOf(token[0]==='$$'?'$$':'\\]',tokens.lastIndex+1);
        if(end<0)break;
        tokens.lastIndex=end+2;
      }else if(token[0][0]==='\n')boundary=tokens.lastIndex;
    }
    const options={codeIndex:previous?.codeIndex||0};
    const added=boundary?renderMarkdown(rest.slice(0,boundary),id,options):'';
    return {end:start+boundary,codeIndex:options.codeIndex,stable:(previous?.stable||'')+added,added,tail:renderMarkdown(rest.slice(boundary),id,{...options})};
  }
  let markdownEngine, markdownLoading, usedFallback=false;
  function ensureMarkdownEngine(){
    return markdownLoading ||= Promise.all([loadRichAsset('/static/vendor/markdown-it.min.js'),loadRichAsset('/static/vendor/purify.min.js')]).then(()=>{
      if(!usedFallback)return;
      usedFallback=false;
      state.messages.forEach((msg,index)=>{
        const card=cards.get(msg.id);
        if(card?.node.isConnected && msg.status!=='streaming' && !selectionProtects(card.node)){card.sig=null;updateCard(msg,index);}
      });
    }).catch(()=>{});
  }
  function codeCard(src,lang,msgId,index,highlight=true,protect){
    const rawKey=`cb_${msgId}_${index}`,key=escapeHtml(rawKey),wrapped=wrappedCode.has(wrapKey(rawKey));
    const diagram=lang==='mermaid',svg=lang==='svg'||/^\s*<svg\b[\s\S]*<\/svg>\s*$/i.test(src);
    const button=diagram?`<button class="copy-btn" data-toggle-mermaid="${key}">图表 / 源码</button>`:svg?`<button class="copy-btn" data-preview-svg="${key}" aria-expanded="false">预览</button>`:'';
    const stage=diagram?`<div class="mermaid-stage" data-mermaid-src="${protect?protect('mermaid-src',src):escapeHtml(src)}"></div>`:'';
    return `<div class="code-card${diagram?' mermaid-card':''}"><div class="code-head"><span>${escapeHtml(lang||'code')}</span><div>${button}<button class="copy-btn" data-wrap-code="${key}" aria-pressed="${wrapped}">换行</button><button class="copy-btn" data-copy-code="${key}">复制</button></div></div>${stage}<pre${wrapped?' class="is-wrapped"':''}><code id="${key}">${highlight?cachedHighlight(src,lang):escapeHtml(src)}</code></pre></div>`;
  }
  function buildMarkdown(factory){
    const engine=factory({html:false,linkify:true,typographer:false,breaks:true});
    const rules=engine.renderer.rules;
    rules.fence=(tokens,index,opts,env)=>codeCard(tokens[index].content.replace(/\n$/,''),tokens[index].info.trim().split(/\s+/)[0].toLowerCase(),env.msgId,env.options.codeIndex++,true,env.protect);
    rules.softbreak=rules.hardbreak=()=>'<br>';
    engine.block.ruler.before('fence','tailai_math_block',(state,start,end,silent)=>{
      if(state.sCount[start]-state.blkIndent>=4)return false;
      const lineAt=line=>state.src.slice(state.bMarks[line]+state.tShift[line],state.eMarks[line]);
      const first=lineAt(start),open=first.slice(0,2),close=open==='$$'?'$$':'\\]';
      if(open!=='$$' && open!=='\\[')return false;
      for(let line=start;line<end;line++){
        if(line>start && !state.isEmpty(line) && state.sCount[line]<state.blkIndent)break;
        const segment=line===start?first.slice(2):lineAt(line),at=segment.indexOf(close);
        if(at<0)continue;
        if(segment.slice(at+2).trim())return false;
        if(silent)return true;
        const raw=state.getLines(start,line+1,state.blkIndent,false).trim();
        const token=state.push('tailai_math_block','div',0);token.map=[start,line+1];token.content=raw;
        state.line=line+1;return true;
      }
      return false;
    },{alt:['paragraph','reference','blockquote','list']});
    rules.tailai_math_block=(tokens,index,opts,env)=>{const raw=tokens[index].content;return mathNode(raw,raw.slice(2,-2),true,env.protect);};
    rules.table_open=()=>'<div class="md-table-wrap"><table>';rules.table_close=()=>'</table></div>';
    rules.s_open=()=>'<del>';rules.s_close=()=>'</del>';
    rules.code_inline=(tokens,index)=>`<code class="inline-code">${escapeHtml(tokens[index].content)}</code>`;
    engine.inline.ruler.before('escape','tailai_inline',(state,silent)=>{
      const pos=state.pos,first=state.src[pos];
      if(!['$','\\','<'].includes(first))return false;
      const input=state.src.slice(pos,state.posMax);
      const match=input.match(/^(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([^\n]+?)\\\)|\$(?![\s$])((?:\\.|[^$\n\\])+?)(?<!\s)\$(?!\d)|<kbd>([^<>\n]*)<\/kbd>|<br\s*\/?>)/i);
      if(!match || (match[4]!==undefined && !/[^\d\s.,]/.test(match[4])))return false;
      if(!silent){const token=state.push('tailai_inline','',0);token.content=match[5]!==undefined?`<kbd class="nc-kbd mono">${escapeHtml(match[5])}</kbd>`:first==='<'?'<br>':mathNode(match[0],match[1]??match[2]??match[3]??match[4],false,state.env.protect);}
      state.pos+=match[0].length;return true;
    });
    rules.tailai_inline=(tokens,index)=>tokens[index].content;
    engine.inline.ruler.before('emphasis','tailai_emphasis',(state,silent)=>{
      if(silent || state.src[state.pos]!=='*' || state.src[state.pos+1]!=='*')return false;
      const run=state.scanDelims(state.pos,true);if(run.length!==2)return false;
      const left=state.src[state.pos-1]||'',right=state.src[state.pos+2]||'';
      const opens=/[\p{L}\p{N}]/u.test(left)&&/\p{P}/u.test(right),closes=/\p{P}/u.test(left)&&/[\p{L}\p{N}]/u.test(right);
      if(!opens&&!closes)return false;
      for(let count=0;count<2;count++){state.push('text','',0).content='*';state.delimiters.push({marker:42,length:2,token:state.tokens.length-1,end:-1,open:opens||run.can_open,close:closes||run.can_close});}
      state.pos+=2;return true;
    });
    const alerts={note:'提示',tip:'技巧',important:'重要',warning:'注意',caution:'警告'};
    engine.core.ruler.before('inline','tailai_blocks',state=>{
      const tokens=state.tokens;
      tokens.forEach((token,index)=>{
        const paragraph=tokens[index+1],body=tokens[index+2];
        if(paragraph?.type!=='paragraph_open'||body?.type!=='inline')return;
        if(token.type==='blockquote_open'){
          const match=body.content.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s+|$)/i);
          if(match){token.meta=match[1].toLowerCase();body.content=body.content.slice(match[0].length);if(!body.content)paragraph.hidden=tokens[index+3].hidden=true;}
        }else if(token.type==='list_item_open'){
          const match=body.content.match(/^\[([ xX])\]\s+/);if(match){token.attrSet('class','md-task-item');body.content=body.content.slice(match[0].length);body.meta={task:match[1]!==' '};}
        }
      });
    });
    rules.blockquote_open=(tokens,index)=>tokens[index].meta?`<blockquote class="md-alert is-${tokens[index].meta}"><div class="md-alert-title">${alerts[tokens[index].meta]}</div>`:'<blockquote>';
    engine.core.ruler.after('inline','tailai_task_inline',state=>{
      for(const body of state.tokens){
        if(body.type!=='inline'||typeof body.meta?.task!=='boolean')continue;
        const start=new state.Token('html_inline','',0),end=new state.Token('html_inline','',0);
        start.content=`<input type="checkbox" disabled${body.meta.task?' checked':''}><span>`;end.content='</span>';
        body.children.unshift(start);body.children.push(end);
      }
    });
    const filePattern=/^file:\/\/(\/(?!\/)[^?#\s\\]+)(?:#L(\d+)(?:-L?(\d+))?)?$/i;
    function fileTarget(url){const match=url.match(filePattern);if(!match)return null;
      try{const path=decodeURIComponent(match[1]).replace(/^\/(?=[A-Za-z]:\/)/,'');if(!/[\x00-\x1f\x7f]/.test(path))return {path:path+(match[2]?':'+match[2]+(match[3]?'-'+match[3]:''):''),line:match[2]?' · L'+match[2]+(match[3]?'–'+match[3]:''):''};}catch(_){}return null;
    }
    const conversation=/^conversation:\/\/[\w.:-]+$/i,web=/^https?:\/\//i,local=/^\/(?:api|static)\//;
    engine.validateLink=url=>!!fileTarget(url)||conversation.test(url)||web.test(url)||local.test(url);
    rules.link_open=(tokens,index)=>{const url=tokens[index].attrGet('href'),file=fileTarget(url);
      if(file)return `<button class="md-file-chip file-badge" type="button" data-copy-path="${escapeHtml(file.path)}" title="复制 ${escapeHtml(file.path)}"><span aria-hidden="true">📄</span> `;
      if(conversation.test(url))return `<a class="md-file-chip" href="${escapeHtml(url)}">`;
      return web.test(url)?`<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">`:'<span>';
    };
    rules.link_close=(tokens,index)=>{let open=index-1;while(open>=0&&tokens[open].type!=='link_open')open--;const url=tokens[open]?.attrGet('href')||'',file=fileTarget(url);
      return file?(file.line?`<small>${file.line}</small>`:'')+'</button>':conversation.test(url)||web.test(url)?'</a>':'</span>';
    };
    rules.image=(tokens,index,opts,env,renderer)=>{const token=tokens[index],url=token.attrGet('src'),alt=escapeHtml(renderer.renderInlineAsText(token.children||[],opts,env));return web.test(url)||local.test(url)?`<button type="button" class="md-img-wrap" data-preview><img src="${escapeHtml(url)}" alt="${alt}" loading="lazy"></button>`:alt;};
    return engine;
  }
  const markdownPolicy={ALLOWED_TAGS:'p div span br hr h1 h2 h3 h4 h5 h6 strong em del kbd blockquote ul ol li input button small pre code a img table thead tbody tr th td'.split(' '),ALLOWED_ATTR:'class id href src alt loading target rel title start type disabled checked style'.split(' '),ADD_URI_SAFE_ATTR:['type'],ALLOW_DATA_ATTR:true,ALLOW_ARIA_ATTR:true,ALLOWED_URI_REGEXP:/^(?:https?:\/\/|conversation:\/\/[\w.:-]+$|\/(?:api|static)\/)/i};
  function renderMarkdown(md,msgId='m0',options={}){
    const factory=window.markdownit||globalThis.markdownit;
    const purifier=window.DOMPurify||globalThis.DOMPurify;
    if(!factory||!purifier?.sanitize){usedFallback=true;return fallbackMarkdown(md,msgId,options);}
    markdownEngine ||= buildMarkdown(factory);options.codeIndex ||= 0;
    const values=new Map();let prefix;
    const protect=(name,value)=>{
      prefix ||= 'tailaimd'+Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('')+'x';
      const key=prefix+values.size;values.set(`data-${name}="${key}"`,`data-${name}="${escapeHtml(value)}"`);return key;
    };
    const html=markdownEngine.render(String(md||''),{msgId,options,protect});
    const clean=purifier.sanitize(html,markdownPolicy);
    return values.size?clean.replace(new RegExp(`data-(?:mermaid-src|tex)="${prefix}\\d+"`,'g'),attr=>values.get(attr)??attr):clean;
  }
  function fallbackMarkdown(md, msgId = 'm0', options={}) {
    const text=String(md || '').replace(/\r\n/g,'\n'), blocks=[];
    let marker='\uE000';while(text.includes(marker))marker+='\uE001';
    const lines=text.replace(/^[ \t]*(`{3,})[^\n]*(?:\n[\s\S]*?(?:^[ \t]*\1`*[ \t]*$|(?![\s\S])))?|`[^`\n]+`|\\\\|\\\$|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/gm,(raw,fence,dollars,brackets)=>{
      if(dollars===undefined && brackets===undefined)return raw;
      blocks.push(mathNode(raw,dollars??brackets,true));return `\n${marker}${blocks.length-1}\n`;
    }).split('\n');
    const out = [], lists = [];
    let codeIndex = options.codeIndex||0;
    function inline(text) {
      return String(text).split(/(`[^`\n]+`|\\\([^\n]+?\\\)|\\[\\$*_`~[\]<>!|]|\$(?![\s$])(?:\\.|[^$\n\\])+?(?<!\s)\$(?!\d)|!?\[[^\]\n]*\]\([^\s)]+\)|<br\s*\/?>|<kbd>.*?<\/kbd>|https?:\/\/[^\s<>"'`，。；！）]+)/gi).map((part,index) => {
        if (!(index%2)) return formatText(part);
        if(part.startsWith('`'))return inlineCode(part);
        if(part.startsWith('\\('))return mathNode(part,part.slice(2,-2));
        if(part.startsWith('\\'))return escapeHtml(part.slice(1));
        if(part.startsWith('$'))return /[^\d\s.,]/.test(part.slice(1,-1))?mathNode(part,part.slice(1,-1)):escapeHtml(part);
        if(/^<br/i.test(part))return '<br>';
        if(/^<kbd>/i.test(part))return `<kbd class="nc-kbd mono">${escapeHtml(part.slice(5,-6))}</kbd>`;
        if(/^https?:/i.test(part))return bareLink(part);
        const image=part.match(/^!\[([^\]]*)\]\(((?:https?:\/\/|\/api\/|\/static\/)[^\s\\)]+)\)$/i);
        if(image)return `<button type="button" class="md-img-wrap" data-preview><img src="${escapeHtml(image[2])}" alt="${escapeHtml(image[1])}" loading="lazy"></button>`;
        const conversation=part.match(/^\[([^\]]+)\]\((conversation:\/\/[\w.:-]+)\)$/);
        if(conversation)return `<a class="md-file-chip" href="${escapeHtml(conversation[2])}">${linkLabel(conversation[1])}</a>`;
        const file = part.match(/^\[([^\]]+)\]\(file:\/\/(\/(?!\/)[^?#\s)]+)(?:#L(\d+)(?:-L?(\d+))?)?\)$/);
        if(file) try {
          const path=decodeURIComponent(file[2]).replace(/^\/(?=[A-Za-z]:\/)/,'');
          if(!/[\u0000-\u001f\u007f]/.test(path)) {
            const target=escapeHtml(path+(file[3]?':'+file[3]+(file[4]?'-'+file[4]:''):''));
            return `<button type="button" class="md-file-chip file-badge" data-copy-path="${target}" title="复制 ${target}"><span aria-hidden="true">📄</span> ${linkLabel(file[1])}${file[3]?` <small>· L${file[3]}${file[4]?'–'+file[4]:''}</small>`:''}</button>`;
          }
        } catch (_) {}
        const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
        if (link) return webLink(link[2],linkLabel(link[1]));
        return escapeHtml(part);
      }).join('');
    }
    const closeList = () => out.push(`</li></${lists.pop().tag}>`);
    const cells = row => row.trim().replace(/^\||\|$/g,'').split(/(?<!\\)\|/).map(cell=>cell.trim().replace(/\\\|/g,'|'));
    for (let pos = 0; pos < lines.length; pos++) {
      const line = lines[pos];
      const list = line.match(/^(\s*)([-*+]|\d+\.)\s+(.+)/);
      if (list) {
        const indent = list[1].replace(/\t/g,'    ').length, tag = /\d/.test(list[2]) ? 'ol' : 'ul';
        while (lists.length && lists.at(-1).indent > indent) closeList();
        if (lists.length && lists.at(-1).indent === indent && lists.at(-1).tag !== tag) closeList();
        if (!lists.length || lists.at(-1).indent < indent) {
          lists.push({tag,indent}); out.push(`<${tag}${tag==='ol' ? ` start="${parseInt(list[2],10)}"` : ''}>`);
        } else out.push('</li>');
        const task=tag==='ul' && list[3].match(/^\[([ xX])\]\s+(.+)/);
        out.push(task?`<li class="md-task-item"><input type="checkbox" disabled${task[1]!==' '?' checked':''}><span>${inline(task[2])}</span>`:`<li>${inline(list[3])}`); continue;
      }
      while (lists.length) closeList();
      const fence = line.match(/^\s*(`{3,})(.*)$/), head = line.match(/^(#{1,6})\s+(.+)/);
      if(line.startsWith(marker)){out.push(blocks[Number(line.slice(marker.length))]);continue;}
      if (fence) {
        const buffer = [], end = new RegExp('^\\s*`{'+fence[1].length+',}\\s*$');
        while (++pos < lines.length && !end.test(lines[pos])) buffer.push(lines[pos]);
        out.push(codeCard(buffer.join('\n'),fence[2].trim().toLowerCase(),msgId,codeIndex++,pos<lines.length));
      } else if (line.includes('|') && lines[pos+1] && cells(lines[pos+1]).every(cell=>/^:?-{3,}:?$/.test(cell)) && cells(line).length===cells(lines[pos+1]).length) {
        const alignment = cells(lines[++pos]).map(cell=>cell.endsWith(':')?(cell.startsWith(':')?'center':'right'):'left');
        const row = (text,tag) => { const values=cells(text); return '<tr>'+alignment.map((align,index)=>`<${tag} style="text-align:${align}">${inline(values[index]||'')}</${tag}>`).join('')+'</tr>'; };
        out.push('<div class="md-table-wrap"><table><thead>'+row(line,'th')+'</thead><tbody>');
        while (lines[pos+1]?.includes('|')) out.push(row(lines[++pos],'td'));
        out.push('</tbody></table></div>');
      } else if (/^>/.test(line)) {
        const quoted=[line.replace(/^> ?/,'')]; while (/^>/.test(lines[pos+1]||'')) quoted.push(lines[++pos].replace(/^> ?/,''));
        const alert=quoted[0].match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i);
        if(alert){const type=alert[1].toLowerCase();quoted.shift();if(alert[2])quoted.unshift(alert[2]);
          out.push(`<blockquote class="md-alert is-${type}"><div class="md-alert-title">${({note:'提示',tip:'技巧',important:'重要',warning:'注意',caution:'警告'})[type]}</div><div>${quoted.map(inline).join('<br>')}</div></blockquote>`);
        }else out.push('<blockquote>'+quoted.map(inline).join('<br>')+'</blockquote>');
      } else if (head) out.push(`<h${head[1].length}>${inline(head[2])}</h${head[1].length}>`);
      else if (/^\s*(?:-{3,}|\*{3,})\s*$/.test(line)) out.push('<hr>');
      else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
    }
    while (lists.length) closeList();
    options.codeIndex=codeIndex;
    return out.join('');
  }

  const richAssets=new Map(), diagramJobs=new WeakMap();
  let diagramQueue=Promise.resolve(), diagramSequence=0, diagramTheme='';
  function loadRichAsset(path,style=false) {
    if(!richAssets.has(path))richAssets.set(path,new Promise((resolve,reject)=>{
      const element=document.createElement(style?'link':'script'), url=path+'?v=1.0.0-oss';
      if(style){element.rel='stylesheet';element.href=url;}else element.src=url;
      element.onload=resolve;element.onerror=()=>{element.remove();richAssets.delete(path);reject(new Error('本地渲染资源加载失败'));};
      document.head.append(element);
    }));
    return richAssets.get(path);
  }
  function renderDiagram(stage,force=false) {
    const src=stage.dataset.mermaidSrc, theme=document.documentElement.dataset.theme==='dark'?'dark':'neutral';
    const previous=diagramJobs.get(stage);
    if(!src || (!force && previous && previous.src===src && previous.theme===theme))return;
    const job={src,theme};diagramJobs.set(stage,job);
    const current=()=>stage.isConnected && diagramJobs.get(stage)===job && stage.dataset.mermaidSrc===src;
    diagramQueue=diagramQueue.then(async()=>{
      if(!current())return;
      await loadRichAsset('/static/vendor/mermaid.min.js');if(!current())return;
      const api=window.mermaid;
      if(diagramTheme!==theme){api.initialize({startOnLoad:false,securityLevel:'strict',theme});diagramTheme=theme;}
      const scratch=document.createElement('div');scratch.className='mermaid-scratch';document.body.append(scratch);
      try {
        const {svg}=await api.render(`tailai_diagram_${++diagramSequence}`,src,scratch);
        if(current())stage.innerHTML=svg;
      }finally{scratch.remove();}
    }).catch(()=>{if(current())stage.replaceChildren();});
  }
  const convCandidates=/\b(?:pc:[\w.:-]{1,64}:[\w.:-]{1,32}:[\w.:-]{1,140}|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\b|[\da-f]{12}\b)/gi;
  const convLinks='a.md-file-chip[href^="conversation://"]',convExclude='pre,.math-tex,.mermaid-card,button,.attach-grid';
  const convCache=new Map(),convRoots=new Set();
  let convBusy=false,convRetryAt=0;
  function conversationIndex(){
    const index=new Map(),put=(key,item)=>{if(typeof key==='string'&&key&&!index.has(key.toLowerCase()))index.set(key.toLowerCase(),item);};
    for(const row of state.threads||[])put(row.id,{...row,kind:'cloud',engine:row.preferred_engine});
    for(const row of state.threads||[]){
      for(const [engine,record] of Object.entries(row.engine_sessions||{})){
        const item={...index.get(row.id.toLowerCase()),engine};
        for(const key of [record,record?.id,record?.session_id])put(key,item);
      }
    }
    for(const row of state.pcSessions||[]){
      const item=index.get(row.imported_thread_id?.toLowerCase())||(row.imported_thread_id?
        {...row,id:row.imported_thread_id,kind:'cloud',updated_at:row.source_updated_at}:{...row,kind:'pc',updated_at:row.source_updated_at});
      for(const key of [row.id,row.native_session_id,row.imported_thread_id])put(key,item);
    }
    return index;
  }
  function conversationChip(item,key,anchor=document.createElement('a')){
    const title=item.title||'未命名会话',label=anchor.textContent.trim().replace(/^`|`$/g,''),preview=item.preview||item.last_preview;
    const raw=!label||[key,item.id].some(id=>id.toLowerCase().startsWith(label.toLowerCase().replace(/(?:…|\.\.\.)$/,'')))||new RegExp('^(?:'+convCandidates.source+')$','i').test(label);
    anchor.classList.add('md-file-chip','conversation-chip');anchor.dataset.convKind=item.kind;
    anchor.setAttribute('href','conversation://'+item.id);anchor.textContent=raw?title:label;
    anchor.title=[title,item.kind==='pc'?'本机会话':'云端对话','引擎：'+(item.engine||'未知'),'更新时间：'+(fmtFullTime(item.updated_at)||'未知'),'ID：'+item.id,...(key.toLowerCase()!==item.id.toLowerCase()?['引用 ID：'+key]:[]),preview].filter(Boolean).join('\n');
    return anchor;
  }
  async function openConversationChip(kind,id){
    if(kind!=='pc'&&state.threadHistoryEnabled&&/^[0-9a-f]{12}$/i.test(id)){
      await jumpHistory(id.toLowerCase());return;
    }
    closeSheet();closeBranch();state.sideScope=kind==='pc'?'pc':'cloud';renderThreads();
    if(kind==='pc')await selectPcSession(id,true);else await selectThread(id,true);
  }
  function scanConversationRefs(root,index,missing){
    function lookup(key){const id=key.toLowerCase(),hit=index.get(id)||convCache.get(id);if(!hit&&!convCache.has(id))missing.add(id);return hit;}
    for(const area of root.querySelectorAll('.md-prose,.user-pill')){
      for(const link of area.querySelectorAll(convLinks)){
        if(link.dataset.convKind||link.closest(convExclude))continue;
        const key=link.getAttribute('href').slice(15),hit=lookup(key);if(hit)conversationChip(hit,key,link);
      }
      const walker=document.createTreeWalker(area,NodeFilter.SHOW_TEXT),nodes=[];
      while(walker.nextNode())if(!walker.currentNode.parentElement.closest('a,'+convExclude))nodes.push(walker.currentNode);
      for(const node of nodes){
        const text=node.data,parts=[];let offset=0;
        for(const match of text.matchAll(convCandidates)){
          const hit=lookup(match[0]);if(!hit)continue;
          const chip=conversationChip(hit,match[0]),codeEl=node.parentElement;
          if(codeEl.matches('code')&&codeEl.childNodes.length===1&&text.trim()===match[0]){
            codeEl.replaceWith(chip);break;
          }
          parts.push(text.slice(offset,match.index),chip);offset=match.index+match[0].length;
        }
        if(parts.length)node.replaceWith(...parts,text.slice(offset));
      }
    }
  }
  async function flushConversationRefs(){
    if(convBusy)return;convBusy=true;
    try{while(convRoots.size){
      const roots=[...convRoots].filter(root=>root.isConnected),missing=new Set(),index=conversationIndex();convRoots.clear();
      for(const root of roots)scanConversationRefs(root,index,missing);
      if(Date.now()<convRetryAt||!missing.size)continue;
      const ids=[...missing];let received=false;
      for(let at=0;at<ids.length;at+=50){
        const batch=ids.slice(at,at+50);
        try{const {items}=await apiFetch('/api/history/resolve',{method:'POST',silent:true,body:JSON.stringify({ids:batch})});
          for(const key of batch)convCache.set(key,items[key]||null);received=true;
        }catch{convRetryAt=Date.now()+60000;break;}
      }
      if(received)for(const root of roots)if(root.isConnected)scanConversationRefs(root,index,new Set());
    }}finally{convBusy=false;}
  }
  function enhanceRichContent(root) {
    convRoots.add(root);if(convRoots.size===1)queueMicrotask(flushConversationRefs);
    const math=[...root.querySelectorAll('.math-tex')].filter(node=>!node.querySelector('.katex'));
    if(math.length)Promise.all([loadRichAsset('/static/vendor/katex/katex.min.css',true),loadRichAsset('/static/vendor/katex/katex.min.js')]).then(()=>{
      for(const node of math)if(node.isConnected && node.matches('.math-tex') && !node.querySelector('.katex'))node.innerHTML=window.katex.renderToString(node.dataset.tex,{displayMode:node.dataset.display==='1',throwOnError:false});
    }).catch(()=>{});
    root.querySelectorAll('.mermaid-stage').forEach(stage=>renderDiagram(stage));
  }
  function renderUserBody(rest) {
    return rest.split(/(^[ \t]*`{3,}[^\n]*\n[\s\S]*?(?:^[ \t]*`{3,}[ \t]*$|(?![\s\S]))|`[^`\n]+`|https?:\/\/[^\s<>"'`，。；！）]+)/gm).map((part,index)=>{
      if(!(index%2))return escapeHtml(part);
      if(/^\s*```/.test(part)){const [header,...code]=part.split('\n');if(/^\s*`{3,}\s*$/.test(code.at(-1)))code.pop();return `<pre><code>${highlightCode(code.join('\n'),header.trim().replace(/^`+/,'').trim())}</code></pre>`;}
      return part.startsWith('`')?inlineCode(part):bareLink(part);
    }).join('');
  }
  function renderUserMessageHtml(rawText) {
    const groups=[]; let quote=[], body=[], fence=0;
    const flush=()=>{
      const reply=body.join('\n');
      groups.push(quote.length?`<div class="user-quote-group"><div class="user-quote-box">${escapeHtml(quote.join('\n'))}</div><div class="user-quote-reply">${renderUserBody(reply.replace(/^\n+|\n+$/g,''))}</div></div>`:renderUserBody(reply));
      quote=[];body=[];
    };
    for(const line of String(rawText||'').split(/\r?\n/)){
      const marker=line.match(/^\s*(`{3,})(.*)$/);
      if(fence){body.push(line);if(marker && marker[1].length>=fence && !marker[2].trim())fence=0;}
      else if(marker){body.push(line);fence=marker[1].length;}
      else if(/^\s*>/.test(line)){if(body.length)flush();quote.push(line.replace(/^\s*> ?/,''));}
      else if(line.trim()==='---'){flush();groups.push('<hr class="user-msg-sep">');}
      else body.push(line);
    }
    flush();return groups.join('');
  }
  function formatQuotePayload(snippets,rawDraft) {
    const annotated=[],plain=[];
    for(const snippet of snippets){
      const block=snippet.text.split(/\r?\n/).map(line=>'> '+line).join('\n');
      const comment=snippet.comment?.trim();
      if(comment)annotated.push(block+'\n\n'+comment);else plain.push(block);
    }
    const main=[plain.join('\n>\n'),String(rawDraft||'').trim() || (!annotated.length && plain.length?'请结合上述引用内容继续分析回答。':'')].filter(Boolean).join('\n\n');
    return [annotated.join('\n\n'),main].filter(Boolean).join('\n\n---\n\n');
  }

  function parsedReference(value) {
    return /^conversation:\/\/([0-9a-f]{12})$/i.exec(String(value).trim())?.[1].toLowerCase() || '';
  }
  function referenceLink(id,title) {
    return `<a class="md-file-chip" data-history-link="${escapeHtml(id)}" href="#thread=${escapeHtml(id)}">↗ ${escapeHtml(title || id)}</a>`;
  }
  function showHistoryMenu(id) {
    const t=state.threads.find(row=>row.id===id);
    if(!t)return;
    const copyActions=state.threadHistoryEnabled?`<code>${escapeHtml(id)}</code><button type="button" class="soft-btn" id="copyHistoryId">复制对话 ID</button><button type="button" class="soft-btn" id="copyHistoryRef">复制对话引用</button>`:'';
    openSheet(t.title, `<div class="history-actions">${copyActions}<button type="button" class="soft-btn" id="historyArchive" data-archive-tid="${escapeHtml(id)}">${isThreadArchived(id)?'取消归档':'归档'}</button><button type="button" class="soft-btn" id="historyMoveUp" ${sidebarMovePlan(id,-1)?'':'disabled'}>上移</button><button type="button" class="soft-btn" id="historyMoveDown" ${sidebarMovePlan(id,1)?'':'disabled'}>下移</button><span class="history-touch-tools"><button type="button" class="soft-btn" id="historyPin">${t.pinned?'取消置顶':'置顶'}</button><button type="button" class="soft-btn" id="historyRename">重命名</button><button type="button" class="soft-btn" id="historyDelete">删除</button></span></div>`);
    const copy=async(value,label)=>{const ok=await copyTextSafe(value);if(ok)closeSheet();showToast(ok?'已复制'+label:'复制失败，请检查剪贴板权限');};
    if(state.threadHistoryEnabled){
      $('copyHistoryId').onclick=()=>copy(id,'对话 ID');
      $('copyHistoryRef').onclick=()=>copy('conversation://'+id,'对话引用');
    }
    $('historyArchive').onclick=()=>{closeSheet();toggleThreadArchive(id);};
    $('historyMoveUp').onclick=()=>{closeSheet();moveSidebarThread(id,-1);};
    $('historyMoveDown').onclick=()=>{closeSheet();moveSidebarThread(id,1);};
    $('historyPin').onclick=async()=>{closeSheet();try{await updateThreadMeta(id,{pinned:t.pinned?0:1});}catch(err){showToast(err.message);}};
    $('historyRename').onclick=()=>openRenameSheet(t);
    $('historyDelete').onclick=event=>confirmSidebarDelete(event.currentTarget,id,true);
  }
  function selectReference(id, existing=null) {
    if(state.activePcSessionId || !state.threadHistoryEnabled){showToast('请在云端对话中添加引用');return;}
    const origin=draftKey(), epoch=navigation, rows=new Map(), chosen=new Map((existing?.items||[]).map(i=>[i.id,i]));
    let title='', before=null, first=true, busy=false, limit=4;
    openSheet('选择要带给 AI 的消息', `<div id="refPicker"><p id="refHint" role="status">正在读取历史…</p><div id="refChoices"></div><div class="history-actions"><button class="soft-btn" id="refOlder" hidden>更早消息</button><button class="solid-btn" id="refUse" disabled>插入引用</button></div></div>`,true);
    const root=$('refPicker'), live=()=>root.isConnected && !$('sheetOverlay').hidden && origin===draftKey() && epoch===navigation;
    const verb=existing?'更新引用':state.quotes.some(q=>q.threadId)?'替换引用':'插入引用';
    const controls=()=>{const use=$('refUse');use.disabled=busy || !chosen.size || first;use.textContent=`${verb}（${chosen.size}/${limit}）`; $('refOlder').hidden=before==null;$('refOlder').disabled=busy;};
    const rowHtml=i=>`<label class="history-choice"><input type="checkbox" value="${Number(i.id)}" ${chosen.has(i.id)?'checked':''}><span><b>${i.role==='user'?'用户':'助手'} #${Number(i.id)}${i.clipped?' · 仅带入下方节选':''}</b><span class="history-excerpt">${escapeHtml(i.text)}</span></span></label>`;
    const load=async()=>{
      if(busy)return;busy=true;controls();
      try{
        const page=await apiFetch(`/api/threads/${id}/reference`+(before?'?before='+before:''),{silent:true});if(!live())return;
        title=page.title;limit=page.max_selected;before=page.before;
        for(const i of page.items){rows.set(i.id,i);if(chosen.has(i.id))chosen.set(i.id,i);}
        if(first && !existing)page.items.slice(0,limit).forEach(i=>chosen.set(i.id,i));
        first=false;
        $('refHint').textContent=`${title} · 仅发送勾选的正文，每条最多 ${page.excerpt_limit} 字；不含附件、工具记录或思考。`;
        const displayed=new Map([...chosen,...rows]);
        $('refChoices').innerHTML=[...displayed.values()].sort((a,b)=>b.id-a.id).map(rowHtml).join('') || '没有可引用的正文';
      }catch(err){if(live())$('refHint').textContent=err.message;}finally{busy=false;if(live())controls();}
    };
    root.onchange=e=>{const box=e.target;if(box.type!=='checkbox')return;const mid=Number(box.value);
      if(box.checked && chosen.size>=limit){box.checked=false;showToast(`最多选择 ${limit} 条，请先取消一条`);return;}
      if(box.checked)chosen.set(mid,rows.get(mid)||existing?.items.find(i=>i.id===mid));else chosen.delete(mid);controls();};
    $('refOlder').onclick=load;
    $('refUse').onclick=()=>{if(!live() || !chosen.size)return;
      state.quotes=state.quotes.filter(q=>!q.threadId);state.quotes.push({threadId:id,title,items:[...chosen.values()].sort((a,b)=>a.id-b.id)});
      storeDraft();renderQuoteTray();closeSheet();focusWithoutKeyboard($('promptInput'));};
    load();
  }
  async function jumpHistory(id, mid=0) {
    if(!/^[0-9a-f]{12}$/.test(id))return;
    closeSheet();closeBranch();state.sideScope='cloud';renderThreads();
    await selectThread(id,true);
    if(state.activeThread?.id!==id || !mid)return;
    const epoch=navigation;
    while(navigation===epoch && historyPage.before>mid && !state.messages.some(m=>m.id===mid)){
      const before=historyPage.before;await loadOlder();if(historyPage.before===before)break;
    }
    if(navigation!==epoch)return;
    const idx=state.messages.findIndex(m=>m.id===mid);
    if(idx>=0 && !cards.has(mid))renderStream();
    const el=cards.get(mid)?.node;
    if(el){follow=false;el.scrollIntoView({block:'center'});el.classList.add('branch-anchor');setTimeout(()=>el.classList.remove('branch-anchor'),1500);}
    else showToast('对话已打开，命中消息未能定位或已删除');
  }
  function openHistorySearch() {
    openSheet('搜索云端历史', `<input type="search" id="historyQuery" class="clean-input" maxlength="160" placeholder="对话标题、ID（含前缀/原生 UUID）或消息正文" aria-label="搜索云端历史"><p id="historyHint" role="status">输入关键词开始搜索</p><div id="historyHits"></div>`,true);
    const input=$('historyQuery'),hits=$('historyHits'),hint=$('historyHint');let timer,controller,seq=0;
    input.oninput=()=>{clearTimeout(timer);controller?.abort();const q=input.value.trim(), version=++seq;hits.replaceChildren();hint.textContent=q?'正在查找…':'输入关键词开始搜索';if(!q)return;
      timer=setTimeout(async()=>{if(!input.isConnected || $('sheetOverlay').hidden)return;controller=new AbortController();try{
        const data=await apiFetch('/api/history/search?q='+encodeURIComponent(q),{signal:controller.signal,silent:true,cache:'no-store'});
        if(version!==seq || !input.isConnected)return;
        hint.textContent=data.more?'仅显示最近更新的 30 个匹配对话，请缩小关键词':`${data.results.length} 个匹配对话`;
        hits.innerHTML=data.results.map(r=>`<button type="button" class="history-hit" data-hit="${escapeHtml(r.id)}" data-message="${Number(r.message_id)||0}"><b>${escapeHtml(r.title)}</b><small>${escapeHtml(fmtFullTime(r.updated_at))} · ${escapeHtml(r.id)}</small><span>${escapeHtml(r.snippet||'标题匹配')}</span></button>`).join('');
      }catch(err){if(version===seq && err.name!=='AbortError')hint.textContent=err.message;}},220);};
    hits.onclick=e=>{const hit=e.target.closest('[data-hit]');if(hit)jumpHistory(hit.dataset.hit,Number(hit.dataset.message)).catch(err=>showToast(err.message));};focusWithoutKeyboard(input);
  }
  function updateHistoryLocation(id) {
    if(!state.threadHistoryEnabled || typeof history==='undefined')return;
    if(id || location.hash.startsWith('#thread='))history.replaceState(null,'',location.pathname+location.search+(id?'#thread='+id:''));
  }

  function renderQuoteTray() {
    syncComposerActions();
    const tray = $('quoteTray');
    if (!tray) return;
    if (!state.quotes.length) {
      tray.hidden = true;
      tray.innerHTML = '';
      return;
    }
    tray.hidden = false;
    tray.innerHTML = state.quotes.map((q, idx) => q.threadId ? `<div class="quote-card-item"><div class="quote-card-body">${referenceLink(q.threadId,q.title)}<button type="button" class="soft-btn is-sm" data-edit-reference="${idx}">查看 / 修改 ${q.items.length} 条节选</button></div><button type="button" class="quote-card-del" data-del-quote="${idx}" aria-label="移除对话引用">✕</button></div>` : `
      <div class="quote-card-item">
        <div class="quote-card-body">
          <div class="quote-card-src">❝ 引用 ${escapeHtml(q.source || '回复')}</div>
          <div class="quote-card-txt">${escapeHtml(q.text)}</div>
          <div class="quote-card-comment">${q.comment?'批注：'+escapeHtml(q.comment):'无独立批注，随下方输入框发送'}</div>
        </div>
        <button type="button" class="soft-btn is-sm" data-edit-quote="${idx}">编辑</button>
        <button type="button" class="soft-btn is-sm" data-del-quote="${idx}">✕ 删除</button>
      </div>
    `).join('');
  }

  function cloneQuotes(quotes){return JSON.parse(JSON.stringify(quotes));}
  let quoteEditor=null, pendingQuoteSlots=null;
  function positionQuoteEditor(){
    if(!quoteEditor)return;
    const panel=$('inlineQuotePopover'),input=$('inlineQuoteInput'),view=window.visualViewport;
    const width=view?.width??window.innerWidth,height=view?.height??window.innerHeight;
    const left=view?.offsetLeft||0,top=view?.offsetTop||0,mobile=window.innerWidth<=640,gap=mobile?0:8;
    panel.style.width=Math.min(mobile?width:430,width-2*gap)+'px';panel.style.maxHeight=(height-2*gap)+'px';
    input.style.height='auto';input.style.height=Math.min(input.scrollHeight+2,height*.35)+'px';
    const rect=quoteEditor.rect,w=panel.offsetWidth,h=panel.offsetHeight;
    const x=rect?rect.left:(width-w)/2+left;
    const y=rect?(rect.bottom+h+2*gap<=top+height?rect.bottom+gap:rect.top-gap-h):(height-h)/2+top;
    panel.style.left=(mobile?left:Math.max(left+gap,Math.min(left+width-w-gap,x)))+'px';
    panel.style.top=(mobile?top+height-h:Math.max(top+gap,Math.min(top+height-h-gap,y)))+'px';
  }
  function openQuoteEditor(text,source,rect=null){
    text=String(text||'').trim().slice(0,2400);if(!text)return;
    const existing=state.quotes.find(item=>!item.threadId && item.text===text);
    quoteEditor={text,source:existing?.source||source||'助手回复',rect,key:draftKey()};
    $('inlineQuoteSource').textContent='❝ '+quoteEditor.source;$('inlineQuotePreview').textContent=text;
    $('inlineQuoteInput').value=existing?.comment||'';$('selectionPopover').hidden=true;
    $('inlineQuotePopover').hidden=false;positionQuoteEditor();focusWithoutKeyboard($('inlineQuoteInput'));
  }
  function closeQuoteEditor(){if(quoteEditor){quoteEditor=null;$('inlineQuotePopover').hidden=true;}}
  function finishQuoteEditor(action){
    if(!quoteEditor)return;
    if(action==='cancel'){closeQuoteEditor();return;}
    const {text,source,key}=quoteEditor;if(key!==draftKey()){closeQuoteEditor();return;}
    const input=$('inlineQuoteInput'),comment=action==='quote'?'':input.value.trim();
    if(action==='add' && !comment){showToast('请先填写批注，或选择「仅引用」');focusWithoutKeyboard(input);return;}
    const index=state.quotes.findIndex(item=>!item.threadId && item.text===text);
    const reserved=pendingQuoteSlots?.key===key?pendingQuoteSlots.texts:[];
    if(reserved.includes(text)){showToast('这段引用正在发送，请等待发送结果');return;}
    if(index>=0)state.quotes[index]={text,source,comment};
    else if(state.quotes.filter(item=>!item.threadId).length+reserved.length<8)state.quotes.push({text,source,comment});
    else {showToast('最多可添加 8 条划词引用，请先移除一条');return;}
    closeQuoteEditor();storeDraft();renderQuoteTray();
    if(action==='send')return sendOrStop();
    focusWithoutKeyboard($('promptInput'));
  }
  function bindQuoteEditor(){
    const panel=$('inlineQuotePopover'),input=$('inlineQuoteInput');
    input.addEventListener('input',positionQuoteEditor);
    panel.addEventListener('keydown',event=>{
      if(event.isComposing || event.keyCode===229)return;
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();finishQuoteEditor('cancel');}
      else if(event.target===input && event.key==='Enter' && !event.shiftKey && !event.altKey && enterSubmits(event)){event.preventDefault();event.stopPropagation();finishQuoteEditor(event.ctrlKey||event.metaKey?'send':'add');}
    });
    panel.addEventListener('click',event=>{const button=event.target.closest('[data-quote-action]');if(button)finishQuoteEditor(button.dataset.quoteAction);});
    document.addEventListener('click',event=>{
      if(!quoteEditor || panel.contains(event.target))return;
      if(!input.value.trim()){closeQuoteEditor();return;}
      event.preventDefault();event.stopImmediatePropagation();showToast('批注尚未提交，请先添加或取消');focusWithoutKeyboard(input);
    },true);
    window.addEventListener('resize',positionQuoteEditor);
    for(const event of ['resize','scroll'])window.visualViewport?.addEventListener(event,positionQuoteEditor);
  }
