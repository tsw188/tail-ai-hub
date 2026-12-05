"""第一阶段后端能力测试：实时上下文、流式用量/心跳、原生 CLI 诊断、翻译与快捷切号。"""
import asyncio
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from modules import cli_powertools, engine_accounts as ea
from modules.cli_runners import StreamTurnAccumulator, ThreadRunManager
from modules.codex_server import close_codex_pool, run_codex_server
from modules.context_bridge import TurnContextPlan
from modules.db import HubDatabase
from modules.exit_proxy import LocalExitProxyRouter
from modules.http_routes import build_api_app
from modules.pc_bridge import PCBridgeManager
from modules.streaming_slim import compact_streaming_stage_metrics
from modules.turn_control import TurnControl

PROJECT_ROOT = Path(__file__).resolve().parents[1]


# ---------------------------------------------------------------------------
# 1. 流式上下文统计：短列表原样返回，超限裁剪时才补 ctx_stats / last_api_step
# ---------------------------------------------------------------------------

def test_stage_metrics_ctx_stats_for_short_and_long_step_lists():
    # 步数未超过上限时必须是同一个字典对象、不新增任何键，保证 slim 载荷指纹稳定。
    short = {
        'api_steps': [{'input_tokens': 80, 'output_tokens': 20}],
        'phases': {'tools': {'duration_ms': 12, 'steps': [{'name': 't1'}]}},
    }
    assert compact_streaming_stage_metrics(short) is short
    assert 'ctx_stats' not in short and 'last_api_step' not in short

    short_four = {
        'api_steps': [
            {'input_tokens': 100, 'output_tokens': 5},
            {'input_tokens': 0, 'output_tokens': 0},
            {'input_tokens': 300, 'output_tokens': 9},
        ],
        'phases': {},
    }
    assert compact_streaming_stage_metrics(short_four) is short_four

    # 超过 8 步才裁剪，并补全最新有效步、上一有效步与 ctx_stats。
    long_steps = [{'input_tokens': 1000 + index * 10, 'output_tokens': 5, 'cached_tokens': 100}
                  for index in range(12)]
    big = compact_streaming_stage_metrics({'api_steps': long_steps, 'phases': {}})
    assert len(big['api_steps']) == 1
    assert big['api_steps'][0]['input_tokens'] == long_steps[-1]['input_tokens']
    assert big['ctx_stats'][1] == 12
    assert big['last_api_step']['input_tokens'] == long_steps[-1]['input_tokens']
    assert big['prev_api_step_input'] == long_steps[-2]['input_tokens']


# ---------------------------------------------------------------------------
# 2. 流式纯用量广播、心跳广播与续聊规则前缀去重
# ---------------------------------------------------------------------------

@pytest.fixture
def mgmt(tmp_path):
    db = HubDatabase(tmp_path / 'cli-live.db')
    runner = ThreadRunManager(db, LocalExitProxyRouter())
    yield db, runner
    db.close()


def test_progress_broadcasts_usage_updates_and_heartbeat(mgmt, monkeypatch, tmp_path):
    db, runner = mgmt
    thread = db.create_thread(preferred_engine='codex')
    tid = thread['id']
    message = db.add_message(tid, 'assistant', '', engine='codex', status='streaming')
    queue = runner.subscribe(tid)
    runner._controls[tid] = TurnControl(tid, 'one-shot', lambda payload: None)

    async def probe(exit_id):
        return {'ok': True, 'ip': '1.2.3.4'}

    monkeypatch.setattr(runner.exit_router, 'before_turn', probe)

    async def fake_execute(**kwargs):
        acc, progress = kwargs['acc'], kwargs['progress']
        acc.record_api_step(1000, 50, 200)
        progress()
        # 思考与 usage 在同一 0.25s 节流窗内先后到达，必须广播最新 telemetry。
        acc.thinking = '思考中'
        progress()
        acc.record_api_step(2000, 60, 300)
        progress()
        # 留出足够时间让后台心跳至少触发两次。
        await asyncio.sleep(1.3)
        return acc, 0, ''

    monkeypatch.setattr(runner, '_execute_cli_once', fake_execute)
    plan = TurnContextPlan(resume_session_id=None, final_prompt='做任务', handoff_from='', synced_msg_count=0)

    asyncio.run(runner._run_turn_task(
        thread_id=tid, assistant_msg_id=message['id'], user_text='做任务', prior_messages=[],
        plan=plan, engine='codex', model='gpt-5.4', effort='', effective_exit='auto',
        permission_mode='auto', workspace_dir=str(tmp_path),
    ))

    events = []
    while not queue.empty():
        events.append(queue.get_nowait())
    updates = [event for event in events if event.get('type') == 'turn_update']
    heartbeats = [event for event in events if event.get('type') == 'turn_heartbeat']
    # 第二次只改 usage、不改正文/思考/工具，仍须推送一条不含 content 的 turn_update。
    assert any('content' not in event for event in updates)
    # 0.25s 内紧随 thinking 到达的 usage，广播的 telemetry 必须是最新值。
    latest_usage = [event for event in updates if (event.get('telemetry') or {}).get('input_tokens') == 3000]
    assert latest_usage
    # 短会话不做裁剪，但 progress 仍须直接从 api_steps 提取最近有效步与上一有效步。
    telemetry = latest_usage[-1]['telemetry']
    assert telemetry['last_api_step']['input_tokens'] == 2000
    assert telemetry['prev_api_step_input'] == 1000
    assert len(heartbeats) >= 1
    assert heartbeats[0]['message_id'] == message['id']


