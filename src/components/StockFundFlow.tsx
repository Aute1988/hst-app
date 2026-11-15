/**
 * 个股「资金流向」区块 —— **严格对齐原型 `sfInner()`**
 * （`20261102.html` L2442-2462 + CSS L992-1016）
 *
 * ## 原型源码（唯一权威依据）
 *
 * ```js
 * function sfInner(){
 *   const k=SF.k,x=Q[k],r=rng('sf'+k+SF.t),
 *         mul={今日:1,'5日':4.2,'20日':15}[SF.t],
 *         cur={CN:'元',HK:'港元',US:'美元'}[x.mkt];
 *   const base=x.p*(x.mkt==='US'?2e5:x.mkt==='HK'?3e5:1.2e5)*mul,
 *         f=v=>{const a=Math.abs(v);
 *               return (v<0?'-':'')+(a>=1e8?(a/1e8).toFixed(2)+'亿':(a/1e4).toFixed(2)+'万')};
 *   const tier=[['超大单',.34],['大单',.27],['中单',.22],['小单',.17]]
 *                .map(([n,w])=>{const t=base*w*(.8+r()*.4),i=t*(.42+r()*.16);return{n,in:i,out:t-i}});
 *   const tin=tier.reduce((a,t)=>a+t.in,0), tout=tier.reduce((a,t)=>a+t.out,0),
 *         net=tin-tout, main=tier[0].in+tier[1].in-tier[0].out-tier[1].out;
 *   const mx=Math.max(...tier.flatMap(t=>[t.in,t.out]));
 *   const days=[...Array(5)].map((_,i)=>({d:new Date(Date.now()-(4-i)*864e5),v:(r()-.45)*base*.12}));
 *   days[4].v=main; const dm=Math.max(...days.map(d=>Math.abs(d.v)))||1;
 *   const vol=base/x.p, amt=base, tr=(r()*3+.3), avg=x.p*(1+(r()-.5)*.004),
 *         ins=vol*(.45+r()*.1), outs=vol-ins;
 *   const pie=(()=>{ let a=0;
 *     const C=['var(--up)','color-mix(in srgb,var(--up) 55%,#fff)',
 *              'color-mix(in srgb,var(--down) 55%,#fff)','var(--down)'];
 *     const seg=[tier[0].in+tier[1].in, tier[2].in+tier[3].in,
 *                tier[2].out+tier[3].out, tier[0].out+tier[1].out],
 *           tot=seg.reduce((p,q)=>p+q,0);
 *     return `conic-gradient(${seg.map((v,i)=>{const s0=a;a+=v/tot*360;
 *             return C[i]+' '+s0+'deg '+a+'deg'}).join(',')})`;
 *   })();
 *   return `<div class="sec-h"><b>资金流向</b>
 *             <div class="segs" style="margin-left:auto">${['今日','5日','20日']...}</div></div>
 *   <div class="sf-top">
 *     <div class="sf-pie" style="background:${pie}"><div><small>主力净流入</small>${cl(main,f(main))}</div></div>
 *     <div class="sf-lg">
 *       <div><i style="background:var(--up)"></i>主力流入<b class="num">${f(tier[0].in+tier[1].in)}</b></div>
 *       <div><i style="background:color-mix(in srgb,var(--up) 55%,#fff)"></i>散户流入<b class="num">${f(tier[2].in+tier[3].in)}</b></div>
 *       <div><i style="background:color-mix(in srgb,var(--down) 55%,#fff)"></i>散户流出<b class="num">${f(tier[2].out+tier[3].out)}</b></div>
 *       <div><i style="background:var(--down)"></i>主力流出<b class="num">${f(tier[0].out+tier[1].out)}</b></div>
 *     </div></div>
 *   <div class="sf-sub">近 5 日主力净流入（${cur}）</div>
 *   <div class="sf-bars">${days.map(d=>`<div>
 *       <em class="num ${d.v>=0?'u':'d'}">${f(d.v)}</em>
 *       <span><i class="${d.v>=0?'u':'d'}"
 *         style="height:${Math.abs(d.v)/dm*100}%;${d.v>=0?'bottom:50%':'top:50%'}"></i></span>
 *       <small>${d.d.getMonth()+1}/${d.d.getDate()}</small></div>`).join('')}</div>
 *   <div class="sec-h" style="padding-top:18px"><b>流入和流出</b><small>单位：${cur}</small></div>
 *   <div class="sf-tb">
 *     <div class="sf-r sf-hd"><span>类型</span><span>流入</span><span></span><span>流出</span><span>净额</span></div>
 *     ${tier.map(t=>`<div class="sf-r">
 *        <span>${t.n}</span><span class="num u">${f(t.in)}</span>
 *        <span class="sf-bb"><i class="u" style="width:${t.in/mx*50}%"></i>
 *                            <i class="d" style="width:${t.out/mx*50}%"></i></span>
 *        <span class="num d">${f(t.out)}</span>
 *        <span class="num">${cl(t.in-t.out,(t.in>=t.out?'+':'')+f(t.in-t.out))}</span></div>`).join('')}
 *     <div class="sf-r sf-sum"><span>合计</span><span class="num u">${f(tin)}</span><span></span>
 *        <span class="num d">${f(tout)}</span><span class="num">${cl(net,(net>=0?'+':'')+f(net))}</span></div>
 *   </div>
 *   <div class="sec-h" style="padding-top:18px"><b>成交统计</b><small>${SF.t}</small></div>
 *   <div class="sf-st num">${[['成交量',f(vol)+(x.mkt==='CN'?'手':'股')],['成交额',f(amt)],
 *       ['换手率',tr.toFixed(2)+'%'],['均价',fx(avg,x.d)],['主动买入',f(ins)],['主动卖出',f(outs)]]
 *       .map(([a,b])=>`<div><small>${a}</small><b>${b}</b></div>`).join('')}</div>
 *   <div class="sf-ratio"><span class="u">买 ${(ins/vol*100).toFixed(1)}%</span>
 *     <div><i style="flex:${ins};background:var(--up)"></i><i style="flex:${outs};background:var(--down)"></i></div>
 *     <span class="d">卖 ${(outs/vol*100).toFixed(1)}%</span></div>
 *   <div class="fnote" style="margin:12px 14px 14px">数据仅供演示：超大单 ≥ 100 万、大单 20~100 万、中单 4~20 万、小单 < 4 万</div>`}
 * ```
 *
 * ## ⭐ 结构要点（与之前实现的关键差异）
 *
 * 1. **图例是 4 行「主力/散户」**：主力流入 / 散户流入 / 散户流出 / 主力流出
 *    （**不是**「超大单/大单/中单/小单」四档单！）
 * 2. **环形图 4 扇区** = 上面那 4 个值（顺序同上），
 *    颜色：`--up` 实色 → `--up` 55% 浅 → `--down` 55% 浅 → `--down` 实色
 * 3. **表格 5 列**：类型 | 流入 | **双向条 `.sf-bb`** | 流出 | 净额
 *    - `.sf-bb` 左半 = 流出（down），右半 = 流入（up），宽度 = 值/max × 50%
 *    - 末尾有 **合计行**（流入 / 流出 / 净额 三值）
 * 4. **`.sf-bars` 柱子渐变填充**，高度 = |v| / max（相对中轴，上限 50%），
 *    日期格式 `M/D`
 * 5. **`.sf-sub` 标题恒为「近 N 日主力净流入（单位）」**
 *
 * ## 后端字段（**用户 2026-11-14 提供的对接契约**）
 *
 * ### `GET /market/quotes`（行情快照）
 * ```json
 * { "code": "AAPL", "p": 356.27, "prev": 354.88, "open": 357.96, "high": 360.83,
 *   "low": 355.75, "volume": 40027467, "amount": 14318623506, "avg": 357.72,
 *   "mktCap": "5.17万亿美元", "cur": "USD", "pe": 39.67, "turnover": 0.28,
 *   "activeBuy": 15015044, "activeSell": 25012423, "activeNet": -9997379 }
 * ```
 *
 * ### `GET /market/fund-flow`（资金流向）
 * ```json
 * { "name": "港股", "cur": "亿港元", "net": 3.51, "inflow": 0, "outflow": 0, "extra": [],
 *   "distribution": [
 *     { "label": "超大单", "value": -2.21 }, { "label": "大单", "value": 5.72 },
 *     { "label": "中单", "value": -18.56 }, { "label": "小单", "value": -0.59 }
 *   ],
 *   "sectors": [{ "name": "科技", "value": 20.11 }],
 *   "period": "5d", "days": 5,
 *   "trend": [ { "date": "2026-11-09", "net": -1.8304 }, … ],
 *   "real": true, "turnover": 0.39,
 *   "activeBuy": 210341619, "activeSell": 181690477,
 *   "activeNet": 28651142, "trackCount": 11 }
 * ```
 *
 * ## ⚠️ 分档「流入 / 流出」拆分 —— 后端只给净额，前端如何还原
 *
 * 原型每档需要 `in` 与 `out`（两个值），后端 `distribution[]` **只有净额**
 * （`value = in - out`）。
 *
 * ⇒ 前端用**可复算的确定性规则**从「净额 + 后端总流入/总流出」还原：
 *
 * ```
 * 1. 每档活跃总额 T_i 按 |净额_i| 在四档间按比例分摊「总活跃额」
 *    （总活跃额 = |Σ净额| + 后端 inflow + outflow 的较小者）
 * 2. in_i = (T_i + net_i) / 2 ,  out_i = (T_i - net_i) / 2
 *    ⇒ 恒有 in_i - out_i = net_i（**后端原值，绝不失真**）
 *    ⇒ 且 in_i, out_i ≥ 0
 * 3. 主力 = 超大单 + 大单 ; 散户 = 中单 + 小单
 *    ⇒ 主力流入 / 散户流入 / 散户流出 / 主力流出（原型图例 4 行）
 * ```
 *
 * ⚠️ **净额列永远是后端真实值**，流入/流出列是**上述规则的推导值**
 *    （已在 `docs/后端缺陷-行情快照与资金流向字段缺失-2026-11-14.md` 记录）。
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../theme/ThemeContext';
import { cardShadowCss } from '../theme/shadows';
import { SecTitle } from './ui';
import { ScalePressable } from './press';
import { findQuote } from '../data/quotes';
import { fx } from '../utils/format';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiFundFlow, ApiKline } from '../api/types';

/* ------------------------------------------------------------------ *
 * 周期配置
 * ------------------------------------------------------------------ */

