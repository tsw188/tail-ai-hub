"""通过本机原生客户端运行有界子任务。"""

import argparse
import asyncio
import contextlib
import json
import math
import os
import select
import signal
import subprocess
import sys
import time
import uuid
from pathlib import Path
from typing import Any, Callable

# 模块入口与包内导入共用同一个写锁上下文。
if __name__ == '__main__' and __package__:
    sys.modules.setdefault(f'{__package__}.subagent_harness', sys.modules[__name__])

from . import engine_accounts as ea
from . import gateway_bridge as gb
from . import cli_runners as cli
from . import custom_providers as providers
from .config import DB_PATH, ENGINE_SPECS, HOME_DIR, resolve_effective_exit_id
from .db import HubDatabase
from .exit_proxy import LocalExitProxyRouter
from .turn_control import channel_cli_preference

ALIASES = {
    'codex': ('codex', 'openai'),
    'claude': ('claude', 'claude-code', 'anthropic', 'opus', 'sonnet', 'haiku'),
    'agy': ('agy', 'antigravity', 'gemini'), 'droid': ('droid', 'factory'),
    'kimi': ('kimi',), 'glm': ('glm',), 'muse': ('muse',),
    'pi': ('pi',), 'openclaw': ('openclaw', 'open-claw', 'claw'),
}


@contextlib.contextmanager
def _settings_db(db):
    if db is None and DB_PATH.exists():
        with contextlib.closing(HubDatabase(DB_PATH, read_only=True)) as owned:
            yield owned
    else:
        yield db


def resolve_harness_spec(raw_harness: str, model: str = '', effort: str = '', db: HubDatabase | None = None) -> tuple[str, str, str]:
    alias = raw_harness.strip().lower()
    for engine, names in ALIASES.items():
        if alias in names:
            implicit_model = alias if engine == 'claude' and alias in ('opus', 'sonnet', 'haiku') else ''
            return engine, model.strip() or implicit_model, effort.strip()
    with _settings_db(db) as settings:
        for provider in providers.list_custom_providers(settings, include_secret=False) if settings else ():
            if raw_harness.strip() == provider['id'] or alias == provider['name'].lower():
                chosen = model.strip() or provider.get('default_model', '')
                if chosen and provider.get('models') and chosen not in provider['models']:
                    raise ValueError(f'模型 {chosen} 不在渠道「{provider["name"]}」的模型列表中，未自动改用其他模型')
                return provider['id'], chosen, effort.strip()
    raise ValueError('未知子代理引擎或渠道已删除')


def resolve_default_subagent(raw: str = '', db: HubDatabase | None = None, *, strict: bool = False) -> str:
    value = str(raw or '').strip() or (os.getenv('TAILAI_DEFAULT_SUBAGENT') or '').strip()
    with _settings_db(db) as settings:
        if not value and settings:
            value = (settings.get_setting('ui_prefs') or {}).get('default_subagent')
        try:
            return resolve_harness_spec(str(value or 'codex'), db=settings)[0]
        except ValueError:
            if strict:
                raise ValueError(f'默认子代理「{value}」无效或渠道已删除，请在设置中重新选择；系统未自动改用其他引擎')
            return 'codex'


def clamp_review_rounds(value):
    try:
        return max(1, min(int(value), 3))
    except (ValueError, TypeError, OverflowError):
        return 2


def resolve_account(db, engine, account):
    items = ea.accounts(db, engine)['items']
    if any(item['id'] == account for item in items):
        return account
    matches = [item['id'] for item in items if item['name'] == account]
    if len(matches) == 1:
        return matches[0]
    if matches:
        raise ValueError('该引擎存在同名账号，请指定账号 ID')
    raise ValueError('该引擎下找不到指定的子代理账号')


def _channel_binding(db, provider_id, model, account):
    provider = providers.get_custom_provider(db, provider_id, include_secret=False)
    matches = [binding for binding in gb.find_bindings_for_provider(db, provider_id)
               if binding[0] in ENGINE_SPECS]
    if not matches:
        name = provider['name'] if provider else provider_id
        raise ValueError(f'渠道「{name}」尚未挂载到任何 CLI 引擎，请先将其挂载到 Codex / Claude Code / Factory Droid / Pi 后再使用')
    if account:
        by_id = [(engine, key) for engine, key, _ in matches if key == account]
        by_name = [(engine, key) for engine, key, row in matches if row['name'] == account]
        selected = by_id or by_name
        if len(selected) == 1:
            return selected[0]
        if selected:
            raise ValueError('该渠道存在同名账号，请指定账号 ID')
        raise ValueError('该渠道下找不到指定的子代理账号')
    preferred = channel_cli_preference(provider['protocol'], model or provider['default_model'])
    if model.startswith('custom:TailAI-Gateway-'):
        preferred = 'droid'
    elif model.startswith('tailai_gateway/'):
        preferred = 'pi'
    order = (preferred, 'pi', 'droid', 'codex', 'claude')
    matches.sort(key=lambda item: (order.index(item[0]) if item[0] in order else len(order),
                                   item[1] != ea.active(db, item[0])))
    return matches[0][:2]