def test_resume_rule_prefix_deduplicated_by_fingerprint(mgmt):
    _db, runner = mgmt
    kwargs = dict(
        engine='codex', permission_mode='delegate', prompt_to_send='继续实现',
        supplement='工作区补充规则正文', default_subagent='codex', default_subagent_model='gpt-5.4',
        default_subagent_effort='high', default_subagent_timeout=360, delegate_review_rounds=2,
    )
    first_prompt, fingerprint = runner._compose_prompt_with_rules(resume_session_id=None, **kwargs)
    assert fingerprint
    assert '当前工作区补充规则' in first_prompt and '主审子做四步硬契约' in first_prompt

    acc = StreamTurnAccumulator('codex')
    acc.session_id = 'native-sid-1'
    acc.rule_fingerprint_pending = fingerprint
    runner._remember_rule_fingerprint(acc, 'codex')
    assert runner._session_rule_fingerprints[('codex', 'native-sid-1')] == fingerprint

    resumed_prompt, resumed_fp = runner._compose_prompt_with_rules(resume_session_id='native-sid-1', **kwargs)
    assert resumed_fp is None
    assert '工作区补充规则正文' not in resumed_prompt
    assert resumed_prompt.startswith('【续聊提醒】')
    # 续聊分支只保留一行短提醒，不重复拼接完整契约全文。
    assert len(resumed_prompt) < len(first_prompt) / 2

    # 切换 permission_mode 后指纹变化，必须重新注入完整规则。
    changed = dict(kwargs, permission_mode='auto')
    changed_prompt, changed_fp = runner._compose_prompt_with_rules(resume_session_id='native-sid-1', **changed)
    assert changed_fp and changed_fp != fingerprint
    assert '当前工作区补充规则' in changed_prompt


# ---------------------------------------------------------------------------
# 3. Codex 温热连接池：复用同一进程并在 close_codex_pool 后干净退出
# ---------------------------------------------------------------------------

_FAKE_SERVER = r'''#!/usr/bin/env python3
import json, os, sys
pidfile = os.environ.get("FAKE_PID_FILE")
if pidfile:
    with open(pidfile, "a") as fh:
        fh.write(str(os.getpid()) + "\n")
thread = "thread-1"
turn_seq = 0
for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    try:
        msg = json.loads(line)
    except Exception:
        continue
    mid, method = msg.get("id"), msg.get("method")
    if method == "initialize":
        print(json.dumps({"id": mid, "result": {}}), flush=True)
    elif method == "initialized":
        pass
    elif method in ("thread/start", "thread/resume"):
        print(json.dumps({"id": mid, "result": {"thread": {"id": thread}}}), flush=True)
    elif method == "turn/start":
        turn_seq += 1
        turn = "turn-%d" % turn_seq
        print(json.dumps({"id": mid, "result": {"turn": {"id": turn}}}), flush=True)
        print(json.dumps({"method": "thread/tokenUsage/updated", "params": {
            "threadId": thread, "turnId": turn, "tokenUsage": {
                "last": {"inputTokens": 1000, "outputTokens": 20, "cachedInputTokens": 100,
                         "reasoningOutputTokens": 0},
                "modelContextWindow": 200000}}}), flush=True)
        print(json.dumps({"method": "item/agentMessage/delta", "params": {
            "threadId": thread, "turnId": turn, "itemId": "m1", "delta": "ok"}}), flush=True)
        print(json.dumps({"method": "turn/completed", "params": {
            "threadId": thread, "turnId": turn, "turn": {"id": turn, "status": "completed"}}}), flush=True)
    else:
        print(json.dumps({"id": mid, "result": {}}), flush=True)
'''


