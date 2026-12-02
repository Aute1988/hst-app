"""
代码映射 —— 数据源代码 ↔ 后端/前端代码。

## 三套代码体系

| 体系 | A 股 | 港股 | 美股 | 指数 |
|---|---|---|---|---|
| **后端/前端**（本项目） | `sh600519` / `sz000001` | `hk00700` | `gb_aapl` | `sh000300` |
| **数据源**（tickflow） | `600519.SH` / `000001.SZ` | `00700.HK` | `AAPL.US` | `000001.SH` |

⚠️ 规则必须与前端 `src/api/codeAdapter.ts` **严格一致**：

- A 股 6 位数字：`sh` / `sz` / `bj` 前缀（6/9 开头 → 沪，其余深）
- 港股：`hk` + 5 位补零（`hk00700`）
- 美股：`gb_` + **小写**（`gb_aapl`）—— Socket 订阅严格区分大小写
- 指数：`sh000300` / `sz399006` / `gb_$ixic` / `rt_hkHSI`
"""
from __future__ import annotations

import re

# 数据源后缀 → 后端前缀
_SUFFIX_TO_PREFIX = {
    "SH": "sh",
    "SZ": "sz",
    "BJ": "bj",
    "HK": "hk",
    "US": "gb_",
}

# 后端前缀 → 数据源后缀
_PREFIX_TO_SUFFIX = {
    "sh": "SH",
    "sz": "SZ",
    "bj": "BJ",
    "hk": "HK",
    "gb": "US",
    "rt": "HK",   # rt_hkHSI 之类的指数别名
}

_FRONT_RE = re.compile(r"^(sh|sz|bj|hk|gb|rt)(_?)(.+)$", re.I)

# 指数代码（带 $ 的美股指数别名等）
_INDEX_RE = re.compile(r"^(sh|sz)\d{6}$|^gb_\$|^rt_")


def src_to_back(symbol: str) -> str:
    """数据源代码 → 后端代码。

    `600519.SH` → `sh600519`
    `00700.HK`  → `hk00700`
    `AAPL.US`  → `gb_aapl`

    ⚠️ **必须按最后一个点拆** —— 美股代码本身带点（`BRK.B.US` / `BF.B.US`）
       ⇒ 用 `partition(".")` 会把 `BRK.B.US` 拆成 `BRK` + `B.US`（错）。
    """
    if not symbol:
        return symbol
    code, _, mkt = symbol.rpartition(".")
    if not code:  # 没有点 ⇒ 原样
        return symbol
    mkt = mkt.upper()
    prefix = _SUFFIX_TO_PREFIX.get(mkt)
    if prefix is None:
        # 无后缀 ⇒ 兜底按沪市处理（数据源不该出现这种）
        return "sh" + code

    if prefix == "hk":
        # 港股补零到 5 位（00700）
        return "hk" + code.zfill(5)
    if prefix == "gb_":
        # ⚠️ 美股统一小写（与前端 codeAdapter 的 guessBack 一致）
        return "gb_" + code.lower()
    return prefix + code


def back_to_src(code: str) -> str:
    """后端代码 → 数据源代码。

    `sh600519` → `600519.SH`
    `hk00700`  → `00700.HK`
    `gb_aapl`  → `AAPL.US`
    """
    if not code:
        return code
    m = _FRONT_RE.match(code)
    if not m:
        return code
    prefix = m.group(1).lower()
    body = m.group(3)

    if prefix == "gb":
        # ⚠️ 美股代码可能自带点（`gb_brk.b` → `BRK.B.US`）
        return f"{body.upper()}.US"
    if prefix == "hk":
        return f"{body.zfill(5)}.HK"
    if prefix == "rt":
        # rt_hkHSI / rt_hkHSCEI —— 指数别名
        return f"{body}.HK"
    suffix = _PREFIX_TO_SUFFIX.get(prefix)
    if suffix is None:
        return code
    return f"{body}.{suffix}"


def is_index_code(code: str) -> bool:
    """判断是否指数代码。"""
    if not code:
        return False
    return bool(_INDEX_RE.match(code))


def is_index_back_code(code: str) -> bool:
    """判断「后端指数码」是否指数 —— ⭐ **2026-12-01 新增**。

    ## 为什么需要（与 `is_index_code` 的区别）

    `is_index_code()` 的正则 `^(sh|sz)\\d{6}$` **太宽** ——
    ⇒ **`sh600519`（贵州茅台）也会被误判成指数**！

    而本函数要回答的是另一个问题：
    **「这个后端码是不是「真正的指数」」** ⇒ 必须是**显式清单**。

    ## 用在哪

    采集器的「按需行情订阅」里会混进指数码（前端 `useLiveQuote('SH')`
    会登记 `sh000001`）⇒ 而**指数根本不走 WS 订阅通道**
    （指数由 `index_crawler.py` 独立爬取，直接 PUBLISH 到 `md:ch:quotes`）
    ⇒ 把指数塞进 WS 订阅纯属**浪费配额**。

    ⚠️ 而且 `gb_$ixic` / `gb_$inx` / `hf_YM` 的 `$` / `_` 对上游**非法**
    ⇒ `back_to_src()` 会**原样返回**（不抛异常）⇒ 它们会混进 WS 订阅
    ⇒ 上游可能直接拒连 ⇒ **整条连接挂掉**。

    ⇒ 实测（2026-12-01）：15 分钟刷了 **900 条** `skipped invalid code` 日志。

    ## 清单来源

    与 `ws/main.py` 的 `INDEX_BACK_CODES` **同源**（都是 11 个指数）。
    """
    if not code:
        return False
    c = code.strip()
    if c in _IDX_BACK2FRONT:
        return True
    # ⚠️ `hf_YM`（道琼斯）已在 `_IDX_BACK2FRONT` 里；为防万一，
    #    `hf_` / `rt_` / `gb_$` 前缀一律当指数。
    return c.startswith(("hf_", "rt_", "gb_$"))


