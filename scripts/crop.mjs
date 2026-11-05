// 裁剪截图区域用于像素级对比（依赖 sharp）
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const DIR = 'C:/Users/Administrator/AppData/Local/Temp/cursor/screenshots';
const out = path.resolve('.tmp-crops');
fs.mkdirSync(out, { recursive: true });

const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));

for (const j of jobs) {
  const src = path.join(DIR, j.file);
  const meta = await sharp(src).metadata();
  console.log(`${j.file} 原始尺寸 ${meta.width}x${meta.height}`);
  const left = Math.max(0, Math.min(j.x, meta.width - 1));
  const top = Math.max(0, Math.min(j.y, meta.height - 1));
  const width = Math.min(j.w, meta.width - left);
  const height = Math.min(j.h, meta.height - top);
  const buf = await sharp(src)
    .extract({ left, top, width, height })
    .resize({ width: Math.round(width * (j.scale ?? 1)), kernel: 'nearest' })
    .png()
    .toBuffer();
  fs.writeFileSync(path.join(out, j.out), buf);
  console.log(`  → ${j.out} (${width}x${height} @${left},${top})`);
}
