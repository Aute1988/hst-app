"""
⭐⭐⭐ **收盘后资金流预聚合**（2026-11-29）

## 为什么要这个模块

`GET /market/fund-flow?market=CN`（**大盘口径**）要扫 **134 万行** 1m K
（CN 一天）⇒ 冷启动实测 **16.5 秒**（5 日 **53.7 秒**）
⇒ **远超前端 15 秒超时** ⇒ 大盘资金流页永远「加载中…」。

实测 PG 侧聚合也只能到 **2.41 s / 18.97 s**（瓶颈是 PG 扫描，不是 Python 循环）
⇒ **光改算法解决不了**。

## 思路：**收盘后算一次，接口只读结果**

大盘资金流本质是**T+0 收盘后的统计量**（不会秒级变化）
⇒ 没必要每次请求都重算。

⇒ **本模块在收盘后跑一次**，把结果写进 Redis
⇒ `/market/fund-flow` 直接读 Redis ⇒ **< 50 ms**。

## 数据流

```
collector（收盘后定时触发）
  └─ preagg_fund_flow.run_market_preagg(market, days)
       ├─ writer.trading_days_for_market(market, days)   ← 真正有数据的交易日
       ├─ writer.ticks_for_day(market, day)              ← 逐日 1m K
       ├─ CLV 拆主动买/卖 + 4 档分位（与 api/main.py 同一套口径）
       └─ 写 Redis `md:preagg:ff:{mkt}:{days}`（TTL 3 天）

api（请求时）
  └─ GET /market/fund-flow
       └─ 先读 Redis `md:preagg:ff:{mkt}:{days}` ⇒ 命中直接返回
          └─ 没命中 ⇒ 回落到旧的实时计算（保证首次可用）
```

## ⚠️ 口径必须与 `api/main.py` **完全一致**

否则前端「今日 / 5日」切换时数字会跳变。
⇒ 分档阈值（`_TIER_PERCENTILES`）、CLV 公式、过滤条件
   全部**照抄** `api/main.py` 的实现，不做任何简化。
"""
from __future__ import annotations

import json
import logging
import time
from datetime import datetime, timedelta, timezone

import writer
import daily_fill  # noqa: E402

log = logging.getLogger("preagg")

# 中国时区（**无夏令时** ⇒ 固定 +08:00 精确等价于 Asia/Shanghai）
_CN_TZ = timezone(timedelta(hours=8))

# --------------------------------------------------------------------------
# ⭐ **分档口径**（与 `api/main.py` 的 `_TIER_PERCENTILES` **必须一致**）
# --------------------------------------------------------------------------
#
# | 档 | 判据 | 理论占比 |
# |---|---|---|
# | 超大单 | `amount ≥ P90` | ~10% |
# | 大单 | `P75 ≤ amount < P90` | ~15% |
# | 中单 | `P40 ≤ amount < P75` | ~35% |
# | 小单 | `amount < P40` | ~40% |
_TIER_PERCENTILES = (
    ("超大单", 0.90),
    ("大单", 0.75),
    ("中单", 0.40),
)

# 4 档的固定顺序（前端环形图 / 图例按这个顺序）
_TIER_ORDER = ("超大单", "大单", "中单", "小单")

# Redis key 前缀（**与 `api/main.py` 保持一致**）
PREAGG_KEY = "md:preagg:ff:{mkt}:{days}"

# 预聚合结果的 TTL（3 天 ⇒ 覆盖周末 / 长假）
PREAGG_TTL = 3 * 24 * 3600

# 市场中文名（与 `api/main.py` 一致）
_MARKET_NAME = {"CN": "A股", "HK": "港股", "US": "美股"}


def _tier_thresholds(amounts: list[float]) -> list[tuple[str, float]]:
    """按当日分钟成交额的分位数，算出 4 档的阈值（**降序**）。

    ⚠️ 与 `api/main.py::_tier_thresholds` **逐字一致**。
    """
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


