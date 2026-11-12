#!/bin/bash
echo "===== 找 mysql 真实密码 ====="
for f in /www/server/panel/config/config.json /www/server/panel/data/default.db /root/.my.cnf /www/server/panel/config/*.json; do
  [ -f "$f" ] && echo "--- $f ---" && grep -oiE '"[^"]*mysql[^"]*"|password[^,}]*' "$f" 2>/dev/null | head -5
done

echo
echo "===== mysqld 启动参数 ====="
ps aux | grep mysqld | grep -v grep | head -3
echo "--- /etc/my.cnf ---"
cat /etc/my.cnf 2>/dev/null | head -30
cat /etc/my.cnf.d/*.cnf 2>/dev/null | head -20

echo
echo "===== 试几个常见 root 密码 ====="
for p in MySecurePassword123 root 123456 hst123 hst2026 admin password mysql; do
  if mysql -uroot -p"$p" -N -e "SELECT 1" >/dev/null 2>&1; then echo "✅ 密码: $p"; break; fi
done

echo
echo "===== app 实际连的库（配置里 host=internal-mysql 说明是 docker）====="
docker ps -a 2>&1 | head -10
echo "--- 所有容器 ---"
docker ps -a --format '{{.Names}} | {{.Image}} | {{.Status}} | {{.Ports}}' 2>&1 | head -20
