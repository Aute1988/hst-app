/**
 * 对比横屏页各股票 K 线的**形状**（rect 的 y / height）
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9501);
const ev = b.ev;

await ev(`location.href='${RN}/?audit=1&route=Landscape'`);
await new Promise((r) => setTimeout(r, 10000));

// 找出所有包含 120 个 rect 的 svg（即各股票的 K 线），取前 6 个的形状指纹
console.log(await ev(`(() => {
  const sig=(s)=>{
    const rs=[...s.querySelectorAll('rect')].slice(0,60);
    return rs.map(r=>(r.getAttribute('y')||'')+'/'+(r.getAttribute('height')||'')).join(',');
  };
  const svgs=[...document.querySelectorAll('svg')].filter(s=>s.querySelectorAll('rect').length===120);
  const out=svgs.slice(0,6).map((s,i)=>({i, sig:sig(s).slice(0,90)}));
  return JSON.stringify({total:svgs.length, out},null,1);
})()`));

// 底部列表
console.log('\n底部列表项:', await ev(`(() => {
  const names=['贵州茅台','宁德时代','中国平安','中国石油','招商银行','五粮液','比亚迪','恒瑞医药'];
  const found=[];
  for(const n of names){
    const e=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.textContent||'').trim()===n);
    if(e.length) found.push(n+'@'+e.map(x=>Math.round(x.getBoundingClientRect().x)+','+Math.round(x.getBoundingClientRect().y)).join('|'));
  }
  return JSON.stringify(found);
})()`));

await b.shot('.tmp-landscape2.png');
b.proc.kill();
process.exit(0);