class _DummyControl:
    def __init__(self):
        self.send_native = None
        self.items = {}
        self.closed = False

    def flush_native(self):
        pass

    def resolve(self, *args):
        pass

    def close(self):
        self.closed = True


def test_codex_pool_reuses_warm_connection_and_closes_cleanly(tmp_path, monkeypatch):
    binary = tmp_path / 'fake_codex.py'
    binary.write_text(_FAKE_SERVER, encoding='utf-8')
    binary.chmod(0o755)
    pidfile = tmp_path / 'pids.txt'
    env = os.environ.copy()
    env['FAKE_PID_FILE'] = str(pidfile)
    workspace = tmp_path / 'work'
    workspace.mkdir()

    async def once():
        acc = StreamTurnAccumulator('codex')
        return await run_codex_server(
            binary=str(binary), env=env, preexec=None, workspace=str(workspace), prompt='hi',
            model='', effort='', permission='auto', resume=None, attachments=[], control=_DummyControl(),
            acc=acc, progress=lambda: None, register=lambda proc: None, reuse_pool=True,
        )

    async def scenario():
        results = []
        try:
            results.append(await asyncio.wait_for(once(), 10))
            results.append(await asyncio.wait_for(once(), 10))
        finally:
            await asyncio.wait_for(close_codex_pool(), 10)
        return results

    results = asyncio.run(scenario())
    assert [result[1] for result in results] == [0, 0]
    pids = [line for line in pidfile.read_text(encoding='utf-8').splitlines() if line.strip()]
    assert len(pids) == 1  # 第二次直接借用了同一温热进程
    with pytest.raises(ProcessLookupError):
        os.kill(int(pids[0]), 0)


# ---------------------------------------------------------------------------
# 4. 原生 JSONL 解析、9 类异常、翻译与快捷切号
# ---------------------------------------------------------------------------

def _write_jsonl(path: Path, rows) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text('\n'.join(json.dumps(row, ensure_ascii=False) for row in rows) + '\n', encoding='utf-8')


def test_native_jsonl_parsing_for_all_engines(tmp_path, monkeypatch):
    monkeypatch.setattr(cli_powertools, 'HOME_DIR', tmp_path)

    agy_sid = 'agy-native-1'
    _write_jsonl(
        tmp_path / '.gemini/antigravity-cli/brain' / agy_sid / '.system_generated/logs/transcript.jsonl',
        [
            {'type': 'USER_INPUT', 'content': 'hi', 'created_at': 100},
            {'type': 'PLANNER_RESPONSE', 'step_index': 1, 'model': 'gemini-2.5-flash-high',
             'input_tokens': 500, 'cache_read_tokens': 100, 'output_tokens': 10,
             'created_at': 101, 'status': 'DONE', 'tool_calls': [{'name': 'read_file'}]},
            {'type': 'PLANNER_RESPONSE', 'step_index': 2, 'model': 'gemini-2.5-flash-high',
             'input_tokens': 12000, 'cache_read_tokens': 0, 'output_tokens': 20,
             'created_at': 103, 'status': 'DONE'},
        ],
    )
    agy = cli_powertools.inspect_cli_session_diagnostics(None, engine='agy', session_id=agy_sid)
    assert agy['source'] == 'native' and len(agy['steps']) == 2
    # 分项口径：input_tokens(新增) + cache_read_tokens(命中) = 完整上下文。
    assert agy['steps'][0]['input_tokens'] == 600
    assert 'cache_miss' in agy['steps'][1]['anomalies']
    assert agy['steps'][0]['tool_summary'] == 'read_file'

    codex_sid = 'codex-native-1'
    _write_jsonl(
        tmp_path / '.codex/sessions/2026/12/04' / f'rollout-2026-12-04-{codex_sid}.jsonl',
        [
            {'type': 'turn_context', 'payload': {'model': 'gpt-5.4'}},
            {'type': 'event_msg', 'payload': {'type': 'task_started', 'model_context_window': 272000}},
            {'type': 'event_msg', 'payload': {'type': 'token_count', 'info': {
                'last_token_usage': {'input_tokens': 9000, 'cached_input_tokens': 8000, 'output_tokens': 100},
                'model_context_window': 272000}}},
        ],
    )
    codex = cli_powertools.inspect_cli_session_diagnostics(None, engine='codex', session_id=codex_sid)
    assert len(codex['steps']) == 1
    step = codex['steps'][0]
    assert step['model'] == 'gpt-5.4' and step['window_tokens'] == 272000
    assert step['cached_tokens'] == 8000 and step['new_input_tokens'] == 1000
    assert step['cache_hit_pct'] == pytest.approx(88.9, abs=0.1)

    claude_sid = 'claude-native-1'
    _write_jsonl(
        tmp_path / '.claude/projects/demo' / f'{claude_sid}.jsonl',
        [
            {'type': 'user', 'message': {'role': 'user', 'content': 'hi'}},
            {'type': 'assistant', 'message': {'model': 'claude-x', 'usage': {
                'input_tokens': 1000, 'cache_read_input_tokens': 2000,
                'cache_creation_input_tokens': 500, 'output_tokens': 50},
                'content': [{'type': 'tool_use', 'name': 'Bash'}]}},
        ],
    )
    claude = cli_powertools.inspect_cli_session_diagnostics(None, engine='claude', session_id=claude_sid)
    assert len(claude['steps']) == 1
    assert claude['steps'][0]['input_tokens'] == 3500
    assert claude['steps'][0]['cached_tokens'] == 2000
    assert claude['steps'][0]['new_input_tokens'] == 1500


