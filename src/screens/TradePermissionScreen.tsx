/**
 * 交易权限 —— 对应原型 `20261106.html` 的 `F.交易权限` / `permRender` / `PERM_CFG`
 *
 * ⚠️ **用户需求（本轮 · 开户与交易权限重构）**
 *
 * 1. 开户只开**一个市场**（A股 / 港股 / 美股），**开户即默认该市场可交易**。
 * 2. 其他市场需按门槛申请，门槛**按开户市场不同**（折合人民币）：
 *    - 开 A股  → 港股 30 万、美股 50 万
 *    - 开 港股 → A股 30 万、美股 50 万
 *    - 开 美股 → A股 30 万、港股 50 万
 *    （用户明确：**「按照文字的设计做，不统一的」**）
 *
 * 布局（原型 `20261106.html` L1037-1055）：
 *   `.perm-top`  渐变主卡（金额 / 说明 / 进度条 / 提示）
 *   `.perm-card` `.fcard.fp` 权限卡（标题 + 状态药丸 + 门槛行 + 进度条 + 按钮）
 *   `.perm-st`   状态药丸（已开通 / 审核中 / 未开通 / 默认开通）
 *   `.fnote`     底部说明 + 「演示：模拟入金达标」
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { FCard, ProgressBar } from '../components/forms';
import { HeroGradient, GridTexture, GradientButton } from '../components/hero';
import { ScalePressable } from '../components/press';
import { useToast } from '../components/toast';
import { useAppStore, type TradePermStatus } from '../store/useAppStore';
import { PERM_MKT_NAME, permNeed, type OpenMkt } from '../utils/tradePerm';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { MarketKey } from '../types/market';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** 三个市场的展示顺序 */
const MKTS: MarketKey[] = ['CN', 'HK', 'US'];

/**
 * 币种 → 人民币汇率 —— 门槛以**累计净入金（折合人民币）**计算。
 *
 * ⚠️ 用户需求（本轮）：门槛币种从「折合港币」改为「**折合人民币**」。
 * 汇率沿用项目 `FXR`（1 HKD = 1.08 CNY ⇒ CNY = HKD / 1.08）口径：
 *   `rate = FXR[cur] / FXR.CNY`
 */
const FXR: Record<string, number> = { HKD: 1, USD: 7.78, CNY: 1.08, USDT: 7.77 };

/** 进度条分母（最高门槛 50 万） */
const MAX_NEED = 500000;