async def compute_market_flow(market: str, days: int = 1) -> dict | None:
    """⭐ **算某市场最近 N 个交易日的大盘资金流**（**纯计算，不写缓存**）。

    ⚠️ 口径与 `api/main.py::fund_flow` **完全一致**。
    ⚠️ **慢**（CN 单日 ~16 秒）⇒ 只在**收盘后**跑一次。

    返回结构 = `ApiFundFlow`（前端类型 `src/api/types.ts`）。
    """
    mkt = market.upper()
    days = max(1, min(days, 60))

    # ---- ① 取真正有数据的交易日（避免周末重复计入）----
    trading_days = await writer.trading_days_for_market(mkt, days)
    if not trading_days:
        return None

    dist = {k: 0.0 for k in _TIER_ORDER}
    total_in = 0.0
    total_out = 0.0
    bars_used = 0
    trend: list[dict] = []

    # ---- ② 逐日计算 ----
    #
    # ⚠️⚠️⚠️ **2026-11-30 —— 改用「日线」**（用户决策：
    #   「以后直接在盘后用日线算不可以吗，不是更快吗。这个有必要分钟吗」）
    #
    # | | 分钟线（旧） | 日线（新） |
    # |---|---|---|
    # | CN 单日行数 | **134 万** | **5,581** |
    # | 单次耗时 | **16 秒**（5 日 54 秒） | **< 0.5 秒** |
    # | CLV 噪声 | 每分钟算一次 ⇒ 大 | 每天算一次 ⇒ **更准** |
    # | 数据可靠性 | 依赖实时采集（今天 bug 源头） | 依赖日线（一直干净） |
    for ds in trading_days:
        bars = await writer.daily_bars_for_day(mkt, ds)
        # ⚠️ **「有 bar」≠「有成交」** —— 停牌股会写入**占位 bar**
        #    （`o=h=l=c`、成交额 `a=0`）⇒ 必须按**有效成交额**过滤。
        bars = [
            r for r in bars
            if float(r.get("a") or 0) > 0 and float(r.get("c") or 0) > 0
        ]
        if not bars:
            continue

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

        if not day_rows:
            continue

        thresholds = _tier_thresholds(day_amounts)
        day_net = 0.0
        for c, amt, o, h, l in day_rows:
            # ---- CLV（收盘位置）拆主动买 / 主动卖 ----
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

    if not trend:
        return None

    trend.reverse()
    net_yi = round(sum(d["net"] for d in trend), 4)

    return {
        "name": _MARKET_NAME.get(mkt, mkt),
        "cur": "亿元",
        "net": net_yi,
        "inflow": round(total_in / 1e8, 4),
        "outflow": round(total_out / 1e8, 4),
        "extra": [],
        "distribution": [
            {"label": k, "value": round(dist.get(k, 0.0), 4)} for k in _TIER_ORDER
        ],
        "sectors": [],
        "period": f"{days}d" if days > 1 else "1d",
        "days": days,
        "trend": trend,
        "real": True,
        "barsUsed": bars_used,
        # ⭐ **预聚合标记** —— 前端 / 排障时能看出数据来自预聚合
        "preaggregated": True,
        "computedAt": int(time.time()),
    }


async def run_market_preagg(market: str, days: int = 1) -> bool:
    """⭐ **算一次并写 Redis**（收盘后调用）。

    ⇒ 写 `md:preagg:ff:{mkt}:{days}`（TTL 3 天）。
    ⇒ 返回是否成功。
    """
    mkt = market.upper()
    t0 = time.time()
    try:
        payload = await compute_market_flow(mkt, days)
    except Exception as e:  # noqa: BLE001
        log.warning("preagg fund flow %s d%s failed: %s", mkt, days, e)
        return False

    if not payload:
        log.info("preagg fund flow %s d%s: no data", mkt, days)
        return False

    try:
        r = await writer.redis_client.get()
        key = PREAGG_KEY.format(mkt=mkt, days=days)
        await r.set(
            key,
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
            ex=PREAGG_TTL,
        )
    except Exception as e:  # noqa: BLE001
        log.warning("preagg fund flow %s d%s redis set failed: %s", mkt, days, e)
        return False

    log.info(
        "preagg fund flow %s d%s done in %.1fs net=%.4f (%s)",
        mkt,
        days,
        time.time() - t0,
        payload["net"],
        payload.get("trend"),
    )
    return True


