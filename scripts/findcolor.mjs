// 找出接近指定颜色的像素包围盒（用于定位滚动条滑块）
import sharp from 'sharp';
const [, , src, r0, g0, b0, tol = '12'] = process.argv;
const { data, info } = await sharp(src).raw().toBuffer({ resolveWithObject: true });
const { width, height, channels } = info;
let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1, n = 0;
const target = [+r0, +g0, +b0], t = +tol;
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const i = (y * width + x) * channels;
    if (Math.abs(data[i] - target[0]) <= t && Math.abs(data[i + 1] - target[1]) <= t && Math.abs(data[i + 2] - target[2]) <= t) {
      n++;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
}
console.log(JSON.stringify({ n, minX, maxX, minY, maxY, w: maxX - minX + 1, h: maxY - minY + 1 }));
