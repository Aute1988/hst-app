// 裁剪本地 png 便于像素级对比
// 用法: node scripts/crop2.mjs <src> <out> <x> <y> <w> <h> [scale]
import sharp from 'sharp';

const [, , src, out, x, y, w, h, scale = '1'] = process.argv;
const buf = await sharp(src)
  .extract({ left: +x, top: +y, width: +w, height: +h })
  .resize({ width: Math.round(+w * +scale), kernel: 'nearest' })
  .png()
  .toBuffer();
await sharp(buf).toFile(out);
console.log('saved', out, `${w}x${h}@${x},${y} scale=${scale}`);
