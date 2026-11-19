/**
 * 资金存入 —— 对应原型 `组件/功能页/61_资金存入.html`
 *
 * 流程：选择币种（HKD / USD / USDT） → 银行通道一~四 或 USDT 网络 → 转入金额 → 账户信息 → 提交转入通知
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { NavBar } from '../components/ui';
import { ScalePressable } from '../components/press';
import { Chip, FieldLabel, AmountInput, KeyValueRow, Note, FCard } from '../components/forms';
import { PrimaryButton } from '../components/hero';
import { UploadBox } from '../components/uploadBox';
import { NoticeMarquee } from '../components/NoticeMarquee';
import { useToast } from '../components/toast';
import {
  USDT_NETWORKS,
  type DepositChannel,
  type UsdtNetwork,
} from '../data/funds';
import { fmtMoney } from '../utils/format';
import { chooseImageSource } from '../utils/imagePicker';
import { useAppStore } from '../store/useAppStore';
import { isAuditMode } from '../utils/audit';
import { waitForToken } from '../api/tokenReady';
import { useRequireAccount } from '../hooks/useRequireAccount';
import type { ApiDepositChannels, ApiUsdtDepositConfig } from '../api/types';
import * as api from '../api';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type DepositCur = 'HKD' | 'USD' | 'USDT';

const CUR_OPTIONS: { label: string; value: DepositCur }[] = [
  { label: 'HKD', value: 'HKD' },
  { label: 'USD', value: 'USD' },
  { label: 'USDT', value: 'USDT' },
];

const QUICK_AMOUNTS = ['1,000', '5,000', '10,000', '50,000'];

/**
 * ⚠️ **2026-11-20 用户需求** —— 顶部温馨提示（跑马灯）。
 *
 * 文案由用户指定：
 * > 温馨提示：此公司账户仅支持对公账户存入，对私账户请联系在线客服，切勿私自存入！
 *
 * ⚠️ **放在 NavBar 下方**（不在 NavBar 内）——
 *   二级页的 `paddingTop: insets.top` 包裹层带 `colors.card` 背景，
 *   跑马灯用**浅色底**，与卡片区分开 ⇒ 视觉上是一条独立的提示条。
 */
const DEPOSIT_NOTICE =
  '温馨提示：此公司账户仅支持对公账户存入，对私账户请联系在线客服，切勿私自存入！';

