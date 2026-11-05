/**
 * 专项：限价单 / 市价单 切换验证 + 五档盘口对比原型
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9431);
const ev = b.ev;

const url = `${RN}/?audit=1&route=Trade&code=600519&side=buy`;
await ev(`location.href='${url}'`);
await new Promise((r) => setTimeout(r, 9000));

/** 读取两个类型按钮的样式 */
const seg = () => ev(`(() => {
  const res={};
  for(const t of ['限价单','市价单']){
    const els=[...document.querySelectorAll('*')].filter(e=>e.children.length===0 && (e.textContent||'').trim()===t);
    if(!els.length){ res[t]='none'; continue; }
    const e=els[0];
    const r=e.getBoundingClientRect();
    // 往上找带背景色的父容器
    let p=e, best=e;
    for(let i=0;i<5&&p.parentElement;i++){ p=p.parentElement; const bg=getComputedStyle(p).backgroundColor; if(bg&&bg!=='rgba(0, 0, 0, 0)'){ best=p; break; } }
    const cs=getComputedStyle(best);
    res[t]={ x:r.left+r.width/2, y:r.top+r.height/2,
             bg:cs.backgroundColor, txtColor:getComputedStyle(e).color,
             radius:cs.borderRadius, pad:cs.padding };
  }
  // 价格输入框是否可编辑
  const inp=[...document.querySelectorAll('input')].map(i=>({v:i.value, ro:i.readOnly, dis:i.disabled}));
  res.inputs=inp;
  res.hasStep = !!document.body.innerText.includes('价格');
  return JSON.stringify(res,null,1);
})()`);

console.log('=== 初始 ===');
console.log(await seg());

// 用坐标点击「市价单」
const pos = await ev(`(() => {
  const e=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.textContent||'').trim()==='市价单')[0];
  if(!e) return null;
  const r=e.getBoundingClientRect();
  return {x:r.left+r.width/2, y:r.top+r.height/2};
})()`);
console.log('市价单坐标:', JSON.stringify(pos));

if (pos) {
  await b.click(pos.x, pos.y);
  await new Promise((r) => setTimeout(r, 1500));
  console.log('=== 点击「市价单」后 ===');
  console.log(await seg());
}

await b.shot('.tmp-trade-market.png');
b.proc.kill();
process.exit(0);
