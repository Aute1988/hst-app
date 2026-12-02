"""
数据源适配层 —— 把 tickflow 封装成内部统一接口。

## 为什么单独一层

将来换数据源（聚宽/新浪/自建撮合）只需改这个文件，
`collector/` 其余部分完全不动。

## 实测基线（2026-11-27）

- `GET /v1/quotes?universes=CN_Equity_A,CN_ETF,HK_Equity,US_Equity`
  → 200，**38 秒**，8MB，**22503 行**（US 12445 / CN 7228 / HK 2830）
- WS `quotes` 通道 → 秒级推送，字段含 `ext.change_pct` / `change_amount`
- WS `depth` 通道 → **五档盘口**完整（`bid_prices`/`bid_volumes`/`ask_prices`/`ask_volumes`）

⚠️ `data.vbkr.app` 是**我们自己部署后的域名**（解析到 191.223.214.11），
   上游数据源用 `api.tickflow.org`。
"""
from __future__ import annotations

import logging
import os
import threading
import time
from typing import Callable, Iterable

log = logging.getLogger("datasource")

API_KEY = os.getenv("TICKFLOW_API_KEY", "")
BASE_URL = os.getenv("TICKFLOW_BASE_URL", "https://api.tickflow.org")

# ⚠️⚠️ **一次最多 50 个 symbol**（2026-11-30 实测）
# ```
# n=50 -> 200 OK
# n=60 -> HTTP 400 Bad Request
# ```
# ⇒ `rest_symbol_quotes` 按这个大小**分批**。
SYMBOL_BATCH_SIZE = int(os.getenv("TICKFLOW_SYMBOL_BATCH_SIZE", "50"))

# 全市场标的池
UNIVERSES = [
    "CN_Equity_A",
    "HK_Equity",
    "US_Equity",
]

# 指数池（A股指数）—— 实测存在，共 598 个
INDEX_UNIVERSE = "CN_Index"

# 市场 → 标的池
MARKET_UNIVERSES = {
    "CN": ["CN_Equity_A"],
    "HK": ["HK_Equity"],
    "US": ["US_Equity"],
}


def _client():
    """创建 tickflow 客户端（懒加载，避免 import 时报错）。"""
    from tickflow import TickFlow

    return TickFlow(api_key=API_KEY)


class Datasource:
    """行情数据源封装。"""

    def __init__(self, api_key: str = API_KEY):
        self.api_key = api_key
        self._tf = None

    @property
    def tf(self):
        if self._tf is None:
            self._tf = _client()
        return self._tf

    # ---------------- 快照（全市场批量） ----------------

    def fetch_universe_quotes(self, universes: Iterable[str] | None = None) -> list[dict]:
        """拉全市场快照。**实测约 38 秒 / 20856 行** —— 5 秒一轮偏紧。

        返回 tickflow 原始 item 列表。
        """
        us = list(universes) if universes else UNIVERSES
        t0 = time.time()
        rows = self.tf.quotes.get(universes=us, as_dataframe=False)
        if hasattr(rows, "to_dict"):
            rows = rows.to_dict("records")
        log.info("fetch_universe_quotes: %d rows in %dms", len(rows), int((time.time() - t0) * 1000))
        return rows

    def fetch_index_quotes(self) -> list[dict]:
        """拉 A 股指数（`CN_Index` universe，实测 598 个 / 0.57 秒）。"""
        t0 = time.time()
        rows = self.tf.quotes.get(universes=[INDEX_UNIVERSE], as_dataframe=False)
        if hasattr(rows, "to_dict"):
            rows = rows.to_dict("records")
        log.info("fetch_index_quotes: %d rows in %dms", len(rows), int((time.time() - t0) * 1000))
        return rows

    def fetch_quotes(self, symbols: list[str]) -> list[dict]:
        """按代码拉快照。"""
        if not symbols:
            return []
        rows = self.tf.quotes.get(symbols=symbols, as_dataframe=False)
        if hasattr(rows, "to_dict"):
            rows = rows.to_dict("records")
        return rows

    # ---------------- WS 推送 ----------------

    def stream(
        self,
        on_quotes: Callable[[list[dict]], None],
        on_depth: Callable[[list[dict]], None] | None = None,
        symbols: list[str] | None = None,
        depth_symbols: list[str] | None = None,
    ):
        """建立 WS 订阅（**阻塞**，需在独立线程跑）。

        SDK 的 `stream.connect()` 内部用 `asyncio.run()`，
        ⇒ 必须在没有 running loop 的线程里调用。

        ⚠️⚠️ **2026-11-28** —— TickFlow WS 限额是**每连接 200 个 unique symbol**
        （实测，见 `collector/main.py` 的注释）⇒ 单连接订 20,856 只必然
        `exceeded max 200 symbols` ⇒ **整条流停推**。
        ⇒ 现在由 `collector/main.py` 的**连接池**负责分片，本方法一次只跑一条连接。
        """
        s = self.tf.stream

        @s.on_quotes
        def _q(quotes):
            on_quotes(quotes)

        if on_depth:
            @s.on_depth
            def _d(depths):
                on_depth(depths)

        @s.on_error
        def _e(msg):
            log.error("stream error: %s", msg)

        if symbols:
            s.subscribe("quotes", symbols)
        if depth_symbols:
            s.subscribe("depth", depth_symbols)

        log.info("stream connecting: %d quotes / %d depth symbols",
                 len(symbols or []), len(depth_symbols or []))
        s.connect()

    # ---------------- 标的池 ----------------

    def fetch_universe_symbols(self) -> list[dict]:
        """拉标的清单（代码 + 名称 + 市场）。

        ⚠️ 实测：`tf.instruments.get()` **不接受** `universe` 参数
           （`Instruments.get() got an unexpected keyword argument 'universe'`）
        ⇒ 直接用快照的 `ext.name` 建清单（够用，且省一次请求）。
        """
        out: dict[str, dict] = {}
        for row in self.fetch_universe_quotes():
            sym = row.get("symbol") or ""
            ext = row.get("ext") or {}
            if not sym:
                continue
            out[sym] = {
                "symbol": sym,
                "name": ext.get("name") or "",
                "region": (row.get("region") or "CN").upper(),
                "type": ext.get("type") or "",
            }
        log.info("build symbol list from snapshot: %d", len(out))
        return list(out.values())


