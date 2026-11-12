#!/bin/bash
K=/www/wwwroot/159.75.129.77_88
echo "===== Watch.php 204-260 (channels / preferences / messages) ====="
sed -n '204,320p' $K/app/api/controller/Watch.php

echo
echo "===== Watch.php sortWatch 184-203 ====="
sed -n '184,203p' $K/app/api/controller/Watch.php

echo
echo "===== earnings-remind 在哪个控制器 ====="
grep -rn "earnings-remind\|earningsRemind" $K/app/api/route/app.php
grep -rn "earningsRemind" $K/app/api/controller/*.php | head -5
