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
import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { HeroCard } from '../components/hero';
import { FCard } from '../components/forms';
import { TblHead, TblRow, TblText, TblNum, TblBold } from '../components/table';
import { type SectorDef } from '../data/features';
import { fmtPercent, fxOrDash } from '../utils/format';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiSector, ApiSectorDetail } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function SectorScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, up, down } = useTheme();

  /**
   * ⭐⭐ **2026-11-28** —— **路由参数：直接打开某个板块的详情**。
   *
   * 原型 `openSector(n, v, lead)` = 点哪个板块就进哪个板块的详情。
   * 市场页的板块卡片现在直接带 `sector` 参数跳过来。
   */
  const route = useRoute<RouteProp<RootStackParamList, 'Sector'>>();
  const routeSector = route.params?.sector;

  /**
   * ⚠️ **路由参数变化时同步**（如从市场页直接进详情 ⇒ 再进列表 ⇒ 再进详情）。
   *
   * ⭐ **2026-11-28** —— 改成**派生状态**（不再用 `useEffect` + `setState`）：
   *   路由参数优先级**高于**本地状态 ⇒ 避免 `setState` 同步触发的级联渲染。
   */
  const routeSectorDef: SectorDef | null = routeSector
    ? {
        name: routeSector.name,
        change: routeSector.change,
        leader: routeSector.leader,
      }
    : null;

  /** 当前打开的板块（null = 列表页） */
  const [localOpen, setLocalOpen] = useState<SectorDef | null>(null);

  /** 路由参数优先，其次本地状态 */
  const open = routeSectorDef ?? localOpen;

  /** 关闭详情（路由进来的 ⇒ 返回上一页；列表进来的 ⇒ 回列表） */
  const closeDetail = () => {
    if (routeSectorDef) {
      navigation.goBack();
    } else {
      setLocalOpen(null);
    }
  };

  /**
   * ⚠️ **后端接入** —— 板块列表（`GET /market/sectors`）。
   *
   * 后端实测返回 11 个真实板块（白酒 / 新能源 / 汽车 / 金融 …）。
   * 后端为空时回退静态 `SECTOR_DEFS`。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remoteSectors, setRemoteSectors] = useState<ApiSector[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market.fetchSectors().then(
      (r) => {
        if (alive) setRemoteSectors(r ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  /**
   * ⚠️ **纯后端数据**（2026-11-12）—— 不再回退静态 `SECTOR_DEFS`。
   * 后端 `/market/sectors` 实测返回 11 个真实板块。
   */
  const sectors = remoteSectors;

  if (open) {
    return <SectorDetail sector={open} onBack={closeDetail} />;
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
          {sectors.map((s) => {
            const c = s.change >= 0 ? up : down;
            return (
              <TblRow
                key={s.name}
                cols={COLS}
                onPress={() => setLocalOpen({ name: s.name, change: s.change, leader: s.leader })}
              >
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

  /**
   * ⚠️ **后端接入** —— 板块详情（`GET /market/sectors/{name}/detail`）。
   *
   * 后端返回 `{name, change, leader, up, down, inflow, stocks:[{code,name,price,change}]}`。
   * 后端不可用 / 返回空 ⇒ 回退原型静态明细。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [detail, setDetail] = useState<ApiSectorDetail | null>(null);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market.fetchSectorDetail(sector.name).then(
      (d) => {
        if (alive) setDetail(d);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [sector.name]);

  /**
   * ⚠️ **纯后端（2026-11-12）** —— 不再回退 `buildSectorDetail()`。
   *
   * 之前回退的是 `rng()` 伪随机生成的**假成分股 / 假上涨家数 / 假净流入**。
   */
  const upCount = detail?.up ?? 0;
  const downCount = detail?.down ?? 0;
  /**
   * ⭐⭐ **2026-11-28** —— **净流入格式化**。
   *
   * 后端旧版返回**裸 float**（`3556.204186` ⇒ 页面显示 `3556.204186`，无单位）
   * ⇒ 现在后端返回**带单位的字符串**（`+35.6亿`）
   * ⇒ 但要**兼容旧版 float**（滚动发布期间两套后端可能同时在跑）。
   */
  const inflow = useMemo(() => {
    const raw = detail?.inflow;
    if (raw === undefined || raw === null) return '+0.0亿';
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw) || raw === 0) return '+0.0亿';
      return `${raw >= 0 ? '+' : ''}${raw.toFixed(1)}亿`;
    }
    return String(raw);
  }, [detail?.inflow]);
  const stocks = detail?.stocks ?? [];
  const sectorChange = detail?.change ?? sector.change;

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
          value={`${sectorChange >= 0 ? '+' : ''}${sectorChange.toFixed(2)}%`}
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
                {/* ⚠️ **2026-11-14 实测** —— 后端美股成分股 `price = 0` ⇒ 显示 `--` */}
                <TblNum>{fxOrDash(s.price)}</TblNum>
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
