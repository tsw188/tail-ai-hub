import asyncio
import os
from pathlib import Path
from unittest.mock import AsyncMock

from fastapi.testclient import TestClient
import pytest

from modules import engine_accounts as ea, usage_core, pty_manager
from modules.cli_runners import ThreadRunManager
from modules.custom_providers import get_glm_config, set_glm_config
from modules.db import HubDatabase
from modules.exit_proxy import LocalExitProxyRouter
from modules.http_routes import build_api_app



@pytest.fixture
def hub(tmp_path, monkeypatch):
    monkeypatch.setattr(ea, 'ROOT', tmp_path / 'accounts')
    db = HubDatabase(tmp_path / 'db')
    runner = ThreadRunManager(db, LocalExitProxyRouter())
    yield db, runner
    db.close()


def add(db, engine):
    return ea.change(db, engine, name='第二个账号')['items'][-1]['id']


def test_devices_keys_and_terminal_target(hub, monkeypatch):
    db, runner = hub
    app = build_api_app(db, runner.exit_router, runner)
    monkeypatch.setattr(runner, 'inspect_engines_status', AsyncMock(return_value=[]))
    set_glm_config(db, 'test-default')
    headers = {'X-Real-IP': '100.64.10.10'}
    with TestClient(app, headers=headers, client=('127.0.0.1',50001)) as phone, TestClient(app, headers=headers, client=('127.0.0.1',50001)) as pc:
        path = '/api/engine-accounts/glm'
        response = phone.post(path+'/add', json={'name':'工作'})
        assert response.status_code == 200, response.text
        g = response.json()
        key = g['items'][-1]['id']
        assert g['active'] == 'default'
        assert pc.get(path).json() == g
        resp = phone.post('/api/providers/glm-key', json={'account':key,'api_key':'test-alternate'})
        assert resp.status_code == 200 and 'test-alternate' not in resp.text
        assert not pc.get(path+'/'+key+'/key-config').json().get('api_key')
        assert get_glm_config(db, True)['api_key'] == 'test-default'
        phone.post(path+'/switch', json={'account':key}).raise_for_status()
        assert pc.get(path).json()['active'] == key
        assert get_glm_config(db, True)['api_key'] == 'test-alternate'
        for engine, ident in [('glm','../x'),('codex',key),('custom_test','default')]:
            assert pc.post('/api/engine-accounts/'+engine+'/switch',json={'account':ident}).status_code == 400
        assert pc.get('/api/engine-accounts/codex').json()['active'] == 'default'
        assert pc.post(path+'/add',json={'name':'工作'}).status_code == 400
        # 切回后旧表单仍只影响明确指定的账号。
        pc.post(path+'/switch', json={'account':'default'}).raise_for_status()
        phone.post('/api/providers/glm-key',json={'account':key,'api_key':'__CLEAR__'}).raise_for_status()
        assert get_glm_config(db, True)['api_key'] == 'test-default'
        assert not pc.get(path+'/'+key+'/key-config').json()['has_key']
    with ea.bound(db, 'glm', key):
        env = ea.environment({'HOME':'/legacy','CLAUDE_CONFIG_DIR':'/legacy/foo','XDG_CONFIG_HOME':'/old'}, 'glm', key)
        assert env['HOME'] == str(ea.ROOT/'glm'/key) and not {'CLAUDE_CONFIG_DIR','XDG_CONFIG_HOME'} & env.keys()
        assert Path(env['HOME']).stat().st_mode & 0o777 == 0o700
        ea.export_selection(env)
    with ea.inherited(db,env):
        assert ea.active(db,'glm') == key
    assert ea.active(db,'glm') == 'default'


def test_pty_and_default_home(hub, tmp_path):
    db, runner = hub
    key = add(db,'claude')
    assert ea.home('claude', 'default', tmp_path) == tmp_path
    sess = pty_manager.InteractivePtySession(runner.exit_router, cwd=str(tmp_path), engine='claude', account=key,
               initial_cmd='printf "account-home=%s\\n" "$HOME"; exit')
    import select
    import time
    sess.spawn()
    data = b''
    expected = ('account-home='+str(ea.ROOT/'claude'/key)).encode()
    try:
        deadline = time.monotonic()+3
        while time.monotonic()<deadline and expected not in data:
            if select.select([sess.master_fd], [], [], .2)[0]:
                data += os.read(sess.master_fd,8192)
        assert expected in data
    finally:
        sess.close()


def test_running_queue_and_session_isolation(hub, tmp_path, monkeypatch):
    db, runner = hub
    key = add(db,'codex')
    tid = db.create_thread(workspace_dir=str(tmp_path/'workspace'))['id']
    monkeypatch.setattr(runner.exit_router, 'before_turn', AsyncMock(return_value={'ok':True}))
    async def scenario():
        started, finish = asyncio.Event(), asyncio.Event()
        seen = []
        async def execute(**kw):
            if not seen:
                started.set(); await finish.wait()
            account = ea.active(db,'codex')
            seen.append((account, kw['resume_session_id'],kw['prompt_to_send']))
            acc=kw['acc'];acc.session_id='native-'+account;acc.content='完成';return acc,0,''
        monkeypatch.setattr(runner,'_execute_cli_once',execute)
        await runner.start_turn(tid,'第一轮','codex'); first=runner._active_tasks[tid]
        await started.wait()
        await runner.enqueue_turn(tid,'第二轮','codex')
        ea.change(db,'codex',activate=key)
        finish.set();await first
        if runner.is_running(tid):await runner._active_tasks[tid]
        assert [s[:2] for s in seen] == [('default',None),(key,None)]
        assert '第一轮' in seen[1][2]
        ea.change(db,'codex',activate='default')
        await runner.start_turn(tid,'第三轮','codex');await runner._active_tasks[tid]
        assert seen[-1][:2] == ('default','native-default') and '第二轮' in seen[-1][2]
        assert db.get_thread(tid)['engine_sessions'][ea.scoped('codex',key)]['session_id']=='native-'+key
    asyncio.run(asyncio.wait_for(scenario(),4))


