"""工作台共享的引擎账号索引；此处不存储登录凭据。"""
from contextlib import contextmanager
from contextvars import ContextVar
from functools import wraps
from pathlib import Path
import hashlib
import json
import re
import shutil
import time
import uuid

from .config import ENGINE_SPECS, HOME_DIR

_INIT_HOME_DIR = HOME_DIR
ROOT = HOME_DIR / '.engine-accounts'
INDEX = 'engine_accounts_v1'
DEFAULT = 'default'
_selection = ContextVar('engine_account_selection', default=None)


def _trash_root() -> Path:
    """返回账号回收站根目录（默认及替换 HOME_DIR 时为 HOME_DIR/.engine-accounts-trash）。"""
    if HOME_DIR != _INIT_HOME_DIR or ROOT == _INIT_HOME_DIR / '.engine-accounts':
        return Path(HOME_DIR) / '.engine-accounts-trash'
    return Path(ROOT).parent / '.engine-accounts-trash'


def registry(db):
    return (db.get_setting(INDEX) or {}) if db else {}


def accounts(db, engine):
    if engine not in ENGINE_SPECS:
        raise ValueError('仅内置引擎支持账号切换')
    return registry(db).get(engine, {'active': DEFAULT, 'items': [{'id': DEFAULT, 'name': '默认账号'}]})


def choose(db, engine, account):
    group = accounts(db, engine)
    if not any(row['id'] == account for row in group['items']):
        raise ValueError('该引擎下没有这个账号')
    return account


def change(db, engine, *, name=None, activate=None, rename=None, remove=None):
    # 路由在单工作进程内同步完成读改写，中间不让出事件循环。
    index = registry(db)
    group = accounts(db, engine)
    if name is not None:
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 48 or not name.strip().isprintable():
            raise ValueError('请填写 1 到 48 字的账号备注')
        if len(group['items']) >= 32 or any(row['name'] == name.strip() for row in group['items']):
            raise ValueError('备注已存在或账号数已达 32 个')
        key = uuid.uuid4().hex
        directory = home(engine, key, ROOT)
        ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
        directory.parent.mkdir(mode=0o700, exist_ok=True)
        directory.mkdir(mode=0o700)
        group['items'].append({'id': key, 'name': name.strip()})
    elif rename is not None:
        # 支持默认账号与扩展账号修改备注名
        if not isinstance(rename, (tuple, list)) or len(rename) != 2:
            raise ValueError('账号改名参数无效')
        acct_id, new_name = rename
        acct_id = choose(db, engine, acct_id)
        if not isinstance(new_name, str) or not 1 <= len(new_name.strip()) <= 48 or not new_name.strip().isprintable():
            raise ValueError('请填写 1 到 48 字的账号备注')
        clean_name = new_name.strip()
        if any(row['id'] != acct_id and row['name'] == clean_name for row in group['items']):
            raise ValueError('备注已存在或账号数已达 32 个')
        for row in group['items']:
            if row['id'] == acct_id:
                row['name'] = clean_name
                break
        gw_meta = (db.get_setting('engine_account_gateway_bindings_v1') or {}) if db else {}
        if isinstance(gw_meta, dict) and acct_id in (gw_meta.get(engine) or {}):
            gw_meta[engine][acct_id]['name'] = clean_name
            db.set_setting('engine_account_gateway_bindings_v1', gw_meta)
    elif remove is not None:
        # 安全移除非默认账号：归档目录至回收站并自动回退默认账号，严禁 rm -rf
        if not isinstance(remove, str) or not remove.strip():
            raise ValueError('请指定要移除的账号')
        if remove == DEFAULT:
            raise ValueError('禁止移除默认账号')
        acct_id = choose(db, engine, remove)
        directory = home(engine, acct_id, ROOT)
        if directory.exists() or directory.is_symlink():
            trash_dir = _trash_root()
            trash_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
            trash_dir.chmod(0o700)
            ts = int(time.time())
            dest = trash_dir / f'{engine}-{acct_id}-{ts}'
            seq = 1
            while dest.exists() or dest.is_symlink():
                dest = trash_dir / f'{engine}-{acct_id}-{ts}-{seq}'
                seq += 1
            shutil.move(str(directory), str(dest))
            if dest.is_dir() and not dest.is_symlink():
                dest.chmod(0o700)
        if group.get('active') == acct_id:
            group['active'] = DEFAULT
        group['items'] = [row for row in group['items'] if row['id'] != acct_id]
        gw_meta = (db.get_setting('engine_account_gateway_bindings_v1') or {}) if db else {}
        if isinstance(gw_meta, dict) and acct_id in (gw_meta.get(engine) or {}):
            gw_meta[engine].pop(acct_id, None)
            db.set_setting('engine_account_gateway_bindings_v1', gw_meta)
    else:
        group['active'] = choose(db, engine, activate)
    index[engine] = group
    db.set_setting(INDEX, index)
    return group


