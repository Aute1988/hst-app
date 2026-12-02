/**
 * 资金提取 —— 对应原型 `index.html` 的 `F.转出资金`（页面标题「资金提取」）
 *
 * 原型结构（严格照搬）：
 * ```
 * <div class="fcard fp">
 *   <div class="fsh">选择币种</div>
 *   <div class="opts" id="wdC">HKD / USD / CNY / USDT</div>
 *   <div id="wdNetBox" style="display:none">      ← 仅 USDT 时显示
 *     <div class="fsh" style="margin-top:14px">提现网络</div>
 *     <div class="opts" id="wdN">TRC20 / ERC20</div>
 *   </div>
 *   <div class="fsh" style="margin-top:14px;display:flex;justify-content:space-between">
 *     提取金额<small id="wdAv" class="num" style="font-weight:400;color:#98A1B2">可提 25,000.00 HKD</small>
 *   </div>
 *   <div class="amt"><input id="wdA" ...><span class="wd-all">全部提取</span></div>
 * </div>
 * <div class="fcard fp" id="wdInfo">…</div>
 * <button class="pbtn">确认提取</button>
 * ```
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, TextInput, StyleSheet, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { Chip, FieldLabel, AmountInput, KeyValueRow, FCard } from '../components/forms';
import { ScalePressable } from '../components/press';
import { PrimaryButton } from '../components/hero';
import {
  walletWithdrawable,
  USDT_NETWORKS,
  type UsdtNetwork,
} from '../data/funds';
import { fmtMoney } from '../utils/format';
import { useAppStore } from '../store/useAppStore';
import { VerifyFundPasswordSheet } from '../components/fundPassword';
import { useToast } from '../components/toast';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { useRemoteFunds, useFundsVersion } from '../hooks/useRemoteData';
import * as api from '../api';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type WithdrawCur = 'HKD' | 'USD' | 'CNY' | 'USDT';

/**
 * 原型 `<small>` 的默认字号 = `font-size:smaller` = 父级 × 5/6。
 * 父级 `.fsh` 是 13px → small = 10.8333px（实测运行期正是该值）。
 */
const SMALL_FS = (13 * 5) / 6;

/**
 * 输入框「无聚焦框」样式 —— 用户需求 6。
 *
 * 原型全局 `input{ font:inherit;border:0;outline:0;background:none }`
 * （`20261102.html` L15）—— 明确**没有任何** outline。
 * RNW 的 `TextInput` 渲染成真正的 `<input>`，聚焦时 Chrome 会画默认的
 * **黄色矩形聚焦框** → 这里显式关闭。
 *
 * ⚠️ RN 的 TS 类型把 `outlineStyle` 限定为 `'solid'|'dotted'|'dashed'`，
 *    但 CSS 规范允许 `'none'`（且 RNW 会原样输出）→ 这里做窄化断言。
 */
const NO_OUTLINE = {
  outlineWidth: 0,
  outlineStyle: 'none',
} as unknown as Pick<TextStyle, 'outlineWidth' | 'outlineStyle'>;

const CUR_OPTIONS: { label: string; value: WithdrawCur }[] = [
  { label: 'HKD', value: 'HKD' },
  { label: 'USD', value: 'USD' },
  { label: 'CNY', value: 'CNY' },
  { label: 'USDT', value: 'USDT' },
];

/** USDT 地址格式校验：TRC20 以 T 开头 34 位；ERC20 以 0x 开头 42 位 */
function isValidUsdtAddress(addr: string, net: UsdtNetwork): boolean {
  const a = addr.trim();
  if (!a) return false;
  if (net === 'TRC20') return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a);
  return /^0x[0-9a-fA-F]{40}$/.test(a);
}

