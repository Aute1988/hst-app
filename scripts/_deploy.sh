#!/bin/bash
set -e
SRC=/tmp/h5deploy
DST=/www/wwwroot/159.75.129.77_88/public

rm -rf $DST/_expo/static/js/web
mkdir -p $DST/_expo/static/js/web
cp -a $SRC/_expo/static/js/web/. $DST/_expo/static/js/web/

rm -rf $DST/assets
cp -a $SRC/assets $DST/assets

mkdir -p $DST/h5
cp -a $SRC/index.html $DST/h5/index.html
cp -a $SRC/index.html $DST/index.html
cp -a $SRC/metadata.json $DST/metadata.json

chown -R www:www $DST/_expo $DST/assets $DST/h5 $DST/index.html $DST/metadata.json

echo "=== bundle ==="
ls -la $DST/_expo/static/js/web/
md5sum $DST/_expo/static/js/web/*.js
echo "=== h5 引用 ==="
grep -o 'index-[a-f0-9]*\.js' $DST/h5/index.html
echo "=== assets 数量 ==="
find $DST/assets -type f | wc -l
