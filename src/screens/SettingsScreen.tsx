/**
 * 设置 —— 对应原型 `20261102.html` `F.设置` + `stRender()`（L2243-2254）
 *
 * 原型结构（`20261102.html` L2247-2251，`stRender()`）：
 *   .fcard  个人资料：头像(.avx) / 昵称 / 登录密码
 *   .fcard  涨跌颜色(.segs) / 字体大小(.segs) / 主题风格(.frow → 跳「我的」页)
 *   .fcard  消息推送(.tg 开关)
 *   .fcard  清除缓存(#cacheSz) / 关于华盛通
 *   .pbtn   退出登录（白底红字）
 *
 * ⚠️ 关键数值（原型运行期实测，CDP `getComputedStyle`）：
 *   `.fcard`     margin 10px 12px 0 / bg #fff / radius 14px
 *                box-shadow `rgba(16,32,72,.06) 0 1px 2px, rgba(16,32,72,.06) 0 4px 12px,
 *                            rgba(255,255,255,.9) 0 1px 0 inset`
 *   `.frow`      padding 12px 14px / gap 10px / font-size 13px / align-items center
 *   `.frow .nm`  flex 1 / min-width 0
 *   `.frow .nm b`    font-size 14px / font-weight 500
 *   `.frow .nm small` font-size 11px / color rgb(152,161,178) = #98A1B2
 *   `.frow .fr`  font-size 13px / text-align right
 *   `.segs`      padding 2px / radius 8px / bg #F1F3F7
 *   `.segs span` padding 4px 10px / font-size 12px / radius 6px / color #677085
 *   `.segs span.on` bg #fff / color var(--ink) / fw 600 / shadow var(--sh1)
 *   `.tg`        42×24 / radius 12px；`.tg.on:after` left 20px
 *   `.pbtn`      margin 24px 16px / height 44px / radius 24px / font-size 15.5px
 *
 * ─────────────────────────────────────────────────────────────────────────
 * 【需求 7】主题风格 → 按原型 `.theme-card` 重新设计
 *
 * 原型 `20261102.html` L2495（主题色板组件 `themeCard()`）：
 * ```js
 * function themeCard(){const cur=curTheme();return `<div class="theme-card">
 *   <h6>主题风格<small>头部调色板图标可快速切换</small></h6>
 *   <div class="sw">${THEMES.map(t=>`<div class="${t.k===cur?'on':''}"
 *     onclick="setTheme('${t.k}')"><i style="background:${t.c}"></i>${t.n}</div>`).join('')}</div>
 * </div>`}
 * ```
 * 原型 `20261102.html` L428-433（CSS）：
 * ```css
 * .theme-card{margin:10px 10px 0;background:#fff;border-radius:14px;padding:14px 16px}
 * .theme-card h6{font-size:15px;font-weight:600;margin-bottom:12px;
 *                display:flex;justify-content:space-between;align-items:center}
 * .theme-card h6 small{font-weight:400;color:#999;font-size:12px}
 * .sw{display:flex;justify-content:space-between}
 * .sw div{display:flex;flex-direction:column;align-items:center;gap:6px;
 *         font-size:12px;color:#666;cursor:pointer}
 * .sw i{width:44px;height:44px;border-radius:12px;border:2px solid transparent;
 *        box-shadow:inset 0 0 0 2px #fff,0 0 0 1px rgba(0,0,0,.08)}
 * .sw div.on{color:var(--ac);font-weight:600}
 * .sw div.on i{border-color:var(--ac);box-shadow:inset 0 0 0 2px #fff,0 0 12px var(--glow)}
 * ```
 * 原型 `20261102.html` L454（暗夜主题覆盖）：
 * ```css
 * #app[data-theme=dark] .sw i{box-shadow:inset 0 0 0 2px var(--card)}
 * #app[data-theme=dark] :is(…,.sw div,…){color:#C9D6EA}
 * ```
 * 原型 `20261102.html` L2490（5 套主题的色板渐变）：
 * ```js
 * const THEMES=[
 *  {k:'white',   n:'纯白',c:'linear-gradient(135deg,#FFFFFF,#F4F5F7)'},
 *  {k:'gray',    n:'浅灰',c:'linear-gradient(135deg,#F1F3F6,#C9CFD8)'},
 *  {k:'gold',    n:'鎏金',c:'linear-gradient(135deg,#17110A,#A87A2A 60%,#F1D184)'},
 *  {k:'dark',    n:'暗夜',c:'linear-gradient(135deg,#050A16,#10306A 60%,#D4AF5F)'},
 *  {k:'platinum',n:'白金',c:'linear-gradient(135deg,#FBFAF7,#E3DCCB 55%,#C7AD78)'}];
 * ```
 * 原型 `20261102.html` L2493（切换反馈）：`toast('已切换：'+主题名)`
 *
 * ⚠️ **`.sw i` 是 44×44 的**圆角方形**（radius 12px），不是圆形** ——
 *    圆角必须写成 `12 - 2(边框) = 10px`（渐变被 12px 圆角裁剪）。
 *
 * ─────────────────────────────────────────────────────────────────────────
 * 【需求 5】清除缓存 → 按原型 `stCache()` 补齐
 * 见 `src/utils/cache.ts` 的实现说明。
 *
 * ─────────────────────────────────────────────────────────────────────────
 * 【需求 6】修改昵称输入框聚焦黄框 → 本文件局部处理
 * 见本文件 `useNoFocusRing()`。
 */