# --------------------------------------------------------------------------
# 纯 REST 兜底（WS 断流时用）—— 不用 SDK，直接 HTTP
# --------------------------------------------------------------------------

import json
import urllib.error
import urllib.parse
import urllib.request

# ⭐⭐⭐ **2026-12-01 P0 —— 429（限流）退避重试参数**。
#
# ## 实测
#
# 上游 TickFlow 对「突发」限流 ⇒ `batch 0`（每轮第一个发的）经常撞上
# ⇒ 实测 15 分钟内 181 次 `HTTP Error 429` ⇒ **每轮都丢 50 只**。
#
# ⇒ 429 时**指数退避重试**（1s → 2s → 4s）；其它异常不重试。
REST_MAX_RETRIES = int(os.getenv("TICKFLOW_MAX_RETRIES", "3"))
REST_RETRY_BASE_DELAY = float(os.getenv("TICKFLOW_RETRY_BASE_DELAY", "1.0"))


def rest_universe_quotes(api_key: str = API_KEY, base_url: str = BASE_URL,
                          universes: list[str] | None = None) -> list[dict]:
    """用标准库直接拉全市场快照（不依赖 SDK，更可控）。"""
    us = universes or UNIVERSES
    qs = urllib.parse.urlencode({"universes": ",".join(us)})
    req = urllib.request.Request(
        f"{base_url}/v1/quotes?{qs}",
        headers={
            "x-api-key": api_key,
            "Accept": "application/json",
            "User-Agent": "Mozilla/5.0",
        },
    )
    t0 = time.time()
    with urllib.request.urlopen(req, timeout=120) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    rows = payload.get("data") or []
    log.info("rest_universe_quotes: %d rows in %dms", len(rows), int((time.time() - t0) * 1000))
    return rows


