"""只读取当前原生会话的 JSONL 与数据库中的真实压缩记录。"""
from datetime import datetime, timezone
from functools import lru_cache
import json
import os
from pathlib import Path
import re
import stat
import time

from . import engine_accounts as ea
from .config import HOME_DIR

_SESSION_ID = re.compile(r'[A-Za-z0-9][A-Za-z0-9_-]{0,127}')
_CODEX_COMPACT = {'compacted', 'context_compacted', 'thread.compacted'}


def _integer(value):
    return value if type(value) is int and value >= 0 else None


def _timestamp(value):
    if isinstance(value, (int, float)) and 0 < value < float('inf'):
        return value
    if isinstance(value, str):
        try:
            date = datetime.fromisoformat(value)
            return (date if date.tzinfo else date.replace(tzinfo=timezone.utc)).timestamp()
        except (ValueError, OverflowError, OSError):
            pass
    return None


@lru_cache(maxsize=512)
def _find_path(root, engine, sid, bucket):
    for directory, dirs, files in os.walk(root, followlinks=False):
        dirs.sort(reverse=True)
        for name in sorted(files, reverse=True):
            if (name == f'{sid}.jsonl' if engine == 'claude' else
                    name.startswith('rollout-') and name.endswith(f'-{sid}.jsonl')):
                path = Path(directory) / name
                if not path.is_symlink():
                    return path
    return None


