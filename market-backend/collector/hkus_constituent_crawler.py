"""
指数成分股爬虫 —— 港股 / 美股指数成分。

## ⭐⭐ 数据源（2026-11-28 实测，最优解）

### 1) 成分股名单 —— 东方财富 datacenter `RPT_INDEX_CONSTITUENT`

```
https://datacenter-web.eastmoney.com/api/data/v1/get
  ?reportName=RPT_INDEX_CONSTITUENT&columns=ALL
  &pageNumber=1&pageSize=200
  &filter=(INDEX_CODE="HSTECH")       # ⚠️ 双引号！单引号会报 InputMismatchException
  &source=WEB&client=WEB
```

### 2) 实时行情 —— 东方财富 `ulist.np`（**批量**）

```
https://push2delay.eastmoney.com/api/qt/ulist.np/get
  ?secids=116.00700,105.AAPL,106.TWLO&fltt=2&invt=2
  &fields=f12,f13,f14,f2,f3,f18,f20
```
- `f2` = 最新价 / `f3` = 涨跌幅% / `f18` = 昨收 / `f20` = **总市值**

⚠️ **secid 的市场码**（实测）：
| 市场 | secid 市场码 |
|---|---|
| 港股 | **116**（`116.00700` ⇒ 腾讯控股 ✅） |
| 美股 | **105**(Nasdaq) / **106**(NYSE) / **107**(AMEX) |

⚠️ `RPT_INDEX_CONSTITUENT` 里的 `MARKET` 字段是「**指数**市场」不是「股票市场」
   ⇒ **不能**用它拼 secid。

### 实测可用的指数（2026-11-28）

| `INDEX_CODE` | 指数 | 实测只数 |
|---|---|---|
| `SPX` | 标普500 | **503** |
| `HSTECH` | 恒生科技 | **30** |
| `NDX100` | 纳斯达克100 | **101** |
| `HSI` | 恒生指数 | **95** |
| `HSCEI` | 恒生国企 | **50** |
| `DJIA` | 道琼斯工业 | **30** |

### ⚠️ 权重

不给权重 ⇒ 用「**总市值占比**」近似（`f20`）。
"""
from __future__ import annotations

import logging

import httpx

log = logging.getLogger("hkus_constituent_crawler")

DC_URL = "https://datacenter-web.eastmoney.com/api/data/v1/get"
PUSH_URL = "https://push2delay.eastmoney.com/api/qt"

_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)

# 前端指数码 ⇒ 东财 INDEX_CODE
EASTMONEY_INDEX_MAP = {
    "HSTECH": "HSTECH",       # 恒生科技
    "IXIC": "NDX100",         # 纳斯达克100
    "SPX": "SPX",            # 标普500
    "HSI": "HSI",            # 恒生指数
    "HSCEI": "HSCEI",        # 恒生国企
    "DJI": "DJIA",           # 道琼斯工业
}

# 美股后缀 ⇒ secid 市场码
_US_SUFFIX_MARKET = {
    "O": "105",   # NASDAQ
    "N": "106",   # NYSE
    "A": "107",   # AMEX
    "P": "106",
    "Z": "107",
    "Q": "106",
}

# 单次批量行情的条数上限
_BATCH = 60


def can_crawl(index_code: str) -> bool:
    """这个指数我们能不能自己爬？"""
    return index_code.upper() in EASTMONEY_INDEX_MAP


async def fetch_constituents(index_code: str, limit: int = 600) -> list[dict]:
    """爬港股 / 美股指数成分股。

    返回：`[{ code(后端格式), name, p(最新价), c(涨跌额), w(权重) }]`

    ⚠️ `code` 用**后端格式**（`hk00700` / `gb_aapl`）=> 与前端
       `toFront()` 对齐。
    """
    idx = EASTMONEY_INDEX_MAP.get(index_code.upper())
    if not idx:
        return []

    members = await _fetch_members(idx, limit)
    if not members:
        return []

    # ---- 批量拉实时行情 ----
    quotes = await _fetch_quotes([m["secid"] for m in members])

    # ---- 权重 = 总市值占比 ----
    total_cap = sum(q.get("mktcap", 0.0) for q in quotes.values())

    out: list[dict] = []
    for m in members:
        q = quotes.get(m["secid"]) or {}
        cap = float(q.get("mktcap") or 0)
        w = round(cap / total_cap * 100, 3) if total_cap > 0 else 0.0
        out.append({
            "code": m["code"],
            "name": q.get("name") or m["name"],
            "p": float(q.get("price") or 0),
            "c": float(q.get("chg") or 0),
            "w": w,
        })
    return out


