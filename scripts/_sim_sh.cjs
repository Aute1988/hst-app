/**
 * ⭐ **串台回归测试**（2026-11-28）
 *
 * 模拟「后端真实数据流」⇒ 断言上证指数卡**永远**显示上证指数。
 *
 * 覆盖 3 条写入路径：
 *   1. `applyRemoteQuotes()`（HTTP 快照）
 *   2. `setLiveQuotes()`（Socket 推送）
 *   3. `setLivePrices()`（轮询价格表）
 *
 * 用法：node scripts/_sim_sh.cjs
 */
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const Module = require('module');

const moduleCache = new Map();

function loadTs(relPath, mocks = {}) {
  const abs = path.resolve(relPath);
  if (moduleCache.has(abs)) return moduleCache.get(abs);
  const src = fs.readFileSync(abs, 'utf-8');
  const js = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
    },
    fileName: abs,
  }).outputText;

  const m = new Module(abs, null);
  m.filename = abs;
  m.paths = Module._nodeModulePaths(path.dirname(abs));
  const origRequire = m.require.bind(m);
  m.require = (id) => {
    if (mocks[id]) return mocks[id];
    if (id.startsWith('.')) {
      // 解析相对路径
      const base = path.dirname(abs);
      const p = path.resolve(base, id);
      for (const ext of ['.ts', '.tsx', '/index.ts', '/index.tsx']) {
        if (fs.existsSync(p + ext)) return loadTs(p + ext, mocks);
      }
      if (fs.existsSync(p)) return loadTs(p, mocks);
    }
    return origRequire(id);
  };
  moduleCache.set(abs, m.exports);
  m._compile(js, abs);
  return m.exports;
}

/* ------------------------------------------------------------------ */
/* 桩：react（只用到 useSyncExternalStore / useCallback / useState）   */
/* ------------------------------------------------------------------ */
const reactStub = {
  useSyncExternalStore: (sub, get) => get(),
  useCallback: (fn) => fn,
  useState: (v) => [v, () => {}],
  useEffect: () => {},
  useRef: (v) => ({ current: v }),
  useMemo: (fn) => fn(),
  createContext: (v) => ({ Provider: () => null, Consumer: () => null, _v: v }),
  useContext: () => true,
};

const quotesMod = loadTs('src/data/quotes.ts');
const adapter = loadTs('src/api/codeAdapter.ts');
const live = loadTs('src/hooks/useLiveQuotes.ts', {
  react: reactStub,
  '../navigation/tabVisibility': { useTabVisible: () => true },
});
const remote = loadTs('src/api/remoteCache.ts', {
  react: reactStub,
  '../data/quotes': quotesMod,
  '../data/funds': new Proxy({}, { get: () => ({}) }),
  '../data/backendUniverse': {
    registerBackendQuote: () => {},
    hasBackendCodes: () => false,
    getBackendCodes: () => [],
    getBackendStockCodes: () => [],
    getBackendIndexCodes: () => [],
  },
  '../hooks/useLiveQuotes': live,
  '../types/market': {},
  '../api/types': {},
  '../utils/format': { normalizeDigits: (d) => d ?? 2 },
  './snapshotClock': { recordSnapshotTs: () => {} },
});

const QUOTES = quotesMod.QUOTES;

/* ------------------------------------------------------------------ */
/* 真实数据（2026-11-28 实测）                                          */
/* ------------------------------------------------------------------ */
const SSE = { code: 'sh000001', name: '上证指数', mkt: 'CN', p: 3606.49, prev: 3476.88, change: 3.73, d: 2 };
const ETF_GB = { code: 'gb_sh', name: '做空标普 500 ETF - ProShares', mkt: 'US', p: 34.01, prev: 34.5, change: -1.4, d: 2 };
const ETF_US = { code: 'usSH', name: '做空标普 500 ETF - ProShares', mkt: 'US', p: 34.01, prev: 34.5, change: -1.4, d: 2 };
const ETF_BARE = { code: 'SH', name: '做空标普 500 ETF - ProShares', mkt: 'US', p: 34.01, prev: 34.5, change: -1.4, d: 2 };
/** 推送里的代码 + 名字（老后端裸大写，名字就是英文简写 —— 最恶劣的情况） */
const ETF_PUSH_BARE = { code: 'SH', name: 'SH' };

let fails = 0;
function check(label, cond, extra) {
  if (cond) {
    console.log('  PASS  ' + label);
  } else {
    fails++;
    console.log('  FAIL  ' + label + (extra ? '  → ' + extra : ''));
  }
}

/** 把后端 quote 转成前端 quote（复用真实 `toQuote` 逻辑的等价物） */
function toFrontQuote(q) {
  const front = adapter.toFrontDisambiguated(q.code, q.name);
  adapter.rememberCode(q.code, front);
  return {
    code: front,
    name: q.name,
    mkt: q.mkt,
    p: q.p,
    prev: q.prev,
    change: q.change,
    d: q.d,
    idx: q.idx === true || adapter.isIndexCode(front),
  };
}

function reset() {
  for (const k of Object.keys(QUOTES)) delete QUOTES[k];
  live.resetLivePrices();
}