import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Animated, Platform, Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { THEME_LABELS, THEME_NAMES, type ThemeName } from '../theme/tokens';
import { cardShadowCss, shadowCss } from '../theme/shadows';
import { NavBar } from '../components/ui';
import { SegGroup, FCard } from '../components/forms';
import { AvatarSheet, NicknameSheet, PasswordSheet } from '../components/profileSheets';
import { FundPasswordSheet } from '../components/fundPassword';
import { ScalePressable, ShiftPressable } from '../components/press';
import { useToast } from '../components/toast';
import { ConfirmDialog } from '../components/confirmDialog';
import { useToggleKnob } from '../hooks/useAnimations';
import { useAppStore } from '../store/useAppStore';
import { clearCache, isCacheCleared } from '../utils/cache';
import { isAuditMode } from '../utils/audit';
import { clearTokens } from '../hooks/useSession';
import * as api from '../api';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const RISE_FALL_OPTIONS = [
  { label: '红涨绿跌', value: 'redUp' as const },
  { label: '绿涨红跌', value: 'greenUp' as const },
];

const FONT_OPTIONS = [
  { label: '小', value: 'small' as const },
  { label: '标准', value: 'normal' as const },
  { label: '大', value: 'large' as const },
];

/**
 * 原型预设头像 —— `20261102.html` `const AV_PRESET`
 * `[渐变起, 渐变止, 单字]`
 */
const AV_PRESET: { colors: [string, string]; ch: string }[] = [
  { colors: ['#FF8A3D', '#FF5A3C'], ch: '华' },
  { colors: ['#2F6BFF', '#36D1FF'], ch: '牛' },
  { colors: ['#0B7A4B', '#3FA877'], ch: '稳' },
  { colors: ['#C08A2A', '#F1D184'], ch: '金' },
  { colors: ['#6A4BFF', '#C38BFF'], ch: '星' },
  { colors: ['#1F2633', '#4A5366'], ch: '投' },
];

/**
 * 主题色板预览渐变 —— 严格对齐原型 `20261102.html` L2490 `const THEMES`
 *
 * 每个色板都是 `linear-gradient(135deg, ...)`（左上 → 右下），
 * 鎏金 / 暗夜 / 白金为三段渐变（含中点 stop）。
 */
const THEME_SWATCH_GRADIENT: Record<ThemeName, [string, string, ...string[]]> = {
  white: ['#FFFFFF', '#F4F5F7'],
  gray: ['#F1F3F6', '#C9CFD8'],
  gold: ['#17110A', '#A87A2A', '#F1D184'],
  dark: ['#050A16', '#10306A', '#D4AF5F'],
  platinum: ['#FBFAF7', '#E3DCCB', '#C7AD78'],
};

/**
 * 【需求 6】Web 端局部消除输入框聚焦时的**黄色高亮框**。
 *
 * ⚠️ 不修改 `src/theme/ThemeContext.tsx`（其 `useGlobalNoOutline()` 只处理了
 *    `outline`，未处理 Chrome 的 **autofill 黄色高亮**，也未覆盖
 *    `Modal`（RNW 渲染为 `role="dialog"`）内部的输入框）。
 *
 * 原型依据：`20261102.html` L15
 * ```css
 * input{font:inherit;border:0;outline:0;background:none}
 * ```
 * —— 原型**所有**输入框都没有任何聚焦高亮（outline / box-shadow / 边框变色）。
 *
 * ⇒ 本 hook 在设置页作用域内注入三条规则：
 *   1. `outline` / `outline-offset` / `box-shadow` 全部置 none（去掉黄色描边框）；
 *   2. `-webkit-autofill` 的黄色底 → 用卡片色内阴影盖掉
 *      （Chrome 对 `:-webkit-autofill` 会铺一层黄/蓝高亮）；
 *   3. `caret-color` / `-webkit-text-fill-color` 跟随主题文字色。
 */
