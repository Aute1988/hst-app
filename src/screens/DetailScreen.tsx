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
import { View, Text, ScrollView, StyleSheet, Animated } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Svg, {
  Path,
  Line,
  Rect,
  Circle,
  Defs,
  LinearGradient,
  Stop,
  Polyline,
  Text as SvgText,
} from 'react-native-svg';
import { LinearGradient as LinearGradientView } from 'expo-linear-gradient';
import { useTheme } from '../theme/ThemeContext';
import { cardShadowCss, glowShadowCss } from '../theme/shadows';
import { NavBar, SecTitle } from '../components/ui';
import { findQuote } from '../data/quotes';
import { type Constituent } from '../api/market';
import { useAppStore } from '../store/useAppStore';
import { useWatchToggle } from '../hooks/useWatchToggle';
import { fx, fxOrDash, sign, fmtPercent, fmtVolume, fmtCompact } from '../utils/format';
import { useLiveQuote, useMarketClock } from '../hooks/useLiveQuotes';
import { marketStatusText } from '../utils/marketSession';
import { useRemoteKline, useRemoteOrderBook } from '../hooks/useRemoteData';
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
import type { ApiFundFlow } from '../api/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Rt = RouteProp<RootStackParamList, 'Detail'>;

/** K 线周期 —— 原型 `['分时','五日','日K','周K','月K']` */
const PERIODS = ['分时', '五日', '日K', '周K', '月K'];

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

/* ------------------------------------------------------------------ *
 * 图表 —— 对应原型 `chartSvg(k)`（index.html L1490-1508）
 *   W=360 H=240 P=6，网格线 y = 6 / 53 / 100 / 147 / 194
 *   最高/最低价标签、成交量柱、渐变面积、昨收虚线、末端脉冲圆点
 *   K 线：空心阳线 + MA5(#F5A623) / MA10(#7B61FF)
 * ------------------------------------------------------------------ */
const CW = 360;
const CH = 240;
const CP = 6;
/** 原型网格线：P + i*(H-40-P*2)/4 = 6, 53, 100, 147, 194 */
const GRID_Y = [6, 53, 100, 147, 194];