def test_quota_snapshots_persist_per_selection(hub, monkeypatch):
    db, runner = hub
    account = add(db, 'codex')
    default = [{'engine': 'codex', 'plan': '默认'}]
    alternate = [{'engine': 'codex', 'plan': '备用'}]
    refresh = AsyncMock(side_effect=[default, alternate])
    monkeypatch.setattr(usage_core.QuotaInspector, '_refresh_quotas', refresh)
    monkeypatch.setattr(usage_core.QuotaInspector, '_local_card', lambda self, engine: {'engine': engine})

    async def scenario():
        inspector = usage_core.QuotaInspector(runner.exit_router, db)
        assert await inspector.get_all_quotas(True) == default
        legacy = inspector.snapshot
        assert legacy.key == 'swr_quotas'
        ea.change(db, 'codex', activate=account)
        assert await inspector.get_all_quotas(True) == alternate
        other = inspector.snapshot
        assert other.key.startswith('swr_quotas:') and db.get_setting(other.key)['value'] == alternate
        restored = usage_core.QuotaInspector(runner.exit_router, db)
        assert await restored.get_all_quotas() == alternate and restored.snapshot.key == other.key
        ea.change(db, 'codex', activate='default')
        assert await inspector.get_all_quotas() == default and inspector.snapshot is legacy
        assert refresh.await_count == 2
        inspector.invalidate_cache()
        assert legacy.updated == other.updated == 0

    asyncio.run(scenario())


def test_web_account_rename_and_remove_preserve_archive(hub, monkeypatch, tmp_path):
    from modules import gateway_bridge as gb

    db, runner = hub
    key = add(db, 'codex')
    home = ea.ROOT / 'codex' / key
    (home / '模拟配置').write_text('需要归档')
    db.set_setting(gb.BINDINGS, {'codex': {key: {'name': '第二个账号', 'provider_id': 'custom_mock'}}})
    ea.change(db, 'codex', activate=key)
    client = TestClient(build_api_app(db, runner.exit_router, runner),
                        headers={'X-Real-IP': '100.64.10.10'}, client=('127.0.0.1', 50001))
    path = '/api/engine-accounts/codex/'
    agy_path = '/api/engine-accounts/agy/'
    # 尚未写入索引的引擎（如 agy）可直接改默认账号备注名并持久化
    solo = client.post(agy_path + 'rename', json={'account': 'default', 'name': '主力默认号'}).raise_for_status().json()
    assert solo['active'] == 'default' and solo['items'] == [{'id': 'default', 'name': '主力默认号'}]
    assert ea.accounts(db, 'agy')['items'] == [{'id': 'default', 'name': '主力默认号'}]
    # 空名、超长名与非字符串仍返回 400
    for bad in ('', '   ', 'x' * 49, 123):
        assert client.post(agy_path + 'rename', json={'account': 'default', 'name': bad}).status_code == 400
    # 与同引擎其他账号重名时返回 400
    client.post(agy_path + 'add', json={'name': '第二号'}).raise_for_status()
    assert client.post(agy_path + 'rename', json={'account': 'default', 'name': '第二号'}).status_code == 400
    # codex 下默认账号同样可改名，且 home 仍指向默认目录
    renamed = client.post(path + 'rename', json={'account': 'default', 'name': '主力默认号'}).raise_for_status().json()
    assert renamed['active'] == key
    assert {'id': 'default', 'name': '主力默认号'} in renamed['items']
    assert ea.home('codex', 'default', Path('/legacy-home')) == Path('/legacy-home')
    assert not (ea.ROOT / 'codex' / 'default').exists()
    assert client.post(path + 'rename', json={'account': key, 'name': '新备注'}).raise_for_status().json()['items'][-1] == {'name': '新备注', 'id': key}
    removed = client.post(path + 'remove', json={'account': key}).raise_for_status().json()
    # 移除活跃扩展账号后回退默认，且保留默认账号已改的备注名
    assert removed['active'] == 'default' and len(removed['items']) == 1
    assert removed['items'] == [{'id': 'default', 'name': '主力默认号'}]
    assert key not in removed['gateway_bindings']['codex'] and not home.exists()
    archived, = (tmp_path / '.engine-accounts-trash').glob(f'codex-{key}-*')
    assert (archived / '模拟配置').read_text() == '需要归档'
    # 严禁移除默认账号，且缺失账号参数仍返回 400
    assert client.post(path + 'remove', json={'account': 'default'}).status_code == 400
    assert ea.accounts(db, 'codex')['items'] == [{'id': 'default', 'name': '主力默认号'}]
    for action in ('rename', 'remove'):
        assert client.post(path + action, json={'account': None}).status_code == 400


