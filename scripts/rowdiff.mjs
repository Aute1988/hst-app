// 行带对比：逐行统计两张图每一行的平均色，输出差异最大的行区间
import sharp from 'sharp';

const [pa, pb] = process.argv.slice(2);

const a = await sharp(pa).removeAlpha().raw().toBuffer();
const b = await sharp(pb).removeAlpha().raw().toBuffer();
const ma = await sharp(pa).metadata();
const mb = await sharp(pb).metadata();
const W = Math.min(ma.width, mb.width);
const H = Math.min(ma.height, mb.height);

function rowStats(buf, w, h, y) {
  let r = 0, g = 0, bl = 0;
  for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 3;
    r += buf[i]; g += buf[i + 1]; bl += buf[i + 2];
  }
  const n = w;
  return [r / n, g / n, bl / n];
}

const rows = [];
for (let y = 0; y < H; y++) {
  const ra = rowStats(a, W, H, y);
  const rb = rowStats(b, W, H, y);
  const d = Math.abs(ra[0] - rb[0]) + Math.abs(ra[1] - rb[1]) + Math.abs(ra[2] - rb[2]);
  rows.push({ y, d, a: ra.map((v) => Math.round(v)), b: rb.map((v) => Math.round(v)) });
}

// 找连续差异带
let bands = [];
let cur = null;
for (const r of rows) {
  if (r.d > 12) {
    if (!cur) cur = { y0: r.y, y1: r.y, max: r.d, sum: 0, n: 0, sample: r };
    cur.y1 = r.y;
    cur.max = Math.max(cur.max, r.d);
    cur.sum += r.d;
    cur.n++;
  } else if (cur) {
    bands.push(cur);
    cur = null;
  }
}
if (cur) bands.push(cur);

console.log(`尺寸 A=${ma.width}x${ma.height} B=${mb.width}x${mb.height}`);
for (const bnd of bands) {
  console.log(
    `y ${bnd.y0}-${bnd.y1} (${bnd.y1 - bnd.y0 + 1}px) maxDiff=${bnd.max.toFixed(0)} avgDiff=${(bnd.sum / bnd.n).toFixed(1)}  A=${bnd.sample.a} B=${bnd.sample.b}`,
  );
}
