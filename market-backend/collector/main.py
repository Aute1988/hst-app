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
import re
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
from symbol_map import (  # noqa: E402
    is_index_back_code,
    is_index_code,
    keep_symbol,
    src_to_back,
)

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

# 分市场轮询间隔（秒）—— **按需热轮询**（盘中主力）
#
# ⭐⭐⭐ **2026-11-30 —— 这是「按需热轮询」的节奏**
#
# 拉的是**客户正在看的那几十只**（`symbols=`，实测 9 只 → 665ms）
# ⇒ 可以跑得很快 ⇒ **3~5 秒**。
#
# ⚠️ 全量拉**不在这里**（见 `FULL_BACKFILL_INTERVAL`）⇒ 二者**并行**。
POLL_INTERVAL = {
    "CN": int(os.getenv("POLL_INTERVAL_CN", "3")),
    "HK": int(os.getenv("POLL_INTERVAL_HK", "5")),
    "US": int(os.getenv("POLL_INTERVAL_US", "5")),
}

# ⭐⭐⭐ **按需行情订阅上限**（2026-11-30）
#
# ## 为什么需要
#
# 用户反馈「**美股几分钟才推一下**」⇒ 排查发现采集器每 10 秒要**全量拉**
# US 12444 只 + CN 5581 只 + HK 2821 只（实测单次 1~24 秒抖动）
# ⇒ 数据源压力巨大，WS 推送被拖累。
#
# ⇒ 改成**按需**：**客户在看哪只，我们就拉哪只**（Redis `md:quote:subs`）。
#
# ## 取值
#
# 500 ⇒ 足够覆盖「几十个用户同时浏览」的量级；
#      采集器侧还要按市场切片，每条 WS 连接 200 个。
QUOTE_MAX_SYMBOLS = int(os.getenv("QUOTE_MAX_SYMBOLS", "500"))

# ⚠️⚠️ **按需盘口订阅上限**（2026-11-30 补定义）
#
# 之前只在 `api/main.py` 里定义过，**采集器侧漏了** ⇒
# `_read_depth_subs()` 里 `raw[:DEPTH_MAX_SYMBOLS]` 会抛 `NameError`
# ⇒ **按需盘口功能实际是坏的**（有 depth 订阅时抛异常被吞掉）。
DEPTH_MAX_SYMBOLS = int(os.getenv("DEPTH_MAX_SYMBOLS", "1000"))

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
    "quote_subs": set(),     # ⭐⭐⭐ 按需行情订阅（2026-11-30：「客户看哪只拉哪只」）
    "ws_alive": False,
    "ws_last_msg": 0.0,
    "poll_last": 0.0,
    "ws_reconnect": False,   # ⭐ 按需盘口列表变化 ⇒ WS 线程重连
    # ⚠️⚠️ **2026-11-30** —— 上次「按需列表变化」的时刻（重连防抖用）
    "ws_reconnect_at": 0.0,
}

# ⚠️⚠️ **2026-11-30 —— WS 重连最小间隔（秒）**
#
# ## 为什么需要
# 每个用户「打开页面 → 关闭页面」= 需求列表变 **2 次** ⇒ 2 次 WS 池重建。
# 几十个用户来回切页面 ⇒ **连接风暴** ⇒ 数据源被踢 + 推送中断。
#
# ⇒ 15 秒内的多次变化**合并成一次**重连。
WS_RECONNECT_MIN_INTERVAL = int(os.getenv("WS_RECONNECT_MIN_INTERVAL", "15"))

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
    #
    # ⚠️⚠️⚠️ **2026-11-30 —— 必须丢线程池**（`asyncio.to_thread`）
    #
    # ## 症状
    # collector 启动后 **146 秒**内整个进程「冻住」⇒ WS 不推任何数据。
    #
    # ## 根因
    # `fetch_universe_quotes()` 用 **`urllib.request.urlopen`（同步阻塞）**，
    # 而它被**直接 `await` 在 async 函数里** ⇒ **事件循环被完全占住**
    # ⇒ 这 146 秒内 WS 线程的 `run_coroutine_threadsafe(handle_quotes, ...)`
    # **全部排队等待** ⇒ 前端表现为「打开 App 几分钟没行情」。
    #
    # ## 修法
    # `asyncio.to_thread` 把同步 IO 丢到**工作线程**⇒ 事件循环立刻恢复
    # ⇒ WS 推送在后台拉数据的同时**照常推送**。
    try:
        snap = await asyncio.to_thread(ds.Datasource().fetch_universe_quotes)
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
    # ⚠️ `raw` 可能是 set ⇒ 先转 list 才能切片
    if not isinstance(raw, list):
        raw = list(raw)
    out = []
    for c in raw[:DEPTH_MAX_SYMBOLS]:
        # ⚠️ **2026-12-01** —— 指数没有盘口（也不走个股通道）⇒ 剔掉
        if is_index_back_code(c):
            continue
        try:
            out.append(back_to_src(c))
        except Exception:  # noqa: BLE001
            continue
    return out


