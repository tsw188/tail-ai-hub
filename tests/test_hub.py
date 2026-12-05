from __future__ import annotations

import asyncio
import json
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app import create_app
from modules.cli_runners import StreamTurnAccumulator, build_cli_command
from modules.config import is_tailnet_request_allowed, resolve_effective_exit_id
from modules.context_bridge import prepare_turn_context
from modules.custom_providers import (
    delete_custom_provider,
    list_custom_providers,
    set_glm_config,
    upsert_custom_provider,
    validate_public_base_url,
)
from modules.db import HubDatabase
from modules.exit_proxy import LocalExitProxyRouter
from modules.pty_manager import InteractivePtySession
from modules.usage_core import (
    estimate_turn_cost_usd,
    inspect_kimi_local_auth,
)



def test_tailnet_ip_boundary():
    assert is_tailnet_request_allowed("100.64.10.10") is True
    assert is_tailnet_request_allowed("fd7a:115c:a1e0::1") is True
    assert is_tailnet_request_allowed("127.0.0.1", x_real_ip="100.64.10.10") is True
    assert is_tailnet_request_allowed("203.0.113.9") is False
    assert is_tailnet_request_allowed("127.0.0.1", x_real_ip="203.0.113.9") is False
    assert is_tailnet_request_allowed("127.0.0.1", x_forwarded_for="100.64.10.10, 8.8.8.8") is False


def test_smart_exit_resolution(monkeypatch):
    from modules.config import DEFAULT_EXITS

    for engine in ("agy", "codex", "claude", "kimi", "glm"):
        assert resolve_effective_exit_id("auto", engine) == "direct"
    monkeypatch.setitem(DEFAULT_EXITS, "upstream", {"id": "upstream"})
    assert resolve_effective_exit_id("upstream", "codex") == "upstream"
    assert resolve_effective_exit_id("auto", "custom_example", "upstream") == "upstream"
    assert resolve_effective_exit_id("missing", "custom_example") == "direct"


def test_cross_model_handoff_and_delta_sync(tmp_path: Path):
    db = HubDatabase(tmp_path / "hub_test.db")
    t = db.create_thread(title="新对话", preferred_engine="agy")
    m1 = db.add_message(t["id"], "user", "先用 Gemini 设计数据库表", engine="agy")
    m2 = db.add_message(t["id"], "assistant", "设计了 users 和 orders 两张表", engine="agy", model="gemini-2.5-pro")
    db.update_thread(t["id"], engine_sessions={"agy": {"session_id": "agy-s1", "synced_msg_id": m2["id"]}})

    p1 = prepare_turn_context(
        db.list_messages(t["id"]),
        db.get_thread(t["id"])["engine_sessions"],
        "agy",
        "加上索引建议",
        "/tmp",
    )
    assert p1.resume_session_id == "agy-s1"
    assert p1.synced_msg_count == 0
    assert p1.final_prompt == "加上索引建议"

    p2 = prepare_turn_context(
        db.list_messages(t["id"]),
        db.get_thread(t["id"])["engine_sessions"],
        "kimi",
        "请用 Kimi 生成中文业务报表代码",
        "/tmp",
    )
    assert p2.resume_session_id is None
    assert "AGY (Gemini)" in p2.handoff_from
    assert "users 和 orders" in p2.final_prompt
    assert p2.synced_msg_count == 2


@pytest.mark.parametrize("sessions,force,resume,count", [
    ({}, False, None, 3),
    ({"claude": {"session_id": "s", "synced_msg_id": 2}}, False, "s", 1),
    ({"claude": {"session_id": "s", "synced_msg_id": 3}}, True, None, 3),
    ({"claude": {"session_id": "s", "synced_msg_id": 3}}, False, "s", 0),
])
def test_handoff_only_on_engine_change(sessions, force, resume, count):
    history = [dict(id=1, role="assistant", engine="codex", content="方案"),
               dict(id=2, role="user", content="验证"),
               dict(id=3, role="assistant", engine="claude", content="验证结果")]
    switched = prepare_turn_context(history[:2], {}, "claude", "继续", "/tmp")
    assert switched.handoff_from and "<conversation_handoff " in switched.final_prompt
    plan = prepare_turn_context(history, sessions, "claude", "继续", "/tmp", force)
    assert plan.handoff_from == ""
    assert plan.resume_session_id == resume and plan.synced_msg_count == count
    if count:
        assert "<conversation_context " in plan.final_prompt and "验证结果" in plan.final_prompt
        assert "接力" not in plan.final_prompt and "切换到了你" not in plan.final_prompt
    else:
        assert plan.final_prompt == "继续"


