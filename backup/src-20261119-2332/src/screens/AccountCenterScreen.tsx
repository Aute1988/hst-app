/**
 * 账户中心 / 资产账户 —— 对应原型 `F.资产账户`（`index.html` L2030-2044）
 * 与金标页 `组件/功能页/66_账户中心.html`。
 *
 * 原型结构（银行卡 tab）：
 * ```
 * <div class="seg" id="acSeg"><span class="on">银行卡</span><span>USDT地址</span></div>
 * <div id="acBody">
 *   <div class="empty">暂无银行卡</div>          ← 无卡时的空状态
 *   <div class="bcard" style="background:...">   ← 有卡时的银行卡样式（渐变卡）
 *     <div class="bc-t"><b>招商银行</b><em>默认</em></div>
 *     <small>深圳分行 科技园支行</small>
 *     <div class="bc-no num">**** **** **** 5678</div>
 *     <div class="bc-f"><span>张三</span><span class="bc-op"><i>设为默认</i><i>删除</i></span></div>
 *   </div>
 *   <div class="fcard fp">
 *     <div class="fsh">添加银行卡</div>
 *     <div class="form" style="margin:0;box-shadow:none;border:0">
 *       <label><span>持卡人</span><input value="张三" placeholder="须与实名一致"></label>
 *       <label><span>开户银行</span><input placeholder="如：中国银行"></label>
 *       <label><span>开户支行</span><input placeholder="如：北京朝阳支行"></label>
 *       <label><span>银行卡号</span><input type="tel" maxlength="23" placeholder="请输入银行卡号"></label>
 *     </div>
 *     <button class="fbtn">添加银行卡</button>
 *   </div>
 *   <div class="fnote">仅支持本人名下银行卡，默认卡将用于资金提取到账</div>
 * </div>
 * ```
 *
 * USDT 地址 tab 结构同构，差别：
 *   - `.opts`（TRC20 / ERC20 的 `.chip`）在 `.fsh` 之后
 *   - `.form` 带 `margin:8px 0 0`
 *   - `.fsh` = 「添加 USDT 地址」；`.fnote` = 「请仔细核对地址与网络……」
 *
 * ⚠️ 关键几何（实测金标页）：
 *   - `.fcard.fp` 左边距 12 + 内边距 14 → `.fsh` 文本左缘 **x=26**
 *   - `.form label` 自身 `padding:0 16px` → label 文本左缘 **x=42**
 *   - `.form label span { width:96px; color:#333 }` —— 标签色是**固定 #333**，不是 `--t1`
 *   - `.fsh` 为 13px / 600 / `--ink`；`.fbtn` 文字为 14px / 500 / **白色居中**
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  StyleSheet,
  RefreshControl,
  type TextStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { glowShadowCss } from '../theme/shadows';
import { useToast } from '../components/toast';
import { NavBar } from '../components/ui';
import { SegRow, ChipGroup, FieldLabel, MiniButton, FCard } from '../components/forms';
import { GradientButton } from '../components/hero';
import { useAppStore } from '../store/useAppStore';
import { isAuditMode } from '../utils/audit';
import { waitForToken } from '../api/tokenReady';
import * as api from '../api';
import type { BankCard, UsdtAddress } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Tab = 'cards' | 'addr';

const TABS = [
  { label: '银行卡', value: 'cards' as const },
  /* ⚠️ 原型 seg 文案是「USDT地址」（**无空格**），见 `index.html` L2032 `seg('acSeg',['银行卡','USDT地址'],...)` */
  { label: 'USDT地址', value: 'addr' as const },
];

/** 银行卡渐变底（原型 `index.html` L2034：4 组 `linear-gradient(120deg,...)` 循环） */
const CARD_GRADIENTS: [string, string][] = [
  ['#1F2633', '#4A5366'],
  ['#8A6420', '#D3A548'],
  ['#0B5A47', '#2A9C7E'],
  ['#3B2C82', '#7A5CE0'],
];

/** 卡号格式化：每 4 位一空格（原型 `oninput` 里的正则） */
function formatCard(no: string): string {
  return no
    .replace(/\D/g, '')
    .replace(/(\d{4})(?=\d)/g, '$1 ')
    .slice(0, 27);
}

