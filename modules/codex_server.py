"""主会话的 App Server 标准输入输出适配器；子代理仍使用 exec。"""
import asyncio
import json
import time
from collections import deque
from contextlib import asynccontextmanager

from .attachments import image_paths
from .turn_control import instruction_text

# 每个 (binary, workspace, 环境指纹) 分组最多保留的空闲进程数与空闲回收秒数。
_POOL_MAX_IDLE = 3
_POOL_IDLE_SECONDS = 180.0
# 参与环境指纹的键：换账号、换 HOME 或换代理出口时必须拆成不同分组，避免串号。
_POOL_ENV_KEYS = (
    'HOME', 'CODEX_HOME', 'TAILAI_ENGINE_ACCOUNTS', 'TAILAI_GATEWAY_REV', 'TAILAI_DEFAULT_SUBAGENT_ACCOUNT',
    'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY',
    'http_proxy', 'https_proxy', 'all_proxy', 'no_proxy',
)


class _SetupFailed(Exception):
    """借用的温热连接在握手阶段失效，外层据此销毁并新建连接重试一次。"""


class _CodexConnection:
    """封装一条 app-server 会话；同一进程可连续执行多个原生轮次。"""

    def __init__(self, proc):
        self.proc = proc
        self.serial = 0
        self.diagnostics = deque(maxlen=4)
        self.alive = True
        self._closed = False
        self._stderr_task = asyncio.create_task(self._drain_stderr())

    async def _drain_stderr(self):
        try:
            while chunk := await self.proc.stderr.read(2048):
                self.diagnostics.append(chunk.decode(errors='replace'))
        except (asyncio.CancelledError, ValueError, AttributeError):
            pass

    def write(self, message):
        if not self.alive or self._closed:
            raise RuntimeError('App Server 连接已关闭')
        try:
            self.proc.stdin.write(json.dumps(message, ensure_ascii=False).encode() + b'\n')
        except (BrokenPipeError, ConnectionResetError, RuntimeError, ValueError) as exc:
            self.alive = False
            raise RuntimeError('App Server 连接已关闭') from exc

    def request(self, method, params):
        self.serial += 1
        self.write(dict(method=method, params=params, id=self.serial))
        return self.serial

    async def read(self):
        line = await self.proc.stdout.readline()
        if not line:
            self.alive = False
            raise RuntimeError('App Server 连接已关闭：' + ''.join(self.diagnostics)[-600:])
        try:
            message = json.loads(line)
        except ValueError as exc:
            self.alive = False
            raise RuntimeError('App Server 返回了无法解析的数据') from exc
        if 'method' in message and 'id' in message:
            self.write(dict(id=message['id'], error=dict(code=-32601, message='工作台不支持此交互请求')))
        return message

    async def handshake(self, method, params, early=None):
        key = self.request(method, params)
        async with asyncio.timeout(40):
            while True:
                msg = await self.read()
                if msg.get('id') == key and 'method' not in msg:
                    if 'error' in msg:
                        raise RuntimeError(str(msg['error'].get('message') or method))
                    return msg['result']
                if early is not None and 'params' in msg:
                    early.append(msg)

    async def initialize(self):
        await self.handshake('initialize', dict(clientInfo=dict(name='tailai', title='TailAI', version='1.0'), capabilities={}))
        self.write(dict(method='initialized'))

    @property
    def reusable(self):
        return self.alive and not self._closed and self.proc.returncode is None

    async def aclose(self):
        if self._closed:
            return
        self._closed = True
        self.alive = False
        try:
            if self.proc.stdin is not None and not self.proc.stdin.is_closing():
                self.proc.stdin.close()
        except (AttributeError, RuntimeError, ValueError):
            pass
        try:
            await asyncio.wait_for(self.proc.wait(), 2)
        except (asyncio.TimeoutError, ProcessLookupError):
            try:
                self.proc.kill()
                await self.proc.wait()
            except (ProcessLookupError, RuntimeError):
                pass
        if self._stderr_task is not None:
            self._stderr_task.cancel()
            await asyncio.gather(self._stderr_task, return_exceptions=True)


