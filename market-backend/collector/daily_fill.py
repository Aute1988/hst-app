"""
⭐⭐⭐ **盘后「日线 K 线」自动补齐**（2026-11-30）

## 为什么要这个模块

### 现状（问题）

`docker-compose.yml` 里的 `backfill` / `backfill_minutes` 都标了
`profiles: ["tools"]` ⇒ **不随 `docker compose up` 自动启动**，
必须**手动** `docker compose run --rm backfill` 触发。

⇒ **没有任何定时器在盘后自动回填 K 线**
⇒ 实测 `md_kline` 的 `1d` 周期**缺 11-28 / 11-30**（最近两个交易日）。

### 后果

资金流已改成用**日线**算（2026-11-30 用户决策：
「以后直接在盘后用日线算不可以吗，不是更快吗。这个有必要分钟吗」）
⇒ **日线缺一天，资金流就少一天** ⇒ 5 日趋势图会少一截。

## 修法

把「日线回填」挂到 **`preagg_loop`（盘后定时循环）** 上：

```
preagg_loop（每 10 分钟检查一次）
  └─ 过了收盘 + 缓冲 且 当天还没跑过
       ├─ ① ensure_daily_klines()      ← ⭐ 本模块：补齐今天的日线
       └─ ② run_market_preagg(market, days)   ← 再算资金流
```

⚠️ **顺序很重要** —— 先补日线，再算资金流 ⇒ 资金流才能用上最新日线。

⚠️ **去重是必须的** —— 回填是**全市场**操作（不分市场），
   CN 和 HK 各触发一次 ⇒ 会白跑一遍（约 4 分钟）。
   ⇒ 用 Redis 标记 `md:kline:daily:last` 存**北京日期** ⇒ 一天只跑一次。
"""

from __future__ import annotations

import logging
import time

import writer

log = logging.getLogger("preagg")

# 回填去重标记（存**北京日期** ⇒ 一天只跑一次）
_LAST_KEY = "md:kline:daily:last"


async def _already_filled_today() -> bool:
    """今天（北京时间）是否已回填过日线。"""
    try:
        r = await writer.redis_client.get()
        last = await r.get(_LAST_KEY)
        return bool(last) and last.decode("utf-8") == time.strftime("%Y-%m-%d")
    except Exception as e:  # noqa: BLE001
        log.debug("daily fill check failed: %s", e)
        return False


async def _mark_filled_today() -> None:
    """标记「今天已回填日线」。"""
    try:
        r = await writer.redis_client.get()
        await r.set(_LAST_KEY, time.strftime("%Y-%m-%d"), ex=3 * 24 * 3600)
    except Exception as e:  # noqa: BLE001
        log.debug("daily fill mark failed: %s", e)


async def ensure_daily_klines(market: str = "CN", force: bool = False) -> bool:
    """⭐ **补齐「日线」K 线**（盘后调用）。

    ## 做法

    复用 `backfill.run()` —— 它走 tickflow 的 `/v1/klines/batch` 端点，
    一次 60 标的/请求 ⇒ 拉全市场日线只要 **几分钟**。

    ## 参数说明

    - `years=0.05` ⇒ `count = 250 × 0.05 ≈ 12` 根 ⇒ 足够覆盖最近几周
      （日线只要补最近 2~3 天，**不需要拉 2 年历史**）；
    - `concurrency=3` / `rate=1.5` ⇒ 与生产回填同一套限流，**不会触发 429**。

    ⚠️ **日线权限是全市场的** —— CN / HK / US 都能补
       （分钟线权限才只覆盖 A 股）。
    """
    if not force and await _already_filled_today():
        log.info("daily fill %s: already done today, skip", market)
        return True

    try:
        import backfill
    except Exception as e:  # noqa: BLE001
        log.warning("daily fill: import backfill failed: %s", e)
        return False

    t0 = time.time()
    try:
        # ⭐ 0.05 年 ≈ 12 根日线 ⇒ 足够补最近几天，且**请求量最小**
        await backfill.run(years=0.05, period="1d", concurrency=3, limit=None, rate=1.5)
    except Exception as e:  # noqa: BLE001
        log.warning("daily fill %s failed: %s", market, e)
        return False

    await _mark_filled_today()
    log.info("daily fill %s done in %.1fs", market, time.time() - t0)
    return True
