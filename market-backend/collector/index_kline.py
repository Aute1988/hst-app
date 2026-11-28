"""
指数 K 线 —— **自建爬虫**（腾讯优先，东财仅兜底）。

## 为什么改源（用户要求 2026-11-28）

> 「我们做自有源，落库，我们自己做爬虫。慢慢爬都没事，
>   **尽量不用东财，因为会 IP 限制，用腾讯吧。**」

### 实测（2026-11-28）

**腾讯** `ifzq.gtimg.cn/appstock/app/kline/mkline` —— **A 股指数全周期可用** ✅

| 周期 | 腾讯参数 | 实测 |
|---|---|---|
| 1 分钟 | `m1` | 320 根 ✅ |
| 5 分钟 | `m5` | 320 根 ✅ |
| 15 分钟 | `m15` | 320 根 ✅ |
| 30 分钟 | `m30` | 320 根 ✅ |
| 60 分钟 | `m60` | 320 根 ✅ |
| 日 / 周 / 月 | `fqkline?param={sym},day/week/month` | ✅ |

**腾讯** `web.ifzq.gtimg.cn/appstock/app/fqkline/get` —— **港股 / 美股指数日周月** ✅
（`hkHSI` / `hkHSCEI` / `hkHSTECH` / `usDJI` / `usIXIC` / `usINX`）

⚠️ 港股 / 美股指数**没有分钟线**（腾讯 `mkline` 返回空）
⇒ 那部分仍需东财兜底（`100.HSI` / `100.DJIA` …），但**用量极小**
（每次只有 1 个标的、5 分钟缓存 ⇒ 一天几十次请求 ⇒ 不会被封 IP）。

## 为什么还需要爬（库里没有指数 K 线）

1. `md_kline` 表里 `sh000001` / `sz399001` / `rt_hkHSI` / `gb_$ixic` **一行都没有**；
2. 采集端只把指数**快照**写进 Redis `md:idx:{code}`，**从不聚合也不落 K 线**；
3. tickflow 的 `CN_Equity_A` / `HK_Equity` / `US_Equity` universe **不含指数**。

## 性能（用户反馈「K 线第一次打开加载这么慢」）

⚠️ 旧实现**每次请求都同步爬** ⇒ 首屏 **2.3 秒**。

⇒ 现在 **两级缓存**：
1. **Redis**（TTL 5 分钟，跨进程共享）⇒ 第二次打开 **< 30ms**；
2. **进程内内存**（TTL 60 秒）⇒ 同进程重复请求 **0ms**。

## 东财 secid（仅港美指数兜底用）

| 后端代码 | secid | 说明 |
|---|---|---|
| `rt_hkHSI` | `100.HSI` | 恒生指数 |
| `rt_hkHSCEI` | `100.HSCEI` | 国企指数 |
| `rt_hkHSTECH` | `100.HSTECH` | 恒生科技（⚠️ 东财无 ⇒ 走腾讯 `hkHSTECH`） |
| `hf_YM` | `100.DJIA` | 道琼斯 |
| `gb_$ixic` | `100.NDX` | 纳斯达克（⚠️ 东财 `100.IXIC` 无数据 ⇒ 用 `100.NDX`） |
| `gb_$inx` | `100.SPX` | 标普500 |
"""
from __future__ import annotations

import asyncio
import json
import logging
import time
from datetime import datetime, timedelta, timezone

import httpx

log = logging.getLogger("index_kline")

CN_TZ = timezone(timedelta(hours=8))

# --------------------------------------------------------------------------
# 代码映射
# --------------------------------------------------------------------------

# 后端代码 → 东财 secid（**仅港美指数兜底**）
EM_SECID = {
    "sh000001": "1.000001",
    "sz399001": "0.399001",
    "sz399006": "0.399006",
    "sh000300": "1.000300",
    "sh000688": "1.000688",
    "rt_hkHSI": "100.HSI",
    "rt_hkHSCEI": "100.HSCEI",
    "rt_hkHSTECH": "100.HSTECH",
    "hf_YM": "100.DJIA",
    "gb_$ixic": "100.NDX",
    "gb_$inx": "100.SPX",
    # 老后端返回的纯代码形态
    "000300": "1.000300",
    "YM": "100.DJIA",
    "HSI2611": "100.HSI",
}

