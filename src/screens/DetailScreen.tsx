/**
 * 个股 / 指数详情 —— 严格对应权威原型 `20261102.html` 的 `openDetail(k)`（L1803-1817）
 *
 * 原型 DOM 顺序（**唯一权威依据**，`20261102.html` `openDetail(k)`）：
 * ```html
 * <div class="nav">
 *   <span class="bk" onclick="pop();dtK=null">${IC.back}</span>
 *   <div class="ttl">${x.name}<small>${x.code} · ${MK_NAME[x.mkt]}</small></div>
 *   <span class="rt" onclick="openSearch()">${IC.search…22×22…}</span>
 * </div>
 * <div class="scroll">
 *   <div class="dt-top ${dir(k)}" data-k="${k}">
 *     <div class="dt-p"><span class="p num">${pTxt(k)}</span><span class="c num">${cTxt(k)}</span></div>
 *     <div class="dt-st">${x.mkt==='US'?'已收盘 10-23 16:00:00 美东':'交易中 <span data-clock></span>'}</div>
 *     <div class="dt-kv num">${kv().map(([a,b])=>`<div>${a}<b class="${a==='最高'?'u':a==='最低'?'d':''}">${b}</b></div>`).join('')}</div>
 *   </div>
 *   <div class="ktabs">${['分时','五日','日K','周K','月K'].map(t=>`<span class="${t==='分时'?'on':''}" onclick="setPeriod(this,'${t}')">${t}</span>`).join('')}</div>
 *   <div class="chart" id="dtChart">${chartSvg(k)}</div>
 *   ${x.idx ? '' : `<div class="ob num">…买1..5 / 卖1..5…</div>`}
 *   ${x.idx ? consHtml(k) : stkFlowHtml(k)}
 * </div>
 * <div class="dt-bot${x.idx?' dt-idx':''}">
 *   <button class="b-fav" id="favBtn" onclick="toggleWatch('${k}')">${S.watch.includes(k)?'★ 已自选':'☆ 加自选'}</button>
 *   ${x.idx ? '' : '<button class="b-buy" onclick="trade(\'买入\')">买入</button><button class="b-sell" onclick="trade(\'卖出\')">卖出</button>'}
 * </div>
 * ```
 *
 * ⚠️ **原型详情页已无「新闻」区块** —— `openDetail()` 末尾只有
 *    `${x.idx ? consHtml(k) : stkFlowHtml(k)}`（L1812），
 *    RN 侧原有的 `.nitem` 新闻条目与相关样式已**全部删除**。
 *
 * 子区块原型函数：
 *   - `chartSvg(k)`（L1780-1801）→ 360×240 SVG 图表
 *   - `consHtml(k)` / `consInner()`（L2431 / L2433-2438）→ 指数成分股（`.blk#consBox`）
 *   - `stkFlowHtml(k)` / `sfInner()`（L2440 / L2442-2460）→ 个股资金流向（`.blk#sfBox`）
 *
 * 关键样式（`20261102.html` 内联 CSS，括号内为行号）：
 *   L269 `.dt-top{background:#fff;padding:14px 16px}`
 *   L270 `.dt-p{display:flex;align-items:baseline;gap:12px}`
 *   L271 `.dt-p .p{font-size:36px;font-weight:700;color:var(--c)}`（L513 覆盖为 30px）
 *   L272 `.dt-p .c{font-size:16px;font-weight:600}`（L513 覆盖为 14px）
 *   L273 `.dt-st{color:#999;font-size:12px;margin-top:2px}`
 *   L274 `.dt-kv{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 12px;margin-top:12px;font-size:13px}`
 *   L275 `.dt-kv div{display:flex;justify-content:space-between;color:#999}`
 *   L276 `.dt-kv b{color:#333;font-weight:500}` / L1035 `.dt-kv b.u{color:var(--up)} b.d{color:var(--down)}`
 *   L1087 `@media(max-width:480px){ .dt-kv{grid-template-columns:repeat(2,minmax(0,1fr))} }`
 *         ⇒ **390px 宽下为 2 列 × 3 行**（实测 computed `cols: 173px 173px`）
 *   L277 `.ktabs{display:flex;gap:4px;padding:10px 16px 0;background:#fff;border-top:8px solid var(--bg)}`
 *   L278 `.ktabs span{padding:4px 12px;border-radius:4px;color:#888}`
 *         L279 `.ktabs span.on{background:var(--tint);color:var(--ac);font-weight:600}`
 *   L280 `.chart{background:#fff;padding:8px 8px 12px}` / L281 `.chart svg{width:100%;height:240px;display:block}`
 *   L282 `.ob{background:#fff;margin-top:8px;padding:12px 16px;display:grid;grid-template-columns:1fr 1fr;gap:0 16px;font-size:14px}`
 *   L283 `.ob div{display:flex;justify-content:space-between;padding:5px 0}`
 *         L284 `.ob .bid{color:var(--up)} .ob .ask{color:var(--down)}`
 *   L285 `.dt-bot{...padding:10px 16px calc(10px + env(safe-area-inset-bottom));background:#fff;border-top:1px solid #eee}`
 *   L286 `.dt-bot button{flex:1;height:44px;border-radius:22px;font-size:16px;font-weight:500}`（L514 → 40px / 14.5px）
 *   L287 `.b-fav{background:#f5f5f5;color:#333;flex:.7 !important}` / L991 `.dt-idx .b-fav{flex:1!important}`
 *   L288 `.b-buy{background:var(--up);color:#fff}.b-sell{background:var(--down);color:#fff}`
 *   L990 `.cons-sw{display:flex;gap:6px;padding:0 14px 6px}`
 *        `.cons-sw span{padding:4px 12px;border-radius:12px;background:#F1F3F7;font-size:12px;color:#677085}`
 *        `.cons-sw span.on{background:var(--tint);color:var(--ac);font-weight:600}`
 *   L687 `.segs{display:flex;background:#F1F3F7;border-radius:8px;padding:2px;flex:none}`
 *        L688 `.segs span{padding:4px 10px;font-size:12px;border-radius:6px;color:#677085}`
 *        L689 `.segs span.on{background:#fff;color:var(--ink);box-shadow:var(--sh1);font-weight:600}`
 *        L727/728 暗色：容器 `#18223A`，选中项 `background:var(--card);color:var(--t1)`
 *   L992 `.sf-top{display:flex;align-items:center;gap:18px;padding:6px 16px 4px}`
 *   L993 `.sf-pie{width:118px;height:118px;border-radius:50%}`
 *        L994 `.sf-pie>div{width:76px;height:76px;border-radius:50%;…font-size:13px;font-weight:700}`
 *   L996 `.sf-lg{flex:1;display:flex;flex-direction:column;gap:8px;font-size:12px;color:#677085}`
 *        L997 `.sf-lg b{margin-left:auto;color:var(--ink);font-weight:600}`
 *   L998 `.sf-sub{padding:14px 16px 4px;font-size:12px;color:#98A1B2}`
 *   L999 `.sf-bars{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;padding:0 16px;height:120px}`
 *        L1003 `.sf-bars span:before{…top:50%;height:1px;background:rgba(120,135,165,.2)}`（中轴线）
 *        L1005 `.sf-bars i.u{background:linear-gradient(180deg,var(--up),color-mix(in srgb,var(--up) 35%,transparent))}`
 *        L1007 `.sf-bars small{font-size:10px;color:#A3ABBA;margin-top:4px}`
 *   L1009 `.sf-r{display:grid;grid-template-columns:.8fr 1fr 1.2fr 1fr 1fr;gap:6px;padding:9px 0;font-size:12.5px}`
 *        L1012 `.sf-bb{display:flex;height:6px;justify-content:center}` `.sf-bb i.u{margin-left:auto;…radius:3px 0 0 3px}`
 *   L1013 `.sf-st{display:grid;grid-template-columns:repeat(3,1fr);gap:12px 8px;padding:4px 16px}`
 *   L1015 `.sf-ratio{display:flex;align-items:center;gap:8px;padding:12px 16px 0;font-size:11.5px;font-weight:600}`
 *   L647 `.fnote{margin:10px 12px 0;padding:8px 12px;border-radius:10px;background:var(--tint);color:var(--ink);font-size:11.5px;line-height:1.5}`
 *
 * ⚠️ 二级页（`.sub`）内的 `.blk` 为**扁平白块**（L373 `.sub .blk{margin:8px 0 0;border-radius:0;box-shadow:none}`），
 *    故本页所有区块均**不使用** `ui.tsx` 的 `Block`（那是带圆角/阴影/HUD 角标的一级页卡片）。
 */
