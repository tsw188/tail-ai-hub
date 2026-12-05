from __future__ import annotations

import asyncio
import codecs
import hashlib
import hmac
import json
import os
import secrets
import shutil
import stat
from collections import OrderedDict
from contextlib import closing

from .attachments import read_attachment_request, save_attachments, upload_path
from . import thread_history, inbox_core
from . import workbench_ops as workbench
from pydantic import BaseModel
from .config import ensure_workspace
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from fastapi import Body, FastAPI, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .cli_runners import CUSTOM_MAIN_ENGINE_ERROR, ThreadRunManager
from . import config as _hub_config
from .config import (
    DEFAULT_EXITS,
    DEFAULT_WORKSPACES,
    ENGINE_SPECS,
    HOME_DIR,
    HUB_INSTANCE_ID,
    STATIC_DIR,
    WORKSPACES_ROOT,
    is_tailnet_request_allowed,
)
from .custom_providers import (
    BUDGET_FIELDS,
    OFFICIAL_ID,
    check_gateway_destination,
    configure_official,
    delete_custom_provider,
    fetch_remote_models,
    get_custom_provider,
    get_glm_config,
    get_kimi_config,
    list_custom_providers,
    set_provider_budget,
    set_glm_config,
    set_kimi_config,
    upsert_custom_provider,
    with_provider_budgets,
)
from .telemetry_core import MODEL_PRICING_PER_1M
from .streaming_slim import compact_streaming_stage_metrics, compact_streaming_tools
from . import compaction_reader, slash_commands, cli_powertools
from .drain_control import DrainControl, mount_control
from .db import HubDatabase, plan_event as _plan_event
from .exit_proxy import LocalExitProxyRouter
from .pc_bridge import PCBridgeManager
from . import engine_accounts as ea
from . import gateway_bridge as gb
from . import codex_server
from .pty_manager import InteractivePtySession, valid_embedded_login
from .swr import Snapshot
from . import usage_core
from .usage_core import QuotaInspector, context_catalog, inspect_muse_local_auth
from .quota_forecast import attach_quota_forecasts


async def _await_first_and_cleanup(tasks: list[asyncio.Task[Any]]) -> None:
    """Wait until one WebSocket pump finishes, cancel peers, and consume exceptions cleanly."""
    from anyio import CancelScope

    try:
        await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    finally:
        with CancelScope(shield=True):
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)


async def _optional_json(request: Request) -> dict[str, Any]:
    """读取可选 JSON 请求体；空体、非对象或非法 JSON 一律回退为空字典。"""
    try:
        raw = await request.body()
    except Exception:
        return {}
    if not raw or not raw.strip():
        return {}
    try:
        data = json.loads(raw)
    except (ValueError, TypeError):
        return {}
    return data if isinstance(data, dict) else {}


class RulesUpdate(BaseModel):
    scope: str
    content: str
    workspace_dir: str = ''
    workspace_mode: str = ''


class WorktreeCreate(BaseModel):
    workspace_dir: str = ''
    label: str = ''
    register_workspace: bool = True


def _digest(value):
    payload = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(payload.encode('utf-8', 'surrogatepass')).hexdigest()


def _threads_snapshot_version(threads, context_windows) -> str:
    keys = ('id', 'updated_at', 'pinned', 'running', 'last_status', 'unread_done', 'queued_count',
            'queue_paused', 'message_count', 'title', 'last_model', 'last_duration_ms', 'total_tokens', 'total_cost_usd',
            'inbox_kind', 'last_msg_id')
    return _digest([context_windows, [[thread.get(key) for key in keys] for thread in threads]])


def _fingerprint(value):
    if isinstance(value, str) and len(value) > 256:
        return ('摘要', hashlib.sha256(value.encode('utf-8', 'surrogatepass')).hexdigest())
    if isinstance(value, dict):
        return {key: _fingerprint(item) for key, item in value.items()}
    if isinstance(value, list):
        return ('列表', [_fingerprint(item) for item in value])
    return value


def _slim_message(msg):
    if '_plans' in msg:
        msg = msg.copy()
        projected = msg.pop('_plans')
        chars, total, duration = (msg.pop(key) for key in ('_chars', '_tools', '_tool_ms'))
    else:
        projected = None
    if msg.get('status') == 'streaming':
        tools = msg.get('tool_events')
        slim_tools = compact_streaming_tools(tools) if isinstance(tools, list) else tools
        metrics = msg.get('stage_metrics')
        slim_metrics = compact_streaming_stage_metrics(metrics) if isinstance(metrics, dict) else metrics
        if slim_tools is tools and slim_metrics is metrics:
            return msg
        return dict(msg, tool_events=slim_tools, stage_metrics=slim_metrics)
    thinking = msg.get('thinking') or ''
    tools = msg.get('tool_events') or []
    plans = json.loads(projected) if projected is not None else [tool for tool in tools if _plan_event(tool)]
    if projected is None:
        chars, total, duration = len(thinking), len(tools), sum(tool.get('duration_ms') or 0 for tool in tools)
    count = total - len(plans)
    metrics = (msg.get('stage_metrics') or {}).copy()
    trimmed_metrics = {key: metrics.pop(key) for key in ('phases', 'api_steps', 'steps') if key in metrics}
    phases = trimmed_metrics.get('phases') or {}
    steps = trimmed_metrics.get('api_steps') or []
    last = next((step for step in reversed(steps) if step.get('input_tokens', 0) > 0), {})
    if trimmed_metrics:
        metrics['ctx_stats'] = [phases.get('tools', {}).get('duration_ms', duration),
                                len(steps), last.get('input_tokens'), last.get('output_tokens'),
                                last.get('cached_tokens') if last.get('cache_reported', bool(last.get('cached_tokens'))) else None,
                                *[phases.get(key, {}).get('tokens') for key in ('context_input', 'thinking', 'tools', 'answer')]]
    return dict(msg, thinking='', tool_events=plans, thinking_chars=chars, tool_count=count,
                stage_metrics=metrics, has_stage_detail=bool(trimmed_metrics), has_thinking=bool(chars),
                has_tools=bool(count), trace_deferred=bool(chars or count or trimmed_metrics))


def _versioned_detail(detail, known_version=None, *, scope='full'):
    owner = detail.get('thread') or detail['session']
    messages = detail['messages']
    if not owner.get('running') and not any(msg.get('status') == 'streaming' for msg in messages):
        metadata = {key: item for key, item in detail.items() if key != 'messages'}
        version = _digest([scope, _fingerprint(metadata), [_fingerprint(msg) for msg in messages]])
        if known_version == version:
            return dict(unchanged=True, version=version)
        detail = dict(detail, version=version)
    if scope == 'slim':
        return dict(detail, messages=[_slim_message(msg) for msg in messages])
    return detail


def _enrich_thread(runner, thread):
    if hasattr(runner, 'enrich_thread_state'):
        return runner.enrich_thread_state(thread)
    thread['running'] = runner.is_running(thread['id'])
    return thread


def _foreign_active_slot(db, runner, thread_id: str) -> str | None:
    if runner.is_running(thread_id):
        return None
    with closing(db._reader()) as conn:
        row = conn.execute(
            'SELECT instance_id, slot, updated_at FROM active_run_leases WHERE thread_id=?', (thread_id,)
        ).fetchone()
    if row and row['instance_id'] != HUB_INSTANCE_ID and time.time() - float(row['updated_at'] or 0) < 120.0:
        return str(row['slot'] or '')
    return None


def _extract_client_ip(headers: Any, client_host: str) -> tuple[str, str, str]:
    xff = headers.get("x-forwarded-for", "")
    xri = headers.get("x-real-ip", "")
    return client_host or "", xff, xri


def _effective_tailnet_ip(peer_ip: str, xff: str, xri: str) -> str:
    if xri.strip():
        return xri.strip()
    if xff.strip():
        return xff.split(",")[0].strip()
    return peer_ip


def _check_same_origin_write(request: Request) -> bool:
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return True
    sfs = (request.headers.get("sec-fetch-site") or "").strip().lower()
    if sfs in ("cross-site",):
        return False
    origin = (request.headers.get("origin") or "").strip()
    if origin:
        parsed = urlsplit(origin)
        req_host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip()
        if parsed.netloc and req_host and parsed.netloc.lower() != req_host.lower():
            return False
    return True


class TailscaleWhoisCache:
    def __init__(self) -> None:
        self._cache: dict[str, tuple[float, dict[str, str]]] = {}

    async def lookup(self, ip_str: str) -> dict[str, str]:
        now = time.time()
        cached = self._cache.get(ip_str)
        if cached and (now - cached[0]) < 300.0:
            return cached[1]

        info = {"ip": ip_str, "node": "", "user": ""}
        if ip_str.startswith("127.") or ip_str == "::1":
            info["node"] = "本机"
            self._cache[ip_str] = (now, info)
            return info

        try:
            proc = await asyncio.create_subprocess_exec(
                "tailscale",
                "whois",
                "--json",
                ip_str,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
            )
            out, _ = await asyncio.wait_for(proc.communicate(), timeout=2.0)
            if proc.returncode == 0 and out:
                data = json.loads(out.decode("utf-8", errors="replace"))
                node = (data.get("Node") or {}).get("ComputedName") or (data.get("Node") or {}).get("Name") or ""
                user = (data.get("UserProfile") or {}).get("LoginName") or ""
                info["node"] = str(node).rstrip(".")
                info["user"] = str(user)
        except Exception:
            pass
        self._cache[ip_str] = (now, info)
        return info


def _permission_mode(value: Any) -> str:
    mode = str(value or '').strip().lower()
    return mode if mode in ('auto', 'plan', 'delegate') else 'auto'


def inspect_muse_account_config(db: HubDatabase, account: str | None = None) -> dict[str, Any]:
    """检查指定 Muse 账号槽位的本地授权状态，仅返回脱敏布尔与文本元数据，严禁包含任何明文密钥。"""
    try:
        chosen = ea.choose(db, "muse", account or ea.active(db, "muse"))
    except ValueError:
        chosen = ea.DEFAULT
    home = ea.home("muse", chosen, usage_core.HOME_DIR)
    auth = usage_core.inspect_muse_local_auth(home)
    return {
        "has_auth": bool(auth.get("logged_in")),
        "has_key": auth.get("auth_mode") == "api_key",
        "logged_in": bool(auth.get("logged_in")),
        "auth_mode": str(auth.get("auth_mode") or ""),
        "account": chosen,
        "account_email": str(auth.get("account") or ""),
        "plan": str(auth.get("plan") or ""),
    }


_WORKSPACE_GIT_TTL = 15.0
_WORKSPACE_GIT_CACHE_SIZE = 256
_GIT_MARKER_LIMIT = 4096
_GIT_SENSITIVE_ROOTS = tuple(Path(p) for p in ('/etc', '/proc', '/sys', '/dev', '/boot', '/root', '/run'))
_NO_WORKSPACE_GIT = ('', '', False)


def _git_path_blocked(path: Path, home: Path) -> bool:
    return path == Path(path.anchor) or any(path.is_relative_to(root)
                                           for root in (*_GIT_SENSITIVE_ROOTS, HOME_DIR, home))


def _git_safe_dir(path: Path, home: Path) -> Path:
    if not path.is_absolute() or _git_path_blocked(path, home):
        raise ValueError('Git 元数据路径不允许探测')
    resolved = path.resolve(strict=True)
    if _git_path_blocked(resolved, home) or not resolved.is_dir():
        raise ValueError('Git 元数据路径不是允许探测的目录')
    return resolved


def _read_git_marker(path: Path) -> str:
    # 只读小型普通文件；禁止跟随标记软链，也不因文件被替换成管道而阻塞请求。
    if not stat.S_ISREG(path.lstat().st_mode):
        raise ValueError('Git 标记不是普通文件')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise ValueError('Git 标记不是普通文件')
        raw = stream.read(_GIT_MARKER_LIMIT + 1)
    line = raw.decode('utf-8').strip()
    if len(raw) > _GIT_MARKER_LIMIT or not line or any(c in line for c in '\0\r\n'):
        raise ValueError('Git 标记内容无效')
    return line


def _gitfile_repo(marker: Path, home: Path) -> tuple[Path, bool]:
    line = _read_git_marker(marker)
    ref = line.removeprefix('gitdir: ').strip()
    if not line.startswith('gitdir: ') or not ref:
        raise ValueError('gitdir 标记无效')
    gitdir = _git_safe_dir(marker.parent / ref, home)
    try:
        common_ref = _read_git_marker(gitdir / 'commondir')
    except FileNotFoundError:
        common = gitdir.parent.parent
        if gitdir.parent.name != 'worktrees' or common.name != '.git':
            # 子模块或使用独立 Git 目录的检出仍是仓库，但不是关联工作树。
            return marker.parent, False
    else:
        common = _git_safe_dir(gitdir / common_ref, home)
        if common == gitdir:
            return marker.parent, False
    if common.name != '.git':
        # 独立的公共 Git 目录无法仅凭路径反推出主检出位置。
        return marker.parent, True
    return _git_safe_dir(common.parent, home), True


def _detect_workspace_git(raw_path: str) -> tuple[str, str, bool]:
    """只读取文件系统中的 Git 标记，不启动子进程。"""
    managed = False
    try:
        home = HOME_DIR.resolve()
        ws = _git_safe_dir(Path(raw_path), home)
        managed_root = WORKSPACES_ROOT.resolve() / '.worktrees'
        managed = ws != managed_root and ws.is_relative_to(managed_root)
        for directory in (ws, *ws.parents):
            # 托管工作树缺少标记时，不借用工作树容器上方的仓库。
            if _git_path_blocked(directory, home) or (managed and directory == managed_root):
                break
            marker = directory / '.git'
            try:
                mode = marker.lstat().st_mode
            except FileNotFoundError:
                continue
            if stat.S_ISDIR(mode):
                repo, linked = directory, False
            elif stat.S_ISREG(mode):
                repo, linked = _gitfile_repo(marker, home)
            else:
                break
            # 文件系统路径可能含非 UTF-8 字节，不让它破坏 JSON 响应。
            root = str(repo)
            root.encode('utf-8')
            return root, repo.name, linked or managed
    except (OSError, RuntimeError, ValueError):
        # 缺失、不可读或无效的标记不应影响侧栏加载。
        pass
    return ('', '', True) if managed else _NO_WORKSPACE_GIT