def test_history_without_previous_reply_is_not_handoff():
    plan = prepare_turn_context([dict(id=1, role="user", content="需求")], {}, "codex", "继续", "/tmp")
    assert not plan.handoff_from and "需求" in plan.final_prompt
    assert "<conversation_context " in plan.final_prompt


def test_cli_command_builders_and_parsers(tmp_path: Path):
    cmd_kimi, stdin_kimi = build_cli_command("kimi", "你好", "/tmp/ws", model="kimi-for-coding", effort="high")
    assert cmd_kimi[0] == "/usr/local/bin/kimi"
    assert "--print" in cmd_kimi and "--output-format" in cmd_kimi and "--thinking" in cmd_kimi
    assert stdin_kimi == "你好".encode("utf-8")

    cmd_glm, stdin_glm = build_cli_command("glm", "测试 GLM", "/tmp/ws", model="glm-5.3", permission_mode="plan")
    assert cmd_glm[0] == "/usr/local/bin/claude"
    assert "--permission-mode" in cmd_glm and "glm-5.3" in cmd_glm
    assert stdin_glm == "测试 GLM".encode("utf-8")

    acc_kimi = StreamTurnAccumulator("kimi")
    acc_kimi.feed_line('{"role":"assistant","content":[{"type":"think","think":"先分析"},{"type":"text","text":"已完成重构"}]}')
    assert acc_kimi.thinking == "先分析"
    assert acc_kimi.content == "已完成重构"

    acc_agy = StreamTurnAccumulator("agy")
    acc_agy.feed_line('{"event":"init","conversation_id":"conv-agy-1"}')
    c_tool_start = acc_agy.feed_line('{"event":"step_update","step_update":{"step_index":2,"step_type":"tool","state":"ACTIVE","tool_name":"run_command","tool_info":{"name":"run_command","parameters":{"CommandLine":"ls -la"}}}}')
    assert "tools" in c_tool_start
    assert len(acc_agy.tool_events) == 1
    assert acc_agy.tool_events[0]["title"] == "Tool: run_command"
    assert acc_agy.tool_events[0]["detail"] == "ls -la"
    assert acc_agy.tool_events[0]["status"] == "running"
    c_tool_done = acc_agy.feed_line('{"event":"step_update","step_update":{"step_index":2,"step_type":"tool","state":"DONE","tool_name":"run_command","tool_info":{"name":"run_command","parameters":{"CommandLine":"ls -la"},"output":"README.md"}}}')
    assert "tools" in c_tool_done
    assert len(acc_agy.tool_events) == 1
    assert acc_agy.tool_events[0]["status"] == "done"
    assert acc_agy.tool_events[0]["output"] == "README.md"
    acc_agy.feed_line('{"event":"step_update","step_update":{"step_type":"agent_response","state":"ACTIVE","text_delta":"AGY 流式输出","usage":{"input_tokens":120,"output_tokens":30,"cache_read_tokens":40}}}')
    acc_agy.feed_line('{"event":"result","result":{"conversation_id":"conv-agy-1","status":"SUCCESS","usage":{"input_tokens":500,"output_tokens":80,"cache_read_tokens":100,"thinking_tokens":20}}}')
    assert acc_agy.session_id == "conv-agy-1"
    assert acc_agy.content == "AGY 流式输出"
    # 即使没有显式 resume，汇总的输出超过本轮分步输出也不能用于计量。
    assert (acc_agy.input_tokens, acc_agy.cached_tokens, acc_agy.output_tokens, acc_agy.reasoning_tokens) == (120, 40, 30, 0)
    assert len(acc_agy.api_steps) == 1 and acc_agy.api_steps[0]['cache_reported']


