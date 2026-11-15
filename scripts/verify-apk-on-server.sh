#!/bin/bash
# 校验服务器上 APK 的完整性（逐条目 CRC）+ 可选修复
#
# 用法：
#   bash scripts/verify-apk-on-server.sh              # 只校验
#   bash scripts/verify-apk-on-server.sh --fix        # 校验失败时用 download/ 的完好副本覆盖
set -uo pipefail

PUB=/www/wwwroot/159.75.129.77_88/public
GOOD=$PUB/download/hst-app-20261115.apk
TARGETS=(
  "$PUB/app/hstapp.apk"
  "$PUB/download/hst-app-20261115.apk"
)

CHECK_PY=/tmp/hst_apk_crc.py
cat > "$CHECK_PY" <<'PY'
import sys, zipfile, zlib
p = sys.argv[1]
z = zipfile.ZipFile(p)
bad = []
for i in z.infolist():
    try:
        d = z.read(i.filename)
    except Exception:
        bad.append(i.filename)
        continue
    if (zlib.crc32(d) & 0xffffffff) != i.CRC:
        bad.append(i.filename)
if bad:
    print("  FAIL", p.split('/')[-1], "损坏条目:", bad[:5])
    sys.exit(1)
print("  OK  ", p.split('/')[-1], "CRC 全部一致")
PY

FIX=0
[ "${1:-}" = "--fix" ] && FIX=1

echo "=== 检查各 APK 的完整性（CRC）==="
BROKEN=()
for f in "${TARGETS[@]}"; do
  [ -f "$f" ] || { echo "  跳过（不存在）: $f"; continue; }
  if python3 "$CHECK_PY" "$f"; then
    :
  else
    BROKEN+=("$f")
  fi
done

if [ ${#BROKEN[@]} -eq 0 ]; then
  echo "=== 全部 APK 完整 ==="
  exit 0
fi

echo
echo "发现损坏文件: ${BROKEN[*]}"
if [ "$FIX" = "1" ] && [ -f "$GOOD" ]; then
  echo "=== 用完好副本修复 ==="
  for f in "${BROKEN[@]}"; do
    cp -f "$GOOD" "$f"
    chown www:www "$f"
    chmod 644 "$f"
    echo "  已修复: $f"
  done
  echo "=== 修复后复检 ==="
  bash "$0"
else
  echo "（加 --fix 参数可自动用 $GOOD 覆盖修复）"
  exit 1
fi
