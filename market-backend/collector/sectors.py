"""
行业板块（申万 SW1/SW2/SW3）—— 从 tickflow 的 universe 体系取。

## ⭐ 数据源（2026-11-28 实测）

tickflow 的 `universes.list()` 返回 **1015 个 universe**，
其中 **CN 有 1009 个 `CN_Equity_SW{1,2,3}_*`** ⇒ **申万行业分类**！

```
CN_Equity_SW1_610303  SW1建筑材料    16 只
CN_Equity_SW2_240401  SW2贵金属      10 只
CN_Equity_SW3_280302  SW3汽车经销商   9 只
```

⚠️ **同一个 SW1 行业有多个 universe**（如「商贸零售」有 2 个 id）
⇒ 需要**按行业名合并**。

## 为什么需要自己算

老后端 `/market/sectors` 返回板块涨跌 + 领涨股，
但那是它自己的数据源。我们既然要「行情数据全部自建」，
⇒ 用 tickflow 的 SW 行业 universe + 我们自己的快照 ⇒ 自己算板块涨跌。

## ⚠️ HK / US 没有行业分类

`universes.list()` 里 HK / US 只有 `HK_Equity` / `US_Equity` 两个
⇒ 港美股**没有板块划分** ⇒ 这两个市场返回空列表（前端会自动显示「暂无」）。
"""
from __future__ import annotations

import logging
import re
import time
import urllib.parse

log = logging.getLogger("sectors")

# 缓存 tickflow 的 universe 清单（变化很少 ⇒ 缓存 6 小时）
_UNIVERSE_CACHE: dict = {"at": 0.0, "map": {}}
_UNIVERSE_TTL = 6 * 3600

_SW_ID_RE = re.compile(r"^CN_Equity_SW(\d)_(.+)$")


def _fetch_universes() -> list[dict]:
    """拉 tickflow universe 清单（带缓存）。"""
    now = time.time()
    if now - _UNIVERSE_CACHE["at"] < _UNIVERSE_TTL and _UNIVERSE_CACHE["map"]:
        return list(_UNIVERSE_CACHE["map"].values())

    import os

    from tickflow import TickFlow

    tf = TickFlow(api_key=os.getenv("TICKFLOW_API_KEY", ""))
    items = tf.universes.list() or []
    # 只保留申万行业（CN）
    m: dict[str, dict] = {}
    for it in items:
        uid = it.get("id") or ""
        mm = _SW_ID_RE.match(uid)
        if not mm:
            continue
        level = mm.group(1)
        name = (it.get("name") or "").strip()
        # 名字形如 `SW1建筑材料` ⇒ 去掉前缀
        name = re.sub(rf"^SW{level}", "", name).strip()
        if not name:
            continue
        key = f"{level}:{name}"
        if key not in m:
            m[key] = {"level": level, "name": name, "universe_ids": [], "symbols": 0}
        m[key]["universe_ids"].append(uid)
        m[key]["symbols"] += int(it.get("symbol_count") or 0)

    _UNIVERSE_CACHE["at"] = now
    _UNIVERSE_CACHE["map"] = m
    log.info("loaded %d SW industries from tickflow", len(m))
    return list(m.values())


def industry_map(level: str = "1") -> dict[str, dict]:
    """取某级别的行业 ⇒ {行业名: {level, name, universe_ids, symbols}}。

    ⚠️ **level='1' 时返回所有 1 级行业的并集**（含 2/3 级细分）
       —— 因为 tickflow 的 SW1 universe **本身不含全部成分**，
       要拿到完整成分需要合并 SW1 + SW2 + SW3（它们的父级是同一个）。
    """
    items = _fetch_universes()
    out: dict[str, dict] = {}
    for it in items:
        if it["level"] != level:
            continue
        out[it["name"]] = it
    return out


def all_industries() -> dict[str, dict]:
    """所有级别（1/2/3）的行业映射。"""
    items = _fetch_universes()
    out: dict[str, dict] = {}
    for it in items:
        out[f"{it['level']}:{it['name']}"] = it
    return out
