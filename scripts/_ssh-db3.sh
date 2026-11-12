#!/bin/bash
echo "===== 试 config/database.php 的默认账号 ====="
mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N -e "SELECT DATABASE(), CURRENT_USER();" 2>&1 | head -3
mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N -e "SHOW DATABASES;" 2>&1 | head -10

echo
echo "===== 试 .env 的 root + 带行尾注释的密码 ====="
mysql -uroot -p'MySecurePassword123  # 强烈建议客户修改此密码' -h 127.0.0.1 -N -e "SELECT 1;" 2>&1 | head -3

echo
echo "===== internal-mysql DNS 解析？ ====="
getent hosts internal-mysql 2>/dev/null || echo "无 DNS 记录"
grep -n "internal-mysql" /etc/hosts 2>/dev/null || echo "hosts 无记录"

echo
echo "===== 用 app 自己的 PHP 跑只读查询（不改任何后端代码）====="
cat > /tmp/dbprobe.php <<'PHP'
<?php
// 只读探针：加载后端已安装的 think-orm + 配置，执行 SELECT
chdir('/www/wwwroot/159.75.129.77_88');
require __DIR__ . '/vendor/autoload.php';
$app = new think\App();
$app->initialize();
$rows = \think\facade\Db::query("SELECT DATABASE() AS db, CURRENT_USER() AS u");
print_r($rows);
PHP
php /tmp/dbprobe.php 2>&1 | head -20
