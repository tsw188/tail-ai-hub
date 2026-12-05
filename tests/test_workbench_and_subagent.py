import asyncio
import json
import os
import subprocess
import sys
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from modules import custom_providers as providers, subagent_harness as harness, workbench_ops as ops
from modules.cli_runners import StreamTurnAccumulator, build_cli_command
from modules.db import HubDatabase


@pytest.fixture
def workspace(tmp_path, monkeypatch):
    root = tmp_path / 'workspaces'
    default = root / 'default'
    default.mkdir(parents=True)
    home = tmp_path / 'home'
    source = home / '.agents/AGENTS.md'
    source.parent.mkdir(parents=True)
    source.write_text('全局原文')
    for key, value in dict(HOME_DIR=home, WORKSPACES_ROOT=root, GLOBAL_AGENTS_PATH=source,
                           RULES_BACKUP_DIR=tmp_path / 'backups/rules-history').items():
        monkeypatch.setattr(ops, key, value)
    return default


def test_rules_lifecycle(workspace):
    args = (str(workspace), [{'name': '测试', 'path': str(workspace)}])
    assert ops.inspect_rules_bundle(*args)['workspace']['mode'] == 'missing'
    info = ops.save_rules_content('workspace', '补充', *args)['workspace']
    assert info['name'] == '测试' and info['mode'] == 'inherited' and info['content'] == ''
    assert info['is_symlink_to_global'] and info['local_supplement'] == '补充'
    for name in ('GEMINI.md', 'CLAUDE.md'):
        (workspace / name).symlink_to(ops.GLOBAL_AGENTS_PATH)
    result = ops.save_rules_content('workspace', '独立', *args, 'dedicated')
    assert result['workspace']['content'] == '独立' and ops.GLOBAL_AGENTS_PATH.read_text() == '全局原文'
    assert os.readlink(workspace / 'CLAUDE.md') == 'AGENTS.md'
    result = ops.save_rules_content('workspace', '', *args, 'inherit_global')
    assert Path(result['backup_path']).read_text() == '独立'
    assert (workspace / 'GEMINI.md').read_text() == '全局原文'
    assert ops.save_rules_content('global', '新全局', *args)['global_rules']['content'] == '新全局'
    assert all((ops.HOME_DIR / name).resolve() == ops.GLOBAL_AGENTS_PATH for name in ops._ALIASES)
    for number in range(32):
        ops.save_rules_content('workspace', str(number), *args, 'supplement')
    assert len(list(ops.RULES_BACKUP_DIR.iterdir())) == 30


def test_rules_protection(workspace, tmp_path):
    with pytest.raises(ValueError):
        ops.save_rules_content('global', '字'*128001, None, [])
    bad = workspace / 'AGENTS.local.md'
    bad.symlink_to(ops.GLOBAL_AGENTS_PATH)
    assert ops.local_rules_text(workspace) == ''
    with pytest.raises(ValueError):
        ops.save_rules_content('workspace', '不可写', workspace, [], 'supplement')
    external = tmp_path / 'outside-workspace.txt'
    external.write_text('示例')
    (workspace / 'AGENTS.md').symlink_to(external)
    with pytest.raises(ValueError):
        ops.inspect_rules_bundle(workspace, [])


def test_workspace_boundaries(workspace, tmp_path):
    outside = tmp_path / 'external'
    (workspace / 'escape').symlink_to(outside)
    assert ops.resolve_allowed_workspace(None, []) == workspace
    assert ops.resolve_allowed_workspace(outside, [{'path': str(outside)}]) == outside
    for path in ('/', '/etc', '/proc/self', '/sys', '/dev/null', '/boot', ops.HOME_DIR / '.ssh', ops.HOME_DIR / '.config', ops.HOME_DIR / '.codex'):
        with pytest.raises(ValueError, match='未授权'):
            ops.resolve_allowed_workspace(path, [{'path': str(path)}])
    for path in (outside, workspace / 'escape', outside / 'nested'):
        with pytest.raises(ValueError, match='未授权'):
            asyncio.run(ops.search_workspace_files(path, []))


