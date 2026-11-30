"""
采集进程 —— 数据源 → 归一化 → Redis → PG。

## 两条通道

| 通道 | 频率 | 作用 |
|---|---|---|
| ① **WS 推送** | 秒级 | 用户实际看到的实时性 |
| ② **REST 全市场快照** | 每 `POLL_INTERVAL` 秒 | 补漏 + 校正 + **保证「5 秒一更新」** |

⚠️ **实测约束**（2026-11-27）：
`GET /v1/quotes?universes=CN_Equity_A,CN_ETF,HK_Equity,US_Equity`
→ **38 秒 / 22503 行 / 8MB**。

⇒ **全市场轮询不可能 5 秒一轮**（数据源侧就来不及）。
⇒ 策略：
   - **主通道 = WS 推送**（秒级，覆盖全部标的）
   - **轮询兜底 = 分市场分批**（CN / HK / US 各自一轮，CN 约 3~5 秒）
   - 每轮**只写变化的 tick**（比对 Redis 里的 `last`）

## 进程结构

```
main()
 ├── _sync_universe_loop()    每日刷新标的池
 ├── _ws_loop()               WS 订阅（独立线程，阻塞）
 └── _poll_loop()             REST 分市场轮询兜底
```
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import signal
import sys
import threading
import time
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import datasource as ds  # noqa: E402
import index_crawler as idxc  # noqa: E402
import kline_builder as kb  # noqa: E402
import normalizer as nz  # noqa: E402
import preagg_fund_flow  # noqa: E402
import writer  # noqa: E402
from pg_writer import pg_writer  # noqa: E402
from symbol_map import is_index_code, keep_symbol, src_to_back  # noqa: E402

# --------------------------------------------------------------------------
# 指数白名单 —— 指数不落在「主板/科创/创业/北交」四个代码前缀里
# ⇒ 必须单独保，否则会被范围过滤误删。
# --------------------------------------------------------------------------
INDEX_WHITELIST = {
    # 沪市
    "000001.SH",   # 上证指数
    "000300.SH",   # 沪深300
    "000905.SH",   # 中证500
    "000016.SH",   # 上证50
    "000688.SH",   # 科创50
    # 深市
    "399001.SZ",   # 深证成指
    "399006.SZ",   # 创业板指
    "399005.SZ",   # 中小100
    "399106.SZ",   # 深证综指
}

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
log = logging.getLogger("collector")

# 分市场轮询间隔（秒）—— 实测 CN 一轮约 3~5 秒
POLL_INTERVAL = {
    "CN": int(os.getenv("POLL_INTERVAL_CN", "5")),
    "HK": int(os.getenv("POLL_INTERVAL_HK", "10")),
    "US": int(os.getenv("POLL_INTERVAL_US", "10")),
}

# --------------------------------------------------------------------------
# ⭐⭐ **TickFlow WS 订阅限额**（2026-11-28 精确实测）
# --------------------------------------------------------------------------
#
# ## 实测结论（用**真实存在**的 15,157 只股票代码）
#
# | 场景 | 结果 |
# |---|---|
# | 1 连接，quotes 200 + depth 0（unique 200） | ✅ 收到 200 |
# | 1 连接，quotes 100 + depth 100（unique 200） | ✅ 收到 100 |
# | 1 连接，quotes 150 + depth 50（unique 200） | ✅ 收到 150 |
# | 1 连接，quotes 200 + depth 200（**同一批**，unique 200） | ✅ 收到 200 |
# | 1 连接，quotes 100 + depth 101（**unique 201**） | ❌ `exceeded max 200 symbols (total unique: 201)` |
# | 1 连接，quotes 200 + depth 1（unique 201） | ❌ 同上 |
# | 1 连接，quotes 300 | ❌ `exceeded max 200 symbols (total unique: 300)` |
# | **2 连接，各 150（合计 300 unique）** | ✅ **两个都收到 150，零报错** |
# | **2 连接，各 200 + 各自 depth 40（合计 400 unique）** | ✅ **两个都收到 200** |
# | **3 连接，各 100 + depth 20（合计 300 unique）** | ✅ **三个都收到 100** |
#
# ## ⇒ 两条关键结论
#
# 1. **限额是「每连接 200 个 unique symbol」，不是「每账户 200」。**
#    ⇒ **开多条连接就能线性扩容** ⇒ 多个用户看不同的股**完全可以满足**。
# 2. **quotes 和 depth 共享同一个 200 配额**（按 union 计）。
#    ⇒ 一个连接里：quotes 200 只 ⇒ depth 只能订这 200 只里的。
#
# ## ⚠️ 之前「depth 上限 15」的结论是**错的**
#
# 当时用的是**假代码**（`000001.US` / `00700.HK` 这种不存在于数据源的代码），
# 数据源对无效 depth 代码的响应是「静默停推整条流」⇒ 被误判成 15 的上限。
# ⇒ 现在用真实代码实测：**单连接 200 个 depth 完全正常**。
#
# ## 架构决策（2026-11-28）
#
# ⇒ 用**连接池**（多条 WS 连接）承载按需订阅：
#    - 每条连接最多 200 个 unique symbol（内部再分 quotes / depth 配额）
#    - 需要更多 ⇒ **自动加连接**
#    - 连接空闲 ⇒ **自动回收**
WS_SYMBOLS_PER_CONN = int(os.getenv("WS_SYMBOLS_PER_CONN", "200"))
# 单连接内 quotes / depth 的分配（两者共享 200 配额）
WS_QUOTES_PER_CONN = int(os.getenv("WS_QUOTES_PER_CONN", "150"))
WS_DEPTH_PER_CONN = int(os.getenv("WS_DEPTH_PER_CONN", "50"))
# 连接池上限（防御性）
WS_MAX_CONNS = int(os.getenv("WS_MAX_CONNS", "20"))
# 空闲连接回收（秒）
WS_CONN_IDLE_TTL = int(os.getenv("WS_CONN_IDLE_TTL", "120"))

# 全局状态
_state = {
    "last_values": {},       # code -> last_price（用于判断变化）
    "last_cums": {},         # code -> (cum_vol, cum_amt) ⚠️ 2026-11-30：累计值转增量用
    "klines": defaultdict(dict),   # code -> {period: (o,h,l,c,v,a)}
    "universe": defaultdict(set),  # market -> set(code)
    "symbols": {},           # code -> meta
    "last_quotes": {},       # code -> 最新快照（算成交额，挑选盘口标的）
    "depth_subs": set(),     # ⭐ 按需盘口订阅（前端打开页面才加进来）
    "ws_alive": False,
    "ws_last_msg": 0.0,
    "poll_last": 0.0,
    "ws_reconnect": False,   # ⭐ 按需盘口列表变化 ⇒ WS 线程重连
}

_stop = threading.Event()


# --------------------------------------------------------------------------
# 标的池
# --------------------------------------------------------------------------

async def sync_universe():
    """拉标的清单 → 写 Redis / PG。"""
    log.info("syncing universe ...")
    try:
        rows = ds.Datasource().fetch_universe_symbols()
    except Exception as e:  # noqa: BLE001
        log.exception("fetch_universe_symbols failed: %s", e)
        return

    by_market: dict[str, set[str]] = defaultdict(set)
    meta_rows: list[dict] = []

    for it in rows:
        sym = it.get("symbol") or ""
        if not sym:
            continue
        region = (it.get("region") or "CN").upper()
        # ⚠️ 范围过滤：A 股只要主板 + 科创板 + 创业板 + 北交所 四个板块
        #    （指数单独由 INDEX_WHITELIST 兜底 —— 它们不在这四个前缀里）
        if not keep_symbol(sym, region) and sym not in INDEX_WHITELIST:
            continue
        code = src_to_back(sym)
        market = region
        by_market[market].add(code)
        meta_rows.append(
            {
                "code": code,
                "src_symbol": sym,
                "name": it.get("name") or "",
                "market": market,
                "exch": None,
                "type": it.get("type") or "",
                "is_index": is_index_code(code),
            }
        )
        _state["symbols"][code] = meta_rows[-1]

    for market, codes in by_market.items():
        await writer.set_universe(market, codes)
        # ⚠️ 必须同时写进 _state —— WS 线程靠它来订阅
        _state["universe"][market] = set(codes)
        log.info("universe %s: %d codes", market, len(codes))

    await writer.cache_symbol_meta(meta_rows)
    await pg_writer.upsert_symbols(meta_rows)
    log.info("universe synced: %d symbols total", len(meta_rows))

    # ⚠️⚠️ **必须先拉一次快照** —— WS 线程要用成交额挑「最活跃的 15 只」订阅盘口
    #   （深度订阅上限 15 个；`last_quotes` 为空 ⇒ depth 订阅 0 个 ⇒ 盘口全空）
    try:
        snap = ds.Datasource().fetch_universe_quotes()
        seeded = 0
        for t in snap:
            sym = t.get("symbol") or ""
            if not sym or not keep_symbol(sym, (t.get("region") or "CN").upper()):
                continue
            q = nz.normalize_quote(t)
            if not q.get("code"):
                continue
            _state["last_quotes"][q["code"]] = q
            seeded += 1
        log.info("seeded %d quotes for depth ranking", seeded)
    except Exception as e:  # noqa: BLE001
        log.warning("seed quotes for depth ranking failed: %s", e)


async def sync_universe_loop():
    while not _stop.is_set():
        await sync_universe()
        # 每日一次（标的池变化不频繁）
        for _ in range(6 * 3600):
            if _stop.is_set():
                return
            await asyncio.sleep(600)


# --------------------------------------------------------------------------
# K 线聚合
# --------------------------------------------------------------------------

def _agg_klines(quotes: list[dict]) -> list[tuple]:
    """把 tick 并入各周期 K 线，返回待写的行。

    ⚠️⚠️⚠️ **2026-11-30 P0 —— A 股资金流差 1.8 万倍的根因**。

    ## 根因

    数据源（tickflow）给的 `volume` / `amount` **对所有市场都是「当日累计值」**
    （实测 `sh600519`：1m K 最后一根 `v=4775400` 与 `/market/quotes` 当日
    `volume=4775400` **完全吻合**）。

    老代码对 **A 股**用「桶内求和」⇒ 每轮轮询（5 秒一次）把当日累计值**再加一遍**
    ⇒ `a` 放大上万倍 ⇒ `/market/fund-flow?market=CN` 算出 **70 万亿**
    （老后端同期只有 **-37.89 亿**）。

    ## 修法

    **先累计转增量（`kb.delta_of`），再桶内求和** ⇒ 一天的分钟线求和 == 当日真实成交额。
    """
    rows: list[tuple] = []
    last_cums = _state["last_cums"]
    for q in quotes:
        code = q.get("code")
        ts = q.get("t") or 0
        price = q.get("p") or 0.0
        vol = q.get("volume") or 0
        amt = q.get("amount") or 0.0
        if not code or ts <= 0 or price <= 0:
            continue

        # ⭐ **累计值 → 增量**（所有市场统一；2026-11-30 P0）
        dv, da = kb.delta_of(last_cums.get(code), int(vol), float(amt), ts)
        last_cums[code] = (int(vol), float(amt), ts)

        buckets = _state["klines"][code]
        for period, sec in kb.PERIOD_SECONDS.items():
            bts = kb.bucket_ts(ts, period)
            key = str(bts)
            prev = buckets.get(key)
            new = kb.merge_into(prev, (bts, price, dv, da), cumulative=False)
            buckets[key] = new
            o, h, l, c, v, a = new
            rows.append((code, period, bts, o, h, l, c, v, a))

            # 只保留最近 600 个桶
            if len(buckets) > kb.KEEP_BARS[period] + 50:
                for old in sorted(buckets.keys())[: len(buckets) - kb.KEEP_BARS[period]]:
                    buckets.pop(old, None)

    return rows


# --------------------------------------------------------------------------
# ⭐⭐ **全市场快照缓存 —— 周期性全量重建**（2026-11-29）
# --------------------------------------------------------------------------
#
# ## 为什么需要
#
# `md:snap:{mkt}` 是**增量**更新的（只写 `changed`）⇒ 万一这个 Hash
# 被 Redis 重启 / `allkeys-lru` 驱逐 / 采集器崩溃重启 ⇒
# **缺失的票永远回不来**（它们的 `last_values` 已在内存里 ⇒ 不再进 `changed`）
# ⇒ 快照会**慢慢缺数据**。
#
    # ⇒ 每 `SNAPSHOT_REBUILD_INTERVAL` 秒，用内存里的 `last_quotes`（**全量**）
    #   **重刷一遍**整个 Hash ⇒ 永远完整。
    #
    # ⚠️ 间隔不能太短（全量 2 万条 × 60 字 ≈ 1.3 MB / 次）⇒ 默认 60 秒。

SNAPSHOT_REBUILD_INTERVAL = int(os.getenv("SNAPSHOT_REBUILD_INTERVAL", "60"))
_state["snapshot_rebuilt_at"] = 0.0


def _maybe_rebuild_snapshot() -> None:
    """到点就把「全市场快照 Hash」重刷一遍（自愈）。

    ⚠️ 用 `asyncio.create_task` 而不是 `await` ——
       这是**周期性维护任务**，不该阻塞行情处理主流程。
    """
    now = time.time()
    last = _state.get("snapshot_rebuilt_at") or 0.0
    if now - last < SNAPSHOT_REBUILD_INTERVAL:
        return
    _state["snapshot_rebuilt_at"] = now
    quotes = _state.get("last_quotes") or {}
    if not quotes:
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    task = loop.create_task(writer.write_market_snapshots(list(quotes.values())))
    _state["snapshot_rebuild_task"] = task
    task.add_done_callback(lambda t: log.info("market snapshot rebuilt (%d)", len(quotes)))


# --------------------------------------------------------------------------
# 处理一批 quote
# --------------------------------------------------------------------------

async def handle_quotes(raw: list[dict], source: str) -> tuple[int, int]:
    """处理一批原始 quote → 写 Redis / PubSub / PG。返回 (总数, 变化数)。"""
    t0 = time.time()
    normalized: list[dict] = []
    changed: list[dict] = []

    for t in raw:
        sym = t.get("symbol") or ""
        region = (t.get("region") or "CN").upper()
        # ⚠️ 与 sync_universe 同一套范围过滤
        if sym and not keep_symbol(sym, region) and sym not in INDEX_WHITELIST:
            continue
        q = nz.normalize_quote(t)
        if not q["code"]:
            continue
        normalized.append(q)

        code = q["code"]
        prev_last = _state["last_values"].get(code)
        # 只写变化的（首帧全写）
        if prev_last is None or prev_last != q["p"]:
            changed.append(q)
            _state["last_values"][code] = q["p"]

    if normalized:
        await writer.write_quotes(normalized)
        # ⚠️ 记住最新快照 —— 用来按成交额挑「最活跃」的盘口订阅标的
        for q in normalized:
            _state["last_quotes"][q["code"]] = q
    if changed:
        await writer.publish_quotes(changed)
        # ⚠️⚠️ **2026-11-29 P0 性能** —— 同步「每市场一个 Hash」的全市场快照缓存。
        #
        # ## 为什么只写 `changed`
        #
        # 全市场有 2 万多只 ⇒ 每轮全量 `HSET` 2 万个 field 太贵
        # ⇒ 只写**价格变动**的（`changed`）⇒ 每轮通常几百~几千个 field ⇒ 开销可忽略。
        #
        # ⚠️ 首帧 `changed` 是全量 ⇒ 一次性把整个市场灌满（正好建立缓存）。
        await writer.write_market_snapshots(changed)

    # ⚠️⚠️ **2026-11-29** —— **周期性全量重建**快照缓存（自愈）。
    #
    # ## 为什么需要
    #
    # `md:snap:*` 是**增量更新**的（只写 `changed`）⇒ 万一这个 Hash 被
    # Redis 重启 / `allkeys-lru` 驱逐 / 采集器崩溃重启 ⇒
    # **缺失的票永远不会回来**（因为它们的 `last_values` 已在内存里 ⇒
    # 不再进 `changed`）⇒ 快照会**慢慢缺数据**。
    #
    # ⇒ 每 `SNAPSHOT_REBUILD_INTERVAL` 秒，用内存里的 `last_quotes`
    #   （**全量**最新快照）**重刷一遍**整个 Hash ⇒ 永远完整。
    _maybe_rebuild_snapshot()

    # K 线聚合
    if changed:
        krows = _agg_klines(changed)
        if krows:
            await writer.write_klines(krows)
            await pg_writer.enqueue_kline(krows)

    if changed:
        await pg_writer.enqueue_tick(changed)

    elapsed = int((time.time() - t0) * 1000)
    log.info(
        "%s: %d rows, %d changed, %dms", source, len(normalized), len(changed), elapsed
    )
    await pg_writer.log_ingest(source, len(normalized), len(changed), elapsed)
    return len(normalized), len(changed)


async def handle_depth(raw: list[dict]):
    """处理盘口 → 写 Redis + PubSub。"""
    for d in raw:
        dep = nz.normalize_depth(d)
        if not dep["code"]:
            continue
        await writer.write_depth(dep)
        await writer.publish_depth(dep)


# --------------------------------------------------------------------------
# 指数（自己爬 —— 数据源没有美股/港股指数）
# --------------------------------------------------------------------------

async def poll_indices():
    """爬指数 → 写 Redis（`md:idx:{code}`）+ PubSub。"""
    try:
        items = await idxc.fetch_indices()
    except Exception as e:  # noqa: BLE001
        log.warning("index crawl failed: %s", e)
        return
    if not items:
        return

    # ⚠️⚠️⚠️ **2026-11-30 P0 —— 整段包 try/except**（**指数推送全断的根因**）
    #
    # ## 症状
    # 指数从 13:02 起**再也不更新**（`/market/indices` 返回 2.7 小时前的旧价），
    # WS 也**收不到任何指数帧**。
    #
    # ## 根因
    # `await pipe.execute()` 抛了 **一次** `redis.exceptions.ConnectionError:
    # Too many connections`（Redis 连接池瞬时打满）⇒ 这个异常**逃出了**
    # `poll_indices()` ⇒ 逃出 `index_loop()` 的 `while` 循环
    # ⇒ **整个 `index_loop` 任务永久死掉** ⇒ 指数**再也不会**发布到 PubSub。
    #
    # 实测日志：
    # ```
    # 2026-11-30 13:02:19 ERROR [asyncio] Task exception was never retrieved
    # future: <Task finished name='Task-5' coro=<index_loop() ...>
    #   exception=ConnectionError('Too many connections')>
    # ```
    # （13:02 之前 09:30 也发生过一次 ⇒ 每次都是**永久停摆**。）
    #
    # ## 修法
    # ① `poll_indices()` **整体**包 try/except ⇒ 单次失败只丢一轮，不死任务；
    # ② `index_loop()` **再包一层** try/except + 退避 ⇒ 万一还有别的异常
    #    也不会让任务永久消失；
    # ③ Redis 连接失败时**重建连接**（`writer.redis_client.close()`）⇒
    #    池里坏连接被丢弃，下次能拿到新连接。
    try:
        r = await writer.redis_client.get()
        pipe = r.pipeline(transaction=False)
        for it in items:
            pipe.set(
                f"md:idx:{it['code']}",
                json.dumps(it, ensure_ascii=False, separators=(",", ":")),
            )
            pipe.hset("md:idx:index", it["code"], it["front_code"])
            pipe.publish(
                "md:ch:quotes",
                json.dumps(it, ensure_ascii=False, separators=(",", ":")),
            )
        await pipe.execute()
        log.info("indices crawled: %d", len(items))
    except Exception as e:  # noqa: BLE001
        # ⚠️ **不能 raise** ⇒ 否则 `index_loop` 任务直接死掉（指数永久停摆）
        log.warning("index write failed: %s", e)
        # ⚠️ 丢掉可能已损坏的连接 ⇒ 下轮重建
        try:
            await writer.redis_client.close()
        except Exception:  # noqa: BLE001
            pass


async def index_loop():
    """指数轮询（5 秒）。

    ⚠️⚠️⚠️ **2026-11-30 P0 —— 任务**绝不能**因单次异常而死掉**。
    #
    # 背景：`poll_indices()` 曾在一次 `ConnectionError` 后**永久停摆**（13:02 起）
    # ⇒ 指数再也不推 ⇒ 前端指数卡一直是旧价。
    # ⇒ 这里加**双层保护**（内层 `poll_indices` 已 catch，这里再兜一层）
    # ⇒ 任何未预料的异常都只是**跳过一轮**，5 秒后自动重试。
    """
    while not _stop.is_set():
        try:
            await poll_indices()
        except asyncio.CancelledError:
            raise
        except Exception as e:  # noqa: BLE001
            log.warning("index loop iteration failed: %s", e)
            try:
                await writer.redis_client.close()
            except Exception:  # noqa: BLE001
                pass
        await asyncio.sleep(5)


# --------------------------------------------------------------------------
# WS 线程
# --------------------------------------------------------------------------

def _top_active_src(limit: int) -> list[str]:
    """取成交额最大的 N 个标的（数据源格式）。

    ⚠️ 盘口订阅上限 15 ⇒ 必须挑**最活跃**的（成交额降序），
       否则拿到的是冷门股（如字母序靠前的 `bj` 北交所票）。

    ⚠️⚠️ **2026-11-28 已不用** —— 改成「按需订阅」（见 `_read_depth_subs`）。
       保留作**兜底**：按需订阅还没生效时，至少盘口有数据。
    """
    from symbol_map import back_to_src

    quotes: dict[str, dict] = _state.get("last_quotes") or {}
    if not quotes:
        return []

    def amount_of(code: str) -> float:
        q = quotes.get(code) or {}
        try:
            return float(q.get("amount") or 0.0)
        except (TypeError, ValueError):
            return 0.0

    ranked = sorted(quotes.keys(), key=amount_of, reverse=True)
    return [back_to_src(c) for c in ranked[:limit]]


def _read_depth_subs() -> list[str]:
    """读「按需盘口订阅」列表（Redis `md:depth:subs`）⇒ 数据源格式。

    ⚠️ 保留**顺序**（新的在前）⇒ 分片时优先给用户刚打开的股票。
    """
    from symbol_map import back_to_src

    raw = _state.get("depth_subs") or []
    if not raw:
        return []
    out = []
    for c in raw[:DEPTH_MAX_SYMBOLS]:
        try:
            out.append(back_to_src(c))
        except Exception:  # noqa: BLE001
            continue
    return out


def _ws_thread():
    """WS 订阅**协调器**（不直接建连）。

    ⭐⭐ **2026-11-28 重写为「连接池」**。

    ## 为什么

    实测（见 `WS_SYMBOLS_PER_CONN` 上方注释）：
    - 限额是**每连接 200 个 unique symbol**（quotes + depth 共享配额）
    - **多条连接可线性扩容** ⇒ 多个用户看不同的股完全能满足

    ⇒ 单连接订阅 20,856 只必然 `exceeded max 200 symbols` ⇒ 整条流停推
    ⇒ 现在的策略：
      - **连接 0**：主行情连接（quotes 150 + depth 50）
      - **连接 1..N**：按需盘口连接（每个专门承载用户正在看的股票）

    ## 为什么每条连接一个线程

    SDK 的 `stream.connect()` 内部用 `asyncio.run()`（**阻塞**）
    ⇒ 多条连接必须**各占一个线程**才能同时活着。
    """
    while not _stop.is_set():
        try:
            from symbol_map import back_to_src

            # ⚠️ **按需盘口变化 ⇒ 主动重连**（depth_sub_loop 会置这个标志）
            _state["ws_reconnect"] = False

            all_codes = sorted(
                _state["universe"].get("CN", set())
                | _state["universe"].get("HK", set())
                | _state["universe"].get("US", set())
            )
            if not all_codes:
                # ⚠️ 标的池还没同步好 ⇒ 等一下再试（否则会订阅 0 个）
                log.info("universe empty, waiting 5s ...")
                _stop.wait(5)
                continue

            # ⚠️ 快照要先到齐（用于盘口兜底排序）
            waited = 0
            while not _state["last_quotes"] and waited < 120 and not _stop.is_set():
                _stop.wait(2)
                waited += 2

            # ---------- 规划连接分片 ----------
            # ⚠️ **保留顺序**（新的在前）⇒ 用户刚打开的页面最优先
            depth_codes = list(_state.get("depth_subs") or [])
            max_depth = WS_DEPTH_PER_CONN * WS_MAX_CONNS
            if len(depth_codes) > max_depth:
                log.warning(
                    "depth overflow: %d requested, capped at %d",
                    len(depth_codes), max_depth,
                )
                depth_codes = depth_codes[:max_depth]

            shards: list[tuple[list[str], list[str]]] = []

            # ---- 连接 0：主行情（quotes）+ 第一批 depth ----
            depth_shard_0 = depth_codes[:WS_DEPTH_PER_CONN]
            # ⚠️ quotes 与 depth 共享 200 配额 ⇒ quotes 数量要减掉 depth
            n_quotes = max(WS_SYMBOLS_PER_CONN - len(depth_shard_0), 1)
            main_quotes = [back_to_src(c) for c in all_codes[:n_quotes]]
            main_depth = [back_to_src(c) for c in depth_shard_0]
            shards.append((main_quotes, main_depth))

            # ---- 连接 1..N：纯 depth 分片（按需盘口超量时） ----
            rest = depth_codes[WS_DEPTH_PER_CONN:]
            for i in range(0, len(rest), WS_DEPTH_PER_CONN):
                chunk = rest[i:i + WS_DEPTH_PER_CONN]
                if len(shards) >= WS_MAX_CONNS:
                    log.warning(
                        "depth shards truncated: %d extra symbols dropped (max_conns=%d)",
                        len(rest) - i, WS_MAX_CONNS,
                    )
                    break
                shards.append(([], [back_to_src(c) for c in chunk]))

            log.info(
                "ws pool plan: %d connection(s), depth_total=%d",
                len(shards), len(depth_codes),
            )
            for i, (q, d) in enumerate(shards):
                log.info("  conn#%d quotes=%d depth=%d", i, len(q), len(d))

            # ---------- 每条连接一个线程 ----------
            threads: list[threading.Thread] = []
            for i, (q, d) in enumerate(shards):
                t = threading.Thread(
                    target=_ws_conn_thread,
                    args=(i, q, d),
                    daemon=True,
                    name=f"ws{i}",
                )
                t.start()
                threads.append(t)
                # ⚠️ **错开启动**（避免被服务端当成突发连接）
                _stop.wait(1.5)

            # ---------- 等待任一连接断开 ⇒ 重连全部 ----------
            while not _stop.is_set():
                alive = [t for t in threads if t.is_alive()]
                if not alive:
                    break
                if _state.get("ws_reconnect"):
                    log.info("ws pool: on-demand depth list changed, recycling ...")
                    break
                _stop.wait(1)
        except Exception as e:  # noqa: BLE001
            log.exception("ws pool error: %s", e)
            _state["ws_alive"] = False
        if _stop.is_set():
            break
        # ⚠️ **按需盘口列表变了 ⇒ 立刻重连**（不等 10 秒退避）
        if _state.get("ws_reconnect"):
            log.info("ws pool reconnecting (on-demand depth list changed) ...")
            _stop.wait(1)
        else:
            log.info("ws pool reconnecting in 10s ...")
            _stop.wait(10)


def _ws_conn_thread(idx: int, quotes_src: list[str], depth_src: list[str]):
    """单条 WS 连接（阻塞直到断开）。

    ⚠️ **每条连接必须用独立的 `Datasource`** ⇒ 独立的 `TickFlow` 实例
       ⇒ 独立的 WebSocket。
    """
    source = ds.Datasource()

    def on_quotes(quotes):
        _state["ws_alive"] = True
        _state["ws_last_msg"] = time.time()
        try:
            asyncio.run_coroutine_threadsafe(handle_quotes(quotes, "ws"), _main_loop)
        except Exception as e:  # noqa: BLE001
            log.error("ws conn#%d quotes handling failed: %s", idx, e)

    def on_depth(depths):
        try:
            asyncio.run_coroutine_threadsafe(handle_depth(depths), _main_loop)
        except Exception as e:  # noqa: BLE001
            log.error("ws conn#%d depth handling failed: %s", idx, e)

    while not _stop.is_set():
        try:
            log.info(
                "ws conn#%d connecting: %d quotes / %d depth",
                idx, len(quotes_src), len(depth_src),
            )
            source.stream(on_quotes, on_depth, quotes_src, depth_src)
        except Exception as e:  # noqa: BLE001
            log.warning("ws conn#%d stream error: %s", idx, e)
        if _stop.is_set():
            break
        log.info("ws conn#%d reconnecting in 5s ...", idx)
        _stop.wait(5)


# --------------------------------------------------------------------------
# REST 轮询兜底
# --------------------------------------------------------------------------

async def poll_market(market: str):
    """拉某市场全量快照（只拉该市场对应的标的池）。"""
    universes = ds.MARKET_UNIVERSES.get(market)
    if not universes:
        return
    try:
        rows = ds.rest_universe_quotes(universes=universes)
        # 保险：再按 region 过滤一次（标的池可能含跨市场）
        rows = [r for r in rows if (r.get("region") or "").upper() == market]
    except Exception as e:  # noqa: BLE001
        log.warning("poll %s failed: %s", market, e)
        return
    if rows:
        await handle_quotes(rows, f"poll-{market}")


async def poll_loop():
    """分市场轮询 —— 每个市场各自节奏，避免全市场 38 秒拖累。"""
    while not _stop.is_set():
        tasks = []
        for market, interval in POLL_INTERVAL.items():
            tasks.append(asyncio.create_task(_poll_market_forever(market, interval)))
        await asyncio.gather(*tasks)


async def _poll_market_forever(market: str, interval: int):
    while not _stop.is_set():
        try:
            await poll_market(market)
        except Exception as e:  # noqa: BLE001
            log.warning("poll %s loop error: %s", market, e)
        await asyncio.sleep(interval)


# --------------------------------------------------------------------------
# ⭐ **按需盘口订阅**（2026-11-28）
# --------------------------------------------------------------------------

async def depth_sub_loop():
    """轮询 Redis `md:depth:subs` ⇒ 同步到 `_state["depth_subs"]`。

    ## 为什么

    前端打开某个股票的详情/交易页时 → `POST /market/depth-subscribe`（写 Redis）
    ⇒ 这里读到 ⇒ WS 线程**重连**并按新列表订阅盘口。

    ⚠️ **为什么用「重连」而不是「动态 subscribe」** ——
       TickFlow SDK 的 `subscribe()` 在**已连接**状态下也支持，
       但实测**盘口动态订阅在收盘时段拿不到数据**、且重连更稳。
       ⇒ 这里检测到列表变化就**主动重连**（10 秒内生效）。

    ⚠️ 频率：每 3 秒查一次 Redis（开销极小）。
    """
    last: frozenset[str] = frozenset()
    while not _stop.is_set():
        try:
            r = await writer.redis_client.get()
            # ⚠️ **List（不是 Set）** —— 顺序有意义：
            #    新的排前面（用户刚打开的页面最需要）⇒ 超限时挤掉最老的
            cur = list(await r.lrange("md:depth:subs", 0, -1))
        except Exception as e:  # noqa: BLE001
            log.debug("depth sub read failed: %s", e)
            cur = list(last)
        if set(cur) != last:
            _state["depth_subs"] = list(cur)
            log.info(
                "depth subs changed: %d -> %d (%s)",
                len(last),
                len(cur),
                ",".join(cur[:8])[:120] or "-",
            )
            last = frozenset(cur)
            # ⭐ 让 WS 线程**重连**（它会读到新的 `_state["depth_subs"]`）
            _state["ws_reconnect"] = True
        await asyncio.sleep(3)


# --------------------------------------------------------------------------
# 主入口
# --------------------------------------------------------------------------

_main_loop: asyncio.AbstractEventLoop | None = None


async def main():
    global _main_loop
    _main_loop = asyncio.get_running_loop()

    log.info("collector starting ...")
    await pg_writer.connect()
    await pg_writer.start()
    await writer.redis_client.get()

    # 先同步标的池（WS 订阅需要清单）
    await sync_universe()

    # 启动 WS 线程
    threading.Thread(target=_ws_thread, daemon=True, name="ws").start()

    # 启动轮询兜底
    asyncio.create_task(poll_loop())

    # ⭐ 启动「按需盘口订阅」监听（2026-11-28）
    asyncio.create_task(depth_sub_loop())

    # 启动指数爬虫
    asyncio.create_task(index_loop())

    # ⭐⭐⭐ **启动「收盘后资金流预聚合」**（2026-11-29）
    #
    # 大盘资金流要扫 134 万行 1m K（CN 一天）⇒ 实时算 **16.5 s**（5 日 **53.7 s**）
    # ⇒ 远超前端 15 s 超时。
    # ⇒ 改成：**收盘后算一次写 Redis**，接口只读结果 ⇒ **< 50 ms**。
    asyncio.create_task(preagg_fund_flow.preagg_loop())

    # 指标输出
    async def metrics_loop():
        while not _stop.is_set():
            await asyncio.sleep(60)
            log.info(
                "metrics: symbols=%d ws_alive=%s ws_age=%ds",
                len(_state["symbols"]),
                _state["ws_alive"],
                int(time.time() - _state["ws_last_msg"]),
            )

    asyncio.create_task(metrics_loop())

    # 等停止信号
    loop = asyncio.get_running_loop()
    ev = asyncio.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, ev.set)
        except NotImplementedError:
            pass
    await ev.wait()
    log.info("shutting down ...")
    _stop.set()
    await pg_writer.close()
    await writer.redis_client.close()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
