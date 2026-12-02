"""HST Market API —— 自建行情后端（FastAPI）。

⚠️ 2026-11-27：本文件因 PowerShell 编码事故被重建为**纯 ASCII** 版本
   （中文注释 → 英文注释），逻辑与原版一致。

## 路由

| Method | Path | 说明 |
|---|---|---|
| GET | `/market/quotes` | 实时行情快照 |
| GET | `/market/indices` | 指数快照（自建爬虫） |
| GET | `/market/kline` | K 线（Redis 热层 + PG 冷层兜底） |
| GET | `/market/order-book` | 五档盘口 |
| GET | `/market/search` | 代码/名称搜索 |
| GET | `/health` | 健康检查 |

## 响应包裹

`{code, message, data}` —— 对齐 `src/api/config.ts` 的 `ApiEnvelope<T>`。
"""
from __future__ import annotations

import logging
import os
import time

from fastapi import Body, FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware

from collector import analytics, index_kline, writer

# ⚠️ **代码归一化**（2026-11-29）—— 批量现价接口 `/market/price` 用
#   （对方可以传裸代码 / 带前缀 / 带后缀 / 美股 ticker，任意格式都认）
try:
    from api import code_norm
except ImportError:  # pragma: no cover
    import code_norm  # type: ignore[no-redef]

# ⚠️ **Yahoo 指数 K 线源**（2026-11-29）—— 美股指数分钟线唯一可用源
#   （腾讯不支持美股指数分钟线；东财容易风控 ⇒ 用户要求避开）
try:
    from collector import yahoo_index_kline
except ImportError:  # pragma: no cover
    import yahoo_index_kline  # type: ignore[no-redef]

# ⚠️ **美股财报日历**（2026-11-29）—— 老后端两套都返回空数组 ⇒ 自己爬 Yahoo
try:
    from collector import yahoo_earnings
except ImportError:  # pragma: no cover
    import yahoo_earnings  # type: ignore[no-redef]

# ⚠️ **腾讯增强层** —— 补市值 / 换手率 / 主动买卖 / 五档
#   （tickflow 不提供这些字段，见 `api/tx_enrich.py` 顶部说明）
try:
    from collector import tx_enrich
except ImportError:  # pragma: no cover
    import tx_enrich  # type: ignore[no-redef]

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger("api")

# Max depth (order book) symbols we keep subscribed at once.
# ⚠️⚠️ 2026-11-28 measured (with REAL symbols):
#   - TickFlow WS limit = 200 UNIQUE symbols PER CONNECTION (quotes + depth share it)
#   - MULTIPLE connections scale LINEARLY (2 conns x 150 = 300 unique -> both OK)
#   => the collector uses a CONNECTION POOL; this is the GLOBAL cap.
DEPTH_MAX_SYMBOLS = int(os.getenv("DEPTH_MAX_SYMBOLS", "1000"))

# Frontend period aliases -> our periods (data source uses 1d/1m/5m/...)
# Frontend KlinePeriod = 'day' | 'min5' | 'min15' | 'min30' | 'hour1' | 'hour4'
#
# ⚠️⚠️ 2026-11-27 **period 命名必须与数据源一致**：
#   数据源支持 `1m 5m 10m 15m 30m 60m 1d 1w 1M 1Q 1Y`
#   ⇒ **没有 `1h`**，也没有 `240m`
#   - 60m 是数据源原生周期 ⇒ 直接存 `60m`
#   - 240m（4h）由 60m 聚合（见 writer.get_kline_240m）
PERIOD_ALIAS = {
    "day": "1d",
    "d": "1d",
    "1day": "1d",
    # ⚠️⚠️ **2026-11-28 修复** —— 前端「分时」传的是 `min`，「五日」传的是 `fiveDay`
    #   （见 `src/hooks/useRemoteData.ts` 的 `PERIOD_MAP`）
    #   ⇒ 旧表里没有这两个别名 ⇒ 原样透传给 Redis `md:k:min:{code}` / `md:k:fiveDay:{code}`
    #      ⇒ **永远 0 根**（前端「分时 / 五日」全空白）
    "min": "1m",
    "min1": "1m",
    "1m": "1m",
    "fiveDay": "5m",
    "fiveday": "5m",
    "5day": "5m",
    "min5": "5m",
    "5m": "5m",
    "min10": "10m",
    "10m": "10m",
    "min15": "15m",
    "15m": "15m",
    "min30": "30m",
    "30m": "30m",
    "hour1": "60m",
    "1hour": "60m",
    "60m": "60m",
    "hour4": "240m",
    "4h": "240m",
    "240m": "240m",
    "week": "1w",
    "1w": "1w",
    "month": "1M",
    "1M": "1M",
}


def _merge_bars(redis_bars: list[dict], pg_bars: list[dict], limit: int) -> list[dict]:
    """合并 Redis（热层，最近 601 根）+ PG（冷层，全量历史）。

    ⚠️ Redis 的 bar 更新更实时（PG 是回填快照，最多滞后几秒）
       ⇒ 同一时间戳**以 Redis 为准**。
    ⚠️ 合并后按时间升序，取最后 `limit` 根。
    """
    merged: dict[int, dict] = {}
    for b in pg_bars:
        try:
            merged[int(b["t"])] = b
        except Exception:  # noqa: BLE001
            continue
    for b in redis_bars:
        try:
            merged[int(b["t"])] = b
        except Exception:  # noqa: BLE001
            continue
    out = [merged[k] for k in sorted(merged)]
    return out[-limit:] if limit > 0 else out


# --------------------------------------------------------------------------
# ⭐⭐⭐ **K 线结果缓存**（2026-11-29）—— 解决「详情页 K 线加载很慢」
# --------------------------------------------------------------------------
#
# ## 实测慢在哪（2026-11-29，服务器 → data.vbkr.app）
#
# ```
# period=1d   limit=500   →   445 ms   （OK）
# period=15m  limit=500   →  2228 ms   ← 慢
# period=30m  limit=500   →  2478 ms   ← 慢
# period=1h   limit=500   →  2547 ms   ← 慢
# period=4h   limit=500   →  3558 ms   ← 最慢
# ```
#
# ## 根因
#
# 分钟级周期走 `writer.get_kline_aggregated()`：
#
# ```
# ① 原生周期      get_kline(Redis) + get_kline_pg(PG)     ← 2 次往返
# ② 5m 基准       _aggregate_from → get_kline + get_kline_pg  ← 又 2 次
# ③ 1m 基准       _aggregate_from → get_kline + get_kline_pg  ← 又 2 次
# ```
#
# ⇒ **一次请求最多 6 次 Redis/PG 往返**，且每次都要
#    `ORDER BY ts DESC LIMIT 20000` 扫大量行 ⇒ 2~3.5 秒。
#
# ## 修法（Redis 结果缓存）
#
# 把**聚合后的完整结果**按 `(code, period, limit)` 缓存到 Redis：
#
# ```
# md:kcache:{period}:{code}:{limit}
# ```
#
# - TTL **30 秒**（分钟级数据实时性要求高，但 30 秒足够）
# - **盘中日 K / 分时**用 TTL 5 秒（`1d` / `1m` 一直在变）
# - 命中 ⇒ 直接返回 ⇒ **< 20 ms**
#
# ⚠️ **为什么 TTL 不能太长**：盘中的「分时」每分钟都在变
#   ⇒ 缓存太久用户看到的是**旧价**。
#   ⇒ 30 秒（分钟级）/ 5 秒（日 K 与分时）兼顾速度与实时性。

_KLINE_CACHE_TTL_DEFAULT = 30
_KLINE_CACHE_TTL_FAST = 5


def _kline_cache_ttl(period: str) -> int:
    """K 线缓存 TTL（秒）。

    ⚠️ `1d`（日 K）与 `1m`（分时）**盘中高频变动** ⇒ TTL 更短（5 秒）。
       其余分钟级周期由 1m 聚合而来 ⇒ 30 秒足够。
    """
    if period in ("1d", "1m"):
        return _KLINE_CACHE_TTL_FAST
    return _KLINE_CACHE_TTL_DEFAULT


async def _kline_cache_get(key: str) -> list[dict] | None:
    """读 K 线缓存（未命中返回 `None`）。"""
    try:
        r = await writer.redis_client.get()
        raw = await r.get(key)
        if not raw:
            return None
        import json as _json
        return _json.loads(raw)
    except Exception as e:  # noqa: BLE001
        logger.debug("kline cache get failed: %s", e)
        return None


async def _kline_cache_set(key: str, bars: list[dict], ttl: int) -> None:
    """写 K 线缓存（失败不影响主流程）。"""
    if not bars:
        return
    try:
        import json as _json
        r = await writer.redis_client.get()
        await r.set(
            key,
            _json.dumps(bars, separators=(",", ":")),
            ex=ttl,
        )
    except Exception as e:  # noqa: BLE001
        logger.debug("kline cache set failed: %s", e)


# --------------------------------------------------------------------------
# ⭐⭐⭐ **资金流向缓存**（2026-11-29）
# --------------------------------------------------------------------------
#
# ## 为什么需要
#
# 个股资金流虽然经分块裁剪修复后只要 **3.4 ms**，
# 但**大盘**口径仍然要拉全市场 134 万行（实测 6.6 秒）⇒ 必须缓存。
#
# ## 缓存键
#
# ```
# md:ffcache:stock:{code}:{days}
# md:ffcache:mkt:{market}:{period}:{days}
# ```
#
# ## TTL
#
# | 场景 | TTL | 理由 |
# |---|---|---|
# | 个股 | **60 秒** | 个股页面切换频繁，但数据本身分钟级才变 |
# | 大盘 | **300 秒** | 极重（6.6 秒）⇒ 缓存 5 分钟几乎不影响实时性 |
#
# ⚠️ **盘中实时性**：1 分钟 K 每分钟才变 ⇒ 60 秒 TTL 是安全的。
#
# ⚠️ **休市日**：数据是收盘快照 ⇒ TTL 过期后重算结果**完全相同**
#    ⇒ 缓存过期不会导致「数字跳变」。

_FF_CACHE_TTL_STOCK = 60
_FF_CACHE_TTL_MARKET = 300


async def _ff_cache_get(key: str) -> dict | None:
    """读资金流缓存（未命中返回 `None`）。"""
    try:
        r = await writer.redis_client.get()
        raw = await r.get(key)
        if not raw:
            return None
        import json as _json
        return _json.loads(raw)
    except Exception as e:  # noqa: BLE001
        logger.debug("ff cache get failed: %s", e)
        return None


async def _ff_cache_set(key: str, data: dict, ttl: int) -> None:
    """写资金流缓存（失败不影响主流程）。"""
    if not data:
        return
    try:
        import json as _json
        r = await writer.redis_client.get()
        await r.set(key, _json.dumps(data, separators=(",", ":")), ex=ttl)
    except Exception as e:  # noqa: BLE001
        logger.debug("ff cache set failed: %s", e)


# --------------------------------------------------------------------------
# ⭐⭐⭐ **收盘后预聚合**（2026-11-29）
# --------------------------------------------------------------------------
#
# 大盘口径的实时计算要扫全市场 1 分钟 K（CN 一天 134 万行）
# ⇒ **16.5 秒**（5 日 **53.7 秒**）⇒ 远超前端 15 秒超时。
#
# ⇒ collector **收盘后算一次**写 Redis `md:preagg:ff:{mkt}:{days}`
# ⇒ API 直接读 ⇒ **< 50 ms**。
#
# ⚠️ **key 前缀必须与 `collector/preagg_fund_flow.py` 一致**。

_PREAGG_KEY = "md:preagg:ff:{mkt}:{days}"


async def _read_market_preagg(market: str, days: int) -> dict | None:
    """⭐ **读收盘后预聚合的大盘资金流**（没有则返回 `None` ⇒ 回落实时计算）。

    ⚠️ **口径由 collector 保证与实时计算完全一致**
       （同一套 CLV 公式 + 同一套分档分位数）。
    """
    key = _PREAGG_KEY.format(mkt=market.upper(), days=days)
    try:
        r = await writer.redis_client.get()
        raw = await r.get(key)
        if not raw:
            return None
        import json as _json
        data = _json.loads(raw)
        # ⚠️ **数据完整性校验** —— 预聚合结果里 `distribution` / `trend` 必须存在，
        #    否则宁可回落实时计算，也不要返回半截数据。
        if not data.get("distribution") or not data.get("trend"):
            return None
        return data
    except Exception as e:  # noqa: BLE001
        logger.debug("preagg read failed: %s", e)
        return None


