#!/bin/bash
K=/www/wwwroot/159.75.129.77_88
MY="mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N 159_75_129_77_88"

echo "===== 1. 跟账户/钱包/权限有关的表 ====="
$MY -e "SHOW TABLES;" 2>/dev/null | grep -v Warning | grep -iE "smrz|account|wallet|money|perm|trade|broker|bank"

echo
echo "===== 2. part_account_open 表结构 ====="
$MY -e "SHOW CREATE TABLE part_account_open\G" 2>/dev/null | grep -v Warning | head -50

echo
echo "===== 3. part_user 相关表（实名/钱包）====="
$MY -e "SHOW TABLES LIKE 'part_user%';" 2>/dev/null | grep -v Warning

echo
echo "===== 4. UserSmrz 用的表 ====="
grep -nE "getTable|setTable|protected \\\$name|protected \\\$table" $K/app/api/model/UserSmrz.php | head -5
grep -nE "getTable|protected \\\$name|protected \\\$table" $K/app/api/model/AccountOpen.php | head -5
grep -rn "class UserWallet\|protected \$name\|protected \$table" $K/app/api/model/UserWallet.php 2>/dev/null | head -5

echo
echo "===== 5. 钱包表（按 model 名找）====="
ls $K/app/api/model/ | head -60
