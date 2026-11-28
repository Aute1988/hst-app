"""
字段归一化 —— 数据源原始 tick → 后端标准快照。

## 契约（严格对齐前端 `src/api/types.ts` 的 `ApiQuote`）

```
code name mkt exch p prev change d idx live open high low volume amount avg
```

⚠️ 三条硬约束（改这里之前先看前端注释）：

1. `code` 用**后端格式**（`sh600519` / `hk00700` / `gb_aapl`）——
   前端 `src/api/codeAdapter.ts` 的 `toBack()` 产出的就是这套。
2. `change` 是**百分比**（不是涨跌额）；`d` 才是涨跌额。
   依据：`src/api/types.ts:251` 实测取证 —— `IXIC change=-0.91, change_price=-229.82`，
   `-229.82 / 25136.27 * 100 = -0.9143%`。
3. `t` 必须带 —— 前端 `src/api/pushParser.ts` 靠它判断推送是否过期
   （老后端就是栽在「推送带旧缓存」上）。

## 为什么自己算涨跌

老后端 `/market/quotes` 的 `prev`（昨收）字段是**坏的** —— CN/HK 100% `p == prev`
⇒ 前端若用 `p - prev` 自算涨跌，A股/港股会**恒为 0**（显示灰色）。
见 `src/api/types.ts:256`。

⇒ 我们统一用数据源的 `prev_close` + `ext.change_pct`，
   两者都缺失时才自己兜底算。
"""
from __future__ import annotations

from typing import Any

from symbol_map import guess_exch, src_to_back

# 交易所常量（对齐前端 ApiQuote.exch 的取值）
EXCH_BY_REGION = {
    "CN": "SSE",
    "HK": "HKEX",
    "US": "NASDAQ",
}


def num(v: Any) -> float:
    """把可能为 None / 字符串 / NaN 的值转成有限浮点数。"""
    if v is None:
        return 0.0
    if isinstance(v, (int, float)):
        f = float(v)
        return f if f == f and abs(f) != float("inf") else 0.0
    try:
        f = float(v)
    except (TypeError, ValueError):
        return 0.0
    return f if f == f and abs(f) != float("inf") else 0.0


def _round(v: float, nd: int = 4) -> float:
    r = round(v, nd)
    return 0.0 if r != r else r