@lru_cache(maxsize=512)
def _cached_path(root, engine, sid):
    return _find_path(root, engine, sid, int(time.monotonic() // 2))


def _transcript(home, engine, sid):
    if engine == 'agy':
        return home / '.gemini/antigravity-cli/brain' / sid / '.system_generated/logs/transcript.jsonl'
    root = home / ('.codex/sessions' if engine == 'codex' else '.claude/projects')
    path = _cached_path(root, engine, sid)
    if path is None or not path.is_file():
        return _find_path(root, engine, sid, int(time.monotonic() // 2))
    return path


def _open_log(path):
    # 每一级都禁止跟随软链，防止会话路径指向凭据或其他文件。
    dir_flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    directory = os.open(path.anchor, dir_flags)
    try:
        for part in path.parts[1:-1]:
            subdir = os.open(part, dir_flags, dir_fd=directory)
            os.close(directory)
            directory = subdir
        fd = os.open(path.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory)
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            os.close(fd)
            raise OSError('会话日志不是普通文件')
        return os.fdopen(fd, 'rb')
    finally:
        os.close(directory)


def _rows(stream, size):
    remaining = size
    while remaining > 0:
        line = stream.readline(remaining)
        if not line:
            break
        remaining -= len(line)
        try:
            row = json.loads(line)
        except (ValueError, RecursionError):
            continue
        if isinstance(row, dict):
            yield row


def _agy_user(row):
    content = row.get('content')
    if not isinstance(content, str):
        return True
    if '<USER_REQUEST>' in content:
        content = content.split('<USER_REQUEST>', 1)[1].split('</USER_REQUEST>', 1)[0]
    return content.strip() != '/compact'


def _claude_user(row):
    if row.get('isMeta') or row.get('isCompactSummary') or row.get('isSidechain'):
        return False
    message = row.get('message')
    content = message.get('content') if isinstance(message, dict) else None
    if isinstance(content, list):
        return any(isinstance(part, dict) and part.get('type') in {'text', 'image', 'document'} for part in content)
    return isinstance(content, str) and bool(content.strip())


def _native_status(engine, rows):
    turns = fallback_turns = 0
    checkpoints = []
    refreshed = False
    for row in rows:
        kind = row.get('type')
        when = _timestamp(row.get('created_at') or row.get('timestamp'))
        boundary, reply, extra = None, False, {}
        if engine == 'agy':
            turns += kind == 'USER_INPUT' and _agy_user(row)
            if kind == 'CHECKPOINT' and row.get('status') == 'DONE':
                boundary = kind
                inp, cached = (_integer(row.get(key)) for key in ('input_tokens', 'cache_read_tokens'))
                extra = dict(step_index=_integer(row.get('step_index')),
                             pre_tokens=(inp or 0) + (cached or 0) if inp is not None or cached is not None else None,
                             post_tokens=_integer(row.get('output_tokens')))
            reply = kind == 'PLANNER_RESPONSE'
        elif engine == 'claude':
            turns += kind == 'user' and _claude_user(row)
            if kind == 'system' and row.get('subtype') in ('compact_boundary', 'compaction'):
                boundary = row['subtype']
                meta = row.get('compactMetadata') or row.get('compact_metadata') or {}
                if isinstance(meta, dict):
                    extra = dict(pre_tokens=_integer(meta.get('preTokens', meta.get('pre_tokens'))),
                                 trigger=meta.get('trigger') if isinstance(meta.get('trigger'), str) else None)
            message = row.get('message')
            reply = kind == 'assistant' and not row.get('isSidechain') and (
                not isinstance(message, dict) or message.get('model') != '<synthetic>')
        else:
            payload = row.get('payload')
            payload = payload if isinstance(payload, dict) else {}
            event = payload.get('type') if kind in ('event_msg', 'response_item') else kind
            role = payload.get('role') if kind == 'response_item' and event == 'message' else None
            turns += event == 'user_message'
            fallback_turns += role == 'user'
            boundary = event if isinstance(event, str) and event in _CODEX_COMPACT else None
            item = row.get('item')
            reply = role == 'assistant' or event in ('agent_message', 'assistant_message') or (
                kind == 'item.completed' and isinstance(item, dict) and item.get('type') == 'agent_message')
        if boundary:
            # Codex 可为同一次压缩同时写 compacted 与 context_compacted。
            if engine == 'codex' and checkpoints and not refreshed:
                previous, previous_fallback, encodings = checkpoints[-1]
                if boundary not in encodings and turns == previous['compacted_turns'] and fallback_turns == previous_fallback:
                    encodings.add(boundary)
                    if previous['created_at'] is None:
                        previous['created_at'] = when
                    continue
            checkpoints.append((dict(compacted_turns=turns, created_at=when, **extra), fallback_turns, {boundary}))
            refreshed = False
        elif reply and checkpoints:
            refreshed = True
    if not checkpoints:
        return None
    if engine == 'codex' and turns == 0:
        turns = fallback_turns
        for checkpoint, count, _ in checkpoints:
            checkpoint['compacted_turns'] = count
    items = [checkpoint for checkpoint, _, _ in checkpoints]
    last = items[-1]
    return dict(source='native_transcript', mode='native', engine=engine, compact_count=len(items),
                total_turns=turns, turns_after=max(0, turns - last['compacted_turns']),
                last_compacted_at=last['created_at'], refreshed_after_compact=refreshed, checkpoints=items, **last)


@lru_cache(maxsize=512)
def _read_log(engine, path, mtime_ns, size):
    with _open_log(path) as stream:
        return _native_status(engine, _rows(stream, size))


def read_native(thread, *, home=None, session_key=None):
    sessions = thread.get('engine_sessions')
    if not isinstance(sessions, dict):
        return None
    if session_key is None:
        def rank(key):
            session = sessions[key]
            return (_integer(session.get('synced_msg_id')) or 0, key.split(':', 1)[0] == thread.get('preferred_engine'))
        session_key = max((key for key, value in sessions.items() if isinstance(key, str)
                           and isinstance(value, dict) and value.get('session_id')), key=rank, default='')
    engine, separator, account = session_key.partition(':')
    session = sessions.get(session_key)
    sid = session.get('session_id') if isinstance(session, dict) else None
    if engine not in ('agy', 'codex', 'claude') or not isinstance(sid, str) or not _SESSION_ID.fullmatch(sid):
        return None
    try:
        account_home = ea.home(engine, account if separator else ea.DEFAULT, HOME_DIR if home is None else home).absolute()
        path = _transcript(account_home, engine, sid)
        if path is None:
            return None
        info = path.stat(follow_symlinks=False)
        if stat.S_ISREG(info.st_mode):
            return _read_log(engine, path, info.st_mtime_ns, info.st_size)
    except (OSError, ValueError):
        pass
    return None


def read_db_status(db, tid, checkpoint, events):
    events = [event for event in events if event.get('status') == 'done' and _integer(event.get('after_msg_id'))]
    cutoff = _integer(checkpoint.get('cutoff')) if checkpoint else None
    if cutoff:
        event = next((event for event in reversed(events) if event['mode'] == 'web_fallback'), None)
        source, mode, count = 'web_checkpoint', 'web_fallback', len(events) + (event is None)
    elif events:
        event = events[-1]
        cutoff = event['after_msg_id']
        source, mode, count = 'compact_events', event['mode'], len(events)
    else:
        return None
    before, after = db.compact_turn_counts(tid, cutoff)
    return dict(source=source, mode=mode, engine=event.get('engine') if event else None,
                after_msg_id=cutoff, compact_count=count, total_turns=before + after, compacted_turns=before,
                turns_after=after, refreshed_after_compact=after > 0,
                last_compacted_at=event.get('created_at') if event else None)


def read_status(db, thread, events=None, *, session_key=None):
    tid = thread['id']
    checkpoint = db.compact_checkpoint(tid)
    if not checkpoint.get('cutoff'):
        native = read_native(thread, session_key=session_key)
        if native is not None:
            return native
    return read_db_status(db, tid, checkpoint, events if events is not None else db.list_compact_events(tid))
