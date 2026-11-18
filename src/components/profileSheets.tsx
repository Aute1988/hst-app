/**
 * 个人资料相关弹层
 *
 * 对应原型：
 *   `组件/弹层/80_设置头像.html`  -> AvatarSheet
 *   `组件/弹层/81_修改昵称.html`  -> NicknameSheet
 *   `组件/弹层/82_登录密码.html`  -> PasswordSheet
 *   `组件/弹层/83_分享面板.html`  -> ShareSheet
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, StyleSheet, Image, ActivityIndicator } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';
import { Sheet, SheetButton } from '../components/sheet';
import { ScalePressable } from '../components/press';
import { useToast } from '../components/toast';
import { 显示密码, 隐藏密码 } from '../icons/generated';
import * as api from '../api';
import { chooseImageSource } from '../utils/imagePicker';

/* ------------------------------------------------------------------ *
 * 预设头像
 * ------------------------------------------------------------------ */

export const AVATARS = [
  { ch: '华', from: '#FF8A3D', to: '#FF5A3C' },
  { ch: '牛', from: '#2F6BFF', to: '#36D1FF' },
  { ch: '稳', from: '#0B7A4B', to: '#3FA877' },
  { ch: '金', from: '#C08A2A', to: '#F1D184' },
  { ch: '星', from: '#6A4BFF', to: '#C38BFF' },
  { ch: '投', from: '#1F2633', to: '#4A5366' },
];

/* ------------------------------------------------------------------ *
 * 设置头像
 * ------------------------------------------------------------------ */