def test_agy_split_cache_total_and_iso_duration(tmp_path, monkeypatch):
    monkeypatch.setattr(cli_powertools, 'HOME_DIR', tmp_path)
    sid = 'agy-split-iso'
    _write_jsonl(
        tmp_path / '.gemini/antigravity-cli/brain' / sid / '.system_generated/logs/transcript.jsonl',
        [
            {'type': 'USER_INPUT', 'created_at': '2026-12-04T10:43:07Z'},
            {'type': 'PLANNER_RESPONSE', 'step_index': 1, 'model': 'gemini-2.5-pro-high',
             'input_tokens': 4174, 'cache_read_tokens': 17858, 'output_tokens': 957,
             'created_at': '2026-12-04T10:43:08Z'},
            {'type': 'GENERIC', 'step_index': 2, 'created_at': '2026-12-04T10:43:21Z'},
        ],
    )
    report = cli_powertools.inspect_cli_session_diagnostics(None, engine='agy', session_id=sid)
    step = report['steps'][0]
    # 完整上下文 = 未命中新增 4174 + 命中缓存 17858。
    assert step['input_tokens'] == 22032
    assert step['cached_tokens'] == 17858
    assert step['cache_hit_pct'] == 81.1
    # ISO 时间戳差值（开始时刻 → 下一条记录）= 13 秒。
    assert step['duration_ms'] == 13000


def test_native_steps_merge_turn_telemetry_and_isolate_subagents():
    messages = [
        {'role': 'user'},
        {'role': 'assistant', 'id': 1, 'engine': 'agy', 'model': 'm',
         'stage_metrics': {'ttft_ms': 1234, 'api_steps': [{'input_tokens': 2000, 'output_tokens': 10}]},
         'tool_events': [{'id': 't', 'status': 'done', 'duration_ms': 16000}],
         'subagent_runs': [{'id': 'r1', 'status': 'done', 'engine': 'codex', 'model': 'm2',
                            'stage_metrics': {'api_steps': [
                                {'input_tokens': 500, 'output_tokens': 5},
                                {'input_tokens': 800, 'output_tokens': 5}]}}]},
        {'role': 'user'},
        {'role': 'assistant', 'id': 2, 'engine': 'agy', 'model': 'm',
         'stage_metrics': {'api_steps': [{'input_tokens': 4000, 'output_tokens': 10}]},
         'subagent_runs': [{'id': 'r2', 'status': 'done', 'engine': 'codex', 'model': 'm2',
                            'input_tokens': 900, 'output_tokens': 5}]},
    ]
    native = [
        {'turn_index': 1, 'source': 'main', 'engine': 'agy', 'model': 'm', 'input_tokens': 22000,
         'cached_tokens': 1000, 'output_tokens': 100, 'duration_ms': 1000, 'ttft_ms': None,
         'cache_reported': True, 'status': 'done'},
        {'turn_index': 2, 'source': 'main', 'engine': 'agy', 'model': 'm', 'input_tokens': 24000,
         'cached_tokens': 1000, 'output_tokens': 100, 'duration_ms': 1000, 'ttft_ms': None,
         'cache_reported': True, 'status': 'done'},
    ]
    merged = cli_powertools._merge_native_with_messages(native, messages)
    # 子代理步骤紧跟各自轮次，不能全部堆到末尾。
    assert [(step['turn_index'], step['source']) for step in merged] == [
        (1, 'main'), (1, 'subagent'), (1, 'subagent'), (2, 'main'), (2, 'subagent')]
    assert merged[0]['ttft_ms'] == 1234
    assert merged[0]['tool_duration_ms'] == 16000

    steps = cli_powertools._finalize(merged, 'agy')
    sub_steps = [step for step in steps if step['source'] == 'subagent']
    # 子代理绝不与父对话比较：单步为 None，多步只跟同 run 上一步比较。
    assert [step['delta_tokens'] for step in sub_steps] == [None, 300, None]
    assert all(not ({'cache_drop', 'context_spike'} & set(step['anomalies'])) for step in sub_steps)
    assert any('slow_tool' in step['anomalies'] for step in steps
               if step['source'] == 'main' and step['turn_index'] == 1)