def resolve_default_subagent_config(db: HubDatabase | None = None, *, harness: str = '', model: str = '', effort: str = '',
                                    timeout: int | float | None = None, review_rounds: int | None = None,
                                    strict: bool = False, account: str = '') -> dict[str, Any]:
    with _settings_db(db) as settings:
        prefs = settings.get_setting('ui_prefs') or {} if settings else {}
        default = resolve_default_subagent(db=settings, strict=strict and not harness.strip())
        engine, implicit, _ = resolve_harness_spec(harness.strip() or default, db=settings)
        if engine.startswith('custom_') and gb.find_bindings_for_provider(settings, engine):
            implicit = ''
        saved = (prefs.get('subagent_models') or {}).get(engine, {})
        default_account = prefs.get('default_subagent_account') if engine == default else ''
        chosen_account = (account or (os.getenv('TAILAI_DEFAULT_SUBAGENT_ACCOUNT') if engine == default else '')
                          or default_account or saved.get('account') or '').strip()
        def pick(key, explicit):
            env = os.getenv('TAILAI_DEFAULT_SUBAGENT_' + key.upper()) if engine == default else ''
            fallback = prefs.get('default_subagent_' + key) if engine == default else ''
            per_engine = saved.get(key)
            if default_account and chosen_account == default_account and saved.get('account') != chosen_account:
                per_engine = None
            return (explicit or env or per_engine or fallback or '').strip()
        try:
            seconds = int(timeout if timeout is not None else os.getenv('TAILAI_DEFAULT_SUBAGENT_TIMEOUT') or prefs.get('default_subagent_timeout', 360))
        except (ValueError, TypeError, OverflowError):
            seconds = 360
        config = dict(harness=engine, model=pick('model', model or (implicit if harness and engine in ALIASES else '')) or implicit,
                      effort=pick('effort', effort), timeout=max(60, min(seconds, 900)),
                      review_rounds=clamp_review_rounds(review_rounds if review_rounds is not None else
                          os.getenv('TAILAI_DELEGATE_REVIEW_ROUNDS', prefs.get('delegate_review_rounds', 2))))
        if chosen_account:
            config['account'] = (resolve_account(settings, engine, chosen_account) if engine in ALIASES else
                                 _channel_binding(settings, engine, config['model'], chosen_account)[1])
        return config


try:
    from . import subagent_snapshot as snap_mod
except ImportError:
    snap_mod = None


_TASK_KINDS = ('implement', 'review', 'debug', 'mechanical')


def escalate_effort(effort: str, engine: str = '') -> str:
    level = (effort or '').strip().lower()
    if level in ('', 'none', 'minimal', 'low', 'medium'):
        return 'high'
    if level == 'high':
        return 'max' if engine in ('claude', 'glm') else 'xhigh'
    return level


def _primary_quota_exhausted(db, engine: str, threshold: float = 90.0) -> bool:
    from . import quota_forecast as quota
    try:
        now = time.time()
        cache = db.get_setting('usage_snapshot_cache') or {}
        entries = cache.get('quotas', cache) if isinstance(cache, dict) else cache
        entry = (entries.get(engine, {}) if isinstance(entries, dict) else
                 next((row for row in entries if row.get('engine') == engine), {}))
        windows = entry.get('windows', entry) if isinstance(entry, dict) else entry
        if isinstance(windows, dict):
            windows = [dict(win, window=key) for key, win in windows.items() if isinstance(win, dict)]
        for win in windows:
            if not quota.classify_window(win):
                continue
            expiry = [quota._parse_reset_ts({'reset_at': node['expires_at']}) or 0
                      for node in (cache, entry, win) if isinstance(node, dict) and 'expires_at' in node]
            reset = quota._parse_reset_ts(win)
            if reset is not None:
                expiry.append(reset)
            if not expiry or min(expiry) <= now:
                continue
            used = win.get('used_pct', win.get('used_percent'))
            remaining = win.get('remaining_pct', win.get('remaining_percent', 100))
            if threshold <= float(used if used is not None else 100 - float(remaining)) <= 100:
                return True
        # 使用工作台已有的本地采样；重置时间桶有舍入误差，保守扣除半个桶。
        samples = db.get_setting(quota.SAMPLE_SETTING_KEY) or {}
        prefix = f'{engine}:{ea.active(db, engine)}:'
        for key, rows in samples.items():
            if key.startswith(prefix) and key.split(':')[-1] in ('5h', 'weekly') and rows:
                row = rows[-1]
                if row['reset_bucket'] - quota.RESET_BUCKET_SEC / 2 > now and float(row['pct']) >= threshold:
                    return True
    except Exception:
        pass
    return False


def resolve_routed_subagent_config(db=None, *, harness='', model='', effort='', timeout=None, account='',
                                   review_rounds=None, task_kind='implement', strict=False) -> dict:
    with _settings_db(db) as settings:
        base = resolve_default_subagent_config(settings, harness=harness, model=model, effort=effort,
                                              timeout=timeout, review_rounds=review_rounds, strict=strict, account=account)
        return _route_subagent_config(settings, base, task_kind, any(value.strip() for value in (harness, model, effort, account)))


def _route_subagent_config(db, base, task_kind, explicit):
    if explicit:
        return dict(base, routing_reason='显式指定模型参数')
    with _settings_db(db) as settings:
        prefs = (settings.get_setting('ui_prefs') or {}) if settings else {}
        eco = str(prefs.get('eco_subagent') or '').strip()
        if eco and prefs.get('subagent_auto_route', True):
            try:
                target = resolve_harness_spec(eco, db=settings)[0]
            except ValueError:
                target = ''
            if target and (task_kind == 'mechanical' or _primary_quota_exhausted(settings, base['harness'])):
                routed = resolve_default_subagent_config(settings, harness=eco, model=prefs.get('eco_subagent_model') or '',
                    effort=prefs.get('eco_subagent_effort') or '', account=prefs.get('eco_subagent_account') or '',
                    timeout=base['timeout'], review_rounds=base['review_rounds'])
                return dict(routed, routing_reason='机械/批量任务自动分流至轻量槽' if task_kind == 'mechanical' else '主力配额 ≥90%，自动切换兜底子代理')
        return dict(base, routing_reason='主力子代理默认路由')


def _previous_run(db, run_id):
    if not db:
        return None
    try:
        return db.get_subagent_run(run_id, include_internal=True)
    except TypeError:
        return db.get_subagent_run(run_id)


def inspect_run_diff(db, run_id, path='', workspace_dir=None):
    with _settings_db(db) as settings:
        run = settings.get_subagent_run(run_id.strip()) if settings else None
    if not run or (workspace_dir and Path(run['workspace_dir']).resolve() != Path(workspace_dir).resolve()):
        raise ValueError('当前工作区未找到子代理记录')
    path = Path(path).as_posix() if path else ''
    items = run.get('file_changes') or []
    if path and not any(item.get('path') == path for item in items):
        raise ValueError('没有该文件的本轮净变更')
    if items:
        if snap_mod:
            return snap_mod.inspect_run_change(items, path, max_chars=sys.maxsize)
        return '\n'.join(item.get('diff_text', '') for item in items if not path or item.get('path') == path)
    return run.get('diff_excerpt') or '本轮没有可查看的差异'


