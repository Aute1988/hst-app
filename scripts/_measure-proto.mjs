// 一次性量测多个原型页面的计算样式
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
  '--remote-debugging-port=9344',
  '--window-size=390,844',
  'about:blank',
]);

await new Promise((r) => setTimeout(r, 2500));

const res = await fetch('http://127.0.0.1:9344/json/list');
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
  { name: '05_A股', url: `${BASE}/${encodeURI('组件/市场/05_A股·A股.html')}` },
  { name: '09_港股', url: `${BASE}/${encodeURI('组件/市场/09_港股·香港.html')}` },
  { name: '14_美股', url: `${BASE}/${encodeURI('组件/市场/14_美股·指数与功能宫格.html')}` },
  { name: '54_新股IPO申购', url: `${BASE}/${encodeURI('组件/功能页/54_新股IPO·申购.html')}` },
  { name: '74_新股IPO我的', url: `${BASE}/${encodeURI('组件/功能页/74_新股IPO·我的.html')}` },
  { name: '79_新股申购弹层', url: `${BASE}/${encodeURI('组件/弹层/79_新股申购.html')}` },
];

const EXPR = `
const S = (el, props) => {
  if (!el) return null;
  const cs = getComputedStyle(el);
  const o = {};
  for (const p of props) o[p] = cs[p];
  const r = el.getBoundingClientRect();
  o._rect = { x:+r.x.toFixed(2), y:+r.y.toFixed(2), w:+r.width.toFixed(2), h:+r.height.toFixed(2) };
  return o;
};
const out = { theme: document.getElementById('app')?.dataset.theme };
out.gphone = S(document.querySelector('.g-phone'), ['width']);
out.app = S(document.getElementById('app'), ['width']);

// 宫格
const grid = document.querySelector('.grid');
out.grid = S(grid, ['display','gridTemplateColumns','rowGap','gap','padding','margin']);
out.gi = S(document.querySelector('.gi'), ['display','flexDirection','alignItems','gap','fontSize','color','fontWeight','transition']);
out.giSvg = S(document.querySelector('.gi svg'), ['width','height','padding','borderRadius','border','background','boxShadow']);
out.giSpan = S(document.querySelector('.gi span'), ['fontSize','fontWeight','color','whiteSpace']);
out.giLabels = [...document.querySelectorAll('.gi span')].map(e=>e.textContent);
out.giCount = document.querySelectorAll('.gi').length;
out.giSvgFill = [...document.querySelectorAll('.gi svg')].map(s=>({
  cls: s.getAttribute('class'),
  fill: getComputedStyle(s).fill,
  color: getComputedStyle(s).color,
  html: s.innerHTML.slice(0,150)
}));
const dots = document.querySelector('.dots');
out.dots = S(dots, ['display','justifyContent','gap','padding']);
out.dotsI = dots ? S(dots.querySelector('i'), ['width','height','borderRadius','background']) : null;
out.dotsIOn = dots ? S(dots.querySelector('i.on'), ['width','height','borderRadius','background']) : null;
out.icards = S(document.querySelector('.icards'), ['display','gap','padding','overflowX','scrollSnapType']);

// IPO hero
out.fhero = S(document.querySelector('.fhero'), ['margin','padding','borderRadius','color','background','boxShadow','border','borderTopWidth','borderTopColor','borderTopStyle']);
out.ipoHt = S(document.querySelector('.ipo-ht'), ['display','justifyContent','alignItems']);
out.ipoHtSmall = S(document.querySelector('.ipo-ht > small'), ['fontSize','opacity','color','fontWeight','lineHeight']);
out.ipoSw = S(document.querySelector('.ipo-sw'), ['display','padding','borderRadius','background','boxShadow']);
out.ipoSwSpan = S(document.querySelector('.ipo-sw span'), ['padding','borderRadius','fontSize','fontWeight','opacity','color','background','minWidth','textAlign','boxShadow']);
out.ipoSwOn = S(document.querySelector('.ipo-sw span.on'), ['padding','borderRadius','fontSize','fontWeight','opacity','color','background','boxShadow']);
out.fheroB = S(document.querySelector('.fhero > b'), ['fontSize','margin','fontWeight','display','color']);
out.frow3 = S(document.querySelector('.frow3'), ['display','gridTemplateColumns','gap','fontSize','fontWeight']);
out.frow3Small = S(document.querySelector('.frow3 small'), ['fontSize','opacity','fontWeight','marginBottom','color','display']);
out.seg = S(document.querySelector('.seg'), ['display','gap','padding','overflowX']);
out.segSpan = S(document.querySelector('.seg span'), ['padding','borderRadius','fontSize','color','background','boxShadow','fontWeight','flex']);
out.segOn = S(document.querySelector('.seg span.on'), ['padding','borderRadius','fontSize','color','background','boxShadow','fontWeight']);
out.fcard = S(document.querySelector('.fcard'), ['margin','background','borderRadius','boxShadow','overflow','border','borderTopWidth','borderTopColor']);
out.fp = S(document.querySelector('.fcard.fp'), ['padding']);
out.ih = S(document.querySelector('.ih'), ['display','alignItems','gap']);
out.ihB = S(document.querySelector('.ih b'), ['fontSize','fontWeight','color']);
out.ihSmall = S(document.querySelector('.ih small'), ['fontSize','color']);
out.ihEm = S(document.querySelector('.ih em'), ['marginLeft','fontStyle','fontSize','color','background','padding','borderRadius','whiteSpace']);
out.mk = S(document.querySelector('.mk'), ['fontSize','lineHeight','padding','borderRadius','color','background','fontWeight','display']);
out.kv4 = S(document.querySelector('.kv4'), ['display','gridTemplateColumns','gap','fontSize','fontWeight','margin']);
out.kv4Small = S(document.querySelector('.kv4 small'), ['fontSize','color','fontWeight','marginBottom','display']);
out.fbtn = S(document.querySelector('.fbtn'), ['display','width','height','margin','borderRadius','background','color','fontSize','fontWeight','boxShadow']);
out.empty = S(document.querySelector('.empty'), ['textAlign','padding','color','fontSize']);
out.emptyBtn = S(document.querySelector('.empty .fbtn'), ['width','padding','margin']);

// 弹层
out.sheet = S(document.querySelector('.sheet'), ['padding','borderRadius','background','position','zIndex','transform','transition']);
out.sheetH3 = S(document.querySelector('.sheet h3'), ['fontSize','textAlign','marginBottom','fontWeight','color']);
out.sub2 = S(document.querySelector('.sheet .sub2'), ['textAlign','color','fontSize','marginBottom']);
out.ipoSk = S(document.querySelector('.ipo-sk'), ['margin','padding','borderRadius','background','fontSize','fontWeight','display','gridTemplateColumns','gap']);
out.fq = S(document.querySelector('.fq'), ['marginTop']);
out.fqSpan = S(document.querySelector('.fq > span'), ['fontSize','color','display','marginBottom']);
out.opts = S(document.querySelector('.opts'), ['display','flexWrap','gap']);
out.chip = S(document.querySelector('.chip'), ['minHeight','padding','borderRadius','background','border','borderColor','color','fontSize','fontWeight','lineHeight']);
out.chipOn = S(document.querySelector('.chip.on'), ['background','borderColor','color','fontWeight']);
out.pbtn = S(document.querySelector('.pbtn'), ['display','margin','height','width','borderRadius','background','color','fontSize','boxShadow']);
out.mask = S(document.querySelector('.mask'), ['background','opacity','transition']);
out.sheetTrans = document.querySelector('.sheet') ? getComputedStyle(document.querySelector('.sheet')).transition : null;
return out;
`;

for (const p of PAGES) {
  await send('Page.navigate', { url: p.url });
  await new Promise((r) => setTimeout(r, 2200));
  const r = await send('Runtime.evaluate', { expression: `(() => { ${EXPR} })()`, returnByValue: true });
  console.log('\n\n########## ' + p.name + ' ##########');
  const v = r.result?.result?.value;
  if (v) console.log(JSON.stringify(v, null, 1));
  else console.log(JSON.stringify(r.result, null, 1));
}

ws.close();
proc.kill();
process.exit(0);
