"""
派生分析 —— 从自建库算出「涨跌分布 / 排行榜 / 资金流」。

## 为什么需要（2026-11-28）

前端有 20 个行情接口，其中 **14 个还挂在老后端**。
老后端自己有数据源，但我们的目标是**行情数据全部自建**。

实测这 3 类接口的数据**完全可以从我们自己的库里算出来**：

| 接口 | 老后端口径 | 我们的算法 |
|---|---|---|
| `/market/distribution` | 涨跌分布（9 档） | 用最新快照的 `change%` 分桶 |
| `/market/rank` | 涨跌幅/跌幅/成交额榜 | 用最新快照排序 + 分页 |
| `/market/fund-flow` | 主力净流入 | 用逐笔 `md_tick` 的金额分类求和 |

⇒ 数据源统一、前端解析逻辑不用改。

## ⚠️ 数据依赖

- **最新快照**：`md_tick` 里每个 code 的最后一条（`DISTINCT ON (code) ... ORDER BY ts DESC`）
  ⇒ PostgreSQL 12+ 支持 `DISTINCT ON`
- **逐笔明细**：`md_tick`（采集端只落**有变化**的 tick ⇒ 天然就是「成交明细」）
"""
from __future__ import annotations

import logging

log = logging.getLogger("analytics")

# --------------------------------------------------------------------------
# 涨跌分布的档位（与老后端完全一致 ⇒ 前端不用改）
# --------------------------------------------------------------------------

# (key, label, min, max)  —— min/max 为 None 表示开放区间
DIST_BUCKETS = [
    ("limit_up", "涨停", 9.9, None),
    ("up_7", ">=7", 7.0, 9.9),
    ("up_5_7", "5~7", 5.0, 7.0),
    ("up_3_5", "3~5", 3.0, 5.0),
    ("up_0_3", "0~3", 0.0, 3.0),
    ("flat", "平盘", 0.0, 0.0),
    ("dn_0_3", "-3~0", -3.0, 0.0),
    ("dn_3_5", "-5~-3", -5.0, -3.0),
    ("dn_5_7", "-7~-5", -7.0, -5.0),
    ("dn_7", "<=-7", None, -7.0),
]


def bucket_of(chg: float) -> str:
    """涨跌幅 % ⇒ 档位 key。"""
    if chg >= 9.9:
        return "limit_up"
    if chg >= 7.0:
        return "up_7"
    if chg >= 5.0:
        return "up_5_7"
    if chg >= 3.0:
        return "up_3_5"
    if chg > 0:
        return "up_0_3"
    if chg == 0:
        return "flat"
    if chg > -3.0:
        return "dn_0_3"
    if chg > -5.0:
        return "dn_3_5"
    if chg > -7.0:
        return "dn_5_7"
    return "dn_7"


def empty_distribution() -> list[dict]:
    return [
        {"key": k, "label": lb, "min": mn, "max": mx, "count": 0}
        for (k, lb, mn, mx) in DIST_BUCKETS
    ]
