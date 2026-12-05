from __future__ import annotations

import datetime
from contextlib import closing
import json
import math
import os
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Callable

try:
    import sqlite3
except ImportError:
    import pysqlite3 as sqlite3  # type: ignore

from .config import DB_PATH, DEFAULT_WORKSPACES, HUB_INSTANCE_ID, HUB_SLOT, HTTP_PORT
from .telemetry_core import estimate_text_tokens, estimate_turn_cost_usd, resolve_model_rates
from . import workspace_checkpoint as workspace_cp


def _effective_row_cost(
    engine: str,
    model: str,
    input_tokens: int,
    cached_tokens: int,
    output_tokens: int,
    stored_cost: float,
    multiplier: float = 1.0,
) -> tuple[float, bool, dict[str, Any]]:
    """已知模型按最新费率重算，未知模型沿用存量费用。"""
    rates = resolve_model_rates(engine, model, multiplier)
    if rates["pricing_known"]:
        cost = (
            estimate_turn_cost_usd(engine, model, input_tokens, cached_tokens, output_tokens, multiplier)
            if input_tokens > 0 or output_tokens > 0 else float(stored_cost or 0.0)
        )
        return cost, True, rates
    cost = float(stored_cost or 0.0)
    return cost, cost > 0.0, rates


# 兼容紧凑 JSON 与默认空格，只为带请求步骤的 AGY 行读取阶段明细。
_USAGE_STEP_PROJECTION = '''CASE WHEN engine = 'agy' AND output_tokens > 0
    AND (stage_metrics_json LIKE '%"api_steps":[{%' OR stage_metrics_json LIKE '%"api_steps": [{%')
    THEN stage_metrics_json ELSE NULL END AS sm_json'''
_BILLING_PROJECTION = ', '.join(
    f"""CASE WHEN json_valid(stage_metrics_json) THEN
        CASE WHEN json_type(stage_metrics_json, '$.{field}') = 'text'
        THEN json_extract(stage_metrics_json, '$.{field}') END END AS {field}"""
    for field in ('billing_provider_id', 'billing_model')
)
_USAGE_TOKEN_FIELDS = ("input_tokens", "cached_tokens", "output_tokens", "reasoning_tokens")


def _usage_token_counts(row: sqlite3.Row) -> tuple[int, int, int, int]:
    counts = tuple(int(row[field] or 0) for field in _USAGE_TOKEN_FIELDS)
    raw = row["sm_json"]
    if not raw:
        return counts
    try:
        metrics = json.loads(raw)
    except (TypeError, ValueError, RecursionError):
        return counts
    steps = metrics.get("api_steps") if isinstance(metrics, dict) else None
    if not isinstance(steps, list) or not steps:
        return counts

    sums = [0, 0, 0, 0]
    for step in steps:
        if not isinstance(step, dict) or step.get("exact_usage") is not True:
            return counts
        for index, field in enumerate(_USAGE_TOKEN_FIELDS):
            # 步骤必有输入和输出，旧版可能未记录缓存和推理量。
            value = step.get(field, 0 if index in (1, 3) else None)
            if type(value) is not int or value < 0:
                return counts
            sums[index] += value

    # 早期 AGY 续聊可能将会话累计量记入单轮，按本轮精确步骤纠正。
    if counts[2] > sums[2] and counts[0] > sums[0] > 0:
        return sums[0], sums[1], sums[2], sums[3]
    return counts


_CN_TZ = datetime.timezone(datetime.timedelta(hours=8))
_SUBAGENT_USAGE_FIELDS = (*_USAGE_TOKEN_FIELDS, 'cost_usd')


def _json_value(raw, default):
    try:
        value = json.loads(raw)
    except (ValueError, TypeError, RecursionError):
        return default
    return value if isinstance(value, type(default)) else default


def _estimate_legacy_subagent_usage(row) -> tuple[int, int, int, int]:
    """按方案 B 估计旧执行记录，不回写历史数据。"""
    tools = [item for item in _json_value(row['tool_events_json'], []) if isinstance(item, dict) and item]
    if not (row['thinking'].strip() or row['content'].strip() or tools or row['tool_count']):
        return (0, 0, 0, 0)

    def tokens(text):
        if not isinstance(text, str):
            text = json.dumps(text, ensure_ascii=False, separators=(',', ':')) if text else ''
        return estimate_text_tokens(text)

    task_tok, think_tok, ans_tok = map(tokens, (row['task'], row['thinking'], row['content']))
    arg_tok = sum(tokens(item.get('detail')) for item in tools)
    res_tok = sum(tokens(item.get('output')) for item in tools)
    eff_steps = min(len(tools), 24)
    base_ctx = task_tok + (3200 if tools or row['tool_count'] else 0)
    fresh_in = base_ctx + res_tok
    cached_in = eff_steps * base_ctx + int(res_tok * max(0, eff_steps - 1) * 0.35)
    return fresh_in + cached_in, cached_in, think_tok + arg_tok + ans_tok, think_tok


def _usage_rows(conn, clauses=(), params=(), *, exclude_run_id='', exclude_message_id=None):
    """对两张表使用同一组窗口条件，仅旧子任务投影执行正文。"""
    predicate = ''.join(' AND ' + clause for clause in clauses)
    no_report = 'input_tokens = 0 AND output_tokens = 0'
    yield from conn.execute(f"""
        SELECT engine, model, duration_ms, input_tokens, cached_tokens, output_tokens,
               reasoning_tokens, cost_usd, created_at, {_USAGE_STEP_PROJECTION}, {_BILLING_PROJECTION}, 0 AS is_subagent,
               NULL AS task, NULL AS thinking, NULL AS content, NULL AS tool_events_json, 0 AS tool_count
        FROM messages WHERE inherited=0 AND role='assistant' AND exit_id!='pc_imported'{predicate.format(engine='engine')}
               {'AND id != ?' if exclude_message_id is not None else ''}
        UNION ALL
        SELECT harness AS engine, model, duration_ms, input_tokens, cached_tokens, output_tokens,
               reasoning_tokens, cost_usd, created_at, NULL, {_BILLING_PROJECTION}, 1,
               CASE WHEN {no_report} THEN task END, CASE WHEN {no_report} THEN thinking END,
               CASE WHEN {no_report} THEN content END, CASE WHEN {no_report} THEN tool_events_json END, tool_count
        FROM subagent_runs WHERE (NOT ({no_report}) OR cost_usd > 0 OR tool_count > 0 OR
                 thinking != '' OR content != '' OR tool_events_json NOT IN ('[]','')){predicate.format(engine='harness')}
                 {'AND id != ?' if exclude_run_id else ''}
        """, (*params, *((exclude_message_id,) if exclude_message_id is not None else ()),
               *params, *((exclude_run_id,) if exclude_run_id else ())))


def _usage_entries(rows, multipliers):
    for row in rows:
        engine, model = str(row['engine'] or 'agy'), str(row['model'] or '')
        counts = _usage_token_counts(row)
        if row['is_subagent'] and not (counts[0] or counts[2]):
            counts = _estimate_legacy_subagent_usage(row)
            if not any(counts) and not row['cost_usd']:
                continue
        payer = row['billing_provider_id'] or engine
        billing_model = row['billing_model'] or model
        cost, known, rates = _effective_row_cost(payer, billing_model, *counts[:3], row['cost_usd'], multipliers.get(payer, 1.0))
        yield row, engine, model, counts, cost, known, rates


def _usage_multipliers(conn):
    row = conn.execute("SELECT value_json FROM settings WHERE key = 'custom_providers'").fetchone()
    out = {}
    for item in _json_value(row[0], []) if row else ():
        if not isinstance(item, dict) or not isinstance(item.get('id'), str) or item['id'] == 'custom_openai_official':
            continue
        try:
            value = float(item.get('cost_multiplier', 1.0))
        except (ValueError, TypeError, OverflowError):
            continue
        if math.isfinite(value):
            out[item['id']] = min(100.0, max(0.0, value))
    return out


CHECKPOINT_SCHEMA = '''CREATE TABLE IF NOT EXISTS message_checkpoints (
    message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
    repo TEXT NOT NULL, tracked TEXT NOT NULL, patch BLOB NOT NULL)'''


def plan_event(tool):
    if not isinstance(tool, dict):
        return False
    names = {str(tool.get(key, '')).lower().removeprefix('tool:').strip()
             for key in ('name', 'tool_name', 'title', 'kind')}
    if names & {'plan', 'update_plan', 'update_steps', 'todowrite'}:
        return True
    args = tool.get('detail')
    if isinstance(args, str) and ('"steps"' in args or '"todos"' in args):
        try:
            args = json.loads(args)
        except ValueError:
            return False
    return isinstance(args, dict) and any(isinstance(args.get(key), list) and args[key] for key in ('steps', 'todos'))


def plan_summary(raw):
    try:
        tools = json.loads(raw or '[]')
    except (TypeError, ValueError):
        return '[]'
    if not isinstance(tools, list):
        return '[]'
    return json.dumps([tool for tool in tools if plan_event(tool)], ensure_ascii=False)


SLIM_COLUMNS = '''id,thread_id,role,engine,model,effort,exit_id,exit_ip,handoff_from,content,status,error_text,
duration_ms,input_tokens,cached_tokens,output_tokens,reasoning_tokens,cost_usd,context_window,created_at,
inherited,stage_metrics_json,attachments_json,instructions_json,
CASE WHEN status='streaming' THEN thinking ELSE '' END AS thinking,
CASE WHEN status='streaming' THEN tool_events_json ELSE '[]' END AS tool_events_json,
CASE WHEN status!='streaming' THEN COALESCE(length(thinking), 0) END AS _chars,
CASE WHEN status!='streaming' THEN CASE WHEN json_valid(tool_events_json) AND json_type(tool_events_json)='array'
 THEN json_array_length(tool_events_json) ELSE 0 END END AS _tools,
CASE WHEN status!='streaming' THEN CASE WHEN json_valid(tool_events_json) AND json_type(tool_events_json)='array'
 THEN (SELECT COALESCE(sum(json_extract(value,'$.duration_ms')),0) FROM json_each(tool_events_json)) ELSE 0 END END AS _tool_ms,
CASE WHEN status!='streaming' THEN coalesce(stored_plans,plan_summary(tool_events_json)) END AS _plans'''


class NestedConnection(sqlite3.Connection):
    depth = 0

    def __enter__(self):
        self.depth += 1
        return self

    def __exit__(self, *error):
        self.depth -= 1
        if not self.depth or error[0]:
            return super().__exit__(*error)


