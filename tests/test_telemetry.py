import json
import unittest

from modules.telemetry_core import build_stage_metrics


def test_reopen_legacy_database(tmp_path):
    from modules.db import HubDatabase, sqlite3
    path = tmp_path / 'legacy.db'
    tid = 'legacy'
    fields = dict(last_status='done', last_started_at=100., last_done_at=102., last_duration_ms=2000, unread_done=1)
    with sqlite3.connect(str(path)) as conn:
        conn.execute('''CREATE TABLE threads (id TEXT PRIMARY KEY, title TEXT, workspace_dir TEXT,
            preferred_engine TEXT, preferred_model TEXT, preferred_effort TEXT, preferred_exit TEXT,
            permission_mode TEXT, engine_sessions_json TEXT, pinned INTEGER, created_at REAL, updated_at REAL)''')
        conn.execute('INSERT INTO threads(id,title,engine_sessions_json) VALUES(?,?,?)', (tid, '迁移前的会话', '{}'))
    db = HubDatabase(path)
    assert db.get_thread(tid)['last_status'] == 'idle'
    db.set_thread_run_state(tid, **fields)
    db = HubDatabase(path)
    row = db.get_thread(tid)
    assert row['title'] == '迁移前的会话' and all(row[key] == value for key, value in fields.items())
    assert db.mark_thread_read(tid)['unread_done'] == 0


def test_global_snapshot_and_read(tmp_path):
    from fastapi.testclient import TestClient
    from modules.cli_runners import ThreadRunManager
    from modules.db import HubDatabase
    from modules.exit_proxy import LocalExitProxyRouter
    from modules.http_routes import build_api_app
    db = HubDatabase(tmp_path / 'events.db')
    tid = db.create_thread()['id']
    db.set_thread_run_state(tid, last_status='done', unread_done=1)
    router = LocalExitProxyRouter()
    runner = ThreadRunManager(db, router)
    with TestClient(build_api_app(db, router, runner), client=('127.0.0.1', 50000),
                    headers={'X-Real-IP': '100.64.10.10'}) as client:
        with client.websocket_connect('/ws/events') as socket, client.websocket_connect('/ws/events') as observer:
            snapshot = socket.receive_json()
            assert snapshot['type'] == 'events_snapshot' and snapshot['threads'][0]['queued_count'] == 0
            assert observer.receive_json()['threads'][0]['unread_done'] == 1
            url = f'/api/threads/{tid}'
            assert client.get(url + '?peek=1').json()['thread']['unread_done'] == 1
            assert client.get(url).json()['thread']['unread_done'] == 0
            assert observer.receive_json() == socket.receive_json() == dict(type='thread_read', thread_id=tid)


def test_tool_round_costs():
    import pytest
    from modules.cli_runners import StreamTurnAccumulator
    acc = StreamTurnAccumulator('custom_test')
    acc.record_api_step(1000, 100, 200, 20)
    acc.record_api_step(2000, 200, 300, 30)
    metrics = acc.build_telemetry(model='gpt-5.4', user_prompt='问题', final_prompt='历史和问题',
                                  duration_ms=1000, multiplier=2, finished=True)
    assert metrics['exact_usage'] and metrics['total_tokens'] == 3300
    expected = ((2500 * 2.50 + 500 * .25 + 300 * 15) * 2) / 1_000_000
    assert metrics['cost_usd'] == pytest.approx(expected)
    assert sum(p['cost_usd'] for p in metrics['phases'].values()) == pytest.approx(expected)


