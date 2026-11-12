#!/bin/bash
K=/www/wwwroot/159.75.129.77_88
echo "===== Auth.php 里的 RESEND_AFTER / EXPIRES_IN 常量 ====="
sed -n '1,55p' $K/app/api/controller/Auth.php

echo
echo "===== Redis 里 email_send_log_* 键 ====="
redis-cli -h 127.0.0.1 --scan --pattern 'email_send_log_*' 2>/dev/null | head -20
echo "--- TTL 抽样 ---"
for k in $(redis-cli -h 127.0.0.1 --scan --pattern 'email_send_log_*_time' 2>/dev/null | head -3); do
  echo "$k => $(redis-cli -h 127.0.0.1 GET "$k" 2>/dev/null) ttl=$(redis-cli -h 127.0.0.1 TTL "$k" 2>/dev/null)"
done

echo
echo "===== Cache 驱动配置（think\\cache）====="
grep -n "cache" -A 12 $K/config/cache.php 2>/dev/null | head -30

echo
echo "===== SmsChannel 是否有可用 email 渠道 ====="
mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N 159_75_129_77_88 -e "
SELECT id,name,typeChannel,isDef,status FROM part_sms_channel;" 2>/dev/null | grep -v Warning | head -10
