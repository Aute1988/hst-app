"""
Redis 缓存层 + PostgreSQL 落库。

## Redis Key 设计

| Key | 类型 | 内容 | 用途 |
|---|---|---|---|
| `md:q:{code}` | String(JSON) | 最新快照 | `/market/quotes?codes=` |
| `md:snap:{mkt}` | Hash | code→轻量快照 | `/market/quotes?market=&light=1`（**快路径**） |
| `md:k:{period}:{code}` | ZSet(score=ts) | K 线 | `/market/kline` |
| `md:d:{code}` | String(JSON) | 五档盘口 | `/market/order-book` |
| `md:universe:{mkt}` | Set | 该市场全量代码 | 全市场快照（慢路径兜底） |
| `md:search` | Hash | code→name | `/market/search` |
| `md:ch:quotes` | Pub/Sub | 行情推送 | WS 网关 |
| `md:ch:depth` | Pub/Sub | 盘口推送 | WS 网关 |

## ⚠️⚠️ 内存治理（2026-11-28 修复）

**问题**：Redis `maxmemory 4gb` + `allkeys-lru`，实测 `used_memory 4.00G`、
`evicted_keys: 223,317` ⇒ **`md:universe:*` 等关键 key 被 LRU 驱逐**
⇒ `GET /market/quotes`（不带 `codes`）返回**空数组**。

**根因**：回填把 **601 根 × 5 个周期 × 15,203 只**全塞进 Redis
（`md:kh:60m:hk00045` 有 2,531 个 field）⇒ 光热层就 ~4GB。

> ⭐ **2026-12-01 P0 —— `maxmemory` 提到 6gb**（`docker-compose.yml`）
> ⇒ 实测 `used_memory 3.98G` / `evicted_keys` 只有 **2023**（不是 22 万）
> ⇒ 工作集其实**能塞进 4GB**，之前是被**瞬时峰值**顶出去的
> ⇒ 提到 6gb 留出余量 ⇒ 换页风暴（swap 打满 1012/1024MB）消失。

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
from datetime import datetime, timedelta, timezone
from typing import Iterable

import redis.asyncio as aioredis

# ⚠️⚠️⚠️ **2026-11-30 修复（致命）—— `search_index` 的导入方式**
#
# ## 症状
# API 容器启动即崩：`ModuleNotFoundError: No module named 'search_index'`
#
# ## 根因
# `api/main.py` 用 `from collector import writer` ⇒ **`collector` 是以「包」的形式**被导入的
# （`PYTHONPATH=/app:/`，`collector/` 挂在 `/collector`）⇒
# 此时 `writer` 的 `__package__` = `collector` ⇒
# **`import search_index`（顶层绝对导入）找不到** —— 它在 `/collector/search_index.py`，
# 但顶层路径 `/` 下没有 `search_index` ⇒ **ModuleNotFoundError**。
#
# ⚠️ 采集器容器里 `PYTHONPATH` 不同（`WORKDIR=/app`，`collector/` 的内容**直接**在 `/app`）
# ⇒ 采集器**能**导入，但 API **不能** ⇒ 只在 API 崩。
#
# ## 修法
# 用**相对导入**（`from . import search_index`）⇒ 无论以包还是顶层模块导入都能找到。
# ⚠️ 但顶层导入（采集器）时没有父包 ⇒ 需要 `try/except` 兜底。
try:
    from . import search_index  # type: ignore[import-not-found]
except ImportError:  # pragma: no cover —— 采集器容器（顶层模块）
    import search_index  # type: ignore[no-redef]

log = logging.getLogger("writer")

REDIS_URL = "redis://redis:6379/0"
PG_URL = os.getenv("PG_URL", "postgresql://md:md@postgres:5432/market")

# PG 冷层连接（API 侧懒加载）
_pg_pool = None

# ⚠️⚠️⚠️ **2026-11-29 性能修复（P0）—— PG 强制「自定义执行计划」**。
#
# ## 症状
# K 线冷查询 **2080ms**（`1m`）、`day` 甚至 **10 秒**。
#
# ## 根因
# `md_kline` 是 **TimescaleDB 超表**（实测 **1404 个分块**，1 天一个）。
# 用 psycopg 的**参数化查询**（`%s`）⇒ PG 会缓存 **generic plan（通用计划）**
# ⇒ 计划里**没有具体的时间常量** ⇒ **TimescaleDB 无法做分块裁剪**
# ⇒ 每次都要对 **1404 个分块**各做一次索引扫描。
#
# ## 证据（同一台服务器、同一份数据）
# ```
# psql 直查（字面量）  : 24 ms      ← 分块裁剪生效
# psycopg 参数化查询   : 2080 ms   ← 分块裁剪失效
# ```
#
# ## 修法
# 连接上执行 `SET plan_cache_mode = force_custom_plan`
# ⇒ PG **每次都用实际参数重新规划** ⇒ 分块裁剪生效 ⇒ **快 80 倍**。
#
# ⚠️ 代价：每次查询多一次规划开销（~1ms）⇒ 对分块裁剪的收益可以忽略。
_PG_PLAN_MODE_SET = False


async def _pg_connect():
    """建立 PG 连接（**强制自定义计划** ⇒ TimescaleDB 分块裁剪生效）。"""
    global _pg_pool
    if _pg_pool is None:
        import psycopg
        from psycopg.rows import dict_row

        _pg_pool = await psycopg.AsyncConnection.connect(
            PG_URL, autocommit=True, row_factory=dict_row
        )
        try:
            async with _pg_pool.cursor() as cur:
                await cur.execute("SET plan_cache_mode = force_custom_plan")
            log.info("pg: plan_cache_mode = force_custom_plan (chunk pruning on)")
        except Exception as e:  # noqa: BLE001
            log.warning("set plan_cache_mode failed: %s", e)
    return _pg_pool

# ⚠️⚠️ **热层内存治理**（2026-11-28）
#   Redis `maxmemory 4gb` + `allkeys-lru` ⇒ 之前把 601 根 × 5 周期 × 15,203 只
#   全塞进 Redis ⇒ 4GB 爆掉 ⇒ 22 万 key 被驱逐（连 `md:universe:*` 都没了）
#   ⇒ `GET /market/quotes`（不带 codes）返回空数组。
#
#   ⇒ 现在：**只保留 3 个必要周期**（`10m`/`15m`/`30m` 由 `5m`/`60m` 聚合），
#     每标的**只留 301 根**（约 5 天 1 分钟线 / 1 个月 5 分钟线）。
#
#   ⭐ **2026-12-01** —— `maxmemory` 已提到 **6gb**（`docker-compose.yml`）
#     ⇒ 实测 `used_memory 3.98G` / `evicted_keys` 仅 **2023** ⇒ 工作集能塞下
#     ⇒ 6gb 留余量 ⇒ 消除换页风暴。
HOT_PERIODS = {"1m", "5m", "60m"}
HOT_KEEP = 301

# --------------------------------------------------------------------------
# 指数代码清单（**固定 11 个**）
# --------------------------------------------------------------------------
#
# ⚠️⚠️ **2026-11-28 P0 性能** —— `mget_indices()` 之前用
#   `scan_iter(match="md:idx:*")` 扫**整个 Redis 库**（20+ 万 key）
#   ⇒ `/market/indices` 要 **5.2 秒**（响应本身只有 2.7 KB）。
#
# ⇒ 指数是**固定的一批** ⇒ 直接按 key `mget`（一次往返，< 10ms）。
#
# ⚠️ 与 `api/main.py` 的 `INDEX_CODES` 保持一致。
INDEX_CODES = [
    "sh000001",   # SSE Composite
    "sh000300",   # CSI 300
    "sh000688",   # STAR 50
    "sz399001",   # SZSE Component
    "sz399006",   # ChiNext
    "rt_hkHSI",   # Hang Seng
    "rt_hkHSTECH",   # Hang Seng TECH
    "rt_hkHSCEI",   # Hang Seng China Enterprises
    "hf_YM",      # US 30-year bond futures
    "gb_$ixic",   # Nasdaq
    "gb_$inx",    # S&P 500
]


class RedisClient:
    """全局 Redis 客户端（单例）。

    ⚠️⚠️ **2026-11-30 P0** —— 连接池 **`max_connections` 提高到 256**，
    且**连接失败时自动重建**（`get()` 捕获 `ConnectionError` ⇒
    丢弃坏连接 ⇒ 重试一次）。

    ## 为什么

    实测（2026-11-30 13:02 / 09:30）采集器报：
    ```
    redis.exceptions.ConnectionError: Too many connections
    ```
    ⇒ `max_connections=64` 在**多个协程同时 pipeline** 时被打满
    （写快照 / 写 quotes / 写 K 线 / 发 PubSub / 指数… 同时进行）
    ⇒ **单次**连接池耗尽就让 `index_loop` 任务**永久死掉**
    ⇒ 指数从 13:02 起再也不推（前端指数卡一直是旧价）。

    ⇒ 现在：
    ① 池子**加大**（64 → 256）；
    ② `get()` 遇 `ConnectionError` ⇒ **重建连接**并重试一次
       （而不是把异常抛给调用方，让调用方任务死掉）。
    """

    def __init__(self, url: str = REDIS_URL):
        self._url = url
        self._r: aioredis.Redis | None = None
        self._lock = asyncio.Lock()

    async def get(self) -> aioredis.Redis:
        """取 Redis 连接。

        ⚠️⚠️ **2026-11-30 P0** —— 连接池打满时**自动重建并重试**。

        ## 背景

        实测（13:02 / 09:30）采集器报
        `redis.exceptions.ConnectionError: Too many connections`
        ⇒ 异常**逃出**调用方 ⇒ `index_loop` 任务**永久死掉**
        ⇒ 指数从 13:02 起再也不推（前端指数卡一直是旧价）。

        ⇒ 现在：池子加大（64 → 256）+ **失败自动重建 + 重试一次**
        ⇒ 单次瞬时故障不再致命。
        """
        if self._r is None:
            async with self._lock:
                if self._r is None:
                    self._r = aioredis.from_url(
                        self._url,
                        encoding="utf-8",
                        decode_responses=True,
                        # ⚠️ **2026-11-30 P0** —— 64 太小 ⇒ 连接池打满 ⇒ 任务死掉
                        max_connections=256,
                    )
                    await self._r.ping()
                    log.info("redis connected: %s", self._url)
        try:
            # 真正发命令时才可能撞上「池打满」
            await self._r.ping()
            return self._r
        except Exception as e:  # noqa: BLE001
            log.warning("redis ping failed (%s) -> reconnect", e)
            await self.close()
            await asyncio.sleep(0.2)
            async with self._lock:
                if self._r is None:
                    self._r = aioredis.from_url(
                        self._url,
                        encoding="utf-8",
                        decode_responses=True,
                        max_connections=256,
                    )
                    await self._r.ping()
                    log.info("redis reconnected: %s", self._url)
            return self._r

    async def close(self):
        if self._r is not None:
            try:
                await self._r.aclose()
            except Exception:  # noqa: BLE001
                pass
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


# --------------------------------------------------------------------------
# ⭐⭐ **全市场快照 —— 单 Hash 缓存**（2026-11-29 P0 性能）
# --------------------------------------------------------------------------
#
# ## 症状
#
# `GET /market/quotes?market=CN&light=1` ⇒ **45~60 秒**（首页轮询 ⇒ 白屏）
#
# ## 根因
#
# 原路径 = `get_universe()`（1.5 万个代码）⇒ `mget_quotes()`（Redis `MGET` 1.5 万个
# `md:q:*` key）⇒ **绝大多数 key 已被 `allkeys-lru` 驱逐** ⇒ 全部落到 PG 兜底
# ⇒ `_pg_quotes()` 对几千个代码做 `DISTINCT ON (code) ... ORDER BY ts DESC`
#    扫 `md_tick` 超表 ⇒ **几十秒**。
#
# ## 修法
#
# 采集器**顺手**把「列表页必要字段」写进**每个市场一个 Hash**：
#
# | Key | 类型 | 内容 |
# |---|---|---|
# | `md:snap:CN` | Hash | field=`code` → JSON（轻量字段） |
# | `md:snap:HK` | Hash | 同上 |
# | `md:snap:US` | Hash | 同上 |
#
# ⇒ API 侧一次 `HGETALL` 就能拿到整个市场 ⇒ **< 100ms**。
#
# ⚠️ **为什么 Hash 而不是 String**：
#   · String 要存整个 JSON 数组 ⇒ 每次更新都要**全量重写**（1.5 万条 ⇒ 太贵）；
#   · Hash 是**增量更新**（`HSET` 只改变动的 field）⇒ 采集侧几乎零成本；
#   · `HGETALL` 一次往返拿全量。
#
# ⚠️ **为什么不会被 LRU 驱逐掉**：
#   `md:q:*` 有 2 万多个 key ⇒ 容易被挤掉；
#   而 `md:snap:*` **只有 3 个 key** ⇒ 几乎不可能被驱逐。
#   ⇒ 这正是「关键数据放少量大 key」的标准做法。

# 列表页必要字段（与 `api/main.py` 的 `_LIGHT_QUOTE_KEYS` 保持一致）
_SNAPSHOT_KEYS = (
    "code",
    "name",
    "mkt",
    "p",
    "prev",
    "change",
    "d",
    "idx",
    "live",
    "t",
)

# ⚠️⚠️ **2026-11-30** —— 追加「排行榜 / 板块」需要的字段
#
# ## 为什么
#
# `latest_snapshot()` 改成 Redis 快路径后（实测 928ms → 103ms），
# `/market/rank` 的 `amount`（成交额 亿）变成了 **0.0** ——
# 因为快照里**只有**上面 10 个轻量字段，**没有 `volume` / `amount`**。
#
# ⇒ `type=amount`（按成交额排序）会排不出东西。
#
# ## 代价
#
# `md:snap:CN` 1.18MB → 加 3 个数字字段约 +50%（约 1.8MB）
# ⇒ 三个 hash 合计约 5MB（Redis 有 8GB，绰绰有余）。
_SNAPSHOT_EXTRA_KEYS = (
    "volume",
    "amount",
    "turnover",
    "avg",
    "change_amount",
)


def _light_payload(q: dict) -> str:
    """把标准快照裁成「列表页必要字段」的 JSON 字符串。

    ⚠️ 2026-11-30 —— 额外带上 `volume` / `amount` / `turnover` / `avg`
       （`/market/rank` 按成交额排序要用，见 `_SNAPSHOT_EXTRA_KEYS`）。
    """
    keys = _SNAPSHOT_KEYS + _SNAPSHOT_EXTRA_KEYS
    light = {k: q[k] for k in keys if k in q}
    return json.dumps(light, ensure_ascii=False, separators=(",", ":"))


async def write_market_snapshots(batch: list[dict]) -> int:
    """把一批快照写进「每市场一个 Hash」的全市场缓存。

    ⚠️ **只写变动的** —— 采集器每轮只有变化的票才进 `changed`
       ⇒ 这里每个市场每轮只 `HSET` 几十~几千个 field ⇒ 开销可忽略。
    """
    if not batch:
        return 0
    by_mkt: dict[str, dict[str, str]] = {}
    for q in batch:
        code = q.get("code")
        mkt = (q.get("mkt") or "CN").upper()
        if not code:
            continue
        by_mkt.setdefault(mkt, {})[code] = _light_payload(q)
    if not by_mkt:
        return 0
    try:
        r = await redis_client.get()
        pipe = r.pipeline(transaction=False)
        for mkt, fields in by_mkt.items():
            pipe.hset(f"md:snap:{mkt}", mapping=fields)
        await pipe.execute()
        return sum(len(v) for v in by_mkt.values())
    except Exception as e:  # noqa: BLE001
        log.warning("write market snapshots failed: %s", e)
        return 0


async def mget_market_snapshot(market: str | None = None) -> list[dict]:
    """读「全市场快照缓存」（**一次 `HGETALL`**）。

    ⚠️ 这是 `/market/quotes`（不带 `codes`）的**快路径**：
       采集器已经在 Redis 里维护好了每个市场一个 Hash ⇒ 直接取。

    ⚠️ **拿不到时的兜底**：返回空列表 ⇒ 调用方退回旧的
       `get_universe()` + `mget_quotes()` 路径（慢，但不会白屏）。
    """
    try:
        r = await redis_client.get()
        markets = [market.upper()] if market else ["CN", "HK", "US"]
        out: list[dict] = []
        pipe = r.pipeline(transaction=False)
        for mkt in markets:
            pipe.hgetall(f"md:snap:{mkt}")
        results = await pipe.execute()
        for raw in results:
            if not raw:
                continue
            for code, payload in raw.items():
                try:
                    out.append(json.loads(payload))
                except (json.JSONDecodeError, TypeError):
                    continue
        if out:
            log.info("market snapshot cache hit: %d items", len(out))
        return out
    except Exception as e:  # noqa: BLE001
        log.warning("read market snapshot failed: %s", e)
        return []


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

    ⚠️⚠️⚠️ **2026-11-30 P0 —— 按 code 精确查的「快路径」**（见 `mget_quotes_fast`）。

    ## 实测（2026-11-30）

    同一只标的 `sh600519`，`/market/quotes?codes=sh600519&enrich=0`：
    ```
    1.8s / 2.4s / 3.9s / 6.3s / 7.8s / 15.6s     ← 波动巨大
    ```

    ## 根因

    `md:q:{code}` 是 **2 万多个小 key** ⇒ Redis `maxmemory 4gb` +
    `allkeys-lru` ⇒ **绝大部分 key 被驱逐** ⇒ 每次按 code 查都落
    `_pg_quotes()` 兜底 ⇒ 对 `md_tick` 超表做
    `DISTINCT ON (code) ... ORDER BY ts DESC` ⇒ **秒级**。

    ⇒ 详情页首屏（`DetailScreen` / `TradeScreen`）每次都要等 4~8 秒。
    """
    if not codes:
        return []
    return await mget_quotes_fast(codes)


