import fs from 'fs';
const t = fs.readFileSync('组件库.html', 'utf8');
const re = /data-k="(SH|SZ|CYB|KC50|HSI|DJI)"[\s\S]{0,220}?data-c2?="\1">([^<]*)</g;
let m;
while ((m = re.exec(t))) console.log(m[1], '=', m[2]);
