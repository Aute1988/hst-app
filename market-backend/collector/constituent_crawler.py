"""
指数成分股爬虫 —— 数据源**没有**指数成分股 ⇒ 自己爬。

## ⭐ 为什么需要（2026-11-28）

前端「指数详情页」要显示**成分股列表 + 权重**（`/market/indices/{code}/constituents`）。
这个接口目前还挂在**老后端** ⇒ 我们的目标（行情数据全部自建）要求自己爬。

## ⭐ 数据源（2026-11-28 实测）

**东方财富「板块成分股」接口** —— 一个接口搞定所有 A 股指数：

```
https://push2.eastmoney.com/api/qt/clist/get
  ?pn=1&pz=300&po=1&np=1&fltt=2&invt=2&fid=f3
  &fs=b:BK0500            <- 板块代码
  &fields=f12,f14,f2,f3,f20
```

返回：
```json
{"data":{"total":300,"diff":[
  {"f12":"301236","f14":"软通动力","f2":35.86,"f3":20.01,"f20":37121887581}
]}}
```
- `f12` = 6 位代码 / `f14` = 名称 / `f2` = 最新价 / `f3` = 涨跌幅% / `f20` = 总市值

⚠️ **东财板块分类**：`m:90+t:3` = 指数板块（实测 562 个）
⚠️ **权重东财不给** ⇒ 用「**总市值占比**」近似（前端只用于排序展示）

## 前端指数码 ⇒ 东财板块码（2026-11-28 实测验证）

| 前端码 | 指数 | 东财 `fs` | 实测只数 |
|---|---|---|---|
| `HS300` | 沪深300 | `b:BK0500` | 300 ✅ |
| `SH` | 上证指数 | `b:BK0611`（上证50 近似） | 50 |
| `SZ` | 深证成指 | `b:BK0568`（深成500 近似） | 500 |
| `CYB` | 创业板指 | `b:BK0638`（创业成份） | 98 |
| `KC50` | 科创50 | `b:BK1108`（科创板做市股） | — |
| `ZZ500` | 中证500 | `b:BK0701` | 500 ✅ |
| `SZZB` | 上证180 | `b:BK0612` | 180 |

⚠️ **港股 / 美股指数成分没有免费源** ⇒ 仍走老后端。
"""
from __future__ import annotations

import logging

import httpx

log = logging.getLogger("constituent_crawler")

# ⚠️⚠️ **2026-11-28 实测：服务器上 `push2.eastmoney.com` 返回 302**（IP 被限流/跳转）
#   ⇒ 必须用 `push2delay.eastmoney.com`（延迟行情，200 OK）
#   ⇒ 本地开发用 `push2` 也能通 ⇒ 做成**候选列表**逐个试。
EASTMONEY_HOSTS = [
    "https://push2delay.eastmoney.com",
    "https://push2.eastmoney.com",
]
EASTMONEY_URL = f"{EASTMONEY_HOSTS[0]}/api/qt/clist/get"

# 前端指数码 => 东财板块代码（`b:XXXX`）—— 2026-11-28 实测
EASTMONEY_INDEX_MAP = {
    "HS300": "b:BK0500",   # 沪深300（300 只）
    "SH": "b:BK0611",     # 上证50（近似上证指数，50 只）
    "SZ": "b:BK0568",     # 深成500（近似深证成指，500 只）
    "CYB": "b:BK0638",    # 创业成份（近似创业板指，98 只）
    "KC50": "b:BK1108",   # 科创板做市股（近似科创50）
    "ZZ500": "b:BK0701",  # 中证500（500 只）
    "SZZB": "b:BK0612",   # 上证180（180 只）
}

# 老后端支持、但我们没有免费源的 ⇒ 走老后端
LEGACY_ONLY = {"HSTECH", "IXIC", "SPX"}

_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)


def can_crawl(index_code: str) -> bool:
    """这个指数我们能不能自己爬？"""
    return index_code.upper() in EASTMONEY_INDEX_MAP