# ⚠️⚠️⚠️ **2026-11-30 P0 —— 按 code 精确查的「快路径」**
# --------------------------------------------------------------------------
#
# ## 为什么需要
#
# `mget_quotes()` 用 `MGET md:q:{code}` ⇒ 2 万多个**小 key** ⇒
# `allkeys-lru` 会把它们**驱逐掉**（实测 22 万 key 被驱逐）⇒
# 每次按 code 查都落 PG 兜底 ⇒ **秒级**（实测 1.8~15.6 秒）。
#
# ## 修法
#
# 改从 **`md:snap:{mkt}`（每市场一个大 Hash）** 取 —— 它**只有 3 个 key**
# ⇒ 几乎不可能被 LRU 驱逐 ⇒ **HMGET 一次往返** ⇒ **毫秒级**。
#
# ⚠️ **代价**：快照里只有轻量字段（见 `_SNAPSHOT_KEYS` +
#   `_SNAPSHOT_EXTRA_KEYS`），**没有** `open` / `high` / `low` / `avg`。
#   ⇒ 这三个字段在详情页是从 **日 K** 取的（`DetailScreen` 的 `todayBar`），
#   不依赖本接口 ⇒ **不影响前端**。
#
# ## 兜底链
#
# 1. `HMGET md:snap:{mkt}`（快，毫秒级）
# 2. ⇒ 还缺的 ⇒ `MGET md:q:{code}`（可能已被驱逐）
# 3. ⇒ 还缺的 ⇒ `_pg_quotes()`（慢，但保证不返回空）
async def mget_quotes_fast(codes: list[str]) -> list[dict]:
    """按 code 读快照 —— **快照大 Hash 优先**（2026-11-30 P0）。"""
    if not codes:
        return []

    out: dict[str, dict] = {}
    missing: list[str] = []

    # ---- 1) 快路径：`md:snap:{mkt}` 大 Hash（HMGET）----
    try:
        r = await redis_client.get()
        by_mkt: dict[str, list[str]] = {}
        for c in codes:
            by_mkt.setdefault(_market_of_code(c), []).append(c)

        pipe = r.pipeline(transaction=False)
        for mkt, cs in by_mkt.items():
            pipe.hmget(f"md:snap:{mkt}", cs)
        results = await pipe.execute()

        for (mkt, cs), vals in zip(by_mkt.items(), results):
            for c, v in zip(cs, vals or []):
                if not v:
                    missing.append(c)
                    continue
                try:
                    q = json.loads(v)
                except (json.JSONDecodeError, TypeError):
                    missing.append(c)
                    continue
                out[c] = q
    except Exception as e:  # noqa: BLE001
        log.warning("fast quote read failed: %s", e)
        missing = list(codes)

    # ---- 2) 兜底：`md:q:{code}` 单 key ----
    if missing:
        try:
            r = await redis_client.get()
            vals = await r.mget([f"md:q:{c}" for c in missing])
            still: list[str] = []
            for c, v in zip(missing, vals):
                if not v:
                    still.append(c)
                    continue
                try:
                    out[c] = json.loads(v)
                except (json.JSONDecodeError, TypeError):
                    still.append(c)
            missing = still
        except Exception as e:  # noqa: BLE001
            log.warning("quote read failed: %s", e)
            missing = list(missing)

    # ---- 3) 兜底：PG 超表（慢，但保证有数据）----
    if missing:
        for q in await _pg_quotes(missing):
            out[q.get("code", "")] = q

    # ⚠️ **保持调用方传入的顺序**（前端按 code 顺序渲染）
    return [out[c] for c in codes if c in out]


