import asyncio
import datetime as dt
import json
import os
import sys
import time
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi.testclient import TestClient

from modules import cli_runners as cli, custom_providers as cp
from modules import engine_accounts as ea, gateway_bridge as gb
from modules.db import HubDatabase
from modules.exit_proxy import LocalExitProxyRouter
from modules.http_routes import build_api_app
from modules.subagent_harness import run_harness_subagent
from modules.telemetry_core import MODEL_PRICING_PER_1M, estimate_text_tokens, estimate_turn_cost_usd


CUSTOM = 'custom_budget_fixture'
TZ = dt.timezone(dt.timedelta(hours=8))
DATA_FIELDS = ('input_tokens', 'cached_tokens', 'output_tokens', 'reasoning_tokens', 'cost_usd', 'stage_metrics_json')


@pytest.fixture
def db(tmp_path):
    store = HubDatabase(tmp_path / 'isolated-hub.db')
    assert store.db_path.parent == tmp_path
    yield store
    store.close()


def setup_provider(db, provider_id, *, protocol='openai', model='gpt-5.4-mini', multiplier=1.0):
    common = dict(api_key='fixture-not-a-real-key', default_exit='direct', models=[model], default_model=model)
    if provider_id == cp.OFFICIAL_ID:
        db.set_setting(cp.OFFICIAL_SETTING, dict(common, updated_at=0))
    else:
        db.set_setting(cp.CUSTOM_PROVIDERS_KEY, [dict(common, id=provider_id, name='测试独立 API',
            base_url='https://example.test/v1', protocol=protocol, cost_multiplier=multiplier)])
    return cp.get_custom_provider(db, provider_id)


@pytest.fixture
def native_account(db, tmp_path, monkeypatch):
    home = tmp_path / 'home'
    home.mkdir()
    monkeypatch.setattr(ea, 'ROOT', home / 'accounts')
    monkeypatch.setattr(gb, 'HOME_DIR', home)
    monkeypatch.setattr(cli, 'get_runner_user_env', lambda: ({'HOME': str(home), 'PATH': os.environ['PATH']}, None))

    def bind(provider_id, engine='codex'):
        return gb.bind_cli(db, dict(engine=engine, provider_id=provider_id, activate=True))

    return bind


def cn_midnight():
    return dt.datetime.now(TZ).replace(hour=0, minute=0, second=0, microsecond=0).timestamp()


def insert_billed_message(db, thread_id, provider_id, model, *, at, inputs=10000, cached=0, outputs=0):
    msg = db.add_message(thread_id, 'assistant', '用量夹具', engine=provider_id, model=model)
    db.update_message(msg['id'], input_tokens=inputs, cached_tokens=cached, output_tokens=outputs)
    with db._connect() as conn:
        conn.execute('UPDATE messages SET created_at=? WHERE id=?', (at, msg['id']))
    return msg