/** 金额显示（原型 `money()`：两位小数 + 千分位） */
function money(v: number): string {
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** 门槛显示（原型 `wan2()`：≥1 万显示「万」） */
function wan2(v: number): string {
  if (v >= 1e4) {
    return `${(v / 1e4).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} 万`;
  }
  return money(v);
}

export function TradePermissionScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, down } = useTheme();
  const { showToast } = useToast();

  const depositOrders = useAppStore((s) => s.depositOrders);
  const withdrawOrders = useAppStore((s) => s.withdrawOrders);
  const tradePerms = useAppStore((s) => s.account.tradePerms);
  const accountType = useAppStore((s) => s.account.accountType);
  const setTradePerm = useAppStore((s) => s.setTradePerm);
  const addDepositOrder = useAppStore((s) => s.addDepositOrder);
  const pushMessage = useAppStore((s) => s.pushMessage);

  /**
   * ⚠️ **后端接入** —— 交易权限列表（门槛 / 净入金 / 进度 / 可否申请）。
   *
   * 后端 `GET /account/trade-permissions` 已实现完整字段：
   *   `list[].{need, netDeposit, progress, remaining, canApply, isOpenMkt, status}`
   *   `summary.{netDeposit, maxNeed, appliedCount}`
   */
  const [remotePerms, setRemotePerms] = useState<api.TradePermList | null>(null);

  useEffect(() => {
    let alive = true;
    api.account
      .fetchTradePermissions()
      .then((r) => {
        if (!alive) return;
        setRemotePerms(r);
        // 同步权限状态到本地 store（供 `useTradePermGuard` 使用）
        r?.list?.forEach((it) => {
          if (it.status) setTradePerm(it.market, it.status);
        });
      })
      .catch(() => {
        /* 未登录 / 网络失败 —— 保留本地状态 */
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * 累计净入金（折合人民币）
   *
   * = Σ(充值金额 × 汇率) − Σ(提现金额 × 汇率)
   *
   * ⚠️ 原型只统计「存入 / 提取」，不含「兑换」。
   * ⚠️ **后端已提供权威值**（`summary.netDeposit`）⇒ 有则优先用后端。
   */
  const localNet = useMemo(() => {
    const inc = depositOrders.reduce(
      (a, o) => a + (o.amount * (FXR[o.currency] ?? 1)) / FXR.CNY,
      0,
    );
    const out = withdrawOrders.reduce(
      (a, o) => a + (o.amount * (FXR[o.currency] ?? 1)) / FXR.CNY,
      0,
    );
    return inc - out;
  }, [depositOrders, withdrawOrders]);

  /** ⚠️ 优先用后端的净入金（权威），否则用本地统计 */
  const net = remotePerms?.summary?.netDeposit ?? localNet;

  /** 开户市场（未开户时按 A股 处理） */
  const openMkt: OpenMkt = accountType ?? 'cn';

  /**
   * ⚠️ **后端接入** —— 各市场门槛规则（`GET /account/trade-permissions/{market}/threshold`）。
   *
   * 后端实测：
   *   HK → `{need:300000, rule:"累计净入金达到 300,000 人民币可申请港股交易权限"}`
   *   CN → `{need:0, rule:"开户市场，无需额外申请"}`
   *
   * ⚠️ 之前页面上的门槛说明是**前端写死的静态文案**
   *   （「港股需满 30 万人民币可申请，美股需满 50 万人民币可申请」），
   *   与后端规则可能不一致 ⇒ 改为**后端优先**。
   */
  const [thresholds, setThresholds] = useState<Record<string, api.TradePermThreshold>>({});

  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    MKTS.forEach((mkt) => {
      api.account
        .fetchTradePermThreshold(mkt)
        .then((r) => {
          if (!alive || !r) return;
          setThresholds((prev) => ({ ...prev, [mkt]: r }));
        })
        .catch(() => {
          /* 未登录 / 网络失败 —— 保留列表接口的值 */
        });
    });
    return () => {
      alive = false;
    };
  }, []);

  /**
   * 某市场的门槛 —— ⚠️ **后端优先**（`threshold.need` → 列表 `list[].need`），
   *   都没有才用本地规则表。
   */
  const needOf = (mkt: MarketKey): number => {
    const th = thresholds[mkt];
    if (th && typeof th.need === 'number') return th.need;
    const hit = remotePerms?.list?.find((i) => i.market === mkt);
    return hit?.need ?? permNeed(openMkt, mkt);
  };

  /**
   * 某市场的门槛规则文案 —— ⚠️ **后端优先**（`threshold.rule`）。
   */
  const ruleOf = (mkt: MarketKey): string => {
    const th = thresholds[mkt];
    if (th?.rule) return th.rule;
    const need = needOf(mkt);
    return `累计净入金达到 ${need.toLocaleString('en-US')} 人民币可申请${PERM_MKT_NAME[mkt]}交易权限`;
  };

  /**
   * 该市场是否即开户市场（开户即默认开通）
   *
   * ⚠️ **后端优先**（`isOpenMkt`）。
   */
  const isOpenMkt = (mkt: MarketKey): boolean => {
    const hit = remotePerms?.list?.find((i) => i.market === mkt);
    if (hit?.isOpenMkt !== undefined) return hit.isOpenMkt;
    return (openMkt === 'hk' ? 'HK' : openMkt === 'us' ? 'US' : 'CN') === mkt;
  };

  /** 某个市场的权限状态 */
  const permState = (mkt: MarketKey): TradePermStatus => tradePerms?.[mkt] ?? 'none';

  /** 状态文案 —— 对应原型 `stTxt` */
  const stateText = (mkt: MarketKey): string => {
    const st = permState(mkt);
    if (st === 'on') return '已开通';
    if (st === 'applying') return '审核中';
    return '未开通';
  };

  /** 状态药丸配色 —— 对应原型 `.perm-ok` / `.perm-w` / `.perm-no` */
  const statePill = (mkt: MarketKey): { bg: string; fg: string } => {
    const st = permState(mkt);
    if (st === 'on') {
      return { bg: colors.isDark ? 'rgba(11,122,75,0.22)' : 'rgba(11,122,75,0.12)', fg: down };
    }
    if (st === 'applying') {
      return { bg: colors.isDark ? 'rgba(232,163,58,0.22)' : 'rgba(232,163,58,0.12)', fg: '#E8A33A' };
    }
    return { bg: colors.isDark ? '#18223A' : '#F1F3F7', fg: '#98A1B2' };
  };

  /** 申请开通 —— 对应原型 `permApply()`，**走真实后端** */
  const apply = async (mkt: MarketKey) => {
    const need = needOf(mkt);
    if (net < need) {
      showToast(`累计净入金不足，还需 ${money(need - net)} 人民币`);
      return;
    }
    try {
      const r = await api.account.applyTradePermission(mkt);
      setTradePerm(mkt, r?.status ?? 'applying');
      pushMessage({
        cat: 'system',
        title: `${PERM_MKT_NAME[mkt]}交易权限申请已提交`,
        body: `您的${PERM_MKT_NAME[mkt]}交易权限申请已提交，预计 1 个工作日内完成审核`,
      });
      showToast('申请已提交，审核中');
      // 刷新后端状态
      api.account.fetchTradePermissions().then(setRemotePerms).catch(() => {});
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '申请失败，请稍后重试';
      showToast(msg);
    }
  };

  /** 撤销申请 —— 对应原型 `permCancel()`，**走真实后端** */
  const cancel = async (mkt: MarketKey) => {
    try {
      const r = await api.account.cancelTradePermission(mkt);
      setTradePerm(mkt, r?.status ?? 'none');
      showToast('已撤销申请');
      api.account.fetchTradePermissions().then(setRemotePerms).catch(() => {});
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '撤销失败，请稍后重试';
      showToast(msg);
    }
  };

  /** 演示入金 —— 对应原型 `permDemo()`（模拟入金达标） */
  const demo = () => {
    const need = Math.max(0, MAX_NEED - net);
    if (need <= 0) {
      showToast('已达标');
      return;
    }
    addDepositOrder({
      currency: 'CNY',
      amount: Math.ceil(need),
      fee: 0,
      method: 'bank',
    });
    showToast(`已模拟入金 ${Math.ceil(need)} CNY`);
  };

  /** 顶部进度条百分比（以最高门槛为 100%） */
  const maxNeed = remotePerms?.summary?.maxNeed ?? MAX_NEED;
  const barPct = Math.min(100, (net / maxNeed) * 100);

  /** 浅色主题下 `.perm-top` 用墨色文字 */
  const light = colors.heroIsLight;
  const fg = light ? '#1B1F2A' : '#FFFFFF';

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar
          title="交易权限"
          onBack={() => navigation.goBack()}
          right={
            /**
             * 右上角「权限说明」入口 —— 跳转到独立的「交易权限说明」页。
             * 样式沿用 `.nav .rt`（14px / 次文字色），见 `DepositScreen` 的「我的订单」。
             */
            <ScalePressable
              onPress={() => navigation.navigate('TradePermissionDoc')}
              scale={0.94}
              duration={120}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="权限说明"
            >
              <Text style={{ color: colors.t2, fontSize: 14 * fontScale }}>权限说明</Text>
            </ScalePressable>
          }
        />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* ---------------- `.perm-top` 累计净入金 ---------------- */}
        <HeroGradient
          style={[
            st.permTop,
            {
              /**
               * 纯白主题 `#app[data-theme=white] .perm-top{ color:#1B1F2A;
               *   border:1px solid #EEF1F6; box-shadow:var(--sh1),var(--hl) }`
               * 其余主题 `box-shadow:0 10px 24px -10px var(--glow)`。
               */
              borderWidth: light ? 1 : 0,
              borderColor: colors.heroBorder,
            },
          ]}
        >
          <GridTexture color={light ? '#000000' : '#FFFFFF'} opacity={light ? 0.03 : 0.07} />

          {/* `.perm-top b` —— 26px / 700 / margin-bottom 4px */}
          <Text style={[st.permNet, { color: fg, fontSize: 26 * fontScale }]}>
            {money(net)} CNY
          </Text>

          {/* `.perm-top small` —— 11.5px / opacity .85 */}
          <Text style={[st.permSub, { color: fg, opacity: 0.85, fontSize: 11.5 * fontScale }]}>
            累计净入金（折合人民币）
          </Text>

          {/* `.perm-bar` —— 5px 轨道 + 白色填充 */}
          <View style={[st.permBar, { backgroundColor: light ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.25)' }]}>
            <View
              style={[
                st.permBarFill,
                {
                  width: `${barPct}%`,
                  backgroundColor: light ? colors.ac : '#FFFFFF',
                },
              ]}
            />
          </View>

          {/* `.perm-tip` —— 11.5px / opacity .9 */}
          {/**
           * ⚠️ **后端接入** —— 门槛说明改用后端 `rule` 文案。
           * 后端未返回时回退到前端静态兜底文案。
           */}
          <Text style={[st.permTip, { color: fg, opacity: 0.9, fontSize: 11.5 * fontScale }]}>
            {MKTS.filter((m) => !isOpenMkt(m))
              .map((m) => ruleOf(m))
              .join('；') || '当前开户市场已默认开通全部交易权限'}
          </Text>
        </HeroGradient>

        {/* ---------------- `.perm-card` 权限卡 ---------------- */}
        {MKTS.map((mkt) => {
          const st2 = permState(mkt);
          const pill = statePill(mkt);
          const opened = isOpenMkt(mkt);
          const need = needOf(mkt);
          const ok = opened || net >= need;
          const pct = opened ? 100 : Math.min(100, (net / need) * 100);
          const left = Math.max(0, need - net);

          return (
            <FCard key={mkt} padded style={st.permCard}>
              {/* `.ih` —— 标题 + 状态药丸 */}
              <View style={st.ih}>
                <Text style={{ color: colors.t1, fontSize: 15 * fontScale, fontWeight: '600' }}>
                  {PERM_MKT_NAME[mkt]}交易权限
                </Text>
                <View style={[st.pill, { backgroundColor: pill.bg }]}>
                  <Text style={{ color: pill.fg, fontSize: 11.5 * fontScale, fontWeight: '600' }}>
                    {stateText(mkt)}
                  </Text>
                </View>
              </View>

              {opened ? (
                /* `.perm-row` —— 开户市场默认开通 */
                <View style={st.permRow}>
                  <Text style={{ color: '#677085', fontSize: 13 * fontScale }}>
                    开户即默认开通{PERM_MKT_NAME[mkt]}交易权限，无需申请
                  </Text>
                </View>
              ) : (
                <>
                  {/* `.perm-row` —— 开通门槛 */}
                  <View style={st.permRow}>
                    <Text style={{ color: '#677085', fontSize: 13 * fontScale }}>开通门槛</Text>
                    <Text style={{ color: colors.ink, fontSize: 13 * fontScale, fontWeight: '600' }}>
                      累计入金 {wan2(need)} 人民币
                    </Text>
                  </View>

                  {/**
                   * ⚠️ **后端接入** —— 门槛规则说明（后端 `threshold.rule`）。
                   * 后端没返回 ⇒ 不展示（保持原型排版紧凑）。
                   */}
                  {thresholds[mkt]?.rule ? (
                    <Text
                      style={{
                        color: '#98A1B2',
                        fontSize: 11.5 * fontScale,
                        lineHeight: 17,
                        marginTop: 2,
                      }}
                    >
                      {thresholds[mkt].rule}
                    </Text>
                  ) : null}

                  {/* `.prog` —— 进度条 */}
                  <ProgressBar percent={pct} />

                  {/* `.perm-row` —— 已达成百分比 / 差额 */}
                  <View style={st.permRow}>
                    <Text style={{ color: '#98A1B2', fontSize: 11.5 * fontScale }}>
                      已达成 {pct.toFixed(1)}%
                    </Text>
                    <Text style={{ color: '#98A1B2', fontSize: 11.5 * fontScale }}>
                      {ok ? '已达门槛' : left > 0 ? `还差 ${money(left)} 人民币` : ''}
                    </Text>
                  </View>
                </>
              )}

              {/* 操作按钮 —— `.fbtn` / `.fbtn.ghost` */}
              {st2 === 'on' ? null : st2 === 'applying' ? (
                <GradientButton label="撤销申请" ghost onPress={() => cancel(mkt)} />
              ) : opened ? null : ok ? (
                <GradientButton
                  label={`申请开通${PERM_MKT_NAME[mkt]}交易权限`}
                  onPress={() => apply(mkt)}
                />
              ) : (
                <GradientButton label="去入金" onPress={() => navigation.navigate('Deposit')} />
              )}
            </FCard>
          );
        })}

        {/* ---------------- `.fnote` 底部说明 ---------------- */}
        <View style={[st.fnote, { backgroundColor: colors.tint }]}>
          <Text style={{ color: colors.ink, fontSize: 11.5 * fontScale, lineHeight: 17.25 }}>
            权限门槛以账户累计净入金（存入 − 提取，折合人民币）计算；开户市场默认开通，其他市场需另行申请。演示环境可点下方按钮模拟入金达标。
          </Text>
          {/* `.perm-demo` —— 强调色文字按钮 */}
          <ScalePressable
            onPress={demo}
            scale={0.98}
            duration={120}
            style={st.permDemo}
            accessibilityRole="button"
            accessibilityLabel="演示：模拟入金达标"
          >
            <Text style={{ color: colors.ac, fontSize: 11.5 * fontScale, fontWeight: '600' }}>
              演示：模拟入金达标
            </Text>
          </ScalePressable>
        </View>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /** 原型 `.perm-top{ margin:12px 12px 0; padding:16px; border-radius:16px }` */
  permTop: {
    marginHorizontal: 12,
    marginTop: 12,
    padding: 16,
    borderRadius: 16,
    overflow: 'hidden',
  },
  /** 原型 `.perm-top b{ display:block; font-size:26px; font-weight:700; margin-bottom:4px }` */
  permNet: { fontWeight: '700', marginBottom: 4 },
  /** 原型 `.perm-top small{ font-size:11.5px; opacity:.85 }` */
  permSub: {},
  /** 原型 `.perm-bar{ height:5px; border-radius:3px; margin:12px 0 8px; overflow:hidden }` */
  permBar: { height: 5, borderRadius: 3, marginTop: 12, marginBottom: 8, overflow: 'hidden' },
  permBarFill: { height: '100%', borderRadius: 3 },
  /** 原型 `.perm-tip{ font-size:11.5px; opacity:.9 }` */
  permTip: {},

  /** 原型 `.perm-card` —— `.fcard.fp`（FCard 已含 margin / 圆角 / 阴影） */
  permCard: {},
  /** 原型 `.ih{ display:flex; align-items:center; gap:6px }` */
  ih: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  /** 原型 `.perm-st{ font-size:11.5px; font-weight:600; padding:2px 9px; border-radius:10px }` */
  pill: {
    marginLeft: 'auto',
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 10,
  },
  /** 原型 `.perm-row{ display:flex; justify-content:space-between; align-items:center; font-size:13px; padding:3px 0 }` */
  permRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 3,
    marginTop: 4,
  },

  /** 原型 `.fnote{ margin:10px 12px 0; padding:8px 12px; border-radius:10px }` */
  fnote: {
    marginHorizontal: 12,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  /** 原型 `.perm-demo{ display:inline-block; margin-left:6px; color:var(--ac); font-weight:600 }` */
  permDemo: { alignSelf: 'flex-start', marginTop: 6 },
});
