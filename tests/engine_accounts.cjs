'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync(require.resolve('../static/app.js'),'utf8');
const ctx={navigator:{},window:{},document:{},localStorage:{getItem(){return null;}}};
vm.runInNewContext(src.replace('  init();',`openSheet=(title,html)=>Object.assign(globalThis,{title,html});
openPtyDrawer=(...args)=>{globalThis.pty=args;};Object.assign(globalThis,{state,authContent,renderAccountRows,renderAccountGatewayForm,openGlmKeySheet,openKimiKeySheet,loginEngineInPty});`),ctx);
const group={active:'other',items:[{id:'default',name:'默认账号'},{id:'other',name:'工作<&>'}]};
ctx.state.engines=[{id:'kimi',name:'Kimi',login_cmd:'kimi login'},{id:'custom_test',name:'自定义',is_custom:true}];
assert.doesNotMatch(ctx.authContent(),/data-manage-accounts=/);
ctx.state.engineAccounts={kimi:group};
assert.match(ctx.authContent(),/data-manage-accounts="kimi"/);assert.doesNotMatch(ctx.authContent(),/data-manage-accounts="custom_test"/);
ctx.html=ctx.renderAccountRows('kimi',group,'official');
assert.match(ctx.html,/当前使用/);assert.match(ctx.html,/工作&lt;&amp;&gt;/);assert.doesNotMatch(ctx.html,/data-account-action="switch" data-account-id="other"/);
assert.match(ctx.html,/data-account-action="switch" data-account-id="default"/);
assert.match(ctx.html,/data-account-action="rename" data-account-id="other"/);
assert.match(ctx.html,/data-account-action="remove" data-account-id="other"/);
assert.match(ctx.html,/data-account-action="rename" data-account-id="default"/);
assert.doesNotMatch(ctx.html,/data-account-action="remove" data-account-id="default"/);
assert.match(ctx.renderAccountRows('kimi',group,'key'),/配置 \/ 更换 Key/);
assert.doesNotMatch(ctx.renderAccountRows('glm',group,'key'),/>登录</);
assert.match(ctx.renderAccountGatewayForm('codex'),/复用已有渠道\/网关[\s\S]*直接填新 Key \/ 地址挂载[\s\S]*填入 OpenAI 官方地址/);
ctx.state.customProviders=[
  {id:'custom_openai_official',name:'OpenAI 官方 API',protocol:'openai',has_key:true,models:['gpt-4.1-mini']},
  {id:'custom_claude',name:'Claude 渠道',protocol:'anthropic',has_key:true,models:['sonnet']}
];
const codexGateway=ctx.renderAccountGatewayForm('codex'), claudeGateway=ctx.renderAccountGatewayForm('claude');
assert.match(codexGateway,/name="provider_id" value="custom_openai_official"/);
assert.doesNotMatch(codexGateway,/value="custom_claude"|name="protocol" value="anthropic"/);
assert.match(claudeGateway,/name="provider_id" value="custom_claude"/);
assert.doesNotMatch(claudeGateway,/value="custom_openai_official"|name="protocol" value="openai/);
assert.doesNotMatch(codexGateway,/name="(?:reuse_model|model)"[^>]*required/);
ctx.openGlmKeySheet({has_key:false,site:'cn'},'default');assert.match(ctx.title,/默认账号/);
ctx.loginEngineInPty('kimi','default');assert.deepEqual(Array.from(ctx.pty).slice(-2),['kimi','default']);
ctx.openKimiKeySheet({has_key:false},'default');assert.match(ctx.title,/默认账号/);
// 默认账号改名为主力Pro 后，授权列表与各 Key 面板标题均应展示新备注名
const renamedGroup={active:'default',items:[{id:'default',name:'主力Pro'}]};
ctx.state.engineAccounts={kimi:renamedGroup,glm:renamedGroup};
assert.match(ctx.authContent(),/账号管理 · 主力Pro/);
ctx.openGlmKeySheet({has_key:false,site:'cn'},'default');assert.match(ctx.title,/主力Pro/);assert.doesNotMatch(ctx.title,/默认账号/);
ctx.openKimiKeySheet({has_key:false},'default');assert.match(ctx.title,/主力Pro/);
console.log('多账号入口、当前标记、切换目标、备注转义、默认账号改名与授权绑定通过');
