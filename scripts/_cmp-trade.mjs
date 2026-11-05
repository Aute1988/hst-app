/**
 * 对比原型 42 与 RN 交易弹窗的元素清单（结构级 diff）
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9470);
const ev = b.ev;

/* ---------- 原型 ---------- */
const pb = await launch(9471);
const pev = pb.ev;
await pev(`location.href='http://localhost:8912/组件/弹层/42_下单面板·A股限价.html'`);
await new Promise((r) => setTimeout(r, 3500));
const protoTexts = await pev(`(() => {
  const el=document.querySelector('.ts');
  return JSON.stringify([...el.querySelectorAll('*')]
    .filter(e=>e.children.length===0 && (e.textContent||'').trim())
    .map(e=>e.textContent.trim()));
})()`);
const protoOrder = await pev(`(() => {
  const el=document.querySelector('.ts');
  const out=[];
  const walk=(n)=>{ for(const c of n.children){ if(c.children.length===0 && (c.textContent||'').trim()) out.push(c.textContent.trim()); else walk(c); } };
  walk(el);
  return JSON.stringify(out);
})()`);
pb.proc.kill();

/* ---------- RN ---------- */
await ev(`location.href='${RN}/?audit=1&route=Trade&code=600519&side=buy'`);
await new Promise((r) => setTimeout(r, 9000));
const rnTexts = await ev(`(() => {
  const el=document.querySelector('[role="dialog"]') || document.body;
  return JSON.stringify([...el.querySelectorAll('*')]
    .filter(e=>e.children.length===0 && (e.textContent||'').trim())
    .map(e=>e.textContent.trim()));
})()`);
const rnOrder = await ev(`(() => {
  const el=document.querySelector('[role="dialog"]') || document.body;
  const out=[];
  const walk=(n)=>{ for(const c of n.children){ if(c.children.length===0 && (c.textContent||'').trim()) out.push(c.textContent.trim()); else walk(c); } };
  walk(el);
  return JSON.stringify(out);
})()`);

const P = typeof protoTexts === 'string' ? JSON.parse(protoTexts) : protoTexts;
const RAW_R = typeof rnTexts === 'string' ? JSON.parse(rnTexts) : rnTexts;
const R = Array.isArray(RAW_R) ? RAW_R : (RAW_R?.value ?? RAW_R?.result ?? []);
console.log('原型叶子文本 (' + P.length + '):', P.join(' | '));
console.log('');
console.log('RN   叶子文本 (' + R.length + '):', R.join(' | '));
console.log('');

// 只在原型有
const miss = P.filter((x) => !R.includes(x));
const extra = R.filter((x) => !P.includes(x));
console.log('原型有 RN 无:', miss.join(' | ') || '（无）');
console.log('RN 有原型无:', extra.join(' | ') || '（无）');
console.log('');
const PO = typeof protoOrder === 'string' ? JSON.parse(protoOrder) : protoOrder;
const RAW_RO = typeof rnOrder === 'string' ? JSON.parse(rnOrder) : rnOrder;
const RO = Array.isArray(RAW_RO) ? RAW_RO : (RAW_RO?.value ?? RAW_RO?.result ?? []);
console.log('原型顺序:', PO.join(' > '));
console.log('');
console.log('RN   顺序:', RO.join(' > '));

b.proc.kill();
process.exit(0);
