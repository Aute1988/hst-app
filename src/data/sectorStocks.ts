/**
 * 行业板块成分股行情 —— 板块详情页（`SectorScreen` 的第二层）的数据源。
 *
 * ⚠️ **为什么要单独一份行情表（而不是并入 `src/data/quotes.ts`）**：
 *   `QUOTES` 是**原型 `index.html` 的 `Q` 字典 1:1 镜像**，
 *   其股票集合 `STK = Object.keys(Q).filter(k => !Q[k].idx)` 直接决定
 *   搜索结果 / 选股器 / 交易大厅 / 榜单 / 两融 / 大宗交易等页面的行数与文案，
 *   改动它会让这些页面全部偏离原型。
 *
 *   板块成分股是**演示扩展数据**（原型的 `openSector()` 用 PRNG 造了
 *   「中科自动化」这类虚构股名，仅用于展示表格，点击只弹 toast）。
 *   为了让「点击板块 → 点击个股 → 进入个股行情页」这条链路可用，
 *   这里为每个板块配置**真实存在的 A 股标的**，并单独维护行情。
 *
 *   查找个股行情统一走 `findQuote()`（`src/data/quotes.ts`），
 *   它先查 `QUOTES`、再查本文件的板块成分股表。
 */
import type { Quote } from '../types/market';

/** 板块成分股定义（价格 / 昨收为演示数据，与原型 `Q` 基线无关） */
interface SectorStockDef {
  code: string;
  name: string;
  /** 最新价 */
  p: number;
  /** 昨收 */
  prev: number;
}

/**
 * 板块 → 成分股。
 *
 * ⚠️ 第一个元素为该板块的**领涨股**（与 `SECTOR_DEFS[].leader` 同名），
 *    详情页按涨跌幅降序排列时它通常排在首位。
 *
 * ⚠️ `600519 贵州茅台` 已存在于 `QUOTES` → 此处不重复登记，
 *    解析时走 `findQuote()` 命中主行情表。
 */
