"""本机网关发现、渠道导入和原生 CLI 独立账号。"""
from __future__ import annotations

import asyncio
import json
import os
import tempfile
import time
from hashlib import sha256
from pathlib import Path

import httpx
from fastapi import HTTPException, Request

from . import custom_providers as cp
from . import engine_accounts as ea
from . import codex_server
from .config import HOME_DIR, local_gateway_specs, resolve_effective_exit_id

BINDINGS = 'engine_account_gateway_bindings_v1'
CONFIG = {'codex': '.codex/config.toml', 'claude': '.claude/settings.json',
          'droid': '.factory/settings.json', 'pi': '.pi/agent/models.json'}
KEY_ENV = 'TAILAI_GATEWAY_API_KEY'
OPENAI_PROTOCOLS = ('openai', 'responses', 'openai-responses')


def bindings(db):
    return (db.get_setting(BINDINGS) or {}) if db else {}


def binding(db, engine):
    if engine in CONFIG and (account := ea.active(db, engine)) != ea.DEFAULT:
        return bindings(db).get(engine, {}).get(account)


def provider_for_engine(db, engine, include_secret=False):
    row = binding(db, engine)
    if row:
        return cp.get_custom_provider(db, row['provider_id'], include_secret=include_secret)


def local_gateway(db, engine, provider=None):
    row = provider or binding(db, engine)
    return bool(row and cp.uses_direct_gateway_access(row['base_url']))


def effective_exit(db, engine, choice='auto', provider=None):
    row = provider or provider_for_engine(db, engine)
    if local_gateway(db, engine, row):
        return 'direct'
    if row and (engine.startswith('custom_') or (choice or 'auto').strip() == 'auto'):
        return resolve_effective_exit_id(choice, row['id'], row.get('default_exit'))
    return resolve_effective_exit_id(choice, engine)


def account_note(row):
    return f"{row.get('source') or '自定义渠道'} · {row['provider_name']} · {row['name']}"


def direct_env(env):
    # 整个原生进程使用直连环境，兼容忽略 NO_PROXY 的客户端。
    for key in ('HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY'):
        env.pop(key, None)
        env.pop(key.lower(), None)
    env['NO_PROXY'] = env['no_proxy'] = '127.0.0.1,localhost,::1'
    return env


def _model_catalog(row, models=None):
    return list(dict.fromkeys([row['model'], *(models if models is not None else row.get('models', []))]))


def cli_model(engine, row, raw=None):
    raw = raw or row['model']
    if engine == 'droid':
        return f"custom:TailAI-Gateway-{_model_catalog(row).index(raw)}"
    if engine == 'pi':
        return 'tailai_gateway/' + raw
    return raw


def resolve_raw_model(db, engine, model):
    row = binding(db, engine)
    if not row:
        return model
    selected = (model or '').strip() or row['model']
    if engine == 'pi':
        return selected.removeprefix('tailai_gateway/')
    if engine == 'droid':
        for raw in _model_catalog(row):
            if selected in (raw, cli_model(engine, row, raw)):
                return raw
        raise ValueError('所选 Droid 模型不在此账号绑定的渠道目录中')
    return selected


def engine_status(db, engine):
    row = binding(db, engine)
    if not row:
        return {}
    provider = provider_for_engine(db, engine)
    models = _model_catalog(row, provider['models'] if provider else None)
    catalog_row = dict(row, models=models)
    preset = [dict(id=cli_model(engine, catalog_row, raw), label=raw) for raw in models]
    if len(preset) > 1:
        preset[0]['tag'] = '默认'
    public = {field: row.get(field, '') for field in ('name', 'provider_id', 'provider_name', 'protocol', 'source')}
    return dict(logged_in=True, auth_detail=account_note(row), default_model=cli_model(engine, row),
                default_exit=effective_exit(db, engine, provider=provider),
                gateway_binding=dict(public, account_id=ea.active(db, engine)), preset_models=preset)


