/**
 * OTC 市场 —— 对应原型 `index.html` 的 `F.OTC`
 *
 * 原型（L1823）：
 * ```js
 * F.OTC=()=>{
 *   const L=[['TCEHY','腾讯ADR',78.52,1.2],['BYDDY','比亚迪ADR',28.14,-.8], ...];
 *   fpage('OTC 市场',`<div class="fnote">OTC（场外交易）证券流动性较低、价差较大，请注意交易风险</div>
 *   <div class="fcard">${tbl(['代码','名称','最新价','涨跌幅'],
 *     L.map(x=>({c:[`<b>${x[0]}</b>`,x[1],`<b class="num">${x[2].toFixed(2)}</b>`,pc(x[3])],
 *       on:`toast('${x[1]} · OTC 仅支持限价单')`}),'1fr 1.3fr 1fr 1fr')}</div>`);
 * };
 * ```
 *
 * ⚠️ `.fnote` 与 `.fcard` 都在 `.fbody` 内 → 必须放进 `ScrollView`。
 * ⚠️ 单元格样式：
 *   - 代码 = `<b>` → 700，**不带** `.num`
 *   - 名称 = 普通文本 → 400
 *   - 最新价 = `<b class="num">` → 700 + letter-spacing .2
 *   - 涨跌幅 = `pc()` = `<b class="u|d">` → 700，**不带** `.num`
 */
import React, { useEffect, useState } from 'react';
import { View, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { Note, FCard } from '../components/forms';
import { TblHead, TblRow, TblText, TblNum, TblBold } from '../components/table';
import { useToast } from '../components/toast';
import { fmtPercent } from '../utils/format';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiOtc } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function OtcScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const { showToast } = useToast();

  /**
   * ⚠️ **后端接入** —— OTC 行情（`GET /market/otc`）。
   *
   * 后端实测返回 1 条真实数据（TCEHY 腾讯ADR，78.52，+1.2%）。
   * 后端为空 ⇒ 回退原型静态 `OTC_LIST`。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remote, setRemote] = useState<ApiOtc[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market.fetchOtc().then(
      (r) => {
        if (alive) setRemote(r ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  /**
   * ⚠️ **纯后端数据**（2026-11-12）—— 不再回退静态 `OTC_LIST`。
   * 后端 `/market/otc` 实测返回 1 条真实数据。
   */
  const rows = remote;

  /** 表格列（原型 `--cols: 1fr 1.3fr 1fr 1fr`） */
  const COLS = [
    { flex: 1, title: '代码' },
    { flex: 1.3, title: '名称' },
    { flex: 1, title: '最新价' },
    { flex: 1, title: '涨跌幅' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="OTC 市场" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        <Note>OTC（场外交易）证券流动性较低、价差较大，请注意交易风险</Note>

        <FCard>
          <TblHead cols={COLS} />
          {rows.map((it) => {
            const c = it.changePct >= 0 ? up : down;
            return (
              <TblRow
                key={it.code}
                cols={COLS}
                onPress={() => showToast(`${it.name} · OTC 仅支持限价单`)}
              >
                {/* `<b>` —— 不带 `.num` */}
                <TblBold>{it.code}</TblBold>
                {/* 普通文本 */}
                <TblText>{it.name}</TblText>
                {/* `<b class="num">` */}
                <TblNum>{it.price.toFixed(2)}</TblNum>
                {/* `pc()` = `<b class="u|d">` —— 不带 `.num` */}
                <TblBold color={c}>{fmtPercent(it.changePct)}</TblBold>
              </TblRow>
            );
          })}
        </FCard>
      </ScrollView>
    </View>
  );
}