def _market_of_code(code: str) -> str:
    """后端代码 ⇒ 市场（`CN` / `HK` / `US`）—— 决定读哪个 `md:snap:*`。"""
    c = (code or "").lower()
    if c.startswith("hk") or c.startswith("rt_hk"):
        return "HK"
    if c.startswith("gb_") or c.startswith("us"):
        return "US"
    return "CN"


async def _pg_quotes(codes: list[str]) -> list[dict]:
    """从 PG 读最新快照（Redis 兜底）。

    ⚠️ 表是 `md_tick`（tick 明细）+ `md_symbol`（名称/市场）⇒ JOIN 取最新一条。
    """
    global _pg_pool
    if not codes:
        return []
    try:
        if _pg_pool is None:
            await _pg_connect()
        async with _pg_pool.cursor() as cur:
            # ⚠️⚠️ **2026-11-29 性能修复（P0）—— 加时间下界**。
            #
            # `md_tick` 是 TimescaleDB 超表（1 天/分块）。
            # 每次取「最新一条」⇒ **只需要最近几天的 tick**
            # ⇒ 加 `ts >= now() - 7 days` ⇒ 分块裁剪 ⇒ 只扫 7 个分块。
            #
            # ⚠️ **必须用 `ts >= %s`（datetime 参数）**（不能用 `make_interval`）
            #    ⇒ 否则分块裁剪失效（实测 1931ms vs 21ms）。
            since = datetime.now(timezone.utc) - timedelta(days=7)
            await cur.execute(
                """
                SELECT DISTINCT ON (t.code)
                       t.code, t.last AS p, t.prev, t.open, t.high, t.low,
                       t.volume, t.amount, t.ts AS t,
                       s.name, s.market AS mkt, s.exch
                FROM md_tick t
                LEFT JOIN md_symbol s ON s.code = t.code
                WHERE t.code = ANY(%s) AND t.ts >= %s
                ORDER BY t.code, t.ts DESC
                """,
                (codes, since),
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
            await _pg_connect()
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
    """读 K 线（PostgreSQL —— 冷层，历史回填的数据在这里）。

    ⚠️⚠️⚠️ **2026-11-29 性能修复（P0）—— 加时间下界，启用分块裁剪**。

    ## 症状
    个股详情页 K 线冷查询 **873ms ~ 1.6 秒**。

    ## 根因
    `md_kline` 是 **TimescaleDB 超表**，实测 **1404 个分块**（1 天一个）。
    查询条件只有 `code` + `period` ⇒ **没有时间范围** ⇒
    TimescaleDB **无法裁剪分块** ⇒ 每次都要对 **1404 个分块各做一次索引扫描**
    ⇒ 单次查询光规划+执行就 **873ms**（EXPLAIN 实测）。

    ## 修法
    加 `ts >= now() - <窗口>` ⇒ TimescaleDB **分块裁剪（chunk pruning）**
    ⇒ 只扫最近 N 天的分块（1 天/分块 ⇒ 30 天 = 30 个分块，**快 40 倍**）。

    ⚠️ 窗口按周期给足：
    | 周期 | 需要的根数 | 窗口 |
    |---|---|---|
    | `1m` | 6000 根 ≈ 20 个交易日 | 60 天 |
    | `5m` | 6000 根 ≈ 60 个交易日 | 120 天 |
    | `15m`/`30m`/`60m` | 6000 根 | 180 天 |
    | `240m` / `1d` / `1w` / `1M` | 6000 根 | 400 天 |

    ⚠️ 窗口给够 ⇒ **不会漏数据**（宁可多扫几个分块，也不能少返回 K 线）。
    """
    global _pg_pool
    if _pg_pool is None:
        await _pg_connect()
    try:
        async with _pg_pool.cursor() as cur:
            # ⚠️⚠️⚠️ **时间下界 = 分块裁剪的关键**（见上面说明）
            #
            # ⚠️⚠️⚠️ **必须用 `ts >= %s`（传 datetime 参数）**，
            #   **不能用 `now() - make_interval(days => %s)`**！
            #
            # ## 实测（同一台服务器、同一份数据、同一个 psycopg）
            # ```
            # ts >= now() - make_interval(days => %s)  → 1931 ms  ❌
            # ts >= %s  （datetime 参数）                →   21 ms  ✅
            # ```
            #
            # ## 原因
            # `make_interval(days => $3)` 的**参数在计划期不可知**
            # ⇒ PG 无法把它折叠成常量 ⇒ **TimescaleDB 拿不到分块边界**
            # ⇒ **分块裁剪失效** ⇒ 每次扫全部 **1404 个分块**。
            #
            # ⚠️ 直接传 `datetime` 参数则 PG 能在计划期把它当常量
            #    ⇒ 分块裁剪生效 ⇒ **快 90 倍**。
            #
            # ⚠️ 与 `plan_cache_mode` 无关（实测 custom 计划下 A 仍 2186ms）。
            days = _KLINE_PG_WINDOW_DAYS.get(period, 120)
            since = datetime.now(timezone.utc) - timedelta(days=days)
            await cur.execute(
                """
                SELECT ts, o, h, l, c, v FROM md_kline
                WHERE code = %s AND period = %s AND ts >= %s
                ORDER BY ts DESC LIMIT %s
                """,
                (code, period, since, limit),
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
# K 线 PG 查询的时间窗口（天）—— 用于 TimescaleDB 分块裁剪
# --------------------------------------------------------------------------
#
# ⚠️⚠️ **2026-11-29 性能修复（P0）**
#
# `md_kline` 是 TimescaleDB 超表（实测 **1404 个分块**，1 天一个）。
# 查询若**没有时间范围** ⇒ TimescaleDB **无法裁剪分块**
# ⇒ 每次都要对 **1404 个分块各做一次索引扫描**
# ⇒ 实测单次 K 线查询 **873ms ~ 1.6 秒**（EXPLAIN ANALYZE 实测）。
#
# ⇒ 给每个周期配一个**够用的天数窗口**（多扫几个分块不要紧，
#    少返回 K 线才是问题）⇒ 分块裁剪后**快 40 倍**。
_KLINE_PG_WINDOW_DAYS = {
    "1m": 60,     # 6000 根 1m ≈ 20 个交易日 ⇒ 60 天绰绰有余
    "5m": 120,    # 6000 根 5m ≈ 60 个交易日
    "10m": 150,
    "15m": 180,
    "30m": 200,
    "60m": 250,
    "240m": 400,
    "1d": 500,    # 日 K 500 根 ≈ 2 年（用户要求「月K周K要 2 年数据」）
    "1w": 800,
    "1M": 1200,
}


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
        # ⚠️⚠️ **2026-11-28 修复** —— A 股的 `60m` 只有 **1 根**（PG 实测）
        #   ⇒ 再退到 **1m 基准**聚合（`1m` 是 A 股唯一完整的分钟周期）
        if len(agg) < min(limit, 10):
            agg1 = await _aggregate_from(code, "1m", _FOUR_H, limit)
            if len(agg1) > len(agg):
                agg = agg1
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


# --------------------------------------------------------------------------
# ⭐⭐⭐ **由 1m 聚合出 5m / 15m / 30m / 60m / 240m**（2026-11-28 修复）
# --------------------------------------------------------------------------
#
# ## 症状
# 前端「15分钟 / 30分钟 / 1小时 / 4小时」**只有 1 根 K 线**，
# 「五日」也几乎为空。
#
# ## 根因（PG 实测 2026-11-28）
# `md_kline` 里各周期的**行数分布极不均衡**：
#
# | period | A 股（`sh6`/`sz0`/`sz3`）行数 | 港股（`hk0`） | 美股（`gb_`） |
# |---|---|---|---|
# | `1m`    | **2,976 ~ 3,968 根/只** ✅ | 506 根/只 | 887 根/只 |
# | `5m`    | **1 根/只** ❌ | 1,631 根/只 | 2,340 根/只 |
# | `15m`   | **1 根/只** ❌ | 大量 | 大量 |
# | `30m`   | **1 根/只** ❌ | 大量 | 大量 |
# | `60m`   | **1 根/只** ❌ | 大量 | 大量 |
# | `1d`    | 500 根/只 ✅ | — | — |
#
# ⇒ **A 股的分钟线只有 `1m` 是完整的**，其它分钟周期只有 1 根（收盘那一根）。
# ⇒ 「五日」（5m）也几乎没有数据。
#
# ## 修法
# **用 `1m` 作为聚合基准**（所有市场都齐）⇒ 5m/15m/30m/60m/240m 全能算出来。
# 港美股优先用原生 5m（A 股没有才退回）。

# 目标周期 → 秒数
_DERIVE_TARGETS: dict[str, int] = {
    "5m": 300,
    "15m": 900,
    "30m": 1800,
    "60m": 3600,
    "240m": 14400,
}


async def _aggregate_from(code: str, base: str, secs: int, limit: int) -> list[dict]:
    """从 `base` 周期聚合出 `secs` 周期。

    ⚠️⚠️ **2026-11-29 性能修复** —— `need` 的计算有个**致命错误**。
    #
    # ## 原来
    # ```
    # need = limit * (secs // 60 if base == "1m" else secs // 300) + 32
    # ```
    # 当 `base == "1m"` 且 `secs == 14400`（4 小时）时：
    # ```
    # need = limit * (14400 // 60) = limit * 240
    # ```
    # ⇒ `limit=500` ⇒ **need = 120,000 根 1 分钟 K 线**！
    #   ⇒ PG 一次拉 12 万行 + Redis 一次拉 12 万个 member
    #   ⇒ **3.5 秒**（实测 `period=4h` 最慢）。
    #
    # 同样的问题出现在：
    # | 目标周期 | base=1m 时 need |
    # |---|---|
    # | 15m | limit × 15 = 7500 |
    # | 30m | limit × 30 = 15000 |
    # | 60m | limit × 60 = 30000 |
    # | 240m | limit × 240 = **120000** |
    #
    # ## 修法
    # 只取**实际需要**的基准根数，并加**上限**：
    # ```
    # ratio = secs // base_secs        # 需要多少根基准才能凑出 1 根目标
    # need  = min(limit * ratio + 32, MAX_BASE_BARS)
    # ```
    # `MAX_BASE_BARS = 6000` ⇒ 4 小时线最多扫 6000 根 1m（约 4 个交易日）
    # ⇒ **够画图**（4h × 6000/240 = 25 根），且**查询量降 20 倍**。
    """
    base_secs = 60 if base == "1m" else 300
    ratio = max(1, secs // base_secs)
    need = limit * ratio + 32
    # ⚠️ 上限：避免分钟级深挖时拉十几万行
    need = min(need, 6000)
    bars = await get_kline(code, base, need)
    pg = await get_kline_pg(code, base, need)
    if pg:
        merged: dict[int, dict] = {int(b["t"]): b for b in pg if b.get("t") is not None}
        for b in bars:
            if b.get("t") is not None:
                merged[int(b["t"])] = b
        bars = [merged[k] for k in sorted(merged)][-need:]
    if not bars:
        return []
    agg = aggregate_bars(bars, secs)
    return agg[-limit:] if limit > 0 else agg


async def get_kline_aggregated(code: str, period: str, limit: int) -> list[dict]:
    """**通用聚合取 K 线**：原生 → 5m 基准 → 1m 基准。

    ⚠️ A 股只有 `1m` 完整 ⇒ 5m 基准会返回 1 根 ⇒ 必须再退到 1m 基准。
    """
    secs = _DERIVE_TARGETS.get(period)
    if not secs:
        return []
    # ① 原生周期
    native = await get_kline(code, period, limit)
    pg_native = await get_kline_pg(code, period, limit)
    if pg_native:
        merged: dict[int, dict] = {int(b["t"]): b for b in pg_native if b.get("t") is not None}
        for b in native:
            if b.get("t") is not None:
                merged[int(b["t"])] = b
        native = [merged[k] for k in sorted(merged)][-limit:]
    if len(native) >= min(limit, 50):
        return native
    best = native
    # ② 5m 基准
    if period != "5m":
        from5 = await _aggregate_from(code, "5m", secs, limit)
        if len(from5) > len(best):
            best = from5
    # ③ 1m 基准（**A 股唯一完整的分钟基准**）
    from1 = await _aggregate_from(code, "1m", secs, limit)
    if len(from1) > len(best):
        best = from1
    return best


# --------------------------------------------------------------------------
# ⭐⭐ **周 K / 月 K —— 由日 K 聚合**（2026-11-28 修复）
# --------------------------------------------------------------------------
#
# ## 症状
# 前端「周K / 月K」在详情页**永远是空的**。
#
# ## 根因（PG 实测 2026-11-28）
# `md_kline` 表里的 period 只有 7 种：
# `60m / 5m / 1m / 15m / 1d / 30m / 10m`
# ⇒ **`1w`（周K）和 `1M`（月K）一行都没有**
# ⇒ `/market/kline?period=week` / `period=month` 恒返回 0 根。
#
# ## 修法
# 不去回填新数据（慢、占空间），而是**在读的时候由 `1d` 日 K 实时聚合**：
#   · `1w` —— 按 **自然周**（周一 00:00 起）聚合
#   · `1M` —— 按 **自然月**聚合
# 桶内：o = 第一根开、h = 最高、l = 最低、c = 最后一根收、v = 求和。

_WEEK_SECONDS = 7 * 86400


def _aggregate_daily(bars: list[dict], mode: str) -> list[dict]:
    """把日 K 聚合成周 K / 月 K。

    ⚠️ 时间戳是 **Unix 秒（UTC）**，但「自然周 / 自然月」要按**本地时区**
       （东八区）判定 ⇒ 先加 8 小时再分桶，桶起点再减回去。
    """
    if not bars:
        return []
    CN_OFFSET = 8 * 3600
    DAY = 86400
    out: list[dict] = []
    cur: dict | None = None
    cur_key: int | None = None
    for b in bars:
        ts = int(b["t"])
        local = ts + CN_OFFSET          # 「本地时间」的秒数
        local_day = local // DAY        # 本地自然日序号
        if mode == "week":
            # 自然周：从**周一** 00:00 起（1970-01-01 是周四 ⇒ +3 使周一=0）
            dow = (local_day + 3) % 7
            key = (local_day - dow) * DAY
        else:
            # 自然月：取本地时间所在月的 1 号 00:00
            dt = datetime.fromtimestamp(local, tz=timezone.utc)
            key = int(
                dt.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
                .timestamp()
            ) - CN_OFFSET
        if cur is None or key != cur_key:
            if cur is not None:
                out.append(cur)
            cur = {
                "t": key,
                "o": b["o"],
                "h": b["h"],
                "l": b["l"],
                "c": b["c"],
                "v": int(b.get("v") or 0),
            }
            cur_key = key
        else:
            cur["h"] = max(cur["h"], b["h"])
            cur["l"] = min(cur["l"], b["l"])
            cur["c"] = b["c"]
            cur["v"] += int(b.get("v") or 0)
    if cur is not None:
        out.append(cur)
    return out


async def get_kline_weekly(code: str, limit: int) -> list[dict]:
    """周 K —— 由 `1d` 日 K 聚合（库里没有原生 `1w`）。"""
    # 一周 5 根日 K ⇒ 想要 `limit` 根周 K 需要约 limit*7 根日 K
    need = min(limit * 7 + 30, 5000)
    bars = await get_kline(code, "1d", need)
    pg = await get_kline_pg(code, "1d", need)
    if pg:
        merged: dict[int, dict] = {int(b["t"]): b for b in pg if b.get("t") is not None}
        for b in bars:
            if b.get("t") is not None:
                merged[int(b["t"])] = b
        bars = [merged[k] for k in sorted(merged)][-need:]
    if not bars:
        return []
    agg = _aggregate_daily(bars, "week")
    return agg[-limit:] if limit > 0 else agg


async def get_kline_monthly(code: str, limit: int) -> list[dict]:
    """月 K —— 由 `1d` 日 K 聚合（库里没有原生 `1M`）。"""
    need = min(limit * 32 + 40, 5000)
    bars = await get_kline(code, "1d", need)
    pg = await get_kline_pg(code, "1d", need)
    if pg:
        merged: dict[int, dict] = {int(b["t"]): b for b in pg if b.get("t") is not None}
        for b in bars:
            if b.get("t") is not None:
                merged[int(b["t"])] = b
        bars = [merged[k] for k in sorted(merged)][-need:]
    if not bars:
        return []
    agg = _aggregate_daily(bars, "month")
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

    ⚠️⚠️ **2026-11-28 P0 性能 —— 不再用 `scan_iter`**。

    ## 问题

    `scan_iter(match="md:idx:*")` 会**遍历整个 Redis 库**（实测 20+ 万 key）
    ⇒ 单次 `/market/indices` 要 **5.2 秒**（浏览器实测），
    而响应本身只有 **2.7 KB** ⇒ 纯粹是 key 扫描拖慢的。

    ## 修法

    指数代码是**固定的 11 个**（`api/main.py` 的 `INDEX_CODES`）
    ⇒ 直接按 key `mget` ⇒ **一次往返**，实测 **< 10ms**。
    ⇒ 只有在固定清单全空时，才回退到 `scan_iter`（兜底，正常不会走）。
    """
    r = await redis_client.get()
    if codes:
        keys = [f"md:idx:{c}" for c in codes]
    else:
        # ⚠️ **固定清单优先**（11 个 key ⇒ 一次 mget，不扫全库）
        keys = [f"md:idx:{c}" for c in INDEX_CODES]
    vals = await r.mget(keys) if keys else []
    out: list[dict] = []
    for v in vals:
        if not v:
            continue
        try:
            out.append(json.loads(v))
        except json.JSONDecodeError:
            continue
    if out:
        return out
    # ⚠️ **兜底** —— 固定清单全空 ⇒ 才扫全库（兼容新增的指数）
    all_keys = [k async for k in r.scan_iter(match="md:idx:*")]
    if not all_keys:
        return []
    vals2 = await r.mget(all_keys)
    for v in vals2:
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
    raw_index = await r.hgetall("md:search")
    low = kw.lower()

    # ⭐⭐⭐ **2026-11-30 —— 搜索索引走进程内缓存**（TTL 30 秒）
    #
    # ## 为什么要改
    #
    # 原来每次搜索都 `HGETALL md:search`（**2 万多条**）+ 逐条 `json.loads`
    # ⇒ 实测 **400 ~ 830ms**（用户每敲一个字就等 0.8 秒）。
    #
    # ⇒ 改成进程内缓存 ⇒ 搜索变成**纯内存操作** ⇒ **< 5ms**。
    #
    # ⚠️ TTL 30 秒 —— 新股/改名会写进 `md:search`，不能缓存太久。
    index, alias_map = search_index.get_index(raw_index)

    # ---- ① **精确匹配别名**（`600519` / `00700` / `AAPL`）----
    #
    # ⚠️ 原来只有**前缀匹配** ⇒ 搜裸代码 / 美股 ticker **全部搜不到**
    #    （实测 8/15 失败；搜 `AAPL` 还会命中 `gb_aape` 等杠杆 ETF ⇒ 搜到错的）。
    #
    # ⇒ 先查别名表（**精确**）⇒ 命中就直接返回，不再走模糊匹配。
    exact_code = search_index.match_alias(low, alias_map)
    if exact_code:
        ent = index.get(exact_code)
        if ent and (not market or ent.get("mkt") == market):
            return await _search_items(r, [(exact_code, ent.get("name") or "")])

    # ---- ② 模糊匹配（代码前缀 / 名称包含）----
    picked: list[tuple[str, str, int]] = []   # (code, name, score)
    for code, ent in index.items():
        if market and ent.get("mkt") != market:
            continue
        name = ent.get("name") or ""
        score = search_index.score_match(code, name, low)
        if score < 0:
            continue
        picked.append((code, name, score))

    # ⭐ **按分数排序** ⇒ 精确度高的排前面（原来靠 Hash 顺序 ⇒ 结果乱）
    picked.sort(key=lambda x: (x[2], x[0]))
    picked = picked[:limit]

    if not picked:
        return []

    return await _search_items(r, [(c, n) for c, n, _ in picked])


async def _search_items(r, picked: list[tuple[str, str]]) -> list[dict]:
    """取价格快照 ⇒ 拼装搜索结果。

    ⚠️ 拆出来是为了让「精确匹配」和「模糊匹配」共用同一段拼装逻辑。
    """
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
        await _pg_connect()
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

    ⚠️⚠️ **只取「最近 N 小时」内的快照**（默认 **168 小时 = 7 天**）
       ⇒ 否则停更很久的股票会带着**几周前的涨跌幅**进排行榜 ⇒ 数据看着像假的。

    ⚠️⚠️⚠️ **2026-11-28 修复（P0）** —— 默认值从 **24 小时改成 168 小时（7 天）**。

    ## 症状（用户反馈）
    「市场涨跌 / 行业板块 / 热门股」**全是 0 / 空**。

    ## 根因
    `SNAPSHOT_FRESH_HOURS` 硬编码 **24 小时**，而 **CN / HK 市场的最后一笔
    行情是上一个交易日 15:30（CST）** ⇒ 到了周末（周六 17:00）已经过去
    **25.5 小时** ⇒ **100% 的 CN 快照被过滤掉** ⇒
      · `/market/distribution?market=CN` → `sampled: 0`，9 档全 0；
      · `/market/rank?market=CN` → `[]`；
      · `/market/sectors` → `[]`（板块成分股快照全空）。

    ## 修法
    1. 窗口放宽到 **7 天**（覆盖所有法定节假日，如国庆 / 春节最长 9 天；
       再加一条「窗口内没有就退回最新一条」的兜底）；
    2. **兜底**：窗口内查不到任何行时，**退回「不限时间的最新一条」**
       ⇒ 任何情况下都有行情快照可显示（宁可显示最后交易日的数据，
       也不显示空）。

    ## ⭐⭐⭐ **2026-11-30 —— 加 Redis 快路径（PG 路径实测 928ms）**

    ### 症状

    `/market/distribution?market=CN`（735 字节响应）实测 **928 ms**，
    外部更慢 ⇒ 页面「市场涨跌」卡片迟迟不出。

    ### 根因

    `DISTINCT ON (t.code) ... ORDER BY t.code, t.ts DESC` 要扫
    `md_tick` 超表 **7 天窗口**（实测 40 分钟就写了 23 万行 ⇒
    7 天 ≈ **160 万行**）⇒ 每个请求都重扫一遍。

    ### 修法

    **Redis 快照优先** —— 采集器已经在维护 `md:snap:{mkt}`
    （每个市场一个 Hash ⇒ 实测 `HGETALL` **75 ms**，含全部标的）。

    ⚠️ 快照里有 `change`（涨跌幅 %）—— 这正是 `distribution` /
       `rank` / `sectors` 唯一需要的字段 ⇒ **够用**。

    ⇒ 快照非空 ⇒ 直接用；快照空 ⇒ 退回 PG 慢路径（保底）。
    """
    # ⭐⭐ **Redis 快路径** —— 快照里有 `change`，够 `distribution`/`rank`/`sectors` 用
    snap_fast = await mget_market_snapshot(market)
    if snap_fast:
        out_fast: list[dict] = []
        for r in snap_fast:
            try:
                p = float(r.get("p") or 0)
                prev = float(r.get("prev") or 0)
                chg = r.get("change")
                if chg is None:
                    chg = round((p - prev) / prev * 100, 2) if prev else 0.0
                else:
                    chg = round(float(chg), 2)
                out_fast.append({
                    "code": r["code"],
                    "name": r.get("name") or "",
                    "mkt": r.get("mkt") or "",
                    "p": p,
                    "prev": prev,
                    "change": chg,
                    "d": 2,
                    "change_amount": round(p - prev, 4),
                    "volume": int(r.get("volume") or 0),
                    "amount": float(r.get("amount") or 0),
                    "amount_yi": round(float(r.get("amount") or 0) / 1e8, 4),
                    "turnover": float(r.get("turnover") or 0),
                    "t": int(r.get("t") or 0),
                })
            except (TypeError, ValueError, KeyError):
                continue
        if out_fast:
            return out_fast

    fresh_hours = int(os.getenv("SNAPSHOT_FRESH_HOURS", "168"))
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

            # ⚠️⚠️ **兜底**：窗口内一条都没有（长假 / 数据源停更）
            #   ⇒ 退回「不限时间的最新一条」，保证页面永远有行情快照。
            if not rows:
                log.warning(
                    "latest_snapshot: no rows within %sh (market=%s) => fallback to latest",
                    fresh_hours, market,
                )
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
                        ORDER BY t.code, t.ts DESC
                        """,
                        (market.upper(),),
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
                        ORDER BY t.code, t.ts DESC
                        """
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


async def us_symbols_with_names(
    limit: int = 300,
) -> tuple[list[str], dict[str, str]]:
    """取美股代码 + 中文名（**给 Yahoo 财报日历用**）。

    @return `(symbols, names)`
       - `symbols` = `['AAPL', 'MSFT', ...]`（大写纯代码，Yahoo 用）
       - `names`   = `{'AAPL': '苹果', ...}`

    ⚠️ **按成交额倒序**取 ⇒ 优先覆盖**活跃股**（活跃股才有财报日）。
    """
    conn = await _pg_conn()
    try:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT s.code, s.name
                FROM md_symbol s
                LEFT JOIN md_tick t ON t.code = s.code
                WHERE s.market = 'US'
                GROUP BY s.code, s.name
                ORDER BY max(COALESCE(t.amount, 0)) DESC
                LIMIT %s
                """,
                (limit,),
            )
            rows = await cur.fetchall()
        symbols: list[str] = []
        names: dict[str, str] = {}
        for r in rows:
            code = str(r.get("code") or "")
            if code.startswith("gb_"):
                code = code[3:]
            code = code.upper()
            if not code:
                continue
            symbols.append(code)
            nm = str(r.get("name") or "").strip()
            if nm:
                names[code] = nm
        return symbols, names
    except Exception as e:  # noqa: BLE001
        log.warning("us_symbols_with_names failed: %s", e)
        return [], {}


async def hk_symbols_with_names(
    limit: int = 200,
) -> tuple[list[str], dict[str, str]]:
    """取港股代码 + 中文名（**给 Yahoo 财报日历用**）。

    @return `(symbols, names)`
       - `symbols` = **Yahoo 港股代码**（`0700.HK` / `9988.HK`）
       - `names`   = `{'0700.HK': '腾讯控股', ...}`

    ⚠️ **我们库里的代码是 `hk00700`** ⇒ 要转成 Yahoo 的 `0700.HK`。
    ⚠️ **按成交额倒序**取 ⇒ 优先覆盖**活跃股**（活跃股才有财报日）。
    """
    conn = await _pg_conn()
    try:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT s.code, s.name
                FROM md_symbol s
                LEFT JOIN md_tick t ON t.code = s.code
                WHERE s.market = 'HK'
                GROUP BY s.code, s.name
                ORDER BY max(COALESCE(t.amount, 0)) DESC
                LIMIT %s
                """,
                (limit,),
            )
            rows = await cur.fetchall()
        symbols: list[str] = []
        names: dict[str, str] = {}
        for r in rows:
            code = str(r.get("code") or "").strip().lower()
            if not code.startswith("hk"):
                continue
            digits = code[2:]
            if not digits.isdigit():
                continue
            # `hk00700` → `0700.HK`（Yahoo 港股代码：**4 位** + `.HK`）
            # ⚠️ **5 位会 404 / 返回空**（实测 `00700.HK` ⇒ count=0）
            yahoo = f"{digits[-4:].zfill(4)}.HK"
            symbols.append(yahoo)
            nm = str(r.get("name") or "").strip()
            if nm:
                names[yahoo] = nm
        return symbols, names
    except Exception as e:  # noqa: BLE001
        log.warning("hk_symbols_with_names failed: %s", e)
        return [], {}


# --------------------------------------------------------------------------
# ⭐⭐⭐ **时间区间助手 + 分块裁剪修复**（2026-11-29）
# --------------------------------------------------------------------------
#
# ## 问题（资金流向慢的**真正根因**）
#
# `/market/fund-flow/stock?code=xxx` 实测 **2043 ms**，
# 而同样内容的查询**执行**只要 **28 ms** ⇒ **99% 的时间花在「规划」上**。
#
# ```
# Planning Time:  2366.738 ms   ← 规划
# Execution Time:   28.187 ms   ← 真正查数据
# Chunks excluded during startup: 1403
# ```
#
# ## 根因
#
# `md_kline` 是 **TimescaleDB 超表**，实测 **1404 个分块**（`chunk_time_interval = 7 天`
# ⇒ 每天都有新分块 ⇒ 1404 个）。
#
# 原 SQL 用 `(%s::date AT TIME ZONE 'Asia/Shanghai')` 把时间写成**表达式**：
#
# ```sql
# AND k.ts >= (%s::date AT TIME ZONE 'Asia/Shanghai')
# AND k.ts <  ((%s::date + INTERVAL '1 day') AT TIME ZONE 'Asia/Shanghai')
# ```
#
# ⇒ 即使开了 `plan_cache_mode = force_custom_plan`，
#    TimescaleDB 的**分块裁剪器也无法在规划期算出常量边界**
#    ⇒ 只能**运行时**逐个检查 **1403 个分块** ⇒ 2.4 秒。
#
# ## 修法（实测 2043 ms → 3.4 ms，快 600 倍）
#
# **在 Python 侧把日期算成绝对的 `timestamptz` 再传参**：
#
# ```python
# start, end = _cn_day_range("2026-11-27")   # → (datetime(…, tz=+08), …)
# ... AND k.ts >= %s AND k.ts < %s  , (code, start, end)
# ```
#
# ⇒ PG 拿到的是**常量** ⇒ 分块裁剪在**规划期**就能完成 ⇒ 只扫 1 个分块。
#
# ⚠️ **中国无夏令时** ⇒ 固定 `+08:00` 偏移**完全等价于** `Asia/Shanghai`。
#
# ⚠️ **为什么不能只靠 `force_custom_plan`** ——
#    该设置已在 `_pg_connect()` 里开着了（2026-11-29 早先的修复），
#    但它解决的是「generic plan 不含时间常量」，
#    解决不了「时间常量藏在 `AT TIME ZONE` 表达式里」⇒ 本次修复是**必需的补充**。

# 中国时区（**无夏令时** ⇒ 固定 +08:00 精确等价于 Asia/Shanghai）
_CN_TZ = timezone(timedelta(hours=8))


def _cn_day_range(day: str) -> tuple[datetime, datetime]:
    """把 `YYYY-MM-DD` 转成北京时间的**绝对区间** `[start, end)`。

    ⚠️ 用 `datetime.replace(tzinfo=+08:00)` 而**不是** `zoneinfo` ——
       中国自 1991 年起不再使用夏令时 ⇒ `+08:00` 恒等于 `Asia/Shanghai`，
       且**没有 tzdata 依赖**（容器里没装 tzdata 时 `zoneinfo` 会抛异常）。
    """
    d = datetime.strptime(day, "%Y-%m-%d").replace(tzinfo=_CN_TZ)
    return d, d + timedelta(days=1)


async def ticks_for_day(market: str, day: str) -> list[dict]:
    """取某市场某天的**1 分钟 K 线**（`md_kline` period='1m'）。
    ⚠️⚠️ **为什么用 1m K 线而不是 `md_tick`** ——
       `md_tick.ts` 是数据源的**成交时间**，在一次轮询周期内**不变**
       ⇒ 多次轮询撞同一个 (code, ts) ⇒ `ON CONFLICT` 覆盖成 1 行
       ⇒ 日内序列丢失 ⇒ 资金流算不出来。
       ⇒ `md_kline` 的 1m 是**真实的时间序列**（实测当天 52 万根）⇒ 才是对的源。

    ⇒ 每根 1m 的 `a`（成交额）与 `o/c` 的方向 ⇒ 主动买/卖金额。

    ⚠️⚠️ **2026-11-29 性能修复** —— 时间边界**在 Python 侧算好**再传参
       ⇒ TimescaleDB 能做**规划期分块裁剪** ⇒ 实测 **2043 ms → 3.4 ms**。
       （详见上方 `_cn_day_range` 的说明。）
    """
    start, end = _cn_day_range(day)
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
                  AND k.ts >= %s
                  AND k.ts < %s
                ORDER BY k.ts
                """,
                (market.upper(), start, end),
            )
            rows = await cur.fetchall()
        return [dict(r) for r in rows]
    except Exception as e:  # noqa: BLE001
        log.warning("ticks_for_day failed: %s", e)
        return []


async def daily_bars_for_day(market: str, day: str) -> list[dict]:
    """⭐⭐⭐ **取某市场某天的「日线」K 线**（`md_kline` period='1d'）。

    ## 为什么资金流改用日线（2026-11-30 用户决策）

    > 「以后直接在盘后用日线算不可以吗，不是更快吗。这个有必要分钟吗」

    ### 对比

    | | 分钟线（旧） | 日线（新） |
    |---|---|---|
    | CN 单日行数 | **134 万** | **5,581** |
    | 单次耗时 | **16 秒**（5 日 54 秒） | **< 0.5 秒** |
    | CLV 精度 | 每分钟算一次 ⇒ 噪声大 | 每天算一次 ⇒ **更贴近真实** |
    | 数据可靠性 | 依赖**实时采集**（2026-11-30 的 bug 源头） | 依赖**日线**（一直是干净的） |

    ⇒ 日线**又快又准**，且彻底摆脱「分钟线采集口径」这类问题。

    ### 口径不变

    CLV（收盘位置）算法**完全一致** —— 只是把「每分钟一根 bar」换成
    「每天一根 bar」⇒ `clv = (c - o) / (h - l)`、`buy_share = 0.5 + clv / 2`。
    4 档分位（超大单/大单/中单/小单）也照旧按**当日成交额分位**。

    ## 性能

    时间边界在 Python 侧算好 ⇒ TimescaleDB 规划期分块裁剪
    （与 `ticks_for_day` 同一套做法）。
    """
    start, end = _cn_day_range(day)
    conn = await _pg_conn()
    try:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT k.code, k.ts, k.o, k.h, k.l, k.c, k.v, k.a,
                       s.name, s.market AS mkt
                FROM md_kline k
                LEFT JOIN md_symbol s ON s.code = k.code
                WHERE k.period = '1d'
                  AND s.market = %s
                  AND k.ts >= %s
                  AND k.ts < %s
                """,
                (market.upper(), start, end),
            )
            rows = await cur.fetchall()
        return [dict(r) for r in rows]
    except Exception as e:  # noqa: BLE001
        log.warning("daily_bars_for_day failed: %s", e)
        return []


async def ticks_for_code_day(code: str, day: str) -> list[dict]:
    """⭐ **取单只票某天的 1 分钟 K 线**（`md_kline` period='1m'）。

    ## 为什么需要

    用户要求（2026-11-28）：「主力流入，散户流入，主力流出，散户流出」。

    ⇒ `/market/fund-flow` 只有**大盘**口径 ⇒ 个股页显示的是整个市场的分档
    ⇒ 必须提供**个股维度**的分档数据。

    ## 周末 / 节假日

    ⚠️ 周末查不到任何 1m K 线 ⇒ 调用方需要**回退到最近的交易日**
       （`/market/fund-flow` 已实现回退）。

    ⚠️⚠️ **2026-11-29 性能修复** —— 时间边界**在 Python 侧算好**再传参
       ⇒ 分块裁剪在**规划期**生效 ⇒ 实测 **2043 ms → 3.4 ms**。
       （详见上方 `_cn_day_range` 的说明。）
    """
    start, end = _cn_day_range(day)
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
                  AND k.code = %s
                  AND k.ts >= %s
                  AND k.ts < %s
                ORDER BY k.ts
                """,
                (code, start, end),
            )
            rows = await cur.fetchall()
        return [dict(r) for r in rows]
    except Exception as e:  # noqa: BLE001
        log.warning("ticks_for_code_day failed: %s", e)
        return []


async def trading_days_for_market(market: str, limit: int = 5) -> list[str]:
    """⭐⭐ **取某市场最近 N 个「有 1 分钟线」的交易日**（`YYYY-MM-DD`）。

    ## 为什么需要（2026-11-29）

    `/market/fund-flow?market=CN&days=N` 原来是**自然日回溯**
    ⇒ 周末的多个自然日落到同一天 ⇒ **重复计入**。

    ⇒ 这里直接问 PG「哪些天真的有数据」⇒ **每个交易日只出现一次**。

    ⚠️ **比逐日回溯快得多** —— 一次 `DISTINCT` 聚合（实测 6.5 ms）
    代替 N 次「查不到再回溯 7 次」的循环。
    """
    if limit <= 0:
        return []
    cutoff = datetime.now(_CN_TZ) - timedelta(days=30)
    conn = await _pg_conn()
    try:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT DISTINCT (k.ts AT TIME ZONE 'Asia/Shanghai')::date AS d
                FROM md_kline k
                JOIN md_symbol s ON s.code = k.code
                WHERE k.period = '1m'
                  AND s.market = %s
                  AND k.ts >= %s
                ORDER BY 1 DESC
                LIMIT %s
                """,
                (market.upper(), cutoff, limit),
            )
            rows = await cur.fetchall()
        out: list[str] = []
        for r in rows:
            d = r["d"]
            if isinstance(d, datetime):
                out.append(d.date().isoformat())
            elif d is not None:
                out.append(str(d))
        return out
    except Exception as e:  # noqa: BLE001
        log.warning("trading_days_for_market failed: %s", e)
        return []