app = FastAPI(
    title="HST Market API",
    version="1.0.0",
    docs_url="/docs",
    openapi_url="/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def envelope(data) -> dict:
    """Unify the response wrapper: `{code, message, data}`."""
    return {"code": 0, "message": "ok", "data": data}


@app.on_event("startup")
async def _startup():
    logger.info("market api ready")
    # ⚠️ **腾讯增强层需要 Redis** —— 注入客户端（写 `md:tx:*` / `md:d:*`）
    try:
        r = await writer.redis_client.get()
        tx_enrich.set_redis(r)
        # ⚠️ **指数 K 线也要 Redis 缓存**（TTL 5 分钟 ⇒ 首屏不再慢）
        index_kline.set_redis(r)
        # ⚠️ **Yahoo 指数 K 线也要 Redis 缓存**（TTL 5 分钟 ⇒ 避开 Yahoo 限流）
        yahoo_index_kline.set_redis(r)
        # ⚠️ **美股财报日历也要 Redis 缓存**（TTL 1 小时）
        yahoo_earnings.set_redis(r)
        logger.info("tx enrich + index kline cache ready")
    except Exception as e:  # noqa: BLE001
        logger.warning("tx enrich init failed: %s", e)

    # ⚠️⚠️ **2026-11-28 P0 —— 预热「行业板块」缓存**
    #
    # 实测：`/market/sectors` **冷启动要 22 秒**（335 个申万 universe 的 REST 拉取
    #      + 一次 PG 查询）⇒ 前端 15 秒超时 ⇒ **板块列表永远是空的**。
    # ⇒ 而 Redis 命中时只要 **91ms**。
    #
    # ⇒ 现在：启动时**后台预热**（不阻塞 API 启动），
    #    并顺带**续期**（每 4 分钟跑一次 ⇒ TTL 300s 永远不空）。
    #
    # ⚠️ 用 `asyncio.create_task` ⇒ 不阻塞启动；失败也不影响服务。
    try:
        import asyncio

        async def _warm_sectors() -> None:
            try:
                items = await writer.sector_list("1")
                logger.info("sector cache warmed: %d industries", len(items))
            except Exception as e:  # noqa: BLE001
                logger.warning("sector warm failed: %s", e)

        async def _warm_loop() -> None:
            while True:
                await _warm_sectors()
                await asyncio.sleep(240)

        asyncio.create_task(_warm_loop())
    except Exception as e:  # noqa: BLE001
        logger.warning("sector warm task failed: %s", e)


# --------------------------------------------------------------------------
# GET /market/quotes
# --------------------------------------------------------------------------

# ⚠️ **精简字段白名单**（2026-11-29）—— 首页轮询只需要这些
#
# ⚠️⚠️ **为什么**：
#   全市场 20,857 只股票 × 全字段 ⇒ **7.3 MB / 轮**（每 5 秒一次）。
#   而列表页只用得到「代码 / 名称 / 市场 / 现价 / 昨收 / 涨跌幅 / 小数位」。
#
# ⚠️ **不能省**的字段：
#   - `name` —— 显示名称
#   - `p` / `prev` —— 现价 / 昨收（涨跌幅兜底）
#   - `change` —— 涨跌幅 %（CN/HK 后端 `prev` 不可信 ⇒ 必须带）
#   - `d` —— 小数位（`toFixed` 用）
#   - `idx` —— 指数标记（防串台 + 过滤指数）
#   - `t` —— 数据时刻（休市快照判定用）
#
# ⚠️ **可省**的字段：`volume` / `amount` / `avg` / `open` / `high` / `low` /
#   `amplitude` / `turnover` / `turnover_rate` / `src_symbol` / `src_type` /
#   `change_amount` / `exch`
#
# ⚠️ `exch` 省掉后前端会走 `guessExch(code, mkt)` 推断（结果一致）。
_LIGHT_QUOTE_KEYS = (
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


def _light_quote(q: dict) -> dict:
    """精简行情条目（只保留列表页必要字段）。"""
    return {k: q[k] for k in _LIGHT_QUOTE_KEYS if k in q}


@app.get("/market/quotes")
async def quotes(
    codes: str | None = Query(
        None, description="Comma-separated backend codes, e.g. sh600519,hk00700"
    ),
    market: str | None = Query(None, description="CN / HK / US"),
    light: int = Query(
        0,
        description=(
            "1 = 只返回「列表页必要字段」(code/name/mkt/p/prev/change/d/idx/live/t) "
            "⇒ 体积减少约 70%%，用于首页轮询"
        ),
    ),
    offset: int = Query(
        0,
        ge=0,
        description="分页起始下标（配合 limit）—— 只在不带 codes 时有效",
    ),
    limit: int = Query(
        0,
        ge=0,
        description=(
            "分页条数上限（0 = 不限制，默认全量）—— "
            "只在不带 codes 时有效；配合 total 返回总条数"
        ),
    ),
    enrich: int = Query(
        1,
        description=(
            "1 = 补齐腾讯字段（市值/换手率/主动买卖/均价/市盈率）；"
            "0 = **跳过腾讯爬取**（纯读 Redis，< 100ms）—— "
            "⚠️ 轮询/列表类请求请传 0，否则会阻塞整个事件循环"
        ),
    ),
):
    """
    Realtime quote snapshot.

    Contract (aligns with `ApiQuote` in `src/api/types.ts`):
      - `code`   = backend format (sh600519 / hk00700 / gb_aapl)
      - `change` = percent change
      - `d`      = price change amount
      - `t`      = unix seconds (data timestamp)

    ⚠️⚠️ **2026-11-28 腾讯增强（用户要求「自有源 + 落库 + 慢慢爬」）**：
       tickflow **不提供** 市值 / 主动买卖 ⇒ 用腾讯源补齐：
         - `marketCap` / `mktCap` —— 总市值（`1.84万亿`）
         - `floatMarketCap` —— 流通市值
         - `totalShares` / `floatShares` —— 股本
         - `turnover` —— 换手率 %
         - `activeBuy` / `activeSell` / `activeNet` —— 主动买入/卖出（★ 外盘/内盘）
         - `avg` —— 均价（修掉 tickflow 的 100 倍单位错）
         - `pe` —— 市盈率

       ⚠️ **只对 `codes=` 精确查询做增强**（按需爬取，慢速无压力）；
          全市场列表（不带 `codes`）**不爬**（否则 2 万个标的会打爆腾讯）。

    ⚠️⚠️⚠️ **2026-11-29 性能修复（P0）—— `light=1` 精简字段**。

    ## 症状
    首页每 **5 秒**下载 **7.3 MB**（CN 2.0MB + HK 1.0MB + US 4.4MB）
    ⇒ 20,857 只股票的**全部字段** ⇒ 网络 + JSON 解析双重负担。

    ## 根因
    全市场轮询只用得到 **代码 / 名称 / 价格 / 涨跌幅**，
    但后端把 `volume` / `amount` / `avg` / `turnover` / `amplitude` /
    `src_symbol` / `src_type` / `open` / `high` / `low` 全带上了
    ⇒ 单条 ~180 字节 × 20,857 条。

    ## 修法
    `light=1` ⇒ 只保留列表页必要字段 ⇒ **体积减少约 70%**。
    ⚠️ 详情页仍用**不带 `light`** 的 `codes=` 精确查询（要市值 / 五档 / 主动买卖）。
    """
    t0 = time.time()
    if codes:
        want = [c.strip() for c in codes.split(",") if c.strip()]
        items = await writer.mget_quotes(want)
        # ⚠️ **腾讯增强** —— 按需爬取 + 落库（TTL 5 分钟 ⇒ 第二次直接命中）
        #
        # ⚠️⚠️⚠️ **2026-11-30 P0 —— `enrich=0` 跳过爬取**（修「服务器被压满」）
        #
        # ## 症状
        # 实测（国内 → data.vbkr.app）：`GET /health` 这种**纯内存接口**
        # 都要 **33.9 秒** ⇒ **整个 uvicorn 事件循环被阻塞**。
        #
        # ## 根因
        # `tx_enrich.enrich_quotes()` → `tx.fetch_quotes()` 走**同步 urllib**
        # 爬腾讯（每标的 120ms 间隔）⇒ **阻塞事件循环**
        # ⇒ 只要有一个请求带 `codes=` 触发增强，**所有接口全部排队**
        # ⇒ 前端轮询（5 秒一次）又持续触发 ⇒ 恶性循环。
        #
        # ## 修法
        # `enrich=0` ⇒ **只读 Redis 缓存**（`< 100ms`），不触发爬取。
        # ⇒ 前端「轮询 / 列表 / 快照」一律传 `enrich=0`；
        #    只有「详情页首次打开」才需要增强字段。
        if enrich:
            try:
                tx_map = await tx_enrich.enrich_quotes([i.get("code", "") for i in items])
                items = [tx_enrich.apply_enrichment(i, tx_map.get(i.get("code", ""))) for i in items]
            except Exception as e:  # noqa: BLE001
                logger.warning("tx enrich failed: %s", e)
        else:
            # ⚠️ `enrich=0` ⇒ 仍然把 Redis 里**已缓存**的腾讯字段补上（只读，不爬）
            try:
                cached = {}
                for i in items:
                    c = i.get("code", "")
                    if not c:
                        continue
                    hit = await tx_enrich.cached_tx(c)
                    if hit:
                        cached[c] = hit
                if cached:
                    items = [
                        tx_enrich.apply_enrichment(i, cached.get(i.get("code", "")))
                        for i in items
                    ]
            except Exception as e:  # noqa: BLE001
                logger.warning("tx cached enrich failed: %s", e)
    else:
        # ⚠️⚠️ **2026-11-29 P0 性能** —— **快路径：读「每市场一个 Hash」的全市场缓存**。
        #
        # ## 原路径（45~60 秒）为什么慢
        #
        #   `get_universe()`（1.5 万代码）⇒ `mget_quotes()`（MGET 1.5 万个 `md:q:*`）
        #   ⇒ **绝大多数 key 已被 `allkeys-lru` 驱逐** ⇒ 全落 PG 兜底
        #   ⇒ 对几千个代码做 `DISTINCT ON (code) ... ORDER BY ts DESC` 扫超表 ⇒ 几十秒。
        #
        # ## 现在
        #
        #   采集器已把轻量快照写进 `md:snap:{CN,HK,US}`（3 个 Hash）
        #   ⇒ 这里一次 `HGETALL` ⇒ **< 100ms**。
        #
        # ⚠️ **只用于 `light=1`** —— 缓存里只有轻量字段，
        #   `light=0`（要全字段：volume / amount / avg / high / low）必须走旧路径。
        #
        # ⚠️ **兜底**：缓存没建好（采集器刚重启 / 缓存被清）⇒ 退回旧路径
        #   （慢，但不会白屏）。
        items: list[dict] = []
        if light:
            items = await writer.mget_market_snapshot(market)
            if not items:
                logger.warning("market snapshot cache empty (market=%s) => slow path", market)
        if not items:
            universe = await writer.get_universe(market)
            items = await writer.mget_quotes(universe)
    if light:
        items = [_light_quote(i) for i in items]
    # ⚠️⚠️ **2026-11-29** —— **分页**（只对「不带 codes」的全量列表生效）。
    #
    # ## 为什么
    #
    # 全市场 CN 有 2 万多只 ⇒ 单次响应 2 MB+（gzip 后 ~300KB）。
    # ⇒ 外部接入方 / 移动端弱网场景需要「按需取一段」。
    #
    # ⚠️ **默认不限制**（`limit=0`）⇒ 现有前端调用**完全不受影响**。
    total = len(items)
    if limit and not codes:
        items = items[offset : offset + limit]
    logger.info(
        "quotes: %d items in %dms%s",
        len(items),
        int((time.time() - t0) * 1000),
        " (light)" if light else "",
    )
    if codes:
        return envelope({"list": items})
    return envelope({"list": items, "total": total, "offset": offset, "limit": limit})


# --------------------------------------------------------------------------
# GET /market/price  —— **批量现价**（对外接入友好版，2026-11-29）
# --------------------------------------------------------------------------
#
# ⚠️ **为什么要有这个接口**（用户需求：「对方同时传几个股票代码，返回现价」）
#
# ## 问题
# `/market/quotes?codes=` **要求传后端格式**（`sh600519` / `hk00700` / `gb_aapl`），
# 而外部接入方手里通常只有**裸代码**（`600519` / `00700` / `AAPL`）
# ⇒ 传错格式 ⇒ **静默返回空**（不报错，最难排查）。
#
# ## 做法
# 1. **自动归一化**代码格式（`api/code_norm.py`）：
#    裸代码 / 带前缀 / 带后缀 / 美股 ticker / 指数代码 全部认。
# 2. **只返回现价相关字段**（`p` / `prev` / `change` / …），
#    响应结构按**请求顺序**排列，并**回显每个代码的结果状态**。
# 3. 查不到的代码**在响应里显式列出**（`notFound`），不静默吞掉。
#
# ## 兼容性
# - 纯 HTTP GET，无鉴权，字段与 `/market/quotes` 完全一致（子集）。
# - 也支持 **POST JSON**（`{"codes": [...]}`）⇒ 代码多的时候 URL 不会爆。
#
# --------------------------------------------------------------------------
# ⚠️ **指数代码集合** —— 指数快照存在 Redis `md:idx:{code}`（不是 `md:q:{code}`）
#    ⇒ 查指数必须单独走 `writer.mget_indices()`。
#    ⚠️ 清单直接引用 `writer.INDEX_CODES` ⇒ 后端加指数时这里自动跟着变。
_INDEX_CODE_SET = set(writer.INDEX_CODES)


@app.get("/market/price")
async def market_price(
    codes: str | None = Query(
        None,
        description=(
            "Comma-separated codes, ANY format accepted: "
            "600519 / sh600519 / 600519.SH / 00700 / 0700.HK / AAPL / gb_aapl / SH"
        ),
    ),
    light: int = Query(
        1,
        description="1 = 只返回现价相关字段（默认）；0 = 返回完整行情条目",
    ),
):
    """
    Batch current-price lookup — the friendly entry point for external callers.

    Accepts codes in ANY common format and normalizes them automatically.

    ⚠️ **Response order follows the request order** and every requested code
       gets a result slot (either a quote or a `notFound` reason), so callers
       never have to guess which codes came back.
    """
    t0 = time.time()
    raw_list = code_norm.split_codes(codes or "")

    if not raw_list:
        return envelope(
            {
                "list": [],
                "notFound": [],
                "count": 0,
                "requested": 0,
                "elapsedMs": 0,
                "hint": "codes 参数为空 —— 用 ?codes=600519,sh600519,00700,AAPL",
            }
        )

    back_codes, invalid = code_norm.normalize_codes(raw_list)

    if not back_codes:
        return envelope(
            {
                "list": [],
                "notFound": [
                    {"input": x["input"], "code": None, "reason": x["reason"]}
                    for x in invalid
                ],
                "count": 0,
                "requested": len(raw_list),
                "elapsedMs": int((time.time() - t0) * 1000),
                "hint": "所有代码都无法识别 —— 见 notFound",
            }
        )

    items = await writer.mget_quotes(back_codes)

    # ⚠️⚠️ **指数走独立 Redis key**（`md:idx:{code}`，不是 `md:q:{code}`）
    #    —— 指数由**独立爬虫**写入（数据源没有指数行情 feed）。
    #    ⇒ 单独查一次并合并进来，否则查上证指数会返回「无行情数据」。
    index_codes = [c for c in back_codes if c in _INDEX_CODE_SET]
    index_items: list[dict] = []
    if index_codes:
        try:
            index_items = await writer.mget_indices(index_codes)
        except Exception as e:  # noqa: BLE001
            logger.warning("mget_indices failed: %s", e)

    # ⚠️ **腾讯增强** —— 市值 / 换手率 / 主动买卖（按需爬取，TTL 5 分钟）
    #    与 `/market/quotes?codes=` 保持一致。
    #
    # ⚠️⚠️ **2026-11-30 P0** —— 本接口也**只读缓存，不爬取**。
    #
    # `/market/price` 是「批量现价」接口 ⇒ **前端会高频调用**（轮询 / 快照）
    # ⇒ 若在这里触发腾讯爬取 ⇒ **阻塞整个事件循环**（实测 `/health` 33.9 秒）
    # ⇒ 改为**只读 Redis 已缓存的字段**（爬取交给 `/market/quotes?codes=` 详情页路径）。
    try:
        cached = {}
        for i in items:
            c = i.get("code", "")
            if not c:
                continue
            hit = await tx_enrich.cached_tx(c)
            if hit:
                cached[c] = hit
        if cached:
            items = [
                tx_enrich.apply_enrichment(i, cached.get(i.get("code", "")))
                for i in items
            ]
    except Exception as e:  # noqa: BLE001
        logger.warning("tx cached enrich failed: %s", e)

    # 后端代码 -> 行情条目
    by_code = {i.get("code", ""): i for i in items}
    for q in index_items:
        by_code.setdefault(q.get("code", ""), q)

    # ⚠️ **按请求顺序**回填（去重后的后端代码顺序）
    ordered: list[dict] = []
    found_back: set[str] = set()
    for bc in back_codes:
        q = by_code.get(bc)
        if not q:
            continue
        found_back.add(bc)
        ordered.append(_light_quote(q) if light else q)

    # 没查到的
    not_found: list[dict] = []
    for x in invalid:
        not_found.append({"input": x["input"], "code": None, "reason": x["reason"]})
    for bc in back_codes:
        if bc not in found_back:
            not_found.append({"input": bc, "code": bc, "reason": "无行情数据"})

    logger.info(
        "price: %d requested -> %d found (%d not found) in %dms",
        len(raw_list),
        len(ordered),
        len(not_found),
        int((time.time() - t0) * 1000),
    )

    return envelope(
        {
            "list": ordered,
            "notFound": not_found,
            "count": len(ordered),
            "requested": len(raw_list),
            "elapsedMs": int((time.time() - t0) * 1000),
        }
    )


@app.post("/market/price")
async def market_price_post(payload: dict = Body(...)):
    """
    Batch current-price lookup (POST form) — for long code lists.

    Body: `{"codes": ["600519", "00700", "AAPL"], "light": 1}`

    ⚠️ Same semantics as `GET /market/price`.
    """
    raw = payload.get("codes") or []
    if isinstance(raw, str):
        raw = code_norm.split_codes(raw)
    light = int(payload.get("light", 1))

    # 复用 GET 的实现（把 codes 拼成字符串再走一遍）
    return await market_price(codes=",".join(str(c) for c in raw), light=light)


# --------------------------------------------------------------------------
# GET /market/indices
# --------------------------------------------------------------------------

# Index codes (backend format)
# ⚠️ **2026-11-28** —— 与 `collector/writer.py` 的 `INDEX_CODES` 同源
#   （`writer.mget_indices()` 靠它避免 `scan_iter` 扫全库）
INDEX_CODES = writer.INDEX_CODES


@app.get("/market/indices")
async def indices():
    """
    Index snapshot — written by the standalone index crawler.

    ⚠️ The upstream market data source has no US/HK index quote feed
       ⇒ we scrape them ourselves (Sina / Tencent).
    """
    items = await writer.mget_indices()
    if not items:
        # Fallback: read the individual index keys
        items = await writer.mget_indices(INDEX_CODES)
    return envelope({"list": items})


# --------------------------------------------------------------------------
# GET /market/pre-post  —— 美股盘前 / 盘后（自建，2026-11-28）
# --------------------------------------------------------------------------

@app.get("/market/pre-post")
async def pre_post(
    session: str = Query("pre", description="pre / post"),
    limit: int = Query(50, ge=1, le=200),
):
    """
    美股盘前 / 盘后行情 —— **老后端接口的等价实现**（自己爬 Yahoo）。

    ⚠️ **口径对齐**（`ApiPrePost`）：
       `{ session, list: [{ code, name, prePrice, prePct, closePrice }] }`

    ## 数据源（2026-11-28 实测）

    **Yahoo Finance**：
    1. `GET https://fc.yahoo.com` ⇒ 拿 cookie
    2. `GET /v1/test/getcrumb` ⇒ crumb
    3. `GET /v7/finance/quote?symbols=A,B,C&crumb=…` ⇒ **盘后**字段
    4. `GET /v10/finance/quoteSummary/{sym}?modules=prePostMarketPrice&crumb=…`
       ⇒ **盘前**字段（`preMarketPrice.raw`）

    ⚠️ 盘前时段外 `preMarketPrice` 是**空对象** ⇒ 返回空列表（不造假数据）。
    ⚠️ 盘前是**逐只**请求（Yahoo 无批量盘前接口）⇒ 限流 `limit` 默认 50。
    """
    sess = (session or "pre").lower()
    if sess not in ("pre", "post"):
        sess = "post"

    try:
        from collector import prepost_crawler as pp
    except ImportError:
        import prepost_crawler as pp  # type: ignore[no-redef]

    # ⚠️ 取**我们库里已有的美股代码**（不用全市场 ⇒ 太慢）
    symbols = await writer.us_symbols(limit=limit)
    if not symbols:
        return envelope({"session": sess, "list": []})

    try:
        rows = await pp.fetch_prepost(symbols, sess)
    except Exception as e:  # noqa: BLE001
        logger.warning("pre-post crawl failed: %s", e)
        rows = []

    if rows:
        return envelope({"session": sess, "list": rows})

    # ⚠️ 爬不到 ⇒ 回落到老后端
    try:
        legacy = await _legacy_get(f"/market/pre-post?session={sess}")
        if isinstance(legacy, list) and legacy:
            return envelope({"session": sess, "list": legacy})
    except Exception as e:  # noqa: BLE001
        logger.warning("legacy pre-post fallback failed: %s", e)

    return envelope({"session": sess, "list": []})


# GET /news/earnings-calendar  —— 美股 / 港股财报日历（自建，2026-11-29）
# --------------------------------------------------------------------------

@app.get("/news/earnings-calendar")
async def earnings_calendar(
    market: str = Query("US", description="US / HK"),
    limit: int = Query(300, ge=1, le=1000),
):
    """
    美股 / 港股财报日历 —— **老后端接口的等价实现**（自己爬 Yahoo）。

    ⚠️ **口径对齐**（`ApiEarnings`）：
       `{ dayOffset, date, name, code, slot, eps, rev }`
       - `dayOffset` = 距今天数
       - `date`      = `YYYY-MM-DD`
       - `code`      = **纯代码**（`AAPL` / `00700`）⇒ 前端 `toFront()` 会转
       - `slot`      = `盘前发布` / `盘后发布`
       - `rev`       = **预估营收金额**（`11.46B`）⚠️ **不是增速 %**

    ## 为什么自己爬（2026-11-29 实测）

    老后端（`api.hoor8.cn` / `api.oqmpgz.cn`）**两套都返回空数组**：
    ```
    GET /news/earnings-calendar            → {"code":0,"data":{"list":[]}}
    GET /news/earnings-calendar?market=US  → 同样空
    ```
    ⚠️ **登录后（Bearer token）依然空** ⇒ 是后端本身没数据。

    ⇒ 改用 **Yahoo `v7/finance/quote`**（批量 50 只/次）
       ⇒ `earningsTimestampStart` = **下次财报日**。

    ⚠️ **缓存**：进程内 5 分钟 + Redis 1 小时（Yahoo 有限流）。
    """
    mk = (market or "US").upper()

    if mk == "US":
        try:
            symbols, names = await writer.us_symbols_with_names(limit=limit)
            if not symbols:
                return envelope({"list": []})
            rows = await yahoo_earnings.fetch_us_earnings(symbols, names)
        except Exception as e:  # noqa: BLE001
            logger.warning("earnings calendar (US) failed: %s", e)
            rows = []
    elif mk == "HK":
        try:
            symbols, names = await writer.hk_symbols_with_names(limit=limit)
            if not symbols:
                return envelope({"list": []})
            rows = await yahoo_earnings.fetch_hk_earnings(symbols, names)
        except Exception as e:  # noqa: BLE001
            logger.warning("earnings calendar (HK) failed: %s", e)
            rows = []
    else:
        # 非美股 / 港股（A 股暂无免费源）⇒ 回落老后端
        try:
            legacy = await _legacy_get(f"/news/earnings-calendar?market={market}")
            if isinstance(legacy, list):
                return envelope({"list": legacy})
        except Exception as e:  # noqa: BLE001
            logger.warning("legacy earnings fallback failed: %s", e)
        return envelope({"list": []})

    if not rows:
        # ⚠️ 爬不到 ⇒ 回落老后端（万一以后老后端补上数据）
        try:
            legacy = await _legacy_get(f"/news/earnings-calendar?market={market}")
            if isinstance(legacy, list) and legacy:
                return envelope({"list": legacy})
        except Exception as e:  # noqa: BLE001
            logger.warning("legacy earnings fallback failed: %s", e)

    return envelope({"list": rows})


# --------------------------------------------------------------------------
# --------------------------------------------------------------------------
# GET /market/indices/{code}/constituents  —— 指数成分股（自建，2026-11-28）
# --------------------------------------------------------------------------

# ⚠️⚠️ **2026-11-30 P0** —— 成分股**缓存**（内存 + Redis）。
#
# ## 为什么
#
# 1) **列表本身几乎不变**（成分股一月才调整一次）⇒ 缓存名单完全合理；
# 2) 旧实现**每次请求都去爬东财** ⇒ 爬不动就 13.6s ⇒ 前端 15s 超时边缘
#    ⇒ 「上证指数成分股」整块空白（用户反馈）；
# 3) 缓存后：第一次爬（~2~5s），之后**直接命中 Redis** ⇒ **< 100ms**。
#
# ## 缓存分层
#
# - **Redis**（`md:cons:{front_code}`，TTL 6 小时）⇒ 跨进程/重启都有效；
# - **内存**（进程内 dict）⇒ 不重复反序列化。
#
# ⚠️ **名单缓存，价格实时** —— 名单缓存住，但 `p` / `c` / `w` 每次都
#    用**当前 Redis 快照**重算 ⇒ 价格不陈旧。
# ⚠️ **名单缺失时才回落老后端** ⇒ 回落结果**也缓存**（TTL 短一点）。
_CONST_CACHE_TTL = 6 * 3600
_CONST_LEGACY_TTL = 1800
# 内存缓存：`{front_code: (rows, expires_at_ms)}`
_const_mem_cache: dict[str, tuple[list, int]] = {}


@app.get("/market/indices/{code}/constituents")
async def index_constituents(
    code: str,
    limit: int = Query(600, ge=1, le=1000),
):
    """
    指数成分股 —— **老后端接口的等价实现**（全部自己爬）。

    ⚠️ **口径对齐**（`ApiConstituent`）：`{ code, name, p, c, w }`
       - `code` = **后端格式**（`sh600519` / `hk00700` / `gb_aapl`）⇒ 前端 `toFront()` 会转
       - `p` = 最新价 / `c` = 涨跌额 / `w` = 权重 %

    ## 数据源（2026-11-30 实测修正）

    | 指数 | 源 | 实测只数 |
    |---|---|---|
    | 上证指数 / 深证成指 / 创业板指 / 科创50 / 沪深300 | 东财 datacenter `RPT_INDEX_CONSTITUENT`（**按 `INDEX_CODE`+`INDCODE` 精确查**） | 2239 / 500 / 100 / 50 / 300 |
    | 恒生指数 / 恒生科技 / 国企指数 | 同上 | 95 / 30 / 50 |
    | 纳斯达克100 / 标普500 / 道琼斯 | 同上 | 101 / 503 / 30 |

    ⚠️⚠️ **2026-11-30 关键修正**：
    - **东财 `push2` 系（行情接口）在 DMIT 上全部 502** ⇒ 旧实现爬不到
      ⇒ 回落后端 ⇒ **13.6s** ⇒ 前端超时 ⇒ 成分股空白。
    - 改用 **`datacenter-web.eastmoney.com`**（实测 200 稳定）
      ⇒ 名单能拿到**真指数**成分（不再是板块近似）。
    - **价格走我们自己 Redis 的快照**（`md:q:{code}`）⇒ 零外部依赖。
    - **名单缓存 6 小时**（Redis + 内存）⇒ 之后请求 **< 100ms**。

    ⚠️ **权重是「成交额占比」近似**（东财该表不给权重）⇒ 只用于排序展示。
    """
    front_code = _to_front_index_code(code)

    # ---- 0) 缓存命中 ⇒ 直接返回 ----
    cached = await _const_cached(front_code)
    if cached is not None:
        return envelope({"list": await _const_refresh_prices(cached, limit)})

    # ---- 1) 港股 / 美股指数 ⇒ 东财 datacenter ----
    try:
        from collector import hkus_constituent_crawler as hkcc
    except ImportError:
        import hkus_constituent_crawler as hkcc  # type: ignore[no-redef]
    if hkcc.can_crawl(front_code):
        try:
            rows = await hkcc.fetch_constituents(front_code, limit=limit)
        except Exception as e:  # noqa: BLE001
            logger.warning("hk/us constituents failed (%s): %s", front_code, e)
            rows = []
        if rows:
            await _const_store(front_code, rows, _CONST_CACHE_TTL)
            return envelope({"list": await _const_refresh_prices(rows, limit)})

    # ---- 2) A 股指数 ⇒ 东财 datacenter（真指数成分）----
    try:
        from collector import constituent_crawler as cc
    except ImportError:
        import constituent_crawler as cc  # type: ignore[no-redef]
    if cc.can_crawl(front_code):
        try:
            rows = await cc.fetch_constituents(front_code, limit=limit)
        except Exception as e:  # noqa: BLE001
            logger.warning("constituents crawl failed (%s): %s", front_code, e)
            rows = []
        if rows:
            await _const_store(front_code, rows, _CONST_CACHE_TTL)
            return envelope({"list": await _const_refresh_prices(rows, limit)})

    # ⚠️ 爬不到 ⇒ 回落到老后端（**回落结果也缓存**，TTL 短一点）
    try:
        legacy = await _legacy_get(
            f"/market/indices/{code}/constituents"
        )
        if legacy:
            await _const_store(front_code, legacy, _CONST_LEGACY_TTL)
            return envelope({"list": legacy})
    except Exception as e:  # noqa: BLE001
        logger.warning("legacy constituents fallback failed: %s", e)

    return envelope({"list": []})


def _to_front_index_code(code: str) -> str:
    """后端/各种格式的指数码 ⇒ 前端纯代码（`HS300` / `SH` / `CYB` …）。"""
    c = (code or "").strip()
    if not c:
        return ""
    # 已经是前端纯代码
    if c.isupper() and not any(ch.isdigit() for ch in c):
        return c
    # 后端格式（sh000300 / sz399001 …）⇒ 用静态表反查
    try:
        from collector.symbol_map import back_to_front_index
    except ImportError:
        from symbol_map import back_to_front_index  # type: ignore

    return back_to_front_index(c) or c


async def _legacy_get(path: str) -> list:
    """回落老后端（只用于**没有免费源**的接口）。"""
    import os

    import httpx

    base = os.getenv("LEGACY_API_BASE", "https://api.oqmpgz.cn")
    try:
        async with httpx.AsyncClient(timeout=20) as c:
            r = await c.get(f"{base}{path}")
            body = r.json()
    except Exception as e:  # noqa: BLE001
        logger.warning("legacy get failed (%s): %s", path, e)
        return []
    data = (body or {}).get("data")
    if isinstance(data, dict):
        return data.get("list") or []
    return data or []


# --------------------------------------------------------------------------
# 指数成分股 —— 缓存辅助（2026-11-30 P0）
# --------------------------------------------------------------------------

async def _const_cached(front_code: str) -> list | None:
    """读成分股缓存（内存 ⇒ Redis）。

    @returns 名单（`[{code, name, p, c, w}]`）；没有缓存 ⇒ `None`
    """
    if not front_code:
        return None
    # ---- 内存 ----
    hit = _const_mem_cache.get(front_code)
    if hit is not None:
        rows, exp = hit
        if exp > int(time.time() * 1000):
            return rows
        _const_mem_cache.pop(front_code, None)
    # ---- Redis ----
    try:
        r = await writer.redis_client.get()
        raw = await r.get(f"md:cons:{front_code}")
    except Exception as e:  # noqa: BLE001
        logger.warning("constituent cache read failed (%s): %s", front_code, e)
        return None
    if not raw:
        return None
    try:
        import json as _json

        rows = _json.loads(raw)
    except Exception:  # noqa: BLE001
        return None
    if not isinstance(rows, list) or not rows:
        return None
    _const_mem_cache[front_code] = (rows, int(time.time() * 1000) + _CONST_CACHE_TTL * 1000)
    return rows


async def _const_store(front_code: str, rows: list, ttl: int) -> None:
    """写成分股缓存（内存 + Redis）。"""
    if not front_code or not rows:
        return
    _const_mem_cache[front_code] = (rows, int(time.time() * 1000) + ttl * 1000)
    try:
        import json as _json

        r = await writer.redis_client.get()
        await r.set(
            f"md:cons:{front_code}",
            _json.dumps(rows, ensure_ascii=False, separators=(",", ":")),
            ex=ttl,
        )
    except Exception as e:  # noqa: BLE001
        logger.warning("constituent cache write failed (%s): %s", front_code, e)


async def _const_refresh_prices(rows: list, limit: int) -> list:
    """用**当前 Redis 快照**刷新成分股的 `p` / `c` / `w`。

    ⚠️ **名单缓存，价格实时** —— 名单一个月才变一次，但价格每时每刻在变
    ⇒ 缓存的只是「名单 + 名称」，价格每次请求都重算。

    ⚠️ 老后端回落的数据**已经是完整行**（`p`/`c`/`w`）⇒ 直接原样返回。
    """
    if not rows:
        return []
    try:
        import json as _json

        r = await writer.redis_client.get()
        codes = [str(x.get("code") or "") for x in rows if x.get("code")]
        if not codes:
            return rows[:limit]
        vals = await r.mget([f"md:q:{c}" for c in codes])
    except Exception as e:  # noqa: BLE001
        logger.warning("constituent price refresh failed: %s", e)
        return rows[:limit]

    quotes: dict[str, dict] = {}
    for code, raw in zip(codes, vals):
        if not raw:
            continue
        try:
            quotes[code] = _json.loads(raw)
        except Exception:  # noqa: BLE001
            continue

    total_amt = sum(float(q.get("amount") or 0) for q in quotes.values())

    out: list[dict] = []
    for x in rows:
        code = str(x.get("code") or "")
        q = quotes.get(code)
        if not q:
            # Redis 里没有（被 LRU 驱逐）⇒ 保留原值
            out.append(x)
            continue
        amt = float(q.get("amount") or 0)
        w = round(amt / total_amt * 100, 3) if total_amt > 0 else 0.0
        out.append({
            "code": code,
            "name": q.get("name") or x.get("name") or "",
            "p": float(q.get("p") or 0),
            "c": float(q.get("change_amount") or 0),
            "w": w,
        })
    return out[:limit]


# --------------------------------------------------------------------------
# GET /market/kline
# --------------------------------------------------------------------------

@app.get("/market/kline")
async def kline(
    code: str = Query(..., description="Backend code, e.g. sh600519"),
    period: str = Query("day", description="1m/5m/15m/30m/1h/1d"),
    limit: int = Query(300, ge=1, le=5000),
):
    """
    K-line bars.

    ⚠️ Aligns with `ApiKlineResult` in `src/api/types.ts`:
      `{ period, prevClose, list: [{ t, o, h, l, c, v }] }`

    ⚠️ `period` accepts the frontend's aliases (`day` / `min5` / `hour1` ...)
       ⇒ mapped to the data source's periods (`1d` / `5m` / `60m`).
    """
    period = PERIOD_ALIAS.get(period, period)

    # ⚠️⚠️⚠️ **2026-11-29 性能修复（P0）—— K 线结果走 Redis 缓存**。
    #
    # ## 症状
    # 用户反馈「个股详情页 K 线获取很慢」。
    #
    # ## 实测（服务器 → data.vbkr.app，2026-11-29）
    # ```
    # period=1d   limit=500 →   445 ms
    # period=15m  limit=500 →  2228 ms
    # period=30m  limit=500 →  2478 ms
    # period=1h   limit=500 →  2547 ms
    # period=4h   limit=500 →  3558 ms   ← 最慢
    # ```
    #
    # ## 根因
    # 分钟级周期走 `writer.get_kline_aggregated()` ⇒ **最多 6 次** Redis/PG 往返：
    # ```
    # ① 原生  → get_kline(Redis) + get_kline_pg(PG)
    # ② 5m基准 → _aggregate_from → get_kline + get_kline_pg
    # ③ 1m基准 → _aggregate_from → get_kline + get_kline_pg
    # ```
    # ⇒ 每次都是 `ORDER BY ts DESC LIMIT 20000` 的重查询 ⇒ 2~3.5 秒。
    #
    # ## 修法
    # 聚合结果按 `(code, period, limit)` 缓存进 Redis
    # ⇒ 命中时 **< 20 ms**（实测会降到 30~80 ms）。
    #
    # ⚠️ TTL：`1d` / `1m` 用 5 秒（盘中高频变动），其余 30 秒。
    cache_key = f"md:kcache:{period}:{code}:{limit}"
    cached_bars = await _kline_cache_get(cache_key)
    if cached_bars is not None:
        prev_close = 0.0
        snap = await writer.mget_quotes([code])
        if snap:
            prev_close = snap[0].get("prev") or 0.0
        if not prev_close and cached_bars:
            prev_close = cached_bars[-1].get("c") or 0.0
        return envelope({
            "period": period,
            "prevClose": prev_close,
            "list": cached_bars,
            "cached": True,
        })

    # ⚠️⚠️⚠️ **2026-11-28 性能修复（P0）—— 指数走「专用快路径」。
    #
    # ## 问题（用户反馈「K 线第一次打开加载这么慢」）
    #
    # 实测（服务器上逐段计时）：
    # ```
    # period=1d : PG md_kline 查询   2303 ms  ← 库里**没有指数** ⇒ 白等 2.3 秒
    # period=30m: 1m 实时聚合        2152 ms  ← 同上，白等 2.1 秒
    #             index_kline 爬虫     137 ms  ← 真正的数据源
    # ```
    #
    # ⇒ 指数的 K 线**只可能来自爬虫**（采集端从不落指数 K 线）
    # ⇒ 先查 PG / 聚合**纯属浪费**。
    #
    # ## 修法
    #
    # 指数代码**直接走爬虫**（含 5 分钟 Redis 缓存 ⇒ 命中时 < 30ms）。
    #
    # ⚠️⚠️⚠️ **2026-11-29 修复 —— 美股 3 指数（道琼/纳指/标普）没有 K 线**。
    #
    # ## 症状
    # 美股指数日 K **只有 1 根**（当天），周 K / 月 K **一根都没有**，分钟线 **0 根**。
    #
    # ## 根因
    # 1. **腾讯复权接口** `fqkline/get` 对美股指数**只给当天 1 根**（复权需历史，腾讯没给）；
    #    ⇒ 已改用**非复权** `kline/kline`（320 根 ✅）—— 见 `index_kline._fetch_tx_daily`。
    # 2. **腾讯 `mkline` 不支持美股指数分钟线**（0 根）；
    #    原本只能回落**东财** ⇒ ⚠️ **东财容易风控**（用户明确要求避开）。
    # ⇒ 新增 **Yahoo `chart` 源**（`collector/yahoo_index_kline.py`）：
    #    实测 `^DJI` / `^IXIC` / `^GSPC` 的 1m=211 根 / 5m=355 根 / 1h=152 根 / 1d=500 根。
    #
    # ## 优先级（2026-11-29 调整 —— **Yahoo 优先**）
    #
    # ⚠️ **为什么 Yahoo 排第一**：
    #   腾讯 / 东财在**分钟级周期**要么没数据、要么慢到 2~19 秒
    #   （实测 `hour1` 走东财要 **19 秒**）⇒ 指数分钟线**必须**用 Yahoo。
    #
    #   Yahoo 实测：1m=211 / 5m=355 / 15m=119 / 30m=279 / 1h=300 / 4h=138 / 日=300 / 周=262 / 月=170~300
    #   ⇒ **9 个周期全覆盖**，且单次请求 ~200~800ms。
    #
    # ⚠️ **恒生科技 `^HSTECH` 在 Yahoo 不存在** ⇒ Yahoo 返回空 ⇒ 自动回落腾讯。
    if index_kline.is_index_code(code):
        bars = []

        # ① ⭐ Yahoo 优先（**避开东财风控** + 分钟线唯一可用源）
        if yahoo_index_kline.is_yahoo_index(code):
            try:
                bars = await yahoo_index_kline.fetch_yahoo_index_kline(
                    code, period, limit
                )
            except Exception as e:  # noqa: BLE001
                logger.warning(
                    "yahoo index kline failed: %s %s -> %s", code, period, e
                )
                bars = []

        # ② 腾讯（非复权日/周/月 ⇒ 美股指数完整历史）
        if len(bars) < 5:
            try:
                tbars = await index_kline.fetch_index_kline(code, period, limit)
                if len(tbars) > len(bars):
                    bars = tbars
            except Exception as e:  # noqa: BLE001
                logger.warning("index kline failed: %s %s -> %s", code, period, e)
                bars = bars or []
        prev_close = 0.0
        snap = await writer.mget_quotes([code])
        if snap:
            prev_close = snap[0].get("prev") or 0.0
        if not prev_close and bars:
            prev_close = bars[-1].get("c") or 0.0
        return envelope({"period": period, "prevClose": prev_close, "list": bars})

    # ⚠️ 4h has no native upstream period => derive from 1h bars
    if period == "240m":
        bars = await writer.get_kline_240m(code, limit)
    elif period in ("1w", "1M"):
        # ⚠️⚠️ **2026-11-28 修复** —— 库里**没有** `1w` / `1M` 行
        #   （PG 实测 period 只有 `60m/5m/1m/15m/1d/30m/10m`）
        #   ⇒ **由 `1d` 日 K 实时聚合**（自然周 / 自然月）。
        if period == "1w":
            bars = await writer.get_kline_weekly(code, limit)
        else:
            bars = await writer.get_kline_monthly(code, limit)
    elif period in ("5m", "15m", "30m", "60m"):
        # ⚠️⚠️⚠️ **2026-11-28 修复** —— 分钟级周期**数据严重不足**。
        #   PG 实测：**A 股只有 `1m` 是完整的**（2,976~3,968 根/只），
        #   `5m/15m/30m/60m` **每只只有 1 根**（收盘那一根）⇒
        #   前端「15分钟/30分钟/1小时/4小时/五日」全是空的或只有 1 根。
        #   ⇒ **由 `1m` 实时聚合**（原生 → 5m 基准 → 1m 基准，逐级兜底）。
        bars = await writer.get_kline_aggregated(code, period, limit)
    else:
        bars = await writer.get_kline(code, period, limit)

        # ⚠️⚠️ **Redis 只存最近 601 根**（热层）⇒ 深历史在 PG（冷层）
        #   ⇒ **必须合并** Redis + PG，不能二选一，否则：
        #     · 只取 Redis ⇒ 60m 只能看 601 根（≈ 2 个月）
        #     · 只取 PG   ⇒ 最新几根延迟几秒
        #   合并后 = 全量历史 + 最新实时。
        pg_bars = await writer.get_kline_pg(code, period, limit)
        if pg_bars:
            bars = _merge_bars(bars, pg_bars, limit)

    prev_close = 0.0
    snap = await writer.mget_quotes([code])
    if snap:
        prev_close = snap[0].get("prev") or 0.0
    if not prev_close and bars:
        prev_close = bars[-1].get("c") or 0.0

    # ⚠️ **写 K 线缓存**（2026-11-29）⇒ 下次同样请求 **< 20 ms**
    await _kline_cache_set(cache_key, bars, _kline_cache_ttl(period))

    return envelope({"period": period, "prevClose": prev_close, "list": bars})


# --------------------------------------------------------------------------
# GET /market/order-book
# --------------------------------------------------------------------------

@app.get("/market/order-book")
async def order_book(
    code: str = Query(..., description="Backend code, e.g. sh600519"),
):
    """Top-5 bid/ask depth.

    ⚠️⚠️ **2026-11-28 腾讯兜底（用户要求「自有源 + 落库」）**

    实测：tickflow 的 WS 盘口**只在订阅中的票有数据**
    ⇒ 详情页打开的票不在订阅列表 ⇒ `bids` / `asks` 全空
    ⇒ 页面显示「暂无五档盘口数据」。

    ⇒ 现在：Redis 没有 ⇒ **直接问腾讯要**（REST，限速很慢但有效）
    ⇒ 拿到后写 `md:d:{code}`（TTL 10s）⇒ 下一个请求直接命中。

    ⚠️⚠️⚠️ **2026-11-28 修复（P0）—— 「只有买盘没有卖盘」**。

    ## 症状
    用户反馈「五档的数据，为何只有买盘没有卖盘？」
    实测 `bj920298`（腾信精密）：`bids=5, asks=0`。

    ## 根因
    旧代码是 `if bids or asks: return ...` ⇒ **只要有一边有数据就立刻返回**。

    而**腾讯的卖盘在部分标的（尤其北交所）本身就是空的**
    （实测 `bj920298` 腾讯字段 19~28 全是 `0.00/0`）
    ⇒ 合并逻辑一旦「先到先得」，就会出现「一边有、一边空」的半截盘口。

    ## 修法
    1. **只有买卖两边都齐** ⇒ 直接返回（最快路径不变）；
    2. **任意一边为空** ⇒ **仍然走兜底**，并把兜底结果**按边合并**
       （有的一边保留原值，空的一边用兜底补上）。
    """
    data = await writer.get_order_book(code)
    bids = data.get("bids") or []
    asks = data.get("asks") or []
    # ⚠️ **两边都齐** ⇒ 直接返回（最快路径）
    if bids and asks:
        return envelope({"bids": bids, "asks": asks})

    # ⚠️ **任意一边为空** ⇒ 走兜底（腾讯），并**按边合并**
    try:
        tx_map = await tx_enrich.enrich_quotes([code])
        txq = tx_map.get(code)
        if txq:
            tx_bids = txq.get("bids") or []
            tx_asks = txq.get("asks") or []
            merged_bids = bids or tx_bids
            merged_asks = asks or tx_asks
            if merged_bids or merged_asks:
                return envelope({"bids": merged_bids, "asks": merged_asks})
    except Exception as e:  # noqa: BLE001
        logger.warning("tx depth fallback failed for %s: %s", code, e)

    return envelope({"bids": bids, "asks": asks})


# --------------------------------------------------------------------------
# POST /market/depth-subscribe  —— **按需订阅五档盘口**（2026-11-28）
# --------------------------------------------------------------------------

@app.post("/market/depth-subscribe")
async def depth_subscribe(payload: dict = Body(...)):
    """
    前端打开某个股票的详情/交易页时调用 ⇒ 后端**才开始订阅**该标的的 WS 盘口。

    ## 为什么需要（实测 2026-11-28）

    1. **TickFlow WS 硬上限 200 个订阅标的**
       ⇒ 之前一次订 20,856 只 ⇒ 服务端直接拒绝（`exceeded max 200 symbols`）
       ⇒ **整条流停推**（quotes 也一起没了）。
    2. **盘口上限 15 只** ⇒ 之前按「成交额最大」挑 15 只
       ⇒ **和用户正在看的股票完全无关** ⇒ 详情页盘口永远是空的。

    ⇒ 现在改成**按需**：页面打开 → 前端 POST 该代码 → 后端订阅；
       页面关闭 → 前端 POST 取消 → 后端退订。

    ## 订阅窗口

    - **每条 WS 连接最多 200 个 unique symbol**（quotes + depth 共享配额）
    - **多条连接可线性扩容** ⇒ 多个用户看不同的股完全能满足
    - 全局上限 `DEPTH_MAX_SYMBOLS`（默认 1000）

    ⚠️ **内部用 Redis List（不是 Set）** —— 需要**顺序**：
       新订阅的排前面（用户刚打开的页面最需要），
       超限时挤掉最老的。
    """
    codes = payload.get("codes") or []
    if isinstance(codes, str):
        codes = [c for c in codes.split(",") if c.strip()]
    codes = [str(c).strip() for c in codes if str(c).strip()][:100]
    action = (payload.get("action") or "sub").lower()

    cur: list[str] = []
    try:
        r = await writer.redis_client.get()
        cur = list(await r.lrange("md:depth:subs", 0, -1))
        if action == "unsub":
            if codes:
                cur = [c for c in cur if c not in set(codes)]
            else:
                cur = []
        else:
            # ⭐ 新的排前面（List 的 push 是尾部 ⇒ 先反转再 push）
            for c in reversed(codes):
                if c in cur:
                    cur.remove(c)
                cur.insert(0, c)
            # 超上限 ⇒ 截掉尾部（最老的）
            if len(cur) > DEPTH_MAX_SYMBOLS:
                cur = cur[:DEPTH_MAX_SYMBOLS]
        pipe = r.pipeline(transaction=False)
        pipe.delete("md:depth:subs")
        if cur:
            pipe.rpush("md:depth:subs", *cur)
        await pipe.execute()
    except Exception as e:  # noqa: BLE001
        logger.warning("depth subscribe failed: %s", e)

    return envelope({
        "action": action,
        "requested": codes,
        "subscribed": cur[:50],
        "count": len(cur),
        "max": DEPTH_MAX_SYMBOLS,
    })


# --------------------------------------------------------------------------
# POST /market/quote-subscribe  —— **按需订阅实时行情**（2026-11-30）
# --------------------------------------------------------------------------

# ⭐⭐⭐ **全局按需行情订阅上限**
#
# ## 为什么需要
#
# 用户反馈「**美股几分钟才推一下**」⇒ 排查发现采集器每 10 秒就要
# **全量拉 US 12444 只 + CN 5581 只 + HK 2821 只**（实测单次 1~24 秒抖动）
# ⇒ 数据源压力巨大，WS 推送被拖累。
#
# ⇒ 改成**按需**：**客户在看哪只，我们就拉哪只**。
#
# ## 取值
#
# 500 ⇒ 足够覆盖「同时有几十个用户在浏览」的量级；
#      采集器侧还要按市场切片，每条 WS 连接 200 个。
QUOTE_MAX_SYMBOLS = int(os.getenv("QUOTE_MAX_SYMBOLS", "500"))


@app.post("/market/quote-subscribe")
async def quote_subscribe(payload: dict = Body(...)):
    """
    前端**登记实时行情需求** ⇒ 采集器只拉这些标的。

    ## 与 `/market/depth-subscribe` 的区别

    | | depth-subscribe | **quote-subscribe** |
    |---|---|---|
    | 订阅内容 | **五档盘口**（depth） | **实时行情**（quotes） |
    | 数据源 | TickFlow WS | TickFlow WS + REST 兜底 |
    | 粒度 | 详情页打开的那 1 只 | **页面上所有在显示的**（几十只） |

    ## 流程

    1. 前端 `liveDemand.ts` 登记需求（组件挂载/卸载）⇒ 调本接口；
    2. 本接口写 Redis List `md:quote:subs`（**新的排前面**）；
    3. 采集器每 3 秒读该 List ⇒ **重建 WS 连接**（只订这些票）；
    4. 采集器 REST 兜底也只拉这些票（盘中）。

    ⚠️ **内部用 Redis List（不是 Set）** —— 需要**顺序**：
       新订阅的排前面（用户刚打开的页面最需要），超限时挤掉最老的。
    """
    codes = payload.get("codes") or []
    if isinstance(codes, str):
        codes = [c for c in codes.split(",") if c.strip()]
    codes = [str(c).strip() for c in codes if str(c).strip()][:200]
    action = (payload.get("action") or "sub").lower()

    cur: list[str] = []
    try:
        r = await writer.redis_client.get()
        cur = list(await r.lrange("md:quote:subs", 0, -1))
        if action == "unsub":
            if codes:
                cur = [c for c in cur if c not in set(codes)]
            else:
                cur = []
        else:
            # ⭐ 新的排前面（List 的 push 是尾部 ⇒ 先反转再 push）
            for c in reversed(codes):
                if c in cur:
                    cur.remove(c)
                cur.insert(0, c)
            # 超上限 ⇒ 截掉尾部（最老的）
            if len(cur) > QUOTE_MAX_SYMBOLS:
                cur = cur[:QUOTE_MAX_SYMBOLS]
        pipe = r.pipeline(transaction=False)
        pipe.delete("md:quote:subs")
        if cur:
            pipe.rpush("md:quote:subs", *cur)
        await pipe.execute()
    except Exception as e:  # noqa: BLE001
        logger.warning("quote subscribe failed: %s", e)

    return envelope({
        "action": action,
        "requested": codes,
        "subscribed": cur[:50],
        "count": len(cur),
        "max": QUOTE_MAX_SYMBOLS,
    })


# --------------------------------------------------------------------------
# GET /market/block-trades  —— 大宗交易（自建，2026-11-28）
# --------------------------------------------------------------------------

@app.get("/market/block-trades")
async def block_trades(
    market: str = Query("CN", description="CN / HK / US"),
    page: int = Query(1, ge=1),
    pageSize: int = Query(20, ge=1, le=200),
):
    """
    大宗交易 —— **老后端接口的等价实现**（A 股自己爬东财）。

    ⚠️ **口径对齐**（`src/api/types.ts` 的 `ApiBlockTrade`）：
       `{ code, name, buyer, price, premium, amount, time }`

    ## 数据源（2026-11-28 实测）

    东方财富 datacenter `RPT_DATA_BLOCKTRADE` ⇒ 实测 200 OK，字段齐全。

    ⚠️ **港股 / 美股大宗交易没有免费源** ⇒ 这两个市场回落到老后端。
    ⚠️ `premium` 已从东财的**小数**（-0.18）换算成**百分比**（-18.0）
       ⇒ 与前端 `pr` 列一致。
    """
    mkt = (market or "CN").upper()

    if mkt == "CN":
        try:
            from collector import misc_crawler as mc
        except ImportError:
            import misc_crawler as mc  # type: ignore[no-redef]
        try:
            rows = await mc.fetch_block_trades("CN", page, max(pageSize, 50))
        except Exception as e:  # noqa: BLE001
            logger.warning("block trades crawl failed: %s", e)
            rows = []
        if rows:
            start = (page - 1) * pageSize
            return envelope({
                "list": rows[start:start + pageSize],
                "total": len(rows),
            })

    # ⚠️ 港美股 => 回落到老后端
    try:
        legacy = await _legacy_get(
            f"/market/block-trades?market={mkt}&page={page}&pageSize={pageSize}"
        )
        if legacy:
            return envelope({"list": legacy, "total": len(legacy)})
    except Exception as e:  # noqa: BLE001
        logger.warning("legacy block-trades fallback failed: %s", e)

    return envelope({"list": [], "total": 0})


# --------------------------------------------------------------------------
# ⭐⭐ **派生分析接口**（2026-11-28）—— 从自建库算，不用老后端
# --------------------------------------------------------------------------

# ⚠️⚠️⚠️ **2026-12-02 P0 —— 涨跌分布的「服务端短缓存」**。
#
# ## 为什么需要
#
# `/market/distribution` 每次请求都要：
#   ① `HGETALL md:snap:{mkt}` —— **1.65 MB / 5587 个 field**
#   ② Python **逐条 `json.loads`** 5587 次
#   ③ 按 `change%` 分桶
#
# ⇒ 实测**单次 160 ms**（对照 `/market/indices` 只要 **28 ms**）
# ⇒ 首页要「几秒刷一次」的话，这个开销**不可接受**。
#
# ## 修法 —— **3 秒短缓存**
#
# - TTL **3 秒** ⇒ 100 个用户轮询 ⇒ 实际只有 **~33 次/秒**的计算量
#   （而不是 100 次/秒）⇒ CPU 降到 **1/3**
# - 3 秒的延迟对「涨跌分布」**完全无感**（它本来就是分钟级指标）
# - ⚠️ **不碰上游数据源** ⇒ 不会给 TickFlow 增加任何压力
#   （`md:snap:*` 是采集器已经写好的缓存，这里只是读）
#
# ## 缓存键
#
# `(market, 上一次算出的分桶结果)` —— market 只有 3 个 ⇒ 内存可忽略。
_DIST_CACHE: dict[str, tuple[float, dict]] = {}
_DIST_CACHE_TTL = float(os.getenv("DIST_CACHE_TTL", "3.0"))


@app.get("/market/distribution")
async def distribution(
    market: str = Query("CN", description="CN / HK / US"),
):
    """
    涨跌分布（9 档）—— **老后端接口的等价实现**。

    ⚠️ **口径完全对齐**（`src/api/types.ts` 的 `ApiDistribution`）：
       `{ market, items: [{ key, label, min, max, count }] }`
    ⇒ 前端解析逻辑**一行不用改**。

    数据来源：Redis `md:snap:{mkt}`（采集器写的全市场快照）⇒ 按 `change%` 分桶。

    ⚠️ **3 秒短缓存**（2026-12-02）—— 见上面 `_DIST_CACHE` 的说明。
    """
    mkt = market.upper()
    now = time.time()
    cached = _DIST_CACHE.get(mkt)
    if cached and (now - cached[0]) < _DIST_CACHE_TTL:
        return envelope(cached[1])

    items = analytics.empty_distribution()
    idx = {it["key"]: it for it in items}
    snap = await writer.latest_snapshot(mkt)
    for s in snap:
        key = analytics.bucket_of(float(s.get("change") or 0.0))
        if key in idx:
            idx[key]["count"] += 1
    payload = {
        "market": mkt,
        "items": items,
        "sampled": len(snap),
        "limitUpDown": True,
    }
    _DIST_CACHE[mkt] = (now, payload)
    return envelope(payload)


@app.get("/market/rank")
async def rank(
    type: str = Query("gain", description="gain / lose / amount / turnover"),
    market: str = Query("all", description="all / CN / HK / US"),
    page: int = Query(1, ge=1),
    pageSize: int = Query(20, ge=1, le=200),
):
    """
    涨跌幅 / 跌幅 / 成交额排行榜 —— **老后端接口的等价实现**。

    ⚠️ **口径对齐**（`ApiRankItem`）：
       `{ code, name, p, prev, change, amount, turnover }`
       - `change` = 涨跌幅 **%**
       - `amount` = 成交额 **亿**（老后端口径）
    """
    mkt = None if market in ("all", "") else market.upper()
    snap = await writer.latest_snapshot(mkt)

    if type == "lose":
        snap.sort(key=lambda s: float(s.get("change") or 0))
    elif type == "amount":
        snap.sort(key=lambda s: float(s.get("amount") or 0), reverse=True)
    else:  # gain
        snap.sort(key=lambda s: float(s.get("change") or 0), reverse=True)

    total = len(snap)
    start = (page - 1) * pageSize
    page_rows = snap[start:start + pageSize]
    out = []
    for s in page_rows:
        out.append({
            "code": s["code"],
            "name": s.get("name") or "",
            "p": s.get("p") or 0.0,
            "prev": s.get("prev") or 0.0,
            "change": s.get("change") or 0.0,
            "amount": s.get("amount_yi") or 0.0,
            "turnover": s.get("turnover") or 0.0,
        })
    return envelope({"list": out, "total": total})


@app.get("/market/fund-flow")
async def fund_flow(
    market: str = Query("CN", description="CN / HK / US"),
    period: str = Query("day", description="day / 5d / 10d / 20d"),
    days: int = Query(1, ge=1, le=60),
):
    """
    资金流向 —— **老后端接口的等价实现**。

    ⚠️ **口径对齐**（`ApiFundFlow`）：
       ```
       { name, cur, net, inflow, outflow, extra: [],
         distribution: [{ label, value }],   -- 超大单/大单/中单/小单
         sectors: [{ name, value }],
         period, days, trend: [{ date, net }] }
       ```
    - `net` / `distribution[].value` 单位：**亿**
    - `trend` = 近 N 日净流入序列

    ⚠️ **主力口径**（与老后端一致）：
       按**单笔成交额**把资金分成 4 档（超大单/大单/中单/小单），
       **净流入 = 主动买（价格向上）金额 − 主动卖（价格向下）金额**。

    ⚠️ **数据源是 `md_kline` 的 1 分钟 K 线**（不是 `md_tick`）
       —— `md_tick.ts` 是成交时间，一次轮询周期内不变 ⇒ 日内序列会塌成 1 行。
    """
    name_map = {"CN": "A股", "HK": "港股", "US": "美股"}
    mkt = market.upper()

    # =====================================================================
    # ⭐⭐⭐ **2026-11-29 修复 —— `period` 从来没被换算成 `days`**
    # =====================================================================
    #
    # ## 原 bug
    #
    # ```python
    # days: int = Query(1, ...)     # ← 默认永远是 1
    # period: str = Query("day")    # ← 只进了缓存 key，从没参与计算
    # ```
    #
    # ⇒ 前端传 `period=5d` 也只算 **1 天**！
    # ⇒ 实测（2026-11-29 线上）：`period=1d` 与 `period=5d`
    #    返回**完全相同**的 `days=1, trend 长度 1, net=2657.484`。
    # ⇒ 「5日」页签一直显示的是**单日**数据。
    #
    # ## 修法
    #
    # `period` 优先（前端显式传了它），映射到天数；不认识的 `period`
    # 保留 `days` 的原值。
    _period = period.strip().lower()
    _PERIOD_TO_DAYS = {
        "1d": 1,
        "day": 1,
        "5d": 5,
        "10d": 10,
        "20d": 20,
    }
    if _period in _PERIOD_TO_DAYS:
        days = _PERIOD_TO_DAYS[_period]
    days = max(1, min(days, 60))
    period = _period

    # ⚠️⚠️ **2026-11-29** —— **Redis 缓存**（大盘口径极重：实测 6.6~16.5 秒）
    #
    # 缓存键含 `period` + `days` ⇒ 不同周期互不污染。
    _ff_key = f"md:ffcache:mkt:{mkt}:{period}:{days}"
    _cached = await _ff_cache_get(_ff_key)
    if _cached is not None:
        return envelope(_cached)

    # =====================================================================
    # ⭐⭐⭐ **2026-11-29 —— 收盘后预聚合**（根治大盘口径太慢）
    # =====================================================================
    #
    # ## 背景
    #
    # 大盘口径要拉**全市场 134 万根 1 分钟 K**（CN 一天）
    # ⇒ 实时算 **16.5 秒**（5 日 **53.7 秒**）⇒ **远超前端 15 秒超时**。
    #
    # 实测「PG 侧聚合」也只能到 2.41 s / 18.97 s ⇒ **瓶颈是扫描本身**，
    # 改算法没用。
    #
    # ## 修法
    #
    # 大盘资金流本质是 **T+0 收盘后的统计量**（不会秒级变化）
    # ⇒ collector 在**收盘后算一次**，结果写 Redis `md:preagg:ff:{mkt}:{days}`
    # ⇒ 这里**直接读结果** ⇒ **< 50 ms**。
    #
    # ⚠️ **读不到就回落**（首次部署 / collector 还没跑）⇒ 走下面的实时计算。
    _preagg = await _read_market_preagg(mkt, days)
    if _preagg is not None:
        return envelope(_preagg)

    import datetime as _dt

    trend: list[dict] = []
    dist = {"超大单": 0.0, "大单": 0.0, "中单": 0.0, "小单": 0.0}
    total_in = 0.0
    total_out = 0.0
    bars_used = 0

    # =====================================================================
    # ⭐⭐⭐ **2026-11-29 修复 —— 重复计入 + 大盘口径太重**
    # =====================================================================
    #
    # ## ① 重复计入 bug（与个股接口同一个）
    #
    # 原代码在「当天无数据」时**向前回溯**，但**不推进循环变量**
    # ⇒ 周末的多个自然日全部落到同一天 ⇒ 该日数据被**重复计入**。
    #
    # ## ② 大盘口径**本身就重**
    #
    # 实测 `/market/fund-flow?market=CN&period=1d` = **16.5 秒**，
    # `period=5d` = **71.7 秒** ⇒ 远超前端 15 秒超时 ⇒ **必然空白**。
    #
    # 根因：大盘要拉**全市场 134 万根 1 分钟 K**（CN 一天）⇒
    # 即使分块裁剪修好也要 6.6 秒（实测），5 天更慢。
    #
    # ## 修法
    #
    # ① 用 `trading_days_for_market` 取**真正有数据的交易日**（去重）；
    # ② ⚠️⚠️ **2026-11-30 —— 改用「日线」**（用户决策：「以后直接在盘后用日线算
    #    不可以吗，不是更快吗。这个有必要分钟吗」）⇒ **5,581 行/天**，
    #    耗时 **16 秒 → < 0.5 秒**，且不再依赖分钟线采集口径。
    trading_days = await writer.trading_days_for_market(mkt, days)

    for ds in trading_days:
        # ⚠️⚠️⚠️ **2026-11-30 —— 改用「日线」**（与 `preagg_fund_flow` 口径一致）
        #
        # 用户决策：「以后直接在盘后用日线算不可以吗，不是更快吗。这个有必要分钟吗」
        # ⇒ CN 单日 **134 万行 → 5,581 行**；耗时 **16 秒 → < 0.5 秒**
        # ⇒ 且彻底摆脱「分钟线采集口径」类问题（2026-11-30 的 70 万亿 bug 就是那来的）
        bars = await writer.daily_bars_for_day(mkt, ds)
        # ⚠️ **「有 bar」≠「有成交」** —— 港股周六会写入**占位 bar**
        # （`o=h=l=c`、成交额 `a=0`、时间戳 `00:00:00+08`）
        # ⇒ 老逻辑 `if not bars:` 判断为「有数据」⇒ **不触发回退**
        # ⇒ 用这 92 根空 bar 算 ⇒ 成交额全 0 ⇒ **港股资金流永远是 0**。
        #
        # ⇒ 统一**按「有效成交额」判定**（先过滤掉 `a<=0` / `c<=0` 的 bar），
        #    过滤后为空 ⇒ 视为「这天没交易」⇒ 跳过。
        bars = [r for r in bars if float(r.get("a") or 0) > 0 and float(r.get("c") or 0) > 0]
        if not bars:
            continue
        day_net = 0.0
        # ⚠️⚠️ **2026-11-28 修正** —— 改用 **CLV（收盘位置）** 拆主动买/卖。
        #
        # ## 原来错在哪
        #
        # 旧代码：`delta = c − 当日首根收盘价` ⇒ 方向判断**与当日整体走势绑定**
        # （涨的股票所有 bar 都算「流入」，跌的股票所有 bar 都算「流出」）
        # ⇒ 分档的「净额」完全失真。
        #
        # ## 现在（CLV）
        #
        # ```
        # clv = (c − o) / (h − l)          ∈ [-1, 1]
        # buy_share  = clamp(0.5 + clv / 2) ∈ [0, 1]
        # sell_share = 1 − buy_share
        # ```
        #
        # ⇒ **每根 bar 的流入 + 流出 ≡ 该 bar 的成交额**（守恒）。
        #
        # ⚠️ **分档阈值用「全市场当日成交额分位数」**（与个股同一套逻辑），
        #    避免绝对阈值在「聚合值」上量级错位。
        day_amounts: list[float] = []
        day_rows: list[tuple[float, float, float, float, float]] = []
        for r in bars:
            code = r.get("code")
            c = float(r.get("c") or 0)
            amt = float(r.get("a") or 0)
            if not code or c <= 0 or amt <= 0:
                continue
            o = float(r.get("o") or 0) or c
            h = float(r.get("h") or 0) or c
            l = float(r.get("l") or 0) or c
            bars_used += 1
            day_amounts.append(amt)
            day_rows.append((c, amt, o, h, l))

        thresholds = _tier_thresholds(day_amounts)
        for c, amt, o, h, l in day_rows:
            rng = h - l
            clv = (c - o) / rng if rng > 0 else 0.0
            if clv > 1:
                clv = 1.0
            elif clv < -1:
                clv = -1.0
            buy_share = 0.5 + clv / 2.0
            in_amt = amt * buy_share
            out_amt = amt - in_amt
            k = _classify(amt, thresholds)
            dist[k] += (in_amt - out_amt) / 1e8
            total_in += in_amt
            total_out += out_amt
            day_net += in_amt - out_amt
        trend.append({"date": ds, "net": round(day_net / 1e8, 4)})

    trend.reverse()
    net_yi = round(sum(d["net"] for d in trend), 4)

    _payload = {
        "name": name_map.get(mkt, mkt),
        "cur": "亿元",
        "net": net_yi,
        "inflow": round(total_in / 1e8, 4),
        "outflow": round(total_out / 1e8, 4),
        "extra": [],
        "distribution": [
            {"label": k, "value": round(v, 4)} for k, v in dist.items()
        ],
        "sectors": [],
        "period": period,
        "days": days,
        "trend": trend,
        "real": True,
        # ⚠️ **采样根数** —— 数据不足时前端能看出「这个数不可靠」
        #   （A股分钟线还没回填 ⇒ 只有 1 根/天 ⇒ bars_used 很小）
        "barsUsed": bars_used,
    }
    # ⚠️ **写缓存**（TTL 300 秒）⇒ 大盘口径第二次直接命中（< 20ms）
    await _ff_cache_set(_ff_key, _payload, _FF_CACHE_TTL_MARKET)
    return envelope(_payload)


# --------------------------------------------------------------------------
# ⭐⭐⭐ **个股资金流向**（2026-11-28）—— 用户要求「主力流入 / 散户流入 /
#            主力流出 / 散户流出」
# --------------------------------------------------------------------------

# ⚠️ **分档方式（2026-11-28 修正）**
#
# ## 为什么不能用「绝对阈值」
#
# 原来的实现拿「单根 1 分钟 K 的成交额」和**逐笔**阈值比
# （超大单 ≥ 500 万 / 大单 ≥ 100 万 …）⇒ **量级完全错位**：
#
# 实测贵州茅台 2026-11-27：
# ```
# 1m K 线 240 根，日成交额 58.5 亿 ⇒ 平均每根 1m 成交额 ≈ 2440 万
# ```
# ⇒ **几乎每一根都 ≥ 500 万** ⇒ 全被算成「超大单」
# ⇒ 主力流入 86.6 亿（**比当日总成交额还大**）⇒ 完全失真。
#
# ## 现在的做法（两步）
#
# ### ① 每根 1m K 拆成「主动买 / 主动卖」
#
# 用**收盘位置（CLV, Close Location Value）**：
# ```
# clv = (c − o) / (h − l)        ∈ [-1, 1]
# buy_share  = clamp(0.5 + clv / 2, 0, 1)
# sell_share = 1 − buy_share
# ```
# - 收在最高 ⇒ `clv = 1` ⇒ 全部算主动买；
# - 收在最低 ⇒ `clv = −1` ⇒ 全部算主动卖；
# - 平盘 ⇒ 各 50%。
#
# ⇒ **`inflow + outflow ≡ 当日成交额`**（守恒，不会虚增）。
#
# ### ② 按「当日分钟成交额的百分位」分 4 档
#
# ⚠️ 我们**没有逐笔数据**（`md_tick` 是快照，不是成交明细）
# ⇒ 用**当日该股分钟成交额的分位数**代替「逐笔大小」：
#
# | 档 | 判据 | 理论占比 |
# |---|---|---|
# | 超大单 | `amount ≥ P90` | ~10% |
# | 大单 | `P75 ≤ amount < P90` | ~15% |
# | 中单 | `P40 ≤ amount < P75` | ~35% |
# | 小单 | `amount < P40` | ~40% |
#
# ⇒ **主力 = 超大单 + 大单**；**散户 = 中单 + 小单**
#   （与前端 `StockFundFlow.tsx` 的口径一致）。
#
# ⚠️ 分位数是**相对口径** ⇒ 天然适配不同流动性的股票
#    （茅台 / 宁德 / 小盘股都用同一套规则）。
_TIER_PERCENTILES = (
    ("超大单", 0.90),
    ("大单", 0.75),
    ("中单", 0.40),
)


def _tier_thresholds(amounts: list[float]) -> list[tuple[str, float]]:
    """按当日分钟成交额的分位数，算出 4 档的阈值（**降序**）。"""
    if not amounts:
        return []
    s = sorted(amounts)

    def pct(p: float) -> float:
        if len(s) == 1:
            return s[0]
        idx = p * (len(s) - 1)
        lo = int(idx)
        hi = min(lo + 1, len(s) - 1)
        frac = idx - lo
        return s[lo] * (1 - frac) + s[hi] * frac

    return [(label, pct(p)) for label, p in _TIER_PERCENTILES]


def _classify(amount: float, thresholds: list[tuple[str, float]]) -> str:
    """按阈值把一笔金额分到 4 档之一。"""
    for label, thr in thresholds:
        if amount >= thr:
            return label
    return "小单"


@app.get("/market/fund-flow/stock")
async def fund_flow_stock(
    code: str = Query(..., description="Backend code, e.g. sh600519"),
    days: int = Query(1, ge=1, le=60),
):
    """
    ⭐⭐⭐ **个股资金流向**（2026-11-28 用户需求）。

    ## 为什么要新接口

    `/market/fund-flow` **只有大盘口径**（无 `code` 参数）
    ⇒ 个股详情页显示的是**整个市场**的「主力流入 / 散户流入」⇒ 完全不对。

    ⇒ 这里提供**真正的个股维度**分档。

    ## 返回口径

    | 字段 | 含义 |
    |---|---|
    | `mainIn` / `mainOut` | 主力流入 / 主力流出（超大单 + 大单） |
    | `retailIn` / `retailOut` | 散户流入 / 散户流出（中单 + 小单） |
    | `inflow` / `outflow` | 总流入 / 总流出（**之和 ≡ 区间成交额**） |
    | `net` | 净额（= 总流入 − 总流出） |
    | `distribution` | 4 档的 `in` / `out` / `value`(=净额) |

    - 金额单位：**亿**（与 `cur` 一致）
    - `trend[]` = 近 N 日**该股**主力净额（亿）

    ## 算法

    见文件内「⭐⭐⭐ 个股资金流向」处的详细说明：
    ① 每根 1m K 用 **CLV** 拆成主动买 / 主动卖；
    ② 按**当日分钟成交额分位数**分 4 档。

    ⚠️ **周末 / 节假日** ⇒ 取「最近 N 个真正有数据的交易日」
    （`trading_days_for_code`）⇒ **每个交易日只出现一次**。

    ⚠️ **2026-11-29 性能** —— 单日查询经分块裁剪修复后只要 **3.4 ms**
    （原来 2043 ms）⇒ 5 天 ≈ 20 ms。
    """
    # ⚠️⚠️ **2026-11-29** —— **Redis 缓存**（TTL 60 秒）
    #
    # 缓存键含 `days` ⇒ 「今日」与「5 日」互不污染。
    _ff_key = f"md:ffcache:stock:{code}:{days}"
    _cached = await _ff_cache_get(_ff_key)
    if _cached is not None:
        return envelope(_cached)

    # 四档的「流入 / 流出」累计（单位：元）
    tier_in: dict[str, float] = {k: 0.0 for k, _ in _TIER_PERCENTILES}
    tier_out: dict[str, float] = {k: 0.0 for k, _ in _TIER_PERCENTILES}
    tier_in["小单"] = 0.0
    tier_out["小单"] = 0.0
    trend: list[dict] = []
    bars_used = 0
    last_day = ""

    # =====================================================================
    # ⭐⭐⭐ **2026-11-29 修复 —— 「5 日」数据重复计入的致命 bug**
    # =====================================================================
    #
    # ## 原实现的问题
    #
    # ```python
    # for i in range(days):
    #     d = today - timedelta(days=i)          # ← 自然日
    #     bars = await ticks_for_code_day(code, d)
    #     if not bars:                            # ← 周末
    #         for back in range(1, 8):
    #             probe = d - timedelta(days=back)
    #             probe_bars = await ticks_for_code_day(code, probe)
    #             if probe_bars:
    #                 d = probe                  # ← 只改了局部变量 d
    #                 bars = probe_bars
    #                 break
    # ```
    #
    # ⚠️ 回溯时**没有推进循环变量** ⇒ 周末的 3 个自然日**全部落到同一天**
    # ⇒ 该交易日的数据被**重复计入 3 次**。
    #
    # ## 实测（2026-11-29 周末，`sh600519`）
    #
    # ```
    # GET /market/fund-flow/stock?code=sh600519&days=5
    # → trend: [{date:"2026-11-25", net:9.0482},
    #           {date:"2026-11-26", net:-0.9568},
    #           {date:"2026-11-27", net:1.2571},
    #           {date:"2026-11-27", net:1.2571},   ← 重复
    #           {date:"2026-11-27", net:1.2571}]   ← 重复
    # → inflow: 238.37 亿（真实约 59 亿 ⇒ **虚高 4 倍**）
    # ```
    #
    # ⇒ 「5 日」的成交额 / 净额 / 分档 / 柱状图**全是错的**。
    #
    # ## 修法
    #
    # **先查出「最近 N 个真正有数据的交易日」**（`trading_days_for_code`）
    # ⇒ 每个交易日**只出现一次** ⇒ 口径正确。
    #
    # ⚠️ 单日查询经分块裁剪修复后只要 **3.4 ms** ⇒ 查 N 天毫无压力。
    trading_days = await writer.trading_days_for_code(code, days)

    for ds in trading_days:
        bars = await writer.ticks_for_code_day(code, ds)
        # ⚠️ **「有 bar」≠「有成交」** —— 港股周六会写入**占位 bar**
        # （`o=h=l=c`、成交额 `a=0`、时间戳 `00:00:00`）
        # ⇒ 先按「有效成交额」过滤；过滤后为空 ⇒ 这天没有真实成交 ⇒ 跳过。
        bars = [r for r in bars if float(r.get("a") or 0) > 0 and float(r.get("c") or 0) > 0]
        if not bars:
            continue
        last_day = ds

        # ---- ① 过滤有效 bar ----
        usable: list[dict] = []
        for r in bars:
            c = float(r.get("c") or 0)
            amt = float(r.get("a") or 0)
            o = float(r.get("o") or 0)
            h = float(r.get("h") or 0)
            l = float(r.get("l") or 0)
            if c <= 0 or amt <= 0:
                continue
            usable.append({"c": c, "a": amt, "o": o or c, "h": h or c, "l": l or c})
        if not usable:
            continue
        bars_used += len(usable)

        # ---- ② 分位数阈值（当日该股的分钟成交额分布）----
        thresholds = _tier_thresholds([b["a"] for b in usable])

        day_in = 0.0
        day_out = 0.0
        for b in usable:
            rng = b["h"] - b["l"]
            if rng > 0:
                clv = (b["c"] - b["o"]) / rng
            else:
                clv = 0.0
            if clv > 1:
                clv = 1.0
            elif clv < -1:
                clv = -1.0
            buy_share = 0.5 + clv / 2.0
            k = _classify(b["a"], thresholds)
            in_amt = b["a"] * buy_share
            out_amt = b["a"] - in_amt
            tier_in[k] += in_amt
            tier_out[k] += out_amt
            day_in += in_amt
            day_out += out_amt
        trend.append({"date": ds, "net": round((day_in - day_out) / 1e8, 4)})

    trend.reverse()

    main_in = tier_in["超大单"] + tier_in["大单"]
    main_out = tier_out["超大单"] + tier_out["大单"]
    retail_in = tier_in["中单"] + tier_in["小单"]
    retail_out = tier_out["中单"] + tier_out["小单"]
    total_in = main_in + retail_in
    total_out = main_out + retail_out

    _payload = {
        "code": code,
        "cur": "亿元",
        "date": last_day,
        "mainIn": round(main_in / 1e8, 4),
        "mainOut": round(main_out / 1e8, 4),
        "retailIn": round(retail_in / 1e8, 4),
        "retailOut": round(retail_out / 1e8, 4),
        "inflow": round(total_in / 1e8, 4),
        "outflow": round(total_out / 1e8, 4),
        "net": round((total_in - total_out) / 1e8, 4),
        "distribution": [
            {
                "label": k,
                "in": round(tier_in[k] / 1e8, 4),
                "out": round(tier_out[k] / 1e8, 4),
                "value": round((tier_in[k] - tier_out[k]) / 1e8, 4),
            }
            for k in ("超大单", "大单", "中单", "小单")
        ],
        "trend": trend,
        "barsUsed": bars_used,
    }
    # ⚠️ **写缓存**（TTL 60 秒）
    await _ff_cache_set(_ff_key, _payload, _FF_CACHE_TTL_STOCK)
    return envelope(_payload)


@app.get("/market/fund-flow/ranking")
async def fund_flow_ranking(
    market: str = Query("CN", description="CN / HK / US"),
    type: str = Query("index", description="index / stock"),
):
    """
    资金流排行 —— **老后端接口的等价实现**。

    ⚠️ **口径对齐**（`ApiFundFlowRank`）：`{ code, name, main }`
       `main` = 主力净流入（亿）
    """
    mkt = market.upper()
    rows = await writer.latest_snapshot(mkt)
    # ⚠️ 我们没有逐笔 ⇒ 用「成交额 × 涨跌幅」做**主力倾向**的近似
    #   （涨得好的成交额大 ⇒ 主力净流入为正）
    scored = []
    for r in rows:
        amt_yi = float(r.get("amount_yi") or 0)
        chg = float(r.get("change") or 0)
        main = round(amt_yi * (chg / 100.0), 4)
        scored.append({
            "code": r["code"],
            "name": r.get("name") or "",
            "main": main,
        })
    scored.sort(key=lambda x: x["main"], reverse=True)
    return envelope({"list": scored[:30]})


# --------------------------------------------------------------------------
# ⭐⭐ **行业板块**（2026-11-28）—— 用 tickflow 的申万行业 universe 自建
# --------------------------------------------------------------------------

@app.get("/market/sectors")
async def sectors(
    level: str = Query("1", description="1 / 2 / 3 —— 申万 1/2/3 级行业"),
):
    """
    行业板块涨跌 —— **老后端 `/market/sectors` 的等价实现**。

    ⚠️ **口径对齐**（`ApiSector`）：`{ name, change, leader }`
       - `change` = 板块**涨跌幅 %**
       - `leader` = 领涨股**名称**

    ## 数据源（2026-11-28 实测）

    tickflow 的 `universes.list()` 有 **1009 个申万行业 universe**
    （`CN_Equity_SW1_*` / `SW2_*` / `SW3_*`）
    ⇒ 用它们拉成分股快照 ⇒ 自己算板块平均涨跌幅 + 领涨股。

    ⚠️ **港股 / 美股没有行业分类**（tickflow 只有 `HK_Equity` / `US_Equity`）
       ⇒ 这两个市场返回空列表。
    """
    items = await writer.sector_list(level)
    return envelope({"list": items})


@app.get("/market/sectors/{name}/detail")
async def sector_detail(
    name: str,
    level: str = Query("1", description="1 / 2 / 3"),
):
    """
    板块详情 —— **老后端 `/market/sectors/{name}/detail` 的等价实现**。

    ⚠️ **口径对齐**（`ApiSectorDetail`）：
       ```
       { name, change, leader, up, down, inflow,
         stocks: [{ code, name, price, change }] }
       ```
    """
    data = await writer.sector_detail(name, level)
    if not data:
        return envelope(None, code=40400, message="板块不存在或暂无数据")
    return envelope(data)


# --------------------------------------------------------------------------
# GET /market/search
# --------------------------------------------------------------------------

@app.get("/market/search")
async def search(
    keyword: str = Query(..., description="Code or name prefix"),
    market: str | None = Query(None, description="CN / HK / US"),
    limit: int = Query(20),
):
    """Code / name prefix search."""
    items = await writer.search(keyword, market, limit)
    return envelope({"list": items})


# --------------------------------------------------------------------------
# GET /health
# --------------------------------------------------------------------------

@app.get("/health")
async def health():
    """Health check — Redis connectivity and key count."""
    redis_ok = True
    keys = 0
    try:
        r = await writer.redis_client.get()
        keys = await r.dbsize()
        await r.ping()
    except Exception as e:  # noqa: BLE001
        redis_ok = False
        logger.warning("redis ping failed: %s", e)
    return envelope({"status": "ok" if redis_ok else "degraded", "redis": redis_ok, "keys": keys})
