import pytest
from fastapi.testclient import TestClient

from modules import inbox_core
from modules.cli_runners import ThreadRunManager
from modules.db import HubDatabase
from modules.exit_proxy import LocalExitProxyRouter
from modules.http_routes import _threads_snapshot_version, build_api_app


@pytest.fixture
def db(tmp_path):
    database = HubDatabase(tmp_path / 'inbox.db')
    try:
        yield database
    finally:
        database.close()


@pytest.mark.parametrize('state,status,role,text,expected', [
    ({'running': True}, 'error', 'assistant', '请确认', None),
    *[({}, status, 'assistant', '请确认', 'interrupted') for status in ('interrupted', 'error', 'failed')],
    ({'unread_done': 2}, 'cancelled', 'assistant', '请确认', None),
    ({'updated_at': 1}, 'error', 'assistant', '', None),
    ({'updated_at': 1}, 'done', 'assistant', '继续吗？', None),
    ({'updated_at': 1, 'unread_done': 1}, 'done', 'assistant', '继续吗？', 'unread_done'),
    ({'updated_at': 0}, 'done', 'assistant', '确认按这个方案改吗？', 'needs_confirm'),
    ({}, 'done', 'assistant', '请确认你想按哪种范围改...', 'needs_confirm'),
    ({}, 'done', 'assistant', '你已经明确指定了这个地址，我不该再问你要不要它。下一步应在隔离副本补上 GET /register...这些验证还没完成，目前不能说已上线。', None),
    ({}, 'done', 'assistant', '另有一项等你确认执行，而不是等重启：旧文档站下线提醒...该预案尚未执行。', None),
    ({'unread_done': 2}, 'done', 'assistant', '请确认', 'interrupted'),
    ({'last_status': 'error'}, 'done', 'assistant', '', 'interrupted'),
    ({'unread_done': 0}, 'done', 'assistant', '请确认后继续。', 'needs_confirm'),
    ({'unread_done': 0}, 'done', 'assistant', '**继续吗？**', 'needs_confirm'),
    ({}, 'done', 'user', '继续吗？', None),
    ({}, 'done', 'assistant', '请确认。审查结论：通过。', None),
    ({}, 'done', 'assistant', '确认按这个方案改吗？改完会分别验证刷新后打开上次会话、打开其他会话这两种情况。', 'needs_confirm'),
    ({}, 'done', 'assistant', '继续吗？说明一。说明二。', None),
    ({}, 'done', 'assistant', '我不该再问你要不要它？现在已处理。', None),
    ({'unread_done': 1}, 'done', 'assistant', '处理完成。', 'unread_done'),
])
def test_classify(state, status, role, text, expected):
    message = dict(id=1, status=status, role=role, content_head=text, content_tail=text)
    result = inbox_core.classify_inbox_item(dict(id='会话', **state), message, {})
    assert (result and result['kind']) == expected


def test_excerpt():
    text = '**请确认' + '甲' * 130 + '__方案__`乙`？**'
    result = inbox_core.classify_inbox_item(dict(id='会话'), dict(
        id=1, role='assistant', status='done', content_tail=text), {})
    assert result['excerpt'] == ('甲' * 130 + '方案乙？')[-120:]


def seed(db, text):
    owner = db.create_thread()['id']
    mid = db.add_message(owner, 'assistant', text, status='done')['id']
    db.set_thread_run_state(owner, last_status='done', unread_done=1)
    return owner, mid