def _storage_root(kind, db, workspace_dir):
    return snap_mod.default_storage_root(kind, db, workspace_dir)


async def _queue_workspace_write_lock(stack, workspace_dir, run_id, lock_root, allowed_paths,
                                      timeout_sec, is_cancelled, on_queue, *, ignore_run_ids=None):
    queued_at = None
    while True:
        if is_cancelled and is_cancelled():
            raise ValueError('子任务已取消')
        if queued_at is not None and (waited := time.monotonic() - queued_at) >= queue_budget:
            raise ValueError(f'等待工作区写锁超时（已等 {int(waited)}s，持锁任务：{holders}，重叠路径：{overlaps}）；建议用 --allowed-paths 精确到具体文件')
        try:
            stack.enter_context(snap_mod.acquire_workspace_write_lock(workspace_dir, run_id, lock_root,
                allowed_paths=allowed_paths, ignore_run_ids=ignore_run_ids))
        except ValueError as exc:
            if snap_mod._BUSY not in str(exc):
                raise
        else:
            acquired_at = time.monotonic()
            return acquired_at, acquired_at - queued_at if queued_at is not None else 0.0

        if queued_at is None:
            queued_at = time.monotonic()
            queue_budget = float(os.getenv('TAILAI_SUBAGENT_LOCK_WAIT_SEC') or min(max(float(timeout_sec), 60.0), 600.0))
            if not math.isfinite(queue_budget) or queue_budget < 0:
                raise ValueError('工作区写锁等待上限必须为非负有限秒数')
        conflicts = snap_mod.inspect_workspace_lock_conflicts(workspace_dir, lock_root,
            target_paths=allowed_paths, ignore_run_ids=ignore_run_ids)
        holder_names = dict.fromkeys(lock['run_id'] or (f"PID {lock['pid']}" if lock['pid'] else '未知任务')
                                     for lock in conflicts)
        overlap_paths = dict.fromkeys(path for lock in conflicts for path in lock['overlap_paths'])
        holders = '、'.join(list(holder_names)[:4]) + (' 等' if len(holder_names) > 4 else '') if holder_names else '未知任务'
        overlaps = '、'.join(list(overlap_paths)[:4]) if overlap_paths else '待确认'
        on_queue(holders, overlaps)
        retry_at = min(queued_at + queue_budget, time.monotonic() + .5)
        while (delay := retry_at - time.monotonic()) > 0:
            await asyncio.sleep(min(.25, delay))
            if is_cancelled and is_cancelled():
                raise ValueError('子任务已取消')


