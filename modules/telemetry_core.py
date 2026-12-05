from __future__ import annotations

import math
import re
from typing import Any

MODEL_PRICING_PER_1M: dict[str, tuple[float, float, float]] = {
    "gpt-5.4": (2.50, 0.25, 15.00),
    "gpt-5.4-codex": (2.50, 0.25, 15.00),
    "gpt-5.3-codex": (2.00, 0.20, 8.00),
    "gpt-5.1-codex": (2.00, 0.20, 8.00),
    "gpt-5": (1.25, 0.125, 10.00),
    "gpt-5.4-mini": (0.40, 0.04, 1.60),
    "gpt-4.1": (2.00, 0.50, 8.00),
    "gpt-4.1-mini": (0.40, 0.10, 1.60),
    "gpt-4.1-nano": (0.10, 0.025, 0.40),
    "gpt-4o": (2.50, 1.25, 10.00),
    "gpt-4o-mini": (0.15, 0.075, 0.60),
    "o1": (15.00, 7.50, 60.00),
    "o3": (2.00, 0.50, 8.00),
    "o3-mini": (1.10, 0.55, 4.40),
    "o4-mini": (1.10, 0.275, 4.40),
    "claude-fable-5.2": (8.00, 0.20, 40.00),
    "claude-fable-5-2": (8.00, 0.20, 40.00),
    "claude-fable-5.1": (10.00, 0.25, 50.00),
    "claude-fable-5": (10.00, 1.00, 50.00),
    "claude-opus-5": (5.00, 0.50, 25.00),
    "claude-opus-4-8": (5.00, 0.50, 25.00),
    "claude-opus-4-7": (5.00, 0.50, 25.00),
    "claude-opus-4-6": (5.00, 0.50, 25.00),
    "claude-opus-4-5": (5.00, 0.50, 25.00),
    "claude-opus-4-1": (15.00, 1.50, 75.00),
    "opus": (5.00, 0.50, 25.00),
    "claude-sonnet-5": (2.00, 0.10, 10.00),
    "claude-sonnet-4-6": (3.00, 0.30, 15.00),
    "claude-sonnet-4-5": (3.00, 0.30, 15.00),
    "claude-sonnet-4": (3.00, 0.30, 15.00),
    "sonnet": (3.00, 0.30, 15.00),
    "claude-haiku-5-5": (0.10, 0.01, 0.50),
    "claude-haiku-4-5": (1.00, 0.10, 5.00),
    "haiku": (1.00, 0.10, 5.00),
    "gemini-2.5-pro": (1.25, 0.31, 10.00),
    "gemini-2.5-flash": (0.30, 0.075, 2.50),
    "kimi-for-coding": (0.60, 0.10, 2.50),
    "kimi-k2.5": (0.60, 0.10, 2.40),
    "muse-spark-1.3": (1.25, 0.15, 4.25),
    "muse-spark-1.2": (1.25, 0.15, 4.25),
    "muse-wonder": (3.50, 0.40, 14.00),
    "deepseek-v4.1-flash": (0.14, 0.02, 0.28),
    "hy4-preview": (0.80, 0.16, 2.00),
    "hy3": (0.40, 0.08, 1.00),
    "kimi-k3": (3.00, 0.30, 15.00),
    "kimi-k2.8-preview": (0.60, 0.12, 2.00),
    "kimi-k2.6": (0.55, 0.10, 1.80),
    "glm-5.3": (1.40, 0.14, 4.40),
    "glm-5.3-flash": (0.10, 0.02, 0.30),
    "glm-5.2": (0.50, 0.10, 1.50),
    "glm-5.1": (0.50, 0.10, 1.50),
    "glm-4.7": (0.35, 0.07, 1.00),
    "gpt-5.3-codex-spark": (2, 0.2, 8),
    "codex-auto-review": (2, 0.2, 8),
    "gpt-5.2": (1.75, 0.175, 7),
    "hy4flash-free": (0.0, 0.0, 0.0),  # 免费模型，已知零费率。
    "kimi-k3.1-pro": (2, 0.2, 10),
    "gemini-3.1-pro": (1.5, 0.15, 10),
    "gemini-3-pro": (1.5, 0.15, 10),
    "claude-opus-5-5": (4, 0.20, 20),
    "claude-sonnet-5-5": (2, 0.10, 10),
    "kimi-k2-thinking": (0.6, 0.1, 2.5),
}

def estimate_text_tokens(text: str) -> int:
    if not text:
        return 0
    ascii_chars = sum(1 for ch in text if ord(ch) < 128)
    non_ascii = len(text) - ascii_chars
    return max(1, int(math.ceil(ascii_chars / 3.8 + non_ascii / 1.6)))


