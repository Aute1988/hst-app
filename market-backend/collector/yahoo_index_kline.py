"""
指数 K 线 —— **Yahoo Finance 源**（美股 / 港股指数）。

## ⭐ 为什么加这个源（2026-11-29）

用户反馈：「**美股 3 个指数都没有 K 线**」。

### 实测根因

| 源 | 美股指数日K | 备注 |
|---|---|---|
| 腾讯 `fqkline/get`（复权） | **1 根**（只有今天） | ⚠️ 复权接口对美股指数不给历史 |
| 腾讯 `kline/kline`（非复权） | **320 根** ✅ | 2025-08-21 ~ 2026-11-27 |
| 腾讯 `mkline`（分钟线） | **0 根** ❌ | 腾讯不支持美股指数分钟线 |
| 东财 `push2his` | 130 / 320 根 ✅ | ⚠️ **东财容易风控**（用户明确要求避开） |

⇒ **分钟线**在腾讯 + 避开东财的前提下，只能用 **Yahoo**。

### Yahoo `chart` 接口实测（2026-11-29）

```
GET https://query1.finance.yahoo.com/v8/finance/chart/{sym}
    ?range={rng}&interval={iv}&crumb={crumb}
```

| 指数 | Yahoo 代码 | 1m | 5m | 15m | 30m | 1h | 1d | 1wk | 1mo |
|---|---|---|---|---|---|---|---|---|---|
| 道琼斯 | `^DJI` | 211 | 355 | 119 | 60 | 152 | 500 | 262 | 419 |
| 纳斯达克 | `^IXIC` | 211 | 355 | 119 | 60 | 152 | 500 | 262 | 170 |
| 标普500 | `^GSPC` | 211 | 355 | 119 | 60 | 152 | 500 | 262 | 169 |
| 恒生 | `^HSI` | 400 | 400 | 135 | 70 | 161 | 493 | 262 | 161 |
| 国企 | `^HSCE` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | 262 | 401 |

⚠️ **恒生科技 `^HSTECH` 在 Yahoo 不存在**（`No data found`）
⇒ 恒生科技继续走**腾讯**（`hkHSTECH` 实测有完整日/周/月）。

## 缓存策略

Yahoo 有限流（实测连续请求会 `Edge: Too Many Requests`）
⇒ **必须缓存**：

1. **进程内**（TTL 60s）
2. **Redis**（TTL 300s）

⇒ 同一指数同一周期，5 分钟内只请求 Yahoo **一次**。

## crumb

Yahoo 需要 `crumb`（先拿 cookie 再换 crumb）。
⇒ crumb 缓存 **30 分钟**；遇 401 / 429 自动重取一次。
"""
from __future__ import annotations

import asyncio
import logging
import time

import httpx

log = logging.getLogger("yahoo_index_kline")

_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)

# --------------------------------------------------------------------------
# 代码映射
# --------------------------------------------------------------------------

# 后端代码 → Yahoo 代码
YAHOO_SYMBOL = {
    # 美股
    "gb_$dji": "^DJI",
    "gb_$ixic": "^IXIC",
    "gb_$inx": "^GSPC",
    "gb_$ndx": "^NDX",
    "hf_YM": "^DJI",
    "YM": "^DJI",
    "DJI": "^DJI",
    "IXIC": "^IXIC",
    "INX": "^GSPC",
    "SPX": "^GSPC",
    # 港股
    "rt_hkHSI": "^HSI",
    "rt_hkHSCEI": "^HSCE",
    "HSI2611": "^HSI",
    "HSI": "^HSI",
    "HSCEI": "^HSCE",
    # ⚠️ **恒生科技**：Yahoo 用 `HSTECH.HK`（**不是** `^HSTECH`，后者不存在）
    #    ⚠️ `HSTECH.HK` **分钟线很全**（1m=400 / 5m=400 / 15m=135 / 1h=161）
    #    但 **日/周/月只有 1 根** ⇒ 日线走**腾讯**（`hkHSTECH` 有完整历史）
    "rt_hkHSTECH": "HSTECH.HK",
}

# 后端周期 → (Yahoo interval, Yahoo range)
#
# ⚠️ **range 决定能取多少根** —— Yahoo 对分钟线的 range 上限很严：
#    `1d/1m` = 211 根、`5d/5m` = 355 根、`1mo/1h` = 152 根。
# ⇒ 每个周期都要**单独配 range**，否则拿不到想要的根数。
PERIOD_MAP: dict[str, tuple[str, str]] = {
    "1m": ("1m", "1d"),      # 分时
    "5m": ("5m", "5d"),      # 五日
    "15m": ("15m", "5d"),
    "30m": ("30m", "1mo"),
    "60m": ("1h", "60d"),
    "240m": ("1h", "60d"),   # 4h 由 1h 聚合
    "1d": ("1d", "2y"),      # 日 K（用户要求「月K周K要 2 年」⇒ 给 2y）
    "1w": ("1wk", "5y"),
    "1M": ("1mo", "max"),
}

