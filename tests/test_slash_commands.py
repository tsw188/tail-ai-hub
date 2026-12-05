import asyncio
import json
from collections import deque
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi.testclient import TestClient
from modules import cli_runners, slash_commands
from modules.cli_runners import StreamTurnAccumulator, ThreadRunManager
from modules.codex_server import compact_codex_thread, run_codex_server
from modules.turn_control import TurnControl
from modules.context_bridge import apply_checkpoint, prepare_turn_context
from modules.db import HubDatabase
from modules.exit_proxy import LocalExitProxyRouter
from modules.http_routes import build_api_app


def test_compact_and_usage(tmp_path, monkeypatch):
    db = HubDatabase(tmp_path / 'slash.db')
    router = LocalExitProxyRouter()
    runner = ThreadRunManager(db, router)
    tid = db.create_thread(preferred_engine='codex')['id']
    monkeypatch.setattr(runner, 'native_compact', AsyncMock(side_effect=RuntimeError('不可用')))
    url = f'/api/threads/{tid}'
    with TestClient(build_api_app(db, router, runner), client=('127.0.0.1', 50000),
                    headers={'X-Real-IP': '100.64.10.10'}) as c:
        assert '没有需要压缩' in c.post(url+'/compact').json()['message']
        for i, source in enumerate(['reported', 'mixed', 'estimated']):
            db.add_message(tid, 'user', '问题'+str(i))
            mid = db.add_message(tid, 'assistant', 'a'*300+'旧正文中段'+'z'*300)['id']
            db.update_message(mid, input_tokens=10, output_tokens=3, stage_metrics={'usage_source': source})
        assert c.get(url+'/usage').json() == dict(turns=3, reported_turns=1, reported_tokens=13)
        original = db.list_messages(tid)
        db.update_thread(tid, engine_sessions={'codex': {'session_id': 'old', 'synced_msg_id': mid}})
        assert c.post(url+'/compact').status_code == 200
        runner.native_compact.assert_awaited_once()
        checkpoint = db.compact_checkpoint(tid)
        event, = c.get(url).json()['compact_events']
        assert event['after_msg_id'] == mid and event['mode'] == 'web_fallback' and event['summary']
        assert db.get_thread(tid)['engine_sessions'] == {}
        assert db.list_messages(tid) == original
        context = apply_checkpoint(original, checkpoint)
        assert context[1:] == original[2:]
        plan = prepare_turn_context(context, {}, 'codex', '继续', '/tmp')
        assert plan.final_prompt.count('旧正文中段') == 2 and '摘录摘要' in plan.final_prompt
        assert '没有需要压缩' in c.post(url+'/compact').json()['message']
        monkeypatch.setattr(runner, 'is_running', lambda _: True)
        assert c.post(url+'/compact').status_code == 409
        db.truncate_messages(tid, original[1]['id'])
        assert not db.compact_checkpoint(tid)
        assert not db.list_compact_events(tid)