class _PoolEntry:
    __slots__ = ('conn', 'loop', 'idle_since', 'reaper')

    def __init__(self, conn, loop, idle_since):
        self.conn = conn
        self.loop = loop
        self.idle_since = idle_since
        self.reaper = None


# 键为 (binary, workspace, 环境指纹)，值为绑定该事件循环的空闲连接列表。
_POOL: dict[tuple, list[_PoolEntry]] = {}


def _pool_key(binary, workspace, env):
    fingerprint = json.dumps(
        {key: str(env.get(key, '')) for key in _POOL_ENV_KEYS},
        sort_keys=True, ensure_ascii=False,
    )
    return (str(binary), str(workspace), fingerprint)


async def _spawn(binary, env, preexec, workspace):
    return await asyncio.create_subprocess_exec(
        binary, 'app-server', '--listen', 'stdio://',
        cwd=workspace, env=env, preexec_fn=preexec, limit=16 * 1024 * 1024,
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )


async def _open_fresh(binary, env, preexec, workspace):
    """新建一条已完成 initialize 握手的连接；失败时确保子进程被回收。"""
    proc = await _spawn(binary, env, preexec, workspace)
    conn = _CodexConnection(proc)
    try:
        await conn.initialize()
    except BaseException:
        await conn.aclose()
        raise
    return conn


async def _reap_idle(entry: _PoolEntry):
    """空闲超过 180 秒自动优雅关闭并移出池，避免常驻进程泄漏。"""
    try:
        await asyncio.sleep(_POOL_IDLE_SECONDS)
    except asyncio.CancelledError:
        return
    for entries in _POOL.values():
        if entry in entries:
            entries.remove(entry)
            await entry.conn.aclose()
            return


async def _pool_take(key, binary, env, preexec, workspace):
    """优先借用同事件循环、仍存活的已 initialize 连接；否则新建一条。"""
    loop = asyncio.get_running_loop()
    entries = _POOL.get(key)
    while entries:
        entry = entries[-1]
        if entry.loop is not loop:
            # 跨事件循环的进程无法安全 await，直接杀掉丢弃，避免悬空进程。
            entries.pop()
            entry.conn.alive = False
            try:
                entry.conn.proc.kill()
            except (ProcessLookupError, RuntimeError):
                pass
            continue
        entries.pop()
        if entry.reaper is not None:
            entry.reaper.cancel()
        if entry.conn.reusable:
            return entry.conn
        await entry.conn.aclose()
    return await _open_fresh(binary, env, preexec, workspace)


async def _pool_put(key, conn):
    """归还健康连接；已断开或被外部信号杀死的连接直接销毁，不再入池。"""
    if not conn.reusable:
        await conn.aclose()
        return
    entries = _POOL.setdefault(key, [])
    while len(entries) >= _POOL_MAX_IDLE:
        old = entries.pop(0)
        if old.reaper is not None:
            old.reaper.cancel()
        await old.conn.aclose()
    entry = _PoolEntry(conn, asyncio.get_running_loop(), time.monotonic())
    entries.append(entry)
    entry.reaper = asyncio.create_task(_reap_idle(entry))


async def close_codex_pool():
    """关闭所有空闲温热连接；停止或切号后可安全调用。"""
    for key in list(_POOL):
        entries = _POOL.pop(key, [])
        for entry in entries:
            if entry.reaper is not None:
                entry.reaper.cancel()
            await entry.conn.aclose()


@asynccontextmanager
async def _connection(binary, env, preexec, workspace, register):
    conn = await _open_fresh(binary, env, preexec, workspace)
    try:
        register(conn.proc)
        yield conn
    finally:
        await conn.aclose()


def compact_text(data):
    for key in ('summary', 'text', 'text_delta', 'content'):
        value = data.get(key)
        if isinstance(value, str) and value:
            return value
        if isinstance(value, list):
            text = '\n'.join(item['text'] for item in value if isinstance(item, dict) and isinstance(item.get('text'), str))
            if text:
                return text
    return ''


