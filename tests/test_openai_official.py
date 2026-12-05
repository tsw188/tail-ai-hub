import asyncio
import json

import httpx
from fastapi.testclient import TestClient

from modules import custom_providers as cp
from modules.cli_runners import StreamTurnAccumulator, ThreadRunManager
from modules.db import HubDatabase
from modules.exit_proxy import LocalExitProxyRouter
from modules.http_routes import build_api_app


def test_official_channel(tmp_path, monkeypatch):
    db = HubDatabase(tmp_path / 'test.db')
    router = LocalExitProxyRouter(port=0)
    runner = ThreadRunManager(db, router)
    async def specs(force=False):
        return [cp.build_dynamic_engine_spec(p) for p in cp.list_custom_providers(db)]
    monkeypatch.setattr(runner, 'inspect_engines_status', specs)
    client = TestClient(build_api_app(db, router, runner), client=('127.0.0.1', 50000),
                        headers={'X-Real-IP': '100.64.10.10'})
    calls = []
    secret = 'test-only-official-credential'
    def upstream(req):
        assert req.url.host == 'api.openai.com' and req.url.scheme == 'https'
        calls.append(req.url.path)
        if req.headers['Authorization'] != 'Bearer ' + secret:
            return httpx.Response(401, text=req.headers['Authorization'])
        if req.url.path == '/v1/models':
            assert 'x-api-key' not in req.headers
            return httpx.Response(200, json={'data': [{'id': m} for m in ('gpt-4.1-mini', 'tts-1')]})
        assert req.url.path == '/v1/chat/completions' and json.loads(req.content)['model'] == 'gpt-4.1-mini'
        return httpx.Response(200, headers={'content-type': 'text/event-stream'},
                              text='data: {"choices":[{"delta":{"content":"OK"}}]}\n\ndata: [DONE]\n\n')
    transport = httpx.MockTransport(upstream)
    http_client = httpx.AsyncClient
    monkeypatch.setattr(cp.httpx, 'AsyncClient', lambda **kwargs: http_client(transport=transport))
    monkeypatch.setattr(cp.socket, 'getaddrinfo', lambda *args, **kwargs: [])
    api = '/api/providers/openai-official'
    saved = client.post(api, json={'api_key': secret})
    assert saved.status_code == 200 and secret not in saved.text
    provider, = saved.json()['custom_providers']
    assert provider['models'] == ['gpt-4.1-mini'] and cp.official_provider(db)['id'] == cp.OFFICIAL_ID
    assert db.get_setting(cp.CUSTOM_PROVIDERS_KEY) is None
    failed = client.post(api, json={'api_key': 'invalid-test-credential'})
    assert failed.status_code == 502 and 'invalid-test-credential' not in failed.text
    assert client.post(api, json={}).status_code == 200
    assert client.post(api, json={'base_url': 'https://example.com'}).status_code == 400
    for path, field in [('/api/custom-providers', 'id'), ('/api/custom-providers/fetch-models', 'provider_id')]:
        assert client.post(path, json={field: cp.OFFICIAL_ID, 'base_url': 'https://example.com'}).status_code == 400
    acc = StreamTurnAccumulator(cp.OFFICIAL_ID)
    rc, _ = asyncio.run(cp.run_openai_chat_agent_turn(cp.get_custom_provider(db, cp.OFFICIAL_ID), '', '',
                        '测试', str(tmp_path), 'plan', None, acc, lambda: None, lambda: False))
    assert rc == 0 and acc.content == 'OK' and calls == ['/v1/models'] * 3 + ['/v1/chat/completions']
    assert client.delete('/api/custom-providers/' + cp.OFFICIAL_ID).json()['custom_providers'] == []
    assert not cp.get_custom_provider(db, cp.OFFICIAL_ID)


def _responses_sse(*events):
    return httpx.Response(200, headers={'content-type': 'text/event-stream'},
                          text=''.join(f'data: {json.dumps(event)}\n\n' for event in events))