export const SECTOR_MEMBERS: Record<string, SectorStockDef[]> = {
  自动化设备: [
    { code: '688686', name: '奥普特', p: 88.3, prev: 73.58 },
    { code: '300607', name: '拓斯达', p: 78.2, prev: 74.1 },
    { code: '688017', name: '绿的谐波', p: 96.4, prev: 92.3 },
    { code: '688777', name: '中控技术', p: 37.52, prev: 36.2 },
    { code: '002747', name: '埃斯顿', p: 21.36, prev: 20.85 },
    { code: '300124', name: '汇川技术', p: 62.8, prev: 61.92 },
    { code: '300024', name: '机器人', p: 13.85, prev: 13.6 },
    { code: '002472', name: '双环传动', p: 28.66, prev: 28.9 },
  ],
  软件开发: [
    { code: '300561', name: '汇金科技', p: 18.86, prev: 15.72 },
    { code: '300496', name: '中科创达', p: 62.4, prev: 60.2 },
    { code: '300033', name: '同花顺', p: 268.0, prev: 260.1 },
    { code: '600588', name: '用友网络', p: 13.42, prev: 13.1 },
    { code: '688111', name: '金山办公', p: 268.5, prev: 262.3 },
    { code: '600570', name: '恒生电子', p: 24.16, prev: 23.68 },
    { code: '002410', name: '广联达', p: 13.05, prev: 12.98 },
    { code: '002230', name: '科大讯飞', p: 48.6, prev: 49.9 },
  ],
  电机II: [
    { code: '002888', name: '华阳智能', p: 39.5, prev: 32.92 },
    { code: '003021', name: '兆威机电', p: 62.75, prev: 60.1 },
    { code: '002896', name: '中大力德', p: 32.4, prev: 31.2 },
    { code: '688160', name: '步科股份', p: 38.6, prev: 37.2 },
    { code: '688320', name: '禾川科技', p: 21.85, prev: 21.6 },
    { code: '603728', name: '鸣志电器', p: 58.2, prev: 56.9 },
    { code: '600580', name: '卧龙电驱', p: 11.36, prev: 11.1 },
    { code: '688698', name: '伟创电气', p: 24.3, prev: 24.6 },
  ],
  半导体: [
    { code: '688981', name: '中芯国际', p: 52.8, prev: 50.35 },
    { code: '688012', name: '中微公司', p: 168.4, prev: 162.0 },
    { code: '688072', name: '拓荆科技', p: 156.3, prev: 149.8 },
    { code: '002371', name: '北方华创', p: 385.0, prev: 372.0 },
    { code: '603986', name: '兆易创新', p: 96.5, prev: 94.2 },
    { code: '603501', name: '韦尔股份', p: 118.2, prev: 115.6 },
    { code: '688347', name: '华虹公司', p: 52.16, prev: 51.24 },
  ],
  消费电子: [
    { code: '002475', name: '立讯精密', p: 38.6, prev: 37.33 },
    { code: '300433', name: '蓝思科技', p: 21.6, prev: 21.1 },
    { code: '002241', name: '歌尔股份', p: 22.35, prev: 21.8 },
    { code: '002938', name: '鹏鼎控股', p: 36.2, prev: 35.4 },
    { code: '002600', name: '领益智造', p: 8.15, prev: 7.98 },
    { code: '601231', name: '环旭电子', p: 15.8, prev: 15.5 },
    { code: '300115', name: '长盈精密', p: 12.4, prev: 12.15 },
  ],
  白酒: [
    { code: '000858', name: '五粮液', p: 128.6, prev: 126.9 },
    { code: '000568', name: '泸州老窖', p: 138.2, prev: 136.4 },
    { code: '600809', name: '山西汾酒', p: 196.3, prev: 193.8 },
    { code: '000596', name: '古井贡酒', p: 186.5, prev: 184.1 },
    { code: '603369', name: '今世缘', p: 42.6, prev: 42.05 },
    { code: '002304', name: '洋河股份', p: 78.2, prev: 77.4 },
  ],
  银行: [
    { code: '600036', name: '招商银行', p: 38.6, prev: 38.76 },
    { code: '601398', name: '工商银行', p: 6.28, prev: 6.31 },
    { code: '601939', name: '建设银行', p: 8.16, prev: 8.2 },
    { code: '601288', name: '农业银行', p: 5.32, prev: 5.35 },
    { code: '601166', name: '兴业银行', p: 19.85, prev: 19.95 },
    { code: '002142', name: '宁波银行', p: 24.6, prev: 24.7 },
    { code: '000001', name: '平安银行', p: 11.42, prev: 11.46 },
  ],
  煤炭: [
    { code: '601088', name: '中国神华', p: 39.8, prev: 40.35 },
    { code: '601225', name: '陕西煤业', p: 23.15, prev: 23.46 },
    { code: '601698', name: '中国卫通', p: 22.4, prev: 22.6 },
    { code: '600188', name: '兖矿能源', p: 13.2, prev: 13.36 },
    { code: '601898', name: '中煤能源', p: 11.85, prev: 12.0 },
    { code: '601699', name: '潞安环能', p: 15.4, prev: 15.58 },
    { code: '000983', name: '山西焦煤', p: 8.65, prev: 8.76 },
    { code: '601666', name: '平煤股份', p: 10.05, prev: 10.18 },
  ],
};

/** 板块成分股行情表（code → Quote） */
export const SECTOR_QUOTES: Record<string, Quote> = (() => {
  const out: Record<string, Quote> = {};
  Object.values(SECTOR_MEMBERS).forEach((list) => {
    list.forEach((s) => {
      const change = Number((s.p - s.prev).toFixed(4));
      out[s.code] = {
        code: s.code,
        name: s.name,
        mkt: 'CN',
        exch: s.code.startsWith('6') ? 'SH' : 'SZ',
        p: s.p,
        prev: s.prev,
        d: 2,
        live: true,
        vol: 0.0006,
        open: Number((s.p - change * 0.4).toFixed(4)),
        high: Number((s.p + Math.abs(change) * 0.8).toFixed(4)),
        low: Number((s.p - Math.abs(change) * 1.2).toFixed(4)),
        volume: Math.round(1e6 + Math.abs(change) * 1e4),
        amount: Math.round(1e8 + Math.abs(change) * 1e6),
        marketCap: Math.round(1e11 + Math.abs(change) * 1e9),
        mktCap: `${Math.round((1e11 + Math.abs(change) * 1e9) / 1e8)}亿`,
        turnover: Number((Math.abs(change) * 0.08).toFixed(2)),
        avg: Number((s.p - change * 0.15).toFixed(4)),
      };
    });
  });
  return out;
})();
