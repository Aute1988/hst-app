import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(CHROME, ['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars','--remote-debugging-port=9480','--window-size=390,844','about:blank'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const { default: WS } = await import('ws');
const targets = await (await fetch('http://127.0.0.1:9480/json/list')).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WS(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map();
const send = (m, p = {}) => { const i = ++id; ws.send(JSON.stringify({id:i,method:m,params:p})); return new Promise(r=>pending.set(i,r)); };
ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
await new Promise((r) => ws.on('open', r));
await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable'); await send('CSS.enable');
await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:2, mobile:true });
const ev = async (e) => (await send('Runtime.evaluate', { expression:e, returnByValue:true })).result?.result?.value;
await send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g,'/')}/20261102.html` });
await new Promise(r=>setTimeout(r,3200));
await ev(`(() => { const app=document.getElementById('app'); app.dataset.theme='dark'; document.documentElement.style.setProperty('--z','1'); app.style.width='390px'; app.style.maxWidth='390px'; app.style.height='844px'; app.style.zoom='1'; switchTab('market'); setM('港股'); return 'ok'; })()`);
await new Promise(r=>setTimeout(r,800));
const doc = await send('DOM.getDocument', { depth: -1 });
const node = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '.blk.ipo' });
const box = await send('DOM.getBoxModel', { nodeId: node.result.nodeId });
const styles = await send('CSS.getComputedStyleForNode', { nodeId: node.result.nodeId });
console.log(JSON.stringify(styles.result.computedStyle.filter(s=>/border|shadow/i.test(s.name)),null,1));
// matched rules
const matched = await send('CSS.getMatchedStylesForNode', { nodeId: node.result.nodeId });
const rules = [];
for (const r of (matched.result.matchedCSSRules||[])) {
  const props = (r.rule.style.cssProperties||[]).filter(p=>/border/.test(p.name) && p.value && p.value!=='none' && p.value!=='0px');
  if (props.length) rules.push({ sel: r.rule.selectorList.text, props: props.map(p=>p.name+':'+p.value+(p.important?' !imp':'')) });
}
console.log('MATCHED:'); console.log(JSON.stringify(rules,null,1));
ws.close(); proc.kill(); process.exit(0);
