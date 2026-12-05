from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import math
import subprocess
import time
from http.cookiejar import CookieJar, DefaultCookiePolicy
from pathlib import Path
from threading import Lock
from typing import Any
from urllib.parse import urlsplit

import httpx

from . import engine_accounts as ea
from . import gateway_bridge as gb
from .config import ENGINE_SPECS, HOME_DIR, MODEL_CONTEXT_WINDOWS
from .custom_providers import get_glm_config, get_kimi_config
from .db import HubDatabase
from .exit_proxy import LocalExitProxyRouter
from .quota_forecast import attach_quota_forecasts

from .telemetry_core import (MODEL_PRICING_PER_1M, estimate_text_tokens,
                             estimate_turn_cost_usd, resolve_model_rates)

DEFAULT_CONTEXT_WINDOWS: dict[str, int] = {
    'pi': 200_000,
    'openclaw': 200_000,
    "agy": 1_000_000,
    "codex": 272_000,
    "claude": 200_000,
    "kimi": 256_000,
    "glm": 200_000,
    "muse": 256_000,
}

def window_tokens(value):
    if isinstance(value, str) and value.isascii() and value.isdecimal() and len(value) <= 16:
        value = int(value)
    return value if type(value) is int and 0 < value <= 2**53-1 else 0


def context_catalog(db: HubDatabase):
    # 自定义渠道拥有独立的 engine ID，不按显示名或模型别名合并。
    models = {
        engine: {model: dict(tokens=tokens, source='configured') for model, tokens in rows.items()}
        for engine, rows in MODEL_CONTEXT_WINDOWS.items()
    }
    for engine, model, tokens in db.reported_windows():
        if valid := window_tokens(tokens):
            models.setdefault(engine, {})[model] = dict(tokens=valid, source='reported')
    return dict(models=models, defaults=DEFAULT_CONTEXT_WINDOWS, fallback=200_000)




def _decode_jwt_payload(jwt_str: str) -> dict[str, Any]:
    if not jwt_str or "." not in jwt_str:
        return {}
    parts = jwt_str.split(".")
    if len(parts) < 2:
        return {}
    b64 = parts[1] + "=" * (-len(parts[1]) % 4)
    try:
        return json.loads(base64.urlsafe_b64decode(b64).decode("utf-8", errors="replace"))
    except Exception:
        return {}


def _safe_float(val: Any) -> float:
    if val is None or val == "":
        return 0.0
    try:
        v = float(val)
        return v if math.isfinite(v) else 0.0
    except Exception:
        return 0.0


def _fmt_credit_num(val: float) -> str:
    if abs(val - round(val)) < 1e-6:
        return f"{int(round(val)):,}"
    if abs(val * 10 - round(val * 10)) < 1e-6:
        return f"{val:,.1f}"
    return f"{val:,.2f}"


def _fmt_pct(pct: float) -> str:
    if abs(pct - round(pct)) < 1e-6:
        return f"{int(round(pct))}%"
    return f"{pct:.1f}%"








def inspect_kimi_local_auth(home: Path, db: HubDatabase | None = None) -> dict[str, Any]:
    """Inspect Kimi Code CLI OAuth credentials (~/.kimi/credentials/*.json) or configured API key."""
    result: dict[str, Any] = {
        "logged_in": False,
        "mode": "",
        "token": "",
        "account": "",
        "detail": "尚未登录 Kimi Code（支持终端扫码或填入 sk-kimi- 密钥）",
    }

    if db is not None:
        kcfg = get_kimi_config(db, include_secret=True)
        k_key = str(kcfg.get("api_key") or "").strip()
        if k_key:
            result["logged_in"] = True
            result["mode"] = "api_key"
            result["token"] = k_key
            masked = str(kcfg.get("masked_key") or "")
            result["account"] = masked
            result["detail"] = f"Kimi API Key 已就绪 ({masked})"
            return result

    kimi_dir = home / ".kimi"
    cred_candidates: list[Path] = []
    if (kimi_dir / "credentials").exists():
        cred_candidates.extend(sorted((kimi_dir / "credentials").glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True))
    if kimi_dir.exists():
        cred_candidates.extend(sorted(kimi_dir.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True))

    for fp in cred_candidates:
        if not fp.is_file():
            continue
        try:
            jd = json.loads(fp.read_text(encoding="utf-8", errors="replace"))
        except Exception:
            continue
        if isinstance(jd, dict):
            tok = str(jd.get("access_token") or jd.get("accessToken") or jd.get("api_key") or "").strip()
            if len(tok) >= 8:
                result["logged_in"] = True
                result["mode"] = "oauth"
                result["token"] = tok
                acct = str(jd.get("email") or jd.get("user_id") or jd.get("name") or "")
                result["account"] = acct
                result["detail"] = "Kimi Code OAuth 已授权" + (f" ({acct})" if acct else "")
                return result

    return result


def _scrub_muse_subs_usage(val: Any) -> Any:
    """递归剔除订阅用量快照中可能夹带的敏感凭据字段，确保绝不外泄明文 token/key。"""
    if isinstance(val, dict):
        cleaned: dict[str, Any] = {}
        for k, v in val.items():
            k_low = str(k).lower()
            if any(sec in k_low for sec in ("token", "api_key", "apikey", "secret", "password", "authorization")):
                continue
            if k_low == "key" and isinstance(v, str):
                continue
            cleaned[str(k)] = _scrub_muse_subs_usage(v)
        return cleaned
    if isinstance(val, list):
        return [_scrub_muse_subs_usage(item) for item in val[:16]]
    return val


