/**
 * 战略配售 —— 1:1 对应原型 `index.html` 的 `F.战略配售` / `plRender` / `plDo`
 *
 * 原型（L1751-1754）：
 * ```js
 * const PLACE=[
 *   {n:'星海智能 基石配售',m:'HK',p:'32.80',lock:'12.50%',min:'5,000万股',pr:.72,end:'10-28'},
 *   {n:'Nova Robotics 战略投资',m:'US',p:'21.00',lock:'8.36%',min:'1,200万股',pr:.45,end:'10-27'},
 *   {n:'安和医疗 锚定配售',m:'HK',p:'18.60',lock:'3.18%',min:'8,800万股',pr:.91,end:'10-29'},
 *   {n:'华东新材 定增配售',m:'CN',p:'15.32',lock:'21.40%',min:'2.6亿股',pr:.33,end:'11-02'}];
 * F.战略配售=()=>{fpage('战略配售',`<div class="fnote">战略配售仅面向专业投资者（PI），
 *   认购前需完成资质认证，锁定期内不可卖出</div><div id="plBody"></div>`);plRender()};
 * function plRender(){fill('plBody',PLACE.map((x,i)=>{const on=fsArr('pl').includes(i);
 *   return `<div class="fcard fp">
 *     <div class="ih"><b>${x.n}</b><span class="mk ${x.m}">${x.m==='CN'?'A':x.m}</span><em>截止 ${x.end}</em></div>
 *     <div class="kv4 num">
 *       <div><small>发行价格</small>${x.p}</div>
 *       <div><small>中签率</small>${x.lock}</div>
 *       <div><small>发行总数</small>${x.min}</div>
 *       <div><small>已认购</small>${Math.round(x.pr*100)}%</div></div>
 *     <div class="prog"><i style="width:${x.pr*100}%"></i></div>
 *     <button class="fbtn ${on?'ghost':''}" onclick="plDo(${i})">${on?'已认购 · 点击取消':'认购'}</button>
 *   </div>`}).join(''))}
 * ```
 *
 * ⚠️ **市场徽标文案**：`x.m==='CN'?'A':x.m` —— A股显示 `A`，港股 `HK`，美股 `US`。
 * ⚠️ **`.kv4` 有 `.num` 类** → letter-spacing `.2px` 继承到所有子文本（含 `<small>`）。
 * ⚠️ **`.prog` 高度是 4px**（`index.html` L780 `.prog{height:4px}` 覆盖 L673 的 6px）。
 * ⚠️ **`.prog i` 背景是 `var(--acg)` 渐变**（不是纯色）→ 必须用 `<AccentGradient>`。
 * ⚠️ **`.fnote` 已按用户需求 8 整段移除**（页面直接从卡片列表开始）。
 * ⚠️ **`.fnote` 在 `.fbody`（可滚动区）内** → RN 侧必须放进 `ScrollView`。
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar, SecTitle } from '../components/ui';
import { FCard, FieldLabel, AmountInput, SegRow, MiniButton } from '../components/forms';
import { Sheet } from '../components/sheet';
import { ConfirmDialog } from '../components/confirmDialog';
import { AccentGradient, GradientButton } from '../components/hero';
import { useToast } from '../components/toast';
import { NUM_TEXT_STYLE } from '../theme/tokens';
import { isAuditMode } from '../utils/audit';
import { fmtMoney } from '../utils/format';
import { placementFlow3, toSubWord, type Flow3 } from '../utils/flow3';
import * as api from '../api';
import type {
  ApiPlacement,
  ApiPlacementMine,
  ApiPlacementSub,
} from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** 原型 `PLACE` —— 照搬写死值，不做任何推算（规范 0.4.1） */
interface ProtoPlace {
  /** 名称 */
  n: string;
  /** 市场 */
  m: 'CN' | 'HK' | 'US';
  /** 发行价格 */
  p: string;
  /** 中签率 */
  lock: string;
  /** 发行总数 */
  min: string;
  /** 认购进度 0~1 */
  pr: number;
  /** 截止日 */
  end: string;
  /**
   * ⚠️ **后端接入** —— 配售代码（后端 `GET /config/placements` 返回）。
   *
   * 静态列表不填（此时认购 / 取消只改本地状态）。
   */
  c?: string;
  /**
   * ⚠️ **后端接入** —— 是否已认购（后端 `subscribed` 字段）。
   */
  on?: boolean;
  /**
   * ⭐ **v2.6** —— 每次允许认购数量（股，后端 `placeShares`）。
   */
  placeShares?: number;
  /**
   * ⭐ **v2.6** —— 可认购次数上限（后端 `subLimit`）。
   * `> 1` ⇒ 认购时需用户输入股数（`POST .../subscribe` 的 `shares` 参数）。
   */
  subLimit?: number;
  /**
   * ⭐ **v2.6** —— 锁定期（月，后端 `lockMonths`）。
   */
  lockMonths?: number;
  /**
   * ⭐ **v2.6** —— 所属行业（后端 `sector`）。
   */
  sector?: string;
}