@contextmanager
def bound(db, engine=None, account=None, *, fresh=False):
    previous = None if fresh else _selection.get()
    selected = previous if previous is not None else {e: g['active'] for e, g in registry(db).items()}
    if engine is not None:
        selected = {**selected, engine: account}
    token = _selection.set(selected)
    try:
        yield
    finally:
        _selection.reset(token)


def pinned(fn=None, *, fresh=False):
    if fn is None:
        return lambda fn: pinned(fn, fresh=fresh)
    @wraps(fn)
    async def run(self, *args, **kwargs):
        with bound(self.db, fresh=fresh):
            return await fn(self, *args, **kwargs)
    return run


def active(db, engine):
    selection = _selection.get()
    if selection is not None:
        return selection.get(engine, DEFAULT)
    return registry(db).get(engine, {}).get('active', DEFAULT)


def scoped(key, account):
    return key if account == DEFAULT else f'{key}:{account}'


def home(engine, account, legacy):
    if account == DEFAULT:
        return Path(legacy)
    if engine not in ENGINE_SPECS or not isinstance(account, str) or not re.fullmatch('[0-9a-f]{32}', account):
        raise ValueError('无效的引擎账号')
    return ROOT / engine / account


def export_selection(env):
    env['TAILAI_ENGINE_ACCOUNTS'] = json.dumps(_selection.get() or {})


@contextmanager
def inherited(db, env):
    # 跨外壳调用的子任务沿用父轮次选择；只接受已登记账号。
    with bound(db):
        if 'TAILAI_ENGINE_ACCOUNTS' in env:
            ids = json.loads(env['TAILAI_ENGINE_ACCOUNTS'])
            if not isinstance(ids, dict):
                raise ValueError('子任务账号选择无效')
            token = _selection.set({e: choose(db, e, a) for e, a in ids.items()})
            try:
                yield
            finally:
                _selection.reset(token)
        else:
            yield


def environment(env, engine, account):
    if engine in ('pi', 'openclaw'):
        target = home(engine, account, env['HOME'])
        if account != DEFAULT and not target.is_dir():
            raise ValueError('账号目录不存在')
        if account != DEFAULT:
            for key in list(env):
                if key.startswith(('PI_', 'OPENCLAW_', 'XDG_')) or key.endswith(('_API_KEY', '_TOKEN', '_CREDENTIALS', '_BASE_URL')):
                    env.pop(key, None)
        env.update(HOME=str(target), NODE_USE_ENV_PROXY='1')
        if engine == 'pi':
            env.setdefault('PI_CODING_AGENT_DIR', str(target / '.pi/agent'))
        else:
            state = env.setdefault('OPENCLAW_STATE_DIR', str(target / '.openclaw'))
            env.setdefault('OPENCLAW_CONFIG_PATH', str(Path(state) / 'openclaw.json'))
        return env
    if account == DEFAULT:
        return env
    target = home(engine, account, env['HOME'])
    if not target.is_dir():
        raise ValueError('账号目录不存在，请检查服务端账号存储')
    # 不继承指向其他账号的外部配置路径或认证覆盖变量。
    overrides = ('XDG_CONFIG_HOME XDG_DATA_HOME XDG_CACHE_HOME XDG_STATE_HOME XDG_RUNTIME_DIR '
                 'CODEX_HOME CODEX_API_KEY OPENAI_API_KEY OPENAI_BASE_URL OPENAI_ORG_ID '
                 'CLAUDE_CONFIG_DIR CLAUDE_CODE_OAUTH_TOKEN CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR '
                 'ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN ANTHROPIC_BASE_URL '
                 'KIMI_SHARE_DIR KIMI_CONFIG_FILE KIMI_API_KEY KIMI_BASE_URL MOONSHOT_API_KEY '
                 'GEMINI_CLI_HOME GEMINI_API_KEY GOOGLE_API_KEY GOOGLE_APPLICATION_CREDENTIALS '
                 'FACTORY_API_KEY FACTORY_CONFIG_DIR '
                 'MUSE_AUTH_PATH MUSE_API_KEY META_API_KEY')
    for name in overrides.split():
        env.pop(name, None)
    env.update(HOME=str(target), MUSE_NO_AUTO_UPDATE='1')
    return env


def snapshot(owner, attr, key, ttl):
    # 默认组合沿用旧库键，其余组合用稳定摘要隔离磁盘记录和在途任务。
    from .swr import Snapshot
    selected = tuple(sorted((e, a) for e, a in (_selection.get() or {}).items() if a != DEFAULT))
    if not hasattr(owner, '_account_snapshots'):
        owner._account_snapshots = {}
    entries = owner._account_snapshots.setdefault(attr, {(): getattr(owner, attr)})
    if selected not in entries:
        sig = hashlib.sha256(json.dumps(selected, separators=(',', ':')).encode()).hexdigest()[:12]
        entries[selected] = Snapshot(f'{key}:{sig}', ttl, owner.db)
    snap = entries[selected]
    setattr(owner, attr, snap)
    return snap


def invalidate_snapshots(owner, attr):
    entries = getattr(owner, '_account_snapshots', {}).get(attr)
    for snap in entries.values() if entries else (getattr(owner, attr),):
        snap.invalidate()