def inspect_muse_local_auth(home: Path) -> dict[str, Any]:
    """检查本地 Muse CLI 授权文件，仅返回脱敏状态与套餐信息，严禁包含任何明文 token/key。"""
    base = Path(home)
    result: dict[str, Any] = {
        "logged_in": False,
        "auth_mode": "",
        "account": "",
        "plan": "",
        "subs_usage": None,
    }
    candidates = (
        base / ".config" / "muse" / "auth.json",
        base / ".muse" / "auth.json",
        base / ".local" / "share" / "muse" / "auth.json",
    )

    for fp in candidates:
        if not fp.is_file():
            continue
        try:
            raw = fp.read_text(encoding="utf-8", errors="replace").strip()
            if not raw:
                continue
            data = json.loads(raw)
        except Exception:
            continue
        if not isinstance(data, dict):
            continue

        providers = data.get("providers") if isinstance(data.get("providers"), dict) else {}
        meta_prov = providers.get("meta") if isinstance(providers.get("meta"), dict) else {}
        minted = (
            meta_prov.get("minted_key")
            if isinstance(meta_prov.get("minted_key"), dict)
            else (
                meta_prov.get("MintedKey")
                if isinstance(meta_prov.get("MintedKey"), dict)
                else (
                    data.get("minted_key")
                    if isinstance(data.get("minted_key"), dict)
                    else (data.get("MintedKey") if isinstance(data.get("MintedKey"), dict) else {})
                )
            )
        )
        sources = [s for s in (meta_prov, minted, data) if isinstance(s, dict) and s]

        mechanism = str(meta_prov.get("mechanism") or data.get("mechanism") or "").strip().lower()
        has_oauth_tok = any(
            isinstance(src.get(k), str) and bool(src.get(k).strip())
            for src in (meta_prov, data)
            for k in ("access_token", "accessToken", "refresh_token", "refreshToken")
        )
        has_api_key = any(
            isinstance(src.get(k), str) and bool(src.get(k).strip())
            for src in sources
            for k in ("api_key", "apiKey")
        ) or (isinstance(minted.get("key"), str) and bool(minted.get("key").strip()))

        logged_in = False
        auth_mode = ""
        if mechanism == "api_key":
            if has_api_key or has_oauth_tok:
                logged_in = True
                auth_mode = "api_key"
        elif mechanism == "oauth":
            if has_oauth_tok or has_api_key:
                logged_in = True
                auth_mode = "oauth"
        elif has_oauth_tok:
            logged_in = True
            auth_mode = "oauth"
        elif has_api_key:
            logged_in = True
            auth_mode = "api_key"

        if not logged_in:
            continue

        acct = ""
        for src in sources:
            for k in ("user_email", "userEmail", "email", "user_full_name", "userFullName", "account"):
                val = src.get(k)
                if isinstance(val, str) and val.strip():
                    acct = val.strip()
                    break
            if acct:
                break

        plan = ""
        for src in sources:
            for k in ("subs_tier_name", "subsTierName", "subs_tier_id", "subsTierId", "plan", "tier"):
                val = src.get(k)
                if isinstance(val, str) and val.strip():
                    plan = val.strip()
                    break
            if plan:
                break

        subs_usage: dict[str, Any] | None = None
        for src in sources:
            su = src.get("subs_usage") if isinstance(src.get("subs_usage"), dict) else src.get("subsUsage")
            if isinstance(su, dict):
                subs_usage = _scrub_muse_subs_usage(su)
                break

        return {
            "logged_in": True,
            "auth_mode": auth_mode,
            "account": acct,
            "plan": plan,
            "subs_usage": subs_usage,
        }

    return result


def _apply_muse_reset(win: dict[str, Any], target: dict[str, Any]) -> None:
    """统一提取 Muse 窗口的毫秒/秒级时间戳或 ISO 重置时间。"""
    raw_reset = win.get("resetsAtMs")
    if raw_reset is None:
        raw_reset = win.get("resets_at")
    if raw_reset is None:
        raw_reset = win.get("resetsAt") if win.get("resetsAt") is not None else win.get("reset_at")
    if isinstance(raw_reset, (int, float)) and not isinstance(raw_reset, bool):
        v = float(raw_reset)
        if math.isfinite(v):
            if v > 1e11:
                target["reset_at"] = int(v / 1000)
            elif v > 1e9:
                target["reset_at"] = int(v)
    elif isinstance(raw_reset, str) and raw_reset.strip():
        target["reset_at_iso"] = raw_reset.strip()


