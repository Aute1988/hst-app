"""
PostgreSQL / TimescaleDB 落库。

## 设计要点

1. **不阻塞行情** —— 采集端只 `enqueue()`，落库由本模块的独立 worker 消费。
2. **批量写** —— 每批最多 1000 行，用 `executemany` + 单事务。
3. **只写变化的 tick** —— 由调用方（collector）比对 `last` 后决定是否入队。
4. **幂等** —— 主键 `(code, ts)`，重复写用 `ON CONFLICT DO UPDATE`。

## 环境变量

- `PG_URL` —— 默认 `postgresql://md:md@postgres:5432/market`
- `PG_WRITE_TICK` —— **是否写 `md_tick`**（默认 **0 = 关**，见下方说明）
"""
from __future__ import annotations

import asyncio
import logging
import os
import time
from typing import Any

import psycopg
from psycopg.rows import dict_row

log = logging.getLogger("pgwriter")

PG_URL = os.getenv("PG_URL", "postgresql://md:md@postgres:5432/market")

# --------------------------------------------------------------------------
# ⭐⭐⭐ **是否写 `md_tick`（2026-11-30 默认关）**
# --------------------------------------------------------------------------
#
# ## 背景（事故复盘）
#
# 2026-11-29 晚上给 `md_tick` 补了 `its` 列（此前该列缺失 ⇒ **写入一直失败**）。
# 补上之后写入「成功」了 ⇒ 立刻暴露出一个**被失败掩盖的严重性能问题**：
#
# ```
# 09:00 → 09:40（40 分钟）写入 231,259 行
# ```
#
# ⚠️ **开盘前集合竞价**时 A 股几乎每只票都在变（`poll-CN: 5581 rows, 4560 changed`）
# ⇒ 每 5 秒要往 `md_tick` 塞 5000+ 行
# ⇒ 而 `md_tick` 是 **TimescaleDB hypertable + columnstore**
#    ⇒ 每批写入都要跨 14 个 chunk + 触发压缩策略
# ⇒ **单批写入从「瞬间失败」变成「长时间占用 PG 连接」**
# ⇒ Redis 连接池被打满 ⇒ 全站报 `Too many connections`
# ⇒ `/market/quotes?market=CN&light=1` 从 **190 ms 劣化到 36,583 ms**
#
# ## 为什么默认关
#
# `md_tick` 的**实际用途很窄**：
# - 只用于「最新快照」的分析（涨跌分布 / 排行榜）
# - 而这些**现在都由 Redis 快照**（`md:snap:{mkt}`）承担 ⇒ **PG 这份是冗余的**
# - K 线（`md_kline`）才是资金流/回测的真正数据源 ⇒ **必须保留**
#
# ⇒ 所以：**关掉 tick 写入，保留 kline 写入**。
# ⇒ 需要时用 `PG_WRITE_TICK=1` 打开（但要注意 PG 压力）。
PG_WRITE_TICK = os.getenv("PG_WRITE_TICK", "0") not in ("0", "", "false", "False")

# 队列最大长度（背压保护 —— 满了就丢最老的，绝不阻塞行情）
MAX_QUEUE = 20000
BATCH_SIZE = 1000
FLUSH_INTERVAL = 2.0  # 秒