# 后端代码 → 腾讯代码
TX_SYMBOL = {
    "sh000001": "sh000001",
    "sz399001": "sz399001",
    "sz399006": "sz399006",
    "sh000300": "sh000300",
    "sh000688": "sh000688",
    "rt_hkHSI": "hkHSI",
    "rt_hkHSCEI": "hkHSCEI",
    "rt_hkHSTECH": "hkHSTECH",
    "hf_YM": "usDJI",
    "gb_$ixic": "usIXIC",
    "gb_$inx": "usINX",
    "000300": "sh000300",
    "YM": "usDJI",
    "HSI2611": "hkHSI",
}

# 后端周期 → 腾讯 mkline 参数（**分钟级**）
TX_MKLINE = {
    "1m": "m1",
    "5m": "m5",
    "15m": "m15",
    "30m": "m30",
    "60m": "m60",
}

# 后端周期 → 腾讯 fqkline 周期（日/周/月）
TX_PERIOD = {
    "1d": "day",
    "1w": "week",
    "1M": "month",
}

# 后端周期 → 东财 klt
EM_KLT = {
    "1m": 1,
    "5m": 5,
    "15m": 15,
    "30m": 30,
    "60m": 60,
    "1d": 101,
    "1w": 102,
    "1M": 103,
}

# ⚠️ **4 小时（240m）没有原生周期**（腾讯 / 东财都不提供）
#   ⇒ 由 **60m 聚合**得出（桶对齐 UTC 4h 边界，与后端 `writer._aggregate_4h` 一致）。
_AGG_4H_SECONDS = 4 * 3600


def _aggregate_4h(bars: list[dict]) -> list[dict]:
    """把 60m 聚合成 240m（UTC 4h 对齐）。"""
    out: list[dict] = []
    cur: dict | None = None
    cur_bucket = -1
    for b in bars:
        ts = int(b["t"])
        bucket = (ts // _AGG_4H_SECONDS) * _AGG_4H_SECONDS
        if cur is None or bucket != cur_bucket:
            if cur is not None:
                out.append(cur)
            cur = {"t": bucket, "o": b["o"], "h": b["h"], "l": b["l"], "c": b["c"], "v": int(b.get("v") or 0)}
            cur_bucket = bucket
        else:
            cur["h"] = max(cur["h"], b["h"])
            cur["l"] = min(cur["l"], b["l"])
            cur["c"] = b["c"]
            cur["v"] += int(b.get("v") or 0)
    if cur is not None:
        out.append(cur)
    return out


# ⚠️ 东财会限流 ⇒ 轮换 host（**仅兜底用**）
_EM_HOSTS = [
    "push2his.eastmoney.com",
    "1.push2his.eastmoney.com",
    "2.push2his.eastmoney.com",
    "3.push2his.eastmoney.com",
]

# --------------------------------------------------------------------------
# 缓存
# --------------------------------------------------------------------------

# 进程内内存缓存：(code, period, limit) -> (ts, bars)
_cache: dict[tuple[str, str, int], tuple[float, list[dict]]] = {}
_CACHE_TTL = 60.0

# ⭐⭐ **Redis 缓存 TTL（5 分钟）** —— 跨进程共享 ⇒ 首屏不再慢
REDIS_TTL = 300

# Redis 客户端（由 api/main.py 注入）
_redis = None

# ⚠️ **同 key 并发去重** —— 首屏会同时请求「分时」和「日K」等
#   ⇒ 同一 (code, period) 的并发请求**只爬一次**
_inflight: dict[tuple[str, str], asyncio.Future] = {}


def set_redis(r) -> None:
    """注入 Redis 客户端（由 `api/main.py` 的 startup 调用）。"""
    global _redis
    _redis = r


def _redis_key(code: str, period: str) -> str:
    return f"md:idxk:{period}:{code}"


def is_index_code(code: str) -> bool:
    """是否是「指数类」代码（需要走实时抓取）。"""
    if not code:
        return False
    return code in EM_SECID or code in TX_SYMBOL


def _f(v) -> float:
    try:
        f = float(v)
        return f if f == f else 0.0
    except (TypeError, ValueError):
        return 0.0


def _parse_ts(s: str, daily: bool) -> int:
    """`2026-11-27 15:00` / `2026-11-27` → Unix 秒（按东八区）。"""
    s = (s or "").strip()
    try:
        if daily:
            dt = datetime.strptime(s, "%Y-%m-%d").replace(tzinfo=CN_TZ)
        else:
            dt = datetime.strptime(s, "%Y-%m-%d %H:%M").replace(tzinfo=CN_TZ)
    except (ValueError, TypeError):
        return 0
    return int(dt.timestamp())


def _parse_ts_tx(s: str) -> int:
    """腾讯时间戳 → Unix 秒（按东八区）。

    - 分钟线：`202611271614`（12 位）
    - 日线：`2026-11-27`（10 位）
    """
    s = (s or "").strip()
    if not s:
        return 0
    try:
        if len(s) == 14:
            dt = datetime.strptime(s, "%Y%m%d%H%M%S").replace(tzinfo=CN_TZ)
        elif len(s) == 12:
            dt = datetime.strptime(s, "%Y%m%d%H%M").replace(tzinfo=CN_TZ)
        elif len(s) == 10:
            dt = datetime.strptime(s, "%Y-%m-%d").replace(tzinfo=CN_TZ)
        else:
            return 0
    except ValueError:
        return 0
    return int(dt.timestamp())


# --------------------------------------------------------------------------
# 腾讯抓取（**主源**）
# --------------------------------------------------------------------------

_TX_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
    "Referer": "https://gu.qq.com/",
}


