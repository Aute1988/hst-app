"""
指数行情爬虫 —— 数据源**没有**美股/港股指数 ⇒ 自己爬。

## 实测（2026-11-27）

| 源 | 地址 | 支持 | 耗时 |
|---|---|---|---|
| **新浪** | `hq.sinajs.cn/list=<codes>` | ✅ `sh000001` `sz399001` `rt_hkHSI` `hf_YM` | 0.85s |
| **腾讯** | `qt.gtimg.cn/q=<codes>` | ✅ `sh000001` `sz399001` | 0.55s |

⚠️ 新浪需要 `Referer: https://finance.sina.com.cn`（否则 403）。

## 数据一致性验证

同一时刻三源对比（上证指数）：

```
数据源 tickflow : 3606.487
新浪 hq.sinajs.cn: 3606.4868
腾讯 qt.gtimg.cn : 3606.49
⇒ 完全一致 ✓
```

## 指数代码（与前端 `src/api/codeAdapter.ts` 对齐）

前端 `IDX_BACK2FRONT` 的反向表要求后端指数码为：
`sh000001` `sz399001` `sz399006` `sh000300` `sh000688`
`rt_hkHSI` `rt_hkHSTECH` `rt_hkHSCEI` `HSI2611` `hf_YM` `gb_$ixic` `gb_$inx`
"""
from __future__ import annotations

import asyncio
import logging
import re
import time
from typing import Iterable

import httpx

log = logging.getLogger("index_crawler")

SINA_URL = "https://hq.sinajs.cn/list="
TENCENT_URL = "https://qt.gtimg.cn/q="

# 需要爬取的指数（后端格式 —— 与前端 codeAdapter 对齐）
INDEX_CODES = [
    # A 股
    "sh000001",   # 上证指数 → SH
    "sz399001",   # 深证成指 → SZ
    "sz399006",   # 创业板指 → CYB
    "sh000300",   # 沪深300   → HS300
    "sh000688",   # 科创50    → KC50
    # 港股
    "rt_hkHSI",      # 恒生指数
    "rt_hkHSTECH",   # 恒生科技
    "rt_hkHSCEI",    # 国企指数
    # 美股
    "hf_YM",         # 道琼斯
    "gb_$ixic",      # 纳斯达克
    "gb_$inx",       # 标普500
]

# 腾讯源的符号映射（`gb_$ixic` → 腾讯用 `usIXIC` 之类；新浪不支持 `$`）
_SINA_ALIAS = {
    "hf_YM": "hf_YM",
}

# 新浪代码 → 前端纯代码（对齐前端 `IDX_BACK2FRONT`）
FRONT_CODE = {
    "sh000001": "SH",
    "sz399001": "SZ",
    "sz399006": "CYB",
    "sh000300": "000300",
    "sh000688": "KC50",
    "rt_hkHSI": "HSI",
    "rt_hkHSTECH": "HSTECH",
    "rt_hkHSCEI": "HSCEI",
    "hf_YM": "YM",
    "gb_$ixic": "IXIC",
    "gb_$inx": "SPX",
}

# --------------------------------------------------------------------------
# ⭐⭐⭐ **指数中文名（2026-11-28 用户需求：「不要英文简写，都写中文」）**
# --------------------------------------------------------------------------
#
# ## 问题
#
# 港股三个指数，新浪返回的 `name` 就是**英文代码本身**
# （`rt_hkHSI` → `HSI` / `rt_hkHSTECH` → `HSTECH` / `rt_hkHSCEI` → `HSCEI`）
# ⇒ 页面上的指数卡显示 **「HSI」/「HSTECH」/「HSCEI」** ⇒ 用户看不懂。
#
# ## 修法
#
# 用**固定中文名表**覆盖（不依赖上游返回的名字）。
#
# ⚠️ A 股指数新浪本来就返回中文（`上证指数` / `深证成指` …）
#    ⇒ 这里也一并固定，保证口径统一。
INDEX_CN_NAME = {
    "sh000001": "上证指数",
    "sh000300": "沪深300",
    "sh000688": "科创50",
    "sz399001": "深证成指",
    "sz399006": "创业板指",
    "rt_hkHSI": "恒生指数",
    "rt_hkHSTECH": "恒生科技指数",
    "rt_hkHSCEI": "国企指数",
    "hf_YM": "道琼斯指数",
    "gb_$ixic": "纳斯达克指数",
    "gb_$inx": "标普500指数",
}

# 市场归属
MARKET_OF = {
    "sh": "CN", "sz": "CN",
    "rt_hk": "HK",
    "hf_": "US", "gb_": "US",
}


def market_of(code: str) -> str:
    for p, m in (("rt_hk", "HK"), ("sh", "CN"), ("sz", "CN"), ("hf_", "US"), ("gb_", "US")):
        if code.startswith(p):
            return m
    return "CN"


def _f(v: str) -> float:
    try:
        f = float(v)
        return f if f == f else 0.0
    except (TypeError, ValueError):
        return 0.0