def test_legacy_schema_and_plan_b_merges_all_usage(db):
    pid = cp.OFFICIAL_ID
    setup_provider(db, pid)
    thread = db.create_thread()['id']
    midnight = cn_midnight()
    yesterday, today = midnight - 1, midnight
    message = insert_billed_message(db, thread, pid, 'gpt-5.4-mini', at=today, outputs=100)
    model = 'gpt-5.4'
    task, thought, answer = '阅读任务', '判断原因', '已完成检查'
    args, result = '{"path":"a"}', '返回 42'
    tools = [dict(detail=args, output=result) for _ in range(27)]
    with db._connect() as conn:
        # 隔离库里重建未含计费列的旧表，兼容不支持 DROP COLUMN 的 SQLite。
        conn.execute('DROP TABLE subagent_runs')
        conn.execute('''CREATE TABLE subagent_runs (
            id TEXT PRIMARY KEY,
            thread_id TEXT NOT NULL DEFAULT '',
            message_id INTEGER NOT NULL DEFAULT 0,
            parent_run_id TEXT NOT NULL DEFAULT '',
            root_run_id TEXT NOT NULL DEFAULT '',
            resumed_from_run_id TEXT NOT NULL DEFAULT '',
            round_index INTEGER NOT NULL DEFAULT 1,
            max_rounds INTEGER NOT NULL DEFAULT 3,
            task_kind TEXT NOT NULL DEFAULT 'implement',
            engine_session_id TEXT NOT NULL DEFAULT '',
            allowed_paths_json TEXT NOT NULL DEFAULT '[]',
            file_changes_json TEXT NOT NULL DEFAULT '[]',
            routing_reason TEXT NOT NULL DEFAULT '',
            resume_context_json TEXT NOT NULL DEFAULT '[]',
            depth INTEGER NOT NULL DEFAULT 1,
            harness TEXT NOT NULL DEFAULT '',
            harness_name TEXT NOT NULL DEFAULT '',
            model TEXT NOT NULL DEFAULT '',
            effort TEXT NOT NULL DEFAULT '',
            permission_mode TEXT NOT NULL DEFAULT 'auto',
            exit_id TEXT NOT NULL DEFAULT '',
            workspace_dir TEXT NOT NULL DEFAULT '',
            task TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'running',
            thinking TEXT NOT NULL DEFAULT '',
            tool_events_json TEXT NOT NULL DEFAULT '[]',
            content TEXT NOT NULL DEFAULT '',
            error_text TEXT NOT NULL DEFAULT '',
            changed_files_json TEXT NOT NULL DEFAULT '[]',
            change_summary TEXT NOT NULL DEFAULT '',
            diff_excerpt TEXT NOT NULL DEFAULT '',
            duration_ms INTEGER NOT NULL DEFAULT 0,
            tool_count INTEGER NOT NULL DEFAULT 0,
            created_at REAL NOT NULL,
            updated_at REAL NOT NULL,
            finished_at REAL NOT NULL DEFAULT 0.0
        )''')
        assert not set(DATA_FIELDS) & {c['name'] for c in conn.execute('PRAGMA table_info(subagent_runs)')}
        conn.execute('''INSERT INTO subagent_runs (id,thread_id,message_id,harness,model,task,status,
                     thinking,content,tool_events_json,tool_count,created_at,updated_at)
                     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)''', ('old', thread, message['id'], pid, model, task, 'done',
            thought, answer, json.dumps(tools), len(tools), today, today))
    db._init_schema()
    db._init_schema()
    old = db.get_subagent_run('old')
    assert [old[name] for name in DATA_FIELDS[:-1]] == [0, 0, 0, 0, 0.0]
    assert old['stage_metrics'] == {}
    base = 3200 + estimate_text_tokens(task)
    res = len(tools) * estimate_text_tokens(result)
    cached = 24 * base + int(res * 23 * .35)
    inp = base + res + cached
    rea = estimate_text_tokens(thought)
    out = rea + estimate_text_tokens(answer) + len(tools) * estimate_text_tokens(args)
    est_cost = estimate_turn_cost_usd(pid, model, inp, cached, out)
    exact = db.create_subagent_run('exact', thread_id=thread, message_id=message['id'], harness=pid, model=model)
    rev = db.usage_revision()
    db.update_subagent_run(exact['id'], input_tokens=30000, cached_tokens=10000, output_tokens=2000,
                           reasoning_tokens=200, stage_metrics={'usage_source': 'reported'}, cost_usd=.244, status='done')
    assert db.usage_revision() != rev
    assert {row['id']: row for row in db.list_subagent_runs_for_message(thread, message['id'])}['exact']['stage_metrics'] == {'usage_source': 'reported'}
    empty = db.create_subagent_run(harness=pid, model=model, task='输入不应独立计费')
    db.update_subagent_run(empty['id'], status='error', error_text='未发出请求')
    legacy_plain = db.create_subagent_run('plain', harness=pid, model=model, task='旧任务')
    db.update_subagent_run(legacy_plain['id'], status='done', content='旧回答')
    with db._connect() as conn:
        conn.execute('UPDATE subagent_runs SET created_at=? WHERE id=?', (yesterday, 'plain'))
    plain_tokens = estimate_text_tokens('旧任务') + estimate_text_tokens('旧回答')
    stats = db.query_usage_analytics(1)
    cost = est_cost + .0825 + .00416
    recent_tokens = inp + out + 32000 + 10100
    assert stats['totals']['turns'] == 3 and stats['totals']['total_tokens'] == recent_tokens
    assert stats['daily'][0]['tokens'] == recent_tokens and stats['daily'][0]['cost_usd'] == pytest.approx(cost, abs=5e-6)
    assert stats['by_engine'][0]['today_tokens'] == recent_tokens
    groups = {row['model']: row for row in stats['by_model']}
    assert groups[model]['input_tokens'] == inp + 30000 and groups[model]['cached_tokens'] == cached + 10000
    assert groups[model]['reasoning_tokens'] == rea + 200 and groups['gpt-5.4-mini']['tokens'] == 10100
    assert stats['all_time_by_engine'][pid]['tokens'] == recent_tokens + plain_tokens
    window = db.query_window_usage(pid, today, time.time(), model_group='claude_gpt')
    assert (window['turns'], window['tokens']) == (3, recent_tokens)
    assert window['cost_usd'] == pytest.approx(cost, abs=5e-7)
    assert db.query_window_usage(pid, today, time.time(), strict_start=True)['turns'] == 1
    spent = cp.get_provider_budget_status(db, pid)
    assert spent['today_cost_usd'] == pytest.approx(cost)
    assert spent['total_tokens'] == recent_tokens + plain_tokens
    assert not spent['exhausted'] and spent['daily_used_pct'] is None


