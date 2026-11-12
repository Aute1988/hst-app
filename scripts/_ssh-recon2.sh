#!/bin/bash
K=/www/wwwroot/159.75.129.77_88

echo "===== A. .env 完整内容（DB 密码）====="
cat $K/.env

echo
echo "===== B. docker-compose 里的 mysql 端口映射 ====="
grep -nE "mysql|redis|ports|3306|6379" $K/docker-compose.yml | head -30

echo
echo "===== C. Fund.php 400-420 行（fx_time 写入）====="
sed -n '400,425p' $K/app/api/controller/Fund.php

echo
echo "===== D. Fund.php 225,245 行（fx_time 插入）====="
sed -n '225,245p' $K/app/api/controller/Fund.php

echo
echo "===== E. Workerman / Socket 服务进程怎么起的 ====="
ps aux | grep -iE "workerman|think|swoole|2348" | grep -v grep | head -10
echo "--- 找 workerman 脚本 ---"
find $K -maxdepth 3 -iname "*workerman*" -o -maxdepth 3 -iname "server.php" -o -maxdepth 3 -iname "gateway*" 2>/dev/null | head -20
echo "--- 宝塔 supervisor 进程守护配置 ---"
ls -la /www/server/panel/plugin/supervisor/ 2>/dev/null | head -5
grep -rl "2348" /www/server/panel/plugin/supervisor/ 2>/dev/null | head -5

echo
echo "===== F. MySQL 里 fx_time 列定义 ====="
cat /www/server/panel/plugin/mysql/root.pwd 2>/dev/null && echo ""