class PGWriter:
    """异步批量落库器。"""

    def __init__(self, url: str = PG_URL):
        self._url = url
        self._conn: psycopg.AsyncConnection | None = None
        self._q: asyncio.Queue = asyncio.Queue(maxsize=MAX_QUEUE)
        self._task: asyncio.Task | None = None
        self._running = False
        self.dropped = 0

    # ---------------- 连接 ----------------

    async def connect(self):
        if self._conn is None or self._conn.closed:
            self._conn = await psycopg.AsyncConnection.connect(
                self._url, autocommit=False, row_factory=dict_row
            )
            log.info("postgres connected")
        return self._conn

    async def _reset(self):
        """连接坏掉时重建（事务 aborted 后必须重连，否则后续全挂）。"""
        try:
            if self._conn is not None:
                await self._conn.close()
        except Exception:  # noqa: BLE001
            pass
        self._conn = None
        return await self.connect()

    async def close(self):
        self._running = False
        if self._task:
            self._task.cancel()
        if self._conn:
            await self._conn.close()
            self._conn = None

    # ---------------- 队列 ----------------

    async def enqueue_tick(self, rows: list[dict]):
        """入队一批 tick。队列满则丢弃（保行情优先）。

        ⚠️⚠️ **2026-11-30** —— `PG_WRITE_TICK=0`（默认）时**直接丢弃**，
        **不入队**（入队也没用，只是白白占着队列）。
        见文件头 `PG_WRITE_TICK` 的说明。
        """
        if not rows:
            return
        if not PG_WRITE_TICK:
            return
        try:
            self._q.put_nowait(("tick", rows))
        except asyncio.QueueFull:
            self.dropped += len(rows)
            log.warning("pg queue full, dropped %d rows", len(rows))

    async def enqueue_kline(self, rows: list[tuple]):
        """
        入队一批 K 线。

        ⚠️ `rows` 来自 collector，格式是
           `(code, period, ts, o, h, l, c, v, a)`
           而表 `md_kline` 的列序是
           `(ts, code, period, o, h, l, c, v, a)`
           ⇒ 这里做一次重排（否则 code 会被当成 ts 写进去）。
        """
        if not rows:
            return
        reordered = [
            (ts, code, period, o, h, l, c, v, a)
            for (code, period, ts, o, h, l, c, v, a) in rows
        ]
        try:
            self._q.put_nowait(("kline", reordered))
        except asyncio.QueueFull:
            self.dropped += len(rows)

    # ---------------- worker ----------------

    async def start(self):
        self._running = True
        self._task = asyncio.create_task(self._run())
        log.info("pg writer started")

    async def _run(self):
        while self._running:
            try:
                item = await asyncio.wait_for(self._q.get(), timeout=FLUSH_INTERVAL)
            except asyncio.TimeoutError:
                continue
            except asyncio.CancelledError:
                break

            kind, rows = item
            batch = [rows]
            # 尽量攒批（不等满，超时即刷）
            deadline = time.time() + 0.5
            while len(batch) < BATCH_SIZE and time.time() < deadline:
                try:
                    kind2, rows2 = self._q.get_nowait()
                except asyncio.QueueEmpty:
                    break
                if kind2 == kind:
                    batch.append(rows2)
                else:
                    # 类型不同 ⇒ 放回去（简单处理：按类型分别处理）
                    await self._flush(kind, [r for b in batch for r in b])
                    batch = [rows2]
                    kind = kind2

            flat = [r for b in batch for r in b]
            await self._flush(kind, flat)

    async def _flush(self, kind: str, rows: list[Any]):
        if not rows:
            return
        # ⚠️⚠️ **2026-11-30** —— `md_tick` 写入**默认关闭**
        #
        # 见文件头 `PG_WRITE_TICK` 的说明：
        # 开盘前集合竞价时每 5 秒要写 5000+ 行 tick ⇒ 把 PG 连接占死
        # ⇒ Redis 连接池耗尽 ⇒ 全站 `Too many connections`
        # ⇒ `/market/quotes?light=1` 从 190 ms 劣化到 36.5 秒。
        #
        # ⇒ **直接丢弃**（不报错、不阻塞）—— 行情数据本身在 Redis 里。
        if kind == "tick" and not PG_WRITE_TICK:
            return
        conn = await self.connect()
        t0 = time.time()
        try:
            async with conn.transaction():
                # ⚠️ psycopg3 的 AsyncConnection **没有** executemany
                #    ⇒ 必须用 cursor.executemany
                async with conn.cursor() as cur:
                    if kind == "tick":
                        await cur.executemany(
                            """
                            INSERT INTO md_tick (ts, code, last, prev, open, high, low,
                                                 volume, amount, chg, its)
                            VALUES (to_timestamp(%s), %s, %s, %s, %s, %s, %s, %s, %s, %s, now())
                            ON CONFLICT (code, ts) DO UPDATE SET
                                last = EXCLUDED.last, prev = EXCLUDED.prev,
                                open = EXCLUDED.open, high = EXCLUDED.high,
                                low = EXCLUDED.low, volume = EXCLUDED.volume,
                                amount = EXCLUDED.amount, chg = EXCLUDED.chg,
                                its = EXCLUDED.its
                            """,
                            [
                                (
                                    r.get("t"), r.get("code"), r.get("p"), r.get("prev"),
                                    r.get("open"), r.get("high"), r.get("low"),
                                    r.get("volume"), r.get("amount"),
                                    r.get("change"),
                                )
                                for r in rows
                            ],
                        )
                    elif kind == "kline":
                        await cur.executemany(
                            """
                            INSERT INTO md_kline (ts, code, period, o, h, l, c, v, a)
                            VALUES (to_timestamp(%s), %s, %s, %s, %s, %s, %s, %s, %s)
                            ON CONFLICT (code, period, ts) DO UPDATE SET
                                o = EXCLUDED.o, h = EXCLUDED.h, l = EXCLUDED.l,
                                c = EXCLUDED.c, v = EXCLUDED.v, a = EXCLUDED.a
                            """,
                            rows,
                        )
            await conn.commit()
            log.debug("flush %s %d rows in %dms", kind, len(rows), int((time.time() - t0) * 1000))
        except Exception as e:  # noqa: BLE001
            log.exception("flush %s failed: %s", kind, e)
            try:
                await conn.rollback()
            except Exception:
                # ⚠️ rollback 也失败 ⇒ 事务已废 ⇒ 重建连接
                try:
                    await self._reset()
                except Exception:
                    pass

    # ---------------- 标的元数据 ----------------

    async def upsert_symbols(self, rows: list[dict]):
        if not rows:
            return
        conn = await self.connect()
        try:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.executemany(
                        """
                        INSERT INTO md_symbol (code, src_symbol, name, market, exch, type, is_index, updated_at)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, now())
                        ON CONFLICT (code) DO UPDATE SET
                            src_symbol = EXCLUDED.src_symbol, name = EXCLUDED.name,
                            market = EXCLUDED.market, exch = EXCLUDED.exch,
                            type = EXCLUDED.type, is_index = EXCLUDED.is_index,
                            updated_at = now()
                        """,
                        [
                            (
                                r["code"], r["src_symbol"], r.get("name"), r.get("market"),
                                r.get("exch"), r.get("type"), r.get("is_index", False),
                            )
                            for r in rows
                        ],
                    )
            await conn.commit()
        except Exception as e:  # noqa: BLE001
            log.exception("upsert_symbols failed: %s", e)
            try:
                await conn.rollback()
            except Exception:
                try:
                    await self._reset()
                except Exception:
                    pass

    async def log_ingest(self, source: str, rows: int, changed: int, elapsed_ms: int, note: str = ""):
        try:
            conn = await self.connect()
            async with conn.cursor() as cur:
                await cur.execute(
                    "INSERT INTO md_ingest_log (source, rows, changed, elapsed_ms, note) "
                    "VALUES (%s, %s, %s, %s, %s)",
                    (source, rows, changed, elapsed_ms, note),
                )
            await conn.commit()
        except Exception as e:  # noqa: BLE001
            log.debug("log_ingest failed: %s", e)


pg_writer = PGWriter()