async def main_turn(db, path, engine, router):
    thread = db.create_thread(workspace_dir=str(path))['id']
    runner = cli.ThreadRunManager(db, router)
    await runner.start_turn(thread, '测试预算执行', engine=engine, permission_mode='plan')
    await asyncio.wait_for(runner._active_tasks[thread], timeout=8)
    return db.list_messages(thread)[-1]


@pytest.mark.parametrize('provider_id', [cp.OFFICIAL_ID, CUSTOM])
@pytest.mark.parametrize('scope', ['daily', 'total'])
def test_main_and_subagent_exhausted_before_any_upstream_request(db, tmp_path, monkeypatch, native_account, provider_id, scope):
    setup_provider(db, provider_id, multiplier=2.0)
    account = native_account(provider_id)
    limit = .02 if provider_id == cp.OFFICIAL_ID else .04
    cp.set_provider_budget(db, provider_id, **{f'{scope}_limit_usd': limit})
    insert_billed_message(db, db.create_thread()['id'], provider_id, 'gpt-5.4-mini',
                          at=cn_midnight() - (1 if scope == 'total' else 0), inputs=50000)
    router = LocalExitProxyRouter(port=0)
    monkeypatch.setattr(router, 'before_turn', AsyncMock(return_value={'ok': True, 'ip': '127.0.0.1'}))
    upstream = AsyncMock(side_effect=AssertionError('预算耗尽不得启动原生客户端'))
    monkeypatch.setattr(cli, 'run_codex_server', upstream)
    monkeypatch.setattr(asyncio, 'create_subprocess_exec', upstream)
    main = asyncio.run(main_turn(db, tmp_path, 'codex', router))
    child = asyncio.run(run_harness_subagent(provider_id, '零请求', str(tmp_path), 'plan', db=db, exit_router=router))
    expected = '每日' if scope == 'daily' else '累计'
    assert main['status'] == 'error' and not (main['input_tokens'] or main['output_tokens'])
    assert not child['ok']
    child_row = db.get_subagent_run(child['run_id'])
    assert child_row['input_tokens'] == child_row['output_tokens'] == 0
    assert child_row['stage_metrics']['account_id'] == account
    for error in (main['error_text'], child['error']):
        assert f'已达{expected}费用限额' in error and f'已用 ${limit} / 上限 ${limit}' in error
        assert '可在用量与配额中调整限额' in error
    spent = cp.get_provider_budget_status(db, provider_id)
    assert spent['reason'] == scope and spent['exhausted'] and spent[f'{scope}_remaining_usd'] == 0
    assert (spent['today_cost_usd'] == 0) is (scope == 'total')
    upstream.assert_not_awaited()


def mock_httpx(monkeypatch, upstream):
    client = httpx.AsyncClient
    monkeypatch.setattr(cp.httpx, 'AsyncClient', lambda **_: client(transport=httpx.MockTransport(upstream)))