export function WithdrawScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up } = useTheme();
  const { showToast } = useToast();

  const account = useAppStore((s) => s.account);
  const addWithdrawOrder = useAppStore((s) => s.addWithdrawOrder);

  /**
   * ⚠️ **2026-11-15** —— 提现属资金类功能，**必须已开户**（页面级门禁）。
   */
  const allowed = useRequireAccount();

  /**
   * ⚠️ **2026-11-15 用户需求** —— 默认币种改为 **USD**。
   *
   * ⚠️ **用户需求修正**：「可以提现 USDT，但是入金计数 USDT 记为 USD」
   *   ⇒ **USDT 提现保留**（链上地址 / 网络 / 手续费都在），
   *     只是**默认选中 USD**。
   */
  const [cur, setCur] = useState<WithdrawCur>('USD');
  const [amount, setAmount] = useState('');
  const [net, setNet] = useState<UsdtNetwork>('TRC20');
  const [address, setAddress] = useState('');
  /** ⚠️ **后端接入** —— 提交中 */
  const [submitting, setSubmitting] = useState(false);

  /**
   * ⚠️ 用户需求 1：提现需要**输入资金密码**
   * —— 点击「确认提取」时弹出验证弹层，验证通过后才真正提交提现单。
   */
  const [verifyVisible, setVerifyVisible] = useState(false);

  const isUsdt = cur === 'USDT';

  /**
   * ⭐⭐⭐ **2026-12-02 P0 —— 聚焦时**刷新可提金额**。
   *
   * ## 为什么需要
   *
   * 本页显示「可提 XXX」（`walletWithdrawable(cur)`）——
   * 那是 `WALLET` 里的**后端权威值**，但 `WALLET` 只在
   * `useRemoteFunds()` 挂载 / 手动刷新时才会更新。
   *
   * ⇒ 用户在别的页面卖出股票 / 充值到账后进本页，
   *   「可提金额」**还是旧值** ⇒ 用户按旧值填金额 ⇒ **提现被后端拒**。
   *
   * ## 压力
   *
   * 老后端 `/fund/wallet` 单次 ~95ms，20 并发无排队（2026-12-02 实测）
   * ⇒ 「聚焦时拉一次」完全安全。
   *
   * ⚠️ **不轮询** —— 老后端 50 客户端轮询时 avg 从 111ms 涨到 **713ms**
   *    （最慢 8.7 秒）⇒ 资金接口**绝不能轮询**。
   */
  const { refresh: refreshFunds } = useRemoteFunds();
  /**
   * ⚠️ **资金版本号** —— `WALLET_WITHDRAWABLE` 是**可变对象**
   *    （`applyRemoteWallet()` 原地改写，引用不变）
   * ⇒ 不订阅版本号 ⇒ 后端资金到达后**组件不会重渲染**
   * ⇒ 「可提 XXX」会停留在旧值。
   */
  const fundsVersion = useFundsVersion();
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      /**
       * ⚠️ 首次聚焦跳过 —— 挂载时 `useRemoteFunds()` 已经在拉了。
       */
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void refreshFunds().catch(() => undefined);
    }, [refreshFunds]),
  );

  /**
   * ⭐⭐ **2026-11-26** —— 提现额度 = **可取资金**（`withdrawable` = 余额）。
   *
   * ⚠️ 之前用 `walletAvailable(cur)`（= 后端 `available` = **余额 + 在途**）
   *   ⇒ 用户看到「可提 127,163.68」，实际只能提 126,043.29
   *   （在途要等交收）⇒ 提现会被后端拒 ⇒ 数字不可信。
   *
   * ⇒ 现在用后端权威的 `withdrawable`（`walletWithdrawable()`）。
   *
   * ⚠️ **2026-12-02** —— `WALLET_WITHDRAWABLE` 是**可变对象**
   *    （后端数据到达时原地改写，引用不变）⇒ **必须订阅 `fundsVersion`**
   *    否则「可提 XXX」会停留在旧值（充值到账 / 卖出后不更新）。
   */
  const available = useMemo(
    () => walletWithdrawable(cur),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cur, fundsVersion],
  );

  /**
   * 原型 `defCard()` —— 默认银行卡（无卡时为空对象）
   *
   * ⚠️ 用户需求 9：开户流程里绑定的银行卡只写在了
   *    `account.bankCard / bankName / bankBranch`，
   *    若 `account.cards` 为空就会显示「暂无银行卡」。
   * ⇒ 这里做兜底：优先用 `cards` 列表，否则用开户绑定的字段合成一张卡。
   */
  const card = useMemo(() => {
    const list = account.cards ?? [];
    const picked = list.find((c) => c.isDefault) ?? list[0] ?? null;
    if (picked) return picked;
    if (account.bankCard) {
      return {
        id: 'C_ONBOARD',
        holder: account.realName || '本人',
        bank: account.bankName || '—',
        branch: account.bankBranch || '',
        cardNo: account.bankCard,
        isDefault: true,
      };
    }
    return null;
  }, [account.cards, account.bankCard, account.bankName, account.bankBranch, account.realName]);

  const cardNo = (card?.cardNo ?? '').replace(/\s/g, '');
  const cardHolder = card?.holder || account.realName || '本人';

  /** 原型 `acAddrs().filter(x=>x.net===n)` */
  const addrs = useMemo(
    () => (account.usdtAddrs ?? []).filter((a) => a.net === net),
    [account.usdtAddrs, net],
  );
  const defaultAddr = addrs.find((a) => a.isDefault) ?? addrs[0] ?? null;

  /**
   * ⭐⭐ **2026-11-18** —— **USDT 提现手续费不再前端写死**。
   *
   * ## 原来的问题
   *
   * `USDT_WITHDRAW_FEE = { TRC20: 1, ERC20: 5 }` 是**前端写死**的，
   * 页面在提交前就显示「手续费 1 USDT」。
   *
   * ## 为什么必须改
   *
   * 真实手续费由**后端在下单时计算并返回**（`POST /fund/withdrawals` 响应里的 `fee`），
   * 后端可以随时调整（改费率 / 做活动减免）。
   * ⇒ 前端写死 ⇒ 用户看到的数字与**实际扣费不一致**
   *    ⇒ 提现是资金操作，**少收多收都是事故**。
   *
   * ## 现在的做法
   *
   * 提交**前**不显示具体手续费数字（显示「以后端实际计算为准」），
   * 提交**后**用后端返回的 `r.fee` 写进提现单（记录页显示的是真实值）。
   *
   * ⚠️ 后端**目前没有**独立的「USDT 提现配置」接口
   *    （文档里 `TRC20=1 / ERC20=5` 只是接口文档的**校验规则说明**，
   *      `GET /fund/usdt-deposit-config` 是**充值**配置，不是提现）
   *    ⇒ 提交前无法拿到权威手续费 ⇒ 只能不显示具体数字。
   */
  const fee = 0;

  /**
   * 真正提交提现单（用户需求 1：需先通过资金密码验证）
   *
   * ⚠️ **后端接入** —— 真实提现（`POST /fund/withdrawals`）。
   *
   * ⚠️ **v2.1 参数口径实测结论**：
   *   - `fundPassword` **必填**（缺失 → `40001`）；
   *   - 银行提现：必填 `bankName` / `bankAccount` / `holder`（后端**不认** `cardId`）；
   *   - USDT 提现：网络字段名是 `network`（**不是** `net`）。
   */
  const doSubmit = async (fundPassword: string) => {
    const amt = Number(amount) || 0;
    setSubmitting(true);
    try {
      const r = await api.fund.submitWithdraw({
        currency: cur,
        amount: amt,
        fundPassword,
        ...(isUsdt
          ? {
              network: net,
              address: address.trim(),
            }
          : {
              bankName: card?.bank,
              bankAccount: cardNo,
              holder: cardHolder,
            }),
      });
      /**
       * ⭐⭐ **2026-11-18** —— 写入**后端返回的**提现单。
       *
       * ⚠️ `id` / `status` / `createdAt` 都取后端的：
       * - `id` ⇒ 撤销提现要拿它调 `POST /fund/withdrawals/{id}/cancel`；
       * - `status` ⇒ 后端返 `reviewing`（待审核）⇒ **前端不再假推到「已到账」**；
       * - `createdAt` ⇒ 记录页按时间排序要用它。
       */
      addWithdrawOrder({
        id: String(r?.id ?? ''),
        currency: cur,
        amount: amt,
        fee: r?.fee ?? fee,
        method: isUsdt ? 'usdt' : 'bank',
        network: isUsdt ? net : undefined,
        status: r?.status ?? 'reviewing',
        createdAt: r?.createdAt ?? 0,
        arrivedAt: r?.arrivedAt ?? undefined,
      });
      showToast('提取申请已提交，请等待审核');
      navigation.goBack();
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '提交失败，请稍后重试';
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  };

  /** 点击「确认提取」 —— 先弹资金密码验证 */
  const submit = () => {
    /**
     * ⚠️ USDT 链上提现 —— 校验地址格式（TRC20 / ERC20）。
     */
    if (isUsdt && !isValidUsdtAddress(address, net)) {
      showToast(`请输入正确的 ${net} 地址`);
      return;
    }
    if ((Number(amount) || 0) <= 0) {
      showToast('请输入提现金额');
      return;
    }
    setVerifyVisible(true);
  };

  /**
   * ⚠️ **2026-11-15** —— 未开户 / 未登录时**不渲染提现页内容**。
   */
  if (!allowed) {
    return (
      <View style={[st.root, { backgroundColor: colors.bg }]}>
        <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
          <NavBar title="资金提取" onBack={() => navigation.goBack()} />
        </View>
      </View>
    );
  }

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar
          title="资金提取"
          onBack={() => navigation.goBack()}
          /**
           * ⚠️ 用户需求 2：提现页右上角添加「我的订单」按钮
           * —— 点击可查看所有提现订单。
           */
          right={
            <ScalePressable
              onPress={() => navigation.navigate('FundOrders', { kind: 'withdraw' })}
              scale={0.94}
              duration={120}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="我的订单"
            >
              <Text style={{ color: colors.t2, fontSize: 14 * fontScale }}>我的订单</Text>
            </ScalePressable>
          }
        />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <FCard padded>
          {/* 原型 `<div class="fsh">选择币种</div>` */}
          <FieldLabel>选择币种</FieldLabel>
          {/* 原型 `<div class="opts" id="wdC">` */}
          <View style={st.chipRow}>
            {CUR_OPTIONS.map((o) => (
              <Chip
                key={o.value}
                label={o.label}
                active={o.value === cur}
                onPress={() => {
                  setCur(o.value);
                  setAmount('');
                }}
              />
            ))}
          </View>

          {/* 原型 `#wdNetBox`（display:none，USDT 时显示） */}
          {isUsdt && (
            <View style={st.section}>
              <FieldLabel>提现网络</FieldLabel>
              <View style={st.chipRow}>
                {USDT_NETWORKS.map((n) => (
                  <Chip
                    key={n}
                    label={n}
                    active={n === net}
                    onPress={() => {
                      setNet(n);
                      setAddress('');
                    }}
                  />
                ))}
              </View>
            </View>
          )}

          {/* 原型 `<div class="fsh" style="margin-top:14px;display:flex;justify-content:space-between">
              提取金额<small id="wdAv" class="num" ...>可提 25,000.00 HKD</small></div>` */}
          <View style={st.amountHead}>
            <Text style={[st.headText, { color: colors.ink, fontSize: 13 * fontScale }]}>
              提取金额
            </Text>
            <Text
              style={{
                color: '#98A1B2',
                fontSize: SMALL_FS * fontScale,
                letterSpacing: 0.2,
                fontVariant: ['tabular-nums' as const],
              }}
            >
              可提 {fmtMoney(available)} {cur}
            </Text>
          </View>

          {/* 原型 `<div class="amt"><input id="wdA" ...><span class="wd-all">全部提取</span></div>` */}
          <AmountInput
            value={amount}
            onChangeText={setAmount}
            marginTop={0}
            right={
              <ScalePressable
                onPress={() => setAmount(String(Math.floor(available * 100) / 100))}
                hitSlop={8}
                scale={0.96}
                duration={100}
              >
                <Text style={[st.allBtn, { color: colors.ac, fontSize: 14 * fontScale }]}>
                  全部提取
                </Text>
              </ScalePressable>
            }
          />
        </FCard>

        {/* 原型 `<div class="fcard fp" id="wdInfo">` */}
        <FCard padded>
          <FieldLabel>账户信息</FieldLabel>
          {isUsdt ? (
            <>
              <KeyValueRow label="提现网络" value={net} />

              {/* 原型 `<div class="fsh" style="margin-top:8px;display:flex;justify-content:space-between">
                  提现地址<small style="font-weight:400;color:var(--ac);cursor:pointer">管理地址 ›</small></div>` */}
              <View style={st.addrHead}>
                <Text style={[st.headText, { color: colors.ink, fontSize: 13 * fontScale }]}>
                  提现地址
                </Text>
                <ScalePressable
                  onPress={() => navigation.navigate('AccountCenter')}
                  hitSlop={8}
                  scale={0.96}
                  duration={100}
                >
                  <Text
                    style={{
                      color: colors.ac,
                      fontSize: SMALL_FS * fontScale,
                    }}
                  >
                    管理地址 ›
                  </Text>
                </ScalePressable>
              </View>

              {/* 原型已保存地址快捷 chips（`<div class="opts" style="margin-bottom:6px">`） */}
              {addrs.length > 0 && (
                <View style={[st.chipRow, st.addrChips]}>
                  {addrs.map((a) => (
                    <Chip
                      key={a.id}
                      label={`${a.remark ?? ''}${a.isDefault ? ' · 默认' : ''}`}
                      active={a.id === defaultAddr?.id}
                      onPress={() => setAddress(a.addr)}
                    />
                  ))}
                </View>
              )}

              {/* 原型 `<div class="amt" style="margin:0 0 6px"><input id="wdAddr" class="num"
                  placeholder="请输入或粘贴 TRC20 地址" style="font-size:14px;font-weight:500"></div>` */}
              {/**
               * ⚠️ 原型 `.amt{ border-bottom:1px solid #EEF0F4 }`（`20261102.html` L685）——
               *    暗夜主题**未覆盖**该描边（实测运行期仍为 `rgb(238,240,244)`），
               *    故此处保持与原型一致的固定值。
               */}
              <View style={[st.addrAmount, { borderBottomColor: '#EEF0F4' }]}>
                <TextInput
                  value={address}
                  onChangeText={setAddress}
                  placeholder={`请输入或粘贴 ${net} 地址`}
                  placeholderTextColor={colors.t3}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[
                    st.addrField,
                    {
                      color: colors.t1,
                      fontSize: 14 * fontScale,
                      fontWeight: '500',
                      letterSpacing: 0.2,
                      fontVariant: ['tabular-nums' as const],
                    },
                  ]}
                />
              </View>

              {/**
               * ⭐⭐ **2026-11-18** —— 手续费 / 最小提现**不再显示前端写死的数字**。
               *
               * 真实手续费由**后端下单时计算并返回**（`POST /fund/withdrawals` 的 `fee`）。
               * 后端目前没有独立的「USDT 提现配置」接口
               * ⇒ 提交前拿不到权威值 ⇒ **宁可不显示，也不用假数字占位**。
               *
               * ⚠️ 「最小提现 10 USDT」同理 —— 后端会在校验时拒（`40001`），
               *    前端显示写死值等于替后端承诺了一个它不保证的数字。
               */}
              <KeyValueRow label="手续费" value="以提交时后台计算为准" />
              <KeyValueRow label="最小提现" value="以后台校验为准" />
              <KeyValueRow label="到账时间" value="审核后约 10~30 分钟" />
              <KeyValueRow
                label="注意"
                value={`请确认地址为 ${net} 网络，填错将无法找回`}
                valueColor={up}
              />
            </>
          ) : (
            <>
              {/* 原型 `<div class="kvr"><b>到账银行</b><span>${bk.b||'—'}
                  <i class="mini" style="margin-left:6px">更换</i></span></div>` */}
              <KeyValueRow
                label="到账银行"
                value={
                  <View style={st.bankValue}>
                    <Text
                      style={{
                        color: colors.t1,
                        fontSize: 12.5 * fontScale,
                        /**
                         * 原型 `.kvr>span { text-align:right }` —— 值靠右对齐。
                         */
                        textAlign: 'right',
                      }}
                    >
                      {card?.bank || '—'}
                    </Text>
                    <ScalePressable
                      onPress={() => navigation.navigate('AccountCenter')}
                      scale={0.96}
                      duration={100}
                      hitSlop={8}
                      style={[st.mini, { borderColor: colors.ac }]}
                    >
                      <Text style={{ color: colors.ac, fontSize: 11.5 * fontScale, textAlign: 'right' }}>
                        更换
                      </Text>
                    </ScalePressable>
                  </View>
                }
              />
              {/* 原型 `${bk.br?`<div class="kvr"><b>开户支行</b>…` : ''}` */}
              {card?.branch ? (
                <KeyValueRow label="开户支行" value={card.branch} />
              ) : null}
              <KeyValueRow label="账户名" value={cardHolder} />
              <KeyValueRow
                label="银行卡号"
                num
                value={cardNo ? `**** **** **** ${cardNo.slice(-4)}` : '—'}
              />
              <KeyValueRow label="币种" value={cur} />
              <KeyValueRow label="手续费" value="免费" />
              <KeyValueRow label="到账时间" value="工作日约 1 个工作日" />
            </>
          )}
        </FCard>

        <PrimaryButton
          label={
            submitting
              ? '提交中…'
              : isUsdt
                ? '确认链上提现'
                : '确认提取'
          }
          onPress={submit}
          disabled={submitting}
        />
      </ScrollView>

      {/* ⚠️ 用户需求 1：提现需验证资金密码 */}
      <VerifyFundPasswordSheet
        visible={verifyVisible}
        onClose={() => setVerifyVisible(false)}
        /**
         * ⚠️ **2026-11-14 P0** —— 传「是否已设置」标志，
         *   **不再传本地明文密码**（本地已不再保存明文）。
         *   已设置 ⇒ 由后端 `POST /account/fund-password/verify` 判定。
         */
        hasFundPassword={!!account.hasFundPassword}
        onSuccess={doSubmit}
      />
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /** 原型 `style="margin-top:14px"` */
  section: { marginTop: 14 },
  /** 原型 `.opts { display:flex; gap:8px }` */
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  /** 原型 `<div class="fsh" style="margin-top:14px;display:flex;justify-content:space-between">` */
  amountHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    marginBottom: 8,
  },
  /** `.fsh { font-size:13px; font-weight:600; color:var(--ink) }` */
  headText: { fontWeight: '600' },
  /** 原型 `.amt .wd-all { flex:none; margin-left:10px; font-size:14px; font-weight:600; color:var(--ac) }` */
  allBtn: { marginLeft: 10, fontWeight: '600' },
  /** 原型 `<div class="fsh" style="margin-top:8px;display:flex;justify-content:space-between">` */
  addrHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  /** 原型 `<div class="opts" style="margin-bottom:6px">` */
  addrChips: { marginBottom: 6 },
  /** 原型 `<div class="amt" style="margin:0 0 6px">` */
  addrAmount: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    marginBottom: 6,
  },
  /** 原型 `.amt input` —— 但此处 inline 覆盖为 14px / 500 */
  addrField: {
    flex: 1,
    width: '100%',
    minWidth: 0,
    paddingVertical: 8,
    /**
     * 原型全局 `input{ border:0; outline:0; background:none }`（`20261102.html` L15）
     * ⇒ 背景透明（底色由外层 `.fcard` / `var(--card)` 提供，暗夜主题即 `#0F1729`，
     *   **不能写死白色** —— 用户需求 25）。
     * ⇒ 无描边、无聚焦黄色框 —— 用户需求 6。
     */
    backgroundColor: 'transparent',
    borderWidth: 0,
    ...NO_OUTLINE,
  },
  bankValue: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  /** 原型 `.mini { padding:3px 10px; border-radius:12px; border:1px solid var(--ac); font-size:11.5px }` */
  mini: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
});
