from __future__ import annotations

import asyncio
import base64
import copy
import ipaddress
import json
import math
import os
import secrets
import socket
import time
from pathlib import Path
from typing import Any, Callable
from urllib.parse import urlsplit

import httpx

from .config import DEFAULT_EXITS, HOME_DIR
from .attachments import image_paths
from .telemetry_core import estimate_model_usage_cost_usd, estimate_text_tokens, estimate_turn_cost_usd, resolve_model_rates
from .db import HubDatabase
from .exit_proxy import LocalExitProxyRouter

CUSTOM_PROVIDERS_KEY = "custom_providers"
OFFICIAL_ID = "custom_openai_official"
OFFICIAL_BASE = "https://api.openai.com/v1"
OFFICIAL_SETTING = "openai_official_config"
BUDGET_FIELDS = ("daily_limit_usd", "total_limit_usd")
_UNSET = object()
GLM_CONFIG_KEY = "glm_coding_config"
KIMI_CONFIG_KEY = "kimi_coding_config"


def split_leading_think_block(raw_text: str) -> tuple[str, str]:
    """拆分回复首部的 <think>...</think> 思考块，兼容流式半截标签分片且不误伤正文内字面量。"""
    if not raw_text:
        return "", ""
    stripped = raw_text.lstrip()
    if not stripped:
        return "", raw_text
    low = stripped.lower()
    # 流式开头尚不足 '<think>' 长度但前缀完全吻合时暂缓输出，避免正文闪现半截标签
    if len(low) < 7 and "<think>".startswith(low):
        return "", ""
    if not low.startswith("<think>"):
        return "", raw_text
    end_idx = low.find("</think>")
    if end_idx == -1:
        # 仍处于流式思考阶段，清洗末尾可能残缺的 '</thin' 半截闭合前缀
        think_body = stripped[7:]
        for tail_len in range(min(7, len(think_body)), 0, -1):
            if "</think>".startswith(think_body[-tail_len:].lower()):
                think_body = think_body[:-tail_len]
                break
        return think_body.lstrip("\r\n"), ""
    think_body = stripped[7:end_idx].strip()
    clean_content = stripped[end_idx + 8 :].lstrip("\r\n")
    return think_body, clean_content


def mask_secret(val: str) -> str:
    s = (val or "").strip()
    if not s:
        return ""
    if len(s) <= 10:
        return "••••"
    return f"{s[:6]}••••{s[-4:]}"


from .config import local_gateway_specs


def is_trusted_local_gateway_url(url: str) -> bool:
    try:
        parsed = urlsplit(url)
        return (parsed.scheme in ('http', 'https') and parsed.hostname in ('127.0.0.1', 'localhost', '::1')
                and parsed.username is None and parsed.password is None and parsed.port != 0
                and not any(c in url for c in ('?', '#', chr(92))) and not any(c.isspace() for c in url))
    except (ValueError, TypeError):
        return False


def is_configured_gateway_url(url: str) -> bool:
    return any(row['base_url'] == url.rstrip('/') for row in local_gateway_specs())


def uses_direct_gateway_access(url: str) -> bool:
    return is_trusted_local_gateway_url(url) or is_configured_gateway_url(url)


def validate_public_base_url(raw_url: str) -> str:
    url = (raw_url or "").strip().rstrip("/")
    if not url:
        raise ValueError("请输入 Base URL")
    if not url.startswith(("https://", "http://")):
        url = "https://" + url
    parsed = urlsplit(url)
    if parsed.scheme not in ("https", "http") or not parsed.hostname:
        raise ValueError("Base URL 格式不合法")
    if parsed.username is not None or parsed.password is not None or any(c in url for c in ('?', '#', chr(92))) or not url.isprintable():
        raise ValueError("Base URL 不支持凭据、查询参数或片段")
    if uses_direct_gateway_access(url):
        return url
    host = parsed.hostname.strip().lower()
    if host.rstrip(".") in ("localhost", "ip6-localhost") or host.endswith((".local", ".internal")):
        raise ValueError("安全限制：不允许填写本机或内网地址")

    def _check_ip(ip_str: str) -> None:
        addr = ipaddress.ip_address(ip_str)
        if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped:
            addr = addr.ipv4_mapped
        if (
            addr.is_loopback
            or addr.is_private
            or addr.is_link_local
            or addr.is_multicast
            or addr.is_reserved
            or addr.is_unspecified
            or addr in ipaddress.ip_network("100.64.0.0/10")
        ):
            raise ValueError("安全限制：不允许访问私网、回环或保留网段")

    try:
        _check_ip(host)
    except ValueError as ve:
        if "安全限制" in str(ve):
            raise
        # Hostname: resolve best-effort locally; if DNS resolves to private/loopback, block
        try:
            infos = socket.getaddrinfo(host, parsed.port or 443, proto=socket.IPPROTO_TCP)
            for info in infos:
                ip_cand = info[4][0]
                _check_ip(ip_cand)
        except ValueError:
            raise
        except Exception:
            pass
    return url


def normalize_openai_v1_base(base_url: str) -> str:
    clean = base_url.strip().rstrip("/")
    if clean.endswith('/responses'):
        return clean.removesuffix('/responses')
    if clean.endswith(("/v1", "/v4", "/coding/v1", "/api/paas/v4", "/api/coding/paas/v4")):
        return clean
    if clean.endswith("/chat/completions"):
        return clean[: -len("/chat/completions")]
    if clean.endswith("/messages"):
        return clean[: -len("/messages")]
    return clean + "/v1"


def normalize_anthropic_base(base_url: str) -> str:
    clean = base_url.strip().rstrip("/")
    if clean.endswith("/v1/messages"):
        return clean[: -len("/v1/messages")]
    if clean.endswith("/v1"):
        return clean[: -len("/v1")]
    return clean


def _multiplier(value):
    return max(0.0, min(100.0, float(value)))


def _normalize_limit(value):
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    try:
        amount = float(value)
    except (TypeError, ValueError, OverflowError) as exc:
        raise ValueError('费用限额必须是有效的美元金额') from exc
    if isinstance(value, bool) or not math.isfinite(amount):
        raise ValueError('费用限额必须是有效的美元金额')
    return amount if amount > 0 else None


def _limits(previous, daily=_UNSET, total=_UNSET):
    return {key: _normalize_limit(previous.get(key) if value is _UNSET else value)
            for key, value in zip(BUDGET_FIELDS, (daily, total))}


def official_provider(db: HubDatabase, include_secret: bool = False) -> dict[str, Any] | None:
    config = db.get_setting(OFFICIAL_SETTING) or {}
    key = config.get("api_key", "")
    if not key:
        return None
    return {
        "id": OFFICIAL_ID, "name": "OpenAI 官方 API", "base_url": OFFICIAL_BASE,
        "protocol": "openai", "models": config["models"], "default_model": config["default_model"],
        "default_exit": config["default_exit"], "cost_multiplier": 1.0,
        "has_key": True, "masked_key": "••••", "updated_at": config["updated_at"],
        **_limits(config),
        **({"api_key": key} if include_secret else {}),
    }


