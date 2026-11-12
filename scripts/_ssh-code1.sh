#!/bin/bash
K=/www/wwwroot/159.75.129.77_88

echo "===== 1. SmrzAuditService（审核通过逻辑）====="
cat $K/app/api/service/SmrzAuditService.php

echo
echo "===== 2. Account.php 里 risk-assessment / bank-cards 的关键逻辑 ====="
grep -n "risk\|bank-card\|bankCard\|smrz_status\|open_step\|opened\|trade_perm" $K/app/api/controller/Account.php | head -50
