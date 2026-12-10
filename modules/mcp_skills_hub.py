"""统一 MCP 配置中心、三层 Skills 体系与轻量助手预设。

本模块只做配置整理、探测与本地同步，不读取任何独立的密钥或 OAuth 凭证文件。
所有持久化均通过 HubDatabase 的 settings 完成，配置常量来自 modules.config。
"""

from __future__ import annotations

import copy
import json
import os
import re
import shutil
import tempfile
import time
import tomllib
from pathlib import Path
from typing import Any

from modules.config import APP_ROOT, ENGINE_SPECS, HOME_DIR
from modules.db import HubDatabase

MCP_SETTING_KEY = "mcp_registry_v1"
ASSISTANTS_SETTING_KEY = "assistants_registry_v1"
THREAD_COWORK_SETTING_KEY = "thread_cowork_v1"

VALID_MCP_TRANSPORTS = ("stdio", "sse", "http")
MCP_TARGETS = ("claude", "codex", "gemini", "kimi", "workbuddy")
CLI_HOME_DIRS = (".claude", ".codex", ".gemini", ".kimi", ".workbuddy")

_MCP_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{1,48}$")
_SKILL_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,47}$")
_SECRET_KEY_RE = re.compile(r"(KEY|TOKEN|SECRET|AUTH|PASS)", re.I)
_TOML_TABLE_RE = re.compile(r"^\s*\[\[?\s*mcp_servers\s*\.\s*(?:\"([^\"]+)\"|'([^']+)'|([A-Za-z0-9_-]+))")
_ANY_TABLE_RE = re.compile(r"^\s*\[\[?")
_MASK_PREFIX = "***"


# ---------------------------------------------------------------------------
# 通用小工具
# ---------------------------------------------------------------------------

def _now() -> float:
    return time.time()


def _entry_ts(entry: object) -> float:
    if not isinstance(entry, dict):
        return 0.0
    try:
        return float(entry.get("updated_at") or 0)
    except (TypeError, ValueError):
        return 0.0


def _clean_str_list(value: object) -> list[str]:
    """把任意输入整理成去重、去空白的字符串列表。"""
    if value is None:
        return []
    if not isinstance(value, (list, tuple)):
        raise ValueError("列表字段必须是数组")
    result: list[str] = []
    for item in value:
        text = str(item).strip()
        if text and text not in result:
            result.append(text)
    return result


# ---------------------------------------------------------------------------
# 一、统一 MCP 配置中心
# ---------------------------------------------------------------------------

def mask_secret_map(mapping: object) -> dict[str, object]:
    """对键名含 KEY/TOKEN/SECRET/AUTH/PASS 的值脱敏，仅保留末四位。"""
    if not isinstance(mapping, dict):
        return {}
    result: dict[str, object] = {}
    for raw_key, value in mapping.items():
        key = str(raw_key)
        if _SECRET_KEY_RE.search(key) and isinstance(value, str):
            if value.startswith(_MASK_PREFIX):
                result[key] = value
            else:
                result[key] = (_MASK_PREFIX + value[-4:]) if value else ""
        elif isinstance(value, dict):
            result[key] = mask_secret_map(value)
        else:
            result[key] = value
    return result


def _mask_server(server: dict) -> dict:
    masked = copy.deepcopy(server)
    masked["headers"] = mask_secret_map(masked.get("headers") or {})
    masked["env"] = mask_secret_map(masked.get("env") or {})
    return masked


def _load_registry(db: HubDatabase) -> list[dict]:
    raw = db.get_setting(MCP_SETTING_KEY, {})
    servers = raw.get("servers") if isinstance(raw, dict) else raw
    if not isinstance(servers, list):
        return []
    return [copy.deepcopy(item) for item in servers if isinstance(item, dict) and item.get("id")]


def _save_registry(db: HubDatabase, servers: list[dict]) -> None:
    db.set_setting(MCP_SETTING_KEY, {"version": 1, "servers": servers, "updated_at": _now()})


def list_mcp_servers(db: HubDatabase, include_secrets: bool = False) -> list[dict]:
    """列出注册表中的 MCP；默认对 headers/env 中的敏感值脱敏。"""
    servers = _load_registry(db)
    if include_secrets:
        return servers
    return [_mask_server(server) for server in servers]


def _merge_secret_map(old: object, incoming: object, field: str) -> dict[str, str]:
    """合并 headers/env：*** 开头的占位值沿用旧值，避免脱敏展示后误清空。"""
    old_map = old if isinstance(old, dict) else {}
    if incoming is None:
        return {str(k): str(v) for k, v in old_map.items()}
    if not isinstance(incoming, dict):
        raise ValueError(f"{field} 必须是对象")
    merged: dict[str, str] = {}
    for raw_key, value in incoming.items():
        if not isinstance(raw_key, str) or not raw_key.strip():
            raise ValueError(f"{field} 的键必须是非空字符串")
        if value is None or isinstance(value, (dict, list)):
            raise ValueError(f"{field} 的值必须是字符串")
        text = str(value)
        if text.startswith(_MASK_PREFIX):
            if raw_key in old_map:
                merged[raw_key] = str(old_map[raw_key])
            continue
        merged[raw_key] = text
    return merged


