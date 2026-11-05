import { launch } from './_cdputil.mjs';

const R = await launch(9703);
await R.send('Page.navigate', { url: 'http://localhost:8082/' });
for (let i = 0; i < 6; i++) {
  await new Promise((r) => setTimeout(r, 10000));
  const t = await R.ev(`document.body.innerText||''`);
  console.log(i, 'len', (t || '').length);
  if ((t || '').length > 50) break;
}
await R.ev(`window.dispatchEvent(new CustomEvent('hst:set-tab',{detail:'watch'}))`);
await new Promise((r) => setTimeout(r, 3000));
await R.shot('scripts/_rn-watch.png');
console.log('TEXT:', ((await R.ev(`document.body.innerText`)) || '').slice(0, 1200));
R.proc.kill();
process.exit(0);