def _read_quote_subs(market: str | None = None) -> list[str]:
    """读「按需行情订阅」列表（Redis `md:quote:subs`）⇒ 数据源格式。

    ⭐⭐⭐ **2026-11-30** —— 「客户在看哪只，我们就拉哪只」。

    ## 为什么

    实测（服务器上 curl 直打 TickFlow）：

    | universe | 行数 | 单次耗时 |
    |---|---|---|
    | `US_Equity` | 12444 | **2.0 ~ 23.2 秒** |
    | `CN_Equity_A` | 5581 | **1.1 ~ 24.5 秒** |
    | `HK_Equity` | 2821 | **0.8 ~ 24.1 秒** |

    ⚠️ **抖动在数据源侧**（与行数无关）⇒ 全量拉既慢又费配额。

    ## 怎么用

    - **有需求** ⇒ WS 只订这几只 + REST 兜底只拉这几只 ⇒ 极快；
    - **无需求**（没人看 / 盘后）⇒ 退回「全量 REST 补齐」（见 `_poll_market`）。

    ⚠️ 保留**顺序**（新的在前）⇒ 优先给用户刚打开的页面。

    @param market 只取该市场的（`CN` / `HK` / `US`）⇒ **避免三个市场的
                  轮询各拉一遍全部需求**（否则 US 的轮询会顺带拉到 A 股的票，
                  数据源返回 3 个市场的混合数据 ⇒ 浪费配额）。
    """
    from symbol_map import back_to_src

    raw = _state.get("quote_subs") or []
    if not raw:
        return []
    # ⚠️ `raw` 可能是 set（测试/兜底）⇒ 必须先转 list 才能切片
    if not isinstance(raw, list):
        raw = list(raw)
    out = []
    for c in raw[:QUOTE_MAX_SYMBOLS]:
        # ⚠️⭐⭐⭐ **2026-12-01 P0 —— 先把「指数代码」剔出去**（REST 轮询路径）。
        #
        # ## 为什么必须剔
        #
        # ① **指数不走个股通道** —— 指数由 `index_crawler.py` 独立爬取，
        #    5 秒一次直接写 `md:idx:*` 并 PUBLISH 到 `md:ch:quotes`
        #    ⇒ **指数的推送根本不经过按需订阅**
        #    ⇒ 把指数塞进 `symbols=` 参数**纯属浪费配额**。
        # ② `gb_$ixic` / `gb_$inx` / `hf_YM` 的 `$` / `_` 对上游**非法**
        #    ⇒ `back_to_src()` 会**原样返回**（不抛异常）
        #    ⇒ 它们**过不了**下面的 `_is_valid_src_symbol` ⇒ 每轮刷 3 条
        #       `skipped invalid code` 警告（每 3 秒一轮 ⇒ 15 分钟 900 条）。
        #
        # ⚠️ **实测（2026-12-01 部署后仍见）** —— 说明只在 WS 侧剔是不够的，
        #    **REST 轮询侧也必须剔** ⇒ 这里补上。
        if is_index_back_code(c):
            continue
        try:
            src = back_to_src(c)
        except Exception:  # noqa: BLE001
            continue
        # ⚠️⚠️ **2026-11-30 —— 过滤非法代码**
        #
        # `back_to_src()` 对**不认识**的代码会**原样返回**（不抛异常）
        # ⇒ 垃圾代码（如 `garbage`）会被原样塞进 `symbols=` 参数
        # ⇒ 数据源可能整批 400。
        #
        # ⇒ 只放行**符合数据源格式**的：`600519.SH` / `00700.HK` / `AAPL.US`
        if not _is_valid_src_symbol(src):
            log.warning("quote subs: skipped invalid code %r", c)
            continue
        # ⚠️ **按市场过滤**（各市场的轮询只拉自己市场的票）
        if market:
            src_mkt = _market_of_src_symbol(src)
            if src_mkt != market:
                continue
        out.append(src)
    return out


