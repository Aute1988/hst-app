"""
港股 / 美股 分钟 K 线回填 —— 用**东方财富**公开接口补齐。

## 为什么需要这个

实测（2026-11-27 probe）TickFlow 的 API Key **分钟 K 线权限只覆盖 A 股**：

| 市场 | 日线 | 分钟 K | 分时图 |
|---|---|---|---|
| CN `600519.SH` | ✅ | ✅ | ✅ |
| HK `00700.HK`  | ✅ | ❌ `NO_KLINE_PERMISSION` | ❌ `NO_INTRADAY_PERMISSION` |
| US `AAPL.US`  | ✅ | ❌ `NO_KLINE_PERMISSION` | ❌ `NO_INTRADAY_PERMISSION` |

⇒ 港美股的分钟线**必须另找数据源**。

## 选型对比（实测 2026-11-27）

| 源 | 港股 | 美股 | 分钟周期 | 单次根数 | 历史深度 |
|---|---|---|---|---|---|
| **东方财富** `push2his` | ✅ | ✅ | 1/5/15/30/60m | **~1450** | **约 1 个月** |
| 新浪 `US_MinKService` | ❌ | ✅ | 1/5/15/30/60m | 1023 | 约 1 个月 |
| 新浪 `HK_MinKService` | ❌ 服务已下线 | — | — | — | — |
| Yahoo `chart` | ✅ | ✅ | 1h/1d ✅，5m/15m 限 60 天 | 1718 | 分钟 30 天 / 日线 5 年 |
| 腾讯 `ifzq` | ❌ 分钟参数全线 `bad params` | ❌ | — | — | — |

**结论：东方财富是唯一同时覆盖港股 + 美股 + 全分钟周期的源** ⇒ 主力用它，
新浪美股 / Yahoo 作为**兜底补洞**（东财拿不到时）。

## 东方财富接口

```
GET https://push2his.eastmoney.com/api/qt/stock/kline/get
    ?secid=116.00700        # 港股 market=116
    &secid=105.AAPL         # 美股 market=105(NASDAQ) / 106(NYSE)
    &klt=5                  # 1/5/15/30/60/101(日)
    &fqt=1 &beg=0 &end=20500101 &lmt=100000
    &fields1=f1,f2,f3,f4,f5,f6
    &fields2=f51,...,f61
```

⚠️ **必须用 `push2his` / `1.push2his` / `2.push2his` / `3.push2his`** ——
   `push2.eastmoney.com` 的分钟 K 返回空数组。
⚠️ **`push2his` 会掐连接**（`Server disconnected`）⇒ 必须**限速 + 轮换 host**。
⚠️ **`beg`/`end` 翻页无效**（实测 `beg=20250101` 返回 0 根）⇒
   只能一次拉近期最大量，**历史靠每天增量累积**。

## 落地策略

1. **首次回填**：每个标的拉一次最大量（5m ≈ 1450 根 ≈ 1 个月）
2. **每日增量**：collector 每轮把当天新数据追加进去 ⇒ 越跑越深
3. **兜底**：东财失败时用新浪（美股）/ Yahoo 补
4. **5m→15m/30m/60m**：优先直接拉对应 klt；缺失再用 5m 聚合
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import os
import sys
import time
from datetime import datetime, timezone, timedelta

import httpx
import psycopg
from psycopg.rows import dict_row

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from symbol_map import src_to_back  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("bf_hkus")

logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)

PG_URL = os.getenv("PG_URL", "postgresql://md:md@postgres:5432/market")
REDIS_URL = os.getenv("REDIS_URL", "redis://redis:6379/0")

# 东方财富 klt
EM_KLT = {"1m": "1", "5m": "5", "15m": "15", "30m": "30", "60m": "60"}
EM_PERIOD_MS = {
    "1m": 60_000, "5m": 300_000, "15m": 900_000,
    "30m": 1_800_000, "60m": 3_600_000,
}

# ⚠️ 只有 push2his 系的 host 有分钟 K（push2 / quote 返回空）
EM_HOSTS = [
    "push2his.eastmoney.com",
    "1.push2his.eastmoney.com",
    "2.push2his.eastmoney.com",
    "3.push2his.eastmoney.com",
    "4.push2his.eastmoney.com",
    "5.push2his.eastmoney.com",
]

EM_BASE = {
    "fields1": "f1,f2,f3,f4,f5,f6",
    "fields2": "f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61",
    "ut": "fa5fd1943c7b386f172d6893dbfba10b",
}

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120.0 Safari/537.36")

# 兜底源
SINA_US_URL = ("https://stock.finance.sina.com.cn/usstock/api/jsonp.php/"
               "var%20_NR_US_{sym}_{typ}_{cnt}=/US_MinKService.getMinK")
SINA_TYPES = {"1m": "1", "5m": "5", "15m": "15", "30m": "30", "60m": "60"}


def em_secid(market: str, code: str) -> str:
    """把内部代码转成东财 secid。

    HK: `hk00700` / `00700.HK` → `116.00700`
    US: `usAAPL` / `AAPL.US`   → `105.AAPL`（NASDAQ）/ `106.AAPL`（NYSE）
    """
    c = code.upper()
    if c.startswith("HK"):
        c = c[2:]
    elif c.startswith("US"):
        c = c[2:]
    c = c.split(".")[0]
    c = "".join(ch for ch in c if ch.isalnum())
    if not c:
        return ""
    if market == "HK":
        return f"116.{c.zfill(5)}"
    # 美股：NASDAQ=105, NYSE=106；BABA/NVDA/AMD 等在 105
    return f"105.{c}"


def em_kline_parse(raw: str) -> list[dict]:
    """解析东财 klines：`日期,开,收,高,低,量,额,振幅,涨跌,涨跌%`"""
    out: list[dict] = []
    try:
        j = json.loads(raw)
    except Exception:  # noqa: BLE001
        return out
    for line in (j.get("data") or {}).get("klines") or []:
        try:
            p = line.split(",")
            # p[0]=日期时间  p[1]=开 p[2]=收 p[3]=高 p[4]=低 p[5]=量 p[6]=额
            dt = datetime.strptime(p[0], "%Y-%m-%d %H:%M").replace(tzinfo=timezone.utc)
            out.append({
                "t": int(dt.timestamp() * 1000),
                "o": float(p[1]), "c": float(p[2]),
                "h": float(p[3]), "l": float(p[4]),
                "v": int(float(p[5] or 0)),
                "a": float(p[6] or 0),
            })
        except Exception:  # noqa: BLE001
            continue
    return out


async def fetch_em(client: httpx.AsyncClient, secid: str, klt: str,
                   host_idx: int, retries: int = 3) -> list[dict]:
    """从东方财富拉一次。

    ⚠️⚠️ **空结果要重试**（实测 2026-11-28）：
       从**机房 IP** 请求时，东财会限流 —— 响应是 200 但 `klines` 为空数组
       （不是错误码！）⇒ 首次成功率只有 **10%**（1450 个里 1298 个空）。
       而家宽 IP 同一时刻 40/40 全成功。
       ⇒ 必须**轮换 host + 指数退避重试**，否则绝大部分标的拉不到。

    `host_idx` 每次递增 ⇒ 每次重试换一个 host（东财有 6 个 push2his 子域）。
    """
    for attempt in range(retries):
        host = EM_HOSTS[(host_idx + attempt) % len(EM_HOSTS)]
        params = {"secid": secid, "klt": klt, "fqt": "1", "beg": "0", "end": "20500101",
                  "lmt": "100000", **EM_BASE}
        try:
            r = await client.get(f"https://{host}/api/qt/stock/kline/get",
                                params=params, timeout=25.0,
                                headers={"Referer": "https://quote.eastmoney.com/",
                                         "Accept": "*/*", "User-Agent": UA})
            if r.status_code == 200:
                bars = em_kline_parse(r.text)
                if bars:
                    return bars
        except Exception:  # noqa: BLE001
            pass
        # 空 / 失败 ⇒ 退避后换 host 重试
        await asyncio.sleep(min(1.5 * (2 ** attempt), 8.0))
    return []


async def fetch_sina_us(client: httpx.AsyncClient, sym: str, period: str) -> list[dict]:
    """新浪美股分钟（东财失败时的兜底）。"""
    typ = SINA_TYPES.get(period)
    if not typ:
        return []
    url = SINA_US_URL.format(sym=sym.upper(), typ=typ, cnt=1023)
    try:
        r = await client.get(url, params={"symbol": sym.upper(), "type": typ, "count": "1023"},
                            timeout=25.0, headers={"Referer": "https://finance.sina.com.cn",
                                                  "User-Agent": UA})
        txt = r.text
        i = txt.find("=(")
        j = txt.rfind(");")
        if i < 0 or j < 0:
            return []
        arr = json.loads(txt[i + 2:j])
        out = []
        for b in arr:
            try:
                dt = datetime.strptime(b["d"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
                out.append({
                    "t": int(dt.timestamp() * 1000),
                    "o": float(b["o"]), "c": float(b["c"]),
                    "h": float(b["h"]), "l": float(b["l"]),
                    "v": int(float(b.get("v") or 0)),
                    "a": float(b.get("a") or 0),
                })
            except Exception:  # noqa: BLE001
                continue
        return out
    except Exception:  # noqa: BLE001
        return []


# Yahoo —— **深度历史主力**（免费源里唯一能给 2 年的）
#
# ⚠️ 实测深度上限（2026-11-27 probe）：
#   interval=1h  → **2 年 / 3492 根** ✅✅✅（60d/3mo/6mo/1y/2y 都行，5y 不行）
#   interval=30m → 85 天 / 774 根
#   interval=15m → 85 天 / 1547 根
#   interval=5m  → 85 天 / 4637 根（range=60d）
#
# ⇒ 策略：**1h 拉 2 年**（⇒ 聚合成 4h 也有 2 年）
#   + 5m/15m/30m 拉 85 天（近期精细）
#   + 东财 / 新浪补 1 个月内的 5m

# Yahoo —— **深度历史主力**（免费源里唯一能给 2 年的）
YF_INTERVAL = {"1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "60m": "1h", "240m": "1h"}
# 各周期的最大 range（Yahoo 会拒绝超出的请求）
YF_RANGE = {"1m": "7d", "5m": "60d", "15m": "60d", "30m": "60d", "60m": "2y", "240m": "2y"}
YF_HOSTS = ["query1.finance.yahoo.com", "query2.finance.yahoo.com"]


def yahoo_symbol(market: str, src: str) -> str:
    """内部代码 → Yahoo 代码。

    HK `00700.HK` → `0700.HK`（**去掉前导零再补到 4 位**，`00700` 会 404）
    US `AAPL.US`  → `AAPL`
    """
    c = src.upper()
    if c.startswith("HK"):
        c = c[2:]
    elif c.startswith("US"):
        c = c[2:]
    c = c.split(".")[0]
    c = "".join(ch for ch in c if ch.isalnum())
    if not c:
        return ""
    if market == "HK":
        digits = c.lstrip("0") or "0"
        return digits.zfill(4) + ".HK"
    return c


async def fetch_yahoo(client: httpx.AsyncClient, symbol: str, period: str) -> list[dict]:
    """Yahoo Finance K 线（深度历史主力）。

    ⚠️ Yahoo 的 volume 是**区间成交量**；amount 用 `open × volume` 估算。
    """
    interval = YF_INTERVAL.get(period)
    if not interval:
        return []
    rng = YF_RANGE.get(period, "1mo")
    for attempt in range(2):
        host = YF_HOSTS[attempt % len(YF_HOSTS)]
        try:
            r = await client.get(f"https://{host}/v8/finance/chart/{symbol}",
                                params={"interval": interval, "range": rng,
                                        "includePrePost": "false"},
                                timeout=25.0, headers={"User-Agent": UA})
            if r.status_code != 200:
                continue
            j = json.loads(r.text)
            res = (j.get("chart") or {}).get("result") or []
            if not res:
                continue
            r0 = res[0]
            ts = r0.get("timestamp") or []
            q = ((r0.get("indicators") or {}).get("quote") or [{}])[0]
            opens = q.get("open") or []
            highs = q.get("high") or []
            lows = q.get("low") or []
            closes = q.get("close") or []
            vols = q.get("volume") or []
            out = []
            for i, t in enumerate(ts):
                try:
                    o = float(opens[i]); c = float(closes[i])
                    h = float(highs[i]); l = float(lows[i])
                    v = int(float(vols[i] or 0))
                    if o <= 0 or c <= 0:
                        continue
                    out.append({
                        "t": int(t) * 1000,
                        "o": o, "c": c,
                        "h": max(h, o, c),
                        "l": min(l, o, c) if l > 0 else min(o, c),
                        "v": v,
                        "a": round(o * v, 2),
                    })
                except Exception:  # noqa: BLE001
                    continue
            if out:
                return out
        except Exception:  # noqa: BLE001
            pass
        await asyncio.sleep(0.8)
    return []


def sanitize(b: dict) -> dict:
    o, h, l, c = b["o"], b["h"], b["l"], b["c"]
    if o <= 0:
        o = c
    if c <= 0:
        c = o
    h = max(h, o, c)
    l = min(l, o, c) if l > 0 else min(o, c)
    if l > h:
        l = min(o, c)
    b["o"], b["h"], b["l"], b["c"] = o, h, l, c
    return b


async def run(period: str, markets: list[str], concurrency: int, rate: float,
              limit: int | None, days: int, incremental: bool = False,
              gap_hours: int = 30):
    # ⚠️ 周期集合扩大（Yahoo 支持 1h/2y ⇒ 60m 与 240m 都能做）
    if period not in YF_INTERVAL:
        raise SystemExit(f"period must be one of {list(YF_INTERVAL)}")

    conn = await psycopg.AsyncConnection.connect(PG_URL, autocommit=True, row_factory=dict_row)
    mk = ",".join(f"'{m}'" for m in markets)
    async with conn.cursor() as cur:
        await cur.execute(
            f"SELECT src_symbol, market, code FROM md_symbol "
            f"WHERE market IN ({mk}) AND src_symbol IS NOT NULL "
            f"ORDER BY market, src_symbol"
        )
        rows = await cur.fetchall()
    await conn.close()

    items = [(r["src_symbol"], r["market"], r["code"]) for r in rows if r.get("src_symbol")]
    if limit:
        items = items[:limit]

    # ⚠️⚠️ **增量模式**：只补「落后」标的（PG 里最新 K 线比阈值旧）
    #   ⇒ 每日任务跑得极快（大部分标的昨天才补过 ⇒ 直接跳过）
    #   ⇒ 但周末/停牌期间落后的标的会被补上 ⇒ 历史自然一天天变深。
    if incremental:
        # ⚠️ psycopg3 的 `AsyncConnection.connect()` 是**协程**（不是异步上下文管理器）
        #   ⇒ 必须 `await` 之后手动 `close()`，不能用 `async with`。
        c2 = await psycopg.AsyncConnection.connect(PG_URL, autocommit=True, row_factory=dict_row)
        try:
            async with c2.cursor() as cur:
                await cur.execute(
                    "SELECT code, max(ts) mx FROM md_kline WHERE period = %s GROUP BY code",
                    (period,),
                )
                last = {r["code"]: r["mx"] for r in await cur.fetchall()}
        finally:
            await c2.close()
        cutoff = datetime.now(timezone.utc) - timedelta(hours=gap_hours)
        before = len(items)
        items = [it for it in items
                 if last.get(it[2]) is None or last[it[2]] < cutoff]
        log.info("incremental %s: %d/%d symbols stale (>%dh gap)",
                 period, len(items), before, gap_hours)
        if not items:
            log.info("nothing to do (all up to date)")
            return

    klt = EM_KLT[period]
    log.info("backfill %s: %d symbols (%s), source=yahoo(60m/2y) + eastmoney(fallback)",
             period, len(items), ",".join(markets))

    # ⚠️⚠️ **令牌桶限速**（2026-11-28 修复）
    #   旧实现：`next_slot = max(next_slot, now) + interval` 写在 **sleep 之后**
    #   ⇒ 所有协程同时读到同一个 next_slot、同时 sleep、同时醒来
    #   ⇒ 15,263 个协程**同时**打 Yahoo ⇒ 全被 429 ⇒ 100% CPU 空转、0 进度。
    #   现在：**先占坑再睡**（读-改-写之间没有 await ⇒ 原子）。
    interval = 1.0 / max(rate, 0.1)
    next_slot = time.monotonic()

    import redis.asyncio as aioredis
    r = aioredis.from_url(REDIS_URL, encoding="utf-8", decode_responses=True)

    # ⚠️ COPY 需要**同步** psycopg 连接（psycopg3 的 copy 是同步 API）
    #   ⇒ 单独开一条同步连接，批量写入临时表
    sync_conn = psycopg.connect(PG_URL, autocommit=False)

    buf: list[tuple] = []
    buf_redis: list[tuple] = []
    flush_lock = asyncio.Lock()
    total_bars = 0
    done = 0
    empty = 0
    since_flush = 0
    t0 = time.time()

    # ⚠️ flush 阈值：COPY 快，但 **INSERT ... ON CONFLICT 到 hypertable**
    #   是重头（跨 ~100 个 chunk 做索引 upsert）⇒ 批量别太大
    FLUSH_BARS = 20_000
    FLUSH_SYMBOLS = 20
    # Redis 热层每标的只留最近 601 根 ⇒ 写 Redis 时每标的裁剪
    REDIS_KEEP = 601

    async def flush(force: bool = False):
        nonlocal since_flush
        if not buf:
            return
        if not force and len(buf) < FLUSH_BARS and since_flush < FLUSH_SYMBOLS:
            return
        async with flush_lock:
            if not buf:
                return
            batch = list(buf)
            batch_redis = list(buf_redis)
            buf.clear()
            buf_redis.clear()
            since_flush = 0
            # ⚠️⚠️ **必须用 COPY，不能用 executemany**！
            #   实测（2026-11-28）：executemany 40k 行要 **~40 秒**
            #   ⇒ 4300 万行根本跑不完。
            #   COPY 到临时表 + INSERT ... ON CONFLICT ⇒ 快 **20~50 倍**。
            # ⚠️ 临时表是**会话级**的 ⇒ COPY 与 INSERT 必须在**同一条连接**里做。
            # ⚠️⚠️ **同步 COPY/INSERT 会阻塞事件循环**（实测卡住整个进程、0 进度）
            #   ⇒ 放到线程里跑（flush_lock 保证同一时刻只有一个线程用 sync_conn）。
            def _pg_write(rows):
                with sync_conn.cursor() as sc:
                    sc.execute("CREATE TEMP TABLE IF NOT EXISTS _bulk_kline ("
                               "ts_ms BIGINT, code TEXT, period TEXT, "
                               "o DOUBLE PRECISION, h DOUBLE PRECISION, l DOUBLE PRECISION, "
                               "c DOUBLE PRECISION, v BIGINT, a DOUBLE PRECISION) ON COMMIT DROP")
                    with sc.copy("COPY _bulk_kline (ts_ms, code, period, o, h, l, c, v, a) "
                                 "FROM STDIN") as cp:
                        for row in rows:
                            cp.write_row(row)
                    sc.execute(
                        """
                        INSERT INTO md_kline (ts, code, period, o, h, l, c, v, a)
                        SELECT to_timestamp(ts_ms / 1000.0), code, period,
                               o, h, l, c, v, a
                        FROM _bulk_kline
                        ON CONFLICT (code, period, ts) DO UPDATE SET
                            o = EXCLUDED.o, h = EXCLUDED.h, l = EXCLUDED.l,
                            c = EXCLUDED.c, v = EXCLUDED.v, a = EXCLUDED.a
                        """
                    )
                sync_conn.commit()

            await asyncio.to_thread(_pg_write, batch)
            # ⚠️ Redis 热层：每标的只保留最近 REDIS_KEEP 根
            per_sym: dict[tuple, list[tuple]] = {}
            for row in batch_redis:
                per_sym.setdefault((row[0], row[1]), []).append(row)
            pipe = r.pipeline(transaction=False)
            nredis = 0
            for (code, per), rows in per_sym.items():
                rows.sort(key=lambda x: x[2])
                for _, _, ts, o, h, lo, c, v, a in rows[-REDIS_KEEP:]:
                    zkey = f"md:k:{per}:{code}"
                    hkey = f"md:kh:{per}:{code}"
                    payload = json.dumps([o, h, lo, c, v, a], separators=(",", ":"))
                    pipe.zadd(zkey, {str(int(ts)): int(ts)})
                    pipe.hset(hkey, str(int(ts)), payload)
                    nredis += 1
                pipe.zremrangebyrank(f"md:k:{per}:{code}", 0, -REDIS_KEEP)
            await pipe.execute()
            log.info("flushed %d bars (redis %d) total=%d", len(batch), nredis, total_bars)

    async with httpx.AsyncClient(
        headers={"User-Agent": UA},
        limits=httpx.Limits(max_connections=concurrency, max_keepalive_connections=concurrency),
        timeout=httpx.Timeout(25.0, connect=10.0),
        # ⚠️⚠️ **必须** follow_redirects=True！
        #   Yahoo 对无 cookie 的请求会先回 **302 + Set-Cookie**，
        #   不跟随时 httpx 拿到的是 **429**（实测：follow=False ⇒ 429，
        #   follow=True ⇒ 200 + 3492 根）⇒ 整批拉不到任何数据。
        follow_redirects=True,
    ) as client:
        async def worker(idx: int, src: str, market: str, code: str):
            nonlocal total_bars, done, empty, next_slot, since_flush
            ysym = yahoo_symbol(market, src)
            secid = em_secid(market, src)
            if not ysym and not secid:
                return

            async def throttle():
                """全局限速（令牌桶，所有源共用）。

                ⚠️⚠️ **必须先占坑再睡**（2026-11-28 修复）：
                   旧实现把 `next_slot = ... + interval` 写在 **sleep 之后**
                   ⇒ 所有协程读到同一个 next_slot ⇒ 同时睡 ⇒ 同时醒
                   ⇒ 15,263 个协程一起打 Yahoo ⇒ 全 429 ⇒ **100% CPU、0 进度**。
                   现在：**先**把 next_slot 往后推（读-改-写之间无 await ⇒ 原子），
                   **再**睡到自己的坑位。
                """
                nonlocal next_slot
                now = time.monotonic()
                my_slot = next_slot
                next_slot = max(next_slot, now) + interval
                wait = my_slot - now
                if wait > 0:
                    await asyncio.sleep(wait)

            # ⚠️⚠️ **源优先级**（按周期不同，见文件头实测表）：
            #   - 60m / 240m：**Yahoo 1h/2y** 是唯一能给 2 年的 ⇒ 主力
            #   - 5m / 15m / 30m：**Yahoo 60d**（85 天）比东财（30 天）深 ⇒ 主力
            #   - 东财只在 Yahoo 拿不到时补（东财覆盖 Yahoo 没有的小盘股）
            #   - 新浪（美股）最后兜底
            bars: list[dict] = []
            if period in ("60m", "240m"):
                await throttle()
                bars = await fetch_yahoo(client, ysym, period)
                if not bars and secid:
                    await throttle()
                    bars = await fetch_em(client, secid, EM_KLT.get(period, "5"), idx)
            else:
                await throttle()
                bars = await fetch_yahoo(client, ysym, period)
                if not bars and secid:
                    await throttle()
                    bars = await fetch_em(client, secid, klt, idx)
                if not bars and market == "US":
                    bare = "".join(ch for ch in src.upper() if ch.isalnum())
                    if bare.startswith("US"):
                        bare = bare[2:]
                    await throttle()
                    bars = await fetch_sina_us(client, bare, period)

            if not bars:
                empty += 1
            else:
                for b in bars:
                    b = sanitize(b)
                    buf.append((b["t"], code, period, b["o"], b["h"], b["l"], b["c"], b["v"], b["a"]))
                    buf_redis.append((code, period, b["t"] // 1000, b["o"], b["h"], b["l"], b["c"], b["v"], b["a"]))
                    total_bars += 1
                since_flush += 1
                # ⚠️ 攒够阈值再落库（60m/240m 单标的有 ~3400 根，
                #   每个标的都 flush 会把 PG 打成 15000+ 次小事务）
                await flush()
            done += 1
            if done % 50 == 0:
                el = max(time.time() - t0, 0.001)
                log.info("progress: %d/%d, %d bars, %d empty, %.1f sym/s, eta %.1f min",
                         done, len(items), total_bars, empty, done / el,
                         (len(items) - done) / max(done / el, 0.001) / 60)
        # ⚠️⚠️ **必须有界的工作池**（2026-11-28 修复）
        #   旧实现 `asyncio.gather(*[worker(...) for ...])` 会**一次性创建 15,263 个协程**
        #   ⇒ 全部同时进入 throttle ⇒ 惊群 + 429 + 内存暴涨。
        #   现在：固定 `concurrency` 个 worker 从队列里取任务。
        q: asyncio.Queue = asyncio.Queue()
        for i, (s, m, c) in enumerate(items):
            q.put_nowait((i, s, m, c))

        async def pool_worker():
            while True:
                try:
                    i, s, m, c = q.get_nowait()
                except asyncio.QueueEmpty:
                    return
                try:
                    await worker(i, s, m, c)
                except Exception as e:  # noqa: BLE001
                    log.warning("worker failed %s: %s", c, e)
                finally:
                    q.task_done()

        await asyncio.gather(*[pool_worker() for _ in range(concurrency)])

    await flush(force=True)
    log.info("DONE: %d symbols, %d bars, %d empty", done, total_bars, empty)
    sync_conn.close()
    await r.aclose()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--period", default="5m",
                    choices=["1m", "5m", "15m", "30m", "60m", "240m"])
    ap.add_argument("--markets", default="HK,US")
    ap.add_argument("--concurrency", type=int, default=8)
    # ⚠️ 速率实测（2026-11-27）：
    #   Yahoo  → **9~10 req/s 稳定 200**（55/56 成功）⇒ 可以快
    #   东财   → 机房 IP 限流严重（首次成功率仅 10%）⇒ 只做兜底时慢一点无所谓
    ap.add_argument("--rate", type=float, default=6.0)
    ap.add_argument("--limit", type=int, default=None)
    ap.add_argument("--days", type=int, default=730)
    # ⚠️⚠️ **增量模式**（每日任务用）
    #   只处理「PG 里最新 K 线落后 gap_hours 以上」的标的 ⇒ 跑得极快、不重复拉。
    #   作用：① 补周末/停牌缺口 ② 让 1m(7天上限) / 5m(85天上限) 一天天变深。
    ap.add_argument("--incremental", action="store_true",
                    help="only refresh symbols whose newest bar is older than --gap-hours")
    ap.add_argument("--gap-hours", type=int, default=30,
                    help="stale threshold in hours (default 30)")
    args = ap.parse_args()
    mk = [m.strip().upper() for m in args.markets.split(",") if m.strip()]
    asyncio.run(run(args.period, mk, args.concurrency, args.rate, args.limit,
                    args.days, incremental=args.incremental,
                    gap_hours=args.gap_hours))


if __name__ == "__main__":
    main()
