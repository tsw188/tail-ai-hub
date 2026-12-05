from __future__ import annotations

import errno
import fcntl
import hashlib
import json
import math
import os
import re
import shutil
import stat
import subprocess
import tempfile
import time
import uuid
from contextlib import ExitStack, contextmanager
from pathlib import Path, PureWindowsPath

from .config import DATA_DIR

# 与执行器保持相同的遍历边界，不反向导入执行器。
_SKIP_DIRS = {'.git', 'node_modules', '.node24', '.node24-global', '.venv', '.kimi-venv', '__pycache__', 'backups', '.tailai_uploads', '.pytest_cache', 'subagent_snaps', 'subagent_locks'}
_RUNTIME_DIRS = {'data', 'home', 'logs'}
_BINARY = set('.png .jpg .jpeg .gif .webp .pdf .doc .docx .xls .xlsx .ppt .pptx .zip .gz .tar .sqlite .db .bin .woff .woff2 .so .exe'.split())
_SECRET = re.compile(r'sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z\-_]{35}|ghp_[A-Za-z0-9]{36}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----')
_LIMIT = 2000
_MIB = 1024 * 1024
_BUSY = '当前工作区已有写模式子代理正在执行，请等待完成或改用只读模式'
_CONFLICT = '文件在本轮结束后已被修改，已拒绝覆盖以保护新改动'


def _relative(root, value, *, absolute=False, no_links=False):
    path = Path(value)
    if '..' in path.parts or '\x00' in value or '.git' in path.parts:
        raise ValueError(f'不安全的路径：{value}')
    if path.is_absolute():
        if not absolute or not path.is_relative_to(root):
            raise ValueError(f'路径越界：{value}')
        path = path.relative_to(root)
    current = root
    for component in path.parts:
        current /= component
        if current.is_symlink():
            try:
                target = current.resolve().relative_to(root)
            except (ValueError, RuntimeError, OSError) as exc:
                raise ValueError(f'不安全的符号链接：{value}') from exc
            if no_links or '.git' in target.parts:
                raise ValueError(f'不安全的符号链接：{value}')
    return path.as_posix()


def normalize_allowed_paths(workspace_dir: str, raw_paths: list[str] | str | None = None) -> list[str]:
    root = Path(workspace_dir).resolve()
    items = raw_paths.split(',') if isinstance(raw_paths, str) else raw_paths or []
    result = []
    for item in items:
        value = item.strip().replace('\\', '/')
        if not value:
            continue
        if PureWindowsPath(value).drive:
            raise ValueError(f'路径越界：{value}')
        rel = _relative(root, value, absolute=True)
        if rel != '.' and rel not in result:
            result.append(rel)
    return result


def is_path_allowed(rel_path: str, allowed_paths: list[str] | None = None) -> bool:
    return not allowed_paths or any(rel_path == r or rel_path.startswith(r + '/') for r in allowed_paths)


def default_storage_root(kind: str, db=None, workspace_dir: str | Path | None = None) -> Path:
    if kind not in ('subagent_snaps', 'subagent_locks'):
        raise ValueError('未知存储类型')
    if getattr(db, 'db_path', None):
        candidate = Path(db.db_path).parent / kind
    elif 'PYTEST_CURRENT_TEST' in os.environ:
        candidate = Path(tempfile.gettempdir()) / f'tailai_{kind}'
    else:
        candidate = DATA_DIR / kind
    if workspace_dir is not None and candidate.resolve().is_relative_to(Path(workspace_dir).resolve()):
        return Path(tempfile.gettempdir()) / f'tailai_{kind}'
    return candidate


def _storage(root, override, kind):
    storage = Path(default_storage_root(kind, workspace_dir=root) if override is None else override).resolve()
    if storage.is_relative_to(root):
        raise ValueError('快照和锁必须存储在工作区之外')
    return storage


def _lock_dir(workspace_dir, lock_root):
    root = Path(workspace_dir).resolve()
    key = hashlib.sha256(os.fsencode(root)).hexdigest()
    return _storage(root, lock_root, 'subagent_locks') / (key + '.locks')


def _try_lock(fd):
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError as exc:
        if exc.errno in (errno.EACCES, errno.EAGAIN):
            return False
        raise
    return True


def paths_overlap(paths_a: list[str] | None, paths_b: list[str] | None) -> bool:
    return not paths_a or not paths_b or any(
        a == b or a.startswith(b + '/') or b.startswith(a + '/') for a in paths_a for b in paths_b)


