"""
美股财报日历 —— **Yahoo Finance 源**。

## ⭐ 为什么自己爬（2026-11-29）

用户反馈：「**看下美股的财报日历怎么没有数据**」。

### 实测根因

老后端（`api.hoor8.cn` / `api.oqmpgz.cn`）：
```
GET /news/earnings-calendar  → {"code":0,"data":{"list":[]}}   ← 空
GET /news/earnings-calendar?market=US  → 同样空
GET /news/earnings-preview   → {"code":0,"data":[]}            ← 空
```
⚠️ **登录后（Bearer token）依然返回空** ⇒ 是**后端本身没有数据**，
   不是权限问题、不是前端解析问题。

### Yahoo 的可用路径（2026-11-29 实测）

| 方式 | 结果 |
|---|---|
| `v1/finance/visualization`（批量） | ❌ `query field is not present`（风控） |
| `v1/finance/screener`（批量） | ❌ 同上（风控） |
| `v10/finance/quoteSummary/{sym}`（逐只） | ✅ 能拿日期 + EPS 预期，但**慢**（1 只 1 次） |
| ⭐ **`v7/finance/quote`（批量）** | ✅ **`earningsTimestampStart` 就是下次财报日** |

⇒ **用 `v7/finance/quote`**，一次 50 只 ⇒ 覆盖全部美股只要 2~4 次请求。

## ⚠️ 字段语义（踩过的坑）

```
earningsTimestamp       = **上一个季度**已发布的财报时间（对「即将发布」无用）
earningsTimestampStart  = ⭐ **下次财报日**（开始时间）
earningsTimestampEnd    = 下次财报日（结束时间）
isEarningsDateEstimate  = 日期是否为**预估**
```

实测对照：
```
NVDA  ts=2026-11-17(已过去)  start=2026-11-17  ← 刚发布过，下次还是同一天
AAPL  ts=2026-11-02(上季度)  start=2027-01-28  ← 下次财报
```

## 时间戳 ⇒ 盘前 / 盘后

美股财报时间戳是 **ET（美东）**：
- `16:00 ET` ⇒ **盘后**发布（`after market`）
- `08:00 ET`（或 `04:00/07:00`）⇒ **盘前**发布（`before market`）

## 缓存

- **进程内**：TTL 300 秒
- **Redis**：TTL 3600 秒（1 小时）

⚠️ Yahoo 有限流 ⇒ 必须缓存 + **批量**（50 只/次）+ **并发去重**。
"""
from __future__ import annotations

import asyncio
import json
import logging
import time
from datetime import datetime, timedelta, timezone

import httpx

log = logging.getLogger("yahoo_earnings")

_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)

# 美东时区（美股财报时间戳用的就是 ET）
ET_TZ = timezone(timedelta(hours=-5))
# 香港时区（港股财报时间戳实际是港股本地时间）
HKT_TZ = timezone(timedelta(hours=8))

_BATCH = 50

_crumb = ""
_crumb_at = 0.0
_CRUMB_TTL = 1800  # 30 分钟

# 进程内缓存 —— `(cache_key, ts, rows)`
_cache: tuple[str, float, list[dict]] | None = None
_CACHE_TTL = 300  # 5 分钟

# 并发去重
_inflight: asyncio.Future | None = None

_redis = None


def set_redis(r) -> None:
    """注入 Redis 客户端（由 `api/main.py` 的 startup 调用）。"""
    global _redis
    _redis = r


_REDIS_PREFIX = "md:earnings"


def _redis_key(cache_key: str) -> str:
    return f"{_REDIS_PREFIX}:{cache_key}"


async def _redis_get(cache_key: str) -> list[dict] | None:
    if _redis is None:
        return None
    try:
        raw = await _redis.get(_redis_key(cache_key))
    except Exception as e:  # noqa: BLE001
        log.debug("earnings redis get failed: %s", e)
        return None
    if not raw:
        return None
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return None


async def _redis_set(cache_key: str, rows: list[dict]) -> None:
    if _redis is None or not rows:
        return
    try:
        await _redis.set(
            _redis_key(cache_key),
            json.dumps(rows, separators=(",", ":"), ensure_ascii=False),
            ex=3600,
        )
    except Exception as e:  # noqa: BLE001
        log.debug("earnings redis set failed: %s", e)


async def _get_crumb(c: httpx.AsyncClient) -> str:
    """取 Yahoo crumb（30 分钟缓存）。"""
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
        log.warning("earnings crumb failed: %s", e)
    return ""


def _slot_from_ts(ts: int) -> str:
    """由 ET 时间戳判断**盘前 / 盘后**。

    - 美股常规交易时段：09:30 ~ 16:00 ET
    - 财报发布时间通常在开盘前（盘前）或收盘后（盘后）
    """
    d = datetime.fromtimestamp(ts, tz=ET_TZ)
    hour = d.hour + d.minute / 60
    if hour < 9.5:
        return "盘前发布"
    if hour >= 16:
        return "盘后发布"
    return "盘中发布"


def _fmt_eps(v: float | None) -> str:
    if v is None:
        return ""
    return f"{v:.2f}"