async def fetch_sina(codes: Iterable[str]) -> dict[str, dict]:
    """新浪指数行情。"""
    codes = list(codes)
    if not codes:
        return {}
    url = SINA_URL + ",".join(codes)
    headers = {
        "Referer": "https://finance.sina.com.cn",
        "User-Agent": "Mozilla/5.0",
    }
    out: dict[str, dict] = {}
    async with httpx.AsyncClient(timeout=10, headers=headers) as c:
        resp = await c.get(url)
        resp.encoding = "gbk"
        text = resp.text

    for line in text.splitlines():
        m = re.match(r'var hq_str_([A-Za-z0-9_$\.]+)="(.*)";', line.strip())
        if not m:
            continue
        code, body = m.group(1), m.group(2)
        f = body.split(",")
        if len(f) < 4:
            continue

        if code.startswith("hf_"):
            # 道指期货：名称,最新,买价,卖价,最高,最低,时间,昨收,开盘,...
            # hf_YM="50876.360,,50872.000,50874.000,50915.000,50223.000,18:10:40,50228.000,50236.000,..."
            last = _f(f[0])
            prev = _f(f[7]) if len(f) > 7 else 0.0
            out[code] = {
                "code": code, "name": "道琼斯", "mkt": "US",
                "p": last, "prev": prev,
                "open": _f(f[8]) if len(f) > 8 else 0.0,
                "high": _f(f[4]) if len(f) > 4 else 0.0,
                "low": _f(f[5]) if len(f) > 5 else 0.0,
                "t": int(time.time()),
            }
        else:
            # 通用：名称,今开,昨收,最新,最高,最低,...,成交量,成交额,...,日期,时间
            name = f[0]
            op = _f(f[1])
            prev = _f(f[2])
            last = _f(f[3])
            high = _f(f[4])
            low = _f(f[5])
            vol = _f(f[8]) if len(f) > 8 else 0.0
            amt = _f(f[9]) if len(f) > 9 else 0.0
            out[code] = {
                "code": code, "name": name, "mkt": market_of(code),
                "p": last, "prev": prev,
                "open": op, "high": high, "low": low,
                "volume": int(vol), "amount": amt,
                "t": int(time.time()),
            }
    return out


async def fetch_tencent(codes: Iterable[str]) -> dict[str, dict]:
    """腾讯指数行情（备用源，新浪挂了时兜底）。"""
    codes = list(codes)
    if not codes:
        return {}
    # 腾讯不支持 `gb_$ixic` 这种 `$` ⇒ 映射成 `usIXIC`
    tmap = {
        "gb_$ixic": "usIXIC",
        "gb_$inx": "usINX",
        "hf_YM": "usDJI",
        "rt_hkHSI": "hkHSI",
        "rt_hkHSTECH": "hkHSTECH",
        "rt_hkHSCEI": "hkHSCEI",
    }
    qcodes = [tmap.get(c, c) for c in codes]
    rev = {v: k for k, v in tmap.items()}

    out: dict[str, dict] = {}
    async with httpx.AsyncClient(timeout=10) as c:
        resp = await c.get(TENCENT_URL + ",".join(qcodes))
        resp.encoding = "gbk"
        text = resp.text

    for line in text.splitlines():
        m = re.match(r'v_([A-Za-z0-9_]+)="(.*)";', line.strip())
        if not m:
            continue
        raw_code, body = m.group(1), m.group(2)
        code = rev.get(raw_code, raw_code)
        f = body.split("~")
        if len(f) < 5:
            continue
        # 腾讯：1=名称 2=代码 3=最新 4=昨收 5=今开 ... 30=时间
        last = _f(f[3])
        prev = _f(f[4])
        out[code] = {
            "code": code, "name": f[1], "mkt": market_of(code),
            "p": last, "prev": prev,
            "open": _f(f[5]) if len(f) > 5 else 0.0,
            "high": _f(f[33]) if len(f) > 33 else 0.0,
            "low": _f(f[34]) if len(f) > 34 else 0.0,
            "volume": int(_f(f[6])) if len(f) > 6 else 0,
            "amount": _f(f[37]) * 10000 if len(f) > 37 and _f(f[37]) else 0.0,
            "t": int(time.time()),
        }
    return out


async def fetch_indices() -> list[dict]:
    """爬全部指数（新浪优先，腾讯兜底）。

    返回**已归一化**的指数快照列表。
    """
    codes = INDEX_CODES
    data: dict[str, dict] = {}
    try:
        data = await fetch_sina(codes)
        log.info("sina indices: %d/%d", len(data), len(codes))
    except Exception as e:  # noqa: BLE001
        log.warning("sina failed: %s", e)

    missing = [c for c in codes if c not in data or not data[c].get("p")]
    if missing:
        try:
            extra = await fetch_tencent(missing)
            for k, v in extra.items():
                if not data.get(k) or not data[k].get("p"):
                    data[k] = v
            log.info("tencent fallback: %d extra", len(extra))
        except Exception as e:  # noqa: BLE001
            log.warning("tencent failed: %s", e)

    out: list[dict] = []
    for code in codes:
        d = data.get(code)
        if not d or not d.get("p"):
            continue
        last = d["p"]
        prev = d.get("prev") or 0.0
        change = d.get("change")
        if change is None:
            change = round((last - prev) / prev * 100, 2) if prev else 0.0
        d_amt = d.get("change_amount")
        if d_amt is None:
            d_amt = round(last - prev, 4) if prev else 0.0
        # ⚠️ `d` = **小数位数**（契约字段，老后端恒为 2），不是涨跌额
        digits = d.get("d")
        if not (isinstance(digits, int) and 0 <= digits <= 6):
            digits = 2
        out.append(
            {
                "code": code,
                "front_code": FRONT_CODE.get(code, code),
                # ⚠️⚠️ **2026-11-28** —— **强制中文名**（不走上游返回的英文简写）
                "name": INDEX_CN_NAME.get(code) or d.get("name") or "",
                "mkt": d.get("mkt") or "CN",
                "p": last,
                "prev": prev,
                "change": change,
                "d": digits,
                "change_amount": d_amt,
                "open": d.get("open") or 0.0,
                "high": d.get("high") or 0.0,
                "low": d.get("low") or 0.0,
                "volume": d.get("volume") or 0,
                "amount": d.get("amount") or 0.0,
                "t": d.get("t") or int(time.time()),
            }
        )
    return out
