/**
 * 调试：测量 CSS 行盒（strut）与 RN Text 的差异，确定 lineHeight 补偿量。
 */
import { spawn } from 'node:child_process';

const PORT = 9397;
const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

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
      return { __err: res.result.exceptionDetails.exception?.description };
    }
    return res.result?.result?.value;
  }
  return { proc, ws, send, evaluate };
}

/* ---------------- CSS 侧 ---------------- */
const p = await launch(PORT);
await p.send('Page.navigate', { url: 'file:///D:/Users/Administrator/Desktop/hst/index.html' });
await new Promise((r) => setTimeout(r, 2200));
const css = await p.evaluate(`(() => {
  document.documentElement.style.setProperty('--z','1');
  document.body.innerHTML = '<div id="probe" style="font-size:16px;line-height:normal"></div>';
  const host = document.getElementById('probe');

  const measure = (innerHTML, hostStyle) => {
    host.innerHTML = innerHTML;
    Object.assign(host.style, { fontSize: '16px', lineHeight: 'normal' });
    if (hostStyle) Object.assign(host.style, hostStyle);
    const hr = host.getBoundingClientRect();
    const span = host.querySelector('span');
    const sr = span ? span.getBoundingClientRect() : null;
    return {
      boxH: +hr.height.toFixed(1),
      glyphTop: sr ? +(sr.y - hr.y).toFixed(1) : null,
      glyphH: sr ? +sr.height.toFixed(1) : null,
    };
  };

  const out = {
    /* 原型情形：16px block 内放 12px inline */
    strut16_inline12: measure('<span style="font-size:12px">X</span>'),
    /* 纯 12px block */
    block12: measure('X', { fontSize: '12px' }),
    /* 12px block + 显式 line-height 25 */
    block12_lh25: measure('X', { fontSize: '12px', lineHeight: '25px' }),
    /* 12px block + 显式 line-height 24 */
    block12_lh24: measure('X', { fontSize: '12px', lineHeight: '24px' }),
    /* 16px block + 12px span + 显式 line-height */
    strut16_inline12_lh25: measure('<span style="font-size:12px">X</span>', { lineHeight: '25px' }),
  };
  return JSON.stringify(out, null, 1);
})()`);
p.ws.close();
p.proc.kill();

/* ---------------- RNW 侧 ---------------- */
const r = await launch(PORT + 1);
await r.send('Page.navigate', { url: 'http://localhost:8081/' });
await new Promise((res) => setTimeout(res, 6000));
const rn = await r.evaluate(`(() => {
  document.body.innerHTML = '<div id="probe" style="font-size:16px"></div>';
  const host = document.getElementById('probe');
  const measure = (innerHTML, hostStyle) => {
    host.innerHTML = innerHTML;
    Object.assign(host.style, { fontSize: '16px' });
    if (hostStyle) Object.assign(host.style, hostStyle);
    const hr = host.getBoundingClientRect();
    const span = host.querySelector('span');
    const sr = span ? span.getBoundingClientRect() : null;
    return {
      boxH: +hr.height.toFixed(1),
      glyphTop: sr ? +(sr.y - hr.y).toFixed(1) : null,
      glyphH: sr ? +sr.height.toFixed(1) : null,
    };
  };
  const out = {
    strut16_inline12: measure('<span style="font-size:12px">X</span>'),
    block12: measure('X', { fontSize: '12px' }),
    block12_lh25: measure('X', { fontSize: '12px', lineHeight: '25px' }),
    block12_lh24: measure('X', { fontSize: '12px', lineHeight: '24px' }),
    strut16_inline12_lh25: measure('<span style="font-size:12px">X</span>', { lineHeight: '25px' }),
  };
  return JSON.stringify(out, null, 1);
})()`);
r.ws.close();
r.proc.kill();

console.log('=== CSS 原生 ===');
console.log(css);
console.log('=== RNW ===');
console.log(rn);
process.exit(0);
