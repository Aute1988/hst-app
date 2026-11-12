#!/bin/bash
# ⭐ 只读 SQL 探针（不改任何后端代码，只执行 SELECT）
DB="mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N my_tp8_db"

echo "===== 库列表 ====="
mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N -e "SHOW DATABASES;" 2>/dev/null

echo
echo "===== 表清单 + 行数 ====="
$DB -e "
SELECT TABLE_NAME, TABLE_ROWS, ENGINE FROM information_schema.TABLES
WHERE TABLE_SCHEMA='my_tp8_db' ORDER BY TABLE_NAME;" 2>/dev/null | head -80

echo
echo "===== 前缀 part_ 的表（app 真正用的）====="
$DB -e "
SELECT TABLE_NAME, TABLE_ROWS FROM information_schema.TABLES
WHERE TABLE_SCHEMA='my_tp8_db' AND TABLE_NAME LIKE 'part\_%'
ORDER BY TABLE_NAME;" 2>/dev/null | head -60

echo
echo "===== fx_time 列定义（关键）====="
$DB -e "
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, COLUMN_DEFAULT, COLUMN_COMMENT
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA='my_tp8_db' AND COLUMN_NAME LIKE '%fx%'
ORDER BY TABLE_NAME;" 2>/dev/null | head -30

echo
echo "===== 时间列类型对比（create_time / update_time）====="
$DB -e "
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA='my_tp8_db'
  AND (TABLE_NAME LIKE '%deposit%' OR TABLE_NAME LIKE '%fabi%' OR TABLE_NAME LIKE '%wallet%')
ORDER BY TABLE_NAME, ORDINAL_POSITION;" 2>/dev/null | head -70
