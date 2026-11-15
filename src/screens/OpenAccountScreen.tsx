/**
 * 开户四步流程 —— 对应原型 `组件/开户/31~34` 与**最新原型 `20261102.html`**
 *
 * 1. 实名认证：开户市场 → （美股额外选证件类型）→ 真实姓名 → 证件号码 → 证件正反面
 *    ⚠️ 用户需求 9：证件随**开户市场**变化（A股=身份证 / 港股=港澳通行证 / 美股=护照|海外身份证）
 *    ⚠️ 用户需求 10：**人脸识别已删除**
 * 2. 银行卡绑定：持卡人（自动带出不可改）、开户银行、开户支行、银行卡号
 * 3. 风险测评：3 题，按钮式三列选项 + 资金密码
 * 4. 完成：显示账户号、证件类型与「银行 · 支行 尾号」，3 秒后自动进入资产页
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { NavBar } from '../components/ui';
import { Note, SelectField } from '../components/forms';
import { AccentGradient } from '../components/hero';
import { ScalePressable } from '../components/press';
import { UploadBox } from '../components/uploadBox';
import { useToast } from '../components/toast';
import { chooseImageSource } from '../utils/imagePicker';
import { useAppStore, OPEN_STEPS } from '../store/useAppStore';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * 开户类型选项
 *
 * ⚠️ 用户需求（本轮）：**删除「综合账户」**，只能开 A股 / 港股 / 美股，
 *    且**开户即默认可进行对应市场交易**。
 *
 * ⚠️ 用户需求 9：实名认证按**所开通的市场**选择对应证件：
 *   - A 股账户 → 居民身份证
 *   - 港股账户 → 港澳居民来往内地通行证（港澳通行证）
 *   - 美股账户 → 护照 或 海外身份证
 *
 * 原型依据（`20261102.html` L1923-1925 `oaDocConfig(type)`）：
 * ```js
 * if(type==='A股账户')return {name:'居民身份证',number:'身份证号码',
 *   placeholder:'请输入18位身份证号码',hint:'A股账户仅接受中国居民身份证',
 *   pattern:/^\d{17}[\dXx]$/,error:'请输入有效的18位身份证号码',sides:['人像面','国徽面']};
 * if(type==='港股账户')return {name:'港澳居民来往内地通行证（港澳通行证）',number:'证件号码',
 *   placeholder:'请输入港澳通行证号码',hint:'港股账户需使用本人有效港澳通行证',
 *   pattern:/^[A-Za-z0-9]{8,20}$/,error:'请输入有效的港澳通行证号码（8–20位字母或数字）',
 *   sides:['证件人像面','证件信息面']};
 * return {name:oaData.usDocType||'护照',number:'证件号码',
 *   placeholder:'请输入护照或海外身份证号码',hint:'美股账户需使用本人有效护照或海外身份证',
 *   pattern:/^[A-Za-z0-9-]{5,30}$/,error:'请输入有效证件号码（5–30位字母、数字或连字符）',
 *   sides:['证件人像面','证件信息面']};
 * ```
 */
const ACCOUNT_TYPES: { label: string; value: 'cn' | 'hk' | 'us' }[] = [
  { label: 'A股账户', value: 'cn' },
  { label: '港股账户', value: 'hk' },
  { label: '美股账户', value: 'us' },
];

/** 美股账户可选证件类型（用户需求 9） */
const US_DOC_TYPES = ['护照', '海外身份证'] as const;
type UsDocType = (typeof US_DOC_TYPES)[number];

/** 证件配置（按开户类型 / 证件类型） */
interface DocConfig {
  /** 证件名称 */
  name: string;
  /** 号码字段的标签 */
  number: string;
  /** 输入框占位符 */
  placeholder: string;
  /** 提示文案 */
  hint: string;
  /** 校验正则 */
  pattern: RegExp;
  /** 校验失败文案 */
  error: string;
  /** 上传的两面名称 */
  sides: [string, string];
}

/**
 * 按开户类型取证件配置 —— 用户需求 9。
 *
 * ⚠️ 「综合账户」已删除（用户需求：本轮），
 *    默认按 **A 股（居民身份证）** 处理（与原型 `type||'A股账户'` 一致）。
 */
function docConfig(type: string, usDocType: UsDocType = '护照'): DocConfig {
  if (type === '港股账户') {
    return {
      name: '港澳居民来往内地通行证（港澳通行证）',
      number: '证件号码',
      placeholder: '请输入港澳通行证号码',
      hint: '港股账户需使用本人有效港澳通行证',
      pattern: /^[A-Za-z0-9]{8,20}$/,
      error: '请输入有效的港澳通行证号码（8–20位字母或数字）',
      sides: ['证件人像面', '证件信息面'],
    };
  }
  if (type === '美股账户') {
    return {
      name: usDocType,
      number: '证件号码',
      placeholder: '请输入护照或海外身份证号码',
      hint: '美股账户需使用本人有效护照或海外身份证',
      pattern: /^[A-Za-z0-9-]{5,30}$/,
      error: '请输入有效证件号码（5–30位字母、数字或连字符）',
      sides: ['证件人像面', '证件信息面'],
    };
  }
  return {
    name: '居民身份证',
    number: '身份证号码',
    placeholder: '请输入18位身份证号码',
    hint: 'A股账户仅接受中国居民身份证',
    pattern: /^\d{17}[\dXx]$/,
    error: '请输入有效的18位身份证号码',
    sides: ['人像面', '国徽面'],
  };
}