async def read_preagg(market: str, days: int) -> dict | None:
    """⭐ **读预聚合结果**（API 侧用）—— 没有则返回 `None`。"""
    mkt = market.upper()
    key = PREAGG_KEY.format(mkt=mkt, days=days)
    try:
        r = await writer.redis_client.get()
        raw = await r.get(key)
        if not raw:
            return None
        return json.loads(raw)
    except Exception as e:  # noqa: BLE001
        log.debug("preagg read failed: %s", e)
        return None


# --------------------------------------------------------------------------
# ⭐ **触发时机**
# --------------------------------------------------------------------------

# 各市场的**收盘时间** + **所在时区**
#
# ⚠️ **为什么要等收盘后** —— 盘中数据还在变，预聚合出来的数字会马上过期。
# ⚠️ **为什么留缓冲** —— 收盘后行情源还在补最后几根 1m K。
#
# | 市场 | 收盘（当地时间） | 时区 | 缓冲 |
# |---|---|---|---|
# | CN | 15:00 | Asia/Shanghai | 30 分 |
# | HK | 16:00 | Asia/Hong_Kong | 30 分 |
# | US | 16:00 | America/New_York | 60 分 |
#
# ⚠️ **US 必须用美东时区算** —— 16:00 ET 在北京时间是**次日 04:00 / 05:00**
#    （冬令时 / 夏令时）⇒ 直接按北京时间算会**差 12~13 小时**。

_MARKET_CLOSE = {
    "CN": (15, 0, 30, "Asia/Shanghai"),
    "HK": (16, 0, 30, "Asia/Hong_Kong"),
    "US": (16, 0, 60, "America/New_York"),
}


def _market_tz(name: str) -> timezone:
    """取时区（`zoneinfo` 不可用时退回固定 +08:00）。"""
    try:
        from zoneinfo import ZoneInfo

        return ZoneInfo(name)  # type: ignore[return-value]
    except Exception:  # noqa: BLE001
        return _CN_TZ


def _should_run_now(market: str, now: datetime) -> bool:
    """判断「现在该不该跑这个市场的预聚合」。

    ## 规则

    ① 必须是**收盘之后**（`now >= 收盘时间 + 缓冲`，**按市场当地时区**判断）；
    ② 跨过收盘点后一直算「该跑」⇒ 由 `_already_ran_today` 做**每日去重**。

    ⚠️ `now` 传进来是**带时区**的（`datetime.now(_CN_TZ)`）。
    """
    cfg = _MARKET_CLOSE.get(market.upper())
    if not cfg:
        return False
    hh, mm, buf, tzname = cfg
    local = now.astimezone(_market_tz(tzname))
    trigger = local.replace(hour=hh, minute=mm, second=0, microsecond=0)
    trigger = trigger + timedelta(minutes=buf)
    return local >= trigger


async def _already_ran_today(market: str, now: datetime) -> bool:
    """今天（**市场当地日期**）是否已经跑过 —— 读 Redis 标记去重。

    ⚠️ **用市场当地日期**（不是北京日期）——
       US 的交易日跨北京午夜 ⇒ 用北京日期会**每天重复跑 / 漏跑**。
    """
    key = f"md:preagg:ff:last:{market.upper()}"
    cfg = _MARKET_CLOSE.get(market.upper())
    tzname = cfg[3] if cfg else "Asia/Shanghai"
    local_day = now.astimezone(_market_tz(tzname)).strftime("%Y-%m-%d")
    try:
        r = await writer.redis_client.get()
        last = await r.get(key)
        return bool(last) and last.decode("utf-8") == local_day
    except Exception as e:  # noqa: BLE001
        log.debug("preagg last-run check failed: %s", e)
        return False