async def trading_days_for_code(code: str, limit: int = 5) -> list[str]:
    """⭐⭐ **取某只票最近 N 个「有 1 分钟线」的交易日**（`YYYY-MM-DD`）。

    ## 为什么需要（2026-11-29）

    `/market/fund-flow/stock?code=xxx&days=5` 原来的实现是
    **「自然日回溯」**：

    ```python
    for i in range(days):
        d = today - timedelta(days=i)      # ← 自然日！
        bars = await ticks_for_code_day(code, d)
        if not bars:                        # 周末 ⇒ 回溯到最近有数据的日
            for back in range(1, 8):
                probe = d - timedelta(days=back)
                ...
    ```

    ⇒ **致命 bug**：回溯时**没有推进 `d`** ⇒ 周末的 3 天全部落到**同一天**
    ⇒ 该日的数据被**重复计入 3 次**。

    ## 实测（修复前，2026-11-29 周末）

    ```
    GET /market/fund-flow/stock?code=sh600519&days=5
    → trend: [
        {"date":"2026-11-25","net":9.0482},
        {"date":"2026-11-26","net":-0.9568},
        {"date":"2026-11-27","net":1.2571},
        {"date":"2026-11-27","net":1.2571},   ← 重复！
        {"date":"2026-11-27","net":1.2571},   ← 重复！
      ]
    → inflow: 238.37 亿（真实约 59 亿 ⇒ **大了 4 倍**）
    ```

    ⇒ 「5 日」的成交额 / 净额 / 分档全部**虚高 4 倍** ⇒ 图表也是错的。

    ## 修法

    **先查出「最近 N 个真正有数据的交易日」**，再对这 N 天**各查一次**
    （或一次性查区间再按天分组）⇒
    ① 每个交易日**只出现一次**；
    ② 分档 / 成交统计口径**正确**。

    ⚠️ 实测单日查询只要 **3.4 ms** ⇒ 查 5 天完全没问题。
    """
    if limit <= 0:
        return []
    # 往前多留 30 天余量（覆盖长假）
    cutoff = datetime.now(_CN_TZ) - timedelta(days=30)
    conn = await _pg_conn()
    try:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT DISTINCT (ts AT TIME ZONE 'Asia/Shanghai')::date AS d
                FROM md_kline
                WHERE period = '1m'
                  AND code = %s
                  AND ts >= %s
                ORDER BY 1 DESC
                LIMIT %s
                """,
                (code, cutoff, limit),
            )
            rows = await cur.fetchall()
        out: list[str] = []
        for r in rows:
            d = r["d"]
            if isinstance(d, datetime):
                out.append(d.date().isoformat())
            elif d is not None:
                out.append(str(d))
        return out
    except Exception as e:  # noqa: BLE001
        log.warning("trading_days_for_code failed: %s", e)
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

    ⚠️⚠️ **2026-11-28 性能修复（P0）—— 加 Redis 缓存（TTL 5 分钟）**。

    实测：首次 **10.6 秒**（335 个 universe 的 REST 拉取 + PG 查询）
    ⇒ 前端 15 秒超时边缘 ⇒ 板块区经常「加载中…」。

    ⇒ 现在：结果写 Redis `md:sectors:{level}`（TTL 300s）⇒ 第二次 **< 50ms**。
    """
    # ---- ① Redis 缓存 ----
    r = await redis_client.get()
    cache_key = f"md:sectors:{level}"
    try:
        raw = await r.get(cache_key)
        if raw:
            return json.loads(raw)
    except Exception as e:  # noqa: BLE001
        log.debug("sector list redis get failed: %s", e)

    out = await _sector_list_uncached(level)

    # ---- ② 写 Redis ----
    if out:
        try:
            await r.set(cache_key, json.dumps(out, ensure_ascii=False), ex=300)
        except Exception as e:  # noqa: BLE001
            log.debug("sector list redis set failed: %s", e)
    return out


