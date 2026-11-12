#!/bin/bash
K=/www/wwwroot/159.75.129.77_88

echo "===== 1. Fund.php 里 fxTime 的来源（充值）====="
sed -n '180,240p' $K/app/api/controller/Fund.php | grep -nE "fxTime|fxRate|amountCNY|CurrencyRate" 

echo
echo "----- Fund.php 完整 fxTime 上下文 -----"
grep -n "fxTime" $K/app/api/controller/Fund.php
grep -n "fxTime" $K/app/api/service/FiatDepositService.php

echo
echo "===== 2. FiatDepositService.php 100-130 ====="
sed -n '100,130p' $K/app/api/service/FiatDepositService.php

echo
echo "===== 3. CurrencyRate::rate 实现 ====="
grep -rn "function rate" $K/app/api/ 2>/dev/null | head -5

echo
echo "===== 4. part_recharge_order 完整表结构 ====="
mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N 159_75_129_77_88 -e "
SHOW CREATE TABLE part_recharge_order\G" 2>/dev/null | grep -v Warning | head -40

echo
echo "===== 5. Socket(2348) 启动方式 ====="
cat $K/config/gateway_worker.php
echo "--- workerman 目录 ---"
ls -la $K/vendor/workerman/ | head -20
echo "--- 有没有 start.php / server.php ---"
find $K -maxdepth 4 \( -name "start.php" -o -name "server.php" \) -not -path "*/vendor/*" 2>/dev/null | head -10
echo "--- workerman.log 尾部 ---"
tail -20 $K/vendor/workerman/workerman.log 2>/dev/null
