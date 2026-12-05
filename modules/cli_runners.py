from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os
import re
import shlex
import shutil
import signal
import time
import uuid
from collections.abc import Iterable
from contextlib import nullcontext
from copy import deepcopy
from pathlib import Path
from typing import Any, Callable

from . import embedded_engines, engine_accounts as ea
from . import gateway_bridge as gb
from . import inbox_core, slash_commands
from .config import ENGINE_SPECS, HOME_DIR, ensure_workspace
from .context_bridge import TurnContextPlan, prepare_turn_context, apply_checkpoint
from .turn_control import TurnControl, adapter_for
from .codex_server import compact_codex_thread, compact_text, run_codex_server
from .config import DEFAULT_WORKSPACES
from .workbench_ops import local_rules_text, resolve_allowed_workspace
from .swr import Snapshot
from .telemetry_core import build_stage_metrics
from .streaming_slim import compact_streaming_stage_metrics, compact_streaming_tools
from .usage_core import has_local_auth
from .custom_providers import (
    ProviderBudgetStopped,
    get_custom_provider,
    get_glm_config,
    get_kimi_config,
    provider_budget_error,
)
from .db import HubDatabase
from .thread_titles import first_turn_title
from .exit_proxy import LocalExitProxyRouter
from .usage_core import (
    context_catalog, window_tokens,
    estimate_text_tokens,
    estimate_turn_cost_usd,
    inspect_kimi_local_auth,
)

ANSI_RE = re.compile(r"\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])")
POST_EXIT_STREAM_DRAIN_SECONDS = 1.5
CANCEL_STREAM_DRAIN_SECONDS = 0.2
TURN_TOKEN_ENV = 'TAILAI_TURN_TOKEN'


def _find_pids_by_turn_token(turn_token: str) -> list[int]:
    if not turn_token:
        return []
    marker = os.fsencode(f'{TURN_TOKEN_ENV}={turn_token}')
    protected = set()
    pid = os.getpid()
    while pid and pid not in protected:
        protected.add(pid)
        try:
            pid = int(Path(f'/proc/{pid}/stat').read_bytes().rsplit(b')', 1)[1].split()[1])
        except (OSError, IndexError, ValueError):
            return []
    uid = os.geteuid()
    matches = []
    for entry in Path('/proc').iterdir():
        if not entry.name.isdecimal() or int(entry.name) in protected:
            continue
        try:
            if entry.stat().st_uid == uid and marker in (entry / 'environ').read_bytes().split(b'\0'):
                matches.append(int(entry.name))
        except (FileNotFoundError, PermissionError, ProcessLookupError):
            continue
    return matches


def _close_proc_pipes(proc):
    if proc.stdin is not None and not proc.stdin.is_closing():
        proc.stdin.close()
    transport = getattr(proc, '_transport', None)
    if transport is not None:
        for fd in (1, 2):
            pipe = transport.get_pipe_transport(fd)
            if pipe is not None and not pipe.is_closing():
                pipe.close()


async def _terminate_pids_and_pgid(pgid: int | None, extra_pids: Iterable[int], *,
                                   grace_seconds: float = 1.5, turn_token: str = ''):
    def send(target, sig):
        try:
            os.kill(target, sig)
            return True
        except (PermissionError, ProcessLookupError):
            return False

    group = {-pgid} if pgid and pgid > 1 and pgid != os.getpgrp() else set()
    targets = group | {pid for pid in extra_pids if pid > 1 and pid != os.getpid()}
    for sig in (signal.SIGCONT, signal.SIGTERM):
        for target in targets:
            send(target, sig)
    deadline = time.monotonic() + grace_seconds
    while targets and time.monotonic() < deadline:
        targets = {target for target in targets if send(target, 0)}
        if targets:
            await asyncio.sleep(0.05)
    if turn_token:
        targets.update(_find_pids_by_turn_token(turn_token))
    for target in targets:
        send(target, signal.SIGKILL)


def strip_ansi(text: str) -> str:
    return ANSI_RE.sub("", text or "")


def parse_droid_models(help_text: str) -> list[dict[str, str]]:
    rows = []
    seen = set()
    in_models = False
    for line in strip_ansi(help_text).splitlines():
        if not in_models:
            in_models = line.strip() == 'Available Models:'
            continue
        if not line.strip() or not line[0].isspace():
            break
        match = re.fullmatch(r'\s+([\w:./-]+)\s+(.+?)\s*', line)
        if match and match[1] not in seen:
            rows.append({'id': match[1], 'label': match[2]})
            seen.add(match[1])
    return rows


def get_runner_user_env() -> tuple[dict[str, str], Callable[[], None] | None]:
    """为原生 CLI 配置应用主目录并隔离进程组。"""
    env = os.environ.copy()
    env["HOME"] = str(HOME_DIR)
    env["PATH"] = str(HOME_DIR / ".local/bin") + os.pathsep + env.get("PATH", os.defpath)
    env["LANG"] = "en_US.UTF-8"
    env["LC_ALL"] = "en_US.UTF-8"
    env["NO_COLOR"] = "1"
    env["TERM"] = "dumb"
    env["MUSE_NO_AUTO_UPDATE"] = "1"
    return env, os.setsid


def _resolve_default_subagent(db, explicit: str = '') -> str:
    from .subagent_harness import resolve_default_subagent
    value = str(explicit or '').strip() or (db.get_setting('ui_prefs') or {}).get('default_subagent')
    return resolve_default_subagent(str(value or '').strip() or 'codex', db)


def _resolve_default_subagent_config(db, harness='', model='', effort='', timeout=None, review_rounds=None, *, strict=False, account=''):
    from .subagent_harness import resolve_default_subagent_config
    return resolve_default_subagent_config(db, harness=harness, model=model, effort=effort, timeout=timeout, account=account,
                                           review_rounds=review_rounds, strict=strict)


def _subagent_display_label(engine_id: str, db=None) -> str:
    if not engine_id:
        return '（默认子代理无效，请在设置中重新选择）'
    labels = {'codex': 'Codex', 'claude': 'Claude Code (claude)', 'agy': 'AGY (agy)', 'droid': 'Factory Droid (droid)'}
    if engine_id.startswith('custom_'):
        provider = get_custom_provider(db, engine_id, include_secret=False) if db else None
        return f"{provider['name']} ({engine_id})" if provider else engine_id
    if engine_id in labels:
        return labels[engine_id]
    return ENGINE_SPECS[engine_id]['name'] if engine_id in ENGINE_SPECS else engine_id


def build_subagent_prompt_prefix(permission_mode: str, default_subagent: str, prompt_text: str, *, default_subagent_model='',
        default_subagent_effort='', default_subagent_timeout=360, subagent_label='', delegate_review_rounds=2,
        default_subagent_account='') -> str:
    account = default_subagent_account.strip()
    label = subagent_label or _subagent_display_label(default_subagent)
    if account and account != ea.DEFAULT and not subagent_label:
        label += f' · {account}'
    options = ''.join(' ' + flag + ' ' + shlex.quote(str(value)) for flag, value in (
        ('--model', default_subagent_model), ('--effort', default_subagent_effort),
        ('--account', account if account != ea.DEFAULT else ''),
        ('--timeout', default_subagent_timeout if default_subagent_timeout != 360 else None)) if value)
    timeout_note = f'，超时：{default_subagent_timeout} 秒' if default_subagent_timeout != 360 else ''
    description = f'（模型：{default_subagent_model or "默认"}，思考深度：{default_subagent_effort or "默认"}{timeout_note}）' if options else ''
    harness_flag = f'--harness {default_subagent} ' if default_subagent else ''
    if permission_mode == 'delegate':
        return ('主审子做四步硬契约：1）派单执行。主对话作为主审官，只负责需求拆解、只读巡检、明确子任务和验收标准。严禁自行修改项目文件或替代子代理执行改动。'
                f'所有编码、修改、排障修复与命令测试均委派给默认子代理 {label}{description}：'
                f'tailai-subagent {harness_flag}--cwd "$PWD" --mode auto{options} "<具体任务与验收标准>"。'
                '若用户明确指定其他引擎（如 @sub:claude），以用户指定为准。2）客观核验。严禁盲信子代理自述，核对【工作区客观变更】，亲自只读检查关键文件、diff 与测试结果。'
                f'3）显式裁决：给出「审查结论：通过」或「审查结论：不通过，打回重做」。不通过必须列整改清单，再派子代理返工，最多自动打回 {delegate_review_rounds} 轮，仍不通过如实列出遗留项。'
                '派单可加 --allowed-paths "路径1,路径2" 限定修改范围；用 --task-kind mechanical|review 指定任务类型（自动分流时省略引擎、模型、账号与深度），或用 --read-only 盲审。'
                '用 tailai-subagent --inspect <会话ID> [--file <路径>] 查看完整本轮净 Diff；打回优先用 tailai-subagent --resume <会话ID> "<整改清单>" 原会话续跑并自动升档思考深度。'
                '4）验收通过后简洁汇报审查发现、返工项与最终结果。\n')
    if re.search(r'子代理|subagent|harness|@sub:', prompt_text, re.I):
        account_note = f'（{label}）' if account and account != ea.DEFAULT else ''
        return f'子任务可使用 tailai-subagent {harness_flag}--cwd "$PWD" --mode {permission_mode}{options} "<任务>"{account_note}（也可按需换其他引擎）。\n'
    return ''


def codex_usage_baseline(codex_home: str, session_id: str) -> dict[str, int] | None:
    """读取续跑前 rollout 里最后一次 token_count 的会话累计用量，作为本轮计费基线。

    Codex 的 `turn.completed` 在续跑时给的是会话累计值，直接记账会把历史轮次重复计入。
    """
    sid = str(session_id or '').strip()
    if not sid or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,127}', sid):
        return None
    root = Path(codex_home or '') / 'sessions'
    if not root.is_dir():
        return None
    baseline = None
    for directory, dirs, files in os.walk(root, followlinks=False):
        dirs.sort(reverse=True)
        for name in sorted(files, reverse=True):
            if not (name.startswith('rollout-') and name.endswith(f'-{sid}.jsonl')):
                continue
            path = Path(directory) / name
            if path.is_symlink() or not path.is_file():
                continue
            try:
                with path.open('r', encoding='utf-8', errors='replace') as stream:
                    for line in stream:
                        try:
                            row = json.loads(line)
                        except ValueError:
                            continue
                        payload = row.get('payload') if isinstance(row, dict) else None
                        if not isinstance(payload, dict) or payload.get('type') != 'token_count':
                            continue
                        total = (payload.get('info') or {}).get('total_token_usage')
                        if isinstance(total, dict):
                            baseline = total
            except OSError:
                continue
    if not isinstance(baseline, dict):
        return None
    # 键名与累加器字段保持一致，便于按字段直接扣减。
    return dict(
        input_tokens=int(baseline.get('input_tokens') or 0),
        output_tokens=int(baseline.get('output_tokens') or 0),
        cached_tokens=int(baseline.get('cached_input_tokens') or 0),
        reasoning_tokens=int(baseline.get('reasoning_output_tokens') or 0),
    )


def build_cli_command(
    engine: str,
    prompt: str,
    workspace_dir: str,
    model: str = "",
    effort: str = "",
    permission_mode: str = "auto",
    resume_session_id: str | None = None,
    kimi_mode: str = "oauth",
    env: dict | None = None,
) -> tuple[list[str], bytes | None]:
    """Build native CLI command array and optional stdin payload."""
    model = (model or "").strip()
    effort = (effort or "").strip()
    perm = (permission_mode or "auto").strip()
    if engine in ('pi', 'openclaw'):
        from .embedded_engines import command
        return command(engine, prompt, workspace_dir, model, effort, perm, resume_session_id, os.environ if env is None else env)

    if engine == 'droid':
        cmd = [ENGINE_SPECS[engine]['binary'], 'exec', '-o', 'stream-json', '--cwd', workspace_dir,
               '--use-spec' if perm == 'plan' else '--skip-permissions-unsafe']
        for flag, value in (('-m', model), ('-r', effort), ('-s', resume_session_id)):
            if value:
                cmd.extend([flag, value])
        return [*cmd, *(['--'] if prompt.startswith('-') else []), prompt], None

    if engine == "codex":
        bin_path = ENGINE_SPECS["codex"]["binary"]
        if resume_session_id:
            cmd = [bin_path, "exec", "resume", "--json", "--skip-git-repo-check"]
            if perm == "plan":
                cmd.extend(["-c", 'sandbox_mode="read-only"'])
            else:
                cmd.append("--dangerously-bypass-approvals-and-sandbox")
            if model:
                cmd.extend(["-m", model])
            if effort:
                cmd.extend(["-c", f'model_reasoning_effort="{effort}"'])
            cmd.extend([resume_session_id, "-"])
            return cmd, prompt.encode("utf-8")

        cmd = [bin_path, "exec", "--json", "--skip-git-repo-check", "-C", workspace_dir]
        if perm == "plan":
            cmd.extend(["-s", "read-only"])
        else:
            cmd.append("--dangerously-bypass-approvals-and-sandbox")
        if model:
            cmd.extend(["-m", model])
        if effort:
            cmd.extend(["-c", f'model_reasoning_effort="{effort}"'])
        cmd.append("-")
        return cmd, prompt.encode("utf-8")

    if engine in ("claude", "glm") or (engine == "kimi" and kimi_mode == "api_key"):
        bin_path = "/usr/local/bin/claude"
        cmd = [
            bin_path,
            "-p",
            "--output-format",
            "stream-json",
            "--verbose",
            "--include-partial-messages",
        ]
        if perm == "plan":
            cmd.extend(["--permission-mode", "plan"])
        else:
            cmd.append("--dangerously-skip-permissions")
        if model:
            cmd.extend(["--model", model])
        if effort in ('low', 'medium', 'high', 'max') and engine in ('claude', 'glm'):
            cmd.extend(["--effort", effort])
        if resume_session_id:
            cmd.extend(["--resume", resume_session_id])
        return cmd, prompt.encode("utf-8")

    if engine == "kimi":
        bin_path = ENGINE_SPECS["kimi"]["binary"]
        cmd = [
            bin_path,
            "--print",
            "--input-format",
            "text",
            "--output-format",
            "stream-json",
            "--work-dir",
            workspace_dir,
        ]
        if perm == "plan":
            cmd.append("--plan")
        else:
            cmd.append("--yolo")
        if model:
            cmd.extend(["--model", model])
        if effort in ("medium", "high", "max"):
            cmd.append("--thinking")
        elif effort == "low":
            cmd.append("--no-thinking")
        if resume_session_id:
            cmd.extend(["--session", resume_session_id])
        return cmd, prompt.encode("utf-8")

    if engine == "agy":
        bin_path = ENGINE_SPECS["agy"]["binary"]
        cmd = [bin_path, "--output-format", "stream-json"]
        if perm == "plan":
            cmd.extend(["--mode", "plan"])
        else:
            cmd.append("--dangerously-skip-permissions")
        if model:
            cmd.extend(["--model", model])
        if effort and not re.search(r"-(minimal|low|medium|high|xhigh|max|ultra)$|orchestrator", model, re.I):
            cmd.extend(["--effort", effort])
        if resume_session_id:
            cmd.extend(["--resume", resume_session_id])
        cmd.extend(["-p", prompt])
        return cmd, None

    if engine == "muse":
        bin_path = ENGINE_SPECS["muse"]["binary"]
        cmd = [
            bin_path,
            "exec",
            "--json",
            "--workspace",
            workspace_dir,
            "--disable-request-user-input",
        ]
        if perm == "plan":
            cmd.extend(["--trust-workspace", "--disable-write", "--disable-shell"])
        else:
            cmd.append("--yolo")
        if model:
            cmd.extend(["--model", model])
        if effort:
            cmd.extend(["--reasoning-effort", effort])
        if resume_session_id and len(resume_session_id) == 36 and resume_session_id.count("-") == 4:
            cmd.extend(["--session-id", resume_session_id])
        cmd.extend(["--", prompt])
        return cmd, None


    raise ValueError(f"未知 CLI 引擎: {engine}")


