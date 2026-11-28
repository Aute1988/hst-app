/**
 * 榜单 —— 对应原型 `index.html` 的 `F.榜单` / `rkTab(t)` / `rkM(m)`
 *
 * 原型（L1817-1822）：
 * ```js
 * F.榜单=()=>{fpage('榜单',`<div class="seg" id="rkSeg"></div><div class="seg" id="rkM"></div><div class="fcard" id="rkBody"></div>`);rkTab(RK.t)};
 * function rkTab(t){
 *   RK.t=t;
 *   seg('rkSeg',['涨幅榜','跌幅榜','成交额榜','换手率榜'],t,'rkTab');
 *   seg('rkM',['全部','A股','港股','美股'],RK.m,'rkM');
 *   const mm={港股:'HK',美股:'US',A股:'CN'}[RK.m], r=rng(t);
 *   const L=STK.filter(k=>!mm||Q[k].mkt===mm).map(k=>({k,c:chg(k),a:r()*80+2,h:r()*6+.2}));
 *   const key={涨幅榜:x=>-x.c,跌幅榜:x=>x.c,成交额榜:x=>-x.a,换手率榜:x=>-x.h}[t];
 *   L.sort((a,b)=>key(a)-key(b));
 *   const last={成交额榜:x=>x.a.toFixed(1)+'亿',换手率榜:x=>x.h.toFixed(2)+'%'}[t];
 *   fill('rkBody',tbl(['#','股票','最新价',last?t.replace('榜',''):'涨跌幅'],
 *     L.map((x,i)=>({c:[`<b class="rk${i<3?' t':''}">${i+1}</b>`,nm(x.k),pb(x.k),
 *       last?last(x):pc(x.c)],on:`openDetail('${x.k}')`})),'.4fr 1.7fr 1fr 1fr'));
 * }
 * ```
 *
 * ⚠️ **PRNG 种子是榜单类型**（`rng(t)`）—— 换 Tab 数据完全不同；换市场**不换种子**。
 * ⚠️ **PRNG 调用顺序**：每股票 2 次（`a` 成交额 → `h` 换手率），`c` 是真实涨跌幅（不随机）。
 * ⚠️ **市场筛选顺序**：先 `filter` 再 `map` → PRNG 只作用于筛选后的股票。
 * ⚠️ `.seg` × 2 与 `.fcard` 都在 `.fbody` 内 → 必须放进 `ScrollView`。
 * ⚠️ 排名徽标 `.rk` —— 18×18 圆角 5px，前三名用 `.rk.t`（强调色底 + 白字）。
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { SegRow, FCard } from '../components/forms';
import { AccentGradient } from '../components/hero';
import { TblHead, TblRow, TblText, TblNum, TblBold, TblSub } from '../components/table';
import { ALL_QUOTES } from '../data/quotes';
import { useQuotesVersion } from '../hooks/useLiveQuotes';
import { RANK_TYPES, RANK_MARKETS, type RankType, type RankMarket } from '../data/features';
import { fmtPercent, normalizeDigits } from '../utils/format';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiRankItem } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const TYPE_OPTIONS: { label: string; value: RankType }[] = RANK_TYPES.map((t) => ({
  label: t,
  value: t,
}));

const MKT_OPTIONS: { label: string; value: RankMarket }[] = RANK_MARKETS.map((t) => ({
  label: t,
  value: t,
}));

const MKT_KEY: Partial<Record<RankMarket, string>> = {
  A股: 'CN',
  港股: 'HK',
  美股: 'US',
};

/**
 * ⚠️ **后端接入** —— 前端榜单类型 → 后端 `GET /market/rank` 的 `type` 参数。
 *
 * 后端枚举：`gain`（涨幅）/ `loss`（跌幅）/ `amount`（成交额）/ `turnover`（换手率）。
 */
const RANK_TYPE_TO_API: Record<RankType, api.market.RankType> = {
  涨幅榜: 'gain',
  跌幅榜: 'loss',
  成交额榜: 'amount',
  换手率榜: 'turnover',
};

/** 前端市场 → 后端 `market` 参数 */
const RANK_MKT_TO_API: Record<RankMarket, 'all' | 'CN' | 'HK' | 'US'> = {
  全部: 'all',
  A股: 'CN',
  港股: 'HK',
  美股: 'US',
};

