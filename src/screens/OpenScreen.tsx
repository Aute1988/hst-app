/**
 * 资产页 —— 对应原型 `组件/资产/36_资产页导航.html`、`37_资产卡.html`、
 * `38_快捷按钮卡.html`、`39_持仓分布.html`、`40_当日订单.html`
 *
 * 结构：
 *   1. 导航栏：资产 + 在线客服 / 站内信
 *   2. 资产卡（渐变 Hero）：总资产、币种切换、持仓市值/总盈亏/当日盈亏、可用/可取/费用明细
 *   3. 快捷按钮卡：资金存入 / 资金提取 / 交易大厅 / 资金转换 / 我的订单
 *   4. 持仓分布 / 当日订单 双 Tab
 */
import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Animated,
  Pressable,
  RefreshControl, Platform } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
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
  WALLET,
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
  useRemoteTodayFees,
} from '../hooks/useRemoteData';
import { FEATURE_ROUTES } from '../navigation/featureRoutes';
import { useAccountGuard } from '../hooks/useAccountGuard';
import { useTradePermGuard } from '../hooks/useTradePermGuard';
import { useChevron, useCollapse } from '../hooks/useAnimations';
import { ScalePressable, ShiftPressable } from '../components/press';
import { useLiveQuote, useQuotesVersion } from '../hooks/useLiveQuotes';
import { useToast } from '../components/toast';
import { calcChange, toMs } from '../utils/format';
import * as api from '../api';
import type { OrderItem } from '../store/useAppStore';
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
  today: number;
  available: number;
  withdrawable: number;
  /**
   * ⚠️ **2026-11-14 P2-1** —— 当日成交费用。
   *
   * ⚠️ `null` = **尚未拉取过** ⇒ 显示 `--`（不是假的 `0.00`）。
   */
  fee: number | null;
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

