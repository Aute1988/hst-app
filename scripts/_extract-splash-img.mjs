import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(ROOT, '组件', '启动', '01_启动页.html');
const html = fs.readFileSync(src, 'utf8');

const m = html.match(/data:image\/jpeg;base64,([A-Za-z0-9+/=]+)/);
if (!m) {
  console.log('未找到 splash hero 图片');
  process.exit(1);
}
const buf = Buffer.from(m[1], 'base64');
const out = path.join(ROOT, 'assets', 'splash-hero.jpg');
fs.writeFileSync(out, buf);
console.log('已写出', out, buf.length, 'bytes');