class HubDatabase:
    def __init__(self, db_path: Path = DB_PATH, *, read_only: bool = False, initialize: bool = True) -> None:
        self.db_path = Path(db_path)
        self.read_only = read_only
        self._lock = threading.RLock()
        self._local = threading.local()
        self._revision_lock = threading.Lock()
        self._observer = None
        self._usage_cache: dict[tuple[int, datetime.date], tuple[tuple[int, int], float, dict[str, Any]]] = {}
        self._all_time_usage_cache: tuple[tuple[int, int], float, dict[str, dict[str, Any]]] | None = None
        self._known_data_version: int | None = None
        self._external_rev: int = 0
        self._list_rev: int = 0
        self._usage_rev: int = 0
        self._thread_revs: dict[str, int] = {}
        self._msg_thread: dict[int, str] = {}
        if not read_only and initialize:
            self.db_path.parent.mkdir(parents=True, exist_ok=True)
            self._init_schema()

    def close(self):
        with self._revision_lock:
            if self._observer is not None:
                self._observer.close()
                self._observer = None
            self._known_data_version = None
            self._usage_cache.clear()
            self._all_time_usage_cache = None
        conn = getattr(self._local, 'conn', None)
        if conn is not None:
            conn.close()
            self._local.conn = None

    def _reader(self):
        conn = sqlite3.connect(self.db_path.resolve().as_uri() + '?mode=ro', uri=True, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _observer_data_version_locked(self) -> int:
        if self._observer is None:
            self._observer = self._reader()
        return int(self._observer.execute('PRAGMA data_version').fetchone()[0])

    def _sync_external_locked(self) -> int:
        dv = self._observer_data_version_locked()
        if self._known_data_version is None:
            self._known_data_version = dv
        elif dv != self._known_data_version:
            self._known_data_version = dv
            self._external_rev += 1
        return self._external_rev

    def _before_write(self) -> None:
        # 先捕获任何外部连接（如独立进程或原始 sqlite3）的写入，避免后续内部提交覆盖 data_version。
        with self._revision_lock:
            if self._observer is not None:
                self._sync_external_locked()

    def _after_write(
        self,
        *,
        thread_id: str | None = None,
        affects_list: bool = False,
        affects_usage: bool = False,
        all_threads: bool = False,
    ) -> None:
        # 仅在事务真正提交后刷新内部已观测的 data_version，确保流式中间刷新不会误伤其他会话缓存。
        conn = getattr(self._local, 'conn', None)
        committed = conn is None or getattr(conn, 'depth', 0) == 0
        with self._revision_lock:
            if committed and self._observer is not None:
                self._known_data_version = self._observer_data_version_locked()
            if all_threads:
                self._external_rev += 1
            if affects_list:
                self._list_rev += 1
            if affects_usage:
                self._usage_rev += 1
            if thread_id:
                self._thread_revs[thread_id] = self._thread_revs.get(thread_id, 0) + 1

    def _remember_msg_thread(self, msg_id: int | None, thread_id: str | None) -> None:
        if msg_id is None or not thread_id:
            return
        with self._revision_lock:
            if len(self._msg_thread) >= 4096 and msg_id not in self._msg_thread:
                self._msg_thread.pop(next(iter(self._msg_thread)))
            self._msg_thread[int(msg_id)] = str(thread_id)

    def revision(self) -> int:
        with self._revision_lock:
            return self._observer_data_version_locked()

    def external_revision(self) -> int:
        with self._revision_lock:
            return self._sync_external_locked()

    def list_revision(self) -> tuple[int, int]:
        with self._revision_lock:
            return (self._sync_external_locked(), self._list_rev)

    def usage_revision(self) -> tuple[int, int]:
        with self._revision_lock:
            return (self._sync_external_locked(), self._usage_rev)

    def thread_revision(self, thread_id: str) -> tuple[int, int]:
        with self._revision_lock:
            return (self._sync_external_locked(), self._thread_revs.get(thread_id, 0))

    def _connect(self) -> sqlite3.Connection:
        cached = getattr(self._local, 'conn', None)
        if cached is not None:
            try:
                cached.in_transaction
                return cached
            except sqlite3.ProgrammingError:
                self._local.conn = None
        address = self.db_path.resolve().as_uri() + '?mode=ro' if self.read_only else str(self.db_path)
        conn = sqlite3.connect(address, uri=self.read_only, timeout=15.0, factory=NestedConnection)
        conn.row_factory = sqlite3.Row
        conn.create_function('plan_summary', 1, plan_summary)
        if not self.read_only:
            conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        self._local.conn = conn
        return conn

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(CHECKPOINT_SCHEMA)
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS active_run_leases (
                    thread_id TEXT PRIMARY KEY, instance_id TEXT NOT NULL, pid INTEGER NOT NULL,
                    slot TEXT NOT NULL, http_port INTEGER NOT NULL, updated_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS threads (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    workspace_dir TEXT NOT NULL,
                    preferred_engine TEXT NOT NULL DEFAULT 'agy',
                    preferred_model TEXT NOT NULL DEFAULT '',
                    preferred_effort TEXT NOT NULL DEFAULT '',
                    preferred_exit TEXT NOT NULL DEFAULT 'auto',
                    permission_mode TEXT NOT NULL DEFAULT 'auto',
                    engine_sessions_json TEXT NOT NULL DEFAULT '{}',
                    pinned INTEGER NOT NULL DEFAULT 0,
                    created_at REAL NOT NULL,
                    updated_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
                    role TEXT NOT NULL,
                    engine TEXT NOT NULL DEFAULT '',
                    model TEXT NOT NULL DEFAULT '',
                    effort TEXT NOT NULL DEFAULT '',
                    exit_id TEXT NOT NULL DEFAULT '',
                    exit_ip TEXT NOT NULL DEFAULT '',
                    handoff_from TEXT NOT NULL DEFAULT '',
                    content TEXT NOT NULL DEFAULT '',
                    thinking TEXT NOT NULL DEFAULT '',
                    tool_events_json TEXT NOT NULL DEFAULT '[]',
                    status TEXT NOT NULL DEFAULT 'done',
                    error_text TEXT NOT NULL DEFAULT '',
                    duration_ms INTEGER NOT NULL DEFAULT 0,
                    input_tokens INTEGER NOT NULL DEFAULT 0,
                    cached_tokens INTEGER NOT NULL DEFAULT 0,
                    output_tokens INTEGER NOT NULL DEFAULT 0,
                    reasoning_tokens INTEGER NOT NULL DEFAULT 0,
                    cost_usd REAL NOT NULL DEFAULT 0.0,
                    context_window INTEGER NOT NULL DEFAULT 0,
                    created_at REAL NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_messages_thread_id ON messages(thread_id, id);
                CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at);
                CREATE INDEX IF NOT EXISTS idx_threads_updated ON threads(pinned DESC, updated_at DESC);

                CREATE TABLE IF NOT EXISTS subagent_runs (
                    id TEXT PRIMARY KEY,
                    thread_id TEXT NOT NULL DEFAULT '',
                    message_id INTEGER NOT NULL DEFAULT 0,
                    parent_run_id TEXT NOT NULL DEFAULT '',
                    root_run_id TEXT NOT NULL DEFAULT '',
                    resumed_from_run_id TEXT NOT NULL DEFAULT '',
                    round_index INTEGER NOT NULL DEFAULT 1,
                    max_rounds INTEGER NOT NULL DEFAULT 3,
                    task_kind TEXT NOT NULL DEFAULT 'implement',
                    engine_session_id TEXT NOT NULL DEFAULT '',
                    allowed_paths_json TEXT NOT NULL DEFAULT '[]',
                    file_changes_json TEXT NOT NULL DEFAULT '[]',
                    routing_reason TEXT NOT NULL DEFAULT '',
                    resume_context_json TEXT NOT NULL DEFAULT '[]',
                    depth INTEGER NOT NULL DEFAULT 1,
                    harness TEXT NOT NULL DEFAULT '',
                    harness_name TEXT NOT NULL DEFAULT '',
                    model TEXT NOT NULL DEFAULT '',
                    effort TEXT NOT NULL DEFAULT '',
                    permission_mode TEXT NOT NULL DEFAULT 'auto',
                    exit_id TEXT NOT NULL DEFAULT '',
                    workspace_dir TEXT NOT NULL DEFAULT '',
                    task TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'running',
                    thinking TEXT NOT NULL DEFAULT '',
                    tool_events_json TEXT NOT NULL DEFAULT '[]',
                    content TEXT NOT NULL DEFAULT '',
                    error_text TEXT NOT NULL DEFAULT '',
                    changed_files_json TEXT NOT NULL DEFAULT '[]',
                    change_summary TEXT NOT NULL DEFAULT '',
                    diff_excerpt TEXT NOT NULL DEFAULT '',
                    duration_ms INTEGER NOT NULL DEFAULT 0,
                    tool_count INTEGER NOT NULL DEFAULT 0,
                    input_tokens INTEGER NOT NULL DEFAULT 0,
                    cached_tokens INTEGER NOT NULL DEFAULT 0,
                    output_tokens INTEGER NOT NULL DEFAULT 0,
                    reasoning_tokens INTEGER NOT NULL DEFAULT 0,
                    cost_usd REAL NOT NULL DEFAULT 0.0,
                    stage_metrics_json TEXT NOT NULL DEFAULT '{}',
                    created_at REAL NOT NULL,
                    updated_at REAL NOT NULL,
                    finished_at REAL NOT NULL DEFAULT 0.0
                );
                CREATE INDEX IF NOT EXISTS idx_subagent_runs_msg ON subagent_runs(thread_id, message_id, created_at);
                CREATE INDEX IF NOT EXISTS idx_subagent_runs_parent ON subagent_runs(parent_run_id, created_at);

                CREATE TABLE IF NOT EXISTS reported_context_windows (
                    engine TEXT NOT NULL, model TEXT NOT NULL, tokens INTEGER NOT NULL,
                    PRIMARY KEY(engine, model)
                );

                CREATE TABLE IF NOT EXISTS compact_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
                    after_msg_id INTEGER NOT NULL DEFAULT 0, mode TEXT NOT NULL,
                    engine TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'done',
                    message TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '',
                    reason TEXT NOT NULL DEFAULT '', duration_ms INTEGER NOT NULL DEFAULT 0,
                    created_at REAL NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_compact_events_thread ON compact_events(thread_id,id);
                CREATE TABLE IF NOT EXISTS compact_context (
                    thread_id TEXT PRIMARY KEY REFERENCES threads(id) ON DELETE CASCADE,
                    cutoff INTEGER NOT NULL, summary TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value_json TEXT NOT NULL,
                    updated_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS proactive_dots_tasks (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    goal_prompt TEXT NOT NULL,
                    workspace_dir TEXT NOT NULL,
                    schedule_kind TEXT NOT NULL DEFAULT 'interval',
                    schedule_expr TEXT NOT NULL,
                    engine TEXT NOT NULL DEFAULT 'agy',
                    account_id TEXT NOT NULL DEFAULT 'default',
                    model TEXT NOT NULL DEFAULT '',
                    effort TEXT NOT NULL DEFAULT '',
                    exit_id TEXT NOT NULL DEFAULT 'auto',
                    permission_mode TEXT NOT NULL DEFAULT 'delegate',
                    default_subagent TEXT NOT NULL DEFAULT '',
                    thread_mode TEXT NOT NULL DEFAULT 'reuse',
                    bound_thread_id TEXT NOT NULL DEFAULT '',
                    notify_policy TEXT NOT NULL DEFAULT 'important',
                    enabled INTEGER NOT NULL DEFAULT 1,
                    next_run_at REAL NOT NULL DEFAULT 0.0,
                    last_run_at REAL NOT NULL DEFAULT 0.0,
                    last_status TEXT NOT NULL DEFAULT 'idle',
                    last_summary TEXT NOT NULL DEFAULT '',
                    run_count INTEGER NOT NULL DEFAULT 0,
                    lease_instance_id TEXT NOT NULL DEFAULT '',
                    lease_until REAL NOT NULL DEFAULT 0.0,
                    created_at REAL NOT NULL,
                    updated_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS proactive_dots_runs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    task_id TEXT NOT NULL REFERENCES proactive_dots_tasks(id) ON DELETE CASCADE,
                    thread_id TEXT NOT NULL DEFAULT '',
                    message_id INTEGER NOT NULL DEFAULT 0,
                    trigger_kind TEXT NOT NULL DEFAULT 'schedule',
                    status TEXT NOT NULL DEFAULT 'running',
                    outcome TEXT NOT NULL DEFAULT '',
                    summary TEXT NOT NULL DEFAULT '',
                    started_at REAL NOT NULL,
                    finished_at REAL NOT NULL DEFAULT 0.0,
                    duration_ms INTEGER NOT NULL DEFAULT 0
                );

                CREATE INDEX IF NOT EXISTS idx_proactive_dots_runs_task ON proactive_dots_runs(task_id, id DESC);
                CREATE INDEX IF NOT EXISTS idx_proactive_dots_due ON proactive_dots_tasks(enabled, next_run_at);
                """
            )
            # 两个槽同时启动时串行检查与补列，防止重复迁移。
            conn.execute('BEGIN IMMEDIATE')
            run_cols = {row['name'] for row in conn.execute('PRAGMA table_info(subagent_runs)')}
            for name, definition in {
                "root_run_id": "TEXT NOT NULL DEFAULT ''",
                "resumed_from_run_id": "TEXT NOT NULL DEFAULT ''",
                "round_index": "INTEGER NOT NULL DEFAULT 1",
                "max_rounds": "INTEGER NOT NULL DEFAULT 3",
                "task_kind": "TEXT NOT NULL DEFAULT 'implement'",
                "engine_session_id": "TEXT NOT NULL DEFAULT ''",
                "allowed_paths_json": "TEXT NOT NULL DEFAULT '[]'",
                "file_changes_json": "TEXT NOT NULL DEFAULT '[]'",
                "routing_reason": "TEXT NOT NULL DEFAULT ''",
                "resume_context_json": "TEXT NOT NULL DEFAULT '[]'",
                **dict.fromkeys(_USAGE_TOKEN_FIELDS, "INTEGER NOT NULL DEFAULT 0"),
                "cost_usd": "REAL NOT NULL DEFAULT 0.0",
                "stage_metrics_json": "TEXT NOT NULL DEFAULT '{}'",
            }.items():
                if name not in run_cols:
                    conn.execute(f'ALTER TABLE subagent_runs ADD COLUMN {name} {definition}')
            thread_cols = {row['name'] for row in conn.execute('PRAGMA table_info(threads)')}
            for name, definition in {'parent_thread_id': 'TEXT REFERENCES threads(id) ON DELETE SET NULL',
                    'fork_message_id': 'INTEGER', 'last_status': "TEXT NOT NULL DEFAULT 'idle'",
                    'last_started_at': 'REAL NOT NULL DEFAULT 0.0', 'last_done_at': 'REAL NOT NULL DEFAULT 0.0',
                    'last_duration_ms': 'INTEGER NOT NULL DEFAULT 0', 'unread_done': 'INTEGER NOT NULL DEFAULT 0'}.items():
                if name not in thread_cols:
                    conn.execute(f'ALTER TABLE threads ADD COLUMN {name} {definition}')
            existing_cols = {
                row["name"] for row in conn.execute("PRAGMA table_info(messages)").fetchall()
            }
            migrations = [('stored_plans', 'TEXT'), ("inherited", "INTEGER NOT NULL DEFAULT 0"), ("stage_metrics_json", "TEXT NOT NULL DEFAULT '{}'"),
                ('attachments_json', "TEXT NOT NULL DEFAULT '[]'"),
                ('instructions_json', "TEXT NOT NULL DEFAULT '[]'"),
                ("input_tokens", "INTEGER NOT NULL DEFAULT 0"),
                ("cached_tokens", "INTEGER NOT NULL DEFAULT 0"),
                ("output_tokens", "INTEGER NOT NULL DEFAULT 0"),
                ("reasoning_tokens", "INTEGER NOT NULL DEFAULT 0"),
                ("cost_usd", "REAL NOT NULL DEFAULT 0.0"),
                ("context_window", "INTEGER NOT NULL DEFAULT 0"),
            ]
            for col_name, col_def in migrations:
                if col_name not in existing_cols:
                    conn.execute(f"ALTER TABLE messages ADD COLUMN {col_name} {col_def}")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_subagent_billing ON subagent_runs(harness, created_at)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_messages_billing ON messages(engine, created_at) "
                         "WHERE inherited=0 AND role='assistant' AND exit_id!='pc_imported'")

    @staticmethod
    def _lease_live(row, now, fresh_sec):
        if row['pid'] <= 0 or now - row['updated_at'] > fresh_sec:
            return False
        try:
            os.kill(row['pid'], 0)
        except PermissionError:
            return True
        except (ProcessLookupError, OverflowError):
            return False
        return True

    def upsert_run_lease(self, thread_id, instance_id=HUB_INSTANCE_ID, pid=None, slot=HUB_SLOT,
                         http_port=HTTP_PORT, updated_at=None):
        now = time.time()
        with self._lock, self._connect() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = conn.execute('SELECT * FROM active_run_leases WHERE thread_id=?', (thread_id,)).fetchone()
            if row and row['instance_id'] != instance_id and self._lease_live(row, now, 120):
                raise RuntimeError('此会话正在另一实例运行')
            conn.execute('INSERT OR REPLACE INTO active_run_leases VALUES (?,?,?,?,?,?)',
                         (thread_id, instance_id, os.getpid() if pid is None else pid, slot,
                          http_port, now if updated_at is None else updated_at))

    def touch_instance_leases(self, instance_id=HUB_INSTANCE_ID):
        with self._lock, self._connect() as conn:
            conn.execute('UPDATE active_run_leases SET updated_at=? WHERE instance_id=?', (time.time(), instance_id))

    def delete_run_lease(self, thread_id, instance_id=HUB_INSTANCE_ID):
        with self._lock, self._connect() as conn:
            conn.execute('DELETE FROM active_run_leases WHERE thread_id=? AND instance_id=?', (thread_id, instance_id))

    def clear_instance_leases(self, instance_id=HUB_INSTANCE_ID):
        with self._lock, self._connect() as conn:
            conn.execute('DELETE FROM active_run_leases WHERE instance_id=?', (instance_id,))

    def list_live_leased_thread_ids(self, fresh_sec=120):
        with self._lock:
            now = time.time()
            return {row['thread_id'] for row in self._connect().execute('SELECT * FROM active_run_leases')
                    if self._lease_live(row, now, fresh_sec)}

    def peer_data_version(self):
        # SQLite 只在其他连接提交时改变本连接的数据版本。
        with self._lock:
            return self._connect().execute('PRAGMA data_version').fetchone()[0]

    def invalidate_peer_caches(self):
        # 本槽提交有可能先更新观察连接的版本，仍须让外部提交淘汰详情和列表缓存。
        with self._revision_lock:
            self._external_rev += 1

    def recover_interrupted_runs(self) -> None:
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                conn.execute('BEGIN IMMEDIATE')
                now = time.time()
                for lease in conn.execute('SELECT * FROM active_run_leases').fetchall():
                    if not self._lease_live(lease, now, 120):
                        conn.execute('DELETE FROM active_run_leases WHERE thread_id=?', (lease['thread_id'],))
                free = " NOT IN (SELECT thread_id FROM active_run_leases)"
                for row in conn.execute("SELECT id,instructions_json FROM messages WHERE status='streaming' "
                                        "AND instructions_json!='[]' AND thread_id" + free):
                    items = json.loads(row['instructions_json'])
                    for item in items:
                        if item['status'] == 'waiting':
                            item.update(status='failed', error='服务重启，未收到引擎确认')
                    conn.execute('UPDATE messages SET instructions_json=? WHERE id=?', (json.dumps(items, ensure_ascii=False), row['id']))
                now = time.time()
                conn.execute("UPDATE subagent_runs SET status='interrupted', updated_at=?, finished_at=? "
                             "WHERE status='running' AND thread_id" + free, (now, now))
                conn.execute("UPDATE threads SET last_status='interrupted' WHERE last_status='running' AND id" + free)
                conn.execute(
                    "UPDATE messages SET status='interrupted', error_text='' WHERE role='assistant' AND "
                    "(status='streaming' OR (status='error' AND error_text='服务重启导致前次运行中断')) AND thread_id" + free
                )
            self._after_write(affects_list=True, affects_usage=True, all_threads=True)

    @staticmethod
    def _row_to_thread(row: sqlite3.Row) -> dict[str, Any]:
        d = dict(row)
        try:
            d["engine_sessions"] = json.loads(d.pop("engine_sessions_json") or "{}")
        except Exception:
            d["engine_sessions"] = {}
        d["pinned"] = bool(d.get("pinned"))
        return d

    @staticmethod
    def _row_to_message(row: sqlite3.Row) -> dict[str, Any]:
        d = dict(row)
        d.pop('stored_plans', None)
        try:
            metrics = json.loads(d.pop('stage_metrics_json'))
        except (TypeError, ValueError):
            metrics = {}
        d['stage_metrics'] = metrics if isinstance(metrics, dict) else {}
        instructions = json.loads(d.pop('instructions_json', '[]'))
        if instructions:
            d['instructions'] = instructions
        d['attachments'] = json.loads(d.pop('attachments_json') or '[]')
        try:
            d["tool_events"] = json.loads(d.pop("tool_events_json") or "[]")
        except Exception:
            d["tool_events"] = []
        return d

    def create_thread(
        self,
        title: str = "新对话",
        workspace_dir: str | None = None,
        preferred_engine: str = "agy",
        preferred_model: str = "",
        preferred_effort: str = "",
        preferred_exit: str = "auto",
        permission_mode: str = "auto",
    ) -> dict[str, Any]:
        now = time.time()
        tid = uuid.uuid4().hex[:12]
        ws = (workspace_dir or DEFAULT_WORKSPACES[0]["path"]).strip()
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                conn.execute(
                    """
                    INSERT INTO threads (
                        id, title, workspace_dir, preferred_engine, preferred_model,
                        preferred_effort, preferred_exit, permission_mode,
                        engine_sessions_json, pinned, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '{}', 0, ?, ?)
                    """,
                    (
                        tid,
                        title.strip() or "新对话",
                        ws,
                        preferred_engine,
                        preferred_model,
                        preferred_effort,
                        preferred_exit,
                        permission_mode,
                        now,
                        now,
                    ),
                )
                row = conn.execute("SELECT * FROM threads WHERE id = ?", (tid,)).fetchone()
                created = self._row_to_thread(row)
            self._after_write(thread_id=tid, affects_list=True)
            return created

    def fork_thread(self, parent_id: str, anchor: int) -> dict:
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                conn.execute('BEGIN IMMEDIATE')
                source = conn.execute('SELECT content, status FROM messages WHERE thread_id=? AND id=?',
                                      (parent_id, anchor)).fetchone()
                if source is None:
                    raise LookupError('分叉消息不存在或已被编辑重发')
                if source['status'] == 'streaming':
                    raise ValueError('请等待这条回复完成后再分叉')
                child = uuid.uuid4().hex[:12]
                title = '侧聊 · ' + (' '.join(source['content'].split())[:30] or '新分支')
                now = time.time()
                conn.execute("""INSERT INTO threads(id,title,parent_thread_id,fork_message_id,workspace_dir,
                    preferred_engine,preferred_model,preferred_effort,preferred_exit,permission_mode,created_at,updated_at)
                    SELECT ?,?,id,?,workspace_dir,preferred_engine,preferred_model,preferred_effort,preferred_exit,
                    permission_mode,?,? FROM threads WHERE id=?""", (child, title, anchor, now, now, parent_id))
                # 仅复制历史本身；用量、运行状态、队列和引擎续聊凭据不继承。
                fields = ('role,engine,model,effort,content,thinking,tool_events_json,error_text,'
                          'attachments_json,instructions_json,created_at')
                conn.execute(f"""INSERT INTO messages(thread_id,inherited,status,{fields})
                    SELECT ?,1,CASE WHEN status='streaming' THEN 'interrupted' ELSE status END,{fields}
                    FROM messages WHERE thread_id=? AND id<=? ORDER BY id""", (child, parent_id, anchor))
                forked = self.get_thread(child)
            self._after_write(thread_id=child, affects_list=True)
            return forked

    _thread_query = """SELECT t.*,
                       (SELECT content FROM messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_preview,
                       (SELECT COUNT(*) FROM messages m WHERE m.thread_id = t.id) AS message_count,
                (SELECT COUNT(*) FROM messages m WHERE m.thread_id=t.id AND inherited=0 AND role='assistant') AS turn_count,
                (SELECT COALESCE(SUM(input_tokens+output_tokens),0) FROM messages m WHERE m.thread_id=t.id AND inherited=0 AND role='assistant') AS total_tokens,
                (SELECT ROUND(COALESCE(SUM(cost_usd),0),6) FROM messages m WHERE m.thread_id=t.id AND inherited=0 AND role='assistant') AS total_cost_usd,
                (SELECT model FROM messages m WHERE m.thread_id=t.id AND inherited=0 AND role='assistant' ORDER BY id DESC LIMIT 1) AS last_model
                FROM threads t"""

    def list_inbox_threads(self):
        with self._lock, self._connect() as conn:
            return [dict(row) for row in conn.execute('SELECT id,title,workspace_dir,updated_at,last_status,unread_done FROM threads')]

    def list_threads_last_messages(self, thread_ids):
        with self._lock, self._connect() as conn:
            rows = conn.execute('''SELECT id,thread_id,role,status,error_text,substr(content,1,200) AS content_head,
                substr(content,-500) AS content_tail FROM messages WHERE id IN
                (SELECT (SELECT MAX(id) FROM messages WHERE thread_id=requested.value) FROM json_each(?) requested)''',
                (json.dumps(thread_ids),))
            return {row['thread_id']: dict(row) for row in rows}

    def ack_inbox(self, items, mark_read):
        with self._lock:
            latest = self.list_threads_last_messages(list(items))
            acks = self.get_setting('inbox_acks', {})
            if not isinstance(acks, dict):
                acks = {}
            for owner, mid in items.items():
                if latest.get(owner, {}).get('id') == mid:
                    acks.pop(owner, None)
                    acks[owner] = mid
                    if mark_read:
                        self.mark_thread_read(owner)
            self.set_setting('inbox_acks', dict(list(acks.items())[-500:]))
            self._after_write(affects_list=True)

    def list_threads(self, limit: int = 100) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                self._thread_query + """
                ORDER BY t.pinned DESC, t.updated_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            out = []
            for r in rows:
                item = self._row_to_thread(r)
                preview = (item.get("last_preview") or "").strip().replace("\n", " ")
                item["last_preview"] = preview[:90]
                out.append(item)
            return out

    def get_thread(self, thread_id: str) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            row = conn.execute(self._thread_query + " WHERE t.id = ?", (thread_id,)).fetchone()
            return self._row_to_thread(row) if row else None

    def mark_thread_read(self, thread_id: str) -> dict[str, Any] | None:
        return self.set_thread_run_state(thread_id, touch_updated_at=False, unread_done=0)

    def set_thread_run_state(self, thread_id: str, *, touch_updated_at: bool = True, **fields) -> dict[str, Any] | None:
        allowed = {'last_status', 'last_started_at', 'last_done_at', 'last_duration_ms', 'unread_done'}
        values = {key: value for key, value in fields.items() if key in allowed}
        if touch_updated_at:
            values['updated_at'] = time.time()
        with self._lock:
            if values:
                self._before_write()
            with self._connect() as conn:
                if values:
                    assignments = ', '.join(f'{key}=?' for key in values)
                    conn.execute(f'UPDATE threads SET {assignments} WHERE id=?', (*values.values(), thread_id))
                result = self.get_thread(thread_id)
            if values:
                self._after_write(thread_id=thread_id, affects_list=True)
            return result

    def update_thread(self, thread_id: str, **fields: Any) -> dict[str, Any] | None:
        allowed = {
            "title",
            "workspace_dir",
            "preferred_engine",
            "preferred_model",
            "preferred_effort",
            "preferred_exit",
            "permission_mode",
            "pinned",
            "engine_sessions",
        }
        sets: list[str] = []
        vals: list[Any] = []
        for k, v in fields.items():
            if k not in allowed or v is None:
                continue
            if k == "engine_sessions":
                sets.append("engine_sessions_json = ?")
                vals.append(json.dumps(v, ensure_ascii=False))
            elif k == "pinned":
                sets.append("pinned = ?")
                vals.append(1 if v else 0)
            else:
                sets.append(f"{k} = ?")
                vals.append(v)
        if not sets:
            return self.get_thread(thread_id)
        sets.append("updated_at = ?")
        vals.append(time.time())
        vals.append(thread_id)
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                conn.execute(f"UPDATE threads SET {', '.join(sets)} WHERE id = ?", vals)
                row = conn.execute(self._thread_query + " WHERE t.id = ?", (thread_id,)).fetchone()
                updated = self._row_to_thread(row) if row else None
            self._after_write(thread_id=thread_id, affects_list=True)
            return updated

    def delete_thread(self, thread_id: str) -> bool:
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                conn.execute("DELETE FROM subagent_runs WHERE thread_id=?", (thread_id,))
                cur = conn.execute("DELETE FROM threads WHERE id = ?", (thread_id,))
                deleted = cur.rowcount > 0
            if deleted:
                self._after_write(thread_id=thread_id, affects_list=True, affects_usage=True)
            return deleted

    def capture_workspace(self, message_id, work):
        try:
            snapshot = workspace_cp.capture(work)
            with self._lock:
                self._before_write()
                with self._connect() as conn:
                    conn.execute('INSERT INTO message_checkpoints VALUES (?,?,?,?)', (message_id, *snapshot))
                tid = self._msg_thread.get(int(message_id))
                self._after_write(thread_id=tid, all_threads=tid is None)
            return True
        except (*workspace_cp.ERRORS, sqlite3.Error):
            return False

    def restore_workspace(self, thread_id, message_id):
        with self._lock, self._connect() as conn:
            row = conn.execute('SELECT c.*, t.workspace_dir FROM message_checkpoints c JOIN messages m '
                               'ON m.id=c.message_id JOIN threads t ON m.thread_id=t.id '
                               'WHERE m.id=? AND t.id=?', (message_id, thread_id)).fetchone()
        return workspace_cp.restore(row['workspace_dir'] if row else '', row)

    def _restore_flags(self, thread_id, messages):
        users = [msg for msg in messages if msg['role'] == 'user']
        if not users:
            return messages
        with self._lock, self._connect() as conn:
            rows = conn.execute('SELECT c.message_id,c.repo,c.tracked,t.workspace_dir FROM message_checkpoints c '
                                'JOIN messages m ON m.id=c.message_id JOIN threads t ON t.id=m.thread_id '
                                'WHERE t.id=? AND m.id BETWEEN ? AND ?', (thread_id, users[0]['id'], users[-1]['id'])).fetchall()
        valid = set()
        if rows:
            try:
                work = rows[0]['workspace_dir']
                repo, tracked = workspace_cp.identity(work), workspace_cp.tracked(work)
                valid = {row['message_id'] for row in rows if (row['repo'], row['tracked']) == (repo, tracked)}
            except workspace_cp.ERRORS:
                pass
        for msg in users:
            msg['can_restore_workspace'] = msg['id'] in valid
        return messages

    _run_summary_sql = """
        SELECT r.id, r.thread_id, r.message_id, r.parent_run_id, r.depth, r.harness, r.harness_name,
               r.root_run_id, r.resumed_from_run_id, r.round_index, r.max_rounds, r.task_kind, r.routing_reason,
               r.model, r.effort, r.permission_mode, r.exit_id, r.status, r.task, substr(r.task,1,160) AS task_preview,
               r.duration_ms, r.tool_count, json_array_length(r.changed_files_json) AS changed_files_count,
               r.input_tokens, r.cached_tokens, r.output_tokens, r.reasoning_tokens, r.cost_usd, r.stage_metrics_json,
               (SELECT count(*) FROM subagent_runs c WHERE c.parent_run_id=r.id) AS child_count,
               r.created_at, r.updated_at, r.finished_at FROM subagent_runs r
    """

    def create_subagent_run(self, run_id: str = '', *, thread_id='', message_id=0, parent_run_id='', depth=1,
                            harness='', harness_name='', model='', effort='', permission_mode='auto',
                            exit_id='', workspace_dir='', task='', root_run_id='', resumed_from_run_id='',
                            round_index=1, max_rounds=3, task_kind='implement', allowed_paths=None, routing_reason='') -> dict:
        now = time.time()
        run_id = run_id or f'sa_{uuid.uuid4().hex[:12]}'
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                conn.execute('INSERT INTO subagent_runs (id,thread_id,message_id,parent_run_id,depth,harness,'
                             'harness_name,model,effort,permission_mode,exit_id,workspace_dir,task,created_at,updated_at,'
                             'root_run_id,resumed_from_run_id,round_index,max_rounds,task_kind,allowed_paths_json,routing_reason) '
                             'VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', (run_id, thread_id, message_id or 0,
                             parent_run_id, depth, harness, harness_name, model, effort, permission_mode,
                             exit_id, str(workspace_dir), task, now, now, root_run_id or run_id, resumed_from_run_id,
                             round_index, max_rounds, task_kind, json.dumps(allowed_paths or [], ensure_ascii=False), routing_reason))
            self._after_write(thread_id=thread_id)
            return self.get_subagent_run(run_id)

    def update_subagent_run(self, run_id: str, **fields) -> dict | None:
        values = {key: fields[key] for key in ('thinking', 'content', 'status', 'error_text', 'change_summary',
                  'diff_excerpt', 'duration_ms', 'tool_count', 'finished_at', 'engine_session_id', 'routing_reason',
                  'round_index', 'max_rounds', 'task_kind', 'stage_metrics_json', *_SUBAGENT_USAGE_FIELDS) if key in fields}
        if isinstance(fields.get('stage_metrics'), dict):
            values['stage_metrics_json'] = json.dumps(fields['stage_metrics'], ensure_ascii=False)
        for key in ('model', 'effort'):
            value = fields.get(key)
            if isinstance(value, str) and value.strip():
                values[key] = value.strip()
        for key in ('tool_events', 'changed_files', 'allowed_paths', 'file_changes', 'resume_context'):
            if key in fields:
                values[key + '_json'] = json.dumps(fields[key], ensure_ascii=False)
        if not values:
            return self.get_subagent_run(run_id)
        values['updated_at'] = time.time()
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                conn.execute('UPDATE subagent_runs SET ' + ', '.join(f'{key}=?' for key in values) +
                                   ' WHERE id=?', (*values.values(), run_id))
                row = conn.execute('SELECT * FROM subagent_runs WHERE id=?', (run_id,)).fetchone()
            if row:
                affects_usage = any(key in values for key in (*_SUBAGENT_USAGE_FIELDS, 'stage_metrics_json',
                    'thinking', 'content', 'tool_count', 'tool_events_json', 'model'))
                self._after_write(thread_id=row['thread_id'], affects_usage=affects_usage)
                return self._run_record(row)
        return None

    @staticmethod
    def _run_record(row, include_internal=False):
        run = HubDatabase._run_usage_record(row)
        for key in ('tool_events', 'changed_files', 'allowed_paths', 'file_changes'):
            run[key] = json.loads(run.pop(key + '_json'))
        context = run.pop('resume_context_json')
        if include_internal:
            run['resume_context'] = json.loads(context)
        else:
            public_changes = []
            for item in run['file_changes']:
                public = item.copy()
                public.pop('pre_snap_file', None)
                public['can_revert'] = bool(not item.get('reverted') and (not item.get('pre_exists') or item.get('pre_snap_file')))
                public_changes.append(public)
            run['file_changes'] = public_changes
        return run

    def mark_subagent_file_reverted(self, run_id: str, file_path: str) -> dict | None:
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                conn.execute('BEGIN IMMEDIATE')
                row = conn.execute('SELECT file_changes_json,thread_id FROM subagent_runs WHERE id=?', (run_id,)).fetchone()
                if not row:
                    return None
                changes = json.loads(row['file_changes_json'])
                for item in changes:
                    if item.get('path') == file_path:
                        item['reverted'] = True
                conn.execute('UPDATE subagent_runs SET file_changes_json=?, updated_at=? WHERE id=?',
                             (json.dumps(changes, ensure_ascii=False), time.time(), run_id))
            self._after_write(thread_id=row['thread_id'])
            return self.get_subagent_run(run_id)

    @staticmethod
    def _run_usage_record(row):
        run = dict(row)
        run['stage_metrics'] = _json_value(run.pop('stage_metrics_json', None), {})
        return run

    def _run_summaries(self, conn, condition, args):
        return [self._run_usage_record(row) for row in conn.execute(self._run_summary_sql + ' WHERE ' + condition +
                                                                    ' ORDER BY r.created_at ASC, r.id', args)]

    def list_subagent_runs_for_message(self, thread_id: str, message_id: int) -> list[dict]:
        with self._lock, self._connect() as conn:
            return self._run_summaries(conn, 'r.thread_id=? AND r.message_id=?', (thread_id, message_id))

    def get_subagent_run(self, run_id: str, *, include_internal: bool = False) -> dict | None:
        with self._lock, self._connect() as conn:
            row = conn.execute('SELECT * FROM subagent_runs WHERE id=?', (run_id,)).fetchone()
            if not row:
                return None
            run = self._run_record(row, include_internal=include_internal)
            run['children'] = self._run_summaries(conn, 'r.parent_run_id=?', (run_id,))
            ancestors = conn.execute("""
                WITH RECURSIVE chain(id, parent_run_id) AS (
                    SELECT id,parent_run_id FROM subagent_runs WHERE id=?
                    UNION SELECT r.id,r.parent_run_id FROM subagent_runs r JOIN chain ON r.id=chain.parent_run_id
                )
                SELECT r.id,r.depth,r.harness,r.harness_name,r.model,r.status,substr(r.task,1,160) AS task_preview
                FROM chain JOIN subagent_runs r USING(id) ORDER BY r.depth
            """, (run_id,))
            run['ancestors'] = [dict(item) for item in ancestors]
            return run

    def _messages_with_runs(self, thread_id, rows):
        messages = [self._row_to_message(row) for row in rows]
        assistants = [msg for msg in messages if msg['role'] == 'assistant']
        if assistants:
            grouped = {}
            with self._lock, self._connect() as conn:
                for run in self._run_summaries(conn, 'r.thread_id=? AND r.message_id BETWEEN ? AND ?',
                                               (thread_id, assistants[0]['id'], assistants[-1]['id'])):
                    grouped.setdefault(run['message_id'], []).append(run)
            for msg in assistants:
                msg['subagent_runs'] = grouped.get(msg['id'], [])
        return self._restore_flags(thread_id, messages)

    def message_exists(self, thread_id, message_id):
        with self._lock, self._connect() as conn:
            return conn.execute('SELECT 1 FROM messages WHERE thread_id=? AND id=?',
                                (thread_id, message_id)).fetchone() is not None

    def list_messages(self, thread_id: str, *, slim=False) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                f"SELECT {SLIM_COLUMNS if slim else '*'} FROM messages WHERE thread_id = ? ORDER BY id ASC",
                (thread_id,),
            ).fetchall()
        return self._messages_with_runs(thread_id, rows)

    def instruction_receipt(self, thread_id, mid, key):
        with self._lock, self._connect() as conn:
            row = conn.execute('SELECT instructions_json FROM messages WHERE id=? AND thread_id=?', (mid,thread_id)).fetchone()
        return next((i for i in json.loads(row[0]) if i['id']==key), None) if row else None

    def message_trace(self, thread_id: str, message_id: int) -> dict | None:
        with self._lock, self._connect() as conn:
            row = conn.execute('SELECT id, thinking, tool_events_json, stage_metrics_json '
                               'FROM messages WHERE thread_id=? AND id=?', (thread_id, message_id)).fetchone()
        if row is None:
            return None
        return dict(id=row['id'], thinking=row['thinking'] or '', tool_events=json.loads(row['tool_events_json'] or '[]'),
                    stage_metrics=json.loads(row['stage_metrics_json'] or '{}'),
                    subagent_runs=self.list_subagent_runs_for_message(thread_id, message_id))

    def message_page(self, thread_id: str, before: int | None = None, *, slim=False) -> dict:
        cutoff = " AND id < ?" if before is not None else ""
        args = (thread_id, before) if cutoff else (thread_id,)
        with self._lock, self._connect() as conn:
            rows = conn.execute(f"SELECT {SLIM_COLUMNS if slim else '*'} FROM messages WHERE thread_id = ?" + cutoff +
                                " ORDER BY id DESC LIMIT 17", args).fetchall()
        messages = self._messages_with_runs(thread_id, reversed(rows[:16]))
        return dict(messages=messages, before=messages[0]['id'] if len(rows) > 16 else None)

    def add_message(
        self,
        thread_id: str,
        role: str,
        content: str = "",
        engine: str = "",
        model: str = "",
        effort: str = "",
        exit_id: str = "",
        exit_ip: str = "",
        handoff_from: str = "",
        status: str = "done",
        attachments: list | None = None,
    ) -> dict[str, Any]:
        now = time.time()
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                cur = conn.execute(
                    """
                    INSERT INTO messages (
                        thread_id, role, engine, model, effort, exit_id, exit_ip,
                        handoff_from, content, thinking, tool_events_json, status,
                        error_text, duration_ms, created_at, attachments_json
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', '[]', ?, '', 0, ?, ?)
                    """,
                    (
                        thread_id,
                        role,
                        engine,
                        model,
                        effort,
                        exit_id,
                        exit_ip,
                        handoff_from,
                        content,
                        status,
                        now,
                        json.dumps(attachments or [], ensure_ascii=False),
                    ),
                )
                msg_id = cur.lastrowid
                conn.execute("UPDATE threads SET updated_at = ? WHERE id = ?", (now, thread_id))
                row = conn.execute("SELECT * FROM messages WHERE id = ?", (msg_id,)).fetchone()
                created = self._row_to_message(row)
            self._remember_msg_thread(msg_id, thread_id)
            self._after_write(thread_id=thread_id, affects_list=True, affects_usage=(role == 'assistant'))
            return created

    def thread_reported_usage(self, thread_id: str) -> dict:
        with self._lock, self._connect() as conn:
            row = conn.execute("""SELECT count(*) AS turns, count(CASE WHEN reported THEN 1 END) AS reported_turns,
                    coalesce(sum(CASE WHEN reported THEN input_tokens + output_tokens END), 0) AS reported_tokens
                FROM (SELECT input_tokens, output_tokens,
                      json_extract(stage_metrics_json, '$.usage_source') = 'reported' AS reported
                      FROM messages WHERE thread_id=? AND inherited=0 AND role='assistant' AND status!='streaming')""", (thread_id,)).fetchone()
            return dict(row)

    def compact_turn_counts(self, thread_id: str, cutoff: int) -> tuple[int, int]:
        with self._lock, self._connect() as conn:
            row = conn.execute("""SELECT count(CASE WHEN id<=? THEN 1 END), count(CASE WHEN id>? THEN 1 END)
                FROM messages WHERE thread_id=? AND role='assistant' AND status!='streaming'""",
                               (cutoff, cutoff, thread_id)).fetchone()
            return row[0], row[1]

    def list_compact_events(self, thread_id):
        with self._lock, self._connect() as conn:
            return [dict(row) for row in conn.execute('SELECT * FROM compact_events WHERE thread_id=? ORDER BY id', (thread_id,))]

    def add_compact_event(self, thread_id, *, mode, after_msg_id=None, engine='', status='done', message='', summary='', reason='', duration_ms=0):
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                if after_msg_id is None:
                    after_msg_id = conn.execute('SELECT COALESCE(MAX(id),0) FROM messages WHERE thread_id=?', (thread_id,)).fetchone()[0]
                event_id = conn.execute('''INSERT INTO compact_events(thread_id,after_msg_id,mode,engine,status,message,summary,reason,duration_ms,created_at)
                    VALUES(?,?,?,?,?,?,?,?,?,?)''', (thread_id, after_msg_id, mode, engine or '', status, message, summary[:4000], reason, duration_ms, time.time())).lastrowid
                event = dict(conn.execute('SELECT * FROM compact_events WHERE id=?', (event_id,)).fetchone())
            self._after_write(thread_id=thread_id)
            return event

    def compact_checkpoint(self, thread_id: str) -> dict:
        with self._lock, self._connect() as conn:
            row = conn.execute('SELECT cutoff, summary FROM compact_context WHERE thread_id=?', (thread_id,)).fetchone()
            return dict(row) if row else {}

    def clear_compact_checkpoint(self, thread_id: str):
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                conn.execute('DELETE FROM compact_context WHERE thread_id=?', (thread_id,))
            self._after_write(thread_id=thread_id)

    def save_compact_checkpoint(self, thread_id: str, cutoff: int, summary: str):
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                conn.execute('INSERT OR REPLACE INTO compact_context VALUES (?,?,?)', (thread_id, cutoff, summary))
                conn.execute("UPDATE threads SET engine_sessions_json='{}' WHERE id=?", (thread_id,))
            self._after_write(thread_id=thread_id)

    def truncate_messages(self, thread_id: str, cutoff: int):
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                sessions = self.get_thread(thread_id)['engine_sessions']
                sessions = {key: val for key, val in sessions.items() if val.get('synced_msg_id', 0) < cutoff}
                conn.execute('DELETE FROM compact_context WHERE thread_id=? AND cutoff>=?', (thread_id, cutoff))
                conn.execute('DELETE FROM compact_events WHERE thread_id=? AND after_msg_id>=?', (thread_id, cutoff))
                conn.execute('DELETE FROM subagent_runs WHERE thread_id=? AND message_id>=?', (thread_id, cutoff))
                conn.execute('DELETE FROM messages WHERE thread_id=? AND id>=?', (thread_id, cutoff))
                conn.execute('UPDATE threads SET engine_sessions_json=? WHERE id=?', (json.dumps(sessions), thread_id))
            self._after_write(thread_id=thread_id, affects_list=True, affects_usage=True)

    def update_message(self, msg_id: int, **fields: Any) -> dict[str, Any] | None:
        return self._write_message(msg_id, fields, True)

    def update_message_progress(self, msg_id: int, *, thread_id: str | None = None, **fields: Any) -> None:
        self._write_message(msg_id, fields, False, thread_id=thread_id)

    def _write_message(self, msg_id, fields, read_back, *, thread_id: str | None = None):
        allowed = {
            "content",
            "thinking",
            "stage_metrics", "tool_events", "instructions",
            "status",
            "error_text",
            "duration_ms",
            "exit_ip",
            "model",
            "handoff_from",
            "input_tokens",
            "cached_tokens",
            "output_tokens",
            "reasoning_tokens",
            "cost_usd",
            "context_window",
        }
        sets: list[str] = []
        vals: list[Any] = []
        for k, v in fields.items():
            if k not in allowed or v is None:
                continue
            if k in ("tool_events", "stage_metrics", "instructions"):
                if k == 'tool_events':
                    sets.append('stored_plans = ?')
                    vals.append(json.dumps([tool for tool in v if plan_event(tool)], ensure_ascii=False))
                sets.append(f"{k}_json = ?")
                vals.append(json.dumps(v, ensure_ascii=False))
            else:
                sets.append(f"{k} = ?")
                vals.append(v)
        if not sets:
            return None
        vals.append(msg_id)
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                conn.execute(f"UPDATE messages SET {', '.join(sets)} WHERE id = ?", vals)
                if not read_back:
                    result = None
                    tid = thread_id or self._msg_thread.get(int(msg_id))
                else:
                    row = conn.execute("SELECT * FROM messages WHERE id = ?", (msg_id,)).fetchone()
                    if row:
                        tid = row["thread_id"]
                        conn.execute("UPDATE threads SET updated_at = ? WHERE id = ?", (time.time(), tid))
                        result = self._row_to_message(row)
                    else:
                        tid = thread_id or self._msg_thread.get(int(msg_id))
                        result = None
            if tid:
                self._remember_msg_thread(msg_id, tid)
            if not read_back:
                self._after_write(thread_id=tid, all_threads=tid is None,
                                  affects_usage=any(key in fields for key in _SUBAGENT_USAGE_FIELDS))
            elif result is not None:
                self._after_write(thread_id=tid, affects_list=True, affects_usage=True)
            else:
                self._after_write(thread_id=tid)
            return result

    def query_usage_analytics(self, days: int = 7) -> dict[str, Any]:
        days = max(1, min(int(days), 90))
        rev = self.usage_revision()
        now = time.monotonic()
        day = datetime.datetime.now(_CN_TZ).date()
        with self._revision_lock:
            cached = self._usage_cache.get((days, day))
            if cached and cached[0] == rev and cached[1] > now:
                return cached[2]
        result = self._read_usage(days, rev)
        with self._revision_lock:
            self._usage_cache = {key: val for key, val in self._usage_cache.items() if key[1] == day}
            self._usage_cache[days, day] = (rev, time.monotonic() + 20.0, result)
        return result

    @staticmethod
    def _read_usage_before(conn, start_ts, multipliers):
        by_engine = {}
        rows = _usage_rows(conn, ('created_at < ?',), (start_ts,))
        for _, engine, _, (in_t, _, out_t, _), cost, _, _ in _usage_entries(rows, multipliers):
            slot = by_engine.setdefault(engine, {"turns": 0, "tokens": 0, "cost_usd": 0.0})
            slot["turns"] += 1
            slot["tokens"] += in_t + out_t
            slot["cost_usd"] += cost
        return by_engine

    def query_provider_spend(self, provider_id: str, *, exclude_run_id: str = '', exclude_message_id=None) -> dict[str, Any]:
        """直接读取一致快照，保留原始费用精度供熔断判断。"""
        today = datetime.datetime.now(_CN_TZ).replace(hour=0, minute=0, second=0, microsecond=0).timestamp()
        out = dict(today_cost_usd=0.0, total_cost_usd=0.0, today_tokens=0, total_tokens=0)
        with closing(self._reader()) as conn:
            conn.execute('BEGIN')
            multipliers = _usage_multipliers(conn)
            rows = _usage_rows(conn, ('({engine} = ? OR billing_provider_id = ?)',), (provider_id, provider_id),
                               exclude_run_id=exclude_run_id, exclude_message_id=exclude_message_id)
            for row, _, _, (in_t, _, out_t, _), cost, _, _ in _usage_entries(rows, multipliers):
                out['total_cost_usd'] += cost
                out['total_tokens'] += in_t + out_t
                if row['created_at'] >= today:
                    out['today_cost_usd'] += cost
                    out['today_tokens'] += in_t + out_t
        return out

    def _read_usage(self, days, rev):
        tz_cn = _CN_TZ
        now_dt = datetime.datetime.now(tz_cn)
        today_start = now_dt.replace(hour=0, minute=0, second=0, microsecond=0)
        start_dt = today_start - datetime.timedelta(days=days - 1)
        start_ts = start_dt.timestamp()
        today_ts = today_start.timestamp()

        date_keys = [
            (start_dt + datetime.timedelta(days=i)).strftime("%m-%d")
            for i in range(days)
        ]
        daily_map: dict[str, dict[str, Any]] = {
            dk: {"date": dk, "tokens": 0, "input_tokens": 0, "cached_tokens": 0, "output_tokens": 0, "cost_usd": 0.0, "turns": 0}
            for dk in date_keys
        }

        with closing(self._reader()) as conn:
            conn.execute('BEGIN')
            multipliers = _usage_multipliers(conn)
            rows = list(_usage_entries(_usage_rows(conn, ('created_at >= ?',), (start_ts,)), multipliers))
            with self._revision_lock:
                history = self._all_time_usage_cache
            # 建立读快照后复查版本，避免与另一时间范围的旧累计缓存混用。
            if history and history[0] == rev and history[1] > time.monotonic() and self.usage_revision() == rev:
                all_time_by_engine = history[2]
                refresh_history = False
            else:
                all_time_by_engine = self._read_usage_before(conn, start_ts, multipliers)
                refresh_history = True

        totals = {
            "turns": 0,
            "today_tokens": 0,
            "total_tokens": 0,
            "input_tokens": 0,
            "cached_tokens": 0,
            "output_tokens": 0,
            "cost_usd": 0.0,
        }
        by_engine: dict[str, dict[str, Any]] = {}
        by_model_map: dict[tuple[str, str], dict[str, Any]] = {}

        for r, eng, mdl, (in_t, ca_t, out_t, rea_t), cost, cost_known, rates in rows:
            tot_t = in_t + out_t
            cts = float(r["created_at"] or 0.0)

            totals["turns"] += 1
            totals["input_tokens"] += in_t
            totals["cached_tokens"] += ca_t
            totals["output_tokens"] += out_t
            totals["total_tokens"] += tot_t
            totals["cost_usd"] += cost
            if cts >= today_ts:
                totals["today_tokens"] += tot_t

            dk = datetime.datetime.fromtimestamp(cts, tz_cn).strftime("%m-%d")
            if dk in daily_map:
                d_slot = daily_map[dk]
                d_slot["turns"] += 1
                d_slot["tokens"] += tot_t
                d_slot["input_tokens"] += in_t
                d_slot["cached_tokens"] += ca_t
                d_slot["output_tokens"] += out_t
                d_slot["cost_usd"] += cost

            eb = by_engine.setdefault(
                eng,
                {"engine": eng, "turns": 0, "today_turns": 0, "today_tokens": 0, "today_cost_usd": 0.0, "tokens": 0, "input_tokens": 0, "cached_tokens": 0, "output_tokens": 0, "cost_usd": 0.0, "avg_ms": 0, "_sum_ms": 0},
            )
            eb["turns"] += 1
            eb["tokens"] += tot_t
            if cts >= today_ts:
                eb["today_turns"] += 1
                eb["today_tokens"] += tot_t
                eb["today_cost_usd"] += cost
            eb["input_tokens"] += in_t
            eb["cached_tokens"] += ca_t
            eb["output_tokens"] += out_t
            eb["cost_usd"] += cost
            eb["_sum_ms"] += int(r["duration_ms"] or 0)

            mb = by_model_map.setdefault(
                (eng, mdl),
                {
                    "engine": eng,
                    "model": mdl,
                    "turns": 0,
                    "input_tokens": 0,
                    "cached_tokens": 0,
                    "output_tokens": 0,
                    "reasoning_tokens": 0,
                    "tokens": 0,
                    "cost_usd": 0.0,
                    "cost_known": bool(rates["pricing_known"]),
                    "pricing": rates,
                },
            )
            mb["turns"] += 1
            mb["input_tokens"] += in_t
            mb["cached_tokens"] += ca_t
            mb["output_tokens"] += out_t
            mb["reasoning_tokens"] += rea_t
            mb["tokens"] += tot_t
            mb["cost_usd"] = round(mb["cost_usd"] + cost, 6)
            if cost_known:
                mb["cost_known"] = True

        if refresh_history:
            # 复用已重算的近期行，避免重复扫描。
            for engine, recent in by_engine.items():
                slot = all_time_by_engine.setdefault(engine, {"turns": 0, "tokens": 0, "cost_usd": 0.0})
                for key in slot:
                    slot[key] += recent[key]
            for slot in all_time_by_engine.values():
                slot["cost_usd"] = round(slot["cost_usd"], 4)
            with self._revision_lock:
                if rev == (self._sync_external_locked(), self._usage_rev):
                    self._all_time_usage_cache = (rev, time.monotonic() + 20.0, all_time_by_engine)

        for day in daily_map.values():
            day["cost_usd"] = round(day["cost_usd"], 5)
        engine_list = []
        for eb in by_engine.values():
            eb["cost_usd"] = round(eb["cost_usd"], 4)
            eb["today_cost_usd"] = round(eb["today_cost_usd"], 4)
            eb["avg_ms"] = int(eb.pop("_sum_ms") / max(1, eb["turns"]))
            eb["share_pct"] = round((eb["tokens"] * 100.0 / totals["total_tokens"]), 1) if totals["total_tokens"] > 0 else 0.0
            engine_list.append(eb)
        engine_list.sort(key=lambda x: x["tokens"], reverse=True)

        model_list = sorted(by_model_map.values(), key=lambda x: x["tokens"], reverse=True)

        totals["cost_usd"] = round(totals["cost_usd"], 4)
        totals["cache_hit_pct"] = (
            round(totals["cached_tokens"] * 100.0 / max(1, totals["input_tokens"]), 1)
            if totals["input_tokens"] > 0
            else 0.0
        )

        return {
            "days": days,
            "totals": totals,
            "daily": [daily_map[k] for k in date_keys],
            "by_engine": engine_list,
            "by_model": model_list,
            "all_time_by_engine": all_time_by_engine,
        }

    def query_window_usage(
        self,
        engine: str,
        start_ts: float,
        end_ts: float,
        *,
        model_group: str = "",
        strict_start: bool = False,
    ) -> dict[str, Any]:
        """按时间窗与可选模型族汇总本机已记录的 Token 与分模型精确参考费用。"""
        empty = {
            "turns": 0,
            "input_tokens": 0,
            "cached_tokens": 0,
            "output_tokens": 0,
            "reasoning_tokens": 0,
            "tokens": 0,
            "priced_tokens": 0,
            "unpriced_tokens": 0,
            "cost_usd": 0.0,
            "cost_known_turns": 0,
            "first_ts": None,
            "last_ts": None,
            "by_model": [],
        }
        if not engine or end_ts < start_ts:
            return empty
        start_op = ">" if strict_start else ">="
        clauses = ["{engine} = ?", f"created_at {start_op} ?", "created_at <= ?"]
        params = (engine, float(start_ts), float(end_ts))
        if model_group == "gemini":
            clauses.append("(LOWER(COALESCE(model, '')) LIKE '%gemini%' OR ({engine} = 'agy' AND COALESCE(model, '') = ''))")
        elif model_group == "claude_gpt":
            clauses.append(
                "(LOWER(COALESCE(model, '')) LIKE '%claude%' OR LOWER(COALESCE(model, '')) LIKE '%gpt%' "
                "OR LOWER(COALESCE(model, '')) LIKE 'o1%' OR LOWER(COALESCE(model, '')) LIKE 'o3%' "
                "OR LOWER(COALESCE(model, '')) LIKE 'o4%')"
            )
        elif model_group == "opus":
            clauses.append("LOWER(COALESCE(model, '')) LIKE '%opus%'")
        with closing(self._reader()) as conn:
            conn.execute('BEGIN')
            rows = list(_usage_entries(_usage_rows(conn, clauses, params), _usage_multipliers(conn)))

        out = dict(empty, by_model=[])
        grouped: dict[str, dict[str, Any]] = {}
        for row, _, mdl, (in_t, ca_t, out_t, rea_t), cost, cost_known, rates in rows:
            tot_t = in_t + out_t
            try:
                row_ts = float(row['created_at'])
            except (TypeError, ValueError):
                row_ts = None
            if row_ts is not None and math.isfinite(row_ts):
                out["first_ts"] = row_ts if out["first_ts"] is None else min(out["first_ts"], row_ts)
                out["last_ts"] = row_ts if out["last_ts"] is None else max(out["last_ts"], row_ts)

            out["turns"] += 1
            out["input_tokens"] += in_t
            out["cached_tokens"] += ca_t
            out["output_tokens"] += out_t
            out["reasoning_tokens"] += rea_t
            out["tokens"] += tot_t
            out["cost_usd"] += cost
            if cost_known:
                out["cost_known_turns"] += 1
                out["priced_tokens"] += tot_t
            else:
                out["unpriced_tokens"] += tot_t

            slot = grouped.setdefault(
                mdl,
                {
                    "model": mdl,
                    "turns": 0,
                    "input_tokens": 0,
                    "cached_tokens": 0,
                    "output_tokens": 0,
                    "reasoning_tokens": 0,
                    "tokens": 0,
                    "cost_usd": 0.0,
                    "cost_known": bool(rates["pricing_known"]),
                    "pricing": rates,
                },
            )
            slot["turns"] += 1
            slot["input_tokens"] += in_t
            slot["cached_tokens"] += ca_t
            slot["output_tokens"] += out_t
            slot["reasoning_tokens"] += rea_t
            slot["tokens"] += tot_t
            slot["cost_usd"] = round(slot["cost_usd"] + cost, 6)
            if cost_known:
                slot["cost_known"] = True

        out["cost_usd"] = round(out["cost_usd"], 6)
        out["by_model"] = sorted(grouped.values(), key=lambda x: (x["cost_usd"], x["tokens"]), reverse=True)
        return out

    def save_reported_window(self, engine: str, model: str, tokens: int) -> None:
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                conn.execute('INSERT OR REPLACE INTO reported_context_windows VALUES (?, ?, ?)', (engine, model, tokens))
            self._after_write(affects_list=True)

    def reported_windows(self):
        with self._lock, self._connect() as conn:
            return conn.execute('SELECT engine, model, tokens FROM reported_context_windows').fetchall()

    def get_setting(self, key: str, default: Any = None) -> Any:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT value_json FROM settings WHERE key = ?", (key,)).fetchone()
            if not row:
                return default
            try:
                return json.loads(row["value_json"])
            except Exception:
                return default

    def set_setting(self, key: str, value: Any) -> None:
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                conn.execute(
                    """
                    INSERT INTO settings (key, value_json, updated_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at
                    """,
                    (key, json.dumps(value, ensure_ascii=False), time.time()),
                )
            self._after_write(affects_usage=key == 'custom_providers')

    @staticmethod
    def _row_to_dots_task(row: sqlite3.Row) -> dict[str, Any]:
        """将常驻任务数据库行转换为标准字典结构。"""
        d = dict(row)
        d["enabled"] = bool(d.get("enabled"))
        return d

    def list_dots_tasks(self) -> list[dict[str, Any]]:
        """按启用状态优先、更新时间倒序返回全部常驻主动任务。"""
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM proactive_dots_tasks ORDER BY enabled DESC, updated_at DESC"
            ).fetchall()
            return [self._row_to_dots_task(r) for r in rows]

    def get_dots_task(self, task_id: str) -> dict[str, Any] | None:
        """按主键查询单个常驻主动任务。"""
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM proactive_dots_tasks WHERE id = ?",
                (task_id,),
            ).fetchone()
            return self._row_to_dots_task(row) if row else None

    def create_dots_task(self, **fields: Any) -> dict[str, Any]:
        """新建常驻主动任务记录并返回完整字典。"""
        now = time.time()
        tid = str(fields.get("id") or uuid.uuid4().hex[:12])
        ws = str(fields.get("workspace_dir") or DEFAULT_WORKSPACES[0]["path"]).strip()
        created_at = float(fields["created_at"]) if fields.get("created_at") is not None else now
        updated_at = float(fields["updated_at"]) if fields.get("updated_at") is not None else now
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                conn.execute(
                    """
                    INSERT INTO proactive_dots_tasks (
                        id, title, goal_prompt, workspace_dir,
                        schedule_kind, schedule_expr, engine, account_id,
                        model, effort, exit_id, permission_mode, default_subagent,
                        thread_mode, bound_thread_id, notify_policy, enabled,
                        next_run_at, last_run_at, last_status, last_summary,
                        run_count, lease_instance_id, lease_until,
                        created_at, updated_at
                    ) VALUES (
                        ?, ?, ?, ?,
                        ?, ?, ?, ?,
                        ?, ?, ?, ?, ?,
                        ?, ?, ?, ?,
                        ?, ?, ?, ?,
                        ?, ?, ?,
                        ?, ?
                    )
                    """,
                    (
                        tid,
                        str(fields.get("title") or "").strip(),
                        str(fields.get("goal_prompt") or ""),
                        ws,
                        str(fields.get("schedule_kind") or "interval"),
                        str(fields.get("schedule_expr") or ""),
                        str(fields.get("engine") or "agy"),
                        str(fields.get("account_id") or "default"),
                        str(fields.get("model") or ""),
                        str(fields.get("effort") or ""),
                        str(fields.get("exit_id") or "auto"),
                        str(fields.get("permission_mode") or "delegate"),
                        str(fields.get("default_subagent") or ""),
                        str(fields.get("thread_mode") or "reuse"),
                        str(fields.get("bound_thread_id") or ""),
                        str(fields.get("notify_policy") or "important"),
                        1 if fields.get("enabled", True) else 0,
                        float(fields.get("next_run_at") or 0.0),
                        float(fields.get("last_run_at") or 0.0),
                        str(fields.get("last_status") or "idle"),
                        str(fields.get("last_summary") or ""),
                        int(fields.get("run_count") or 0),
                        str(fields.get("lease_instance_id") or ""),
                        float(fields.get("lease_until") or 0.0),
                        created_at,
                        updated_at,
                    ),
                )
                row = conn.execute(
                    "SELECT * FROM proactive_dots_tasks WHERE id = ?",
                    (tid,),
                ).fetchone()
                created = self._row_to_dots_task(row)
            self._after_write()
            return created

    def update_dots_task(self, task_id: str, **fields: Any) -> dict[str, Any] | None:
        """按字段更新指定常驻主动任务并返回更新后的字典。"""
        allowed = {
            "title",
            "goal_prompt",
            "workspace_dir",
            "schedule_kind",
            "schedule_expr",
            "engine",
            "account_id",
            "model",
            "effort",
            "exit_id",
            "permission_mode",
            "default_subagent",
            "thread_mode",
            "bound_thread_id",
            "notify_policy",
            "enabled",
            "next_run_at",
            "last_run_at",
            "last_status",
            "last_summary",
            "run_count",
            "lease_instance_id",
            "lease_until",
        }
        sets: list[str] = []
        vals: list[Any] = []
        for k, v in fields.items():
            if k not in allowed or v is None:
                continue
            if k == "enabled":
                sets.append("enabled = ?")
                vals.append(1 if v else 0)
            elif k in ("next_run_at", "last_run_at", "lease_until"):
                sets.append(f"{k} = ?")
                vals.append(float(v))
            elif k == "run_count":
                sets.append("run_count = ?")
                vals.append(int(v))
            else:
                sets.append(f"{k} = ?")
                vals.append(str(v))
        if not sets:
            return self.get_dots_task(task_id)
        updated_ts = float(fields["updated_at"]) if fields.get("updated_at") is not None else time.time()
        sets.append("updated_at = ?")
        vals.append(updated_ts)
        vals.append(task_id)
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                conn.execute(
                    f"UPDATE proactive_dots_tasks SET {', '.join(sets)} WHERE id = ?",
                    vals,
                )
                row = conn.execute(
                    "SELECT * FROM proactive_dots_tasks WHERE id = ?",
                    (task_id,),
                ).fetchone()
                updated = self._row_to_dots_task(row) if row else None
            if updated is not None:
                self._after_write()
            return updated

    def delete_dots_task(self, task_id: str) -> bool:
        """删除常驻主动任务及其关联历史运行记录。"""
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                conn.execute("DELETE FROM proactive_dots_runs WHERE task_id = ?", (task_id,))
                cur = conn.execute("DELETE FROM proactive_dots_tasks WHERE id = ?", (task_id,))
                deleted = cur.rowcount > 0
            if deleted:
                self._after_write()
            return deleted

    def claim_due_dots_tasks(
        self,
        now_ts: float,
        instance_id: str,
        next_run_fn: Callable[[dict[str, Any], float], tuple[float, int]],
        lease_sec: float = 900.0,
        *, limit: int = -1,
    ) -> list[dict[str, Any]]:
        """在单写事务内原子抢占所有到期常驻任务，防止蓝绿双实例重复执行。"""
        now_f = float(now_ts)
        with self._lock, self._connect() as conn:
            probe = conn.execute(
                """
                SELECT 1 FROM proactive_dots_tasks
                WHERE enabled = 1
                  AND next_run_at > 0
                  AND next_run_at <= ?
                  AND (last_status != 'running' OR lease_until < ?)
                LIMIT 1
                """,
                (now_f, now_f),
            ).fetchone()
            if not probe:
                return []

        lease_until = now_f + max(1.0, float(lease_sec))
        claimed: list[dict[str, Any]] = []
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                if not conn.in_transaction:
                    conn.execute("BEGIN IMMEDIATE")
                rows = conn.execute(
                    """
                    SELECT * FROM proactive_dots_tasks
                    WHERE enabled = 1
                      AND next_run_at > 0
                      AND next_run_at <= ?
                      AND (last_status != 'running' OR lease_until < ?)
                    ORDER BY next_run_at ASC LIMIT ?
                    """,
                    (now_f, now_f, limit),
                ).fetchall()
                for row in rows:
                    task_dict = self._row_to_dots_task(row)
                    next_run_at, new_enabled = next_run_fn(task_dict, now_f)
                    cursor = conn.execute(
                        """
                        UPDATE proactive_dots_tasks
                        SET last_status = 'running',
                            lease_instance_id = ?,
                            lease_until = ?,
                            next_run_at = ?,
                            enabled = ?,
                            updated_at = ?
                        WHERE id = ?
                          AND enabled = 1
                          AND next_run_at > 0
                          AND next_run_at <= ?
                          AND (last_status != 'running' OR lease_until < ?)
                        """,
                        (
                            f"{instance_id}:{uuid.uuid4().hex}",
                            lease_until,
                            float(next_run_at),
                            1 if new_enabled else 0,
                            now_f,
                            task_dict["id"],
                            now_f,
                            now_f,
                        ),
                    )
                    if cursor.rowcount == 1:
                        fresh = conn.execute(
                            "SELECT * FROM proactive_dots_tasks WHERE id = ?",
                            (task_dict["id"],),
                        ).fetchone()
                        if fresh:
                            claimed.append(self._row_to_dots_task(fresh))
            if claimed:
                self._after_write()
        return claimed

    def claim_manual_dots_task(self, task_id, instance_id, now, lease_sec):
        """手动触发也要竞争租约，但不推进原定的触发时间。"""
        token = f"{instance_id}:{uuid.uuid4().hex}"
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                cur = conn.execute("""
                    UPDATE proactive_dots_tasks SET last_status='running', lease_instance_id=?,
                        lease_until=?, updated_at=? WHERE id=? AND (last_status!='running' OR lease_until < ?)
                    """, (token, now + lease_sec, now, task_id, now))
                if not cur.rowcount:
                    return None
                row = conn.execute("SELECT * FROM proactive_dots_tasks WHERE id=?", (task_id,)).fetchone()
            self._after_write()
            return self._row_to_dots_task(row)

    def renew_dots_leases(self, leases, until):
        if not leases:
            return
        with self._lock, self._connect() as conn:
            conn.executemany("""UPDATE proactive_dots_tasks SET lease_until=MAX(lease_until, ?)
                WHERE id=? AND lease_instance_id=? AND last_status='running'""",
                [(until, task_id, token) for task_id, token in leases])

    def release_dots_claim(self, task_id, token, status):
        """仅清理尚未成功启动的本轮领取。"""
        with self._lock, self._connect() as conn:
            conn.execute("""UPDATE proactive_dots_tasks SET lease_until=0, lease_instance_id='',
                last_status=?, updated_at=? WHERE id=? AND lease_instance_id=?""",
                (status, time.time(), task_id, token))

    def create_dots_run(
        self,
        task_id: str,
        thread_id: str,
        trigger_kind: str = "schedule",
        message_id: int = 0,
        *, token: str,
    ) -> int:
        """创建一条运行中的常驻任务执行记录并返回自增运行 ID。"""
        now = time.time()
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                owned = conn.execute("""UPDATE proactive_dots_tasks SET bound_thread_id=?
                    WHERE id=? AND lease_instance_id=? AND last_status='running'""",
                    (thread_id, task_id, token))
                if not owned.rowcount:
                    raise RuntimeError("本轮任务已被重新领取")
                cur = conn.execute(
                    """
                    INSERT INTO proactive_dots_runs (
                        task_id, thread_id, message_id, trigger_kind,
                        status, outcome, summary, started_at, finished_at, duration_ms
                    ) VALUES (?, ?, ?, ?, 'running', '', '', ?, 0.0, 0)
                    """,
                    (str(task_id), str(thread_id), int(message_id), str(trigger_kind), now),
                )
                run_id = int(cur.lastrowid)
            self._after_write()
            return run_id

    def finish_dots_run(
        self,
        run_id: int,
        task_id: str,
        *,
        token: str,
        status: str,
        outcome: str,
        summary: str,
        message_id: int = 0,
        thread_id: str = "",
    ) -> bool:
        """结束常驻任务运行记录，同步写回任务状态摘要、运行计数并释放实例租约。"""
        now = time.time()
        with self._lock:
            self._before_write()
            with self._connect() as conn:
                if not conn.in_transaction:
                    conn.execute("BEGIN IMMEDIATE")
                existing = conn.execute(
                    "SELECT started_at, message_id, thread_id FROM proactive_dots_runs WHERE id = ? AND task_id = ? AND status = 'running'",
                    (int(run_id), task_id),
                ).fetchone()
                if not existing:
                    return False
                started_at = float(existing["started_at"]) if existing else now
                duration_ms = max(0, int((now - started_at) * 1000))
                eff_msg_id = int(message_id) if message_id else (int(existing["message_id"]) if existing else 0)
                eff_tid = str(thread_id) if thread_id else (str(existing["thread_id"]) if existing else "")
                conn.execute(
                    """
                    UPDATE proactive_dots_runs
                    SET status = ?,
                        outcome = ?,
                        summary = ?,
                        message_id = ?,
                        thread_id = ?,
                        finished_at = ?,
                        duration_ms = ?
                    WHERE id = ?
                    """,
                    (
                        str(status),
                        str(outcome),
                        str(summary),
                        eff_msg_id,
                        eff_tid,
                        now,
                        duration_ms,
                        int(run_id),
                    ),
                )
                conn.execute("UPDATE proactive_dots_tasks SET run_count=run_count+1 WHERE id=?", (task_id,))
                owned = conn.execute(
                    """
                    UPDATE proactive_dots_tasks
                    SET last_run_at = ?,
                        last_status = ?,
                        last_summary = ?,
                        lease_instance_id = '',
                        lease_until = 0.0,
                        updated_at = ?
                    WHERE id = ? AND lease_instance_id = ?
                    """,
                    (now, str(status), str(summary), now, str(task_id), token),
                )
            self._after_write()
            return bool(owned.rowcount)

    def list_dots_runs(self, task_id: str, limit: int = 20) -> list[dict[str, Any]]:
        """按运行 ID 倒序查询指定常驻任务的历史运行记录。"""
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT * FROM proactive_dots_runs
                WHERE task_id = ?
                ORDER BY id DESC
                LIMIT ?
                """,
                (str(task_id), max(1, int(limit))),
            ).fetchall()
            return [dict(r) for r in rows]

    def count_dots_runs_since(self, since_ts: float) -> dict[str, int]:
        """按结果分类统计指定时间戳以来已完成的常驻任务运行次数。"""
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT outcome, COUNT(*) AS cnt
                FROM proactive_dots_runs
                WHERE finished_at >= ? AND outcome != ''
                GROUP BY outcome
                """,
                (float(since_ts),),
            ).fetchall()
            return {str(r["outcome"]): int(r["cnt"]) for r in rows}