async def _fetch_tx_minute(code: str, period: str, limit: int) -> list[dict]:
    """腾讯**分钟线**（`mkline`）—— A 股指数全周期可用 ✅。

    URL：`https://ifzq.gtimg.cn/appstock/app/kline/mkline?param={sym},m5,,320`
    """
    sym = TX_SYMBOL.get(code)
    p = TX_MKLINE.get(period)
    if not sym or not p:
        return []
    count = max(1, min(limit, 320))
    url = f"https://ifzq.gtimg.cn/appstock/app/kline/mkline?param={sym},{p},,{count}"
    try:
        async with httpx.AsyncClient(timeout=15, headers=_TX_HEADERS) as c:
            r = await c.get(url)
            data = r.json().get("data") or {}
    except Exception as e:  # noqa: BLE001
        log.debug("tx mkline %s %s failed: %s", code, period, e)
        return []

    out: list[dict] = []
    for sym_key, v in data.items():
        if not isinstance(v, dict):
            continue
        rows = v.get(p) or []
        for row in rows:
            # 格式：`[时间, 开, 收, 高, 低, 成交量, {}, 涨跌幅]`
            if len(row) < 6:
                continue
            ts = _parse_ts_tx(str(row[0]))
            if not ts:
                continue
            out.append({
                "t": ts,
                "o": _f(row[1]), "c": _f(row[2]),
                "h": _f(row[3]), "l": _f(row[4]),
                "v": int(_f(row[5])),
            })
    out.sort(key=lambda b: b["t"])
    return out