def test_latest_and_ack(db):
    assert db.list_threads_last_messages([]) == {}
    owner, old = seed(db, '继续吗？')
    other, second = seed(db, '已完成')
    db.set_setting('inbox_acks', [])
    db.ack_inbox({owner: old}, False)
    assert inbox_core.decorate(db, [db.get_thread(owner)])[0]['inbox_kind'] is None
    new = db.add_message(owner, 'assistant', '继续吗？', status='done')['id']
    assert new > old
    latest = db.list_threads_last_messages([owner, other])
    assert {key: msg['id'] for key, msg in latest.items()} == {owner: new, other: second}
    db.ack_inbox({owner: old}, True)
    row = inbox_core.decorate(db, [db.get_thread(owner)])[0]
    assert (row['inbox_kind'], row['unread_done']) == ('needs_confirm', 1)
    assert db.get_setting('inbox_acks') == {owner: old}
    db.set_setting('inbox_acks', {str(index): index for index in range(500)})
    db.ack_inbox({other: second}, True)
    acks = db.get_setting('inbox_acks')
    assert len(acks) == 500 and '0' not in acks and acks[other] == second
    assert db.get_thread(other)['unread_done'] == 0


def test_bad_settings_and_null_timestamp(db, monkeypatch):
    owner, mid = seed(db, '继续吗？')
    db.set_setting('inbox_acks', '坏数据')
    router = LocalExitProxyRouter()
    runner = ThreadRunManager(db, router)
    row = dict(db.get_thread(owner), updated_at=None)
    monkeypatch.setattr(db, 'list_inbox_threads', lambda: [row.copy()])
    summary = inbox_core.build_inbox_summary(db, runner)
    assert summary['acks'] == {} and summary['items'][0]['last_msg_id'] == mid
    assert inbox_core.decorate(db, [row])[0]['inbox_kind'] == 'needs_confirm'


def test_inbox_api(db):
    owner, first = seed(db, '请确认。')
    db.mark_thread_read(owner)
    other, second = seed(db, '已完成')
    third, last = seed(db, '也已完成')
    router = LocalExitProxyRouter()
    app = build_api_app(db, router, ThreadRunManager(db, router))
    with TestClient(app, client=('127.0.0.1', 50000), headers={
        'X-Real-IP': '100.64.10.10', 'X-TailAI-Admin-Node': '1',
    }) as client:
        summary = client.get('/api/inbox?limit=1').json()
        assert summary['items'][0]['thread_id'] == owner and len(summary['items']) == 1
        assert summary['counts'] == dict(all=3, needs_confirm=1, interrupted=0, unread_done=2)
        rows = client.get('/api/threads').json()['threads']
        row = next(item for item in rows if item['id'] == owner)
        assert (row['inbox_kind'], row['last_msg_id']) == ('needs_confirm', first)
        digest = _threads_snapshot_version([row], {})
        assert _threads_snapshot_version([dict(row, last_msg_id=first+1)], {}) != digest
        with client.websocket_connect('/ws/events') as socket:
            version = socket.receive_json()['version']
        ack = dict(thread_id=owner, message_id=first)
        for bad in ({}, {'items': {}}, dict(ack, message_id=True), dict(ack, mark_read=1), {'items': [ack, {}]}):
            assert client.post('/api/inbox/ack', json=bad).status_code == 422
        assert client.get('/api/inbox').json()['acks'] == {}
        revision = db.list_revision()
        result = client.post('/api/inbox/ack', json=ack).json()
        assert result == dict(ok=True, counts=dict(all=2, needs_confirm=0, interrupted=0, unread_done=2), acks={owner: first})
        assert db.list_revision() > revision
        after = next(item for item in client.get('/api/threads').json()['threads'] if item['id'] == owner)
        assert after['inbox_kind'] is None and _threads_snapshot_version([after], {}) != digest
        with client.websocket_connect('/ws/events?known_version='+version) as socket:
            snapshot = socket.receive_json()
            assert snapshot['version'] != version and 'threads' in snapshot
        items = [dict(thread_id=other, message_id=second), dict(thread_id=third, message_id=last)]
        result = client.post('/api/inbox/ack', json=dict(items=items, mark_read=True)).json()
        assert result == dict(ok=True, counts=dict(all=0, needs_confirm=0, interrupted=0, unread_done=0),
                              acks={owner: first, other: second, third: last})
        assert client.get('/api/inbox').json()['items'] == []
