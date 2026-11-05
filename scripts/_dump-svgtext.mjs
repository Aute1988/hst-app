// Dump SVG text 的真实 DOM markup
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9371',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9371/json/list')).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WS(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const send = (method, params = {}) => {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve) => pending.set(msgId, resolve));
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
await send('Page.navigate', { url: 'http://localhost:8082/?route=Landscape' });
await new Promise((r) => setTimeout(r, 7000));

const dump = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[data-testid="route-Landscape"]');
    const svg = root.querySelector('svg');
    const t = svg.querySelector('text');
    const r = t.getBoundingClientRect();
    return JSON.stringify({
      outer: t.outerHTML,
      svgOuter: svg.outerHTML.slice(0, 400),
      rect: {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)},
      bodyFont: getComputedStyle(document.body).fontFamily,
    }, null, 1);
  })()`,
  returnByValue: true,
});
console.log(dump.result?.result?.value);

console.log('saved');
ws.close();
proc.kill();
process.exit(0);
