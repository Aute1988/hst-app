"""
美股盘前 / 盘后行情爬虫。

## ⭐ 数据源（2026-11-28 实测）

### Yahoo Finance —— **必须先取 crumb**

```
1) GET https://fc.yahoo.com              → 拿 cookie（A3）
2) GET https://query1.finance.yahoo.com/v1/test/getcrumb → crumb
3) GET https://query1.finance.yahoo.com/v7/finance/quote
       ?symbols=AAPL,TSLA,MSFT&crumb=<crumb>
```

**v7 quote 字段**（实测）：
- `postMarketPrice` `postMarketChange` `postMarketChangePercent` `postMarketTime`
- `regularMarketPrice` `regularMarketPreviousClose` `regularMarketChangePercent`
- `marketState` = `PRE` / `REGULAR` / `POST` / `CLOSED`

⚠️ **盘前价在 v7 里没有**，要用 **v10 quoteSummary**：
```
GET https://query1.finance.yahoo.com/v10/finance/quoteSummary/AAPL
    ?modules=prePostMarketPrice&crumb=<crumb>
```
⇒ `price.preMarketPrice.raw` / `price.preMarketChange.raw` /
   `price.preMarketChangePercent.raw`

⚠️ 盘前时段外 `preMarketPrice` 是 **空对象 `{}`** ⇒ 判定为「无盘前」。

## ⚠️ 批量策略

`v7/finance/quote` 支持**一次多只**（`symbols=A,B,C`），实测 4 只正常。
⇒ 每批 50 只，200 只只要 4 次请求。

## ⚠️ crumb 会过期

⇒ 缓存 crumb 30 分钟；遇 401 自动重新取。
"""
from __future__ import annotations

import logging
import time

import httpx

log = logging.getLogger("prepost_crawler")

_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)

_CRUMB: str = ""
_CRUMB_AT: float = 0.0
_CRUMB_TTL = 1800  # 30 分钟

_BATCH = 50


async def _get_crumb(c: httpx.AsyncClient) -> str:
    """取 Yahoo crumb（带缓存）。"""
    global _CRUMB, _CRUMB_AT
    now = time.time()
    if _CRUMB and now - _CRUMB_AT < _CRUMB_TTL:
        return _CRUMB
    try:
        await c.get("https://fc.yahoo.com", timeout=15)
        r = await c.get(
            "https://query1.finance.yahoo.com/v1/test/getcrumb", timeout=20
        )
        crumb = r.text.strip()
        if crumb and len(crumb) < 40 and "{" not in crumb:
            _CRUMB = crumb
            _CRUMB_AT = now
            return crumb
    except Exception as e:  # noqa: BLE001
        log.warning("yahoo crumb failed: %s", e)
    return ""


async def fetch_prepost(
    symbols: list[str],
    session: str = "post",
) -> list[dict]:
    """爬美股盘前 / 盘后行情。

    @param symbols 美股代码（**大写**纯代码，如 `AAPL`）
    @param session `pre`（盘前）/ `post`（盘后）

    返回：`[{ code, name, prePrice, prePct, closePrice }]`

    ⚠️ 前端口径（`ApiPrePost`）：
       `prePrice` = 盘前/盘后价
       `prePct`   = 相对**昨收**的涨跌幅 %
       `closePrice` = 昨收
    """
    if not symbols:
        return []

    out: list[dict] = []
    async with httpx.AsyncClient(
        timeout=30,
        headers={"User-Agent": _UA},
        follow_redirects=True,
    ) as c:
        crumb = await _get_crumb(c)
        if not crumb:
            log.warning("no yahoo crumb ⇒ prepost unavailable")
            return []

        for i in range(0, len(symbols), _BATCH):
            chunk = symbols[i:i + _BATCH]
            try:
                r = await c.get(
                    "https://query1.finance.yahoo.com/v7/finance/quote",
                    params={"symbols": ",".join(chunk), "crumb": crumb},
                )
                if r.status_code == 401:
                    # crumb 过期 ⇒ 重取一次
                    global _CRUMB, _CRUMB_AT
                    _CRUMB = ""
                    crumb = await _get_crumb(c)
                    if not crumb:
                        break
                    r = await c.get(
                        "https://query1.finance.yahoo.com/v7/finance/quote",
                        params={"symbols": ",".join(chunk), "crumb": crumb},
                    )
                if r.status_code != 200:
                    log.warning("yahoo quote batch %d: HTTP %s", i, r.status_code)
                    continue
                data = r.json()
            except Exception as e:  # noqa: BLE001
                log.warning("yahoo quote batch %d failed: %s", i, e)
                continue

            for q in ((data.get("quoteResponse") or {}).get("result") or []):
                sym = str(q.get("symbol") or "")
                if not sym:
                    continue
                close = float(q.get("regularMarketPreviousClose") or 0)
                if session == "post":
                    price = float(q.get("postMarketPrice") or 0)
                    pct = float(q.get("postMarketChangePercent") or 0)
                else:
                    price = 0.0
                    pct = 0.0
                    pre = await _fetch_pre_price(c, sym, crumb)
                    if pre:
                        price = pre.get("price", 0.0)
                        pct = pre.get("pct", 0.0)
                if price <= 0:
                    continue
                out.append({
                    "code": sym,
                    "name": str(q.get("shortName") or q.get("longName") or sym),
                    "prePrice": price,
                    "prePct": round(pct, 2),
                    "closePrice": close,
                })
    return out


async def _fetch_pre_price(
    c: httpx.AsyncClient, symbol: str, crumb: str
) -> dict:
    """取单只股票的**盘前**价（v10 quoteSummary）。"""
    try:
        r = await c.get(
            f"https://query1.finance.yahoo.com/v10/finance/quoteSummary/{symbol}",
            params={"modules": "prePostMarketPrice", "crumb": crumb},
        )
        if r.status_code != 200:
            return {}
        res = ((r.json().get("quoteSummary") or {}).get("result") or [])
        if not res:
            return {}
        price = (res[0].get("price") or {})
        pre = price.get("preMarketPrice") or {}
        if not isinstance(pre, dict) or "raw" not in pre:
            # ⚠️ 非盘前时段 ⇒ `{}`
            return {}
        p = float(pre.get("raw") or 0)
        if p <= 0:
            return {}
        pct = ((price.get("preMarketChangePercent") or {}).get("raw"))
        if pct is None:
            chg = (price.get("preMarketChange") or {}).get("raw")
            prev = float(price.get("regularMarketPreviousClose") or 0)
            pct = (chg / prev * 100) if (chg is not None and prev) else 0.0
        return {"price": p, "pct": float(pct)}
    except Exception as e:  # noqa: BLE001
        log.debug("pre price failed (%s): %s", symbol, e)
        return {}
