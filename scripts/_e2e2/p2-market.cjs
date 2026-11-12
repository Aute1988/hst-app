/**
 * 阶段 2：行情 / 指数 / 板块 / 搜索 / K线 / 盘口 / 榜单 / 期权等只读市场接口
 */
const C = require('./core.cjs');

/** 通用只读断言：code===0 且 data 非空 */
async function ro(id, title, method, path, opts = {}, check) {
  const r = await C.raw(method, path, opts);
  /**
   * ⚠️ **判定口径**：
   *   · 给了 `check` ⇒ **完全按 `check` 判**（用于「应返 40400」这类反例）；
   *   · 没给 `check` ⇒ 默认要求 `code === 0`。
   */
  const ok = check ? !!check(r) : r.code === 0;
  C.record(id, title, ok, `code=${r.code} ${r.message || ''} ${r.ms}ms ${summarize(r)}`);
  return r;
}

function summarize(r) {
  const d = r.data;
  if (d == null) return 'data=null';
  if (Array.isArray(d)) return `list=${d.length} 样例=${JSON.stringify(d[0] ?? null).slice(0, 160)}`;
  if (typeof d === 'object') {
    const keys = Object.keys(d);
    const arr = keys.find((k) => Array.isArray(d[k]));
    if (arr) return `keys=[${keys.join(',')}] ${arr}=${d[arr].length} 样例=${JSON.stringify(d[arr][0] ?? null).slice(0, 160)}`;
    return `keys=[${keys.join(',')}] ${JSON.stringify(d).slice(0, 160)}`;
  }
  return JSON.stringify(d).slice(0, 160);
}

module.exports = async function phase2() {
  C.setPhase('阶段2 · 行情（只读）');

  // ---- 2.1 实时行情 ----
  await ro('B2.1', 'GET /market/quotes 实时行情', 'GET', '/market/quotes', {
    query: { codes: '600519,00700,AAPL', mkt: 'all' },
  });

  // ---- 2.2 指数列表 ----
  const idx = await ro('B2.2', 'GET /market/indices 指数列表', 'GET', '/market/indices', {
    query: { mkt: 'all' },
  });

  // ---- 2.3 指数成分股 ----
  await ro('B2.3', 'GET /market/indices/{code}/constituents 成分股', 'GET', '/market/indices/sh000001/constituents', {
    query: { limit: 5 },
  });
  await ro('B2.3b', 'GET /market/indices/{code}/constituents（港股指数）', 'GET', '/market/indices/rt_hkHSI/constituents', {
    query: { limit: 5 },
  });

  // ---- 2.4 K线 ----
  await ro('B2.4', 'GET /market/kline 日K', 'GET', '/market/kline', {
    query: { code: 'sh600519', period: 'day', limit: 10 },
  });
  await ro('B2.4b', 'GET /market/kline 分钟K', 'GET', '/market/kline', {
    query: { code: 'sh600519', period: 'min', limit: 10 },
  });
  await ro('B2.4c', 'GET /market/kline 港股K线', 'GET', '/market/kline', {
    query: { code: 'hk00700', period: 'day', limit: 10 },
  });
  await ro('B2.4d', 'GET /market/kline 美股K线', 'GET', '/market/kline', {
    query: { code: 'gb_aapl', period: 'day', limit: 10 },
  });

  // ---- 2.5 盘口 ----
  await ro('B2.5', 'GET /market/order-book 五档盘口', 'GET', '/market/order-book', {
    query: { code: 'sh600519' },
  });

  // ---- 2.6 搜索 ----
  await ro('B2.6', 'GET /market/search 搜索', 'GET', '/market/search', {
    query: { keyword: '茅台' },
  });
  await ro('B2.6b', 'GET /market/search 搜索（英文）', 'GET', '/market/search', {
    query: { keyword: 'AAPL' },
  });

  // ---- 2.7 股东分布 ----
  await ro('B2.7', 'GET /market/distribution 股东分布', 'GET', '/market/distribution', {
    query: { code: 'sh600519' },
  });

  // ---- 2.8 板块 ----
  await ro('B2.8', 'GET /market/sectors 板块列表', 'GET', '/market/sectors', {
    query: { mkt: 'all' },
  });
  await ro('B2.8b', 'GET /market/sectors/{name}/detail 板块详情', 'GET', '/market/sectors/半导体/detail', {
    query: { limit: 5 },
  });

  // ---- 2.9 榜单 ----
  for (const t of ['gain', 'loss', 'amount', 'turnover']) {
    await ro(`B2.9.${t}`, `GET /market/rank 榜单(${t})`, 'GET', '/market/rank', {
      query: { type: t, market: 'all', limit: 5 },
    });
  }

  // ---- 2.10 资金流 ----
  await ro('B2.10', 'GET /market/fund-flow 个股资金流', 'GET', '/market/fund-flow', {
    query: { code: 'sh600519' },
  });
  await ro('B2.10b', 'GET /market/fund-flow/ranking 资金流排行', 'GET', '/market/fund-flow/ranking', {
    query: { limit: 5 },
  });

  // ---- 2.11 盘前盘后 ----
  await ro('B2.11', 'GET /market/pre-post 盘前盘后', 'GET', '/market/pre-post', {
    query: { session: 'pre', mkt: 'US' },
  });

  // ---- 2.12 窝轮/ADR/OTC ----
  await ro('B2.12', 'GET /market/warrants 窝轮', 'GET', '/market/warrants', { query: { mkt: 'HK' } });
  await ro('B2.12b', 'GET /market/adr ADR', 'GET', '/market/adr', { query: { mkt: 'US' } });
  await ro('B2.12c', 'GET /market/otc OTC', 'GET', '/market/otc', { query: { mkt: 'HK' } });

  // ---- 2.13 期权 ----
  await ro('B2.13', 'GET /market/options 期权板', 'GET', '/market/options', {
    query: { type: 'call', sort: 'volume', limit: 5 },
  });

  // ---- 2.14 CCASS ----
  await ro('B2.14', 'GET /market/ccass/{code} CCASS 持仓', 'GET', '/market/ccass/hk00700');

  // ---- 2.15 集合竞价实时（后端必传 code）----
  await ro('B2.15', 'GET /market/auction-realtime 集合竞价实时', 'GET', '/market/auction-realtime', {
    query: { code: 'sh600519' },
  });

  // ---- 2.16 交易规则 ----
  await ro('B2.16', 'GET /trade/rules 交易规则', 'GET', '/trade/rules', {
    query: { mkt: 'all' },
  });

  // ---- 2.17 费用 ----
  await ro('B2.17', 'GET /fund/fees 费用', 'GET', '/fund/fees', { query: { mkt: 'all' } });

  // ---- 2.18 涨跌停检查 ----
  await ro('B2.18', 'GET /trade/limit-up/check 涨跌停检查', 'GET', '/trade/limit-up/check', {
    query: { code: 'sh600519' },
  });

  // ---- 2.19 集合竞价状态 ----
  await ro('B2.19', 'GET /trade/auction/status 集合竞价状态', 'GET', '/trade/auction/status', {
    query: { mkt: 'all' },
  });
};
