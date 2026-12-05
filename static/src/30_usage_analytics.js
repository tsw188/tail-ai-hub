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