# ⚠️ **只走 Yahoo 的周期**（其它周期走腾讯）
#
# ⭐ **恒生科技**：`HSTECH.HK` 在 Yahoo 上**分钟线很全**（1m=400 / 5m=400 / 15m=135）
#    但 **日/周/月只有 1 根** ⇒ 日线必须走**腾讯**（`hkHSTECH` 有完整历史）。
YAHOO_ONLY_MINUTE = {"rt_hkHSTECH"}

# 前端别名 → 后端周期
PERIOD_ALIAS = {
    "min": "1m",
    "min1": "1m",
    "fiveDay": "5m",
    "day": "1d",
    "week": "1w",
    "month": "1M",
}

_AGG_4H_SECONDS = 4 * 3600

_crumb = ""
_crumb_at = 0.0
_CRUMB_TTL = 1800  # 30 分钟

# --------------------------------------------------------------------------
# 缓存（Yahoo 有限流 ⇒ 必须缓存）
# --------------------------------------------------------------------------

# 进程内缓存：(code, period) → (timestamp, bars)
_cache: dict[tuple[str, str], tuple[float, list[dict]]] = {}
_CACHE_TTL = 60  # 60 秒

# 同 key 并发去重
_inflight: dict[tuple[str, str], asyncio.Future] = {}

_redis = None


def set_redis(r) -> None:
    """注入 Redis 客户端（由 `api/main.py` 的 startup 调用）。"""
    global _redis
    _redis = r


def _redis_key(code: str, period: str) -> str:
    return f"md:yk:{period}:{code}"


async def _redis_get(code: str, period: str) -> list[dict] | None:
    if _redis is None:
        return None
    try:
        raw = await _redis.get(_redis_key(code, period))
    except Exception as e:  # noqa: BLE001
        log.debug("yahoo idx redis get failed: %s", e)
        return None
    if not raw:
        return None
    try:
        import json

        return json.loads(raw)
    except (TypeError, ValueError):
        return None


async def _redis_set(code: str, period: str, bars: list[dict]) -> None:
    if _redis is None or not bars:
        return
    try:
        import json

        await _redis.set(
            _redis_key(code, period),
            json.dumps(bars, separators=(",", ":")),
            ex=300,
        )
    except Exception as e:  # noqa: BLE001
        log.debug("yahoo idx redis set failed: %s", e)


def resolve_period(period: str) -> str:
    """前端别名 → 后端周期。"""
    return PERIOD_ALIAS.get(period, period)


def is_yahoo_index(code: str) -> bool:
    return bool(code) and code in YAHOO_SYMBOL


async def _get_crumb(c: httpx.AsyncClient) -> str:
    """取 Yahoo crumb（带 30 分钟缓存）。"""
    global _crumb, _crumb_at
    now = time.time()
    if _crumb and now - _crumb_at < _CRUMB_TTL:
        return _crumb
    try:
        await c.get("https://fc.yahoo.com", timeout=15)
        r = await c.get(
            "https://query1.finance.yahoo.com/v1/test/getcrumb", timeout=20
        )
        val = r.text.strip()
        if val and len(val) < 40 and "{" not in val:
            _crumb = val
            _crumb_at = now
            return val
    except Exception as e:  # noqa: BLE001
        log.warning("yahoo crumb failed: %s", e)
    return ""


def _f(v) -> float:
    try:
        f = float(v)
        return f if f == f else 0.0
    except (TypeError, ValueError):
        return 0.0


