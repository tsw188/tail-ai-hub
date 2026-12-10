"""modules/mcp_skills_hub.py 单元测试。

全部用例只操作 tmp_path 假 HOME 与临时 HubDatabase，不触碰真实 home 目录。
"""

from __future__ import annotations

import json
import tomllib
from pathlib import Path

import pytest

from modules import mcp_skills_hub as hub
from modules.db import HubDatabase


@pytest.fixture()
def db(tmp_path):
    database = HubDatabase(tmp_path / "hub.db")
    yield database
    database.close()


@pytest.fixture()
def home(tmp_path):
    path = tmp_path / "home"
    path.mkdir()
    return path


def _write_skill(md_path: Path, name: str, description: str, body: str, tags=()) -> None:
    md_path.parent.mkdir(parents=True, exist_ok=True)
    tag_text = ", ".join(tags)
    md_path.write_text(
        f"---\nname: {name}\ndescription: {description}\ntags: [{tag_text}]\n---\n\n{body}\n",
        encoding="utf-8",
    )


# ---------------------------------------------------------------------------
# 一、MCP CRUD 与脱敏
# ---------------------------------------------------------------------------

def test_mcp_crud_masking_and_masked_update(db):
    stdio = hub.upsert_mcp_server(db, {
        "id": "fs-tools", "name": "文件工具", "transport": "stdio",
        "command": "npx", "args": ["-y", "@demo/fs"],
        "env": {"API_TOKEN": "supersecret1234", "PLAIN": "v1"},
    })
    assert stdio["env"]["API_TOKEN"] == "***1234"
    assert stdio["env"]["PLAIN"] == "v1"

    sse = hub.upsert_mcp_server(db, {
        "id": "remote_sse", "name": "远端 SSE", "transport": "sse",
        "url": "https://example.com/sse",
        "headers": {"Authorization": "Bearer abcdefgh", "X-Source": "demo"},
    })
    assert sse["headers"]["Authorization"] == "***efgh"
    assert sse["headers"]["X-Source"] == "demo"

    http = hub.upsert_mcp_server(db, {
        "id": "remote_http", "name": "远端 HTTP", "transport": "http",
        "url": "https://example.com/mcp", "targets": ["claude", "gemini"],
    })
    assert http["transport"] == "http"
    assert http["targets"] == ["claude", "gemini"]

    listed = {item["id"]: item for item in hub.list_mcp_servers(db)}
    assert listed["fs-tools"]["env"]["API_TOKEN"] == "***1234"
    assert len(listed) == 3

    hub.upsert_mcp_server(db, {"id": "fs-tools", "env": {"API_TOKEN": "***1234", "NEW_TOKEN": "***9999"}})
    raw = {item["id"]: item for item in hub.list_mcp_servers(db, include_secrets=True)}
    assert raw["fs-tools"]["env"]["API_TOKEN"] == "supersecret1234"
    assert "NEW_TOKEN" not in raw["fs-tools"]["env"]
    assert raw["fs-tools"]["name"] == "文件工具"

    assert hub.mask_secret_map({"nested": {"DB_PASS": "abcdefgh"}}) == {"nested": {"DB_PASS": "***efgh"}}
    assert hub.mask_secret_map("not-a-dict") == {}


@pytest.mark.parametrize("payload", [
    {"id": "bad id", "name": "x", "command": "x"},
    {"id": "", "name": "x", "command": "x"},
    {"id": "no-cmd", "name": "x", "transport": "stdio"},
    {"id": "bad-url", "name": "x", "transport": "http", "url": "ftp://example.com"},
    {"id": "bad-target", "name": "x", "command": "x", "targets": ["vim"]},
    {"id": "bad-enabled", "name": "x", "command": "x", "enabled": "yes"},
])
def test_mcp_upsert_rejects_invalid_payload(db, payload):
    with pytest.raises(ValueError):
        hub.upsert_mcp_server(db, payload)


def test_mcp_delete(db):
    hub.upsert_mcp_server(db, {"id": "gone", "name": "待删", "command": "npx"})
    assert hub.delete_mcp_server(db, "gone") is True
    assert hub.delete_mcp_server(db, "gone") is False
    assert hub.list_mcp_servers(db) == []


# ---------------------------------------------------------------------------
# 二、本地探测与导入
# ---------------------------------------------------------------------------

