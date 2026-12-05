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
