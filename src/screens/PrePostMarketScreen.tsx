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
import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { SegRow, FCard } from '../components/forms';
import { TblHead, TblRow, TblText, TblNum, TblBold, TblSub } from '../components/table';
import { ALL_QUOTES } from '../data/quotes';
import { useQuotesVersion } from '../hooks/useLiveQuotes';
import { fmtPercent, normalizeDigits } from '../utils/format';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiPrePost } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Tab = '盘前' | '盘后';

const TABS: { label: string; value: Tab }[] = [
  { label: '盘前', value: '盘前' },
  { label: '盘后', value: '盘后' },
];

/** 前端 Tab → 后端 `session` 参数 */
const TAB_TO_API: Record<Tab, 'pre' | 'post'> = { 盘前: 'pre', 盘后: 'post' };

export function PrePostMarketScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();

  const [tab, setTab] = useState<Tab>('盘前');

  /**
   * ⚠️ **后端接入** —— 盘前/盘后行情（`GET /market/pre-post?session=`）。
   *
   * 后端实测返回 `{session, list:[{code,name,prePrice,prePct,closePrice}]}`。
   * 后端为空 ⇒ 回退原型静态 `buildPrePost`。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remote, setRemote] = useState<ApiPrePost | null>(null);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market.fetchPrePost(TAB_TO_API[tab]).then(
      (r) => {
        if (alive) setRemote(r);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [tab]);

  /**
   * 盘前 / 盘后行情 —— **纯后端**（`GET /market/pre-post?session=`）。
   *
   * ⚠️ 之前回退 `buildPrePost()`（`rng()` 伪随机生成的**假盘前价**）
   * ⇒ 现在后端为空就展示空列表，不再造假数据。
   */
  /** ⚠️ **行情版本号** —— 后端真实价原地覆盖静态表 ⇒ memo 需依赖它 */
  const quotesVersion = useQuotesVersion();

  const rows = useMemo(() => {
    if (!remote?.list?.length) return [];
    return remote.list.map((r) => ({
      code: r.code,
      name: r.name,
      price: r.prePrice,
      change: r.prePct,
      closePrice: r.closePrice,
    }));
  }, [tab, remote, quotesVersion]);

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
            /**
             * ⚠️ **后端接入** —— 后端自带 `name` / `closePrice`。
             */
            const dispName = row.name ?? q?.name ?? row.code;
            const dispCode = q?.code ?? row.code;
            const closePrice = row.closePrice ?? q?.p ?? 0;
            return (
              <TblRow
                key={row.code}
                cols={COLS}
                onPress={() => navigation.navigate('Detail', { code: row.code })}
              >
                {/* `nm(k)`：名称 + 代码 */}
                <View style={{ minWidth: 0 }}>
                  <TblText>{dispName}</TblText>
                  <TblSub>{dispCode}</TblSub>
                </View>

                {/* `<b class="num">` */}
                <TblNum>{row.price.toFixed(2)}</TblNum>

                {/* `pc()` = `<b class="u|d">` —— 不带 `.num` */}
                <TblBold color={c}>{fmtPercent(row.change)}</TblBold>

                {/* `pTxt(k)` —— 普通文本 */}
                <TblText>{closePrice.toFixed(normalizeDigits(q?.d, 2))}</TblText>
              </TblRow>
            );
          })}
        </FCard>
      </ScrollView>
    </View>
  );
}
