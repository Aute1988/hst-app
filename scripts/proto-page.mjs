/**
 * 抽取原型**运行期**页面的 DOM 树 + 关键计算样式，输出 JSON。
 *
 * 权威来源：`index.html` 运行期（`F.xxx()` / `openFeat()` 调用后取 DOM）。
 * 静态快照 `组件/**.html` 仅作参考，运行期优先。
 *
 * 用法: node scripts/proto-page.mjs <FnName> <outFile> [theme]
 *   例: node scripts/proto-page.mjs 新股IPO .tmp-page-ipo.json white
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const FN = process.argv[2];
const OUT = process.argv[3] ?? '.tmp-page.json';
const THEME = process.argv[4] ?? 'white';
const PORT = 9343;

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
await send('Emulation.setDeviceMetricsOverride', {
  width: 390,
  height: 844,
  deviceScaleFactor: 2,
  mobile: true,
});
await send('Page.navigate', {
  url: `file:///D:/Users/Administrator/Desktop/hst/index.html`,
});
await new Promise((r) => setTimeout(r, 2200));

const extract = `(() => {
  const app = document.getElementById('app');
  app.dataset.theme = ${JSON.stringify(THEME)};
  const FN = ${JSON.stringify(FN)};
  if (typeof F[FN] === 'function') { try { F[FN](); } catch(e) { return 'ERR:' + e.message; } }
  // 找到内容根
  let root = document.querySelector('.fbody') || document.querySelector('.scroll') || document.getElementById('app');
  const SKIP = new Set(['SCRIPT','STYLE','LINK','META','TITLE','HEAD']);
  const out = [];
  function walk(el, depth) {
    if (!el || depth > 14) return;
    for (const c of el.children) {
      if (SKIP.has(c.tagName)) continue;
      const cls = (c.className && typeof c.className === 'string') ? c.className : '';
      const cs = getComputedStyle(c);
      const own = [...c.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join('').trim();
      const node = {
        tag: c.tagName.toLowerCase(),
        cls,
        text: own || undefined,
        style: {
          display: cs.display,
          flexDirection: cs.flexDirection,
          alignItems: cs.alignItems,
          justifyContent: cs.justifyContent,
          gap: cs.gap,
          gridTemplateColumns: cs.gridTemplateColumns,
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
          lineHeight: cs.lineHeight,
          letterSpacing: cs.letterSpacing,
          opacity: cs.opacity,
          position: cs.position,
          textAlign: cs.textAlign,
          overflow: cs.overflow,
          flex: cs.flex,
        },
      };
      out.push(node);
      walk(c, depth + 1);
    }
  }
  walk(root, 0);
  return JSON.stringify({ fn: FN, theme: ${JSON.stringify(THEME)}, count: out.length, nodes: out }, null, 1);
})()`;

const res = await send('Runtime.evaluate', {
  expression: extract,
  returnByValue: true,
});
const v = res.result?.result?.value;
if (typeof v === 'string' && v.startsWith('ERR:')) {
  console.log(v);
} else {
  fs.writeFileSync(OUT, v ?? 'null', 'utf8');
  const parsed = JSON.parse(v);
  console.log(`页面 ${parsed.fn} [${parsed.theme}] 节点数 ${parsed.count} -> ${OUT}`);
}

ws.close();
proc.kill();
process.exit(0);
