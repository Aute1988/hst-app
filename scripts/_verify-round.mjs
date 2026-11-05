/**
 * 本轮 3 项修复的综合验收断言
 *
 * 任务 1：交易大厅下单弹窗 —— 五档盘口清晰 + 限价/市价可切换
 * 任务 2：设置页切主题/字号/涨跌色 —— 页面不重播滑入动画
 * 任务 3：设置头像 —— 六个备选项同一行
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9480);
const ev = b.ev;

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass += 1; console.log(`  ✅ ${name}${detail ? ' — ' + detail : ''}`); }
  else { fail += 1; console.log(`  ❌ ${name}${detail ? ' — ' + detail : ''}`); }
};

/* ============ 任务 1：交易大厅下单弹窗 ============ */
console.log('\n【任务 1】交易大厅下单弹窗');
await ev(`location.href='${RN}/?audit=1&route=Trade&code=600519&side=buy'`);
await new Promise((r) => setTimeout(r, 9000));

// 1a. 五档盘口：10 格、2 列、每格 3 个独立元素不重叠
const book = await ev(`(() => {
  // 盘口容器：背景 #F7F8FA
  let p=null;
  for(const el of document.querySelectorAll('*')){
    if(getComputedStyle(el).backgroundColor!=='rgb(247, 248, 250)') continue;
    if(el.children.length===1 && el.children[0].children.length===2){ p=el; break; }
  }
  if(!p) return null;
  const cols=[...p.children[0].children];   // 2 列
  const cells=cols.flatMap(c=>[...c.children]); // 10 格
  const rects=cells.map(c=>c.getBoundingClientRect());
  const lefts=[...new Set(rects.map(r=>Math.round(r.left)))].sort((a,b)=>a-b);
  const tops=[...new Set(rects.map(r=>Math.round(r.top)))].sort((a,b)=>a-b);
  // 每格内 3 个**直接子元素**的横向位置必须互不重叠
  let overlap=0;
  for(const c of cells){
    const kids=[...c.children].filter(k=>(k.textContent||'').trim());
    const rs=kids.map(k=>k.getBoundingClientRect());
    for(let i=0;i<rs.length;i++) for(let j=i+1;j<rs.length;j++){
      if(rs[i].right > rs[j].left+0.5 && rs[j].right > rs[i].left+0.5) overlap++;
    }
  }
  return { count: cells.length, cols: lefts.length, rows: tops.length, overlap,
           rects: rects.slice(0,4).map(r=>({l:Math.round(r.left),t:Math.round(r.top),w:Math.round(r.width)})) };
})()`);
check('五档盘口 10 格', book && book.count === 10, book ? `${book.count} 格` : '未找到');
check('五档盘口排成 2 列 5 行', book && book.cols === 2 && book.rows === 5, book ? `${book.cols} 列 ${book.rows} 行` : '');
check('格内元素无重叠', book && book.overlap === 0, book ? `重叠 ${book.overlap} 处` : '');

// 1b. 限价单 / 市价单可切换
const before = await ev(`(() => {
  const e=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.textContent||'').trim()==='限价单')[0];
  let p=e,best=e; for(let i=0;i<5&&p.parentElement;i++){p=p.parentElement; if(getComputedStyle(p).backgroundColor!=='rgba(0, 0, 0, 0)') best=p;}
  return getComputedStyle(best).backgroundColor;
})()`);
const mpos = await ev(`(() => {
  const e=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.textContent||'').trim()==='市价单')[0];
  if(!e) return null; const r=e.getBoundingClientRect();
  return {x:r.left+r.width/2,y:r.top+r.height/2};
})()`);
await b.click(mpos.x, mpos.y);
await new Promise((r) => setTimeout(r, 1200));
const after = await ev(`(() => {
  const e=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.textContent||'').trim()==='限价单')[0];
  let p=e,best=e; for(let i=0;i<5&&p.parentElement;i++){p=p.parentElement; if(getComputedStyle(p).backgroundColor!=='rgba(0, 0, 0, 0)') best=p;}
  const inp=[...document.querySelectorAll('input')][0];
  return {bg:getComputedStyle(best).backgroundColor, ro:inp?inp.readOnly:null};
})()`);
check('限价单↔市价单 可切换', before !== after.bg, `激活态 ${before} → ${after.bg}`);
check('切到市价单后价格框只读', after.ro === true, `readOnly=${after.ro}`);

