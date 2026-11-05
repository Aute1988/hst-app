/**
 * 行业板块 —— 对应原型 `index.html` 的 `F.行业板块` / `openSector(n, v, lead)`
 *
 * 原型（L1833-1834）：
 * ```js
 * F.行业板块=()=>{fpage('行业板块',`<div class="fcard">${tbl(['板块','涨跌幅','领涨股'],
 *   SECTORS.map(s=>({c:[`<b>${s[0]}</b>`,pc(s[1]),s[2]],on:`openSector('${s[0]}',${s[1]},'${s[2]}')`})),
 *   '1.4fr 1fr 1fr')}</div>`)};
 * function openSector(n,v,lead){
 *   const r=rng(n);
 *   const comp=[{n:lead,c:v>0?20:v*2}]
 *     .concat(['中科','华创','海川','金桥','信达','远望'].map(x=>({n:x+n.slice(0,2),c:v+(r()-.5)*8})));
 *   fpage(n,`<div class="fhero"><small>板块涨跌幅</small><b class="num">${v>0?'+':''}${v.toFixed(2)}%</b>
 *     <div class="frow3 num"><div><small>上涨家数</small>${(r()*60+40)|0}</div>
 *       <div><small>下跌家数</small>${(r()*10)|0}</div>
 *       <div><small>主力净流入</small>+${(r()*30+5).toFixed(1)}亿</div></div></div>
 *   <div class="fcard">${tbl(['成分股','最新价','涨跌幅'],
 *     comp.sort((a,b)=>b.c-a.c).map(x=>({c:[x.n,`<b class="num">${(r()*80+5).toFixed(2)}</b>`,pc(x.c)],
 *       on:`toast('${x.n} · 个股详情')`})),'1.6fr 1fr 1fr')}</div>`);
 * }
 * ```
 *
 * ⚠️ **PRNG 调用顺序**（同一个 `r` 贯穿整个板块详情页）：
 *   1. 6 次 —— 6 个成分股的 `c`（涨跌幅）
 *   2. 3 次 —— hero 三格统计（上涨家数 / 下跌家数 / 主力净流入）
 *   3. 7 次 —— 排序后 7 只成分股的最新价（**在排序之后取**）
 *
 * ⚠️ 板块列表页的单元格：
 *   - 板块名 = `<b>` → 700，**不带** `.num`
 *   - 涨跌幅 = `pc()` = `<b class="u|d">` → 700，**不带** `.num`
 *   - 领涨股 = 普通文本 → 400
 *
 * ⚠️ 详情页「最新价」= `<b class="num">` → 700 + letter-spacing .2。
 */
import React, { useState } from 'react';
import { View, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { HeroCard } from '../components/hero';
import { FCard } from '../components/forms';
import { TblHead, TblRow, TblText, TblNum, TblBold } from '../components/table';
import { SECTOR_DEFS, buildSectorDetail, type SectorDef } from '../data/features';
import { fmtPercent } from '../utils/format';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function SectorScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, up, down } = useTheme();

  /** 当前打开的板块（null = 列表页） */
  const [open, setOpen] = useState<SectorDef | null>(null);

  if (open) {
    return <SectorDetail sector={open} onBack={() => setOpen(null)} />;
  }

  /** 表格列（原型 `--cols: 1.4fr 1fr 1fr`） */
  const COLS = [
    { flex: 1.4, title: '板块' },
    { flex: 1, title: '涨跌幅' },
    { flex: 1, title: '领涨股' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="行业板块" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        <FCard>
          <TblHead cols={COLS} />
          {SECTOR_DEFS.map((s) => {
            const c = s.change >= 0 ? up : down;
            return (
              <TblRow key={s.name} cols={COLS} onPress={() => setOpen(s)}>
                {/* `<b>` —— 不带 `.num` */}
                <TblBold>{s.name}</TblBold>
                {/* `pc()` = `<b class="u|d">` —— 不带 `.num` */}
                <TblBold color={c}>{fmtPercent(s.change)}</TblBold>
                {/* 普通文本 */}
                <TblText>{s.leader}</TblText>
              </TblRow>
            );
          })}
        </FCard>
      </ScrollView>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 板块详情（对应原型 `openSector` 的第二层页面）
 * ------------------------------------------------------------------ */

function SectorDetail({
  sector,
  onBack,
}: {
  sector: SectorDef;
  onBack: () => void;
}) {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, up, down } = useTheme();

  const { up: upCount, down: downCount, inflow, stocks } = buildSectorDetail(sector);

  /** 表格列（原型 `--cols: 1.6fr 1fr 1fr`） */
  const COLS = [
    { flex: 1.6, title: '成分股' },
    { flex: 1, title: '最新价' },
    { flex: 1, title: '涨跌幅' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title={sector.name} onBack={onBack} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* `.fhero` 大数字汇总卡 */}
        <HeroCard
          label="板块涨跌幅"
          value={`${sector.change >= 0 ? '+' : ''}${sector.change.toFixed(2)}%`}
          valueSize={26}
          stats={[
            { label: '上涨家数', value: String(upCount) },
            { label: '下跌家数', value: String(downCount) },
            { label: '主力净流入', value: inflow },
          ]}
        />

        <FCard>
          <TblHead cols={COLS} />
          {stocks.map((s) => {
            const sc = s.change >= 0 ? up : down;
            return (
              <TblRow
                key={s.code}
                cols={COLS}
                onPress={() => navigation.navigate('Detail', { code: s.code })}
              >
                {/* 普通文本 */}
                <TblText>{s.name}</TblText>
                {/* `<b class="num">` */}
                <TblNum>{s.price.toFixed(2)}</TblNum>
                {/* `pc()` = `<b class="u|d">` —— 不带 `.num` */}
                <TblBold color={sc}>{fmtPercent(s.change)}</TblBold>
              </TblRow>
            );
          })}
        </FCard>
      </ScrollView>
    </View>
  );
}