/** 原型 `.mk` 的市场徽标配色（`index.html` L116-117） */
const MK_COLOR: Record<ProtoPlace['m'], string> = {
  HK: '#E5484D',
  US: '#3E7BF2',
  CN: '#F0912C',
};

/**
 * ⭐ **v2.8（2026-11-15）** —— 「我的配售申购」的三态分段。
 *
 * ⭐ **用户需求** ——
 *   「认购不可撤销。然后需要配合加页面和按钮，一个申购状态，一个已认缴状态，
 *    一个完成状态。有三个状态。……新股和配售的逻辑一样。」
 *
 * ⇒ 与新股页（`IpoScreen`）**完全一致**的四段（`全部` + 三态）。
 *
 * ⭐ **2026-11-15 用户修正** ——
 *   「已认缴状态，其实应该叫认缴状态。认缴状态有好几个，接口有。」
 * ⇒ ② 段名 **`已认缴状态` → `认缴状态`**（原名不准 —— 该段里也装着
 *   「还没认缴」的记录）；细分档位见 `src/utils/flow3.ts` 的 `PayState`。
 *
 * 三态 ↔ 新股一一对应：
 *   - **申购状态** —— 配售 `0`（申购待审核）/ `2`（未中签）/ `5`（已作废）
 *   - **认缴状态** —— 配售 `1`（已中签待认缴）/ `3`（已认缴待转持仓）
 *     细分：待认缴 / 认缴中（`fundState=1`）/ 已认缴
 *   - **完成状态** —— 配售 `4`（已转持仓）
 *
 * ⚠️ **筛选在前端做** —— 实测后端对未知 `status` 值会忽略过滤、返回全量。
 */
const MY_TABS: { label: string; value: 'all' | Flow3 }[] = [
  { label: '全部', value: 'all' },
  { label: '申购状态', value: 'subscribe' },
  { label: '认缴状态', value: 'paid' },
  { label: '完成状态', value: 'done' },
];

/**
 * ⭐ **v2.8（2026-11-15）** —— 配售状态文案与配色 —— **统一走三态模型**。
 *
 * 实测后端 `GET /config/placements/my` 的 `status` 数字枚举（2026-11-15 复测）：
 * ```text
 * 0 申购待审核   stage=1  canCancel=true  canPay=false
 * 1 已中签待认缴 stage=2  canCancel=false canPay=true
 * 2 未中签/已驳回 stage=2 （终态）
 * 3 已认缴待转持仓 stage=3 canPay=false
 * 4 已转持仓      （终态）
 * 5 已作废        （终态）
 * ```
 * ⇒ 归并逻辑与新股**共用** `src/utils/flow3.ts` 的 `placementFlow3()`，
 *   保证两个页面口径一致（用户需求：「新股和配售的逻辑一样」）。
 */

/** 三态色调 → 颜色 */
const FLOW_COLOR: Record<'w' | 'ok' | 'no', string> = {
  /** 进行中（橙） */
  w: '#E8A33A',
  /** 成功（绿） */
  ok: '#2E9E5B',
  /** 失败 / 终态（红） */
  no: '#E5484D',
};

