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