@pytest.mark.parametrize('as_child', [False, True])
def test_official_default_model_uses_standard_rates_under_hard_limits(db, tmp_path, monkeypatch, native_account, as_child):
    model = 'gpt-4.1-mini'
    assert MODEL_PRICING_PER_1M[model] == (0.40, 0.10, 1.60)
    setup_provider(db, cp.OFFICIAL_ID, model=model)
    cp.set_provider_budget(db, cp.OFFICIAL_ID, daily_limit_usd=.02, total_limit_usd=.03)
    router = LocalExitProxyRouter(port=0)
    monkeypatch.setattr(router, 'before_turn', AsyncMock(return_value={'ok': True, 'ip': '127.0.0.1'}))
    native_account(cp.OFFICIAL_ID)
    if as_child:
        events = [
            {'type': 'thread.started', 'thread_id': 'thread-fixture'},
            {'type': 'item.completed', 'item': {'id': 'm1', 'type': 'agent_message', 'text': '正常回答'}},
            {'type': 'turn.completed', 'usage': {'input_tokens': 10000, 'cached_input_tokens': 2000, 'output_tokens': 1000}},
        ]
        spawn = asyncio.create_subprocess_exec

        async def fake(*cmd, **kwargs):
            assert '-m' in cmd and cmd[cmd.index('-m') + 1] == model
            assert gb.KEY_ENV in kwargs['env']
            script = 'import sys\nsys.stdin.read()\n' + ''.join(
                f'print({json.dumps(event, ensure_ascii=False)!r}, flush=True)\n' for event in events)
            return await spawn(sys.executable, '-c', script, **kwargs)

        monkeypatch.setattr(asyncio, 'create_subprocess_exec', fake)
        result = asyncio.run(run_harness_subagent(cp.OFFICIAL_ID, '使用默认模型', str(tmp_path), 'plan',
                                                 db=db, exit_router=router))
        assert result['ok']
        row = db.get_subagent_run(result['run_id'])
    else:
        async def run_app_server(**kwargs):
            assert kwargs['model'] == model
            assert gb.KEY_ENV in kwargs['env']
            kwargs['acc'].content = '正常回答'
            kwargs['acc'].record_api_step(input_tokens=10000, cached_tokens=2000, output_tokens=1000, exact_usage=True)
            return kwargs['acc'], 0, ''

        monkeypatch.setattr(cli, 'run_codex_server', run_app_server)
        row = asyncio.run(main_turn(db, tmp_path, 'codex', router))
    assert row['model'] == model
    assert row['status'] == 'done' and row['content'] == '正常回答'
    assert (row['input_tokens'], row['cached_tokens'], row['output_tokens']) == (10000, 2000, 1000)
    assert row['cost_usd'] == pytest.approx(.005)
    budget = cp.get_provider_budget_status(db, cp.OFFICIAL_ID)
    assert (budget['daily_limit_usd'], budget['total_limit_usd']) == (.02, .03)
    assert not budget['exhausted'] and budget['today_cost_usd'] == pytest.approx(.005)
    assert budget['total_cost_usd'] == pytest.approx(.005)


