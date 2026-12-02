/**
 * 资产页 —— 对应原型 `组件/资产/36_资产页导航.html`、`37_资产卡.html`、
 * `38_快捷按钮卡.html`、`39_持仓分布.html`、`40_当日订单.html`
 *
 * 结构：
 *   1. 导航栏：资产 + 在线客服 / 站内信
 *   2. 资产卡（渐变 Hero）：总资产、币种切换、持仓市值/总盈亏/当日盈亏、可用/可取
 *      （⚠️ **2026-11-23**：费用明细只在费用明细页显示，资产卡不再展示）
 *   3. 快捷按钮卡：资金存入 / 资金提取 / 交易大厅 / 资金转换 / 我的订单
 *   4. 持仓分布 / 当日订单 双 Tab
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Animated,
  Pressable,
  RefreshControl } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { Block, MailButton } from '../components/ui';
import { GridTexture, HeroGradient } from '../components/hero';
import { OpenAccountHero } from '../components/OpenAccountHero';
import {
  中国,
  香港,
  美国,
  转入资金,
  转出资金,
  交易大厅,
  资金转换,
  订单,
  Common客服,
} from '../icons/generated';
import { useAppStore } from '../store/useAppStore';
import {
  hms,
  HOLDINGS,
  HOLDING_LOCKS,
  HOLDING_SUMMARY,
  WALLET,
  WALLET_PNL,
  WALLET_SETTLE_AT,
  walletPendingSettle,
  walletWithdrawable,
  settleRuleText as settleRuleTextOf,
} from '../data/funds';
import { findQuote } from '../data/quotes';
import {
  useRemoteFunds,
  useFundsVersion,
  useRemoteOrders,
} from '../hooks/useRemoteData';
import { FEATURE_ROUTES } from '../navigation/featureRoutes';
import { useAccountGuard } from '../hooks/useAccountGuard';
import { useTradePermGuard } from '../hooks/useTradePermGuard';
import { useTabVisible } from '../navigation/tabVisibility';
import { useChevron, useCollapse } from '../hooks/useAnimations';
import { ScalePressable, ShiftPressable } from '../components/press';
import { useLiveQuote, useQuotesVersion } from '../hooks/useLiveQuotes';
import { useToast } from '../components/toast';
import { calcChange, toMs } from '../utils/format';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { OrderItem } from '../store/useAppStore';
import type { MarketKey } from '../types/market';
import type { RootStackParamList } from '../navigation/routes';
import { TABBAR_CONTENT_PADDING } from '../navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const CURRENCIES = ['CNY', 'HKD', 'USD'] as const;
type Cur = (typeof CURRENCIES)[number];

/**
 * ⚠️ **2026-11-12：资产页全部改为后端实时计算** ——
 *
 * 之前这里写死了 3 组**演示数据**：
 *   - `BALANCE`（总资产 73444.7 / 252098.0 / 21292.6 …）
 *   - `HOLDINGS`（茅台 1458.37 / 特斯拉 448.98 …）
 *   - `MKTS`（各市场汇总）
 * ⇒ 未登录、接口失败时页面上显示的仍是**假的资产组合**。
 *
 * ⇒ 现在：
 *   - 持仓 → `src/data/funds.ts` 的 `HOLDINGS`（由 `/fund/positions` 写入）
 *   - 现价 → `ALL_QUOTES`（由 `/market/quotes` 写入）
 *   - 现金 → `WALLET`（由 `/fund/wallet` 写入）
 *   - 全部为 0 / 空时显示「暂无持仓 / 暂无资产」等**诚实空状态**。
 */

/** 市场 → 该市场计价币种 */
const CUR_MKT: Record<'CN' | 'HK' | 'US', Cur> = { CN: 'CNY', HK: 'HKD', US: 'USD' };

/** 持仓（由后端写入，页面上实时计算市值 / 盈亏） */
interface Holding {
  code: string;
  name: string;
  mkt: 'CN' | 'HK' | 'US';
  cur: Cur;
  qty: number;
  cost: number;
  /** 现价（后端行情） */
  price: number;
  /** 昨收（后端行情） */
  prev: number;
  /**
   * ⭐ **2026-11-17** —— 后端算好的数值（行情表没覆盖该标的时兜底）。
   *
   * ⚠️ `undefined` = 后端没给 ⇒ 一律走前端自算（行情表有值时）。
   */
  marketValue?: number;
  profit?: number;
  profitPct?: number;
  dayProfit?: number;
  dayProfitPct?: number;
  /**
   * ⭐ **v2.8** —— T+1 锁定股数（A股当日买入不可卖）。
   */
  lockedQty: number;
  /** ⭐ **v2.8** —— 解锁日期（`YYYY-MM-DD`） */
  unlockDate: string | null;
}

/** 各币种资产数据 —— **由后端持仓 + 行情 + 钱包实时算出** */
interface Balance {
  total: number;
  marketValue: number;
  profit: number;
  /**
   * ⭐⭐ **2026-11-18** —— 总盈亏率（%）。
   *
   * 来源：后端 `summary.profitPct`（权威）；
   * 多市场时前端按 `profit / 成本总额` 自算。
   */
  profitPct: number;
  today: number;
  available: number;
  withdrawable: number;
  /** ⚠️ 该币种**没有任何后端数据**（未登录 / 接口 401 / 空） */
  empty: boolean;
  /**
   * ⭐ **v2.8** —— T+1 在途交收金额（已卖出未交收）。
   *
   * ⚠️ 这笔钱既不在 `available` 也不在 `frozen` ⇒ 不显示用户会以为钱丢了。
   */
  pendingSettle: number;
  /** ⭐ **v2.8** —— 在途资金的交收时间（毫秒时间戳，`0` = 无在途） */
  settleAt: number;
}

const CUR_LABEL: Record<Cur, string> = { CNY: 'CNY', HKD: 'HKD', USD: 'USD' };

/**
 * 市场分组 —— **由后端持仓实时汇总**（不再写死）。
 */
interface MarketGroup {
  key: Cur;
  mkt: 'CN' | 'HK' | 'US';
  label: string;
  Flag: React.ComponentType<{ size?: number }>;
  total: number;
  marketValue: number;
  profit: number;
  today: number;
  /** ⚠️ 该市场**没有任何后端数据**（未登录 / 接口 401 / 空） */
  empty: boolean;
}

/**
 * 需要**已开户**才能进入的快捷入口 —— 对应原型 `needAcct()`。
 * 交易大厅 / 我的订单 在原型中只判 `needLogin()`。
 */
const ACCOUNT_REQUIRED_QUICK = new Set(['资金存入', '资金提取', '资金转换']);

/**
 * 格式化数字
 *
 * ⚠️ **2026-11-17 加固** —— 非法值（`NaN` / `Infinity` / `undefined`）统一按 `0` 显示。
 * 后端若把数值字段返回成 `null` 或 `""` ⇒ `v.toLocaleString` 会抛 `TypeError`
 * ⇒ 整个资产页被 `ErrorBoundary` 拦截。
 */
