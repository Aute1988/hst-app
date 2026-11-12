#!/bin/bash
# 只读侦察
echo "===== 1. 应用目录 ====="
ls -la /www/wwwroot/159.75.129.77_88/ | head -30

echo
echo "===== 2. 数据库配置 (.env) ====="
cat /www/wwwroot/159.75.129.77_88/.env 2>/dev/null | sed -E 's/(PASS[A-Z]*=).*/\1******/I'

echo
echo "===== 3. Socket 服务 (2348) 相关 ====="
ls -la /www/wwwroot/server/ 2>/dev/null | head -30
echo "--- 监听端口 ---"
netstat -tlnp 2>/dev/null | grep -E ':(89|2348|8080|3306|6379)\b'

echo
echo "===== 4. crontab / supervisor / 守护 ====="
crontab -l 2>/dev/null | head -20
ls -la /etc/supervisor* 2>/dev/null | head

echo
echo "===== 5. app/api/model 里定义 has() 的地方 ====="
grep -rn "function has" /www/wwwroot/159.75.129.77_88/app/api/model/ 2>/dev/null | head -20

echo
echo "===== 6. fx_time 相关 ====="
grep -rn "fx_time" /www/wwwroot/159.75.129.77_88/app/ 2>/dev/null | head -20

echo
echo "===== 7. 最近改过的 php 文件 ====="
find /www/wwwroot/159.75.129.77_88/app -name "*.php" -newermt "2026-11-12" -printf "%TY-%Tm-%Td %TH:%TM %p\n" 2>/dev/null | sort -r | head -25