async def configure_official(db: HubDatabase, router: LocalExitProxyRouter, key: str, exit_id: str,
                             *, daily_limit_usd=_UNSET, total_limit_usd=_UNSET) -> None:
    _limits({}, daily_limit_usd, total_limit_usd)
    prev = official_provider(db, include_secret=True) or {}
    key = key.strip() or prev.get("api_key", "")
    if not key:
        raise ValueError("请填写 OpenAI 官方 API Key")
    if exit_id not in DEFAULT_EXITS or exit_id == "auto":
        raise ValueError("请选择有效的出口线路")
    models = await fetch_remote_models(OFFICIAL_BASE, key, router, exit_id)
    # 官方列表还包含音视频、嵌入和仅限 Responses 接口的模型。
    def chat_model(mid: str) -> bool:
        base = mid.split(":")[1] if mid.startswith("ft:") else mid
        return base.startswith(("gpt-", "chatgpt-", "o1", "o3", "o4")) and not any(
            part in base for part in ("audio", "realtime", "transcribe", "tts", "image", "embedding",
                                      "codex", "deep-research", "instruct", "-pro", "search", "computer-use"))
    models = sorted(m for m in models if chat_model(m))
    if not models:
        raise ValueError("该 Key 未列出工作台支持的对话模型，原配置未修改")
    default = next((m for m in (prev.get("default_model"), "gpt-4.1-mini", "gpt-4o-mini") if m in models), models[0])
    # 拉取模型期间可能刚保存预算，未传的值以提交前的配置为准。
    latest = db.get_setting(OFFICIAL_SETTING) or {}
    db.set_setting(OFFICIAL_SETTING, dict(api_key=key, default_exit=exit_id, models=models,
                   default_model=default, updated_at=time.time(), **_limits(latest, daily_limit_usd, total_limit_usd)))


def list_custom_providers(db: HubDatabase, include_secret: bool = False, *, include_budget: bool = False) -> list[dict[str, Any]]:
    raw = db.get_setting(CUSTOM_PROVIDERS_KEY) or []
    if not isinstance(raw, list):
        raw = []
    official = official_provider(db, include_secret)
    out = [official] if official else []
    for item in raw:
        if not isinstance(item, dict) or not item.get("id") or item["id"] == OFFICIAL_ID:
            continue
        entry = {
            "id": str(item["id"]),
            "name": str(item.get("name") or "自定义渠道"),
            "protocol": str(item.get("protocol") or "openai"),
            "base_url": str(item.get("base_url") or ""),
            "default_exit": str(item.get("default_exit") or "direct"),
            "models": [str(m) for m in (item.get("models") or []) if str(m).strip()],
            "default_model": str(item.get("default_model") or ""),
            "cost_multiplier": _multiplier(item.get("cost_multiplier", 1.0)),
            "masked_key": mask_secret(str(item.get("api_key") or "")),
            "has_key": bool(str(item.get("api_key") or "").strip()),
            "updated_at": float(item.get("updated_at") or 0),
            **_limits(item),
        }
        for field in ("source", "gateway_meta"):
            if field in item:
                entry[field] = item[field]
        if include_secret:
            entry["api_key"] = str(item.get("api_key") or "")
        out.append(entry)
    return with_provider_budgets(db, out) if include_budget and not include_secret else out


def get_custom_provider(db: HubDatabase, provider_id: str, include_secret: bool = True) -> dict[str, Any] | None:
    for p in list_custom_providers(db, include_secret=include_secret):
        if p["id"] == provider_id:
            return p
    return None


