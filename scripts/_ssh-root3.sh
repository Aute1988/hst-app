#!/bin/bash
K=/www/wwwroot/159.75.129.77_88

echo "===== 1. workerman 停止原因（00:43 前后）====="
grep -n "2026-11-13 00:4" $K/vendor/workerman/workerman.log | tail -30

echo
echo "===== 2. 是否有 daemon 模式在跑（status）====="
cd $K && /www/server/php/82/bin/php think gateway status 2>&1 | head -30

echo
echo "===== 3. 宝塔进程守护（supervisor）里有没有 gateway ====="
ls /www/server/panel/plugin/supervisor/ 2>/dev/null
find /www/server/panel/plugin/supervisor -name "*.ini" 2>/dev/null | head -10
for f in $(find /www/server/panel/plugin/supervisor -name "*.ini" 2>/dev/null); do echo "--- $f ---"; cat "$f"; done 2>/dev/null | head -40

echo
echo "===== 4. 12 小时 cron 的日志（gateway restart 是否成功）====="
tail -30 /www/server/cron/a1896a00abc83c0424f614443036b582.log 2>/dev/null

echo
echo "===== 5. 充值接口实时验证：fx_time 列已改 ====="
grep -n "fx_time\|fxTime" $K/app/api/controller/Fund.php | head -10
echo "--- 215 行附近 ---"
sed -n '210,220p' $K/app/api/controller/Fund.php
