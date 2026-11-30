"""
指数成分股爬虫 —— **港股 / 美股指数**（2026-11-30 重写行情部分）。

## ⭐ 为什么改（2026-11-30 P0）

### 旧实现的两个问题

| 问题 | 现象 |
|---|---|
| **行情域名被墙** | 拉行情用 `push2delay.eastmoney.com/api/qt/ulist.np/get` ⇒ DMIT 上 **502** ⇒ 全部 `p=0` |
| **权重依赖市值** | 权重 = 市值占比，需要 `f20`（市值）⇒ 也来自被墙的 `push2` |

### 新实现

- **名单**：仍走 `datacenter-web.eastmoney.com`（**实测 200 稳定**）
  —— 这本来就是能通的域名，之前能用的部分保留。
- **行情**：改走**我们自己 Redis 的快照**（`md:q:{code}`）
  ⇒ **不再依赖任何 `push2` 域名** ⇒ 港美股成分股也有真实价格。
- **权重**：用「**成交额占比**」近似（`amount` 来自我们的快照）
  ⇒ 语义与原来的「市值占比」等价（都是规模占比），但不需要外部市值字段。

## ⚠️ 名单去重

`RPT_INDEX_CONSTITUENT` 是**成分变更流水** ⇒ 同一只票多条记录
⇒ 按 `SECURITY_CODE` 取**最新 `TRADE_DATE`**。
"""
from __future__ import annotations

import json
import logging

import httpx

log = logging.getLogger("hkus_constituent_crawler")

# ⚠️⚠️ **2026-11-30** —— 用 **datacenter** 域名（`push2` 系在 DMIT 上 502）。
DC_URL = "https://datacenter-web.eastmoney.com/api/data/v1/get"

_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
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

# 单页条数（datacenter 单页上限 500）
_PAGE_SIZE = 500
# 最多翻几页
_MAX_PAGES = 12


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

    # ---- 行情：走**我们自己 Redis 的快照**（不外爬）----
    quotes = await _quotes_from_redis([m["code"] for m in members])

    # ---- 权重 = 成交额占比（近似）----
    total_amt = sum(q.get("amount", 0.0) for q in quotes.values())

    out: list[dict] = []
    for m in members:
        q = quotes.get(m["code"]) or {}
        amt = float(q.get("amount") or 0)
        w = round(amt / total_amt * 100, 3) if total_amt > 0 else 0.0
        out.append({
            "code": m["code"],
            "name": q.get("name") or m["name"],
            "p": float(q.get("p") or 0),
            "c": float(q.get("change_amount") or 0),
            "w": w,
        })
    return out


async def _fetch_members(idx_code: str, limit: int) -> list[dict]:
    """拉成分股名单（分页 + 按最新 TRADE_DATE 去重）。"""
    all_rows: list[dict] = []
    page = 1

    try:
        async with httpx.AsyncClient(
            timeout=20,
            headers={"User-Agent": _UA},
            follow_redirects=True,
        ) as c:
            while page <= _MAX_PAGES and len(all_rows) < limit:
                params = {
                    "reportName": "RPT_INDEX_CONSTITUENT",
                    "columns": "SECUCODE,SECURITY_CODE,SECURITY_NAME_ABBR,TRADE_DATE",
                    "pageNumber": str(page),
                    "pageSize": str(_PAGE_SIZE),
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
                result = data.get("result") or {}
                rows = result.get("data") or []
                if not rows:
                    break
                all_rows.extend(rows)
                page += 1
    except Exception as e:  # noqa: BLE001
        log.warning("eastmoney constituents failed (%s): %s", idx_code, e)
        return []

    if not all_rows:
        return []

    # ---- 去重：同一 `SECURITY_CODE` 取**最新 TRADE_DATE** ----
    latest: dict[str, dict] = {}
    for it in all_rows:
        code = str(it.get("SECURITY_CODE") or "").strip()
        if not code:
            continue
        d = str(it.get("TRADE_DATE") or "")
        cur = latest.get(code)
        if cur is None or d > str(cur.get("TRADE_DATE") or ""):
            latest[code] = it

    out: list[dict] = []
    for code, it in latest.items():
        secucode = str(it.get("SECUCODE") or "")
        body, _, suf = secucode.rpartition(".")
        if not body:
            body = code
            suf = ""
        suf = suf.upper()
        if suf == "HK":
            back = f"hk{body.zfill(5)}"
        elif suf in ("O", "N", "A", "P", "Z", "Q"):
            back = f"gb_{body.lower()}"
        else:
            continue
        out.append({
            "code": back,
            "name": str(it.get("SECURITY_NAME_ABBR") or "").strip(),
        })
    out.sort(key=lambda x: x["code"])
    return out[:limit]


async def _quotes_from_redis(codes: list[str]) -> dict[str, dict]:
    """读**我们自己 Redis** 的快照（`md:q:{code}`）⇒ 不依赖任何外部行情域名。

    ⚠️ Redis key 被 LRU 驱逐 ⇒ 读不到 ⇒ 该票 `p=0`（页面显示 `--`），
       但**不会**让整个请求失败。
    """
    if not codes:
        return {}
    try:
        from collector import writer

        r = await writer.redis_client.get()
        vals = await r.mget([f"md:q:{c}" for c in codes])
    except Exception as e:  # noqa: BLE001
        log.warning("redis quote read failed (%d codes): %s", len(codes), e)
        return {}

    out: dict[str, dict] = {}
    for code, raw in zip(codes, vals):
        if not raw:
            continue
        try:
            obj = json.loads(raw)
        except (json.JSONDecodeError, TypeError):
            continue
        out[code] = obj
    return out
