#!/usr/bin/env bash
# ============================================================
# 港美股分钟 K 线 —— **每日增量沉淀**（开机自启 + 每日定时）
#
# 作用：
#   ① 补周末 / 停牌 / 断网造成的历史缺口
#   ② 让 1 分钟线（Yahoo 免费源上限 7 天）一天天变深
#      5/15/30 分钟线（上限 85 天）同理
#
# 关键：用 --incremental 只处理「最新 K 线落后 30h 以上」的标的
#       ⇒ 平时几乎秒退（无脏活），缺口的才真去拉
#
# 周期安排（错开跑，避免同时打爆上游）：
#   06:10  1m    （30 分钟新鲜度阈值 → 补昨天的）
#   06:40  5m
#   07:10  15m
#   07:40  30m
#   08:10  60m   （2 年深度，每日增量意义小，但补缺口）
# ============================================================
set -u

LOG_DIR=/var/log/md-backfill
mkdir -p "$LOG_DIR"
cd /opt/market-backend || exit 1

# 等待 postgres / redis 健康
for i in $(seq 1 60); do
  if docker inspect --format '{{.State.Health.Status}}' md-postgres 2>/dev/null | grep -q healthy; then
    break
  fi
  sleep 10
done
sleep 5

run_period () {
  local P="$1"; shift
  local GAP="$1"; shift
  local OUT="$LOG_DIR/${P}-$(date +%Y%m%d).log"
  echo "=== [$(date '+%F %T')] START $P (gap=${GAP}h) ===" >> "$OUT"
  docker compose --profile tools run --rm --name "md-bf-${P}" \
    backfill_hkus_minutes \
      --period "$P" --markets HK,US \
      --incremental --gap-hours "$GAP" \
      --concurrency 10 --rate 8.0 >> "$OUT" 2>&1
  echo "=== [$(date '+%F %T')] END $P rc=$? ===" >> "$OUT"
}

# ⚠️ gap-hours 依据各周期的「合理新鲜度」设定：
#   1m  : 30h（隔一个交易日就要补）
#   5m+ : 30h（同上）
#   60m : 48h（周末跨 2 天）
run_period 1m  30
run_period 5m  30
run_period 15m 30
run_period 30m 30
run_period 60m 48

echo "=== [$(date '+%F %T')] ALL_DONE ===" >> "$LOG_DIR/daily.log"