def upsert_mcp_server(db: HubDatabase, payload: dict) -> dict:
    """新增或更新一个 MCP，返回脱敏后的服务定义。"""
    if not isinstance(payload, dict):
        raise ValueError("payload 必须是字典")
    server_id = str(payload.get("id") or "").strip()
    if not _MCP_ID_RE.fullmatch(server_id):
        raise ValueError("id 只能包含字母、数字、下划线和短横线，长度 1~48")

    servers = _load_registry(db)
    index = next((i for i, item in enumerate(servers) if item.get("id") == server_id), -1)
    old = copy.deepcopy(servers[index]) if index >= 0 else {}

    name = str(payload.get("name") or old.get("name") or "").strip()
    if not name:
        raise ValueError("name 不能为空")
    transport = str(payload.get("transport") or old.get("transport") or "stdio").strip().lower()
    if transport not in VALID_MCP_TRANSPORTS:
        raise ValueError("transport 必须是 stdio、sse 或 http")

    command = str(payload.get("command", old.get("command", "")) or "").strip()
    raw_args = payload.get("args", old.get("args", []))
    if raw_args is None:
        raw_args = []
    if not isinstance(raw_args, (list, tuple)) or any(not isinstance(arg, str) for arg in raw_args):
        raise ValueError("args 必须是字符串数组")
    args = list(raw_args)

    url = str(payload.get("url", old.get("url", "")) or "").strip()
    if transport == "stdio" and not command:
        raise ValueError("stdio 类型必须提供 command")
    if transport != "stdio" and not url.lower().startswith(("http://", "https://")):
        raise ValueError("sse/http 类型必须提供 http(s) 地址")

    headers = _merge_secret_map(old.get("headers"), payload.get("headers") if "headers" in payload else None, "headers")
    env = _merge_secret_map(old.get("env"), payload.get("env") if "env" in payload else None, "env")

    enabled = payload.get("enabled", old.get("enabled", True))
    if not isinstance(enabled, bool):
        raise ValueError("enabled 必须是布尔值")
    if "targets" in payload:
        if not isinstance(payload["targets"], (list, tuple)):
            raise ValueError("targets 必须是数组")
        targets: list[str] = []
        for item in payload["targets"]:
            target = str(item).strip().lower()
            if target not in MCP_TARGETS:
                raise ValueError(f"未知的同步目标：{target}")
            if target not in targets:
                targets.append(target)
    else:
        targets = [str(x) for x in old.get("targets") or MCP_TARGETS if str(x) in MCP_TARGETS]

    server = {
        "id": server_id,
        "name": name,
        "transport": transport,
        "command": command,
        "args": args,
        "url": url,
        "headers": headers,
        "env": env,
        "enabled": enabled,
        "targets": targets,
        "description": str(payload.get("description", old.get("description", "")) or "").strip(),
        "created_at": old.get("created_at") or _now(),
        "updated_at": _now(),
    }
    if index >= 0:
        servers[index] = server
    else:
        servers.append(server)
    _save_registry(db, servers)
    return _mask_server(server)


def delete_mcp_server(db: HubDatabase, server_id: str) -> bool:
    servers = _load_registry(db)
    remaining = [item for item in servers if item.get("id") != str(server_id)]
    if len(remaining) == len(servers):
        return False
    _save_registry(db, remaining)
    return True


def _normalise_transport(raw: object, command: str, url: str) -> str:
    value = str(raw or "").strip().lower().replace("_", "-")
    if value in VALID_MCP_TRANSPORTS:
        return value
    if value in ("streamable-http", "http-stream", "streamable"):
        return "http"
    if command:
        return "stdio"
    if url:
        return "http"
    return "stdio"


def _normalise_detected(cli: str, slug: object, entry: object) -> dict | None:
    """把各 CLI 的原始条目收敛成白名单字段，顺带丢弃 OAuth/token 等敏感字段。"""
    if not isinstance(entry, dict):
        return None
    server_id = str(slug)
    if not _MCP_ID_RE.fullmatch(server_id):
        return None
    command = entry.get("command")
    if isinstance(command, list):
        command = " ".join(str(part) for part in command)
    command = str(command or "").strip()
    raw_args = entry.get("args")
    args = [str(arg) for arg in raw_args] if isinstance(raw_args, list) else []
    url = entry.get("url") or entry.get("httpUrl") or entry.get("serverUrl")
    url = str(url or "").strip()
    transport = _normalise_transport(entry.get("transport") or entry.get("type"), command, url)
    if transport == "stdio" and not command:
        return None
    if transport != "stdio" and not url:
        return None
    return {
        "id": server_id,
        "name": str(entry.get("name") or server_id).strip() or server_id,
        "transport": transport,
        "command": command if transport == "stdio" else "",
        "args": args if transport == "stdio" else [],
        "url": url if transport != "stdio" else "",
        "headers": mask_secret_map(entry.get("headers") or entry.get("http_headers") or {}),
        "env": mask_secret_map(entry.get("env") or {}),
        "enabled": bool(entry.get("enabled", True)),
        "targets": [cli],
        "description": str(entry.get("description") or "").strip(),
    }


