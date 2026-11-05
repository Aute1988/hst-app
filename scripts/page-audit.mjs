/**
 * 页面级代码审计 —— 比对原型**运行期** DOM ↔ RN 屏幕组件源码。
 *
 * 输出三类差异：
 *   TEXT-MISSING  原型有、RN 缺（缺少的必须加）
 *   TEXT-EXTRA    RN 有、原型无（多余的必须删）
 *   ORDER-MISMATCH 同为双方共有，但顺序/归属不一致
 *
 * 用法: node scripts/page-audit.mjs <原型Fn名> <RN 屏幕文件>
 *   例: node scripts/page-audit.mjs 新股IPO src/screens/IpoScreen.tsx
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FN = process.argv[2];
const RN_FILE = process.argv[3];
if (!FN || !RN_FILE) {
  console.error('用法: node scripts/page-audit.mjs <原型Fn名> <RN 屏幕文件>');
  process.exit(1);
}

/* ------------------------------------------------------------------ *
 * 1. 抽取原型运行期 DOM 的可见文本序列
 * ------------------------------------------------------------------ */
const PORT = 9344;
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
await send('Page.navigate', { url: `file:///${ROOT.replace(/\\/g, '/')}/index.html` });
await new Promise((r) => setTimeout(r, 2200));

const expr = `(() => {
  const FN = ${JSON.stringify(FN)};
  if (typeof F[FN] === 'function') { try { F[FN](); } catch(e) { return JSON.stringify({err:e.message}); } }
  let root = document.querySelector('.fbody') || document.querySelector('.scroll') || document.getElementById('app');
  const out = [];
  const SKIP = new Set(['SCRIPT','STYLE','LINK','META','TITLE','HEAD','SVG','PATH','CIRCLE','RECT','LINE','POLYLINE','POLYGON','G','DEFS','TEXT','TSPAN','ELLIPSE','USE','SYMBOL','CLIPPATH','LINEARGRADIENT','RADIALGRADIENT','STOP']);
  function walk(el, depth) {
    if (!el || depth > 14) return;
    for (const c of el.children) {
      if (SKIP.has(c.tagName)) continue;
      const cls = (c.className && typeof c.className === 'string') ? c.className : '';
      const own = [...c.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join('').trim();
      if (own) out.push({ tag: c.tagName.toLowerCase(), cls, text: own });
      walk(c, depth + 1);
    }
  }
  walk(root, 0);
  return JSON.stringify(out);
})()`;

const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
ws.close();
proc.kill();

const raw = res.result?.result?.value;
if (!raw) {
  console.error('原型抽取失败');
  process.exit(1);
}
const proto = JSON.parse(raw);
if (proto.err) {
  console.error('原型执行出错: ' + proto.err);
  process.exit(1);
}

/* ------------------------------------------------------------------ *
 * 2. 抽取 RN 屏幕源码里的字符串字面量（含其 import 的本地数据文件）
 * ------------------------------------------------------------------ */
const rnSrc = fs.readFileSync(path.join(ROOT, RN_FILE), 'utf8');

/** 收集一个文件里所有字符串字面量 */
function collectLiterals(src) {
  const out = [];
  // 排除 import 语句，避免把模块路径当文案
  const noImports = src.replace(/^\s*import[\s\S]*?from\s+['"][^'"]+['"];?$/gm, '');
  for (const m of noImports.matchAll(/(['"`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)) {
    const t = m[2].trim();
    if (!t) continue;
    // 排除路径、类名、颜色、样式键等非文案
    if (/^[#./]/.test(t)) continue;
    if (/^[a-z][A-Za-z0-9]*$/.test(t) && t.length < 24) continue; // 标识符
    if (/^[A-Z][A-Za-z0-9]*$/.test(t) && t.length < 24) continue; // 组件名
    if (/^rgb|^rgba|^linear|^[0-9.]+px$|^[0-9]+$/.test(t)) continue;
    out.push(t);
  }
  return out;
}

/** 跟随相对 import，把本地数据文件的字面量也纳入 */
function collectWithImports(file, depth = 0) {
  if (depth > 3) return [];
  const abs = path.join(ROOT, file);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return [];
  const src = fs.readFileSync(abs, 'utf8');
  const out = collectLiterals(src);
  for (const m of src.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
    let dep = path.join(path.dirname(file), m[1]);
    if (!fs.existsSync(dep)) {
      for (const ext of ['.ts', '.tsx', '/index.ts', '/index.tsx']) {
        if (fs.existsSync(dep + ext)) {
          dep += ext;
          break;
        }
      }
    }
    if (fs.existsSync(dep)) out.push(...collectWithImports(path.relative(ROOT, dep), depth + 1));
  }
  return out;
}

const rnTexts = collectWithImports(RN_FILE).map((text) => ({ kind: 'lit', text }));

const norm = (s) =>
  s
    .replace(/\s+/g, '')
    .replace(/[（(].*?[)）]/g, '')
    .trim();
const protoNorm = proto.map((p) => ({ ...p, n: norm(p.text) })).filter((p) => p.n);
const rnSet = new Map();
for (const t of rnTexts) {
  const n = norm(t.text);
  if (!n) continue;
  if (!rnSet.has(n)) rnSet.set(n, t);
}

/** 页面标题（原型 `fpage('新股IPO', ...)` 的第一个参数）—— 属于页面标题，不算「多余」 */
const titleMatch = rnSrc.match(/title="([^"]+)"/);
const pageTitle = titleMatch ? norm(titleMatch[1]) : '';

console.log(`\n=== ${FN}  ↔  ${RN_FILE} ===`);
console.log(`原型文本节点 ${protoNorm.length} 个 / RN 文本字面量 ${rnTexts.length} 个\n`);

const missing = [];
const extra = [];
for (const p of protoNorm) {
  if (!rnSet.has(p.n)) missing.push(p);
}
const protoNormSet = new Set(protoNorm.map((p) => p.n));
for (const [n, t] of rnSet) {
  if (protoNormSet.has(n)) continue;
  if (n === pageTitle) continue; // 页面标题
  extra.push({ n, kind: t.kind });
}

if (missing.length) {
  console.log(`【缺】原型有、RN 无（${missing.length}）：`);
  for (const m of missing) console.log(`   ${m.tag}.${m.cls}  "${m.text}"`);
}
if (extra.length) {
  console.log(`\n【多】RN 有、原型无（${extra.length}）：`);
  for (const e of extra) console.log(`   [${e.kind}] "${e.n}"`);
}
if (!missing.length && !extra.length) {
  console.log('✅ 文本完全一致');
}

/* 顺序检查 */
const protoSeq = protoNorm.map((p) => p.n);
const rnSeq = [];
for (const t of rnTexts) {
  const n = norm(t.text);
  if (n && protoNormSet.has(n) && !rnSeq.includes(n)) rnSeq.push(n);
}
const orderOk = protoSeq.every((n, i) => rnSeq[i] === n);
console.log(`\n顺序：${orderOk ? '✅ 一致' : '⚠️ 不一致'}`);
if (!orderOk) {
  console.log('  原型: ' + protoSeq.join(' > '));
  console.log('  RN  : ' + rnSeq.join(' > '));
}
