(() => {
  'use strict';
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
  // 请求、界面状态、上下文指标与会话导航。
  async function apiFetch(path, opts = {}) {
    const finish=opts.silent ? ()=>{} : requestFeedback(opts.method && opts.method!=='GET');
    try {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    const resp = await fetch(path, Object.assign({}, opts, { headers }));
    if (resp.status === 401) {
      stopIdleDetail();detailCache.clear();
      $('lockOverlay').hidden = false;
      throw new Error('需要口令解锁');
    }
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw Object.assign(new Error(data.detail || data.error || `HTTP ${resp.status}`),{status:resp.status});
    const liveStamp = resp.headers?.get?.('X-TailAI-Live-Stamp');
    if (liveStamp && data && typeof data === 'object' && !Array.isArray(data)) {
      Object.defineProperty(data, '_liveStamp', { value: liveStamp, enumerable: false, configurable: true });
    }
    return data;
    } finally {finish();}
  }

  function applyTheme(t) {
    const theme = t === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('tailai_theme', theme);
    $('themeBtn').innerHTML = `<span>${theme === 'dark' ? ICONS.sun : ICONS.moon}</span>`;
    $('metaThemeColor').setAttribute('content', theme === 'dark' ? '#0b0e14' : '#f6f7fa');
    syncNativeBars(theme);
    document.querySelectorAll('.mermaid-stage').forEach(stage=>renderDiagram(stage));
  }
  function applyChatWidth(mode) {
    const val = mode === 'wide' || mode === 'standard' ? mode : 'full';
    document.documentElement.setAttribute('data-chat-width', val);
    try { localStorage.setItem('tailai_chat_width', val); } catch (_) {}
  }

  function isTouchLayout(){return typeof matchMedia==='function' && matchMedia('(pointer: coarse)').matches;}
  function focusWithoutKeyboard(element){if(!isTouchLayout())element?.focus?.({preventScroll:true});}
  function floatingSidebar(){return window.innerWidth<=860 || (window.innerHeight<=500 && window.innerWidth>window.innerHeight);}
  function popoverBounds(){
    const view=window.visualViewport, left=view?.offsetLeft||0, top=view?.offsetTop||0;
    const right=left+(view?.width||innerWidth),bottom=top+(view?.height||innerHeight);
    return {left:left+8,right:right-8,top:Math.min(bottom-8,Math.max(top,document.querySelector?.('.floating-header')?.getBoundingClientRect().bottom||0)+8),bottom:bottom-8};
  }
  function placeComposerPopover(pop,button,anchor=button,dock=false){
    const bounds=popoverBounds(), edge=Math.min(bounds.bottom,anchor.top-8), start=Math.max(bounds.top,(button.bottom??button.top)+8);
    const above=edge-bounds.top, below=bounds.bottom-start, up=dock||above>=below;
    const height=Math.max(0,dock?Math.min(Math.round((window.visualViewport?.height||innerHeight)*.78),bounds.bottom-bounds.top):up?above:below);
    Object.assign(pop.style,{left:Math.max(bounds.left,Math.min(bounds.right-pop.offsetWidth,button.left))+'px',maxHeight:height+'px',bottom:'auto'});
    pop.style.top=up?'auto':start+'px';
    pop.style.bottom=up?(innerHeight-(dock?bounds.bottom:edge))+'px':'auto';
  }
  function syncSidebarToggleAria() {
    const btn = $('toggleSidebarBtn');
    if (!btn) return;
    const open = floatingSidebar()
      ? $('sidebar').classList.contains('is-mobile-open')
      : !$('appShell').classList.contains('sidebar-collapsed');
    btn.setAttribute('aria-expanded', String(open));
  }

  function toggleMobileSidebar(force) {
    const wasOpen = $('sidebar').classList.contains('is-mobile-open');
    const open = typeof force === 'boolean' ? force : !wasOpen;
    if(open){if(side)closeBranch();if(state.uiPrefs.drawer_open)setOverview(false);}
    else if (wasOpen && typeof closeSideFilter === 'function') closeSideFilter();
    $('sidebar').classList.toggle('is-mobile-open', open);
    $('sidebarBackdrop').hidden = !open;
    syncSidebarToggleAria();
  }

  function handleSidebarToggle() {
    if (floatingSidebar()) toggleMobileSidebar();
    else if ($('appShell').classList.toggle('sidebar-collapsed')) closeSideFilter();
    syncSidebarToggleAria();
  }

  function getEngineSpec(eid) {
    return state.engines.find((e) => e.id === eid) || state.engines[0] || { id: eid, name: eid, preset_models: [] };
  }

  function cleanEngineTitle(eid) {
    if (eid === 'agy') return 'AGY (Gemini)';
    if (eid === 'codex') return 'Codex';
    if (eid === 'claude') return 'Claude';
    if (eid === 'kimi') return 'Kimi Code';
    if (eid === 'glm') return 'GLM Coding';
    if (eid === 'muse') return 'Meta Muse';
    const found = state.engines.find((e) => e.id === eid);
    return found?.name || (isLegacyProvider(eid) ? legacyProviderName(eid) : eid);
  }

  function shortTabTitle(eid) {
    if (eid === 'agy') return 'Gemini';
    if (eid === 'codex') return 'Codex';
    if (eid === 'claude') return 'Claude';
    if (eid === 'kimi') return 'Kimi';
    if (eid === 'glm') return 'GLM';
    if (eid === 'muse') return 'Muse';
    const found = state.engines.find((e) => e.id === eid);
    return found?.name || (isLegacyProvider(eid) ? legacyProviderName(eid) : eid);
  }

  function resolveEffectiveExit() {
    let tid = state.selectedExit;
    if (!tid || tid === 'auto') {
      tid = getEngineSpec(state.selectedEngine).default_exit || 'direct';
    }
    return state.exits.find((x) => x.id === tid) || state.exits[0];
  }

  const FRONTEND_MODEL_PRICING = {
    "gpt-5.4": [2.5, 0.25, 15.0],
    "gpt-5.4-codex": [2.5, 0.25, 15.0],
    "gpt-5.3-codex": [2.0, 0.2, 8.0],
    "gpt-5.1-codex": [2.0, 0.2, 8.0],
    "gpt-5": [1.25, 0.125, 10.0],
    "gpt-5.4-mini": [0.4, 0.04, 1.6],
    "gpt-4.1": [2.00, 0.50, 8.00],
    "gpt-4.1-mini": [0.40, 0.10, 1.60],
    "gpt-4.1-nano": [0.10, 0.025, 0.40],
    "gpt-4o": [2.50, 1.25, 10.00],
    "gpt-4o-mini": [0.15, 0.075, 0.60],
    "o1": [15.00, 7.50, 60.00],
    "o3": [2.0, 0.5, 8.0],
    "o3-mini": [1.10, 0.55, 4.40],
    "o4-mini": [1.1, 0.275, 4.4],
    "claude-fable-5.2": [8, 0.20, 40],
    "claude-fable-5-2": [8, 0.20, 40],
    "claude-fable-5.1": [10, 0.25, 50],
    "claude-fable-5": [10, 1, 50],
    "claude-opus-5": [5, 0.5, 25],
    "claude-opus-4-8": [5, 0.5, 25],
    "claude-opus-4-7": [5, 0.5, 25],
    "claude-opus-4-6": [5, 0.5, 25],
    "claude-opus-4-5": [5, 0.5, 25],
    "claude-opus-4-1": [15.0, 1.5, 75.0],
    "opus": [5, 0.5, 25],
    "claude-sonnet-5": [2, 0.1, 10],
    "claude-sonnet-4-6": [3.0, 0.3, 15.0],
    "claude-sonnet-4-5": [3.0, 0.3, 15.0],
    "claude-sonnet-4": [3.0, 0.3, 15.0],
    "sonnet": [3.0, 0.3, 15.0],
    "claude-haiku-5-5": [0.1, 0.01, 0.5],
    "claude-haiku-4-5": [1, 0.1, 5],
    "haiku": [1, 0.1, 5],
    "gemini-2.5-pro": [1.25, 0.31, 10.0],
    "gemini-2.5-flash": [0.3, 0.075, 2.5],
    "kimi-for-coding": [0.6, 0.1, 2.5],
    "kimi-k2.5": [0.6, 0.1, 2.4],
    "muse-spark-1.3": [1.25, 0.15, 4.25],
    "muse-spark-1.2": [1.25, 0.15, 4.25],
    "muse-wonder": [3.5, 0.4, 14.0],
    "deepseek-v4.1-flash": [0.14, 0.02, 0.28],
    "hy4-preview": [0.8, 0.16, 2.0],
    "hy3": [0.4, 0.08, 1.0],
    "hy4flash-free": [0.0, 0.0, 0.0],
    "kimi-k3": [3, 0.3, 15],
    "kimi-k2.8-preview": [0.6, 0.12, 2.0],
    "kimi-k2.6": [0.55, 0.1, 1.8],
    "glm-5.3": [1.40, 0.14, 4.40],
    "glm-5.3-flash": [0.1, 0.02, 0.3],
    "glm-5.2": [0.5, 0.1, 1.5],
    "glm-5.1": [0.5, 0.1, 1.5],
    "glm-4.7": [0.35, 0.07, 1.0],
    "gpt-5.3-codex-spark": [2, 0.2, 8],
    "codex-auto-review": [2, 0.2, 8],
    "gpt-5.2": [1.75, 0.175, 7],
    "kimi-k3.1-pro": [2, 0.2, 10],
    "gemini-3.1-pro": [1.5, 0.15, 10],
    "gemini-3-pro": [1.5, 0.15, 10],
    "claude-opus-5-5": [4, 0.20, 20],
    "claude-sonnet-5-5": [2, 0.1, 10],
    "kimi-k2-thinking": [0.6, 0.1, 2.5],
  };
  const phaseKeys = ['context_input','thinking','tools','answer'];
  const phaseLabels = ['输入与上下文','深度思考','工具调用与回传','最终正文'];
  const positive = value => Number.isFinite(Number(value)) ? Math.max(0,Number(value)) : 0;
  function pricingFor(model,engine) {
    const raw=String(model||'').trim().toLowerCase();
    const table=state.modelPricing && Object.keys(state.modelPricing).length ? state.modelPricing : FRONTEND_MODEL_PRICING;
    const lookup=k=>{
      if(!k||!Object.prototype.hasOwnProperty.call(table,k))return null;
      const entry=table[k];
      return Array.isArray(entry)?entry:[entry.in_per_1m,entry.cache_per_1m,entry.out_per_1m];
    };
    const candidates=raw.includes('/')?[raw,raw.slice(raw.lastIndexOf('/')+1)]:[raw];
    let key='', rates=null;
    for(const cand of candidates){
      if(!cand)continue;
      if((rates=lookup(cand))){key=cand;break;}
      let cur=cand;
      for(let i=0;i<3;i++){
        const nxt=cur.replace(/-(?:20\d{6}|20\d{2}-\d{2}-\d{2})$/,'').replace(/-(?:low|medium|high|xhigh)$/,'');
        if(nxt===cur)break;
        cur=nxt;
        if((rates=lookup(cur))){key=cur;break;}
      }
      if(rates)break;
    }
    const known=Boolean(rates);
    const [in_per_1m,cache_per_1m,out_per_1m]=known?rates:[0,0,0];
    return {pricing_known:known,matched_model:known?key:'',in_per_1m,cache_per_1m,out_per_1m,multiplier:1,usd_to_cny:7.25};
  }
  function scalePricing(pricing, multiplier) {
    if (multiplier === 1) return pricing;
    return {...pricing,multiplier,in_per_1m:pricing.in_per_1m*multiplier,
      cache_per_1m:pricing.cache_per_1m*multiplier,out_per_1m:pricing.out_per_1m*multiplier};
  }
  function referenceCost(pricing, input, cached, output) {
    const cache=Math.min(input,cached);
    return ((input-cache)*positive(pricing.in_per_1m)+cache*positive(pricing.cache_per_1m)+output*positive(pricing.out_per_1m))/1e6;
  }
  function calcModelCostUsd(model, engine, inputTokens, cachedTokens, outputTokens, storedCost = 0) {
    const pricing = pricingFor(model, engine);
    const cost = pricing.pricing_known
      ? referenceCost(pricing,positive(inputTokens),positive(cachedTokens),positive(outputTokens))
      : positive(storedCost);
    return { cost: Number(cost.toFixed(6)), known: pricing.pricing_known || cost > 0, pricing };
  }
  function usageLabel(sm) {
    return sm.exact_usage?'接口实报':sm.usage_source==='mixed'?'部分实报，其余估算':'本地估算';
  }
  function costLabel(cost,known=true) { return known?'≈ '+fmtUsd(cost):'费用未知'; }
  const stageCache=new WeakMap();
  function ensureStageMetrics(msg) {
    if(msg.status==='streaming')return computeStageMetrics(msg);
    const hit=stageCache.get(msg);if(hit)return hit;
    const result=computeStageMetrics(msg);stageCache.set(msg,result);return result;
  }
  function legacyAgyStepCounts(msg, saved) {
    const steps=saved.api_steps;
    // 流式快照可能只保留末步；不能把裁剪后的明细当成全轮用量。
    if(msg.engine!=='agy' || !Array.isArray(steps) || !steps.length || saved.ctx_stats?.[1]>steps.length)return null;
    const totals={input_tokens:0,cached_tokens:0,output_tokens:0,reasoning_tokens:0};
    for(const step of steps){
      if(step?.exact_usage!==true)return null;
      for(const key of Object.keys(totals)){
        const count=Object.hasOwn(step,key)?step[key]:key==='cached_tokens'||key==='reasoning_tokens'?0:undefined;
        if(!Number.isInteger(count)||count<0)return null;
        totals[key]+=count;
      }
    }
    // 早期 AGY 续聊可能把整场会话的累计用量写成单轮用量。
    return totals.input_tokens>0 && (saved.input_tokens??msg.input_tokens)>totals.input_tokens &&
      (saved.output_tokens??msg.output_tokens)>totals.output_tokens ? totals : null;
  }
  function repriceModelBreakdown(items, engine, multiplier) {
    return items.map(item=>{
      const pricing=scalePricing(pricingFor(item.model,engine),multiplier);
      const cost=referenceCost(pricing,positive(item.input_tokens),positive(item.cached_tokens),positive(item.output_tokens));
      return {...item,pricing,cost_known:pricing.pricing_known,cost_usd:Number(cost.toFixed(6))};
    });
  }
  function computeStageMetrics(msg) {
    const saved=msg.stage_metrics || {}, local=pricingFor(msg.model,msg.engine);
    const multiplier=positive(saved.pricing?.multiplier)||1;
    const pricing=local.pricing_known?scalePricing(local,multiplier):saved.pricing?.pricing_known!=null?saved.pricing:local;
    const exact=legacyAgyStepCounts(msg,saved);
    const count=(key,fallback=0)=>exact?.[key] ?? (saved[key]!=null || saved.exact_usage
      ? positive(saved[key]??msg[key]) : positive(msg[key])||fallback);
    const text=extractInlineThink(msg.content,msg.thinking);
    const steps=(msg.tool_events||[]).map((event,index)=>({index:index+1,title:event.title||'工具',status:event.status,arg_tokens:estCharsToTokens(event.detail),output_tokens:estCharsToTokens(event.output),duration_ms:positive(event.duration_ms)}));
    const sum=key=>steps.reduce((acc,step)=>acc+step[key],0);
    const savedTools=saved.phases?.tools;
    const args=sum('arg_tokens'),results=positive(savedTools?.result_tokens??sum('output_tokens'));
    const input=count('input_tokens',results),cached=Math.min(input,count('cached_tokens'));
    const thought=count('reasoning_tokens',positive(saved.phases?.thinking?.tokens??estCharsToTokens(text.thinking)));
    const output=count('output_tokens',thought+args+estCharsToTokens(text.content));
    const toolIn=Math.min(input,positive(savedTools?.feed_input_tokens??results)),reason=Math.min(output,thought);
    const calls=positive(savedTools?.call_tokens??args),savedAnswer=positive(saved.phases?.answer?.tokens);
    const toolOut=Math.min(output-reason,exact && savedAnswer ? Math.round((output-reason)*calls/(calls+savedAnswer)) : calls);
    const counts=[input-toolIn,reason,toolIn+toolOut,output-reason-toolOut];
    const contextCache=Math.min(cached,counts[0]);
    const weights=[referenceCost(pricing,counts[0],contextCache,0),referenceCost(pricing,0,0,reason),
      referenceCost(pricing,toolIn,cached-contextCache,toolOut),referenceCost(pricing,0,0,counts[3])];
    const weightTotal=weights.reduce((a,b)=>a+b,0);
    const breakdown=local.pricing_known && Array.isArray(saved.model_breakdown)
      ? repriceModelBreakdown(saved.model_breakdown,msg.engine,multiplier) : null;
    const reference=breakdown?.some(item=>item.cost_known) ? breakdown.reduce((total,item)=>total+item.cost_usd,0)
      : referenceCost(pricing,input,cached,output);
    const cost=local.pricing_known?Number(reference.toFixed(6)):positive(saved.cost_usd ?? (positive(msg.cost_usd)||reference));
    const phaseCost=index=>weightTotal?cost*(weights[index]/weightTotal):(index===3?cost:0);
    const phases=Object.fromEntries(phaseKeys.map((key,index)=>[key,{label:phaseLabels[index],tokens:counts[index],estimated:true,cost_usd:phaseCost(index)}]));
    const toolsMs=Math.min(positive(msg.duration_ms),sum('duration_ms'));
    const restMs=Math.max(0,positive(msg.duration_ms)-toolsMs), thinkMs=Math.round(restMs*reason/Math.max(1,reason+counts[3]));
    Object.assign(phases.context_input,{cached_tokens:contextCache,prompt_tokens:counts[0],history_tokens:0});
    Object.assign(phases.thinking,{chars:text.thinking.length,duration_ms:thinkMs});
    Object.assign(phases.answer,{chars:text.content.length,duration_ms:restMs-thinkMs});
    Object.assign(phases.tools,{step_count:steps.length,call_tokens:toolOut,result_tokens:results,feed_input_tokens:toolIn,cached_tokens:cached-contextCache,duration_ms:toolsMs,steps});
    for(const key of phaseKeys) Object.assign(phases[key],saved.phases?.[key]);
    const tools=phases.tools;
    if(local.pricing_known || exact){
      phaseKeys.forEach((key,index)=>{phases[key].tokens=counts[index];});
      const prompt=Math.min(counts[0],positive(phases.context_input.prompt_tokens));
      Object.assign(phases.context_input,{cached_tokens:contextCache,prompt_tokens:prompt,history_tokens:counts[0]-prompt});
      Object.assign(tools,{call_tokens:toolOut,feed_input_tokens:toolIn,cached_tokens:cached-contextCache});
    }
    // 历史快照保留完整返回量；只把分摊给工具的输入计入阶段合计。
    tools.tokens=positive(tools.call_tokens)+positive(tools.feed_input_tokens);
    if(local.pricing_known)phaseKeys.forEach((key,index)=>{phases[key].cost_usd=phaseCost(index);});
    if(local.pricing_known || !savedTools?.steps){
      const toolSteps=Array.isArray(tools.steps)?tools.steps:[];
      const stepWeight=step=>positive(step.arg_tokens)+positive(step.output_tokens);
      const stepTotal=toolSteps.reduce((total,step)=>total+stepWeight(step),0);
      tools.steps=toolSteps.map(step=>({...step,cost_usd:stepTotal?tools.cost_usd*(stepWeight(step)/stepTotal):0}));
    }
    return {exact_usage:false,current_phase:msg.status==='streaming'?(text.content?'answer':steps.length?'tools':'thinking'):'done',
      api_steps:[],...saved,...(exact?{exact_usage:true,usage_source:'reported'}:{}),
      ...(breakdown?{model_breakdown:breakdown}:{}),input_tokens:input,cached_tokens:exact?.cached_tokens??cached,
      output_tokens:output,reasoning_tokens:exact?.reasoning_tokens??reason,total_tokens:input+output,
      pricing,phases,cost_known:pricing.pricing_known,cost_usd:pricing.pricing_known?cost:0};
  }
  function fmtDuration(ms) {
    const sec=Math.floor(positive(ms)/1000); return sec>=60?`${Math.floor(sec/60)}m ${sec%60}s`:`${sec}s`;
  }
  function fmtFullTime(ts) {
    if(!positive(ts)) return '';
    const date=new Date(ts*1000),pad=value=>String(value).padStart(2,'0');
    return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  }
  function fmtMsgTime(ts) { return fmtFullTime(ts).slice(5); }
  function fmtShortTime(ts) {
    const full=fmtFullTime(ts); if(!full)return '';
    const now=new Date(),yesterday=new Date(now); yesterday.setDate(now.getDate()-1);
    if(Date.now()>=ts*1000 && Date.now()-ts*1000<60000)return '刚刚';
    if(full.slice(0,10)===fmtFullTime(+now/1000).slice(0,10))return full.slice(11,16);
    if(full.slice(0,10)===fmtFullTime(+yesterday/1000).slice(0,10))return '昨天 '+full.slice(11,16);
    return full.startsWith(String(now.getFullYear()))?full.slice(5,16):full.slice(0,10);
  }
  // 悬停显示的完成时间：当天只给时分，非当天补上日期。
  function fmtDoneClock(ts) {
    const full=fmtFullTime(ts); if(!full)return '';
    if(full.slice(0,10)===fmtFullTime(Date.now()/1000).slice(0,10))return full.slice(11,16);
    return full.startsWith(String(new Date().getFullYear()))?full.slice(5,16):full.slice(0,16);
  }
  function stageGrid(phases,known=true) {
    const total=phaseKeys.reduce((sum,key)=>sum+positive(phases[key].tokens),0);
    return `<div class="stage-bar" aria-hidden="true">${phaseKeys.map(key=>`<i class="stage-${key}" style="width:${100*positive(phases[key].tokens)/Math.max(1,total)}%"></i>`).join('')}</div><div class="stage-grid">${phaseKeys.map((key,index)=>{
      const item=phases[key]; return `<div><strong>${phaseLabels[index]}</strong> <small>阶段估算</small><br>${fmtTokens(item.tokens)} tok · ${costLabel(item.cost_usd,known)}${item.cached_tokens?' · 缓存 '+fmtTokens(item.cached_tokens):''}${item.duration_ms?' · '+fmtDuration(item.duration_ms):''}</div>`;
    }).join('')}</div>`;
  }
  function stageDetail(sm,msg) {
    const {phases,pricing}=sm;
    const steps=phases.tools.steps||[],api=sm.api_steps||[];
    return `<div class="stage-breakdown-box"><div class="stage-meta">${[msg.exit_ip,`${fmtTokens(sm.input_tokens)} in / ${fmtTokens(sm.output_tokens)} out`,usageLabel(sm),sm.cost_known?'参考费率估算':'费用未知'].filter(Boolean).map(escapeHtml).join(' · ')}</div>${stageGrid(phases,sm.cost_known)}${steps.length?`<div>工具返回约 ${fmtTokens(phases.tools.result_tokens)} tok，本轮归入工具输入 ${fmtTokens(phases.tools.feed_input_tokens)} tok</div>`:''}${steps.length?'<strong>各步工具消耗估算</strong>':''}${steps.map((step,index)=>`<div>#${index+1} ${escapeHtml(step.title)} · 参数 ${fmtTokens(step.arg_tokens)} / 返回 ${fmtTokens(step.output_tokens)} tok · ${fmtDuration(step.duration_ms)} · ${costLabel(step.cost_usd,sm.cost_known)}</div>`).join('')}${api.length>1?'<strong>多步模型请求账单</strong>'+api.map((step,index)=>`<div>第 ${index+1} 步 · 输入 ${fmtTokens(step.input_tokens)} / 缓存 ${fmtTokens(step.cached_tokens)} / 输出 ${fmtTokens(step.output_tokens)} · ${step.exact_usage?'接口实报':'本地估算'}</div>`).join(''):''}<small>${!sm.cost_known?'费用未知：没有该模型的参考费率':`按该模型参考费率估算：${escapeHtml(pricing.matched_model)}（输入 $${positive(pricing.in_per_1m)}/M · 缓存 $${positive(pricing.cache_per_1m)}/M · 输出 $${positive(pricing.out_per_1m)}/M，约合 ¥${(sm.cost_usd*positive(pricing.usd_to_cny)).toFixed(4)}）`}</small></div>`;
  }
  function lastUsage(message){
    const metrics=message?.stage_metrics||{}, summary=metrics.ctx_stats;
    // 流式心跳把最近一步放在顶层，优先使用，避免短会话未裁剪时缺 ctx_stats。
    const liveStep=message?._lastApiStep;
    if(liveStep && positive(liveStep.input_tokens)>0)return liveStep;
    return metrics.api_steps?.findLast(step=>positive(step?.input_tokens)>0) || (summary?.[2]>0 ?
      {input_tokens:summary[2],output_tokens:summary[3],cached_tokens:summary[4],cache_reported:summary[4]!=null} : null);
  }
  function latestContextRequest(messages){
    for(let i=messages.length-1;i>=0;i--){
      const msg=messages[i];if(msg.role!=='assistant')continue;
      const metrics=msg.stage_metrics,step=lastUsage(msg);
      if(step && step.exact_usage!==false)return {msg,step,index:i};
      // 流式占位的阶段估算不代表请求已经上报用量。
      if(msg.status==='streaming'&&metrics?.usage_source==='estimated')continue;
      if(positive(metrics?.input_tokens)||positive(msg.input_tokens))return {msg,step,index:i};
    }
    return null;
  }
  function mergeLiveMessages(fetched,live=state.messages){
    const current=new Map(live.filter(msg=>msg.id!=null).map(msg=>[msg.id,msg]));
    const ids=new Set(fetched.map(msg=>msg.id));
    const merged=fetched.map(msg=>{
      const fresh=current.get(msg.id);
      return fresh?.status==='streaming'||(msg.status==='streaming'&&fresh)?{...msg,...fresh}:msg;
    });
    // 快照可能早于新一轮入库，同步带上它的用户消息与活跃回复。
    if(live.at(-1)?.status==='streaming'){
      const lastMatch=live.findLastIndex(msg=>ids.has(msg.id));
      const tail=lastMatch<0&&fetched.length?live.filter(msg=>msg.id>fetched.at(-1).id):live.slice(lastMatch+1);
      for(const msg of tail)if(!ids.has(msg.id))merged.push(msg);
    }
    return merged;
  }
  const latestCompactEvent=()=>state.compactEvents.findLast(event=>!event.status||event.status==='done');
  function activeContextMessages(messages,partial){
    const status=state.compactionStatus,event=latestCompactEvent();
    const currentEvent=event && (status?.source!=='native_transcript'||(
      event.mode==='native' && (!event.engine||event.engine===status.engine) &&
      positive(event.created_at)>=positive(status.last_compacted_at)));
    const cutoff=positive(status?.after_msg_id)||(currentEvent?positive(event.after_msg_id):0);
    if(cutoff)return messages.filter(msg=>Number(msg.id)>cutoff);
    if(partial||!(status?.compacted_turns>0))return messages;
    let remaining=status.compacted_turns;
    const end=messages.findIndex(msg=>msg.role==='assistant'&&msg.status!=='streaming'&&--remaining===0);
    return end<0?messages:messages.slice(end+1);
  }
  function cacheSample(message,step){
    const metrics=message.stage_metrics||{}, usage=step||metrics;
    const input=positive(usage.input_tokens??message.input_tokens),cached=positive(usage.cached_tokens??(!step?message.cached_tokens:0));
    if(!input || cached>input || usage.cache_reported===false || (!cached && usage.cache_reported!==true))return null;
    if(message.engine==='agy' && usage.cache_reported==null && cached===input)return null;
    return {input,cached,pct:100*cached/input};
  }
  const statsTokens=value=>value>=1e6?(value/1e6).toFixed(1)+'M':value>=1000?(value/1000).toFixed(1)+'k':String(Math.round(value));
  const statsTime=value=>value>=60000?Math.floor(value/60000)+'分'+Math.floor(value/1000)%60+'秒':(value/1000).toFixed(1)+'秒';
  const statsPair=(label,value)=>`<div class="stats-pair"><span>${label}</span><b>${value}</b></div>`;
  // 上下文占用与快捷压缩共用同一套阈值和命令权限。
  const contextWarnings={warn:'已达 70%+，长对话可考虑适时压缩',danger:'已达 85%+，建议执行 /compact 压缩较早对话',critical:'已达 95%+ 临界上限，强烈建议立即压缩避免截断'};
  function contextWarningLevel(pct){return pct>=95?'critical':pct>=85?'danger':pct>=70?'warn':'';}
  const compactReason=()=>slashReason({name:'/compact',execution:'native_compact'});
  function contextCard(messages,partial=false){
    const ctx=computeActiveContextStats(messages),last=latestContextRequest(messages),sample=last&&cacheSample(last.msg,last.step);
    const values=[0,0,0,0];
    for(const msg of activeContextMessages(messages,partial)){
      if(msg.role==='user'){values[0]+=estCharsToTokens(msg.content);continue;}
      if(msg.role!=='assistant')continue;
      const phases=ensureStageMetrics(msg).phases,summary=msg.stage_metrics?.ctx_stats;
      values[1]+=positive(summary?.[8]??phases.answer.tokens);values[2]+=positive(summary?.[6]??phases.thinking.tokens);values[3]+=positive(summary?.[7]??phases.tools.tokens);
    }
    const estimated=values.reduce((sum,n)=>sum+n,0),used=ctx.activeUsed,base=ctx.ctxLimit||used;
    const scaled=estimated>used && used>0;
    if(scaled){let total=0,prev=0;values.forEach((value,index)=>{total+=value;const end=Math.round(used*total/estimated);values[index]=end-prev;prev=end;});}
    values.push(Math.max(0,used-estimated));if(ctx.ctxLimit)values.push(Math.max(0,ctx.ctxLimit-used));
    const labels=['用户消息','助手正文','深度思考','工具调用与回传','系统与其他上下文','剩余空间'];
    const bar=(nums,den,colors)=>{const width=Math.max(den||1,nums.reduce((sum,value)=>sum+value,0)||1);return `<div class="ctx-bar">${nums.map((v,i)=>`<i style="background:var(--ctx-${colors[i]});width:${100*v/width}%"></i>`).join('')}</div>`;};
    const row=(label,n,den,color)=>`<div class="ctx-row"><i class="${color===5?'ctx-remaining':''}" style="--dot:var(--ctx-${color})"></i><span>${label}</span><b>${statsTokens(n)}</b><small>${(100*n/(den||1)).toFixed(1)}%</small></div>`;
    const level=contextWarningLevel(ctx.pct), reason=compactReason();
    return `<header>上下文窗口</header>${level?`<p class="ctx-alert ${level}">${contextWarnings[level]}</p>`:''}<div class="ctx-heading"><strong>已使用 ${ctx.ctxLimit?ctx.pct.toFixed(1)+'%':statsTokens(used)}</strong><small>${ctx.ctxLimit?statsTokens(used)+' / '+statsTokens(base):'窗口上限未知'}</small></div>${bar(values,base,[0,1,2,3,4,5])}${values.map((n,i)=>row(labels[i],n,base,i)).join('')}<small>消息分项为估算${scaled?'，按末步占用等比分摊':''}</small><hr><strong>缓存复用上下文 vs 本步新增输入</strong>${sample?bar([sample.cached,sample.input-sample.cached],sample.input,[0,6])+row('缓存复用上下文',sample.cached,sample.input,0)+row('本步新增输入',sample.input-sample.cached,sample.input,6):'<p>当前渠道未上报缓存复用数据</p>'}<button data-ctx-compact ${reason?'disabled':''}>执行 /compact</button>${reason?`<small>${escapeHtml(reason)}</small>`:''}<button data-bill>查看完整账单与逐轮明细 ↗</button><button type="button" class="soft-btn is-sm diag-open-btn" data-cli-diag="1">CLI 逐跳监控与异常诊断 ↗</button>`;
  }
  function speedChart(points){
    const recent=points.slice(-18),count=recent.length,mean=recent.reduce((sum,p)=>sum+p.speed,0)/(count||1),top=Math.max(1,...recent.map(p=>p.speed));
    const xy=recent.map((p,i)=>({...p,x:count===1?150:6+288*i/(count-1),y:78-68*p.speed/top}));
    const path=xy.map((p,i)=>`${i?'L':'M'}${p.x},${p.y}`).join(' '),last=xy.at(-1);
    const green=xy.map((p,i)=>p.cache==null?'':`${i&&xy[i-1].cache!=null?'L':'M'}${p.x},${78-.68*p.cache}`).join(' ');
    const caption=`近 ${count} 次${count?' 均值 '+mean.toFixed(1)+' tok/s':''}`;
    return `<div class="stats-chart"><div class="ctx-heading"><strong>近期吞吐与缓存</strong><small data-caption="${caption}">${caption}</small></div>${last?`<svg viewBox="0 0 300 85" role="group" aria-label="近期速度与缓存折线图"><defs><linearGradient id="ctxSpeedFill" x2="0" y2="1"><stop stop-color="var(--ctx-0)" stop-opacity=".32"/><stop offset="1" stop-color="var(--ctx-0)" stop-opacity="0"/></linearGradient></defs>${count>1?`<path d="${path} L${last.x},78 L${xy[0].x},78 Z" fill="url(#ctxSpeedFill)"/>`:''}<path d="M6,${78-68*mean/top}h288" stroke="var(--ctx-0)" stroke-dasharray="3 4" opacity=".5"/>${count>1?`<path d="${path}" fill="none" stroke="var(--ctx-0)" stroke-width="2"/>`:''}${count>1&&green.trim()?`<path d="${green}" fill="none" stroke="var(--ctx-1)" stroke-width="2"/>`:''}<circle cx="${last.x}" cy="${last.y}" r="3" fill="var(--ctx-0)"/>${xy.map(p=>`${p.cache==null?'':`<circle cx="${p.x}" cy="${78-.68*p.cache}" r="2" fill="var(--ctx-1)"/>`}<rect data-chart-hit tabindex="0" aria-label="第 ${p.turn} 轮 · ${p.speed.toFixed(1)} tok/s · ${p.cache==null?'未上报缓存':p.cache.toFixed(1)+'% 缓存'}" x="${count===1?0:p.x-7}" width="${count===1?300:14}" height="85" fill="transparent"><title>第 ${p.turn} 轮 · ${p.speed.toFixed(1)} tok/s · ${p.cache==null?'未上报缓存':p.cache.toFixed(1)+'% 缓存'}</title></rect>`).join('')}</svg>`:'<p>暂无速度采样</p>'}<small><i>●</i> 速度 (tok/s)　<em>●</em> 缓存命中率 (%)${xy.some(p=>p.cache!=null)?'':' · 无缓存数据'}</small></div>`;
  }
  function latestSpeed(messages){return messages.findLast(message=>message.role==='assistant' && positive(message.stage_metrics?.estimated_body_tps)>0)?.stage_metrics.estimated_body_tps;}
  function statsCard(messages,more){
    const turns=messages.filter(m=>m.role==='assistant'),points=[];
    let steps=0,tokens=0,cost=0,known=true,duration=0,tools=0,ttft=null,inputs=0,cached=0;
    turns.forEach((msg,index)=>{const sm=ensureStageMetrics(msg),raw=msg.stage_metrics||{},brief=raw.ctx_stats,sample=cacheSample(msg);
      steps+=raw.api_steps?.length||brief?.[1]||1+(msg.tool_count??msg.tool_events?.length??0);tokens+=positive(raw.input_tokens??msg.input_tokens)+positive(raw.output_tokens??msg.output_tokens);
      cost+=sm.cost_usd;known&&=sm.cost_known;duration+=positive(msg.duration_ms);tools+=positive(brief?.[0]??sm.phases.tools.duration_ms);
      ttft=raw.ttft_ms??raw.first_body_ms??ttft;if(sample){inputs+=sample.input;cached+=sample.cached;}
      if(positive(raw.estimated_body_tps))points.push({turn:index+1,speed:positive(raw.estimated_body_tps),cache:sample?.pct});});
    const speeds=points.map(p=>p.speed),rate=n=>n==null?'未记录':n.toFixed(1)+' tok/s';
    return `<header>会话统计</header>${statsPair('轮次 / 步数',turns.length+' / '+steps)}${statsPair('累计 Token',statsTokens(tokens))}${statsPair('API 参考费用',turns.length&&known?'$'+cost.toFixed(2):cost>0?'$'+cost.toFixed(2)+'（含未知）':'未知')}${statsPair('平均速度',rate(speeds.length?speeds.reduce((a,b)=>a+b,0)/speeds.length:null))}${statsPair('峰值速度',rate(speeds.length?speeds.reduce((a,b)=>Math.max(a,b),0):null))}${statsPair('最近速度',rate(speeds.at(-1)))}${speedChart(points)}${statsPair('缓存命中',inputs?(100*cached/inputs).toFixed(1)+'%':'未上报')}<button data-more aria-expanded="${more}">更多统计 ${more?'⌄':'›'}</button><div class="stats-more" ${more?'':'hidden'}>${statsPair('模型用时',statsTime(Math.max(0,duration-tools)))}${statsPair('工具用时',statsTime(tools))}${statsPair('首 Token 延迟',ttft==null?'未记录':statsTime(positive(ttft)))}</div><button type="button" class="soft-btn is-sm diag-open-btn" data-cli-diag="1">CLI 逐跳监控与异常诊断 ↗</button>`;
  }
  let meterMenu=null;
  function closeMeter(){if(!meterMenu)return;const {pop,chip}=meterMenu;meterMenu=null;blurPopoverChip();pop.hidden=true;chip.setAttribute('aria-expanded','false');}
  function positionMeter(){if(meterMenu)placeComposerPopover(meterMenu.pop,meterMenu.chip.getBoundingClientRect());}
  function compactMeterNote(messages){
    if(!state.activeThreadId)return '';
    const event=latestCompactEvent(),status=state.compactionStatus;
    if(!status&&!event)return '';
    const parts=[compactMode(status||event)];
    const count=status?.compact_count??state.compactEvents.filter(item=>!item.status||item.status==='done').length;
    if(count>0)parts.push(`共 ${count} 次`);
    let turns=status?.compacted_turns!=null?`已压缩前 ${status.compacted_turns} 轮`:'';
    const pre=status?.pre_tokens,post=status?.post_tokens;
    if(pre!=null&&post!=null)turns+=`（${statsTokens(pre)} → ${statsTokens(post)}）`;
    else if(pre!=null)turns+=`（压缩前 ${statsTokens(pre)}）`;
    else if(post!=null)turns+=`（压缩后 ${statsTokens(post)}）`;
    if(turns)parts.push(turns);
    const at=positive(status?.last_compacted_at??event?.created_at);
    if(at)parts.push(new Date(at*1000).toLocaleString('zh-CN'));
    const waiting=status?status.refreshed_after_compact===false:!messages.some(msg=>
      msg.role==='assistant'&&Number(msg.id)>Number(event.after_msg_id)&&(!msg.status||msg.status==='done')&&
      (msg.content?.trim()||lastUsage(msg)||positive(msg.stage_metrics?.input_tokens)||positive(msg.input_tokens)));
    return `<p>最近压缩：${parts.join(' · ')}${waiting?'；下轮对话后刷新上下文占比。':''}</p>`;
  }
  function drawMeter(menu){
    const html=menu.kind==='context'?contextCard(menu.messages,menu.partial)+compactMeterNote(menu.messages):statsCard(menu.messages,menu.more);
    if(menu.html!==html){menu.html=html;const top=menu.pop.scrollTop;menu.pop.innerHTML=html;menu.pop.scrollTop=top;}
    positionMeter();
  }
  function mergeMeterDetail(data){
    state.compactionStatus=data.compaction_status??state.compactionStatus;
    if(Array.isArray(data.compact_events))state.compactEvents=data.compact_events;
    return mergeLiveMessages(data.messages||state.messages);
  }
  async function toggleMeter(kind){const same=meterMenu?.kind===kind;closeMeter();if(same)return;
    closeModelMenu();closeModePopover();const chip=$(kind==='context'?'contextChipBtn':'speedChip'),pop=$(kind+'Popover');
    const menu=meterMenu={kind,chip,pop,messages:state.messages,partial:historyPage.before!=null,more:false};pop.hidden=false;chip.setAttribute('aria-expanded','true');drawMeter(menu);pop.tabIndex=-1;pop.focus();
    if(menu.partial || state.messages.some(m=>m.trace_deferred&&!m.stage_metrics?.ctx_stats) || (kind==='context'&&state.activeThreadId)){
      const epoch=navigation,path=historyPath(),full=menu.partial||state.messages.some(m=>m.trace_deferred&&!m.stage_metrics?.ctx_stats);
      try {
        const data=await apiFetch(path+(full?'?peek=1':'?peek=1&page=1&slim=1'),{silent:true});
        if(menu!==meterMenu||epoch!==navigation||path!==historyPath()||!Array.isArray(data.messages))return;
        menu.messages=mergeMeterDetail(data);menu.partial=data.before!=null;drawMeter(menu);
      }catch{ /* 保留已有摘要 */ }
    }
  }
  function bindMeters(){for(const [kind,id] of [['context','contextChipBtn'],['stats','speedChip']]){
    $(id).addEventListener('click',()=>toggleMeter(kind));$(kind+'Popover').addEventListener('click',event=>{
      const hit=event.target.closest('[data-chart-hit]'),caption=hit&&$('statsPopover').querySelector('[data-caption]');
      if(caption)caption.textContent=hit.getAttribute('aria-label');
      if(event.target.closest('[data-ctx-compact]')&&!compactReason()){closeMeter();compactFromComposer();return;}
      if(event.target.closest('[data-bill]')){closeMeter();openContextBreakdownSheet();}
      if(event.target.closest('[data-cli-diag]')){closeMeter();void openCliDiagnosticsSheet();return;}
      if(event.target.closest('[data-more]')&&meterMenu){const btn=event.target.closest('[data-more]');meterMenu.more=!meterMenu.more;meterMenu.html=null;btn.setAttribute('aria-expanded',String(meterMenu.more));btn.textContent='更多统计 '+(meterMenu.more?'⌄':'›');btn.nextElementSibling.hidden=!meterMenu.more;positionMeter();}
    });}
    const stats=$('statsPopover');
    for(const type of ['mouseenter','focus','pointerdown','mouseleave','blur'])stats.addEventListener(type,event=>{
      const hit=event.target.closest?.('[data-chart-hit]'),caption=hit&&stats.querySelector('[data-caption]');
      if(caption)caption.textContent=type!=='mouseleave'&&type!=='blur'?hit.getAttribute('aria-label'):caption.dataset.caption;
    },true);
    document.addEventListener('pointerdown',e=>{if(meterMenu&&!meterMenu.pop.contains(e.target)&&!meterMenu.chip.contains(e.target))closeMeter();});
    document.addEventListener('keydown',e=>{if(meterMenu&&e.key==='Escape'){e.preventDefault();closeMeter();}});window.addEventListener('resize',positionMeter);
  }

  // -------------------------------------------------------------------------
  // CLI 逐跳监控与 9 类异常诊断：底栏气泡 / 概览抽屉 / 斜杠命令共用同一弹窗
  // -------------------------------------------------------------------------
  let cliDiagState=null;
  const CLI_DIAG_ANOMALIES=[
    ['cache_drop','缓存骤降'],['cache_miss','大输入零缓存'],['context_spike','单步上下文暴涨'],
    ['context_high','窗口高水位'],['slow_ttft','慢首字延迟'],['low_tps','低生成吞吐'],
    ['slow_tool','慢工具调用'],['tool_error','工具执行报错'],['quota_or_api_error','配额或接口异常']
  ];
  const CLI_DIAG_ANOMALY_LABELS=Object.fromEntries(CLI_DIAG_ANOMALIES);
  function cliDiagFilterSteps(report,filter){
    const steps=report?.steps||[];
    if(filter==='main')return steps.filter(step=>step.source==='main');
    if(filter==='sub')return steps.filter(step=>step.source==='subagent');
    if(filter&&filter!=='all')return steps.filter(step=>(step.anomalies||[]).includes(filter));
    return steps;
  }
  function cliDiagTokens(value){return positive(value)?fmtTokens(value):'—';}
  function cliDiagPct(value){return value==null?'—':Number(value).toFixed(1)+'%';}
  function cliDiagSeconds(ms){return positive(ms)?(ms/1000).toFixed(1)+'s':'—';}
  function cliDiagMoney(value){return Number.isFinite(Number(value))&&Number(value)>0?'$'+Number(value).toFixed(4):'—';}
  function renderCliDiagFilters(report,active){
    const summary=report?.anomalies_summary||{},steps=report?.steps||[];
    const main=steps.filter(step=>step.source==='main').length,sub=steps.filter(step=>step.source==='subagent').length;
    const chip=(key,label,count)=>{
      const on=key===active;
      return `<button type="button" data-diag-filter="${key}" aria-pressed="${on}"${count===0&&key!=='all'?' class="is-dim"':''}>${escapeHtml(label)} <b>${count}</b></button>`;
    };
    const anomalies=CLI_DIAG_ANOMALIES.map(([key,label])=>[key,label,summary[key]?.count||0])
      .sort((a,b)=>b[2]-a[2]);
    return `<div class="cli-diag-filters" role="toolbar" aria-label="逐跳筛选">${chip('all','全部',steps.length)}${chip('main','仅主对话',main)}${chip('sub','仅子代理',sub)}${anomalies.map(([key,label,count])=>chip(key,label,count)).join('')}</div>`;
  }
  function renderCliDiagModelTable(report){
    const rows=report?.model_summaries||[];
    if(!rows.length)return '<p class="cli-diag-empty">暂无模型用量记录</p>';
    return `<div class="cli-diag-table-wrap"><table class="cli-diag-table"><thead><tr><th>模型</th><th>步数</th><th>输入 / 缓存 / 输出</th><th>平均命中</th><th>平均 TPS</th><th>平均首字</th><th>参考费用</th></tr></thead><tbody>${rows.map(row=>`<tr>
      <td data-label="模型"><span class="cli-diag-model">${escapeHtml(row.model||'unknown')}</span><small>${escapeHtml(row.engine||'')}</small></td>
      <td data-label="步数">${Number(row.calls||0)}</td>
      <td data-label="输入 / 缓存 / 输出" class="mono">${cliDiagTokens(row.input_tokens)} / ${cliDiagTokens(row.cached_tokens)} / ${cliDiagTokens(row.output_tokens)}</td>
      <td data-label="平均命中">${cliDiagPct(row.cache_hit_pct)}</td>
      <td data-label="平均 TPS">${row.avg_tps==null?'—':Number(row.avg_tps).toFixed(1)}</td>
      <td data-label="平均首字">${cliDiagSeconds(row.avg_ttft_ms)}</td>
      <td data-label="参考费用">${cliDiagMoney(row.cost_usd)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function renderCliDiagStepRows(report,filter){
    const steps=cliDiagFilterSteps(report,filter);
    if(!steps.length)return `<tr class="cli-diag-empty-row"><td colspan="7">当前筛选下没有步骤</td></tr>`;
    return steps.map(step=>{
      const badges=(step.anomalies||[]).map(key=>`<span class="cli-diag-badge">${escapeHtml(CLI_DIAG_ANOMALY_LABELS[key]||key)}</span>`).join('');
      const jump=positive(step.message_id);
      const source=step.source==='subagent'?'<span class="cli-diag-src is-sub">子代理</span>':'<span class="cli-diag-src is-main">主对话</span>';
      const idCell=jump?`<button type="button" class="cli-diag-stepno" data-diag-jump="${step.message_id}" title="定位到对应消息">#${step.step_no} · 第${step.turn_index}轮</button>`:`<span class="cli-diag-stepno">#${step.step_no} · 第${step.turn_index}轮</span>`;
      return `<tr data-step="${step.step_no}" data-source="${step.source}">
        <td data-label="步号">${idCell}</td>
        <td data-label="来源">${source}</td>
        <td data-label="模型"><span class="cli-diag-model">${escapeHtml(step.model||'unknown')}</span></td>
        <td data-label="输入 / 缓存 / +Δ / 输出" class="mono">${cliDiagTokens(step.input_tokens)} / ${cliDiagTokens(step.cached_tokens)} / ${step.delta_tokens==null?'—':'+'+fmtTokens(step.delta_tokens)} / ${cliDiagTokens(step.output_tokens)}</td>
        <td data-label="命中率">${cliDiagPct(step.cache_hit_pct)}</td>
        <td data-label="耗时 / TTFT / TPS">${cliDiagSeconds(step.duration_ms)} / ${cliDiagSeconds(step.ttft_ms)} / ${step.tps==null?'—':Number(step.tps).toFixed(1)}</td>
        <td data-label="工具与异常" class="cli-diag-flags"><small>${escapeHtml(step.tool_summary||'')}</small>${badges||'<span class="cli-diag-ok">正常</span>'}</td></tr>`;
    }).join('');
  }
  function renderCliDiagSheet(st){
    const report=st.report||{},win=report.latest_window||{},totals=report.totals||{};
    const cmd=st.isPc?`tailai-cli-monitor --session ${st.sid}`:`tailai-cli-monitor --thread ${st.tid}`;
    const used=win.used_tokens,limit=win.window_tokens;
    const water=used?(limit?`${fmtTokens(used)} / ${fmtTokens(limit)} · ${cliDiagPct(win.window_pct)}`:`${fmtTokens(used)} · 窗口未知`):'暂无用量';
    const delta=win.delta_tokens!=null?(win.delta_tokens>=0?'+':'')+fmtTokens(win.delta_tokens):'—';
    const anomalyCount=totals.anomalies||0;
    const cards=`<div class="kpi-grid-3 cli-diag-kpis">
      <div class="kpi-box"><div class="kpi-label">最新窗口水位</div><div class="kpi-val is-compact mono">${water}</div><small>较上步 Δ ${delta}</small></div>
      <div class="kpi-box"><div class="kpi-label">缓存命中</div><div class="kpi-val is-compact mono">${cliDiagPct(win.cache_hit_pct)}</div><small>主对话 + 子代理共 ${totals.steps||0} 步</small></div>
      <div class="kpi-box is-alert"><div class="kpi-label">异常诊断</div><div class="kpi-val is-compact mono">${anomalyCount} 处</div><small>${escapeHtml(win.model||'')}</small></div></div>
      <div class="cli-diag-command"><code>${escapeHtml(cmd)}</code><button type="button" class="soft-btn is-sm" data-diag-copy="${escapeHtml(cmd)}">复制命令</button></div>`;
    return `<div class="cli-diag" data-diag-scope="${st.isPc?'pc':'cloud'}">${cards}
      <div class="cli-diag-filterbar">${renderCliDiagFilters(report,st.filter)}<button type="button" class="soft-btn is-sm" data-diag-refresh="1">↻ 刷新</button></div>
      <section class="chart-card"><h4>分模型吞吐与费用</h4>${renderCliDiagModelTable(report)}</section>
      <section class="chart-card"><h4>逐跳明细 <small id="cliDiagVisibleCount">${cliDiagFilterSteps(report,st.filter).length} / ${report.steps?.length||0} 步</small></h4>
        <div class="cli-diag-table-wrap"><table class="cli-diag-table is-steps"><thead><tr><th>步号</th><th>来源</th><th>模型</th><th>输入 / 缓存 / +Δ / 输出</th><th>命中率</th><th>耗时 / TTFT / TPS</th><th>工具与异常</th></tr></thead>
        <tbody id="cliDiagStepsBody">${renderCliDiagStepRows(report,st.filter)}</tbody></table></div></section></div>`;
  }
  async function loadCliDiagnostics(){
    const st=cliDiagState;if(!st)return;
    try{
      const report=await apiFetch(st.url,{silent:true});
      if(st!==cliDiagState||$('sheetOverlay').hidden)return;
      st.report=report||{steps:[]};
      $('sheetBody').innerHTML=renderCliDiagSheet(st);
    }catch(err){
      if(st!==cliDiagState||$('sheetOverlay').hidden)return;
      $('sheetBody').innerHTML=`<div class="cli-diag"><p class="cli-diag-empty">读取逐跳数据失败：${escapeHtml(err.message||'未知错误')}</p><button type="button" class="soft-btn is-sm" data-diag-refresh="1">↻ 重试</button></div>`;
    }
  }
  async function openCliDiagnosticsSheet(initialFilter='all'){
    const tid=state.activeThreadId,sid=state.activePcSessionId;
    if(!tid&&!sid){showToast('请先打开一个会话或发起对话');return;}
    const isPc=Boolean(sid);
    cliDiagState={tid:isPc?'':tid,sid:isPc?sid:'',isPc,filter:initialFilter||'all',report:null,
      url:isPc?`/api/pc/sessions/${encodeURIComponent(sid)}/cli-diagnostics`:`/api/threads/${encodeURIComponent(tid)}/cli-diagnostics`};
    openSheet('CLI 逐跳监控与异常诊断',`<div class="cli-diag"><p class="cli-diag-loading">正在读取逐跳数据…</p></div>`,true);
    await loadCliDiagnostics();
  }
  function applyCliDiagFilter(filter){
    const st=cliDiagState;if(!st?.report)return;
    st.filter=filter;
    const body=$('cliDiagStepsBody');
    if(body)body.innerHTML=renderCliDiagStepRows(st.report,filter);
    const count=$('cliDiagVisibleCount');
    if(count)count.textContent=`${cliDiagFilterSteps(st.report,filter).length} / ${st.report.steps?.length||0} 步`;
    document.querySelectorAll('[data-diag-filter]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.diagFilter===filter)));
  }
  function jumpToCliDiagMessage(id){
    closeSheet();
    const card=document.querySelector(`[data-msg-id="${CSS.escape(String(id))}"]`);
    if(!card){showToast('对应消息不在当前视图中');return;}
    card.scrollIntoView({block:'center',behavior:'smooth'});
    card.classList.add('is-diag-target');
    setTimeout(()=>card.classList.remove('is-diag-target'),1600);
  }

  function computeActiveContextStats(messages=state.messages) {
    let userTok = 0;
    let asstTok = 0;
    let toolTok = 0;
    let totalCost = 0, costKnown = true;
    const win = selectedWindow(), ctxLimit = win.tokens;

    for (const m of messages) {
      if (m.role === 'user') {
        userTok += estCharsToTokens(m.content);
      } else {
        const outT = Number(m.output_tokens || 0) || estCharsToTokens((m.content || '') + (m.thinking || ''));
        asstTok += outT;
        if (Array.isArray(m.tool_events)) {
          for (const te of m.tool_events) {
            toolTok += estCharsToTokens((te.detail || '') + (te.output || ''));
          }
        }
        const sm=ensureStageMetrics(m); totalCost += sm.cost_usd; costKnown &&= sm.cost_known;
      }
    }
    const request=latestContextRequest(messages),last=request?.msg,step=request?.step;
    const metrics=last?.stage_metrics;
    const input=step?positive(step.input_tokens):positive(metrics?.input_tokens)||positive(last?.input_tokens);
    const output=step?positive(step.output_tokens):positive(metrics?.output_tokens)||positive(last?.output_tokens);
    const pending=request?messages.slice(request.index+1).reduce((total,m)=>{
      if(m.role==='user')return total+estCharsToTokens(m.content);
      if(m.role!=='assistant'||m.status!=='streaming')return total;
      return total+estCharsToTokens(m.content)+estCharsToTokens(m.thinking)+(m.tool_events||[]).reduce(
        (tokens,tool)=>tokens+estCharsToTokens(tool.detail)+estCharsToTokens(tool.output),0);
    },0):0;
    const activeUsed = input+output>0?input+output+pending:userTok+asstTok+toolTok;
    const pct = ctxLimit ? activeUsed * 100 / ctxLimit : null;
    // 本步增量：优先用最近有效步与上一有效步（或上一轮末步）的输入差；
    // 新一步尚未上报时，用本轮待入上下文估算增量并标记为估算。
    let deltaTokens=null, deltaEstimated=false, cacheHitPct=null;
    const sample=request?cacheSample(request.msg,request.step):null;
    if(sample)cacheHitPct=sample.pct;
    if(request && step){
      const stepInput=positive(step.input_tokens);
      let prev=last?._prevApiStepInput;
      if(prev==null)prev=metrics?.prev_api_step_input;
      if(prev==null && Array.isArray(metrics?.api_steps)){
        const at=metrics.api_steps.lastIndexOf(step);
        for(let i=at-1;i>=0;i--){const cand=metrics.api_steps[i];if(positive(cand?.input_tokens)>0){prev=positive(cand.input_tokens);break;}}
      }
      if(prev==null){
        // 跨轮兜底：取上一条助手消息的有效步输入量。
        for(let i=request.index-1;i>=0;i--){
          if(messages[i].role!=='assistant')continue;
          const usage=lastUsage(messages[i]);
          if(usage&&positive(usage.input_tokens)>0){prev=positive(usage.input_tokens);break;}
        }
      }
      if(prev!=null && stepInput>0)deltaTokens=Math.max(0,stepInput-prev);
      else if(pending>0){deltaTokens=pending;deltaEstimated=true;}
    }else if(pending>0){deltaTokens=pending;deltaEstimated=true;}
    // 末条助手消息仍在流式时，提取中文阶段名、已运行秒数与工具步数。
    const tail=messages.at(-1);
    let liveMsg=null;
    if(tail?.role==='assistant' && tail.status==='streaming'){
      const phaseKey=tail._livePhase || tail.stage_metrics?.current_phase || (tail.content?'answer':tail.thinking?'thinking':((tail.tool_events||[]).length?'tools':'connecting'));
      const labels={connecting:'连接中',thinking:'思考中',tools:'工具执行',answer:'生成中'};
      const elapsedMs=Number.isFinite(tail._liveElapsedMs)?tail._liveElapsedMs
        :(positive(tail.created_at)?Date.now()-tail.created_at*1000:0);
      liveMsg={phase:labels[phaseKey]||'运行中',phaseKey,liveSec:Math.max(0,Math.round(elapsedMs/1000)),
        tools:(tail.tool_events||[]).length,ttft:positive(tail.stage_metrics?.ttft_ms)||null};
    }
    return { userTok, asstTok, toolTok, activeUsed, ctxLimit, win, pct, totalCost, costKnown, deltaTokens, deltaEstimated, cacheHitPct, liveMsg,
      turns: messages.filter((x) => x.role === 'assistant').length };
  }

  function renderContextChip(ctx) {
    const btn=$('contextChipBtn'), used=fmtTokens(ctx.activeUsed), pct=ctx.pct;
    const caps=hudCapsuleSet(), narrow=window.matchMedia?.('(max-width:420px)')?.matches===true;
    // 百万级窗口下整数百分比过于粗糙（每 1 万词元才跳 1%），该量级保留 1 位小数；
    // 常规窗口沿用整数百分比，小于 1% 时显示 <1%。
    const wideWindow=positive(ctx.ctxLimit)>=1000000;
    let pctText='';
    if(pct!=null){
      if(pct>0&&pct<1)pctText='<1';
      else if(wideWindow&&pct>0&&pct<100)pctText=pct.toFixed(1);
      else pctText=String(Math.round(pct));
    }
    let text;
    if(caps.has('context') && pct!=null){
      text=narrow?`${used} · ${pctText}%`:`${used} / ${fmtWindowTokens(ctx.ctxLimit)} · ${pctText}%`;
    }else{
      text=used;
    }
    $('contextChipText').textContent=text;
    // 增量与缓存率放在独立轻量 span，避免撑破窄屏，也不影响 #contextChipText 的窗口占比语义。
    const extras=[];
    if(caps.has('delta') && positive(ctx.deltaTokens)>0)extras.push(`+${ctx.deltaEstimated?'~':''}${fmtTokens(ctx.deltaTokens)}`);
    if(caps.has('cache') && ctx.cacheHitPct!=null)extras.push(`缓 ${Math.round(ctx.cacheHitPct)}%`);
    const extraEl=$('contextChipExtra');
    if(extraEl)extraEl.textContent=extras.length?' '+extras.join(' · '):'';
    const level=contextWarningLevel(pct);
    $('contextChipText').classList?.toggle('is-ctx-critical',level==='critical');
    btn.classList.toggle('is-ctx-warn',level==='warn');
    btn.classList.toggle('is-ctx-danger',pct>=85);
    const detail=[used,pct!=null?fmtWindowTokens(ctx.ctxLimit)+' · '+pctText+'%':''].filter(Boolean).join(' / ')+`（${ctx.win.label}）`;
    btn.title=`${historyPage.before!=null?'已载部分 · ':''}${detail} · ${costLabel(ctx.totalCost,ctx.costKnown)}${extras.length?' · '+extras.join(' · '):''}${level?' · '+contextWarnings[level]+(level==='critical'?' /compact':''):''}`;
    $('ctxRingArc').setAttribute('stroke-dasharray',pct==null?'0 41':`${(Math.min(100,pct)*40.8/100).toFixed(1)} 41`);
    // 上下文增长时给底栏胶囊一次柔和微亮提示，尊重减少动态效果偏好。
    const lastUsed=Number(state._ctxLastUsed)||0;
    if(lastUsed>0 && ctx.activeUsed>lastUsed){
      btn.classList.toggle('is-ctx-bumped',false);
      void btn.offsetWidth;
      btn.classList.toggle('is-ctx-bumped',true);
      if(typeof clearTimeout==='function')clearTimeout(renderContextChip._bumpTimer);
      if(typeof setTimeout==='function')renderContextChip._bumpTimer=setTimeout(()=>btn.classList.toggle('is-ctx-bumped',false),380);
    }
    state._ctxLastUsed=ctx.activeUsed;
  }

  // 流式阶段仅节流刷新速度与上下文芯片，避免每帧触发整栏控件与托盘重绘。
  let streamMeterTimer = null, streamMeterAt = 0;
  function updateConversationMeters() {
    const caps=hudCapsuleSet();
    const ctx=state.messages.length?computeActiveContextStats():null;
    const speed=latestSpeed(state.messages);
    const speedEl=$('speedChip');
    if (speedEl) {
      const live=ctx?.liveMsg;
      // 运行中即使还没有正文字符，也必须显示阶段秒表，避免底栏长时间静止。
      const showLive=Boolean(live)&&(caps.has('phase')||caps.has('speed'));
      const showIdle=positive(speed)>0&&caps.has('speed');
      speedEl.hidden=!(showLive||showIdle);
      if(showLive){
        let label;
        if(positive(speed)>0&&caps.has('speed'))label=`${Number(speed).toFixed(1)} tok/s · ${live.liveSec}s`;
        else if(live.phaseKey==='tools')label=`工具 #${Math.max(1,live.tools)} · ${live.liveSec}s`;
        else label=`${live.phase} ${live.liveSec}s`;
        if(speedEl.lastElementChild)speedEl.lastElementChild.textContent=label;
        speedEl.title=`${live.phase} · 已运行 ${live.liveSec} 秒${live.tools?` · 工具 ${live.tools} 步`:''}${live.ttft?` · 首字 ${(live.ttft/1000).toFixed(1)} 秒`:''}`;
      }else if(showIdle){
        if(speedEl.lastElementChild)speedEl.lastElementChild.textContent=Number(speed).toFixed(1)+' tok/s';
        speedEl.title='最近生成速率';
      }
    }
    const ctxBtn=$('contextChipBtn');
    if (ctxBtn) {
      if (ctx) {
        ctxBtn.hidden = false;
        renderContextChip(ctx);
      } else {
        ctxBtn.hidden = true;
      }
    }
    if(meterMenu){meterMenu.messages=mergeLiveMessages(meterMenu.messages);drawMeter(meterMenu);}
  }
  function syncStreamingMeters(force = false) {
    const now = performance.now ? performance.now() : Date.now();
    if (force || now - streamMeterAt >= 360) {
      if (streamMeterTimer) { clearTimeout(streamMeterTimer); streamMeterTimer = null; }
      streamMeterAt = now;
      updateConversationMeters();
      return;
    }
    if (!streamMeterTimer) {
      streamMeterTimer = setTimeout(() => {
        streamMeterTimer = null;
        streamMeterAt = performance.now ? performance.now() : Date.now();
        updateConversationMeters();
      }, 360 - (now - streamMeterAt));
    }
  }

  function syncControlsUI() {
    normalizeEffort();
    $('attachBtn').hidden = Boolean(state.activePcSessionId);
    if (state.engines.length && !nativeCliEngines().some(row => row.id === state.selectedEngine))
      restoreComposerChoice(state.selectedEngine,state.selectedModel,state.selectedEffort);
    const spec = getEngineSpec(state.selectedEngine);
    const chipIc = $('modelChipIcon');
    if (chipIc && chipIc.dataset?.icEngine !== state.selectedEngine) {
      chipIc.innerHTML = iconForEngine(state.selectedEngine);
      if (chipIc.dataset) chipIc.dataset.icEngine = state.selectedEngine;
    }

    const engine = state.selectedEngine, account = engineGroup(engine).active;
    const bound = gatewayAccountBinding(engine,account);
    const effModel = state.selectedModel || (bound ? spec.default_model : '');
    const found=spec?.preset_models?.find(model=>model.id===effModel);
    const level=(engine==='agy' && effModel?.match(depthSuffix)?.[1]?.toLowerCase()) || state.selectedEffort;
    const modelLabel=cleanModelName(found?.label||effModel||cleanEngineTitle(engine)).replace(level && engine==='agy'?depthSuffix:/$^/,'')+modelRateSuffix(engine,found);
    const accountLabel=bound ? cleanEngineTitle(engine)+' · '+accountName(engine,account) : '';
    $('modelChipLabel').textContent=accountLabel || modelLabel;
    $('modelChipDepth').textContent=depthName(level);$('modelChipDepth').hidden=!level;
    const modelTitle=[accountLabel,modelLabel].filter(Boolean).join(' · ');
    $('modelChipBtn').title=modelTitle;
    $('modelChipBtn').setAttribute('aria-label',modelTitle);

    const effExit = resolveEffectiveExit();
    if (effExit) {
      const pr = effExit.probe || {};
      $('exitChipDot').className = 'live-dot ' + (pr.ok === false ? 'is-err' : 'is-ok');
      $('exitChipLabel').textContent = effExit.short_name.replace(/\s*原生$/, '');
      $('exitChipBtn').title = pr.ip ? `${effExit.name} (${pr.ip})` : effExit.name;
    }

    syncModeChip();

    const curWs = state.workspaces.find((w) => w.path === state.workspaceDir) || state.workspaces[0];
    if (curWs) {
      state.workspaceDir = curWs.path;
      $('workspaceName').textContent = workspaceDisplayName(curWs.name);
    }
    refreshSlashDirectory();
    scheduleDiff();

    if (spec && !spec.logged_in) {
      $('quickAuthBanner').hidden = false;
      $('quickAuthChipText').textContent = `${cleanEngineTitle(spec.id)} 尚未完成授权或密钥配置`;
    } else {
      $('quickAuthBanner').hidden = true;
    }

    updateConversationMeters();

    const lastAsst = state.messages.findLast((m) => m.role === 'assistant' && m.engine);
    if (lastAsst && lastAsst.engine !== state.selectedEngine) {
      $('handoffHint').hidden = false;
      $('handoffHintText').textContent = `已切至 ${cleanEngineTitle(state.selectedEngine)} / 发送时自动接力前序 ${cleanEngineTitle(lastAsst.engine)} 上下文`;
    } else {
      $('handoffHint').hidden = true;
    }

    const ptyEx = state.exits.find((x) => x.id === state.ptyExitId);
    if (ptyEx) $('ptyExitLabel').textContent = ptyEx.short_name;
    const hideT = Boolean(state.uiPrefs.hide_thinking);
    if ($('chatStream')) {
      $('chatStream').classList.toggle('is-hide-thinking', hideT);
    }
    syncSideFilterUI();
    renderQuoteTray();
    syncPcStatusUI();
  }

  function primaryPcHost() {
    return (state.pcHosts || [])[0] || null;
  }

  function basenamePath(p) {
    const clean = String(p || '').replace(/\\/g, '/').replace(/\/+$/, '');
    if (!clean) return '';
    const parts = clean.split('/');
    return parts[parts.length - 1] || clean;
  }

  function syncPcStatusUI() {
    const cloudCnt = $('cloudThreadCount');
    if (cloudCnt) cloudCnt.textContent = String(state.threads.filter(t => !isThreadArchived(t.id)).length);
    const pcCnt = $('pcSessionCount');
    const host = primaryPcHost();
    const totalPc = state.pcSessionCount ?? host?.session_count ?? state.pcSessions.length;
    if (pcCnt) pcCnt.textContent = String(totalPc);

    const sideDot = $('pcSideDot');
    const topDot = $('topPcDot');
    const topLbl = $('topPcLabel');
    const topBtn = $('topPcModeBtn');
    const isOnline = Boolean(host && host.online);
    const isModeB = Boolean(host && host.mode === 'B' && host.ws_connected);

    const dotCls = isModeB ? 'live-dot is-ok' : (isOnline ? 'live-dot is-ok' : 'live-dot');
    if (sideDot) sideDot.className = dotCls;
    if (topDot) topDot.className = dotCls;
    if (topBtn) topBtn.classList.toggle('is-mode-b', isModeB);
    if (topLbl) topLbl.textContent=isModeB?'本机 B':'本机 A';
    if (topBtn) topBtn.title=!host?'尚未绑定电脑':isModeB?'本机 B · 已解锁真机执行':isOnline?'本机 A · 在线只读同步':'本机 A · 离线，可读取缓存';

    if ($('scopeCloudTab')) $('scopeCloudTab').classList.toggle('is-active', state.sideScope === 'cloud');
    if ($('scopePcTab')) $('scopePcTab').classList.toggle('is-active', state.sideScope === 'pc');
    if ($('historySearchBtn')) $('historySearchBtn').hidden=!state.threadHistoryEnabled || state.sideScope==='pc';
    if ($('pcFilterBox')) $('pcFilterBox').hidden = state.sideScope !== 'pc';

    const bar = $('pcSessionBar');
    if (!bar) return;
    if (!state.activePcSession) {
      bar.hidden = true;
      syncComposerActions();
      return;
    }
    bar.hidden = false;
    const s = state.activePcSession;
    $('pcsOriginBadge').textContent = `💻 本机 ${cleanEngineTitle(s.engine)}`;
    $('pcsWorkspaceLabel').textContent = s.workspace_dir || '';
    $('pcsWorkspaceLabel').title = s.workspace_dir || '';

    const jumpBtn = $('pcsJumpThreadBtn');
    if (jumpBtn) {
      jumpBtn.hidden = !s.imported_thread_id;
      jumpBtn.dataset.jumpTid = s.imported_thread_id || '';
    }

    if (state.pcTargetMode === 'B' && !isModeB) {
      state.pcTargetMode = 'A';
    }
    const btnA = $('pcsModeABtn');
    const btnB = $('pcsModeBBtn');
    const lockBtn = $('pcsLockABtn');
    const pcRunning = Boolean(s.running || state.messages.some((m) => m.status === 'streaming'));
    const handingOff = Boolean(state.pcHandoffInFlight);
    btnA.disabled = handingOff;
    btnA.classList.toggle('is-active', state.pcTargetMode === 'A' || handingOff);
    btnA.textContent = handingOff
      ? '正在转入云端…'
      : (pcRunning ? '立即转云端继续 (A)' : '立即云端接力 (A)');
    btnA.title = pcRunning
      ? '立即停止本机运行并转至服务器接着执行'
      : '立即导入当前本机会话并跳转云端（若末尾为未回复消息将自动接着跑）';
    btnB.classList.toggle('is-mode-b', true);
    btnB.classList.toggle('is-active', state.pcTargetMode === 'B');
    btnB.textContent = isModeB
      ? `💻 本机执行中 (B)`
      : (isOnline ? '💻 解锁本机执行 (B)' : '💻 本机离线 (仅云端 A)');
    if (lockBtn) lockBtn.hidden = !isModeB;

    syncComposerActions(); renderQueueTray();
  }

  function workspaceDisplayName(name) {
    return name;
  }

  function workspaceLabelForPath(p) {
    const np = normWsPath(p);
    const hit = (state.workspaces || []).find((w) => normWsPath(w.path) === np);
    if (hit && hit.name) return workspaceDisplayName(hit.name);
    return basenamePath(np) || np;
  }

  const visiblePage=()=>typeof document==='undefined'||document.visibilityState==='visible';
  function clearRowUnread(id,pc=false){
    syncQuickFilters();
    const box=$('threadList');if(!box?.childElementCount)return;
    const row=box.querySelector(`[${pc?'data-pcsid':'data-tid'}="${CSS.escape(String(id))}"]`);
    const item=(pc?state.pcSessions:state.threads).find(item=>item.id===id);
    row?.querySelector('.is-done-unread,.is-err-unread')?.remove();
    const sub=row?.querySelector('.thread-row-sub');if(sub&&item)sub.outerHTML=rowSub(item,pc);
    const folder = row || (item && box.querySelector(`[data-toggle-folder="${CSS.escape(threadFolderKey(item, pc))}"]`));
    const badge=folder?.closest('.folder-group')?.querySelector('.folder-unread-badge');
    if(badge){const count=Number(badge.textContent.replace(/\D/g,''))-1;if(count>0)badge.textContent='✓ '+count;else badge.remove();}
  }
  function clearThreadUnread(thread) {
    if (!thread?.unread_done) return false;
    rememberDoneRead(thread);
    thread.unread_done = 0;
    clearRowUnread(thread.id);
    // 刷新时侧栏会先画本地快照，避免旧快照短暂恢复已读绿标。
    try {
      const key = 'tailai:shell:v17', shell = JSON.parse(localStorage.getItem(key) || 'null');
      const cached = shell?.threads?.find(item => item.id === thread.id);
      if (cached?.unread_done) {
        cached.unread_done = 0;
        localStorage.setItem(key, JSON.stringify(shell));
      }
    } catch (_) {}
    return true;
  }
  function markThreadRead(id) {
    if (!clearThreadUnread(state.threads.find(item=>item.id===id))) return;
    apiFetch('/api/threads/'+encodeURIComponent(id)+'/read',{method:'POST',body:'{}',silent:true}).catch(()=>{});
  }
  function clearPcSessionUnread(id) {
    if (!state.pcUnreadDone.has(id)) return;
    rememberDoneRead(state.pcSessions.find(item => item.id === id), true);
    state.pcUnreadDone.delete(id);
    clearRowUnread(id, true);
  }
  function applyThreadEvent(msg) {
    if (handleUsageEvent(msg)) return;
    if(msg.type==='inbox_updated'){refreshInbox();return;}
    // 处理常驻主动任务 (Dots) 状态变更广播，实时刷新概览与已打开的面板
    if(msg.type==='dots_updated'){
      if(msg.summary) state.dotsSummary = msg.summary;
      const dotsCnt = typeof document !== 'undefined' && document.querySelector ? document.querySelector('#dotsTabCnt') : null;
      if(dotsCnt) dotsCnt.textContent = String(Number(state.dotsSummary?.enabled || 0));
      if(typeof refreshOverview === 'function') refreshOverview();
      const dotsPanel = typeof document !== 'undefined' && document.querySelector ? document.querySelector('#dotsPanel') : null;
      if(dotsPanel && !dotsPanel.hidden && !$('sheetOverlay')?.hidden){
        void loadDotsTasks(true);
      }
      return;
    }
    if(msg.type==='engine_account_changed'){accountChanged(msg.engine,msg.group);return;}
    if(msg.context_windows){state.contextWindows=msg.context_windows;syncControlsUI();}
    if(msg.type==='thread_progress'){
      const elapsedMs=positive(msg.elapsed_ms);
      state.liveProgress.set(msg.thread_id,{startedAtMs:Date.now()-elapsedMs,elapsedMs,phase:msg.phase,tokens:msg.tokens,costUsd:msg.cost_usd});
      if(visiblePage())for(const clock of document.querySelectorAll('[data-run-clock]'))if(clock.dataset.runClock===msg.thread_id)updateClock(clock);
      return;
    }
    if(msg.type==='events_snapshot'){state.threadsVersion=msg.version||state.threadsVersion;if(msg.unchanged)return;}
    if(msg.type==='thread_state')state.threadsVersion='';
    const changedRows = new Set();
    if(msg.type==='thread_read'){
      if (clearThreadUnread(state.threads.find(item=>item.id===msg.thread_id))) { refreshInbox();paintInbox(false);refreshOverview(); }
      return;
    }else if(msg.type==='events_snapshot'||msg.type==='thread_state'){
      for(const update of (msg.type==='events_snapshot'?msg.threads:[msg.thread])||[]){
        if(!update?.id)continue;
        let thread=state.threads.find(item=>item.id===update.id);
        if (!thread || msg.type === 'thread_state' || Object.keys(update).some(key => thread[key] !== update[key])) changedRows.add(update.id);
        // 压缩同步也会改写会话运行态，必须先记录完整的上一状态。
        const prevRunning = isThreadRunning(thread, false);
        if(msg.compact_result){handleCompactResult(update,msg.compact_result);if(update.id===state.activeThreadId)renderStream();}
        else if(update.compacting||state.compactingThreads.has(update.id)){syncCompactThread(update);if(update.id===state.activeThreadId)renderStream();}
        const wasTurnRunning=thread?.running;
        if(thread)Object.assign(thread,update);else state.threads.unshift(thread={...update});
        if (runningOnly && quickFilterScope === 'cloud' && prevRunning && !isThreadRunning(thread, false) && !runningViewOrder.has(thread.id)) {
          runningViewOrder.set(thread.id, false);
        }
        if(msg.type==='thread_state'&&!msg.compact_result)notifyInbox(thread,msg.finished_status||(wasTurnRunning&&!thread.running?thread.last_status:null));
        if(!thread.running)state.liveProgress.delete(thread.id);
        if(thread.id===state.activeThreadId && visiblePage())markThreadRead(thread.id);
      }
    }else return;
    refreshInbox();renderThreads(changedRows);
  }
  let eventsDelay=1000;
  const inboxLabels={needs_confirm:'待确认',interrupted:'中断/异常',unread_done:'跑完未看'};
  const inboxPrompts={needs_confirm:'确认，请按此方案直接执行并验证。',interrupted:'上一轮中途中断了，请核对当前状态并接着继续完成。'};
  const inboxAckKey='tailai_inbox_acks', notifiedInbox=new Set(), busyInbox=new Set();
  let inboxAcks={}, inboxRemote=null, inboxEpoch=0, inboxFilter='all', inboxOnly=false;
  let runningOnly = false, doneOnly = false, quickFilterScope = state.sideScope;
  const runningViewOrder = new Map(), doneReadInView = new Set();
  const runningEmpty = '<div style="padding:12px 10px;font-size:12.5px;color:var(--ink-3);">暂无运行中会话</div>';
  const doneEmpty = '<div style="padding:12px 10px;font-size:12.5px;color:var(--ink-3);">暂无已完成会话</div>';
  try{inboxAcks=JSON.parse(localStorage.getItem(inboxAckKey))||{};}catch{}
  function inferredInbox(thread){
    if(thread.running||thread.last_status==='cancelled')return null;
    const preview=(thread.last_preview||'').trim(), unread=Number(thread.unread_done);
    const fresh=!Number(thread.updated_at)||Number(thread.updated_at)>=Date.now()/1000-86400;
    const tail=preview.replace(/\*\*|__|`+/g,'').slice(-260), sentences=(tail.match(/[^。！？?!\n]+[。！？?!]?/g)||[]).slice(-2).map(text=>text.trim());
    const asks=(!/审查结论[：:]\s*通过/.test(tail)||/[?？]$/.test(sentences.at(-1)))&&sentences.some(text=>/^(?:请(?:你|您)?确认|确认后(?:继续|执行)|请回复.{0,6}确认)|[?？]$/.test(text)&&!/不(?:该|必|用|再|需要).{0,8}(?:问|确认)|(?:之前|此前|刚才|曾经).{0,6}(?:问|提到)|^(?:示例|例如|原话)[：:]/.test(text));
    const kind='inbox_kind' in thread?thread.inbox_kind:
      fresh&&(['error','interrupted','failed'].includes(thread.last_status)||unread===2)?'interrupted':
      fresh&&thread.last_status==='done'&&asks?'needs_confirm':unread===1?'unread_done':null;
    if(!inboxLabels[kind])return null;
    return {...thread,thread_id:thread.id,kind,excerpt:thread.inbox_excerpt||preview};
  }
  function localAckMatches(item){
    const ack=inboxAcks[item.thread_id];
    return ack && (ack.mid!=null && item.last_msg_id!=null?ack.mid===item.last_msg_id:ack.ts!=null && ack.ts===item.updated_at);
  }
  function inboxItems(){return (inboxRemote?Array.from(inboxRemote.values()):state.threads.map(inferredInbox).filter(item=>item&&!localAckMatches(item))).filter(item=>!isThreadArchived(item.thread_id));}
  function inboxSideBadge(thread){
    const item=inboxRemote?inboxRemote.get(thread.id):inferredInbox(thread);
    if(!item||(!inboxRemote&&localAckMatches(item))||item.kind==='unread_done')return '';
    return `<small class="inbox-tag ${item.kind}">${item.kind==='interrupted'?'中断':'待确认'}</small>`;
  }
  function inboxButton(attr,text,pressed){return `<button type="button" class="soft-btn" ${attr}${pressed===undefined?'':` aria-pressed="${pressed}"`}>${text}</button>`;}
  function inboxContent(items){
    const filters=Object.entries({all:'全部',...inboxLabels,unread_done:'未读完成'}).map(([key,label])=>inboxButton(`data-inbox-filter="${key}"`,`${label} ${key==='all'?items.length:items.filter(item=>item.kind===key).length}`,key===inboxFilter)).join('');
    const buttons=inboxButton('data-inbox-action="notify"','桌面提醒',state.uiPrefs.browser_notify)+inboxButton('data-inbox-action="popup"','完成弹窗',state.uiPrefs.task_popup_notify)+inboxButton('data-inbox-action="all"','全部忽略');
    const rows=items.filter(item=>inboxFilter==='all'||item.kind===inboxFilter).map(item=>{
      const action=(key,label)=>inboxButton(`data-inbox-action="${key}"`,label);
      return `<article class="inbox-card is-${item.kind}" data-inbox-id="${escapeHtml(item.thread_id)}"><div class="inbox-card-head"><small class="inbox-tag ${item.kind}">${inboxLabels[item.kind]}</small><strong>${escapeHtml(item.title||'未命名会话')}</strong></div><p class="inbox-meta mono">${escapeHtml(fmtFullTime(item.updated_at))} · ${escapeHtml(item.workspace_dir||'默认工作区')}</p><p class="inbox-excerpt">${escapeHtml(item.excerpt||'暂无摘要')}</p><div class="inbox-tools inbox-card-actions">${item.kind==='unread_done'?'':action('run',item.kind==='needs_confirm'?'✓ 确认执行':'↻ 继续推进')}${action('open',item.kind==='unread_done'?'查看':'打开')}${action('ignore','忽略')}</div></article>`;
    }).join('');
    return `<div class="inbox-bar"><div class="inbox-tools inbox-filters">${filters}</div><div class="inbox-tools inbox-options">${buttons}</div></div>${rows||'<div class="inbox-empty">暂无此类待办</div>'}`;
  }
  function resetQuickFilterRows() {
    runningViewOrder.clear();
    doneReadInView.clear();
  }
  function syncQuickFilters() {
    const pc = state.sideScope === 'pc';
    if (quickFilterScope !== state.sideScope) {
      quickFilterScope = state.sideScope;
      resetQuickFilterRows();
    }
    if (pc) inboxOnly = false;
    const items = pc ? (state.pcSessions || []) : visibleCloudThreads();
    const done = pc ? isPcSessionDone : isCloudThreadDone;
    function syncButton(key, active, count, hidden = false) {
      const button = $(key + 'OnlyBtn'), badge = $(key + 'OnlyCnt');
      if (button) { button.hidden = hidden; button.setAttribute('aria-pressed', String(active)); }
      if (badge) { badge.textContent = String(count); badge.hidden = count === 0; }
    }
    const counts = {
      running:items.filter(item => isThreadRunning(item, pc)).length,
      inbox:pc ? 0 : items.filter(thread => inboxSideBadge(thread)).length,
      done:items.filter(item => unreadOf(item, pc) === 1 && done(item)).length
    };
    syncButton('running', runningOnly, counts.running);
    syncButton('inbox', inboxOnly, counts.inbox, pc);
    syncButton('done', doneOnly, counts.done);
    syncSideFilterUI(counts);
  }
  function paintInbox(syncFilters = true){
    if (syncFilters) syncQuickFilters();
    const items=inboxItems(), badge=$('topInboxBadge');
    if(badge){badge.textContent=String(items.length);badge.hidden=!items.length;$('topInboxBtn').classList.toggle('is-urgent',items.some(item=>item.kind!=='unread_done'));}
    const inboxCnt = typeof document !== 'undefined' && document.querySelector ? document.querySelector('#inboxTabCnt') : null;
    if(inboxCnt) inboxCnt.textContent = String(items.length);
    const panel=$('inboxPanel');if(panel&&!$('sheetOverlay').hidden){const html=inboxContent(items);if(panel._content!==html){panel.innerHTML=html;panel._content=html;}}
  }
  async function refreshInbox(){
    const epoch=++inboxEpoch;
    const previous = inboxRemote;
    try{
      let data=await apiFetch('/api/inbox',{silent:true});
      if(epoch!==inboxEpoch)return;
      if(data.counts.all>data.items.length)data=await apiFetch('/api/inbox?limit='+data.counts.all,{silent:true});
      if(epoch!==inboxEpoch)return;
      const pending=data.items.filter(localAckMatches);
      if(pending.length)await postInboxAck(pending,false);
      if(epoch!==inboxEpoch)return;
      inboxRemote=new Map(data.items.filter(item=>!localAckMatches(item)).map(item=>[item.thread_id,item]));
    }catch(err){if(epoch!==inboxEpoch)return;if(err.status===404)inboxRemote=null;else{if($('inboxPanel'))showToast('待办刷新失败：'+err.message);return;}}
    renderThreads(new Set([...(previous?.keys() || []), ...(inboxRemote?.keys() || [])]));
  }
  function postInboxAck(items,read){return apiFetch('/api/inbox/ack',{method:'POST',silent:true,body:JSON.stringify({items:items.map(item=>({thread_id:item.thread_id,message_id:item.last_msg_id})),mark_read:read})});}
  async function ackInbox(items,read=false){
    if(!items.length)return;
    if(inboxRemote && items.every(item=>Number.isInteger(item.last_msg_id))){
      try{await postInboxAck(items,read);}catch(err){if(err.status!==404)throw err;inboxRemote=null;}
    }
    ++inboxEpoch;
    for(const item of items){inboxRemote?.delete(item.thread_id);inboxAcks[item.thread_id]={mid:item.last_msg_id,ts:item.updated_at};}
    try{localStorage.setItem(inboxAckKey,JSON.stringify(inboxAcks));}catch{showToast('此浏览器无法保存本地忽略记录');}
    renderThreads();if(inboxRemote)void refreshInbox();
  }
  async function openInboxThread(id){closeSheet();state.sideScope='cloud';await selectThread(id);}
  async function runInboxAction(item,action){
    const id=item.thread_id;if(busyInbox.has(id))return;busyInbox.add(id);
    try{
      if(action!=='open'||item.kind==='unread_done')await ackInbox([item],action==='open');
      if(action==='ignore')return;
      await openInboxThread(id);
      if(action!=='run')return;
      if(state.activeThread?.id!==id||state.activeThreadId!==id||isConversationRunning()||(item.last_msg_id!=null && state.messages.at(-1)?.id!==item.last_msg_id))throw Error('会话状态已变化，请查看最新消息');
      await apiFetch(`/api/threads/${encodeURIComponent(id)}/send`,{method:'POST',body:JSON.stringify({text:inboxPrompts[item.kind],mode:'start',engine:state.selectedEngine,model:state.selectedModel,effort:state.selectedEffort,exit_id:state.selectedExit,workspace_dir:state.workspaceDir,permission_mode:item.kind==='needs_confirm' && state.permissionMode==='plan' ? 'auto' :state.permissionMode,...subagentOptions()})});
      if(state.activeThreadId===id)await loadThread(id,false);
    }catch(err){showToast('待办操作失败：'+err.message);}finally{busyInbox.delete(id);}
  }
  async function toggleInboxNotify(){
    if(state.uiPrefs.browser_notify)saveUiPrefs({browser_notify:false});
    else if(typeof Notification==='undefined')showToast('此浏览器不支持桌面提醒');
    else try{if(await Notification.requestPermission()==='granted')saveUiPrefs({browser_notify:true});
      else showToast('未获得通知权限，请检查浏览器设置');}catch{showToast('无法申请通知权限，请检查浏览器设置');}
    paintInbox();
  }
  const notifiedPopup=new Set(), taskCards=new Set();
  const pageFocused=()=>typeof document==='undefined'||(!document.hidden&&(typeof document.hasFocus!=='function'||document.hasFocus()));
  function rememberTask(seen,key){seen.add(key);if(seen.size>512)seen.delete(seen.values().next().value);}
  function dismissTaskPopups(scope,id){for(const card of taskCards)if(card.scope===scope&&card.id===id)card.remove();}
  function openTaskTarget(scope,id,fromCard=false){
    dismissTaskPopups(scope,id);
    let opening;
    if(scope==='pc'){closeSheet();state.sideScope='pc';opening=selectPcSession(id);}
    else if(scope==='cloud'&&fromCard&&!state.activePcSessionId&&id===state.activeThreadId){closeSheet();scrollBottom();}
    else opening=openInboxThread(id);
    return Promise.resolve(opening).catch(err=>showToast(err?.message||'打开会话失败'));
  }
  function showTaskCard({scope,id,title,kind,label,summary,duration}){
    if(typeof document==='undefined'||!document.createElement)return false;
    const stack=$('taskPopupStack');if(!stack?.appendChild)return false;
    const el=document.createElement('article');el.className='task-popup '+kind;
    el.innerHTML=`<div class="task-popup-head"><span class="task-popup-label">${label}</span>${duration?`<small>${escapeHtml(duration)}</small>`:''}${scope==='pc'?'<small>本机 PC</small>':''}<button type="button" data-dismiss aria-label="关闭提醒">×</button></div><strong>${escapeHtml(title)}</strong><p>${escapeHtml(summary)}</p><button type="button" class="task-popup-view">查看</button>`;
    let remaining=kind==='done'?6000:8000,started=0,timer=null,hover=false,focus=false;
    function sync(){
      if(document.hidden||hover||focus){if(timer!==null){clearTimeout(timer);remaining-=Date.now()-started;timer=null;}}
      else if(timer===null){started=Date.now();timer=setTimeout(remove,Math.max(0,remaining));}
    }
    function remove(){clearTimeout(timer);document.removeEventListener('visibilitychange',sync);taskCards.delete(card);el.remove();}
    const card={scope,id,remove};if(taskCards.size===3)taskCards.values().next().value.remove();
    taskCards.add(card);stack.appendChild(el);
    el.onmouseenter=()=>{hover=true;sync();};el.onmouseleave=()=>{hover=false;sync();};
    el.addEventListener('focusin',()=>{focus=true;sync();});el.addEventListener('focusout',event=>{focus=el.contains(event.relatedTarget);sync();});
    el.onclick=event=>{
      if(!event.target.closest('[data-dismiss]'))return openTaskTarget(scope,id,true);
      remove();
      if(scope==='cloud'){
        const thread=state.threads.find(item=>item.id===id);
        const item=inboxRemote?.get(id) ?? (thread && inferredInbox(thread));
        markThreadRead(id);
        if(item)void ackInbox([item],true).catch(err=>showToast('待办操作失败：'+err.message));
      }else if(scope==='pc')clearPcSessionUnread(id);
    };
    document.addEventListener('visibilitychange',sync);sync();return true;
  }
  function notifyInbox(thread,finished,scope='cloud'){
    if(!thread?.id||thread.running||(scope==='cloud' && isThreadArchived(thread.id))||!['done','needs_confirm','error','interrupted','failed'].includes(finished))return;
    const {id}=thread, error=['error','interrupted','failed'].includes(finished);
    const kind=error?'error':finished==='needs_confirm'||inferredInbox(thread)?.kind==='needs_confirm'?'needs_confirm':'done';
    const label={done:'任务已完成',needs_confirm:'任务已完成 · 待确认',error:'任务异常中断'}[kind];
    const title=thread.title||(scope==='pc'?'本机 PC 会话':'云端会话'),summary=String(thread.error_text||thread.inbox_excerpt||thread.last_preview||label).replace(/\s+/g,' ').trim().slice(0,240);
    const ms=thread.duration_ms??thread.last_duration_ms,duration=ms>0?(ms<1000?'耗时 <1s':'耗时 '+fmtDuration(ms)):'';
    const tokens=[thread.taskRun,thread.last_msg_id,thread.last_done_at].filter(token=>token!=null);
    if(!tokens.length)tokens.push(thread.updated_at);
    const keys=tokens.map(token=>JSON.stringify([scope,id,token]));
    if(state.uiPrefs.task_popup_notify!==false&&!keys.some(key=>notifiedPopup.has(key))&&showTaskCard({scope,id,title,kind,label,summary,duration}))keys.forEach(key=>rememberTask(notifiedPopup,key));
    const current=id===(scope==='pc'?state.activePcSessionId:state.activeThreadId);
    if(!state.uiPrefs.browser_notify||typeof Notification==='undefined'||Notification.permission!=='granted'||(current&&pageFocused())||keys.some(key=>notifiedInbox.has(key)))return;
    const heading=({done:'任务已完成',needs_confirm:'待确认',error:'任务异常'})[kind]+' · '+title;
    const options={body:[summary,duration].filter(Boolean).join(' · '),icon:'/static/apple-touch-icon.png',tag:keys[0],data:{scope,id}};
    keys.forEach(key=>rememberTask(notifiedInbox,key));
    try{const note=new Notification(heading,options);note.onclick=()=>{window.focus();note.close();openTaskTarget(scope,id);};}
    catch{const ready=typeof navigator!=='undefined'&&navigator.serviceWorker?.ready;
      const forget=()=>keys.forEach(key=>notifiedInbox.delete(key));
      if(ready)ready.then(reg=>reg.showNotification(heading,options)).catch(forget);else forget();}
  }
  // --- 待办收件箱与常驻主动任务 (Dots) 双页签工作台 ---
  const DOTS_PRESETS = {
    nodes: {
      title: '四机节点与服务巡检',
      schedule_kind: 'interval',
      schedule_expr: '60m',
      permission_mode: 'delegate',
      default_subagent: '',
      notify_policy: 'important',
      thread_mode: 'reuse',
      goal_prompt: '检查四机节点 Tailscale 连通性与面板核心服务健康状态；若全部正常则静默通过，若发现节点离线、接口异常或需重启服务，请汇总诊断详情并提出待确认方案。'
    },
    quotas: {
      title: '多账号配额余量预警',
      schedule_kind: 'daily',
      schedule_expr: '09:30',
      permission_mode: 'plan',
      default_subagent: '',
      notify_policy: 'important',
      thread_mode: 'reuse',
      goal_prompt: '只读巡检并汇总各内置引擎及 Meta Muse 多账号剩余限额与重置窗口；若全部账号剩余额度不低于 20% 则静默通过，若任一账号低于 20% 或鉴权失效则主动提醒。'
    },
    git: {
      title: '工作区变更与待办日报',
      schedule_kind: 'daily',
      schedule_expr: '21:00',
      permission_mode: 'plan',
      default_subagent: '',
      notify_policy: 'always',
      thread_mode: 'reuse',
      goal_prompt: '只读巡检当前工作区仓库当日未提交改动、分支状态与近期任务进展，生成清晰简明的晚间日报摘要。'
    }
  };

  const DOTS_SCHED_META = {
    interval: {
      label: '固定间隔 (interval)',
      placeholder: '间隔分钟（5~10080），如 60m',
      defaultExpr: '60m',
      quick: ['15m', '30m', '60m', '360m', '1440m']
    },
    daily: {
      label: '每日定时 (daily)',
      placeholder: '24 小时制 HH:MM，如 09:30',
      defaultExpr: '09:00',
      quick: ['09:00', '09:30', '12:30', '21:00']
    },
    cron: {
      label: 'Cron 表达式 (cron)',
      placeholder: '5 段 Cron（分 时 日 月 周），如 0 */2 * * *',
      defaultExpr: '0 */2 * * *',
      quick: ['0 */2 * * *', '0 9 * * 1-5']
    },
    once: {
      label: '单次延时 (once)',
      placeholder: '相对延时 +Nm，如 +15m',
      defaultExpr: '+15m',
      quick: ['+15m', '+60m']
    }
  };

  let dotsLoadSeq = 0;
  let dotsSaving = false;
  const dotsRunNowBusy = new Set();

  // 构造双页签弹窗外壳 HTML（保持 #inboxPanel 立即挂载，100% 兼容现有收件箱契约）
  function inboxDotsShellHtml(tab) {
    return `<div class="seg-tabs is-two inbox-dots-tabs"><button type="button" class="seg-tab ${tab==="inbox"?"is-active":""}" data-inbox-tab="inbox">待处理事项 <span class="mono" id="inboxTabCnt">${inboxItems().length}</span></button><button type="button" class="seg-tab ${tab==="dots"?"is-active":""}" data-inbox-tab="dots">常驻主动任务 (Dots) <span class="mono" id="dotsTabCnt">${Number(state.dotsSummary?.enabled || 0)}</span></button></div><section id="inboxPanel" ${tab==="dots"?"hidden":""}></section><section id="dotsPanel" ${tab==="inbox"?"hidden":""}></section>`;
  }

  // 创建常驻任务表单草稿默认值
  function createDotsDraft(overrides = {}) {
    const defWs = state.workspaceDir || state.workspaces?.[0]?.path || '';
    const defEngine = restoreCliChoice(state.selectedEngine || 'agy').engine;
    const defAcc = engineGroup(defEngine).active;
    const draft = Object.assign({
      id: '',
      title: '',
      goal_prompt: '',
      schedule_kind: 'interval',
      schedule_expr: '60m',
      workspace_dir: defWs,
      engine: defEngine,
      account_id: defAcc,
      permission_mode: 'delegate',
      default_subagent: '',
      notify_policy: 'important',
      thread_mode: 'reuse'
    }, overrides);
    if (isLegacyProvider(draft.engine)) {
      const target = legacyCliTarget(draft.engine);
      draft.engine = target?.engine || restoreCliChoice(draft.engine).engine;
      draft.account_id = target?.account || engineGroup(draft.engine).active;
    }
    if (isLegacyProvider(draft.default_subagent)) draft.default_subagent = legacyCliTarget(draft.default_subagent)?.engine || '';
    return draft;
  }

  // 同步表单输入框中的实时文本至 state.dotsDraft，防止胶囊切换重绘时丢失输入
  function syncDotsDraftInputs() {
    if (!state.dotsDraft || typeof document === 'undefined' || !document.querySelector) return;
    const form = document.querySelector('#dotsTaskForm');
    if (!form) return;
    const titleInp = form.querySelector('#dotsTitleInp');
    const goalInp = form.querySelector('#dotsGoalInp');
    const exprInp = form.querySelector('#dotsSchedExprInp');
    if (titleInp) state.dotsDraft.title = titleInp.value;
    if (goalInp) state.dotsDraft.goal_prompt = goalInp.value;
    if (exprInp) state.dotsDraft.schedule_expr = exprInp.value;
  }

  // 将调度规则格式化为人类可读标签
  function formatDotsSchedule(kind, expr) {
    const k = String(kind || 'interval').toLowerCase();
    const raw = String(expr || '').trim();
    if (k === 'interval') {
      const m = raw.match(/^([+-]?\d+)[mM]?$/);
      return m ? `每 ${Number(m[1])} 分钟` : `每 ${raw}`;
    }
    if (k === 'daily') return `每日 ${raw}`;
    if (k === 'cron') return `Cron: ${raw}`;
    if (k === 'once') {
      if (raw.startsWith('+') || /[mM]$/.test(raw)) return `单次 ${raw}`;
      const ts = Number(raw);
      return Number.isFinite(ts) && ts > 0 ? `单次 ${fmtShortTime(ts) || raw}` : `单次 ${raw}`;
    }
    return raw;
  }

  // 获取常驻任务引擎与指定账号的可读组合名称
  function formatDotsEngineAccount(engine, accountId) {
    const eid = String(engine || 'agy');
    const engLabel = cleanEngineTitle(eid);
    if (eid.startsWith('custom_')) return engLabel;
    const accId = accountId || 'default';
    const items = state.engineAccounts?.[eid]?.items;
    const found = Array.isArray(items) ? items.find((x) => x.id === accId) : null;
    const accLabel = found?.name || (accId === 'default' ? '默认账号' : accId);
    return `${engLabel} · ${accLabel}`;
  }

  // 常驻任务状态视觉元数据（左色条颜色与徽标文案）
  function dotsStatusVisual(task, isRunRow = false) {
    if (!isRunRow && !task.enabled) {
      return {
        cls: 'is-paused',
        border: 'var(--line-strong)',
        label: '已暂停',
        badgeStyle: 'color:var(--ink-3);background:var(--surface);border:1px solid var(--line-strong);'
      };
    }
    const st = String((isRunRow ? task.status : task.last_status) || 'idle');
    if (st === 'running') {
      return {
        cls: 'is-running',
        border: 'var(--ok)',
        label: '运行中',
        badgeStyle: 'color:var(--ok);background:color-mix(in srgb,var(--ok) 13%,transparent);border:1px solid color-mix(in srgb,var(--ok) 32%,transparent);'
      };
    }
    if (st === 'needs_confirm') {
      return {
        cls: 'is-needs_confirm',
        border: 'var(--warn)',
        label: '待确认',
        badgeStyle: 'color:var(--warn);background:color-mix(in srgb,var(--warn) 14%,transparent);border:1px solid color-mix(in srgb,var(--warn) 34%,transparent);'
      };
    }
    if (st === 'error') {
      return {
        cls: 'is-error',
        border: 'var(--err)',
        label: '执行异常',
        badgeStyle: 'color:var(--err);background:color-mix(in srgb,var(--err) 13%,transparent);border:1px solid color-mix(in srgb,var(--err) 34%,transparent);'
      };
    }
    if (st === 'ok_silent') {
      return {
        cls: 'is-ok_silent',
        border: 'var(--accent)',
        label: '静默正常',
        badgeStyle: 'color:var(--accent);background:var(--accent-soft);border:1px solid color-mix(in srgb,var(--accent) 30%,transparent);'
      };
    }
    if (st === 'notified') {
      return {
        cls: 'is-notified',
        border: 'var(--accent)',
        label: '已提醒',
        badgeStyle: 'color:var(--accent);background:var(--accent-soft);border:1px solid color-mix(in srgb,var(--accent) 30%,transparent);'
      };
    }
    return {
      cls: 'is-idle',
      border: 'color-mix(in srgb,var(--accent) 55%,var(--line-strong))',
      label: '待调度',
      badgeStyle: 'color:var(--ink-2);background:var(--surface);border:1px solid var(--line-strong);'
    };
  }

  // 渲染顶部统计概览条与快捷预设胶囊
  function renderDotsHeaderHtml() {
    const sum = state.dotsSummary || {};
    const statsText = `启用中 ${Number(sum.enabled || 0)} · 运行中 ${Number(sum.running || 0)} · 待确认 ${Number(sum.needs_confirm || 0)} · 今日静默巡检 ${Number(sum.silent_today || 0)} 次 / 提醒 ${Number(sum.notified_today || 0)} 次`;
    const presets = [
      ['nodes', '四机节点与服务巡检'],
      ['quotas', '多账号配额余量预警'],
      ['git', '工作区变更与待办日报']
    ].map(([key, label]) => `<button type="button" class="mini-seg" data-dots-preset="${key}">✦ ${escapeHtml(label)}</button>`).join('');
    return `
      <div class="inbox-bar dots-overview-bar" style="margin-bottom:8px;">
        <div class="dots-summary-text" style="font-size:12.6px;color:var(--ink-2);font-weight:530;">${escapeHtml(statsText)}</div>
        <div class="inbox-tools">
          <button type="button" class="soft-btn is-sm" data-dots-action="refresh">↻ 刷新</button>
          <button type="button" class="solid-btn" style="height:30px;padding:0 12px;font-size:12.3px;" data-dots-action="new">+ 新建常驻任务</button>
        </div>
      </div>
      <div class="dots-presets-strip" style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:10px;">
        <span style="font-size:11.8px;color:var(--ink-3);">一键模板：</span>
        <div class="effort-pills">${presets}</div>
      </div>
    `;
  }

  // 渲染新建 / 编辑常驻任务折叠圆角表单（全胶囊交互，输入框 >=16px 防移动端缩放）
  function renderDotsFormHtml() {
    if (!state.dotsFormOpen) return '';
    if (!state.dotsDraft) state.dotsDraft = createDotsDraft();
    const d = state.dotsDraft;
    const schedKind = DOTS_SCHED_META[d.schedule_kind] ? d.schedule_kind : 'interval';
    const schedMeta = DOTS_SCHED_META[schedKind];

    // 工作区列表（若编辑任务包含额外目录则自动补齐显示）
    const baseWs = state.workspaces?.length
      ? state.workspaces.slice()
      : [{ name: '默认工作区', path: state.workspaceDir || '' }];
    if (d.workspace_dir && !baseWs.some((w) => normWsPath(w.path) === normWsPath(d.workspace_dir))) {
      baseWs.push({ name: workspaceLabelForPath(d.workspace_dir), path: d.workspace_dir });
    }
    const wsPills = baseWs.map((ws) => {
      const active = normWsPath(d.workspace_dir) === normWsPath(ws.path);
      const label = workspaceDisplayName(ws.name || basenamePath(ws.path) || ws.path);
      return `<button type="button" class="mini-seg ${active ? 'is-active' : ''}" data-dots-ws="${escapeHtml(ws.path)}" title="${escapeHtml(ws.path)}">${escapeHtml(label)}</button>`;
    }).join('');

    // 可用引擎与所选内置引擎的多账号胶囊
    const nativeEngines = nativeCliEngines();
    const baseEngines = nativeEngines.length
      ? nativeEngines
      : [
          { id: 'agy', name: 'AGY (Gemini)' },
          { id: 'codex', name: 'Codex' },
          { id: 'claude', name: 'Claude' },
          { id: 'muse', name: 'Meta Muse' },
          { id: 'glm', name: 'GLM Coding' },
          { id: 'kimi', name: 'Kimi Code' }
        ];
    if (d.engine && !isLegacyProvider(d.engine) && !baseEngines.some((e) => e.id === d.engine)) {
      baseEngines.push({ id: d.engine, name: cleanEngineTitle(d.engine) });
    }
    const enginePills = baseEngines.map((eng) => {
      const active = d.engine === eng.id;
      return `<button type="button" class="mini-seg ${active ? 'is-active' : ''}" data-dots-engine="${escapeHtml(eng.id)}">${escapeHtml(cleanEngineTitle(eng.id))}</button>`;
    }).join('');

    const accItems = state.engineAccounts?.[d.engine]?.items || [];
    const curAcc = d.account_id || 'default';
    const accountRowHtml = accItems.length
      ? `<div style="margin-top:7px;">
          <span class="field-label" style="display:block;margin-bottom:4px;font-size:12px;color:var(--ink-2);">运行账号（绑定指定账号分摊配额）</span>
          <div class="effort-pills">
            ${accItems.map((acc) => `<button type="button" class="mini-seg ${curAcc === acc.id ? 'is-active' : ''}" data-dots-account="${escapeHtml(acc.id)}">${escapeHtml(acc.name || acc.id)}</button>`).join('')}
          </div>
        </div>`
      : '';

    // 权限把关模式与 delegate 目标子代理胶囊
    const permChoices = [
      ['delegate', '主审转发把关（推荐，delegate）'],
      ['plan', '纯只读巡检（plan）'],
      ['auto', '低风险自动执行（auto）']
    ];
    const permPills = permChoices.map(([val, label]) => (
      `<button type="button" class="mini-seg ${d.permission_mode === val ? 'is-active' : ''}" data-dots-perm="${val}">${escapeHtml(label)}</button>`
    )).join('');

    const subChoices = [
      ['', '跟随默认'],
      ['agy', 'agy'],
      ['codex', 'codex'],
      ['claude', 'claude'],
      ['muse', 'muse']
    ];
    const subRowHtml = d.permission_mode === 'delegate'
      ? `<div style="margin-top:7px;">
          <span class="field-label" style="display:block;margin-bottom:4px;font-size:12px;color:var(--ink-2);">转发目标子代理（可选）</span>
          <div class="effort-pills">
            ${subChoices.map(([val, label]) => `<button type="button" class="mini-seg ${(d.default_subagent || '') === val ? 'is-active' : ''}" data-dots-sub="${val}">${escapeHtml(val ? `${cleanEngineTitle(val)} (${label})` : label)}</button>`).join('')}
          </div>
        </div>`
      : '';

    // 调度频率与常用快捷胶囊
    const schedKindPills = Object.entries(DOTS_SCHED_META).map(([k, meta]) => (
      `<button type="button" class="mini-seg ${schedKind === k ? 'is-active' : ''}" data-dots-sched="${k}">${escapeHtml(meta.label)}</button>`
    )).join('');
    const quickPills = schedMeta.quick.map((q) => (
      `<button type="button" class="mini-seg mono ${String(d.schedule_expr || '').trim() === q ? 'is-active' : ''}" data-dots-quick="${escapeHtml(q)}">${escapeHtml(q)}</button>`
    )).join('');

    // 提醒策略与会话策略二选一胶囊
    const notifyPills = [
      ['important', '仅异常或需确认时提醒（important）'],
      ['always', '每次完成均提醒（always）']
    ].map(([val, label]) => (
      `<button type="button" class="mini-seg ${(d.notify_policy || 'important') === val ? 'is-active' : ''}" data-dots-notify="${val}">${escapeHtml(label)}</button>`
    )).join('');

    const threadModePills = [
      ['reuse', '复用专属常驻会话（reuse）'],
      ['new_each', '每次新建会话（new_each）']
    ].map(([val, label]) => (
      `<button type="button" class="mini-seg ${(d.thread_mode || 'reuse') === val ? 'is-active' : ''}" data-dots-tmode="${val}">${escapeHtml(label)}</button>`
    )).join('');

    return `
      <form id="dotsTaskForm" class="custom-form-box dots-form-card" style="padding:14px;margin-bottom:12px;border:1px solid var(--line-strong);border-radius:14px;background:var(--surface-soft);display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <strong style="font-size:13.8px;">${d.id ? '编辑常驻主动任务' : '新建常驻主动任务'}</strong>
          <small style="color:var(--ink-3);font-size:11.8px;">高风险动作将自动拦截并转入待确认</small>
        </div>
        <div>
          <label class="field-label" for="dotsTitleInp" style="display:block;margin-bottom:4px;font-size:12.2px;color:var(--ink-2);">任务名称</label>
          <input id="dotsTitleInp" class="clean-input" style="font-size:16px;" maxlength="80" required placeholder="例如：四机节点与服务巡检" value="${escapeHtml(d.title || '')}" autocomplete="off">
        </div>
        <div>
          <label class="field-label" for="dotsGoalInp" style="display:block;margin-bottom:4px;font-size:12.2px;color:var(--ink-2);">持续目标与检查指令</label>
          <textarea id="dotsGoalInp" class="clean-input" rows="3" style="font-size:16px;height:auto;padding:10px 12px;line-height:1.55;" required placeholder="说明要持续盯住什么、什么情况静默通过、什么情况提醒或提请人工确认…">${escapeHtml(d.goal_prompt || '')}</textarea>
        </div>
        <div>
          <span class="field-label" style="display:block;margin-bottom:5px;font-size:12.2px;color:var(--ink-2);">调度频率</span>
          <div class="effort-pills" style="margin-bottom:7px;">${schedKindPills}</div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            <input id="dotsSchedExprInp" class="clean-input mono" style="font-size:16px;" required placeholder="${escapeHtml(schedMeta.placeholder)}" value="${escapeHtml(d.schedule_expr || '')}" autocomplete="off">
            <div class="effort-pills"><span style="font-size:11.5px;color:var(--ink-3);align-self:center;margin-right:2px;">快捷值：</span>${quickPills}</div>
          </div>
        </div>
        <div>
          <span class="field-label" style="display:block;margin-bottom:5px;font-size:12.2px;color:var(--ink-2);">执行工作区</span>
          <div class="effort-pills">${wsPills}</div>
        </div>
        <div>
          <span class="field-label" style="display:block;margin-bottom:5px;font-size:12.2px;color:var(--ink-2);">转发主引擎与指定账号</span>
          <div class="effort-pills">${enginePills}</div>
          ${accountRowHtml}
        </div>
        <div>
          <span class="field-label" style="display:block;margin-bottom:5px;font-size:12.2px;color:var(--ink-2);">把关模式与子代理</span>
          <div class="effort-pills">${permPills}</div>
          ${subRowHtml}
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:10px;">
          <div>
            <span class="field-label" style="display:block;margin-bottom:5px;font-size:12.2px;color:var(--ink-2);">提醒策略</span>
            <div class="effort-pills">${notifyPills}</div>
          </div>
          <div>
            <span class="field-label" style="display:block;margin-bottom:5px;font-size:12.2px;color:var(--ink-2);">会话策略</span>
            <div class="effort-pills">${threadModePills}</div>
          </div>
        </div>
        <div class="quota-actions" style="display:flex;justify-content:flex-end;gap:8px;margin-top:2px;">
          <button type="button" class="soft-btn" data-dots-action="cancel-form">取消</button>
          <button type="submit" class="solid-btn">${d.id ? '保存并启用' : '保存并启用'}</button>
        </div>
      </form>
    `;
  }

  // 渲染单条任务的展开历史运行记录明细
  function renderDotsRunsHtml(taskId) {
    const entry = state.dotsRunsMap?.[taskId];
    if (!entry || !entry.open) return '';
    if (entry.loading && !(entry.items && entry.items.length)) {
      return '<div class="dots-runs-box" style="margin-top:10px;padding:10px 12px;border-radius:10px;background:var(--surface);border:1px solid var(--line);font-size:12px;color:var(--ink-3);">正在加载最近运行记录…</div>';
    }
    const runs = Array.isArray(entry.items) ? entry.items : [];
    if (!runs.length) {
      return '<div class="dots-runs-box" style="margin-top:10px;padding:10px 12px;border-radius:10px;background:var(--surface);border:1px solid var(--line);font-size:12px;color:var(--ink-3);">暂无历史运行记录</div>';
    }
    const rowsHtml = runs.map((r) => {
      const vis = dotsStatusVisual(r, true);
      const trig = r.trigger_kind === 'manual' ? '手动触发' : '定时调度';
      const dur = Number(r.duration_ms) > 0 ? fmtDuration(r.duration_ms) : (r.status === 'running' ? '进行中' : '—');
      const started = Number(r.started_at) > 0 ? fmtFullTime(r.started_at) : '—';
      return `
        <div class="dots-run-row" style="padding:7px 0;border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:3px;">
          <div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;font-size:11.6px;">
            <span style="padding:1px 6px;border-radius:5px;font-size:10.8px;font-weight:600;${vis.badgeStyle}">${escapeHtml(vis.label)}</span>
            <span class="opt-tag">${escapeHtml(trig)}</span>
            <span class="mono" style="color:var(--ink-3);">${escapeHtml(started)} · 耗时 ${escapeHtml(dur)}</span>
          </div>
          <div style="font-size:12.2px;color:var(--ink-2);line-height:1.5;">${escapeHtml(r.summary || '正在运行中…')}</div>
        </div>
      `;
    }).join('');
    return `<div class="dots-runs-box" style="margin-top:10px;padding:8px 12px;border-radius:10px;background:var(--surface);border:1px solid var(--line);"><div style="font-size:11.5px;font-weight:600;color:var(--ink-3);margin-bottom:4px;">最近 ${runs.length} 条运行明细</div>${rowsHtml}</div>`;
  }

  // 渲染常驻任务卡片列表
  function renderDotsListHtml() {
    if (state.dotsLoading && !(state.dotsTasks && state.dotsTasks.length)) {
      return '<div class="inbox-empty">正在读取常驻主动任务…</div>';
    }
    const tasks = Array.isArray(state.dotsTasks) ? state.dotsTasks : [];
    if (!tasks.length) {
      return '<div class="inbox-empty">尚未配置常驻主动任务 · 可点击上方「一键模板」或「+ 新建常驻任务」快速开启后台巡检</div>';
    }
    const permTagMap = { delegate: '主审把关', plan: '只读巡检', auto: '自动执行' };
    return tasks.map((task) => {
      const tid = String(task.id || '');
      const vis = dotsStatusVisual(task, false);
      const schedLabel = formatDotsSchedule(task.schedule_kind, task.schedule_expr);
      const engAccLabel = formatDotsEngineAccount(task.engine, task.account_id);
      const permLabel = permTagMap[task.permission_mode] || task.permission_mode || '主审把关';
      const nextText = task.enabled
        ? (Number(task.next_run_at) > 0 ? fmtFullTime(task.next_run_at) : '等待排期')
        : '已暂停';
      const lastText = Number(task.last_run_at) > 0 ? fmtFullTime(task.last_run_at) : '尚未运行';
      const summaryText = String(task.last_summary || '').trim() || '尚未运行';
      const isBusyRun = task.last_status === 'running' || dotsRunNowBusy.has(tid);
      const runsOpen = Boolean(state.dotsRunsMap?.[tid]?.open);
      const confirmDel = state.dotsConfirmDeleteId === tid;

      return `
        <article class="dots-card ${vis.cls}" data-dots-id="${escapeHtml(tid)}" style="margin-bottom:10px;padding:12px 14px;border:1px solid var(--line);border-left:3.5px solid ${vis.border};border-radius:13px;background:var(--surface-soft);">
          <div class="inbox-card-head" style="justify-content:space-between;align-items:flex-start;">
            <div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:0;">
              <small style="padding:1.5px 7px;border-radius:6px;font-size:11px;font-weight:600;${vis.badgeStyle}">${escapeHtml(vis.label)}</small>
              <strong style="font-size:13.8px;font-weight:620;color:var(--ink);">${escapeHtml(task.title || '未命名常驻任务')}</strong>
              <span class="opt-tag mono">${escapeHtml(schedLabel)}</span>
              <span class="opt-tag">${escapeHtml(engAccLabel)}</span>
              <span class="opt-tag">${escapeHtml(permLabel)}${task.permission_mode === 'delegate' && task.default_subagent ? ' → ' + escapeHtml(task.default_subagent) : ''}</span>
            </div>
          </div>
          <p class="inbox-excerpt" style="margin:7px 0 5px !important;">${escapeHtml(summaryText)}</p>
          <p class="inbox-meta mono" style="margin:0 0 10px !important;">下次触发：${escapeHtml(nextText)} · 上次运行：${escapeHtml(lastText)} · 累计 ${Number(task.run_count || 0)} 次 · ${escapeHtml(workspaceLabelForPath(task.workspace_dir))}</p>
          <div class="inbox-tools inbox-card-actions" style="display:flex;flex-wrap:wrap;gap:6px;">
            <button type="button" class="soft-btn is-sm" data-dots-action="toggle" aria-pressed="${Boolean(task.enabled)}">${task.enabled ? '暂停' : '启用'}</button>
            <button type="button" class="soft-btn is-sm" data-dots-action="run-now" ${isBusyRun ? 'disabled' : ''}>${isBusyRun ? '运行中…' : '▶ 立即运行'}</button>
            ${task.bound_thread_id ? '<button type="button" class="soft-btn is-sm" data-dots-action="open-thread">查看对话</button>' : ''}
            <button type="button" class="soft-btn is-sm" data-dots-action="runs" aria-expanded="${runsOpen}">${runsOpen ? '收起记录' : '运行记录'}</button>
            <button type="button" class="soft-btn is-sm" data-dots-action="edit">编辑</button>
            ${confirmDel
              ? '<button type="button" class="soft-btn is-sm is-danger" style="color:var(--err);border-color:color-mix(in srgb,var(--err) 45%,transparent);" data-dots-action="confirm-delete">确认删除</button><button type="button" class="soft-btn is-sm" data-dots-action="cancel-delete">取消</button>'
              : '<button type="button" class="soft-btn is-sm" data-dots-action="delete">删除</button>'}
          </div>
          ${renderDotsRunsHtml(tid)}
        </article>
      `;
    }).join('');
  }

  // 绘制常驻主动任务面板；当用户正在表单输入框打字时仅局部刷新头部与列表，保护输入焦点与法输入态
  function paintDotsPanel(forceForm = false) {
    const dotsCnt = typeof document !== 'undefined' && document.querySelector ? document.querySelector('#dotsTabCnt') : null;
    if (dotsCnt) dotsCnt.textContent = String(Number(state.dotsSummary?.enabled || 0));
    const panel = typeof document !== 'undefined' && document.querySelector ? document.querySelector('#dotsPanel') : null;
    if (!panel || $('sheetOverlay')?.hidden) return;
    syncDotsDraftInputs();

    let headSlot = panel.querySelector?.('[data-dots-head]');
    let formSlot = panel.querySelector?.('[data-dots-form-slot]');
    let listSlot = panel.querySelector?.('[data-dots-list]');
    if (!headSlot || !formSlot || !listSlot) {
      panel.innerHTML = '<div data-dots-head></div><div data-dots-form-slot></div><div data-dots-list></div>';
      headSlot = panel.querySelector('[data-dots-head]');
      formSlot = panel.querySelector('[data-dots-form-slot]');
      listSlot = panel.querySelector('[data-dots-list]');
    }

    headSlot.innerHTML = renderDotsHeaderHtml();
    const activeInForm = Boolean(!forceForm && state.dotsFormOpen && formSlot.querySelector('#dotsTaskForm') && formSlot.contains(document.activeElement));
    if (!activeInForm) {
      formSlot.innerHTML = renderDotsFormHtml();
    }
    listSlot.innerHTML = renderDotsListHtml();
  }

  // 拉取常驻任务列表及统计摘要（并在静默刷新时同步已展开的运行记录）
  async function loadDotsTasks(silent = false) {
    const seq = ++dotsLoadSeq;
    if (!silent && !(state.dotsTasks && state.dotsTasks.length)) {
      state.dotsLoading = true;
      paintDotsPanel(false);
    }
    try {
      const res = await apiFetch('/api/dots', { silent: Boolean(silent) });
      if (seq !== dotsLoadSeq) return;
      state.dotsTasks = Array.isArray(res.tasks) ? res.tasks : [];
      if (res.summary) state.dotsSummary = res.summary;
      state.dotsLoading = false;
      paintDotsPanel(false);
      if (typeof refreshOverview === 'function') refreshOverview();
      // 若有已展开运行记录的任务，在后台同步更新其最新 10 条记录
      for (const t of state.dotsTasks) {
        if (state.dotsRunsMap?.[t.id]?.open) {
          void refreshDotsTaskRuns(t.id, true);
        }
      }
    } catch (err) {
      if (seq !== dotsLoadSeq) return;
      state.dotsLoading = false;
      paintDotsPanel(false);
      if (!silent) showToast('读取常驻任务失败：' + (err.message || '请检查连接'));
    }
  }

  // 拉取指定常驻任务最近 10 条运行记录
  async function refreshDotsTaskRuns(taskId, silent = false) {
    try {
      const res = await apiFetch(`/api/dots/${encodeURIComponent(taskId)}/runs?limit=10`, { silent: Boolean(silent) });
      if (!state.dotsRunsMap[taskId]?.open) return;
      state.dotsRunsMap[taskId] = {
        open: true,
        loading: false,
        items: Array.isArray(res.runs) ? res.runs : []
      };
      paintDotsPanel(false);
    } catch (err) {
      if (state.dotsRunsMap[taskId]) state.dotsRunsMap[taskId].loading = false;
      paintDotsPanel(false);
      if (!silent) showToast('加载运行记录失败：' + (err.message || '请检查连接'));
    }
  }

  // 提交保存新建或编辑中的常驻主动任务
  async function saveDotsDraft() {
    if (dotsSaving || !state.dotsDraft) return;
    syncDotsDraftInputs();
    const d = state.dotsDraft;
    const title = String(d.title || '').trim();
    const goal = String(d.goal_prompt || '').trim();
    const expr = String(d.schedule_expr || '').trim();
    if (!title) {
      showToast('请填写任务名称');
      document.querySelector?.('#dotsTitleInp')?.focus?.();
      return;
    }
    if (!goal) {
      showToast('请填写持续目标与检查指令');
      document.querySelector?.('#dotsGoalInp')?.focus?.();
      return;
    }
    if (!expr) {
      showToast('请填写调度频率表达式');
      document.querySelector?.('#dotsSchedExprInp')?.focus?.();
      return;
    }
    const payload = {
      title,
      goal_prompt: goal,
      workspace_dir: d.workspace_dir || state.workspaceDir || '',
      schedule_kind: d.schedule_kind || 'interval',
      schedule_expr: expr,
      engine: d.engine || 'agy',
      account_id: d.account_id || 'default',
      permission_mode: d.permission_mode || 'delegate',
      default_subagent: d.permission_mode === 'delegate' ? (d.default_subagent || '') : '',
      notify_policy: d.notify_policy || 'important',
      thread_mode: d.thread_mode || 'reuse',
      enabled: true
    };
    dotsSaving = true;
    try {
      const isEdit = Boolean(d.id);
      const url = isEdit ? `/api/dots/${encodeURIComponent(d.id)}` : '/api/dots';
      const res = await apiFetch(url, {
        method: isEdit ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      if (res.summary) state.dotsSummary = res.summary;
      state.dotsFormOpen = false;
      state.dotsDraft = null;
      await loadDotsTasks(true);
      showToast(isEdit ? '常驻任务已保存并启用' : '常驻任务已创建并启用');
    } catch (err) {
      showToast(err.message || '保存常驻任务失败');
    } finally {
      dotsSaving = false;
    }
  }

  // 打开常驻主动任务 (Dots) 管理页签（支持可选预填目标指令）
  function openDotsSheet(prefillGoal = '') {
    state.inboxSheetTab = 'dots';
    state.dotsConfirmDeleteId = '';
    const goalText = String(prefillGoal || '').trim();
    if (goalText) {
      state.dotsFormOpen = true;
      state.dotsDraft = createDotsDraft({ goal_prompt: goalText });
    }
    openSheet('待办与常驻任务', inboxDotsShellHtml('dots'), true);
    paintDotsPanel(true);
    void loadDotsTasks();
  }
  if (typeof window !== 'undefined') window.openDotsSheet = openDotsSheet;

  // 处理双页签切换与常驻任务面板内的全部胶囊和卡片点击动作
  async function handleDotsPanelClick(btn) {
    const ds = btn.dataset || {};
    if (ds.dotsPreset) {
      const preset = DOTS_PRESETS[ds.dotsPreset];
      if (!preset) return;
      syncDotsDraftInputs();
      state.dotsConfirmDeleteId = '';
      state.dotsFormOpen = true;
      state.dotsDraft = createDotsDraft(preset);
      paintDotsPanel(true);
      document.querySelector?.('#dotsTaskForm')?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    if (ds.dotsSched !== undefined) {
      syncDotsDraftInputs();
      if (!state.dotsDraft) state.dotsDraft = createDotsDraft();
      if (state.dotsDraft.schedule_kind !== ds.dotsSched) {
        state.dotsDraft.schedule_kind = ds.dotsSched;
        state.dotsDraft.schedule_expr = DOTS_SCHED_META[ds.dotsSched]?.defaultExpr || '60m';
      }
      paintDotsPanel(true);
      return;
    }
    if (ds.dotsQuick !== undefined) {
      syncDotsDraftInputs();
      if (!state.dotsDraft) state.dotsDraft = createDotsDraft();
      state.dotsDraft.schedule_expr = ds.dotsQuick;
      paintDotsPanel(true);
      return;
    }
    if (ds.dotsWs !== undefined) {
      syncDotsDraftInputs();
      if (!state.dotsDraft) state.dotsDraft = createDotsDraft();
      state.dotsDraft.workspace_dir = ds.dotsWs;
      paintDotsPanel(true);
      return;
    }
    if (ds.dotsEngine !== undefined) {
      syncDotsDraftInputs();
      if (!state.dotsDraft) state.dotsDraft = createDotsDraft();
      if (state.dotsDraft.engine !== ds.dotsEngine) {
        state.dotsDraft.engine = ds.dotsEngine;
        state.dotsDraft.account_id = engineGroup(ds.dotsEngine).active;
      }
      paintDotsPanel(true);
      return;
    }
    if (ds.dotsAccount !== undefined) {
      syncDotsDraftInputs();
      if (!state.dotsDraft) state.dotsDraft = createDotsDraft();
      state.dotsDraft.account_id = ds.dotsAccount;
      paintDotsPanel(true);
      return;
    }
    if (ds.dotsPerm !== undefined) {
      syncDotsDraftInputs();
      if (!state.dotsDraft) state.dotsDraft = createDotsDraft();
      state.dotsDraft.permission_mode = ds.dotsPerm;
      paintDotsPanel(true);
      return;
    }
    if (ds.dotsSub !== undefined) {
      syncDotsDraftInputs();
      if (!state.dotsDraft) state.dotsDraft = createDotsDraft();
      state.dotsDraft.default_subagent = ds.dotsSub;
      paintDotsPanel(true);
      return;
    }
    if (ds.dotsNotify !== undefined) {
      syncDotsDraftInputs();
      if (!state.dotsDraft) state.dotsDraft = createDotsDraft();
      state.dotsDraft.notify_policy = ds.dotsNotify;
      paintDotsPanel(true);
      return;
    }
    if (ds.dotsTmode !== undefined) {
      syncDotsDraftInputs();
      if (!state.dotsDraft) state.dotsDraft = createDotsDraft();
      state.dotsDraft.thread_mode = ds.dotsTmode;
      paintDotsPanel(true);
      return;
    }

    const act = ds.dotsAction;
    if (!act) return;
    if (act === 'refresh') {
      await loadDotsTasks(false);
      showToast('已刷新常驻任务状态');
      return;
    }
    if (act === 'new') {
      state.dotsConfirmDeleteId = '';
      state.dotsFormOpen = true;
      state.dotsDraft = createDotsDraft();
      paintDotsPanel(true);
      document.querySelector?.('#dotsTitleInp')?.focus?.();
      return;
    }
    if (act === 'cancel-form') {
      state.dotsFormOpen = false;
      state.dotsDraft = null;
      paintDotsPanel(true);
      return;
    }

    const card = btn.closest?.('[data-dots-id]');
    const taskId = card?.dataset?.dotsId;
    if (!taskId) return;
    const task = (state.dotsTasks || []).find((t) => String(t.id) === String(taskId));

    if (act === 'toggle') {
      if (!task) return;
      const nextEnabled = !task.enabled;
      const res = await apiFetch(`/api/dots/${encodeURIComponent(taskId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: nextEnabled })
      });
      if (res.task) Object.assign(task, res.task);
      if (res.summary) state.dotsSummary = res.summary;
      paintDotsPanel(false);
      if (typeof refreshOverview === 'function') refreshOverview();
      showToast(nextEnabled ? '常驻任务已启用' : '常驻任务已暂停');
      return;
    }
    if (act === 'run-now') {
      if (dotsRunNowBusy.has(taskId)) return;
      dotsRunNowBusy.add(taskId);
      paintDotsPanel(false);
      try {
        const res = await apiFetch(`/api/dots/${encodeURIComponent(taskId)}/run-now`, {
          method: 'POST',
          body: '{}'
        });
        if (task && res.task) Object.assign(task, res.task);
        if (res.summary) state.dotsSummary = res.summary;
        showToast('已启动后台巡检');
        await loadDotsTasks(true);
      } finally {
        dotsRunNowBusy.delete(taskId);
        paintDotsPanel(false);
      }
      return;
    }
    if (act === 'open-thread') {
      if (task?.bound_thread_id) {
        await openInboxThread(task.bound_thread_id);
      }
      return;
    }
    if (act === 'runs') {
      const cur = state.dotsRunsMap[taskId];
      if (cur?.open) {
        cur.open = false;
        paintDotsPanel(false);
      } else {
        state.dotsRunsMap[taskId] = { open: true, loading: true, items: cur?.items || [] };
        paintDotsPanel(false);
        await refreshDotsTaskRuns(taskId, false);
      }
      return;
    }
    if (act === 'edit') {
      if (!task) return;
      state.dotsConfirmDeleteId = '';
      state.dotsFormOpen = true;
      state.dotsDraft = createDotsDraft({
        id: task.id,
        title: task.title || '',
        goal_prompt: task.goal_prompt || '',
        schedule_kind: task.schedule_kind || 'interval',
        schedule_expr: task.schedule_expr || '60m',
        workspace_dir: task.workspace_dir || state.workspaceDir || '',
        engine: task.engine || 'agy',
        account_id: task.account_id || 'default',
        permission_mode: task.permission_mode || 'delegate',
        default_subagent: task.default_subagent || '',
        notify_policy: task.notify_policy || 'important',
        thread_mode: task.thread_mode || 'reuse'
      });
      paintDotsPanel(true);
      document.querySelector?.('#dotsTaskForm')?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    if (act === 'delete') {
      state.dotsConfirmDeleteId = taskId;
      paintDotsPanel(false);
      return;
    }
    if (act === 'cancel-delete') {
      state.dotsConfirmDeleteId = '';
      paintDotsPanel(false);
      return;
    }
    if (act === 'confirm-delete') {
      const res = await apiFetch(`/api/dots/${encodeURIComponent(taskId)}`, { method: 'DELETE' });
      state.dotsConfirmDeleteId = '';
      delete state.dotsRunsMap[taskId];
      if (state.dotsDraft?.id === taskId) {
        state.dotsFormOpen = false;
        state.dotsDraft = null;
      }
      if (res.summary) state.dotsSummary = res.summary;
      await loadDotsTasks(true);
      showToast('已删除常驻任务');
    }
  }

  function bindInbox(){
    $('topInboxBtn').onclick=()=>{state.inboxSheetTab='inbox';inboxFilter='all';openSheet('待办与常驻任务',inboxDotsShellHtml('inbox'),true);paintInbox();refreshInbox();};
    for (const [key, isActive] of [['running', () => runningOnly], ['inbox', () => inboxOnly], ['done', () => doneOnly]]) {
      const button = $(key + 'OnlyBtn');
      if (!button) continue;
      button.onclick = () => {
        if (key === 'inbox' && state.sideScope === 'pc') return;
        const next = isActive() ? '' : key;
        runningOnly = next === 'running';
        inboxOnly = next === 'inbox';
        doneOnly = next === 'done';
        resetQuickFilterRows();
        renderThreads();
      };
    }
    $('sheetBody').addEventListener('submit', async event => {
      if (event.target?.id !== 'dotsTaskForm') return;
      event.preventDefault();
      await saveDotsDraft();
    });
    $('sheetBody').addEventListener('click',async event=>{
      const tabBtn=event.target.closest?.('[data-inbox-tab]');
      if(tabBtn?.dataset?.inboxTab){
        const nextTab=tabBtn.dataset.inboxTab==='dots'?'dots':'inbox';
        state.inboxSheetTab=nextTab;
        const body=$('sheetBody');
        if(body?.querySelectorAll)body.querySelectorAll('[data-inbox-tab]').forEach(b=>b.classList.toggle('is-active',b.dataset.inboxTab===nextTab));
        const inboxEl=$('inboxPanel'),dotsEl=$('dotsPanel');
        if(inboxEl)inboxEl.hidden=nextTab==='dots';
        if(dotsEl)dotsEl.hidden=nextTab==='inbox';
        if(nextTab==='inbox'){paintInbox();void refreshInbox();}
        else{paintDotsPanel(true);void loadDotsTasks();}
        return;
      }
      const dotsBtn=event.target.closest?.('#dotsPanel button');
      const d=dotsBtn?.dataset;
      if(d&&(d.dotsAction||d.dotsPreset||d.dotsSched!==undefined||d.dotsQuick!==undefined||d.dotsWs!==undefined||d.dotsEngine!==undefined||d.dotsAccount!==undefined||d.dotsPerm!==undefined||d.dotsSub!==undefined||d.dotsNotify!==undefined||d.dotsTmode!==undefined)){
        try{await handleDotsPanelClick(dotsBtn);}catch(err){showToast(err.message||'操作失败');}
        return;
      }
      const btn=event.target.closest('#inboxPanel button');if(!btn)return;
      try{if(btn.dataset.inboxFilter){inboxFilter=btn.dataset.inboxFilter;paintInbox();return;}
        const action=btn.dataset.inboxAction;if(action==='notify'){await toggleInboxNotify();return;}
        if(action==='popup'){saveUiPrefs({task_popup_notify:!state.uiPrefs.task_popup_notify});paintInbox();return;}
        const items=inboxItems();if(action==='all'){await ackInbox(items);return;}
        const item=items.find(row=>row.thread_id===btn.closest('[data-inbox-id]')?.dataset.inboxId);if(item)await runInboxAction(item,action);
      }catch(err){showToast(err.message);}
    });
  }
  function connectEventsWs() {
    if(typeof WebSocket==='undefined'||state.eventsWs)return;
    const socket=new WebSocket(`${location.protocol==='https:'?'wss:':'ws:'}//${location.host}/ws/events${state.threadsVersion?'?known_version='+encodeURIComponent(state.threadsVersion):''}`);
    state.eventsWs=socket;
    let ping;
    socket.onopen=()=>{ping=setInterval(()=>{if(socket.readyState===WebSocket.OPEN)socket.send('ping');},25000);};
    socket.onmessage=event=>{let msg;try{msg=JSON.parse(event.data);}catch{return;}eventsDelay=1000;applyThreadEvent(msg);};
    socket.onclose=()=>{clearInterval(ping);state.eventsWs=null;setTimeout(connectEventsWs,eventsDelay);eventsDelay=Math.min(eventsDelay*2,30000);};
  }
  function runText(key,start) {
    const progress=state.liveProgress.get(key);
    const phase=({thinking:'思考中',tools:'工具执行中',answer:'回复中',connecting:'连接中'})[progress?.phase]||'运行中';
    return phase+' · '+fmtDuration(Date.now()-(progress?.startedAtMs||start||Date.now()))+(progress?.tokens?' · ≈ '+fmtTokens(progress.tokens)+' tok':'');
  }
  function updateClock(clock){clock.textContent=runText(clock.dataset.runClock,Number(clock.dataset.start));}
  let liveTickerStarted=false;
  function startLiveTicker(){
    if(liveTickerStarted)return;
    liveTickerStarted=true;
    let ticker=null;
    function tick(){
      const hasCompact = Boolean(state.compactingThreads?.size);
      if(!visiblePage()||!(hasCompact||state.threads.some(item=>item.running)||state.pcSessions.some(item=>item.running)||state.messages.some(item=>item.status==='streaming')))return;
      if (typeof tickOverviewClock === 'function') tickOverviewClock();
      for(const clock of document.querySelectorAll('[data-run-clock]'))updateClock(clock);
      for(const timer of document.querySelectorAll('[data-msg-live-elapsed]')){
        const article=timer.closest('[data-msg-idx]'),msg=state.messages[Number(article.dataset.msgIdx)];
        const elapsed=fmtDuration(msg?.created_at?Date.now()-msg.created_at*1000:performance.now()-(cards.get(msg?.id)?.since??performance.now()));
        timer.textContent=elapsed;const wait=article.querySelector('.pulse-wait time');if(wait)wait.textContent=elapsed;
      }
      if (hasCompact) {
        const meta = state.compactingThreads.get(state.activeThreadId);
        if (meta) for (const el of document.querySelectorAll('[data-compact-clock]')) el.textContent = compactElapsed(meta);
      }
    }
    function syncTicker(){
      if(!visiblePage()){
        clearInterval(ticker);
        ticker=null;
      }else if(ticker===null){
        tick();
        ticker=setInterval(tick,1000);
      }
    }
    document.addEventListener('visibilitychange',syncTicker);
    syncTicker();
  }
  const unreadOf=(item,pc)=>pc?(state.pcUnreadDone.get(item.id)||0):Number(item.unread_done||0);
  function rowState(item,pc=false){
    const unread=unreadOf(item,pc);
    if(item.running)return '<span class="thread-state-ic is-running" title="正在运行"><i class="spin-ring"></i></span>';
    if(unread===1)return '<span class="thread-state-ic is-done-unread" title="后台运行已完成（点击查看后消失）">✓</span>';
    if(unread===2)return '<span class="thread-state-ic is-err-unread" title="运行异常待查看">!</span>';
    return '';
  }
  function rowTime(item,pc=false){
    const done=!item.running&&positive(item.last_done_at),ts=done||item.updated_at||item.source_updated_at||item.created_at;
    if(!ts)return '';
    // 常显简短时间，悬停时换成完成时间（当天只给时分，非当天补日期）。
    return `<time class="thread-time" title="${done?'完成于':'更新于'} ${fmtFullTime(ts)}">${fmtShortTime(ts)}</time>${done?`<time class="thread-done-hover" title="完成于 ${fmtFullTime(ts)}">${fmtDoneClock(ts)}</time>`:''}`;
  }
  function rowSub(item,pc=false){
    if(!pc&&(item.compacting||state.compactingThreads.has(item.id)))return '<div class="thread-row-sub"><span class="run-live-pill">压缩中</span></div>';
    const unread=unreadOf(item,pc),key=quickFilterKey(item,pc);
    const start=positive(item.last_started_at||item.source_updated_at||item.updated_at)*1000||Date.now();
    const duration=item.last_duration_ms?' · '+fmtDuration(item.last_duration_ms):'';
    const pill=item.running?`<span class="run-live-pill" data-run-clock="${escapeHtml(key)}" data-start="${start}">${runText(key,start)}</span>`:unread?`<span class="${unread===1?'done':'err'}-unread-pill">${unread===1?'已完成':'执行异常'}${duration}</span>`:'';
    const finished=!item.running&&positive(item.last_done_at)&&unread!==2&&(!item.last_status||item.last_status==='done');
    const retainedStatus = runningOnly && runningViewOrder.get(key) === false && isUnsuccessful(item)
      ? `<span class="err-unread-pill">${item.last_status === 'cancelled' ? '已取消' : '中断'}${duration}</span>` : '';
    const label=finished?`<span class="${unread?'done-unread-pill':'row-finished'}">完成 ${fmtFullTime(item.last_done_at).slice(11,16)}${duration}</span>`:pill||retainedStatus||(!item.running?duration.slice(3):'');
    return `<div class="thread-row-sub mono">${label}${!item.running&&item.total_tokens?`<span>${fmtTokens(item.total_tokens)}</span>`:''}</div>`;
  }
  function normFolderKey(key) {
    const path = String(key || '').trim();
    return path.startsWith('pc:') ? 'pc:' + normWsPath(path.slice(3)) : normWsPath(path);
  }
  function threadFolderKey(item, pc = false) {
    if (pc) return normFolderKey('pc:' + (item.workspace_dir || item.host_id || 'pc'));
    return normWsPath(item.workspace_dir || state.workspaces[0]?.path);
  }
  function isThreadRunning(item, pc = false) {
    return pc ? Boolean(item && item.running) : Boolean(item && (item.running || item.compacting || state.compactingThreads?.has(item.id)));
  }
  const quickFilterKey = (item, pc) => (pc ? 'pc:' : '') + item.id;
  const isUnsuccessful = item => ['error', 'interrupted', 'failed', 'cancelled'].includes(item.last_status);
  function isCloudThreadDone(t) {
    return !isThreadRunning(t, false) && !inboxSideBadge(t) && !isUnsuccessful(t) && Number(t.unread_done) !== 2 &&
      (positive(t.last_done_at) || t.last_status === 'done' || Number(t.unread_done) === 1);
  }
  function isPcSessionDone(s) {
    const unread = unreadOf(s, true);
    return !isThreadRunning(s, true) && !isUnsuccessful(s) && unread !== 2 &&
      (unread === 1 || s.last_status === 'done' || positive(s.last_done_at) || Number(s.message_count || 0) > 0);
  }
  function rememberDoneRead(item, pc = false) {
    if (!item || unreadOf(item, pc) !== 1 || !(pc ? isPcSessionDone(item) : isCloudThreadDone(item))) return;
    // 旧数据可能只靠未读标记表明已完成；清除前保留完成事实。
    if (!positive(item.last_done_at) && item.last_status !== 'done' && !(pc && Number(item.message_count || 0) > 0)) {
      if (!pc && positive(item.updated_at)) item.last_done_at = positive(item.updated_at);
      else item.last_status = 'done';
    }
    if ((doneOnly || effectiveSidebarGroupBy() === 'status') && quickFilterScope === state.sideScope && (state.sideScope === 'pc') === pc) {
      doneReadInView.add(quickFilterKey(item, pc));
    }
  }
  function sortDoneItems(items, pc = false) {
    // 本次浏览中读过的行不因角标消失跳位，下次打开筛选时重新排序。
    const priority = item => Number(unreadOf(item, pc) === 1 || doneReadInView.has(quickFilterKey(item, pc)));
    const time = item => Number(item.last_done_at || (pc && item.source_updated_at) || item.updated_at || 0);
    return items.sort((a, b) => priority(b) - priority(a) || time(b) - time(a));
  }
  function runningFilterItems(items, pc = false) {
    // 在事件合并后对照上一帧：真为运行中，假为刚结束。更新值不改变原有行序。
    const latest = new Map();
    for (const item of items) {
      const key = quickFilterKey(item, pc);
      if (isThreadRunning(item, pc)) runningViewOrder.set(key, true);
      else if (runningViewOrder.get(key) === true) runningViewOrder.set(key, false);
      if (runningViewOrder.has(key)) latest.set(key, item);
    }
    const rows = [];
    for (const key of runningViewOrder.keys()) {
      if (latest.has(key)) rows.push(latest.get(key));
      else runningViewOrder.delete(key);
    }
    return rows;
  }
  function folderRunBadge(items, pc) {
    let running = 0, compacting = 0;
    for (const item of items) {
      if (!pc && (item.compacting || state.compactingThreads.has(item.id))) compacting++;
      else if (item.running) running++;
    }
    const total = running + compacting;
    if (!total) return '';
    const title = [running && `${running} 个对话正在运行`, compacting && `${compacting} 个对话正在压缩`].filter(Boolean).join('，');
    const label = running ? '运行中' : '压缩中';
    return `<span class="folder-run-badge" title="${title}"><i class="spin-ring" aria-hidden="true"></i>${label}${total > 1 ? ' ' + total : ''}</span>`;
  }
  function folderBadges(items, pc = false, runBadge = folderRunBadge(items, pc)) {
    const count=items.filter(item=>!item.running&&unreadOf(item,pc)).length;
    return runBadge + (count ? `<span class="folder-unread-badge mono">✓ ${count}</span>` : '');
  }
  function folderGroupClasses(collapsed, active, runBadge) {
    return ['folder-group', collapsed && 'is-collapsed', collapsed && active && 'has-active', runBadge && 'has-running'].filter(Boolean).join(' ');
  }
  const archivedOnly = () => state.sideScope !== 'pc' && state.uiPrefs.sidebar_archived_only === true;
  const archivedIds = () => new Set(state.uiPrefs.archived_threads || []);
  const isThreadArchived = id => (state.uiPrefs.archived_threads || []).includes(id);
  function visibleCloudThreads() {
    const ids = archivedIds(), only = archivedOnly();
    return state.threads.filter(t => ids.has(t.id) === only);
  }
  function toggleThreadArchive(id) {
    const ids = archivedIds(), wasArchived = ids.delete(id);
    if (!wasArchived && (id.length > 64 || ids.size >= 300)) {
      showToast('归档数量已达上限，请先取消部分归档');
      return;
    }
    if (!wasArchived) { ids.add(id); dismissTaskPopups('cloud', id); }
    saveUiPrefs({archived_threads:[...ids]});
    nativeHaptic();
    renderThreads();
    showToast(wasArchived ? '已取消归档' : '已归档');
  }
  const sidebarUpdated = (item, pc) => Number((pc && item.source_updated_at) || item.updated_at || 0);
  function sortedSidebarItems(items, pc = false) {
    const mode = effectiveSidebarSortBy();
    const manual = new Map((state.uiPrefs.sidebar_manual_order || []).map((id, i) => [id, i]));
    const date = item => mode === 'created' ? Number(item.created_at || sidebarUpdated(item, pc)) : sidebarUpdated(item, pc);
    const rank = item => manual.get(quickFilterKey(item, pc)) ?? -1;
    return [...items].sort((a, b) => (pc ? 0 : Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))) ||
      (mode === 'manual' ? rank(a) - rank(b) : 0) || date(b) - date(a));
  }
  function sidebarMovePlan(id, delta) {
    // 运行中及已完成快捷视图保留自己的实时顺序，不在这些视图里调序。
    if (runningOnly || doneOnly) return null;
    const box = $('threadList'), row = box.querySelector?.(`[data-tid="${CSS.escape(id)}"]`);
    const container = row?.closest?.('.folder-children') || box;
    if (!row) return null;
    const threads = new Map(state.threads.map(t => [t.id, t]));
    const candidates = [...container.querySelectorAll('[data-tid]')].map(el => threads.get(el.dataset.tid)).filter(Boolean);
    const ids = new Set(candidates.map(t => t.id));
    const parent = t => ids.has(t.parent_thread_id) ? t.parent_thread_id : null;
    const item = threads.get(id);
    const doneGroup = row.closest('.folder-group')?.querySelector('.folder-head')?.dataset.toggleFolder === 'status:done';
    const siblings = candidates.filter(t => parent(t) === parent(item) && Boolean(t.pinned) === Boolean(item.pinned) &&
      (!doneGroup || donePriority(t) === donePriority(item))).map(t => t.id);
    const i = siblings.indexOf(id), j = i + delta;
    if (i < 0 || j < 0 || j >= siblings.length || siblings.length > 200 || siblings.some(key => key.length > 160)) return null;
    [siblings[i], siblings[j]] = [siblings[j], siblings[i]];
    // 从更新时间/创建时间切换时，先保存当前可见顺序，再交换相邻项。
    const current = new Set(siblings);
    return sidebarIdList([...siblings, ...(state.uiPrefs.sidebar_manual_order || []).filter(key => !current.has(key))], 200, 160);
  }
  function moveSidebarThread(id, delta) {
    const order = sidebarMovePlan(id, delta);
    if (!order) return;
    saveUiPrefs({sidebar_sort_by:'manual',sidebar_manual_order:order});
    renderThreads();
    showToast(delta < 0 ? '已上移' : '已下移');
  }
  const envGroups = [['env:cloud_dir','云端常规目录'],['env:worktree','Worktree（分支工作树）'],['env:pc','本机会话']];
  const statusGroups = [['status:running','运行中'],['status:inbox','需处理'],['status:done','已完成'],['status:other','其他对话']];
  const worktreeRelative = path => /\/\.worktrees\/([^/]+)/.exec(path)?.[1] || '';
  function sidebarWorkspaceInfo(path, workspaces = state.workspaces) {
    const norm = normWsPath(path);
    const matches = workspaces.filter(w => {
      const wp = normWsPath(w.path);
      return wp === norm || (wp !== '/' && norm.startsWith(wp + '/'));
    }).sort((a, b) => b.path.length - a.path.length);
    const ws = matches[0];
    const worktreeName = worktreeRelative(norm), isWorktree = Boolean(ws?.is_worktree || worktreeName);
    if (ws?.repo_root) return {root:normWsPath(ws.repo_root),name:ws.repo_name || basenamePath(ws.repo_root),isWorktree};
    if (worktreeName) {
      const known = workspaces.filter(w => w.repo_root && !w.is_worktree && worktreeName.startsWith((w.repo_name || basenamePath(w.repo_root)) + '-'))
        .sort((a, b) => (b.repo_name || basenamePath(b.repo_root)).length - (a.repo_name || basenamePath(a.repo_root)).length)[0];
      if (known) return {root:normWsPath(known.repo_root),name:known.repo_name || basenamePath(known.repo_root),isWorktree};
      const guessed = /^(.+?)-.+-[a-f\d]{10}$/i.exec(worktreeName)?.[1] || worktreeName.split('-')[0];
      return {root:norm.split('/.worktrees/')[0] + '/' + guessed,name:guessed,isWorktree};
    }
    return {root:'',name:'未关联仓库',isWorktree};
  }
  function sidebarStatusKey(item, pc) {
    if (isThreadRunning(item, pc)) return 'status:running';
    if (!pc && item.last_status !== 'cancelled' && (inboxSideBadge(item) || Number(item.unread_done) === 2 || ['error','interrupted','failed'].includes(item.last_status))) return 'status:inbox';
    if (pc ? isPcSessionDone(item) : isCloudThreadDone(item)) return 'status:done';
    return 'status:other';
  }
  const donePriority = (item, pc = false) => Number(unreadOf(item, pc) === 1 || doneReadInView.has(quickFilterKey(item, pc)));
  // 文件夹默认只渲染最近 10 条，其余收成一行「展开更多」，避免老对话把侧栏撑得很长。
  const SIDEBAR_FOLDER_LIMIT = 10;
  const sidebarExpandedFolders = () => new Set((state.uiPrefs.sidebar_expanded_folders || []).map(normFolderKey));
  // 运行中、未读、置顶的会话始终保留在可见区，不会被截断藏起来。
  function sidebarPinnedRow(item, pc) {
    return Boolean(item.pinned) || isThreadRunning(item, pc) || Boolean(unreadOf(item, pc)) ||
      item.id === (pc ? state.activePcSessionId : state.activeThreadId);
  }
  function visibleFolderItems(items, key, pc = false) {
    if (items.length <= SIDEBAR_FOLDER_LIMIT || sidebarExpandedFolders().has(normFolderKey(key))) return {rows: items, hidden: 0};
    const rows = items.slice(0, SIDEBAR_FOLDER_LIMIT);
    for (const item of items.slice(SIDEBAR_FOLDER_LIMIT)) if (sidebarPinnedRow(item, pc)) rows.push(item);
    return {rows, hidden: items.length - rows.length};
  }
  function folderMoreRow(key, hidden) {
    return hidden > 0
      ? `<button type="button" class="folder-more-row" data-expand-folder="${escapeHtml(key)}">还有 ${hidden} 条 · 展开</button>`
      : '';
  }
  function toggleFolderExpand(key) {
    const expanded = sidebarExpandedFolders();
    const norm = normFolderKey(key);
    if (!expanded.delete(norm)) expanded.add(norm);
    // 只存浏览器本地，不同步到其他设备。
    saveUiPrefs({sidebar_expanded_folders: [...expanded]}, false);
    renderThreads();
  }
  let sidebarEnvFetchStarted = false;
  function maybeFetchSidebarEnv() {
    if (sidebarEnvFetchStarted || state.pcSessionsLoaded || archivedOnly() || state.sideScope === 'pc') return;
    sidebarEnvFetchStarted = true;
    void refreshPcSessions(false, true);
  }
  function renderSidebarGroup({key, label, path = label, items, pc = false, children}, collapsedSet) {
    const collapsed = collapsedSet.has(key);
    const active = items.some(item => item.id === (pc ? state.activePcSessionId : state.activeThreadId));
    const runBadge = folderRunBadge(items, pc);
    const {rows, hidden} = collapsed ? {rows: items, hidden: 0} : visibleFolderItems(items, key, pc);
    return `<div class="${folderGroupClasses(collapsed, active, runBadge)}">
      <div class="folder-head" data-toggle-folder="${escapeHtml(key)}" role="button" tabindex="0" aria-expanded="${!collapsed}" title="${escapeHtml(path)}">
        <span class="folder-caret">${ICONS.chevronDown}</span><span class="folder-ic">${ICONS.folder}</span><span class="folder-title">${escapeHtml(label)}</span>
        ${folderBadges(items, pc, runBadge)}<span class="folder-cnt mono">${items.length}</span>
      </div><div class="folder-children">${collapsed ? '' : children(rows) + folderMoreRow(key, hidden)}</div></div>`;
  }
  function renderPcSidebarRow(s, showWs = true) {
    const active = s.id === state.activePcSessionId ? 'is-active' : '';
    const wsShort = basenamePath(s.workspace_dir) || s.host_id;
    const title = cleanSessionTitle(s.title);
    return `<div class="thread-row is-pc-row ${active}" data-pcsid="${escapeHtml(s.id)}" role="button" tabindex="0" ${active ? 'aria-current="true"' : ''} title="${escapeHtml(s.workspace_dir || title)}">
      <div class="pc-row-top"><span class="pc-row-ic">${iconForEngine(s.engine)}</span>${rowState(s,true)}<span class="thread-row-title">${escapeHtml(title)}</span>${rowTime(s,true)}</div>
      ${rowSub(s,true)}<div class="pc-row-sub" hidden><span class="pc-row-ws mono">${escapeHtml(showWs ? wsShort : cleanEngineTitle(s.engine))}</span><span class="mono">${Number(s.message_count || 0)} 条</span></div>
    </div>`;
  }
  function statusSidebarHtml(items, pc, children, collapsedSet) {
    const buckets = new Map(statusGroups.map(([key]) => [key, []]));
    for (const item of items) buckets.get(sidebarStatusKey(item, pc)).push(item);
    return statusGroups.map(([key, label]) => {
      const rows = buckets.get(key);
      if (key === 'status:done') rows.sort((a, b) => (pc ? 0 : Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))) || donePriority(b, pc) - donePriority(a, pc));
      return rows.length ? renderSidebarGroup({key,label,items:rows,pc,children}, collapsedSet) : '';
    }).join('');
  }
  const sidebarEmpty = text => `<div style="padding:12px 10px;font-size:12.5px;color:var(--ink-3);">${text}</div>`;
  function placeSidebarNodes(container, nodes) {
    const kept = new Set(nodes);
    for (const child of [...container.children]) if (!kept.has(child)) child.remove();
    let next = container.firstElementChild;
    for (const node of nodes) {
      if (node === next) next = next.nextElementSibling;
      else if (container.moveBefore && node.isConnected) container.moveBefore(node, next);
      else container.insertBefore(node, next);
    }
  }
  function updateCloudSidebarRows(container, rendered, existingRows, changedRows) {
    const nodes = [...rendered.children].map(fresh => {
      const row = existingRows.get(fresh.dataset.tid);
      if (!row) return fresh;
      for (const name of ['is-active', 'branch-current']) row.classList.toggle(name, fresh.classList.contains(name));
      if (fresh.hasAttribute('aria-current')) row.setAttribute('aria-current', 'true');
      else row.removeAttribute('aria-current');
      row.style.marginInlineStart = fresh.style.marginInlineStart;
      if (changedRows.has(row.dataset.tid)) {
        row.title = fresh.title;
        if (row.innerHTML !== fresh.innerHTML) row.innerHTML = fresh.innerHTML;
      }
      return row;
    });
    placeSidebarNodes(container, nodes);
  }
  let prevSidebarGroup;
  function renderThreads(changedRows = null) {
    syncQuickFilters();
    paintInbox(false);
    refreshOverview();
    const box = $('threadList');
    syncPcStatusUI();
    const collapsedSet = new Set((state.uiPrefs.collapsed_folders || []).map(normFolderKey));
    const groupBy = effectiveSidebarGroupBy();
    const sameGroup = groupBy === prevSidebarGroup;
    if (!sameGroup && !doneOnly) doneReadInView.clear();
    prevSidebarGroup = groupBy;
    const isFlatMode = groupBy === 'none';

    if (state.sideScope === 'pc') {
      const q = (state.pcSearchQuery || '').trim().toLowerCase();
      const eng = (state.pcFilterEngine || '').trim().toLowerCase();
      const items = state.pcSessions || [];
      const filtered = (runningOnly ? runningFilterItems(items, true) : sortedSidebarItems(items, true)).filter((s) => {
        if (doneOnly && !isPcSessionDone(s)) return false;
        if (eng && String(s.engine || '').toLowerCase() !== eng) return false;
        if (q) {
          const hay = `${cleanSessionTitle(s.title, '')} ${s.workspace_dir || ''} ${s.last_preview || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      if (!filtered.length) {
        if (runningOnly) { box.innerHTML = runningEmpty; return; }
        if (doneOnly) { box.innerHTML = doneEmpty; return; }
        box.innerHTML = `<div style="padding:12px 10px;font-size:12.5px;color:var(--ink-3);">${(state.pcSessions || []).length ? '没有匹配的本机会话' : '等待本机守护同步会话（平时自动走只读模式 A）'}</div>`;
        return;
      }
      const renderRows = items => items.map(s => renderPcSidebarRow(s)).join('');
      if (isFlatMode || q || runningOnly || doneOnly) {
        if (doneOnly) sortDoneItems(filtered, true);
        box.innerHTML = renderRows(filtered);
        return;
      }
      if (groupBy === 'status') {
        box.innerHTML = statusSidebarHtml(filtered, true, renderRows, collapsedSet);
        return;
      }
      if (groupBy === 'env' || groupBy === 'repo') {
        const [key,label] = groupBy === 'env' ? envGroups[2] : ['repo:__non_repo__','未关联仓库'];
        box.innerHTML = renderSidebarGroup({key,label,items:filtered,pc:true,children:renderRows}, collapsedSet);
        return;
      }
      // 本机会话按文件夹分组（只显示有会话的文件夹）
      const pcGroups = new Map();
      for (const s of filtered) {
        const key = threadFolderKey(s, true);
        if (!pcGroups.has(key)) {
          pcGroups.set(key, {
            key,
            label: basenamePath(s.workspace_dir) || s.host_id || '未分类目录',
            fullPath: s.workspace_dir || s.host_id || '',
            items: []
          });
        }
        pcGroups.get(key).items.push(s);
      }
      box.innerHTML = Array.from(pcGroups.values()).map(g => renderSidebarGroup({key:g.key,label:g.label,
        path:g.fullPath,items:g.items,pc:true,children:items => items.map(s => renderPcSidebarRow(s,false)).join('')}, collapsedSet)).join('');
      return;
    }

    const cloudItems = sortedSidebarItems(visibleCloudThreads());
    const renderCloudRow = (t, depth=0) => {
      const active = t.id === state.activeThreadId ? 'is-active' : '';
      const prefix = (t.parent_thread_id?'⑂ ':'')+(t.pinned?ICONS.pin:'');
      const title = escapeHtml(cleanSessionTitle(t.title));
      const archiveLabel = isThreadArchived(t.id) ? '取消归档' : '归档';
      const dir = groupBy === 'repo' && !runningOnly && !inboxOnly && !doneOnly ? basenamePath(t.workspace_dir) : '';
      return `
        <div class="thread-row ${active} ${side?.thread.id===t.id?'branch-current':''}" style="margin-inline-start:${Math.min(depth,4)*10}px" data-tid="${escapeHtml(t.id)}" role="button" tabindex="0" ${active ? 'aria-current="true"' : ''} title="${title}">
          <div class="thread-row-top">${rowState(t)}${inboxSideBadge(t)}<span class="thread-row-title">${prefix}${title}</span>${t.queued_count > 0 ? `<span class="queue-badge">⏳${Number(t.queued_count)}</span>` : ''}${rowTime(t)}<span class="thread-actions">
          <button type="button" class="thread-del history-more" data-history-menu="${escapeHtml(t.id)}" aria-label="对话操作" title="对话操作">⋯</button><button type="button" class="thread-del" data-archive-tid="${escapeHtml(t.id)}" aria-label="${archiveLabel}" title="${archiveLabel}">${ICONS.archive}</button><button class="thread-del" data-pin="${escapeHtml(t.id)}" title="${t.pinned?'取消置顶':'置顶'}">${ICONS.pin}</button><button class="thread-del" data-name="${escapeHtml(t.id)}" title="重命名">${ICONS.edit}</button>
          <button type="button" class="thread-del" data-del-tid="${escapeHtml(t.id)}" title="删除">${ICONS.trash}</button></span></div>${dir ? `<span class="thread-repo-context" title="${escapeHtml(t.workspace_dir)}">${escapeHtml(dir)}</span>` : ''}${rowSub(t)}
        </div>
      `;
    };

    function cloudTree(items, keepOrder = false){
      if (keepOrder) {
        // 完成列表按未读和时间全局排序，分支仍保留缩进，不强制跟随父会话移动。
        const parents = new Map(items.map(t => [t.id, t.parent_thread_id]));
        return items.map(t => {
          let parent = t.parent_thread_id, depth = 0;
          while (parents.has(parent) && depth < 4) { depth++; parent = parents.get(parent); }
          return renderCloudRow(t, depth);
        }).join('');
      }
      const ids=new Set(items.map(t=>t.id)), children=new Map();
      for(const t of items){const key=ids.has(t.parent_thread_id)?t.parent_thread_id:null;
        if(!children.has(key))children.set(key,[]);children.get(key).push(t);}
      const rows=(key,depth)=>(children.get(key)||[]).map(t=>renderCloudRow(t,depth)+rows(t.id,depth+1)).join('');
      return rows(null,0);
    }
    const archivedEmpty = sidebarEmpty('暂无已归档会话');
    if (archivedOnly() && !cloudItems.length) { box.innerHTML = archivedEmpty; return; }
    if (inboxOnly) { box.innerHTML = cloudTree(cloudItems.filter(t => inboxSideBadge(t))) || sidebarEmpty('暂无需处理会话'); return; }
    if (runningOnly) { box.innerHTML = cloudTree(runningFilterItems(visibleCloudThreads())) || runningEmpty; return; }
    if (doneOnly) { box.innerHTML = cloudTree(sortDoneItems(cloudItems.filter(isCloudThreadDone)), true) || doneEmpty; return; }
    const incremental = changedRows && sameGroup && !archivedOnly();
    if (isFlatMode) {
      const html = cloudTree(cloudItems) || sidebarEmpty('发出首条指令后自动归档于此');
      if (incremental) {
        const template = document.createElement('template');
        template.innerHTML = html;
        const rows = new Map([...box.querySelectorAll('[data-tid]')].map(row => [row.dataset.tid, row]));
        updateCloudSidebarRows(box, template.content, rows, changedRows);
      } else box.innerHTML = html;
      return;
    }
    if (groupBy === 'status') {
      box.innerHTML = statusSidebarHtml(cloudItems, false, items => cloudTree(items, true), collapsedSet) || sidebarEmpty('暂无会话');
      return;
    }
    if (groupBy === 'env') {
      maybeFetchSidebarEnv();
      const dirs = new Map(envGroups.map(([key]) => [key, []]));
      for (const t of cloudItems) dirs.get(sidebarWorkspaceInfo(t.workspace_dir).isWorktree ? 'env:worktree' : 'env:cloud_dir').push(t);
      if (!archivedOnly()) dirs.set('env:pc', sortedSidebarItems(state.pcSessions || [], true));
      box.innerHTML = envGroups.map(([key,label]) => {
        const items = dirs.get(key), pc = key === 'env:pc';
        return items.length ? renderSidebarGroup({key,label,items,pc,children:pc ? rows => rows.map(s => renderPcSidebarRow(s)).join('') : cloudTree}, collapsedSet) : '';
      }).join('') || sidebarEmpty('暂无会话');
      return;
    }
    if (groupBy === 'repo') {
      const repos = new Map();
      for (const t of cloudItems) {
        const {root,name} = sidebarWorkspaceInfo(t.workspace_dir || state.workspaces[0]?.path);
        const key = 'repo:' + (root || '__non_repo__');
        if (!repos.has(key)) repos.set(key, {key,label:name,path:root || name,items:[],children:cloudTree});
        repos.get(key).items.push(t);
      }
      box.innerHTML = [...repos.values()].map(g => renderSidebarGroup(g, collapsedSet)).join('') || sidebarEmpty('暂无会话');
      return;
    }

    // 云端会话文件夹树：只显示已经有对话的文件夹 + 用户手动添加的文件夹
    const manualOrdered = archivedOnly() ? [] : (state.uiPrefs.sidebar_folders || []).map(normWsPath);
    const manualSet = new Set(manualOrdered);
    const groupsMap = new Map();

    for (const t of cloudItems) {
      const wp = threadFolderKey(t);
      if (!groupsMap.has(wp)) {
        groupsMap.set(wp, {
          path: t.workspace_dir || wp,
          normPath: wp,
          name: workspaceLabelForPath(wp),
          threads: [],
          latestTs: Number(t.updated_at || 0),
          isManual: manualSet.has(wp)
        });
      }
      const g = groupsMap.get(wp);
      g.threads.push(t);
      g.latestTs = Math.max(g.latestTs, Number(t.updated_at || 0));
    }

    // 合并用户手动添加但暂未产生对话的空文件夹
    for (let i = 0; i < manualOrdered.length; i++) {
      const mp = manualOrdered[i];
      if (!groupsMap.has(mp)) {
        const wsObj = (state.workspaces || []).find((w) => normWsPath(w.path) === mp);
        groupsMap.set(mp, {
          path: wsObj ? wsObj.path : mp,
          normPath: mp,
          name: workspaceLabelForPath(mp),
          threads: [],
          latestTs: 1e12 - i,
          isManual: true
        });
      }
    }

    const groups = Array.from(groupsMap.values()).sort((a, b) => {
      const priority=Number(b.threads.some(t=>t.pinned))-Number(a.threads.some(t=>t.pinned));if(priority)return priority;
      if (a.threads.length > 0 && b.threads.length === 0) return -1;
      if (a.threads.length === 0 && b.threads.length > 0) return 1;
      return b.latestTs - a.latestTs;
    });

    if (!groups.length) {
      box.innerHTML = `
        <div style="padding:12px 10px;font-size:12.5px;color:var(--ink-3);line-height:1.55;">
          发出首条消息后，会自动在对应文件夹下显示对话；也可点击右上 <strong>+ 文件夹</strong> 手动添加工作目录。
        </div>
      `;
      return;
    }

    const curNormWs = normWsPath(state.workspaceDir);
    const groupHtml = (g) => {
      const hasActive = g.threads.some((t) => t.id === state.activeThreadId);
      const isCurrentWs = g.normPath === curNormWs && !state.activeThreadId;
      const isCollapsed = collapsedSet.has(g.normPath);
      const runBadge = folderRunBadge(g.threads, false);
      const unpinBtn = (g.threads.length === 0 && g.isManual)
        ? `<button type="button" class="folder-mini-act is-remove" data-unpin-folder="${escapeHtml(g.normPath)}" title="从侧栏移除此空文件夹">✕</button>`
        : '';
      const {rows, hidden} = isCollapsed ? {rows: g.threads, hidden: 0} : visibleFolderItems(g.threads, g.normPath, false);
      const childrenHtml = g.threads.length
        ? (isCollapsed ? '' : cloudTree(rows) + folderMoreRow(g.normPath, hidden))
        : isCollapsed ? '' : `<button type="button" class="folder-empty-row" data-new-in-folder="${escapeHtml(g.path)}">+ 在此文件夹开启新对话</button>`;

      return `
        <div class="${folderGroupClasses(isCollapsed, hasActive, runBadge)}">
          <div class="folder-head ${isCurrentWs ? 'is-current-ws' : ''}" data-toggle-folder="${escapeHtml(g.normPath)}" role="button" tabindex="0" aria-expanded="${!isCollapsed}" title="${escapeHtml(g.path)}">
            <span class="folder-caret">${ICONS.chevronDown}</span>
            <span class="folder-ic">${ICONS.folder}</span>
            <span class="folder-title">${escapeHtml(g.name)}</span>
            ${folderBadges(g.threads, false, runBadge)}<span class="folder-cnt mono">${g.threads.length}</span>
            <button type="button" class="folder-mini-act" data-new-in-folder="${escapeHtml(g.path)}" title="在此文件夹新建对话">+</button>
            ${unpinBtn}
          </div>
          <div class="folder-children">
            ${childrenHtml}
          </div>
        </div>
      `;
    };
    if (!incremental) { box.innerHTML = groups.map(groupHtml).join(''); return; }

    // 只补齐受影响的文件夹，沿用现有会话行和统一的排序、折叠规则。
    const existingGroups = new Map([...box.querySelectorAll(':scope > .folder-group > .folder-head')]
      .map(head => [head.dataset.toggleFolder, head.parentElement]));
    const existingRows = new Map();
    const affected = new Set();
    for (const [key, group] of existingGroups) {
      if (group.matches('.has-active, :has(.thread-row.is-active, .folder-head.is-current-ws)')) affected.add(key);
      for (const row of group.querySelectorAll('[data-tid]')) {
        existingRows.set(row.dataset.tid, row);
        if (changedRows.has(row.dataset.tid)) affected.add(key);
      }
    }
    const template = document.createElement('template');
    const nodes = groups.map(g => {
      const group = existingGroups.get(g.normPath);
      if (group && !affected.has(g.normPath) && !g.threads.some(t => changedRows.has(t.id) || t.id === state.activeThreadId)) return group;
      template.innerHTML = groupHtml(g);
      const fresh = template.content.firstElementChild;
      if (!group) return template.content.removeChild(fresh);
      group.className = fresh.className;
      const head = group.firstElementChild;
      if (head.outerHTML !== fresh.firstElementChild.outerHTML) head.replaceWith(fresh.firstElementChild);
      updateCloudSidebarRows(group.lastElementChild, fresh.lastElementChild, existingRows, changedRows);
      return group;
    });
    placeSidebarNodes(box, nodes);
  }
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
  // 用量趋势、限额容量预测、账户用量与上下文明细。
  const usageMetrics = {tokens:'Tokens', cost:'费用', turns:'对话轮次'};
  function dayParts(day) {
    const input=positive(day.input_tokens), hits=positive(day.cached_tokens), output=positive(day.output_tokens);
    const cached=input ? Math.min(input,hits) : hits;
    const fresh=input||hits||output ? Math.max(0,input-cached) : positive(day.tokens);
    return [fresh,cached,output];
  }
  function dayValue(day,metric) {
    return metric==='tokens' ? positive(day.tokens ?? dayParts(day).reduce((sum,num)=>sum+num,0)) : positive(day[metric==='cost'?'cost_usd':'turns']);
  }
  function usageDelta(daily,metric) {
    if(daily.length<2)return '暂无对比数据';
    const before=dayValue(daily.at(-2),metric), now=dayValue(daily.at(-1),metric);
    if(now===before)return '较昨日持平';
    if(!before)return '昨日 0';
    return `较昨日 ${now>before?'+':''}${((now-before)/before*100).toFixed(1)}%`;
  }
  function dayCaption(day) {
    const [fresh,cached,output]=dayParts(day);
    return `${day.date ?? ''}：${fmtTokens(dayValue(day,'tokens'))} Tokens · 新增输入 ${fmtTokens(fresh)} · 缓存命中 ${fmtTokens(cached)} · 输出 ${fmtTokens(output)} · ${fmtUsd(positive(day.cost_usd))} · ${positive(day.turns)} 轮`;
  }
  const shortUsageDate = day => String(day.date ?? '').slice(-5);
  function selectedUsageIndex(daily) {
    if (!daily.length) return -1;
    const index = daily.findIndex(day => day.date === state.usageSelectedDate);
    if (index !== -1) return index;
    state.usageSelectedDate = daily.at(-1).date;
    return daily.length - 1;
  }
  function trendMetrics(day) {
    const [fresh,cached,output] = dayParts(day);
    return `<div class="trend-stat trend-stat-tokens"><span>Tokens</span><strong class="mono">${fmtTokens(dayValue(day,'tokens'))}</strong><div class="trend-split mono">${[[fresh,'新增输入'],[cached,'缓存命中'],[output,'输出']].map(([count,label],layer)=>`<span class="layer-${layer}">${label} ${fmtTokens(count)}</span>`).join('')}</div></div>
      <div class="trend-stat trend-stat-cost"><span>等效费用</span><strong class="mono">${fmtUsd(dayValue(day,'cost'))}</strong></div>
      <div class="trend-stat"><span>对话轮次</span><strong class="mono">${dayValue(day,'turns')} <small>轮</small></strong></div>`;
  }
  function renderTrendPanel(daily,totals) {
    const index = selectedUsageIndex(daily);
    if (index < 0) return '';
    return `<div id="chartHoverLabel">
      <div class="trend-panel-head"><div class="trend-panel-selection"><span class="trend-selected" aria-live="polite">已选 ${escapeHtml(shortUsageDate(daily[index]))}</span><span class="trend-preview" hidden></span><button type="button" class="trend-today" data-usage-today ${index===daily.length-1?'hidden':''}>回到今日</button></div>
      <span class="trend-totals mono">${state.usageDays} 日总计：${fmtTokens(totals.total_tokens)} Tokens · ${fmtUsd(positive(totals.cost_usd))} · ${positive(totals.turns)} 轮</span></div>
      <div class="trend-metrics">${trendMetrics(daily[index])}</div></div>`;
  }
  function trendCurve(points, move='M') {
    // 两个控制点分别与端点等高；每段单调，同一横坐标下各层不会交叉。
    return points.map(([x,y],i)=>{
      if(!i)return `${move}${x},${y}`;
      const [px,py]=points[i-1], dx=(x-px)*.44;
      return `C${px+dx},${py} ${x-dx},${y} ${x},${y}`;
    }).join(' ');
  }
  const trendPlot = {width:640,left:54,right:586,top:48,bottom:169,labelY:196,pillWidth:58};
  const trendStep = length => (trendPlot.right-trendPlot.left)/length;
  const trendX = (i,length) => trendPlot.left+trendStep(length)*(i+.5);
  const trendSamples = length => length<=7 ? Array.from({length},(_,i)=>i) :
    Array.from({length:6},(_,i)=>Math.round(i*(length-1)/5));
  function trendDates(length,selected,samples=trendSamples(length)) {
    const dates = new Map(samples.map(i=>[i,trendX(i,length)]));
    if (dates.has(selected)) return dates;
    // 未抽中的锁定日也保留在日期轴，先给胶囊留位置，再推开附近刻度。
    const order=[...samples,selected].sort((a,b)=>a-b), at=order.indexOf(selected);
    const gap=64, inset=trendPlot.pillWidth/2+3;
    const center=Math.max(inset+at*gap,Math.min(trendPlot.width-inset-(order.length-1-at)*gap,trendX(selected,length)));
    dates.set(selected,center);
    for (let i=at-1;i>=0;i--) dates.set(order[i],Math.min(dates.get(order[i]),dates.get(order[i+1])-gap));
    for (let i=at+1;i<order.length;i++) dates.set(order[i],Math.max(dates.get(order[i]),dates.get(order[i-1])+gap));
    return dates;
  }
  const trendDateLeader = (column,mark) => column===mark ? '' : `M${column},${trendPlot.bottom+5} L${mark},${trendPlot.labelY-12}`;
  function renderTrendSvg(daily) {
    const selected = selectedUsageIndex(daily);
    if (selected < 0) return '<p class="quota-note">暂无趋势数据</p>';
    const values = daily.map(dayParts), fees = daily.map(day=>dayValue(day,'cost'));
    const peak = Math.max(...values.map(parts=>parts.reduce((sum,n)=>sum+n,0))), feePeak = Math.max(...fees);
    const {width,left,right,top,bottom,labelY,pillWidth}=trendPlot, span=bottom-top, step=trendStep(daily.length);
    const x = i=>trendX(i,daily.length), y = fee=>bottom-span*fee/(feePeak||1);
    const samples=trendSamples(daily.length), dates=trendDates(daily.length,selected,samples);
    const spot = center=>`x="${center-step*.46}" y="${top-11}" width="${step*.92}" height="${span+19}" rx="8"`;
    const tick = (label,x,y,anchor)=>`<text x="${x}" y="${y}" text-anchor="${anchor}"${label.length>=7?' textLength="45" lengthAdjust="spacingAndGlyphs"':''}>${label}</text>`;
    const grid = [top,(top+bottom)/2,bottom].map(line=>`<line class="trend-grid" x1="${left}" x2="${right}" y1="${line}" y2="${line}"/>`).join('');
    const columns = values.map((_,i)=>{
      const center=x(i), lit=i===selected?' is-current is-locked':'';
      return `<g data-trend-index="${i}" class="trend-column${lit}"><rect class="trend-spot" ${spot(center)}/><line class="trend-crosshair" x1="${center}" x2="${center}" y1="${top-7}" y2="${bottom+5}"/></g>`;
    }).join('');
    const boundaries = [0,1,2,3].map(layer=>values.map((parts,i)=>
      [x(i),bottom-span*parts.slice(0,layer).reduce((sum,n)=>sum+n,0)/(peak||1)]));
    const layers = boundaries.slice(1).map((upper,i)=>{
      const edge=trendCurve(upper), reverse=trendCurve([...boundaries[i]].reverse(),'L');
      return `<path class="trend-area layer-${i}" fill="url(#usage-area-${i})" d="${edge} ${reverse} Z"/><path class="trend-edge layer-${i}" d="${edge}"/>`;
    }).join('');
    const curve = trendCurve(fees.map((fee,i)=>[x(i),y(fee)]));
    const points = daily.map((day,i)=>{
      const center=x(i), height=y(fees[i]), tokenHeight=boundaries[3][i][1], lock=i===selected;
      const markX=dates.get(i)??center;
      const date=escapeHtml(shortUsageDate(day));
      return `<g class="chart-pt${lock?' is-current is-locked':''}" data-trend-index="${i}" data-day-idx="${i}" tabindex="0" role="button" aria-pressed="${lock}" aria-label="${escapeHtml(dayCaption(day))}">
        <rect class="trend-key-focus" ${spot(center)}/>
        <circle class="trend-token-halo" cx="${center}" cy="${tokenHeight}" r="12"/><circle class="trend-token-node" cx="${center}" cy="${tokenHeight}" r="4.3"/>
        <circle class="trend-halo" cx="${center}" cy="${height}" r="8.5"/><circle class="trend-node" cx="${center}" cy="${height}" r="3.8"/>
        <rect class="trend-hit" x="${center-step/2}" y="${top-12}" width="${step}" height="${bottom+10-top+12}" rx="5"/>
        <path class="trend-date-leader" d="${trendDateLeader(center,markX)}"/>
        <g class="trend-date-anchor" transform="translate(${markX} ${labelY})">
          ${samples.includes(i)?`<text class="trend-x-label">${date}</text>`:''}
          <g class="trend-date-mark"><rect x="${-pillWidth/2}" y="-11" width="${pillWidth}" height="22" rx="11"/><text>${date}</text></g>
        </g></g>`;
    }).join('');
    const mid=(top+bottom)/2;
    return `<svg class="chart-svg usage-chart" viewBox="0 0 ${width} 213" role="group" aria-label="Tokens、费用与对话轮次趋势">
      <defs><linearGradient id="usage-trend-spot" x2="0" y2="1"><stop offset="0" stop-opacity=".16"/><stop offset="1" stop-opacity=".045"/></linearGradient>
        ${[0,1,2].map(i=>`<linearGradient id="usage-area-${i}" class="trend-gradient layer-${i}" x2="0" y2="1"><stop offset="0" stop-opacity=".48"/><stop offset="1" stop-opacity=".12"/></linearGradient>`).join('')}</defs>
      <text class="trend-axis-title" x="${left}" y="22">Tokens · 峰值 ${fmtTokens(peak)}</text><text class="trend-axis-title trend-fee-title" x="${right}" y="22" text-anchor="end">费用 · 峰值 ${fmtUsd(feePeak)}</text>
      ${grid}<g class="trend-axis-ticks">${tick(fmtTokens(peak/2),left-6,mid,'end')}${tick('0',left-6,bottom,'end')}${tick(fmtUsd(feePeak/2),right+6,mid,'start')}${tick('$0',right+6,bottom,'start')}</g>
      ${columns}${layers}<path class="trend-line" d="${curve}"/>${points}</svg>
      <div class="usage-legend">${['新增输入','缓存命中','输出','等效费用'].map((name,i)=>`<span class="layer-${i}">${name}</span>`).join('')}</div>`;
  }
  function updateTrendSelection(card, {index,lock=false}={}) {
    const daily=state.usageCache?.analytics?.daily||[];
    const panel=card.querySelector('#chartHoverLabel');
    if (!daily.length || !panel || (index!==undefined && !daily[index])) return;
    if (lock) state.usageSelectedDate=daily[index].date;
    const selected=selectedUsageIndex(daily), active=index??selected;
    const dates=lock && daily.length>7 ? trendDates(daily.length,selected) : null;
    for (const mark of card.querySelectorAll('[data-trend-index]')) {
      const i=Number(mark.dataset.trendIndex);
      mark.classList.toggle('is-current',i===active);
      mark.classList.toggle('is-preview',i===active && active!==selected);
      mark.classList.toggle('is-locked',i===selected);
      if (lock && mark.classList.contains('chart-pt')) {
        mark.setAttribute('aria-pressed',String(i===selected));
        if (dates) {
          const column=trendX(i,daily.length), dateX=dates.get(i)??column;
          mark.querySelector('.trend-date-anchor').setAttribute('transform',`translate(${dateX} ${trendPlot.labelY})`);
          mark.querySelector('.trend-date-leader').setAttribute('d',trendDateLeader(column,dateX));
        }
      }
    }
    const badge=panel.querySelector('.trend-selected'), preview=panel.querySelector('.trend-preview');
    const selectedLabel=`已选 ${shortUsageDate(daily[selected])}`;
    if (badge.textContent!==selectedLabel) badge.textContent=selectedLabel;
    preview.hidden=active===selected;
    if (!preview.hidden) preview.textContent=`预览 ${shortUsageDate(daily[active])}`;
    panel.querySelector('[data-usage-today]').hidden=selected===daily.length-1;
    panel.querySelector('.trend-metrics').innerHTML=trendMetrics(daily[active]);
  }
  function handleTrendEvent(event) {
    const card=event.target.closest('.usage-trend-card');
    if (!card) return;
    const point=event.target.closest('.chart-pt'), svg=event.target.closest('.usage-chart');
    const type=event.type;
    if (type==='pointerdown' && point && event.button===0) {
      // 点按不触发 SVG 键盘焦点，按 Tab 进入时仍保留焦点提示。
      event.preventDefault();
      const focused=document.activeElement;
      if (svg?.contains(focused)) focused.blur();
    } else if (type==='mouseout') {
      if (svg && !svg.contains(event.relatedTarget)) updateTrendSelection(card);
    } else if (type==='click' && event.target.closest('[data-usage-today]')) {
      const index=(state.usageCache?.analytics?.daily?.length||0)-1;
      updateTrendSelection(card,{index,lock:true});
      card.querySelector(`.chart-pt[data-trend-index="${index}"]`)?.focus({preventScroll:true});
    } else if (point) {
      const index=Number(point.dataset.trendIndex);
      if (type==='mouseover' && !point.contains(event.relatedTarget)) updateTrendSelection(card,{index});
      if (type==='click' || (type==='keydown' && ['Enter',' '].includes(event.key))) {
        event.preventDefault();
        updateTrendSelection(card,{index,lock:true});
      }
    }
  }
  function modelRanking(rows) {
    const field=rows.some(row=>positive(row.cost_usd))?'cost_usd':'tokens';
    const top=[...rows].sort((first,second)=>positive(second[field])-positive(first[field])).slice(0,8);
    return `<section class="chart-card model-rank"><h4>模型费用 Top 8${field==='tokens'&&rows.length?' · 暂无费用，按 Tokens 排序':''}</h4>${top.map((row,index)=>`<div class="rank-row"><div class="rank-top"><span class="rank-name"><strong>${index+1}. ${escapeHtml(row.model||'默认')}</strong> <small>${escapeHtml(cleanEngineTitle(row.engine))}</small></span><span class="rank-meta mono">${fmtUsd(positive(row.cost_usd))} · ${fmtTokens(row.tokens)} Tokens · ${positive(row.turns??row.turn_count)} 轮</span></div><progress max="100" value="${positive(row[field])/(positive(top[0][field])||1)*100}"></progress></div>`).join('')||'<p class="quota-note">暂无模型用量</p>'}</section>`;
  }

  const officialId = 'custom_openai_official';
  const openAIBase = 'https://api.openai.com/v1';

  const gatewayProtocols = [['openai', 'OpenAI /v1'], ['openai-responses', 'OpenAI Responses'], ['anthropic', 'Anthropic /messages']];
  const gatewayEngines = {codex: 'Codex', claude: 'Claude Code', droid: 'Factory Droid', pi: 'Pi'};

  function normalizeGatewayProtocol(protocol){
    return ['codex','responses'].includes(protocol)?'openai-responses':protocol || 'openai';
  }

  function compatibleGatewayEngines(protocol){
    const allowed=normalizeGatewayProtocol(protocol)==='anthropic'?['claude','droid','pi']:['codex','droid','pi'];
    return allowed.map(id=>[id,gatewayEngines[id]]);
  }

  function renderProviderMountFields(protocol,draft){
    const engines=compatibleGatewayEngines(protocol);
    const choices=[...engines,['','暂不挂载，仅存凭据池']];
    const selected=choices.some(([id])=>id===draft.bind_engine)?draft.bind_engine:engines[0][0];
    return `<div class="provider-mount-fields">
      ${gatewayChoices('保存后挂载到 CLI','bind_engine',choices,selected)}
      <label><input name="bind_activate" type="checkbox" ${draft.bind_activate!==false?'checked':''} ${selected?'':'disabled'}> 挂载后立即启用</label>
    </div>`;
  }

  function gatewayChoices(label, name, choices, current) {
    return `<fieldset class="gw-choices"><legend>${label}</legend><div class="effort-pills">${choices.map(([value, text]) =>
      `<label class="mini-seg is-radio-pill"><input class="sr-only-radio" type="radio" name="${name}" value="${escapeHtml(value)}" ${value === current ? 'checked' : ''}><span>${escapeHtml(text)}</span></label>`
    ).join('')}</div></fieldset>`;
  }

  function gatewayStatus(gateway) {
    const status = gateway.available ? '在线' : '不可用';
    return `<span class="gw-status ${gateway.available ? 'is-online' : 'is-warn'}">${status}</span>`;
  }

  function gatewaySummary(gateway) {
    const protocol = gatewayProtocols.find(([id]) => id === gateway.protocol)?.[1] || gateway.protocol;
    return `<p class="quota-note mono">${escapeHtml(gateway.base_url)}</p>
      <p class="quota-note">${escapeHtml(protocol)}${gateway.available ? ` · ${gateway.models?.length || 0} 个模型` : ''}</p>
      ${gateway.error ? `<p class="gw-notice">${escapeHtml(gateway.error)}</p>` : ''}`;
  }

  function renderGatewayDiscover() {
    const gateways = state.gatewayDiscover?.gateways || [];
    const draft = state.gatewayDraft;
    const selected = gateways.find(g => g.id === draft.gateway_id) || gateways[0];
    const protocol = selected?.id === draft.gateway_id ? draft.protocol : selected?.protocol;
    return `<div class="gw-heading"><h4>本机网关发现</h4>
      <button type="button" class="soft-btn is-sm" data-gw-action="discover" ${state.gatewayBusy || state.gatewayDiscoverLoading ? 'disabled' : ''}>↻ 发现/刷新</button></div>
      <div class="gw-feedback" role="status">${escapeHtml(state.gatewayError || (state.gatewayBusy ? '正在处理…' : state.gatewayDiscoverLoading ? '正在发现网关…' : ''))}</div>
      ${selected ? `<form class="gw-block" data-gw-form="local">
        ${gatewayChoices('网关', 'gateway_id', gateways.map(g => [g.id, g.name]), selected.id)}
        ${gatewayStatus(selected)}${gatewaySummary(selected)}
        ${gatewayChoices('协议', 'protocol', gatewayProtocols, protocol)}
        <label><span class="field-label">网关 API Key（可选）</span><input name="api_key" type="password" class="clean-input" autocomplete="new-password" ${state.gatewayBusy ? 'disabled' : ''}></label>
        <button type="submit" class="solid-btn" ${state.gatewayBusy ? 'disabled' : ''}>导入网关</button>
      </form>` : ''}`;
  }

  function renderGatewayBindings(p) {
    const badges = [];
    for (const [engine, accounts] of Object.entries(state.gatewayBindings || {})) {
      for (const [id, row] of Object.entries(accounts)) {
        if (row.provider_id === p.id) badges.push(`<span class="gw-chip gw-binding">${escapeHtml(gatewayEngines[engine] || engine)} · ${escapeHtml(row.name)}
          <button type="button" class="soft-btn is-sm" data-gw-action="unbind" data-engine="${escapeHtml(engine)}" data-account="${escapeHtml(id)}">解绑</button></span>`);
      }
    }
    const d = state.gatewayBindModal;
    return `${badges.length ? `<div class="gw-chips">${badges.join('')}</div>` : ''}${d?.provider_id === p.id ? `
      <form class="gw-block gw-bind-form" data-gw-form="bind">
        ${gatewayChoices('挂载目标', 'engine', compatibleGatewayEngines(p.protocol), d.engine)}
        ${p.models?.length ? gatewayChoices('可用模型', 'model_choice', p.models.map(m => [m, m]), d.model) : ''}
        <label><span class="field-label">模型</span><input name="model" class="clean-input" value="${escapeHtml(d.model)}" required></label>
        <label><span class="field-label">账号备注</span><input name="name" class="clean-input" maxlength="48" value="${escapeHtml(d.name)}" required></label>
        <label><input name="activate" type="checkbox" ${d.activate ? 'checked' : ''}> 挂载后立即切换到此账号</label>
        <div class="gw-chips"><button class="solid-btn">确认挂载</button>
        <button type="button" class="soft-btn" data-gw-action="cancel-bind">取消</button></div>
      </form>` : ''}`;
  }

  function renderGatewayUsageCards(gateways) {
    if (!gateways?.length) return '';
    return `<section class="quota-card gw-card"><div class="gw-heading"><h4>本机网关</h4>
      <button type="button" class="soft-btn is-sm" data-gw-action="settings">导入网关 / 挂载 CLI</button></div>
      <div class="gw-columns">${gateways.map(g => `<article class="gw-block">
        <div class="gw-heading"><h5>${escapeHtml(g.name)}</h5>${gatewayStatus(g)}</div>
        ${gatewaySummary(g)}</article>`).join('')}</div></section>`;
  }

  const budgetFields = {daily_limit_usd:'每日费用限额', total_limit_usd:'累计总限额'};
  const budgetMoney = value => '$' + positive(value).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:6});
  function renderBudgetInputs(values) {
    return `<div class="budget-inputs">${Object.entries(budgetFields).map(([field,label])=>`
      <div class="budget-field"><label><span class="field-label">${label} ($ USD)</span>
        <input class="clean-input mono budget-amount" name="${field}" type="number" inputmode="decimal" step="any" min="0" placeholder="留空不限" value="${escapeHtml(String(values[field] ?? ''))}"></label>
        <div class="budget-presets" role="group" aria-label="${label}预设">${['5','10','50','100',''].map(n=>`<button type="button" class="mini-seg" data-budget-field="${field}" data-budget-preset="${n}">${n?'$'+n:'不限'}</button>`).join('')}</div></div>`).join('')}</div>`;
  }
  function readBudgetInputs(form) {
    return Object.fromEntries(Object.keys(budgetFields).map(field=>[field,form.elements[field].value.trim() || null]));
  }
  function budgetBadges(provider) {
    const limits = Object.entries(budgetFields).filter(([field])=>positive(provider[field]));
    return limits.length ? limits.map(([key,label])=>`<span class="subtle-tag mono">${label} ${budgetMoney(provider[key])}</span>`).join('') : '<span class="subtle-tag">费用不限</span>';
  }
  function renderProviderBudgetCard(p, open=false, saved='') {
    const b=p.budget || p, pid=escapeHtml(p.id);
    const bars = ['daily','total'].map(scope=>{
      const limit=b[`${scope}_limit_usd`];
      if(!positive(limit))return '';
      const remaining=b[`${scope}_remaining_usd`], label=scope==='daily'?'每日限额':'累计限额';
      const left=remaining===0 || (b.exhausted && b.reason===scope) ? 0 : Math.max(0,100-positive(b[`${scope}_used_pct`]));
      const display=left>0 && left<0.1 ? '&lt;0.1' : Number(left.toFixed(1));
      return `<div class="budget-meter"><div class="budget-meter-caption"><span>${label} ${budgetMoney(limit)}</span><span class="mono">余 ${budgetMoney(remaining)} · ${display}%</span></div>
        <div class="quota-bar-track${left===0?' is-exhausted':''}" role="progressbar" aria-label="${label}剩余比例" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${left}"${left===0?' aria-valuetext="已耗尽"':''}><div class="quota-bar-fill${left>0 && left<20?' is-warn':''}" style="width:${left}%;"></div></div></div>`;
    }).join('');
    const stats = [['今日已用','today'],['累计已用','total']].map(([label,key])=>`<div><span>${label}</span><strong class="mono">${p.budget?budgetMoney(b[`${key}_cost_usd`]):'—'}</strong><small class="mono">${p.budget?fmtTokens(b[`${key}_tokens`])+' Tokens':'待刷新'}</small></div>`).join('');
    return `<article class="quota-card budget-card" data-budget-card="${pid}"><div class="quota-head"><div class="quota-brand"><span class="provider-dot">${iconForEngine(p.id)}</span><strong>${escapeHtml(p.name)}</strong></div>
      ${b.exhausted?'<span class="budget-stop">已达限额 · 自动停用</span>':!bars?'<span class="subtle-tag">费用不限</span>':''}</div>
      <div class="budget-stats">${stats}</div>${bars}
      <details class="budget-editor" ${open?'open':''}><summary>设置限额</summary><form data-budget-save="${pid}">${renderBudgetInputs(b)}<div class="budget-actions"><button type="submit" class="solid-btn">保存限额</button><span role="status" class="quota-note">${escapeHtml(saved)}</span></div></form></details></article>`;
  }
  function renderProviderBudgets(providers) {
    const list=(providers || []).filter(p=>p.has_key);
    if(!list.length)return '';
    return `<section class="budget-section" aria-label="API 渠道费用与限额"><div class="budget-section-head"><h4>API 渠道费用与限额</h4><span class="subtle-tag">东八区自然日 · 达限即停</span></div><div class="budget-cards">${list.map(p=>renderProviderBudgetCard(p)).join('')}</div></section>`;
  }
  async function saveProviderBudgetForm(form) {
    const id=form.dataset.budgetSave, button=form.querySelector('button[type=submit]'), status=form.querySelector('[role=status]');
    if(button.disabled)return;
    button.disabled=true; status.textContent='正在保存…';
    try {
      const response=await apiFetch(`/api/custom-providers/${encodeURIComponent(id)}/budget`, {method:'POST',body:JSON.stringify(readBudgetInputs(form))});
      const providers=response.custom_providers || [], saved=providers.find(p=>p.id===id);
      ++providerBudgetRevision;
      state.customProviders=providers;
      if(state.usageCache){state.usageCache={...state.usageCache,custom_providers:providers};persistUsageSnapshot();}
      const card=findProviderBudgetCard(id);
      if(card && saved){
        card.outerHTML=renderProviderBudgetCard(saved,true,'限额已保存');
        findProviderBudgetCard(id)?.querySelector('button[type=submit]')?.focus({preventScroll:true});
      }
      refreshOverview();
    } catch(err) {status.textContent=err.message || '保存失败';}
    finally {button.disabled=false;}
  }
  const findProviderBudgetCard=id=>[...($('sheetBody')?.querySelectorAll('[data-budget-card]') || [])].find(card=>card.dataset.budgetCard===id);
  let providerBudgetRevision=0;

  function renderSavedGatewayProviders() {
    const list = state.customProviders;
    return list.length
      ? list.map((p) => {
          const protoTag = gatewayProtocols.find(([id])=>id===normalizeGatewayProtocol(p.protocol))?.[1] || 'OpenAI /v1';
          const official = p.id===officialId;
          const mCount = (p.models || []).length;
          const source = p.source === 'local-gateway' ? '本机网关' : '';
          return `
            <div class="quota-card" style="gap:8px;">
              <div class="quota-head">
                <div class="quota-brand">
                  <span class="provider-dot">${ICONS.custom}</span>
                  <span>${escapeHtml(p.name)}</span>
                  ${source ? `<span class="gw-chip">${source}</span>` : ''}
                  <span class="plan-pill mono">${escapeHtml(protoTag)}</span>
                  <span class="subtle-tag is-ok mono">${mCount} 模型</span>
                  ${budgetBadges(p)}
                </div>
                <div class="quota-actions">
                  <button type="button" class="soft-btn is-sm is-accent" data-gw-action="bind" data-provider="${escapeHtml(p.id)}">挂给 CLI</button>
                  ${official?'':source ? `<button type="button" class="soft-btn is-sm" data-gw-action="sync" data-provider="${escapeHtml(p.id)}">↻ 同步</button>` : `<button type="button" class="soft-btn is-sm" data-fetch-saved="${escapeHtml(p.id)}">↻ 拉取模型</button>`}
                  <button type="button" class="soft-btn is-sm" data-edit-custom="${escapeHtml(p.id)}">${official?'配置与同步':'编辑'}</button>
                  <button type="button" class="soft-btn is-sm is-danger" data-del-custom="${escapeHtml(p.id)}">${official?'移除官方 Key':'删除'}</button>
                </div>
              </div>
              <div class="quota-note mono">${escapeHtml(p.base_url)}  |  Key: ${escapeHtml(p.masked_key || '已保存')}${p.default_model ? '  |  默认: ' + escapeHtml(p.default_model) : ''}</div>
              ${renderGatewayBindings(p)}
            </div>
          `;
        }).join('')
      : `<div class="quota-note" style="padding:6px 4px;">尚未添加渠道。可在下方添加兼容 API 服务。</div>`;

  }

  function renderCustomProvidersPane() {
    return `<p class="quota-note">保存的 Key 与本机网关须挂载到 Codex、Claude Code、Factory Droid 或 Pi 后使用。</p>
      <section id="gatewayDiscoverCard" class="quota-card gw-card">${renderGatewayDiscover()}</section>
      <div id="gatewaySavedCards" class="gw-saved">${renderSavedGatewayProviders()}</div>
      <div id="customProviderSlot">${renderCustomProviderForm()}</div>`;
  }

  function renderCustomProviderForm() {
    const official = state.customProviders.find(p => p.id === officialId);
    const d = state.customDraft, preset = d.id === officialId;
    const protocol=preset?'openai-responses':normalizeGatewayProtocol(d.protocol);
    const protoPills = gatewayProtocols.map(([id,label]) =>
      `<button type="button" class="mini-seg ${protocol === id ? 'is-active' : ''}" data-draft-proto="${id}" aria-pressed="${protocol===id}">${escapeHtml(label)}</button>`
    ).join('');

    const exitOpts = state.exits.filter(ex => ex.id !== 'auto').map(ex => ({id: ex.id, label: ex.name}));
    if (!exitOpts.length) exitOpts.push({id: 'direct', label: '本机直连'});
    const exitPills = exitOpts.map((ex) =>
      `<button type="button" class="mini-seg ${d.default_exit === ex.id ? 'is-active' : ''}" data-draft-exit="${ex.id}">${escapeHtml(ex.label)}</button>`
    ).join('');

    const fetchedPreview = (d.models || []).length
      ? `<div style="display:flex;flex-direction:column;gap:5px;">
           <span class="field-label">已获取 ${d.models.length} 个模型（点击可设为默认模型）：</span>
           <div class="effort-pills" style="max-height:110px;overflow-y:auto;">
             ${d.models.map((m) => `<button type="button" class="mini-seg mono ${(d.default_model || d.models[0]) === m ? 'is-active' : ''}" data-draft-defmod="${escapeHtml(m)}">${escapeHtml(m)}</button>`).join('')}
           </div>
         </div>`
      : '';

    const savedProvider=state.customProviders.find(p=>p.id===d.id);
    const limits=renderBudgetInputs({...savedProvider,...d});
    const officialExit = exitOpts.find(ex => ex.id === official?.default_exit)?.label || official?.default_exit || '';
    return `
      <form id="customProviderForm" class="custom-form-box" data-official="${preset}">
        <div class="channel-form-head"><strong>${preset || !d.id ? '新增兼容 API 渠道' : '编辑渠道：' + escapeHtml(d.name)}</strong>
          ${d.id ? '<button type="button" class="soft-btn is-sm" id="resetCustomDraftBtn">返回普通渠道 / 新建</button>' : ''}
        </div>
        <div class="official-preset">
          <div class="quota-actions">
            <button type="button" class="mini-seg ${preset ? 'is-active' : ''}" data-official-preset aria-pressed="${preset}">OpenAI 官方接口</button>
            <span class="subtle-tag ${official ? 'is-ok' : ''}">${official ? `已配置 · ${escapeHtml(officialExit)} · ${(official.models || []).length} 个模型` : '尚未配置'}</span>
            ${official ? budgetBadges(official) : ''}
          </div>
        </div>
        ${preset ? `<label><span class="field-label">Base URL（官方地址）</span><input class="clean-input mono" value="${openAIBase}" readonly></label>
          <label for="cpKeyInp"><span class="field-label">${official ? 'OpenAI API Key（留空同步模型，输入新 Key 可替换）' : 'OpenAI API Key'}</span>
            <input id="cpKeyInp" class="clean-input mono" type="password" autocomplete="new-password" placeholder="sk-…" value="${escapeHtml(d.api_key)}" ${official ? '' : 'required'}></label>
          <div><span class="field-label">默认出口线路</span><div class="effort-pills">${exitPills}</div></div>
          ${limits}
          ${renderProviderMountFields(protocol,d)}
          <div class="quota-actions"><button type="submit" class="solid-btn">${d.mount_pending?'重试挂载':'保存并同步模型'}</button></div>
          <div class="quota-note" role="status" id="officialKeyStatus">${escapeHtml(d.mount_status||'')}</div>` : `
        <div class="form-grid-2">
          <div>
            <label class="field-label">渠道名称</label>
            <input id="cpNameInp" class="clean-input" placeholder="如：团队 API 网关" value="${escapeHtml(d.name)}" required />
          </div>
          <div>
            <label class="field-label">Base URL（自动兼容末尾有无 /v1）</label>
            <input id="cpUrlInp" class="clean-input mono" placeholder="https://api.example.com/v1" value="${escapeHtml(d.base_url)}" required />
          </div>
        </div>
        <div>
          <label class="field-label">API Key${d.id ? '（留空则保持原已存密钥不变）' : ''}</label>
          <div style="display:flex;gap:8px;">
            <input id="cpKeyInp" type="password" class="clean-input mono" placeholder="${d.id ? '已加密保存，如需更换请输入新 Key' : 'sk-...'}" value="${escapeHtml(d.api_key)}" ${d.id ? '' : 'required'} />
            <button type="button" class="soft-btn" id="fetchDraftModelsBtn">获取模型</button>
          </div>
        </div>
        <div>
          <span class="field-label">协议</span>
          <div class="effort-pills">${protoPills}</div>
        </div>
        <div>
          <span class="field-label">默认出口线路</span>
          <div class="effort-pills">${exitPills}</div>
        </div>
        <div id="cpFetchMsg" class="quota-note" hidden></div>
        ${fetchedPreview}
        ${limits}
        ${renderProviderMountFields(protocol,d)}
        <div class="quota-actions"><button type="submit" class="solid-btn" id="saveCustomProvBtn">${d.mount_pending?'重试挂载':d.id?'保存修改':'保存渠道'}</button></div>
        <div class="quota-note" role="status" id="customProviderStatus">${escapeHtml(d.mount_status||'')}</div>`}
      </form>
    `;
  }

  function renderQuotaWindowsHtml(wins, credits = false) {
    if (!Array.isArray(wins) || wins.length === 0) return '';
    return `<div class="quota-win-list">${wins.map((w) => {
      const used = Math.min(100, Math.max(0, Number(w.used_pct || 0)));
      const remNum = Math.max(0, 100 - used);
      const rem = Number.isInteger(remNum) ? String(remNum) : remNum.toFixed(1);
      const usedStr = Number.isInteger(used) ? String(used) : used.toFixed(1);
      const tone = used >= 85 ? 'is-err' : (used >= 60 ? 'is-warn' : '');
      const rightTxt = w.value_text ? escapeHtml(w.value_text) : `剩余 ${rem}% (已用 ${usedStr}%)`;
      return `
        <div class="${w.is_primary ? 'quota-win-primary' : ''}">
          <div class="quota-win-top">
            <span class="${w.is_primary ? 'is-strong' : ''}">${escapeHtml(w.label)}</span>
            <span class="mono">${rightTxt}</span>
          </div>
          <div class="quota-bar-track"><div class="quota-bar-fill ${tone}" style="width:${remNum}%"></div></div>
          <div class="quota-note">${escapeHtml(fmtResetTime(w, credits))}</div>
        </div>
      `;
    }).join('')}</div>`;
  }

  function renderEngineLocalUsageStrip(engineId, isLoggedIn) {
    const an = (state.usageCache && state.usageCache.analytics) || {};
    const eb = (an.by_engine || []).find((x) => x.engine === engineId);
    const allMap = an.all_time_by_engine || {};
    const allEb = allMap[engineId];
    const hasActivity = Boolean((eb && eb.turns > 0) || (allEb && allEb.turns > 0));
    if (!isLoggedIn && !hasActivity) return '';

    const todayTok = eb ? Number(eb.today_tokens || 0) : 0;
    const winTok = eb ? Number(eb.tokens || 0) : 0;
    const winTurns = eb ? Number(eb.turns || 0) : 0;
    const winCost = eb ? Number(eb.cost_usd || 0) : 0;
    const daysLbl = Number(an.days || state.usageDays || 7);

    return `
      <div class="quota-local-strip mono">
        <span>本机消耗: 今日 <strong>${fmtTokens(todayTok)}</strong> Tokens</span>
        <span>${daysLbl}日 <strong>${fmtTokens(winTok)}</strong> (${winTurns} 轮 / ${fmtUsd(winCost)})</span>
      </div>
    `;
  }

  function fmtForecastTokens(n) {
    const v = Number(n || 0);
    if (v >= 1_000_000_000) return (v / 1_000_000_000).toFixed(2) + 'B';
    return fmtTokens(v);
  }
  function fmtForecastUsd(val, costKnown = true) {
    if (!costKnown || val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
    return fmtUsd(Number(val));
  }
  function classifyForecastWindow(win) {
    if (!win || typeof win !== 'object') return '';
    const explicit = String(win.window || '').trim().toLowerCase();
    if (explicit === '5h' || explicit === 'weekly' || explicit === 'monthly') return explicit;
    const label = String(win.label || '').trim();
    if (!label) return '';
    if (/月度|月配额|月额度|monthly|month/i.test(label)) return 'monthly';
    if (/5\s*(?:h|hr|hrs|hour|hours|小时)|five_hour/i.test(label)) return '5h';
    if (/weekly|week|7\s*(?:d|天)|周限额|周额度|周/i.test(label)) return 'weekly';
    return '';
  }
  function forecastWindowTitle(kind) {
    return { '5h': '5 小时', weekly: '周限额', monthly: '月限额' }[kind] || '周限额';
  }
  function extractForecastGroup(label) {
    const clean = String(label || '').replace(/(?:\s*[·•\-]\s*|\s+)(?:5h|5\s*小时(?:窗口)?|weekly|7\s*天周限额|周限额|周额度|monthly|月度限额|月限额|月配额|月额度)$/i, '').trim();
    if (!clean || /^(?:5\s*小时(?:窗口)?|7\s*天周限额|周限额|周额度|月度限额|月限额|月配额|月额度)$/.test(clean)) return '';
    return clean;
  }
  function matchesForecastGroup(engine, group, model) {
    const lowG = String(group || '').toLowerCase();
    const lowM = String(model || '').toLowerCase();
    if (engine === 'agy') {
      if (lowG.includes('gemini')) return lowM.includes('gemini') || lowM === '';
      if (lowG.includes('claude') || lowG.includes('gpt')) return /claude|gpt|^o[134]/.test(lowM);
    }
    if (engine === 'claude' && lowG.includes('opus')) return lowM.includes('opus');
    return true;
  }
  function fallbackForecastsForQuota(quota, analytics) {
    if (!quota?.logged_in || quota.display_mode === 'credits') return [];
    const windows = Array.isArray(quota.windows) ? quota.windows : [];
    const stats = (analytics?.by_engine || []).find(row => row.engine === quota.engine) || {};
    const engineModels = (analytics?.by_model || []).filter(row => row && row.engine === quota.engine);
    const rows = [];
    const seen = new Set();
    for (const win of windows) {
      const kind = classifyForecastWindow(win);
      if (!kind || win.used_pct == null) continue;
      const group = extractForecastGroup(win.label);
      const key = `${group}|${kind}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const usedPct = Math.min(100, Math.max(0, Number(Number(win.used_pct).toFixed(2))));
      const remPct = Number(Math.max(0, 100 - usedPct).toFixed(2));

      // 优先按 analytics.by_model 逐模型按对应单价算费，不再一概而论。
      const matchedModels = usedPct > 0 ? engineModels.filter(m => matchesForecastGroup(quota.engine, group, m.model)) : [];
      let sampleTok = 0, sampleCost = 0, sampleTurns = 0, unpricedTok = 0;
      const rawBreakdown = [];
      if (usedPct > 0 && matchedModels.length) {
        const modelSumTok = matchedModels.reduce((s, m) => s + positive(m.tokens), 0);
        const todayTok = positive(stats.today_tokens);
        const ratio = kind === '5h' && modelSumTok > 0 && todayTok > 0 && todayTok < modelSumTok ? (todayTok / modelSumTok) : 1;
        for (const m of matchedModels) {
          const inp = Math.round(positive(m.input_tokens) * ratio);
          const ca = Math.round(positive(m.cached_tokens) * ratio);
          const out = Math.round(positive(m.output_tokens) * ratio);
          const tok = Math.round(positive(m.tokens || (positive(m.input_tokens) + positive(m.output_tokens))) * ratio);
          const { cost, known, pricing } = calcModelCostUsd(m.model, quota.engine, inp, ca, out, positive(m.cost_usd) * ratio);
          sampleTok += tok;
          sampleTurns += positive(m.turns ?? m.turn_count);
          if (known) sampleCost += cost;
          else unpricedTok += tok;
          rawBreakdown.push({ model: m.model || '', turns: positive(m.turns ?? m.turn_count), tokens: tok, cost_usd: Number(cost.toFixed(4)), cost_known: known, pricing });
        }
      } else if (usedPct > 0) {
        const totalTok = positive(stats.tokens);
        const totalCost = positive(stats.cost_usd);
        const todayTok = positive(stats.today_tokens);
        const todayCost = stats.today_cost_usd != null ? positive(stats.today_cost_usd) : (totalTok > 0 ? totalCost * (todayTok / totalTok) : 0);
        sampleTok = kind === '5h' ? todayTok : totalTok;
        sampleCost = kind === '5h' ? todayCost : totalCost;
        sampleTurns = positive(kind === '5h' ? stats.today_turns : stats.turns);
      }
      const costKnown = sampleCost > 0;
      const canEst = usedPct > 0 && sampleTok > 0;
      const scale = canEst ? 100 / usedPct : 0;
      const estLimitTokens = canEst ? Math.round(sampleTok * scale) : null;
      const estRemTokens = estLimitTokens != null ? Math.round(estLimitTokens * remPct / 100) : null;
      const estLimitCost = canEst && costKnown ? Number((sampleCost * scale).toFixed(2)) : null;
      const estRemCost = estLimitCost != null ? Number((estLimitCost * remPct / 100).toFixed(2)) : null;

      const rateSigs = new Set();
      const modelBreakdown = rawBreakdown.sort((a, b) => (b.cost_usd - a.cost_usd) || (b.tokens - a.tokens)).map(mb => {
        if (mb.cost_known && mb.pricing) rateSigs.add(`${mb.pricing.in_per_1m}|${mb.pricing.cache_per_1m}|${mb.pricing.out_per_1m}`);
        const estTok = (estLimitCost != null && estLimitCost > 0 && mb.cost_known && mb.cost_usd > 0 && mb.tokens > 0)
          ? Math.round(estLimitCost / (mb.cost_usd / mb.tokens))
          : null;
        return { ...mb, est_limit_tokens: estTok };
      });
      const mixedModels = rateSigs.size > 1;
      rows.push({
        engine: quota.engine,
        engine_name: quota.name || cleanEngineTitle(quota.engine),
        account: quota.account || '',
        window: kind,
        label: group ? `${group} · ${forecastWindowTitle(kind)}` : forecastWindowTitle(kind),
        group,
        used_pct: usedPct,
        remaining_pct: remPct,
        window_tokens: sampleTok,
        window_unpriced_tokens: unpricedTok,
        window_cost_usd: Number(sampleCost.toFixed(4)),
        window_turns: sampleTurns,
        sample_tokens: sampleTok,
        sample_cost_usd: Number(sampleCost.toFixed(4)),
        sample_turns: sampleTurns,
        sample_pct: usedPct,
        cost_known: costKnown,
        mixed_models: mixedModels,
        model_breakdown: modelBreakdown,
        est_limit_tokens: estLimitTokens,
        est_remaining_tokens: estRemTokens,
        est_limit_cost_usd: estLimitCost,
        est_remaining_cost_usd: estRemCost,
        method: canEst ? 'fallback' : 'insufficient',
        note: canEst
          ? `近似估算（按各模型对应单价计费，基于本机${kind === '5h' ? '今日' : `${Number(analytics?.days || state.usageDays || 7)}日`}消耗，后端重载后切换精确窗口校准）`
          : (usedPct <= 0 ? '当前窗口尚未消耗额度，产生消耗后将自动预测' : '本机暂无对应 Token 记录，暂无法推算总量'),
      });
    }
    return rows;
  }
  function forecastsForQuota(quota, data) {
    if (Array.isArray(quota?.forecasts)) return quota.forecasts;
    const fromTop = Array.isArray(data?.quota_forecasts)
      ? data.quota_forecasts.filter(item => item && item.engine === quota?.engine)
      : null;
    if (fromTop && fromTop.length) return fromTop;
    if (Object.hasOwn(data || {}, 'quota_forecasts')) return [];
    return fallbackForecastsForQuota(quota, data?.analytics || {});
  }
  function forecastMethodBadge(method) {
    if (method === 'delta') return '<span class="subtle-tag is-ok">增量校准</span>';
    if (method === 'window') return '<span class="subtle-tag">周期推算</span>';
    if (method === 'fallback') return '<span class="subtle-tag">近似估算</span>';
    return '<span class="subtle-tag">待累积样本</span>';
  }
  function renderForecastModels(row) {
    const items = Array.isArray(row?.model_breakdown) ? row.model_breakdown : [];
    if (!items.length) return '';
    return `<div class="forecast-models mono">${items.slice(0, 5).map(mb => {
      const name = mb.model || '未识别模型';
      const pr = mb.pricing;
      const rateTxt = pr?.pricing_known ? `$${pr.in_per_1m}/$${pr.cache_per_1m}/$${pr.out_per_1m}` : '未登记单价';
      const costTxt = mb.cost_known ? fmtUsd(mb.cost_usd || 0) : '未计价';
      const eqTxt = mb.est_limit_tokens ? ` · <span style="white-space:nowrap">单模上限</span> ≈ ${fmtForecastTokens(mb.est_limit_tokens)}` : '';
      return `<div class="forecast-model-row"><span class="forecast-model-name">${escapeHtml(name)} <small>(${escapeHtml(rateTxt)})</small></span><span>${fmtForecastTokens(mb.tokens || 0)} / ${escapeHtml(costTxt)}${eqTxt}</span></div>`;
    }).join('')}</div>`;
  }
  function renderForecastSlot(title, row) {
    if (!row) {
      return `
        <div class="forecast-slot is-empty">
          <div class="forecast-slot-head"><span>${escapeHtml(title)}</span><span class="mono">—</span></div>
          <div class="forecast-slot-main mono">暂无窗口数据</div>
          <div class="forecast-slot-meta">官方未返回该周期限额</div>
        </div>
      `;
    }
    const pctNum = Number(Number(row.used_pct || 0).toFixed(1));
    const remPct = Number(Number(row.remaining_pct ?? Math.max(0, 100 - pctNum)).toFixed(1));
    const hasEst = row.est_limit_tokens != null && row.est_limit_tokens > 0;
    const estMain = hasEst
      ? `${fmtForecastTokens(row.est_limit_tokens)} Tokens <span class="forecast-usd">/ ${escapeHtml(fmtForecastUsd(row.est_limit_cost_usd, row.cost_known))}</span>`
      : '<span class="is-muted">样本不足，暂无法预测</span>';
    const remLine = hasEst
      ? `预计剩余约 <strong>${fmtForecastTokens(row.est_remaining_tokens || 0)}</strong> Tokens / <strong>${escapeHtml(fmtForecastUsd(row.est_remaining_cost_usd, row.cost_known))}</strong>（余 ${remPct}%）`
      : escapeHtml(row.note || '产生消耗并刷新配额后自动估算');
    const usedLine = `已用 <strong>${fmtForecastTokens(row.window_tokens || 0)}</strong> Tokens (${escapeHtml(fmtForecastUsd(row.window_cost_usd || 0, row.cost_known || row.window_cost_usd > 0))}) · 消耗 <strong>${pctNum}%</strong>`;
    const deltaExtra = row.method === 'delta'
      ? ` · 校准段 +${Number(Number(row.sample_pct || 0).toFixed(1))}% = ${fmtForecastTokens(row.sample_tokens || 0)} / ${escapeHtml(fmtForecastUsd(row.sample_cost_usd || 0, row.cost_known))}`
      : '';
    return `
      <div class="forecast-slot${hasEst ? '' : ' is-empty'}">
        <div class="forecast-slot-head">
          <span>${escapeHtml(title)}</span>
          ${forecastMethodBadge(row.method)}
        </div>
        <div class="forecast-slot-main mono">${estMain}</div>
        <div class="forecast-slot-used mono">${usedLine}${deltaExtra}</div>
        <div class="forecast-slot-meta">${remLine}</div>
        ${renderForecastModels(row)}
      </div>
    `;
  }
  function renderQuotaForecastCard(data) {
    const quotas = data?.quotas || [];
    const groups = [];
    for (const quota of quotas) {
      if (!quota?.logged_in || quota.display_mode === 'credits') continue;
      const rows = forecastsForQuota(quota, data);
      if (!rows.length) continue;
      const byGroup = new Map();
      for (const row of rows) {
        const gkey = row.group || '';
        const bucket = byGroup.get(gkey) || { engine: quota.engine, name: quota.name || cleanEngineTitle(quota.engine), account: row.account || quota.account || '', group: gkey, fiveHour: null, weekly: null, monthly: null };
        if (row.window === '5h' && !bucket.fiveHour) bucket.fiveHour = row;
        if (row.window === 'weekly' && !bucket.weekly) bucket.weekly = row;
        if (row.window === 'monthly' && !bucket.monthly) bucket.monthly = row;
        byGroup.set(gkey, bucket);
      }
      const list = [...byGroup.values()];
      const isActive = g => Boolean(g.fiveHour?.used_pct > 0 || g.weekly?.used_pct > 0 || g.monthly?.used_pct > 0);
      const hasActive = list.some(isActive);
      for (const g of list) {
        if (hasActive && !isActive(g)) continue;
        groups.push(g);
      }
    }
    if (!groups.length) {
      return `
        <section class="chart-card quota-forecast-card">
          <div class="forecast-card-head">
            <h4>5h / 周 / 月限额容量预测</h4>
            <span class="subtle-tag">等待配额与本机消耗数据</span>
          </div>
          <div class="quota-note">刷新已登录引擎配额（AGY 请点击「查询配额」）并在本工作台产生对话消耗后，将自动按已用 Token、等效费用与消耗比例推算 5h、周及月限额上限。</div>
        </section>
      `;
    }
    const itemsHtml = groups.map(g => {
      const slots = [g.fiveHour, g.weekly, g.monthly].filter(Boolean);
      const noteText = slots.find(r => r.est_limit_tokens > 0 && r.note && !slots.some(other => !(other.est_limit_tokens > 0) && other.note === r.note))?.note;
      return `
        <div class="forecast-group">
          <div class="forecast-group-head">
            <span class="forecast-brand"><span class="provider-dot">${iconForEngine(g.engine)}</span><strong>${escapeHtml(cleanEngineTitle(g.engine))}</strong>${g.group ? `<span class="plan-pill mono">${escapeHtml(g.group)}</span>` : ''}${g.account ? `<small class="mono">${escapeHtml(g.account)}</small>` : ''}</span>
          </div>
          <div class="forecast-grid">
            ${renderForecastSlot('预计 5h 总限额', g.fiveHour)}
            ${renderForecastSlot('预计周总限额', g.weekly)}
            ${g.monthly ? renderForecastSlot('预计月总限额', g.monthly) : ''}
          </div>
          ${noteText ? `<div class="forecast-group-note">${escapeHtml(noteText)}</div>` : ''}
        </div>
      `;
    }).join('');
    return `
      <section class="chart-card quota-forecast-card">
        <div class="forecast-card-head">
          <h4>5h / 周 / 月限额容量预测</h4>
          <span class="subtle-tag mono">按本机消耗与额度占比推算</span>
        </div>
        ${itemsHtml}
      </section>
    `;
  }
  function renderCardForecastStrip(quota, data) {
    const rows = forecastsForQuota(quota, data).filter(r => r.est_limit_tokens != null && r.est_limit_tokens > 0);
    if (!rows.length) return '';
    return `
      <div class="quota-forecast-inline mono">
        ${rows.map(r => {
          const kindLbl = { '5h': '5h 限额', weekly: '周限额', monthly: '月限额' }[r.window] || '限额';
          const prefix = r.group ? `${r.group} · ${kindLbl}` : kindLbl;
          // 左右两侧必须同源：增量校准用校准段样本，周期推算用整窗样本，避免一算就矛盾。
          const isDelta = r.method === 'delta';
          const sampleTok = isDelta ? (r.sample_tokens || 0) : (r.window_tokens || 0);
          const sampleCost = isDelta ? (r.sample_cost_usd || 0) : (r.window_cost_usd || 0);
          const samplePct = isDelta ? (r.sample_pct || 0) : (r.used_pct || 0);
          const costKnown = r.cost_known || sampleCost > 0;
          const usedTxt = isDelta
            ? `校准段 +${Number(Number(samplePct).toFixed(1))}% 对应 <strong>${fmtForecastTokens(sampleTok)}</strong> (${escapeHtml(fmtForecastUsd(sampleCost, costKnown))})`
            : `已用 <strong>${fmtForecastTokens(sampleTok)}</strong> (${escapeHtml(fmtForecastUsd(sampleCost, costKnown))}) / 消耗 <strong>${Number(Number(samplePct).toFixed(1))}%</strong>`;
          return `<div class="forecast-inline-row"><span>${escapeHtml(prefix)}：${usedTxt}</span><span class="forecast-inline-est">预测上限 <strong>≈ ${fmtForecastTokens(r.est_limit_tokens)}</strong> (${escapeHtml(fmtForecastUsd(r.est_limit_cost_usd, r.cost_known))})</span></div>`;
        }).join('')}
      </div>
    `;
  }
  async function changeUsageDays(days) {
    const seq=++state.usageReqSeq, previous=state.usageDays, budgetRev=providerBudgetRevision;
    state.usageDays=days;
    try {
      const res=await apiFetch(`/api/usage/summary?days=${days}`);
      if(seq!==state.usageReqSeq)return;
      if(budgetRev!==providerBudgetRevision)res.custom_providers=state.customProviders;
      applyUsageSummary(res);
      redrawUsageView();
    } catch(error) {
      if(seq===state.usageReqSeq){state.usageDays=state.usageCache?.analytics?.days||previous;showToast(error.message);}
    }
  }
  function handleUsageChoice(target) {
    const button = target.closest('[data-usage-metric],[data-usage-engine-filter],[data-load-acct-quotas],[data-usage-switch-acct]');
    if (!button) return false;
    // 加载该引擎下全部账号的容量与限额明细
    if (button.dataset.loadAcctQuotas) {
      if (typeof loadEngineAccountQuotas === "function") void loadEngineAccountQuotas(button.dataset.loadAcctQuotas, true);
      return true;
    }
    // 在配额卡片内直接切换当前使用的引擎账号
    if (button.dataset.usageSwitchAcct) {
      const acctId = button.dataset.usageSwitchAcct;
      const eng = button.dataset.engine;
      if (!eng || !acctId || button.disabled) return true;
      button.disabled = true;
      void (async () => {
        try {
          const data = await apiFetch(`/api/engine-accounts/${encodeURIComponent(eng)}/switch`, {
            method: "POST",
            body: JSON.stringify({ account: acctId }),
          });
          if (data?.ok === false) {
            throw new Error(data?.detail || data?.error || data?.message || "切换账号失败");
          }
          const { gateway_bindings: bindings, ...rest } = data || {};
          if (bindings) state.gatewayBindings = bindings;
          const group = data?.group || (Array.isArray(rest?.items) ? rest : engineGroup(eng));
          const cachedAccts = state.accountQuotas?.[eng]?.accounts;
          if (Array.isArray(cachedAccts)) {
            cachedAccts.forEach(a => { a.is_active = a.account_id === acctId; });
          }
          if (typeof accountChanged === "function") {
            await accountChanged(eng, group);
          }
          redrawUsageView();
          showToast("已切换账号");
        } catch (error) {
          showToast(error?.message || "切换账号失败");
        } finally {
          button.disabled = false;
        }
      })();
      return true;
    }
    const {usageMetric,usageEngineFilter}=button.dataset;
    if(Object.hasOwn(usageMetrics,usageMetric))state.usageMetric=usageMetric;
    if(usageEngineFilter!==undefined)state.usageEngineFilter=state.usageEngineFilter===usageEngineFilter?'':usageEngineFilter;
    redrawUsageView();
    if(usageMetric) $('sheetBody').querySelector(`[data-usage-metric="${usageMetric}"]`)?.focus();
    return true;
  }

  // 渲染配额卡片内的分账号容量与限额子列表
  function renderMultiAccountQuotaSublist(q) {
    if (q.is_custom || !state.engineAccounts) return "";
    const grp = engineGroup(q.engine);
    const cached = state.accountQuotas?.[q.engine]?.accounts;
    const list = Array.isArray(cached) && cached.length ? cached : (Array.isArray(q.accounts_quotas) ? q.accounts_quotas : []);
    const totalCount = Math.max(grp.items?.length || 1, Number(q.account_count || 1), list.length);
    if (totalCount <= 1) return "";
    if (list.length <= 1) {
      return `<div class="multi-acct-quotas"><button type="button" class="soft-btn is-sm" data-load-acct-quotas="${escapeHtml(q.engine)}">查看全部 ${totalCount} 个账号的容量与限额</button></div>`;
    }
    const itemsHtml = list.map(acct => {
      // 优先取实时账号组中的最新备注名，改名后无需等待配额接口刷新即可同步
      const liveName = grp.items?.find(r => r.id === acct.account_id)?.name;
      const label = escapeHtml(liveName || acct.account_label || acct.account_id || "");
      const activeBadge = acct.is_active ? "<span class=\"subtle-tag is-ok\">当前使用</span>" : "";
      const loginTag = `<span class="subtle-tag">${acct.logged_in ? "已登录" : "未登录"}</span>`;
      const planPill = acct.plan ? `<span class="plan-pill mono">${escapeHtml(acct.plan)}</span>` : "";
      const acctInfo = acct.account ? `<span style="font-size:11.5px;font-weight:400;color:var(--ink-3);" class="mono">${escapeHtml(acct.account)}</span>` : "";
      const switchBtn = !acct.is_active
        ? `<button type="button" class="soft-btn is-sm is-accent" data-usage-switch-acct="${escapeHtml(acct.account_id || "")}" data-engine="${escapeHtml(q.engine)}">切换使用</button>`
        : "";
      const winsHtml = renderQuotaWindowsHtml(acct.windows || [], acct.display_mode === "credits");
      const validForecasts = (acct.forecasts || []).filter(f => f && f.est_limit_tokens > 0);
      const forecastLine = validForecasts.length
        ? `<div class="quota-note mono">${validForecasts.map(f => `${escapeHtml(f.label || f.window || "额度")} 上限 ≈ ${fmtForecastTokens(f.est_limit_tokens)} / 余 ${fmtForecastTokens(f.est_remaining_tokens || 0)}`).join(" · ")}</div>`
        : "";
      return `
        <div class="multi-acct-item">
          <div class="multi-acct-item-head" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;">
              <strong style="font-size:12.5px;">${label}</strong>
              ${activeBadge}
              ${loginTag}
              ${planPill}
              ${acctInfo}
            </div>
            ${switchBtn}
          </div>
          ${winsHtml}
          ${forecastLine}
        </div>
      `;
    }).join("");
    return `
      <div class="multi-acct-quotas">
        <div class="multi-acct-head" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <span>各账号容量与限额（共 ${list.length} 个账号）</span>
          <button type="button" class="soft-btn is-sm" data-load-acct-quotas="${escapeHtml(q.engine)}">↻ 刷新各号</button>
        </div>
        ${itemsHtml}
      </div>
    `;
  }

  function renderQuotaCard(q) {
    const iconSvg = iconForEngine(q.engine);
    const localStrip = renderEngineLocalUsageStrip(q.engine, Boolean(q.logged_in));
    // 右上角多账号管理快捷按钮
    const manageAcctBtn = !q.is_custom && state.engineAccounts
      ? `<button type="button" class="soft-btn is-sm" data-manage-accounts="${escapeHtml(q.engine)}">账号管理${(engineGroup(q.engine).items?.length || 1) > 1 ? " (" + engineGroup(q.engine).items.length + ")" : ""}</button>`
      : "";

    // 5h / Weekly Percentage Window Cards (AGY, Codex, Claude, Kimi, GLM, Muse)
    let wins = q.windows;
    if (q.engine === 'agy' && Array.isArray(wins)) {
      wins = wins.map(w => {
        const title = { '5h': '5 小时', weekly: '周额度' }[w.window];
        if (!title) return w;
        const group = String(w.label || '').replace(/(?:^|\s)(?:5h|weekly)$/i, '').trim();
        return { ...w, label: group ? `${group} · ${title}` : title };
      }).sort((a, b) => Number(b.window === '5h') - Number(a.window === '5h'));
    }
    const winHtml = renderQuotaWindowsHtml(wins);

    let actionBtns = '';
    if (q.engine === 'agy') {
      actionBtns = q.logged_in
        ? `<button type="button" class="soft-btn is-sm" data-pty-usage="agy">终端 /usage</button>`
        : `<button type="button" class="soft-btn is-sm" data-login-engine="agy">一键登录</button>`;
    } else if (q.engine === 'glm') {
      actionBtns = `<button type="button" class="soft-btn is-sm ${q.logged_in ? '' : 'is-accent'}" data-cfg-glm="1">${q.logged_in ? '更换 Key' : '配置 Key'}</button>`;
    } else if (q.engine === 'kimi') {
      actionBtns = `
        <button type="button" class="soft-btn is-sm" data-cfg-kimi="1">${state.kimiConfig.has_key ? '更换 Key' : '填 Key'}</button>
        <button type="button" class="soft-btn is-sm" data-login-engine="kimi">${q.logged_in ? '终端 /usage' : '扫码登录'}</button>
      `;
    } else {
      actionBtns = q.logged_in
        ? `<button type="button" class="soft-btn is-sm" data-pty-usage="${escapeHtml(q.engine)}">打开终端</button>`
        : `<button type="button" class="soft-btn is-sm" data-login-engine="${escapeHtml(q.engine)}">一键登录</button>`;
    }

    return `
      <div class="quota-card">
        <div class="quota-head">
          <div class="quota-brand">
            <span class="provider-dot">${iconSvg}</span>
            <span>${escapeHtml(cleanEngineTitle(q.engine))}</span>
            ${q.plan ? `<span class="plan-pill mono">${escapeHtml(q.plan)}</span>` : `<span class="subtle-tag">${q.logged_in ? '已就绪' : '未登录'}</span>`}
            ${q.account ? `<span style="font-size:11.5px;font-weight:400;color:var(--ink-3);" class="mono">${escapeHtml(q.account)}</span>` : ''}
          </div>
          <div class="quota-actions">${actionBtns}${manageAcctBtn}</div>
        </div>
        ${q.engine === 'agy' && q.stale && q.error ? `<div class="quota-note" style="color:var(--warn);">${q.updated_at ? '本次刷新未取到有效额度，以下为 ' + escapeHtml(fmtMsgTime(q.updated_at)) + ' 的上次查询结果' : '本次刷新未取到有效额度，且暂无历史成功数据'}${q.error ? '。原因：' + escapeHtml(q.error) : ''}</div>` : ''}
        ${winHtml}
        ${renderCardForecastStrip(q, state.usageCache)}
        ${q.credits ? `<div class="quota-note mono">Credits 余额: ${escapeHtml(q.credits)}</div>` : ''}
        ${q.note && !(q.engine === 'agy' && q.stale && q.error) ? `<div class="quota-note">${escapeHtml(q.note)}</div>` : ''}
        ${renderMultiAccountQuotaSublist(q)}
        ${localStrip}
      </div>
    `;
  }

  let usageFeedback = null;

  let usageLoad = null;
  let usageSummaryCheckedAt = 0;
  const inSettingsUsage = () => !$('sheetOverlay')?.hidden && $('settingsPane')?.dataset?.tab === 'usage';
  const inStandaloneUsage = () => !$('sheetOverlay')?.hidden && Boolean($('sheetTitle')?.textContent?.includes('Usage'));
  const usageVisible = () => inSettingsUsage() || inStandaloneUsage();
  function usageBody() {
    if (inSettingsUsage()) return $('settingsPane').querySelector('.settings-pane-body');
    if (inStandaloneUsage()) return $('sheetBody');
  }
  function redrawUsageView() {
    const body = usageBody();
    if (!body) return;
    // 自动刷新时保留已展开的预算编辑器与未保存输入。
    const editors=[...body.querySelectorAll?.('.budget-editor[open]') || []];
    const active=document.activeElement;
    body.innerHTML = renderUsageSheetContent();
    if(state.usageTab!=='quotas')return;
    for(const editor of editors){
      const card=findProviderBudgetCard(editor.querySelector('form')?.dataset.budgetSave);
      const replacement=card?.querySelector('.budget-editor');
      if(!replacement)continue;
      replacement.replaceWith(editor);
      if(editor.contains(active))active.focus({preventScroll:true});
    }
  }

  function persistUsageSnapshot() {
    try { if (state.usageCache) localStorage.setItem(usageStorageKey, JSON.stringify(state.usageCache)); } catch (_) {}
  }

  function clearUsageSnapshot() {
    // 账号或授权变更时，旧的汇总与单卡请求均不得把旧账号写回。
    ++state.usageReqSeq;
    state.usageCache = null;
    state.usageStale = true;
    try { localStorage.removeItem(usageStorageKey); } catch (_) {}
    redrawUsageView();
    refreshOverview();
  }

  function applyUsageSummary(data) {
    state.usageCache = data;
    usageSummaryCheckedAt = Date.now();
    state.usageStale = false;
    persistUsageSnapshot();
  }

  function usageRefreshButton() {
    const phase = usageFeedback?.seq === state.usageReqSeq ? usageFeedback.phase : '';
    const busy = phase === 'busy';
    const label = busy ? '刷新中' : phase === 'done' ? '✓ 刷新完成' : phase === 'error' ? '刷新失败，重试' : '↻ 刷新';
    const tone = phase ? ` is-phase-${phase}` : '';
    return `<button type="button" class="soft-btn usage-refresh-btn${tone}${busy ? ' is-busy' : ''}" id="refreshUsageBtn" aria-live="polite" ${busy ? 'disabled aria-busy="true"' : ''}>${label}</button>`;
  }

  function beginUsageFeedback(seq) {
    const feedback = usageFeedback = {seq, phase:'busy'};
    redrawUsageView();
    return feedback;
  }

  function finishUsageFeedback(feedback, phase) {
    if (usageFeedback !== feedback) return;
    feedback.phase = phase;
    const update = () => {
      const btn = $('refreshUsageBtn');
      if (btn) btn.outerHTML = usageRefreshButton();
    };
    update();
    setTimeout(() => {
      if (usageFeedback !== feedback) return;
      usageFeedback = null;
      update();
    }, 2000);
  }

  function renderUsageSheetContent() {
    const tabNav = `
      <div class="usage-top-row">
        <div class="seg-tabs is-two" style="flex:1;">
          <button type="button" class="seg-tab ${state.usageTab === 'quotas' ? 'is-active' : ''}" data-usage-tab="quotas">官方账号配额</button>
          <button type="button" class="seg-tab ${state.usageTab === 'analytics' ? 'is-active' : ''}" data-usage-tab="analytics">Token 统计</button>
        </div>
        ${state.usageTab !== 'custom' ? usageRefreshButton() : ''}
      </div>
    `;

    if (state.usageTab === 'custom') {
      return `${tabNav}${renderCustomProvidersPane()}`;
    }

    const data = state.usageCache;
    if (!data) {
      return `${tabNav}<div style="padding:24px;text-align:center;color:var(--ink-3);">正在读取配额、积分与统计数据…</div>`;
    }

    if (state.usageTab === 'quotas') {
      const allQuotas = data.quotas || [];
      const an = data.analytics || {};
      const activeEngines = new Set([
        ...(an.by_engine || []).filter((x) => Number(x.turns || 0) > 0).map((x) => x.engine),
        ...Object.entries(an.all_time_by_engine || {}).filter(([, v]) => Number(v?.turns || 0) > 0).map(([k]) => k),
      ]);
      const primary = allQuotas.filter((q) => q.logged_in || activeEngines.has(q.engine));
      const idle = allQuotas.filter((q) => !q.logged_in && !activeEngines.has(q.engine));
      const primaryHtml = primary.map((q) => renderQuotaCard(q)).join('');
      const idleHtml = idle.length
        ? `<details class="usage-unauth-group"><summary><span>未登录项详情</span><span class="subtle-tag">${idle.length} 个未授权</span></summary><div class="usage-unauth-list">${idle.map((q) => renderQuotaCard(q)).join('')}</div></details>`
        : '';
      return `${tabNav}${renderProviderBudgets(data.custom_providers || state.customProviders)}${renderQuotaForecastCard(data)}${renderGatewayUsageCards(data.gateways)}${primaryHtml ? '<div class="breakdown-sec-title">已就绪与近期活跃服务</div>' + primaryHtml : ''}${idleHtml}`;
    }

    const an = data.analytics || { totals: {}, daily: [], by_engine: [] };
    const tot = an.totals || {};
    const daily = an.daily || [];
    const filter=state.usageEngineFilter, selected=(an.by_engine||[]).find(row=>row.engine===filter);
    const models=(an.by_model||data.by_model||[]).filter(row=>!filter||row.engine===filter);

    const engineRows = (an.by_engine || []).length
      ? an.by_engine.map((eb) => `
          <button type="button" class="share-row engine-filter" data-usage-engine-filter="${escapeHtml(eb.engine)}" aria-pressed="${eb.engine===filter}">
            <div class="share-top">
              <span class="share-label" style="font-weight:560;">${escapeHtml(cleanEngineTitle(eb.engine))} <span style="color:var(--ink-3);font-weight:400;">(${eb.turns} 轮 / 均耗时 ${(eb.avg_ms / 1000).toFixed(1)}s)</span></span>
              <span class="mono share-val">${fmtTokens(eb.tokens)} (${eb.share_pct}%) / ${fmtUsd(eb.cost_usd)}</span>
            </div>
            <div class="quota-bar-track"><div class="quota-bar-fill" style="width:${Math.max(2, eb.share_pct)}%;background:var(--accent);"></div></div>
          </button>
        `).join('')
      : `<div class="quota-note" style="padding:8px 4px;">所选时间范围内暂无已完成对话记录。</div>`;

    const exitRows = (data.exit_traffic || []).map((ex) => {
      const totalBytes = Number(ex.tx_bytes || 0) + Number(ex.rx_bytes || 0);
      return `
        <div class="share-row">
          <div class="share-top">
            <span class="share-label"><span class="live-dot ${ex.ok ? 'is-ok' : 'is-err'}" style="display:inline-block;margin-right:6px;"></span>${escapeHtml(ex.name)} ${ex.ip ? `<span class="mono" style="color:var(--ink-3);font-size:11.5px;">(${escapeHtml(ex.ip)})</span>` : ''}</span>
            <span class="mono share-val">${fmtBytes(totalBytes)} (${ex.total_conns || 0} 连)</span>
          </div>
        </div>
      `;
    }).join('');

    return `
      ${tabNav}
      <div class="kpi-grid-3">
        <div class="kpi-box">
          <div class="kpi-label">${state.usageDays}日总 Tokens</div>
          <div class="kpi-val mono">${fmtTokens(tot.total_tokens || 0)}</div>
          <div class="kpi-sub mono">今日 ${fmtTokens(tot.today_tokens || 0)} <span class="usage-badge">${usageDelta(daily,'tokens')}</span></div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">缓存命中率</div>
          <div class="kpi-val mono">${tot.cache_hit_pct || 0}%</div>
          <div class="kpi-sub mono">命中 ${fmtTokens(tot.cached_tokens || 0)}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">等效 API 价值</div>
          <div class="kpi-val mono">${fmtUsd(tot.cost_usd || 0)}</div>
          <div class="kpi-sub mono">共 ${tot.turns || 0} 轮回复</div>
        </div>
      </div>

      <div class="chart-card usage-trend-card">
        <div class="chart-head">
          <div class="chart-head-left"><strong>每日用量趋势</strong><span class="usage-badge">全引擎汇总</span><span class="usage-badge" title="Tokens 较昨日变化">${usageDelta(daily,'tokens')}</span></div>
          <div class="chart-head-controls">
            <div class="effort-pills is-seg-group">
              <button type="button" class="mini-seg ${state.usageDays === 7 ? 'is-active' : ''}" data-usage-days="7" aria-pressed="${state.usageDays === 7}">7天</button>
              <button type="button" class="mini-seg ${state.usageDays === 30 ? 'is-active' : ''}" data-usage-days="30" aria-pressed="${state.usageDays === 30}">30天</button>
            </div>
          </div>
        </div>
        ${renderTrendSvg(daily)}
        ${renderTrendPanel(daily,tot)}
      </div>

      <div class="breakdown-sec-title">模型服务消耗分布</div>
      ${engineRows}
      ${filter?`<div class="filter-summary">${escapeHtml(cleanEngineTitle(filter))} · ${fmtTokens(selected?.tokens||0)} Tokens · ${fmtUsd(selected?.cost_usd||0)} · ${positive(selected?.turns)} 轮 <button class="soft-btn" data-usage-engine-filter="">清除筛选</button></div>`:''}
      ${modelRanking(models)}<details class="chart-card usage-bill-details"><summary class="usage-bill-sum"><h4>按具体模型计费排行</h4><span class="usage-bill-hint">展开费率明细 ▾</span></summary>${modelBill(models)}</details>

      <div class="breakdown-sec-title">本地防漏出口网关累计流量</div>
      ${exitRows}
    `;
  }

  async function openUsageSheet(forceRefresh = false, initialTab = '') {
    if (initialTab) state.usageTab = initialTab;
    // 本地快照仍可首帧显示，久未打开时让后台有机会预热连接。
    if (Date.now() - usageSummaryCheckedAt >= 15000) state.usageStale = true;
    openSheet('用量与配额 (Usage)', renderUsageSheetContent(), true);
    return refreshUsageView(forceRefresh);
  }

  async function refreshUsageView(forceRefresh = false, forceQuota = forceRefresh) {
    const days = state.usageDays;
    const fetchNeeded = !state.usageCache || state.usageStale || forceRefresh || forceQuota || state.usageCache.analytics?.days !== days;
    if (!fetchNeeded) return true;
    const active = usageLoad?.seq === state.usageReqSeq ? usageLoad : null;
    // 配额强刷可取代普通汇总；手动刷统计不加入已在途的远端强刷。
    const parallelStats = forceRefresh && !forceQuota && active?.force;
    if (active && (!forceQuota || active.force) && !parallelStats) {
      if (forceRefresh && (usageFeedback?.seq !== active.seq || usageFeedback.phase !== 'busy')) {
        const feedback = beginUsageFeedback(active.seq);
        void active.promise.then(ok => finishUsageFeedback(feedback, ok ? 'done' : 'error'));
      }
      return active.promise;
    }
    const seq = parallelStats ? active.seq : ++state.usageReqSeq, budgetRev = providerBudgetRevision;
    const flight = {seq, force:forceQuota};
    if (!parallelStats) usageLoad = flight;
    const feedback = forceRefresh ? beginUsageFeedback(seq) : null;
    flight.promise = (async () => {
      let phase = 'error';
      try {
        const res = await apiFetch(`/api/usage/summary?days=${days}&force_quota=${forceQuota ? 'true' : 'false'}`, {silent:true});
        if (seq !== state.usageReqSeq) return false;
        if (budgetRev !== providerBudgetRevision) res.custom_providers = state.customProviders;
        if (parallelStats) {
          const stats = {analytics:res.analytics, exit_traffic:res.exit_traffic, custom_providers:res.custom_providers};
          active.stats = stats;
          if (state.usageCache) {
            state.usageCache = {...state.usageCache, ...stats};
            persistUsageSnapshot();
          } else {
            applyUsageSummary(res);
          }
        } else {
          applyUsageSummary(flight.stats ? {...res, ...flight.stats, custom_providers:res.custom_providers} : res);
        }
            if (res.custom_providers) state.customProviders = res.custom_providers;
        refreshOverview();
        redrawUsageView();
        phase = 'done';
        return true;
      } catch (err) {
        if (seq === state.usageReqSeq && usageVisible() && state.usageTab !== 'custom' && !state.usageCache) {
          usageBody().innerHTML = `<div class="err-banner">${escapeHtml(err.message)}</div>`;
        }
        return false;
      } finally {
        if (usageLoad === flight) usageLoad = null;
        if (feedback) finishUsageFeedback(feedback, phase);
      }
    })();
    return flight.promise;
  }

  let keyDraft = {};
  function openGlmKeySheet(config=state.glmConfig, account=config.account || 'default') {
    keyDraft={engine:'glm',config,account};
    state.glmDraftSite = config.site || 'cn';
    renderGlmKeySheet();
  }

  function renderGlmKeySheet() {
    const site = state.glmDraftSite;
    openSheet(
      '配置智谱密钥 · '+accountName('glm',keyDraft.account),
      `<div style="font-size:12.5px;color:var(--ink-2);line-height:1.55;">
         填入智谱<strong>个人/团队编程套餐 (Coding Plan)</strong> 专属 API Key，系统通过隔离环境驱动原生 Claude CLI（绝不污染官方 Claude 账号），并实时展示 5h 与周限额百分比进度条。
       </div>
       <div>
         <span class="field-label">套餐所属站点</span>
         <div class="effort-pills">
           <button type="button" class="mini-seg ${site === 'cn' ? 'is-active' : ''}" data-glm-site="cn">国内站 (open.bigmodel.cn)</button>
           <button type="button" class="mini-seg ${site === 'intl' ? 'is-active' : ''}" data-glm-site="intl">国际站 (api.z.ai)</button>
         </div>
       </div>
       <form id="glmKeyForm" style="display:flex;flex-direction:column;gap:10px;">
         <input id="glmKeyInp" type="password" class="clean-input mono" placeholder="${keyDraft.config.has_key ? '当前已配置 ' + escapeHtml(keyDraft.config.masked_key) + '（输入新 Key 覆盖）' : '粘贴智谱 Coding Plan API Key'}" />
         <div style="display:flex;justify-content:space-between;gap:8px;">
           ${keyDraft.config.has_key ? `<button type="button" class="soft-btn is-danger" id="clearGlmKeyBtn">清除已存密钥</button>` : `<span></span>`}
           <button type="submit" class="solid-btn">保存并同步配额</button>
         </div>
       </form>`
    );
  }

  function openKimiKeySheet(config=state.kimiConfig, account=config.account || 'default') {
    keyDraft={engine:'kimi',config,account};
    openSheet(
      '配置 Kimi 授权 · '+accountName('kimi',keyDraft.account),
      `<div style="font-size:12.5px;color:var(--ink-2);line-height:1.55;">
         Kimi Code 支持两种方式：点击下方<strong>终端扫码登录</strong>运行官方 <code>kimi login</code>，或直接粘贴控制台 <code>sk-kimi-...</code> 密钥，两者均支持实时读取 5h 与周限额百分比。
       </div>
       <div style="display:flex;gap:8px;">
         <button type="button" class="soft-btn is-accent" data-login-engine="kimi">打开内置终端扫码 (kimi login)</button>
       </div>
       <form id="kimiKeyForm" style="display:flex;flex-direction:column;gap:10px;padding-top:6px;border-top:1px solid var(--line);">
         <input id="kimiKeyInp" type="password" class="clean-input mono" placeholder="${config.has_key ? '当前已配置 ' + escapeHtml(config.masked_key) + '（输入新 Key 覆盖）' : '或粘贴 sk-kimi-... 专属密钥'}" />
         <div style="display:flex;justify-content:space-between;gap:8px;">
           ${config.has_key ? `<button type="button" class="soft-btn is-danger" id="clearKimiKeyBtn">清除密钥</button>` : `<span></span>`}
           <button type="submit" class="solid-btn">保存密钥</button>
         </div>
       </form>`
    );
  }

  function billingTable(headers,rows) {
    return `<div class="bill-scroll"><table><thead><tr>${headers.map(label=>`<th>${escapeHtml(label)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  function modelBill(rows) {
    const normalized = [...rows].map(row => {
      // 自定义渠道直接展示服务端已应用倍率的费率和逐轮费用。
      if(row.engine?.startsWith('custom_') && row.pricing && typeof row.cost_usd==='number')
        return {row,price:row.pricing,cost:row.cost_usd,known:row.cost_known};
      const calc = calcModelCostUsd(row.model, row.engine, row.input_tokens, row.cached_tokens, row.output_tokens, row.cost_usd);
      const price = calc.pricing.pricing_known ? calc.pricing : (row.pricing?.pricing_known ? row.pricing : calc.pricing);
      const cost = calc.pricing.pricing_known ? calc.cost : (row.cost_usd > 0 ? row.cost_usd : calc.cost);
      const known = calc.pricing.pricing_known || (row.cost_known ?? calc.known ?? price.pricing_known);
      return { row, price, cost, known };
    }).sort((a, b) => b.cost - a.cost);
    return billingTable(['引擎 / 模型','轮次','新增输入 / 缓存 / 输出','新增输入 / 缓存 / 输出（$/M）','小计'], normalized.map(({ row, price, cost, known }) => {
      const input=positive(row.input_tokens), cached=Math.min(input,positive(row.cached_tokens));
      const counts=[input-cached,cached,positive(row.output_tokens)].map(n=>n.toLocaleString('en-US')).join(' / ');
      const rates=price.pricing_known?[price.in_per_1m,price.cache_per_1m,price.out_per_1m].join(' / '):'—';
      return [[row.engine,row.model||'默认'].filter(Boolean).join(' / '),row.turns??row.turn_count??0,counts,rates,costLabel(cost,known)];
    }));
  }
  async function openContextBreakdownSheet() {
    let messages=state.messages;
    if(historyPage.before!=null || messages.some(message=>message.trace_deferred)){
      const epoch=navigation, path=historyPath();
      try {const data=await apiFetch(path+'?peek=1');if(epoch!==navigation || path!==historyPath())return;messages=mergeMeterDetail(data);}
      catch(err){showToast(err.message);return;}
    }
    const ctx=computeActiveContextStats(messages), groups=new Map();
    const phases=Object.fromEntries(phaseKeys.map(key=>[key,{tokens:0,cost_usd:0,estimated:false}]));
    const turns=messages.filter(m=>m.role==='assistant').map((m,index)=>{
      const sm=ensureStageMetrics(m),key=JSON.stringify([m.engine,m.model]);
      for(const phase of phaseKeys){const total=phases[phase],part=sm.phases[phase];total.tokens+=part.tokens;total.cost_usd+=part.cost_usd;total.estimated ||= part.estimated;}
      if(!groups.has(key))groups.set(key,{engine:m.engine,model:m.model,pricing:sm.pricing,cost_known:true,turns:0,input_tokens:0,cached_tokens:0,output_tokens:0,cost_usd:0});
      const group=groups.get(key); group.turns++;group.cost_known &&= sm.cost_known;
      for(const field of ['input_tokens','cached_tokens','output_tokens','cost_usd'])group[field]+=sm[field];
      return [index+1,fmtMsgTime(m.created_at),m.model||m.engine,fmtDuration(m.duration_ms),usageLabel(sm),...phaseKeys.map(phase=>fmtTokens(sm.phases[phase].tokens)),costLabel(sm.cost_usd,sm.cost_known)];
    });
    const panel=(title,html)=>`<section class="chart-card"><h4>${title}</h4>${html}</section>`;
    openSheet('当前会话上下文与账单',`<div class="kpi-grid-3">${[['当前上下文',fmtTokens(ctx.activeUsed)+(ctx.win.known?' / '+fmtWindowTokens(ctx.ctxLimit):'')+' · '+ctx.win.label],['窗口占用比',ctx.pct==null?'未知':ctx.pct.toFixed(1)+'%'],['本会话费用（参考费率估算）',costLabel(ctx.totalCost,ctx.costKnown)]].map(([label,value])=>`<div class="kpi-box"><div class="kpi-label">${label}</div><div class="kpi-val is-compact mono">${value}</div></div>`).join('')}</div><p class="quota-note">当前上下文优先按末步请求计算；下方为全会话累计消耗。</p>${panel('四阶段累计用量与费用',stageGrid(phases,ctx.costKnown))}${panel('按模型分类计费账单',modelBill(groups.values()))}${panel('逐轮阶段明细',billingTable(['轮次','时间','模型','耗时','用量来源','输入','思考','工具','正文','费用'],turns))}`,true);
  }

  // Factory 官方目录快照，仅用于选模展示；普通版与快速版按完整 ID 分开。
  const factoryCatalogRates = new Map(Object.entries({
    "claude-fable-5.2": 3.2,
    "claude-fable-5.1": 4,
    "claude-fable-5": 4,
    "claude-opus-5-5": 1.6,
    "claude-opus-5-5-fast": 3.2,
    "claude-opus-5": 2,
    "claude-opus-5-fast": 4,
    "claude-opus-4-8": 2,
    "claude-opus-4-8-fast": 4,
    "claude-opus-4-7": 2,
    "claude-opus-4-6": 2,
    "claude-opus-4-5-20251101": 2,
    "claude-sonnet-5-5": 0.8,
    "claude-sonnet-5": 0.8,
    "claude-sonnet-4-6": 1.2,
    "claude-sonnet-4-5-20250929": 1.2,
    "claude-haiku-5-5": 0.04,
    "claude-haiku-4-5-20251001": 0.4,
    "gpt-5.4": 1,
    "gpt-5.4-fast": 2,
    "gpt-5.4-mini": 0.3,
    "gpt-5.4-mini-fast": 0.6,
    "gpt-5.3-codex": 0.7,
    "gpt-5.3-codex-fast": 1.4,
    "gpt-5.2": 0.7,
    "gemini-3.1-pro-preview": 0.8,
    "gemini-3.8-flash": 0.3,
    "gemini-3.7-flash": 0.3,
    "gemini-3.6-flash": 0.6,
    "gemini-3.5-flash": 0.6,
    "gemini-3-flash-preview": 0.2,
    "grok-4.7": 0.8,
    "grok-4.6": 0.8,
    "grok-4.5": 0.8,
    "inkling": 0.4,
    "mistral-large-4": 0.544,
    "mistral-medium-3.5": 0.6,
    "glm-5.3-flash": 0.06,
    "glm-5.3": 0.56,
    "glm-5.2": 0.56,
    "glm-5.2-fast": 0.84,
    "kimi-k3.1-pro": 0.8,
    "kimi-k3": 1.2,
    "qwen3.8-max": 0.8,
    "nemotron-3.5-super": 0.08,
    "nemotron-3-ultra": 0.24,
    "deepseek-v4.1-flash-1017": 0.12,
    "deepseek-v4.1-flash": 0.12,
    "deepseek-v4-flash-0731": 0.176,
    "deepseek-v4-pro": 0.528,
    "minimax-m3.1-flash": 0.06,
    "minimax-m3": 0.12,
    "muse-spark-1.3": 0.5,
    "muse-spark-1.2": 0.5,
    "beam-1.0": 0.52,
    "minimax-m2.7": 0.12,
  }));

  // 模型选择、设置、账户管理与会话历史。
  function modelRateSuffix(engine, model) {
    if (engine === 'droid' && factoryCatalogRates.has(model?.id)) return ` · ${factoryCatalogRates.get(model.id)}×`;
    return '';
  }

  function formatRecentModelLabel(item) {
    const spec = getEngineSpec(item.engine);
    const engTitle = shortTabTitle(item.engine);
    let mLbl = '默认';
    if (item.model) {
      const found = ((spec && spec.preset_models) || []).find((x) => x.id === item.model);
      mLbl = found ? found.label + modelRateSuffix(item.engine, found) : item.model;
    }
    return `${engTitle} · ${mLbl}${item.effort ? ' (' + item.effort + ')' : ''}`;
  }

  function effortLabel(value) {
    return ({minimal: '极低', low: '低', medium: '中', high: '高', xhigh: '极高', max: '最高', ultra: '超高'})[value] || value || '默认';
  }

  function effortsForSelection(engId, modelId, spec=getEngineSpec(engId)) {
    const model=spec.preset_models?.find(item=>item.id===modelId);
    if(engId==='agy' && (depthSuffix.test(modelId)||/orchestrator/i.test(modelId)))return [''];
    return model?.efforts || spec.efforts || ['', 'low', 'medium', 'high'];
  }
  function normalizeEffort(){
    if(!state.engines.some(engine=>engine.id===state.selectedEngine)) return;
    const levels=effortsForSelection(state.selectedEngine,state.selectedModel);
    if(levels.includes(state.selectedEffort)) return;
    const rank=['','minimal','low','medium','high','xhigh','max','ultra'];
    const distance=level=>Math.abs(rank.indexOf(level)-rank.indexOf(state.selectedEffort));
    state.selectedEffort=levels.includes('')?'':levels.slice().sort((left,right)=>distance(left)-distance(right))[0] || '';
  }

  const depthOrder = ['','minimal','low','medium','high','xhigh','max','ultra'];
  const depthSuffix = /-(minimal|low|medium|high|xhigh|max|ultra)$/i;
  const depthName = value => ({xhigh:'XHigh',low:'Low',medium:'Medium',high:'High',minimal:'Minimal',max:'Max',ultra:'Ultra'})[value] || '';
  const cleanModelName = name => name.replace(/(?:\s*\((?:minimal|low|medium|high|xhigh|extra high|max|ultra)\))+$/i,'').trim();
  function groupEngineModels(engId, models, spec) {
    const families = new Map();
    for (const model of models) {
      if (engId !== 'agy' || !depthSuffix.test(model.id) || /orchestrator/i.test(model.id)) continue;
      const base=model.id.replace(depthSuffix,'');
      if (!families.has(base)) families.set(base,[]);
      families.get(base).push(model);
    }
    return models.flatMap(model => {
      const base=model.id.replace(depthSuffix,''), variants=families.get(base);
      const grouped=depthSuffix.test(model.id) && variants?.length>1;
      if(grouped && variants[0]!==model) return [];
      const options=grouped
        ? variants.map(item=>({id:item.id,level:item.id.match(depthSuffix)[1].toLowerCase()})).sort((a,b)=>depthOrder.indexOf(a.level)-depthOrder.indexOf(b.level))
        : effortsForSelection(engId,model.id,spec).map(level=>({id:model.id,level}));
      const label=cleanModelName(model.label || model.id || '默认模型');
      return [{id:model.id,label:grouped?label.replace(depthSuffix,''):label,grouped,options,tag:model.tag,rate:modelRateSuffix(engId,model).replace(/^ · /,'')}];
    });
  }
  let modelMenu=null;
  function positionModelMenu(){
    if(modelMenu)placeComposerPopover($('modelPopover'),$('modelChipBtn').getBoundingClientRect(),document.querySelector('.composer-island').getBoundingClientRect());
  }
  function closeModelMenu(focus=false){
    if(!modelMenu)return;
    modelMenu=null;$('modelPopover').hidden=true;$('modelChipBtn').setAttribute('aria-expanded','false');
    if(focus)$('modelChipBtn').focus();
  }
  function commitModel(engine,model,effort){
    Object.assign(state,{selectedEngine:engine,selectedModel:model,selectedEffort:effort});
    rememberModelChoice();syncControlsUI();closeModelMenu(true);
  }
  function hideModelDepth(){
    const pop=$('modelPopover');
    pop.querySelector('.depth-menu')?.remove();
    pop.querySelector('[aria-expanded="true"]')?.setAttribute('aria-expanded','false');
  }
  function showModelDepth(row){
    const pop=$('modelPopover'),group=modelMenu.groups[Number(row.dataset.group)];
    hideModelDepth();
    if(!group.options.some(opt=>opt.level))return;
    row.setAttribute('aria-expanded','true');
    const sub=document.createElement('div');sub.className='depth-menu';
    sub.innerHTML='<strong>思考深度</strong>'+group.options.map((option,index)=>`<button type="button" data-level="${index}" data-parent="${row.dataset.group}" aria-pressed="${option===group.current}">${option.level==='xhigh'?'Extra High':depthName(option.level)||'默认'} <span>${option===group.current?'✓':''}</span></button>`).join('');
    if(matchMedia('(max-width:640px), (pointer:coarse)').matches)row.after(sub);
    else {pop.append(sub);const rect=row.getBoundingClientRect(),box=pop.getBoundingClientRect();sub.style.position='fixed';sub.style.left=Math.max(8,Math.min(innerWidth-sub.offsetWidth-8,box.right+sub.offsetWidth+14<=innerWidth?box.right+6:box.left-sub.offsetWidth-6))+'px';sub.style.top=Math.max(8,Math.min(rect.top,innerHeight-sub.offsetHeight-8))+'px';}
  }
  function openEffortSheet(){openModelSheet(state.selectedEngine,true);}
  function modelMenuSnapshot(engine){
    const spec=state.engines.find(row=>row.id===engine), group=engineGroup(engine);
    return JSON.stringify([
      state.selectedEngine,state.selectedModel,state.selectedEffort,state.uiPrefs.show_unauth_engines,
      nativeCliEngines().map(row=>[row.id,row.logged_in]),group.active,
      group.items.map(row=>[row.id,row.name,Boolean(gatewayAccountBinding(engine,row.id))]),
      spec?.default_model,spec?.efforts,spec?.preset_models?.map(row=>[row.id,row.label,row.tag||'',row.efforts])
    ]);
  }

  function openModelSheet(tabEngine,expand=false){
    closeMeter();
    closeModePopover();
    const requested=typeof tabEngine==='string'?tabEngine:state.selectedEngine;
    const {engine:engId}=restoreCliChoice(requested);
    const pop=$('modelPopover'),spec=nativeCliEngines().find(row=>row.id===engId) || {id:engId};
    const saved=engId===state.selectedEngine?{model:state.selectedModel,effort:state.selectedEffort}:state.uiPrefs.engine_models?.[engId]||{};
    const models=[...(spec.preset_models||[])], account=engineGroup(engId).active, binding=gatewayAccountBinding(engId,account);
    const selected=validAccountModel(spec,saved.model,binding);
    if(!models.some(model=>model.id===selected))models.unshift({id:selected,label:selected||'默认模型'});
    const groups=groupEngineModels(engId,models), all=Boolean(modelMenu?.all);
    const native=nativeCliEngines();
    const engines=native.filter(engine=>all || state.uiPrefs.show_unauth_engines || engine.logged_in===true || [engId,state.selectedEngine].includes(engine.id));
    const hiddenCount=native.length-engines.length;
    const recent=(state.uiPrefs.recent_models||[]).filter(item=>{
      const row=engines.find(engine=>engine.id===item.engine);
      return row && (!row.gateway_binding || row.preset_models?.some(model=>model.id===item.model));
    }).slice(0,3);
    modelMenu={engId,groups,all,recent,snapshot:modelMenuSnapshot(engId)};
    const tabs=engines.map(engine=>`<button type="button" data-model-tab="${escapeHtml(engine.id)}" aria-pressed="${engine.id===engId}"><i class="live-dot ${engine.logged_in?'is-ok':'is-warn'}"></i>${escapeHtml(shortTabTitle(engine.id))}</button>`).join('');
    const accounts=renderCliAccountChoices(engId,account,'model-account');
    const rows=groups.map((group,index)=>{
      const active=group.id===selected || group.options.some(option=>option.id===selected);
      group.current=group.options.find(option=>group.grouped?option.id===selected:active && option.level===(saved.effort||''))||group.options[0];
      const adjustable=group.options.some(opt=>opt.level),level=group.current?.level;
      return `<button type="button" class="model-opt-row" data-group="${index}" data-mod-search="${escapeHtml([group.label,group.id,group.tag||'',group.rate||'',...group.options.map(opt=>opt.id)].join(' ').toLowerCase())}" title="${escapeHtml(group.tag||group.id)}" ${adjustable?'aria-expanded="false"':''} aria-current="${active}"><span>${escapeHtml(group.label)}${group.rate?` <span class="model-rate-badge mono">${escapeHtml(group.rate)}</span>`:''}</span><small>${adjustable?(depthName(level)||'默认')+' ›':active?'✓':''}</small></button>`;
    }).join('');
    const footerHtml=hiddenCount
      ? `<footer><span>已隐藏 ${hiddenCount} 个未登录项</span><button type="button" data-all-models>临时展开</button><button type="button" data-settings="auth">管理模型与账号 →</button></footer>`
      : `<footer><button type="button" class="is-full" data-settings="auth">管理模型与账号 →</button></footer>`;
    pop.innerHTML=`<div class="model-tabs">${tabs}</div>${accounts}${recent.length?`<div class="model-recent">最近常用 ${recent.map((item,index)=>`<button type="button" data-recent="${index}">${escapeHtml(formatRecentModelLabel(item))}</button>`).join('')}</div>`:''}${!spec.logged_in?`<div class="model-auth">尚未授权 <button type="button" data-auth-action="${escapeHtml(engId)}">去授权</button></div>`:''}${groups.length>6?'<input id="modelFilterInp" class="clean-input" type="search" autocomplete="off" spellcheck="false" placeholder="搜索模型" aria-label="搜索模型">':''}<div class="model-pop-list">${rows}<div class="model-empty-hint" hidden>无匹配模型</div></div><details class="manual-model"><summary>输入模型 ID</summary><form id="customModelForm"><input id="customModelInp" required class="clean-input" aria-label="模型 ID" placeholder="模型 ID"><button data-custom-eng="${escapeHtml(engId)}">使用</button></form></details>${footerHtml}`;
    closeSheet();pop.hidden=false;$('modelChipBtn').setAttribute('aria-expanded','true');positionModelMenu();
    if(modelAccountSwitch?.engine===engId)setModelAccountBusy(pop,true);
    pop.querySelector('.model-tabs [aria-pressed="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
    const filterInp=pop.querySelector('#modelFilterInp'),row=pop.querySelector('[aria-current="true"]');
    // 非触屏设备优先聚焦搜索框，让模型较多的服务可直接输入筛选；触屏或没有搜索框时仍聚焦当前行。
    if(filterInp && !isTouchLayout())filterInp.focus({preventScroll:true});else row?.focus({preventScroll:true});
    row?.scrollIntoView({block:'nearest'});if(expand && row)showModelDepth(row);
  }
  let modelAccountSwitch=null;
  function setModelAccountBusy(pop,busy){
    const choices=pop.querySelector('.cli-account-choices');
    choices?.setAttribute('aria-busy',String(busy));
    choices?.querySelectorAll('button').forEach(button=>{button.disabled=busy;});
    const status=choices?.querySelector('[role=status]');
    if(status)status.textContent=busy?'正在切换账号…':'';
  }

  async function switchModelAccount(account){
    if(!modelMenu || modelAccountSwitch)return;
    const {engId:engine}=modelMenu, pop=$('modelPopover');
    if(engineGroup(engine).active===account)return;
    const request=modelAccountSwitch={engine,account};
    setModelAccountBusy(pop,true);
    try{
      const group=await apiFetch(accountUrl(engine)+'/switch',{method:'POST',body:JSON.stringify({account})});
      const refresh=accountChanged(engine,group);
      if(gatewayAccountCatalog(engine,account) || nativeAccountCatalogs.has(engine)){
        void refresh;
      }else if(!await refresh){
        throw new Error('账号已切换，模型目录刷新失败，请在设置中刷新状态');
      }
    }catch(error){
      showToast(error.message || '切换账号失败');
    }finally{
      if(modelAccountSwitch===request)modelAccountSwitch=null;
      if(modelMenu?.engId===engine){
        setModelAccountBusy(pop,false);
        pop.querySelector('[data-model-account][aria-pressed="true"]')?.focus({preventScroll:true});
      }
    }
  }

  function bindModelMenu(){
    const pop=$('modelPopover');
    pop.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button)return;
      const {modelTab,modelAccount,group,level,parent}=button.dataset;
      if(modelAccount){void switchModelAccount(modelAccount);return;}
      if(modelAccountSwitch?.engine===modelMenu?.engId && (group!==undefined || level!==undefined || button.dataset.recent!==undefined))return;
      if(button.hasAttribute('data-all-models')){modelMenu.all=true;openModelSheet(modelMenu.engId);return;}
      if(button.dataset.settings){closeModelMenu();openSettingsSheet(button.dataset.settings);return;}
      if(button.dataset.recent!==undefined){const item=modelMenu.recent[button.dataset.recent];commitModel(item.engine,item.model,item.effort||'');return;}
      if(modelTab){openModelSheet(modelTab);return;}
      if(level!==undefined){const item=modelMenu.groups[parent], opt=item.options[level];commitModel(modelMenu.engId,opt.id,item.grouped?'':opt.level);return;}
      if(group!==undefined){const item=modelMenu.groups[group];if(item.options.some(opt=>opt.level))showModelDepth(button);else commitModel(modelMenu.engId,item.id,'');return;}
      if(!button.closest('form'))closeModelMenu();
    });
    pop.addEventListener('pointerover',event=>{const row=event.target.closest('[data-group]');if(row && !row.hidden && !row.contains(event.relatedTarget) && matchMedia('(min-width:641px) and (pointer:fine)').matches)showModelDepth(row);});
    // 输入筛选与 Enter 快捷选模统一在 90_events_init.js 的委托监听中处理，避免重复绑定。
    pop.addEventListener('input',hideModelDepth);
    pop.addEventListener('scroll',event=>{if(event.target.matches('.model-pop-list')&&!matchMedia('(max-width:640px), (pointer:coarse)').matches)hideModelDepth();},true);
    document.addEventListener('pointerdown',event=>{if(!pop.contains(event.target)&&!$('modelChipBtn').contains(event.target))closeModelMenu();});
    document.addEventListener('keydown',event=>{if(modelMenu&&event.key==='Escape'){event.stopImmediatePropagation();closeModelMenu(true);}},true);
    window.addEventListener('resize',()=>{if(modelMenu){hideModelDepth();positionModelMenu();}});
  }

  function exitContent(forPty = false) {
    const items = forPty ? state.exits.filter((x) => x.id !== 'auto') : state.exits;
    const currentId = forPty ? state.ptyExitId : state.selectedExit;

    const listHtml = items.map((ex) => {
      const pr = ex.probe || {};
      const sel = currentId === ex.id;
      const dotCls = pr.ok === false ? 'is-err' : 'is-ok';
      const sub = ex.id === 'auto'
        ? '使用当前引擎或 API 渠道的默认出口'
        : (pr.ok ? `${pr.ip} / ${pr.loc || 'US'} / ${pr.latency_ms}ms` : `离线 (${pr.error || '不可达'})`);
      const attr = forPty ? `data-set-pty-exit="${escapeHtml(ex.id)}"` : `data-set-exit="${escapeHtml(ex.id)}"`;
      return `
        <button type="button" class="option-row ${sel ? 'is-selected' : ''}" ${attr}>
          <div class="opt-main">
            <div class="opt-title"><span class="live-dot ${dotCls}"></span><span>${escapeHtml(ex.name)}</span></div>
            <div class="opt-sub mono">${escapeHtml(sub)}</div>
          </div>
          ${sel ? '<span class="opt-check">✓</span>' : ''}
        </button>
      `;
    }).join('');

    return `<div class="sheet-sec-bar">
         <span class="sheet-sec-hint">代理保护已启用，线路异常时自动阻断连接以防直连泄露</span>
         <button type="button" class="soft-btn is-sm" id="reprobeBtn"><span class="btn-ic">${ICONS.refresh}</span><span>检测连通性</span></button>
       </div>
       <div class="option-list">${listHtml}</div>`;
  }

  function pinFolderToSidebar(wsPath) {
    const np = normWsPath(wsPath);
    const list = (state.uiPrefs.sidebar_folders || []).filter((x) => normWsPath(x) !== np);
    list.unshift(wsPath);
    const collapsed = (state.uiPrefs.collapsed_folders || []).map(normFolderKey).filter((key) => key !== np);
    saveUiPrefs({ sidebar_folders: list, collapsed_folders: collapsed, ...sidebarGroupPatch('project') });
  }

  function openAddFolderSheet() {
    const activePaths = new Set([
      ...state.threads.map((t) => normWsPath(t.workspace_dir)),
      ...(state.uiPrefs.sidebar_folders || []).map(normWsPath)
    ]);
    const hiddenWorkspaces = (state.workspaces || []).filter((w) => !activePaths.has(normWsPath(w.path)));

    const presetRows = hiddenWorkspaces.length
      ? `<div style="display:flex;flex-direction:column;gap:5px;">
           <span class="field-label">添加到侧边栏的已有工作区（点击即显示在侧栏并可发起对话）：</span>
           <div class="option-list">
             ${hiddenWorkspaces.map((w) => `
               <button type="button" class="option-row" data-pin-ws="${escapeHtml(w.path)}">
                 <div class="opt-main">
                   <div class="opt-title"><span class="ws-folder-ic">${ICONS.folder}</span><span>${escapeHtml(workspaceDisplayName(w.name))}</span></div>
                   <div class="opt-sub mono">${escapeHtml(w.path)}</div>
                 </div>
                 <span class="soft-btn is-sm is-accent">+ 添加</span>
               </button>
             `).join('')}
           </div>
         </div>`
      : `<div class="quota-note">当前所有预设工作区均已显示在侧栏文件夹列表中。</div>`;

    openSheet(
      '添加工作区文件夹到侧边栏',
      `${presetRows}
       <form id="addWsForm" class="custom-form-box" style="margin-top:4px;">
         <div style="font-weight:600;font-size:13px;">新建或指定宿主机文件夹</div>
         <div class="form-grid-2">
           <div>
             <label class="field-label" for="wsNameInp">文件夹显示名称（可选）</label>
             <input id="wsNameInp" class="clean-input" placeholder="如：前端重构 / 算法实验" autocomplete="off" />
           </div>
           <div>
             <label class="field-label" for="wsPathInp">文件夹名或绝对路径</label>
             <input id="wsPathInp" class="clean-input mono" placeholder="如 my-proj 或 /opt/projects/my-project" required autocomplete="off" />
           </div>
         </div>
         <div class="quota-note">直接填名称（如 <code>my-proj</code>）将自动创建在 <code>workspaces/my-proj</code>；也可填 <code>/</code> 开头的任意宿主机目录。</div>
         <div style="display:flex;justify-content:flex-end;">
           <button type="submit" class="solid-btn">创建并加入侧栏</button>
         </div>
       </form>`
    );
  }

  function openWorkspaceSheet() {
    const listHtml = state.workspaces.map((w) => {
      const sel = normWsPath(w.path) === normWsPath(state.workspaceDir);
      return `
        <button type="button" class="option-row ${sel ? 'is-selected' : ''}" data-set-ws="${escapeHtml(w.path)}">
          <div class="opt-main">
            <div class="opt-title">${escapeHtml(workspaceDisplayName(w.name))}</div>
            <div class="opt-sub mono">${escapeHtml(w.path)}</div>
          </div>
          ${sel ? '<span class="opt-check">✓</span>' : ''}
        </button>
      `;
    }).join('');

    openSheet(
      '宿主机本地工作目录 (Agent 读写根路径)',
      `<div class="option-list">${listHtml}</div>
       <form id="addWsForm" style="display:flex;gap:8px;padding-top:6px;border-top:1px solid var(--line);">
         <input id="wsPathInp" class="clean-input mono" placeholder="文件夹名 或 /opt/projects/my-project" required />
         <button type="submit" class="solid-btn">添加</button>
       </form>`
    );
  }

  const settingsTabs={general:'通用与外观',auth:'模型与账号',network:'网络与本机',system:'安全与工具',usage:'用量与配额'};
  const settingsMeta={
    usage:{icon:'chart',desc:'官方账号实时额度、5h/周容量预测、本机网关与 Token 账单统计'},
    general:{icon:'sun',desc:'界面主题、对话宽度、通知提醒与发送方式'},
    auth:{icon:'key',desc:'管理官方账号登录、API Key 接入与本机网关'},
    network:{icon:'globe',desc:'切换 AI 代理出口线路与电脑端会话同步'},
    system:{icon:'lock',desc:'访问口令保护、宿主机终端、客户端下载与管理后台'},
  };
  function settingChoice(title,key,current,choices,hint=''){
    return `<div class="setting-choice"><div class="setting-copy"><strong>${title}</strong>${hint?`<small>${hint}</small>`:''}</div><div class="setting-seg" role="group" aria-label="${title}">${choices.map(([value,label,ic])=>`<button type="button" data-setting="${key}" data-value="${value}" aria-pressed="${String(current)===String(value)}">${ic?`<span class="seg-ic">${ICONS[ic]}</span>`:''}<span>${label}</span></button>`).join('')}</div></div>`;
  }
  function settingToggle(title,key,checked,hint='',attr='data-setting'){
    const on=Boolean(checked);
    return `<div class="setting-choice is-toggle"><div class="setting-copy"><strong>${title}</strong>${hint?`<small>${hint}</small>`:''}</div><button type="button" class="setting-switch" role="switch" aria-checked="${on}" aria-label="${title}" ${attr}="${key}" data-value="${!on}"><span class="switch-thumb"></span></button></div>`;
  }
  // 底栏监控胶囊多选按钮，aria-pressed 直接反映当前启用状态。
  function hudCapsuleChoices(){
    const picked=hudCapsuleSet();
    const meta=[['context','窗口占比'],['delta','本步增量'],['cache','缓存命中'],['speed','生成速率'],['phase','实时阶段秒表']];
    return meta.map(([key,label])=>`<button type="button" data-hud-capsule="${key}" aria-pressed="${picked.has(key)}">${label}</button>`).join('');
  }
  function renderAuthServices(){
    const services=nativeCliEngines(), ready=services.filter(engine=>engine.logged_in===true).length;
    return `<div class="setting-card-head"><h4>模型服务 · 已就绪 ${ready} / ${services.length}</h4><div class="setting-card-actions"><button type="button" class="soft-btn is-sm" id="refreshAuthBtn"><span class="btn-ic">${ICONS.refresh}</span><span>刷新状态</span></button></div></div>${authContent(true)}`;
  }

  function settingsContent(tab){
    const prefs=state.uiPrefs;
    switch(tab){
      case 'usage':return renderUsageSheetContent();
      case 'auth':
        return `<div class="setting-group">${settingToggle('在选模菜单中显示未登录项','show_unauth_engines',prefs.show_unauth_engines,'关闭后，模型选择列表仅展示已完成登录或配置密钥的服务')}</div><section id="authServices" class="setting-card">${renderAuthServices()}</section><details id="independentApiSection" class="setting-card independent-api"><summary>API Key 凭据池与本机网关</summary><div class="independent-api-body">${renderCustomProvidersPane()}</div></details>`;
      case 'network':return `<section class="setting-card"><div class="setting-card-head"><h4>AI 出口路由</h4></div>${exitContent(false)}</section><section class="setting-card"><div class="setting-card-head"><h4>本机连接</h4></div>${pcContent()}</section>`;
      case 'system':return `<section class="setting-card"><div class="setting-card-head"><h4>访问口令</h4></div>${securityContent()}</section><section class="setting-card setting-link-card"><div class="setting-copy"><h4>宿主机终端</h4><p>打开交互式命令行终端，支持跟随当前工作目录、切换代理出口与快捷登录。</p></div><button type="button" class="soft-btn is-accent" data-open-pty="1"><span class="btn-ic">${ICONS.terminal}</span><span>打开终端</span></button></section>${isNativeAndroidApp?'<section class="setting-card"><button type="button" class="soft-btn" data-native-server>设置服务器地址</button></section>':'<section id="settingsApk" class="setting-card-slot">正在读取客户端信息…</section>'}`;
      default:return `<div class="setting-group-label">界面显示</div><div class="setting-group">
        ${settingChoice('界面主题','theme',document.documentElement.dataset.theme,[['light','浅色','sun'],['dark','深色','moon']],'切换明亮浅色或深色外观')}
        ${settingChoice('对话宽度','chat_width',document.documentElement.dataset.chatWidth||'full',[['full','铺满'],['wide','宽屏'],['standard','适中']],'调整消息流与输入框宽度（宽屏 1080px，适中 880px）')}
        ${settingChoice('思考过程','hide_thinking',prefs.hide_thinking,[[false,'自动收起'],[true,'隐藏']],'回答生成时展开推理内容，开始显示正文后自动折叠')}
        ${settingChoice('侧栏默认分组','sidebar_group_by',effectiveSidebarGroupBy(),sidebarGroups,'按项目目录、Git 仓库、运行环境或会话状态归类，也可平铺展示')}</div>
        <div class="setting-group-label">通知与输入</div><div class="setting-group">
        ${settingToggle('页面内完成提醒','task_popup_notify',prefs.task_popup_notify,'后台或长耗时任务结束时，在页面右上角弹出轻提示卡片')}
        ${settingToggle('系统桌面通知','browser_notify',prefs.browser_notify,'切离标签页或窗口处于后台时，推送浏览器系统通知')}
        ${settingToggle('按 Enter 发送消息','enter',localStorage.getItem('tailai:enter')==='on','开启后按 Enter 发送、Shift+Enter 换行；关闭时按 Ctrl+Enter 发送')}</div>
        <div class="setting-group-label">CLI 监控与辅助</div><div class="setting-group">
        <div class="setting-choice is-toggle"><div class="setting-copy"><strong>底栏监控胶囊</strong><small>选择底栏实时展示的上下文与阶段信息，至少保留一项</small></div><div class="hud-capsule-picks" role="group" aria-label="底栏监控胶囊">${hudCapsuleChoices()}</div></div>
        ${settingToggle('英文思考自动附中文译文','auto_translate_thinking',prefs.auto_translate_thinking,'展开英文为主的推理过程时，自动在下方显示中文对照翻译','data-pref-toggle')}</div>`;
    }
  }
  function openSettingsSheet(initialTab='general'){
    const jumpToChannels=initialTab==='custom';
    const tab=jumpToChannels?'auth':Object.hasOwn(settingsTabs,initialTab)?initialTab:'general';
    const prevPane=$('settingsPane');
    if(jumpToChannels && !$('sheetOverlay').hidden && $('independentApiSection')){
      revealIndependentApi();return;
    }
    const keepChannels=tab==='auth' && !$('sheetOverlay').hidden && $('independentApiSection')?.open;
    const keepScroll=prevPane?.dataset?.tab===tab?Number(prevPane.dataset.authScroll??prevPane.scrollTop)||0:0;
    const meta=settingsMeta[tab]||settingsMeta.general;
    closeModelMenu();
    openSheet('设置',`<div class="settings-layout"><nav class="settings-nav" aria-label="设置分组"><div class="settings-nav-list">${Object.entries(settingsTabs).map(([key,title])=>`<button type="button" data-settings-tab="${key}" aria-pressed="${tab===key}"><span class="side-ic">${ICONS[settingsMeta[key]?.icon||'settings']}</span><span>${title}</span></button>`).join('')}</div><div class="settings-nav-foot"><button type="button" class="settings-tool-link" data-open-pty="1"><span class="side-ic">${ICONS.terminal}</span><span>宿主机终端</span></button></div></nav><section id="settingsPane" data-tab="${tab}"><header class="settings-pane-head"><h3>${settingsTabs[tab]}</h3><p>${meta.desc}</p></header><div class="settings-pane-body">${settingsContent(tab)}</div></section></div>`,true);
    $('sheetPanel').classList.toggle('is-settings',true);
    const nextPane=$('settingsPane');
    if(nextPane&&keepScroll)nextPane.scrollTop=keepScroll;
    if(tab==='usage' && (!state.usageCache || state.usageStale || state.usageCache.analytics?.days!==state.usageDays))void refreshUsageView();
    if(jumpToChannels||keepChannels)revealIndependentApi(jumpToChannels);
    const apk=$('settingsApk');if(apk)apkContent().then(html=>{if(apk.isConnected)apk.innerHTML=html;});
  }
  function revealIndependentApi(scroll=true){
    const region=$('independentApiSection');
    if(!region)return;
    region.open=true;
    void loadGatewayDiscover();
    if(scroll)region.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
  }
  function refreshCustomPane(){
    if($('sheetOverlay')?.hidden||$('settingsPane')?.dataset.tab!=='auth'||!$('independentApiSection'))return;
    redrawGatewaySaved();
    redrawGatewayDiscover();
    const slot=$('customProviderSlot');
    if(slot)slot.innerHTML=renderCustomProviderForm();
  }
  function openAuthSheet(){openSettingsSheet('auth');}
  function openCustomManagerSheet(){openSettingsSheet('custom');}
  function openExitSheet(forPty=false){openSheet(forPty?'切换终端实时出口':'选择 AI 出口路由',exitContent(forPty));}
  function openPcControlSheet(wantUnlockB=false){openSettingsSheet('network');if(wantUnlockB)$('pcPinInp')?.focus();}

  function overviewProgress(message){
    const tools=message?.tool_events||[], {plan}=splitTraceTools(tools), done=plan.filter(item=>item.status==='done').length;
    let html='';
    if(plan.length){
      const percent=Math.round(100*done/plan.length);
      html=`<strong>任务进度 ${done}/${plan.length}</strong><p>◉ ${done===plan.length?'已完成':message?.status==='error'?'已中断':'进行中'} <b>${percent}%</b></p><span class="drawer-bar"><i style="width:${percent}%"></i></span><ul>${plan.slice(0,5).map(item=>`<li>${({done:'✓',in_progress:'◉',pending:'○',failed:'×',skipped:'–'})[item.status]} ${escapeHtml(item.label)}</li>`).join('')}${plan.length>5?'<li>…</li>':''}</ul>`;
    }else{
      const ctx=computeActiveContextStats();
      const pct=Math.min(100,Math.max(0,Math.round(ctx.pct||0)));
      html=`<strong>上下文 · ${fmtTokens(ctx.activeUsed)} Token</strong><p>${ctx.pct==null?'窗口未知':`已用窗口 ${Math.round(ctx.pct)}%`}</p><span class="drawer-bar"><i style="width:${pct}%"></i></span>`;
    }
    const seconds=Math.max(0,Math.floor((message?.duration_ms || (message?.status==='streaming'&&message.created_at?Date.now()-message.created_at*1000:0))/1000));
    const clockText=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
    return html+`<div class="progress-foot"><button type="button" data-drawer-tool="context">工具调用 ${tools.length} ›</button>用时 <span data-overview-clock class="mono">${clockText}</span></div>`;
  }
  function overviewQuotaRows(cache){
    const rows=[];
    for(const quota of cache?.quotas||[]){
      if(quota.logged_in!==true)continue;
      const groups=new Map();
      const engineTitle=quota.engine==='droid'?'Factory Droid':shortTabTitle(quota.engine);
      for(const win of quota.windows||[]){
        const label=String(win.label||''), kind=String(win.window||'');
        const family=quota.engine==='agy'?(/gemini/i.test(label)?'Gemini':/claude|gpt/i.test(label)?'Claude/GPT':'AGY'):label.includes(' · ')?engineTitle+' '+label.split(' · ')[0]:engineTitle;
        if(!groups.has(family))groups.set(family,[]);
        const winLbl=kind==='5h'||/5\s*(小时|h)/i.test(label)?'5h':kind==='week'||/周|7\s*(天|d)|week/i.test(label)?'周':label.replace(/^.* · /,'');
        groups.get(family).push({label:winLbl,used:win.used_pct});
      }
      for(const [family,windows] of groups){
        const displayFamily=quota.engine==='droid'?family.replace(/^Factory (Droid (?:Standard|Core))$/,'$1'):family;
        for(let index=0;index<windows.length;index+=2){
          rows.push(`<button type="button" class="quota-mini" data-drawer-tool="usage"><strong title="${escapeHtml(family)}">${escapeHtml(displayFamily)}</strong>${windows.slice(index,index+2).map(win=>{
            const used=win.used==null?null:Math.min(100,Math.max(0,Number(win.used)||0));
            const rem=used===null?0:Math.round(100-used);
            const cls=used>=85?'hot':used>=60?'warm':'';
            return `<span class="quota-mini-pill ${cls}"><span class="quota-mini-top"><em>${escapeHtml(win.label)}</em><b class="mono">${used===null?'':rem+'%'}</b></span><i class="quota-mini-bar"><i style="width:${rem}%"></i></i></span>`;
          }).join('')}</button>`);
        }
      }
    }
    for(const provider of cache?.custom_providers || []){
      if(!provider.budget)continue;
      const b=provider.budget;
      rows.push(`<button type="button" class="quota-mini" data-drawer-tool="usage"><strong title="API 渠道费用与限额">${escapeHtml(provider.name)}</strong><span class="quota-mini-pill ${b.exhausted?'hot':''}"><span class="quota-mini-top"><em>${b.exhausted?'限额已达':'今日费用'}</em><b class="mono">${budgetMoney(b.today_cost_usd)}</b></span></span></button>`);
    }
    return rows;
  }
  let overviewBound=false,overviewBusy=false,overviewError='',lastQuotaCacheRef=Symbol(),lastQuotaBusy=null,lastQuotaErr=null;
  // 秒级计时器仅原位更新时间文本，不重建概览抽屉的任务与额度区。
  function tickOverviewClock(){
    if(!overviewBound || !state.uiPrefs.drawer_open)return;
    const clock=$('drawerProgress')?.querySelector?.('[data-overview-clock]');
    if(!clock)return;
    const msg=state.messages.findLast(message=>message.role==='assistant');
    if(!msg || msg.status!=='streaming' || !msg.created_at)return;
    const seconds=Math.max(0,Math.floor((Date.now()-msg.created_at*1000)/1000));
    clock.textContent=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
  }
  function refreshOverview(){
    if(!overviewBound)return;
    const open=state.uiPrefs.drawer_open,pinned=state.uiPrefs.drawer_pinned,button=$('toggleDrawerBtn');
    const tasks=state.threads.filter(thread=>thread.running||thread.queued_count>0||thread.unread_done>0);
    button.classList.toggle('has-activity',Number($('drawerDiff').textContent)>0||tasks.some(thread=>thread.running)||(state.dotsSummary?.running||0)>0);button.setAttribute('aria-expanded',String(open));
    $('overviewDrawer').hidden=!open;$('drawerShade').hidden=!open;$('appShell').classList.toggle('drawer-pinned',open&&pinned);$('drawerPin').setAttribute('aria-pressed',String(pinned));$('drawerPin').title=pinned?'取消钉住':'钉住概览';
    if(!open)return;
    const fill=(id,html)=>{const node=$(id);if(node._overviewHtml!==html){node.innerHTML=html;node._overviewHtml=html;}};
    // 活跃云端会话列表之后，按需附带常驻主动任务 (Dots) 快捷入口
    const dotsEntry=((state.dotsSummary?.enabled||0)>0||state.dotsEnabled)?`<button type="button" class="overview-task is-dots-entry" data-drawer-tool="dots">◷ <span>常驻主动任务 (Dots)</span><small>${Number(state.dotsSummary?.enabled || 0)} 项启用</small></button>`:'';
    const taskRows=tasks.slice(0,5).map(thread=>`<button class="overview-task" data-overview-thread="${escapeHtml(thread.id)}">${rowState(thread)||'◷'} <span>${escapeHtml(thread.title||'未命名会话')}</span><small>${escapeHtml(shortTabTitle(thread.preferred_engine||thread.engine||''))}</small></button>`).join('')+dotsEntry;
    $('taskCount').textContent=tasks.length;fill('drawerTasks',taskRows||'暂无后台任务');
    fill('drawerProgress',overviewProgress(state.messages.findLast(message=>message.role==='assistant')));
    if(state.usageCache!==lastQuotaCacheRef || overviewBusy!==lastQuotaBusy || overviewError!==lastQuotaErr){
      lastQuotaCacheRef=state.usageCache;lastQuotaBusy=overviewBusy;lastQuotaErr=overviewError;
      const rows=overviewQuotaRows(state.usageCache);$('quotaCount').textContent=rows.length;$('drawerRefresh').disabled=overviewBusy;
      fill('drawerQuotas',rows.join('')||overviewError||(overviewBusy?'正在读取额度…':'暂无已登录服务的额度窗口'));
    }
  }
  async function loadDrawerUsage(force=false){
    if(overviewBusy || (!force && state.usageCache && !state.usageStale))return;
    overviewBusy=true;overviewError='';refreshOverview();
    try {
      if(!await refreshUsageView(force, force))overviewError='额度读取失败，请刷新重试';
    } finally {overviewBusy=false;refreshOverview();}
  }
  function setOverview(open){if(open){toggleMobileSidebar(false);if(side)closeBranch();if($('subagentPane')?.hidden===false)closeSubagent();}saveUiPrefs({drawer_open:open});refreshOverview();if(open){scheduleDiff(true);loadDrawerUsage();}else $('toggleDrawerBtn').focus();}
  function bindOverview(){
    $('mainStage').addEventListener('click',event=>{if(innerWidth>860 && state.uiPrefs.drawer_open && (!state.uiPrefs.drawer_pinned||innerWidth<=1180) && event.target.matches('#mainStage,#chatScroll,#chatStream,.ambient-glow'))setOverview(false);});
    overviewBound=true;$('toggleDrawerBtn').onclick=()=>setOverview(!state.uiPrefs.drawer_open);$('drawerClose').onclick=$('drawerShade').onclick=()=>setOverview(false);
    $('drawerPin').onclick=()=>{saveUiPrefs({drawer_pinned:!state.uiPrefs.drawer_pinned});refreshOverview();};$('drawerRefresh').onclick=()=>loadDrawerUsage(true);
    $('overviewDrawer').onclick=event=>{const button=event.target.closest('button');if(!button)return;
      if(button.dataset.overviewThread){if(innerWidth<=860)setOverview(false);selectThread(button.dataset.overviewThread);return;}
      const actions={diff:()=>openDiffSheet(),rules:()=>openRulesSheet(),pty:()=>openPtyDrawer(),tree:()=>openWorktree(),usage:()=>openUsageSheet(false,'quotas'),context:()=>openContextBreakdownSheet(),'cli-diag':()=>openCliDiagnosticsSheet(),dots:()=>typeof openDotsSheet==='function'&&openDotsSheet()};actions[button.dataset.drawerTool]?.();};
    $('sheetBody').addEventListener('submit',async event=>{
      const form=event.target, panel=$('accountPanel');
      if(!panel?.contains(form))return;
      event.preventDefault();
      const engine=panel.dataset.engine, button=form.querySelector('button[type="submit"]');
      if(button.disabled)return;
      button.disabled=true;
      try{
        if(form.id==='accountAddForm'){
          const group=await apiFetch(accountUrl(engine)+'/add',{method:'POST',body:JSON.stringify({name:form.elements.account_label.value.trim()})});
          state.engineAccounts[engine]=group;
          if(accountPanelVisible(panel)){
            form.reset();refreshAccountRows(panel,group);
            if(state.accountQuotas?.[engine])void loadEngineAccountQuotas(engine,false);
            if(panel.dataset.mode==='key')await openAccountKey(panel,group.items.at(-1).id);
          }
        }else if(form.id==='accountEditForm'){
          await mutateAccount(engine,form.dataset.action,form.dataset.account,form.elements.account_label?.value.trim());
          form.remove();
        }else if(form.id==='accountKeyForm')await saveAccountKey(form,event.submitter?.dataset.clearKey==='1');
        else if(form.id==='accountGatewayForm')await submitAccountGateway(form);
      }catch(err){showToast(err.message);}finally{button.disabled=false;}
    });
    $('sheetBody').addEventListener('change',event=>{
      const field=event.target, form=field.form;
      if(form?.id!=='accountGatewayForm')return;
      if(field.name==='source')updateAccountGatewaySource(form);
      if(field.name==='provider_id')redrawAccountGatewayModel(form);
      if(field.name==='model_choice')form.elements.reuse_model.value=field.value;
    });
    $('sheetBody').addEventListener('click',async event=>{const button=event.target.closest('button');if(!button)return;
      const panel=$('accountPanel');
      if(button.dataset.accountMode && panel){
        accountPanel(panel.dataset.engine,engineGroup(panel.dataset.engine),button.dataset.accountMode);
        $('accountPanel')?.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});return;
      }
      if(button.dataset.cancelAccountEdit){button.form.remove();return;}
      if(button.dataset.accountOpenai){
        const form=button.form;
        form.elements.base_url.value=openAIBase;form.elements.protocol.value='openai-responses';form.elements.base_url.focus();return;
      }
      if(button.dataset.manageAccounts || button.dataset.accountAction){
        try{
          if(button.dataset.manageAccounts){await manageAccounts(button);return;}
          if(!panel||button.disabled)return;
          button.disabled=true;
          await handleAccountAction(panel,button);
        }catch(err){showToast(err.message);}finally{button.disabled=false;}return;
      }
      if(button.dataset.settingsTab){openSettingsSheet(button.dataset.settingsTab);return;}
      const capsule=button.dataset.hudCapsule;
      if(capsule){
        const picked=hudCapsuleSet();
        if(picked.has(capsule)&&picked.size<=1){showToast('至少保留一个监控胶囊');return;}
        if(picked.has(capsule))picked.delete(capsule);else picked.add(capsule);
        saveUiPrefs({hud_capsules:HUD_CAPSULE_KEYS.filter(key=>picked.has(key))});
        if(typeof updateConversationMeters==='function')updateConversationMeters();
        openSettingsSheet('general');
        return;
      }
      const key=button.dataset.setting;if(!key){const prefKey=button.dataset.prefToggle;if(prefKey){saveUiPrefs({[prefKey]:button.dataset.value==='true'});openSettingsSheet('general');}return;}const value=button.dataset.value;
      if(key==='browser_notify'){if(state.uiPrefs.browser_notify!==(value==='true'))await toggleInboxNotify();if($('settingsPane')?.dataset.tab==='general')openSettingsSheet('general');return;}
      if(key==='theme')applyTheme(value);else if(key==='chat_width')applyChatWidth(value);else if(key==='enter')localStorage.setItem('tailai:enter',value==='true'?'on':'off');else if(key==='sidebar_group_by')saveUiPrefs(sidebarGroupPatch(value));else saveUiPrefs({[key]:value==='true'});
      syncControlsUI();renderThreads();openSettingsSheet($('settingsPane').dataset.tab);});
    refreshOverview();
  }

  const defaultAccounts = () => ({active:'default',items:[{id:'default',name:'默认账号'}]});
  function engineGroup(engine){return state.engineAccounts?.[engine] || defaultAccounts();}
  function gatewayAccountBinding(engine,account){
    return state.gatewayBindings?.[engine]?.[account] ||
      state.engines.find(row=>row.id===engine && row.gateway_binding?.account_id===account)?.gateway_binding;
  }
  function accountName(engine,id){
    const binding=gatewayAccountBinding(engine,id);
    return engineGroup(engine).items.find(row=>row.id===id)?.name || binding?.name || binding?.provider_name || '默认账号';
  }
  function validAccountModel(spec,model,binding){
    return model && (!binding || spec.preset_models?.some(row=>row.id===model)) ? model : spec.default_model || '';
  }
  function renderCliAccountChoices(engine,account,attribute){
    const {items}=engineGroup(engine);
    if(items.length<2 && !gatewayAccountBinding(engine,account))return '';
    return `<div class="cli-account-choices" role="group" aria-label="选择 CLI 账号">${items.map(({id})=>{
      const binding=gatewayAccountBinding(engine,id), name=accountName(engine,id);
      const label=binding?name+' · Key':id==='default'?name:name+' · 官方';
      return `<button type="button" class="mini-seg" data-${attribute}="${escapeHtml(id)}" aria-pressed="${id===account}">${escapeHtml(label)}</button>`;
    }).join('')}<span class="cli-account-status" role="status"></span></div>`;
  }
  function accountUrl(engine){return '/api/engine-accounts/'+encodeURIComponent(engine);}
  const accountKeyEngines = new Set(["glm","kimi","muse"]);
  const accountPanelVisible = panel => panel?.isConnected && !$('sheetOverlay').hidden;
  // 拉取指定引擎下各账号的配额状态与容量推算数据
  async function loadEngineAccountQuotas(engine, force = false){
    try{
      const res = await apiFetch(accountUrl(engine) + "/quotas" + (force ? "?force=1" : ""), {silent: true});
      if(Array.isArray(res?.accounts)){
        (state.accountQuotas ||= {})[engine] = {accounts: res.accounts, ts: Date.now()};
        const panel = $("accountPanel");
        if(panel?.dataset.engine === engine && accountPanelVisible(panel)){
          refreshAccountRows(panel, engineGroup(engine));
        }
        if(typeof redrawUsageView === "function" && usageVisible())redrawUsageView();
      }
      return true;
    }catch(err){
      if(force && err?.message)showToast(err.message);
      return false;
    }
  }
  function accountPanel(engine,group,mode){
    // 终端授权返回时先恢复设置外壳；分段切换不重建导航。
    if($('sheetOverlay').hidden||$('settingsPane')?.dataset.tab!=='auth')openAuthSheet();
    const pane=$('settingsPane'), current=$('accountPanel'), entering=current?.dataset.engine!==engine;
    const scroll=entering?0:pane.scrollTop, supportsKey=accountKeyEngines.has(engine), supportsGateway=Object.hasOwn(gatewayEngines,engine);
    const method=engine==='glm'?'key':mode||(!entering && current.dataset.mode)||'official';
    if(pane.dataset.authScroll===undefined)pane.dataset.authScroll=String(pane.scrollTop);
    const head=pane.querySelector('.settings-pane-head');
    head.innerHTML=`<button type="button" class="soft-btn is-sm" data-settings-tab="auth">← 返回模型与账号</button><h3 class="account-title">${escapeHtml(cleanEngineTitle(engine))} · 账号管理</h3>`;
    const methods=engine!=='glm'&&(supportsKey||supportsGateway)
      ? `<div class="setting-seg" role="group" aria-label="接入方式">${[['official','官方登录'],['key','API Key / 网关接入']].map(([value,label])=>`<button type="button" data-account-mode="${value}" aria-pressed="${method===value}">${label}</button>`).join('')}</div>` : '';
    const add=`<form id="accountAddForm" class="custom-form-box"><label class="field-label" for="accountLabel">新账号备注</label><div class="inline-form-row"><input id="accountLabel" name="account_label" class="clean-input" maxlength="48" required placeholder="例如：工作账号" autocomplete="off"><button type="submit" class="solid-btn">${method==='key'?'+ 添加并配置 Key':'+ 添加账号'}</button></div></form>`;
    pane.querySelector('.settings-pane-body').innerHTML=`<section id="accountPanel" class="account-panel" data-engine="${escapeHtml(engine)}" data-mode="${method}">${methods}
      <div class="account-note-bar" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><p class="quota-note" style="margin:0">${engine==='glm'?'智谱使用专属 API Key，无需终端登录。 ':''}切换账号仅对工作台的新任务生效。</p><button type="button" class="soft-btn is-sm" data-account-action="refresh-quotas">↻ 刷新各号限额</button></div>
      <div class="option-list" data-account-rows></div>
      <div class="account-edit-slot" data-account-edit-slot></div>
      ${method==='official'||supportsKey?add:''}
      <div data-account-key-slot></div>
      ${method==='key'&&supportsGateway?renderAccountGatewayForm(engine):''}</section>`;
    const panel=$('accountPanel');
    refreshAccountRows(panel,group);
    void loadEngineAccountQuotas(engine,false);
    if(method==='key'&&supportsKey)void openAccountKey(panel,group.active,false).catch(err=>showToast(err.message));
    pane.scrollTop=scroll;
    if(entering)head.querySelector('button').focus({preventScroll:true});
  }

  function refreshAccountRows(panel,group){
    const {engine,mode}=panel.dataset;
    panel.querySelector('[data-account-rows]').innerHTML=renderAccountRows(engine,group,mode);
    const form=panel.querySelector('#accountKeyForm');
    if(form && !group.items.some(row=>row.id===form.dataset.account))form.remove();
    else if(form)form.querySelector('strong').textContent=accountName(engine,form.dataset.account)+' · 专属 API Key';
  }

  function renderAccountRows(engine,group,mode){
    // 格式化积分数值，保留整数原貌并收敛浮点尾差
    const fmtCredit=v=>{const n=Number(v);return Number.isFinite(n)?String(Math.round(n*100)/100):escapeHtml(String(v??0));};
    return group.items.map(row=>{
      const id=escapeHtml(row.id),active=row.id===group.active,binding=state.gatewayBindings?.[engine]?.[row.id];
      const action=(key,label,cls='')=>`<button type="button" class="soft-btn is-sm ${cls}" data-account-action="${key}" data-account-id="${id}">${label}</button>`;
      const aq=(state.accountQuotas?.[engine]?.accounts||[]).find(a=>a.account_id===row.id);
      let quotaStrip='';
      if(aq){
        // 状态栏：展示登录态、套餐和账号
        const statusHtml=aq.logged_in
          ?`<span class="subtle-tag is-ok">已登录</span>${aq.plan?` <span class="plan-pill mono">${escapeHtml(aq.plan)}</span>`:''}${aq.account?` <small class="mono">${escapeHtml(aq.account)}</small>`:''}`
          :`<span class="subtle-tag">未登录</span>${aq.note?` <small>${escapeHtml(aq.note)}</small>`:''}`;
        // 限额条与积分信息
        const windowsHtml=Array.isArray(aq.windows)&&aq.windows.length
          ?renderQuotaWindowsHtml(aq.windows,aq.display_mode==='credits'):'';
        const creditsAvail=aq.credits_remaining??aq.credits_available??aq.credits_balance??aq.credits_left??(aq.credits_used!=null?Math.max(0,Number(aq.credits_total)-Number(aq.credits_used)):0);
        const creditsHtml=aq.credits_total!=null
          ?`<div class="account-credits-line mono">可用积分 ${fmtCredit(creditsAvail)} / 总额 ${fmtCredit(aq.credits_total)}</div>`:'';
        // 容量推算行
        const forecasts=(aq.forecasts||[]).filter(f=>f.est_limit_tokens>0);
        const capHtml=forecasts.length
          ?`<div class="account-cap-line mono">${forecasts.map(f=>`${f.window==='5h'?'5h':'周'}容量上限 ≈ ${fmtTokens(f.est_limit_tokens)}（预计余 ${fmtTokens(f.est_remaining_tokens||0)}）`).join(' · ')}</div>`:'';
        quotaStrip=`<div class="account-quota-strip"><div class="account-quota-status">${statusHtml}</div>${windowsHtml}${creditsHtml}${capHtml}</div>`;
      }
      return `<div class="option-row account-row"><div class="opt-main"><strong>${escapeHtml(row.name)}</strong> ${binding ? `<span class="gw-chip gw-binding">网关 · ${escapeHtml(binding.provider_name)}</span>` : ''} ${active?'<span class="subtle-tag is-ok">当前使用</span>':''}</div><div class="quota-actions">
        ${binding?`<button type="button" class="soft-btn is-sm" data-gw-action="unbind" data-engine="${escapeHtml(engine)}" data-account="${id}">解绑</button>`:''}
        ${mode==='official'&&!binding?action('login','登录'):''}
        ${mode==='key'&&accountKeyEngines.has(engine)?action('key','配置 / 更换 Key'):''}
        ${active?'':action('switch','切换到此账号','is-accent')}
        ${action('rename','改名')}${id==='default'?'':action('remove','移除','is-danger')}</div>${quotaStrip}</div>`;
    }).join('');
  }

  async function handleAccountAction(panel,button){
    const engine=panel.dataset.engine,{accountId:id,accountAction:action}=button.dataset;
    if(action==='refresh-quotas'){
      if(await loadEngineAccountQuotas(engine,true)!==false)showToast('已刷新各账号容量与限额');
      return;
    }
    if(action==='login'){state.returnAccountPanel=engine;loginEngineInPty(engine,id);return;}
    if(action==='key'){await openAccountKey(panel,id);return;}
    if(action==='clear-key'){
      button.hidden=true;button.form.querySelector('[data-clear-key]').hidden=false;return;
    }
    if(action==='rename'||action==='remove'){
      const slot=panel.querySelector('[data-account-edit-slot]'),name=accountName(engine,id),rename=action==='rename';
      slot.innerHTML=`<form id="accountEditForm" class="custom-form-box" data-action="${action}" data-account="${escapeHtml(id)}">
        ${rename?`<label><span class="field-label">修改账号备注</span><input name="account_label" class="clean-input" maxlength="48" value="${escapeHtml(name)}" required autocomplete="off"></label>`:
        `<p class="quota-note">移除「${escapeHtml(name)}」？账号目录会移到回收站；若它正在使用，将切回默认账号。</p>`}
        <div class="quota-actions"><button type="submit" class="${rename?'solid-btn':'soft-btn is-danger'}">${rename?'保存备注':'确认移除'}</button><button type="button" class="soft-btn" data-cancel-account-edit="1">取消</button></div></form>`;
      slot.querySelector(rename?'input':'[data-cancel-account-edit]').focus();return;
    }
    if(action==='switch')await mutateAccount(engine,action,id);
  }

  async function mutateAccount(engine,action,id,name){
    const body={account:id};
    if(action==='rename')body.name=name;
    const previous=engineGroup(engine).active;
    const group=await apiFetch(accountUrl(engine)+'/'+action,{method:'POST',body:JSON.stringify(body)});
    // 账号操作响应保留原有分组结构，附带网关变更以便立即更新两个入口。
    const {gateway_bindings:bindings,...accountGroup}=group;
    if(bindings)state.gatewayBindings=bindings;
    if(action==='switch'||previous!==group.active)accountChanged(engine,accountGroup);
    else{
      (state.engineAccounts ||= {})[engine] = accountGroup;
      if(action==='rename'){
        // 改名后同步内存配额列表的账号备注，避免配额页分账号子列表显示旧名
        const acctList=state.accountQuotas?.[engine]?.accounts;
        const row=Array.isArray(acctList)?acctList.find(a=>a.account_id===id):null;
        if(row)row.account_label=accountName(engine,id);
        clearUsageSnapshot();
        if(typeof redrawUsageView==='function'&&usageVisible())redrawUsageView();
        syncControlsUI();
      }
      refreshAuthAccounts(engine);
    }
    showToast(action==='rename'?'账号备注已更新':action==='remove'?'账号已移除':'已切换到 '+accountName(engine,id)+'，下次任务生效');
  }

  let accountKeyRequest;
  async function openAccountKey(panel,account,focus=true){
    const engine=panel.dataset.engine, request=accountKeyRequest=Symbol();
    const config=await apiFetch(`${accountUrl(engine)}/${encodeURIComponent(account)}/key-config`);
    if(request!==accountKeyRequest||!accountPanelVisible(panel)||!engineGroup(engine).items.some(row=>row.id===account))return;
    const slot=panel.querySelector('[data-account-key-slot]'),glm=engine==='glm';
    // 若 Muse 已通过官方 OAuth 登录，提示用户可配置专属 API Key 覆盖
    const oauthHint=engine==='muse'&&config.logged_in&&config.auth_mode==='oauth'
      ?'<p class="quota-note">当前已通过官方 OAuth 登录，也可在此配置 API Key 覆盖。</p>':'';
    slot.innerHTML=`<form id="accountKeyForm" class="custom-form-box" data-account="${escapeHtml(account)}" data-engine="${escapeHtml(engine)}">
      <strong>${escapeHtml(accountName(engine,account))} · 专属 API Key</strong>
      ${oauthHint}
      ${glm?gatewayChoices('套餐所属站点','site',[['cn','国内站 (open.bigmodel.cn)'],['intl','国际站 (api.z.ai)']],config.site||'cn'):''}
      <label><span class="field-label">${config.has_key?'已配置 · 输入新 Key 可替换':'输入专属 API Key'}</span><input name="api_key" class="clean-input mono" type="password" autocomplete="new-password" placeholder="${escapeHtml(config.masked_key||'API Key')}" ${glm&&config.has_key?'':'required'}></label>
      <div class="quota-actions"><button type="submit" class="solid-btn">保存密钥</button>${config.has_key?`<button type="button" class="soft-btn is-danger" data-account-action="clear-key" data-account-id="${escapeHtml(account)}">清除密钥</button><button type="submit" formnovalidate class="soft-btn is-danger" data-clear-key="1" hidden>确认清除</button>`:''}</div></form>`;
    if(focus)slot.querySelector('input[type="password"]').focus();
  }

  async function saveAccountKey(form,clear=false){
    const {account,engine}=form.dataset, fields=form.elements, panel=$('accountPanel');
    const body={account,api_key:clear?'__CLEAR__':fields.api_key.value.trim()};
    if(!clear && body.api_key==='__CLEAR__'){showToast('请使用「清除密钥」按钮');return;}
    if(engine==='glm')body.site=fields.site.value;
    else if(!body.api_key){showToast('请输入 API Key');return;}
    const keyUrl=engine==='muse'?'/api/providers/muse-key':'/api/providers/'+engine+'-key';
    const res=await apiFetch(keyUrl,{method:'POST',body:JSON.stringify(body)});
    fields.api_key.value='';
    if(engine==='muse'){
      if(res.muse_config)state.museConfig=res.muse_config;
    }else{
      state[engine+'Config']=res[engine+'_config'];
    }
    replaceEngines(res.engines||state.engines);
    clearUsageSnapshot();syncControlsUI();refreshOverview();
    showToast(clear?'密钥已清除':'密钥已保存');
    void loadEngineAccountQuotas(engine,true);
    if(form.isConnected&&accountPanelVisible(panel))await openAccountKey(panel,account);
  }

  const reusableAccountProviders=engine=>state.customProviders.filter(p=>p.has_key &&
    compatibleGatewayEngines(p.protocol).some(([id])=>id===engine));
  function renderAccountGatewayForm(engine){
    const providers=reusableAccountProviders(engine), first=providers[0], defaultProtocol=({codex:'openai-responses',claude:'anthropic'})[engine]||'openai';
    return `<form id="accountGatewayForm" class="gw-block" data-engine="${escapeHtml(engine)}">
      ${gatewayChoices('网关接入方式','source',[['reuse','复用已有渠道/网关'],['new','直接填新 Key / 地址挂载']],first?'reuse':'new')}
      <fieldset class="account-gateway-fields" data-account-gateway="reuse" ${first?'':'hidden disabled'}>
        <div data-account-provider-choices>${renderAccountProviderChoices(providers,first?.id)}</div><div data-account-gateway-model>${renderAccountGatewayModel(first)}</div>
      </fieldset>
      <fieldset class="account-gateway-fields" data-account-gateway="new" ${first?'hidden disabled':''}>
        <label><span class="field-label">Base URL</span><input name="base_url" class="clean-input mono" type="url" required placeholder="https://api.example.com/v1"></label>
        ${engine==='codex'?`<div class="effort-pills"><button type="button" class="mini-seg" data-account-openai="1">填入 OpenAI 官方地址</button></div>`:''}
        <label><span class="field-label">API Key</span><input name="api_key" class="clean-input mono" type="password" required autocomplete="new-password"></label>
        ${gatewayChoices('协议','protocol',gatewayProtocols.filter(([protocol])=>compatibleGatewayEngines(protocol).some(([id])=>id===engine)),defaultProtocol)}
        <label><span class="field-label">默认模型 ID（可选）</span><input name="model" class="clean-input" placeholder="留空自动获取模型"></label>
      </fieldset>
      <label><span class="field-label">账号备注</span><input name="account_label" class="clean-input" maxlength="48" required autocomplete="off"></label>
      <label><input name="activate" type="checkbox"> 挂载后立即切换到此账号</label>
      <p class="quota-note" role="status" data-account-gateway-status></p>
      <button type="submit" class="solid-btn">确认挂载</button>
    </form>`;
  }
  function renderAccountProviderChoices(providers,id){
    return providers.length?gatewayChoices('已有渠道或网关','provider_id',providers.map(p=>[p.id,p.name]),id):'<p class="quota-note">暂无可复用渠道，请直接填新 Key / 地址。</p>';
  }
  function renderAccountGatewayModel(provider){
    if(!provider)return '';
    return `${provider.models?.length?gatewayChoices('默认模型（可选）','model_choice',[['','由渠道选择'],...provider.models.map(model=>[model,model])],''):''}<label><span class="field-label">默认模型 ID（可选）</span><input name="reuse_model" class="clean-input" placeholder="留空使用渠道默认模型" ${provider.models?.length?'readonly':''}></label>`;
  }
  function redrawAccountGatewayModel(form){
    const id=form.querySelector('[name="provider_id"]:checked')?.value;
    form.querySelector('[data-account-gateway-model]').innerHTML=renderAccountGatewayModel(reusableAccountProviders(form.dataset.engine).find(p=>p.id===id));
  }
  function updateAccountGatewaySource(form){
    for(const fieldset of form.querySelectorAll('[data-account-gateway]')){
      fieldset.disabled=fieldset.hidden=fieldset.dataset.accountGateway!==form.elements.source.value;
    }
  }
  async function submitAccountGateway(form){
    const fields=form.elements, isNew=fields.source.value==='new', status=form.querySelector('[data-account-gateway-status]');
    const name=fields.account_label.value.trim(),model=(isNew?fields.model:fields.reuse_model)?.value.trim() || '';
    let provider_id=form.querySelector('[name="provider_id"]:checked')?.value;
    if(!name||(!isNew&&!provider_id)){showToast('请填写账号备注，并选择或配置渠道');return;}
    if(state.gatewayBusy){showToast('正在处理其他网关操作，请稍后重试');return;}
    status.textContent='正在挂载…';
    try{
      if(isNew){
        const api_key=fields.api_key.value.trim(),base_url=fields.base_url.value.trim();
        if(!api_key||!base_url)throw new Error('请填写 Base URL 和 API Key');
        if([name,model,base_url].some(value=>value.includes(api_key)))throw new Error('账号备注、模型和地址不能包含 API Key');
        const res=await apiFetch('/api/custom-providers',{method:'POST',body:JSON.stringify({
          name,base_url,api_key,protocol:fields.protocol.value,default_model:model
        })});
        provider_id=res.provider.id;
        applyGatewayResult(res);
        // 保存成功后改为复用同一渠道；挂载失败再试时不创建重复渠道。
        fields.api_key.value='';
        form.querySelector('[data-account-provider-choices]').innerHTML=renderAccountProviderChoices(reusableAccountProviders(form.dataset.engine),provider_id);
        fields.source.value='reuse';updateAccountGatewaySource(form);redrawAccountGatewayModel(form);
        if(fields.reuse_model)fields.reuse_model.value=model;
      }
      const ok=await gatewayMutation('bind-cli','POST',{provider_id,engine:form.dataset.engine,name,model,activate:fields.activate.checked},'CLI 账号已挂载');
      status.textContent=ok?'账号已挂载。':isNew?'渠道已保存，挂载未完成。请修正后复用该渠道重试。':'挂载未完成，请检查账号备注和模型后重试。';
      if(ok)fields.account_label.value='';
    }catch(err){status.textContent=err.message;showToast(err.message);}
  }
  let accountRequest;
  async function manageAccounts(button){
    const engine=button.dataset.manageAccounts,request=accountRequest=Symbol();
    const group=await apiFetch(accountUrl(engine));
    if(request!==accountRequest||!button.isConnected||$('sheetOverlay').hidden)return;
    (state.engineAccounts ||= {})[engine]=group;
    accountPanel(engine,group);
  }
  function refreshAuthAccounts(engine){
    if($('sheetOverlay').hidden||$('settingsPane')?.dataset.tab!=='auth')return;
    const active=$('accountPanel')?.dataset.engine;
    if(active===engine)refreshAccountRows($('accountPanel'),engineGroup(engine));
    else if(!active && $('authServices'))$('authServices').innerHTML=renderAuthServices();
  }
  let accountRevision=0, accountRefresh=null;
  function accountChanged(engine, group){
    if(accountRefresh?.engine===engine && accountRefresh.active===group.active)return accountRefresh.promise;
    const previousSpec=state.engines.find(row=>row.id===engine);
    const previous=previousSpec?.gateway_binding?.account_id || engineGroup(engine).active;
    state.engineAccounts ||= {};state.engineAccounts[engine]=group;
    const rev=++accountRevision, changed=previous!==group.active;
    clearUsageSnapshot();
    if(usageVisible())void refreshUsageView(false);
    refreshAuthAccounts(engine);
    const request=accountRefresh={engine,active:group.active};
    const binding=gatewayAccountBinding(engine,group.active), catalog=gatewayAccountCatalog(engine,group.active);
    const cached=previousSpec && (catalog?{...previousSpec,...catalog,logged_in:true,
      gateway_binding:{...binding,account_id:group.active},default_exit:binding.default_exit || previousSpec.default_exit}
      :nativeAccountCatalogs.get(engine));
    if(cached && changed)applyGatewayResult({engines:state.engines.map(row=>row.id===engine?cached:row)},{resetModel:state.selectedEngine===engine,clearUsage:false});
    request.promise=apiFetch('/api/engines/refresh',{method:'POST',silent:true}).then(res=>{
      if(rev!==accountRevision)return true;
      applyGatewayResult(res,{resetModel:!cached && changed && state.selectedEngine===engine,clearUsage:false});
      refreshOverview();refreshAuthAccounts(engine);
      return true;
    }).catch(()=>false).finally(()=>{if(accountRefresh===request)accountRefresh=null;});
    return request.promise;
  }
  function authContent(embedded = false) {
    const rows = nativeCliEngines().map((e) => {
      const detail=(e.auth_detail || e.login_hint || '').trim().replace(/^(?:not logged in|none)$/i,status=>status.toLowerCase()==='none'?'无':'未登录');
      let btnHtml = '';
      if (e.id === 'glm') {
        btnHtml = `<button type="button" class="soft-btn is-sm" data-cfg-glm="1">${e.logged_in ? '更换 Key' : '配置 Key'}</button>`;
      } else if (e.id === 'kimi') {
        btnHtml = `<div class="auth-btn-pair"><button type="button" class="soft-btn is-sm" data-cfg-kimi="1">填 Key</button><button type="button" class="soft-btn is-sm" data-login-engine="kimi">扫码</button></div>`;
      } else {
        btnHtml = `<button type="button" class="soft-btn is-sm" data-login-engine="${escapeHtml(e.id)}">${e.logged_in ? '重登/查看' : '一键登录'}</button>`;
      }

      return `
        <div class="option-row is-static">
          <div class="opt-main">
            <div class="opt-title">
              <span class="provider-dot">${iconForEngine(e.id)}</span>
              <span>${escapeHtml(cleanEngineTitle(e.id))}</span>
              <span class="subtle-tag ${e.logged_in ? 'is-ok' : ''}">${e.logged_in ? '已就绪' : '待授权'}</span>
            </div>
            <div class="opt-sub">${escapeHtml(detail)}</div>
          </div>
          ${state.engineAccounts?`<button type="button" class="soft-btn is-sm" data-manage-accounts="${escapeHtml(e.id)}">账号管理 · ${escapeHtml(accountName(e.id,engineGroup(e.id).active))}</button>`:btnHtml}
        </div>
      `;
    }).join('');

    const header = embedded
      ? `<p class="quota-note" style="margin:0 2px 6px;">各 CLI 可单独登录和切换账号。API Key 可从下方凭据池挂载。</p>`
      : `<div class="sheet-sec-bar">
           <span class="sheet-sec-hint">各模型服务可单独管理账号。</span>
           <div class="auth-btn-pair">
             <button type="button" class="soft-btn is-sm" id="refreshAuthBtn">刷新状态</button>
           </div>
         </div>`;
    return `${header}<div class="option-list">${rows}</div>`;
  }

  async function apkContent() {
    let info = state.appInfo;
    if (!info) {
      info = await apiFetch('/api/app/info').catch(() => ({ available: false }));
      state.appInfo = info;
    }
    const apkReady = Boolean(info && info.available);
    const sizeText = info && info.size_kb ? `${info.size_kb} KB` : '轻量原生包';
    const verText = info && info.version ? `v${info.version}` : 'v2.0';

    return `<div class="setting-card apk-card">
         <div class="apk-card-head">
           <img src="/static/icon.svg?v=1.0.0-oss" width="44" height="44" class="apk-icon" alt="" />
           <div class="setting-copy">
             <div class="apk-title">TailAI 原生 Android 版 <span class="subtle-tag is-accent">${escapeHtml(verText)}</span></div>
             <small>安装包体积 ${escapeHtml(sizeText)} · 正式签名版</small>
           </div>
         </div>
         <ul class="apk-features">
           <li>启动自动检测 Tailscale 内网，未连接时可<strong>一键唤醒手机 Tailscale App</strong>并在接通后自动进入对话台</li>
           <li>原生沉浸式顶底状态栏明暗同步、侧滑返回防误退手势与输出防息屏保护</li>
         </ul>
         ${apkReady
           ? `<a href="/downloads/TailAI.apk" download="TailAI.apk" class="solid-btn apk-dl-btn"><span class="btn-ic">${ICONS.download}</span><span>立即下载 TailAI.apk</span></a>`
           : `<div class="quota-note" style="color:var(--warn);">APK 正在准备中…</div>`
         }
       </div>`;
  }

  function securityContent() {
    return `<p class="quota-note" style="margin:0 0 10px;">
         默认仅允许 Tailscale 内网（100.64.0.0/10）访问。如需额外口令保护可在下方设置，留空保存即可关闭：
       </p>
       <form id="passForm" class="inline-form-row">
         <input id="passInp" type="password" class="clean-input" placeholder="${state.hasPasscode ? '输入新口令（留空关闭）' : '设置 4 位以上访问口令'}" />
         <button type="submit" class="solid-btn">保存</button>
       </form>`;
  }

  let navigation = 0, loadingConversation = false, stopQueued = false;
  const detailCache=new Map();
  let selection=null, detailController=null;
  const validVersion=value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
  const lastOpenKey='tailai:last-open:1';
  const prefetches=new Map();
  let renderedPath='',renderedVersion='',skeletonTimer;
  function stopIdleDetail(except){for(const [path,entry] of prefetches)if(path!==except){entry.controller.abort();prefetches.delete(path);}}
  function cacheDetail(path,data){detailCache.delete(path);detailCache.set(path,data);if(detailCache.size>20)detailCache.delete(detailCache.keys().next().value);}
  function prefetchDetail(id,pc){
    const path=(pc?'/api/pc/sessions/':'/api/threads/')+encodeURIComponent(id);
    const row=(pc?state.pcSessions:state.threads).find(item=>item.id===id);
    if(!row||row.running||!visiblePage()||!$('lockOverlay').hidden||navigator.connection?.saveData||detailCache.has(path)||prefetches.has(path))return;
    const controller=new AbortController(),entry={controller};prefetches.set(path,entry);
    entry.promise=apiFetch(path+'?page=1&slim=1&peek=1',{signal:controller.signal,silent:true,cache:'no-store',priority:'low'}).then(data=>{
      if(!controller.signal.aborted && validVersion(data.version) && (data.thread||data.session)?.id===id){cacheDetail(path,data);return data;}
    }).catch(()=>{}).finally(()=>{if(prefetches.get(path)===entry)prefetches.delete(path);});
  }
  function rememberOpen(id,pc){
    try{localStorage.setItem(lastOpenKey,JSON.stringify({id,pc}));}catch(_){}
  }
  function scheduleIdleDetail(){
    let last;
    try{last=JSON.parse(localStorage.getItem(lastOpenKey));}catch(_){return;}
    if(!last || typeof last.pc!=='boolean' || typeof last.id!=='string')return;
    const work=async()=>{
      if(navigation || !visiblePage() || !$('lockOverlay').hidden || navigator.connection?.saveData)return;
      prefetchDetail(last.id,last.pc);
    };
    if(window.requestIdleCallback)window.requestIdleCallback(work,{timeout:1000});else setTimeout(work,180);
  }
  function syncSelectedRow(){
    const box=$('threadList');if(!box)return false;
    const pc=Boolean(state.activePcSessionId), id=state.activePcSessionId||state.activeThreadId;
    const row=box.querySelector(`[${pc?'data-pcsid':'data-tid'}="${CSS.escape(String(id))}"]`);
    const old=box.querySelector('.thread-row.is-active');if(old && old!==row){old.classList.remove('is-active');old.removeAttribute('aria-current');}
    if(row){row.classList.add('is-active');row.setAttribute('aria-current','true');}
    const selected = (pc ? state.pcSessions : state.threads).find(item => item.id === id);
    const activeFolder = selected && threadFolderKey(selected, pc);
    for (const folder of box.querySelectorAll('.folder-head[data-toggle-folder]')) {
      folder.classList.toggle('is-current-ws', !pc && folder.dataset.toggleFolder === normWsPath(state.workspaceDir));
      const group = folder.closest('.folder-group');
      if (group) group.classList.toggle('has-active', group.classList.contains('is-collapsed') && folder.dataset.toggleFolder === activeFolder);
    }
    return Boolean(row);
  }
  function finishConversationView(epoch,reconnect,version,unchanged){
    clearTimeout(skeletonTimer);
    if(!unchanged || renderedPath!==historyPath() || renderedVersion!==version){renderStream();scrollBottom(reconnect);}
    renderedPath=historyPath();renderedVersion=version;
    const update=()=>{if(epoch===navigation){syncControlsUI();if(!syncSelectedRow())renderThreads();}};
    if(reconnect)requestAnimationFrame(()=>requestAnimationFrame(update));else update();
  }
  let historyPage={before:null};
  const historyPath=()=>state.activePcSessionId?'/api/pc/sessions/'+encodeURIComponent(state.activePcSessionId):'/api/threads/'+encodeURIComponent(state.activeThreadId);
  function resetHistory(data={}) {
    closeMeter();
    historyPage={before:data.before??null, revision:data.session?.synced_at, busy:false};
    updateHistoryButton();
  }
  function updateHistoryButton(){
    const btn=$('olderMessages');if(!btn)return;
    btn.hidden=historyPage.before==null;btn.disabled=historyPage.busy;
    btn.textContent=historyPage.busy?'正在读取…':'↑ 查看更早消息';
  }
  async function loadOlder(){
    const page=historyPage,path=historyPath();
    if(page.before==null || page.busy || sending || loadingConversation)return;
    page.busy=true;updateHistoryButton();
    try {
      const data=await apiFetch(path+'?page=1&slim=1&peek=1&before='+page.before,{silent:true});
      if(page!==historyPage || path!==historyPath())return;
      if(data.session && data.session.synced_at!==page.revision){
        await selectPcSession(state.activePcSessionId,false);showToast('本机记录已同步，已刷新到最新消息');return;
      }
      const sc=$('chatScroll'),anchor=$('chatStream').firstElementChild,top=anchor?.getBoundingClientRect().top;
      const existing=new Set(state.messages.map(m=>m.id));
      state.messages=[...data.messages.filter(m=>!existing.has(m.id)),...state.messages];
      page.before=data.before??null;updateHistoryButton();renderStream();syncControlsUI();
      if(anchor)sc.scrollTop+=anchor.getBoundingClientRect().top-top;
    }catch(err){if(page===historyPage)showToast(err.message);}
    finally{if(page===historyPage){page.busy=false;updateHistoryButton();}}
  }
  function selectConversation(id,pc,reconnect,load){
    closeSideFilter();
    if(subagentView && (pc||id!==state.activeThreadId))closeSubagent();
    if(reconnect)dismissTaskPopups(pc?'pc':'cloud',id);
    closeMeter();
    const key=(pc?'pc:':'thread:')+id;
    if(selection?.key===key)return selection.promise;
    const active=pc?state.activePcSession:state.activeThread, socket=pc?state.pcWs:state.threadWs;
    if(reconnect && active?.id===id && (socket?.readyState===0 || socket?.readyState===1)){toggleMobileSidebar(false);return Promise.resolve();}
    const entry={key};selection=entry;
    entry.promise=load(id,reconnect).finally(()=>{if(selection===entry)selection=null;});
    return entry.promise;
  }
  const drafts = new Map(), previews = new WeakMap();
  const draftKey = () => state.activePcSessionId ? 'pc:'+state.activePcSessionId : state.activeThreadId || 'new';
  function storeDraft(key=draftKey(), text=$('promptInput').value, attachments=files, quotes=state.quotes) {
    drafts.set(key,{text,attachments:[...attachments],quotes:cloneQuotes(quotes)});
    try { sessionStorage.setItem('tailai:draft:'+key,JSON.stringify({text,quotes})); } catch (_) {}
  }
  function restoreDraft(key) {
    closeQuoteEditor();
    let draft=drafts.get(key);
    if(!draft) try {draft=JSON.parse(sessionStorage.getItem('tailai:draft:'+key));}catch(_){}
    if(slashItems.length || mentionKey) hideSlashMenu();
    $('promptInput').value=draft?.text||''; files=draft?.attachments||[]; state.quotes=cloneQuotes(draft?.quotes||[]);
    $('promptInput').style.height='auto'; renderFiles();renderQuoteTray();
  }
  function beginSelection(id,pc) {
    if(side && (pc || side.thread.parent_thread_id!==id))closeBranch();
    const path=(pc?'/api/pc/sessions/':'/api/threads/')+encodeURIComponent(id), cached=detailCache.get(path);
    stopIdleDetail(path);clearTimeout(skeletonTimer);
    storeDraft(); navigation++;loadingConversation=true;resetHistory();
    currentChoice = !pc && pendingChoices.has(id) ? {id, choice:pendingChoices.get(id).choice} : null;
    connectThreadWs(null); closePcSessionWs();
    state.activeThreadId=pc?null:id;state.activePcSessionId=pc?id:null;
    state.activeThread=cached?.thread||null;state.activePcSession=cached?.session||null;
    if(cached?.thread)state.permissionMode=cached.thread.permission_mode||'auto';
    restoreDraft(draftKey());toggleMobileSidebar(false);syncSelectedRow();
    if(renderedPath!==path){cards.clear();$('chatStream').replaceChildren();}
    state.messages=cached?.messages.slice()||[];
    state.compactEvents=(!pc&&cached?.compact_events)||[];
    state.compactionStatus=pc?null:cached?.compaction_status??null;
    if(!cached || renderedPath!==path || renderedVersion!==cached.version){renderStream();if(cached)scrollBottom(true);}
    if(cached)syncControlsUI();
    renderedPath=path;renderedVersion=cached?.version;
    if(!cached){const epoch=navigation;$('mainStage').classList.remove('is-empty');
      skeletonTimer=setTimeout(()=>{if(navigation===epoch && loadingConversation && !state.messages.length)$('chatStream').innerHTML='<div class="chat-skeleton" role="status">正在读取会话…</div>';},100);}
    return navigation;
  }
  async function conversationData(path,epoch) {
    detailController?.abort();
    const controller=detailController=new AbortController(), cached=detailCache.get(path);
    try {
      const prefetched=await prefetches.get(path)?.promise;
      if(controller.signal.aborted || epoch!==navigation)return null;
      if(prefetched)return prefetched;
      const data=await apiFetch(path+'?page=1&slim=1'+(cached?'&known_version='+cached.version:''),{signal:controller.signal,silent:Boolean(cached)});
      if(controller.signal.aborted || epoch!==navigation)return null;
      if(data.unchanged){
        if(!cached || data.version!==cached.version)throw new Error('会话缓存版本不一致');
        return {unchanged:true,version:data.version};
      }
      detailCache.delete(path);
      if(validVersion(data.version)){
        cacheDetail(path,data);
      }
      return data;
    } catch(err){if(!controller.signal.aborted && epoch===navigation){showToast(err.message);renderStream();}return null;}
    finally {if(detailController===controller){detailController=null;if(epoch===navigation)loadingConversation=false;}}
  }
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
  // 页面事件、分支会话与初始化。
  function bindMsgNav(){
    const nav=msgNavState,root=$('msgNav'),panel=$('msgNavPanel'),sc=$('chatScroll');if(!root||nav.bound)return;nav.bound=true;
    const unlock=()=>{nav.lock=null;};
    for(const event of ['wheel','touchstart','pointerdown'])sc.addEventListener(event,unlock,{passive:true});
    sc.addEventListener('scroll',()=>scheduleMsgNav(),{passive:true});window.addEventListener('resize',()=>scheduleMsgNav());
    if(window.ResizeObserver){const observer=new ResizeObserver(()=>scheduleMsgNav());for(const el of [sc,document.querySelector('.floating-header'),document.querySelector('.composer-stage')])observer.observe(el);}
    const track=$('msgNavTrack');let drag=null,frame=0,repeat=0,skip=null,lastWheel=-Infinity;
    for(const event of ['pointerover','focusin'])track.addEventListener(event,e=>{if(!drag)navPreview(e.target.closest('[data-nav-track-index]'));});
    for(const event of ['pointerleave','focusout','scroll'])track.addEventListener(event,()=>{if(!nav.scrubbing)navPreview(null);});
    const pick=()=>{
      const first=track.children[0]?.getBoundingClientRect();if(!first?.height)return;
      const pos=Math.max(0,Math.min(track.children.length-1,Math.floor((drag.y-first.top)/first.height)));
      if(drag.pos!==pos){drag.pos=pos;navJump(pos,true,false);}navPreview(track.children[pos]);
    };
    const edge=()=>{
      frame=0;if(!nav.scrubbing)return;
      const box=track.getBoundingClientRect(),speed=Math.min(0,drag.y-box.top-18)+Math.max(0,drag.y-box.bottom+18);
      const before=track.scrollTop;track.scrollTop+=Math.max(-18,Math.min(18,speed));
      if(before!==track.scrollTop){pick();frame=requestAnimationFrame(edge);}
    };
    track.addEventListener('pointerdown',event=>{
      if(event.button!==0||drag||event.isPrimary===false)return;
      skip=null;drag={id:event.pointerId,start:event.clientY,y:event.clientY,pos:-1};
      event.target.setPointerCapture?.(event.pointerId);
    });
    track.addEventListener('pointermove',event=>{
      if(!drag||event.pointerId!==drag.id)return;drag.y=event.clientY;
      if(!nav.scrubbing&&Math.abs(drag.y-drag.start)<3)return;
      nav.scrubbing=true;root.classList.add('is-scrubbing');pick();if(!frame)frame=requestAnimationFrame(edge);
    });
    const finish=event=>{
      if(!drag||event.pointerId!==drag.id)return;
      if(nav.scrubbing){if(event.type==='pointerup'){skip=track;navJump(drag.pos,true);}root.classList.remove('is-scrubbing');navPreview(null);}
      drag=null;nav.scrubbing=false;if(frame)cancelAnimationFrame(frame);frame=0;
    };
    for(const event of ['pointerup','pointercancel','lostpointercapture'])track.addEventListener(event,finish);
    const stop=()=>{clearTimeout(repeat);repeat=0;};
    for(const [action,delta] of [['prev',-1],['next',1]]){
      const button=root.querySelector(`[data-nav="${action}"]`);
      if(!button)continue;
      button.addEventListener('pointerdown',event=>{
        if(event.button!==0||event.isPrimary===false)return;stop();skip=null;
        const step=()=>{if(button.disabled)return;skip=button;navJump(nav.current+delta,true,false);repeat=setTimeout(step,95);};repeat=setTimeout(step,320);
      });
      for(const event of ['pointerup','pointerleave','pointercancel','lostpointercapture'])button.addEventListener(event,stop);
    }
    window.addEventListener('blur',()=>{stop();if(drag)finish({pointerId:drag.id});});
    root.addEventListener('wheel',event=>{
      if(panel.contains(event.target)||!event.deltaY)return;
      if(!event.shiftKey&&track.scrollHeight>track.clientHeight+2){if(!track.contains(event.target)){event.preventDefault();track.scrollTop+=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?track.clientHeight:1);}event.stopPropagation();return;}
      event.preventDefault();event.stopPropagation();if(event.timeStamp-lastWheel<90)return;lastWheel=event.timeStamp;navJump(nav.current+Math.sign(event.deltaY),true);
    },{passive:false});
    const close=(focus=true)=>{panel.hidden=true;if(focus)$('msgNavCount').focus();scheduleMsgNav(true);};
    document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!root.contains(e.target))close(false);});
    root.addEventListener('click',event=>{
      if(skip&&event.detail&&(skip===event.target||skip.contains(event.target))){skip=null;return;}
      const button=event.target.closest('button');if(!button)return;const action=button.dataset.nav;
      const index=button.dataset.navIndex??button.dataset.navTrackIndex;if(index!==undefined){navJump(nav.rows.findIndex(row=>row.index===Number(index)));return;}
      if(action==='prev'||action==='next'){navJump(nav.current+(action==='next'?1:-1));return;}
      if(action==='top'||action==='bottom'){unlock();sc.scrollTo({top:action==='top'?0:sc.scrollHeight,behavior:'smooth'});return;}
      if(action==='older'){$('olderMessages').click();return;}
      if(action==='toggle'&&panel.hidden){panel.hidden=false;navPreview(null);$('msgNavSearch').focus();}
      else if(action==='close'||action==='toggle'){close();return;}
      else if(action==='user'||action==='all'){nav.filter=action;unlock();}
      scheduleMsgNav(true);
    });
    $('msgNavSearch').addEventListener('input',event=>{nav.query=event.target.value.trim().toLowerCase();unlock();scheduleMsgNav(true);});
    document.addEventListener('keydown',event=>{
      if(root.hidden||event.defaultPrevented||event.isComposing)return;
      if(event.key==='Escape'&&!panel.hidden){close();return;}
      if(!['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(event.key))return;
      if(!event.altKey){unlock();return;}
      if(event.ctrlKey||event.metaKey||event.shiftKey||!['ArrowUp','ArrowDown'].includes(event.key)||event.target.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="dialog"]'))return;
      if(Array.from(document.querySelectorAll('[role="dialog"],#lockOverlay,#overviewDrawer')).some(node=>node.getClientRects().length))return;
      event.preventDefault();navJump(nav.current+(event.key==='ArrowUp'?-1:1));
    });scheduleMsgNav(true);
  }
  function redrawGatewayDiscover(clearKey = false) {
    const card = $('gatewayDiscoverCard');
    if (!card) return;
    const secret = clearKey ? '' : card.querySelector('[name="api_key"]')?.value;
    card.innerHTML = renderGatewayDiscover();
    const input = card.querySelector('[name="api_key"]');
    if (input && secret) input.value = secret;
  }

  function redrawGatewaySaved() {
    const list = $('gatewaySavedCards');
    if (list) list.innerHTML = renderSavedGatewayProviders();
  }

  function updateGatewayDraft(field) {
    const form = field.form;
    const kind = form?.dataset.gwForm;
    if (!kind || field.name === 'api_key') return;
    const fields = form.elements;
    if (kind === 'bind') {
      const d = state.gatewayBindModal;
      if (!d) return;
      if (field.name === 'model_choice') fields.model.value = field.value;
      if (field.name === 'model') {
        for (const choice of form.querySelectorAll('[name="model_choice"]')) choice.checked = choice.value === field.value;
      }
      Object.assign(d, {engine: fields.engine.value, model: fields.model.value, name: fields.namedItem('name').value, activate: fields.activate.checked});
    } else if (kind === 'local') {
      const gateway_id = fields.gateway_id.value;
      const gateway = state.gatewayDiscover?.gateways?.find(g => g.id === gateway_id);
      const changed = field.name === 'gateway_id';
      state.gatewayDraft = {gateway_id, protocol: changed ? gateway.protocol : fields.protocol.value};
      if (changed) redrawGatewayDiscover(true);
    }
  }

  function applyGatewayResult(res,{resetModel=false,clearUsage=true}={}) {
    const engine=state.selectedEngine;
    const previousBinding=state.engines.find(row=>row.id===engine)?.gateway_binding;
    if (res.custom_providers) state.customProviders = res.custom_providers;
    if (res.engine_accounts) state.engineAccounts = res.engine_accounts;
    if (res.gateway_bindings) state.gatewayBindings = res.gateway_bindings;
    if (res.glm_config) state.glmConfig = res.glm_config;
    if (res.kimi_config) state.kimiConfig = res.kimi_config;
    if (res.muse_config) state.museConfig = res.muse_config;
    if (res.engines) {
      const spec=res.engines.find(row=>row.id===engine);
      const binding=spec?.gateway_binding || state.gatewayBindings?.[engine]?.[engineGroup(engine).active];
      if(spec && (resetModel || binding || previousBinding)){
        const model=resetModel || (previousBinding&&!binding)
          ? spec.preset_models?.find(row=>row.id===state.selectedModel)?.id || spec.default_model || ''
          : validAccountModel(spec,state.selectedModel,binding);
        if(model!==state.selectedModel){state.selectedModel=model;state.selectedEffort='';}
      }
      replaceEngines(res.engines);
    }
    if(clearUsage)clearUsageSnapshot();
    syncControlsUI();
    if(modelMenu && modelMenu.snapshot!==modelMenuSnapshot(modelMenu.engId))openModelSheet(modelMenu.engId);
    redrawGatewaySaved();
    const panel = $('accountPanel');
    if (accountPanelVisible(panel)) refreshAccountRows(panel, engineGroup(panel.dataset.engine));
  }

  async function saveProviderWithMount(form){
    const draft=state.customDraft, fields=form.elements, official=form.dataset.official==='true';
    const engine=form.querySelector('[name="bind_engine"]:checked')?.value || '';
    const activate=fields.bind_activate.checked;
    const button=form.querySelector('[type=submit]'), status=form.querySelector('[role=status]');
    const id=draft.id;
    let saved=draft.mount_pending ? state.customProviders.find(row=>row.id===id) : null;
    button.disabled=true;
    try{
      if(!saved){
        syncCustomDraftInputs();
        status.textContent=official?'正在同步官方模型…':'正在同步模型并保存…';
        const {name,base_url,api_key,protocol,default_exit,models,default_model}=draft;
        const body=official?{api_key:api_key.trim(),default_exit}:{id,name,base_url,api_key,protocol:normalizeGatewayProtocol(protocol),default_exit,models,default_model};
        const res=await apiFetch(official?'/api/providers/openai-official':'/api/custom-providers',{
          method:'POST',body:JSON.stringify({...body,...readBudgetInputs(form)})
        });
        saved=official?res.custom_providers?.find(row=>row.id===officialId):res.provider;
        applyGatewayResult(res);
        if(!saved?.id)throw new Error('未找到已保存的渠道');
        if(state.customDraft===draft){
          loadCustomDraftFromId(saved.id);
          Object.assign(state.customDraft,{bind_engine:engine,bind_activate:activate});
        }
      }
      if(engine){
        status.textContent='渠道已保存，正在挂载账号…';
        if(!compatibleGatewayEngines(saved.protocol).some(([id])=>id===engine))throw new Error('目标 CLI 与渠道协议不兼容');
        const existing=Object.entries(state.gatewayBindings[engine] || {}).find(([,binding])=>binding.provider_id===saved.id);
        const name=existing?accountName(engine,existing[0]):saved.name.slice(0,48);
        const res=await apiFetch('/api/gateways/bind-cli',{method:'POST',body:JSON.stringify({
          engine,provider_id:saved.id,name,activate
        })});
        applyGatewayResult(res);
      }
      if(form.isConnected){
        if(official)loadCustomDraftFromId(officialId);
        else resetCustomDraft();
        state.customDraft.mount_status=engine?'模型已同步，已挂载到 '+gatewayEngines[engine]+'。':'模型已同步，已存入凭据池。';
        refreshCustomPane();
      }
    }catch(error){
      if(form.isConnected && saved?.id){
        Object.assign(state.customDraft,{mount_pending:true,mount_status:'渠道已保存，挂载未完成。'+(error.message || '请重试')});
        refreshCustomPane();
      }else{
        status.textContent=error.message || '保存渠道失败';
      }
    }finally{
      button.disabled=false;
    }
  }

  async function gatewayMutation(path, method, body, success) {
    if (state.gatewayBusy) return false;
    state.gatewayBusy = true;
    state.gatewayError = '';
    redrawGatewayDiscover();
    let clearKey = false;
    try {
      const res = await apiFetch('/api/gateways/' + path, {method, body: body ? JSON.stringify(body) : undefined});
      if (path === 'bind-cli') state.gatewayBindModal = null;
      applyGatewayResult(res);
      clearKey = path === 'import';
      state.gatewayError = res.warning || '';
      showToast(res.warning || success);
      return true;
    } catch (err) {
      state.gatewayError = err.message || '网关操作失败';
      showToast(state.gatewayError);
      return false;
    } finally {
      state.gatewayBusy = false;
      redrawGatewayDiscover(clearKey);
    }
  }

  async function submitGatewayForm(form) {
    const fields = form.elements, kind = form.dataset.gwForm;
    if (kind === 'bind') {
      const d = state.gatewayBindModal;
      if (d) await gatewayMutation('bind-cli', 'POST', {provider_id: d.provider_id, engine: fields.engine.value,
        model: fields.model.value.trim(), name: fields.namedItem('name').value.trim(), activate: fields.activate.checked}, 'CLI 账号已挂载');
      return;
    }
    if (kind === 'local') {
      await gatewayMutation('import', 'POST', {gateway_id: fields.gateway_id.value,
        protocol: fields.protocol.value, api_key: fields.api_key.value.trim()}, '网关渠道已导入');
    }
  }

  async function gatewayAction(button) {
    const {gwAction, provider, engine, account} = button.dataset;
    if (gwAction === 'settings') { openCustomManagerSheet(); return; }
    if (gwAction === 'bind' || gwAction === 'cancel-bind') {
      const p = state.customProviders.find(row => row.id === provider);
      state.gatewayBindModal = p ? {provider_id: p.id, engine: compatibleGatewayEngines(p.protocol)[0][0], model: p.default_model || p.models?.[0] || '', name: p.name.slice(0, 48), activate: false} : null;
      redrawGatewaySaved();
      return;
    }
    if (state.gatewayBusy) return;
    if (gwAction === 'discover') await loadGatewayDiscover(true);
    if (gwAction === 'sync') await gatewayMutation('sync/' + encodeURIComponent(provider), 'POST', null, '渠道模型已同步');
    if (gwAction === 'unbind') await gatewayMutation('bind-cli/' + encodeURIComponent(engine) + '/' + encodeURIComponent(account), 'DELETE', null, 'CLI 账号已解绑');
  }

  function handleUsageEvent(msg) {
    if (msg.type !== 'usage_updated') return false;
    state.usageStale = true;
    if (usageVisible() || state.uiPrefs.drawer_open) void refreshUsageView(false);
    return true;
  }

  let sideFilterBranch = '', sideFilterBeside = false;
  const sideFilterClamp = (value, min, max) => Math.max(min, Math.min(max, value));
  function placeSideFilter() {
    const pop = $('sideFilterPopover'), anchor = $('sideGroupModeBtn');
    if (!pop || pop.hidden || !anchor.getBoundingClientRect) return;
    const rect = anchor.getBoundingClientRect();
    if (rect.right <= 0 || rect.width <= 0) { closeSideFilter(); return; }
    const v = window.visualViewport, pad = 8, gap = 6;
    const left = (v?.offsetLeft || 0) + pad, top = (v?.offsetTop || 0) + pad;
    const right = left + (v?.width || window.innerWidth) - 2 * pad;
    const bottom = top + (v?.height || window.innerHeight) - 2 * pad;
    const main = $('sideFilterMain'), choices = $('sideFilterChoices');
    const width = Math.min(254, Math.max(0, right - left));
    const x = sideFilterClamp(rect.right - width, left, right - width);
    sideFilterBeside = right - (x + width) >= 176;
    if (sideFilterBranch) {
      const slot = $(sideFilterBranch === 'group' ? 'sideFilterGroupSlot' : 'sideFilterSortSlot');
      const target = sideFilterBeside ? pop : slot;
      if (choices.parentElement !== target) target.append(choices);
      choices.classList.toggle('is-inline', !sideFilterBeside);
      choices.style.width = sideFilterBeside ? '170px' : '';
      choices.style.maxHeight = sideFilterBeside ? Math.max(0, bottom - top) + 'px' : '';
    }
    Object.assign(main.style, {width:width + 'px',maxHeight:Math.max(0, bottom - top) + 'px'});
    const h = main.offsetHeight, below = rect.bottom + gap, above = rect.top - gap - h;
    const y = sideFilterClamp(below + h > bottom && above >= top ? above : below, top, bottom - h);
    Object.assign(pop.style, {left:x + 'px',top:y + 'px'});
    if (sideFilterBranch && sideFilterBeside) {
      const row = $(sideFilterBranch === 'group' ? 'sideFilterGroup' : 'sideFilterSort');
      Object.assign(choices.style, {left:x + width + gap + 'px',top:sideFilterClamp(row.getBoundingClientRect().top, top, bottom - choices.offsetHeight) + 'px'});
    }
  }
  function syncSideFilterUI(counts) {
    const group = effectiveSidebarGroupBy(), sort = effectiveSidebarSortBy();
    const label = sidebarGroups.find(([key]) => key === group)[1];
    const pc = state.sideScope === 'pc', archived = archivedOnly();
    const text = (id, value) => { const node = $(id); if (node && node.textContent !== value) node.textContent = value; };
    text('sideFolderHeading', group === 'none' ? '全部对话' : group === 'project' && pc ? '本机项目' : label);
    text('sideGroupModeLabel', label);
    text('sideFilterGroupValue', label);
    text('sideFilterSortValue', sidebarSorts.find(([key]) => key === sort)[1]);
    const add = $('sideAddFolderBtn');
    if (add) add.hidden = pc;
    const toggle = $('sideGroupModeBtn');
    toggle?.setAttribute('aria-label', '侧栏筛选：' + label);
    const status = runningOnly ? 'running' : inboxOnly && !pc ? 'inbox' : doneOnly ? 'done' : '';
    toggle?.classList?.toggle('has-filter', Boolean(archived || status));
    const arch = $('sideArchivedOnly');
    if (arch) {
      arch.disabled = pc;
      arch.setAttribute('aria-checked', String(archived));
    }
    const note = $('sideArchiveNote');
    if (note) note.hidden = !pc;
    if (counts) {
      const bar = $('sideActiveFilterBar'), chips = $('sideActiveFilterChips'), badge = $('sideAdvancedCount');
      if (bar) bar.hidden = !archived && !status;
      if (chips) {
        const labels = {running:'运行中',inbox:'需处理',done:'已完成'};
        const chip = (name, n) => `<span class="side-active-chip">${name} ${n}</span>`;
        const html = (archived ? chip('仅已归档', visibleCloudThreads().length) : '') + (status ? chip(labels[status], counts[status]) : '');
        if (chips.innerHTML !== html) chips.innerHTML = html;
      }
      if (badge) {
        const total = counts.running + counts.inbox + counts.done;
        badge.hidden = !total && !status;
        text('sideAdvancedCount', total ? String(total) : '•');
      }
    }
    placeSideFilter();
  }
  function setSideFilterBranch(branch, focus = false) {
    sideFilterBranch = branch;
    const choices = $('sideFilterChoices');
    $('sideFilterGroup').setAttribute('aria-expanded', String(branch === 'group'));
    $('sideFilterSort').setAttribute('aria-expanded', String(branch === 'sort'));
    choices.hidden = !branch;
    if (branch) {
      const group = branch === 'group';
      choices.setAttribute('aria-label', group ? '分组方式' : '排序方式');
      const selected = group ? effectiveSidebarGroupBy() : effectiveSidebarSortBy();
      choices.innerHTML = (group ? sidebarGroups : sidebarSorts).map(([value,label]) =>
        `<button type="button" class="side-filter-row" data-side-option="${value}" aria-pressed="${value === selected}"><span>${label}</span><span aria-hidden="true">${value === selected ? '✓' : ''}</span></button>`).join('');
    }
    placeSideFilter();
    if (focus && branch) choices.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
  }
  function closeSideFilter(focus = false) {
    const pop = $('sideFilterPopover');
    if (!pop || pop.hidden !== false) return false;
    pop.hidden = true;
    const button = $('sideGroupModeBtn');
    button.setAttribute('aria-expanded', 'false');
    if (focus) button.focus?.({preventScroll:true});
    return true;
  }
  function bindSideFilter() {
    const pop = $('sideFilterPopover'), trigger = $('sideGroupModeBtn');
    if (!pop || !trigger) return;
    const advanced = $('sideFilterAdvanced'), body = $('sideFilterAdvancedBody');
    const setAdvanced = open => {
      body.hidden = !open;
      advanced.setAttribute('aria-expanded', String(open));
      placeSideFilter();
    };
    trigger.addEventListener('click', () => {
      if (closeSideFilter()) return;
      nativeHaptic();
      pop.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      setSideFilterBranch('');
      setAdvanced(Boolean(runningOnly || inboxOnly || doneOnly));
      syncSideFilterUI();
      $('sideFilterGroup').focus?.({preventScroll:true});
    });
    for (const id of ['sideFilterGroup','sideFilterSort']) {
      const row = $(id);
      row.addEventListener('pointerenter', event => {
        if (sideFilterBeside && event.pointerType === 'mouse' && sideFilterBranch !== row.dataset.sideChoice) setSideFilterBranch(row.dataset.sideChoice);
      });
      row.addEventListener('click', () => setSideFilterBranch(!sideFilterBeside && sideFilterBranch === row.dataset.sideChoice ? '' : row.dataset.sideChoice, true));
    }
    $('sideFilterChoices').addEventListener('click', event => {
      const value = event.target.closest('[data-side-option]')?.dataset.sideOption;
      const group = sideFilterBranch === 'group';
      if (!sidebarChoice(group ? sidebarGroups : sidebarSorts, value)) return;
      saveUiPrefs(group ? sidebarGroupPatch(value) : {sidebar_sort_by:value});
      closeSideFilter(true);
      renderThreads();
    });
    $('sideArchivedOnly').addEventListener('click', () => {
      if (state.sideScope === 'pc') return;
      saveUiPrefs({sidebar_archived_only:!archivedOnly()});
      resetQuickFilterRows();
      renderThreads();
    });
    advanced.addEventListener('click', () => { setSideFilterBranch(''); setAdvanced(body.hidden); });
    $('sideClearFilters').addEventListener('click', () => {
      runningOnly = inboxOnly = doneOnly = false;
      resetQuickFilterRows();
      if (archivedOnly()) saveUiPrefs({sidebar_archived_only:false});
      renderThreads();
      trigger.focus?.({preventScroll:true});
    });
    document.addEventListener('pointerdown', event => {
      if (!pop.hidden && !pop.contains(event.target) && !trigger.contains(event.target)) closeSideFilter();
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !closeSideFilter(true)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    const resize = () => {
      if (floatingSidebar() && !$('sidebar').classList.contains('is-mobile-open')) closeSideFilter();
      else placeSideFilter();
    };
    window.addEventListener('resize', resize);
    $('sidebar').addEventListener('transitionend', event => { if (event.target === $('sidebar')) placeSideFilter(); });
    window.visualViewport?.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('scroll', placeSideFilter);
  }

  async function confirmSidebarDelete(button, id, fromMenu = false) {
    if (!button.classList.contains('confirm-del')) {
      const label = button.innerHTML;
      button.classList.add('confirm-del');
      button.textContent = '确认删除？';
      setTimeout(() => { button.classList.remove('confirm-del'); button.innerHTML = label; }, 3000);
      return;
    }
    button.disabled = true;
    try {
      await apiFetch(`/api/threads/${encodeURIComponent(id)}`, {method:'DELETE'});
      if (fromMenu) closeSheet();
      if (side?.thread.id === id || side?.thread.parent_thread_id === id) closeBranch();
      state.threads = state.threads.filter(t => t.id !== id);
      for (const t of state.threads) if (t.parent_thread_id === id) t.parent_thread_id = null;
      const patch = {};
      if (isThreadArchived(id)) patch.archived_threads = state.uiPrefs.archived_threads.filter(key => key !== id);
      if (state.uiPrefs.sidebar_manual_order.includes(id)) patch.sidebar_manual_order = state.uiPrefs.sidebar_manual_order.filter(key => key !== id);
      if (Object.keys(patch).length) saveUiPrefs(patch);
      if (state.activeThreadId === id) await startFreshCanvas();
      else renderThreads();
    } catch (err) { showToast(err.message); }
    finally { button.disabled = false; }
  }

  function bindEvents() {
    bindWaveEvents();
    syncSidebarToggleAria();
    $('toggleSidebarBtn').addEventListener('click', () => handleSidebarToggle());
    $('sidebarBackdrop').addEventListener('click', () => toggleMobileSidebar(false));
    $('newChatSideBtn').addEventListener('click', () => startFreshCanvas());
    $('newChatTopBtn').addEventListener('click', () => startFreshCanvas());
    $('themeBtn').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      nativeHaptic();
      applyTheme(next);
    });

    $('composerMoreBtn')?.addEventListener('click', () => {
      const tools = $('composerMoreTools'), btn = $('composerMoreBtn');
      if (!tools || !btn) return;
      const open = !tools.classList.toggle('is-collapsed');
      btn.setAttribute('aria-expanded', String(open));
    });
    bindModelMenu();
    $('modelChipBtn').addEventListener('click', () => modelMenu?closeModelMenu(true):openModelSheet());
    $('exitChipBtn').addEventListener('click', () => openExitSheet(false));
    $('workspaceBtn').addEventListener('click', () => openWorkspaceSheet());
    bindMeters();
    bindModePopover();

    if ($('sideAddFolderBtn')) {
      $('sideAddFolderBtn').addEventListener('click', () => openAddFolderSheet());
    }
    bindSideFilter();

    bindOverview();
    bindSubagentPane();
    bindInbox();
    bindMsgNav();
    $('topUsageBtn')?.addEventListener('click', () => openUsageSheet(false, 'quotas'));
    $('sideSettingsBtn').onclick=()=>openSettingsSheet();
    $('quickAuthChip').onclick=()=>openSettingsSheet('auth');

    $('sheetCloseBtn').addEventListener('click', () => closeSheet());
    $('sheetOverlay').addEventListener('click', (e) => {
      if (e.target === $('sheetOverlay')) closeSheet();
    });

    const ta = $('promptInput');
    $('clearDraftText').onclick = () => {
      ta.value = '';
      ta.dispatchEvent(new Event('input', {bubbles:true}));
      ta.focus();
    };
    $('attachBtn').onclick = () => $('attachmentPicker').click();
    $('attachmentPicker').onchange = e => { queueFiles(e.target.files); e.target.value = ''; };
    ta.addEventListener('paste', e => {
      const clip = e.clipboardData;
      if (!clip) return;
      const pasted = clip.files.length ? [...clip.files] : [...clip.items].filter(x => x.kind === 'file').map(x => x.getAsFile()).filter(Boolean);
      if (pasted.length) { e.preventDefault(); queueFiles(pasted); return; }
      const id=parsedReference(clip.getData('text/plain'));
      if(id && state.threadHistoryEnabled && !state.activePcSessionId){e.preventDefault();selectReference(id);}
    });
    let draftSaveTimer = null, resizeRaf = 0;
    const flushDraftSave = () => { if (draftSaveTimer) { clearTimeout(draftSaveTimer); draftSaveTimer = null; storeDraft(); } };
    const scheduleDraftSave = () => { clearTimeout(draftSaveTimer); draftSaveTimer = setTimeout(() => { draftSaveTimer = null; storeDraft(); }, 220); };
    ta.addEventListener('input', event => {
      if(event.isComposing) hideSlashMenu(); else showSlashMenu();
      syncComposerActions();
      scheduleDraftSave();
      if (!resizeRaf) {
        resizeRaf = requestAnimationFrame(() => {
          resizeRaf = 0;
          ta.style.height = 'auto';
          ta.style.height = Math.min(ta.scrollHeight, 210) + 'px';
        });
      }
    });
    ta.addEventListener('focus',()=>showSlashMenu());
    ta.addEventListener('click',()=>showSlashMenu());
    ta.addEventListener('keyup',event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key))showSlashMenu();});
    ta.addEventListener('blur',()=>{flushDraftSave();hideSlashMenu();});
    ta.addEventListener('compositionstart',()=>{composing=true;});
    ta.addEventListener('compositionend',()=>{composing=false;showSlashMenu();});
    $('slashMenu').addEventListener('mousedown',event=>event.preventDefault());
    $('slashMenu').addEventListener('click',event=>{const name=event.target.closest('[data-slash]')?.dataset.slash;if(name) acceptSlash(name,true);});
    ta.addEventListener('keydown', composerKeydown);
    $('sendBtn').addEventListener('click', sendOrStop);
    $('queueBtn').addEventListener('click', () => submitComposer('queue'));
    $('stopBtn').addEventListener('click', () => stopActiveRun().catch(error=>showToast(error.message)));
    $('queueTray').addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(button) queueAction(button).catch(error=>showToast(error.message));
    });

    // 选模浮层实时筛选：按空白分词匹配标签、倍率与模型 ID，并同步空结果提示。
    const filterModelRows = (input) => {
      const pop = $('modelPopover'), list = pop?.querySelector('.model-pop-list');
      if (!list) return;
      const tokens = String(input.value || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
      let visible = 0;
      list.querySelectorAll('.model-opt-row').forEach((row) => {
        const show = tokens.every((tok) => (row.getAttribute('data-mod-search') || '').includes(tok));
        row.hidden = !show;
        if (show) visible += 1;
      });
      list.scrollTop = 0;
      const hint = list.querySelector('.model-empty-hint');
      if (hint) hint.hidden = visible > 0;
      if (typeof hideModelDepth === 'function') hideModelDepth();
    };
    document.body.addEventListener('input', (e) => {
      if (e.target && e.target.id === 'modelFilterInp') filterModelRows(e.target);
    });
    // Enter 快捷选中当前第一条可见模型，按记忆/默认档位直接提交。
    document.body.addEventListener('keydown', (e) => {
      if (!e.target || e.target.id !== 'modelFilterInp' || e.isComposing || e.key !== 'Enter') return;
      e.preventDefault();
      const list = $('modelPopover')?.querySelector('.model-pop-list');
      const row = list?.querySelector('.model-opt-row:not([hidden])');
      const item = row && modelMenu?.groups?.[Number(row.dataset.group)];
      if (!item) return;
      const opt = item.current || item.options[0];
      commitModel(modelMenu.engId, item.grouped ? opt.id : item.id, item.grouped ? '' : (opt.level || ''));
    });

    document.querySelectorAll('[data-scope-tab]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        nativeHaptic();
        closeSideFilter();
        state.sideScope = btn.getAttribute('data-scope-tab') || 'cloud';
        document.querySelectorAll('[data-scope-tab]').forEach((tab) => {
          tab.setAttribute('aria-selected', String(tab === btn));
        });
        syncControlsUI();
        renderThreads();
        if (state.sideScope === 'pc' && (state.pcSessionsDeferred || !state.pcSessionsLoaded)) {
          await refreshPcSessions(false);
        }
      });
    });

    if ($('pcEngChips')) {
      $('pcEngChips').addEventListener('click', (e) => {
        const chip = e.target.closest('[data-pc-eng]');
        if (!chip) return;
        state.pcFilterEngine = chip.getAttribute('data-pc-eng') || '';
        $('pcEngChips').querySelectorAll('.pc-eng-chip').forEach((c) => {
          c.classList.toggle('is-active', c === chip);
        });
        renderThreads();
      });
    }

    if ($('pcSearchInp')) {
      $('pcSearchInp').addEventListener('input', (e) => {
        state.pcSearchQuery = e.target.value || '';
        renderThreads();
      });
    }

    if ($('topPcPullBtn')) {
      $('topPcPullBtn').addEventListener('click', () => {
        nativeHaptic();
        triggerPcSyncNow({ silent: false, refreshActive: true });
      });
    }
    if ($('pcRefreshBtn')) {
      $('pcRefreshBtn').addEventListener('click', () => {
        nativeHaptic();
        triggerPcSyncNow({ silent: false, refreshActive: true });
      });
    }

    if ($('topPcModeBtn')) {
      $('topPcModeBtn').addEventListener('click', () => openPcControlSheet(false));
    }

    if ($('pcsModeABtn')) {
      $('pcsModeABtn').addEventListener('click', () => {
        nativeHaptic();
        handoffActivePcSession();
      });
    }

    if ($('pcsModeBBtn')) {
      $('pcsModeBBtn').addEventListener('click', async () => {
        nativeHaptic();
        await refreshPcSessions(false);
        const host = primaryPcHost();
        if (host && host.mode === 'B' && host.ws_connected) {
          state.pcTargetMode = 'B';
          syncControlsUI();
        } else {
          openPcControlSheet(true);
        }
      });
    }

    if ($('pcsLockABtn')) {
      $('pcsLockABtn').addEventListener('click', async () => {
        nativeHaptic();
        const host = primaryPcHost();
        await apiFetch('/api/pc/lock-a', {
          method: 'POST',
          body: JSON.stringify({ host_id: host ? host.host_id : '' })
        }).catch(() => {});
        state.pcTargetMode = 'A';
        await refreshPcSessions(false);
      });
    }

    if ($('pcsJumpThreadBtn')) {
      $('pcsJumpThreadBtn').addEventListener('click', async (e) => {
        const jtid = e.currentTarget.dataset.jumpTid;
        if (jtid) {
          state.sideScope = 'cloud';
          await selectThread(jtid, true);
        }
      });
    }

    document.body.addEventListener('submit', async (e) => {
      if (e.target && e.target.id === 'pcUnlockBForm') {
        e.preventDefault();
        const errEl = $('pcUnlockErr');
        const btn = $('pcUnlockSubmitBtn');
        if (errEl) errEl.hidden = true;
        const pin = ($('pcPinInp') && $('pcPinInp').value) || '';
        const ttl = Number(($('pcTtlSel') && $('pcTtlSel').value) || 60);
        const host = primaryPcHost();
        if (btn) btn.disabled = true;
        try {
          const res = await apiFetch('/api/pc/unlock-b', {
            method: 'POST',
            body: JSON.stringify({
              host_id: host ? host.host_id : '',
              pin,
              ttl_minutes: ttl
            })
          });
          if (res.host) {
            state.pcHosts = [res.host, ...state.pcHosts.filter((h) => h.host_id !== res.host.host_id)];
          }
          if (state.activePcSessionId) state.pcTargetMode = 'B';
          closeSheet();
          syncControlsUI();
          renderThreads();
        } catch (err) {
          if (errEl) {
            errEl.textContent = err.message || '解锁失败';
            errEl.hidden = false;
          }
        } finally {
          if (btn) btn.disabled = false;
        }
      }
    });

    document.body.addEventListener('click', async (e) => {
      if (e.target && e.target.id === 'pcSheetRefreshBtn') {
        await triggerPcSyncNow({ silent: false, refreshActive: true });
        openPcControlSheet(false);
      } else if (e.target && e.target.id === 'pcSheetLockABtn') {
        const host = primaryPcHost();
        await apiFetch('/api/pc/lock-a', {
          method: 'POST',
          body: JSON.stringify({ host_id: host ? host.host_id : '' })
        }).catch(() => {});
        state.pcTargetMode = 'A';
        await refreshPcSessions(false);
        openPcControlSheet(false);
      }
    });

    let hoverTimer;
    const listBox=$('threadList'), hoverRow=event=>event.target.closest('.thread-row');
    const warm=row=>{if(row)prefetchDetail(row.dataset.pcsid||row.dataset.tid,Boolean(row.dataset.pcsid));};
    listBox.addEventListener('pointerover',event=>{const row=hoverRow(event);if(row&&!row.contains(event.relatedTarget)){clearTimeout(hoverTimer);hoverTimer=setTimeout(()=>warm(row),120);}});
    listBox.addEventListener('pointerout',event=>{const row=hoverRow(event);if(row&&!row.contains(event.relatedTarget))clearTimeout(hoverTimer);});
    listBox.addEventListener('pointerdown',event=>{clearTimeout(hoverTimer);warm(hoverRow(event));});
    $('threadList').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const row = e.target;
      if (!row || typeof row.matches !== 'function' || !row.matches('[role="button"][tabindex="0"]')) return;
      e.preventDefault();
      row.click();
    });
    $('historySearchBtn').onclick=openHistorySearch;
    listBox.addEventListener('contextmenu',e=>{const row=hoverRow(e);if(row?.dataset.tid){e.preventDefault();showHistoryMenu(row.dataset.tid);}});
    $('threadList').addEventListener('click', async (e) => {
      const menu=e.target.closest('[data-history-menu]');if(menu){closeSideFilter();showHistoryMenu(menu.dataset.historyMenu);return;}
      const archive=e.target.closest('[data-archive-tid]');if(archive){toggleThreadArchive(archive.dataset.archiveTid);return;}
      const newInFolder = e.target.closest('[data-new-in-folder]');
      if (newInFolder) {
        e.stopPropagation();
        nativeHaptic();
        const fpath = newInFolder.getAttribute('data-new-in-folder');
        await startFreshCanvas(fpath);
        return;
      }
      const unpinBtn = e.target.closest('[data-unpin-folder]');
      if (unpinBtn) {
        e.stopPropagation();
        const fnorm = unpinBtn.getAttribute('data-unpin-folder');
        const nextFolders = (state.uiPrefs.sidebar_folders || []).filter((x) => normWsPath(x) !== fnorm);
        saveUiPrefs({ sidebar_folders: nextFolders });
        renderThreads();
        return;
      }
      const expandBtn = e.target.closest('[data-expand-folder]');
      if (expandBtn) {
        e.stopPropagation();
        nativeHaptic();
        toggleFolderExpand(expandBtn.dataset.expandFolder);
        return;
      }
      const folderHead = e.target.closest('[data-toggle-folder]');
      if (folderHead) {
        const key = normFolderKey(folderHead.dataset.toggleFolder);
        const collapsed = new Set((state.uiPrefs.collapsed_folders || []).map(normFolderKey));
        if (!collapsed.delete(key)) collapsed.add(key);
        saveUiPrefs({ collapsed_folders: [...collapsed] });
        renderThreads();
        return;
      }
      const pcRow = e.target.closest('[data-pcsid]');
      if (pcRow) {
        closeSideFilter();
        await selectPcSession(pcRow.getAttribute('data-pcsid'), true);
        toggleMobileSidebar(false);
        return;
      }
      const act=e.target.closest('[data-pin],[data-name]');
      if(act){
        const tid=act.dataset.pin||act.dataset.name, thread=state.threads.find(item=>item.id===tid);
        if(!thread) return;
        if(act.dataset.pin) await updateThreadMeta(tid,{pinned:thread.pinned?0:1});
        else openRenameSheet(thread);
        return;
      }
      const del = e.target.closest('[data-del-tid]');
      if (del) {
        e.stopPropagation();
        await confirmSidebarDelete(del, del.dataset.delTid);
        return;
      }
      const row = e.target.closest('[data-tid]');
      if (row) {
        closeSideFilter();
        const thread=state.threads.find(t=>t.id===row.dataset.tid);
        if(thread?.parent_thread_id){
          try{await selectThread(thread.parent_thread_id,true);if(state.activeThreadId===thread.parent_thread_id)openBranch(thread);}catch(err){showToast(err.message);}
        }else await selectThread(row.dataset.tid,true);
        toggleMobileSidebar(false);
      }
    });

    // 锁定用户手动点击展开/收起的思考与工具折叠状态，防止流式重绘弹回
    $('chatStream').addEventListener('click', (e) => {
      if(e.target.closest('[data-stop-compact]')){stopActiveRun().catch(error=>showToast(error.message));return;}
      const sumEl = e.target.closest('details.trace-item > summary');
      if (sumEl) {
        const det = sumEl.parentElement;
        const tkey = det && det.getAttribute('data-trace-key');
        if (tkey) {
          e.preventDefault();
          const opening=!det.open;
          state.traceOpenOverrides.set(tkey, opening);
          const index=Number(det.closest('[data-msg-idx]').dataset.msgIdx), msg=state.messages[index];
          // 开启「英文思考自动附中文译文」后，展开思考块即静默触发一次翻译。
          if(opening && /:think$/.test(tkey) && msg) maybeAutoTranslateThink(msg);
          if(msg?.trace_deferred && !det.open && /:(think|tools|stages|report|timeline_exec)$/.test(tkey))readTrace(msg);
          if(msg && cards.has(msg.id)){cards.get(msg.id).sig=null;updateCard(msg,index);}
        }
      }
    });

    bindQuoteSelection();

    // 设置内嵌页与独立用量弹窗共用外层容器，重绘后无需重新绑定。
    for (const type of ['mouseover','mouseout','pointerdown','click','keydown']) {
      $('sheetBody')?.addEventListener(type,handleTrendEvent);
    }

    document.body.addEventListener('click', async (e) => {
      const editRef=e.target.closest('[data-edit-reference]');if(editRef){const ref=state.quotes[Number(editRef.dataset.editReference)];if(ref)selectReference(ref.threadId,ref);return;}
      const link=e.target.closest('[data-history-link]');if(link){if(e.ctrlKey || e.metaKey || e.shiftKey)return;e.preventDefault();await jumpHistory(link.dataset.historyLink);return;}

      // 思考译文：手动点击「译为中文对照 / 收起译文 / 显示中文译文」。
      const thinkBtn=e.target.closest('[data-translate-think]');
      if(thinkBtn){e.preventDefault();await toggleThinkTranslation(thinkBtn.dataset.translateThink);return;}

      // 429/额度限制：一键切换内置引擎的下一个已登录备用账号，成功后可自动重试。
      const switchAcct=e.target.closest('[data-switch-next-acct]');
      if(switchAcct){
        const engine=switchAcct.dataset.switchNextAcct,btn=switchAcct;
        if(btn.disabled)return;
        btn.disabled=true;
        try{
          const res=await apiFetch('/api/engine-accounts/'+encodeURIComponent(engine)+'/switch-next',{method:'POST'});
          if(res?.switched){
            if(res.group)accountChanged(engine,res.group);
            showToast(`已切至备用账号「${res.active_label||res.active_account||'备用'}」`);
            const idx=btn.dataset.regenIdx;
            if(idx!==''&&idx!=null)await replay(Number(idx));
          }else{
            showToast(res?.reason||'没有可用的备用账号');
            await openSettingsSheet('auth');
          }
        }catch(err){showToast(err.message||'切换账号失败');}
        finally{btn.disabled=false;}
        return;
      }

      // CLI 逐跳诊断弹窗内的原地筛选、刷新、复制命令与消息定位。
      const diagFilter=e.target.closest('[data-diag-filter]');
      if(diagFilter){applyCliDiagFilter(diagFilter.dataset.diagFilter);return;}
      if(e.target.closest('[data-diag-refresh]')){void loadCliDiagnostics();return;}
      const diagCopy=e.target.closest('[data-diag-copy]');
      if(diagCopy){
        const cmd=diagCopy.dataset.diagCopy;
        try{await navigator.clipboard.writeText(cmd);showToast('命令已复制');}
        catch{showToast('复制失败，可手动选择命令文本');}
        return;
      }
      const diagJump=e.target.closest('[data-diag-jump]');
      if(diagJump){jumpToCliDiagMessage(diagJump.dataset.diagJump);return;}


      const pinWsBtn = e.target.closest('[data-pin-ws]');
      if (pinWsBtn) {
        nativeHaptic();
        const targetPath = pinWsBtn.getAttribute('data-pin-ws');
        pinFolderToSidebar(targetPath);
        closeSheet();
        await startFreshCanvas(targetPath);
        showToast(`已将「${workspaceLabelForPath(targetPath)}」加入侧边栏`);
        return;
      }

      if (e.target.closest('[data-open-custom-mgr]')) {
        resetCustomDraft();
        openCustomManagerSheet();
        return;
      }

      if (e.target.closest('[data-open-pty]')) { openPtyDrawer(); return; }
      const preset = e.target.closest('[data-budget-preset]');
      if (preset) {
        const field=preset.form?.elements[preset.dataset.budgetField];
        if(field){field.value=preset.dataset.budgetPreset;field.dispatchEvent(new Event('input',{bubbles:true}));field.focus();}
        return;
      }
      if (e.target.closest('[data-native-server]')) {
        window.TailAINative?.configureServer?.();
        return;
      }
      const usageLink=e.target.closest('[data-open-usage]');
      if (usageLink) {
        await openUsageSheet(false, 'quotas');
        const card=usageLink.dataset.budgetFocus && findProviderBudgetCard(usageLink.dataset.budgetFocus);
        if(card){const editor=card.querySelector('details');editor.open=true;editor.querySelector('summary').focus({preventScroll:true});card.scrollIntoView({block:'nearest'});}
        return;
      }

      if (e.target.closest('[data-open-model]')) {
        openModelSheet();
        return;
      }

      const utab = e.target.closest('[data-usage-tab]');
      if (utab) {
        syncCustomDraftInputs();
        state.usageTab = utab.getAttribute('data-usage-tab');
        redrawUsageView();
        return;
      }

      // GLM & Kimi Key Config Sheets
      if (e.target.closest('[data-cfg-glm]')) {
        openGlmKeySheet();
        return;
      }
      const glmSiteBtn = e.target.closest('[data-glm-site]');
      if (glmSiteBtn) {
        const curVal = $('glmKeyInp') ? $('glmKeyInp').value : '';
        state.glmDraftSite = glmSiteBtn.getAttribute('data-glm-site');
        renderGlmKeySheet();
        if ($('glmKeyInp')) $('glmKeyInp').value = curVal;
        return;
      }
      if (e.target.id === 'clearGlmKeyBtn') {
        const res = await apiFetch('/api/providers/glm-key', {
          method: 'POST',
          body: JSON.stringify({ account: keyDraft.account, api_key: '__CLEAR__', site: state.glmDraftSite })
        });
        state.glmConfig = res.glm_config;
        replaceEngines(res.engines || state.engines);
        clearUsageSnapshot();
        syncControlsUI();
        openSettingsSheet('auth');
        refreshOverview();
        return;
      }

      if (e.target.closest('[data-cfg-kimi]')) {
        openKimiKeySheet();
        return;
      }
      if (e.target.id === 'clearKimiKeyBtn') {
        const res = await apiFetch('/api/providers/kimi-key', {
          method: 'POST',
          body: JSON.stringify({ account: keyDraft.account, api_key: '__CLEAR__' })
        });
        state.kimiConfig = res.kimi_config;
        replaceEngines(res.engines || state.engines);
        clearUsageSnapshot();
        syncControlsUI();
        openSettingsSheet('auth');
        refreshOverview();
        return;
      }

      const gatewayButton = e.target.closest('[data-gw-action]');
      if (gatewayButton) { await gatewayAction(gatewayButton); return; }

      const editCustom = e.target.closest('[data-edit-custom], [data-official-preset]');
      if (editCustom) {
        const pid = editCustom.dataset.editCustom || officialId;
        if (editCustom.hasAttribute('data-official-preset') && state.customDraft.id === officialId) {
          resetCustomDraft();
          refreshCustomPane();
        } else if (pid !== officialId || state.customDraft.id !== officialId) {
          loadCustomDraftFromId(pid);
          refreshCustomPane();
        }
        openCustomManagerSheet();
        requestAnimationFrame(() => $('customProviderForm')?.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest'}));
        return;
      }

      if (e.target.id === 'resetCustomDraftBtn') {
        resetCustomDraft();
        refreshCustomPane();
        return;
      }

      const delCustom = e.target.closest('[data-del-custom]');
      if (delCustom) {
        const pid = delCustom.getAttribute('data-del-custom');
        const res = await apiFetch(`/api/custom-providers/${encodeURIComponent(pid)}`, { method: 'DELETE' });
        if (state.customDraft.id === pid) resetCustomDraft();
        applyGatewayResult(res);
        refreshCustomPane();
        return;
      }

      const fetchSaved = e.target.closest('[data-fetch-saved]');
      if (fetchSaved) {
        const pid = fetchSaved.getAttribute('data-fetch-saved');
        const origTxt = fetchSaved.textContent;
        fetchSaved.textContent = '拉取中…';
        try {
          const res = await apiFetch('/api/custom-providers/fetch-models', {
            method: 'POST',
            body: JSON.stringify({ provider_id: pid })
          });
          const cpRes = await apiFetch('/api/custom-providers');
          applyGatewayResult({...res,custom_providers:cpRes.custom_providers});
          refreshCustomPane();
        } catch (err) {
          fetchSaved.textContent = origTxt;
          showToast(err.message || '拉取模型失败');
        }
        return;
      }

      const dProto = e.target.closest('[data-draft-proto]');
      if (dProto) {
        syncCustomDraftInputs();
        state.customDraft.protocol = dProto.getAttribute('data-draft-proto');
        state.customDraft.mount_pending = false;
        refreshCustomPane();
        return;
      }

      const dExit = e.target.closest('[data-draft-exit]');
      if (dExit) {
        syncCustomDraftInputs();
        state.customDraft.default_exit = dExit.getAttribute('data-draft-exit');
        state.customDraft.mount_pending = false;
        refreshCustomPane();
        return;
      }

      const dDefMod = e.target.closest('[data-draft-defmod]');
      if (dDefMod) {
        syncCustomDraftInputs();
        state.customDraft.default_model = dDefMod.getAttribute('data-draft-defmod');
        refreshCustomPane();
        return;
      }

      if (e.target.id === 'fetchDraftModelsBtn') {
        syncCustomDraftInputs();
        const btn = e.target;
        btn.disabled = true;
        btn.textContent = '拉取中…';
        try {
          const res = await apiFetch('/api/custom-providers/fetch-models', {
            method: 'POST',
            body: JSON.stringify({
              base_url: state.customDraft.base_url,
              api_key: state.customDraft.api_key,
              provider_id: state.customDraft.id,
              default_exit: state.customDraft.default_exit
            })
          });
          state.customDraft.models = res.models || [];
          if (!state.customDraft.default_model && state.customDraft.models.length) {
            state.customDraft.default_model = state.customDraft.models[0];
          }
          refreshCustomPane();
          const msgEl = $('cpFetchMsg');
          if (msgEl) {
            msgEl.hidden = false;
            msgEl.style.color = 'var(--ok)';
            msgEl.textContent = `✓ 成功拉取 ${res.count} 个模型！点击下方「保存」即可随时切换选模。`;
          }
        } catch (err) {
          btn.disabled = false;
          btn.textContent = '获取模型';
          const msgEl = $('cpFetchMsg');
          if (msgEl) {
            msgEl.hidden = false;
            msgEl.style.color = 'var(--err)';
            msgEl.textContent = err.message || '获取模型列表失败';
          }
        }
        return;
      }

      if(handleUsageChoice(e.target))return;
      const udays = e.target.closest('[data-usage-days]');
      if (udays) {
        await changeUsageDays(Number(udays.dataset.usageDays));
        return;
      }

      if (e.target.id === 'refreshUsageBtn') {
        if (e.target.disabled) return;
        const isQuotas = state.usageTab === 'quotas';
        await refreshUsageView(true, isQuotas);
        return;
      }

      const ptyUsage = e.target.closest('[data-pty-usage]');
      if (ptyUsage) {
        openNativeTuiUsageInPty(ptyUsage.getAttribute('data-pty-usage'));
        return;
      }

      const sexit = e.target.closest('[data-set-exit]');
      if (sexit) {
        nativeHaptic();
        state.selectedExit = sexit.getAttribute('data-set-exit');
        rememberModelChoice();
        syncControlsUI();
        if ($('settingsPane')?.dataset.tab === 'network') {
          openSettingsSheet('network');
          showToast('已切换 AI 出口');
        } else {
          closeSheet();
        }
        return;
      }

      const spexit = e.target.closest('[data-set-pty-exit]');
      if (spexit) {
        const eid = spexit.getAttribute('data-set-pty-exit');
        const res = await apiFetch('/api/pty/exit', { method: 'POST', body: JSON.stringify({ exit_id: eid }) });
        state.ptyExitId = res.pty_exit_id;
        syncControlsUI();
        closeSheet();
        if (state.ptyWs && state.ptyWs.readyState === WebSocket.OPEN && state.xterm) {
          const ip = res.probe && res.probe.ip ? res.probe.ip : eid;
          state.xterm.writeln(`\r\n\x1b[32m[终端出口已实时切换至: ${eid} (${ip})]\x1b[0m`);
        }
        return;
      }

      const sws = e.target.closest('[data-set-ws]');
      if (sws) {
        state.workspaceDir = sws.getAttribute('data-set-ws');
        saveUiPrefs({ last_workspace_dir: state.workspaceDir });
        syncControlsUI();
        if (state.activeThreadId) {
          await apiFetch(`/api/threads/${encodeURIComponent(state.activeThreadId)}`, {
            method: 'PATCH',
            body: JSON.stringify({ workspace_dir: state.workspaceDir })
          });
          const idx = state.threads.findIndex((t) => t.id === state.activeThreadId);
          if (idx >= 0) state.threads[idx].workspace_dir = state.workspaceDir;
          renderThreads();
        }
        closeSheet();
        return;
      }

      const authAct = e.target.closest('[data-auth-action]');
      if (authAct) {
        triggerAuthForEngine(authAct.getAttribute('data-auth-action'));
        return;
      }

      const loginBtn = e.target.closest('[data-login-engine]');
      if (loginBtn) {
        loginEngineInPty(loginBtn.getAttribute('data-login-engine'), $('kimiKeyForm') && !$('sheetOverlay').hidden ? keyDraft.account : undefined);
        return;
      }

      const starter = e.target.closest('[data-starter]');
      if (starter) {
        $('promptInput').value = starter.getAttribute('data-starter');
        sendOrStop();
        return;
      }

      const fileBadge = e.target.closest('[data-copy-path]');
      if(fileBadge){showToast(await copyTextSafe(fileBadge.dataset.copyPath)?'已复制文件路径':'复制失败');return;}
      const wrapBtn=e.target.closest('[data-wrap-code]');
      if (wrapBtn) {
        const pre=document.getElementById(wrapBtn.dataset.wrapCode)?.closest('pre');
        if (pre) {
          const wrapped=pre.classList.toggle('is-wrapped'), key=wrapKey(wrapBtn.dataset.wrapCode);
          if (wrapped) wrappedCode.add(key); else wrappedCode.delete(key);
          wrapBtn.setAttribute('aria-pressed',String(wrapped));
        }
        return;
      }
      const commandBtn=e.target.closest('[data-copy-command]');
      if (commandBtn) { if(await copyTextSafe(commandBtn.dataset.copyCommand))showToast('✓ 已复制命令'); return; }
      const preview=e.target.closest('[data-preview-svg]');
      if(preview){const card=preview.closest('.code-card'),old=card.querySelector('.svg-preview-img');
        if(old)old.remove();else{const img=document.createElement('img');img.className='svg-preview-img';img.alt='SVG Preview';img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(card.querySelector('pre code').textContent);card.append(img);}
        preview.setAttribute('aria-expanded',String(!old));return;
      }
      const toggle=e.target.closest('[data-toggle-mermaid]');
      if(toggle){const stage=toggle.closest('.mermaid-card').querySelector('.mermaid-stage');
        if(stage.querySelector('svg'))stage.classList.toggle('show-source');else renderDiagram(stage,true);return;
      }
      const convLink=e.target.closest('a.md-file-chip[href^="conversation://"]');
      if(convLink){
        e.preventDefault();
        const cid=convLink.getAttribute('href').replace(/^conversation:\/\//,'').trim();
        if(convLink.dataset.convKind){await openConversationChip(convLink.dataset.convKind,cid);return;}
        const tHit=(state.threads||[]).find(t=>t.id===cid);
        const pcHit=!tHit&&(state.pcSessions||[]).find(s=>s.id===cid||s.native_session_id===cid);
        if(tHit){state.sideScope='cloud';await selectThread(tHit.id,true);}
        else if(pcHit){state.sideScope='pc';await selectPcSession(pcHit.id,true);}
        else if(state.threadHistoryEnabled && parsedReference('conversation://'+cid))await jumpHistory(cid);
        else if(await copyTextSafe(cid))showToast('✓ 已复制会话 ID');
        return;
      }
      const drawing=e.target.closest('.mermaid-stage svg');
      if(drawing){
        const xml=new XMLSerializer().serializeToString(drawing);
        $('fullImage').src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml);
        $('fullImage').alt='Mermaid Diagram';
        $('imageOverlay').hidden=false;
        $('imageOverlay').focus();
        return;
      }
      const copyCodeBtn = e.target.closest('[data-copy-code]');
      if (copyCodeBtn) {
        const codeEl = document.getElementById(copyCodeBtn.getAttribute('data-copy-code'));
        if (codeEl && await copyTextSafe(codeEl.textContent || '')) {
          copyCodeBtn.textContent = '✓ 已复制';
          setTimeout(() => { copyCodeBtn.textContent = '复制'; }, 1400);
        }
        return;
      }

      const copyMsgBtn = e.target.closest('[data-copy-msg]');
      if (copyMsgBtn) {
        const mIdx = Number(copyMsgBtn.getAttribute('data-copy-msg'));
        const msgObj = state.messages[mIdx];
        if (msgObj) {
          const cleanTxt = msgObj.role === 'assistant'
            ? extractInlineThink(msgObj.content, msgObj.thinking).content
            : String(msgObj.content || '');
          if (await copyTextSafe(cleanTxt)) {
            nativeHaptic();
            copyMsgBtn.classList.add('is-copied');
            const lbl = copyMsgBtn.querySelector('span');
            const orig = msgObj.role === 'user' ? '复制' : '复制全文';
            clearTimeout(copyMsgBtn.copyTimer);
            if (lbl) lbl.textContent = '✓ 已复制';
            copyMsgBtn.copyTimer = setTimeout(() => {
              copyMsgBtn.classList.remove('is-copied');
              if (lbl) lbl.textContent = orig;
            }, 1500);
          }
        }
        return;
      }

      const quoteMsgBtn = e.target.closest('[data-quote-msg]');
      if (quoteMsgBtn) {
        nativeHaptic();
        const mIdx = Number(quoteMsgBtn.getAttribute('data-quote-msg'));
        const msgObj = state.messages[mIdx];
        if (msgObj) {
          // 若用户当前正在该消息内划选了局部文字，优先引用选区片段；否则引用该条完整正文
          let picked = '';
          const sel = window.getSelection ? window.getSelection() : null;
          if (sel && !sel.isCollapsed && sel.rangeCount) {
            const anc = sel.getRangeAt(0).commonAncestorContainer;
            const hostEl = anc.nodeType === 1 ? anc : anc.parentElement;
            const msgDom = hostEl && hostEl.closest('[data-msg-idx]');
            if (msgDom && Number(msgDom.getAttribute('data-msg-idx')) === mIdx && !hostEl.closest('.trace-block')) {
              picked = sel.toString().trim();
            }
          }
          if (!picked) {
            picked = msgObj.role === 'assistant'
              ? extractInlineThink(msgObj.content, msgObj.thinking).content
              : String(msgObj.content || '');
          }
          const src = msgObj.role === 'assistant' ? cleanEngineTitle(msgObj.engine) : '我的提问';
          openQuoteEditor(picked,src,sel?.rangeCount?sel.getRangeAt(0).getBoundingClientRect():null);
          try { if (sel) sel.removeAllRanges(); } catch (_) {}
          if ($('selectionPopover')) $('selectionPopover').hidden = true;
        }
        return;
      }

      if (e.target.id === 'reprobeBtn') {
        e.target.textContent = '测速中…';
        const inSettings = $('settingsPane')?.dataset.tab === 'network';
        const isPtyExit = !inSettings && ($('sheetTitle')?.textContent || '').includes('终端');
        const res = await apiFetch('/api/exits/probe', { method: 'POST' });
        state.exits = res.exits || state.exits;
        syncControlsUI();
        if (inSettings) openSettingsSheet('network');
        else openExitSheet(isPtyExit);
        return;
      }

      if (e.target.id === 'refreshAuthBtn') {
        e.target.textContent = '刷新中…';
        const res = await apiFetch('/api/engines/refresh', { method: 'POST' });
        replaceEngines(res.engines || state.engines);
        if (res.engine_accounts) state.engineAccounts = res.engine_accounts;
        state.gatewayBindings = res.gateway_bindings || {};
        if (res.custom_providers) state.customProviders = res.custom_providers;
        if (res.glm_config) state.glmConfig = res.glm_config;
        if (res.kimi_config) state.kimiConfig = res.kimi_config;
        syncControlsUI();
        openAuthSheet();
        return;
      }
    });

    document.body.addEventListener('toggle', e => {
      if (e.target.id === 'independentApiSection' && e.target.open) void loadGatewayDiscover();
    }, true);
    document.body.addEventListener('input', e => {
      if (e.target.form?.dataset.gwForm) updateGatewayDraft(e.target);
      const field=e.target, form=field.form;
      if(form?.id==='customProviderForm'){
        if(field.name==='bind_engine' && field.checked){
          state.customDraft.bind_engine=field.value;
          form.elements.bind_activate.disabled=!field.value;
        }else if(field.name==='bind_activate'){
          state.customDraft.bind_activate=field.checked;
        }else{
          state.customDraft.mount_pending=false;
          if(Object.hasOwn(budgetFields,field.name))state.customDraft[field.name]=field.value;
        }
      }
    });
    document.body.addEventListener('submit', async (e) => {
      if(e.target.dataset.budgetSave){e.preventDefault();await saveProviderBudgetForm(e.target);return;}
      if (e.target.dataset.gwForm) {
        e.preventDefault();
        await submitGatewayForm(e.target);
        return;
      }
      if (e.target.id === 'customModelForm') {
        e.preventDefault();
        const val = $('customModelInp').value.trim();
        const eng = e.target.querySelector('[data-custom-eng]').getAttribute('data-custom-eng');
        commitModel(eng,val,'');
      } else if (e.target.id === 'customProviderForm') {
        e.preventDefault();
        await saveProviderWithMount(e.target);
      } else if (e.target.id === 'glmKeyForm') {
        e.preventDefault();
        const keyVal = $('glmKeyInp').value.trim();
        const res = await apiFetch('/api/providers/glm-key', {
          method: 'POST',
          body: JSON.stringify({ account: keyDraft.account, api_key: keyVal, site: state.glmDraftSite })
        });
        state.glmConfig = res.glm_config;
        replaceEngines(res.engines || state.engines);
        clearUsageSnapshot();
        syncControlsUI();
        openSettingsSheet('auth');
        refreshOverview();
      } else if (e.target.id === 'kimiKeyForm') {
        e.preventDefault();
        const keyVal = $('kimiKeyInp').value.trim();
        const res = await apiFetch('/api/providers/kimi-key', {
          method: 'POST',
          body: JSON.stringify({ account: keyDraft.account, api_key: keyVal })
        });
        state.kimiConfig = res.kimi_config;
        replaceEngines(res.engines || state.engines);
        clearUsageSnapshot();
        syncControlsUI();
        openSettingsSheet('auth');
        refreshOverview();
      } else if (e.target.id === 'addWsForm') {
        e.preventDefault();
        const p = $('wsPathInp').value.trim();
        const n = $('wsNameInp') ? $('wsNameInp').value.trim() : '';
        const res = await apiFetch('/api/workspaces', { method: 'POST', body: JSON.stringify({ path: p, name: n }) });
        state.workspaces = res.workspaces || state.workspaces;
        if (res.added && res.added.path) {
          pinFolderToSidebar(res.added.path);
          closeSheet();
          await startFreshCanvas(res.added.path);
          showToast(`已添加文件夹「${res.added.name || p}」`);
        } else {
          syncControlsUI();
          renderThreads();
          closeSheet();
        }
      } else if (e.target.id === 'passForm') {
        e.preventDefault();
        const res = await apiFetch('/api/auth/passcode', {
          method: 'POST',
          body: JSON.stringify({ passcode: $('passInp').value })
        });
        state.hasPasscode = Boolean(res.has_passcode);
        closeSheet();
      }
    });

    if ($('ptyAuthPasteForm')) {
      $('ptyAuthPasteForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const inp = $('ptyAuthCodeInput');
        const code = inp ? inp.value.trim() : '';
        if (code && state.ptyWs && state.ptyWs.readyState === WebSocket.OPEN) {
          state.ptyWs.send(JSON.stringify({ type: 'input', data: code + '\r' }));
          inp.value = '';
          $('ptySubmitCodeBtn').textContent = '已提交';
          setTimeout(() => { $('ptySubmitCodeBtn').textContent = '提交登录'; }, 1500);
        }
      });
    }

    $('unlockForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('unlockErr').hidden = true;
      try {
        await apiFetch('/api/auth/unlock', {
          method: 'POST',
          body: JSON.stringify({ passcode: $('unlockInput').value })
        });
        $('lockOverlay').hidden = true;
        await loadBootstrap();
      } catch (err) {
        $('unlockErr').textContent = err.message || '口令错误';
        $('unlockErr').hidden = false;
      }
    });

    $('ptyCloseBtn').addEventListener('click', () => closePtyDrawer());
    $('ptyOverlay').addEventListener('click', (e) => {
      if (e.target === $('ptyOverlay')) closePtyDrawer();
    });
    $('ptyExitBtn').addEventListener('click', () => openExitSheet(true));

    // 引擎登录下拉菜单收放与交互
    const ptyLoginBtn = $('ptyLoginMenuBtn'), ptyLoginMenu = $('ptyLoginMenu');
    const closePtyLoginMenu = () => {
      if (!ptyLoginMenu || ptyLoginMenu.hidden) return;
      ptyLoginMenu.hidden = true;
      ptyLoginBtn?.setAttribute('aria-expanded', 'false');
    };
    ptyLoginBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!ptyLoginMenu) return;
      const open = ptyLoginMenu.hidden;
      ptyLoginMenu.hidden = !open;
      ptyLoginBtn.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('pointerdown', (e) => {
      if (ptyLoginMenu && !ptyLoginMenu.hidden && !ptyLoginMenu.contains(e.target) && !ptyLoginBtn?.contains(e.target)) {
        closePtyLoginMenu();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && ptyLoginMenu && !ptyLoginMenu.hidden) {
        e.stopImmediatePropagation();
        closePtyLoginMenu();
        ptyLoginBtn?.focus();
      }
    }, true);

    document.querySelectorAll('[data-pty-login]').forEach((b) => {
      b.addEventListener('click', () => {
        closePtyLoginMenu();
        loginEngineInPty(b.getAttribute('data-pty-login'));
      });
    });

    // 终端快捷命令发送、折叠与自定义管理
    const PTY_CMDS_KEY = 'tailai_pty_quick_cmds_v1';
    const PTY_QBAR_KEY = 'tailai_pty_qbar_open';
    const sendPtyQuickCmd = (cmd, fillOnly = false, btnEl = null) => {
      const text = String(cmd || '').trim();
      if (!text) return;
      if (!state.ptyWs || state.ptyWs.readyState !== WebSocket.OPEN) {
        showToast('终端尚未就绪，请稍候再试');
        return;
      }
      state.ptyWs.send(JSON.stringify(fillOnly ? { type: 'input', data: text } : { type: 'run_cmd', cmd: text }));
      if (btnEl) {
        btnEl.classList.add('is-sent');
        setTimeout(() => btnEl.classList.remove('is-sent'), 420);
      }
      if (state.xterm && !isTouchLayout()) state.xterm.focus();
    };
    const loadCustomPtyCmds = () => {
      try {
        const raw = JSON.parse(localStorage.getItem(PTY_CMDS_KEY) || '[]');
        return Array.isArray(raw) ? raw.filter((item) => item && typeof item.label === 'string' && typeof item.cmd === 'string').slice(0, 24) : [];
      } catch (_) {
        return [];
      }
    };
    const saveCustomPtyCmds = (items) => {
      try { localStorage.setItem(PTY_CMDS_KEY, JSON.stringify(items)); } catch (_) {}
    };
    const renderCustomPtyCmds = () => {
      const host = $('ptyCustomCmds');
      if (!host) return;
      const items = loadCustomPtyCmds();
      host.innerHTML = items.map((item, idx) => `
        <span class="pty-qcmd-chip">
          <button type="button" class="pty-qcmd is-custom" data-pty-custom-idx="${idx}" title="${escapeHtml(item.cmd)}${item.fillOnly ? '（仅填入不回车）' : '（Shift+点击仅填入）'}">${escapeHtml(item.label)}${item.fillOnly ? '<em class="pty-qcmd-dot" title="仅填入">✎</em>' : ''}</button>
          <button type="button" class="pty-qcmd-del" data-del-pty-cmd="${idx}" aria-label="删除快捷命令 ${escapeHtml(item.label)}" title="删除">×</button>
        </span>
      `).join('');
    };
    renderCustomPtyCmds();

    const ptyQuickBar = $('ptyQuickBar'), ptyQuickToggleBtn = $('ptyQuickToggleBtn'), ptyQuickForm = $('ptyQuickForm');
    const syncQuickBarOpen = (open) => {
      if (!ptyQuickBar || !ptyQuickToggleBtn) return;
      ptyQuickBar.hidden = !open;
      if (!open && ptyQuickForm) ptyQuickForm.hidden = true;
      ptyQuickToggleBtn.classList.toggle('is-active', open);
      ptyQuickToggleBtn.setAttribute('aria-expanded', String(open));
      try { localStorage.setItem(PTY_QBAR_KEY, open ? '1' : '0'); } catch (_) {}
      setTimeout(refitPty, 50);
    };
    try {
      if (localStorage.getItem(PTY_QBAR_KEY) === '0') syncQuickBarOpen(false);
    } catch (_) {}
    ptyQuickToggleBtn?.addEventListener('click', () => syncQuickBarOpen(Boolean(ptyQuickBar?.hidden)));

    $('ptyAddCmdBtn')?.addEventListener('click', () => {
      if (!ptyQuickForm) return;
      const show = ptyQuickForm.hidden;
      ptyQuickForm.hidden = !show;
      setTimeout(refitPty, 50);
      if (show) $('ptyCmdLabelInp')?.focus();
    });
    $('ptyCmdCancelBtn')?.addEventListener('click', () => {
      if (ptyQuickForm) ptyQuickForm.hidden = true;
      setTimeout(refitPty, 50);
    });
    ptyQuickForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const label = ($('ptyCmdLabelInp')?.value || '').trim();
      const cmd = ($('ptyCmdTextInp')?.value || '').trim();
      const fillOnly = Boolean($('ptyCmdFillOnly')?.checked);
      if (!label || !cmd) return;
      const items = loadCustomPtyCmds();
      items.unshift({ label: label.slice(0, 24), cmd: cmd.slice(0, 240), fillOnly });
      saveCustomPtyCmds(items.slice(0, 24));
      renderCustomPtyCmds();
      ptyQuickForm.reset();
      ptyQuickForm.hidden = true;
      setTimeout(refitPty, 50);
      showToast(`已保存快捷命令「${label}」`);
    });
    $('ptyQuickList')?.addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-del-pty-cmd]');
      if (delBtn) {
        const idx = Number(delBtn.dataset.delPtyCmd);
        const items = loadCustomPtyCmds();
        if (idx >= 0 && idx < items.length) {
          const [removed] = items.splice(idx, 1);
          saveCustomPtyCmds(items);
          renderCustomPtyCmds();
          showToast(`已移除快捷命令「${removed.label}」`);
        }
        return;
      }
      const customBtn = e.target.closest('[data-pty-custom-idx]');
      if (customBtn) {
        const item = loadCustomPtyCmds()[Number(customBtn.dataset.ptyCustomIdx)];
        if (item) sendPtyQuickCmd(item.cmd, Boolean(item.fillOnly || e.shiftKey), customBtn);
        return;
      }
      const cmdBtn = e.target.closest('[data-pty-cmd]');
      if (cmdBtn) {
        sendPtyQuickCmd(cmdBtn.dataset.ptyCmd, Boolean(e.shiftKey), cmdBtn);
      }
    });
    $('ptyClearBtn')?.addEventListener('click', () => {
      if (state.ptyWs && state.ptyWs.readyState === WebSocket.OPEN) {
        state.ptyWs.send(JSON.stringify({ type: 'input', data: '\x0c' }));
        if (state.xterm && !isTouchLayout()) state.xterm.focus();
      }
    });
    $('ptyTestIpBtn').addEventListener('click', (e) => {
      sendPtyQuickCmd('curl -sS --max-time 6 https://cloudflare.com/cdn-cgi/trace | grep -E "^(ip|loc)="', Boolean(e.shiftKey), e.currentTarget);
    });
    $('ptyCopyCodeBtn').addEventListener('click', async (e) => {
      const code = e.target.dataset.code || '';
      if (code && await copyTextSafe(code)) {
        e.target.textContent = '已复制';
        setTimeout(() => { e.target.textContent = '复制验证码'; }, 1400);
      }
    });
    $('ptyCopyUrlBtn')?.addEventListener('click', copyPtyAuthUrl);
    $('ptyOpenUrlBtn').addEventListener('click', (e) => {
      if (isNativeAndroidApp) {
        e.preventDefault();
        openExternalUrl(e.currentTarget.href);
      }
    });

    const KEYS = { esc: '\x1b', tab: '\t', ctrlc: '\x03', ctrll: '\x0c', ctrld: '\x04', up: '\x1b[A', down: '\x1b[B', enter: '\r' };
    document.querySelectorAll('[data-tkey]').forEach((b) => {
      b.addEventListener('click', () => {
        const seq = KEYS[b.getAttribute('data-tkey')];
        if (seq && state.ptyWs && state.ptyWs.readyState === WebSocket.OPEN) {
          state.ptyWs.send(JSON.stringify({ type: 'input', data: seq }));
          if (state.xterm && !isTouchLayout()) state.xterm.focus();
        }
      });
    });
    $('ptyPasteBtn').addEventListener('click', async () => {
      if (!state.ptyWs || state.ptyWs.readyState !== WebSocket.OPEN) return;
      let txt = '';
      if (navigator.clipboard && navigator.clipboard.readText) {
        txt = await navigator.clipboard.readText().catch(() => '');
      }
      if (txt) { state.ptyWs.send(JSON.stringify({ type: 'input', data: txt })); return; }
      openSheet('粘贴文本到终端', `<form id="ptyPasteForm" class="custom-form-box"><p class="quota-note">当前环境无法直接读取系统剪贴板，请将文本粘贴到下方输入框后发送到终端。</p><textarea id="ptyPasteInp" class="clean-input mono" rows="4" style="height:auto;padding:10px 12px;" placeholder="在此粘贴内容…" required></textarea><div class="quota-actions"><button type="button" class="soft-btn" id="ptyPasteCancelBtn">取消</button><button type="submit" class="solid-btn">发送到终端</button></div></form>`);
      const form=$('ptyPasteForm'), inp=$('ptyPasteInp'), cancel=$('ptyPasteCancelBtn');
      inp?.focus();
      if(cancel) cancel.onclick=()=>closeSheet();
      if(form) form.onsubmit=ev=>{
        ev.preventDefault();
        const val=inp?.value||'';
        if(val && state.ptyWs && state.ptyWs.readyState===WebSocket.OPEN) state.ptyWs.send(JSON.stringify({type:'input',data:val}));
        closeSheet();
        if(state.xterm && !isTouchLayout()) state.xterm.focus();
      };
    });


  }

  let subagentView=null;
  function closeSubagent(){
    const view=subagentView;
    if(!view)return;
    subagentView=null;clearTimeout(view.timer);view.request?.abort();
    $('subagentPane').hidden=$('subagentShade').hidden=true;
    $('subagentBody').replaceChildren();view.opener?.focus({preventScroll:true});
  }
  function openSubagent(id,opener){
    const previous=subagentView;
    if(previous){clearTimeout(previous.timer);previous.request?.abort();}
    if(side)closeBranch();
    if(state.uiPrefs.drawer_open)setOverview(false);
    const view=subagentView={id,opener:previous?.opener||opener};
    $('subagentCrumbs').replaceChildren();$('subagentBody').replaceChildren();
    $('subagentBody').scrollTop=0;$('subagentTitle').textContent='执行详情';
    $('subagentNotice').textContent='正在读取执行详情…';$('subagentNotice').hidden=false;
    $('subagentPane').hidden=$('subagentShade').hidden=false;
    $('subagentPane').focus({preventScroll:true});
    return refreshSubagent(view);
  }
  function subagentFileCards(run,changes){
    const alert=changes.some(fc=>fc.out_of_scope||fc.secret_warning)?'<p class="subagent-guard-alert" role="note">请核查标记的文件：存在越界变更或疑似密钥。</p>':'';
    const summary=run.change_summary?`<p>${escapeHtml(run.change_summary)}</p>`:'';
    return alert+summary+changes.map(fc=>{
      const path=escapeHtml(fc.path),kind=({added:'新增',modified:'修改',deleted:'删除'})[fc.change_type]||'变更';
      const badges=[[fc.out_of_scope,'越界'],[fc.secret_warning,'疑似密钥'],[fc.reverted,'已回滚']].filter(([on])=>on).map(([,label])=>`<small class="run-tag" data-warning="${label!=='已回滚'}">${label}</small>`).join('');
      const revert=run.status!=='running' && fc.can_revert && !fc.reverted?`<span class="subagent-file-actions"><button type="button" class="soft-btn subagent-revert-btn" data-revert-ask="${path}">回滚此文件</button><span hidden>确认回滚？ <button type="button" class="solid-btn is-danger" data-revert-confirm="${path}">确认</button> <button type="button" class="soft-btn" data-revert-cancel>取消</button></span></span>`:'';
      return `<details data-run-section="fc_${path}" class="run-section subagent-file-card"><summary><small class="run-tag" data-kind="${escapeHtml(fc.change_type)}">${kind}</small> <code>${path}</code> ${badges}<span class="subagent-line-count"><b>+${positive(fc.added_lines)}</b> <b>-${positive(fc.removed_lines)}</b></span> ${revert}</summary>
        ${fc.diff_text?diffPreview(fc.diff_text.split('\n'),false,fc.fullDiffLoaded?Infinity:160):'<p>暂无行级差异</p>'}<button type="button" class="soft-btn" data-load-full-diff="${path}">查看完整净差异</button></details>`;
    }).join('');
  }
  function renderSubagentDetail(run){
    const list=run.children||[];
    const details=(key,cls,title,inside,open=false)=>`<details data-run-section="${escapeHtml(key)}" class="${cls}" ${open?'open':''}><summary>${title}</summary>${typeof inside==='function'?inside():inside}</details>`;
    const meta=[['层级',runLevel(run.depth)],['状态',runStatus(run.status),'',` class="subagent-meta-status" data-status="${escapeHtml(run.status)}"`],['引擎',run.harness_name||run.harness],
      ['模型',run.model||'默认', '', ' class="mono"'],['思考深度',run.effort||'默认'],['模式',modeLabels[run.permission_mode]||run.permission_mode],
      ['出口',run.exit_id||'—', '', ' class="mono"'],['耗时',timelineTime(positive(run.duration_ms)), '', ' class="mono"'],['工具步数',positive(run.tool_count), '', ' class="mono"']];
    if(positive(run.input_tokens)||positive(run.output_tokens)||positive(run.cost_usd)){
      const source={reported:'实报',mixed:'混合',estimated:'估算'}[run.stage_metrics?.usage_source] || '已记录';
      meta.push(['Token 用量',`${fmtTokens(positive(run.input_tokens)+positive(run.output_tokens))} · ${source}`],
        ['输入 / 缓存',`${fmtTokens(run.input_tokens)} / ${fmtTokens(run.cached_tokens)}`],
        ['输出 / 推理',`${fmtTokens(run.output_tokens)} / ${fmtTokens(run.reasoning_tokens)}`],
        ['参考费用',run.stage_metrics?.cost_known===false?'未定价':budgetMoney(run.cost_usd)]);
    }
    if(run.round_index>1||run.resumed_from_run_id)meta.push(['轮次',`第 ${run.round_index||1}/${run.max_rounds||3} 轮（续跑）`]);
    if(run.routing_reason)meta.push(['路由策略',run.routing_reason,'is-wide']);
    if(run.allowed_paths?.length)meta.push(['允许路径',run.allowed_paths.join(', '),'is-full']);
    const changes=Array.isArray(run.file_changes) && run.file_changes.length?run.file_changes:null;
    const events=run.tool_events||[], ids=toolRunIds(events,list);
    const tools=events.map((tool,index)=>renderToolStep({tool,index},details,ids[index])).join('');
    return `<dl class="subagent-meta">${meta.map(([label,value,span,attrs=''])=>`<div${span?` class="${span}"`:''}><dt>${label}</dt><dd${attrs}>${escapeHtml(String(value))}</dd></div>`).join('')}</dl>
      ${details('task','run-section','派发任务指令',`<div class="run-task md-prose">${renderMarkdown(run.task || "", run.id + "_task")}</div>`,true)}
      ${list.length?`<section><h3>下属${run.depth===1?'孙':'子'}对话</h3>${subagentCards(list)}</section>`:''}
      ${run.thinking?details('think','run-section','思考过程',`<div class="md-prose">${renderMarkdown(run.thinking,run.id+'_think')}</div>`):''}
      ${tools?`<section><h3>工具调用明细</h3>${tools}</section>`:''}
      <section><h3>工作区客观变更</h3>${changes?subagentFileCards(run,changes):`<p>${escapeHtml(run.change_summary||(run.status==='running'?'执行结束后汇总':'未记录变更'))}</p>
        ${run.changed_files?.length?`<ul>${run.changed_files.map(path=>`<li><code>${escapeHtml(path)}</code></li>`).join('')}</ul>`:''}
        ${run.diff_excerpt?diffPreview(run.diff_excerpt.split('\n')):''}`}</section>
      ${run.content?`<section><h3>${run.status==='running'?'回复正文':'最终回复'}</h3><div class="md-prose">${renderMarkdown(run.content,run.id)}</div></section>`:''}
      ${run.error_text?renderErrorCard({...run,engine:run.harness},false):''}`;
  }
  function paintSubagentBody(run,first=false){
    const body=$('subagentBody');
    const next=body.cloneNode(false);next.innerHTML=renderSubagentDetail(run);
    if(!first){
      const opened=new Map([...body.querySelectorAll('[data-run-section]')].map(el=>[el.dataset.runSection,el.open]));
      for(const el of next.querySelectorAll('[data-run-section]'))if(opened.has(el.dataset.runSection))el.open=opened.get(el.dataset.runSection);
    }
    morph(body,next);enhanceRichContent(body);
  }
  async function refreshSubagent(view){
    if(!view||view!==subagentView||view.reverting)return;
    clearTimeout(view.timer);view.request?.abort();
    const request=view.request=new AbortController();
    try{
      const {run}=await apiFetch('/api/subagents/runs/'+encodeURIComponent(view.id),{silent:true,signal:request.signal});
      if(view!==subagentView||request!==view.request)return;
      const first=!view.run;
      view.run=run;$('subagentNotice').hidden=true;
      $('subagentTitle').textContent=runLevel(run.depth)+' 执行详情';
      $('subagentCrumbs').innerHTML='<button type="button" data-subagent-root>主对话</button>'+run.ancestors.map(node=>
        ' › '+(node.id===run.id?`<span aria-current="page">${runLevel(node.depth)}</span>`:`<button type="button" data-subagent-id="${escapeHtml(node.id)}">${runLevel(node.depth)}</button>`)).join('');
      paintSubagentBody(run,first);
    }catch(error){
      if(view!==subagentView||request!==view.request)return;
      $('subagentNotice').textContent=error.message;$('subagentNotice').hidden=false;
      if(error.status===404)view.run=null;
    }finally{
      if(view===subagentView && request===view.request && view.run?.status==='running')
        view.timer=setTimeout(()=>refreshSubagent(view),1500);
    }
  }
  async function handleSubagentFile(event){
    const button=event.target.closest('[data-revert-ask],[data-revert-confirm],[data-revert-cancel],[data-load-full-diff]');
    const view=subagentView,run=view?.run;
    if(!button||!run)return;
    event.preventDefault();
    if(view.reverting)return;
    const data=button.dataset,actions=button.closest('.subagent-file-actions');
    if(data.revertAsk!==undefined||data.revertCancel!==undefined){
      const ask=actions.querySelector('[data-revert-ask]'),group=ask.nextElementSibling;
      ask.hidden=data.revertAsk!==undefined;group.hidden=!ask.hidden;
      (group.hidden?ask:group.querySelector('[data-revert-cancel]')).focus();return;
    }
    const reverting=data.revertConfirm!==undefined,path=data.revertConfirm??data.loadFullDiff;
    const fc=run.file_changes?.find(item=>item.path===path);
    if(!fc || (reverting && (run.status==='running'||fc.reverted||!fc.can_revert)))return;
    const url='/api/subagents/runs/'+encodeURIComponent(run.id);
    button.disabled=true;
    try{
      if(reverting){
        view.reverting=true;view.request?.abort();view.request=null;
        const res=await apiFetch(url+'/revert-file',{method:'POST',body:JSON.stringify({path})});
        if(view!==subagentView)return;
        view.run=res.run;showToast(res.result?.message||'已回滚文件');
      }else{
        const res=await apiFetch(url+'/diff?path='+encodeURIComponent(path));
        if(view!==subagentView||view.run!==run)return;
        fc.diff_text=res.diff;fc.fullDiffLoaded=true;
      }
      paintSubagentBody(view.run);
    }catch(error){if(view===subagentView)showToast(error.message);}
    finally{button.disabled=false;if(reverting)view.reverting=false;}
  }
  function bindSubagentPane(){
    $('subagentPane').addEventListener('click',handleSubagentFile);
    function navigate(event){
      const button=event.target.closest('[data-subagent-id],[data-subagent-root]');
      if(!button)return;
      event.preventDefault();event.stopImmediatePropagation();
      if(button.hasAttribute('data-subagent-root'))closeSubagent();else openSubagent(button.dataset.subagentId,button);
    }
    $('chatStream').addEventListener('click',navigate,true);$('subagentPane').addEventListener('click',navigate,true);
    $('subagentShade').onclick=$('subagentClose').onclick=closeSubagent;
    $('subagentRefresh').onclick=()=>refreshSubagent(subagentView);
    $('subagentBack').onclick=()=>{const parent=subagentView?.run?.parent_run_id;if(parent)openSubagent(parent);else closeSubagent();};
    document.addEventListener('keydown',event=>{
      if(subagentView && event.key==='Escape' && $('lockOverlay').hidden && $('sheetOverlay').hidden && $('imageOverlay').hidden){
        event.preventDefault();event.stopImmediatePropagation();closeSubagent();
      }
    },true);
  }

  let side=null;
  const sideDrafts=new Map();
  function closeBranch(){
    if(!side)return;
    const old=side;side=null;sideDrafts.set(old.thread.id,$('branchInput').value);
    clearTimeout(old.retry);old.socket?.close();$('branchPane').hidden=true;$('branchShade').hidden=true;renderThreads();
  }
  function branchControls(b){
    if(side!==b)return;
    const action=runningAction(b.thread);
    $('branchSend').disabled=!b.ready||b.pending||(b.thread.running&&!state.turnControls);
    $('branchSend').textContent=b.thread.running?(action==='steer'?'追加到当前轮':'排队发送'):'发送';
    $('branchQueue').hidden=!b.thread.running;
    $('branchQueue').disabled=$('branchSend').disabled;
    $('branchStop').hidden=!b.thread.running;
    $('branchOlder').hidden=!b.before;$('branchOlder').disabled=!!b.paging||!b.ready;
    $('branchStatus').textContent=!b.ready?'正在连接…':b.thread.running?(action==='steer'?'Enter 追加 · Tab 排队':'当前对话暂不支持同轮追加，将排队发送'):cleanEngineTitle(b.thread.preferred_engine);
  }
  function branchHistory(b){
    const log=$('branchLog'), expanded=log.querySelector('details')?.open;
    const atBottom=log.scrollHeight-log.scrollTop-log.clientHeight<90;
    const row=m=>{
      const raw=m.content||m.error_text||(m.status==='streaming'?'正在回复…':'（无正文）');
      const body=m.role==='assistant' && m.content ? `<div class="branch-prose md-prose">${renderMarkdown(extractInlineThink(m.content,m.thinking).content||m.content,`br_${m.id}`)}</div>` : `<p>${escapeHtml(raw)}</p>`;
      return `<article class="branch-msg is-${m.role==='user'?'user':'asst'}" data-branch-msg="${Number(m.id)}"><small>${m.role==='user'?'你':'助手'}</small>${body}${renderReceipts(m,false)}</article>`;
    };
    const history=b.messages.filter(m=>m.inherited), own=b.messages.filter(m=>!m.inherited);
    log.innerHTML=(history.length?`<details ${expanded?'open':''}><summary>继承的上下文 · 本页 ${history.length} 条</summary>${history.map(row).join('')}</details>`:'')+own.map(row).join('');
    if(atBottom)log.scrollTop=log.scrollHeight;
  }
  function connectBranch(b){
    if(side!==b)return;
    const ws=b.socket=new WebSocket(`${location.protocol==='https:'?'wss:':'ws:'}//${location.host}/ws/threads/${encodeURIComponent(b.thread.id)}?page=1`);
    ws.onmessage=e=>{
      if(side!==b||ws!==b.socket)return;
      const m=JSON.parse(e.data);
      if(m.type==='snapshot'){
        b.thread=m.thread;b.messages=m.messages;b.before=m.before;b.ready=true;b.delay=500;branchHistory(b);branchControls(b);
        if(b.thread.unread_done)apiFetch(`/api/threads/${b.thread.id}/read`,{method:'POST',silent:true}).catch(()=>{});
      }else if(m.type==='turn_instructions'){
        const msg=b.messages.find(x=>x.id===m.message_id);if(msg){msg.instructions=m.instructions;branchHistory(b);}
      }else if(m.type==='turn_update'){
        const msg=b.messages.find(x=>x.id===m.message_id);if(!msg || m.content==null)return;
        const art=$('branchLog').querySelector(`[data-branch-msg="${Number(msg.id)}"]`);
        if(art && msg.content!==m.content){const log=$('branchLog'),follow=log.scrollHeight-log.scrollTop-log.clientHeight<90;
          msg.content=m.content;
          const prose=art.querySelector('.branch-prose');
          const text=extractInlineThink(m.content,m.thinking).content||m.content;
          if(prose) prose.innerHTML=renderMarkdown(text,`br_${msg.id}`);
          else { const p=art.querySelector('p'); if(p) p.outerHTML=`<div class="branch-prose md-prose">${renderMarkdown(text,`br_${msg.id}`)}</div>`; }
          if(follow)log.scrollTop=log.scrollHeight;}
      }else if(m.type==='turn_done'||m.type==='turn_started'){
        // 重新取同一订阅的快照，包含由其他窗口发送的消息。
        b.ready=false;branchControls(b);ws.close();connectBranch(b);
      }
    };
    ws.onclose=e=>{if(side!==b||ws!==b.socket)return;b.ready=false;branchControls(b);
      if([4403,4404].includes(e.code)){closeBranch();showToast('无法打开分支：会话不存在或需要解锁');return;}
      b.retry=setTimeout(()=>connectBranch(b),b.delay);b.delay=Math.min(10000,b.delay*2);};
  }
  function openBranch(thread){
    if(subagentView)closeSubagent();
    if($('sidebar').classList?.contains('is-mobile-open'))toggleMobileSidebar(false);
    if(state.uiPrefs.drawer_open)setOverview(false);
    closeBranch();const b=side={thread,messages:[],ready:false,pending:false,delay:500};
    $('branchTitle').textContent=thread.title;$('branchLog').replaceChildren();$('branchPane').hidden=false;$('branchShade').hidden=false;
    $('branchInput').value=sideDrafts.get(thread.id)||'';branchControls(b);renderThreads();connectBranch(b);focusWithoutKeyboard($('branchInput'));
  }
  function bindBranch(){
    $('chatStream').addEventListener('click',async e=>{
      const btn=e.target.closest('[data-fork]');if(!btn||btn.disabled)return;
      const parent=state.activeThreadId;btn.disabled=true;
      try{const {thread}=await apiFetch(`/api/threads/${parent}/messages/${btn.dataset.fork}/fork`,{method:'POST'});
        if(!state.threads.some(t=>t.id===thread.id))state.threads.unshift(thread);
        if(state.activeThreadId===parent)openBranch(thread);else renderThreads();
      }catch(err){showToast(err.message);}finally{btn.disabled=false;}
    });
    $('branchShade').onclick=$('branchClose').onclick=closeBranch;
    $('branchOlder').onclick=async()=>{
      const b=side;if(!b?.before||b.paging)return;
      b.paging=true;branchControls(b);const cursor=b.before,ws=b.socket;
      try{const page=await apiFetch(`/api/threads/${b.thread.id}?page=1&peek=1&before=${cursor}`,{silent:true});
        if(side!==b||b.socket!==ws||b.before!==cursor)return;
        const log=$('branchLog'),height=log.scrollHeight,top=log.scrollTop;
        b.messages=page.messages.concat(b.messages);b.before=page.before;branchHistory(b);log.scrollTop=top+log.scrollHeight-height;
      }catch(err){showToast(err.message);}finally{b.paging=false;branchControls(b);}
    };
    $('branchBack').onclick=async()=>{
      const t=side?.thread;if(!t)return;closeBranch();
      while(state.activeThreadId===t.parent_thread_id&&!cards.has(t.fork_message_id)&&historyPage.before>t.fork_message_id){
        const before=historyPage.before;await loadOlder();if(before===historyPage.before)break;
      }
      if(state.activeThreadId!==t.parent_thread_id)return;
      const el=cards.get(t.fork_message_id)?.node;if(!el){showToast('未找到分叉点，原消息可能已被编辑重发');return;}
      el.scrollIntoView({block:'center'});el.classList.add('branch-anchor');setTimeout(()=>el.classList.remove('branch-anchor'),1500);
    };
    async function sendBranch(queue=false){
      const b=side,input=$('branchInput'),raw=input.value,text=raw.trim();
      if(!text||!b?.ready||b.pending||(b.thread.running&&!state.turnControls))return;
      const t=b.thread, mode=t.running?(queue?'queue':runningAction(t)):undefined;
      b.pending=true;branchControls(b);
      try{const result=await apiFetch(`/api/threads/${t.id}/send`,{method:'POST',body:JSON.stringify({text,mode,
          ...(mode==='steer'?{turn_id:t.active_turn_id,request_id:newRequestId()}:{}),
          ...restoreCliChoice(t.preferred_engine||state.selectedEngine,t.preferred_model,t.preferred_effort,true),
          exit_id:t.preferred_exit,permission_mode:t.permission_mode,...subagentOptions()})});
        if(side!==b){if(sideDrafts.get(t.id)===raw)sideDrafts.delete(t.id);return;}
        if(input.value===raw)input.value='';
        if(result.queued){showToast('已排队');return;}
        if(result.instruction){showToast('请查看本轮追加回执');return;}
        for(const m of [result.user_message,result.assistant_message])if(m&&!b.messages.some(x=>x.id===m.id))b.messages.push(m);
        branchHistory(b);b.ready=false;b.socket.close();connectBranch(b);
      }catch(err){showToast('发送失败：'+err.message);}finally{b.pending=false;branchControls(b);}
    }
    $('branchForm').onsubmit=e=>{e.preventDefault();return sendBranch();};
    $('branchQueue').onclick=()=>sendBranch(true);
    $('branchInput').addEventListener('keydown',e=>{
      if(e.isComposing||e.keyCode===229||e.shiftKey||e.altKey||!$('branchInput').value.trim())return;
      if((e.key==='Enter'&&enterSubmits(e))||(e.key==='Tab'&&side?.thread.running&&!e.ctrlKey&&!e.metaKey)){e.preventDefault();sendBranch(e.key==='Tab');}
    });
    $('branchStop').onclick=async()=>{const b=side;if(b)try{await apiFetch(`/api/threads/${b.thread.id}/stop`,{method:'POST',body:JSON.stringify({turn_id:b.thread.active_turn_id})});}catch(err){showToast(err.message);}};
  }

  async function init() {
    void ensureMarkdownEngine();
    injectIcons();
    applyTheme(document.documentElement.getAttribute('data-theme') || 'light');
    applyChatWidth(document.documentElement.getAttribute('data-chat-width') || localStorage.getItem('tailai_chat_width') || 'full');
    bindEvents();
    bindBranch();
    window.addEventListener('hashchange',()=>{const id=/^#thread=([0-9a-f]{12})$/.exec(location.hash)?.[1];if(id && state.threadHistoryEnabled)jumpHistory(id).catch(err=>showToast(err.message));});
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener?.('message',event=>{
        const msg=event.data;
        if(msg?.type==='tailai_open_task'&&['cloud','pc'].includes(msg.scope)&&typeof msg.id==='string'&&msg.id)openTaskTarget(msg.scope,msg.id);
      });
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    try {
      const cached=JSON.parse(localStorage.getItem('tailai:shell:v17')||'null');
      if(cached && ['engines','threads','workspaces','exits'].every(key=>Array.isArray(cached[key]))){for(const key of ['engines','threads','workspaces','exits'])state[key]=cached[key];applyLastUsedModelPrefs();state.workspaceDir=state.uiPrefs.last_workspace_dir||cached.workspaces[0]?.path||'';syncControlsUI();renderThreads();}
    }catch(_){}
    restoreDraft('new');
    try {
      await loadBootstrap();
    } catch (err) {
      console.error(err);
    }
  }

  init();
})();
