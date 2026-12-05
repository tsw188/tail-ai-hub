'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = name => fs.readFileSync(require.resolve('../static/' + name), 'utf8');
const source = read('app.js'), html = read('index.html'), css = read('app.css');

for (const input of [source, html]) assert.doesNotMatch(input, /<select\b/i);
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
assert.equal(new Set(ids).size, ids.length);
let depth = 0;
for (const ch of css.match(/[{}]/g)) { depth += ch === '{' ? 1 : -1; assert.ok(depth >= 0); }
assert.equal(depth, 0);
for (const ext of ['js', 'css']) assert.match(html, new RegExp(`/static/app\\.${ext}\\?[^\"]*&amp;gw=1&amp;[^\"]*&amp;acctmerge=1(?:&amp;|")`));

// 验证选模原生标签、账号条、旧渠道映射与临时展开。
const model = {style: {}, offsetWidth: 300, listeners: {}, querySelector: () => null,
  addEventListener(event, handler) { this.listeners[event] = handler; }};
const button = {setAttribute() {}, getBoundingClientRect: () => ({left: 10, bottom: 600})};
const ctx = {navigator: {}, window: {addEventListener() {}}, innerWidth: 900, innerHeight: 720,
  localStorage: {getItem: () => null}, document: {addEventListener() {},
    getElementById: id => ({modelPopover: model, modelChipBtn: button})[id],
    querySelector: () => ({getBoundingClientRect: () => ({bottom: 48, top: 580})})}};
vm.runInNewContext(source.replace('  init();', `closeSheet=()=>{}; saveUiPrefs=patch=>Object.assign(state.uiPrefs,patch); showToast=text=>globalThis.notice=text;
bindModelMenu(); Object.assign(globalThis,{state,openModelSheet,closeModelMenu,applyLastUsedModelPrefs});`), ctx);
const officialId = 'custom_openai_official';
const engine = (id, logged_in = true) => ({id, name: id, is_custom: id.startsWith('custom_'), logged_in});
ctx.state.engines = ['codex','custom_bound','custom_http',officialId].map(id => engine(id)).concat(engine('claude', false));
ctx.state.gatewayBindings = {codex: {second: {provider_id: 'custom_bound'}, third: {provider_id: officialId}}};
ctx.state.engineAccounts={codex:{active:'second',items:[
  {id:'default',name:'默认账号'},{id:'second',name:'绑定渠道'},{id:'third',name:'OpenAI 官方 API'}]}};