def with_provider_budgets(db: HubDatabase, providers: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [dict(p, budget=get_provider_budget_status(db, p['id'], _provider=p)) if p.get('id') else p
            for p in providers]


def get_provider_budget_status(db: HubDatabase, provider_id: str, extra_cost_usd: float = 0.0, *,
                               exclude_run_id: str = '', exclude_message_id=None, _provider=None) -> dict[str, Any]:
    provider = _provider if _provider is not None else get_custom_provider(db, provider_id, include_secret=False)
    limits = _limits(provider or {})
    spend = db.query_provider_spend(provider_id, exclude_run_id=exclude_run_id, exclude_message_id=exclude_message_id)
    extra = max(0.0, extra_cost_usd)
    spend['today_cost_usd'] += extra
    spend['total_cost_usd'] += extra
    result = dict(provider_id=provider_id, **spend, **limits, exhausted=False, reason='')
    for scope, spent in (('daily', spend['today_cost_usd']), ('total', spend['total_cost_usd'])):
        limit = limits[f'{scope}_limit_usd']
        reached = limit is not None and (spent >= limit or math.isclose(spent, limit, rel_tol=0, abs_tol=min(1e-12, limit * 1e-6)))
        result[f'{scope}_remaining_usd'] = (0.0 if reached else limit - spent) if limit is not None else None
        pct = spent / limit * 100 if limit is not None else None
        result[f'{scope}_used_pct'] = (pct if math.isfinite(pct) else 100.0) if pct is not None else None
        if reached and not result['exhausted']:
            result.update(exhausted=True, reason=scope)
    return result


def set_provider_budget(db: HubDatabase, provider_id: str, *, daily_limit_usd=_UNSET, total_limit_usd=_UNSET) -> bool:
    if provider_id == OFFICIAL_ID:
        row = db.get_setting(OFFICIAL_SETTING) or {}
        if not row.get('api_key'):
            return False
        db.set_setting(OFFICIAL_SETTING, dict(row, **_limits(row, daily_limit_usd, total_limit_usd), updated_at=time.time()))
        return True
    rows = db.get_setting(CUSTOM_PROVIDERS_KEY) or []
    for i, row in enumerate(rows):
        if isinstance(row, dict) and row.get('id') == provider_id:
            rows[i] = dict(row, **_limits(row, daily_limit_usd, total_limit_usd), updated_at=time.time())
            db.set_setting(CUSTOM_PROVIDERS_KEY, rows)
            return True
    return False


class ProviderBudgetStopped(RuntimeError):
    """已用完费用限额，或无法安全计费。"""


def provider_budget_error(db, provider_id, *, acc=None, model='', pending=(0, 0, 0), exclude_run_id='', exclude_message_id=None) -> str:
    if db is None or not provider_id:
        return ''
    provider = get_custom_provider(db, provider_id, include_secret=False)
    if not provider or not any(provider.get(field) is not None for field in BUDGET_FIELDS):
        return ''
    multiplier = provider['cost_multiplier']
    extra = 0.0
    if acc is not None:
        model = model or acc.detected_model or acc.model
        rates = resolve_model_rates(provider_id, model, multiplier)
        mu_cost, mu_known, breakdown = estimate_model_usage_cost_usd(provider_id, acc.model_usage, multiplier)
        if mu_known and (len(breakdown) > 1 or not rates['pricing_known']):
            extra = mu_cost
        elif rates['pricing_known']:
            inputs, cached, outputs = (getattr(acc, field) + delta for field, delta in
                zip(('input_tokens', 'cached_tokens', 'output_tokens'), pending))
            extra = estimate_turn_cost_usd(provider_id, model, inputs, cached, outputs, multiplier)
        else:
            extra = acc.cost_usd * multiplier
    status = get_provider_budget_status(db, provider_id, extra_cost_usd=extra, exclude_run_id=exclude_run_id,
                                        exclude_message_id=exclude_message_id, _provider=provider)
    if status['exhausted']:
        daily = status['reason'] == 'daily'
        used = status['today_cost_usd' if daily else 'total_cost_usd']
        limit = status['daily_limit_usd' if daily else 'total_limit_usd']
        scope = '每日' if daily else '累计'
        return f'{provider["name"]}已达{scope}费用限额，已自动停止（已用 ${used:.6g} / 上限 ${limit:.6g}）。可在用量与配额中调整限额。'
    if multiplier and model and not resolve_model_rates(provider_id, model)['pricing_known'] and acc is None:
        return f'{provider["name"]}已设置费用限额，但模型 {model} 缺少参考费率，已阻止发起无法计费的请求。可在用量与配额中调整限额，或切换模型。'
    return ''


def check_gateway_destination(db, provider_id, base_url):
    if not provider_id or not base_url:
        return
    provider = get_custom_provider(db, 'custom_' + provider_id.removeprefix('custom_'), include_secret=False)
    if (provider and provider.get('source') == 'local-gateway'
            and base_url.rstrip('/') != provider['base_url']):
        raise ValueError('网关渠道地址已固定，请通过导入入口切换网关')


def upsert_custom_provider(
    db: HubDatabase,
    name: str,
    base_url: str,
    api_key: str = "",
    protocol: str = "openai",
    default_exit: str = "direct",
    models: list[str] | None = None,
    default_model: str = "",
    provider_id: str = "",
    cost_multiplier: float | None = None,
    source: str | None = None,
    gateway_meta: dict | None = None,
    *, daily_limit_usd=_UNSET, total_limit_usd=_UNSET,
) -> dict[str, Any]:
    clean_name = (name or "").strip()[:40] or "自定义 API"
    clean_url = validate_public_base_url(base_url)
    proto = "openai-responses" if protocol == "codex" else protocol
    if proto not in ("openai", "anthropic", "responses", "openai-responses"):
        proto = "openai"
    exit_id = default_exit if default_exit in DEFAULT_EXITS and default_exit != "auto" else "direct"

    raw_list = db.get_setting(CUSTOM_PROVIDERS_KEY) or []
    if not isinstance(raw_list, list):
        raw_list = []

    pid = (provider_id or "").strip()
    if pid and not pid.startswith("custom_"):
        pid = "custom_" + pid
    if pid == OFFICIAL_ID:
        raise ValueError("请使用 OpenAI 官方 API 专用入口")
    if not pid:
        pid = "custom_" + secrets.token_hex(4)

    existing: dict[str, Any] | None = None
    for item in raw_list:
        if isinstance(item, dict) and item.get("id") == pid:
            existing = item
            break

    final_key = (api_key or "").strip()
    if not final_key and existing:
        final_key = str(existing.get("api_key") or "").strip()
    if not final_key:
        raise ValueError("请输入有效的 API Key")

    clean_models: list[str] = []
    seen_m: set[str] = set()
    src_models = models if models is not None else ((existing or {}).get("models") or [])
    for m in src_models:
        ms = str(m or "").strip()
        if ms and ms not in seen_m:
            seen_m.add(ms)
            clean_models.append(ms)

    def_mod = (default_model or "").strip()
    if not def_mod and clean_models:
        def_mod = clean_models[0]

    record = {
        "id": pid,
        **_limits(existing or {}, daily_limit_usd, total_limit_usd),
        "cost_multiplier": _multiplier((existing or {}).get("cost_multiplier", 1.0) if cost_multiplier is None else cost_multiplier),
        "name": clean_name,
        "protocol": proto,
        "base_url": clean_url,
        "api_key": final_key,
        "default_exit": exit_id,
        "models": clean_models[:300],
        "default_model": def_mod,
        "updated_at": time.time(),
    }

    for field, value in (("source", source), ("gateway_meta", gateway_meta)):
        if value is not None:
            record[field] = value
        elif existing and field in existing:
            record[field] = existing[field]
    if existing is not None:
        idx = raw_list.index(existing)
        raw_list[idx] = record
    else:
        raw_list.append(record)

    db.set_setting(CUSTOM_PROVIDERS_KEY, raw_list)
    return next(p for p in list_custom_providers(db) if p["id"] == pid)


def delete_custom_provider(db: HubDatabase, provider_id: str) -> bool:
    if provider_id == OFFICIAL_ID:
        existed = bool(official_provider(db))
        db.set_setting(OFFICIAL_SETTING, {})
        return existed
    raw_list = db.get_setting(CUSTOM_PROVIDERS_KEY) or []
    if not isinstance(raw_list, list):
        return False
    filtered = [x for x in raw_list if isinstance(x, dict) and x.get("id") != provider_id]
    if len(filtered) == len(raw_list):
        return False
    db.set_setting(CUSTOM_PROVIDERS_KEY, filtered)
    return True


async def fetch_remote_models(
    base_url: str,
    api_key: str,
    exit_router: LocalExitProxyRouter,
    exit_id: str = "direct",
) -> list[str]:
    clean_url = validate_public_base_url(base_url)
    key = (api_key or "").strip()
    if not key:
        raise ValueError("请先填写 API Key")

    candidates: list[str] = []
    if clean_url.endswith(("/v1", "/v4", "/coding/v1", "/api/paas/v4", "/api/coding/paas/v4")):
        candidates.append(f"{clean_url}/models")
    else:
        candidates.append(f"{clean_url}/v1/models")
        candidates.append(f"{clean_url}/models")

    eff_exit = exit_id if exit_id in DEFAULT_EXITS and exit_id != "auto" else "direct"
    headers = {
        "Authorization": f"Bearer {key}",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "Accept": "application/json",
        "User-Agent": "TailAI-Hub/2.1",
    }

    if clean_url == OFFICIAL_BASE:
        headers.pop("x-api-key")
        headers.pop("anthropic-version")

    last_err = ""
    async with httpx.AsyncClient(
        proxy=None if uses_direct_gateway_access(clean_url) else exit_router.proxy_url_for(eff_exit),
        timeout=httpx.Timeout(12.0, connect=5.0),
        trust_env=False,
        follow_redirects=False,
    ) as client:
        for url in candidates:
            try:
                resp = await client.get(url, headers=headers)
                if resp.status_code != 200:
                    last_err = f"HTTP {resp.status_code}"
                    continue
                payload = resp.json()
                items = []
                if isinstance(payload, dict):
                    items = payload.get("data") or payload.get("models") or []
                elif isinstance(payload, list):
                    items = payload
                models: list[str] = []
                seen: set[str] = set()
                for it in items:
                    mid = ""
                    if isinstance(it, str):
                        mid = it.strip()
                    elif isinstance(it, dict):
                        mid = str(it.get("id") or it.get("name") or "").strip()
                    if mid.startswith("models/"):
                        mid = mid[len("models/") :]
                    if mid and key not in mid and mid not in seen:
                        seen.add(mid)
                        models.append(mid)
                if models:
                    return models
                last_err = "接口返回成功但模型列表为空"
            except Exception as exc:
                last_err = type(exc).__name__

    raise RuntimeError(f"拉取模型列表失败：{last_err or '未知错误'}")


from . import engine_accounts as ea


def get_glm_config(db: HubDatabase, include_secret: bool = False) -> dict[str, Any]:
    raw = db.get_setting(ea.scoped(GLM_CONFIG_KEY, ea.active(db, 'glm'))) or {}
    if not isinstance(raw, dict):
        raw = {}
    key = str(raw.get("api_key") or "").strip()
    site = str(raw.get("site") or "cn").strip()
    if site not in ("cn", "intl"):
        site = "cn"
    out: dict[str, Any] = {
        "site": site,
        "has_key": bool(key),
        "masked_key": mask_secret(key),
        "anthropic_base": "https://api.z.ai/api/anthropic" if site == "intl" else "https://open.bigmodel.cn/api/anthropic",
        "quota_url": "https://api.z.ai/api/monitor/usage/quota/limit" if site == "intl" else "https://open.bigmodel.cn/api/monitor/usage/quota/limit",
    }
    if include_secret:
        out["api_key"] = key
    return out


def set_glm_config(db: HubDatabase, api_key: str, site: str = "cn") -> dict[str, Any]:
    prev = get_glm_config(db, include_secret=True)
    clean_site = "intl" if site == "intl" else "cn"
    clean_key = (api_key or "").strip()
    if clean_key == "__CLEAR__":
        clean_key = ""
    elif not clean_key:
        clean_key = prev.get("api_key", "")
    db.set_setting(ea.scoped(GLM_CONFIG_KEY, ea.active(db, 'glm')), {"api_key": clean_key, "site": clean_site, "updated_at": time.time()})
    return get_glm_config(db, include_secret=False)


def get_kimi_config(db: HubDatabase, include_secret: bool = False) -> dict[str, Any]:
    raw = db.get_setting(ea.scoped(KIMI_CONFIG_KEY, ea.active(db, 'kimi'))) or {}
    if not isinstance(raw, dict):
        raw = {}
    key = str(raw.get("api_key") or "").strip()
    out: dict[str, Any] = {
        "has_key": bool(key),
        "masked_key": mask_secret(key),
    }
    if include_secret:
        out["api_key"] = key
    return out


def set_kimi_config(db: HubDatabase, api_key: str) -> dict[str, Any]:
    clean_key = (api_key or "").strip()
    if clean_key == "__CLEAR__":
        clean_key = ""
    db.set_setting(ea.scoped(KIMI_CONFIG_KEY, ea.active(db, 'kimi')), {"api_key": clean_key, "updated_at": time.time()})
    return get_kimi_config(db, include_secret=False)


def build_dynamic_engine_spec(provider: dict[str, Any]) -> dict[str, Any]:
    models = provider.get("models") or []
    def_mod = provider.get("default_model") or (models[0] if models else "")
    preset_models: list[dict[str, str]] = []
    for m in models:
        preset_models.append({
            "id": m,
            "label": m,
            "tag": "默认" if m == def_mod else "",
        })
    if not preset_models:
        preset_models.append({"id": def_mod or "gpt-4o", "label": def_mod or "请先获取模型列表", "tag": "自定义"})

    proto_label = {
        "openai": "OpenAI /v1 兼容",
        "anthropic": "Anthropic /messages 兼容",
        "responses": "OpenAI /responses (Codex)",
        'openai-responses': 'OpenAI /responses (SSE)',
    }.get(provider.get("protocol", "openai"), "OpenAI 兼容")

    return {
        "id": provider["id"],
        "name": provider["name"],
        "vendor": f"自定义 API · {proto_label}",
        "binary": "/usr/local/bin/claude",
        "default_exit": provider.get("default_exit") or "direct",
        "login_cmd": "",
        "login_hint": f"自定义渠道 ({provider.get('base_url', '')})，支持一键刷新 /models 模型列表。",
        "preset_models": preset_models,
        "efforts": ["", "low", "medium", "high", "xhigh"],
        "is_custom": True,
        "protocol": provider.get("protocol", "openai"),
        "base_url": provider.get("base_url", ""),
        "masked_key": provider.get("masked_key", ""),
        "default_model": def_mod,
        "installed": True,
        "logged_in": bool(provider.get("has_key")),
        "auth_detail": f"{proto_label} · 已同步 {len(models)} 个模型",
    }


def _resolve_workspace_target(workspace_dir: str, rel_or_abs: str) -> Path:
    ws = Path(workspace_dir).resolve()
    raw = (rel_or_abs or ".").strip()
    p = Path(raw)
    if not p.is_absolute():
        p = (ws / p).resolve()
    else:
        p = p.resolve()
    if not p.is_relative_to(ws):
        raise ValueError('路径超出工作区')
    return p


async def _exec_local_tool(
    name: str,
    args: dict[str, Any],
    workspace_dir: str,
    allow_writes: bool,
    db: HubDatabase | None = None,
) -> tuple[str, bool]:
    try:
        if name == 'inspect_diff':
            from .workbench_ops import inspect_workspace_git
            path = args.get('path', '')
            if not isinstance(path, str) or Path(path).is_absolute() or '..' in Path(path).parts or path.startswith('-'):
                raise ValueError('目标文件必须是工作区内的相对路径')
            if args.get('run_id'):
                from .subagent_harness import inspect_run_diff
                return inspect_run_diff(db, args['run_id'], path, workspace_dir), False
            if path:
                _resolve_workspace_target(workspace_dir, path)
            result = await asyncio.to_thread(inspect_workspace_git, workspace_dir, [{'path': workspace_dir}], path, max_diff_chars=18000)
            if not result['is_git']:
                return '当前工作区不是 Git 仓库，请指定 run_id 查看本轮净变更或用 read_file 审查文件。', True
            return json.dumps({key: result[key] for key in ('summary', 'files', 'diff', 'truncated')}, ensure_ascii=False), False
        if name in ('edit_file', 'search_files'):
            return await asyncio.to_thread(_file_tool, name, args, workspace_dir, allow_writes)
        if name == "list_dir":
            target = _resolve_workspace_target(workspace_dir, str(args.get("path") or "."))
            if not target.exists():
                return f"路径不存在: {target}", True
            if target.is_file():
                return f"文件: {target} ({target.stat().st_size} bytes)", False
            entries = sorted(target.iterdir(), key=lambda x: (not x.is_dir(), x.name.lower()))[:200]
            lines = [f"{'[DIR] ' if e.is_dir() else '      '}{e.name}" for e in entries]
            return "\n".join(lines) or "(空目录)", False

        if name == "read_file":
            target = _resolve_workspace_target(workspace_dir, str(args.get("path") or ""))
            if not target.is_file():
                return f"文件不存在: {target}", True
            text = target.read_text(encoding="utf-8", errors="replace")
            all_lines = text.splitlines()
            s_line = max(1, int(args.get("start_line") or 1))
            e_line = min(len(all_lines), int(args.get("end_line") or (s_line + 250)))
            snippet = "\n".join(f"{idx}: {all_lines[idx - 1]}" for idx in range(s_line, e_line + 1))
            return snippet[:24000] or "(空文件)", False

        if name == "write_file":
            if not allow_writes:
                return "当前处于只读规划模式 (Plan)，禁止写入文件。", True
            target = _resolve_workspace_target(workspace_dir, str(args.get("path") or ""))
            ws_root = Path(workspace_dir).resolve()
            if ws_root not in target.parents and target != ws_root:
                return f"安全限制：仅允许写入当前工作目录 ({ws_root}) 内文件。", True
            target.parent.mkdir(parents=True, exist_ok=True)
            content = str(args.get("content") or "")
            target.write_text(content, encoding="utf-8")
            return f"已写入 {target} ({len(content)} 字符)", False

        if name == "run_command":
            if not allow_writes:
                return "当前处于只读规划模式 (Plan)，禁止执行 Shell 命令。", True
            cmd_text = str(args.get("command") or "").strip()
            if not cmd_text:
                return "空命令", True
            env = dict(os.environ, HOME=str(HOME_DIR))

            proc = await asyncio.create_subprocess_shell(
                cmd_text,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.STDOUT,
                cwd=workspace_dir,
                env=env,
                start_new_session=True,
            )
            try:
                out, _ = await asyncio.wait_for(proc.communicate(), timeout=45.0)
            except asyncio.TimeoutError:
                try:
                    proc.kill()
                except Exception:
                    pass
                return "命令执行超过 45 秒已超时终止", True
            txt = out.decode("utf-8", errors="replace")[:16000]
            return f"[exit={proc.returncode}]\n{txt}", (proc.returncode != 0)

        return f"未知工具: {name}", True
    except Exception as exc:
        return f"工具执行异常: {exc}", True


OPENAI_AGENT_TOOLS_WRITE = [
    {'type': 'function', 'function': {'name': 'inspect_diff', 'description': '只读查看当前工作区的 Git 变更文件列表与代码差异（diff），用于主审审查子代理改动。',
        'parameters': {'type': 'object', 'properties': {'run_id': {'type': 'string', 'description': '可选，查看该子代理本轮净变更'}, 'path': {'type': 'string', 'description': '可选，相对工作区的文件路径；留空查看全部变更'}}}}},
    {'type': 'function', 'function': {'name': 'run_subagent', 'description': '按用户要求调用原生子代理完成一个子任务，harness 留空时使用工作台默认子代理。OpenAI 渠道上的 gpt/o 系列模型由官方 Codex CLI 执行；model 须为该渠道模型列表中的值，否则直接报错，不会自动替换。',
     'parameters': {'type': 'object', 'properties': {'harness': {'type': 'string'}, 'task': {'type': 'string'},
         'model': {'type': 'string'}, 'effort': {'type': 'string'}, 'read_only': {'type': 'boolean'},
         'resume_run_id': {'type': 'string'}, 'task_kind': {'type': 'string', 'enum': ['implement', 'review', 'debug', 'mechanical']},
         'allowed_paths': {'type': 'array', 'items': {'type': 'string'}}}, 'required': ['task']}}},
    {
        "type": "function",
        "function": {
            "name": "list_dir",
            "description": "列出工作区目录下的文件与子目录",
            "parameters": {
                "type": "object",
                "properties": {"path": {"type": "string", "description": "相对工作区路径或绝对路径，默认为 ."}},
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "read_file",
            "description": "读取文件内容（带行号）",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "文件路径"},
                    "start_line": {"type": "integer", "description": "起始行号（从1开始）"},
                    "end_line": {"type": "integer", "description": "结束行号"},
                },
                "required": ["path"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "write_file",
            "description": "创建或覆盖写入工作区内的文件",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "相对当前工作区的文件路径"},
                    "content": {"type": "string", "description": "完整文件内容"},
                },
                "required": ["path", "content"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "run_command",
            "description": "在当前工作区执行非交互式 Shell 命令",
            "parameters": {
                "type": "object",
                "properties": {"command": {"type": "string", "description": "要执行的 bash 命令"}},
                "required": ["command"],
            },
        },
    },
]


