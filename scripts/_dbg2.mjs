/**
 * 调试：逐步定位 EXTRACT 表达式失效的原因。
 */
import fs from 'node:fs';
import { spawn } from 'node:child_process';

const s = fs.readFileSync('scripts/audit-page.mjs', 'utf8');
const EXTRACT = s.match(/const EXTRACT = `([\s\S]*?)`;/)[1];
const ROOTFN = `const subs = document.querySelectorAll('#app .sub');
     if (!subs.length) return null;
     const last = subs[subs.length - 1];
     return last.querySelector('.fbody') || last;`;
const expr = EXTRACT.replace('__ROOTFN__', ROOTFN);

console.log('expr len:', expr.length);
console.log('contains ${:', expr.includes('${'));
console.log('contains backtick:', expr.includes('`'));

const PORT = 9381;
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
await send('Page.navigate', { url: 'file:///D:/Users/Administrator/Desktop/hst/index.html' });
await new Promise((r) => setTimeout(r, 2200));
await send('Runtime.evaluate', {
  expression: `(() => { try { localStorage.setItem('hst_logged','1'); S.logged=true; S.opened=true; } catch(e){} F['新股IPO'](); return 'ok'; })()`,
  returnByValue: true,
});

const tests = {
  'plain': '1+1',
  'expr direct': expr,
  'expr in fn': `(() => { return ${expr}; })()`,
};

for (const [name, e] of Object.entries(tests)) {
  for (const aw of [false, true]) {
    const res = await send('Runtime.evaluate', {
      expression: e,
      returnByValue: true,
      awaitPromise: aw,
    });
    const v = res.result?.result?.value;
    console.log(
      `[${name}] awaitPromise=${aw} type=${res.result?.result?.type} value=${String(v).slice(0, 90)}`,
    );
    if (res.result?.exceptionDetails) {
      console.log('   exc:', res.result.exceptionDetails.exception?.description?.slice(0, 150));
    }
  }
}
ws.close();
proc.kill();
process.exit(0);