def test_list_mcp_targets_reports_install_and_config_state(tmp_path, home, monkeypatch):
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    for cli in ("claude", "codex", "gemini"):
        binary = bin_dir / cli
        binary.write_text("#!/bin/sh\n", encoding="utf-8")
        binary.chmod(0o755)
    monkeypatch.setenv("PATH", str(bin_dir))
    monkeypatch.setattr(hub, "ENGINE_SPECS", {
        "claude": {"binary": str(bin_dir / "claude")},
        "codex": {"binary": str(bin_dir / "codex")},
    })
    (home / ".claude.json").write_text("{}", encoding="utf-8")
    (home / ".gemini").mkdir()
    (home / ".gemini" / "settings.json").write_text("{}", encoding="utf-8")
    (home / ".kimi").mkdir()
    (home / ".kimi" / "mcp.json").write_text("{}", encoding="utf-8")

    targets = hub.list_mcp_targets(home)

    assert [item["id"] for item in targets] == list(hub.MCP_TARGETS)
    assert targets == [
        {"id": "claude", "config_path": str(home / ".claude.json"), "installed": True, "config_exists": True},
        {"id": "codex", "config_path": str(home / ".codex" / "config.toml"), "installed": True, "config_exists": False},
        {"id": "gemini", "config_path": str(home / ".gemini" / "settings.json"), "installed": True, "config_exists": True},
        {"id": "kimi", "config_path": str(home / ".kimi" / "mcp.json"), "installed": False, "config_exists": True},
        {"id": "workbuddy", "config_path": str(home / ".workbuddy" / "mcp.json"), "installed": False, "config_exists": False},
    ]
    assert "list_mcp_targets" in hub.__all__


def test_list_mcp_targets_defaults_to_home_dir(home, monkeypatch):
    monkeypatch.setattr(hub, "HOME_DIR", home)
    monkeypatch.setattr(hub, "ENGINE_SPECS", {})
    monkeypatch.setattr(hub.shutil, "which", lambda binary: None)

    targets = hub.list_mcp_targets()

    assert len(targets) == len(hub.MCP_TARGETS)
    assert all(not item["installed"] and not item["config_exists"] for item in targets)
    assert targets[0]["config_path"] == str(home / ".claude.json")


def test_detect_local_and_import_dedupe(home, db):
    (home / ".claude.json").write_text(json.dumps({
        "userID": "local-user",
        "projects": {"/tmp/proj": {"allowedTools": []}},
        "mcpServers": {
            "fs": {"command": "npx", "args": ["-y", "@demo/fs"]},
            "web": {
                "type": "sse", "url": "https://example.com/sse",
                "headers": {"Authorization": "Bearer abcdefgh", "X-Source": "demo"},
            },
            "broken": {"type": "sse"},
        },
    }, ensure_ascii=False), encoding="utf-8")
    (home / ".codex").mkdir()
    (home / ".codex" / "config.toml").write_text(
        '[model_providers.demo]\nname = "Demo"\nbase_url = "https://api.example.com/v1"\n\n'
        '[mcp_servers.demo]\ncommand = "uvx"\nargs = ["demo-mcp"]\n',
        encoding="utf-8",
    )

    detected = hub.detect_local_mcp_servers(home)
    assert [item["id"] for item in detected["claude"]] == ["fs", "web"]
    assert detected["claude"][1]["headers"]["Authorization"] == "***efgh"
    assert detected["claude"][1]["headers"]["X-Source"] == "demo"
    assert detected["claude"][1]["transport"] == "sse"
    assert detected["codex"][0]["command"] == "uvx"
    assert detected["codex"][0]["targets"] == ["codex"]
    assert detected["kimi"] == [] and detected["workbuddy"] == []

    first = hub.import_detected_mcp(db, home)
    assert first == {"imported": 3, "skipped": 0, "total": 3}
    second = hub.import_detected_mcp(db, home)
    assert second == {"imported": 0, "skipped": 3, "total": 3}
    stored = {item["id"]: item for item in hub.list_mcp_servers(db, include_secrets=True)}
    assert stored["fs"]["targets"] == ["claude"]
    assert stored["demo"]["targets"] == ["codex"]


# ---------------------------------------------------------------------------
# 三、安全同步
# ---------------------------------------------------------------------------