@contextmanager
def _coordinated(directory):
    # 协调锁文件不删除，避免并发调用锁住不同的索引节点。
    fd = os.open(directory / '.coord.lock', os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        os.close(fd)


def _held_workspace_locks(directory):
    for path in directory.glob('*.lock'):
        if path.name == '.coord.lock':
            continue
        with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW), 'r', encoding='utf-8') as stream:
            if _try_lock(stream.fileno()):
                path.unlink()
                continue
            try:
                meta = json.load(stream)
            except (ValueError, RecursionError):
                meta = None
        meta = meta if isinstance(meta, dict) else {}
        paths = meta.get('allowed_paths')
        # 元数据不完整时，只信任内核的持锁状态，按整工作区冲突处理。
        if not isinstance(paths, list) or not all(isinstance(p, str) and p for p in paths):
            paths = []
        ts = meta.get('ts')
        yield dict(run_id=meta['run_id'] if isinstance(meta.get('run_id'), str) else '',
                   pid=meta['pid'] if type(meta.get('pid')) is int and meta['pid'] > 0 else None,
                   ts=ts if type(ts) is int or isinstance(ts, float) and math.isfinite(ts) else 0,
                   allowed_paths=paths)


def _is_ancestor_pid(ancestor_pid: int | None, child_pid: int | None = None) -> bool:
    pid = os.getpid() if child_pid is None else child_pid
    if type(ancestor_pid) is not int or ancestor_pid <= 0 or ancestor_pid == pid:
        return False
    seen = set()
    # 从子进程向上最多走 32 条父子关系，并确认命中的父进程未退出。
    for _ in range(33):
        if type(pid) is not int or pid <= 0 or pid in seen:
            return False
        seen.add(pid)
        try:
            status = dict(line.split(':', 1) for line in
                          Path(f'/proc/{pid}/status').read_text(encoding='utf-8', errors='replace').splitlines()
                          if ':' in line)
            state = status['State'].split()[0]
            if state in ('Z', 'X', 'x'):
                return False
            if pid == ancestor_pid:
                return True
            pid = int(status['PPid'])
        except (OSError, ValueError, KeyError, IndexError):
            return False
    return False


def _has_conflict(directory, paths, *, ignore_run_ids: set[str] | frozenset[str] | None = None):
    ignored = ignore_run_ids or ()
    return any(other['run_id'] not in ignored and paths_overlap(paths, other['allowed_paths'])
               for other in _held_workspace_locks(directory))


def inspect_workspace_lock_conflicts(workspace_dir: str, lock_root: Path | str | None = None, *,
                                     target_paths: list[str] | str | None = None,
                                     ignore_run_ids: set[str] | frozenset[str] | None = None) -> list[dict]:
    ignored = ignore_run_ids or ()
    targets = normalize_allowed_paths(workspace_dir, target_paths)
    directory = _lock_dir(workspace_dir, lock_root)
    if not directory.exists():
        return []
    conflicts = []
    with _coordinated(directory):
        for lock in _held_workspace_locks(directory):
            other = lock['allowed_paths']
            if lock['run_id'] in ignored or not paths_overlap(targets, other):
                continue
            overlaps = (list(dict.fromkeys(
                a if len(a) >= len(b) else b for a in targets for b in other if paths_overlap([a], [b])
            ))[:4] if targets and other else ['全工作区'])
            conflicts.append(dict(lock, overlap_paths=overlaps))
    return sorted(conflicts, key=lambda lock: lock['ts'])


def is_workspace_write_locked(workspace_dir: str, lock_root: Path | str | None = None, *,
                              target_paths: list[str] | str | None = None,
                              ignore_run_ids: set[str] | frozenset[str] | None = None) -> bool:
    targets = normalize_allowed_paths(workspace_dir, target_paths)
    directory = _lock_dir(workspace_dir, lock_root)
    if not directory.exists():
        return False
    with _coordinated(directory):
        return _has_conflict(directory, targets, ignore_run_ids=ignore_run_ids)


