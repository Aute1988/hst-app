#!/bin/bash
K=/www/wwwroot/159.75.129.77_88

echo "===== 1. calcNetDepositCNY 实现 ====="
grep -n "function calcNetDepositCNY" -A 40 $K/app/api/controller/TradePerm.php

echo
echo "===== 2. GET /fund/wallet 实现 ====="
grep -n "function wallet" -A 70 $K/app/api/controller/Fund.php | head -90

echo
echo "===== 3. Account.php riskAssessment 完整 ====="
sed -n '186,240p' $K/app/api/controller/Account.php

echo
echo "===== 4. bank-cards 绑定逻辑（用 part_bank 还是 part_user_bank_card）====="
sed -n '134,186p' $K/app/api/controller/Account.php