def _case_report(db: HubDatabase, *, metrics, tool_events=None, status='done', **message_fields):
    thread = db.create_thread(preferred_engine='codex')
    message = db.add_message(thread['id'], 'assistant', '正文', engine='codex', model='gpt-5.4', status=status)
    db.update_message(message['id'], stage_metrics=metrics, tool_events=tool_events or [], **message_fields)
    return cli_powertools.inspect_cli_session_diagnostics(db, thread_id=thread['id'])


def _hit_kinds(report):
    return {kind for step in report['steps'] for kind in step.get('anomalies') or []}


def test_db_fallback_and_all_nine_anomalies(tmp_path):
    db = HubDatabase(tmp_path / 'anomalies.db')
    try:
        cache_drop = _case_report(db, metrics={'current_phase': 'done', 'api_steps': [
            {'input_tokens': 20000, 'cached_tokens': 15000, 'output_tokens': 10},
            {'input_tokens': 20000, 'cached_tokens': 5000, 'output_tokens': 10},
        ]})
        assert cache_drop['source'] == 'db'
        assert 'cache_drop' in _hit_kinds(cache_drop)

        cache_miss = _case_report(db, metrics={'api_steps': [
            {'input_tokens': 13000, 'cached_tokens': 0, 'output_tokens': 10, 'cache_reported': True},
        ]})
        assert 'cache_miss' in _hit_kinds(cache_miss)

        spike = _case_report(db, metrics={'api_steps': [
            {'input_tokens': 5000, 'cached_tokens': 0, 'output_tokens': 10},
            {'input_tokens': 40000, 'cached_tokens': 0, 'output_tokens': 10},
        ]})
        assert 'context_spike' in _hit_kinds(spike)

        high = _case_report(db, metrics={'api_steps': [
            {'input_tokens': 220000, 'cached_tokens': 100000, 'output_tokens': 10},
        ]})
        assert 'context_high' in _hit_kinds(high)

        slow_ttft = _case_report(db, metrics={'ttft_ms': 25000, 'api_steps': [
            {'input_tokens': 1000, 'cached_tokens': 0, 'output_tokens': 10},
        ]})
        assert 'slow_ttft' in _hit_kinds(slow_ttft)

        low_tps = _case_report(db, metrics={'api_steps': [
            {'input_tokens': 1000, 'cached_tokens': 0, 'output_tokens': 200, 'duration_ms': 40000},
        ]})
        assert 'low_tps' in _hit_kinds(low_tps)

        slow_tool = _case_report(
            db, metrics={'current_phase': 'tools'},
            tool_events=[{'id': 't1', 'title': 'run', 'status': 'done', 'duration_ms': 16000}],
            input_tokens=1000, output_tokens=10,
        )
        assert 'slow_tool' in _hit_kinds(slow_tool)

        tool_error = _case_report(
            db, metrics={'current_phase': 'tools'},
            tool_events=[{'id': 't2', 'title': 'run', 'status': 'error', 'duration_ms': 10}],
            input_tokens=1000, output_tokens=10,
        )
        assert 'tool_error' in _hit_kinds(tool_error)

        quota = _case_report(
            db, status='error', metrics={'api_steps': [
                {'input_tokens': 1000, 'cached_tokens': 0, 'output_tokens': 10},
            ]}, error_text='HTTP 429 RESOURCE_EXHAUSTED',
        )
        assert 'quota_or_api_error' in _hit_kinds(quota)

        assert set(cli_powertools.ANOMALY_LABELS) == {
            'cache_drop', 'cache_miss', 'context_spike', 'context_high', 'slow_ttft',
            'low_tps', 'slow_tool', 'tool_error', 'quota_or_api_error',
        }
    finally:
        db.close()


