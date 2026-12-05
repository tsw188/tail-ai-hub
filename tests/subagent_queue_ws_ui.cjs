'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {createHash} = require('node:crypto');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {once} = require('node:events');
const {setTimeout: wait} = require('node:timers/promises');

const staticRoot = path.resolve(__dirname, '../static');
const bin = process.env.CHROMIUM_BIN || '/tmp/chromium';
const tid = 'aabbccddeeff', mid = 12;
const holder = 'sa_holder', overlap = 'src/queue.js';
const routing = `主力槽｜排队等锁：等待 ${holder} 释放（${overlap}）`;
const thread = {id: tid, title: '子代理排队专项', running: true, last_status: 'running', preferred_engine: 'codex',
  preferred_model: 'test-model', workspace_dir: '/test/work', created_at: Date.now()/1000, updated_at: Date.now()/1000};
const queued = {id: 'sa_waiting', depth: 1, status: 'running', harness: 'codex', harness_name: 'Codex',
  model: 'test-model', permission_mode: 'auto', routing_reason: routing, duration_ms: 2400, tool_count: 0,
  task: '核对队列等待状态', child_count: 0, allowed_paths: [overlap]};
const messages = [{id: 10, role: 'assistant', status: 'done', content: '上轮输出。', engine: 'codex'},
  {id: 11, role: 'user', content: '请核对等待期进度。'},
  {id: mid, role: 'assistant', status: 'streaming', engine: 'codex', model: 'test-model',
    content: '当前任务正在进行。', subagent_runs: [queued]}].map(msg => ({...msg, created_at: Date.now()/1000 - 2}));
const detail = {thread, messages};
const bootstrap = {threads: [thread], thread_history_enabled: true, workspaces: [{path: '/test/work', name: '测试'}],
  engines: [{id: 'codex', name: 'Codex', models: ['test-model'], default_model: 'test-model'}], exits: [], context_windows: {}};
const viewports = [[1440,900,false], [1024,768,true], [820,1180,true], [390,844,true], [320,640,true]];
const cssType = {'.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png'};

async function until(probe, label, timeout=6000) {
  for (const end=performance.now()+timeout; performance.now()<end;) {
    const found=await probe();
    if (found) return found;
    await wait(40);
  }
  throw new Error('等待超时：'+label);
}

function frame(opcode, payload) {
  const len=payload.length;
  assert.ok(len<65536);
  return Buffer.concat([Buffer.from(len<126 ? [128|opcode,len] : [128|opcode,126,len>>8,len&255]),payload]);
}
const send = (socket, msg) => socket.write(frame(1, Buffer.from(JSON.stringify(msg))));
const closeFrame = code => frame(8, Buffer.from([code>>8,code&255]));