async def _fetch_tx_daily(code: str, period: str, limit: int) -> list[dict]:
    """腾讯**日 / 周 / 月线**（`kline`）—— 港股 / 美股指数 ✅。

    ⚠️⚠️⚠️ **2026-11-29 修复（P0）—— 必须用「非复权」接口**。

    ## 症状
    美股 3 指数（道琼斯 / 纳斯达克 / 标普500）**日 K 只有 1 根**（当天），
    周 K / 月 K **一根都没有** ⇒ 详情页指数 K 线全是空的。

    ## 根因（2026-11-29 实测）
    之前用的是**复权**接口 `fqkline/get`：
    ```
    https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=usDJI,day,,,320,qfq
    → rows=1     ← 只有今天！
    ```
    ⚠️ **腾讯对美股指数的复权接口只返回当天 1 根**（复权需要历史，腾讯没给）。

    而**非复权**接口 `kline/kline` 给**完整历史**：
    ```
    https://web.ifzq.gtimg.cn/appstock/app/kline/kline?param=usDJI,day,,,320
    → rows=320   ← 2025-08-21 ~ 2026-11-27 ✅
    ```
    | 周期 | 非复权实测 |
    |---|---|
    | 日 `day` | 320 根 |
    | 周 `week` | 320 根（2020-10-16 起） |
    | 月 `month` | 211~320 根（2000-2009 起） |

    ⚠️ **指数本来就不需要复权**（指数没有分红除权）⇒ 用非复权完全正确。

    ⇒ 改成**先试非复权、失败再回落复权**（兼容 A 股指数等其它标的）。
    """
    sym = TX_SYMBOL.get(code)
    tp = TX_PERIOD.get(period)
    if not sym or not tp:
        return []

    count = max(1, min(limit, 320))
    headers = _TX_HEADERS
    async with httpx.AsyncClient(timeout=15, headers=headers) as c:
        # ① ⭐ 非复权（**有完整历史**）
        bars = await _tx_kline_rows(
            c, f"https://web.ifzq.gtimg.cn/appstock/app/kline/kline?param={sym},{tp},,,{count}",
            tp, count,
        )
        if bars:
            return bars
        # ② 回落：复权接口（部分标的只有它有数据）
        return await _tx_kline_rows(
            c,
            f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={sym},{tp},,,{count},qfq",
            tp, count,
        )


async def _tx_kline_rows(
    c: httpx.AsyncClient, url: str, tp: str, count: int
) -> list[dict]:
    """请求腾讯 K 线接口并解析成 bar 列表。"""
    try:
        r = await c.get(url)
        data = r.json().get("data") or {}
    except Exception as e:  # noqa: BLE001
        log.debug("tx kline %s failed: %s", url, e)
        return []

    out: list[dict] = []
    for _, v in data.items():
        if not isinstance(v, dict):
            continue
        rows = v.get(tp) or v.get("qfq" + tp) or []
        for row in rows:
            # 格式：`[日期, 开, 收, 高, 低, 成交量]`
            if len(row) < 6:
                continue
            ts = _parse_ts_tx(str(row[0]))
            if not ts:
                continue
            out.append({
                "t": ts,
                "o": _f(row[1]), "c": _f(row[2]),
                "h": _f(row[3]), "l": _f(row[4]),
                "v": int(_f(row[5])),
            })
    out.sort(key=lambda b: b["t"])
    return out


async def _fetch_tx(code: str, period: str, limit: int) -> list[dict]:
    """腾讯抓取（自动选分钟线 / 日线接口）。"""
    bars = await _fetch_tx_minute(code, period, limit)
    if not bars:
        bars = await _fetch_tx_daily(code, period, limit)
    return bars


# --------------------------------------------------------------------------
# 东财抓取（**兜底**）
# --------------------------------------------------------------------------

async def _fetch_em(code: str, period: str, limit: int) -> list[dict]:
    """东财指数 K 线（**仅港美指数分钟线兜底**）。"""
    secid = EM_SECID.get(code)
    klt = EM_KLT.get(period)
    if not secid or not klt:
        return []
    daily = period in ("1d", "1w", "1M")
    params = (
        f"secid={secid}&fields1=f1,f2,f3,f4,f5,f6"
        f"&fields2=f51,f52,f53,f54,f55,f56,f57"
        f"&klt={klt}&fqt=0&end=20500101&lmt={max(1, min(limit, 1000))}"
    )
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
        "Referer": "https://quote.eastmoney.com/",
    }
    async with httpx.AsyncClient(timeout=15, headers=headers) as c:
        for i in range(3):
            host = _EM_HOSTS[i % len(_EM_HOSTS)]
            try:
                r = await c.get(f"https://{host}/api/qt/stock/kline/get", params=params)
                data = r.json().get("data")
            except Exception as e:  # noqa: BLE001
                log.debug("em kline %s %s host=%s failed: %s", code, period, host, e)
                await asyncio.sleep(0.4)
                continue
            if not data:
                await asyncio.sleep(0.4)
                continue
            out: list[dict] = []
            for line in data.get("klines") or []:
                f = line.split(",")
                if len(f) < 6:
                    continue
                ts = _parse_ts(f[0], daily)
                if not ts:
                    continue
                out.append({
                    "t": ts,
                    "o": _f(f[1]), "c": _f(f[2]),
                    "h": _f(f[3]), "l": _f(f[4]),
                    "v": int(_f(f[5])),
                })
            if out:
                return out
    return []