// 1c. 底部文案与原型一致
const sub2 = await ev(`(() => {
  const els=[...document.querySelectorAll('*')].filter(e=>e.children.length===0 && /不会产生真实委托/.test(e.textContent||''));
  return els.length?els[0].textContent.trim():'';
})()`);
check('底部文案对齐原型', sub2.includes('模拟交易'), sub2.slice(0, 30));

/* ============ 任务 2 & 3：设置页 ============ */
console.log('\n【任务 2】设置页切换不重播动画');
await ev(`location.href='${RN}/?audit=1&route=Settings'`);
await new Promise((r) => setTimeout(r, 9000));

await ev(`(() => {
  const el=document.querySelector('[data-testid="route-Settings"]');
  el.setAttribute('data-probe-marker','alive');
  return 1;
})()`);

const clickText = async (txt) => {
  const p = await ev(`(() => {
    const e=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.textContent||'').trim()===${JSON.stringify(txt)})[0];
    if(!e) return null; const r=e.getBoundingClientRect();
    return {x:r.left+r.width/2,y:r.top+r.height/2};
  })()`);
  if (!p) return false;
  await b.click(p.x, p.y);
  await new Promise((r) => setTimeout(r, 1100));
  return true;
};

const alive = () => ev(`(() => {
  const el=document.querySelector('[data-testid="route-Settings"]');
  if(!el) return 'REMOVED';
  return el.getAttribute('data-probe-marker')==='alive' ? 'ALIVE' : 'REBUILT';
})()`);

for (const t of ['浅灰', '鎏金', '暗夜', '白金']) {
  await clickText(t);
  const st = await alive();
  check(`切换主题「${t}」页面不重挂载`, st === 'ALIVE', st);
}
await clickText('绿涨红跌');
check('切换涨跌色 页面不重挂载', (await alive()) === 'ALIVE');
await clickText('小');
check('切换字号 页面不重挂载', (await alive()) === 'ALIVE');

console.log('\n【任务 3】设置头像六个备选同一行');
const av = await ev(`(() => {
  const e=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.textContent||'').trim()==='头像')[0];
  if(!e) return null; const r=e.getBoundingClientRect();
  return {x:r.left+r.width/2,y:r.top+r.height/2};
})()`);
await b.click(av.x, av.y);
await new Promise((r) => setTimeout(r, 1800));
const grid = await ev(`(() => {
  const c=[...document.querySelectorAll('*')].find(e=>e.children.length===6 && [...e.children].every(ch=>ch.textContent.trim().length===1));
  if(!c) return null;
  const items=[...c.children].map(ch=>{const r=ch.getBoundingClientRect(); return {x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width)};});
  return {items, rows:new Set(items.map(i=>i.y)).size, lastRight:Math.max(...items.map(i=>i.x+i.w)), contW:Math.round(c.getBoundingClientRect().width)};
})()`);
check('六个备选都在一行', grid && grid.rows === 1, grid ? `${grid.rows} 行` : '未找到');
check('六个备选未溢出容器', grid && grid.lastRight <= grid.contW + 2, grid ? `右边界 ${grid.lastRight} / 容器 ${grid.contW}` : '');
check('备选项已缩小', grid && grid.items[0].w < 52, grid ? `${grid.items[0].w}px（原 52px）` : '');

console.log(`\n${'='.repeat(50)}\n通过 ${pass} / 失败 ${fail}\n${'='.repeat(50)}`);
b.proc.kill();
process.exit(fail ? 1 : 0);
