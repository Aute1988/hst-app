"""
其他行情数据爬虫 —— 大宗交易。

## ⭐ 2026-11-28 实测可用源

### 大宗交易（`/market/block-trades`）

**东方财富 datacenter**：
```
https://datacenter-web.eastmoney.com/api/data/v1/get
  ?reportName=RPT_DATA_BLOCKTRADE&columns=ALL
  &pageNumber=1&pageSize=50
  &sortColumns=TRADE_DATE&sortTypes=-1&source=WEB&client=WEB
```
返回字段（实测）：
`SECURITY_CODE` `SECURITY_NAME_ABBR` `TRADE_DATE`
`DEAL_PRICE` `DEAL_AMT` `PREMIUM_RATIO` `BUYER_NAME` `SELLER_NAME`

⚠️ 服务器上必须用 `datacenter-web.eastmoney.com`（**实测 200 OK**）。

### 盘前盘后（`/market/pre-post`）

⚠️ **实测结论：没有稳定的免费爬虫源**
- 新浪 `hq.sinajs.cn/list=gb_aapl` 只有**盘后**价（字段 26/27），盘前缺失
- 东财美股列表 `m:105,m:106,m:107` 的 `f2`/`f3` 是**常规交易**价，不含 pre/post

⇒ **盘前盘后保留走老后端**。
"""
from __future__ import annotations

import datetime as _dt
import logging

import httpx

log = logging.getLogger("misc_crawler")

_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)

_BLOCK_URL = "https://datacenter-web.eastmoney.com/api/data/v1/get"


async def fetch_block_trades(
    market: str = "CN",
    page: int = 1,
    page_size: int = 50,
) -> list[dict]:
    """爬大宗交易（⚠️ 目前只有 A 股源）。

    返回：`[{ code, name, buyer, price, premium, amount, time }]`
    """
    if market.upper() not in ("CN", ""):
        return []

    params = {
        "reportName": "RPT_DATA_BLOCKTRADE",
        "columns": "ALL",
        "pageNumber": str(max(1, page)),
        "pageSize": str(min(page_size, 200)),
        "sortColumns": "TRADE_DATE",
        "sortTypes": "-1",
        "source": "WEB",
        "client": "WEB",
    }
    try:
        async with httpx.AsyncClient(
            timeout=25, headers={"User-Agent": _UA}, follow_redirects=True
        ) as c:
            r = await c.get(_BLOCK_URL, params=params)
            data = r.json()
    except Exception as e:  # noqa: BLE001
        log.warning("block trades crawl failed: %s", e)
        return []

    rows = ((data or {}).get("result") or {}).get("data") or []
    out: list[dict] = []
    for it in rows:
        code6 = str(it.get("SECURITY_CODE") or "")
        if not code6:
            continue
        trade_date = str(it.get("TRADE_DATE") or "")
        # "2026-11-27 00:00:00" => timestamp(ms)
        ts = 0
        if len(trade_date) >= 10:
            try:
                ts = int(_dt.datetime.strptime(
                    trade_date[:10], "%Y-%m-%d"
                ).timestamp() * 1000)
            except Exception:  # noqa: BLE001
                ts = 0
        out.append({
            "code": _to_back_code(code6),
            "name": str(it.get("SECURITY_NAME_ABBR") or "").strip(),
            "buyer": str(it.get("BUYER_NAME") or "").strip(),
            "seller": str(it.get("SELLER_NAME") or "").strip(),
            "price": float(it.get("DEAL_PRICE") or 0),
            # ⚠️ 东财 `PREMIUM_RATIO` 是**小数**（-0.18 = 折价 18%）
            #    ⇒ 前端展示的是**百分比**（`pr` 列）⇒ ×100
            "premium": round(float(it.get("PREMIUM_RATIO") or 0) * 100, 2),
            "amount": float(it.get("DEAL_AMT") or 0),
            "vol": float(it.get("DEAL_VOLUME") or 0),
            "time": ts,
        })
    return out


def _to_back_code(src: str) -> str:
    """6 位代码 => 后端格式（`sh600519` / `sz000001` / `bj430047`）。"""
    if len(src) != 6 or not src.isdigit():
        return src
    if src.startswith(("60", "68", "51", "58", "56", "50", "11")):
        return f"sh{src}"
    if src.startswith(("00", "30", "15", "16", "18", "12")):
        return f"sz{src}"
    if src.startswith(("43", "83", "87", "88", "92")):
        return f"bj{src}"
    return f"sh{src}"
