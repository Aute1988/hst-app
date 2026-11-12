#!/bin/bash
MY="mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N 159_75_129_77_88"

echo "===== SHOW DATABASES ====="
mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N -e "SHOW DATABASES;" 2>&1 | grep -v Warning

echo
echo "===== 表清单 ====="
$MY -e "SHOW TABLES;" 2>&1 | grep -v Warning | head -80

echo
echo "===== fx_time 列定义（关键）====="
$MY -e "
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, COLUMN_DEFAULT
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA='159_75_129_77_88' AND COLUMN_NAME LIKE '%fx%'
ORDER BY TABLE_NAME;" 2>&1 | grep -v Warning | head -30

echo
echo "===== create_time 等时间列类型 ====="
$MY -e "
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA='159_75_129_77_88'
  AND TABLE_NAME IN ('part_deposit','part_fabi','part_wallet','part_user')
ORDER BY TABLE_NAME, ORDINAL_POSITION;" 2>&1 | grep -v Warning | head -80