@pytest.mark.parametrize('outcome', ['done','cancelled','deleted'])
def test_compact_lifecycle(hub, monkeypatch, outcome):
    db, runner, client = hub
    tid = db.create_thread(preferred_engine='codex')['id']
    db.update_thread(tid, engine_sessions={'codex':{'session_id':'sid'}})
    broadcasts, global_events = [], []
    monkeypatch.setattr(runner, '_broadcast', lambda target, event: broadcasts.append((target,event)))
    monkeypatch.setattr(runner, 'broadcast_global', global_events.append)
    monkeypatch.setattr(db, 'save_compact_checkpoint', Mock(side_effect=AssertionError('不应写入网页摘录')))
    if outcome != 'done':
        monkeypatch.setattr(db, 'add_compact_event', Mock(side_effect=AssertionError('不应写入压缩事件')))

    async def native(thread, engine, sid, instructions):
        runner.report_compact_progress(tid, '原生工具处理中')
        if outcome == 'cancelled':
            runner._cancelled_threads.add(tid)
            raise RuntimeError('用户取消')
        if outcome == 'deleted':
            db.delete_thread(tid)
        return sid, '已整理摘要'

    monkeypatch.setattr(runner, 'native_compact', native)
    response = client.post(f'/api/threads/{tid}/compact')
    assert response.status_code == 200 and not runner.is_running(tid) and tid not in runner._compacting_meta
    result = response.json()
    assert all(target == tid for target, _ in broadcasts)
    started, progress, *done = [event for _, event in broadcasts]
    meta = started['compacting_meta']
    assert meta == dict(engine='codex', phase='正在准备压缩', started_at=result['started_at'])
    assert started == dict(type='compact_started', thread_id=tid, compacting_meta=meta)
    assert progress == dict(type='compact_progress', thread_id=tid, compacting_meta=dict(meta,phase='原生工具处理中'))
    if outcome == 'deleted':
        assert not done and len(global_events)==1 and db.get_thread(tid) is None
        return
    final, = done
    assert final['type']=='compact_done' and final['thread']['id']==tid and not final['thread']['compacting']
    assert final['result']==result and final['event']==result['event'] and final['compact_events']==result['compact_events']
    if outcome == 'cancelled':
        assert result['mode']=='cancelled' and result['compacted'] is False
        assert not db.compact_checkpoint(tid) and not db.list_compact_events(tid)
    else:
        assert result['event']['summary']=='已整理摘要' and result['compact_events']==[result['event']]


@pytest.mark.parametrize('kind', ['CHECKPOINT','compaction','context_compaction'])
@pytest.mark.parametrize('state,status', [('RUNNING','running'),('DONE','done'),('ERROR','error'),('FAILED','error'),('CANCELLED','error')])
def test_agy_compaction_step(kind, state, status):
    acc = StreamTurnAccumulator('agy')
    summary = '摘'*150+'\n详细说明'
    acc.feed_line(json.dumps(dict(type='step_update',step_update=dict(step_type=kind,state=state,summary=summary))))
    tool, = acc.tool_events
    assert tool['status']==status and tool['detail']==summary[:120] and tool['output']==acc.compact_summary==summary
    if status=='error':
        assert tool['title']=='上下文压缩失败'


def test_claude_and_codex_compaction():
    acc = StreamTurnAccumulator('claude')
    acc.feed_line(json.dumps(dict(type='system',status='compacting',compact_metadata='无元数据')))
    assert acc.tool_events[0]['status']=='running'
    acc.feed_line(json.dumps(dict(type='system',subtype='compact_boundary',summary='摘要',compact_metadata=dict(trigger='auto',pre_tokens=185000))))
    tool, = acc.tool_events
    assert tool['detail']=='触发：auto · 压缩前 185,000 Token' and tool['output']=='摘要' and tool['status']=='done'
    acc = StreamTurnAccumulator('codex')
    acc.feed_line(json.dumps(dict(type='context_compaction',summary='第一行\n第二行')))
    tool, = acc.tool_events
    assert tool['detail']=='第一行' and tool['output']=='第一行\n第二行' and tool['title']=='已压缩上下文'


def test_slash_engine_frontend():
    import subprocess
    from pathlib import Path
    subprocess.run(['node', str(Path(__file__).with_name('slash_engines.cjs'))], check=True, timeout=10)


@pytest.fixture
def hub(tmp_path, monkeypatch):
    db = HubDatabase(tmp_path/'db')
    db.set_setting('custom_workspaces', [{'path': str(tmp_path)}])
    router = LocalExitProxyRouter()
    runner = ThreadRunManager(db, router)
    monkeypatch.setattr(router, 'before_turn', AsyncMock(return_value={'ok': True}))
    monkeypatch.setattr(router, 'build_cli_env', lambda env, *args, **kw: env)
    monkeypatch.setattr(cli_runners, 'get_runner_user_env', lambda: ({'HOME':str(tmp_path)}, None))
    with TestClient(build_api_app(db, router, runner), client=('127.0.0.1', 50000),
                    headers={'X-Real-IP':'100.64.10.10'}) as client:
        yield db, runner, client