# --------------------------------------------------------------------------
# 指数代码映射 —— 与前端 `src/api/codeAdapter.ts` 的 `IDX_BACK2FRONT` 对齐
# --------------------------------------------------------------------------

# 后端指数码 => 前端纯代码
_IDX_BACK2FRONT = {
    "sh000001": "SH",
    "sz399001": "SZ",
    "sz399006": "CYB",
    "sh000688": "KC50",
    "sh000300": "HS300",
    "rt_hkHSI": "HSI",
    "rt_hkHSTECH": "HSTECH",
    "rt_hkHSCEI": "HSCEI",
    "HSI2611": "HSIF",
    "hf_YM": "DJI",
    "gb_$ixic": "IXIC",
    "gb_$inx": "SPX",
    # ⚠️ 老后端还返回这些「纯代码」形态
    "YM": "DJI",
    "000300": "HS300",
}


def back_to_front_index(code: str) -> str:
    """后端指数码 ⇒ 前端纯代码（`sh000300` ⇒ `HS300`）。

    ⚠️ 已是纯代码（`HS300` / `SH` / `IXIC`）⇒ 原样返回。
    """
    if not code:
        return ""
    c = code.strip()
    if c in _IDX_BACK2FRONT:
        return _IDX_BACK2FRONT[c]
    # 已是前端纯代码（大写字母 + 无数字）
    if c.isupper() and not any(ch.isdigit() for ch in c):
        return c
    return ""


# --------------------------------------------------------------------------
# A 股范围过滤 —— 「只要主板」
# --------------------------------------------------------------------------

# 沪市主板：600/601/603/605（900xxx 是 B 股，排除）
_SH_MAIN = ("600", "601", "603", "605")
# 深市主板：000/001/002/003（002/003 原中小板，已并入主板）
_SZ_MAIN = ("000", "001", "002", "003")
# 科创板（上交所）：688/689
_STAR = ("688", "689")
# 创业板（深交所）：300/301/302
_CHINEXT = ("300", "301", "302")
# 北交所：83/87/88（另有 43/82/920 等历史代码一并覆盖）
_BSE = ("43", "82", "83", "87", "88", "920")


def _split(src_symbol: str) -> tuple[str, str]:
    """`600519.SH` → `('600519', 'SH')`"""
    code, _, mkt = src_symbol.rpartition(".")
    return code, mkt.upper()


def is_cn_kept(src_symbol: str) -> bool:
    """A 股范围判定 —— **只要这四个板块**。

    | 板块 | 交易所 | 代码前缀 |
    |---|---|---|
    | 沪市主板 | SSE | `600` `601` `603` `605` |
    | 深市主板 | SZSE | `000` `001` `002` `003` |
    | 科创板 | SSE | `688` `689` |
    | 创业板 | SZSE | `300` `301` `302` |
    | 北交所 | BSE | `83` `87` `88` `43` `82` `920` |

    ❌ 排除：B 股（`900` / `200`）、ETF（`51`/`15` 等）、可转债、权证
    """
    code, mkt = _split(src_symbol)
    if mkt == "SH":
        return code.startswith(_SH_MAIN) or code.startswith(_STAR)
    if mkt == "SZ":
        return code.startswith(_SZ_MAIN) or code.startswith(_CHINEXT)
    if mkt == "BJ":
        return code.startswith(_BSE)
    return False


def keep_symbol(src_symbol: str, region: str) -> bool:
    """标的范围过滤总开关。

    - **A 股**：只要**沪深主板 + 科创板 + 创业板 + 北交所** 四个板块
    - **港股 / 美股**：全部保留
    """
    if not src_symbol:
        return False
    if (region or "").upper() == "CN":
        return is_cn_kept(src_symbol)
    return True


def guess_exch(code: str, market: str | None = None) -> str:
    """推断交易所（对齐前端 `ApiQuote.exch`）。

    前端 `src/api/types.ts` 注释：后端返回 `SSE`/`SZSE`/`HKEX`/`NYSE`/`NASDAQ`/`AMEX`。
    """
    if market == "HK":
        return "HKEX"
    if market == "US":
        return "NASDAQ"
    if code.startswith("sh"):
        return "SSE"
    if code.startswith("sz"):
        return "SZSE"
    if code.startswith("bj"):
        # ⚠️ **2026-11-28 修复** —— 北交所是 **BSE**，不是 SSE（沪交所）。
        return "BSE"
    if code.startswith("hk"):
        return "HKEX"
    if code.startswith("gb_"):
        return "NASDAQ"
    return "SSE"