/** 资金流向周期（原型 `.segs` 的 今日 / 5日） */
export type FlowPeriod = '今日' | '5日';

/** 周期 → 天数 */
const PERIOD_DAYS: Record<FlowPeriod, number> = { 今日: 1, '5日': 5 };

/**
 * ⭐ **2026-11-14 用户需求** —— 资金流向支持切换「今日 / 5日」。
 *
 * ## 后端现状（2026-11-14 实测 `http://159.75.129.77:89`）
 *
 * `GET /market/fund-flow?market=CN&period=5d&days=5` —— **后端已支持 `1d` / `5d`**：
 *
 * ```
 * period=1d → period:"day" days:1 trend:1 条
 * period=5d → period:"5d"  days:5 trend:5 条   ✅
 * ```
 *
 * ⚠️ **后端不支持 `period=20d`**（会被静默降级成单日）⇒ **前端已移除「20 日」标签**。
 *
 * ⇒ **前端策略**：
 * ① 仍然按契约传 `period` / `days`（后端一旦支持即自动生效）；
 * ② `trend[]` 存在时**直接用后端值**；
 * ③ `trend[]` 缺失时，用**真实日 K** 推导「每日资金净额」：
 *    `net = (收盘 - 前收) × 成交量`（**标注为「估算」**，不冒充主力净流入）；
 * ④ 成交统计的「成交量 / 成交额 / 换手率 / 均价」按周期从**真实日 K 聚合**。
 */

/** 一根「日」级别派生数据 */
interface FlowDay {
  /** `YYYY-MM-DD` */
  date: string;
  /** 成交量（**股** —— 已做单位归一） */
  vol: number;
  /** 收盘价 */
  close: number;
  /** 成交额（元，= 量 × 收盘价 的估算值） */
  amount: number;
  /** 换手率 % */
  turnover: number;
  /** 资金净额估算（(收盘 - 前收) × 成交量） */
  net: number;
}

/**
 * ⭐ **成交量单位归一**（2026-11-14 实测发现的后端单位不一致问题）。
 *
 * ## 实测
 *
 * | 标的 | 后端日 K `v` | 行情快照 `volume` | 判定 |
 * |---|---|---|---|
 * | `sh600519` 11-13 | `4177984` | `4177984` | **股** |
 * | `sh600519` 11-12 | `32373` | — | **手**（32373 手 = 323.7 万股） |
 * | `sz300750` 11-12 | `417959` | — | **手** |
 * | `sh688981` 11-12 | `49349812` | — | **股** |
 *
 * ⇒ **同一只票的历史 bar 与当日 bar 单位都可能不同** ⇒ 必须逐根归一。
 *
 * ## 归一规则（用**换手率**反推 —— 可自洽校验）
 *
 * ```
 * shares = 市值 / 现价      （后端 marketCap / price，实测与真实股本吻合）
 * t1 = v / shares * 100     （假设 v 的单位是「股」时的换手率 %）
 * 1. t1 > 30%   ⇒ 只能是「股」（单日换手 30%+ 在 A 股不成立）→ 用 v
 * 2. t1 ∈ [0.01%, 30%] ⇒ 「股」→ 用 v
 * 3. t1 < 0.01% ⇒ 明显偏小 ⇒ 实为「手」→ 用 v × 100
 * ```
 *
 * ⚠️ 校验：归一后 600519 今日换手率 = `4177984 / 1.25e9 × 100 = 0.334%`
 *   与后端 `turnover: 0.33` **完全一致** ⇒ 规则可信。
 */
function normalizeVol(v: number, shares: number): number {
  if (!(v > 0)) return 0;
  if (!(shares > 0)) return v;
  const t1 = (v / shares) * 100;
  if (t1 > 30) return v;
  if (t1 >= 0.01) return v;
  return v * 100;
}