async def _mark_ran(market: str, now: datetime) -> None:
    """标记「今天（市场当地日期）已跑过」。"""
    key = f"md:preagg:ff:last:{market.upper()}"
    cfg = _MARKET_CLOSE.get(market.upper())
    tzname = cfg[3] if cfg else "Asia/Shanghai"
    local_day = now.astimezone(_market_tz(tzname)).strftime("%Y-%m-%d")
    try:
        r = await writer.redis_client.get()
        await r.set(key, local_day, ex=3 * 24 * 3600)
    except Exception as e:  # noqa: BLE001
        log.debug("preagg last-run mark failed: %s", e)


async def _bootstrap(markets: tuple[str, ...], days_list: tuple[int, ...]) -> None:
    """⭐ **冷启动补算**。

    ## 为什么需要

    刚部署时 Redis 里**还没有**预聚合结果 ⇒ API 会回落到**慢路径**（22 秒）
    ⇒ 用户第一次打开大盘资金流页还是会「加载中…」。

    ⇒ 启动时**先算一遍**（如果该市场今天已经收盘）⇒ 部署完立刻就有数据。

    ⚠️ **不阻塞启动** —— 算大盘要 16~54 秒 ⇒ 放后台跑。
    """
    now = datetime.now(_CN_TZ)
    for market in markets:
        if not _should_run_now(market, now):
            continue
        if await _already_ran_today(market, now):
            continue
        log.info("preagg bootstrap: %s", market)
        for days in days_list:
            await run_market_preagg(market, days)
        await _mark_ran(market, now)


async def preagg_loop(
    markets: tuple[str, ...] = ("CN", "HK"),
    days_list: tuple[int, ...] = (1, 5),
    check_interval: int = 600,
) -> None:
    """⭐ **预聚合定时循环**（collector 里常驻）。

    ## 行为

    - 启动时先跑一次 `_bootstrap`（若该市场今天已收盘）⇒ **部署完立刻可用**；
    - 之后每 `check_interval` 秒（默认 10 分钟）检查一次；
    - 过了某个市场的收盘时间 + 缓冲，且**当天还没跑过** ⇒ 触发一次；
    - 触发时**逐个 `days`** 计算（`days=1` 和 `days=5` 各一份）。
    """
    log.info(
        "preagg fund flow loop started (markets=%s days=%s)",
        ",".join(markets),
        ",".join(str(d) for d in days_list),
    )
    # ---- ① 冷启动补算（后台，不阻塞主流程）----
    try:
        await _bootstrap(markets, days_list)
    except Exception as e:  # noqa: BLE001
        log.warning("preagg bootstrap failed: %s", e)

    # ---- ② 定时循环 ----
    while True:
        try:
            now = datetime.now(_CN_TZ)
            for market in markets:
                if not _should_run_now(market, now):
                    continue
                if await _already_ran_today(market, now):
                    continue
                log.info("preagg fund flow trigger: %s", market)

                # ⭐⭐⭐ **先补日线，再算资金流**（2026-11-30）
                #
                # 资金流已改成**用日线算** ⇒ 日线缺一天，资金流就少一天。
                # ⇒ 每次触发预聚合前，**先确保当天的日线 K 线已回填**。
                try:
                    await daily_fill.ensure_daily_klines(market)
                except Exception as e:  # noqa: BLE001
                    log.warning("daily fill %s failed: %s", market, e)

                for days in days_list:
                    await run_market_preagg(market, days)
                await _mark_ran(market, now)
        except Exception as e:  # noqa: BLE001
            log.warning("preagg loop error: %s", e)
        await asyncio_sleep(check_interval)


async def asyncio_sleep(seconds: int) -> None:
    """`asyncio.sleep` 的薄包装（便于测试时打桩）。"""
    import asyncio

    await asyncio.sleep(seconds)
