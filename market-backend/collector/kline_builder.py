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


def delta_of(
    last: tuple[int, float, int] | None,
    cum_v: int,
    cum_a: float,
    ts: int,
) -> tuple[int, float]:
    """把「当日累计值」换算成「相对上一轮的增量」。

    ⚠️⚠️⚠️ **2026-11-30 P0 —— A 股资金流差 1.8 万倍的根因**。

    ## 症状

    ```
    GET /market/fund-flow?market=CN
      新后端 → net = 701948.29 亿   （≈ 70 万亿）
      老后端 → net = -37.89 亿
    ```

    ## 根因

    数据源（tickflow）给的 `volume` / `amount` **对所有市场都是「当日累计值」**
    （实测 `sh600519`：1m K 最后一根 `v=4775400` 与 `/market/quotes` 当日
    `volume=4775400` **完全吻合** ⇒ 累计值，不是增量）。

    老代码对 **A 股**用「桶内求和」⇒ 每轮轮询（5 秒一次）把当日累计值**再加一遍**
    ⇒ `a` 放大上万倍 ⇒ 资金流完全失真。

    ⚠️ **不能用 `max` 修** —— 累计值序列 `{0, 100, 200, ..., 4775400}` 里
       每根 bar 都存「截至此刻的累计值」⇒ 直接求和仍然是 O(n²) 级别放大。
       ⇒ **必须先转成增量，再求和**。

    ## 三种情形

    | 情形 | 判据 | 返回 |
    |---|---|---|
    | **首次观测**（种子） | `last is None` | `(cum_v, cum_a)` —— 直接落地 |
    | **乱序旧快照** | `ts < last_ts` | `(0, 0)` —— 丢弃 |
    | **换日 / 会话重置** | `cum < last_cum` | `(cum_v, cum_a)` —— 新一轮种子 |
    | **正常增量** | 其它 | `(cum_v - last_v, cum_a - last_a)` |

    ⚠️ **种子不丢量**：种子落地 `cum`，之后增量累加 ⇒
       全部 bar 求和 == `cum_final`（当日真实总量）⇒ **零误差**。
    """
    if last is None:
        return int(cum_v), float(cum_a)
    lv, la, lts = last
    # ① 乱序（WS 推送与 REST 轮询交错 ⇒ 旧快照可能后到）⇒ 丢弃
    if ts < lts:
        return 0, 0.0
    # ② 换日 / 会话重置（累计值变小）⇒ 视为新一轮种子
    if cum_v < lv or cum_a < la:
        return int(cum_v), float(cum_a)
    # ③ 正常增量
    return int(cum_v) - lv, float(cum_a) - la


def merge_into(prev: tuple | None, tick: tuple, cumulative: bool = False) -> tuple:
    """把一个 tick 并入已存在的 K 线。

    `tick` = (ts, price, volume, amount)
    `prev` = (o, h, l, c, v, a)

    ⚠️ **2026-11-30** —— 调用方必须先经 `delta_of()` 把累计值转成增量，
       再走 `cumulative=False`（桶内求和）路径。
    """
    if prev is None:
        _, price, vol, amt = tick
        return make_bar(price, price, price, price, vol, amt)

    o, h, l, c, v, a = prev
    _, price, vol, amt = tick
    if cumulative:
        # 累计值 ⇒ 取最大（单调不减，避免轮询乱序导致回退）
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