def test_kimi_auth_reader_and_terminal_hint(tmp_path: Path):
    exit_r = LocalExitProxyRouter(port=0)
    pty_s = InteractivePtySession(exit_r)
    kimi_hints = pty_s.extract_auth_hints("Open https://login.kimi.com/device?user_code=ABCD-1234\r\n")
    assert kimi_hints == {"url": "https://login.kimi.com/device?user_code=ABCD-1234", "code": "ABCD-1234"}

    kimi_dir = tmp_path / ".kimi" / "credentials"
    kimi_dir.mkdir(parents=True)
    (kimi_dir / "kimi-code.json").write_text(json.dumps({"access_token": "kimi_oauth_tok_abc"}), encoding="utf-8")
    k_parsed = inspect_kimi_local_auth(tmp_path)
    assert k_parsed["logged_in"] is True and k_parsed["mode"] == "oauth"



def test_custom_providers(tmp_path: Path):
    db = HubDatabase(tmp_path / "custom.db")
    assert validate_public_base_url("http://127.0.0.1:11434/v1") == "http://127.0.0.1:11434/v1"
    with pytest.raises(ValueError):
        validate_public_base_url("http://100.64.10.10:18880/v1")

    p1 = upsert_custom_provider(
        db=db,
        name="Example Gateway 主站",
        base_url="https://api.example.com/v1",
        api_key="test-key-secret-9999",
        protocol="openai",
        models=["gpt-5.4", "claude-sonnet-4-6"],
    )
    p2 = upsert_custom_provider(
        db=db,
        name="备用中转站",
        base_url="https://openrouter.ai/api/v1",
        api_key="sk-or-v1-secret-8888",
        protocol="openai",
        models=["deepseek/deepseek-r1"],
    )
    listed = list_custom_providers(db, include_secret=False)
    assert len(listed) == 2
    assert "secret" not in listed[0]["masked_key"]
    assert delete_custom_provider(db, p2["id"]) is True
    assert len(list_custom_providers(db)) == 1

    g_cfg = set_glm_config(db, "glm_secret_key_123456", site="cn")
    assert g_cfg["has_key"] is True and "glm_secret" not in g_cfg["masked_key"]


def test_fail_closed_exit_proxy():
    async def _run():
        exits = {
            "dead": {
                "id": "dead",
                "name": "Dead",
                "short_name": "Dead",
                "mode": "socks5",
                "upstream_host": "127.0.0.1",
                "upstream_port": 19998,
                "fail_closed": True,
            }
        }
        router = LocalExitProxyRouter(port=0, exits=exits)
        await router.start()
        try:
            async with httpx.AsyncClient(proxy=router.proxy_url_for("dead"), trust_env=False, timeout=3.0) as client:
                with pytest.raises(Exception):
                    await client.get("https://example.com")
            assert router._stats["dead"]["blocked_conns"] >= 1
        finally:
            await router.stop()

    asyncio.run(_run())