def build_api_app(
    db: HubDatabase,
    exit_router: LocalExitProxyRouter,
    runner: ThreadRunManager,
    pc_bridge: PCBridgeManager | None = None,
    dots: Any = None,
) -> FastAPI:
    app = FastAPI(title="TailAI Remote Hub", docs_url=None, redoc_url=None, openapi_url=None)
    whois_cache = TailscaleWhoisCache()
    whois_snapshots = {}
    bridge_mgr = pc_bridge or PCBridgeManager(db=db, runner=runner)
    # 初始化常驻主动任务管理器；若并发落盘期模块暂不可用则兼容置空并在路由访问时惰性挂载
    if dots is not None:
        dots_mgr = dots
    else:
        try:
            from .proactive_dots import ProactiveDotsManager
            dots_mgr = ProactiveDotsManager(db=db, runner=runner)
        except Exception:
            dots_mgr = None
    app.state.dots = dots_mgr
    control = DrainControl(runner, bridge_mgr, dots=dots_mgr)
    mount_control(app, control)
    quota_inspector = QuotaInspector(exit_router=exit_router, db=db)
    multi_account_quotas_cache: dict[Any, tuple[float, list[dict[str, Any]]]] = {}

    def _invalidate_quota_caches() -> None:
        """统一清理配额探测器缓存与多账号汇总短效缓存。"""
        quota_inspector.invalidate_cache()
        multi_account_quotas_cache.clear()
    usage_gateways = Snapshot('usage_gateways', 60, db)
    gb.register_gateway_routes(app, db, runner, quota_inspector, exit_router, usage_gateways)

    quota_prefetch_tasks: set[asyncio.Task[None]] = set()
    async def prefetch_quotas(engine: str, used_model: str | None) -> None:
        await asyncio.sleep(0.5)
        if control.draining:
            return
        # 不继承完成轮次的账号上下文，始终按当前活跃账号刷新。
        with ea.bound(db, fresh=True):
            await quota_inspector.get_all_quotas(force=True)
        if not control.draining:
            runner.broadcast_global({'type': 'usage_updated'})

    def schedule_quota_prefetch(engine: str, used_model: str | None) -> None:
        if runner.on_turn_done_hook is not schedule_quota_prefetch or control.draining:
            return
        task = asyncio.create_task(prefetch_quotas(engine, used_model))
        quota_prefetch_tasks.add(task)

        def finished(done):
            quota_prefetch_tasks.discard(done)
            if not done.cancelled():
                done.exception()

        task.add_done_callback(finished)

    async def stop_quota_prefetch() -> None:
        runner.on_turn_done_hook = None
        tasks = tuple(quota_prefetch_tasks)
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        await quota_inspector.cancel_pending_refreshes()

    app.state.schedule_quota_prefetch = schedule_quota_prefetch
    app.state.stop_quota_prefetch = stop_quota_prefetch

    cookie_secret = db.get_setting("cookie_secret")
    if not cookie_secret:
        cookie_secret = secrets.token_hex(32)
        db.set_setting("cookie_secret", cookie_secret)

    def _make_auth_token(pass_hash: str) -> str:
        return hmac.new(str(cookie_secret).encode("utf-8"), pass_hash.encode("utf-8"), hashlib.sha256).hexdigest()

    def _is_unlocked(request_or_ws: Request | WebSocket) -> bool:
        pass_hash = db.get_setting("access_pass_hash", "")
        if not pass_hash:
            return True
        tok = request_or_ws.cookies.get("tailai_unlock", "")
        expected = _make_auth_token(str(pass_hash))
        return bool(tok and hmac.compare_digest(tok, expected))

    @app.middleware("http")
    async def tailnet_and_csrf_guard(request: Request, call_next: Any) -> Response:
        peer_ip = request.client.host if request.client else ""
        peer_ip, xff, xri = _extract_client_ip(request.headers, peer_ip)
        if not is_tailnet_request_allowed(peer_ip, xff, xri):
            return JSONResponse({"error": "Forbidden: Tailscale internal network only"}, status_code=403)
        path = request.url.path
        if path.startswith("/api/pc/agent/"):
            agent_tok = request.headers.get("x-tailai-pc-token") or ""
            if not bridge_mgr.verify_sync_token(agent_tok):
                return JSONResponse({"error": "Invalid PC sync token"}, status_code=401)
        else:
            if not _check_same_origin_write(request):
                return JSONResponse({"error": "Cross-site write request blocked"}, status_code=403)
            if path.startswith("/api/") and path not in ("/api/health", "/api/auth/unlock", "/api/auth/status"):
                if not _is_unlocked(request):
                    return JSONResponse({"error": "Locked", "locked": True}, status_code=401)

        response = await control.admit(request, call_next)
        if path == '/':
            response.headers['Cache-Control'] = 'no-cache'
        elif response.status_code == 200 and path.startswith('/static/') and ('v' in request.query_params or path.endswith(('.woff2','.woff','.ttf'))):
            response.headers['Cache-Control'] = 'public, max-age=31536000, immutable'
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        return response

    @app.get("/api/health")
    async def api_health() -> dict[str, Any]:
        status = control.status()
        return {"ok": True, "service": "tail-ai-hub", "ts": int(time.time()),
                **{key: status[key] for key in ("slot", "instance_id", "pid", "draining", "active_count")}}

    @app.get("/api/auth/status")
    async def api_auth_status(request: Request) -> dict[str, Any]:
        has_pass = bool(db.get_setting("access_pass_hash", ""))
        return {"has_passcode": has_pass, "unlocked": _is_unlocked(request)}

    @app.post("/api/auth/unlock")
    async def api_auth_unlock(request: Request, response: Response) -> dict[str, Any]:
        body = await request.json()
        code = str(body.get("passcode") or "")
        saved_hash = str(db.get_setting("access_pass_hash") or "")
        if not saved_hash:
            return {"ok": True}
        given_hash = hashlib.sha256(code.encode("utf-8")).hexdigest()
        if not hmac.compare_digest(given_hash, saved_hash):
            await asyncio.sleep(0.35)
            raise HTTPException(status_code=403, detail="访问口令不正确")
        token = _make_auth_token(saved_hash)
        response.set_cookie(
            "tailai_unlock",
            token,
            max_age=30 * 86400,
            httponly=True,
            samesite="lax",
            secure=request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https",
        )
        return {"ok": True}

    @app.post("/api/auth/passcode")
    async def api_set_passcode(request: Request, response: Response) -> dict[str, Any]:
        body = await request.json()
        new_code = str(body.get("passcode") or "").strip()
        if not new_code:
            db.set_setting("access_pass_hash", "")
            response.delete_cookie("tailai_unlock")
            return {"ok": True, "has_passcode": False}
        if len(new_code) < 4:
            raise HTTPException(status_code=400, detail="口令长度至少 4 位")
        new_hash = hashlib.sha256(new_code.encode("utf-8")).hexdigest()
        db.set_setting("access_pass_hash", new_hash)
        response.set_cookie(
            "tailai_unlock",
            _make_auth_token(new_hash),
            max_age=30 * 86400,
            httponly=True,
            samesite="lax",
            secure=request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https",
        )
        return {"ok": True, "has_passcode": True}

    def _registered_workspaces() -> list[dict[str, str]]:
        custom = db.get_setting("custom_workspaces")
        seen = {w["path"] for w in DEFAULT_WORKSPACES}
        out = list(DEFAULT_WORKSPACES)
        for cw in custom if isinstance(custom, list) else ():
            path = cw.get("path") if isinstance(cw, dict) else None
            if isinstance(path, str) and path and path not in seen:
                out.append(cw)
                seen.add(path)
        return out

    workspace_git_cache: OrderedDict[str, tuple[float, tuple[str, str, bool]]] = OrderedDict()

    def _merged_workspaces() -> list[dict[str, Any]]:
        # 正负结果都短期缓存；元数据只随响应返回，不回写工作区配置。
        now = time.monotonic()
        out = []
        for ws in _registered_workspaces():
            path = ws['path']
            cached = workspace_git_cache.get(path)
            if cached is None or cached[0] <= now:
                cached = now + _WORKSPACE_GIT_TTL, _detect_workspace_git(path)
                workspace_git_cache[path] = cached
            workspace_git_cache.move_to_end(path)
            if len(workspace_git_cache) > _WORKSPACE_GIT_CACHE_SIZE:
                workspace_git_cache.popitem(last=False)
            repo_root, repo_name, is_worktree = cached[1]
            out.append(dict(ws, repo_root=repo_root, repo_name=repo_name, is_worktree=is_worktree))
        return out

    def _subagent_options(body):
        return _sanitize_ui_prefs({key: body[key] for key in ('default_subagent', 'default_subagent_model',
            'default_subagent_effort', 'default_subagent_account', 'default_subagent_timeout',
            'delegate_review_rounds') if key in body})

    def _reject_custom_main_engine(engine: str) -> None:
        if engine.startswith('custom_'):
            raise HTTPException(400, CUSTOM_MAIN_ENGINE_ERROR)

    def _sanitize_ui_prefs(raw: Any) -> dict[str, Any]:
        """校验并归一化跨端界面偏好，保留未随补丁提交的偏好。"""
        if not isinstance(raw, dict):
            return {}
        out: dict[str, Any] = {}
        for skey in (
            "last_model",
            "last_effort",
            "last_exit",
            "last_permission_mode",
            "last_workspace_dir",
            "sidebar_mode",
        ):
            if skey in raw and isinstance(raw[skey], str):
                out[skey] = raw[skey].strip()[:240]
        last_engine = raw.get('last_engine')
        if isinstance(last_engine, str) and last_engine.strip() in ENGINE_SPECS:
            out['last_engine'] = last_engine.strip()
        if 'default_subagent' in raw:
            from .subagent_harness import resolve_harness_spec
            value = str(raw['default_subagent'] or '').strip()
            # 渠道已删除或引擎无效时保留原值，由派单入口显式报错，禁止静默换成 codex。
            try:
                out['default_subagent'] = resolve_harness_spec(value or 'codex', db=db)[0]
            except ValueError:
                out['default_subagent'] = value
        efforts = ('', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra')
        def clean_model(value):
            return value.strip()[:160] if isinstance(value, str) else ''
        for key in ('default_subagent_account', 'eco_subagent_account'):
            if isinstance(raw.get(key), str):
                out[key] = raw[key].strip()[:48]
        if isinstance(raw.get('eco_subagent'), str):
            from .subagent_harness import resolve_harness_spec
            value = raw['eco_subagent'].strip()
            try:
                out['eco_subagent'] = resolve_harness_spec(value, db=db)[0] if value else ''
            except ValueError:
                out['eco_subagent'] = ''
        if 'eco_subagent_model' in raw:
            out['eco_subagent_model'] = clean_model(raw['eco_subagent_model'])
        if 'eco_subagent_effort' in raw:
            value = raw['eco_subagent_effort']
            out['eco_subagent_effort'] = value if value in efforts else ''
        for key in ('subagent_auto_route', 'subagent_escalate_effort'):
            if isinstance(raw.get(key), bool):
                out[key] = raw[key]
        if 'default_subagent_model' in raw:
            out['default_subagent_model'] = clean_model(raw['default_subagent_model'])
        if 'default_subagent_effort' in raw:
            value = raw['default_subagent_effort']
            out['default_subagent_effort'] = value if value in efforts else ''
        if 'delegate_review_rounds' in raw:
            from .subagent_harness import clamp_review_rounds
            out['delegate_review_rounds'] = clamp_review_rounds(raw['delegate_review_rounds'])
        if 'default_subagent_timeout' in raw:
            try:
                seconds = int(str(raw['default_subagent_timeout']))
            except ValueError:
                seconds = 360
            out['default_subagent_timeout'] = max(60, min(seconds, 900))
        if isinstance(raw.get('subagent_models'), dict):
            out['subagent_models'] = {key.strip()[:64]: dict(model=clean_model(item.get('model')),
                effort=item['effort'] if item.get('effort') in efforts else '',
                **({'account': item['account'].strip()[:48]} if isinstance(item.get('account'), str) else {}))
                for key, item in list(raw['subagent_models'].items())[:40] if isinstance(key, str) and isinstance(item, dict)}
        if 'last_permission_mode' in out:
            out['last_permission_mode'] = _permission_mode(out['last_permission_mode'])
        for key in ("show_unauth_engines", "drawer_open", "drawer_pinned"):
            if isinstance(raw.get(key), bool):
                out[key] = raw[key]
        if "hide_thinking" in raw:
            out["hide_thinking"] = bool(raw["hide_thinking"])
        if isinstance(raw.get("engine_models"), dict):
            em_clean: dict[str, dict[str, str]] = {}
            for ek, ev in list(raw["engine_models"].items())[:40]:
                if isinstance(ek, str) and isinstance(ev, dict):
                    em_clean[ek.strip()[:64]] = {
                        "model": str(ev.get("model") or "").strip()[:160],
                        "effort": str(ev.get("effort") or "").strip()[:32],
                    }
            out["engine_models"] = em_clean
        if isinstance(raw.get("recent_models"), list):
            rec_clean: list[dict[str, str]] = []
            for it in raw["recent_models"][:8]:
                if isinstance(it, dict) and it.get("engine"):
                    rec_clean.append(
                        {
                            "engine": str(it.get("engine") or "").strip()[:64],
                            "model": str(it.get("model") or "").strip()[:160],
                            "effort": str(it.get("effort") or "").strip()[:32],
                        }
                    )
            out["recent_models"] = rec_clean
        for key, allowed in (
            ('sidebar_group_by', ('project', 'repo', 'env', 'status', 'none')),
            ('sidebar_sort_by', ('manual', 'updated', 'created')),
        ):
            value = raw.get(key)
            if isinstance(value, str) and value in allowed:
                out[key] = value
        if isinstance(raw.get('sidebar_archived_only'), bool):
            out['sidebar_archived_only'] = raw['sidebar_archived_only']
        # 非法字段不参加浅合并；显式传空列表仍可清空已有偏好。
        for key, width, cap in (('sidebar_manual_order', 160, 200), ('archived_threads', 64, 300)):
            values = raw.get(key)
            if not isinstance(values, list):
                continue
            clean: dict[str, None] = {}
            for value in values:
                if not isinstance(value, str):
                    continue
                value = value.strip()
                if not value or len(value) > width:
                    continue
                try:
                    value.encode('utf-8')
                except UnicodeError:
                    continue
                clean[value] = None
                if len(clean) >= cap:
                    break
            out[key] = list(clean)
        for lkey, cap in (("sidebar_folders", 60), ("collapsed_folders", 120)):
            if isinstance(raw.get(lkey), list):
                dedup: list[str] = []
                seen_p: set[str] = set()
                for p in raw[lkey]:
                    ps = str(p or "").strip()[:300]
                    if ps and ps not in seen_p:
                        seen_p.add(ps)
                        dedup.append(ps)
                    if len(dedup) >= cap:
                        break
                out[lkey] = dedup
        if 'hud_capsules' in raw:
            # 只保留前端已支持的胶囊项并去重，非法值静默丢弃。
            allowed_capsules = ('context', 'delta', 'cache', 'speed', 'ttft', 'cost', 'phase')
            capsules = raw.get('hud_capsules')
            if isinstance(capsules, list):
                clean_capsules: list[str] = []
                for item in capsules:
                    if isinstance(item, str) and item in allowed_capsules and item not in clean_capsules:
                        clean_capsules.append(item)
                out['hud_capsules'] = clean_capsules
        if 'auto_translate_thinking' in raw:
            out['auto_translate_thinking'] = bool(raw['auto_translate_thinking'])
        return out

    @app.get('/api/pricing')
    async def api_pricing():
        return dict(models={key: dict(in_per_1m=rates[0], cache_per_1m=rates[1], out_per_1m=rates[2])
                            for key, rates in MODEL_PRICING_PER_1M.items()}, usd_to_cny=7.25)

    snapshots = {}
    versions = {}
    compaction_inputs = {}
    epoch = secrets.token_hex(8)

    def list_stamp():
        db_list_rev = db.list_revision() if hasattr(db, 'list_revision') else db.revision()
        return db_list_rev, getattr(runner, 'state_revision', 0)

    def detail_stamp(local, owner):
        if local:
            ext_rev = db.external_revision() if hasattr(db, 'external_revision') else db.revision()
            pc_rev = bridge_mgr.session_revision(owner) if hasattr(bridge_mgr, 'session_revision') else getattr(bridge_mgr, 'state_revision', 0)
            return ext_rev, pc_rev
        db_rev = db.thread_revision(owner) if hasattr(db, 'thread_revision') else db.revision()
        run_rev = runner.thread_state_revision(owner) if hasattr(runner, 'thread_state_revision') else getattr(runner, 'state_revision', 0)
        return db_rev, run_rev

    def cloud_compaction(owner, db_rev):
        # 数据库切点按线程版本复用；原生日志在数据库无写入时也能独立追加。
        cached = compaction_inputs.get(owner)
        if not cached or cached['rev'] != db_rev:
            thread = db.get_thread(owner)
            if not thread:
                return None, None
            cached = dict(rev=db_rev, thread=thread, events=db.list_compact_events(owner),
                          checkpoint=db.compact_checkpoint(owner))
            if len(compaction_inputs) >= 512 and owner not in compaction_inputs:
                compaction_inputs.pop(next(iter(compaction_inputs)))
            compaction_inputs[owner] = cached
        checkpoint = cached['checkpoint']
        if not checkpoint.get('cutoff'):
            native = compaction_reader.read_native(cached['thread'])
            if native is not None:
                return cached, native
        if 'fallback' not in cached:
            cached['fallback'] = compaction_reader.read_db_status(db, owner, checkpoint, cached['events'])
        return cached, cached['fallback']

    def live_detail_stamp(owner, page, before, slim, compaction_status):
        """为运行中会话生成瞬时游标，避免 HTTP 拉取后建 WS 重复下发整份快照。"""
        return _digest([epoch, 'live', owner, page, before, bool(slim), detail_stamp(False, owner), compaction_status])

    def threads_snapshot():
        rev = list_stamp()
        if snapshots.get('rev') == rev and time.monotonic() < snapshots['expires']:
            return snapshots['value']
        threads = inbox_core.decorate(db, [_enrich_thread(runner, thread) for thread in db.list_threads(limit=100)])
        leases = db.list_live_leased_thread_ids()
        for thread in threads:
            if thread.get('last_status') == 'running' and thread['id'] in leases:
                thread['running'] = True
        windows = context_catalog(db)
        result = threads, windows, _digest([windows, threads])
        snapshots.update(rev=rev, value=result, expires=time.monotonic()+12)
        return result

    app.state.threads_snapshot = threads_snapshot

    def cached_detail(kind, owner, page, before, slim, known, peek=True, limit=16):
        local = kind == 'pc'
        key = kind, owner, page, before, slim, limit
        rev = detail_stamp(local, owner)
        if not local:
            inputs, compaction_status = cloud_compaction(owner, rev[0])
            if not inputs:
                return None
            rev += (compaction_status,)
        prior = versions.get(key)
        if known and prior and prior[:2] == (rev, known) and (peek or not prior[2]):
            if not local or bridge_mgr.get_host(prior[3]) == prior[4]:
                return dict(unchanged=True, version=known)
        if local:
            detail = bridge_mgr.session_page(owner, before) if page == 1 else bridge_mgr.get_session_detail(owner)
            if not detail:
                return None
        else:
            thread = inputs['thread'].copy()
            if not peek and thread.get('unread_done'):
                thread = db.mark_thread_read(owner)
                runner.broadcast_global(dict(type='thread_read', thread_id=owner))
                rev = (*detail_stamp(False, owner), compaction_status)
            history = db.message_page(owner, before, slim=slim) if page == 1 else dict(messages=db.list_messages(owner, slim=slim))
            detail = dict(thread=_enrich_thread(runner, thread), compact_events=inputs['events'],
                          compaction_status=compaction_status, **history)
        meta = detail.get('session') if local else detail['thread']
        if not meta.get('running') and not any(msg.get('status') == 'streaming' for msg in detail['messages']):
            version = _digest([epoch, key, rev, detail.get('host')])
            if len(versions) >= 1024 and key not in versions:
                versions.pop(next(iter(versions)))
            versions[key] = rev, version, meta.get('unread_done'), meta.get('host_id'), detail.get('host')
            detail['version'] = version
        if slim:
            detail['messages'] = [_slim_message(msg) for msg in detail['messages']]
        return detail

    @app.get("/api/bootstrap")
    async def api_bootstrap(request: Request) -> dict[str, Any]:
        peer_ip, xff, xri = _extract_client_ip(request.headers, request.client.host if request.client else "")
        eff_ip = _effective_tailnet_ip(peer_ip, xff, xri)
        is_admin_tunnel = request.headers.get("x-tailai-admin-node") == "1"
        engines_task = asyncio.create_task(runner.inspect_engines_status(force=False))
        exits_task = asyncio.create_task(exit_router.list_exits_with_status(force_probe=False))
        if is_admin_tunnel:
            engines, exits = await asyncio.gather(engines_task, exits_task)
            peer_info = {"ip": "admin-tunnel", "node": "管理员专属节点", "user": "admin"}
        else:
            if eff_ip not in whois_snapshots:
                whois_snapshots[eff_ip] = Snapshot('whois', 300)
            peer_info = await whois_snapshots[eff_ip].get(lambda: dict(ip=eff_ip, node='', user=''), lambda: whois_cache.lookup(eff_ip))
            engines, exits = await asyncio.gather(engines_task, exits_task)
        threads, windows, version = threads_snapshot()
        cur_dots = getattr(app.state, "dots", None) or dots_mgr

        return {
            "app_info": _get_apk_info(),
            "context_windows": windows,
            "threads_version": version,
            "thread_history_enabled": db.get_setting('thread_history_enabled', True),
            "turn_controls": 1,
            "slash_capabilities": {"compact": True, "diff": True, "native": True, "discovery": True},
            "engines": engines,
            "engine_accounts": ea.registry(db),
            "gateway_bindings": gb.bindings(db),
            "custom_providers": list_custom_providers(db, include_secret=False),
            "glm_config": dict(get_glm_config(db), account=ea.active(db, "glm")),
            "kimi_config": dict(get_kimi_config(db), account=ea.active(db, "kimi")),
            "muse_config": inspect_muse_account_config(db, ea.active(db, "muse")),
            "dots_enabled": True,
            "dots_summary": (
                cur_dots.public_summary()
                if cur_dots is not None
                else {
                    "total": 0,
                    "enabled": 0,
                    "running": 0,
                    "needs_confirm": 0,
                    "notified_today": 0,
                    "silent_today": 0,
                }
            ),
            "exits": exits,
            "workspaces": _merged_workspaces(),
            "threads": threads,
            "pc_status": bridge_mgr.get_public_summary(),
            "pty_exit_id": exit_router.pty_exit_id,
            "peer": peer_info,
            "has_passcode": bool(db.get_setting("access_pass_hash", "")),
            "ui_prefs": _sanitize_ui_prefs(db.get_setting("ui_prefs") or {}),
        }

    @app.get("/api/ui-prefs")
    async def api_get_ui_prefs() -> dict[str, Any]:
        return {"ui_prefs": _sanitize_ui_prefs(db.get_setting("ui_prefs") or {})}

    @app.post("/api/ui-prefs")
    async def api_save_ui_prefs(request: Request) -> dict[str, Any]:
        body = await request.json()
        existing = _sanitize_ui_prefs(db.get_setting("ui_prefs") or {})
        patch = _sanitize_ui_prefs(body)
        existing.update(patch)
        db.set_setting("ui_prefs", existing)
        return {"ok": True, "ui_prefs": existing}

    @app.post("/api/exits/probe")
    async def api_probe_exits() -> dict[str, Any]:
        exits = await exit_router.list_exits_with_status(force_probe=True)
        return {"exits": exits, "pty_exit_id": exit_router.pty_exit_id}

    @app.post("/api/engines/refresh")
    async def api_refresh_engines() -> dict[str, Any]:
        engines = await runner.inspect_engines_status(force=True)
        return {
            "engines": engines,
            "engine_accounts": ea.registry(db),
            "gateway_bindings": gb.bindings(db),
            "custom_providers": list_custom_providers(db, include_secret=False),
            "glm_config": dict(get_glm_config(db), account=ea.active(db, "glm")),
            "kimi_config": dict(get_kimi_config(db), account=ea.active(db, "kimi")),
            "muse_config": inspect_muse_account_config(db, ea.active(db, "muse")),
        }

    def verified_account(engine, body):
        try:
            return ea.choose(db, engine, body.get('account', ea.DEFAULT))
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.get('/api/engine-accounts/{engine}')
    async def account_list(engine: str):
        try:
            return ea.accounts(db, engine)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.get('/api/engine-accounts/{engine}/quotas')
    async def account_quotas(engine: str, force: bool = False) -> dict[str, Any]:
        """按引擎并发查询其下所有已登记账号的独立配额与容量预测。"""
        try:
            group = ea.accounts(db, engine)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        accounts = await quota_inspector.inspect_engine_accounts(engine, force=force)
        return {
            "ok": True,
            "engine": engine,
            "active": group["active"],
            "items": group["items"],
            "accounts": accounts,
        }

    @app.get('/api/engine-accounts/{engine}/{account}/key-config')
    async def account_key_config(engine: str, account: str):
        if engine not in ('glm', 'kimi', 'muse'):
            raise HTTPException(400, '该引擎不使用内置 Key 配置')
        chosen = verified_account(engine, {'account': account})
        if engine == 'muse':
            # 读取隔离目录中的 Muse 本地授权状态，仅返回脱敏布尔与元数据，严禁返回明文密钥
            home = ea.home('muse', chosen, usage_core.HOME_DIR)
            auth = usage_core.inspect_muse_local_auth(home)
            return {
                'has_key': auth['auth_mode'] == 'api_key',
                'logged_in': auth['logged_in'],
                'auth_mode': auth['auth_mode'],
                'account_email': auth['account'],
                'plan': auth['plan'],
                'account': chosen,
            }
        with ea.bound(db, engine, chosen):
            return (get_glm_config if engine == 'glm' else get_kimi_config)(db)

    @app.post('/api/engine-accounts/{engine}/switch-next')
    async def account_switch_next(engine: str):
        # 需注册在通用 /{engine}/{action} 之前，避免被当作账号操作 action。
        result = cli_powertools.switch_next_available_account(db, engine)
        if result.get('switched'):
            runner.invalidate_auth_cache()
            _invalidate_quota_caches()
            runner.broadcast_global({'type': 'engine_account_changed', 'engine': engine, 'group': result.get('group')})
        return result

    @app.post('/api/cli-powertools/translate-thinking')
    async def api_translate_thinking(request: Request):
        try:
            body = await request.json()
        except ValueError as exc:
            raise HTTPException(400, '请求体不是合法 JSON') from exc
        text = str((body or {}).get('text') or '') if isinstance(body, dict) else ''
        proxy_url = exit_router.proxy_url_for('direct')
        return await cli_powertools.translate_thinking_text(text, proxy_url=proxy_url, db=db)

    @app.post('/api/engine-accounts/{engine}/{action}')
    async def account_action(engine: str, action: str, request: Request):
        body = await request.json()
        try:
            if not isinstance(body, dict):
                raise ValueError('账号请求无效')
            if action == 'add':
                group = ea.change(db, engine, name=body.get('name', ''))
            elif action == 'switch':
                group = ea.change(db, engine, activate=body.get('account'))
            elif action == 'rename':
                group = ea.change(db, engine, rename=(body.get('account'), body.get('name')))
            elif action == 'remove':
                group = ea.change(db, engine, remove=body.get('account') or '')
            else:
                raise ValueError('不支持的账号操作')
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        if action in ('switch', 'rename', 'remove'):
            runner.invalidate_auth_cache()
            _invalidate_quota_caches()
            runner.broadcast_global({'type': 'engine_account_changed', 'engine': engine, 'group': group})
        elif action == 'add':
            multi_account_quotas_cache.clear()
        if action in ('rename', 'remove'):
            return dict(group, gateway_bindings=gb.bindings(db))
        return group

    # --- GLM / Kimi / Muse 内置 API Key 配置接口 ---
    @app.post("/api/providers/glm-key")
    async def api_save_glm_key(request: Request) -> dict[str, Any]:
        body = await request.json()
        api_key = str(body.get("api_key") or "").strip()
        site = str(body.get("site") or "cn").strip()
        account = verified_account('glm', body)
        with ea.bound(db, 'glm', account):
            set_glm_config(db, api_key=api_key, site=site)
        runner.invalidate_auth_cache()
        _invalidate_quota_caches()
        engines = await runner.inspect_engines_status(force=True)
        return {"ok": True, "glm_config": dict(get_glm_config(db), account=ea.active(db, "glm")), "engines": engines}

    @app.post("/api/providers/kimi-key")
    async def api_save_kimi_key(request: Request) -> dict[str, Any]:
        body = await request.json()
        api_key = str(body.get("api_key") or "").strip()
        account = verified_account('kimi', body)
        with ea.bound(db, 'kimi', account):
            set_kimi_config(db, api_key=api_key)
        runner.invalidate_auth_cache()
        _invalidate_quota_caches()
        engines = await runner.inspect_engines_status(force=True)
        return {"ok": True, "kimi_config": dict(get_kimi_config(db), account=ea.active(db, "kimi")), "engines": engines}

    @app.post("/api/providers/muse-key")
    async def api_save_muse_key(request: Request) -> dict[str, Any]:
        """按隔离账号目录安全配置或归档清理 Muse API Key（全程禁止密钥进入命令行参数或日志）。"""
        try:
            body = await request.json()
        except ValueError as exc:
            raise HTTPException(400, "请输入有效 JSON") from exc
        if not isinstance(body, dict):
            raise HTTPException(400, "请求格式无效")
        raw_key = body.get("api_key")
        if raw_key is not None and not isinstance(raw_key, str):
            raise HTTPException(400, "Muse API Key 格式无效")
        raw_str = raw_key or ""
        if any(ord(ch) < 32 or ord(ch) == 127 for ch in raw_str):
            raise HTTPException(400, "Muse API Key 格式无效：严禁包含换行或控制字符")
        api_key = raw_str.strip()
        account = verified_account("muse", body)

        legacy_home = usage_core.HOME_DIR
        target_home = ea.home("muse", account, legacy_home)
        target_home.mkdir(parents=True, mode=0o700, exist_ok=True)
        try:
            os.chmod(target_home, 0o700)
        except OSError:
            pass

        if not api_key or api_key == "__CLEAR__":
            # 将现有授权文件移入回收站备份归档，避免误执行硬删除
            if HOME_DIR != ea._INIT_HOME_DIR:
                trash_base = Path(HOME_DIR) / ".engine-accounts-trash"
            elif _hub_config.HOME_DIR != ea._INIT_HOME_DIR:
                trash_base = Path(_hub_config.HOME_DIR) / ".engine-accounts-trash"
            else:
                trash_base = ea._trash_root()
            trash_dir = trash_base / "muse"
            for rel_parts in (
                (".config", "muse", "auth.json"),
                (".muse", "auth.json"),
                (".local", "share", "muse", "auth.json"),
            ):
                cand = target_home.joinpath(*rel_parts)
                if cand.is_file():
                    trash_dir.mkdir(parents=True, mode=0o700, exist_ok=True)
                    try:
                        os.chmod(trash_dir, 0o700)
                    except OSError:
                        pass
                    archived = trash_dir / f"{account}-{int(time.time() * 1000)}-{secrets.token_hex(4)}-auth.json"
                    shutil.move(str(cand), str(archived))
                    try:
                        os.chmod(archived, 0o600)
                    except OSError:
                        pass
        else:
            if len(api_key) > 4096 or not api_key.isprintable() or any(ch.isspace() for ch in api_key):
                raise HTTPException(400, "Muse API Key 格式无效：仅允许单行无空白可打印字符")
            sub_env = dict(os.environ, HOME=str(legacy_home))
            sub_env = ea.environment(sub_env, "muse", account)
            for env_key in ("XDG_CONFIG_HOME", "MUSE_AUTH_PATH", "MUSE_API_KEY", "META_API_KEY"):
                sub_env.pop(env_key, None)
            sub_env["HOME"] = str(target_home)
            sub_env["MUSE_NO_AUTO_UPDATE"] = "1"

            cli_saved = False
            muse_bin = Path("/usr/local/bin/muse")
            if muse_bin.is_file() and os.access(muse_bin, os.X_OK):
                proc = None
                try:
                    proc = await asyncio.create_subprocess_exec(
                        str(muse_bin),
                        "auth",
                        "set",
                        "--api-key-stdin",
                        stdin=asyncio.subprocess.PIPE,
                        stdout=asyncio.subprocess.DEVNULL,
                        stderr=asyncio.subprocess.DEVNULL,
                        env=sub_env,
                    )
                    await asyncio.wait_for(
                        proc.communicate((api_key + "\n").encode("utf-8")),
                        timeout=8.0,
                    )
                    if proc.returncode == 0 and usage_core.inspect_muse_local_auth(target_home).get("logged_in"):
                        cli_saved = True
                except Exception:
                    if proc is not None and proc.returncode is None:
                        try:
                            proc.kill()
                            await proc.wait()
                        except Exception:
                            pass
                    cli_saved = False

            if not cli_saved:
                # 若无网络或启动器尚未拉起，按 Muse 标准结构以 0600 权限原子落盘
                auth_dir = target_home / ".config" / "muse"
                auth_dir.mkdir(parents=True, mode=0o700, exist_ok=True)
                try:
                    os.chmod(auth_dir, 0o700)
                except OSError:
                    pass
                auth_file = auth_dir / "auth.json"
                payload_bytes = (
                    json.dumps(
                        {"providers": {"meta": {"mechanism": "api_key", "api_key": api_key}}},
                        ensure_ascii=False,
                        indent=2,
                    )
                    + "\n"
                ).encode("utf-8")
                tmp_file = auth_dir / f".auth.json.tmp.{secrets.token_hex(6)}"
                fd = os.open(str(tmp_file), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
                try:
                    os.write(fd, payload_bytes)
                finally:
                    os.close(fd)
                os.replace(str(tmp_file), str(auth_file))
                os.chmod(auth_file, 0o600)

        runner.invalidate_auth_cache()
        _invalidate_quota_caches()
        engines = await runner.inspect_engines_status(force=True)
        return {
            "ok": True,
            "account": account,
            "muse_auth": usage_core.inspect_muse_local_auth(target_home),
            "muse_config": inspect_muse_account_config(db, ea.active(db, "muse")),
            "engines": engines,
        }

    # --- Multi-Channel Custom URL + Key CRUD & Auto Model Fetch ---
    @app.get("/api/custom-providers")
    async def api_list_custom_providers() -> dict[str, Any]:
        return {"custom_providers": await asyncio.to_thread(list_custom_providers, db, include_budget=True)}

    @app.post("/api/providers/openai-official")
    async def api_configure_official(request: Request) -> dict[str, Any]:
        body = await request.json()
        if not isinstance(body, dict) or set(body) - {"api_key", "default_exit", *BUDGET_FIELDS}:
            raise HTTPException(status_code=400, detail="官方 API 地址和协议固定，不接受自定义参数")
        try:
            await configure_official(db, exit_router, str(body.get("api_key") or ""),
                                     str(body.get("default_exit") or "direct"),
                                     **{key: body[key] for key in BUDGET_FIELDS if key in body})
            try:
                gb.sync_accounts(db, get_custom_provider(db, OFFICIAL_ID, include_secret=False))
            finally:
                await codex_server.close_codex_pool()
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        usage_gateways.invalidate()
        quota_inspector.invalidate_cache()
        runner.invalidate_auth_cache()
        return {"ok": True, "custom_providers": list_custom_providers(db, include_budget=True),
                "engines": await runner.inspect_engines_status(force=True), "gateway_bindings": gb.bindings(db)}

    @app.post("/api/custom-providers/fetch-models")
    async def api_fetch_custom_models(request: Request) -> dict[str, Any]:
        body = await request.json()
        base_url = str(body.get("base_url") or "").strip()
        api_key = str(body.get("api_key") or "").strip()
        provider_id = str(body.get("provider_id") or "").strip()
        if provider_id in (OFFICIAL_ID, OFFICIAL_ID.removeprefix("custom_")):
            raise HTTPException(status_code=400, detail="请使用 OpenAI 官方 API 专用入口")
        exit_id = str(body.get("default_exit") or "direct").strip()

        if not api_key and provider_id:
            existing = get_custom_provider(db, provider_id, include_secret=True)
            if existing:
                api_key = existing.get("api_key", "")
                if not base_url:
                    base_url = existing.get("base_url", "")

        try:
            check_gateway_destination(db, provider_id, base_url)
            models = await fetch_remote_models(
                base_url=base_url,
                api_key=api_key,
                exit_router=exit_router,
                exit_id=exit_id,
            )
            # If refreshing an already-saved provider, persist updated model list immediately
            if provider_id:
                existing = get_custom_provider(db, provider_id, include_secret=True)
                if existing:
                    saved = upsert_custom_provider(
                        db=db,
                        provider_id=provider_id,
                        name=existing["name"],
                        base_url=base_url or existing["base_url"],
                        api_key=api_key,
                        protocol=existing["protocol"],
                        default_exit=exit_id or existing["default_exit"],
                        models=models,
                        default_model=existing.get("default_model") if existing.get("default_model") in models else (models[0] if models else ""),
                    )
                    try:
                        gb.sync_accounts(db, saved)
                    finally:
                        await codex_server.close_codex_pool()
                    usage_gateways.invalidate()
                    quota_inspector.invalidate_cache()
                    runner.invalidate_auth_cache()
            engines = await runner.inspect_engines_status(force=True) if provider_id else None
            return {"ok": True, "models": models, "count": len(models), "engines": engines,
                    "gateway_bindings": gb.bindings(db)}
        except ValueError as ve:
            raise HTTPException(status_code=400, detail=str(ve)) from ve
        except Exception as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

    @app.post("/api/custom-providers")
    async def api_save_custom_provider(request: Request) -> dict[str, Any]:
        body = await request.json()
        name = str(body.get("name") or "").strip()
        base_url = str(body.get("base_url") or "").strip()
        api_key = str(body.get("api_key") or "").strip()
        protocol = str(body.get("protocol") or "openai").strip()
        default_exit = str(body.get("default_exit") or "direct").strip()
        provider_id = str(body.get("id") or "").strip()
        if provider_id in (OFFICIAL_ID, OFFICIAL_ID.removeprefix("custom_")):
            raise HTTPException(status_code=400, detail="请使用 OpenAI 官方 API 专用入口")
        default_model = str(body.get("default_model") or "").strip()
        models_in = body.get("models")

        eff_key = api_key
        if not eff_key and provider_id:
            prev = get_custom_provider(db, provider_id, include_secret=True)
            if prev:
                eff_key = prev.get("api_key", "")

        try:
            check_gateway_destination(db, provider_id, base_url)
            if provider_id:
                normalized_id = 'custom_' + provider_id.removeprefix('custom_')
                for bound_engine, _, _ in gb.find_bindings_for_provider(db, normalized_id):
                    gb.validate_protocol(bound_engine, 'openai-responses' if protocol == 'codex' else protocol)
            models_list: list[str] | None = None
            if isinstance(models_in, list) and models_in:
                models_list = [str(m).strip() for m in models_in if str(m).strip()]
            elif eff_key and base_url:
                try:
                    models_list = await fetch_remote_models(
                        base_url=base_url,
                        api_key=eff_key,
                        exit_router=exit_router,
                        exit_id=default_exit,
                    )
                except Exception:
                    models_list = []

            saved = upsert_custom_provider(
                db=db,
                name=name,
                base_url=base_url,
                api_key=api_key,
                protocol=protocol,
                default_exit=default_exit,
                cost_multiplier=body.get("cost_multiplier"),
                models=models_list,
                default_model=default_model,
                provider_id=provider_id,
                **{key: body[key] for key in BUDGET_FIELDS if key in body},
            )
            try:
                if provider_id:
                    gb.sync_accounts(db, saved)
            finally:
                await codex_server.close_codex_pool()
            usage_gateways.invalidate()
            quota_inspector.invalidate_cache()
            runner.invalidate_auth_cache()
            engines = await runner.inspect_engines_status(force=True)
            return {
                "ok": True,
                "provider": saved,
                "gateway_bindings": gb.bindings(db),
                "custom_providers": list_custom_providers(db, include_budget=True),
                "engines": engines,
            }
        except ValueError as ve:
            raise HTTPException(status_code=400, detail=str(ve)) from ve

    @app.post("/api/custom-providers/{provider_id}/budget")
    async def api_save_provider_budget(provider_id: str, request: Request) -> dict[str, Any]:
        body = await request.json()
        if not isinstance(body, dict) or set(body) - set(BUDGET_FIELDS):
            raise HTTPException(status_code=400, detail="仅接受每日和累计费用限额")
        try:
            if not set_provider_budget(db, provider_id, **body):
                raise HTTPException(status_code=404, detail="API 渠道不存在或尚未配置")
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        await codex_server.close_codex_pool()
        usage_gateways.invalidate()
        quota_inspector.invalidate_cache()
        providers = await asyncio.to_thread(list_custom_providers, db, include_budget=True)
        return {"ok": True, "custom_providers": providers,
                "budget": next((p['budget'] for p in providers if p['id'] == provider_id), None)}

    @app.delete("/api/custom-providers/{provider_id}")
    async def api_delete_custom_provider(provider_id: str) -> dict[str, Any]:
        try:
            affected = gb.unbind_provider(db, provider_id)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        deleted = delete_custom_provider(db, provider_id)
        await codex_server.close_codex_pool()
        usage_gateways.invalidate()
        quota_inspector.invalidate_cache()
        runner.invalidate_auth_cache()
        for engine in affected:
            runner.broadcast_global(dict(type='engine_account_changed', engine=engine, group=ea.accounts(db, engine)))
        engines = await runner.inspect_engines_status(force=True)
        return {
            "ok": deleted,
            "custom_providers": list_custom_providers(db, include_secret=False),
            "engine_accounts": ea.registry(db),
            "gateway_bindings": gb.bindings(db),
            "engines": engines,
        }

    @app.post("/api/pty/exit")
    async def api_set_pty_exit(request: Request) -> dict[str, Any]:
        body = await request.json()
        eid = str(body.get("exit_id") or "direct").strip()
        if eid == "auto" or eid not in DEFAULT_EXITS:
            eid = "direct"
        exit_router.pty_exit_id = eid
        probe = await exit_router.probe_exit(eid, force=False)
        return {"ok": True, "pty_exit_id": eid, "probe": probe}

    async def _workbench_call(func, *args):
        try:
            return await asyncio.to_thread(func, *args)
        except (OSError, ValueError) as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.get('/api/rules')
    async def api_rules(workspace_dir: str = ''):
        return await _workbench_call(workbench.inspect_rules_bundle, workspace_dir, _registered_workspaces())

    @app.post('/api/rules')
    async def api_save_rules(body: RulesUpdate):
        return await _workbench_call(workbench.save_rules_content, body.scope, body.content, body.workspace_dir,
                                     _registered_workspaces(), body.workspace_mode)

    @app.get('/api/workspaces/files')
    async def api_workspace_files(workspace_dir: str = '', q: str = '', limit: int = 40):
        try:
            return {'files': await workbench.search_workspace_files(workspace_dir, _registered_workspaces(), q, limit)}
        except (OSError, ValueError) as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.get('/api/workspaces/git-diff')
    async def api_workspace_git(workspace_dir: str = '', file: str = ''):
        return await _workbench_call(workbench.inspect_workspace_git, workspace_dir, _registered_workspaces(), file)

    @app.post('/api/workspaces/worktree')
    async def api_workspace_worktree(body: WorktreeCreate):
        info = await _workbench_call(workbench.create_git_worktree, body.workspace_dir, _registered_workspaces(), body.label)
        if body.register_workspace:
            item = dict(id='wt_' + info['branch'].split('-')[-1], name=info['name'], path=info['worktree_path'], description='Git 工作树')
            db.set_setting('custom_workspaces', [*(db.get_setting('custom_workspaces') or []), item])
            workspace_git_cache.pop(item['path'], None)
        return dict(info, workspaces=_merged_workspaces())

    @app.get('/api/subagents/harnesses')
    async def api_subagents():
        from .subagent_harness import list_available_harnesses
        return {'harnesses': await _workbench_call(list_available_harnesses, db)}

    @app.post("/api/workspaces")
    async def api_add_workspace(request: Request) -> dict[str, Any]:
        body = await request.json()
        raw_path = str(body.get("path") or "").strip()
        name = str(body.get("name") or "").strip()
        if not raw_path:
            raise HTTPException(status_code=400, detail="请输入文件夹名称或服务器绝对路径")
        if raw_path.startswith("/"):
            p = Path(raw_path).resolve()
        else:
            # 允许直接输入文件夹名，在默认 workspaces 根目录下自动创建独立项目空间
            clean_rel = raw_path.strip("/\\").replace("..", "").strip()
            if not clean_rel or "/" in clean_rel or "\\" in clean_rel:
                raise HTTPException(status_code=400, detail="文件夹名称不合法，或请输入以 / 开头的绝对路径")
            p = (WORKSPACES_ROOT / clean_rel).resolve()
            if not p.is_relative_to(WORKSPACES_ROOT.resolve()):
                raise HTTPException(status_code=400, detail="路径越界")
        ensure_workspace(p)
        workspace_git_cache.pop(str(p), None)
        for dw in DEFAULT_WORKSPACES:
            if Path(dw["path"]).resolve() == p:
                return {"workspaces": _merged_workspaces(), "added": dw}
        custom = db.get_setting("custom_workspaces") or []
        item = {
            "id": f"ws_{int(time.time())}",
            "name": name or p.name or str(p),
            "path": str(p),
            "description": "自定义工作目录",
        }
        custom = [x for x in custom if isinstance(x, dict) and x.get("path") != str(p)]
        custom.append(item)
        db.set_setting("custom_workspaces", custom)
        return {"workspaces": _merged_workspaces(), "added": item}

    def require_thread_history():
        if not db.get_setting('thread_history_enabled', True):
            raise HTTPException(404, '云端历史功能未启用')

    @app.post('/api/history/resolve')
    async def resolve_history(request: Request, response: Response):
        require_thread_history()
        response.headers['Cache-Control'] = 'private, no-store'
        try:
            body = await request.json()
        except ValueError:
            raise HTTPException(400, '请输入有效 JSON')
        return await asyncio.to_thread(thread_history.resolve, db, body.get('ids') if isinstance(body, dict) else None)

    @app.get('/api/history/search')
    async def search_thread_history(q: str, response: Response):
        require_thread_history()
        response.headers['Cache-Control'] = 'private, no-store'
        return await asyncio.to_thread(thread_history.search, db, q)

    @app.get('/api/threads/{thread_id}/reference')
    async def preview_thread_reference(thread_id: str, response: Response, before: int | None = None):
        response.headers['Cache-Control'] = 'private, no-store'
        if before is not None and not 0 < before < 2**63:
            raise HTTPException(400, '分页编号无效')
        return await asyncio.to_thread(thread_history.preview, db, thread_id, before)

    @app.get('/api/inbox')
    async def api_inbox(limit: int = 120):
        return await asyncio.to_thread(inbox_core.build_inbox_summary, db, runner, max(1, limit))

    @app.post('/api/inbox/ack')
    async def api_inbox_ack(body: dict):
        items = body.get('items', [body])
        if not isinstance(items, list) or any(not isinstance(item, dict) or not isinstance(item.get('thread_id'), str)
                or type(item.get('message_id')) is not int for item in items) or type(body.get('mark_read', False)) is not bool:
            raise HTTPException(422, '请提供会话和消息编号')
        await asyncio.to_thread(db.ack_inbox, {item['thread_id']: item['message_id'] for item in items}, body.get('mark_read', False))
        snapshots.clear()
        runner.broadcast_global({'type': 'inbox_updated'})
        summary = await asyncio.to_thread(inbox_core.build_inbox_summary, db, runner, 0)
        return {'ok': True, 'counts': summary['counts'], 'acks': summary['acks']}

    # --- 常驻主动任务 Dots 全套 REST 路由 ---
    def _require_dots() -> Any:
        """获取或惰性初始化常驻主动任务管理器并挂载至 app.state.dots。"""
        nonlocal dots_mgr
        current = getattr(app.state, "dots", None) or dots_mgr
        if current is not None:
            return current
        try:
            from .proactive_dots import ProactiveDotsManager
            dots_mgr = ProactiveDotsManager(db=db, runner=runner)
            app.state.dots = dots_mgr
            control.dots = dots_mgr
            return dots_mgr
        except Exception as exc:
            raise HTTPException(503, f"常驻主动任务模块暂不可用: {exc}") from exc

    @app.get("/api/dots")
    async def api_dots_list() -> dict[str, Any]:
        d = _require_dots()
        return {"ok": True, "tasks": d.list_tasks(), "summary": d.public_summary()}

    @app.post("/api/dots")
    async def api_dots_create(request: Request) -> dict[str, Any]:
        d = _require_dots()
        try:
            body = await request.json()
        except ValueError as exc:
            raise HTTPException(400, "请输入有效 JSON") from exc
        if not isinstance(body, dict):
            raise HTTPException(400, "常驻任务参数必须为对象")
        try:
            task = d.create_task(body)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        summary = d.public_summary()
        runner.broadcast_global({"type": "dots_updated", "summary": summary, "task_id": task.get("id")})
        return {"ok": True, "task": task, "summary": summary}

    @app.put("/api/dots/{task_id}")
    @app.patch("/api/dots/{task_id}")
    async def api_dots_update(task_id: str, request: Request) -> dict[str, Any]:
        d = _require_dots()
        try:
            body = await request.json()
        except ValueError as exc:
            raise HTTPException(400, "请输入有效 JSON") from exc
        if not isinstance(body, dict):
            raise HTTPException(400, "常驻任务参数必须为对象")
        try:
            task = d.update_task(task_id, body)
        except KeyError as exc:
            raise HTTPException(404, str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        summary = d.public_summary()
        runner.broadcast_global({"type": "dots_updated", "summary": summary, "task_id": task_id})
        return {"ok": True, "task": task, "summary": summary}

    @app.delete("/api/dots/{task_id}")
    async def api_dots_delete(task_id: str) -> dict[str, Any]:
        d = _require_dots()
        ok = d.delete_task(task_id)
        if not ok:
            raise HTTPException(404, "常驻任务不存在")
        summary = d.public_summary()
        runner.broadcast_global({"type": "dots_updated", "summary": summary, "task_id": task_id})
        return {"ok": True, "summary": summary}

    @app.post("/api/dots/{task_id}/run-now")
    async def api_dots_run_now(task_id: str) -> dict[str, Any]:
        d = _require_dots()
        try:
            res = await d.trigger_task_now(task_id)
        except KeyError as exc:
            raise HTTPException(404, str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(409, str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        summary = d.public_summary()
        runner.broadcast_global({"type": "dots_updated", "summary": summary, "task_id": task_id})
        return dict(res, summary=summary)

    @app.get("/api/dots/{task_id}/runs")
    async def api_dots_runs(task_id: str, limit: int = 20) -> dict[str, Any]:
        d = _require_dots()
        if not d.get_task(task_id):
            raise HTTPException(404, "常驻任务不存在")
        safe_limit = max(1, min(200, int(limit)))
        return {"ok": True, "task_id": task_id, "runs": d.list_runs(task_id, limit=safe_limit)}

    @app.get("/api/threads")
    async def api_list_threads() -> dict[str, Any]:
        threads = threads_snapshot()[0]
        return {"threads": threads}

    @app.post("/api/threads")
    async def api_create_thread(request: Request) -> dict[str, Any]:
        body = await request.json()
        engine = str(body.get('preferred_engine') or body.get('engine') or 'agy').strip()
        _reject_custom_main_engine(engine)
        t = db.create_thread(
            title=str(body.get("title") or "新对话"),
            workspace_dir=body.get("workspace_dir"),
            preferred_engine=engine,
            preferred_model=str(body.get("preferred_model") or ""),
            preferred_effort=str(body.get("preferred_effort") or ""),
            preferred_exit=str(body.get("preferred_exit") or "auto"),
            permission_mode=_permission_mode(body.get("permission_mode")),
        )
        return {"thread": _enrich_thread(runner, t), "messages": []}

    @app.post('/api/threads/{thread_id}/messages/{msg_id}/fork')
    async def fork_conversation(thread_id: str, msg_id: int):
        try:
            thread = _enrich_thread(runner, db.fork_thread(thread_id, msg_id))
        except LookupError as exc:
            raise HTTPException(404, str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from exc
        runner.broadcast_global(dict(type='thread_state', thread=thread))
        return dict(thread=thread)

    @app.get('/api/threads/{thread_id}/usage')
    async def thread_usage(thread_id: str):
        if not db.get_thread(thread_id):
            raise HTTPException(404, '对话不存在')
        return db.thread_reported_usage(thread_id)

    @app.get('/api/slash-commands')
    async def slash_catalog(engine: str, workspace_dir: str = ''):
        if engine not in ENGINE_SPECS and not (engine.startswith('custom_') and get_custom_provider(db,engine)):
            raise HTTPException(400,'未知引擎')
        try:
            workspace = workbench.resolve_allowed_workspace(workspace_dir, _registered_workspaces())
        except (ValueError, RuntimeError, OSError) as exc:
            raise HTTPException(400,'工作区路径无效') from exc
        return await asyncio.to_thread(slash_commands.catalog, slash_commands.scope(db, engine, workspace))

    @app.post('/api/threads/{thread_id}/compact')
    async def compact_thread(thread_id: str, body: dict | None = Body(default=None)):
        options = body or {}
        for key, kind in [('engine',str), ('instructions',str), ('fallback_web',bool)]:
            if key in options and not isinstance(options[key],kind):
                raise HTTPException(422, f'{key} 类型无效')
        thread = db.get_thread(thread_id)
        _reject_custom_main_engine((options.get('engine') or (thread or {}).get('last_engine') or (thread or {}).get('preferred_engine') or '').strip())
        return await slash_commands.compact(db, runner, thread_id, options)

    @app.get("/api/threads/{thread_id}")
    async def api_get_thread(thread_id: str, response: Response, peek: int = 0, known_version: str = '', page: int = 0, before: int | None = None, slim: str = '') -> dict[str, Any]:
        detail = cached_detail('thread', thread_id, page, before, slim == '1', known_version, peek)
        if not detail:
            raise HTTPException(status_code=404, detail="对话不存在")
        if 'version' not in detail:
            response.headers['X-TailAI-Live-Stamp'] = live_detail_stamp(thread_id, page, before, slim == '1', detail['compaction_status'])
        return detail

    @app.get('/api/threads/{thread_id}/cli-diagnostics')
    async def api_thread_cli_diagnostics(thread_id: str, anomaly: str = ''):
        if not db.get_thread(thread_id):
            raise HTTPException(404, '对话不存在')
        result = cli_powertools.inspect_cli_session_diagnostics(db, thread_id=thread_id)
        if anomaly:
            result['matching_steps'] = [step for step in result.get('steps', []) if anomaly in step.get('anomalies', [])]
        return result

    @app.get('/api/threads/{thread_id}/messages/{message_id}/subagents')
    async def api_message_subagents(thread_id: str, message_id: int):
        if not db.message_exists(thread_id, message_id):
            raise HTTPException(404, '消息不存在')
        return dict(ok=True, runs=db.list_subagent_runs_for_message(thread_id, message_id))

    @app.get('/api/subagents/runs/{run_id}')
    async def api_subagent_run(run_id: str):
        run = db.get_subagent_run(run_id)
        if run is None:
            raise HTTPException(404, '子对话不存在')
        return dict(ok=True, run=run)

    @app.get('/api/subagents/runs/{run_id}/diff')
    async def api_subagent_run_diff(run_id: str, path: str = ''):
        run = db.get_subagent_run(run_id)
        if run is None:
            raise HTTPException(404, '子对话不存在')
        changes = run.get('file_changes') or []
        if changes:
            from . import subagent_snapshot
            diff_text = subagent_snapshot.inspect_run_change(changes, path)
        else:
            diff_text = run.get('diff_excerpt') or ''
        return dict(ok=True, run_id=run_id, path=path, diff=diff_text)

    @app.post('/api/subagents/runs/{run_id}/revert-file')
    async def api_subagent_revert_file(run_id: str, body: dict = Body(...)):
        path = str(body.get('path') or '').strip()
        if not path:
            raise HTTPException(422, '文件路径不能为空')
        internal_run = db.get_subagent_run(run_id, include_internal=True)
        if internal_run is None:
            raise HTTPException(404, '子对话不存在')
        if internal_run.get('status') == 'running':
            raise HTTPException(409, '子代理仍在执行中，请等待结束后再回滚文件')
        from . import subagent_snapshot
        workspace = internal_run['workspace_dir']
        item = next((item for item in internal_run.get('file_changes') or [] if item.get('path') == path), None)
        if item is None:
            raise HTTPException(404, '未找到该文件的本轮变更记录')
        lock_root = subagent_snapshot.default_storage_root('subagent_locks', db, workspace)

        def revert_locked():
            if subagent_snapshot.is_workspace_write_locked(workspace, lock_root, target_paths=[path]):
                raise ValueError('当前文件有写任务正在执行，暂不可回滚')
            # 检查后仍须持有目标文件的锁，避免新写任务在回滚前抢入。
            with subagent_snapshot.acquire_workspace_write_lock(workspace, run_id, lock_root, allowed_paths=[path]):
                return subagent_snapshot.revert_single_file(workspace, item)

        try:
            res = await asyncio.to_thread(revert_locked)
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from exc
        if not res.get('ok'):
            raise HTTPException(409, res.get('error') or res.get('message') or '单文件回滚失败')
        updated = db.mark_subagent_file_reverted(run_id, path)
        return dict(ok=True, result=res, run=updated)

    @app.get('/api/threads/{thread_id}/messages/{message_id}/trace')
    async def api_thread_trace(thread_id: str, message_id: int):
        trace = db.message_trace(thread_id, message_id)
        if trace is None:
            raise HTTPException(404, '消息不存在')
        if not trace['subagent_runs']:
            trace.pop('subagent_runs')
        return dict(ok=True, **trace)

    @app.post('/api/threads/{thread_id}/read')
    async def api_read_thread(thread_id: str):
        thread = db.mark_thread_read(thread_id)
        if not thread:
            raise HTTPException(404, '对话不存在')
        runner.broadcast_global(dict(type='thread_read', thread_id=thread_id))
        return dict(ok=True, thread=_enrich_thread(runner, thread))

    @app.patch("/api/threads/{thread_id}")
    async def api_patch_thread(thread_id: str, request: Request) -> dict[str, Any]:
        body = await request.json()
        if 'pinned' in body and body['pinned'] not in (0, 1):
            raise HTTPException(400, 'pinned 必须为 0 或 1')
        _reject_custom_main_engine(str(body.get('preferred_engine') or '').strip())
        updated = db.update_thread(
            thread_id,
            title=body.get("title"),
            workspace_dir=body.get("workspace_dir"),
            preferred_engine=body.get("preferred_engine"),
            preferred_model=body.get("preferred_model"),
            preferred_effort=body.get("preferred_effort"),
            preferred_exit=body.get("preferred_exit"),
            permission_mode=_permission_mode(body["permission_mode"]) if "permission_mode" in body else None,
            pinned=body.get("pinned"),
        )
        if not updated:
            raise HTTPException(status_code=404, detail="对话不存在")
        return {"thread": _enrich_thread(runner, updated)}

    @app.delete("/api/threads/{thread_id}")
    async def api_delete_thread(thread_id: str) -> dict[str, Any]:
        if hasattr(runner, 'clear_queued_turns'):
            runner.clear_queued_turns(thread_id, cleanup_files=True)
        if runner.is_running(thread_id):
            await runner.stop_turn(thread_id)
        ok = db.delete_thread(thread_id)
        return {"ok": ok}

    @app.post("/api/threads/{thread_id}/messages")
    @app.post("/api/threads/{thread_id}/send-with-files")
    @app.post("/api/threads/{thread_id}/send")
    async def api_send_message(thread_id: str, request: Request) -> dict[str, Any]:
        importing = request.url.path.endswith("/send-with-files")
        body = await read_attachment_request(request) if importing else await request.json()
        if 'native_slash' in body and not isinstance(body['native_slash'],bool):
            raise HTTPException(422,'native_slash 应为布尔值')
        mode = str(body.get('mode') or '').strip().lower()
        if mode not in ('', 'start', 'queue', 'steer'):
            raise HTTPException(400, f'不支持的发送模式: {mode}')
        text = str(body.get("text") or "").strip()
        if 'thread_reference' in body:
            text = await asyncio.to_thread(thread_history.attach_reference, db, text, body['thread_reference'])
        if not text and not importing:
            raise HTTPException(status_code=400, detail="消息内容不能为空")
        engine = str(body.get("engine") or "agy").strip()
        _reject_custom_main_engine(engine)
        if engine not in ENGINE_SPECS:
            raise HTTPException(status_code=400, detail=f"不支持的引擎: {engine}")
        model = str(body.get("model") or "").strip()
        effort = str(body.get("effort") or "").strip()
        exit_choice = str(body.get("exit_id") or "auto").strip()
        permission_mode = _permission_mode(body.get("permission_mode"))
        workspace_dir = body.get("workspace_dir")

        new_thread = thread_id == 'new'
        if mode == 'steer' and new_thread:
            raise HTTPException(409, '没有可追加的当前轮')
        if new_thread:
            thread_id = db.create_thread(workspace_dir=workspace_dir, preferred_engine=engine, preferred_model=model,
                                         preferred_effort=effort, preferred_exit=exit_choice, permission_mode=permission_mode)['id']
        folder = None
        attachments = []
        if importing:
            thread = db.get_thread(thread_id)
            if not thread:
                raise HTTPException(404, '会话不存在')
            if mode in ('', 'start') and runner.is_running(thread_id):
                raise HTTPException(409, '当前会话正在运行')
            ws = Path(thread['workspace_dir'] if mode == 'steer' else workspace_dir or thread['workspace_dir'])
            ensure_workspace(ws)
            try:
                folder, attachments = await asyncio.to_thread(save_attachments, ws, body.get('attachments'))
            except Exception:
                if new_thread:
                    db.delete_thread(thread_id)
                raise
            text = text or '请查看附件。'
            if mode in ('', 'start'):
                paths = ['.tailai_uploads/' + item['rel_path'] for item in attachments]
                text += '\n\n本轮附件（相对于当前工作区）：\n' + '\n'.join(paths)
            else:
                workspace_dir = str(ws)
        try:
            options = dict(
                **({'native_slash': True} if body.get('native_slash') else {}),
                thread_id=thread_id,
                user_text=text,
                **_subagent_options(body),
                attachments=attachments,
                engine=engine,
                model=model,
                effort=effort,
                exit_choice=exit_choice,
                permission_mode=permission_mode,
                workspace_dir=workspace_dir,
            )
            if mode == 'queue':
                started = await runner.enqueue_turn(**options, attachment_folders=[str(folder)] if folder else [])
            elif mode == 'steer':
                started = runner.steer_turn(thread_id, body.get('turn_id'), body.get('request_id'), text, attachments)
            else:
                started = await runner.start_turn(**options)
            if mode != 'steer' or attachments == started['instruction']['attachments']:
                folder = None
            return started
        except ValueError as ve:
            raise HTTPException(status_code=400, detail=str(ve)) from ve
        except RuntimeError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc

        finally:
            if folder is not None:
                shutil.rmtree(folder, ignore_errors=True)

    def require_thread(thread_id):
        thread = db.get_thread(thread_id)
        if not thread:
            raise HTTPException(404, '会话不存在')
        return thread

    @app.get('/api/threads/{thread_id}/messages/{mid}/instructions/{key}')
    async def instruction_receipt(thread_id: str, mid: int, key: str):
        return dict(instruction=db.instruction_receipt(thread_id, mid, key))

    @app.delete('/api/threads/{thread_id}/queue/{queue_id}')
    async def remove_queued(thread_id: str, queue_id: str):
        thread = require_thread(thread_id)
        removed = runner.remove_queued_turn(thread_id, queue_id, cleanup_files=True)
        if removed is None:
            raise HTTPException(404, '排队消息不存在')
        return dict(ok=True, removed=removed, queued_turns=runner.list_queued_turns(thread_id), thread=_enrich_thread(runner, thread))

    @app.delete('/api/threads/{thread_id}/queue')
    async def clear_queued(thread_id: str):
        thread = require_thread(thread_id)
        cleared = runner.clear_queued_turns(thread_id, cleanup_files=True)
        return dict(ok=True, cleared=cleared, queued_turns=[], thread=_enrich_thread(runner, thread))

    @app.post('/api/threads/{thread_id}/queue/{queue_id}/promote')
    async def promote_queued(thread_id: str, queue_id: str, body: dict | None = None):
        require_thread(thread_id)
        try:
            return await runner.promote_queued_turn(thread_id, queue_id, mode='start')
        except KeyError as exc:
            raise HTTPException(404, exc.args[0]) from exc
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(409, str(exc)) from exc

    @app.get('/api/threads/{thread_id}/uploads/{rel_path:path}')
    async def preview(thread_id: str, rel_path: str):
        thread = db.get_thread(thread_id)
        if not thread:
            raise HTTPException(404, '会话不存在')
        path = upload_path(Path(thread['workspace_dir']), rel_path)
        return FileResponse(path, headers={'Cache-Control': 'private, max-age=86400',
                                           'Content-Security-Policy': "sandbox; default-src 'none'"})

    @app.post('/api/threads/{thread_id}/messages/{msg_id}/regenerate')
    @app.post('/api/threads/{thread_id}/messages/{msg_id}/edit')
    async def replay_message(thread_id: str, msg_id: int, request: Request):
        body = await request.json() if await request.body() else {}
        editing = request.url.path.endswith('/edit')
        restore_requested = body.get('restore_workspace', False)
        if type(restore_requested) is not bool or (restore_requested and not editing):
            raise HTTPException(400, 'restore_workspace 仅支持在编辑时传入布尔值')
        thread = db.get_thread(thread_id)
        history = db.list_messages(thread_id)
        target = next((msg for msg in history if msg['id'] == msg_id), None)
        if not thread or not target:
            raise HTTPException(404, '消息不存在')
        user = next((msg for msg in reversed(history) if msg['id'] <= msg_id and msg['role'] == 'user'), None)
        if not user or (editing and user != target):
            raise HTTPException(400, '目标不是用户消息')
        text = body.get('content') if editing else user['content']
        if not isinstance(text, str) or not text.strip():
            raise HTTPException(400, '消息不能为空')
        engine = str(body.get('engine') or target['engine'] or thread['preferred_engine']).strip()
        _reject_custom_main_engine(engine)
        if engine not in ENGINE_SPECS:
            raise HTTPException(400, '引擎不存在')
        if runner.is_running(thread_id):
            suppressed = getattr(runner, '_suppress_auto_dequeue', set())
            if thread_id in suppressed:
                raise HTTPException(409, '会话正在切换轮次')
            suppressed.add(thread_id)
            try:
                await runner.stop_and_wait(thread_id)
            finally:
                suppressed.discard(thread_id)
        if runner.is_running(thread_id):
            raise HTTPException(409, '会话正在运行')
        from .workspace_checkpoint import result
        restoration = db.restore_workspace(thread_id, user['id']) if restore_requested else result()
        db.truncate_messages(thread_id, user['id'] if editing else user['id'] + 1)
        started = await runner.start_turn(thread_id, text, engine, model=body.get('model', target['model']),
                                       effort=body.get('effort', target['effort']), exit_choice=thread['preferred_exit'],
                                       permission_mode=_permission_mode(body.get('permission_mode', thread['permission_mode'])),
                                       **_subagent_options(body), attachments=user['attachments'],
                                       reuse_user=None if editing else user)
        return {**started, **restoration} if editing else started

    @app.post("/api/threads/{thread_id}/stop")
    async def api_stop_turn(thread_id: str, body: dict | None = None) -> dict[str, Any]:
        if body and body.get('turn_id') is not None and runner.enrich_thread_state({'id': thread_id})['active_turn_id'] != body['turn_id']:
            raise HTTPException(409, '目标轮次已结束；没有停止其他轮次')
        stopped = await runner.stop_turn(thread_id)
        return {"ok": True, "stopped": stopped}

    async def _authorize_socket(websocket):
        peer_ip = websocket.client.host if websocket.client else ""
        peer_ip, xff, xri = _extract_client_ip(websocket.headers, peer_ip)
        if not is_tailnet_request_allowed(peer_ip, xff, xri) or not _is_unlocked(websocket):
            await websocket.close(code=4403)
            return False

        return True

    async def _stream_queue(websocket, q):
        async def _recv_loop() -> None:
            while True:
                msg = await websocket.receive_text()
                if msg == "ping":
                    await websocket.send_json({"type": "pong"})

        async def _send_loop() -> None:
            while True:
                ev = await q.get()
                if hasattr(ev, 'text'):
                    await websocket.send_text(ev.text)
                else:
                    await websocket.send_json(ev)

        await _await_first_and_cleanup(
            [asyncio.create_task(_recv_loop()), asyncio.create_task(_send_loop())]
        )

    @app.websocket('/ws/events')
    async def ws_events(websocket: WebSocket):
        if not await _authorize_socket(websocket):
            return
        await websocket.accept()
        q = runner.subscribe_global()
        try:
            threads, windows, version = threads_snapshot()
            known_version = websocket.query_params.get('known_version', '').strip()
            snapshot = dict(unchanged=True) if known_version == version else dict(context_windows=windows, threads=threads)
            await websocket.send_json(dict(type='events_snapshot', version=version, **snapshot))
            await _stream_queue(websocket, q)
        except WebSocketDisconnect:
            pass
        finally:
            runner.unsubscribe_global(q)

    @app.websocket("/ws/threads/{thread_id}")
    async def ws_thread_stream(websocket: WebSocket, thread_id: str) -> None:
        if not await _authorize_socket(websocket):
            return
        await websocket.accept()
        q = runner.subscribe(thread_id)
        try:
            params = websocket.query_params
            page_i = int(params.get('page', 0))
            before_i = int(params['before']) if params.get('before') else None
            is_slim = params.get('slim') == '1'
            live_stamp = params.get('live_stamp', '').strip()
            inputs, status = cloud_compaction(thread_id, detail_stamp(False, thread_id)[0]) if live_stamp else (None, None)
            if inputs and live_stamp == live_detail_stamp(thread_id, page_i, before_i, is_slim, status):
                await websocket.send_json(dict(type='snapshot', unchanged=True, live_stamp=live_stamp))
            else:
                detail = cached_detail('thread', thread_id, page_i, before_i, is_slim, params.get('known_version'))
                if not detail:
                    await websocket.close(code=4404)
                    return
                await websocket.send_json(dict(type='snapshot', **detail))

            async def receive_thread() -> None:
                while True:
                    if await websocket.receive_text() == 'ping':
                        await websocket.send_json({'type': 'pong'})

            async def send_thread() -> None:
                last_sent = time.monotonic()
                foreign_since = None
                while True:
                    timeout = 1.5
                    if runner.is_running(thread_id):
                        timeout = min(timeout, max(.01, last_sent + 2.0 - time.monotonic()))
                    try:
                        ev = await asyncio.wait_for(q.get(), timeout=timeout)
                    except TimeoutError:
                        slot = _foreign_active_slot(db, runner, thread_id)
                        now = time.monotonic()
                        if slot:
                            if foreign_since is None:
                                foreign_since = now
                            # 非排空槽先等路由器刷新归属，防止重连落回本槽。
                            if getattr(getattr(app.state, 'drain', None), 'draining', False) or now - foreign_since >= 1.2:
                                await websocket.send_json(dict(type='slot_redirect', thread_id=thread_id, slot=slot))
                                await websocket.close(code=4012, reason='slot_redirect')
                                return
                        else:
                            foreign_since = None
                        if runner.is_running(thread_id) and now - last_sent >= 2.0:
                            with closing(db._reader()) as conn:
                                row = conn.execute(
                                    "SELECT id FROM messages WHERE thread_id=? AND role='assistant' "
                                    "AND status='streaming' ORDER BY id DESC LIMIT 1", (thread_id,)
                                ).fetchone()
                            server_ts = time.time()
                            heartbeat = dict(type='turn_heartbeat', thread_id=thread_id, server_ts=server_ts)
                            if row:
                                msg_id = row['id']
                                runs = db.list_subagent_runs_for_message(thread_id, msg_id)
                                # 长工具没有中间事件时也推进秒表，但不修改已落库的耗时。
                                for run in runs:
                                    if run['status'] in ('running', 'queued') and run.get('created_at'):
                                        run['duration_ms'] = max(run['duration_ms'], int((server_ts - run['created_at']) * 1000))
                                heartbeat.update(message_id=msg_id, subagent_runs=runs)
                            await websocket.send_json(heartbeat)
                            last_sent = time.monotonic()
                    else:
                        if hasattr(ev, 'text'):
                            await websocket.send_text(ev.text)
                        else:
                            await websocket.send_json(ev)
                        last_sent = time.monotonic()
                        foreign_since = None

            await _await_first_and_cleanup([asyncio.create_task(receive_thread()), asyncio.create_task(send_thread())])
        except WebSocketDisconnect:
            pass
        except Exception:
            pass
        finally:
            runner.unsubscribe(thread_id, q)


    # --- Local PC Session Sync (Mode A) & On-Demand Bridge (Mode B) ---
    @app.post("/api/pc/agent/sync")
    async def api_pc_agent_sync(request: Request) -> dict[str, Any]:
        peer_ip, xff, xri = _extract_client_ip(request.headers, request.client.host if request.client else "")
        eff_ip = _effective_tailnet_ip(peer_ip, xff, xri)
        body = await request.json()
        if eff_ip in ("127.0.0.1", "::1") and str(body.get("tailscale_ip") or "").startswith("100."):
            eff_ip = str(body.get("tailscale_ip"))
        return bridge_mgr.upsert_synced_sessions(
            host_id=str(body.get("host_id") or ""),
            host_label=str(body.get("host_label") or ""),
            tailscale_ip=eff_ip,
            sessions=body.get("sessions") if isinstance(body.get("sessions"), list) else [],
            mode=str(body.get("mode") or "A"),
            mode_b_expires_at=float(body.get("mode_b_expires_at") or 0.0),
            capabilities=body.get("capabilities") if isinstance(body.get("capabilities"), dict) else None,
        )

    @app.post("/api/pc/agent/heartbeat")
    async def api_pc_agent_heartbeat(request: Request) -> dict[str, Any]:
        peer_ip, xff, xri = _extract_client_ip(request.headers, request.client.host if request.client else "")
        eff_ip = _effective_tailnet_ip(peer_ip, xff, xri)
        body = await request.json()
        if eff_ip in ("127.0.0.1", "::1") and str(body.get("tailscale_ip") or "").startswith("100."):
            eff_ip = str(body.get("tailscale_ip"))
        host = bridge_mgr.record_heartbeat(
            host_id=str(body.get("host_id") or ""),
            host_label=str(body.get("host_label") or ""),
            tailscale_ip=eff_ip,
            mode=str(body.get("mode") or "A"),
            mode_b_expires_at=float(body.get("mode_b_expires_at") or 0.0),
            capabilities=body.get("capabilities") if isinstance(body.get("capabilities"), dict) else None,
        )
        return {"ok": True, "host": host}

    @app.get("/api/pc/sessions")
    async def api_list_pc_sessions(limit: int = 100, engine: str = "", host_id: str = "", q: str = "") -> dict[str, Any]:
        return {
            "hosts": bridge_mgr.list_hosts(),
            "sessions": bridge_mgr.list_sessions(limit=limit, engine=engine, host_id=host_id, query=q),
        }

    @app.get("/api/pc/sessions/{session_id}")
    async def api_get_pc_session(session_id: str, known_version: str = '', page: int = 0, before: int | None = None, slim: str = '') -> dict[str, Any]:
        detail = cached_detail('pc', session_id, page, before, slim == '1', known_version)
        if not detail:
            raise HTTPException(status_code=404, detail="本机会话不存在")
        return detail

    @app.get('/api/pc/sessions/{session_id}/cli-diagnostics')
    async def api_pc_cli_diagnostics(session_id: str, anomaly: str = ''):
        if not bridge_mgr.get_session_detail(session_id):
            raise HTTPException(404, '本机会话不存在')
        result = cli_powertools.inspect_cli_session_diagnostics(db, pc_session_id=session_id)
        if anomaly:
            result['matching_steps'] = [step for step in result.get('steps', []) if anomaly in step.get('anomalies', [])]
        return result

    @app.get('/api/pc/sessions/{session_id}/messages/{message_id}/trace')
    async def api_pc_trace(session_id: str, message_id: int):
        trace = bridge_mgr.message_trace(session_id, message_id)
        if trace is None:
            raise HTTPException(404, '消息不存在')
        return dict(ok=True, **trace)

    @app.delete("/api/pc/sessions/{session_id}")
    async def api_delete_pc_session(session_id: str) -> dict[str, Any]:
        return {"ok": bridge_mgr.delete_session(session_id)}

    @app.post("/api/pc/sessions/{session_id}/handoff")
    async def api_pc_session_handoff(session_id: str, request: Request) -> dict[str, Any]:
        body = await request.json()
        _reject_custom_main_engine(str(body.get('engine') or '').strip())
        try:
            text = str(body.get('text') or '').strip()
            resume_pending = bool(body.get('resume_pending'))
            takeover_running = bool(body.get('takeover_running'))
            # 若本机正在跑，先在数据库锁外尽力停止并落盘最新缓冲，避免持锁跨 await
            takeover = await bridge_mgr.takeover_running_session(session_id) if takeover_running else None
            with db._lock, db._connect():
                imported = await bridge_mgr.handoff_to_cloud_thread(
                    session_id=session_id,
                    user_text=text,
                    engine=str(body.get('engine') or ''),
                    model=str(body.get('model') or ''),
                    effort=str(body.get('effort') or ''),
                    exit_id=str(body.get('exit_id') or 'auto'),
                    permission_mode=_permission_mode(body.get('permission_mode')),
                    workspace_dir=body.get('workspace_dir'),
                    resume_pending=resume_pending,
                    takeover_info=takeover,
                    start_turn=False,
                )
            resume_plan = imported.pop('_resume_plan', None)
            thread = imported['thread']
            if text:
                imported['started'] = await runner.start_turn(thread['id'], text, thread['preferred_engine'],
                    model=thread['preferred_model'], effort=thread['preferred_effort'], exit_choice=thread['preferred_exit'],
                    **_subagent_options(body), permission_mode=thread['permission_mode'], workspace_dir=thread['workspace_dir'])
                imported['messages'] = db.list_messages(thread['id'])
                imported['thread'] = db.get_thread(thread['id'])
            elif resume_plan:
                reuse_user = resume_plan.get('user_msg') if resume_plan.get('mode') == 'reuse_user' else None
                imported['started'] = await runner.start_turn(
                    thread['id'],
                    resume_plan['text'],
                    thread['preferred_engine'],
                    model=thread['preferred_model'],
                    effort=thread['preferred_effort'],
                    exit_choice=thread['preferred_exit'],
                    **_subagent_options(body),
                    permission_mode=thread['permission_mode'],
                    workspace_dir=thread['workspace_dir'],
                    reuse_user=reuse_user,
                )
                imported['messages'] = db.list_messages(thread['id'])
                imported['thread'] = db.get_thread(thread['id'])
            _enrich_thread(runner, imported['thread'])
            return imported
        except ValueError as ve:
            raise HTTPException(status_code=404, detail=str(ve)) from ve
        except RuntimeError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc

    @app.post("/api/pc/sync-now")
    async def api_pc_sync_now(request: Request) -> dict[str, Any]:
        body: dict[str, Any] = {}
        try:
            raw_b = await request.body()
            if raw_b:
                body = json.loads(raw_b.decode("utf-8", errors="replace"))
        except Exception:
            body = {}
        host_id = str(body.get("host_id") or "").strip()
        return await bridge_mgr.trigger_sync_now(host_id=host_id)

    @app.post("/api/pc/unlock-b")
    async def api_pc_unlock_b(request: Request) -> dict[str, Any]:
        body = await request.json()
        host_id = str(body.get("host_id") or "").strip()
        pin = str(body.get("pin") or "")
        ttl = int(body.get("ttl_minutes") or 60)
        if not host_id:
            hosts = bridge_mgr.list_hosts()
            if not hosts:
                raise HTTPException(status_code=404, detail="尚未检测到已绑定的本机节点")
            host_id = hosts[0]["host_id"]
        try:
            return await bridge_mgr.unlock_mode_b(host_id=host_id, pin=pin, ttl_minutes=ttl)
        except PermissionError as pe:
            await asyncio.sleep(0.35)
            raise HTTPException(status_code=403, detail=str(pe)) from pe
        except RuntimeError as re_err:
            raise HTTPException(status_code=409, detail=str(re_err)) from re_err

    @app.post("/api/pc/lock-a")
    async def api_pc_lock_a(request: Request) -> dict[str, Any]:
        body = await request.json()
        host_id = str(body.get("host_id") or "").strip()
        if not host_id:
            hosts = bridge_mgr.list_hosts()
            if hosts:
                host_id = hosts[0]["host_id"]
        if not host_id:
            return {"ok": True}
        return await bridge_mgr.lock_mode_a(host_id=host_id)

    @app.post("/api/pc/sessions/{session_id}/exec")
    async def api_pc_session_exec(session_id: str, request: Request) -> dict[str, Any]:
        body = await request.json()
        text = str(body.get("text") or "").strip()
        if not text:
            raise HTTPException(status_code=400, detail="消息内容不能为空")
        try:
            return await bridge_mgr.send_pc_turn(
                mode=body.get('mode') or 'start', session_id=session_id,
                user_text=text,
                engine=str(body.get("engine") or ""),
                model=str(body.get("model") or ""),
                effort=str(body.get("effort") or ""),
                permission_mode='plan' if _permission_mode(body.get("permission_mode")) == 'plan' else 'auto',
                workspace_dir=str(body.get("workspace_dir") or ""),
            )
        except ValueError as ve:
            raise HTTPException(status_code=404, detail=str(ve)) from ve
        except PermissionError as pe:
            raise HTTPException(status_code=403, detail=str(pe)) from pe
        except RuntimeError as re_err:
            raise HTTPException(status_code=409, detail=str(re_err)) from re_err

    @app.delete('/api/pc/sessions/{sid}/queue')
    @app.delete('/api/pc/sessions/{sid}/queue/{key}')
    async def remove_pc_queue(sid: str, key: str | None = None):
        try:
            return bridge_mgr.remove_pc_item(sid, key)
        except ValueError as exc:
            raise HTTPException(404, str(exc)) from exc

    @app.post('/api/pc/sessions/{sid}/queue/{key}/promote')
    async def promote_pc_queue(sid: str, key: str):
        try:
            return await bridge_mgr.start_pc_item(sid, key)
        except (ValueError, RuntimeError, PermissionError) as exc:
            raise HTTPException(409, str(exc)) from exc

    @app.post("/api/pc/sessions/{session_id}/stop")
    async def api_pc_session_stop(session_id: str, body: dict | None = None) -> dict[str, Any]:
        if body and body.get('turn_id') is not None and bridge_mgr.queue_state(session_id)['active_turn_id'] != body['turn_id']:
            raise HTTPException(409, '目标本机轮次已结束')
        try:
            return await bridge_mgr.stop_pc_exec_turn(session_id=session_id)
        except RuntimeError as exc:
            raise HTTPException(409, str(exc)) from exc

    @app.websocket("/ws/pc-agent")
    async def ws_pc_agent_endpoint(websocket: WebSocket) -> None:
        peer_ip = websocket.client.host if websocket.client else ""
        peer_ip, xff, xri = _extract_client_ip(websocket.headers, peer_ip)
        if not is_tailnet_request_allowed(peer_ip, xff, xri):
            await websocket.close(code=4403)
            return
        tok = websocket.headers.get("x-tailai-pc-token") or websocket.query_params.get("token") or ""
        if not bridge_mgr.verify_sync_token(tok):
            await websocket.close(code=4401)
            return
        eff_ip = _effective_tailnet_ip(peer_ip, xff, xri)
        await bridge_mgr.handle_agent_ws(websocket, tailscale_ip=eff_ip)

    @app.websocket("/ws/pc-sessions/{session_id}")
    async def ws_pc_session_stream(websocket: WebSocket, session_id: str) -> None:
        peer_ip = websocket.client.host if websocket.client else ""
        peer_ip, xff, xri = _extract_client_ip(websocket.headers, peer_ip)
        if not is_tailnet_request_allowed(peer_ip, xff, xri) or not _is_unlocked(websocket):
            await websocket.close(code=4403)
            return
        await websocket.accept()
        q = bridge_mgr.subscribe_session(session_id)
        try:
            params = websocket.query_params
            detail = cached_detail('pc', session_id, int(params.get('page', 0)), int(params['before']) if params.get('before') else None,
                                   params.get('slim') == '1', params.get('known_version'))
            if not detail:
                await websocket.close(code=4404)
                return
            await websocket.send_json(dict(type='snapshot', **detail))
            await _stream_queue(websocket, q)
        except WebSocketDisconnect:
            pass
        except Exception:
            pass
        finally:
            bridge_mgr.unsubscribe_session(session_id, q)

    @app.websocket("/ws/pty")
    async def ws_pty_terminal(websocket: WebSocket) -> None:
        peer_ip = websocket.client.host if websocket.client else ""
        peer_ip, xff, xri = _extract_client_ip(websocket.headers, peer_ip)
        if not is_tailnet_request_allowed(peer_ip, xff, xri) or not _is_unlocked(websocket):
            await websocket.close(code=4403)
            return

        qp = websocket.query_params
        engine = qp.get('engine', '')
        try:
            account = ea.choose(db, engine, qp.get('account') or ea.active(db, engine)) if engine else ea.DEFAULT
            if qp.get('account') and not engine:
                raise ValueError('缺少引擎')
        except ValueError:
            await websocket.close(code=4400)
            return
        init_cmd = qp.get("cmd", "")
        if not valid_embedded_login(engine, init_cmd):
            await websocket.close(code=4400)
            return
        cwd = qp.get("cwd", "") or None
        cols = int(qp.get("cols", "100") or 100)
        rows = int(qp.get("rows", "28") or 28)
        exit_override = qp.get("exit_id", "").strip()
        if exit_override and exit_override in DEFAULT_EXITS and exit_override != "auto":
            exit_router.pty_exit_id = exit_override

        await websocket.accept()
        session = InteractivePtySession(
            exit_router=exit_router,
            initial_cmd=init_cmd,
            engine=engine, account=account,
            cwd=cwd,
            cols=cols,
            rows=rows,
        )
        session.spawn()
        assert session.master_fd is not None
        loop = asyncio.get_running_loop()
        out_queue: asyncio.Queue[bytes | None] = asyncio.Queue(maxsize=1024)

        def _on_pty_readable() -> None:
            if session.master_fd is None:
                return
            try:
                chunk = os.read(session.master_fd, 16384)
                if not chunk:
                    out_queue.put_nowait(None)
                else:
                    out_queue.put_nowait(chunk)
            except BlockingIOError:
                return
            except OSError:
                try:
                    out_queue.put_nowait(None)
                except asyncio.QueueFull:
                    pass

        loop.add_reader(session.master_fd, _on_pty_readable)

        probe_warn_task: asyncio.Task[None] | None = None
        try:
            banner = (
                f"\x1b[38;5;39m● TailAI 内置终端已就绪\x1b[0m "
                f"(当前终端出口: \x1b[32m{exit_router.pty_exit_id}\x1b[0m，可随时在上方下拉框热切换)\r\n"
            )
            await websocket.send_json({"type": "output", "data": banner})

            async def _warn_if_pty_exit_down(checked_exit_id: str) -> None:
                try:
                    pr = await exit_router.probe_exit(checked_exit_id, force=False)
                    if not pr.get("ok", True):
                        warn = (
                            f"\r\n\x1b[33m⚠ 提醒：当前终端出口 [{checked_exit_id}] 探测暂不可达，"
                            f"正在等待反向隧道自动重连；提交单次 OAuth 授权码前建议先点上方「测出口」确认恢复，避免 502 Bad Gateway。\x1b[0m\r\n"
                        )
                        await websocket.send_json({"type": "output", "data": warn})
                except Exception:
                    pass

            probe_warn_task = asyncio.create_task(_warn_if_pty_exit_down(exit_router.pty_exit_id))

            async def _pump_out() -> None:
                decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
                while True:
                    chunk = await out_queue.get()
                    if chunk is None:
                        await websocket.send_json({"type": "exit"})
                        break
                    txt = decoder.decode(chunk)
                    await websocket.send_json({"type": "output", "data": txt})
                    hints = session.extract_auth_hints(txt)
                    if hints:
                        await websocket.send_json({"type": "auth_helper", **hints})

            async def _pump_in() -> None:
                while True:
                    raw = await websocket.receive_text()
                    try:
                        msg = json.loads(raw)
                    except Exception:
                        session.write(raw)
                        continue
                    mtype = msg.get("type")
                    if mtype == "input":
                        session.write(str(msg.get("data") or ""))
                    elif mtype == "resize":
                        session.resize(int(msg.get("rows") or 28), int(msg.get("cols") or 100))
                    elif mtype == "run_cmd":
                        cmd_line = str(msg.get("cmd") or "").strip()
                        if cmd_line:
                            session.write(cmd_line + "\n")

            await _await_first_and_cleanup(
                [asyncio.create_task(_pump_out()), asyncio.create_task(_pump_in())]
            )
        except WebSocketDisconnect:
            pass
        except Exception:
            pass
        finally:
            if probe_warn_task is not None and not probe_warn_task.done():
                probe_warn_task.cancel()
            if session.master_fd is not None:
                try:
                    loop.remove_reader(session.master_fd)
                except Exception:
                    pass
            session.close()

    def _get_apk_info() -> dict[str, Any]:
        apk_path = STATIC_DIR / "downloads" / "TailAI.apk"
        if not apk_path.exists():
            return {"available": False, "version": "2.0.0", "size_kb": 0}
        st = apk_path.stat()
        return {
            "available": True,
            "version": "2.0.0",
            "size_kb": max(1, int(st.st_size / 1024)),
            "updated_at": int(st.st_mtime),
            "download_url": "/downloads/TailAI.apk",
        }

    @app.get("/api/usage/summary")
    async def api_usage_summary(days: int = 7, force_quota: bool = False) -> dict[str, Any]:
        # 预先识别多账号引擎以决定是否并入顶层并发查询；单账号引擎保持零额外子进程与零额外耗时
        now_mono = time.monotonic()
        engine_groups: dict[str, dict[str, Any]] = {}
        multi_fetch_engines: dict[str, Any] = {}
        multi_cached_cards: dict[str, list[dict[str, Any]]] = {}

        def _schedule_bg_multi_refresh(eng_name: str, c_key: Any) -> None:
            if control.draining:
                return

            async def _bg_job() -> None:
                try:
                    cards = await quota_inspector.inspect_engine_accounts(eng_name, force=False)
                    multi_account_quotas_cache[c_key] = (time.monotonic(), cards)
                except Exception:
                    pass

            bg_task = asyncio.create_task(_bg_job())
            quota_prefetch_tasks.add(bg_task)
            bg_task.add_done_callback(lambda done: quota_prefetch_tasks.discard(done))

        for eng_name in ENGINE_SPECS:
            try:
                grp = ea.accounts(db, eng_name)
            except ValueError:
                continue
            engine_groups[eng_name] = grp
            items = list(grp.get("items") or [])
            if len(items) > 1:
                active_id = str(grp.get("active") or ea.DEFAULT)
                c_key = (
                    eng_name,
                    tuple((str(it.get("id")), str(it.get("name"))) for it in items),
                    active_id,
                )
                cached_entry = multi_account_quotas_cache.get(c_key)
                if not force_quota and cached_entry is not None and (now_mono - cached_entry[0]) < 60.0:
                    multi_cached_cards[eng_name] = cached_entry[1]
                    if (now_mono - cached_entry[0]) >= 15.0:
                        _schedule_bg_multi_refresh(eng_name, c_key)
                else:
                    multi_fetch_engines[eng_name] = c_key

        # 并行拉取本地统计、各引擎额度、多账号分卡（按需）与出口网关状态，缩短强刷端到端等待。
        warm_after = None if force_quota else 15.0
        multi_eng_names = list(multi_fetch_engines.keys())
        gathered = await asyncio.gather(
            asyncio.to_thread(db.query_usage_analytics, days=days),
            quota_inspector.get_all_quotas(force=force_quota, warm_after=warm_after),
            exit_router.list_exits_with_status(force_probe=False),
            usage_gateways.get(lambda: None, lambda: gb.usage_gateways_snapshot(db, force=force_quota),
                               force_quota, warm_after=warm_after),
            *(quota_inspector.inspect_engine_accounts(en, force=force_quota) for en in multi_eng_names),
        )
        analytics, quotas, exits, gateways = gathered[:4]
        fetched_multi_map: dict[str, list[dict[str, Any]]] = {}
        fetched_ts = time.monotonic()
        for idx, en in enumerate(multi_eng_names):
            acct_cards = gathered[4 + idx]
            multi_account_quotas_cache[multi_fetch_engines[en]] = (fetched_ts, acct_cards)
            fetched_multi_map[en] = acct_cards

        exit_traffic = [
            {
                "id": ex["id"],
                "name": ex["name"],
                "short_name": ex["short_name"],
                "ip": (ex.get("probe") or {}).get("ip", ""),
                "ok": (ex.get("probe") or {}).get("ok", True),
                "tx_bytes": (ex.get("stats") or {}).get("tx_bytes", 0),
                "rx_bytes": (ex.get("stats") or {}).get("rx_bytes", 0),
                "total_conns": (ex.get("stats") or {}).get("total_conns", 0),
                "blocked_conns": (ex.get("stats") or {}).get("blocked_conns", 0),
            }
            for ex in exits
            if ex["id"] != "auto"
        ]
        quotas, quota_forecasts = await asyncio.to_thread(attach_quota_forecasts, db, quotas)
        enriched_quotas: list[dict[str, Any]] = []
        for raw_q in quotas:
            q = {k: v for k, v in raw_q.items() if k != "accounts_quotas"}
            eng_name = str(q.get("engine") or "")
            grp = engine_groups.get(eng_name)
            if grp is None and eng_name:
                try:
                    grp = ea.accounts(db, eng_name)
                except ValueError:
                    grp = None
            if grp is not None:
                items = list(grp.get("items") or [])
                active_id = str(grp.get("active") or ea.DEFAULT)
                active_label = next(
                    (str(it.get("name") or active_id) for it in items if str(it.get("id")) == active_id),
                    "默认账号" if active_id == ea.DEFAULT else active_id,
                )
                q["account_count"] = len(items)
                q["active_account_id"] = active_id
                q["active_account_label"] = active_label
                if len(items) <= 1:
                    only_id = str(items[0].get("id") or ea.DEFAULT) if items else ea.DEFAULT
                    only_label = (
                        str(items[0].get("name") or ("默认账号" if only_id == ea.DEFAULT else only_id))
                        if items
                        else "默认账号"
                    )
                    q["accounts_quotas"] = [
                        dict(q, account_id=only_id, account_label=only_label, is_active=True)
                    ]
                else:
                    acct_list = fetched_multi_map.get(eng_name) or multi_cached_cards.get(eng_name) or []
                    q["accounts_quotas"] = [dict(card) for card in acct_list]
            enriched_quotas.append(q)
        quotas = enriched_quotas
        providers = await asyncio.to_thread(with_provider_budgets, db, list_custom_providers(db, include_secret=False))
        return {
            "quotas": quotas,
            "quota_forecasts": quota_forecasts,
            "gateways": gateways.get("gateways", []) if isinstance(gateways, dict) else [],
            "custom_providers": providers,
            "analytics": analytics,
            "exit_traffic": exit_traffic,
        }

    @app.get("/api/app/info")
    async def api_app_info() -> dict[str, Any]:
        return _get_apk_info()

    @app.get("/downloads/TailAI.apk")
    async def download_android_apk() -> FileResponse:
        apk_path = STATIC_DIR / "downloads" / "TailAI.apk"
        if not apk_path.exists():
            raise HTTPException(status_code=404, detail="APK not built yet")
        return FileResponse(
            apk_path,
            media_type="application/vnd.android.package-archive",
            filename="TailAI.apk",
            headers={"Cache-Control": "no-cache"},
        )

    @app.get("/manifest.webmanifest")
    async def pwa_manifest() -> FileResponse:
        return FileResponse(STATIC_DIR / "manifest.webmanifest", media_type="application/manifest+json")

    @app.get("/sw.js")
    async def pwa_sw() -> FileResponse:
        return FileResponse(
            STATIC_DIR / "sw.js",
            media_type="application/javascript",
            headers={"Cache-Control": "no-cache"},
        )

    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

    @app.get("/{full_path:path}")
    async def spa_index(full_path: str) -> Response:
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not Found")
        index_file = STATIC_DIR / "index.html"
        return HTMLResponse(
            index_file.read_text(encoding="utf-8"),
            headers={"Cache-Control": "no-cache"},
        )

    return app