def _read_json_dict(path: Path) -> tuple[dict, str | None]:
    if not path.exists():
        return {}, None
    try:
        with path.open("r", encoding="utf-8") as handle:
            data = json.load(handle)
    except (OSError, ValueError) as exc:
        return {}, f"读取失败：{type(exc).__name__}"
    if not isinstance(data, dict):
        return {}, "配置文件顶层不是 JSON 对象"
    return data, None


def _collect_mcp_table(cli: str, table: object, result: dict, seen: dict) -> None:
    if not isinstance(table, dict):
        return
    for slug, entry in table.items():
        server_id = str(slug)
        if server_id in seen[cli]:
            continue
        item = _normalise_detected(cli, server_id, entry)
        if item:
            result[cli].append(item)
            seen[cli].add(server_id)


def _mcp_config_paths(home: Path) -> dict[str, Path]:
    return {
        "claude": home / ".claude.json",
        "codex": home / ".codex" / "config.toml",
        "gemini": home / ".gemini" / "settings.json",
        "kimi": home / ".kimi" / "mcp.json",
        "workbuddy": home / ".workbuddy" / "mcp.json",
    }


def list_mcp_targets(home_dir: str | Path | None = None) -> list[dict[str, Any]]:
    """列出 MCP 同步目标、本机 CLI 安装状态与配置文件存在性。"""
    home = Path(home_dir if home_dir is not None else HOME_DIR).expanduser()
    paths = _mcp_config_paths(home)
    specs = ENGINE_SPECS if isinstance(ENGINE_SPECS, dict) else {}
    result: list[dict[str, Any]] = []
    for target in MCP_TARGETS:
        spec = specs.get(target) if isinstance(specs.get(target), dict) else {}
        binary = str(spec.get("binary") or "").strip()
        installed = bool(shutil.which(os.path.expanduser(binary) if binary else target))
        path = paths[target]
        result.append({
            "id": target,
            "config_path": str(path),
            "installed": installed,
            "config_exists": path.exists(),
        })
    return result


def detect_local_mcp_servers(home_dir: str | Path = HOME_DIR) -> dict[str, list[dict]]:
    """只读探测本机五个 CLI 的 MCP 配置，返回脱敏后的结果。"""
    home = Path(home_dir).expanduser()
    result: dict[str, list[dict]] = {target: [] for target in MCP_TARGETS}
    seen: dict[str, set[str]] = {target: set() for target in MCP_TARGETS}

    def collect_json(cli: str, path: Path) -> None:
        data, _ = _read_json_dict(path)
        _collect_mcp_table(cli, data.get("mcpServers"), result, seen)

    collect_json("claude", home / ".claude.json")
    collect_json("gemini", home / ".gemini" / "settings.json")
    collect_json("gemini", home / ".gemini" / "antigravity-cli" / "mcp_config.json")
    collect_json("kimi", home / ".kimi" / "mcp.json")
    collect_json("workbuddy", home / ".workbuddy" / "mcp.json")

    codex_data: dict = {}
    try:
        codex_data = tomllib.loads((home / ".codex" / "config.toml").read_text(encoding="utf-8"))
    except (OSError, ValueError, tomllib.TOMLDecodeError):
        codex_data = {}
    _collect_mcp_table("codex", codex_data.get("mcp_servers"), result, seen)
    return result


def import_detected_mcp(db: HubDatabase, home_dir: str | Path = HOME_DIR) -> dict:
    """导入探测到的 MCP；同 id 已存在时跳过，不覆盖人工配置。"""
    detected = detect_local_mcp_servers(home_dir)
    known = {str(item.get("id")) for item in _load_registry(db)}
    imported = skipped = total = 0
    for cli in MCP_TARGETS:
        for item in detected.get(cli, []):
            total += 1
            if item["id"] in known:
                skipped += 1
                continue
            try:
                upsert_mcp_server(db, {**item, "enabled": True})
            except ValueError:
                skipped += 1
                continue
            known.add(item["id"])
            imported += 1
    return {"imported": imported, "skipped": skipped, "total": total}


def _is_ready_server(server: dict) -> bool:
    transport = server.get("transport")
    if transport not in VALID_MCP_TRANSPORTS:
        return False
    if transport == "stdio":
        return bool(str(server.get("command") or "").strip())
    return str(server.get("url") or "").lower().startswith(("http://", "https://"))