# 数据源代码格式：`<代码>.<市场后缀>`
#   A 股 `600519.SH` / 港股 `00700.HK` / 美股 `AAPL.US` / 美股带点 `BRK.B.US`
_SRC_SYMBOL_RE = re.compile(r"^[A-Za-z0-9.\-]{1,12}\.(SH|SZ|BJ|HK|US)$")

# 数据源后缀 → 市场（`SH`/`SZ`/`BJ` → CN，`HK` → HK，`US` → US）
_SRC_SUFFIX_MKT = {
    "SH": "CN",
    "SZ": "CN",
    "BJ": "CN",
    "HK": "HK",
    "US": "US",
}


def _is_valid_src_symbol(src: str) -> bool:
    """校验「数据源代码」格式（`600519.SH` / `00700.HK` / `AAPL.US`）。"""
    if not src:
        return False
    return bool(_SRC_SYMBOL_RE.match(src))


def _market_of_src_symbol(src: str) -> str | None:
    """数据源代码 ⇒ 市场（`CN` / `HK` / `US`）。"""
    if not src:
        return None
    _, _, suffix = src.rpartition(".")
    return _SRC_SUFFIX_MKT.get(suffix.upper())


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

            # ⭐⭐⭐ **2026-11-30 —— 「按需行情」优先**
            #
            # ## 为什么改
            #
            # 原来：`main_quotes = all_codes[:n_quotes]`
            # ⇒ `all_codes = sorted(CN ∪ HK ∪ US)` ⇒ **字符串排序**
            # ⇒ `gb_*`（美股）排在最前 ⇒ **前 200 个全是美股**
            # ⇒ **A 股 / 港股一只都进不了 WS 主连接**！
            #
            # ⇒ 现在：**优先订「客户正在看的那几十只」**（Redis `md:quote:subs`）
            #    剩余配额再按**市场配额**补热门票（CN/HK/US 各占一份）。
            quote_demand = list(_state.get("quote_subs") or [])
            # ⚠️⭐⭐⭐ **2026-12-01 P0 —— 先把「指数代码」剔出去**。
            #
            # ## 实测症状
            #
            # ```
            # 300 'hf_YM'
            # 300 'gb_$ixic'
            # 300 'gb_$inx'
            # ```
            #
            # ⇒ 15 分钟 900 条 `skipped invalid code` 日志（每 3 秒一轮）。
            #
            # ## 为什么必须剔
            #
            # ① **指数不走个股通道** —— 指数由 `index_crawler.py` 独立爬取，
            #    5 秒一次直接写 `md:idx:*` 并 PUBLISH 到 `md:ch:quotes`
            #    ⇒ **指数的推送根本不经过 WS 订阅**
            #    ⇒ 把指数塞进 WS 订阅**纯属浪费配额**。
            # ② `gb_$ixic` / `gb_$inx` / `hf_YM` 的 `$` / `_` 对上游**非法**
            #    ⇒ `back_to_src()` 会**原样返回**（不抛异常）
            #    ⇒ 它们会**混进 WS 订阅** ⇒ 上游可能直接拒连/断流。
            #
            # ⇒ 剔掉后：① 日志噪音归零；② WS 配额全部给**真正的个股**。
            quote_demand = [c for c in quote_demand if not is_index_back_code(c)]
            # ⚠️⭐⭐⭐ **2026-12-01 P0 —— 超额的按需行情不再丢弃，而是「开新连接」**。
            #
            # ## 实测症状
            #
            # ```
            # quote demand overflow: 467 requested, capped at 187
            # ws pool plan: 1 connection(s), depth_total=13
            #   conn#0 quotes=187 depth=13
            # ```
            #
            # ⇒ **467 个按需订阅只有 187 个进了 WS** ⇒ **60% 的票拿不到推送**。
            #
            # ## 根因
            #
            # 旧逻辑：连接 0 装不下就**直接截断**；
            # 而连接 1..N **只用来放 depth**（见下方分片循环）⇒
            # ⇒ `WS_MAX_CONNS = 20` 明明够用，却**只开了 1 条连接**。
            #
            # ## 修法
            #
            # **超额的按需行情 → 额外开连接**（每条连接仍受 200 配额约束）
            # ⇒ 187 → 387 → 587 …
            # ⇒ 上限 `WS_MAX_CONNS`（20）⇒ 最多 20 × 187 ≈ 3700 个按需标的。
            #
            # ⚠️ **成本极低** —— 实测 8 核机器 load 只有 1.12，
            #    一条 187-symbol 的 WS 连接 CPU 占比个位数百分点。
            # ⚠️ **顺序很重要** —— 新的按需需求排在前面（后端 List 就是新的在前）
            #    ⇒ 超额时被挤掉的是**最老的**需求 ⇒ 符合「用户刚打开的页面最优先」。
            #
            # ---- 计算需要几条连接来装下全部按需行情 ----
            # 每条连接能装多少 quotes（要减去它自己那份 depth 配额）
            quote_cap_per_conn = max(
                WS_SYMBOLS_PER_CONN - min(len(depth_codes), WS_DEPTH_PER_CONN), 1
            )
            # 需要几条连接（至少 1 条）
            quote_conns_needed = max(
                (len(quote_demand) + quote_cap_per_conn - 1) // quote_cap_per_conn, 1
            )
            # ⚠️ 留一条给 depth 分片用 ⇒ 按需行情最多用 WS_MAX_CONNS - 1 条
            quote_conns_allowed = max(WS_MAX_CONNS - 1, 1)
            if quote_conns_needed > quote_conns_allowed:
                log.warning(
                    "quote demand overflow: %d requested, %d conn(s) x %d = %d cap",
                    len(quote_demand),
                    quote_conns_allowed,
                    quote_cap_per_conn,
                    quote_conns_allowed * quote_cap_per_conn,
                )
            else:
                log.info(
                    "quote demand: %d symbols -> %d connection(s) x %d",
                    len(quote_demand), quote_conns_needed, quote_cap_per_conn,
                )

            # ---- 兜底热门票：**按市场配额**（不再是「排序取前 N」）----
            # ⚠️ 之前 `sorted()` ⇒ 全给美股 ⇒ CN/HK 拿不到 WS 推送。
            fallback_quotes: list[str] = []
            markets = ("CN", "HK", "US")
            n_markets = max(len(markets), 1)
            # ⚠️ 剩余配额平均分给各市场（至少 1 个）
            per_market = max(
                (WS_SYMBOLS_PER_CONN - len(quote_demand)) // n_markets, 1
            )
            quotes_map = _state.get("last_quotes") or {}

            def _amt(c: str, _q=quotes_map) -> float:
                q = _q.get(c) or {}
                try:
                    return float(q.get("amount") or 0.0)
                except (TypeError, ValueError):
                    return 0.0

            for mkt in markets:
                codes_mkt = list(_state["universe"].get(mkt, set()))
                if not codes_mkt:
                    continue
                # ⭐ 按**成交额**降序取热门票（`last_quotes` 里有成交额）
                codes_mkt.sort(key=_amt, reverse=True)
                fallback_quotes.extend(codes_mkt[:per_market])

            shards: list[tuple[list[str], list[str]]] = []

            # ---- 按需行情分片（连接 0..N-1）----
            #
            # ⭐⭐⭐ **2026-12-01 P0 改写** —— 超额的按需行情**开新连接**，
            #    不再直接丢弃（见上面 `quote demand overflow` 那段说明）。
            #
            # 每条连接的 quotes 配额 = 200 - 该连接分到的 depth 数量
            # ⇒ **depth 优先放在最后一条连接**，让前面的连接全给 quotes。
            depth_shard_0 = depth_codes[:WS_DEPTH_PER_CONN]
            # ⚠️ quotes 与 depth 共享 200 配额 ⇒ quotes 数量要减掉 depth
            n_quotes_conn0 = max(WS_SYMBOLS_PER_CONN - len(depth_shard_0), 1)
            main_quotes = [
                back_to_src(c) for c in (quote_demand + fallback_quotes)[:n_quotes_conn0]
            ]
            main_depth = [back_to_src(c) for c in depth_shard_0]
            shards.append((main_quotes, main_depth))

            # ---- 剩余的按需行情 → 追加连接（连接 1..N）----
            # ⚠️ 连接 1..N **不再只放 depth** ⇒ 优先装按需行情（用户真正在看的）
            leftover_quotes = list(quote_demand)[n_quotes_conn0:]
            for i in range(0, len(leftover_quotes), WS_SYMBOLS_PER_CONN):
                chunk = leftover_quotes[i:i + WS_SYMBOLS_PER_CONN]
                if len(shards) >= WS_MAX_CONNS:
                    log.warning(
                        "quote shards truncated: %d extra symbols dropped (max_conns=%d)",
                        len(leftover_quotes) - i, WS_MAX_CONNS,
                    )
                    break
                shards.append(([back_to_src(c) for c in chunk], []))

            # ---- 连接 N+1..：纯 depth 分片（按需盘口超量时） ----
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
        # ⚠️ **按需列表变了 ⇒ 立刻重连**（不等 10 秒退避）
        # ⚠️⚠️ **2026-11-30 —— 但要过「最小间隔」防抖**
        #
        # ## 为什么
        # 每个用户「打开页面 → 关闭页面」= 需求列表变 2 次
        # ⇒ 2 次 WS 池整体重建 ⇒ 几十个用户 ⇒ **连接风暴**
        # ⇒ 数据源看到「连接风暴」+ 推送中断。
        #
        # ⇒ 距上次重连不足 `WS_RECONNECT_MIN_INTERVAL`（15 秒）⇒ **等一会儿**
        #    （期间的变化会再次置位 ⇒ 合并成一次重连）。
        if _state.get("ws_reconnect"):
            last_at = float(_state.get("ws_reconnect_at") or 0.0)
            elapsed = time.time() - last_at
            if elapsed < WS_RECONNECT_MIN_INTERVAL:
                wait = WS_RECONNECT_MIN_INTERVAL - elapsed
                log.info(
                    "ws pool: on-demand list changed, debouncing %.0fs ...", wait
                )
                _stop.wait(wait)
            log.info("ws pool reconnecting (on-demand list changed) ...")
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
    """拉某市场快照。

    ⭐⭐⭐ **2026-11-30 —— 「盘中按需 / 盘后补齐」**。

    ## 两种模式

    | 模式 | 条件 | 拉什么 |
    |---|---|---|
    | **按需** | 有客户在看（`md:quote:subs` 非空） | **只拉客户在看的那几十只** |
    | **全量** | 没人看 / 盘后 | 该市场**全量**（补齐快照） |

    ## 为什么这样切

    - 实测 `universes=US_Equity`（12444 只）单次 **2.0 ~ 23.2 秒**（数据源抖动）
    - 实测 `symbols=<几十个>` ⇒ **毫秒级**
    ⇒ 盘中用按需（快 + 省配额）；盘后用全量（保证快照完整、可排行）

    ⚠️ **全量模式仍丢线程池**（`asyncio.to_thread`）⇒ 不冻结事件循环。
    """
    universes = ds.MARKET_UNIVERSES.get(market)
    if not universes:
        return
    try:
        # ⚠️⚠️⚠️ **2026-11-30 —— 必须丢线程池**（`asyncio.to_thread`）
        #
        # ## 症状
        # 用户反馈「**美股几分钟才推一下**」。
        #
        # ## 根因
        # `rest_universe_quotes()` 用 **`urllib.request.urlopen`（同步阻塞）**，
        # 直接 `await` 在 async 函数里 ⇒ **整个事件循环被占住**。
        #
        # 实测（服务器上 curl 直打同一个接口）：
        # ```
        # US_Equity: 2.0s ~ 23.2s   ← 数据源抖动 10 倍
        # CN_Equity_A: 1.1s ~ 24.5s ← 行数少也一样慢！
        # ```
        # ⇒ **抖动在数据源侧**，与标的数量无关。
        # ⇒ 但只要它**同步阻塞**，这段时间内 **WS 推送全部排队**
        # ⇒ 三个 `_poll_market_forever` 共用同一个事件循环 ⇒ CN/HK 也被 US 拖住。
        #
        # ## 修法
        # `asyncio.to_thread` ⇒ 同步 IO 在**工作线程**跑 ⇒ 事件循环不冻结
        # ⇒ **WS 立刻恢复秒级推送**（数据源该慢还是慢，但不再拖累推送）。

        # ---- ① **按需热轮询**（盘中主力）----
        #
        # ⚠️⚠️⚠️ **2026-11-30 —— 这里改成「并行两条」，不是二选一！**
        #
        # ## 为什么不能二选一
        #
        # 「有需求就按需拉，没需求就全量拉」看着合理，但实际会**炸**：
        # ⇒ 只要**任意一个**用户打开某只股票，采集器就切到按需模式
        # ⇒ `md:snap:CN/HK/US` 只剩那几只
        # ⇒ **`/market/quotes`（列表页）/ `/market/rank`（排行榜）/
        #    `/market/distribution`（涨跌分布）全部只返回几只**
        # ⇒ `md:search`（搜索索引）也只有那几只 ⇒ **搜「茅台」搜不到**
        #
        # ## 正确的架构：**两条并行**
        #
        # | 通道 | 频率 | 拉什么 | 喂给谁 |
        # |---|---|---|---|
        # | **① 按需热轮询** | 3~5 秒 | 客户在看的那几十只 | 详情页 / WS 推送 |
        # | **② 全量慢速补齐** | 60~120 秒 | 该市场全量 | `md:snap:*` / `md:search` / 排行榜 |
        #
        # ⇒ 全量降到 60~120 秒一次（不是 5~10 秒）⇒ 数据源压力降 12~24 倍
        # ⇒ 同时**列表页 / 排行榜 / 搜索**永远有数据（最多滞后 1~2 分钟）
        demand_src = _read_quote_subs(market)
        if demand_src:
            rows = await asyncio.to_thread(ds.rest_symbol_quotes, demand_src)
            # ⚠️ 只处理本市场的（按需列表是三个市场混在一起的）
            rows = [r for r in rows if (r.get("region") or "").upper() == market]
        else:
            # ---- ② 无需求 ⇒ 这一轮不拉（等补齐通道）----
            rows = []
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
# ⭐⭐⭐ **全量补齐通道**（2026-11-30）
# --------------------------------------------------------------------------
#
# ## 为什么需要这个独立通道
#
# 「按需拉取」只覆盖**客户正在看**的那几十只 ⇒ 其余 2 万多只的
# `md:snap:*` / `md:search` 就**没人更新**了
# ⇒ **列表页 / 排行榜 / 涨跌分布 / 搜索**会缺数据。
#
# ⇒ 所以：**全量拉不能停**，只是**降频**。
#
# ## 频率怎么定
#
# | 通道 | 频率 | 全量请求量 |
# |---|---|---|
# | 改之前 | US 10s / CN 5s / HK 10s | **每小时 ~570 次全量请求** |
# | 改之后（补齐通道） | US 120s / CN 60s / HK 120s | **每小时 ~180 次** |
#
# ⇒ 数据源压力降 **3~6 倍**，而列表页最多滞后 1~2 分钟（可接受）。
#
# ⚠️ **每个市场一条独立协程** ⇒ US 慢不影响 CN。