class _FakeTranslateResponse:
    def __init__(self, text):
        self.text = text

    def raise_for_status(self):
        return None

    def json(self):
        return [[[f'译:{self.text}', self.text, None, None]]]


class _FakeTranslateClient:
    kwargs = {}
    calls = []

    def __init__(self, **kwargs):
        _FakeTranslateClient.kwargs = kwargs
        _FakeTranslateClient.calls = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def get(self, url, params=None):
        _FakeTranslateClient.calls.append((url, dict(params or {})))
        return _FakeTranslateResponse((params or {}).get('q', ''))


def test_translate_thinking_protects_code_and_uses_proxy(monkeypatch):
    monkeypatch.setattr(cli_powertools.httpx, 'AsyncClient', _FakeTranslateClient)
    text = 'Explain this.\n```python\nprint("hello")\n```\nThanks.'
    result = asyncio.run(cli_powertools.translate_thinking_text(text, proxy_url='http://proxy.local:1080'))
    assert result['ok'] and result['already_zh'] is False
    assert '```python\nprint("hello")\n```' in result['translated']
    assert _FakeTranslateClient.kwargs['proxy'] == 'http://proxy.local:1080'
    assert _FakeTranslateClient.kwargs['trust_env'] is False
    assert _FakeTranslateClient.calls

    # 已是中文时直接返回原文，不发网络请求。
    _FakeTranslateClient.calls = []
    zh = asyncio.run(cli_powertools.translate_thinking_text('这是一段中文思考内容，无需翻译。', proxy_url='http://proxy.local:1080'))
    assert zh['ok'] and zh['already_zh'] is True
    assert _FakeTranslateClient.calls == []

    no_proxy = asyncio.run(cli_powertools.translate_thinking_text('Hello world', proxy_url=None))
    assert no_proxy['ok'] is False and '翻译通道' in no_proxy['error']

    # 命中缓存后不再发第二次请求。
    _FakeTranslateClient.calls = []
    cached = asyncio.run(cli_powertools.translate_thinking_text(text, proxy_url='http://proxy.local:1080'))
    assert cached['ok'] and cached['cached'] is True
    assert _FakeTranslateClient.calls == []


def test_switch_next_prefers_fresher_backup_account(tmp_path, monkeypatch):
    monkeypatch.setattr(ea, 'ROOT', tmp_path / 'accounts')
    db = HubDatabase(tmp_path / 'switch.db')
    try:
        first = ea.change(db, 'codex', name='备用一')['items'][-1]['id']
        second = ea.change(db, 'codex', name='备用二')['items'][-1]['id']
        for account in (first, second):
            home = ea.home('codex', account, ea.ROOT)
            (home / '.codex').mkdir(parents=True, exist_ok=True)
            (home / '.codex/auth.json').write_text('{"ok":true}', encoding='utf-8')
        db.set_setting(ea.scoped('codex_quota_snapshot', first),
                       {'windows': [{'label': '5h', 'used_pct': 10}, {'label': '7d', 'used_pct': 20}]})
        db.set_setting(ea.scoped('codex_quota_snapshot', second),
                       {'windows': [{'label': '5h', 'used_pct': 80}, {'label': '7d', 'used_pct': 70}]})

        result = cli_powertools.switch_next_available_account(db, 'codex')
        assert result['ok'] and result['switched'] is True
        assert result['active_account'] == first
        assert result['previous_account'] == ea.DEFAULT
        assert ea.active(db, 'codex') == first

        # 再次切换时应轮到另一个已登录账号。
        again = cli_powertools.switch_next_available_account(db, 'codex')
        assert again['switched'] is True and again['active_account'] == second

        single = cli_powertools.switch_next_available_account(db, 'claude')
        assert single['ok'] is True and single['switched'] is False
        assert '备用账号' in single['reason']
    finally:
        db.close()


# ---------------------------------------------------------------------------
# 5. bin/tailai-cli-monitor 子进程调用
# ---------------------------------------------------------------------------

