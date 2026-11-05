// 第二轮量测：补齐未确定的计算样式
import { spawn } from 'node:child_process';

const PORT = 8977;
const BASE = `http://localhost:${PORT}`;
const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  '--remote-debugging-port=9355', '--window-size=390,844', 'about:blank',
]);
await new Promise((r) => setTimeout(r, 2500));

const targets = await (await fetch('http://127.0.0.1:9355/json/list')).json();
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
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
await new Promise((r) => ws.on('open', r));
await send('Page.enable');
await send('Runtime.enable');

const PAGES = [
  { name: '05_CN', url: `${BASE}/${encodeURI('组件/市场/05_A股·A股.html')}` },
  { name: '14_US', url: `${BASE}/${encodeURI('组件/市场/14_美股·指数与功能宫格.html')}` },
  { name: '74_MINE', url: `${BASE}/${encodeURI('组件/功能页/74_新股IPO·我的.html')}` },
  { name: '54_SUB', url: `${BASE}/${encodeURI('组件/功能页/54_新股IPO·申购.html')}` },
  { name: '79_SHEET', url: `${BASE}/${encodeURI('组件/弹层/79_新股申购.html')}` },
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
const out = {};
out.bodyColor = getComputedStyle(document.body).color;
out.appColor = getComputedStyle(document.getElementById('app')).color;
out.giLabels = [...document.querySelectorAll('.gi span')].map(e=>e.textContent);
out.giCount = document.querySelectorAll('.gi').length;
out.segOn = S(document.querySelector('.seg span.on'), ['padding','borderRadius','fontSize','fontWeight','color','background','boxShadow']);
out.segOff = S([...document.querySelectorAll('.seg span')].find(e=>!e.classList.contains('on')), ['padding','borderRadius','fontSize','fontWeight','color','background','boxShadow']);
out.empty = S(document.querySelector('.empty'), ['textAlign','padding','color','fontSize','lineHeight']);
out.emptyBtn = S(document.querySelector('.empty .fbtn'), ['width','height','padding','margin','borderRadius','fontSize','fontWeight','background','boxShadow','color']);
out.emptyHtml = document.querySelector('.empty') ? document.querySelector('.empty').innerHTML.replace(/\\s+/g,' ').slice(0,300) : null;
out.chipOn = S(document.querySelector('.chip.on'), ['minHeight','padding','borderRadius','background','borderColor','color','fontSize','fontWeight','borderWidth']);
out.chipOff = S([...document.querySelectorAll('.chip')].find(e=>!e.classList.contains('on')), ['minHeight','padding','borderRadius','background','borderColor','color','fontSize','fontWeight','borderWidth']);
out.chipRect = S(document.querySelector('.chip'), ['_rect']);
out.fbtnAll = S(document.querySelector('.fbtn'), ['height','borderRadius','background','boxShadow','fontSize','fontWeight','color','margin','width']);
out.kv4Small = S(document.querySelector('.kv4 small'), ['color','fontSize']);
out.ihSmall = S(document.querySelector('.ih small'), ['color','fontSize']);
out.ihEm = S(document.querySelector('.ih em'), ['marginLeft','color','background','padding','borderRadius','fontSize','fontWeight','fontStyle']);
out.mk = S(document.querySelector('.mk'), ['color','background','fontSize','lineHeight','padding','borderRadius','fontWeight']);
out.sheetH3 = S(document.querySelector('.sheet h3'), ['color','fontSize','fontWeight','textAlign','marginBottom']);
out.sub2 = S(document.querySelector('.sheet .sub2'), ['color','fontSize','textAlign','marginBottom']);
out.ipoSk = S(document.querySelector('.ipo-sk'), ['background','margin','padding','borderRadius']);
out.fqSpan = S(document.querySelector('.fq > span'), ['fontSize','color','marginBottom']);
out.pbtn = S(document.querySelector('.pbtn'), ['height','borderRadius','background','fontSize','fontWeight','color','boxShadow','margin','width']);
out.fbody = S(document.querySelector('.fbody'), ['paddingBottom','padding']);
out.scroll = S(document.querySelector('.scroll'), ['paddingBottom','overflowY','height']);
out.ipoHtSmall = S(document.querySelector('.ipo-ht > small'), ['fontSize','opacity','color','fontWeight']);
out.ipoSwOff = S([...document.querySelectorAll('.ipo-sw span')].find(e=>!e.classList.contains('on')), ['color','opacity','background','boxShadow','padding','borderRadius','minWidth','fontSize','fontWeight']);
out.ipoSwOn = S(document.querySelector('.ipo-sw span.on'), ['color','opacity','background','boxShadow','padding','borderRadius','minWidth','fontSize','fontWeight']);
out.ipoSwWrap = S(document.querySelector('.ipo-sw'), ['background','padding','borderRadius','boxShadow']);
out.heroB = S(document.querySelector('.fhero > b'), ['fontSize','margin','fontWeight','color']);
out.frow3Small = S(document.querySelector('.frow3 small'), ['fontSize','opacity','color','fontWeight','marginBottom']);
out.frow3 = S(document.querySelector('.frow3'), ['gap','fontSize','fontWeight','gridTemplateColumns']);
out.dots = S(document.querySelector('.dots'), ['padding','gap','justifyContent']);
out.dotsI = S(document.querySelector('.dots i'), ['width','height','borderRadius','background']);
out.dotsOn = S(document.querySelector('.dots i.on'), ['width','height','borderRadius','background']);
out.giSvg = S(document.querySelector('.gi svg'), ['width','height','background','boxShadow','border','padding','borderRadius']);
out.gi = S(document.querySelector('.gi'), ['gap','fontSize','color','fontWeight','transition']);
out.giSpan = S(document.querySelector('.gi span'), ['fontSize','color','fontWeight']);
// 暗色主题下宫格图标的实际颜色
const app = document.getElementById('app');
app.dataset.theme = 'dark';
out.darkGiSvg = S(document.querySelector('.gi svg'), ['color','background','boxShadow']);
const giSvg = document.querySelector('.gi svg');
out.darkIc = [];
giSvg.querySelectorAll('*').forEach(n => {
  const cs = getComputedStyle(n);
  out.darkIc.push({ tag:n.tagName, cls:n.getAttribute('class'), fill:cs.fill, stroke:cs.stroke });
});
app.dataset.theme = 'white';
return out;
`;

for (const p of PAGES) {
  await send('Page.navigate', { url: p.url });
  await new Promise((r) => setTimeout(r, 2000));
  const r = await send('Runtime.evaluate', { expression: `(() => { ${EXPR} })()`, returnByValue: true });
  console.log('\n########## ' + p.name + ' ##########');
  const v = r.result?.result?.value;
  if (v) console.log(JSON.stringify(v, null, 1));
  else console.log(JSON.stringify(r.result, null, 1));
}
ws.close();
proc.kill();
process.exit(0);