def _file_tool(name, args, workspace_dir, allow_writes):
    target = _resolve_workspace_target(workspace_dir, args.get('path', '.'))
    if name == 'edit_file':
        if not allow_writes:
            return '当前处于只读模式', True
        old, new = args.get('old_text'), args.get('new_text')
        if not old or not isinstance(new, str) or not target.is_file():
            return '需要文件、非空 old_text 和 new_text', True
        with target.open('r+', encoding='utf-8', newline='') as stream:
            text = stream.read()
            if text.count(old) != 1:
                return 'old_text 必须唯一匹配', True
            stream.seek(0)
            stream.write(text.replace(old, new, 1))
            stream.truncate()
        return '已替换一处', False
    pattern = args.get('pattern')
    if not isinstance(pattern, str) or not pattern:
        return '需要非空搜索文本', True
    limit = min(100, max(1, int(args.get('max_results', 50))))
    matches = []
    for path in target.rglob('*') if target.is_dir() else [target]:
        if path.is_symlink() or not path.is_file() or path.stat().st_size > 2_000_000:
            continue
        try:
            with path.open(encoding='utf-8') as stream:
                for number, line in enumerate(stream, 1):
                    if pattern in line:
                        matches.append(f'{path.relative_to(Path(workspace_dir).resolve())}:{number}: {line.strip()[:300]}')
                        if len(matches) == limit:
                            return '\n'.join(matches), False
        except (OSError, UnicodeError):
            continue
    return '\n'.join(matches) or '无匹配', False