@pytest.mark.parametrize('fallback', [True, False])
def test_file_search(workspace, monkeypatch, fallback):
    if fallback:
        monkeypatch.setenv('PATH', '/nonexistent')
    for name in ('ALpha.md', 'xalpha.md', 'alpha-dir/one', 'nested/a-l-p-h-a.md', '.git/alpha', 'node_modules/alpha'):
        path = workspace / name
        path.parent.mkdir(exist_ok=True)
        path.write_text('示例')
    (workspace / 'link').symlink_to(workspace / 'alpha-dir')
    rows = asyncio.run(ops.search_workspace_files(None, [], 'aLpHa'))
    assert [row['path'] for row in rows] == ['ALpha.md', 'xalpha.md', 'alpha-dir/one', 'nested/a-l-p-h-a.md']
    assert len(asyncio.run(ops.search_workspace_files(None, [], limit=2))) == 2


def git(ws, *args):
    return subprocess.run(['git', '-c', 'user.name=测试', '-c', 'user.email=test@example.invalid', '-C', str(ws), *args],
                          capture_output=True, check=True, timeout=5)


def test_git_review_and_worktree(workspace):
    assert not ops.inspect_workspace_git(None, [])['is_git']
    git(workspace, 'init', '-q')
    (workspace / 'tracked').write_text('之前\n')
    git(workspace, 'add', 'tracked')
    assert '+之前' in ops.inspect_workspace_git(None, [])['diff']
    with pytest.raises(ValueError):
        ops.create_git_worktree(None, [])
    git(workspace, 'commit', '-qm', '初始')
    (workspace / 'tracked').write_text('之后\n')
    (workspace / '新 文件').write_text('新增\n')
    (workspace / 'bin').write_bytes(b'a\0b')
    info = ops.inspect_workspace_git(None, [])
    assert info['summary'] == dict(changed=3, insertions=2, deletions=1)
    assert all(text in info['diff'] for text in ('-之前', '+之后', '+++ b/新 文件', '+新增'))
    assert '新增' not in ops.inspect_workspace_git(None, [], 'tracked')['diff']
    assert ops.inspect_workspace_git(None, [], max_diff_chars=5)['truncated']
    for path in ('--output=x', '../secret', '/etc/passwd'):
        with pytest.raises(ValueError):
            ops.inspect_workspace_git(None, [], path)
    (workspace / 'AGENTS.md').symlink_to(ops.GLOBAL_AGENTS_PATH)
    (workspace / 'AGENTS.local.md').write_text('额外')
    created = ops.create_git_worktree(None, [], '../fix:task')
    wt = Path(created['worktree_path'])
    assert wt.parent == workspace.parent / '.worktrees' and created['branch'].startswith('tailai/fix-task-')
    assert (wt / 'AGENTS.md').resolve() == ops.GLOBAL_AGENTS_PATH and (wt / 'AGENTS.local.md').read_text() == '额外'
    assert (wt / 'tracked').read_text() == '之前\n'


@pytest.mark.parametrize('alias,engine,model', [('openai','codex',''), ('Codex','codex',''),
    ('sonnet','claude','sonnet'), ('factory','droid',''), ('gemini','agy','')])
def test_harness_alias(alias, engine, model):
    assert harness.resolve_harness_spec(alias) == (engine, model, '')
    assert harness.resolve_harness_spec(alias, '显式', 'high') == (engine, '显式', 'high')


class Router:
    def __init__(self, ok=True):
        self.ok = ok

    async def before_turn(self, exit_id):
        return {'ok': self.ok}

    def build_cli_env(self, env, exit_id, pty_mode):
        return dict(env, TEST_EXIT=exit_id)