def test_sync_dry_run_then_apply_preserves_fields(tmp_path, home, db):
    app_root = tmp_path / "app"
    app_root.mkdir()
    (home / ".claude.json").write_text(json.dumps({
        "theme": "dark",
        "mcpServers": {"legacy": {"command": "old-cli"}},
    }), encoding="utf-8")
    (home / ".codex").mkdir()
    (home / ".codex" / "config.toml").write_text(
        '[model_providers.demo]\nname = "Demo"\n\n[mcp_servers.legacy]\ncommand = "old-cli"\n',
        encoding="utf-8",
    )
    (home / ".gemini").mkdir()
    (home / ".gemini" / "settings.json").write_text('{"theme": "light"}', encoding="utf-8")

    hub.upsert_mcp_server(db, {
        "id": "fs-tools", "name": "文件", "transport": "stdio",
        "command": "npx", "args": ["-y", "pkg"], "env": {"PLAIN": "v1"},
    })
    hub.upsert_mcp_server(db, {
        "id": "remote_http", "name": "远端", "transport": "http",
        "url": "https://example.com/mcp",
    })

    before_claude = (home / ".claude.json").read_text(encoding="utf-8")
    dry = hub.sync_mcp_to_clis(db, home_dir=home, app_root=app_root, dry_run=True)
    assert dry["dry_run"] is True
    assert all(r["ok"] and r["backup_path"] is None for r in dry["results"])
    assert (home / ".claude.json").read_text(encoding="utf-8") == before_claude
    assert not (home / ".kimi" / "mcp.json").exists()
    assert not (app_root / "backups").exists()

    done = hub.sync_mcp_to_clis(db, home_dir=home, app_root=app_root, dry_run=False)
    assert done["dry_run"] is False
    assert {r["target"] for r in done["results"]} == set(hub.MCP_TARGETS)
    assert all(r["ok"] for r in done["results"])
    for result in done["results"]:
        if result["target"] in ("claude", "codex", "gemini"):
            assert result["backup_path"] and Path(result["backup_path"]).is_file()

    claude = json.loads((home / ".claude.json").read_text(encoding="utf-8"))
    assert claude["theme"] == "dark"
    assert claude["mcpServers"]["legacy"] == {"command": "old-cli"}
    assert claude["mcpServers"]["fs-tools"]["command"] == "npx"
    assert claude["mcpServers"]["remote_http"]["type"] == "http"

    codex_cfg = tomllib.loads((home / ".codex" / "config.toml").read_text(encoding="utf-8"))
    assert codex_cfg["model_providers"]["demo"]["name"] == "Demo"
    assert codex_cfg["mcp_servers"]["legacy"]["command"] == "old-cli"
    assert codex_cfg["mcp_servers"]["fs-tools"]["args"] == ["-y", "pkg"]

    gemini = json.loads((home / ".gemini" / "settings.json").read_text(encoding="utf-8"))
    assert gemini["theme"] == "light"
    assert gemini["mcpServers"]["remote_http"]["httpUrl"] == "https://example.com/mcp"
    assert json.loads((home / ".kimi" / "mcp.json").read_text(encoding="utf-8"))["mcpServers"]["fs-tools"]["command"] == "npx"
    assert json.loads((home / ".workbuddy" / "mcp.json").read_text(encoding="utf-8"))["mcpServers"]["remote_http"]["type"] == "http"

    backups = list((app_root / "backups" / "mcp-sync").iterdir())
    assert {p.name.split("-")[0] for p in backups} == {"claude.json", "codex", "gemini"} or len(backups) >= 3

    with pytest.raises(ValueError):
        hub.sync_mcp_to_clis(db, targets=["vim"], home_dir=home, app_root=app_root)


# ---------------------------------------------------------------------------
# 四、三层 Skills
# ---------------------------------------------------------------------------