def test_official_responses_tool_round_trip(tmp_path, monkeypatch):
    (tmp_path / 'probe.txt').write_text('TAILAI_PROBE\n')
    requests = []
    reasoning = {'type': 'reasoning', 'id': 'rs_test', 'summary': [], 'encrypted_content': 'opaque'}
    call = {'type': 'function_call', 'id': 'fc_test', 'call_id': 'call_probe', 'name': 'read_file',
            'arguments': '{"path":"probe.txt","start_line":1,"end_line":1}', 'status': 'completed'}
    usage = {'input_tokens': 30, 'output_tokens': 12, 'output_tokens_details': {'reasoning_tokens': 8}}

    def upstream(req):
        assert str(req.url) == cp.OFFICIAL_BASE + '/responses'
        body = json.loads(req.content)
        requests.append(body)
        assert body['model'] == 'gpt-5.4-mini' and body['reasoning'] == {'effort': 'xhigh'}
        assert body['store'] is False and body['include'] == ['reasoning.encrypted_content']
        assert 'messages' not in body and 'reasoning_effort' not in body
        tools = {tool['name']: tool for tool in body['tools']}
        assert 'run_command' not in tools and 'write_file' not in tools
        assert tools['read_file']['type'] == 'function' and tools['read_file']['strict'] is False
        assert body['input'][0]['content'] == [{'type': 'input_text', 'text': '读取测试文件'}]
        if len(requests) == 1:
            return _responses_sse(
                {'type': 'response.output_item.added', 'output_index': 1, 'item': dict(call, arguments='')},
                {'type': 'response.function_call_arguments.delta', 'output_index': 1, 'delta': call['arguments']},
                {'type': 'response.output_item.done', 'output_index': 1, 'item': call},
                {'type': 'response.completed', 'response': {'output': [reasoning, call], 'usage': usage}},
            )
        assert len(requests) == 2
        assert body['input'][1:] == [reasoning, call, {'type': 'function_call_output', 'call_id': 'call_probe',
                                                       'output': '1: TAILAI_PROBE'}]
        return _responses_sse(
            {'type': 'response.output_text.delta', 'delta': '读取成功'},
            {'type': 'response.completed', 'response': {'output': [], 'usage': usage}},
        )

    http_client = httpx.AsyncClient
    monkeypatch.setattr(cp.httpx, 'AsyncClient', lambda **kwargs: http_client(transport=httpx.MockTransport(upstream)))
    acc = StreamTurnAccumulator(cp.OFFICIAL_ID)
    provider = dict(id=cp.OFFICIAL_ID, protocol='openai-responses', base_url=cp.OFFICIAL_BASE, api_key='test-only',
                    default_model='gpt-5.4-mini')
    rc, err = asyncio.run(cp.run_openai_chat_agent_turn(provider, '', 'xhigh', '读取测试文件', str(tmp_path),
                                                        'plan', None, acc, lambda: None, lambda: False))
    assert (rc, err) == (0, '') and acc.content == '读取成功'
    tool, = acc.tool_events
    assert tool['status'] == 'done' and tool['output'] == '1: TAILAI_PROBE'
    assert len(requests) == 2


def test_official_rejection_does_not_drop_tools(tmp_path, monkeypatch):
    secret = 'test-only-do-not-display'
    paths = []

    def upstream(req):
        paths.append(req.url.path)
        body = json.loads(req.content)
        assert body['tools'] and 'reasoning' not in body and 'reasoning_effort' not in body
        return httpx.Response(400, json={'error': {'message': f'reasoning and tools are not supported: {secret}'}})

    http_client = httpx.AsyncClient
    monkeypatch.setattr(cp.httpx, 'AsyncClient', lambda **kwargs: http_client(transport=httpx.MockTransport(upstream)))
    provider = dict(id=cp.OFFICIAL_ID, protocol='openai', base_url=cp.OFFICIAL_BASE, api_key=secret)
    for protocol, path in [('openai-responses', '/v1/responses'), ('openai', '/v1/chat/completions')]:
        provider['protocol'] = protocol
        acc = StreamTurnAccumulator(cp.OFFICIAL_ID)
        rc, err = asyncio.run(cp.run_openai_chat_agent_turn(provider, 'gpt-5.4', '', '测试', str(tmp_path),
                                                            'auto', None, acc, lambda: None, lambda: False))
        assert rc == 1 and 'HTTP 400' in err and '未降级为纯聊天' in err and secret not in err
        assert paths[-1:] == [path]
    assert paths == ['/v1/responses', '/v1/chat/completions']