function DetailChart({ code, period }: { code: string; period: string }) {
  const { up, down, colors } = useTheme();
  const q = findQuote(code);
  const live = useLiveQuote(code);

  /**
   * ⚠️ **后端 K 线接入**（2026-11-12）。
   *
   * 之前这里在**后端没有 K 线时**回退到 `seriesFor()` —— 那是用
   * LCG 伪随机数**编造**的一条价格曲线 ⇒ 页面上显示的是假行情。
   *
   * ⇒ 现在：**只有后端有真实 K 线才画图**；没有就显示诚实空状态。
   */
  const { series: remoteSeries, loading } = useRemoteKline(code, period);

  /**
   * 分时：末端脉冲圆点（原型的 `<animate attributeName="r" values="3;6;3" dur="1.5s">`）。
   * 用 `useState` 持有 `Animated.Value`（避免在 render 中读取 ref）。
   */
  const [pulse] = useState(() => new Animated.Value(0));
  const [pulseR, setPulseR] = useState(3);

  useEffect(() => {
    const id = pulse.addListener(({ value }) => setPulseR(3 + value * 3));
    return () => pulse.removeListener(id);
  }, [pulse]);

  /** 原型 `kl = dtPeriod !== '分时'` —— 注意「五日」也走 K 线分支 */
  const kline = period !== '分时';

  useEffect(() => {
    if (kline) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 750, useNativeDriver: false }),
        Animated.timing(pulse, { toValue: 0, duration: 750, useNativeDriver: false }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, kline]);

  if (!q) return null;

  const base = live.p;
  const prev = q.prev;
  /** ⚠️ **只用后端真实 K 线 —— 没有就不画**（后端没数据时显示诚实空状态）。 */
  const s = remoteSeries ?? [];

  /**
   * 后端无 K 线 => 诚实空状态（2026-11-12）。
   *
   * 之前是 `seriesFor(code, n, kline, base, prev)` —— LCG 伪随机**编造**的曲线。
   * => 现在直接提示「后端暂未提供该周期 K 线数据」。
   */
  if (!s.length) {
    return (
      <View
        style={[
          st.chartEmpty,
          { backgroundColor: colors.card, borderColor: colors.cardBorder },
        ]}
      >
          <Text style={[st.chartEmptyText, { color: colors.t3 }]}>
          {loading ? '行情加载中…' : '后端暂未提供该周期 K 线数据'}
        </Text>
      </View>
    );
  }

  /**
   * ⚠️ **纵轴范围必须剔除「无效价位」** —— 否则会算出 60 万像素级的畸形 SVG。
   *
   * 背景（2026-11-12 实测）：后端对 **A 股指数**（`sh000001` / `sh000300` …）
   *   返回的 K 线是 `[{o:0, h:0, l:0, c:3655.6556, v:0}]` —— **开/高/低全是 0**，
   *   只有收盘价 `c` 有值。
   *   若直接 `vals = s.flatMap(a => [a.h, a.l])` ⇒ `mx = 0, mn = 0, rng = 1`
   *   ⇒ `Y(3655.66) = 6 + ((0 - 3655.66) / 1) * 188 ≈ -687,257`
   *   ⇒ SVG 渲染出 `<rect y="-687257" height="687263">`（**68 万像素高**）。
   *   ⇒ 安卓上 `react-native-svg` 遇到这种退化坐标会出问题（甚至崩溃）。
   *
   * ⇒ 修复：把 `h/l` 为 0（或非有限）的点视为**无效**，
   *    改用 `o/c` 参与计算；`o` 也为 0 时退回 `c`。
   */
  const norm = s.map((a) => {
    const h = num(a.h);
    const l = num(a.l);
    const o = num(a.o);
    const c = num(a.c);
    /** 有效 high/low：任一为 0（后端未提供）⇒ 用 o/c 兜底 */
    const hi = h > 0 ? h : Math.max(o, c);
    const lo = l > 0 ? l : Math.min(o, c);
    return { o, h: hi, l: lo, c, v: num(a.v) };
  });
  /**
   * 纵轴取值范围 —— K 线用 `h/l`，分时用 `c`。
   * 全部非有限数已在 `num()` 里归零，且 `rng` 有下限 ⇒ 不会出现 NaN / 除零。
   */
  const vals = kline
    ? norm.flatMap((a) => [a.h, a.l])
    : [...norm.map((a) => a.c), prev];
  const mx = Math.max(...vals);
  const mn = Math.min(...vals);
  /** ⚠️ `rng` 下限 —— `mx === mn`（指数横盘）时也要保证 `Y()` 有限 */
  const rng = mx - mn > 0 ? mx - mn : 1;
  /** 原型 `Y(v)=P+(mx-v)/rng*(H-40-P*2)` → 有效区间 6..206 */
  const Y = (v: number) => CP + ((mx - v) / rng) * (CH - 40 - CP * 2);
  const col = base >= prev ? up : down;

  /* 成交量柱：⚠️ 2026-11-12 改用后端真实成交量（`v`），不再用 `Math.sin()` 编造 */
  const maxV = Math.max(...norm.map((a) => a.v), 0);
  const volBars = norm.map((a, i) => {
    /** 真实成交量归一化到 0.2~1；后端未提供成交量（v=0）⇒ 不画柱（诚实） */
    const hasV = maxV > 0 && a.v > 0;
    const c = hasV ? 0.2 + (a.v / maxV) * 0.8 : 0;
    const w = Math.max(0.8, (CW / norm.length) * 0.45);
    const c2 = a.c >= a.o ? up : down;
    if (!hasV) return null;
    return (
      <Rect
        key={`v${i}`}
        x={i * (CW / norm.length) + (CW / norm.length - w) / 2}
        y={CH - 2 - c * 30}
        width={w}
        height={c * 30}
        rx={0.6}
        fill={c2}
        fillOpacity={0.45}
      />
    );
  });

  if (!kline) {
    const pts = norm.map(
      (a, i) => `${((i / (norm.length - 1)) * CW).toFixed(1)},${Y(a.c).toFixed(1)}`,
    );
    const areaPath = `M0,${CH - 40} L${pts.join(' L')} L${CW},${CH - 40}Z`;
    return (
      // 原型 L1789：`<svg viewBox="0 0 360 240" preserveAspectRatio="none">`
      <Svg width="100%" height={CH} viewBox={`0 0 ${CW} ${CH}`} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="ga" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={col} stopOpacity={0.25} />
            <Stop offset="1" stopColor={col} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {GRID_Y.map((gy) => (
          <Line key={gy} x1={0} x2={CW} y1={gy} y2={gy} stroke="#f0f0f0" strokeWidth={1} />
        ))}
        {/* 最高 / 最低价标签 */}
        <SvgText x={2} y={CP + 10} fill="#999">
          {fx(mx, q.d)}
        </SvgText>
        <SvgText x={2} y={CH - 44} fill="#999">
          {fx(mn, q.d)}
        </SvgText>
        {/* 昨收基准虚线 */}
        <Line
          x1={0}
          x2={CW}
          y1={Y(prev)}
          y2={Y(prev)}
          stroke="#bbb"
          strokeWidth={1}
          strokeDasharray="4 3"
        />
        <Path d={areaPath} fill="url(#ga)" />
        <Polyline points={pts.join(' ')} fill="none" stroke={col} strokeWidth={1.6} />
        <Circle cx={CW} cy={Y(norm[norm.length - 1].c)} r={pulseR} fill={col} />
        {volBars}
      </Svg>
    );
  }

  /* K 线 */
  const bw = CW / norm.length;
  const candles = norm.map((a, i) => {
    const rise = a.c >= a.o;
    const c = rise ? up : down;
    const cx = i * bw + bw / 2;
    return (
      <React.Fragment key={i}>
        <Line x1={cx} x2={cx} y1={Y(a.h)} y2={Y(a.l)} stroke={c} strokeWidth={1} />
        <Rect
          x={i * bw + 1}
          width={bw - 2}
          y={Y(Math.max(a.o, a.c))}
          height={Math.max(1, Math.abs(Y(a.o) - Y(a.c)))}
          fill={rise ? '#fff' : c}
          stroke={c}
          strokeWidth={1}
        />
      </React.Fragment>
    );
  });

  /** MA5 / MA10 —— 原型 `[5,10].forEach((m,j)=>...)`，颜色 `#F5A623` / `#7B61FF` */
  const maLines = [5, 10].map((m, j) => {
    const p = norm
      .map((_, i) => {
        if (i < m - 1) return null;
        const v = norm.slice(i - m + 1, i + 1).reduce((a, b) => a + b.c, 0) / m;
        return `${i * bw + bw / 2},${Y(v)}`;
      })
      .filter(Boolean)
      .join(' ');
    return <Polyline key={m} points={p} fill="none" stroke={j ? '#7B61FF' : '#F5A623'} strokeWidth={1.2} />;
  });

  return (
    // 原型 L1799：`<svg viewBox="0 0 360 240" preserveAspectRatio="none">`
    <Svg width="100%" height={CH} viewBox={`0 0 ${CW} ${CH}`} preserveAspectRatio="none">
      {GRID_Y.map((gy) => (
        <Line key={gy} x1={0} x2={CW} y1={gy} y2={gy} stroke="#f0f0f0" strokeWidth={1} />
      ))}
      <SvgText x={2} y={CP + 10} fill="#999">
        {fx(mx, q.d)}
      </SvgText>
      <SvgText x={2} y={CH - 44} fill="#999">
        {fx(mn, q.d)}
      </SvgText>
      {candles}
      {maLines}
      {volBars}
    </Svg>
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
            后端暂未提供该标的五档盘口数据
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 个股「资金流向」区块 —— 对应原型 `stkFlowHtml(k)`（20261102.html L2439-2460）
 * ------------------------------------------------------------------ */

/**
 * ⚠️ **2026-11-12：确定性随机数 `rng()` 已彻底移除**。
 *
 * 之前用它伪造个股资金流向（分档流入/流出、近 5 日主力、主动买卖、买卖占比）。
 * ⇒ 现在全部改为后端真实数据 / 诚实空状态。
 */

/** 金额格式化：亿 / 万 */
function flowAmt(v: number): string {
  const a = Math.abs(v);
  return `${v < 0 ? '-' : ''}${a >= 1e8 ? `${(a / 1e8).toFixed(2)}亿` : `${(a / 1e4).toFixed(2)}万`}`;
}

const FLOW_PERIODS = ['今日', '5日', '20日'] as const;
type FlowPeriod = (typeof FLOW_PERIODS)[number];

/**
 * ⚠️ **2026-11-12：后端「资金流向」只有市场级，没有个股级**
 *
 * 后端实测（`GET /market/fund-flow?market=CN`）：
 *   `{ name:'A股', cur:'亿元', net:-35.88, inflow:1136.51, outflow:1172.4,
 *      extra:[{label:'北向资金',value:53.94},{label:'融资余额变动',value:22.82}],
 *      distribution:[{label:'超大单',value:-32.61},{label:'大单',value:31.42},
 *                    {label:'中单',value:-14.91},{label:'小单',value:20.81}],
 *      sectors:[{name:'半导体',value:44.34}] }`
 *
 * ⚠️ **该接口忽略 `code` 参数**（实测 `?market=CN&code=600519` 与不带 code 完全一致）
 * ⇒ **后端没有「个股资金流向」接口**。
 *
 * ⇒ 个股页的资金流向区块改为：
 *   - **主力净流入** → 来自 `GET /market/fund-flow/ranking?type=stock`
 *     （实测只返回 1 条：`300750 宁德时代 main:12.3`）
 *   - **分档分布（超大单/大单/中单/小单）** → 来自市场级 `distribution`，
 *     并**明确标注为「大盘分档」**，不冒充个股数据
 *   - **近 5 日主力净流入** → 后端**无历史序列** ⇒ 显示诚实空状态
 *   - **成交统计** → 来自真实 K 线 / 行情快照（成交量、成交额、换手率、均价）
 */

function StockFundFlow({ code, p }: { code: string; p: number }) {
  const { colors, fontScale, up, down } = useTheme();
  const [period, setPeriod] = useState<FlowPeriod>('今日');

  /**
   * ⚠️ **2026-11-12：全部改为后端真实数据**（不再有随机数伪造）。
   *
   * 之前这里用 `rng()` 随机数**伪造**了整套个股资金流向：
   *   - 分档流入 / 流出（超大单 / 大单 / 中单 / 小单）
   *   - 近 5 日主力净流入柱状图
   *   - 成交量 / 成交额 / 换手率 / 均价 / 主动买 / 主动卖
   *   - 买卖占比
   *
   * ⇒ 现在：
   *   - **大盘分档净额** ← `GET /market/fund-flow?market=`（`distribution`）
   *   - **本股主力净流入** ← `GET /market/fund-flow/ranking?type=stock`
   *   - **成交统计** ← 真实日 K（`/market/kline`）
   *   - 后端**没有**的（近 5 日序列 / 主动买卖 / 买卖占比 / 个股换手率）
   *     ⇒ 显示**诚实空状态**（`--` / 提示文案），不再编造数字。
   */
  const q = findQuote(code);
  const mkt = (q?.mkt ?? 'CN') as 'CN' | 'HK' | 'US';

  /** 市场级资金流向（大盘分档分布） */
  const [mktFlow, setMktFlow] = useState<ApiFundFlow | null>(null);
  /** 个股主力净流入（后端排行里若含本股才有值） */
  const [stockMain, setStockMain] = useState<number | null>(null);
  /** 真实日 K 最后一根（成交统计用） */
  const [lastBar, setLastBar] = useState<{ v: number; c: number } | null>(null);

  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market.fetchFundFlow(mkt).then(
      (r) => {
        if (alive) setMktFlow(r ?? null);
      },
      () => {},
    );
    api.market.fetchFundFlowRanking(mkt, 'stock').then(
      (list) => {
        if (!alive) return;
        const hit = (list ?? []).find((r) => r.code === code);
        setStockMain(hit ? hit.main : null);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [code, mkt]);

  /** 真实日 K（成交统计：成交量 / 成交额 / 均价） */
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market
      .fetchKline(code, 'day', 2)
      .then((r) => {
        if (!alive) return;
        const list = r?.list ?? [];
        const last = list[list.length - 1];
        if (!last) return;
        setLastBar({ v: Number(last.v) || 0, c: Number(last.c) || 0 });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [code]);

  /**
   * 分档数据 —— **大盘分档净额**（后端 `distribution`）。
   *
   * ⚠️ 后端 `distribution` 只有**净额**（没有分档流入 / 流出拆分）
   * ⇒ 这里只渲染「净额」一列，**不编造**流入 / 流出数值。
   */
  const tier = useMemo(
    () => (mktFlow?.distribution ?? []).map((d) => ({ n: d.label, net: d.value })),
    [mktFlow],
  );

  /** 大盘主力净流入（后端 `net`） */
  const mktNet = mktFlow?.net ?? null;
  /** 本股主力净流入（后端排行命中才有值） */
  const main = stockMain;
  /** 币种单位（后端 `cur`：亿元 / 亿港元 / 亿美元） */
  const flowCur = mktFlow?.cur ?? '';
  /** 大盘主力流入 / 流出 */
  const mktIn = mktFlow?.inflow ?? null;
  const mktOut = mktFlow?.outflow ?? null;

  /** 有无任何后端资金流数据 */
  const hasFlow = tier.length > 0 || main !== null || mktNet !== null;

  /** 成交统计 —— 真实数据（缺失项为 `null` ⇒ 显示 `--`） */
  const trade = useMemo(() => {
    const vol = lastBar?.v ?? 0;
    const close = lastBar?.c ?? p;
    return {
      vol,
      /** 成交额 ≈ 成交量 × 收盘价（后端无独立成交额字段） */
      amt: vol > 0 ? vol * close : 0,
      avg: close,
      /** 换手率 —— 后端行情快照未提供个股换手率 */
      turnover: null as number | null,
      /** 主动买入 / 主动卖出 —— 后端无该接口 */
      ins: null as number | null,
      outs: null as number | null,
    };
  }, [lastBar, p]);

  const mainColor = (main ?? mktNet ?? 0) >= 0 ? up : down;

  return (
    <View style={[st.blk, { backgroundColor: colors.card }]}>
      {/* `.sec-h` 资金流向 + `.segs` 周期切换 */}
      <View style={st.sfHead}>
        <SecTitle title="资金流向" fontScale={fontScale} />
        {/* `.segs` 周期切换 —— 原型 L687 容器底色：浅色 `#F1F3F7` / 暗色 `#18223A`（L727） */}
        <View
          style={[
            st.sfSegs,
            { backgroundColor: colors.isDark ? '#18223A' : 'rgba(241,243,247,0.9)' },
          ]}
        >
          {FLOW_PERIODS.map((t) => {
            const active = period === t;
            return (
              <ScalePressable
                key={t}
                onPress={() => setPeriod(t)}
                scale={0.94}
                duration={120}
                /**
                 * 原型 `20261102.html` L687-689：
                 *   `.segs{display:flex;background:#F1F3F7;border-radius:8px;padding:2px;flex:none}`
                 *   `.segs span{padding:4px 10px;font-size:12px;border-radius:6px;color:#677085}`
                 *   `.segs span.on{background:#fff;color:var(--ink);box-shadow:var(--sh1);font-weight:600}`
                 * ⇒ **容器**才有底色，**未选中项透明**；选中项是**白底 + ink 文字 + 阴影**。
                 * 暗色（L727/728）：容器 `#18223A`，选中项 `background:var(--card);color:var(--t1)`。
                 */
                style={[
                  st.sfSegItem,
                  {
                    backgroundColor: active ? colors.card : 'transparent',
                    /**
                     * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` + `elevation`
                     *    在 Android 上会渲染成系统黑色阴影（用户实测反馈）。
                     */
                    boxShadow: active ? cardShadowCss(colors.isDark) : 'none',
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? (colors.isDark ? colors.t1 : colors.ink) : '#677085',
                    fontSize: 12 * fontScale,
                    fontWeight: active ? '600' : '400',
                  }}
                >
                  {t}
                </Text>
              </ScalePressable>
            );
          })}
        </View>
      </View>

      {/* ⚠️ 2026-11-12：后端只支持「今日」⇒ 非今日显示诚实提示 */}
      {period !== '今日' ? (
        <View style={st.sfEmpty}>
          <Text style={{ color: '#98A1B2', fontSize: 12.5 * fontScale, textAlign: 'center' }}>
            后端暂未提供 {period} 周期资金流向数据
          </Text>
        </View>
      ) : !hasFlow ? (
        <View style={st.sfEmpty}>
          <Text style={{ color: '#98A1B2', fontSize: 12.5 * fontScale, textAlign: 'center' }}>
            暂无资金流向数据
          </Text>
        </View>
      ) : (
        <>
          {/* `.sf-top` 主力净流入 */}
          <View style={st.sfTop}>
            <View style={st.sfMainBox}>
              <Text style={{ color: '#98A1B2', fontSize: 11 * fontScale }}>
                {main !== null ? '本股主力净流入' : '大盘主力净流入'}
              </Text>
              <Text style={[st.sfMainValue, { color: mainColor, fontSize: 22 * fontScale }]}>
                {main !== null
                  ? `${main >= 0 ? '+' : ''}${main.toFixed(2)}${flowCur}`
                  : mktNet !== null
                    ? `${mktNet >= 0 ? '+' : ''}${mktNet.toFixed(2)}${flowCur}`
                    : '--'}
              </Text>
              {main === null && mktNet !== null ? (
                <Text style={{ color: '#A3ABBA', fontSize: 10.5 * fontScale, marginTop: 2 }}>
                  后端未提供本股资金流向
                </Text>
              ) : null}
            </View>
            {mktIn !== null && mktOut !== null ? (
              <View style={st.sfLg}>
                {[
                  { c: up, label: '大盘主力流入', v: mktIn },
                  { c: down, label: '大盘主力流出', v: mktOut },
                ].map((it) => (
                  <View key={it.label} style={st.sfLgRow}>
                    <View style={[st.sfLgDot, { backgroundColor: it.c }]} />
                    <Text style={{ color: '#677085', fontSize: 12 * fontScale }}>{it.label}</Text>
                    <Text style={[st.sfLgValue, { color: colors.ink, fontSize: 12 * fontScale }]}>
                      {`${it.v.toFixed(2)}${flowCur}`}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          {/* `.sf-sub` 大盘分档净额 —— ⚠️ 明确标注为「大盘」，不冒充个股数据 */}
          <Text style={[st.sfSub, { color: '#98A1B2', fontSize: 12 * fontScale }]}>
            {`大盘分档净额（${flowCur}）`}
          </Text>
          <View style={st.sfTable}>
            <View style={[st.sfRow, st.sfCellHdRow]}>
              {['类型', '净额'].map((t, i) => (
                <Text
                  key={i}
                  style={[st.sfCell, st.sfCellHd, i === 0 ? st.sfCellType : st.sfCellRight]}
                >
                  {t}
                </Text>
              ))}
            </View>
            {tier.map((t) => (
              <View key={t.n} style={st.sfRow}>
                <Text style={[st.sfCell, st.sfCellType, { color: colors.t1 }]}>{t.n}</Text>
                <Text
                  style={[
                    st.sfCell,
                    st.sfCellRight,
                    { color: t.net >= 0 ? up : down, fontWeight: '600' },
                  ]}
                >
                  {`${t.net >= 0 ? '+' : ''}${t.net.toFixed(2)}`}
                </Text>
              </View>
            ))}
            {mktNet !== null ? (
              <View style={[st.sfRow, st.sfSumRow]}>
                <Text style={[st.sfCell, st.sfCellType, { fontWeight: '600', color: colors.t1 }]}>
                  大盘合计
                </Text>
                <Text
                  style={[
                    st.sfCell,
                    st.sfCellRight,
                    { color: mktNet >= 0 ? up : down, fontWeight: '600' },
                  ]}
                >
                  {`${mktNet >= 0 ? '+' : ''}${mktNet.toFixed(2)}`}
                </Text>
              </View>
            ) : null}
          </View>

          {/* `.sec-h` 成交统计 + `.sf-st` */}
          <View style={st.sfSubHead}>
            <SecTitle title="成交统计" fontScale={fontScale} />
            <Text style={{ color: '#98A1B2', fontSize: 11 * fontScale }}>{period}</Text>
          </View>
          <View style={st.sfSt}>
            {[
              { l: '成交量', v: trade.vol ? fmtVolume(trade.vol) : '--' },
              { l: '成交额', v: trade.amt ? fmtCompact(trade.amt) : '--' },
              {
                l: '换手率',
                v: trade.turnover !== null ? `${trade.turnover.toFixed(2)}%` : '--',
              },
              { l: '均价', v: trade.avg ? fx(trade.avg, 2) : '--' },
              { l: '主动买入', v: trade.ins !== null ? flowAmt(trade.ins) : '--' },
              { l: '主动卖出', v: trade.outs !== null ? flowAmt(trade.outs) : '--' },
            ].map((it) => (
              <View key={it.l} style={st.sfStItem}>
                <Text style={{ color: '#98A1B2', fontSize: 11 * fontScale }}>{it.l}</Text>
                <Text
                  style={{
                    color: colors.t1,
                    fontSize: 14 * fontScale,
                    fontWeight: '600',
                    marginTop: 2,
                  }}
                >
                  {it.v}
                </Text>
              </View>
            ))}
          </View>

          {/* `.fnote` 说明 */}
          <Text
            style={[
              st.sfNote,
              { backgroundColor: colors.tint, color: colors.ink, fontSize: 11.5 * fontScale },
            ]}
          >
            成交单量口径：超大单 ≥ 100 万、大单 20~100 万、中单 4~20 万、小单 &lt; 4 万
          </Text>
        </>
      )}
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
  const clock = useMarketClock();

  const watchlist = useAppStore((s) => s.watchlist);
  /**
   * ⚠️ **后端接入** —— 加自选同步后端（`POST /user/watchlist` / `DELETE /user/watchlist/{code}`）。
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
  const [limitUp, setLimitUp] = useState<api.auction.LimitUpCheck | null>(null);
  useEffect(() => {
    if (isAuditMode()) return;
    if (q?.idx) return;
    if (q?.mkt !== 'CN') return;
    let alive = true;
    api.auction
      .fetchLimitUpCheck(code, 'CN')
      .then((r) => {
        if (alive) setLimitUp(r);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [code, q?.idx, q?.mkt]);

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
    if (!q?.idx) return;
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
  }, [code, q?.idx]);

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

  if (!q) {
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
  const pv = q.prev;
  const kv = [
    {
      /** ⚠️ 2026-11-12：今开/最高/最低一律取后端真实日 K；没有则 `--`（不再用 `prev*1.002` 编造） */
      label: '今开',
      value: todayBar?.o ? fx(todayBar.o, q.d) : '--',
      tone: 'flat' as const,
    },
    {
      label: '最高',
      value: todayBar?.h ? fx(todayBar.h, q.d) : '--',
      tone: 'up' as const,
    },
    {
      label: '成交量',
      value: q.idx ? '--' : fmtVol(todayBar?.v ?? 0),
      tone: 'flat' as const,
    },
    { label: '昨收', value: pv ? fx(pv, q.d) : '--', tone: 'flat' as const },
    {
      label: '最低',
      value: todayBar?.l ? fx(todayBar.l, q.d) : '--',
      tone: 'down' as const,
    },
    {
      /** ⚠️ 2026-11-12：后端不提供市值 ⇒ 显示 `--`（不再用 `p*3.1` 编造） */
      label: '市值',
      value: q.idx ? '--' : q.mktCap || (q.marketCap ? fmtVol(q.marketCap) : '--'),
      tone: 'flat' as const,
    },
  ];

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar
          title={q.name}
          subtitle={`${q.code} · ${q.mkt === 'CN' ? 'A股' : q.mkt === 'HK' ? '港股' : '美股'}`}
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
      >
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
              {fxOrDash(live.p, q.d)}
            </Animated.Text>
            <Text style={[st.dtChange, { color: c, fontSize: 14 * fontScale, fontWeight: '600' }]}>
              {live.p > 0 ? (
                <>
                  {sign(change)}
                  {fx(change, q.d)}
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
           */}
          <Text style={[st.dtSt, { color: colors.t3, fontSize: 12 * fontScale }]}>
            {marketStatusText(q.mkt === 'US' ? 'US' : q.mkt === 'HK' ? 'HK' : 'CN', clock)}
          </Text>

          {/**
           * ⚠️ **后端接入** —— 涨停 / 跌停状态（`GET /trade/limit-up/check`）。
           *
           * 后端实测返回 `tip` 文案 + `limitUpPrice` / `limitDownPrice`。
           * 仅 A 股个股显示（涨跌停制度为 A 股特有）。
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
                {limitUp.tip ||
                  (limitUp.isLimitUp ? '涨停' : '跌停') +
                    ` · ${limitUp.isLimitUp ? limitUp.limitUpPrice : limitUp.limitDownPrice}`}
              </Text>
            </View>
          ) : null}

          {/*
           * `.dt-kv` —— 原型 `20261102.html` L274：
           *   `.dt-kv{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 12px;margin-top:12px;font-size:13px}`
           * ⚠️ 但 L1087 有窄屏覆盖：
           *   `@media (max-width:480px){ .dt-kv{grid-template-columns:repeat(2,minmax(0,1fr))} }`
           * 390px 宽 ⇒ **2 列 × 3 行**（原型实测 computed `cols: 173px 173px`，gap `8px 12px`）。
           * 行序（原型 grid 按行填充）：今开/最高 → 成交量/昨收 → 最低/市值。
           */}
          <View style={st.dtKv}>
            {[0, 1, 2].map((row) => (
              <View key={row} style={st.dtKvRow}>
                {kv.slice(row * 2, row * 2 + 2).map((it) => (
                  <View key={it.label} style={st.dtKvItem}>
                    <Text style={[st.dtKvLabel, { color: colors.t3, fontSize: 12 * fontScale }]}>{it.label}</Text>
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
              </View>
            ))}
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
          </View>
          <View style={st.chartWrap}>
            <DetailChart code={code} period={period} />
          </View>
        </View>

        {/* ---------- `.ob` 五档盘口（仅个股） ---------- */}
        {!q.idx ? <OrderBook code={code} /> : null}

        {/*
         * ⚠️ 原型 `20261102.html` `openDetail()` L1812：
         *   `${x.idx ? consHtml(k) : stkFlowHtml(k)}`
         * ⇒ **个股详情页底部是「资金流向」区块（不是新闻）**；新闻区块已删除。
         */}
        {!q.idx ? <StockFundFlow code={code} p={live.p} /> : null}

        {/* ---------- `.blk#consBox` 成分股（仅指数） ---------- */}
        {q.idx && allConstituents.length > 0 ? (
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
             * ⚠️ **后端接入** —— 加自选同步后端。
             * 后端失败会回滚本地并由 `useWatchToggle` 统一处理。
             */
            const now = await toggleWatch(code);
            showToast(now ? '已加入自选' : '已移出自选');
          }}
          scale={0.96}
          duration={120}
          style={[st.bFav, q.idx && st.bFavIdx]}
        >
          <Text style={[st.bFavText, { color: '#333333', fontSize: 14.5 * fontScale }]}>
            {watched ? '★ 已自选' : '☆ 加自选'}
          </Text>
        </ScalePressable>

        {!q.idx ? (
          <>
            <ScalePressable
              onPress={() =>
                guardAccount(() =>
                  guardTradePerm(q.mkt, () => navigation.navigate('Trade', { code, side: 'buy' })),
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
                  guardTradePerm(q.mkt, () => navigation.navigate('Trade', { code, side: 'sell' })),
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

  /* `.sf-*` 资金流向区块 —— 20261102.html L992-1016 */
  sfHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
  },
  /**
   * 原型 L687 `.segs{background:#F1F3F7}` / L727 暗色 `#app[data-theme=dark] .segs{background:#18223A}`
   */
  sfSegs: {
    flexDirection: 'row',
    borderRadius: 8,
    padding: 2,
    backgroundColor: 'rgba(241,243,247,0.9)',
  },
  sfSegItem: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  /** 原型 L992 `.sf-top{display:flex;align-items:center;gap:18px;padding:6px 16px 4px}` */
  sfTop: { flexDirection: 'row', alignItems: 'center', gap: 18, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 4 },
  sfPie: { width: 118, height: 118, borderRadius: 59, alignItems: 'center', justifyContent: 'center' },
  /**
   * ⚠️ 饼图 SVG 必须绝对定位 —— 否则会被 column flex 压缩（实测被压成 118×42）。
   */
  sfPieSvg: { position: 'absolute', top: 0, left: 0 },
  sfPieInner: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** 原型 L995 `.sf-pie small{font-size:10px;color:#98A1B2;font-weight:400;margin-bottom:2px}` */
  sfPieLabel: { fontWeight: '400', marginBottom: 2, textAlign: 'center' },
  /** 原型 L994 `.sf-pie>div{font-size:13px;font-weight:700;text-align:center}` */
  sfPieValue: { fontWeight: '700', textAlign: 'center' },
  sfLg: { flex: 1, gap: 8 },
  sfLgRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sfLgDot: { width: 8, height: 8, borderRadius: 2 },
  /** 原型 L997 `.sf-lg b{margin-left:auto}` → 数值右对齐 */
  sfLgValue: { marginLeft: 'auto', fontWeight: '600' },
  /** ⚠️ 2026-11-12：主力净流入数值块（后端真实数据） */
  sfMainBox: { flex: 1, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 4 },
  sfMainValue: { fontWeight: '700', marginTop: 4 },
  /** ⚠️ 2026-11-12：诚实空状态容器 */
  sfEmpty: { paddingVertical: 28, paddingHorizontal: 16, alignItems: 'center' },
  chartEmpty: {
    height: CH,
    marginHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chartEmptyText: { fontSize: 13 },
  obEmptyWrap: { paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center' },
  obEmptyText: { fontSize: 12 },
  /** 原型 L998 `.sf-sub{padding:14px 16px 4px;font-size:12px;color:#98A1B2}` */
  sfSub: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  sfBars: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, height: 120 },
  sfBarCol: { flex: 1, alignItems: 'center' },
  sfBarTrack: {
    flex: 1,
    width: 14,
    position: 'relative',
  },
  /** 原型 L1003 `.sf-bars span:before{left:-10px;right:-10px;top:50%;height:1px;background:rgba(120,135,165,.2)}` */
  sfBarAxis: {
    position: 'absolute',
    left: -10,
    right: -10,
    top: '50%',
    height: 1,
    backgroundColor: 'rgba(120,135,165,0.2)',
  },
  sfBarFill: { position: 'absolute', left: 0, width: 14, borderRadius: 3 },
  /**
   * 原型 `sfInner()` L2456 / L2458：
   *   `<div class="sec-h" style="padding-top:18px"><b>流入和流出</b><small>单位：${cur}</small></div>`
   *   `<div class="sec-h" style="padding-top:18px"><b>成交统计</b><small>${SF.t}</small></div>`
   * ⇒ padding `18px 14px 8px`（`.sec-h` 默认 L481 `padding:12px 14px 8px`，此处仅覆盖 padding-top）。
   */
  sfSubHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 18,
    paddingBottom: 8,
  },
  sfSecTitle: { fontWeight: '600' },
  sfTable: { paddingHorizontal: 16 },
  /**
   * 原型 L1009 `.sf-r{grid-template-columns:.8fr 1fr 1.2fr 1fr 1fr;gap:6px;padding:9px 0;font-size:12.5px}`
   * ⇒ 5 列宽度比 0.8 : 1 : 1.2 : 1 : 1（实测 computed：53.1 / 66.4 / 79.7 / 66.4 / 66.4）
   */
  sfRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: 'rgba(120,135,165,0.08)',
  },
  /** 原型 L1011 `.sf-hd{border-top:0}` */
  sfCellHdRow: { borderTopWidth: 0 },
  sfCell: { fontSize: 12.5 },
  /** `.8fr` 列 */
  sfCellType: { flex: 0.8 },
  sfCellHd: { fontSize: 11, color: '#98A1B2' },
  sfCellRight: { textAlign: 'right', flex: 1 },
  /** `1.2fr` 列（表头占位） */
  sfCellBb: { flex: 1.2 },
  /** `1.2fr` 列 */
  sfBb: { flex: 1.2, flexDirection: 'row', height: 6, justifyContent: 'center' },
  /** 原型 L1012 `.sf-bb i.u{margin-left:auto;border-radius:3px 0 0 3px}` */
  sfBbUp: { height: 6, backgroundColor: '#F4511E', borderTopLeftRadius: 3, borderBottomLeftRadius: 3, marginLeft: 'auto' },
  /** 原型 L1012 `.sf-bb i.d{border-radius:0 3px 3px 0}` */
  sfBbDown: { height: 6, backgroundColor: '#0B7A4B', borderTopRightRadius: 3, borderBottomRightRadius: 3 },
  sfSumRow: {},
  /**
   * 原型 L1013 `.sf-st{display:grid;grid-template-columns:repeat(3,1fr);gap:12px 8px;padding:4px 16px}`
   *
   * ⚠️ 上下内边距都是 **4px**（原型实测 `padding: 4px 16px`，区块高 104px）。
   *    漏掉 `paddingBottom:4` 会让区块只有 92px（少 12px），
   *    进而整个「资金流向」区块比原型矮 14px（104 vs 92 + 2px 边框）。
   */
  sfSt: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 4,
    rowGap: 12,
    columnGap: 8,
  },
  sfStRow: { flexDirection: 'row', columnGap: 8 },
  /**
   * 原型 `.sf-st` 的**每个格子**实测高 **42px**（`gridTemplateRows: "42px 42px"`），
   * 构成：small(16, display:block) + margin-bottom(2) + 基线留白(3) + b(20) + 尾部(1)。
   *
   * ⚠️ RN 的 flex 布局不会产生「基线留白」，直接堆叠只有 38px，
   *    会让「成交统计」区块比原型矮 8px（96 vs 104）。
   *    这里显式给 `minHeight: 42` 还原原型的格子高度。
   */
  sfStItem: { flex: 1, minWidth: 0, minHeight: 42 },
  sfRatio: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  sfRatioTrack: {
    flex: 1,
    flexDirection: 'row',
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    gap: 2,
  },
  /**
   * 原型 L647 `.fnote{margin:10px 12px 0;padding:8px 12px;border-radius:10px;background:var(--tint);…}`
   * 但 `sfInner()` 内联覆盖为 `style="margin:12px 14px 14px"`（L2460）
   */
  sfNote: {
    marginHorizontal: 14,
    marginTop: 12,
    marginBottom: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(241,243,247,0.9)',
    lineHeight: 17.25,
  },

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