export function AvatarSheet({
  visible,
  onClose,
  value,
  avatarUrl,
  onChange,
  onUpload,
}: {
  visible: boolean;
  onClose: () => void;
  value?: number;
  /**
   * ⚠️ 当前已生效的**自定义图片头像** URL（后端暂不支持持久化，见
   *    `src/api/auth.ts` 的 `updateAvatar` 注释）⇒ 弹层里回显「当前头像」。
   */
  avatarUrl?: string;
  onChange: (index: number) => void;
  /**
   * 自定义图片上传成功回调（`fileId` + 绝对 `url`）。
   *
   * 不传 ⇒ 「从相册选择」按钮隐藏（保持原型只选预设头像的观感）。
   */
  onUpload?: (payload: { fileId: string; url: string }) => void;
}) {
  const { colors, fontScale } = useTheme();
  const { showToast } = useToast();
  const [picked, setPicked] = useState(value ?? 0);
  /** 头像网格容器宽度（用于让 6 个备选自适应排进同一行） */
  const [avpW, setAvpW] = useState(0);
  /** 上传中（避免重复点击） */
  const [uploading, setUploading] = useState(false);

  /**
   * 单个备选头像的边长。
   * 公式：(容器宽 - 5×gap) / 6 ⇒ 6 个刚好排满一行。
   * 上限 48px（避免大屏上过大），下限 32px。
   */
  const avpSize = useMemo(() => {
    if (avpW <= 0) return 44;
    const gap = 6;
    const size = (avpW - gap * (AVATARS.length - 1)) / AVATARS.length;
    return Math.max(32, Math.min(48, Math.floor(size)));
  }, [avpW]);

  /** 打开时同步外部值（React 官方推荐的「渲染期调整 state」模式） */
  const [lastAvatar, setLastAvatar] = useState({ visible, value });
  if (visible !== lastAvatar.visible || value !== lastAvatar.value) {
    setLastAvatar({ visible, value });
    if (visible) setPicked(value ?? 0);
  }

  const pick = (i: number) => {
    setPicked(i);
    onChange(i);
    showToast('头像已更新');
    onClose();
  };

  /**
   * ⚠️ **自定义图片头像** —— 走真实链路：
   *   `expo-image-picker` 选图 → `POST /files/upload`（`scene=avatar`）
   *   → `PUT /user/profile/avatar`（传 `avatarImageId`，后端修好后自动生效）。
   *
   * ⚠️ 后端实测：`PUT /user/profile/avatar` 目前**只认 `avatar` 索引**，
   *    传 `avatarImageId` 会被静默忽略 ⇒ 图片 URL 由调用方**本地持久化**。
   */
  const doUpload = (uri: string) => {
    setUploading(true);
    (async () => {
      try {
        /** ① 上传（拿到 fileId + 绝对 URL） */
        const info = await api.files.uploadFile(uri, 'avatar');
        const fileId = info.fileId ?? '';
        const url = info.url ?? '';
        if (!url) throw new Error('上传返回缺少 url');

        /** ② 按文档契约提交（后端当前会忽略 ⇒ 不阻断） */
        try {
          await api.auth.updateAvatarImage(fileId, url);
        } catch {
          /** 后端不支持也不阻断本地显示 */
        }

        /** ③ 本地生效 */
        onUpload?.({ fileId, url });
        showToast('头像已更新');
        onClose();
      } catch (e) {
        const msg =
          e instanceof api.ApiError ? e.message : '上传失败，请稍后重试';
        showToast(msg);
      } finally {
        setUploading(false);
      }
    })();
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="设置头像"
      subtitle="选择预设头像，或从相册上传"
    >
      {/**
       * ⚠️ 用户需求：六个备选头像必须在**同一行**。
       *
       * 实测（390px 视口）：弹层内容宽 350px，
       * 原实现 6×52px + 5×gap10px = 362px > 350px ⇒ 第 6 个换行。
       *
       * 修复：改为按**容器宽度自适应**——每格宽 = (容器宽 - 5×gap) / 6，
       * 保证任意屏宽下 6 个都能排进一行（并设 48px 上限，避免过大屏上过大）。
       */}
      <View
        style={s.avpGrid}
        onLayout={(e) => setAvpW(e.nativeEvent.layout.width)}
      >
        {AVATARS.map((a, i) => {
          const active = i === picked && !avatarUrl;
          const size = avpSize;
          return (
            <ScalePressable
              key={a.ch}
              onPress={() => pick(i)}
              scale={0.92}
              duration={150}
              style={[
                s.avpItem,
                {
                  width: size,
                  height: size,
                  borderRadius: size / 2,
                  backgroundColor: a.from,
                  borderColor: active ? colors.ac : 'transparent',
                  borderWidth: active ? 2 : 0,
                },
              ]}
            >
              <Text
                style={[
                  s.avpText,
                  {
                    /**
                     * 字号跟随圆形自适应，并**封顶**在半径以内
                     * （大字体档位下也不至于溢出圆形）。
                     */
                    fontSize: Math.min(size * 0.34 * fontScale, size * 0.42),
                  },
                ]}
              >
                {a.ch}
              </Text>
            </ScalePressable>
          );
        })}
      </View>

      {/**
       * ⚠️ 已上传图片头像 —— 在 6 个预设下面回显一个圆形缩略图（带「当前」角标）。
       */}
      {avatarUrl ? (
        <View style={s.curRow}>
          <View style={[s.curWrap, { borderColor: colors.ac }]}>
            <Image source={{ uri: avatarUrl }} style={s.curImg} />
          </View>
          <Text style={[s.curText, { color: colors.t2 }]}>当前头像（自定义图片）</Text>
        </View>
      ) : null}

      {onUpload ? (
        <ScalePressable
          onPress={() => {
            if (uploading) return;
            chooseImageSource(
              (img) => doUpload(img.uri),
              () => showToast('未选择图片'),
            );
          }}
          scale={0.97}
          duration={120}
          style={[
            s.uploadBtn,
            { backgroundColor: colors.ac, opacity: uploading ? 0.6 : 1 },
          ]}
        >
          {uploading ? (
            <ActivityIndicator color={colors.card} size="small" />
          ) : (
            <Text style={[s.uploadText, { color: colors.card }]}>从相册选择</Text>
          )}
        </ScalePressable>
      ) : null}
    </Sheet>
  );
}

/* ------------------------------------------------------------------ *
 * 修改昵称
 * ------------------------------------------------------------------ */