/** 银行卡号校验 —— 原型 `acAddCard` 用 `/^\d{12,19}$/`（去空格后） */
function isValidCard(no: string): boolean {
  return /^\d{12,19}$/.test(no.replace(/\s/g, ''));
}

/** USDT 地址校验 —— 原型 `acAddAddr` */
function isValidAddr(net: 'TRC20' | 'ERC20', addr: string): boolean {
  const a = addr.trim();
  return net === 'TRC20'
    ? /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a)
    : /^0x[0-9a-fA-F]{40}$/.test(a);
}

/** 卡号尾号展示：`**** **** **** 5678` */
function maskCard(cardNo: string): string {
  return `**** **** **** ${cardNo.replace(/\s/g, '').slice(-4)}`;
}

/**
 * 输入框「无聚焦框」样式 —— 用户需求 6。
 *
 * 原型全局 `input{ font:inherit;border:0;outline:0;background:none }`
 * （`20261102.html` L15）—— 明确**没有任何** outline。
 * 但 RNW 的 `TextInput` 会渲染成真正的 `<input>`，浏览器聚焦时会画
 * Chrome 默认的**黄色矩形聚焦框**（`:focus-visible` 的 UA 高亮）。
 *
 * ⇒ 这里显式关闭：`outlineWidth: 0` + `outlineStyle: 'none'`。
 *   （全局兜底在 `src/theme/ThemeContext.tsx` 的 `useGlobalNoOutline()`，
 *     但本文件再加一层，保证不依赖全局样式的注入时机。）
 *
 * ⚠️ RN 的 TS 类型把 `outlineStyle` 限定为 `'solid'|'dotted'|'dashed'`，
 *    但 CSS 规范允许 `'none'`（且 RNW 会原样输出）→ 这里做窄化断言。
 */
const NO_OUTLINE = {
  outlineWidth: 0,
  outlineStyle: 'none',
} as unknown as Pick<TextStyle, 'outlineWidth' | 'outlineStyle'>;