async def compact_codex_thread(*, binary, env, preexec, workspace, session_id, register, on_status=None) -> tuple[str, str]:
    try:
        async with asyncio.timeout(85), _connection(binary, env, preexec, workspace, register) as conn:
            resumed = await conn.handshake('thread/resume', dict(threadId=session_id, cwd=workspace))
            thread = resumed['thread']['id']
            early = deque()
            await conn.handshake('thread/compact/start', dict(threadId=thread), early)
            summary = ''
            while True:
                event = early.popleft() if early else await conn.read()
                params = event.get('params') or {}
                if params.get('threadId') != thread:
                    continue
                method, item = event.get('method'), params.get('item') or {}
                if method == 'thread/compacted':
                    return thread, compact_text(params) or summary
                if method in ('item/started', 'item/completed') and item.get('type') == 'contextCompaction':
                    summary = compact_text(item) or compact_text(params) or summary
                    if method == 'item/completed':
                        return thread, summary
                    if on_status:
                        on_status('正在压缩上下文')
                if event.get('method') == 'turn/completed':
                    if params['turn']['status'] != 'completed':
                        raise RuntimeError('原生压缩未完成')
                    return thread, summary
    except (OSError, ValueError, KeyError, TypeError, TimeoutError) as exc:
        raise RuntimeError('原生压缩超时或协议异常') from exc