@contextmanager
def acquire_workspace_write_lock(workspace_dir: str, run_id: str = '', lock_root: Path | str | None = None, *,
                                 allowed_paths: list[str] | str | None = None,
                                 ignore_run_ids: set[str] | frozenset[str] | None = None):
    paths = normalize_allowed_paths(workspace_dir, allowed_paths)
    directory = _lock_dir(workspace_dir, lock_root)
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = directory / (uuid.uuid4().hex + '.lock')
    with ExitStack() as stack:
        with _coordinated(directory):
            if _has_conflict(directory, paths, ignore_run_ids=ignore_run_ids):
                raise ValueError(_BUSY)
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
            stream = stack.enter_context(os.fdopen(fd, 'w'))
            try:
                if not _try_lock(fd):
                    raise ValueError(_BUSY)
                json.dump(dict(run_id=run_id, pid=os.getpid(), ts=time.time(), allowed_paths=paths), stream)
                stream.flush()
            except BaseException:
                path.unlink()
                raise
        try:
            yield
        finally:
            with _coordinated(directory):
                path.unlink()


def _git(root, *args):
    result = subprocess.run(['git', '--no-optional-locks', '-C', root, *args], capture_output=True)
    return result.stdout if result.returncode == 0 else b''


def _head(root):
    return _git(root, 'rev-parse', '--verify', 'HEAD').decode().strip()


def _walk(directory, depth=None):
    service_root = Path(directory).resolve() == DATA_DIR.parent.resolve()
    for parent, dirs, files in os.walk(directory):
        level = len(Path(parent).relative_to(directory).parts) + 1
        skip = _SKIP_DIRS | _RUNTIME_DIRS if service_root and level == 1 else _SKIP_DIRS
        dirs[:] = sorted(d for d in dirs if d not in skip and (depth is None or level < depth))
        for name in sorted(files):
            yield Path(parent) / name


def _candidates(root, is_git, rules):
    runtime_dirs = {root / d for d in _RUNTIME_DIRS} if root == DATA_DIR.parent.resolve() else set()

    def runtime_path(path):
        if not runtime_dirs:
            return False
        return any(p.is_relative_to(d) for p in (path, path.resolve()) for d in runtime_dirs)

    def paths():
        if is_git:
            prefix = os.fsdecode(_git(root, 'rev-parse', '--show-prefix').removesuffix(b'\n'))
            excludes = [f':(exclude){d}' for d in _RUNTIME_DIRS] if runtime_dirs else []
            rows = _git(root, 'status', '--porcelain', '--no-renames', '-uall', '-z', '--', '.', *excludes)
            for row in rows.split(b'\0'):
                name = os.fsdecode(row[3:])
                if name and name.startswith(prefix):
                    yield root / name[len(prefix):]
        for rule in rules:
            path = root / rule
            if runtime_path(path):
                continue
            if path.is_dir():
                yield from _walk(path)
            else:
                yield path
        yield from _walk(root, 5)

    found = set()
    for path in paths():
        try:
            rel = _relative(root, path.relative_to(root).as_posix())
            if rel not in found and not runtime_path(path) and path.is_file():
                found.add(rel)
        except (OSError, ValueError):
            continue
        if len(found) > _LIMIT:
            found.remove(rel)
            return found, True
    return found, False


def _fingerprint(path, backup=None):
    with path.open('rb') as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode):
            raise ValueError('不是常规文件')
        snap_file = ''
        if backup and info.st_size <= _MIB:
            data = stream.read(_MIB + 1)
            if len(data) <= _MIB:
                backup.write_bytes(data)
                snap_file = str(backup)
                digest = hashlib.sha256(data)
            else:
                stream.seek(0)
                digest = hashlib.file_digest(stream, 'sha256')
        else:
            digest = hashlib.file_digest(stream, 'sha256')
    return dict(sha256=digest.hexdigest(), size=info.st_size, mtime_ns=info.st_mtime_ns,
                is_binary=path.suffix.lower() in _BINARY, pre_snap_file=snap_file)


def capture_run_baseline(workspace_dir: str, run_id: str, *, allowed_paths: list[str] | None = None,
                         read_only: bool = False, snap_root: Path | str | None = None) -> dict:
    root = Path(workspace_dir).resolve()
    is_git = _git(root, 'rev-parse', '--is-inside-work-tree').strip() == b'true'
    result = dict(read_only=read_only, is_git=is_git, head=_head(root) if is_git else '', snap_dir='', files={})
    if read_only:
        return result
    rules = normalize_allowed_paths(workspace_dir, allowed_paths)
    if not run_id or Path(run_id).name != run_id or run_id in ('.', '..'):
        raise ValueError('无效的执行编号')
    directory = _storage(root, snap_root, 'subagent_snaps') / run_id
    if directory.resolve().is_relative_to(root):
        raise ValueError('快照不能位于工作区中')
    directory.mkdir(mode=0o700, parents=True)
    result['snap_dir'] = str(directory)
    candidates, result['scan_limited'] = _candidates(root, is_git, rules)
    for rel in candidates:
        backup = directory / (hashlib.sha1(os.fsencode(rel)).hexdigest() + '.before')
        result['files'][rel] = _fingerprint(root / rel, backup)
    return result


