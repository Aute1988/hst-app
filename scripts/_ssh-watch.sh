#!/bin/bash
K=/www/wwwroot/159.75.129.77_88
echo "===== Watch.php watchlist() 45-90 ====="
sed -n '45,90p' $K/app/api/controller/Watch.php

echo
echo "===== addWatch 87-107 ====="
sed -n '87,107p' $K/app/api/controller/Watch.php

echo
echo "===== removeWatch 158-183 ====="
sed -n '158,183p' $K/app/api/controller/Watch.php

echo
echo "===== part_user_message 表结构 ====="
mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N 159_75_129_77_88 -e "SHOW CREATE TABLE part_user_message\G" 2>/dev/null | grep -v Warning | head -30

echo
echo "===== part_earnings_remind 表结构 ====="
mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N 159_75_129_77_88 -e "SHOW CREATE TABLE part_earnings_remind\G" 2>/dev/null | grep -v Warning | head -30

echo
echo "===== Remind 控制器 earningsAdd ====="
grep -n "function earningsAdd" -A 45 $K/app/api/controller/Remind.php | head -55
