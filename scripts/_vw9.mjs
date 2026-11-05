import { launch } from './_cdputil.mjs';
import fs from 'node:fs';
import sharp from 'sharp';

const P = await launch(9714);
await P.send('Page.navigate', { url: 'http://localhost:9455/20261102.html' });
await new Promise((r) => setTimeout(r, 2500));
await P.ev(`switchTab('watch')`);
await new Promise((r) => setTimeout(r, 800));
await P.shot('scripts/_p-watch.png');

const crop = async (src, out, x, y, w, h) => {
  const buf = await sharp(src).extract({ left: x, top: y, width: w, height: h }).resize({ width: w * 3, kernel: 'nearest' }).png().toBuffer();
  fs.writeFileSync(out, buf);
};
// 原型 lbar 区域：cols x=246 y=395.5 w=119 h=19 -> 截图 2x
await crop('scripts/_p-watch.png', 'scripts/_crop-proto-cols.png', 480, 780, 280, 60);
// 原型 loginbar 按钮 x=301.5 y=177 w=65.5 h=29
await crop('scripts/_p-watch.png', 'scripts/_crop-proto-login.png', 590, 340, 160, 90);
P.proc.kill();

const R = await launch(9715);
await R.send('Page.navigate', { url: 'http://localhost:8082/' });
for (let i = 0; i < 10; i++) {
  await new Promise((r) => setTimeout(r, 6000));
  const t = await R.ev(`document.body.innerText||''`);
  if ((t || '').length > 50) break;
}
await R.ev(`window.dispatchEvent(new CustomEvent('hst:set-tab',{detail:'watch'}))`);
await new Promise((r) => setTimeout(r, 2500));
await R.shot('scripts/_rn-watch.png');
await crop('scripts/_rn-watch.png', 'scripts/_crop-rn-cols.png', 480, 700, 280, 60);
await crop('scripts/_rn-watch.png', 'scripts/_crop-rn-login.png', 580, 250, 180, 90);
R.proc.kill();
process.exit(0);