export function RankScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();

  const [type, setType] = useState<RankType>('涨幅榜');
  const [mkt, setMkt] = useState<RankMarket>('全部');

  /**
   * ⚠️ **后端接入** —— 榜单数据（`GET /market/rank`）。
   *
   * 后端实测返回 20 条真实数据，含 `{code,name,p,prev,change,amount,turnover}`。
   * 后端为空时回退到原型静态榜单（保证演示有内容）。
   *
   * ⚠️ 审计模式（`?audit=1`）跳过远端，避免污染静态基线。
   */
  const [remoteRows, setRemoteRows] = useState<ApiRankItem[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market
      .fetchRank(RANK_TYPE_TO_API[type], RANK_MKT_TO_API[mkt], 1, 20)
      .then(
        (r) => {
          if (alive) setRemoteRows(r?.list ?? []);
        },
        () => {},
      );
    return () => {
      alive = false;
    };
  }, [type, mkt]);

  /** ⚠️ **行情版本号** —— 后端真实价原地覆盖静态表 ⇒ memo 需依赖它 */
  const quotesVersion = useQuotesVersion();

  /** 排名数据（与原型 `rkTab` 一致：确定性随机 + 排序规则） */
  const rows = useMemo(() => {
    /** 后端有数据 ⇒ 直接用 */
    if (remoteRows.length) {
      return remoteRows.map((r) => ({
        code: r.code,
        name: r.name,
        price: r.p,
        change: r.change,
        amount: r.amount,
        turnover: r.turnover,
      }));
    }
    /**
     * ⚠️ **纯后端（2026-11-12）** —— 不再回退原型静态榜单。
     *
     * 之前回退 `buildRankList(...)`（用 `rng()` 伪随机生成的**假涨幅榜**）
     * ⇒ 后端返回空时页面显示的是**随机数榜单**。
     *
     * ⇒ 现在：后端为空 ⇒ 展示空列表（由页面渲染空态）。
     */
    return [];
  }, [mkt, type, remoteRows, quotesVersion]);

  /** 最后一列的文案（成交额榜 → 成交额，换手率榜 → 换手率） */
  const lastCol = type === '成交额榜' ? '成交额' : type === '换手率榜' ? '换手率' : '涨跌幅';

  /** 表格列（原型 `--cols: .4fr 1.7fr 1fr 1fr`） */
  const COLS = [
    { flex: 0.4, title: '#' },
    { flex: 1.7, title: '股票' },
    { flex: 1, title: '最新价' },
    { flex: 1, title: lastCol },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="榜单" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
      >
        <SegRow options={TYPE_OPTIONS} value={type} onChange={setType} />
        <SegRow options={MKT_OPTIONS} value={mkt} onChange={setMkt} />

        <FCard>
          <TblHead cols={COLS} />
          {rows.map((row, i) => {
            const q = ALL_QUOTES[row.code];
            const c = row.change >= 0 ? up : down;
            const lastValue =
              type === '成交额榜'
                ? `${row.amount.toFixed(1)}亿`
                : type === '换手率榜'
                  ? `${row.turnover.toFixed(2)}%`
                  : fmtPercent(row.change);
            /**
             * ⚠️ **后端接入** —— 后端榜单自带 `name` 与 `p`，
             *   静态行情表里查不到的标的（如美股 `gb_msft`）也能正常显示。
             */
            const dispName = row.name ?? q?.name ?? row.code;
            const dispCode = q?.code ?? row.code;
            const dispPrice = row.price ?? q?.p ?? 0;
            const dispDigits = q?.d ?? 2;
            return (
              <TblRow
                key={row.code}
                cols={COLS}
                onPress={() => navigation.navigate('Detail', { code: row.code })}
              >
                {/* `<b class="rk${i<3?' t':''}">` —— 排名徽标 */}
                <View style={{ minWidth: 0 }}>
                  {/**
                   * ⚠️ `.rk{ display:inline-block; width:18px; height:18px; border-radius:5px;
                   *         background:#EEF0F4; font-size:11px; text-align:center;
                   *         line-height:18px; color:#677085 }`
                   * ⚠️ `.rk.t{ background:var(--acg); color:#fff }` —— **是渐变**！
                   *    → computed `background-color` 是 `transparent`（渐变在 background-image）。
                   *    → RN 侧必须也用渐变，否则会多出一个「实色盒子」。
                   */}
                  {i < 3 ? (
                    <AccentGradient style={styles.rankBadge}>
                      <Text
                        style={{
                          color: '#FFFFFF',
                          fontSize: 11 * fontScale,
                          /**
                           * ⚠️ `<b>` 默认 `font-weight:bolder`，父级 400 → 计算值 **700**。
                           */
                          fontWeight: '700',
                          textAlign: 'center',
                          lineHeight: 18 * fontScale,
                        }}
                      >
                        {i + 1}
                      </Text>
                    </AccentGradient>
                  ) : (
                    <View style={[styles.rankBadge, { backgroundColor: '#EEF0F4' }]}>
                      <Text
                        style={{
                          color: '#677085',
                          fontSize: 11 * fontScale,
                          fontWeight: '700',
                          textAlign: 'center',
                          lineHeight: 18 * fontScale,
                        }}
                      >
                        {i + 1}
                      </Text>
                    </View>
                  )}
                </View>

                {/* `nm(k)`：名称 + 代码 */}
                <View style={{ minWidth: 0 }}>
                  <TblText>{dispName}</TblText>
                  <TblSub>{dispCode}</TblSub>
                </View>

                {/* `pb(k)` = `<b class="num">` */}
                {/* ⚠️ `dispDigits` 来自后端 `d` ⇒ 必须夹紧（否则 `toFixed(2640)` 抛错崩页） */}
                <TblNum>{dispPrice.toFixed(normalizeDigits(dispDigits))}</TblNum>

                {/* `pc()` = `<b class="u|d">` 或普通文本（成交额/换手率） */}
                {type === '涨幅榜' || type === '跌幅榜' ? (
                  <TblBold color={c}>{lastValue}</TblBold>
                ) : (
                  <TblText>{lastValue}</TblText>
                )}
              </TblRow>
            );
          })}
        </FCard>
      </ScrollView>
    </View>
  );
}

/** 原型 `.rk{ display:inline-block; width:18px; height:18px; border-radius:5px;
 *  background:#EEF0F4; font-size:11px; text-align:center; line-height:18px; color:#677085 }` */
const styles = {
  rankBadge: {
    width: 18,
    height: 18,
    borderRadius: 5,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
};