def _fmt_rev(v: float | None) -> str:
    """营收（美元）⇒ 人类可读（`156.43B`）。"""
    if not v:
        return ""
    if v >= 1e9:
        return f"{v / 1e9:.2f}B"
    if v >= 1e6:
        return f"{v / 1e6:.2f}M"
    if v >= 1e3:
        return f"{v / 1e3:.2f}K"
    return f"{v:.0f}"


async def fetch_us_earnings(
    symbols: list[str], names: dict[str, str] | None = None
) -> list[dict]:
    """抓**美股**财报日历。

    @param symbols Yahoo 代码（大写，如 `AAPL`）
    @param names   代码 → 中文名（可选，用于前端显示）

    返回（**按日期升序**）：
    ```json
    [{ "dayOffset": 3, "date": "2026-12-01", "name": "苹果",
       "code": "AAPL", "slot": "盘后发布",
       "eps": "2.91", "rev": "156.43B" }]
    ```
    """
    return await _fetch_earnings("US", symbols, names)


async def fetch_hk_earnings(
    symbols: list[str], names: dict[str, str] | None = None
) -> list[dict]:
    """抓**港股**财报日历。

    ⚠️ Yahoo 港股代码 = `0700.HK`（4 位数字 + `.HK`），
       我们库里是 `hk00700` ⇒ 需在 `writer.hk_symbols_with_names` 里转换。

    @param symbols Yahoo 港股代码（如 `0700.HK`）
    @param names   Yahoo 代码 → 中文名（`{'0700.HK': '腾讯控股'}`）
    """
    return await _fetch_earnings("HK", symbols, names)


async def _fetch_earnings(
    market: str,
    symbols: list[str],
    names: dict[str, str] | None,
) -> list[dict]:
    """通用财报抓取（进程内 + Redis 缓存 + 并发去重）。"""
    global _cache, _inflight

    if not symbols:
        return []

    cache_key = f"{market}:{len(symbols)}:{symbols[0]}"

    # ---- ① 进程内缓存 ----
    if _cache and _cache[0] == cache_key and (time.time() - _cache[1]) < _CACHE_TTL:
        return _cache[2]

    # ---- ② Redis 缓存 ----
    rb = await _redis_get(cache_key)
    if rb:
        _cache = (cache_key, time.time(), rb)
        return rb

    # ---- ③ 并发去重 ----
    if _inflight is not None:
        try:
            rows = await asyncio.shield(_inflight)
            return rows
        except Exception as e:  # noqa: BLE001
            log.warning("earnings inflight failed: %s", e)
            return []

    loop = asyncio.get_running_loop()
    fut: asyncio.Future = loop.create_future()
    _inflight = fut
    try:
        rows = await _fetch(symbols, names, market)
        if not fut.done():
            fut.set_result(rows)
    except Exception as e:  # noqa: BLE001
        if not fut.done():
            fut.set_exception(e)
        raise
    finally:
        _inflight = None

    _cache = (cache_key, time.time(), rows)
    await _redis_set(cache_key, rows)
    return rows


async def _fetch(
    symbols: list[str], names: dict[str, str] | None, market: str
) -> list[dict]:
    """真正去 Yahoo 爬（批量 `v7/finance/quote`）。"""
    if not symbols:
        return []

    out: list[dict] = []
    async with httpx.AsyncClient(
        timeout=30,
        headers={"User-Agent": _UA},
        follow_redirects=True,
    ) as c:
        crumb = await _get_crumb(c)
        if not crumb:
            log.warning("no yahoo crumb ⇒ earnings unavailable")
            return []

        for i in range(0, len(symbols), _BATCH):
            chunk = symbols[i:i + _BATCH]
            params = {"symbols": ",".join(chunk), "crumb": crumb}
            try:
                r = await c.get(
                    "https://query1.finance.yahoo.com/v7/finance/quote",
                    params=params,
                )
            except Exception as e:  # noqa: BLE001
                log.warning("earnings batch %d failed: %s", i, e)
                continue

            if r.status_code in (401, 429):
                # ⚠️ crumb 过期 / 被限流 ⇒ 重取一次
                global _crumb, _crumb_at
                _crumb = ""
                _crumb_at = 0.0
                crumb = await _get_crumb(c)
                if not crumb:
                    break
                params["crumb"] = crumb
                await asyncio.sleep(1.0)
                try:
                    r = await c.get(
                        "https://query1.finance.yahoo.com/v7/finance/quote",
                        params=params,
                    )
                except Exception as e:  # noqa: BLE001
                    log.warning("earnings batch %d retry failed: %s", i, e)
                    continue

            if r.status_code != 200:
                log.warning("earnings batch %d: HTTP %s", i, r.status_code)
                continue

            try:
                res = (r.json().get("quoteResponse") or {}).get("result") or []
            except Exception as e:  # noqa: BLE001
                log.warning("earnings batch %d parse failed: %s", i, e)
                continue

            for q in res:
                row = _row_from_quote(q, names or {}, market)
                if row:
                    out.append(row)

        # ⚠️ 补 EPS / 营收预期（逐只，慢 ⇒ 只对日历里的条目做）
        if out:
            try:
                await _enrich_estimates(c, out, crumb)
            except Exception as e:  # noqa: BLE001
                log.debug("earnings enrich failed: %s", e)

    # ⚠️ 按日期升序（前端「财报日历」按时间排）
    out.sort(key=lambda x: (x["date"], x["code"]))
    # ⚠️ 去掉内部字段 `_y`（前端不需要）
    for r in out:
        r.pop("_y", None)
    return out