async def _fetch_members(idx_code: str, limit: int) -> list[dict]:
    """拉成分股名单（分页）。"""
    all_rows: list[dict] = []
    page = 1
    page_size = 200

    try:
        async with httpx.AsyncClient(
            timeout=30,
            headers={"User-Agent": _UA},
            follow_redirects=True,
        ) as c:
            while len(all_rows) < limit and page <= 10:
                params = {
                    "reportName": "RPT_INDEX_CONSTITUENT",
                    "columns": "ALL",
                    "pageNumber": str(page),
                    "pageSize": str(page_size),
                    # ⚠️⚠️ **必须用双引号**（单引号 → InputMismatchException）
                    "filter": f'(INDEX_CODE="{idx_code}")',
                    "source": "WEB",
                    "client": "WEB",
                }
                try:
                    r = await c.get(DC_URL, params=params)
                    data = r.json()
                except Exception as e:  # noqa: BLE001
                    log.warning("constituent page %d failed (%s): %s",
                                page, idx_code, e)
                    break
                if not data.get("success"):
                    # ⚠️ 东财分页到最后一页会返回「返回数据为空」⇒ 正常结束，不是错误
                    msg = str(data.get("message") or "")
                    if "为空" not in msg:
                        log.warning("constituent query failed (%s): %s",
                                    idx_code, msg[:120])
                    break
                rows = ((data.get("result") or {}).get("data")) or []
                if not rows:
                    break
                all_rows.extend(rows)
                page += 1
    except Exception as e:  # noqa: BLE001
        log.warning("eastmoney constituents failed (%s): %s", idx_code, e)
        return []

    # ---- 去重 + 转成 secid / 后端码 ----
    seen: set[str] = set()
    out: list[dict] = []
    for it in all_rows:
        secucode = str(it.get("SECUCODE") or "")
        if not secucode or "." not in secucode or secucode in seen:
            continue
        seen.add(secucode)
        body, _, mkt = secucode.rpartition(".")
        mkt = mkt.upper()
        if mkt == "HK":
            secid = f"116.{body.zfill(5)}"
            code = f"hk{body.zfill(5)}"
        elif mkt in _US_SUFFIX_MARKET:
            secid = f"{_US_SUFFIX_MARKET[mkt]}.{body}"
            code = f"gb_{body.lower()}"
        else:
            continue
        out.append({
            "secid": secid,
            "code": code,
            "name": str(it.get("SECURITY_NAME_ABBR") or "").strip(),
        })
    return out[:limit]


async def _fetch_quotes(secids: list[str]) -> dict[str, dict]:
    """批量拉行情 ⇒ `{secid: {price, chg, mktcap, name}}`"""
    out: dict[str, dict] = {}
    if not secids:
        return out

    try:
        async with httpx.AsyncClient(
            timeout=30,
            headers={"User-Agent": _UA},
            follow_redirects=True,
        ) as c:
            for i in range(0, len(secids), _BATCH):
                chunk = secids[i:i + _BATCH]
                params = {
                    "secids": ",".join(chunk),
                    "fltt": "2",
                    "invt": "2",
                    "fields": "f12,f13,f14,f2,f3,f18,f20",
                }
                try:
                    r = await c.get(f"{PUSH_URL}/ulist.np/get", params=params)
                    data = r.json()
                except Exception as e:  # noqa: BLE001
                    log.warning("quote batch failed: %s", e)
                    continue
                rows = ((data.get("data") or {}).get("diff")) or []
                for x in rows:
                    code = str(x.get("f12") or "")
                    mkt = str(x.get("f13") or "")
                    if not code:
                        continue
                    secid = f"{mkt}.{code}"
                    out[secid] = {
                        "price": float(x.get("f2") or 0),
                        "chg": float(x.get("f3") or 0),
                        "prev": float(x.get("f18") or 0),
                        "mktcap": float(x.get("f20") or 0),
                        "name": str(x.get("f14") or "").strip(),
                    }
    except Exception as e:  # noqa: BLE001
        log.warning("eastmoney quotes failed: %s", e)

    return out