import React, { useMemo, useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Animated, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { glowShadowCss } from '../theme/shadows';
import { NavBar, SecTitle } from '../components/ui';
import { findQuote } from '../data/quotes';
import type { Quote } from '../types/market';
import { type Constituent } from '../api/market';
import { useAppStore } from '../store/useAppStore';
import { useWatchToggle } from '../hooks/useWatchToggle';
import { fx, fxOrDash, sign, fmtPercent } from '../utils/format';
import { useLiveQuote, useMarketClock } from '../hooks/useLiveQuotes';
import { marketStatusText, marketClockText, useTradeTimeVersion } from '../utils/marketSession';
import { useMarketHolidayNotice } from '../hooks/useMarketHoliday';
import { HolidayBanner } from '../components/HolidayBanner';
import { useRemoteKline, useRemoteOrderBook } from '../hooks/useRemoteData';
import { useChartScrollLock } from '../hooks/useChartScrollLock';
import { KLineChart } from '../components/KLineChart';
import { FiveDayChart } from '../components/FiveDayChart';
import { PeriodDropdown } from '../components/PeriodDropdown';
import { applyRemoteQuotes } from '../api/remoteCache';
import { useFlash } from '../hooks/useAnimations';
import { useAccountGuard } from '../hooks/useAccountGuard';
import { useTradePermGuard } from '../hooks/useTradePermGuard';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import { ScalePressable } from '../components/press';
import { useToast } from '../components/toast';
import { Search } from '../icons/generated';
import type { RootStackParamList } from '../navigation/routes';
import { StockFundFlow } from '../components/StockFundFlow';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Rt = RouteProp<RootStackParamList, 'Detail'>;

/** K 线周期 —— 原型 `['分时','五日','日K','周K','月K']` */
const PERIODS = ['分时', '五日', '日K', '周K', '月K'];

/**
 * ⭐ **分钟级周期下拉项**（2026-11-14 用户要求）。
 *
 * > 「多加上15分钟，半小时，1小时4小时线，做一个下拉选择。在月K后面」
 *
 * ⭐ **2026-11-16** —— 后端**已上线原生分钟级 period**
 * （`min15` / `min30` / `hour1` / `hour4`）⇒ 直接请求，**不再前端聚合**。
 */
const MINUTE_OPTIONS = [
  { key: '15分钟', label: '15分钟' },
  { key: '30分钟', label: '30分钟' },
  { key: '1小时', label: '1小时' },
  { key: '4小时', label: '4小时' },
];

/**
 * 数值兜底 —— 把 `undefined` / `null` / `NaN` / `Infinity` 一律转成 `0`。
 *
 * ⚠️ **为什么必须有**（2026-11-12 用户反馈「APP 端点击指数…多点几次就闪退」）：
 *   后端 `GET /market/indices/{code}/constituents` 对美股指数
 *   （`gb_$ixic` / `gb_$inx`）返回的是**指数行情**而不是成分股：
 *   `[{code,name,mkt,p,prev,d}]` —— **缺 `c`（涨跌幅）与 `w`（权重）**。
 *   ⇒ 页面里任何 `c.w.toFixed(2)` / `c.c.toFixed(2)` 都会抛
 *     `TypeError: Cannot read properties of undefined (reading 'toFixed')`
 *   ⇒ **渲染期崩溃 ⇒ 整个 APP 闪退**。
 */
function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/**
 * ⭐ **2026-11-18** —— 按代码形态猜市场（详情页兜底行情用）。
 *
 * | 代码形态 | 市场 |
 * |---|---|
 * | 6 位纯数字 | `CN`（A 股） |
 * | 4~5 位数字 | `HK`（港股，如 `00700`） |
 * | 纯字母 | `US`（美股，如 `AAPL`） |
 */
function guessDetailMarket(code: string): 'CN' | 'HK' | 'US' {
  const c = (code ?? '').trim();
  if (/^\d{6}$/.test(c)) return 'CN';
  if (/^\d{4,5}$/.test(c)) return 'HK';
  if (/^[A-Za-z][A-Za-z.\-]*$/.test(c)) return 'US';
  return 'CN';
}

/* ------------------------------------------------------------------ *
 * 图表 —— 对应原型 `chartSvg(k)`（index.html L1490-1508）
 *   W=360 H=240 P=6，网格线 y = 6 / 53 / 100 / 147 / 194
 *   最高/最低价标签、成交量柱、渐变面积、昨收虚线、末端脉冲圆点
 *   K 线：空心阳线 + MA5(#F5A623) / MA10(#7B61FF)
 * ------------------------------------------------------------------ */


/* ------------------------------------------------------------------ *
 * K 线图 —— 复用 `components/KLineChart`（商业级视窗实现）
 *
 * ⭐ **2026-11-14** —— 详情页 K 线升级为可交互视窗：
 *   - 左右拖动查看历史行情
 *   - 双指捏合放大 / 缩小（可见根数 12 ~ 500）
 *   - 底部 X 轴显示真实日期 / 时间
 *   - 拖到最左边界自动加载更多历史（渐进加载）
 *   - 价格区 / 成交量区 严格分离
 *
 * ⇒ 统一用 `KLineChart`（横屏页同款），避免两套实现分歧。
 * ------------------------------------------------------------------ */
function DetailChart({ code, period }: { code: string; period: string }) {
  const { colors } = useTheme();
  return (
    <View style={[st.chartWrap, { backgroundColor: colors.card }]}>
      {/* ⭐ **2026-11-14 用户要求：「五日改成 5 日分时走势图」**
       * ⇒ 五日走专用组件（连续折线 + 每日分隔线 + 昨收中轴），
       *   其余周期（分时 / 日K / 周K / 月K / 分钟级）走通用 `KLineChart`。 */}
      {period === '五日' ? (
        <FiveDayChart code={code} height={240} />
      ) : (
        <KLineChart code={code} period={period} height={240} />
      )}
    </View>
  );
}
/* ------------------------------------------------------------------ *
 * 五档盘口 —— 原型 `.ob`（`index.html` L1517）
 *   `[1,2,3,4,5].map(i=>{const t=x.p*0.0005*i; return bid_i + ask_i })`
 *   `.ob` 为 2 列 grid → 视觉为「买1 | 卖1 / 买2 | 卖2 / …」
 * ------------------------------------------------------------------ */
function OrderBook({ code }: { code: string }) {
  const { colors, up, down, fontScale } = useTheme();
  const q = findQuote(code);
  /** ⚠️ **后端盘口接入** —— 没有真实五档就显示空状态（不再编造档位） */
  const { bids, asks } = useRemoteOrderBook(code);
  if (!q) return null;

  /**
   * 真实档位按「买1..买5 / 卖1..卖5」对齐。
   * ⚠️ 后端 `bids` 通常是**降序**（买1 最接近现价），`asks` 是**升序**。
   */
  const hasReal = bids.length > 0 || asks.length > 0;

  const rows = [1, 2, 3, 4, 5].map((i) => {
    const b = bids[i - 1];
    const a = asks[i - 1];
    return {
      i,
      /**
       * ⚠️ 2026-11-12：后端没有该档位时显示 `--`，
       * 不再用 `Math.sin()/Math.cos()` 编造挂单量。
       */
      bidPrice: b ? fx(b.price, q.d) : '--',
      bidVol: b ? `${b.volume}k` : '--',
      askPrice: a ? fx(a.price, q.d) : '--',
      askVol: a ? `${a.volume}k` : '--',
    };
  });

  return (
    <View style={[st.ob, { backgroundColor: colors.card }]}>
      {/* 原型 `.ob{display:grid;grid-template-columns:1fr 1fr;gap:0 16px}` → 左右两列，列间距 16 */}
      <View style={st.obCol}>
        {rows.map((r) => (
          <View key={r.i} style={st.obRow}>
            <Text style={[st.obLabel, { color: up, fontSize: 12.5 * fontScale }]}>{`买${r.i}`}</Text>
            <Text style={[st.obPrice, { color: up, fontSize: 12.5 * fontScale }]}>{r.bidPrice}</Text>
            <Text style={[st.obVol, { color: up, fontSize: 12.5 * fontScale }]}>{r.bidVol}</Text>
          </View>
        ))}
      </View>
      <View style={st.obCol}>
        {rows.map((r) => (
          <View key={r.i} style={st.obRow}>
            <Text style={[st.obLabel, { color: down, fontSize: 12.5 * fontScale }]}>{`卖${r.i}`}</Text>
            <Text style={[st.obPrice, { color: down, fontSize: 12.5 * fontScale }]}>{r.askPrice}</Text>
            <Text style={[st.obVol, { color: down, fontSize: 12.5 * fontScale }]}>{r.askVol}</Text>
          </View>
        ))}
      </View>
      {/* ⚠️ 2026-11-12：后端无五档数据 ⇒ 明确提示，不再显示编造的档位 */}
      {!hasReal ? (
        <View style={st.obEmptyWrap}>
          <Text style={[st.obEmptyText, { color: colors.t3 }]}>
            暂无五档盘口数据
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 主组件
 * ------------------------------------------------------------------ */
export function DetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Rt>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  /**
   * 交易门禁 —— 原型 `index.html` L1817：
   *   `function trade(t){ if(dtK&&Q[dtK]&&Q[dtK].idx) return toast('指数不支持交易');
   *                       if(!needAcct()) return; tradeSheet(t,dtK) }`
   * ⇒ **买入/卖出需已开户**（未开户 → 提示「请先完成开户」并回退到「开户」Tab）。
   */
  const guardAccount = useAccountGuard('account');
  /**
   * ⚠️ 交易权限守卫 —— 用户需求：
   *   **港股 / 美股未开通交易权限时，买入、卖出都提示「权益不足」。**
   */
  const guardTradePerm = useTradePermGuard();
  const { showToast } = useToast();

  const code = route.params.code;
  /**
   * ⚠️ 用 `findQuote()` 而非 `QUOTES[code]`：
   *   行业板块详情页的成分股不在主行情表 `QUOTES` 里
   *   （见 `src/data/sectorStocks.ts`），必须走统一查找入口，
   *   否则会走到「详情」兜底页。
   */
  const q = findQuote(code);
  /**
   * ⭐ **2026-11-18** —— 行情**还没到手**时的兜底行情对象。
   *
   * ## 问题
   *
   * 持仓类标的（如科创板 `688802`）**不在行情表**里
   * （`/market/quotes?market=CN` 分页只返回 200 条，全是 `600xxx`）
   * ⇒ 详情页首屏 `q === undefined`
   * ⇒ 原实现走 `if (!q) return <只有 NavBar 的空壳/>` ⇒ **整页空白**。
   *
   * ## 修复
   *
   * 用**最小可用的行情对象**兜底，保证页面**结构完整**（K线 / 盘口 / 资金流 / 买卖按钮都在）：
   * - `code`：路由里的代码
   * - `name`：空（标题显示 `--`）
   * - `mkt`：按代码形态猜
   * - `p / prev`：0（显示 `--`，**不编造假价**）
   * - `d`：2 位小数
   */
  const fallbackQuote: Quote = useMemo(
    () => ({
      code,
      name: '',
      mkt: guessDetailMarket(code),
      exch: '',
      p: 0,
      prev: 0,
      d: 2,
      idx: false,
      live: false,
    }),
    [code],
  );
  /** 实际用于渲染的行情（优先真实行情表） */
  const qView = q ?? fallbackQuote;

  /**
   * ⚠️ **后端接入（2026-11-12）** —— 今开 / 最高 / 最低 / 成交量用**真实数据**。
   *
   * ## 问题
   *
   * 原型是用**公式**算出来的假值（`prev*1.002` / `max(p,prev)*1.008` /
   * `Math.sin(p)*800+50` 万）⇒ 页面上显示的不是真实行情。
   *
   * ## 解决
   *
   * `/market/quotes` 只返回 `p / prev / d`，没有 OHLC ⇒
   * 从**日 K 的最新一根**取真实 `o / h / l / v`。
   * 取不到 ⇒ 退回原型公式（不至于空屏）。
   */
  const { series: dayKline } = useRemoteKline(code, '日K');
  /** 最新一根日 K（真实 OHLC） */
  const todayBar = useMemo(() => {
    const list = dayKline ?? [];
    return list.length ? list[list.length - 1] : null;
  }, [dayKline]);

  /** 成交量格式化（后端 `v` 是成交股数，按万/亿展示） */
  const fmtVol = (v: number): string => {
    if (!Number.isFinite(v) || v <= 0) return '--';
    if (v >= 1e8) return `${(v / 1e8).toFixed(2)}亿`;
    if (v >= 1e4) return `${(v / 1e4).toFixed(1)}万`;
    return v.toFixed(0);
  };

  /**
   * ⭐⭐ **2026-11-28** —— **市值格式化**（万亿 / 亿 / 万）。
   *
   * ⚠️ 之前用 `fmtVol` ⇒ `1840570000000` 显示成 `18405.70万`（**完全错**）
   * ⇒ 市值必须用**万亿 / 亿**两级。
   */
  const fmtCap = (v: number): string => {
    if (!Number.isFinite(v) || v <= 0) return '--';
    const a = Math.abs(v);
    if (a >= 1e12) return `${(v / 1e12).toFixed(2)}万亿`;
    if (a >= 1e8) return `${(v / 1e8).toFixed(2)}亿`;
    if (a >= 1e4) return `${(v / 1e4).toFixed(2)}万`;
    return v.toFixed(0);
  };

  /**
   * ⚠️ **后端接入（2026-11-12）** —— 详情页**主动拉取该标的的真实行情**。
   *
   * ## 问题
   *
   * 详情页之前**从不请求行情接口** ⇒ 显示的是 `src/data/quotes.ts` 里的
   * **静态假价**（如纳斯达克显示 25955.34，而后端真实值是 25466.19）。
   * 用户从列表点进详情，看到的却不是后端数据。
   *
   * ## 解决
   *
   * 进入详情时 `GET /market/quotes?codes=<code>`，
   * 数据经 `applyRemoteQuotes()` 写回静态行情表 ⇒
   * 页面里原有的 `findQuote(code)` / `useLiveQuote(code)` **零改动**即拿到真实值。
   *
   * ⚠️ 后端美股代码是 `gb_aapl`（`toBack()` 已处理）。
   */
  useEffect(() => {
    if (isAuditMode()) return;
    if (!code) return;
    let alive = true;
    api.market.fetchQuotes(undefined, [code]).then(
      (list) => {
        if (!alive) return;
        // ⚠️ 必须显式写入静态行情表 —— 页面读的是 `findQuote(code)`
        applyRemoteQuotes(list ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [code]);

  const [period, setPeriod] = useState('分时');
  const live = useLiveQuote(code);
  const flash = useFlash(live.p);
  /**
   * 交易状态时钟（原型 `data-clock`，每秒跳动）。
   *
   * ⚠️ **2026-11-19** —— 这里**只用它来触发每秒重渲染**，
   *    不再用它的时间值（时间值改由 `marketClockText()` 按**市场时区**给出）。
   */
  useMarketClock();
  /**
   * ⭐⭐ **2026-11-18** —— 订阅后端交易时段版本号
   * （`GET /config/trade-time` 到位后，交易状态文案自动更新）。
   */
  useTradeTimeVersion();

  /**
   * ⭐⭐ **2026-11-28** —— **休市日提示**（用户需求）。
   *
   * 详情页也提示「今日 X 股休市 · 展示的是 YYYYMMDD 收盘快照」，
   * 因为用户在这里看 K 线 / 价格，更容易疑惑「为什么数据不动」。
   */
  const holidayNotice = useMarketHolidayNotice(
    qView.mkt === 'US' ? 'US' : qView.mkt === 'HK' ? 'HK' : 'CN',
  );

  const watchlist = useAppStore((s) => s.watchlist);
  /**
   * ⭐⭐ **2026-11-28** —— **图表手势锁**（RNW 修复）。
   *
   * 按住 K 线时禁掉本页的纵向滚动 ⇒ 浏览器不会先滚动
   * ⇒ 横向拖动 / 双指缩放才能真正生效（见 `components/chartScrollLock.ts`）。
   */
  const chartLocked = useChartScrollLock();
  /**
   * ⭐ **纯本地自选**（2026-11-16）—— 后端确认「自选不需要接口」。
   */
  const toggleWatch = useWatchToggle();
  const watched = watchlist.includes(code);

  /**
   * ⚠️ **后端接入** —— 涨停检测（`GET /trade/limit-up/check`）。
   *
   * 后端实测返回 `{isLimitUp, isLimitDown, currentPrice, prevClose, change,
   * limitUpPrice, limitDownPrice, tip}`。
   *
   * ⚠️ 仅**个股**（非指数）检测；A 股才有涨跌停制度 ⇒ 只在 `mkt === 'CN'` 时请求。
   */
  const [limitUp, setLimitUp] = useState<api.limitUp.LimitUpCheck | null>(null);
  useEffect(() => {
    if (isAuditMode()) return;
    if (qView.idx) return;
    if (qView.mkt !== 'CN') return;
    let alive = true;
    api.limitUp
      .fetchLimitUpCheck(code, 'CN')
      .then((r) => {
        if (alive) setLimitUp(r);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [code, qView.idx, qView.mkt]);

  /**
   * 指数成分股 —— **纯后端**（`GET /market/indices/{code}/constituents`）。
   *
   * ⚠️ 之前回退静态 `INDEX_CONSTITUENTS`（原型写死的 8 只），
   *    与后端真实成分股不一致 ⇒ 现在只用后端。
   */
  const [remoteConstituents, setRemoteConstituents] = useState<
    { name: string; code: string; p: number; c: number; w: number }[] | null
  >(null);  useEffect(() => {
    if (isAuditMode()) return;
    if (!qView.idx) return;
    let alive = true;
    api.market.fetchConstituents(code).then(
      (r) => {
        if (!alive) return;
        if (!r?.length) return;
        setRemoteConstituents(
          r.map((c) => ({ name: c.name, code: c.code, p: c.p, c: c.c, w: c.w })),
        );
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [code, qView.idx]);

  /** 指数成分股 —— **纯后端**（`GET /market/indices/{code}/constituents`） */
  const allConstituents = useMemo<Constituent[]>(
    () => remoteConstituents ?? [],
    [remoteConstituents],
  );

  /** `.cons-sw` 排序：涨跌幅 / 权重（原型 `consInner()`：降序） */
  const [consSort, setConsSort] = useState<'chg' | 'w'>('chg');
  const sortedConstituents = useMemo(() => {
    const arr = [...allConstituents];
    /** ⚠️ 用 `num()` 兜底排序 —— 后端可能缺 `c` / `w`（见 `num()` 注释） */
    if (consSort === 'chg') {
      arr.sort((a, b) => num(b.c) - num(a.c));
    } else {
      arr.sort((a, b) => num(b.w) - num(a.w));
    }
    return arr;
  }, [allConstituents, consSort]);

  const { upCount, downCount } = useMemo(() => {
    let u = 0;
    let d = 0;
    allConstituents.forEach((c) => {
      if (num(c.c) > 0) u += 1;
      else if (num(c.c) < 0) d += 1;
    });
    return { upCount: u, downCount: d };
  }, [allConstituents]);

  /**
   * ⭐ **2026-11-18 修复 —— 详情页「空白」**
   *
   * 原来 `if (!q) return <只有 NavBar 的空壳/>`
   * ⇒ 持仓标的（科创板等不在行情表里的）点进来**整页空白**。
   *
   * ⇒ 现在：`qView` 兜底（上面）保证页面结构完整，
   *    这里只在**路由没带 code** 时才走空壳。
   */
  if (!code) {
    return (
      <View style={[st.root, { backgroundColor: colors.bg }]}>
        {/**
         * ⚠️ 安卓 edge-to-edge：状态栏区域必须补 `colors.card` 背景，
         *    否则会露出 `colors.bg`（灰）形成灰色断层。
         */}
        <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
          <NavBar
            title="详情"
            onBack={() => {
              if (navigation.canGoBack()) navigation.goBack();
              else navigation.navigate('Tabs');
            }}
          />
        </View>
      </View>
    );
  }

  const change = live.change;
  const pct = live.pct;
  const dir = live.dir;
  const c = dir === 'up' ? up : dir === 'down' ? down : colors.t3;

  /**
   * 关键指标 —— ⚠️ **2026-11-12：全部改为后端真实数据**。
   *
   * 之前是原型的「编造公式」：
   *   今开 = prev*1.002 / 最高 = max(p,prev)*1.008 / 最低 = min(p,prev)*0.993
   *   成交量 = (|sin(p)|*800+50)万 / 市值 = (p*3.1)亿
   * ⇒ 现在：今开/最高/最低/成交量取**真实日 K**（`/market/kline`），
   *    市值取后端 `mktCap`/`marketCap`，后端没有则 `--`。
   */
  const pv = qView.prev;
  const kv = [
    {
      /** ⚠️ 2026-11-12：今开/最高/最低一律取后端真实日 K；没有则 `--`（不再用 `prev*1.002` 编造） */
      label: '今开',
      value: todayBar?.o ? fx(todayBar.o, qView.d) : '--',
      tone: 'flat' as const,
    },
    {
      label: '最高',
      value: todayBar?.h ? fx(todayBar.h, qView.d) : '--',
      tone: 'up' as const,
    },
    {
      label: '成交量',
      value: qView.idx ? '--' : fmtVol(todayBar?.v ?? 0),
      tone: 'flat' as const,
    },
    { label: '昨收', value: pv ? fx(pv, qView.d) : '--', tone: 'flat' as const },
    {
      label: '最低',
      value: todayBar?.l ? fx(todayBar.l, qView.d) : '--',
      tone: 'down' as const,
    },
    {
      /**
       * ⭐⭐ **2026-11-28 自建腾讯源** —— 市值现在有真实数据了。
       *
       * 之前后端**不提供**市值 ⇒ 永远 `--`（2026-11-12 起不再用 `p*3.1` 编造）。
       * ⇒ 现在腾讯源给了 `marketCap`（元）+ `mktCap`（`1.84万亿` 文本）+ 股本
       * ⇒ **优先用后端的 `mktCap` 文本**，其次用「股本 × 现价」自算。
       */
      label: '市值',
      value: qView.idx
        ? '--'
        : qView.mktCap ||
          (qView.marketCap
            ? fmtCap(qView.marketCap)
            : qView.totalShares && qView.p
              ? fmtCap(qView.totalShares * qView.p)
              : '--'),
      tone: 'flat' as const,
    },
    {
      /**
       * ⭐⭐ **2026-11-28** —— **换手率**（新增格）。
       *
       * ⚠️ **字段名坑**：后端原字段叫 `turnover_rate`，前端读 `turnover`
       * ⇒ 对不上 ⇒ 永远 `--`。现在后端两个都返回 ⇒ 有值了。
       */
      label: '换手率',
      value:
        typeof qView.turnover === 'number' && Number.isFinite(qView.turnover)
          ? `${qView.turnover.toFixed(2)}%`
          : '--',
      tone: 'flat' as const,
    },
  ];

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar
          title={qView.name || qView.code}
          subtitle={`${qView.code} · ${qView.mkt === 'CN' ? 'A股' : qView.mkt === 'HK' ? '港股' : '美股'}`}
          onBack={() => {
            /**
             * ⚠️ **返回兜底**（2026-11-12 用户反馈「回就自动跳回去了」）。
             *
             * `navigation.goBack()` 在**已经是栈底**（无上一级）时会**抛异常**
             * 或**空转**，导致原生栈与 JS 栈不同步 ⇒ 表现为「按返回又自动跳回去」。
             * ⇒ 先判断能否返回；不能返回时回到 Tabs 根页。
             */
            if (navigation.canGoBack()) navigation.goBack();
            else navigation.navigate('Tabs');
          }}
          right={
            /**
             * 原型 `.nav .rt`（`openDetail` L1512 / `45_二级导航栏.html`）：
             *   `<span class="rt" onclick="openSearch()"><svg width="22" height="22" …></svg></span>`
             * —— 二级导航右侧是**搜索图标**；自选入口在底部操作栏 `.b-fav`。
             */
            <ScalePressable
              onPress={() => navigation.navigate('Search')}
              hitSlop={8}
              scale={0.88}
              duration={150}
              accessibilityRole="button"
              accessibilityLabel="搜索"
            >
              <Search size={22} color={colors.t1} />
            </ScalePressable>
          }
        />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 80 }}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
        /**
         * ⭐⭐ **2026-11-28** —— 图表按住时**禁掉本页滚动**（RNW 手势修复）。
         * ⇒ 否则浏览器的原生滚动会先于 React 事件发生，K 线拖不动。
         */
        scrollEnabled={!chartLocked}
      >
        {/**
         * ⭐⭐ **2026-11-28** —— **休市日提示横幅**。
         *
         * 放在价格区**上方**，让用户第一眼知道「今天休市，数据是收盘快照」。
         */}
        <HolidayBanner notice={holidayNotice} />

        {/* ---------- `.dt-top` ---------- */}
        <View style={[st.dtTop, { backgroundColor: colors.card }]}>
          <View style={st.dtP}>
            <Animated.Text
              style={[
                st.dtPrice,
                {
                  color: c,
                  fontSize: 30 * fontScale,
                  fontVariant: ['tabular-nums'],
                  letterSpacing: 0.2,
                  opacity: flash,
                },
              ]}
            >
              {/**
               * ⚠️ **2026-11-14 全接口实测** —— 后端美股个股全部返回 `p = 0`
               *   ⇒ 显示 `--`（诚实空状态），而不是误导性的 `0.00`。
               */}
              {fxOrDash(live.p, qView.d)}
            </Animated.Text>
            <Text style={[st.dtChange, { color: c, fontSize: 14 * fontScale, fontWeight: '600' }]}>
              {live.p > 0 ? (
                <>
                  {sign(change)}
                  {fx(change, qView.d)}
                  {' '}
                  {sign(pct)}
                  {fx(pct)}%
                </>
              ) : (
                '--'
              )}
            </Text>
          </View>

          {/**
           * 原型 L1808：
           *   `<div class="dt-st">${x.mkt==='US'?'已收盘 10-23 16:00:00 美东':'交易中 <span data-clock></span>'}</div>`
           *
           * ⚠️ **2026-11-13**：原型是写死的「交易中」，
           *   ⇒ 收盘后仍显示「交易中」（用户反馈的 bug）。
           *   ⇒ 改为按真实交易时段判断（见 `src/utils/marketSession.ts`）。
           *
           * ⭐⭐ **2026-11-18** —— 时段来自**后端** `GET /config/trade-time`
           *   ⇒ 订阅版本号，后端到位后文案自动更新。
           */}
          <Text style={[st.dtSt, { color: colors.t3, fontSize: 12 * fontScale }]}>
            {marketStatusText(
              qView.mkt === 'US' ? 'US' : qView.mkt === 'HK' ? 'HK' : 'CN',
              // ⭐⭐ 2026-11-19：时钟按**市场时区**（与状态判定口径一致）
              marketClockText(qView.mkt === 'US' ? 'US' : qView.mkt === 'HK' ? 'HK' : 'CN'),
            )}
          </Text>

          {/**
           * ⚠️ **后端接入** —— 涨停 / 跌停状态（`GET /trade/limit-up/check`）。
           *
           * 后端实测返回 `tip` 文案 + `limitUpPrice` / `limitDownPrice`。
           * 仅 A 股个股显示（涨跌停制度为 A 股特有）。
           *
           * ⚠️ **2026-11-17 用户需求** —— **不展示后端 `tip` 文案**
           *   （后端会返回「该股票已涨停，买入委托需后台审核」这类审核流程提示，
           *    用户要求删除 ⇒ 这里只用**状态 + 价格**，文案由前端自己拼）。
           */}
          {limitUp && (limitUp.isLimitUp || limitUp.isLimitDown) ? (
            <View
              style={[
                st.limitBadge,
                {
                  backgroundColor: limitUp.isLimitUp ? up : down,
                },
              ]}
            >
              <Text style={[st.limitBadgeText, { fontSize: 12 * fontScale }]}>
                {limitUp.isLimitUp ? '涨停' : '跌停'}
                {limitUp.isLimitUp
                  ? ` · ${limitUp.limitUpPrice ?? ''}`
                  : ` · ${limitUp.limitDownPrice ?? ''}`}
              </Text>
            </View>
          ) : null}

          {/*
           * `.dt-kv` —— 原型 `20261102.html` L274：
           *   `.dt-kv{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 12px;margin-top:12px;font-size:13px}`
           * ⚠️ 但 L1087 有窄屏覆盖：
           *   `@media (max-width:480px){ .dt-kv{grid-template-columns:repeat(2,minmax(0,1fr))} }`
           * 390px 宽 ⇒ **2 列**（原型实测 computed `cols: 173px 173px`，gap `8px 12px`）。
           * 行序（原型 grid 按行填充）：今开/最高 → 成交量/昨收 → 最低/市值。
           *
           * ⭐⭐ **2026-11-28** —— 新增「换手率」⇒ 变成 **7 项 = 4 行**
           *   （市值/换手率 在最后一行）。行数由 `Math.ceil(kv.length / 2)` 动态算。
           */}
          <View style={st.dtKv}>
            {Array.from({ length: Math.ceil(kv.length / 2) }, (_, row) => {
              /**
               * ⭐⭐ **2026-11-28** —— **末行奇数项的占位补齐**。
               *
               * 7 项 = 4 行，末行只有「换手率」1 项。
               * 若不补占位，`flex: 1` 会让这一格**独占整行宽度**
               * ⇒ 数值被推到屏幕最右边，**与上面各行左列对不齐**。
               *
               * ⇒ 补一个空的 `flex: 1` 占位格，让末行仍按 **50% / 50%** 分栏。
               */
              const items = kv.slice(row * 2, row * 2 + 2);
              const needSpacer = items.length < 2;
              return (
                <View key={row} style={st.dtKvRow}>
                  {items.map((it) => (
                    <View key={it.label} style={st.dtKvItem}>
                      <Text style={[st.dtKvLabel, { color: colors.t3, fontSize: 12 * fontScale }]}>
                        {it.label}
                      </Text>
                      <Text
                        style={[
                          st.dtKvValue,
                          {
                            color:
                              it.tone === 'up'
                                ? up
                                : it.tone === 'down'
                                  ? down
                                  : colors.isDark
                                    ? '#C9D6EA'
                                    : '#333333',
                            fontSize: 12 * fontScale,
                          },
                        ]}
                      >
                        {it.value}
                      </Text>
                    </View>
                  ))}
                  {needSpacer ? <View style={st.dtKvItem} /> : null}
                </View>
              );
            })}
          </View>
        </View>

        {/* ---------- `.ktabs` + `.chart` ---------- */}
        <View style={[st.ktabsBlock, { backgroundColor: colors.card, borderTopColor: colors.bg }]}>
          <View style={st.ktabsRow}>
            {PERIODS.map((p2) => {
              const active = p2 === period;
              return (
                <ScalePressable
                  key={p2}
                  onPress={() => setPeriod(p2)}
                  scale={0.94}
                  duration={120}
                  style={st.ktabsItem}
                >
                <Text
                  style={[
                    st.ktabsText,
                    {
                      color: active ? colors.ac : '#888888',
                      backgroundColor: active ? colors.tint : 'transparent',
                      fontSize: 12.5 * fontScale,
                      fontWeight: active ? '600' : '400',
                    },
                  ]}
                >
                    {p2}
                  </Text>
                </ScalePressable>
              );
            })}
            {/**
             * ⭐ **分钟级周期下拉**（2026-11-14 用户要求）：
             *   「多加上15分钟，半小时，1小时4小时线，做一个下拉选择。在月K后面」
             *
             * ⚠️ 选中分钟级周期后，上面的常规 Tab 全部取消高亮
             *   （`active = p2 === period` 自动成立 —— 分钟级 key 不在 `PERIODS` 里）。
             */}
            <PeriodDropdown
              value={MINUTE_OPTIONS.some((o) => o.key === period) ? period : ''}
              options={MINUTE_OPTIONS}
              onChange={(k) => setPeriod(k)}
            />
          </View>
          <DetailChart code={code} period={period} />
        </View>

        {/* ---------- `.ob` 五档盘口（仅个股） ---------- */}
        {!qView.idx ? <OrderBook code={code} /> : null}

        {/*
         * ⚠️ 原型 `20261102.html` `openDetail()` L1812：
         *   `${x.idx ? consHtml(k) : stkFlowHtml(k)}`
         * ⇒ **个股详情页底部是「资金流向」区块（不是新闻）**；新闻区块已删除。
         */}
        {!qView.idx ? <StockFundFlow code={code} p={live.p} /> : null}

        {/* ---------- `.blk#consBox` 成分股（仅指数） ---------- */}
        {qView.idx && allConstituents.length > 0 ? (
          <View style={[st.blk, { backgroundColor: colors.card }]}>
            <View style={st.consSecH}>
              <SecTitle title="成分股" fontScale={fontScale} />
              <Text style={[st.consSmall, { color: colors.t3, fontSize: 11 * fontScale }]}>
                {`共 ${allConstituents.length} 只 · `}
                <Text style={{ color: up }}>{`涨 ${upCount}`}</Text>
                {' / '}
                <Text style={{ color: down }}>{`跌 ${downCount}`}</Text>
              </Text>
            </View>

            <View style={st.consSw}>
              {(['chg', 'w'] as const).map((k) => {
                const active = consSort === k;
                return (
                  <ScalePressable
                    key={k}
                    onPress={() => setConsSort(k)}
                    scale={0.94}
                    duration={120}
                    style={[
                      st.consSwItem,
                      {
                        backgroundColor: active
                          ? colors.tint
                          : colors.isDark
                            ? '#18223A'
                            : '#F1F3F7',
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? colors.ac : '#677085',
                        fontSize: 12 * fontScale,
                        fontWeight: active ? '600' : '400',
                      }}
                    >
                      {k === 'chg' ? '涨跌幅' : '权重'}
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>

            <View style={st.tblHead}>
              {['名称/代码', '最新价', '涨跌幅', '权重'].map((h) => (
                <Text
                  key={h}
                  numberOfLines={1}
                  style={[
                    st.tblTh,
                    { color: '#98A1B2', fontSize: 11 * fontScale },
                    /**
                     * 原型 `consInner()` L2437：`tbl([...], '1.5fr 1fr 1fr .8fr')`
                     * ⇒ 列宽 1.5 : 1 : 1 : 0.8（实测 computed：119.3 / 79.5 / 79.5 / 63.6）
                     */
                    h === '名称/代码'
                      ? st.tblNameCell
                      : h === '权重'
                        ? st.tblWeight
                        : st.tblRight,
                  ]}
                >
                  {h}
                </Text>
              ))}
            </View>

            {sortedConstituents.map((c, i) => {
              /**
               * ⚠️ **后端字段可能缺失** —— 必须做数值兜底。
               *
               * 背景（2026-11-12 用户反馈「APP 端点击指数，跳进去指数页面然后回就自动跳回去了，
               * 多点几次就闪退」）：
               *   后端 `GET /market/indices/{code}/constituents` 对**美股指数**
               *   （`gb_$ixic` / `gb_$inx`）返回的是**指数行情列表**而不是成分股：
               *   `[{code,name,mkt,p,prev,d}]` —— **没有 `c`（涨跌幅）和 `w`（权重）**。
               *   ⇒ 直接 `c.w.toFixed(2)` 会抛
               *     `TypeError: Cannot read properties of undefined (reading 'toFixed')`
               *   ⇒ 渲染期崩溃 ⇒ **整个 APP 白屏 / 闪退**。
               *
               * ⇒ 所有数值字段统一走 `num()` 兜底（非有限数 → 0）。
               */
              const cp = num(c.p);
              const cc = num(c.c);
              const cw = num(c.w);
              const cdir = cc > 0 ? 'up' : cc < 0 ? 'down' : 'flat';
              return (
                <ScalePressable
                  key={`${c.code}-${i}`}
                  onPress={() => {
                    // 原型：`on: i.k ? pop();setTimeout(()=>openDetail(i.k),320) : toast('${i.name} · 详情暂未开放')`
                    const openable = !!findQuote(c.code);
                    if (openable) navigation.push('Detail', { code: c.code });
                    else showToast(`${c.name} · 详情暂未开放`);
                  }}
                  scale={0.985}
                  duration={120}
                  style={st.tblRow}
                >
                  <View style={st.tblNameCell}>
                    <Text numberOfLines={1} style={[st.tblName, { color: colors.t1, fontSize: 12.5 * fontScale }]}>
                      {c.name}
                    </Text>
                    <Text style={[st.tblCode, { color: '#98A1B2', fontSize: 10.5 * fontScale }]}>{c.code}</Text>
                  </View>
                  <Text style={[st.tblRight, st.tblNum, { color: colors.t1, fontSize: 12.5 * fontScale }]}>
                    {cp.toFixed(2)}
                  </Text>
                  <Text
                    style={[
                      st.tblRight,
                      st.tblNum,
                      {
                        color: cdir === 'up' ? up : cdir === 'down' ? down : colors.t3,
                        fontSize: 12.5 * fontScale,
                      },
                    ]}
                  >
                    {fmtPercent(cc)}
                  </Text>
                  <Text style={[st.tblWeight, st.tblNum, { color: colors.t2, fontSize: 12.5 * fontScale }]}>
                    {`${cw.toFixed(2)}%`}
                  </Text>
                </ScalePressable>
              );
            })}
          </View>
        ) : null}
      </ScrollView>

      {/* ---------- `.dt-bot` 底部操作栏 ---------- */}
      <View
        style={[
          st.dtBot,
          {
            backgroundColor: colors.card,
            borderTopColor: colors.isDark ? colors.line : '#EEEEEE',
            paddingBottom: insets.bottom + 10,
          },
        ]}
      >
        <ScalePressable
          onPress={async () => {
            /**
             * ⭐ **纯本地自选**（2026-11-16）—— 不再请求后端。
             */
            const now = toggleWatch(code);
            showToast(now ? '已加入自选' : '已移出自选');
          }}
          scale={0.96}
          duration={120}
          style={[st.bFav, qView.idx && st.bFavIdx]}
        >
          <Text style={[st.bFavText, { color: '#333333', fontSize: 14.5 * fontScale }]}>
            {watched ? '★ 已自选' : '☆ 加自选'}
          </Text>
        </ScalePressable>

        {!qView.idx ? (
          <>
            <ScalePressable
              onPress={() =>
                guardAccount(() =>
                  guardTradePerm(qView.mkt, () => navigation.navigate('Trade', { code, side: 'buy' })),
                )
              }
              scale={0.97}
              duration={120}
              style={[
                st.bTrade,
                {
                  backgroundColor: up,
                  boxShadow: glowShadowCss(up, 6, 14),
                },
              ]}
            >
              <Text style={st.bTradeText}>买入</Text>
            </ScalePressable>
            <ScalePressable
              onPress={() =>
                guardAccount(() =>
                  guardTradePerm(qView.mkt, () => navigation.navigate('Trade', { code, side: 'sell' })),
                )
              }
              scale={0.97}
              duration={120}
              style={[
                st.bTrade,
                {
                  backgroundColor: down,
                  boxShadow: glowShadowCss(down, 6, 14),
                },
              ]}
            >
              <Text style={st.bTradeText}>卖出</Text>
            </ScalePressable>
          </>
        ) : null}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },

  /* `.dt-top` —— L262 */
  dtTop: { padding: 14, paddingHorizontal: 16 },
  /* `.dt-p` —— L263 */
  dtP: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  dtPrice: { fontWeight: '700' },
  dtChange: { fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  /* `.dt-st` —— L266 */
  dtSt: { marginTop: 2 },
  /** ⚠️ **后端接入** —— 涨停 / 跌停徽标（`GET /trade/limit-up/check`） */
  limitBadge: {
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
  },
  limitBadgeText: { color: '#FFFFFF', fontWeight: '600' },
  /* `.dt-kv` —— L267 */
  dtKv: { marginTop: 12, rowGap: 8 },
  dtKvRow: { flexDirection: 'row', columnGap: 12 },
  dtKvItem: { flex: 1, flexDirection: 'row', justifyContent: 'space-between' },
  dtKvLabel: {},
  dtKvValue: { fontWeight: '500', fontVariant: ['tabular-nums'], letterSpacing: 0.2 },

  /* `.ktabs` —— L270（顶部 8px `var(--bg)` 分隔带） */
  ktabsBlock: { borderTopWidth: 8 },
  ktabsRow: { flexDirection: 'row', gap: 4, paddingHorizontal: 16, paddingTop: 10 },
  ktabsItem: {},
  ktabsText: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 4, overflow: 'hidden' },
  /* `.chart` —— L273 */
  chartWrap: { paddingHorizontal: 8, paddingTop: 8, paddingBottom: 12 },

  /* `.ob` —— L282 */
  ob: {
    marginTop: 8,
    padding: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    /**
     * 原型 `.ob{ display:grid; grid-template-columns:1fr 1fr; gap:0 16px }`
     * —— 左右两列之间有 **16px 列间距**。
     * ⚠️ 原 RN 的两个 `obCol` 都是 `flex:1` 且**无间距**，
     *    导致「买1/卖1」两列贴在一起（用户反馈：买卖靠得太近）。
     */
    columnGap: 16,
  },
  obCol: { flex: 1 },
  obRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  obLabel: {},
  obPrice: { fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  obVol: { fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  /** ⚠️ 2026-11-12：后端无五档数据时的诚实空状态 */
  obEmptyWrap: { paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center' },
  obEmptyText: { fontSize: 12 },

  /* `.blk`（二级页扁平白块） —— 原型 L373 `.sub .blk{margin:8px 0 0;border-radius:0;box-shadow:none}` */
  blk: { marginTop: 8 },

  /* `.cons-sw` —— 原型 L990 */
  consSw: { flexDirection: 'row', gap: 6, paddingHorizontal: 14, paddingBottom: 6 },
  consSwItem: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12 },
  consSecH: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
  },
  consSmall: { flexDirection: 'row', alignItems: 'center' },

  /* `.tbl` —— L642 / L646 */
  tblHead: { flexDirection: 'row', gap: 6, paddingHorizontal: 14, paddingVertical: 9 },
  tblRow: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(120,135,165,0.1)',
  },
  tblNameCell: { flex: 1.5, minWidth: 0 },
  tblRight: { flex: 1, textAlign: 'right' },
  tblTh: { flex: 1, fontWeight: '400' },
  /** 原型 `tbl([...], '1.5fr 1fr 1fr .8fr')`（L2437）→ 权重列 0.8fr */
  tblWeight: { flex: 0.8, textAlign: 'right' },
  tblName: { fontWeight: '500' },
  tblCode: { marginTop: 2 },
  tblNum: { fontVariant: ['tabular-nums'], letterSpacing: 0.2 },

  /* `.dt-bot` —— L278 / L507 */
  dtBot: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  /* `.b-fav{background:#f5f5f5;color:#333;flex:.7 !important}` */
  bFav: {
    flex: 0.7,
    height: 40,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F5F5F5',
  },
  /* `.dt-idx .b-fav{flex:1!important}` */
  bFavIdx: { flex: 1, backgroundColor: '#F5F5F5' },
  bFavText: { fontWeight: '500' },
  /* `.b-buy` / `.b-sell` —— L561 带彩色外发光 + 内高光 */
  bTrade: {
    flex: 1,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    /**
     * ⚠️ **不要**用 legacy `shadow*` / `elevation` ——
     *    Android 上 `elevation` 会渲染成系统黑色阴影（用户实测反馈）。
     *    阴影由调用方注入 `boxShadow`。
     */
  },
  bTradeText: { color: '#FFFFFF', fontWeight: '500', fontSize: 14.5 },
});
