"""
行情 WS 推送网关。

## ⚠️ 为什么要「复刻老后端格式」

前端 `src/api/pushParser.ts` 已经能解析老后端的推送结构，取价路径是
`data.data.k.data.price`（**不是** `data.data.k.p`），
并且用 `pre_close` 算涨跌幅、用 `t` 判断推送是否过期。

⇒ 我们**原样复刻**老后端的 `globevent` 结构 ⇒ 前端推送层**一行不改**。

## 消息格式

```json
{
  "actions": "globevent",
  "data": {
    "type": "newKline",
    "data": {
      "s": "sh600519",
      "k": {
        "type": "kline",
        "data": {
          "name": "贵州茅台",
          "price": 1472.36,
          "pre_close": 1469.0,
          "change": 3.36,
          "change_percent": 0.23,
          "ktime": "09:31:05"
        }
      }
    }
  }
}
```

## 订阅协议（兼容前端 `src/api/socket.ts`）

前端发：
```json
{"actions": "sub", "code": "1-usersub", "token": "...", "data": {"action": "sub", "codes": ["sh600519"], "token": "..."}}
```

⇒ 我们只关心 `data.codes`，返回 `{"actions":"sub","data":{"action":"sub","list":[...]}}`。
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import time

import redis.asyncio as aioredis
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
log = logging.getLogger("ws")

REDIS_URL = os.getenv("REDIS_URL", "redis://redis:6379/0")

# ⭐⭐⭐ **批量推送窗口（秒）**（2026-11-30）
#
# ## 为什么
#
# 开盘时 collector 每 5 秒产生 **2441 条**变化 ⇒ 旧实现每条单独一帧
# ⇒ 客户端 parse 2441 次 + 前端 `setLiveQuotes()` 触发 2441 次 `emit()`
# ⇒ **App 整体卡死**。
#
# ## 取值
#
# 200 ms ⇒ 客户端每 200 ms 最多 parse 1 帧 ⇒ 5 秒内最多 25 帧
# ⇒ 相比 2441 帧，降低 **~98%**。
# ⇒ 延迟代价 ≤ 200 ms（对行情刷新完全无感）。
BATCH_WINDOW = float(os.getenv("WS_BATCH_WINDOW", "0.2"))

app = FastAPI(title="HST Market WS")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def to_legacy(q: dict) -> dict:
    """标准快照 → 老后端 `globevent` 格式（前端可直接解析）。"""
    ts = q.get("t") or int(time.time())
    try:
        ktime = time.strftime("%H:%M:%S", time.localtime(ts))
    except (ValueError, OSError):
        ktime = ""
    return {
        "actions": "globevent",
        "data": {
            "type": "newKline",
            "data": {
                "s": q.get("code"),
                "k": {
                    "type": "kline",
                    "data": {
                        "name": q.get("name") or "",
                        "price": q.get("p") or 0,
                        "pre_close": q.get("prev") or 0,
                        "change": q.get("d") or 0,
                        "change_percent": q.get("change") or 0,
                        "ktime": ktime,
                    },
                },
            },
        },
    }


def to_legacy_batch(items: list[dict]) -> dict:
    """⭐⭐⭐ **批量**推送（2026-11-30）—— 一帧带 N 个标的。

    ## 为什么需要（实测数据）

    开盘时 collector 每 5 秒产生 **2441 条**变化（`poll-CN: 5581 rows, 2441 changed`）
    ⇒ 旧实现每条**单独 PUBLISH + 单独 send_json**
    ⇒ **客户端每 5 秒要 parse 2441 个 JSON 帧**
    ⇒ 而前端 `setLiveQuotes()` **每收到一条就调一次 `emit()`**
       ⇒ **2441 次全量重渲染 / 5 秒** ⇒ App 整体卡死。

    ## 新协议

    `actions: "globevent_batch"` + `data.list[]` —— 每项是**单条 `globevent` 的
    `data.data` 部分**（即 `{ type, data: { s, k } }`）。

    ⚠️ **兼容**：前端 `pushParser.parsePushQuotes()` 已支持
       `m.data` 为**数组**的分支（`klineZfb` 格式）⇒ 加一个
       `globevent_batch` 分支即可。
       ⇒ **老客户端不受影响**（它不认识这个 actions ⇒ 忽略）。
    """
    return {
        "actions": "globevent_batch",
        "data": {
            "type": "newKline",
            "list": [
                {
                    "type": "newKline",
                    "data": to_legacy(q)["data"]["data"],
                }
                for q in items
            ],
        },
    }


def to_legacy_depth(d: dict) -> dict:
    """盘口 → 老后端 `globevent`（`k.type == 'depth'`）。

    ⚠️ 前端 `pushParser.ts` 明确跳过 `k.type === 'depth'`（没有价格）
       ⇒ 这条消息前端**不会**用，但保持结构一致以便调试。
    """
    ts = d.get("t") or int(time.time())
    try:
        ktime = time.strftime("%H:%M:%S", time.localtime(ts))
    except (ValueError, OSError):
        ktime = ""
    return {
        "actions": "globevent",
        "data": {
            "type": "newKline",
            "data": {
                "s": d.get("code"),
                "k": {
                    "type": "depth",
                    "data": {
                        "name": "",
                        "ktime": ktime,
                        "bids": d.get("bids") or [],
                        "asks": d.get("asks") or [],
                    },
                },
            },
        },
    }


class Hub:
    """连接管理 + 扇出。"""

    def __init__(self):
        self.clients: dict[str, set[WebSocket]] = {}   # code -> websockets
        self.all: set[WebSocket] = set()
        self.lock = asyncio.Lock()
        # ⭐⭐⭐ **能力协商**（2026-11-30）—— ws -> 能力集合
        #
        # ## 为什么需要
        #
        # `globevent_batch` 是**新协议** ⇒ 老版 APK（没打包新 `pushParser.ts`）
        # **不认识它** ⇒ 收到就丢弃 ⇒ **行情推送对老客户端完全失效**。
        #
        # ⇒ 客户端在订阅消息里带 `data.caps: ['batch']` 表示「我支持批量帧」
        # ⇒ 服务端按连接能力**分别**用不同格式发。
        self.caps: dict[WebSocket, set[str]] = {}

    async def subscribe(self, ws: WebSocket, codes: list[str], caps: set[str] | None = None):
        async with self.lock:
            self.all.add(ws)
            if caps is not None:
                self.caps[ws] = set(caps)
            for c in codes:
                self.clients.setdefault(c, set()).add(ws)

    async def unsubscribe(self, ws: WebSocket, codes: list[str] | None = None):
        async with self.lock:
            if codes:
                for c in codes:
                    s = self.clients.get(c)
                    if s:
                        s.discard(ws)
                        if not s:
                            self.clients.pop(c, None)
            else:
                self.all.discard(ws)
                self.caps.pop(ws, None)

    async def broadcast(self, payload: dict, code: str | None = None):
        if code:
            targets = list(self.clients.get(code, ()))
        else:
            targets = list(self.all)
        if not targets:
            return 0
        dead = []
        for ws in targets:
            try:
                await ws.send_json(payload)
            except Exception:  # noqa: BLE001
                dead.append(ws)
        if dead:
            async with self.lock:
                for ws in dead:
                    self.all.discard(ws)
                    for s in self.clients.values():
                        s.discard(ws)
        return len(targets)

    async def broadcast_batch(self, items: list[dict]):
        """⭐⭐⭐ **批量扇出**（2026-11-30）—— 一帧带 N 个标的。

        ## 为什么

        开盘时 collector 每 5 秒产生 **2441 条**变化 ⇒ 旧实现每条单独
        `send_json` ⇒ 客户端要 parse 2441 个 JSON 帧，
        且前端 `setLiveQuotes()` **每条都 `emit()`** ⇒ 2441 次全量重渲染
        ⇒ **App 整体卡死**。

        ## 怎么做的

        1. **按 code 分组** —— 每个客户端只收自己订阅的标的；
        2. **每客户端一帧** —— `globevent_batch`（前端一次 parse 全部）。

        ⇒ 客户端 parse 次数从 **2441 → 1**，重渲染从 2441 次 → 1 次。

        ## ⚠️ **老客户端兼容**（2026-11-30）

        老版 APK **不认识 `globevent_batch`** ⇒ 收到会丢弃 ⇒ 推送全废。
        ⇒ 服务端按连接能力**分别**发：
        - 支持批量（`caps` 含 `batch`）⇒ **一帧** `globevent_batch`；
        - 不支持 ⇒ 回退到**每条一帧** `globevent`（老行为，至少能用）。
        """
        if not items:
            return 0
        # ⭐ **按 code 分组**（客户端只订自己关心的标的）
        by_code: dict[str, list[dict]] = {}
        for it in items:
            code = it.get("code")
            if not code:
                continue
            by_code.setdefault(code, []).append(it)

        sent = 0
        dead: list[WebSocket] = []
        for ws in list(self.all):
            # 该客户端订阅的、这一批里有的标的
            mine: list[dict] = []
            for code, lst in by_code.items():
                if ws in self.clients.get(code, ()):
                    mine.extend(lst)
            if not mine:
                continue
            try:
                if "batch" in self.caps.get(ws, set()):
                    # ⭐ 新客户端 ⇒ **一帧**带全部
                    await ws.send_json(to_legacy_batch(mine))
                else:
                    # ⚠️ **老客户端** ⇒ 回退到每条一帧（老行为）
                    for it in mine:
                        await ws.send_json(to_legacy(it))
                sent += len(mine)
            except Exception:  # noqa: BLE001
                dead.append(ws)

        if dead:
            async with self.lock:
                for ws in dead:
                    self.all.discard(ws)
                    self.caps.pop(ws, None)
                    for s in self.clients.values():
                        s.discard(ws)
        return sent


hub = Hub()


@app.websocket("/api")
async def ws_endpoint(ws: WebSocket):
    """行情推送连接（路径 `/api` —— 与老后端一致，前端 `socket.ts` 不用改端口路径）。"""
    await ws.accept()
    log.info("ws connected (total=%d)", len(hub.all))

    try:
        # 前端连上后会发订阅消息
        while True:
            try:
                raw = await ws.receive_text()
            except (WebSocketDisconnect, RuntimeError):
                break

            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                continue

            actions = msg.get("actions") or msg.get("action") or ""
            data = msg.get("data") or {}
            rpc_code = msg.get("code")

            if actions == "ping":
                await ws.send_json({"actions": "pong", "msg": "ok"})
                continue

            # ⚠️⚠️ **兼容老后端的 RPC 形式**（前端 `src/api/socket.ts` 用）
            #   前端发的是 `actions: "/user/sub"` + `data.action: "sub"` + `data.codes`
            #   ⇒ 这里要识别这种形式，并**回带 `code`**（前端按 code 匹配 RPC 响应）
            rpc_action = data.get("action") or ""
            if actions in ("/user/sub", "/user/unsub", "/kline/sub"):
                actions = rpc_action or ("sub" if actions.endswith("sub") else "unsub")

            if actions in ("sub", "unsub"):
                codes = data.get("codes") or []
                codes = [str(c) for c in codes if c]
                if actions == "sub":
                    # ⭐⭐⭐ **能力协商**（2026-11-30）
                    #
                    # 客户端带 `data.caps: ['batch']` ⇒ 支持 `globevent_batch`
                    # ⇒ 服务端给它批量帧；**不带** ⇒ 老客户端 ⇒ 回退每条一帧。
                    caps_raw = data.get("caps")
                    caps = {str(c) for c in caps_raw} if isinstance(caps_raw, list) else None
                    await hub.subscribe(ws, codes, caps=caps)
                    if caps:
                        log.info("ws caps: %s", sorted(caps))
                else:
                    await hub.unsubscribe(ws, codes)
                resp = {
                    "actions": actions,
                    "code": rpc_code,
                    "data": {
                        "action": actions,
                        "list": [{"code": c, "subscribed": actions == "sub"} for c in codes],
                    },
                }
                # ⚠️ 前端 RPC 需要 `data.code` / `data.message` 结构
                if rpc_code:
                    resp["data"] = {
                        "code": 0,
                        "message": "ok",
                        "data": resp["data"],
                    }
                await ws.send_json(resp)
                log.info("ws %s: %d codes (total=%d)", actions, len(codes), len(hub.all))
                continue

            # 未识别的消息 ⇒ 回一个空响应，避免客户端超时
            await ws.send_json({"actions": actions or "unknown", "msg": "ok"})

    except WebSocketDisconnect:
        pass
    except Exception as e:  # noqa: BLE001
        log.debug("ws error: %s", e)
    finally:
        await hub.unsubscribe(ws)
        log.info("ws disconnected (total=%d)", len(hub.all))


async def pubsub_loop():
    """订阅 Redis Pub/Sub → 扇出给客户端。

    ⭐⭐⭐ **2026-11-30 —— 批量扇出（修「App 整体卡死」）**

    ## 症状

    开盘时 collector 每 5 秒产生 **2441 条**变化
    ⇒ 旧实现每条**单独** `send_json`
    ⇒ 客户端每 5 秒要 **parse 2441 个 JSON 帧**
    ⇒ 而前端 `setLiveQuotes()` **每收到一条就 `emit()` 一次**
    ⇒ **2441 次全量重渲染 / 5 秒** ⇒ App 整体卡死。

    ## 修法

    **攒批** —— 把一个窗口内（默认 **200 ms**）收到的所有 quote 合并成
    **一帧** `globevent_batch` 发出 ⇒ 客户端 parse 次数从 2441 降到 ~1。

    ⚠️ **延迟代价**：多等最多 200 ms ⇒ 对行情刷新完全无感。
    ⚠️ **盘口不走批量** —— 盘口必须**最新**（用户正在看的那只票）⇒ 立即发。
    """
    r = aioredis.from_url(REDIS_URL, encoding="utf-8", decode_responses=True)
    pubsub = r.pubsub()
    await pubsub.subscribe("md:ch:quotes", "md:ch:depth")
    log.info("pubsub subscribed: md:ch:quotes, md:ch:depth")

    # ---- 批量缓冲 ----
    batch: list[dict] = []
    last_flush = time.monotonic()

    async def flush_batch():
        """把缓冲的 quotes 合并成一帧发出。"""
        nonlocal batch, last_flush
        if not batch:
            return
        items, batch = batch, []
        last_flush = time.monotonic()
        # ⚠️ 一次 `send_json`（而不是 N 次）⇒ 客户端只 parse 一次
        await hub.broadcast_batch(items)

    while True:
        try:
            msg = await pubsub.get_message(ignore_subscribe_messages=True, timeout=0.05)
            now = time.monotonic()

            if msg is not None:
                channel = msg.get("channel")
                data = msg.get("data")
                if data:
                    try:
                        payload = json.loads(data)
                    except json.JSONDecodeError:
                        payload = None
                    if payload:
                        if channel == "md:ch:quotes":
                            batch.append(payload)
                        elif channel == "md:ch:depth":
                            # ⚠️ 盘口**立即发**（不能等批量窗口）
                            await hub.broadcast(to_legacy_depth(payload), code=payload.get("code"))

            # ⭐ 到点 ⇒ 刷批
            if batch and (now - last_flush) >= BATCH_WINDOW:
                await flush_batch()
            elif not batch:
                await asyncio.sleep(0.005)

        except asyncio.CancelledError:
            break
        except Exception as e:  # noqa: BLE001
            log.warning("pubsub loop error: %s", e)
            await asyncio.sleep(1)


@app.on_event("startup")
async def startup():
    asyncio.create_task(pubsub_loop())
    log.info("market ws gateway ready")


@app.get("/health")
async def health():
    return {"code": 0, "data": {"status": "ok", "clients": len(hub.all),
                                "symbols": len(hub.clients)}}