def _prepare_cli_root(tmp_path):
    root = tmp_path / 'hub-root'
    (root / 'data').mkdir(parents=True)
    (root / 'home').mkdir(parents=True)
    db = HubDatabase(root / 'data/hub.db')
    try:
        thread = db.create_thread(title='命令行会话', preferred_engine='codex')
        message = db.add_message(thread['id'], 'assistant', '正文', engine='codex', model='gpt-5.4')
        db.update_message(message['id'], stage_metrics={'current_phase': 'done', 'api_steps': [
            {'input_tokens': 9000, 'cached_tokens': 8000, 'output_tokens': 100, 'duration_ms': 1000},
        ]})
        return root, thread['id']
    finally:
        db.close()


def _cli_env(root):
    env = os.environ.copy()
    env['HUB_APP_ROOT'] = str(root)
    env['PYTHONPATH'] = str(PROJECT_ROOT)
    env.pop('TAILAI_ENGINE_ACCOUNTS', None)
    return env


def test_cli_monitor_thread_list_and_native_session(tmp_path):
    root, tid = _prepare_cli_root(tmp_path)
    env = _cli_env(root)
    binary = str(PROJECT_ROOT / 'bin/tailai-cli-monitor')

    thread_run = subprocess.run([binary, '--thread', tid, '--json'], capture_output=True, text=True, env=env, timeout=60)
    assert thread_run.returncode == 0, thread_run.stderr
    thread_payload = json.loads(thread_run.stdout)
    assert thread_payload['thread_id'] == tid and thread_payload['steps']

    list_run = subprocess.run([binary, '--list', '--json'], capture_output=True, text=True, env=env, timeout=60)
    assert list_run.returncode == 0, list_run.stderr
    assert json.loads(list_run.stdout)['sessions']

    sid = 'cli-native-1'
    _write_jsonl(
        root / 'home/.codex/sessions/2026/12/04' / f'rollout-2026-12-04-{sid}.jsonl',
        [
            {'type': 'turn_context', 'payload': {'model': 'gpt-5.4'}},
            {'type': 'event_msg', 'payload': {'type': 'task_started', 'model_context_window': 272000}},
            {'type': 'event_msg', 'payload': {'type': 'token_count', 'info': {
                'last_token_usage': {'input_tokens': 3000, 'cached_input_tokens': 1000, 'output_tokens': 30}}}},
        ],
    )
    native_run = subprocess.run(
        [binary, '--engine', 'codex', '--session', sid, '--json'],
        capture_output=True, text=True, env=env, timeout=60,
    )
    assert native_run.returncode == 0, native_run.stderr
    native_payload = json.loads(native_run.stdout)
    assert native_payload['source'] == 'native'
    assert native_payload['steps'][0]['input_tokens'] == 3000


def test_cli_monitor_pipeline_head_without_broken_pipe(tmp_path):
    import shlex

    root, _tid = _prepare_cli_root(tmp_path)
    db = HubDatabase(root / 'data/hub.db')
    try:
        thread = db.create_thread(title='长会话', preferred_engine='codex')
        message = db.add_message(thread['id'], 'assistant', '正文', engine='codex', model='gpt-5.4')
        steps = [{'input_tokens': 1000 + index, 'cached_tokens': 100, 'output_tokens': 10,
                  'duration_ms': 1000} for index in range(40)]
        db.update_message(message['id'], stage_metrics={'current_phase': 'done', 'api_steps': steps})
        tid = thread['id']
    finally:
        db.close()

    env = _cli_env(root)
    binary = str(PROJECT_ROOT / 'bin/tailai-cli-monitor')
    command = f'{shlex.quote(binary)} --thread {shlex.quote(tid)} | head -n 20'
    result = subprocess.run(['bash', '-c', command], capture_output=True, text=True, env=env, timeout=60)
    assert result.returncode == 0, result.stderr
    assert 'BrokenPipeError' not in result.stderr and 'Traceback' not in result.stderr
    assert len(result.stdout.splitlines()) <= 20


# ---------------------------------------------------------------------------
# 6. HTTP 路由与 ui-prefs 契约
# ---------------------------------------------------------------------------