@pytest.mark.parametrize('parent,requested,expected', [('plan', 'auto', 'plan'), ('delegate', 'auto', 'auto'), ('delegate', 'delegate', 'auto')])
def test_subagent_native_stream_and_permission(workspace, monkeypatch, parent, requested, expected):
    from modules.config import DEFAULT_EXITS

    monkeypatch.setitem(DEFAULT_EXITS, 'upstream', {'id': 'upstream'})
    monkeypatch.setenv('https_proxy', 'http://127.0.0.1:3128')
    monkeypatch.setenv('TAILAI_SUBAGENT_DEPTH', '0')
    monkeypatch.setenv('TAILAI_PARENT_PERMISSION_MODE', parent)
    spawn = asyncio.create_subprocess_exec
    async def fake(*cmd, **kwargs):
        assert cmd[:2] == (harness.ENGINE_SPECS['codex']['binary'], 'exec') and 'gpt-5.4' in cmd
        assert ('read-only' in cmd) == (expected == 'plan')
        assert kwargs['env']['TAILAI_SUBAGENT_DEPTH'] == '1' and 'https_proxy' not in kwargs['env']
        return await spawn(sys.executable, '-c', 'import sys;sys.stdin.read();print("子任务结果")', **kwargs)
    monkeypatch.setattr(asyncio, 'create_subprocess_exec', fake)
    events = []
    report = asyncio.run(harness.run_harness_subagent('codex', '检查', str(workspace), requested, model='gpt-5.4',
                          exit_router=Router(), on_progress=events.append))
    assert report['ok'] and report['permission_mode'] == expected and '子任务结果' in report['formatted_report'] and events, report.get('error')
    monkeypatch.setitem(harness.ENGINE_SPECS['codex'], 'default_exit', 'upstream')
    blocked = asyncio.run(harness.run_harness_subagent('codex', '检查', str(workspace),
                          exit_router=Router(False)))
    assert not blocked['ok'] and '指定出口不可用' in blocked['error']
    monkeypatch.setenv('TAILAI_SUBAGENT_DEPTH', '2')
    assert '嵌套深度' in asyncio.run(harness.run_harness_subagent('codex', '', ''))['error']


@pytest.mark.parametrize('is_git', [False, True])
def test_subagent_change_evidence(workspace, monkeypatch, is_git):
    target = workspace / 'tracked.txt'
    target.write_text('initial')
    if is_git:
        git(workspace, 'init', '-q')
        git(workspace, 'add', '.')
        git(workspace, 'commit', '-qm', '初始')
    target.write_text('before')
    (workspace / 'unrelated').write_text('原有未跟踪文件')
    spawn = asyncio.create_subprocess_exec
    code = 'from pathlib import Path;Path("tracked.txt").write_text("change");print("完成")'
    async def fake(*args, **kwargs):
        return await spawn(sys.executable, '-c', code, **kwargs)
    monkeypatch.setattr(asyncio, 'create_subprocess_exec', fake)
    def run():
        return asyncio.run(harness.run_harness_subagent('codex', '测试', str(workspace), exit_router=Router(), subagent_depth=0))
    report = run()
    assert report['ok'] and report['changed_files'] == ['tracked.txt'] and report['change_summary']
    assert '【工作区客观变更】共 1 个文件：tracked.txt' in report['formatted_report']
    assert '【子代理自述】' in report['formatted_report']
    assert '+change' in report['diff_excerpt'] if is_git else report['diff_excerpt'] == ''
    code = 'print("完成")'
    report = run()
    assert report['changed_files'] == [] and '本次未检测到工作区文件变更' in report['formatted_report']


def test_inspect_diff_tool(workspace):
    def inspect(path=''):
        return asyncio.run(providers._exec_local_tool('inspect_diff', {'path': path}, str(workspace), False))
    assert '不是 Git 仓库' in inspect()[0]
    git(workspace, 'init', '-q')
    (workspace / 'demo').write_text('hello')
    text, error = inspect('demo')
    assert not error and '+hello' in json.loads(text)['diff']
    (workspace / 'outside').symlink_to(workspace.parent)
    for bad in ('../demo', '/etc', '-p', 'outside/demo', ['demo']):
        assert inspect(bad)[1]


