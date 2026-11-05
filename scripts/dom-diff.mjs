/**
 * 页面级 DOM 比对 —— 原型运行期 DOM ↔ RN Web 实际渲染 DOM。
 *
 * 这是**代码级审计**的核心工具：不看截图，直接对比两个真实 DOM 的
 * 元素序列 / 类名 / 文本 / 计算样式。
 *
 * 用法:
 *   node scripts/dom-diff.mjs <原型Fn名> <RN路由名> [主题] [RN URL]
 *   例: node scripts/dom-diff.mjs 新股IPO Ipo white
 *
 * 前置：RN Web 已启动（`npx expo start --web --port 8081`）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FN = process.argv[2];
const ROUTE = process.argv[3];
const THEME = process.argv[4] ?? 'white';
const RN_URL = process.argv[5] ?? 'http://localhost:8081';

if (!FN || !ROUTE) {
  console.error('用法: node scripts/dom-diff.mjs <原型Fn名> <RN路由名> [主题] [RN URL]');
  process.exit(1);
}

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

/* ------------------------------------------------------------------ *
 * 浏览器会话
 * ------------------------------------------------------------------ */
async function launch(port) {
  const proc = spawn(
    chrome,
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
    const res = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.result?.exceptionDetails) {
      return { __err: res.result.exceptionDetails.text };
    }
    return res.result?.result?.value;
  }
  return { proc, ws, send, evaluate };
}

/* ------------------------------------------------------------------ *
 * DOM 抽取脚本（原型与 RN 共用）
 * ------------------------------------------------------------------ */
const EXTRACT = `
(() => {
  const SKIP = new Set(['SCRIPT','STYLE','LINK','META','TITLE','HEAD','NOSCRIPT']);
  const root = document.querySelector('__ROOTSEL__');
  if (!root) return JSON.stringify({ err: 'no root' });
  const out = [];
  function walk(el, depth) {
    if (!el || depth > 18) return;
    for (const c of el.children) {
      if (SKIP.has(c.tagName)) continue;
      const cls = (c.className && typeof c.className === 'string') ? c.className : '';
      const cs = getComputedStyle(c);
      const own = [...c.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join('').trim();
      out.push({
        tag: c.tagName.toLowerCase(),
        cls,
        text: own,
        depth,
        style: {
          display: cs.display,
          flexDirection: cs.flexDirection,
          alignItems: cs.alignItems,
          justifyContent: cs.justifyContent,
          gap: cs.gap,
          padding: cs.padding,
          margin: cs.margin,
          width: cs.width,
          height: cs.height,
          borderRadius: cs.borderRadius,
          border: cs.border,
          boxShadow: cs.boxShadow,
          backgroundColor: cs.backgroundColor,
          fontSize: cs.fontSize,
          fontWeight: cs.fontWeight,
          color: cs.color,
          opacity: cs.opacity,
          position: cs.position,
        },
      });
      walk(c, depth + 1);
    }
  }
  walk(root, 0);
  return JSON.stringify(out);
})()`;

/* ------------------------------------------------------------------ *
 * 1. 原型运行期
 * ------------------------------------------------------------------ */
const p = await launch(9350);
await p.send('Page.navigate', {
  url: `file:///${ROOT.replace(/\\/g, '/')}/index.html`,
});
await new Promise((r) => setTimeout(r, 2200));
await p.evaluate(`(() => {
  document.getElementById('app').dataset.theme = ${JSON.stringify(THEME)};
  try { F[${JSON.stringify(FN)}](); } catch(e) {}
  let root = document.querySelector('.fbody') || document.querySelector('.scroll');
  if (!root) { root = document.createElement('div'); root.id='__ROOT__'; document.body.appendChild(root); }
  else { const w = document.createElement('div'); w.id='__ROOT__'; root.parentNode.insertBefore(w, root); w.appendChild(root); }
  return 'ok';
})()`);
const protoRaw = await p.evaluate(EXTRACT.replace('__ROOTSEL__', '#__ROOT__'));
p.ws.close();
p.proc.kill();

/* ------------------------------------------------------------------ *
 * 2. RN Web
 * ------------------------------------------------------------------ */
const r = await launch(9351);
// 先设主题（localStorage），再导航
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
await new Promise((res) => setTimeout(res, 15000));
const rnRaw = await r.evaluate(
  EXTRACT.replace('__ROOTSEL__', '[data-testid="route-' + ROUTE + '"]'),
);
r.ws.close();
r.proc.kill();

/* ------------------------------------------------------------------ *
 * 3. 比对
 * ------------------------------------------------------------------ */
const proto = JSON.parse(protoRaw);
const rn = JSON.parse(rnRaw?.__err ? '[]' : rnRaw ?? '[]');

console.log(`\n=== DOM 比对：${FN} ↔ ${ROUTE} [${THEME}] ===`);
console.log(`原型节点 ${proto.length} / RN 节点 ${rn.length}\n`);

const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();

/** 文本序列（按出现顺序） */
const pTexts = proto.map((n) => norm(n.text)).filter(Boolean);
const rTexts = rn.map((n) => norm(n.text)).filter(Boolean);

const pSet = new Set(pTexts);
const rSet = new Set(rTexts);
const missing = [...pSet].filter((t) => !rSet.has(t));
const extra = [...rSet].filter((t) => !pSet.has(t));

if (missing.length) {
  console.log(`【缺】原型有、RN 无（${missing.length}）：`);
  for (const m of missing) console.log(`   "${m}"`);
}
if (extra.length) {
  console.log(`\n【多】RN 有、原型无（${extra.length}）：`);
  for (const e of extra) console.log(`   "${e}"`);
}
if (!missing.length && !extra.length) console.log('✅ 文本集合完全一致');

/* 顺序 */
const rFirst = new Map();
rTexts.forEach((t) => {
  if (!rFirst.has(t)) rFirst.set(t, rTexts.indexOf(t));
});
const pFirst = new Map();
pTexts.forEach((t) => {
  if (!pFirst.has(t)) pFirst.set(t, pTexts.indexOf(t));
});
const common = [...pSet].filter((t) => rSet.has(t));
const relOrder = common.every((t, i) => {
  if (i === 0) return true;
  const prev = common[i - 1];
  return rFirst.get(prev) <= rFirst.get(t);
});
console.log(`\n相对顺序：${relOrder ? '✅ 一致' : '⚠️ 不一致'}`);
if (!relOrder) {
  console.log('  原型: ' + common.join(' > '));
  console.log('  RN  : ' + common.map((t) => `${t}@${rFirst.get(t)}`).join(' > '));
}

console.log('\n--- 原型类名 ---');
console.log([...new Set(proto.map((n) => n.cls).filter(Boolean))].join(' | '));
console.log('--- RN 类名 ---');
console.log([...new Set(rn.map((n) => n.cls).filter(Boolean))].join(' | '));

const safe = (s) => String(s).replace(/[\\/:*?"<>|]/g, '_');
fs.writeFileSync(
  path.join(ROOT, `.tmp/proto-${safe(FN)}-${THEME}.json`),
  JSON.stringify(proto, null, 1),
  'utf8',
);
fs.writeFileSync(
  path.join(ROOT, `.tmp/rn-${safe(ROUTE)}-${THEME}.json`),
  JSON.stringify(rn, null, 1),
  'utf8',
);