ctx.state.selectedEngine = 'codex';
ctx.openModelSheet();
assert.doesNotMatch(model.innerHTML, /data-model-tab="(?:custom_|claude")/);
assert.match(model.innerHTML, /data-model-account="second" aria-pressed="true">绑定渠道 · Key/);
assert.match(model.innerHTML, /data-model-account="third"[^>]*>OpenAI 官方 API · Key/);
assert.match(model.innerHTML, /已隐藏 1 个未登录项/);
model.listeners.click({target: {closest: () => ({dataset: {}, hasAttribute: name => name === 'data-all-models'})}});
assert.doesNotMatch(model.innerHTML, /data-model-tab="custom_/);
assert.match(model.innerHTML, /data-model-tab="claude"/);
ctx.closeModelMenu();
ctx.state.uiPrefs.show_unauth_engines = true;
ctx.openModelSheet('custom_bound');
assert.match(model.innerHTML, /data-model-tab="codex"[^>]*aria-pressed="true"/);
assert.doesNotMatch(model.innerHTML, /data-model-tab="custom_|重复渠道/);
ctx.state.engines[0].preset_models=[{id:'bound-model',label:'bound-model'}];
Object.assign(ctx.state.uiPrefs,{last_engine:'custom_bound',last_model:'bound-model'});
ctx.applyLastUsedModelPrefs();
assert.equal(ctx.state.selectedEngine,'codex');
assert.equal(ctx.state.selectedModel,'bound-model');
assert.equal(ctx.state.uiPrefs.last_engine,'codex');
Object.assign(ctx.state.uiPrefs,{last_engine:'custom_http',last_model:'old-outside-model'});
ctx.applyLastUsedModelPrefs();
assert.equal(ctx.state.selectedEngine,'codex');
assert.equal(ctx.state.selectedModel,'');
assert.match(ctx.notice,/旧渠道尚未挂载/);


async function browserAudit() {
  const {TAILAI_ACCT_BROWSER_MODULE: playwright, TAILAI_ACCT_CHROMIUM: executablePath} = process.env;
  if (!playwright || !executablePath) { console.log('选模账号合约通过；旧浏览器启动器未配置，见方案 B 专项验收'); return; }
  const browser = await require(playwright).chromium.launch({executablePath, headless: true, args: ['--no-sandbox', '--disable-gpu']});
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<link\b[^>]*>/gi, '');
  const script = source.replace('  init();', `(${function fixture() {
    const catalog = (id,name,ready=true) => ({id,name,logged_in:ready,installed:true,default_model:'model-one',
      preset_models:[{id:'model-one',label:'模型一'},{id:'model-two',label:'模型二'}],efforts:['']});
    const provider = (id,name,models=['model-one','model-two']) => ({id,name,has_key:true,models,default_model:models[0],
      default_exit:'direct',protocol:'openai-responses',base_url:'https://api.example.com/v1'});
    const official = {...provider(officialId,'OpenAI 官方 API',['gpt-4.1-mini']),base_url:openAIBase};
    const bound = provider('custom_bound','已挂载测试网关');
    const independent = provider('custom_http','独立测试渠道');
    state.customProviders = [official,bound,independent];
    const engineRows = () => [catalog('codex','Codex'),catalog('kimi','Kimi'),catalog('glm','GLM'),catalog('claude','Claude',false),
      ...state.customProviders.map(p => ({...catalog(p.id,p.name),is_custom:true}))];
    state.engines = engineRows();
    state.selectedEngine = 'codex'; state.selectedModel = 'model-one';
    state.engineAccounts = {codex:{active:'default',items:[{id:'default',name:'默认账号'},{id:'bound',name:'网关账号'}]},
      kimi:{active:'default',items:[{id:'default',name:'默认账号'},{id:'work',name:'工作 Kimi'}]},
      glm:{active:'default',items:[{id:'default',name:'默认账号'}]}};
    state.gatewayBindings = {codex:{bound:{provider_id:bound.id,provider_name:bound.name,name:'网关账号'}}};
    const calls = [], keyConfigs = {glm:{default:{has_key:true,masked_key:'••••',site:'cn'}},kimi:{}};
    const shared = () => ({engines:engineRows(),engine_accounts:state.engineAccounts,custom_providers:state.customProviders,gateway_bindings:state.gatewayBindings});
    let failBind = false;
    apiFetch = async (path, opts={}) => {
      const body = opts.body && JSON.parse(opts.body);
      calls.push({path,body});
      if (path.startsWith('/api/gateways/discover')) return {...shared(), gateways: [
        {id:'ollama', name:'Ollama', available:true, base_url:'http://127.0.0.1:11434/v1', protocol:'openai', models:['m1']}]
      };
      const account = /^\/api\/engine-accounts\/([^/]+)(?:\/([^/]+))?(?:\/key-config)?$/.exec(path);
      if (account) {
        const [,kind,id] = account;
        const group = state.engineAccounts[kind];
        if (path.endsWith('/key-config')) return keyConfigs[kind]?.[id] || {has_key:false};
        if (id === 'add') group.items.push({id:'new',name:body.name});
        if (id === 'rename') group.items.find(x => x.id === body.account).name=body.name;
        if (id === 'remove') group.items=group.items.filter(x => x.id!==body.account);
        return group;
      }
      const key = /^\/api\/providers\/(kimi|glm)-key$/.exec(path);
      if (key) {
        const k=key[1]; keyConfigs[k][body.account]={has_key:body.api_key!=='__CLEAR__',masked_key:'••••',site:body.site};
        return {[`${k}_config`]:{...keyConfigs[k].default,account:'default'},engines:engineRows()};
      }
      if (path === '/api/custom-providers') {
        const created = {...provider('custom_new',body.name,[body.default_model]),base_url:body.base_url};
        state.customProviders=[...state.customProviders,created]; failBind = true;
        return {...shared(),provider:created};
      }
      if (path === '/api/gateways/bind-cli') {
        if (failBind) { failBind=false; throw Error('演示挂载冲突'); }
        const p=state.customProviders.find(p=>p.id===body.provider_id), group=state.engineAccounts.codex;
        const id='cli-'+group.items.length;
        state.gatewayBindings.codex[id]={provider_id:p.id,provider_name:p.name,name:body.name};
        group.items.push({id,name:body.name}); if(body.activate)group.active=id;
        return shared();
      }
      if (path === '/api/providers/openai-official') return shared();
      if (path === '/api/engines/refresh') return shared();
      if (path === '/api/ui-prefs') return {ui_prefs:state.uiPrefs};
      throw Error('意外的模拟请求 '+path);
    };
    openPtyDrawer = (...args) => { window.testPty = args; };
    injectIcons(); bindEvents();
    Object.assign(window,{testCalls:calls,openCustomManagerSheet,openSettingsSheet,gatewayAction});
  }.toString()})();`);
  try {
    for (const [width,height,theme,touch] of [[1440,900,'light',false],[1440,900,'dark',false],[1024,768,'light',true],
      [820,1180,'light',true],[390,844,'light',true]]) {
      const page = await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,colorScheme:theme});
      page.setDefaultTimeout(4500);
      const errors=[];
      page.on('pageerror', e=>errors.push(e.message));
      page.on('console', m=>{if(m.type()==='error')errors.push(m.text());});
      await page.route('**/*', async route=>{
        const url=new URL(route.request().url());
        if(url.pathname==='/')await route.fulfill({contentType:'text/html; charset=utf-8',body:markup});
        else if(url.pathname.startsWith('/static/fonts/'))await route.fulfill({path:require.resolve('../'+url.pathname.slice(1))});
        else await route.fulfill({status:204});
      });
      await page.goto('http://accounts.test/');
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      await page.addStyleTag({content:css});
      await page.addScriptTag({content:script});
      const click = async selector => page.locator(selector).click();
      const wait = selector => page.locator(selector).waitFor({state:'visible'});
      const account = engine => click(`[data-manage-accounts="${engine}"]`);
      const check = async (selector) => {
        const facts = await page.locator(selector).evaluate((root,touch)=>{
          const present = el=>el.getClientRects().length>0;
          const visible = [...root.querySelectorAll('button,input,summary')].filter(present);
          const overflow = [document.documentElement,root,...root.querySelectorAll('.model-tabs,.settings-pane-body,.setting-seg,.custom-form-box,.gw-block,.option-row')]
            .filter(el=>present(el)&&el.clientWidth>0&&el.scrollWidth>el.clientWidth).map(el=>[el.id||el.className,el.scrollWidth,el.clientWidth]);
          const tiny = touch ? visible.filter(el=>el.matches('input:not([type=radio]):not([type=checkbox])')&&parseFloat(getComputedStyle(el).fontSize)<16).map(el=>el.name||el.id):[];
          const buttons = visible.filter(el=>el.matches('button,summary')).map(el=>{
            let {left,right,top,bottom}=el.getBoundingClientRect();
            for(let parent=el.parentElement;parent;parent=parent.parentElement){
              const style=getComputedStyle(parent), box=parent.getBoundingClientRect();
              if(style.overflowX!=='visible'){left=Math.max(left,box.left);right=Math.min(right,box.right);}
              if(style.overflowY!=='visible'){top=Math.max(top,box.top);bottom=Math.min(bottom,box.bottom);}
            }
            return {left,right,top,bottom,text:el.textContent.trim()};
          });
          const overlap = buttons.flatMap((a,i)=>buttons.slice(i+1).filter(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1).map(b=>[a.text,b.text]));
          const idList=[...document.querySelectorAll('[id]')].map(el=>el.id);
          return {overflow,tiny,overlap,dups:idList.filter((id,i)=>idList.indexOf(id)!==i),selects:document.querySelectorAll('select').length};
        },touch);
        assert.deepEqual(facts,{overflow:[],tiny:[],overlap:[],dups:[],selects:0},`${width}×${height} ${theme} ${selector}`);
      };
      // 用真实点击触发设置和各分段，模拟端点只用于验证提交内容。
      if(width<=860)await click('#toggleSidebarBtn');
      await click('#sideSettingsBtn');
      await click('.settings-nav [data-settings-tab="auth"]');
      assert.equal(await page.locator('.settings-nav-list > button').count(),5);
      assert.match(await page.locator('#settingsPane').innerText(),/模型服务 · 已就绪/);
      assert.doesNotMatch(await page.locator('#settingsPane .option-list').innerText(),/独立测试渠道|OpenAI 官方 API/);
      await check('#settingsPane');
      await account('kimi');
      // 默认账号可改备注名但必须没有移除入口
      assert.equal(await page.locator('[data-account-action="remove"][data-account-id="default"]').count(),0);
      await click('[data-account-action="rename"][data-account-id="default"]');
      await page.locator('#accountEditForm input').fill('Kimi 主力号');
      await click('#accountEditForm [type=submit]');
      await wait('.account-row:has-text("Kimi 主力号")');
      assert.equal(await page.locator('[data-account-action="rename"][data-account-id="default"]').count(),1);
      assert.equal(await page.locator('[data-account-action="remove"][data-account-id="default"]').count(),0);
      await click('[data-account-action="login"][data-account-id="work"]');
      assert.deepEqual(await page.evaluate(()=>testPty.slice(-2)),['kimi','work']);
      await check('#accountPanel');
      await click('[data-account-action="rename"][data-account-id="work"]');
      await page.locator('#accountEditForm input').fill('Kimi 新备注');
      await click('#accountEditForm [type=submit]');
      await wait('.account-row:has-text("Kimi 新备注")');
      await click('[data-account-mode="key"]');
      await click('[data-account-action="key"][data-account-id="work"]');
      await page.locator('#accountKeyForm[data-account="work"] [name=api_key]').fill('fixture-kimi-key');
      await check('#accountPanel');
      await click('#accountKeyForm [type=submit]:visible');
      await wait('#accountKeyForm [data-account-action="clear-key"]');
      assert.deepEqual(await page.evaluate(()=>testCalls.find(x=>x.path==='/api/providers/kimi-key').body),{account:'work',api_key:'fixture-kimi-key'});
      await click('#settingsPane .settings-pane-head [data-settings-tab="auth"]');
      // 返回模型与账号主列表后，入口标题同步展示默认账号的新备注名
      assert.match(await page.locator('#settingsPane').innerText(),/账号管理 · Kimi 主力号/);
      await account('glm');
      await wait('#accountKeyForm');
      assert.equal(await page.locator('[data-account-mode="official"]').count(),0);
      await click('#accountKeyForm label:has-text("国际站")');
      await click('#accountKeyForm [type=submit]:visible');
      await page.waitForFunction(()=>testCalls.some(x=>x.path==='/api/providers/glm-key'&&x.body.site==='intl'));
      await click('#settingsPane .settings-pane-head [data-settings-tab="auth"]');
      await account('codex');
      await wait('[data-gw-action="unbind"]');
      await click('[data-account-mode="key"]');
      const form=page.locator('#accountGatewayForm');
      await click('#accountGatewayForm label:has-text("独立测试渠道")');
      await click('#accountGatewayForm label:has-text("model-two")');
      await form.locator('[name=account_label]').fill('复用账号');
      await form.locator('[name=activate]').check();
      await check('#accountPanel');
      await click('#accountGatewayForm [type=submit]');
      await wait('.account-row:has-text("复用账号"):has-text("当前使用")');
      assert.deepEqual(await page.evaluate(()=>testCalls.find(x=>x.path==='/api/gateways/bind-cli').body),
        {engine:'codex',provider_id:'custom_http',model:'model-two',name:'复用账号',activate:true});
      await click('#accountGatewayForm label:has-text("直接填新 Key")');
      await click('[data-account-openai]');
      assert.equal(await form.locator('[name=base_url]').inputValue(),'https://api.openai.com/v1');
      await form.locator('[name=api_key]').fill('fixture-direct-key');
      await form.locator('[name=model]').fill('gpt-fixture');
      await form.locator('[name=account_label]').fill('直配账号');
      await form.locator('[name=activate]').uncheck();
      await check('#accountPanel');
      await click('#accountGatewayForm [type=submit]');
      await wait('[data-account-gateway-status]:has-text("渠道已保存，挂载未完成")');
      await click('#accountGatewayForm [type=submit]');
      await wait('.account-row:has-text("直配账号"):has-text("网关 · ")');
      assert.equal(await page.evaluate(()=>testCalls.filter(x=>x.path==='/api/custom-providers').length),1);
      await page.evaluate(()=>openSettingsSheet('custom'));
      await wait('#gatewayDiscoverCard :text("导入网关")');
      assert.equal(await page.locator('#independentApiSection').evaluate(el=>el.open),true);
      await check('#settingsPane');
      const preset = page.locator('[data-official-preset]');
      assert.equal(await preset.getAttribute('aria-pressed'),'false');
      await preset.click();
      await wait('#customProviderForm[data-official="true"] input[readonly]');
      assert.equal(await preset.getAttribute('aria-pressed'),'true');
      await check('#customProviderForm');
      assert.match(await page.locator('#customProviderForm').innerText(),/已配置 · 本机直连 · 1 个模型/);
      await preset.click();
      await wait('#customProviderForm[data-official="false"] #cpUrlInp');
      assert.equal(await preset.getAttribute('aria-pressed'),'false');
      assert.equal(await page.locator('#cpUrlInp').inputValue(),'');
      assert.ok(await page.locator('#cpUrlInp').isEditable());
      await wait('#saveCustomProvBtn:has-text("保存渠道")');
      assert.equal(await page.evaluate(()=>testCalls.filter(x=>x.path==='/api/providers/openai-official').length),0);
      await preset.click();
      await wait('#customProviderForm[data-official="true"] input[readonly]');
      await click('#customProviderForm label:has(input[name=bind_engine][value=""])');
      await click('#customProviderForm [type=submit]');
      await wait('#officialKeyStatus:has-text("模型已同步")');
      assert.deepEqual(await page.evaluate(()=>testCalls.find(x=>x.path==='/api/providers/openai-official').body),
        {api_key:'',default_exit:'direct',daily_limit_usd:null,total_limit_usd:null});
      await click('#sheetCloseBtn');
      if(width<=860)await page.locator('#sidebarBackdrop').click({position:{x:width-12,y:height/2}});
      await click('#modelChipBtn');
      assert.equal(await page.locator('#modelPopover [data-model-tab="custom_bound"]').count(),0);
      await wait('#modelPopover [data-model-account="bound"]');
      await click('#modelPopover [data-all-models]');
      assert.equal(await page.locator('#modelPopover [data-model-tab^="custom_"]').count(),0);
      await click('#modelPopover summary');
      await check('#modelPopover');
      assert.deepEqual(errors,[]);
      console.log(`Chromium ${width}×${height} ${theme}：账号、网关、官方预设、选模与布局均通过`);
      await page.close();
    }
  } finally { await browser.close(); }
}
browserAudit().catch(err => { console.error(err); process.exitCode=1; });
