/**
 * 暗夜主题下验证：设置页头像弹层 + 交易页
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9460);
const ev = b.ev;

// 设置主题为暗夜
await ev(`location.href='${RN}/?audit=1&route=Settings'`);
await new Promise((r) => setTimeout(r, 9000));
await ev(`(() => {
  localStorage.setItem('hst.theme', JSON.stringify({name:'dark',riseFall:'redUp',fontSizeLevel:'normal'}));
  return 1;
})()`);
await ev(`location.reload()`);
await new Promise((r) => setTimeout(r, 9000));

console.log('主题已存 dark');
console.log('背景色:', await ev(`getComputedStyle(document.body).backgroundColor`));

// 打开头像弹层
const pos = await ev(`(() => {
  const e=[...document.querySelectorAll('*')].filter(x=>x.children.length===0 && (x.textContent||'').trim()==='头像')[0];
  if(!e) return null;
  const r=e.getBoundingClientRect();
  return {x:r.left+r.width/2, y:r.top+r.height/2};
})()`);
if (pos) {
  await b.click(pos.x, pos.y);
  await new Promise((r) => setTimeout(r, 2000));
  console.log('头像网格:', await ev(`(() => {
    const c=[...document.querySelectorAll('*')].find(e=>e.children.length===6 && [...e.children].every(ch=>ch.textContent.trim().length===1));
    if(!c) return 'no grid';
    const items=[...c.children].map(ch=>{const cr=ch.getBoundingClientRect(); return ch.textContent.trim()+'@x'+Math.round(cr.left)+',y'+Math.round(cr.top)+',w'+Math.round(cr.width);});
    return JSON.stringify(items);
  })()`));
  await b.shot('.tmp-dark-avatar.png');
}
b.proc.kill();
process.exit(0);
