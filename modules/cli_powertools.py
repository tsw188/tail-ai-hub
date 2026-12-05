"""原生 CLI 会话诊断、思考翻译与备用账号快捷切换工具。

本模块只做只读解析与本地账号索引操作：
- 原生日志优先复用 compaction_reader 的 O_NOFOLLOW 安全读取，绝不触碰任何凭据文件；
- 翻译请求必须显式经过传入的代理出口，禁止直连外网泄露源站 IP。
"""
from __future__ import annotations

import json
import re
import stat
from collections import OrderedDict
from pathlib import Path
from typing import Any

import httpx

from . import engine_accounts as ea
from . import gateway_bridge as gb
from . import usage_core
from .compaction_reader import _open_log, _rows, _timestamp, _transcript
from .config import ENGINE_SPECS, HOME_DIR, MODEL_CONTEXT_WINDOWS
from .telemetry_core import estimate_turn_cost_usd

_SESSION_ID = re.compile(r'[A-Za-z0-9][A-Za-z0-9_-]{0,127}')
_NATIVE_ENGINES = ('agy', 'codex', 'claude')
_GTX_URL = 'https://translate.googleapis.com/translate_a/single'
_CODE_BLOCK = re.compile(r'```.*?```', re.S)
# 纯数字特殊标记，翻译接口通常原样保留，避免英文占位词被意译或加空格。
_CODE_RESTORE = re.compile(r'\[\[\s*7391(\d{4})\s*\]\]')


def _code_token(index: int) -> str:
    return f'[[7391{index:04d}]]'

# antigravity-usage-monitor 同款 9 类异常及中文名。
ANOMALY_LABELS: dict[str, str] = {
    'cache_drop': '缓存骤降',
    'cache_miss': '大输入零缓存',
    'context_spike': '单步上下文暴涨',
    'context_high': '窗口高水位',
    'slow_ttft': '慢首字延迟',
    'low_tps': '低生成吞吐',
    'slow_tool': '慢工具调用',
    'tool_error': '工具执行报错',
    'quota_or_api_error': '配额或接口异常',
}

# 翻译结果的进程内 LRU 缓存，最多保留 128 条。
_TRANSLATE_CACHE: OrderedDict[tuple[str, str], dict[str, Any]] = OrderedDict()
_TRANSLATE_CACHE_MAX = 128


def _int(value) -> int:
    if isinstance(value, bool):
        return 0
    if isinstance(value, int) and value >= 0:
        return value
    if isinstance(value, str) and value.isascii() and value.isdecimal() and len(value) <= 16:
        return int(value)
    return 0


def _ts(value) -> float | None:
    # 直接复用 compaction_reader 的 ISO-8601 / epoch 解析，避免原生时间戳被丢弃。
    return _timestamp(value)


def _session_id(value) -> str:
    return value if isinstance(value, str) and _SESSION_ID.fullmatch(value) else ''


def _window_limit(engine: str, model: str, explicit: int = 0) -> int:
    if explicit > 0:
        return explicit
    table = MODEL_CONTEXT_WINDOWS.get(engine) or {}
    if model in table:
        return int(table[model])
    lowered = model.lower()
    for name, size in table.items():
        if name.lower() == lowered:
            return int(size)
    # 深度后缀模型（如 model-name-high）按去掉档位后的前缀匹配。
    for name, size in table.items():
        if lowered.startswith(name.lower() + '-'):
            return int(size)
    return int(usage_core.DEFAULT_CONTEXT_WINDOWS.get(engine, 200_000))


def _read_native_rows(engine: str, sid: str, home: Path | None = None) -> list[dict[str, Any]] | None:
    """安全读取原生 CLI JSONL；路径逐级 O_NOFOLLOW，软链或非普通文件直接放弃。"""
    if engine not in _NATIVE_ENGINES or not _session_id(sid):
        return None
    base = Path(home or HOME_DIR)
    try:
        path = _transcript(base, engine, sid)
        if path is None:
            return None
        path = Path(path)
        if path.is_symlink():
            return None
        info = path.stat(follow_symlinks=False)
        if not stat.S_ISREG(info.st_mode):
            return None
        with _open_log(path) as stream:
            return list(_rows(stream, info.st_size))
    except (OSError, ValueError, RuntimeError):
        return None


def _tool_summary(items: Any) -> str:
    names: list[str] = []
    if isinstance(items, list):
        for item in items[:6]:
            if isinstance(item, dict):
                name = item.get('name') or item.get('tool') or item.get('type') or item.get('title')
                if name:
                    names.append(str(name)[:40])
            elif isinstance(item, str):
                names.append(item[:40])
    return '、'.join(names)


