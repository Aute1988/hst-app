/**
 * 实测横屏页：切换股票时 K 线是否刷新
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9500);
const ev = b.ev;

await ev(`location.href='${RN}/?audit=1&route=Landscape'`);
await new Promise((r) => setTimeout(r, 10000));

console.log('页面文本:', await ev(`document.body.innerText.replace(/\\n+/g,' | ').slice(0,600)`));

// 列出 K 线 SVG 的蜡烛数量与关键坐标
const dump = () => ev(`(() => {
  const svgs=[...document.querySelectorAll('svg')];
  const out=svgs.map(s=>{
    const rects=s.querySelectorAll('rect');
    const first=rects[0]?rects[0].getAttribute('x'):null;
    const last=rects[rects.length-1]?rects[rects.length-1].getAttribute('x'):null;
    return {rects:rects.length, firstX:first, lastX:last};
  });
  return JSON.stringify(out);
})()`);

console.log('初始 SVG:', await dump());

// 找底部列表里的股票名，点击"中国平安"
const pos = await ev(`(() => {
  const e=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.textContent||'').trim()==='中国平安')[0];
  if(!e) return null;
  const r=e.getBoundingClientRect();
  return {x:r.left+r.width/2,y:r.top+r.height/2};
})()`);
console.log('中国平安位置:', JSON.stringify(pos));
if (pos) {
  await b.click(pos.x, pos.y);
  await new Promise((r) => setTimeout(r, 2000));
  console.log('点击后文本:', await ev(`document.body.innerText.replace(/\\n+/g,' | ').slice(0,200)`));
  console.log('点击后 SVG:', await dump());
}

await b.shot('.tmp-landscape.png');
b.proc.kill();
process.exit(0);
