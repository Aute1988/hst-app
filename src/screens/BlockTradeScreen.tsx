/**
 * 大宗交易 —— 对应原型 `index.html` 的 `F.大宗交易` / `bkTab(t)`。
 *
 * 原型（`index.html` L1757-1759）：
 * ```js
 * F.大宗交易=()=>{fpage('大宗交易',`
 *   <div class="fhero">
 *     <small>今日大宗成交额（亿）</small>
 *     <b class="num">48.62</b>
 *     <div class="frow3 num">
 *       <div><small>成交笔数</small>126</div>
 *       <div><small>溢价成交</small>18.3%</div>
 *       <div><small>机构专用</small>42笔</div>
 *     </div>
 *   </div>
 *   <div class="seg" id="bkSeg"></div>
 *   <div class="fcard" id="bkBody"></div>`);bkTab('全部')};
 *
 * function bkTab(t){
 *   seg('bkSeg',['全部','溢价','折价'],t,'bkTab');
 *   const r=rng('bk');
 *   const L=STK.map(k=>({
 *       k,
 *       pr:(r()-.65)*16,
 *       amt:(r()*9+.3).toFixed(2),
 *       buy:['机构专用','中信证券总部','华泰证券上海','国泰君安深圳'][r()*4|0]
 *     }))
 *     .filter(x=>t==='全部'||(t==='溢价'?x.pr>0:x.pr<=0));
 *   fill('bkBody',tbl(
 *     ['股票 / 买方','成交价','溢价率','成交额(亿)'],
 *     L.map(x=>({
 *       c:[`${Q[x.k].name}<small>${x.buy}</small>`,
 *          `<b class="num">${fx(Q[x.k].p*(1+x.pr/100),Q[x.k].d)}</b>`,
 *          pc(x.pr),
 *          x.amt],
 *       on:`openDetail('${x.k}')`
 *     })),
 *     '1.7fr 1fr .9fr .9fr'));
 * }
 * ```
 *
 * ⚠️ **数据完全由 PRNG 生成** —— 没有静态列表。
 *    调用顺序必须是：`pr` → `amt` → `buy`（每个 stock 一次），
 *    否则数值全对不上。必须使用 `src/utils/rng.ts` 的原型同款 LCG。
 */
import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { SegRow, FCard } from '../components/forms';
import { HeroCard } from '../components/hero';
import { TblHead, TblRow, TblCell, TblText, TblNum, TblBold, TblSub } from '../components/table';
import { NUM_TEXT_STYLE } from '../theme/tokens';
import { rng } from '../utils/rng';
import { ALL_QUOTES, ALL_STOCK_CODES } from '../data/quotes';
import { fx } from '../utils/format';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Filter = '全部' | '溢价' | '折价';

const FILTERS: { label: string; value: Filter }[] = [
  { label: '全部', value: '全部' },
  { label: '溢价', value: '溢价' },
  { label: '折价', value: '折价' },
];

/** 买方营业部池（对应原型内联数组） */
const BUYERS = ['机构专用', '中信证券总部', '华泰证券上海', '国泰君安深圳'];

interface BlockTradeRow {
  code: string;
  /** 溢价率（%） */
  pr: number;
  /** 成交额（亿）文本 */
  amt: string;
  /** 买方营业部 */
  buy: string;
}

/**
 * 生成大宗交易列表 —— 与原型 `bkTab` 的数据生成逻辑逐行对应。
 *
 * ⚠️ 关键：PRNG 的调用顺序必须完全一致
 *    （每个 stock 依次取 `pr` → `amt` → `buy`）。
 */
function buildBlockTrades(): BlockTradeRow[] {
  const r = rng('bk');
  return ALL_STOCK_CODES.map((k) => {
    const pr = (r() - 0.65) * 16;
    const amt = (r() * 9 + 0.3).toFixed(2);
    const buy = BUYERS[Math.floor(r() * 4)];
    return { code: k, pr, amt, buy };
  });
}

/** 一次性生成（原型每次切 Tab 都重新 `rng('bk')`，结果一致 —— 种子固定） */
const ALL_ROWS = buildBlockTrades();

export function BlockTradeScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const [filter, setFilter] = useState<Filter>('全部');

  const list = useMemo(() => {
    if (filter === '溢价') return ALL_ROWS.filter((x) => x.pr > 0);
    if (filter === '折价') return ALL_ROWS.filter((x) => x.pr <= 0);
    return ALL_ROWS;
  }, [filter]);

  /** 表格列（原型 `--cols: 1.7fr 1fr .9fr .9fr`） */
  const COLS = useMemo(
    () => [
      { flex: 1.7, title: '股票 / 买方' },
      { flex: 1, title: '成交价' },
      { flex: 0.9, title: '溢价率' },
      { flex: 0.9, title: '成交额(亿)' },
    ],
    [],
  );

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="大宗交易" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* ---------------- `.fhero` ---------------- */}
        <HeroCard
          label="今日大宗成交额（亿）"
          value="48.62"
          stats={[
            { label: '成交笔数', value: '126' },
            { label: '溢价成交', value: '18.3%' },
            { label: '机构专用', value: '42笔' },
          ]}
        />

        {/* ---------------- `.seg` ---------------- */}
        <SegRow options={FILTERS} value={filter} onChange={setFilter} />

        {/* ---------------- `.fcard > .tbl` ---------------- */}
        <FCard>
          <TblHead cols={COLS} />
          {list.length === 0 ? (
            <View style={st.empty}>
              <Text style={{ color: colors.t3, fontSize: 13.5 * fontScale }}>暂无数据</Text>
            </View>
          ) : (
            list.map((x) => {
              const q = ALL_QUOTES[x.code];
              const price = fx((q?.p ?? 0) * (1 + x.pr / 100), q?.d ?? 2);
              const isUp = x.pr > 0;
              return (
                <TblRow
                  key={`${x.code}-${x.buy}`}
                  cols={COLS}
                  onPress={() => navigation.navigate('Detail', { code: x.code })}
                >
                  {/**
                   * 首列原型是 `${name}<small>${buy}</small>` ——
                   * `<small>` 是 block 子元素（`.tbl small{ display:block }`），
                   * 所以「名称」和「买方」是上下两行。
                   */}
                  <View style={st.nameCell}>
                    <TblText>{q?.name ?? x.code}</TblText>
                    <TblSub>{x.buy}</TblSub>
                  </View>

                  {/* `<b class="num">` —— 700 字重 + tabular-nums + letter-spacing .2px */}
                  <TblNum>{price}</TblNum>

                  {/**
                   * `pc(pr)` → `<b class="u|d">` ——
                   * ⚠️ **不带** `.num`！原型 `pc()` 只输出 `<b class="u">`，
                   *    所以既无 letter-spacing 也无 tabular-nums。
                   */}
                  <TblBold color={isUp ? up : down}>
                    {isUp ? '+' : ''}
                    {x.pr.toFixed(2)}%
                  </TblBold>

                  {/* 普通文本（无 `.num`，故无 tabular-nums / letter-spacing） */}
                  <TblText>{x.amt}</TblText>
                </TblRow>
              );
            })
          )}
        </FCard>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /** 首列：名称 + 买方（`<small>` 是 block 元素） */
  nameCell: { flex: 1, minWidth: 0 },
  /** `.tbl .tr` 空数据态：`'<div class="empty" style="padding:30px 0">暂无数据</div>'` */
  empty: { alignItems: 'center', paddingVertical: 30 },
});
