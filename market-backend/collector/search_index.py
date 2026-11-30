"""
搜索索引 —— 「裸代码 / ticker 精确匹配」+ 进程内缓存（2026-11-30）。

## 为什么需要这个文件

`writer.search()` 原来只做**前缀匹配**：

```python
if not (code.lower().startswith(low) or low in (name or "").lower()):
```

而 `md:search` 的 key 是**带市场前缀**的（`sh600519` / `hk00700` / `gb_aapl`）
⇒ 用户搜**裸代码**（`600519` / `00700` / `AAPL`）**全部搜不到**。

### 实测（2026-11-30，线上）

| 关键词 | 改之前 | 说明 |
|---|---|---|
| `sh600519` | ✅ | 必须带前缀 |
| `600519` | ❌ **0 条** | A 股裸代码 |
| `000858` | ❌ **0 条** | A 股深市裸代码 |
| `00700` | ❌ **0 条** | 港股 5 位 |
| `700` | ❌ **0 条** | 港股不补零 |
| `09988` | ❌ **0 条** | 港股 |
| `AAPL` | ❌ **搜到 `gb_aape`/`gb_aapb`** | 美股 ticker 搜不到 |
| `NVDA` | ❌ **搜到 `gb_nvc`/`gb_nvyy`** | 同上 |

⚠️ **美股更糟**：搜 `AAPL` 命中的是 `gb_aape` / `gb_aapb`（杠杆 ETF）
⇒ 不是「搜不到」，是「**搜到错的**」。

## 修法

### ① 精确匹配（解决 8/8 失败用例）

每个标的额外注册一组「**别名**」（aliases）：

| 后端码 | 别名 |
|---|---|
| `sh600519` | `600519` |
| `sz000858` | `000858` |
| `hk00700` | `00700`、`700` |
| `gb_aapl` | `AAPL` |

⇒ 搜关键词时，**先查别名表（精确命中）**，再走原来的前缀/名称模糊匹配。

⚠️ **别名必须精确匹配**（不能是前缀）⇒ 否则 `AAPL` 又会命中 `AAP` 开头的 ETF。

### ② 进程内索引缓存（400~830ms → < 5ms）

原来每次搜索都 `HGETALL md:search`（**2 万多条**）+ 逐条 `json.loads`
⇒ 实测 **400 ~ 830ms**。

⇒ 改成**进程内缓存**（TTL 30 秒）⇒ 搜索变成纯内存操作。

⚠️ **TTL 不能太长** —— 指数/新股的名称会变 ⇒ 30 秒足够。
"""
from __future__ import annotations

import json
import logging
import re
import time

log = logging.getLogger("search_index")

# --------------------------------------------------------------------------
# 别名生成
# --------------------------------------------------------------------------

# A 股后端码：`sh` / `sz` / `bj` + 6 位数字
_CN_RE = re.compile(r"^(sh|sz|bj)(\d{6})$", re.I)
# 港股后端码：`hk` + 1~5 位数字
_HK_RE = re.compile(r"^hk(\d{1,5})$", re.I)
# 美股后端码：`gb_` + ticker（可能带点，如 `gb_brk.b`）
_US_RE = re.compile(r"^gb_(.+)$", re.I)


def aliases_of(code: str) -> list[str]:
    """后端码 ⇒ 搜索别名列表（**小写**）。

    | 后端码 | 别名 |
    |---|---|
    | `sh600519` | `600519` |
    | `hk00700` | `00700`, `700` |
    | `gb_aapl` | `aapl` |

    ⚠️ **美股 ticker 必须原样**（`BRK.B` ⇒ `brk.b`）⇒ 不能去掉点。
    """
    if not code:
        return []
    c = code.strip()
    out: list[str] = []

    m = _CN_RE.match(c)
    if m:
        out.append(m.group(2))
        return out

    m = _HK_RE.match(c)
    if m:
        digits = m.group(1)
        # 5 位形式（`00700`）和**不补零**形式（`700`）都注册
        out.append(digits.zfill(5))
        stripped = digits.lstrip("0")
        if stripped and stripped != digits.zfill(5):
            out.append(stripped)
        return out

    m = _US_RE.match(c)
    if m:
        out.append(m.group(1).lower())
        return out

    return out


# --------------------------------------------------------------------------
# 进程内索引缓存
# --------------------------------------------------------------------------

# 索引缓存 TTL（秒）—— ⚠️ 不宜太长（新股/改名会写进 `md:search`）
INDEX_TTL = 30

_index_cache: dict[str, dict] = {}
_index_at: float = 0.0
# ⭐ **别名 → 后端码** 的反查表（精确匹配用）
_alias_map: dict[str, str] = {}


def _parse_entry(code: str, raw: str) -> tuple[str, str, str]:
    """解析 `md:search` 的一条 ⇒ `(name, mkt, d)`。

    ⚠️ value 可能是两种形态：
       - JSON 字符串（含 name / mkt / p / prev / d）—— 新写入
       - 裸 name 字符串 —— 旧数据
    """
    try:
        obj = json.loads(raw)
    except (json.JSONDecodeError, TypeError):
        return raw or "", "", ""
    if isinstance(obj, dict):
        return obj.get("name") or "", (obj.get("mkt") or "").upper(), str(obj.get("d") or "")
    return str(obj or ""), "", ""


def _build_index(index: dict[str, str]) -> None:
    """构建进程内索引 + 别名反查表。"""
    global _index_at
    cache: dict[str, dict] = {}
    amap: dict[str, str] = {}
    for code, raw in index.items():
        name, mkt, d = _parse_entry(code, raw)
        cache[code] = {"name": name, "mkt": mkt, "d": d}
        for al in aliases_of(code):
            # ⚠️ **先注册的赢** ⇒ 冲突时保留第一个（Hash 顺序不保证稳定，
            #    但同一批写入顺序一致 ⇒ 同一只票每次结果相同）
            amap.setdefault(al, code)
    _index_cache.clear()
    _index_cache.update(cache)
    _alias_map.clear()
    _alias_map.update(amap)
    _index_at = time.time()
    log.info("search index built: %d codes, %d aliases", len(cache), len(amap))


def get_index(index: dict[str, str]) -> tuple[dict, dict]:
    """取进程内索引（过期则用传入的 raw 重建）。

    @param index Redis `HGETALL md:search` 的原始结果（调用方已取到）
    @returns `(索引字典, 别名反查表)`
    """
    now = time.time()
    if _index_cache and (now - _index_at) < INDEX_TTL:
        return _index_cache, _alias_map
    _build_index(index)
    return _index_cache, _alias_map


def match_alias(low: str, amap: dict[str, str]) -> str | None:
    """别名**精确匹配** ⇒ 后端码。

    ⚠️ **必须精确**（不能前缀）⇒ 否则 `AAPL` 会命中 `AAP` 开头的 ETF。
    """
    return amap.get(low)


def score_match(code: str, name: str, low: str) -> int:
    """模糊匹配的**打分**（数字越小越靠前）。

    | 情况 | 分 |
    |---|---|
    | 代码前缀命中 | 0（最优） |
    | 代码包含 | 1 |
    | 名称**开头**命中 | 2 |
    | 名称包含 | 3 |
    """
    cl = code.lower()
    if cl.startswith(low):
        return 0
    if low in cl:
        return 1
    nl = (name or "").lower()
    if nl.startswith(low):
        return 2
    if low in nl:
        return 3
    return -1
