/**
 * 统计各页面「可渲染的数据条目数」—— 找出数据稀疏的页面
 *
 * ⚠️ 与 `scripts/audit-page.mjs` 一致：先注入 localStorage
 *    （已登录 / 已开户 / 主题），再导航到目标路由。
 */
import fs from 'node:fs';
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const manifest = JSON.parse(fs.readFileSync('scripts/audit-manifest.json', 'utf8'));

const b = await launch(9510);
const ev = b.ev;

await ev(`location.href='${RN}/'`);
await new Promise((r) => setTimeout(r, 4000));
await ev(`(() => {
  try {
    const cur = JSON.parse(localStorage.getItem('hst.app') || '{}');
    const state = cur.state || {};
    state.user = { ...(state.user || {}), logged: true, phone: '13800138000' };
    state.account = { ...(state.account || {}), opened: true };
    localStorage.setItem('hst.app', JSON.stringify({ state, version: cur.version || 0 }));
    localStorage.setItem('hst.theme', JSON.stringify({ name: 'white', riseFall: 'redUp', fontSizeLevel: 'normal' }));
  } catch(e) {}
  return 'ok';
})()`);

const rows = [];
for (const [name, meta] of Object.entries(manifest)) {
  const route = meta.route;
  if (!route) { rows.push([name, 'NO-ROUTE', 0, 0]); continue; }
  const params = new URLSearchParams({ audit: '1', route });
  if (meta.params) for (const [k, v] of Object.entries(meta.params)) params.set(k, String(v));
  await ev(`location.href='${RN}/?${params.toString()}'`);
  await new Promise((r) => setTimeout(r, 8500));
  const info = await ev(`(() => {
    const el=document.querySelector('[data-testid^="route-"]');
    const root=el||document.body;
    const leaves=[...root.querySelectorAll('*')].filter(e=>e.children.length===0 && (e.textContent||'').trim());
    const num=leaves.filter(e=>/^[\\d,.]+%?$/.test((e.textContent||'').trim())).length;
    const uniq=new Set(leaves.map(e=>(e.textContent||'').trim()));
    return JSON.stringify({uniq:uniq.size, num, has:!!el});
  })()`);
  const o = typeof info === 'string' ? JSON.parse(info) : (info?.value ?? info?.result ?? {});
  rows.push([name, o.has ? '' : '(未进页)', o.uniq ?? 0, o.num ?? 0]);
}

rows.sort((a, b) => a[2] - b[2]);
console.log('页面'.padEnd(18) + '唯一文本'.padStart(8) + '数值项'.padStart(8));
for (const [n, warn, u, num] of rows) {
  console.log(n.padEnd(18) + String(u).padStart(8) + String(num).padStart(8) + ' ' + warn);
}
b.proc.kill();
process.exit(0);