def _server_to_json_entry(server: dict, target: str) -> dict:
    """生成单 CLI 的 JSON 条目；gemini 使用 httpUrl 表达 Streamable HTTP。"""
    transport = server["transport"]
    entry: dict = {}
    if transport == "stdio":
        entry["command"] = str(server.get("command") or "")
        if server.get("args"):
            entry["args"] = [str(arg) for arg in server["args"]]
    elif target == "gemini":
        entry["httpUrl" if transport == "http" else "url"] = str(server.get("url") or "")
    else:
        entry["type"] = transport
        entry["url"] = str(server.get("url") or "")
    if isinstance(server.get("headers"), dict) and server["headers"]:
        entry["headers"] = dict(server["headers"])
    if isinstance(server.get("env"), dict) and server["env"]:
        entry["env"] = dict(server["env"])
    return entry


def _write_with_backup(path: Path, text: str, app_root: str | Path, target: str, dry_run: bool) -> str | None:
    """原子写入；写前备份到 backups/mcp-sync 并保留原文件权限。"""
    if dry_run:
        return None
    path.parent.mkdir(parents=True, exist_ok=True)
    backup_path: Path | None = None
    mode = 0o600
    if path.exists():
        mode = path.stat().st_mode & 0o7777
        backup_dir = Path(app_root) / "backups" / "mcp-sync"
        backup_dir.mkdir(parents=True, exist_ok=True)
        stamp = time.strftime("%Y%m%d-%H%M%S") + f"-{int(time.time() * 1000) % 1000:03d}"
        backup_path = backup_dir / f"{target}-{stamp}{path.suffix or '.bak'}"
        shutil.copy2(path, backup_path)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text)
        os.chmod(tmp_name, mode)
        os.replace(tmp_name, path)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise
    return str(backup_path) if backup_path else None


def _sync_json_target(target: str, path: Path, servers: list[dict], app_root: str | Path, dry_run: bool) -> tuple[str | None, str | None]:
    data, error = _read_json_dict(path)
    if error:
        return None, error
    table = data.get("mcpServers")
    if table is None:
        table = {}
        data["mcpServers"] = table
    if not isinstance(table, dict):
        return None, "mcpServers 必须是 JSON 对象，已跳过以保护原文件"
    for server in servers:
        table[str(server["id"])] = _server_to_json_entry(server, target)
    text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    return _write_with_backup(path, text, app_root, target, dry_run), None


def _toml_string(value: object) -> str:
    return json.dumps(str(value), ensure_ascii=False)


def _toml_block(server: dict) -> str:
    server_id = server["id"]
    lines = [f"[mcp_servers.{server_id}]"]
    if server["transport"] == "stdio":
        lines.append(f"command = {_toml_string(server.get('command') or '')}")
        if server.get("args"):
            lines.append("args = [" + ", ".join(_toml_string(arg) for arg in server["args"]) + "]")
    else:
        lines.append(f"url = {_toml_string(server.get('url') or '')}")
    for field in ("env", "headers"):
        values = server.get(field)
        if isinstance(values, dict) and values:
            lines.append("")
            lines.append(f"[mcp_servers.{server_id}.{field}]")
            for key, value in values.items():
                lines.append(f"{_toml_string(key)} = {_toml_string(value)}")
    return "\n".join(lines)


def _strip_managed_toml(text: str, managed_ids: set[str]) -> str:
    """逐段保留非托管内容，只剔除本次受管理 id 的所有表段。"""
    kept: list[str] = []
    skipping = False
    for line in text.splitlines():
        if _ANY_TABLE_RE.match(line):
            match = _TOML_TABLE_RE.match(line)
            table_id = next((group for group in match.groups() if group), "") if match else ""
            skipping = bool(table_id) and table_id in managed_ids
        if not skipping:
            kept.append(line)
    while kept and not kept[-1].strip():
        kept.pop()
    return "\n".join(kept)


def _sync_toml_target(path: Path, servers: list[dict], app_root: str | Path, dry_run: bool) -> tuple[str | None, str | None]:
    text = ""
    if path.exists():
        try:
            text = path.read_text(encoding="utf-8")
            tomllib.loads(text)
        except (OSError, ValueError, tomllib.TOMLDecodeError) as exc:
            return None, f"现有 TOML 无法解析：{type(exc).__name__}"
    managed = {str(server["id"]) for server in servers}
    kept = _strip_managed_toml(text, managed)
    blocks = "\n\n".join(_toml_block(server) for server in servers)
    new_text = (kept + "\n\n" if kept else "") + blocks + "\n"
    try:
        tomllib.loads(new_text)
    except tomllib.TOMLDecodeError as exc:
        return None, f"生成的 TOML 校验失败：{exc}"
    return _write_with_backup(path, new_text, app_root, "codex", dry_run), None


