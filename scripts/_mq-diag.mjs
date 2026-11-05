// 定点验证：跑马灯「偶尔不走了」的非侵入式诊断
// 观察 1：连续 60s 采样 translateX，检测是否有停摆区间
// 观察 2：连续采样「单份内容宽度」，检测宽度抖动（宽度变化会导致动画重启跳回起点）
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9391',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9391/json/list')).json();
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
await send('Page.navigate', { url: 'http://localhost:8082/?route=Market' });
await new Promise((r) => setTimeout(r, 6000));

const sample = async () => {
  const r = await send('Runtime.evaluate', {
    expression: `(() => {
      const all = [...document.querySelectorAll('*')];
      // 跑马灯内层：transform 的 translateX 分量非 0（或 width>300 的 tickerInner）
      let inner = null;
      for (const e of all) {
        const cs = getComputedStyle(e);
        if (!cs.transform || cs.transform === 'none') continue;
        if (e.offsetWidth < 300 || e.offsetHeight > 60) continue;
        const m = cs.transform.match(/matrix\\(([^)]+)\\)/);
        const tx = m ? Number(m[1].split(',')[4]) : 0;
        if (Math.abs(tx) > 0.5 || !inner) { inner = e; if (Math.abs(tx) > 0.5) break; }
      }
      if (!inner) return null;
      const t = getComputedStyle(inner).transform;
      const m = t.match(/matrix\\(([^)]+)\\)/);
      const tx = m ? Number(m[1].split(',')[4]) : 0;
      // 单份内容宽度：inner 的第一个子元素
      const copy1 = inner.firstElementChild;
      return JSON.stringify({ tx, w: copy1 ? copy1.offsetWidth : null, iw: inner.offsetWidth });
    })()`,
    returnByValue: true,
  });
  const v = r.result?.result?.value;
  return v ? JSON.parse(v) : null;
};

console.log('--- 观察 1/2：60s 连续采样 ---');
const rows = [];
const t0 = Date.now();
while (Date.now() - t0 < 60000) {
  const s = await sample();
  if (s) rows.push({ t: Date.now() - t0, ...s });
  await new Promise((r) => setTimeout(r, 1000));
}

console.log('样本数', rows.length);
// 宽度抖动
const widths = [...new Set(rows.map((r) => r.w))];
console.log('单份宽度取值:', widths.join(', '));
let maxJump = 0;
let jumpAt = null;
for (let i = 1; i < rows.length; i++) {
  const d = Math.abs(rows[i].tx - rows[i - 1].tx);
  if (d > maxJump) { maxJump = d; jumpAt = rows[i].t; }
}
console.log('最大单步位移', maxJump.toFixed(1), '@', jumpAt, 'ms');

// 停摆检测：连续两次采样位移差 < 1px 且值不变
let stalls = [];
for (let i = 1; i < rows.length; i++) {
  if (Math.abs(rows[i].tx - rows[i - 1].tx) < 0.5) {
    stalls.push(rows[i].t);
  } else if (stalls.length) {
    // 连续停摆段
  }
}
console.log('停摆采样点数', stalls.length, '/', rows.length);
console.log('tx 范围', rows[0]?.tx, '→', rows[rows.length - 1]?.tx);
console.log('前 12 个:', rows.slice(0, 12).map((r) => `${r.t}:${r.tx.toFixed(0)}/${r.w}`).join(' '));
console.log('后 12 个:', rows.slice(-12).map((r) => `${r.t}:${r.tx.toFixed(0)}/${r.w}`).join(' '));

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-mq-diag.png', Buffer.from(shot.result.data, 'base64'));
console.log('saved');
ws.close();
proc.kill();
process.exit(0);
