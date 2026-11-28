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

    async def subscribe(self, ws: WebSocket, codes: list[str]):
        async with self.lock:
            self.all.add(ws)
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
                    await hub.subscribe(ws, codes)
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
    """订阅 Redis Pub/Sub → 扇出给客户端。"""
    r = aioredis.from_url(REDIS_URL, encoding="utf-8", decode_responses=True)
    pubsub = r.pubsub()
    await pubsub.subscribe("md:ch:quotes", "md:ch:depth")
    log.info("pubsub subscribed: md:ch:quotes, md:ch:depth")

    while True:
        try:
            msg = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
            if msg is None:
                await asyncio.sleep(0.01)
                continue
            channel = msg.get("channel")
            data = msg.get("data")
            if not data:
                continue
            try:
                payload = json.loads(data)
            except json.JSONDecodeError:
                continue

            if channel == "md:ch:quotes":
                await hub.broadcast(to_legacy(payload), code=payload.get("code"))
            elif channel == "md:ch:depth":
                await hub.broadcast(to_legacy_depth(payload), code=payload.get("code"))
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
