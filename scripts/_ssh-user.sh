#!/bin/bash
K=/www/wwwroot/159.75.129.77_88

echo "===== 1. User.php: channels / messages / earnings-remind ====="
grep -n "function channels\|function updateChannels\|function messages\|function readAll\|function markRead\|function earningsRemind\|function addEarningsRemind\|function delEarningsRemind\|function updateEarningsRemind" $K/app/api/controller/User.php

echo
echo "===== 2. channels 实现 ====="
grep -n "function channels" -A 40 $K/app/api/controller/User.php | head -50

echo
echo "===== 3. earningsRemind 实现 ====="
grep -n "function earningsRemind" -A 55 $K/app/api/controller/User.php | head -70

echo
echo "===== 4. Watch.php watchlist PUT（存储口径）====="
grep -n "function\|gb_\|toFront\|toDisplay\|SecurityCodeService" $K/app/api/controller/Watch.php | head -40