def _aggregate_4h(bars: list[dict]) -> list[dict]:
    """把 1h 聚合成 4h（UTC 4h 对齐，与 `writer._aggregate_4h` 一致）。"""
    out: list[dict] = []
    cur: dict | None = None
    cur_bucket = -1
    for b in bars:
        ts = int(b["t"])
        bucket = (ts // _AGG_4H_SECONDS) * _AGG_4H_SECONDS
        if cur is None or bucket != cur_bucket:
            if cur is not None:
                out.append(cur)
            cur = {
                "t": bucket, "o": b["o"], "h": b["h"],
                "l": b["l"], "c": b["c"], "v": int(b.get("v") or 0),
            }
            cur_bucket = bucket
        else:
            cur["h"] = max(cur["h"], b["h"])
            cur["l"] = min(cur["l"], b["l"])
            cur["c"] = b["c"]
            cur["v"] += int(b.get("v") or 0)
    if cur is not None:
        out.append(cur)
    return out


async def fetch_yahoo_index_kline(
    code: str, period: str, limit: int = 300
) -> list[dict]:
    """抓 Yahoo 指数 K 线（**带两级缓存**）。

    @param code  后端代码（`gb_$ixic` / `rt_hkHSI` …）
    @param period 后端周期（`1m` / `5m` / `1d` / `1w` / `1M` …）
    @param limit  返回根数上限

    返回：`[{ t, o, h, l, c, v }]`（时间升序）

    ## 缓存（Yahoo 有限流，必需）
    1. **进程内**（TTL 60s）
    2. **Redis**（TTL 300s）
    3. **同 key 并发去重**
    """
    sym = YAHOO_SYMBOL.get(code)
    if not sym:
        return []
    period = resolve_period(period)
    if period not in PERIOD_MAP:
        return []

    # ⚠️ **恒生科技等**：Yahoo 的日/周/月只有 1 根 ⇒ 只在**分钟级**用 Yahoo
    if code in YAHOO_ONLY_MINUTE and period not in (
        "1m", "5m", "15m", "30m", "60m", "240m",
    ):
        return []

    # ---- ① 进程内缓存 ----
    hit = _cache.get((code, period))
    if hit and (time.time() - hit[0]) < _CACHE_TTL:
        return hit[1][-limit:] if limit > 0 else hit[1]

    # ---- ② Redis 缓存 ----
    rb = await _redis_get(code, period)
    if rb:
        _cache[(code, period)] = (time.time(), rb)
        return rb[-limit:] if limit > 0 else rb

    # ---- ③ 并发去重 ----
    dk = (code, period)
    fut = _inflight.get(dk)
    if fut is None:
        loop = asyncio.get_running_loop()
        fut = loop.create_future()
        _inflight[dk] = fut
        try:
            bars = await _fetch_yahoo(code, period, limit)
            if not fut.done():
                fut.set_result(bars)
        except Exception as e:  # noqa: BLE001
            if not fut.done():
                fut.set_exception(e)
            raise
        finally:
            _inflight.pop(dk, None)
        return bars

    try:
        bars = await asyncio.shield(fut)
    except Exception as e:  # noqa: BLE001
        log.warning("yahoo idx inflight failed %s %s: %s", code, period, e)
        return []
    return bars[-limit:] if limit > 0 else bars


async def _fetch_yahoo(
    code: str, period: str, limit: int
) -> list[dict]:
    """真正去 Yahoo 爬（无缓存层）。"""
    sym = YAHOO_SYMBOL.get(code)
    if not sym:
        return []
    spec = PERIOD_MAP.get(period)
    if not spec:
        return []
    interval, rng = spec

    async with httpx.AsyncClient(
        timeout=25,
        headers={"User-Agent": _UA},
        follow_redirects=True,
    ) as c:
        crumb = await _get_crumb(c)
        if not crumb:
            log.warning("no yahoo crumb ⇒ index kline unavailable (%s)", code)
            return []

        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}"
        params = {"range": rng, "interval": interval, "crumb": crumb}

        payload = None
        status = 0
        for _attempt in range(2):
            try:
                r = await c.get(url, params=params)
                status = r.status_code
            except Exception as e:  # noqa: BLE001
                log.warning("yahoo chart %s failed: %s", sym, e)
                return []
            if r.status_code == 200:
                try:
                    payload = (r.json().get("chart") or {}).get("result") or []
                except Exception:  # noqa: BLE001
                    payload = []
                if payload:
                    break
            # ⚠️ 401/429 ⇒ crumb 过期或被限流 ⇒ 重取一次
            if r.status_code in (401, 429):
                global _crumb, _crumb_at
                _crumb = ""
                _crumb_at = 0.0
                crumb = await _get_crumb(c)
                if not crumb:
                    return []
                params["crumb"] = crumb
                await asyncio.sleep(1.0)
                continue
            break

        if not payload:
            log.info(
                "yahoo chart %s %s: no data (HTTP %s)", sym, period, status
            )
            return []

        node = payload[0]
        ts_list = node.get("timestamp") or []
        quote = (node.get("indicators", {}).get("quote") or [{}])[0]
        o = quote.get("open") or []
        h = quote.get("high") or []
        lows = quote.get("low") or []
        c_ = quote.get("close") or []
        v = quote.get("volume") or []

        bars: list[dict] = []
        for i, ts in enumerate(ts_list):
            close = _f(c_[i]) if i < len(c_) else 0.0
            if close <= 0:
                # ⚠️ Yahoo 停牌/缺失会填 null ⇒ 跳过
                continue
            bars.append({
                "t": int(ts),
                "o": _f(o[i]) if i < len(o) else close,
                "h": _f(h[i]) if i < len(h) else close,
                "l": _f(lows[i]) if i < len(lows) else close,
                "c": close,
                "v": int(_f(v[i])) if i < len(v) else 0,
            })

    if not bars:
        return []

    bars.sort(key=lambda b: b["t"])

    # ⚠️ 4h 无原生周期 ⇒ 由 1h 聚合
    if period == "240m":
        bars = _aggregate_4h(bars)

    # ⚠️ **写缓存**（进程内 + Redis）⇒ Yahoo 5 分钟内只请求一次
    #    （Yahoo 有限流，实测连续请求会 `Edge: Too Many Requests`）
    _cache[(code, period)] = (time.time(), bars)
    await _redis_set(code, period, bars)

    if limit > 0:
        return bars[-limit:]
    return bars
