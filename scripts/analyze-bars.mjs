import sharp from 'sharp';

async function analyze(file) {
  const { width, height } = await sharp(file).metadata();
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  const ch = info.channels;
  const px = (x, y) => {
    const i = (y * width + x) * ch;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const cols = [];
  for (let x = 0; x < width; x++) {
    let up = 0, down = 0, upMin = 1e9, upMax = -1, dnMin = 1e9, dnMax = -1;
    for (let y = 0; y < height; y++) {
      const [r, g, b] = px(x, y);
      // up = red #F4511E
      const isUp = r > 150 && r - g > 50 && r - b > 50;
      // down = green #0B7A4B
      const isDown = g > 90 && g - r > 30 && g - b > 20;
      if (isUp) { up++; upMin = Math.min(upMin, y); upMax = Math.max(upMax, y); }
      if (isDown) { down++; dnMin = Math.min(dnMin, y); dnMax = Math.max(dnMax, y); }
    }
    cols.push({ x, up, down, upMin, upMax, dnMin, dnMax });
  }
  const groups = [];
  let cur = null;
  for (const c of cols) {
    if (c.up + c.down > 4) {
      if (!cur) cur = { x0: c.x, x1: c.x, up: c.up, down: c.down, upMin: c.upMin, upMax: c.upMax, dnMin: c.dnMin, dnMax: c.dnMax };
      else {
        cur.x1 = c.x; cur.up += c.up; cur.down += c.down;
        cur.upMin = Math.min(cur.upMin, c.upMin); cur.upMax = Math.max(cur.upMax, c.upMax);
        cur.dnMin = Math.min(cur.dnMin, c.dnMin); cur.dnMax = Math.max(cur.dnMax, c.dnMax);
      }
    } else if (cur) { groups.push(cur); cur = null; }
  }
  if (cur) groups.push(cur);
  console.log(`\n=== ${file}  ${width}x${height} ===`);
  for (const g of groups) {
    const uH = g.upMax >= 0 ? g.upMax - g.upMin + 1 : 0;
    const dH = g.dnMax >= 0 ? g.dnMax - g.dnMin + 1 : 0;
    console.log(`x ${g.x0}-${g.x1} (w${g.x1 - g.x0 + 1})  UP: h=${uH} y=${g.upMin}..${g.upMax}   DOWN: h=${dH} y=${g.dnMin}..${g.dnMax}`);
  }
}

for (const f of process.argv.slice(2)) await analyze(f);