@pytest.fixture
def api(tmp_path, monkeypatch):
    db = HubDatabase(tmp_path / 'api.db')
    router = LocalExitProxyRouter()
    runner = ThreadRunManager(db, router)
    pc = PCBridgeManager(db, runner)

    async def empty(**kwargs):
        return []

    monkeypatch.setattr(runner, 'inspect_engines_status', empty)
    monkeypatch.setattr(router, 'list_exits_with_status', empty)
    with TestClient(
        build_api_app(db, router, runner, pc_bridge=pc),
        client=('127.0.0.1', 50123),
        headers={'X-Real-IP': '100.64.10.10', 'X-TailAI-Admin-Node': '1'},
    ) as client:
        yield client, db, router, runner
    db.close()


def test_http_cli_diagnostics_contract(api):
    client, db, _router, _runner = api
    thread = db.create_thread(preferred_engine='codex')
    message = db.add_message(thread['id'], 'assistant', '正文', engine='codex', model='gpt-5.4')
    db.update_message(message['id'], stage_metrics={'api_steps': [
        {'input_tokens': 20000, 'cached_tokens': 15000, 'output_tokens': 10},
        {'input_tokens': 20000, 'cached_tokens': 5000, 'output_tokens': 10},
    ]})

    response = client.get(f"/api/threads/{thread['id']}/cli-diagnostics")
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload['steps'] and payload['anomalies_summary']['cache_drop']['count'] == 1

    filtered = client.get(f"/api/threads/{thread['id']}/cli-diagnostics?anomaly=cache_drop")
    assert filtered.status_code == 200
    assert all('cache_drop' in step['anomalies'] for step in filtered.json()['matching_steps'])

    assert client.get('/api/threads/not-exist/cli-diagnostics').status_code == 404

    # 本机会话：直接写入 pc_sessions 快照后走同一诊断逻辑。
    with db._lock, db._connect() as conn:
        conn.execute(
            'INSERT INTO pc_sessions (id, host_id, host_label, engine, native_session_id, title, workspace_dir,'
            ' model, message_count, last_preview, messages_json, imported_thread_id, source_updated_at, synced_at)'
            ' VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
            ('pc-1', 'host', '本机', 'codex', 'native-1', '本机会话', '', 'gpt-5.4', 1, 'hi',
             json.dumps([{'role': 'assistant', 'status': 'done', 'engine': 'codex', 'model': 'gpt-5.4',
                          'stage_metrics': {'api_steps': [
                              {'input_tokens': 13000, 'cached_tokens': 0, 'output_tokens': 10, 'cache_reported': True}]}}]),
             '', 1.0, 1.0),
        )
    pc_response = client.get('/api/pc/sessions/pc-1/cli-diagnostics')
    assert pc_response.status_code == 200, pc_response.text
    assert pc_response.json()['steps'][0]['input_tokens'] == 13000
    assert client.get('/api/pc/sessions/missing/cli-diagnostics').status_code == 404


def test_http_translate_switch_and_ui_prefs(api, monkeypatch, tmp_path):
    client, db, _router, _runner = api
    captured = {}

    async def fake_translate(text, *, proxy_url=None, db=None):
        captured.update(text=text, proxy_url=proxy_url)
        return {'ok': True, 'translated': '译文', 'already_zh': False}

    monkeypatch.setattr(cli_powertools, 'translate_thinking_text', fake_translate)
    translated = client.post('/api/cli-powertools/translate-thinking', json={'text': 'Hello'})
    assert translated.status_code == 200
    assert translated.json()['translated'] == '译文'
    assert captured['text'] == 'Hello' and captured['proxy_url']

    # 切号路由：准备一个已登录备用账号后应成功切换并清理缓存。
    monkeypatch.setattr(ea, 'ROOT', tmp_path / 'accounts')
    account = ea.change(db, 'codex', name='备用')['items'][-1]['id']
    home = ea.home('codex', account, ea.ROOT)
    (home / '.codex').mkdir(parents=True, exist_ok=True)
    (home / '.codex/auth.json').write_text('{"ok":true}', encoding='utf-8')
    switched = client.post('/api/engine-accounts/codex/switch-next')
    assert switched.status_code == 200, switched.text
    assert switched.json()['switched'] is True
    assert switched.json()['active_account'] == account

    saved = client.post('/api/ui-prefs', json={
        'hud_capsules': ['context', 'bad', 'context', 'speed', 'ttft'],
        'auto_translate_thinking': True,
    })
    assert saved.status_code == 200, saved.text
    prefs = saved.json()['ui_prefs']
    assert prefs['hud_capsules'] == ['context', 'speed', 'ttft']
    assert prefs['auto_translate_thinking'] is True
