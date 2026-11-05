import { spawn } from 'node:child_process';

const PORT = 8977;
const BASE = `http://localhost:${PORT}`;
const chrome =
  process.env.CHROME_PATH ||
  'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(chrome, [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--remote-debugging-port=9355',
  '--window-size=390,844',
  'about:blank',
]);

await new Promise((r) => setTimeout(r, 2500));

const res = await fetch('http://127.0.0.1:9355/json/list');
const targets = await res.json();
const page = targets.find((t) => t.type === 'page');

const { default: WS } = await import('ws');
const ws = new WS(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
function send(method, params = {}) {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve) => pending.set(msgId, resolve));
}
ws.on('message', (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  }
});
await new Promise((r) => ws.on('open', r));
await send('Page.enable');
await send('Runtime.enable');

const PAGES = [
  { name: '54_新股IPO·申购', url: `${BASE}/${encodeURI('组件/功能页/54_新股IPO·申购.html')}` },
  { name: '74_新股IPO·我的', url: `${BASE}/${encodeURI('组件/功能页/74_新股IPO·我的.html')}` },
  { name: '79_新股申购弹层', url: `${BASE}/${encodeURI('组件/弹层/79_新股申购.html')}` },
];

const EXPR = `
const S = (el, props) => {
  if (!el) return 'NULL';
  const cs = getComputedStyle(el);
  const o = {};
  for (const p of props) o[p] = cs[p];
  const r = el.getBoundingClientRect();
  o.rect = { x:+r.x.toFixed(1), y:+r.y.toFixed(1), w:+r.width.toFixed(1), h:+r.height.toFixed(1) };
  return o;
};
const out = {};
out.fcard = S(document.querySelector('.fcard'), ['margin','background','borderRadius','boxShadow','overflow','border','borderTopWidth','borderTopColor','padding']);
out.fcardFp = S(document.querySelector('.fcard.fp'), ['padding']);
out.ih = S(document.querySelector('.ih'), ['display','alignItems','gap']);
out.ihB = S(document.querySelector('.ih b'), ['fontSize','fontWeight','color']);
out.ihSmall = S(document.querySelector('.ih small'), ['fontSize','color']);
out.ihEm = S(document.querySelector('.ih em'), ['marginLeft','fontStyle','fontSize','color','background','padding','borderRadius','whiteSpace','fontWeight']);
out.mk = S(document.querySelector('.mk'), ['fontSize','lineHeight','padding','borderRadius','color','background','fontWeight','display']);
out.mkHK = S(document.querySelector('.mk.HK'), ['background']);
out.mkCN = S(document.querySelector('.mk.CN'), ['background']);
out.kv4 = S(document.querySelector('.kv4'), ['display','gridTemplateColumns','gap','fontSize','fontWeight','margin']);
out.kv4Small = S(document.querySelector('.kv4 small'), ['fontSize','color','fontWeight','marginBottom','display']);
out.kv4Val = document.querySelector('.kv4 div:nth-child(2)') ? document.querySelector('.kv4 div:nth-child(2)').textContent : null;
out.fbtn = S(document.querySelector('.fbtn'), ['display','width','height','margin','borderRadius','background','color','fontSize','fontWeight','boxShadow']);
out.empty = S(document.querySelector('.empty'), ['textAlign','padding','color','fontSize']);
out.emptyBtn = S(document.querySelector('.empty .fbtn'), ['width','padding','margin','background','boxShadow','border']);
out.seg = S(document.querySelector('.seg'), ['display','gap','padding','overflowX']);
out.segSpan = S(document.querySelector('.seg span'), ['padding','borderRadius','fontSize','color','background','boxShadow','fontWeight','flex']);
out.segSpans = [...document.querySelectorAll('.seg span')].map(e=>e.textContent);
out.ipoSwSpans = [...document.querySelectorAll('.ipo-sw span')].map(e=>({t:e.textContent, on:e.classList.contains('on'), bg:getComputedStyle(e).backgroundColor, color:getComputedStyle(e).color, sh:getComputedStyle(e).boxShadow, op:getComputedStyle(e).opacity}));
out.ipoSw = S(document.querySelector('.ipo-sw'), ['display','padding','borderRadius','background','boxShadow']);
out.ipoSwSpan = S(document.querySelector('.ipo-sw span'), ['padding','borderRadius','fontSize','fontWeight','opacity','color','minWidth','textAlign']);
out.ipoSwOn = S(document.querySelector('.ipo-sw span.on'), ['background','color','boxShadow','opacity']);
out.ipoHtSmall = S(document.querySelector('.ipo-ht > small'), ['fontSize','opacity','color','fontWeight']);
out.fhero = S(document.querySelector('.fhero'), ['margin','padding','borderRadius','color','border','boxShadow']);
out.fheroB = S(document.querySelector('.fhero > b'), ['fontSize','margin','fontWeight','color']);
out.frow3 = S(document.querySelector('.frow3'), ['gap','fontSize','fontWeight']);
out.frow3Small = S(document.querySelector('.frow3 small'), ['fontSize','opacity','fontWeight','marginBottom']);
out.frow3Vals = [...document.querySelectorAll('.frow3 > div')].map(e=>e.textContent);
out.sheet = S(document.querySelector('.sheet'), ['padding','borderRadius','background']);
out.sheetH3 = S(document.querySelector('.sheet h3'), ['fontSize','textAlign','marginBottom','fontWeight','color']);
out.sub2 = S(document.querySelector('.sheet .sub2'), ['textAlign','color','fontSize','marginBottom']);
out.ipoSk = S(document.querySelector('.ipo-sk'), ['margin','padding','borderRadius','background','fontSize','fontWeight','gridTemplateColumns','gap']);
out.fq = S(document.querySelector('.fq'), ['marginTop']);
out.fqSpan = S(document.querySelector('.fq > span'), ['fontSize','color','display','marginBottom']);
out.chipAll = [...document.querySelectorAll('.chip')].map(e=>({t:e.textContent,on:e.classList.contains('on'),bg:getComputedStyle(e).backgroundColor,bc:getComputedStyle(e).borderColor,c:getComputedStyle(e).color,fw:getComputedStyle(e).fontWeight,fs:getComputedStyle(e).fontSize,mh:getComputedStyle(e).minHeight,p:getComputedStyle(e).padding,r:getComputedStyle(e).borderRadius}));
out.pbtn = S(document.querySelector('.pbtn'), ['display','margin','height','width','borderRadius','background','color','fontSize','boxShadow','fontWeight']);
out.body = document.body.innerText.replace(/\\n+/g,' | ').slice(0,900);
return out;
`;

for (const p of PAGES) {
  await send('Page.navigate', { url: p.url });
  await new Promise((r) => setTimeout(r, 2000));
  const r = await send('Runtime.evaluate', { expression: `(() => { ${EXPR} })()`, returnByValue: true });
  console.log('\n########## ' + p.name + ' ##########');
  const v = r.result?.result?.value;
  console.log(JSON.stringify(v, null, 1));
}

ws.close();
proc.kill();
process.exit(0);