def normalize_quote(t: dict) -> dict:
    """数据源 quote item → 后端标准快照。"""
    ext = t.get("ext") or {}
    region = (t.get("region") or "CN").upper()

    code = src_to_back(t.get("symbol") or "")
    last = num(t.get("last_price"))
    prev = num(t.get("prev_close"))

    # ---- 涨跌幅（百分比） ----
    change_pct = ext.get("change_pct")
    if change_pct is None:
        # 兜底：自己算（小数 → 百分比）
        change_pct = ((last - prev) / prev) if prev else 0.0
    change_pct = _round(num(change_pct) * 100.0, 2)

    # ---- 涨跌额 ----
    change_amt = ext.get("change_amount")
    if change_amt is None:
        change_amt = (last - prev) if prev else 0.0
    change_amt = _round(num(change_amt), 4)

    # ---- 价格小数位数（`d`）★ 契约字段 ----
    #
    # ⚠️ 老后端 `/market/quotes` 的 `d` = **小数位数**（恒为 2），
    #    前端到处用它做 `toFixed(q.d)`。
    # ⇒ 这里**必须**返回位数（0~6），**不能**返回涨跌额 ——
    #    否则前端 `toFixed(2640)` 抛 RangeError ⇒ 整页崩。
    #
    # ⚠️ 数据源**不提供** `digits` ⇒ 缺省 **2**（与老后端一致）。
    #    （`num(None)` 会返回 0.0 ⇒ 不能直接拿来判范围，否则默认成 0 位。）
    raw_digits = ext.get("digits")
    digits = 2
    if raw_digits is not None:
        try:
            dv = int(round(float(raw_digits)))
            if 0 <= dv <= 6:
                digits = dv
        except (TypeError, ValueError):
            pass

    # ---- 成交额/成交量 ----
    #
    # ⚠️⚠️ **2026-11-28 单位归一（实测取证）**
    #
    # | 标的 | `volume` | `amount` | `amount / volume` | 判定 |
    # |---|---|---|---|---|
    # | `sh600519` | 39,808 | 5,849,112,400 | **146,933** | ❌ 大 100 倍 ⇒ **volume 是「手」** |
    # | `sz000858` | 220,725 | 1,584,633,800 | **7,179** | ❌ 大 100 倍 ⇒ **volume 是「手」** |
    # | `hk00700` | 35,593,034 | 12,403,560,872 | **348** | ✅ ⇒ **volume 是「股」** |
    # | `gb_aapl` | 22,683,824 | 8,122,552,370 | **358** | ✅ ⇒ **volume 是「股」** |
    #
    # ⇒ **A 股的 volume 单位是「手」（1 手 = 100 股）**，港美是「股」。
    # ⇒ 这里统一转成「**股**」，与腾讯口径（也是股）一致。
    volume = num(t.get("volume"))
    amount = num(t.get("amount"))
    if region == "CN":
        volume = volume * 100.0

    # ---- 均价 ----
    avg = num(t.get("avg_price"))
    if avg <= 0 and volume > 0:
        # ⚠️⚠️ **2026-11-28 修复单位错 100 倍**
        #
        # 实测 `sh600519`：
        #   `amount = 5849112400`（元）/ `volume = 39808`（**手**）
        #   ⇒ `amount / volume = 146933.09`（❌ 实际价格是 1472.36，**大了 100 倍**）
        #   ⇒ `amount / (volume × 100) = 1469.33`（✅ 正确）
        #
        # ⇒ **注意**：上面已经把 A 股 volume 换算成「股」了
        #   ⇒ 这里直接 `amount / volume` 就是对的（不再 ×100）。
        cand = amount / volume
        avg = cand if 0 < cand < 1e7 else 0.0

    # ---- 数据时刻（unix 秒）★ 关键字段 ----
    ts_ms = num(t.get("timestamp"))
    ts = int(ts_ms // 1000) if ts_ms > 0 else 0

    return {
        "code": code,
        "name": (ext.get("name") or "").strip(),
        "mkt": region,
        "exch": guess_exch(code, region),
        "p": _round(last, 4),
        "prev": _round(prev, 4),
        "change": change_pct,
        "d": digits,
        # ⚠️ 涨跌额另存（前端 `change` 是**百分比**，涨跌额要用这个字段）
        "change_amount": change_amt,
        "idx": False,
        "live": True,
        "open": _round(num(t.get("open")), 4),
        "high": _round(num(t.get("high")), 4),
        "low": _round(num(t.get("low")), 4),
        "volume": int(volume),
        "amount": _round(amount, 2),
        "avg": _round(avg, 4),
        # ---- 扩展（前端不用，但留档有用） ----
        "t": ts,
        "amplitude": _round(num(ext.get("amplitude")) * 100.0, 2),
        # ⚠️⚠️ **2026-11-28 字段名对齐** —— 前端 `src/types/market.ts` 读的是
        #   **`turnover`**（换手率 %），而后端原字段叫 `turnover_rate`
        #   ⇒ **字段名对不上 ⇒ 详情页「换手率」永远显示 `--`**。
        #   ⇒ 现在**两个都返回**（`turnover_rate` 保持向后兼容）。
        "turnover": _round(num(ext.get("turnover_rate")) * 100.0, 4),
        "turnover_rate": _round(num(ext.get("turnover_rate")) * 100.0, 4),
        "src_symbol": t.get("symbol") or "",
        "src_type": ext.get("type") or "",
    }


def normalize_depth(d: dict) -> dict:
    """数据源 depth item → 后端五档盘口。

    对齐前端 `ApiOrderBookResult`（`src/api/types.ts:363`）：
      `{ level, price, volume }` 的 bids / asks 数组。
    """
    code = src_to_back(d.get("symbol") or "")
    bid_prices = d.get("bid_prices") or []
    bid_vols = d.get("bid_volumes") or []
    ask_prices = d.get("ask_prices") or []
    ask_vols = d.get("ask_volumes") or []

    bids = [
        {"level": i + 1, "price": _round(num(bid_prices[i]), 4), "volume": int(num(bid_vols[i]))}
        for i in range(min(len(bid_prices), len(bid_vols), 5))
        if num(bid_prices[i]) > 0
    ]
    asks = [
        {"level": i + 1, "price": _round(num(ask_prices[i]), 4), "volume": int(num(ask_vols[i]))}
        for i in range(min(len(ask_prices), len(ask_vols), 5))
        if num(ask_prices[i]) > 0
    ]

    ts_ms = num(d.get("timestamp"))
    return {
        "code": code,
        "bids": bids,
        "asks": asks,
        "t": int(ts_ms // 1000) if ts_ms > 0 else 0,
    }
