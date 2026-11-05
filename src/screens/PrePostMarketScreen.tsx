/**
 * 盘前盘后榜 —— 对应原型 `index.html` 的 `F.盘前盘后榜` / `ppTab(t)`
 *
 * 原型（L1824-1825）：
 * ```js
 * F.盘前盘后榜=()=>{fpage('盘前盘后榜',`<div class="seg" id="ppSeg"></div><div class="fcard" id="ppBody"></div>`);ppTab('盘前')};
 * function ppTab(t){
 *   seg('ppSeg',['盘前','盘后'],t,'ppTab');
 *   const r=rng(t);
 *   fill('ppBody',tbl(['股票',t+'价','涨跌幅','收盘价'],
 *     STK.filter(k=>Q[k].mkt==='US').map(k=>({k,c:(r()-.4)*8}))
 *       .sort((a,b)=>b.c-a.c)
 *       .map(x=>({c:[nm(x.k),`<b class="num">${fx(Q[x.k].p*(1+x.c/100))}</b>`,pc(x.c),pTxt(x.k)],
 *         on:`openDetail('${x.k}')`}),'1.5fr 1fr 1fr 1fr'));
 * }
 * ```
 *
 * ⚠️ **PRNG 种子是 Tab 名**（'盘前' / '盘后'）—— 每个 Tab 的数据完全不同。
 * ⚠️ `.seg` 与 `.fcard` 都在 `.fbody` 内 → 必须放进 `ScrollView`。
 * ⚠️ 单元格样式：
 *   - `nm(k)` = 名称 + `<small>` 代码
 *   - `<b class="num">` = 盘前/盘后价
 *   - `pc()` = `<b class="u|d">` = 涨跌幅（不带 `.num`）
 *   - `pTxt(k)` = 收盘价（**普通文本**，无 `<b>`、无 `.num`）
 */
import React, { useMemo, useState } from 'react';
import { View, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { SegRow, FCard } from '../components/forms';
import { TblHead, TblRow, TblText, TblNum, TblBold, TblSub } from '../components/table';
import { STOCKS_BY_MKT, ALL_QUOTES } from '../data/quotes';
import { buildPrePost } from '../data/features';
import { fmtPercent } from '../utils/format';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Tab = '盘前' | '盘后';

const TABS: { label: string; value: Tab }[] = [
  { label: '盘前', value: '盘前' },
  { label: '盘后', value: '盘后' },
];

export function PrePostMarketScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();

  const [tab, setTab] = useState<Tab>('盘前');

  const rows = useMemo(() => {
    const prices: Record<string, number> = {};
    for (const c of STOCKS_BY_MKT.US) prices[c] = ALL_QUOTES[c]?.p ?? 0;
    return buildPrePost(tab, STOCKS_BY_MKT.US, prices);
  }, [tab]);

  /** 表格列（原型 `--cols: 1.5fr 1fr 1fr 1fr`，第 2 列标题随 Tab 变化） */
  const COLS = [
    { flex: 1.5, title: '股票' },
    { flex: 1, title: `${tab}价` },
    { flex: 1, title: '涨跌幅' },
    { flex: 1, title: '收盘价' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="盘前盘后榜" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        <SegRow options={TABS} value={tab} onChange={setTab} />

        <FCard>
          <TblHead cols={COLS} />
          {rows.map((row) => {
            const q = ALL_QUOTES[row.code];
            const c = row.change >= 0 ? up : down;
            return (
              <TblRow
                key={row.code}
                cols={COLS}
                onPress={() => navigation.navigate('Detail', { code: row.code })}
              >
                {/* `nm(k)`：名称 + 代码 */}
                <View style={{ minWidth: 0 }}>
                  <TblText>{q?.name ?? row.code}</TblText>
                  <TblSub>{q?.code ?? row.code}</TblSub>
                </View>

                {/* `<b class="num">` */}
                <TblNum>{row.price.toFixed(2)}</TblNum>

                {/* `pc()` = `<b class="u|d">` —— 不带 `.num` */}
                <TblBold color={c}>{fmtPercent(row.change)}</TblBold>

                {/* `pTxt(k)` —— 普通文本 */}
                <TblText>{(q?.p ?? 0).toFixed(q?.d ?? 2)}</TblText>
              </TblRow>
            );
          })}
        </FCard>
      </ScrollView>
    </View>
  );
}