export function NicknameSheet({
  visible,
  onClose,
  value,
  onChange,
}: {
  visible: boolean;
  onClose: () => void;
  value?: string;
  onChange: (nickname: string) => void;
}) {
  const { colors, fontScale } = useTheme();
  const { showToast } = useToast();
  const [text, setText] = useState(value ?? '');

  /** 打开时同步外部值（React 官方推荐的「渲染期调整 state」模式） */
  const [lastNick, setLastNick] = useState({ visible, value });
  if (visible !== lastNick.visible || value !== lastNick.value) {
    setLastNick({ visible, value });
    if (visible) setText(value ?? '');
  }

  /** 2~16 位，支持中英文、数字、下划线 */
  const valid = /^[一-龥A-Za-z0-9_]{2,16}$/.test(text.trim());
  const canSave = valid && text.trim() !== (value ?? '');

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="修改昵称"
      subtitle="2~16 个字符，支持中英文、数字和下划线"
    >
      <View style={[s.fi, { borderBottomColor: colors.line }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="请输入昵称"
          placeholderTextColor={colors.t3}
          maxLength={16}
          autoFocus
          style={[
            s.fiInput,
            {
              color: text && !valid ? '#E5484D' : colors.t1,
              fontSize: FONT_SIZE.bodyLg * fontScale,
            },
          ]}
        />
        <Text style={{ color: colors.t3, fontSize: 12 * fontScale }}>
          {text.length}/16
        </Text>
      </View>

      {text && !valid ? (
        <Text style={[s.err, { color: '#E5484D', fontSize: FONT_SIZE.caption * fontScale }]}>
          昵称需为 2~16 位中英文、数字或下划线
        </Text>
      ) : null}

      <SheetButton
        label="保存"
        disabled={!canSave}
        onPress={() => {
          onChange(text.trim());
          showToast('昵称已保存');
          onClose();
        }}
      />
    </Sheet>
  );
}

/* ------------------------------------------------------------------ *
 * 设置 / 修改登录密码
 * ------------------------------------------------------------------ */

/**
 * 设置 / 修改登录密码。
 *
 * ⚠️ **后端接入（1111 新增）** —— 2026-11-11 对接 `PUT /account/password`：
 *
 * | 场景 | 接口 | 参数 |
 * |---|---|---|
 * | 已设置密码 → 修改 | `PUT /account/password` | `oldPassword` + `newPassword` |
 * | 未设置密码 → 设置 | `POST /auth/reset-password` | `email` + `code` + `newPassword` |
 *
 * ⚠️ **后端缺陷**：`PUT /account/password` 改密**成功**时返 HTTP 500（HTML 错误页），
 *   但密码**已生效** ⇒ 走 `changeLoginPasswordSafe()` 复核。
 */
export function PasswordSheet({
  visible,
  onClose,
  email,
  hasPassword,
  onSuccess,
}: {
  visible: boolean;
  onClose: () => void;
  email?: string;
  hasPassword?: boolean;
  onSuccess?: () => void;
}) {
  const { colors, fontScale } = useTheme();
  const { showToast } = useToast();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [countdown, setCountdown] = useState(0);
  /** ⚠️ **后端接入** —— 提交中 / 发码中 */
  const [submitting, setSubmitting] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  /** 打开时重置表单（React 官方推荐的「渲染期调整 state」模式） */
  const [lastPwVisible, setLastPwVisible] = useState(visible);
  if (visible !== lastPwVisible) {
    setLastPwVisible(visible);
    if (visible) {
      setCode('');
      setPassword('');
      setConfirm('');
      setCountdown(0);
    }
  }

  const masked = email ? maskEmail(email) : '你的邮箱';

  /** 密码强度 0/1/2/3 */
  const strength = (() => {
    if (!password) return 0;
    let score = 0;
    if (password.length >= 8) score += 1;
    if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
    if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;
    return Math.min(3, score);
  })();

  const pwValid = password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);
  const canSave = pwValid && password === confirm && !submitting;

  /**
   * 发送「重置密码」验证码 —— 走真实后端。
   *
   * ⚠️ scene 必须是 `resetPassword`（后端只认 `register` / `login` / `resetPassword`）。
   */
  const sendResetCode = async () => {
    if (countdown > 0 || sending || !email) return;
    setSending(true);
    try {
      const r = await api.auth.sendCode(email, 'resetPassword');
      setCountdown(r?.resendAfter ?? 60);
      /**
       * ⚠️ **2026-11-15 用户反馈：「获取验证码后不输入验证码也可注册登录」** ——
       *   根因：把后端返回的 `testCode` **直接写进了输入框** ⇒ 看起来「没填验证码也成功了」。
       * ⇒ 现在**只提示、不自动填**。
       *
       * ⚠️ **2026-11-18 上线前清理** —— 后端生产环境**已不再返回 `testCode`**
       *    ⇒ 一律提示「验证码已发送，请查收邮箱」，不再展示明文验证码。
       */
      showToast('验证码已发送，请查收邮箱');
    } catch (e) {
      const msg =
        e instanceof api.ApiError
          ? e.message
          : `操作失败：${(e as Error)?.message || String(e)}`;
      showToast(msg);
    } finally {
      setSending(false);
    }
  };

  /**
   * 保存 —— 走真实后端。
   *
   * - 已设置密码 ⇒ `PUT /account/password`（需原密码）
   * - 未设置密码 ⇒ `POST /auth/reset-password`（需邮箱验证码）
   */
  const save = async () => {
    if (!canSave) return;
    setSubmitting(true);
    try {
      if (hasPassword) {
        /**
         * ⚠️ 已设置密码 —— 后端 `PUT /account/password` 需要**原密码**。
         *
         * 这里复用第一个输入框填**原密码**（原型 `pwSheet()` 在「已设置」
         * 场景下第一行就是「原密码」，见 `20261102.html` L1905）。
         */
        if (code.length < 6) {
          showToast('请输入原密码');
          return;
        }
        await api.account.changeLoginPasswordSafe(code, password);
        showToast('密码已修改');
      } else {
        if (!email) {
          showToast('未获取到邮箱，无法设置密码');
          return;
        }
        if (code.length < 4) {
          showToast('请输入验证码');
          return;
        }
        await api.auth.resetLoginPassword(email, code.trim(), password);
        showToast('登录密码设置成功');
      }
      onSuccess?.();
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
      title={hasPassword ? '修改登录密码' : '设置登录密码'}
      subtitle={
        hasPassword ? '修改后请使用新密码登录' : '设置后可使用 邮箱 + 密码 登录'
      }
    >
      <View style={[s.fi, { borderBottomColor: colors.line }]}>
        <Text style={[s.fiLabel, { color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
          {hasPassword ? '原密码' : '验证码'}
        </Text>
        <TextInput
          value={code}
          onChangeText={setCode}
          placeholder={hasPassword ? '请输入原密码' : `发送至 ${masked}`}
          placeholderTextColor={colors.t3}
          keyboardType={hasPassword ? 'default' : 'number-pad'}
          maxLength={hasPassword ? 20 : 6}
          secureTextEntry={hasPassword}
          autoCapitalize="none"
          style={[s.fiInput, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}
        />
        {!hasPassword && (
          <ScalePressable
            onPress={sendResetCode}
            disabled={countdown > 0 || sending}
            hitSlop={8}
            scale={0.92}
          >
            <Text
              style={{
                color: countdown > 0 || sending ? colors.t3 : colors.ac,
                fontSize: FONT_SIZE.body * fontScale,
              }}
            >
              {sending
                ? '发送中…'
                : countdown > 0
                  ? `${countdown}s`
                  : '获取验证码'}
            </Text>
          </ScalePressable>
        )}
      </View>

      <View style={[s.fi, { borderBottomColor: colors.line }]}>
        <Text style={[s.fiLabel, { color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
          新密码
        </Text>
        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder="8~20位，含字母和数字"
          placeholderTextColor={colors.t3}
          maxLength={20}
          secureTextEntry={!showPw}
          autoCapitalize="none"
          style={[s.fiInput, { color: colors.t1, fontSize: FONT_SIZE.bodyLg * fontScale }]}
        />
        <ScalePressable onPress={() => setShowPw((v) => !v)} hitSlop={8} scale={0.88}>
          {showPw ? (
            <隐藏密码 size={20} color={colors.t3} />
          ) : (
            <显示密码 size={20} color={colors.t3} />
          )}
        </ScalePressable>
      </View>

      <View style={s.pwm}>
        {[0, 1, 2].map((i) => {
          const color =
            strength === 0
              ? colors.line
              : strength === 1
                ? '#E5484D'
                : strength === 2
                  ? '#E8A33A'
                  : colors.ac;
          return (
            <View
              key={i}
              style={[
                s.pwmSeg,
                { backgroundColor: i < strength ? color : colors.isDark ? '#18223A' : '#E6E9EF' },
              ]}
            />
          );
        })}
        <Text style={{ color: colors.t3, fontSize: 11 * fontScale, width: 34, textAlign: 'right' }}>
          {strength === 0 ? '' : strength === 1 ? '弱' : strength === 2 ? '中' : '强'}
        </Text>
      </View>

      <View style={[s.fi, { borderBottomColor: colors.line }]}>
        <Text style={[s.fiLabel, { color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
          确认密码
        </Text>
        <TextInput
          value={confirm}
          onChangeText={setConfirm}
          placeholder="再次输入新密码"
          placeholderTextColor={colors.t3}
          maxLength={20}
          secureTextEntry={!showPw}
          autoCapitalize="none"
          style={[
            s.fiInput,
            {
              color: confirm && confirm !== password ? '#E5484D' : colors.t1,
              fontSize: FONT_SIZE.bodyLg * fontScale,
            },
          ]}
        />
        <ScalePressable onPress={() => setShowPw((v) => !v)} hitSlop={8} scale={0.88}>
          {showPw ? (
            <隐藏密码 size={20} color={colors.t3} />
          ) : (
            <显示密码 size={20} color={colors.t3} />
          )}
        </ScalePressable>
      </View>

      <SheetButton
        label={submitting ? '提交中…' : '确认设置'}
        disabled={!canSave}
        onPress={save}
      />
    </Sheet>
  );
}

/* ------------------------------------------------------------------ *
 * 分享面板
 * ------------------------------------------------------------------ */

const SHARE_TARGETS = [
  { key: 'wechat', ch: '微', label: '微信', color: '#07C160' },
  { key: 'moments', ch: '圈', label: '朋友圈', color: '#1AAD19' },
  { key: 'qq', ch: 'Q', label: 'QQ', color: '#12B7F5' },
  { key: 'weibo', ch: '博', label: '微博', color: '#E6162D' },
  { key: 'link', ch: '链', label: '复制链接', color: '#6B7487' },
  { key: 'poster', ch: '图', label: '生成海报', color: '#C08A2A' },
];

export function ShareSheet({
  visible,
  onClose,
  title = '华盛通',
  onShare,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  onShare?: (target: string, label: string) => void;
}) {
  const { colors, fontScale } = useTheme();
  const { showToast } = useToast();

  const share = (key: string, label: string) => {
    onShare?.(key, label);
    showToast(
      key === 'link'
        ? '链接已复制'
        : key === 'poster'
          ? '海报已保存到相册'
          : `已分享到${label}`,
    );
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="分享到" subtitle={title}>
      <View style={s.shareGrid}>
        {SHARE_TARGETS.map((t) => (
          <ScalePressable
            key={t.key}
            onPress={() => share(t.key, t.label)}
            scale={0.92}
            duration={150}
            style={s.shareItem}
          >
            <View style={[s.shareIcon, { backgroundColor: t.color }]}>
              <Text style={[s.shareCh, { fontSize: 17 * fontScale }]}>{t.ch}</Text>
            </View>
            <Text style={{ color: colors.t3, fontSize: 12 * fontScale }}>{t.label}</Text>
          </ScalePressable>
        ))}
      </View>

      <SheetButton label="取消" tone="muted" onPress={onClose} />
    </Sheet>
  );
}

/* ------------------------------------------------------------------ *
 * 工具
 * ------------------------------------------------------------------ */

function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  if (!domain) return email;
  const head = name.slice(0, 2);
  return `${head}***@${domain}`;
}

const s = StyleSheet.create({
  /**
   * 头像网格 —— 6 个备选必须同一行（用户需求）
   * gap 6px，每格宽由 `avpSize` 自适应计算。
   */
  avpGrid: { flexDirection: 'row', flexWrap: 'nowrap', gap: 6 },
  avpItem: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  avpText: { color: '#FFFFFF', fontWeight: '700' },
  uploadBtn: {
    marginTop: 18,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadText: { fontSize: FONT_SIZE.bodyLg, fontWeight: '500' },

  /** 已上传图片头像的回显行 */
  curRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
  },
  curWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  curImg: { width: '100%', height: '100%' },
  curText: { fontSize: FONT_SIZE.body },

  fi: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 52,
    borderBottomWidth: 1,
    gap: 10,
  },
  fiLabel: { width: 64 },
  fiInput: { flex: 1, padding: 0, outlineWidth: 0 },
  err: { marginTop: 8 },
  pwm: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 6 },
  pwmSeg: { flex: 1, height: 3, borderRadius: 2 },

  shareGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  shareItem: { width: '33.33%', alignItems: 'center', gap: 6, marginBottom: 16 },
  shareIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareCh: { color: '#FFFFFF', fontWeight: '700' },
});
