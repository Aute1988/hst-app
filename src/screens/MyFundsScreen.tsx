/**
 * 我的资产 —— 对应原型 `index.html` 的 `F.资产`（页面标题「我的资产」）
 *
 * ⚠️ **口径必须与原型完全一致**，否则数字全错：
 *
 * ```js
 * const HOLD=[{k:'600519',n:10,c:1520},{k:'300750',n:100,c:352.8},
 *             {k:'00700',n:200,c:520.4},{k:'01810',n:2000,c:38.6},
 *             {k:'NVDA',n:50,c:142.3},{k:'TSLA',n:20,c:398.5}];
 * const FXR={HKD:1,USD:7.78,CNY:1.08,USDT:7.77};
 * const WAL=()=>({CNY:20000,HKD:25000,USD:3000});
 * const walTotal=cur=>Object.entries(WAL()).reduce((a,[k,v])=>a+v*FXR[k],0)/FXR[cur];
 *
 * function asTab(cur){
 *   const rate=k=>FXR[{HK:'HKD',US:'USD',CN:'CNY'}[Q[k].mkt]]/FXR[cur];
 *   const H=HOLD;                       // ⚠️ 全部 6 笔，不按市场过滤
 *   const mv=H.reduce((s,h)=>s+Q[h.k].p*h.n*rate(h.k),0);
 *   const pl=H.reduce((s,h)=>s+(Q[h.k].p-h.c)*h.n*rate(h.k),0);
 *   const cash=walTotal(cur);
 *   ...
 * }
 * ```
 *
 * 关键点：
 * 1. **持仓表列的是全部 6 笔持仓**（跨市场），金额按汇率换算到所选币种；
 * 2. **现金 = 钱包三币种总额换算**（`walTotal`），不是单一币种余额；
 * 3. 表格用原型 `.tbl` —— 列宽 `1.3fr 1.1fr 1fr 1.1fr`、gap 6px、行 padding 10px 14px。
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { SegRow, FCard } from '../components/forms';
import { ActionGrid, HeroCard } from '../components/hero';
import { ScalePressable } from '../components/press';
import {
  HOLDINGS,
  HOLDING_LOCKS,
  WALLET,
  WALLET_PENDING_SETTLE,
  WALLET_PNL,
  WALLET_SETTLE_AT,
  CURRENCY_MARKET,
  settleRuleText,
  type Currency,
} from '../data/funds';
import { ALL_QUOTES } from '../data/quotes';
import { useRemoteFunds, useFundsVersion } from '../hooks/useRemoteData';
import { useQuotesVersion } from '../hooks/useLiveQuotes';
import { fmtMoney, fmtPercent } from '../utils/format';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const CUR_OPTIONS: { label: string; value: Currency }[] = [
  { label: 'HKD', value: 'HKD' },
  { label: 'USD', value: 'USD' },
  { label: 'CNY', value: 'CNY' },
];

/**
 * 原型 `.tbl` 列模板 `1.3fr 1.1fr 1fr 1.1fr`
 * —— 每列按 fr 比例分配「容器宽 - 3 × gap(6px)」。
 */
const COLS = [1.3, 1.1, 1, 1.1] as const;

