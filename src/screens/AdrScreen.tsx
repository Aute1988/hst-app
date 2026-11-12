/**
 * 港股 ADR —— 对应原型 `index.html` 的 `F.港股ADR`
 *
 * 原型（L1815）：
 * ```js
 * F.港股ADR=()=>{
 *   const r=rng('adr');
 *   fpage('港股 ADR',`<div class="fnote">ADR 价格按 1 USD = 7.78 HKD 换算为港元，反映美股隔夜表现对港股开盘的指引</div>
 *   <div class="fcard">${tbl(['股票','港股价','ADR换算价','溢价'],
 *     STK.filter(k=>Q[k].mkt==='HK').map(k=>{
 *       const a=Q[k].p*(1+(r()-.5)*.03);
 *       return {c:[nm(k),pb(k),`<b class="num">${a.toFixed(2)}</b>`,pc((a/Q[k].p-1)*100)],on:`openDetail('${k}')`};
 *     }),'1.5fr 1fr 1.1fr .9fr')}</div>`);
 * };
 * ```
 *
 * ⚠️ `.fnote` 与 `.fcard` **都在 `.fbody`（可滚动区）内** → RN 侧必须放进 `ScrollView`，
 *    否则审计时根节点里找不到（表现为「缺」）。
 *
 * ⚠️ 单元格样式严格对应原型：
 *   - `nm(k)` = 名称 + `<small>` 代码 → 普通文本（400）+ `.tbl small`（10.5px / #98A1B2）
 *   - `pb(k)` = `<b class="num">` → 700 + letter-spacing .2 + tabular-nums
 *   - ADR 换算价 = `<b class="num">` → 同上
 *   - 溢价 = `pc()` = `<b class="u|d">` → 700，**不带** `.num`（无 letter-spacing）
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { Note, FCard } from '../components/forms';
import { TblHead, TblRow, TblText, TblNum, TblBold, TblSub } from '../components/table';
import { ALL_QUOTES } from '../data/quotes';
import { fmtPercent } from '../utils/format';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiAdr } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function AdrScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();

  /**
   * ⚠️ **后端接入** —— 港股 ADR（`GET /market/adr`）。
   *
   * 后端实测返回 `{rate: 8.404669, list:[{code,name,hkPrice,adrPrice,premium}]}`。
   * 后端为空 ⇒ 回退原型静态 `buildAdrList`。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remote, setRemote] = useState<ApiAdr | null>(null);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market.fetchAdr().then(
      (r) => {
        if (alive) setRemote(r);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  /**
   * ADR 换算价 —— **纯后端**（`GET /market/adr`）。
   *
   * ⚠️ 之前回退 `buildAdrList()`（`rng('adr')` 伪随机生成的**假 ADR 溢价**）
   * ⇒ 现在后端为空就展示空列表，不再造假数据。
   */
  const rows = useMemo(() => {
    if (!remote?.list?.length) return [];
    return remote.list.map((r) => ({
      code: r.code,
      name: r.name,
      hkPrice: r.hkPrice,
      adrPrice: r.adrPrice,
      premium: r.premium,
    }));
  }, [remote]);

  /** 表格列（原型 `--cols: 1.5fr 1fr 1.1fr .9fr`） */
  const COLS = useMemo(
    () => [
      { flex: 1.5, title: '股票' },
      { flex: 1, title: '港股价' },
      { flex: 1.1, title: 'ADR换算价' },
      { flex: 0.9, title: '溢价' },
    ],
    [],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="港股 ADR" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        <Note>ADR 价格按 1 USD = 7.78 HKD 换算为港元，反映美股隔夜表现对港股开盘的指引</Note>

        <FCard>
          <TblHead cols={COLS} />
          {rows.map((row) => {
            const q = ALL_QUOTES[row.code];
            const c = row.premium >= 0 ? up : down;
            /**
             * ⚠️ **后端接入** —— 后端自带 `name` / `hkPrice`，
             *   静态行情表查不到的标的也能正常显示。
             */
            const dispName = row.name ?? q?.name ?? row.code;
            const dispCode = q?.code ?? row.code;
            const hkPrice = row.hkPrice ?? q?.p ?? 0;
            return (
              <TblRow
                key={row.code}
                cols={COLS}
                onPress={() => navigation.navigate('Detail', { code: row.code })}
              >
                {/* `nm(k)`：名称 + 代码（`<small>` 为 block 子元素） */}
                <View style={{ minWidth: 0 }}>
                  <TblText>{dispName}</TblText>
                  <TblSub>{dispCode}</TblSub>
                </View>

                {/* `pb(k)` = `<b class="num">` */}
                <TblNum>{hkPrice.toFixed(2)}</TblNum>

                {/* `<b class="num">` */}
                <TblNum>{row.adrPrice.toFixed(2)}</TblNum>

                {/* `pc()` = `<b class="u|d">` —— 不带 `.num` */}
                <TblBold color={c}>{fmtPercent(row.premium)}</TblBold>
              </TblRow>
            );
          })}
        </FCard>
      </ScrollView>
    </View>
  );
}
