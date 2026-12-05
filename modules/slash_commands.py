"""斜杠命令目录、运行时发现及压缩分流。"""
import asyncio
import os
import re
import stat
import time
from functools import lru_cache
from pathlib import Path

from fastapi import HTTPException

from . import compaction_reader, engine_accounts as ea
from .config import HOME_DIR, ENGINE_SPECS
import yaml
from .context_bridge import compact_history


WEB = 'model effort diff rules agents worktree dots delegate auto plan sub usage context new resume rename copy export theme help learn version'
NATIVE = dict(codex='init goal review', claude='init goal review',
              kimi='init', agy='goal plan grill-me teamwork boost learn schedule browser', droid='review', muse='')
TERMINAL = dict(codex='logout keymap', claude='login logout terminal-setup tui', kimi='editor',
                agy='keybindings logout', droid='vim tui login logout terminal-setup', muse='login logout')
LAYOUT = dict(codex=('.codex/skills .codex/prompts .agents/skills', '.codex/skills .agents/skills'),
              claude=('.claude/commands .claude/skills .agents/skills', '.claude/commands .claude/skills'),
              agy=('.gemini/antigravity-cli/skills .gemini/antigravity-cli/commands', '.agent/skills .gemini/skills'),
              kimi=('.kimi/skills .agents/skills', '.kimi/skills'),
              droid=('.factory/commands .factory/skills', '.factory/commands'), muse=('.agents/skills', '.agents/skills'))
VALID = re.compile(r'[a-zA-Z0-9][\w:-]{0,95}\Z')
TERMINAL.update(pi='login logout settings', openclaw='config')
LAYOUT['pi'] = ('.pi/agent/skills', '.pi/skills')
_runtime = {}
DESCRIPTIONS = dict(model='切换模型', effort='调整推理强度', diff='查看工作区差异', rules='查看工作区规则',
    agents='管理代理规则', worktree='管理工作树', dots='打开常驻主动任务 Dots 管理面板', delegate='启用委派模式', auto='切换自动模式', plan='进入规划模式',
    sub='选择子代理', usage='查看用量与额度', context='查看上下文', new='新建对话', resume='恢复对话', rename='重命名对话',
    copy='复制回复', export='导出对话', theme='切换主题', help='查看命令帮助', learn='学习当前会话经验', version='查看版本',
    init='初始化工作区', goal='设置任务目标', review='审查代码变更', teamwork='启动团队协作', boost='加速任务',
    schedule='安排定时任务', browser='使用浏览器', **{'grill-me':'逐项追问需求', 'security-review':'审查代码安全性'})
ALIASES = {'usage':['/quota','/status'], 'new':['/clear']}
INTERACTIVE = 'hooks mcp settings config statusline permissions feedback fork'


def scope(db, engine, workspace):
    from .custom_providers import get_kimi_config
    account = ea.active(db, engine)
    driver = 'claude' if engine == 'glm' or engine == 'kimi' and get_kimi_config(db)['has_key'] else engine
    return engine, driver, str(ea.home(engine, account, HOME_DIR)), str(Path(workspace).absolute())


def item(name, source, execution, description=''):
    return dict(name='/'+name, aliases=list(ALIASES.get(name, [])), description=description or DESCRIPTIONS.get(name, '执行 /'+name), source=source, execution=execution,
                accepts_args=execution not in ('web_action', 'terminal_only'))


def record(key, frame):
    if not key or not isinstance(frame, dict) or not (frame.get('type') in ('system:init','init') or
            frame.get('type') == 'system' and frame.get('subtype') == 'init'):
        return
    rows = {}
    for field, source in [('slash_commands','native'), ('skills','skill')]:
        values = frame.get(field)
        if not isinstance(values, list):
            continue
        for value in values[:512]:
            data = value if isinstance(value, dict) else {'name':value}
            name = str(data.get('name','')).lstrip('/')
            if VALID.fullmatch(name) and not (key[1]=='agy' and name in ('swarm_monitor','swarm_pane')):
                rows[name] = item(name,source,'native_passthrough',str(data.get('description') or '')[:300])
    if rows:
        if len(_runtime) >= 128:
            _runtime.pop(next(iter(_runtime)))
        _runtime[key] = time.monotonic()+900, rows


