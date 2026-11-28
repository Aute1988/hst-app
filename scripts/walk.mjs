// 遍历 RN 应用的所有主要页面，收集运行时错误
import { spawn } from 'node:child_process';

const APP = process.argv[2] || 'http://localhost:11113';

const chrome =
  process.env.CHROME_PATH ||
  'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(chrome, [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--remote-debugging-port=9336',
  '--window-size=390,844',
  'about:blank',
]);

await new Promise((r) => setTimeout(r, 2500));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9336/json/list')).json();
const page = targets.find((t) => t.type === 'page');

const ws = new WS(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const consoleErrors = [];

function send(method, params = {}) {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve) => pending.set(msgId, resolve));
}
ws.on('message', (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(
      m.params?.exceptionDetails?.exception?.description ||
        m.params?.exceptionDetails?.text ||
        'unknown exception',
    );
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    consoleErrors.push(
      m.params.args.map((a) => a.value ?? a.description ?? '').join(' '),
    );
  }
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
await send('Page.navigate', { url: APP });
await new Promise((r) => setTimeout(r, 7000));

async function evalJs(expression) {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true });
  return res.result?.result?.value ?? null;
}

async function clickText(text, exact = false) {
  const src = `(() => {
    const T = ${JSON.stringify(text)};
    const nodes = [...document.querySelectorAll('div,span,button,a')];
    const hit = nodes.filter(n => {
      const t = (n.innerText || '').trim();
      return ${exact ? 't === T' : 't.includes(T)'};
    }).filter(n => n.children.length === 0 || n.getBoundingClientRect().height < 60);
    const el = hit[hit.length - 1];
    if (!el) return null;
    el.dispatchEvent(new MouseEvent('mousedown', {bubbles:true}));
    el.dispatchEvent(new MouseEvent('mouseup', {bubbles:true}));
    el.dispatchEvent(new MouseEvent('click', {bubbles:true}));
    return { text: el.innerText.trim().slice(0,30) };
  })()`;
  return evalJs(src);
}

async function snapshot(label) {
  const v = await evalJs(`(() => {
    const root = document.getElementById('root');
    return {
      text: root ? root.innerText.replace(/\\n+/g,' | ').slice(0,300) : '(no root)',
    };
  })()`);
  console.log('\n### ' + label + '\n' + (v?.text ?? JSON.stringify(v)));
}

await snapshot('初始');

const tabs = ['自选', '开户', '动态', '我的', '市场'];
for (const t of tabs) {
  const hit = await clickText(t, true);
  if (hit) {
    await new Promise((r) => setTimeout(r, 2500));
    await snapshot('Tab: ' + t);
  } else {
    console.log('\n### Tab: ' + t + ' -> 未找到');
  }
}

console.log('\n===== RUNTIME ERRORS =====');
console.log(consoleErrors.length ? consoleErrors.join('\n---\n') : '(none)');

ws.close();
proc.kill();
process.exit(0);