function num(v: number, digits = 2): string {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 0;
  return n.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/**
 * ⚠️ **2026-11-12：诚实空状态**
 *
 * 未登录 / 接口 401 / 接口空数据时，页面上原本显示的是写死的演示资产。
 * ⇒ 现在没有真实数据时统一显示 `--`（而不是 `0.00`，
 *    避免用户误以为「资产真的归零」）。
 */
function dashIf(v: number, empty: boolean, digits = 2): string {
  return empty ? '--' : num(v, digits);
}

/**
 * 订单交易金额格式化（用户需求：当日订单显示交易金额）
 *
 * 币种按市场推导：A股 → CNY、港股 → HKD、美股 → USD。
 */
const MKT_CUR: Record<'CN' | 'HK' | 'US', Cur> = { CN: 'CNY', HK: 'HKD', US: 'USD' };

function fmtOrderAmount(amount: number, mkt: 'CN' | 'HK' | 'US'): string {
  if (!Number.isFinite(amount)) return '0.00';
  return `${num(amount)} ${MKT_CUR[mkt]}`;
}

/* ------------------------------------------------------------------ *
 * 单条持仓行（现价随行情实时跳动并闪烁）
 * ------------------------------------------------------------------ */

/**
 * 单条持仓行（现价随行情实时跳动并闪烁）
 *
 * ⭐⭐ **2026-11-18 用户需求** —— 每条持仓**自带字段标签**（4 行卡片），
 *   所以排序按钮 / 排序图标也要下沉到每一行里。
 */
function HoldingRow({
  h,
  sortKey,
  sortAsc,
  onSort,
}: {
  h: Holding;
  sortKey: 'mv' | 'pr' | 'dp';
  sortAsc: boolean;
  onSort: (k: 'mv' | 'pr' | 'dp') => void;
}) {
  const navigation = useNavigation<Nav>();
  const { colors, up, down } = useTheme();
  const live = useLiveQuote(h.code);
  /**
   * ⚠️ 交易权限守卫 —— 用户需求：
   *   **港股 / 美股未开通交易权限时，买入、卖出都提示「权益不足」。**
   */
  const guardTradePerm = useTradePermGuard();

  /**
   * ⭐⭐⭐ **2026-11-29** —— 现价**优先用老后端**的 `currentPrice`。
   *
   * > 用户原话：「持仓分布，就拿老后端数据，前端做什么计算呢？」
   *
   * ## 为什么（实测数据）
   *
   * 老后端 `/fund/positions`：`{ "qty": 100, "cost": 18.40, "currentPrice": 16.73,
   * "marketValue": 1673, "profit": -167, "profitPct": -9.08 }`
   * ⇒ 完全自洽：`16.73 × 100 = 1673`，`1840 − 167 = 1673`。
   *
   * ⚠️ **之前用实时行情价优先** ⇒ 行情表里是**旧价 18.40**（恰好等于成本价）
   *    ⇒ 页面显示「现价 18.40 / 成本 18.40」⇒ **看着像没亏**
   *    ⇒ 但同一行显示「盈亏 -167.00 / 盈亏率 -9.08%」⇒ **自相矛盾**。
   *
   * ⇒ 现在：**老后端的 `currentPrice` 优先**（与市值/盈亏同源同口径），
   *    实时行情只作兜底。
   */
  const price = h.price ?? (live.raw?.code ? live.p : undefined) ?? 0;
  /**
   * ⭐ **2026-11-17** —— 市值优先用后端算好的 `marketValue`。
   *
   * ⚠️ 行情表没覆盖该标的时 `price = 0` ⇒ `price * qty = 0`
   * ⇒ 用户看到「持仓行在、但市值是 0」⇒ 以为没数据。
   * ⇒ 现在：无实时行情且后端给了 `marketValue` ⇒ 用后端的。
   */
  /**
   * ⭐⭐⭐ **2026-11-29 修复 —— 持仓分布的盈亏 / 盈亏率 / 市值**，
   * **全部直接用老后端返回的值，前端不做任何计算**。
   *
   * > 用户原话（2026-11-29）：
   * > 「持仓分布，就拿老后端数据，前端做什么计算呢，干嘛要计算呢？」
   * > 「然后持仓分布这边，盈亏和盈亏率计算全都有问题，这部分改用老后端，不要动。」
   *
   * ## 为什么前端不能算
   *
   * 老后端 `GET /fund/positions` 已经把**每个持仓的**权威值算好了：
   * ```json
   * { "cost": 14.00, "currentPrice": 15.49, "marketValue": 15490,
   *   "profit": 1490, "profitPct": 10.64, "todayProfit": ..., "prevPrice": ... }
   * ```
   *
   * ⚠️ 前端自算的三个坑（这就是「盈亏和盈亏率计算全都有问题」的来源）：
   *
   * 1. **成本价口径不同** —— 老后端 `cost` 是**摊薄后的持仓成本**
   *    （含手续费、含多次买入加权），前端 `(price - cost) * qty` 直接减 ⇒ **每只票都错**。
   * 2. **币种不同** —— 港股 / 美股持仓的 `cost` / `price` 是**原币**
   *    ⇒ `(price - cost) * qty` 得到的是**原币金额** ⇒ 汇总口径又错一次。
   * 3. **数量口径不同** —— 老后端 `qty` 是**总股数**，
   *    而 `HOLDINGS` 里同代码可能有多条 ⇒ 前端按单条算 ⇒ **少算**。
   *
   * ⇒ 现在：**一个公式都不留**。
   *    后端给了就用后端的；后端没给（`undefined`）⇒ 显示 `--`（诚实空状态），
   *    **绝不用前端公式编一个数出来**。
   */
  const profit = h.profit;
  /** 盈亏率（%） */
  const profitPct = h.profitPct;
  /** 市值 —— 老后端权威值 */
  const mv = h.marketValue;
  /** 颜色：后端没给盈亏 ⇒ 中性色（不猜涨跌） */
  const c = profit === undefined ? colors.t3 : profit >= 0 ? up : down;

  return (
    /**
     * 规范 14 章 #29：原型 `.hm-t` **没有** flash 闪烁、**也没有** `:active` 位移。
     * 原型实测（CDP）：`transform: none`、`animation: none`。
     * 故此处用普通 `Pressable`（不缩放、不位移、不闪烁）。
     *
     * ⭐⭐ **2026-11-18 用户需求** —— 每条持仓做成**自带标签的 4 行卡片**：
     * ```
     * 名称/代码   野马电池  [T+1 11-19]   605378 · 锁定 1,000 股
     * 市值/数量        现价/成本        盈亏/盈亏率
     * 15,490.00        15.49            +1490.00
     * 1,000            14.00            +10.64%
     * ```
     * ⇒ **不再有全局表头**，每条持仓自带字段标签。
     */
    <Pressable
      onPress={() =>
        /**
         * ⭐⭐⭐ **2026-11-29** —— 带上 `market`。
         *
         * 之前只传 `code` + `side` ⇒ `TradeScreen` 只能靠 `findQuote(code)`
         * 反查市场 ⇒ 查不到（行情表没覆盖该标的）⇒ `mk` 落到默认值 `'CN'`
         * ⇒ **港股 / 美股持仓被当成 A 股**（每手股数、限价单规则全错）。
         *
         * ⇒ 现在直接传 `h.mkt` ⇒ 弹层一打开就知道市场。
         */
        guardTradePerm(h.mkt, () =>
          navigation.navigate('Trade', { code: h.code, side: 'sell', market: h.mkt }),
        )
      }
      style={[st.hmT, { borderBottomColor: colors.line }]}
    >
      {/* 第 1 行 —— 名称 + 股票代码 */}
      <View style={st.hmTRowTop}>
        <View style={st.hmTRowTopMain}>
          <Text style={[st.hmTNameText, { color: colors.t1 }]}>{h.name}</Text>
          <Text style={st.hmTCode}>{h.code}</Text>
        </View>
      </View>
      {/* 第 2 行 —— 三列标签（可点排序） */}
      <View style={st.hmTRow}>
        <ScalePressable
          onPress={() => onSort('mv')}
          scale={0.94}
          duration={100}
          style={st.hmThCell1st}
        >
          <Text style={st.hmTLabelCell}>市值/数量</Text>
          <SortIcon k="mv" sortKey={sortKey} sortAsc={sortAsc} />
        </ScalePressable>
        <ScalePressable
          onPress={() => onSort('pr')}
          scale={0.94}
          duration={100}
          style={st.hmThCell2}
        >
          <Text style={st.hmTLabelCell}>现价/成本</Text>
          <SortIcon k="pr" sortKey={sortKey} sortAsc={sortAsc} />
        </ScalePressable>
        <ScalePressable
          onPress={() => onSort('dp')}
          scale={0.94}
          duration={100}
          style={st.hmThCell3}
        >
          <Text style={st.hmTLabelCell}>盈亏/盈亏率</Text>
          <SortIcon k="dp" sortKey={sortKey} sortAsc={sortAsc} />
        </ScalePressable>
      </View>
      {/* 第 3/4 行 —— 三列数值 */}
      <View style={st.hmTRow}>
        <View style={st.hmTCell1}>
          <Text style={[st.hmTValue, { color: colors.t1 }]}>
            {mv === undefined ? '--' : num(mv)}
          </Text>
          <Text style={st.hmTSub}>{h.qty.toLocaleString('en-US')}</Text>
        </View>
        <View style={st.hmTCell2}>
          <Text style={[st.hmTValue, { color: colors.t1 }]}>{num(price)}</Text>
          <Text style={st.hmTSub}>{num(h.cost)}</Text>
        </View>
        {/**
         * ⭐⭐⭐ **2026-11-29** —— 盈亏 / 盈亏率**直接显示老后端的值**。
         *
         * 后端没给（`undefined`）⇒ 显示 `--` ⇒ **不编数字**。
         */}
        <View style={st.hmTCell3}>
          <Text style={[st.hmTValue, { color: c }]}>
            {profit === undefined ? '--' : `${profit >= 0 ? '+' : ''}${num(profit)}`}
          </Text>
          <Text style={[st.hmTSub, { color: c }]}>
            {profitPct === undefined ? '--' : `${profitPct >= 0 ? '+' : ''}${num(profitPct)}%`}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ *
 * 排序图标（原型 `.srt`）—— 模块级组件，避免在渲染期创建
 * ------------------------------------------------------------------ */

/**
 * 排序图标（原型 `.srt`）—— 模块级组件，避免在渲染期创建
 *
 * 原型 `样式/components.css` L949-951：
 *   `.srt{ display:inline-block; width:6px; height:9px; margin-left:3px; vertical-align:-1px;
 *         background:linear-gradient(#C3C9D3,#C3C9D3) top/6px 3px no-repeat,
 *                    linear-gradient(#C3C9D3,#C3C9D3) bottom/6px 3px no-repeat;
 *         clip-path:polygon(50% 0,100% 33%,0 33%,0 67%,100% 67%,50% 100%) }`
 *   `.srt.asc{ 上三角 = var(--ac) }`  `.srt.desc{ 下三角 = var(--ac) }`
 *
 * 即：**上三角 + 下三角** 的双向箭头造型（中间 1/3 高度为镂空带），
 * 不是两段矩形。RN 的 `clip-path` 无等价能力 → 用 `react-native-svg` 的
 * `<Path>` 绘制同形多边形（见 0.4.2 能力对照表）。
 */
function SortIcon({
  k,
  sortKey,
  sortAsc,
}: {
  k: 'mv' | 'pr' | 'dp';
  sortKey: 'mv' | 'pr' | 'dp';
  sortAsc: boolean;
}) {
  const { colors } = useTheme();
  const active = sortKey === k;
  /** 未激活时的灰色（原型硬编码 `#C3C9D3`，不随主题变化） */
  const IDLE = '#C3C9D3';
  /** 上三角色：升序激活 → `var(--ac)` */
  const topColor = active && sortAsc ? colors.ac : IDLE;
  /** 下三角色：降序激活 → `var(--ac)` */
  const bottomColor = active && !sortAsc ? colors.ac : IDLE;

  return (
    <Svg width={6} height={9} viewBox="0 0 6 9" style={st.srt}>
      {/* 上三角：polygon(50% 0, 100% 33%, 0 33%) → (3,0) (6,3) (0,3) */}
      <Path d="M3 0 L6 3 L0 3 Z" fill={topColor} />
      {/* 下三角：polygon(0 67%, 100% 67%, 50% 100%) → (0,6) (6,6) (3,9) */}
      <Path d="M0 6 L6 6 L3 9 Z" fill={bottomColor} />
    </Svg>
  );
}

/* ------------------------------------------------------------------ *
 * 单个市场分组（折叠 / 展开 / 排序）
 * ------------------------------------------------------------------ */

function MarketSection({
  m,
  list,
  open,
  onToggle,
  sortKey,
  sortAsc,
  onSort,
}: {
  m: MarketGroup;
  list: Holding[];
  open: boolean;
  onToggle: () => void;
  sortKey: 'mv' | 'pr' | 'dp';
  sortAsc: boolean;
  onSort: (k: 'mv' | 'pr' | 'dp') => void;
}) {
  const { colors, fontScale, up, down } = useTheme();
  const [contentH, setContentH] = useState(0);

  /** 原型 `.hh-arr` 旋转 90deg → -90deg */
  const arrow = useChevron(open);
  /** 原型 `.hh-drop` grid-template-rows .25s */
  const drop = useCollapse(open, contentH, 250);

  /**
   * ⚠️ **2026-11-18** —— 原来的 `handleSort` 包装已删除。
   *
   * 排序按钮从**全局表头下沉到每条持仓**（每行第 2 行的字段标签可点），
   * ⇒ 直接把 `onSort` 透传给 `HoldingRow`，不再需要这层包装。
   */

  return (
    <View style={st.hm}>
      {/* 市场头 */}
      <ScalePressable onPress={onToggle} scale={0.99} duration={120} style={st.hmH}>
        <m.Flag size={18} />
        <Text style={[st.hmTitle, { color: colors.t1, fontSize: 16 * fontScale }]}>
          {m.label} <Text style={st.hmNum}>{m.empty ? '--' : num(m.total)}</Text>
        </Text>
        <Text style={st.hmCur}>{m.key}</Text>
        <Animated.Text style={[st.hmArrow, { color: '#A3ABBA' }, arrow]}>
          ›
        </Animated.Text>
      </ScalePressable>

      {/* 折叠内容：始终挂载，通过 onLayout 测量真实高度 */}
      {/**
       * ⚠️⚠️ **2026-11-19 修复（APK 上持仓折叠点不开）**
       *
       * ## 根因（Yoga 布局死锁，非 JS 逻辑）
       * 外层 `Animated.View` 带**确定的 `height`**（收起时 = 0）。
       * Yoga 计算子节点 flex basis 时，父容器主轴尺寸已确定
       * ⇒ 内层 `hmDropInner` 的 flex basis 被压成父高度（= 0）
       * ⇒ `onLayout` 量到的内容高度**恒为 0** ⇒ `contentH` 永远是 0
       * ⇒ `outputRange: [0, 0]` ⇒ 展开高度恒为 0 ⇒ **点多少次都打不开**。
       *
       * （H5 用 CSS 排版，子元素按内容自然高度 ⇒ 正常。所以只有 APK 有问题。）
       *
       * ## 修复
       * 内层容器改成**绝对定位**（`position:absolute; left/right/top: 0`）——
       * 绝对定位的子节点**不参与父容器高度计算** ⇒ 永远按内容自然高度布局
       * ⇒ `onLayout` 总能量到真实高度 ⇒ `contentH` 正确 ⇒ 折叠可正常开合。
       *
       * ⚠️ 绝对定位相对**最近的非静态祖先**定位 ⇒ 外层 `hmDrop` 必须
       *    是 `position: relative`（下面 `st.hmDrop` 已加）。
       */}
      <Animated.View style={[st.hmDrop, drop]} pointerEvents={open ? 'auto' : 'none'}>
        <View
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            if (h > 0 && Math.abs(h - contentH) > 1) setContentH(h);
          }}
          style={st.hmDropInner}
        >
          {/* 汇总 */}
          <View style={st.hmS}>
            <View style={st.hmSItem}>
              <Text style={st.hmSLabel}>持仓市值</Text>
              <Text style={[st.hmSValue, { color: colors.t1 }]}>
                {m.empty ? '--' : num(m.marketValue)}
              </Text>
            </View>
            {/**
             * ⭐⭐⭐ **2026-11-18 用户需求** —— 「当日盈亏」**接后端的 `todayProfit`**。
             *
             * ## 后端口径（实测 `GET /fund/positions`）
             *
             * ```json
             * // 单条持仓
             * { "todayProfit": -760, "todayProfitPct": -4.68, "prevPrice": 16.25 }
             * // 分币种合计
             * "byCcy": [{ "currency": "CNY", "count": 1, "marketValue": 15490,
             *             "profit": 1490, "todayProfit": -760, "todayProfitCNY": -760 }]
             * ```
             *
             * ⚠️ **之前的问题**：这一格填的是 `m.profit`（**总盈亏** 1490）
             *    ⇒ 与资产卡「当日盈亏」（-760）**自相矛盾**。
             *
             * ⇒ 现在统一取 `m.today`（= `balances[c].today`，
             *   优先级：`byCcy[c].todayProfit` → `summary.todayProfit` → 逐条求和）。
             */}
            <View style={[st.hmSItem, { alignItems: 'flex-end' }]}>
              <Text style={st.hmSLabel}>当日盈亏</Text>
              <Text style={[st.hmSValue, { color: m.today >= 0 ? up : down }]}>
                {m.empty ? '--' : `${m.today >= 0 ? '+' : ''}${num(m.today)}`}
              </Text>
            </View>
          </View>

          {/**
           * ⭐⭐ **2026-11-18 用户需求** —— **删除全局表头**。
           *
           * 原因：改成「每条持仓自带标签的 4 行卡片」后，
           * 全局表头会与每行的标签**重复**（每个字段名出现两次）⇒ 冗余。
           *
           * ⚠️ 排序能力**下沉到每一行**（每个持仓的第二行标签都可点排序）。
           */}

          {/* 持仓行 —— 无后端数据时显示诚实空状态 */}
          {list.length === 0 ? (
            <View style={st.hmEmpty}>
              <Text style={[st.hmEmptyText, { color: colors.t3 }]}>
                {m.empty ? '暂无持仓' : '暂无持仓数据'}
              </Text>
            </View>
          ) : (
            list.map((h) => (
              <HoldingRow
                key={h.code}
                h={h}
                sortKey={sortKey}
                sortAsc={sortAsc}
                onSort={onSort}
              />
            ))
          )}
        </View>
      </Animated.View>
    </View>
  );
}

export function OpenScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const { showToast } = useToast();
  /**
   * ⚠️ **2026-11-18 用户需求** —— 默认展示 **A股（CNY）**。
   *
   * 币种 ↔ 市场一一对应：`CNY` = A股、`HKD` = 港股、`USD` = 美股。
   */
  const [cur, setCur] = useState<Cur>('CNY');
  const [holdTab, setHoldTab] = useState<'pos' | 'ord'>('pos');
  /**
   * ⚠️ **2026-11-18 用户需求** —— 展开状态**由持仓决定**。
   *
   * - **有持仓**的市场 ⇒ **自动展开**
   * - **无持仓**的市场 ⇒ **自动收起**
   * - 用户手动点开/收起 ⇒ 记入本表（覆盖自动判定）
   *
   * ⇒ 存的是**用户手动覆盖值**（`undefined` = 未覆盖 ⇒ 走自动判定）。
   */
  const [expandedOverride, setExpandedOverride] = useState<Record<string, boolean | undefined>>({});
  const [sortKey, setSortKey] = useState<'mv' | 'pr' | 'dp'>('mv');
  const [sortAsc, setSortAsc] = useState(true);

  const opened = useAppStore((s) => s.account.opened);
  const logged = useAppStore((s) => s.user.logged);
  /** 订单列表（用户需求 6 —— mock 模式下已有数据） */
  const orders = useAppStore((s) => s.orders);
  /** 撤单（走真实后端） */
  const cancelOrder = useAppStore((s) => s.cancelOrder);

  /** 受限功能守卫（对应原型 `needAcct()` / `needLogin()`） */
  const guardAccount = useAccountGuard('account');
  const guardLogin = useAccountGuard('login');

  /**
   * ⚠️ **2026-11-14 P1-1 修复** —— 资产页也要拉**真实订单**。
   *
   * 之前 `OpenScreen` 只调 `useRemoteFunds()`（钱包 / 持仓），
   *   订单只在进过「我的订单」页之后才有 ⇒
   *   **资产页首次进来「当日订单」恒为空**。
   *
   * ⇒ 现在直接复用 `useRemoteOrders()`（写入同一个 store，幂等）。
   */
  const { refresh: refreshOrders } = useRemoteOrders();

  /**
   * ⚠️ **2026-11-23 用户需求** —— 「费用明细」**只在费用明细页显示**。
   *
   * 之前这里拉当日费用（`useRemoteTodayFees()`）并显示在资产卡右下角
   * ⇒ 在**其它页面也能看到费用数字** ⇒ 用户要求隐藏。
   *
   * ⇒ 资产页**不再拉**当日费用，也不再显示费用入口；
   *    费用只在 `FeeDetailScreen`（费用明细页）里查看。
   */

  /**
   * ⚠️ **2026-11-14 P1-1 修复** —— 当日订单补「撤单」按钮。
   *
   * 原型 `index.html` L1986 明确有：
   *   `o.st==='已报'||o.st==='待审核'` 时显 `<i class="mini">撤单</i>`
   * ⇒ 之前资产页**没有**撤单入口，用户想撤单必须切到「我的订单」页。
   *
   * 与 `MyOrdersScreen` 一致：先调后端 `POST /trade/orders/{id}/cancel`，
   * 成功后才改本地 store，失败提示并刷新列表。
   */
  const handleCancelOrder = useCallback(
    async (o: OrderItem) => {
      try {
        await api.trade.cancelOrder(o.id);
        cancelOrder(o.id);
        showToast('撤单成功');
        refreshOrders();
      } catch (e) {
        const msg = e instanceof api.ApiError ? e.message : '撤单失败，请稍后重试';
        showToast(msg);
      }
    },
    [cancelOrder, refreshOrders, showToast],
  );

  /**
   * ⚠️ **后端接入** —— 拉取真实钱包 / 持仓 / 汇率。
   *
   * 数据写入 `src/data/funds.ts` 的 `WALLET` / `HOLDINGS`，
   * 下面直接读取即拿到真实数据。
   *
   * ⭐ **2026-11-16 P0** —— 暴露 `refresh`，配合**下拉刷新**。
   *
   * 之前没有 `RefreshControl` ⇒ 首次拉取失败（token 还没恢复 ⇒ 40100）
   * 时用户只能杀进程重开才能看到持仓。
   */
  const { refresh: refreshFunds } = useRemoteFunds();
  /**
   * ⚠️⚠️ **2026-11-19 修复（APK 下拉刷新拉不动）** —— 刷新圈状态**独立管理**。
   *
   * ## 根因
   *
   * 之前写的是 `refreshing={fundsLoading}`，即把 `RefreshControl` 的
   * `refreshing` 绑定到 `useRemoteFunds` 的**全局 loading**：
   *
   * - `useRemoteFunds` 的 `loading` **初始值就是 `true`**；
   * - 而 `load()` 里的 `fetchWallet` / `fetchPositions` **没有超时**；
   * - 安卓 `SwipeRefreshLayout` 在 `refreshing === true` 时会
   *   **吞掉下拉手势**（转圈显示着，但怎么拉都不触发），
   *   且 `loading` 只要卡在 `true` 就**永远拉不动**。
   *
   * H5 上 `react-native-web` 的 RefreshControl 表现不同 ⇒ 只有 APK 有问题。
   *
   * ## 修复
   *
   * - 刷新圈改为**本页局部 state** `pullRefreshing`；
   * - 只有用户**主动下拉**时才置 `true`；
   * - 刷新结束（或超时 12s）必定置 `false` ⇒ 永远不会卡死。
   */
  const [pullRefreshing, setPullRefreshing] = useState(false);

  /**
   * ⚠️⚠️ **2026-11-19** —— 下拉刷新处理器（**带超时兜底**）。
   *
   * ## 为什么必须自己管 `pullRefreshing`
   *
   * 安卓 `SwipeRefreshLayout` 在 `refreshing === true` 时会吞掉下拉手势。
   * ⇒ `refreshing` **只能**由本页的 `pullRefreshing` 控制，
   *   且**必须保证一定会被置回 `false`**。
   *
   * `refreshFunds()` / `refreshOrders()` 内部走 `api.fund.fetchWallet()` 等，
   * **后端不响应时 promise 永不 resolve** ⇒ 若直接 `await`，刷新圈会永久转。
   *
   * ⇒ 这里加 12s 超时兜底，保证刷新圈一定会停。
   */
  const handlePullRefresh = useCallback(() => {
    setPullRefreshing(true);
    const done = () => setPullRefreshing(false);
    const timer = setTimeout(done, 12000);
    Promise.all([
      Promise.resolve(refreshFunds()).catch(() => undefined),
      Promise.resolve(refreshOrders()).catch(() => undefined),
    ])
      .catch(() => undefined)
      .then(() => {
        clearTimeout(timer);
        done();
      });
  }, [refreshFunds, refreshOrders]);

  /**
   * ⭐⭐⭐ **2026-12-02 P0 —— 页面重新聚焦时**重拉持仓**。
   *
   * ## 症状（用户反馈 2026-12-02）
   *
   * > 「为什么可以卖出了票之后，再持仓分布这里依旧有数据」
   *
   * H5 刷新一下就消失 ⇒ **后端数据是对的**，是前端**没重新拉**。
   *
   * ## 根因
   *
   * `HOLDINGS` 是 `src/data/funds.ts` 里的**静态数组**（`applyRemotePositions`
   * 原地改写）⇒ 只有重新执行 `GET /fund/positions` 才会更新。
   *
   * 而本页原来只在**挂载时**拉一次（`useRemoteFunds()` 的 `useEffect`）
   * + 用户**手动下拉**才拉 ⇒ 用户从交易弹层 `goBack()` 回来时，
   * 页面**既没重新挂载、也没下拉** ⇒ 持仓还是卖出前那份。
   *
   * ## 修法
   *
   * 用 `useFocusEffect` ⇒ **每次页面重新获得焦点都重拉一次**。
   *
   * ⚠️ **为什么用 `useFocusEffect` 而不是 `useEffect`**：
   * `useEffect` 只在**挂载**时跑一次 ⇒ `goBack()` 回来**不会**重跑。
   * `useFocusEffect` 在**每次聚焦**时跑（首次也会）⇒ 正好覆盖这个场景。
   *
   * ⚠️ **为什么不在 `useEffect` 里加 `navigation` 监听**：
   * `useFocusEffect` 是官方推荐写法，且自带 **cleanup**（离开页面自动取消）
   * ⇒ 不会泄漏监听。
   *
   * ⚠️ **跳过首次聚焦**（2026-12-02）——
   * `useFocusEffect` **首次挂载也会跑**，而 `useRemoteFunds()` 的 `useEffect`
   * **同一时刻也在拉** ⇒ 首屏会**重复发一遍**钱包 + 持仓请求。
   * ⇒ 用 `firstFocus` 标记跳过第一次 ⇒ 只在**真正重新聚焦**时拉。
   *
   * ⚠️ **只覆盖「从二级页返回」，不覆盖「切 Tab」** ——
   * 5 个一级 Tab 是**常驻挂载**（`display:none` 隐藏，见 `RootNavigator`）
   * ⇒ 切 Tab **不是** focus 变化 ⇒ `useFocusEffect` 不会触发。
   * ⇒ 切 Tab 回来的刷新，靠 `TradeScreen` 卖出后的**主动重拉**（主力）
   *    + 用户**下拉刷新**（兜底）。
   *
   * ⚠️ **副作用**：
   * 每次从二级页返回都会发 2 个请求（钱包 + 持仓）。
   * 行情轮询本来就是 8 秒一次 ⇒ 这个量级可以接受。
   */
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      /**
       * ⚠️ 首次聚焦跳过 —— 挂载时 `useRemoteFunds()` 已经在拉了。
       */
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void refreshFunds().catch(() => undefined);
    }, [refreshFunds]),
  );

  /**
   * ⭐⭐⭐ **2026-12-02 P0 —— Tab **切回来**时**重拉资金**（资产页核心需求）。
   *
   * ## 为什么 `useFocusEffect` 不够
   *
   * 5 个一级 Tab 是**常驻挂载**（`display:none` 隐藏，见 `RootNavigator`）
   * ⇒ 切 Tab **不是** focus 变化 ⇒ `useFocusEffect` **不会触发**。
   *
   * ⇒ 用户「切到别的 Tab → 卖完票 → 切回资产」⇒ 数字还是旧的。
   *
   * ## 为什么**不做轮询**
   *
   * 老后端（PHP + MySQL）**扛不住高频轮询**（2026-12-02 实测）：
   *
   * | 场景 | avg | p95 | max |
   * |---|---|---|---|
   * | 单次请求 | **111ms** | — | 162ms |
   * | 20 并发（≈ 4 QPS） | **109ms** | — | 179ms |
   * | **50 客户端轮询（≈ 3.3 QPS）** | **713ms** ⬆ | **1269ms** | **8732ms** ⬆ |
   *
   * ⇒ 50 客户端时平均耗时涨 **6.4 倍**、最慢 **8.7 秒** ⇒ **绝对不能轮询**。
   *
   * ## 现在的策略（安全）
   *
   * **只在「用户切回资产 Tab」时拉一次** ⇒
   * - 用户停留本页不动 ⇒ **0 请求**（不烧流量 / 电池）
   * - 用户频繁切 Tab ⇒ 请求量 = 切 Tab 次数（远低于轮询）
   */
  const tabVisible = useTabVisible();
  /**
   * ⚠️ **只记录「可见性变化」** —— 用 `useRef` 存上一次的值，
   *    避免首次渲染就触发一次多余请求。
   */
  const wasVisible = useRef(tabVisible);
  useEffect(() => {
    if (isAuditMode()) return;
    /**
     * ⚠️ 从「不可见」→「可见」⇒ 用户切回来了 ⇒ 拉一次。
     */
    if (tabVisible && !wasVisible.current) {
      void refreshFunds().catch(() => undefined);
    }
    wasVisible.current = tabVisible;
  }, [tabVisible, refreshFunds]);

  /** ⚠️ **资金版本号** —— 资金到位后触发重算 */
  const fundsVersion = useFundsVersion();
  /** ⚠️ **行情版本号** —— 后端真实价到位后触发重算 */
  const quotesVersion = useQuotesVersion();

  /**
   * 持仓（由 `/fund/positions` 写入 `HOLDINGS`）→ 补上行情（`ALL_QUOTES`）。
   *
   * ⚠️ `ALL_QUOTES` 被后端行情**原地覆盖** ⇒ 必须依赖 `quotesVersion` 才会重算。
   *
   * ⭐ **2026-11-17** —— **现价三级兜底**（修「持仓有数据但页面全 0」）：
   *   ① 行情表 `findQuote(code).p`（实时、最准）
   *   ② 后端 `currentPrice`（`/fund/positions` 直接给，**行情表没覆盖时用这个**）
   *   ③ 0（都没有 ⇒ 显示 `--`，不是假的 0.00）
   *
   * ## 为什么必须有 ②
   *
   * 持仓标的**可能不在行情表里**：新股上市前 / 配售转持仓 / 停牌 / 行情源未覆盖。
   * 此时 `findQuote()` 返回 `undefined` ⇒ 原实现 `price = 0`
   * ⇒ 市值 0、盈亏 0 ⇒ **用户看到「持仓列表在、但数字全是 0」= 不显示**。
   */
  const holdings: Holding[] = useMemo(() => {
    return HOLDINGS.map((h) => {
      const q = findQuote(h.code);
      const mkt = h.market;
      const lock = HOLDING_LOCKS[h.code];
      /**
       * ⭐⭐⭐ **2026-11-29 修复 —— 现价优先用**老后端**的 `currentPrice`**。
       *
       * > 用户原话：「持仓分布，就拿老后端数据，前端做什么计算呢？」
       *
       * ## 为什么（实测数据）
       *
       * 老后端 `/fund/positions` 给的 `000062`：
       * ```json
       * { "qty": 100, "cost": 18.40, "currentPrice": 16.73,
       *   "marketValue": 1673, "profit": -167, "profitPct": -9.08 }
       * ```
       * ⇒ **自洽**：`16.73 × 100 = 1673` = `marketValue`，
       *    `1840 - 167 = 1673` ⇒ 盈亏也对得上。
       *
       * ⚠️ **之前用行情表的 `q.p`**（`q?.p ?? h.price`）
       *    ⇒ 行情表里是**旧价 18.40**（恰好等于成本价）
       *    ⇒ 页面显示「现价 18.40 / 成本 18.40」⇒ **看起来没亏**
       *    ⇒ 但下面显示「市值 1,673.00、盈亏 -167.00」⇒ **前后自相矛盾**。
       *
       * ⇒ 现在：**老后端的 `currentPrice` 优先**（与市值/盈亏同源同口径），
       *    行情表只作兜底。
       */
      const price = h.price ?? q?.p ?? 0;
      /**
       * ⭐⭐ **2026-11-18 修复 —— 昨收三级兜底（修「当日盈亏恒为 0」）**
       *
       * ## 根因
       *
       * 原实现：`prev = q?.prev ?? q?.p ?? h.prev ?? h.price ?? 0`
       *
       * - 后端 CN/HK 的 `prev` **常常等于 `p`**（昨收写成了最新价）
       *   ⇒ `q?.prev` 命中但**是错的**（`prev === price`）；
       * - `/fund/positions` **不返回 `prevClose`** ⇒ `h.prev` 是 `undefined`；
       * - 行情表没补拉到位 ⇒ `q` 是 `undefined` ⇒ 全落空。
       * ⇒ 任何一处 ⇒ `prev === price` ⇒ `(price - prev) * qty === 0`
       *   ⇒ **「当日盈亏」永远显示 0.00**。
       *
       * ## 修复
       *
       * ① **后端 `change`（= 涨跌幅 %）反推昨收** —— `calcChange()` 已封装：
       *    `prev` 坏了（`prev === p`）时用 `change` 反推真实昨收；
       * ② 行情表 `prev`（可信时）；
       * ③ 后端 `currentPrice`（最后兜底，至少不是 0）。
       */
      const prevGuess = q?.prev ?? 0;
      /**
       * 昨收（用 `change` 修正过）
       *
       * ⭐⭐ **2026-11-18** —— **后端 `prevPrice` 优先**（最权威）。
       *
       * 后端 v3.2 实测 `prevPrice: 16.25`（昨收），
       * 与 `currentPrice: 15.49` / `todayProfit: -760` 完全自洽
       * ⇒ `(15.49 - 16.25) × 1000 = -760` ✅
       *
       * ⇒ 行情表反推只在**后端没给**时兜底。
       */
      const prev = (() => {
        /** ① 后端 `prevPrice`（最权威） */
        if (h.prev !== undefined && h.prev > 0) return h.prev;
        if (q) {
          const { pct } = calcChange(q.p ?? price, prevGuess, q.change);
          /** `change` 反推出的涨跌幅 ⇒ 昨收 = 现价 − 涨跌额 */
          const amt = (q.p ?? price) * (pct / 100);
          const derived = (q.p ?? price) - amt;
          /** 反推结果不合理（差 50% 以上）⇒ 不用 */
          if (derived > 0 && Math.abs(derived - prevGuess) / (prevGuess || derived) < 0.5) {
            return derived;
          }
          if (prevGuess > 0) return prevGuess;
        }
        return h.price ?? 0;
      })();
      return {
        code: h.code,
        name: q?.name ?? h.name,
        mkt,
        cur: CUR_MKT[mkt],
        qty: h.qty,
        cost: h.cost,
        price,
        prev,
        /** ⭐ 后端算好的数值（行情表缺该标的时兜底显示） */
        marketValue: h.marketValue,
        profit: h.profit,
        profitPct: h.profitPct,
        dayProfit: h.dayProfit,
        dayProfitPct: h.dayProfitPct,
        lockedQty: lock?.lockedQty ?? 0,
        unlockDate: lock?.unlockDate ?? null,
      };
    });
  }, [fundsVersion, quotesVersion]);

  /**
   * ⭐⭐ **2026-11-18** —— 全部持仓是否**只属于一个市场**。
   *
   * ## 为什么需要
   *
   * 后端 `GET /fund/positions` 的 `summary` 是**全局合计**（跨市场、跨币种）：
   * ```json
   * { "marketValue": 468380, "profit": 363720, "profitPct": 347.53,
   *   "lockedQty": 1000, "unpriced": 0 }
   * ```
   * - `marketValue` = 持有总市值
   * - `profit` = 总盈亏
   * - `profitPct` = 总盈亏率
   * - `lockedQty` = 总待解锁持仓（股）
   * - `unpriced` = 没拿到现价的持仓数（**不参与**上面三项合计）
   *
   * ⇒ 只有当**全部持仓同属一个市场**时，`summary` 才与该币种/市场口径一致，
   *    这时可以直接用它做权威值；多市场时前端按 `positions[].profit` 分市场汇总。
   */
  const singleMarket = useMemo<'CN' | 'HK' | 'US' | null>(() => {
    if (!holdings.length) return null;
    const set = new Set(holdings.map((h) => h.mkt));
    return set.size === 1 ? ([...set][0] as 'CN' | 'HK' | 'US') : null;
  }, [holdings]);

  /**
   * 各币种资产汇总 —— **由持仓 + 行情 + 钱包实时计算**（不再写死）。
   *
   * 口径（与原型 `asTab` 一致）：
   *   - 市值 / 盈亏 / 当日盈亏：按持仓所属市场的币种原币计算后求和
   *   - 可用 = 该币种钱包**可用余额**（后端 `available`）
   *   - **可取 = 可用 − 冻结**（原型 `thWithdrawable`）
   *   - 总资产 = 市值 + 可用
   */
  const balances = useMemo<Record<Cur, Balance>>(() => {
    const out = {} as Record<Cur, Balance>;
    for (const c of CURRENCIES) {
      const rows = holdings.filter((h) => h.cur === c);
      /**
       * ⭐⭐⭐ **2026-11-29 修复 —— 汇总按「持仓自身币种」分组，
       * 数值全部来自**老后端每条持仓的字段**，前端不做任何计算。
       *
       * > 用户原话：「持仓分布，就拿老后端数据，前端做什么计算呢，干嘛要计算呢？」
       *
       * ## 为什么不能盲信 `summary.byCcy`
       *
       * 老后端实测（测试账号）：
       * ```json
       * "positions": [{ "code": "000062", "market": "", "currency": "",
       *                  "qty": 100, "marketValue": 1673, "profit": -167, "profitPct": -9.08 }],
       * "summary": { "marketValue": 1673, "profit": -167, "profitPct": -9.08,
       *               "byCcy": [{ "currency": "HKD", "count": 1, "marketValue": 1673, "profit": -167 }] }
       * ```
       *
       * ⚠️ **后端把一笔 A 股仓位标成了 `HKD`**（`000062` 是深交所股票）
       *    ⇒ 前端若按 `byCcy[].currency` 分组
       *    ⇒ 这笔钱会**串到「港股 HKD」组**里
       *    ⇒ 页面上「港股 51,673.00 HKD / 持仓市值 1,673.00」**全是错的**
       *    （而 A 股组却只有 9,142.30）。
       *
       * ⇒ 现在：**以持仓自身的市场（`h.mkt` ⇒ `h.cur`）分组**，
       *    数值取**老后端每条持仓的 `marketValue` / `profit` / `dayProfit`** 求和
       *    （只是**加法**，不做任何价格/成本计算）。
       */
      const marketValue = rows.reduce((s, h) => s + (h.marketValue ?? 0), 0);
      /**
       * ⭐⭐⭐ **2026-11-19 用户需求 —— 「总盈亏」直接按后端字段显示**
       *
       * ## 后端口径（实测 `GET /fund/wallet` 的 `data.pnl`）
       *
       * ```json
       * "pnl": {
       *   "floating": 1490,          // 浮动盈亏（持仓未卖出）
       *   "realized": 358267.91,     // 已实现盈亏（卖出兑现，已扣手续费）
       *   "total": 359757.91,        // 总盈亏 = 浮动 + 已实现
       *   "totalCNY": 359757.91,
       *   "floatByCcy": { "CNY": 1490 },
       *   "realizedByCcy": { "CNY": { "gross":358620, "sellFee":352.09,
       *                                "net":358267.91, "symbols":2 } }
       * }
       * ```
       *
       * ## 取值（**直接按字段**，不做多级回退）
       *
       * - `floatByCcy[币种]` ⇒ 该市场浮动盈亏；
       * - `realizedByCcy[币种].net` ⇒ 该市场已实现盈亏（已扣手续费）；
       * - 两者相加 ⇒ 该市场「总盈亏」。
       *
       * ⚠️ **之前的问题**：用的是 `positions.summary.profit` = **1490**（**只有浮动**）
       *    ⇒ 漏掉卖出已兑现的 **358267.91** ⇒ 数字严重偏小。
       *
       * ⚠️ 后端**没给** `pnl` ⇒ 回退 `positions.summary`（兼容旧后端）。
       */
      const hasPnl = WALLET_PNL.hasData;
      /**
       * ⭐⭐⭐ **2026-11-29** —— 汇总盈亏**直接用老后端每条持仓的 `profit` 求和**。
       *
       * 优先级：
       * 1. `pnl.floatByCcy[币种] + pnl.realizedByCcy[币种].net`（总盈亏 = 浮动 + 已实现）
       * 2. 老后端每条持仓的 `profit` 求和（**按持仓自身币种分组**，
       *    避开后端 `byCcy` 把 A 股标成 HKD 的 bug）
       */
      const profit = hasPnl
        ? (WALLET_PNL.floatByCcy[c] ?? 0) + (WALLET_PNL.realizedByCcy[c] ?? 0)
        : rows.reduce((s, h) => s + (h.profit ?? 0), 0);
      /**
       * ⭐⭐ **2026-11-18 修复 —— 当日盈亏汇总恒为 0**
       *
       * 原实现：`(h.price - h.prev) * h.qty`
       * ⇒ `h.prev` 若等于 `h.price`（后端 CN/HK 的 `prev` 常写成最新价）
       *   或为 `undefined`（`/fund/positions` 不返回 `prevClose`）
       *   ⇒ 汇总恒为 0 ⇒ **资产卡「当日盈亏」也是 0**。
       *
       * ⇒ 现在 `h.prev` 已在 `holdings` 里用后端 `change` 反推修正过
       *   ⇒ `(h.price - h.prev) * h.qty` 就是对的。
       */
      /**
       * ⭐⭐⭐ **2026-11-18 用户需求 —— 「当日盈亏」接后端的数字**
       *
       * ## 后端口径（实测 `GET /fund/positions`）
       *
       * ```json
       * // 单条持仓
       * { "todayProfit": -760, "todayProfitPct": -4.68, "prevPrice": 16.25 }
       * // 汇总
       * "summary": { "todayProfit": -760, "todayProfitCNY": -760,
       *              "byCcy": [{ "currency": "CNY", "count": 1, "marketValue": 15490,
       *                          "profit": 1490, "todayProfit": -760, "todayProfitCNY": -760 }] }
       * ```
       *
       * ## 取值优先级
       *
       * 1. **`summary.byCcy`** 里对应币种的 `todayProfit`（**最准** —— 已是本币种口径）；
       * 2. **单一市场** ⇒ `summary.todayProfit`（后端权威合计）；
       * 3. 兜底 ⇒ 按 `positions[].todayProfit` 逐条求和；
       * 4. 后端完全没给 ⇒ 前端自算 `(price - prev) * qty`（历史行为）。
       *
       * ⚠️ **之前的问题**：前端只读 `dayProfit`（旧字段名）⇒ 后端 v3.2 的
       *    `todayProfit` 永远读不到 ⇒ 只能自算 ⇒ 显示 -724.46（而后端是 -760）。
       */
      /**
       * ⭐⭐⭐ **2026-11-29** —— 当日盈亏**直接用老后端每条持仓的 `todayProfit` 求和**。
       *
       * ⚠️ **不再用 `summary.byCcy`** —— 后端把 A 股仓位标成了 `HKD`
       *    ⇒ 按 `byCcy[].currency` 取值会**串到港股组**。
       *    ⇒ 改为**按持仓自身币种分组**求和老后端的 `todayProfit`。
       */
      const today = rows.reduce((s, h) => s + (h.dayProfit ?? 0), 0);
      const cash = WALLET[c] ?? 0;
      /**
       * ⭐⭐ **2026-11-18** —— 总盈亏率。
       *
       * - 单一市场 ⇒ 用后端 `summary.profitPct`（权威）；
       * - 多市场 ⇒ 按「本币种盈亏 / 本币种成本总额」自算。
       *
       * ⚠️⭐ **2026-11-19** —— 用 `pnl`（总盈亏 = 浮动 + 已实现）时**不显示盈亏率**。
       *
       * 后端 `pnl` **没有给总盈亏率**（`summary.profitPct` 只是**浮动**部分的率，
       * 例：`1490 / 14000 = 10.64%`）
       * ⇒ 拿它配「总盈亏 359757.91」会**口径矛盾**（2570% 那种）。
       *
       * ⇒ `hasPnl` 时 `profitPct = 0` ⇒ UI 直接不渲染这一行。
       */
      /**
       * ⭐⭐⭐ **2026-11-29** —— 汇总盈亏率**直接用老后端每条持仓的 `profitPct`**。
       *
       * ⚠️ **删掉了** `costTotal` 前端自算分支
       *    （`profit / (cost * qty)` 成本口径不同 ⇒ 结果全错）。
       *
       * ⚠️ **盈亏率不能简单求和** —— 百分比没有可加性
       *    ⇒ 用**后端给的全局 `summary.profitPct`**（后端自己按成本加权算好的）。
       */
      const profitPct = hasPnl
        ? 0
        : singleMarket && rows.length > 0 && HOLDING_SUMMARY.profitPct !== 0
          ? HOLDING_SUMMARY.profitPct
          : rows.length > 0 && rows[0].profitPct !== undefined
            ? rows[0].profitPct
            : 0;
      out[c] = {
        total: marketValue + cash,
        marketValue,
        profit,
        profitPct,
        today,
        available: cash,
        /**
         * ⚠️ **2026-11-14 P2-2 修复** —— 可取资金要**扣掉冻结**。
         *
         * 之前 `withdrawable === available` ⇒ 完全没考虑挂单冻结
         *   ⇒ 用户看到「可取 25000」，实际提现时被后端拒 ⇒ 数字不可信。
         *
         * ⇒ 现在用后端 `wallets[].frozen`（`walletWithdrawable()`）。
         */
        withdrawable: walletWithdrawable(c),
        /** ⭐ v2.8：T+1 在途交收 */
        pendingSettle: walletPendingSettle(c),
        settleAt: WALLET_SETTLE_AT[c] ?? 0,
        /** 无持仓且钱包无余额 ⇒ 无后端数据 */
        empty: rows.length === 0 && cash === 0,
      };
    }
    return out;
  }, [holdings, fundsVersion, singleMarket]);

  const bal = balances[cur];

  /**
   * ⭐ **v2.8** —— 该币种的**资金交收规则文案**（如「港股资金 T+2」）。
   */
  const settleRuleText = useMemo(() => settleRuleTextOf(cur), [cur, fundsVersion]);

  /**
   * 当日订单（用户需求 6）—— 只取**今天**的委托。
   *
   * ⚠️ mock 数据的 `createdAt` 是「当前时间 - N 分钟」，
   *    若跨零点则不属于今天，这里用自然日判断。
   *
   * ⚠️ **2026-11-14 P1-6 修正** —— 必须用 `toMs()` 归一后再比较。
   *   后端 `GET /trade/orders` 的 `createdAt` 是**秒级**时间戳
   *   ⇒ 直接拿 `o.createdAt`（秒）跟 `start.getTime()`（毫秒）比
   *   ⇒ 结果恒为 `false` ⇒ **「当日订单」永远是空的**。
   */
  const todayOrders = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const startMs = start.getTime();
    return orders.filter((o) => {
      const ms = toMs(o.createdAt);
      return ms > 0 && ms >= startMs;
    });
  }, [orders]);

  /**
   * ⚠️ **2026-11-18 用户需求** —— **当日订单跟随当前市场/币种**。
   *
   * 币种 ↔ 市场一一对应：`CNY` = A股、`HKD` = 港股、`USD` = 美股。
   * ⇒ 顶部队选 `CNY` 时，「当日订单」只显示 **A股** 的委托。
   *
   * ⚠️ 后端 `GET /trade/orders` 返回的订单带 `market` 字段（`CN` / `HK` / `US`）。
   */
  const curMkt: MarketKey = cur === 'CNY' ? 'CN' : cur === 'HKD' ? 'HK' : 'US';
  const todayOrdersOfCur = useMemo(
    () => todayOrders.filter((o) => o.market === curMkt),
    [todayOrders, curMkt],
  );

  /**
   * ⚠️ **2026-11-14 P1-2 修复** —— 「当日订单 (待成交数 / 总数)」角标。
   *
   * 原型 `index.html` L1985：
   *   `当日订单 <small>(${pend}/${O.length})</small>` —— `pend` 是**待成交数**。
   *
   * 之前 RN 写成 `({todayOrders.length}/{todayOrders.length})`
   * ⇒ 两个数字永远相等 ⇒ 角标**零信息量**。
   *
   * ⇒ 现在按原型口径：待成交 = `pending` + `reviewing`（未成交的在途委托）。
   */
  const todayPendingCount = useMemo(
    () =>
      todayOrdersOfCur.filter((o) => o.status === 'pending' || o.status === 'reviewing').length,
    [todayOrdersOfCur],
  );

  /** 按市场分组持仓 */
  const grouped = useMemo(() => {
    /**
     * ⚠️⚠️ **2026-11-17 加固** —— 不能因为一个脏 `market` 值就崩掉整个资产页。
     *
     * 原来：
     * ```ts
     * const map = { CN: [], HK: [], US: [] };
     * holdings.forEach((h) => { map[h.mkt].push(h); });   // ← undefined.push ⇒ TypeError
     * ```
     * ⇒ 一个非法 market ⇒ **持仓分布 Tab 整块空白**（后端明明有数据）。
     *
     * ⇒ 现在：非法 market 归到 `CN`（与 `normMarket` 同口径），
     *    并且用可选链兜底，**永不抛异常**。
     */
    const map: Record<string, Holding[]> = { CN: [], HK: [], US: [] };
    holdings.forEach((h) => {
      const key = h.mkt === 'HK' || h.mkt === 'US' || h.mkt === 'CN' ? h.mkt : 'CN';
      (map[key] ?? map.CN).push(h);
    });
    return map;
  }, [holdings]);

  /**
   * 各市场分组汇总 —— **由持仓实时算**（不再写死 `MKTS`）。
   */
  const mkts = useMemo<MarketGroup[]>(() => {
    const defs: {
      key: Cur;
      mkt: 'CN' | 'HK' | 'US';
      label: string;
      Flag: React.ComponentType<{ size?: number }>;
    }[] = [
      { key: 'CNY', mkt: 'CN', label: 'A股', Flag: 中国 },
      { key: 'HKD', mkt: 'HK', label: '港股', Flag: 香港 },
      { key: 'USD', mkt: 'US', label: '美股', Flag: 美国 },
    ];
    return defs.map((d) => {
      const b = balances[d.key];
      const rows = holdings.filter((h) => h.mkt === d.mkt);
      return {
        ...d,
        total: b.marketValue + (WALLET[d.key] ?? 0),
        marketValue: b.marketValue,
        profit: b.profit,
        today: b.today,
        /** 该市场无持仓且钱包无余额 */
        empty: rows.length === 0 && (WALLET[d.key] ?? 0) === 0,
      };
    });
    /**
     * ⚠️ **2026-11-16** —— 补上 `holdings` 依赖。
     *
     * 之前只有 `[balances, fundsVersion]` ⇒ `holdings` 变化时
     * （比如某只票被清仓）`rows.length === 0` 的判定不会重算
     * ⇒ 「该市场无持仓」的空状态提示会**停留在旧值**。
     */
  }, [balances, fundsVersion, holdings]);

  /** 排序（由 MarketSection 内部维护排序状态，这里按当前排序返回） */
  const sortHoldings = (list: Holding[]) => {
    const sorted = [...list];
    sorted.sort((a, b) => {
      let va: number;
      let vb: number;
      if (sortKey === 'mv') {
        /**
         * ⭐⭐⭐ **2026-11-29** —— 市值排序也用**老后端的** `marketValue`。
         *
         * 之前用 `a.price * a.qty` 前端自算 ⇒ 与显示的市值**口径不一致**
         * ⇒ 用户看到「显示的是后端市值，排序却是按自算的」⇒ 排序看着是乱的。
         */
        va = a.marketValue ?? 0;
        vb = b.marketValue ?? 0;
      } else if (sortKey === 'pr') {
        va = a.price;
        vb = b.price;
      } else {
        va = a.profit ?? 0;
        vb = b.profit ?? 0;
      }
      return sortAsc ? va - vb : vb - va;
    });
    return sorted;
  };

  /** 切换排序 */
  const onSort = (k: 'mv' | 'pr' | 'dp') => {
    if (k === sortKey) {
      setSortAsc((v) => !v);
    } else {
      setSortKey(k);
      setSortAsc(true);
    }
  };

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      {/* ---------------- 导航栏 ---------------- */}
      {/**
       * ⚠️ 用户需求 2：未开户时**不要**显示顶部「开户」标题
       *    （让开户图占满整屏直到底部标签栏）。
       *    已开户时才显示「资产」导航栏。
       */}
      {opened ? (
      /**
       * ⚠️ 安卓 edge-to-edge：状态栏区域在页面根视图内，
       *    这里必须补 `backgroundColor: colors.card`，
       *    否则状态栏那一条会露出 `colors.bg`（灰），
       *    与下方导航栏（白）形成一条**灰色断层**。
       */
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <View style={st.nav}>
          <Text style={[st.navTitle, { color: colors.t1, fontSize: FONT_SIZE.titleLg * fontScale }]}>
            资产
          </Text>
          <View style={st.navRight}>
            {/**
             * 原型 `20261102.html` `renderOpen()` L1558-1561：
             *   已开户：`nv.innerHTML='资产<span class="rt th-rt">…客服…站内信…</span>'`
             *   未开户：`nv.textContent='开户'` —— **没有右侧图标**
             * ⇒ 未开户时隐藏客服 / 站内信入口。
             *
             * 原型 `组件/资产/36_资产页导航.html`：
             *   `<i onclick="openFeat('在线客服')" title="在线客服"><svg viewBox="0 0 24 24" width="22" height="22"
             *      fill="none" stroke="currentColor" stroke-width="2" ...></svg></i>`
             *   `<i data-mail="" onclick="openFeat('消息')" title="站内信" data-n="4"><svg width="22" height="22" ...></svg></i>`
             * —— 线性描边 SVG（22×22，`stroke:currentColor`），**不是 Emoji**。
             * 样式 `components.css` L910：`.th-rt{ display:flex; gap:14px; align-items:center; height:44px }`
             * L912：`#app[data-theme=dark] .th-rt i{ color:#E6EEFA }`
             */}
            {opened ? (
              <>
            <ScalePressable
              onPress={() => navigation.navigate('CustomerServiceWeb')}
              scale={0.88}
              duration={150}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="在线客服"
            >
              <Common客服 size={22} color={colors.isDark ? '#E6EEFA' : '#2A2E37'} />
            </ScalePressable>
            {/**
             * ⚠️ **2026-11-14 P1-3 修复** —— 站内信角标改用 `MailButton`。
             *
             * 之前这里写死 `<MailBadge count={4} />`
             * ⇒ 没消息也显示 4（内测反馈过的「没有信息却显示数字」），
             *   且与「市场 / 我的」两个 Tab 的角标口径不一致
             *   （那两处用 `MailButton` ⇒ 后端权威 `unreadCount`）。
             *
             * ⇒ 现在三个 Tab 统一走 `MailButton`（`unreadCount === null` 时不显示）。
             */}
            <MailButton
              color={colors.isDark ? '#E6EEFA' : '#2A2E37'}
              onPress={() => navigation.navigate('Messages')}
            />
              </>
            ) : null}
          </View>
        </View>
      </View>
      ) : null}

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{
          paddingBottom: opened ? insets.bottom + TABBAR_CONTENT_PADDING : 0,
          flexGrow: 1,
        }}
        showsVerticalScrollIndicator={false}
        /**
         * ⚠️⚠️ **2026-11-19 修复（APK 下拉刷新拉不动）** —— 去掉 `removeClippedSubviews`。
         *
         * 仓库自己的批量脚本注释就写着：
         *   「**不能影响带 `RefreshControl` 的 ScrollView** —— 裁剪会导致下拉刷新的指示器位置异常」
         * 但 `OpenScreen` 后来加 `RefreshControl` 时同时开了裁剪 ⇒ 违反了这条规则。
         *
         * 安卓上 `removeClippedSubviews` 会把滚出视口的子视图**卸载**，
         * `RefreshControl` 正是挂在 ScrollView 上的子视图 ⇒ 被裁掉 ⇒ 下拉手势失效。
         */
        /**
         * ⭐ **2026-11-16 P0** —— 下拉刷新（钱包 / 持仓 / 订单）。
         */
        refreshControl={
          <RefreshControl
            refreshing={pullRefreshing}
            onRefresh={handlePullRefresh}
            tintColor={colors.t3}
            colors={[colors.ac]}
            progressBackgroundColor={colors.card}
          />
        }
      >
        {/* ---------------- 未开户：落地页 Hero（原型 `renderOpen()` 的 `.oa-hero`） ---------------- */}
        {!opened ? (
        <OpenAccountHero
          fill
          /**
           * ⚠️ 安卓 edge-to-edge：满幅页的橙色渐变要铺到屏幕顶边，
           *    内容整体下移避开状态栏（详见 `OpenAccountHero` 的 `topInset` 说明）。
           */
          topInset={insets.top}
          onPrimary={() =>
            logged
              ? navigation.navigate('OpenAccount')
              : navigation.navigate('Auth')
          }
          /**
           * ⚠️ **2026-11-15 修复** —— 「已有账户？立即登录」点进去**跳到了资金存入页**。
           *
           * 根因：这里判断 `logged ? navigate('Deposit') : navigate('Auth')`
           *   ⇒ 已登录时点「登录」却跳去**充值**，语义完全反了。
           *
           * ⇒ 现在：**登录入口永远只做「登录」**。
           *   - 未登录 → 拉起登录弹层；
           *   - 已登录 → 文案改为「当前账户已登录」，点击**不跳转**（已在登录态）。
           */
          onLogin={() => {
            if (!logged) navigation.navigate('Auth');
          }}
          loginLabel={logged ? '当前账户已登录' : '已有账户？立即登录'}
          /**
             * ⚠️⚠️ **2026-11-19 用户需求** —— 点击「一键联系客服」→
             * 进 **App 内嵌 WebView** 打开客服官网
             *   （地址从后台 `GET /index/config` 的 `kfserver` 取）。
             *
             * （初版是跳系统浏览器；现按用户要求改为 App 内打开。）
             */
          onContactService={() => navigation.navigate('CustomerServiceWeb')}
        />
        ) : (
          <>
        {/* ---------------- 资产卡 ---------------- */}
        <HeroGradient style={st.hero}>
          <GridTexture color={colors.heroIsLight ? '#000000' : '#FFFFFF'} opacity={colors.heroIsLight ? 0.03 : 0.07} />
          <View style={st.heroInner}>
            <View style={st.heroTop}>
              <Text
                style={[
                  st.heroLabel,
                  {
                    color: colors.heroIsLight ? colors.t3 : 'rgba(255,255,255,0.75)',
                    fontSize: 12 * fontScale,
                  },
                ]}
              >
                总资产({CUR_LABEL[cur]})
              </Text>
              <View
                style={[
                  st.heroCur,
                  {
                    backgroundColor: colors.heroIsLight ? '#F1F3F7' : 'rgba(255,255,255,0.18)',
                  },
                ]}
              >
                {CURRENCIES.map((c) => {
                  const active = c === cur;
                  return (
                    <ScalePressable
                      key={c}
                      onPress={() => setCur(c)}
                      scale={0.94}
                      duration={100}
                      style={[
                        st.heroCurItem,
                        active && {
                          backgroundColor: colors.heroIsLight ? colors.ac : '#FFFFFF',
                          /**
                           * 原型 `components.css` L867：
                           *   `.thcur span.on{ background:#fff; color:#1B1F2A; opacity:1;
                           *                    box-shadow:0 1px 3px rgba(0,0,0,.15) }`
                           * 白色主题 L868：`.thcur span.on{ background:var(--ac); color:#fff }`
                           *
                           * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` + `elevation`
                           *    在 Android 上会渲染成系统黑色阴影（用户实测反馈）。
                           */
                          boxShadow: '0px 1px 3px rgba(0,0,0,0.15)',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          st.heroCurText,
                          {
                            color: active
                              ? colors.heroIsLight
                                ? '#FFFFFF'
                                : '#1B1F2A'
                              : colors.heroIsLight
                                ? colors.t3
                                : 'rgba(255,255,255,0.75)',
                            /**
                             * 原型 L866：`.thcur span{ ... opacity:.75 }`
                             * L867：选中项 `opacity:1`
                             */
                            opacity: active ? 1 : 0.75,
                            fontSize: 11.5 * fontScale,
                            fontWeight: '600',
                          },
                        ]}
                      >
                        {c}
                      </Text>
                    </ScalePressable>
                  );
                })}
              </View>
            </View>

            <Text
              style={[
                st.heroBig,
                {
                  color: colors.heroIsLight ? colors.t1 : '#FFFFFF',
                  fontSize: 30 * fontScale,
                },
              ]}
            >
              {dashIf(bal.total, bal.empty)}
            </Text>

            <View style={st.heroRow3}>
              <View style={st.heroRow3Item}>
                <Text
                  style={[
                    st.heroRow3Label,
                    {
                      color: colors.heroIsLight ? colors.t3 : 'rgba(255,255,255,0.7)',
                      fontSize: 11 * fontScale,
                    },
                  ]}
                >
                  {cur === 'HKD' ? '港股持仓市值' : cur === 'CNY' ? 'A股持仓市值' : '美股持仓市值'}
                </Text>
                <Text
                  style={[
                    st.heroRow3Value,
                    {
                      color: colors.heroIsLight ? colors.t1 : '#FFFFFF',
                      fontSize: 13.5 * fontScale,
                    },
                  ]}
                >
                  {dashIf(bal.marketValue, bal.empty)}
                </Text>
              </View>
              <View style={st.heroRow3Item}>
                <Text
                  style={[
                    st.heroRow3Label,
                    {
                      color: colors.heroIsLight ? colors.t3 : 'rgba(255,255,255,0.7)',
                      fontSize: 11 * fontScale,
                    },
                  ]}
                >
                  总盈亏
                </Text>
                <Text
                  style={[
                    st.heroRow3Value,
                    {
                      /**
                       * ⭐⭐ **2026-11-18** —— 总盈亏同样**按正负取涨跌色**
                       *   （负数 ⇒ 绿色 `down`）。
                       *
                       * ⚠️ 用户需求 21：总盈亏 / 当日盈亏**不能有白色底框**，
                       *   要与「持仓市值」一样 —— 直接显示涨跌色文字，红涨绿跌。
                       *
                       * 原型 `20261102.html` L1037：
                       *   `#app .fhero .u, #app .fhero .d,
                       *    #app .th-hero .u, #app .th-hero .d {
                       *      background:rgba(255,255,255,.92); padding:0 6px;
                       *      border-radius:5px; display:inline-block; line-height:1.5 }`
                       * L1038（白色主题）：
                       *   `#app[data-theme=white] ... { background:none; padding:0 }`
                       *
                       * ⇒ 只有**白色主题**取消白底，其余主题保留。
                       *   但用户明确反馈「浅灰 / 白色配色下完全看不清」，
                       *   且要求「跟持仓市值一样，红涨绿跌」⇒ 统一去掉白底。
                       */
                      color: bal.profit >= 0 ? up : down,
                      fontSize: 13.5 * fontScale,
                      backgroundColor: 'transparent',
                      paddingHorizontal: 0,
                      borderRadius: 0,
                      lineHeight: 20,
                    },
                  ]}
                >
                  {bal.empty
                    ? '--'
                    : `${bal.profit >= 0 ? '+' : ''}${num(bal.profit)}`}
                </Text>
                {/**
                 * ⭐⭐ **2026-11-18** —— 总盈亏率（后端 `summary.profitPct`）。
                 *
                 * ⚠️ `unpriced > 0` 时后端合计**不含**未取到现价的持仓
                 *    ⇒ 盈亏率同样只反映「已计价」的部分。
                 */}
                {!bal.empty && bal.profitPct !== 0 ? (
                  <Text
                    style={[
                      st.heroRow3Label,
                      {
                        color: colors.heroIsLight ? colors.t3 : 'rgba(255,255,255,0.7)',
                        fontSize: 11 * fontScale,
                        marginTop: 1,
                      },
                    ]}
                  >
                    {`${bal.profitPct >= 0 ? '+' : ''}${num(bal.profitPct)}%`}
                  </Text>
                ) : null}
              </View>
              <View style={[st.heroRow3Item, { alignItems: 'flex-end' }]}>
                <Text
                  style={[
                    st.heroRow3Label,
                    {
                      color: colors.heroIsLight ? colors.t3 : 'rgba(255,255,255,0.7)',
                      fontSize: 11 * fontScale,
                    },
                  ]}
                >
                  当日盈亏
                </Text>
                <Text
                  style={[
                    st.heroRow3Value,
                    {
                      /**
                       * ⭐⭐ **2026-11-18 用户需求** —— 当日盈亏**按正负取涨跌色**
                       *   （负数 ⇒ 绿色 `down`，正数 ⇒ 红色 `up`）。
                       *
                       * ⚠️ **之前的问题**：这里恒定写 `color: up`
                       *   ⇒ 后端返回 `-760`（当日亏损）却仍显示**红色**，
                       *   与「红涨绿跌」完全相反。
                       *
                       * ⚠️ `up` / `down` 已由主题的「红涨绿跌 / 绿涨红跌」偏好对调过
                       *   （`ThemeContext` 里 `riseFall` 处理）⇒ 这里直接用即可。
                       */
                      color: bal.today >= 0 ? up : down,
                      fontSize: 13.5 * fontScale,
                      /** ⚠️ 用户需求 21：当日盈亏同样去掉白底（见上方「总盈亏」注释） */
                      backgroundColor: 'transparent',
                      paddingHorizontal: 0,
                      borderRadius: 0,
                      lineHeight: 20,
                    },
                  ]}
                >
                  {bal.empty ? '--' : `${bal.today >= 0 ? '+' : ''}${num(bal.today)}`}
                </Text>
              </View>
            </View>

            <View
              style={[
                st.heroRow3,
                st.heroRow3R2,
                {
                  borderTopColor: colors.heroIsLight ? '#F1F3F7' : 'rgba(255,255,255,0.16)',
                },
              ]}
            >
              <View style={st.heroRow3Item}>
                <Text
                  style={[
                    st.heroRow3Label,
                    {
                      color: colors.heroIsLight ? colors.t3 : 'rgba(255,255,255,0.7)',
                      fontSize: 11 * fontScale,
                    },
                  ]}
                >
                  可用资金
                </Text>
                <Text
                  style={[
                    st.heroRow3Value,
                    {
                      color: colors.heroIsLight ? colors.t1 : '#FFFFFF',
                      fontSize: 13.5 * fontScale,
                    },
                  ]}
                >
                  {dashIf(bal.available, bal.empty)}
                </Text>
              </View>
              <View style={st.heroRow3Item}>
                <Text
                  style={[
                    st.heroRow3Label,
                    {
                      color: colors.heroIsLight ? colors.t3 : 'rgba(255,255,255,0.7)',
                      fontSize: 11 * fontScale,
                    },
                  ]}
                >
                  可取资金
                </Text>
                <Text
                  style={[
                    st.heroRow3Value,
                    {
                      color: colors.heroIsLight ? colors.t1 : '#FFFFFF',
                      fontSize: 13.5 * fontScale,
                    },
                  ]}
                >
                  {dashIf(bal.withdrawable, bal.empty)}
                </Text>
              </View>
              {/**
               * ⚠️ **2026-11-26 修复** —— 恢复「费用明细」**入口**（但**不显示费用金额**）。
               *
               * ## 背景
               *
               * 2026-11-23（提交 `29e209d`）按「费用明细改成不在其他页面显示费用明细页面后才能看见」
               * 删掉了整个入口（入口 + 金额）⇒ `FeeDetailScreen` 变成**无入口可达的死页面**
               * （页面 / 路由都还在，但全 App 没有一处能跳过去）。
               *
               * ## 正确语义
               *
               * 用户原话的重点是「**不在其他页面显示费用明细**」——
               * 即**不要在其他页面露出费用数字**，而不是**把入口也删掉**。
               *
               * ⇒ 现在：**保留入口**（可点击跳到费用明细页），
               *    但**这里不显示任何费用金额**（金额只在 `FeeDetailScreen` 里看）。
               *
               * ## 视觉
               *
               * 原型 `20261102.html` L2301 第三个格子是
               * `<small>费用明细</small>${money(feeToday(cur))} ›`
               * —— 标签 + 金额 + 右箭头。
               * ⇒ 这里用「标签 + 右箭头」两行（无金额），
               *    金额那一行留空占位，避免整行高度塌陷。
               */}
              <ScalePressable
                onPress={() => navigation.navigate('FeeDetail', { currency: cur })}
                scale={0.94}
                duration={120}
                style={[st.heroRow3Item, { alignItems: 'flex-end' }]}
              >
                <Text
                  style={[
                    st.heroRow3Label,
                    {
                      color: colors.heroIsLight ? colors.t3 : 'rgba(255,255,255,0.7)',
                      fontSize: 11 * fontScale,
                    },
                  ]}
                >
                  费用明细
                </Text>
                <Text
                  style={[
                    st.heroRow3Value,
                    {
                      color: colors.heroIsLight ? colors.t1 : '#FFFFFF',
                      fontSize: 13.5 * fontScale,
                    },
                  ]}
                >
                  ›
                </Text>
              </ScalePressable>
            </View>

            {/**
             * ⭐ **v2.8（2026-11-14）** —— T+1 在途交收提示。
             *
             * 后端 `wallets[].pendingSettle` = 已卖出但**尚未交收**的资金
             *   （港股资金 T+2 交收，见 `GET /fund/settle` 的 `rules.HK.fundDays`）。
             * 这笔钱**既不在「可用资金」也不在「可取资金」**里
             *   ⇒ 不显示的话用户会以为钱「凭空消失」了。
             */}
            {bal.pendingSettle > 0 ? (
              <View
                style={[
                  st.heroRow3,
                  st.heroRow3R2,
                  {
                    borderTopColor: colors.heroIsLight ? '#F1F3F7' : 'rgba(255,255,255,0.16)',
                  },
                ]}
              >
                <View style={[st.heroRow3Item, { alignItems: 'flex-start' }]}>
                  <Text
                    style={[
                      st.heroRow3Label,
                      {
                        color: colors.heroIsLight ? colors.t3 : 'rgba(255,255,255,0.7)',
                        fontSize: 11 * fontScale,
                      },
                    ]}
                  >
                    T+1 在途交收
                  </Text>
                  <Text
                    style={[
                      st.heroRow3Value,
                      {
                        color: colors.heroIsLight ? colors.t1 : '#FFFFFF',
                        fontSize: 13.5 * fontScale,
                      },
                    ]}
                  >
                    {num(bal.pendingSettle)}
                    {bal.settleAt ? (
                      <Text
                        style={{
                          color: colors.heroIsLight ? colors.t3 : 'rgba(255,255,255,0.7)',
                          fontSize: 10.5 * fontScale,
                        }}
                      >
                        {'  '}
                        {new Date(bal.settleAt).toLocaleString('zh-CN', {
                          month: '2-digit',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        交收
                        {/* ⭐ v2.8：显示该市场的资金 T+N 规则（来自 `GET /fund/settle`） */}
                        {settleRuleText ? `（${settleRuleText}）` : ''}
                      </Text>
                    ) : null}
                  </Text>
                </View>
              </View>
            ) : null}

            {/**
             * 原型 `样式/components.css` L632-633 / 规范 7.2 第 4 条：
             *   `.abar{ display:flex; height:6px; border-radius:3px; overflow:hidden;
             *           margin-top:14px; background:rgba(255,255,255,.2) }`
             *   `.abar i:first-child{ background:var(--ac2) }`
             *   `.abar i:last-child{ background:rgba(255,255,255,.55) }`
             * 白色主题：
             *   `#app[data-theme=white] .fhero .abar{ background:rgba(0,0,0,.06) }`
             *   `#app[data-theme=white] .fhero .abar i:first-child{ background:var(--ac) }`
             *   `#app[data-theme=white] .fhero .abar i:last-child{ background:rgba(0,0,0,.14) }`
             *
             * 两段比例 = 持仓市值 vs 可用资金（原型 `index.html` F.资产 用 `flex:${mv}` / `flex:${cash}`）。
             */}
            <View
              style={[
                st.heroAbar,
                {
                  backgroundColor: colors.heroIsLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.2)',
                },
              ]}
            >
              <View
                style={{
                  flex: Math.max(bal.marketValue, 0.001),
                  height: '100%',
                  backgroundColor: colors.heroIsLight ? colors.ac : colors.ac2,
                }}
              />
              <View
                style={{
                  flex: Math.max(bal.available, 0.001),
                  height: '100%',
                  backgroundColor: colors.heroIsLight ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.55)',
                }}
              />
            </View>
          </View>
        </HeroGradient>

        {/* ---------------- 快捷按钮卡 ---------------- */}
        <Block style={st.quickBlock}>
          <View style={st.quickRow}>
            {[
              { label: '资金存入', icon: 转入资金 },
              { label: '资金提取', icon: 转出资金 },
              { label: '交易大厅', icon: 交易大厅 },
              { label: '资金转换', icon: 资金转换 },
              { label: '我的订单', icon: 订单 },
            ].map((item) => {
              const Icon = item.icon;
              const route = FEATURE_ROUTES[item.label];
              /**
               * 受限功能拦截（对应原型 `needAcct()` / `needLogin()`）：
               *   资金类（存入 / 提取 / 转换）需已开户；交易大厅 / 我的订单仅需登录。
               */
              const requiresAccount = ACCOUNT_REQUIRED_QUICK.has(item.label);
              return (
                <ScalePressable
                  key={item.label}
                  onPress={() => {
                    const go = () =>
                      route
                        ? navigation.navigate(route as never)
                        : navigation.navigate('Feature', { name: item.label });
                    if (requiresAccount) guardAccount(go);
                    else guardLogin(go);
                  }}
                  scale={0.94}
                  duration={150}
                  style={st.quickItem}
                >
                  {/**
                   * ⚠️ 用户需求 22：这 5 个按钮的配色要与**市场页 8 宫格**和
                   *   **我的页宫格**保持一致。
                   *
                   * 原型 `.gi` 的图标色 = `--icink`：
                   *   浅色 `#14171F` / 暗夜 `#E8EDF5`（components.css L773-774）
                   * 文字色 `#2A2E37` / 暗夜 `#C9D6EA`（L786-787）
                   *
                   * 原 RN 侧用的是 `colors.ac`（强调色）→ 与市场 / 我的页不一致，
                   * 已改为复用同一套 `--icink` 语义色。
                   */}
                  <Icon size={30} color={colors.isDark ? '#E8EDF5' : '#14171F'} />
                  <Text
                    style={[
                      st.quickLabel,
                      {
                        color: colors.isDark ? '#C9D6EA' : '#2A2E37',
                        fontSize: 12.5 * fontScale,
                      },
                    ]}
                  >
                    {item.label}
                  </Text>
                </ScalePressable>
              );
            })}
          </View>
        </Block>

        {/*
         * 原型 `index.html` 的 `thRender()` 在未开户时**只渲染** `.oa-hero` 落地页，
         * 不存在额外的「去登录 / 去开户」提示卡 —— RN 原实现多出该内容（P1）。
         * 落地页内已有「立即开户」/「已有账户？立即登录」两个入口，引导职责已覆盖。
         *
         * 注：外层三元已保证此处只在 `opened === true` 时渲染。
         */}
        <Block>
            {/* 双 Tab */}
            <View style={st.hd2}>
              <ScalePressable onPress={() => setHoldTab('pos')} scale={0.95} hitSlop={6}>
                <Text
                  style={[
                    st.hd2Text,
                    {
                      color: holdTab === 'pos' ? colors.t1 : '#98A1B2',
                      fontSize: (holdTab === 'pos' ? 18 : 15) * fontScale,
                      fontWeight: holdTab === 'pos' ? '700' : '500',
                    },
                  ]}
                >
                  持仓分布
                </Text>
              </ScalePressable>
              <ScalePressable onPress={() => setHoldTab('ord')} scale={0.95} hitSlop={6}>
                <Text
                  style={[
                    st.hd2Text,
                    {
                      color: holdTab === 'ord' ? colors.t1 : '#98A1B2',
                      fontSize: (holdTab === 'ord' ? 18 : 15) * fontScale,
                      fontWeight: holdTab === 'ord' ? '700' : '500',
                    },
                  ]}
                >
                  当日订单{' '}
                  <Text style={st.hd2Small}>
                    ({todayPendingCount}/{todayOrdersOfCur.length})
                  </Text>
                </Text>
              </ScalePressable>
            </View>

            {holdTab === 'ord' ? (
              todayOrdersOfCur.length === 0 ? (
                <Text
                  style={[
                    st.emptyText,
                    { color: colors.t3, fontSize: 13 * fontScale },
                  ]}
                >
                  今日暂无订单
                </Text>
              ) : (
                /* 用户需求 6：当日订单列表（mock 数据） */
                <View style={st.ordList}>
                  {todayOrdersOfCur.map((o) => {
                    const isBuy = o.side === 'buy';
                    const c = isBuy ? up : down;
                    return (
                      <View key={o.id} style={st.ordRow}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text
                            style={{ color: colors.t1, fontSize: 13.5 * fontScale, fontWeight: '500' }}
                            numberOfLines={1}
                          >
                            <Text style={{ color: c, fontSize: 10.5 * fontScale, marginRight: 5 }}>
                              {isBuy ? '买入' : '卖出'}
                            </Text>
                            {o.name}
                          </Text>
                          <Text style={{ color: '#98A1B2', fontSize: 11 * fontScale, marginTop: 2 }}>
                            {o.code} · {hms(o.createdAt)}
                          </Text>
                          {/* 用户需求：当日订单显示**交易金额** */}
                          <Text
                            style={{
                              color: colors.t3,
                              fontSize: 11 * fontScale,
                              marginTop: 2,
                              fontVariant: ['tabular-nums'],
                              letterSpacing: 0.2,
                            }}
                          >
                            交易金额 {fmtOrderAmount(o.amount, o.market)}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text
                            style={{
                              color: colors.t1,
                              fontSize: 13 * fontScale,
                              fontVariant: ['tabular-nums'],
                              letterSpacing: 0.2,
                            }}
                          >
                            {o.price.toFixed(2)} × {o.qty.toLocaleString('en-US')}
                          </Text>
                          <Text style={{ color: c, fontSize: 10.5 * fontScale, marginTop: 2 }}>
                            {/**
                             * ⭐⭐ **2026-11-18** —— `reviewing`（后台审核中）也显示**「待成交」**。
                             *
                             * 用户需求：涨停单不再前端显示「待审核」，按正常订单显示
                             * ⇒ 统一归到「待成交」。是否真的买入，**由后台审核**决定。
                             */}
                            {o.status === 'filled'
                              ? '已成交'
                              : o.status === 'pending' || o.status === 'reviewing'
                                ? '待成交'
                                : '已撤单'}
                          </Text>
                        </View>
                        {/**
                         * ⚠️ **2026-11-14 P1-1 修复** —— 资产页当日订单补「撤单」入口。
                         *
                         * 原型 `index.html` L1986：
                         *   `o.st==='已报'||o.st==='待审核'` 时显 `<i class="mini">撤单</i>`
                         * 与 `MyOrdersScreen` 保持一致：只对**未成交**的委托可撤。
                         */}
                        {o.status === 'pending' || o.status === 'reviewing' ? (
                          <ShiftPressable
                            onPress={() => handleCancelOrder(o)}
                            style={[st.ordCancel, { borderColor: colors.ac }]}
                          >
                            <Text style={{ color: colors.ac, fontSize: 11.5 * fontScale }}>撤单</Text>
                          </ShiftPressable>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              )
            ) : (
              <>
                {/**
                 * ⭐⭐ **2026-11-18 用户需求** —— **整个 `summary` 合计条删除**。
                 *
                 * 原内容：「持有总市值 / 未取到现价 / 待解锁」。
                 * 原因：与下方各市场分组的「持仓市值」**重复**
                 * （同一份市值显示了 2 遍），且「待解锁」在持仓行里已有
                 * （`T+1 11-19` + `锁定 1,000 股`）⇒ 整个区块冗余。
                 *
                 * ⚠️ 后端 `GET /fund/positions` 的 `summary` **仍保留在数据层**
                 * （`HOLDING_SUMMARY`），用于资产卡的「总盈亏 / 总盈亏率」
                 * （单一市场时取权威 `summary.profit`）—— 只是**不在这里展示**。
                 */}
                {/**
                 * ⚠️ **2026-11-18 用户需求** —— **每个市场只显示该市场的持仓**。
                 *
                 * 币种 ↔ 市场一一对应：`CNY` = A股、`HKD` = 港股、`USD` = 美股。
                 * ⇒ 顶部队选 `CNY` 时，持仓分布只列 **A股**；选 `HKD` 只列港股；选 `USD` 只列美股。
                 * ⇒ 默认进入页面是 **A股（CNY）**。
                 */}
                {/**
                 * ⚠️ **2026-11-18 用户需求** —— **不再按币种过滤市场**，
                 *   A股 / 港股 / 美股 **全部显示**。
                 *
                 * 展开规则：
                 * - **有持仓**的市场 ⇒ **自动展开**
                 * - **无持仓**的市场 ⇒ **自动收起**
                 * - 用户手动点开/收起 ⇒ 以用户操作为准（`expandedOverride`）
                 */}
                {mkts.map((m) => {
                  const list = sortHoldings(grouped[m.mkt]);
                  /** 用户手动覆盖优先，否则按「有持仓自动展开 / 无持仓自动收起」 */
                  const open = expandedOverride[m.mkt] ?? list.length > 0;
                  return (
                    <MarketSection
                      key={m.mkt}
                      m={m}
                      list={list}
                      open={open}
                      onToggle={() =>
                        setExpandedOverride((p) => ({ ...p, [m.mkt]: !open }))
                      }
                      onSort={onSort}
                      sortKey={sortKey}
                      sortAsc={sortAsc}
                    />
                  );
                })}
              </>
            )}
          </Block>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 46,
  },
  navTitle: { fontWeight: '600' },
  /** 原型 `components.css` L910：`.th-rt{ display:flex; gap:14px; align-items:center; height:44px }` */
  navRight: { flexDirection: 'row', alignItems: 'center', gap: 14 },

  /**
   * 原型 `components.css` L900：`.th-hero{ min-height:268px; display:flex; flex-direction:column; padding:20px 18px }`
   * L902：`.th-hero .frow3{ margin-top:auto; padding-top:18px }`
   * L967：`.th-hero .th-r2{ margin-top:12px!important; padding-top:12px!important; border-top:1px solid rgba(255,255,255,.16) }`
   */
  hero: {
    marginHorizontal: 12,
    marginTop: 12,
    minHeight: 268,
    paddingHorizontal: 18,
    paddingVertical: 20,
    borderRadius: 16,
    overflow: 'hidden',
    flexDirection: 'column',
  },
  heroInner: { flex: 1 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroLabel: {},
  heroCur: { flexDirection: 'row', gap: 2, padding: 2, borderRadius: 9 },
  heroCurItem: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 7 },
  heroCurText: {},
  heroBig: {
    fontWeight: '700',
    marginTop: 14,
    marginBottom: 12,
    fontVariant: ['tabular-nums'], letterSpacing: 0.2,
  },
  /** 原型 L902：`.th-hero .frow3{ margin-top:auto; padding-top:18px }` —— 贴底对齐 */
  heroRow3: { flexDirection: 'row', marginTop: 'auto', paddingTop: 18 },
  /** 原型 L967：`.th-hero .th-r2{ margin-top:12px!important; padding-top:12px!important; border-top:1px solid rgba(255,255,255,.16) }` */
  heroRow3R2: { marginTop: 12, paddingTop: 12, borderTopWidth: 1 },
  heroRow3Item: { flex: 1 },
  heroRow3Label: { marginBottom: 2 },
  heroRow3Value: { fontWeight: '600', fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  /** 原型 `.abar{ display:flex; height:6px; border-radius:3px; overflow:hidden; margin-top:14px }` */
  heroAbar: {
    flexDirection: 'row',
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 14,
  },

  /**
   * 原型 `components.css` L965：`#app .th-btns{ margin:10px 12px 0 }`
   * L965：`#app .th-btns .grid{ padding:16px 4px 14px; row-gap:0 }`
   * L1035：`#app .th-btns .grid{ grid-template-columns:repeat(5,1fr)!important }`
   * L786：`#app .gi{ gap:9px; font-size:12.5px }`
   */
  quickBlock: { marginTop: 10, paddingVertical: 0 },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 4,
    paddingTop: 16,
    paddingBottom: 14,
  },
  quickItem: { width: '20%', alignItems: 'center', gap: 9 },
  quickLabel: { textAlign: 'center' },

  hintBox: { padding: 20, alignItems: 'center', gap: 12 },
  hintText: { textAlign: 'center' },
  hintBtn: { paddingHorizontal: 24, paddingVertical: 8, borderRadius: 18 },
  hintBtnText: { fontWeight: '500' },

  hd2: { flexDirection: 'row', alignItems: 'baseline', gap: 22, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  hd2Text: {},
  hd2Small: { fontSize: 11, color: '#A3ABBA', fontWeight: '400' },
  emptyText: { textAlign: 'center', paddingVertical: 30 },

  /** 当日订单列表（用户需求 6） */
  ordList: { marginHorizontal: 14, borderTopWidth: 1, borderTopColor: 'rgba(120,135,165,0.1)' },
  ordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(120,135,165,0.1)',
  },
  /** `.mini{ flex:none; padding:3px 10px; border-radius:12px; border:1px solid var(--ac) }` */
  ordCancel: {
    flexGrow: 0,
    flexShrink: 0,
    marginLeft: 8,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },

  /**
   * 原型 `components.css` L934：
   *   `.hm{ border-top:1px solid rgba(120,135,165,.1); margin:0 14px }`
   *   `.hd2+.hm{ border-top:0 }`
   * ⚠️ 描边宽度用 `1`（`1` 在 3x 屏上会渲染成 1.5px，与原型 1px 不符）。
   */
  hm: { borderTopWidth: 1, borderTopColor: 'rgba(120,135,165,0.1)', marginHorizontal: 14 },
  hmH: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 14 },
  hmTitle: { fontWeight: '600' },
  hmNum: { fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  hmCur: { fontSize: 11, color: '#A3ABBA' },
  hmArrow: { marginLeft: 'auto', fontSize: 18 },
  /**
   * ⚠️ **2026-11-19 修复（APK 折叠点不开）** —— 折叠容器必须是 `position: relative`。
   *
   * 测量用的内层容器 `hmDropInner` 改成了**绝对定位**
   * （绝对定位的子节点不参与父容器高度计算 ⇒ 才能量到内容真实高度）。
   * 绝对定位相对**最近的非静态祖先**定位 ⇒ 这里显式声明 `relative`，
   * 保证内层始终贴着折叠容器的左上角，而不是飘到更外层祖先去。
   */
  hmDrop: { overflow: 'hidden', position: 'relative' },
  /**
   * 测量容器 —— **绝对定位**，让 Yoga 按内容自然高度布局（否则被父容器 0 高度压成 0）。
   */
  hmDropInner: { position: 'absolute', left: 0, right: 0, top: 0 },

  /** ⚠️ 2026-11-12：无后端持仓时的空状态 */
  hmEmpty: {
    paddingVertical: 18,
    alignItems: 'center',
  },
  hmEmptyText: {
    fontSize: 13,
  },

  hmS: {
    flexDirection: 'row',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(120,135,165,0.1)',
  },
  hmSItem: { flex: 1 },
  hmSLabel: { fontSize: 11.5, color: '#98A1B2', marginBottom: 3 },
  hmSValue: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'], letterSpacing: 0.2 },

  /**
   * ⭐⭐ **2026-11-18** —— **全局表头已删除**。
   *
   * 原因：改成「每条持仓自带标签的 4 行卡片」后，
   * 全局表头与每行的标签**重复** ⇒ 冗余。
   *
   * ⇒ 排序能力下沉到每一行（`hmThCell1st` / `hmThCell2` / `hmThCell3` 复用）。
   */
  /** 第 2 行 —— 三列标签行（每条持仓都有） */
  hmThRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  /**
   * 三列标签 —— **列宽均分占满整行**（`flex: 1`）+ **三列文字分别靠左 / 居中 / 靠右**。
   *
   * ⚠️ **2026-11-18 用户需求**：
   * > 「市值/数量最靠左，盈亏/盈亏率最靠右，现价/成本就在正中间。依据宽度计算」
   *
   * ## 实现
   *
   * - **列宽**：`flex: 1` ⇒ 三列**平分整行宽度**（各 1/3，占满 23→389）；
   * - **文字位置**：列内对齐方式**各不相同** ⇒
   *   - 第 1 列「市值/数量」 → `flex-start`（最靠左，x = 23）
   *   - 第 2 列「现价/成本」 → `center`（正中间，x = 206）
   *   - 第 3 列「盈亏/盈亏率」 → `flex-end`（最靠右，right = 389）
   *
   * ⇒ 三个标签分别落在整行的 0% / 50% / 100% 处 ⇒ 视觉上真正「均分」。
   */
  hmThCell1st: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 3,
  },
  hmThCell2: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  hmThCell3: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 3,
  },
  /** 原型 `.srt{ width:6px; height:9px; margin-left:3px; vertical-align:-1px }` */
  srt: { width: 6, height: 9, marginLeft: 3 },

  /**
   * 持仓行 —— **4 行卡片布局**（2026-11-18 用户需求）：
   * ```
   * 名称/代码   野马电池 [T+1 11-19]  605378 · 锁定 1,000 股
   * 市值/数量        现价/成本         盈亏/盈亏率
   * 15,490.00        15.49             +1490.00
   * 1,000            14.00             +10.64%
   * ```
   */
  hmT: {
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(120,135,165,0.08)',
  },
  /** 第 1 行 —— 名称 + T+1 标签 + 代码（无左侧字段标签，整体靠左） */
  hmTRowTop: { flexDirection: 'row', alignItems: 'center' },
  /** 第 1 行右侧 —— 名称 + T+1 标签 + 代码 */
  hmTRowTopMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  /** 第 2 行字段标签（三列） */
  hmTLabelCell: { fontSize: 11, color: '#98A1B2' },
  /** 代码文本 */
  hmTCode: { fontSize: 11, color: '#98A1B2' },
  /** 第 2 行 —— 三列标签并排 */
  hmTRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 10 },
  /**
   * 三列数值 —— **列宽均分占满整行** + **分别靠左 / 居中 / 靠右**。
   *
   * ⚠️ **2026-11-18 用户需求**：
   * > 「市值/数量最靠左，盈亏/盈亏率最靠右，现价/成本就在正中间。依据宽度计算」
   *
   * ⇒ 对齐方式与上方**标签行逐一一致** ⇒ 数字「跟随」标签：
   * - 第 1 列 → `flex-start`（最靠左）
   * - 第 2 列 → `center`（正中间）
   * - 第 3 列 → `flex-end`（最靠右）
   */
  hmTCell1: { flex: 1, alignItems: 'flex-start' },
  hmTCell2: { flex: 1, alignItems: 'center' },
  hmTCell3: { flex: 1, alignItems: 'flex-end' },
  /** 持仓名称 —— ⚠️ **2026-11-18 用户需求** 字号 16px（原 18px 再小 2px） */
  hmTNameText: { fontSize: 16, fontWeight: '600' },
  hmTValue: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  hmTSub: { fontSize: 11, color: '#98A1B2', marginTop: 2 },
});