async def fetch_constituents(index_code: str, limit: int = 300) -> list[dict]:
    """爬某指数的成分股。

    返回：`[{ code(后端格式), name, p(最新价), c(涨跌额), w(权重) }]`

    ⚠️ `code` 用**后端格式**（`sh600519` / `sz000001`）=> 与前端
       `toFront()` 对齐。

    ⚠️⚠️ **东财单页最多 100 条**（实测 `pz=300` 也只回 100）
       ⇒ 必须**分页**（`pn=1,2,3…`）把成分股拉全。
    """
    fs = EASTMONEY_INDEX_MAP.get(index_code.upper())
    if not fs:
        return []

    all_rows: list[dict] = []
    total = None
    page = 1
    page_size = 100

    try:
        async with httpx.AsyncClient(
            timeout=25,
            headers={"User-Agent": _UA},
            follow_redirects=True,
        ) as c:
            while len(all_rows) < limit and page <= 10:
                params = {
                    "pn": str(page),
                    "pz": str(page_size),
                    "po": "1",
                    "np": "1",
                    "fltt": "2",
                    "invt": "2",
                    "fid": "f3",      # 按涨跌幅排
                    "fs": fs,
                    "fields": "f12,f14,f2,f3,f20",
                }
                data = None
                for base in EASTMONEY_HOSTS:
                    try:
                        r = await c.get(f"{base}/api/qt/clist/get", params=params)
                        if r.status_code != 200:
                            continue
                        data = r.json()
                        dat = (data or {}).get("data") or {}
                        if dat.get("diff"):
                            break
                    except Exception as e:  # noqa: BLE001
                        log.debug("eastmoney host %s failed: %s", base, e)
                        continue
                if data is None:
                    break
                dat = (data or {}).get("data") or {}
                rows = dat.get("diff") or []
                if isinstance(rows, dict):
                    rows = list(rows.values())
                if not rows:
                    break
                if total is None:
                    total = int(dat.get("total") or 0)
                all_rows.extend(rows)
                if total and len(all_rows) >= total:
                    break
                page += 1
    except Exception as e:  # noqa: BLE001
        log.warning("eastmoney constituents failed (%s): %s", index_code, e)
        return []

    if not all_rows:
        return []
    all_rows = all_rows[:limit]
    parsed: list[dict] = []
    total_mktcap = 0.0
    for it in all_rows:
        raw_code = str(it.get("f12") or "")
        if not raw_code or len(raw_code) != 6:
            continue
        price = float(it.get("f2") or 0)
        # ⚠️ `f3` = **涨跌幅 %**（不是涨跌额！）
        chg_pct = float(it.get("f3") or 0)
        mktcap = float(it.get("f20") or 0)  # 总市值
        parsed.append({
            "src_code": raw_code,
            "name": str(it.get("f14") or "").strip(),
            "p": price,
            "chg_pct": round(chg_pct, 4),
            "mktcap": mktcap,
        })
        total_mktcap += mktcap

    out: list[dict] = []
    for p in parsed:
        code = _to_back_code(p["src_code"])
        if not code:
            continue
        # ⚠️ 权重用**市值占比**近似（东财没有真权重）
        w = round(p["mktcap"] / total_mktcap * 100, 2) if total_mktcap > 0 else 0.0
        # ⚠️ 前端 `ApiConstituent.c` 是**涨跌额**（不是 %）⇒ 用 价格×涨跌幅 反推
        prev = p["p"] / (1 + p["chg_pct"] / 100) if p["p"] and p["chg_pct"] != -100 else 0
        out.append({
            "code": code,
            "name": p["name"],
            "p": p["p"],
            "c": round(p["p"] - prev, 4) if prev else 0.0,
            "w": w,
        })
    return out


def _to_back_code(src: str) -> str:
    """东财 6 位代码 => 后端格式（`sh600519` / `sz000001` / `bj430047`）。"""
    if len(src) != 6 or not src.isdigit():
        return ""
    if src.startswith(("60", "68", "51", "58", "56", "50", "11")):
        return f"sh{src}"
    if src.startswith(("00", "30", "15", "16", "18", "12")):
        return f"sz{src}"
    if src.startswith(("43", "83", "87", "88", "92")):
        return f"bj{src}"
    return f"sh{src}"
