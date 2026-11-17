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
import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  RefreshControl, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { SegRow, FCard } from '../components/forms';
import { ActionGrid, HeroCard } from '../components/hero';
import { ScalePressable } from '../components/press';
import {
  HOLDINGS,
  HOLDING_LOCKS,
  holdingRate,
  walletTotal,
  WALLET_PENDING_SETTLE,
  WALLET_SETTLE_AT,
  settleRuleText,
  type Currency,
} from '../data/funds';
import { ALL_QUOTES } from '../data/quotes';
import { useRemoteFunds, useFundsVersion } from '../hooks/useRemoteData';
import { useQuotesVersion } from '../hooks/useLiveQuotes';
import { fmtMoney } from '../utils/format';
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
  const [cur, setCur] = useState<Currency>('HKD');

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
  const { refresh: refreshFunds, loading: fundsLoading } = useRemoteFunds();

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

  const rows = useMemo(
    () =>
      HOLDINGS.map((h) => {
        const q = ALL_QUOTES[h.code];
        const rate = holdingRate(h.market, cur);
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
        const pl = (px - h.cost) * h.qty * rate;
        return { h, q, rate, mv, pl };
      }),
    [cur, quotesVersion, fundsVersion],
  );

  const mv = rows.reduce((s, r) => s + r.mv, 0);
  const pl = rows.reduce((s, r) => s + r.pl, 0);
  const cash = walletTotal(cur);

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
        removeClippedSubviews={Platform.OS === 'android'}
        /**
         * ⭐ **2026-11-16 P0** —— 下拉刷新。
         *
         * 之前本页**没有** `RefreshControl` ⇒ 首次拉取一旦失败
         * （token 还没恢复 ⇒ 40100）用户只能杀进程重开。
         */
        refreshControl={
          <RefreshControl
            refreshing={fundsLoading}
            onRefresh={refreshFunds}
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
            {['持仓', '市值', '现价/成本', '盈亏'].map((t, i) => (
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

          {rows.map(({ h, q, mv: mvVal, pl: profit }) => (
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
                {fmtMoney(mvVal)}
              </Text>

              {/* 第三列：`${pTxt(k)}<small>${成本}</small>` */}
              <View style={[st.tblCell, st.tblRightWrap, { flex: COLS[2] }]}>
                <Text
                  numberOfLines={1}
                  style={[st.tblRight, { color: colors.t1, fontSize: 12.5 * fontScale, lineHeight: 19 }]}
                >
                  {(q?.p ?? h.cost).toFixed(2)}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[st.tblSub, st.tblRight, { color: '#98A1B2', fontSize: 10.5 * fontScale, lineHeight: 15 }]}
                >
                  {h.cost}
                </Text>
              </View>

              {/* 第四列：`<b class="u|d">盈亏</b>` —— 700 / 无 letter-spacing */}
              <Text
                numberOfLines={1}
                style={[
                  st.tblRight,
                  st.tblNumBold,
                  {
                    flex: COLS[3],
                    color: profit >= 0 ? up : down,
                    fontSize: 12.5 * fontScale,
                    lineHeight: 19,
                  },
                ]}
              >
                {profit >= 0 ? '+' : ''}
                {fmtMoney(profit)}
              </Text>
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