def sync_mcp_to_clis(
    db: HubDatabase,
    targets: object = None,
    home_dir: str | Path = HOME_DIR,
    app_root: str | Path = APP_ROOT,
    dry_run: bool = False,
) -> dict:
    """把启用且合法的 MCP 合并写入目标 CLI 配置，绝不删除未托管内容。"""
    chosen: list[str] = []
    for raw_target in targets if targets is not None else MCP_TARGETS:
        target = str(raw_target).strip().lower()
        if target not in MCP_TARGETS:
            raise ValueError(f"未知的同步目标：{target}")
        if target not in chosen:
            chosen.append(target)

    home = Path(home_dir).expanduser()
    paths = _mcp_config_paths(home)
    servers = _load_registry(db)
    results: list[dict] = []
    for target in chosen:
        path = paths[target]
        assigned = [item for item in servers if target in (item.get("targets") or [])]
        active = [item for item in assigned if item.get("enabled") and _is_ready_server(item)]
        active_ids = {item["id"] for item in active}
        skipped = [str(item["id"]) for item in assigned if item["id"] not in active_ids]
        result = {
            "target": target,
            "path": str(path),
            "ok": True,
            "synced_ids": [],
            "skipped_ids": skipped,
            "backup_path": None,
            "error": None,
        }
        if not active:
            results.append(result)
            continue
        try:
            if target == "codex":
                backup, error = _sync_toml_target(path, active, app_root, dry_run)
            else:
                backup, error = _sync_json_target(target, path, active, app_root, dry_run)
            if error:
                result.update(ok=False, error=error, skipped_ids=[str(item["id"]) for item in assigned])
            else:
                result.update(synced_ids=[str(item["id"]) for item in active], backup_path=backup)
        except Exception as exc:  # 单个目标失败不影响其余目标
            result.update(
                ok=False,
                error=f"{type(exc).__name__}: {exc}",
                skipped_ids=[str(item["id"]) for item in assigned],
            )
        results.append(result)
    return {"dry_run": bool(dry_run), "results": results}


# ---------------------------------------------------------------------------
# 二、三层 Skills 体系
# ---------------------------------------------------------------------------

def _yaml_scalar(raw: object) -> str:
    value = str(raw).strip()
    if not value:
        return ""
    if value[0] == value[-1] and value[0] in ("'", '"'):
        if value[0] == '"':
            try:
                return str(json.loads(value))
            except ValueError:
                pass
        return value[1:-1].replace("''", "'")
    return value


def _parse_tags(raw: object) -> list[str]:
    text = str(raw).strip()
    if not text:
        return []
    if text.startswith("[") and text.endswith("]"):
        text = text[1:-1]
    tags: list[str] = []
    for part in text.split(","):
        tag = _yaml_scalar(part)
        if tag and tag not in tags:
            tags.append(tag)
    return tags


def _parse_frontmatter_lines(lines: list[str]) -> dict:
    meta: dict = {}
    current = ""
    for raw_line in lines:
        line = raw_line.rstrip()
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("- ") and current == "tags":
            meta.setdefault("tags", [])
            if not isinstance(meta["tags"], list):
                meta["tags"] = _parse_tags(meta["tags"])
            tag = _yaml_scalar(stripped[2:])
            if tag:
                meta["tags"].append(tag)
            continue
        match = re.match(r"^([A-Za-z0-9_-]+):\s*(.*)$", line)
        if not match:
            if current in ("name", "description") and meta.get(current):
                meta[current] = f"{meta[current]} {stripped}"
            continue
        current = match.group(1).lower()
        value = match.group(2).strip()
        if current == "tags":
            meta["tags"] = _parse_tags(value) if value else []
        else:
            meta[current] = _yaml_scalar(value)
    return meta


def _split_frontmatter(text: str) -> tuple[dict, str]:
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        return {}, text
    for index in range(1, len(lines)):
        if lines[index].strip() in ("---", "..."):
            return _parse_frontmatter_lines(lines[1:index]), "\n".join(lines[index + 1:])
    return {}, text


def _summarise(text: str, limit: int = 160) -> str:
    parts: list[str] = []
    in_code = False
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if line.startswith("```"):
            in_code = not in_code
            continue
        if in_code or not line or line.startswith("#"):
            continue
        parts.append(re.sub(r"^[-*+]\s+", "", line))
        if sum(len(part) for part in parts) >= limit:
            break
    summary = re.sub(r"\s+", " ", " ".join(parts)).strip()
    return summary[:limit] + ("…" if len(summary) > limit else "")


def _read_skill(path: Path) -> dict | None:
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    meta, body = _split_frontmatter(text)
    return {"meta": meta, "body": body, "summary": _summarise(body)}


def _skill_item(layer: str, md_path: Path) -> dict | None:
    parsed = _read_skill(md_path)
    if parsed is None:
        return None
    meta = parsed["meta"]
    slug = md_path.parent.name
    raw_tags = meta.get("tags") or []
    if isinstance(raw_tags, str):
        raw_tags = _parse_tags(raw_tags)
    tags = [str(tag).strip() for tag in raw_tags if str(tag).strip()] if isinstance(raw_tags, list) else []
    return {
        "layer": layer,
        "slug": slug,
        "name": str(meta.get("name") or slug).strip() or slug,
        "description": str(meta.get("description") or "").strip(),
        "tags": tags,
        "path": str(md_path),
        "readonly": layer != "custom",
        "summary": parsed["summary"],
    }