_DATE_SUFFIX_RE = re.compile(r"-(?:20\d{6}|20\d{2}-\d{2}-\d{2})$")
_EFFORT_SUFFIX_RE = re.compile(r"-(?:low|medium|high|xhigh)$")


def resolve_model_rates(engine: str, model: str, multiplier: float = 1.0) -> dict[str, Any]:
    raw = (model or '').strip().lower()
    candidates = [raw]
    if '/' in raw:
        candidates.append(raw.rsplit('/', 1)[-1])
    key = ''
    for cand in candidates:
        if not cand:
            continue
        if cand in MODEL_PRICING_PER_1M:
            key = cand
            break
        cur = cand
        for _ in range(3):
            nxt = _EFFORT_SUFFIX_RE.sub('', _DATE_SUFFIX_RE.sub('', cur))
            if nxt == cur:
                break
            cur = nxt
            if cur in MODEL_PRICING_PER_1M:
                key = cur
                break
        if key:
            break
    known = key in MODEL_PRICING_PER_1M
    rates = MODEL_PRICING_PER_1M.get(key, (0., 0., 0.))
    return dict(matched_model=key if known else '', pricing_known=known, multiplier=multiplier, usd_to_cny=7.25,
                in_per_1m=rates[0]*multiplier, cache_per_1m=rates[1]*multiplier,
                out_per_1m=rates[2]*multiplier)


def estimate_turn_cost_usd(engine: str, model: str, input_tokens: int, cached_tokens: int,
                           output_tokens: int, multiplier: float = 1.0) -> float:
    rates = resolve_model_rates(engine, model, multiplier)
    cached = min(input_tokens, max(0, cached_tokens))
    return round(((input_tokens-cached)*rates['in_per_1m'] + cached*rates['cache_per_1m']
                  + output_tokens*rates['out_per_1m']) / 1_000_000, 6)


def estimate_model_usage_cost_usd(
    engine: str,
    model_usage: dict[str, Any] | None,
    multiplier: float = 1.0,
) -> tuple[float, bool, list[dict[str, Any]]]:
    """按 modelUsage 中每个具体模型各自的单价分别计算费用并汇总。"""
    if not isinstance(model_usage, dict) or not model_usage:
        return 0.0, False, []
    total_cost = 0.0
    any_known = False
    breakdown: list[dict[str, Any]] = []
    for mname, stat in model_usage.items():
        if not isinstance(mname, str) or not isinstance(stat, dict):
            continue
        inp = int(stat.get('inputTokens') or stat.get('input_tokens') or stat.get('promptTokens') or 0)
        cache = int(stat.get('cacheReadInputTokens') or stat.get('cachedInputTokens') or stat.get('cached_tokens') or 0)
        create_cache = int(stat.get('cacheCreationInputTokens') or stat.get('cache_creation_input_tokens') or 0)
        # 若上报字段含独立缓存项，补齐到总输入口径以便按非缓存输入/缓存命中区分计费。
        if ('cacheReadInputTokens' in stat or 'cacheCreationInputTokens' in stat):
            inp += cache + create_cache
        out = int(stat.get('outputTokens') or stat.get('output_tokens') or stat.get('completionTokens') or 0)
        if inp <= 0 and out <= 0 and cache <= 0:
            continue
        rates = resolve_model_rates(engine, mname, multiplier)
        cost = estimate_turn_cost_usd(engine, mname, inp, cache, out, multiplier) if rates['pricing_known'] else 0.0
        if rates['pricing_known']:
            any_known = True
            total_cost += cost
        breakdown.append({
            'model': mname.strip(),
            'input_tokens': inp,
            'cached_tokens': min(inp, max(0, cache)),
            'output_tokens': out,
            'tokens': inp + out,
            'cost_usd': cost,
            'cost_known': bool(rates['pricing_known']),
            'pricing': rates,
        })
    return round(total_cost, 6), any_known, breakdown


def _split(total, weights):
    """按累计权重取整，最后一项吸收舍入尾差。"""
    if not weights:
        return []
    if not sum(weights):
        return [0] * (len(weights)-1) + [total]
    result, used, cumulative = [], 0, 0
    denominator = sum(weights)
    for weight in weights:
        cumulative += weight
        end = round(total * cumulative / denominator)
        result.append(end - used)
        used = end
    return result