export function AccountCenterScreen({ route }: { route?: { params?: { tab?: Tab } } }) {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const { showToast } = useToast();

  /**
   * 初始 Tab —— 支持通过路由参数直达（`?route=AccountCenter&tab=addr`），
   * 供审计脚本比对金标页 `75_账户中心·USDT地址.html`。
   */
  const [tab, setTab] = useState<Tab>(route?.params?.tab ?? 'cards');

  const cards = useAppStore((s) => s.account.cards);
  const addrs = useAppStore((s) => s.account.usdtAddrs);
  const addCard = useAppStore((s) => s.addCard);
  const removeCard = useAppStore((s) => s.removeCard);
  const setDefaultCard = useAppStore((s) => s.setDefaultCard);
  const addUsdtAddr = useAppStore((s) => s.addUsdtAddr);
  const removeUsdtAddr = useAppStore((s) => s.removeUsdtAddr);
  const setDefaultUsdtAddr = useAppStore((s) => s.setDefaultUsdtAddr);

  /* ---- 添加银行卡表单 ---- */
  /**
   * ⚠️ 用户需求 7：**不再默认填写「张三」** —— 持卡人必须由用户自己输入
   *    （placeholder 已是「须与实名一致」）。
   */
  const [holder, setHolder] = useState('');
  const [bank, setBank] = useState('');
  const [branch, setBranch] = useState('');
  const [cardNo, setCardNo] = useState('');

  /* ---- 添加 USDT 地址表单 ---- */
  const [net, setNet] = useState<'TRC20' | 'ERC20'>('TRC20');
  const [remark, setRemark] = useState('');
  const [addr, setAddr] = useState('');

  /**
   * ⚠️ 原型账户中心**不预置**演示卡 / 地址（`acCards()` 只在 `FS.bank` 有值时塞一张）。
   * 故这里必须用空数组兜底，不能用 `DEFAULT_CARDS`（否则会多出「招商银行 / 默认 / …」）。
   */
  /**
   * ⚠️ **后端接入** —— 银行卡 / USDT 地址列表。
   *
   * - `GET /account/bank-cards` → `{list:[{id,holder,bank,branch,cardNo,isDefault}]}`
   * - `GET /account/usdt-addresses` → `{list:[{id,net,addr,remark,isDefault}]}`
   *
   * 后端返回空数组时保留本地数据（测试账号可能一张都没有）。
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remoteCards, setRemoteCards] = useState<BankCard[]>([]);
  const [remoteAddrs, setRemoteAddrs] = useState<UsdtAddress[]>([]);
  /** ⚠️ 提交中（防重复提交） */
  const [submitting, setSubmitting] = useState(false);

  /**
   * ⚠️ 拉取银行卡 / USDT 地址（**挂载时**与**下拉刷新时**共用）。
   *
   * ⚠️ **2026-11-15** —— 等 token 就绪再拉。
   *
   * `useSessionBootstrap` 异步恢复 token ⇒ 首帧请求可能**不带 token**
   * ⇒ 后端返 `40100` ⇒ 银行卡 / USDT 地址列表全空。
   */
  const loadRemote = useCallback(async () => {
    await waitForToken();
    const [c, a] = await Promise.all([
      api.account.fetchBankCards().catch(() => null),
      api.account.fetchUsdtAddresses().catch(() => null),
    ]);
    setRemoteCards(c?.list ?? []);
    setRemoteAddrs(a?.list ?? []);
  }, []);

  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    (async () => {
      await waitForToken();
      const [c, a] = await Promise.all([
        api.account.fetchBankCards().catch(() => null),
        api.account.fetchUsdtAddresses().catch(() => null),
      ]);
      if (!alive) return;
      setRemoteCards(c?.list ?? []);
      setRemoteAddrs(a?.list ?? []);
    })();
    return () => {
      alive = false;
    };
  }, []);

  /**
   * ⚠️⚠️ **2026-11-19** —— 下拉刷新（**APK 修复**）。
   *
   * ## 根因（与 `OpenScreen` / `MyFundsScreen` 同源）
   *
   * - 安卓 `SwipeRefreshLayout` 在 `refreshing === true` 时会**吞掉下拉手势**；
   * - 后端不响应时 promise 永不 resolve ⇒ 刷新圈会**永久转** ⇒ 永远拉不动。
   *
   * ## 修复
   *
   * - 刷新圈用**本页局部 state**（不绑定任何 hook 的全局 loading）；
   * - 加 **12s 超时兜底** ⇒ 刷新圈一定会停。
   */
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const handlePullRefresh = useCallback(() => {
    setPullRefreshing(true);
    const done = () => setPullRefreshing(false);
    const timer = setTimeout(done, 12000);
    Promise.resolve(loadRemote())
      .catch(() => undefined)
      .then(() => {
        clearTimeout(timer);
        done();
      });
  }, [loadRemote]);

  /** 后端有数据优先，否则用本地 */
  const cardList = remoteCards.length ? remoteCards : (cards ?? []);
  const addrList = remoteAddrs.length ? remoteAddrs : (addrs ?? []);

  const cardValid =
    holder.trim().length >= 2 &&
    bank.trim().length >= 2 &&
    branch.trim().length >= 2 &&
    isValidCard(cardNo);
  const addrValid = isValidAddr(net, addr);

  /**
   * ⚠️ **后端接入** —— 添加银行卡（`POST /account/bank-cards`）。
   *
   * ⚠️ 后端实测：`branch`（开户支行）**可省略**，但 `holder` / `bank` / `cardNo` 必填；
   *    重复绑卡返 `40001 该银行卡已绑定`。
   */
  const submitCard = async () => {
    if (!cardValid) return;
    setSubmitting(true);
    try {
      const r = await api.account.addBankCard({
        holder: holder.trim(),
        bank: bank.trim(),
        branch: branch.trim(),
        cardNo: formatCard(cardNo),
      });
      /** 后端返回 `{openStep, card}` —— 用返回的卡覆盖本地（保证 id 正确） */
      if (r?.card) {
        const next = [...cardList.filter((c) => c.id !== r.card.id), r.card];
        setRemoteCards(next as BankCard[]);
      } else {
        addCard({
          holder: holder.trim(),
          bank: bank.trim(),
          branch: branch.trim(),
          cardNo: formatCard(cardNo),
          isDefault: cardList.length === 0,
        });
      }
      setHolder('');
      setBank('');
      setBranch('');
      setCardNo('');
      showToast('银行卡添加成功');
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '添加失败，请稍后重试';
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * ⚠️ **后端接入** —— 删除银行卡（`DELETE /account/bank-cards/{id}`）。
   */
  const doRemoveCard = async (id: string) => {
    try {
      await api.account.deleteBankCard(id);
      setRemoteCards((prev) => prev.filter((c) => c.id !== id));
      removeCard(id);
      showToast('已删除');
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '删除失败，请稍后重试';
      showToast(msg);
    }
  };

  /**
   * ⚠️ **后端接入** —— 设为默认银行卡（`PUT /account/bank-cards/{id}/default`）。
   */
  const doSetDefaultCard = async (id: string) => {
    try {
      await api.account.setDefaultBankCard(id);
      setRemoteCards((prev) => prev.map((c) => ({ ...c, isDefault: c.id === id })));
      setDefaultCard(id);
      showToast('已设为默认银行卡');
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '设置失败，请稍后重试';
      showToast(msg);
    }
  };

  /**
   * ⚠️ **后端接入** —— 添加 USDT 地址（`POST /account/usdt-addresses`）。
   *
   * ⚠️ 后端只认 `net` / `addr` / `remark`；`net` 枚举限 `TRC20` / `ERC20`；
   *    重复地址返 `40001 该地址已添加`。
   */
  const submitAddr = async () => {
    if (!addrValid) return;
    setSubmitting(true);
    try {
      const r = await api.account.addUsdtAddress(net, addr.trim(), remark.trim() || undefined);
      const created = r?.addr;
      if (created) {
        setRemoteAddrs((prev) => [...prev.filter((a) => a.id !== created.id), created]);
      } else {
        addUsdtAddr({
          net,
          addr: addr.trim(),
          remark: remark.trim() || undefined,
          isDefault: !addrList.some((a) => a.net === net),
        });
      }
      setRemark('');
      setAddr('');
      showToast('地址添加成功');
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '添加失败，请稍后重试';
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * ⚠️ **后端接入** —— 删除 USDT 地址（`DELETE /account/usdt-addresses/{id}`）。
   */
  const doRemoveAddr = async (id: string) => {
    try {
      await api.account.deleteUsdtAddress(id);
      setRemoteAddrs((prev) => prev.filter((a) => a.id !== id));
      removeUsdtAddr(id);
      showToast('已删除');
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '删除失败，请稍后重试';
      showToast(msg);
    }
  };

  /**
   * ⚠️ **后端接入** —— 设为默认 USDT 地址（`PUT /account/usdt-addresses/{id}/default`）。
   */
  const doSetDefaultAddr = async (id: string) => {
    try {
      await api.account.setDefaultUsdtAddress(id);
      setRemoteAddrs((prev) => prev.map((a) => ({ ...a, isDefault: a.id === id })));
      setDefaultUsdtAddr(id);
      showToast('已设为默认地址');
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '设置失败，请稍后重试';
      showToast(msg);
    }
  };

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="账户中心" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        /**
         * ⚠️⚠️ **2026-11-19** —— 下拉刷新（**APK 修复**）。
         *
         * 之前本页**没有** `RefreshControl` ⇒ 银行卡 / USDT 地址只能杀进程重开才更新。
         * ⚠️ 且**不能**同时开 `removeClippedSubviews`（安卓会裁掉刷新指示器）。
         */
        refreshControl={
          <RefreshControl
            refreshing={pullRefreshing}
            onRefresh={handlePullRefresh}
            tintColor={colors.t3}
            colors={[colors.ac]}
            progressBackgroundColor={colors.card}
          />
        }
      >
        <SegRow options={TABS} value={tab} onChange={setTab} />

        {tab === 'cards' ? (
          <>
            {cardList.length === 0 ? (
              <View style={st.empty}>
                {/**
                 * 原型 `.empty{ color:#999 }`（`20261102.html` L107 / L496）。
                 * ⚠️ 暗夜主题 L444 把 `.empty` 也纳入 `color:var(--t1)` 覆盖：
                 *   `#app[data-theme=dark] :is(…,.empty,…){ background-color:var(--card)!important; color:var(--t1) }`
                 * ⇒ 暗色下空状态文字必须用 `--t1`（`#E6EEFA`），否则 `#999` 几乎不可见。
                 */}
                <Text
                  style={{
                    color: colors.isDark ? colors.t1 : '#999999',
                    fontSize: 13.5 * fontScale,
                    textAlign: 'center',
                  }}
                >
                  暂无银行卡
                </Text>
              </View>
            ) : (
              cardList.map((c, i) => {
                const [g1, g2] = CARD_GRADIENTS[i % CARD_GRADIENTS.length];
                return (
                  <View key={c.id} style={st.bcardWrap}>
                    <LinearGradient
                      colors={[g1, g2]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={[st.bcard, { boxShadow: glowShadowCss('#000000', 10, 22) }]}
                    >
                      {/* 原型 `.bcard:after` —— 右上角半透明圆形装饰 */}
                      <View style={st.bcardBlob} />
                      <View style={st.bcTop}>
                        <Text style={st.bcBank}>{c.bank}</Text>
                        {c.isDefault ? <Text style={st.bcDef}>默认</Text> : null}
                      </View>
                      <Text style={st.bcBranch}>{c.branch || '—'}</Text>
                      <Text style={st.bcNo}>{maskCard(c.cardNo)}</Text>
                      <View style={st.bcFoot}>
                        <Text style={st.bcHolder}>{c.holder || '持卡人'}</Text>
                        <View style={st.bcOps}>
                          {!c.isDefault && (
                            <Text
                              style={st.bcOp}
                              onPress={() => {
                                doSetDefaultCard(c.id);
                              }}
                            >
                              设为默认
                            </Text>
                          )}
                          <Text
                            style={st.bcOp}
                            onPress={() => {
                              doRemoveCard(c.id);
                            }}
                          >
                            删除
                          </Text>
                        </View>
                      </View>
                    </LinearGradient>
                  </View>
                );
              })
            )}

            {/* `.fcard.fp` —— 添加银行卡 */}
            <FCard padded>
              <FieldLabel>添加银行卡</FieldLabel>
              <View style={[st.form, { backgroundColor: colors.card }]}>
                <Field label="持卡人">
                  <TextInput
                    value={holder}
                    onChangeText={setHolder}
                    placeholder="须与实名一致"
                    placeholderTextColor={colors.t3}
                    style={[st.input, { color: colors.t1, fontSize: 16 * fontScale }]}
                  />
                </Field>
                <Field label="开户银行">
                  <TextInput
                    value={bank}
                    onChangeText={setBank}
                    placeholder="如：中国银行"
                    placeholderTextColor={colors.t3}
                    style={[st.input, { color: colors.t1, fontSize: 16 * fontScale }]}
                  />
                </Field>
                <Field label="开户支行">
                  <TextInput
                    value={branch}
                    onChangeText={setBranch}
                    placeholder="如：北京朝阳支行"
                    placeholderTextColor={colors.t3}
                    style={[st.input, { color: colors.t1, fontSize: 16 * fontScale }]}
                  />
                </Field>
                <Field label="银行卡号">
                  <TextInput
                    value={cardNo}
                    onChangeText={(t) => setCardNo(formatCard(t))}
                    placeholder="请输入银行卡号"
                    placeholderTextColor={colors.t3}
                    keyboardType="number-pad"
                    maxLength={27}
                    style={[st.input, { color: colors.t1, fontSize: 16 * fontScale }]}
                  />
                </Field>
              </View>

              <GradientButton
                label={submitting ? '添加中…' : '添加银行卡'}
                disabled={!cardValid || submitting}
                onPress={submitCard}
              />
            </FCard>

            <View style={[st.fnote, { backgroundColor: colors.tint }]}>
              <Text style={{ color: colors.ink, fontSize: 11.5 * fontScale, lineHeight: 17.25 }}>
                仅支持本人名下银行卡，默认卡将用于资金提取到账
              </Text>
            </View>
          </>
        ) : (
          <>
            {addrList.length === 0 ? (
              <View style={st.empty}>
                {/* 同上：暗夜主题下 `.empty` 文字取 `--t1`（原型 L444） */}
                <Text
                  style={{
                    color: colors.isDark ? colors.t1 : '#999999',
                    fontSize: 13.5 * fontScale,
                    textAlign: 'center',
                  }}
                >
                  暂无提现地址
                </Text>
              </View>
            ) : (
              <View style={[st.addrCard, { backgroundColor: colors.card }]}>
                {addrList.map((a) => (
                  /**
                   * ⚠️ 描边色跟随主题：原型 L729
                   *   `#app[data-theme=dark] :is(.tbl .tr,.frow,.msg,.faq .q2){ border-color:var(--line) }`
                   *   → 暗夜主题下 `.frow` 上边框为 `--line`（`#1B2740`）；
                   *     浅色主题为 `rgba(120,135,165,.1)`（原型 L660）。
                   */
                  <View
                    key={a.id}
                    style={[
                      st.addrRow,
                      { borderTopColor: colors.isDark ? colors.line : 'rgba(120,135,165,0.1)' },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <View style={st.addrTitleRow}>
                        {/* `.frow .nm b` 文字色跟随 `--t1`（原型 L444 `.fcard{ color:var(--t1) }`） */}
                        <Text style={[st.addrTitle, { color: colors.t1 }]}>
                          {a.remark || `${a.net} 地址`}
                        </Text>
                        <Text
                          style={[
                            st.addrNet,
                            { backgroundColor: a.net === 'TRC20' ? up : down },
                          ]}
                        >
                          {a.net}
                        </Text>
                        {a.isDefault && (
                          <Text style={[st.addrNet, { backgroundColor: colors.ac }]}>默认</Text>
                        )}
                      </View>
                      <Text style={st.addrText}>{a.addr}</Text>
                      <View style={st.addrOps}>
                        <MiniButton
                          label="复制"
                          onPress={() => {
                            showToast('地址已复制');
                          }}
                        />
                        {!a.isDefault && (
                          <MiniButton
                            label="设为默认"
                            onPress={() => {
                              doSetDefaultAddr(a.id);
                            }}
                          />
                        )}
                        <MiniButton
                          label="删除"
                          off
                          onPress={() => {
                            doRemoveAddr(a.id);
                          }}
                        />
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* `.fcard.fp` —— 添加 USDT 地址 */}
            <FCard padded>
              <FieldLabel>添加 USDT 地址</FieldLabel>
              <ChipGroup
                options={[
                  { label: 'TRC20', value: 'TRC20' },
                  { label: 'ERC20', value: 'ERC20' },
                ]}
                value={net}
                onChange={(v) => setNet(v as 'TRC20' | 'ERC20')}
              />
              <View style={[st.form, st.formOffset, { backgroundColor: colors.card }]}>
                <Field label="备注名">
                  <TextInput
                    value={remark}
                    onChangeText={setRemark}
                    placeholder="如：我的钱包"
                    placeholderTextColor={colors.t3}
                    maxLength={12}
                    style={[st.input, { color: colors.t1, fontSize: 16 * fontScale }]}
                  />
                </Field>
                <Field label="地址">
                  <TextInput
                    value={addr}
                    onChangeText={setAddr}
                    placeholder="请输入或粘贴 USDT 地址"
                    placeholderTextColor={colors.t3}
                    autoCapitalize="none"
                    style={[
                      st.input,
                      {
                        color: addr && !addrValid ? '#E5484D' : colors.t1,
                        fontSize: 13 * fontScale,
                      },
                    ]}
                  />
                </Field>
              </View>

              <GradientButton
                label={submitting ? '添加中…' : '添加地址'}
                disabled={!addrValid || submitting}
                onPress={submitAddr}
              />
            </FCard>

            <View style={[st.fnote, { backgroundColor: colors.tint }]}>
              <Text style={{ color: colors.ink, fontSize: 11.5 * fontScale, lineHeight: 17.25 }}>
                请仔细核对地址与网络，转错网络或地址将无法找回
              </Text>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

/**
 * 表单行 —— 原型 `.form label`
 * ```
 * .form label{ display:flex; align-items:center; padding:0 16px; height:56px;
 *              border-bottom:1px solid var(--line); font-size:16px }
 * .form label span{ width:96px; color:#333 }
 * ```
 */
function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <View style={[st.field, { borderBottomColor: colors.line }]}>
      {/**
       * 原型 `.form label span{ width:96px; color:#333 }`；
       * 暗夜主题 L446 覆盖为 `#C9D6EA`（否则暗色下标签仍是深灰，几乎不可见）。
       */}
      <Text
        style={[
          st.fieldLabel,
          { color: colors.isDark ? '#C9D6EA' : '#333333', fontSize: 16 * fontScale },
        ]}
      >
        {label}
      </Text>
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },

  /**
   * 原型 `.empty{ text-align:center; padding:44px 0 60px; color:#999; font-size:13.5px }`
   * （`样式/components.css` L489，覆盖 L100 的 `padding:60px 0 80px`）
   */
  empty: { paddingTop: 44, paddingBottom: 60, alignItems: 'center' },

  /* ---- `.fcard.fp` ---- */
  fcard: {
    marginHorizontal: 12,
    marginTop: 10,
    borderRadius: 14,
    padding: 14,
  },
  /**
   * 原型 `.form{ background:#fff; margin-top:8px }`
   * 银行卡 tab 的 `.form` 被内联改写为 `margin:0`（背景仍是 `#fff`）。
   *
   * ⚠️ 必须显式给底色 —— 原型 `.form` 自带 `background:#fff`，
   *    审计会把「有背景色的元素」当作视觉盒 → RN 侧缺这一层会被判为盒数差。
   * ⚠️ **暗夜主题**下原型 L444 有：
   *    `#app[data-theme=dark] :is(…,.form,…){ background-color:var(--card)!important }`
   *    ⇒ 暗色下表单底色必须是 `--card`（不能是纯白），
   *      否则「添加银行卡」「USDT」表单在暗色下是一块白底（用户需求 25）。
   *
   * ⇒ 这里**不写死白色**，真实底色由调用处的 `{ backgroundColor: colors.card }` 注入
   *    （= 原型的 `var(--card)`：浅色主题即 `#FFFFFF`，暗夜主题即 `#0F1729`）。
   */
  form: { backgroundColor: 'transparent' },
  /** USDT tab 的 `.form` 内联 `margin:8px 0 0` */
  formOffset: { marginTop: 8 },

  /** 原型 `.form label{ display:flex; align-items:center; padding:0 16px; height:56px; border-bottom:1px solid var(--line) }` */
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 56,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  /** 原型 `.form label span{ width:96px; color:#333 }` —— 浅色下固定 #333；暗夜主题覆盖为 #C9D6EA（原型 L446） */
  fieldLabel: { width: 96, color: '#333333' },
  /**
   * 原型 `.form label input{ flex:1; font-size:16px; border:0; outline:0; background:none }`
   * （`20261102.html` L309；全局 `input{ font:inherit;border:0;outline:0;background:none }` L15）
   *
   * ⚠️ **用户需求 6**：点击输入框出现**矩形黄色聚焦框**。
   *    原型的 `outline:0` 明确**没有**任何 outline，RNW 的 `<input>` 聚焦时
   *    Chrome 会画默认的黄色 focus 环。
   *    ⇒ 这里显式关掉：`outlineWidth: 0` + `outlineStyle: 'none'`。
   *    （全局兜底在 `src/theme/ThemeContext.tsx` 的 `useGlobalNoOutline()`，
   *      但此处再加一层，保证本文件不依赖全局注入时机。）
   *
   * ⚠️ **用户需求 25**：输入框**背景**必须是**透明**（`background:none`），
   *    真正的底色由外层 `.form` 提供（= `var(--card)`，暗夜主题即 `#0F1729`），
   *    绝不能写死白色。
   */
  input: {
    flex: 1,
    padding: 0,
    margin: 0,
    backgroundColor: 'transparent',
    borderWidth: 0,
    ...NO_OUTLINE,
  },

  /** 原型 `.fnote{ margin:10px 12px 0; padding:8px 12px; border-radius:10px; background:var(--tint) }` */
  fnote: {
    marginHorizontal: 12,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },

  /* ---- `.bcard` ---- */
  bcardWrap: { marginHorizontal: 12, marginTop: 10 },
  bcard: {
    borderRadius: 16,
    paddingHorizontal: 18,
    paddingVertical: 16,
    overflow: 'hidden',
    /**
     * ⚠️ **不要**用 legacy `shadow*` / `elevation` ——
     *    Android 上 `elevation` 会渲染成系统黑色阴影（用户实测反馈）。
     *    阴影由调用方注入 `boxShadow`。
     */
  },
  /** 原型 `.bcard:after{ right:-40px; top:-50px; width:160px; height:160px; border-radius:50%; background:rgba(255,255,255,.1) }` */
  bcardBlob: {
    position: 'absolute',
    right: -40,
    top: -50,
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  /** 原型 `.bc-t{ display:flex; align-items:center; gap:8px }` */
  bcTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  /** 原型 `.bc-t b{ font-size:16px }` */
  bcBank: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  /** 原型 `.bc-t em{ font-size:10px; padding:1px 7px; border-radius:8px; background:rgba(255,255,255,.25) }` */
  bcDef: {
    color: '#FFFFFF',
    fontSize: 10,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.25)',
    overflow: 'hidden',
  },
  /** 原型 `.bcard small{ font-size:11.5px; opacity:.8 }` */
  bcBranch: { color: 'rgba(255,255,255,0.8)', fontSize: 11.5, marginTop: 4 },
  /** 原型 `.bc-no{ font-size:19px; letter-spacing:2px; margin:16px 0 10px; font-weight:600 }` */
  bcNo: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '600',
    letterSpacing: 2,
    marginTop: 16,
    marginBottom: 10,
    fontVariant: ['tabular-nums'],
  },
  /** 原型 `.bc-f{ display:flex; justify-content:space-between; align-items:center; font-size:12px; opacity:.95 }` */
  bcFoot: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bcHolder: { color: 'rgba(255,255,255,0.95)', fontSize: 12 },
  /** 原型 `.bc-op{ display:flex; gap:12px }` */
  bcOps: { flexDirection: 'row', gap: 12 },
  /** 原型 `.bc-op i{ padding:2px 10px; border-radius:10px; background:rgba(255,255,255,.18) }` */
  bcOp: {
    color: '#FFFFFF',
    fontSize: 12,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.18)',
    overflow: 'hidden',
  },

  /* ---- USDT 地址列表 ---- */
  /**
   * 原型 `.fcard{ margin:10px 12px 0; background:#fff; border-radius:14px; overflow:hidden }`
   * ⚠️ 暗夜主题 L444：`.fcard{ background:var(--card)!important; color:var(--t1) }`
   * ⇒ 底色由调用处 `{ backgroundColor: colors.card }` 注入，此处不写死白色。
   */
  addrCard: {
    marginHorizontal: 12,
    marginTop: 10,
    borderRadius: 14,
    backgroundColor: 'transparent',
    overflow: 'hidden',
  },
  /**
   * 原型 `.frow{ display:flex; align-items:center; gap:10px; padding:12px 14px; border-top:1px solid rgba(120,135,165,.1) }`
   * ⚠️ 暗夜主题 L729：`.frow{ border-color:var(--line) }`（`#1B2740`）
   *    → 描边色由调用处注入 `colors.line`。
   */
  addrRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: 'transparent',
  },
  addrTitleRow: { flexDirection: 'row', alignItems: 'center' },
  /**
   * 原型 `.frow .nm b{ font-size:14px; font-weight:500 }`
   * ⚠️ 暗夜主题 L444：`.fcard{ color:var(--t1) }` → 标题字色取 `--t1`（`#E6EEFA`），
   *    浅色主题为 `#222222`（= `--t1`）。
   */
  addrTitle: { fontSize: 14, fontWeight: '500' },
  /** 原型 `.sd{ font-size:10px; padding:1px 4px; border-radius:3px; margin-right:6px; color:#fff!important }` */
  addrNet: {
    color: '#FFFFFF',
    fontSize: 10,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 3,
    marginRight: 6,
    overflow: 'hidden',
  },
  /**
   * 原型 `<small class="num" style="word-break:break-all;display:block;margin-top:4px">`
   * ⚠️ 原型 `.frow .nm small{ font-size:11px; color:#98A1B2 }`（L662）——
   *    这是**弱化辅助色**，与 `--t2`/`--t3` 都不同，暗色主题下**不覆盖**
   *    （原型 L444 的覆盖清单里没有 `.frow .nm small`），
   *    故两种主题都用 `#98A1B2`。
   */
  addrText: {
    color: '#98A1B2',
    fontSize: 11,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.2,
  },
  /** 原型 `<div style="display:flex;gap:8px;margin-top:8px">` */
  addrOps: { flexDirection: 'row', gap: 8, marginTop: 8 },
});