async function main() {
  let connections=[], browser, cdp, browserError;
  const sockets=new Set();
  const server=http.createServer(async (req,res) => {
    const url=new URL(req.url,'http://localhost'), pathname=url.pathname;
    const json = data => res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(data));
    if (pathname==='/fixture-storage') return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end('<title>主题设置</title>');
    if (pathname==='/api/bootstrap') return json(bootstrap);
    if (pathname===`/api/threads/${tid}`) return json(detail);
    if (pathname===`/api/subagents/runs/${queued.id}`) return json({run:{...queued, ancestors:[queued], children:[]}});
    if (pathname.startsWith('/api/')) return json({});
    const asset=pathname==='/' ? '/index.html' : pathname.startsWith('/static/') ? pathname.slice(7) : '';
    if (asset) {
      try {
        const file=path.join(staticRoot,asset), bytes=await fs.readFile(file);
        return res.writeHead(200,{'Content-Type':cssType[path.extname(file)] || 'application/octet-stream'}).end(bytes);
      } catch {}
    }
    res.writeHead(404).end();
  });
  server.on('upgrade',(req,socket) => {
    const pathname=new URL(req.url,'http://localhost').pathname;
    if (!['/ws/events',`/ws/threads/${tid}`].includes(pathname)) return socket.destroy();
    const key=createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sockets.add(socket);
    socket.on('error',()=>socket.destroy()).on('close',()=>sockets.delete(socket));
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+key+'\r\n\r\n');
    // 测试端只发送快照、心跳和关闭帧；客户端关闭时回送关闭帧。
    socket.on('data',data=>{if ((data[0]&15)===8 && !socket.writableEnded) socket.end(closeFrame(1000));});
    if (pathname==='/ws/events') return send(socket,{type:'events_snapshot',threads:[thread],context_windows:{}});
    connections.push({socket, at:performance.now()});
    send(socket,{type:'snapshot',...detail});
  });

  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'tailai-lockws-ui-'));
  try {
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    browser=spawn(bin,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage',
      '--disable-background-networking','--no-first-run','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{stdio:'ignore'});
    browser.on('error',error=>{browserError=error;});
    const exited=new Promise(resolve=>browser.once('close',resolve));
    const [port,devtoolsPath]=await until(async ()=>{
      if (browserError) throw browserError;
      if (browser.exitCode!==null) throw new Error('Chromium 提前退出：'+browser.exitCode);
      const value=await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8').catch(()=>null);
      return value?.trim().split('\n');
    },'Chromium 调试端口',10000);
    cdp=new WebSocket(`ws://127.0.0.1:${port}${devtoolsPath}`);
    await once(cdp,'open');
    let id=0;
    const pending=new Map();
    cdp.addEventListener('message',({data})=>{
      const message=JSON.parse(data);
      pending.get(message.id)?.(message);
    });
    function dev(method, params={}, sessionId) {
      return new Promise((resolve,reject)=>{
        const seq=++id;
        const timer=setTimeout(()=>{pending.delete(seq);reject(new Error('调试命令超时：'+method));},8000);
        pending.set(seq, response=>{
          clearTimeout(timer);pending.delete(seq);
          if (response.error) reject(new Error(method+': '+response.error.message));
          else resolve(response.result);
        });
        cdp.send(JSON.stringify({id:seq,method,params,sessionId}));
      });
    }

    const origin=`http://127.0.0.1:${server.address().port}`;
    for (const [width,height,touch] of viewports) for (const theme of ['light','dark']) {
      connections=[];
      const label=`${width}×${height} ${theme==='light'?'浅色':'深色'}`;
      const {browserContextId}=await dev('Target.createBrowserContext');
      const {targetId}=await dev('Target.createTarget',{url:'about:blank',browserContextId});
      try {
        const {sessionId}=await dev('Target.attachToTarget',{targetId,flatten:true});
        const session=(method,params)=>dev(method,params,sessionId);
        const evaluate=async (expression)=>{
          const result=await session('Runtime.evaluate',{expression,returnByValue:true});
          if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
          return result.result.value;
        };
        await session('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:touch?2:1,mobile:touch});
        await session('Emulation.setTouchEmulationEnabled',{enabled:touch,maxTouchPoints:5});
        await session('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:theme}]});
        await session('Page.navigate',{url:origin+'/fixture-storage'});
        await until(()=>evaluate("location.pathname==='/fixture-storage' && document.readyState==='complete'"),'主题设置同源页面');
        await evaluate(`localStorage.setItem('tailai_theme',${JSON.stringify(theme)})`);
        await session('Page.navigate',{url:origin+'/#thread='+tid});
        const card='.subagent-card[data-subagent-id="sa_waiting"]';
        const expr=selector=>`document.querySelector(${JSON.stringify(selector)})`;
        const foot=expr(card+' .subagent-card-foot');
        await until(()=>evaluate(`${foot}?.textContent.includes('2.4 秒')`),'首次打开会话的排队卡片');
        assert.deepEqual(await evaluate('[innerWidth,innerHeight,document.documentElement.dataset.theme,navigator.maxTouchPoints>0]'),[width,height,theme,touch]);
        assert.equal(await evaluate(`${expr(card)}.dataset.status`),'queued');
        assert.match(await evaluate(`${expr(card+' .subagent-queue-hint')}.textContent`), /sa_holder.*src\/queue\.js/);

        async function noOverflow(selectors) {
          const measured=await evaluate(`(${JSON.stringify(selectors)}).map(s=>{
            const el=document.querySelector(s);return [s,el?.scrollWidth,el?.clientWidth];
          })`);
          for (const [selector,scroll,client] of measured) assert.ok(client>0 && scroll<=client,`${selector} 横向溢出：${scroll}/${client}`);
        }
        async function click(selector, scroll=false) {
          const node=expr(selector);
          if (scroll) await evaluate(`${node}.scrollIntoView({block:'center',inline:'nearest'})`);
          const point=await until(()=>evaluate(`(()=>{
            const node=${node}, b=node?.getBoundingClientRect();
            if (!b||b.width<=0||b.height<=0) return null;
            const x=b.x+b.width/2, y=b.y+b.height/2;
            if (x<0||x>=innerWidth||y<0||y>=innerHeight||!node.contains(document.elementFromPoint(x,y))) return null;
            return {x,y};
          })()`),`点击区无遮挡 ${selector}`);
          if (touch) {
            await session('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
            await session('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
          } else {
            await session('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});
            await session('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});
          }
        }
        const surfaces=['html','body','#mainStage','#chatScroll','#chatStream',card,card+' .subagent-card-foot','.composer-island'];
        await noOverflow(surfaces);
        const font=await evaluate("parseFloat(getComputedStyle(document.querySelector('#promptInput')).fontSize)");
        assert.ok(font>=16,`输入框字号：${font}px`);
        await click(card,true);
        await until(()=>evaluate("document.querySelector('.subagent-meta-status')?.dataset.status==='queued'"),'抽屉首次渲染排队状态');
        assert.equal(await evaluate("document.querySelector('.subagent-meta-status').textContent"),'排队等锁');
        assert.ok(await evaluate(`document.querySelector('.subagent-meta').textContent.includes(${JSON.stringify(routing)})`),'详情显示完整排队原因');
        await noOverflow(surfaces.concat('#subagentPane','#subagentBody','.subagent-meta'));
        await click('#subagentClose');
        await until(()=>evaluate("document.querySelector('#subagentPane').hidden"),'关闭抽屉');

        const heartbeat = (socket, run, extra={}) => send(socket,{type:'turn_heartbeat',thread_id:tid,subagent_runs:[run],...extra});
        assert.equal(connections.length,1);
        heartbeat(connections[0].socket,{...queued,duration_ms:4400});
        await until(()=>evaluate(`${foot}?.textContent.includes('4.4 秒')`),'无消息编号的心跳推进排队秒表');
        const socket=connections[0].socket, redirectAt=performance.now();
        send(socket,{type:'slot_redirect',thread_id:tid,slot:'green'});
        socket.end(closeFrame(4012));
        const second=await until(()=>connections[1],'收到跨槽通知立即重连');
        assert.ok(second.at-redirectAt<800,`跨槽通知重连耗时 ${second.at-redirectAt} ms`);
        await until(()=>evaluate(`${foot}?.textContent.includes('2.4 秒')`),'新槽快照接管详情');
        const delays=[];
        for (const [i,code] of [4012,1012].entries()) {
          const t=performance.now();
          connections[i+1].socket.end(closeFrame(code));
          const next=await until(()=>connections[i+2],`关闭码 ${code} 快速重连`);
          const elapsed=next.at-t;
          assert.ok(elapsed>=100&&elapsed<800,`关闭码 ${code} 应按 120ms 重连，实测 ${elapsed}ms`);
          delays.push(Math.round(elapsed));
        }
        const active={...queued,routing_reason:'主力槽｜等锁 2s 后执行',duration_ms:6400};
        heartbeat(connections[3].socket,active,{message_id:99999});
        await until(()=>evaluate(`${expr(card)}?.dataset.status==='running' && ${foot}?.textContent.includes('6.4 秒')`),'旧编号心跳切回运行态');
        heartbeat(connections[3].socket,{...active,duration_ms:8400},{message_id:mid});
        await until(()=>evaluate(`${foot}?.textContent.includes('8.4 秒')`),'运行中的工具计时继续跳动');
        assert.equal(connections.length,4,'旧连接关闭不得触发多余重连');
        await noOverflow(surfaces);
        console.log(`${label}：通过；字号 ${font}px，横向溢出 0px，即时重连 ${Math.round(second.at-redirectAt)}ms，4012/1012 ${delays.join('/')}ms`);
      } catch (error) {
        throw new Error(`${label}：${error.message}`,{cause:error});
      } finally {
        await dev('Target.disposeBrowserContext',{browserContextId});
      }
    }
    cdp.close();
    browser.kill();
    await exited;
    console.log('Chromium 排队与跨槽重连 10/10 通过');
  } finally {
    if (cdp?.readyState===WebSocket.OPEN) cdp.close();
    if (browser?.pid && browser.exitCode===null && browser.signalCode===null) {
      const stopped=once(browser,'close');
      browser.kill();
      await stopped;
    }
    for (const socket of sockets) socket.destroy();
    await new Promise(resolve=>server.close(resolve));
    await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  }
}

main().catch(error=>{console.error(error);process.exitCode=1;});
