#!/bin/bash
echo "===== panel default.db 里的 mysql_root / databases ====="
sqlite3 /www/server/panel/data/default.db "select mysql_root from config;" 2>/dev/null
sqlite3 /www/server/panel/data/default.db "select name,username,password,accept from databases;" 2>/dev/null

echo
echo "===== app 的 database 配置（真正生效的）====="
cat /www/wwwroot/159.75.129.77_88/config/database.php 2>/dev/null | grep -vE "^\s*\*|^\s*//" | head -40

echo
echo "===== runtime 里缓存的配置（真实生效）====="
find /www/wwwroot/159.75.129.77_88/runtime -name "*.php" -path "*cache*" 2>/dev/null | head -10
grep -rhoE "'(hostname|database|username|password)'\s*=>\s*'[^']*'" /www/wwwroot/159.75.129.77_88/runtime/ 2>/dev/null | sort -u | head -20

echo
echo "===== 试连接（用 panel 里的密码）====="
for p in $(sqlite3 /www/server/panel/data/default.db "select mysql_root from config;" 2>/dev/null) MySecurePassword123 root 123456; do
  if [ -n "$p" ]; then
    if mysql -uroot -p"$p" -N -e "SELECT 1" >/dev/null 2>&1; then echo "✅ root 密码可用: $p"; break; fi
  fi
done

echo
echo "===== mysql 用户列表 ====="
mysql -uroot -pMySecurePassword123 -N -e "select user,host from mysql.user" 2>&1 | head -10
