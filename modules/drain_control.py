"""本实例的任务准入、租约心跳和排空生命周期。"""
from __future__ import annotations

import asyncio
import logging
import os
import subprocess
import time
from collections import Counter
from contextlib import suppress

from pydantic import BaseModel, Field
from starlette.responses import JSONResponse

from .config import EXIT_PROXY_PORT, HTTP_PORT, HUB_INSTANCE_ID, HUB_SLOT


def local_direct(peer, headers):
    return (peer in ('127.0.0.1', '::1') and 'x-tailai-admin-node' not in headers
            and 'x-forwarded-for' not in headers and 'x-real-ip' not in headers
            and not any(token.strip().lower() == 'cross-site'
                        for value in headers.getlist('sec-fetch-site') for token in value.split(',')))


def direct_socket(client, server):
    # Tailscale Serve 的纯 TCP 转发不带 HTTP 代理头。反查客户端一端的套接字，
    # 避免把 tailscaled 代转识别成运维终端直连。只在控制接口执行。
    host, port = client
    family = '-4' if host == '127.0.0.1' else '-6'
    try:
        result = subprocess.run(
            ['/usr/sbin/ss', family, '-Htn', '--cgroup', 'state', 'established',
             f'sport = :{int(port)} and dport = :{int(server[1])} and src {host} and dst {server[0]}'],
            capture_output=True, text=True, timeout=1, check=True)
    except (OSError, ValueError, subprocess.SubprocessError):
        return False
    groups = [word.removeprefix('cgroup:') for word in result.stdout.split() if word.startswith('cgroup:/')]
    relays = {'tailscaled.service', 'oracle-caddy.service', 'caddy.service'}
    return len(groups) == 1 and relays.isdisjoint(groups[0].split('/'))


async def direct_control(scope, headers):
    client = scope.get('client')
    if not client or not local_direct(client[0], headers) or not scope.get('server'):
        return False
    return await asyncio.to_thread(direct_socket, client, scope['server'])


def resource_owner(path):
    bits = path.strip('/').split('/')
    if bits[:2] in (['api', 'threads'], ['ws', 'threads']) and len(bits) >= 3:
        return 'thread', bits[2]
    if bits[:3] == ['api', 'pc', 'sessions'] and len(bits) >= 4:
        return 'pc', bits[3]
    if bits[:2] == ['ws', 'pc-sessions'] and len(bits) >= 3:
        return 'pc', bits[2]
    return '', ''


def task_request(method, path):
    if method not in ('POST', 'DELETE'):
        return False
    path = path.rstrip('/')
    if path == '/api/threads':
        return method == 'POST'
    kind, _ = resource_owner(path)
    parts = path.split('/')
    action = '/'.join(parts[4 if kind == 'thread' else 5:])
    return bool(kind and (action.split('/')[0] in {
        'send', 'send-with-files', 'stop', 'steer', 'compact', 'exec', 'handoff', 'queue'
    } or action == 'messages' or action.endswith(('/regenerate', '/edit', '/fork'))))


class DrainOptions(BaseModel):
    grace_sec: float = Field(default=3, ge=0, allow_inf_nan=False)
    max_wait_sec: float | None = Field(default=None, ge=0, allow_inf_nan=False)


class DrainControl:
    def __init__(self, runner, bridge, dots=None):
        self.runner = runner
        self.bridge = bridge
        # 常驻主动任务管理器（默认空值以保持向后兼容）
        self.dots = dots
        self.started_at = time.time()
        self.draining = False
        self.pending = Counter()
        self.exit_requested = False
        self.request_exit = None
        self.watch = self.maintenance = None

    def owners(self):
        threads = self.runner.active_thread_ids()
        pcs = self.bridge.active_session_ids()
        for (kind, key) in self.pending:
            if kind == 'thread' and key != 'new':
                threads.add(key)
            elif kind == 'pc':
                pcs.add(key)
        return threads, self.runner.queued_thread_ids(), pcs

    def status(self):
        active, queued, pcs = self.owners()
        anonymous = sum(n for (kind, key), n in self.pending.items() if not kind or key == 'new')
        return dict(slot=HUB_SLOT, instance_id=HUB_INSTANCE_ID, pid=os.getpid(), http_port=HTTP_PORT,
                    exit_proxy_port=EXIT_PROXY_PORT, started_at=self.started_at, draining=self.draining,
                    active_thread_ids=sorted(active), queued_thread_ids=sorted(queued),
                    paused_queue_thread_ids=sorted(tid for tid in queued if self.runner.is_queue_paused(tid)),
                    active_pc_session_ids=sorted(pcs), active_count=len(active | queued) + len(pcs) + anonymous)

    async def admit(self, request, call_next):
        path = request.url.path
        if path.startswith('/internal/'):
            if not await direct_control(request.scope, request.headers):
                return JSONResponse({'error': '仅限本机直连'}, status_code=403)
            return await call_next(request)
        if not task_request(request.method, path):
            return await call_next(request)
        owner = kind, key = resource_owner(path)
        if self.draining:
            active, queued, pcs = self.owners()
            allowed = key in (pcs if kind == 'pc' else active | queued)
            if self.exit_requested or not allowed:
                return JSONResponse({'error': '实例正在排空'}, status_code=503, headers={'X-TailAI-Draining': '1'})
        self.pending[owner] += 1
        try:
            return await call_next(request)
        finally:
            self.pending[owner] -= 1
            if not self.pending[owner]:
                del self.pending[owner]

    async def begin(self, options):
        if not self.draining:
            self.draining = True
            # 进入蓝绿排空后立即停止旧槽抢占新的常驻主动任务
            if self.dots is not None:
                await self.dots.stop()
            self.watch = asyncio.create_task(self._wait(options))
        return self.status()

    async def _wait(self, options):
        start = time.monotonic()
        idle_since = None
        while True:
            now = time.monotonic()
            if self.status()['active_count']:
                idle_since = None
            elif idle_since is None:
                idle_since = now
            if ((idle_since is not None and now - idle_since >= options.grace_sec)
                    or (options.max_wait_sec is not None and now - start >= options.max_wait_sec)):
                self.exit_requested = True
                if self.request_exit:
                    self.request_exit()
                return
            await asyncio.sleep(.1)

    def start(self, db, snapshot):
        async def maintain(previous):
            heartbeat = time.monotonic()
            while True:
                await asyncio.sleep(1)
                try:
                    version = db.peer_data_version()
                    if version != previous:
                        db.invalidate_peer_caches()
                        if self.runner._global_subscribers:
                            threads, windows, stamp = snapshot()
                            self.runner.broadcast_global(dict(type='events_snapshot', threads=threads,
                                                              context_windows=windows, version=stamp))
                    previous = version
                    if time.monotonic() - heartbeat >= 20:
                        if self.dots is not None:
                            self.dots.renew_leases()
                        if self.runner.active_count():
                            db.touch_instance_leases()
                        heartbeat = time.monotonic()
                except Exception:
                    logging.exception('维护任务租约或刷新跨实例事件失败')
        self.maintenance = asyncio.create_task(maintain(db.peer_data_version()))

    async def close(self, db):
        for task in (self.watch, self.maintenance):
            if task:
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task
        db.clear_instance_leases()


def mount_control(app, control):
    app.state.drain = control

    @app.get('/internal/runtime-status')
    async def runtime_status():
        return control.status()

    @app.post('/internal/drain')
    async def drain(options: DrainOptions | None = None):
        return await control.begin(options or DrainOptions())
