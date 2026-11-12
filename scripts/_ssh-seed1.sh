#!/bin/bash
K=/www/wwwroot/159.75.129.77_88
MY="mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N 159_75_129_77_88"

echo "===== 1. 重启 Socket（恢复 cron 本来的设计状态）====="
cd $K && /www/server/php/82/bin/php think gateway start 2>&1 | tail -20
sleep 4
echo "--- 状态 ---"
cd $K && /www/server/php/82/bin/php think gateway status 2>&1 | tail -15
echo "--- 端口 ---"
(ss -tlnp 2>/dev/null || netstat -tlnp 2>/dev/null) | grep -E ':(2348|200[0-9])\b' || echo "仍未监听"

echo
echo "===== 2. 开户相关表结构 ====="
for t in part_user_smrz part_account_open part_user_wallet part_fiat_money_log part_trade_permission; do
  echo "--- $t ---"
  $MY -e "SHOW TABLES LIKE '$t';" 2>/dev/null | grep -v Warning
done

echo
echo "===== 3. 所有跟 smrz / account_open / wallet 相关的表 ====="
$MY -e "SHOW TABLES;" 2>/dev/null | grep -v Warning | grep -iE "smrz|account|wallet|money|permission|trade"

echo
echo "===== 4. part_user 表里测试账号 ====="
$MY -e "SHOW TABLES LIKE 'part_user%';" 2>/dev/null | grep -v Warning