def build_stage_metrics(engine, model, user_prompt='', final_prompt='', content='', thinking='',
                        tool_events=None, input_tokens=0, cached_tokens=0, output_tokens=0,
                        reasoning_tokens=0, cost_usd=0.0, exact_usage=False, duration_ms=0,
                        thinking_duration_ms=0, api_steps=None, current_phase='done', multiplier=1.0,
                        model_usage=None) -> dict[str, Any]:
    user, prompt, answer = map(estimate_text_tokens, (user_prompt, final_prompt, content))
    think = reasoning_tokens if reasoning_tokens > 0 else estimate_text_tokens(thinking)
    steps = [dict(index=index, id=item.get('id', ''), title=item.get('title', ''),
                  status=item.get('status', ''), arg_tokens=estimate_text_tokens(item.get('detail') or ''),
                  output_tokens=estimate_text_tokens(item.get('output') or ''),
                  duration_ms=int(item.get('duration_ms') or 0))
             for index, item in enumerate(tool_events or [], 1)]
    calls, results, tools_ms = (sum(item[key] for item in steps)
                                for key in ('arg_tokens', 'output_tokens', 'duration_ms'))
    inputs = max(0, input_tokens) if exact_usage or input_tokens > 0 else max(prompt, user)+results
    cache = min(inputs, max(cached_tokens, 0))
    outputs = max(0, output_tokens) if exact_usage or output_tokens > 0 else think+calls+answer
    if reasoning_tokens > 0:
        think = min(outputs, reasoning_tokens)
        calls, answer = _split(outputs-think, [calls, answer])
    else:
        think, calls, answer = _split(outputs, [think, calls, answer])
    feed = min(inputs//2 if prompt else inputs, results) if exact_usage or input_tokens > 0 else results
    base = inputs-feed
    rates = resolve_model_rates(engine, model, multiplier)
    ir, cr, outr = (rates[key] for key in ('in_per_1m','cache_per_1m','out_per_1m'))
    ctx_cache = min(cache, base)
    feed_cost = (feed-cache+ctx_cache)*ir + (cache-ctx_cache)*cr
    weights = [(base-ctx_cache)*ir + ctx_cache*cr, think*outr, calls*outr + feed_cost, answer*outr]
    # 优先按多模型 modelUsage 各自单价逐项算费；否则按当前模型对应单价算费。
    mu_cost, mu_known, mu_breakdown = estimate_model_usage_cost_usd(engine, model_usage, multiplier)
    if mu_breakdown and mu_known and (len(mu_breakdown) > 1 or not rates['pricing_known']):
        cost = mu_cost
        cost_known = True
    else:
        cost = estimate_turn_cost_usd(engine, model, inputs, cache, outputs, multiplier)
        cost_known = bool(rates['pricing_known'])
    amounts = _split(round(cost*1_000_000), weights)
    ctx_cost, think_cost, tools_cost, answer_cost = [value/1_000_000 for value in amounts]
    step_weights = [(calls*outr*item['arg_tokens']/max(1,sum_args) if sum_args else 0)
                    + feed_cost*item['output_tokens']/max(1,results) for sum_args in [sum(x['arg_tokens'] for x in steps)] for item in steps]
    for item, value in zip(steps, _split(amounts[2], step_weights)):
        item['cost_usd'] = value/1_000_000
    phases = dict(
        context_input=dict(label='输入与上下文', tokens=base, cached_tokens=ctx_cache, prompt_tokens=min(base,user),
                           history_tokens=max(0,base-user), duration_ms=0, cost_usd=ctx_cost, estimated=True),
        thinking=dict(label='深度思考', tokens=think, chars=len(thinking or ''), duration_ms=int(thinking_duration_ms or 0),
                      cost_usd=think_cost, estimated=True),
        tools=dict(label='工具调用与回传', step_count=len(steps), call_tokens=calls, result_tokens=results,
                   feed_input_tokens=feed, cached_tokens=cache-ctx_cache, tokens=calls+feed, duration_ms=tools_ms, cost_usd=tools_cost, estimated=True, steps=steps),
        answer=dict(label='最终正文', tokens=answer, chars=len(content or ''), duration_ms=max(0,int(duration_ms or 0)-int(thinking_duration_ms or 0)-tools_ms),
                    cost_usd=answer_cost, estimated=True))
    usage_source = 'reported' if exact_usage else 'mixed' if any(step.get('exact_usage') for step in api_steps or []) else 'estimated'
    result = dict(exact_usage=bool(exact_usage), usage_source=usage_source, cost_known=cost_known,
                  current_phase=current_phase, total_tokens=inputs+outputs, input_tokens=inputs,
                  cached_tokens=cache, output_tokens=outputs, reasoning_tokens=think, cost_usd=cost, pricing=rates,
                  phases=phases, api_steps=list(api_steps or []))
    if mu_breakdown:
        result['model_breakdown'] = mu_breakdown
    return result