class StageMetricsTests(unittest.TestCase):
    def check_totals(self, metrics):
        phases = metrics['phases'].values()
        self.assertEqual(sum(p['tokens'] for p in phases), metrics['total_tokens'])
        self.assertAlmostEqual(sum(p['cost_usd'] for p in phases), metrics['cost_usd'])
        self.assertEqual(json.loads(json.dumps(metrics)), metrics)

    def test_large_result(self):
        metrics = build_stage_metrics('codex', 'gpt-5.4', final_prompt='问题', exact_usage=True,
            input_tokens=100, cached_tokens=80, output_tokens=10,
            tool_events=[{'detail': 'x', 'output': 'a'*3800}])
        tools = metrics['phases']['tools']
        self.assertEqual((tools['result_tokens'], tools['steps'][0]['output_tokens']), (1000, 1000))
        self.assertEqual((tools['feed_input_tokens'], tools['call_tokens']), (50, 10))
        self.assertEqual((metrics['total_tokens'], tools['tokens']), (110, 60))
        self.assertEqual(metrics['usage_source'], 'reported')
        self.assertTrue(metrics['cost_known'])
        self.check_totals(metrics)

    def test_mixed_steps_without_matching_rate(self):
        steps = [{'exact_usage': True}, {'exact_usage': False}]
        metrics = build_stage_metrics('agy', 'future-gpt-5.4', final_prompt='问题', content='回答',
            tool_events=[{'detail': '参数', 'output': 'a'*1000}, {'detail': 'x', 'output': 'b'*100}],
            input_tokens=19, output_tokens=7, reasoning_tokens=2, cost_usd=.123456, api_steps=steps)
        tools = metrics['phases']['tools']
        self.assertFalse(metrics['cost_known'])
        self.assertFalse(metrics['pricing']['pricing_known'])
        self.assertEqual((metrics['usage_source'], metrics['api_steps']), ('mixed', steps))
        self.assertEqual(metrics['cost_usd'], 0)
        self.assertAlmostEqual(sum(s['cost_usd'] for s in tools['steps']), tools['cost_usd'])
        self.check_totals(metrics)

    def test_without_usage_or_price(self):
        metrics = build_stage_metrics('codex', 'gpt-5.4-future', user_prompt='x', content='y',
            tool_events=[{'detail': 'z', 'output': 'abcd'}])
        self.assertEqual((metrics['input_tokens'], metrics['output_tokens']), (3, 2))
        self.assertEqual(metrics['usage_source'], 'estimated')
        self.assertFalse(metrics['cost_known'])
        self.assertEqual(metrics['cost_usd'], 0.)
        self.check_totals(metrics)

    def test_reported_zero_is_not_missing(self):
        metrics = build_stage_metrics('codex', 'gpt-5.4', final_prompt='问题', content='正文', exact_usage=True)
        self.assertEqual(metrics['total_tokens'], 0)
        self.assertTrue(metrics['cost_known'])
        self.check_totals(metrics)


def test_body_speed_excludes_waits_and_single_snapshots(monkeypatch):
    from modules import cli_runners as cli
    clock = [100.0]
    monkeypatch.setattr(cli.time, 'perf_counter', lambda: clock[0])
    def metrics():
        return acc.build_telemetry(model='', user_prompt='', final_prompt='', duration_ms=10000)
    acc = cli.StreamTurnAccumulator('codex', turn_start=98.0)
    acc.content = '开始'
    assert metrics()['first_body_ms'] == 2000 and 'estimated_body_tps' not in metrics()
    clock[0] += 1
    acc.content += 'a'*38
    acc.archive_content()
    acc.upsert_tool('1', '读取')
    clock[0] += 6
    acc.upsert_tool('1', '', status='done')
    acc.content = '结果'
    clock[0] += 1
    acc.content += '文'*16
    clock[0] += 4
    assert metrics()['estimated_body_tps'] == 10 and metrics()['first_body_ms'] == 2000
    acc = cli.StreamTurnAccumulator('codex')
    acc.finish(0)
    assert 'first_body_ms' not in metrics() and 'estimated_body_tps' not in metrics()


def test_claude_cache_and_input_tokens_are_additive():
    from modules.cli_runners import StreamTurnAccumulator

    acc = StreamTurnAccumulator('claude')
    line = json.dumps({'type': 'assistant', 'message': {'id': 'step', 'usage': {
        'input_tokens': 36205, 'cache_read_input_tokens': 35328, 'output_tokens': 568}}})
    acc.feed_line(line)
    acc.feed_line(line)
    assert (acc.input_tokens, acc.cached_tokens, acc.output_tokens) == (71533, 35328, 568)
    assert len(acc.api_steps) == 1 and acc.api_steps[0]['input_tokens'] == 71533