function useNoFocusRing(cardColor: string, textColor: string): void {
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (typeof document === 'undefined') return;
    const style = document.createElement('style');
    style.setAttribute('data-hst-settings-focus', '1');
    style.textContent = `
      [role="dialog"] input,
      [role="dialog"] textarea {
        outline: none !important;
        outline-offset: 0 !important;
        box-shadow: none !important;
      }
      [role="dialog"] input:focus,
      [role="dialog"] input:focus-visible,
      [role="dialog"] textarea:focus,
      [role="dialog"] textarea:focus-visible {
        outline: none !important;
        outline-offset: 0 !important;
        box-shadow: none !important;
        border-color: transparent !important;
        background-color: transparent !important;
        -webkit-tap-highlight-color: transparent !important;
      }
      [role="dialog"] input:-webkit-autofill,
      [role="dialog"] input:-webkit-autofill:hover,
      [role="dialog"] input:-webkit-autofill:focus,
      [role="dialog"] input:-webkit-autofill:focus-visible,
      [role="dialog"] textarea:-webkit-autofill {
        -webkit-text-fill-color: ${textColor} !important;
        -webkit-box-shadow: 0 0 0 1000px ${cardColor} inset !important;
        caret-color: ${textColor} !important;
        transition: background-color 600000s ease-in-out 0s !important;
      }
    `;
    document.head.appendChild(style);
    return () => {
      style.remove();
    };
  }, [cardColor, textColor]);
}