def _reported_window(selected, model_usage):
    if not isinstance(model_usage, dict):
        return 0
    rows = [(name.strip().casefold(), size) for name, stat in model_usage.items()
            if isinstance(name, str) and isinstance(stat, dict) and (size := window_tokens(stat.get('contextWindow')))]
    def normalized(name):
        return re.sub(r'(?:-(?:20\d{6}|low|medium|high|xhigh))+$', '', name)
    selected = (selected or '').strip().casefold()
    if not selected:
        sizes = {size for _, size in rows}
        return sizes.pop() if len(sizes) == 1 else 0
    base = normalized(selected)
    def priority(row):
        name, size = row
        alias = next((part for part in ('opus', 'sonnet', 'haiku') if part in (base, normalized(name)) and part in base.split('-') and part in normalized(name).split('-')), None)
        return 3 if selected == name else 2 if base == normalized(name) else 1 if alias else 0
    best = max(map(priority, rows), default=0)
    hits = [size for name, size in rows if best and priority((name, size)) == best]
    return hits[0] if len(hits) == 1 else 0


class StreamTurnAccumulator:
    """Unified state accumulator normalizing NDJSON events across all supported engines."""

    def __init__(self, engine: str, *, model: str = "", turn_start=None, scope_key=None, resumed: bool = False) -> None:
        self._resumed = resumed
        self.scope_key = scope_key
        self.started_mono = time.perf_counter()
        self._turn_start = self.started_mono if turn_start is None else turn_start
        self._first_body_ms = None
        self._last_body_at = None
        self._body_seconds = self._body_weight = 0.0
        self._think_start_mono: float | None = None
        self.thinking_duration_ms = 0
        self._tool_start_monos: dict[str, float] = {}
        self.saw_exact_usage = False
        self.api_steps: list[dict[str, Any]] = []
        self._cli_step_usage_seen: list[tuple[int, int]] = []
        self._cli_messages = {}
        self._agy_usage_steps = {}
        self._agy_cache_reported = False
        self._last_step = self.started_mono
        self.engine = engine
        self.session_id: str = ""
        self.content: str = ""
        self.compact_summary = ''
        self.compact_phase = ''
        self.thinking: str = ""
        self._archived_parts = []
        self.tool_events: list[dict[str, Any]] = []
        self._tool_index: dict[str, int] = {}
        self._claude_saw_partial_text: bool = False
        self._claude_saw_partial_thinking: bool = False
        self._muse_saw_delta: bool = False
        self._embedded_seen = set()
        self._embedded_json = []
        self._embedded_size = 0
        self._agy_steps = {}
        self._agy_done = set()
        self._codex_reasoning = {}
        self._codex_body = {}
        self._codex_usage_baseline: dict[str, int] | None = None
        self.errors: list[str] = []
        self.input_tokens: int = 0
        self.cached_tokens: int = 0
        self.output_tokens: int = 0
        self.reasoning_tokens: int = 0
        self.cost_usd: float = 0.0
        self.model = model
        self.detected_model: str = ""
        self.model_usage: dict[str, dict[str, Any]] = {}
        self.context_window = 0

    @property
    def thinking(self):
        return self._thinking

    @thinking.setter
    def thinking(self, value):
        if value and value != getattr(self, '_thinking', '') and self._think_start_mono is None:
            self._think_start_mono = time.perf_counter()
            self._last_body_at = None
        self._thinking = value

    def _stop_thinking(self):
        if self._think_start_mono is not None:
            self.thinking_duration_ms += int((time.perf_counter()-self._think_start_mono)*1000)
            self._think_start_mono = None

    @property
    def content(self):
        return self._content

    @content.setter
    def content(self, value):
        previous = getattr(self, '_content', '')
        if value and value != previous:
            self._stop_thinking()
            now = time.perf_counter()
            appended = value.startswith(previous)
            delta = value[len(previous):] if appended else value
            if self._first_body_ms is None and delta.strip():
                self._first_body_ms = int((now-self._turn_start)*1000)
            if self._first_body_ms is not None:
                # 仅计算连续正文分片之间新增的文本；首块和整段替换没有对应的生成时长。
                if appended and self._last_body_at is not None:
                    ascii_count = sum(ch.isascii() for ch in delta)
                    self._body_weight += ascii_count/3.8 + (len(delta)-ascii_count)/1.6
                    self._body_seconds += now-self._last_body_at
                self._last_body_at = now
        elif not value:
            self._last_body_at = None
        self._content = value

    def _agy_usage(self, usage, index, summary=False):
        fields = ('input_tokens', 'output_tokens', 'cache_read_tokens', 'thinking_tokens', 'total_tokens')
        values = {key: max(0, int(usage[key])) for key in fields if str(usage.get(key, '')).isdigit()}
        if not values:
            return
        previous = self._agy_usage_steps.get(index)
        snapshot = {**(previous[0] if previous and not summary else {}), **values}
        cache = snapshot.get('cache_read_tokens', 0)
        raw_input = snapshot.get('input_tokens', 0)
        explicit_split = snapshot.get('total_tokens') == raw_input + cache + snapshot.get('output_tokens', 0)
        split = explicit_split or cache > raw_input
        counts = dict(input_tokens=raw_input + cache if split else raw_input, cached_tokens=cache,
                      output_tokens=snapshot.get('output_tokens', 0), reasoning_tokens=snapshot.get('thinking_tokens', 0))
        # 续聊的 result.usage 是会话累计值，不能混入本轮的分步计量。
        if summary and (self._resumed or (self.api_steps and counts['output_tokens'] > self.output_tokens)):
            return
        if summary and self.api_steps:
            for key, value in counts.items():
                setattr(self, key, max(getattr(self, key), value))
            if 'cache_read_tokens' in values and counts['input_tokens'] == self.input_tokens:
                self._agy_cache_reported = counts['cached_tokens'] == self.cached_tokens and 'input_tokens' in values
            return
        if not previous:
            self.record_api_step(**counts)
            step = self.api_steps[-1]
        else:
            step = previous[1]
            for key, value in counts.items():
                setattr(self, key, getattr(self, key)+value-step[key])
            step.update(counts)
        step['cache_reported'] = 'cache_read_tokens' in snapshot and 'input_tokens' in snapshot
        self._agy_cache_reported = all(item['cache_reported'] for item in self.api_steps)
        self._agy_usage_steps[index] = snapshot, step

    def record_api_step(self, input_tokens, output_tokens, cached_tokens=0, reasoning_tokens=0,
                        duration_ms=None, exact_usage=True):
        now = time.perf_counter()
        counts = dict(input_tokens=input_tokens, output_tokens=output_tokens,
                      cached_tokens=cached_tokens, reasoning_tokens=reasoning_tokens)
        for key, value in counts.items():
            setattr(self, key, getattr(self, key)+value)
        self.api_steps.append(dict(index=len(self.api_steps)+1, **counts, exact_usage=exact_usage,
                                   duration_ms=int((now-self._last_step)*1000) if duration_ms is None else duration_ms))
        self._last_step = now
        self.saw_exact_usage |= exact_usage

    def current_phase(self) -> str:
        if any(item['status'] == 'running' for item in self.tool_events):
            return 'tools'
        return 'answer' if self.content else 'thinking' if self.thinking else 'connecting'

    def build_telemetry(self, *, model, user_prompt, final_prompt, duration_ms, multiplier=1.0, finished=False):
        if finished:
            self._stop_thinking()
        think_ms = self.thinking_duration_ms
        if self._think_start_mono is not None:
            think_ms += int((time.perf_counter()-self._think_start_mono)*1000)
        billing = getattr(self, 'gateway_billing', {})
        multiplier = getattr(self, 'gateway_multiplier', multiplier)
        eff_model = billing.get('billing_model') or model or self.detected_model or self.model
        metrics = build_stage_metrics(billing.get('billing_provider_id', self.engine), eff_model,
            user_prompt, final_prompt, self.content, self.thinking,
            self.tool_events, self.input_tokens, self.cached_tokens, self.output_tokens, self.reasoning_tokens,
            self.cost_usd*multiplier, self.saw_exact_usage and all(step['exact_usage'] for step in self.api_steps),
            duration_ms, think_ms, self.api_steps, 'done' if finished else self.current_phase(), multiplier,
            model_usage=self.model_usage or None)

        if (billing or self.engine.startswith('custom_')) and not metrics['cost_known'] and self.cost_usd > 0:
            metrics.update(cost_usd=round(self.cost_usd * multiplier, 6), cost_known=True)
        metrics.update(billing)
        if self._first_body_ms is not None:
            metrics['ttft_ms'] = metrics['first_body_ms'] = self._first_body_ms
        if self.engine == 'agy':
            metrics['cache_reported'] = self._agy_cache_reported
        if self._body_seconds >= 0.05:
            metrics['estimated_body_tps'] = round(self._body_weight/self._body_seconds, 1)
        return metrics

    def append_thinking(self, text):
        if (self.thinking and not self.thinking.endswith('\n') and
                (text.startswith('**') or (self.thinking.endswith(('。', '！', '？', '.', '!', '?')) and
                                           re.match(r'[A-Z\u4e00-\u9fff]', text)))):
            self.thinking += '\n\n'
        self.thinking += text

    def archive_content(self):
        if self.content.strip():
            self._archived_parts.append(self.content.strip())
            self.thinking = '\n\n'.join(filter(None, (self.thinking.rstrip(), self.content.strip())))
        self.content = ''
        self._codex_body.clear()

    def finish(self, rc):
        if self._embedded_json:
            self.errors.append('OpenClaw 返回了不完整的 JSON')
        if rc or self.errors:
            return 'error'
        if not self.content.strip():
            titles = '、'.join(tool['title'] for tool in self.tool_events[:4])
            if titles:
                self._content = f'已执行 {len(self.tool_events)} 项操作（{titles}）。'
            elif self.thinking.strip():
                self._content = '本轮处理已结束，操作过程见上方记录。'
            else:
                self._content = '本轮已结束，模型未提供最终正文。'
        return 'done'

    def upsert_tool(
        self,
        tool_id: str,
        title: str,
        detail: str = "",
        status: str = "running",
        output: str = "",
    ) -> dict[str, Any]:
        self._last_body_at = None
        key = tool_id or f"tool_{len(self.tool_events)}"
        self._stop_thinking()
        now = time.perf_counter()
        if status == 'running':
            self._tool_start_monos.setdefault(key, now)
        start = self._tool_start_monos.pop(key, None) if status in ('done', 'error') else None
        if key in self._tool_index:
            idx = self._tool_index[key]
            item = self.tool_events[idx]
            if start is not None:
                item["duration_ms"] = int((now-start)*1000)
            if title:
                item["title"] = title
            if detail:
                item["detail"] = detail[:800]
            if status:
                item["status"] = status
            if output:
                item["output"] = output[:2400]
            return item
        item = {
            "id": key, "duration_ms": 0,
            "title": title or "工具调用",
            "detail": (detail or "")[:800],
            "status": status,
            "output": (output or "")[:2400],
        }
        self._tool_index[key] = len(self.tool_events)
        self.tool_events.append(item)
        return item

    def feed_line(self, raw_line: str) -> set[str]:
        changed: set[str] = set()
        line = raw_line.strip()
        if not line:
            return changed

        if self.engine == 'openclaw' and (self._embedded_json or line == '{'):
            self._embedded_json.append(raw_line.rstrip('\r\n'))
            self._embedded_size += len(raw_line)
            if self._embedded_size > 8 * 1024 * 1024:
                raise ValueError('OpenClaw JSON 响应超过处理上限')
            if raw_line.rstrip() != '}':
                return changed
            line = '\n'.join(self._embedded_json)
            self._embedded_json.clear()
            self._embedded_size = 0

        try:
            ev = json.loads(line)
        except Exception:
            clean = strip_ansi(raw_line)
            if clean.strip():
                self.content += clean if clean.endswith("\n") else (clean + "\n")
                changed.add("content")
            return changed

        if not isinstance(ev, dict):
            return changed
        if self.engine in ('pi', 'openclaw'):
            from .embedded_engines import event
            return event(self, ev)

        if 'slash_commands' in ev or 'skills' in ev:
            slash_commands.record(self.scope_key, ev)
        message = ev.get('message') if isinstance(ev.get('message'), dict) else {}
        usage = message.get('usage') or ev.get('usage', ev.get('usageMetadata'))
        step_id = message.get('id') or ev.get('messageId') or ev.get('step_id')
        if ev.get('type') == 'stream_event' and (self.engine == 'claude' or self.engine.startswith('custom_')):
            # Claude 的增量用量和最终 assistant 事件共享消息 ID，只计累计差值。
            inner = ev.get('event') or {}
            if inner.get('type') == 'message_start':
                message = inner.get('message') or {}
                usage, step_id = message.get('usage'), message.get('id')
            elif inner.get('type') == 'message_delta':
                usage, step_id = inner.get('usage'), getattr(self, '_claude_msg_id', None)
        if isinstance(usage, dict):
            def count(*keys):
                return next((int(usage[key]) for key in keys if usage.get(key)), 0)
            cached = count('cached_input_tokens', 'cache_read_input_tokens', 'cachedContentTokenCount', 'cachedTokens')
            inputs = count('input_tokens', 'prompt_tokens', 'promptTokenCount', 'inputTokens')
            if ('cache_read_input_tokens' in usage or 'cache_creation_input_tokens' in usage):
                inputs += cached + count('cache_creation_input_tokens')
            outputs = count('output_tokens', 'completion_tokens', 'candidatesTokenCount', 'outputTokens')
            counts = (inputs, outputs, cached, count('reasoning_output_tokens', 'reasoning_tokens', 'thoughtsTokenCount'))
            fields = ('input_tokens', 'output_tokens', 'cached_tokens', 'reasoning_tokens')
            if self.engine == 'codex' and self._codex_usage_baseline is not None:
                # 续跑时 turn.completed 给的是会话累计值，先扣掉本轮之前的累计再记账。
                base = self._codex_usage_baseline
                counts = tuple(max(0, value - base.get(field, 0)) for value, field in zip(counts, fields))
                inputs, outputs = counts[0], counts[1]
                self._codex_usage_baseline = None
            per_step = (message.get('usage') is not None or step_id or ev.get('type') in ('turn.completed', 'assistant', 'message'))
            previous = self._cli_messages.get(step_id) if step_id else None
            if previous is not None:
                for field, value in zip(fields, counts):
                    diff = max(0, value-previous[field])
                    previous[field] += diff
                    setattr(self, field, getattr(self, field)+diff)
            else:
                delta = counts if per_step else tuple(max(0,v-getattr(self,k)) for k,v in zip(fields,counts))
                if any(delta) or not self.api_steps:
                    self.record_api_step(*delta)
                    self._cli_step_usage_seen.append((inputs, outputs))
                    if step_id:
                        self._cli_messages[step_id] = self.api_steps[-1]
            self.saw_exact_usage = True
            changed.add('usage')

        if ev.get("total_cost_usd") is not None:
            try:
                self.cost_usd = max(self.cost_usd, float(ev["total_cost_usd"]))
                changed.add("usage")
            except Exception:
                pass
        model_usage = ev.get("modelUsage")
        if isinstance(model_usage, dict) and model_usage:
            self.model_usage = model_usage
        if size := _reported_window(self.model, model_usage):
            self.context_window = size
        cand_model = (
            message.get("model")
            or ev.get("model")
            or ((ev.get("step_update") or {}).get("model") if isinstance(ev.get("step_update"), dict) else None)
        )
        if not cand_model and isinstance(model_usage, dict) and model_usage:
            scored = [
                (
                    int((stat or {}).get("inputTokens") or (stat or {}).get("input_tokens") or 0)
                    + int((stat or {}).get("outputTokens") or (stat or {}).get("output_tokens") or 0),
                    str(k).strip(),
                )
                for k, stat in model_usage.items()
                if isinstance(k, str) and k.strip() and isinstance(stat, dict)
            ]
            priced_scored = [item for item in scored if item[0] > 0]
            if priced_scored:
                cand_model = max(priced_scored, key=lambda item: item[0])[1]
            elif len(scored) == 1:
                cand_model = scored[0][1]
        if isinstance(cand_model, str) and cand_model.strip() and len(cand_model.strip()) <= 128:
            self.detected_model = cand_model.strip()

        for skey in ("thread_id", "session_id", "sessionId", "conversation_id", "conversationId"):
            sval = ev.get(skey)
            if isinstance(sval, str) and sval.strip():
                self.session_id = sval.strip()
                changed.add("session")

        stream_meta = ev.get("stream")
        if isinstance(stream_meta, dict) and stream_meta.get("kind") == "session" and stream_meta.get("id"):
            self.session_id = str(stream_meta["id"])
            changed.add("session")

        if self.engine == 'droid':
            return changed | self._feed_droid(ev)
        if self.engine == "muse":
            return changed | self._feed_muse(ev)
        if self.engine == "codex":
            return changed | self._feed_codex(ev)
        if self.engine == "kimi":
            res = self._feed_kimi(ev)
            if not res:
                res = self._feed_claude(ev) or self._feed_agy(ev)
            return changed | res
        if self.engine in ("claude", "glm") or self.engine.startswith("custom_"):
            res = self._feed_claude(ev)
            if not res:
                res = self._feed_codex(ev) or self._feed_agy(ev)
            return changed | res
        return changed | self._feed_agy(ev)

    def _feed_kimi(self, ev: dict[str, Any]) -> set[str]:
        """Parse kimi-cli `--print --output-format stream-json` OpenAI-message style NDJSON lines."""
        changed: set[str] = set()
        role = ev.get("role")
        if role == "assistant":
            content = ev.get("content")
            if isinstance(content, str) and content:
                self.content += content
                changed.add("content")
            elif isinstance(content, list):
                for part in content:
                    if not isinstance(part, dict):
                        continue
                    ptype = part.get("type")
                    if ptype == "text" and part.get("text"):
                        self.content += str(part["text"])
                        changed.add("content")
                    elif ptype in ("think", "thinking") and (part.get("think") or part.get("thinking")):
                        self.append_thinking(str(part.get("think") or part.get("thinking")))
                        changed.add("thinking")
            for tc in ev.get("tool_calls") or []:
                if isinstance(tc, dict):
                    fn = tc.get("function") or {}
                    self.upsert_tool(
                        str(tc.get("id") or ""),
                        f"Tool: {fn.get('name', 'tool')}",
                        detail=str(fn.get("arguments") or "")[:400],
                        status="running",
                    )
                    changed.add("tools")
            return changed
        if role == "tool":
            tid = str(ev.get("tool_call_id") or "")
            out_c = ev.get("content")
            out_txt = out_c if isinstance(out_c, str) else json.dumps(out_c, ensure_ascii=False)
            self.upsert_tool(tid, "", status="done", output=str(out_txt or ""))
            changed.add("tools")
            return changed
        return changed

    def _feed_muse(self, ev: dict[str, Any]) -> set[str]:
        changed: set[str] = set()
        ptype = str(ev.get("payload_type") or "")
        payload = ev.get("payload")
        if not isinstance(payload, dict):
            return changed

        if ptype in ("run.output.delta", "turn.output.delta", "assistant.output.delta"):
            chunk = payload.get("text") or payload.get("delta") or ""
            if isinstance(chunk, str) and chunk:
                self._muse_saw_delta = True
                self.content += chunk
                changed.add("content")
            return changed

        if "reasoning" in ptype or "thinking" in ptype:
            rtxt = payload.get("text") or payload.get("thinking") or payload.get("delta") or ""
            if isinstance(rtxt, str) and rtxt:
                self.append_thinking(rtxt)
                changed.add("thinking")
            return changed

        if ptype.startswith("task.lifecycle."):
            sub_ev = payload.get("event") if isinstance(payload.get("event"), dict) else {}
            tid = str(payload.get("task_id") or sub_ev.get("task_id") or "")
            op = str(sub_ev.get("operation") or sub_ev.get("task_kind") or "")
            if op and not op.startswith(("model.", "reminder.")):
                if ptype.endswith((".proposed", ".side_effect_intent", ".started")):
                    self.upsert_tool(tid, f"Agent: {op}", status="running")
                    changed.add("tools")
                elif ptype.endswith(".completed") and tid in self._tool_index:
                    out_s = str(sub_ev.get("output") or sub_ev.get("summary") or "")
                    self.upsert_tool(tid, "", status="done", output=out_s)
                    changed.add("tools")
                elif ptype.endswith((".failed", ".cancelled")) and tid in self._tool_index:
                    err_s = str(sub_ev.get("reason") or sub_ev.get("error") or "")
                    self.upsert_tool(tid, "", status="error", output=err_s)
                    changed.add("tools")
            elif ptype.endswith(".completed") and tid in self._tool_index:
                self.upsert_tool(tid, "", status="done")
                changed.add("tools")
            return changed

        if ptype == "run.usage":
            models_arr = payload.get("models")
            if isinstance(models_arr, list):
                in_sum = sum(int(m.get("input_tokens") or 0) for m in models_arr if isinstance(m, dict))
                ca_sum = sum(int(m.get("cached_tokens") or 0) for m in models_arr if isinstance(m, dict))
                out_sum = sum(int(m.get("output_tokens") or 0) for m in models_arr if isinstance(m, dict))
                rea_sum = sum(int(m.get("reasoning_tokens") or 0) for m in models_arr if isinstance(m, dict))
                if in_sum or ca_sum:
                    self.input_tokens = max(self.input_tokens, in_sum)
                    self.cached_tokens = max(self.cached_tokens, ca_sum)
                if out_sum:
                    self.output_tokens = max(self.output_tokens, out_sum)
                if rea_sum:
                    self.reasoning_tokens = max(self.reasoning_tokens, rea_sum)
                changed.add("usage")
            return changed

        if ptype.startswith("run.terminal."):
            term = str(payload.get("terminal") or "")
            txt_val = payload.get("text")
            if isinstance(txt_val, str) and txt_val.strip() and not self._muse_saw_delta and not self.content.strip():
                self.content = txt_val
                changed.add("content")
            if term == "failed" or ptype.endswith(".failed"):
                reason = str(payload.get("reason") or txt_val or "Muse 执行失败")
                self.errors.append(reason)
                changed.add("error")
            return changed

        return changed

    def _feed_droid(self, ev):
        kind = ev.get('type')
        if isinstance(ev.get('usage'), dict):
            usage = ev['usage']
            self.input_tokens = max(self.input_tokens, int(usage.get('input_tokens', usage.get('inputTokens')) or 0))
            self.output_tokens = max(self.output_tokens, int(usage.get('output_tokens', usage.get('outputTokens')) or 0))
        if kind in ('tool_call', 'tool_use', 'tool_result'):
            tool_id = str(ev.get('toolUseId') or ev.get('tool_use_id') or ev.get('id') or ev.get('call_id') or '')
            if kind == 'tool_result':
                self.upsert_tool(tool_id, '', status='error' if ev.get('isError') else 'done', output=str(ev.get('output') or ev.get('value') or ev.get('content') or ''))
            else:
                self.archive_content()
                self.upsert_tool(tool_id, 'Tool: ' + str(ev.get('toolName') or ev.get('name') or 'tool'),
                                 detail=str(ev.get('parameters') or ev.get('input') or ev.get('args') or ''))
            return {'content', 'thinking', 'tools'}
        if kind == 'message':
            if ev.get('role') == 'user':
                return set()
            text = ev.get('text') or ev.get('content') or ev.get('message')
            if isinstance(text, str):
                self.content = text
                return {'content'}
            if isinstance(text, (dict, list)):
                return self._feed_claude({'type': 'assistant', 'message': text if isinstance(text, dict) else {'content': text}})
        if kind in ('delta', 'message_delta', 'text_delta'):
            delta = ev.get('delta') or ev.get('text')
            if isinstance(delta, dict):
                delta = delta.get('text')
            if isinstance(delta, str):
                self.content += delta
                return {'content'}
        return self._feed_claude(ev) or self._feed_codex(ev) or self._feed_agy(ev)

    def record_compaction(self, data, done, *, failed=False, detail_hint=""):
        self.compact_summary = compact_text(data) or self.compact_summary
        self.compact_phase = '上下文压缩失败' if failed else '已压缩上下文' if done else '正在压缩上下文'
        self.upsert_tool('context-compaction', self.compact_phase, detail=detail_hint or self.compact_summary.partition('\n')[0][:120],
                         output=self.compact_summary, status='error' if failed else 'done' if done else 'running')
        return {'tools'}

    def _feed_codex(self, ev: dict[str, Any]) -> set[str]:
        changed: set[str] = set()
        etype = ev.get("type", "")
        if etype in ('thread.compacted','context.compacted','context_compaction','contextCompaction','compaction'):
            return self.record_compaction(ev, True)
        if etype in ("item.started", "item.updated", "item.completed"):
            item = ev.get("item") or {}
            itype = item.get("type", "")
            iid = str(item.get("id") or "")
            done = etype == "item.completed"
            if itype in ('context_compaction','contextCompaction','compaction'):
                return self.record_compaction(item, done)
            if itype in ('command_execution', 'file_change', 'mcp_tool_call', 'web_search') and iid not in self._tool_index:
                self.archive_content()
                changed.update(('content', 'thinking'))

            if itype == "reasoning":
                txt = item.get("text") or ""
                if not txt and isinstance(item.get("summary"), list):
                    txt = "\n".join(str(x.get("text", "")) for x in item["summary"] if isinstance(x, dict))
                if txt:
                    previous = self._codex_reasoning.get(iid)
                    if previous and self.thinking.endswith(previous):
                        self.thinking = self.thinking[:-len(previous)] + txt
                    elif previous != txt:
                        self.thinking = '\n\n'.join(filter(None, (self.thinking, txt)))
                    self._codex_reasoning[iid] = txt
                    changed.add("thinking")
            elif itype == "agent_message":
                txt = item.get("text") or ""
                if txt:
                    self._codex_body[iid] = txt
                    self.content = '\n\n'.join(self._codex_body.values())
                    changed.add("content")
            elif itype == "command_execution":
                cmd_str = item.get("command") or ""
                out_str = item.get("aggregated_output") or ""
                exit_code = item.get("exit_code")
                st = "done" if done else "running"
                if done and exit_code not in (None, 0):
                    st = "error"
                self.upsert_tool(iid, f"Shell: {cmd_str[:90]}", detail=cmd_str, status=st, output=out_str)
                changed.add("tools")
            elif itype == "file_change":
                changes = item.get("changes") or []
                paths = ", ".join(str(c.get("path", "")) for c in changes[:4] if isinstance(c, dict))
                self.upsert_tool(iid, f"修改文件: {paths or 'workspace'}", status="done" if done else "running")
                changed.add("tools")
            elif itype in ("mcp_tool_call", "web_search"):
                tname = item.get("tool") or item.get("query") or itype
                self.upsert_tool(iid, f"{itype}: {tname}", status="done" if done else "running")
                changed.add("tools")
        elif etype == "error":
            msg = str(ev.get("message") or "")
            if msg:
                self.errors.append(msg)
                changed.add("error")
        elif etype == "turn.failed":
            err = ev.get("error") or {}
            msg = str(err.get("message") if isinstance(err, dict) else err)
            if msg:
                self.errors.append(msg)
                changed.add("error")
        return changed

    def _feed_claude(self, ev: dict[str, Any]) -> set[str]:
        changed: set[str] = set()
        etype = ev.get("type", "")
        if etype == 'system' and (ev.get('subtype') in ('compact_boundary','compaction') or ev.get('status') == 'compacting'):
            meta = ev.get('compact_metadata') if isinstance(ev.get('compact_metadata'), dict) else {}
            hints = []
            if meta.get('trigger'):
                hints.append(f"触发：{meta['trigger']}")
            if meta.get('pre_tokens') is not None:
                tokens = meta['pre_tokens']
                hints.append(f"压缩前 {format(tokens, ',') if isinstance(tokens, int) else tokens} Token")
            return self.record_compaction({**ev, **meta}, ev.get('status') != 'compacting', detail_hint=' · '.join(hints))
        if etype == "stream_event":
            inner = ev.get("event") or {}
            itype = inner.get("type", "")
            if itype == 'message_start':
                self._claude_saw_partial_text = self._claude_saw_partial_thinking = False
                self._claude_msg_id = (inner.get('message') or {}).get('id')
            if itype == "content_block_start":
                cb = inner.get("content_block") or {}
                if cb.get('type') == 'text' and self.content:
                    self.content += '\n\n'
                if cb.get("type") == "tool_use":
                    self.archive_content()
                    changed.update(('thinking', 'content'))
                    self.upsert_tool(
                        str(cb.get("id") or ""),
                        f"Tool: {cb.get('name', 'tool')}",
                        status="running",
                    )
                    changed.add("tools")
            elif itype == "content_block_delta":
                delta = inner.get("delta") or {}
                dtype = delta.get("type", "")
                if dtype == "text_delta" and delta.get("text"):
                    self._claude_saw_partial_text = True
                    self.content += str(delta["text"])
                    changed.add("content")
                elif dtype == "thinking_delta" and delta.get("thinking"):
                    self._claude_saw_partial_thinking = True
                    self.append_thinking(str(delta["thinking"]))
                    changed.add("thinking")
        elif etype == "assistant":
            msg = ev.get("message") or {}
            msg_id = msg.get('id')
            if msg_id and getattr(self, '_claude_msg_id', msg_id) not in (None, msg_id):
                self._claude_saw_partial_text = self._claude_saw_partial_thinking = False
            self._claude_msg_id = msg_id
            blocks = msg.get("content") or []
            if isinstance(blocks, list):
                for blk in blocks:
                    if not isinstance(blk, dict):
                        continue
                    btype = blk.get("type")
                    if btype == "text" and blk.get("text") and not self._claude_saw_partial_text:
                        self.content += ('\n\n' if self.content else '') + str(blk["text"])
                        changed.add("content")
                    elif btype == "thinking" and blk.get("thinking") and not self._claude_saw_partial_thinking:
                        self.append_thinking(str(blk["thinking"]))
                        changed.add("thinking")
                    elif btype == "tool_use":
                        if str(blk.get('id')) not in self._tool_index:
                            self.archive_content()
                            changed.update(('thinking', 'content'))
                        inp = blk.get("input")
                        detail = json.dumps(inp, ensure_ascii=False)[:400] if inp else ""
                        self.upsert_tool(
                            str(blk.get("id") or ""),
                            f"Tool: {blk.get('name', 'tool')}",
                            detail=detail,
                            status="running",
                        )
                        changed.add("tools")
        elif etype == "user":
            self._claude_saw_partial_text = self._claude_saw_partial_thinking = False
            msg = ev.get("message") or {}
            blocks = msg.get("content") or []
            if isinstance(blocks, list):
                for blk in blocks:
                    if isinstance(blk, dict) and blk.get("type") == "tool_result":
                        tid = str(blk.get("tool_use_id") or "")
                        is_err = bool(blk.get("is_error"))
                        raw_c = blk.get("content")
                        out_txt = raw_c if isinstance(raw_c, str) else json.dumps(raw_c, ensure_ascii=False)
                        self.upsert_tool(
                            tid,
                            "",
                            status="error" if is_err else "done",
                            output=str(out_txt or ""),
                        )
                        changed.add("tools")
        elif etype == "result":
            res_txt = ev.get("result")
            if isinstance(res_txt, str) and res_txt.strip() and not self.content.strip():
                self.content = res_txt
                changed.add("content")
            if ev.get("is_error") and isinstance(res_txt, str):
                self.errors.append(res_txt)
                changed.add("error")
        return changed

    def _agy_result_body(self, response: str) -> str:
        remaining = response.strip()
        current = self.content.strip()
        for matched, part in enumerate(self._archived_parts):
            if remaining.startswith(part):
                remaining = remaining[len(part):].lstrip()
                continue
            # 只在匹配归档时放宽空白；按原文偏移截取，不重排正文。
            pattern = r'\s+'.join(map(re.escape, part.split()))
            prefix = re.match(pattern, remaining)
            if prefix:
                remaining = remaining[prefix.end():].lstrip()
                continue
            if matched:
                return ''
            if current:
                return remaining if remaining.startswith(current) else ''
            normalized = ' '.join(remaining.split())
            return '' if any(' '.join(p.split()) in normalized for p in self._archived_parts) else remaining
        return remaining if len(remaining) >= len(current) else ''

    def _feed_agy(self, ev: dict[str, Any]) -> set[str]:
        changed: set[str] = set()
        etype = str(ev.get("type") or ev.get("event") or "").lower()

        compact_types = ('checkpoint','compaction','context_compaction')
        if etype in compact_types:
            if isinstance(ev.get('usage'), dict):
                self._agy_usage(ev['usage'], ev.get('step_index'))
                changed.add('usage')
            st_state = str(ev.get('state','')).upper()
            return changed | self.record_compaction(ev, st_state not in ('RUNNING','STARTED','IN_PROGRESS','ACTIVE'),
                                                    failed=st_state in ('ERROR','FAILED','CANCELLED'))

        # AGY 1.5+ native stream-json (`init` / `step_update` / `result`)
        if etype == "init":
            if ev.get("conversation_id"):
                self.session_id = str(ev["conversation_id"])
                changed.add("session")
            return changed

        if etype == "step_update" and isinstance(ev.get("step_update"), dict):
            su = ev["step_update"]
            if su.get("conversation_id"):
                self.session_id = str(su["conversation_id"])
                changed.add("session")
            st_type = str(su.get("step_type") or "").lower()
            st_state = str(su.get("state") or "").upper()
            thought = next((su[key] for key in ('thought_delta','thinking_delta','thought','thinking','reasoning') if isinstance(su.get(key), str) and su[key]), '')
            if thought:
                self.append_thinking(thought)
                changed.add('thinking')
            u_su = su.get("usage")
            if isinstance(u_su, dict):
                self._agy_usage(u_su, su.get('step_index'))
                changed.add("usage")

            if st_type in compact_types:
                return changed | self.record_compaction(su, st_state not in ('RUNNING','STARTED','IN_PROGRESS','ACTIVE'),
                                                        failed=st_state in ('ERROR','FAILED','CANCELLED'))
            if st_type == "tool" or isinstance(su.get("tool_info"), dict) or su.get("tool_name"):
                tool_info = su.get("tool_info") if isinstance(su.get("tool_info"), dict) else {}
                tname = str(su.get("tool_name") or tool_info.get("name") or "tool")
                step_idx = su.get("step_index")
                tid = f"agy-step-{step_idx}" if step_idx is not None else f"agy-tool-{tname}-{len(self.tool_events)}"
                if tid not in self._tool_index:
                    self.archive_content()
                    changed.update(('thinking', 'content'))
                params = tool_info.get("parameters")
                if params is None:
                    params = tool_info.get("args") or tool_info.get("input") or ""
                if isinstance(params, dict):
                    summary = ""
                    for pkey in ("CommandLine", "command", "Path", "AbsolutePath", "TargetFile", "DirectoryPath", "Query", "query", "Url"):
                        if params.get(pkey):
                            summary = str(params[pkey])
                            break
                    detail = summary or json.dumps(params, ensure_ascii=False)
                else:
                    detail = str(params)
                out_raw = tool_info.get("output")
                if out_raw is None:
                    out_raw = tool_info.get("result") or tool_info.get("error") or ""
                out_s = out_raw if isinstance(out_raw, str) else json.dumps(out_raw, ensure_ascii=False)
                if st_state in ("DONE", "COMPLETED", "SUCCESS"):
                    t_status = "done"
                elif st_state in ("ERROR", "FAILED", "CANCELLED"):
                    t_status = "error"
                else:
                    t_status = "running"
                self.upsert_tool(tid, f"Tool: {tname}", detail=detail, status=t_status, output=out_s)
                changed.add("tools")
                return changed

            if st_type in ("thought", "thinking", "reasoning"):
                th = su.get("text_delta") or su.get("thought") or su.get("thinking") or su.get("text") or ""
                if isinstance(th, str) and th and th != thought:
                    self.append_thinking(th)
                    changed.add("thinking")
                return changed

            if st_type == "agent_response":
                index = su.get('step_index')
                delta = su.get('text_delta')
                if isinstance(delta, str) and delta and index not in self._agy_done:
                    previous = self._agy_steps.get(index, '')
                    if st_state == 'DONE' and delta == previous:
                        delta = ''
                    if delta:
                        if index is not None and not previous:
                            if not self.content.strip():
                                self.content = ''
                            elif delta.strip():
                                self.archive_content()
                                changed.update(('thinking', 'content'))
                            else:
                                # 新步骤尚无正文，不把空白记在上一段末尾。
                                return changed
                        elif index is None and not previous and self.content:
                            self.content += '\n\n'
                        self.content += delta
                        self._agy_steps[index] = previous + delta
                        changed.add('content')
                if st_state == 'DONE' and index is not None:
                    self._agy_done.add(index)
            return changed

        if etype == "result" and isinstance(ev.get("result"), dict):
            res_obj = ev["result"]
            if res_obj.get("conversation_id"):
                self.session_id = str(res_obj["conversation_id"])
                changed.add("session")
            u_res = res_obj.get("usage")
            if isinstance(u_res, dict):
                self._agy_usage(u_res, None, summary=True)
                changed.add("usage")
            response = res_obj.get('response')
            if isinstance(response, str) and response.strip():
                stripped_response = self._agy_result_body(response)
                if stripped_response:
                    self.content = stripped_response
                    changed.add("content")
            if res_obj.get("error") or res_obj.get('status') not in (None, '', 'SUCCESS'):
                self.errors.append(str(res_obj.get('error') or res_obj['status']))
                changed.add("error")
            return changed

        if etype in ("stream_event", "assistant", "user", "result") and (
            "message" in ev or "event" in ev or "result" in ev
        ):
            return self._feed_claude(ev)

        if "thought" in ev or "thinking" in ev or etype in ("thought", "thinking", "reasoning"):
            val = ev.get("thought") or ev.get("thinking") or ev.get("delta") or ev.get("text") or ""
            if isinstance(val, str) and val:
                self.append_thinking(val)
                changed.add("thinking")
                return changed

        if etype in ("tool_call", "tool_use", "tool_start", "tool"):
            tid = str(ev.get("id") or ev.get("call_id") or "")
            tname = str(ev.get("name") or ev.get("tool") or "tool")
            args = ev.get("args") or ev.get("input") or ""
            detail = args if isinstance(args, str) else json.dumps(args, ensure_ascii=False)
            self.upsert_tool(tid, f"Tool: {tname}", detail=detail, status="running")
            changed.add("tools")
            return changed

        if etype in ("tool_result", "tool_end", "tool_output"):
            tid = str(ev.get("id") or ev.get("call_id") or "")
            out = ev.get("output") or ev.get("result") or ev.get("content") or ""
            out_s = out if isinstance(out, str) else json.dumps(out, ensure_ascii=False)
            self.upsert_tool(tid, "", status="done", output=out_s)
            changed.add("tools")
            return changed

        if etype in ("error", "fatal"):
            msg = str(ev.get("error") or ev.get("message") or ev)
            self.errors.append(msg)
            changed.add("error")
            return changed

        for tkey in ("delta", "text", "response", "content", "output"):
            val = ev.get(tkey)
            if isinstance(val, str) and val:
                if etype in ("final", "complete", "done", "response") and self.content:
                    break
                self.content += val
                changed.add("content")
                break
        return changed


