import sharp from 'sharp';

// 找出图片中指定颜色（近似）最亮的像素所在行
const [src, hex] = process.argv.slice(2);
const target = Buffer.from(hex.replace('#', ''), 'hex');
const { data, info } = await sharp(src).raw().toBuffer({ resolveWithObject: true });
const { width, height, channels } = info;
const rows = [];
for (let y = 0; y < height; y += 1) {
  let best = Infinity;
  let bx = -1;
  for (let x = 0; x < width; x += 1) {
    const i = (y * width + x) * channels;
    const d =
      Math.abs(data[i] - target[0]) + Math.abs(data[i + 1] - target[1]) + Math.abs(data[i + 2] - target[2]);
    if (d < best) {
      best = d;
      bx = x;
    }
  }
  if (best < 40) rows.push(`y=${y} x=${bx} d=${best}`);
}
console.log(src, 'matches:', rows.length);
console.log(rows.slice(0, 60).join('\n'));