def test_catalog_and_discovery(hub, tmp_path, monkeypatch):
    db, _, client = hub
    home = tmp_path/'home'
    monkeypatch.setattr(slash_commands, 'HOME_DIR', home)
    for path in ['.agents/skills/local/SKILL.md', '.agents/skills/swarm_monitor/SKILL.md',
                 '.agents/skills/project-docs/SKILL.md', '.claude/commands/nested/check.md']:
        dest = home/path
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text('# 测试')
    (home/'.agents/skills/unknown').symlink_to(home/'.agents/skills/project-docs')
    outside = tmp_path/'outside.md'
    outside.write_text('---\nname: escaped-command\n---\n')
    (home/'.claude/commands/link.md').symlink_to(outside)
    key = slash_commands.scope(db, 'claude', tmp_path)
    StreamTurnAccumulator('claude', scope_key=key).feed_line(json.dumps(dict(type='system', subtype='init',
        slash_commands=['remote','../escape'], skills=['live-skill'])))
    response = client.get('/api/slash-commands', params=dict(engine='claude', workspace_dir=str(tmp_path))).json()
    sources = {row['name']:row['source'] for row in response['commands']}
    assert response['discovery']['runtime']
    assert {name:sources[name] for name in ['/local','/nested:check','/remote','/live-skill','/diff','/login']} == {
        '/local':'skill','/nested:check':'skill','/remote':'native','/live-skill':'skill','/diff':'web','/login':'terminal'}
    assert not {'/unknown', '/../escape', '/escaped-command', '/link'} & sources.keys()
    assert '/swarm_monitor' in sources
    agy = client.get('/api/slash-commands', params=dict(engine='agy', workspace_dir=str(tmp_path)))
    assert agy.status_code == 200
    assert '/swarm_monitor' not in {row['name'] for row in agy.json()['commands']}
    for driver in ['claude','codex','kimi','agy']:
        account_home = tmp_path/'account' if driver=='agy' else home
        rows = slash_commands.catalog((driver,driver,str(account_home),str(tmp_path)))['commands']
        assert '/project-docs' in {row['name'] for row in rows}
        if driver == 'agy':
            assert '/swarm_monitor' not in {row['name'] for row in rows}
    assert client.get('/api/slash-commands', params=dict(engine='claude',workspace_dir=str(tmp_path/'../outside'))).status_code == 400


@pytest.mark.parametrize('engine', ['codex','agy'])
def test_native_compact_route(hub, tmp_path, monkeypatch, engine):
    db, runner, client = hub
    tid = db.create_thread(workspace_dir=str(tmp_path), preferred_engine=engine)['id']
    db.save_compact_checkpoint(tid, 5, '旧摘要')
    sessions = {engine:{'session_id':'old','synced_msg_id':6}}
    db.update_thread(tid, engine_sessions=sessions)
    async def compact(*args):
        assert args[1:] == (engine,'old','保留结论') and runner.is_running(tid)
        return 'old','新摘要'
    monkeypatch.setattr(runner,'native_compact',compact)
    url = f'/api/threads/{tid}/compact'
    response = client.post(url,json={'instructions':'保留结论'})
    assert response.status_code == 200 and response.json()['mode'] == 'native'
    assert not db.compact_checkpoint(tid) and db.get_thread(tid)['engine_sessions'] == sessions
    monkeypatch.setattr(runner,'native_compact', AsyncMock(side_effect=RuntimeError('未完成')))
    response = client.post(url)
    assert 'content-type' not in response.request.headers and response.status_code == 200
    result = response.json()
    assert result['mode']=='web_fallback' and result['reason']
    assert client.post(url,json={'fallback_web':False}).status_code==409 and not runner.is_running(tid)


