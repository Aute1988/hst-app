// 扫描截图某行区间，找宽度>100 的水平细条（滚动条）
import sharp from 'sharp';
const [, , src, y0, y1] = process.argv;
const { data, info } = await sharp(src).raw().toBuffer({ resolveWithObject: true });
const { width, height, channels } = info;
for (let y = +y0; y < +y1 && y < height; y++) {
  let run = 0, best = 0, bestStart = 0, curStart = 0;
  let prev = null;
  for (let x = 0; x < width; x++) {
    const i = (y * width + x) * channels;
    const key = `${data[i]},${data[i + 1]},${data[i + 2]}`;
    if (key === prev) { run++; } else { run = 1; curStart = x; prev = key; }
    if (run > best) { best = run; bestStart = curStart; }
  }
  if (best > 60) console.log(`y=${y} bestRun=${best} x=${bestStart} rgb=${data[(y*width+bestStart)*channels]},${data[(y*width+bestStart)*channels+1]},${data[(y*width+bestStart)*channels+2]}`);
}