def _diff(root, rel, before, exists):
    # 只改写差异头；截断展示后仍统计后续行并检测密钥。
    output = []
    remaining = 24000
    added = removed = 0
    secret = hunk = False
    with tempfile.TemporaryDirectory() as tmp:
        if before:
            shutil.copyfile(before, Path(tmp) / 'before')
        if exists:
            shutil.copyfile(root / rel, Path(tmp) / 'after')
        args = ['git', 'diff', '--no-index', '--no-color', '--no-ext-diff', '--no-textconv',
                '--src-prefix=a/', '--dst-prefix=b/', '--unified=3', '--',
                'before' if before else os.devnull, 'after' if exists else os.devnull]
        with subprocess.Popen(args, cwd=tmp, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as proc:
            for raw in proc.stdout:
                line = raw.decode(errors='replace')
                if line.startswith('@@ '):
                    hunk = True
                if not hunk:
                    if line.startswith('diff --git '):
                        line = f'diff --git a/{rel} b/{rel}\n'
                    elif line.startswith('--- '):
                        line = f'--- a/{rel}\n'
                    elif line.startswith('+++ '):
                        line = f'+++ b/{rel}\n'
                    elif line.startswith('Binary files '):
                        line = '[二进制文件变更]\n'
                elif line.startswith('+'):
                    added += 1
                    secret |= not line.startswith('+++') and bool(_SECRET.search(line))
                elif line.startswith('-'):
                    removed += 1
                if remaining:
                    output.append(line[:remaining])
                    remaining -= len(output[-1])
            if proc.wait() not in (0, 1):
                raise ValueError('无法生成本轮差异')
    return ''.join(output), added, removed, secret


def collect_run_changes(workspace_dir: str, baseline: dict, *, allowed_paths: list[str] | None = None) -> dict:
    result = dict(is_git=bool(baseline and baseline.get('is_git')), changed_files=[], file_changes=[],
                  out_of_scope_files=[], secret_warning_files=[], head_changed=False, summary='', diff_excerpt='')
    if not baseline or baseline.get('read_only'):
        return result
    root = Path(workspace_dir).resolve()
    rules = normalize_allowed_paths(workspace_dir, allowed_paths)
    old = baseline['files']
    result['head_changed'] = _head(root) != baseline['head']
    changes = 0
    candidates, limited = _candidates(root, result['is_git'], rules)
    if baseline.get('scan_limited'):
        # 未备份不等于原先不存在；不能把溢出扫描范围的旧文件当作可删除的新文件。
        candidates.intersection_update(old)
    for rel in sorted(candidates | old.keys()):
        path = root / rel
        try:
            _relative(root, rel)
        except ValueError:
            continue
        prior = old.get(rel, {})
        exists = path.is_file()
        digest = _fingerprint(path)['sha256'] if exists else ''
        if digest == prior.get('sha256', ''):
            continue
        changes += 1
        outside = not is_path_allowed(rel, rules)
        if outside:
            result['out_of_scope_files'].append(rel)
        if changes > 30:
            continue
        snap = prior.get('pre_snap_file', '')
        text, added, removed, secret = '', 0, 0, False
        if path.suffix.lower() in _BINARY:
            text = '[二进制文件变更]'
        elif not prior or (snap and Path(snap).is_file()):
            text, added, removed, secret = _diff(root, rel, snap, exists)
        warnings = ['超出允许修改路径'] if outside else []
        if secret:
            warnings.append('疑似硬编码密钥或私钥')
            result['secret_warning_files'].append(rel)
        result['changed_files'].append(rel)
        result['file_changes'].append(dict(path=rel, change_type=('deleted' if not exists else 'modified' if prior else 'added'),
                                          added_lines=added, removed_lines=removed, out_of_scope=outside, secret_warning=secret,
                                          warnings=warnings, diff_text=text, pre_exists=bool(prior), pre_snap_file=snap,
                                          after_sha256=digest, reverted=False))
    result['summary'] = f'检测到 {changes} 项净变化，最多展示 30 项'
    if limited or baseline.get('scan_limited'):
        result['summary'] += '；警告：文件扫描达到上限，报告可能不完整'
    for key, label in [('out_of_scope_files', '超出允许修改路径'), ('secret_warning_files', '疑似硬编码密钥或私钥'), ('head_changed', 'Git HEAD 已改变')]:
        if result[key]:
            result['summary'] += f'；警告：{label}'
    if result['is_git']:
        result['diff_excerpt'] = '\n'.join(c['diff_text'] for c in result['file_changes'])[:3500]
    return result


def inspect_run_change(file_changes: list[dict], file_path: str = '', max_chars: int = 24000) -> str:
    if file_path:
        name = Path(file_path.strip().replace('\\', '/')).as_posix()
        for item in file_changes:
            if item['path'] == name:
                return (f"{name} ({item['change_type']}, +{item['added_lines']} -{item['removed_lines']})\n" + item['diff_text'])[:max_chars]
        return f'未找到文件变更：{name}'
    return '\n'.join(item['diff_text'] for item in file_changes)[:max_chars]


@contextmanager
def _parent_fd(root, rel, create):
    # 固定父目录描述符，避免在检查后跟随被替换的目录链接。
    flags = os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY
    fd = os.open(root, flags)
    try:
        for part in Path(rel).parts[:-1]:
            if create:
                try:
                    os.mkdir(part, dir_fd=fd)
                except FileExistsError:
                    pass
            child = os.open(part, flags, dir_fd=fd)
            os.close(fd)
            fd = child
        yield fd
    finally:
        os.close(fd)


def revert_single_file(workspace_dir: str, change_item: dict) -> dict:
    root = Path(workspace_dir).resolve()
    rel = change_item.get('path', '')
    try:
        rel = _relative(root, rel, no_links=True)
        if rel == '.':
            raise ValueError('文件路径不能为空')
        if change_item.get('reverted'):
            return dict(ok=True, path=rel, action='noop', already_reverted=True, message='该文件此前已回滚')
        name = Path(rel).name
        deleted = change_item['change_type'] == 'deleted'
        conflict = dict(ok=False, path=rel, error=_CONFLICT)
        snap = Path(change_item.get('pre_snap_file') or '.')
        with _parent_fd(root, rel, deleted) as fd:
            try:
                info = os.stat(name, dir_fd=fd, follow_symlinks=False)
            except FileNotFoundError:
                info = None
            if deleted:
                if info is not None:
                    return conflict
            else:
                if not info or not stat.S_ISREG(info.st_mode):
                    return conflict
                with os.fdopen(os.open(name, os.O_RDONLY | os.O_NOFOLLOW, dir_fd=fd), 'rb') as stream:
                    if hashlib.file_digest(stream, 'sha256').hexdigest() != change_item.get('after_sha256'):
                        return conflict
            if not change_item.get('pre_exists'):
                os.unlink(name, dir_fd=fd)
                return dict(ok=True, path=rel, action='deleted', already_reverted=False, message=f'已移除本轮新建文件 {rel}')
            if not snap.is_file() or snap.is_symlink():
                return dict(ok=False, path=rel, error='执行前快照缺失')
            temp = '.rollback-' + uuid.uuid4().hex
            tmp_fd = os.open(temp, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600, dir_fd=fd)
            try:
                with os.fdopen(tmp_fd, 'wb') as dest, snap.open('rb') as src:
                    shutil.copyfileobj(src, dest)
                    if info:
                        os.fchmod(dest.fileno(), info.st_mode & 0o777)
                if deleted:
                    # 不覆盖在复制快照期间重新出现的同名文件。
                    try:
                        os.link(temp, name, src_dir_fd=fd, dst_dir_fd=fd)
                    except FileExistsError:
                        return conflict
                else:
                    current = os.stat(name, dir_fd=fd, follow_symlinks=False)
                    if (current.st_dev, current.st_ino, current.st_ctime_ns) != (info.st_dev, info.st_ino, info.st_ctime_ns):
                        return conflict
                    os.replace(temp, name, src_dir_fd=fd, dst_dir_fd=fd)
            finally:
                try:
                    os.unlink(temp, dir_fd=fd)
                except FileNotFoundError:
                    pass
            return dict(ok=True, path=rel, action='restored', already_reverted=False, message=f'已恢复文件 {rel} 至执行前状态')
    except FileNotFoundError:
        return dict(ok=False, path=rel, error=_CONFLICT)
    except (OSError, ValueError) as exc:
        return dict(ok=False, path=rel, error=str(exc))
