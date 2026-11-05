/**
 * 伪元素几何探针 —— 用 CDP `DOM.getBoxModel({ pseudoType })` 测量
 * `::before` / `::after` 的真实渲染矩形。
 *
 * 原型大量用伪元素承载**可见文字**（如 `.faq .q2:after{content:"+"}`、
 * `.menu div:after{content:"›"}`），
 * 而 `Range.getClientRects()` / `getBoundingClientRect()` **取不到伪元素**，
 * 导致审计脚本完全看不见它们 → RN 侧「多出」`+`/`−` 却查不出原因。
 *
 * 用法:
 *   node scripts/probe-pseudo.mjs <url> <selector> [theme] [waitMs]
 * 例:
 *   node scripts/probe-pseudo.mjs file:///.../index.html ".faq .q2"
 */
import { spawn } from 'node:child_process';

const URL_ = process.argv[2];
const SELECTOR = process.argv[3] ?? '.faq .q2';
const THEME = process.argv[4] ?? 'white';
const WAIT = Number(process.argv[5] || 3000);
const PORT = 9362;

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`,
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = targets.find((t) => t.type === 'page');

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
await send('DOM.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width: 390,
  height: 844,
  deviceScaleFactor: 2,
  mobile: true,
});
await send('Page.navigate', { url: URL_ });
await new Promise((r) => setTimeout(r, WAIT));

/* 主题 + 登录态 + 归一化缩放（与 audit-page.mjs 一致） */
await send('Runtime.evaluate', {
  expression: `(() => {
    const app = document.getElementById('app');
    if (app) app.dataset.theme = ${JSON.stringify(THEME)};
    document.documentElement.style.setProperty('--z', '1');
    try {
      localStorage.setItem('hst_logged','1');
      localStorage.setItem('hst_opened','1');
      if (typeof S !== 'undefined') { S.logged = true; S.opened = true; }
    } catch (e) {}
    return 'ok';
  })()`,
  returnByValue: true,
});

const doc = await send('DOM.getDocument', { depth: 1 });
const rootNodeId = doc.result.root.nodeId;

const found = await send('DOM.querySelectorAll', {
  nodeId: rootNodeId,
  selector: SELECTOR,
});
const nodeIds = found.result.nodeIds || [];

const out = [];
for (const nodeId of nodeIds) {
  const described = await send('DOM.describeNode', { nodeId });
  const attrs = described.result?.node?.attributes || [];
  const idx = attrs.indexOf('data-px');
  const marker = idx >= 0 ? attrs[idx + 1] : null;

  for (const pseudoType of ['before', 'after']) {
    const res = await send('DOM.getBoxModel', { nodeId, pseudoType });
    if (res.error) continue;
    const q = res.result?.model?.content;
    if (!q || q.length < 8) continue;
    const xs = [];
    const ys = [];
    for (let i = 0; i < q.length; i += 2) {
      xs.push(q[i]);
      ys.push(q[i + 1]);
    }
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    out.push({
      nodeId,
      marker,
      pseudoType,
      x: +x.toFixed(2),
      y: +y.toFixed(2),
      w: +(Math.max(...xs) - x).toFixed(2),
      h: +(Math.max(...ys) - y).toFixed(2),
    });
  }
}

console.log(JSON.stringify(out, null, 1));
ws.close();
proc.kill();
process.exit(0);
