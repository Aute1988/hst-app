// 渲染模式 A/B 锐度对比
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const CASES = ['A', 'B', 'C', 'D', 'E'];

async function shot(caseId) {
  const port = 9350 + CASES.indexOf(caseId);
  const proc = spawn(
    chrome,
    [
      '--headless=new',
      '--no-sandbox',
      `--remote-debugging-port=${port}`,
      '--window-size=390,844',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  await new Promise((r) => setTimeout(r, 2200));
  const { default: WS } = await import('ws');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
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
  await send('Page.navigate', {
    url: `file:///d:/Users/Administrator/Desktop/hst/.tmp-render-cases.html?c=${caseId}`,
  });
  await new Promise((r) => setTimeout(r, 2500));

  // 找文字位置
  const loc = await send('Runtime.evaluate', {
    expression: `(() => {
      const t = document.querySelector('text') || [...document.querySelectorAll('div')].find(d=>d.children.length===0 && (d.textContent||'').includes('393.96'));
      if(!t) return 'nf';
      const r = t.getBoundingClientRect();
      return JSON.stringify({x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)});
    })()`,
    returnByValue: true,
  });
  const s = loc.result?.result?.value;
  let box = [0, 0, 390, 844];
  if (s && s !== 'nf') {
    const o = JSON.parse(s);
    box = [o.x - 6, o.y - 6, o.w + 12, o.h + 12];
  }
  const clip = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: box[0], y: box[1], width: box[2], height: box[3], scale: 6 },
  });
  fs.writeFileSync(`.tmp-case-${caseId}.png`, Buffer.from(clip.result.data, 'base64'));
  ws.close();
  proc.kill();
  return s;
}

for (const c of CASES) {
  const loc = await shot(c);
  console.log(c, loc);
}
process.exit(0);
