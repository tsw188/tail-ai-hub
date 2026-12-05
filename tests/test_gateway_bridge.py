"""用模拟模型目录、临时数据库和独立 HOME 验证本机网关契约。"""
import asyncio
import json
import stat
import tomllib
from types import SimpleNamespace
from unittest.mock import AsyncMock
import uuid

import httpx
import pytest
from fastapi.testclient import TestClient

from modules import cli_runners as cli, custom_providers as cp, embedded_engines, engine_accounts as ea
from modules import gateway_bridge as gb, subagent_harness as harness, usage_core
from modules.db import HubDatabase
from modules.exit_proxy import LocalExitProxyRouter
from modules.http_routes import build_api_app


@pytest.fixture
def hub(tmp_path, monkeypatch):
    home = tmp_path / 'default'
    home.mkdir()
    monkeypatch.setattr(ea, 'ROOT', tmp_path / 'accounts')
    monkeypatch.setattr(gb, 'HOME_DIR', home)
    monkeypatch.setattr(cli, 'HOME_DIR', home)
    monkeypatch.setattr(harness, 'HOME_DIR', home)
    monkeypatch.delenv('TAILAI_ENGINE_ACCOUNTS', raising=False)
    db = HubDatabase(tmp_path / 'hub.db')
    router = LocalExitProxyRouter(port=0)
    runner = cli.ThreadRunManager(db, router)
    try:
        yield SimpleNamespace(db=db, router=router, runner=runner, home=home, root=tmp_path)
    finally:
        db.close()


@pytest.fixture
def upstream(monkeypatch):
    anthropic_url = 'http://127.0.0.1:9440'
    monkeypatch.setenv('HUB_LOCAL_GATEWAYS', json.dumps([
        dict(name='测试 Anthropic 网关', url=anthropic_url, protocol='anthropic'),
    ]))
    configured = gb._configured()
    by_port = {httpx.URL(row['base_url']).port: gid for gid, row in configured.items()}
    state = SimpleNamespace(key=uuid.uuid4().hex, calls=[], models=['model-one'],
                            openai_id=by_port[11434], anthropic_id=by_port[9440],
                            anthropic_url=anthropic_url)

    def serve(request):
        state.calls.append((request.url.port, request.url.path))
        assert request.url.host == '127.0.0.1'
        assert request.url.path == '/v1/models'
        assert 'cookie' not in request.headers
        if request.url.port == 4000:
            return httpx.Response(503, text=state.key)
        if request.url.port == 9440:
            assert request.headers['anthropic-version'] == '2023-06-01'
            assert 'authorization' not in request.headers
            if request.headers.get('x-api-key') != state.key:
                return httpx.Response(401, text=state.key)
        if request.url.port == 11434 and 'authorization' in request.headers:
            assert request.headers['authorization'] == 'Bearer ' + state.key
        return httpx.Response(200, json={'data': [{'id': model} for model in (*state.models, *state.models)]})

    monkeypatch.setattr(gb, '_client', lambda: httpx.AsyncClient(
        transport=httpx.MockTransport(serve), follow_redirects=False, trust_env=False))
    return state


def public(result, upstream):
    assert upstream.key not in json.dumps(result)
    return result


def test_discovery_and_cache(hub, upstream):
    async def exercise():
        data = public(await gb.discover_gateways(hub.db), upstream)
        by_name = {row['name']: row for row in data['gateways']}
        assert set(by_name) == {'Ollama', 'vLLM', 'LiteLLM', '测试 Anthropic 网关'}
        assert by_name['Ollama']['models'] == ['model-one']
        assert by_name['vLLM']['available']
        assert '503' in by_name['LiteLLM']['error']
        assert by_name['测试 Anthropic 网关']['error'] == '需要网关 API Key'
        assert data['imported'] == [] and data['gateway_bindings'] == {}
        assert await gb.discover_gateways(hub.db) == data
        assert len(upstream.calls) == 4
        await gb.discover_gateways(hub.db, force=True)
        assert len(upstream.calls) == 8

    asyncio.run(exercise())


