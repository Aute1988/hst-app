"""
腾讯行情采集器 —— **免费、无需 key、无限速**（实测 2026-11-28）。

## 为什么用腾讯

用户要求（2026-11-28）：
> 「做自有源，落库，我们自己做爬虫。慢慢爬都没事，尽量不用东财，因为会 IP 限制，用腾讯吧。」

⇒ 全部走 **`qt.gtimg.cn`**（腾讯行情接口）：
- ✅ **免费、无需 API key**
- ✅ **不限流**（不像东财会按 IP 封）
- ✅ **一次请求可拿 60+ 字段**（五档 / 换手率 / 市值 / 均价 / 外盘内盘 / 股本 …）

## 数据源对比

| 能力 | tickflow（现有） | 腾讯（本模块） |
|---|---|---|
| 五档盘口 | ✅ WS 订阅（但只有订阅中的票有） | ✅ **REST 直接拿**（按需爬） |
| 换手率 | ✅ `turnover_rate` | ✅ 字段 38 |
| 总市值 / 流通市值 | ❌ 无 | ✅ 字段 44 / 45（亿元） |
| 总股本 / 流通股本 | ✅ `/v1/instruments` | ✅ 字段 72 / 73 |
| 均价 | ⚠️ **单位错 100 倍** | ✅ 字段 51（正确） |
| **主动买入 / 主动卖出** | ❌ 无 | ✅ **字段 7 / 8（外盘 / 内盘）** |

## 腾讯字段索引（A 股，实测 `sh600519`）

```
 0  未知(1)
 1  名称
 2  代码
 3  现价
 4  昨收
 5  今开
 6  成交量（手）        7  外盘（主动买入, 手）★  8  内盘（主动卖出, 手）★
 9-18  买一~买五（价, 量交替）
19-28  卖一~卖五（价, 量交替）
30  时间戳
31  涨跌额               32  涨跌幅%
33  最高                  34  最低
36  成交量（手）          37  成交额（万元）
38  换手率%               39  市盈率(TTM)
43  振幅%                 44  流通市值（亿）  45  总市值（亿）★
51  均价                   52  市盈率(动)      53  市盈率(静)
72  总股本                73  流通股本
```

⚠️⚠️ **2026-11-28 更正** —— 实测交叉验证后，上面 72 / 73 的语义**是反的**：
**72 = 流通股本**、**73 = 总股本**（见 `_parse_cn()` 里的取证表）。

⚠️ **港股 / 美股字段布局不同**（腾讯对港美返回 `~` 数量更少、位置不同）：
- 港股 `hk00700`：字段 44/45 = 流通市值/总市值（**亿元**），字段 69/70 = 总股本/流通股本
- 美股 `usAAPL`：字段 44/45 = 流通市值/总市值（**百万美元**），字段 55/56 = 总股本/流通股本
⇒ 见下方 `_parse_hk()` / `_parse_us()`，**各市场独立解析**。

## 落库

采集结果写入 Redis：
- `md:tx:{code}` → 完整快照（含市值 / 股本 / 主动买卖 / 五档），TTL 300s
- `md:sh:{code}` → 股本信息（`total_shares` / `float_shares`），TTL 86400s
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import time
import urllib.request
from typing import Any

# ⚠️ **Redis 客户端** —— api 容器用 `redis.asyncio`（见 `collector/writer.py`）
#   （老代码用的 `aioredis` 已废弃，且 api 镜像的 requirements 里没有它）
try:
    import redis.asyncio as aioredis
except ImportError:  # pragma: no cover
    aioredis = None  # type: ignore[assignment]

log = logging.getLogger("tx")

# ⚠️ **必须写 Referer** —— 腾讯会 403（实测：无 Referer 403，带 Referer 200）
_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    ),
    "Referer": "https://gu.qq.com/",
    "Accept": "*/*",
}

QUOTE_URL = "https://qt.gtimg.cn/q={codes}"

# ⚠️ **单次请求标的数上限** —— 实测 60 个稳定，200 个也 OK，超过会截断
BATCH_SIZE = 60

# 单标的请求间隔（秒）—— **慢一点没关系，别被封**（用户明确要求）
REQ_INTERVAL = 0.12

# 内存缓存：code -> (ts, parsed)
_cache: dict[str, tuple[float, dict]] = {}
_CACHE_TTL = 60.0

_redis: aioredis.Redis | None = None


def set_redis(r: aioredis.Redis) -> None:
    global _redis
    _redis = r


# --------------------------------------------------------------------------
# HTTP
# --------------------------------------------------------------------------

def _fetch_sync(codes: list[str], timeout: float = 15.0) -> dict[str, list[str]]:
    """拉取腾讯行情（同步）。

    返回 `{后端代码: 字段数组}`。
    """
    if not codes:
        return {}
    url = QUOTE_URL.format(codes=",".join(codes))
    req = urllib.request.Request(url, headers=_HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("gbk", "replace")

    out: dict[str, list[str]] = {}
    # 每行格式：`v_sh600519="1~贵州茅台~600519~...";`
    for line in raw.split(";"):
        line = line.strip()
        if not line.startswith("v_"):
            continue
        try:
            key, _, body = line.partition("=")
            body = body.strip().strip('"')
            if not body:
                continue
            src = key[2:].strip()          # `sh600519`
            out[src] = body.split("~")
        except Exception:  # noqa: BLE001
            continue
    return out


def _num(fields: list[str], idx: int, default: float = 0.0) -> float:
    """取字段并转 float（空串 / 非数 ⇒ default）。"""
    if idx < 0 or idx >= len(fields):
        return default
    try:
        v = fields[idx].strip()
        if not v or v in ("-", "--"):
            return default
        return float(v)
    except (TypeError, ValueError):
        return default


def _int(fields: list[str], idx: int, default: int = 0) -> int:
    return int(_num(fields, idx, float(default)))


# --------------------------------------------------------------------------
# 解析 —— 各市场字段布局不同
# --------------------------------------------------------------------------

def _parse_cn(f: list[str], code: str) -> dict[str, Any]:
    """A 股解析。"""
    bids: list[dict] = []
    asks: list[dict] = []
    for i in range(5):
        bp = _num(f, 9 + i * 2)
        bv = _num(f, 10 + i * 2)
        ap = _num(f, 19 + i * 2)
        av = _num(f, 20 + i * 2)
        if bp > 0:
            bids.append({"level": i + 1, "price": bp, "volume": bv})
        if ap > 0:
            asks.append({"level": i + 1, "price": ap, "volume": av})

    volume_hand = _num(f, 6)
    outer = _num(f, 7)     # 外盘 = 主动买入
    inner = _num(f, 8)     # 内盘 = 主动卖出
    # ⚠️⚠️ **2026-11-28 修正** —— 腾讯 A 股字段 72 / 73 的语义：
    #   **72 = 流通股本**、**73 = 总股本**（与直觉相反！）
    #
    # 实测交叉验证（用「市值 ÷ 现价 = 股本」反推）：
    #   `sz300750`：流通市值 9198.25 亿 ÷ 215.89 = **4260618834** ⇒ = 字段 72 ✅
    #              总市值 9989.77 亿 ÷ 215.89 = **4627249988** ⇒ = 字段 73 ✅
    #   `sh688981`：流通市值 2689.20 亿 ÷ 134.42 = **2000595150** ⇒ = 字段 72 ✅
    #              总市值 11509.63 亿 ÷ 134.42 = **8562438625** ⇒ = 字段 73 ✅
    #   `bj920298`：流通市值 14.80 亿 ÷ 93.08 = **15900301** ⇒ = 字段 72 ✅
    #              总市值 75.12 亿 ÷ 93.08 = **80704770** ⇒ = 字段 73 ✅
    #
    # ⇒ **之前写反了**（72 当成总股本）⇒ 市值 / 流通市值对不上（茅台恰好两值相等，
    #    看不出来；宁德时代会差 8%）。
    float_shares = _num(f, 72)
    total_shares = _num(f, 73)
    price = _num(f, 3)

    return {
        "code": code,
        "name": f[1].strip() if len(f) > 1 else "",
        "mkt": "CN",
        "p": price,
        "prev": _num(f, 4),
        "open": _num(f, 5),
        "high": _num(f, 33),
        "low": _num(f, 34),
        "change_amount": _num(f, 31),
        "change": _num(f, 32),
        # ⚠️ 腾讯成交量单位是「**手**」⇒ 转成「股」统一口径
        "volume": int(volume_hand * 100),
        "amount": _num(f, 57) * 1e4 if _num(f, 57) > 0 else _num(f, 37) * 1e4,
        "avg": _num(f, 51),
        "turnover": _num(f, 38),
        "amplitude": _num(f, 43),
        "pe": _num(f, 39),
        # ⚠️ 腾讯 A 股市值字段 44/45 单位是「**亿**」⇒ 统一换算成「元」
        "market_cap": _num(f, 45) * 1e8,
        "float_cap": _num(f, 44) * 1e8,
        "total_shares": total_shares,
        "float_shares": float_shares,
        # ★ 主动买入 / 主动卖出（外盘 / 内盘，单位：手 → 股）
        "active_buy": int(outer * 100),
        "active_sell": int(inner * 100),
        "active_net": int((outer - inner) * 100),
        "bids": bids,
        "asks": asks,
        "t": _parse_ts(f[30]) if len(f) > 30 else 0,
        "src": "tx",
    }


def _parse_hk(f: list[str], code: str) -> dict[str, Any]:
    """港股解析。

    实测 `hk00700` 字段布局：
    ```
     3 现价   4 昨收   5 今开   6 成交量(股)
     9-18 买五档（价, 量）
    19-28 卖五档（价, 量）
    31 涨跌额  32 涨跌幅%  33 最高  34 最低
    37 成交额  38 换手率%
    44 流通市值(亿)  45 总市值(亿)
    69 总股本  70 流通股本
    73 均价
    ```
    ⚠️ 港股**没有外盘/内盘** ⇒ 主动买卖为 0。
    """
    bids: list[dict] = []
    asks: list[dict] = []
    for i in range(5):
        bp = _num(f, 9 + i * 2)
        bv = _num(f, 10 + i * 2)
        ap = _num(f, 19 + i * 2)
        av = _num(f, 20 + i * 2)
        if bp > 0:
            bids.append({"level": i + 1, "price": bp, "volume": bv})
        if ap > 0:
            asks.append({"level": i + 1, "price": ap, "volume": av})

    price = _num(f, 3)
    volume = int(_num(f, 6))
    total_shares = _num(f, 69)
    float_shares = _num(f, 70)
    turnover = _num(f, 38)
    if not turnover and float_shares > 0 and volume > 0:
        turnover = round(volume / float_shares * 100, 4)
    return {
        "code": code,
        "name": f[1].strip() if len(f) > 1 else "",
        "mkt": "HK",
        "p": price,
        "prev": _num(f, 4),
        "open": _num(f, 5),
        "high": _num(f, 33),
        "low": _num(f, 34),
        "change_amount": _num(f, 31),
        "change": _num(f, 32),
        "volume": volume,
        "amount": _num(f, 37),
        "avg": _num(f, 73),
        "turnover": turnover,
        # ⚠️ 港股市值单位是「**亿**」⇒ 统一换算成「元」
        "market_cap": _num(f, 45) * 1e8,
        "float_cap": _num(f, 44) * 1e8,
        "total_shares": total_shares,
        "float_shares": float_shares,
        # ⚠️ 港股无外盘/内盘
        "active_buy": 0,
        "active_sell": 0,
        "active_net": 0,
        "bids": bids,
        "asks": asks,
        "t": _parse_ts(f[30]) if len(f) > 30 else 0,
        "src": "tx",
    }


def _parse_us(f: list[str], code: str) -> dict[str, Any]:
    """美股解析。

    实测 `usAAPL` 字段布局（**与 A 股不同**）：
    ```
      3 现价   4 昨收   5 今开   6 成交量(股)
      9-18 买五档（价, 量）
     19-28 卖五档（价, 量）
     31 涨跌额  32 涨跌幅%  33 最高  34 最低
     37 成交额(美元)  38 换手率%  39 市盈率(TTM)
     43 振幅%
     44 流通市值（**亿**美元）  45 总市值（亿）★
     62 总股本  63 流通股本
    ```
    ⚠️ 美股**无外盘/内盘** ⇒ 主动买卖为 0。
    ⚠️ 腾讯美股**不给均价** ⇒ 用 `成交额 / 成交量` 自己算。
    """
    bids: list[dict] = []
    asks: list[dict] = []
    for i in range(5):
        bp = _num(f, 9 + i * 2)
        bv = _num(f, 10 + i * 2)
        ap = _num(f, 19 + i * 2)
        av = _num(f, 20 + i * 2)
        if bp > 0:
            bids.append({"level": i + 1, "price": bp, "volume": bv})
        if ap > 0:
            asks.append({"level": i + 1, "price": ap, "volume": av})

    price = _num(f, 3)
    volume = int(_num(f, 6))
    amount = _num(f, 37)
    total_shares = _num(f, 62)
    float_shares = _num(f, 63)
    # ⚠️ 腾讯美股不给均价 ⇒ 自己算
    avg = (amount / volume) if volume > 0 else 0.0
    turnover = _num(f, 38)
    if not turnover and float_shares > 0 and volume > 0:
        turnover = round(volume / float_shares * 100, 4)
    return {
        "code": code,
        "name": f[1].strip() if len(f) > 1 else "",
        "mkt": "US",
        "p": price,
        "prev": _num(f, 4),
        "open": _num(f, 5),
        "high": _num(f, 33),
        "low": _num(f, 34),
        "change_amount": _num(f, 31),
        "change": _num(f, 32),
        "volume": volume,
        "amount": amount,
        "avg": round(avg, 4),
        "turnover": turnover,
        "amplitude": _num(f, 43),
        "pe": _num(f, 39),
        # ⚠️ 市值字段 44/45 单位是「**亿**」⇒ 统一换算成「元」
        "market_cap": _num(f, 45) * 1e8,
        "float_cap": _num(f, 44) * 1e8,
        "total_shares": total_shares,
        "float_shares": float_shares,
        "active_buy": 0,
        "active_sell": 0,
        "active_net": 0,
        "bids": bids,
        "asks": asks,
        "t": _parse_ts(f[30]) if len(f) > 30 else 0,
        "src": "tx",
    }


_TS_RE = re.compile(r"^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$")


def _parse_ts(s: str) -> int:
    """腾讯时间戳 → unix 秒。

    - A 股：`20261127161454`（14 位）
    - 港股 / 美股：`2026/11/27 16:09:04`（19 位）
    """
    s = (s or "").strip()
    if not s:
        return 0
    m = _TS_RE.match(s)
    if m:
        y, mo, d, hh, mm, ss = (int(x) for x in m.groups())
        try:
            import datetime

            return int(
                datetime.datetime(
                    y, mo, d, hh, mm, ss, tzinfo=datetime.timezone.utc
                ).timestamp()
            )
        except ValueError:
            return 0
    # 港美格式
    try:
        import datetime

        dt = datetime.datetime.strptime(s, "%Y/%m/%d %H:%M:%S")
        return int(dt.replace(tzinfo=datetime.timezone.utc).timestamp())
    except ValueError:
        return 0


def _parse(code: str, fields: list[str]) -> dict[str, Any] | None:
    """按后端代码判断市场 → 用对应解析器。

    ⚠️ **美股判断不能靠前缀** —— `gb_aapl` 的腾讯代码是 `usAAPL`，
       但解析时要走 `_parse_us` ⇒ 这里按 **`gb_` 前缀**判断（不是 `us`）。
    """
    if not fields or len(fields) < 35:
        return None
    prefix = code[:2].lower()
    try:
        if prefix == "gb":
            return _parse_us(fields, code)
        if prefix == "hk" or prefix == "rt":
            return _parse_hk(fields, code)
        return _parse_cn(fields, code)
    except Exception as e:  # noqa: BLE001
        log.warning("tx parse failed for %s: %s", code, e)
        return None


# --------------------------------------------------------------------------
# 对外接口
# --------------------------------------------------------------------------

async def fetch_quotes(codes: list[str]) -> dict[str, dict]:
    """批量抓取（后端代码 → 快照 dict）。"""
    out: dict[str, dict] = {}
    now = time.time()

    # 命中内存缓存的直接用
    todo: list[str] = []
    for c in codes:
        hit = _cache.get(c)
        if hit and now - hit[0] < _CACHE_TTL:
            out[c] = hit[1]
        else:
            todo.append(c)

    for i in range(0, len(todo), BATCH_SIZE):
        chunk = todo[i:i + BATCH_SIZE]
        srcs = [_to_tx_code(c) for c in chunk]
        try:
            raw = await asyncio.to_thread(_fetch_sync, srcs)
        except Exception as e:  # noqa: BLE001
            log.warning("tx fetch batch failed (%d): %s", len(chunk), e)
            await asyncio.sleep(1.0)
            continue
        for c in chunk:
            tx_code = _to_tx_code(c)
            fields = raw.get(tx_code)
            if not fields:
                continue
            parsed = _parse(c, fields)
            if parsed:
                out[c] = parsed
                _cache[c] = (time.time(), parsed)
        await asyncio.sleep(REQ_INTERVAL)

    return out


def _to_tx_code(code: str) -> str:
    """后端代码 → 腾讯代码。

    - `sh600519` → `sh600519`（一致）
    - `hk00700`  → `hk00700`（一致）
    - `gb_aapl`  → `usAAPL`（⚠️ 前缀不同！）
    - `bj920298` → `bj920298`（腾讯支持北交所）
    """
    if code.startswith("gb_"):
        return "us" + code[3:].upper()
    if code.startswith("rt_hk"):
        return "hk" + code[5:]
    return code


async def write_to_redis(quotes: dict[str, dict]) -> int:
    """写 Redis：`md:tx:{code}`（快照）+ `md:sh:{code}`（股本）。"""
    if not quotes or _redis is None:
        return 0
    r = _redis
    pipe = r.pipeline(transaction=False)
    n = 0
    for code, q in quotes.items():
        key = f"md:tx:{code}"
        payload = {k: v for k, v in q.items() if k not in ("bids", "asks")}
        pipe.set(key, json.dumps(payload, ensure_ascii=False, separators=(",", ":")), ex=300)
        # 股本单独存（TTL 长一点）
        sh = {"total_shares": q.get("total_shares", 0), "float_shares": q.get("float_shares", 0)}
        pipe.set(f"md:sh:{code}", json.dumps(sh, separators=(",", ":")), ex=86400)
        n += 1
        if n % 50 == 0:
            await pipe.execute()
            pipe = r.pipeline(transaction=False)
    await pipe.execute()
    return n


async def write_depth(quotes: dict[str, dict]) -> int:
    """写五档盘口到 `md:d:{code}`（TTL 10s，与现有约定一致）。"""
    if not quotes or _redis is None:
        return 0
    r = _redis
    pipe = r.pipeline(transaction=False)
    n = 0
    for code, q in quotes.items():
        if not q.get("bids") and not q.get("asks"):
            continue
        payload = {"code": code, "bids": q["bids"], "asks": q["asks"], "t": q.get("t", 0)}
        pipe.set(
            f"md:d:{code}",
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
            ex=10,
        )
        n += 1
    await pipe.execute()
    return n


async def read_quote(code: str) -> dict | None:
    """读 Redis 里的腾讯快照。"""
    if _redis is None:
        return None
    raw = await _redis.get(f"md:tx:{code}")
    if not raw:
        return None
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return None


async def read_shares(code: str) -> dict | None:
    """读 Redis 里的股本信息。"""
    if _redis is None:
        return None
    raw = await _redis.get(f"md:sh:{code}")
    if not raw:
        return None
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return None
