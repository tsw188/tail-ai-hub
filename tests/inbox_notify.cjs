'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync(require.resolve('../static/app.js'),'utf8');
const calls=[],notes=[],storage=new Map(),nodes=new Map();
function node(id){if(!nodes.has(id))nodes.set(id,{classList:{toggle(key,on){this[key]=on;}},setAttribute(key,value){this[key]=value;},addEventListener(key,fn){this[key]=fn;}});return nodes.get(id);}
const document={getElementById:node,hidden:false};
let remote=null;
const ctx={navigator:{},window:{focus(){calls.push('focus');}},document,localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},
  Notification:class{static permission='granted';constructor(){notes.push(this);}close(){}},
  async request(url,opts){calls.push([url,opts?.body&&JSON.parse(opts.body)]);if(url==='/api/inbox'){if(!remote)throw Object.assign(Error(),{status:404});return {items:remote.slice(),counts:{all:remote.length}};}
    if(url==='/api/inbox/ack'){const ids=JSON.parse(opts.body).items.map(item=>item.thread_id);remote=remote.filter(item=>!ids.includes(item.thread_id));}return {};},
  selected(id){calls.push(id);ctx.state.activeThread={id};ctx.state.activeThreadId=id;ctx.state.messages=[{id:7}];}};
vm.runInNewContext(app.replace('  init();',`apiFetch=request;selectThread=selected;loadThread=closeSheet=()=>{};renderThreads=paintInbox;subagentOptions=()=>({});isConversationRunning=()=>false;showToast=msg=>{throw Error(msg)};
  Object.assign(globalThis,{state,bindInbox,refreshInbox,paintInbox,inboxItems,inboxSideBadge,notifyInbox,runInboxAction,renderCard});`),ctx);
(async()=>{
  const now=Math.floor(Date.now()/1000),threads=[{id:'plan',last_status:'done',last_preview:'请确认',updated_at:now},{id:'err',last_status:'interrupted',updated_at:now},{id:'done',unread_done:1,updated_at:3}];
  ctx.state.threads=threads;ctx.bindInbox();await ctx.refreshInbox();assert.equal(node('topInboxBadge').textContent,'3');assert.equal(node('topInboxBtn').classList['is-urgent'],true);
  assert.match(ctx.inboxSideBadge(threads[0]),/待确认/);assert.match(ctx.inboxSideBadge(threads[1]),/中断/);assert.equal(ctx.inboxSideBadge(threads[2]),'');
  node('inboxOnlyBtn').onclick();assert.equal(node('inboxOnlyBtn')['aria-pressed'],'true');assert.match(app,/cloudTree\(cloudItems\.filter\(t => inboxSideBadge\(t\)\)\)/);
  await node('sheetBody').click({target:{closest:()=>({dataset:{inboxFilter:'interrupted'}})}});assert.match(node('inboxPanel').innerHTML,/data-inbox-id="err"/);assert.doesNotMatch(node('inboxPanel').innerHTML,/data-inbox-id="plan"/);
  await ctx.runInboxAction(ctx.inboxItems()[0],'ignore');assert.equal(JSON.parse(storage.get('tailai_inbox_acks')).plan.ts,now);
  threads[0].updated_at++;assert.equal(ctx.inboxItems().length,3);
  remote=ctx.inboxItems().map(item=>({...item,last_msg_id:7}));await ctx.refreshInbox();
  ctx.state.permissionMode='delegate';
  for(const [id,text] of [['plan','确认，请按此方案直接执行并验证。'],['err','上一轮中途中断了，请核对当前状态并接着继续完成。']]){
    calls.length=0;await ctx.runInboxAction(ctx.inboxItems().find(item=>item.thread_id===id),'run');assert.equal(calls[0][0],'/api/inbox/ack');assert.ok(calls.indexOf(id)>0);assert.ok(calls.findIndex(call=>call[0]===`/api/threads/${id}/send`)>calls.indexOf(id));assert.equal(calls.find(call=>call[0]===`/api/threads/${id}/send`)[1].text,text);
    if(id==='plan')assert.equal(calls.find(call=>call[0]===`/api/threads/${id}/send`)[1].permission_mode,'delegate');
  }
  assert.equal(node('topInboxBtn').classList['is-urgent'],false);await ctx.runInboxAction(ctx.inboxItems()[0],'open');assert.ok(calls.some(call=>call[1]?.mark_read));assert.equal(node('topInboxBadge').hidden,true);
  const last={id:7,role:'assistant',status:'interrupted'};ctx.state.messages=[last];assert.match(ctx.renderCard(last,0),/data-resume-interrupted=""/);assert.doesNotMatch(ctx.renderCard(last,1),/data-resume-interrupted=/);assert.doesNotMatch(ctx.renderCard(last,0),/data-approve-plan=/);
  ctx.state.permissionMode='plan';assert.match(ctx.renderCard({...last,status:'done',content:'方案'},0),/data-approve-plan="0"/);
  ctx.state.uiPrefs.browser_notify=true;ctx.state.activeThreadId='err';ctx.notifyInbox(threads[1],'error');assert.equal(notes.length,0);document.hidden=true;ctx.notifyInbox(threads[1],'error');ctx.notifyInbox(threads[1],'error');assert.equal(notes.length,1);notes[0].onclick();assert.deepEqual(calls.slice(-2),['focus','err']);
  console.log('待办收件箱、续跑与桌面通知契约通过');
})().catch(error=>{console.error(error);process.exitCode=1;});
