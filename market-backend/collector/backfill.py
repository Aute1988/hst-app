"""
历史 K 线回填 —— 把 N 年的 K 线从数据源拉到本地库。

## 为什么需要

只靠实时 tick 聚合，K 线只能攒出「今天这一根」⇒ 页面 K 线图是空的。
⇒ 必须**回填历史**。

## 数据源

`GET /v1/klines?symbol=<src>&period=<p>&count=<n>`
⚠️ **只能单个 symbol**（批量会报 `missing field 'symbol'`）
⇒ 用 asyncio + httpx 并发拉。

⚠️ 实测：单标的 2000 根 ≈ **472ms**；20856 个标的并发 20 路 ≈ **10~20 分钟**。

## 用法

```bash
python backfill.py --years 2 --period 1d --concurrency 20
python backfill.py --years 2 --period 1m --concurrency 10   # 分钟线数据量大
```

## 写入

- **PG**（`md_kline`）—— 永久存储
- **Redis**（`md:k:{period}:{code}`）—— 热层，API 直接读
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import os
import sys
import time

import httpx
import psycopg
from psycopg.rows import dict_row

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from symbol_map import back_to_src, src_to_back  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("backfill")

API_KEY = os.getenv("TICKFLOW_API_KEY", "")
BASE_URL = os.getenv("TICKFLOW_BASE_URL", "https://api.tickflow.org")
PG_URL = os.getenv("PG_URL", "postgresql://md:md@postgres:5432/market")
REDIS_URL = os.getenv("REDIS_URL", "redis://redis:6379/0")

# 周期 → 每年根数（用于估算 count）
PERIODS_PER_YEAR = {
    "1m": 250 * 240,
    "5m": 250 * 48,
    "15m": 250 * 16,
    "30m": 250 * 8,
    "60m": 250 * 4,
    "1d": 250,
    "1w": 52,
}


class RateLimiter:
    """令牌桶 —— 限制请求速率，避免触发数据源 429。

    ⚠️ **实测（2026-11-27）**：
      - 串行 3 秒/次 → 全 200
      - 串行 1 秒/次 → 全 200
      - 串行 0.5 秒/次 → 全 200
      - **并发 5 + rate 8 → 129 次 429**（令牌桶被瞬间打爆）

    ⇒ 数据源的限流是**突发令牌桶**，不是硬性 QPS。
       ⇒ 保守取 `rate = 2`（0.5 秒一个）最稳。
    """

    def __init__(self, rate: float):
        """`rate` = 每秒允许的请求数。"""
        self.rate = rate
        self._tokens = float(rate)
        self._last = time.monotonic()
        self._lock = asyncio.Lock()
        # 全局熔断：连续 429 时暂停所有请求
        self.paused_until = 0.0

    async def acquire(self):
        while True:
            # 全局熔断检查
            now = time.monotonic()
            if now < self.paused_until:
                await asyncio.sleep(min(self.paused_until - now, 30))
                continue

            async with self._lock:
                now = time.monotonic()
                self._tokens = min(self.rate, self._tokens + (now - self._last) * self.rate)
                self._last = now
                if self._tokens >= 1.0:
                    self._tokens -= 1.0
                    return
                deficit = 1.0 - self._tokens
                wait = deficit / self.rate
            await asyncio.sleep(wait)

    def trip(self, seconds: float):
        """熔断：所有请求暂停 `seconds` 秒。"""
        self.paused_until = max(self.paused_until, time.monotonic() + seconds)
        log.warning("rate limiter tripped, pause %.0fs", seconds)


async def fetch_klines_batch(
    client: httpx.AsyncClient,
    sem: asyncio.Semaphore,
    src_symbols: list[str],
    period: str,
    count: int,
    retries: int = 6,
) -> dict[str, list[tuple]]:
    """**批量**拉 K 线，返回 `{back_code: [(ts_ms, code, period, o,h,l,c,v,a), ...]}`。

    ## ⭐ 为什么用批量接口

    数据源有两个 K 线接口：

    | 接口 | 参数 | 实测速度 |
    |---|---|---|
    | `/v1/klines` | `symbol`（**单个**） | ~0.9 sym/s（受并发限制，20 并发直接 429） |
    | `/v1/klines/batch` | `symbols`（逗号分隔） | **~70 sym/s** |

    ⚠️ `/v1/klines` 传多个会报 `duplicate field 'symbol'`；
       `/v1/klines/batch` 不传 `symbols` 会报 `missing field 'symbols'`。

    ⇒ **必须用 batch**，否则 20844 个标的要跑 6.4 小时；用 batch 只要 ~5 分钟。
    """
    out: dict[str, list[tuple]] = {}
    if not src_symbols:
        return out

    params = {"symbols": ",".join(src_symbols), "period": period, "count": count}

    async with sem:
        for attempt in range(retries):
            try:
                r = await client.get(f"{BASE_URL}/v1/klines/batch", params=params,
                                     timeout=httpx.Timeout(60.0, connect=10.0))
                if r.status_code == 429:
                    wait = min(2 ** (attempt + 1), 60)
                    log.warning("429 on batch(%d), retry in %ds", len(src_symbols), wait)
                    await asyncio.sleep(wait)
                    continue
                if r.status_code != 200:
                    if attempt == retries - 1:
                        log.error("batch http %d", r.status_code)
                        return out
                    await asyncio.sleep(1 + attempt)
                    continue

                data = r.json().get("data") or {}
                for src, d in data.items():
                    ts = d.get("timestamp") or []
                    if not ts:
                        continue
                    o = d.get("open") or []
                    h = d.get("high") or []
                    lo = d.get("low") or []
                    c = d.get("close") or []
                    v = d.get("volume") or []
                    a = d.get("amount") or []
                    code = src_to_back(src)
                    rows = []
                    for i in range(len(ts)):
                        rows.append(
                            (
                                int(ts[i]),
                                code,
                                period,
                                float(o[i]) if i < len(o) else 0.0,
                                float(h[i]) if i < len(h) else 0.0,
                                float(lo[i]) if i < len(lo) else 0.0,
                                float(c[i]) if i < len(c) else 0.0,
                                int(v[i]) if i < len(v) else 0,
                                float(a[i]) if i < len(a) else 0.0,
                            )
                        )
                    out[code] = rows
                return out
            except Exception as e:  # noqa: BLE001
                if attempt == retries - 1:
                    log.error("batch failed: %s", e)
                    return out
                await asyncio.sleep(1 + attempt)
    return out


async def fetch_klines(
    client: httpx.AsyncClient,
    sem: asyncio.Semaphore,
    limiter: "RateLimiter",
    src_symbol: str,
    period: str,
    count: int,
    start_ms: int | None = None,
    retries: int = 6,
) -> list[tuple] | None:
    """拉单标的 K 线，返回 PG 行 `(ts_ms, code, period, o, h, l, c, v, a)`。

    ⚠️ **限流**：遇 `429` ⇒ 指数退避 + 触发全局熔断（暂停所有请求）。
    """
    code = src_to_back(src_symbol)
    params: dict = {"symbol": src_symbol, "period": period, "count": count}
    if start_ms:
        params["start_time"] = int(start_ms // 1000)

    async with sem:
        for attempt in range(retries):
            try:
                r = await client.get(f"{BASE_URL}/v1/klines", params=params,
                                     timeout=httpx.Timeout(30.0, connect=10.0))
                if r.status_code == 429:
                    wait = min(2 ** (attempt + 1), 60)
                    log.warning("429 on %s, retry in %ds", src_symbol, wait)
                    # ⚠️ 全局熔断 —— 大家一起退避，别再把配额打爆
                    limiter.trip(wait)
                    await asyncio.sleep(wait)
                    continue
                if r.status_code != 200:
                    if attempt == retries - 1:
                        return None
                    await asyncio.sleep(1 + attempt)
                    continue
                data = r.json().get("data") or {}
                ts = data.get("timestamp") or []
                if not ts:
                    return []
                o = data.get("open") or []
                h = data.get("high") or []
                lo = data.get("low") or []
                c = data.get("close") or []
                v = data.get("volume") or []
                a = data.get("amount") or []
                n = len(ts)
                return [
                    (
                        int(ts[i]),
                        code,
                        period,
                        float(o[i]) if i < len(o) else 0.0,
                        float(h[i]) if i < len(h) else 0.0,
                        float(lo[i]) if i < len(lo) else 0.0,
                        float(c[i]) if i < len(c) else 0.0,
                        int(v[i]) if i < len(v) else 0,
                        float(a[i]) if i < len(a) else 0.0,
                    )
                    for i in range(n)
                ]
            except Exception as e:  # noqa: BLE001
                if attempt == retries - 1:
                    log.debug("fetch %s failed: %s", src_symbol, e)
                    return None
                await asyncio.sleep(1 + attempt)
    return None


def sanitize(row: tuple) -> tuple:
    """保证 K 线自洽（h >= max(o,c) >= min(o,c) >= l）。"""
    ts, code, period, o, h, lo, c, v, a = row
    if o <= 0:
        o = c
    if c <= 0:
        c = o
    h = max(h, o, c)
    lo = min(lo, o, c) if lo > 0 else min(o, c)
    if lo > h:
        lo = min(o, c)
    return (ts, code, period, o, h, lo, c, v, a)


async def run(years: float, period: str, concurrency: int, limit: int | None,
              rate: float = 8.0):
    # 1) 取全部标的
    conn = await psycopg.AsyncConnection.connect(PG_URL, autocommit=True, row_factory=dict_row)
    async with conn.cursor() as cur:
        await cur.execute("SELECT src_symbol FROM md_symbol ORDER BY src_symbol")
        rows = await cur.fetchall()
    await conn.close()

    symbols = [r["src_symbol"] for r in rows if r.get("src_symbol")]
    if limit:
        symbols = symbols[:limit]
    log.info("backfilling %d symbols, period=%s, years=%s", len(symbols), period, years)

    count = int(PERIODS_PER_YEAR.get(period, 250) * years)
    count = min(count, 5000)   # 单次上限保护
    log.info("count per symbol = %d", count)

    # 2) 并发拉取 + 批量写
    sem = asyncio.Semaphore(concurrency)
    limiter = RateLimiter(rate)
    conn = await psycopg.AsyncConnection.connect(PG_URL, autocommit=False, row_factory=dict_row)
    import redis.asyncio as aioredis
    r = aioredis.from_url(REDIS_URL, encoding="utf-8", decode_responses=True)

    total_bars = 0
    done = 0
    failed = 0
    t0 = time.time()
    buf: list[tuple] = []
    buf_redis: list[tuple] = []

    async def worker(sym: str):
        """占位（实际用共享 client，见下方 run_one）。"""
        return None

    # 共享 client
    async with httpx.AsyncClient(
        headers={"x-api-key": API_KEY, "Accept": "application/json"},
        limits=httpx.Limits(max_connections=concurrency * 2, max_keepalive_connections=concurrency),
        timeout=httpx.Timeout(60.0, connect=10.0),
    ) as client:
        # ----------------------------------------------------------------
        # ⭐ **批量回填**（用 `/v1/klines/batch`）
        # ----------------------------------------------------------------
        BATCH = 60          # 每批标的数（实测 60~100 都快，URL 长度不能太长）

        async def run_batch(chunk: list[str]):
            """拉一批 → 写 PG + Redis。"""
            nonlocal total_bars, done, failed
            await limiter.acquire()
            got = await fetch_klines_batch(client, sem, chunk, period, count)
            ok = len(got)
            failed += len(chunk) - ok
            for rows in got.values():
                total_bars += len(rows)
                for row in rows:
                    buf.append(sanitize(row))
                    buf_redis.append((row[1], row[2], row[0] // 1000, row[3], row[4],
                                       row[5], row[6], row[7], row[8]))
            done += len(chunk)
            el = time.time() - t0
            log.info("progress %d/%d  bars=%d failed=%d  %.1f sym/s  eta=%.1fmin",
                     done, len(symbols), total_bars, failed, done / max(el, 0.001),
                     (len(symbols) - done) / max(done / max(el, 0.001), 0.001) / 60)

            # 写 PG
            if buf:
                async with conn.transaction():
                    async with conn.cursor() as cur:
                        await cur.executemany(
                            """
                            INSERT INTO md_kline (ts, code, period, o, h, l, c, v, a)
                            VALUES (to_timestamp(%s / 1000.0), %s, %s, %s, %s, %s, %s, %s, %s)
                            ON CONFLICT (code, period, ts) DO UPDATE SET
                                o = EXCLUDED.o, h = EXCLUDED.h, l = EXCLUDED.l,
                                c = EXCLUDED.c, v = EXCLUDED.v, a = EXCLUDED.a
                            """,
                            buf,
                        )
                await conn.commit()
                # 写 Redis
                pipe = r.pipeline(transaction=False)
                for code, per, ts, o, h, lo, c, v, a in buf_redis:
                    # ⚠️ member 必须是**纯 ts 字符串**（ZSet 按 member 去重）
                    zkey = f"md:k:{per}:{code}"
                    hkey = f"md:kh:{per}:{code}"
                    payload = json.dumps([o, h, lo, c, v, a], separators=(",", ":"))
                    pipe.zadd(zkey, {str(int(ts)): int(ts)})
                    pipe.hset(hkey, str(int(ts)), payload)
                    pipe.zremrangebyrank(zkey, 0, -601)
                await pipe.execute()
                log.info("flushed %d bars to PG + Redis", len(buf))
                buf.clear()
                buf_redis.clear()

        # 分批拉取（串行批次，避免 URL 过长 + 触发 429）
        for i in range(0, len(symbols), BATCH):
            chunk = symbols[i:i + BATCH]
            await run_batch(chunk)

    await conn.close()
    await r.aclose()
    log.info("DONE: %d symbols, %d bars, %d failed, %.1fs",
             len(symbols), total_bars, failed, time.time() - t0)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--years", type=float, default=2)
    ap.add_argument("--period", default="1d")
    ap.add_argument("--concurrency", type=int, default=3)
    ap.add_argument("--rate", type=float, default=4.0, help="每秒批次上限（防 429）")
    ap.add_argument("--limit", type=int, default=None)
    args = ap.parse_args()
    asyncio.run(run(args.years, args.period, args.concurrency, args.limit, args.rate))


if __name__ == "__main__":
    main()
