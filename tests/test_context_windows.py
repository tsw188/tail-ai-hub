import json

from modules.cli_runners import StreamTurnAccumulator
from modules.db import HubDatabase
from modules.usage_core import MODEL_CONTEXT_WINDOWS, context_catalog


def test_only_exact_selected_model_reports():
    acc = StreamTurnAccumulator('claude', model='A')
    def feed(acc, rows):
        acc.feed_line(json.dumps({'modelUsage': {k: {'contextWindow': v} for k, v in rows.items()}}))
    feed(acc, {'B': 8000})
    assert acc.context_window == 0
    feed(acc, {'A': '24000', 'B': 8000})
    for bad in [True, -1, 0, 2.5, 'n/a', 2**60]:
        feed(acc, {'A': bad})
    assert acc.context_window == 24000
    unnamed = StreamTurnAccumulator('claude')
    feed(unnamed, {'A': 10000, '': 999})
    assert unnamed.context_window == 0


def test_catalog_is_scoped_and_persistent(tmp_path, monkeypatch):
    path = tmp_path / 'test.db'
    db = HubDatabase(path)
    monkeypatch.setitem(MODEL_CONTEXT_WINDOWS, 'custom_1', {'A': 14000, 'B': 16000})
    db.save_reported_window('custom_1', 'A', 24000)
    db.save_reported_window('custom_2', 'A', 8000)
    db.close()
    data = context_catalog(HubDatabase(path))
    assert data['models']['custom_1'] == {'A': dict(tokens=24000, source='reported'), 'B': dict(tokens=16000, source='configured')}
    assert data['models']['custom_2'] == {'A': dict(tokens=8000, source='reported')}
    assert data['fallback'] == 200000 and data['defaults']['codex'] == 272000

