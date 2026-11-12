#!/bin/bash
K=/www/wwwroot/159.75.129.77_88
echo "===== extend/part/module/libs/Emcode.php : emailVerify + email ====="
grep -n "function emailVerify" -A 30 $K/extend/part/module/libs/Emcode.php
echo "-----"
grep -n "function email\b" -A 60 $K/extend/part/module/libs/Emcode.php | head -80
echo "-----"
grep -n "function getContent\|function getTitle" -A 25 $K/extend/part/module/libs/Emcode.php | head -60
