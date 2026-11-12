#!/bin/bash
K=/www/wwwroot/159.75.129.77_88
MY="mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N 159_75_129_77_88"

echo "===== 1. 全部 API 路由（后端实际暴露的）====="
grep -oE "Route::[a-z]+\('[^']+'[^;]*" $K/app/api/route/app.php 2>/dev/null | sed -E "s/Route::[a-z]+\('//" | cut -d"'" -f1 | sort -u | head -120

echo
echo "===== 2. 充值审批（谁在审？入账逻辑）====="
grep -rn "recharge_order\|RechargeOrder" $K/app/api/ --include=*.php -l 2>/dev/null | head -10
echo "--- 审核通过时怎么加钱包 ---"
grep -rn "status.*=.*1\|approve\|审核通过" $K/app/api/controller/Fund.php | head -20

echo
echo "===== 3. netDeposit 怎么算 ====="
grep -rn "netDeposit" $K/app/api/ --include=*.php | head -10

echo
echo "===== 4. part_user_fiat_wallet / part_user_wallet 结构 ====="
$MY -e "SHOW CREATE TABLE part_user_fiat_wallet\G" 2>/dev/null | grep -v Warning | head -30
$MY -e "SHOW CREATE TABLE part_user_wallet\G" 2>/dev/null | grep -v Warning | head -30

echo
echo "===== 5. part_trade_perm_apply 结构 ====="
$MY -e "SHOW CREATE TABLE part_trade_perm_apply\G" 2>/dev/null | grep -v Warning | head -25

echo
echo "===== 6. part_user_account 结构 ====="
$MY -e "SHOW CREATE TABLE part_user_account\G" 2>/dev/null | grep -v Warning | head -30