async def _sector_list_uncached(level: str = "1") -> list[dict]:
    """行业板块列表（**真实计算**，不走缓存）。"""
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
        # ⚠️⚠️ **2026-11-28 改成交额加权**（与 `sector_detail` 同口径）
        #   原来等权平均 ⇒ 一只 20cm 涨停股把板块拉到 +10.98%（与真实板块指数不符）
        total_amt = sum(r.get("amount") or 0 for r in rows)
        changes = [r["change"] for r in rows]
        if total_amt > 0:
            avg = round(
                sum((r.get("amount") or 0) * r["change"] for r in rows) / total_amt, 2
            )
        else:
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
    """一次 PG 查询拿一批代码的最新快照。

    ⚠️⚠️ **2026-11-28 修复（P0）** —— 24 小时窗口改为 **168 小时（7 天）**。
       周末 / 节假日时 CN / HK 的最后一笔行情已超 24 小时 ⇒
       板块成分股快照全空 ⇒ `/market/sectors` 返回 `[]`。
       与 `latest_snapshot()` 同一口径。
    """
    if not codes:
        return []
    fresh_hours = int(os.getenv("SNAPSHOT_FRESH_HOURS", "168"))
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
                  AND t.ts > now() - make_interval(hours => %s)
                ORDER BY t.code, t.ts DESC
                """,
                (codes, fresh_hours),
            )
            rows = await cur.fetchall()
            # ⚠️ 兜底：窗口内无数据 ⇒ 退回「不限时间的最新一条」
            if not rows:
                await cur.execute(
                    """
                    SELECT DISTINCT ON (t.code)
                           t.code, t.last AS p, t.prev, t.chg, t.amount, t.volume, s.name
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
    # ⚠️⚠️ **2026-11-28 改成交额加权口径**（用户反馈「板块涨跌幅 +10.98% 明显不对」）
    #
    # ## 原来
    # **等权平均**（318 只成分股的涨跌幅算术平均）
    # ⇒ 电子板块一只 20cm 涨停股就把整个板块拉到 +10.98%
    # ⇒ 与真实申万电子指数（+1.8%）完全不符。
    #
    # ## 现在
    # **成交额加权** —— 大市值 / 高成交额的票说话，更接近真实板块指数。
    # ⇒ 没有成交额数据时**退回等权**（保底可用）。
    total_amt = sum(r.get("amount") or 0 for r in rows)
    if total_amt > 0:
        avg = round(
            sum((r.get("amount") or 0) * r["change"] for r in rows) / total_amt, 2
        )
    else:
        avg = round(sum(changes) / len(changes), 2) if changes else 0.0
    # ⚠️ **净流入** —— 前端契约是**字符串带单位**（`+35.6亿`）
    #   原来返回裸 float ⇒ 页面显示 `3556.204186`（无单位、无小数位）
    inflow_yi = (
        sum(r.get("amount") or 0 for r in rows if r["change"] > 0)
        - sum(r.get("amount") or 0 for r in rows if r["change"] < 0)
    ) / 1e8
    return {
        "name": name,
        "change": avg,
        "leader": leader.get("name") or "",
        "up": up,
        "down": down,
        # ⚠️ 净流入 —— **格式化后的字符串**（带正负号 + 亿单位 + 1 位小数）
        "inflow": f"{inflow_yi:+.1f}亿",
        # ⚠️ 保留原始数值（前端可选）
        "inflowValue": round(inflow_yi, 4),
        "stocks": [
            {"code": r["code"], "name": r["name"], "price": r["price"],
             "change": r["change"]}
            for r in sorted(rows, key=lambda x: x["change"], reverse=True)
        ],
    }