export function SettingsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const {
    colors,
    fontScale,
    name: themeName,
    setTheme,
    riseFall,
    setRiseFall,
    fontSizeLevel,
    setFontSizeLevel,
    up,
  } = useTheme();

  const [pushEnabled, setPushEnabled] = useState(true);
  const [refreshEnabled, setRefreshEnabled] = useState(true);
  /**
   * ⚠️ **后端接入** —— 切换开关时同步到 `PUT /user/preferences`
   *   （`pushEnabled` / `liveRefreshEnabled`）。
   *
   * ⚠️ 后端 GET 返回的是**字符串** `"1"` / `"0"`，PUT 接受**布尔**。
   */
  const onPushChange = (v: boolean) => {
    setPushEnabled(v);
    api.user.updatePreferences({ pushEnabled: v }).catch(() => {});
  };
  const onRefreshChange = (v: boolean) => {
    setRefreshEnabled(v);
    api.user.updatePreferences({ liveRefreshEnabled: v }).catch(() => {});
  };

  /**
   * ⚠️ **后端接入** —— 读取偏好（`GET /user/preferences`）。
   *
   * ⚠️ **2026-11-14 实测复核**：后端 GET **已正常**（`code=0`），
   *   旧注释说的 `10500 method not exist:…smrzInfo`（500）**已不存在**。
   *
   * ⚠️ 实测 GET 返回：
   *   ```json
   * { "theme": "white", "riseFall": "redUp", "fontSizeLevel": "normal",
   *   "pushEnabled": "1", "liveRefreshEnabled": "1" }
   * ```
   *   ⚠️ `pushEnabled` / `liveRefreshEnabled` 是**字符串** `"1"` / `"0"`
   *   （不是布尔）⇒ 需转换；`theme` / `riseFall` / `fontSizeLevel` 是字符串。
   */
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.user
      .fetchPreferences()
      .then((p) => {
        if (!alive || !p) return;
        const truthy = (v: boolean | string | undefined, dft: boolean) => {
          if (v === undefined || v === null) return dft;
          if (typeof v === 'boolean') return v;
          return v === '1' || v === 'true';
        };
        setPushEnabled(truthy(p.pushEnabled, true));
        setRefreshEnabled(truthy(p.liveRefreshEnabled, true));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const [avatarVisible, setAvatarVisible] = useState(false);
  const [nicknameVisible, setNicknameVisible] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  /** ⚠️ 用户需求 1：设置页可**修改资金密码** */
  const [fundPwVisible, setFundPwVisible] = useState(false);
  /**
   * ⚠️ **2026-11-14 P2-6** —— 退出登录二次确认弹窗可见性。
   */
  const [logoutVisible, setLogoutVisible] = useState(false);
  /**
   * 缓存大小（清除缓存）—— 对应原型 `#cacheSz`。
   *
   * 原型 `20261102.html` L2250：`${FS.cache0?'0 KB':'12.6 MB'}`
   * ⇒ 未清过时显示「12.6 MB」；清过（`FS.cache0`）后显示「0 KB」。
   */
  const [cacheSize, setCacheSize] = useState('12.6 MB');
  const { showToast } = useToast();

  const user = useAppStore((s) => s.user);
  const setUser = useAppStore((s) => s.setUser);
  const logout = useAppStore((s) => s.logout);
  /** ⚠️ **2026-11-14 P0** —— 只存「是否已设置」标志，不存明文密码 */
  const account = useAppStore((s) => s.account);
  const setAccount = useAppStore((s) => s.setAccount);

  /* ---- 需求 6：局部消除输入框聚焦黄框（不改 ThemeContext） ---- */
  useNoFocusRing(colors.card, colors.t1);

  /* ---- 需求 5：进入页面时读取「已清空」标志（对应原型 FS.cache0） ---- */
  useEffect(() => {
    let cancelled = false;
    void isCacheCleared().then((cleared) => {
      if (!cancelled && cleared) setCacheSize('0 KB');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * 原型 `nickName()`（`20261102.html` L2246）：
   * `FS.nick || ((S.org ? S.org + ' · ' : '') + (S.email ? S.email.split('@')[0] : '华盛用户'))`
   *
   * ⚠️ 未设置昵称且无机构码/邮箱时 → **「华盛用户」**（不是「未设置」）。
   */
  const nickname =
    user.nickname ||
    `${user.org ? `${user.org} · ` : ''}${user.email ? user.email.split('@')[0] : '华盛用户'}`;

  const avatarIndex = user.avatar ?? 0;
  const preset = AV_PRESET[avatarIndex] ?? AV_PRESET[0];

  /** 原型 `.frow .nm b{ font-size:14px; font-weight:500 }` */
  const labelStyle = { color: colors.t1, fontSize: 14 * fontScale, fontWeight: '500' as const };
  /**
   * 原型 `.frow .nm small{ font-size:11px; color:#98A1B2 }`
   *
   * ⚠️ `marginTop:3` —— 原型 `small` 是**行内元素**，跟在 `display:block` 的 `b` 之后，
   *    基线对齐产生 3px 的视觉间隙（原型 `.frow` 含 `small` 时高 64px，
   *    RN 独立块需显式补 3px 才能同高）。
   */
  const subStyle = { color: '#98A1B2', fontSize: 11 * fontScale, marginTop: 3 };
  /** 原型 `.frow .fr{ font-size:13px; text-align:right }` */
  const frStyle = { color: colors.t1, fontSize: 13 * fontScale, textAlign: 'right' as const };

  /**
   * 【需求 5】清除缓存 —— 对齐原型 `stCache()`（`20261102.html` L2253）：
   * ```js
   * function stCache(){fill('cacheSz','清理中…');
   *   setTimeout(()=>{FS.cache0=1;fsave();fill('cacheSz','0 KB');toast('缓存已清除')},700)}
   * ```
   * ⇒ ① 立即显示「清理中…」；② 真实清理（Cache Storage + 派生存储 + 行情内存缓存）；
   *    ③ 显示「0 KB」；④ toast 文案固定为「缓存已清除」。
   */
  const doClearCache = async () => {
    if (cacheSize === '清理中…') return;
    setCacheSize('清理中…');
    try {
      /**
       * ⚠️ 原型 `stCache()`（L2253）有 **700ms 延迟**：
       *   `setTimeout(()=>{FS.cache0=1;fsave();fill('cacheSz','0 KB');toast('缓存已清除')},700)`
       * ⇒ 「清理中…」必须**可见**（不能一闪而过），否则用户感知不到「有效果」。
       */
      await new Promise<void>((r) => setTimeout(r, 700));
      await clearCache();
      setCacheSize('0 KB');
      showToast('缓存已清除');
    } catch {
      setCacheSize('12.6 MB');
      showToast('清除失败，请重试');
    }
  };

  /**
   * 【需求 7】主题切换 —— 对齐原型 `setTheme()`（`20261102.html` L2493）：
   * `if(!silent) toast('已切换：'+主题名)`
   */
  const handleThemeChange = (t: ThemeName) => {
    if (t === themeName) return;
    setTheme(t);
    showToast(`已切换：${THEME_LABELS[t]}`);
  };

  return (
    <View style={[st.root, { backgroundColor: colors.bg }]}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="设置" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* ---------------- 个人资料 ---------------- */}
        {/*
         * 原型 `.fcard{ margin:10px 12px 0; background:#fff; border-radius:14px;
         *   box-shadow:var(--sh1),var(--hl); overflow:hidden }`
         *
         * ⚠️ 原型 `.frow` 的 `padding:12px 14px` 是**行内边距**（不是卡片内边距），
         *    且 `.frow:first-child{ border-top:0 }`。
         */}
        <FCard>
          <ShiftPressable
            onPress={() => setAvatarVisible(true)}
            style={[st.frow, st.frowFirst]}
          >
            {/**
             * 原型 `.frow .nm{ flex:1; min-width:0 }` —— 标题必须包在 `.nm` 里，
             * 否则右侧元素（头像 / 箭头）不会被推到行尾。
             */}
            <View style={st.nm}>
              <Text style={labelStyle}>头像</Text>
            </View>
            {/**
             * 原型 `avHtml(40)`：
             *   `background:linear-gradient(135deg,C1,C2); color:#fff;
             *    font-weight:700; font-size:Math.round(40*.42)=17px`
             */}
            <View style={st.avx}>
              {/**
               * 原型 `avHtml(40)`：`background:linear-gradient(135deg,C1,C2)`。
               * `start:{x:0,y:0} end:{x:1,y:1}` = 135°（左上 → 右下）✅
               *
               * ⚠️ **自定义图片头像**（2026-11-14）—— 后端只存索引，
               *    图片走本地持久化 ⇒ 有 `avatarUrl` 时渲染图片。
               */}
              {user.avatarUrl ? (
                <Image source={{ uri: user.avatarUrl }} style={StyleSheet.absoluteFill} />
              ) : (
                <>
                  <LinearGradient
                    colors={preset.colors}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <Text style={st.avxText}>{preset.ch}</Text>
                </>
              )}
            </View>
            {/* 原型 `<span class="fr" style="color:#C0C6D0">›</span>` */}
            <Text style={{ color: '#C0C6D0', fontSize: 13 * fontScale, textAlign: 'right' }}>
              ›
            </Text>
          </ShiftPressable>

          <ShiftPressable
            onPress={() => setNicknameVisible(true)}
            style={[st.frow, { borderTopColor: colors.rowLine }]}
          >
            <View style={st.nm}>
              <Text style={labelStyle}>昵称</Text>
            </View>
            <Text style={frStyle}>{nickname} ›</Text>
          </ShiftPressable>

          <ShiftPressable
            onPress={() => setPasswordVisible(true)}
            style={[st.frow, { borderTopColor: colors.rowLine }]}
          >
            <View style={st.nm}>
              <Text style={labelStyle}>登录密码</Text>
              <Text style={subStyle}>
                {user.hasPassword ? '已设置，可用于密码登录' : '未设置，设置后可用密码登录'}
              </Text>
            </View>
            <Text style={frStyle}>{user.hasPassword ? '修改' : '去设置'} ›</Text>
          </ShiftPressable>

          {/* ⚠️ 用户需求 1：设置页可**修改资金密码** */}
          <ShiftPressable
            onPress={() => setFundPwVisible(true)}
            style={[st.frow, { borderTopColor: colors.rowLine }]}
          >
            <View style={st.nm}>
              <Text style={labelStyle}>资金密码</Text>
              <Text style={subStyle}>
                {account.hasFundPassword
                  ? '已设置，用于资金提取等敏感操作'
                  : '未设置，设置后可用于资金提取'}
              </Text>
            </View>
            <Text style={frStyle}>{account.hasFundPassword ? '修改' : '去设置'} ›</Text>
          </ShiftPressable>
        </FCard>

        {/* ---------------- 涨跌颜色 / 字体大小 ---------------- */}
        <FCard>
          <View style={[st.frow, st.frowFirst]}>
            <View style={st.nm}>
              <Text style={labelStyle}>涨跌颜色</Text>
            </View>
            <SegGroup
              options={RISE_FALL_OPTIONS}
              value={riseFall}
              onChange={setRiseFall}
            />
          </View>

          <View style={[st.frow, { borderTopColor: colors.rowLine }]}>
            <View style={st.nm}>
              <Text style={labelStyle}>字体大小</Text>
            </View>
            <SegGroup
              options={FONT_OPTIONS}
              value={fontSizeLevel}
              onChange={setFontSizeLevel}
            />
          </View>
        </FCard>

        {/* ---------------- 主题风格（原型 `.theme-card`） ---------------- */}
        {/**
         * 【需求 7】原型的「主题风格」入口指向 `.theme-card` 色板组件
         * （`20261102.html` L2495 `themeCard()`，CSS L428-433）。
         *
         * ⚠️ 之前的实现跳转到「关于」页（显示无关内容）⇒ 现在**就地**渲染
         *    与原型一致的 5 色板宫格，点击真实切换主题。
         */}
        <View
          style={[
            st.themeCard,
            {
              backgroundColor: colors.card,
              borderColor: colors.cardBorder,
              boxShadow: cardShadowCss(colors.isDark),
            },
          ]}
        >
          {/**
           * 原型 `.theme-card h6{ display:flex; justify-content:space-between;
           *                        align-items:center }`
           *   `<h6>主题风格<small>头部调色板图标可快速切换</small></h6>`
           * —— 副标题在标题**右侧同一行**（不是下方独占一行）。
           */}
          <View style={st.themeHd}>
            <Text style={[st.themeTitle, { color: colors.t1, fontSize: 14 * fontScale }]}>
              主题风格
            </Text>
            <Text style={[st.themeSub, { color: colors.t3, fontSize: 12 * fontScale }]}>
              头部调色板图标可快速切换
            </Text>
          </View>

          {/**
           * 原型 `.sw{ display:flex; justify-content:space-between }`
           * `.sw div{ display:flex; flex-direction:column; align-items:center; gap:6px;
           *           font-size:12px; color:#666 }`
           * `.sw div.on{ color:var(--ac); font-weight:600 }`
           * 暗夜主题（L446）：`.sw div{ color:#C9D6EA }`
           */}
          <View style={st.themeRow}>
            {THEME_NAMES.map((t) => {
              const active = t === themeName;
              const grad = THEME_SWATCH_GRADIENT[t];
              return (
                <ScalePressable
                  key={t}
                  onPress={() => handleThemeChange(t)}
                  scale={0.94}
                  duration={150}
                  style={st.themeItem}
                >
                  {/**
                   * 原型 `.sw i{ width:44px; height:44px; border-radius:12px;
                   *   border:2px solid transparent;
                   *   box-shadow:inset 0 0 0 2px #fff,0 0 0 1px rgba(0,0,0,.08) }`
                   * 原型 `.sw div.on i{ border-color:var(--ac);
                   *   box-shadow:inset 0 0 0 2px #fff,0 0 12px var(--glow) }`
                   * 原型 `#app[data-theme=dark] .sw i{ box-shadow:inset 0 0 0 2px var(--card) }`
                   *
                   * ⚠️ 必须用 `boxShadow`（legacy `shadow*` 表达不出 inset），
                   *    详见 `src/theme/shadows.ts` 的说明。
                   */}
                  <View
                    style={[
                      st.themeSwatch,
                      {
                        borderColor: active ? colors.ac : 'transparent',
                        boxShadow: shadowCss([
                          {
                            x: 0,
                            y: 0,
                            blur: 0,
                            spread: 2,
                            color: colors.isDark ? colors.card : '#FFFFFF',
                            inset: true,
                          },
                          active
                            ? { x: 0, y: 0, blur: 12, color: colors.glow }
                            : { x: 0, y: 0, blur: 0, spread: 1, color: 'rgba(0,0,0,0.08)' },
                        ]),
                      },
                    ]}
                  >
                    {/**
                     * 原型 `.sw i` 的渐变（`20261102.html` L2490 `THEMES[].c`）：
                     *   纯白 linear-gradient(135deg,#FFFFFF,#F4F5F7)
                     *   浅灰 linear-gradient(135deg,#F1F3F6,#C9CFD8)
                     *   鎏金 linear-gradient(135deg,#17110A,#A87A2A 60%,#F1D184)
                     *   暗夜 linear-gradient(135deg,#050A16,#10306A 60%,#D4AF5F)
                     *   白金 linear-gradient(135deg,#FBFAF7,#E3DCCB 55%,#C7AD78)
                     * ⚠️ 圆角必须是 `12 - 2(边框) = 10px`（渐变被 12px 圆角裁剪）。
                     */}
                    <LinearGradient
                      colors={grad}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={st.themeSwatchFill}
                    />
                  </View>
                  <Text
                    style={[
                      st.themeLabel,
                      {
                        color: active ? colors.ac : colors.isDark ? '#C9D6EA' : '#666666',
                        fontSize: 12 * fontScale,
                        fontWeight: active ? '600' : '400',
                      },
                    ]}
                  >
                    {THEME_LABELS[t]}
                  </Text>
                </ScalePressable>
              );
            })}
          </View>
        </View>

        {/* ---------------- 消息推送 / 行情自动刷新 ---------------- */}
        {/*
         * 原型 `.fcard` 内含两个 `.frow`（消息推送 + 行情自动刷新），
         * 第二个有 `border-top`。
         */}
        <FCard>
          <View style={[st.frow, st.frowFirst]}>
            <View style={st.nm}>
              <Text style={labelStyle}>消息推送</Text>
              <Text style={subStyle}>行情异动、成交回报及时通知</Text>
            </View>
            <PushToggle value={pushEnabled} onChange={onPushChange} />
          </View>

          <View style={[st.frow, { borderTopColor: colors.rowLine }]}>
            <View style={st.nm}>
              <Text style={labelStyle}>行情自动刷新</Text>
              <Text style={subStyle}>关闭后行情停止跳动</Text>
            </View>
            <PushToggle value={refreshEnabled} onChange={onRefreshChange} />
          </View>
        </FCard>

        {/* ---------------- 清除缓存 / 关于 ---------------- */}
        {/**
         * 原型 `20261102.html` L2250：
         * ```html
         * <div class="frow" onclick="stCache()"><div class="nm"><b>清除缓存</b></div>
         *   <div class="fr" id="cacheSz">12.6 MB</div></div>
         * ```
         * ⚠️ 原型该行**没有副标题**，右侧也**没有箭头**（只有缓存大小）。
         */}
        <FCard>
          <ShiftPressable
            onPress={() => {
              void doClearCache();
            }}
            style={[st.frow, st.frowFirst]}
          >
            <View style={st.nm}>
              <Text style={labelStyle}>清除缓存</Text>
            </View>
            <Text style={frStyle}>{cacheSize}</Text>
          </ShiftPressable>
          <ShiftPressable
            onPress={() => navigation.navigate('About')}
            style={[st.frow, { borderTopColor: colors.rowLine }]}
          >
            <View style={st.nm}>
              <Text style={labelStyle}>关于华盛通</Text>
            </View>
            <Text style={frStyle}>v7.8.0 ›</Text>
          </ShiftPressable>
        </FCard>

        {/* ---------------- 退出登录 ---------------- */}
        {/**
         * 原型 `.pbtn{ display:block; margin:24px 16px; height:44px;
         *   width:calc(100% - 32px); border-radius:24px; font-size:15.5px }`
         * 覆写为 `background:var(--card); color:var(--up)`。
         */}
        <ScalePressable
          onPress={() => setLogoutVisible(true)}
          scale={0.98}
          duration={120}
          style={[
            st.logoutBtn,
            {
              backgroundColor: colors.card,
              /**
               * 原型 `.btn-o,.pbtn,.oa-btn,.b-buy,.b-sell{
               *   box-shadow:0 6px 14px var(--glow),
               *              inset 0 1px 0 rgba(255,255,255,.35),
               *              inset 0 -2px 0 rgba(0,0,0,.12) }`
               * —— **三层**（1 外投影 + 2 inset）→ 必须用 `boxShadow`。
               */
              boxShadow: shadowCss([
                { x: 0, y: 6, blur: 14, color: colors.glow },
                { x: 0, y: 1, blur: 0, color: 'rgba(255,255,255,0.35)', inset: true },
                { x: 0, y: -2, blur: 0, color: 'rgba(0,0,0,0.12)', inset: true },
              ]),
            },
          ]}
        >
          <Text style={{ color: up, fontSize: 15.5 * fontScale, textAlign: 'center' }}>
            退出登录
          </Text>
        </ScalePressable>
      </ScrollView>

      {/* 个人资料弹层 */}
      <AvatarSheet
        visible={avatarVisible}
        onClose={() => setAvatarVisible(false)}
        value={avatarIndex}
        avatarUrl={user.avatarUrl}
        onChange={async (i) => {
          setUser({ avatar: i });
          /**
           * ⚠️ **后端接入** —— `PUT /user/profile/avatar`。
           *
           * ⚠️ 后端 `avatar` 是**数字索引**（与前端 `AVATAR_CH` 下标一致），
           *    不是 URL ⇒ 直接传索引。
           */
          try {
            await api.auth.updateAvatar(i);
          } catch (e) {
            const msg = e instanceof api.ApiError ? e.message : '同步失败，请稍后重试';
            showToast(msg);
          }
        }}
        onUpload={async ({ fileId, url }) => {
          /**
           * ⚠️ **自定义图片头像** —— 后端 `PUT /user/profile/avatar` 实测
           *    只认索引 `0~5`，传 `avatarImageId` 会被**静默忽略并重置为 0**
           *    ⇒ 这里**本地持久化** URL（后端修好后自动生效，无需改 UI）。
           */
          setUser({ avatarUrl: url });
          showToast('头像已更新');
        }}
      />
      <NicknameSheet
        visible={nicknameVisible}
        onClose={() => setNicknameVisible(false)}
        value={user.nickname}
        onChange={async (nickname) => {
          setUser({ nickname });
          /** ⚠️ **后端接入** —— `PUT /user/profile/nickname` */
          try {
            await api.auth.updateNickname(nickname);
          } catch (e) {
            const msg = e instanceof api.ApiError ? e.message : '同步失败，请稍后重试';
            showToast(msg);
          }
        }}
      />
      <PasswordSheet
        visible={passwordVisible}
        onClose={() => setPasswordVisible(false)}
        email={user.email}
        hasPassword={user.hasPassword}
        onSuccess={() => setUser({ hasPassword: true })}
      />
      {/* ⚠️ 用户需求 1：修改资金密码 */}
      <FundPasswordSheet
        visible={fundPwVisible}
        onClose={() => setFundPwVisible(false)}
        hasPassword={!!account.hasFundPassword}
        onSuccess={() => setAccount({ hasFundPassword: true })}
      />

      {/* ---------------- 退出登录二次确认 ---------------- */}
      {/**
       * ⚠️ **2026-11-14 P2-6 修复** —— 退出登录必须**二次确认**。
       *
       * 之前点击「退出登录」**直接登出**，无任何提示 ⇒ 误触即登出。
       * 与 `MeScreen` 的退出入口保持一致。
       */}
      <ConfirmDialog
        visible={logoutVisible}
        title="确认退出登录？"
        message="退出后需重新登录才能查看持仓、委托和资金记录。"
        confirmText="退出登录"
        cancelText="再想想"
        onConfirm={async () => {
          setLogoutVisible(false);
          /**
           * ⚠️ **2026-11-14 P0 修复** —— 退出登录必须做三件事：
           *   ① `POST /auth/logout` 注销服务端会话（原来**完全没调**）；
           *   ② `clearTokens()` 清掉 `AsyncStorage` 里的 `hst.token` /
           *      `hst.refreshToken`
           *      （原来只清了内存 ⇒ 重启 App 会**自动登录回来**）；
           *   ③ `logout()` 清本地 store（登录态 / 账户 / 消息 / 角标）。
           */
          try {
            await api.auth.logout();
          } catch {
            /* 后端不可用 ⇒ 仍清本地 */
          }
          await clearTokens();
          logout();
          navigation.goBack();
        }}
        onCancel={() => setLogoutVisible(false)}
      />
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  /** 原型 `.fcard{ margin:10px 12px 0; background:#fff; border-radius:14px; overflow:hidden }` */
  fcard: {
    marginTop: 10,
    marginHorizontal: 12,
    borderRadius: 14,
    overflow: 'hidden',
  },
  /**
   * 原型 `.frow{ display:flex; align-items:center; gap:10px; padding:12px 14px;
   *   border-top:1px solid rgba(120,135,165,.1); font-size:13px }`
   * `.frow:first-child{ border-top:0 }`
   *
   * ⚠️ `padding:12px 14px` 是**行内边距**（不是卡片内边距）——
   *    原型 `.fcard` 自身无 padding，`.frow` 撑满卡片宽度 366px。
   */
  frow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderTopWidth: 1,
  },
  frowFirst: { borderTopWidth: 0 },
  /** 原型 `.frow .nm{ flex:1; min-width:0 }` */
  nm: { flex: 1, minWidth: 0 },
  /**
   * 原型 `.frow .nm small` 的行内基线间隙 —— 见 `subStyle` 注释。
   */
  fsub: { marginTop: 2 },
  /** 原型 `avHtml(40)` —— 40×40 圆形 + 135° 渐变 + 白字 17px 700 */
  avx: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avxText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 17,
  },
  /** 原型 `.pbtn{ margin:24px 16px; height:44px; width:calc(100% - 32px); border-radius:24px }` */
  logoutBtn: {
    marginHorizontal: 16,
    marginTop: 24,
    marginBottom: 24,
    height: 44,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** `.tg{ width:42px; height:24px; border-radius:12px; position:relative; flex:none }` */
  tg: {
    width: 42,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    flexGrow: 0,
    flexShrink: 0,
  },
  /** `.tg:after{ left:2px; top:2px; width:20px; height:20px; border-radius:50%; background:#fff }` */
  tgKnob: {
    position: 'absolute',
    left: 2,
    top: 2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    /**
     * 原型 `.tg:after{ box-shadow:0 2px 4px rgba(0,0,0,.2) }`
     */
    boxShadow: '0px 2px 4px rgba(0,0,0,0.2)',
  },

  /* ------------------------------------------------------------------ *
   * 主题风格卡 —— 对应原型 `.theme-card`（`20261102.html` L428-433）
   * ------------------------------------------------------------------ */

  /**
   * 原型 `.theme-card{ margin:10px 10px 0; background:#fff; border-radius:14px;
   *                    padding:14px 16px }`
   * + L542 / L553：`margin:12px 12px 0; border-radius:16px;
   *                  box-shadow:var(--sh1),var(--hl);
   *                  border:1px solid rgba(255,255,255,.6)`
   */
  themeCard: {
    marginTop: 10,
    marginHorizontal: 12,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    borderWidth: 1,
  },
  /** 原型 `.theme-card h6{ display:flex; justify-content:space-between; align-items:center; margin-bottom:12px }` */
  themeHd: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  /** 原型 `.theme-card h6{ font-size:15px; font-weight:600 }`（L511 媒体查询收敛为 14px） */
  themeTitle: { fontWeight: '600' },
  /** 原型 `.theme-card h6 small{ font-weight:400; color:#999; font-size:12px }` */
  themeSub: {},
  /** 原型 `.sw{ display:flex; justify-content:space-between }` */
  themeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  /** 原型 `.sw div{ display:flex; flex-direction:column; align-items:center; gap:6px }` */
  themeItem: { alignItems: 'center', gap: 6, flexDirection: 'column' },
  /**
   * 原型 `.sw i{ width:44px; height:44px; border-radius:12px; border:2px solid transparent;
   *             box-shadow:inset 0 0 0 2px #fff,0 0 0 1px rgba(0,0,0,.08) }`
   *
   * ⚠️ 是**圆角方形**（radius 12px），不是圆形。
   */
  themeSwatch: {
    width: 44,
    height: 44,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  /**
   * 渐变填充层 —— 原型渐变在 `.sw i` **自身**上（`background:linear-gradient(135deg,…)`），
   * 而 `.sw i` 有 2px 边框 + inset 白圈 → 渐变区被边框与内圈「挖空」2px。
   *
   * ⚠️ 圆角必须是 `12 - 2 = 10px`（原型渐变被 `.sw i` 的 12px 圆角裁剪）。
   */
  themeSwatchFill: {
    width: '100%',
    height: '100%',
    borderRadius: 10,
  },
  /** 原型 `.sw div{ font-size:12px; color:#666 }` / `.sw div.on{ color:var(--ac); font-weight:600 }` */
  themeLabel: {},
});

/* ------------------------------------------------------------------ *
 * 消息推送开关 —— 对应原型 `.tg`
 * `.tg { width:42px; height:24px; border-radius:12px; background:#DADFE7;
 *        position:relative; flex:none; transition:.2s }`
 * `.tg:after { left:2px; top:2px; width:20px; height:20px; border-radius:50%;
 *              background:#fff; box-shadow:0 2px 4px rgba(0,0,0,.2); transition:.2s }`
 * `.tg.on { background:var(--ac) }`
 * `.tg.on:after { left:20px }`
 * ------------------------------------------------------------------ */
function PushToggle({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const { colors } = useTheme();
  const knob = useToggleKnob(value, 200);

  return (
    <ScalePressable
      onPress={() => onChange(!value)}
      scale={0.92}
      duration={150}
      hitSlop={8}
      style={[
        st.tg,
        { backgroundColor: value ? colors.ac : colors.isDark ? '#24304A' : '#DADFE7' },
      ]}
    >
      <Animated.View style={[st.tgKnob, knob]} />
    </ScalePressable>
  );
}