def parse_muse_usage_payload(
    ud: Any,
    auth_meta: dict[str, Any] | None = None,
    raw_txt: str = "",
    *,
    returncode: int | None = None,
) -> dict[str, Any]:
    """解析 muse-bin 1.4.25 SubscriptionUsageSnapshot 及旧版窗口结构。"""
    meta = auth_meta if isinstance(auth_meta, dict) else {}
    if isinstance(ud, str):
        if not raw_txt:
            raw_txt = ud
        try:
            ud = json.loads(ud)
        except Exception:
            ud = None
    ud_dict = ud if isinstance(ud, dict) else {}

    combined_low = " ".join(
        part
        for part in (
            raw_txt or "",
            json.dumps(ud_dict, ensure_ascii=False) if ud_dict else "",
            str(meta.get("auth_mode") or ""),
        )
        if part
    ).lower()

    not_logged = "not logged in" in combined_low or "unauthenticated" in combined_low
    no_usage_markers = ("the server sent no usage data", "server_sent_no_usage", "no_allowance")
    has_no_usage_hint = any(m in combined_low for m in no_usage_markers)
    is_api_key = meta.get("auth_mode") == "api_key" or "api_key" in combined_low

    if meta.get("logged_in"):
        logged_in = True
    elif returncode is not None:
        logged_in = returncode == 0 and not not_logged
    else:
        logged_in = not not_logged and bool(ud_dict or has_no_usage_hint or is_api_key)

    from_cached_auth = False
    if isinstance(ud_dict.get("allowance"), dict):
        snap = ud_dict["allowance"]
    elif isinstance(ud_dict.get("subs_usage"), dict):
        snap = ud_dict["subs_usage"]
    elif isinstance(ud_dict.get("subsUsage"), dict):
        snap = ud_dict["subsUsage"]
    elif isinstance(meta.get("subs_usage"), dict):
        snap = meta["subs_usage"]
        from_cached_auth = True
    else:
        snap = ud_dict
    if isinstance(snap, dict) and isinstance(snap.get("allowance"), dict):
        snap = snap["allowance"]
    if not isinstance(snap, dict):
        snap = {}

    plan = ""
    for src in (ud_dict, snap, meta):
        if not isinstance(src, dict):
            continue
        for k in ("plan", "subs_tier_name", "subsTierName", "tier", "subscription", "subs_tier_id", "subsTierId"):
            val = src.get(k)
            if isinstance(val, str) and val.strip():
                plan = val.strip()
                break
        if plan:
            break

    account = ""
    for src in (ud_dict, snap, meta):
        if not isinstance(src, dict):
            continue
        for k in ("user_email", "userEmail", "email", "account", "user", "user_full_name", "userFullName"):
            val = src.get(k)
            if isinstance(val, str) and val.strip():
                account = val.strip()
                break
        if account:
            break

    windows: list[dict[str, Any]] = []
    win = snap.get("window")
    if isinstance(win, dict):
        pct_raw = win.get("usedPercent") if win.get("usedPercent") is not None else win.get("used_percent")
        if pct_raw is None:
            pct_raw = win.get("utilization") if win.get("utilization") is not None else win.get("percent_used")
        if pct_raw is not None:
            dur_mins = int(
                _safe_float(
                    win.get("windowDurationMins")
                    or win.get("windowDurationMinutes")
                    or win.get("window_duration_mins")
                    or 300
                )
            )
            if dur_mins in (0, 300):
                lbl = "5 小时窗口"
                w_kind = "5h"
            elif dur_mins > 0 and dur_mins % 60 == 0:
                lbl = f"{dur_mins // 60} 小时窗口"
                w_kind = f"{dur_mins // 60}h"
            else:
                lbl = f"{dur_mins} 分钟窗口"
                w_kind = f"{dur_mins}m"
            w_item: dict[str, Any] = {
                "label": lbl,
                "window": w_kind,
                "used_pct": min(100.0, max(0.0, round(_safe_float(pct_raw), 1))),
            }
            _apply_muse_reset(win, w_item)
            windows.append(w_item)

    wk = snap.get("weekly")
    if isinstance(wk, dict):
        pct_raw = wk.get("usedPercent") if wk.get("usedPercent") is not None else wk.get("used_percent")
        if pct_raw is None:
            pct_raw = wk.get("utilization") if wk.get("utilization") is not None else wk.get("percent_used")
        if pct_raw is not None:
            wk_item: dict[str, Any] = {
                "label": "7 天周限额",
                "window": "weekly",
                "used_pct": min(100.0, max(0.0, round(_safe_float(pct_raw), 1))),
            }
            _apply_muse_reset(wk, wk_item)
            windows.append(wk_item)

    if not windows:
        raw_wins = (
            ud_dict.get("windows")
            or ud_dict.get("allowances")
            or ud_dict.get("limits")
            or snap.get("windows")
            or snap.get("allowances")
            or snap.get("limits")
            or []
        )
        if isinstance(raw_wins, list):
            for w in raw_wins[:4]:
                if isinstance(w, dict):
                    pct = (
                        w.get("usedPercent")
                        if w.get("usedPercent") is not None
                        else (
                            w.get("used_percent")
                            if w.get("used_percent") is not None
                            else (w.get("utilization") if w.get("utilization") is not None else w.get("percent_used"))
                        )
                    )
                    if pct is not None:
                        w_entry: dict[str, Any] = {
                            "label": str(w.get("label") or w.get("name") or "订阅配额窗口"),
                            "used_pct": min(100.0, max(0.0, round(_safe_float(pct), 1))),
                        }
                        if w.get("window"):
                            w_entry["window"] = str(w["window"])
                        _apply_muse_reset(w, w_entry)
                        if "reset_at" not in w_entry and "reset_at_iso" not in w_entry:
                            w_entry["reset_at_iso"] = ""
                        windows.append(w_entry)
        elif ud_dict.get("used_percent") is not None or ud_dict.get("usedPercent") is not None:
            pct = ud_dict.get("used_percent") if ud_dict.get("used_percent") is not None else ud_dict.get("usedPercent")
            w_entry = {
                "label": "订阅配额窗口",
                "used_pct": min(100.0, max(0.0, round(_safe_float(pct), 1))),
            }
            _apply_muse_reset(ud_dict, w_entry)
            if "reset_at" not in w_entry and "reset_at_iso" not in w_entry:
                w_entry["reset_at_iso"] = ""
            windows.append(w_entry)

    if windows:
        logged_in = True

    if not logged_in:
        return {
            "logged_in": False,
            "plan": "",
            "account": "",
            "windows": [],
            "source": "",
            "note": "尚未登录 Meta Muse CLI",
        }

    if not plan:
        plan = "API Key" if is_api_key else "Meta Muse"

    if windows:
        source = "本地凭据快照" if from_cached_auth else "官方 muse usage"
        note = ""
    elif is_api_key:
        source = "API Key"
        note = "API Key 模式已就绪（无订阅限额窗口）"
    elif has_no_usage_hint:
        source = "CLI 已授权"
        note = "已授权就绪，当前周期尚未产生订阅消耗记录"
    else:
        source = "CLI 已授权"
        note = ""

    return {
        "logged_in": True,
        "plan": plan,
        "account": account,
        "windows": windows,
        "source": source,
        "note": note,
    }


def has_local_auth(home, engine):
    home = Path(home)
    if engine in ('pi', 'openclaw'):
        from . import embedded_engines
        return embedded_engines.has_local_auth(engine, home)
    if engine == 'droid' and all((home / '.factory' / name).is_file() for name in ('auth.v2.file', 'auth.v2.key')):
        return True
    candidates = {
        'agy': ['.gemini/antigravity-cli/antigravity-oauth-token', '.gemini/oauth_creds.json'],
        'droid': ['.factory/auth.json', '.factory/auth.encrypted', '.factory/credentials.json'],
        'codex': ['.codex/auth.json'],
        'claude': ['.claude/.credentials.json'],
        'muse': ['.config/muse/auth.json', '.muse/auth.json', '.local/share/muse/auth.json'],
    }
    return any(path.is_file() and path.stat().st_size for path in (home / name for name in candidates.get(engine, [])))


def has_local_credentials(engine: str, home: Path) -> bool:
    """兼容 (engine, home) 顺序检查本地是否存在非空凭据文件。"""
    return has_local_auth(Path(home), engine)


_droid_auth_cache = {}
_droid_cache_lock = Lock()


async def _probe_output(proc, timeout):
    try:
        out, _ = await asyncio.wait_for(proc.communicate(), timeout)
        return out
    except (TimeoutError, asyncio.CancelledError):
        if proc.returncode is None:
            try:
                proc.kill()
            except ProcessLookupError:
                pass
        await proc.wait()
        raise


def _stat_signature(path):
    try:
        st = path.stat()
        return st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_ctime_ns
    except OSError:
        return None