@pytest.mark.parametrize('prompt', ['/compact','/compact-new','/review','/review 关注并发安全'])
def test_codex_stdio(tmp_path, prompt, monkeypatch):
    requests, frames = [], deque()

    def emit(**message):
        frames.append(json.dumps(message).encode() + b'\n')

    def write(line):
        msg = json.loads(line)
        requests.append(msg)
        method = msg['method']
        if method == 'initialized':
            return
        result = {}
        if method == 'thread/resume':
            result = {'thread': {'id': 'sid'}}
        elif method == 'thread/compact/start':
            if prompt == '/compact-new':
                for phase in ('started','completed'):
                    emit(method='item/'+phase,params={'threadId':'sid','item':{'type':'contextCompaction','summary':'摘要'}})
            else:
                emit(method='thread/compacted', params={'threadId':'sid','summary':'摘要'})
        elif method == 'review/start':
            result = {'turn': {'id': 'turn'}, 'reviewThreadId': 'sid'}
            if prompt=='/review':
                emit(method='thread/compacted', params={'threadId':'sid','summary':'旧协议摘要'})
            else:
                for phase in ('started','completed'):
                    emit(method='item/'+phase,params={'threadId':'sid','turnId':'turn','item':{'type':'contextCompaction','summary':'摘要'}})
            emit(method='item/completed',params={'threadId':'sid','turnId':'turn','item':{'id':'i','type':'exitedReviewMode','review':'审查结果'}})
            emit(method='turn/completed',params={'threadId':'sid','turn':{'id':'turn','status':'completed'}})
        emit(id=msg['id'], result=result)

    proc = Mock()
    proc.stdin.write.side_effect = write
    proc.stdout.readline = AsyncMock(side_effect=frames.popleft)
    proc.stderr.read = AsyncMock(return_value=b'')
    proc.wait = AsyncMock(return_value=0)
    monkeypatch.setattr(asyncio, 'create_subprocess_exec', AsyncMock(return_value=proc))
    registered = []
    opts = dict(binary='fake-cli',env={},workspace=str(tmp_path),preexec=None,register=registered.append)
    if prompt.startswith('/compact'):
        phases = []
        assert asyncio.run(compact_codex_thread(session_id='sid',on_status=phases.append,**opts))==('sid','摘要')
        assert phases == (['正在压缩上下文'] if prompt=='/compact-new' else [])
        final = 'thread/compact/start'
    else:
        acc, rc, err = asyncio.run(run_codex_server(prompt=prompt,model='',effort='',permission='plan',resume='sid',
            attachments=[],control=TurnControl(1,'app-server',lambda _:None),acc=StreamTurnAccumulator('codex'),progress=lambda:None,**opts))
        assert not rc and not err and acc.content=='审查结果'
        assert acc.compact_summary and acc.tool_events[0]['title']=='已压缩上下文'
        final = 'review/start'
    assert [req['method'] for req in requests]==['initialize','initialized','thread/resume',final]
    assert requests[2]['params']['cwd'] == str(tmp_path) and requests[2]['params']['threadId'] == 'sid'
    assert requests[-1]['params']['threadId']=='sid' and registered == [proc] and not frames
    proc.wait.assert_awaited_once()
    if final=='review/start':
        assert requests[-1]['params']['target']==(dict(type='uncommittedChanges') if prompt=='/review' else dict(type='custom',instructions='关注并发安全'))


@pytest.mark.parametrize('command',['/review','/goal','/local-skill','/explicit'])
def test_native_prompt(hub, tmp_path, monkeypatch, command):
    db, runner, _ = hub
    skill = tmp_path/'.codex/skills/local-skill'
    skill.mkdir(parents=True)
    (skill/'SKILL.md').write_text('# 临时技能')
    tid = db.create_thread(workspace_dir=str(tmp_path))['id']
    db.add_message(tid,'assistant','旧引擎上下文',engine='agy')
    rpc = AsyncMock(return_value=(StreamTurnAccumulator('codex'),0,''))
    monkeypatch.setattr(cli_runners,'run_codex_server',rpc)
    for attr in ['local_rules_text','build_subagent_prompt_prefix']:
        monkeypatch.setattr(cli_runners,attr,lambda *args, **kw: pytest.fail('原生命令不得拼接前缀'))
    async def run():
        await runner.start_turn(tid,command,'codex',permission_mode='delegate',native_slash=command=='/explicit')
        await runner._active_tasks[tid]
    asyncio.run(run())
    assert rpc.await_args.kwargs['prompt']==command and rpc.await_args.kwargs['native_slash']==(command=='/review')