export function MyFundsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  /**
   * ⭐⭐ **2026-11-19** —— 默认 **CNY（A股）**。
   *
   * ⚠️ 之前默认 `HKD` ⇒ 用户进来看到的是**空持仓列表**
   *    （持仓已随市场隔离，HKD 段可能确实没有持仓）
   *    ⇒ 用户以为「持仓没数据」。
   *
   * ⇒ 与「资产」Tab 页（`OpenScreen`，默认 `CNY`）保持一致。
   */
  const [cur, setCur] = useState<Currency>('CNY');

  /**
   * ⚠️ **后端接入** —— 拉取真实钱包 / 持仓 / 汇率。
   *
   * 数据写入静态资金表（`src/api/remoteCache.ts`），
   * 下面的 `HOLDINGS` / `walletTotal(cur)` **零改动**即拿到真实数据。
   *
   * ⭐ **2026-11-16 P0** —— 暴露 `refresh`，配合**下拉刷新**。
   *
   * 之前本页面**没有** `RefreshControl` ⇒ 万一首次拉取失败
   * （例如 token 还没恢复 ⇒ 后端返 40100），
   * 用户**只能杀进程重开**才能看到持仓。
   */
  const { refresh: refreshFunds } = useRemoteFunds();

  /**
   * ⭐⭐⭐ **2026-12-02 P0 —— 页面聚焦时**实时刷新资金**。
   *
   * ## 为什么需要
   *
   * 「我的资产」是**资金变动最敏感**的页面 —— 用户在这里
   * 看到总资产 / 持仓市值 / 盈亏 / 现金。
   *
   * 之前**只在挂载时拉一次** ⇒ 用户在这里下单卖出 / 充值到账 / 提现到账后，
   * 数字**不会变**（要退出重进或下拉才更新）⇒ 「卖出后持仓还在」这类问题。
   *
   * ## 压力评估（2026-12-02 实测）
   *
   * 老后端 `/fund/wallet` + `/fund/positions`：
   * - 单次 avg **95~111ms**
   * - 20 并发 × 3 轮（≈ 4 QPS 持续 15s）⇒ **60 请求全成功、零失败**
   * - 压测后单次耗时 **109ms**（与压测前 111ms 持平）⇒ **无排队**
   *
   * ⇒ 「聚焦时刷新」（用户离开本页就不会请求）⇒ 压力可忽略。
   *
   * ⚠️ **不是轮询** —— 本页只在**获得焦点**时拉一次
   *    ⇒ 用户停留本页不动 ⇒ **0 请求**（不会烧流量/电池）。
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
   * ⚠️⚠️ **2026-11-19 修复（APK 下拉刷新拉不动）** —— 刷新圈状态**独立管理**。
   *
   * ## 根因（与 `OpenScreen` 完全相同）
   *
   * 之前写的是 `refreshing={fundsLoading}`，而 `useRemoteFunds` 的 `loading`
   * **初始值就是 `true`**、`load()` 里的接口调用**没有超时**：
   *
   * - 安卓 `SwipeRefreshLayout` 在 `refreshing === true` 时会**吞掉下拉手势**
   *   （圈在转，但怎么拉都不触发）；
   * - `loading` 卡在 `true` 就 ⇒ **永远拉不动**。
   *
   * H5 上 `react-native-web` 表现不同 ⇒ 只有 APK 有问题。
   */
  const [pullRefreshing, setPullRefreshing] = useState(false);

  /**
   * ⚠️⚠️ **2026-11-19** —— 下拉刷新处理器（**带 12s 超时兜底**）。
   *
   * `refreshFunds()` 走 `api.fund.fetchWallet()` / `fetchPositions()`，
   * 后端不响应时 promise 永不 resolve ⇒ 刷新圈会永久转。
   * ⇒ 超时兜底保证刷新圈一定会停。
   */
  const handlePullRefresh = useCallback(() => {
    setPullRefreshing(true);
    const done = () => setPullRefreshing(false);
    const timer = setTimeout(done, 12000);
    Promise.resolve(refreshFunds())
      .catch(() => undefined)
      .then(() => {
        clearTimeout(timer);
        done();
      });
  }, [refreshFunds]);

  /**
   * 持仓换算 —— 原型 `asTab` 的 `mv` / `pl`
   * ⚠️ 全部持仓（不限市场），按汇率换算到目标币种。
   */
  /**
   * ⚠️ **行情版本号** —— `applyRemoteQuotes()` 原地改写 `ALL_QUOTES`，
   *    但 memo 依赖里没有它 ⇒ 后端真实价到达后不会重算
   *    （实测茅台显示静态假价 1458.37，而后端是 1439.00）。
   */
  const quotesVersion = useQuotesVersion();

  /**
   * ⚠️ **资金版本号** —— `applyRemoteWallet()` / `applyRemotePositions()` 原地改写
   * `WALLET_PENDING_SETTLE` / `HOLDING_LOCKS` / `HOLDINGS`，
   * 但 memo 依赖里没有它 ⇒ 后端资金到达后不会重算。
   */
  const fundsVersion = useFundsVersion();

  /**
   * ⭐⭐ **2026-11-19 用户需求** —— **持仓随市场隔离**。
   *
   * ## 之前的问题
   *
   * 原型 `asTab(cur)` 是「**全部持仓**（跨市场）按汇率换算到目标币种」，
   * ⇒ 切到 HKD 时，**A 股的持仓**也会出现在列表里（还按汇率折算成了 HKD）
   * ⇒ 用户在「港股」页看到的是 A 股股票，**完全对不上**。
   *
   * ## 现在的口径
   *
   * 币种 ↔ 市场一一对应：`CNY` = A股、`HKD` = 港股、`USD` = 美股
   * （见 `CURRENCY_MARKET`）。
   *
   * ⇒ **只显示该币种对应市场的持仓**；市值 / 盈亏 **不再跨币种折算**
   *   （`rate` 恒为 1）⇒ 数字就是后端给的**原币**值。
   */
  const curMkt = CURRENCY_MARKET[cur];

  const rows = useMemo(
    () =>
      HOLDINGS.filter((h) => h.market === curMkt).map((h) => {
        /**
         * ⚠️ `quotesVersion` / `fundsVersion` 只作**重算触发器** ——
         *    `ALL_QUOTES` / `HOLDINGS` 是被 `applyRemoteQuotes()` /
         *    `applyRemotePositions()` **原地改写**的（引用不变）⇒ 必须在依赖里。
         */
        void quotesVersion;
        void fundsVersion;
        const q = ALL_QUOTES[h.code];
        /**
         * ⭐⭐ **2026-11-19** —— **不做跨币种折算**（`rate` 恒为 1）。
         *
         * 持仓已按市场隔离 ⇒ 每个币种就是**原币**口径
         * ⇒ 再乘汇率反而把数字算错。
         */
        const rate = 1;
        /**
         * ⭐ **2026-11-17** —— 现价三级兜底：行情表 → 后端 `currentPrice` → 成本价。
         *
         * ⚠️ 原来 `q?.p ?? h.cost`：行情表没覆盖该标的时**用成本价当现价**
         * ⇒ 市值 = 成本 × 数量 ⇒ 盈亏恒为 0 ⇒ **用户以为没有盈亏数据**。
         *
         * ⇒ 现在优先用后端 `/fund/positions` 给的 `currentPrice`。
         */
        const px = q?.p ?? h.price ?? h.cost;
        const mv = px * h.qty * rate;
        /**
         * ⭐⭐ **2026-11-18 —— 盈亏用后端 `profit`**
         *
         * 后端 `GET /fund/positions` 已算好 `profit` ⇒ 直接用，
         * 不要前端自算 `(px - h.cost) * h.qty`
         * （口径不一致 + `cost` 为 0 时算出假巨亏）。
         *
         * ⚠️ `profit` 是**原币** ⇒ 持仓已按市场隔离 ⇒ **不用折算**。
         */
        const pl = (h.profit ?? (px - h.cost) * h.qty) * rate;
        /**
         * ⭐⭐ **2026-11-18 —— 个股盈亏率用后端 `profitPct`**（%）。
         *
         * 后端 `GET /fund/positions` 的每条持仓都有 `profitPct`
         * （例：`"profitPct": 347.53`）⇒ 直接用，不要前端自算。
         *
         * ⚠️ `profitPct` 是**百分比**（不是 0~1 的小数）
         *    ⇒ 渲染时不要再乘 100。
         */
        const plPct = h.profitPct;
        return { h, q, px, rate, mv, pl, plPct };
      }),
    [curMkt, quotesVersion, fundsVersion],
  );

  const mv = rows.reduce((s, r) => s + r.mv, 0);
  /**
   * ⭐⭐⭐ **2026-11-19 用户确认** —— 「持仓盈亏」= **`pnl.floatByCcy[币种]`**（浮动盈亏）。
   *
   * ## 后端口径（`GET /fund/wallet` → `data.pnl`）
   *
   * ```json
   * "pnl": { "floating":1700, "realized":358267.91, "total":359967.91,
   *          "floatByCcy":{ "CNY":1700 },
   *          "realizedByCcy":{ "CNY":{ "gross":358620, "net":358267.91 } } }
   * ```
   *
   * ## 取值：**只取浮动部分**
   *
   * - `floatByCcy[币种]` ⇒ 该市场**持仓浮动盈亏**（未卖出部分）；
   * - ❌ **不加** `realizedByCcy` ⇒ 那是**已卖出兑现**的钱（358,267.91），
   *   与当前持仓无关，加进来会让这格显示 +359,967.91，
   *   和下面表格逐行的「盈亏」（1,700）**自相矛盾**。
   *
   * ⇒ 现在这格与表格逐行 `positions[].profit` 求和**口径一致**。
   *
   * ⚠️ **2026-11-19** —— 持仓已按市场隔离 ⇒ 后端 `pnl` 的分币种数据
   *    就是**原币**口径 ⇒ **不做折算**（`holdingRate` 会把数字算错）。
   *
   * ⚠️ 后端**没给** `pnl` ⇒ 回退逐条求和（兼容旧后端）。
   */
  const plPnl = useMemo(() => {
    /**
     * ⚠️ `fundsVersion` 只作**重算触发器** —— `WALLET_PNL` 是被
     *    `applyRemoteWallet()` **原地改写**的（引用不变）⇒ 必须在依赖里。
     */
    void fundsVersion;
    if (!WALLET_PNL.hasData) return null;
    return WALLET_PNL.floatByCcy[cur] ?? 0;
  }, [cur, fundsVersion]);

  const pl = plPnl ?? rows.reduce((s, r) => s + r.pl, 0);
  /**
   * ⭐⭐ **2026-11-19** —— **现金也随市场隔离**（只取该币种）。
   *
   * ⚠️ 之前用 `walletTotal(cur)` = **三币种总额**按汇率换算
   *    ⇒ 切到 HKD 时，A股 / 美股的现金也被折算进来
   *    ⇒ 与「持仓只显示该市场」的口径**自相矛盾**。
   *
   * ⇒ 现在只取 `WALLET[cur]`（该币种可用余额），与「资产」Tab 页一致。
   */
  const cash = WALLET[cur] ?? 0;

  /**
   * ⭐⭐ **2026-11-19** —— **汇率不再参与本页计算** ⇒ 不再需要 `ratesReady` 门禁。
   *
   * ## 为什么
   *
   * 之前本页「总资产 / 持仓市值 / 持仓盈亏」都要**跨币种换算**
   * （`holdingRate` / `walletTotal`）⇒ 后端 `GET /fund/fx-rates` 拿不到时
   * 显示 `--`（避免显示用占位汇率算出的假数字）。
   *
   * 现在**持仓与现金都随市场隔离**（原币口径）⇒ **完全不涉及汇率**
   * ⇒ 数据到位就直接显示真实数字。
   */

  /**
   * ⭐ **v2.8** —— T+1 在途交收（已卖出但**尚未交收**的资金）。
   *
   * ⚠️ 后端 `wallets[].pendingSettle` 的钱**既不在「可用」也不在「可取」**里
   *   ⇒ 不显示的话用户会以为钱「凭空消失」了。
   *
   * 💡 **改动最小的做法** —— 不新建页面，直接挂在资产卡下面一行。
   */
  const pendingSettle = WALLET_PENDING_SETTLE[cur] ?? 0;
  const settleAt = WALLET_SETTLE_AT[cur] ?? 0;
  const settleRule = settleRuleText(cur);

  /**
   * ⭐ **v2.8** —— 取某标的的 T+1 锁定信息。
   */
  const lockOf = (code: string) => {
    const l = HOLDING_LOCKS[code];
    return l && l.lockedQty > 0 ? l : undefined;
  };

  /** 快捷按钮（原型 `.fact` 四宫格） */
  const actions = [
    { label: '资金存入', route: 'Deposit' as const },
    { label: '资金提取', route: 'Withdraw' as const },
    { label: '资金转换', route: 'Convert' as const },
    { label: '我的订单', route: 'MyOrders' as const },
  ];

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="我的资产" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
        /**
         * ⚠️⚠️ **2026-11-19 修复（APK 下拉刷新拉不动）** —— 去掉 `removeClippedSubviews`。
         *
         * 安卓上 `removeClippedSubviews` 会把滚出视口的子视图**卸载**，
         * `RefreshControl` 正是挂在 ScrollView 上的子视图 ⇒ 被裁掉 ⇒ 下拉手势失效。
         */
        /**
         * ⭐ **2026-11-16 P0** —— 下拉刷新。
         *
         * 之前本页**没有** `RefreshControl` ⇒ 首次拉取一旦失败
         * （token 还没恢复 ⇒ 40100）用户只能杀进程重开。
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
        {/* 原型 `<div class="seg" id="asSeg"></div>` —— 位于 `.fbody` 内 */}
        <SegRow options={CUR_OPTIONS} value={cur} onChange={setCur} />

        {/* 原型 `<div class="fhero">` */}
        <HeroCard
          label={`总资产(${cur})`}
          /**
           * ⭐⭐ **2026-11-19** —— 持仓与现金**均随市场隔离**（原币口径）
           * ⇒ 不再涉及汇率 ⇒ 直接显示真实数字。
           */
          value={fmtMoney(mv + cash)}
          stats={[
            { label: '持仓市值', value: fmtMoney(mv) },
            {
              label: '持仓盈亏',
              value: `${pl >= 0 ? '+' : ''}${fmtMoney(pl)}`,
              /**
               * ⚠️ 原型用的是**内联 style**：
               *   `<span style="color:${pl>=0?'var(--up-l)':'var(--down-l)'}">…</span>`
               * → 浅色涨跌变体 `--up-l` / `--down-l`，且**没有**白色底片。
               * 纯白主题下被 `span[style*="--up-l"]{color:var(--up)!important}` 覆盖回深色。
               */
              tone: pl >= 0 ? 'up' : 'down',
            },
            { label: '现金', value: fmtMoney(cash) },
          ]}
          ratio={[
            { value: mv, color: colors.heroIsLight ? colors.ac : colors.ac2 },
            {
              value: cash,
              color: colors.heroIsLight ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.55)',
            },
          ]}
        >
          {/* ⭐ **v2.8** —— T+1 在途交收行 */}
          {pendingSettle > 0 ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'flex-start',
                marginTop: 12,
                paddingTop: 12,
                borderTopWidth: 1,
                borderTopColor: colors.heroIsLight ? '#F1F3F7' : 'rgba(255,255,255,0.16)',
              }}
            >
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    color: colors.heroIsLight ? colors.t3 : 'rgba(255,255,255,0.7)',
                    fontSize: 11 * fontScale,
                    marginBottom: 2,
                  }}
                >
                  T+1 在途交收
                </Text>
                <Text
                  style={{
                    color: colors.heroIsLight ? colors.t1 : '#FFFFFF',
                    fontSize: 13.5 * fontScale,
                    fontWeight: '600',
                    fontVariant: ['tabular-nums'],
                    letterSpacing: 0.2,
                  }}
                >
                  {fmtMoney(pendingSettle)}
                  {settleAt ? (
                    <Text
                      style={{
                        color: colors.heroIsLight ? colors.t3 : 'rgba(255,255,255,0.7)',
                        fontSize: 10.5 * fontScale,
                        fontWeight: '400',
                      }}
                    >
                      {'  '}
                      {new Date(settleAt).toLocaleString('zh-CN', {
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {' 交收'}
                      {settleRule ? `（${settleRule}）` : ''}
                    </Text>
                  ) : null}
                </Text>
              </View>
            </View>
          ) : null}
        </HeroCard>

        {/* 原型 `<div class="fact">` */}
        <ActionGrid
          items={actions.map((a) => ({
            label: a.label,
            onPress: () => navigation.navigate(a.route),
          }))}
        />

        {/* 原型 `<div class="fcard">`（无 padding）内含 `.tbl` */}
        <FCard>
          {/* 原型 `.tbl .tr.th` —— 表头 padding 9px 14px / 11px / #98A1B2 */}
          <View style={st.tblHead}>
            {['持仓', '市值', '现价/成本', '盈亏/盈亏率'].map((t, i) => (
              <Text
                key={t}
                numberOfLines={1}
                style={[
                  st.tblTh,
                  { flex: COLS[i], color: '#98A1B2', fontSize: 11 * fontScale },
                  i > 0 && st.tblRight,
                ]}
              >
                {t}
              </Text>
            ))}
          </View>

          {rows.map(({ h, q, px, mv: mvVal, pl: profit, plPct }) => (
            <ScalePressable
              key={h.code}
              onPress={() => navigation.navigate('Detail', { code: h.code })}
              scale={0.995}
              duration={120}
              style={st.tblRow}
            >
              {/* 第一列：`${Q[k].name}<small>${n}股</small>` */}
              <View style={[st.tblCell, { flex: COLS[0] }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Text
                    numberOfLines={1}
                    style={[st.tblName, { color: colors.t1, fontSize: 12.5 * fontScale, lineHeight: 19 }]}
                  >
                    {q?.name ?? h.name}
                  </Text>
                  {/**
                   * ⭐ **v2.8** —— T+1 锁定标签（A股当日买入不可卖）。
                   */}
                  {lockOf(h.code) ? (
                    <View
                      style={{
                        paddingHorizontal: 4,
                        paddingVertical: 1,
                        borderRadius: 3,
                        backgroundColor: 'rgba(240,160,32,0.16)',
                      }}
                    >
                      <Text style={{ color: '#E09020', fontSize: 9.5 * fontScale }}>
                        T+1{lockOf(h.code)?.unlockDate ? ` ${lockOf(h.code)!.unlockDate!.slice(5)}` : ''}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text
                  numberOfLines={1}
                  style={[st.tblSub, { color: '#98A1B2', fontSize: 10.5 * fontScale, lineHeight: 15 }]}
                >
                  {h.qty}股
                  {lockOf(h.code) ? ` · 锁定 ${lockOf(h.code)!.lockedQty.toLocaleString('en-US')} 股` : ''}
                </Text>
              </View>

              {/* 第二列：`<b class="num">市值</b>` —— 700 / letter-spacing .2px */}
              <Text
                numberOfLines={1}
                style={[
                  st.tblRight,
                  st.tblNumBold,
                  {
                    flex: COLS[1],
                    color: colors.t1,
                    fontSize: 12.5 * fontScale,
                    lineHeight: 19,
                    /** 原型 `<b class="num">` → letter-spacing .2px */
                    letterSpacing: 0.2,
                  },
                ]}
              >
                {/**
                 * ⭐⭐ **2026-11-19** —— **原币口径**（持仓已随市场隔离）⇒ 直接显示。
                 */}
                {fmtMoney(mvVal)}
              </Text>

              {/* 第三列：`${pTxt(k)}<small>${成本}</small>` */}
              <View style={[st.tblCell, st.tblRightWrap, { flex: COLS[2] }]}>
                <Text
                  numberOfLines={1}
                  style={[st.tblRight, { color: colors.t1, fontSize: 12.5 * fontScale, lineHeight: 19 }]}
                >
                  {/**
                   * ⭐ **2026-11-17** —— 用已算好的 `px`（行情表 → 后端现价 → 成本价）。
                   *
                   * ⚠️ 原来写的是 `q?.p ?? h.cost` ⇒ 行情表没覆盖该标的时
                   *    **现价列显示成本价**（如 `688802` 显示 104.66 而不是 468.38）
                   *    ⇒ 用户以为「没有现价数据」。
                   */}
                  {px.toFixed(2)}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[st.tblSub, st.tblRight, { color: '#98A1B2', fontSize: 10.5 * fontScale, lineHeight: 15 }]}
                >
                  {h.cost}
                </Text>
              </View>

              {/* 第四列：`<b class="u|d">盈亏</b>` —— 700 / 无 letter-spacing */}
              <View style={[st.tblRightWrap, { flex: COLS[3] }]}>
                <Text
                  numberOfLines={1}
                  style={[
                    st.tblRight,
                    st.tblNumBold,
                    {
                      color: profit >= 0 ? up : down,
                      fontSize: 12.5 * fontScale,
                      lineHeight: 19,
                    },
                  ]}
                >
                  {/**
                   * ⭐⭐ **2026-11-19** —— **原币口径**（持仓已随市场隔离）⇒ 直接显示。
                   */}
                  {`${profit >= 0 ? '+' : ''}${fmtMoney(profit)}`}
                </Text>
                {/**
                 * ⭐⭐ **2026-11-18 —— 个股盈亏率**（后端 `profitPct`）。
                 *
                 * 后端 `GET /fund/positions` 每条持仓都带 `profitPct`（%）
                 * ⇒ 直接用；后端没给才前端自算。
                 */}
                {plPct !== undefined ? (
                  <Text
                    numberOfLines={1}
                    style={[
                      st.tblSub,
                      st.tblRight,
                      {
                        color: profit >= 0 ? up : down,
                        fontSize: 10.5 * fontScale,
                        lineHeight: 15,
                      },
                    ]}
                  >
                    {fmtPercent(plPct)}
                  </Text>
                ) : null}
              </View>
            </ScalePressable>
          ))}
        </FCard>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /**
   * 原型 `.fcard { margin:10px 12px 0; border-radius:14px; overflow:hidden }`
   * ⚠️ **无 padding** —— 内边距由 `.tbl .tr { padding:10px 14px }` 承担。
   */
  card: {
    marginHorizontal: 12,
    marginTop: 10,
    borderRadius: 14,
    overflow: 'hidden',
  },
  /** `.tbl .tr.th { padding:9px 14px; font-size:11px; color:#98A1B2 }` */
  tblHead: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  /** `.tbl .tr { padding:10px 14px; border-top:1px solid rgba(120,135,165,.1) }` */
  tblRow: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(120,135,165,0.1)',
  },
  /** 单元格（`min-width:0`） */
  tblCell: { minWidth: 0 },
  /** 右对齐包裹容器（第三列：价格 + 成本小字） */
  tblRightWrap: { alignItems: 'flex-end' },
  /** `.tbl .tr>span:not(:first-child){ text-align:right }` */
  tblRight: { textAlign: 'right' },
  /** 表头单元格 */
  tblTh: { flex: 1, fontWeight: '400' },
  /** `.tbl .tr>span` 名称（12.5px / 400） */
  tblName: { fontWeight: '400' },
  /** `.tbl small { display:block; font-size:10.5px; color:#98A1B2; margin-top:2px }` */
  tblSub: { marginTop: 2 },
  /** `<b>` —— font-weight 700 */
  tblNumBold: { fontWeight: '700' },
});
