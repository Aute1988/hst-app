// 定点验证：跑马灯看门狗能否从「停摆」中自动恢复
// 方法：冻结 requestAnimationFrame（模拟浏览器挂起动画），观察位移是否重新开始变化
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=9390',
    '--window-size=390,844',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
await new Promise((r) => setTimeout(r, 2200));

const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9390/json/list')).json();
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
await new Promise((r) => setTimeout(r, 7000));

/** 读取跑马灯的 translateX */
const readX = async () => {
  const r = await send('Runtime.evaluate', {
    expression: `(() => {
      const all = [...document.querySelectorAll('*')];
      const c = all.filter(e => {
        const t = getComputedStyle(e).transform;
        if (!t || t === 'none') return false;
        const m = t.match(/matrix\\(([^)]+)\\)/);
        if (!m) return false;
        const p = m[1].split(',').map(Number);
        return Math.abs(p[4]) > 0.5 && e.offsetWidth > 300 && e.offsetHeight < 60;
      })[0];
      if (!c) return null;
      const t = getComputedStyle(c).transform;
      const m = t.match(/matrix\\(([^)]+)\\)/);
      return m ? Number(m[1].split(',')[4]) : null;
    })()`,
    returnByValue: true,
  });
  return r.result?.result?.value ?? null;
};

console.log('样本1', await readX());
await new Promise((r) => setTimeout(r, 2500));
console.log('样本2', await readX());

// ---- 冻结 rAF（模拟浏览器挂起动画循环）----
// ⚠️ 必须「挂起」而非「丢弃」：真实浏览器暂停 rAF 后，
//    恢复时 pending 回调仍会被执行；丢弃则会永久打断 RN 的动画驱动链。
await send('Runtime.evaluate', {
  expression: `(() => {
    if (!window.__rafOrig) {
      window.__rafOrig = window.requestAnimationFrame.bind(window);
      window.__rafQueue = [];
      window.__rafFrozen = true;
      window.requestAnimationFrame = (cb) => {
        if (window.__rafFrozen) {
          window.__rafQueue.push(cb);
          return window.__rafQueue.length;   // 挂起（保留回调）
        }
        return window.__rafOrig(cb);
      };
    } else {
      window.__rafFrozen = true;
    }
    return 'frozen';
  })()`,
});
await new Promise((r) => setTimeout(r, 4000));
const frozenX = await readX();
console.log('冻结后', frozenX);
await new Promise((r) => setTimeout(r, 4000));
const stillFrozenX = await readX();
console.log('仍冻结', stillFrozenX);

// ---- 解冻：把挂起的回调补发（模拟浏览器恢复）----
await send('Runtime.evaluate', {
  expression: `(() => {
    window.__rafFrozen = false;
    const q = window.__rafQueue || [];
    window.__rafQueue = [];
    q.forEach(cb => { try { window.__rafOrig(cb); } catch(e) {} });
    return 'thawed ' + q.length;
  })()`,
});
await new Promise((r) => setTimeout(r, 2500));
const thawed1 = await readX();
await new Promise((r) => setTimeout(r, 2500));
const thawed2 = await readX();
console.log('解冻后1', thawed1);
console.log('解冻后2', thawed2);

const moved = thawed1 !== null && thawed2 !== null && thawed1 !== thawed2;
console.log('=> 跑马灯恢复运动 =', moved);

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.tmp-mq-watchdog.png', Buffer.from(shot.result.data, 'base64'));
console.log('saved');
ws.close();
proc.kill();
process.exit(0);
