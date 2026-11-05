import sharp from 'sharp';

const [src, out, top, h, w] = process.argv.slice(2);
const t = Number(top || 0);
const hh = Number(h || 240);
const ww = Number(w || 390);

const img = sharp(src);
const meta = await img.metadata();
console.log('src size', meta.width, meta.height);

await img
  .extract({ left: 0, top: t, width: Math.min(ww, meta.width), height: Math.min(hh, meta.height - t) })
  .resize({ width: Math.min(ww, meta.width) * 2 })
  .png()
  .toFile(out);
console.log('saved', out);