@pytest.mark.parametrize('provider_id', [cp.OFFICIAL_ID, CUSTOM])
@pytest.mark.parametrize('as_child', [False, True])
def test_tool_loop_fuses_and_keeps_partial_reported_usage(db, tmp_path, monkeypatch, provider_id, as_child):
    setup_provider(db, provider_id)
    cp.set_provider_budget(db, provider_id, daily_limit_usd=.0081)
    (tmp_path / 'fixture.txt').write_text('读取标记\n', encoding='utf-8')
    requests = []

    def upstream(request):
        requests.append(json.loads(request.content))
        index = len(requests)
        assert index <= 2, '达到限额之后绝不能向上游发送下一步'
        # 第二次请求前，第一步已实报落库，熔断计算不得再把同一轮加一次。
        if index == 2:
            live = cp.get_provider_budget_status(db, provider_id)
            assert live['today_cost_usd'] == pytest.approx(.00416)
            assert '读取标记' in request.content.decode()
        args = json.dumps({'path': 'fixture.txt', 'start_line': 1, 'end_line': 1})
        if provider_id == cp.OFFICIAL_ID:
            assert request.url.path == '/v1/responses'
            usage = dict(input_tokens=10000, output_tokens=100, output_tokens_details=dict(reasoning_tokens=30))
            call = dict(type='function_call', id=f'fc_{index}', call_id=f'call_{index}', name='read_file', arguments=args)
            events = [dict(type='response.output_text.delta', delta='部分进展'),
                      dict(type='response.completed', response=dict(output=[call], usage=usage))]
        else:
            assert request.url.path == '/v1/chat/completions'
            tool = dict(index=0, id=f'call_{index}', function=dict(name='read_file', arguments=args))
            events = [dict(choices=[dict(delta=dict(content='部分进展', tool_calls=[tool]))]),
                      dict(usage=dict(prompt_tokens=10000, completion_tokens=100, completion_tokens_details=dict(reasoning_tokens=30)))]
        return httpx.Response(200, headers={'content-type': 'text/event-stream'},
                              text=''.join(f'data: {json.dumps(event)}\n\n' for event in events))

    mock_httpx(monkeypatch, upstream)
    thread_id = db.create_thread(workspace_dir=str(tmp_path))['id']
    message_id = db.add_message(thread_id, 'assistant', '', engine=provider_id, model='gpt-5.4-mini')['id']
    run_id = db.create_subagent_run(thread_id=thread_id, message_id=message_id,
                                   harness=provider_id, model='gpt-5.4-mini')['id'] if as_child else ''
    acc = cli.StreamTurnAccumulator(provider_id)

    def persist(**fields):
        if as_child:
            db.update_subagent_run(run_id, **fields)
        else:
            db.update_message(message_id, **fields)

    def progress():
        stage = acc.build_telemetry(model='gpt-5.4-mini', user_prompt='', final_prompt='', duration_ms=0)
        usage = {key: stage[key] for key in
                 ('input_tokens', 'cached_tokens', 'output_tokens', 'reasoning_tokens', 'cost_usd')}
        persist(stage_metrics=stage, **usage)

    provider = cp.get_custom_provider(db, provider_id)
    if provider_id == cp.OFFICIAL_ID:
        provider['protocol'] = 'openai-responses'
    rc, error = asyncio.run(cp.run_openai_chat_agent_turn(
        provider, '', '', '读取文件', str(tmp_path), 'plan',
        None, acc, progress, lambda: False, db=db, billing_run_id=run_id,
        billing_message_id=None if as_child else message_id))
    progress()
    persist(status='error' if rc else 'done', error_text=error, content=acc.content, tool_events=acc.tool_events)
    row = db.get_subagent_run(run_id) if as_child else db.list_messages(thread_id)[-1]
    if as_child:
        (summary,) = db.list_subagent_runs_for_message(thread_id, message_id)
        assert summary['id'] == row['id'] and summary['input_tokens'] == 20000
        assert summary['stage_metrics'] == row['stage_metrics'] and summary['cost_usd'] == row['cost_usd']
    assert len(requests) == 2 and row['status'] == 'error' and '已自动停止' in row['error_text']
    assert '部分进展' in row['content'] and len(row['tool_events']) == 1
    assert (row['input_tokens'], row['output_tokens'], row['reasoning_tokens']) == (20000, 200, 60)
    assert row['stage_metrics']['usage_source'] == 'reported' and len(row['stage_metrics']['api_steps']) == 2
    assert row['cost_usd'] == pytest.approx(.00832)
    assert cp.get_provider_budget_status(db, provider_id)['today_cost_usd'] == pytest.approx(.00832)
    totals = db.query_usage_analytics(7)['totals']
    assert totals['total_tokens'] == 20200 and totals['cost_usd'] == .0083