def configure_env(db, engine, env, model):
    row = binding(db, engine)
    if not row:
        return model
    provider = provider_for_engine(db, engine, include_secret=True)
    if not provider or not provider['api_key']:
        raise ValueError('绑定渠道已失效')
    if any(row[field] != provider[field] for field in ('base_url', 'protocol')):
        raise ValueError('绑定渠道的地址或协议已变更，请先同步账号配置')
    validate_protocol(engine, row['protocol'])
    selected = cli_model(engine, row, resolve_raw_model(db, engine, model))
    if engine == 'claude':
        env.update(CLAUDE_CONFIG_DIR=str(Path(env['HOME']) / '.claude'),
                   ANTHROPIC_BASE_URL=cp.normalize_anthropic_base(row['base_url']),
                   ANTHROPIC_AUTH_TOKEN=provider['api_key'], CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC='1')
    else:
        env[KEY_ENV] = provider['api_key']
    if engine == 'codex':
        for key in ('OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OPENAI_ORG_ID', 'CODEX_API_KEY'):
            env.pop(key, None)
        env['CODEX_HOME'] = str(Path(env['HOME']) / '.codex')
        env['TAILAI_GATEWAY_REV'] = f"{row['provider_id']}:{row.get('updated_at', 0)}"
    return selected


def billing_fields(db, engine, provider, model):
    return dict(billing_provider_id=provider['id'], billing_provider_name=provider['name'],
                billing_model=model, account_id=ea.active(db, engine), executor=f'{engine}-cli')


def _config(engine, row, key=None):
    model, base, proto = row['model'], row['base_url'], row['protocol']
    anthropic = proto == 'anthropic'
    responses = proto in ('openai-responses', 'responses')
    url = cp.normalize_anthropic_base(base) if anthropic else cp.normalize_openai_v1_base(base)
    if engine == 'codex':
        return (f'model = {json.dumps(model, ensure_ascii=False)}\nmodel_provider = "tailai_gateway"\n'
                '\n[model_providers.tailai_gateway]\nname = "TailAI Gateway"\n'
                f'base_url = {json.dumps(cp.normalize_openai_v1_base(base), ensure_ascii=False)}\n'
                'wire_api = "responses"\nsupports_websockets = false\nenv_key = "TAILAI_GATEWAY_API_KEY"\n')
    if engine == 'claude':
        obj = {'hasCompletedOnboarding': True}
    elif engine == 'pi':
        api = 'anthropic-messages' if anthropic else 'openai-responses' if responses else 'openai-completions'
        obj = {'providers': {'tailai_gateway': {'baseUrl': url, 'apiKey': KEY_ENV, 'api': api,
                                                'models': [{'id': raw, 'name': raw} for raw in _model_catalog(row)]}}}
    else:
        api = 'anthropic' if anthropic else 'openai' if responses else 'generic-chat-completion-api'
        obj = {'customModels': [{'displayName': 'TailAI Gateway', 'model': raw, 'baseUrl': url,
                                 'apiKeyHelper': f'/usr/bin/printenv {KEY_ENV}', 'provider': api}
                                for raw in _model_catalog(row)]}
    return json.dumps(obj, indent=2, ensure_ascii=False) + '\n'


def _paths(engine, account):
    if engine not in CONFIG or account == ea.DEFAULT:
        raise ValueError('请选择独立网关账号')
    home = ea.home(engine, account, HOME_DIR)
    path = home / CONFIG[engine]
    if path.parent.resolve() != path.parent or path.is_symlink():
        raise ValueError('网关配置路径含异常软链')
    return home, path


def _write_config(engine, account, row):
    home, path = _paths(engine, account)
    directory = home
    for part in path.parent.relative_to(home).parts:
        directory = directory / part
        directory.mkdir(exist_ok=True, mode=0o700)
        directory.chmod(0o700)
    rule = {'codex': 'AGENTS.md', 'claude': 'CLAUDE.md'}.get(engine)
    if rule:
        link = path.parent / rule
        target = HOME_DIR / '.agents/AGENTS.md'
        if not link.is_symlink() and not link.exists():
            link.symlink_to(target)
        if not link.is_symlink() or link.readlink() != target:
            raise ValueError('账号规则路径已被占用')
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf8', dir=path.parent, delete=False) as tmp:
        try:
            tmp.write(_config(engine, row))
            tmp.flush()
            os.replace(tmp.name, path)
        finally:
            Path(tmp.name).unlink(missing_ok=True)


