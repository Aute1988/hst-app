#!/bin/bash
echo "===== /etc/hosts（internal-mysql 映射？）====="
cat /etc/hosts

echo
echo "===== .env 原始字节（看 DB_PASS 行有没有换行问题）====="
sed -n '/DB_USER/,$p' /www/wwwroot/159.75.129.77_88/.env | cat -A | head -12

echo
echo "===== 试 TCP 连接 ====="
for h in 127.0.0.1 internal-mysql localhost; do
  for p in 'MySecurePassword123' 'aCx5yeKfajRiYGkd'; do
    if mysql -h "$h" -uroot -p"$p" -N -e "SELECT 1" >/dev/null 2>&1; then
      echo "✅ 可连 host=$h pass=$p"
    fi
  done
done

echo
echo "===== panel databases.json / default.db ====="
python3 - <<'PY'
import sqlite3, json, os
for db in ['/www/server/panel/data/default.db']:
    try:
        c = sqlite3.connect(db)
        for t in ['config','databases']:
            try:
                rows = c.execute(f"select * from {t}").fetchall()
                print(t, json.dumps(rows, ensure_ascii=False)[:600])
            except Exception as e:
                print(t, 'ERR', e)
    except Exception as e:
        print('ERR', e)
PY

echo
echo "===== mysql 错误日志（找 root 账号信息）====="
tail -30 /www/server/data/VM-0-7-centos.err 2>/dev/null | head -30
