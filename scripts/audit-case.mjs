/**
 * 通用「原型 ↔ RN Web」代码级审计工具（84 页分批审计用）。
 *
 * 能力：
 *   1. 用无头 Chrome 打开原型 `index.html`，执行任意表达式（切页 / 打开功能页），
 *      抽取**运行期真实 DOM**（文本 + 类名 + 关键计算样式 + 绘制祖先链）。
 *   2. 打开 RN Web 深链 `?route=X`，抽取 `[data-testid="route-X"]` 子树。
 *   3. 逐项比对：文本集合（缺/多）、相对顺序、文本级样式、盒模型级样式（按绘制祖先链对齐）。
 *
 * 用法：
 *   node scripts/audit-case.mjs --proto "switchTab('market')" --route Tabs --theme white
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (k, d = null) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};

const PROTO_EXPR = arg('proto', '');
const ROUTE = arg('route', '');
const THEME = arg('theme', 'white');
const PROTO_ROOT = (arg('proto-root', '.page.on') || '.page.on').split(',').map((s) => s.trim());
const RN_ROOTS = (arg('rn-root', ROUTE ? `[data-testid="route-${ROUTE}"]` : '[data-testid]')).split(',').map((s) => s.trim());
const OUT = arg('out', null);
const PORT_PROTO = Number(arg('port', '9360'));
const PORT_RN = Number(arg('port-rn', '9361'));
const RN_URL = arg('rn-url', 'http://localhost:8081');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const KEYS = [
  'fontSize',
  'fontWeight',
  'color',
  'backgroundColor',
  'backgroundImage',
  'borderRadius',
  'padding',
  'margin',
  'gap',
  'flexDirection',
  'alignItems',
  'justifyContent',
  'opacity',
  'boxShadow',
  'borderTopWidth',
  'borderTopColor',
  'borderBottomWidth',
  'borderBottomColor',
  'lineHeight',
  'letterSpacing',
  'textAlign',
];

/** 文本级属性（直接比对文本承载元素，最可靠） */
const TEXT_KEYS = ['fontSize', 'fontWeight', 'color', 'opacity', 'letterSpacing', 'lineHeight'];
/** 盒模型属性（比对「最近绘制祖先」） */
const BOX_KEYS = [
  'backgroundColor',
  'backgroundImage',
  'borderRadius',
  'padding',
  'boxShadow',
  'borderTopWidth',
  'borderTopColor',
  'borderBottomWidth',
  'borderBottomColor',
];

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
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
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
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.result?.exceptionDetails) return { __err: res.result.exceptionDetails.text };
    return res.result?.result?.value;
  }
  return { proc, ws, send, evaluate };
}

const EXTRACT = `
(() => {
  const SKIP = new Set(['SCRIPT','STYLE','LINK','META','TITLE','HEAD','NOSCRIPT']);
  const sels = __ROOTSEL__;
  const roots = sels.map(s => document.querySelector(s)).filter(Boolean);
  if (!roots.length) return JSON.stringify({ err: 'no root' });
  const out = [];
  function snap(c) {
    const cs = getComputedStyle(c);
    const st = {};
    for (const k of __KEYS__) st[k] = cs[k];
    return st;
  }
  function paints(cs) {
    return cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.boxShadow !== 'none' ||
           cs.borderRadius !== '0px' || cs.borderTopWidth !== '0px' ||
           cs.borderBottomWidth !== '0px' || cs.borderLeftWidth !== '0px' ||
           cs.borderRightWidth !== '0px';
  }
  function clsOf(c) {
    return (c.className && typeof c.className === 'string') ? c.className : '';
  }
  function visible(c) {
    let e = c;
    while (e && e !== document.documentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
      e = e.parentElement;
    }
    return true;
  }
  function walk(el, depth) {
    if (!el || depth > 30) return;
    for (const c of el.children) {
      if (SKIP.has(c.tagName)) continue;
      if (!visible(c)) continue;
      const cls = clsOf(c);
      const own = [...c.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join('').trim();
      const st = snap(c);
      // 绘制祖先链（自身不算）：从最近到最远
      const chain = [];
      let a = c.parentElement, hops = 0;
      while (a && hops < 8) {
        const acs = getComputedStyle(a);
        if (paints(acs)) chain.push({ cls: clsOf(a), style: snap(a) });
        a = a.parentElement; hops++;
      }
      out.push({ tag: c.tagName.toLowerCase(), cls, text: own, depth, style: st, chain });
      walk(c, depth + 1);
    }
  }
  for (const r of roots) walk(r, 0);
  return JSON.stringify(out);
})()`;

