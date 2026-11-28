"""
K 线聚合 —— tick → 1m / 5m / 15m / 30m / 1h。

## 为什么自己聚合

老后端 `/market/kline` 实测有严重数据质量问题（前端已写满修正逻辑）：

1. **A 股指数 OHLC 全 0** —— `src/api/market.ts:478`
   `{t, o:0, h:0, l:0, c:3655.6556, v:0}`
   ⇒ 前端页面按 h/l 算纵轴会得到 `mx = mn = 0`，
   算出 `Y(c) ≈ -687,257` ⇒ SVG 渲染出**68 万像素高**的退化矩形。

2. **OHLC 互相矛盾** —— `src/api/market.ts:490`
   港股 min15 124 根里 **21 根**有问题：
   `{o:421.6, h:421.2, l:420.6, c:421}` ← **开盘价 > 最高价**
   ⇒ 蜡烛图会画出**负高度**的实体。

⇒ 我们在**数据源头**保证自洽，前端那层修正逻辑保留作双保险。

## 自洽规则

    h = max(所有 h, o, c)
    l = min(所有 l, o, c)
"""
from __future__ import annotations

from typing import Iterable

# 各周期秒数
#
# ⚠️⚠️ **period 字符串必须与数据源完全一致**（SDK `Period` 类型）：
#   `1m` `5m` `10m` `15m` `30m` `60m` `1d` `1w` `1M` `1Q` `1Y`
#   ⇒ **没有 `1h`**，也没有 `240m`（4 小时线由 60m 聚合，见 writer.get_kline_240m）
PERIOD_SECONDS = {
    "1m": 60,
    "5m": 300,
    "10m": 600,
    "15m": 900,
    "30m": 1800,
    "60m": 3600,
}

# 缓存里每周期保留的 K 根数
KEEP_BARS = {
    "1m": 600,
    "5m": 600,
    "10m": 600,
    "15m": 600,
    "30m": 600,
    "60m": 600,
}


def bucket_ts(ts: int, period: str) -> int:
    """把 unix 秒对齐到周期起点（UTC 对齐 → 美股/A 股都不受时区影响）。"""
    sec = PERIOD_SECONDS.get(period)
    if not sec:
        return ts
    return (ts // sec) * sec


def make_bar(o: float, h: float, l: float, c: float, v: int, a: float) -> tuple:
    """构造一根自洽的 K 线。"""
    o = float(o)
    c = float(c)
    h = max(float(h), o, c)
    l = min(float(l), o, c)
    if h <= 0:
        h = c
    if l <= 0:
        l = c
    # 再兜一次，确保 l <= min(o,c) <= max(o,c) <= h
    h = max(h, o, c)
    l = min(l, o, c, h)
    return (o, h, l, c, int(v), float(a))


def merge_into(prev: tuple | None, tick: tuple, cumulative: bool = False) -> tuple:
    """把一个 tick 并入已存在的 K 线。

    `tick` = (ts, price, volume, amount)
    `prev` = (o, h, l, c, v, a)

    ⚠️⚠️ **`cumulative` 必须按市场区分**（实测 2026-11-28）：
       - **A 股**：数据源的 volume/amount 是**每笔增量** ⇒ 桶内**求和**
       - **港股 / 美股**：数据源的 volume/amount 是**当日累计值** ⇒ 桶内**取最新**
         （否则会把同一份累计值反复相加 ⇒ 一根 5m K 的成交量能到几亿股）
    """
    if prev is None:
        _, price, vol, amt = tick
        return make_bar(price, price, price, price, vol, amt)

    o, h, l, c, v, a = prev
    _, price, vol, amt = tick
    if cumulative:
        # 累计值 ⇒ 取最新（并保证不小于已有值，避免轮询乱序导致回退）
        nv = max(v, int(vol))
        na = max(a, float(amt))
    else:
        nv = v + int(vol)
        na = a + float(amt)
    return make_bar(
        o,
        max(h, price),
        min(l, price),
        price,
        nv,
        na,
    )


def aggregate(bars: Iterable[tuple]) -> tuple | None:
    """把一组 (ts, o, h, l, c, v, a) 聚合成一根 K 线（跨周期用）。"""
    items = list(bars)
    if not items:
        return None
    o = items[0][1]
    c = items[-1][4]
    h = max(x[2] for x in items)
    l = min(x[3] for x in items)
    v = sum(int(x[5]) for x in items)
    a = sum(float(x[6]) for x in items)
    return (items[0][0],) + make_bar(o, h, l, c, v, a)
