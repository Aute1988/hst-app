import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(CHROME, ['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars','--remote-debugging-port=9482','--window-size=390,844','about:blank'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9482/json/list')).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WS(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map();
const send = (m, p = {}) => { const i = ++id; ws.send(JSON.stringify({id:i,method:m,params:p})); return new Promise(r=>pending.set(i,r)); };
ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
await new Promise((r) => ws.on('open', r));
await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable'); await send('CSS.enable');
await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:2, mobile:true });
await send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g,'/')}/20261102.html` });
await new Promise(r=>setTimeout(r,3200));
// 找出包含 target 规则的 CSSStyleSheet + 其 media 上下文
const out = await send('Runtime.evaluate', { expression: `(() => {
  const sheets = [...document.styleSheets];
  const res = [];
  for (const sh of sheets) {
    let rules; try { rules = sh.cssRules; } catch(e) { continue; }
    const walk = (list, media) => {
      for (const r of list) {
        if (r.cssRules) { walk(r.cssRules, r.conditionText || media); }
        else if (r.selectorText && /theme-card\s*,\s*\.erp/.test(r.selectorText)) {
          res.push({ media: media || '(none)', sel: r.selectorText.slice(0,90), border: (r.style.borderColor||'') + ' / ' + (r.style.getPropertyValue('border-color')||'') });
        }
      }
    };
    walk(rules, null);
  }
  return JSON.stringify(res, null, 1);
})()`, returnByValue: true });
console.log(out.result?.result?.value);
ws.close(); proc.kill(); process.exit(0);
