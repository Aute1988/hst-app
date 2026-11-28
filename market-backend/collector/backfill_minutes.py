"""
分钟 K 线回填 —— **批量版**（2026-11-27）。

## 为什么改成批量

初版用单标的 `/v1/klines` + `end_time` 往前翻页，速度约 1~2 秒/页。
实测发现 **`/v1/klines/batch` 对分钟周期同样有效**（probe 见下）：

| 端点 | 每次请求标的数 | 实测速度 |
|---|---|---|
| `/v1/klines`（单标的） | 1 | ~0.9 sym/s |
| `/v1/klines/batch` | **100** | **~24 sym/s（单请求）/ ~70 sym/s（并发）** |

⇒ 快约 **100 倍**。

## 实测结论（probe 记录）

1. 分钟周期 batch 有效：`period=15m/30m/60m` 均返回 200 + 完整数据。
2. batch **支持 `end_time`** ⇒ 可以往前翻页（`end_time` 必须是**毫秒**）。
3. 单次最多 **992** 根（`count=996` 实际给 992）。
4. 历史下限 **2025-09-12 00:00:00 UTC**（再往前返回空 / syms=0）。
5. `240m` / `4h` / `1h` **数据源不支持** ⇒ 4 小时线由 1h(`60m`) 聚合（见 `writer.get_kline_240m`）。

## 数据源支持的周期（SDK `Period` 类型）

`1m` `5m` `10m` `15m` `30m` `60m` `1d` `1w` `1M` `1Q` `1Y`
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
from symbol_map import src_to_back  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("bf_min")

# ⚠️ httpx 默认把**每个请求的完整 URL** 打进 INFO 日志
#   ⇒ 20k 个标的会刷爆日志（每个 URL 几百字符）
#   ⇒ 降到 WARNING
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)

API_KEY = os.getenv("TICKFLOW_API_KEY", "")
BASE_URL = os.getenv("TICKFLOW_BASE_URL", "https://api.tickflow.org")
PG_URL = os.getenv("PG_URL", "postgresql://md:md@postgres:5432/market")
REDIS_URL = os.getenv("REDIS_URL", "redis://redis:6379/0")

# 数据源的历史下限（实测）—— 再往前拉返回空
HISTORY_FLOOR_MS = 1757635200000   # 2025-09-12 00:00:00 UTC

# 每周期每根的毫秒数（用于分段推进 end_time）
PERIOD_MS = {
    "1m": 60_000,
    "5m": 300_000,
    "10m": 600_000,
    "15m": 900_000,
    "30m": 1_800_000,
    "60m": 3_600_000,
}

MAX_PER_CALL = 992
BATCH_SIZE = 100          # 数据源 batch 上限
FLUSH_BARS = 20_000


class RateLimiter:
    """令牌桶 —— 数据源限流很凶。

    ⚠️ 额外带一个**全局冷却**：任何一次 403/429 会让**所有** worker 一起停下，
       避免「每个 worker 各自退避」⇒ 大家一起重试 ⇒ 继续被挡。
    """

    def __init__(self, rate: float):
        self.rate = rate
        self._tokens = float(rate)
        self._last = time.monotonic()
        self._lock = asyncio.Lock()
        # 全局冷却截止时间（monotonic）
        self._cooldown_until = 0.0

    def penalize(self, seconds: float) -> None:
        """记录一次限流 ⇒ 全局冷却。"""
        self._cooldown_until = max(self._cooldown_until,
                                   time.monotonic() + seconds)

    async def acquire(self):
        while True:
            async with self._lock:
                now = time.monotonic()
                # ⭐ 先看全局冷却
                if now < self._cooldown_until:
                    wait_cd = self._cooldown_until - now
                else:
                    wait_cd = 0.0
                self._tokens = min(self.rate, self._tokens + (now - self._last) * self.rate)
                self._last = now
                if wait_cd <= 0.0 and self._tokens >= 1.0:
                    self._tokens -= 1.0
                    return
                wait = wait_cd if wait_cd > 0 else (1.0 - self._tokens) / self.rate
            await asyncio.sleep(min(wait, 30.0))


async def fetch_batch(
    client: httpx.AsyncClient,
    src_symbols: list[str],
    period: str,
    count: int,
    end_ms: int | None,
    limiter: RateLimiter,
    retries: int = 6,
) -> dict[str, list[dict]]:
    """一次拉一批（≤100 个标的）的分钟 K。

    返回 `{src_symbol: [{t,o,h,l,c,v,a}, ...]}`（按时间升序）。
    """
    if not src_symbols:
        return {}
    params: dict = {
        "symbols": ",".join(src_symbols),
        "period": period,
        "count": count,
    }
    if end_ms is not None:
        params["end_time"] = int(end_ms)

    for attempt in range(retries):
        await limiter.acquire()
        try:
            r = await client.get(
                f"{BASE_URL}/v1/klines/batch",
                params=params,
                timeout=httpx.Timeout(60.0, connect=10.0),
            )
            # ⚠️ 403 有两种，**必须区分**（实测 2026-11-27）：
            #   - `NO_KLINE_PERMISSION` → **无权限**（港股/美股分钟线）⇒ 不要重试，直接跳过
            #   - Cloudflare 挡的       → 限流 ⇒ 退避重试
            if r.status_code == 403:
                body = r.text[:200]
                if "NO_KLINE_PERMISSION" in body or "NO_INTRADAY" in body:
                    log.info("no kline permission for this batch, skipping")
                    return {}
                wait = min(2 ** (attempt + 1), 90)
                limiter.penalize(wait)
                log.warning("403 on batch(%d), global cooldown %ds",
                            len(src_symbols), wait)
                await asyncio.sleep(wait)
                continue
            if r.status_code in (429, 503):
                wait = min(2 ** (attempt + 1), 90)
                limiter.penalize(wait)
                log.warning("%s on batch(%d), global cooldown %ds",
                            r.status_code, len(src_symbols), wait)
                await asyncio.sleep(wait)
                continue
            if r.status_code != 200:
                log.warning("batch %d -> %s: %s", len(src_symbols),
                            r.status_code, r.text[:200])
                return {}
            data = r.json().get("data") or {}
            out: dict[str, list[dict]] = {}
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
                bars = []
                for i in range(len(ts)):
                    bars.append({
                        "t": int(ts[i]),
                        "o": float(o[i]) if i < len(o) else 0.0,
                        "h": float(h[i]) if i < len(h) else 0.0,
                        "l": float(lo[i]) if i < len(lo) else 0.0,
                        "c": float(c[i]) if i < len(c) else 0.0,
                        "v": int(v[i]) if i < len(v) else 0,
                        "a": float(a[i]) if i < len(a) else 0.0,
                    })
                out[src] = bars
            return out
        except Exception as e:  # noqa: BLE001
            log.debug("batch failed: %s", e)
            await asyncio.sleep(1 + attempt)
    return {}


def sanitize(b: dict) -> dict:
    """保证 OHLC 自洽。"""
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


async def run(period: str, days: int, concurrency: int, rate: float, limit: int | None):
    if period not in PERIOD_MS:
        raise SystemExit(f"period must be one of {list(PERIOD_MS)}")

    conn = await psycopg.AsyncConnection.connect(PG_URL, autocommit=True, row_factory=dict_row)
    async with conn.cursor() as cur:
        # ⚠️⚠️ **只回填 A 股** —— 实测（2026-11-27 probe）：
        #   数据源的**分钟 K 线权限只覆盖 A 股**：
        #     - CN (`600519.SH`) → 200 ✅
        #     - HK (`00700.HK`)  → 403 `NO_KLINE_PERMISSION`（无K线查询权限）
        #     - US (`AAPL.US`)  → 403 `NO_KLINE_PERMISSION`
        #     - intraday 端点   → 403 `NO_INTRADAY_PERMISSION`（无分时图权限）
        #   ⇒ 港股/美股的**日线**能拉（batch 1d = 200 ✅），但**分钟线不行**
        #   ⇒ 港美股分钟线只能靠采集器实时聚合（见 kline_builder）
        await cur.execute(
            "SELECT src_symbol FROM md_symbol "
            "WHERE market = 'CN' AND src_symbol IS NOT NULL "
            "ORDER BY src_symbol"
        )
        rows = await cur.fetchall()
    await conn.close()

    symbols = [r["src_symbol"] for r in rows if r.get("src_symbol")]
    if limit:
        symbols = symbols[:limit]

    step_ms = PERIOD_MS[period]
    now_ms = int(time.time() * 1000)
    floor_ms = max(HISTORY_FLOOR_MS, now_ms - days * 86400_000)

    log.info("backfill %s: %d symbols, %s ~ %s (%.0f days)",
             period, len(symbols),
             time.strftime("%Y-%m-%d", time.gmtime(floor_ms / 1000)),
             time.strftime("%Y-%m-%d", time.gmtime(now_ms / 1000)),
             (now_ms - floor_ms) / 86400_000)

    limiter = RateLimiter(rate)
    db = await psycopg.AsyncConnection.connect(PG_URL, autocommit=False, row_factory=dict_row)
    import redis.asyncio as aioredis
    r = aioredis.from_url(REDIS_URL, encoding="utf-8", decode_responses=True)

    total_bars = 0
    pages = 0
    done_chunks: list[int] = []
    t0 = time.time()
    buf: list[tuple] = []
    buf_redis: list[tuple] = []
    # ⚠️ flush 可能被多个 worker 并发调用 ⇒ 必须加锁（否则 PG 事务嵌套错乱）
    flush_lock = asyncio.Lock()

    async def flush():
        if not buf:
            return
        # ⚠️⚠️ `async with db.transaction():` **退出时已经 commit**
        #   ⇒ 后面**不能再** `await db.commit()`（否则 OutOfOrderTransactionNesting）
        async with flush_lock:
            if not buf:
                return
            batch = list(buf)
            batch_redis = list(buf_redis)
            buf.clear()
            buf_redis.clear()
            async with db.transaction():
                async with db.cursor() as cur:
                    await cur.executemany(
                        """
                        INSERT INTO md_kline (ts, code, period, o, h, l, c, v, a)
                        VALUES (to_timestamp(%s / 1000.0), %s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (code, period, ts) DO UPDATE SET
                            o = EXCLUDED.o, h = EXCLUDED.h, l = EXCLUDED.l,
                            c = EXCLUDED.c, v = EXCLUDED.v, a = EXCLUDED.a
                        """,
                        batch,
                    )
            pipe = r.pipeline(transaction=False)
            for code, per, ts, o, h, lo, c, v, a in batch_redis:
                # ⚠️ member 必须是**纯 ts 字符串**（ZSet 按 member 去重）
                zkey = f"md:k:{per}:{code}"
                hkey = f"md:kh:{per}:{code}"
                payload = json.dumps([o, h, lo, c, v, a], separators=(",", ":"))
                pipe.zadd(zkey, {str(int(ts)): int(ts)})
                pipe.hset(hkey, str(int(ts)), payload)
                pipe.zremrangebyrank(zkey, 0, -601)
            await pipe.execute()
            log.info("flushed %d bars (total %d)", len(batch), total_bars)

    # 按批分片
    chunks = [symbols[i:i + BATCH_SIZE] for i in range(0, len(symbols), BATCH_SIZE)]

    async with httpx.AsyncClient(
        headers={"x-api-key": API_KEY, "Accept": "application/json"},
        limits=httpx.Limits(max_connections=concurrency, max_keepalive_connections=concurrency),
        timeout=httpx.Timeout(60.0, connect=10.0),
    ) as client:

        async def do_chunk(chunk: list[str]):
            """把这一批标的的历史分段拉完（往前翻页）。

            ⚠️⚠️ **每页立即写库** —— 不能等整批翻完再写：
               一批 = 100 标的 × 22 页 × 992 根 ≈ **220 万根**，
               全攒在内存里会 OOM，而且中途崩溃就全丢。
            """
            nonlocal total_bars, pages
            cursor = now_ms
            for _ in range(60):          # 每批最多翻 60 页
                if cursor <= floor_ms:
                    break
                page = await fetch_batch(client, chunk, period, MAX_PER_CALL, cursor, limiter)
                pages += 1
                if not page:
                    break
                got_any = False
                for src, bars in page.items():
                    if not bars:
                        continue
                    got_any = True
                    code = src_to_back(src)
                    for b in bars:
                        b = sanitize(b)
                        buf.append((b["t"], code, period, b["o"], b["h"], b["l"], b["c"], b["v"], b["a"]))
                        buf_redis.append((code, period, b["t"] // 1000, b["o"], b["h"], b["l"], b["c"], b["v"], b["a"]))
                    total_bars += len(bars)
                # ⭐ 每页写一次（而不是等整个 chunk）
                await flush()
                if not got_any:
                    break
                # 往前推进：取这一页最老的时间戳
                oldest = min(b["t"] for bars in page.values() for b in bars)
                if oldest <= floor_ms:
                    break
                cursor = oldest - step_ms

        async def worker(chunk: list[str]):
            await do_chunk(chunk)
            done_chunks.append(1)
            if len(done_chunks) % 10 == 0:
                el = max(time.time() - t0, 0.001)
                cps = len(done_chunks) / el
                log.info("progress: %d/%d chunks, %d pages, %d bars, %.1f chunks/s, eta %.1f min",
                         len(done_chunks), len(chunks), pages, total_bars, cps,
                         (len(chunks) - len(done_chunks)) / max(cps, 0.001) / 60)

        await asyncio.gather(*[worker(c) for c in chunks])
        await flush()

    await db.close()
    await r.aclose()
    el = time.time() - t0
    log.info("DONE: %d symbols, %d pages, %d bars, %.1fs (%.1f sym/s)",
             len(symbols), pages, total_bars, el, len(symbols) / max(el, 0.001))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--period", default="15m", choices=list(PERIOD_MS))
    ap.add_argument("--days", type=int, default=730)
    # ⚠️ 限流实测（2026-11-27 probe）：
    #   conc=3 / rate=1.5 → 1.7 req/s ≈ 170 sym/s，但**服务器上会 429**
    #   conc=3 / rate=1.0 → 稳定无 429
    #   ⇒ 默认 conc=3 / rate=1.0
    ap.add_argument("--concurrency", type=int, default=3)
    ap.add_argument("--rate", type=float, default=1.0)
    ap.add_argument("--limit", type=int, default=None)
    args = ap.parse_args()
    asyncio.run(run(args.period, args.days, args.concurrency, args.rate, args.limit))


if __name__ == "__main__":
    main()