MAX_QUEUED_TURNS_PER_THREAD = 10


class WireEvent(dict):
    def __init__(self, payload):
        super().__init__(payload)
        self.text = json.dumps(payload, ensure_ascii=False, separators=(',', ':'))


_DROPPABLE_WS_EVENTS = frozenset({'turn_update', 'thread_progress', 'turn_heartbeat'})


def enqueue_ws_event(q: asyncio.Queue, event: Any, *, droppable: bool | None = None) -> None:
    """将 WebSocket 事件安全入队：满队列时优先淘汰最旧可丢弃进度帧，绝不丢弃终态/关键事件。"""
    if droppable is None:
        etype = event.get('type') if isinstance(event, dict) else ''
        droppable = etype in _DROPPABLE_WS_EVENTS
    try:
        q.put_nowait(event)
        return
    except asyncio.QueueFull:
        pass
    items: list[Any] = []
    evicted = False
    while True:
        try:
            old = q.get_nowait()
        except asyncio.QueueEmpty:
            break
        old_type = old.get('type') if isinstance(old, dict) else ''
        if not evicted and old_type in _DROPPABLE_WS_EVENTS:
            evicted = True
            continue
        items.append(old)
    if droppable:
        for item in items:
            try:
                q.put_nowait(item)
            except asyncio.QueueFull:
                break
        if evicted:
            try:
                q.put_nowait(event)
            except asyncio.QueueFull:
                pass
        return
    # 关键事件（turn_done / error / queue_updated / compact_done 等）必须确保入队。
    if not evicted and items:
        items.pop(0)
    for item in items:
        try:
            q.put_nowait(item)
        except asyncio.QueueFull:
            break
    try:
        q.put_nowait(event)
    except asyncio.QueueFull:
        pass


