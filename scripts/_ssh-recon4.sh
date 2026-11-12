#!/bin/bash
echo "===== docker ps -a ====="
docker ps -a --format "table {{.Names}}\t{{.Image}}\t{{.Status}}" 2>&1 | head -20

echo
echo "===== 本机 mysql 客户端 ====="
which mysql mysqldump 2>/dev/null
mysql --version 2>/dev/null

echo
echo "===== 本机 mysql 直连（3306 已在监听）====="
mysql -uroot -pMySecurePassword123 -N -e "
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, COLUMN_DEFAULT
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA='my_tp8_db' AND COLUMN_NAME LIKE '%fx%'
ORDER BY TABLE_NAME;" 2>&1 | head -30

echo
echo "===== 充值/提现表结构 ====="
mysql -uroot -pMySecurePassword123 -N -e "
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA='my_tp8_db' AND (TABLE_NAME LIKE '%deposit%' OR TABLE_NAME LIKE '%fabi%' OR TABLE_NAME LIKE '%wallet%')
ORDER BY TABLE_NAME, ORDINAL_POSITION;" 2>&1 | head -70

echo
echo "===== 业务表清单 ====="
mysql -uroot -pMySecurePassword123 -N -e "
SELECT TABLE_NAME, TABLE_ROWS FROM information_schema.TABLES
WHERE TABLE_SCHEMA='my_tp8_db' ORDER BY TABLE_NAME;" 2>&1 | head -60