def _agy_steps(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    steps: list[dict[str, Any]] = []
    turn, model = 0, ''
    for index, row in enumerate(rows):
        kind = row.get('type')
        if kind == 'USER_INPUT':
            turn += 1
            continue
        if kind == 'GENERIC':
            model = row.get('model') or model
            continue
        if kind not in ('PLANNER_RESPONSE', 'CHECKPOINT'):
            continue
        if not any(key in row for key in ('input_tokens', 'cache_read_tokens', 'output_tokens')):
            continue
        model = row.get('model') or model
        # AGY 的 input_tokens 是未命中缓存的新增输入，cache_read_tokens 才是命中缓存部分；
        # 二者相加才是本轮完整上下文，否则命中率会超过 100% 并误报缓存骤降。
        raw_in = _int(row.get('input_tokens'))
        cached = _int(row.get('cache_read_tokens'))
        out = _int(row.get('output_tokens'))
        total = _int(row.get('total_tokens'))
        split_reported = (
            (total > 0 and total == raw_in + cached + out)
            or cached > raw_in
            or ('cache_read_tokens' in row and 'total_tokens' not in row)
        )
        input_tokens = raw_in + cached if split_reported else raw_in
        created = _ts(row.get('created_at'))
        duration_ms = 0
        if created is not None:
            # 该步记录的是开始时刻，紧随其后的下一条记录时间戳减去它即真实耗时。
            for following in rows[index + 1:]:
                # 两轮之间的用户输入代表用户停顿阅读，不能算进上一轮末步耗时，
                # 否则会把几分钟的阅读时间误判为 low_tps。
                if following.get('type') == 'USER_INPUT':
                    break
                following_ts = _ts(following.get('created_at'))
                if following_ts is None:
                    continue
                delta_ms = (following_ts - created) * 1000
                if 0 < delta_ms < 3_600_000:
                    duration_ms = int(delta_ms)
                break
        status = str(row.get('status') or 'done').lower()
        steps.append(dict(
            turn_index=max(turn, 1), message_id=None, source='main', engine='agy', model=model,
            phase='compact' if kind == 'CHECKPOINT' else ('answer' if out else 'thinking'),
            input_tokens=input_tokens, cached_tokens=cached, output_tokens=out,
            reasoning_tokens=0, duration_ms=duration_ms, ttft_ms=None,
            tool_summary=_tool_summary(row.get('tool_calls')), status='error' if status == 'error' else 'done',
            cache_reported=('cache_read_tokens' in row),
            window_tokens=None, created_at=created,
        ))
    return steps


def _codex_steps(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    steps: list[dict[str, Any]] = []
    turn, model, window, pending_tool = 0, '', 0, ''
    for row in rows:
        kind = row.get('type')
        payload = row.get('payload') if isinstance(row.get('payload'), dict) else {}
        if kind == 'turn_context':
            model = payload.get('model') or model
        elif kind == 'event_msg' and payload.get('type') == 'task_started':
            turn += 1
            window = _int(payload.get('model_context_window')) or window
        elif kind == 'response_item' and payload.get('type') in ('function_call', 'custom_tool_call'):
            pending_tool = str(payload.get('name') or payload.get('tool_name') or '')[:40]
        elif kind == 'event_msg' and payload.get('type') == 'token_count':
            info = payload.get('info') or {}
            last = info.get('last_token_usage') or {}
            if not last:
                continue
            window = _int(info.get('model_context_window')) or window
            steps.append(dict(
                turn_index=max(turn, 1), message_id=None, source='main', engine='codex', model=model,
                phase='answer' if _int(last.get('output_tokens')) else 'thinking',
                input_tokens=_int(last.get('input_tokens')), cached_tokens=_int(last.get('cached_input_tokens')),
                output_tokens=_int(last.get('output_tokens')), reasoning_tokens=_int(last.get('reasoning_output_tokens')),
                duration_ms=0, ttft_ms=None, tool_summary=pending_tool, status='done',
                cache_reported=('cached_input_tokens' in last), window_tokens=window or None,
                created_at=_ts(row.get('timestamp')),
            ))
            pending_tool = ''
    return steps


def _claude_steps(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    steps: list[dict[str, Any]] = []
    turn, model = 0, ''
    for row in rows:
        kind = row.get('type')
        if kind == 'user':
            turn += 1
            continue
        if kind != 'assistant':
            continue
        message = row.get('message') if isinstance(row.get('message'), dict) else {}
        usage = message.get('usage') if isinstance(message.get('usage'), dict) else {}
        if not usage:
            continue
        model = message.get('model') or model
        base = _int(usage.get('input_tokens'))
        cache_read = _int(usage.get('cache_read_input_tokens'))
        cache_create = _int(usage.get('cache_creation_input_tokens'))
        content = message.get('content') if isinstance(message.get('content'), list) else []
        is_error = bool(row.get('isApiErrorMessage'))
        steps.append(dict(
            turn_index=max(turn, 1), message_id=None, source='main', engine='claude', model=model,
            phase='answer' if _int(usage.get('output_tokens')) else 'thinking',
            # 统一口径：input_tokens 表示本轮完整上下文（未命中 + 缓存读取 + 新建缓存）。
            input_tokens=base + cache_read + cache_create, cached_tokens=cache_read,
            output_tokens=_int(usage.get('output_tokens')), reasoning_tokens=0,
            duration_ms=0, ttft_ms=None, tool_summary=_tool_summary(content), status='error' if is_error else 'done',
            cache_reported=True, window_tokens=None, created_at=_ts(row.get('timestamp')),
        ))
    return steps


def _native_steps(engine: str, sid: str) -> list[dict[str, Any]] | None:
    rows = _read_native_rows(engine, sid)
    if not rows:
        return None
    if engine == 'agy':
        return _agy_steps(rows)
    if engine == 'codex':
        return _codex_steps(rows)
    return _claude_steps(rows)


def _thread_native(thread: dict[str, Any]) -> tuple[str, str, list[dict[str, Any]]] | None:
    sessions = thread.get('engine_sessions')
    if not isinstance(sessions, dict):
        return None
    preferred = thread.get('preferred_engine') or ''

    def rank(item):
        key, value = item
        engine, _, account = key.partition(':')
        return (
            engine != preferred,
            -(_int(value.get('synced_msg_id')) if isinstance(value, dict) else 0),
        )

    for key, value in sorted(sessions.items(), key=rank):
        if not isinstance(value, dict):
            continue
        engine, _, account = key.partition(':')
        sid = _session_id(value.get('session_id'))
        if engine not in _NATIVE_ENGINES or not sid:
            continue
        try:
            home = ea.home(engine, account or ea.DEFAULT, HOME_DIR)
        except ValueError:
            home = HOME_DIR
        rows = _read_native_rows(engine, sid, home)
        if rows:
            if engine == 'agy':
                return engine, sid, _agy_steps(rows)
            if engine == 'codex':
                return engine, sid, _codex_steps(rows)
            return engine, sid, _claude_steps(rows)
    return None


def _message_raw_steps(message: dict[str, Any], turn_index: int) -> list[dict[str, Any]]:
    metrics = message.get('stage_metrics') if isinstance(message.get('stage_metrics'), dict) else {}
    phases = metrics.get('phases') if isinstance(metrics.get('phases'), dict) else {}
    tools = message.get('tool_events') if isinstance(message.get('tool_events'), list) else []
    api_steps = metrics.get('api_steps') if isinstance(metrics.get('api_steps'), list) else []
    engine = message.get('engine') or ''
    model = message.get('model') or ''
    status = str(message.get('status') or 'done')
    ttft = metrics.get('ttft_ms', metrics.get('first_body_ms'))
    window = _int(message.get('context_window')) or 0
    tool_summary = _tool_summary(tools)
    tool_error = any(isinstance(t, dict) and t.get('status') == 'error' for t in tools)
    max_tool_ms = max((_int(t.get('duration_ms')) for t in tools if isinstance(t, dict)), default=0)
    tool_phase = phases.get('tools') if isinstance(phases.get('tools'), dict) else {}
    phase_steps = tool_phase.get('steps') if isinstance(tool_phase.get('steps'), list) else []
    if phase_steps:
        max_tool_ms = max(max_tool_ms, max((_int(t.get('duration_ms')) for t in phase_steps if isinstance(t, dict)), default=0))
        tool_summary = tool_summary or _tool_summary(phase_steps)
    error_blob = f"{message.get('error_text') or ''} {message.get('content') or ''}"
    quota = status in ('error', 'interrupted') or bool(re.search(r'\b429\b|RESOURCE_EXHAUSTED', error_blob, re.I))
    common = dict(
        turn_index=turn_index, message_id=message.get('id'), source='main', engine=engine, model=model,
        phase=metrics.get('current_phase') or 'done', ttft_ms=_int(ttft) if ttft is not None else None,
        window_tokens=window or None, created_at=None,
    )
    if api_steps:
        out: list[dict[str, Any]] = []
        for index, step in enumerate(api_steps):
            if not isinstance(step, dict):
                continue
            is_last = index == len(api_steps) - 1
            out.append(dict(
                **common,
                input_tokens=_int(step.get('input_tokens')), cached_tokens=_int(step.get('cached_tokens')),
                output_tokens=_int(step.get('output_tokens')), reasoning_tokens=_int(step.get('reasoning_tokens')),
                duration_ms=_int(step.get('duration_ms')), tool_summary=tool_summary if is_last else '',
                status=status, cache_reported=bool(step.get('cache_reported', _int(step.get('cached_tokens')) > 0)),
                tool_duration_ms=max_tool_ms if is_last else 0, tool_error=tool_error and is_last,
                quota_error=quota and is_last,
            ))
        return out
    # 无逐跳数组时用消息聚合值补一条，保证轻量引擎与自定义渠道也能看到监控。
    inp = _int(message.get('input_tokens'))
    out_tok = _int(message.get('output_tokens'))
    if not (inp or out_tok):
        return []
    return [dict(
        **common,
        input_tokens=inp, cached_tokens=_int(message.get('cached_tokens')), output_tokens=out_tok,
        reasoning_tokens=_int(message.get('reasoning_tokens')), duration_ms=_int(message.get('duration_ms')),
        tool_summary=tool_summary, status=status,
        cache_reported=_int(message.get('cached_tokens')) > 0 or bool(metrics.get('cache_reported')),
        tool_duration_ms=max_tool_ms, tool_error=tool_error, quota_error=quota,
    )]


def _subagent_raw_steps(message: dict[str, Any], turn_index: int) -> list[dict[str, Any]]:
    runs = message.get('subagent_runs') if isinstance(message.get('subagent_runs'), list) else []
    out: list[dict[str, Any]] = []
    for run_index, run in enumerate(runs):
        if not isinstance(run, dict):
            continue
        run_id = str(run.get('id') or run.get('run_id') or f'sub-{message.get("id")}-{run_index}')
        metrics = run.get('stage_metrics') if isinstance(run.get('stage_metrics'), dict) else {}
        api_steps = metrics.get('api_steps') if isinstance(metrics.get('api_steps'), list) else []
        status = str(run.get('status') or 'done')
        quota = status in ('error', 'interrupted')
        engine = run.get('harness') or ''
        model = run.get('model') or ''
        task = str(run.get('task') or '')[:60]
        ttft = metrics.get('ttft_ms', metrics.get('first_body_ms'))
        if api_steps:
            for index, step in enumerate(api_steps):
                if not isinstance(step, dict):
                    continue
                out.append(dict(
                    turn_index=turn_index, message_id=message.get('id'), source='subagent', run_id=run_id,
                    engine=engine, model=model,
                    phase='subagent', input_tokens=_int(step.get('input_tokens')),
                    cached_tokens=_int(step.get('cached_tokens')), output_tokens=_int(step.get('output_tokens')),
                    reasoning_tokens=_int(step.get('reasoning_tokens')), duration_ms=_int(step.get('duration_ms')),
                    ttft_ms=_int(ttft) if ttft is not None else None, tool_summary=task,
                    status=status, cache_reported=bool(step.get('cache_reported', _int(step.get('cached_tokens')) > 0)),
                    window_tokens=None, created_at=None, tool_duration_ms=0, tool_error=False,
                    quota_error=quota and index == len(api_steps) - 1,
                ))
            continue
        inp, cached, out_tok = (_int(run.get(key)) for key in ('input_tokens', 'cached_tokens', 'output_tokens'))
        if not (inp or out_tok):
            continue
        out.append(dict(
            turn_index=turn_index, message_id=message.get('id'), source='subagent', run_id=run_id,
            engine=engine, model=model,
            phase='subagent', input_tokens=inp, cached_tokens=cached, output_tokens=out_tok,
            reasoning_tokens=_int(run.get('reasoning_tokens')), duration_ms=_int(run.get('duration_ms')),
            ttft_ms=_int(ttft) if ttft is not None else None, tool_summary=task, status=status,
            cache_reported=cached > 0, window_tokens=None, created_at=None, tool_duration_ms=0,
            tool_error=False, quota_error=quota,
        ))
    return out


def _messages_raw_steps(messages: list[dict[str, Any]], default_engine: str = '', default_model: str = '') -> list[dict[str, Any]]:
    raw: list[dict[str, Any]] = []
    turn = 0
    for message in messages:
        if not isinstance(message, dict):
            continue
        role = message.get('role')
        if role == 'user':
            turn += 1
            continue
        if role != 'assistant':
            continue
        if not message.get('engine') and default_engine:
            message = dict(message, engine=default_engine)
        if not message.get('model') and default_model:
            message = dict(message, model=default_model)
        raw.extend(_message_raw_steps(message, max(turn, 1)))
        raw.extend(_subagent_raw_steps(message, max(turn, 1)))
    return raw


def _finalize(raw_steps: list[dict[str, Any]], default_engine: str = '') -> list[dict[str, Any]]:
    """补全派生指标并逐跳标记 9 类异常。"""
    steps: list[dict[str, Any]] = []
    prev_main: dict[str, Any] | None = None
    prev_by_run: dict[str, dict[str, Any]] = {}
    prev_created: dict[str, float] = {}
    for index, raw in enumerate(raw_steps, 1):
        engine = raw.get('engine') or default_engine
        model = raw.get('model') or ''
        source = raw.get('source') or 'main'
        run_id = raw.get('run_id')
        inp = _int(raw.get('input_tokens'))
        cached = _int(raw.get('cached_tokens'))
        out = _int(raw.get('output_tokens'))
        reported = bool(raw.get('cache_reported')) or cached > 0
        # 缓存命中率安全夹紧到 100%，避免分项口径异常时出现 1733% 这类误导值。
        cache_pct = min(100.0, round(cached * 100.0 / inp, 1)) if inp > 0 and reported else None
        window = _window_limit(engine, model, _int(raw.get('window_tokens')))
        window_pct = round(inp * 100.0 / window, 1) if inp > 0 and window > 0 else None
        duration = _int(raw.get('duration_ms'))
        created = raw.get('created_at')
        if duration <= 0 and created and prev_created.get('main') and source == 'main':
            # 原生日志没有显式耗时，用相邻步时间戳差近似。
            delta = (created - prev_created['main']) * 1000
            if 0 < delta < 3_600_000:
                duration = int(delta)
        tps = round(out / (duration / 1000.0), 1) if duration > 0 and out > 0 else None
        # 子代理拥有独立上下文窗口：只与同一 run 的上一步比较，严禁跨源比较。
        comparison = prev_main if source == 'main' else (prev_by_run.get(run_id) if run_id else None)
        delta_tokens = inp - comparison['input_tokens'] if comparison is not None else None
        anomalies: list[str] = []
        if comparison is not None:
            prev_in = _int(comparison.get('input_tokens'))
            prev_pct = comparison.get('cache_hit_pct')
            if cache_pct is not None and prev_pct is not None:
                if inp >= 8000 and prev_pct - cache_pct >= 35:
                    anomalies.append('cache_drop')
                elif inp >= 25000 and cache_pct < 25 and prev_pct >= 60:
                    anomalies.append('cache_drop')
            if delta_tokens is not None and (delta_tokens >= 30000 or
                                             (prev_in >= 4000 and delta_tokens >= prev_in and delta_tokens >= 16000)):
                anomalies.append('context_spike')
        if reported and inp >= 12000 and cached == 0:
            anomalies.append('cache_miss')
        if window_pct is not None and window_pct >= 75.0:
            anomalies.append('context_high')
        ttft = raw.get('ttft_ms')
        if ttft is not None and ttft >= 20000:
            anomalies.append('slow_ttft')
        if out >= 180 and tps is not None and 0 < tps < 12.0:
            anomalies.append('low_tps')
        if _int(raw.get('tool_duration_ms')) >= 15000:
            anomalies.append('slow_tool')
        if raw.get('tool_error'):
            anomalies.append('tool_error')
        if raw.get('quota_error'):
            anomalies.append('quota_or_api_error')
        step = dict(
            step_no=index, turn_index=raw.get('turn_index') or 1, message_id=raw.get('message_id'),
            source=source, engine=engine, model=model, phase=raw.get('phase') or 'done',
            input_tokens=inp, cached_tokens=cached, new_input_tokens=max(0, inp - cached),
            delta_tokens=delta_tokens, output_tokens=out, cache_hit_pct=cache_pct,
            window_tokens=window, window_pct=window_pct, duration_ms=duration,
            ttft_ms=ttft if ttft is None else _int(ttft), tps=tps,
            tool_summary=raw.get('tool_summary') or '', status=raw.get('status') or 'done',
            anomalies=anomalies,
        )
        steps.append(step)
        if source == 'main':
            prev_main = step
            if created:
                prev_created['main'] = created
        elif run_id:
            prev_by_run[run_id] = step
    return steps


def _anomalies_summary(steps: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    summary = {key: dict(name=name, count=0) for key, name in ANOMALY_LABELS.items()}
    for step in steps:
        for kind in step.get('anomalies') or []:
            if kind in summary:
                summary[kind]['count'] += 1
    return summary


def _model_summaries(steps: list[dict[str, Any]]) -> list[dict[str, Any]]:
    groups: dict[tuple[str, str], dict[str, Any]] = {}
    for step in steps:
        key = (step.get('engine') or '', step.get('model') or 'unknown')
        group = groups.setdefault(key, dict(
            engine=key[0], model=key[1], calls=0, input_tokens=0, cached_tokens=0, output_tokens=0,
            _pct_sum=0.0, _pct_n=0, _tps_sum=0.0, _tps_n=0, _ttft_sum=0.0, _ttft_n=0, cost_usd=0.0,
        ))
        group['calls'] += 1
        group['input_tokens'] += _int(step.get('input_tokens'))
        group['cached_tokens'] += _int(step.get('cached_tokens'))
        group['output_tokens'] += _int(step.get('output_tokens'))
        if step.get('cache_hit_pct') is not None:
            group['_pct_sum'] += step['cache_hit_pct']
            group['_pct_n'] += 1
        if step.get('tps') is not None:
            group['_tps_sum'] += step['tps']
            group['_tps_n'] += 1
        if step.get('ttft_ms') is not None:
            group['_ttft_sum'] += step['ttft_ms']
            group['_ttft_n'] += 1
        group['cost_usd'] += estimate_turn_cost_usd(
            key[0], key[1], _int(step.get('input_tokens')), _int(step.get('cached_tokens')), _int(step.get('output_tokens')),
        )
    out: list[dict[str, Any]] = []
    for group in groups.values():
        out.append(dict(
            engine=group['engine'], model=group['model'], calls=group['calls'],
            input_tokens=group['input_tokens'], cached_tokens=group['cached_tokens'], output_tokens=group['output_tokens'],
            cache_hit_pct=round(group['_pct_sum'] / group['_pct_n'], 1) if group['_pct_n'] else None,
            avg_tps=round(group['_tps_sum'] / group['_tps_n'], 1) if group['_tps_n'] else None,
            avg_ttft_ms=round(group['_ttft_sum'] / group['_ttft_n'], 1) if group['_ttft_n'] else None,
            cost_usd=round(group['cost_usd'], 6),
        ))
    out.sort(key=lambda row: (-row['calls'], row['model']))
    return out


def _latest_window(steps: list[dict[str, Any]]) -> dict[str, Any]:
    main_steps = [step for step in steps if step.get('source') == 'main' and _int(step.get('input_tokens')) > 0]
    if not main_steps:
        return {}
    last = main_steps[-1]
    turn_first = next((step for step in main_steps if step.get('turn_index') == last.get('turn_index')), last)
    turn_delta = last['input_tokens'] - turn_first['input_tokens'] if turn_first is not last else None
    return dict(
        used_tokens=last['input_tokens'], window_tokens=last['window_tokens'], window_pct=last['window_pct'],
        delta_tokens=last.get('delta_tokens'), turn_delta_tokens=turn_delta,
        cache_hit_pct=last.get('cache_hit_pct'), model=last.get('model') or '',
    )


def _build_report(*, engine: str = '', source: str = '', thread_id: str = '', pc_session_id: str = '',
                  session_id: str = '', steps: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    steps = steps or []
    return dict(
        ok=True, engine=engine, source=source, thread_id=thread_id, pc_session_id=pc_session_id,
        session_id=session_id, steps=steps, anomalies_summary=_anomalies_summary(steps),
        model_summaries=_model_summaries(steps), latest_window=_latest_window(steps),
        totals=dict(
            steps=len(steps),
            input_tokens=sum(_int(step.get('input_tokens')) for step in steps),
            cached_tokens=sum(_int(step.get('cached_tokens')) for step in steps),
            output_tokens=sum(_int(step.get('output_tokens')) for step in steps),
            anomalies=sum(len(step.get('anomalies') or []) for step in steps),
        ),
    )


def _pc_messages(db, pc_session_id: str) -> tuple[list[dict[str, Any]], str, str] | None:
    try:
        with db._lock:
            conn = db._connect()
            row = conn.execute(
                'SELECT engine, model, messages_json FROM pc_sessions WHERE id = ?', (pc_session_id,)
            ).fetchone()
    except Exception:
        return None
    if row is None:
        return None
    try:
        messages = json.loads(row['messages_json'] or '[]')
    except (TypeError, ValueError):
        messages = []
    return (messages if isinstance(messages, list) else []), str(row['engine'] or ''), str(row['model'] or '')


def _tool_failed(tool: dict[str, Any]) -> bool:
    if tool.get('status') == 'error':
        return True
    output = str(tool.get('output') or '')
    return bool(re.search(r'exit(?:ed)? with code\s+[1-9]\d*', output, re.I))


def _turn_telemetry(messages: list[dict[str, Any]]) -> dict[int, dict[str, Any]]:
    """按轮次汇总数据库消息里的 TTFT、慢工具与错误标记，供原生步骤融合。"""
    telemetry: dict[int, dict[str, Any]] = {}
    turn = 0
    for message in messages:
        if not isinstance(message, dict):
            continue
        role = message.get('role')
        if role == 'user':
            turn += 1
            continue
        if role != 'assistant':
            continue
        index = max(turn, 1)
        entry = telemetry.setdefault(index, dict(ttft_ms=None, tool_duration_ms=0,
                                                 tool_error=False, quota_error=False))
        metrics = message.get('stage_metrics') if isinstance(message.get('stage_metrics'), dict) else {}
        ttft = metrics.get('ttft_ms', metrics.get('first_body_ms'))
        if ttft is not None:
            value = _int(ttft)
            if entry['ttft_ms'] is None or value < entry['ttft_ms']:
                entry['ttft_ms'] = value
        tools = message.get('tool_events') if isinstance(message.get('tool_events'), list) else []
        max_tool = max((_int(tool.get('duration_ms')) for tool in tools if isinstance(tool, dict)), default=0)
        phases = metrics.get('phases') if isinstance(metrics.get('phases'), dict) else {}
        tool_phase = phases.get('tools') if isinstance(phases.get('tools'), dict) else {}
        phase_steps = tool_phase.get('steps') if isinstance(tool_phase.get('steps'), list) else []
        max_tool = max(max_tool, max((_int(step.get('duration_ms')) for step in phase_steps
                                      if isinstance(step, dict)), default=0))
        entry['tool_duration_ms'] = max(entry['tool_duration_ms'], max_tool)
        entry['tool_error'] = entry['tool_error'] or any(
            isinstance(tool, dict) and _tool_failed(tool) for tool in tools)
        status = str(message.get('status') or 'done')
        error_blob = f"{message.get('error_text') or ''} {message.get('content') or ''}"
        entry['quota_error'] = entry['quota_error'] or status in ('error', 'interrupted') or bool(
            re.search(r'\b429\b|RESOURCE_EXHAUSTED', error_blob, re.I))
    return telemetry


def _merge_native_with_messages(native_steps: list[dict[str, Any]],
                               messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """把数据库轮级遥测并回原生主步，并按轮次把子代理步骤插到对应轮之后。"""
    sub_by_turn: dict[int, list[dict[str, Any]]] = {}
    for raw in _subagent_raw_steps_from_messages(messages):
        sub_by_turn.setdefault(_int(raw.get('turn_index')) or 1, []).append(raw)
    telemetry = _turn_telemetry(messages)
    turns = sorted({_int(step.get('turn_index')) or 1 for step in native_steps} | set(sub_by_turn))
    merged: list[dict[str, Any]] = []
    for turn in turns:
        mains = [step for step in native_steps if (_int(step.get('turn_index')) or 1) == turn]
        info = telemetry.get(turn) or {}
        if mains:
            first, last = mains[0], mains[-1]
            if info.get('ttft_ms') is not None and first.get('ttft_ms') is None:
                first['ttft_ms'] = info['ttft_ms']
            if info.get('tool_duration_ms'):
                last['tool_duration_ms'] = max(_int(last.get('tool_duration_ms')), info['tool_duration_ms'])
            if info.get('tool_error'):
                last['tool_error'] = True
            if info.get('quota_error'):
                last['quota_error'] = True
        merged.extend(mains)
        merged.extend(sub_by_turn.get(turn, []))
    return merged


def inspect_cli_session_diagnostics(db, *, thread_id: str = '', pc_session_id: str = '',
                                    engine: str = '', session_id: str = '') -> dict[str, Any]:
    """解析逐跳监控记录；原生 CLI 日志优先，数据库消息兜底合并。"""
    # 1) 直接按原生会话 ID 解析本地 JSONL（命令行 --engine/--session 场景）。
    if engine and session_id:
        native = _native_steps(engine, session_id)
        if native is not None:
            return _build_report(engine=engine, source='native', session_id=session_id,
                                 steps=_finalize(native, engine))
        return _build_report(engine=engine, source='native', session_id=session_id, steps=[])

    # 2) 本机会话：读取 pc_sessions 的消息快照。
    if pc_session_id:
        loaded = _pc_messages(db, pc_session_id)
        if not loaded:
            return _build_report(source='pc', pc_session_id=pc_session_id, steps=[])
        messages, pc_engine, pc_model = loaded
        raw = _messages_raw_steps(messages, pc_engine, pc_model)
        return _build_report(engine=pc_engine, source='pc', pc_session_id=pc_session_id,
                             steps=_finalize(raw, pc_engine))

    # 3) 云端会话：优先原生转录，缺失时回退数据库消息；子代理步骤始终从数据库补齐。
    if thread_id:
        thread = db.get_thread(thread_id)
        if not thread:
            return _build_report(source='db', thread_id=thread_id, steps=[])
        thread_engine = thread.get('preferred_engine') or ''
        messages = db.list_messages(thread_id)
        native = _thread_native(thread)
        if native is not None:
            native_engine, native_sid, native_steps = native
            raw = _merge_native_with_messages(native_steps, messages)
            return _build_report(engine=native_engine, source='native', thread_id=thread_id,
                                 session_id=native_sid, steps=_finalize(raw, native_engine))
        raw = _messages_raw_steps(messages, thread_engine)
        return _build_report(engine=thread_engine, source='db', thread_id=thread_id,
                             steps=_finalize(raw, thread_engine))

    return _build_report(steps=[])


def _subagent_raw_steps_from_messages(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """原生日志不含子代理，这里只补子代理步骤，避免与原生主步重复。"""
    out: list[dict[str, Any]] = []
    turn = 0
    for message in messages:
        if not isinstance(message, dict):
            continue
        if message.get('role') == 'user':
            turn += 1
        elif message.get('role') == 'assistant':
            out.extend(_subagent_raw_steps(message, max(turn, 1)))
    return out


def summarize_recent_sessions(db, limit: int = 15) -> list[dict[str, Any]]:
    """供命令行 --list 使用的轻量会话概览，不解析原生大日志。"""
    rows: list[dict[str, Any]] = []
    for thread in db.list_threads(limit=max(1, min(int(limit), 100))):
        tid = thread.get('id')
        messages = db.list_messages(tid)
        engine = thread.get('preferred_engine') or ''
        steps = _finalize(_messages_raw_steps(messages, engine), engine)
        window = _latest_window(steps)
        rows.append(dict(
            thread_id=tid, title=thread.get('title') or '', engine=engine,
            model=window.get('model') or thread.get('preferred_model') or '',
            window_pct=window.get('window_pct'), cache_hit_pct=window.get('cache_hit_pct'),
            anomaly_count=sum(len(step.get('anomalies') or []) for step in steps),
            updated_at=thread.get('updated_at'),
        ))
    return rows


def _cjk_ratio(text: str) -> float:
    visible = [ch for ch in text if not ch.isspace()]
    if not visible:
        return 0.0
    return sum(1 for ch in visible if '\u4e00' <= ch <= '\u9fff') / len(visible)


def _split_chunks(text: str, size: int = 4000) -> list[str]:
    chunks: list[str] = []
    while text:
        if len(text) <= size:
            chunks.append(text)
            break
        cut = text.rfind('\n', 0, size)
        if cut <= 0:
            cut = size
        chunks.append(text[:cut + 1])
        text = text[cut + 1:]
    return chunks


def _parse_gtx(payload: Any) -> str:
    if not isinstance(payload, list) or not payload or not isinstance(payload[0], list):
        return ''
    parts: list[str] = []
    for segment in payload[0]:
        if isinstance(segment, list) and segment and isinstance(segment[0], str):
            parts.append(segment[0])
    return ''.join(parts)


async def translate_thinking_text(text: str, *, proxy_url: str | None = None, db=None) -> dict[str, Any]:
    """把英文思考翻译为中文；代码块先占位保护，必须经代理出口请求，失败时优雅降级。"""
    if not isinstance(text, str):
        text = str(text or '')
    text = text[:24000]
    if not text.strip():
        return dict(ok=True, translated='', already_zh=False, cached=False)
    if _cjk_ratio(text) >= 0.55:
        return dict(ok=True, translated=text, already_zh=True, cached=False)
    if not proxy_url:
        return dict(ok=False, error='翻译通道暂不可用，请稍后重试', translated='', already_zh=False)

    cache_key = (proxy_url, text)
    if cache_key in _TRANSLATE_CACHE:
        _TRANSLATE_CACHE.move_to_end(cache_key)
        cached = dict(_TRANSLATE_CACHE[cache_key])
        cached['cached'] = True
        return cached

    blocks: list[str] = []

    def _protect(match: re.Match) -> str:
        blocks.append(match.group(0))
        return _code_token(len(blocks) - 1)

    guarded = _CODE_BLOCK.sub(_protect, text)
    translated_parts: list[str] = []
    try:
        async with httpx.AsyncClient(proxy=proxy_url, trust_env=False, timeout=8, follow_redirects=False) as client:
            for chunk in _split_chunks(guarded):
                response = await client.get(_GTX_URL, params={
                    'client': 'gtx', 'sl': 'auto', 'tl': 'zh-CN', 'dt': 't', 'q': chunk,
                })
                response.raise_for_status()
                piece = _parse_gtx(response.json())
                if not piece:
                    raise ValueError('翻译服务返回空结果')
                translated_parts.append(piece)
    except Exception:
        return dict(ok=False, error='翻译通道暂不可用，请稍后重试', translated='', already_zh=False)

    translated = ''.join(translated_parts)

    def _restore(match: re.Match) -> str:
        index = int(match.group(1))
        return blocks[index] if 0 <= index < len(blocks) else match.group(0)

    translated = _CODE_RESTORE.sub(_restore, translated)
    result = dict(ok=True, translated=translated, already_zh=False, cached=False)
    _TRANSLATE_CACHE[cache_key] = dict(result)
    while len(_TRANSLATE_CACHE) > _TRANSLATE_CACHE_MAX:
        _TRANSLATE_CACHE.popitem(last=False)
    return result


def _quota_score(db, engine: str, account: str) -> float | None:
    """读取已缓存的额度快照，优先选择 5h/7d 剩余百分比更高的账号。"""
    keys = [ea.scoped('agy_quota_snapshot', account)] if engine == 'agy' else []
    keys.append(ea.scoped(f'{engine}_quota_snapshot', account))
    for key in keys:
        snapshot = db.get_setting(key) if db else None
        windows = snapshot.get('windows') if isinstance(snapshot, dict) else None
        if not isinstance(windows, list):
            continue
        scores = []
        for window in windows:
            if not isinstance(window, dict):
                continue
            label = str(window.get('label') or '')
            used = window.get('used_pct')
            if isinstance(used, (int, float)) and ('5h' in label.lower() or '7d' in label.lower()
                                                   or '5 小时' in label or '7 天' in label or '小时' in label or '天' in label):
                scores.append(max(0.0, 100.0 - float(used)))
        if scores:
            return sum(scores) / len(scores)
    return None


def _account_ready(db, engine: str, account: str) -> bool:
    try:
        home = ea.home(engine, account, HOME_DIR)
    except ValueError:
        return False
    try:
        if usage_core.has_local_auth(home, engine):
            return True
    except Exception:
        pass
    binding = gb.bindings(db).get(engine, {}).get(account) if db else None
    return isinstance(binding, dict) and bool(binding)


def switch_next_available_account(db, engine: str) -> dict[str, Any]:
    """切换到该引擎下一个已授权备用账号；无可用备用时优雅返回不报错。"""
    if engine not in ENGINE_SPECS:
        return dict(ok=False, switched=False, engine=engine, active_account='',
                    reason='仅内置引擎支持快捷切号')
    try:
        group = ea.accounts(db, engine)
    except ValueError:
        return dict(ok=False, switched=False, engine=engine, active_account='', reason='引擎账号索引不可用')
    previous = group.get('active') or ea.DEFAULT
    items = [row for row in group.get('items') or [] if isinstance(row, dict) and row.get('id')]
    candidates = [row for row in items if row['id'] != previous and _account_ready(db, engine, row['id'])]
    if not candidates:
        return dict(ok=True, switched=False, engine=engine, active_account=previous,
                    reason='当前引擎暂无其他已登录备用账号，可在「设置 → 模型与账号」添加')
    scored = [(_quota_score(db, engine, row['id']), index, row) for index, row in enumerate(candidates)]
    if any(score is not None for score, _, _ in scored):
        # 有快照的优先，同分或都无快照时保持原槽位顺序。
        scored.sort(key=lambda item: (item[0] is None, -(item[0] or 0.0), item[1]))
    chosen = scored[0][2]
    try:
        new_group = ea.change(db, engine, activate=chosen['id'])
    except ValueError as exc:
        return dict(ok=False, switched=False, engine=engine, active_account=previous, reason=str(exc))
    label = next((row.get('name') for row in new_group.get('items', []) if row.get('id') == chosen['id']), chosen['id'])
    return dict(ok=True, switched=True, engine=engine, previous_account=previous,
                active_account=chosen['id'], active_label=label, group=new_group)