def _files(root, relative):
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    def visit(fd, parts, depth):
        if depth > 10:
            return
        for name in os.listdir(fd)[:2048]:
            if name.startswith('.') or not re.fullmatch(r'[\w.:-]+', name):
                continue
            path = (*parts, name)
            skill = relative.endswith('/skills')
            if (name == 'SKILL.md' and len(path)==2 if skill else name.endswith('.md')):
                try:
                    with os.fdopen(os.open(name, os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK, dir_fd=fd),'rb') as stream:
                        meta = os.fstat(stream.fileno())
                        if stat.S_ISREG(meta.st_mode):
                            yield (parts[0] if skill else ':'.join((*parts,name[:-3]))), stream.read(8192).decode(errors='replace')
                except OSError:
                    pass
            elif (skill and not parts) or relative.endswith('/commands'):
                try:
                    child = os.open(name,flags,dir_fd=fd)
                except OSError:
                    continue
                try:
                    yield from visit(child,path,depth+1)
                finally:
                    os.close(child)
    fd = None
    try:
        fd = os.open('/', flags)
        for part in (Path(root).absolute()/relative).parts[1:]:
            if part == '..':
                return
            child = os.open(part,flags,dir_fd=fd)
            os.close(fd)
            fd = child
        yield from visit(fd,(),0)
    except OSError:
        pass
    finally:
        if fd is not None:
            os.close(fd)


@lru_cache(maxsize=128)
def _scan(driver, home, workspace, bucket):
    rows = {}
    layouts = LAYOUT.get(driver, ('',''))
    roots = [(home, layouts[0], True), (workspace, layouts[1], False)]
    if driver == 'agy' and home != str(HOME_DIR):
        roots.insert(0, (str(HOME_DIR), '.agents/skills', True))
    for root, layout, shared in roots:
        for relative in dict.fromkeys([*layout.split(), *(['.agents/skills'] if driver in NATIVE else [])]):
            files = _files(root, relative)
            for default, text in files:
                fields = {}
                if text.startswith('---\n'):
                    header, sep, _ = text[4:].partition('\n---')
                    if sep:
                        try:
                            data = yaml.safe_load(header)
                            if isinstance(data, dict):
                                fields = {k:v for k,v in data.items() if isinstance(v,str)}
                        except (yaml.YAMLError, RecursionError):
                            pass
                name = fields.get('name',default)
                heading = re.search(r'^#+\s+(.+)$',text,re.M)
                if VALID.fullmatch(name) and not (driver=='agy' and name in ('swarm_monitor','swarm_pane')):
                    rows[name] = item(name,'skill','native_passthrough',(fields.get('description') or (heading[1] if heading else name))[:300])
    return rows


