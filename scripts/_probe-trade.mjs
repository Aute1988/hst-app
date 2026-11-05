/**
 * 实测交易大厅买卖弹窗：限价/市价切换 + 五档盘口
 */
import { launch, locate, clickAt } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9400);
const ev = b.ev;

await ev(`location.href='${RN}'`);
await new Promise((r) => setTimeout(r, 10000));

// 进入交易大厅
const hall = await locate(b, '交易大厅', { exact: true });
if (hall) { await clickAt(b, hall, 2500); }
await new Promise((r) => setTimeout(r, 2500));

console.log('页面文本:', await ev(`document.body.innerText.replace(/\\n+/g,' | ').slice(0,400)`));

// 找买卖按钮
const btns = await ev(`(() => {
  const out=[];
  for(const e of document.querySelectorAll('*')){
    if(e.children.length) continue;
    const t=(e.textContent||'').trim();
    if(['买入','卖出','买','卖'].includes(t)) {
      const r=e.getBoundingClientRect();
      if(r.width>0) out.push({t, x:r.left+r.width/2, y:r.top+r.height/2});
    }
  }
  return JSON.stringify(out);
})()`);
console.log('买卖按钮:', btns);

await b.shot('.tmp-trade-0.png');
b.proc.kill();
process.exit(0);
