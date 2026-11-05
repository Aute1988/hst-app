import sharp from 'sharp';

// 用法: node scripts/blend.mjs a.png b.png out.png [mode]
// mode: 'blend' (50/50 叠加) | 'diff' (差异热力图)
const [a, b, out, mode = 'blend'] = process.argv.slice(2);

const ma = await sharp(a).metadata();
const mb = await sharp(b).metadata();

const W = Math.min(ma.width, mb.width);
const H = Math.min(ma.height, mb.height);

const bufA = await sharp(a).extract({ left: 0, top: 0, width: W, height: H })
  .removeAlpha().raw().toBuffer();
const bufB = await sharp(b).extract({ left: 0, top: 0, width: W, height: H })
  .removeAlpha().raw().toBuffer();

const outBuf = Buffer.alloc(W * H * 3);

for (let i = 0; i < W * H; i++) {
  const r1 = bufA[i * 3], g1 = bufA[i * 3 + 1], b1 = bufA[i * 3 + 2];
  const r2 = bufB[i * 3], g2 = bufB[i * 3 + 1], b2 = bufB[i * 3 + 2];
  let r, g, bl;
  if (mode === 'diff') {
    const d = Math.abs(r1 - r2) + Math.abs(g1 - g2) + Math.abs(b1 - b2);
    const v = Math.min(255, d * 3);
    r = 255 - v; g = 255 - v; bl = 255;
  } else {
    r = (r1 + r2) / 2; g = (g1 + g2) / 2; bl = (b1 + b2) / 2;
  }
  outBuf[i * 3] = r; outBuf[i * 3 + 1] = g; outBuf[i * 3 + 2] = bl;
}

await sharp(outBuf, { raw: { width: W, height: H, channels: 3 } })
  .png().toFile(out);
console.log(`→ ${out} (${W}x${H}) mode=${mode}`);