FULL_BACKFILL_INTERVAL = {
    "CN": int(os.getenv("FULL_BACKFILL_CN", "60")),
    "HK": int(os.getenv("FULL_BACKFILL_HK", "120")),
    "US": int(os.getenv("FULL_BACKFILL_US", "120")),
}


async def poll_full_market(market: str):
    """拉某市场**全量**快照（低频）⇒ 喂 `md:snap:*` / `md:search` / 排行榜。

    ⚠️⚠️ **必须丢线程池** —— `rest_universe_quotes` 是同步阻塞 IO
    （实测 US 12444 只要 2.0 ~ 23.2 秒）⇒ 直接 await 会冻结事件循环。
    """
    universes = ds.MARKET_UNIVERSES.get(market)
    if not universes:
        return
    try:
        rows = await asyncio.to_thread(ds.rest_universe_quotes, universes=universes)
        rows = [r for r in rows if (r.get("region") or "").upper() == market]
    except Exception as e:  # noqa: BLE001
        log.warning("full backfill %s failed: %s", market, e)
        return
    if rows:
        await handle_quotes(rows, f"full-{market}")


async def _full_market_forever(market: str, interval: int):
    while not _stop.is_set():
        try:
            await poll_full_market(market)
        except Exception as e:  # noqa: BLE001
            log.warning("full backfill %s loop error: %s", market, e)
        await asyncio.sleep(interval)


