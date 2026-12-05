from __future__ import annotations

import ipaddress
import json
import re
import os
import secrets
import shlex
import shutil
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

CODE_ROOT = Path(__file__).resolve().parents[1]
APP_ROOT = Path(os.environ.get("HUB_APP_ROOT", CODE_ROOT)).resolve()
DATA_DIR = APP_ROOT / "data"
HOME_DIR = APP_ROOT / "home"
STATIC_DIR = APP_ROOT / "static" if (APP_ROOT / "static").is_dir() else CODE_ROOT / "static"
LOG_DIR = APP_ROOT / "logs"
WORKSPACES_ROOT = APP_ROOT / "workspaces"
DB_PATH = DATA_DIR / "hub.db"
HUB_SLOT = os.environ.get("HUB_SLOT", "single")
HUB_INSTANCE_ID = os.environ.get("HUB_INSTANCE_ID") or f"{HUB_SLOT}-{os.getpid()}-{secrets.token_hex(4)}"
HUB_RUNTIME_DIR = Path(os.environ.get("HUB_RUNTIME_DIR", DATA_DIR / "runtime"))

# 仅填写已核实的窗口（token 数），按引擎或自定义渠道 ID、精确模型 ID 分组。
MODEL_CONTEXT_WINDOWS: dict[str, dict[str, int]] = {
    'codex': {'gpt-5.4': 272_000, 'gpt-5.4-mini': 272_000, 'gpt-5.3-codex': 272_000,
              'gpt-5.2': 272_000, 'codex-auto-review': 272_000},
    'agy': {'gemini-2.5-pro': 1_048_576, 'gemini-2.5-flash': 1_048_576},
}


def ensure_workspace(path: Path) -> None:
    if path.exists():
        return
    path.mkdir(parents=True, exist_ok=True)
    if path.resolve().is_relative_to(WORKSPACES_ROOT.resolve()) and path.resolve() != WORKSPACES_ROOT.resolve():
        try:
            (path / 'AGENTS.md').symlink_to(HOME_DIR / '.agents/AGENTS.md')
        except FileExistsError:
            pass

HTTP_HOST = os.environ.get("HUB_HTTP_HOST", "127.0.0.1")
HTTP_PORT = int(os.environ.get("HUB_HTTP_PORT", "18880"))
EXIT_PROXY_HOST = "127.0.0.1"
EXIT_PROXY_PORT = int(os.environ.get("HUB_EXIT_PROXY_PORT", "18891"))
EXIT_PROXY_SECRET = os.environ.get("HUB_EXIT_PROXY_SECRET") or secrets.token_hex(16)

TAILNET_NETWORKS = (
    ipaddress.ip_network("100.64.0.0/10"),
    ipaddress.ip_network("fd7a:115c:a1e0::/48"),
)
LOOPBACK_NETWORKS = (
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("::1/128"),
)

def _proxy_exit(exit_id: str, name: str, url: str) -> dict[str, Any]:
    parsed = urlsplit(url)
    if (parsed.scheme not in ('http', 'socks5', 'socks5h') or not parsed.hostname
            or parsed.username is not None or parsed.password is not None
            or parsed.path not in ('', '/') or parsed.query or parsed.fragment
            or parsed.port == 0 or any(char.isspace() for char in url)):
        raise ValueError(f'出口 {exit_id} 必须是无凭据的 HTTP 或 SOCKS5 代理 URL')
    mode = 'http' if parsed.scheme == 'http' else 'socks5'
    return dict(id=exit_id, name=name, short_name=name, mode=mode,
                upstream_host=parsed.hostname, upstream_port=parsed.port or (80 if mode == 'http' else 1080),
                fail_closed=True, expected_hint='', description='通过配置的上游代理连接')


DEFAULT_EXITS: dict[str, dict[str, Any]] = {
    'direct': dict(id='direct', name='本机直连', short_name='直连', mode='direct',
                   upstream_host='', upstream_port=0, fail_closed=False, expected_hint='',
                   description='使用本机网络'),
}
if _upstream := os.environ.get('HUB_UPSTREAM_PROXY'):
    DEFAULT_EXITS['upstream'] = _proxy_exit('upstream', '上游代理', _upstream)
