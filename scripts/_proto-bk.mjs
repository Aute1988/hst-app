/**
 * 用原型 `rng` 算法复算大宗交易数据，与原型 DOM 实测值比对。
 */
function rng(seed) {
  let s = 0;
  for (const c of String(seed)) s = (s * 31 + c.charCodeAt(0)) % 2147483647;
  s = s || 7;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const Q = {};
function q(k, name, p, chg, mkt, o = {}) {
  Q[k] = { k, name, p, prev: p - chg, mkt, d: o.d ?? 2, code: o.code || k, live: o.live ?? mkt !== 'US', vol: o.vol || 0.0006, idx: o.idx };
}
q('HSI', '恒生指数', 23093.37, 158.69, 'HK', { idx: 1, code: 'HSI' });
q('HSTECH', '恒生科技指数', 3871.66, 77.73, 'HK', { idx: 1, code: 'HSTECH' });
q('HSIF', '恒指当月期货', 23110, 4, 'HK', { idx: 1, d: 0, code: 'HSImain' });
q('HSCEI', '国企指数', 8312.45, 60.12, 'HK', { idx: 1, code: 'HSCEI' });
q('DJI', '道琼斯指数', 52215.16, -652.82, 'US', { idx: 1, code: '.DJI' });
q('IXIC', '纳斯达克指数', 25955.34, -53.52, 'US', { idx: 1, code: '.IXIC' });
q('SPX', '标普500指数', 7623.68, -39.75, 'US', { idx: 1, code: '.SPX' });
q('SH', '上证指数', 3690.48, 32.45, 'CN', { idx: 1, code: '000001' });
q('SZ', '深证成指', 11673.83, 316.51, 'CN', { idx: 1, code: '399001' });
q('CYB', '创业板指', 2684.1, 107.2, 'CN', { idx: 1, code: '399006' });
q('KC50', '科创50', 1286.42, 35.18, 'CN', { idx: 1, code: '000688' });
q('00700', '腾讯控股', 612.5, 8.5, 'HK');
q('09988', '阿里巴巴-W', 168.3, 4.1, 'HK');
q('03690', '美团-W', 102.8, -1.4, 'HK');
q('01810', '小米集团-W', 52.35, 1.65, 'HK');
q('09992', '泡泡玛特', 248.6, 9.2, 'HK');
q('00388', '香港交易所', 426.8, 3.2, 'HK');
q('AAPL', '苹果', 262.82, -1.43, 'US');
q('NVDA', '英伟达', 186.26, -2.15, 'US');
q('TSLA', '特斯拉', 448.98, 6.38, 'US');
q('MSFT', '微软', 520.54, -3.12, 'US');
q('GOOGL', '谷歌A', 259.92, 1.04, 'US');
q('600519', '贵州茅台', 1458.0, 12.3, 'CN');
q('300750', '宁德时代', 388.6, 9.86, 'CN');
q('601318', '中国平安', 57.82, 0.64, 'CN');

const STK = Object.keys(Q).filter((k) => !Q[k].idx);
const fx = (n, d = 2) => Number(n).toFixed(d);
const cl = (v, s) => `<b class="${v > 0 ? 'u' : v < 0 ? 'd' : ''}">${s}</b>`;
const pc = (v) => cl(v, (v > 0 ? '+' : '') + v.toFixed(2) + '%');

const r = rng('bk');
const L = STK.map((k) => ({
  k,
  pr: (r() - 0.65) * 16,
  amt: (r() * 9 + 0.3).toFixed(2),
  buy: ['机构专用', '中信证券总部', '华泰证券上海', '国泰君安深圳'][r() * 4 | 0],
}));
for (const x of L) {
  console.log(
    `${Q[x.k].name.padEnd(8)} ${fx(Q[x.k].p * (1 + x.pr / 100), Q[x.k].d).padStart(10)} ${pc(x.pr).replace(/<[^>]+>/g, '').padStart(9)} ${x.amt.padStart(8)} ${x.buy}`,
  );
}
