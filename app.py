from __future__ import annotations

import inspect
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.gzip import GZipMiddleware

from modules.cli_runners import ThreadRunManager
from modules.config import (
    DATA_DIR,
    DB_PATH,
    DEFAULT_WORKSPACES,
    EXIT_PROXY_HOST,
    EXIT_PROXY_PORT,
    HOME_DIR,
    HTTP_HOST,
    HTTP_PORT,
    LOG_DIR,
)
from modules.db import HubDatabase
from modules.exit_proxy import LocalExitProxyRouter
from modules.http_routes import build_api_app
from modules.pc_bridge import PCBridgeManager

# 兼容导入常驻主动任务管理器（若并发合入前模块尚未落盘则回退为空，合入后自动激活）
try:
    from modules.proactive_dots import ProactiveDotsManager
except ModuleNotFoundError as _dots_err:
    if _dots_err.name != "modules.proactive_dots":
        raise
    ProactiveDotsManager = None


def create_app() -> FastAPI:
    for d in (DATA_DIR, HOME_DIR, LOG_DIR):
        Path(d).mkdir(parents=True, exist_ok=True)
    for ws in DEFAULT_WORKSPACES:
        Path(ws["path"]).mkdir(parents=True, exist_ok=True)

    db = HubDatabase(DB_PATH)
    exit_router = LocalExitProxyRouter(host=EXIT_PROXY_HOST, port=EXIT_PROXY_PORT)
    runner = ThreadRunManager(db=db, exit_router=exit_router)
    pc_bridge = PCBridgeManager(db=db, runner=runner)
    dots_cls: Any = ProactiveDotsManager
    if dots_cls is None:
        try:
            from modules.proactive_dots import ProactiveDotsManager as dots_cls
        except ModuleNotFoundError as exc:
            if exc.name != "modules.proactive_dots":
                raise
    dots = dots_cls(db=db, runner=runner) if dots_cls is not None else None

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        await exit_router.start()
        db.recover_interrupted_runs()
        # 启动常驻主动任务 Dots 调度循环
        if dots is not None:
            dots.start()
        _app.state.drain.start(db, _app.state.threads_snapshot)
        runner.on_turn_done_hook = _app.state.schedule_quota_prefetch
        try:
            yield
        finally:
            await _app.state.stop_quota_prefetch()
            await _app.state.drain.close(db)
            # 停止常驻主动任务 Dots 调度循环
            if dots is not None:
                await dots.stop()
            await exit_router.stop()

    build_kwargs: dict[str, Any] = dict(
        db=db,
        exit_router=exit_router,
        runner=runner,
        pc_bridge=pc_bridge,
    )
    sig_params = inspect.signature(build_api_app).parameters
    if "dots" in sig_params or any(
        p.kind == inspect.Parameter.VAR_KEYWORD for p in sig_params.values()
    ):
        build_kwargs["dots"] = dots
    api_app = build_api_app(**build_kwargs)
    api_app.router.lifespan_context = lifespan
    api_app.add_middleware(GZipMiddleware, minimum_size=500)
    api_app.state.db = db
    api_app.state.exit_router = exit_router
    api_app.state.runner = runner
    api_app.state.pc_bridge = pc_bridge
    api_app.state.dots = dots
    api_app.state.drain.dots = dots
    return api_app


app = create_app()


if __name__ == "__main__":
    server = uvicorn.Server(uvicorn.Config(app, host=HTTP_HOST, port=HTTP_PORT, log_level="info",
                                           proxy_headers=False))
    app.state.drain.request_exit = lambda: setattr(server, "should_exit", True)
    server.run()
