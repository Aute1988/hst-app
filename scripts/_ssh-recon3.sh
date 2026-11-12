#!/bin/bash
echo "===== MySQL 容器 ====="
docker ps --format "table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}" 2>/dev/null | head -20

echo
echo "===== fx_time 列定义（充值相关表）====="
docker exec tp8_mysql mysql -uroot -pMySecurePassword123 -N -e "
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA='my_tp8_db' AND COLUMN_NAME LIKE '%fx%'
ORDER BY TABLE_NAME;" 2>&1 | head -40

echo
echo "===== create_time / 时间列类型对比 ====="
docker exec tp8_mysql mysql -uroot -pMySecurePassword123 -N -e "
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA='my_tp8_db'
  AND TABLE_NAME LIKE '%deposit%' OR TABLE_NAME LIKE '%fabi%'
ORDER BY TABLE_NAME, ORDINAL_POSITION;" 2>&1 | head -60

echo
echo "===== 时间戳 2026000 的来源：grep YEAR( ====="
grep -rn "YEAR(" /www/wwwroot/159.75.129.77_88/app/api/ 2>/dev/null | head -20

echo
echo "===== 2348 workerman 进程 & 启动脚本 ====="
ls -la /www/wwwroot/159.75.129.77_88/config/gateway_worker.php
ps aux | grep -i "php" | grep -v fpm | grep -v grep | head -10
echo "--- systemd/supervisor 里的 2348 ---"
grep -rl "2348" /etc/systemd/system/ /www/server/panel/plugin/ 2>/dev/null | head -5
cat /www/server/panel/plugin/supervisor/etc/*.ini 2>/dev/null | head -20
ls /www/server/panel/plugin/ 2>/dev/null | head -20