def test_three_layer_skills_save_and_delete(tmp_path, home):
    app_root = tmp_path / "app"
    _write_skill(app_root / "skills" / "builtin" / "alpha" / "SKILL.md",
                 "内置 Alpha", "内置技能", "## 用法\n\n这是内置技能的第一段说明。", ["base"])
    _write_skill(home / ".agents" / "skills" / "my-custom" / "SKILL.md",
                 "自定义", "自定义技能", "自定义技能正文摘要。")
    workspace = tmp_path / "ws"
    _write_skill(workspace / ".agents" / "skills" / "ws-one" / "SKILL.md", "WS One", "工作区一", "工作区一摘要。")
    _write_skill(workspace / ".claude" / "skills" / "ws-two" / "SKILL.md", "WS Two", "工作区二", "工作区二摘要。")

    by_slug = {item["slug"]: item for item in hub.list_skills(workspace, home, app_root)}
    assert set(by_slug) == {"alpha", "my-custom", "ws-one", "ws-two"}
    assert by_slug["alpha"]["layer"] == "builtin" and by_slug["alpha"]["readonly"] is True
    assert by_slug["my-custom"]["layer"] == "custom" and by_slug["my-custom"]["readonly"] is False
    assert by_slug["ws-one"]["layer"] == "workspace" and by_slug["ws-two"]["layer"] == "workspace"
    assert by_slug["alpha"]["tags"] == ["base"]
    assert by_slug["alpha"]["summary"] == "这是内置技能的第一段说明。"
    assert hub.get_skill_detail("ws-one", workspace_dir=workspace, home_dir=home, app_root=app_root)["body"].strip() == "工作区一摘要。"

    saved = hub.save_custom_skill("new-skill", "新技能", "新建技能描述", "## 步骤\n\n先读文档。", home_dir=home)
    md_path = Path(saved["path"])
    assert md_path.is_file()
    assert 'name: "新技能"' in md_path.read_text(encoding="utf-8")
    assert set(saved["links"]) == {"claude", "codex", "gemini", "kimi", "workbuddy"}
    link = home / ".claude" / "skills" / "new-skill"
    assert link.is_symlink() and link.resolve() == md_path.parent.resolve()
    assert "new-skill" in {item["slug"] for item in hub.list_skills(None, home, app_root)}

    with pytest.raises(ValueError):
        hub.save_custom_skill("Bad Slug!", "非法", "", "", home_dir=home)

    assert hub.delete_custom_skill("new-skill", home, app_root) is True
    assert not md_path.parent.exists()
    trash = list((app_root / "backups" / "skills-trash").iterdir())
    assert len(trash) == 1 and trash[0].name.startswith("new-skill-")
    assert not link.exists() and not link.is_symlink()
    assert hub.delete_custom_skill("new-skill", home, app_root) is False


# ---------------------------------------------------------------------------
# 五、助手与会话协作
# ---------------------------------------------------------------------------

def test_assistants_and_cowork_prefix(tmp_path, home, db):
    app_root = tmp_path / "app"
    _write_skill(app_root / "skills" / "builtin" / "alpha" / "SKILL.md", "内置 Alpha", "内置技能", "内部说明。")

    builtin = hub.list_assistants(db)
    assert len(builtin) == 6
    assert [item["id"] for item in builtin] == [
        "cowork", "coder", "reviewer", "office_docs", "data_excel", "academic",
    ]

    custom = hub.upsert_custom_assistant(db, {
        "id": "helper", "name": "小助手", "description": "帮忙整理",
        "default_skills": ["alpha"], "system_prompt": "保持简洁。",
    })
    assert custom["builtin"] is False and custom["default_skills"] == ["alpha"]
    assert len(hub.list_assistants(db)) == 7
    with pytest.raises(ValueError):
        hub.upsert_custom_assistant(db, {"id": "coder", "name": "覆盖内置"})

    state = hub.set_thread_cowork_state(
        db, "thread-1", enabled_skills=["alpha", "alpha", "beta"],
        disabled_skills=["beta"], assistant_id="helper",
    )
    assert state == {"enabled_skills": ["alpha", "beta"], "disabled_skills": ["beta"], "assistant_id": "helper"}
    assert hub.get_thread_cowork_state(db, "thread-1") == state

    prefix = hub.build_cowork_context_prefix(db, "thread-1", home_dir=home, app_root=app_root)
    assert "当前协作助手：小助手" in prefix
    assert "内置 Alpha（alpha）" in prefix
    assert "beta" not in prefix

    default_prefix = hub.build_cowork_context_prefix(db, "thread-2", home_dir=home, app_root=app_root)
    hub.set_thread_cowork_state(db, "thread-2", assistant_id="helper")
    assert "alpha" in hub.build_cowork_context_prefix(db, "thread-2", home_dir=home, app_root=app_root)
    assert default_prefix == ""

    truncated = hub.build_cowork_context_prefix(db, "thread-1", home_dir=home, app_root=app_root, max_chars=30)
    assert len(truncated) <= 30 and truncated.endswith("…")
    assert hub.build_cowork_context_prefix(db, "thread-1", home_dir=home, app_root=app_root, max_chars=0) == ""

    assert hub.delete_custom_assistant(db, "helper") is True
    assert hub.delete_custom_assistant(db, "helper") is False
    assert len(hub.list_assistants(db)) == 6