def validate_protocol(engine, protocol):
    if engine == 'codex' and protocol not in OPENAI_PROTOCOLS:
        raise ValueError('Codex 仅支持 OpenAI / Responses 协议，无法绑定此渠道')
    if engine == 'claude' and protocol != 'anthropic':
        raise ValueError('Claude 仅支持 Anthropic 协议，无法绑定此渠道')
    if protocol not in (*OPENAI_PROTOCOLS, 'anthropic'):
        raise ValueError('不支持的渠道协议')


def bind_cli(db, body):
    engine = body.get('engine')
    if not isinstance(engine, str) or engine not in CONFIG:
        raise ValueError('不支持的 CLI 引擎')
    if body.get('account_id') == ea.DEFAULT or body.get('account') == ea.DEFAULT:
        raise ValueError('请选择独立网关账号')
    provider = cp.get_custom_provider(db, body.get('provider_id'))
    if not provider:
        raise ValueError('渠道不存在')
    validate_protocol(engine, provider['protocol'])
    name = str(body.get('name') or provider['name']).strip()
    explicit_model = str(body.get('model') or '').strip()
    models = provider['models']
    model = explicit_model or provider['default_model'].strip() or next(iter(models), '')
    if not model or (explicit_model and models and model not in models):
        raise ValueError('请先同步模型或指定渠道支持的模型')
    if not provider['api_key']:
        raise ValueError('渠道尚未配置密钥')
    if any(provider['api_key'] in text for text in (model, name, provider['name'], provider['base_url'], *models)):
        raise ValueError('账号公开字段包含凭据')
    meta = bindings(db)
    group = ea.accounts(db, engine)
    item = next((item for item in group['items'] if item['name'] == name), None)
    if item and (item['id'] == ea.DEFAULT or item['id'] not in meta.get(engine, {})):
        raise ValueError('该备注属于其他账号，请使用独立备注')
    if item and meta[engine][item['id']]['provider_id'] != provider['id']:
        raise ValueError('该账号已绑定其他渠道')
    created = item is None
    old_index = ea.registry(db)
    if not item:
        item = ea.change(db, engine, name=name)['items'][-1]
    account = item['id']
    row = dict(name=name, provider_id=provider['id'], provider_name=provider['name'], source=provider.get('source', ''),
               protocol=provider['protocol'], base_url=provider['base_url'], model=model,
               models=list(dict.fromkeys([model, *models])), default_exit=provider['default_exit'], updated_at=time.time())
    try:
        _write_config(engine, account, row)
        meta.setdefault(engine, {})[account] = row
        db.set_setting(BINDINGS, meta)
    except Exception:
        if created:
            db.set_setting(ea.INDEX, old_index)
        raise
    if body.get('activate') is True:
        ea.change(db, engine, activate=account)
    return account


def unbind_cli(db, engine, account):
    meta = bindings(db)
    if account == ea.DEFAULT or account not in meta.get(engine, {}):
        raise ValueError('网关绑定不存在')
    _, path = _paths(engine, account)
    path.unlink(missing_ok=True)
    index = ea.registry(db)
    group = index[engine]
    if group['active'] == account:
        group['active'] = ea.DEFAULT
    group['items'] = [item for item in group['items'] if item['id'] != account]
    db.set_setting(ea.INDEX, index)
    del meta[engine][account]
    db.set_setting(BINDINGS, meta)


def find_bindings_for_provider(db, provider_id):
    return [(engine, account, row) for engine, accounts in bindings(db).items()
            for account, row in accounts.items() if row['provider_id'] == provider_id]


def unbind_provider(db, provider_id):
    matches = find_bindings_for_provider(db, provider_id)
    for engine, account, _ in matches:
        _paths(engine, account)
    for engine, account, _ in matches:
        unbind_cli(db, engine, account)
    return list(dict.fromkeys(engine for engine, _, _ in matches))


