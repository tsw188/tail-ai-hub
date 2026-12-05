import json
import time

import pytest

from modules.cli_runners import StreamTurnAccumulator
from modules.db import HubDatabase
from modules.telemetry_core import resolve_model_rates


@pytest.mark.parametrize('model,rows,expected', [
    ('alpha-high', {'alpha-high': 20, 'alpha': 30}, 20), ('ALPHA', {'alpha-20261201-high': 11, 'beta': 50}, 11),
    ('opus', {'claude-opus-4-6': 7, 'haiku': 11}, 7), ('sonnet', {'claude-sonnet-4': 9, 'opus': 11}, 9),
    ('claude-haiku-4', {'haiku': 4, 'opus': 8}, 4), ('', {'actual': 10}, 10),
    ('different', {'actual': 19}, 0), ('unknown', {'a': 9, 'b': 20}, 0), ('', {'a': 5, 'b': 15}, 0),
    ('Alpha', {'Alpha': 20, 'ALPHA': 20}, 0), ('', {'a': 15, 'b': 15}, 15)])
def test_model_usage(model, rows, expected):
    acc = StreamTurnAccumulator('claude', model=model)
    acc.feed_line(json.dumps({'modelUsage': {name: {'contextWindow': size} for name, size in rows.items()}}))
    assert acc.context_window == expected


@pytest.mark.parametrize('model,prices', [('gemini-2.5-pro', (1.25,.31,10.00)), ('gemini-2.5-pro-high', (1.25,.31,10.00)),
    ('gemini-2.5-flash', (.30,.075,2.50)), ('gemini-2.5-flash-xhigh', (.30,.075,2.50)), ('gpt-4o-mini', (.15,.075,.60)),
    ('kimi-k3.1-pro', (2,.2,10)), ('hy4flash-free', (0,0,0))])
def test_rates(model, prices):
    rates = resolve_model_rates('', model)
    assert rates['pricing_known'] and tuple(rates[key] for key in ('in_per_1m', 'cache_per_1m', 'out_per_1m')) == prices


def test_usage_reprices_legacy_agy_snapshots_without_writes(tmp_path):
    """统计与额度窗口只用精确步骤纠正 AGY 累计量，不改写历史行。"""
    db = HubDatabase(tmp_path / 'usage.db')
    try:
        thread = db.create_thread('统计校验')['id']
        now = time.time()
        steps = [
            dict(exact_usage=True, input_tokens=1_000_000, cached_tokens=400_000,
                 output_tokens=100_000, reasoning_tokens=40_000),
            dict(exact_usage=True, input_tokens=1_000_000, cached_tokens=600_000,
                 output_tokens=100_000, reasoning_tokens=60_000),
        ]
        mixed = [steps[0], dict(steps[1], exact_usage=False)]
        fixtures = [
            (now, json.dumps({'api_steps': steps}, separators=(',', ':'))),
            (now - 20 * 86400, json.dumps({'api_steps': steps})),
            (now - 20 * 86400, json.dumps({'api_steps': mixed})),
        ]
        with db._lock, db._connect() as conn:
            conn.executemany(
                """INSERT INTO messages
                    (thread_id, role, engine, model, content, status, created_at, stage_metrics_json,
                     input_tokens, cached_tokens, output_tokens, reasoning_tokens, cost_usd)
                   VALUES (?, 'assistant', 'agy', 'gemini-2.5-flash', '', 'done', ?, ?,
                           3000000, 2000000, 300000, 150000, 99)""",
                [(thread, timestamp, snapshot) for timestamp, snapshot in fixtures],
            )
        recent = db.query_usage_analytics(7)
        assert recent['totals']['total_tokens'] == 2_200_000
        assert recent['daily'][-1]['cached_tokens'] == 1_000_000
        assert recent['by_model'][0]['reasoning_tokens'] == 100_000
        assert recent['totals']['cost_usd'] == .875
        longer = db.query_usage_analytics(30)
        assert longer['totals']['cost_usd'] == 2.95
        assert longer['all_time_by_engine'] == recent['all_time_by_engine'] == {
            'agy': {'turns': 3, 'tokens': 7_700_000, 'cost_usd': 2.95},
        }
        window = db.query_window_usage('agy', now - 21 * 86400, now, model_group='gemini')
        assert window['input_tokens'] == 7_000_000
        assert window['cached_tokens'] == 4_000_000
        assert window['output_tokens'] == 700_000
        assert window['by_model'][0]['reasoning_tokens'] == window['reasoning_tokens'] == 350_000
        assert window['cost_usd'] == 2.95
        with db._lock, db._connect() as conn:
            stored = conn.execute(
                'SELECT input_tokens, cached_tokens, output_tokens, reasoning_tokens, cost_usd, stage_metrics_json '
                'FROM messages ORDER BY id',
            ).fetchall()
        assert [tuple(row) for row in stored] == [
            (3_000_000, 2_000_000, 300_000, 150_000, 99, snapshot) for _, snapshot in fixtures
        ]
    finally:
        db.close()
