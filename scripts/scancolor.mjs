// 在指定 y 区间内找接近目标颜色的像素段
import sharp from 'sharp';
const [, , src, y0, y1, r0, g0, b0, tol = '8'] = process.argv;
const { data, info } = await sharp(src).raw().toBuffer({ resolveWithObject: true });
const { width, height, channels } = info;
const target = [+r0, +g0, +b0], t = +tol;
for (let y = +y0; y < +y1 && y < height; y++) {
  let run = 0, start = 0, best = 0, bestStart = 0;
  for (let x = 0; x < width; x++) {
    const i = (y * width + x) * channels;
    const ok = Math.abs(data[i] - target[0]) <= t && Math.abs(data[i + 1] - target[1]) <= t && Math.abs(data[i + 2] - target[2]) <= t;
    if (ok) { if (run === 0) start = x; run++; if (run > best) { best = run; bestStart = start; } }
    else run = 0;
  }
  if (best > 30) console.log(`y=${y} run=${best} x=${bestStart}..${bestStart + best - 1}`);
}