def sync_accounts(db, provider):
    matches = find_bindings_for_provider(db, provider['id'])
    for engine, account, _ in matches:
        validate_protocol(engine, provider['protocol'])
        _paths(engine, account)
    for engine, _, row in matches:
        models = provider['models']
        model = row['model']
        if models and model not in models:
            model = provider['default_model'] if provider['default_model'] in models else models[0]
        bind_cli(db, dict(engine=engine, provider_id=provider['id'], name=row['name'], model=model))


class GatewayUnavailable(ValueError):
    pass


LOCAL_SOURCE = 'local-gateway'
NO_AUTH = 'tailai-local-no-auth'


def _configured():
    return {sha256(row['base_url'].encode()).hexdigest()[:16]: row for row in local_gateway_specs()}


async def _models(client, gateway, key=''):
    base, protocol = gateway['base_url'], gateway['protocol']
    headers = {'Accept': 'application/json'}
    if protocol == 'anthropic':
        url = cp.normalize_anthropic_base(base) + '/v1/models'
        headers['anthropic-version'] = '2023-06-01'
        if key:
            headers['x-api-key'] = key
    else:
        url = cp.normalize_openai_v1_base(base) + '/models'
        if key:
            headers['Authorization'] = 'Bearer ' + key
    try:
        async with asyncio.timeout(5):
            response = await client.get(url, headers=headers)
            if response.status_code in (401, 403):
                raise GatewayUnavailable('需要网关 API Key')
            if response.status_code != 200:
                raise GatewayUnavailable(f'模型目录返回 HTTP {response.status_code}')
            payload = response.json()
            rows = payload.get('data', payload.get('models')) if isinstance(payload, dict) else payload
            if not isinstance(rows, list):
                raise GatewayUnavailable('无效的模型目录')
    except (TimeoutError, httpx.HTTPError, json.JSONDecodeError, UnicodeError):
        raise GatewayUnavailable('无法读取网关模型目录') from None
    models = []
    for row in rows:
        model = row.get('id') if isinstance(row, dict) else row
        if isinstance(model, str) and model.strip() and model.isprintable() and (not key or key not in model):
            models.append(model.strip())
    return list(dict.fromkeys(models))[:300]


def _client():
    return httpx.AsyncClient(timeout=4, trust_env=False, follow_redirects=False)


async def discover_gateways(db, force=False):
    configured = _configured()
    cached = getattr(db, '_gateway_discovery', None)
    if force or cached is None or cached[1] != configured or time.monotonic() - cached[0] >= 20:
        async with _client() as client:
            async def probe(gateway_id, row):
                try:
                    models = await _models(client, row)
                    return dict(row, id=gateway_id, available=True, models=models)
                except GatewayUnavailable as exc:
                    return dict(row, id=gateway_id, available=False, models=[], error=str(exc))
            gateways = await asyncio.gather(*(probe(gid, row) for gid, row in configured.items()))
        db._gateway_discovery = (time.monotonic(), configured, gateways)
    else:
        gateways = cached[2]
    imported = [p for p in cp.list_custom_providers(db) if p.get('source') == LOCAL_SOURCE]
    return dict(gateways=gateways, imported=imported, gateway_bindings=bindings(db))


async def usage_gateways_snapshot(db, force=False):
    return {'gateways': (await discover_gateways(db, force))['gateways']}