def test_gateway_import_sync_and_no_auth(hub, upstream):
    async def exercise():
        options = dict(gateway_id=upstream.openai_id)
        first = public(await gb.import_gateway_provider(hub.db, hub.router, options), upstream)['provider']
        second = await gb.import_gateway_provider(hub.db, hub.router, options)
        assert second['provider']['id'] == first['id']
        assert first['source'] == gb.LOCAL_SOURCE and first['models'] == ['model-one']
        assert first['default_exit'] == 'direct'
        with pytest.raises(ValueError, match='服务端配置的网关'):
            await gb.import_gateway_provider(hub.db, hub.router, {'gateway_id': 'unknown'})
        with pytest.raises(gb.GatewayUnavailable, match='需要网关 API Key'):
            await gb.import_gateway_provider(hub.db, hub.router, {'gateway_id': upstream.anthropic_id})
        options = dict(gateway_id=upstream.anthropic_id, api_key=upstream.key)
        secured = public(await gb.import_gateway_provider(hub.db, hub.router, options), upstream)['provider']
        assert secured['protocol'] == 'anthropic'
        upstream.models = ['model-two']
        for provider in (first, secured):
            result = public(await gb.sync_gateway_provider(hub.db, hub.router, provider['id']), upstream)
            assert result['provider']['models'] == ['model-two']
        assert {p['id'] for p in (await gb.discover_gateways(hub.db))['imported']} == {first['id'], secured['id']}

    asyncio.run(exercise())


@pytest.mark.parametrize('url', ['http://10.0.0.1:8000/v1', 'http://169.254.169.254/v1',
                                 'http://localhost:4000/?key=secret', 'http://name:pass@localhost:4000'])
def test_unconfigured_private_gateway_rejected(url):
    with pytest.raises(ValueError):
        cp.validate_public_base_url(url)


def test_configured_gateway_formats(monkeypatch):
    from modules.config import local_gateway_specs

    monkeypatch.setenv('HUB_LOCAL_GATEWAYS', '备用=http://localhost:9000/v1')
    assert local_gateway_specs()[-1] == dict(name='备用', base_url='http://localhost:9000/v1', protocol='openai')
    monkeypatch.setenv('HUB_LOCAL_GATEWAYS', '[{"name":"错误","url":"http://name:pass@localhost"}]')
    with pytest.raises(ValueError, match='HUB_LOCAL_GATEWAYS'):
        local_gateway_specs()


def test_http_contract(hub, upstream, monkeypatch):
    monkeypatch.setattr(hub.runner, 'inspect_engines_status', AsyncMock(return_value=[]))
    monkeypatch.setattr(usage_core.QuotaInspector, 'get_all_quotas', AsyncMock(return_value=[]))
    monkeypatch.setattr(hub.router, 'list_exits_with_status', AsyncMock(return_value=[]))
    client = TestClient(build_api_app(hub.db, hub.router, hub.runner), client=('127.0.0.1', 50000))
    result = client.get('/api/gateways/discover')
    assert result.status_code == 200 and len(public(result.json(), upstream)['gateways']) == 4
    rejected = client.post('/api/gateways/import', json={'gateway_id': 'unknown'})
    assert rejected.status_code == 400
    unauthorized = client.post('/api/gateways/import', json={'gateway_id': upstream.anthropic_id})
    assert unauthorized.status_code == 502 and upstream.key not in unauthorized.text
    result = client.post('/api/gateways/import', json={'gateway_id': upstream.openai_id, 'api_key': upstream.key})
    assert result.status_code == 200
    provider = public(result.json(), upstream)['provider']
    bound = client.post('/api/gateways/bind-cli', json=dict(engine='codex', provider_id=provider['id'], activate=True))
    assert bound.status_code == 200
    account = public(bound.json(), upstream)['account_id']
    assert hub.db.get_setting(gb.BINDINGS)['codex'][account]['provider_id'] == provider['id']
    synced = client.post('/api/gateways/sync/' + provider['id'])
    assert synced.status_code == 200 and synced.json()['provider']['id'] == provider['id']
    assert client.delete('/api/gateways/bind-cli/codex/' + account).status_code == 200
    assert ea.active(hub.db, 'codex') == ea.DEFAULT
    summary = client.get('/api/usage/summary?force_quota=true')
    assert summary.status_code == 200
    assert len(public(summary.json(), upstream)['gateways']) == 4