function HoldingRow({ h }: { h: Holding }) {
  const navigation = useNavigation<Nav>();
  const { colors, fontScale, up, down } = useTheme();
  const live = useLiveQuote(h.code);
  /**
   * ⚠️ 交易权限守卫 —— 用户需求：
   *   **港股 / 美股未开通交易权限时，买入、卖出都提示「权益不足」。**
   */
  const guardTradePerm = useTradePermGuard();

  /** 现价：实时价优先 */
  const price = live.raw?.code ? live.p || h.price : h.price;
  /**
   * ⭐ **2026-11-17** —— 市值优先用后端算好的 `marketValue`。
   *
   * ⚠️ 行情表没覆盖该标的时 `price = 0` ⇒ `price * qty = 0`
   * ⇒ 用户看到「持仓行在、但市值是 0」⇒ 以为没数据。
   * ⇒ 现在：无实时行情且后端给了 `marketValue` ⇒ 用后端的。
   */
  const mv = price > 0 ? price * h.qty : (h.marketValue ?? 0);
  /**
   * ⚠️ **2026-11-12：当日盈亏由后端行情实时算**
   * （昨收 `prev` 来自 `/market/quotes`）⇒ 不再使用写死的演示盈亏。
   */
  const prev = live.raw?.code ? live.prev : h.prev;
  /**
   * ⚠️ **2026-11-13** —— 当日涨跌幅优先用**后端 `change`**。
   *   （后端 `prev` 对 CN/HK 不可信，自算会恒为 0）
   */
  const dayPct = live.raw?.code
    ? calcChange(price, prev, live.raw?.change).pct
    : prev
      ? ((price - prev) / prev) * 100
      : 0;
  /**
   * ⭐ **2026-11-17** —— 当日盈亏：前端能算就算，**算不出用后端的 `dayProfit`**。
   */
  const dayPnl =
    prev > 0 ? (price - prev) * h.qty : (h.dayProfit ?? 0);
  const c = dayPnl >= 0 ? up : down;

  return (
    /**
     * 规范 14 章 #29：原型 `.hm-t` **没有** flash 闪烁、**也没有** `:active` 位移。
     * 原型实测（CDP）：`transform: none`、`animation: none`。
     * 故此处用普通 `Pressable`（不缩放、不位移、不闪烁）。
     */
    <Pressable
      onPress={() =>
        guardTradePerm(h.mkt, () => navigation.navigate('Trade', { code: h.code, side: 'sell' }))
      }
      style={[st.hmT, { borderBottomColor: colors.line }]}
    >
      <View style={st.hmTName}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text style={[st.hmTNameText, { color: colors.t1 }]}>{h.name}</Text>
          {h.lockedQty > 0 ? (
            <View
              style={{
                paddingHorizontal: 4,
                paddingVertical: 1,
                borderRadius: 3,
                backgroundColor: 'rgba(240,160,32,0.16)',
              }}
            >
              <Text style={{ color: '#E09020', fontSize: 9.5 * fontScale }}>
                T+1{h.unlockDate ? ` ${h.unlockDate.slice(5)}` : ''}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={st.hmTSub}>
          {h.code}
          {h.lockedQty > 0 ? ` · 锁定 ${h.lockedQty.toLocaleString('en-US')} 股` : ''}
        </Text>
      </View>
      <View style={st.hmTCell1}>
        <Text style={[st.hmTValue, { color: colors.t1 }]}>{num(mv)}</Text>
        <Text style={st.hmTSub}>{h.qty.toLocaleString('en-US')}</Text>
      </View>
      <View style={st.hmTCell2}>
        <Text style={[st.hmTValue, { color: colors.t1 }]}>{num(price)}</Text>
        <Text style={st.hmTSub}>{num(h.cost)}</Text>
      </View>
      <View style={st.hmTCell3}>
        <Text style={[st.hmTValue, { color: c }]}>
          {dayPnl >= 0 ? '+' : ''}
          {num(dayPnl)}
        </Text>
        <Text style={[st.hmTSub, { color: c }]}>
          {dayPct >= 0 ? '+' : ''}
          {num(dayPct)}%
        </Text>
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
  const { colors, fontScale, up } = useTheme();
  const [contentH, setContentH] = useState(0);

  /** 原型 `.hh-arr` 旋转 90deg → -90deg */
  const arrow = useChevron(open);
  /** 原型 `.hh-drop` grid-template-rows .25s */
  const drop = useCollapse(open, contentH, 250);

  /** 表头点击排序（原型：同列再点切换升降序） */
  const handleSort = (k: 'mv' | 'pr' | 'dp') => {
    onSort(k);
  };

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
      <Animated.View style={[st.hmDrop, drop]} pointerEvents={open ? 'auto' : 'none'}>
        <View
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            if (Math.abs(h - contentH) > 1) setContentH(h);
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
            <View style={[st.hmSItem, { alignItems: 'center' }]}>
              <Text style={st.hmSLabel}>持仓盈亏</Text>
              <Text style={[st.hmSValue, { color: up }]}>
                {m.empty ? '--' : `${m.profit >= 0 ? '+' : ''}${num(m.profit)}`}
              </Text>
            </View>
            <View style={[st.hmSItem, { alignItems: 'flex-end' }]}>
              <Text style={st.hmSLabel}>当日盈亏</Text>
              <Text style={[st.hmSValue, { color: up }]}>
                {m.empty ? '--' : `${m.today >= 0 ? '+' : ''}${num(m.today)}`}
              </Text>
            </View>
          </View>

          {/* 表头 —— 列宽与 `.hm-t` 一致（1.35fr 1.05fr .9fr 1fr） */}
          <View style={st.hmTh}>
            <Text style={st.hmThCell1}>名称/代码</Text>
            <ScalePressable onPress={() => handleSort('mv')} scale={0.94} duration={100} style={st.hmThCell1st}>
              <Text style={st.hmThText}>市值/数量</Text>
              <SortIcon k="mv" sortKey={sortKey} sortAsc={sortAsc} />
            </ScalePressable>
            <ScalePressable onPress={() => handleSort('pr')} scale={0.94} duration={100} style={st.hmThCell2}>
              <Text style={st.hmThText}>现价/成本</Text>
              <SortIcon k="pr" sortKey={sortKey} sortAsc={sortAsc} />
            </ScalePressable>
            <ScalePressable onPress={() => handleSort('dp')} scale={0.94} duration={100} style={st.hmThCell3}>
              <Text style={st.hmThText}>当日盈亏</Text>
              <SortIcon k="dp" sortKey={sortKey} sortAsc={sortAsc} />
            </ScalePressable>
          </View>

          {/* 持仓行 —— 无后端数据时显示诚实空状态 */}
          {list.length === 0 ? (
            <View style={st.hmEmpty}>
              <Text style={[st.hmEmptyText, { color: colors.t3 }]}>
                {m.empty ? '暂无持仓' : '暂无持仓数据'}
              </Text>
            </View>
          ) : (
            list.map((h) => <HoldingRow key={h.code} h={h} />)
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
  const [cur, setCur] = useState<Cur>('HKD');
  const [holdTab, setHoldTab] = useState<'pos' | 'ord'>('pos');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ CN: true, HK: true, US: true });
  const [sortKey, setSortKey] = useState<'mv' | 'pr' | 'dp'>('mv');
  const [sortAsc, setSortAsc] = useState(true);

  const opened = useAppStore((s) => s.account.opened);
  const logged = useAppStore((s) => s.user.logged);
  /** 订单列表（用户需求 6 —— mock 模式下已有数据） */
  const orders = useAppStore((s) => s.orders);
  /** 撤单（走真实后端） */
  const cancelOrder = useAppStore((s) => s.cancelOrder);
  /**
   * ⚠️ **2026-11-14 P2-1** —— 各币种的当日成交费用（`null` = 尚未拉取过）。
   */
  const todayFees = useAppStore((s) => s.todayFees);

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
   * ⚠️ **2026-11-14 P2-1** —— 拉取各币种的当日成交费用
   *   （资产卡「费用明细 ›」入口数字）。
   */
  useRemoteTodayFees();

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
  const { refresh: refreshFunds, loading: fundsLoading } = useRemoteFunds();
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
       * ⭐ **现价三级兜底** —— 行情表 → 后端现价 → 0。
       *
       * ⚠️ `h.price` 是后端 `/fund/positions` 给的 `currentPrice`（可能为 `undefined`）。
       */
      const price = q?.p ?? h.price ?? 0;
      const prev = q?.prev ?? q?.p ?? h.prev ?? h.price ?? 0;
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
       * ⭐ **2026-11-17** —— 汇总优先用**后端算好的** `marketValue` / `profit` / `dayProfit`。
       *
       * ## 为什么
       *
       * 原来全部前端自算：`marketValue = price * qty`。
       * 但 `price` 来自行情表（`findQuote`）⇒ **行情表没覆盖该标的时 price = 0**
       * ⇒ 市值 0 ⇒ 汇总也是 0 ⇒ **资产卡整块显示 0 / `--`**。
       *
       * 现在口径：
       * - 前端能自算（有现价）⇒ 用前端算的（能实时跟随行情跳动）
       * - 前端算不了（无现价）⇒ 用后端给的 `marketValue` / `profit` / `dayProfit`
       */
      const marketValue = rows.reduce(
        (s, h) => s + (h.price > 0 ? h.price * h.qty : (h.marketValue ?? 0)),
        0,
      );
      const profit = rows.reduce(
        (s, h) => s + (h.price > 0 ? (h.price - h.cost) * h.qty : (h.profit ?? 0)),
        0,
      );
      const today = rows.reduce(
        (s, h) => s + (h.price > 0 ? (h.price - h.prev) * h.qty : (h.dayProfit ?? 0)),
        0,
      );
      const cash = WALLET[c] ?? 0;
      out[c] = {
        total: marketValue + cash,
        marketValue,
        profit,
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
        /**
         * ⚠️ **2026-11-14 P2-1 修复** —— 费用明细不再是写死的 0。
         *
         * ⇒ 用 `GET /fund/fees` 算出的**当日**成交费用；
         *   `null` = 尚未拉取过 ⇒ 显示 `--`（诚实空状态），不是假的 `0.00`。
         */
        fee: todayFees[c],
        /** ⭐ v2.8：T+1 在途交收 */
        pendingSettle: walletPendingSettle(c),
        settleAt: WALLET_SETTLE_AT[c] ?? 0,
        /** 无持仓且钱包无余额 ⇒ 无后端数据 */
        empty: rows.length === 0 && cash === 0,
      };
    }
    return out;
  }, [holdings, fundsVersion, todayFees]);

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
    () => todayOrders.filter((o) => o.status === 'pending' || o.status === 'reviewing').length,
    [todayOrders],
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
        va = a.price * a.qty;
        vb = b.price * b.qty;
      } else if (sortKey === 'pr') {
        va = a.price;
        vb = b.price;
      } else {
        va = (a.price - a.prev) * a.qty;
        vb = (b.price - b.prev) * b.qty;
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
              onPress={() => navigation.navigate('CustomerService')}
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
        removeClippedSubviews={Platform.OS === 'android'}
        /**
         * ⭐ **2026-11-16 P0** —— 下拉刷新（钱包 / 持仓 / 订单 / 费用）。
         */
        refreshControl={
          <RefreshControl
            refreshing={fundsLoading}
            onRefresh={() => {
              refreshFunds();
              refreshOrders();
            }}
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
           * ⚠️ 用户需求 4：点击「一键联系客服」→ 跳**在线客服对话页**。
           */
          onContactService={() => navigation.navigate('CustomerService')}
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
                      color: up,
                      fontSize: 13.5 * fontScale,
                      /**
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
                      color: up,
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
              <ScalePressable
                onPress={() => navigation.navigate('FeeDetail')}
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
                  {/**
                   * ⚠️ **2026-11-14 P2-1** —— `fee === null`（尚未拉取过）
                   *   ⇒ 显示 `--`（诚实空状态），不是假的 `0.00`。
                   */}
                  {bal.fee === null ? '--' : num(bal.fee)} ›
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
                    ({todayPendingCount}/{todayOrders.length})
                  </Text>
                </Text>
              </ScalePressable>
            </View>

            {holdTab === 'ord' ? (
              todayOrders.length === 0 ? (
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
                  {todayOrders.map((o) => {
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
                            {o.status === 'filled'
                              ? '已成交'
                              : o.status === 'pending'
                                ? '待成交'
                                : o.status === 'reviewing'
                                  ? '待审核'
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
              mkts.map((m) => (
                <MarketSection
                  key={m.mkt}
                  m={m}
                  list={sortHoldings(grouped[m.mkt])}
                  open={!!expanded[m.mkt]}
                  onToggle={() =>
                    setExpanded((p) => ({ ...p, [m.mkt]: !p[m.mkt] }))
                  }
                  onSort={onSort}
                  sortKey={sortKey}
                  sortAsc={sortAsc}
                />
              ))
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
  hmDrop: { overflow: 'hidden' },
  hmDropInner: {},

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

  /** 原型 L948：`.hm-th{ padding:10px 0 8px }` */
  hmTh: { flexDirection: 'row', alignItems: 'center', paddingTop: 10, paddingBottom: 8, gap: 6 },
  /** 原型 L943 列宽 `1.35fr 1.05fr .9fr 1fr` */
  hmThCell1: { flex: 1.35, fontSize: 11, color: '#98A1B2' },
  hmThCell1st: {
    flex: 1.05,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 3,
  },
  hmThCell2: {
    flex: 0.9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 3,
  },
  hmThCell3: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 3,
  },
  hmThText: { fontSize: 11, color: '#98A1B2' },
  /** 原型 `.srt{ width:6px; height:9px; margin-left:3px; vertical-align:-1px }` */
  srt: { width: 6, height: 9, marginLeft: 3 },

  /**
   * 原型 `components.css` L943：
   *   `.hm-t{ display:grid; grid-template-columns:1.35fr 1.05fr .9fr 1fr; gap:6px; padding:11px 0; ... }`
   *   `.hm-t>span:not(:first-child){ text-align:right }`
   *
   * RN 用 flex 比例模拟：首列 1.35 / 次列 1.05 / 第三列 0.9 / 末列 1.0。
   * 末行（`:last-child`）无下边框 → 由 `HoldingRow` 的 `isLast` 传入控制。
   */
  hmT: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(120,135,165,0.08)',
  },
  hmTName: { flex: 1.35 },
  hmTCell1: { flex: 1.05, alignItems: 'flex-end' },
  hmTCell2: { flex: 0.9, alignItems: 'flex-end' },
  hmTCell3: { flex: 1, alignItems: 'flex-end' },
  hmTNameText: { fontSize: 14, fontWeight: '600' },
  hmTValue: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  hmTSub: { fontSize: 11, color: '#98A1B2', marginTop: 2 },
});