@pytest.mark.parametrize('protocol', ['openai', 'responses'])
def test_delegate_requires_review(workspace, monkeypatch, protocol):
    git(workspace, 'init', '-q')
    async def child(*args, **kwargs):
        (workspace / 'demo').write_text('actual change')
        return dict(ok=True, changed_files=['demo'], formatted_report='【工作区客观变更】demo')
    monkeypatch.setattr(harness, 'run_harness_subagent', child)
    count = 0
    def handle(request):
        nonlocal count
        count += 1
        body = json.loads(request.content)
        history = body.get('input', body.get('messages'))
        last = history[-1].get('output') or history[-1].get('content')
        if count == 2:
            assert '[主审审查要求]' in last
        if count == 3:
            assert '尚未调用' in last and history[-2]['content'] == '跳过核查'
        if count == 4:
            assert '+actual change' in last
        if count in (1, 3):
            name, args = ('run_subagent', {'task': '测试'}) if count == 1 else ('inspect_diff', {'path': 'demo'})
            function = dict(name=name, arguments=json.dumps(args))
            message = dict(tool_calls=[dict(id=str(count), function=function)])
            event = dict(type='response.output_item.done', item=dict(type='function_call', call_id=str(count), **function))
        else:
            text = '跳过核查' if count == 2 else '审查结论：通过'
            message = dict(content=text)
            event = dict(type='response.output_text.delta', delta=text)
        if protocol == 'openai':
            return httpx.Response(200, json={'choices': [{'message': message}]})
        events = [event, dict(type='response.completed', response={})]
        return httpx.Response(200, headers={'content-type': 'text/event-stream'},
                              text=''.join('data: ' + json.dumps(item) + '\n\n' for item in events))
    client = httpx.AsyncClient(transport=httpx.MockTransport(handle))
    monkeypatch.setattr(providers.httpx, 'AsyncClient', lambda **kwargs: client)
    acc = StreamTurnAccumulator('custom')
    result = asyncio.run(providers.run_openai_chat_agent_turn(dict(protocol=protocol, base_url='https://example.test', api_key=''),
        'model', '', '检查', str(workspace), 'delegate', None, acc, lambda: None, lambda: False))
    assert result == (0, '') and count == 4 and acc.content == '审查结论：通过'


def test_subagent_cli_and_glm():
    with pytest.raises(ValueError):
        harness.resolve_harness_spec('不存在')
    script = Path(__file__).resolve().parents[1] / 'bin/tailai-subagent'
    output = subprocess.check_output([script, '--list'], timeout=8)
    assert {item['id'] for item in json.loads(output)} == set(harness.ALIASES)
    for effort in ('low', 'medium', 'high', 'max'):
        cmd, _ = build_cli_command('glm', '检查', '.', effort=effort)
        assert cmd[cmd.index('--effort')+1] == effort


def test_delegate_defaults(workspace, monkeypatch):
    from modules.cli_runners import _resolve_default_subagent, build_subagent_prompt_prefix
    from unittest.mock import AsyncMock
    db = HubDatabase(workspace / 'prefs.sqlite')
    db.set_setting('ui_prefs', {'default_subagent': 'factory'})
    monkeypatch.delenv('TAILAI_DEFAULT_SUBAGENT', raising=False)
    assert harness.resolve_default_subagent(db=db) == 'droid'
    monkeypatch.setenv('TAILAI_DEFAULT_SUBAGENT', 'anthropic')
    assert harness.resolve_default_subagent(db=db) == 'claude'
    assert harness.resolve_default_subagent('codex', db) == 'codex'
    assert _resolve_default_subagent(db) == 'droid' and _resolve_default_subagent(db, 'gemini') == 'agy'
    monkeypatch.setenv('TAILAI_PARENT_PERMISSION_MODE', 'delegate')
    child = AsyncMock(return_value={'ok': True, 'formatted_report': '完成'})
    monkeypatch.setattr(harness, 'run_harness_subagent', child)
    monkeypatch.setattr(sys, 'argv', ['tailai-subagent', '测试'])
    assert harness.main() == 0 and child.await_args.args[:4] == ('claude', '测试', os.getcwd(), 'auto')
    prefix = build_subagent_prompt_prefix('delegate', 'claude', '检查')
    assert '主审官' in prefix and 'Claude Code (claude)' in prefix and '--harness claude --cwd "$PWD" --mode auto' in prefix
    contract = build_subagent_prompt_prefix('delegate', 'claude', '检查', delegate_review_rounds=3)
    for required in ('派单执行', '客观核验', '严禁盲信', '审查结论：通过', '审查结论：不通过，打回重做', '打回 3 轮', '验收通过后'):
        assert required in contract
    assert not build_subagent_prompt_prefix('auto', 'agy', '检查')
    assert '--harness agy' in build_subagent_prompt_prefix('auto', 'agy', '请用子代理')
    db.close()