def _droid_auth_info(home: Path) -> tuple[str, bool, float | None]:
    """读取 Droid 本地 keyfile-v2 授权（仅返回 access_token、是否含 refresh_token 与 JWT 过期时间）。"""
    folder = home / '.factory'
    key_bytes = (folder / 'auth.v2.key').read_bytes()
    file_bytes = (folder / 'auth.v2.file').read_bytes()
    digest = hashlib.sha256(key_bytes + b'\0' + file_bytes).digest()
    with _droid_cache_lock:
        if digest in _droid_auth_cache:
            return _droid_auth_cache[digest]
    # 用同一份只读字节解密，避免摘要计算后文件被原生客户端替换。
    script = '''
        const fs = require('node:fs'), crypto = require('node:crypto');
        const [rawKey, file] = JSON.parse(fs.readFileSync(0, 'utf8'));
        const parts = file.trim().split(':');
        if (parts.length !== 3) process.exit(1);
        const [iv, tag, cipher] = parts.map(part => Buffer.from(part, 'base64'));
        let key = Buffer.from(rawKey, 'base64');
        if (key.length !== 32) {
            const text = key.toString('utf8').trim();
            key = Buffer.from(text, 'base64');
            if (key.length !== 32 || key.toString('base64') !== text) process.exit(1);
        }
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, {authTagLength: 16});
        decipher.setAuthTag(tag);
        const plain = Buffer.concat([decipher.update(cipher), decipher.final()]).toString().trim();
        const data = /^[{"]/.test(plain) ? JSON.parse(plain) : plain;
        const auth = data.tokens ?? data.auth ?? data;
        const token = typeof data === 'string' ? data : auth.access_token ?? auth.accessToken ?? auth.token;
        if (typeof token !== 'string' || !/^[!-~]+$/.test(token)) process.exit(1);
        const hasRefresh = typeof data === 'object' && data !== null && Boolean(auth.refresh_token || auth.refreshToken);
        process.stdout.write(JSON.stringify({token, has_refresh: hasRefresh}));
    '''
    payload = json.dumps([base64.b64encode(key_bytes).decode('ascii'), file_bytes.decode('ascii')]).encode()
    result = subprocess.run(['node', '-e', script], input=payload, check=True, timeout=3,
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    parsed = json.loads(result.stdout.decode('ascii'))
    token = str(parsed['token'])
    claims = _decode_jwt_payload(token)
    exp = _safe_float(claims.get('exp')) if claims.get('exp') is not None else None
    info = token, bool(parsed.get('has_refresh')), exp if exp and exp > 1e9 else None
    with _droid_cache_lock:
        if digest not in _droid_auth_cache and len(_droid_auth_cache) >= 16:
            del _droid_auth_cache[next(iter(_droid_auth_cache))]
        _droid_auth_cache[digest] = info
    return info


def _droid_access_token(home):
    return _droid_auth_info(home)[0]


def _droid_windows(payload):
    limits = payload.get('limits', payload)
    if not isinstance(limits, dict):
        return []
    groups = [(label, limits[key]) for key, label in [('standard', 'Standard · '), ('core', 'Core · ')]
              if isinstance(limits.get(key), dict)]
    windows = []
    for prefix, group in groups or [('', limits)]:
        for camel, snake, label in [('fiveHour', 'five_hour', '5 小时窗口'), ('weekly', 'weekly', '7 天周限额'),
                                    ('monthly', 'monthly', '月度限额')]:
            entry = group.get(camel, group.get(snake))
            if not isinstance(entry, dict):
                continue
            percent = entry.get('usedPercent', entry.get('used_percent'))
            if type(percent) not in (int, float) or not 0 <= percent <= 100:
                continue
            windows.append(dict(label=prefix + label, used_pct=percent,
                                reset_at_iso=entry.get('windowEnd') or entry.get('window_end') or ''))
    return windows


class QuotaInspector:
    """Queries official plan & rate-limit/credits windows across all 7 built-in engines."""

    def __init__(
        self,
        exit_router: LocalExitProxyRouter,
        db: HubDatabase | None = None,
    ) -> None:
        self.exit_router = exit_router
        self.db = db
        from .swr import Snapshot
        self.snapshot = Snapshot('quotas', 60, db)
        self._droid_refresh_at: dict[str, float] = {}

        self._clients = {}
        self._pool_keepers = {}
        self._claude_status = {}
        self._muse_signed_out = {}

    def _quota_client(self, exit_id):
        loop = asyncio.get_running_loop()
        factory = httpx.AsyncClient
        proxy = self.exit_router.proxy_url_for(exit_id)
        key = loop, factory, proxy
        # 已关闭的事件循环及替换过的构造器不能复用旧传输层。
        for old in list(self._clients):
            if old[0].is_closed():
                self._clients.pop(old, None)
                self._pool_keepers.pop(old[0], None)
        client = self._clients.get(key)
        if client is None or client.is_closed:
            # 身份头只随请求发送，禁止共享连接池保存上游身份 Cookie。
            client = factory(proxy=proxy, trust_env=False,
                             cookies=CookieJar(policy=DefaultCookiePolicy(allowed_domains=())),
                             limits=httpx.Limits(keepalive_expiry=180, max_keepalive_connections=12))
            self._clients[key] = client
        if loop not in self._pool_keepers:
            self._pool_keepers[loop] = loop.create_task(self._pool_lifetime(loop))
        return client

    async def _quota_request(self, exit_id: str, method: str, url: str, **kwargs) -> httpx.Response:
        client = self._quota_client(exit_id)
        try:
            return await client.request(method, url, **kwargs)
        except (httpx.RemoteProtocolError, httpx.ReadError):
            # 并发请求可能已换池；只移除并关闭自己遇到的失效客户端。
            for key, pooled in self._clients.items():
                if pooled is client:
                    self._clients.pop(key)
                    try:
                        await client.aclose()
                    except Exception:
                        pass
                    break
            return await self._quota_client(exit_id).request(method, url, **kwargs)

    async def _pool_lifetime(self, loop):
        # 服务退出或 asyncio.run 结束时在所属循环内释放连接，不能跨循环关闭传输层。
        try:
            await loop.create_future()
        finally:
            clients = [self._clients.pop(k) for k in list(self._clients) if k[0] is loop]
            await asyncio.gather(*(c.aclose() for c in clients), return_exceptions=True)
            self._pool_keepers.pop(loop, None)

    def invalidate_cache(self) -> None:
        ea.invalidate_snapshots(self, 'snapshot')

    async def cancel_pending_refreshes(self) -> None:
        # 退出时取消正在进行的配额刷新。
        snapshots = getattr(self, '_account_snapshots', {}).get('snapshot')
        tasks = [snap.task for snap in (snapshots.values() if snapshots else (self.snapshot,))
                 if snap.task is not None and not snap.task.done()]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


    def _home(self, engine):
        return ea.home(engine, ea.active(self.db, engine), HOME_DIR)



    @ea.pinned
    async def inspect_engine_accounts(self, engine: str, force: bool = False) -> list[dict[str, Any]]:
        """并发查询指定内置引擎下所有已登记账号的配额卡片与独立容量预测。"""
        group = ea.accounts(self.db, engine)
        eng_bindings = gb.bindings(self.db).get(engine, {})
        active_id = group.get("active", ea.DEFAULT)

        async def _inspect_single_account(item: dict[str, Any]) -> dict[str, Any]:
            acct_id = str(item["id"])
            with ea.bound(self.db, engine, acct_id):
                if engine in ("pi", "openclaw"):
                    raw_card = self._local_card(engine)
                elif engine == "droid":
                    raw_card = await self._inspect_droid_quota(self._home("droid"))
                elif engine == "codex":
                    raw_card = await self._inspect_codex_quota(self._home("codex"))
                elif engine == "claude":
                    raw_card = await self._inspect_claude_quota(self._home("claude"))
                elif engine == "kimi":
                    raw_card = await self._inspect_kimi_quota(self._home("kimi"))
                elif engine == "glm":
                    raw_card = await self._inspect_glm_quota()
                elif engine == "muse":
                    raw_card = await self._inspect_muse_quota(self._home("muse"))
                else:
                    raw_card = self._local_card(engine)
            card = dict(raw_card)
            card["account_id"] = acct_id
            card["account_label"] = str(item.get("name") or acct_id)
            card["is_active"] = acct_id == active_id
            card["gateway_binding"] = eng_bindings.get(acct_id)
            return card

        items = list(group.get("items") or [])
        cards = list(await asyncio.gather(*(_inspect_single_account(it) for it in items)))
        enriched, _ = attach_quota_forecasts(self.db, cards)
        for item_card in enriched:
            if isinstance(item_card, dict):
                item_card.setdefault("forecasts", [])
        return enriched

    @ea.pinned
    async def get_all_quotas(self, force: bool = False, *, warm_after: float | None = None) -> list[dict[str, Any]]:
        cards = await ea.snapshot(self, 'snapshot', 'quotas', 60).get(
            lambda: [self._local_card(key) for key in ENGINE_SPECS],
            lambda: self._refresh_quotas(force), force, warm_after=warm_after,
        )
        return cards

    def _local_card(self, key):
        if row := gb.binding(self.db, key):
            return dict(engine=key, name=ENGINE_SPECS[key]['name'], logged_in=True, windows=[],
                        can_query_live=False, display_mode='status', source='网关通道',
                        plan=row['provider_name'], account=row['name'], note=gb.account_note(row))
        if key in ('pi', 'openclaw'):
            from .embedded_engines import status
            return status(key, self._home(key))
        return dict(engine=key, name=ENGINE_SPECS[key]['name'], logged_in=has_local_auth(self._home(key), key),
                    windows=[], can_query_live=False, display_mode='status', note='本地凭据状态')

    async def _refresh_quotas(self, force):

        droid_q, codex_q, claude_q, kimi_q, glm_q, muse_q = await asyncio.gather(
            self._inspect_droid_quota(self._home('droid')),
            self._inspect_codex_quota(self._home('codex')),
            self._inspect_claude_quota(self._home('claude')),
            self._inspect_kimi_quota(self._home('kimi')),
            self._inspect_glm_quota(),
            self._inspect_muse_quota(self._home('muse')),
        )
        ordered_map = {
            **{key: self._local_card(key) for key in ('agy', 'pi', 'openclaw')},
            'droid': droid_q,
            "codex": codex_q,
            "claude": claude_q,
            "kimi": kimi_q,
            "glm": glm_q,
            "muse": muse_q,
        }
        res = [ordered_map[eid] for eid in ENGINE_SPECS if eid in ordered_map]
        return res

    async def _refresh_droid_auth(self, home: Path) -> bool:
        """调用原生 droid doctor --checks auth 触发 WorkOS refresh_token 自动续期。"""
        key = str(home)
        now = time.monotonic()
        if now - self._droid_refresh_at.get(key, 0.0) < 60.0:
            return False
        binary = Path(str(ENGINE_SPECS['droid'].get('binary') or (home / '.local' / 'bin' / 'droid')))
        if not binary.is_file():
            return False
        self._droid_refresh_at[key] = now
        base_env = {
            'HOME': str(home),
            'PATH': '/usr/local/bin:/usr/bin:/bin',
            'NO_COLOR': '1',
        }
        if hasattr(self.exit_router, 'build_cli_env'):
            env = self.exit_router.build_cli_env(base_env, ENGINE_SPECS['droid']['default_exit'], pty_mode=False)
        else:
            env = base_env
            proxy = self.exit_router.proxy_url_for(ENGINE_SPECS['droid']['default_exit'])
            if proxy:
                env['HTTPS_PROXY'] = env['HTTP_PROXY'] = proxy
        try:
            proc = await asyncio.create_subprocess_exec(
                str(binary), 'doctor', '--checks', 'auth', '--json',
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
                env=env,
            )
            await _probe_output(proc, 12.0)
            return proc.returncode == 0
        except Exception:
            return False

    async def _inspect_droid_quota(self, home: Path) -> dict[str, Any]:
        if gb.binding(self.db, 'droid'):
            return self._local_card('droid')
        card = dict(engine='droid', name=ENGINE_SPECS['droid']['name'], logged_in=has_local_auth(home, 'droid'),
                    windows=[], can_query_live=False, display_mode='status', note='未检测到 Factory 凭据')
        if not card['logged_in']:
            return card
        try:
            token, has_refresh, exp = await asyncio.to_thread(_droid_auth_info, home)
        except (OSError, subprocess.SubprocessError, UnicodeError, ValueError, KeyError):
            card['note'] = '本地凭据存在，但无法读取 keyfile-v2 授权'
            return card
        refreshed = False
        if has_refresh and exp is not None and exp <= time.time() + 120:
            if await self._refresh_droid_auth(home):
                refreshed = True
                try:
                    token, has_refresh, _ = await asyncio.to_thread(_droid_auth_info, home)
                except (OSError, subprocess.SubprocessError, UnicodeError, ValueError, KeyError):
                    pass

        async def _fetch_limits(bearer: str) -> httpx.Response:
            return await self._quota_request(
                ENGINE_SPECS['droid']['default_exit'], 'GET', 'https://api.factory.ai/api/billing/limits',
                timeout=httpx.Timeout(5.0, connect=3.0),
                headers={'Authorization': f'Bearer {bearer}', 'User-Agent': 'droid-cli/1.0', 'Accept': 'application/json'},
            )

        try:
            response = await _fetch_limits(token)
            if response.status_code == 401 and has_refresh and not refreshed:
                if await self._refresh_droid_auth(home):
                    try:
                        new_token, _, _ = await asyncio.to_thread(_droid_auth_info, home)
                        if new_token and new_token != token:
                            token = new_token
                            response = await _fetch_limits(token)
                    except (OSError, subprocess.SubprocessError, UnicodeError, ValueError, KeyError):
                        pass
            response.raise_for_status()
            payload = response.json()
            windows = _droid_windows(payload) if isinstance(payload, dict) else []
            if not windows:
                raise ValueError('无有效窗口')
            card.update(plan=payload.get('plan') or '', windows=windows, can_query_live=True,
                        display_mode='windows', source='官方实时配额', note='')
        except httpx.HTTPStatusError as exc:
            card['note'] = f'本地凭据存在，配额接口返回 HTTP {exc.response.status_code}'
        except httpx.RequestError:
            card['note'] = '本地凭据存在，配额请求超时或网络不可达'
        except ValueError:
            card['note'] = '本地凭据存在，配额响应格式异常'
        return card

    async def _inspect_codex_quota(self, home: Path) -> dict[str, Any]:
        if gb.binding(self.db, 'codex'):
            return self._local_card('codex')
        spec = ENGINE_SPECS["codex"]
        base_info: dict[str, Any] = {
            "engine": "codex",
            "name": spec["name"],
            "display_mode": "windows",
            "logged_in": False,
            "plan": "",
            "account": "",
            "windows": [],
            "credits": None,
            "source": "",
            "tui_cmd": "codex",
            "note": "尚未登录 Codex CLI",
        }

        auth_file = home / ".codex" / "auth.json"
        if not auth_file.exists():
            return base_info

        try:
            auth_data = json.loads(auth_file.read_text(encoding="utf-8", errors="replace"))
        except Exception:
            return base_info

        tokens = auth_data.get("tokens") or {}
        access_token = str(tokens.get("access_token") or "")
        id_token = str(tokens.get("id_token") or "")
        account_id = str(tokens.get("account_id") or "")
        api_key = str(auth_data.get("OPENAI_API_KEY") or "")

        if not access_token and not api_key:
            return base_info

        base_info["logged_in"] = True
        claims = _decode_jwt_payload(id_token)
        oai_auth = claims.get("https://api.openai.com/auth") or {}
        base_info["account"] = str(claims.get("email") or "")
        base_info["plan"] = str(oai_auth.get("chatgpt_plan_type") or ("api_key" if api_key else "chatgpt")).upper()
        if not account_id:
            account_id = str(oai_auth.get("chatgpt_account_id") or "")

        if access_token:
            try:
                headers = {
                    "Authorization": f"Bearer {access_token}",
                    "Accept": "application/json",
                    "User-Agent": "codex-cli/0.128.0",
                }
                if account_id:
                    headers["ChatGPT-Account-Id"] = account_id
                resp = await self._quota_request(
                    "direct", "GET", "https://chatgpt.com/backend-api/wham/usage", headers=headers,
                    timeout=httpx.Timeout(6.0, connect=4.0),
                )
                if resp.status_code == 200:
                    ud = resp.json()
                    if ud.get("plan_type"):
                        base_info["plan"] = str(ud["plan_type"]).upper()
                    rl = ud.get("rate_limit") or {}
                    windows = []
                    pri = rl.get("primary_window")
                    if isinstance(pri, dict) and pri.get("used_percent") is not None:
                        windows.append({
                            "label": "5 小时窗口",
                            "used_pct": round(float(pri.get("used_percent") or 0), 1),
                            "reset_at": int(pri.get("reset_at") or 0),
                        })
                    sec = rl.get("secondary_window")
                    if isinstance(sec, dict) and sec.get("used_percent") is not None:
                        windows.append({
                            "label": "7 天周限额",
                            "used_pct": round(float(sec.get("used_percent") or 0), 1),
                            "reset_at": int(sec.get("reset_at") or 0),
                        })
                    credits = ud.get("credits")
                    if isinstance(credits, dict) and credits.get("balance") is not None:
                        base_info["credits"] = str(credits.get("balance"))
                    if windows:
                        base_info["windows"] = windows
                        base_info["source"] = "官方实时配额"
                        base_info["note"] = ""
                        return base_info
            except Exception:
                pass

        rollouts = sorted(home.glob(".codex/sessions/**/*.jsonl"))
        for rf in reversed(rollouts[-5:]):
            try:
                for line in reversed(rf.read_text(encoding="utf-8", errors="replace").splitlines()):
                    if "rate_limits" not in line:
                        continue
                    ev = json.loads(line)
                    rl = (ev.get("payload") or {}).get("rate_limits") or ev.get("rate_limits")
                    if isinstance(rl, dict):
                        windows = []
                        pri = rl.get("primary")
                        if isinstance(pri, dict) and pri.get("used_percent") is not None:
                            windows.append({
                                "label": "5 小时窗口",
                                "used_pct": round(float(pri["used_percent"]), 1),
                                "reset_at": int(pri.get("resets_at") or 0),
                            })
                        sec = rl.get("secondary")
                        if isinstance(sec, dict) and sec.get("used_percent") is not None:
                            windows.append({
                                "label": "7 天周限额",
                                "used_pct": round(float(sec["used_percent"]), 1),
                                "reset_at": int(sec.get("resets_at") or 0),
                            })
                        if windows:
                            base_info["windows"] = windows
                            base_info["source"] = "最近会话快照"
                            base_info["note"] = ""
                            return base_info
            except Exception:
                continue

        base_info["source"] = "API Key" if api_key and not access_token else "已登录"
        base_info["note"] = ""
        return base_info

    async def _inspect_claude_quota(self, home: Path) -> dict[str, Any]:
        if gb.binding(self.db, 'claude'):
            return self._local_card('claude')
        spec = ENGINE_SPECS["claude"]
        base_info: dict[str, Any] = {
            "engine": "claude",
            "name": spec["name"],
            "display_mode": "windows",
            "logged_in": False,
            "plan": "",
            "account": "",
            "windows": [],
            "credits": None,
            "source": "",
            "tui_cmd": "claude",
            "note": "尚未登录 Claude Code",
        }

        cred_file = home / ".claude" / ".credentials.json"
        claude_cfg = home / ".claude.json"
        access_token = ""
        if cred_file.exists():
            try:
                cd = json.loads(cred_file.read_text(encoding="utf-8", errors="replace"))
                oauth = cd.get("claudeAiOauth") or {}
                access_token = str(oauth.get("accessToken") or "")
                sub_type = str(oauth.get("subscriptionType") or "")
                if sub_type:
                    base_info["plan"] = sub_type.upper()
                if access_token:
                    base_info["logged_in"] = True
            except Exception:
                pass

        # 本地完全没有 Claude 凭据与配置文件时跳过子进程探活，避免每次强刷平白耗费数百毫秒。
        if not cred_file.exists() and not claude_cfg.exists():
            return base_info

        signature = (_stat_signature(cred_file), _stat_signature(claude_cfg))
        cached = self._claude_status.get(str(home))
        if cached is None or cached[0] != signature:
            try:
                proc = await asyncio.create_subprocess_exec(
                    "/usr/local/bin/claude", "auth", "status", stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.DEVNULL, env={"HOME": str(home), "PATH": "/usr/local/bin:/usr/bin:/bin"},
                )
                out = await _probe_output(proc, 3.5)
                st = json.loads(out)
                # 只缓存展示所需字段，既不缓存授权输出原文，也不缓存瞬时执行失败。
                if isinstance(st, dict) and isinstance(st.get('loggedIn'), bool):
                    cached = signature, st['loggedIn'], str(st.get('email') or ''), str(st.get('subscriptionType') or '')
                    self._claude_status[str(home)] = cached
                else:
                    cached = None
            except Exception:
                cached = None
        if cached and cached[1]:
            base_info['logged_in'] = True
            base_info['account'] = cached[2]
            if cached[3]:
                base_info['plan'] = cached[3].upper()

        if not base_info["logged_in"]:
            return base_info

        if access_token:
            try:
                headers = {
                    "Authorization": f"Bearer {access_token}",
                    "anthropic-beta": "oauth-2025-04-20",
                    "Accept": "application/json",
                    "User-Agent": "claude-code/2.1.333",
                }
                resp = await self._quota_request(
                    "direct", "GET", "https://api.anthropic.com/api/oauth/usage", headers=headers,
                    timeout=httpx.Timeout(6.0, connect=4.0),
                )
                if resp.status_code == 200:
                    ud = resp.json()
                    windows = []
                    fh = ud.get("five_hour")
                    if isinstance(fh, dict) and fh.get("utilization") is not None:
                        windows.append({
                            "label": "5 小时窗口",
                            "used_pct": round(float(fh["utilization"]), 1),
                            "reset_at_iso": str(fh.get("resets_at") or ""),
                        })
                    sd = ud.get("seven_day")
                    if isinstance(sd, dict) and sd.get("utilization") is not None:
                        windows.append({
                            "label": "7 天周限额",
                            "used_pct": round(float(sd["utilization"]), 1),
                            "reset_at_iso": str(sd.get("resets_at") or ""),
                        })
                    s_opus = ud.get("seven_day_opus")
                    if isinstance(s_opus, dict) and s_opus.get("utilization") is not None:
                        windows.append({
                            "label": "Opus 周限额",
                            "used_pct": round(float(s_opus["utilization"]), 1),
                            "reset_at_iso": str(s_opus.get("resets_at") or ""),
                        })
                    if windows:
                        base_info["windows"] = windows
                        base_info["source"] = "官方实时配额"
                        base_info["note"] = ""
                        return base_info
            except Exception:
                pass

        base_info["source"] = "已登录"
        base_info["note"] = ""
        return base_info


    async def _inspect_kimi_quota(self, home: Path) -> dict[str, Any]:
        spec = ENGINE_SPECS.get("kimi", {"name": "Kimi Code"})
        k_auth = inspect_kimi_local_auth(home, self.db)
        base_info: dict[str, Any] = {
            "engine": "kimi",
            "name": spec["name"],
            "display_mode": "windows",
            "logged_in": bool(k_auth["logged_in"]),
            "plan": "API Key" if k_auth["mode"] == "api_key" else ("Kimi Code" if k_auth["logged_in"] else ""),
            "account": str(k_auth.get("account") or ""),
            "windows": [],
            "credits": None,
            "source": "",
            "auth_mode": "kimi_hybrid",
            "tui_cmd": "kimi",
            "note": "尚未登录 Kimi Code（支持终端扫码或填入 sk-kimi- 密钥）",
        }
        if not k_auth["logged_in"] or not k_auth.get("token"):
            return base_info

        try:
            headers = {
                "Authorization": f"Bearer {k_auth['token']}",
                "Accept": "application/json",
                "User-Agent": "KimiCLI/1.51.0",
            }
            resp = await self._quota_request(
                "direct", "GET", "https://api.kimi.com/coding/v1/usages", headers=headers,
                timeout=httpx.Timeout(6.0, connect=3.5),
            )
            if resp.status_code == 200:
                payload = resp.json()
                windows: list[dict[str, Any]] = []

                def _parse_row(d: dict[str, Any], default_lbl: str) -> dict[str, Any] | None:
                    lim = _safe_float(d.get("limit"))
                    used_v = d.get("used")
                    rem_v = d.get("remaining")
                    if used_v is not None:
                        used_f = _safe_float(used_v)
                    elif rem_v is not None and lim > 0:
                        used_f = max(0.0, lim - _safe_float(rem_v))
                    else:
                        pct_direct = d.get("used_percent") or d.get("percentage")
                        if pct_direct is not None:
                            return {
                                "label": str(d.get("name") or d.get("title") or default_lbl),
                                "used_pct": round(_safe_float(pct_direct), 1),
                                "reset_at_iso": str(d.get("reset_at") or d.get("resetAt") or d.get("resetTime") or ""),
                            }
                        return None
                    if lim <= 0:
                        return None
                    rem_f = max(0.0, lim - used_f)
                    pct = min(100.0, max(0.0, round(used_f * 100.0 / lim, 1)))
                    rst_iso = str(d.get("reset_at") or d.get("resetAt") or d.get("resetTime") or "")
                    rst_ts = 0
                    rst_in = _safe_float(d.get("reset_in") or d.get("resetIn") or d.get("ttl") or 0)
                    if rst_in > 0 and not rst_iso:
                        rst_ts = int(time.time() + rst_in)
                    row_out: dict[str, Any] = {
                        "label": str(d.get("name") or d.get("title") or default_lbl),
                        "used_pct": pct,
                        "value_text": f"剩余 {_fmt_credit_num(rem_f)} / {_fmt_credit_num(lim)} (已用 {_fmt_pct(pct)})",
                    }
                    if rst_iso:
                        row_out["reset_at_iso"] = rst_iso
                    if rst_ts:
                        row_out["reset_at"] = rst_ts
                    return row_out

                raw_limits = payload.get("limits")
                if isinstance(raw_limits, list):
                    for idx, item in enumerate(raw_limits):
                        if not isinstance(item, dict):
                            continue
                        detail = item.get("detail") if isinstance(item.get("detail"), dict) else item
                        win_meta = item.get("window") if isinstance(item.get("window"), dict) else {}
                        dur = int(_safe_float(win_meta.get("duration") or item.get("duration") or 0))
                        tunit = str(win_meta.get("timeUnit") or item.get("timeUnit") or "").upper()
                        lbl = str(item.get("name") or item.get("title") or detail.get("name") or "")
                        if not lbl and dur > 0:
                            if "MINUTE" in tunit:
                                lbl = f"{dur // 60} 小时窗口" if dur >= 60 and dur % 60 == 0 else f"{dur} 分钟窗口"
                            elif "HOUR" in tunit:
                                lbl = f"{dur} 小时窗口"
                            elif "DAY" in tunit:
                                lbl = f"{dur} 天周限额"
                        row = _parse_row(detail, lbl or f"配额窗口 #{idx + 1}")
                        if row:
                            windows.append(row)

                usage_top = payload.get("usage")
                if isinstance(usage_top, dict):
                    top_row = _parse_row(usage_top, "7 天周限额")
                    if top_row:
                        windows.append(top_row)

                if windows:
                    base_info["windows"] = windows[:4]
                    base_info["source"] = "官方实时配额"
                    base_info["note"] = ""
                    return base_info
        except Exception:
            pass

        base_info["source"] = "已就绪"
        base_info["note"] = ""
        return base_info

    async def _inspect_glm_quota(self) -> dict[str, Any]:
        spec = ENGINE_SPECS.get("glm", {"name": "GLM Coding"})
        gcfg = get_glm_config(self.db, include_secret=True) if self.db is not None else {"has_key": False, "site": "cn"}
        has_key = bool(gcfg.get("has_key") and gcfg.get("api_key"))
        site_label = "Z.ai 国际站" if gcfg.get("site") == "intl" else "智谱国内站"
        base_info: dict[str, Any] = {
            "engine": "glm",
            "name": spec["name"],
            "display_mode": "windows",
            "logged_in": has_key,
            "plan": site_label if has_key else "",
            "account": str(gcfg.get("masked_key") or "") if has_key else "",
            "windows": [],
            "credits": None,
            "source": "",
            "auth_mode": "glm_key",
            "tui_cmd": "",
            "note": "" if has_key else "尚未配置智谱 GLM Coding Plan API Key",
        }
        if not has_key:
            return base_info

        quota_url = str(gcfg.get("quota_url") or "https://open.bigmodel.cn/api/monitor/usage/quota/limit")
        api_key = str(gcfg.get("api_key") or "")
        try:
            headers = {
                "Authorization": f"Bearer {api_key}",
                "Accept": "application/json",
                "Content-Type": "application/json",
            }
            resp = await self._quota_request(
                "direct", "GET", quota_url, headers=headers,
                timeout=httpx.Timeout(6.0, connect=3.5),
            )
            if resp.status_code == 200:
                payload = resp.json()
                data = payload.get("data") if isinstance(payload, dict) else None
                limits = (data or {}).get("limits") if isinstance(data, dict) else None
                if isinstance(limits, list):
                    windows: list[dict[str, Any]] = []
                    for lim in limits:
                        if not isinstance(lim, dict):
                            continue
                        ltype = str(lim.get("type") or "")
                        pct = lim.get("percentage")
                        if pct is None:
                            tot_v = _safe_float(lim.get("usage") or lim.get("limit"))
                            cur_v = _safe_float(lim.get("currentValue") or lim.get("used"))
                            if tot_v > 0:
                                pct = round(cur_v * 100.0 / tot_v, 1)
                        if pct is None:
                            continue
                        unit = lim.get("unit")
                        num = int(_safe_float(lim.get("number") or 0))
                        if "TIME" in ltype:
                            lbl = "MCP / 工具月配额"
                        elif unit == 3 or num == 5:
                            lbl = "5 小时窗口"
                        elif unit == 6 or num == 7:
                            lbl = "7 天周限额"
                        else:
                            lbl = str(lim.get("name") or "套餐限额")
                        nxt_ms = _safe_float(lim.get("nextResetTime") or 0)
                        w_entry: dict[str, Any] = {
                            "label": lbl,
                            "used_pct": min(100.0, max(0.0, round(_safe_float(pct), 1))),
                        }
                        if nxt_ms > 1e11:
                            w_entry["reset_at"] = int(nxt_ms / 1000)
                        elif nxt_ms > 1e9:
                            w_entry["reset_at"] = int(nxt_ms)
                        windows.append(w_entry)
                    if data.get("level"):
                        base_info["plan"] = f"{site_label} {str(data['level']).upper()}"
                    if windows:
                        base_info["windows"] = windows[:4]
                        base_info["source"] = "官方实时配额"
                        base_info["note"] = ""
                        return base_info
        except Exception:
            pass

        base_info["source"] = "Key 已配置"
        base_info["note"] = ""
        return base_info


    async def _inspect_muse_quota(self, home: Path) -> dict[str, Any]:
        if gb.binding(self.db, "muse"):
            return self._local_card("muse")
        spec = ENGINE_SPECS["muse"]
        base_info: dict[str, Any] = {
            "engine": "muse",
            "name": spec["name"],
            "display_mode": "windows",
            "logged_in": False,
            "plan": "",
            "account": "",
            "windows": [],
            "credits": None,
            "source": "",
            "tui_cmd": "muse usage",
            "note": "尚未登录 Meta Muse CLI",
        }

        locations = ('.muse', '.config/muse', '.local/share/muse')
        signature = tuple(_stat_signature(home / name / part) for name in locations for part in ('', 'auth.json'))
        cached = self._muse_signed_out.get(str(home))
        if cached and cached[0] == signature and time.monotonic() < cached[1]:
            return base_info
        if not any(signature):
            self._muse_signed_out[str(home)] = signature, time.monotonic() + 60
            return base_info

        auth_meta = inspect_muse_local_auth(home)
        if auth_meta.get("auth_mode"):
            base_info["auth_mode"] = auth_meta["auth_mode"]

        env = self.exit_router.build_cli_env(
            {
                "HOME": str(home),
                "PATH": "/usr/local/bin:/usr/bin:/bin",
                "NO_COLOR": "1",
                "MUSE_NO_AUTO_UPDATE": "1",
            },
            "direct",
            pty_mode=False,
        )
        try:
            proc = await asyncio.create_subprocess_exec(
                "/usr/local/bin/muse",
                "usage",
                "--json",
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.STDOUT,
                env=env,
            )
            out = await _probe_output(proc, 5.0)
            raw_txt = out.decode("utf-8", errors="replace").strip()
            if "not logged in" in raw_txt.lower() and not auth_meta.get("logged_in"):
                self._muse_signed_out[str(home)] = signature, time.monotonic() + 60
                return base_info

            ud: Any = None
            if raw_txt:
                try:
                    ud = json.loads(raw_txt)
                except Exception:
                    for line in reversed(raw_txt.splitlines()):
                        s_line = line.strip()
                        if s_line.startswith("{") and s_line.endswith("}"):
                            try:
                                ud = json.loads(s_line)
                                break
                            except Exception:
                                continue

            parsed = parse_muse_usage_payload(ud, auth_meta, raw_txt, returncode=proc.returncode)
            if not parsed["logged_in"]:
                self._muse_signed_out[str(home)] = signature, time.monotonic() + 60
                return base_info

            self._muse_signed_out.pop(str(home), None)
            base_info.update(
                logged_in=True,
                plan=parsed["plan"],
                account=parsed["account"],
                windows=parsed["windows"],
                source=parsed["source"],
                note=parsed["note"],
            )
            return base_info
        except Exception:
            if auth_meta.get("logged_in"):
                parsed = parse_muse_usage_payload(None, auth_meta, "")
                base_info.update(
                    logged_in=True,
                    plan=parsed["plan"],
                    account=parsed["account"],
                    windows=parsed["windows"],
                    source=parsed["source"] or "本地凭据已授权",
                    note=parsed["note"],
                )
                return base_info

        return base_info