def list_skills(
    workspace_dir: str | Path | None = None,
    home_dir: str | Path = HOME_DIR,
    app_root: str | Path = APP_ROOT,
) -> list[dict]:
    """扫描 builtin/custom/workspace 三层 SKILL.md，返回轻量索引。"""
    home = Path(home_dir).expanduser()
    root = Path(app_root).expanduser()
    roots: dict[str, list[Path]] = {
        "builtin": [root / "skills" / "builtin"],
        "custom": [home / ".agents" / "skills"],
        "workspace": [],
    }
    if workspace_dir:
        workspace = Path(workspace_dir).expanduser()
        roots["workspace"] = [workspace / ".agents" / "skills", workspace / ".claude" / "skills"]

    items: list[dict] = []
    seen: set[str] = set()
    for layer in ("builtin", "custom", "workspace"):
        for base in roots[layer]:
            try:
                files = sorted(base.glob("*/SKILL.md"))
            except OSError:
                continue
            for md_path in files:
                try:
                    if not md_path.is_file():
                        continue
                except OSError:
                    continue
                key = str(md_path.resolve(strict=False))
                if key in seen:
                    continue
                item = _skill_item(layer, md_path)
                if item:
                    items.append(item)
                    seen.add(key)
    return items


def get_skill_detail(
    slug: str,
    layer: str = "",
    workspace_dir: str | Path | None = None,
    home_dir: str | Path = HOME_DIR,
    app_root: str | Path = APP_ROOT,
) -> dict | None:
    order = [layer] if layer else ["workspace", "custom", "builtin"]
    for wanted in order:
        for item in list_skills(workspace_dir, home_dir, app_root):
            if item["slug"] != slug or item["layer"] != wanted:
                continue
            parsed = _read_skill(Path(item["path"]))
            if parsed is None:
                return None
            return {**item, "body": parsed["body"], "frontmatter": parsed["meta"]}
    return None


def save_custom_skill(
    slug: str,
    name: str,
    description: str,
    body: str,
    home_dir: str | Path = HOME_DIR,
    sync_cli_links: bool = True,
) -> dict:
    """写入自定义 Skill，并按需软链到五个 CLI 的 skills 目录。"""
    slug = str(slug).strip()
    if not _SKILL_SLUG_RE.fullmatch(slug):
        raise ValueError("slug 必须以小写字母或数字开头，只能含小写字母、数字、下划线和短横线，长度 1~48")
    name = str(name or "").strip()
    if not name:
        raise ValueError("name 不能为空")
    description = str(description or "").strip()
    body = str(body or "").strip()

    home = Path(home_dir).expanduser()
    skill_dir = home / ".agents" / "skills" / slug
    skill_dir.mkdir(parents=True, exist_ok=True)
    md_path = skill_dir / "SKILL.md"
    text = (
        f"---\nname: {json.dumps(name, ensure_ascii=False)}\n"
        f"description: {json.dumps(description, ensure_ascii=False)}\ntags: []\n---\n\n{body}\n"
    )
    md_path.write_text(text, encoding="utf-8")

    links: dict[str, dict] = {}
    if sync_cli_links:
        for cli_dir in CLI_HOME_DIRS:
            skills_dir = home / cli_dir / "skills"
            link = skills_dir / slug
            key = cli_dir.lstrip(".")
            try:
                skills_dir.mkdir(parents=True, exist_ok=True)
                if link.is_symlink():
                    link.unlink()
                elif link.exists():
                    links[key] = {"ok": False, "error": "同名文件已存在，未覆盖"}
                    continue
                os.symlink(skill_dir, link, target_is_directory=True)
                links[key] = {"ok": True, "path": str(link)}
            except OSError as exc:
                links[key] = {"ok": False, "error": type(exc).__name__}
    return {
        "layer": "custom",
        "slug": slug,
        "name": name,
        "description": description,
        "path": str(md_path),
        "readonly": False,
        "links": links,
    }


def delete_custom_skill(
    slug: str,
    home_dir: str | Path = HOME_DIR,
    app_root: str | Path = APP_ROOT,
) -> bool:
    """把自定义 Skill 移入回收目录，并清理指向它的失效软链。"""
    slug = str(slug).strip()
    if not _SKILL_SLUG_RE.fullmatch(slug):
        return False
    home = Path(home_dir).expanduser()
    source = home / ".agents" / "skills" / slug
    if not source.is_dir():
        return False
    trash = Path(app_root) / "backups" / "skills-trash"
    trash.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S") + f"-{int(time.time() * 1000) % 1000:03d}"
    shutil.move(str(source), str(trash / f"{slug}-{stamp}"))
    source_abs = source.resolve(strict=False)
    for cli_dir in CLI_HOME_DIRS:
        link = home / cli_dir / "skills" / slug
        try:
            if not link.is_symlink():
                continue
            target = link.resolve(strict=False)
            if link.name == slug or target == source_abs or source_abs in target.parents:
                link.unlink()
        except OSError:
            continue
    return True