@pytest.mark.parametrize('mode,options,expected', [
    ('delegate', {}, 'auto'), ('delegate', {'read_only': True}, 'plan'), ('plan', {}, 'plan'),
    ('delegate', {'harness': 'agy'}, 'auto'), ('delegate', {'harness': None}, 'auto'), ('delegate', {'model': None, 'effort': None}, 'auto'),
])
def test_custom_delegate_tools(workspace, monkeypatch, mode, options, expected):
    from unittest.mock import AsyncMock
    child = AsyncMock(return_value={'ok': True, 'formatted_report': '子任务通过'})
    monkeypatch.setattr(harness, 'run_harness_subagent', child)
    def handle(request):
        body = json.loads(request.content)
        tools = {tool['function']['name']: tool['function'] for tool in body['tools']}
        assert set(tools) == {'run_subagent', 'read_file', 'list_dir', 'search_files', 'inspect_diff'}
        assert tools['run_subagent']['parameters']['required'] == ['task']
        if mode == 'delegate':
            assert '主审子做' in body['messages'][0]['content'] and 'claude' in body['messages'][0]['content']
        if child.await_count:
            assert '子任务通过' in body['messages'][-1]['content']
            msg = {'content': '完成'}
        else:
            msg = {'tool_calls': [{'id': 'child', 'function': {'name': 'run_subagent', 'arguments': json.dumps({'task': '测试', **options})}}]}
        return httpx.Response(200, json={'choices': [{'message': msg}]})
    client = httpx.AsyncClient(transport=httpx.MockTransport(handle))
    monkeypatch.setattr(providers.httpx, 'AsyncClient', lambda **kwargs: client)
    result = asyncio.run(providers.run_openai_chat_agent_turn(dict(base_url='https://example.test', api_key=''),
        'model', '', '检查', str(workspace), mode, None, StreamTurnAccumulator('custom'), lambda: None, lambda: False, default_subagent='claude',
        default_subagent_model='opus', default_subagent_effort='high', default_subagent_timeout=600))
    other = options.get('harness') == 'agy'
    assert result[0] == 0 and child.await_args.args[:6] == ('agy' if other else 'claude', '测试', str(workspace), expected, '' if other else 'opus', '' if other else 'high')
    assert child.await_args.kwargs['timeout_sec'] == 600


@pytest.mark.parametrize('protocol', ['openai', 'responses'])
def test_custom_effort_retries(workspace, monkeypatch, protocol):
    (workspace / 'AGENTS.local.md').write_text('一条补充')
    calls = []
    def handle(request):
        body = json.loads(request.content)
        assert '一条补充' in (body['instructions'] if protocol == 'responses' else body['messages'][0]['content'])
        calls.append(body.get('reasoning', {}).get('effort') or body.get('reasoning_effort'))
        if len(calls) <= 2:
            return httpx.Response(422 if len(calls) == 1 else 400, text='unsupported effort')
        if protocol == 'responses':
            events = [{'type': 'response.output_text.delta', 'delta': '完成'}, {'type': 'response.completed', 'response': {}}]
            return httpx.Response(200, headers={'content-type': 'text/event-stream'},
                                  text=''.join('data: ' + json.dumps(event) + '\n\n' for event in events))
        return httpx.Response(200, json={'choices': [{'message': {'content': '完成'}}]})
    client = httpx.AsyncClient(transport=httpx.MockTransport(handle))
    monkeypatch.setattr(providers.httpx, 'AsyncClient', lambda **kwargs: client)
    rc, _ = asyncio.run(providers.run_openai_chat_agent_turn(dict(protocol=protocol, base_url='https://example.test', api_key=''),
        'model', 'xhigh', '检查', str(workspace), 'plan', None, StreamTurnAccumulator('custom'), lambda: None, lambda: False))
    assert rc == 0 and calls == ['xhigh', 'high', None]


