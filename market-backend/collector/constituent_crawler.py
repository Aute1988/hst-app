"""
指数成分股爬虫 —— **A 股指数**（2026-11-30 重写）。

## ⭐ 为什么重写（2026-11-30 P0）

### 旧实现（东财「板块」成分）的问题

| 问题 | 现象 |
|---|---|
| **数据源被墙** | `push2.eastmoney.com` / `push2delay.eastmoney.com` 在 DMIT 上**全部 502** ⇒ 爬不到 ⇒ 回落到老后端 |
| **超时 13.6s** | 爬虫先花 5~10s 试两个死域名 ⇒ 才回落 ⇒ **前端 15s 超时边缘** ⇒ 成分股整块空白 |
| **口径是错的** | `b:BK0611` 是**上证50**，不是上证指数；`b:BK0568` 是**深成500**，不是深证成指 ⇒ 「上证指数成分股」列出来的其实是别的指数的票 |

### 新实现（东财 datacenter）

- **数据源**：`datacenter-web.eastmoney.com/api/data/v1/get`
  （reportName=`RPT_INDEX_CONSTITUENT`）—— **实测在 DMIT 上 200 稳定**，
  与被墙的 `push2` 系（行情接口）**是两个不同的域名**。
- **口径正确**：按 `INDEX_CODE` + `INDCODE` 精确查**真指数**成分：
  `000001.SH`=上证指数 / `399001.SZ`=深证成指 / `399006.SZ`=创业板指 /
  `000688.SH`=科创50 / `000300.SH`=沪深300。
- **行情不外爬**：`p` / `c` 走**我们自己 Redis 的快照**（`md:q:{code}`）
  ⇒ 不再依赖任何 `push2` 域名 ⇒ 零外部依赖、毫秒级。
- **权重近似**：东财该表**不给权重** ⇒ 用「**成交额占比**」（`amount` 来自我们的快照）
  近似（东财板块接口原来用市值占比，语义等价）。

## ⚠️ TRADE_DATE 去重

该表是**成分变更流水**（每只票一条，含 `TRADE_DATE`）⇒ 同一只票会出现多条。
⇒ 按 `SECURITY_CODE` 取 **最新 `TRADE_DATE`** ⇒ 得到当前在册成分。
"""
from __future__ import annotations

import json
import logging

import httpx

log = logging.getLogger("constituent_crawler")

# ⚠️⚠️ **2026-11-30** —— 用 **datacenter** 域名，**不要**用 `push2` 系（被墙 502）。
DC_URL = "https://datacenter-web.eastmoney.com/api/data/v1/get"

_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

# --------------------------------------------------------------------------
# 前端指数码 ⇒ 东财 INDEX_CODE + INDCODE
# --------------------------------------------------------------------------
# ⚠️ **INDCODE 必须带交易所后缀** —— 只给 `INDEX_CODE=000001` 会命中
#    「中证商品价格」等**同名不同物**的指数（实测 pages=453 / count 数千）。
#    加了 `INDCODE=000001.SH` 才是**上证指数**（实测 INDEX_NAME=上证指数）。
EASTMONEY_INDEX_MAP: dict[str, tuple[str, str]] = {
    "SH": ("000001", "000001.SH"),       # 上证指数
    "SZ": ("399001", "399001.SZ"),       # 深证成指
    "CYB": ("399006", "399006.SZ"),      # 创业板指
    "KC50": ("000688", "000688.SH"),     # 科创50
    "HS300": ("000300", "000300.SH"),   # 沪深300
    "000300": ("000300", "000300.SH"),   # 沪深300（别名）
    "ZZ500": ("000905", "000905.SH"),   # 中证500
    "000016": ("000016", "000016.SH"),   # 上证50
}

# 老后端支持、但 datacenter 没有免费源的 ⇒ 走老后端
LEGACY_ONLY = {"HSTECH", "IXIC", "SPX"}

# 单页条数（datacenter 单页上限 500）
_PAGE_SIZE = 500
# 最多翻几页（防跑飞）
_MAX_PAGES = 12


def can_crawl(index_code: str) -> bool:
    """这个指数我们能不能自己爬？"""
    return index_code.upper() in EASTMONEY_INDEX_MAP


async def fetch_constituents(index_code: str, limit: int = 600) -> list[dict]:
    """爬某指数的成分股。

    返回：`[{ code(后端格式), name, p(最新价), c(涨跌额), w(权重) }]`

    ⚠️ `code` 用**后端格式**（`sh600519` / `sz000001`）=> 与前端
       `toFront()` 对齐。
    """
    key = index_code.upper()
    pair = EASTMONEY_INDEX_MAP.get(key)
    if not pair:
        return []
    idx_code, ind_code = pair

    rows = await _fetch_members(idx_code, ind_code, limit)
    if not rows:
        return []

    # ---- 行情：走**我们自己 Redis 的快照**（不外爬，零被墙风险）----
    quotes = await _quotes_from_redis([r["code"] for r in rows])

    # ---- 权重 = 成交额占比（近似）----
    total_amt = sum(q.get("amount", 0.0) for q in quotes.values())

    out: list[dict] = []
    for m in rows:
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


async def _fetch_members(
    idx_code: str,
    ind_code: str,
    limit: int,
) -> list[dict]:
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
                    # ⚠️⚠️ **双引号**（单引号 → InputMismatchException）
                    # ⚠️ **两个条件都要** —— 只给 INDEX_CODE 会命中同名不同物的指数
                    "filter": (
                        f'(INDEX_CODE="{idx_code}")(INDCODE="{ind_code}")'
                    ),
                    "source": "WEB",
                    "client": "WEB",
                }
                try:
                    r = await c.get(DC_URL, params=params)
                    data = r.json()
                except Exception as e:  # noqa: BLE001
                    log.warning("constituent page %d failed (%s): %s",
                                page, ind_code, e)
                    break
                result = data.get("result") or {}
                rows = result.get("data") or []
                if not rows:
                    break
                all_rows.extend(rows)
                page += 1
    except Exception as e:  # noqa: BLE001
        log.warning("eastmoney constituents failed (%s): %s", ind_code, e)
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
        back = _to_back_code(body, suf)
        if not back:
            continue
        out.append({
            "code": back,
            "name": str(it.get("SECURITY_NAME_ABBR") or "").strip(),
        })
    out.sort(key=lambda x: x["code"])
    return out[:limit]


def _to_back_code(body: str, suf: str) -> str:
    """6 位代码 + 交易所后缀 ⇒ 后端格式（`sh600519` / `sz000001` / `bj430047`）。"""
    if len(body) != 6 or not body.isdigit():
        return ""
    if suf == "SH":
        return f"sh{body}"
    if suf == "SZ":
        return f"sz{body}"
    if suf == "BJ":
        return f"bj{body}"
    # 没有后缀 ⇒ 按代码段猜
    if body.startswith(("60", "68", "51", "58", "56", "50", "11")):
        return f"sh{body}"
    if body.startswith(("00", "30", "15", "16", "18", "12")):
        return f"sz{body}"
    if body.startswith(("43", "83", "87", "88", "92")):
        return f"bj{body}"
    return f"sh{body}"


async def _quotes_from_redis(codes: list[str]) -> dict[str, dict]:
    """读**我们自己 Redis** 的快照（`md:q:{code}`）⇒ 不依赖任何外部行情域名。

    ⚠️ Redis key 被 LRU 驱逐时 ⇒ 读不到 ⇒ 该票 `p=0`（页面显示 `--`），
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