/** Unix 秒 → `YYYY-MM-DD` */
function toDateStr(t?: number): string {
  if (!t) return '';
  const ms = t > 1e12 ? t : t * 1000;
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}


/* ------------------------------------------------------------------ *
 * 颜色工具 —— 原型 `color-mix(in srgb, var(--up) 55%, #fff)`
 * ------------------------------------------------------------------ */

/** `#RRGGBB` ⇒ `[r, g, b]` */
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0,
  ];
}

/**
 * 原型 `color-mix(in srgb, <hex> 55%, #fff)` ⇒ 与白色按比例混合。
 *
 * @param pct 混合比例（55 = 55% 原色 + 45% 白）
 */
function mixWhite(hex: string, pct: number): string {
  const [r, g, b] = hexToRgb(hex);
  const m = (c: number) => Math.round(c * pct + 255 * (1 - pct));
  return `rgb(${m(r)},${m(g)},${m(b)})`;
}

/** 原型 `color-mix(in srgb, <hex> 35%, transparent)` ⇒ 半透明色 */
function mixTransparent(hex: string, pct: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${pct})`;
}

/* ------------------------------------------------------------------ *
 * 数值格式化
 * ------------------------------------------------------------------ */

/** 数值兜底 */
function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/**
 * 资金数值格式化 —— **不带单位后缀**（单位由 `cur` 承担）。
 *
 * ⚠️ 原型的 `f()` 会加「亿 / 万」后缀，但原型数值单位是「元」；
 *    后端 `cur` 已经是「亿元 / 亿港元 / 亿美元」
 *    ⇒ 再加「亿」会变成「1136.51亿亿元」⇒ 去掉后缀，改为拼 `cur`。
 */
function fmtFlow(v: number): string {
  if (!Number.isFinite(v)) return '--';
  return v.toFixed(2);
}

/**
 * 数量格式化（成交量 / 主动买卖）—— **沿用原型 `f()` 的「亿 / 万」后缀**。
 *
 * ⚠️ 主动买入 / 卖出后端给的是**股数**，原型 `f(ins)` 也是同一口径 ⇒ 保留后缀。
 */
function fmtQtyFlow(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e8) return `${(v / 1e8).toFixed(2)}亿`;
  if (a >= 1e4) return `${(v / 1e4).toFixed(2)}万`;
  return v.toFixed(2);
}

/* ------------------------------------------------------------------ *
 * 环形饼图 —— 原型 `.sf-pie`（conic-gradient）
 * ------------------------------------------------------------------ */

/**
 * ⭐ **环形饼图** —— 原型 `.sf-pie`（L993-995）：
 * ```
 * .sf-pie{width:118px;height:118px;border-radius:50%;flex:none;display:flex;align-items:center;justify-content:center}
 * .sf-pie>div{width:76px;height:76px;border-radius:50%;background:var(--card,#fff);
 *             display:flex;flex-direction:column;align-items:center;justify-content:center;
 *             text-align:center;font-size:13px;font-weight:700}
 * .sf-pie small{font-size:10px;color:#98A1B2;font-weight:400;margin-bottom:2px}
 * ```
 *
 * 原型用 `conic-gradient`（纯 CSS）⇒ RN 无此能力 ⇒ 用 **SVG 环形扇区** 1:1 等价实现。
 */
function DonutPie({
  data,
  colors,
  size = 118,
  thickness = 21,
  centerBg,
  children,
}: {
  data: number[];
  colors: string[];
  size?: number;
  thickness?: number;
  centerBg: string;
  children?: React.ReactNode;
}) {
  const cx = size / 2;
  const cy = size / 2;
  const rOut = size / 2;
  const rIn = rOut - thickness;

  /** 环形扇形 path */
  const arc = (startDeg: number, endDeg: number): string => {
    const a0 = ((startDeg - 90) * Math.PI) / 180;
    const a1 = ((endDeg - 90) * Math.PI) / 180;
    const large = endDeg - startDeg > 180 ? 1 : 0;
    const x0 = cx + rOut * Math.cos(a0);
    const y0 = cy + rOut * Math.sin(a0);
    const x1 = cx + rOut * Math.cos(a1);
    const y1 = cy + rOut * Math.sin(a1);
    const x2 = cx + rIn * Math.cos(a1);
    const y2 = cy + rIn * Math.sin(a1);
    const x3 = cx + rIn * Math.cos(a0);
    const y3 = cy + rIn * Math.sin(a0);
    return `M${x0},${y0} A${rOut},${rOut} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${rIn},${rIn} 0 ${large} 0 ${x3},${y3} Z`;
  };

  const total = data.reduce((s, v) => s + Math.abs(v), 0);
  const segs: React.ReactNode[] = [];
  if (total > 0) {
    let acc = 0;
    data.forEach((v, i) => {
      const w = (Math.abs(v) / total) * 360;
      if (w <= 0.01) return;
      segs.push(
        <Path key={i} d={arc(acc, acc + w)} fill={colors[i % colors.length]} />,
      );
      acc += w;
    });
  } else {
    /** 无数据 ⇒ 画一个浅灰整环 */
    segs.push(<Path key="bg" d={arc(0, 359.99)} fill="#E3E7EE" />);
  }

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {/* ⚠️ 饼图 SVG 必须绝对定位 —— 否则会被 column flex 压缩。 */}
      <View style={{ position: 'absolute', top: 0, left: 0 }}>
        <Svg width={size} height={size}>
          {segs}
        </Svg>
      </View>
      {/* 中心内圈（原型 `.sf-pie>div`，76×76） */}
      <View
        style={{
          width: size - thickness * 2,
          height: size - thickness * 2,
          borderRadius: (size - thickness * 2) / 2,
          backgroundColor: centerBg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {children}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 主组件
 * ------------------------------------------------------------------ */
export function StockFundFlow({ code, p }: { code: string; p: number }) {
  const { colors, fontScale, up, down } = useTheme();
  const [period, setPeriod] = useState<FlowPeriod>('今日');

  const q = findQuote(code);
  const mkt = (q?.mkt ?? 'CN') as 'CN' | 'HK' | 'US';

  /** 资金流向（后端 `GET /market/fund-flow`） */
  const [mktFlow, setMktFlow] = useState<ApiFundFlow | null>(null);
  /** 个股主力净流入（后端排行里若含本股才有值） */
  const [stockMain, setStockMain] = useState<number | null>(null);
  /**
   * ⭐ **本股真实日 K**（`GET /market/kline?period=day&limit=21`）。
   *
   * 用于「5日」的**成交统计聚合**与「近 N 日」柱状图的**估算**。
   */
  const [dayBars, setDayBars] = useState<ApiKline[] | null>(null);
  /** 周期天数 */
  const days = PERIOD_DAYS[period];

  /**
   * ⭐ **周期切换 ⇒ 重新请求**（后端有 `period` / `days` 字段）。
   *
   * ⚠️ 后端**当前忽略**这两个参数（实测恒返回同一份）⇒
   *    前端额外按周期拉**真实日 K**（`limit = days + 1`，多一根用于算前收）。
   */
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market.fetchFundFlow(mkt, period === '今日' ? '1d' : '5d', days).then(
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
  }, [code, mkt, period, days]);

  /**
   * ⭐ **拉取真实日 K**（周期聚合用）。
   *
   * `limit = days + 1` —— 多取一根，用**倒数第二根的收盘价**当「区间起始前收」，
   * 这样「今日」也能算出涨跌额（而不是拿不到前收）。
   */
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market
      .fetchKline(code, 'day', days + 1)
      .then((r) => {
        if (!alive) return;
        setDayBars(r?.list ?? null);
      })
      .catch(() => {
        if (alive) setDayBars(null);
      });
    return () => {
      alive = false;
    };
  }, [code, days]);

  /**
   * ⭐ **日 K ⇒ 逐日派生数据**（成交量单位归一 + 换手率 + 资金净额估算）。
   */
  const flowDays = useMemo<FlowDay[]>(() => {
    const list = dayBars ?? [];
    if (!list.length) return [];
    /** 总股本（后端 `marketCap / p`） */
    const shares =
      typeof q?.marketCap === 'number' && q.marketCap > 0 && q.p > 0
        ? q.marketCap / q.p
        : 0;
    const out: FlowDay[] = [];
    for (let i = 0; i < list.length; i += 1) {
      const b = list[i];
      const prev = list[i - 1];
      const vol = normalizeVol(num(b.v), shares);
      const close = num(b.c);
      const prevClose = prev ? num(prev.c) : close;
      const amount = vol * close;
      out.push({
        date: toDateStr(b.t),
        vol,
        close,
        amount,
        turnover: shares > 0 ? (vol / shares) * 100 : 0,
        /** 资金净额估算：(收盘 - 前收) × 成交量 */
        net: (close - prevClose) * vol,
      });
    }
    return out;
  }, [dayBars, q?.marketCap, q?.p]);

  /** 当前周期内的日序列（尾部 N 天） */
  const periodDays = useMemo(
    () => flowDays.slice(-days),
    [flowDays, days],
  );

  /**
   * ⭐ **近 N 日主力净流入序列**。
   *
   * ## 优先级
   *
   * 1. **后端 `trend[]`**（2026-11-14 用户提供的契约）—— 有就用后端的；
   * 2. 后端没给（**当前线上就是这种情况**）⇒ 用**真实日 K** 估算：
   *    `net = (收盘 - 前收) × 成交量`。
   *
   * ⚠️ 估算值**明确标注为「估算」**（见下方 `trendEstimated`），
   *    绝不冒充「主力净流入」。
   */
  const backendTrend = useMemo(
    () => (mktFlow?.trend ?? []).map((t) => ({ date: String(t.date ?? ''), net: num(t.net) })),
    [mktFlow],
  );

  /** 后端没给 `trend[]` ⇒ 用真实日 K 估算 */
  const trendEstimated = backendTrend.length === 0 && periodDays.length > 0;

  const trend = useMemo(() => {
    if (backendTrend.length) return backendTrend;
    /**
     * ⚠️ **单位对齐** —— 后端 `trend[].net` 的口径与 `cur` 一致
     * （亿元 / 亿港元 / 亿美元），而日 K 推导出来的是**元**。
     * ⇒ 这里除以 1e8 换算成「亿」口径，与环形图 / 表格 / 标题**同单位**。
     */
    return periodDays.map((d) => ({ date: d.date, net: d.net / 1e8 }));
  }, [backendTrend, periodDays]);

  /** 柱状图最大值（原型 `dm`） */
  const dm = useMemo(
    () => trend.reduce((m, t) => Math.max(m, Math.abs(t.net)), 0) || 1,
    [trend],
  );

  /** 后端 `period` / `days` */
  /** 柱状图标题的天数（后端给了用后端的，否则用当前周期） */
  const backendDays = trend.length || num(mktFlow?.days) || days;

  /**
   * ⭐ **分档数据**（原型 `tier`）—— 后端 `distribution[]`（超大单/大单/中单/小单）。
   *
   * 后端只有**净额** ⇒ 按文件头「分档『流入 / 流出』拆分」规则还原 `in` / `out`。
   */
  const tier = useMemo(() => {
    const raw = (mktFlow?.distribution ?? []).map((d) => ({
      n: d.label,
      net: num(d.value),
    }));
    if (!raw.length) return [];
    /** 四档净额绝对值之和 */
    const absSum = raw.reduce((s, t) => s + Math.abs(t.net), 0);
    /** 后端总流入 / 总流出（后端真实大盘总量，亿元口径） */
    const gIn = num(mktFlow?.inflow);
    const gOut = num(mktFlow?.outflow);
    /**
     * ⭐ **总活跃额** = 后端「总流入 + 总流出」。
     *
     * ⚠️ 不能用 `absSum + min(gIn,gOut)` —— `absSum` 是**净额绝对值**（~100），
     *    与「总流入」（~1136）不是一个量级 ⇒ 还原出的流入/流出会**偏小一半以上**
     *    （实测合计流入只有 620，而后端是 1136）。
     */
    const totalActive = gIn + gOut > 0 ? gIn + gOut : absSum;
    return raw.map((t) => {
      /** 每档活跃总额 T_i（按 |净额| 在四档间按比例分摊总活跃额） */
      const T = absSum > 0 ? (Math.abs(t.net) / absSum) * totalActive : totalActive / raw.length;
      /** in - out ≡ net（后端原值，绝不失真） */
      const inV = (T + t.net) / 2;
      const outV = (T - t.net) / 2;
      return { n: t.n, net: t.net, in: Math.max(0, inV), out: Math.max(0, outV) };
    });
  }, [mktFlow]);

  /** 主力（超大单 + 大单） / 散户（中单 + 小单） */
  const mainIn = useMemo(() => tier.slice(0, 2).reduce((s, t) => s + t.in, 0), [tier]);
  const mainOut = useMemo(() => tier.slice(0, 2).reduce((s, t) => s + t.out, 0), [tier]);
  const retailIn = useMemo(() => tier.slice(2).reduce((s, t) => s + t.in, 0), [tier]);
  const retailOut = useMemo(() => tier.slice(2).reduce((s, t) => s + t.out, 0), [tier]);
  /** 总流入 / 总流出 / 净额（原型 `tin` / `tout` / `net`） */
  const tin = tier.reduce((s, t) => s + t.in, 0);
  const tout = tier.reduce((s, t) => s + t.out, 0);
  const netAll = tin - tout;

  /**
   * 主力净流入（原型 `main` = 超大单 + 大单的净额）。
   *
   * ⚠️ **仅作兜底** —— 后端 `net` 才是权威主力净额（亿元口径），
   *    分档还原出来的 `mainNet` 只在后端缺 `net` 时用。
   */
  const mainNet = mainIn - mainOut;
  /** 币种单位（后端 `cur`：亿元 / 亿港元 / 亿美元） */
  const flowCur = mktFlow?.cur ?? '';
  /**
   * ⭐ **环形图中心数值**（原型 `cl(main, f(main))`）。
   *
   * 优先级：本股排行 `main` → 后端 `net`（大盘主力净额）→ 分档还原 `mainNet`。
   *
   * ⚠️ **不用 `activeNet`** —— 后端 `activeNet` 是**股数**（如 28651142），
   *    与 `cur`（亿元）**单位不一致**，混用会显示成「2.87亿亿港元」。
   */
  const centerValue = stockMain ?? (mktFlow?.net ?? (tier.length ? mainNet : null));
  const centerIsMarket = stockMain == null;
  const mainColor = (centerValue ?? 0) >= 0 ? up : down;

  /** ⭐ **环形图 4 扇区 + 图例 4 行**（原型顺序：主力流入 / 散户流入 / 散户流出 / 主力流出） */
  const pieData = useMemo(() => [mainIn, retailIn, retailOut, mainOut], [mainIn, retailIn, retailOut, mainOut]);
  const pieColors = useMemo(
    () => [up, mixWhite(up, 0.55), mixWhite(down, 0.55), down],
    [up, down],
  );

  /** 有无任何后端资金流数据 */
  const hasFlow = tier.length > 0 || mktFlow?.net != null || flowDays.length > 0;

  /**
   * **成交统计**（原型 `.sf-st`）—— 全部取后端真实字段。
   *
   * | 字段 | 来源 | 缺失时 |
   *---|---|---|
   * | 成交量 | 行情快照 `volume`（多日周期 ⇒ 真实日 K 聚合） | `--` |
   * | 成交额 | 行情快照 `amount`（多日周期 ⇒ 真实日 K 聚合） | `--` |
   * | 换手率 | 行情快照 `turnover`（缺失用资金流向 `turnover`） | `--` |
   * | 均价 | 行情快照 `avg`（多日周期 ⇒ 成交额 / 成交量） | `--` |
   * | 主动买入 | 行情快照 `activeBuy`（缺失用资金流向 `activeBuy`） | `--` |
   * | 主动卖出 | 行情快照 `activeSell`（缺失用资金流向 `activeSell`） | `--` |
   *
   * ⚠️ **多日周期（5日）** —— 行情快照是**当日**口径 ⇒ 必须用**真实日 K 聚合**
   *    （成交量求和、成交额求和、换手率求和、均价 = 总额 / 总量）。
   */
  const trade = useMemo(() => {
    const sVol = num(q?.volume);
    const sAmt = num(q?.amount);
    const sTurnover = num(q?.turnover);
    const sAvg = num(q?.avg);
    const sBuy = num(q?.activeBuy);
    const sSell = num(q?.activeSell);

    /** ⭐ 多日周期 ⇒ 用真实日 K 聚合 */
    if (days > 1 && periodDays.length) {
      const vol = periodDays.reduce((s, d) => s + d.vol, 0);
      const amt = periodDays.reduce((s, d) => s + d.amount, 0);
      const turnover = periodDays.reduce((s, d) => s + d.turnover, 0);
      const avg = vol > 0 ? amt / vol : 0;
      return {
        vol,
        amt,
        avg: avg > 0 ? avg : p,
        turnover: turnover > 0 ? turnover : null,
        ins: sBuy > 0 ? sBuy : num(mktFlow?.activeBuy) || null,
        outs: sSell > 0 ? sSell : num(mktFlow?.activeSell) || null,
      };
    }

    const vol = sVol > 0 ? sVol : 0;
    const amt = sAmt > 0 ? sAmt : 0;
    const avg = sAvg > 0 ? sAvg : p;
    const turnover = sTurnover > 0 ? sTurnover : num(mktFlow?.turnover) || null;
    const ins = sBuy > 0 ? sBuy : num(mktFlow?.activeBuy) || null;
    const outs = sSell > 0 ? sSell : num(mktFlow?.activeSell) || null;

    return { vol, amt, avg, turnover, ins, outs };
  }, [p, days, periodDays, q?.volume, q?.amount, q?.turnover, q?.avg, q?.activeBuy, q?.activeSell, mktFlow]);

  /** ⭐ **买卖占比**（原型 `.sf-ratio`）—— 后端 `activeBuy` / `activeSell` */
  const buyPct = useMemo(() => {
    if (trade.ins === null || trade.outs === null) return null;
    const tot = trade.ins + trade.outs;
    if (tot <= 0) return null;
    return (trade.ins / tot) * 100;
  }, [trade.ins, trade.outs]);

  /** `.sf-bb` 双向条的最大值（原型 `mx`） */
  const bbMax = useMemo(
    () => tier.reduce((m, t) => Math.max(m, t.in, t.out), 0),
    [tier],
  );

  /** `extra`（北向资金 / 南向资金 / ETF 资金 …） */
  const extras = useMemo(() => mktFlow?.extra ?? [], [mktFlow]);

  /** 周期切换 */
  const onPeriod = useCallback((t: '今日' | '5日') => setPeriod(t), []);

  return (
    <View style={[st.blk, { backgroundColor: colors.card }]}>
      {/* `.sec-h` 资金流向 + `.segs` 周期切换（`margin-left:auto`） */}
      <View style={st.sfHead}>
        <SecTitle title="资金流向" fontScale={fontScale} />
        {/* 原型 L687 `.segs{display:flex;background:#F1F3F7;border-radius:8px;padding:2px;flex:none}` */}
        <View
          style={[
            st.sfSegs,
            { backgroundColor: colors.isDark ? '#18223A' : 'rgba(241,243,247,0.9)' },
          ]}
        >
          {(['今日', '5日'] as const).map((t) => {
            const active = period === t;
            return (
              <ScalePressable
                key={t}
                onPress={() => onPeriod(t)}
                scale={0.94}
                duration={120}
                /**
                 * 原型 L689 `.segs span.on{background:#fff;color:var(--ink);box-shadow:var(--sh1);font-weight:600}`
                 * ⇒ **容器**才有底色，未选中项透明；选中项白底 + ink 文字 + 阴影。
                 */
                style={[
                  st.sfSegItem,
                  {
                    backgroundColor: active ? colors.card : 'transparent',
                    /**
                     * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` + `elevation`
                     *    在 Android 上会渲染成系统黑色阴影。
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

      {!hasFlow ? (
        <View style={st.sfEmpty}>
          <Text style={{ color: '#98A1B2', fontSize: 12.5 * fontScale, textAlign: 'center' }}>
            暂无资金流向数据
          </Text>
        </View>
      ) : (
        <>
          {/* `.sf-top` 环形图 + 4 行图例 */}
          <View style={st.sfTop}>
            {/* `.sf-pie` 118×118 */}
            <DonutPie data={pieData} colors={pieColors} centerBg={colors.card}>
              <Text style={st.sfPieLabel}>主力净流入</Text>
              <Text style={[st.sfPieValue, { color: mainColor }]}>
                {centerValue !== null
                  ? `${centerValue >= 0 ? '+' : ''}${fmtFlow(centerValue)}${flowCur}`
                  : '--'}
              </Text>
              {centerIsMarket && centerValue !== null ? (
                <Text style={st.sfPieNote}>大盘</Text>
              ) : null}
            </DonutPie>

            {/* `.sf-lg` 4 行图例（原型 L2452） */}
            <View style={st.sfLg}>
              {[
                { c: pieColors[0], label: '主力流入', v: mainIn },
                { c: pieColors[1], label: '散户流入', v: retailIn },
                { c: pieColors[2], label: '散户流出', v: retailOut },
                { c: pieColors[3], label: '主力流出', v: mainOut },
              ].map((it) => (
                <View key={it.label} style={st.sfLgRow}>
                  <View style={[st.sfLgDot, { backgroundColor: it.c }]} />
                  <Text style={st.sfLgLabel}>{it.label}</Text>
                  <Text style={[st.sfLgValue, { color: colors.ink }]}>
                    {`${fmtFlow(it.v)}${flowCur}`}
                  </Text>
                </View>
              ))}
              {/* `extra`（北向资金 / 南向资金 / ETF 资金 …） */}
              {extras.length ? (
                <View style={st.sfExtraRow}>
                  {extras.map((e) => (
                    <View key={e.label} style={st.sfExtraItem}>
                      <Text style={{ color: '#98A1B2', fontSize: 10.5 * fontScale }}>{e.label}</Text>
                      <Text
                        style={{
                          color: num(e.value) >= 0 ? up : down,
                          fontSize: 11.5 * fontScale,
                          fontWeight: '600',
                        }}
                      >
                        {`${num(e.value) >= 0 ? '+' : ''}${fmtFlow(num(e.value))}`}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          </View>

          {/* `.sf-sub` + `.sf-bars` 近 N 日主力净流入 */}
          <Text style={st.sfSub}>
            {trendEstimated
              ? `近 ${backendDays} 日资金净额估算（${flowCur}）`
              : `近 ${backendDays} 日主力净流入（${flowCur}）`}
          </Text>
          {trend.length ? (
            <View style={st.sfBars}>
              {trend.map((t) => {
                const v = t.net;
                const pos = v >= 0;
                /** 原型 `height:${Math.abs(d.v)/dm*100}%`（相对轨道高，最大 50%） */
                const h = (Math.abs(v) / dm) * 50;
                const grad: [string, string] = pos
                  ? [up, mixTransparent(up, 0.35)]
                  : [down, mixTransparent(down, 0.35)];
                return (
                  <View key={t.date} style={st.sfBarCol}>
                      {/* 原型 `.sf-bars em{font-size:10px;height:14px}` */}
                      <Text
                        style={[
                          st.sfBarNum,
                          { color: pos ? up : down, fontSize: 10 * fontScale },
                        ]}
                      >
                        {`${v >= 0 ? '+' : ''}${fmtFlow(v)}`}
                      </Text>
                      {/* 原型 `.sf-bars span{flex:1;width:14px;position:relative}` + `:before` 中轴线 */}
                      <View style={st.sfBarTrack}>
                        <View style={st.sfBarAxis} />
                        {h > 0.2 ? (
                          <View
                            style={[
                              st.sfBarFill,
                              pos ? { bottom: '50%' } : { top: '50%' },
                              { height: `${h}%` },
                            ]}
                          >
                            {/* 原型 `.sf-bars i.u{background:linear-gradient(180deg,var(--up),…35%透明)}` */}
                            <LinearGradient
                              colors={grad}
                              start={{ x: 0, y: pos ? 0 : 1 }}
                              end={{ x: 0, y: pos ? 1 : 0 }}
                              style={{ flex: 1, borderRadius: 3 }}
                            />
                          </View>
                        ) : null}
                      </View>
                      {/* 原型 `${d.d.getMonth()+1}/${d.d.getDate()}` */}
                      <Text style={[st.sfBarDate, { fontSize: 10 * fontScale }]}>
                        {toMD(t.date)}
                      </Text>
                    </View>
                  );
                })}
              </View>
          ) : (
            <View style={st.sfEmpty}>
              <Text style={{ color: '#98A1B2', fontSize: 12.5 * fontScale, textAlign: 'center' }}>
                {`后端暂未提供近 ${backendDays} 日资金流向趋势数据`}
              </Text>
            </View>
          )}

          {/*
           * ⚠️ **后端尚未实现「近 N 日资金流向趋势」**（2026-11-14 实测）。
           *
           * ⇒ 上面用的是**真实日 K 推导的估算值**（`(收盘 - 前收) × 成交量`）
           *    ⇒ 必须**明确告知用户这是估算**，不能冒充「主力净流入」。
           */}
          {trendEstimated ? (
            <Text style={st.sfEstNote}>
              数据说明：后端暂未提供个股资金流向趋势，以上为按真实日 K
              推算的资金净额（收盘价涨跌 × 成交量），仅供参考。
            </Text>
          ) : null}

          {/* `.sec-h` 流入和流出 + `.sf-tb` 5 列表格 */}
          <View style={st.sfSubHead}>
            <SecTitle title="流入和流出" fontScale={fontScale} />
            <Text style={st.sfUnit}>{`单位：${flowCur}`}</Text>
          </View>
          <View style={st.sfTable}>
            {/* 原型 `.sf-r.sf-hd`：类型 | 流入 | (空) | 流出 | 净额 */}
            <View style={[st.sfRow, st.sfCellHdRow]}>
              <Text style={[st.sfCell, st.sfCellHd, st.sfCellType]}>类型</Text>
              <Text style={[st.sfCell, st.sfCellHd, st.sfCellIn]}>流入</Text>
              <View style={st.sfCellBb} />
              <Text style={[st.sfCell, st.sfCellHd, st.sfCellOut]}>流出</Text>
              <Text style={[st.sfCell, st.sfCellHd, st.sfCellNet]}>净额</Text>
            </View>
            {tier.map((t) => (
              <View key={t.n} style={st.sfRow}>
                <Text style={[st.sfCell, st.sfCellType, { color: colors.t1 }]}>{t.n}</Text>
                <Text style={[st.sfCell, st.sfCellIn, { color: up }]}>
                  {fmtFlow(t.in)}
                </Text>
                {/* `.sf-bb` 双向条：左 = 流出（down），右 = 流入（up） */}
                <View style={st.sfCellBb}>
                  <View style={st.sfBbTrack}>
                    <View
                      style={[
                        st.sfBbDown,
                        { backgroundColor: down },
                        { width: bbMax > 0 ? `${(t.out / bbMax) * 50}%` : '0%' },
                      ]}
                    />
                    <View
                      style={[
                        st.sfBbUp,
                        { backgroundColor: up },
                        { width: bbMax > 0 ? `${(t.in / bbMax) * 50}%` : '0%' },
                      ]}
                    />
                  </View>
                </View>
                <Text style={[st.sfCell, st.sfCellOut, { color: down }]}>
                  {fmtFlow(t.out)}
                </Text>
                <Text
                  style={[
                    st.sfCell,
                    st.sfCellNet,
                    { color: t.net >= 0 ? up : down, fontWeight: '600' },
                  ]}
                >
                  {`${t.net >= 0 ? '+' : ''}${fmtFlow(t.net)}`}
                </Text>
              </View>
            ))}
            {/* 原型 `.sf-r.sf-sum` 合计行（`font-weight:600`） */}
            <View style={[st.sfRow, st.sfSumRow]}>
              <Text style={[st.sfCell, st.sfCellType, { color: colors.t1, fontWeight: '600' }]}>合计</Text>
              <Text style={[st.sfCell, st.sfCellIn, { color: up, fontWeight: '600' }]}>{fmtFlow(tin)}</Text>
              <View style={st.sfCellBb} />
              <Text style={[st.sfCell, st.sfCellOut, { color: down, fontWeight: '600' }]}>{fmtFlow(tout)}</Text>
              <Text
                style={[
                  st.sfCell,
                  st.sfCellNet,
                  { color: netAll >= 0 ? up : down, fontWeight: '600' },
                ]}
              >
                {`${netAll >= 0 ? '+' : ''}${fmtFlow(netAll)}`}
              </Text>
            </View>
          </View>

          {/* `.sec-h` 成交统计 + `.sf-st` 6 格 */}
          <View style={st.sfSubHead}>
            <SecTitle title="成交统计" fontScale={fontScale} />
            <Text style={st.sfUnit}>{period}</Text>
          </View>
          {/*
           * 原型 L1013 `.sf-st{display:grid;grid-template-columns:repeat(3,1fr);gap:12px 8px;padding:4px 16px}`
           * ⇒ **3 列 × 2 行**，行间距 12px、列间距 8px、**左右内边距 16px**。
           * ⚠️ RN 无 grid ⇒ 拆成两个 flex 行（每行 3 格）。
           *
           * ⚠️ **2026-11-14 修复** —— 之前**漏了 `.sf-st` 外层包裹**，
           *    导致成交统计 6 格的左右内边距丢失（贴到屏幕边），
           *    与上方 `.sec-h`（14px）、`.sf-tb`（16px）**全部对不齐**。
           *    ⇒ 这里必须用 `st.sfSt` 包住整个 6 格区域。
           */}
          <View style={st.sfSt}>
            {([
              [
                {
                  l: '成交量',
                  /**
                   * ⚠️ **单位** —— 后端 `volume` / 日 K `v`（归一后）是**股数**。
                   * A 股 1 手 = 100 股 ⇒ 展示口径转成「手」（与原型一致）。
                   */
                  v: trade.vol
                    ? `${fmtQtyFlow(mkt === 'CN' ? trade.vol / 100 : trade.vol)}${
                        mkt === 'CN' ? '手' : '股'
                      }`
                    : '--',
                },
                { l: '成交额', v: trade.amt ? fmtQtyFlow(trade.amt) : '--' },
                { l: '换手率', v: trade.turnover !== null ? `${trade.turnover.toFixed(2)}%` : '--' },
              ],
              [
                { l: '均价', v: trade.avg ? fx(trade.avg, 2) : '--' },
                { l: '主动买入', v: trade.ins !== null ? fmtQtyFlow(trade.ins) : '--' },
                { l: '主动卖出', v: trade.outs !== null ? fmtQtyFlow(trade.outs) : '--' },
              ],
            ] as { l: string; v: string }[][]).map((row, ri) => (
              <View key={ri} style={[st.sfStRow, ri === 1 ? { marginTop: 12 } : null]}>
                {row.map((it) => (
                  <View key={it.l} style={st.sfStItem}>
                    <Text style={[st.sfStLabel, { fontSize: 11 * fontScale }]}>{it.l}</Text>
                    <Text style={[st.sfStValue, { color: colors.t1, fontSize: 14 * fontScale }]}>
                      {it.v}
                    </Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
          {/* `.sf-ratio` 买卖占比 */}
          {buyPct !== null ? (
            <View style={st.sfRatio}>
              <Text style={[st.sfRatioTxt, { color: up }]}>
                {`买 ${buyPct.toFixed(1)}%`}
              </Text>
              <View style={st.sfRatioTrack}>
                <View style={{ flex: Math.max(0.001, buyPct), backgroundColor: up }} />
                <View style={{ flex: Math.max(0.001, 100 - buyPct), backgroundColor: down }} />
              </View>
              <Text style={[st.sfRatioTxt, { color: down }]}>
                {`卖 ${(100 - buyPct).toFixed(1)}%`}
              </Text>
            </View>
          ) : null}

          {/*
           * `.fnote` 单量口径说明。
           *
           * ⚠️ 原型文案是「**数据仅供演示**：超大单 ≥ 100 万 …」——
           *    因为原型 `sfInner()` 用 `rng()` 造的是**假数据**。
           *    本实现接的是**后端真实数据** ⇒ 去掉「数据仅供演示」，
           *    否则等于对真实数据说谎。
           */}
          <Text style={[st.sfNote, { backgroundColor: colors.tint, color: colors.ink }]}>
            成交单量口径：超大单 ≥ 100 万、大单 20~100 万、中单 4~20 万、小单 &lt; 4 万
          </Text>
        </>
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 日期格式化 —— 原型 `${d.getMonth()+1}/${d.d.getDate()}` ⇒ `M/D`
 * ------------------------------------------------------------------ */
function toMD(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return date;
  return `${Number(m[2])}/${Number(m[3])}`;
}

/* ------------------------------------------------------------------ *
 * 样式 —— 严格对齐原型 `20261102.html` L992-1016 + L647
 * ------------------------------------------------------------------ */
const st = StyleSheet.create({
  /* `.blk`（二级页扁平白块） —— 原型 L373 `.sub .blk{margin:8px 0 0;border-radius:0;box-shadow:none}` */
  blk: { marginTop: 8 },

  /** 原型 `.sec-h`（二级页覆盖 L481 `padding:12px 14px 8px`） */
  sfHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
  },
  /** 原型 L687 `.segs{background:#F1F3F7}` / L727 暗色 `#18223A` */
  sfSegs: {
    flexDirection: 'row',
    borderRadius: 8,
    padding: 2,
    backgroundColor: 'rgba(241,243,247,0.9)',
  },
  /** 原型 L688 `.segs span{padding:4px 10px;font-size:12px;border-radius:6px}` */
  sfSegItem: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },

  /** 原型 L992 `.sf-top{display:flex;align-items:center;gap:18px;padding:6px 16px 4px}` */
  sfTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 4,
  },
  /** 原型 L995 `.sf-pie small{font-size:10px;color:#98A1B2;font-weight:400;margin-bottom:2px}` */
  sfPieLabel: { fontSize: 10, color: '#98A1B2', fontWeight: '400', marginBottom: 2 },
  /** 原型 L994 `.sf-pie>div{font-size:13px;font-weight:700;text-align:center}` */
  sfPieValue: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  /** 「大盘」标注（中心值取自大盘口径时） */
  sfPieNote: { fontSize: 9, color: '#A3ABBA', marginTop: 1 },

  /** 原型 L996 `.sf-lg{flex:1;display:flex;flex-direction:column;gap:8px;font-size:12px;color:#677085}` */
  sfLg: { flex: 1, gap: 8 },
  /** 原型 L997 `.sf-lg div{display:flex;align-items:center;gap:6px}` */
  sfLgRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  /** 原型 L997 `.sf-lg i{width:8px;height:8px;border-radius:2px}` */
  sfLgDot: { width: 8, height: 8, borderRadius: 2 },
  sfLgLabel: { fontSize: 12, color: '#677085' },
  /** 原型 L997 `.sf-lg b{margin-left:auto;color:var(--ink);font-weight:600}` */
  sfLgValue: { marginLeft: 'auto', fontSize: 12, fontWeight: '600' },
  /** `extra`（北向资金 / 南向资金 / ETF 资金 …） */
  sfExtraRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 2 },
  sfExtraItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },

  /** 诚实空状态 */
  sfEmpty: { paddingVertical: 20, paddingHorizontal: 16, alignItems: 'center' },

  /** ⚠️ 估算值说明（2026-11-14）—— 必须明确告知用户「这不是主力净流入」 */
  sfEstNote: {
    paddingHorizontal: 16,
    paddingTop: 8,
    fontSize: 10.5,
    lineHeight: 15,
    color: '#98A1B2',
  },

  /** 原型 L998 `.sf-sub{padding:14px 16px 4px;font-size:12px;color:#98A1B2}` */
  sfSub: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4, fontSize: 12, color: '#98A1B2' },
  /** 原型 L999 `.sf-bars{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;padding:0 16px;height:120px}` */
  sfBars: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, height: 120 },
  /** 原型 L1000 `.sf-bars>div{display:flex;flex-direction:column;align-items:center}` */
  sfBarCol: { flex: 1, alignItems: 'center' },
  /** 原型 L1001 `.sf-bars em{font-style:normal;font-size:10px;height:14px}` */
  sfBarNum: { height: 14, fontWeight: '600' },
  /** 原型 L1002 `.sf-bars span{flex:1;width:14px;position:relative}` */
  sfBarTrack: { flex: 1, width: 14, position: 'relative' },
  /** 原型 L1003 `.sf-bars span:before{left:-10px;right:-10px;top:50%;height:1px;background:rgba(120,135,165,.2)}` */
  sfBarAxis: {
    position: 'absolute',
    left: -10,
    right: -10,
    top: '50%',
    height: 1,
    backgroundColor: 'rgba(120,135,165,0.2)',
  },
  /** 原型 L1004 `.sf-bars i{position:absolute;left:0;width:14px;max-height:50%;border-radius:3px}` */
  sfBarFill: { position: 'absolute', left: 0, width: 14, borderRadius: 3, overflow: 'hidden' },
  /** 原型 L1007 `.sf-bars small{font-size:10px;color:#A3ABBA;margin-top:4px}` */
  sfBarDate: { color: '#A3ABBA', marginTop: 4 },

  /**
   * 原型 `sfInner()` L2455 / L2459：
   *   `<div class="sec-h" style="padding-top:18px"><b>流入和流出</b><small>单位：${cur}</small></div>`
   * ⇒ padding-top 覆盖为 18px，其余沿用 `.sec-h`（二级页 `12px 14px 8px`）。
   */
  sfSubHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 18,
    paddingBottom: 8,
  },
  /** 原型 `.sec-h small{font-size:11px}` */
  sfUnit: { fontSize: 11, color: '#98A1B2' },

  /** 原型 L1008 `.sf-tb{padding:0 16px}` */
  sfTable: { paddingHorizontal: 16 },
  /**
   * 原型 L1009 `.sf-r{display:grid;grid-template-columns:.8fr 1fr 1.2fr 1fr 1fr;gap:6px;
   *                 align-items:center;padding:9px 0;border-top:1px solid rgba(120,135,165,.08);font-size:12.5px}`
   * ⇒ **5 列**宽度比 `0.8 : 1 : 1.2 : 1 : 1`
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
  /** `.8fr` 列（类型） */
  sfCellType: { flex: 0.8 },
  /** `1fr` 列（流入） */
  sfCellIn: { flex: 1, textAlign: 'right' },
  /** `1.2fr` 列（双向条） */
  sfCellBb: { flex: 1.2, alignItems: 'center', justifyContent: 'center' },
  /** `1fr` 列（流出） */
  sfCellOut: { flex: 1, textAlign: 'right' },
  /** `1fr` 列（净额） */
  sfCellNet: { flex: 1, textAlign: 'right' },
  sfCellHd: { fontSize: 11, color: '#98A1B2' },
  /** 原型 L1011 `.sf-sum{font-weight:600}` —— 合计行加粗（逐格设置，不用 View 样式） */
  sfSumRow: {},

  /**
   * 原型 L1012 `.sf-bb{display:flex;height:6px;justify-content:center}`
   *   `.sf-bb i{height:100%}`
   *   `.sf-bb i.u{margin-left:auto;background:var(--up);border-radius:3px 0 0 3px}`
   *   `.sf-bb i.d{background:var(--down);border-radius:0 3px 3px 0}`
   *
   * ⇒ **左半 = 流出（down，圆角在右）**，**右半 = 流入（up，圆角在左）**
   * ⚠️ 颜色由主题 `up` / `down` 注入（红涨绿跌开关会互换）。
   */
  sfBbTrack: { flexDirection: 'row', height: 6, width: '100%' },
  sfBbUp: { height: 6, borderTopLeftRadius: 3, borderBottomLeftRadius: 3 },
  sfBbDown: { height: 6, borderTopRightRadius: 3, borderBottomRightRadius: 3 },

  /**
   * 原型 L1013 `.sf-st{display:grid;grid-template-columns:repeat(3,1fr);gap:12px 8px;padding:4px 16px}`
   *   `.sf-st small{display:block;font-size:11px;color:#98A1B2;margin-bottom:2px}`
   *   `.sf-st b{font-size:14px;font-weight:600}`
   *
   * ⚠️ RN 无 grid ⇒ 拆成两个 flex 行（每行 3 格），行间距 12px。
   */
  sfSt: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 4 },
  /** 一行 3 格，列间距 8px */
  sfStRow: { flexDirection: 'row', columnGap: 8 },
  /** 每格最小高度 42px（原型 `gridTemplateRows: "42px 42px"`） */
  sfStItem: { flex: 1, minWidth: 0, minHeight: 42 },
  sfStLabel: { color: '#98A1B2', marginBottom: 2 },
  sfStValue: { fontWeight: '600' },

  /** 原型 L1015 `.sf-ratio{display:flex;align-items:center;gap:8px;padding:12px 16px 0;font-size:11.5px;font-weight:600}` */
  sfRatio: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  sfRatioTxt: { fontSize: 11.5, fontWeight: '600' },
  /** 原型 L1016 `.sf-ratio div{flex:1;display:flex;height:6px;border-radius:3px;overflow:hidden;gap:2px}` */
  sfRatioTrack: {
    flex: 1,
    flexDirection: 'row',
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    gap: 2,
  },

  /**
   * 原型 L647 `.fnote{margin:10px 12px 0;padding:8px 12px;border-radius:10px;
   *   background:var(--tint);color:var(--ink);font-size:11.5px;line-height:1.5}`
   * `sfInner()` L2462 内联覆盖为 `style="margin:12px 14px 14px"`。
   */
  sfNote: {
    marginHorizontal: 14,
    marginTop: 12,
    marginBottom: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    fontSize: 11.5,
    lineHeight: 17.25,
  },
});
