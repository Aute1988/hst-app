#!/bin/bash
K=/www/wwwroot/159.75.129.77_88
MY="mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N 159_75_129_77_88"

echo "===== 1. UserFiatWallet model 用的表 + currency 映射 ====="
cat $K/app/api/model/UserFiatWallet.php

echo
echo "===== 2. Fund.php 的 fiatWallet() / self::WALLETS ====="
grep -n "WALLETS\|function fiatWallet" -A 25 $K/app/api/controller/Fund.php | head -60

echo
echo "===== 3. part_fiat_currency 数据（币种ID）====="
$MY -e "SHOW CREATE TABLE part_fiat_currency\G" 2>/dev/null | grep -v Warning | head -25
$MY -e "SELECT * FROM part_fiat_currency LIMIT 10;" 2>/dev/null | grep -v Warning

echo
echo "===== 4. part_user_wallet 现有数据（cid 对应 part_kline）====="
$MY -e "SELECT id,user_id,cid,name,money,dzmoney,type FROM part_user_wallet LIMIT 10;" 2>/dev/null | grep -v Warning
echo "--- part_kline（代币表）---"
$MY -e "SHOW TABLES LIKE 'part_kline%';" 2>/dev/null | grep -v Warning
$MY -e "SELECT id,code,name FROM part_kline LIMIT 10;" 2>/dev/null | grep -v Warning