@pytest.mark.parametrize('as_child', [False, True])
def test_anthropic_stream_usage_stops_real_child_process(db, tmp_path, monkeypatch, native_account, as_child):
    model = 'claude-sonnet-5-5'
    setup_provider(db, CUSTOM, protocol='anthropic', model=model)
    native_account(CUSTOM, 'claude')
    cp.set_provider_budget(db, CUSTOM, total_limit_usd=.022)
    router = LocalExitProxyRouter(port=0)
    monkeypatch.setattr(router, 'before_turn', AsyncMock(return_value={'ok': True, 'ip': '127.0.0.1'}))
    lines = [
        {'type':'stream_event', 'event':{'type':'message_start', 'message':{'id':'msg-1', 'model':model, 'usage':{'input_tokens':10000}}}},
        {'type':'stream_event', 'event':{'type':'content_block_delta', 'delta':{'type':'text_delta', 'text':'部分正文'}}},
        {'type':'stream_event', 'event':{'type':'message_delta', 'usage':{'output_tokens':100}}},
        {'type':'stream_event', 'event':{'type':'message_delta', 'usage':{'output_tokens':200}}},
    ]
    sentinel = tmp_path / 'should-not-finish'
    script = 'import time\nfrom pathlib import Path\n'
    script += ''.join(f'print({json.dumps(line, ensure_ascii=False)!r},flush=True)\n' for line in lines)
    script += f'time.sleep(4)\nPath({str(sentinel)!r}).touch()\n'
    monkeypatch.setattr(cli, 'build_cli_command', lambda *a, **k: ([sys.executable, '-c', script], None))
    if as_child:
        result = asyncio.run(run_harness_subagent(CUSTOM, '流式测试', str(tmp_path), 'plan', db=db, exit_router=router))
        row = db.get_subagent_run(result['run_id'])
    else:
        row = asyncio.run(main_turn(db, tmp_path, 'claude', router))
    assert row['status'] == 'error' and '累计费用限额' in row['error_text'] and not sentinel.exists()
    assert row['content'] == '部分正文' and (row['input_tokens'], row['output_tokens']) == (10000, 200)
    assert len(row['stage_metrics']['api_steps']) == 1 and row['cost_usd'] == pytest.approx(.022)


def test_quick_budget_endpoint_and_config_refresh(db, monkeypatch):
    for pid in (cp.OFFICIAL_ID, CUSTOM):
        setup_provider(db, pid, multiplier=1.75)
    router = LocalExitProxyRouter(port=0)
    runner = cli.ThreadRunManager(db, router)
    monkeypatch.setattr(runner, 'inspect_engines_status', AsyncMock(return_value=[]))
    fetch = AsyncMock(return_value=['gpt-5.4-mini'])
    monkeypatch.setattr(cp, 'fetch_remote_models', fetch)
    monkeypatch.setattr('modules.http_routes.fetch_remote_models', fetch)
    monkeypatch.setattr(cp.socket, 'getaddrinfo', lambda *args, **kwargs: [])
    c = TestClient(build_api_app(db, router, runner), client=('127.0.0.1', 50000))
    for pid in (cp.OFFICIAL_ID, CUSTOM):
        url = f'/api/custom-providers/{pid}/budget'
        res = c.post(url, json=dict(daily_limit_usd='2.50', total_limit_usd=80))
        assert res.status_code == 200 and 'fixture-not-a-real-key' not in res.text
        b = res.json()['budget']
        assert b['daily_limit_usd'] == 2.5 and b['total_limit_usd'] == 80 and b['daily_remaining_usd'] == 2.5
        assert c.post(url, json={'daily_limit_usd': 'NaN'}).status_code == 400
        assert c.post(url, json={'api_key': '不允许改动'}).status_code == 400
    fetch.assert_not_awaited()
    assert c.post('/api/providers/openai-official', json={}).status_code == 200
    assert cp.official_provider(db)['daily_limit_usd'] == 2.5
    res = c.post('/api/custom-providers/fetch-models', json={'provider_id': CUSTOM})
    assert res.status_code == 200
    p = cp.get_custom_provider(db, CUSTOM)
    assert (p['daily_limit_usd'], p['total_limit_usd'], p['cost_multiplier']) == (2.5, 80, 1.75)
    custom_edit = dict(id=CUSTOM, base_url=p['base_url'], models=['gpt-5.4-mini'], daily_limit_usd=None)
    assert c.post('/api/custom-providers', json=custom_edit).status_code == 200
    p = cp.get_custom_provider(db, CUSTOM)
    assert p['daily_limit_usd'] is None and p['total_limit_usd'] == 80
    for pid in (cp.OFFICIAL_ID, CUSTOM):
        res = c.post(f'/api/custom-providers/{pid}/budget', json=dict(daily_limit_usd=0, total_limit_usd=''))
        assert res.status_code == 200 and not res.json()['budget']['exhausted']
        p = cp.get_custom_provider(db, pid)
        assert p['api_key'] == 'fixture-not-a-real-key' and p['daily_limit_usd'] is p['total_limit_usd'] is None
    assert c.post('/api/custom-providers/custom_missing/budget', json={}).status_code == 404
