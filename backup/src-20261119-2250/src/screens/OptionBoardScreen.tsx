/**
 * 期权榜单 —— 对应原型 `index.html` 的 `F.期权榜单` / `opTab(t)`
 *
 * 原型（L1826-1829）：
 * ```js
 * F.期权榜单=()=>{fpage('期权榜单',`<div class="seg" id="opSeg"></div><div class="fcard" id="opBody"></div>`);opTab('成交量')};
 * function opTab(t){
 *   seg('opSeg',['成交量','未平仓量','隐含波动率'],t,'opTab');
 *   const r=rng('op'+t),L=[];
 *   ['NVDA','TSLA','AAPL','MSFT','GOOGL'].forEach(k=>[1,-1].forEach(s=>{
 *     const st=Math.round(Q[k].p*(1+s*r()*.08)/5)*5;
 *     L.push({nm:`${k} 251031 ${st}${s>0?'C':'P'}`,cp:s>0,px:r()*12+.5,c:(r()-.5)*80,v:r()*30+1,iv:r()*60+25});
 *   }));
 *   const key={成交量:x=>-x.v,未平仓量:x=>-x.v,隐含波动率:x=>-x.iv}[t];
 *   L.sort((a,b)=>key(a)-key(b));
 *   fill('opBody',tbl(['合约','价格','涨跌幅',t==='隐含波动率'?'IV':t],
 *     L.map(x=>({c:[`${x.nm}<small class="${x.cp?'u':'d'}">${x.cp?'看涨 Call':'看跌 Put'}</small>`,
 *       `<b class="num">${x.px.toFixed(2)}</b>`,pc(x.c),
 *       t==='隐含波动率'?x.iv.toFixed(1)+'%':(t==='成交量'?x.v:x.v*1.6).toFixed(1)+'万'],
 *       on:`toast('${x.nm} · 期权交易需开通期权权限')`}),'1.9fr .9fr 1fr .9fr'));
 * }
 * ```
 *
 * ⚠️ **PRNG 种子 = `'op' + Tab 名`**，每个 Tab 的数据完全不同。
 * ⚠️ **PRNG 调用顺序**（每标的 × 2 方向，共 5 次/组）：
 *   1. `strike`（`r()*.08`）
 *   2. `px`（`r()*12+.5`）
 *   3. `c`（`(r()-.5)*80`）
 *   4. `v`（`r()*30+1`）
 *   5. `iv`（`r()*60+25`）
 * ⚠️ 排序键：`未平仓量` 用 `-x.v`（**不是** `-x.v*1.6`），
 *    `*1.6` 只出现在**显示值**里 —— 排序与显示是两套逻辑。
 * ⚠️ `.seg` 与 `.fcard` 都在 `.fbody` 内 → 必须放进 `ScrollView`。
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
import { useToast } from '../components/toast';
import { OPTION_SORTS, type OptionSort } from '../data/features';
import { fmtPercent } from '../utils/format';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiOption } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const SORT_OPTIONS: { label: string; value: OptionSort }[] = OPTION_SORTS.map((t) => ({
  label: t,
  value: t,
}));

/**
 * ⚠️ **后端接入** —— 前端排序 Tab → 后端 `GET /market/options?sort=`。
 *
 * 后端枚举：`volume`（成交量）/ `openInterest`（未平仓量）/ `iv`（隐含波动率）。
 */
const SORT_TO_API: Record<OptionSort, 'volume' | 'openInterest' | 'iv'> = {
  成交量: 'volume',
  未平仓量: 'openInterest',
  隐含波动率: 'iv',
};

export function OptionBoardScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const { showToast } = useToast();

  const [sort, setSort] = useState<OptionSort>('成交量');

  /**
   * ⚠️ **后端接入** —— 期权榜单（`GET /market/options`）。
   *
   * 后端实测返回真实合约（NVDA 251031 185C 等），含
   * `{name, call, price, changePct, volume, openInterest, iv}`。
   * 后端为空 ⇒ 展示空列表（不再造假数据）。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remote, setRemote] = useState<ApiOption[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market.fetchOptions(SORT_TO_API[sort]).then(
      (r) => {
        if (alive) setRemote(r ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [sort]);

  /**
   * ⚠️ **纯后端（2026-11-12）** —— 不再回退 `buildOptionList()`。
   *
   * 之前回退的是 `rng()` 伪随机生成的**假期权合约**。
   */
  const rows = useMemo(() => remote, [remote]);

  /** 表格列（原型 `--cols: 1.9fr .9fr 1fr .9fr`，第 4 列标题随 Tab 变化） */
  const COLS = [
    { flex: 1.9, title: '合约' },
    { flex: 0.9, title: '价格' },
    { flex: 1, title: '涨跌幅' },
    { flex: 0.9, title: sort === '隐含波动率' ? 'IV' : sort },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="期权榜单" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        <SegRow options={SORT_OPTIONS} value={sort} onChange={setSort} />

        <FCard>
          <TblHead cols={COLS} />
          {rows.map((it) => {
            const c = it.changePct >= 0 ? up : down;
            /**
             * ⚠️ **2026-11-12 修复** —— 原型「未平仓量」Tab 的显示值是 `x.v*1.6`，
             *   那是**原型演示数据**的换算；后端已直接给 `openInterest` 字段
             *   （实测 `{volume:18.5, openInterest:12}`）⇒ 应显示 `openInterest`。
             *   原实现读 `it.volume * 1.6` ⇒ 「未平仓量」Tab 显示的是**成交量**。
             */
            const last =
              sort === '隐含波动率'
                ? `${it.iv.toFixed(1)}%`
                : sort === '成交量'
                  ? `${it.volume.toFixed(1)}万`
                  : `${it.openInterest.toFixed(1)}万`;
            return (
              <TblRow
                key={it.name}
                cols={COLS}
                onPress={() => showToast(`${it.name} · 期权交易需开通期权权限`)}
              >
                {/* 合约名 + `<small class="u|d">` 看涨/看跌 */}
                <View style={{ minWidth: 0 }}>
                  <TblText>{it.name}</TblText>
                  {/**
                   * ⚠️ 原型 `<small class="u|d">` 的涨跌色**不生效** ——
                   *    CSS 特异度 `.tbl small`（0,1,1）> `.u`/`.d`（0,1,0）
                   *    → 恒为灰色 `#98A1B2`。
                   */}
                  <TblSub>{it.call ? '看涨 Call' : '看跌 Put'}</TblSub>
                </View>

                {/* `<b class="num">` */}
                <TblNum>{it.price.toFixed(2)}</TblNum>

                {/* `pc()` = `<b class="u|d">` —— 不带 `.num` */}
                <TblBold color={c}>{fmtPercent(it.changePct)}</TblBold>

                {/* 普通文本 */}
                <TblText>{last}</TblText>
              </TblRow>
            );
          })}
        </FCard>
      </ScrollView>
    </View>
  );
}