/* ================================================================== */
console.log('\n【场景 1】指数先到，ETF 后到（HTTP 快照路径）');
reset();
remote.applyRemoteQuotes([toFrontQuote({ ...SSE, idx: true })]);
remote.applyRemoteQuotes([toFrontQuote(ETF_GB)]);
check('QUOTES.SH.name === 上证指数', QUOTES['SH']?.name === '上证指数', QUOTES['SH']?.name);
check('QUOTES.SH.p === 3606.49', QUOTES['SH']?.p === 3606.49, String(QUOTES['SH']?.p));
check('ETF 落到 us_sh / gb_sh（不覆盖 SH）', !!QUOTES['us_sh'] || !!QUOTES['gb_sh'],
  Object.keys(QUOTES).join(','));

console.log('\n【场景 2】ETF 先到，指数后到（顺序反转）');
reset();
remote.applyRemoteQuotes([toFrontQuote(ETF_GB)]);
remote.applyRemoteQuotes([toFrontQuote({ ...SSE, idx: true })]);
check('QUOTES.SH.name === 上证指数', QUOTES['SH']?.name === '上证指数', QUOTES['SH']?.name);
check('QUOTES.SH.p === 3606.49', QUOTES['SH']?.p === 3606.49, String(QUOTES['SH']?.p));

console.log('\n【场景 3】老后端裸大写 `SH` + ETF 名（消歧）');
reset();
remote.applyRemoteQuotes([toFrontQuote(ETF_BARE)]);
check('裸 SH + ETF 名 ⇒ 落到 us_sh（不是 SH）', !!QUOTES['us_sh'] && !QUOTES['SH'],
  Object.keys(QUOTES).join(','));

console.log('\n【场景 4】老后端 `usSH` 形态');
reset();
remote.applyRemoteQuotes([toFrontQuote(ETF_US)]);
check('usSH ⇒ 落到 us_sh（不是 SH）', !!QUOTES['us_sh'] && !QUOTES['SH'],
  Object.keys(QUOTES).join(','));

console.log('\n【场景 5】Socket 推送路径（ETF 推送不能污染指数）');
reset();
remote.applyRemoteQuotes([toFrontQuote({ ...SSE, idx: true })]);
live.setLiveQuotes({ SH: { p: 34.01, prev: 34.5 } });          // 恶意/遗留推送
live.setLiveQuotes({ us_sh: { p: 34.01, prev: 34.5 } });        // 消歧后的推送
check('推送后 QUOTES.SH.p 仍是 3606.49', QUOTES['SH']?.p === 3606.49, String(QUOTES['SH']?.p));
const lq = live.useLiveQuote('SH');
check('useLiveQuote("SH").p === 3606.49', lq.p === 3606.49, String(lq.p));
check('useLiveQuote("SH").raw.name === 上证指数', lq.raw?.name === '上证指数', lq.raw?.name);

console.log('\n【场景 6】推送里裸 `SH` + 名字也是 `SH`（最恶劣：无法靠名字消歧）');
reset();
remote.applyRemoteQuotes([toFrontQuote({ ...SSE, idx: true })]);
live.setLiveQuotes({ SH: { p: 34.01 } });   // 推送解析器把它解析成 SH
const lq2 = live.useLiveQuote('SH');
check('useLiveQuote("SH").p === 3606.49（指数位保护生效）', lq2.p === 3606.49, String(lq2.p));

console.log('\n【场景 7】轮询价格表路径');
reset();
remote.applyRemoteQuotes([toFrontQuote({ ...SSE, idx: true })]);
live.setLivePrices({ SH: 34.01 });
check('setLivePrices 不能写坏指数', live.useLiveQuote('SH').p === 3606.49,
  String(live.useLiveQuote('SH').p));

console.log('\n【场景 8】`useLivePriceMap` 也不返回 ETF 价');
reset();
remote.applyRemoteQuotes([toFrontQuote({ ...SSE, idx: true })]);
live.setLivePrices({ SH: 34.01 });
const map = live.useLivePriceMap(['SH']);
check('useLivePriceMap["SH"] === 3606.49', map['SH'] === 3606.49, String(map['SH']));

console.log('\n【场景 9】⭐ 映射缓存污染（本次修复的真凶）');
reset();
// ETF 先到 ⇒ rememberCode('SH','us_sh') 写入缓存
remote.applyRemoteQuotes([toFrontQuote(ETF_BARE)]);
check('ETF 之后 toFront("SH") 仍是 SH（指数）',
  adapter.toFront('SH') === 'SH', adapter.toFront('SH'));
check('ETF 之后 toFrontDisambiguated("SH","做空标普 500 ETF - ProShares") = us_sh',
  adapter.toFrontDisambiguated('SH', '做空标普 500 ETF - ProShares') === 'us_sh',
  adapter.toFrontDisambiguated('SH', '做空标普 500 ETF - ProShares'));
// 指数后到
remote.applyRemoteQuotes([toFrontQuote({ ...SSE, idx: true })]);
check('指数后到：QUOTES.SH.name === 上证指数', QUOTES['SH']?.name === '上证指数', QUOTES['SH']?.name);
check('指数后到：QUOTES.SH.p === 3606.49', QUOTES['SH']?.p === 3606.49, String(QUOTES['SH']?.p));

console.log('\n【场景 10】toBack("SH") 必须指向指数（sh000001），不是 ETF');
check('toBack("SH") === "sh000001"', adapter.toBack('SH') === 'sh000001', adapter.toBack('SH'));

console.log('\n' + (fails ? `❌ ${fails} 项失败` : '✅ 全部通过'));
process.exit(fails ? 1 : 0);