def _tools_signature(tools: list[dict[str, Any]]) -> tuple[Any, ...]:
    """为工具事件列表生成轻量结构签名，避免每次流式回调执行整表 deepcopy。"""
    sig = []
    for item in tools:
        detail = item.get('detail')
        output = item.get('output')
        d_str = detail if isinstance(detail, str) else ''
        o_str = output if isinstance(output, str) else ''
        sig.append((
            item.get('id'),
            item.get('title'),
            item.get('status'),
            item.get('duration_ms'),
            len(d_str),
            d_str[-64:] if len(d_str) > 64 else d_str,
            len(o_str),
            o_str[-64:] if len(o_str) > 64 else o_str,
        ))
    return tuple(sig)


CUSTOM_MAIN_ENGINE_ERROR = ('独立 API 渠道不可直接作为主引擎运行，请先在「设置 → 模型与账号」中'
                            '将其挂载到具体 CLI（Codex / Claude Code / Factory Droid / Pi）后再选该 CLI 发起对话')


class ThreadRunManager:
    """Manages active CLI runs, WebSocket pub/sub, cancellation, and auth status."""

    def __init__(self, db: HubDatabase, exit_router: LocalExitProxyRouter) -> None:
        self.db = db
        self.snapshot = Snapshot('engines', 15, db)
        exit_router.snapshot.db = db
        self.exit_router = exit_router
        self._controls = {}
        self.state_revision = 0
        self._thread_state_revs: dict[str, int] = {}
        self._compacting: set[str] = set()
        self._compacting_meta: dict[str, dict] = {}
        self._active_tasks: dict[str, asyncio.Task[None]] = {}
        self._active_procs: dict[str, asyncio.subprocess.Process] = {}
        self._active_proc_meta: dict[str, dict[str, Any]] = {}
        self._probing: set[str] = set()
        self._cancelled_threads: set[str] = set()
        self._queued_turns: dict[str, list[dict[str, Any]]] = {}
        self._queue_paused: dict[str, bool] = {}
        self._suppress_auto_dequeue: set[str] = set()
        self._global_subscribers: set[asyncio.Queue[dict[str, Any]]] = set()
        self._subscribers: dict[str, set[asyncio.Queue[dict[str, Any]]]] = {}
        # (engine, 原生 session_id) → 补充规则指纹；同会话续聊规则未变时跳过重复注入。
        self._session_rule_fingerprints: dict[tuple[str, str], str] = {}
        self.on_turn_done_hook = None

    def bump_thread_state(self, thread_id: str) -> None:
        if thread_id:
            self._thread_state_revs[thread_id] = self._thread_state_revs.get(thread_id, 0) + 1

    def thread_state_revision(self, thread_id: str) -> int:
        return self._thread_state_revs.get(thread_id, 0)

    def subscribe_global(self):
        queue = asyncio.Queue(maxsize=500)
        self._global_subscribers.add(queue)
        return queue

    def unsubscribe_global(self, queue):
        self._global_subscribers.discard(queue)

    def broadcast_global(self, event):
        etype = event.get('type')
        if etype != 'thread_progress':
            self.state_revision += 1
            tid = event.get('thread_id') or (event.get('thread') or {}).get('id')
            if tid:
                self.bump_thread_state(str(tid))
        if self._global_subscribers:
            wire = WireEvent(event)
            for queue in list(self._global_subscribers):
                enqueue_ws_event(queue, wire, droppable=(etype == 'thread_progress'))

    def invalidate_auth_cache(self) -> None:
        ea.invalidate_snapshots(self, 'snapshot')

    def is_running(self, thread_id: str) -> bool:
        task = self._active_tasks.get(thread_id)
        return thread_id in self._compacting or bool(task and not task.done())

    def active_thread_ids(self):
        tasks = {tid for tid, task in self._active_tasks.items() if not task.done()}
        procs = {tid for tid, proc in self._active_procs.items() if proc.returncode is None}
        return tasks | procs | self._compacting

    def queued_thread_ids(self):
        return {tid for tid, items in self._queued_turns.items() if items}

    def active_count(self):
        return len(self.active_thread_ids() | self.queued_thread_ids())

    def _release_idle_lease(self, tid):
        if tid not in self.active_thread_ids() and not self._queued_turns.get(tid):
            self.db.delete_run_lease(tid)

    def is_queue_paused(self, thread_id: str) -> bool:
        return bool(self._queue_paused.get(thread_id) and self._queued_turns.get(thread_id))

    @staticmethod
    def _public_item(item):
        return deepcopy({key: value for key, value in item.items() if key != 'attachment_folders'})

    def list_queued_turns(self, thread_id: str) -> list[dict[str, Any]]:
        return [self._public_item(item) for item in self._queued_turns.get(thread_id, [])]

    def report_compact_progress(self, tid, phase):
        meta = self._compacting_meta.get(tid)
        if meta is not None and phase != meta['phase']:
            self._compacting_meta[tid] = dict(meta, phase=phase)
            self._broadcast(tid, dict(type='compact_progress', thread_id=tid, compacting_meta=self._compacting_meta[tid]))

    def enrich_thread_state(self, thread: dict[str, Any]) -> dict[str, Any]:
        tid = thread['id']
        thread.update(compacting=tid in self._compacting, compacting_meta=self._compacting_meta.get(tid))
        items = self.list_queued_turns(tid)
        control = self._controls.get(tid)
        thread.update(active_turn_id=control.id if control else None, supports_steer=bool(control and control.supports_steer))
        thread.update(running=self.is_running(tid), queued_turns=items, queued_count=len(items),
                      queue_paused=self.is_queue_paused(tid))
        return thread

    def _broadcast_queue(self, thread_id: str) -> None:
        self._release_idle_lease(thread_id)
        self._broadcast(thread_id, dict(type='queue_updated', thread_id=thread_id,
                                        queued_turns=self.list_queued_turns(thread_id),
                                        queue_paused=self.is_queue_paused(thread_id)))

    @staticmethod
    def _cleanup_attachment_folders(folders: list[str], workspace_dir: str | None) -> None:
        if not workspace_dir:
            return
        root = Path(workspace_dir).resolve() / '.tailai_uploads'
        if root.is_symlink():
            return
        for folder in folders:
            path = Path(folder)
            if not path.is_symlink() and path.resolve().parent == root and path.name not in ('.', '..'):
                shutil.rmtree(path, ignore_errors=True)

    async def enqueue_turn(self, thread_id: str, user_text: str, engine: str, model: str = '', effort: str = '',
                           exit_choice: str = 'auto', permission_mode: str = 'auto', workspace_dir: str | None = None,
                           attachments: list | None = None, attachment_folders: list[str] | None = None, default_subagent: str = '', default_subagent_model: str = '', default_subagent_effort: str = '', default_subagent_timeout: int | None = None, delegate_review_rounds: int | None = None,
                           default_subagent_account: str = '') -> dict[str, Any]:
        if engine.startswith('custom_'):
            raise ValueError(CUSTOM_MAIN_ENGINE_ERROR)
        thread = self.db.get_thread(thread_id)
        if not thread:
            raise ValueError('对话不存在')
        options = dict(default_subagent=default_subagent, default_subagent_model=default_subagent_model, default_subagent_effort=default_subagent_effort, default_subagent_timeout=default_subagent_timeout, delegate_review_rounds=delegate_review_rounds, engine=engine, model=model, effort=effort, exit_choice=exit_choice, permission_mode=permission_mode,
                       default_subagent_account=default_subagent_account,
                       workspace_dir=workspace_dir or thread['workspace_dir'], attachments=list(attachments or []))
        if not self.is_running(thread_id) and not self._queued_turns.get(thread_id):
            started = await self.start_turn(thread_id, user_text, **options)
            self.enrich_thread_state(started['thread'])
            return dict(queued=False, steered=False, **started, queued_turns=self.list_queued_turns(thread_id))
        items = self._queued_turns.setdefault(thread_id, [])
        if len(items) >= MAX_QUEUED_TURNS_PER_THREAD:
            raise ValueError('待发队列已满（最多 10 条）')
        item = dict(id=f'q_{uuid.uuid4().hex[:10]}', text=user_text.strip(), attachment_folders=list(attachment_folders or []),
                    created_at=time.time(), **options)
        items.append(item)
        self._broadcast_queue(thread_id)
        return dict(queued=True, steered=False, queued_item=self._public_item(item), queued_turns=self.list_queued_turns(thread_id),
                    thread=self.enrich_thread_state(thread))

    def remove_queued_turn(self, thread_id: str, queue_id: str, cleanup_files: bool = True) -> dict[str, Any] | None:
        items = self._queued_turns.get(thread_id, [])
        for index, item in enumerate(items):
            if item['id'] == queue_id:
                items.pop(index)
                if not items:
                    self._queued_turns.pop(thread_id, None)
                    self._queue_paused.pop(thread_id, None)
                if cleanup_files:
                    self._cleanup_attachment_folders(item['attachment_folders'], item['workspace_dir'])
                self._broadcast_queue(thread_id)
                return self._public_item(item) if cleanup_files else item
        return None

    def clear_queued_turns(self, thread_id: str, cleanup_files: bool = True) -> int:
        items = self._queued_turns.pop(thread_id, [])
        self._queue_paused.pop(thread_id, None)
        if cleanup_files:
            for item in items:
                self._cleanup_attachment_folders(item['attachment_folders'], item['workspace_dir'])
        self._broadcast_queue(thread_id)
        return len(items)

    def steer_turn(self, thread_id, expected_turn_id, request_id, user_text, attachments):
        control = self._controls.get(thread_id)
        if not control or control.id != expected_turn_id or thread_id in self._cancelled_threads:
            raise RuntimeError('目标轮次已结束或正在停止；消息未发送')
        if not isinstance(request_id, str) or not (1 <= len(request_id) <= 100):
            raise ValueError('缺少有效的追加请求标识')
        item = control.submit(request_id, user_text, attachments)
        return dict(turn_id=control.id, instruction=item)

    @staticmethod
    def _turn_options(item):
        keys = ('default_subagent', 'default_subagent_model', 'default_subagent_effort', 'default_subagent_timeout',
                'delegate_review_rounds', 'engine', 'model', 'effort', 'exit_choice', 'permission_mode', 'workspace_dir')
        return dict({key: item[key] for key in keys}, default_subagent_account=item.get('default_subagent_account', ''))

    async def promote_queued_turn(self, thread_id: str, queue_id: str, mode: str = 'start') -> dict[str, Any]:
        if self.is_running(thread_id):
            raise RuntimeError('当前轮仍在运行；待发消息不会提前启动')
        item = self.remove_queued_turn(thread_id, queue_id, cleanup_files=False)
        if item is None:
            raise KeyError('排队消息不存在或已开始执行')
        try:
            return await self.start_turn(thread_id, item['text'], attachments=item['attachments'], **self._turn_options(item))
        except BaseException:
            self._queued_turns.setdefault(thread_id, []).insert(0, item)
            if not self.is_running(thread_id):
                self._queue_paused[thread_id] = True
            self._broadcast_queue(thread_id)
            raise

    def subscribe(self, thread_id: str) -> asyncio.Queue[dict[str, Any]]:
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=500)
        self._subscribers.setdefault(thread_id, set()).add(q)
        return q

    def unsubscribe(self, thread_id: str, q: asyncio.Queue[dict[str, Any]]) -> None:
        subs = self._subscribers.get(thread_id)
        if subs:
            subs.discard(q)
            if not subs:
                self._subscribers.pop(thread_id, None)

    def _broadcast(self, thread_id: str, payload: dict[str, Any]) -> None:
        etype = payload.get('type')
        if etype != 'turn_update':
            self.state_revision += 1
            self.bump_thread_state(thread_id)
        subs = self._subscribers.get(thread_id)
        if not subs:
            return
        wire = WireEvent(payload)
        droppable = etype in _DROPPABLE_WS_EVENTS
        for q in list(subs):
            enqueue_ws_event(q, wire, droppable=droppable)

    async def stop_turn(self, thread_id: str) -> bool:
        self._cancelled_threads.add(thread_id)
        meta = self._active_proc_meta.get(thread_id) or {}
        proc = self._active_procs.get(thread_id) or meta.get('proc')
        if event := meta.get('stop_event'):
            event.set()
        pgid = meta.get('pgid', proc.pid if proc else None)
        token = meta.get('turn_token', '')
        try:
            if pgid or token:
                await _terminate_pids_and_pgid(pgid, _find_pids_by_turn_token(token), turn_token=token)
            elif thread_id in self._probing:
                task = self._active_tasks.get(thread_id)
                if task and not task.done():
                    task.cancel()
        finally:
            if proc is not None:
                _close_proc_pipes(proc)
        return True

    async def stop_and_wait(self, thread_id):
        task = self._active_tasks.get(thread_id)
        if not task or task.done():
            return
        await self.stop_turn(thread_id)
        await asyncio.sleep(0)
        if thread_id not in self._active_procs and not task.done():
            task.cancel()
        await asyncio.gather(task, return_exceptions=True)

    @ea.pinned(fresh=True)
    async def start_turn(
        self,
        thread_id: str,
        user_text: str,
        engine: str,
        model: str = "",
        effort: str = "",
        exit_choice: str = "auto",
        permission_mode: str = "auto",
        workspace_dir: str | None = None,
        attachments: list | None = None,
        reuse_user: dict | None = None,
        native_slash: bool = False,
        default_subagent: str = '', default_subagent_model: str = '', default_subagent_effort: str = '', default_subagent_timeout: int | None = None, delegate_review_rounds: int | None = None,
        account: str = "",
        on_turn_finished: Callable[[dict[str, Any]], Any] | None = None,
        default_subagent_account: str = '',
    ) -> dict[str, Any]:
        if engine.startswith('custom_'):
            raise ValueError(CUSTOM_MAIN_ENGINE_ERROR)
        if self.is_running(thread_id):
            raise RuntimeError("当前对话正在运行任务，请先等待完成或点击停止。")

        thread = self.db.get_thread(thread_id)
        if not thread:
            raise ValueError("对话不存在")

        # 当指定内置引擎账号时提前校验合法性，确保仅作用于本轮且不污染全局默认账号
        chosen_account = ea.choose(self.db, engine, account) if account and engine in ENGINE_SPECS else ""

        ws_dir = (workspace_dir or thread["workspace_dir"]).strip()
        ensure_workspace(Path(ws_dir))

        new_title = thread["title"]
        prior_messages = self.db.list_messages(thread_id)
        if reuse_user:
            prior_messages = [m for m in prior_messages if m['id'] < reuse_user['id']]
        if not prior_messages and thread["title"] in ("新对话", "New Chat"):
            new_title = first_turn_title(user_text, attachments)

        self.db.upsert_run_lease(thread_id)
        try:
            self.db.update_thread(
                thread_id,
                title=new_title,
                workspace_dir=ws_dir,
                preferred_engine=engine,
                preferred_model=model,
                preferred_effort=effort,
                preferred_exit=exit_choice,
                permission_mode=permission_mode,
            )

            # 在准备本轮上下文及创建后台任务时按需绑定指定账号
            with (ea.bound(self.db, engine, chosen_account) if chosen_account else nullcontext()):
                effective_exit = gb.effective_exit(self.db, engine, exit_choice)
                prompt = user_text
                missing_paths = ['.tailai_uploads/' + item['rel_path'] for item in attachments or []
                                 if '.tailai_uploads/' + item['rel_path'] not in prompt]
                if missing_paths:
                    prompt += '\n\n本轮附件：\n' + '\n'.join(missing_paths)
                prior_messages = apply_checkpoint(prior_messages, self.db.compact_checkpoint(thread_id))
                scoped_account = chosen_account or ea.active(self.db, engine)
                is_native_slash = bool(native_slash or slash_commands.passthrough(slash_commands.scope(self.db, engine, ws_dir), user_text))
                sessions = thread.get('engine_sessions') or {}
                plan = prepare_turn_context(
                    prior_messages=prior_messages,
                    engine_sessions={engine: sessions.get(ea.scoped(engine, scoped_account)) or {}},
                    target_engine=engine,
                    user_prompt=prompt,
                    workspace_dir=ws_dir,
                )

                user_msg = reuse_user or self.db.add_message(
                    thread_id=thread_id,
                    role="user",
                    attachments=attachments,
                    content=user_text,
                    engine=engine,
                    model=model,
                    effort=effort,
                    exit_id=effective_exit,
                    status="done",
                )
                if not reuse_user:
                    user_msg['can_restore_workspace'] = self.db.capture_workspace(user_msg['id'], ws_dir)
                assistant_msg = self.db.add_message(
                    thread_id=thread_id,
                    role="assistant",
                    content="",
                    engine=engine,
                    model=model,
                    effort=effort,
                    exit_id=effective_exit,
                    handoff_from='' if is_native_slash else plan.handoff_from,
                    status="streaming",
                )

                def publish(instructions):
                    self.db.update_message(assistant_msg['id'], instructions=instructions)
                    self._broadcast(thread_id, dict(type='turn_instructions', message_id=assistant_msg['id'], instructions=instructions))

                self._controls[thread_id] = TurnControl(assistant_msg['id'], adapter_for(engine), publish)
                self._cancelled_threads.discard(thread_id)
                self._queue_paused.pop(thread_id, None)
                fresh = self.db.set_thread_run_state(thread_id, last_status="running", last_started_at=time.time(), unread_done=0)
                task = asyncio.create_task(
                    self._run_turn_task(
                        thread_id=thread_id,
                        assistant_msg_id=int(assistant_msg["id"]),
                        user_text=prompt, native_slash=is_native_slash,
                        default_subagent=default_subagent, default_subagent_model=default_subagent_model, default_subagent_effort=default_subagent_effort, default_subagent_timeout=default_subagent_timeout, delegate_review_rounds=delegate_review_rounds,
                        default_subagent_account=default_subagent_account,
                        prior_messages=prior_messages,
                        plan=plan,
                        engine=engine,
                        model=model,
                        effort=effort,
                        effective_exit=effective_exit,
                        permission_mode=permission_mode,
                        workspace_dir=ws_dir,
                        attachments=attachments,
                        on_turn_finished=on_turn_finished,
                    )
                )
                self._active_tasks[thread_id] = task
        except BaseException:
            self._release_idle_lease(thread_id)
            raise
        task.add_done_callback(lambda _: self._release_idle_lease(thread_id))
        self.bump_thread_state(thread_id)
        self.enrich_thread_state(fresh)
        self.broadcast_global({"type": "thread_state", "thread": fresh})
        return {
            "thread": fresh,
            "user_message": user_msg,
            "assistant_message": assistant_msg,
            "effective_exit": effective_exit,
            "handoff_from": plan.handoff_from,
        }

    @staticmethod
    def _ensure_isolated_claude_home(home_dir: str, subdir_name: str) -> str:
        cdir = Path(home_dir) / subdir_name
        cdir.mkdir(parents=True, exist_ok=True)
        cfg_json = cdir / "settings.json"
        if not cfg_json.exists():
            cfg_json.write_text(json.dumps({"hasCompletedOnboarding": True}), encoding="utf-8")
        # 同步全局统一规则到隔离 Claude 目录（GLM / Kimi API Key / 自定义 Anthropic）
        shared_rules = Path(home_dir) / ".agents" / "AGENTS.md"
        claude_md = cdir / "CLAUDE.md"
        if shared_rules.exists():
            try:
                if claude_md.is_symlink() or claude_md.exists():
                    if not (claude_md.is_symlink() and os.readlink(claude_md) == str(shared_rules)):
                        claude_md.unlink()
                        os.symlink(str(shared_rules), str(claude_md))
                else:
                    os.symlink(str(shared_rules), str(claude_md))
            except Exception:
                pass
        return str(cdir)

    @ea.pinned
    async def native_compact(self, thread: dict, engine: str, session_id: str, instructions: str = '') -> tuple[str, str]:
        workspace = resolve_allowed_workspace(thread['workspace_dir'],
            [*DEFAULT_WORKSPACES, *(self.db.get_setting('custom_workspaces') or [])])
        if not workspace.is_dir() or not session_id or engine not in ENGINE_SPECS:
            raise RuntimeError('工作区或待压缩会话无效')
        if engine == 'muse' and not re.fullmatch(r'[\da-fA-F]{8}(?:-[\da-fA-F]{4}){3}-[\da-fA-F]{12}', session_id):
            raise RuntimeError('Muse 会话编号无效')
        exit_id = gb.effective_exit(self.db, engine, thread.get('preferred_exit'))
        self.report_compact_progress(thread['id'], '正在检查工具出口')
        probe = ({'ok': True, 'ip': '127.0.0.1'} if gb.local_gateway(self.db, engine)
                 else await self.exit_router.before_turn(exit_id))
        if not probe.get('ok') or thread['id'] in self._cancelled_threads:
            raise RuntimeError('出口不可用或压缩已取消')
        prompt = '/compact' + (' ' + instructions.strip() if instructions.strip() else '')
        acc = StreamTurnAccumulator(engine)
        self.report_compact_progress(thread['id'], '正在等待原生工具确认')
        acc, rc, _ = await self._execute_cli_once(thread_id=thread['id'], assistant_msg_id=None, engine=engine,
            prompt_to_send=prompt, workspace_dir=str(workspace), model='', effort='', permission_mode='plan',
            effective_exit=exit_id, resume_session_id=session_id, exit_ip=probe.get('ip', ''),
            acc=acc, progress=lambda: self.report_compact_progress(thread['id'], acc.compact_phase or '原生工具处理中'), native_slash=True, compact_only=True)
        if rc or acc.errors:
            raise RuntimeError('原生工具未确认压缩成功')
        return acc.session_id or session_id, acc.content or acc.compact_summary

    _RESUME_RULE_REMINDER = ('【续聊提醒】继续遵守主审子做四步硬契约（改动与测试委派 tailai-subagent，'
                             '客观核验后给出显式审查结论）。\n')

    def _session_rule_fingerprint(self, supplement: str, permission_mode: str, default_subagent: str,
                                  default_subagent_model: str, default_subagent_effort: str,
                                  delegate_review_rounds: int, default_subagent_account: str = '') -> str:
        """生成补充规则与协作模式的稳定短指纹，用于判断续聊时是否可跳过重复注入。"""
        payload = [supplement, permission_mode, default_subagent, default_subagent_model,
                   default_subagent_effort, delegate_review_rounds, default_subagent_account]
        return hashlib.sha256(json.dumps(payload, ensure_ascii=False).encode()).hexdigest()[:16]

    def _compose_prompt_with_rules(self, *, engine: str, resume_session_id: str | None, permission_mode: str,
                                   prompt_to_send: str, supplement: str, default_subagent: str,
                                   default_subagent_model: str, default_subagent_effort: str,
                                   default_subagent_timeout: int, delegate_review_rounds: int,
                                   default_subagent_account: str = '') -> tuple[str, str | None]:
        """按原生会话指纹决定是否注入完整规则；返回 (最终提示词, 待登记的指纹)。"""
        fingerprint = self._session_rule_fingerprint(
            supplement, permission_mode, default_subagent, default_subagent_model,
            default_subagent_effort, delegate_review_rounds, default_subagent_account,
        )
        if resume_session_id and self._session_rule_fingerprints.get((engine, resume_session_id)) == fingerprint:
            # 同一原生会话续聊且补充规则与模式未变：不再重复拼接数千字契约。
            if permission_mode == 'delegate':
                return self._RESUME_RULE_REMINDER + prompt_to_send, None
            return prompt_to_send, None
        label = _subagent_display_label(default_subagent, self.db)
        if default_subagent_account and default_subagent_account != ea.DEFAULT:
            if default_subagent in ENGINE_SPECS:
                names = {item['id']: item['name'] for item in ea.accounts(self.db, default_subagent)['items']}
            else:
                names = {key: row['name'] for _, key, row in gb.find_bindings_for_provider(self.db, default_subagent)}
            name = names.get(default_subagent_account, default_subagent_account)
            label += f' · {name}'
        hint = build_subagent_prompt_prefix(
            permission_mode, default_subagent, prompt_to_send,
            default_subagent_model=default_subagent_model, default_subagent_effort=default_subagent_effort,
            default_subagent_timeout=default_subagent_timeout, delegate_review_rounds=delegate_review_rounds,
            subagent_label=label, default_subagent_account=default_subagent_account,
        )
        prefix = f'当前工作区补充规则：\n{supplement[:128000]}\n\n' if supplement else ''
        return prefix + hint + prompt_to_send, fingerprint

    def _remember_rule_fingerprint(self, acc: StreamTurnAccumulator, engine: str) -> None:
        """本轮拿到有效原生 session_id 后登记指纹，供下一轮续聊判断。"""
        fingerprint = getattr(acc, 'rule_fingerprint_pending', None)
        if fingerprint and acc.session_id:
            self._session_rule_fingerprints[(engine, acc.session_id)] = fingerprint
            acc.rule_fingerprint_pending = None

    async def _execute_cli_once(
        self,
        thread_id: str,
        assistant_msg_id: int | None,
        engine: str,
        prompt_to_send: str,
        workspace_dir: str,
        model: str,
        effort: str,
        permission_mode: str,
        effective_exit: str,
        resume_session_id: str | None,
        exit_ip: str,
        attachments: list | None = None,
        acc: StreamTurnAccumulator = None,
        progress=None,
        native_slash: bool = False, compact_only: bool = False,
        default_subagent: str = '', default_subagent_model: str = '', default_subagent_effort: str = '', default_subagent_timeout: int | None = None, delegate_review_rounds: int | None = None,
        default_subagent_account: str = '',
    ) -> tuple[StreamTurnAccumulator, int, str]:
        acc = acc or StreamTurnAccumulator(engine, model=model)
        gateway = gb.provider_for_engine(self.db, engine)
        raw_model = gb.resolve_raw_model(self.db, engine, model) if gateway else model
        if gateway:
            acc.gateway_billing = gb.billing_fields(self.db, engine, gateway, raw_model)
            acc.gateway_multiplier = gateway['cost_multiplier']
        if gateway:
            stopped = provider_budget_error(self.db, gateway['id'], model=raw_model, exclude_message_id=assistant_msg_id)
            if stopped:
                acc.provider_budget_stopped = True
                return acc, 1, stopped
        billed = None

        def persist_live_usage(check_budget=False):
            nonlocal billed
            if not gateway:
                return
            effective_model = raw_model or model or acc.detected_model
            counts = (acc.input_tokens, acc.cached_tokens, acc.output_tokens, acc.reasoning_tokens, acc.cost_usd)
            signature = (*counts, effective_model)
            if not any(counts) or signature == billed:
                return
            stopped = provider_budget_error(self.db, gateway['id'], acc=acc, model=effective_model,
                                            exclude_message_id=assistant_msg_id) if check_budget else ''
            if assistant_msg_id is not None:
                stage = acc.build_telemetry(model=effective_model, user_prompt='', final_prompt='', duration_ms=0,
                                            multiplier=gateway['cost_multiplier'])
                fields = {key: stage[key] for key in ('input_tokens', 'cached_tokens', 'output_tokens', 'reasoning_tokens', 'cost_usd')}
                fields['stage_metrics'] = stage
                self.db.update_message_progress(assistant_msg_id, thread_id=thread_id,
                                                model=model or effective_model, **fields)
            billed = signature
            if stopped:
                acc.provider_budget_stopped = True
                raise ProviderBudgetStopped(stopped)

        acc._resumed = bool(resume_session_id)
        acc.scope_key = slash_commands.scope(self.db, engine, workspace_dir)
        base_env, preexec = get_runner_user_env()
        try:
            config = _resolve_default_subagent_config(self.db, default_subagent, default_subagent_model, default_subagent_effort,
                                                     default_subagent_timeout, delegate_review_rounds,
                                                     strict=True, account=default_subagent_account)
        except ValueError:
            if default_subagent or default_subagent_account:
                raise
            # 已保存的默认子代理失效时不替换成其他引擎，派单时由子代理入口显式报错。
            config = dict(harness='', model='', effort='', account='', timeout=default_subagent_timeout or 360,
                          review_rounds=delegate_review_rounds or 2)
        default_subagent, default_subagent_model = config['harness'], config['model']
        default_subagent_account = config.get('account', '')
        delegate_review_rounds = config['review_rounds']
        default_subagent_effort, default_subagent_timeout = config['effort'], config['timeout']
        base_env.update(TAILAI_DEFAULT_SUBAGENT_MODEL=default_subagent_model, TAILAI_DEFAULT_SUBAGENT_EFFORT=default_subagent_effort,
                        TAILAI_DEFAULT_SUBAGENT_ACCOUNT=default_subagent_account,
                        TAILAI_DEFAULT_SUBAGENT_TIMEOUT=str(default_subagent_timeout), TAILAI_DELEGATE_REVIEW_ROUNDS=str(delegate_review_rounds))
        ea.export_selection(base_env)
        base_env['TAILAI_DEFAULT_SUBAGENT'] = default_subagent
        base_env.update(TAILAI_PARENT_PERMISSION_MODE=permission_mode, TAILAI_THREAD_ID=str(thread_id or ''),
                        TAILAI_MESSAGE_ID=str(assistant_msg_id or ''), TAILAI_PARENT_SUBAGENT_ID='', TAILAI_SUBAGENT_DEPTH='0')
        if engine == 'droid':
            base_env['HOME'] = str(HOME_DIR)
        ea.environment(base_env, engine, ea.active(self.db, engine))
        model = gb.configure_env(self.db, engine, base_env, model)
        acc.model = model
        local = gb.local_gateway(self.db, engine)
        home_path = Path(base_env["HOME"])

        last_flush = time.monotonic()

        def _on_progress() -> None:
            nonlocal last_flush
            persist_live_usage(check_budget=bool(gateway))
            progress()
            now_m = time.monotonic()
            if assistant_msg_id is not None and now_m - last_flush >= 0.45:
                last_flush = now_m
                self.db.update_message_progress(
                    assistant_msg_id,
                    thread_id=thread_id,
                    content=acc.content,
                    thinking=acc.thinking,
                    tool_events=acc.tool_events,
                    exit_ip=exit_ip,
                )

        if not native_slash:
            supplement = local_rules_text(workspace_dir).strip()
            prompt_to_send, pending_fingerprint = self._compose_prompt_with_rules(
                engine=engine, resume_session_id=resume_session_id, permission_mode=permission_mode,
                prompt_to_send=prompt_to_send, supplement=supplement, default_subagent=default_subagent,
                default_subagent_model=default_subagent_model, default_subagent_effort=default_subagent_effort,
                default_subagent_timeout=default_subagent_timeout, delegate_review_rounds=delegate_review_rounds,
                default_subagent_account=default_subagent_account,
            )
            if pending_fingerprint:
                # 等本轮真正拿到原生 session_id 后再登记，避免失败轮次污染指纹表。
                acc.rule_fingerprint_pending = pending_fingerprint

        turn_token = f'{thread_id}:{uuid.uuid4().hex}'
        base_env[TURN_TOKEN_ENV] = turn_token
        stop_event = asyncio.Event()
        meta = dict(turn_token=turn_token, stop_event=stop_event)
        late_stop = None

        def register(proc):
            nonlocal late_stop
            meta.update(proc=proc, pgid=proc.pid)
            self._active_proc_meta[thread_id] = meta
            self._active_procs[thread_id] = proc
            if thread_id in self._cancelled_threads:
                late_stop = asyncio.create_task(self.stop_turn(thread_id))

        async def unregister():
            try:
                if late_stop is not None:
                    await late_stop
            finally:
                if self._active_proc_meta.get(thread_id) is meta:
                    self._active_proc_meta.pop(thread_id)
                    self._active_procs.pop(thread_id, None)

        if adapter_for(engine) == 'app-server':
            env = gb.direct_env(base_env) if local else self.exit_router.build_cli_env(base_env, effective_exit, pty_mode=False)
            try:
                if compact_only:
                    acc.session_id, acc.content = await compact_codex_thread(binary=ENGINE_SPECS['codex']['binary'],
                        env=env, preexec=preexec, workspace=workspace_dir, session_id=resume_session_id, register=register,
                        on_status=lambda phase: self.report_compact_progress(thread_id, phase))
                    return acc, 0, ''
                return await run_codex_server(binary=ENGINE_SPECS['codex']['binary'], env=env, preexec=preexec, workspace=workspace_dir,
                    prompt=prompt_to_send, model=model, effort=effort, permission=permission_mode, resume=resume_session_id,
                    attachments=attachments, control=self._controls[thread_id], acc=acc, progress=_on_progress,
                    register=register, reuse_pool=True,
                    native_slash=native_slash and prompt_to_send.split(None, 1)[:1] == ['/review'])
            except ProviderBudgetStopped as exc:
                return acc, 1, str(exc)
            finally:
                await unregister()

        if engine == "glm":
            gcfg = get_glm_config(self.db, include_secret=True)
            if not gcfg.get("api_key"):
                return acc, 1, "GLM Coding Plan 尚未配置 API Key，请点击「配置 Key」填入智谱编程套餐专属密钥。"
            iso_dir = self._ensure_isolated_claude_home(base_env["HOME"], ".claude-glm")
            base_env["CLAUDE_CONFIG_DIR"] = iso_dir
            base_env["ANTHROPIC_BASE_URL"] = str(gcfg["anthropic_base"])
            base_env["ANTHROPIC_AUTH_TOKEN"] = str(gcfg["api_key"])
            base_env["CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC"] = "1"
            cmd, stdin_bytes = build_cli_command(
                engine="glm",
                prompt=prompt_to_send,
                workspace_dir=workspace_dir,
                model=model or "glm-5.3",
                effort=effort,
                permission_mode=permission_mode,
                resume_session_id=resume_session_id,
            )
        elif engine == "kimi":
            k_auth = inspect_kimi_local_auth(home_path, self.db)
            if not k_auth["logged_in"]:
                return acc, 1, "Kimi Code 尚未授权，请打开内置终端执行 kimi login 扫码或配置 sk-kimi- 密钥。"
            if k_auth["mode"] == "api_key":
                iso_dir = self._ensure_isolated_claude_home(base_env["HOME"], ".claude-kimi")
                base_env["CLAUDE_CONFIG_DIR"] = iso_dir
                base_env["ANTHROPIC_BASE_URL"] = "https://api.kimi.com/coding"
                base_env["ANTHROPIC_AUTH_TOKEN"] = str(k_auth["token"])
                base_env["CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC"] = "1"
                cmd, stdin_bytes = build_cli_command(
                    engine="kimi",
                    prompt=prompt_to_send,
                    workspace_dir=workspace_dir,
                    model=model,
                    effort=effort,
                    permission_mode=permission_mode,
                    resume_session_id=resume_session_id,
                    kimi_mode="api_key",
                )
            else:
                cmd, stdin_bytes = build_cli_command(
                    engine="kimi",
                    prompt=prompt_to_send,
                    workspace_dir=workspace_dir,
                    model=model,
                    effort=effort,
                    permission_mode=permission_mode,
                    resume_session_id=resume_session_id,
                    kimi_mode="oauth",
                )
        elif engine in ('pi', 'openclaw'):
            cmd, stdin_bytes = await asyncio.to_thread(build_cli_command, engine, prompt_to_send, workspace_dir,
                model, effort, permission_mode, resume_session_id, env=base_env)
            acc.session_id = cmd[cmd.index('--session-id') + 1]
        else:
            cmd, stdin_bytes = build_cli_command(
                engine=engine,
                prompt=prompt_to_send,
                workspace_dir=workspace_dir,
                model=model,
                effort=effort,
                permission_mode=permission_mode,
                resume_session_id=resume_session_id,
            )
            if engine == "codex" and resume_session_id:
                acc._codex_usage_baseline = codex_usage_baseline(
                    base_env.get("CODEX_HOME") or str(Path(base_env["HOME"]) / ".codex"), resume_session_id)

        env = gb.direct_env(base_env) if local else self.exit_router.build_cli_env(base_env, effective_exit, pty_mode=False)
        stderr_chunks: list[str] = []

        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdin=asyncio.subprocess.PIPE if stdin_bytes is not None else asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=workspace_dir,
            env=env,
            preexec_fn=preexec,
            limit=4 * 1024 * 1024,
        )
        register(proc)

        async def write_stdin():
            if stdin_bytes is None or proc.stdin is None:
                return
            try:
                proc.stdin.write(stdin_bytes)
                await proc.stdin.drain()
            except Exception:
                pass
            finally:
                proc.stdin.close()

        last_db_flush = time.monotonic()

        async def read_stdout() -> None:
            nonlocal last_db_flush
            assert proc.stdout is not None
            while True:
                raw = await proc.stdout.readline()
                if not raw:
                    break
                line = raw.decode("utf-8", errors="replace")
                changed = acc.feed_line(line)
                if changed:
                    if 'usage' in changed:
                        persist_live_usage(check_budget=True)
                    progress()
                    now_m = time.monotonic()
                    if assistant_msg_id is not None and now_m - last_db_flush >= 0.45:
                        last_db_flush = now_m
                        self.db.update_message_progress(
                            assistant_msg_id,
                            thread_id=thread_id,
                            content=acc.content,
                            thinking=acc.thinking,
                            tool_events=acc.tool_events,
                            exit_ip=exit_ip,
                        )

        async def read_stderr() -> None:
            assert proc.stderr is not None
            while True:
                raw = await proc.stderr.readline()
                if not raw:
                    break
                txt = strip_ansi(raw.decode("utf-8", errors="replace"))
                if txt.strip():
                    stderr_chunks.append(txt)

        readers = {asyncio.create_task(read_stdout()), asyncio.create_task(read_stderr())}
        wait_task = asyncio.create_task(proc.wait())
        stop_task = asyncio.create_task(stop_event.wait())
        tasks = readers | {wait_task, stop_task, asyncio.create_task(write_stdin())}
        pending = readers.copy()
        try:
            # 已注册的 wait() 可能在收割主进程后仍等管道关闭，另查 returncode。
            while proc.returncode is None and not stop_event.is_set():
                done, _ = await asyncio.wait(pending | {wait_task, stop_task},
                    timeout=0.05 if pending else None, return_when=asyncio.FIRST_COMPLETED)
                for reader in done & pending:
                    reader.result()
                    pending.remove(reader)
            if stop_event.is_set() and proc.returncode is None:
                await asyncio.wait({wait_task}, timeout=0.5)
                if proc.returncode is None:
                    await _terminate_pids_and_pgid(proc.pid, (), grace_seconds=0)
            deadline = time.monotonic() + POST_EXIT_STREAM_DRAIN_SECONDS
            while pending:
                stopping = stop_event.is_set() or thread_id in self._cancelled_threads
                if stopping:
                    deadline = min(deadline, time.monotonic() + CANCEL_STREAM_DRAIN_SECONDS)
                done, _ = await asyncio.wait(pending if stopping else pending | {stop_task},
                    timeout=max(0, deadline - time.monotonic()), return_when=asyncio.FIRST_COMPLETED)
                for reader in done & pending:
                    reader.result()
                    pending.remove(reader)
                if not done:
                    break
            rc = proc.returncode if proc.returncode is not None else -9
        except ProviderBudgetStopped as exc:
            await _terminate_pids_and_pgid(proc.pid, _find_pids_by_turn_token(turn_token), grace_seconds=0, turn_token=turn_token)
            rc, stderr_chunks = 1, [str(exc)]
        except BaseException:
            await _terminate_pids_and_pgid(proc.pid, _find_pids_by_turn_token(turn_token), turn_token=turn_token)
            raise
        finally:
            _close_proc_pipes(proc)
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            await unregister()
        return acc, int(rc or 0), "".join(stderr_chunks).strip()

    async def _run_turn_task(
        self,
        thread_id: str,
        assistant_msg_id: int,
        user_text: str,
        prior_messages: list[dict[str, Any]],
        plan: TurnContextPlan,
        engine: str,
        model: str,
        effort: str,
        effective_exit: str,
        permission_mode: str,
        workspace_dir: str,
        attachments: list | None = None,
        native_slash: bool = False,
        default_subagent: str = '', default_subagent_model: str = '', default_subagent_effort: str = '', default_subagent_timeout: int | None = None, delegate_review_rounds: int | None = None,
        on_turn_finished: Callable[[dict[str, Any]], Any] | None = None,
        default_subagent_account: str = '',
    ) -> None:
        t0 = time.perf_counter()
        acc = StreamTurnAccumulator(engine, model=model, turn_start=t0)
        status, combined_err, exit_ip = 'error', '', ''
        if native_slash:
            plan.final_prompt, plan.handoff_from = user_text, ''
        final_prompt = plan.final_prompt
        last_metrics = last_global = float('-inf')
        live = {}

        sent_initial = False
        last_content: str | None = None
        last_thinking: str | None = None
        last_tools_sig: tuple[Any, ...] | None = None
        last_exit_ip: str | None = None
        # 纯用量变化也要推送，保证工具执行/长思考期间上下文与阶段实时跳动。
        last_usage_sig: tuple[Any, ...] | None = None
        last_hb_sent = float('-inf')

        def progress(heartbeat_only=False):
            nonlocal live, last_metrics, last_global, sent_initial, last_content, last_thinking, last_tools_sig, last_exit_ip, last_usage_sig, last_hb_sent
            now = time.perf_counter()
            elapsed = int((now-t0)*1000)
            cur_usage_sig = (acc.input_tokens, acc.cached_tokens, acc.output_tokens, acc.reasoning_tokens,
                             len(acc.api_steps), acc.current_phase())
            usage_changed = cur_usage_sig != last_usage_sig
            # 先判定用量是否变化，再决定是否重建 live；否则 0.25s 内到达的
            # 纯 usage 事件会广播旧 telemetry，并提前覆盖 last_usage_sig。
            if usage_changed or now-last_metrics >= .25:
                last_metrics = now
                stage = acc.build_telemetry(model=model, user_prompt=user_text, final_prompt=final_prompt,
                                            duration_ms=elapsed)
                live = {key: value for key, value in stage.items() if key not in ('phases', 'api_steps', 'pricing')}
                # 未触发瘦身的短会话不会携带 ctx_stats 快照，这里从原始 api_steps 提取
                # 最近有效步与上一有效步的输入量，供前端实时展示 +Δ 与缓存命中。
                _steps = stage.get('api_steps') if isinstance(stage.get('api_steps'), list) else []
                _valid = [step for step in _steps if isinstance(step, dict) and (step.get('input_tokens') or 0) > 0]
                if _valid:
                    live['last_api_step'] = _valid[-1]
                    live['prev_api_step_input'] = _valid[-2].get('input_tokens') if len(_valid) >= 2 else None
                live.update(elapsed_ms=elapsed, stage_metrics=compact_streaming_stage_metrics(stage))
            if not heartbeat_only or not sent_initial:
                delta: dict[str, Any] = {}
                cur_content = acc.content
                cur_thinking = acc.thinking
                cur_tools_sig = _tools_signature(acc.tool_events)
                if not sent_initial or cur_content != last_content:
                    delta['content'] = cur_content
                    last_content = cur_content
                if not sent_initial or cur_thinking != last_thinking:
                    delta['thinking'] = cur_thinking
                    last_thinking = cur_thinking
                if not sent_initial or cur_tools_sig != last_tools_sig:
                    delta['tool_events'] = compact_streaming_tools(acc.tool_events)
                    last_tools_sig = cur_tools_sig
                exit_changed = exit_ip != last_exit_ip
                if not sent_initial or delta or exit_changed or usage_changed:
                    sent_initial = True
                    last_exit_ip = exit_ip
                    last_usage_sig = cur_usage_sig
                    self._broadcast(thread_id, dict(type='turn_update', thread_id=thread_id, message_id=assistant_msg_id,
                                    **delta, exit_ip=exit_ip, telemetry=live))
            # 长思考和工具执行期间即使内容未变，也每秒推送一次最新耗时与阶段遥测。
            if heartbeat_only and sent_initial and self._subscribers.get(thread_id) and now - last_hb_sent >= 1.0:
                last_hb_sent = now
                self._broadcast(thread_id, dict(type='turn_heartbeat', thread_id=thread_id,
                                message_id=assistant_msg_id, exit_ip=exit_ip, telemetry=live))
            if now-last_global >= .8:
                last_global = now
                self.broadcast_global(dict(type='thread_progress', thread_id=thread_id, running=True, elapsed_ms=elapsed,
                                           phase=acc.current_phase(), tokens=live['total_tokens'], cost_usd=live['cost_usd']))

        async def heartbeat():
            last_runs, checked = [], float('-inf')
            while True:
                progress(heartbeat_only=True)
                now = time.monotonic()
                if self._subscribers.get(thread_id) and now - checked >= 1.5:
                    checked = now
                    runs = self.db.list_subagent_runs_for_message(thread_id, assistant_msg_id)
                    if runs != last_runs:
                        self._broadcast(thread_id, dict(type='turn_update', thread_id=thread_id,
                                        message_id=assistant_msg_id, subagent_runs=runs))
                        last_runs = runs
                await asyncio.sleep(.25)

        ticker = asyncio.create_task(heartbeat())
        try:
            self._probing.add(thread_id)
            try:
                probe = ({'ok': True, 'ip': '127.0.0.1'} if gb.local_gateway(self.db, engine)
                         else await self.exit_router.before_turn(effective_exit))
            finally:
                self._probing.discard(thread_id)
            if thread_id in self._cancelled_threads:
                raise asyncio.CancelledError
            if not probe.get("ok"):
                err_msg = (
                    f"所选 AI 出口 [{effective_exit}] 当前不可达，防裸连保护已自动拦截本次请求（未泄露宿主机源站 IP）。\n"
                    f"详情：{probe.get('error', '隧道离线')}"
                )
                combined_err = err_msg
                return

            exit_ip = str(probe.get("ip") or "")
            self._broadcast(
                thread_id,
                {
                    "type": "turn_started",
                    "thread_id": thread_id,
                    "message_id": assistant_msg_id,
                    "engine": engine,
                    "model": model,
                    "exit_id": effective_exit,
                    "exit_ip": exit_ip,
                    "handoff_from": plan.handoff_from,
                },
            )

            acc, rc, stderr_txt = await self._execute_cli_once(
                acc=acc, progress=progress,
                thread_id=thread_id,
                assistant_msg_id=assistant_msg_id,
                engine=engine,
                prompt_to_send=plan.final_prompt, native_slash=native_slash,
                workspace_dir=workspace_dir,
                model=model,
                effort=effort,
                permission_mode=permission_mode,
                effective_exit=effective_exit,
                default_subagent=default_subagent, default_subagent_model=default_subagent_model, default_subagent_effort=default_subagent_effort, default_subagent_timeout=default_subagent_timeout, delegate_review_rounds=delegate_review_rounds,
                default_subagent_account=default_subagent_account,
                resume_session_id=plan.resume_session_id,
                exit_ip=exit_ip,
                attachments=attachments,
            )
            self._remember_rule_fingerprint(acc, engine)

            if (
                rc != 0
                and not getattr(acc, 'provider_budget_stopped', False)
                and not (getattr(acc, 'gateway_billing', None)
                         and (acc.api_steps or acc.input_tokens or acc.output_tokens or acc.cost_usd))
                and not native_slash and not self._controls[thread_id].items
                and plan.resume_session_id
                and not acc.content.strip()
                and thread_id not in self._cancelled_threads
            ):
                fallback_plan = prepare_turn_context(
                    prior_messages=prior_messages,
                    engine_sessions={},
                    target_engine=engine,
                    user_prompt=user_text,
                    workspace_dir=workspace_dir,
                    force_full_handoff=True,
                )
                final_prompt = fallback_plan.final_prompt
                acc = StreamTurnAccumulator(engine, model=model, turn_start=t0)
                acc, rc, stderr_txt = await self._execute_cli_once(
                    acc=acc, progress=progress,
                    thread_id=thread_id,
                    assistant_msg_id=assistant_msg_id,
                    engine=engine,
                    prompt_to_send=fallback_plan.final_prompt,
                    workspace_dir=workspace_dir,
                    model=model,
                    effort=effort,
                    permission_mode=permission_mode,
                    effective_exit=effective_exit,
                    default_subagent=default_subagent, default_subagent_model=default_subagent_model, default_subagent_effort=default_subagent_effort, default_subagent_timeout=default_subagent_timeout, delegate_review_rounds=delegate_review_rounds,
                    default_subagent_account=default_subagent_account,
                    resume_session_id=None,
                    exit_ip=exit_ip,
                    attachments=attachments,
                )
                self._remember_rule_fingerprint(acc, engine)

            if thread_id in self._cancelled_threads:
                status = 'cancelled'
                return

            combined_err = "\n".join(acc.errors).strip()
            if stderr_txt and (rc != 0 or not acc.content.strip()):
                combined_err = (combined_err + "\n" + stderr_txt).strip()

            low_err = (combined_err + " " + acc.content).lower()
            if rc != 0 and any(
                kw in low_err
                for kw in ("login", "authenticate", "not logged in", "unauthorized", "api key", "sign in", "auth")
            ):
                spec = ENGINE_SPECS.get(engine, {})
                combined_err = (
                    f"{spec.get('name', engine)} 尚未完成授权。\n"
                    f"请点击侧栏「CLI 账号授权」或「用量与配额」完成登录/配置密钥。\n"
                    f"原始提示：{combined_err[:500]}"
                )

            status = acc.finish(rc)
            if rc:
                combined_err = f'进程退出码 {rc}：{combined_err}'.rstrip('：')
            if status == "done" and acc.session_id:
                fresh_thread = self.db.get_thread(thread_id)
                if fresh_thread:
                    eng_sessions = dict(fresh_thread.get("engine_sessions") or {})
                    eng_sessions[ea.scoped(engine, ea.active(self.db, engine))] = {
                        "session_id": acc.session_id,
                        "synced_msg_id": assistant_msg_id,
                    }
                    self.db.update_thread(thread_id, engine_sessions=eng_sessions)

        except asyncio.CancelledError:
            status = 'cancelled'
        except Exception as exc:
            status, combined_err = 'error', f'执行异常: {exc}'
        finally:
            self._controls.pop(thread_id).close()
            ticker.cancel()
            duration_ms = int((time.perf_counter()-t0)*1000)
            if thread_id in self._cancelled_threads:
                status = 'cancelled'
            charge = status == 'done' or bool(acc.content or acc.thinking or acc.tool_events or acc.api_steps
                                               or acc.input_tokens or acc.output_tokens or acc.cost_usd)
            effective_model = model or acc.detected_model or acc.model
            metrics = acc.build_telemetry(model=effective_model, user_prompt=user_text if charge else '',
                final_prompt=final_prompt if charge else '', duration_ms=duration_ms, finished=True)
            counts = {key: metrics[key] for key in ('input_tokens','output_tokens','cached_tokens','reasoning_tokens','cost_usd')}
            final_status = status
            final_content = acc.content or ('（已手动停止生成）' if final_status == 'cancelled' else '')
            final_error = combined_err[:2000] if final_status == 'error' else ''
            try:
                upd_kwargs = dict(
                    content=final_content,
                    thinking=acc.thinking, tool_events=acc.tool_events, exit_ip=exit_ip, status=final_status,
                    error_text=final_error, duration_ms=duration_ms,
                    context_window=acc.context_window, stage_metrics=metrics, **counts
                )
                if not model and effective_model:
                    upd_kwargs['model'] = effective_model
                self.db.update_message(assistant_msg_id, **upd_kwargs)
                if acc.context_window and effective_model:
                    self.db.save_reported_window(engine, effective_model, acc.context_window)
                    self.broadcast_global(dict(type='context_windows', context_windows=context_catalog(self.db)))
                self.db.set_thread_run_state(thread_id, last_status=final_status, last_done_at=time.time(),
                    last_duration_ms=duration_ms, unread_done={'done':1, 'error':2}.get(final_status,0))
            finally:
                if self._active_tasks.get(thread_id) is asyncio.current_task():
                    self._active_tasks.pop(thread_id, None)
                    self.bump_thread_state(thread_id)
            fresh = self.db.get_thread(thread_id)
            if fresh:
                self.enrich_thread_state(fresh)
                inbox_core.decorate(self.db, [fresh])
                self._broadcast(thread_id, dict(type='turn_done', thread_id=thread_id, message_id=assistant_msg_id,
                                                status=final_status, thread=fresh))
                self.broadcast_global(dict(type='thread_state', thread=fresh, finished_status=final_status))
                if final_status == 'done' and callable(self.on_turn_done_hook):
                    try:
                        self.on_turn_done_hook(engine, effective_model or model)
                    except Exception:
                        # 配额预刷只做后台优化，不能打断本轮收尾或队列续跑。
                        pass
            # 在消息与会话状态均已写入 SQLite 后，安全调用结束回调（兼容同步函数与协程）
            if on_turn_finished is not None:
                try:
                    cb_res = on_turn_finished({
                        "thread_id": thread_id,
                        "message_id": assistant_msg_id,
                        "status": final_status,
                        "content": final_content,
                        "error_text": final_error,
                    })
                    if asyncio.iscoroutine(cb_res):
                        await cb_res
                except Exception:
                    logging.exception("执行轮次结束回调异常 (thread_id=%s, message_id=%s)", thread_id, assistant_msg_id)
            if thread_id not in self._suppress_auto_dequeue and self._queued_turns.get(thread_id):
                if status == 'done':
                    await self._start_next_queued(thread_id)
                else:
                    self._queue_paused[thread_id] = True
                    self._broadcast_queue(thread_id)

    async def _start_next_queued(self, thread_id: str) -> None:
        item = self._queued_turns[thread_id].pop(0)
        if not self._queued_turns[thread_id]:
            del self._queued_turns[thread_id]
        self._broadcast_queue(thread_id)
        try:
            result = await self.start_turn(thread_id, item['text'], attachments=item['attachments'], **self._turn_options(item))
        except Exception as exc:
            self._queued_turns.setdefault(thread_id, []).insert(0, item)
            self._queue_paused[thread_id] = True
            self._broadcast_queue(thread_id)
            self._broadcast(thread_id, dict(type='error', thread_id=thread_id, message=f'队列启动失败：{exc}'))
            return
        self._broadcast(thread_id, dict(type='queued_turn_started', thread_id=thread_id, thread=result['thread'],
                                        user_message=result['user_message'], assistant_message=result['assistant_message'],
                                        queued_turns=self.list_queued_turns(thread_id)))

    @ea.pinned
    async def inspect_engines_status(self, force: bool = False) -> list[dict[str, Any]]:
        def initial():
            return [dict(spec, preset_models=spec['preset_models'], installed=Path(spec['binary']).is_file(), logged_in=has_local_auth(ea.home(key, ea.active(self.db, key), HOME_DIR), key),
                         auth_detail='等待后台刷新') for key, spec in ENGINE_SPECS.items()]
        engines = await ea.snapshot(self, 'snapshot', 'engines', 15).get(initial, self._refresh_engines, force)
        return [dict(spec, **gb.engine_status(self.db, spec['id'])) for spec in engines]

    async def _refresh_engines(self):
        base_env, preexec = get_runner_user_env()
        accounts = {e: ea.active(self.db, e) for e in ENGINE_SPECS}
        homes = {e: ea.home(e, accounts[e], HOME_DIR if e == 'droid' else base_env['HOME']) for e in ENGINE_SPECS}

        async def _run_short(cmd: list[str], exit_id: str, timeout: float = 4.5) -> tuple[int, str]:
            engine = next(e for e, spec in ENGINE_SPECS.items() if spec['binary'] == cmd[0])
            if gb.binding(self.db, engine):
                return 0, ''
            probe_env = ea.environment(dict(base_env), engine, accounts[engine])
            probe_env['HOME'] = str(homes[engine])
            env = self.exit_router.build_cli_env(probe_env, exit_id, pty_mode=False)
            try:
                proc = await asyncio.create_subprocess_exec(
                    *cmd,
                    stdin=asyncio.subprocess.DEVNULL,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE if engine in ('agy', 'pi', 'openclaw') else asyncio.subprocess.STDOUT,
                    env=env,
                    preexec_fn=preexec,
                )
                try:
                    out, err = await asyncio.wait_for(proc.communicate(), timeout=timeout)
                except (asyncio.TimeoutError, asyncio.CancelledError):
                    # get_runner_user_env starts each CLI in its own process group.
                    try:
                        os.killpg(proc.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                    await proc.wait()
                    raise
                if err and proc.returncode:
                    out += b"\n" + err
                return int(proc.returncode or 0), strip_ansi(out.decode("utf-8", errors="replace")).strip()
            except asyncio.TimeoutError:
                return 1, f"探测超时（{timeout:g} 秒）"
            except Exception as exc:
                return 1, str(exc)

        (codex_rc, codex_out), (claude_rc, claude_out), (muse_rc, muse_out), (agy_rc, agy_models_out), (droid_rc, droid_help) = await asyncio.gather(
            _run_short(["/usr/local/bin/codex", "login", "status"], "direct"),
            _run_short(["/usr/local/bin/claude", "auth", "status"], "direct"),
            _run_short(["/usr/local/bin/muse", "usage", "--json"], "direct"),
            _run_short([ENGINE_SPECS["agy"]["binary"], "models"], "direct", timeout=20.0),
            _run_short([ENGINE_SPECS["droid"]["binary"], "exec", "--help"], ENGINE_SPECS["droid"]["default_exit"], timeout=8.0),
        )

        codex_auth_file = homes["codex"] / ".codex" / "auth.json"
        codex_logged_in = (
            codex_rc == 0
            and "not logged in" not in codex_out.lower()
            and ("logged in" in codex_out.lower() or codex_auth_file.exists())
        )

        claude_logged_in = False
        claude_detail = claude_out[:160]
        try:
            cj = json.loads(claude_out)
            if isinstance(cj, dict):
                claude_logged_in = bool(cj.get("loggedIn") or cj.get("authenticated"))
                claude_detail = str(cj.get("email") or cj.get("authMethod") or claude_detail)
        except Exception:
            low_c = claude_out.lower()
            claude_logged_in = claude_rc == 0 and "not logged" not in low_c and "logged in" in low_c

        muse_logged_in = muse_rc == 0 and bool(muse_out) and "not logged in" not in muse_out.lower()
        muse_detail = "Meta Muse 已授权就绪" if muse_logged_in else "尚未登录 Meta Muse CLI"

        agy_logged_in = False
        agy_detail = "未检测到登录凭据"
        agy_models_extra: list[dict[str, str]] = []
        if agy_rc == 0:
            for line in agy_models_out.splitlines():
                # `agy models` writes ID<TAB>display name to stdout.
                model_id, sep, label = line.strip().partition("\t")
                if re.fullmatch(r"[a-z0-9][a-z0-9._-]*", model_id) and (sep or "-" in model_id):
                    agy_models_extra.append({"id": model_id, "label": label.strip() or model_id})

        cache_key = ea.scoped("agy_last_discovered_models", ea.active(self.db, "agy"))
        if agy_models_extra:
            agy_logged_in = True
            agy_detail = "AGY 已授权就绪"
            if agy_models_extra != self.db.get_setting(cache_key):
                self.db.set_setting(cache_key, agy_models_extra)
        else:
            # Cached model names are for selection only, not evidence of login.
            agy_models_extra = self.db.get_setting(cache_key, [])
            if has_local_auth(homes['agy'], 'agy'):
                agy_logged_in = True
                agy_detail = "检测到本地凭据缓存"
            elif agy_models_out:
                agy_detail = agy_models_out.splitlines()[0][:120]

            if agy_models_extra:
                agy_detail += "；模型列表使用上次成功探测的缓存"

        kimi_auth = inspect_kimi_local_auth(homes["kimi"], self.db)
        glm_cfg = get_glm_config(self.db, include_secret=False)

        results: list[dict[str, Any]] = []
        for eid, spec in ENGINE_SPECS.items():
            models = list(spec["preset_models"])
            if eid == "agy" and agy_models_extra:
                seen = {m["id"] for m in models}
                for m in agy_models_extra:
                    if m["id"] not in seen:
                        models.append(m)
                        seen.add(m["id"])

            if bound_status := gb.engine_status(self.db, eid):
                logged, detail = True, bound_status['auth_detail']
                models = bound_status['preset_models']
            elif eid == "codex":
                logged, detail = codex_logged_in, (codex_out.splitlines()[0][:120] if codex_out else "")
            elif eid == "claude":
                logged, detail = claude_logged_in, claude_detail
            elif eid == 'droid':
                logged = has_local_auth(homes[eid], eid)
                detail = '检测到 Factory 凭据' if logged else '未检测到 Factory 凭据'
                discovered = parse_droid_models(droid_help) if droid_rc == 0 else []
                cache_key = 'droid_last_discovered_models'
                if discovered:
                    models = discovered
                    if self.db.get_setting(cache_key) != models:
                        self.db.set_setting(cache_key, models)
                else:
                    cached = self.db.get_setting(cache_key)
                    models = cached or models
                    detail += '；模型目录未读到，使用上次缓存' if cached else '；模型目录未读到，使用 CLI 默认模型'
            elif eid == "kimi":
                logged, detail = bool(kimi_auth["logged_in"]), str(kimi_auth["detail"])
            elif eid == "glm":
                logged = bool(glm_cfg["has_key"])
                detail = (
                    f"已配置智谱 {'国际站 Z.ai' if glm_cfg['site'] == 'intl' else '国内站'} Key ({glm_cfg['masked_key']})"
                    if logged
                    else "待配置智谱 Coding Plan API Key"
                )
            elif eid in ('pi', 'openclaw'):
                state = embedded_engines.status(eid, homes[eid])
                logged, detail = state['logged_in'], state['note']
                cache_key = ea.scoped(f'{eid}_last_discovered_models', accounts[eid])
                cached = self.db.get_setting(cache_key, [])
                discovered = []
                if logged and state['installed']:
                    args, limit, parse = ((['--list-models'], 8.0, embedded_engines.parse_pi_models) if eid == 'pi' else
                                          (['models', 'list', '--json'], 12.0, embedded_engines.parse_openclaw_models))
                    rc, output = await _run_short([spec['binary'], *args], spec['default_exit'], limit)
                    if rc == 0:
                        discovered = parse(output)
                    if discovered and discovered != cached:
                        self.db.set_setting(cache_key, discovered)
                    if not discovered and not cached:
                        detail += '；未读到模型列表，使用原生默认模型'
                if cached and not discovered:
                    detail += '；模型列表使用上次缓存'
                seen = {models[0]['id']}
                ordered = models[:1]
                for model in [*(discovered or cached or []), *models[1:]]:
                    if model['id'] not in seen:
                        ordered.append(model)
                        seen.add(model['id'])
                models = ordered
            elif eid == "muse":
                logged, detail = muse_logged_in, muse_detail
            else:
                logged, detail = agy_logged_in, agy_detail

            results.append(
                {
                    **spec,
                    "preset_models": models,
                    "installed": Path(spec["binary"]).exists(),
                    "logged_in": logged,
                    "auth_detail": detail,
                }
            )

        return results
