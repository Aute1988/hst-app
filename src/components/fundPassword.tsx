/**
 * 资金密码弹层 —— 用户需求 1
 *
 * 用途：
 *   1. **设置 / 修改资金密码**（开户流程、设置页）
 *   2. **验证资金密码**（资金提取提交时）
 *
 * 规则：6 位纯数字（与银行 / 券商资金密码一致）。
 */
import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { Sheet, SheetButton } from '../components/sheet';
import { ScalePressable } from '../components/press';
import { useToast } from '../components/toast';
import { 显示密码, 隐藏密码 } from '../icons/generated';
import * as api from '../api';

/** 资金密码规则：6 位纯数字 */
export const FUND_PW_LENGTH = 6;

/** 校验资金密码格式 */
export function isValidFundPassword(pw: string): boolean {
  return new RegExp(`^\\d{${FUND_PW_LENGTH}}$`).test(pw);
}

/**
 * 数字密码输入框（6 位，带明文 / 密文切换）
 */
function FundPwField({
  label,
  value,
  onChangeText,
  show,
  onToggleShow,
  error,
  placeholder,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  show: boolean;
  onToggleShow: () => void;
  error?: boolean;
  placeholder?: string;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <View style={[s.fi, { borderBottomColor: colors.line }]}>
      <Text style={[s.fiLabel, { color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
        {label}
      </Text>
      <TextInput
        value={value}
        onChangeText={(t) => onChangeText(t.replace(/\D/g, '').slice(0, FUND_PW_LENGTH))}
        placeholder={placeholder}
        placeholderTextColor={colors.t3}
        keyboardType="number-pad"
        maxLength={FUND_PW_LENGTH}
        secureTextEntry={!show}
        style={[
          s.fiInput,
          {
            color: error ? '#E5484D' : colors.t1,
            fontSize: FONT_SIZE.bodyLg * fontScale,
            fontVariant: ['tabular-nums'],
            letterSpacing: 4,
          },
        ]}
      />
      <ScalePressable onPress={onToggleShow} hitSlop={8} scale={0.88}>
        {show ? (
          <隐藏密码 size={20} color={colors.t3} />
        ) : (
          <显示密码 size={20} color={colors.t3} />
        )}
      </ScalePressable>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 设置 / 修改资金密码
 * ------------------------------------------------------------------ */

/**
 * 设置 / 修改资金密码。
 *
 * ⚠️ **后端接入（1111 新增）** —— 2026-11-11 对接 `PUT /account/fund-password`：
 *
 * | 场景 | 接口 | 参数 |
 * |---|---|---|
 * | 已设置 → 修改 | `PUT /account/fund-password` | `oldPassword` + `newPassword` |
 * | 未设置 → 设置 | `PUT /account/fund-password` | `oldPassword`（可空）+ `newPassword` |
 * | 忘记原密码 | `POST /account/fund-password/reset` | `loginPassword` + `newPassword` |
 *
 * ⚠️ **后端缺陷**：`POST /account/fund-password/reset` 成功时返 HTTP 500（HTML 错误页），
 *   但密码**已生效** ⇒ 走 `resetFundPasswordSafe()` 复核。
 *
 * ⚠️ 后端 `PUT /account/fund-password` 传错 `oldPassword` 返 `42200 原资金密码错误`。
 */
export function FundPasswordSheet({
  visible,
  onClose,
  /** 是否已设置（用于标题与文案） */
  hasPassword,
  onSuccess,
}: {
  visible: boolean;
  onClose: () => void;
  hasPassword?: boolean;
  /** 设置成功回调（把新密码交给调用方保存） */
  onSuccess?: (password: string) => void;
}) {
  const { colors, fontScale } = useTheme();
  const { showToast } = useToast();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  /** ⚠️ **后端接入** —— 原资金密码（修改时必填） */
  const [oldPw, setOldPw] = useState('');
  /** ⚠️ **后端接入** —— 提交中 */
  const [submitting, setSubmitting] = useState(false);
  /** ⚠️ **后端接入** —— 切到「忘记资金密码」模式（用登录密码重置） */
  const [forgot, setForgot] = useState(false);
  /** ⚠️ **后端接入** —— 登录密码（重置模式用） */
  const [loginPw, setLoginPw] = useState('');

  /** 打开时重置表单（React 官方推荐的「渲染期调整 state」模式） */
  const [lastVisible, setLastVisible] = useState(visible);
  if (visible !== lastVisible) {
    setLastVisible(visible);
    if (visible) {
      setPw('');
      setPw2('');
      setShow(false);
      setOldPw('');
      setForgot(false);
      setLoginPw('');
    }
  }

  const canSave = isValidFundPassword(pw) && pw === pw2 && pw2.length > 0 && !submitting;

  /**
   * 保存 —— 走真实后端。
   */
  const save = async () => {
    if (!canSave) return;
    setSubmitting(true);
    try {
      if (forgot) {
        // ⚠️ 忘记原密码 —— 用**登录密码**重置
        if (!loginPw) {
          showToast('请输入登录密码');
          return;
        }
        await api.account.resetFundPasswordSafe(loginPw, pw);
        showToast('资金密码已重置');
      } else {
        // ⚠️ 修改 / 设置 —— 需原资金密码
        await api.account.setFundPassword(oldPw, pw);
        showToast(hasPassword ? '资金密码已修改' : '资金密码设置成功');
      }
      onSuccess?.(pw);
      onClose();
    } catch (e) {
      const msg = e instanceof api.ApiError ? e.message : '网络异常，请稍后重试';
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={forgot ? '重置资金密码' : hasPassword ? '修改资金密码' : '设置资金密码'}
      subtitle={
        forgot
          ? '通过登录密码验证后重置'
          : '6 位数字，用于资金提取等敏感操作'
      }
    >
      {/* ⚠️ **后端接入** —— 修改时需原资金密码 */}
      {!forgot && hasPassword && (
        <FundPwField
          label="原密码"
          value={oldPw}
          onChangeText={setOldPw}
          show={show}
          onToggleShow={() => setShow((v) => !v)}
          placeholder="6 位数字"
        />
      )}

      {/* ⚠️ **后端接入** —— 忘记原密码时用登录密码验证 */}
      {forgot && (
        <View style={[s.fi, { borderBottomColor: colors.line }]}>
          <Text style={[s.fiLabel, { color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
            登录密码
          </Text>
          <TextInput
            value={loginPw}
            onChangeText={setLoginPw}
            placeholder="请输入登录密码"
            placeholderTextColor={colors.t3}
            maxLength={20}
            secureTextEntry={!show}
            autoCapitalize="none"
            style={[s.fiInput, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}
          />
          <ScalePressable onPress={() => setShow((v) => !v)} hitSlop={8} scale={0.88}>
            {show ? (
              <隐藏密码 size={20} color={colors.t3} />
            ) : (
              <显示密码 size={20} color={colors.t3} />
            )}
          </ScalePressable>
        </View>
      )}

      <FundPwField
        label="资金密码"
        value={pw}
        onChangeText={setPw}
        show={show}
        onToggleShow={() => setShow((v) => !v)}
        error={pw.length > 0 && !isValidFundPassword(pw)}
        placeholder="6 位数字"
      />

      <FundPwField
        label="确认密码"
        value={pw2}
        onChangeText={setPw2}
        show={show}
        onToggleShow={() => setShow((v) => !v)}
        error={pw2.length > 0 && pw2 !== pw}
        placeholder="再次输入资金密码"
      />

      {pw2.length > 0 && pw2 !== pw ? (
        <Text style={[s.err, { color: '#E5484D', fontSize: FONT_SIZE.caption * fontScale }]}>
          两次输入的密码不一致
        </Text>
      ) : null}

      {/* ⚠️ **后端接入** —— 切换「忘记原密码」 */}
      <ScalePressable
        onPress={() => setForgot((v) => !v)}
        scale={0.98}
        style={{ alignSelf: 'center', paddingVertical: 10 }}
        hitSlop={8}
      >
        <Text style={{ color: colors.t3, fontSize: 12 * fontScale }}>
          {forgot ? '返回修改资金密码' : '忘记原密码？'}
        </Text>
      </ScalePressable>

      <SheetButton
        label={submitting ? '提交中…' : '确认保存'}
        disabled={!canSave}
        onPress={save}
      />
    </Sheet>
  );
}

/* ------------------------------------------------------------------ *
 * 验证资金密码（提现提交时）
 * ------------------------------------------------------------------ */

export function VerifyFundPasswordSheet({
  visible,
  onClose,
  /** 是否已设置资金密码 */
  hasFundPassword,
  onSuccess,
}: {
  visible: boolean;
  onClose: () => void;
  /**
   * ⚠️ **2026-11-14 P0** —— 本地**不再保存**明文资金密码，
   *   只保留「是否已设置」的布尔标志。
   */
  hasFundPassword?: boolean;
  /**
   * 验证通过回调。
   *
   * ⚠️ **后端接入** —— `POST /fund/withdrawals` 的 `fundPassword` 是**必填**，
   *   所以这里必须把用户输入的密码回传给调用方。
   */
  onSuccess?: (password: string) => void;
}) {
  const { fontScale } = useTheme();
  const { showToast } = useToast();
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState(false);
  /** ⚠️ **后端接入** —— 校验中 */
  const [verifying, setVerifying] = useState(false);

  /** 打开时重置表单 */
  const [lastVisible, setLastVisible] = useState(visible);
  if (visible !== lastVisible) {
    setLastVisible(visible);
    if (visible) {
      setPw('');
      setShow(false);
      setError(false);
    }
  }

  const submit = async () => {
    /**
     * ⚠️ **2026-11-14 P0 安全修复** —— 校验**只信后端**。
     *
     * 原实现的问题：
     *   ① 本地存了**明文**资金密码，用它做「离线兜底比对」；
     *   ② 未设置资金密码时**直接放行**，等于提现不校验密码。
     *
     * ⇒ 现在：
     *   - **已设置**：一律调 `POST /account/fund-password/verify` 由后端判定；
     *   - **未设置**：仍要求输入 6 位（`POST /fund/withdrawals` 的 `fundPassword` 必填），
     *     最终由后端判定是否接受。
     */
    if (!hasFundPassword) {
      onSuccess?.(pw);
      onClose();
      return;
    }

    /**
     * ⚠️ **后端接入** —— 优先让后端校验资金密码
     * （`POST /account/fund-password/verify`）。
     *
     * 后端不可用时回退到本地比对（离线兜底）。
     */
    setVerifying(true);
    try {
      const r = await api.account.verifyFundPassword(pw);
      if (r?.valid) {
        onSuccess?.(pw);
        onClose();
        return;
      }
      setError(true);
      showToast('资金密码错误');
    } catch (e) {
      /**
       * ⚠️ 后端不可达 ⇒ **不再**用本地明文兜底比对（本地已无密码），
       *   直接提示失败，避免「无密码校验就放行」的安全漏洞。
       */
      setError(true);
      const msg = e instanceof api.ApiError ? e.message : '网络异常，请稍后重试';
      showToast(msg);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="输入资金密码"
      subtitle="资金提取需要验证资金密码"
    >
      <FundPwField
        label="资金密码"
        value={pw}
        onChangeText={(t) => {
          setPw(t);
          setError(false);
        }}
        show={show}
        onToggleShow={() => setShow((v) => !v)}
        error={error}
        placeholder="6 位数字"
      />

      {error ? (
        <Text style={[s.err, { color: '#E5484D', fontSize: FONT_SIZE.caption * fontScale }]}>
          资金密码不正确，请重新输入
        </Text>
      ) : null}

      <SheetButton
        label={verifying ? '验证中…' : '确认提取'}
        disabled={!isValidFundPassword(pw) || verifying}
        onPress={submit}
      />
    </Sheet>
  );
}

const s = StyleSheet.create({
  fi: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 52,
    borderBottomWidth: 1,
    gap: 10,
  },
  fiLabel: { width: 72 },
  fiInput: { flex: 1, padding: 0, outlineWidth: 0 },
  err: { marginTop: 8 },
});