/** 风险测评题目 */
const RISK_QUESTIONS: { q: string; options: string[] }[] = [
  { q: '1. 您的投资经验', options: ['无经验', '1-3年', '3年以上'] },
  { q: '2. 可承受的最大亏损', options: ['5%以内', '5%-20%', '20%以上'] },
  { q: '3. 投资目标', options: ['保值', '稳健增长', '高收益'] },
];

/**
 * ⚠️ 身份证号校验（18 位，末位可为 X）—— 已由 `docConfig()` 按开户类型接管：
 *   A 股 → `^\d{17}[\dXx]$`；港股 → `^[A-Za-z0-9]{8,20}$`；美股 → `^[A-Za-z0-9-]{5,30}$`。
 * 故此处不再单独保留该函数。
 */

/** 银行卡号校验（12-23 位数字） */
function isValidCard(no: string): boolean {
  const n = no.replace(/\s/g, '');
  return /^\d{12,23}$/.test(n);
}

/** 卡号格式化：每 4 位一空格 */
function formatCard(no: string): string {
  return no
    .replace(/\D/g, '')
    .replace(/(\d{4})(?=\d)/g, '$1 ')
    .slice(0, 27);
}

export function OpenAccountScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, down } = useTheme();
  const route = useRoute<RouteProp<RootStackParamList, 'OpenAccount'>>();
  const { showToast } = useToast();

  const account = useAppStore((s) => s.account);
  const setAccount = useAppStore((s) => s.setAccount);
  const completeOpenAccount = useAppStore((s) => s.completeOpenAccount);

  /**
   * ⚠️ 用户需求（本轮）：**开户只能开一次**
   * —— 已开户的用户再次进入开户流程 ⇒ 提示并退回。
   *
   * ⚠️ 只在**进入时**判断一次（用 ref 记录），
   *    否则步骤 3 提交（`opened` 变 true）会把自己踢出完成页。
   */
  const checkedOpened = useRef(false);
  useEffect(() => {
    if (checkedOpened.current) return;
    checkedOpened.current = true;
    if (!account.opened) return;
    showToast('您已完成开户，如需开通其他市场请前往「交易权限」申请');
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('Tabs');
  }, [account.opened, navigation, showToast]);

  /**
   * 当前步骤：0-3
   *
   * ⚠️ 用户需求 4：支持从「我的」页的「开户进度」**直接跳到指定步骤**
   *   （如已完成实名认证 → 直接进入「银行卡绑定」）。
   */
  const [step, setStep] = useState(() => {
    const target = route.params?.step;
    if (typeof target === 'number') return Math.min(Math.max(target, 0), 3);
    return Math.min(account.openStep ?? 0, 3);
  });

  /**
   * ⚠️ **2026-11-14** —— 实名认证**审核中**标志。
   *
   * 后端 `POST /account/identity` 在审核中会返
   *   `40302 实名认证资料审核中，请勿重复提交`。
   *
   * ⇒ 审核中时**只展示状态，不提供提交入口**（避免用户反复提交被后端拒绝）。
   */
  const identityPending =
    account.auditStatus === 'pending' ||
    (!!account.identitySubmitted && account.auditStatus !== 'rejected' && account.auditStatus !== 'approved');

  /* ---------------- 步骤 1：实名认证 ---------------- */
  /**
   * ⚠️ 用户需求 7：**不再默认填写「张三」** —— 真实姓名必须由用户自己输入。
   * （默认值改为空串，`step1Valid` 会因 `realName.trim().length >= 2` 不满足而拦住提交）
   */
  const [realName, setRealName] = useState(account.realName ?? '');
  const [idCard, setIdCard] = useState(account.idCard ?? '');
  const [accountType, setAccountType] = useState<'cn' | 'hk' | 'us'>(
    /**
     * ⚠️ **2026-11-14** —— 后端默认 `accountType` 是 **`'comprehensive'`**
     *   （`AccountOpen::of()` 建记录时写死），而「开户市场」下拉只有
     *   `cn` / `hk` / `us` 三个选项 ⇒ 直接透传会显示成 `comprehensive`。
     *
     * ⇒ 归一化：只有 `hk` / `us` 保留，其余回落 `cn`。
     */
    account.accountType === 'hk' || account.accountType === 'us' ? account.accountType : 'cn',
  );
  const [idFront, setIdFront] = useState(account.idFront ?? false);
  const [idBack, setIdBack] = useState(account.idBack ?? false);
  /**
   * 已选证件照的本地 uri（仅用于预览，不持久化）
   * —— 已接入**真实相机 / 相册**（`expo-image-picker`）。
   */
  const [idFrontUri, setIdFrontUri] = useState<string | null>(null);
  const [idBackUri, setIdBackUri] = useState<string | null>(null);
  /**
   * ⚠️ 用户需求 10：**人脸识别功能先删除**
   * —— 开户时不再需要人脸识别，`facePassed` 不再参与校验。
   */
  const [usDocType, setUsDocType] = useState<UsDocType>('护照');

  /* ---------------- 步骤 2：银行卡绑定 ---------------- */
  const [bankName, setBankName] = useState(account.bankName ?? '');
  const [bankBranch, setBankBranch] = useState(account.bankBranch ?? '');
  const [bankCard, setBankCard] = useState(account.bankCard ?? '');

  /* ---------------- 步骤 3：风险测评 ---------------- */
  const [riskAnswers, setRiskAnswers] = useState<(string | null)[]>(
    account.riskAnswers ?? [null, null, null],
  );

  /**
   * ⚠️ 用户需求 1：开户流程需要设置**资金密码**
   * —— 提现时需要输入；设置页可修改。
   *
   * ⚠️ **2026-11-14 P0 安全修复** —— 本地**不再保存**资金密码
   *   （原 `account.fundPassword` 是明文落盘）⇒ 这里一律从空开始。
   */
  const [fundPassword, setFundPassword] = useState('');
  const [fundPassword2, setFundPassword2] = useState('');
  /** 资金密码规则：6 位纯数字（与银行/券商资金密码一致） */
  const fundPwValid = /^\d{6}$/.test(fundPassword);
  const fundPwMatch = fundPassword === fundPassword2 && fundPassword2.length > 0;

  /* ---------------- 步骤 4：完成 ---------------- */
  /** 倒计时结束时刻（进入步骤 4 时启动） */
  const [countdown, setCountdown] = useState(3);

  /**
   * ⚠️ 用户需求 9：证件配置随开户类型 / 美股证件类型变化
   * —— 标签、占位符、校验正则、提示文案全部跟着变。
   */
  const cfg = useMemo(
    () => docConfig(ACCOUNT_TYPES.find((t) => t.value === accountType)?.label ?? 'A股账户', usDocType),
    [accountType, usDocType],
  );
  /** 是否美股账户（需要额外的「证件类型」下拉） */
  const isUsAccount =
    (ACCOUNT_TYPES.find((t) => t.value === accountType)?.label ?? '') === '美股账户';

  const step1Valid =
    realName.trim().length >= 2 &&
    cfg.pattern.test(idCard.trim()) &&
    idFront &&
    idBack;
  const step2Valid =
    bankName.trim().length >= 2 &&
    bankBranch.trim().length >= 2 &&
    isValidCard(bankCard);
  const step3Valid = riskAnswers.every((a) => a !== null) && fundPwValid && fundPwMatch;

  /** 账户号（演示）：根据身份证生成稳定尾号 */
  const accountNo = useMemo(() => {
    const seed = (idCard || '110101199001011234').slice(-8);
    return `88${seed}`;
  }, [idCard]);

  /** 银行卡尾号 */
  const cardTail = useMemo(() => {
    const n = bankCard.replace(/\s/g, '');
    return n.slice(-4) || '----';
  }, [bankCard]);

  /**
   * 步骤 4：3 秒倒计时后自动进入**交易大厅**（原型 `oaFinish()` → `openFeat('交易大厅')`）
   *
   * ⚠️ **2026-11-14 修复「从交易大厅返回完成页会跳一下交易大厅」**
   *
   * 原实现用 `useEffect` + `setTimeout`：
   *   `navigate('TradingHall')` 是**前进**（push）⇒ 开户完成页**仍挂载**在栈里
   *   ⇒ 定时器不会触发 cleanup ⇒ 用户从交易大厅点返回回到完成页时，
   *   **旧定时器再次触发** ⇒ 又被推一次交易大厅（表现为「跳一下」）。
   *
   * 修复（两处）：
   *   ① 改用 `useFocusEffect` —— 页面**失焦**（跳去交易大厅）时立即清理定时器；
   *   ② `jumpedRef` 一次性守卫 —— 自动跳转只允许发生一次，
   *      返回后倒计时文字不再触发跳转（用户可手动点「立即进入交易大厅」）。
   */
  const jumpedRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (step !== 3) return undefined;
      /** 已经自动跳转过一次 ⇒ 不再重复（用户手动点按钮仍可用） */
      if (jumpedRef.current) return undefined;

      /** 聚焦 ⇒ 重新开始 3 秒倒计时（原型 `renderOA()` 每次都重置 `n=3`） */
      setCountdown(3);

      const timer = setInterval(() => {
        setCountdown((c) => {
          if (c <= 1) {
            clearInterval(timer);
            return 0;
          }
          return c - 1;
        });
      }, 1000);
      const jump = setTimeout(() => {
        jumpedRef.current = true;
        navigation.navigate('TradingHall');
      }, 3000);
      return () => {
        clearInterval(timer);
        clearTimeout(jump);
        /**
         * 失焦（跳去交易大厅 / 用户手动返回）⇒ 倒计时文案不再挂着，
         * 避免回到本页还显示「2 秒后自动进入交易大厅」却永远不会跳。
         */
        setCountdown(0);
      };
    }, [step, navigation]),
  );

  /**
   * ⚠️ **后端接入** —— 提交中（防重复提交）
   */
  const [submitting, setSubmitting] = useState(false);

  /**
   * ⚠️ **后端接入** —— 保存当前步骤并前进。
   *
   * 三步分别对应后端接口：
   * - 步骤 0 实名 → `POST /files/upload`（证件正反面）+ `POST /account/identity`
   * - 步骤 1 绑卡 → `POST /account/bank-cards`
   * - 步骤 2 测评 → `POST /account/risk-assessment` + `PUT /account/fund-password`
   *
   * ⚠️ **离线兜底**：后端不可用（未登录 / 网络失败）时，仍走本地状态推进，
   *    保证演示流程不被阻塞 —— 但会提示用户「已保存到本地」。
   */
  const goNext = async () => {
    if (submitting) return;

    /* ---------------- 步骤 0：实名认证 ---------------- */
    if (step === 0) {
      setSubmitting(true);
      try {
        if (!isAuditMode()) {
          /* 1) 上传证件正反面 → fileId */
          const [front, back] = await Promise.all([
            idFrontUri
              ? api.files.uploadFile(idFrontUri, 'idFront')
              : Promise.resolve(null),
            idBackUri
              ? api.files.uploadFile(idBackUri, 'idBack')
              : Promise.resolve(null),
          ]);
          /* 2) 提交实名认证 */
          await api.account.submitIdentity({
            accountType,
            realName: realName.trim(),
            idCard: idCard.trim(),
            idFrontImageId: front?.fileId ?? '',
            idBackImageId: back?.fileId ?? '',
            ...(isUsAccount ? { docType: usDocType } : {}),
          });
        }
        setAccount({
          openStep: 1,
          realName: realName.trim(),
          idCard: idCard.trim(),
          accountType,
          idFront,
          idBack,
          /** ⚠️ 用户需求 10：人脸识别已删除 —— 不再写入 `facePassed` */
        });
        setStep(1);
      } catch (e) {
        const msg = e instanceof api.ApiError ? e.message : '提交失败，请稍后重试';
        showToast(msg);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    /* ---------------- 步骤 1：银行卡绑定 ---------------- */
    if (step === 1) {
      setSubmitting(true);
      try {
        const no = bankCard.replace(/\s/g, '');
        if (!isAuditMode()) {
          /* ⚠️ 后端实测：`branch` 可省略，`holder`/`bank`/`cardNo` 必填 */
          await api.account.addBankCard({
            holder: realName.trim() || '本人',
            bank: bankName.trim(),
            branch: bankBranch.trim(),
            cardNo: formatCard(no),
          });
        }
        /**
         * ⚠️ 用户需求 9：绑卡完成后必须**同步写入 `account.cards`**，
         *   否则「资金提取」页读的是 `account.cards`，
         *   会一直显示「暂无银行卡 / —」。
         */
        setAccount({
          openStep: 2,
          bankName: bankName.trim(),
          bankBranch: bankBranch.trim(),
          bankCard: no,
          cards: [
            {
              id: 'C_ONBOARD',
              holder: realName.trim() || '本人',
              bank: bankName.trim(),
              branch: bankBranch.trim(),
              cardNo: formatCard(no),
              isDefault: true,
            },
          ],
        });
        setStep(2);
      } catch (e) {
        const msg = e instanceof api.ApiError ? e.message : '提交失败，请稍后重试';
        showToast(msg);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    /* ---------------- 步骤 2：风险测评 + 资金密码 ---------------- */
    if (step === 2) {
      setSubmitting(true);
      try {
        if (!isAuditMode()) {
          /* 1) 风险测评 —— ⚠️ 后端 `answers` 需为**字符串数组** */
          const answers = riskAnswers.filter((a): a is string => a !== null);
          await api.account.submitRiskAssessment(answers, fundPassword);
          /* 2) 设置资金密码（后端 `PUT /account/fund-password` 需 old + new） */
          await api.account.setFundPassword(fundPassword, fundPassword);
        }
        /**
         * ⚠️ 用户需求（本轮）：
         *   **开户只开一个市场，且开户即默认可进行该市场交易**
         *   ⇒ 用 `completeOpenAccount()` 写入，并把该市场权限置为 `'on'`。
         */
        completeOpenAccount({
          accountType,
          accountNo,
          riskAnswers,
          /** ⚠️ **2026-11-14 P0** —— 只记「已设置」标志，不落明文密码 */
          hasFundPassword: true,
        });
        setCountdown(3);
        setStep(3);
      } catch (e) {
        const msg = e instanceof api.ApiError ? e.message : '提交失败，请稍后重试';
        showToast(msg);
      } finally {
        setSubmitting(false);
      }
    }
  };

  /** 提交按钮文案 */
  const nextLabel =
    step === 0
      ? '下一步：绑定银行卡'
      : step === 1
        ? '下一步：风险测评'
        : '提交开户申请';

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="开户" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 90 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* 步骤条 —— 原型 `.steps`（含步骤间连接线 `.steps div:not(:first-child):before`） */}
        <View style={[st.steps, { backgroundColor: colors.card }]}>
          {OPEN_STEPS.map((s, i) => {
            const done = i < step;
            const active = i === step;
            return (
              <View key={s.key} style={st.stepItem}>
                {i > 0 ? (
                  <View
                    style={[
                      st.stepLine,
                      {
                        backgroundColor: done || active ? colors.ac : colors.isDark ? '#24304A' : '#EEEEEE',
                      },
                    ]}
                  />
                ) : null}
                <View
                  style={[
                    st.stepCircle,
                    {
                      backgroundColor: done || active ? colors.ac : colors.isDark ? '#18223A' : '#EEEEEE',
                    },
                  ]}
                >
                  <Text style={{ color: '#FFFFFF', fontSize: FONT_SIZE.caption * fontScale, fontWeight: '600' }}>
                    {done ? '✓' : String(i + 1)}
                  </Text>
                </View>
                <Text
                  style={{
                    color: done || active ? colors.ac : colors.t3,
                    fontSize: 13 * fontScale,
                    marginTop: 6,
                  }}
                >
                  {s.label}
                </Text>
              </View>
            );
          })}
        </View>

        {/* ---------------- 步骤 1 ---------------- */}
        {step === 0 && (
          <>
            {/* ⚠️ **2026-11-14** —— 实名**审核中** ⇒ 明确告知，禁止重复提交 */}
            {identityPending ? (
              <>
                <Note>
                  您的实名认证资料已提交，正在审核中（审核通过后即可继续绑定银行卡）。
                  审核期间请勿重复提交，如有疑问请联系客服。
                </Note>
                <View style={[st.card, { backgroundColor: colors.card }]}>
                  <FormRow label="真实姓名">
                    <Text style={{ color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }}>
                      {realName || '--'}
                    </Text>
                  </FormRow>
                  <FormRow label={cfg.number}>
                    <Text style={{ color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }}>
                      {idCard || '--'}
                    </Text>
                  </FormRow>
                  <FormRow label="审核状态">
                    <Text style={{ color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }}>
                      审核中
                    </Text>
                  </FormRow>
                </View>
              </>
            ) : (
              <>
            {/**
             * ⚠️ 用户需求 9：实名认证按**所开通的市场**选择对应证件。
             *
             * ⚠️ **2026-11-15 用户需求** —— 删除「当前页面为前端演示，
             *   提交后不会连接真实监管或券商核验系统。」这句演示痕迹。
             *   （原型 `20261102.html` L1935 有这句，但线上不该暴露。）
             */}
            <Note>
              请按所开通的市场选择对应证件。证件须为本人持有且在有效期内。
            </Note>

            <View style={[st.card, { backgroundColor: colors.card }]}>
              {/**
               * 原型 L1936：`<label><span>开户市场</span><select id="f4" onchange="oaAccountTypeChange(this.value)">`
               * —— 字段名从「开户类型」改为「**开户市场**」，切换时清空证件号与上传状态。
               */}
              <SelectField
                label="开户市场"
                value={accountType}
                options={ACCOUNT_TYPES}
                onChange={(v) => {
                  setAccountType(v);
                  // 原型 `oaAccountTypeChange`：`oaData.docNo=''; oaData.u0=oaData.u1='';`
                  setIdCard('');
                  setIdFront(false);
                  setIdBack(false);
                }}
              />

              {/**
               * 原型 L1937：美股账户额外有「证件类型」下拉（护照 / 海外身份证）
               * —— 切换时同样清空证件号与上传状态（`oaUsDocChange`）。
               */}
              {isUsAccount ? (
                <SelectField
                  label="证件类型"
                  value={usDocType}
                  options={US_DOC_TYPES.map((d) => ({ label: d, value: d }))}
                  onChange={(v) => {
                    setUsDocType(v);
                    setIdCard('');
                    setIdFront(false);
                    setIdBack(false);
                  }}
                />
              ) : null}

              {/* 原型 L1938：`<label><span>真实姓名</span><input id="f1" autocomplete="name" placeholder="按证件上的姓名填写">` */}
              <FormRow label="真实姓名">
                <TextInput
                  value={realName}
                  onChangeText={setRealName}
                  placeholder="按证件上的姓名填写"
                  placeholderTextColor={colors.t3}
                  style={[st.input, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}
                />
              </FormRow>

              {/**
               * 原型 L1939：`<label><span>${cfg.number}</span><input id="f2" placeholder="${cfg.placeholder}" maxlength="30">`
               * —— 号码字段的**标签与占位符随证件类型变化**：
               *   A 股 → 「身份证号码」；港股 / 美股 → 「证件号码」。
               */}
              <FormRow label={cfg.number}>
                <TextInput
                  value={idCard}
                  onChangeText={setIdCard}
                  placeholder={cfg.placeholder}
                  placeholderTextColor={colors.t3}
                  maxLength={30}
                  style={[
                    st.input,
                    {
                      color: cfg.pattern.test(idCard.trim()) || !idCard ? colors.t1 : '#E5484D',
                      fontSize: FONT_SIZE.bodyLg * fontScale,
                    },
                  ]}
                />
              </FormRow>
            </View>

            {/* 原型 L1940：`<div class="fnote">${cfg.hint}</div>` */}
            <Note>{cfg.hint}</Note>

            {/**
             * 证件上传 —— 原型 L1941-1942：
             *   `<div class="blk">上传${cfg.name}照片（JPG / PNG / WEBP，单张不超过10MB）</div>`
             *   `<div class="oa-upload-grid">…</div>`
             * —— 两面的名称随证件类型变化（A 股「人像面/国徽面」，港美股「证件人像面/证件信息面」）。
             */}
            <View style={[st.card, st.uploadTitleCard, { backgroundColor: colors.card }]}>
              <Text style={{ color: colors.t1, fontSize: 14 * fontScale }}>
                上传{cfg.name}照片（JPG / PNG / WEBP，单张不超过10MB）
              </Text>
            </View>

            <View style={[st.card, st.uploadCard, { backgroundColor: colors.card }]}>
              <UploadBox
                label={cfg.sides[0]}
                done={idFront}
                imageUri={idFrontUri}
                onPress={() =>
                  chooseImageSource(
                    (img) => {
                      setIdFrontUri(img.uri);
                      setIdFront(true);
                    },
                    () => showToast('未选择照片'),
                  )
                }
              />
              <UploadBox
                label={cfg.sides[1]}
                done={idBack}
                imageUri={idBackUri}
                onPress={() =>
                  chooseImageSource(
                    (img) => {
                      setIdBackUri(img.uri);
                      setIdBack(true);
                    },
                    () => showToast('未选择照片'),
                  )
                }
              />
            </View>

            {/**
             * ⚠️ 用户需求 10：**人脸识别功能已删除**
             * —— 原型里的 `<i class="mini off" id="faceBtn">◷ 开始识别</i>` 整块移除，
             *    开户流程不再需要人脸识别（`facePassed` 也不参与校验）。
             */}
              </>
            )}
          </>
        )}

        {/* ---------------- 步骤 2 ---------------- */}
        {step === 1 && (
          <>
            <Note>请绑定本人名下银行卡，用于出入金，持卡人须为 {realName}</Note>

            <View style={[st.card, { backgroundColor: colors.card }]}>
              <FormRow label="持卡人">
                <Text style={{ color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }}>{realName}</Text>
              </FormRow>

              <FormRow label="开户银行">
                <TextInput
                  value={bankName}
                  onChangeText={setBankName}
                  placeholder="请输入开户银行，如：中国银行"
                  placeholderTextColor={colors.t3}
                  maxLength={30}
                  style={[st.input, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}
                />
              </FormRow>

              <FormRow label="开户支行">
                <TextInput
                  value={bankBranch}
                  onChangeText={setBankBranch}
                  placeholder="请输入开户支行，如：北京朝阳支行"
                  placeholderTextColor={colors.t3}
                  maxLength={40}
                  style={[st.input, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}
                />
              </FormRow>

              <FormRow label="银行卡号">
                <TextInput
                  value={bankCard}
                  onChangeText={(t) => setBankCard(formatCard(t))}
                  placeholder="请输入银行卡号"
                  placeholderTextColor={colors.t3}
                  keyboardType="number-pad"
                  style={[
                    st.input,
                    {
                      color:
                        isValidCard(bankCard) || !bankCard ? colors.t1 : '#E5484D',
                      fontSize: FONT_SIZE.bodyLg * fontScale,
                      fontVariant: ['tabular-nums'], letterSpacing: 0.2,
                    },
                  ]}
                />
              </FormRow>
            </View>
          </>
        )}

        {/* ---------------- 步骤 3 ---------------- */}
        {step === 2 && (
          <View style={[st.card, { backgroundColor: colors.card, paddingVertical: 0 }]}>
            {RISK_QUESTIONS.map((q, qi) => (
              <View
                key={q.q}
                style={[
                  st.question,
                  qi > 0 && { borderTopWidth: 1, borderTopColor: 'rgba(120,135,165,0.1)' },
                ]}
              >
                {/**
                 * 原型 `components.css` L810：
                 *   `#app .q b{ font-size:15px; font-weight:600; color:var(--ink);
                 *                margin-bottom:12px; letter-spacing:.2px }`
                 */}
                <Text
                  style={{
                    color: colors.ink,
                    fontSize: 15 * fontScale,
                    fontWeight: '600',
                    letterSpacing: 0.2,
                  }}
                >
                  {q.q}
                </Text>
                <View style={st.questionOpts}>
                  {q.options.map((opt) => {
                    const active = riskAnswers[qi] === opt;
                    return (
                      <ScalePressable
                        key={opt}
                        onPress={() =>
                          setRiskAnswers((prev) => {
                            const next = [...prev];
                            next[qi] = opt;
                            return next;
                          })
                        }
                        scale={0.96}
                        duration={100}
                        style={[
                          st.questionChip,
                          {
                            /**
                             * 原型 L812：
                             *   `#app .q .chip{ min-height:40px; border-radius:10px; font-size:13.5px;
                             *     background:#fff; border:1px solid #E3E7EE; color:#2A2E37;
                             *     box-shadow:0 1px 2px rgba(16,32,72,.04) }`
                             * L813：
                             *   `#app .q .chip.on{ background:var(--tint); border-color:var(--ac);
                             *     color:var(--ac); box-shadow:0 0 0 3px color-mix(in srgb,var(--ac) 14%,transparent) }`
                             * L814（暗色）：`#app[data-theme=dark] .q .chip:not(.on){ background:#18223A; border-color:#24304A }`
                             */
                            borderColor: active
                              ? colors.ac
                              : colors.isDark
                                ? '#24304A'
                                : '#E3E7EE',
                            backgroundColor: active
                              ? colors.tint
                              : colors.isDark
                                ? '#18223A'
                                : '#FFFFFF',
                            /**
                             * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` + `elevation`
                             *    在 Android 上会渲染成系统黑色阴影（用户实测反馈）。
                             */
                            boxShadow: active
                              ? 'none'
                              : '0px 1px 2px rgba(16,32,72,0.04)',
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: active ? colors.ac : '#2A2E37',
                            fontSize: 13.5 * fontScale,
                          }}
                        >
                          {opt}
                        </Text>
                      </ScalePressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        )}

        {/* ---------------- 步骤 3 续：设置资金密码（用户需求 1） ---------------- */}
        {step === 2 && (
          <>
            <Note>
              资金密码用于资金提取等敏感操作，请妥善保管；若遗忘请联系客服重置
            </Note>

            <View style={[st.card, { backgroundColor: colors.card }]}>
              <FormRow label="资金密码">
                <TextInput
                  value={fundPassword}
                  onChangeText={(t) => setFundPassword(t.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6 位数字"
                  placeholderTextColor={colors.t3}
                  keyboardType="number-pad"
                  maxLength={6}
                  secureTextEntry
                  style={[
                    st.input,
                    {
                      color:
                        (fundPassword && !fundPwValid) || (fundPassword2 && !fundPwMatch)
                          ? '#E5484D'
                          : colors.t1,
                      fontSize: FONT_SIZE.bodyLg * fontScale,
                      fontVariant: ['tabular-nums'],
                      letterSpacing: 4,
                    },
                  ]}
                />
              </FormRow>

              <FormRow label="确认密码">
                <TextInput
                  value={fundPassword2}
                  onChangeText={(t) => setFundPassword2(t.replace(/\D/g, '').slice(0, 6))}
                  placeholder="再次输入资金密码"
                  placeholderTextColor={colors.t3}
                  keyboardType="number-pad"
                  maxLength={6}
                  secureTextEntry
                  style={[
                    st.input,
                    {
                      color:
                        fundPassword2 && !fundPwMatch ? '#E5484D' : colors.t1,
                      fontSize: FONT_SIZE.bodyLg * fontScale,
                      fontVariant: ['tabular-nums'],
                      letterSpacing: 4,
                    },
                  ]}
                />
              </FormRow>
            </View>
          </>
        )}

        {/* ---------------- 步骤 4 ---------------- */}
        {step === 3 && (
          <View style={st.successWrap}>
            {/**
             * 原型 `components.css` L329：
             *   `.success .ck{ width:80px; height:80px; border-radius:50%;
             *                   background:var(--down); margin:0 auto 20px; ... }`
             * L330：`.success h3{ font-size:22px }.success p{ color:#888; margin-top:10px; line-height:1.6 }`
             */}
            <View style={[st.successIcon, { backgroundColor: down }]}>
              <Text style={{ color: '#FFFFFF', fontSize: 40 }}>✓</Text>
            </View>
            <Text style={[st.successTitle, { color: colors.t1, fontSize: 22 * fontScale }]}>
              开户成功
            </Text>
            <Text style={[st.successDesc, { color: '#888888', fontSize: 14 * fontScale }]}>
              账户号码：{accountNo}
              {'\n'}
              {/**
               * ⚠️ 用户需求 9：完成页显示**开户市场 + 证件类型**
               * —— 原型 L1949：`${oaData.accountType||'A股账户'} · ${oaData.usDocType||oaDocConfig(...).name}`
               */}
              {ACCOUNT_TYPES.find((t) => t.value === accountType)?.label ?? 'A股账户'} · {cfg.name}
              {'\n'}
              已绑定 {bankName} · {bankBranch} 尾号 {cardTail}
            </Text>
            {/**
             * 原型：`<p style="font-size:12px" id="oaCd">3 秒后自动进入交易大厅</p>`
             * 倒计时结束直接跳转（原型无占位文案）。
             */}
            {countdown > 0 ? (
              <Text style={[st.successCd, { color: colors.t3, fontSize: 12 * fontScale }]}>
                {countdown} 秒后自动进入交易大厅
              </Text>
            ) : null}
          </View>
        )}
      </ScrollView>

      {/* 底部按钮 */}
      {step < 3 ? (
        /**
         * ⚠️ **2026-11-14** —— 实名审核中 ⇒ **不显示提交按钮**（改用提示文案），
         *   避免用户反复提交被后端 `40302` 拒绝。
         */
        identityPending && step === 0 ? (
          <View
            style={[
              st.footer,
              { backgroundColor: colors.card, borderTopColor: colors.line, paddingBottom: insets.bottom },
            ]}
          >
            <View style={[st.primaryBtn, st.primaryBtnWrap, { opacity: 0.6 }]}>
              <Text style={[st.primaryText, { color: colors.card }]}>实名认证审核中</Text>
            </View>
          </View>
        ) : (
        <View
          style={[
            st.footer,
            { backgroundColor: colors.card, borderTopColor: colors.line, paddingBottom: insets.bottom },
          ]}
        >
          {/**
           * 原型 L309：
           *   `.pbtn{ display:block; margin:24px 16px; height:44px;
           *           width:calc(100% - 32px); border-radius:24px; ... }`
           * 原型按钮背景为 `var(--acg)`（**强调色渐变**），不是纯 `var(--ac)`。
           */}
          <ScalePressable
            onPress={goNext}
            disabled={
              submitting ||
              (step === 0 ? !step1Valid : step === 1 ? !step2Valid : !step3Valid)
            }
            scale={0.97}
            duration={120}
            style={st.primaryBtnWrap}
          >
            <AccentGradient
              style={[
                st.primaryBtn,
                {
                  opacity:
                    (step === 0 ? !step1Valid : step === 1 ? !step2Valid : !step3Valid) ? 0.45 : 1,
                },
              ]}
            >
              <Text style={[st.primaryText, { color: colors.card }]}>{nextLabel}</Text>
            </AccentGradient>
          </ScalePressable>
        </View>
        )
      ) : (
        <View
          style={[
            st.footer,
            { backgroundColor: colors.card, borderTopColor: colors.line, paddingBottom: insets.bottom },
          ]}
        >
          <ScalePressable
            onPress={() => {
              /**
               * ⚠️ 手动进入交易大厅 ⇒ 同样标记「已跳转」，
               *    避免从交易大厅返回后又被自动跳转弹一次。
               */
              jumpedRef.current = true;
              navigation.navigate('TradingHall');
            }}
            scale={0.97}
            duration={120}
            style={st.primaryBtnWrap}
          >
            <AccentGradient style={st.primaryBtn}>
              {/**
               * 原型：`<button class="pbtn" onclick="oaFinish()">立即进入交易大厅</button>`
               * —— 跳转目标是**交易大厅**（`openFeat('交易大厅')`），不是资产页。
               */}
              <Text style={[st.primaryText, { color: colors.card }]}>立即进入交易大厅</Text>
            </AccentGradient>
          </ScalePressable>
        </View>
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 表单行
 * ------------------------------------------------------------------ */

function FormRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <View style={[st.formRow, { borderBottomColor: colors.line }]}>
      {/**
       * 原型 `components.css` L300-301：
       *   `.form label{ display:flex; align-items:center; padding:0 16px; height:56px;
       *                  border-bottom:1px solid var(--line); font-size:16px }`
       *   `.form label span{ width:96px; color:#333 }`
       * L439（暗色）：`#app[data-theme=dark] :is(...,.form label span,...){ color:#C9D6EA }`
       */}
      <Text
        style={{
          width: 96,
          color: colors.isDark ? '#C9D6EA' : '#333333',
          fontSize: 16 * fontScale,
        }}
      >
        {label}
      </Text>
      <View style={st.formValue}>{children}</View>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 上传框
 * ------------------------------------------------------------------ */

/**
 * ⚠️ 上传框已抽到 `src/components/uploadBox.tsx`（公共组件），
 *    资金存入页的「转账凭证」复用同一套样式。
 */

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /** 原型 L293：`.steps{ display:flex; padding:18px 16px; background:#fff }` */
  steps: { flexDirection: 'row', paddingVertical: 18, paddingHorizontal: 16 },
  stepItem: { flex: 1, alignItems: 'center', position: 'relative' },
  /**
   * 步骤间连接线（原型 `.steps div:not(:first-child):before`）
   *
   * ⚠️ 用户需求 9：「横线不要穿进「实名认证」那个圆里面」。
   *
   * 原型靠 `z-index`（`.steps div i{ position:relative; z-index:1 }`）让圆盖住线，
   * 但 RN 的 `position:'absolute'` 永远画在普通兄弟节点**之上** ⇒ 线会横穿圆心。
   *
   * ⇒ 改为把线的两端**各缩进 13px**（= 圆半径），
   *   让线正好停在圆的边缘 —— 视觉上与原型（线藏在圆后）完全一致，
   *   且不依赖 zIndex（Android 上 zIndex 排序不可靠）。
   */
  stepLine: {
    position: 'absolute',
    top: 13,
    right: '50%',
    left: '-50%',
    height: 2,
    marginHorizontal: 13,
  },
  stepCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    marginHorizontal: 12,
    marginTop: 10,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  formRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 56,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  formValue: { flex: 1 },
  input: { flex: 1, padding: 0, textAlign: 'right', outlineWidth: 0 },
  /** 原型 `<div class="blk" style="padding:14px 16px 0;font-size:14px">上传身份证（演示：点击即上传）</div>` */
  uploadTitleCard: { paddingBottom: 0 },
  /** 原型 L303：`.upl{ display:flex; gap:12px; padding:16px }` */
  uploadCard: { flexDirection: 'row', gap: 12, padding: 16 },
  uploadRow: { flexDirection: 'row', gap: 12, marginTop: 14 },
  question: { paddingVertical: 16 },
  questionOpts: { flexDirection: 'row', gap: 10, marginTop: 12 },
  questionChip: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successWrap: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 24 },
  successIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  successTitle: { fontWeight: '700' },
  successDesc: { marginTop: 10, textAlign: 'center', lineHeight: 22 },
  successCd: { marginTop: 14 },
  /** 固定底栏：原型 L309 `.pbtn{ margin:24px 16px; height:44px; width:calc(100% - 32px) }` */
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  /** 按钮外层（承载发光阴影），内层为 `AccentGradient` */
  primaryBtnWrap: {
    /**
     * ⚠️ **必须用 `boxShadow`** —— legacy `shadow*` + `elevation`
     *    在 Android 上会渲染成系统黑色阴影（用户实测反馈）。
     */
    boxShadow: '0px 6px 14px rgba(20,28,45,0.25)',
  },
  primaryBtn: {
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** 原型最终态 `.pbtn` 文字 15.5px */
  primaryText: { fontSize: 15.5, fontWeight: '600' },
});
