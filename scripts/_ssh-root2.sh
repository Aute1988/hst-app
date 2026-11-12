#!/bin/bash
K=/www/wwwroot/159.75.129.77_88

echo "===== 1. 宝塔 cron 脚本内容（哪个负责 workerman）====="
for f in /www/server/cron/3ab48c27ec99cb9787749c362afae517 /www/server/cron/a1896a00abc83c0424f614443036b582; do
  echo "--- $f ---"
  head -30 "$f" 2>/dev/null
done

echo
echo "===== 2. 宝塔计划任务列表 ====="
sqlite3 /www/server/panel/data/default.db "select id,name,type,where1,where_hour,where_minute,sBody from crontab;" 2>/dev/null | head -20

echo
echo "===== 3. workerman 启动命令怎么跑的（历史日志开头）====="
head -40 $K/vendor/workerman/workerman.log 2>/dev/null

echo
echo "===== 4. 2348 现在通不通 ====="
(ss -tlnp 2>/dev/null || netstat -tlnp 2>/dev/null) | grep -E ':(2348|1236)\b' || echo "2348 未监听"
echo "--- 2000-2010（gateway 内部端口）---"
(ss -tlnp 2>/dev/null || netstat -tlnp 2>/dev/null) | grep -E ':(200[0-9])\b' || echo "2000-2009 未监听"

echo
echo "===== 5. 充值表现有数据 ====="
mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N 159_75_129_77_88 -e "
SELECT id,user_id,money,order_sn,status,currency,amount_cny,fx_rate,fx_time,create_time
FROM part_recharge_order ORDER BY id DESC LIMIT 5;" 2>/dev/null | grep -v Warning

echo
echo "===== 6. Fund.php 01:55 的改动内容（对比 git）====="
cd $K && git log --oneline -5 2>/dev/null | head -5
cd $K && git diff HEAD --stat 2>/dev/null | tail -20
