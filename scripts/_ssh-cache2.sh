#!/bin/bash
K=/www/wwwroot/159.75.129.77_88
echo "===== config/cache.php ====="
cat $K/config/cache.php 2>/dev/null | grep -vE "^\s*\*|^\s*//" | head -40

echo
echo "===== runtime cache 目录里的 email_send_log ====="
find $K/runtime -name "*email_send_log*" 2>/dev/null | head -10
ls $K/runtime/cache/ 2>/dev/null | head

echo
echo "===== 实测：连续两次 send-code，看 _time 键是否存在 ====="
python3 - <<'PY'
import json,urllib.request
def call(path, payload):
    req = urllib.request.Request('http://127.0.0.1:89'+path, data=json.dumps(payload).encode(),
        headers={'Content-Type':'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read().decode())
    except Exception as e:
        return {'err':str(e)}
import time
em='cooldown%d@hst-e2e.test'%int(time.time())
print('1st =>', json.dumps(call('/auth/send-code',{'email':em,'scene':'register'}),ensure_ascii=False)[:300])
print('2nd =>', json.dumps(call('/auth/send-code',{'email':em,'scene':'register'}),ensure_ascii=False)[:300])
PY