def catalog(key):
    engine, driver, home, workspace = key
    rows = {name:item(name,'web','web_action') for name in WEB.split()}
    expires, live = _runtime.get(key,(0,{}))
    rows.update(_scan(driver,home,workspace,int(time.monotonic()//12)))
    runtime = expires > time.monotonic()
    if runtime:
        rows.update(live)
    for name in NATIVE.get(driver,'').split():
        rows[name] = item(name,'native','native_rpc' if driver=='codex' and name=='review' else 'native_passthrough')
    if driver in TERMINAL:
        for name in (TERMINAL[driver]+' '+INTERACTIVE).split():
            rows[name] = item(name,'terminal','terminal_only',f'在原生终端使用 /{name}（需要交互）')
    rows['compact'] = item('compact','native' if driver in NATIVE else 'web','native_compact',
                           '压缩原生会话上下文' if driver in NATIVE else '网页本地摘录（自定义渠道无原生压缩）')
    aliases = {'droid':{'compact':['/compress']},'kimi':{'resume':['/sessions'],'rename':['/title'],'new':['/reset'],'help':['/h','/?']}}
    for name, extra in aliases.get(driver,{}).items():
        rows[name]['aliases'].extend(extra)
    for alias in [a[1:] for row in rows.values() for a in row['aliases']]:
        rows.pop(alias,None)
    return dict(engine=engine, driver=driver, cli_label=ENGINE_SPECS.get(driver,{}).get('name','自定义 API'),
                discovery=dict(runtime=runtime, skills_count=sum(r['source']=='skill' for r in rows.values())), commands=list(rows.values()))


def passthrough(key, text):
    token = text.split(None,1)[0] if text.startswith('/') else ''
    return bool(token and any(r['name']==token and r['execution'] in ('native_rpc','native_passthrough') for r in catalog(key)['commands']))


async def compact(db, runner, tid, options):
    thread = db.get_thread(tid)
    if not thread:
        raise HTTPException(404,'对话不存在')
    if runner.is_running(tid):
        raise HTTPException(409,'请等当前回复完成后再压缩')
    engine = options.get('engine') or thread.get('last_engine') or thread.get('preferred_engine')
    sessions = thread.get('engine_sessions') or {}
    key = ea.scoped(engine, ea.active(db, engine)) if engine else ''
    session = sessions.get(key) or {}
    reason = '没有可恢复的原生会话'
    clock = time.perf_counter()
    started_at = time.time()
    runner._cancelled_threads.discard(tid)
    db.upsert_run_lease(tid)
    runner._compacting.add(tid)
    meta = runner._compacting_meta[tid] = dict(engine=engine, started_at=started_at, phase='正在准备压缩')
    result = dict(mode='error', engine=engine, message='上下文压缩未完成', summary='', reason='', compacted=False, started_at=started_at)

    def finish(mode, message, summary='', reason='', compacted=False):
        result.update(mode=mode, message=message, summary=summary or '', reason=reason, compacted=compacted)
        return result

    try:
        runner._broadcast(tid, dict(type='compact_started', thread_id=tid, compacting_meta=meta))
        runner.broadcast_global(dict(type='thread_state', thread=runner.enrich_thread_state(thread)))
        if engine in ('pi', 'openclaw'):
            reason = '嵌入式单轮入口不提供原生压缩确认'
        elif str(engine).startswith('custom_'):
            reason = '自定义 API 没有原生压缩接口'
        elif session.get('session_id'):
            try:
                async with asyncio.timeout(90):
                    sid, summary = await runner.native_compact(thread,engine,session['session_id'],options.get('instructions',''))
                if tid in runner._cancelled_threads:
                    return finish('cancelled', '已取消上下文压缩')
                if sid and sid != session['session_id']:
                    db.update_thread(tid,engine_sessions={**sessions,key:{**session,'session_id':sid}})
                db.clear_compact_checkpoint(tid)
                return finish('native','工具原生压缩已完成',summary,compacted=True)
            except (RuntimeError,OSError,ValueError,TimeoutError) as exc:
                if tid in runner._cancelled_threads:
                    return finish('cancelled','已取消上下文压缩')
                reason = '原生压缩超时' if isinstance(exc,TimeoutError) else '原生工具未确认压缩成功'
        if options.get('fallback_web') is False:
            finish('error',reason+'；未执行网页摘录',reason=reason)
            raise HTTPException(409,reason+'；未执行网页摘录')
        checkpoint = compact_history(db.list_messages(tid))
        message = '没有需要压缩的新历史，保留最近两轮原文。'
        changed = bool(checkpoint and checkpoint['cutoff'] != db.compact_checkpoint(tid).get('cutoff'))
        if changed:
            db.save_compact_checkpoint(tid,checkpoint['cutoff'],checkpoint['summary'])
            message = f"已整理较早的 {checkpoint['count']} 条消息，保留最近两轮。"
        return finish('web_fallback',f'网页本地摘录（{reason}）：{message}',checkpoint['summary'] if changed else '',reason,changed)
    finally:
        fresh = db.get_thread(tid)
        runner._compacting.discard(tid)
        runner._release_idle_lease(tid)
        runner._compacting_meta.pop(tid, None)
        result['duration_ms'] = int((time.perf_counter() - clock) * 1000)
        if fresh is not None:
            fields = ('mode','engine','message','summary','reason','duration_ms')
            result['event'] = db.add_compact_event(tid, **{field: result[field] for field in fields}) if result['compacted'] else None
            result['compact_events'] = db.list_compact_events(tid)
            result['compaction_status'] = compaction_reader.read_status(db, fresh, result['compact_events'], session_key=key)
            fresh = runner.enrich_thread_state(fresh)
            runner._broadcast(tid, dict(type='compact_done', thread=fresh, result=result, event=result['event'],
                                        compact_events=result['compact_events'], compaction_status=result['compaction_status']))
            runner.broadcast_global(dict(type='thread_state', thread=fresh, compact_result={k:v for k,v in result.items() if k!='compact_events'}))
