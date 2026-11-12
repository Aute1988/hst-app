#!/bin/bash
MY="mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N 159_75_129_77_88"
echo "===== part_user_message for uid 97 ====="
$MY -e "SELECT id,user_id,cat,title,is_read,create_time FROM part_user_message WHERE user_id=97;" 2>/dev/null | grep -v Warning
echo "--- 最近 5 条 ---"
$MY -e "SELECT id,user_id,cat,LEFT(title,20) FROM part_user_message ORDER BY id DESC LIMIT 5;" 2>/dev/null | grep -v Warning

echo
echo "===== part_earnings 内容 ====="
$MY -e "SHOW TABLES LIKE 'part_earnings%';" 2>/dev/null | grep -v Warning
$MY -e "SELECT id,code,name,day_date,status FROM part_earnings ORDER BY id LIMIT 15;" 2>/dev/null | grep -v Warning
echo "--- 今天 ---"
$MY -e "SELECT CURDATE();" 2>/dev/null | grep -v Warning

echo
echo "===== part_suocang（自选表）====="
$MY -e "SELECT * FROM part_suocang WHERE user_id=97;" 2>/dev/null | grep -v Warning

echo
echo "===== user_setting 表（watch_sort / pref_ / channel_）====="
$MY -e "SHOW TABLES LIKE 'part_user_setting';" 2>/dev/null | grep -v Warning
$MY -e "SELECT * FROM part_user_setting WHERE user_id=97;" 2>/dev/null | grep -v Warning