def test_nested_delegate_tool_blocked(workspace, monkeypatch):
    from unittest.mock import AsyncMock
    child = AsyncMock()
    monkeypatch.setattr(harness, 'run_harness_subagent', child)
    def handle(request):
        body = json.loads(request.content)
        assert all(tool['function']['name'] != 'run_subagent' for tool in body['tools'])
        if body['messages'][-1]['role'] == 'tool':
            assert '最大嵌套深度' in body['messages'][-1]['content']
            message = {'content': '完成'}
        else:
            message = {'tool_calls': [{'id': 'nested', 'function': {'name': 'run_subagent', 'arguments': '{"task":"检查"}'}}]}
        return httpx.Response(200, json={'choices': [{'message': message}]})
    client = httpx.AsyncClient(transport=httpx.MockTransport(handle))
    monkeypatch.setattr(providers.httpx, 'AsyncClient', lambda **kwargs: client)
    rc, _ = asyncio.run(providers.run_openai_chat_agent_turn(dict(base_url='https://example.test', api_key=''),
        'model', '', '检查', str(workspace), 'delegate', None, StreamTurnAccumulator('custom'), lambda: None,
        lambda: False, subagent_depth=2))
    assert rc == 0
    child.assert_not_awaited()


def test_api_boundaries(workspace, tmp_path):
    from modules.http_routes import build_api_app
    from modules.cli_runners import ThreadRunManager
    from modules.exit_proxy import LocalExitProxyRouter
    db = HubDatabase(tmp_path / 'db.sqlite')
    router = LocalExitProxyRouter()
    client = TestClient(build_api_app(db, router, ThreadRunManager(db, router)), client=('127.0.0.1', 1234))
    headers = {'X-Real-IP': '100.64.10.10'}
    # 失效渠道或未知引擎保留原值，由派单入口显式报错，禁止静默换成 codex。
    for raw, expected in [('unknown', 'unknown'), ('anthropic', 'claude')]:
        assert client.post('/api/ui-prefs', headers=headers, json={'default_subagent': raw}).json()['ui_prefs']['default_subagent'] == expected
        assert client.get('/api/ui-prefs', headers=headers).json()['ui_prefs']['default_subagent'] == expected
        assert db.get_setting('ui_prefs')['default_subagent'] == expected
    provider = providers.upsert_custom_provider(db, 'Example', 'https://example.test', 'test')['id']
    raw = dict(default_subagent=provider, default_subagent_model=' remote ', default_subagent_effort='xhigh',
               default_subagent_timeout=999, subagent_models={provider: dict(model=' local ', effort='invalid')})
    expected = dict(raw, default_subagent_model='remote', default_subagent_timeout=900, subagent_models={provider: dict(model='local', effort='')})
    stored = client.post('/api/ui-prefs', headers=headers, json=raw).json()['ui_prefs']
    for key, value in expected.items():
        assert stored[key] == db.get_setting('ui_prefs')[key] == value
    for value, expected_rounds in ((0, 1), (9, 3), ('错误', 2)):
        saved = client.post('/api/ui-prefs', headers=headers, json={'delegate_review_rounds': value}).json()
        assert saved['ui_prefs']['delegate_review_rounds'] == db.get_setting('ui_prefs')['delegate_review_rounds'] == expected_rounds
    providers.delete_custom_provider(db, provider)
    thread = client.post('/api/threads', headers=headers, json={'permission_mode': 'delegate'}).json()['thread']
    assert thread['permission_mode'] == db.get_thread(thread['id'])['permission_mode'] == 'delegate'
    for route in ('/api/rules', '/api/workspaces/files', '/api/workspaces/git-diff'):
        assert client.get(route, headers=headers, params={'workspace_dir': '/etc'}).status_code == 400
        assert client.get(route, headers=headers).status_code == 200
        assert client.get(route, headers={'X-Real-IP': '8.8.8.8'}).status_code == 403
    harnesses = client.get('/api/subagents/harnesses', headers=headers).json()['harnesses']
    assert set(harness.ENGINE_SPECS) <= {row['id'] for row in harnesses}
    assert {'pi', 'openclaw'} <= {row['id'] for row in harnesses}
    assert client.post('/api/rules', headers=headers, json=dict(scope='workspace', content='补充')).status_code == 200
    git(workspace, 'init', '-q')
    git(workspace, 'commit', '--allow-empty', '-qm', '初始')
    result = client.post('/api/workspaces/worktree', headers=headers, json={}).json()
    assert result['worktree_path'] in [item['path'] for item in db.get_setting('custom_workspaces')]
    db.close()