export function DepositScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale } = useTheme();
  const { showToast } = useToast();
  /** ⚠️ 用户需求 1：提交充值时生成充值订单 */
  const addDepositOrder = useAppStore((s) => s.addDepositOrder);

  /**
   * ⚠️ **2026-11-15 用户反馈：「登录账号还没开户，居然就可以充值了」**
   *
   * ⇒ 充值属于**资金类**功能，必须**已开户**才能进（原型 `needAcct()`）。
   *   这里做**页面级**拦截（而不只是在入口按钮拦截），
   *   保证任何路径（资产页快捷按钮 / 我的页 / 交易大厅 / 深链）都进不来。
   */
  const allowed = useRequireAccount();

  /**
   * ⚠️ **2026-11-15 用户需求** —— 默认币种改为 **USD**。
   *
   * ⚠️ **用户需求修正**：「可以提现 USDT，但是入金计数 USDT 记为 USD」
   *   ⇒ **USDT 充值保留**（链上地址 / 网络都在），只是默认选中 **USD**。
   */
  const [cur, setCur] = useState<DepositCur>('USD');
  /** ⚠️ **2026-11-12：纯后端** —— 通道 id 由后端返回，初始留空 */
  const [channelId, setChannelId] = useState('');
  const [net, setNet] = useState<UsdtNetwork>('TRC20');
  const [amount, setAmount] = useState('');
  /** ⚠️ **后端接入** —— 提交中 */
  const [submitting, setSubmitting] = useState(false);
  /**
   * ⚠️ 转账凭证 —— 必填，单张。
   *
   * 未上传时点击「提交转入通知」会在屏幕中间提示「请先上传转账凭证」。
   *
   * 已接入**真实相机 / 相册**（`expo-image-picker`）：
   * 点击上传框 → 选择「拍照」或「从相册选择」→ 选中原图预览。
   */
  const [voucher, setVoucher] = useState<string | null>(null);

  const isUsdt = cur === 'USDT';

  /**
   * ⚠️ **后端接入** —— 收款通道（`GET /fund/deposit-channels`）。
   *
   * 后端实测返回 `{channels:[]}`（测试环境未配置）⇒ **保留静态 4 通道**。
   * 有数据时以后端为准。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remoteChannels, setRemoteChannels] = useState<ApiDepositChannels['channels']>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    /**
     * ⚠️ **2026-11-15** —— 等 token 就绪再拉。
     *
     * `useSessionBootstrap` 异步恢复 token ⇒ 首帧请求可能**不带 token**
     * ⇒ 后端返 `40100` ⇒ 页面显示「暂无可用收款通道」（像是后端没配置）。
     */
    (async () => {
      await waitForToken();
      const r = await api.fund.fetchDepositChannels(cur).catch(() => null);
      if (alive) setRemoteChannels(r?.channels ?? []);
    })();
    return () => {
      alive = false;
    };
  }, [cur]);

  /**
   * ⚠️ **后端接入** —— USDT 充值配置（`GET /fund/usdt-deposit-config`）。
   *
   * 后端返回**单个**网络结构（`{network, depositAddress, minAmount, confirmations, notice}`），
   * 文档写的是 `networks[]` 数组 —— 此处按实际实现取单个网络。
   */
  const [usdtCfg, setUsdtCfg] = useState<ApiUsdtDepositConfig | null>(null);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    /**
     * ⚠️ **2026-11-15** —— 等 token 就绪再拉。
     *
     * `useSessionBootstrap` 异步恢复 token ⇒ 首帧请求可能**不带 token**
     * ⇒ 后端返 `40100` ⇒ 页面显示「暂无可用充值地址」（看起来像后端没配置）。
     */
    (async () => {
      await waitForToken();
      const r = await api.fund.fetchUsdtDepositConfig().catch(() => null);
      if (alive && r) setUsdtCfg(r);
    })();
    return () => {
      alive = false;
    };
  }, []);

  /**
   * 收款通道 —— 原型 `组件/功能页/61_资金存入.html` 的 `#dpB` 是**固定 4 个通道**（与币种无关）：
   *   `<span class="chip on" data-v="通道一">通道一</span> … 通道四`
   * （规范 12.1：每币种均需 4 条通道）
   *
   * ⚠️ **2026-11-12：纯后端** —— 后端 `GET /fund/deposit-channels` 没数据时
   *    **不再回退静态 4 通道**（静态通道里是**原型虚构的银行账号**，
   *    用户照着转账会把钱打进不存在的账户 ⇒ 严重资金风险）。
   * ⇒ 后端为空 ⇒ 显示「暂无可用收款通道」，不展示任何账号。
   *
   * ⚠️ **2026-11-12 修复（P0）** —— 后端实测返回：
   * ```json
   * { "id": 1, "label": "银行转账（港元 HKD）", "bank": "中国银行（香港）",
   *   "accountName": "华盛证券有限公司", "swift": "BKHKHKHH",
   *   "supportedCurrencies": ["HKD"], "arrivalTime": "1~2 个工作日",
   *   "accountNo": "012-345-678900-012-8800000012" }
   * ```
   *   ① `accountNo` 已是**完整账号** ⇒ 原实现又拼了一段 `-${org}88`
   *      ⇒ 拼出 `012-345-678900-012-8800000012-000088`（**无效账号**，
   *      用户照着转钱必然失败）⇒ 现在**直接显示后端账号**。
   *   ② 到账时间字段是 **`arrivalTime`**（不是 `arrival`）
   *      ⇒ 原实现读 `c.arrival` 恒为 `undefined` ⇒ 到账时间永远空白。
   *   ③ 后端**忽略** `currency` 查询参数（实测返回全部 10 个通道）
   *      ⇒ 现在按 `supportedCurrencies` 在前端过滤。
   */
  const channels: DepositChannel[] = remoteChannels
    .filter((c) => {
      const list = c.supportedCurrencies;
      /** 后端没给 `supportedCurrencies` ⇒ 不过滤（保持原样） */
      if (!list || !list.length) return true;
      return list.includes(cur);
    })
    .map((c) => ({
      id: String(c.id),
      label: c.label,
      bank: c.bank,
      accountName: c.accountName,
      /** ⚠️ 后端 `accountNo` 是**完整账号**，直接用，不再拼接 */
      accountNo: c.accountNo || c.accountPrefix || '',
      swift: c.swift,
      arrival: c.arrivalTime || c.arrival || '',
    }));

  const channel = useMemo(
    () => channels.find((c) => c.id === channelId) ?? channels[0],
    [channels, channelId],
  );

  /**
   * USDT 充值信息 —— **纯后端**（`GET /fund/usdt-deposit-config`）。
   *
   * ⚠️ **2026-11-12：不再回退静态钱包地址** ——
   *    静态地址是原型的**占位地址**，用户往里打 USDT 会**永久丢失**。
   * ⇒ 后端没返回地址 ⇒ 显示「暂无可用充值地址」，不展示任何地址。
   */
  const usdtInfo = useMemo(() => {
    if (!usdtCfg) return { address: '', min: 0, arrival: '' };
    /** ⚠️ 后端只返回单个网络 ⇒ 网络不匹配时不采用后端地址 */
    const sameNet = usdtCfg.network === net;
    return {
      address: sameNet && usdtCfg.depositAddress ? usdtCfg.depositAddress : '',
      min: usdtCfg.minAmount ?? 0,
      arrival: usdtCfg.notice ?? '',
    };
  }, [net, usdtCfg]);

  /**
   * ⚠️ **充值网络列表** —— 后端只下发**当前可用**的一个网络
   *    ⇒ 有后端配置时只显示这一个；后端没给时列出全部网络（地址为空，提交按钮禁用）。
   */
  const networks = useMemo<UsdtNetwork[]>(() => {
    const n = usdtCfg?.network;
    return n ? [n] : [...USDT_NETWORKS];
  }, [usdtCfg]);

  const amountNum = Number(amount.replace(/,/g, '')) || 0;
  const minAmount = isUsdt ? usdtInfo.min : 0;
  const belowMin = isUsdt && amountNum > 0 && amountNum < minAmount;

  /**
   * ⚠️ **后端接入** —— 真实充值（`POST /fund/deposits`）。
   *
   * ⚠️ 转账凭证先走 `POST /files/upload` 换成后端 `fileId`，
   *    再作为 `voucherImageId` 提交。
   */
  const submit = async () => {
    if (belowMin) return;
    /**
     * ⚠️ **转账凭证必填** —— 未上传时拦截提交，
     *    并在屏幕中间提示（toast）。
     */
    if (!voucher) {
      showToast('请先上传转账凭证');
      return;
    }
    setSubmitting(true);
    /**
     * ⚠️ **后端接入** —— 凭证文件元数据（`GET /files/{fid}`）探测结果。
     * `null` ⇒ 后端**查不到**该文件。
     *
     * ⚠️ **2026-11-14 实测复核 —— 后端已修复**：
     *   `GET /files/OSS_xxx` 现在返 `200`（不再 500），
     *   `POST /fund/deposits` 带 `voucherImageId` 也返 `code=0`。
     */
    let fileInfo: api.ApiFileInfo | null = null;
    try {
      // 1) 上传凭证 → 拿 fileId
      const up = await api.files.uploadFile(voucher, 'voucher');
      /**
       * ⚠️ **后端接入** —— 文件元数据校验（`GET /files/{fid}`）。
       *
       * ⇒ 这里**先探一次**，拿到结论后在充值失败时给出**可读提示**，
       *   而不是把 `响应解析失败（HTTP 500）` 这种天书丢给用户。
       */
      fileInfo = await api.files.checkFileInfo(up.fileId);

      // 2) 提交充值
      const r = await api.fund.submitDeposit({
        currency: cur,
        amount: amountNum,
        method: isUsdt ? 'usdt' : 'bank',
        network: isUsdt ? net : undefined,
        /** ⚠️ **2026-11-12**：银行转账时带上后端返回的通道 id */
        channelId: isUsdt ? undefined : channel?.id,
        voucherImageId: up.fileId,
      });
      /**
       * ⭐⭐ **2026-11-18** —— 写入**后端返回的**充值单。
       *
       * ⚠️ `id` / `status` / `createdAt` 都取后端的：
       * - `id` ⇒ 后端 `POST /fund/deposits` 返回**数字 id**（实测 `id: 31`）
       *   ⇒ 必须 `String()` 转一下（前端 `DepositOrderItem.id` 是 `string`）；
       * - `status` ⇒ 后端返 `reviewing`（审核中）⇒ **前端不再假推到「已到账」**；
       * - `createdAt` ⇒ 记录页按时间排序要用它。
       */
      addDepositOrder({
        id: String(r?.id ?? ''),
        currency: cur,
        amount: amountNum,
        fee: r?.fee ?? 0,
        method: isUsdt ? 'usdt' : 'bank',
        network: isUsdt ? net : undefined,
        status: r?.status ?? 'reviewing',
        createdAt: r?.createdAt ?? 0,
        arrivedAt: r?.arrivedAt ?? undefined,
      });
      showToast('转入通知已提交，请等待审核');
      navigation.goBack();
    } catch (e) {
      /**
       * ⚠️ **后端接入** —— 失败提示分级。
       *
       * ⚠️ **2026-11-14 实测复核**：后端已修复（带 `voucherImageId` 不再 500），
       *   但仍保留「凭证查不到」的兜底分支（万一后端再退化）。
       */
      const isServerError = e instanceof api.ApiError && e.code === -1 && e.status === 500;
      if (isServerError && fileInfo === null) {
        showToast('凭证校验失败，请重新上传转账凭证');
      } else {
        const msg = e instanceof api.ApiError ? e.message : '提交失败，请稍后重试';
        showToast(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * ⚠️ **2026-11-15** —— 未开户（或未登录）时**不渲染充值页内容**。
   *
   * 用户反馈：「没开户就可以打开充值页面」。
   * ⇒ 页面级门禁：判定未通过 ⇒ 只显示空壳（保留状态栏背景，避免闪白）。
   */
  if (!allowed) {
    return (
      <View style={[st.root, { backgroundColor: colors.bg }]}>
        <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
          <NavBar title="资金存入" onBack={() => navigation.goBack()} />
        </View>
      </View>
    );
  }

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      {/**
       * ⚠️ **安全区（edge-to-edge）** —— 包裹层必须带 `colors.card` 背景，
       *    否则状态栏那一条会露出 `colors.bg`（灰）形成断层。
       *    （见 `AGENTS.md` §4.1）
       */}
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar
          title="资金存入"
          onBack={() => navigation.goBack()}
          /**
           * ⚠️ 用户需求 1：充值页右上角添加「我的订单」按钮
           * —— 点击可查看所有充值订单。
           *
           * 原型 `.nav .rt{ position:absolute; right:14px; font-size:14px; color:#666;
           *           font-weight:400; cursor:pointer }`
           */
          right={
            <ScalePressable
              onPress={() => navigation.navigate('FundOrders', { kind: 'deposit' })}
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
        {/**
         * ⚠️ **2026-11-20 用户需求** —— 顶部温馨提示（跑马灯）。
         *
         * ⚠️ 放在 **NavBar 下方、ScrollView 上方** ——
         *   始终可见（不随内容滚动），是「进入页面第一眼就要看到」的合规提示。
         */}
        <NoticeMarquee text={DEPOSIT_NOTICE} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* 选择币种 */}
        <FCard padded>
          <FieldLabel>选择币种</FieldLabel>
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

          {/* 收款账户通道（USDT 走网络） */}
          {!isUsdt && (
            <View style={st.section}>
              <FieldLabel>收款账户</FieldLabel>
              {channels.length === 0 ? (
                <Text style={{ color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }}>
                  暂无可用收款通道，请稍后重试或联系客服
                </Text>
              ) : (
                <View style={st.chipRow}>
                  {channels.map((c) => (
                    <Chip
                      key={c.id}
                      label={c.label}
                      active={c.id === channel?.id}
                      onPress={() => setChannelId(c.id)}
                    />
                  ))}
                </View>
              )}
            </View>
          )}

          {/* USDT 充值网络 —— **纯后端**（后端 `/fund/usdt-deposit-config` 只下发一个网络） */}
          {isUsdt && (
            <View style={st.section}>
              <FieldLabel>充值网络</FieldLabel>
              <View style={st.chipRow}>
                {networks.map((n) => (
                  <Chip
                    key={n}
                    label={n}
                    active={n === net}
                    onPress={() => setNet(n)}
                  />
                ))}
              </View>
            </View>
          )}

          {/* 转入金额 */}
          <View style={st.section}>
            <FieldLabel>转入金额</FieldLabel>
            <AmountInput value={amount} onChangeText={setAmount} marginTop={0} />
            <View style={st.chipRow}>
              {QUICK_AMOUNTS.map((a) => (
                <Chip
                  key={a}
                  label={a}
                  onPress={() => setAmount(a.replace(/,/g, ''))}
                />
              ))}
            </View>
            {belowMin && (
              <Text style={[st.errText, { color: '#E5484D', fontSize: FONT_SIZE.caption * fontScale }]}>
                最小充值金额 {minAmount} {cur}
              </Text>
            )}
          </View>
        </FCard>

        {/* 账户信息 */}
        <FCard padded>
          <FieldLabel>账户信息</FieldLabel>
          {isUsdt ? (
            <>
              <KeyValueRow label="充值网络" value={net} />
              <KeyValueRow
                label="充值地址"
                value={
                  <Text style={[st.mono, { color: usdtInfo.address ? colors.t1 : colors.t3 }]}>
                    {usdtInfo.address || '暂无可用充值地址'}
                  </Text>
                }
              />
              <KeyValueRow label="最小充值" value={minAmount ? `${minAmount} USDT` : '--'} />
              <KeyValueRow label="到账时间" value={usdtInfo.arrival || '--'} />
            </>
          ) : channel ? (
            <>
              <KeyValueRow label="收款通道" value={channel.label} />
              <KeyValueRow label="收款银行" value={channel.bank} />
              <KeyValueRow label="账户名" value={channel.accountName} />
              {/**
               * ⚠️ **2026-11-12 修复（P0）** —— 原型这里是
               *   `${DP_ACC[onv('dpB')]}-${(S.org||'0000').slice(-4)}88`
               *   （账号前缀 + 机构码后 4 位 + `88`），
               *   但**后端 `accountNo` 已经是完整账号**
               *   （实测 `012-345-678900-012-8800000012`）
               *   ⇒ 再拼 `-${org}88` 会得到**无效账号**，用户照着转账必然失败。
               * ⇒ 现在**直接显示后端返回的账号**。
               *
               * ⚠️ 原型是 `<span class="num">` → letter-spacing .2px + tabular-nums，
               *    字号继承 `.kvr` 的 12.5px（**不是** 14px）。
               */}
              <KeyValueRow label="账号" num value={channel.accountNo} />
              <KeyValueRow label="SWIFT" num value={channel.swift} />
              <KeyValueRow label="币种" value={cur} />
              <KeyValueRow label="到账时间" value={channel.arrival} />
            </>
          ) : null}
        </FCard>

        {isUsdt && (
          <Note>
            请务必使用 {net} 网络转账，转入其他网络将导致资产无法找回；充值地址仅支持该网络。
          </Note>
        )}

        {/* ---------------- 转账凭证上传（必填，单张） ---------------- */}
        {/**
         * 样式沿用**开户页身份证上传**（`OpenAccountScreen`）：
         *   标题卡（`uploadTitleCard`，下内边距 0）
         *     → `<div class="blk" style="padding:14px 16px 0;font-size:14px">上传…</div>`
         *   上传卡（`uploadCard`，flex + gap 12 + padding 16）
         *     → `.upl{ display:flex; gap:12px; padding:16px }`
         *
         * ⚠️ 与身份证的两格不同：**凭证只允许上传 1 张** ⇒ 单格铺满整行。
         */}
        <FCard style={st.uploadTitleCard}>
          <Text style={{ color: colors.t1, fontSize: 14 * fontScale }}>
            上传转账凭证（JPG / PNG / WEBP，单张不超过10MB）
            <Text style={{ color: '#E5484D' }}> *</Text>
          </Text>
        </FCard>

        <FCard style={st.uploadCard}>
          <UploadBox
            label="转账凭证"
            done={!!voucher}
            imageUri={voucher}
            onPress={() =>
              chooseImageSource(
                (img) => setVoucher(img.uri),
                () => showToast('未选择图片'),
              )
            }
            placeholder="点击上传"
            doneText="已上传转账凭证"
          />
        </FCard>

        {/* 提交 */}
        <PrimaryButton
          label={submitting ? '提交中…' : '提交转入通知'}
          onPress={submit}
          /**
           * ⚠️ **2026-11-12** —— 银行转账必须先有后端下发的收款通道
           * （通道 id 缺失时提交必然被后端拒绝 ⇒ 直接禁用并给出提示）。
           */
          disabled={
            amountNum <= 0 ||
            belowMin ||
            submitting ||
            (!isUsdt && !channel) ||
            (isUsdt && !usdtInfo.address)
          }
        />

        {amountNum > 0 && !belowMin && (
          <Text style={[st.hint, { color: colors.t3, fontSize: FONT_SIZE.caption * fontScale }]}>
            本次转入金额 {fmtMoney(amountNum)} {cur}
          </Text>
        )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  section: { marginTop: 14 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mono: { fontVariant: ['tabular-nums'], letterSpacing: 0.2, textAlign: 'right' },
  errText: { marginTop: 8 },
  hint: { marginTop: 10, textAlign: 'center' },
  /** 原型 `<div class="blk" style="padding:14px 16px 0;font-size:14px">上传…</div>` */
  uploadTitleCard: { paddingBottom: 0, paddingTop: 14, paddingHorizontal: 16 },
  /** 原型 L303：`.upl{ display:flex; gap:12px; padding:16px }` */
  uploadCard: { flexDirection: 'row', gap: 12, padding: 16 },
});
