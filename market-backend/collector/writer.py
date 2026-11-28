"""
Redis 缓存层 + PostgreSQL 落库。

## Redis Key 设计

| Key | 类型 | 内容 | 用途 |
|---|---|---|---|
| `md:q:{code}` | String(JSON) | 最新快照 | `/market/quotes` |
| `md:k:{period}:{code}` | ZSet(score=ts) | K 线 | `/market/kline` |
| `md:d:{code}` | String(JSON) | 五档盘口 | `/market/order-book` |
| `md:universe:{mkt}` | Set | 该市场全量代码 | 全市场快照 |
| `md:search` | Hash | code→name | `/market/search` |
| `md:ch:quotes` | Pub/Sub | 行情推送 | WS 网关 |
| `md:ch:depth` | Pub/Sub | 盘口推送 | WS 网关 |

## ⚠️⚠️ 内存治理（2026-11-28 修复）

**问题**：Redis `maxmemory 4gb` + `allkeys-lru`，实测 `used_memory 4.00G`、
`evicted_keys: 223,317` ⇒ **`md:universe:*` 等关键 key 被 LRU 驱逐**
⇒ `GET /market/quotes`（不带 `codes`）返回**空数组**。

**根因**：回填把 **601 根 × 5 个周期 × 15,203 只**全塞进 Redis
（`md:kh:60m:hk00045` 有 2,531 个 field）⇒ 光热层就 ~4GB。

**解法**（本文件 + `main.py` 配合）：
1. **热层只留必要周期**：`HOT_PERIODS = {1m, 5m, 60m}`（`10m` / `15m` / `30m`
   由 `5m` / `60m` 实时聚合，不再单独存）⇒ 内存降 ~55%。
2. **每标的保留根数从 601 降到 301**（`HOT_KEEP`）⇒ 再降 ~50%。
3. **`md:universe:*` / `md:search` / `md:q:*` 都可能被驱逐** ⇒ 全部加 **PG 兜底**。

## 落库策略

- **采集端只写 Redis**（Pipeline 批量），保证行情更新不被 DB 拖慢
- **落库走独立队列**：采集端 `enqueue_pg()` 入队，worker 消费
- 只落**有变化**的 tick（`last` 变了才写）⇒ 减少 40~60% 写入量
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import time
import urllib.parse
from typing import Iterable

import redis.asyncio as aioredis

log = logging.getLogger("writer")

REDIS_URL = "redis://redis:6379/0"
PG_URL = os.getenv("PG_URL", "postgresql://md:md@postgres:5432/market")

# PG 冷层连接（API 侧懒加载）
_pg_pool = None

# ⚠️⚠️ **热层内存治理**（2026-11-28）
#   Redis `maxmemory 4gb` + `allkeys-lru` ⇒ 之前把 601 根 × 5 周期 × 15,203 只
#   全塞进 Redis ⇒ 4GB 爆掉 ⇒ 22 万 key 被驱逐（连 `md:universe:*` 都没了）
#   ⇒ `GET /market/quotes`（不带 codes）返回空数组。
#
#   ⇒ 现在：**只保留 3 个必要周期**（`10m`/`15m`/`30m` 由 `5m`/`60m` 聚合），
#     每标的**只留 301 根**（约 5 天 1 分钟线 / 1 个月 5 分钟线）。
HOT_PERIODS = {"1m", "5m", "60m"}
HOT_KEEP = 301


class RedisClient:
    """全局 Redis 客户端（单例）。"""

    def __init__(self, url: str = REDIS_URL):
        self._url = url
        self._r: aioredis.Redis | None = None
        self._lock = asyncio.Lock()

    async def get(self) -> aioredis.Redis:
        if self._r is None:
            async with self._lock:
                if self._r is None:
                    self._r = aioredis.from_url(
                        self._url,
                        encoding="utf-8",
                        decode_responses=True,
                        max_connections=64,
                    )
                    await self._r.ping()
                    log.info("redis connected: %s", self._url)
        return self._r

    async def close(self):
        if self._r is not None:
            await self._r.aclose()
            self._r = None


redis_client = RedisClient()


# --------------------------------------------------------------------------
# 写入
# --------------------------------------------------------------------------

async def write_quotes(batch: list[dict]) -> int:
    """批量写最新快照到 Redis。

    ⚠️ `md:search` 的 value 是 **JSON 字符串**（含 name / mkt / p / prev / d），
       不是裸 name —— `/market/search` 直接反序列化成 `ApiSearchItem`。
    """
    if not batch:
        return 0
    r = await redis_client.get()
    pipe = r.pipeline(transaction=False)
    for q in batch:
        pipe.set(
            f"md:q:{q['code']}",
            json.dumps(q, ensure_ascii=False, separators=(",", ":")),
        )
        if q.get("name"):
            pipe.hset(
                "md:search",
                q["code"],
                json.dumps(
                    {
                        "code": q["code"],
                        "name": q.get("name") or "",
                        "mkt": q.get("mkt") or "",
                        "p": q.get("p") or 0.0,
                        "prev": q.get("prev") or 0.0,
                        # ⚠️ `d` = **小数位数**（契约字段，老后端恒为 2）
                        "d": q.get("d") if isinstance(q.get("d"), int) and 0 <= q["d"] <= 6 else 2,
                    },
                    ensure_ascii=False,
                    separators=(",", ":"),
                ),
            )
    await pipe.execute()
    return len(batch)


async def publish_quotes(batch: list[dict]) -> int:
    """发布到 Pub/Sub，供 WS 网关扇出。"""
    if not batch:
        return 0
    r = await redis_client.get()
    pipe = r.pipeline(transaction=False)
    for q in batch:
        pipe.publish(
            "md:ch:quotes",
            json.dumps(q, ensure_ascii=False, separators=(",", ":")),
        )
    await pipe.execute()
    return len(batch)


async def publish_depth(depth: dict) -> int:
    r = await redis_client.get()
    await r.publish(
        "md:ch:depth",
        json.dumps(depth, ensure_ascii=False, separators=(",", ":")),
    )
    return 1


async def write_depth(depth: dict) -> int:
    """盘口写 Redis（TTL 10s —— 盘口数据过期即失效）。"""
    r = await redis_client.get()
    await r.set(
        f"md:d:{depth['code']}",
        json.dumps(depth, ensure_ascii=False, separators=(",", ":")),
        ex=10,
    )
    return 1


async def write_klines(rows: list[tuple]) -> int:
    """写 K 线到 Redis ZSet。

    `rows` = [(code, period, ts, o, h, l, c, v, a), ...]

    ⚠️⚠️ **member 必须是「纯 ts 字符串」**，不能是完整 JSON！
       ZSet 的唯一性是按 **member** 算的，不是 score。
       如果 member = `[ts,o,h,l,c,v,a]`，那么**同一根 K 线的每次更新**
       （实时采集 tick 累加 o/h/l/c/v）都会产生一个**新的 member**，
       但它们的 **score 相同** ⇒ ZSet 里堆积几百个同 ts 的僵尸 member
       ⇒ API 读出来时间戳重复、蜡烛图错乱。

       实测（2026-11-28）：`md:k:5m:gb_aapl` zcard=441，但只有 16 个唯一 ts。
       ⇒ 改为 member=`str(ts)`（score 也=ts），更新用 `zadd` 覆盖同 member。
       ⇒ 数据本体放 Redis **Hash**：`md:kh:{period}:{code}` field=ts → JSON。
    """
    if not rows:
        return 0
    r = await redis_client.get()
    pipe = r.pipeline(transaction=False)
    written = 0
    for code, period, ts, o, h, l, c, v, a in rows:
        # ⚠️⚠️ **只写热层周期**（2026-11-28 内存治理）
        #   `10m` / `15m` / `30m` 由 `5m` / `60m` 实时聚合（见 writer.aggregate_*）
        #   ⇒ 不再单独存 ⇒ Redis 内存降 ~55%，且不会把 `md:universe:*` 挤掉。
        if period not in HOT_PERIODS:
            continue
        zkey = f"md:k:{period}:{code}"
        hkey = f"md:kh:{period}:{code}"
        payload = json.dumps([o, h, l, c, int(v), a], separators=(",", ":"))
        pipe.zadd(zkey, {str(int(ts)): int(ts)})
        pipe.hset(hkey, str(int(ts)), payload)
        pipe.zremrangebyrank(zkey, 0, -(HOT_KEEP + 1))
        written += 1
    if not written:
        return 0
    await pipe.execute()
    return written


# --------------------------------------------------------------------------
# 读取（API 侧用）
# --------------------------------------------------------------------------

async def mget_quotes(codes: list[str]) -> list[dict]:
    """批量读最新快照（Pipeline，一次往返）。

    ⚠️⚠️ **Redis 兜底 → PG**（2026-11-28 内存治理）：
       Redis `allkeys-lru` 会把 `md:q:*` 挤掉（实测 22 万 key 被驱逐）
       ⇒ 读不到时**回落 PG**（`md_quote` 表存了最新快照）
       ⇒ 保证 `/market/quotes` 永远不会因为 Redis 驱逐而返回空。
    """
    if not codes:
        return []
    r = await redis_client.get()
    vals = await r.mget([f"md:q:{c}" for c in codes])
    out: list[dict] = []
    missing: list[str] = []
    for c, v in zip(codes, vals):
        if v:
            try:
                out.append(json.loads(v))
                continue
            except json.JSONDecodeError:
                pass
        missing.append(c)
    if missing:
        out.extend(await _pg_quotes(missing))
    return out


async def _pg_quotes(codes: list[str]) -> list[dict]:
    """从 PG 读最新快照（Redis 兜底）。

    ⚠️ 表是 `md_tick`（tick 明细）+ `md_symbol`（名称/市场）⇒ JOIN 取最新一条。
    """
    global _pg_pool
    if not codes:
        return []
    try:
        if _pg_pool is None:
            import psycopg
            from psycopg.rows import dict_row

            _pg_pool = await psycopg.AsyncConnection.connect(
                PG_URL, autocommit=True, row_factory=dict_row
            )
        async with _pg_pool.cursor() as cur:
            await cur.execute(
                """
                SELECT DISTINCT ON (t.code)
                       t.code, t.last AS p, t.prev, t.open, t.high, t.low,
                       t.volume, t.amount, t.ts AS t,
                       s.name, s.market AS mkt, s.exch
                FROM md_tick t
                LEFT JOIN md_symbol s ON s.code = t.code
                WHERE t.code = ANY(%s)
                ORDER BY t.code, t.ts DESC
                """,
                (codes,),
            )
            rows = await cur.fetchall()
        out = []
        for r in rows:
            p = float(r.get("p") or 0)
            prev = float(r.get("prev") or 0)
            out.append({
                "code": r["code"],
                "name": r.get("name") or "",
                "mkt": r.get("mkt") or "CN",
                "exch": r.get("exch"),
                "p": p,
                "prev": prev,
                "change": round((p - prev) / prev * 100, 2) if prev else 0.0,
                # ⚠️ `d` = **小数位数**（契约字段，老后端恒为 2），不是涨跌额
                "d": 2,
                "change_amount": round(p - prev, 4),
                "idx": False,
                "live": True,
                "open": r.get("open"),
                "high": r.get("high"),
                "low": r.get("low"),
                "volume": int(r.get("volume") or 0),
                "amount": float(r.get("amount") or 0),
                "avg": (float(r["amount"]) / r["volume"]) if r.get("volume") else None,
                # ⚠️ `t.ts` 是 `datetime` ⇒ 转 Unix 秒
                "t": int(r["t"].timestamp()) if r.get("t") else 0,
            })
        if out:
            log.info("quotes from PG fallback: %d/%d", len(out), len(codes))
        return out
    except Exception as e:  # noqa: BLE001
        log.warning("pg quote fallback failed: %s", e)
        return []


async def get_universe(market: str | None = None) -> list[str]:
    """取某市场全量代码。

    ⚠️⚠️ **Redis → PG 兜底**（2026-11-28 内存治理）：
       `md:universe:*` 曾被 `allkeys-lru` 驱逐 ⇒ 返回空数组
       ⇒ `/market/quotes`（不带 codes）返回空。
       ⇒ 现在 Redis 拿不到就**从 PG 的 `md_symbol` 读**。
    """
    r = await redis_client.get()
    out: list[str] = []
    if market:
        out = sorted(await r.smembers(f"md:universe:{market}"))
    else:
        keys = await r.keys("md:universe:*")
        for k in keys:
            out.extend(await r.smembers(k))
        out = sorted(set(out))
    if out:
        return out
    # ⚠️ Redis 空（或被驱逐）⇒ PG 兜底
    return await _pg_universe(market)


async def _pg_universe(market: str | None = None) -> list[str]:
    """从 PG `md_symbol` 读全量代码（Redis 兜底）。"""
    global _pg_pool
    try:
        if _pg_pool is None:
            import psycopg
            from psycopg.rows import dict_row

            _pg_pool = await psycopg.AsyncConnection.connect(
                PG_URL, autocommit=True, row_factory=dict_row
            )
        async with _pg_pool.cursor() as cur:
            if market:
                await cur.execute(
                    "SELECT code FROM md_symbol WHERE market = %s ORDER BY code",
                    (market.upper(),),
                )
            else:
                await cur.execute("SELECT code FROM md_symbol ORDER BY code")
            rows = await cur.fetchall()
        codes = [r["code"] for r in rows if r.get("code")]
        log.info("universe from PG fallback: %d codes", len(codes))
        return codes
    except Exception as e:  # noqa: BLE001
        log.warning("pg universe fallback failed: %s", e)
        return []


async def set_universe(market: str, codes: Iterable[str]) -> int:
    """覆盖某市场的代码集合。"""
    r = await redis_client.get()
    codes = list(codes)
    pipe = r.pipeline(transaction=False)
    pipe.delete(f"md:universe:{market}")
    if codes:
        pipe.sadd(f"md:universe:{market}", *codes)
    await pipe.execute()
    return len(codes)


async def get_kline(code: str, period: str, limit: int) -> list[dict]:
    """读 K 线（Redis ZSet score=ts + Hash md:kh 存 bar 本体）。

    ⚠️ 兼容**旧格式**（member = 完整 JSON `[ts,o,h,l,c,v,a]`）：
       旧格式下同一 ts 会有多个 member（每次更新一个新 member），
       ⇒ 这里按 ts 去重，保留**最后一条**（分数/字典序最大）。
    """
    r = await redis_client.get()
    zkey = f"md:k:{period}:{code}"
    hkey = f"md:kh:{period}:{code}"
    raw = await r.zrange(zkey, -limit, -1, withscores=True)
    if not raw:
        return []
    # 取 Hash 里的 bar 本体（一次性 hmget，比逐条 hget 少往返）
    members = [m for m, _ in raw]
    payloads = await r.hmget(hkey, members)

    seen: dict[int, dict] = {}
    for (member, _score), payload in zip(raw, payloads):
        ts = None
        bar = None
        if payload:
            try:
                o, h, l, c, v, a = json.loads(payload)
                ts = int(member)
                bar = {"t": ts, "o": o, "h": h, "l": l, "c": c, "v": int(v)}
            except (json.JSONDecodeError, ValueError, TypeError):
                bar = None
        if bar is None:
            # 旧格式：member 本身是完整 JSON
            try:
                j = json.loads(member)
                ts = int(j[0])
                bar = {"t": ts, "o": j[1], "h": j[2], "l": j[3], "c": j[4], "v": int(j[5])}
            except (json.JSONDecodeError, ValueError, TypeError, IndexError):
                continue
        seen[ts] = bar
    out = [seen[k] for k in sorted(seen)]
    if limit > 0:
        out = out[-limit:]
    return out


async def get_kline_pg(code: str, period: str, limit: int) -> list[dict]:
    """读 K 线（PostgreSQL —— 冷层，历史回填的数据在这里）。"""
    global _pg_pool
    if _pg_pool is None:
        import psycopg
        from psycopg.rows import dict_row

        _pg_pool = await psycopg.AsyncConnection.connect(
            PG_URL, autocommit=True, row_factory=dict_row
        )
    try:
        async with _pg_pool.cursor() as cur:
            await cur.execute(
                """
                SELECT ts, o, h, l, c, v FROM md_kline
                WHERE code = %s AND period = %s
                ORDER BY ts DESC LIMIT %s
                """,
                (code, period, limit),
            )
            rows = await cur.fetchall()
        return [
            {
                "t": int(r["ts"].timestamp()),
                "o": r["o"], "h": r["h"], "l": r["l"], "c": r["c"], "v": int(r["v"] or 0),
            }
            for r in reversed(rows)
        ]
    except Exception as e:  # noqa: BLE001
        log.debug("get_kline_pg failed: %s", e)
        return []


# --------------------------------------------------------------------------
# 4-hour (240m) bars — derived from 1h bars
# --------------------------------------------------------------------------
#
# ⚠️ The upstream data source has **no** native 4h period (probe 2026-11-27:
#   `240m` / `4h` are both rejected).
#   ⇒ We aggregate 1h bars into 4h buckets.
#
# Buckets are aligned to UTC 4h boundaries (00:00 / 04:00 / 08:00 / 12:00 /
# 16:00 / 20:00) — matches `kline_builder.bucket_ts` UTC alignment so the
# live-collector path and the backfilled path produce identical timestamps.

_FOUR_H = 4 * 3600


def _aggregate_4h(bars: list[dict]) -> list[dict]:
    """Aggregate 1h bars into 4h bars. Input must be time-ascending."""
    if not bars:
        return []
    out: list[dict] = []
    cur: dict | None = None
    cur_bucket = -1
    for b in bars:
        ts = int(b["t"])
        bucket = (ts // _FOUR_H) * _FOUR_H
        if cur is None or bucket != cur_bucket:
            if cur is not None:
                out.append(cur)
            cur = {
                "t": bucket,
                "o": b["o"],
                "h": b["h"],
                "l": b["l"],
                "c": b["c"],
                "v": int(b.get("v") or 0),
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


async def get_kline_240m(code: str, limit: int) -> list[dict]:
    """4h K-line derived from 1h bars (Redis hot layer + PG cold layer)."""
    # Need `limit` 4h bars => ~4x more 1h bars
    need = limit * 4 + 8
    bars = await get_kline(code, "60m", need)
    pg_bars = await get_kline_pg(code, "60m", need)
    if pg_bars:
        # ⚠️ Redis 只存最近 601 根 ⇒ 必须与 PG **合并**才有深历史
        #   （同一 ts 以 Redis 为准：热层更新更实时）
        merged: dict[int, dict] = {int(b["t"]): b for b in pg_bars if b.get("t")}
        for b in bars:
            if b.get("t") is not None:
                merged[int(b["t"])] = b
        bars = [merged[k] for k in sorted(merged)][-need:]
    agg = _aggregate_4h(bars)
    if len(agg) < min(limit, 10):
        # ⚠️ 港股 / 美股：如果 60m 没回填（只有 5m）⇒ 退回 5m 直接聚合到 4h
        agg5 = await get_kline_derived(code, "240m", limit)
        if len(agg5) > len(agg):
            agg = agg5
    return agg[-limit:] if limit > 0 else agg


# --------------------------------------------------------------------------
# 通用周期聚合（港股 / 美股）
# --------------------------------------------------------------------------
#
# ⚠️ 背景（2026-11-27 probe）：
#   - 数据源的**分钟 K 权限只覆盖 A 股** ⇒ 港美股分钟线走东方财富
#   - 东方财富**只有 5m 级别有足够深度**（5m ≈ 1450 根；1m ≈ 330 根；
#     15m ≈ 484 根；30m ≈ 242 根；60m ≈ 132 根 ⇒ 只覆盖 1 个月）
#   ⇒ **以 5m 为基准**，向上聚合出 15m / 30m / 60m / 240m
#
# 对齐规则：与 `kline_builder.bucket_ts` 一致 —— **UTC 对齐**
#   （15m → :00/:15/:30/:45，30m → :00/:30，60m → 整点，240m → 0/4/8/12/16/20 点）
#   ⇒ 回填路径与实时采集路径产出的时间戳完全一致，不会出现"两套数据"

_AGG_PERIODS = {
    "15m": 900,
    "30m": 1800,
    "60m": 3600,
    "240m": 14400,
}


def aggregate_bars(bars: list[dict], period_seconds: int) -> list[dict]:
    """把任意周期的小周期 K 线聚合成目标周期（UTC 对齐）。

    输入必须**时间升序**。返回也是时间升序。
    """
    if not bars:
        return []
    out: list[dict] = []
    cur: dict | None = None
    cur_bucket = -1
    for b in bars:
        ts = int(b["t"])
        bucket = (ts // period_seconds) * period_seconds
        if cur is None or bucket != cur_bucket:
            if cur is not None:
                out.append(cur)
            cur = {
                "t": bucket,
                "o": b["o"],
                "h": b["h"],
                "l": b["l"],
                "c": b["c"],
                "v": int(b.get("v") or 0),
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


async def get_kline_derived(code: str, period: str, limit: int) -> list[dict]:
    """从 5m 聚合出 15m / 30m / 60m / 240m（当原生周期没有数据时）。

    ⚠️ 优先用**原生周期**的数据；只有原生不够时才退回 5m 聚合。
    """
    secs = _AGG_PERIODS.get(period)
    if not secs:
        return []
    # 需要多少根 5m 才能凑出 `limit` 根目标周期
    need = limit * (secs // 300) + 16
    bars = await get_kline(code, "5m", need)
    pg = await get_kline_pg(code, "5m", need)
    if pg:
        # ⚠️ Redis 只存最近 601 根 ⇒ 与 PG 合并才有深历史（ts 重复以 Redis 为准）
        merged: dict[int, dict] = {int(b["t"]): b for b in pg if b.get("t") is not None}
        for b in bars:
            if b.get("t") is not None:
                merged[int(b["t"])] = b
        bars = [merged[k] for k in sorted(merged)][-need:]
    if not bars:
        return []
    agg = aggregate_bars(bars, secs)
    return agg[-limit:] if limit > 0 else agg


async def get_search_index() -> dict:
    r = await redis_client.get()
    return await r.hgetall("md:search")


async def get_symbol_meta() -> list[dict]:
    r = await redis_client.get()
    cached = await r.get("md:symbols:json")
    if cached:
        try:
            return json.loads(cached)
        except json.JSONDecodeError:
            pass
    return []


async def cache_symbol_meta(rows: list[dict]) -> None:
    r = await redis_client.get()
    await r.set(
        "md:symbols:json",
        json.dumps(rows, ensure_ascii=False, separators=(",", ":")),
        ex=300,
    )


async def mget_indices(codes: list[str] | None = None) -> list[dict]:
    """读指数快照（Redis `md:idx:{code}`）。

    ⚠️ 指数由**独立爬虫**写入（数据源没有 US/HK 指数行情）。
    """
    r = await redis_client.get()
    if codes:
        keys = [f"md:idx:{c}" for c in codes]
    else:
        keys = [k async for k in r.scan_iter(match="md:idx:*")]
    if not keys:
        return []
    vals = await r.mget(keys)
    out: list[dict] = []
    for v in vals:
        if not v:
            continue
        try:
            out.append(json.loads(v))
        except json.JSONDecodeError:
            continue
    return out


async def get_order_book(code: str) -> dict:
    """读五档盘口（Redis `md:d:{code}`，TTL 10s）。"""
    r = await redis_client.get()
    raw = await r.get(f"md:d:{code}")
    if not raw:
        return {"bids": [], "asks": []}
    try:
        d = json.loads(raw)
    except json.JSONDecodeError:
        return {"bids": [], "asks": []}
    return {"bids": d.get("bids") or [], "asks": d.get("asks") or []}


async def search(keyword: str, market: str | None, limit: int) -> list[dict]:
    """搜索（Redis Hash `md:search` + `md:q:{code}`）。

    ⚠️ `md:search` 的 value 可能是两种形态（历史遗留）：
       - JSON 字符串（含 name / mkt / p / prev / d）—— 新写入
       - 裸 name 字符串 —— 旧数据
       ⇒ 两种都要能解析。

    ⚠️ 价格字段从 `md:q:{code}` 取（权威快照）。
    """
    kw = (keyword or "").strip()
    if not kw:
        return []
    r = await redis_client.get()
    index = await r.hgetall("md:search")
    low = kw.lower()

    # 1) 命中候选（代码前缀 或 名称包含）
    picked: list[tuple[str, str]] = []   # (code, name)
    for code, raw in index.items():
        name = raw
        try:
            obj = json.loads(raw)
            if isinstance(obj, dict):
                name = obj.get("name") or ""
        except (json.JSONDecodeError, TypeError):
            obj = None
        if market and isinstance(obj, dict) and obj.get("mkt") != market:
            continue
        if not (code.lower().startswith(low) or low in (name or "").lower()):
            continue
        picked.append((code, name))
        if len(picked) >= limit:
            break

    if not picked:
        return []

    # 2) 取价格快照
    snaps = await r.mget([f"md:q:{c}" for c, _ in picked])
    out: list[dict] = []
    for (code, name), snap in zip(picked, snaps):
        # ⚠️ `d` = **小数位数**（契约字段，老后端恒为 2）
        item: dict = {
            "code": code,
            "name": name,
            "mkt": "",
            "p": 0.0,
            "prev": 0.0,
            "d": 2,
        }
        if snap:
            try:
                s = json.loads(snap)
                item["name"] = s.get("name") or name
                item["mkt"] = s.get("mkt") or ""
                item["p"] = s.get("p") or 0.0
                item["prev"] = s.get("prev") or 0.0
                # ⚠️ Redis 里存的是**旧版**快照（`d` 是涨跌额）⇒ 必须夹紧
                d = s.get("d")
                if isinstance(d, int) and 0 <= d <= 6:
                    item["d"] = d
            except json.JSONDecodeError:
                pass
        out.append(item)
    return out


# --------------------------------------------------------------------------
# ⭐ **派生分析**（2026-11-28）—— 从自建库算「涨跌分布 / 排行榜 / 资金流」
# --------------------------------------------------------------------------

async def _pg_conn():
    """拿 PG 连接（懒加载）。"""
    global _pg_pool
    if _pg_pool is None:
        import psycopg
        from psycopg.rows import dict_row

        _pg_pool = await psycopg.AsyncConnection.connect(
            PG_URL, autocommit=True, row_factory=dict_row
        )
    return _pg_pool


def _import_sectors():
    """⚠️ **兼容两种包路径**（2026-11-28）

    - **collector 容器**：WORKDIR=`/app`，`sectors.py` 在 `/app/sectors.py`
      ⇒ `from sectors import ...` 成立
    - **api 容器**：`PYTHONPATH=/app:/`，collector 装在 `/collector/`
      ⇒ `from collector.sectors import ...` 成立，`from sectors import ...` **不成立**
    """
    try:
        from collector import sectors as _s
        return _s
    except ImportError:
        import sectors as _s  # type: ignore[no-redef]
        return _s


def _import_symbol_map():
    """⚠️ **兼容两种包路径**（同上）。

    `symbol_map` 在 collector 容器是 `/app/symbol_map.py`，
    在 api 容器是 `/collector/symbol_map.py`（`PYTHONPATH=/` ⇒ `symbol_map` 也不成立）。
    """
    try:
        from collector import symbol_map as _sm
        return _sm
    except ImportError:
        import symbol_map as _sm  # type: ignore[no-redef]
        return _sm


async def latest_snapshot(market: str | None = None) -> list[dict]:
    """取每个标的的**最新一条**快照（PG 冷层）。

    ⚠️ 用 `DISTINCT ON (code) ... ORDER BY code, ts DESC`
       ⇒ PostgreSQL 12+ 语法。

    ⚠️⚠️ **只取「最近 N 小时」内的快照**（默认 24 小时）
       ⇒ 否则停更很久的股票会带着**几周前的涨跌幅**进排行榜 ⇒ 数据看着像假的。
    """
    fresh_hours = int(os.getenv("SNAPSHOT_FRESH_HOURS", "24"))
    conn = await _pg_conn()
    try:
        async with conn.cursor() as cur:
            if market:
                await cur.execute(
                    """
                    SELECT DISTINCT ON (t.code)
                           t.code, t.last AS p, t.prev, t.open, t.high, t.low,
                           t.volume, t.amount, t.chg, t.ts AS t,
                           s.name, s.market AS mkt, s.exch
                    FROM md_tick t
                    LEFT JOIN md_symbol s ON s.code = t.code
                    WHERE s.market = %s
                      AND t.ts > now() - make_interval(hours => %s)
                    ORDER BY t.code, t.ts DESC
                    """,
                    (market.upper(), fresh_hours),
                )
            else:
                await cur.execute(
                    """
                    SELECT DISTINCT ON (t.code)
                           t.code, t.last AS p, t.prev, t.open, t.high, t.low,
                           t.volume, t.amount, t.chg, t.ts AS t,
                           s.name, s.market AS mkt, s.exch
                    FROM md_tick t
                    LEFT JOIN md_symbol s ON s.code = t.code
                    WHERE t.ts > now() - make_interval(hours => %s)
                    ORDER BY t.code, t.ts DESC
                    """,
                    (fresh_hours,),
                )
            rows = await cur.fetchall()
        out = []
        for r in rows:
            p = float(r.get("p") or 0)
            prev = float(r.get("prev") or 0)
            # ⚠️⚠️ **优先用数据源权威涨跌幅 `chg`**
            #   `prev`（昨收）在 CN/HK 不可靠（实测 98% 的票与 K 线昨收对不上）
            chg = r.get("chg")
            if chg is None:
                chg = round((p - prev) / prev * 100, 2) if prev else 0.0
            else:
                chg = round(float(chg), 2)
            vol = int(r.get("volume") or 0)
            amt = float(r.get("amount") or 0)
            out.append({
                "code": r["code"],
                "name": r.get("name") or "",
                "mkt": r.get("mkt") or "",
                "p": p,
                "prev": prev,
                "change": chg,
                # ⚠️ `d` = **小数位数**（契约字段，老后端恒为 2），不是涨跌额
                "d": 2,
                "change_amount": round(p - prev, 4),
                "volume": vol,
                "amount": amt,
                # ⚠️ 成交额单位：老后端 `/market/rank` 的 `amount` 是**亿**
                "amount_yi": round(amt / 1e8, 4),
                # ⚠️ 换手率 %（需要流通股本 —— 我们没有 ⇒ 先给 0）
                "turnover": 0.0,
                # ⚠️ `t.ts` 是 `datetime` ⇒ 转 Unix 秒
                "t": int(r["t"].timestamp()) if r.get("t") else 0,
            })
        return out
    except Exception as e:  # noqa: BLE001
        log.warning("latest_snapshot failed: %s", e)
        return []


async def us_symbols(limit: int = 50) -> list[str]:
    """取美股代码（**纯代码大写**，如 `AAPL`）⇒ 爬虫用。

    ⚠️ 优先取**有成交**的（按成交额排序）⇒ 盘前盘后榜才有意义。
    """
    conn = await _pg_conn()
    try:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT s.code
                FROM md_symbol s
                LEFT JOIN md_tick t ON t.code = s.code
                WHERE s.market = 'US'
                GROUP BY s.code
                ORDER BY max(COALESCE(t.amount, 0)) DESC
                LIMIT %s
                """,
                (limit,),
            )
            rows = await cur.fetchall()
        out: list[str] = []
        for r in rows:
            code = str(r.get("code") or "")
            # `gb_aapl` ⇒ `AAPL`
            if code.startswith("gb_"):
                code = code[3:]
            if code:
                out.append(code.upper())
        return out
    except Exception as e:  # noqa: BLE001
        log.warning("us_symbols failed: %s", e)
        return []


