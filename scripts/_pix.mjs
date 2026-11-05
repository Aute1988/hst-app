import sharp from 'sharp';

// 用法: node scripts/_pix.mjs <png> <x0> <y0> <w> <h> [scale]
const [src, x0, y0, w, h, scale] = process.argv.slice(2);
const img = sharp(src);
const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
const { width, height, channels } = info;
const X0 = Number(x0);
const Y0 = Number(y0);
const W = Number(w);
const H = Number(h);
for (let y = Y0; y < Math.min(Y0 + H, height); y += 1) {
  const line = [];
  for (let x = X0; x < Math.min(X0 + W, width); x += 1) {
    const i = (y * width + x) * channels;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const hex = ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
    line.push(hex);
  }
  console.log(String(y).padStart(4), line.join(' '));
}