const extractJs = (rootSel) =>
  EXTRACT.replace('__ROOTSEL__', JSON.stringify(rootSel)).replace('__KEYS__', JSON.stringify(KEYS));

/* 原型 */
const p = await launch(PORT_PROTO);
await p.send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g, '/')}/index.html` });
await new Promise((r) => setTimeout(r, 2500));
await p.evaluate(`(() => {
  const app = document.getElementById('app');
  app.dataset.theme = ${JSON.stringify(THEME)};
  // 原型用 zoom:.86 缩放手机壳，会把所有计算值放大 1/0.86 倍。
  // 审计时归一化 zoom=1、宽 390，使计算值与 RN 的 CSS px 1:1 可比。
  document.documentElement.style.setProperty('--z', '1');
  app.style.width = '390px';
  app.style.maxWidth = '390px';
  app.style.height = '844px';
  app.style.zoom = '1';
  try { ${PROTO_EXPR}; } catch(e) { console.error('proto expr: ' + e.message); }
  return 'ok';
})()`);
await new Promise((r) => setTimeout(r, 900));
const protoRaw = await p.evaluate(extractJs(PROTO_ROOT));
p.ws.close();
p.proc.kill();

/* RN */
const r = await launch(PORT_RN);
await r.send('Page.navigate', { url: `${RN_URL}/` });
await new Promise((res) => setTimeout(res, 4000));
await r.evaluate(`(() => {
  try {
    localStorage.setItem('hst.theme', JSON.stringify({ name: ${JSON.stringify(THEME)}, riseFall: 'redUp', fontSizeLevel: 'normal' }));
  } catch(e) {}
  return 'ok';
})()`);
await r.send('Page.navigate', {
  url: `${RN_URL}/?route=${encodeURIComponent(ROUTE)}`,
});
await new Promise((res) => setTimeout(res, 14000));
/* RN Web 的根容器可能撑满视口；审计需要与原型同样的 390px 逻辑宽度 */
await r.evaluate(`(() => {
  try {
    const el = document.getElementById('root');
    if (el) { el.style.width = '390px'; el.style.maxWidth = '390px'; }
  } catch(e) {}
  return 'ok';
})()`);
await new Promise((res) => setTimeout(res, 500));
const rnRaw = await r.evaluate(extractJs(RN_ROOTS));
r.ws.close();
r.proc.kill();

/* 比对 */
const proto = typeof protoRaw === 'string' ? JSON.parse(protoRaw) : [];
const rn = typeof rnRaw === 'string' ? JSON.parse(rnRaw) : [];

const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
/** 行情数值归一化：把数字替换成 #，避免两次抓取间行情跳动造成误报 */
const normNum = (s) =>
  norm(s)
    .replace(/\s+/g, '')
    .replace(/\d/g, '#')
    .replace(/#+/g, '#');
/** 去掉所有空白后比较（处理「交易中」+ 时间 被 RN 拼在一行的情况） */
const normLoose = (s) => norm(s).replace(/\s+/g, '');

const pTexts = proto.map((n) => norm(n.text)).filter(Boolean);
const rTexts = rn.map((n) => norm(n.text)).filter(Boolean);
const pSet = new Set(pTexts);
const rSet = new Set(rTexts);
/** 数值归一化后的集合（用于行情类动态文本） */
const pSetN = new Set(pTexts.map(normNum));
const rSetN = new Set(rTexts.map(normNum));

/** 判断 a 是否被 b 集合中某个条目「宽松包含」（处理 RN 把两段文本合并成一段的情况） */
const covered = (a, setN, setLoose) => {
  const n = normNum(a);
  if (setN.has(n)) return true;
  for (const b of setLoose) {
    if (b.includes(normLoose(a)) && normLoose(a).length >= 2) return true;
  }
  return false;
};
const rLoose = rTexts.map(normLoose);
const pLoose = pTexts.map(normLoose);

const missing = [...pSet].filter((t) => !covered(t, rSetN, rLoose));
const extra = [...rSet].filter((t) => !covered(t, pSetN, pLoose));

console.log(`\n================ 审计：${PROTO_EXPR || '(默认)'} ↔ ${ROUTE} [${THEME}] ================`);
console.log(`原型节点 ${proto.length} / RN 节点 ${rn.length}`);
console.log(`原型文本 ${pSet.size} / RN 文本 ${rSet.size}`);

if (missing.length) {
  console.log(`\n【缺】原型有、RN 无（${missing.length}）：`);
  for (const m of missing) console.log(`   "${m}"`);
}
if (extra.length) {
  console.log(`\n【多】RN 有、原型无（${extra.length}）：`);
  for (const e of extra) console.log(`   "${e}"`);
}
if (!missing.length && !extra.length) console.log('\n✅ 文本集合完全一致');

const pFirst = new Map();
pTexts.forEach((t, i) => { if (!pFirst.has(t)) pFirst.set(t, i); });
const rFirst = new Map();
rTexts.forEach((t, i) => { if (!rFirst.has(t)) rFirst.set(t, i); });
const common = [...pSet].filter((t) => rSet.has(t));
let relOk = true;
for (let i = 1; i < common.length; i += 1) {
  if (rFirst.get(common[i - 1]) > rFirst.get(common[i])) {
    relOk = false;
    console.log(`\n⚠️ 顺序不一致：「${common[i - 1]}」→ 「${common[i]}」`);
  }
}
if (relOk) console.log('✅ 相对顺序一致');

/** 按归一化文本建索引（同文本保留全部出现，逐一配对） */
function groupByText(nodes) {
  const m = new Map();
  for (const n of nodes) {
    const t = normNum(n.text);
    if (!t) continue;
    if (!m.has(t)) m.set(t, []);
    m.get(t).push(n);
  }
  return m;
}
const pg = groupByText(proto);
const rg = groupByText(rn);

const nShadow = (s) => (s && s !== 'none' ? s.replace(/\s+/g, ' ') : 'none');
/** 归一化渐变：按图层拆分，逐层比较「类型 + 色标个数 + 端点色」 */
const nGrad = (s) => {
  if (!s || s === 'none') return 'none';
  const layers = [];
  let depth = 0;
  let buf = '';
  for (const ch of s) {
    if (ch === '(') { depth += 1; buf += ch; continue; }
    if (ch === ')') { depth -= 1; buf += ch; if (depth === 0) { layers.push(buf); buf = ''; } continue; }
    if (depth > 0) buf += ch;
  }
  if (buf.trim()) layers.push(buf.trim());
  return layers
    .map((l) => {
      const m = /((?:repeating-)?(?:linear|radial)-gradient)\(([^)]*)\)/.exec(l);
      if (!m) return l.replace(/\s+/g, '');
      const stops = m[2].split(/,(?![^(]*\))/).map((x) => x.trim().replace(/\s+/g, ' '));
      return `${m[1]}(${stops.length})[${stops[0]}|${stops[stops.length - 1]}]`;
    })
    .join(' , ');
};

let issues = 0;

for (const [text, pNodes] of pg) {
  const rNodes = rg.get(text);
  if (!rNodes) continue;
  const n = Math.min(pNodes.length, rNodes.length);
  for (let i = 0; i < n; i += 1) {
    const pe = pNodes[i];
    const re = rNodes[i];
    const diffs = [];
    for (const k of TEXT_KEYS) {
      const a = pe.style[k] ?? '';
      const b = re.style[k] ?? '';
      if (a === b) continue;
      diffs.push(`    ${k}: 原型=${a} | RN=${b}`);
    }
    /* 盒模型：取最近绘制祖先 */
    const pBox = pe.chain[0];
    const rBox = re.chain[0];
    if (pBox && rBox) {
      for (const k of BOX_KEYS) {
        let a = pBox.style[k] ?? '';
        let b = rBox.style[k] ?? '';
        if (a === b) continue;
        if (k === 'boxShadow') { a = nShadow(a); b = nShadow(b); if (a === b) continue; }
        if (k === 'backgroundImage') { a = nGrad(a); b = nGrad(b); if (a === b) continue; }
        if (k === 'borderTopColor' || k === 'borderBottomColor') {
          // 只有宽度为 0 时颜色无意义
          const wKey = k === 'borderTopColor' ? 'borderTopWidth' : 'borderBottomWidth';
          if ((pBox.style[wKey] ?? '0px') === '0px' || (rBox.style[wKey] ?? '0px') === '0px') continue;
        }
        diffs.push(`    [box ${pBox.cls || '?'} → ${rBox.cls || '?'}] ${k}: 原型=${a} | RN=${b}`);
      }
    }
    if (diffs.length) {
      console.log(`\n【${norm(pe.text)}】${pNodes.length > 1 ? `(#${i + 1})` : ''}`);
      console.log(diffs.join('\n'));
      issues += diffs.length;
    }
  }
}
console.log(`\n共 ${issues} 处样式差异`);

if (OUT) {
  fs.mkdirSync(path.dirname(path.join(ROOT, OUT)), { recursive: true });
  fs.writeFileSync(
    path.join(ROOT, OUT),
    JSON.stringify({ protoExpr: PROTO_EXPR, route: ROUTE, theme: THEME, proto, rn }, null, 1),
    'utf8',
  );
  console.log(`\n已写出 ${OUT}`);
}