async def ticks_for_day(market: str, day: str) -> list[dict]:
    """取某市场某天的**1 分钟 K 线**（`md_kline` period='1m'）。

    ⚠️⚠️ **为什么用 1m K 线而不是 `md_tick`** ——
       `md_tick.ts` 是数据源的**成交时间**，在一次轮询周期内**不变**
       ⇒ 多次轮询撞同一个 (code, ts) ⇒ `ON CONFLICT` 覆盖成 1 行
       ⇒ 日内序列丢失 ⇒ 资金流算不出来。
       ⇒ `md_kline` 的 1m 是**真实的时间序列**（实测当天 52 万根）⇒ 才是对的源。

    ⇒ 每根 1m 的 `a`（成交额）与 `o/c` 的方向 ⇒ 主动买/卖金额。
    """
    conn = await _pg_conn()
    try:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT k.code, k.ts, k.o, k.h, k.l, k.c, k.v, k.a,
                       s.name, s.market AS mkt
                FROM md_kline k
                LEFT JOIN md_symbol s ON s.code = k.code
                WHERE k.period = '1m'
                  AND s.market = %s
                  AND k.ts >= (%s::date AT TIME ZONE 'Asia/Shanghai')
                  AND k.ts <  ((%s::date + INTERVAL '1 day') AT TIME ZONE 'Asia/Shanghai')
                ORDER BY k.ts
                """,
                (market.upper(), day, day),
            )
            rows = await cur.fetchall()
        return [dict(r) for r in rows]
    except Exception as e:  # noqa: BLE001
        log.warning("ticks_for_day failed: %s", e)
        return []


# --------------------------------------------------------------------------
# ⭐ **行业板块**（2026-11-28）—— 申万行业 universe + 我们的快照
# --------------------------------------------------------------------------

# ⭐ **成分股代码缓存**（universe id -> [代码]）
#   ⚠️ 为什么缓存：`CN_Equity_SW1_*` 有 335 个 universe
#      ⇒ 每个请求都拉一遍 REST 会超时（nginx 502）
#      ⇒ 行业成分**几乎不变** ⇒ 缓存 6 小时。
_SECTOR_MEM_CACHE: dict[str, list[str]] = {}
_SECTOR_MEM_CACHE_AT = 0.0
_SECTOR_MEM_TTL = 6 * 3600


async def _sector_members(ind: dict) -> list[str]:
    """取某行业所有 universe 的成分股代码（带缓存）。"""
    key = "|".join(sorted(ind["universe_ids"]))
    if key in _SECTOR_MEM_CACHE:
        return _SECTOR_MEM_CACHE[key]
    symbols = await _fetch_members(list(ind["universe_ids"]))
    _SECTOR_MEM_CACHE[key] = symbols
    return symbols


async def _fetch_members(uids: list[str]) -> list[str]:
    """并发拉一批 universe 的成分股代码（扁平列表）。"""
    m = await _fetch_members_map(uids)
    out: list[str] = []
    for part in m.values():
        out.extend(part)
    return out


async def _fetch_members_map(uids: list[str]) -> dict[str, list[str]]:
    """并发拉一批 universe 的成分股代码 ⇒ `{universe_id: [代码]}`。

    ⚠️ **必须并发**：335 个 universe 串行要 100 秒 ⇒ nginx 502。
    ⚠️ **必须按 universe 分开返回**：才能知道每只票属于哪个行业。
    """
    global _SECTOR_MEM_CACHE_AT

    now = time.time()
    if now - _SECTOR_MEM_CACHE_AT > _SECTOR_MEM_TTL:
        _SECTOR_MEM_CACHE.clear()
        _SECTOR_MEM_CACHE_AT = now

    import json
    import os
    import urllib.request

    api_key = os.getenv("TICKFLOW_API_KEY", "")

    def _fetch(uid: str) -> tuple[str, list[str]]:
        cached = _SECTOR_MEM_CACHE.get(uid)
        if cached is not None:
            return uid, cached
        syms: list[str] = []
        # ⚠️ **429 限流重试**（2026-11-28 实测：24 并发打 335 个 universe 会 429）
        #    ⇒ 指数退避重试 3 次
        for attempt in range(4):
            try:
                url = f"https://api.tickflow.org/v1/universes/{urllib.parse.quote(uid)}"
                req = urllib.request.Request(
                    url,
                    headers={"x-api-key": api_key, "Accept": "application/json",
                             "User-Agent": "Mozilla/5.0"},
                )
                data = json.load(urllib.request.urlopen(req, timeout=60)).get("data") or {}
                syms = list(data.get("symbols") or [])
                break
            except Exception as e:  # noqa: BLE001
                if "429" in str(e) and attempt < 3:
                    time.sleep(0.6 * (attempt + 1))
                    continue
                log.warning("sector members fetch failed (%s): %s", uid, e)
                syms = []
                break
        _SECTOR_MEM_CACHE[uid] = syms
        return uid, syms

    from concurrent.futures import ThreadPoolExecutor

    out: dict[str, list[str]] = {}
    # ⚠️ **并发降到 8**（24 会触发 tickflow 429 限流）
    with ThreadPoolExecutor(max_workers=8) as ex:
        for uid, syms in ex.map(_fetch, uids):
            out[uid] = syms
    return out


async def sector_constituents(level: str, name: str) -> list[dict]:
    """取某行业的成分股快照（最新一条）。

    ⚠️ 流程：tickflow SW universe ⇒ 成分股代码 ⇒ 我们的 `md_tick` 快照。
       ⇒ 全部走本地 PG，快照查不到就跳过（不影响其它行业）。
    """
    industry_map = _import_sectors().industry_map

    inds = industry_map(level)
    ind = inds.get(name)
    if not ind:
        return []

    symbols = await _sector_members(ind)
    if not symbols:
        return []

    # 2) 源格式 → 后端格式
    src_to_back = _import_symbol_map().src_to_back

    codes = []
    for s in symbols:
        try:
            c = src_to_back(s)
            if c:
                codes.append(c)
        except Exception:  # noqa: BLE001
            continue
    if not codes:
        return []

    # 3) 查我们的快照
    return await _snapshots_for(codes)


async def sector_list(level: str = "1") -> list[dict]:
    """行业板块列表（涨跌幅 + 领涨股）。

    ⚠️ **口径对齐**（`ApiSector`）：`{ name, change, leader }`

    ⚠️ **性能**：335 个行业 ⇒ **一次性**把全部成分股代码拉出来 + **一次** PG 查询
       ⇒ 再在内存里按行业分组 ⇒ 避免 335 次 DB 往返。
    """
    industry_map = _import_sectors().industry_map

    inds = industry_map(level)
    if not inds:
        return []

    # ---- 1) 收集全部行业的成分股代码 ----
    #     ⚠️ **一次并发拉全部 universe**（335 个 ⇒ 24 并发 ≈ 5 秒）
    src_to_back = _import_symbol_map().src_to_back

    uid_to_industry: dict[str, str] = {}
    for name, ind in inds.items():
        for uid in ind["universe_ids"]:
            uid_to_industry[uid] = name

    uid_symbols = await _fetch_members_map(list(uid_to_industry))

    code_to_industry: dict[str, str] = {}
    for uid, syms in uid_symbols.items():
        name = uid_to_industry.get(uid)
        if not name:
            continue
        for sym in syms:
            try:
                c = src_to_back(sym)
            except Exception:  # noqa: BLE001
                continue
            if c:
                code_to_industry[c] = name

    if not code_to_industry:
        return []

    # ---- 2) 一次 PG 查询拿全部快照 ----
    snap = await _snapshots_for(list(code_to_industry))

    # ---- 3) 内存分组 + 算板块涨跌 ----
    groups: dict[str, list[dict]] = {}
    for s in snap:
        name = code_to_industry.get(s["code"])
        if name:
            groups.setdefault(name, []).append(s)

    out: list[dict] = []
    for name, rows in groups.items():
        changes = [r["change"] for r in rows]
        avg = round(sum(changes) / len(changes), 2) if changes else 0.0
        leader = max(rows, key=lambda r: r["change"])
        out.append({
            "name": name,
            "change": avg,
            "leader": leader.get("name") or "",
        })
    out.sort(key=lambda x: x["change"], reverse=True)
    return out


async def _snapshots_for(codes: list[str]) -> list[dict]:
    """一次 PG 查询拿一批代码的最新快照。"""
    if not codes:
        return []
    conn = await _pg_conn()
    try:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT DISTINCT ON (t.code)
                       t.code, t.last AS p, t.prev, t.chg, t.amount, t.volume, s.name
                FROM md_tick t
                LEFT JOIN md_symbol s ON s.code = t.code
                WHERE t.code = ANY(%s)
                  AND t.ts > now() - make_interval(hours => 24)
                ORDER BY t.code, t.ts DESC
                """,
                (codes,),
            )
            rows = await cur.fetchall()
        out = []
        for r in rows:
            p = float(r.get("p") or 0)
            prev = float(r.get("prev") or 0)
            chg = r.get("chg")
            if chg is None:
                chg = round((p - prev) / prev * 100, 2) if prev else 0.0
            else:
                chg = round(float(chg), 2)
            out.append({
                "code": r["code"],
                "name": r.get("name") or "",
                "price": p,
                "change": chg,
                "amount": float(r.get("amount") or 0),
            })
        return out
    except Exception as e:  # noqa: BLE001
        log.warning("_snapshots_for failed: %s", e)
        return []


async def sector_detail(name: str, level: str = "1") -> dict | None:
    """板块详情（成分股 + 涨跌家数 + 领涨股）。"""
    rows = await sector_constituents(level, name)
    if not rows:
        return None
    changes = [r["change"] for r in rows]
    up = sum(1 for c in changes if c > 0)
    down = sum(1 for c in changes if c < 0)
    leader = max(rows, key=lambda r: r["change"])
    avg = round(sum(changes) / len(changes), 2) if changes else 0.0
    total_amt = sum(r["amount"] for r in rows)
    return {
        "name": name,
        "change": avg,
        "leader": leader.get("name") or "",
        "up": up,
        "down": down,
        # ⚠️ 净流入（亿）—— 用「涨的成交额 − 跌的成交额」近似
        "inflow": round(
            sum(r["amount"] for r in rows if r["change"] > 0)
            - sum(r["amount"] for r in rows if r["change"] < 0)
        ) / 1e8,
        "stocks": [
            {"code": r["code"], "name": r["name"], "price": r["price"],
             "change": r["change"]}
            for r in sorted(rows, key=lambda x: x["change"], reverse=True)
        ],
    }
