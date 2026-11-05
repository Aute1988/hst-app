// 采样截图上若干 CSS 坐标点的颜色
import sharp from 'sharp';
const [, , src, ...pts] = process.argv;
const { data, info } = await sharp(src).raw().toBuffer({ resolveWithObject: true });
const { width, channels } = info;
const dpr = width / 390;
for (const p of pts) {
  const [x, y] = p.split(',').map(Number);
  const px = Math.round(x * dpr), py = Math.round(y * dpr);
  const i = (py * width + px) * channels;
  console.log(`css(${x},${y}) px(${px},${py}) = rgb(${data[i]},${data[i + 1]},${data[i + 2]})`);
}
