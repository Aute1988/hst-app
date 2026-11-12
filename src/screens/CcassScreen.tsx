/**
 * 数仓分析 —— 对应原型 `index.html` 的 `F.数仓分析` / `ccTab(k)`
 *
 * 原型（L1809-1812）：
 * ```js
 * F.数仓分析=()=>{fpage('数仓分析',`<div class="fnote">数据来源：港交所中央结算系统（CCASS）每日披露的参与者持股</div>
 *   <div class="seg" id="ccSeg"></div><div class="fcard fp" id="ccSum"></div><div class="fcard" id="ccBody"></div>`);ccTab('00700')};
 * function ccTab(k){
 *   seg('ccSeg',STK.filter(s=>Q[s].mkt==='HK').map(s=>[Q[s].name,s]),k,'ccTab');
 *   const r=rng('cc'+k);
 *   fill('ccSum',`<div class="kv4 num" style="margin:0">
 *     <div><small>CCASS持股</small>${(r()*20+65).toFixed(1)}%</div>
 *     <div><small>前十集中度</small>${(r()*20+45).toFixed(1)}%</div>
 *     <div><small>5日变动</small>${pc((r()-.5)*2)}</div>
 *     <div><small>参与者</small>${(r()*200+300)|0}家</div></div>`);
 *   fill('ccBody',tbl(['参与者','持股比例','日变动'],
 *     ['香港上海汇丰银行','花旗银行','中银国际','摩根大通','渣打银行','高盛(亚洲)','华盛证券','富途证券']
 *       .map(n=>({n,p:r()*12+.5,c:(r()-.5)*.6})).sort((a,b)=>b.p-a.p)
 *       .map(x=>({c:[x.n,`<b class="num">${x.p.toFixed(2)}%</b>`,pc(x.c)]})),'1.8fr 1fr 1fr'));
 * }
 * ```
 *
 * ⚠️ **PRNG 调用顺序**（同一个 `r` 贯穿全页）：
 *   1. 4 次 —— 汇总四格（持股 / 集中度 / 5日变动 / 参与者）
 *   2. 16 次 —— 8 个参与者各取 2 次（`p` → `c`）
 *   3. 排序（按 `p` 降序）
 *
 * ⚠️ `.kv4` 在 `.fcard.fp` 内 —— `.fp` 是 `padding:14px`，且 `.kv4` 自带 `margin:0`。
 * ⚠️ `.kv4` 有 `.num` 类 → **letter-spacing .2px 继承到所有子文本**。
 * ⚠️ `.fnote` / `.seg` / 两个 `.fcard` 都在 `.fbody` 内 → 必须放进 `ScrollView`。
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { SegRow, Note, FCard } from '../components/forms';
import { TblHead, TblRow, TblText, TblNum, TblBold } from '../components/table';
import { ALL_QUOTES } from '../data/quotes';
import { fmtPercent } from '../utils/format';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import { useBackendStockCodes } from '../hooks/useRemoteData';
import type { ApiCcass } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function CcassScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();

  /**
   * ⚠️ **后端接入（2026-11-12）** —— 可选港股清单**以后端为准**。
   *
   * 之前用静态 `STOCKS_BY_MKT.HK` ⇒ 会列出后端没有的港股
   * （`09992` 泡泡玛特 / `00388` 港交所 / `00939` 建行 / `02318` 平安 / `00857` 中石油）。
   *
   * ⚠️ **2026-11-12**：后端清单为空时**不再回退 `['00700']`** ——
   *    腾讯确实是后端有的票，但把它当「默认选项」等于在无数据时展示一条**猜测**。
   * ⇒ 后端为空 ⇒ 列表为空（页面显示空态）。
   */
  const backendCodes = useBackendStockCodes('HK');
  const hkCodes = backendCodes;
  /** ⚠️ 选中的港股（用户未选时默认取后端清单第一只） */
  const [code, setCode] = useState('');
  /** 实际生效的代码 —— 用户选择优先，否则取后端清单第一只 */
  const activeCode = code || hkCodes[0] || '';

  /**
   * ⚠️ **后端接入** —— 数仓分析（`GET /market/ccass/{code}`）。
   *
   * 后端实测返回 `{summary:{holding,concentration,change5d,participants}, list:[...]}`，
   * 结构与前端 `buildCcass` 完全一致。
   * 后端为空 ⇒ 回退原型静态。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remote, setRemote] = useState<ApiCcass | null>(null);
  useEffect(() => {
    if (isAuditMode() || !activeCode) return;
    let alive = true;
    api.market.fetchCcass(activeCode).then(
      (r) => {
        if (alive) setRemote(r);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [activeCode]);

  const { summary, list } = useMemo(() => {
    /**
     * ⚠️ **纯后端（2026-11-12）** —— 不再回退 `buildCcass()`。
     *
     * 之前回退的是 `rng()` 伪随机生成的**假参与者/假持股比例**。
     */
    if (remote?.summary && remote.list?.length) {
      return { summary: remote.summary, list: remote.list };
    }
    return {
      summary: { holding: 0, concentration: 0, change5d: 0, participants: 0 },
      list: [],
    };
  }, [activeCode, remote]);

  /** 表格列（原型 `--cols: 1.8fr 1fr 1fr`） */
  const COLS = [
    { flex: 1.8, title: '参与者' },
    { flex: 1, title: '持股比例' },
    { flex: 1, title: '日变动' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="数仓分析" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        <Note>数据来源：港交所中央结算系统（CCASS）每日披露的参与者持股</Note>

        <SegRow
          options={hkCodes.map((c) => ({ label: ALL_QUOTES[c]?.name ?? c, value: c }))}
          value={activeCode}
          onChange={setCode}
        />

        {/* `.fcard.fp` → padding 14；内含 `.kv4.num`（margin:0） */}
        <FCard padded>
          {/**
           * `.kv4{ font-size:13px; font-weight:600; letter-spacing:.2px（来自 .num） }`
           * `.kv4 small{ display:block; font-size:10.5px; color:#98A1B2; font-weight:400;
           *             margin-bottom:2px }`（letter-spacing 继承 .num 的 .2px）
           */}
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.kv4Label}>CCASS持股</Text>
              <Text style={styles.kv4Value}>{summary.holding.toFixed(1)}%</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.kv4Label}>前十集中度</Text>
              <Text style={styles.kv4Value}>{summary.concentration.toFixed(1)}%</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.kv4Label}>5日变动</Text>
              {/**
               * ⚠️ 原型这里是 `pc((r()-.5)*2)` → `<b class="u|d">`。
               *    `<b>` 默认 `font-weight:bolder`，父级 `.kv4` 是 600 → 计算值 **900**。
               *    且 `.num` 的 letter-spacing .2px 会继承到 `<b>`。
               */}
              <Text style={[styles.kv4Value, { color: summary.change5d >= 0 ? up : down, fontWeight: '900' }]}>
                {fmtPercent(summary.change5d)}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.kv4Label}>参与者</Text>
              <Text style={styles.kv4Value}>{summary.participants}家</Text>
            </View>
          </View>
        </FCard>

        {/* 参与者明细 */}
        <FCard>
          <TblHead cols={COLS} />
          {list.map((it) => {
            const c = it.change >= 0 ? up : down;
            return (
              <TblRow key={it.name} cols={COLS}>
                {/* 普通文本 */}
                <TblText>{it.name}</TblText>
                {/* `<b class="num">` */}
                <TblNum>{it.percent.toFixed(2)}%</TblNum>
                {/* `pc()` = `<b class="u|d">` —— 不带 `.num` */}
                <TblBold color={c}>{fmtPercent(it.change)}</TblBold>
              </TblRow>
            );
          })}
        </FCard>
      </ScrollView>
    </View>
  );
}

/**
 * `.kv4` 相关样式。
 *
 * ⚠️ `.kv4{ font-size:13px; font-weight:600; letter-spacing:.2px }`
 *    `.kv4 small{ display:block; font-size:10.5px; color:#98A1B2; font-weight:400;
 *                margin-bottom:2px }`
 */
const styles = {
  kv4Label: {
    color: '#98A1B2',
    fontSize: 10.5,
    fontWeight: '400' as const,
    marginBottom: 2,
    letterSpacing: 0.2,
  },
  kv4Value: {
    color: '#222222',
    fontSize: 13,
    fontWeight: '600' as const,
    letterSpacing: 0.2,
  },
};
