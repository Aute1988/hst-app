// 生成上下拼接的对比图（原型在上，RN 在下）
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const out = path.resolve('.tmp-crops');
fs.mkdirSync(out, { recursive: true });

const [aPath, bPath, outName, labelA = 'prototype', labelB = 'app'] = process.argv.slice(2);

const a = await sharp(aPath).toBuffer();
const b = await sharp(bPath).toBuffer();
const am = await sharp(a).metadata();
const bm = await sharp(b).metadata();

const width = Math.max(am.width, bm.width);
const gap = 12;
const height = am.height + bm.height + gap;

await sharp({
  create: { width, height, channels: 4, background: { r: 255, g: 0, b: 255, alpha: 1 } },
})
  .composite([
    { input: a, left: 0, top: 0 },
    { input: b, left: 0, top: am.height + gap },
  ])
  .png()
  .toFile(path.join(out, outName));

console.log(`→ ${outName}  (${width}x${height}) 上=${labelA} 下=${labelB}`);
