// 并排拼接 P/R 两张图，便于肉眼对比
import sharp from 'sharp';

const [, , a, b, out, gap = '20'] = process.argv;
const A = await sharp(a).metadata();
const B = await sharp(b).metadata();
const h = Math.max(A.height, B.height);
const w = A.width + B.width + +gap;

await sharp({
  create: { width: w, height: h, channels: 3, background: { r: 255, g: 0, b: 255 } },
})
  .composite([
    { input: await sharp(a).png().toBuffer(), left: 0, top: 0 },
    { input: await sharp(b).png().toBuffer(), left: A.width + +gap, top: 0 },
  ])
  .png()
  .toFile(out);
console.log('saved', out, w + 'x' + h);