def _compact_context(task, content):
    context = [dict(role='user', content=(task or '')[:3900]), dict(role='assistant', content=(content or '')[:7900])]
    while len(json.dumps(context, ensure_ascii=False)) > 12000:
        row = max(context, key=lambda item: len(item['content']))
        row['content'] = row['content'][:len(row['content']) * 3 // 4]
    return context


_SKIP_DIRS = {'.git', 'node_modules', '.node24', '.node24-global', '.venv', '.kimi-venv', '__pycache__', 'backups', '.tailai_uploads'}


def _remaining(deadline):
    seconds = deadline - time.monotonic()
    if seconds <= 0:
        raise TimeoutError
    return min(2, seconds)


def _git_output(root, deadline, *args, optional=False, byte_limit=None):
    cmd = ['git', '--no-optional-locks', '--literal-pathspecs', '-C', root, *args]
    if byte_limit is not None:
        data = bytearray()
        with subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as proc:
            try:
                while len(data) < byte_limit:
                    if not select.select([proc.stdout], [], [], _remaining(deadline))[0]:
                        raise TimeoutError
                    block = os.read(proc.stdout.fileno(), byte_limit - len(data))
                    if not block:
                        break
                    data.extend(block)
            finally:
                if proc.poll() is None:
                    proc.kill()
        return data.decode(errors='replace')
    result = subprocess.run(cmd,
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=_remaining(deadline), check=not optional)
    return os.fsdecode(result.stdout) if not result.returncode else ''


def _collect_snapshot(root, deadline):
    def git(*args, **kwargs):
        return _git_output(root, deadline, *args, **kwargs)

    files = {}
    if git('rev-parse', '--is-inside-work-tree', optional=True).strip() == 'true':
        status = git('-c', 'status.relativePaths=true', 'status', '--porcelain', '--no-renames', '-uall', '-z', '--', '.')
        numstat = {parts[2]: parts[:2] for row in git('diff', '--no-renames', '--relative', '--numstat', '-z', '--', '.').split('\0')
                   if len(parts := row.split('\t', 2)) == 3}
        for row in filter(None, status.split('\0')):
            _remaining(deadline)
            path = row[3:]
            try:
                stat = (Path(root) / path).lstat()
                stamp = stat.st_mtime_ns, stat.st_size
            except FileNotFoundError:
                stamp = None
            files[path] = row[:2], numstat.get(path), stamp
        return dict(is_git=True, files=files, head=git('rev-parse', '--verify', 'HEAD', optional=True).strip())

    def walk(directory, depth):
        with os.scandir(directory) as entries:
            for entry in entries:
                _remaining(deadline)
                if len(files) >= 2000:
                    return
                if entry.is_dir(follow_symlinks=False):
                    if depth < 5 and entry.name not in _SKIP_DIRS:
                        walk(entry.path, depth + 1)
                else:
                    stat = entry.stat(follow_symlinks=False)
                    files[os.path.relpath(entry.path, root)] = stat.st_mtime_ns, stat.st_size
    walk(root, 1)
    return dict(is_git=False, files=files)


def _snapshot_workspace(workspace_dir: str) -> dict:
    try:
        return _collect_snapshot(workspace_dir, time.monotonic() + 2.4)
    except (OSError, ValueError, subprocess.SubprocessError):
        return {}


def _summarize_workspace_changes(workspace_dir: str, before: dict) -> dict:
    result = dict(is_git=bool(before.get('is_git')), changed_files=[], summary='', diff_excerpt='')
    deadline = time.monotonic() + 2.4
    def git(*args, **kwargs):
        return _git_output(workspace_dir, deadline, *args, **kwargs)
    try:
        if not before:
            raise ValueError
        after = _collect_snapshot(workspace_dir, deadline)
        if after['is_git'] != before['is_git']:
            raise ValueError
        old, new = before['files'], after['files']
        paths = {path for path in old.keys() | new.keys() if old.get(path) != new.get(path)}
        revisions = [before['head']] if before.get('head') else []
        if after.get('head') and after['head'] != before['head']:
            names = (git('diff', '--relative', '--no-renames', '--name-only', '-z', *revisions, after['head'], '--', '.') if revisions else
                     git('ls-tree', '-r', '--name-only', '-z', after['head'], '--', '.'))
            paths.update(filter(None, names.split('\0')))
        selected = sorted(paths)[:30]
        result.update(changed_files=selected, summary=f'检测到 {len(paths)} 项变化，最多展示 30 项')
        if selected and after['is_git']:
            options = ['diff', '--relative', '--no-ext-diff', '--no-textconv', '--no-renames']
            chunks = []
            for rev in ([revisions] if revisions else [['--cached'], []]):
                for flag in ('--stat', '-U2'):
                    chunks.append(git(*options, flag, *rev, '--', *selected, byte_limit=14000)[:3500])
            chunks.extend(f'{path}：未跟踪，{new[path][2][1]} 字节' for path in selected
                          if path in new and new[path][0] == '??' and new[path][2])
            result['diff_excerpt'] = '\n'.join(filter(None, chunks))[:3500]
        elif selected:
            result['summary'] = '；'.join(f'{label} {sum(test(path) for path in paths)} 项' for label, test in
                [('新增', lambda path: path not in old), ('删除', lambda path: path not in new), ('修改', lambda path: path in old and path in new)])
    except (OSError, ValueError, subprocess.SubprocessError):
        result['summary'] = '快照不完整，需独立核查工作区'
    return result


def list_available_harnesses(db: HubDatabase | None = None) -> list[dict[str, Any]]:
    owned = HubDatabase(DB_PATH, read_only=True) if db is None and DB_PATH.exists() else None
    db = db or owned
    try:
        result = []
        for engine, spec in ENGINE_SPECS.items():
            aliases = ALIASES.get(engine, (engine,))
            home = ea.home(engine, ea.active(db, engine), HOME_DIR)
            logged = bool(gb.binding(db, engine)) or cli.has_local_auth(home, engine)
            if engine == 'codex' and not logged:
                config = home / '.codex/config.toml'
                try:
                    logged = config.is_file() and config.stat().st_size > 0
                except OSError:
                    logged = False
            binary = spec['binary']
            if engine == 'glm' and db:
                logged = cli.get_glm_config(db)['has_key']
            elif engine == 'kimi':
                info = cli.inspect_kimi_local_auth(home, db)
                logged = info['logged_in']
                if info['mode'] == 'api_key':
                    binary = ENGINE_SPECS['claude']['binary']
            elif engine == 'muse':
                logged = any((home / name).is_file() for name in ('.muse/auth.json', '.config/muse/auth.json'))
            group = ea.accounts(db, engine)
            bound = gb.bindings(db).get(engine, {})
            active = ea.active(db, engine)
            accounts = [dict(item, active=item['id'] == active,
                             **{f'gateway_{field}': bound.get(item['id'], {}).get(field, '')
                                for field in ('provider_id', 'provider_name', 'protocol')})
                        for item in group['items']]
            result.append(dict(id=engine, name=spec['name'], aliases=list(aliases), installed=os.access(binary, os.X_OK),
                               logged_in=bool(logged), is_custom=False, default_exit=gb.effective_exit(db, engine),
                               accounts=accounts, gateway_binding=gb.engine_status(db, engine).get('gateway_binding')))
        return result
    finally:
        if owned:
            owned.close()


async def _stop_group(proc):
    with contextlib.suppress(ProcessLookupError):
        os.killpg(proc.pid, signal.SIGTERM)
        await asyncio.sleep(.25)
        os.killpg(proc.pid, signal.SIGKILL)
    await proc.wait()


async def run_harness_subagent(harness: str, task: str, workspace_dir: str, permission_mode: str = 'auto',
        model: str = '', effort: str = '', timeout_sec: float = 360.0, db: HubDatabase | None = None,
        exit_router: LocalExitProxyRouter | None = None, on_progress: Callable[[dict[str, Any]], None] | None = None,
        is_cancelled: Callable[[], bool] | None = None, subagent_depth: int | None = None,
        thread_id: str = '', message_id: int | None = None, parent_run_id: str = '', run_id: str = '', *,
        resume_run_id: str = '', task_kind: str = 'implement', allowed_paths: list[str] | str | None = None,
        read_only: bool = False, routing_reason: str = '', account: str = '') -> dict[str, Any]:
    try:
        depth = subagent_depth if subagent_depth is not None else int(os.environ.get('TAILAI_SUBAGENT_DEPTH') or '0')
    except ValueError:
        depth = 2
    if depth not in (0, 1):
        return {'ok': False, 'error': '已达子代理最大嵌套深度 (2)，禁止继续递归调用子代理'}
    run_id = run_id or f'sa_{uuid.uuid4().hex[:12]}'
    task_kind = str(task_kind).strip().lower()
    task_kind = task_kind if task_kind in _TASK_KINDS else 'implement'
    resume_run_id = resume_run_id.strip()
    prev_session_id, prior_context = '', []
    root_run_id, round_index = run_id, 1
    try:
        with _settings_db(db) as settings:
            prefs = settings.get_setting('ui_prefs') or {} if settings else {}
            max_rounds = clamp_review_rounds(os.getenv('TAILAI_DELEGATE_REVIEW_ROUNDS', prefs.get('delegate_review_rounds', 2))) + 1
            previous_account = ''
            if resume_run_id:
                prev = _previous_run(settings, resume_run_id)
                if not prev:
                    return {'ok': False, 'error': f'未找到可续跑的子代理记录: {resume_run_id}'}
                root_run_id = prev.get('root_run_id') or prev['id']
                round_index = int(prev.get('round_index') or 1) + 1
                max_rounds = int(prev.get('max_rounds') or max_rounds)
                if round_index > max_rounds:
                    return dict(ok=False, status='need_human', round_index=prev.get('round_index', 1), max_rounds=max_rounds,
                        error=f'已达自动打回上限（最多打回 {max_rounds - 1} 轮），禁止继续自动返工，请向用户如实列出遗留项')
                if prev.get('workspace_dir') and Path(prev['workspace_dir']).resolve() != Path(workspace_dir).resolve():
                    raise ValueError('禁止跨工作区续跑')
                engine, model, _ = resolve_harness_spec(harness or prev['harness'], model or prev.get('model') or '', db=settings)
                previous_account = (prev.get('stage_metrics') or {}).get('account_id', '')
                old = prev.get('effort') or ''
                prefs = settings.get_setting('ui_prefs') or {}
                levels = {'': 0, 'none': 0, 'minimal': 1, 'low': 2, 'medium': 3, 'high': 4, 'max': 5, 'xhigh': 5, 'ultra': 6}
                if prefs.get('subagent_escalate_effort', True) and (not effort or levels.get(effort, 0) >= levels.get(old, 0)):
                    upgraded = escalate_effort(old or effort, engine)
                    effort = max((upgraded, effort), key=lambda v: levels.get(v, 0))
                effort = effort or old
                routing_reason = f'续跑 {resume_run_id}，思考深度：{old or "默认"} → {effort or "默认"}'
                if allowed_paths is None:
                    allowed_paths = prev.get('allowed_paths')
                prior_context = prev.get('resume_context') or _compact_context(prev.get('task'), prev.get('content'))
            else:
                routed = resolve_routed_subagent_config(settings, harness=harness, model=model, effort=effort,
                                                       account=account, task_kind=task_kind, strict=True)
                engine, model, effort = routed['harness'], routed['model'], routed['effort']
                account = routed.get('account', '')
                routing_reason = routing_reason or routed['routing_reason']
            account = account.strip()
            if engine.startswith('custom_'):
                if not account and previous_account and any(
                        bound_engine == prev['harness'] and key == previous_account
                        for bound_engine, key, _ in gb.find_bindings_for_provider(settings, engine)):
                    account = previous_account
                engine, account = _channel_binding(settings, engine, model, account)
            else:
                if not account and resume_run_id and engine == prev['harness']:
                    account = previous_account
                if account:
                    account = resolve_account(settings, engine, account)
            if resume_run_id and engine == prev['harness'] and (not account or account == previous_account):
                prev_session_id = prev.get('engine_session_id') or ''
        if not (allowed_paths is None or isinstance(allowed_paths, str) or
                isinstance(allowed_paths, list) and all(isinstance(p, str) for p in allowed_paths)):
            raise ValueError('允许修改路径必须是字符串或字符串列表')
        if snap_mod:
            allowed_list = snap_mod.normalize_allowed_paths(workspace_dir, allowed_paths)
        else:
            raw_paths = allowed_paths.split(',') if isinstance(allowed_paths, str) else allowed_paths or []
            root = Path(workspace_dir).resolve()
            allowed_list = [str((root / path.strip()).resolve().relative_to(root)) for path in raw_paths if path.strip()]
    except (ValueError, TypeError) as exc:
        return {'ok': False, 'error': str(exc)}
    thread_id = thread_id or os.getenv('TAILAI_THREAD_ID', '')
    parent_run_id = parent_run_id or os.getenv('TAILAI_PARENT_SUBAGENT_ID', '')
    if message_id is None:
        try:
            message_id = int(os.getenv('TAILAI_MESSAGE_ID') or 0)
        except ValueError:
            message_id = 0
    parent_mode = (os.getenv('TAILAI_PARENT_PERMISSION_MODE') or 'auto').strip().lower()
    mode = 'auto' if permission_mode == 'delegate' else permission_mode
    if parent_mode == 'plan' or read_only or task_kind == 'review':
        mode = 'plan'
    exit_id = resolve_effective_exit_id('auto', engine)
    start = time.monotonic()
    exec_started = None
    base_routing_reason = routing_reason
    owned = proc = None
    lock_stack = contextlib.ExitStack()
    lock_root = ignore_run_ids = None
    before = {}
    acc = cli.StreamTurnAccumulator(engine)
    prompt = task
    gateway = None
    raw_model = ''
    executor = 'native-cli'
    error = ''
    name = ENGINE_SPECS.get(engine, {}).get('name', engine)
    store = None
    owns_store = recorded = False
    last_flush, last_count, last_usage = start, -1, None

    def begin_record():
        nonlocal store, owns_store, recorded
        with contextlib.suppress(Exception):
            owns_store = db is None or getattr(db, 'read_only', False)
            store = HubDatabase(getattr(db, 'db_path', DB_PATH), read_only=False) if owns_store else db
            common = dict(thread_id=thread_id, message_id=message_id, parent_run_id=parent_run_id,
                depth=depth + 1, harness=engine, harness_name=name, model=model, effort=effort, permission_mode=mode,
                exit_id=exit_id, workspace_dir=workspace_dir, task=task)
            try:
                store.create_subagent_run(run_id, **common, root_run_id=root_run_id, resumed_from_run_id=resume_run_id,
                    round_index=round_index, max_rounds=max_rounds, task_kind=task_kind, allowed_paths=allowed_list, routing_reason=routing_reason)
            except TypeError:
                store.create_subagent_run(run_id, **common)
            recorded = True

    def persist(*, extra=None, is_finished=False, **fields):
        if recorded:
            with contextlib.suppress(Exception):
                effective_model = model or getattr(acc, 'detected_model', '')
                if effective_model:
                    fields['model'] = effective_model
                fields.update(thinking=acc.thinking, tool_events=acc.tool_events, content=acc.content,
                              tool_count=len(acc.tool_events), duration_ms=int((time.monotonic()-start)*1000))
                used = bool(acc.api_steps or acc.input_tokens or acc.output_tokens or acc.cost_usd
                            or acc.content or acc.thinking or acc.tool_events)
                if used or gateway:
                    stage = acc.build_telemetry(model=effective_model, user_prompt=task if used else '',
                        final_prompt=prompt if used else '',
                        duration_ms=fields['duration_ms'],
                        finished=is_finished)
                    stage['executor'] = executor
                    fields.update(stage_metrics=stage, **{key: stage[key] for key in
                        ('input_tokens', 'cached_tokens', 'output_tokens', 'reasoning_tokens', 'cost_usd')})
                if account and not gateway:
                    fields.setdefault('stage_metrics', {})['account_id'] = account
                if extra:
                    try:
                        store.update_subagent_run(run_id, **fields, **extra)
                        return
                    except TypeError:
                        pass
                store.update_subagent_run(run_id, **fields)

    def progress():
        nonlocal last_flush, last_count, last_usage
        now, count = time.monotonic(), len(acc.tool_events)
        usage = (len(acc.api_steps), acc.input_tokens, acc.cached_tokens, acc.output_tokens, acc.reasoning_tokens, acc.cost_usd)
        if now - last_flush >= .5 or count != last_count or usage != last_usage:
            last_flush, last_count, last_usage = now, count, usage
            persist()
            if on_progress:
                on_progress(dict(harness_name=name, tool_count=count, run_id=run_id))

    def queued(holders, overlaps):
        nonlocal routing_reason
        routing_reason = f'{base_routing_reason}｜排队等锁：等待 {holders} 释放（{overlaps}）'.lstrip('｜')
        persist(routing_reason=routing_reason)
        if on_progress:
            on_progress(dict(harness_name=name, tool_count=len(acc.tool_events), run_id=run_id,
                             status='queued', routing_reason=routing_reason))

    def execution_remaining():
        remaining = exec_started + exec_budget - time.monotonic()
        if remaining <= 0:
            raise TimeoutError
        return remaining

    try:
        try:
            if not task.strip() or mode not in ('auto', 'plan') or not Path(workspace_dir).is_dir():
                raise ValueError('任务、权限模式或工作区无效')
            if db is None and DB_PATH.exists():
                owned = db = HubDatabase(DB_PATH, read_only=True)
            if engine in ALIASES:
                account = account or ea.active(db, engine)
                lock_stack.enter_context(ea.bound(db, engine, account))
                gateway = gb.provider_for_engine(db, engine)
                if gateway:
                    raw_model = gb.resolve_raw_model(db, engine, model)
                    if model and gateway['models'] and raw_model not in gateway['models']:
                        raise ValueError('所选模型不在此账号绑定的渠道目录中')
                    model = gb.cli_model(engine, gb.binding(db, engine), raw_model)
                    executor = f'{engine}-cli'
                    acc.gateway_billing = gb.billing_fields(db, engine, gateway, raw_model)
                    acc.gateway_multiplier = gateway['cost_multiplier']
                    name = f"{name}（{gb.binding(db, engine)['name']}）"
            if snap_mod and mode == 'auto':
                lock_root = _storage_root('subagent_locks', db, workspace_dir)
                if depth == 1 and parent_run_id:
                    # 即使白名单不重叠也要校验父锁；只跳过祖先锁，子任务仍单独持锁。
                    for lock in snap_mod.inspect_workspace_lock_conflicts(workspace_dir, lock_root):
                        if lock['run_id'] != parent_run_id:
                            continue
                        if not snap_mod._is_ancestor_pid(lock['pid']):
                            raise ValueError('父任务写锁不属于存活的祖先进程，已拒绝等待')
                        parent_paths = lock['allowed_paths']
                        if not allowed_list:
                            allowed_list = list(parent_paths)
                        elif not all(snap_mod.is_path_allowed(path, parent_paths) for path in allowed_list):
                            error = '子任务白名单超出父任务的允许修改路径'
                            return {'ok': False, 'error': error}
                        ignore_run_ids = {parent_run_id}
            if gateway:
                exit_id = gb.effective_exit(db, engine, provider=gateway)
            local = gb.local_gateway(db, engine, gateway)
            if local:
                exit_id = 'direct'
        finally:
            begin_record()
        def check_budget(*, live=False):
            if gateway:
                error = providers.provider_budget_error(store or db, gateway['id'],
                                                        model=raw_model, acc=acc if live else None,
                                                        exclude_run_id=run_id)
                if error:
                    if live:
                        persist()
                    raise providers.ProviderBudgetStopped(error)

        check_budget()
        progress()
        exec_budget = max(15.0, min(float(timeout_sec), 900.0))
        if snap_mod:
            if mode == 'auto':
                # 获锁才开始计入执行预算；排队期间仍保留总耗时供前端展示。
                exec_started, waited = await _queue_workspace_write_lock(lock_stack, workspace_dir, run_id,
                    lock_root, allowed_list, timeout_sec, is_cancelled, queued, ignore_run_ids=ignore_run_ids)
                if waited >= .5:
                    routing_reason = f'{base_routing_reason}｜等锁 {int(round(waited))}s 后执行'.lstrip('｜')
                    persist(routing_reason=routing_reason)
                    if on_progress:
                        on_progress(dict(harness_name=name, tool_count=len(acc.tool_events), run_id=run_id,
                                         status='running', routing_reason=routing_reason))
            before = await asyncio.to_thread(snap_mod.capture_run_baseline, workspace_dir, run_id, allowed_paths=allowed_list,
                read_only=(mode == 'plan'), snap_root=_storage_root('subagent_snaps', db, workspace_dir))
        else:
            before = await asyncio.to_thread(_snapshot_workspace, workspace_dir)
        check_budget()
        env, preexec = cli.get_runner_user_env()
        if engine == 'droid':
            env['HOME'] = str(HOME_DIR)
        ea.environment(env, engine, ea.active(db, engine))
        model = gb.configure_env(db, engine, env, model)
        with ea.bound(db):
            ea.export_selection(env)
        env.update(TAILAI_SUBAGENT_DEPTH=str(depth + 1), TAILAI_PARENT_PERMISSION_MODE=mode,
                   TAILAI_PARENT_SUBAGENT_ID=run_id, TAILAI_THREAD_ID=thread_id, TAILAI_MESSAGE_ID=str(message_id or ''))
        router = None
        if local:
            gb.direct_env(env)
        elif exit_id != 'direct' and exit_router is not None:
            probe = await asyncio.wait_for(exit_router.before_turn(exit_id), 15)
            if not probe.get('ok'):
                raise ValueError('指定出口不可用，已阻断子任务')
            env = exit_router.build_cli_env(env, exit_id, pty_mode=False)
        elif exit_id != 'direct':
            router = LocalExitProxyRouter()
            try:
                _, writer = await asyncio.wait_for(asyncio.open_connection(router.host, router.port), 2)
                writer.close()
                await writer.wait_closed()
            except (TimeoutError, OSError) as exc:
                raise ValueError('本地防裸连网关未监听，已阻断子任务') from exc
            env = router.build_cli_env(env, exit_id, pty_mode=False)
        else:
            for key in ('http_proxy', 'https_proxy', 'all_proxy'):
                env.pop(key, None)
                env.pop(key.upper(), None)
        kimi_mode = 'oauth'
        if engine in ('glm', 'kimi'):
            if db is None and DB_PATH.exists():
                owned = db = HubDatabase(DB_PATH, read_only=True)
            if engine == 'glm':
                config = cli.get_glm_config(db, include_secret=True) if db else {}
                base, token = config.get('anthropic_base'), config.get('api_key')
                model = model or 'glm-5.3'
            else:
                auth = cli.inspect_kimi_local_auth(Path(env['HOME']), db)
                kimi_mode = auth['mode']
                base, token = 'https://api.kimi.com/coding', auth.get('token')
            if engine == 'glm' or kimi_mode == 'api_key':
                if not token:
                    raise ValueError('子代理未配置密钥')
                env.update(CLAUDE_CONFIG_DIR=cli.ThreadRunManager._ensure_isolated_claude_home(env['HOME'], '.claude-' + engine),
                           ANTHROPIC_BASE_URL=base, ANTHROPIC_AUTH_TOKEN=token, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC='1')
                acc = cli.StreamTurnAccumulator('claude')
                if engine == 'kimi':
                    model = model or 'kimi-for-coding'
        bounded_task = task
        if allowed_list:
            bounded_task += '\n安全边界：仅允许修改以下白名单路径：' + json.dumps(allowed_list, ensure_ascii=False) + '；禁止执行 git commit / git push / git reset --hard。'
        supplement = cli.local_rules_text(workspace_dir).strip()
        prompt = f'当前工作区补充规则：\n{supplement[:128000]}\n\n{bounded_task}' if supplement else bounded_task
        if engine == 'codex' and prev_session_id:
            acc._codex_usage_baseline = cli.codex_usage_baseline(
                env.get('CODEX_HOME') or str(Path(env['HOME']) / '.codex'), prev_session_id)
        resume_options = dict(resume_session_id=prev_session_id) if prev_session_id else {}
        if prior_context and not prev_session_id:
            prompt = '上轮任务与回复（供参考）：' + json.dumps(prior_context, ensure_ascii=False) + '\n本轮任务：' + prompt
        if engine in ('pi', 'openclaw'):
            cmd, payload = await asyncio.to_thread(cli.build_cli_command, engine, prompt, workspace_dir, model, effort, mode, env=env, **resume_options)
            acc.session_id = cmd[cmd.index('--session-id') + 1]
        else:
            cmd, payload = cli.build_cli_command(engine, prompt, workspace_dir, model, effort, mode, kimi_mode=kimi_mode, **resume_options)
        if is_cancelled and is_cancelled():
            raise ValueError('子任务已取消')
        if exec_started is None:
            exec_started = time.monotonic()
        execution_remaining()
        check_budget()
        # 启动途中被取消也要拿到进程句柄，才能回收整个进程组。
        launch = asyncio.create_task(asyncio.create_subprocess_exec(*cmd, cwd=workspace_dir, env=env, preexec_fn=preexec,
            start_new_session=preexec is None, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL, limit=4*1024*1024))
        try:
            proc = await asyncio.shield(launch)
        except asyncio.CancelledError:
            with contextlib.suppress(Exception):
                proc = await launch
            raise

        async def consume():
            if payload:
                proc.stdin.write(payload)
                await proc.stdin.drain()
            proc.stdin.close()
            async for line in proc.stdout:
                changed = acc.feed_line(line.decode(errors='replace'))
                if gateway and 'usage' in changed:
                    check_budget(live=True)
                if changed:
                    progress()
            return await proc.wait()

        remaining = execution_remaining()
        stream = asyncio.create_task(consume())
        try:
            async with asyncio.timeout(remaining):
                while not stream.done():
                    if is_cancelled and is_cancelled():
                        raise ValueError('子任务已取消')
                    progress()
                    await asyncio.wait([stream], timeout=.2)
                rc = stream.result()
                if acc.finish(rc) == 'error':
                    error = f'原生客户端执行失败（退出码 {rc}）'
        finally:
            stream.cancel()
            await asyncio.gather(stream, return_exceptions=True)
    except asyncio.CancelledError:
        error = '子任务已取消'
        raise
    except TimeoutError:
        error = '子任务超时'
    except Exception as exc:
        error = str(exc) or type(exc).__name__
    finally:
        async def finish():
            nonlocal error
            if proc and (error or proc.returncode is None):
                await _stop_group(proc)
            changes = dict(changed_files=[], summary='快照不完整，需独立核查工作区', diff_excerpt='')
            if before and snap_mod:
                try:
                    changes.update(await asyncio.to_thread(snap_mod.collect_run_changes, workspace_dir, before, allowed_paths=allowed_list))
                    if not before.get('is_git'):
                        changes['diff_excerpt'] = ''
                except Exception as exc:
                    error = error or f'工作区核验失败：{exc}'
            elif before:
                changes = await asyncio.to_thread(_summarize_workspace_changes, workspace_dir, before)
            if is_cancelled and is_cancelled():
                error = '子任务已取消'
            status = 'cancelled' if error == '子任务已取消' else 'error' if error else 'done'
            extra = dict(file_changes=changes.get('file_changes', []), allowed_paths=allowed_list, engine_session_id=acc.session_id or prev_session_id,
                         effort=effort, routing_reason=routing_reason, resume_context=_compact_context(task, acc.content))
            persist(extra=extra, is_finished=True, status=status, error_text=error, changed_files=changes['changed_files'], change_summary=changes['summary'],
                    diff_excerpt=changes['diff_excerpt'], finished_at=time.time())
            return changes

        # 信号也可能在采集差异时到来，等收尾落库后再释放写锁。
        finishing = asyncio.create_task(finish())
        try:
            changes = await asyncio.shield(finishing)
        except asyncio.CancelledError:
            error = '子任务已取消'
            await finishing
            raise
        finally:
            lock_stack.close()
            if owns_store and store:
                with contextlib.suppress(Exception):
                    store.close()
            if owned:
                owned.close()
    tools = [item['title'] for item in acc.tool_events[:12]]
    paths = changes['changed_files']
    evidence = (f"共 {len(paths)} 个文件：{', '.join(paths[:15])}" + (' 等' if len(paths) > 15 else '')
                if paths else '本次未检测到工作区文件变更')
    if paths or not before or '不完整' in changes['summary']:
        evidence = '\n'.join(filter(None, (evidence, changes['summary'], changes['diff_excerpt'])))
    for key, label in [('out_of_scope_files', '越界修改'), ('secret_warning_files', '敏感文件'), ('head_changed', 'Git HEAD 已改变')]:
        if changes.get(key):
            evidence += f'\n⚠ {label}：' + (', '.join(changes[key]) if isinstance(changes[key], list) else '请核验')
    duration = int((time.monotonic()-start)*1000)
    return dict(ok=not error, run_id=run_id, parent_run_id=parent_run_id, depth=depth+1, harness=engine, harness_name=name, model=model, effort=effort, permission_mode=mode,
                exit_id=exit_id, duration_ms=duration, tool_count=len(acc.tool_events), tools=tools, content=acc.content, executor=executor,
                round_index=round_index, max_rounds=max_rounds, root_run_id=root_run_id, routing_reason=routing_reason,
                thinking_chars=len(acc.thinking), error=error,
                changed_files=paths, change_summary=changes['summary'], diff_excerpt=changes['diff_excerpt'],
                formatted_report=f'子代理：{name}｜会话：{run_id}｜模式：{mode}｜出口：{exit_id}｜耗时：{duration} 毫秒｜轮次：{round_index}/{max_rounds}\n【工作区客观变更】{evidence}\n【子代理自述】\n' + (error or acc.content))


def main():
    parser = argparse.ArgumentParser(description='TailAI 原生子代理')
    parser.add_argument('--harness', '-H', default='', help='原生引擎：' + ', '.join(ALIASES))
    parser.add_argument('--cwd', '-C', default=os.getcwd())
    parser.add_argument('--mode', choices=('auto', 'plan', 'delegate'), default='plan' if (os.getenv('TAILAI_PARENT_PERMISSION_MODE') or '').strip().lower() == 'plan' else 'auto')
    parser.add_argument('--model', '-m', default='')
    parser.add_argument('--effort', '-e', default='')
    parser.add_argument('--account', default='', help='引擎账号 ID 或备注名')
    parser.add_argument('--timeout', type=float)
    parser.add_argument('--json', action='store_true')
    parser.add_argument('--resume', default='')
    parser.add_argument('--task-kind', choices=_TASK_KINDS, default='implement')
    parser.add_argument('--allowed-paths', default='')
    parser.add_argument('--read-only', action='store_true')
    parser.add_argument('--inspect', default='')
    parser.add_argument('--file', default='')
    parser.add_argument('--list', action='store_true')
    parser.add_argument('task', nargs='?')
    args = parser.parse_args()
    with _settings_db(None) as db, ea.inherited(db, os.environ):
        return _main(args, parser, db)


def _main(args, parser, db):
    if args.list:
        print(json.dumps(list_available_harnesses(db), ensure_ascii=False, indent=2))
        return 0
    if args.inspect:
        try:
            print(inspect_run_diff(db, args.inspect, args.file))
            return 0
        except ValueError as exc:
            parser.error(str(exc))
    task = args.task or (sys.stdin.read() if not sys.stdin.isatty() else '')
    try:
        account = getattr(args, 'account', '')
        config = (dict(harness=args.harness, model=args.model, effort=args.effort,
                       timeout=args.timeout or 360, account=account, routing_reason='') if args.resume else
                  resolve_routed_subagent_config(db, task_kind=args.task_kind, harness=args.harness, model=args.model,
                                                effort=args.effort, account=account, timeout=args.timeout, strict=True))
        options = dict(routing_reason=config['routing_reason'])
        if args.resume:
            options['resume_run_id'] = args.resume
        if args.allowed_paths or args.read_only or args.task_kind != 'implement':
            options.update(allowed_paths=args.allowed_paths or None, read_only=args.read_only, task_kind=args.task_kind)

        async def run_cli():
            loop = asyncio.get_running_loop()
            main_task = asyncio.current_task()
            cancelled_by_signal = None

            def cancel(signum):
                nonlocal cancelled_by_signal
                # 重复信号不打断正在执行的回收与落库。
                if cancelled_by_signal is None:
                    cancelled_by_signal = signum
                    main_task.cancel()

            with contextlib.ExitStack() as handlers:
                for signum in (signal.SIGTERM, signal.SIGINT):
                    with contextlib.suppress(NotImplementedError, RuntimeError):
                        loop.add_signal_handler(signum, cancel, signum)
                        handlers.callback(loop.remove_signal_handler, signum)
                try:
                    result = await run_harness_subagent(config['harness'], task, args.cwd, args.mode,
                        config['model'], config['effort'], config['timeout'], db=db,
                        is_cancelled=lambda: cancelled_by_signal is not None,
                        **({'account': config['account']} if config.get('account') else {}), **options)
                except asyncio.CancelledError:
                    if cancelled_by_signal is None:
                        raise
                    result = None
                return result, cancelled_by_signal

        result, cancelled_by_signal = asyncio.run(run_cli())
        if cancelled_by_signal is not None:
            return 128 + cancelled_by_signal
    except ValueError as exc:
        parser.error(str(exc))
    print(json.dumps(result, ensure_ascii=False) if args.json else result.get('formatted_report') or result['error'])
    return int(not result['ok'])


if __name__ == '__main__':
    sys.exit(main())
