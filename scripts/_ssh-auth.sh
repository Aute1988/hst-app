#!/bin/bash
K=/www/wwwroot/159.75.129.77_88

echo "===== 1. Auth 控制器：register / send-code / reset-password ====="
grep -n "function register\|function sendCode\|function resetPassword\|function loginPassword\|function loginCode\|function refresh\|function logout" $K/app/api/controller/Auth.php

echo
echo "===== 2. register 的入参校验 ====="
grep -n "function register" -A 60 $K/app/api/controller/Auth.php | head -75

echo
echo "===== 3. send-code 的 scene 允许值 ====="
grep -n "function sendCode" -A 45 $K/app/api/controller/Auth.php | head -60

echo
echo "===== 4. reset-password ====="
grep -n "function resetPassword" -A 45 $K/app/api/controller/Auth.php | head -55
