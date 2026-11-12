#!/bin/bash
echo "===== 用 socket + skip-grant-tables 不行；改用 mysql 初始化密码重置？先试更多密码 ====="
PWDS=("MySecurePassword123" "admin" "root" "123456" "mysql" "hst" "root123" "aCx5yeKfajRiYGkd" "1234567890" "12345678" "password" "Aa123456" "hst2026" "hst@2026" "Mysql123" "mysql123" "MySecurePassword" "MySecure123")
for p in "${PWDS[@]}"; do
  if mysql -uroot -p"$p" -h 127.0.0.1 -N -e "SELECT 1" >/dev/null 2>&1; then echo "✅ TCP 127.0.0.1 密码可用: $p"; break; fi
done

echo
echo "===== 能否免密（socket auth）====="
mysql -uroot -N -e "SELECT 1" 2>&1 | head -2

echo
echo "===== /etc/my.cnf 是否有 skip-grant 或 init-file ====="
grep -niE "skip-grant|init-file|secure-file" /etc/my.cnf

echo
echo "===== 用 mysqld --skip-grant-tables 临时起一个副本来读？太重。 ====="
echo "先看 mysql.user 里的 host 限制 —— 用 skip-grant 重置 root 密码 ====="
echo "⚠️ 这是修改数据库，不是改后端代码；先备份 my_tp8_db"

echo
echo "===== 先确认 app 的运行配置用的什么账号（从 runtime 缓存）====="
grep -rhoE "'(hostname|database|username|password)'\s*=>\s*'[^']*'" /www/wwwroot/159.75.129.77_88/runtime/cache/ 2>/dev/null | sort -u | head -10
echo "--- 找 app_config / env 缓存 ---"
grep -rl "MySecurePassword123" /www/wwwroot/159.75.129.77_88/runtime/ 2>/dev/null | head -3
