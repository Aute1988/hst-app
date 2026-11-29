"""
Code normalization for the market backend.

Accepts ANY of the following formats and returns the canonical BACKEND format:

| Input                       | Backend            | Notes                        |
|-----------------------------|--------------------|------------------------------|
| `sh600519` / `SH600519`     | `sh600519`         | already backend              |
| `600519` / `600519.SH`      | `sh600519`         | bare CN code (+ optional suffix) |
| `sz000001`                  | `sz000001`         |                              |
| `000001`                    | `sz000001`         | inferred from prefix         |
| `bj920000`                  | `bj920000`         |                              |
| `00700` / `0700.HK`         | `hk00700`          | HK is 5-digit zero-padded    |
| `700`                       | `hk00700`          | inferred from digit count    |
| `rt_hk00700`                | `hk00700`          | realtime HK alias            |
| `AAPL` / `aapl`             | `gb_aapl`          | US ticker -> `gb_` prefix    |
| `gb_AAPL`                   | `gb_aapl`          | lowercased                  |
| `usAAPL`                    | `gb_aapl`          | Tencent-style               |
| `600519.SH`                 | `sh600519`         | Tencent/sina suffix form     |

⚠️ **Ambiguity is resolved by prefix rules**, mirroring
   `market-backend/collector/misc_crawler.py::_to_back_code`.

⚠️ **Index codes are NOT auto-guessed** — `SH` alone is ambiguous
   (a US ETF ticker is literally `SH`). Use the explicit table below.
"""
from __future__ import annotations

import re

# --------------------------------------------------------------------------
# Explicit index map (frontend code -> backend code)
# --------------------------------------------------------------------------
# ⚠️ **backend codes MUST match `collector/writer.py::INDEX_CODES`**
#    （指数快照存在 Redis `md:idx:{code}`，key 写错就查不到）
#
# ⚠️ 美股指数后端代码带 **`$`**（`gb_$ixic` / `gb_$inx`）—— 不是 `gb_ixic`。
#
# ⚠️ `SH` / `SZ` MUST NOT be guessed from a bare 2-letter string:
#    the US ETF "ProShares Short S&P 500" has ticker `SH` (ProShares Short S&P 500).
#    See `src/api/codeAdapter.ts` -> `IDX_FRONT2BACK`.
INDEX_FRONT2BACK: dict[str, str] = {
    # CN
    "SH": "sh000001",      # 上证指数
    "SZ": "sz399001",      # 深证成指
    "000300": "sh000300",  # 沪深300
    "HS300": "sh000300",   # 沪深300（别名）
    "KC50": "sh000688",    # 科创50
    "399006": "sz399006",  # 创业板指
    "CYB": "sz399006",     # 创业板指（别名）
    # HK
    "HSI": "rt_hkHSI",       # 恒生指数
    "HSTECH": "rt_hkHSTECH",  # 恒生科技
    "HSCEI": "rt_hkHSCEI",   # 国企指数
    # US
    "SPX": "gb_$inx",      # 标普500
    "IXIC": "gb_$ixic",    # 纳斯达克
    "YM": "hf_YM",         # 道指期货
}

# --------------------------------------------------------------------------
# CN prefix rules (bare 6-digit code -> exchange prefix)
# --------------------------------------------------------------------------
_CN_SH_PREFIXES = ("60", "68", "51", "58", "56", "50", "11", "9")
_CN_SZ_PREFIXES = ("00", "30", "15", "16", "18", "12")
_CN_BJ_PREFIXES = ("43", "83", "87", "88", "92", "4")

# --------------------------------------------------------------------------
# Known US tickers that do NOT look like plain letters (dotted / hyphenated)
# --------------------------------------------------------------------------
_US_TICKER_RE = re.compile(r"^[A-Za-z][A-Za-z0-9.\-]{0,9}$")

# HK numeric length -> how many digits the backend uses
_HK_DIGITS = 5


def _norm_cn_bare(digits: str) -> str:
    """Bare 6-digit CN code -> `sh`/`sz`/`bj` + digits."""
    if len(digits) != 6 or not digits.isdigit():
        return ""
    if digits.startswith(_CN_BJ_PREFIXES):
        return f"bj{digits}"
    if digits.startswith(_CN_SZ_PREFIXES):
        return f"sz{digits}"
    if digits.startswith(_CN_SH_PREFIXES):
        return f"sh{digits}"
    # fallback: Shanghai
    return f"sh{digits}"


def _norm_hk(digits: str) -> str:
    """HK numeric code -> `hk` + 5-digit zero-padded."""
    if not digits.isdigit():
        return ""
    return "hk" + digits.zfill(_HK_DIGITS)[-_HK_DIGITS:]