def test_http_api_security_and_custom_routes(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("HUB_APP_ROOT", str(tmp_path))
    app = create_app()
    test_db = HubDatabase(tmp_path / "api.db")

    from modules.cli_runners import ThreadRunManager
    from modules.http_routes import build_api_app


    runner = ThreadRunManager(db=test_db, exit_router=app.state.exit_router)

    secured_app = build_api_app(test_db, app.state.exit_router, runner)
    client = TestClient(secured_app, client=("127.0.0.1", 50000))

    r_pub = client.get("/api/health", headers={"X-Real-IP": "8.8.8.8"})
    assert r_pub.status_code == 403

    r_ok = client.get("/api/health", headers={"X-Real-IP": "100.64.10.10"})
    assert r_ok.status_code == 200 and r_ok.json()["ok"] is True

    r_cp = client.post(
        "/api/custom-providers",
        json={
            "name": "Example Gateway 主站",
            "base_url": "https://api.example.com/v1",
            "api_key": "sk-test-1234567890",
            "protocol": "openai",
            "models": ["gpt-5.4", "claude-sonnet-4-6"],
        },
        headers={"X-Real-IP": "100.64.10.10"},
    )
    assert r_cp.status_code == 200
    prov_id = r_cp.json()["provider"]["id"]
    assert all(e["id"] != prov_id for e in r_cp.json()["engines"])



def test_admin_node_tunnel_header_bootstrap(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("HUB_APP_ROOT", str(tmp_path))
    app = create_app()
    app.state.db = HubDatabase(tmp_path / "adm.db")
    from modules.http_routes import build_api_app
    secured_app = build_api_app(app.state.db, app.state.exit_router, app.state.runner)
    client = TestClient(secured_app, client=("127.0.0.1", 50000))
    r_adm = client.get("/api/bootstrap", headers={"X-Real-IP": "127.0.0.1", "X-TailAI-Admin-Node": "1"})
    assert r_adm.status_code == 200 and r_adm.json()["peer"]["node"] == "管理员专属节点"


def test_usage_telemetry_and_analytics(tmp_path: Path):
    db = HubDatabase(tmp_path / "usage_test.db")
    t = db.create_thread(title="用量测试", preferred_engine="codex")
    m = db.add_message(t["id"], "assistant", "done", engine="codex", model="gpt-5.4")
    cost = estimate_turn_cost_usd("codex", "gpt-5.4", 10000, 5000, 2000)
    assert cost > 0
    db.update_message(m["id"], input_tokens=10000, cached_tokens=5000, output_tokens=2000, cost_usd=cost)

    summary = db.query_usage_analytics(days=7)
    assert summary["totals"]["turns"] == 1
    assert summary["totals"]["total_tokens"] == 12000
    assert summary["totals"]["cache_hit_pct"] == 50.0
    assert summary["by_engine"][0]["engine"] == "codex"



def test_socks5_transient_reconnect_retry_and_ws_cleanup():
    from fastapi import WebSocketDisconnect
    from modules.exit_proxy import open_socks5_stream
    from modules.http_routes import _await_first_and_cleanup

    async def _run() -> None:
        attempts = {"count": 0}

        async def _flaky_socks_handler(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
            attempts["count"] += 1
            if attempts["count"] == 1:
                writer.close()
                await writer.wait_closed()
                return
            greeting = await reader.readexactly(3)
            assert greeting == b"\x05\x01\x00"
            writer.write(b"\x05\x00")
            await writer.drain()
            head = await reader.readexactly(4)
            assert head[:2] == b"\x05\x01"
            dlen = (await reader.readexactly(1))[0]
            await reader.readexactly(dlen + 2)
            writer.write(b"\x05\x00\x00\x01\x7f\x00\x00\x01\x01\xbb")
            await writer.drain()
            payload = await reader.read(16)
            writer.write(b"PONG:" + payload)
            await writer.drain()
            writer.close()
            await writer.wait_closed()

        srv = await asyncio.start_server(_flaky_socks_handler, "127.0.0.1", 0)
        port = srv.sockets[0].getsockname()[1]
        try:
            r, w = await open_socks5_stream(
                "127.0.0.1",
                port,
                "oauth2.googleapis.com",
                443,
                timeout=3.0,
                retries=1,
                retry_delay=0.05,
            )
            w.write(b"HELLO")
            await w.drain()
            got = await r.read(32)
            assert got == b"PONG:HELLO"
            assert attempts["count"] == 2
            w.close()
            await w.wait_closed()
        finally:
            srv.close()
            await srv.wait_closed()

        async def _disconnect_fast() -> None:
            raise WebSocketDisconnect(1005, "")

        async def _idle_forever() -> None:
            await asyncio.sleep(60)

        await _await_first_and_cleanup(
            [asyncio.create_task(_disconnect_fast()), asyncio.create_task(_idle_forever())]
        )

    asyncio.run(_run())



def test_pc_mode_a_sync_handoff_and_mode_b_gate(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("HUB_APP_ROOT", str(tmp_path))
    db = HubDatabase(tmp_path / "pc_test.db")
    exit_r = LocalExitProxyRouter(port=0)

    from modules.cli_runners import ThreadRunManager
    from modules.http_routes import build_api_app
    from modules.pc_bridge import PCBridgeManager


    runner = ThreadRunManager(db=db, exit_router=exit_r)

    pc_mgr = PCBridgeManager(db=db, runner=runner)
    tok = pc_mgr.get_or_create_sync_token()

    secured_app = build_api_app(db, exit_r, runner, pc_bridge=pc_mgr)
    client = TestClient(secured_app, client=("127.0.0.1", 50000))

    # 1. Invalid sync token must be rejected with 401
    r_bad = client.post(
        "/api/pc/agent/sync",
        headers={"X-Real-IP": "100.64.10.10", "X-TailAI-PC-Token": "wrong_token"},
        json={"host_id": "laptop-k9ljf0le", "sessions": []},
    )
    assert r_bad.status_code == 401

    # 2. Valid Mode A sync upserts local sessions cleanly
    r_sync = client.post(
        "/api/pc/agent/sync",
        headers={"X-Real-IP": "100.64.10.10", "X-TailAI-PC-Token": tok},
        json={
            "host_id": "laptop-k9ljf0le",
            "host_label": "Windows 本机",
            "mode": "A",
            "capabilities": {"engines": ["agy", "codex", "claude"]},
            "sessions": [
                {
                    "engine": "agy",
                    "native_session_id": "conv-abc-123",
                    "title": "本机架构讨论",
                    "workspace_dir": "C:/Users/UserTSW/Desktop/ssh",
                    "model": "gemini-2.5-pro",
                    "source_updated_at": 1796124000.0,
                    "messages": [
                        {"role": "user", "content": "请总结模块结构"},
                        {
                            "role": "assistant",
                            "engine": "agy",
                            "content": "这是本机之前的分析结论。",
                            "thinking": "先看 README",
                            "input_tokens": 5000,
                            "output_tokens": 1000,
                        },
                    ],
                }
            ],
        },
    )
    assert r_sync.status_code == 200 and r_sync.json()["upserted"] == 1

    # 3. Listing & reading PC sessions works even when PC goes offline
    r_list = client.get("/api/pc/sessions", headers={"X-Real-IP": "100.64.10.10"})
    assert r_list.status_code == 200
    sessions = r_list.json()["sessions"]
    assert len(sessions) == 1
    pcsid = sessions[0]["id"]

    r_det = client.get(f"/api/pc/sessions/{pcsid}", headers={"X-Real-IP": "100.64.10.10"})
    assert r_det.status_code == 200
    assert len(r_det.json()["messages"]) == 2

    # 4. Mode B remote execution must be blocked when in Mode A / disconnected
    r_exec_blocked = client.post(
        f"/api/pc/sessions/{pcsid}/exec",
        headers={"X-Real-IP": "100.64.10.10"},
        json={"text": "尝试未授权远程执行"},
    )
    assert r_exec_blocked.status_code in (403, 409)

    # 5. Mode A Cloud Handoff creates cloud thread WITH full context & ZERO cloud billing pollution
    r_ho = client.post(
        f"/api/pc/sessions/{pcsid}/handoff",
        headers={"X-Real-IP": "100.64.10.10"},
        json={"text": "", "engine": "codex"},
    )
    assert r_ho.status_code == 200
    ho_data = r_ho.json()
    assert ho_data["thread"]["title"].startswith("[PC接力]")
    assert len(ho_data["messages"]) == 2
    analytics = db.query_usage_analytics(days=7)
    assert analytics["totals"]["turns"] == 0 and analytics["totals"]["total_tokens"] == 0

    # 6. Active pull endpoint gracefully falls back to cached archive when PC is offline
    r_pull = client.post(
        "/api/pc/sync-now",
        headers={"X-Real-IP": "100.64.10.10"},
        json={"host_id": "laptop-k9ljf0le"},
    )
    assert r_pull.status_code == 200
    pj = r_pull.json()
    assert pj["ok"] is True and pj["online"] is False and len(pj["sessions"]) == 1


def test_agy_model_discovery_survives_failed_refresh(tmp_path, monkeypatch):
    from modules import cli_runners
    from unittest.mock import AsyncMock

    db = HubDatabase(tmp_path / 'test.db')
    router = LocalExitProxyRouter(port=0)
    monkeypatch.setattr(cli_runners, 'get_runner_user_env', lambda: ({'HOME': str(tmp_path)}, None))
    success = b'gemini-2.5-pro-high\tGemini 2.5 Pro (High)\n'
    responses = iter([(0, success), (0, b'Fetching available models...'), (1, b'')])

    async def spawn(binary, *args, **kwargs):
        rc, out = next(responses) if binary.endswith('/agy') else (1, b'')
        proc = AsyncMock()
        proc.returncode = rc
        proc.communicate.return_value = (out, b'Fetching available models...')
        return proc

    monkeypatch.setattr(asyncio, 'create_subprocess_exec', spawn)
    for i in range(3):
        # A fresh manager verifies persistence independent of the status cache.
        runner = cli_runners.ThreadRunManager(db, router)
        engines = asyncio.run(runner.inspect_engines_status(force=True))
        agy = next(e for e in engines if e['id'] == 'agy')
        assert {'id': 'gemini-2.5-pro-high', 'label': 'Gemini 2.5 Pro (High)'} in agy['preset_models']
        assert all(m['id'] != 'Fetching' for m in agy['preset_models'])
        assert agy['logged_in'] == (i == 0)
        assert ('模型列表使用上次' in agy['auth_detail']) == (i != 0)


def test_split_leading_think_and_ui_prefs_workspace_routes(tmp_path: Path):
    from modules.custom_providers import split_leading_think_block
    from modules.cli_runners import ThreadRunManager
    from modules.http_routes import build_api_app

    # 1) 流式首部 <think> 拆分且不误伤正文内字面量
    assert split_leading_think_block("<thi") == ("", "")
    assert split_leading_think_block("<think>正在分析架构</th") == ("正在分析架构", "")
    assert split_leading_think_block("<think>推理步骤</think>\n最终结论") == ("推理步骤", "最终结论")
    assert split_leading_think_block("正文提到 <think> 标签时不应吞掉") == ("", "正文提到 <think> 标签时不应吞掉")

    # 2) ui_prefs 跨端读写合并与手动文件夹添加
    db = HubDatabase(tmp_path / "prefs.db")
    router = LocalExitProxyRouter(port=0)
    runner = ThreadRunManager(db, router)
    app = build_api_app(db, router, runner)
    client = TestClient(app, client=("127.0.0.1", 50000))
    hdrs = {"X-Real-IP": "100.64.10.10"}

    r_save = client.post(
        "/api/ui-prefs",
        json={
            "last_engine": "codex",
            "last_model": "gpt-5.4",
            "last_effort": "high",
            "engine_models": {"codex": {"model": "gpt-5.4", "effort": "high"}},
            "sidebar_folders": ["/tmp/ws_a", "/tmp/ws_a", "/tmp/ws_b"],
            "show_unauth_engines": False,
            "drawer_open": True,
            "drawer_pinned": True,
            "hide_thinking": False,
        },
        headers=hdrs,
    )
    assert r_save.status_code == 200
    prefs = r_save.json()["ui_prefs"]
    assert prefs["last_engine"] == "codex"
    assert prefs["last_model"] == "gpt-5.4"
    assert prefs["sidebar_folders"] == ["/tmp/ws_a", "/tmp/ws_b"]
    assert prefs["show_unauth_engines"] is False
    assert prefs["drawer_open"] is True and prefs["drawer_pinned"] is True

    # 浅合并更新不丢失已有 last_engine
    r_patch = client.post("/api/ui-prefs", json={"hide_thinking": True}, headers=hdrs)
    assert r_patch.status_code == 200
    assert r_patch.json()["ui_prefs"]["last_engine"] == "codex"
    assert r_patch.json()["ui_prefs"]["hide_thinking"] is True

    # 支持绝对路径创建工作区文件夹
    ws_custom = tmp_path / "manual_folder"
    r_ws = client.post(
        "/api/workspaces",
        json={"path": str(ws_custom), "name": "手动测试目录"},
        headers=hdrs,
    )
    assert r_ws.status_code == 200
    assert ws_custom.is_dir()
    assert r_ws.json()["added"]["name"] == "手动测试目录"