async def full_backfill_loop():
    """全量补齐 —— **每个市场一条独立协程**，互不拖累。"""
    while not _stop.is_set():
        tasks = []
        for market, interval in FULL_BACKFILL_INTERVAL.items():
            tasks.append(
                asyncio.create_task(_full_market_forever(market, interval))
            )
        await asyncio.gather(*tasks)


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
            # ⚠️ **2026-11-30** —— 记录时刻（重连防抖，见 `WS_RECONNECT_MIN_INTERVAL`）
            _state["ws_reconnect_at"] = time.time()
        await asyncio.sleep(3)


# --------------------------------------------------------------------------
# ⭐⭐⭐ **按需行情订阅**（2026-11-30）—— 「客户看哪只，我们拉哪只」
# --------------------------------------------------------------------------

async def quote_sub_loop():
    """轮询 Redis `md:quote:subs` ⇒ 同步到 `_state["quote_subs"]`。

    ## 为什么需要

    用户反馈「**美股几分钟才推一下**」⇒ 根因是采集器**每 10 秒全量拉**
    US 12444 只（实测单次 **2.0 ~ 23.2 秒**抖动，数据源侧问题）。

    ⇒ 改成**按需**：前端 `liveDemand.ts` 登记需求（组件挂载/卸载）
    ⇒ 这里读到 ⇒ WS 线程**重连**并**只订这些票**。

    ## 与盘口按需的区别

    | | `md:depth:subs` | **`md:quote:subs`** |
    |---|---|---|
    | 订阅内容 | 五档盘口 | **实时行情** |
    | 粒度 | 详情页打开的那 1 只 | **页面上所有在显示的**（几十只） |

    ⚠️ 频率：每 3 秒查一次 Redis（开销极小）。
    """
    last: frozenset[str] = frozenset()
    while not _stop.is_set():
        try:
            r = await writer.redis_client.get()
            # ⚠️ **List（不是 Set）** —— 顺序有意义：
            #    新的排前面（用户刚打开的页面最需要）⇒ 超限时挤掉最老的
            cur = list(await r.lrange("md:quote:subs", 0, -1))
        except Exception as e:  # noqa: BLE001
            log.debug("quote sub read failed: %s", e)
            cur = list(last)
        if set(cur) != last:
            _state["quote_subs"] = list(cur)
            log.info(
                "quote subs changed: %d -> %d (%s)",
                len(last),
                len(cur),
                ",".join(cur[:8])[:120] or "-",
            )
            last = frozenset(cur)
            # ⭐ 让 WS 线程**重连**（它会读到新的 `_state["quote_subs"]`）
            _state["ws_reconnect"] = True
            # ⚠️⚠️⚠️ **2026-11-30 —— 重连「防抖 + 最小间隔」**
            #
            # ## 症状（潜在）
            # 每个用户「打开页面 → 关闭页面」= 需求列表变 2 次
            # ⇒ **2 次 WS 池整体重建**（每条连接 1.5 秒错开启动）
            # ⇒ 几十个用户来回切页面 ⇒ **WS 反复重建**
            # ⇒ 数据源看到「连接风暴」+ 推送中断。
            #
            # ## 修法
            # ① **重连最小间隔**（`WS_RECONNECT_MIN_INTERVAL` = 15 秒）
            #    ⇒ 15 秒内的多次变化**合并成一次**重连；
            # ② 且只把 `ws_reconnect` 置位（不清零）⇒ WS 线程消费后自己清。
            #
            # ⚠️ **深度订阅（`depth_sub_loop`）也有同样问题** ⇒ 一并加防抖。
            _state["ws_reconnect_at"] = time.time()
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

    # ⭐⭐⭐ 启动「全量补齐」通道（2026-11-30）
    #
    # 「按需拉取」只覆盖客户在看的那几十只 ⇒ 其余标的的
    # `md:snap:*` / `md:search` 就没人更新了
    # ⇒ 列表页 / 排行榜 / 涨跌分布 / 搜索会缺数据。
    # ⇒ 全量拉**不能停**，只是**降频**（60~120 秒一次）。
    asyncio.create_task(full_backfill_loop())

    # ⭐ 启动「按需盘口订阅」监听（2026-11-28）
    asyncio.create_task(depth_sub_loop())

    # ⭐⭐⭐ 启动「按需行情订阅」监听（2026-11-30）
    #
    # 「客户在看哪只，我们就拉哪只」⇒ 盘中不再全量拉 US 12444 只
    # ⇒ 数据源压力降一个数量级，WS 推送恢复秒级。
    asyncio.create_task(quote_sub_loop())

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