def test_usage_gateway_snapshot_retains_catalog_on_read(hub, upstream):
    first = asyncio.run(gb.usage_gateways_snapshot(hub.db))
    upstream.models = ['new-model']
    assert asyncio.run(gb.usage_gateways_snapshot(hub.db)) == first
    forced = asyncio.run(gb.usage_gateways_snapshot(hub.db, force=True))
    assert forced['gateways'][0]['models'] == ['new-model']


def test_cli_accounts_sync_and_quota(hub, upstream, monkeypatch):
    db = hub.db
    provider = asyncio.run(gb.import_gateway_provider(db, hub.router, dict(gateway_id=upstream.openai_id, api_key=upstream.key)))['provider']
    anthropic = asyncio.run(gb.import_gateway_provider(db, hub.router,
                            dict(gateway_id=upstream.anthropic_id, api_key=upstream.key)))['provider']
    with pytest.raises(ValueError, match='Codex.*OpenAI'):
        gb.bind_cli(db, dict(engine='codex', provider_id=anthropic['id']))
    with pytest.raises(ValueError, match='Claude.*Anthropic'):
        gb.bind_cli(db, dict(engine='claude', provider_id=provider['id']))
    rule = hub.home / '.agents/AGENTS.md'
    rule.parent.mkdir()
    rule.write_text('共享规则')
    quota = usage_core.QuotaInspector(hub.router, db)
    ids = {}
    for engine, rel in gb.CONFIG.items():
        channel = anthropic if engine == 'claude' else provider
        default = hub.home / rel
        default.parent.mkdir(parents=True)
        default.write_text('默认账号原文')
        args = dict(engine=engine, provider_id=channel['id'], activate=True, name='专用账号')
        with pytest.raises(ValueError):
            gb.bind_cli(db, dict(args, account_id='default'))
        account = ids[engine] = gb.bind_cli(db, args)
        assert ea.active(db, engine) == account
        row = gb.binding(db, engine)
        home = ea.home(engine, account, hub.home)
        target = home / rel
        assert all(stat.S_IMODE(p.stat().st_mode) == 0o700 for p in (home, target.parent, home / rel.split('/')[0]))
        assert stat.S_IMODE(target.stat().st_mode) == 0o600
        env = ea.environment({'HOME': str(hub.home), 'http_proxy': '旧出口', 'HTTPS_PROXY': '旧出口'}, engine, account)
        model = gb.configure_env(db, engine, env, '')
        assert gb.local_gateway(db, engine) and env['HOME'] == str(home)
        assert gb.direct_env(env) is env and 'http_proxy' not in env and 'HTTPS_PROXY' not in env
        assert env.get(gb.KEY_ENV) == upstream.key or env.get('ANTHROPIC_AUTH_TOKEN') == upstream.key
        if engine in ('codex', 'claude'):
            assert (target.parent / ('AGENTS.md' if engine == 'codex' else 'CLAUDE.md')).readlink() == rule
        if engine == 'codex':
            cfg = tomllib.loads(target.read_text())
            spec = cfg['model_providers'][cfg['model_provider']]
            assert cfg['model'] == model and spec['wire_api'] == 'responses' and env[spec['env_key']] == upstream.key
        elif engine == 'claude':
            assert env['ANTHROPIC_BASE_URL'] + '/v1/messages' == upstream.anthropic_url + '/v1/messages'
            assert env['CLAUDE_CONFIG_DIR'] == str(target.parent) and model == row['model']
        elif engine == 'droid':
            cfg = json.loads(target.read_text())['customModels'][0]
            assert cfg['apiKeyHelper'].endswith(gb.KEY_ENV) and upstream.key not in target.read_text()
            assert model.startswith('custom:')
        else:
            config = json.loads(target.read_text())['providers']['tailai_gateway']
            assert env[config['apiKey']] == upstream.key and embedded_engines.has_local_auth(engine, home)
            assert model == 'tailai_gateway/model-one'
        if engine != 'pi':
            card = public(asyncio.run(getattr(quota, '_inspect_' + engine + '_quota')(home)), upstream)
            assert card['logged_in'] and card['source'] == '网关通道'
            assert (card['plan'], card['account'], card['note']) == (channel['name'], row['name'], gb.account_note(row))
    upstream.models = ['model-two']
    public(asyncio.run(gb.sync_gateway_provider(db, hub.router, provider['id'])), upstream)
    public(asyncio.run(gb.sync_gateway_provider(db, hub.router, anthropic['id'])), upstream)
    monkeypatch.setattr(cli, 'get_runner_user_env', lambda: ({'HOME': str(hub.home)}, None))
    monkeypatch.setattr(asyncio, 'create_subprocess_exec', AsyncMock(side_effect=OSError('模拟无客户端')))
    status = {s['id']: s for s in asyncio.run(hub.runner.inspect_engines_status(force=True))}
    for engine, account in ids.items():
        row = gb.binding(db, engine)
        assert row['model'] == 'model-two' and status[engine]['logged_in']
        assert status[engine]['preset_models'] == [dict(id=gb.cli_model(engine, row), label='model-two')]
        target = ea.home(engine, account, hub.home) / gb.CONFIG[engine]
        if engine != 'claude':
            assert 'model-two' in target.read_text() and 'model-one' not in target.read_text()
        gb.unbind_cli(db, engine, account)
        assert ea.active(db, engine) == ea.DEFAULT and gb.binding(db, engine) is None
        assert not target.exists() and (hub.home / gb.CONFIG[engine]).read_text() == '默认账号原文'
    assert rule.read_text() == '共享规则'