# --------------------------------------------------------------------------
# EPS / 营收预期补全（`quoteSummary` 逐只 ⇒ 慢 ⇒ 只对日历里的条目做）
# --------------------------------------------------------------------------

_ENRICH_CONC = 8
_ENRICH_MAX = 120


async def _enrich_estimates(
    c: httpx.AsyncClient, rows: list[dict], crumb: str
) -> None:
    """给日历条目补上 **EPS 预期** / **营收预期**（就地修改 `rows`）。

    ⚠️ Yahoo `v7/finance/quote` **没有** EPS 预期字段
    ⇒ 只能用 `v10/finance/quoteSummary/{sym}?modules=calendarEvents`
    （**逐只**，慢）⇒ 只对**已经在日历里**的条目做（上限 120 只），
       并用 8 并发 + Redis 整体缓存（1 小时）⇒ 可接受。
    """
    todo = [r for r in rows[:_ENRICH_MAX] if not r.get("eps")]
    if not todo:
        return

    sem = asyncio.Semaphore(_ENRICH_CONC)

    async def one(r: dict) -> None:
        # ⚠️ 用 **Yahoo 原始代码**（`_y`）⇒ 港股是 `0700.HK`，不是前端代码 `00700`
        sym = r.get("_y") or r["code"]
        async with sem:
            try:
                resp = await c.get(
                    f"https://query1.finance.yahoo.com/v10/finance/quoteSummary/{sym}",
                    params={"modules": "calendarEvents", "crumb": crumb},
                )
                res = ((resp.json().get("quoteSummary") or {}).get("result") or [])
                if not res:
                    return
                cal = (res[0].get("calendarEvents") or {}).get("earnings") or {}
                eps = (cal.get("earningsAverage") or {}).get("raw")
                rev = (cal.get("revenueAverage") or {}).get("raw")
                if eps is not None:
                    r["eps"] = _fmt_eps(float(eps))
                if rev is not None:
                    r["rev"] = _fmt_rev(float(rev))
            except Exception as e:  # noqa: BLE001
                log.debug("earnings enrich %s failed: %s", sym, e)

    await asyncio.gather(*(one(r) for r in todo), return_exceptions=True)


def _row_from_quote(q: dict, names: dict[str, str], market: str) -> dict | None:
    """把一条 Yahoo quote 转成前端 `ApiEarnings`。

    ⚠️ **市场差异**（2026-11-29 实测）：

    | | 美股 | 港股 |
    |---|---|---|
    | Yahoo 代码 | `AAPL` | `0700.HK` |
    | 前端 `code` | `AAPL`（纯代码） | `00700`（5 位纯代码） |
    | 时间戳时区 | **ET**（美东） | 实际是**港股本地时间**（Yahoo 仍按 ET 存储） |
    | 财报时段 | 盘前 / 盘后 | **盘后**（港股一律收盘后公布） |

    ⚠️ 港股时间戳实测：`0700.HK` → `ET 03:10` = `HKT 16:10`
       ⇒ 按 **HKT** 解读才是对的日期（否则日期会错一天）。
    """
    ysym = str(q.get("symbol") or "").upper()
    if not ysym:
        return None

    # ⭐ **下次财报日**（不是 `earningsTimestamp`，那是上一个季度）
    ts = q.get("earningsTimestampStart") or q.get("earningsTimestampEnd")
    if not ts:
        return None
    ts = int(ts)

    if market == "HK":
        tz = HKT_TZ
        # `0700.HK` ⇒ `00700`（前端纯代码，5 位补零）
        # ⚠️ Yahoo 港股代码是 **4 位**（`0700.HK`），我们库里是 `hk00700`
        digits = ysym.split(".")[0]
        front = digits.zfill(5) if digits.isdigit() else digits
        # ⚠️ 港股一律「盘后发布」（收盘 16:00 后公布）
        slot = "盘后发布"
    else:
        tz = ET_TZ
        front = ysym
        slot = _slot_from_ts(ts)

    today = datetime.now(tz=tz).date()
    day = datetime.fromtimestamp(ts, tz=tz).date()
    # ⚠️ 过期财报（已发布）⇒ 不展示
    if day < today:
        return None

    name = names.get(ysym) or q.get("shortName") or q.get("longName") or front

    return {
        "dayOffset": (day - today).days,
        "date": day.strftime("%Y-%m-%d"),
        "name": name,
        "code": front,
        "slot": slot,
        "eps": "",
        "rev": "",
        # ⚠️ **内部字段** —— Yahoo 原始代码（补 EPS/营收时要用）
        "_y": ysym,
    }