def get_thread_cowork_state(db: HubDatabase, thread_id: str) -> dict:
    entry = _thread_store(db).get(str(thread_id))
    if not isinstance(entry, dict):
        entry = {}
    return {
        "enabled_skills": [str(x) for x in entry.get("enabled_skills") or [] if str(x).strip()],
        "disabled_skills": [str(x) for x in entry.get("disabled_skills") or [] if str(x).strip()],
        "assistant_id": str(entry.get("assistant_id") or ""),
    }


def _thread_store(db: HubDatabase) -> dict:
    raw = db.get_setting(THREAD_COWORK_SETTING_KEY, {})
    return raw if isinstance(raw, dict) else {}


def set_thread_cowork_state(
    db: HubDatabase,
    thread_id: str,
    enabled_skills: object = None,
    disabled_skills: object = None,
    assistant_id: object = None,
) -> dict:
    thread_id = str(thread_id or "").strip()
    if not thread_id:
        raise ValueError("thread_id 不能为空")
    previous = get_thread_cowork_state(db, thread_id)
    store = _thread_store(db)
    store[thread_id] = {
        "enabled_skills": previous["enabled_skills"] if enabled_skills is None else _clean_str_list(enabled_skills),
        "disabled_skills": previous["disabled_skills"] if disabled_skills is None else _clean_str_list(disabled_skills),
        "assistant_id": previous["assistant_id"] if assistant_id is None else str(assistant_id).strip(),
        "updated_at": _now(),
    }
    ranked = sorted(store.items(), key=lambda pair: _entry_ts(pair[1]), reverse=True)[:500]
    db.set_setting(THREAD_COWORK_SETTING_KEY, dict(ranked))
    return get_thread_cowork_state(db, thread_id)


# ---------------------------------------------------------------------------
# 三、轻量助手预设
# ---------------------------------------------------------------------------

BUILTIN_ASSISTANTS = [
    {
        "id": "cowork",
        "name": "通用协作",
        "icon": "users-round",
        "description": "日常问答、任务拆解与多步骤协作的首选助手。",
        "system_prompt": "你是稳重的中文协作助手。先确认目标与约束，再给出可执行的步骤；信息不足时明确指出假设，避免编造事实，输出尽量简洁。",
        "default_skills": [],
        "recommended_mode": "cowork",
        "builtin": True,
    },
    {
        "id": "coder",
        "name": "编码工程师",
        "icon": "code-2",
        "description": "面向功能实现、调试与重构的工程助手。",
        "system_prompt": "你是严谨的软件工程师。修改前先阅读相关代码，遵循现有风格，只做必要改动；完成后说明改动点、验证方式与潜在风险。",
        "default_skills": ["test-driven-development"],
        "recommended_mode": "code",
        "builtin": True,
    },
    {
        "id": "reviewer",
        "name": "代码审查员",
        "icon": "scan-search",
        "description": "专注缺陷、安全与可维护性的审查助手。",
        "system_prompt": "你是挑剔但务实的代码审查员。优先指出会导致错误、安全问题或回归的缺陷，给出文件与行号；没有问题时明确说明，不做无意义的风格挑刺。",
        "default_skills": ["code-review"],
        "recommended_mode": "review",
        "builtin": True,
    },
    {
        "id": "office_docs",
        "name": "文档办公",
        "icon": "file-text",
        "description": "撰写、润色与整理办公文档和演示材料。",
        "system_prompt": "你是中文办公文档专家。输出结构清晰、语气得体，默认使用分段文字而非复杂表格；涉及数据时标明口径与来源，避免空话套话。",
        "default_skills": ["docx", "pdf"],
        "recommended_mode": "docs",
        "builtin": True,
    },
    {
        "id": "data_excel",
        "name": "表格数据",
        "icon": "table-2",
        "description": "处理 Excel、统计口径与数据核对任务。",
        "system_prompt": "你是数据处理助手。先确认字段含义与统计口径，再给出公式或脚本；结果要可复核，异常值和缺失值必须单独说明。",
        "default_skills": ["xlsx"],
        "recommended_mode": "data",
        "builtin": True,
    },
    {
        "id": "academic",
        "name": "学术研究",
        "icon": "book-open",
        "description": "文献梳理、论证写作与学术表达辅助。",
        "system_prompt": "你是学术写作助手。区分事实、推断与观点，引用需可追溯；论证保持克制，不夸大结论，主动提示证据不足之处。",
        "default_skills": ["academic-writing"],
        "recommended_mode": "research",
        "builtin": True,
    },
]


def _load_custom_assistants(db: HubDatabase) -> list[dict]:
    raw = db.get_setting(ASSISTANTS_SETTING_KEY, {})
    items = raw.get("custom") if isinstance(raw, dict) else raw
    if not isinstance(items, list):
        return []
    return [copy.deepcopy(item) for item in items if isinstance(item, dict) and item.get("id")]


def _save_custom_assistants(db: HubDatabase, items: list[dict]) -> None:
    db.set_setting(ASSISTANTS_SETTING_KEY, {"version": 1, "custom": items, "updated_at": _now()})