def test_account_panel_save_direct_key_then_bind(hub, monkeypatch):
    monkeypatch.setattr(cp.socket, 'getaddrinfo', lambda *a, **kw: [])
    monkeypatch.setattr(hub.runner, 'inspect_engines_status', AsyncMock(return_value=[]))
    model = 'gpt-fixture-model'
    secret = uuid.uuid4().hex
    client = TestClient(build_api_app(hub.db, hub.router, hub.runner),
                        headers={'X-Real-IP': '100.64.10.10'}, client=('127.0.0.1', 50000))
    saved = client.post('/api/custom-providers', json=dict(name='直配账号', base_url='https://api.openai.com/v1',
                        api_key=secret, protocol='openai-responses', models=[model], default_model=model))
    assert saved.status_code == 200 and secret not in saved.text
    channel = saved.json()['provider']
    assert channel['id'] != cp.OFFICIAL_ID and channel['models'] == [model]
    assert hub.db.get_setting(cp.OFFICIAL_SETTING) is None
    request = dict(provider_id=channel['id'], engine='codex', model=model, name='直配账号', activate=True)
    res = client.post('/api/gateways/bind-cli', json=request)
    assert res.status_code == 200 and secret not in res.text
    result = res.json()
    account = result['account_id']
    assert result['engine_accounts']['codex']['active'] == account
    assert result['gateway_bindings']['codex'][account]['provider_id'] == channel['id']
    with ea.bound(hub.db):
        env = ea.environment({'HOME': str(hub.home)}, 'codex', account)
        assert gb.configure_env(hub.db, 'codex', env, '') == model
        assert env[gb.KEY_ENV] == secret
    config = (ea.ROOT / 'codex' / account / '.codex/config.toml').read_text()
    assert 'wire_api = "responses"' in config and secret not in config


def test_snapshot_warms_only_after_fifteen_seconds(monkeypatch):
    from modules import swr

    now = 100.0
    monkeypatch.setattr(swr, 'time', SimpleNamespace(time=lambda: now))
    snap = swr.Snapshot('warm', 60)

    async def exercise():
        nonlocal now
        started, release = asyncio.Event(), asyncio.Event()

        async def refresh():
            started.set()
            await release.wait()
            return '新快照'

        collect = AsyncMock(side_effect=refresh)
        initial = lambda: '旧快照'
        snap.value, snap.updated = initial(), now
        now += 14.99
        assert await snap.get(initial, collect, warm_after=15) == '旧快照'
        assert snap.task is None
        collect.assert_not_called()

        now = 115.0
        assert await asyncio.wait_for(snap.get(initial, collect, warm_after=15), 1) == '旧快照'
        await asyncio.wait_for(started.wait(), 1)
        task = snap.task
        assert task is not None and not task.done() and snap.value == '旧快照'
        assert await snap.get(initial, collect, warm_after=15) == '旧快照'
        forced = asyncio.create_task(snap.get(initial, collect, force=True))
        await asyncio.sleep(0)
        assert snap.task is task and not forced.done()
        release.set()
        assert await asyncio.wait_for(forced, 1) == '新快照'
        assert snap.value == '新快照' and snap.updated == now
        collect.assert_awaited_once()

    asyncio.run(exercise())


