#!/bin/bash
echo "===== 试 panel 的 mysql_root = admin ====="
mysql -uroot -padmin -N -e "SELECT VERSION();" 2>&1 | head -3

echo
echo "===== 若成功：fx_time 列定义 ====="
mysql -uroot -padmin -N -e "
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, COLUMN_DEFAULT
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA='my_tp8_db' AND COLUMN_NAME LIKE '%fx%'
ORDER BY TABLE_NAME;" 2>&1 | head -30

echo
echo "===== 业务表清单（含行数）====="
mysql -uroot -padmin -N -e "
SELECT TABLE_NAME, TABLE_ROWS FROM information_schema.TABLES
WHERE TABLE_SCHEMA='my_tp8_db' ORDER BY TABLE_NAME;" 2>&1 | head -70

echo
echo "===== 全库列表 ====="
mysql -uroot -padmin -N -e "SHOW DATABASES;" 2>&1 | head -20