export function StrategicPlacementScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();
  const { showToast } = useToast();

  /** 已认购集合（原型 `fsArr('pl')` —— 存索引） */
  const [subscribed, setSubscribed] = useState<number[]>([]);

  /**
   * ⚠️ **后端接入** —— 战略配售列表（`GET /config/placements`）。
   *
   * 后端实测返回 4 条真实配售（星海智能 / 云图数据 / …）。
   *
   * ⚠️ **2026-11-12：纯后端** —— 后端为空时**不再回退原型写死的 `PLACE`**
   *    （那 4 条是原型演示数据：中签率 12.50% / 进度 72% 全是假的）。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remotePlaces, setRemotePlaces] = useState<ApiPlacement[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.content.fetchPlacements().then(
      (r) => {
        if (alive) setRemotePlaces(r ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  /**
   * ⚠️ **纯后端（2026-11-12）** —— 配售列表只用后端，不再回退静态 `PLACE`。
   */
  const places = useMemo<ProtoPlace[]>(() => {
    if (!remotePlaces.length) return [];
    return remotePlaces.map((p) => ({
      n: p.name,
      m: p.market === 'HK' ? 'HK' : p.market === 'US' ? 'US' : 'CN',
      p: String(p.price),
      lock: `${p.winRate}%`,
      min: p.total,
      pr: p.progress > 1 ? p.progress / 100 : p.progress,
      end: p.deadline,
      /** 后端代码（认购 / 取消认购时用） */
      c: p.code,
      /** 后端「已认购」标记 */
      on: p.subscribed,
      /** ⭐ v2.6 字段 */
      placeShares: p.placeShares,
      subLimit: p.subLimit,
      lockMonths: p.lockMonths,
      sector: p.sector,
    }));
  }, [remotePlaces]);

  /**
   * ⭐ **v2.6：我的配售申购**（`GET /config/placements/my`）
   *
   * ⚠️ **2026-11-12 新增** —— v2.6 新接口，之前前端**完全没接**
   * ⇒ 用户看不到自己的申购状态。
   */
  const [myTab, setMyTab] = useState<'all' | Flow3>('all');
  const [mySubs, setMySubs] = useState<ApiPlacementSub[]>([]);
  const [myStats, setMyStats] = useState<ApiPlacementMine['stats'] | null>(null);

  const loadMyPlacements = useCallback(() => {
    if (isAuditMode()) return;
    /**
     * ⚠️ **2026-11-15** —— **一律拉全量**（`status=all`），三态分段**在前端筛**。
     *
     * 原因（实测）：后端对**未知 status 值会忽略过滤、返回全量**
     *   （`?status=bogus` ≡ `?status=all`）；
     *   且前端要的是「三态」而后端有 7~8 态 ⇒ 后端过滤无法表达。
     *   ⇒ 统一 `all` + 前端 `placementFlow3()` 归并，与新股页一致。
     */
    api.content.fetchMyPlacements('all').then(
      (r) => {
        setMySubs(r?.list ?? []);
        setMyStats(r?.stats ?? null);
      },
      () => {
        /* 未登录 / 网络失败 —— 保持空态 */
      },
    );
  }, []);

  useEffect(() => {
    loadMyPlacements();
  }, [loadMyPlacements]);

  /**
   * ⭐ **v2.8（2026-11-15）** —— 三态筛选（**前端过滤**）。
   *
   * ⚠️ 必须前端筛 —— 实测后端对未知 `status` 值会忽略过滤、返回全量
   *   （`?status=bogus` ≡ `?status=all`）；且前端三态 vs 后端 7 态无法一一映射。
   */
  const myFiltered = useMemo(() => {
    if (myTab === 'all') return mySubs;
    return mySubs.filter(
      (s) => placementFlow3(s.status, s.statusName, s.canPay, s.fundState).flow === myTab,
    );
  }, [mySubs, myTab]);

  /**
   * ⭐ **v2.8** —— 配售认缴（`POST /config/placements/pay`）
   *
   * ⚠️ **2026-11-14 实测** —— 该接口**正常工作**（HTTP 200）：
   *   `status` `1`(已中签) → `3`(已认缴)，`stage` `2` → `3`。
   */
  const payPlacement = useCallback(
    async (id: number) => {
      try {
        await api.content.payPlacement(id);
        showToast('认缴成功，等待转持仓');
        loadMyPlacements();
      } catch {
        showToast('认缴失败，请稍后重试');
      }
    },
    [loadMyPlacements, showToast],
  );

  /**
   * 二次确认弹窗状态（用户需求 10）：
   *   - 认购 → 「是否确定确认订购？」  确定 / 取消
   *
   * ⭐ **2026-11-15** —— **取消认购入口已移除**（「认购不可撤销」），
   *   故 `confirm` 只剩「认购」一种场景。
   */
  const [confirm, setConfirm] = useState<{ index: number; cancel: boolean } | null>(null);

  /**
   * ⭐ **v2.6：认购数量弹层** —— `subLimit > 1` 的标的需用户输入认购股数
   * （`POST /config/placements/{code}/subscribe` 的 `shares` 参数）。
   */
  const [sharesSheet, setSharesSheet] = useState<{
    index: number;
    value: string;
  } | null>(null);
  /**
   * ⭐ **v2.6：已确认的认购数量** —— 弹层关闭后仍需在 `applyToggle` 里使用
   * ⇒ 单独存一份（不放在 `sharesSheet` 里，避免关弹层时丢值）。
   */
  const [confirmShares, setConfirmShares] = useState<number | undefined>(undefined);

  const on = useMemo(() => new Set(subscribed), [subscribed]);

  /** 点击「认购」 → 先弹确认框 */
  const requestToggle = (index: number, isCancel: boolean) => {
    const target = places[index];
    /**
     * ⭐ **v2.6** —— `subLimit > 1` ⇒ 先让用户输入认购股数，
     * 再走确认弹层（后端实测：不传 `shares` 时按 `placeShares` 默认认购）。
     */
    if (!isCancel && target?.subLimit && target.subLimit > 1) {
      setSharesSheet({
        index,
        value: String(target.placeShares ?? ''),
      });
      return;
    }
    setConfirmShares(undefined);
    setConfirm({ index, cancel: isCancel });
  };

  /**
   * 确认后执行
   *
   * ⚠️ **后端接入** —— 认购同步到后端（`POST /config/placements/{code}/subscribe`）。
   *
   * ⭐ **v2.6** —— 认购时带 `shares`（用户在数量弹层里输入的股数）。
   *
   * ⭐ **2026-11-15** —— **取消认购分支已删除**（「认购不可撤销」）：
   *   配售侧已中签/已认缴时后端会返回 `42203 该申购已进入审核流程，无法撤销`。
   */
  const applyToggle = async () => {
    if (!confirm) return;
    const { index, cancel } = confirm;
    setConfirm(null);

    const target = places[index];
    /** 后端有代码 ⇒ 走真实接口 */
    if (target?.c && !isAuditMode()) {
      try {
        if (cancel) {
          showToast('申购不可撤销');
          return;
        }
        await api.content.subscribePlacement(target.c, confirmShares);
      } catch (e) {
        const msg = e instanceof api.ApiError ? e.message : '操作失败，请稍后重试';
        showToast(msg);
        return;
      }
    }

    setSubscribed((s) =>
      cancel ? s.filter((v) => v !== index) : s.includes(index) ? s : [...s, index],
    );
    showToast(cancel ? '已取消申购' : '申购成功');
    /** 刷新「我的配售申购」列表 */
    void loadMyPlacements();
  };

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="战略配售" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/**
         * ⚠️ 用户需求 8：**去掉上方提示词**
         *   原型 `F.战略配售` 里的
         *   `<div class="fnote">战略配售仅面向专业投资者（PI），认购前需完成资质认证，锁定期内不可卖出</div>`
         *   已整段移除（页面直接从卡片列表开始）。
         */}

        {places.length === 0 ? (
          <View style={st.empty}>
            <Text style={{ color: colors.t3, fontSize: 13 * fontScale }}>后端暂未提供配售项目</Text>
          </View>
        ) : null}

        {places.map((x, i) => {
          const active = on.has(i) || x.on === true;
          const pct = Math.round(x.pr * 100);
          return (
            <FCard padded key={x.n}>
              {/* `.ih` —— 名称 + 市场徽标 + 截止日 */}
              <View style={st.ih}>
                <Text style={[st.ihName, { color: colors.t1, fontSize: 15 * fontScale }]}>
                  {x.n}
                </Text>
                <Text style={[st.mk, { backgroundColor: MK_COLOR[x.m], fontSize: 10 * fontScale }]}>
                  {x.m === 'CN' ? 'A' : x.m}
                </Text>
                <Text
                  style={[
                    st.ihEm,
                    { color: colors.ac, backgroundColor: colors.tint, fontSize: 11 * fontScale },
                  ]}
                >
                  截止 {x.end}
                </Text>
              </View>

              {/* `.kv4.num` —— font-size:13px / font-weight:600 / letter-spacing:.2px */}
              <View style={st.kv4}>
                {(
                  [
                    { label: '发行价格', value: x.p },
                    { label: '中签率', value: x.lock },
                    { label: '发行总数', value: x.min },
                    { label: '已申购', value: `${pct}%` },
                  ] as const
                ).map((kv) => (
                  <View key={kv.label} style={st.kv4Item}>
                    <Text style={[st.kv4Label, { color: '#98A1B2', fontSize: 10.5 * fontScale }]}>
                      {kv.label}
                    </Text>
                    <Text
                      style={[
                        st.kv4Value,
                        { color: colors.t1, fontSize: 13 * fontScale, fontWeight: '600' },
                        NUM_TEXT_STYLE,
                      ]}
                    >
                      {kv.value}
                    </Text>
                  </View>
                ))}
              </View>

              {/* `.prog` —— 高 4px / 圆角 3px / 轨道 #EEF0F4 */}
              <View style={[st.progTrack, { backgroundColor: colors.isDark ? '#18223A' : '#EEF0F4' }]}>
                <View style={[st.progFill, { width: `${x.pr * 100}%` }]}>
                  {/* `.prog i{ background:var(--acg) }` —— 强调色水平渐变 */}
                  <AccentGradient style={StyleSheet.absoluteFill} />
                </View>
              </View>

              {/* `.fbtn` / `.fbtn.ghost` */}
              {/**
               * ⭐ **2026-11-15 用户需求** —— **「认购不可撤销」**。
               *
               * 实测依据：
               * - 配售已中签/已认缴后 `POST /config/placements/{code}/unsubscribe`
               *   返回 `42203 该申购已进入审核流程，无法撤销`；
               * - 新股侧 `POST /ipo/cancel` **必现 HTTP 500**（后端缺 `update_time` 字段）。
               *
               * ⇒ 已认购的标的**不再提供取消入口**，按钮改为只读的「已认购」状态。
               */}
              {active ? (
                /**
                 * ⚠️ **幽灵按钮给浅底**（`ghostBg`）——
                 *   全透明底在白卡片上看着「没有样式」（用户 2026-11-14 反馈同类问题）。
                 */
                <GradientButton label="已申购" ghost disabled ghostBg={colors.tint} />
              ) : (
                <GradientButton label="申购" onPress={() => requestToggle(i, false)} />
              )}

              {/* ⭐ **v2.6 新字段**：锁定期 / 行业 / 可认购次数 */}
              {x.lockMonths || x.sector || x.subLimit ? (
                <Text
                  style={[
                    st.metaLine,
                    { color: colors.t3, fontSize: 11 * fontScale },
                  ]}
                >
                  {[
                    x.sector ? `行业 ${x.sector}` : '',
                    x.lockMonths ? `锁定期 ${x.lockMonths} 个月` : '',
                    x.subLimit && x.subLimit > 1 ? `最多可申购 ${x.subLimit} 次` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              ) : null}
            </FCard>
          );
        })}

        {/* ---------------- ⭐ v2.6：我的配售申购 ---------------- */}
        {/**
         * ⭐ **v2.8（2026-11-15）** —— 分段改为**三态**，与新股页一致；
         *   并把区块改成**白卡片**（此前是裸 `<View>` ⇒ 无卡片底、无标题竖条，
         *   用户反馈「为啥没有样式了」）。
         */}
        <FCard padded style={st.myCard}>
          <SecTitle title="我的配售申购" fontScale={fontScale} />

          <SegRow
            options={MY_TABS.map((t) => ({ label: t.label, value: t.value }))}
            value={myTab}
            onChange={setMyTab}
            style={st.mySeg}
          />

          {myStats ? (
            <View style={[st.myStats, { borderTopColor: colors.line }]}>
              {(
                [
                  { label: '总申购', value: myStats.totalCount },
                  { label: '已中签', value: myStats.wonCount },
                  { label: '已认缴', value: myStats.paidCount },
                  { label: '已转持仓', value: myStats.positionCount },
                ] as const
              ).map((s) => (
                <View key={s.label} style={st.myStatItem}>
                  <Text style={[st.myStatLabel, { color: colors.t3, fontSize: 11 * fontScale }]}>
                    {s.label}
                  </Text>
                  <Text style={[st.myStatValue, { color: colors.t1, fontSize: 16 * fontScale }]}>
                    {s.value}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {myFiltered.length === 0 ? (
            <View style={st.myEmpty}>
              <Text style={{ color: colors.t3, fontSize: 13 * fontScale }}>
                {mySubs.length === 0 ? '暂无配售申购记录' : '该状态下暂无记录'}
              </Text>
            </View>
          ) : (
            myFiltered.map((s, i) => {
              /**
               * ⭐ **v2.8（2026-11-15）** —— 统一三态模型。
               *
               * 后端 `status` 是**数字**（0~5），`statusName` 是完整中文文案
               * （实测「申购待审核」/「已中签待认缴」/「已认缴待转持仓」）。
               * ⇒ 归并逻辑与新股**共用** `placementFlow3()`。
               *
               * ⭐ **2026-11-15 用户修正** —— 传入 `fundState`，
               *   以区分「待认缴」与「**认缴中**」这一中间档。
               */
              const f3 = placementFlow3(s.status, s.statusName, s.canPay, s.fundState);
              const stText = toSubWord(s.statusName ?? f3.text);
              return (
                <View
                  key={`${s.code}-${i}`}
                  style={[st.myRow, { borderTopColor: colors.line }]}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[st.myName, { color: colors.t1, fontSize: 13.5 * fontScale }]}>
                      {s.name ?? s.code}
                    </Text>
                    <Text style={[st.mySub, { color: colors.t3, fontSize: 11 * fontScale }]}>
                      {s.subCode ? `${s.subCode} · ` : ''}
                      {/* ⭐ v2.8：正股代码（转持仓后对应的那只股票） */}
                      {s.sCode ? `正股 ${s.sCode} · ` : ''}
                      {/* ⚠️ 后端 `subShares` / `subAmount`（`shares`/`amount` 为兼容别名） */}
                      {(s.subShares ?? s.shares)
                        ? `${(s.subShares ?? s.shares ?? 0).toLocaleString('en-US')} 股`
                        : ''}
                      {(s.subAmount ?? s.amount)
                        ? ` · ${fmtMoney(s.subAmount ?? s.amount ?? 0)}`
                        : ''}
                      {s.subCount && s.subCount > 1 ? ` · 第 ${s.subCount} 次` : ''}
                      {s.lockMonths ? ` · 锁定期 ${s.lockMonths} 个月` : ''}
                      {/**
                       * ⭐ **v2.8** —— 获配信息（`allotShares` / `allotAmount`）
                       */}
                      {s.allotShares ? ` · 获配 ${s.allotShares.toLocaleString('en-US')} 股` : ''}
                      {s.allotAmount ? ` · ${fmtMoney(s.allotAmount)}` : ''}
                      {/**
                       * ⭐ **2026-11-15 用户修正** —— 认缴是**多档**的
                       *   （待认缴 / 认缴中 / 已认缴）⇒ 在副标题里显式标出。
                       */}
                      {f3.payText ? ` · 认缴${f3.payText}` : ''}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={[st.myStatus, { color: FLOW_COLOR[f3.tone], fontSize: 11.5 * fontScale }]}>
                      {stText}
                    </Text>
                    {/* ⭐ **v2.8** —— 「去认缴」按钮（`POST /config/placements/pay`） */}
                    {s.canPay ? (
                      /**
                       * ⚠️ **2026-11-16 用户反馈：「去认缴」按钮与总体 UI 不符**。
                       *
                       * 之前用的是 `GradientButton`（原型 `.fbtn`）—— 但它内部写死
                       * `height:38 / borderRadius:19 / marginTop:12`（`.fbtn` 是**卡片内
                       * **通栏**大按钮的样式），`myPayBtn` 只覆盖了 padding ⇒ 完全没生效
                       * ⇒ 一个**通栏渐变大药丸**被塞在「我的配售申购」的列表行尾，
                       *   和同行的状态文字、以及其它页的行内小按钮（`.mini` 药丸）完全割裂。
                       *
                       * ⇒ 改用 `.mini` 风格的小药丸（`MiniButton`）——
                       *   与 `AccountCenterScreen` 的「复制 / 设为默认 / 删除」等
                       *   **行内操作按钮**保持完全一致。
                       *
                       * ⭐ **2026-11-16 追加需求：「太单调了，填充一下，跟申购一样」**
                       *   ⇒ 加 `solid`：**强调色渐变填充 + 白字**，
                       *   与上方「申购」按钮（`.fbtn` → `var(--acg)`）同一套视觉语言，
                       *   但**保留行内小尺寸**（不变成通栏大按钮）。
                       */
                      <MiniButton
                        label="去认缴"
                        solid
                        onPress={() => {
                          void payPlacement(s.id as number);
                        }}
                        style={st.myPayBtn}
                      />
                    ) : null}
                  </View>
                </View>
              );
            })
          )}
        </FCard>
      </ScrollView>

      {/* 用户需求 10：认购 / 取消认购 二次确认弹窗 */}
      <ConfirmDialog
        visible={!!confirm}
        title={confirm?.cancel ? '是否确定取消申购？' : '是否确定确认申购？'}
        confirmText="确定"
        cancelText="取消"
        onConfirm={() => {
          void applyToggle();
        }}
        onCancel={() => setConfirm(null)}
      />

      {/* ---------------- ⭐ v2.6：认购数量弹层 ---------------- */}
      {/**
       * ⭐ **v2.6** —— `subLimit > 1` 的标的可**分多次认购**
       * ⇒ 认购时需用户输入股数（后端 `POST .../subscribe` 的 `shares` 参数）。
       */}
      {sharesSheet ? (
        <Sheet
          visible
          onClose={() => setSharesSheet(null)}
          title={`申购 ${places[sharesSheet.index]?.n ?? ''}`}
        >
          <Text style={[st.sheetSub, { color: colors.t3, fontSize: 13 * fontScale }]}>
            发行价格 {places[sharesSheet.index]?.p} · 每次最多申购{' '}
            {places[sharesSheet.index]?.placeShares?.toLocaleString('en-US') ?? '—'} 股
            {places[sharesSheet.index]?.lockMonths
              ? ` · 锁定期 ${places[sharesSheet.index]?.lockMonths} 个月`
              : ''}
          </Text>

          <FieldLabel>申购数量（股）</FieldLabel>
          <AmountInput
            value={sharesSheet.value}
            onChangeText={(v) =>
              setSharesSheet((s) => (s ? { ...s, value: v.replace(/[^\d]/g, '') } : s))
            }
            placeholder="请输入申购股数"
            marginTop={4}
          />

          <View style={{ height: 16 }} />
          <GradientButton
            label="下一步"
            onPress={() => {
              const idx = sharesSheet.index;
              const n = Number(sharesSheet.value) || 0;
              if (n <= 0) {
                showToast('请输入申购数量');
                return;
              }
              /** 先存下股数（弹层关闭后 `applyToggle` 还要用） */
              setConfirmShares(n);
              setSharesSheet(null);
              setConfirm({ index: idx, cancel: false });
            }}
          />
        </Sheet>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },

  /** ⚠️ 2026-11-12：后端无配售数据时的诚实空状态 */
  empty: { alignItems: 'center', paddingVertical: 40 },

  /* ---------------- ⭐ v2.6 ---------------- */
  /** 卡片底部的 v2.6 元信息行（行业 / 锁定期 / 可认购次数） */
  metaLine: { marginTop: 8 },
  /** 「我的配售申购」区块 —— **白卡片**（原型 `.fcard.fp`） */
  myCard: { marginTop: 12, marginBottom: 12 },
  /**
   * 标题竖条与下方内容的间距。
   *
   * ⚠️ `SegRow` 的 `style` 作用在 `contentContainerStyle` 上，
   *   默认自带 `paddingHorizontal:12 / paddingTop:12`
   *   ⇒ 在**卡片内**必须清零（否则和卡片 14px 内边距叠加，出现双重留白）。
   */
  mySeg: { marginTop: 12, paddingHorizontal: 0, paddingTop: 0 },
  /** 统计行 */
  myStats: {
    flexDirection: 'row',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  myStatItem: { flex: 1 },
  myStatLabel: { marginBottom: 2 },
  myStatValue: { fontWeight: '700' },
  /** 申购记录行 */
  myRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  myName: { fontWeight: '500' },
  mySub: { marginTop: 2 },
  myStatus: { fontWeight: '600' },
  /**
   * ⭐ **2026-11-16** —— 「去认缴」行内小药丸。
   *
   * ⚠️ 之前这里写的是 `paddingVertical:0 / paddingHorizontal:12 / minHeight:28`，
   *   是给 `GradientButton`（`.fbtn`，**通栏**大按钮）**覆盖**用的 ——
   *   但 `GradientButton` 内部的 `height:38 / borderRadius:19 / marginTop:12`
   *   **优先级更高、无法被覆盖** ⇒ 样式完全没生效。
   *
   * ⇒ 现在改用 `MiniButton`（原型 `.mini`），这里只做**行内布局**微调：
   *   `.mini` 自带 `padding:3px 10px / borderRadius:12 / borderWidth:1`。
   *
   * ⭐ **2026-11-16** —— 加 `solid`（渐变填充）后，`MiniButton` 的外层
   *   `miniSolidWrap` 已自带 padding ⇒ 这里**不再需要**任何尺寸覆盖。
   */
  myPayBtn: { flexGrow: 0, flexShrink: 0, alignSelf: 'center' },
  /** 空态 */
  myEmpty: { alignItems: 'center', paddingVertical: 28 },
  /** 认购数量弹层副标题 */
  sheetSub: { marginBottom: 14 },

  /* ---------------- `.ih` ---------------- */
  /** `.ih{display:flex;align-items:center;gap:6px}` */
  ih: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  /** `.ih b{font-size:15px}` —— `<b>` 默认 700 */
  ihName: { fontWeight: '700' },
  /** `.mk{font-size:10px;line-height:14px;padding:0 3px;border-radius:2px;color:#fff;font-weight:600}` */
  mk: {
    color: '#FFFFFF',
    fontWeight: '600',
    lineHeight: 14,
    paddingHorizontal: 3,
    borderRadius: 2,
    overflow: 'hidden',
  },
  /** `.ih em{margin-left:auto;font-style:normal;font-size:11px;color:var(--ac);background:var(--tint);padding:2px 8px;border-radius:10px;white-space:nowrap}` */
  ihEm: {
    marginLeft: 'auto',
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 10,
    overflow: 'hidden',
  },

  /* ---------------- `.kv4` ---------------- */
  /**
   * `.kv4{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;font-size:13px;
   *       font-weight:600;margin:10px 0 4px}`
   *
   * ⚠️ **外边距合并**：
   *   - 上 10px 与前一个兄弟 `.ih`（margin-bottom 0）合并 → 10px
   *   - 下 4px 与后一个兄弟 `.prog`（margin-top 8px）合并 → **8px**（取大）
   * 故 `marginBottom` 归 0，把 8px 交给 `.prog` 的 `marginTop`。
   */
  kv4: { flexDirection: 'row', gap: 6, marginTop: 10, marginBottom: 0 },
  kv4Item: { flex: 1 },
  /** `.kv4 small{display:block;font-size:10.5px;color:#98A1B2;font-weight:400;margin-bottom:2px}` */
  kv4Label: { marginBottom: 2, fontWeight: '400', letterSpacing: 0.2 },
  kv4Value: {},

  /* ---------------- `.prog` ---------------- */
  /** `.prog{height:4px;border-radius:3px;background:#EEF0F4;overflow:hidden;margin-top:8px}` */
  progTrack: {
    height: 4,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 8,
  },
  /** `.prog i{display:block;height:100%;border-radius:3px;background:var(--acg)}` */
  progFill: { height: '100%', borderRadius: 3, overflow: 'hidden' },
});
