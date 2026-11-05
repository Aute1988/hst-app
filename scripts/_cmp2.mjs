/**
 * 通用「原型 ↔ RN」DOM 量测对比器（输出 JSON 到文件，避免编码问题）。
 * 用法: node scripts/_cmp2.mjs --proto-file 20261102.html --proto-expr "..." --proto-sel ".blk.ipo"
 *       --rn-route Tabs --rn-js "..." --rn-sel "[data-testid='route-Tabs']"
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (k, d) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};
const PROTO_FILE = arg('proto-file', '20261102.html');
const PROTO_EXPR = arg('proto-expr', '');
const PROTO_SEL = arg('proto-sel', '.page.on');
const RN_ROUTE = arg('rn-route', 'Tabs');
const RN_SEL = arg('rn-sel', `[data-testid="route-${arg('rn-route', 'Tabs')}"]`);
const RN_JS = arg('rn-js', '');
const THEME = arg('theme', 'white');
const RN_URL = arg('rn-url', 'http://localhost:8081');
const OUT = arg('out', '.tmp-cmp.json');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

async function launch(port) {
  const proc = spawn(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      `--remote-debugging-port=${port}`,
      '--window-size=390,844',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  await new Promise((r) => setTimeout(r, 2500));
  const { default: WS } = await import('ws');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  const ws = new WS(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const send = (m, p = {}) => {
    const i = ++id;
    ws.send(JSON.stringify({ id: i, method: m, params: p }));
    return new Promise((r) => pending.set(i, r));
  };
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
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  const ev = async (expression) => {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (res.result?.exceptionDetails)
      return { __error: res.result.exceptionDetails.exception?.description || 'eval error' };
    return res.result?.result?.value;
  };
  return { proc, ws, send, ev };
}

const KEYS = [
  'fontSize',
  'fontWeight',
  'color',
  'backgroundColor',
  'backgroundImage',
  'borderRadius',
  'borderWidth',
  'borderColor',
  'padding',
  'margin',
  'gap',
  'display',
  'flexDirection',
  'flexWrap',
  'width',
  'height',
  'boxShadow',
  'letterSpacing',
  'lineHeight',
  'textAlign',
  'justifyContent',
  'alignItems',
  'gridTemplateColumns',
  'textDecorationLine',
];

const EXTRACT = (sel) => `(() => {
  const root = document.querySelector(${JSON.stringify(sel)});
  if (!root) return 'NO_ROOT';
  const out = [];
  const walk = (el, depth) => {
    if (depth > 7) return;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const o = { tag: el.tagName.toLowerCase(), cls: (typeof el.className === 'string' ? el.className : (el.className.baseVal || '')).slice(0,44), depth,
      rect: [+(r.x).toFixed(1), +(r.y).toFixed(1), +r.width.toFixed(1), +r.height.toFixed(1)] };
    for (const k of ${JSON.stringify(KEYS)}) o[k] = cs[k];
    const txt = [...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join('');
    if (txt) o.text = txt;
    out.push(o);
    for (const c of el.children) walk(c, depth+1);
  };
  walk(root, 0);
  return JSON.stringify(out);
})()`;

/* ---------- 原型 ---------- */
const p = await launch(9420);
await p.send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g, '/')}/${PROTO_FILE}` });
await new Promise((r) => setTimeout(r, 3200));
await p.ev(`(() => {
  const app = document.getElementById('app');
  app.dataset.theme = ${JSON.stringify(THEME)};
  document.documentElement.style.setProperty('--z','1');
  app.style.width='390px'; app.style.maxWidth='390px';
  app.style.height='844px'; app.style.zoom='1';
  try { ${PROTO_EXPR}; } catch(e) { console.error(e.message); }
  return 'ok';
})()`);
await new Promise((r) => setTimeout(r, 900));
const protoRaw = await p.ev(EXTRACT(PROTO_SEL));
p.ws.close();
p.proc.kill();

/* ---------- RN ---------- */
const r = await launch(9421);
await r.send('Page.navigate', { url: `${RN_URL}/` });
await new Promise((res) => setTimeout(res, 5000));
await r.ev(`(() => {
  try {
    localStorage.setItem('hst.theme', JSON.stringify({ name: ${JSON.stringify(THEME)}, riseFall: 'redUp', fontSizeLevel: 'normal' }));
    const cur = JSON.parse(localStorage.getItem('hst.app') || '{}');
    const state = cur.state || {};
    state.user = { ...(state.user || {}), logged: true };
    state.account = { ...(state.account || {}), opened: true };
    localStorage.setItem('hst.app', JSON.stringify({ state, version: cur.version || 0 }));
  } catch(e) {}
  return 'ok';
})()`);
await r.send('Page.navigate', { url: `${RN_URL}/?route=${encodeURIComponent(RN_ROUTE)}` });
await new Promise((res) => setTimeout(res, 13000));
await r.ev(`(() => { try { const el=document.getElementById('root'); if(el){el.style.width='390px';el.style.maxWidth='390px';} } catch(e){} return 'ok'; })()`);
if (RN_JS) {
  await r.ev(`(() => { try { ${RN_JS} } catch(e) { console.error(e.message); } return 'ok'; })()`);
  await new Promise((res) => setTimeout(res, 1800));
}
const rnRaw = await r.ev(EXTRACT(RN_SEL));
r.ws.close();
r.proc.kill();

const parse = (v) => (typeof v === 'string' && v.trim().startsWith('[') ? JSON.parse(v) : v);
fs.writeFileSync(
  path.join(ROOT, OUT),
  JSON.stringify({ protoSel: PROTO_SEL, rnSel: RN_SEL, theme: THEME, proto: parse(protoRaw), rn: parse(rnRaw) }, null, 1),
  'utf8',
);
console.log('written', OUT);
process.exit(0);
