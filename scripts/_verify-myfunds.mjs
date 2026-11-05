/**
 * 单独验证「我的资产」页 mock 持仓
 */
import { launch } from './_cdputil.mjs';

const RN = 'http://localhost:8081';
const b = await launch(9523);
const ev = b.ev;

await ev(`location.href='${RN}/'`);
await new Promise((r) => setTimeout(r, 5000));
await ev(`(() => {
  try {
    const cur = JSON.parse(localStorage.getItem('hst.app') || '{}');
    const state = cur.state || {};
    state.user = { ...(state.user||{}), logged: true, phone: '13800138000' };
    state.account = { ...(state.account||{}), opened: true };
    localStorage.setItem('hst.app', JSON.stringify({ state, version: cur.version||0 }));
  } catch(e){}
  return 'ok';
})()`);

await ev(`location.href='${RN}/?route=MyFunds'`);
await new Promise((r) => setTimeout(r, 8000));
console.log('页面文本:\n' + (await ev(`document.body.innerText`)).slice(0, 1200));
await b.shot('.tmp-myfunds.png');
b.proc.kill();
process.exit(0);