# --------------------------------------------------------------------------
# Redis 缓存读写
# --------------------------------------------------------------------------

async def _redis_get(code: str, period: str) -> list[dict] | None:
    if _redis is None:
        return None
    try:
        raw = await _redis.get(_redis_key(code, period))
    except Exception as e:  # noqa: BLE001
        log.debug("redis get idx kline failed: %s", e)
        return None
    if not raw:
        return None
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return None


async def _redis_set(code: str, period: str, bars: list[dict]) -> None:
    if _redis is None or not bars:
        return
    try:
        await _redis.set(
            _redis_key(code, period),
            json.dumps(bars, separators=(",", ":")),
            ex=REDIS_TTL,
        )
    except Exception as e:  # noqa: BLE001
        log.debug("redis set idx kline failed: %s", e)


# --------------------------------------------------------------------------
# 对外接口
# --------------------------------------------------------------------------

async def _fetch_and_cache(code: str, period: str, limit: int) -> list[dict]:
    """真正去爬（腾讯优先 → 东财兜底）+ 写缓存。"""
    bars = await _fetch_tx(code, period, limit)

    # ⚠️ **腾讯拿不到才用东财**（港美指数的分钟线）
    if not bars:
        bars = await _fetch_em(code, period, limit)

    # ⚠️ **4h 无原生周期 ⇒ 由 60m 聚合**
    if not bars and period == "240m":
        h1 = await _fetch_tx(code, "60m", min(limit * 4 + 8, 320))
        if not h1:
            h1 = await _fetch_em(code, "60m", limit * 4 + 8)
        if h1:
            bars = _aggregate_4h(h1)

    if bars:
        bars = bars[-limit:] if limit > 0 else bars
        _cache[(code, period, limit)] = (time.time(), bars)
        await _redis_set(code, period, bars)
    return bars


async def fetch_index_kline(code: str, period: str, limit: int = 300) -> list[dict]:
    """抓指数 K 线 —— **腾讯优先，东财兜底**。

    ## 缓存策略（解决「第一次打开加载慢」）

    1. **进程内内存**（TTL 60s）⇒ 同进程重复请求 **0ms**；
    2. **Redis**（TTL 300s）⇒ 跨进程 / 冷启动 **< 30ms**；
    3. **同 key 并发去重** ⇒ 首屏同时请求多个周期时，**同一周期只爬一次**。
    """
    if not is_index_code(code):
        return []

    key = (code, period, limit)

    # ---- ① 进程内缓存 ----
    hit = _cache.get(key)
    if hit and (time.time() - hit[0]) < _CACHE_TTL:
        return hit[1]

    # ---- ② Redis 缓存 ----
    rb = await _redis_get(code, period)
    if rb:
        _cache[key] = (time.time(), rb)
        return rb[-limit:] if limit > 0 else rb

    # ---- ③ 并发去重（同一 code+period 只爬一次）----
    dk = (code, period)
    fut = _inflight.get(dk)
    if fut is None:
        loop = asyncio.get_running_loop()
        fut = loop.create_future()
        _inflight[dk] = fut
        try:
            bars = await _fetch_and_cache(code, period, limit)
            if not fut.done():
                fut.set_result(bars)
        except Exception as e:  # noqa: BLE001
            if not fut.done():
                fut.set_exception(e)
            raise
        finally:
            _inflight.pop(dk, None)
        return bars

    # 其它协程在爬 ⇒ 等它
    try:
        bars = await asyncio.shield(fut)
    except Exception as e:  # noqa: BLE001
        log.warning("index kline inflight failed %s %s: %s", code, period, e)
        return []
    return bars[-limit:] if limit > 0 else bars
