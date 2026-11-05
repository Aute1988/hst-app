import sharp from 'sharp';

// 用法: node scripts/_rowstat.mjs <png> <top> <bottom>
const [src, top, bottom] = process.argv.slice(2);
const t = Number(top);
const b = Number(bottom);
const img = sharp(src);
const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
const { width, height, channels } = info;
const rows = [];
for (let y = t; y < Math.min(b, height); y += 2) {
  let sum = 0;
  let n = 0;
  for (let x = 0; x < width; x += 2) {
    const i = (y * width + x) * channels;
    sum += (data[i] + data[i + 1] + data[i + 2]) / 3;
    n += 1;
  }
  rows.push([y, Math.round(sum / n)]);
}
console.log(src);
console.log(rows.map((r) => `${r[0]}:${r[1]}`).join(' '));