def rest_symbol_quotes(symbols: list[str], api_key: str = API_KEY,
                        base_url: str = BASE_URL) -> list[dict]:
    """⭐⭐⭐ **按需拉取** —— 只拉指定的几个标的（2026-11-30）。

    ## 为什么

    实测（服务器上 curl 直打 TickFlow）：

    | 方式 | 标的数 | 耗时 |
    |---|---|---|
    | `universes=US_Equity` | 12444 | **2.0 ~ 23.2 秒**（抖动 10 倍） |
    | `symbols=AAPL,MSFT,...` | 50 以内 | **0.4 ~ 1.6 秒** |

    ⇒ 「客户在看哪只，我们就拉哪只」⇒ 数据源压力降一个数量级。

    ## ⚠️⚠️ **一次最多 50 个**（实测）

    ```
    n=50  -> 200 OK
    n=60  -> HTTP 400 Bad Request
    ```

    ⇒ **必须分批**（`SYMBOL_BATCH_SIZE = 50`），否则整体 400。

    ## 注意

    ⚠️ 数据源的 `symbols` 参数用的是**数据源代码**（`AAPL.US` / `00700.HK`），
       不是后端码（`gb_aapl` / `hk00700`）⇒ 调用方要先转换。
    """
    syms = [s for s in (symbols or []) if s]
    if not syms:
        return []

    out: list[dict] = []
    for i in range(0, len(syms), SYMBOL_BATCH_SIZE):
        chunk = syms[i:i + SYMBOL_BATCH_SIZE]
        qs = urllib.parse.urlencode({"symbols": ",".join(chunk)})
        req = urllib.request.Request(
            f"{base_url}/v1/quotes?{qs}",
            headers={
                "x-api-key": api_key,
                "Accept": "application/json",
                "User-Agent": "Mozilla/5.0",
            },
        )
        t0 = time.time()
        payload = None
        # ⭐⭐⭐ **2026-12-01 P0 修复 —— 429（限流）必须重试，不能直接丢**。
        #
        # ## 实测症状
        #
        # ```
        # 12:35:58  rest_symbol_quotes batch 0 failed: HTTP Error 429: Too Many Requests
        # 12:36:07  rest_symbol_quotes batch 0 failed: HTTP Error 429
        # 12:36:09  rest_symbol_quotes batch 0 failed: HTTP Error 429
        # 12:36:17  rest_symbol_quotes batch 0 failed: HTTP Error 429
        # 12:36:19  rest_symbol_quotes batch 0 failed: HTTP Error 429
        # ```
        #
        # ⇒ **15 分钟内 181 次** ⇒ 每一轮 `batch 0` 都失败。
        #
        # ## 为什么只有 batch 0 中招
        #
        # `batch 1..9` 每次都成功（50 rows / ~220ms）⇒ 上游限流的是**突发**，
        # 不是总量。而 `batch 0` 是**每轮第一个发的** ⇒ 撞上突发窗口的概率最高。
        #
        # ## 后果
        #
        # `batch 0` = **最新订阅的 50 只**（用户刚打开页面最先要的那批）
        # ⇒ 每 7 秒丢一轮 ⇒ **12% 的按需标的**用户看不到更新。
        #
        # ## 修法
        #
        # 429 ⇒ **指数退避重试**（1s → 2s → 4s）；
        # 其它异常（如 400 参数错）⇒ 仍直接跳过（重试也没用）。
        last_err: Exception | None = None
        for attempt in range(REST_MAX_RETRIES + 1):
            try:
                # ⚠️ **超时给足 120 秒** —— 实测数据源单次请求波动 0.4 ~ 24 秒
                #    （抖动在数据源侧，与请求大小无关）⇒ 60 秒会误杀。
                with urllib.request.urlopen(req, timeout=120) as resp:
                    payload = json.loads(resp.read().decode("utf-8"))
                break
            except urllib.error.HTTPError as e:  # noqa: BLE001
                last_err = e
                if e.code == 429 and attempt < REST_MAX_RETRIES:
                    # ⭐ 限流 ⇒ 退避重试（上游突发窗口通常几秒就过去）
                    delay = REST_RETRY_BASE_DELAY * (2 ** attempt)
                    log.warning(
                        "rest_symbol_quotes batch %d: 429 rate limited, retry %d/%d in %ds",
                        i, attempt + 1, REST_MAX_RETRIES, delay,
                    )
                    time.sleep(delay)
                    continue
                break
            except Exception as e:  # noqa: BLE001
                last_err = e
                break
        if payload is None:
            # ⚠️ **一批失败不影响其它批** ⇒ 降级返回已拿到的
            log.warning("rest_symbol_quotes batch %d failed: %s", i, last_err)
            continue
        rows = payload.get("data") or []
        out.extend(rows)
        log.info(
            "rest_symbol_quotes: batch %d/%d (%d syms) -> %d rows in %dms",
            i // SYMBOL_BATCH_SIZE + 1,
            (len(syms) + SYMBOL_BATCH_SIZE - 1) // SYMBOL_BATCH_SIZE,
            len(chunk), len(rows), int((time.time() - t0) * 1000),
        )
    return out