for name, description, properties, required in (
    ('edit_file', '精确替换唯一匹配的文本', {'path':'string','old_text':'string','new_text':'string'}, ['path','old_text','new_text']),
    ('search_files', '在工作区文件内容中搜索字面文本', {'pattern':'string','path':'string','max_results':'integer'}, ['pattern']),
):
    OPENAI_AGENT_TOOLS_WRITE.append({'type': 'function', 'function': {'name': name, 'description': description,
        'parameters': {'type': 'object', 'properties': {key: {'type': val} for key,val in properties.items()}, 'required': required}}})


def visual_content(prompt, workspace, attachments, responses):
    parts = [{'type': 'input_text' if responses else 'text', 'text': prompt}]
    for path, mime in image_paths(workspace, attachments):
        uri = f'data:{mime};base64,' + base64.b64encode(path.read_bytes()).decode('ascii')
        parts.append({'type':'input_image','image_url':uri} if responses else {'type':'image_url','image_url':{'url':uri}})
    return parts if len(parts) > 1 or responses else prompt


async def run_openai_chat_agent_turn(
    provider: dict[str, Any],
    model: str,
    effort: str,
    prompt_to_send: str,
    workspace_dir: str,
    permission_mode: str,
    proxy_url: str | None,
    acc: Any,
    on_progress: Callable[[], None],
    is_cancelled: Callable[[], bool],
    attachments: list | None = None,
    turn_control=None,
    db: HubDatabase | None = None,
    exit_router: LocalExitProxyRouter | None = None,
    default_subagent: str = "", default_subagent_model: str = '', default_subagent_effort: str = '',
    default_subagent_timeout: int = 360, delegate_review_rounds: int = 2, subagent_depth: int | None = None,
    thread_id: str = '', message_id: int | None = None, parent_run_id: str = '', *, prior_context: list[dict] | None = None,
    soft_deadline_mono: float | None = None, billing_run_id: str = '', billing_message_id: int | None = None,
    default_subagent_account: str = '',
) -> tuple[int, str]:
    """流式调用 OpenAI 兼容接口，执行并回传工作区工具结果。"""
    v1_base = normalize_openai_v1_base(provider["base_url"])
    api_key = provider["api_key"]
    chosen_model = (model or provider.get("default_model") or "").strip()
    if not chosen_model and provider.get("models"):
        chosen_model = provider["models"][0]
    if not chosen_model:
        return 1, "请先在该自定义渠道中选择或拉取模型"

    responses = provider.get('protocol') in ('responses', 'openai-responses')
    official = provider.get('id') == OFFICIAL_ID
    official_responses = official and responses
    endpoint = v1_base + ('/responses' if responses else '/chat/completions')

    is_plan = permission_mode == "plan"
    is_delegate = permission_mode == "delegate"
    from .subagent_harness import clamp_review_rounds, resolve_default_subagent
    if not default_subagent:
        try:
            default_subagent = resolve_default_subagent(db=db, strict=True)
        except ValueError:
            default_subagent = ''
    review_rounds = clamp_review_rounds(delegate_review_rounds)
    pending_review = {}
    review_nudged = False
    allow_direct_writes = permission_mode == "auto"
    tools_spec = [tool for tool in OPENAI_AGENT_TOOLS_WRITE if allow_direct_writes or tool['function']['name'] in ('read_file','list_dir','search_files','inspect_diff','run_subagent')]
    from .subagent_harness import ALIASES
    harness_ids = sorted({name for names in ALIASES.values() for name in names}
                         | ({p['id'] for p in list_custom_providers(db, include_secret=False)} if db else set()))
    for index, tool in enumerate(tools_spec):
        if tool['function']['name'] == 'run_subagent':
            tool = copy.deepcopy(tool)
            tool['function']['parameters']['properties']['harness'] = dict(
                tool['function']['parameters']['properties']['harness'], enum=harness_ids)
            tools_spec[index] = tool
    try:
        depth = subagent_depth if subagent_depth is not None else int(os.getenv('TAILAI_SUBAGENT_DEPTH') or '0')
    except ValueError:
        depth = 2
    if depth >= 2:
        tools_spec = [tool for tool in tools_spec if tool['function']['name'] != 'run_subagent']
    use_tools = True
    soft_wrap_up = False

    # 自动加载工作区或全局统一规则（AGENTS.md），让自定义 API 渠道遵守同一套规范
    rules_text = ""
    for _cand in (
        Path(workspace_dir) / "AGENTS.md",
        Path(workspace_dir) / "CLAUDE.md",
        Path(workspace_dir) / "GEMINI.md",
        HOME_DIR / ".agents" / "AGENTS.md",
    ):
        try:
            if _cand.is_file():
                _txt = _cand.read_text(encoding="utf-8", errors="replace").strip()
                if _txt:
                    rules_text = _txt[:24000]
                    break
        except Exception:
            pass

    from .workbench_ops import local_rules_text
    supplement = local_rules_text(workspace_dir).strip()
    if supplement:
        rules_text += '\n\n当前工作区补充规则：\n' + supplement[:128000]

    sys_prompt = (
        f"你是运行在 TailAI 远程工作台上的编程与运维助手。当前工作区目录为 `{workspace_dir}`。"
        + ("你可以使用工具读取/修改工作区文件或运行命令。" if allow_direct_writes else
           f"当前为主审子做（委派）模式：1）派单执行，只负责需求拆解、只读审查与验收，不能直接改文件或跑终端命令。所有修改与验证均调用 run_subagent 委派，默认引擎为 {default_subagent}，模型 {default_subagent_model or '默认'}，思考深度 {default_subagent_effort or '默认'}；用户明确指定其他引擎时以其为准。派单可传 allowed_paths 与 task_kind，核验用 inspect_diff(run_id=...) 查看本轮净变更，打回优先传 resume_run_id 原会话续跑并自动升档。2）客观核验：严禁盲信自述，核对【工作区客观变更】，用 inspect_diff / read_file 亲自检查关键改动和测试结果。3）显式裁决：给出「审查结论：通过」或「审查结论：不通过，打回重做」，不通过列整改清单，再次调用 run_subagent 返工，最多自动打回 {review_rounds} 轮，仍不通过列出遗留项。4）验收通过后简报审查发现、返工项与最终结果。" if is_delegate else
           "当前为只读规划模式，仅可读取文件与目录。")
        + (f"\n\n以下为必须严格遵守的工作区与全局规则：\n\n{rules_text}" if rules_text else "")
    )
    messages: list[dict[str, Any]] = [
        {"role": "system", "content": sys_prompt},
        *[dict(role=row['role'], content=row['content']) for row in prior_context or [] if isinstance(row, dict)
          and row.get('role') in ('user', 'assistant') and isinstance(row.get('content'), str)],
        {"role": "user", "content": await asyncio.to_thread(visual_content, prompt_to_send, workspace_dir, attachments, responses)},
    ]

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "Accept": "text/event-stream, application/json",
        "User-Agent": "TailAI-Hub/2.1",
    }

    provider_id = provider.get('id')
    def check_budget(*, live=False, pending=(0, 0, 0)):
        return provider_budget_error(db, provider_id, acc=acc if live else None, model=chosen_model,
                                     pending=pending, exclude_run_id=billing_run_id, exclude_message_id=billing_message_id)

    async with httpx.AsyncClient(
        proxy=None if uses_direct_gateway_access(provider["base_url"]) else proxy_url,
        timeout=httpx.Timeout(180.0, connect=10.0),
        trust_env=False,
    ) as client:
        from .turn_control import instruction_text
        unconfirmed = []
        for _step in range(36):
            step_t0 = time.perf_counter()
            step_in = step_out = step_cache = step_reason = 0
            budget_stop = stream_error = ''

            def capture_usage(usage):
                nonlocal step_in, step_out, step_cache, step_reason, budget_stop
                step_in = max(step_in, int(usage.get('input_tokens') or usage.get('prompt_tokens') or 0))
                step_out = max(step_out, int(usage.get('output_tokens') or usage.get('completion_tokens') or 0))
                details = usage.get('input_tokens_details') or usage.get('prompt_tokens_details') or {}
                step_cache = max(step_cache, int(details.get('cached_tokens') or usage.get('cached_tokens') or 0))
                details = usage.get('output_tokens_details') or usage.get('completion_tokens_details') or {}
                step_reason = max(step_reason, int(details.get('reasoning_tokens') or 0))
                if step_in or step_out:
                    budget_stop = check_budget(live=True, pending=(step_in, step_cache, step_out))

            if is_cancelled():
                return 0, ""
            if (use_tools and not soft_wrap_up and _step >= 1 and not (is_delegate and pending_review)
                    and soft_deadline_mono is not None and time.monotonic() >= soft_deadline_mono):
                use_tools = False
                soft_wrap_up = True
                messages.append({'role': 'user', 'content': '已临近单轮时间上限，工具调用已关闭。请立即基于当前已读取和验证的信息直接输出完整结论与进展摘要，不再调用工具。'})
            if _step == 35 and use_tools:
                use_tools = False
                messages.append({'role':'user','content':'请总结已完成的进展与下一步，不再调用工具。'})

            if turn_control:
                for item in turn_control.take():
                    content = await asyncio.to_thread(visual_content, instruction_text(item), workspace_dir,
                                                      item['attachments'], responses)
                    messages.append(dict(role='user', content=content))
                    unconfirmed.append(item)
            if is_cancelled():
                return 0, ''
            req_body: dict[str, Any] = {
                "model": chosen_model,
                "messages": messages,
                "stream": True,
                "stream_options": {"include_usage": True},
            }
            if use_tools:
                req_body["tools"] = tools_spec
            if effort in ("low", "medium", "high", "xhigh"):
                req_body["reasoning_effort"] = effort

            if responses:
                req_body = dict(model=chosen_model, instructions=sys_prompt, input=messages[1:], stream=True)
                if use_tools:
                    req_body['tools'] = [dict(type='function', strict=False, **tool['function']) for tool in tools_spec]
                if effort in ('low','medium','high','xhigh') or (official_responses and effort == 'none'):
                    req_body['reasoning'] = {'effort': effort}
                if official_responses:
                    req_body.update(store=False, include=['reasoning.encrypted_content'])

            tool_calls_acc: dict[int, dict[str, str]] = {}
            step_text = ""
            raw_step_content = ""
            base_thinking = acc.thinking
            base_content = acc.content
            saw_explicit_reasoning = False
            completed = False
            official_output: list[dict[str, Any]] = []

            def _apply_step_content_delta(piece: str) -> None:
                nonlocal raw_step_content, step_text
                raw_step_content += piece
                inl_think, clean_body = split_leading_think_block(raw_step_content)
                if inl_think and not saw_explicit_reasoning:
                    sep = "\n" if base_thinking and not base_thinking.endswith("\n") else ""
                    acc.thinking = f"{base_thinking}{sep}{inl_think}"
                step_text = clean_body
                acc.content = f"{base_content}{clean_body}"

            error = check_budget() if _step == 0 else check_budget(live=True)
            if error:
                return 1, error
            async with client.stream("POST", endpoint, headers=headers, json=req_body) as resp:
                if resp.status_code != 200:
                    err_body = (await resp.aread()).decode("utf-8", errors="replace")
                    if official:
                        interface = 'Responses' if responses else 'Chat Completions'
                        if resp.status_code in (400, 422):
                            return 1, (f'OpenAI 官方 API（{interface}）拒绝请求（HTTP {resp.status_code}）。'
                                       '请检查模型是否支持当前推理深度、工具和附件；未降级为纯聊天。')
                        return 1, f'OpenAI 官方 API（{interface}）返回 HTTP {resp.status_code}，请检查 Key、模型权限与账户额度'
                    low_b = err_body.lower()
                    # 仅保留自定义渠道原有的兼容重试。
                    if resp.status_code in (400, 422):
                        if effort and ('reasoning' in low_b or 'effort' in low_b):
                            effort = 'high' if effort == 'xhigh' else ''
                            continue
                        if attachments and isinstance(messages[1]['content'], list):
                            messages[1]['content'] = prompt_to_send
                            continue
                        if use_tools and ("tool" in low_b or "function" in low_b):
                            use_tools = False
                            continue
                        if "stream_options" in low_b:
                            req_body.pop("stream_options", None)
                    return 1, f"自定义 API 返回 HTTP {resp.status_code}"

                def confirm_inputs():
                    for item in unconfirmed:
                        turn_control.resolve(item)
                    unconfirmed.clear()

                ctype = (resp.headers.get("content-type") or "").lower()
                if "text/event-stream" not in ctype:
                    if official_responses:
                        return 1, 'OpenAI 官方 API（Responses）未返回流式响应；未降级为纯聊天。'
                    raw_bytes = await resp.aread()
                    data = json.loads(raw_bytes.decode("utf-8", errors="replace"))
                    u = data.get("usage") or {}
                    if isinstance(u, dict):
                        capture_usage(u)
                    choices = data.get("choices") or []
                    if choices:
                        confirm_inputs()
                        msg_obj = choices[0].get("message") or {}
                        r_txt = msg_obj.get("reasoning_content") or msg_obj.get("reasoning") or ""
                        if r_txt:
                            saw_explicit_reasoning = True
                            acc.append_thinking(str(r_txt))
                        c_txt = msg_obj.get("content") or ""
                        if c_txt:
                            _apply_step_content_delta(str(c_txt))
                        for idx_tc, tc in enumerate(msg_obj.get("tool_calls") or []):
                            fn = tc.get("function") or {}
                            tool_calls_acc[idx_tc] = {
                                "id": str(tc.get("id") or f"call_{idx_tc}"),
                                "name": str(fn.get("name") or ""),
                                "arguments": str(fn.get("arguments") or ""),
                            }
                        on_progress()
                else:
                    async for raw_line in resp.aiter_lines():
                        if is_cancelled():
                            return 0, ""
                        line = raw_line.strip()
                        if not line or not line.startswith("data:"):
                            continue
                        data_str = line[5:].strip()
                        if data_str == "[DONE]":
                            break
                        try:
                            chunk = json.loads(data_str)
                        except Exception:
                            continue
                        if not isinstance(chunk, dict):
                            continue
                        if responses:
                            kind = chunk.get('type')
                            index = chunk.get('output_index', 0)
                            item = chunk.get('item', {})
                            if kind in ('response.created', 'response.in_progress', 'response.output_text.delta', 'response.completed'):
                                confirm_inputs()
                            if kind == 'response.output_text.delta':
                                _apply_step_content_delta(chunk['delta'])
                            elif kind in ('response.reasoning_summary_text.delta', 'response.reasoning_text.delta'):
                                saw_explicit_reasoning = True
                                acc.append_thinking(chunk['delta'])
                            elif kind == 'response.refusal.delta' and official_responses:
                                _apply_step_content_delta(chunk['delta'])
                            elif kind == 'response.function_call_arguments.delta' and not official_responses:
                                slot = tool_calls_acc.setdefault(index, dict(id='',name='',arguments=''))
                                slot['arguments'] += chunk['delta']
                            elif not official_responses and kind in ('response.output_item.added', 'response.output_item.done') and item.get('type') == 'function_call':
                                slot = tool_calls_acc.setdefault(index, dict(id='',name='',arguments=''))
                                slot.update(id=item['call_id'], name=item['name'], arguments=item.get('arguments') or slot['arguments'])
                            elif kind == 'response.output_item.done' and not official_responses:
                                messages.append(item)
                            elif kind == 'response.completed':
                                completed = True
                                result = chunk['response']
                                if official_responses:
                                    official_output = result.get('output') or []
                                usage = result.get('usage') or {}
                                capture_usage(usage)
                            elif kind in ('error','response.failed','response.incomplete'):
                                capture_usage((chunk.get('response') or {}).get('usage') or {})
                                stream_error = f'Responses 流未成功结束：{kind}'
                            on_progress()
                            if budget_stop or stream_error:
                                break
                            continue
                        u = chunk.get("usage")
                        if isinstance(u, dict):
                            capture_usage(u)

                        choices = chunk.get("choices") or []
                        if not choices:
                            if budget_stop:
                                break
                            continue
                        confirm_inputs()
                        delta = choices[0].get("delta") or {}
                        r_delta = delta.get("reasoning_content") or delta.get("reasoning") or ""
                        if isinstance(r_delta, str) and r_delta:
                            saw_explicit_reasoning = True
                            acc.append_thinking(r_delta)
                            on_progress()
                        c_delta = delta.get("content")
                        if isinstance(c_delta, str) and c_delta:
                            _apply_step_content_delta(c_delta)
                            on_progress()
                        tcs = delta.get("tool_calls")
                        if isinstance(tcs, list):
                            for tc in tcs:
                                if not isinstance(tc, dict):
                                    continue
                                idx_tc = int(tc.get("index") or 0)
                                slot = tool_calls_acc.setdefault(idx_tc, {"id": "", "name": "", "arguments": ""})
                                if tc.get("id"):
                                    slot["id"] = str(tc["id"])
                                fn = tc.get("function") or {}
                                if fn.get("name"):
                                    slot["name"] += str(fn["name"])
                                if fn.get("arguments"):
                                    slot["arguments"] += str(fn["arguments"])
                        if budget_stop:
                            break

            if responses and not completed and not stream_error:
                stream_error = 'Responses 流在 response.completed 前中断'
            if official_responses:
                # 只使用完成事件的完整、有序输出。保留推理项和原始 call_id，且不重复追加调用。
                for index, item in enumerate(official_output):
                    if item.get('type') == 'function_call':
                        if not use_tools or not all(isinstance(item.get(key), str) and item[key]
                                                    for key in ('call_id', 'name', 'arguments')):
                            stream_error = 'OpenAI 官方 API（Responses）返回了无效或未启用的工具调用。'
                            break
                        tool_calls_acc[index] = dict(id=item['call_id'], name=item['name'], arguments=item['arguments'])
                messages.extend(official_output)
            exact = bool(step_in or step_out)
            if not exact:
                if stream_error and not (raw_step_content or acc.thinking != base_thinking or tool_calls_acc):
                    return 1, stream_error
                step_in = estimate_text_tokens(json.dumps(req_body.get('input', messages), ensure_ascii=False))
                step_out = estimate_text_tokens(raw_step_content + acc.thinking[len(base_thinking):]
                                                + ''.join(item['arguments'] for item in tool_calls_acc.values()))
            acc.record_api_step(step_in, step_out, step_cache, step_reason,
                                int((time.perf_counter()-step_t0)*1000), exact)
            on_progress()
            budget_stop = budget_stop or (check_budget(live=True) if not exact else '')
            if budget_stop or stream_error:
                return 1, budget_stop or stream_error
            if not tool_calls_acc or not use_tools:
                if is_delegate and pending_review:
                    acc.content = base_content
                    if review_nudged or not use_tools:
                        return 1, '未完成只读核查，不能验收子代理改动'
                    review_nudged = True
                    if not responses or messages[-1].get('role') != 'assistant':
                        messages.append(dict(role='assistant', content=step_text or raw_step_content))
                    messages.append(dict(role='user', content='你尚未调用 inspect_diff 或 read_file 核查子代理实际改动的文件，不能直接结束。请先只读审查变更文件与差异，再给出明确审查结论（通过，或不通过并继续调用 run_subagent 打回重做）。'))
                    on_progress()
                    continue
                if turn_control and turn_control.waiting and _step < 35:
                    if not responses:
                        messages.append(dict(role='assistant', content=step_text or raw_step_content))
                    acc.content += '\n\n'
                    continue
                acc.finish(0)
                return 0, ""

            acc.archive_content()
            on_progress()

            # Execute requested tool calls and continue multi-step loop
            asst_tc_list = []
            for idx_tc in sorted(tool_calls_acc.keys()):
                tc_item = tool_calls_acc[idx_tc]
                tc_id = tc_item["id"] or f"call_{idx_tc}_{int(time.time())}"
                tc_item["id"] = tc_id
                asst_tc_list.append({
                    "id": tc_id,
                    "type": "function",
                    "function": {"name": tc_item["name"], "arguments": tc_item["arguments"] or "{}"},
                })
            if responses:
                if not official_responses:
                    messages.extend(dict(type='function_call', call_id=tc['id'], **tc['function']) for tc in asst_tc_list)
            else:
                messages.append({
                "role": "assistant",
                "content": step_text or None,
                "tool_calls": asst_tc_list,
            })

            for tc_item in asst_tc_list:
                tc_id = tc_item["id"]
                fn_name = tc_item["function"]["name"]
                raw_args = tc_item["function"]["arguments"]
                try:
                    parsed_args = json.loads(raw_args) if raw_args else {}
                except Exception:
                    parsed_args = {}
                title = f'Tool: {fn_name}'
                if fn_name == 'run_subagent':
                    raw_harness = parsed_args.get('harness') if isinstance(parsed_args, dict) else ''
                    target_harness = (raw_harness.strip() if isinstance(raw_harness, str) else '') or default_subagent
                    title = f'🤖 子代理 [{target_harness}]'
                skip_tool = (len(acc.tool_events) >= 1 and soft_deadline_mono is not None
                             and time.monotonic() >= soft_deadline_mono)
                if not skip_tool:
                    acc.upsert_tool(tc_id, title, detail=raw_args[:500], status="running")
                    on_progress()
                if skip_tool:
                    # 即使跳过执行，每个调用仍需用原始编号回传一条工具结果。
                    out_str, is_err = '已进入超时前收尾窗口，跳过额外工具调用；请基于已有信息直接输出结论。', False
                elif fn_name == 'run_subagent':
                    from .subagent_harness import run_harness_subagent, _route_subagent_config, resolve_default_subagent, resolve_default_subagent_config, resolve_harness_spec

                    def update_child(event):
                        acc.upsert_tool(tc_id, f"🤖 子代理 [{event['harness_name']}]", detail=f"会话：{event['run_id']}｜已使用 {event['tool_count']} 个工具" if event.get('run_id') else f"已使用 {event['tool_count']} 个工具")
                        on_progress()

                    try:
                        if depth >= 2:
                            raise ValueError('已达子代理最大嵌套深度')
                        if not target_harness:
                            resolve_default_subagent(db=db, strict=True)
                        if (not isinstance(parsed_args, dict) or not isinstance(parsed_args.get('task'), str)
                                or any(parsed_args.get(key) is not None and not isinstance(parsed_args[key], str)
                                       for key in ('harness', 'model', 'effort'))):
                            raise ValueError('子代理工具参数无效')
                        resume = parsed_args.get('resume_run_id') or ''
                        kind = parsed_args.get('task_kind') or 'implement'
                        paths = parsed_args.get('allowed_paths')
                        if (not isinstance(resume, str) or not isinstance(kind, str) or
                                paths is not None and (not isinstance(paths, list) or not all(isinstance(p, str) for p in paths))):
                            raise ValueError('子代理续跑、类型或路径参数无效')
                        kind = kind.strip().lower()
                        chosen = dict(harness=raw_harness or '', model=parsed_args.get('model') or '', effort=parsed_args.get('effort') or '')
                        seconds = parsed_args.get('timeout_sec') or default_subagent_timeout
                        same = resolve_harness_spec(target_harness, db=db)[0] == default_subagent
                        config = resolve_default_subagent_config(db, harness=target_harness,
                            model=chosen['model'] or (default_subagent_model if same else ''),
                            account=default_subagent_account if same and not resume else '',
                            effort=chosen['effort'] or (default_subagent_effort if same else ''), timeout=seconds)
                        if resume:
                            config.update(chosen)
                            target_harness = config['harness']
                            reason = ''
                        else:
                            config = _route_subagent_config(db, config, kind, any(v.strip() for v in chosen.values()))
                            target_harness = config['harness']
                            reason = config['routing_reason']
                        mode_to_use = 'plan' if is_plan or parsed_args.get('read_only') or kind == 'review' else 'auto'
                        child = await run_harness_subagent(target_harness, parsed_args['task'], workspace_dir,
                            mode_to_use, config['model'], config['effort'], resume_run_id=resume, task_kind=kind,
                            **({'account': config['account']} if config.get('account') and not resume else {}),
                            allowed_paths=paths, routing_reason=reason, timeout_sec=config['timeout'], subagent_depth=depth, db=db, exit_router=exit_router or LocalExitProxyRouter(),
                            on_progress=update_child, is_cancelled=is_cancelled, thread_id=thread_id, message_id=message_id, parent_run_id=parent_run_id)
                        out_str, is_err = child.get('formatted_report') or child['error'], not child['ok']
                        if is_delegate and child.get('changed_files'):
                            pending_review[child.get('run_id') or tc_id] = set(child['changed_files'])
                            review_nudged = False
                        title = f"🤖 子代理 [{child.get('harness_name', target_harness)}]"
                    except (ValueError, KeyError) as exc:
                        out_str, is_err = str(exc), True
                else:
                    if fn_name == 'inspect_diff' and isinstance(parsed_args, dict) and parsed_args.get('run_id'):
                        out_str, is_err = await _exec_local_tool(fn_name, parsed_args, workspace_dir, allow_direct_writes, db=db)
                    else:
                        out_str, is_err = await _exec_local_tool(fn_name, parsed_args, workspace_dir, allow_direct_writes)
                    if pending_review and not is_err and fn_name in ('inspect_diff', 'read_file'):
                        inspected = parsed_args.get('run_id') if fn_name == 'inspect_diff' else None
                        path = parsed_args.get('path')
                        if path:
                            path = (Path(path).as_posix() if inspected else
                                    _resolve_workspace_target(workspace_dir, path).relative_to(Path(workspace_dir).resolve()).as_posix())
                        for run, files in list(pending_review.items()):
                            if (not inspected or inspected == run) and (not path or path in files):
                                del pending_review[run]
                if is_delegate and fn_name == 'run_subagent' and not skip_tool and not is_err:
                    out_str += '\n[主审审查要求] 请核对上方【工作区客观变更】，调用 inspect_diff 或 read_file 亲自审查关键改动并给出明确「审查结论：通过」或「审查结论：不通过，打回重做」；存在问题直接打回再次调用 run_subagent 返工，严禁未核查直接复述。'
                acc.upsert_tool(tc_id, title, detail=raw_args[:500] if skip_tool else '', status="error" if is_err else "done", output=out_str)
                on_progress()
                if responses:
                    messages.append(dict(type='function_call_output', call_id=tc_id, output=out_str))
                    continue
                messages.append({
                    "role": "tool",
                    "tool_call_id": tc_id,
                    "content": out_str,
                })

    acc.finish(0)
    return 0, ""