async def import_gateway_provider(db, exit_router, body):
    gateway_id = body.get('gateway_id')
    gateway = _configured().get(gateway_id) if isinstance(gateway_id, str) else None
    if not gateway:
        raise ValueError('请选择服务端配置的网关')
    protocol = body.get('protocol') or gateway['protocol']
    if protocol not in ('openai', 'openai-responses', 'anthropic'):
        raise ValueError('不支持的网关协议')
    base = gateway['base_url']
    name = str(body.get('name') or gateway['name']).strip()
    key = body.get('api_key', '')
    if not isinstance(key, str) or (key and (not key.isascii() or not key.isprintable())):
        raise ValueError('无效的网关 API Key')
    key = key.strip()
    if key and any(key in text for text in (name, base)):
        raise ValueError('渠道公开字段包含凭据')
    async with _client() as client:
        models = await _models(client, dict(gateway, protocol=protocol), key)
    previous = next((p for p in cp.list_custom_providers(db, include_secret=True)
                     if p.get('source') == LOCAL_SOURCE and p['base_url'] == base
                     and p['protocol'] == protocol and p['api_key'] == (key or NO_AUTH)), {})
    default = previous.get('default_model', '')
    saved = cp.upsert_custom_provider(db, name, base, key or NO_AUTH, protocol, 'direct', models,
                                      default if default in models else '', previous.get('id', ''),
                                      source=LOCAL_SOURCE, gateway_meta={'gateway_id': gateway_id})
    sync_accounts(db, saved)
    return dict(ok=True, provider=saved)


async def sync_gateway_provider(db, exit_router, provider_id):
    provider = cp.get_custom_provider(db, provider_id)
    if not provider or provider.get('source') != LOCAL_SOURCE or not cp.is_configured_gateway_url(provider['base_url']):
        raise ValueError('找不到已配置的网关渠道')
    key = provider['api_key']
    async with _client() as client:
        models = await _models(client, provider, '' if key == NO_AUTH else key)
    if cp.get_custom_provider(db, provider_id) != provider:
        raise ValueError('同步期间渠道已变更，请重试')
    default = provider['default_model']
    saved = cp.upsert_custom_provider(db, provider['name'], provider['base_url'], key,
                                      provider['protocol'], 'direct', models,
                                      default if default in models else '', provider_id)
    sync_accounts(db, saved)
    return dict(ok=True, provider=saved, gateway_bindings=bindings(db))


def register_gateway_routes(app, db, runner, quota_inspector, exit_router, usage_gateways):
    async def mutation_response(result, switched_engine=None):
        await codex_server.close_codex_pool()
        usage_gateways.invalidate()
        runner.invalidate_auth_cache()
        quota_inspector.invalidate_cache()
        if switched_engine:
            runner.broadcast_global(dict(type='engine_account_changed', engine=switched_engine,
                                         group=ea.accounts(db, switched_engine)))
        engines = await runner.inspect_engines_status(force=True)
        return dict(result, custom_providers=cp.list_custom_providers(db, include_secret=False),
                    engine_accounts=ea.registry(db), gateway_bindings=bindings(db), engines=engines)

    async def payload(request):
        try:
            body = await request.json()
        except ValueError:
            body = None
        if not isinstance(body, dict):
            raise HTTPException(400, '请求体必须为 JSON 对象')
        return body

    @app.get('/api/gateways/discover')
    async def discover(force: bool = False):
        return await discover_gateways(db, force)

    @app.post('/api/gateways/import')
    async def import_provider(request: Request):
        try:
            result = await import_gateway_provider(db, exit_router, await payload(request))
        except GatewayUnavailable as exc:
            raise HTTPException(502, str(exc)) from None
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        return await mutation_response(result)

    @app.post('/api/gateways/sync/{provider_id}')
    async def sync(provider_id: str):
        try:
            result = await sync_gateway_provider(db, exit_router, provider_id)
        except GatewayUnavailable as exc:
            raise HTTPException(502, str(exc)) from None
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        return await mutation_response(result)

    @app.post('/api/gateways/bind-cli')
    async def bind(request: Request):
        try:
            body = await payload(request)
            before = ea.registry(db)
            account = bind_cli(db, body)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        engine = body['engine']
        switched = body.get('activate') is True and before.get(engine, {}).get('active', ea.DEFAULT) != account
        return await mutation_response(dict(ok=True, account_id=account), engine if switched else None)

    @app.delete('/api/gateways/bind-cli/{engine}/{account_id}')
    async def unbind(engine: str, account_id: str):
        try:
            switched = ea.accounts(db, engine)['active'] == account_id
            unbind_cli(db, engine, account_id)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        return await mutation_response(dict(ok=True), engine if switched else None)