@pytest.mark.parametrize('protocol', ['openai', 'responses', 'anthropic'])
def test_custom_harness_lifecycle(workspace, monkeypatch, protocol):
    from unittest.mock import AsyncMock, Mock
    db = HubDatabase(workspace / 'prefs.db')
    monkeypatch.delenv('TAILAI_DEFAULT_SUBAGENT', raising=False)
    monkeypatch.setattr(harness.cli, 'get_runner_user_env', lambda: ({'HOME': str(workspace)}, None))
    def save(exit_id):
        return providers.upsert_custom_provider(db, 'Example', 'https://example.test', 'test', protocol, exit_id,
                                               ['remote'], 'remote', 'custom_demo')['id']
    pid = save('direct')
    assert pid not in {row['id'] for row in harness.list_available_harnesses(db)}
    for name in (pid, 'example'):
        assert harness.resolve_harness_spec(name, db=db) == (pid, 'remote', '')
    result = asyncio.run(harness.run_harness_subagent(pid, '检查', str(workspace), db=db))
    assert not result['ok'] and '尚未挂载' in result['error']
    db.set_setting('ui_prefs', {'default_subagent': pid})
    assert harness.resolve_default_subagent(db=db) == pid
    providers.delete_custom_provider(db, pid)
    assert harness.resolve_default_subagent(db=db) == 'codex'


def test_subagent_options_and_cli(workspace, monkeypatch):
    from unittest.mock import AsyncMock
    db = HubDatabase(workspace / 'prefs.db');monkeypatch.setattr(harness, 'DB_PATH', workspace / 'prefs.db')
    for key in ('', '_MODEL', '_EFFORT', '_TIMEOUT'):
        monkeypatch.delenv('TAILAI_DEFAULT_SUBAGENT' + key, raising=False)
    prefs = dict(default_subagent='codex', default_subagent_model='main', default_subagent_effort='high', default_subagent_timeout=600)
    db.set_setting('ui_prefs', prefs)
    custom = providers.upsert_custom_provider(db, 'Example', 'https://example.test', 'test', models=['remote'])
    for target, model, seconds, clamped in [('agy', '', 1, 60), (custom['id'], 'remote', 2000, 900)]:
        assert harness.resolve_default_subagent_config(db, harness=target, timeout=seconds) == dict(harness=target, model=model, effort='', timeout=clamped, review_rounds=2)
    child = AsyncMock(return_value={'ok': True, 'formatted_report': '完成'})
    monkeypatch.setattr(harness, 'run_harness_subagent', child)
    monkeypatch.setattr(sys, 'argv', ['tailai-subagent', '--mode', 'delegate', '测试'])
    assert harness.main() == 0 and child.await_args.args[3:] == ('delegate', 'main', 'high', 600)
    prefix = harness.cli.build_subagent_prompt_prefix('delegate', 'codex', '测试', **{k:v for k,v in prefs.items() if k!='default_subagent'})
    assert '--model main --effort high --timeout 600' in prefix and '超时：600 秒）' in prefix
    db.close()