def normalize_code(raw: str) -> str:
    """Normalize ONE code to backend format. Returns '' if unrecognized."""
    if not raw:
        return ""
    s = str(raw).strip()
    if not s:
        return ""

    # Already backend format (with prefix)?
    low = s.lower()

    # ⚠️⚠️ **指数代码优先判定**（必须在下面的前缀分支之前！）
    #
    # ## 为什么
    # - `SH` / `SZ` 会被「sh/sz 前缀」分支拦截（`"sh"` 本身以 `sh` 开头）
    #   ⇒ 必须先查指数表。
    # - `000300`（沪深300）是 6 位数字 ⇒ 会被当成深市个股（`sz000300`）
    #   ⇒ 必须先查指数表。
    # - `399006`（创业板指）前缀规则推不出来（`39` 不在任何列表里）
    #   ⇒ 必须先查指数表。
    #
    # ⚠️ `SH` 的歧义：美股有只 ETF 的 ticker 就叫 `SH`（做空标普500）
    #   ⇒ 要那只 ETF 请显式传 `gb_sh`。
    idx = INDEX_FRONT2BACK.get(s.upper())
    if idx:
        return idx

    # gb_xxx  (US)
    if low.startswith("gb_"):
        return "gb_" + low[3:].lower()

    # usXXXX  (Tencent US style) -> gb_xxxx
    m = re.match(r"^us([A-Za-z][A-Za-z0-9.\-]{0,9})$", s, re.I)
    if m:
        return "gb_" + m.group(1).lower()

    # rt_hkXXXXXX (realtime HK)
    if low.startswith("rt_hk"):
        rest = low[5:]
        if rest.isdigit():
            return _norm_hk(rest)
        # rt_hkHSI -> index
        idx = INDEX_FRONT2BACK.get(rest.upper())
        return idx or ""

    # hkXXXXX
    if low.startswith("hk"):
        rest = low[2:]
        if rest.isdigit():
            return _norm_hk(rest)
        idx = INDEX_FRONT2BACK.get(rest.upper())
        return idx or ""
    # sh/sz/bj + digits
    for pfx in ("sh", "sz", "bj"):
        if low.startswith(pfx):
            rest = low[len(pfx):]
            if rest.isdigit():
                return pfx + rest
            return ""

    # hf_ (futures) -> keep as-is
    if low.startswith("hf_"):
        return low

    # `600519.SH` / `00700.HK` / `AAPL.US`  (suffix form)
    if "." in s:
        head, _, tail = s.partition(".")
        tail_low = tail.lower()
        if tail_low in ("sh", "ss"):
            return "sh" + head if head.isdigit() else ""
        if tail_low in ("sz",):
            return "sz" + head if head.isdigit() else ""
        if tail_low in ("bj",):
            return "bj" + head if head.isdigit() else ""
        if tail_low in ("hk",):
            return _norm_hk(head) if head.isdigit() else ""
        if tail_low in ("us", "o", "n", "nasdaq", "nyse"):
            return "gb_" + head.lower() if head else ""

    # Pure digits
    if s.isdigit():
        if len(s) == 6:
            return _norm_cn_bare(s)
        if len(s) in (4, 5):
            # 4/5 digits -> HK (CN codes are always 6 digits)
            return _norm_hk(s)
        if len(s) == 3:
            # 700 -> HK 00700
            return _norm_hk(s)
        return ""

    # Letter ticker -> US
    if _US_TICKER_RE.match(s):
        # ⚠️ 已知指数代码已在函数开头判定过 ⇒ 这里直接当美股 ticker 处理
        return "gb_" + s.lower()

    return ""


def normalize_codes(raw_codes: list[str]) -> tuple[list[str], list[dict]]:
    """Normalize a list of codes.

    Returns ``(backend_codes, invalid)`` where ``invalid`` is a list of
    ``{"input": ..., "reason": ...}`` describing what could not be mapped.

    ⚠️ Duplicates are removed (order preserved) — the caller should treat
       the result as the canonical code list.
    """
    out: list[str] = []
    seen: set[str] = set()
    invalid: list[dict] = []

    for raw in raw_codes:
        code = normalize_code(raw)
        if not code:
            invalid.append({"input": raw, "reason": "无法识别的代码格式"})
            continue
        if code in seen:
            continue
        seen.add(code)
        out.append(code)

    return out, invalid


def split_codes(text: str) -> list[str]:
    """Split a comma/space/semicolon separated string into raw code tokens."""
    if not text:
        return []
    parts = re.split(r"[,;\s]+", text.strip())
    return [p for p in parts if p]
