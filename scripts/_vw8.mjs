import { launch } from './_cdputil.mjs';

const R = await launch(9713);
await R.send('Page.navigate', { url: 'http://localhost:8082/' });
for (let i = 0; i < 10; i++) {
  await new Promise((r) => setTimeout(r, 6000));
  const t = await R.ev(`document.body.innerText||''`);
  if ((t || '').length > 50) break;
}
console.log('LS keys:', JSON.stringify(await R.ev(`Object.keys(localStorage)`)));
console.log('bundle has sort toast:', await R.ev(`fetch('/index.ts.bundle?platform=web&dev=true&hot=false&lazy=true&transform.engine=hermes&transform.routerRoot=app&unstable_transformProfile=hermes-stable').then(r=>r.text()).then(t=>t.includes('按最新价排序'))`));
R.proc.kill();
process.exit(0);
