"""
腾讯行情增强层 —— 给 `/market/quotes` 补上市值 / 换手率 / 主动买卖 / 五档。

## 为什么需要

tickflow（现有数据源）**缺**这些字段：

| 字段 | tickflow | 腾讯 |
|---|---|---|
| 总市值 / 流通市值 | ❌ | ✅ 字段 44/45 |
| 总股本 / 流通股本 | ✅（要单独请求 `/v1/instruments`） | ✅ 字段 72/73（一次到位） |
| 换手率 | ✅ 但字段名是 `turnover_rate` | ✅ 字段 38 |
| **主动买入 / 主动卖出** | ❌ | ✅ **字段 7/8（外盘/内盘）** |
| 五档盘口 | ✅ 但只有 WS 订阅中的票有 | ✅ REST 直接拿 |
| 均价 | ⚠️ **单位错 100 倍** | ✅ 字段 51 |

## 策略（用户要求：自有源 + 落库 + 慢慢爬）

1. **按需爬**：只有前端真正查的标的（`/market/quotes?codes=`）才去爬
   ⇒ 不做全市场爬取，量小、慢、无压力。
2. **落库**：结果写 Redis（`md:tx:{code}` 快照 + `md:sh:{code}` 股本）
   ⇒ 第二次查同一个标的直接命中缓存（TTL 5 分钟）。
3. **慢速**：单次 60 个标的、请求间隔 120ms ⇒ 绝对不触发腾讯限流。

## 接口

`enrich_quotes(codes) -> dict[str, dict]`

给每个 quote 补：
- `marketCap` / `mktCap` —— 总市值（数字 + 展示文本）
- `floatMarketCap` —— 流通市值
- `totalShares` / `floatShares` —— 股本
- `turnover` —— 换手率 %
- `activeBuy` / `activeSell` / `activeNet` —— 主动买卖（股）
- `avg` —— 均价（修正后）
- `pe` —— 市盈率

同时把五档写进 `md:d:{code}` ⇒ `/market/order-book` 直接可读。
"""
from __future__ import annotations

import json
import logging

log = logging.getLogger("tx_enrich")

# ⚠️ **本地 / 容器双路径** —— api 容器里 collector 装在 `/collector/`
#   （`PYTHONPATH=/app:/` ⇒ `from collector import tx_quote` 成立）
try:
    from collector import tx_quote as tx
except ImportError:  # pragma: no cover
    try:
        import tx_quote as tx  # type: ignore[no-redef]
    except ImportError:
        import collector.tx_quote as tx  # type: ignore[no-redef]

# Redis 客户端（复用 writer 的）
_redis = None


def set_redis(r) -> None:
    """注入 Redis 客户端。"""
    global _redis
    _redis = r
    tx.set_redis(r)


def _fmt_cap(v: float) -> str:
    """市值格式化 —— 与老后端 `mktCap` 口径一致（`1.84万亿`）。"""
    a = abs(v)
    if a >= 1e12:
        return f"{v / 1e12:.2f}万亿"
    if a >= 1e8:
        return f"{v / 1e8:.2f}亿"
    if a >= 1e4:
        return f"{v / 1e4:.2f}万"
    return f"{v:.0f}"


async def _cached_tx(code: str) -> dict | None:
    """读 Redis 里的腾讯快照（TTL 内）。"""
    if _redis is None:
        return None
    try:
        raw = await _redis.get(f"md:tx:{code}")
    except Exception:  # noqa: BLE001
        return None
    if not raw:
        return None
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return None


async def cached_tx(code: str) -> dict | None:
    """⭐ **只读缓存**（不触发爬取）—— 供 `enrich=0` 的快速路径使用。

    ⚠️ **2026-11-30 P0** —— `enrich_quotes()` 会**同步爬腾讯**，
    阻塞整个事件循环（实测 `/health` 都要 33.9 秒）⇒
    轮询 / 列表类请求必须走本函数（只读 Redis，< 100ms）。
    """
    return await _cached_tx(code)


async def enrich_quotes(codes: list[str]) -> dict[str, dict]:
    """给 quote 列表补腾讯字段。

    ⚠️ **只补「缺失」的字段** —— 已有的值不被覆盖（Redis 快照优先）。
    """
    if not codes:
        return {}

    # 1) 先看缓存
    need: list[str] = []
    tx_map: dict[str, dict] = {}
    for c in codes:
        hit = await _cached_tx(c)
        if hit:
            tx_map[c] = hit
        else:
            need.append(c)

    # 2) 缺的去爬（慢速、限量）
    if need:
        try:
            fetched = await tx.fetch_quotes(need)
        except Exception as e:  # noqa: BLE001
            log.warning("tx enrich fetch failed: %s", e)
            fetched = {}
        tx_map.update(fetched)
        if fetched and _redis is not None:
            try:
                await tx.write_to_redis(fetched)
                await tx.write_depth(fetched)
            except Exception as e:  # noqa: BLE001
                log.warning("tx enrich write failed: %s", e)

    return tx_map


def apply_enrichment(quote: dict, txq: dict | None) -> dict:
    """把腾讯字段合并进 quote（**只补空，不覆盖已有**）。"""
    if not txq:
        return quote

    q = dict(quote)

    def _set(key: str, value):
        """只在「当前为空 / 为 0」时写入。"""
        if value in (None, 0, 0.0, ""):
            return
        cur = q.get(key)
        if cur in (None, 0, 0.0, ""):
            q[key] = value

    # ---- 市值 ----
    cap = txq.get("market_cap") or 0
    fcap = txq.get("float_cap") or 0
    if cap:
        _set("marketCap", cap)
        _set("mktCap", _fmt_cap(cap))
    if fcap:
        _set("floatMarketCap", fcap)

    # ---- 股本 ----
    _set("totalShares", txq.get("total_shares") or 0)
    _set("floatShares", txq.get("float_shares") or 0)

    # ---- 换手率（⚠️ 后端原字段叫 `turnover_rate`，前端要 `turnover`）----
    _set("turnover", txq.get("turnover") or 0)
    _set("turnover_rate", txq.get("turnover_rate") or txq.get("turnover") or 0)

    # ---- 主动买入 / 卖出（★ 核心新增）----
    _set("activeBuy", txq.get("active_buy") or 0)
    _set("activeSell", txq.get("active_sell") or 0)
    _set("activeNet", txq.get("active_net") or 0)

    # ---- 均价（★ **强制覆盖**）----
    #
    # ⚠️⚠️ **2026-11-28** —— tickflow 的 `avg` **单位错 100 倍**
    #   （`amount` 是「元」、`volume` 是「手」⇒ `amount / volume` 大 100 倍）
    #   ⇒ 实测茅台 `avg = 146933.09`（真实价 1472.36）
    #
    # ⇒ 腾讯的 `avg`（字段 51）是**正确的**（`1469.32`）
    # ⇒ **强制覆盖**（不能只补空）！
    tx_avg = txq.get("avg") or 0
    if tx_avg > 0:
        q["avg"] = tx_avg

    # ---- 市盈率 ----
    _set("pe", txq.get("pe") or 0)

    # ---- 振幅 ----
    _set("amplitude", txq.get("amplitude") or 0)

    return q
