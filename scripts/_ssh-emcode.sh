#!/bin/bash
K=/www/wwwroot/159.75.129.77_88
echo "===== 找 Emcode 类 ====="
find $K/vendor $K/extend -iname "Emcode*.php" 2>/dev/null | head -5
find $K -iname "Emcode*.php" -not -path "*/runtime/*" 2>/dev/null | head -5

echo
echo "===== Emcode.php 内容 ====="
F=$(find $K -iname "Emcode.php" -not -path "*/runtime/*" 2>/dev/null | head -1)
echo "FILE: $F"
cat "$F" 2>/dev/null | head -160
