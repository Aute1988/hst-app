// 找出白色 chip 的行（y 区间内连续白像素行）
import sharp from 'sharp';
const [, , src, y0, y1] = process.argv;
const { data, info } = await sharp(src).raw().toBuffer({ resolveWithObject: true });
const { width, height, channels } = info;
const isWhite = (i) => data[i] > 250 && data[i + 1] > 250 && data[i + 2] > 250;
for (let y = +y0; y < +y1 && y < height; y++) {
  let run = 0, best = 0, bestStart = 0, start = 0;
  for (let x = 0; x < width; x++) {
    const i = (y * width + x) * channels;
    if (isWhite(i)) { if (!run) start = x; run++; if (run > best) { best = run; bestStart = start; } }
    else run = 0;
  }
  if (best > 40) console.log(`y=${y} whiteRun=${best} x=${bestStart}`);
}