if _exits_json := os.environ.get('HUB_EXITS_JSON'):
    _items = json.loads(_exits_json)
    if not isinstance(_items, dict):
        raise ValueError('HUB_EXITS_JSON 必须是按出口 ID 索引的 JSON 对象')
    for _id, _item in _items.items():
        if _id in ('auto', 'direct') or not re.fullmatch(r'[a-zA-Z0-9_-]{1,40}', _id):
            raise ValueError(f'无效的出口 ID：{_id}')
        if isinstance(_item, str):
            _item = {'url': _item}
        DEFAULT_EXITS[_id] = _proxy_exit(_id, _item.get('name') or _id, _item['url'])


DROID_BINARY = next((str(path) for path in (HOME_DIR / '.local/bin/droid', Path('/usr/local/bin/droid'))
                     if path.is_file()), shutil.which('droid') or str(HOME_DIR / '.local/bin/droid'))

ENGINE_SPECS: dict[str, dict[str, Any]] = {
    "droid": {
        "id": "droid", "name": "Factory Droid", "vendor": "Factory",
        "binary": DROID_BINARY,
        "default_exit": "direct", "login_cmd": shlex.quote(DROID_BINARY), "login_hint": "打开终端登录 Factory Droid",
        "preset_models": [{"id": "", "label": "跟随 Droid 默认模型"}],
        "efforts": ["", "low", "medium", "high"],
    },
    "agy": {
        "id": "agy",
        "name": "AGY (Gemini)",
        "vendor": "Google Antigravity CLI",
        "binary": shutil.which("agy") or "/usr/local/bin/agy",
        "default_exit": "direct",
        "login_cmd": "agy",
        "login_hint": "点击打开内置终端，AGY 会输出 Google 授权链接，打开完成登录即可。",
        "preset_models": [
            {"id": "", "label": "AGY 默认模型", "tag": "自动"},
            {"id": "gemini-2.5-pro", "label": "Gemini 2.5 Pro", "tag": "旗舰"},
            {"id": "gemini-2.5-flash", "label": "Gemini 2.5 Flash", "tag": "极速"},
            {"id": "claude-sonnet-4-6", "label": "AGY / Claude Sonnet 4.6", "tag": "混合"},
        ],
        "efforts": ["", "low", "medium", "high", "xhigh", "max"],
    },
    "codex": {
        "id": "codex",
        "name": "Codex",
        "vendor": "OpenAI Codex CLI",
        "binary": shutil.which("codex") or "/usr/local/bin/codex",
        "default_exit": "direct",
        "login_cmd": "codex login --device-auth",
        "login_hint": "支持 Device Code 免回调授权：点击启动终端获取设备码，在浏览器输入即可登录。",
        "preset_models": [
            {"id": "", "label": "Codex 默认模型", "tag": "自动"},
            {"id": "gpt-5.4", "label": "GPT-5.4", "tag": "旗舰"},
            {"id": "gpt-5.3-codex", "label": "GPT-5.3 Codex", "tag": "代码"},
            {"id": "gpt-5.4-mini", "label": "GPT-5.4 Mini", "tag": "轻量"},
            {"id": "o3", "label": "o3", "tag": "深度推理"},
            {"id": "o4-mini", "label": "o4-mini", "tag": "极速推理"},
        ],
        "efforts": ["", "low", "medium", "high", "xhigh"],
    },
    "claude": {
        "id": "claude",
        "name": "Claude Code",
        "vendor": "Anthropic Claude CLI",
        "binary": shutil.which("claude") or "/usr/local/bin/claude",
        "default_exit": "direct",
        "login_cmd": "claude auth login",
        "login_hint": "点击打开内置终端执行 claude auth login，打开输出的 Anthropic 授权链接完成绑定。",
        "preset_models": [
            {"id": "", "label": "Claude 默认模型", "tag": "自动"},
            {"id": "opus", "label": "Claude Opus", "tag": "旗舰"},
            {"id": "sonnet", "label": "Claude Sonnet", "tag": "均衡"},
            {"id": "haiku", "label": "Claude Haiku", "tag": "轻量"},
            {"id": "claude-opus-4-6", "label": "claude-opus-4-6", "tag": "精确版本"},
            {"id": "claude-sonnet-4-6", "label": "claude-sonnet-4-6", "tag": "精确版本"},
        ],
        "efforts": ["", "low", "medium", "high", "max"],
    },
    "kimi": {
        "id": "kimi",
        "name": "Kimi Code",
        "vendor": "Moonshot Kimi Code CLI",
        "binary": shutil.which("kimi") or "/usr/local/bin/kimi",
        "default_exit": "direct",
        "login_cmd": "kimi login",
        "login_hint": "支持终端执行 kimi login 扫码授权，或直接配置 Kimi Coding API Key (sk-kimi-...)，自动同步 5h/周限额百分比。",
        "preset_models": [
            {"id": "", "label": "Kimi Coding 默认模型", "tag": "自动"},
            {"id": "kimi-for-coding", "label": "kimi-for-coding", "tag": "编程主力"},
            {"id": "kimi-k2.5", "label": "Kimi K2.5", "tag": "多模态/代码"},
            {"id": "kimi-k2-thinking", "label": "Kimi K2 Thinking", "tag": "深度思考"},
        ],
        "efforts": ["", "low", "medium", "high"],
    },
    "glm": {
        "id": "glm",
        "name": "GLM Coding",
        "vendor": "智谱 GLM Coding Plan (Anthropic 原生驱动)",
        "binary": shutil.which("claude") or "/usr/local/bin/claude",
        "default_exit": "direct",
        "login_cmd": "",
        "auth_mode": "glm_key",
        "login_hint": "填写智谱 Coding Plan 专属 API Key（支持国内 bigmodel.cn 与国际 z.ai），独立环境驱动不影响官方 Claude 账号，自动展示 5h/周限额百分比。",
        "preset_models": [
            {"id": "", "label": "GLM Coding 默认主力", "tag": "自动"},
            {"id": "glm-5.3", "label": "GLM-5.3", "tag": "旗舰 Agent"},
            {"id": "glm-5.3-flash", "label": "GLM-5.3 Flash", "tag": "极速"},
            {"id": "glm-5.2", "label": "GLM-5.2", "tag": "稳健代码"},
            {"id": "glm-4.7", "label": "GLM-4.7", "tag": "通用编程"},
        ],
        "efforts": ["", "low", "medium", "high", "max"],
    },
    "muse": {
        "id": "muse",
        "name": "Meta Muse",
        "vendor": "Meta Muse Code CLI (Muse Spark)",
        "binary": shutil.which("muse") or "/usr/local/bin/muse",
        "default_exit": "direct",
        "login_cmd": "muse login",
        "login_hint": "原生本地 Agent：点击启动 muse login 获取设备授权码并在浏览器批准。",
        "preset_models": [
            {"id": "", "label": "Muse 默认旗舰模型", "tag": "Agent"},
            {"id": "muse-spark-1.3", "label": "Muse Spark 1.3", "tag": "主力编程"},
            {"id": "muse-spark-1.2", "label": "Muse Spark 1.2", "tag": "稳健"},
            {"id": "muse-wonder", "label": "Muse Wonder", "tag": "多维推理"},
        ],
        "efforts": ["", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"],
    },
}

for _id, _name, _cmd, _hint in (
    ('pi', 'Pi Coding Agent', 'pi', '进入原生终端后用 /login 选择提供方；模型可填写 provider/model。'),
    ('openclaw', 'OpenClaw 嵌入式', 'openclaw configure', '使用原生配置向导设置模型和工作区；工作区必须与网页选择一致。'),
):
    ENGINE_SPECS[_id] = dict(id=_id, name=_name, vendor=_name, binary=shutil.which(_id) or '/usr/local/bin/' + _id,
        default_exit='direct', login_cmd=_cmd, login_hint=_hint,
        preset_models=[dict(id='', label='原生默认模型', tag='可自定义')],
        efforts=['', 'off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] + (['adaptive', 'ultra'] if _id == 'openclaw' else []))

for _spec in ENGINE_SPECS.values():
    for _preset in _spec['preset_models']:
        if _preset['id'] in ('gemini-2.5-flash', 'o3', 'o4-mini', 'sonnet', 'claude-sonnet-4-6', 'glm-5.3-flash'):
            _preset['efforts'] = ['', 'low', 'medium', 'high']
        elif _preset['id'] == 'haiku':
            _preset['efforts'] = ['', 'low', 'medium']


DEFAULT_WORKSPACES: list[dict[str, str]] = [
    dict(id='default', name='默认工作区', path=str(WORKSPACES_ROOT / 'default'), description=''),
]
if _workspaces_json := os.environ.get('HUB_WORKSPACES_JSON'):
    _items = json.loads(_workspaces_json)
    if not isinstance(_items, list):
        raise ValueError('HUB_WORKSPACES_JSON 必须是 JSON 列表')
    _seen = {'default'}
    for _item in _items:
        _id = _item['id']
        if _id in _seen or not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', _id):
            raise ValueError(f'无效或重复的工作区 ID：{_id}')
        _path = Path(_item['path']).expanduser()
        if not _path.is_absolute():
            _path = WORKSPACES_ROOT / _path
        DEFAULT_WORKSPACES.append(dict(id=_id, name=_item.get('name') or _id,
                                       path=str(_path.resolve()), description=_item.get('description', '')))
        _seen.add(_id)


def resolve_effective_exit_id(
    exit_id: str | None,
    engine: str | None,
    custom_default_exit: str | None = None,
) -> str:
    chosen = (exit_id or "auto").strip()
    if chosen == "auto" or chosen not in DEFAULT_EXITS:
        eng = (engine or "codex").strip()
        if eng.startswith("custom_"):
            c_exit = (custom_default_exit or "direct").strip()
            return c_exit if c_exit in DEFAULT_EXITS and c_exit != "auto" else "direct"
        spec = ENGINE_SPECS.get(eng) or ENGINE_SPECS["codex"]
        return str(spec["default_exit"])
    return chosen


def is_ip_in_networks(ip_text: str, networks: tuple[Any, ...]) -> bool:
    raw = (ip_text or "").strip()
    if not raw:
        return False
    if raw.startswith("[") and raw.endswith("]"):
        raw = raw[1:-1]
    if "%" in raw:
        raw = raw.split("%", 1)[0]
    try:
        addr = ipaddress.ip_address(raw)
    except ValueError:
        return False
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped:
        addr = addr.ipv4_mapped
    return any(addr in net for net in networks)


def is_tailnet_request_allowed(peer_ip: str, x_forwarded_for: str = "", x_real_ip: str = "") -> bool:
    """Enforce strict Tailnet-only access even behind local Caddy or Tailscale Serve."""
    if is_ip_in_networks(peer_ip, TAILNET_NETWORKS):
        if not x_forwarded_for and not x_real_ip:
            return True
    if not (is_ip_in_networks(peer_ip, TAILNET_NETWORKS) or is_ip_in_networks(peer_ip, LOOPBACK_NETWORKS)):
        return False
    forwarded_candidates: list[str] = []
    if x_forwarded_for:
        forwarded_candidates.extend(p.strip() for p in x_forwarded_for.split(",") if p.strip())
    if x_real_ip:
        forwarded_candidates.append(x_real_ip.strip())
    if not forwarded_candidates:
        return True
    return all(
        is_ip_in_networks(ip_item, TAILNET_NETWORKS) or is_ip_in_networks(ip_item, LOOPBACK_NETWORKS)
        for ip_item in forwarded_candidates
    )


def local_gateway_specs() -> list[dict[str, str]]:
    """读取管理员配置的网关；请求参数不能增加探测目标。"""
    defaults = [
        dict(name='Ollama', url='http://127.0.0.1:11434/v1'),
        dict(name='vLLM', url='http://127.0.0.1:8000/v1'),
        dict(name='LiteLLM', url='http://127.0.0.1:4000/v1'),
    ]
    raw = os.environ.get('HUB_LOCAL_GATEWAYS', '').strip()
    extra = (json.loads(raw) if raw.startswith('[') else
             [dict(zip(('name', 'url'), item.strip().split('=', 1))) for item in raw.split(',') if item.strip()])
    by_url = {}
    for row in [*defaults, *extra]:
        name = row['name'].strip()
        url = row['url'].strip().rstrip('/')
        protocol = row.get('protocol', 'openai')
        parsed = urlsplit(url)
        if (not name or parsed.scheme not in ('http', 'https') or not parsed.hostname
                or parsed.username is not None or parsed.password is not None or parsed.port == 0
                or any(char in url for char in ('?', '#', chr(92)))
                or any(char.isspace() for char in url)
                or protocol not in ('openai', 'openai-responses', 'anthropic')):
            raise ValueError('HUB_LOCAL_GATEWAYS 包含无效的名称、URL 或协议')
        by_url[url] = dict(name=name[:80], base_url=url, protocol=protocol)
    return list(by_url.values())