async def run_codex_server(*, binary, env, preexec, workspace, prompt, model, effort, permission,
                           resume, attachments, control, acc, progress, register, native_slash: bool = False,
                           reuse_pool: bool = False):
    """执行一轮原生 app-server 会话；reuse_pool=True 时优先复用温热连接。"""
    turn = None

    def inputs(text, files):
        return [dict(type='text', text=text), *(dict(type='localImage', path=str(p)) for p, _ in image_paths(workspace, files))]

    async def session(conn):
        nonlocal turn
        pending, bodies, thoughts = {}, {}, {}
        thread = ''

        def steer(item):
            key = conn.request('turn/steer', dict(threadId=thread, expectedTurnId=turn,
                                                  input=inputs(instruction_text(item), item['attachments'])))
            pending[key] = item

        # 握手阶段失败时抛 _SetupFailed，外层可在“借用连接”场景下换新连接重试一次。
        try:
            opts = dict(cwd=workspace, approvalPolicy='never', sandbox='read-only' if permission == 'plan' else 'danger-full-access')
            if model:
                opts['model'] = model
            if resume:
                opts['threadId'] = resume
            reply = await conn.handshake('thread/resume' if resume else 'thread/start', opts)
            thread = acc.session_id = reply['thread']['id']
            args = dict(threadId=thread, input=inputs(prompt, attachments))
            if effort:
                args['effort'] = effort
            early = deque()
            words = prompt.split(None, 1)
            if native_slash or words[:1] == ['/review']:
                instructions = (words[1] if len(words) > 1 else '') if words[:1] == ['/review'] else prompt
                target = dict(type='custom', instructions=instructions) if instructions else dict(type='uncommittedChanges')
                reply = await conn.handshake('review/start', dict(threadId=thread, target=target, delivery='inline'), early)
            else:
                reply = await conn.handshake('turn/start', args, early)
            turn = reply['turn']['id']
            control.send_native = steer
            control.flush_native()
        except (RuntimeError, OSError, ValueError, TimeoutError, KeyError) as exc:
            raise _SetupFailed(str(exc) or 'App Server 握手超时') from exc

        try:
            while True:
                msg = early.popleft() if early else await conn.read()
                if 'method' not in msg and msg.get('id') in pending:
                    item = pending.pop(msg['id'])
                    confirmed = (msg.get('result') or {}).get('turnId') == turn
                    control.resolve(item, None if confirmed else (msg.get('error') or {}).get('message') or '原生轮次未确认')
                    continue
                method, p = msg.get('method'), msg.get('params') or {}
                if method == 'thread/compacted' and p.get('threadId') == thread and p.get('turnId', turn) == turn:
                    acc.record_compaction(p, True)
                    progress()
                    continue
                if p.get('threadId') != thread or (p.get('turnId') or (p.get('turn') or {}).get('id')) != turn:
                    continue
                i = p.get('item') or {}
                key = i.get('id') or p.get('itemId')
                if method == 'turn/completed':
                    result = p['turn']
                    return acc, (0 if result['status'] == 'completed' else 1), str((result.get('error') or {}).get('message') or '')
                if method == 'item/agentMessage/delta':
                    bodies[key] = bodies.get(key, '') + p['delta']
                    acc.content = '\n\n'.join(bodies.values())
                elif method in ('item/reasoning/summaryTextDelta', 'item/reasoning/textDelta'):
                    thoughts[key] = thoughts.get(key, '') + p['delta']
                    acc.thinking = '\n\n'.join(thoughts.values())
                elif method in ('item/started', 'item/completed'):
                    if i.get('type') == 'contextCompaction':
                        acc.record_compaction(i, method == 'item/completed')
                        progress()
                        continue
                    kind = i['type']
                    if kind in ('agentMessage', 'exitedReviewMode'):
                        if text := (i.get('review') if kind == 'exitedReviewMode' else i.get('text')):
                            bodies[key] = text
                            acc.content = '\n\n'.join(bodies.values())
                    elif kind == 'reasoning':
                        if text := '\n'.join(i.get('summary') or i.get('content') or []):
                            thoughts[key] = text
                            acc.thinking = '\n\n'.join(thoughts.values())
                    elif kind != 'userMessage':
                        detail = i.get('command') or i.get('query') or i.get('tool') or kind
                        status = ('error' if i.get('status') in ('failed', 'declined') else 'done') if method == 'item/completed' else 'running'
                        acc.upsert_tool(key, str(detail)[:90], detail=json.dumps(i, ensure_ascii=False)[:800],
                                        output=i.get('aggregatedOutput') or '', status=status)
                elif method == 'thread/tokenUsage/updated':
                    usage = p['tokenUsage']['last']
                    acc.context_window = p['tokenUsage'].get('modelContextWindow') or acc.context_window
                    acc.record_api_step(usage['inputTokens'], usage['outputTokens'], usage['cachedInputTokens'], usage['reasoningOutputTokens'])
                elif method == 'turn/plan/updated':
                    acc.upsert_tool('plan', 'update_plan', detail=json.dumps(dict(steps=p.get('plan', [])), ensure_ascii=False), status='done')
                else:
                    continue
                progress()
        except (RuntimeError, OSError, ValueError, TimeoutError, KeyError) as exc:
            return acc, 1, str(exc) or 'App Server 运行异常'

    def cleanup():
        nonlocal turn
        control.send_native = None
        if turn:
            control.close()
        turn = None

    if not reuse_pool:
        try:
            conn = await _open_fresh(binary, env, preexec, workspace)
        except (RuntimeError, OSError, ValueError, TimeoutError, KeyError) as exc:
            return acc, 1, str(exc) or 'App Server 握手超时'
        register(conn.proc)
        try:
            return await session(conn)
        except _SetupFailed as exc:
            return acc, 1, str(exc) or 'App Server 握手超时'
        finally:
            cleanup()
            await conn.aclose()

    key = _pool_key(binary, workspace, env)
    for attempt in (0, 1):
        try:
            conn = await (_pool_take(key, binary, env, preexec, workspace) if attempt == 0
                          else _open_fresh(binary, env, preexec, workspace))
        except (RuntimeError, OSError, ValueError, TimeoutError, KeyError) as exc:
            if attempt == 0:
                continue
            return acc, 1, str(exc) or 'App Server 握手超时'
        # 本轮运行期间仍注册进程，停止操作可正常杀掉并自动从池中剔除。
        register(conn.proc)
        try:
            result = await session(conn)
        except _SetupFailed as exc:
            cleanup()
            await conn.aclose()
            if attempt == 0:
                continue
            return acc, 1, str(exc) or 'App Server 握手超时'
        except BaseException:
            cleanup()
            await conn.aclose()
            raise
        cleanup()
        await _pool_put(key, conn)
        return result
    return acc, 1, 'App Server 握手超时'