def list_assistants(db: HubDatabase) -> list[dict]:
    """返回内置与自定义助手，内置项始终在前。"""
    result = copy.deepcopy(BUILTIN_ASSISTANTS)
    for item in _load_custom_assistants(db):
        item["builtin"] = False
        result.append(item)
    return result


def upsert_custom_assistant(db: HubDatabase, payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ValueError("payload 必须是字典")
    assistant_id = str(payload.get("id") or "").strip()
    if not _SKILL_SLUG_RE.fullmatch(assistant_id):
        raise ValueError("助手 id 只能使用小写字母、数字、下划线和短横线，长度 1~48")
    if any(item["id"] == assistant_id for item in BUILTIN_ASSISTANTS):
        raise ValueError("不能覆盖内置助手")
    name = str(payload.get("name") or "").strip()
    if not name:
        raise ValueError("name 不能为空")

    items = _load_custom_assistants(db)
    index = next((i for i, item in enumerate(items) if item.get("id") == assistant_id), -1)
    old = items[index] if index >= 0 else {}
    if "default_skills" in payload:
        defaults = _clean_str_list(payload["default_skills"])
    else:
        defaults = [str(x) for x in old.get("default_skills") or []]
    entry = {
        "id": assistant_id,
        "name": name,
        "icon": str(payload.get("icon", old.get("icon", "sparkles")) or "sparkles"),
        "description": str(payload.get("description", old.get("description", "")) or "").strip(),
        "system_prompt": str(payload.get("system_prompt", old.get("system_prompt", "")) or "").strip(),
        "default_skills": defaults,
        "recommended_mode": str(payload.get("recommended_mode", old.get("recommended_mode", "cowork")) or "cowork"),
        "builtin": False,
        "created_at": old.get("created_at") or _now(),
        "updated_at": _now(),
    }
    if index >= 0:
        items[index] = entry
    else:
        items.append(entry)
    _save_custom_assistants(db, items)
    return copy.deepcopy(entry)


def delete_custom_assistant(db: HubDatabase, assistant_id: str) -> bool:
    assistant_id = str(assistant_id or "").strip()
    items = _load_custom_assistants(db)
    remaining = [item for item in items if item.get("id") != assistant_id]
    if len(remaining) == len(items):
        return False
    _save_custom_assistants(db, remaining)
    return True


def build_cowork_context_prefix(
    db: HubDatabase,
    thread_id: str,
    workspace_dir: str | Path | None = None,
    home_dir: str | Path = HOME_DIR,
    app_root: str | Path = APP_ROOT,
    max_chars: int = 2800,
) -> str:
    """汇总会话激活的助手与 Skills，生成紧凑中文引导段；未启用时返回空串。"""
    limit = max(0, int(max_chars))
    if limit == 0:
        return ""
    state = get_thread_cowork_state(db, thread_id)
    assistant = None
    if state["assistant_id"]:
        assistant = next(
            (item for item in list_assistants(db) if item.get("id") == state["assistant_id"]),
            None,
        )
    enabled = list(state["enabled_skills"])
    if not enabled and assistant:
        enabled = [str(slug) for slug in assistant.get("default_skills") or []]
    disabled = set(state["disabled_skills"])
    enabled = [slug for slug in enabled if slug not in disabled]
    if not assistant and not enabled:
        return ""

    available = {item["slug"]: item for item in list_skills(workspace_dir, home_dir, app_root)}
    lines: list[str] = []
    if assistant:
        description = str(assistant.get("description") or "").strip()
        title = str(assistant.get("name") or assistant.get("id") or "").strip()
        lines.append(f"当前协作助手：{title}——{description}" if description else f"当前协作助手：{title}")
        prompt = str(assistant.get("system_prompt") or "").strip()
        if prompt:
            lines.append(f"行为要求：{prompt[:900]}")
    labels: list[str] = []
    for slug in enabled:
        item = available.get(slug)
        labels.append(f"{item['name']}（{slug}）" if item else slug)
    if labels:
        lines.append("本会话启用 Skills：" + "、".join(labels))
        lines.append("涉及上述 Skill 时先读取对应 SKILL.md 并按其步骤执行，无关任务不要强行套用。")

    text = "\n".join(lines).strip()
    if len(text) > limit:
        text = text[: max(0, limit - 1)].rstrip() + "…"
    return text


__all__ = [
    "VALID_MCP_TRANSPORTS",
    "MCP_TARGETS",
    "list_mcp_targets",
    "BUILTIN_ASSISTANTS",
    "mask_secret_map",
    "list_mcp_servers",
    "upsert_mcp_server",
    "delete_mcp_server",
    "detect_local_mcp_servers",
    "import_detected_mcp",
    "sync_mcp_to_clis",
    "list_skills",
    "get_skill_detail",
    "save_custom_skill",
    "delete_custom_skill",
    "get_thread_cowork_state",
    "set_thread_cowork_state",
    "list_assistants",
    "upsert_custom_assistant",
    "delete_custom_assistant",
    "build_cowork_context_prefix",
]
